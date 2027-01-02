import { ConfigService } from "@nestjs/config";
import { SermonRerankService } from "./sermon-rerank.service";
import { mergeRerankedOrder, parseRerankLabels } from "./sermon-rerank.order";

const ids = ["v1:000001", "v2:000004", "v3:000002", "v4:000007"];

function settings(overrides: Record<string, unknown> = {}) {
  const values: Record<string, unknown> = {
    geminiApiKey: "gemini-test-key",
    "sermonRerank.enabled": true,
    "sermonRerank.model": "gemini-2.5-flash",
    "sermonRerank.timeoutMs": 50,
    "sermonRerank.candidates": 20,
    "sermonVector.restUrl": "https://vector.example",
    "sermonVector.restToken": "vector-token",
    "sermonVector.namespace": "video-chunks",
    ...overrides,
  };
  return { get: jest.fn((key: string) => values[key]) } as unknown as ConfigService;
}

function json(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

const fetchRows = json({
  result: ids.map((id) => ({ id, data: `Sermon text for ${id}`, metadata: {} })),
});

function geminiOrder(order: unknown) {
  return json({
    candidates: [{ content: { parts: [{ text: JSON.stringify({ order }) }] } }],
    usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10, totalTokenCount: 110 },
  });
}

describe("SermonRerankService", () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
    (global as any).fetch = fetchMock;
  });

  afterEach(() => jest.restoreAllMocks());

  it("reorders candidates with Gemini", async () => {
    fetchMock.mockResolvedValueOnce(fetchRows).mockResolvedValueOnce(geminiOrder(["C3", "C1", "C4", "C2"]));
    const result = await new SermonRerankService(settings()).rerank("how to pray", ids);
    expect(result).toEqual({ order: [ids[2], ids[0], ids[3], ids[1]], reranked: true, status: "ok" });
    const body = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(body.contents[0].parts[0].text).toContain("Sermon text for v1:000001");
    expect(fetchMock.mock.calls[0][0]).toBe("https://vector.example/fetch/video-chunks");
  });

  it("returns vector order when disabled or without a key", async () => {
    for (const cfg of [settings({ "sermonRerank.enabled": false }), settings({ geminiApiKey: "" })]) {
      const result = await new SermonRerankService(cfg).rerank("q", ids);
      expect(result).toEqual({ order: ids, reranked: false, status: "disabled" });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("skips fewer than three candidates", async () => {
    const result = await new SermonRerankService(settings()).rerank("q", ids.slice(0, 2));
    expect(result.status).toBe("skipped");
    expect(result.order).toEqual(ids.slice(0, 2));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back on 429 and opens the breaker for later calls", async () => {
    fetchMock.mockResolvedValueOnce(fetchRows).mockResolvedValueOnce(json({}, 429));
    const service = new SermonRerankService(settings());
    expect(await service.rerank("q", ids)).toEqual({ order: ids, reranked: false, status: "rate_limited" });
    expect(await service.rerank("q2", ids)).toEqual({ order: ids, reranked: false, status: "rate_limited" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("falls back on provider errors", async () => {
    fetchMock.mockResolvedValueOnce(fetchRows).mockResolvedValueOnce(json({}, 503));
    const result = await new SermonRerankService(settings()).rerank("q", ids);
    expect(result).toEqual({ order: ids, reranked: false, status: "error" });
  });

  it("falls back on timeout", async () => {
    fetchMock.mockResolvedValueOnce(fetchRows).mockImplementationOnce(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    const result = await new SermonRerankService(settings()).rerank("q", ids);
    expect(result).toEqual({ order: ids, reranked: false, status: "timeout" });
  });

  it("falls back on malformed output without opening the breaker", async () => {
    fetchMock
      .mockResolvedValueOnce(fetchRows)
      .mockResolvedValueOnce(json({ candidates: [{ content: { parts: [{ text: "not json" }] } }] }))
      .mockResolvedValueOnce(fetchRows)
      .mockResolvedValueOnce(geminiOrder(["C2"]));
    const service = new SermonRerankService(settings());
    expect(await service.rerank("q", ids)).toEqual({ order: ids, reranked: false, status: "error" });
    const second = await service.rerank("q2", ids);
    expect(second.status).toBe("ok");
    expect(second.order).toEqual([ids[1], ids[0], ids[2], ids[3]]);
  });

  it("keeps candidates beyond the limit after the reranked head", async () => {
    const many = Array.from({ length: 6 }, (_, i) => `v${i}:000000`);
    fetchMock
      .mockResolvedValueOnce(json({ result: many.slice(0, 3).map((id) => ({ id, data: id })) }))
      .mockResolvedValueOnce(geminiOrder(["C3", "C2", "C1"]));
    const result = await new SermonRerankService(settings({ "sermonRerank.candidates": 3 })).rerank("q", many);
    expect(result.order).toEqual([many[2], many[1], many[0], many[3], many[4], many[5]]);
  });

  it("serves cached orders without calling Gemini", async () => {
    const store = new Map<string, string>();
    const cache = {
      getPrefix: () => "test",
      getString: jest.fn(async (k: string) => store.get(k) ?? null),
      setString: jest.fn(async (k: string, v: string) => void store.set(k, v)),
    } as any;
    fetchMock.mockResolvedValueOnce(fetchRows).mockResolvedValueOnce(geminiOrder(["C4", "C3", "C2", "C1"]));
    const service = new SermonRerankService(settings(), undefined, cache);
    await service.rerank("Grace", ids);
    const again = await service.rerank("  grace ", ids);
    expect(again).toEqual({ order: [...ids].reverse(), reranked: true, status: "cached" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("rerank order helpers", () => {
  it("ignores unknown and duplicate labels and appends missing ids", () => {
    expect(mergeRerankedOrder(["a", "b", "c"], ["C2", "C9", "C2", "x"], ["d"])).toEqual({
      order: ["b", "a", "c", "d"],
      validCount: 1,
    });
  });

  it("parses only well-formed JSON orders", () => {
    expect(parseRerankLabels('{"order":["C1",2,"C2"]}')).toEqual(["C1", "C2"]);
    expect(parseRerankLabels("nope")).toBeNull();
    expect(parseRerankLabels(undefined)).toBeNull();
  });
});
