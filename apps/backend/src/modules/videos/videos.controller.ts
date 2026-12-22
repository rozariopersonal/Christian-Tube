import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AdminGuard } from '../../guards/admin.guard';
import { OptionalAuthGuard } from '../../guards/optional-auth.guard';
import {
  CurrentUser,
  CurrentUser as CurrentUserType,
} from '../../guards/current-user.decorator';
import { VideosService } from './videos.service';
import {
  ApproveVideoRequestDto,
  CreateCuratedVideoDto,
  MediaKindValue,
  RejectVideoRequestDto,
  SubmitVideoRequestDto,
  UpdateCuratedVideoDto,
} from './dto/curated-video.dto';

@Controller(['videos', 'api/videos'])
export class VideosController {
  constructor(private readonly videosService: VideosService) {}

  @Post('caption-status')
  @HttpCode(200)
  lookupCaptionStatus(@Body('videoIds') videoIds: unknown) {
    return this.videosService.lookupCaptionStatus(videoIds);
  }

  @Post('lookup')
  @HttpCode(200)
  lookupPublicVideos(@Body('videoIds') videoIds: unknown) {
    return this.videosService.lookupPublicVideos(videoIds);
  }

  @Get()
  async getVideos(
    @Query('category') category?: string,
    @Query('type') type?: 'VIDEO' | 'SHORT' | 'ALL',
    @Query('channelId') channelId?: string,
    @Query('channelIds') channelIds?: string,
    @Query('groupId') groupId?: string,
    @Query('groupIds') groupIds?: string,
    @Query('includeGroups') includeGroups?: string,
    @Query('search') search?: string,
    @Query('sort') sort?: 'latest' | 'popular' | 'oldest' | 'relevance',
    @Query('limit') limit?: number,
    @Query('offset') offset?: number,
    @Query('publishedBefore') publishedBefore?: string,
    @Query('beforeId') beforeId?: string,
    @Query('publishedAfter') publishedAfter?: string,
    @Query('afterId') afterId?: string,
  ) {
    return this.videosService.findAll({
      category,
      type,
      channelId,
      channelIds,
      groupId,
      groupIds,
      includeGroups,
      search,
      sort,
      limit,
      offset,
      publishedBefore,
      beforeId,
      publishedAfter,
      afterId,
    });
  }

  @UseGuards(OptionalAuthGuard)
  @Get('search-youtube')
  async searchYouTube(@Query('q') q: string) {
    return this.videosService.searchYoutubeVideos(q);
  }

  @UseGuards(AdminGuard)
  @Get('curated')
  async listCurated(
    @Query('groupId') groupId?: string,
    @Query('ungrouped') ungrouped?: string,
    @Query('mediaKind') mediaKind?: MediaKindValue,
    @Query('q') q?: string,
  ) {
    return this.videosService.listCuratedVideos({
      groupId,
      ungrouped: ungrouped === 'true' || ungrouped === '1',
      mediaKind,
      q,
    });
  }

  @UseGuards(AdminGuard)
  @Post('curated')
  async addCurated(@Body() dto: CreateCuratedVideoDto) {
    return this.videosService.addCuratedVideo(dto);
  }

  @UseGuards(AdminGuard)
  @Patch('curated/:id')
  async updateCurated(@Param('id') id: string, @Body() dto: UpdateCuratedVideoDto) {
    return this.videosService.updateCuratedVideo(id, dto);
  }

  @UseGuards(AdminGuard)
  @Delete('curated/:id')
  async deleteCurated(@Param('id') id: string) {
    return this.videosService.deleteCuratedVideo(id);
  }

  @UseGuards(OptionalAuthGuard)
  @Post('request')
  async submitRequest(
    @Body() dto: SubmitVideoRequestDto,
    @CurrentUser() user?: CurrentUserType,
  ) {
    const email =
      user && typeof user.email === 'string' && user.email.trim()
        ? user.email.trim().toLowerCase()
        : 'Anonymous';
    return this.videosService.submitVideoRequest(dto, email);
  }

  @UseGuards(AdminGuard)
  @Get('requests')
  async listRequests(@Query('status') status?: string) {
    return this.videosService.listVideoRequests(status);
  }

  @UseGuards(AdminGuard)
  @Post('requests/:id/approve')
  async approveRequest(
    @Param('id') id: string,
    @Body() dto: ApproveVideoRequestDto,
  ) {
    return this.videosService.approveVideoRequest(id, dto);
  }

  @UseGuards(AdminGuard)
  @Post('requests/:id/reject')
  async rejectRequest(
    @Param('id') id: string,
    @Body() dto: RejectVideoRequestDto,
  ) {
    return this.videosService.rejectVideoRequest(id, dto.reason);
  }

  @Post('import')
  async importShort(
    @Body()
    body: {
      youtubeVideoId: string;
      sourceVideoId?: string;
      creatorName?: string;
      creatorEmail?: string;
      clipStartTime?: number;
      clipEndTime?: number;
      cropOffsetX?: number;
      title?: string;
      description?: string;
      category?: string;
    },
  ) {
    return this.videosService.importShortVideo(body);
  }

  @Get(':id/channel-position')
  async getChannelPosition(@Param('id') id: string) {
    return this.videosService.getChannelPosition(id);
  }

  @Get(':id')
  async getVideo(@Param('id') id: string) {
    return this.videosService.findOne(id);
  }
}
