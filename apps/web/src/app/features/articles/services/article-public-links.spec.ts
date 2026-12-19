import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReleaseDataService } from '../../../core/api/release-data.service';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { ArticlesService } from './articles.service';

describe('article public links', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('uses language paths and remembers the actual fallback source', async () => {
    const releases = {
      publicUrlFor: (path: string) => 'https://github.com/example/repo/blob/main/' + path,
      getJson: vi.fn().mockRejectedValueOnce(new Error('missing')).mockResolvedValueOnce({ id: 'a' }),
    };
    TestBed.configureTestingModule({ providers: [ArticlesService, { provide: ReleaseDataService, useValue: releases }] });
    const articles = TestBed.inject(ArticlesService);
    expect(articles.articlePublicUrl('a', 'ta')).toBe('https://github.com/example/repo/blob/main/articles/ta/a.json');
    await articles.fetchArticle('a', 'ta');
    expect(articles.articlePublicUrl('a', 'ta')).toBe('https://github.com/example/repo/blob/main/articles/wftw/a.json');
  });

  it('uses the requested path when the article loads successfully', async () => {
    const releases = {
      publicUrlFor: (path: string) => 'https://github.com/example/repo/blob/main/' + path,
      getJson: vi.fn().mockResolvedValue({ id: 'a' }),
    };
    TestBed.configureTestingModule({ providers: [ArticlesService, { provide: ReleaseDataService, useValue: releases }] });
    const articles = TestBed.inject(ArticlesService);
    await articles.fetchArticle('a', 'en');
    expect(articles.articlePublicUrl('a', 'en')).toContain('/articles/wftw/a.json');
  });

  it('builds public URLs through the release configuration', () => {
    expect(ReleaseDataService.prototype.publicUrlFor('/articles/ta/a b.json'))
      .toMatch(/^https:\/\/github\.com\/.+\/blob\/main\/articles\/ta\/a%20b\.json$/);
  });

  it('keeps complete links in the AI prompt within the URL limit', () => {
    const ai = new AiSearchLauncherService();
    const links = Array.from({ length: 30 }, (_, i) => 'https://github.com/example/repo/blob/main/articles/ta/' + i + '.json');
    const url = ai.buildArticlesUrl({ query: 'faith', articleUrls: links, explain: false });
    const prompt = new URL(url).searchParams.get('q')!;
    expect(url.length).toBeLessThanOrEqual(AiSearchLauncherService.MAX_ENCODED_URL_LENGTH);
    expect(prompt).toContain('faith');
    expect(prompt).toContain(links[0]);
    for (const line of prompt.split('\n').filter(line => line.startsWith('https://'))) {
      expect(links).toContain(line);
    }
    const longUrl = ai.buildArticlesUrl({ query: 'தமிழ்'.repeat(500), articleUrls: links, explain: false });
    expect(new URL(longUrl).searchParams.get('q')).toContain(links[0]);
  });
});
