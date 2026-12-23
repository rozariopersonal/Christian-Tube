import { timingSafeEqual } from 'node:crypto';
import {
  Controller,
  BadRequestException,
  HttpCode,
  NotFoundException,
  ServiceUnavailableException,
  Post,
  Get,
  Param,
  Headers,
  Query,
  Body,
  Req,
  Res,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { SyncService } from './sync.service';
import { InvalidWebSubPayload } from './websub-relay';
import { ProductionV2WebSubService } from './production-v2-websub.service';
import { runRequestBackgroundWork } from '../../services/request-background-work';

@Controller(['sync', 'youtube', 'api/sync', 'api/youtube'])
export class SyncController {
  private readonly logger = new Logger(SyncController.name);

  constructor(
    private readonly syncService: SyncService,
    private readonly configService: ConfigService,
    private readonly productionV2: ProductionV2WebSubService,
  ) {}

  private authorizeV2Job(secret?: string): void {
    if (!this.productionV2.isV2()) return;
    const expected = this.configService.get<string>('internalJobSecret') || '';
    const candidate = Buffer.from(secret || '');
    const key = Buffer.from(expected);
    if (!key.length || candidate.length !== key.length || !timingSafeEqual(candidate, key)) {
      throw new UnauthorizedException('Invalid job secret');
    }
  }

  /**
   * Google WebSub Verification Handshake (GET)
   */
  @Get(['webhook', 'webhooks'])
  async verifyWebSubSubscription(
    @Query('hub.mode') mode?: string,
    @Query('hub.challenge') challenge?: string,
    @Query('hub.topic') topic?: string,
    @Res() res?: Response,
  ) {
    if (this.productionV2.isV2() && !(await this.productionV2.validChallenge(mode, topic))) {
      return res ? res.status(404).send() : '';
    }
    this.logger.log(`Google WebSub verification challenge (mode: ${mode}, topic: ${topic})`);
    if (challenge && res) {
      return res.status(200).send(challenge);
    }
    return res ? res.status(200).send('OK') : challenge || 'OK';
  }

  /**
   * Google WebSub Real-Time Push Notification (POST)
   */
  @Post(['webhook', 'webhooks'])
  async handleWebSubPush(
    @Req() req: any,
    @Body() body: any,
    @Res() res: Response,
  ) {
    const rawXml = typeof body === 'string' ? body : (req.rawBody || JSON.stringify(body));
    if (this.productionV2.isV2()) {
      if (!this.syncService.isSyncEnabled()) throw new ServiceUnavailableException('YouTube sync is disabled');
      if (typeof rawXml !== 'string' || !this.productionV2.verify(rawXml, req.headers['x-hub-signature'])) {
        throw new UnauthorizedException('Invalid WebSub signature');
      }
      try {
        await this.productionV2.enqueue(rawXml);
      } catch (error) {
        if (error instanceof InvalidWebSubPayload) throw new BadRequestException('Invalid Atom event');
        throw new ServiceUnavailableException('WebSub event must be retried');
      }
      return res.status(204).send();
    }
    // Cloud Run can suspend CPU after a response. Persist staging pushes before acknowledging.
    if (process.env.CLOUD_RUN_SCHEDULED_TASKS === 'true' &&
        (process.env.STAGING_CHANNEL === 'alpha' || process.env.STAGING_CHANNEL === 'beta')) {
      try {
        if (typeof rawXml !== 'string') throw new InvalidWebSubPayload();
        await this.syncService.handleRelayedWebSubPush(rawXml);
      } catch (error) {
        if (error instanceof InvalidWebSubPayload) throw new BadRequestException('Invalid Atom event');
        throw new ServiceUnavailableException('WebSub event must be retried');
      }
      return res.status(204).send();
    }
    this.logger.log('Incoming Google WebSub real-time video push notification received.');

    this.syncService.handleWebSubPushNotification(rawXml).catch((err) => {
      this.logger.error(`Error processing WebSub push: ${err.message}`);
    });

    return res.status(204).send();
  }

  /**
   * Transfer ownership after every entry is terminal or durably queued.
   */
  @Post('webhook/relay')
  @HttpCode(200)
  async handleRelayedWebSubPush(
    @Headers('x-websub-relay-secret') secret?: string,
    @Body() body?: unknown,
  ): Promise<{ accepted: true }> {
    if (this.productionV2.isV2()) throw new NotFoundException();
    const expected = process.env.WEB_SUB_RELAY_SECRET;
    if (!expected) throw new NotFoundException();
    const candidate = Buffer.from(typeof secret === 'string' ? secret : '');
    const key = Buffer.from(expected);
    if (candidate.length !== key.length || !timingSafeEqual(candidate, key)) {
      throw new UnauthorizedException('Invalid webhook relay credentials');
    }
    if (typeof body !== 'string') throw new BadRequestException('Expected Atom XML');
    try {
      await this.syncService.handleRelayedWebSubPush(body);
      return { accepted: true };
    } catch (error) {
      if (error instanceof InvalidWebSubPayload) {
        throw new BadRequestException('Invalid Atom event');
      }
      this.logger.warn('Relayed WebSub event not acknowledged; upstream must retry');
      throw new ServiceUnavailableException('Webhook event must be retried');
    }
  }

  /**
   * Check or toggle YouTube sync status at runtime
   */
  @Get('status')
  getSyncStatus() {
    return {
      enabled: this.syncService.isSyncEnabled(),
      envDefault: this.configService.get<boolean>('youtubeSyncEnabled') !== false,
      timestamp: new Date().toISOString(),
    };
  }

  @Post('toggle')
  toggleSync(
    @Headers('x-job-secret') secret?: string,
    @Query('enabled') enabledQuery?: string,
    @Body() body?: { enabled?: boolean },
  ) {
    this.authorizeV2Job(secret);
    const internalSecret = this.configService.get<string>('internalJobSecret');
    if (internalSecret && secret !== internalSecret) {
      throw new UnauthorizedException('Invalid job secret');
    }

    const nextEnabled =
      typeof body?.enabled === 'boolean'
        ? body.enabled
        : enabledQuery !== undefined
          ? enabledQuery === 'true'
          : !this.syncService.isSyncEnabled();

    this.syncService.setSyncEnabled(nextEnabled);
    return {
      enabled: this.syncService.isSyncEnabled(),
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Manual trigger to sync all channels
   */
  @Get(['', 'sync'])
  async triggerSync(
    @Headers('x-job-secret') secret?: string,
    @Query('force') force?: string,
    @Query('full') full?: string,
  ) {
    this.authorizeV2Job(secret);
    const internalSecret = this.configService.get<string>('internalJobSecret');
    if (internalSecret && secret && secret !== internalSecret) {
      throw new UnauthorizedException('Invalid job secret');
    }

    const isForced = force === 'true';
    const isFull = full === 'true' || full === '1';
    if (!isForced && !this.syncService.isSyncEnabled()) {
      return {
        status: 'disabled',
        message: 'YouTube sync is disabled in this environment. Pass ?force=true or POST /sync/toggle {"enabled":true} to enable.',
        timestamp: new Date().toISOString(),
      };
    }

    this.logger.log(`Manual channel sync triggered via API endpoint (full=${isFull}).`);
    const completed = await runRequestBackgroundWork(
      () => this.syncService.syncAllChannels(true, isFull),
      (e: Error) => this.logger.error(`Manual sync error: ${e.message}`),
    );

    return {
      status: completed ? 'completed' : 'accepted',
      full: isFull,
      message: completed ? 'Channel sync completed' : 'Channel sync process initiated in background',
      timestamp: new Date().toISOString(),
    };
  }

  @Post(['', 'sync'])
  async triggerSyncPost(
    @Headers('x-job-secret') secret?: string,
    @Query('force') force?: string,
    @Query('full') full?: string,
  ) {
    return this.triggerSync(secret, force, full);
  }

  /**
   * Manual trigger to sync a single channel
   */
  @Post('channel/:id')
  async triggerChannelSync(
    @Param('id') id: string,
    @Query('force') force?: string,
    @Query('full') full?: string,
    @Headers('x-job-secret') secret?: string,
  ) {
    this.authorizeV2Job(secret);
    const isForced = force === 'true';
    const isFull = full === 'true' || full === '1';
    if (!isForced && !this.syncService.isSyncEnabled()) {
      return {
        status: 'disabled',
        message: 'YouTube sync is disabled in this environment. Pass ?force=true or POST /sync/toggle {"enabled":true} to enable.',
        timestamp: new Date().toISOString(),
      };
    }

    this.logger.log(`Manual sync triggered for channel: ${id} (full=${isFull})`);
    const completed = await runRequestBackgroundWork(
      () => this.syncService.syncChannel(id, undefined, true, { full: isFull }),
      (e: Error) => this.logger.error(`Single channel sync error: ${e.message}`),
    );

    return {
      status: completed ? 'completed' : 'accepted',
      full: isFull,
      message: completed ? `Sync completed for channel ${id}` : `Sync process initiated for channel ${id}`,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Manual trigger to sync a single newly uploaded video
   */
  @Post('video/:id')
  async triggerVideoSync(@Param('id') id: string, @Query('force') force?: string,
    @Headers('x-job-secret') secret?: string) {
    this.authorizeV2Job(secret);
    const isForced = force === 'true';
    if (!isForced && !this.syncService.isSyncEnabled()) {
      return {
        status: 'disabled',
        message: 'YouTube sync is disabled in this environment. Pass ?force=true or POST /sync/toggle {"enabled":true} to enable.',
        timestamp: new Date().toISOString(),
      };
    }

    this.logger.log(`Instant sync triggered for video: ${id}`);
    const video = await this.syncService.syncSingleVideo(id, true);

    return {
      status: video ? 'synced' : 'pending',
      video,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Manual trigger for metadata backfill
   */
  @Get('backfill')
  @Post('backfill')
  async triggerBackfill(@Headers('x-job-secret') secret?: string) {
    this.authorizeV2Job(secret);
    const internalSecret = this.configService.get<string>('internalJobSecret');
    if (internalSecret && secret && secret !== internalSecret) {
      throw new UnauthorizedException('Invalid job secret');
    }

    this.logger.log('Manual metadata backfill triggered via API endpoint.');
    const completed = await runRequestBackgroundWork(
      () => this.syncService.backfillVideoMetadata(250),
      (e: Error) => this.logger.error(`Manual backfill error: ${e.message}`),
    );

    return {
      status: completed ? 'completed' : 'accepted',
      message: completed ? 'Video metadata backfill completed' : 'Video metadata backfill process initiated in background',
      timestamp: new Date().toISOString(),
    };
  }
}
