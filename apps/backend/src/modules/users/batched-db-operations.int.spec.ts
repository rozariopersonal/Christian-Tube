import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';
import { UserItemsService } from '../user-items/user-items.service';
import { loadWatchState } from './watch-state-batch';

describe('User batch operations (PostgreSQL)', () => {
  const db = new PrismaService();
  const id = 'batch-' + randomUUID(), email = id + '@example.invalid';
  const users = new UsersService(db, { get: () => [] } as any);
  const items = new UserItemsService(db);
  beforeAll(async () => { await db.$connect(); await users.syncUser({id,email}); });
  afterAll(async () => { await db.user.deleteMany({where:{id}}); await db.$disconnect(); });

  it('keeps newer values and payloads across bulk watch writes and duplicate keys', async () => {
    const at=Date.now()-60000;
    const input=Array.from({length:100},(_,i)=>({itemType:'video_history' as const,itemId:'v'+i,
      positionSeconds:i,durationSeconds:200,payloadJson:'{"v":1}',clientUpdatedAt:at}));
    expect((await users.upsertWatchItemsBatch(id,email,input)).results.every(x=>x.status==='ok')).toBe(true);
    await users.upsertWatchItemsBatch(id,email,[
      {...input[0],positionSeconds:99,clientUpdatedAt:at-1000},
      {...input[1],positionSeconds:50,payloadJson:null,clientUpdatedAt:at+1000},
    ]);
    const rows=await db.userWatchItem.findMany({where:{userId:id,itemType:'video_history'},orderBy:{itemId:'asc'}});
    expect(rows).toHaveLength(100);
    expect(rows.find(r=>r.itemId==='v0')?.positionSeconds).toBe(0);
    expect(rows.find(r=>r.itemId==='v1')).toMatchObject({positionSeconds:50,payloadJson:'{"v":1}'});
    await users.upsertWatchItemsBatch(id,email,[
      {...input[2],positionSeconds:7,clientUpdatedAt:at+2000},
      {...input[2],positionSeconds:9,clientUpdatedAt:at+3000},
    ]);
    expect((await db.userWatchItem.findUnique({where:{userId_itemType_itemId:{userId:id,itemType:'video_history',itemId:'v2'}}}))?.positionSeconds).toBe(9);
  });
  it('preserves reading item timestamps and null payloads in bulk updates', async () => {
    const at=Date.now()-60000;
    const input=Array.from({length:100},(_,i)=>({id:'r'+i,itemType:'bookmark',feature:'bible',
      payloadJson:'{"v":1}',clientUpdatedAt:at}));
    await items.upsertBatch(id,email,input);
    await items.upsertBatch(id,email,[
      {...input[0],text:'old',clientUpdatedAt:at-1000},
      {...input[1],text:'new',payloadJson:null,clientUpdatedAt:at+1000},
    ]);
    const rows=await db.userItem.findMany({where:{userId:id}});
    expect(rows).toHaveLength(100);
    expect(rows.find(r=>r.id==='r0')?.text).toBe('');
    expect(rows.find(r=>r.id==='r1')).toMatchObject({text:'new',payloadJson:'{"v":1}'});
  });
  it('keeps each watch-state category limit and filters deleted playheads', async () => {
    await db.userWatchItem.createMany({data:[
      ...Array.from({length:505},(_,i)=>({userId:id,itemType:'watch_later',itemId:'w'+i,clientUpdatedAt:new Date(1000+i)})),
      {userId:id,itemType:'video_playhead',itemId:'gone',isDeleted:true},
      {userId:id,itemType:'video_playhead',itemId:'active'},
      {userId:id,itemType:'video_completion',itemId:'done',isDeleted:true},
      {userId:id,itemType:'audio_playback',itemId:'audio'},
    ]});
    const groups=await loadWatchState(db,id);
    expect(groups.get('watch_later')).toHaveLength(500);
    expect(groups.get('video_playhead')?.map(x=>x.itemId)).toEqual(['active']);
    expect(groups.get('video_completion')?.[0].isDeleted).toBe(true);
    expect(groups.get('audio_playback')).toHaveLength(1);
  });
});

