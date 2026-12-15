import {
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  Body,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../guards/auth.guard';
import { CurrentUser, CurrentUser as CurrentUserType } from '../../guards/current-user.decorator';
import {
  ShortsService,
  InitiateUploadDto,
  CreateShortRequestDto,
  CompleteShortRequestDto,
} from './shorts.service';

@Controller(['shorts', 'api/shorts'])
export class ShortsController {
  constructor(private readonly shortsService: ShortsService) {}

  @Get('quota-status')
  async getQuotaStatus() {
    return this.shortsService.getQuotaStatus();
  }

  @UseGuards(AuthGuard)
  @Post('initiate-upload')
  async initiateUpload(
    @CurrentUser() user: CurrentUserType,
    @Body() dto: InitiateUploadDto,
  ) {
    return this.shortsService.initiateUploadSession({ ...dto, userId: user.userId, userEmail: user.email });
  }

  @UseGuards(AuthGuard)
  @Post('requests')
  async createRequest(
    @CurrentUser() user: CurrentUserType,
    @Body() dto: CreateShortRequestDto,
  ) {
    return this.shortsService.createRequest({
      ...dto,
      userId: user.userId,
      userEmail: user.email,
    });
  }

  @UseGuards(AuthGuard)
  @Get('my-creations')
  async getMyCreations(@CurrentUser() user: CurrentUserType) {
    return this.shortsService.getMyCreations(user.userId, user.email);
  }

  @UseGuards(AuthGuard)
  @Delete('requests/:id')
  async cancelRequest(
    @CurrentUser() user: CurrentUserType,
    @Param('id') id: string,
  ) {
    return this.shortsService.cancelRequest(id, user.userId, user.email);
  }

  @Post('internal/complete')
  async completeInternal(
    @Headers('x-internal-secret') internalSecret?: string,
    @Body() dto?: CompleteShortRequestDto,
  ) {
    const expectedSecret = process.env.INTERNAL_WORKER_SECRET || process.env.ADMIN_API_KEY;
    if (!expectedSecret || !internalSecret || internalSecret !== expectedSecret) {
      throw new UnauthorizedException('Invalid or missing internal secret');
    }
    return this.shortsService.completeRequest(dto as CompleteShortRequestDto);
  }

  @UseGuards(AuthGuard)
  @Post('record-creation')
  async recordCreation(
    @CurrentUser() user: CurrentUserType,
    @Body() data: any,
  ) {
    return this.shortsService.recordCreation({ ...data, userId: user.userId, userEmail: user.email });
  }

  @Post('cleanup-legacy-shorts')
  async cleanupLegacyShorts() {
    return this.shortsService.cleanupLegacyShorts();
  }
}