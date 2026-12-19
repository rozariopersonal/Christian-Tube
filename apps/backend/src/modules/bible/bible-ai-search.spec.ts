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

afterEach(() => { global.fetch = originalFetch; });

describe('enhanced Bible search', () => {
  it('merges verified references with vector results', async () => {
    const ai = {
      isEnabled: () => true,
      cacheVersion: 'test',
      findReferences: jest.fn(async () => [{ book: 33, chapter: 6, verse: 8 }]),
    } as unknown as BibleReferenceAiService;
    global.fetch = jest.fn(async (url: string) => {
      if (url.endsWith('/fetch')) return response([micah]);
      if (url.endsWith('/windows')) return response([]);
      return response([{ id: '21:12:13', score: 0.85,
        metadata: { b: 21, n: 'Ecclesiastes', c: 12, v: 13, text: 'Fear God' } }]);
    }) as any;
    const result = await new BibleService(config, undefined, undefined, ai).search('what does expect from man');
    expect(result.results.map((r) => r.reference)).toEqual(['Micah 6:8', 'Ecclesiastes 12:13']);
    expect(result.results[0].text).toBe(micah.metadata.text);
    expect(ai.findReferences).toHaveBeenCalledTimes(1);
  });

  it('keeps vector results when AI fails', async () => {
    const ai = { isEnabled: () => true, cacheVersion: 'test', findReferences: async () => null } as unknown as BibleReferenceAiService;
    global.fetch = jest.fn(async (url: string) =>
      response(url.endsWith('/windows') ? [] : [{ ...micah, score: 0.9 }])) as any;
    const result = await new BibleService(config, undefined, undefined, ai).search('what is required');
    expect(result.results[0].reference).toBe('Micah 6:8');
    expect(result.results[0].score).toBe(0.9);
  });

  it('keeps resolved references when vector queries fail', async () => {
    const ai = { isEnabled: () => true, cacheVersion: 'test',
      findReferences: async () => [{ book: 33, chapter: 6, verse: 8 }] } as unknown as BibleReferenceAiService;
    global.fetch = jest.fn(async (url: string) => {
      if (url.endsWith('/fetch')) return response([micah]);
      throw new Error('offline');
    }) as any;
    const result = await new BibleService(config, undefined, undefined, ai).search('what is required');
    expect(result.results[0].reference).toBe('Micah 6:8');
  });

  it('rejects missing verses in a range and mismatched metadata', async () => {
    const ai = { isEnabled: () => true, cacheVersion: 'test',
      findReferences: async () => [{ book: 33, chapter: 6, verse: 8, endVerse: 9 }] } as unknown as BibleReferenceAiService;
    global.fetch = jest.fn(async (url: string) =>
      response(url.endsWith('/fetch') ? [micah] : [])) as any;
    const result = await new BibleService(config, undefined, undefined, ai).search('what is required');
    expect(result.results).toEqual([]);
  });

  it('bypasses AI for a direct reference', async () => {
    const findReferences = jest.fn();
    const ai = { isEnabled: () => true, cacheVersion: 'test', findReferences } as unknown as BibleReferenceAiService;
    global.fetch = jest.fn(async (url: string) =>
      response(url.endsWith('/fetch') ? [micah] : [])) as any;
    const result = await new BibleService(config, undefined, undefined, ai).search('Micah 6:8');
    expect(result.results[0].reference).toBe('Micah 6:8');
    expect(findReferences).not.toHaveBeenCalled();
  });
});
