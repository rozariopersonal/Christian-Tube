import { Body, Controller, Delete, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../guards/auth.guard';
import { CurrentUser, CurrentUser as CurrentUserType } from '../../guards/current-user.decorator';
import { VideoPushService } from './video-push.service';

@Controller(['notifications', 'api/notifications'])
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(private readonly videoPushService: VideoPushService) {}

  @Post('device-token')
  async registerDeviceToken(
    @CurrentUser() user: CurrentUserType,
    @Body() body: { token: string; platform?: string; instanceId?: string },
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
