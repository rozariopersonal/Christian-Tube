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

interface SearchBody {
  query?: string;
  topK?: number;
}

@Controller(["sermon-rag", "api/sermon-rag"])
@UseGuards(AuthGuard)
export class SermonRagController {
  constructor(private readonly sermonRag: SermonRagService, private readonly proxy: SermonProxyTokenService) {}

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
}
