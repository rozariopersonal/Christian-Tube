import { Injectable, Logger, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHash } from "crypto";
import { AnalyticsService } from "../analytics/analytics.service";
import { CacheService } from "../cache/cache.service";
import {
  SERMON_RERANK_PROMPT,
  SERMON_RERANK_PROMPT_VERSION,
  SERMON_RERANK_RESPONSE_SCHEMA,
  buildRerankUserText,
} from "./sermon-rerank.prompt";
import { mergeRerankedOrder, parseRerankLabels } from "./sermon-rerank.order";

export type SermonRerankStatus =
  | "ok"
  | "cached"
  | "disabled"
  | "skipped"
  | "timeout"
  | "rate_limited"
  | "error";

export interface SermonRerankResult {
  /** Final chunk-id order. Equals the input order whenever reranked is false. */
  order: string[];
  reranked: boolean;
  status: SermonRerankStatus;
}

const MIN_CANDIDATES = 3;
const MAX_CHUNK_CHARS = 2400;
const MAX_CONCURRENT = 16;
const RATE_LIMIT_COOLDOWN_MS = 5 * 60_000;
const ERROR_COOLDOWN_MS = 30_000;

class RerankFailure extends Error {
  constructor(readonly status: "timeout" | "rate_limited" | "error", message: string) {
    super(message);
  }
}

/**
 * Optional Gemini reranker for sermon transcript moments. It only reorders
 * chunk ids that vector search already returned. Every failure falls back to
 * the caller's original vector order, so search never breaks because of it.
 */
@Injectable()
export class SermonRerankService {
  private readonly logger = new Logger(SermonRerankService.name);
  private circuitOpenUntil = 0;
  private circuitReason: "rate_limited" | "error" = "error";
  private activeRequests = 0;

  constructor(
    private readonly config: ConfigService,
    @Optional() private readonly analytics?: AnalyticsService,
    @Optional() private readonly cache?: CacheService,
  ) {}

  isEnabled(): boolean {
    return (
      this.config.get<boolean>("sermonRerank.enabled") === true &&
      Boolean(this.config.get<string>("geminiApiKey")?.trim()) &&
      Boolean(this.vectorUrl && this.vectorToken)
    );
  }

  getStatus() {
    return {
      enabled: this.isEnabled(),
      model: this.model,
      candidates: this.candidateLimit,
      circuitOpen: Date.now() < this.circuitOpenUntil,
    };
  }

  private get model(): string {
    return this.config.get<string>("sermonRerank.model") || "gemini-2.5-flash";
  }

  private get candidateLimit(): number {
    const raw = Number(this.config.get<number>("sermonRerank.candidates"));
    return Number.isFinite(raw) ? Math.max(MIN_CANDIDATES, Math.min(30, Math.floor(raw))) : 20;
  }

  private get timeoutMs(): number {
    const raw = Number(this.config.get<number>("sermonRerank.timeoutMs"));
    return Number.isFinite(raw) && raw > 0 ? raw : 2500;
  }

  private get cacheTtlSec(): number {
    const raw = Number(this.config.get<number>("sermonRerank.cacheTtlSec"));
    return Number.isFinite(raw) && raw > 0 ? raw : 21600;
  }

  private get vectorUrl(): string {
    return (this.config.get<string>("sermonVector.restUrl") || "").trim().replace(/\/+$/, "");
  }

  private get vectorToken(): string {
    return (this.config.get<string>("sermonVector.restToken") || "").trim();
  }

  private get namespace(): string {
    return this.config.get<string>("sermonVector.namespace") || "video-chunks";
  }

  async rerank(query: string, ids: string[]): Promise<SermonRerankResult> {
    const unique = Array.from(new Set(ids.filter((id) => typeof id === "string" && id)));
    const fallback = (status: SermonRerankStatus): SermonRerankResult => ({
      order: unique,
      reranked: false,
      status,
    });
    const question = (query || "").trim();
    if (!this.isEnabled()) return fallback("disabled");

    const candidates = unique.slice(0, this.candidateLimit);
    const tail = unique.slice(candidates.length);
    if (!question || candidates.length < MIN_CANDIDATES) return fallback("skipped");
    if (Date.now() < this.circuitOpenUntil) return fallback(this.circuitReason);
    if (this.activeRequests >= MAX_CONCURRENT) return fallback("skipped");

    const cacheKey = this.cacheKey(question, candidates);
    const cached = await this.readCache(cacheKey);
    if (cached) {
      const merged = mergeRerankedOrder(candidates, cached, tail);
      if (merged.validCount > 0) return { order: merged.order, reranked: true, status: "cached" };
    }

    const started = Date.now();
    let status: SermonRerankStatus = "error";
    let usage: Record<string, number> = {};
    let topChanged = false;
    this.activeRequests++;
    try {
      const passages = await this.fetchPassages(candidates);
      if (passages.length < MIN_CANDIDATES) {
        status = "skipped";
        return fallback("skipped");
      }
      const result = await this.requestOrder(question, passages.map((p) => p.text));
      usage = result.usage;
      // Map labels back onto the passages actually sent (missing chunks were dropped).
      const sentIds = passages.map((p) => p.id);
      const labels = result.labels.map((label) => {
        const idx = Number(label.trim().toUpperCase().replace(/^C/, "")) - 1;
        const id = sentIds[idx];
        return id ? `C${candidates.indexOf(id) + 1}` : "";
      });
      const merged = mergeRerankedOrder(candidates, labels, tail);
      if (merged.validCount === 0) {
        status = "error";
        return fallback("error");
      }
      status = "ok";
      topChanged = merged.order[0] !== unique[0];
      await this.writeCache(cacheKey, merged.order.slice(0, candidates.length).map(
        (id) => `C${candidates.indexOf(id) + 1}`,
      ));
      return { order: merged.order, reranked: true, status: "ok" };
    } catch (err) {
      if (err instanceof RerankFailure) {
        status = err.status;
        this.openCircuit(err.status === "rate_limited" ? "rate_limited" : "error",
          err.status === "rate_limited" ? RATE_LIMIT_COOLDOWN_MS : ERROR_COOLDOWN_MS,
          err.message);
      } else {
        status = "error";
        this.openCircuit("error", ERROR_COOLDOWN_MS, (err as Error)?.message || "unknown");
      }
      return fallback(status);
    } finally {
      this.activeRequests--;
      this.recordAnalytics(started, status, candidates.length, topChanged, usage);
    }
  }

  private cacheKey(question: string, candidates: string[]): string {
    const normalized = question.toLowerCase().replace(/\s+/g, " ");
    const digest = createHash("sha256")
      .update(`${normalized}|${candidates.join(",")}`)
      .digest("hex");
    return `${this.cache?.getPrefix?.() ?? "ct"}:sermon-rerank:${SERMON_RERANK_PROMPT_VERSION}:${this.model}:${digest}`;
  }

  private async readCache(key: string): Promise<string[] | null> {
    if (!this.cache) return null;
    try {
      const raw = await this.cache.getString(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  private async writeCache(key: string, labels: string[]): Promise<void> {
    if (!this.cache) return;
    try {
      await this.cache.setString(key, JSON.stringify(labels), this.cacheTtlSec);
    } catch {
      // Cache failures never affect search.
    }
  }

  /** Reads chunk text from the vector index so clients never supply prompt text. */
  private async fetchPassages(ids: string[]): Promise<Array<{ id: string; text: string }>> {
    const res = await this.timedFetch(
      `${this.vectorUrl}/fetch/${encodeURIComponent(this.namespace)}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.vectorToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ids, includeData: true, includeMetadata: true }),
      },
      Math.min(this.timeoutMs, 1500),
    );
    if (!res.ok) throw new RerankFailure("error", `Chunk fetch HTTP ${res.status}`);
    const payload = (await res.json()) as {
      result?: Array<{ id?: string; data?: string; metadata?: Record<string, unknown> } | null>;
    };
    const rows = Array.isArray(payload.result) ? payload.result : [];
    const out: Array<{ id: string; text: string }> = [];
    for (const row of rows) {
      if (!row?.id) continue;
      const meta = row.metadata || {};
      const text =
        (typeof row.data === "string" && row.data.trim()) ||
        [meta.videoTitle, meta.speakerName, meta.displayText]
          .filter((v) => typeof v === "string" && v.trim())
          .join("\n");
      if (text) out.push({ id: String(row.id), text: String(text).slice(0, MAX_CHUNK_CHARS) });
    }
    // Preserve the caller's vector order.
    const rank = new Map(ids.map((id, i) => [id, i]));
    return out.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
  }

  private async requestOrder(
    question: string,
    texts: string[],
  ): Promise<{ labels: string[]; usage: Record<string, number> }> {
    const key = this.config.get<string>("geminiApiKey")!.trim();
    const model = this.model;
    const res = await this.timedFetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SERMON_RERANK_PROMPT }] },
          contents: [
            {
              role: "user",
              parts: [{
                text: buildRerankUserText(
                  question.slice(0, 1000),
                  texts.map((text, i) => ({ label: `C${i + 1}`, text })),
                ),
              }],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 400,
            responseMimeType: "application/json",
            responseSchema: SERMON_RERANK_RESPONSE_SCHEMA,
            ...(model.includes("2.5") ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
          },
        }),
      },
      this.timeoutMs,
    );
    if (res.status === 429) throw new RerankFailure("rate_limited", "Gemini rate limit (429)");
    if (!res.ok) throw new RerankFailure("error", `Gemini HTTP ${res.status}`);
    const payload = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: Record<string, unknown>;
    };
    const labels = parseRerankLabels(payload.candidates?.[0]?.content?.parts?.[0]?.text);
    const usage: Record<string, number> = {};
    for (const field of ["promptTokenCount", "candidatesTokenCount", "totalTokenCount"]) {
      const value = payload.usageMetadata?.[field];
      if (typeof value === "number") usage[field] = value;
    }
    // Malformed output is not a provider outage: fall back without opening the breaker.
    return { labels: labels ?? [], usage };
  }

  private async timedFetch(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } catch (err) {
      if (controller.signal.aborted) throw new RerankFailure("timeout", "Rerank timed out");
      throw new RerankFailure("error", (err as Error)?.message || "network error");
    } finally {
      clearTimeout(timer);
    }
  }

  private openCircuit(reason: "rate_limited" | "error", cooldownMs: number, message: string) {
    this.circuitReason = reason;
    this.circuitOpenUntil = Date.now() + cooldownMs;
    this.logger.warn(`Sermon rerank fallback (${reason}): ${message}`);
  }

  private recordAnalytics(
    started: number,
    status: SermonRerankStatus,
    candidateCount: number,
    topChanged: boolean,
    usage: Record<string, number>,
  ) {
    try {
      this.analytics?.recordServerEvent({
        eventType: "llm_call",
        featureKey: "sermon_rag",
        actionName: "sermon_rerank",
        durationMs: Date.now() - started,
        metadata: {
          provider: "gemini",
          model: this.model,
          operation: "rerank",
          status,
          candidateCount,
          topChanged,
          ...(usage.promptTokenCount != null ? { promptTokens: usage.promptTokenCount } : {}),
          ...(usage.candidatesTokenCount != null ? { completionTokens: usage.candidatesTokenCount } : {}),
          ...(usage.totalTokenCount != null ? { totalTokens: usage.totalTokenCount } : {}),
        },
      });
    } catch {
      // Telemetry never affects search.
    }
  }
}
