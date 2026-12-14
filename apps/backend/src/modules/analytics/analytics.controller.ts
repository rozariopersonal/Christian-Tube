import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import {
  CurrentUser,
  CurrentUser as CurrentUserType,
} from '../../guards/current-user.decorator';
import { OptionalAuthGuard } from '../../guards/optional-auth.guard';
import { AnalyticsService } from './analytics.service';
import { DiscoveryService } from './discovery.service';
import { NudgeFeedbackDto, RecommendationQueryDto } from './dto/discovery.dto';
import { IngestAnalyticsBatchDto } from './dto/ingest-analytics.dto';

@Controller(['analytics', 'api/analytics'])
export class AnalyticsController {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly discoveryService: DiscoveryService,
  ) {}

  @UseGuards(OptionalAuthGuard)
  @Post('events')
  async ingestEvents(
    @Body() dto: IngestAnalyticsBatchDto,
    @CurrentUser() user?: CurrentUserType,
  ) {
    return this.analyticsService.ingestBatch(dto, user);
  }

  @UseGuards(OptionalAuthGuard)
  @Get('recommendations')
  async getRecommendations(
    @Query() query: RecommendationQueryDto,
    @CurrentUser() user?: CurrentUserType,
  ) {
    return this.discoveryService.getRecommendations(query, user);
  }

  @UseGuards(OptionalAuthGuard)
  @Post('nudge-feedback')
  async recordNudgeFeedback(
    @Body() dto: NudgeFeedbackDto,
    @CurrentUser() user?: CurrentUserType,
  ) {
    return this.discoveryService.recordNudgeFeedback(dto, user);
  }
}
