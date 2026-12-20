import { BibleService } from './bible.service';
import { BibleReferenceAiService } from './bible-reference-ai.service';

const originalFetch = global.fetch;
const config = {
  get: (key: string) => ({
    'upstashVector.restUrl': 'https://vector.example',
    'upstashVector.restToken': 'token',
  })[key],
} as any;

function response(result: unknown[]) {
  return { ok: true, json: async () => ({ result }) };
}

const micah = {
  id: '33:6:8',
  metadata: { b: 33, n: 'Micah', c: 6, v: 8, text: 'What does the Lord require of you?' },
};

function model(answer: unknown) {
  const findReferences = jest.fn(async () => answer);
  return { findReferences, cacheVersion: 'test' } as unknown as BibleReferenceAiService;
}

afterEach(() => { global.fetch = originalFetch; });

describe('precision Bible search', () => {
  it('returns only confident vector matches without calling the model', async () => {
    const ai = model([]);
    global.fetch = jest.fn(async (url: string) => response(url.endsWith('/windows') ? [] : [
      { ...micah, score: 0.91 },
      { id: 'other', score: 0.90, metadata: { text: 'The Lord is good' } },
    ])) as any;
    const result = await new BibleService(config, undefined, undefined, ai).search('Lord require');
    expect(result.results.map((r) => r.reference)).toEqual(['Micah 6:8']);
    expect(ai.findReferences).not.toHaveBeenCalled();
  });

  it('returns only verified model references for uncertain vector matches', async () => {
    const ai = model([{ book: 33, chapter: 6, verse: 8 }]);
    global.fetch = jest.fn(async (url: string) => {
      if (url.endsWith('/fetch')) return response([micah]);
      if (url.endsWith('/windows')) return response([]);
      return response([{ id: 'other', score: 0.89, metadata: { text: 'Fear God' } }]);
    }) as any;
    const result = await new BibleService(config, undefined, undefined, ai).search('what does expect from man');
    expect(result.results.map((r) => r.reference)).toEqual(['Micah 6:8']);
    expect(result.results[0].text).toBe(micah.metadata.text);
    expect(ai.findReferences).toHaveBeenCalledTimes(1);
  });

  it('uses only highly scored, overlapping vectors when the model is unavailable', async () => {
    const ai = model(null);
    global.fetch = jest.fn(async (url: string) => response(url.endsWith('/windows') ? [] : [
      { ...micah, score: 0.89 },
      { id: 'other', score: 0.94, metadata: { text: 'Judas died' } },
      { id: 'low', score: 0.85, metadata: { text: 'Lord require justice' } },
    ])) as any;
    const result = await new BibleService(config, undefined, undefined, ai).search('Lord require justice');
    expect(result.results.map((r) => r.reference)).toEqual(['Micah 6:8']);
    expect(ai.findReferences).toHaveBeenCalledTimes(1);
  });

  it('returns no results when the model abstains or fallback has no good hits', async () => {
    global.fetch = jest.fn(async (url: string) => response(url.endsWith('/windows') ? [] : [
      { ...micah, score: 0.89 },
    ])) as any;
    const result = await new BibleService(config, undefined, undefined, model([])).search('Lord require justice');
    expect(result.results).toEqual([]);
    const fallback = await new BibleService(config, undefined, undefined, model(null)).search('judas dying');
    expect(fallback.results).toEqual([]);
  });

  it('uses the model when vector search fails', async () => {
    const ai = model([{ book: 33, chapter: 6, verse: 8 }]);
    global.fetch = jest.fn(async (url: string) => {
      if (url.endsWith('/fetch')) return response([micah]);
      throw new Error('offline');
    }) as any;
    const result = await new BibleService(config, undefined, undefined, ai).search('what is required');
    expect(result.results[0].reference).toBe('Micah 6:8');
  });

  it('rejects missing verses in a range and mismatched metadata', async () => {
    const ai = model([{ book: 33, chapter: 6, verse: 8, endVerse: 9 }]);
    global.fetch = jest.fn(async (url: string) => response(url.endsWith('/fetch') ? [micah] : [])) as any;
    const result = await new BibleService(config, undefined, undefined, ai).search('what is required');
    expect(result.results).toEqual([]);
  });

  it('bypasses AI for a direct reference', async () => {
    const ai = model([]);
    global.fetch = jest.fn(async (url: string) =>
      response(url.endsWith('/fetch') ? [micah] : [])) as any;
    const result = await new BibleService(config, undefined, undefined, ai).search('Micah 6:8');
    expect(result.results[0].reference).toBe('Micah 6:8');
    expect(ai.findReferences).not.toHaveBeenCalled();
  });

  it('returns only the requested citation without searching the vector index', async () => {
    const fetchMock = jest.fn(async (_url: string) => response([micah]));
    global.fetch = fetchMock as any;
    const result = await new BibleService(config, undefined, undefined, model([])).search('Micah 6:8');
    expect(result.results.map((r) => r.reference)).toEqual(['Micah 6:8']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://vector.example/fetch');
  });

  it('resolves a requested range and rejects invalid ranges', async () => {
    global.fetch = jest.fn(async () => response([micah, {
      id: '33:6:9', metadata: { b: 33, n: 'Micah', c: 6, v: 9, text: 'The Lord speaks.' },
    }])) as any;
    const service = new BibleService(config, undefined, undefined, model([]));
    const range = await service.search('Micah 6:8-9');
    expect(range.results.map((r) => r.reference)).toEqual(['Micah 6:8-9']);
    expect((await service.search('Micah 6:9-8')).results).toEqual([]);
  });

  it('handles model exceptions and does not append vector results', async () => {
    const ai = model(null);
    (ai.findReferences as jest.Mock).mockRejectedValue(new Error('rate limited'));
    global.fetch = jest.fn(async () => response([])) as any;
    const result = await new BibleService(config, undefined, undefined, ai).search('judas dying');
    expect(result.results).toEqual([]);
  });

  it('uses the filtered fallback when verse resolution is unavailable', async () => {
    const ai = model([{ book: 33, chapter: 6, verse: 8 }]);
    global.fetch = jest.fn(async (url: string) => {
      if (url.endsWith('/fetch')) throw new Error('offline');
      return response(url.endsWith('/windows') ? [] : [{ ...micah, score: 0.89 }]);
    }) as any;
    const result = await new BibleService(config, undefined, undefined, ai).search('Lord require justice');
    expect(result.results.map((r) => r.reference)).toEqual(['Micah 6:8']);
  });
});
