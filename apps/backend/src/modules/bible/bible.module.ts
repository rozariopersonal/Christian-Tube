import { Module } from '@nestjs/common';
import { BibleController } from './bible.controller';
import { BibleService } from './bible.service';
import { OnlineBibleService } from './online-bible.service';

@Module({
  controllers: [BibleController],
  providers: [BibleService, OnlineBibleService],
  exports: [BibleService, OnlineBibleService],
})
export class BibleModule {}
