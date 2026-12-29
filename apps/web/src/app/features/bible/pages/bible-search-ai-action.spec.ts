import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { BibleService } from '../services/bible.service';
import { BibleSearchPageComponent } from './bible-search.component';

describe('Bible search AI action', () => {
  it('launches analysis with the submitted question and displayed references', async () => {
    const launchBibleSearch = vi.fn();
    await TestBed.configureTestingModule({
      imports: [BibleSearchPageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } },
        { provide: AiSearchLauncherService, useValue: { launchBibleSearch } },
        { provide: BibleService, useValue: {
          books: () => [{ bookNumber: 1, name: 'Genesis' }],
          bookNumber: () => 1, chapter: () => 1, version: () => 'kjv',
        } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(BibleSearchPageComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Ask AI about these verses');
    fixture.componentInstance.activeQuery.set('What does God expect?');
    fixture.componentInstance.results.set([
      { bookNumber: 33, bookName: 'Micah', chapter: 6, verse: 8, text: 'What does the Lord require?' },
      { bookNumber: 5, bookName: 'Deuteronomy', chapter: 10, verse: 12, endVerse: 13,
        reference: 'Deuteronomy 10:12-13', text: 'What does the Lord require?' },
    ]);
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.search-ai-action button');
    expect(button.textContent).toContain('Ask AI about these verses');
    button.click();
    expect(launchBibleSearch).toHaveBeenCalledWith({
      userQuery: 'What does God expect?',
      references: ['Micah 6:8', 'Deuteronomy 10:12-13'],
    });
  });
});
