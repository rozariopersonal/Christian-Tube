import { ConflictException, NotFoundException } from '@nestjs/common';
import { AnalyticsRollupService } from '../analytics/analytics-rollup.service';
import { AuthSessionService } from '../auth/auth-session.service';
import { LegacyUserLoginRefresh } from '../legacy-user-sync/legacy-user-login-refresh';
import { ChannelNoticesService } from '../notifications/channel-notices.service';
import { VideoPushService } from '../notifications/video-push.service';
import { ProductionV2WebSubService } from '../sync/production-v2-websub.service';
import { SyncService } from '../sync/sync.service';
import { CloudRunTasksController, CloudRunTasksService } from './cloud-run-tasks.service';

describe('Cloud Run scheduled tasks', () => {
  const services = new Map<any, any>();
  let runner: CloudRunTasksService;
  const savedRole = process.env.CLOUD_RUN_TASK_ROLE;
  const savedEnabled = process.env.CLOUD_RUN_SCHEDULED_TASKS;

  beforeEach(() => {
    services.clear();
    services.set(VideoPushService, { drainVideoPushQueue: jest.fn().mockResolvedValue(undefined) });
    services.set(ProductionV2WebSubService, { pollRecovery: jest.fn().mockResolvedValue(undefined) });
    services.set(ChannelNoticesService, {
      pollChannelNotices: jest.fn().mockResolvedValue(undefined), pollArticleNotices: jest.fn().mockResolvedValue(undefined),
    });
    services.set(LegacyUserLoginRefresh, { pollVerifiedRequests: jest.fn().mockResolvedValue(undefined) });
    services.set(AnalyticsRollupService, {
      handleWeeklyRollup: jest.fn().mockResolvedValue(undefined), handleRetentionCleanup: jest.fn().mockResolvedValue(0),
    });
    services.set(AuthSessionService, { cleanupExpiredSessions: jest.fn().mockResolvedValue(0) });
    services.set(SyncService, {
      scheduledSync: jest.fn().mockResolvedValue(undefined), renewAllWebSubSubscriptions: jest.fn().mockResolvedValue(undefined),
    });
    runner = new CloudRunTasksService({ get: (type: any) => services.get(type) } as any);
  });

  afterEach(() => {
    if (savedRole === undefined) delete process.env.CLOUD_RUN_TASK_ROLE;
    else process.env.CLOUD_RUN_TASK_ROLE = savedRole;
    if (savedEnabled === undefined) delete process.env.CLOUD_RUN_SCHEDULED_TASKS;
    else process.env.CLOUD_RUN_SCHEDULED_TASKS = savedEnabled;
  });

  it.each([
    ['video-push', VideoPushService, 'drainVideoPushQueue'],
    ['poll', ProductionV2WebSubService, 'pollRecovery'],
    ['analytics', AnalyticsRollupService, 'handleWeeklyRollup'],
    ['cleanup', AuthSessionService, 'cleanupExpiredSessions'],
    ['youtube-sync', SyncService, 'scheduledSync'],
    ['websub-renew', SyncService, 'renewAllWebSubSubscriptions'],
  ])('runs %s', async (task, type, method) => {
    await runner.run(task as string);
    expect(services.get(type)[method as string]).toHaveBeenCalledTimes(1);
    if (task === 'poll') {
      expect(services.get(ChannelNoticesService).pollChannelNotices).toHaveBeenCalled();
      expect(services.get(ChannelNoticesService).pollArticleNotices).toHaveBeenCalled();
      expect(services.get(LegacyUserLoginRefresh).pollVerifiedRequests).toHaveBeenCalled();
      expect(services.get(VideoPushService).drainVideoPushQueue).toHaveBeenCalled();
    }
    if (task === 'cleanup') expect(services.get(AnalyticsRollupService).handleRetentionCleanup).toHaveBeenCalled();
  });

  it('accepts the retired embedding task without doing work', async () => {
    await expect(runner.run('embedding')).resolves.toBeUndefined();
    expect(services.get(VideoPushService).drainVideoPushQueue).not.toHaveBeenCalled();
  });

  it('rejects unknown tasks and clears failed tasks for retry', async () => {
    await expect(runner.run('unknown')).rejects.toBeInstanceOf(NotFoundException);
    services.get(VideoPushService).drainVideoPushQueue.mockRejectedValueOnce(new Error('offline'));
    await expect(runner.run('video-push')).rejects.toThrow('offline');
    await expect(runner.run('video-push')).resolves.toBeUndefined();
  });

  it('rejects concurrent executions of the same task', async () => {
    let finish!: () => void;
    services.get(VideoPushService).drainVideoPushQueue.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const first = runner.run('video-push');
    await expect(runner.run('video-push')).rejects.toBeInstanceOf(ConflictException);
    finish();
    await first;
  });

  it('only exposes the task route on the worker service', async () => {
    const controller = new CloudRunTasksController(runner);
    delete process.env.CLOUD_RUN_TASK_ROLE;
    process.env.CLOUD_RUN_SCHEDULED_TASKS = 'true';
    await expect(controller.run('video-push')).rejects.toBeInstanceOf(NotFoundException);
    process.env.CLOUD_RUN_TASK_ROLE = 'worker';
    await expect(controller.run('video-push')).resolves.toEqual({ completed: true });
    process.env.CLOUD_RUN_SCHEDULED_TASKS = 'false';
    await expect(controller.run('video-push')).rejects.toBeInstanceOf(NotFoundException);
  });
});
