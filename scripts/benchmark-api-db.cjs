/* Run against an isolated, production-shaped database and a running backend.
 * CT_BENCH_CONFIG points to a private JSON file. Never use production credentials.
 */
let PrismaClient;
try { ({ PrismaClient } = require('@prisma/client')); }
catch { ({ PrismaClient } = require('../apps/backend/node_modules/@prisma/client')); }
const { createHmac, createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const { performance } = require('node:perf_hooks');

const config = JSON.parse(fs.readFileSync(process.env.CT_BENCH_CONFIG, 'utf8'));
if (!config.databaseUrl || !config.jwtSecret || !config.baseUrl || !config.role) {
  throw new Error('Missing benchmark configuration');
}
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(config.baseUrl)) {
  throw new Error('Benchmark requests must target a loopback API');
}
const dbUrl = new URL(config.databaseUrl);
if (!/^ct-api-bench-db-[a-z0-9-]+$/.test(dbUrl.hostname) || dbUrl.pathname !== '/bench' ||
    !['postgres', 'ct_bench_app'].includes(decodeURIComponent(dbUrl.username)) || config.role !== 'ct_bench_app') {
  throw new Error('Benchmark requires the isolated ct-api-bench-db-* /bench database and ct_bench_app role');
}
const db = new PrismaClient({ datasources: { db: { url: config.databaseUrl } } });
const samples = Math.max(1, Math.min(10, Number(config.samples) || 3));
const enc = x => Buffer.from(JSON.stringify(x)).toString('base64url');
function token(sub, email) {
  const now = Math.floor(Date.now() / 1000);
  const data = enc({ alg: 'HS256', kid: 'v1' }) + '.' + enc({
    sub, sid: 'ct-bench-session', email, typ: 'access', iss: 'christian-tube',
    aud: 'christian-tube-api', iat: now, exp: now + 7200,
  });
  return data + '.' + createHmac('sha256', config.jwtSecret).update(data).digest('base64url');
}
const tokens = {
  user: token('ct-bench-user', 'bench-user@example.invalid'),
  admin: token('ct-bench-admin', 'bench-admin@example.invalid'),
};
async function first(sql) {
  const rows = await db.$queryRawUnsafe(sql);
  return rows[0]?.id;
}
async function stats() {
  const rows = await db.$queryRawUnsafe(`SELECT queryid::text AS id, calls::text, rows::text,
    total_exec_time AS ms, shared_blks_hit::text AS hits, shared_blks_read::text AS reads,
    temp_blks_written::text AS temp, left(query, 5000) AS query
    FROM pg_stat_statements WHERE toplevel
    AND dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
    AND userid = (SELECT oid FROM pg_roles WHERE rolname = $1)`, config.role);
  return new Map(rows.map(r => [r.id, r]));
}
function delta(before, after) {
  const result = { calls: 0, rows: 0, sqlMs: 0, sharedReads: 0, tempWrites: 0, statements: [] };
  for (const [id, row] of after) {
    const prev = before.get(id);
    const calls = Number(row.calls) - Number(prev?.calls || 0);
    if (calls <= 0) continue;
    const ms = Number(row.ms) - Number(prev?.ms || 0);
    const rows = Number(row.rows) - Number(prev?.rows || 0);
    const reads = Number(row.reads) - Number(prev?.reads || 0);
    result.calls += calls; result.rows += rows; result.sqlMs += ms;
    result.sharedReads += reads; result.tempWrites += Number(row.temp) - Number(prev?.temp || 0);
    // Only SQL verbs and relation names are retained. Parameter values and query text stay private.
    const verb = row.query.match(/^\s*(\w+)/)?.[1]?.toUpperCase() || 'OTHER';
    const tables = [...new Set([...row.query.matchAll(/(?:FROM|JOIN|INTO|UPDATE)\s+"(?:public"\.)?"?([A-Za-z_][A-Za-z_0-9]*)"/gi)].map(m => m[1]))];
    result.statements.push({ id, verb, tables, calls, rows, ms: +ms.toFixed(2) });
  }
  result.sqlMs = +result.sqlMs.toFixed(2);
  result.statements.sort((a, b) => b.ms - a.ms);
  return result;
}
const q = s => encodeURIComponent(s);
const cleanup = [];
async function fixture(model, data) {
  const id = 'ct-bench-' + randomUUID();
  const row = await db[model].create({data: {...data, id}});
  cleanup.push([model, {id}]);
  return row;
}
async function main() {
  // Reset only the named synthetic accounts in the isolated database.
  await db.user.deleteMany({where: {OR: [{id:'ct-bench-user',email:'bench-user@example.invalid'}, {id:'ct-bench-admin',email:'bench-admin@example.invalid'}]}});
  await db.user.createMany({data: [{id:'ct-bench-user',email:'bench-user@example.invalid',role:'USER'},
    {id:'ct-bench-admin',email:'bench-admin@example.invalid',role:'ADMIN'}]});
  const [video, channel, group, series, track, youtube] = await Promise.all([
    first(`SELECT id FROM "Video" WHERE "mediaKind" = 'VIDEO' LIMIT 1`),
    first(`SELECT id FROM "Channel" WHERE "isActive" LIMIT 1`),
    first(`SELECT id FROM "VideoGroup" WHERE "isActive" LIMIT 1`),
    first(`SELECT id FROM "AudioSeries" LIMIT 1`),
    first(`SELECT id FROM "AudioTrack" LIMIT 1`),
    first(`SELECT "youtubeVideoId" AS id FROM "AudioTrack" WHERE "youtubeVideoId" IS NOT NULL LIMIT 1`),
  ]);
  const videos = await db.video.findMany({where:{mediaKind:'VIDEO'},select:{id:true},take:100,orderBy:{id:'asc'}});
  if (videos.length < 100) throw new Error('Benchmark requires at least 100 videos');
  const id = randomUUID();
  const playlist = 'ct-bench-playlist-' + id;
  cleanup.push(['shortRequest',{title:'ct-bench-'+id}]);
  const cases = [];
  const add = (method, route, path, auth, body, label) => cases.push({ method, route, path, auth, body, label });
  const get = (route, path = route, auth) => add('GET', route, path, auth, undefined, path.includes('?') ? path.split('?')[1] : undefined);
  const write = (method, route, path, auth, body, label) => add(method, route, path, auth, body, label);
  get('/health');
  for (const p of ['/api/videos?limit=20', '/api/videos?type=SHORT&limit=20',
    '/api/videos?sort=popular&limit=20', '/api/videos?offset=1000&limit=20']) {
    add('GET', '/api/videos', p, undefined, undefined, p.split('?')[1]);
  }
  get('/api/search', '/api/search?q=hebrews&limit=20');
  get('/api/search', '/api/search?q=prayer&sort=latest&limit=20');
  get('/api/videos/:id', '/api/videos/' + q(video));
  get('/api/videos/:id/channel-position', '/api/videos/' + q(video) + '/channel-position');
  write('POST', '/api/videos/caption-status', '/api/videos/caption-status', undefined, { videoIds: [video] });
  get('/api/channels');
  get('/api/channels/:id', '/api/channels/' + q(channel));
  get('/api/video-groups');
  get('/api/audio/catalog');
  get('/api/audio/series/:id', '/api/audio/series/' + q(series) + '?page=1&limit=20');
  get('/api/audio/track-by-youtube/:videoId', '/api/audio/track-by-youtube/' + q(youtube));
  get('/api/audio/search', '/api/audio/search?q=prayer&limit=20');
  get('/api/audio/sync', '/api/audio/sync?since=0');
  get('/api/words', '/api/words?limit=20&seed=1');
  get('/api/words', '/api/words?search=love&limit=20');
  get('/api/bible/search', '/api/bible/search?q=John%203%3A16&limit=10');
  get('/api/bible/search/status'); get('/api/bible/online/status');
  get('/api/embedding/status');
  for (const p of ['/api/users/state','/api/users/preferences','/api/users/article-collections',
    '/api/users/playback','/api/users/playlists','/api/user/items', '/api/channels/subscriptions',
    '/api/notifications','/api/notifications/notices','/api/notifications/channel-revocations',
    '/api/auth/sessions','/api/shorts/quota-status','/api/shorts/my-creations']) get(p, p, 'user');
  get('/api/analytics/recommendations', '/api/analytics/recommendations?deviceId=ct-bench-device&platform=android&surface=feed', 'user');
  for (const p of ['/api/channels/admin/all','/api/channels/requests','/api/channels/requests/summary',
    '/api/video-groups/admin/all','/api/videos/curated','/api/videos/requests',
    '/api/admin/analytics/settings','/api/admin/analytics/heatmap','/api/admin/analytics/activity-grid',
    '/api/admin/analytics/usage-trends','/api/admin/analytics/hidden-gems','/api/admin/analytics/ai-search-quality',
    '/api/sync/status']) get(p, p, 'admin');
  get('/api/users', '/api/users?search=ct-bench', 'admin');
  write('POST','/api/users/sync','/api/users/sync','user',{});
  write('PUT','/api/users/preferences','/api/users/preferences','user',{ themeMode: 'dark' });
  write('PATCH','/api/users/preferences','/api/users/preferences','user',{ accentColor: 'blue' });
  write('POST','/api/users/watch-items/batch','/api/users/watch-items/batch','user',
    {items: Array.from({length: 100}, (_, i) => ({ itemType: 'video_history', itemId: videos[i].id,
      positionSeconds: i, durationSeconds: 200, clientUpdatedAt: Date.now() }))}, '100 watch items');
  write('POST','/api/user/items','/api/user/items','user',
    {items: Array.from({length: 100}, (_, i) => ({ id: 'ct-bench-item-' + i, itemType: 'bookmark',
      feature: 'bible', targetId: 'John', chapter: 3, verseStart: i + 1, clientUpdatedAt: Date.now() }))}, '100 user items');
  write('POST','/api/users/playback','/api/users/playback','user',
    {mediaType: 'audio', trackId: track, positionSeconds: 10, durationSeconds: 100});
  write('POST','/api/users/playlists','/api/users/playlists','user',{id: playlist, title: 'Benchmark'});
  get('/api/users/playlists/:playlistId', '/api/users/playlists/' + q(playlist), 'user');
  write('PATCH','/api/users/playlists/:playlistId','/api/users/playlists/' + q(playlist),'user',{title: 'Benchmark updated'});
  write('POST','/api/users/playlists/:playlistId/items','/api/users/playlists/' + q(playlist) + '/items','user',{videoId: video});
  write('PUT','/api/users/playlists/:playlistId/items/reorder','/api/users/playlists/' + q(playlist) + '/items/reorder','user',{videoIds: [video]});
  write('DELETE','/api/users/playlists/:playlistId/items/:videoId','/api/users/playlists/' + q(playlist) + '/items/' + q(video),'user');
  write('DELETE','/api/users/playlists/:playlistId','/api/users/playlists/' + q(playlist),'user');
  write('POST','/api/channels/:id/subscribe','/api/channels/' + q(channel) + '/subscribe','user',{});
  write('DELETE','/api/channels/:id/subscribe','/api/channels/' + q(channel) + '/subscribe','user');
  write('POST','/api/notifications/device-token','/api/notifications/device-token','user',
    {token:'ct-bench-device-token', platform:'android', instanceId:'christian_tube'});
  write('DELETE','/api/notifications/device-token','/api/notifications/device-token','user',{token:'ct-bench-device-token'});
  write('POST','/api/notifications/read','/api/notifications/read','user',{markAll:true});
  write('POST','/api/analytics/events','/api/analytics/events','user',
    {deviceId:'ct-bench-device', platform:'android', events:[{eventType:'screen_view', featureKey:'video_feed'}]});
  write('POST','/api/analytics/nudge-feedback','/api/analytics/nudge-feedback','user',
    {nudgeId:'ct-bench-nudge', deviceId:'ct-bench-device', platform:'android', featureKey:'video_feed', action:'clicked'});
  add('GET', '/api/users/state', '/api/users/state', 'user', undefined, 'populated');
  add('GET', '/api/user/items', '/api/user/items', 'user', undefined, 'populated');
  write('POST','/api/users/article-collections','/api/users/article-collections','user',
    {key:'en:ct-bench',kind:'favourite',value:true,at:Date.now()});
  get('/api/channels/check-admin', '/api/channels/check-admin?email=bench-admin%40example.invalid');
  const prepare = (method, route, auth, fn) => {
    cases.push({method, route, auth, prepare:fn});
  };
  const session = async () => {
    await db.userSession.upsert({where:{id:'ct-bench-session'},
      create:{id:'ct-bench-session',userId:'ct-bench-user',refreshTokenHash:createHash('sha256').update('ct-bench-refresh').digest('hex'),expiresAt:new Date(Date.now()+86400000)},
      update:{revokedAt:null,revokeReason:null,prevTokenHash:null,refreshTokenHash:createHash('sha256').update('ct-bench-refresh').digest('hex')}});
  };
  cases.push({method:'POST',route:'/api/auth/refresh',prepare:async()=>{await session();return {path:'/api/auth/refresh',body:{sessionId:'ct-bench-session',refreshToken:'ct-bench-refresh'}};}});
  cases.push({method:'POST',route:'/api/auth/logout',auth:'user',prepare:async()=>{await session();return {path:'/api/auth/logout'};}});
  prepare('DELETE','/api/auth/sessions/:id','user',async()=>{await session();return {path:'/api/auth/sessions/ct-bench-session'};});
  for (const [method, suffix, body] of [
    ['GET','',undefined],['POST','/block',{}],['POST','/unblock',{}],['POST','/toggle-block',{}],['DELETE','',undefined]
  ]) prepare(method,'/api/users/:id'+suffix,'admin',async()=>{
    const id='ct-bench-'+randomUUID(), email=id+'@example.invalid';
    await db.user.create({data:{id,email}}); cleanup.push(['user',{id}],['legacyUserSyncExclusion',{userId:id}]);
    return {path:'/api/users/'+q(id)+suffix,body};
  });
  for (const [method,suffix,body] of [
    ['PATCH','/languages',{languages:['en']}],['POST','/suspend',{}],['POST','/activate',{}],
    ['POST','/toggle-active',{}],['DELETE','',undefined]
  ]) prepare(method,'/api/channels/:id'+suffix,'admin',async()=>{
    const row=await fixture('channel',{name:'Benchmark channel'});
    return {path:'/api/channels/'+q(row.id)+suffix,body};
  });
  prepare('POST','/api/channels/request','user',async()=>{
    const channelUrl='UC'+randomUUID().replaceAll('-','').slice(0,22);
    cleanup.push(['channelRequest',{channelUrl}]);
    return {path:'/api/channels/request',body:{channelUrl,channelName:'Benchmark request'}};
  });
  prepare('POST','/api/channels/requests/:id/reject','admin',async()=>{
    const row=await fixture('channelRequest',{channelUrl:'ct-bench-'+randomUUID()});
    return {path:'/api/channels/requests/'+q(row.id)+'/reject',body:{reason:'Benchmark'}};
  });
  prepare('POST','/api/videos/requests/:id/reject','admin',async()=>{
    const row=await fixture('videoRequest',{videoUrl:'ct-bench',youtubeVideoId:'ct-bench-'+randomUUID()});
    return {path:'/api/videos/requests/'+q(row.id)+'/reject',body:{reason:'Benchmark'}};
  });
  for (const method of ['PATCH','DELETE']) prepare(method,'/api/videos/curated/:id','admin',async()=>{
    const videoId='ctb'+randomUUID().replaceAll('-','').slice(0,8);
    await db.video.create({data:{id:videoId,title:'Benchmark',description:'',thumbnail:'',channelName:'Benchmark',
      publishedAt:new Date(),curatedAt:new Date(),duration:'0:30'}});
    cleanup.push(['video',{id:videoId}]);
    return {path:'/api/videos/curated/'+q(videoId),body:method==='PATCH'?{mediaKind:'VIDEO'}:undefined};
  });
  prepare('POST','/api/video-groups','admin',async()=>{
    const name='ct-bench-'+randomUUID();cleanup.push(['videoGroup',{name}]);
    return {path:'/api/video-groups',body:{name}};
  });
  for (const method of ['PATCH','DELETE']) prepare(method,'/api/video-groups/:id','admin',async()=>{
    const row=await fixture('videoGroup',{name:'Benchmark',slug:'ct-bench-'+randomUUID()});
    return {path:'/api/video-groups/'+q(row.id),body:method==='PATCH'?{description:'Benchmark updated'}:undefined};
  });
  prepare('POST','/api/words',undefined,async()=>{
    const referenceLabel='ct-bench-'+randomUUID();cleanup.push(['microFeedItem',{referenceLabel}]);
    return {path:'/api/words',body:{referenceLabel,text:'Benchmark'}};
  });
  for (const method of ['POST','DELETE']) prepare(method,'/api/words/:id'+(method==='POST'?'/favourite':''),undefined,async()=>{
    const row=await fixture('microFeedItem',{engine:'scripture',referenceLabel:'Benchmark'});
    return {path:'/api/words/'+q(row.id)+(method==='POST'?'/favourite':'')};
  });
  prepare('POST','/api/shorts/requests','user',async()=>({path:'/api/shorts/requests',
    body:{sourceVideoId:video,title:'ct-bench-'+id,clipStartTime:0,clipEndTime:30}}));
  prepare('DELETE','/api/shorts/requests/:id','user',async()=>{
    const row=await fixture('shortRequest',{userId:'ct-bench-user',sourceVideoId:video,sourceVideoTitle:'Benchmark',title:'Benchmark',
      clipStartTime:0,clipEndTime:30,durationSeconds:30});
    return {path:'/api/shorts/requests/'+q(row.id)};
  });
  prepare('GET','/api/bible/online/:versionId/:bookNumber/:chapter',undefined,async()=>{
    const chapter=900000+Math.floor(Math.random()*900000);
    await db.onlineBibleChapter.create({data:{versionId:'NIV',bookNumber:1,chapter,provider:'youversion',verses:[{version_id:'NIV',book_name:'Genesis',book_number:1,chapter,verse:1,text:'Benchmark'}]}});
    cleanup.push(['onlineBibleChapter',{versionId:'NIV',bookNumber:1,chapter}]);
    return {path:'/api/bible/online/NIV/1/'+chapter};
  });
  write('POST','/api/admin/analytics/rollup','/api/admin/analytics/rollup','admin',{days:1});
  const results = [];
  for (const c of cases.filter(c => !config.routeFilter || c.route.includes(config.routeFilter))) {
    const runs = [];
    for (let i = 0; i < samples; i++) {
      const request = c.prepare ? {...c, ...await c.prepare()} : c;
      const before = await stats();
      const headers = { 'content-type': 'application/json', 'x-forwarded-for': '192.0.2.' + ((results.length % 250) + 1) };
      if (c.auth) headers.authorization = 'Bearer ' + tokens[c.auth];
      const start = performance.now();
      let status = 0, bytes = 0, wireBytes = 0, encoding, error;
      try {
        const response = await fetch(config.baseUrl + request.path, {method: c.method, headers,
          body: request.body === undefined ? undefined : JSON.stringify(request.body), signal: AbortSignal.timeout(30000)});
        status = response.status;
        wireBytes = Number(response.headers.get('content-length')) || 0;
        encoding = response.headers.get('content-encoding') || 'identity';
        bytes = (await response.arrayBuffer()).byteLength;
      } catch (e) { error = e.name; }
      const httpMs = +(performance.now() - start).toFixed(2);
      const sql = delta(before, await stats());
      runs.push({status, httpMs, bytes, wireBytes, encoding, error, ...sql});
    }
    results.push({method:c.method, route:c.route, label:c.label, runs});
    if (config.progress) process.stderr.write(c.method + ' ' + c.route + ' ' + runs.map(r => r.status).join('/') + '\n');
  }
  process.stdout.write(JSON.stringify({generatedAt:new Date().toISOString(), samples, results}));
}
main().catch(e => { console.error('Benchmark failed: ' + e.name + ': ' + e.message.replace(/postgres(?:ql)?:\/\/\S+/g, '[redacted]')); process.exitCode = 1; })
  .finally(async () => {
    try {
      for (const [model, where] of cleanup.reverse()) await db[model].deleteMany({where});
      await db.user.deleteMany({where:{OR:[{id:'ct-bench-user',email:'bench-user@example.invalid'},{id:'ct-bench-admin',email:'bench-admin@example.invalid'}]}});
    } finally { await db.$disconnect(); }
  });
