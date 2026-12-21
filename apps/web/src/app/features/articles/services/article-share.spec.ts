import { describe, expect, it, vi } from 'vitest';
import { ArticleData } from '../models/article.model';
import { articleShareUrl, formatArticleShareText, shareArticleText } from './article-share';

const article: ArticleData = {
  id: 'a', title: 'Faith', author: 'Author', date: '2026-01-01',
  lines: [
    { line: 1, text: 'Faith', isHeading: true },
    { line: 2, text: 'First paragraph.' },
    { line: 3, text: 'Second paragraph.' },
  ],
};
const link = 'https://example.com/article/a?lang=ta';

describe('article sharing', () => {
  it('preserves article routes and encodes the language and id', () => {
    expect(articleShareUrl('https://example.com/path', 'a/b', ' EN '))
      .toBe('https://example.com/article/a%2Fb');
    expect(articleShareUrl('https://example.com', 'a b', ' TA '))
      .toBe('https://example.com/article/a%20b?lang=ta');
  });

  it('includes attribution and short article text without a duplicate heading', () => {
    expect(formatArticleShareText(article, link))
      .toBe(`Faith\nAuthor • 2026-01-01\nRead full article: ${link}\n\nFirst paragraph.\nSecond paragraph.`);
  });

  it('keeps the link ahead of a bounded excerpt and preserves grapheme clusters', () => {
    const exact = '👩🏽‍💻'.repeat(500);
    expect(formatArticleShareText(article, link, exact)).toBe(
      `Faith\nAuthor • 2026-01-01\nRead full article: ${link}\n\n${exact}`,
    );
    expect(formatArticleShareText(article, link, `${exact}👩🏽‍💻`)).toBe(
      `Faith\nAuthor • 2026-01-01\nRead full article: ${link}\n\n${exact}…`,
    );
  });

  it('shares a selection with a nearby word boundary and handles empty metadata', () => {
    const text = formatArticleShareText(article, link, 'word '.repeat(100) + 'extra');
    expect(text).not.toContain('First paragraph.');
    expect(text).toMatch(/word…$/);
    expect(text.indexOf(link)).toBeLessThan(text.indexOf('word'));
    expect(formatArticleShareText({ ...article, title: '', author: '', date: '', lines: [] }, link))
      .toBe(`Read full article: ${link}`);
  });

  it('uses native sharing and leaves the clipboard alone when cancelled', async () => {
    const writeText = vi.fn();
    const share = vi.fn().mockResolvedValue(undefined);
    const browser = { share, clipboard: { writeText } } as unknown as Navigator;
    expect(await shareArticleText('Faith', 'message', browser)).toBe('shared');
    expect(share).toHaveBeenCalledWith({ title: 'Faith', text: 'message' });
    share.mockRejectedValue({ name: 'AbortError' });
    expect(await shareArticleText('Faith', 'message', browser)).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies the complete message when sharing fails and reports clipboard failures', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const browser = {
      share: vi.fn().mockRejectedValue(new Error('unavailable')),
      clipboard: { writeText },
    } as unknown as Navigator;
    expect(await shareArticleText('Faith', 'message', browser)).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('message');
    writeText.mockRejectedValue(new Error('denied'));
    expect(await shareArticleText('Faith', 'message', browser)).toBe('failed');
    expect(await shareArticleText('Faith', 'message', {} as Navigator)).toBe('failed');
  });
});
