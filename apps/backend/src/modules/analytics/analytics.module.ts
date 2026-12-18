import { Module } from '@nestjs/common';
import { GuardsModule } from '../../guards/guards.module';
import { AdminAnalyticsController } from './admin-analytics.controller';
import { AdminAnalyticsService } from './admin-analytics.service';
import { AdminUsageTrendsService } from './admin-usage-trends.service';
import { AnalyticsRollupService } from './analytics-rollup.service';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { DiscoveryService } from './discovery.service';

@Module({
  imports: [GuardsModule],
  controllers: [AnalyticsController, AdminAnalyticsController],
  providers: [
    AnalyticsService,
    AnalyticsRollupService,
    AdminAnalyticsService,
    AdminUsageTrendsService,
    DiscoveryService,
  ],
  exports: [
    AnalyticsService,
    AnalyticsRollupService,
    AdminAnalyticsService,
    AdminUsageTrendsService,
    DiscoveryService,
  ],
})
export class AnalyticsModule {}
