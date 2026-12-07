export interface ArticleIndexEntry {
  id: string;
  title: string;
  date: string;
  year?: number | null;
  bookNumber?: number | null;
  chapter?: number | null;
  startVerse?: number | null;
  endVerse?: number | null;
  lang: string;
}

export interface ArticleLine {
  line: number;
  text: string;
  isHeading?: boolean;
  headingLevel?: number;
  isQuote?: boolean;
}

export interface ArticleData {
  id: string;
  title: string;
  date: string;
  author: string;
  lines: ArticleLine[];
}

const MONTH_ABBR = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/** Formats `2026-09-06` into `Sep 6, 2026`. Returns the input untouched when not ISO. */
export function formatArticleDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const month = Number.parseInt(parts[1], 10);
  const day = Number.parseInt(parts[2], 10);
  if (!Number.isFinite(month) || month < 1 || month > 12 || !Number.isFinite(day)) {
    return isoDate;
  }
  return `${MONTH_ABBR[month - 1]} ${day}, ${parts[0]}`;
}

/** Returns true when a line is explicitly marked as a quote or matches a concise standalone quoted paragraph. */
export function isArticleQuote(line: ArticleLine): boolean {
  if (line.isQuote) return true;
  if (line.isHeading) return false;
  const trimmed = (line.text ?? '').trim();
  if (trimmed.length < 16 || trimmed.length > 420) return false;
  return (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith('\u201C') && trimmed.endsWith('\u201D')) ||
    (trimmed.startsWith('\u2018') && trimmed.endsWith('\u2019'))
  );
}
