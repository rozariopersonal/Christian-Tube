import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { GuardsModule } from "../../guards/guards.module";
import { AnalyticsModule } from "../analytics/analytics.module";
import { SermonRagController } from "./sermon-rag.controller";
import { SermonRagService } from "./sermon-rag.service";

@Module({
  imports: [ConfigModule, GuardsModule, AnalyticsModule],
  controllers: [SermonRagController],
  providers: [SermonRagService],
})
export class SermonRagModule {}
