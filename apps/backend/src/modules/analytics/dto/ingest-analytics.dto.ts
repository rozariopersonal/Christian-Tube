import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  ANALYTICS_EVENT_TYPES,
  ANALYTICS_PLATFORMS,
  AnalyticsEventType,
  AnalyticsPlatform,
} from '../analytics.catalog';

export class IngestEventItemDto {
  @IsIn(ANALYTICS_EVENT_TYPES)
  eventType!: AnalyticsEventType;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  featureKey!: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  actionName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  screenName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  route?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  settingKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  settingValue?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  previousValue?: string;

  @IsOptional()
  @IsBoolean()
  isDefaultValue?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(14400000)
  durationMs?: number;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  sessionId?: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  appVersion?: string;

  @IsOptional()
  @IsISO8601()
  clientTimestamp?: string;
}

export class IngestAnalyticsBatchDto {
  @IsString()
  @MinLength(4)
  @MaxLength(128)
  deviceId!: string;

  @IsIn(ANALYTICS_PLATFORMS)
  platform!: AnalyticsPlatform;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  appVersion?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => IngestEventItemDto)
  events!: IngestEventItemDto[];
}
