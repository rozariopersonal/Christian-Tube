import { Body, ConflictException, Controller, HttpCode, Injectable, NotFoundException, Param, Post } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { AnalyticsRollupService } from '../analytics/analytics-rollup.service';
import { AuthSessionService } from '../auth/auth-session.service';
import { LegacyUserLoginRefresh } from '../legacy-user-sync/legacy-user-login-refresh';
import { ChannelNoticesService } from '../notifications/channel-notices.service';
import { VideoPushService } from '../notifications/video-push.service';
import { ProductionV2WebSubService } from '../sync/production-v2-websub.service';
import { SyncService } from '../sync/sync.service';
import { dispatchStagingTick } from './staging-task-clock';

@Injectable()
export class CloudRunTasksService {
  private readonly running = new Set<string>();

  constructor(private readonly modules: ModuleRef) {}

  private get<T>(type: new (...args: any[]) => T): T {
    return this.modules.get(type, { strict: false });
  }

  async run(task: string, body?: unknown): Promise<void> {
    if (this.running.has(task)) throw new ConflictException('Task is already running');
    this.running.add(task);
    try {
      switch (task) {
        case 'tick':
          await dispatchStagingTick(body);
          break;
        case 'video-push':
          await this.get(VideoPushService).drainVideoPushQueue();
          break;
        case 'poll':
          await Promise.all([
            this.get(VideoPushService).drainVideoPushQueue(),
            this.get(ProductionV2WebSubService).pollRecovery(),
            this.get(ChannelNoticesService).pollChannelNotices(),
            this.get(ChannelNoticesService).pollArticleNotices(),
            this.get(LegacyUserLoginRefresh).pollVerifiedRequests(),
          ]);
          break;
        case 'analytics':
          await this.get(AnalyticsRollupService).handleWeeklyRollup();
          break;
        case 'embedding':
          // Compatibility while the retired scheduler job is removed.
          break;
        case 'cleanup':
          await Promise.all([
            this.get(AnalyticsRollupService).handleRetentionCleanup(),
            this.get(AuthSessionService).cleanupExpiredSessions(),
          ]);
          break;
        case 'youtube-sync':
          await this.get(SyncService).scheduledSync();
          break;
        case 'websub-renew':
          await this.get(SyncService).renewAllWebSubSubscriptions();
          break;
        default:
          throw new NotFoundException('Unknown task');
      }
    } finally {
      this.running.delete(task);
    }
  }
}

@Controller('internal/cloud-run-tasks')
export class CloudRunTasksController {
  constructor(private readonly tasks: CloudRunTasksService) {}

  @Post(':task')
  @HttpCode(200)
  async run(@Param('task') task: string, @Body() body?: unknown): Promise<{ completed: true }> {
    // The worker service is private in Cloud Run IAM. The public API rejects this route.
    if (process.env.CLOUD_RUN_SCHEDULED_TASKS !== 'true' || process.env.CLOUD_RUN_TASK_ROLE !== 'worker') {
      throw new NotFoundException();
    }
    await this.tasks.run(task, body);
    return { completed: true };
  }
}
