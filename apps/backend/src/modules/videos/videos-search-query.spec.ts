import { VideosService } from './videos.service';

describe('video search SQL', () => {
  it('uses bound search parameters in each indexed trigram branch', async () => {
    const tx = { $executeRawUnsafe: jest.fn().mockResolvedValue(0),
      $queryRawUnsafe: jest.fn().mockResolvedValue([{ id: 'v1' }]) };
    const db = { $transaction: jest.fn((fn: any) => fn(tx)), $queryRawUnsafe: jest.fn() };
    const service = new VideosService(db as any, {} as any, {} as any);
    await expect((service as any).lexicalSearchIds({}, 'hebrews', 20, 0)).resolves.toEqual(['v1']);
    const [sql, ...params] = tx.$queryRawUnsafe.mock.calls[0];
    expect(sql).toContain('trgm_matches AS');
    expect(sql).toContain('WHERE $2 <% v.title');
    expect(sql).toContain('AND $2 <% g.name');
    expect(sql).toContain('LIMIT $4');
    expect(params).toEqual(['VIDEO', 'hebrews', 'hebrews', 100, 20, 0]);
  });
});
