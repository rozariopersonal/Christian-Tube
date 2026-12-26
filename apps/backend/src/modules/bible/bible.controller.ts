import {
  Controller,
  Get,
  HttpException,
  HttpStatus,
  NotFoundException,
  Optional,
  Param,
  ParseIntPipe,
  Query,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { BibleService } from './bible.service';
import {
  OnlineBibleRateLimitExceptionPayload,
  OnlineBibleService,
} from './online-bible.service';
import { BibleBrainAudioService } from './bible-brain-audio.service';

@Controller(['bible', 'api/bible'])
export class BibleController {
  constructor(
    private readonly bibleService: BibleService,
    private readonly onlineBibleService: OnlineBibleService,
    @Optional() private readonly bibleBrainAudioService?: BibleBrainAudioService,
  ) {}

  @Get('search')
  async search(
    @Query('q') q?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? parseInt(limit, 10) : undefined;
    return this.bibleService.search(q, parsedLimit);
  }

  @Get('search/status')
  getStatus() {
    return this.bibleService.getStatus();
  }

  @Get('online/status')
  getOnlineStatus() {
    return this.onlineBibleService.getOnlineStatus();
  }

  @Get('audio/status')
  getAudioStatus() {
    if (!this.bibleBrainAudioService) {
      return { bibleBrainConfigured: false, supportedVersionIds: [] };
    }
    return this.bibleBrainAudioService.getAudioStatus();
  }

  @Get('audio/:versionId/:bookNumber/:chapter')
  async getAudioChapter(
    @Param('versionId') versionId: string,
    @Param('bookNumber', ParseIntPipe) bookNumber: number,
    @Param('chapter', ParseIntPipe) chapter: number,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!this.bibleBrainAudioService) {
      throw new NotFoundException('Bible Brain audio is not configured.');
    }
    const result = await this.bibleBrainAudioService.getChapterAudio(
      versionId,
      bookNumber,
      chapter,
    );
    res.setHeader('Cache-Control', 'public, max-age=300');
    return result;
  }

  @Get('online/:versionId/:bookNumber/:chapter')
  async getOnlineChapter(
    @Param('versionId') versionId: string,
    @Param('bookNumber', ParseIntPipe) bookNumber: number,
    @Param('chapter', ParseIntPipe) chapter: number,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const result = await this.onlineBibleService.getChapter(
        versionId,
        bookNumber,
        chapter,
      );
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return result;
    } catch (err) {
      if (err instanceof HttpException && err.getStatus() === HttpStatus.TOO_MANY_REQUESTS) {
        const body = err.getResponse() as Partial<OnlineBibleRateLimitExceptionPayload>;
        if (typeof body?.retryAfterSec === 'number' && body.retryAfterSec > 0) {
          res.setHeader('Retry-After', String(body.retryAfterSec));
        }
      }
      throw err;
    }
  }
}
