import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { ArticleCollectionsService } from '../services/article-collections.service';
import { ArticleControlsComponent } from './article-controls.component';

describe('ArticleControlsComponent', () => {
  let fixture: ComponentFixture<ArticleControlsComponent>;
  let collections: {
    get: ReturnType<typeof vi.fn>;
    later: ReturnType<typeof vi.fn>;
    favourite: ReturnType<typeof vi.fn>;
  };
  let ai: { launchArticles: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    collections = {
      get: vi.fn(() => ({ later: true, favourite: false })),
      later: vi.fn(),
      favourite: vi.fn(),
    };
    ai = { launchArticles: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [ArticleControlsComponent],
      providers: [
        { provide: ArticleCollectionsService, useValue: collections },
        { provide: AiSearchLauncherService, useValue: ai },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ArticleControlsComponent);
    fixture.componentRef.setInput('articleKey', 'en:a1');
    fixture.detectChanges();
  });

  it('renders labeled ca-chip controls by default', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('ca-chip').length).toBe(2);
    expect(el.querySelectorAll('.icon-ctrl').length).toBe(0);
  });

  it('renders compact icon-only buttons with ARIA labels and wires actions when iconOnly is true', () => {
    fixture.componentRef.setInput('iconOnly', true);
    fixture.componentRef.setInput('reader', true);
    fixture.componentRef.setInput('title', 'Grace Alone');
    fixture.componentRef.setInput('articleUrl', 'https://example.com/a1');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('ca-chip').length).toBe(0);
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('.icon-ctrl'));
    expect(buttons.length).toBe(3);

    const laterBtn = buttons.find((b) => b.getAttribute('aria-label') === 'Read later');
    const favBtn = buttons.find((b) => b.getAttribute('aria-label') === 'Favourite');
    const askBtn = buttons.find((b) => b.getAttribute('aria-label') === 'Ask AI');

    expect(laterBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(favBtn?.getAttribute('aria-pressed')).toBe('false');

    laterBtn?.click();
    favBtn?.click();
    askBtn?.click();

    expect(collections.later).toHaveBeenCalledWith('en:a1');
    expect(collections.favourite).toHaveBeenCalledWith('en:a1');
    expect(ai.launchArticles).toHaveBeenCalledWith('Grace Alone', ['https://example.com/a1'], true);
  });
});
