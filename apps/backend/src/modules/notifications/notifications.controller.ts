import { Body, Controller, Delete, Get, Headers, HttpCode, Optional, Post, Query, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../../guards/admin.guard';
import { AuthGuard } from '../../guards/auth.guard';
import { CurrentUser, CurrentUser as CurrentUserType } from '../../guards/current-user.decorator';
import { AudioNoticesService } from './audio-notices.service';
import { ArticleNoticesService } from './article-notices.service';
import { ChannelNoticesService } from './channel-notices.service';
import { AdminPushService } from './admin-push.service';
import { VideoPushService } from './video-push.service';

@Controller(['notifications', 'api/notifications'])
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(
    private readonly videoPushService: VideoPushService,
    @Optional() private readonly notices?: ChannelNoticesService,
  ) {}

  @Get('notices')
  getNotices(@CurrentUser() user: CurrentUserType) {
    return this.notices?.list(user.userId) ?? [];
  }

  @Get('channel-revocations')
  getChannelRevocations() {
    return this.notices?.revocations() ?? [];
  }

  @Get()
  async getNotifications(
    @CurrentUser() user: CurrentUserType,
    @Query('limit') limit?: string,
    @Query('includeReadState') includeReadState?: string,
  ) {
    const parsedLimit = limit ? parseInt(limit, 10) : 40;
    return this.videoPushService.getUserNotifications(
      user.userId,
      Number.isFinite(parsedLimit) ? parsedLimit : 40,
      includeReadState !== 'false',
    );
  }

  @Post('read')
  async markRead(
    @CurrentUser() user: CurrentUserType,
    @Body() body: { videoId?: string; markAll?: boolean },
  ) {
    return this.videoPushService.markNotificationsRead(user.userId, body || {});
  }

  @Post('device-token')
  async registerDeviceToken(
    @CurrentUser() user: CurrentUserType,
    @Body() body: { token: string; platform?: string; instanceId?: string; supportsNativeVideoTray?: boolean },
  ) {
    return this.videoPushService.registerDeviceToken(user, body);
  }

  @Delete('device-token')
  async unregisterDeviceToken(
    @CurrentUser() user: CurrentUserType,
    @Body() body: { token: string },
  ) {
    return this.videoPushService.unregisterDeviceToken(user.userId, body?.token || '');
  }
}

@Controller(['notifications/admin', 'api/notifications/admin'])
@UseGuards(AdminGuard)
export class AdminNotificationsController {
  constructor(private readonly adminPushService: AdminPushService) {}

  @Post('device-token')
  async registerDeviceToken(@Body() body: { token: string }) {
    await this.adminPushService.registerToken(body?.token || '');
    return { status: 'ok' };
  }

  @Delete('device-token')
  async unregisterDeviceToken(@Body() body: { token: string }) {
    await this.adminPushService.unregisterToken(body?.token || '');
    return { status: 'ok' };
  }
}

@Controller(['notifications/ingest', 'api/notifications/ingest'])
export class ArticleNoticeIngestController {
  constructor(private readonly articles: ArticleNoticesService, private readonly audio: AudioNoticesService) {}

  @Post('audio')
  @HttpCode(200)
  ingestAudio(@Headers('x-content-relay-secret') secret: string | undefined, @Body() body: unknown) {
    return this.audio.ingest(secret, body);
  }

  @Post('articles/baseline')
  @HttpCode(200)
  baseline(@Headers('x-content-relay-secret') secret: string | undefined, @Body() body: unknown) {
    return this.articles.baseline(secret, body);
  }

  @Post('articles')
  @HttpCode(200)
  ingest(@Headers('x-content-relay-secret') secret: string | undefined, @Body() body: unknown) {
    return this.articles.ingest(secret, body);
  }
}
