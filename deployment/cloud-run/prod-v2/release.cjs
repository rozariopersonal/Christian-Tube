const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { resolveProductionTarget } = require('../../../scripts/production-target.cjs');

const project = 'christianapp-518600';
const region = 'us-west1';
const registry = region + '-docker.pkg.dev';
const image = registry + '/' + project + '/ct-prod-v2/backend';
const api = 'ct-prod-v2-api';
const worker = 'ct-prod-v2-worker';
const migrationJob = 'ct-prod-v2-migrate';

function execute(command, args) {
  return execFileSync(command, args, {
    encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
    stdio: command === 'docker' ? 'inherit' : ['ignore', 'pipe', 'pipe'],
  }) || '';
}

function activeRevision(service) {
  const traffic = (service.status.traffic || []).filter(entry => entry.percent > 0);
  if (traffic.length !== 1 || traffic[0].percent !== 100 || !traffic[0].revisionName) {
    throw new Error('Expected a single active revision for ' + service.metadata.name);
  }
  return traffic[0].revisionName;
}

async function checkHealth(origin) {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const health = await fetch(origin + '/health', { signal: AbortSignal.timeout(45000) });
      if (!health.ok || (await health.json()).status !== 'healthy') throw new Error('Unhealthy');
      const videos = await fetch(origin + '/api/videos?limit=1', { signal: AbortSignal.timeout(45000) });
      if (!videos.ok) throw new Error('Database read failed');
      return;
    } catch (error) {
      if (attempt === 5) throw error;
      await new Promise(resolve => setTimeout(resolve, 10000));
    }
  }
}

async function release({ run = execute, verify = checkHealth, env = process.env } = {}) {
  const sha = env.GITHUB_SHA;
  if (!/^[a-f0-9]{40}$/.test(sha || '') || run('git', ['rev-parse', 'HEAD']).trim() !== sha) {
    throw new Error('The checked-out commit must match GITHUB_SHA');
  }
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../instances/christian_tube/config.json')));
  const target = resolveProductionTarget(config, env);
  if (target.generation !== 'v2') throw new Error('Cloud Run release requires production v2');
  const cloud = (...args) => run('gcloud', [...args, '--project=' + project, '--region=' + region]).trim();
  const describe = name => JSON.parse(cloud('run', 'services', 'describe', name, '--format=json'));
  const before = Object.fromEntries([worker, api].map(name => [name, describe(name)]));
  if (before[api].status.url !== target.apiBaseUrl) throw new Error('Configured API origin differs from Cloud Run');
  const previous = Object.fromEntries([worker, api].map(name => [name, activeRevision(before[name])]));
  const attempt = env.GITHUB_RUN_ATTEMPT || '1';
  if (!/^\d+$/.test(attempt)) throw new Error('Invalid run attempt');
  const tag = 'r' + sha.slice(0, 12) + '-' + attempt;
  const staged = [];
  const promoting = [];
  try {
    run('gcloud', ['auth', 'configure-docker', registry, '--quiet']);
    run('docker', ['build', '--platform=linux/amd64', '-f', 'deployment/cloud-run/prod-v2/Dockerfile', '-t', image + ':' + sha, '.']);
    run('docker', ['push', image + ':' + sha]);
    const resolveDigest = name => {
      const digest = run('gcloud', ['artifacts', 'docker', 'images', 'describe', name + ':' + sha,
        '--project=' + project, '--format=value(image_summary.digest)']).trim();
      if (!/^sha256:[a-f0-9]{64}$/.test(digest)) throw new Error('Could not resolve image digest');
      return digest;
    };
    const digest = resolveDigest(image);
    const migrationImage = image + '-migrate';
    run('docker', ['build', '--platform=linux/amd64', '--target=migrator', '-f',
      'deployment/cloud-run/prod-v2/Dockerfile', '-t', migrationImage + ':' + sha, '.']);
    run('docker', ['push', migrationImage + ':' + sha]);
    const migrationDigest = resolveDigest(migrationImage);
    cloud('run', 'jobs', 'update', migrationJob, '--image=' + migrationImage + '@' + migrationDigest, '--quiet');
    cloud('run', 'jobs', 'execute', migrationJob, '--wait', '--quiet');

    const urls = {};
    for (const name of [worker, api]) {
      staged.push(name);
      cloud('run', 'deploy', name, '--image=' + image + '@' + digest, '--no-traffic', '--tag=' + tag, '--quiet');
      const service = describe(name);
      const entry = (service.status.traffic || []).find(item => item.tag === tag);
      if (!entry || !entry.revisionName || !entry.url) throw new Error('Staged revision is unavailable for ' + name);
      urls[name] = entry;
    }
    await verify(urls[api].url);
    for (const name of [worker, api]) {
      promoting.push(name);
      cloud('run', 'services', 'update-traffic', name, '--to-revisions=' + urls[name].revisionName + '=100', '--quiet');
    }
    await verify(target.apiBaseUrl);
    return digest;
  } catch (error) {
    const failures = [];
    for (const name of promoting.reverse()) {
      try {
        cloud('run', 'services', 'update-traffic', name, '--to-revisions=' + previous[name] + '=100', '--quiet');
      } catch {
        failures.push(name);
      }
    }
    if (failures.length) throw new Error('Release failed and rollback needs attention for: ' + failures.join(', '));
    throw error;
  } finally {
    for (const name of staged) {
      try {
        cloud('run', 'services', 'update-traffic', name, '--remove-tags=' + tag, '--quiet');
      } catch {
        console.warn('Could not remove staging tag for ' + name);
      }
    }
  }
}

module.exports = { activeRevision, release };
if (require.main === module) {
  release().then(digest => console.log('Released prod v2 image ' + digest)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
