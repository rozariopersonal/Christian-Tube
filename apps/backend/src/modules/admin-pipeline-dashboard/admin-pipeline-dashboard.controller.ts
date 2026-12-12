import { Controller, Get, Query, UseGuards, BadRequestException, CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { AdminGuard } from '../../guards/admin.guard';
import { AdminPipelineDashboardService, PipelineWorker } from './admin-pipeline-dashboard.service';

@Injectable()
export class PipelineDashboardAccessGuard implements CanActivate {
  constructor(private readonly adminGuard: AdminGuard) {}

  canActivate(context: ExecutionContext) {
    if (process.env.PIPELINE_DASHBOARD_LOCAL_ONLY === 'true') return true;
    return this.adminGuard.canActivate(context);
  }
}

@Controller(['admin/pipeline', 'api/admin/pipeline'])
@UseGuards(PipelineDashboardAccessGuard)
export class AdminPipelineDashboardController {
  constructor(private readonly service: AdminPipelineDashboardService) {}

  @Get('overview')
  getOverview() {
    return this.service.getOverview();
  }

  @Get('queue')
  getQueue(
    @Query('worker') worker?: string,
    @Query('limit') rawLimit?: string,
    @Query('offset') rawOffset?: string,
  ) {
    const supported: PipelineWorker[] = ['youtube-processor', 'transcriber', 'transcript-chunker'];
    if (!worker || !supported.includes(worker as PipelineWorker)) {
      throw new BadRequestException(`worker must be one of: ${supported.join(', ')}`);
    }
    const limit = Math.min(100, Math.max(1, Number.parseInt(rawLimit || '25', 10) || 25));
    const offset = Math.max(0, Number.parseInt(rawOffset || '0', 10) || 0);
    return this.service.getQueue(worker as PipelineWorker, limit, offset);
  }

  @Get('transcriber-review')
  getTranscriberReview(
    @Query('limit') rawLimit?: string,
    @Query('offset') rawOffset?: string,
  ) {
    const limit = Math.min(100, Math.max(1, Number.parseInt(rawLimit || '25', 10) || 25));
    const offset = Math.max(0, Number.parseInt(rawOffset || '0', 10) || 0);
    return this.service.getTranscriberReviewQueue(limit, offset);
  }
}
