import { Module } from '@nestjs/common';
import { AudioNoticesService } from './audio-notices.service';
import { ArticleNoticesService } from './article-notices.service';
import { ChannelNoticesService } from './channel-notices.service';
import { AuthModule } from '../auth/auth.module';
import { AdminPushService } from './admin-push.service';
import { FirebaseAdminService } from './firebase-admin.service';
import { VideoPushService } from './video-push.service';
import { ProductionCatalogNoticeService } from './production-catalog-notice.service';
import {
  AdminNotificationsController,
  ArticleNoticeIngestController,
  NotificationsController,
} from './notifications.controller';

@Module({
  imports: [AuthModule],
  controllers: [NotificationsController, AdminNotificationsController, ArticleNoticeIngestController],
  providers: [FirebaseAdminService, VideoPushService, ProductionCatalogNoticeService, AdminPushService, ChannelNoticesService, ArticleNoticesService, AudioNoticesService],
  exports: [FirebaseAdminService, VideoPushService, AdminPushService, ChannelNoticesService],
})
export class NotificationsModule {}
