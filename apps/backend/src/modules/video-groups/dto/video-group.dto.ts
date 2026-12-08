import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export const ALLOWED_GROUP_ICONS = [
  'folder',
  'church',
  'music_note',
  'bolt',
  'menu_book',
  'favorite',
  'podcasts',
  'auto_awesome',
  'groups',
  'mic',
  'headphones',
  'star',
] as const;

export const ALLOWED_GROUP_COLORS = [
  'accent',
  'primary',
  'favourite',
  'watchLater',
  'secondary',
  'tertiary',
] as const;

export class CreateVideoGroupDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  coverUrl?: string;

  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_GROUP_ICONS)
  iconName?: string;

  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_GROUP_COLORS)
  iconColor?: string;
}

export class UpdateVideoGroupDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  coverUrl?: string;

  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_GROUP_ICONS)
  iconName?: string;

  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_GROUP_COLORS)
  iconColor?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
