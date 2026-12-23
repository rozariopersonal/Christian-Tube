import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import configuration from './config/configuration';
import { PrismaModule } from './modules/prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { UserItemsModule } from './modules/user-items/user-items.module';
import { VideosModule } from './modules/videos/videos.module';
import { ChannelsModule } from './modules/channels/channels.module';
import { YoutubeModule } from './modules/youtube/youtube.module';
import { SyncModule } from './modules/sync/sync.module';
import { CacheModule } from './modules/cache/cache.module';
import { EmbeddingModule } from './modules/embedding/embedding.module';
import { StorageModule } from './modules/storage/storage.module';
import { HealthModule } from './modules/health/health.module';
import { WordsModule } from './modules/words/words.module';
import { ShortsModule } from './modules/shorts/shorts.module';
import { FeedbackModule } from './modules/feedback/feedback.module';
import { AudioModule } from './modules/audio/audio.module';
import { BibleModule } from './modules/bible/bible.module';
import { VideoVectorModule } from './modules/video-vector/video-vector.module';
import { VideoGroupsModule } from './modules/video-groups/video-groups.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { SermonRagModule } from './modules/sermon-rag/sermon-rag.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { CloudRunTasksModule } from './modules/cloud-run-tasks/cloud-run-tasks.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    ScheduleModule.forRoot(process.env.CLOUD_RUN_SCHEDULED_TASKS === 'true'
      ? { cronJobs: false, intervals: false, timeouts: false }
      : {}),
    CloudRunTasksModule,
    CacheModule,
    HealthModule,
    PrismaModule,
    AuthModule,
    UserItemsModule,
    UsersModule,
    StorageModule,
    VideosModule,
    VideoGroupsModule,
    ChannelsModule,
    YoutubeModule,
    SyncModule,
    EmbeddingModule,
    WordsModule,
    ShortsModule,
    FeedbackModule,
    AudioModule,
    BibleModule,
    VideoVectorModule,
    NotificationsModule,
    SermonRagModule,
    AnalyticsModule,
  ],
})
export class AppModule {}
