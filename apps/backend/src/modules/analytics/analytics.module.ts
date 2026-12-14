import { Module } from '@nestjs/common';
import { GuardsModule } from '../../guards/guards.module';
import { AdminAnalyticsController } from './admin-analytics.controller';
import { AdminAnalyticsService } from './admin-analytics.service';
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
    DiscoveryService,
  ],
  exports: [
    AnalyticsService,
    AnalyticsRollupService,
    AdminAnalyticsService,
    DiscoveryService,
  ],
})
export class AnalyticsModule {}
