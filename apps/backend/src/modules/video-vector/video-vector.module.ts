import { Global, Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module';
import { VideoVectorService } from './video-vector.service';

@Global()
@Module({
  imports: [AnalyticsModule],
  providers: [VideoVectorService],
  exports: [VideoVectorService],
})
export class VideoVectorModule {}
