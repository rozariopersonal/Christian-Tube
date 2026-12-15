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
    expect(q).toContain('Respond in Tamil.');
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
});
