import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { GuardsModule } from "../../guards/guards.module";
import { AnalyticsModule } from "../analytics/analytics.module";
import { SermonRagController } from "./sermon-rag.controller";
import { SermonRagService } from "./sermon-rag.service";
import { SermonProxyController } from "./sermon-proxy.controller";
import { SermonProxyTokenService } from "./sermon-proxy-token.service";
import { SermonRerankService } from "./sermon-rerank.service";

@Module({
  imports: [ConfigModule, GuardsModule, AnalyticsModule],
  controllers: [SermonRagController, SermonProxyController],
  providers: [SermonRagService, SermonProxyTokenService, SermonRerankService],
})
export class SermonRagModule {}
