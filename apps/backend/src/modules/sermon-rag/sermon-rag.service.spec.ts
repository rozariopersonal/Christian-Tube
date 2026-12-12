import axios from "axios";
import { ConfigService } from "@nestjs/config";
import { ServiceUnavailableException } from "@nestjs/common";
import { SermonRagService } from "./sermon-rag.service";

describe("SermonRagService", () => {
  const settings: Record<string, unknown> = {
    geminiApiKey: "gemini-test-key",
    geminiModel: "gemini-test-model",
    geminiKeyVersion: "test-version",
    "sermonVector.restUrl": "https://sermon-vector.example",
    "sermonVector.restToken": "upstash-test-token",
    "sermonVector.readOnlyToken": "upstash-read-only-test-token",
    "sermonVector.namespace": "video-chunks",
    "sermonVector.timeoutMs": 6000,
  };

  let service: SermonRagService;
  const config = {
    get: jest.fn((key: string) => settings[key]),
  } as unknown as ConfigService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new SermonRagService(config);
  });

  afterEach(() => jest.restoreAllMocks());

  it("returns the direct-client config including a read-only vector token", () => {
    expect(service.getClientConfig()).toEqual({
      geminiApiKey: "gemini-test-key",
      model: "gemini-test-model",
      keyVersion: "test-version",
      upstashVector: {
        restUrl: "https://sermon-vector.example",
        readOnlyToken: "upstash-read-only-test-token",
        namespace: "video-chunks",
      },
    });
  });

  it("allows moment search configuration when Gemini is not configured", () => {
    const get = jest.fn((key: string) =>
      key === "geminiApiKey" ? "" : settings[key],
    );
    const missingKeyService = new SermonRagService({
      get,
    } as unknown as ConfigService);
    expect(missingKeyService.getClientConfig()).toEqual(
      expect.objectContaining({ geminiApiKey: null }),
    );
  });

  it("does not expose the write token when the read-only token is absent", () => {
    const get = jest.fn((key: string) =>
      key === "sermonVector.readOnlyToken" ? undefined : settings[key],
    );
    const missingReadOnlyTokenService = new SermonRagService({
      get,
    } as unknown as ConfigService);

    expect(() => missingReadOnlyTokenService.getClientConfig()).toThrow(
      ServiceUnavailableException,
    );
  });

  it("queries only the configured sermon namespace and returns chunk metadata", async () => {
    jest.spyOn(axios, "post").mockResolvedValue({
      data: {
        result: [
          {
            id: "chunk-1",
            score: 0.9,
            data: "embedding text",
            metadata: {
              videoId: "video-1",
              startSeconds: 42,
              displayText: "Quote",
            },
          },
        ],
      },
    });

    const results = await service.search("faith and prayer", 12);

    expect(axios.post).toHaveBeenCalledWith(
      "https://sermon-vector.example/query-data/video-chunks",
      expect.objectContaining({
        data: "faith and prayer",
        topK: 12,
        queryMode: "HYBRID",
      }),
      expect.objectContaining({ timeout: 6000 }),
    );
    expect(results).toEqual([
      expect.objectContaining({
        id: "chunk-1",
        data: "embedding text",
        metadata: expect.objectContaining({ videoId: "video-1" }),
      }),
    ]);
  });

  it("rejects requests when the sermon vector credentials are absent", async () => {
    const noVectorConfig = {
      get: jest.fn((key: string) =>
        key.startsWith("sermonVector.") ? undefined : settings[key],
      ),
    } as unknown as ConfigService;
    await expect(
      new SermonRagService(noVectorConfig).search("query", 3),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it("converts upstream failures into a service unavailable response", async () => {
    jest.spyOn(axios, "post").mockRejectedValue(new Error("upstream offline"));
    await expect(service.search("query", 3)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});

