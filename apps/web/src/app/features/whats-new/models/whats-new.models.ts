export type WhatsNewBadge = 'new' | 'critical_fix' | 'fix' | 'improved';

export interface WhatsNewAction {
  readonly label: string;
  readonly route: string;
}

export interface WhatsNewItem {
  readonly id: string;
  readonly badge: WhatsNewBadge;
  readonly important: boolean;
  readonly title: string;
  readonly summary: string;
  readonly detail: string;
  readonly action: WhatsNewAction | null;
}

export interface WhatsNewRelease {
  readonly version: string;
  readonly showOnUpdate: boolean;
  readonly items: readonly WhatsNewItem[];
}

export interface WhatsNewPayload {
  readonly releases: readonly WhatsNewRelease[];
}

export function parseWhatsNewBadge(raw: unknown): WhatsNewBadge {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  switch (value) {
    case 'new':
      return 'new';
    case 'critical_fix':
      return 'critical_fix';
    case 'fix':
      return 'fix';
    default:
      return 'improved';
  }
}

export function whatsNewBadgeLabel(badge: WhatsNewBadge): string {
  switch (badge) {
    case 'new':
      return 'New';
    case 'critical_fix':
    case 'fix':
      return 'Resolved';
    case 'improved':
      return 'Improved';
  }
}

export function whatsNewBadgePriority(badge: WhatsNewBadge): number {
  switch (badge) {
    case 'new':
      return 0;
    case 'critical_fix':
      return 1;
    case 'fix':
      return 2;
    case 'improved':
      return 3;
  }
}

export function normalizeWhatsNewVersion(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

export function formatWhatsNewVersion(raw: string): string {
  const clean = normalizeWhatsNewVersion(raw);
  return clean ? `v${clean}` : 'Update';
}

export function isInternalRoute(route: string): boolean {
  return route.startsWith('/') && !route.startsWith('//');
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function parseWhatsNewAction(raw: unknown): WhatsNewAction | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const label = typeof rec['label'] === 'string' ? rec['label'].trim() : '';
  const route = typeof rec['route'] === 'string' ? rec['route'].trim() : '';
  if (!label || !route) return null;
  return { label, route };
}

export function parseWhatsNewItem(raw: unknown, fallbackIndex = 0): WhatsNewItem | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const title = typeof rec['title'] === 'string' ? rec['title'].trim() : '';
  const idRaw = typeof rec['id'] === 'string' ? rec['id'].trim() : '';
  if (!title && !idRaw) return null;
  return {
    id: idRaw || `item-${fallbackIndex}`,
    badge: parseWhatsNewBadge(rec['badge']),
    important: rec['important'] === true,
    title: title || 'Update',
    summary: typeof rec['summary'] === 'string' ? rec['summary'].trim() : '',
    detail: typeof rec['detail'] === 'string' ? rec['detail'].trim() : '',
    action: parseWhatsNewAction(rec['action']),
  };
}

export function parseWhatsNewRelease(raw: unknown): WhatsNewRelease | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const version = typeof rec['version'] === 'string' ? rec['version'].trim() : '';
  if (!version) return null;
  const rawItems = Array.isArray(rec['items']) ? rec['items'] : [];
  const items = rawItems
    .map((entry, idx) => parseWhatsNewItem(entry, idx))
    .filter((item): item is WhatsNewItem => item !== null)
    .sort((a, b) => whatsNewBadgePriority(a.badge) - whatsNewBadgePriority(b.badge));
  return {
    version,
    showOnUpdate: rec['showOnUpdate'] === true,
    items,
  };
}

export function parseWhatsNewPayload(raw: unknown): WhatsNewRelease[] {
  const rec = asRecord(raw);
  if (!rec || !Array.isArray(rec['releases'])) return [];
  return rec['releases']
    .map((entry) => parseWhatsNewRelease(entry))
    .filter((release): release is WhatsNewRelease => release !== null);
}

export interface MarkdownSpan {
  readonly text: string;
  readonly bold: boolean;
}

export type MarkdownBlock =
  | { readonly type: 'paragraph'; readonly spans: readonly MarkdownSpan[] }
  | { readonly type: 'list'; readonly items: readonly (readonly MarkdownSpan[])[] };

export function parseInlineBold(text: string): MarkdownSpan[] {
  const spans: MarkdownSpan[] = [];
  const pattern = /\*\*(.+?)\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      spans.push({ text: text.slice(lastIndex, match.index), bold: false });
    }
    spans.push({ text: match[1], bold: true });
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    spans.push({ text: text.slice(lastIndex), bold: false });
  }

  return spans.length > 0 ? spans : [{ text, bold: false }];
}

export function parseSimpleMarkdown(detail: string): MarkdownBlock[] {
  if (!detail || !detail.trim()) return [];
  const lines = detail.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let currentList: MarkdownSpan[][] | null = null;

  const flushList = () => {
    if (currentList && currentList.length > 0) {
      blocks.push({ type: 'list', items: currentList });
      currentList = null;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      continue;
    }
    const bulletMatch = /^[-*]\s+(.+)$/.exec(trimmed);
    if (bulletMatch) {
      if (!currentList) currentList = [];
      currentList.push(parseInlineBold(bulletMatch[1].trim()));
    } else {
      flushList();
      blocks.push({ type: 'paragraph', spans: parseInlineBold(trimmed) });
    }
  }

  flushList();
  return blocks;
}
