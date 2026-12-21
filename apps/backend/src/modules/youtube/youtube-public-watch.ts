// Parse the public player response without executing page scripts.
function playerResponse(html: string): any | null {
  const marker = /\bytInitialPlayerResponse\s*=\s*/.exec(html);
  if (!marker) return null;
  const start = marker.index + marker[0].length;
  if (html[start] !== '{') return null;
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let i = start; i < html.length; i++) {
    const char = html[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === '{') depth++;
    else if (char === '}' && --depth === 0) {
      try { return JSON.parse(html.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}

function isoDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `PT${hours ? hours + 'H' : ''}${minutes ? minutes + 'M' : ''}${seconds % 60}S`;
}

// Both the public channel listing and the signed feed must identify the video.
export function publicChannelVideoItem(
  video: { videoId: string; title: string; thumbnail: string; durationSeconds?: number; viewCount?: number; isLiveOrUpcoming?: boolean },
  videoId: string, channelId: string, publishedAt: Date,
) {
  const seconds = video.durationSeconds;
  if (video.videoId !== videoId || !video.title || video.isLiveOrUpcoming !== false ||
      !Number.isSafeInteger(seconds) || !seconds || seconds < 0 || !Number.isFinite(publishedAt.getTime())) return null;
  return {
    id: videoId,
    partialMetadata: true,
    snippet: {
      channelId, title: video.title, publishedAt: publishedAt.toISOString(),
      liveBroadcastContent: 'none', thumbnails: { high: { url: video.thumbnail || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` } },
    },
    contentDetails: { duration: isoDuration(seconds) },
    statistics: { viewCount: video.viewCount ? String(video.viewCount) : undefined },
    status: { privacyStatus: 'public' },
  };
}

export function publicWatchItem(html: string, videoId: string, channelId: string, publishedAt: Date) {
  const player = playerResponse(html);
  const details = player?.videoDetails;
  const format = player?.microformat?.playerMicroformatRenderer;
  const seconds = Number(details?.lengthSeconds);
  if (player?.playabilityStatus?.status !== 'OK' || details?.videoId !== videoId ||
      details?.channelId !== channelId || details?.isPrivate !== false || format?.isUnlisted !== false ||
      details?.isLiveContent !== false || details?.isLive || details?.isUpcoming || details?.isLiveNow ||
      format?.liveBroadcastDetails?.isLiveNow ||
      !Number.isSafeInteger(seconds) || seconds <= 0 || !details.title ||
      !Number.isFinite(publishedAt.getTime())) return null;
  const thumbnails = details.thumbnail?.thumbnails;
  const thumbnail = Array.isArray(thumbnails) ? thumbnails[thumbnails.length - 1]?.url : undefined;
  return {
    id: videoId,
    snippet: {
      channelId, channelTitle: details.author || '', title: details.title,
      description: details.shortDescription || '', publishedAt: publishedAt.toISOString(),
      liveBroadcastContent: 'none', thumbnails: { high: { url: thumbnail || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` } },
    },
    contentDetails: { duration: isoDuration(seconds), caption: Boolean(player.captions?.playerCaptionsTracklistRenderer?.captionTracks?.length) },
    statistics: { viewCount: details.viewCount || '0' },
    status: { privacyStatus: 'public', embeddable: player.playabilityStatus.playableInEmbed !== false },
  };
}
