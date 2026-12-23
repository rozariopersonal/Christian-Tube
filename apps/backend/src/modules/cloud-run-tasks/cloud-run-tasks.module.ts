import { Module } from '@nestjs/common';
import { CloudRunTasksController, CloudRunTasksService } from './cloud-run-tasks.service';

@Module({
  controllers: [CloudRunTasksController],
  providers: [CloudRunTasksService],
})
export class CloudRunTasksModule {}
