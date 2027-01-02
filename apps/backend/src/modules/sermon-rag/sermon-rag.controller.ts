import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Post,
  Res,
  UseGuards,
} from "@nestjs/common";
import { Response } from "express";
import { AuthGuard } from "../../guards/auth.guard";
import { SermonRagService } from "./sermon-rag.service";
import { SermonProxyTokenService } from "./sermon-proxy-token.service";
import { SermonRerankService } from "./sermon-rerank.service";

interface SearchBody {
  query?: string;
  topK?: number;
}

interface RerankBody {
  query?: string;
  ids?: unknown;
}

@Controller(["sermon-rag", "api/sermon-rag"])
@UseGuards(AuthGuard)
export class SermonRagController {
  constructor(
    private readonly sermonRag: SermonRagService,
    private readonly proxy: SermonProxyTokenService,
    private readonly reranker: SermonRerankService,
  ) {}

  @Get("config")
  getClientConfig(@Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store, max-age=0");
    response.setHeader("Pragma", "no-cache");
    const config = this.sermonRag.getClientConfig();
    const url = this.proxy.publicUrl();
    const token = url ? this.proxy.issue() : null;
    if (!url || !token) return config;
    return { ...config, upstashVector: { ...config.upstashVector, restUrl: url, readOnlyToken: token } };
  }

  @Post("search")
  async search(@Body() body?: SearchBody) {
    const query = typeof body?.query === "string" ? body.query.trim() : "";
    if (!query || query.length > 1000) {
      throw new HttpException(
        "Query must be between 1 and 1000 characters",
        HttpStatus.BAD_REQUEST,
      );
    }
    const topK = Number.isFinite(body?.topK)
      ? Math.max(1, Math.min(50, Math.floor(body?.topK as number)))
      : 12;
    return { results: await this.sermonRag.search(query, topK) };
  }

  /**
   * Optionally reorders vector-search chunk ids with Gemini. Always succeeds:
   * when reranking is unavailable the ids come back in their original order.
   */
  @Post("rerank")
  async rerank(@Body() body?: RerankBody) {
    const query = typeof body?.query === "string" ? body.query.trim() : "";
    const ids = Array.isArray(body?.ids)
      ? body!.ids.filter(
          (id): id is string => typeof id === "string" && id.length > 0 && id.length <= 128,
        )
      : [];
    if (!query || query.length > 1000 || ids.length === 0 || ids.length > 50) {
      throw new HttpException(
        "Query must be 1-1000 characters and ids must contain 1-50 chunk ids",
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.reranker.rerank(query, ids);
  }
}
