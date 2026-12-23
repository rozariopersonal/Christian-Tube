import { createHash } from 'node:crypto';

const interval = 5 * 60 * 1000;
const project = 'christianapp-518600';
const invoker = 'ct-staging-scheduler@christianapp-518600.iam.gserviceaccount.com';

export function stagingTasksAt(slot: number): string[] {
  if (!Number.isSafeInteger(slot) || slot < 0 || slot % interval !== 0) throw new Error('Invalid staging task slot');
  const date = new Date(slot);
  const tasks = ['poll'];
  if (date.getUTCHours() === 0 && date.getUTCMinutes() === 0) {
    tasks.push('websub-renew');
    if (date.getUTCDay() === 1) tasks.push('analytics');
  }
  if (date.getUTCHours() === 3 && date.getUTCMinutes() === 0) tasks.push('cleanup');
  // Noon in Asia/Kolkata.
  if (date.getUTCHours() === 6 && date.getUTCMinutes() === 30) tasks.push('youtube-sync');
  return tasks;
}

export function stagingTaskId(channel: string, task: string, slot: number): string {
  return createHash('sha256').update(channel + ':' + task + ':' + slot).digest('hex').slice(0, 32);
}

// Cloud Tasks has no fixed per-job charge. Each tick durably schedules its
// successor and the work for its time slot before acknowledging the request.
export async function dispatchStagingTick(
  body: unknown, env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch, now = Date.now(),
): Promise<void> {
  const channel = env.STAGING_CHANNEL;
  const origin = env.STAGING_TASK_WORKER_URL;
  if ((channel !== 'alpha' && channel !== 'beta') || !origin) throw new Error('Staging task clock is not configured');
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.origin !== origin || !url.hostname.startsWith('ct-' + channel + '-worker-') ||
      !url.hostname.endsWith('.run.app')) throw new Error('Invalid staging worker origin');
  const slot = (body as { slot?: unknown } | null)?.slot;
  if (typeof slot !== 'number' || slot > now + interval || slot < now - 31 * 24 * 60 * 60 * 1000) {
    throw new Error('Invalid staging task slot');
  }
  const tasks = stagingTasksAt(slot);
  const metadata = await fetcher('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', {
    headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(10000),
  });
  if (!metadata.ok) throw new Error('Could not obtain Cloud Run credentials');
  const token = (await metadata.json() as { access_token?: string }).access_token;
  if (!token) throw new Error('Cloud Run credentials missing');
  const queue = 'projects/' + project + '/locations/us-west1/queues/ct-' + channel + '-staging';
  const enqueue = async (task: string, time: number, scheduled: boolean) => {
    const payload = task === 'tick' ? { slot: time } : {};
    const resource = {
      name: queue + '/tasks/' + stagingTaskId(channel, task, time),
      ...(scheduled ? { scheduleTime: new Date(time).toISOString() } : {}),
      dispatchDeadline: task === 'tick' ? '60s' : '1800s',
      httpRequest: {
        httpMethod: 'POST', url: origin + '/internal/cloud-run-tasks/' + task,
        headers: { 'Content-Type': 'application/json' },
        body: Buffer.from(JSON.stringify(payload)).toString('base64'),
        oidcToken: { serviceAccountEmail: invoker, audience: origin },
      },
    };
    const response = await fetcher('https://cloudtasks.googleapis.com/v2/' + queue + '/tasks', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ task: resource }), signal: AbortSignal.timeout(15000),
    });
    if (!response.ok && response.status !== 409) throw new Error('Cloud Tasks enqueue failed (' + response.status + ')');
  };
  for (const task of tasks) await enqueue(task, slot, false);
  const next = Math.max(slot + interval, (Math.floor(now / interval) + 1) * interval);
  await enqueue('tick', next, true);
}
