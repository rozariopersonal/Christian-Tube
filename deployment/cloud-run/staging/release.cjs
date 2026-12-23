const { execFileSync } = require('node:child_process');

const project = 'christianapp-518600';
const region = 'us-west1';
const registry = region + '-docker.pkg.dev';
const channels = new Set(['alpha', 'beta']);

function run(command, args) {
  return execFileSync(command, args, {
    encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function names(channel) {
  if (!channels.has(channel)) throw new Error('Expected alpha or beta');
  const prefix = 'ct-' + channel;
  return {
    api: prefix + '-api', worker: prefix + '-worker', migrate: prefix + '-migrate',
    image: registry + '/' + project + '/ct-staging/backend',
    runtime: prefix + '-runtime@' + project + '.iam.gserviceaccount.com',
  };
}

async function health(origin) {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const options = { signal: AbortSignal.timeout(45000) };
      const status = await fetch(origin + '/health', options);
      if (!status.ok || (await status.json()).status !== 'healthy') throw new Error('Unhealthy API');
      const videos = await fetch(origin + '/api/videos?limit=1', options);
      if (!videos.ok) throw new Error('Database read failed');
      return;
    } catch (error) {
      if (attempt === 5) throw error;
      await new Promise(resolve => setTimeout(resolve, 10000));
    }
  }
}

async function release(channel, sha, execute = run, verify = health) {
  const n = names(channel);
  if (!/^[a-f0-9]{40}$/.test(sha || '')) throw new Error('Invalid source commit');
  const cloud = (...args) => execute('gcloud', [...args, '--project=' + project, '--region=' + region]).trim();
  const describe = name => JSON.parse(cloud('run', 'services', 'describe', name, '--format=json'));
  const old = {};
  for (const name of [n.worker, n.api]) {
    const traffic = describe(name).status.traffic.filter(t => t.percent > 0);
    if (traffic.length !== 1 || traffic[0].percent !== 100) throw new Error('Unexpected traffic split');
    old[name] = traffic[0].revisionName;
  }
  const digest = image => {
    const value = execute('gcloud', ['artifacts', 'docker', 'images', 'describe', image + ':' + sha,
      '--project=' + project, '--format=value(image_summary.digest)']).trim();
    if (!/^sha256:[a-f0-9]{64}$/.test(value)) throw new Error('Missing image digest');
    return image + '@' + value;
  };
  const image = digest(n.image);
  const migrator = digest(n.image + '-migrate');
  cloud('run', 'jobs', 'update', n.migrate, '--image=' + migrator, '--quiet');
  cloud('run', 'jobs', 'execute', n.migrate, '--wait', '--quiet');
  const tag = 'r' + sha.slice(0, 12);
  const staged = [];
  const promoted = [];
  try {
    let apiUrl;
    const revisions = {};
    for (const name of [n.worker, n.api]) {
      staged.push(name);
      cloud('run', 'deploy', name, '--image=' + image, '--no-traffic', '--tag=' + tag, '--quiet');
      const entry = describe(name).status.traffic.find(t => t.tag === tag);
      if (!entry || !entry.revisionName || !entry.url) throw new Error('Staged revision unavailable');
      revisions[name] = entry.revisionName;
      if (name === n.api) apiUrl = entry.url;
    }
    await verify(apiUrl);
    for (const name of [n.worker, n.api]) {
      promoted.push(name);
      cloud('run', 'services', 'update-traffic', name, '--to-revisions=' + revisions[name] + '=100', '--quiet');
    }
    await verify(describe(n.api).status.url);
  } catch (error) {
    const failed = [];
    for (const name of promoted.reverse()) {
      try {
        cloud('run', 'services', 'update-traffic', name, '--to-revisions=' + old[name] + '=100', '--quiet');
      } catch { failed.push(name); }
    }
    if (failed.length) throw new Error('Rollback required for ' + failed.join(', '));
    throw error;
  } finally {
    for (const name of staged) {
      try { cloud('run', 'services', 'update-traffic', name, '--remove-tags=' + tag, '--quiet'); }
      catch { console.warn('Could not remove staging tag for ' + name); }
    }
  }
}

module.exports = { names, release };
if (require.main === module) {
  release(process.argv[2], process.argv[3]).then(() => console.log('Staging release completed'))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
