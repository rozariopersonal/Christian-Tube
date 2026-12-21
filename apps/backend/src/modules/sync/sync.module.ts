import { Module } from '@nestjs/common';
import { SyncService } from './sync.service';
import { ProductionV2WebSubService } from './production-v2-websub.service';
import { SyncController } from './sync.controller';
import { YoutubeModule } from '../youtube/youtube.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [YoutubeModule, NotificationsModule],
  controllers: [SyncController],
  providers: [SyncService, ProductionV2WebSubService],
  exports: [SyncService],
})
export class SyncModule {}
