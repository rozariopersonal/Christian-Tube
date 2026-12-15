import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../../guards/admin.guard';
import {
  ActivityGridResponse,
  AdminAnalyticsService,
  AiSearchQualityResponse,
  HeatmapResponse,
  HiddenGemsResponse,
  SettingsHeatmapResponse,
} from './admin-analytics.service';
import { AnalyticsRollupService } from './analytics-rollup.service';
import { AdminAnalyticsQueryDto, AdminRollupBodyDto } from './dto/admin-analytics.dto';

@UseGuards(AdminGuard)
@Controller(['admin/analytics', 'api/admin/analytics'])
export class AdminAnalyticsController {
  constructor(
    private readonly adminAnalyticsService: AdminAnalyticsService,
    private readonly rollupService: AnalyticsRollupService,
  ) {}

  @Get('heatmap')
  async getHeatmap(@Query() query: AdminAnalyticsQueryDto): Promise<HeatmapResponse> {
    return this.adminAnalyticsService.getHeatmap(
      query.days ?? 30,
      query.platform ?? 'all',
    );
  }

  @Get('settings')
  async getSettings(
    @Query() query: AdminAnalyticsQueryDto,
  ): Promise<SettingsHeatmapResponse> {
    return this.adminAnalyticsService.getSettingsHeatmap(
      query.days ?? 30,
      query.platform ?? 'all',
    );
  }

  @Get('activity-grid')
  async getActivityGrid(
    @Query() query: AdminAnalyticsQueryDto,
  ): Promise<ActivityGridResponse> {
    return this.adminAnalyticsService.getActivityGrid(
      query.days ?? 30,
      query.platform ?? 'all',
    );
  }

  @Get('hidden-gems')
  async getHiddenGems(
    @Query() query: AdminAnalyticsQueryDto,
  ): Promise<HiddenGemsResponse> {
    return this.adminAnalyticsService.getHiddenGems(
      query.days ?? 30,
      query.platform ?? 'all',
    );
  }

  @Get('ai-search-quality')
  async getAiSearchQuality(
    @Query() query: AdminAnalyticsQueryDto,
  ): Promise<AiSearchQualityResponse> {
    return this.adminAnalyticsService.getAiSearchQuality(
      query.days ?? 30,
      query.platform ?? 'all',
    );
  }

  @Post('rollup')
  async triggerRollup(
    @Body() body?: AdminRollupBodyDto,
  ): Promise<{ daysProcessed: number; rowsUpserted: number }> {
    return this.rollupService.runRollup(body?.days ?? 7);
  }
}
