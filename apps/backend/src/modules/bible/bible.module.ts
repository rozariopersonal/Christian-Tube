import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module';
import { BibleController } from './bible.controller';
import { BibleService } from './bible.service';
import { OnlineBibleService } from './online-bible.service';

@Module({
  imports: [AnalyticsModule],
  controllers: [BibleController],
  providers: [BibleService, OnlineBibleService],
  exports: [BibleService, OnlineBibleService],
})
export class BibleModule {}
