import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { QueryExpanderService } from './query-expander.service';

describe('QueryExpanderService', () => {
  let service: QueryExpanderService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(QueryExpanderService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('returns raw query unchanged when no API key is configured', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const result = await service.expand('  overcoming fear  ', { apiKey: null });
    expect(result).toBe('overcoming fear');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('returns raw query unchanged when query is empty or >= 120 chars', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    expect(await service.expand('   ', { apiKey: 'test-key' })).toBe('');
    const longQuery = 'a'.repeat(120);
    expect(await service.expand(longQuery, { apiKey: 'test-key' })).toBe(longQuery);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('expands query via Gemini and caches the result', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: 'Matthew 5 6 7 Beatitudes blessed are the meek' }],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const first = await service.expand('sermon on the mount', {
      apiKey: 'gem-key',
      model: 'gemini-2.5-flash-lite',
    });
    const second = await service.expand('Sermon On The Mount', {
      apiKey: 'gem-key',
      model: 'gemini-2.5-flash-lite',
    });

    expect(first).toBe('Matthew 5 6 7 Beatitudes blessed are the meek');
    expect(second).toBe(first);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body));
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 });
  });

  it('falls back across models and returns raw query if all fail', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('rate limited', { status: 429 }))
      .mockResolvedValueOnce(new Response('server error', { status: 500 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'peace anxiety Philippians 4' }] } }],
          }),
          { status: 200 },
        ),
      );

    const expanded = await service.expand('anxiety', {
      apiKey: 'gem-key',
      model: 'gemini-2.5-flash-lite',
    });
    expect(expanded).toBe('peace anxiety Philippians 4');
    expect(fetchSpy).toHaveBeenCalledTimes(3);

    fetchSpy.mockRejectedValue(new Error('network down'));
    const fallback = await service.expand('forgiveness', {
      apiKey: 'gem-key',
      model: 'gemini-2.5-flash-lite',
    });
    expect(fallback).toBe('forgiveness');
  });
});
