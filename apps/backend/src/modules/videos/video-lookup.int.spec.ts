import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { VideosService } from './videos.service';

describe('Public video lookup (PostgreSQL)', () => {
  const db = new PrismaService();
  const prefix = 'lookup-' + randomUUID();
  const active = prefix + '-active';
  const inactive = prefix + '-inactive';
  const service = new VideosService(db, {} as any, {} as any);

  beforeAll(async () => {
    await db.$connect();
    await db.channel.createMany({ data: [
      { id: active, name: 'Active', isActive: true },
      { id: inactive, name: 'Inactive', isActive: false },
    ] });
    const common = {
      title: 'Test', description: '', thumbnail: '', channelName: 'Test',
      publishedAt: new Date(), duration: '10:00',
    };
    await db.video.createMany({ data: [
      { ...common, id: prefix + '-video', channelId: active },
      { ...common, id: prefix + '-hidden', channelId: inactive },
      { ...common, id: prefix + '-short', channelId: active, type: 'SHORT' },
      { ...common, id: prefix + '-song', channelId: active, mediaKind: 'SONG' },
    ] });
  });

  afterAll(async () => {
    await db.video.deleteMany({ where: { id: { startsWith: prefix } } });
    await db.channel.deleteMany({ where: { id: { in: [active, inactive] } } });
    await db.$disconnect();
  });

  it('returns only visible videos in requested order', async () => {
    const result = await service.lookupPublicVideos([
      prefix + '-hidden', prefix + '-short', prefix + '-song', prefix + '-video',
    ]);
    expect(result.map((video) => video.id)).toEqual([prefix + '-video']);
    expect(result[0].channelName).toBe('Test');
  });
});
