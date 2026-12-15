import { Module } from '@nestjs/common';
import { VideoGroupsController } from './video-groups.controller';
import { VideoGroupsService } from './video-groups.service';

@Module({
  controllers: [VideoGroupsController],
  providers: [VideoGroupsService],
  exports: [VideoGroupsService],
})
export class VideoGroupsModule {}
