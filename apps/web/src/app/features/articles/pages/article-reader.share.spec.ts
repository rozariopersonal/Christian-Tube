import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { EMPTY } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CaToastService } from '../../../shared/ui/feedback/ca-toast.service';
import { BookHighlightsService } from '../../books/services/book-highlights.service';
import { ArticleCollectionsService } from '../services/article-collections.service';
import { ArticlesService } from '../services/articles.service';
import { ArticleReaderComponent } from './article-reader.component';

describe('article reader sharing', () => {
  const originalShare = Object.getOwnPropertyDescriptor(navigator, 'share');
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const share = vi.fn();
  const writeText = vi.fn();
  const show = vi.fn();

  beforeEach(async () => {
    vi.resetAllMocks();
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    await TestBed.configureTestingModule({
      imports: [ArticleReaderComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap: EMPTY, queryParamMap: EMPTY } },
        { provide: ArticlesService, useValue: {} },
        { provide: ArticleCollectionsService, useValue: {} },
        { provide: BookHighlightsService, useValue: { textRanges: signal({}) } },
        { provide: CaToastService, useValue: { show } },
      ],
    }).overrideComponent(ArticleReaderComponent, { set: { template: '' } }).compileComponents();
  });

  afterEach(() => {
    if (originalShare) Object.defineProperty(navigator, 'share', originalShare);
    else Reflect.deleteProperty(navigator, 'share');
    if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
    TestBed.resetTestingModule();
  });

  function reader() {
    const component = TestBed.createComponent(ArticleReaderComponent).componentInstance;
    component.article.set({
      id: 'a', title: 'Faith', author: 'Author', date: '',
      lines: [{ line: 1, text: 'Full article body' }],
    });
    component.lang.set('ta');
    return component;
  }

  it('shares the selection with the language-specific article link', async () => {
    const component = reader();
    component.selectionAnchor.set({ scopeKey: 'a', line: 0, start: 0, end: 8, text: 'Selected', top: 0, left: 0 });
    component.shareSelection();
    await vi.waitFor(() => expect(share).toHaveBeenCalledOnce());
    const payload = share.mock.calls[0][0] as ShareData;
    expect(payload.text).toContain(`${window.location.origin}/article/a?lang=ta`);
    expect(payload.text).toContain('Selected');
    expect(payload.text).not.toContain('Full article body');
    expect(component.selectionAnchor()).toBeNull();
  });

  it('reports clipboard fallback and failures for full articles', async () => {
    const component = reader();
    share.mockRejectedValue(new Error('unavailable'));
    await component.shareArticle();
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Full article body'));
    expect(show).toHaveBeenCalledWith('Article copied to clipboard', 'success');
    writeText.mockRejectedValue(new Error('denied'));
    await component.shareArticle();
    expect(show).toHaveBeenCalledWith('Unable to share article', 'error');
  });
});
