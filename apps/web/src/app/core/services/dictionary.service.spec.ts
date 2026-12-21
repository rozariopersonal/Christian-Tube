import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DictionaryService } from './dictionary.service';

describe('DictionaryService', () => {
  let service: DictionaryService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        DictionaryService,
      ],
    });
    service = TestBed.inject(DictionaryService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('static helpers', () => {
    it('detects language codes from Unicode script ranges', () => {
      expect(DictionaryService.detectLanguageCode('அன்பு')).toBe('ta');
      expect(DictionaryService.detectLanguageCode('സ്നേഹം')).toBe('ml');
      expect(DictionaryService.detectLanguageCode('ప్రేమ')).toBe('te');
      expect(DictionaryService.detectLanguageCode('ಪ್ರೀತಿ')).toBe('kn');
      expect(DictionaryService.detectLanguageCode('प्रेम')).toBe('hi');
      expect(DictionaryService.detectLanguageCode('ἀγάπη')).toBe('el');
      expect(DictionaryService.detectLanguageCode('שלום')).toBe('he');
      expect(DictionaryService.detectLanguageCode('سلام')).toBe('ar');
      expect(DictionaryService.detectLanguageCode('мир')).toBe('ru');
      expect(DictionaryService.detectLanguageCode('grace')).toBeNull();
    });

    it('cleans punctuation while preserving multilingual scripts', () => {
      expect(DictionaryService.cleanWord('  "grace!"  ')).toBe('grace');
      expect(DictionaryService.cleanWord('__அன்பு,__')).toBe('அன்பு');
      expect(DictionaryService.cleanWord('(प्रेम?)')).toBe('प्रेम');
      expect(DictionaryService.cleanWord('...')).toBe('');
    });

    it('generates Tamil morphological stem candidates', () => {
      const sandhi = DictionaryService.stemTamil('அன்புக்');
      expect(sandhi).toContain('அன்பு');

      const participle = DictionaryService.stemTamil('விசுவாசிக்கிறவர்கள்');
      expect(participle).toContain('விசுவாசி');
      expect(participle).toContain('விசுவாசம்');

      const optative = DictionaryService.stemTamil('உண்டாகக்கடவது');
      expect(optative).toContain('உண்டாக');
      expect(optative).toContain('உண்டு');
    });

    it('resolves Tamil POS tags and Strongs numbers', () => {
      expect(DictionaryService.resolvePosTa('noun')).toBe('பெயர்ச்சொல்');
      expect(DictionaryService.resolvePosTa('verb')).toBe('வினைச்சொல்');
      expect(DictionaryService.resolvePosTa('noun', 'பெயர்')).toBe('பெயர்');
      expect(DictionaryService.resolvePosTa('unknown')).toBe('சொல்');
      expect(DictionaryService.formatStrongs('g26')).toBe('G26');
      expect(DictionaryService.formatStrongs('  ')).toBeNull();
    });

    it('strips HTML and formats MediaWiki extracts', () => {
      expect(DictionaryService.stripHtml('<b>Grace</b> <i>unmerited</i>')).toBe(
        'Grace unmerited',
      );
      const extract = DictionaryService.formatWikiExtract(
        '== Tamil ==\n{{template}}\n----\nஅன்பு என்பது பாசம்.\nகருணை.',
      );
      expect(extract).toBe('அன்பு என்பது பாசம்.\nகருணை.');
    });
  });

  describe('lookup', () => {
    it('throws for invalid empty input', async () => {
      await expect(service.lookup('!!!')).rejects.toThrow(
        'Enter a valid word to look up.',
      );
    });

    it('looks up English words via Free Dictionary API and caches results', async () => {
      const promise = service.lookup('Grace');
      const req = httpMock.expectOne(
        'https://api.dictionaryapi.dev/api/v2/entries/en/grace',
      );
      req.flush([
        {
          word: 'grace',
          phonetic: '/ɡreɪs/',
          phonetics: [
            { text: '/ɡreɪs/', audio: 'https://example.com/grace.mp3' },
          ],
          meanings: [
            {
              partOfSpeech: 'noun',
              definitions: [
                {
                  definition: 'Simple elegance or refinement of movement.',
                  example: 'She moved with grace.',
                },
              ],
            },
          ],
        },
      ]);

      const entry = await promise;
      expect(entry.word).toBe('grace');
      expect(entry.language).toBe('en');
      expect(entry.source).toBe('Free Dictionary');
      expect(entry.phonetic).toBe('/ɡreɪs/');
      expect(entry.audioUrl).toBe('https://example.com/grace.mp3');
      expect(entry.meanings[0].definitions[0].example).toBe(
        'She moved with grace.',
      );

      // Cached call triggers no HTTP request
      const cached = await service.lookup('grace', { langCode: 'en' });
      expect(cached).toEqual(entry);
    });

    it('looks up European languages via Wiktionary REST API and strips HTML', async () => {
      const promise = service.lookup('gracia', { langCode: 'es' });
      const req = httpMock.expectOne(
        'https://es.wiktionary.org/api/rest_v1/page/definition/gracia',
      );
      req.flush({
        es: [
          {
            partOfSpeech: 'Sustantivo',
            definitions: [
              {
                definition: '<span>Cualidad</span> de <b>agradable</b>.',
                examples: ['<i>Tiene mucha gracia.</i>'],
              },
            ],
          },
        ],
      });

      const entry = await promise;
      expect(entry.language).toBe('es');
      expect(entry.source).toBe('Wiktionary');
      expect(entry.meanings[0].definitions[0].definition).toBe(
        'Cualidad de agradable.',
      );
      expect(entry.meanings[0].definitions[0].example).toBe(
        'Tiene mucha gracia.',
      );
    });

    it('auto-detects Tamil and matches stemmed root form via Wiktionary Action API', async () => {
      const promise = service.lookup('விசுவாசிக்கிறவர்கள்');
      const req = httpMock.expectOne((r) =>
        r.url.startsWith('https://ta.wiktionary.org/w/api.php?'),
      );
      expect(req.request.url).toContain('origin=*');
      req.flush({
        query: {
          pages: {
            '1': {
              title: 'விசுவாசிக்கிறவர்கள்',
              missing: '',
            },
            '2': {
              title: 'விசுவாசி',
              extract: '== பெயர்ச்சொல் ==\nநம்பிக்கை கொண்டவர்.',
            },
          },
        },
      });

      const entry = await promise;
      expect(entry.language).toBe('ta');
      expect(entry.source).toBe('Wiktionary (Online)');
      expect(entry.matchedHeadword).toBe('விசுவாசி');
      expect(entry.meanings[0].definitions[0].definition).toBe(
        'நம்பிக்கை கொண்டவர்.',
      );
    });

    it('falls back to English when a non-English lookup returns no definition', async () => {
      const flushMicrotasks = async (): Promise<void> => {
        for (let i = 0; i < 6; i++) {
          await Promise.resolve();
        }
      };

      const promise = service.lookup('faith', { langCode: 'fr' });

      const frRest = httpMock.expectOne(
        'https://fr.wiktionary.org/api/rest_v1/page/definition/faith',
      );
      frRest.flush({}, { status: 404, statusText: 'Not Found' });
      await flushMicrotasks();

      const frAction = httpMock.expectOne((r) =>
        r.url.startsWith('https://fr.wiktionary.org/w/api.php?'),
      );
      frAction.flush({ query: { pages: { '-1': { missing: '' } } } });
      await flushMicrotasks();

      const enFree = httpMock.expectOne(
        'https://api.dictionaryapi.dev/api/v2/entries/en/faith',
      );
      enFree.flush([
        {
          word: 'faith',
          meanings: [
            {
              partOfSpeech: 'noun',
              definitions: [{ definition: 'Complete trust or confidence.' }],
            },
          ],
        },
      ]);

      const entry = await promise;
      expect(entry.usedFallback).toBe(true);
      expect(entry.fallbackFrom).toBe('fr');
      expect(entry.language).toBe('en');
    });

    it('throws when all providers fail for a word', async () => {
      const flushMicrotasks = async (): Promise<void> => {
        for (let i = 0; i < 6; i++) {
          await Promise.resolve();
        }
      };

      const promise = service.lookup('zzzzunknownword');

      const freeReq = httpMock.expectOne(
        'https://api.dictionaryapi.dev/api/v2/entries/en/zzzzunknownword',
      );
      freeReq.flush({}, { status: 404, statusText: 'Not Found' });
      await flushMicrotasks();

      const restReq = httpMock.expectOne(
        'https://en.wiktionary.org/api/rest_v1/page/definition/zzzzunknownword',
      );
      restReq.flush({}, { status: 404, statusText: 'Not Found' });
      await flushMicrotasks();

      const actionReq = httpMock.expectOne((r) =>
        r.url.startsWith('https://en.wiktionary.org/w/api.php?'),
      );
      actionReq.flush({ query: { pages: { '-1': { missing: '' } } } });

      await expect(promise).rejects.toThrow(
        'No definition found for "zzzzunknownword".',
      );
    });
  });
});
