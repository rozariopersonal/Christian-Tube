import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration from './config/configuration';
import { GuardsModule } from './guards/guards.module';
import { AdminPipelineDashboardModule } from './modules/admin-pipeline-dashboard/admin-pipeline-dashboard.module';
import { PrismaModule } from './modules/prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    PrismaModule,
    GuardsModule,
    AdminPipelineDashboardModule,
  ],
})
export class PipelineDashboardAppModule {}
