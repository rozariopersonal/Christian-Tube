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
import {
  AdminUsageTrendsService,
  UsageTrendsResponse,
} from './admin-usage-trends.service';
import { AnalyticsRollupService } from './analytics-rollup.service';
import {
  AdminActivityGridQueryDto,
  AdminAnalyticsQueryDto,
  AdminRollupBodyDto,
  AdminUsageTrendsQueryDto,
} from './dto/admin-analytics.dto';

@UseGuards(AdminGuard)
@Controller(['admin/analytics', 'api/admin/analytics'])
export class AdminAnalyticsController {
  constructor(
    private readonly adminAnalyticsService: AdminAnalyticsService,
    private readonly rollupService: AnalyticsRollupService,
    private readonly usageTrendsService: AdminUsageTrendsService,
  ) {}

  @Get('heatmap')
  async getHeatmap(@Query() query: AdminAnalyticsQueryDto): Promise<HeatmapResponse> {
    return this.adminAnalyticsService.getHeatmap(
      query.days ?? 30,
      query.platform ?? 'android',
    );
  }

  @Get('settings')
  async getSettings(
    @Query() query: AdminAnalyticsQueryDto,
  ): Promise<SettingsHeatmapResponse> {
    return this.adminAnalyticsService.getSettingsHeatmap(
      query.days ?? 30,
      query.platform ?? 'android',
    );
  }

  @Get('activity-grid')
  async getActivityGrid(
    @Query() query: AdminActivityGridQueryDto,
  ): Promise<ActivityGridResponse> {
    return this.adminAnalyticsService.getActivityGrid(
      query.days ?? 30,
      query.platform ?? 'android',
      query.tzOffsetMinutes ?? 0,
      query.timeBasis ?? 'ops',
      query.featureKey,
    );
  }

  @Get('usage-trends')
  async getUsageTrends(
    @Query() query: AdminUsageTrendsQueryDto,
  ): Promise<UsageTrendsResponse> {
    return this.usageTrendsService.getUsageTrends(
      query.days ?? 30,
      query.platform ?? 'android',
      query.tzOffsetMinutes ?? 0,
      query.timeBasis ?? 'ops',
    );
  }

  @Get('hidden-gems')
  async getHiddenGems(
    @Query() query: AdminAnalyticsQueryDto,
  ): Promise<HiddenGemsResponse> {
    return this.adminAnalyticsService.getHiddenGems(
      query.days ?? 30,
      query.platform ?? 'android',
    );
  }

  @Get('ai-search-quality')
  async getAiSearchQuality(
    @Query() query: AdminAnalyticsQueryDto,
  ): Promise<AiSearchQualityResponse> {
    return this.adminAnalyticsService.getAiSearchQuality(
      query.days ?? 30,
      query.platform ?? 'android',
    );
  }

  @Post('rollup')
  async triggerRollup(
    @Body() body?: AdminRollupBodyDto,
  ): Promise<{ daysProcessed: number; rowsUpserted: number }> {
    return this.rollupService.runRollup(body?.days ?? 7);
  }
}
