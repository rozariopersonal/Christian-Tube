import { Signal, computed, linkedSignal, signal } from '@angular/core';
import { SUPPORTED_LANGUAGES, canonicalLanguageCode } from '../../shared/ui/language-meta';

function normalizeGlobal(codes: readonly string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of codes) {
    const code = canonicalLanguageCode(raw.trim()).toLowerCase();
    if (!code || code === 'all') {
      return ['All'];
    }
    if (!seen.has(code)) {
      seen.add(code);
      result.push(code);
    }
  }
  return result.length > 0 ? result : ['All'];
}

function normalizeOffered(values: Iterable<string>): Set<string> {
  const offered = new Set<string>();
  for (const raw of values) {
    const code = canonicalLanguageCode(raw.trim()).toLowerCase();
    if (code && code !== 'all' && code in SUPPORTED_LANGUAGES) {
      offered.add(code);
    }
  }
  return offered;
}

/**
 * An in-memory language refinement for one catalog page.
 * It never writes to ContentPreferencesService, so leaving the page resets its chips.
 */
export class LibraryPageLanguages {
  private readonly manualOffered = signal<ReadonlySet<string>>(new Set());

  private readonly offered = computed<ReadonlySet<string>>(() => {
    const source = this.offeredSource;
    return source ? normalizeOffered(source()) : this.manualOffered();
  });

  private readonly global = computed<string[]>(() =>
    normalizeGlobal(this.globalLanguages()),
  );

  readonly isGlobalAll = computed<boolean>(() => {
    const g = this.global();
    return g.length === 0 || g.some((c) => c.toLowerCase() === 'all');
  });

  readonly choices = computed<string[]>(() => {
    const offered = this.offered();
    if (this.isGlobalAll()) {
      return Array.from(offered).sort();
    }
    return this.global().filter((code) => offered.has(code));
  });

  readonly localSelection = linkedSignal<readonly string[], ReadonlySet<string>>({
    source: () => this.choices(),
    computation: (choices, previous) => {
      const prev = previous?.value;
      if (!prev || prev.size === 0) return new Set<string>();
      const allowed = new Set(choices);
      const next = new Set<string>();
      for (const code of prev) {
        if (allowed.has(code)) next.add(code);
      }
      return next;
    },
  });

  readonly hasLocalSelection = computed<boolean>(() => this.localSelection().size > 0);

  readonly effective = computed<string[]>(() => {
    const local = this.localSelection();
    if (local.size > 0) return Array.from(local);
    return this.global();
  });

  readonly isAll = computed<boolean>(() => {
    const eff = this.effective();
    return eff.length === 0 || eff.some((c) => c.toLowerCase() === 'all');
  });

  constructor(
    private readonly globalLanguages: Signal<readonly string[]>,
    private readonly offeredSource?: Signal<Iterable<string>>,
  ) {}

  setCatalogue(values: Iterable<string>): void {
    this.manualOffered.set(normalizeOffered(values));
  }

  toggle(code: string): void {
    const normalized = canonicalLanguageCode(code.trim()).toLowerCase();
    if (!this.choices().includes(normalized)) return;
    const next = new Set(this.localSelection());
    if (!next.delete(normalized)) {
      next.add(normalized);
    }
    this.localSelection.set(next);
  }

  clear(): void {
    if (this.localSelection().size === 0) return;
    this.localSelection.set(new Set<string>());
  }

  matches(code: string | undefined): boolean {
    if (this.isAll()) return true;
    const trimmed = (code ?? '').trim();
    if (!trimmed) return false;
    const clean = canonicalLanguageCode(trimmed).toLowerCase();
    if (!clean) return false;
    return this.effective().some((l) => l.toLowerCase() === clean);
  }
}
