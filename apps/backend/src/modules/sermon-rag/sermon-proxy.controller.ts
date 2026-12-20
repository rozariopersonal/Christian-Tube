import { Body, Controller, Headers, HttpException, HttpStatus, Param, Post, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SermonProxyTokenService } from './sermon-proxy-token.service';
import { SermonRagService } from './sermon-rag.service';

// Compatibility for installed clients that query an Upstash-shaped endpoint.
@Controller(['sermon-rag', 'api/sermon-rag'])
export class SermonProxyController {
  constructor(private readonly tokens: SermonProxyTokenService, private readonly rag: SermonRagService,
    private readonly config: ConfigService) {}

  @Post('query-data/:namespace')
  async query(@Headers('authorization') authorization: string | undefined, @Param('namespace') namespace: string,
    @Body() body: { data?: unknown; topK?: unknown; queryMode?: unknown }) {
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
    if (!this.tokens.verify(token)) throw new UnauthorizedException();
    const expected = this.config.get<string>('sermonVector.namespace') || 'video-chunks';
    if (namespace !== expected || typeof body?.data !== 'string' || !body.data.trim() ||
        body.data.length > 1000 || (body.queryMode !== undefined && body.queryMode !== 'HYBRID')) {
      throw new HttpException('Invalid Moment search', HttpStatus.BAD_REQUEST);
    }
    const topK = typeof body.topK === 'number' && Number.isFinite(body.topK)
      ? Math.max(1, Math.min(50, Math.floor(body.topK))) : 20;
    return { result: await this.rag.search(body.data.trim(), topK) };
  }
}
