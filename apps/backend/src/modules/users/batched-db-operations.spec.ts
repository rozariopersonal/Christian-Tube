import { UsersService } from './users.service';
import { UserItemsService } from '../user-items/user-items.service';
import { loadWatchState } from './watch-state-batch';

describe('batched user database operations', () => {
  function setup() {
    const db: any = {
      user: { upsert: jest.fn().mockResolvedValue({}) },
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    return { db, users: new UsersService(db, { get: () => [] } as any), items: new UserItemsService(db) };
  }
  it('writes 100 distinct watch items in one statement and preserves result order', async () => {
    const { db, users } = setup();
    const inputs = Array.from({length: 100}, (_, i) => ({
      opId: 'op' + i, itemType: 'video_completion' as const, itemId: ' v' + i + ' ',
      positionSeconds: 50, clientUpdatedAt: 1000,
    }));
    const result = await users.upsertWatchItemsBatch('u', 'u@example.org', inputs);
    expect(result.results).toEqual(inputs.map(x => ({ opId: x.opId, status: 'ok' })));
    expect(db.$executeRaw).toHaveBeenCalledTimes(1);
    const sql = db.$executeRaw.mock.calls[0][0];
    expect(sql.sql).toContain('jsonb_to_recordset');
    const rows = JSON.parse(sql.values[1]);
    expect(rows[0]).toMatchObject({ itemId:'v0', positionSeconds:0, durationSeconds:0, payloadJson:null });
  });
  it('keeps duplicate ordering and falls back to individual errors after a batch failure', async () => {
    const { db, users } = setup();
    db.$executeRaw.mockRejectedValueOnce(new Error('batch')).mockResolvedValueOnce(1)
      .mockRejectedValueOnce({code:'P2003'}).mockRejectedValueOnce(new Error('retry'));
    const result = await users.upsertWatchItemsBatch('u', 'u@example.org', [
      {itemType:'video_history', itemId:'a'}, {itemType:'video_history', itemId:'b'},
      {itemType:'video_history', itemId:'c'}, {itemType:'video_history', itemId:''},
    ]);
    expect(result.results.map(x => x.status)).toEqual(['ok','rejected','retry','rejected']);
    db.$executeRaw.mockResolvedValue(1);
    await users.upsertWatchItemsBatch('u', 'u@example.org', [
      {itemType:'video_history', itemId:'a'}, {itemType:'video_history', itemId:'a'},
    ]);
    expect(db.$executeRaw).toHaveBeenCalledTimes(6);
  });
  it('chunks watch and reading items at 100 and handles duplicate reading IDs sequentially', async () => {
    const { db, users, items } = setup();
    await users.upsertWatchItemsBatch('u','u@example.org',
      Array.from({length:101},(_,i)=>({itemType:'video_history',itemId:String(i)})));
    expect(db.$executeRaw).toHaveBeenCalledTimes(2);
    db.$executeRaw.mockClear();
    const result = await items.upsertBatch('u','u@example.org', Array.from({length:101},(_,i)=>({
      id:String(i),itemType:'bookmark',feature:'bible',targetId:' t ',createdAt:1000,clientUpdatedAt:2000,
    })));
    expect(result.results.every(x=>x.status==='ok')).toBe(true);
    expect(db.$executeRaw).toHaveBeenCalledTimes(2);
    const rows = JSON.parse(db.$executeRaw.mock.calls[0][0].values[1]);
    expect(rows[0]).toMatchObject({targetId:'t',clientUpdatedAt:new Date(2000).toISOString()});
    db.$executeRaw.mockClear();
    await items.upsertBatch('u','u@example.org',[
      {id:'same',itemType:'note'}, {id:'same',itemType:'note'},
    ]);
    expect(db.$executeRaw).toHaveBeenCalledTimes(2);
  });
  it('falls back after a reading batch error and reports each outcome', async () => {
    const { db, items } = setup();
    db.$executeRaw.mockRejectedValueOnce(new Error('batch')).mockResolvedValueOnce(1)
      .mockRejectedValueOnce({status:400}).mockRejectedValueOnce(new Error('retry'));
    const result = await items.upsertBatch('u','u@example.org',[
      {id:'a',itemType:'note'}, {id:'b',itemType:'note'}, {id:'c',itemType:'note'},
      {id:'d',itemType:'invalid'},
    ]);
    expect(result.results.map(x=>x.status)).toEqual(['ok','rejected','retry','rejected']);
  });
  it('groups the single watch-state query by category', async () => {
    const { db } = setup();
    db.$queryRaw.mockResolvedValue([
      {itemType:'video_history',itemId:'a'}, {itemType:'video_history',itemId:'b'},
      {itemType:'audio_playback',itemId:'audio'},
    ]);
    const groups = await loadWatchState(db,'u');
    expect(groups.get('video_history')).toHaveLength(2);
    expect(groups.get('audio_playback')).toHaveLength(1);
    expect(db.$queryRaw.mock.calls[0][0].sql).toContain('UNION ALL');
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
  });
});

