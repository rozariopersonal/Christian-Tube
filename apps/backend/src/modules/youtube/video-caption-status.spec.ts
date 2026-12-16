import { VideoCaptionStatusLookup, youtubeCaptionAvailability } from './video-caption-status';

const A = 'aaaaaaaaaaa';
const B = 'bbbbbbbbbbb';
const C = 'ccccccccccc';
const UNKNOWN = 'xxxxxxxxxxx';

describe('VideoCaptionStatusLookup', () => {
  it('parses explicit caption metadata without treating omissions as false', () => {
    expect(youtubeCaptionAvailability({ contentDetails: { caption: 'true' } })).toBe(true);
    expect(youtubeCaptionAvailability({ contentDetails: { caption: 'false' } })).toBe(false);
    expect(youtubeCaptionAvailability({})).toBeUndefined();
  });

  it('deduplicates, only queries known videos, preserves unknown and persists improvements', async () => {
    const catalog = jest.fn(async () => [
      { id: A, hasCaptions: true }, { id: B, hasCaptions: false },
      { id: C, hasCaptions: null },
    ]);
    const fetch = jest.fn(async () => new Map([[B, { contentDetails: { caption: 'true' } }]]));
    const persist = jest.fn(async () => {});
    const service = new VideoCaptionStatusLookup(catalog, fetch, persist);
    const first = service.lookup([A, B, C, UNKNOWN, B]);
    const overlapping = service.lookup([B, C]);
    await expect(first).resolves.toEqual({ captionsById: { [A]: true, [B]: true, [C]: null, [UNKNOWN]: null } });
    await expect(overlapping).resolves.toEqual({ captionsById: { [B]: true, [C]: null } });
    expect(catalog).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith([B, C]);
    expect(persist).toHaveBeenCalledWith(B, true);
    await expect(service.lookup([B])).resolves.toEqual({ captionsById: { [B]: true } });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('caches explicit false briefly, then rechecks after the cooldown', async () => {
    let now = 0;
    const catalog = jest.fn(async () => [{ id: A, hasCaptions: null }]);
    const result = (flag: boolean) => new Map([[A, { contentDetails: { caption: flag } }]]);
    const fetch = jest.fn(async () => result(false)).mockResolvedValueOnce(result(false)).mockResolvedValueOnce(result(true));
    const persist = jest.fn(async () => {});
    const service = new VideoCaptionStatusLookup(catalog, fetch, persist, () => now);
    await expect(service.lookup([A])).resolves.toEqual({ captionsById: { [A]: false } });
    now = 9 * 60_000;
    await expect(service.lookup([A])).resolves.toEqual({ captionsById: { [A]: false } });
    now = 10 * 60_000;
    await expect(service.lookup([A])).resolves.toEqual({ captionsById: { [A]: true } });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('rejects malformed or oversized batches without consulting the catalog', async () => {
    const catalog = jest.fn(async () => []);
    const service = new VideoCaptionStatusLookup(catalog, async () => new Map(), async () => {});
    for (const input of [undefined, [], ['bad/id'], Array(51).fill(A)]) {
      await expect(service.lookup(input)).rejects.toThrow('videoIds');
    }
    expect(catalog).not.toHaveBeenCalled();
  });

  it('returns null on provider failure and limits requests within the budget', async () => {
    const fetch = jest.fn(async () => { throw new Error('unavailable'); });
    const service = new VideoCaptionStatusLookup(
      async (ids) => ids.map((id) => ({ id, hasCaptions: false })),
      fetch,
      async () => {},
      () => 0,
    );
    for (let i = 0; i < 11; i++) {
      const id = `abcdefghij${i.toString(16)}`;
      await expect(service.lookup([id])).resolves.toEqual({ captionsById: { [id]: null } });
    }
    expect(fetch).toHaveBeenCalledTimes(10);
  });
});
