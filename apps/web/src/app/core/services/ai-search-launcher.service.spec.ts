import { TestBed } from '@angular/core/testing';
import { AiSearchLauncherService } from './ai-search-launcher.service';

describe('AiSearchLauncherService', () => {
  let service: AiSearchLauncherService;

  beforeEach(() => {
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

  it('preserves responseLanguage when overly long verseText is dropped in buildBibleStudyUrl', () => {
    const url = service.buildBibleStudyUrl({
      reference: '1 Corinthians 13:4-7',
      verseText: 'Word '.repeat(300),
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
});
