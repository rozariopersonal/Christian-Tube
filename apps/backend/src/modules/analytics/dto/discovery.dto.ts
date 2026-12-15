import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ANALYTICS_PLATFORMS, AnalyticsPlatform } from '../analytics.catalog';

export const DISCOVERY_SURFACES = ['feed', 'profile'] as const;
export type DiscoverySurface = (typeof DISCOVERY_SURFACES)[number];

export const NUDGE_FEEDBACK_ACTIONS = ['shown', 'clicked', 'dismissed'] as const;
export type NudgeFeedbackAction = (typeof NUDGE_FEEDBACK_ACTIONS)[number];

export const DISCOVERY_COHORTS = ['treatment', 'holdout'] as const;
export type DiscoveryCohort = (typeof DISCOVERY_COHORTS)[number];

export class RecommendationQueryDto {
  @IsString()
  @MinLength(4)
  @MaxLength(128)
  deviceId!: string;

  @IsOptional()
  @IsIn(ANALYTICS_PLATFORMS)
  platform?: AnalyticsPlatform;

  @IsOptional()
  @IsIn(DISCOVERY_SURFACES)
  surface?: DiscoverySurface;
}

export class NudgeFeedbackDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  nudgeId!: string;

  @IsString()
  @MinLength(4)
  @MaxLength(128)
  deviceId!: string;

  @IsIn(ANALYTICS_PLATFORMS)
  platform!: AnalyticsPlatform;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  featureKey!: string;

  @IsIn(NUDGE_FEEDBACK_ACTIONS)
  action!: NudgeFeedbackAction;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  triggerReason?: string;

  @IsOptional()
  @IsIn(DISCOVERY_COHORTS)
  cohort?: DiscoveryCohort;
}
