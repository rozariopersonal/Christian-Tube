import { ArticleData } from '../models/article.model';

const MAX_EXCERPT_LENGTH = 500;

/** Builds the same article route used by the reader, preserving its language. */
export function articleShareUrl(origin: string, id: string, lang?: string): string {
  const url = new URL(`/article/${encodeURIComponent(id)}`, origin);
  const code = lang?.trim().toLowerCase();
  if (code && code !== 'en') url.searchParams.set('lang', code);
  return url.toString();
}

/** Keeps the link ahead of the excerpt so it survives sharing app truncation. */
export function formatArticleShareText(
  article: ArticleData,
  link: string,
  selectedText?: string,
): string {
  const title = article.title.trim();
  const attribution = [article.author?.trim(), article.date?.trim()].filter(Boolean).join(' • ');
  const first = article.lines[0];
  const start = first?.isHeading && first.text.trim().toLowerCase() === title.toLowerCase() ? 1 : 0;
  const body = (selectedText ?? article.lines.slice(start).map(line => line.text.trim()).filter(Boolean).join('\n')).trim();
  // Segmenter keeps combining characters and emoji together. Older browsers
  // still preserve Unicode code points through the string iterator.
  const segments = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(body)
    : null;
  const characters: string[] = [];
  if (segments) {
    for (const part of segments) {
      characters.push(part.segment);
      if (characters.length > MAX_EXCERPT_LENGTH) break;
    }
  } else {
    for (const character of body) {
      characters.push(character);
      if (characters.length > MAX_EXCERPT_LENGTH) break;
    }
  }
  const shortened = characters.length > MAX_EXCERPT_LENGTH;
  if (shortened) {
    characters.pop();
    for (let i = characters.length - 1; i >= MAX_EXCERPT_LENGTH - 100; i--) {
      if (!characters[i].trim()) {
        characters.splice(i);
        break;
      }
    }
  }
  const excerpt = characters.join('').trimEnd() + (shortened ? '…' : '');
  return [
    ...[title, attribution].filter(Boolean),
    `Read full article: ${link}`,
    ...(excerpt ? ['', excerpt] : []),
  ].join('\n');
}

export type ArticleShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/** Falls back to copying the complete message when native sharing is unavailable. */
export async function shareArticleText(
  title: string,
  text: string,
  browser: Pick<Navigator, 'share' | 'clipboard'> = navigator,
): Promise<ArticleShareResult> {
  if (typeof browser.share === 'function') {
    try {
      await browser.share({ title, text });
      return 'shared';
    } catch (error: unknown) {
      if (typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }
  try {
    if (!browser.clipboard?.writeText) return 'failed';
    await browser.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
