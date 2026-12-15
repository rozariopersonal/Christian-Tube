import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export const ADMIN_ANALYTICS_PLATFORMS = [
  'all',
  'android',
  'ios',
  'web',
  'desktop',
  'backend',
] as const;

export type AdminAnalyticsPlatform = (typeof ADMIN_ANALYTICS_PLATFORMS)[number];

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

export class AdminRollupBodyDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  days?: number = 7;
}
