import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module';
import { BibleController } from './bible.controller';
import { BibleService } from './bible.service';
import { OnlineBibleService } from './online-bible.service';
import { BibleReferenceAiService } from './bible-reference-ai.service';
import { BibleBrainAudioService } from './bible-brain-audio.service';

@Module({
  imports: [AnalyticsModule],
  controllers: [BibleController],
  providers: [
    BibleService,
    OnlineBibleService,
    BibleReferenceAiService,
    BibleBrainAudioService,
  ],
  exports: [BibleService, OnlineBibleService, BibleBrainAudioService],
})
export class BibleModule {}
