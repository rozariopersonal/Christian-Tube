import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { VideosService } from './videos.service';

describe('Video search hydration (PostgreSQL)', () => {
  const queries: string[] = [];
  const db = new PrismaClient({ log: [{ emit: 'event', level: 'query' }] });
  db.$on('query', (event) => queries.push(event.query));
  const prefix = 'search-test-' + randomUUID();
  const [active, inactive] = [prefix + '-channel-a', prefix + '-channel-b'];
  const [group, hiddenGroup] = [prefix + '-group-a', prefix + '-group-b'];
  const ids = Array.from({ length: 8 }, (_, i) => prefix + '-video-' + i);
  const service = new VideosService(db as any, {} as any, {} as any);
  const legacy = new VideosService({ video: db.video } as any, {} as any, {} as any);
  const warn = jest.spyOn((service as any).logger, 'warn');
  const hydrate = (target: VideosService, query?: any) =>
    (target as any).fetchEnrichedByIds([...ids, ids[0], prefix + '-missing'], query);

  beforeAll(async () => {
    await db.$connect();
    await db.channel.createMany({ data: [
      { id: active, name: 'Active', thumbnail: 'image', subscriberCount: '123', isActive: true },
      { id: inactive, name: 'Inactive', isActive: false },
    ] });
    await db.videoGroup.createMany({ data: [
      { id: group, name: 'Group', slug: group, iconName: 'book', iconColor: 'accent', isActive: true },
      { id: hiddenGroup, name: 'Hidden', slug: hiddenGroup, isActive: false },
    ] });
    const sources = [
      { channelId: active }, { channelId: inactive }, { groupId: group },
      { groupId: hiddenGroup }, {}, { channelId: active, type: 'SHORT' as const },
      { channelId: active, mediaKind: 'SONG' as const },
      { channelId: active, groupId: hiddenGroup },
    ];
    await db.video.createMany({ data: sources.map((source, i) => ({
      id: ids[i], title: 'Title ' + i, description: 'Description ' + i,
      thumbnail: 'thumbnail', channelName: 'Channel', publishedAt: new Date('2025-01-01T00:00:00Z'),
      duration: '12:34', category: i % 2 ? 'Other' : 'Teaching',
      tags: ['faith'], metadata: { example: i }, creatorEmail: 'test@example.invalid',
      clipStartTime: 1.25, ...source,
    })) });
  });

  afterAll(async () => {
    await db.video.deleteMany({ where: { id: { in: ids } } });
    await db.channel.deleteMany({ where: { id: { in: [active, inactive] } } });
    await db.videoGroup.deleteMany({ where: { id: { in: [group, hiddenGroup] } } });
    await db.$disconnect();
    warn.mockRestore();
  });

  it('matches Prisma results across visibility, type, source and category filters', async () => {
    const filters = [
      undefined, { type: 'VIDEO' }, { type: 'SHORT' }, { type: 'ALL' },
      { category: 'Teaching' }, { category: 'All' }, { category: "x' OR TRUE --" },
      { channelId: active }, { channelIds: active + ', ' + inactive },
      { groupId: group }, { groupIds: [group, hiddenGroup] },
      { channelId: active, groupId: group },
      { channelIds: [active], includeGroups: 'true' },
      { channelIds: [active], includeGroups: 'false' },
      { type: 'SHORT', category: 'Teaching' },
    ];
    for (const filter of filters) {
      expect(await hydrate(service, filter)).toEqual(await hydrate(legacy, filter));
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('uses one SQL statement and rechecks visibility after a source is disabled', async () => {
    queries.length = 0;
    const before = await hydrate(service);
    await new Promise(setImmediate);
    expect(queries).toHaveLength(1);
    expect(before.map((video: any) => video.id)).toContain(ids[0]);
    await db.channel.update({ where: { id: active }, data: { isActive: false } });
    const after = await hydrate(service);
    expect(after.map((video: any) => video.id)).not.toContain(ids[0]);
    expect(after.map((video: any) => video.id)).toContain(ids[2]);
    expect(warn).not.toHaveBeenCalled();
  });
});
