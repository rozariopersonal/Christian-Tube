import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  ALLOWED_GROUP_COLORS,
  ALLOWED_GROUP_ICONS,
} from '../../video-groups/dto/video-group.dto';

export const ALLOWED_MEDIA_KINDS = ['VIDEO', 'SHORT', 'SONG'] as const;
export type MediaKindValue = (typeof ALLOWED_MEDIA_KINDS)[number];

export class SubmitVideoRequestDto {
  @IsString()
  @MaxLength(500)
  videoUrl!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  youtubeVideoId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  thumbnail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  channelName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  duration?: string;

  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_MEDIA_KINDS)
  requestedKind?: MediaKindValue;

  @IsOptional()
  @IsString()
  groupId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  requestedGroupName?: string;

  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_GROUP_ICONS)
  requestedGroupIcon?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class ApproveVideoRequestDto {
  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_MEDIA_KINDS)
  mediaKind?: MediaKindValue;

  @IsOptional()
  @IsString()
  groupId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  newGroupName?: string;

  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_GROUP_ICONS)
  newGroupIconName?: string;

  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_GROUP_COLORS)
  newGroupIconColor?: string;
}

export class RejectVideoRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class CreateCuratedVideoDto {
  @IsString()
  @MaxLength(500)
  videoUrlOrId!: string;

  @IsString()
  @IsIn(ALLOWED_MEDIA_KINDS)
  mediaKind!: MediaKindValue;

  @IsOptional()
  @IsString()
  groupId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  newGroupName?: string;

  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_GROUP_ICONS)
  newGroupIconName?: string;

  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_GROUP_COLORS)
  newGroupIconColor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  titleOverride?: string;
}

export class UpdateCuratedVideoDto {
  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_MEDIA_KINDS)
  mediaKind?: MediaKindValue;

  @IsOptional()
  @IsString()
  groupId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  newGroupName?: string;

  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_GROUP_ICONS)
  newGroupIconName?: string;

  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_GROUP_COLORS)
  newGroupIconColor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  titleOverride?: string;
}
