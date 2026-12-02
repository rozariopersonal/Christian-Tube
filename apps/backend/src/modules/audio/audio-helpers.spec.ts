import { ConflictException } from '@nestjs/common';
import {
  AUDIO_CURSOR_TTL_SECONDS,
  buildRequestFingerprint,
  decodeAudioCursor,
  encodeAudioCursor,
} from './audio-cursor.helper';
import {
  computeSeriesMetadataHash,
  computeTrackMetadataHash,
  mapLegacyCategoryToCollectionType,
  mapLegacyCategoryToContentKind,
  normalizeLanguages,
  normalizeScriptureReferences,
  normalizeTopics,
  parseScriptureQuery,
  resolveBibleBook,
} from './audio-taxonomy.helper';

describe('audio-cursor.helper', () => {
  const secret = 'test-cursor-secret';

  it('encodes and decodes a valid stateless HMAC cursor', () => {
    const fp = buildRequestFingerprint('browse', { scope: 'sermon', limit: 20 });
    const now = 1_700_000_000;
    const cursor = encodeAudioCursor({ offset: 20, fp }, secret, now);

    const decoded = decodeAudioCursor(cursor, fp, secret, now + 60);
    expect(decoded).toEqual({
      offset: 20,
      fp,
      exp: now + AUDIO_CURSOR_TTL_SECONDS,
    });
  });

  it('throws 409 CURSOR_EXPIRED when cursor is expired', () => {
    const fp = buildRequestFingerprint('browse', { scope: 'all' });
    const now = 1_700_000_000;
    const cursor = encodeAudioCursor({ offset: 30, fp }, secret, now);

    expect(() =>
      decodeAudioCursor(cursor, fp, secret, now + AUDIO_CURSOR_TTL_SECONDS + 1),
    ).toThrow(ConflictException);

    try {
      decodeAudioCursor(cursor, fp, secret, now + AUDIO_CURSOR_TTL_SECONDS + 1);
    } catch (err: any) {
      expect(err.getStatus()).toBe(409);
      expect(err.getResponse()).toMatchObject({ code: 'CURSOR_EXPIRED' });
    }
  });

  it('throws 409 CURSOR_EXPIRED when cursor is tampered', () => {
    const fp = buildRequestFingerprint('browse', { scope: 'all' });
    const now = 1_700_000_000;
    const cursor = encodeAudioCursor({ offset: 30, fp }, secret, now);
    const tampered = `${cursor.slice(0, -4)}AAAA`;

    try {
      decodeAudioCursor(tampered, fp, secret, now + 10);
      fail('Expected ConflictException');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ConflictException);
      expect(err.getStatus()).toBe(409);
      expect(err.getResponse()).toMatchObject({ code: 'CURSOR_EXPIRED' });
    }
  });

  it('throws 409 CURSOR_EXPIRED when request fingerprint mismatches', () => {
    const fp1 = buildRequestFingerprint('browse', { scope: 'sermon' });
    const fp2 = buildRequestFingerprint('browse', { scope: 'song' });
    const now = 1_700_000_000;
    const cursor = encodeAudioCursor({ offset: 30, fp: fp1 }, secret, now);

    try {
      decodeAudioCursor(cursor, fp2, secret, now + 10);
      fail('Expected ConflictException');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ConflictException);
      expect(err.getStatus()).toBe(409);
      expect(err.getResponse()).toMatchObject({ code: 'CURSOR_EXPIRED' });
    }
  });
});

describe('audio-taxonomy.helper', () => {
  it('maps legacy categories according to approved spec §7.2 rules', () => {
    expect(mapLegacyCategoryToContentKind('Songs')).toBe('song');
    expect(mapLegacyCategoryToCollectionType('Songs')).toBe('album');

    expect(mapLegacyCategoryToContentKind('Verse By Verse')).toBe('bibleTeaching');
    expect(mapLegacyCategoryToContentKind('Bible Survey')).toBe('bibleTeaching');

    expect(mapLegacyCategoryToContentKind('General Sermons')).toBe('sermon');
    expect(mapLegacyCategoryToContentKind('Christian Living')).toBe('sermon');
    expect(mapLegacyCategoryToContentKind('Foundations')).toBe('sermon');
    expect(mapLegacyCategoryToContentKind('The Church')).toBe('sermon');
    expect(mapLegacyCategoryToContentKind('Discipleship')).toBe('sermon');
    expect(mapLegacyCategoryToContentKind('Family & Home')).toBe('sermon');
    expect(mapLegacyCategoryToContentKind('Conferences')).toBe('sermon');
    expect(mapLegacyCategoryToContentKind('Daily Devotions')).toBe('sermon');

    expect(mapLegacyCategoryToContentKind('Multilingual')).toBe('other');
    expect(mapLegacyCategoryToContentKind('YouTube')).toBe('other');
    expect(mapLegacyCategoryToCollectionType('YouTube')).toBe('archive');
    expect(mapLegacyCategoryToContentKind('Unknown')).toBe('other');
  });

  it('parses scripture queries like "Romans 8", "Rom 8:28", and "1 Corinthians 13"', () => {
    const rom8 = parseScriptureQuery('Romans 8');
    expect(rom8).not.toBeNull();
    expect(rom8!.bookId).toBe(45);
    expect(rom8!.bookCode).toBe('ROM');
    expect(rom8!.chapter).toBe(8);
    expect(rom8!.verse).toBeUndefined();

    const rom828 = parseScriptureQuery('Rom 8:28');
    expect(rom828).not.toBeNull();
    expect(rom828!.bookId).toBe(45);
    expect(rom828!.chapter).toBe(8);
    expect(rom828!.verse).toBe(28);

    const cor13 = parseScriptureQuery('1 Corinthians 13');
    expect(cor13).not.toBeNull();
    expect(cor13!.bookId).toBe(46);
    expect(cor13!.bookCode).toBe('1CO');
    expect(cor13!.chapter).toBe(13);

    expect(parseScriptureQuery('deliverance grace')).toBeNull();
  });

  it('normalizes languages, topics, and scripture references', () => {
    expect(normalizeLanguages(undefined, 'English')).toEqual(['en']);
    expect(normalizeLanguages(['Tamil', 'en'])).toEqual(['en', 'ta']);
    expect(normalizeLanguages(undefined, null)).toEqual(['und']);

    expect(normalizeTopics(undefined, 'Family & Home')).toEqual([
      'family-and-home',
    ]);
    expect(normalizeTopics(undefined, 'YouTube')).toEqual([]);

    const refs = normalizeScriptureReferences({
      scriptureBook: 'ROM',
      scriptureChapter: 8,
      scriptureVerse: 1,
    });
    expect(refs).toEqual([
      {
        bookId: 45,
        bookCode: 'ROM',
        bookName: 'Romans',
        startChapter: 8,
        startVerse: 1,
        endChapter: null,
        endVerse: null,
        label: 'Romans 8:1',
      },
    ]);
    expect(resolveBibleBook(45)?.code).toBe('ROM');
  });

  it('computes deterministic SHA-256 metadataHash that changes on any track title edit', () => {
    const series = {
      id: 's1',
      title: 'Romans',
      description: null,
      category: 'Verse By Verse',
      language: 'English',
      coverUrl: null,
      channelId: null,
      collectionType: 'series',
      contentKinds: ['bibleTeaching'],
      languages: ['en'],
      topics: ['verse-by-verse'],
    };
    const trackA = {
      id: 't1',
      title: 'Romans 8 Part 1',
      sequence: 1,
      durationSeconds: 1800,
      audioUrl: 'https://cdn.example/t1.mp3',
      contentKind: 'bibleTeaching',
      languages: ['en'],
      topics: ['verse-by-verse'],
      scriptureReferences: [],
      downloadAllowed: true,
      seekable: true,
    };
    const trackB = { ...trackA, title: 'Romans 8 Part 1 (Remastered)' };

    expect(computeTrackMetadataHash(trackA)).not.toBe(
      computeTrackMetadataHash(trackB),
    );
    expect(computeSeriesMetadataHash(series, [trackA])).toBe(
      computeSeriesMetadataHash(series, [trackA]),
    );
    expect(computeSeriesMetadataHash(series, [trackA])).not.toBe(
      computeSeriesMetadataHash(series, [trackB]),
    );
  });
});
