import {
  Controller,
  Get,
  Header,
  Headers,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AudioService } from './audio.service';

@Controller(['audio', 'api/audio'])
export class AudioController {
  constructor(
    private readonly configService: ConfigService,
    private readonly audioService: AudioService,
  ) {}

  private parseCsv(value?: string): string[] | undefined {
    if (!value) return undefined;
    const parts = value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return parts.length > 0 ? parts : undefined;
  }

  private parseLimit(value?: string): number | undefined {
    if (!value) return undefined;
    const parsed = parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  }

  @Get('catalog')
  @Header('Cache-Control', 'public, max-age=900, stale-while-revalidate=3600')
  async getCatalog() {
    const data = await this.audioService.getCatalog();
    return { data };
  }

  @Get('browse')
  @Header('Cache-Control', 'public, max-age=300, stale-while-revalidate=900')
  async browse(
    @Query('scope') scope?: string,
    @Query('entityType') entityType?: string,
    @Query('languages') languages?: string,
    @Query('topics') topics?: string,
    @Query('bookId') bookId?: string,
    @Query('channelIds') channelIds?: string,
    @Query('sort') sort?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    const data = await this.audioService.browse({
      scope,
      entityType: entityType === 'track' ? 'track' : 'series',
      languages: this.parseCsv(languages),
      topics: this.parseCsv(topics),
      bookId,
      channelIds: this.parseCsv(channelIds),
      sort,
      limit: this.parseLimit(limit),
      cursor,
    });
    return { data };
  }

  @Get('series/:id')
  @Header('Cache-Control', 'public, max-age=900, stale-while-revalidate=3600')
  async getSeries(@Param('id') id: string) {
    const data = await this.audioService.getSeries(id);
    if (!data) {
      throw new NotFoundException(`Audio series not found: ${id}`);
    }
    return { data };
  }

  @Get('tracks/:id')
  @Header('Cache-Control', 'public, max-age=900, stale-while-revalidate=3600')
  async getTrack(@Param('id') id: string) {
    const data = await this.audioService.getTrackDetail(id);
    if (!data) {
      throw new NotFoundException(`Audio track not found: ${id}`);
    }
    return { data };
  }

  @Get('channels/:id')
  @Header('Cache-Control', 'public, max-age=900, stale-while-revalidate=3600')
  async getChannel(@Param('id') id: string) {
    const data = await this.audioService.getChannelAudio(id);
    if (!data) {
      throw new NotFoundException(`Audio channel not found: ${id}`);
    }
    return { data };
  }

  @Get('channels/:id/tracks')
  @Header('Cache-Control', 'public, max-age=300, stale-while-revalidate=900')
  async getChannelTracks(
    @Param('id') id: string,
    @Query('languages') languages?: string,
    @Query('sort') sort?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    const data = await this.audioService.getChannelTracks(id, {
      languages: this.parseCsv(languages),
      sort,
      limit: this.parseLimit(limit),
      cursor,
    });
    if (!data) {
      throw new NotFoundException(`Audio channel not found: ${id}`);
    }
    return { data };
  }

  @Get('collections/:id')
  @Header('Cache-Control', 'public, max-age=900, stale-while-revalidate=3600')
  async getCollection(
    @Param('id') id: string,
    @Query('limit') limit?: string,
  ) {
    const data = await this.audioService.getCollection(
      id,
      this.parseLimit(limit),
    );
    if (!data) {
      throw new NotFoundException(`Audio collection not found: ${id}`);
    }
    return { data };
  }

  @Get('collections/:id/items')
  @Header('Cache-Control', 'public, max-age=900, stale-while-revalidate=3600')
  async getCollectionItems(
    @Param('id') id: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    const data = await this.audioService.getCollectionItems(id, {
      limit: this.parseLimit(limit),
      cursor,
    });
    if (!data) {
      throw new NotFoundException(`Audio collection not found: ${id}`);
    }
    return { data };
  }

  @Get('track-by-youtube/:videoId')
  @Header('Cache-Control', 'public, max-age=900, stale-while-revalidate=3600')
  async getTrackByYoutubeId(@Param('videoId') videoId: string) {
    const data = await this.audioService.findTrackByYoutubeId(videoId);
    return { data };
  }

  @Get('stream/:id')
  async getAudioStream(@Param('id') id: string) {
    try {
      const data = await this.audioService.resolveStream(id);
      return { data };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        'Failed to resolve audio stream',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('sync')
  async getSyncData(@Query('since') since?: string) {
    const timestamp = since ? parseInt(since, 10) : undefined;
    const data = await this.audioService.getSyncData(timestamp);
    return { data };
  }

  @Get('search')
  async search(
    @Query('q') q?: string,
    @Query('type') type?: string,
    @Query('scope') scope?: string,
    @Query('languages') languages?: string,
    @Query('topics') topics?: string,
    @Query('bookId') bookId?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    const normalizedType =
      type === 'series' || type === 'track' || type === 'channel'
        ? type
        : 'all';
    const data = await this.audioService.search({
      q: q ?? '',
      type: normalizedType,
      scope,
      languages: this.parseCsv(languages),
      topics: this.parseCsv(topics),
      bookId,
      cursor,
      limit: this.parseLimit(limit),
    });
    return { data };
  }

  @Post('trigger-sync')
  async triggerSync(@Headers('x-api-key') apiKey?: string) {
    const expectedKey = this.configService.get<string>('ADMIN_API_KEY');
    if (!expectedKey || apiKey !== expectedKey) {
      throw new UnauthorizedException('Invalid or missing API key');
    }

    this.audioService.syncCatalogFromGitHub().catch((err) => {
      console.error('Background sync failed:', err);
    });
    return { status: 'accepted', message: 'Audio catalog sync initiated' };
  }
}
