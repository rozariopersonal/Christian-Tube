import {
  BadRequestException, ConflictException, Injectable, Logger, NotFoundException,
  ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';

const repository = 'rozariopersonal/Christian-Tube-Releases';
const api = 'https://api.github.com/repos/' + repository;
const raw = 'https://raw.githubusercontent.com/' + repository;
const alphaScope = 'ct:christian_tube_alpha';
const day = 86_400_000;
const accepted = { accepted: true } as const;
const validSha = /^[0-9a-f]{40}$/;
const validLang = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/;
const validDate = /^\d{4}-\d{2}-\d{2}$/;

function alphaArticleScope() {
  return process.env.INSTANCE_ID === 'christian_tube' &&
    process.env.CACHE_PREFIX === alphaScope ? alphaScope : null;
}

export function articleNoticeScope() {
  return process.env.ARTICLE_NOTICES_ENABLED === 'true' ? alphaArticleScope() : null;
}

type Article = { id: string; lang: string; title: string; date: string };
const key = (article: Article) => article.lang + ':' + article.id;
const digest = (value: string) => createHash('sha256').update(value).digest();

export async function readJson(url: string, max: number): Promise<unknown> {
  const response = await fetch(url, {
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
    headers: { 'Cache-Control': 'no-cache', 'User-Agent': 'ChristianApp-Article-Notices' },
  });
  if (!response.ok || !response.body) throw new Error('Release source not available');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > max) throw new Error('Release asset exceeds size limit');
      chunks.push(chunk.value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

// GitHub status describes the head (right side) relative to the base.
export async function compareRevisions(base: string, head: string): Promise<unknown> {
  if (!validSha.test(base) || !validSha.test(head)) throw new Error('Invalid release comparison');
  if (base === head) return 'identical';
  const comparison = await readJson(api + '/compare/' + base + '...' + head + '?per_page=1', 6_000_000) as { status?: unknown };
  return comparison.status;
}

export function parseArticleIndex(value: unknown): Article[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 35_000) {
    throw new Error('Invalid article index');
  }
  const articles = new Map<string, Article>();
  for (const row of value) {
    if (!row || typeof row !== 'object' || typeof row.lang !== 'string' ||
      row.lang.length > 20 || !validLang.test(row.lang) ||
      typeof row.date !== 'string' || !validDate.test(row.date) ||
      row.id !== row.date.replace(/-/g, '_')) {
      throw new Error('Invalid article index row');
    }
    const article = { id: row.id, lang: row.lang, title: typeof row.title === 'string' ? row.title.slice(0, 1025) : '', date: row.date };
    if (articles.has(key(article))) throw new Error('Duplicate article index entry');
    articles.set(key(article), article);
  }
  return [...articles.values()];
}

export function freshArticle(article: Article, now: Date): boolean {
  const midnight = Math.floor(now.getTime() / day) * day;
  const published = Date.parse(article.date);
  return published >= midnight - 2 * day && published <= midnight &&
    new Date(published).toISOString().slice(0, 10) === article.date;
}

@Injectable()
export class ArticleNoticesService {
  private readonly logger = new Logger(ArticleNoticesService.name);
  constructor(private readonly prisma: PrismaService) {}

  private authenticate(scope: string | null, secret: string | undefined, body: unknown) {
    const configured = process.env.ARTICLE_NOTICE_RELAY_SECRET;
    if (!scope || !configured || configured.length < 32) throw new NotFoundException();
    if (typeof secret !== 'string' || secret.length > 512 || !timingSafeEqual(digest(secret), digest(configured))) {
      throw new UnauthorizedException();
    }
    const revision = (body as { revision?: unknown } | null)?.revision;
    if (!body || typeof body !== 'object' || Object.keys(body).length !== 1 ||
      typeof revision !== 'string' || !validSha.test(revision)) {
      throw new BadRequestException('Expected a full lowercase release revision SHA');
    }
    return revision;
  }

  async baseline(secret: string | undefined, body: unknown) {
    // Baseline is allowed before delivery is enabled, only in Alpha.
    // This method never touches the content-notice outbox.
    const scope = alphaArticleScope();
    const revision = this.authenticate(scope, secret, body);
    const where = { scope };
    const result = (status: 'initialized' | 'already_initialized', storedRevision: string) =>
      ({ accepted: true, mode: 'baseline', status, revision: storedRevision } as const);
    const previous = await this.prisma.articleNoticeCheckpoint.findUnique({ where });
    if (previous) return result('already_initialized', previous.revision);

    let seen: string[];
    try {
      const ref = await readJson(api + '/git/ref/heads/main', 8_192) as { object?: { type?: string; sha?: string } };
      if (ref.object?.type !== 'commit' || ref.object.sha !== revision) {
        throw new ConflictException('Baseline revision is not current release main');
      }
      seen = parseArticleIndex(await readJson(raw + '/' + revision + '/articles/articles_index.json', 8_000_000)).map(key);
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      throw new ServiceUnavailableException('Release baseline could not be verified');
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.articleNoticeCheckpoint.create({ data: { scope, revision, seen } });
        await tx.articleNoticeReceipt.create({ data: { scope, revision } });
      });
    } catch (error) {
      const winner = await this.prisma.articleNoticeCheckpoint.findUnique({ where });
      if (winner) return result('already_initialized', winner.revision);
      throw error;
    }
    return result('initialized', revision);
  }

  async ingest(secret: string | undefined, body: unknown) {
    const scope = articleNoticeScope();
    const revision = this.authenticate(scope, secret, body);
    const receiptKey = { scope_revision: { scope, revision } };
    if (await this.prisma.articleNoticeReceipt.findUnique({ where: receiptKey })) return accepted;
    const previous = await this.prisma.articleNoticeCheckpoint.findUnique({ where: { scope } });
    const seen = new Set((previous?.seen ?? []) as string[]);
    const now = new Date();
    let candidates: Article[];

    try {
      // Baseline only current main. After baseline, a delayed callback may
      // name an earlier immutable commit (e.g. an intervening audio publish).
      // Certify its ancestry on the trusted branch before accepting it.
      const ref = await readJson(api + '/git/ref/heads/main', 8_192) as { object?: { type?: string; sha?: string } };
      const head = ref.object?.sha;
      if (ref.object?.type !== 'commit' || typeof head !== 'string' || !validSha.test(head)) {
        throw new Error('Release main reference is not available');
      }
      if (head !== revision) {
        if (!previous || await compareRevisions(revision, head) !== 'ahead') {
          throw new ConflictException('Revision is not on release main');
        }
      }
      if (previous) {
        const order = await compareRevisions(previous.revision, revision);
        if (order === 'behind' || order === 'identical') return accepted;
        if (order !== 'ahead') throw new ConflictException('Release main diverged from the checkpoint');
      }

      const articles = parseArticleIndex(await readJson(raw + '/' + revision + '/articles/articles_index.json', 8_000_000));
      const hasTitle = (article: Article) => Boolean(article.title.trim()) && article.title.length <= 1024;
      const malformedTitles = articles.filter((article) => !hasTitle(article)).length;
      // Old rows with unusable titles still enter the seen ledger, so title
      // repairs cannot create a notification. An unusable new row is not acknowledged.
      if (malformedTitles) this.logger.debug(`Article index has ${malformedTitles} entries without a usable title`);
      candidates = previous ? articles.filter((article) => !seen.has(key(article)) && freshArticle(article, now)) : [];
      if (candidates.some((article) => !hasTitle(article))) throw new Error('A new article has no usable title');
      if (candidates.length > 30) throw new Error('Article notice batch exceeds limit');
      for (let offset = 0; offset < candidates.length; offset += 5) {
        await Promise.all(candidates.slice(offset, offset + 5).map((article) => this.verifyArticle(revision, article)));
      }
      for (const article of articles) seen.add(key(article));
      if (seen.size > 100_000) throw new Error('Article notice ledger exceeds limit');
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      throw new ServiceUnavailableException('Release article assets could not be verified');
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        if (previous) {
          const changed = await tx.articleNoticeCheckpoint.updateMany({
            where: { scope, revision: previous.revision },
            data: { revision, seen: [...seen] },
          });
          if (changed.count !== 1) throw new ConflictException('Release checkpoint advanced concurrently');
        } else {
          await tx.articleNoticeCheckpoint.create({ data: { scope, revision, seen: [...seen] } });
        }
        await tx.articleNoticeReceipt.create({ data: { scope, revision } });
        if (candidates.length) {
          await tx.contentNotice.createMany({ data: candidates.map((article) => ({
            id: randomUUID(), kind: 'article_added', targetId: article.id,
            targetName: Array.from(article.title.trim()).slice(0, 120).join(''),
            articleLanguage: article.lang, releaseRevision: revision, articleScope: scope,
            publishedAt: now, followers: [], nextAttempt: now, expiresAt: new Date(now.getTime() + day),
          })) });
        }
      });
    } catch (error) {
      // A concurrent replay is successful only if its receipt committed.
      if (await this.prisma.articleNoticeReceipt.findUnique({ where: receiptKey })) return accepted;
      throw error;
    }
    return accepted;
  }

  private async verifyArticle(revision: string, article: Article) {
    const folder = article.lang === 'en' ? 'wftw' : article.lang;
    const body = await readJson(raw + '/' + revision + '/articles/' + folder + '/' + article.id + '.json', 512_000) as { id?: string; date?: string; title?: string; lines?: unknown[] };
    if (body?.id !== article.id || body.date !== article.date || body.title !== article.title ||
      !Array.isArray(body.lines) || body.lines.length < 2 ||
      !body.lines.every((line, index) => line && typeof line === 'object' &&
        (line as { line?: number }).line === index + 1 && typeof (line as { text?: string }).text === 'string')) {
      throw new Error('Release article body is not readable');
    }
  }
}
