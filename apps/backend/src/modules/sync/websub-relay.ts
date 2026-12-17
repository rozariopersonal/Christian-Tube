export interface WebSubEntry {
  videoId: string;
  channelId: string;
  title: string;
  publishedAt: Date;
}

export class InvalidWebSubPayload extends Error {}

// Parse only the documented YouTube Atom fields. Do not resolve entities.
export function parseRelayedWebSubEntries(xmlBody: string): WebSubEntry[] {
  if (Buffer.byteLength(xmlBody, 'utf8') > 96 * 1024 ||
      /<!DOCTYPE|<!ENTITY/i.test(xmlBody) ||
      !/<feed(?:\s[^>]*)?>/.test(xmlBody) ||
      !/<\/feed>\s*$/.test(xmlBody)) {
    throw new InvalidWebSubPayload();
  }

  const entries = [...xmlBody.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/g)];
  if (!entries.length || entries.length > 20 ||
      entries.length !== [...xmlBody.matchAll(/<entry(?:\s[^>]*)?>/g)].length) {
    throw new InvalidWebSubPayload();
  }

  return entries.map(([, entry]) => {
    const videoId = entry.match(/<yt:videoId>([A-Za-z0-9_-]{11})<\/yt:videoId>/)?.[1];
    const channelId = entry.match(/<yt:channelId>(UC[A-Za-z0-9_-]{22})<\/yt:channelId>/)?.[1];
    const title = entry.match(/<title>([^<]+)<\/title>/)?.[1].trim() || 'Video';
    const timestamp = entry.match(/<published>([^<]+)<\/published>/)?.[1].trim();
    const publishedAt = new Date(timestamp ?? '');
    if (!videoId || !channelId || Number.isNaN(publishedAt.getTime())) {
      throw new InvalidWebSubPayload();
    }
    return { videoId, channelId, title, publishedAt };
  });
}
