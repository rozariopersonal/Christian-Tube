import { Controller, Get, Param, Res, HttpException, HttpStatus, Query, Post, Headers, UnauthorizedException, NotFoundException, Header, NotAcceptableException, Req } from '@nestjs/common';
import { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { AudioService } from './audio.service';
import { runRequestBackgroundWork } from '../../services/request-background-work';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const gzipAsync = promisify(gzip);

@Controller(['audio', 'api/audio'])
export class AudioController {
  constructor(
    private readonly configService: ConfigService,
    private readonly audioService: AudioService,
  ) {}

  @Get('catalog')
  @Header('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400')
  async getCatalog() {
    const data = await this.audioService.getCatalog();
    return { data };
  }

  @Get('series/:id')
  @Header('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400')
  async getSeries(
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('sort') sort?: string,
    @Query('q') q?: string,
  ) {
    const parsedPage = page !== undefined ? parseInt(page, 10) : undefined;
    const parsedLimit = limit !== undefined ? parseInt(limit, 10) : undefined;
    const data = await this.audioService.getSeries(id, {
      page: Number.isFinite(parsedPage) ? parsedPage : undefined,
      limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
      sort,
      q,
    });
    if (!data) {
      throw new NotFoundException(`Audio series not found: ${id}`);
    }
    return { data };
  }

  @Get('track-by-youtube/:videoId')
  @Header('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400')
  async getTrackByYoutubeId(@Param('videoId') videoId: string) {
    const data = await this.audioService.findTrackByYoutubeId(videoId);
    return { data };
  }

  @Get('stream/:id')
  async getAudioStream(@Param('id') id: string, @Res() res: Response) {
    const token = this.configService.get<string>('AUDIO_COM_TOKEN');
    
    if (!token) {
      throw new HttpException('Audio service not configured', HttpStatus.INTERNAL_SERVER_ERROR);
    }

    try {
      const response = await fetch(`https://api.audio.com/v1/audio/view?id=${id}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });

      if (!response.ok) {
        throw new HttpException('Failed to resolve audio stream from Audio.com', response.status);
      }

      const data = await response.json();
      const play = data?.play || {};
      const streamUrl = play.url || play.stream_url || play.streamUrl;

      if (!streamUrl) {
        throw new HttpException('Stream URL not found on Audio.com', HttpStatus.NOT_FOUND);
      }

      // Redirect directly to the presigned AWS S3 stream URL
      return res.redirect(HttpStatus.FOUND, streamUrl);
      
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException('Failed to resolve audio stream', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }
  @Get('sync')
  async getSyncData(
    @Query('since') since: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
    @Query('compact') compact?: string,
  ) {
    const timestamp = since ? parseInt(since, 10) : undefined;
    if (timestamp) {
      const encoding = req.headers['accept-encoding'] ? req.acceptsEncodings('gzip', 'identity') : 'identity';
      if (!encoding) throw new NotAcceptableException();
      const data = compact === '1'
        ? await this.audioService.getSyncData(timestamp, true)
        : await this.audioService.getSyncData(timestamp);
      res.vary('Accept-Encoding');
      if (encoding === 'gzip') {
        const body = Buffer.from(JSON.stringify({ data }));
        if (body.length >= 1024 || !req.acceptsEncodings('identity')) {
          res.type('application/json');
          res.set('Content-Encoding', 'gzip');
          return res.send(await gzipAsync(body));
        }
      }
      return res.json({ data });
    }
    const encoding = req.headers['accept-encoding'] ? req.acceptsEncodings('gzip', 'identity') : 'identity';
    if (!encoding) throw new NotAcceptableException();
    const gzip = encoding === 'gzip';
    const body = await this.audioService.getFullSyncPayload(gzip);
    res.vary('Accept-Encoding');
    res.type('application/json');
    if (gzip) res.set('Content-Encoding', 'gzip');
    return res.send(body);
  }

  @Get('search')
  async search(@Query('q') q: string, @Query('limit') limit?: string) {
    if (!q) return { data: [] };
    const max = limit ? parseInt(limit, 10) : 20;
    const results = await this.audioService.searchCatalog(q, max);
    return { data: results };
  }

  @Post('trigger-sync')
  async triggerSync(
    @Headers('x-api-key') apiKey?: string,
    @Query('force') force?: string,
  ) {
    const expectedKey = this.configService.get<string>('ADMIN_API_KEY');
    if (!expectedKey || apiKey !== expectedKey) {
      throw new UnauthorizedException('Invalid or missing API key');
    }

    const isForce = force === 'true' || force === '1';
    const completed = await runRequestBackgroundWork(
      () => this.audioService.syncCatalogFromGitHub(isForce),
      (err) => console.error('Background sync failed:', err),
    );
    return {
      status: completed ? 'completed' : 'accepted',
      message: completed ? 'Audio catalog sync completed' : isForce ? 'Forced audio catalog sync initiated' : 'Audio catalog sync initiated',
    };
  }
}
