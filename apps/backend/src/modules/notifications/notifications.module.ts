import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FirebaseAdminService } from './firebase-admin.service';
import { VideoPushService } from './video-push.service';
import { NotificationsController } from './notifications.controller';

@Module({
  imports: [AuthModule],
  controllers: [NotificationsController],
  providers: [FirebaseAdminService, VideoPushService],
  exports: [FirebaseAdminService, VideoPushService],
})
export class NotificationsModule {}
