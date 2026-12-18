import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { compareRevisions, readJson } from './article-notices.service';

const repository = 'rozariopersonal/Christian-Tube-Releases';
const alpha = 'ct:christian_tube_alpha';
const day = 86_400_000;
const accepted = { accepted: true } as const;
const shaPattern = /^[0-9a-f]{40}$/;
const targetPattern = /^[a-z0-9_-]{1,249}$/;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

export const audioNoticeScope = () => process.env.AUDIO_NOTICES_ENABLED === 'true' &&
  process.env.INSTANCE_ID === 'christian_tube' && process.env.CACHE_PREFIX === alpha ? alpha + ':audio' : null;

type RecordEntry = { sourceId: string; publishedAt: string; seriesId: string; trackId: string; language: string };
const target = (record: RecordEntry) => record.seriesId + ':' + record.trackId;
const identityKeys = (record: RecordEntry) => ['source:' + record.sourceId, 'target:' + target(record)];

export function parseAudioPublications(value: unknown): RecordEntry[] {
  if (!Array.isArray(value) || value.length > 30_000) throw new Error('Invalid audio publication ledger');
  const seen = new Set<string>();
  return value.map((row) => {
    if (!row || typeof row.sourceId !== 'string' || !/^[a-z0-9_-]{1,128}$/.test(row.sourceId) ||
      typeof row.seriesId !== 'string' || !targetPattern.test(row.seriesId) ||
      typeof row.trackId !== 'string' || !targetPattern.test(row.trackId) ||
      typeof row.language !== 'string' || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,2}$/.test(row.language) ||
      typeof row.publishedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(row.publishedAt) ||
      new Date(row.publishedAt).toISOString() !== row.publishedAt) throw new Error('Invalid audio publication');
    for (const key of identityKeys(row)) {
      if (seen.has(key)) throw new Error('Duplicate audio publication identity');
      seen.add(key);
    }
    return row;
  });
}

export function newAudioPublications(records: RecordEntry[], priorSeen: Set<string> | null, now: number) {
  if (!priorSeen) return [];
  const added = records.filter((record) => identityKeys(record).every((key) => !priorSeen.has(key)));
  // Suppress bulk migrations and only accept explicitly recent releases.
  if (added.length > 10) return [];
  return added.filter(({ publishedAt }) => Date.parse(publishedAt) <= now && Date.parse(publishedAt) >= now - 2 * day);
}

const allowedAudioHost = /^(?:www\.|tamil\.|cdn\.)?cfcindia\.(?:com|org)$/;
async function verifyPlayable(value: string, request = fetch) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || !allowedAudioHost.test(url.hostname) || url.port ||
    url.username || url.password || !/\.mp3$/i.test(url.pathname)) throw new Error('Untrusted audio media');
  const res = await request(url.href, { redirect: 'error', signal: AbortSignal.timeout(10_000), headers: { Range: 'bytes=0-255' } });
  try {
    if (!res.ok || !res.body || !/^audio\/(mpeg|mp3)\b/i.test(res.headers.get('content-type') || '')) {
      throw new Error('Audio response is not playable');
    }
    const reader = res.body.getReader();
    try {
      const { value } = await reader.read();
      const id3 = value && value[0] === 0x49 && value[1] === 0x44 && value[2] === 0x33;
      const frame = value && value[0] === 0xff && (value[1] & 0xe0) === 0xe0;
      if (!id3 && !frame) throw new Error('Audio header is not recognizable');
    } finally { await reader.cancel(); }
  } finally {
    if (!res.body?.locked) await res.body?.cancel().catch(() => undefined);
  }
}

@Injectable()
export class AudioNoticesService {
  constructor(private readonly prisma: PrismaService) {}

  async ingest(secret: string | undefined, body: unknown) {
    const scope = audioNoticeScope();
    const configured = process.env.AUDIO_NOTICE_RELAY_SECRET;
    if (!scope || !configured || configured.length < 32) throw new NotFoundException();
    if (!secret || secret.length > 512 || !timingSafeEqual(Buffer.from(digest(secret)), Buffer.from(digest(configured)))) {
      throw new UnauthorizedException();
    }
    const revision = (body as { revision?: unknown } | null)?.revision;
    if (!body || Object.keys(body).length !== 1 || typeof revision !== 'string' || !shaPattern.test(revision)) {
      throw new BadRequestException('Expected a full lowercase release revision SHA');
    }

    // Shared checkpoint/receipt tables, independently namespaced from articles.
    const receiptKey = { scope_revision: { scope, revision } };
    if (await this.prisma.articleNoticeReceipt.findUnique({ where: receiptKey })) return accepted;
    const prior = await this.prisma.articleNoticeCheckpoint.findUnique({ where: { scope } });
    const seen = new Set((prior?.seen ?? []) as string[]);
    const now = new Date();
    let notices: Array<{ id: string; targetId: string; targetName: string; articleLanguage: string }>;
    try {
      const ref = await readJson('https://api.github.com/repos/' + repository + '/git/ref/heads/main', 8192) as { object?: { type?: string; sha?: string } };
      const head = ref.object?.sha;
      if (ref.object?.type !== 'commit' || typeof head !== 'string' || !shaPattern.test(head)) throw new Error('Missing release main');
      if (head !== revision && (!prior || await compareRevisions(revision, head) !== 'ahead')) {
        throw new ConflictException('Revision is not on release main');
      }
      if (prior) {
        const order = await compareRevisions(prior.revision, revision);
        if (order === 'behind' || order === 'identical') return accepted;
        if (order !== 'ahead') throw new ConflictException('Release main diverged from the checkpoint');
      }
      const base = 'https://raw.githubusercontent.com/' + repository + '/' + revision + '/audio/';
      const records = parseAudioPublications(await readJson(base + 'publications.json', 6_000_000));
      const candidates = newAudioPublications(records, prior ? seen : null, now.getTime());
      const catalog = candidates.length ? await readJson(base + 'catalog.json', 2_000_000) : [];
      const seriesIds = new Set(Array.isArray(catalog) ? catalog.map((item) => item?.id) : []);
      notices = await Promise.all(candidates.map(async (record) => {
        if (!seriesIds.has(record.seriesId)) throw new Error('Audio series is not published in the catalog');
        const series = await readJson(base + 'series/' + record.seriesId + '.json', 8_000_000) as { id?: unknown; tracks?: Array<{ id?: unknown; seriesId?: unknown; title?: unknown; audioUrl?: unknown }> };
        const tracks = Array.isArray(series?.tracks) ? series.tracks.filter((item) => item?.id === record.trackId) : [];
        const track = tracks[0];
        if (series?.id !== record.seriesId || tracks.length !== 1 || track?.seriesId !== record.seriesId ||
          typeof track.title !== 'string' || !track.title.trim() || typeof track.audioUrl !== 'string') {
          throw new Error('Audio track does not exist in the published series');
        }
        await verifyPlayable(track.audioUrl);
        return { id: 'audio-' + digest(record.sourceId), targetId: target(record),
          targetName: Array.from(track.title.trim()).slice(0, 120).join(''), articleLanguage: record.language };
      }));
      for (const record of records) for (const key of identityKeys(record)) seen.add(key);
      if (seen.size > 100_000) throw new Error('Audio checkpoint exceeds limit');
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      throw new ServiceUnavailableException('Release audio assets could not be verified');
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        if (prior) {
          const changed = await tx.articleNoticeCheckpoint.updateMany({
            where: { scope, revision: prior.revision }, data: { revision, seen: [...seen] },
          });
          if (changed.count !== 1) throw new ConflictException('Audio checkpoint advanced concurrently');
        } else {
          await tx.articleNoticeCheckpoint.create({ data: { scope, revision, seen: [...seen] } });
        }
        await tx.articleNoticeReceipt.create({ data: { scope, revision } });
        if (notices.length) await tx.contentNotice.createMany({ data: notices.map((notice) => ({
          ...notice, kind: 'audio_added', articleScope: scope, releaseRevision: revision,
          publishedAt: now, followers: [], nextAttempt: now, expiresAt: new Date(now.getTime() + day),
        })) });
      });
    } catch (error) {
      if (await this.prisma.articleNoticeReceipt.findUnique({ where: receiptKey })) return accepted;
      throw error;
    }
    return accepted;
  }
}
