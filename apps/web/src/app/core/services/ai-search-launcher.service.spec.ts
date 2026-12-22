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

  it('opens Bible search analysis in the same Google AI mode with the question and references', () => {
    const url = service.buildBibleSearchUrl({
      userQuery: 'What does God expect from man?',
      references: ['Micah 6:8', ' Micah 6:8 ', 'Deuteronomy 10:12-13'],
      responseLanguage: 'Tamil',
      mode: 'quick',
    });
    const parsed = new URL(url);
    const prompt = parsed.searchParams.get('q') ?? '';
    expect(parsed.origin + parsed.pathname).toBe('https://www.google.com/search');
    expect(parsed.searchParams.get('udm')).toBe('50');
    expect(prompt).toContain('Respond in Tamil.');
    expect(prompt).toContain('What does God expect from man?');
    expect(prompt.match(/Micah 6:8/g)).toHaveLength(1);
    expect(prompt).toContain('Deuteronomy 10:12-13');
    expect(prompt).toContain('Answer briefly');
    expect(url.length).toBeLessThanOrEqual(AiSearchLauncherService.MAX_ENCODED_URL_LENGTH);
  });

  it('uses the verse settings dialog when launching Bible search analysis', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    try {
      service.launchBibleSearch({ userQuery: 'Judas dying', references: ['Matthew 27:3-5', 'Acts 1:18-19'] });
      expect(service.pendingContext()).toBe('verse');
      service.confirmFirstLanguage('source');
      const url = new URL(open.mock.calls[0][0] as string);
      expect(url.searchParams.get('q')).toContain('Acts 1:18-19');
      expect(open.mock.calls[0][1]).toBe('_blank');
    } finally {
      open.mockRestore();
    }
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
    expect(q).toContain('Focus only on the sermon');
    expect(q).toContain('If no sermon is identifiable or accessible, say so');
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

  it('preserves response language for a Bible passage range', () => {
    const url = service.buildBibleStudyUrl({
      reference: '1 Corinthians 13:4-7',
      responseLanguage: 'Tamil',
    });

    const q = new URL(url).searchParams.get('q') ?? '';
    expect(q).toContain('1 Corinthians 13:4-7');
    expect(q).toContain('6. Practical New Covenant application');
    expect(q.startsWith('Respond in Tamil.\n')).toBe(true);
    expect(url.length).toBeLessThanOrEqual(
      AiSearchLauncherService.MAX_ENCODED_URL_LENGTH,
    );
  });
  it('grounds every mode and keeps a timestamp link under the URL limit', () => {
    for (const mode of ['quick', 'detailed'] as const) {
      const urls = [
        service.buildBibleStudyUrl({ reference: 'John 3:16', mode }),
        service.buildVideoSummaryUrl({ videoId: 'abc123XYZ', mode }),
        service.buildMomentsSummaryUrl({
          userQuery: 'A detailed question about faith '.repeat(300),
          moments: [{ videoId: 'vid1', startSeconds: 40 }],
          mode,
        }),
      ];
      for (const url of urls) {
        const query = new URL(url).searchParams.get('q');
        expect(query).toMatch(/^Respond in /);
        expect(query).toContain('Use verifiable books, articles');
        expect(query).toContain('do not invent claims, quotes, or citations');
        expect(url.length).toBeLessThanOrEqual(AiSearchLauncherService.MAX_ENCODED_URL_LENGTH);
      }
      expect(new URL(urls[0]).searchParams.get('q')).toContain('John 3:16');
      expect(new URL(urls[2]).searchParams.get('q')).toContain('https://youtu.be/vid1?t=40');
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
  it('requires a first language and keeps video language independent from verse/moments', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    try {
      service.launchVideoSummary({ videoId: 'video1' });
      expect(service.pendingContext()).toBe('video');
      expect(open).not.toHaveBeenCalled();
      service.confirmVideoChoice('breakdown', '');
      expect(open).not.toHaveBeenCalled();
      service.confirmVideoChoice('breakdown', 'ta');
      expect(service.pendingContext()).toBeNull();
      expect(service.videoLanguageSelection()).toBe('Tamil');
      expect(service.preferences().language).toBeNull();
      expect(localStorage.getItem('ask-ai-video-language-v1')).toBe('ta');
      service.launchBibleStudy({ reference: 'John 3:16' });
      expect(service.pendingContext()).toBe('verse');
      expect(service.askLanguageSelection()).toBe('');
      expect(open).toHaveBeenCalledTimes(1);
      service.confirmFirstLanguage('Tamil');
      expect(service.askLanguageSelection()).toBe('Tamil');
      service.launchMomentsSummary({
        userQuery: 'Faith ~ * + & தமிழ்',
        moments: [{ videoId: 'moment1', startSeconds: 42 }],
      });
      // Saved language skips the dialog and launches directly (mobile parity).
      expect(service.pendingContext()).toBeNull();
      expect(open).toHaveBeenCalledTimes(3);
      const expectedContext = ['https://youtu.be/video1', 'John 3:16', 'https://youtu.be/moment1?t=42'];
      for (const [[url, target, features], context] of open.mock.calls.map((call, index) =>
        [call, expectedContext[index]] as const)) {
        const parsed = new URL(url as string);
        expect(parsed.origin + parsed.pathname).toBe('https://www.google.com/search');
        expect(parsed.searchParams.get('udm')).toBe('50');
        expect(target).toBe('_blank');
        expect(features).toBe('noopener,noreferrer');
        const query = parsed.searchParams.get('q');
        expect(query?.startsWith('Respond in Tamil.\n')).toBe(true);
        expect(query).toContain(context);
      }
      expect(open.mock.calls[2][0]).toContain('Faith+~+%2A+%2B+%26+%E0%AE%A4');
      expect(new URL(open.mock.calls[2][0] as string).searchParams.get('q')).toContain('Faith ~ * + & தமிழ்');
    } finally {
      open.mockRestore();
    }
  });

  it('supports matchedExcerptsOnly for moments summary URLs and launches', () => {
    const quickUrl = service.buildMomentsSummaryUrl({
      userQuery: 'What does faith mean?',
      moments: [{ videoId: 'vid1', startSeconds: 30 }],
      responseLanguage: 'English',
      mode: 'quick',
      matchedExcerptsOnly: true,
    });
    const quickPrompt = new URL(quickUrl).searchParams.get('q') ?? '';
    expect(quickPrompt).toContain('Answer using only the matched sermon excerpts at the timestamps below.');
    expect(quickPrompt).toContain('Use 3–5 concise bullet points.');
    expect(quickPrompt).not.toContain('Use verifiable books, articles');
    expect(quickPrompt).toContain('https://youtu.be/vid1?t=30');

    const detailedUrl = service.buildMomentsSummaryUrl({
      userQuery: 'What does faith mean?',
      moments: [{ videoId: 'vid1', startSeconds: 30 }],
      mode: 'detailed',
      matchedExcerptsOnly: true,
    });
    const detailedPrompt = new URL(detailedUrl).searchParams.get('q') ?? '';
    expect(detailedPrompt).toContain('Answer using only the matched sermon excerpts at the timestamps below.');
    expect(detailedPrompt).toContain('Explain the main points and practical takeaways.');

    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    try {
      service.launchMomentsSummary({
        userQuery: 'Peace',
        moments: [{ videoId: 'vid2', startSeconds: 90 }],
        matchedExcerptsOnly: true,
      });
      service.confirmFirstLanguage('source');
      const launchedPrompt = new URL(open.mock.calls[0][0] as string).searchParams.get('q') ?? '';
      expect(launchedPrompt).toContain('Answer using only the matched sermon excerpts at the timestamps below.');
      expect(launchedPrompt).toContain('https://youtu.be/vid2?t=90');
    } finally {
      open.mockRestore();
    }
  });

  it('persists depth independently and uses the matching quick prompt', () => {
    service.setMode('verse', 'quick');
    service.setMode('moments', 'quick');
    service.setMode('video', 'quick');
    service.setLanguage('source');
    const restored = new AiSearchLauncherService();
    expect(restored.preferences()).toEqual({
      language: 'source', modes: { verse: 'quick', video: 'quick', moments: 'quick' },
    });
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    try {
      restored.launchMomentsSummary({ userQuery: 'Faith', moments: [{ videoId: 'video1', startSeconds: 12 }] });
      expect(restored.pendingContext()).toBeNull();
      const prompt = new URL(open.mock.calls[0][0] as string).searchParams.get('q') ?? '';
      expect(prompt).toContain('Respond in the language of the question or source material.\n');
      expect(prompt).toContain('https://youtu.be/video1?t=12');
      expect(prompt).toContain('3–5 bullet points');
      expect(prompt).not.toContain('Step-by-Step Mental Model');

      restored.launchVideoSummary({ videoId: 'video1' });
      restored.confirmVideoChoice('breakdown', 'en');
      const videoPrompt = new URL(open.mock.calls[1][0] as string).searchParams.get('q') ?? '';
      expect(videoPrompt).not.toContain('Recall Q&A');
      expect(videoPrompt).toContain('3–5 concise bullet points');
      expect(videoPrompt).toContain('Focus only on the sermon');

      expect(new URL(restored.buildBibleStudyUrl({ reference: 'John 3:16', mode: 'quick' })).searchParams.get('q'))
        .toContain('Summarize John 3:16 in 3–5 concise bullet points.');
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

  it('opens the dialog when forceDialog is true even with a saved language', () => {
    service.setLanguage('en');
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    try {
      service.launchBibleSearch({
        userQuery: 'peace',
        references: ['John 14:27'],
        forceDialog: true,
      });
      expect(service.pendingContext()).toBe('verse');
      expect(open).not.toHaveBeenCalled();
      service.confirmFirstLanguage('en');
      expect(open).toHaveBeenCalledTimes(1);
    } finally {
      open.mockRestore();
    }
  });

});
