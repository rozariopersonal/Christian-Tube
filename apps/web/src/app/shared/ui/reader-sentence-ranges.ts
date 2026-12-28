import type { ScriptureSpanToken } from '../../features/books/services/scripture-ref-parser.service';

export interface CharRange {
  start: number;
  end: number;
}

const ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'rev',
  'st',
  'fr',
  'sr',
  'jr',
  'vs',
  'v',
  'vv',
  'cf',
  'eg',
  'e.g',
  'ie',
  'i.e',
  'etc',
  'al',
  'no',
  'vol',
  'ch',
  'p',
  'pp',
  'fig',
  'gen',
  'ex',
  'ps',
  'prov',
  'isa',
  'matt',
  'rom',
  'cor',
  'gal',
  'eph',
  'phil',
  'col',
  'thess',
  'tim',
  'tit',
  'heb',
  'jas',
  'pet',
]);

function isCjkTerminator(ch: string): boolean {
  return ch === '\u3002' || ch === '\uFF01' || ch === '\uFF1F';
}

function isTerminator(ch: string): boolean {
  return (
    ch === '.' ||
    ch === '!' ||
    ch === '?' ||
    ch === '\u2026' ||
    ch === '\u0964' || // Devanagari danda ।
    ch === '\u0965' || // Devanagari double danda ॥
    isCjkTerminator(ch)
  );
}

function isClosingPunctuation(ch: string): boolean {
  return (
    ch === '"' ||
    ch === "'" ||
    ch === '\u2019' ||
    ch === '\u201D' ||
    ch === ')' ||
    ch === ']' ||
    ch === '}' ||
    ch === '\u00BB'
  );
}

function isWhitespace(ch: string): boolean {
  return ch.trim().length === 0;
}

function isUpperAscii(code: number): boolean {
  return code >= 0x41 && code <= 0x5a;
}

function isLowerAscii(code: number): boolean {
  return code >= 0x61 && code <= 0x7a;
}

function skipWhitespace(text: string, start: number, end: number): number {
  let i = start;
  while (i < end && isWhitespace(text[i])) i++;
  return i;
}

function trimWhitespace(text: string, start: number, end: number): number {
  let i = end;
  while (i > start && isWhitespace(text[i - 1])) i--;
  return i;
}

function shouldIgnoreTerminator(
  text: string,
  punctStart: number,
  punctEnd: number,
  segmentStart: number,
  protectedRanges: readonly CharRange[],
): boolean {
  for (const range of protectedRanges) {
    if (punctStart >= range.start && punctStart < range.end) {
      return true;
    }
  }

  const firstChar = text[punctStart];
  const punctCount = punctEnd - punctStart;

  if ((firstChar === '.' || firstChar === '\u2026') && (punctCount > 1 || firstChar === '\u2026')) {
    const nextIdx = skipWhitespace(text, punctEnd, text.length);
    if (nextIdx < text.length && isLowerAscii(text.charCodeAt(nextIdx))) {
      return true;
    }
  }

  if (firstChar !== '.' || punctCount !== 1) return false;

  let checkEnd = punctEnd;
  while (checkEnd < text.length && isClosingPunctuation(text[checkEnd])) {
    checkEnd++;
  }
  if (checkEnd < text.length && !isWhitespace(text[checkEnd])) {
    return true;
  }

  let wordStart = punctStart;
  while (wordStart > segmentStart && !isWhitespace(text[wordStart - 1])) {
    wordStart--;
  }
  const prefix = text
    .slice(wordStart, punctStart)
    .replace(/^[\(\["'\u2018\u201C]+/, '');
  if (!prefix) return false;

  if (wordStart === segmentStart && /^\d+$/.test(prefix)) {
    return true;
  }

  if (ABBREVIATIONS.has(prefix.toLowerCase())) {
    return true;
  }

  // Single capital initial like "C. H. Spurgeon" or "J. Taylor"
  if (prefix.length === 1 && isUpperAscii(prefix.charCodeAt(0))) {
    const nextIdx = skipWhitespace(text, punctEnd, text.length);
    if (nextIdx < text.length) {
      const nextCode = text.charCodeAt(nextIdx);
      if (isUpperAscii(nextCode) || isLowerAscii(nextCode)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Splits a reader paragraph into trimmed UTF-16 character ranges representing
 * individual sentences, keeping scripture citations, abbreviations, initials,
 * and numbered list prefixes intact.
 */
export function readerSentenceRanges(
  text: string,
  protectedRanges: readonly CharRange[] = [],
): CharRange[] {
  const ranges: CharRange[] = [];
  let start = 0;
  let i = 0;

  while (i < text.length) {
    if (!isTerminator(text[i])) {
      i++;
      continue;
    }

    let punctEnd = i + 1;
    while (punctEnd < text.length && isTerminator(text[punctEnd])) {
      punctEnd++;
    }

    if (
      shouldIgnoreTerminator(
        text,
        i,
        punctEnd,
        skipWhitespace(text, start, text.length),
        protectedRanges,
      )
    ) {
      i = punctEnd;
      continue;
    }

    let end = punctEnd;
    while (end < text.length && isClosingPunctuation(text[end])) {
      end++;
    }
    const endsWithCjk = isCjkTerminator(text[punctEnd - 1]);
    if (end < text.length && !endsWithCjk && !isWhitespace(text[end])) {
      i = end;
      continue;
    }

    const trimmedStart = skipWhitespace(text, start, end);
    const trimmedEnd = trimWhitespace(text, trimmedStart, end);
    if (trimmedStart < trimmedEnd) {
      ranges.push({ start: trimmedStart, end: trimmedEnd });
    }
    start = end;
    i = end;
  }

  const trimmedStart = skipWhitespace(text, start, text.length);
  const trimmedEnd = trimWhitespace(text, trimmedStart, text.length);
  if (trimmedStart < trimmedEnd) {
    ranges.push({ start: trimmedStart, end: trimmedEnd });
  }
  return ranges;
}

/**
 * Extracts protected UTF-16 ranges for parsed scripture reference tokens so
 * inline citations such as "1 Cor. 13:4" do not prematurely split a sentence.
 */
export function protectedRangesFromTokens(
  tokens: readonly ScriptureSpanToken[],
): CharRange[] {
  const protectedRanges: CharRange[] = [];
  let offset = 0;
  for (const tok of tokens) {
    const start = offset;
    const end = start + tok.text.length;
    offset = end;
    if (tok.ref) {
      protectedRanges.push({ start, end });
    }
  }
  return protectedRanges;
}
