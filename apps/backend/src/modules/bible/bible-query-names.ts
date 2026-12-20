// Conservative aliases for common spellings of biblical names.
const NAME_ALIASES = new Map([
  ['zacheus', 'Zacchaeus'],
  ['zaccheus', 'Zacchaeus'],
  ['zacchaeus', 'Zacchaeus'],
]);

/** Keep the user's query intact while supplying recognized name spellings. */
export function biblicalNameHint(query: string): string | null {
  const words = query.toLowerCase().match(/[a-z]+/g) ?? [];
  const names = [...new Set(words.map((word) => NAME_ALIASES.get(word)).filter(Boolean))];
  return names.length ? `Recognized biblical name spelling: ${names.join(', ')}.` : null;
}
