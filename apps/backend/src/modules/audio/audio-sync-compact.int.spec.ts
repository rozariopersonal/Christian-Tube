import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AudioService } from './audio.service';

describe('compact audio sync against PostgreSQL', () => {
  const db = new PrismaService();
  const prefix = 'audio-sync-test-' + randomUUID();
  const ids = ['tracks', 'metadata', 'hidden'].map((id) => prefix + '-' + id);
  const old = new Date('2099-01-01T00:00:00Z');
  const changed = new Date('2099-02-01T00:00:00Z');
  const since = new Date('2099-01-15T00:00:00Z').getTime();
  const service = new AudioService(db);

  beforeAll(async () => {
    await db.$connect();
    await db.videoGroup.create({ data: { id: prefix, slug: prefix, name: 'Hidden', isActive: false } });
    await db.audioSeries.createMany({ data: [
      { id: ids[0], title: 'Tracks', updatedAt: old },
      { id: ids[1], title: 'Metadata', updatedAt: changed },
      { id: ids[2], title: 'Hidden', groupId: prefix, updatedAt: changed },
    ] });
    await db.audioTrack.createMany({ data: [
      { id: prefix + '-new', seriesId: ids[0], title: 'New', audioUrl: 'new', updatedAt: changed },
      { id: prefix + '-old', seriesId: ids[0], title: 'Old', audioUrl: 'old', updatedAt: old },
      { id: prefix + '-hidden', seriesId: ids[2], title: 'Hidden', audioUrl: 'hidden', updatedAt: changed },
    ] });
  });

  afterAll(async () => {
    await db.audioSeries.deleteMany({ where: { id: { in: ids } } });
    await db.videoGroup.deleteMany({ where: { id: prefix } });
    await db.$disconnect();
  });

  it('matches legacy deltas while excluding hidden series and nested track copies', async () => {
    const legacy = await service.getSyncData(since);
    const compact = await service.getSyncData(since, true);
    const normalize = (rows: any[]) => rows.filter((s) => ids.includes(s.id))
      .map((s) => ({ ...s, tracks: s.tracks.map(({ series: _series, ...track }) => track) }))
      .sort((a, b) => a.id.localeCompare(b.id));
    expect(normalize(compact)).toEqual(normalize(legacy));
    expect(compact.filter((s) => ids.includes(s.id))).toHaveLength(2);
    const tracks = compact.find((s) => s.id === ids[0])!.tracks;
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toHaveProperty('id', prefix + '-new');
    expect(tracks[0]).not.toHaveProperty('series');
    expect(compact.find((s) => s.id === ids[1])?.tracks).toEqual([]);
  });
});
