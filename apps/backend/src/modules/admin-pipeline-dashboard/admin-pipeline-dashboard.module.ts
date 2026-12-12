import { Module } from '@nestjs/common';
import { GuardsModule } from '../../guards/guards.module';
import { AdminPipelineDashboardController, PipelineDashboardAccessGuard } from './admin-pipeline-dashboard.controller';
import { AdminPipelineDashboardService } from './admin-pipeline-dashboard.service';

@Module({
  imports: [GuardsModule],
  controllers: [AdminPipelineDashboardController],
  providers: [AdminPipelineDashboardService, PipelineDashboardAccessGuard],
})
export class AdminPipelineDashboardModule {}
