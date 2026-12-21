import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { ScriptureRefParserService } from './scripture-ref-parser.service';

const MOCK_BOOK_NAMES: Record<string, Record<string, string>> = {
  taobvsi: {
    '19': 'சங்கீதம்',
    '43': 'யோவான்',
    '46': '1 கொரிந்தியர்',
  },
  hin_irv: {
    '43': 'यूहन्ना',
    '45': 'रोमियों',
  },
  luther1545: {
    '43': 'Johannes',
  },
};

describe('ScriptureRefParserService', () => {
  let service: ScriptureRefParserService;
  let getJsonSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    getJsonSpy = vi.fn().mockResolvedValue(MOCK_BOOK_NAMES);
    TestBed.configureTestingModule({
      providers: [
        ScriptureRefParserService,
        {
          provide: ReleaseDataService,
          useValue: { getJson: getJsonSpy },
        },
      ],
    });
    service = TestBed.inject(ScriptureRefParserService);
  });

  it('parses English inline scripture references and ranges', () => {
    const tokens = service.parse('Read John 3:16 and 1 Cor. 13:4-7 today.');
    const refs = tokens.filter((t) => t.ref !== null).map((t) => t.ref!);
    expect(refs).toHaveLength(2);
    expect(refs[0]).toMatchObject({
      bookNumber: 43,
      bookName: 'John',
      chapter: 3,
      startVerse: 16,
    });
    expect(refs[1]).toMatchObject({
      bookNumber: 46,
      bookName: '1 Corinthians',
      chapter: 13,
      startVerse: 4,
      endVerse: 7,
    });
  });

  it('parses tagged [ref:...] scripture spans', () => {
    const tokens = service.parse('See [ref:45.8.28|Romans 8:28] for hope.');
    const refs = tokens.filter((t) => t.ref !== null).map((t) => t.ref!);
    expect(refs).toHaveLength(1);
    expect(refs[0]).toMatchObject({
      bookNumber: 45,
      bookName: 'Romans',
      chapter: 8,
      startVerse: 28,
      rawMatch: 'Romans 8:28',
    });
  });

  it('fetches and caches book_names.json via ReleaseDataService', async () => {
    expect(service.localizedVersion()).toBe(0);
    await service.ensureLocalizedNamesLoaded();
    await service.ensureLocalizedNamesLoaded();

    expect(getJsonSpy).toHaveBeenCalledTimes(1);
    expect(getJsonSpy).toHaveBeenCalledWith('book_names.json');
    expect(service.localizedVersion()).toBeGreaterThan(0);
  });

  it('matches Unicode localized book names alongside English after loading', async () => {
    await service.ensureLocalizedNamesLoaded();

    const tokens = service.parse(
      'படிக்கவும் யோவான் 3:16, 1 கொரிந்தியர் 13:4-7 and Romans 8:28.',
    );
    const refs = tokens.filter((t) => t.ref !== null).map((t) => t.ref!);
    expect(refs).toHaveLength(3);
    expect(refs[0]).toMatchObject({
      bookNumber: 43,
      chapter: 3,
      startVerse: 16,
    });
    expect(refs[1]).toMatchObject({
      bookNumber: 46,
      chapter: 13,
      startVerse: 4,
      endVerse: 7,
    });
    expect(refs[2]).toMatchObject({
      bookNumber: 45,
      bookName: 'Romans',
      chapter: 8,
      startVerse: 28,
    });
  });

  it('handles Devanagari and German localized book names', async () => {
    await service.ensureLocalizedNamesLoaded();

    const hiTokens = service.parse('देखिए यूहन्ना 3:16 और रोमियों 8:28');
    const hiRefs = hiTokens.filter((t) => t.ref !== null).map((t) => t.ref!);
    expect(hiRefs.map((r) => r.bookNumber)).toEqual([43, 45]);

    const deRef = service.parseSearchQuery('Johannes 3:16');
    expect(deRef).toMatchObject({
      bookNumber: 43,
      chapter: 3,
      startVerse: 16,
    });
  });

  it('fails gracefully when book_names.json cannot be loaded', async () => {
    getJsonSpy.mockRejectedValueOnce(new Error('network error'));
    await expect(service.ensureLocalizedNamesLoaded()).resolves.toBeUndefined();

    const tokens = service.parse('John 3:16');
    expect(tokens.some((t) => t.ref?.bookNumber === 43)).toBe(true);
  });

  it('supports typo-tolerant English search queries and chapter-only refs', () => {
    expect(service.parseSearchQuery('Psalm 23')).toMatchObject({
      bookNumber: 19,
      chapter: 23,
      startVerse: 1,
    });
    expect(service.parseSearchQuery('mathew 6:33')).toMatchObject({
      bookNumber: 40,
      chapter: 6,
      startVerse: 33,
    });
  });
});
