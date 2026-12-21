import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';

export interface DictionaryLanguageOption {
  readonly code: string;
  readonly label: string;
  readonly nativeLabel: string;
}

export const DICTIONARY_LANGUAGES: readonly DictionaryLanguageOption[] = [
  { code: 'auto', label: 'Auto', nativeLabel: 'Auto' },
  { code: 'en', label: 'English', nativeLabel: 'EN' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்' },
  { code: 'ml', label: 'Malayalam', nativeLabel: 'മലയാളം' },
  { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు' },
  { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'es', label: 'Spanish', nativeLabel: 'ES' },
  { code: 'fr', label: 'French', nativeLabel: 'FR' },
  { code: 'de', label: 'German', nativeLabel: 'DE' },
  { code: 'pt', label: 'Portuguese', nativeLabel: 'PT' },
  { code: 'it', label: 'Italian', nativeLabel: 'IT' },
  { code: 'ru', label: 'Russian', nativeLabel: 'RU' },
] as const;

export const WIKTIONARY_REST_LANGS = new Set([
  'es',
  'fr',
  'de',
  'pt',
  'ru',
  'it',
  'en',
]);

export interface DictionaryDefinition {
  definition: string;
  example?: string;
}

export interface DictionaryMeaning {
  partOfSpeech: string;
  definitions: DictionaryDefinition[];
}

export interface DictionaryEntry {
  word: string;
  phonetic?: string;
  transliteration?: string;
  strongs?: string;
  audioUrl?: string;
  language: string;
  source: string;
  usedFallback?: boolean;
  fallbackFrom?: string;
  matchedHeadword?: string;
  meanings: DictionaryMeaning[];
}

export interface GlossaryExample {
  sentenceTa: string;
  sentenceEn: string;
}

export interface GlossaryEntry {
  id: string;
  headword: string;
  canonical?: string;
  transliteration?: string;
  pos: string;
  posTa?: string;
  glossEn: string;
  definitionTa: string;
  definitionEn: string;
  originalLang?: string;
  originalLemma?: string;
  originalTranslit?: string;
  strongs?: string;
  rootDefinitionTa?: string;
  rootDefinitionEn?: string;
  originalContext?: string;
  modernEquivalents?: string[];
  forms?: string[];
  notes?: string;
  examples?: GlossaryExample[];
  refs?: string[];
  occurrenceCount?: number;
}

export interface DictionaryLookupOptions {
  /** Preferred language code ('auto' or ISO code like 'en', 'ta', 'es'). */
  langCode?: string | null;
  /** Whether to fall back to English when a non-English lookup yields no result. */
  allowFallback?: boolean;
}

const TAMIL_SANDHI_DOUBLES = ['க்', 'ச்', 'த்', 'ப்'] as const;

const TAMIL_PARTICIPLE_SUFFIXES = [
  'க்கிறவர்கள்',
  'கிறவர்கள்',
  'க்கிறவன்',
  'கிறவன்',
  'க்கிறவள்',
  'கிறவள்',
  'க்கிறவர்',
  'கிறவர்',
  'க்கிற',
  'கிற',
] as const;

const TAMIL_CASE_AND_VERB_SUFFIXES = [
  'ப்பார்கள்',
  'வர்கள்',
  'யினால்',
  'க்கவும்',
  'கிறார்கள்',
  'கிறீர்கள்',
  'கிறோம்',
  'கிறாய்',
  'கிறேன்',
  'க்காதே',
  'க்கவும்',
  'யோடு',
  'உடன்',
  'இடத்தில்',
  'இருந்து',
  'க்காக',
  'ஆனால்',
  'களும்',
  'களை',
  'களில்',
  'களின்',
  'கள்',
  'க்கு',
  'இல்',
  'இன்',
  'ஆல்',
  'ஓடு',
  'ஐ',
] as const;

@Injectable({ providedIn: 'root' })
export class DictionaryService {
  private readonly http = inject(HttpClient);
  private readonly cache = new Map<string, DictionaryEntry>();

  /** Detects language code from Unicode script ranges in text. */
  static detectLanguageCode(text: string): string | null {
    if (/[\u0B80-\u0BFF]/.test(text)) return 'ta'; // Tamil
    if (/[\u0D00-\u0D7F]/.test(text)) return 'ml'; // Malayalam
    if (/[\u0C00-\u0C7F]/.test(text)) return 'te'; // Telugu
    if (/[\u0C80-\u0CFF]/.test(text)) return 'kn'; // Kannada
    if (/[\u0900-\u097F]/.test(text)) return 'hi'; // Hindi / Devanagari
    if (/[\u0370-\u03FF]/.test(text)) return 'el'; // Greek
    if (/[\u0590-\u05FF]/.test(text)) return 'he'; // Hebrew
    if (/[\u0600-\u06FF]/.test(text)) return 'ar'; // Arabic
    if (/[\u0400-\u04FF]/.test(text)) return 'ru'; // Cyrillic
    return null;
  }

  /** Strips punctuation and underscores while preserving multilingual scripts. */
  static cleanWord(raw: string): string {
    return raw
      .replace(/_/g, '')
      .replace(
        /[^\p{L}\p{M}\p{N}\s'-]/gu,
        '',
      )
      .replace(/^[\s'-]+|[\s'-]+$/g, '')
      .trim();
  }

  /** Generates morphological root candidates for Tamil agglutinative forms. */
  static stemTamil(word: string): string[] {
    const candidates: string[] = [];
    const add = (value: string): void => {
      const trimmed = value.trim();
      if (trimmed && trimmed !== word.trim() && !candidates.includes(trimmed)) {
        candidates.push(trimmed);
      }
    };

    let w = word.trim();
    if (!w) return candidates;

    // 1. Strip trailing sandhi doubling consonants
    for (const sd of TAMIL_SANDHI_DOUBLES) {
      if (w.endsWith(sd) && w.length > sd.length) {
        w = w.slice(0, -sd.length);
        add(w);
        break;
      }
    }

    // 2. Direct verbal imperatives / optatives
    if (w.endsWith('க்கடவது') && w.length > 7) {
      const base = w.slice(0, -7);
      add(base);
      if (base === 'உண்டாக') {
        add('உண்டு');
        add('உண்டாக்கு');
      }
    } else if (w.endsWith('கடவது') && w.length > 5) {
      add(w.slice(0, -5));
    }

    // 3. Participles
    for (const suff of TAMIL_PARTICIPLE_SUFFIXES) {
      if (w.endsWith(suff) && w.length > suff.length) {
        const base = w.slice(0, -suff.length);
        add(base);
        if (base.includes('விசுவாசி')) {
          add('விசுவாசி');
          add('விசுவாசம்');
        }
        break;
      }
    }

    // 4. Plural, case, and common verb suffixes
    for (const suff of TAMIL_CASE_AND_VERB_SUFFIXES) {
      if (w.endsWith(suff) && w.length > suff.length + 1) {
        add(w.slice(0, -suff.length));
        if (candidates.length >= 6) break;
      }
    }

    return candidates.slice(0, 6);
  }

  /** Resolves the Tamil part-of-speech label from an English POS tag. */
  static resolvePosTa(pos: string, explicitTa?: string): string {
    if (explicitTa && explicitTa.trim() && explicitTa.trim() !== 'சொல்') {
      return explicitTa.trim();
    }
    switch (pos.toLowerCase().trim()) {
      case 'noun':
        return 'பெயர்ச்சொல்';
      case 'verb':
        return 'வினைச்சொல்';
      case 'adjective':
      case 'adj':
        return 'பெயரடை';
      case 'adverb':
      case 'adv':
        return 'வினையடை';
      case 'pronoun':
      case 'pron':
        return 'பிரதிப்பெயர்';
      case 'preposition':
      case 'prep':
      case 'postposition':
        return 'இடைச்சொல்';
      case 'conjunction':
      case 'conj':
        return 'இணைப்புச்சொல்';
      case 'interjection':
      case 'interj':
        return 'வியப்பிடைச்சொல்';
      case 'particle':
        return 'உரிச்சொல்';
      case 'proper noun':
      case 'proper_noun':
        return 'சிறப்புப் பெயர்';
      default:
        return 'சொல்';
    }
  }

  /** Normalizes a Strong's reference (e.g. "g26" -> "G26", "H7225" -> "H7225"). */
  static formatStrongs(strongs?: string | null): string | null {
    if (!strongs) return null;
    const trimmed = strongs.trim().toUpperCase();
    return trimmed || null;
  }

  /** Strips HTML tags and normalizes whitespace in REST API definitions. */
  static stripHtml(input: string): string {
    return input
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Formats a plain-text MediaWiki extract into clean definition lines. */
  static formatWikiExtract(raw: string): string {
    const lines = raw
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => {
        if (!line) return false;
        if (line.startsWith('==')) return false;
        if (line.startsWith('{') || line.startsWith('}')) return false;
        if (line.startsWith('----')) return false;
        return true;
      });
    return (lines.slice(0, 10).join('\n') || raw.trim()).trim();
  }

  /** Looks up a word in the target/detected language with multilingual provider fallback. */
  async lookup(
    rawWord: string,
    options: DictionaryLookupOptions = {},
  ): Promise<DictionaryEntry> {
    const clean = DictionaryService.cleanWord(rawWord);
    if (!clean) {
      throw new Error('Enter a valid word to look up.');
    }

    const requested =
      options.langCode && options.langCode !== 'auto'
        ? options.langCode.toLowerCase().trim()
        : null;
    const detected = DictionaryService.detectLanguageCode(clean);
    const targetLang = requested ?? detected ?? 'en';
    const allowFallback = options.allowFallback ?? true;

    const cacheKey = `${targetLang}:${clean.toLowerCase()}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const primary = await this.lookupForLanguage(clean, targetLang);
    if (primary) {
      this.cache.set(cacheKey, primary);
      return primary;
    }

    if (allowFallback && targetLang !== 'en') {
      const fallback = await this.lookupForLanguage(clean, 'en');
      if (fallback) {
        const entry: DictionaryEntry = {
          ...fallback,
          usedFallback: true,
          fallbackFrom: targetLang,
        };
        this.cache.set(cacheKey, entry);
        return entry;
      }
    }

    throw new Error(`No definition found for "${clean}".`);
  }

  private async lookupForLanguage(
    word: string,
    lang: string,
  ): Promise<DictionaryEntry | null> {
    if (lang === 'en') {
      const freeDict = await this.lookupFreeDictionary(word);
      if (freeDict) return freeDict;
    }

    if (WIKTIONARY_REST_LANGS.has(lang)) {
      const wikiRest = await this.lookupWiktionaryRest(word, lang);
      if (wikiRest) return wikiRest;
    }

    return this.lookupWiktionaryAction(word, lang);
  }

  private async lookupFreeDictionary(
    word: string,
  ): Promise<DictionaryEntry | null> {
    const lookupToken = word.toLowerCase();
    const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(lookupToken)}`;
    try {
      const payload = await firstValueFrom(
        this.http.get<Array<Record<string, unknown>>>(url).pipe(timeout(6000)),
      );
      const first = payload?.[0];
      if (!first) return null;

      const phonetics = Array.isArray(first['phonetics'])
        ? (first['phonetics'] as Array<Record<string, unknown>>)
        : [];
      const phoneticText =
        (first['phonetic'] as string | undefined) ||
        (phonetics.find((p) => typeof p['text'] === 'string')?.['text'] as
          | string
          | undefined);
      const audioUrl = phonetics.find(
        (p) =>
          typeof p['audio'] === 'string' && String(p['audio']).startsWith('http'),
      )?.['audio'] as string | undefined;

      const rawMeanings = Array.isArray(first['meanings'])
        ? (first['meanings'] as Array<Record<string, unknown>>)
        : [];

      const meanings: DictionaryMeaning[] = rawMeanings
        .slice(0, 4)
        .map((m) => {
          const rawDefs = Array.isArray(m['definitions'])
            ? (m['definitions'] as Array<Record<string, unknown>>)
            : [];
          return {
            partOfSpeech: String(m['partOfSpeech'] ?? ''),
            definitions: rawDefs
              .slice(0, 3)
              .map((d) => ({
                definition: String(d['definition'] ?? ''),
                example: d['example'] ? String(d['example']) : undefined,
              }))
              .filter((d) => d.definition.trim().length > 0),
          };
        })
        .filter((m) => m.definitions.length > 0);

      if (meanings.length === 0) return null;

      return {
        word: String(first['word'] ?? word),
        phonetic: phoneticText,
        audioUrl,
        language: 'en',
        source: 'Free Dictionary',
        meanings,
      };
    } catch {
      return null;
    }
  }

  private async lookupWiktionaryRest(
    word: string,
    lang: string,
  ): Promise<DictionaryEntry | null> {
    const url = `https://${lang}.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word)}`;
    try {
      const payload = await firstValueFrom(
        this.http.get<Record<string, unknown>>(url).pipe(timeout(6000)),
      );
      if (!payload || typeof payload !== 'object') return null;

      const meanings: DictionaryMeaning[] = [];
      for (const value of Object.values(payload)) {
        if (!Array.isArray(value)) continue;
        for (const item of value as Array<Record<string, unknown>>) {
          const rawDefs = Array.isArray(item['definitions'])
            ? (item['definitions'] as Array<Record<string, unknown>>)
            : [];
          const definitions: DictionaryDefinition[] = rawDefs
            .slice(0, 3)
            .map((d) => {
              const defText = DictionaryService.stripHtml(
                String(d['definition'] ?? ''),
              );
              const examples = Array.isArray(d['examples'])
                ? (d['examples'] as unknown[])
                : [];
              const firstExample =
                typeof examples[0] === 'string'
                  ? DictionaryService.stripHtml(examples[0])
                  : undefined;
              return {
                definition: defText,
                example: firstExample || undefined,
              };
            })
            .filter((d) => d.definition.length > 0);

          if (definitions.length > 0) {
            meanings.push({
              partOfSpeech: String(item['partOfSpeech'] ?? ''),
              definitions,
            });
          }
          if (meanings.length >= 4) break;
        }
        if (meanings.length >= 4) break;
      }

      if (meanings.length === 0) return null;

      return {
        word,
        language: lang,
        source: 'Wiktionary',
        meanings,
      };
    } catch {
      return null;
    }
  }

  private async lookupWiktionaryAction(
    word: string,
    lang: string,
  ): Promise<DictionaryEntry | null> {
    const stems = lang === 'ta' ? DictionaryService.stemTamil(word) : [];
    const candidateTitles = [word];
    for (const stem of stems) {
      if (!candidateTitles.includes(stem)) {
        candidateTitles.push(stem);
      }
      if (candidateTitles.length >= 5) break;
    }

    const params = new URLSearchParams({
      action: 'query',
      prop: 'extracts',
      explaintext: '1',
      format: 'json',
      origin: '*',
      titles: candidateTitles.join('|'),
    });
    const url = `https://${lang}.wiktionary.org/w/api.php?${params.toString()}`;

    try {
      const payload = await firstValueFrom(
        this.http.get<Record<string, unknown>>(url).pipe(timeout(6000)),
      );
      const query = payload?.['query'] as Record<string, unknown> | undefined;
      const pages = query?.['pages'] as Record<string, unknown> | undefined;
      if (!pages || typeof pages !== 'object') return null;

      const pageValues = Object.values(pages).filter(
        (p): p is Record<string, unknown> => Boolean(p) && typeof p === 'object',
      );

      for (const candidate of candidateTitles) {
        const match = pageValues.find(
          (p) =>
            p['title'] === candidate &&
            p['missing'] === undefined &&
            typeof p['extract'] === 'string' &&
            String(p['extract']).trim().length > 0,
        );
        if (!match) continue;

        const cleanDef = DictionaryService.formatWikiExtract(
          String(match['extract']),
        );
        if (!cleanDef) continue;

        const title = String(match['title'] ?? word);
        return {
          word,
          matchedHeadword: title !== word ? title : undefined,
          language: lang,
          source: 'Wiktionary (Online)',
          meanings: [
            {
              partOfSpeech: '',
              definitions: [{ definition: cleanDef }],
            },
          ],
        };
      }

      return null;
    } catch {
      return null;
    }
  }
}
