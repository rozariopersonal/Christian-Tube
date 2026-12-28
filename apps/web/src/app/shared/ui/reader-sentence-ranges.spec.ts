import { describe, expect, it } from 'vitest';
import {
  protectedRangesFromTokens,
  readerSentenceRanges,
} from './reader-sentence-ranges';
import { buildReaderParagraphParts } from './text-highlight.util';
import type { ScriptureSpanToken } from '../../features/books/services/scripture-ref-parser.service';

describe('readerSentenceRanges', () => {
  it('splits plain multi-sentence prose cleanly', () => {
    const text = 'First sentence. Second sentence! Is this third? Yes.';
    const slices = readerSentenceRanges(text).map((r) => text.slice(r.start, r.end));
    expect(slices).toEqual([
      'First sentence.',
      'Second sentence!',
      'Is this third?',
      'Yes.',
    ]);
  });

  it('keeps abbreviations, initials, numbered items, and protected scripture refs intact', () => {
    const text = '1. Dr. C. H. Spurgeon quoted 1 Cor. 13:4 in his sermon. Read it today.';
    const tokens: ScriptureSpanToken[] = [
      { text: '1. Dr. C. H. Spurgeon quoted ', ref: null },
      {
        text: '1 Cor. 13:4',
        ref: {
          bookNumber: 46,
          bookName: '1 Corinthians',
          chapter: 13,
          startVerse: 4,
          rawMatch: '1 Cor. 13:4',
        },
      },
      { text: ' in his sermon. Read it today.', ref: null },
    ];
    const ranges = readerSentenceRanges(text, protectedRangesFromTokens(tokens));
    expect(ranges.map((r) => text.slice(r.start, r.end))).toEqual([
      '1. Dr. C. H. Spurgeon quoted 1 Cor. 13:4 in his sermon.',
      'Read it today.',
    ]);

    const parts = buildReaderParagraphParts(text, tokens, []);
    const sentences = parts.filter((p) => p.kind === 'sentence');
    expect(sentences.length).toBe(2);
    expect(sentences[0].tokens.some((t) => t.ref?.bookNumber === 46)).toBe(true);
  });

  it('supports Devanagari and CJK sentence terminators', () => {
    const dev = 'पहला वाक्य। दूसरा वाक्य॥';
    expect(readerSentenceRanges(dev).map((r) => dev.slice(r.start, r.end))).toEqual([
      'पहला वाक्य।',
      'दूसरा वाक्य॥',
    ]);

    const cjk = '第一句。第二句！第三句？';
    expect(readerSentenceRanges(cjk).map((r) => cjk.slice(r.start, r.end))).toEqual([
      '第一句。',
      '第二句！',
      '第三句？',
    ]);
  });

  it('handles ellipses before lowercase, non-terminating dots, and mixed highlight selection colors', async () => {
    const { selectionMatchesColor } = await import('./text-highlight.util');
    const text = 'Wait... then Go to example.com today. She said, "Amen!" Then left.';
    const ranges = readerSentenceRanges(text);
    expect(ranges.map((r) => text.slice(r.start, r.end))).toEqual([
      'Wait... then Go to example.com today.',
      'She said, "Amen!"',
      'Then left.',
    ]);

    const res = selectionMatchesColor(
      [
        { key: 'a', scopeKey: 's', line: 0, sentenceIndex: 0, start: 0, end: 5, text: 'a' },
        { key: 'b', scopeKey: 's', line: 0, sentenceIndex: 1, start: 6, end: 10, text: 'b' },
      ],
      () => [
        { id: '1', scopeKey: 's', line: 0, start: 0, end: 5, text: 'a', color: '#FEF08A', createdAt: '' },
        { id: '2', scopeKey: 's', line: 0, start: 6, end: 10, text: 'b', color: '#DBEAFE', createdAt: '' },
      ],
    );
    expect(res).toEqual({ hasHighlight: true, color: null });
  });
});
