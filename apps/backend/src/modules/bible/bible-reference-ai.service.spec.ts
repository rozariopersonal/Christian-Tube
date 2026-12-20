import { BibleReferenceAiService } from './bible-reference-ai.service';

const originalFetch = global.fetch;
const config = (values: Record<string, unknown>) => ({ get: (key: string) => values[key] }) as any;
const enabled = {
  'bibleAiSearch.enabled': true,
  'bibleAiSearch.model': 'gemini-2.5-flash-lite',
  geminiApiKey: 'test-key',
};

afterEach(() => { global.fetch = originalFetch; });

describe('BibleReferenceAiService', () => {
  it('skips calls when disabled or unconfigured', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as any;
    const service = new BibleReferenceAiService(config({}));
    expect(service.isEnabled()).toBe(false);
    await expect(service.findReferences('hope')).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('requests JSON and parses numeric references without exposing the key in the URL', async () => {
    const fetchMock = jest.fn(async () => ({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '[[33,6,8],[5,10,12,13]]' }] } }],
      }),
    }));
    global.fetch = fetchMock as any;
    const service = new BibleReferenceAiService(config(enabled));
    await expect(service.findReferences('what does expect from man')).resolves.toEqual([
      { book: 33, chapter: 6, verse: 8 },
      { book: 5, chapter: 10, verse: 12, endVerse: 13 },
    ]);
    const [url, options] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain('test-key');
    expect(options.headers).toEqual(expect.objectContaining({ 'x-goog-api-key': 'test-key' }));
    const body = JSON.parse(options.body as string);
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.contents[0].parts[0].text).toBe('what does expect from man');
  });

  it.each([
    [{ ok: false, status: 429 }],
    [{ ok: true, json: async () => ({ candidates: [] }) }],
    [{ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'bad' }] } }] }) }],
    [{ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{}' }] } }] }) }],
  ])('returns null on provider or response failure', async (response) => {
    global.fetch = jest.fn(async () => response) as any;
    await expect(new BibleReferenceAiService(config(enabled)).findReferences('hope')).resolves.toBeNull();
  });

  it('rechecks an empty answer once using narrative context', async () => {
    const reply = (text: string) => ({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text }] } }],
        usageMetadata: { totalTokenCount: 10 },
      }),
    });
    const fetchMock = jest.fn()
      .mockResolvedValueOnce(reply('[]'))
      .mockResolvedValueOnce(reply('[[42,19,8,9]]'));
    global.fetch = fetchMock as any;
    await expect(new BibleReferenceAiService(config(enabled)).findReferences('zacheus repentance'))
      .resolves.toEqual([{ book: 42, chapter: 19, verse: 8, endVerse: 9 }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const second = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(second.systemInstruction.parts[0].text).toContain('Reconsider the query once');
    expect(second.contents[0].parts[0].text).toBe('zacheus repentance');
    expect(second.contents[0].parts[1].text).toContain('Zacchaeus');
  });

  it('keeps an abstention after one recheck and rejects malformed references', async () => {
    const reply = (text: string) => ({
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }),
    });
    const fetchMock = jest.fn()
      .mockResolvedValueOnce(reply('[]'))
      .mockResolvedValueOnce(reply('[]'))
      .mockResolvedValueOnce(reply('[[99,19,8]]'));
    global.fetch = fetchMock as any;
    const service = new BibleReferenceAiService(config(enabled));
    await expect(service.findReferences('unrelated question')).resolves.toEqual([]);
    await expect(service.findReferences('invalid reference')).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('handles network errors and oversized queries', async () => {
    global.fetch = jest.fn(async () => { throw new Error('offline'); }) as any;
    const service = new BibleReferenceAiService(config(enabled));
    await expect(service.findReferences('hope')).resolves.toBeNull();
    await expect(service.findReferences('x'.repeat(501))).resolves.toBeNull();
  });
});
