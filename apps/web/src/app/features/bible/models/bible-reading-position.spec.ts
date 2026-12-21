import { describe, expect, it, vi } from 'vitest';
import { firstVisibleVerse } from './bible-reading-position';

const viewport = { top: 140, right: 800, bottom: 700, left: 0 };

function verse(id: string, rects: Partial<DOMRect>[]): HTMLElement {
  const element = document.createElement('span');
  element.id = id;
  vi.spyOn(element, 'getClientRects').mockReturnValue(rects as unknown as DOMRectList);
  return element;
}

describe('reading position', () => {
  it('finds a visible verse across wrapped lines and ignores offscreen columns', () => {
    const elements = [
      verse('verse-43-3-14', [{ top: 100, bottom: 130, left: 0, right: 100 }]),
      verse('verse-43-3-15', [{ top: 150, bottom: 180, left: -200, right: -10 }]),
      verse('verse-43-3-16', [
        { top: 120, bottom: 130, left: 20, right: 100 },
        { top: 145, bottom: 165, left: 20, right: 100 },
      ]),
    ];
    expect(firstVisibleVerse(elements, viewport)).toBe(16);
  });

  it('returns no position for absent or invalid verse IDs', () => {
    expect(firstVisibleVerse([], viewport)).toBeUndefined();
    expect(firstVisibleVerse([
      verse('invalid', [{ top: 150, bottom: 180, left: 0, right: 100 }]),
    ], viewport)).toBeUndefined();
  });
});
