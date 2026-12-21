export interface Song {
  id: string;
  title: string;
  titleRoman?: string;
  author?: string;
  album?: string;
  collection?: string;
  language: string;
  category?: string;
  verses: string[];
  versesRoman: string[];
  audioUrl?: string;
}

export function songHasTransliteration(song: Song): boolean {
  return (
    Boolean(song.titleRoman?.trim()) ||
    song.versesRoman.some((v) => v.trim().length > 0)
  );
}

/**
 * Formats the song title, attribution, lyrics, and deep link for sharing.
 *
 * When `romanized` is true, uses `titleRoman` and `versesRoman` entries where
 * available, falling back to `title` and `verses` for any missing or empty entry.
 */
export function formatSongShareText(
  song: Song,
  link: string,
  romanized = false,
  fallbackAttribution?: string,
): string {
  const resolvedTitle =
    romanized && song.titleRoman?.trim()
      ? song.titleRoman.trim()
      : song.title.trim();

  const attribution =
    [song.author, song.collection, fallbackAttribution]
      .map((v) => v?.trim() ?? '')
      .find((v) => v.length > 0) ?? '';

  const header = attribution
    ? `${resolvedTitle} — ${attribution}`
    : resolvedTitle;

  const stanzaTexts: string[] = [];
  for (let i = 0; i < song.verses.length; i++) {
    const roman = i < song.versesRoman.length ? song.versesRoman[i].trim() : '';
    const primary = song.verses[i].trim();
    const text = romanized && roman ? roman : primary;
    if (text) {
      stanzaTexts.push(text);
    }
  }

  const lines: string[] = [header];
  if (stanzaTexts.length > 0) {
    lines.push('', stanzaTexts.join('\n\n'));
  }
  lines.push('', link);
  return lines.join('\n');
}
