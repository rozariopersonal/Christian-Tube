import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { AiSearchLauncherService } from './ai-search-launcher.service';

describe('AiSearchLauncherService', () => {
  let service: AiSearchLauncherService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    service = TestBed.inject(AiSearchLauncherService);
  });

  it('builds video summary URL with 8-section study guide and responseLanguage', () => {
    const url = service.buildVideoSummaryUrl({
      videoId: 'abc123XYZ',
      title: 'Walking in Faith',
      responseLanguage: 'Tamil',
    });

    const parsed = new URL(url);
    const q = parsed.searchParams.get('q') ?? '';
    expect(parsed.searchParams.get('udm')).toBe('50');
    expect(q).toContain('Walking in Faith');
    expect(q).toContain('https://youtu.be/abc123XYZ');
    expect(q).toContain('skip singing, announcements, and filler');
    expect(q).toContain('1. Short Summary');
    expect(q).toContain('4. Spiritual Revelations');
    expect(q).toContain('6. Memorable Quotes & Counsel');
    expect(q).toContain('8. Recall Q&A');
    expect(q.startsWith('Respond in Tamil.\n')).toBe(true);
    expect(url.length).toBeLessThanOrEqual(
      AiSearchLauncherService.MAX_ENCODED_URL_LENGTH,
    );
  });

  it('omits overly long title while preserving video URL and all 8 sections', () => {
    const url = service.buildVideoSummaryUrl({
      videoId: 'abc123XYZ',
      title: 'A'.repeat(3000),
    });

    const q = new URL(url).searchParams.get('q') ?? '';
    expect(q).toContain('https://youtu.be/abc123XYZ');
    expect(q).toContain('8. Recall Q&A');
    expect(url.length).toBeLessThanOrEqual(
      AiSearchLauncherService.MAX_ENCODED_URL_LENGTH,
    );
  });

  it('builds moments summary URL with incremental mental model structure and moment cap', () => {
    const moments = Array.from({ length: 40 }, (_, i) => ({
      videoId: `vid${i}_123456`,
      startSeconds: (i + 1) * 60,
    }));
    const url = service.buildMomentsSummaryUrl({
      userQuery: 'how to overcome fear',
      moments,
      responseLanguage: 'Tamil',
    });

    const parsed = new URL(url);
    const q = parsed.searchParams.get('q') ?? '';
    expect(parsed.searchParams.get('udm')).toBe('50');
    expect(q).toContain('how to overcome fear');
    expect(q).toContain('entire matched sermon videos');
    expect(q).toContain('timestamped moments');
    expect(q).toContain('1. Short Summary');
    expect(q).toContain('2. Step-by-Step Mental Model');
    expect(q).toContain('3. Deep Analysis & Scriptural Synthesis');
    expect(q).toContain('4. Practical Application');
    expect(q.startsWith('Respond in Tamil.\n')).toBe(true);
    expect(q).toContain('https://youtu.be/vid0_123456?t=60');
    expect(url.length).toBeLessThanOrEqual(
      AiSearchLauncherService.MAX_ENCODED_URL_LENGTH,
    );
  });

  it.each(['quick', 'detailed'] as const)('grounds all %s prompts and only sends the Bible reference', (mode) => {
    const privateVerse = 'RUNAWAY_PRIVATE_VERSE '.repeat(400);
    const verseSelection = {
      reference: '1 Corinthians 13:4-7',
      verseText: privateVerse, // Runtime callers may provide extra object fields.
      responseLanguage: 'Tamil',
      mode,
    };
    const sources = [
      [service.buildBibleStudyUrl(verseSelection), verseSelection.reference],
      [service.buildVideoSummaryUrl({ videoId: 'abcdefghijk', responseLanguage: 'Tamil', mode }), 'https://youtu.be/abcdefghijk'],
      [service.buildMomentsSummaryUrl({
        userQuery: 'அன்பு 🔎 '.repeat(500),
        moments: [{ videoId: 'abcdefghijk', startSeconds: 123 }],
        responseLanguage: 'Tamil',
        mode,
      }), 'https://youtu.be/abcdefghijk?t=123'],
    ] as const;
    for (const [url, source] of sources) {
      const prompt = new URL(url).searchParams.get('q') ?? '';
      expect(prompt.startsWith('Respond in Tamil.\n')).toBe(true);
      expect(prompt).toContain(source);
      expect(prompt).not.toContain('RUNAWAY_PRIVATE_VERSE');
      expect(prompt).toContain('identifiable books, articles, or other material');
      expect(prompt).toContain('Cite a title/link, Bible passage, or timestamp');
      expect(prompt).toContain('Distinguish evidence from interpretation');
      expect(prompt).toContain('a source is inaccessible or a claim unsupported');
      expect(prompt).toContain('Never invent facts, quotes, or citations');
      expect(url.length).toBeLessThanOrEqual(AiSearchLauncherService.MAX_ENCODED_URL_LENGTH);
    }
  });
  it('starts all three prompts with the source-language fallback when unspecified', () => {
    const urls = [
      service.buildVideoSummaryUrl({ videoId: 'vid' }),
      service.buildBibleStudyUrl({ reference: 'John 3:16' }),
      service.buildMomentsSummaryUrl({ userQuery: 'Faith', moments: [] }),
    ];
    for (const url of urls) {
      const query = new URL(url).searchParams.get('q') ?? '';
      expect(query.startsWith('Respond in the language of the question or source material.\n')).toBe(true);
    }
  });
  it('requires a first language and reuses it across all contexts afterward', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    try {
      service.launchVideoSummary({ videoId: 'video1' });
      expect(service.pendingContext()).toBe('video');
      service.confirmFirstLanguage('');
      expect(open).not.toHaveBeenCalled();
      service.confirmFirstLanguage('ta');
      expect(service.pendingContext()).toBeNull();
      service.launchBibleStudy({ reference: 'John 3:16' });
      service.launchMomentsSummary({ userQuery: 'Faith', moments: [] });
      expect(open).toHaveBeenCalledTimes(3);
      for (const call of open.mock.calls) {
        const query = new URL(call[0] as string).searchParams.get('q');
        expect(query?.startsWith('Respond in Tamil.\n')).toBe(true);
      }
    } finally {
      open.mockRestore();
    }
  });

  it('persists depth independently and uses the matching quick prompt', () => {
    service.setMode('verse', 'quick');
    service.setMode('moments', 'quick');
    service.setLanguage('source');
    const restored = new AiSearchLauncherService();
    expect(restored.preferences()).toEqual({
      language: 'source', modes: { verse: 'quick', video: 'detailed', moments: 'quick' },
    });
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    try {
      restored.launchMomentsSummary({ userQuery: 'Faith', moments: [{ videoId: 'video1', startSeconds: 12 }] });
      const prompt = new URL(open.mock.calls[0][0] as string).searchParams.get('q') ?? '';
      expect(prompt).toContain('Respond in the language of the question or source material.\n');
      expect(prompt).toContain('https://youtu.be/video1?t=12');
      expect(prompt).not.toContain('Step-by-Step Mental Model');
      expect(new URL(restored.buildVideoSummaryUrl({ videoId: 'video1', mode: 'quick' })).searchParams.get('q'))
        .not.toContain('Recall Q&A');
      expect(new URL(restored.buildBibleStudyUrl({ reference: 'John 3:16', mode: 'quick' })).searchParams.get('q'))
        .toContain('Briefly explain John 3:16');
    } finally {
      open.mockRestore();
    }
  });

  it('discards a canceled request instead of opening it later', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    try {
      service.launchBibleStudy({ reference: 'John 3:16' });
      service.cancelFirstLanguage();
      service.confirmFirstLanguage('en');
      expect(open).not.toHaveBeenCalled();
      expect(service.preferences().language).toBeNull();
    } finally {
      open.mockRestore();
    }
  });

});
