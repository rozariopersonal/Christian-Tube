import { Module } from '@nestjs/common';
import { SyncService } from './sync.service';
import { SyncController } from './sync.controller';
import { YoutubeModule } from '../youtube/youtube.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [YoutubeModule, NotificationsModule],
  controllers: [SyncController],
  providers: [SyncService],
  exports: [SyncService],
})
export class SyncModule {}
