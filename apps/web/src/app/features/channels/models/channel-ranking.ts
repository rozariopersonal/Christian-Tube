import { canonicalLanguageCode } from '../../../shared/ui/language-meta';
import type { Channel } from './channel.model';

interface ChannelWatch {
  video: { id: string; channelId: string };
}

/** Orders discovery without changing the explicit API/admin order. */
export function rankChannels(
  channels: readonly Channel[],
  history: readonly ChannelWatch[],
  preferredLanguages: readonly string[],
): Channel[] {
  const watchedVideos = new Set<string>();
  const counts = new Map<string, number>();
  for (const { video } of history) {
    if (!video.id || !video.channelId || watchedVideos.has(video.id)) continue;
    if (watchedVideos.size >= 100) break;
    watchedVideos.add(video.id);
    counts.set(video.channelId, (counts.get(video.channelId) ?? 0) + 1);
  }
  const languages = new Set(
    preferredLanguages
      .filter((language) => language.trim())
      .map((language) => canonicalLanguageCode(language).toLowerCase()),
  );
  languages.delete('all');
  const preferred = (channel: Channel) =>
    Number(
      Boolean(channel.language?.trim()) &&
        languages.has(canonicalLanguageCode(channel.language).toLowerCase()),
    );
  const lexical = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return [...channels].sort(
    (a, b) =>
      (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) ||
      preferred(b) - preferred(a) ||
      lexical(a.title.toLowerCase(), b.title.toLowerCase()) ||
      lexical(a.id, b.id),
  );
}
