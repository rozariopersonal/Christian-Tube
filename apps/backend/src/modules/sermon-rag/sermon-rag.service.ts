import {
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import axios from "axios";
import { classifyQueryType } from "../analytics/analytics.catalog";
import { AnalyticsService } from "../analytics/analytics.service";

export interface SermonVectorHit {
  id: string;
  score: number;
  data?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class SermonRagService {
  private readonly logger = new Logger(SermonRagService.name);

  constructor(
    private readonly config: ConfigService,
    @Optional() private readonly analytics?: AnalyticsService,
  ) {}

  getClientConfig() {
    const restUrl = this.config.get<string>("sermonVector.restUrl")?.trim();
    const readOnlyToken = this.config
      .get<string>("sermonVector.readOnlyToken")
      ?.trim();
    const restToken = this.config.get<string>("sermonVector.restToken")?.trim();
    if (!restUrl || (!readOnlyToken && !restToken)) {
      throw new ServiceUnavailableException(
        "Sermon moment search is not configured",
      );
    }
    return {
      geminiApiKey: this.config.get<string>("geminiApiKey")?.trim() || null,
      model: this.config.get<string>("geminiModel") || "gemini-2.5-flash-lite",
      keyVersion: this.config.get<string>("geminiKeyVersion") || "1",
      proxySearch: Boolean(restToken),
      upstashVector: {
        restUrl: restUrl.replace(/\/+$/, ""),
        readOnlyToken: readOnlyToken || null,
        namespace: this.config.get<string>("sermonVector.namespace") || "video-chunks",
      },
    };
  }

  async search(query: string, topK: number): Promise<SermonVectorHit[]> {
    const restUrl = this.config
      .get<string>("sermonVector.restUrl")
      ?.trim()
      .replace(/\/+$/, "");
    const restToken = this.config.get<string>("sermonVector.restToken")?.trim();
    if (!restUrl || !restToken) {
      throw new ServiceUnavailableException("Sermon search is not configured");
    }

    const rawNamespace =
      this.config.get<string>("sermonVector.namespace") || "sermons";
    const namespace = encodeURIComponent(rawNamespace);
    const startedAt = Date.now();
    try {
      const response = await axios.post(
        `${restUrl}/query-data/${namespace}`,
        {
          data: query,
          topK,
          includeMetadata: true,
          includeData: true,
          queryMode: "HYBRID",
        },
        {
          headers: { Authorization: `Bearer ${restToken}` },
          timeout: this.config.get<number>("sermonVector.timeoutMs") || 8000,
        },
      );
      const results = response.data?.result;
      if (!Array.isArray(results) || results.length === 0) {
        this.recordSearchAnalytics(query, rawNamespace, startedAt, {
          status: "empty",
          resultCount: 0,
          topScore: null,
          avgScore: null,
        });
        return [];
      }
      const mapped = results.map((hit: Record<string, unknown>) => ({
        id: String(hit.id || ""),
        score: Number(hit.score || 0),
        data: typeof hit.data === "string" ? hit.data : undefined,
        metadata:
          hit.metadata && typeof hit.metadata === "object"
            ? (hit.metadata as Record<string, unknown>)
            : undefined,
      }));
      const scores = mapped
        .map((h) => h.score)
        .filter((s) => Number.isFinite(s));
      const topScore =
        scores.length > 0
          ? Math.round(Math.max(...scores) * 10000) / 10000
          : null;
      const avgScore =
        scores.length > 0
          ? Math.round(
              (scores.reduce((sum, s) => sum + s, 0) / scores.length) * 10000,
            ) / 10000
          : null;
      this.recordSearchAnalytics(query, rawNamespace, startedAt, {
        status: "ok",
        resultCount: mapped.length,
        topScore,
        avgScore,
      });
      return mapped;
    } catch (error) {
      this.recordSearchAnalytics(query, rawNamespace, startedAt, {
        status: "error",
        resultCount: 0,
        topScore: null,
        avgScore: null,
      });
      this.logger.warn(
        `Sermon vector query failed: ${axios.isAxiosError(error) ? error.message : "unknown error"}`,
      );
      throw new ServiceUnavailableException(
        "Sermon search is temporarily unavailable",
      );
    }
  }

  private recordSearchAnalytics(
    query: string,
    namespace: string,
    startedAt: number,
    details: {
      status: "ok" | "empty" | "error";
      resultCount: number;
      topScore: number | null;
      avgScore: number | null;
    },
  ): void {
    const latencyMs = Math.max(0, Date.now() - startedAt);
    const trimmed = (query || "").trim();
    this.analytics?.recordServerEvent({
      eventType: "vector_search",
      featureKey: "sermon_rag",
      actionName: "sermon_vector_backend",
      durationMs: latencyMs,
      metadata: {
        source: "sermon_vector_backend",
        namespace,
        queryMode: "HYBRID",
        status: details.status,
        resultCount: details.resultCount,
        topScore: details.topScore,
        avgScore: details.avgScore,
        latencyMs,
        queryLength: trimmed.length,
        wordCount: trimmed.split(/\s+/).filter(Boolean).length,
        queryType: classifyQueryType(trimmed),
        cacheHit: false,
        degraded: details.status === "error",
      },
    });
  }
}

