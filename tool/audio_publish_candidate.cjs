// Dry source gate for a future Alpha publication relay. No network, writes,
// rollout flags, or notice delivery here. Call only after proving both
// revisions are on Releases main (with before preceding after).
const { execFileSync } = require('node:child_process');

const idPattern = /^[a-z0-9_][a-z0-9_-]{0,249}$/;
const hashPattern = /^[a-f0-9]{40}$/;
const day = 86400000;
const maxBatch = 10;

function mediaKey(value, requireHttps = true) {
  try {
    const url = new URL(value);
    if (!(requireHttps ? ['https:'] : ['http:', 'https:']).includes(url.protocol) ||
        url.port || url.username || url.password || !/\.mp3$/i.test(url.pathname)) return null;
    // Protocol upgrades and query/fragment repairs do not create new audio.
    return url.hostname.replace(/^www\./, '') + url.pathname;
  } catch {
    return null;
  }
}

function readAudioRelease(repo, revision) {
  if (!hashPattern.test(revision)) throw new Error('Expected a full release SHA');
  const read = (path) => JSON.parse(execFileSync('git', ['-C', repo, 'show', revision + ':' + path],
    { encoding: 'utf8', maxBuffer: 8_000_000 }));
  const catalog = read('audio/catalog.json');
  if (!Array.isArray(catalog) || !catalog.length || catalog.length > 1000) throw new Error('Invalid audio catalog');
  const seriesIds = new Set();
  const tracks = [];
  for (const { id } of catalog) {
    if (!idPattern.test(id || '') || seriesIds.has(id)) throw new Error('Invalid audio series identity');
    seriesIds.add(id);
    const series = read('audio/series/' + id + '.json');
    if (series.id !== id || !Array.isArray(series.tracks)) throw new Error('Invalid audio series');
    for (const track of series.tracks) {
      if (!track || track.seriesId !== id || !idPattern.test(track.id || '')) {
        throw new Error('Invalid audio track identity');
      }
      tracks.push({ ...track, language: series.language });
      if (tracks.length > 30000) throw new Error('Audio catalog exceeds limits');
    }
  }
  return tracks;
}

async function findAudioCandidates({ before, after, now, sourceEvidence, checkPlayable }) {
  // Baseline never emits. The caller must persist a baseline and source history
  // before enabling delivery, including retired identities across revisions.
  if (!before?.length) return [];
  if (!Number.isFinite(now)) throw new Error('Expected publication check time');
  const oldIds = new Set(before.map(({ id }) => id));
  const oldMedia = new Set(before.map(({ audioUrl }) => mediaKey(audioUrl, false)).filter(Boolean));
  const added = after.filter(({ id, audioUrl }) => {
    const key = mediaKey(audioUrl);
    return key && !oldIds.has(id) && !oldMedia.has(key);
  });
  // Large changes are intentionally not alerted even if they include fresh audio.
  if (added.length > maxBatch) return [];
  const candidates = [];
  const seenSource = new Set();
  for (const track of added) {
    const key = mediaKey(track.audioUrl);
    if (typeof track.title !== 'string' || !track.title.trim() ||
        typeof track.language !== 'string' || !track.language.trim()) continue;
    // Must come from CFC publication data, never the sync clock, Git date,
    // recording date, media Last-Modified, or local first_seen_at.
    const evidence = await sourceEvidence(track);
    if (!evidence?.sourceId || seenSource.has(evidence.sourceId) || evidence.previouslyKnown ||
        mediaKey(evidence.audioUrl) !== key || !Number.isFinite(evidence.publishedAt) ||
        evidence.publishedAt > now || evidence.publishedAt < now - 2 * day) continue;
    // The caller must validate the canonical media origin and limit redirects,
    // time and body size when probing a real audio response.
    if (!(await checkPlayable(track.audioUrl))) continue;
    seenSource.add(evidence.sourceId);
    candidates.push({
      sourceId: evidence.sourceId,
      publishedAt: evidence.publishedAt,
      trackId: track.id,
      seriesId: track.seriesId,
      title: track.title.trim(),
      language: track.language.trim(),
    });
  }
  return candidates;
}

module.exports = { readAudioRelease, findAudioCandidates };
