import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import axios from "axios";

export interface SermonVectorHit {
  id: string;
  score: number;
  data?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class SermonRagService {
  private readonly logger = new Logger(SermonRagService.name);

  constructor(private readonly config: ConfigService) {}

  getClientConfig() {
    const restUrl = this.config.get<string>("sermonVector.restUrl")?.trim();
    const readOnlyToken = this.config
      .get<string>("sermonVector.readOnlyToken")
      ?.trim();
    if (!restUrl || !readOnlyToken) {
      throw new ServiceUnavailableException(
        "Sermon moment search is not configured",
      );
    }
    return {
      geminiApiKey: this.config.get<string>("geminiApiKey")?.trim() || null,
      model: this.config.get<string>("geminiModel") || "gemini-2.5-flash-lite",
      keyVersion: this.config.get<string>("geminiKeyVersion") || "1",
      upstashVector: {
        restUrl: restUrl.replace(/\/+$/, ""),
        readOnlyToken,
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

    const namespace = encodeURIComponent(
      this.config.get<string>("sermonVector.namespace") || "sermons",
    );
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
      if (!Array.isArray(results)) return [];
      return results.map((hit: Record<string, unknown>) => ({
        id: String(hit.id || ""),
        score: Number(hit.score || 0),
        data: typeof hit.data === "string" ? hit.data : undefined,
        metadata:
          hit.metadata && typeof hit.metadata === "object"
            ? (hit.metadata as Record<string, unknown>)
            : undefined,
      }));
    } catch (error) {
      this.logger.warn(
        `Sermon vector query failed: ${axios.isAxiosError(error) ? error.message : "unknown error"}`,
      );
      throw new ServiceUnavailableException(
        "Sermon search is temporarily unavailable",
      );
    }
  }
}

