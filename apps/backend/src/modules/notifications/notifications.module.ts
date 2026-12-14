import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminPushService } from './admin-push.service';
import { FirebaseAdminService } from './firebase-admin.service';
import { VideoPushService } from './video-push.service';
import {
  AdminNotificationsController,
  NotificationsController,
} from './notifications.controller';

@Module({
  imports: [AuthModule],
  controllers: [NotificationsController, AdminNotificationsController],
  providers: [FirebaseAdminService, VideoPushService, AdminPushService],
  exports: [FirebaseAdminService, VideoPushService, AdminPushService],
})
export class NotificationsModule {}
