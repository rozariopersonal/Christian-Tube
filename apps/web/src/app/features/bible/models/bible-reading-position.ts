export interface ReaderViewport {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Finds the first verse whose rendered lines intersect the reading viewport. */
export function firstVisibleVerse(
  elements: Iterable<HTMLElement>,
  viewport: ReaderViewport,
): number | undefined {
  for (const element of elements) {
    const visible = Array.from(element.getClientRects()).some(
      (rect) =>
        rect.bottom > viewport.top &&
        rect.top < viewport.bottom &&
        rect.right > viewport.left &&
        rect.left < viewport.right,
    );
    if (visible) {
      const verse = Number(element.id.split('-').at(-1));
      if (Number.isInteger(verse) && verse > 0) return verse;
    }
  }
  return undefined;
}
