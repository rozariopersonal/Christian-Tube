import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AdminGuard } from '../../guards/admin.guard';
import { CreateVideoGroupDto, UpdateVideoGroupDto } from './dto/video-group.dto';
import { VideoGroupsService } from './video-groups.service';

@Controller(['video-groups', 'api/video-groups'])
export class VideoGroupsController {
  constructor(private readonly videoGroupsService: VideoGroupsService) {}

  @Get()
  findAllPublic() {
    return this.videoGroupsService.findAllPublic();
  }

  @UseGuards(AdminGuard)
  @Get('admin/all')
  findAllAdmin() {
    return this.videoGroupsService.findAllAdmin();
  }

  @UseGuards(AdminGuard)
  @Post()
  create(@Body() dto: CreateVideoGroupDto) {
    return this.videoGroupsService.createOrFindByName(dto);
  }

  @UseGuards(AdminGuard)
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateVideoGroupDto) {
    return this.videoGroupsService.updateGroup(id, dto);
  }

  @UseGuards(AdminGuard)
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.videoGroupsService.deleteGroup(id);
  }
}
