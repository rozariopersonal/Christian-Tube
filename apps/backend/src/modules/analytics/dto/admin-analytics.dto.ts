import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const ADMIN_ANALYTICS_PLATFORMS = [
  'all',
  'android',
  'ios',
  'web',
  'desktop',
  'backend',
] as const;

export type AdminAnalyticsPlatform = (typeof ADMIN_ANALYTICS_PLATFORMS)[number];

export const ADMIN_TIME_BASIS_VALUES = ['ops', 'user_local'] as const;

export type AdminTimeBasis = (typeof ADMIN_TIME_BASIS_VALUES)[number];

export class AdminAnalyticsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  days?: number = 30;

  @IsOptional()
  @IsIn(ADMIN_ANALYTICS_PLATFORMS)
  platform?: AdminAnalyticsPlatform = 'all';
}

export class AdminUsageTrendsQueryDto extends AdminAnalyticsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-720)
  @Max(840)
  tzOffsetMinutes?: number = 0;

  @IsOptional()
  @IsIn(ADMIN_TIME_BASIS_VALUES)
  timeBasis?: AdminTimeBasis = 'ops';
}

export class AdminActivityGridQueryDto extends AdminUsageTrendsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  featureKey?: string;
}

export class AdminRollupBodyDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  days?: number = 7;
}
