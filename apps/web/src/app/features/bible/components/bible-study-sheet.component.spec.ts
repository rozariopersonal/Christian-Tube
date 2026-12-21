import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { StudyTerm } from '../models/bible.model';
import { BibleService } from '../services/bible.service';
import { BibleStudySheetComponent } from './bible-study-sheet.component';

describe('BibleStudySheetComponent', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function () {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close ??= function () {
      this.removeAttribute('open');
    };
  });
  let fixture: ComponentFixture<BibleStudySheetComponent>;
  let component: BibleStudySheetComponent;
  const studyLoading = signal(false);
  const studyError = signal<string | null>(null);
  const retryStudy = vi.fn().mockResolvedValue(undefined);
  const fetchChapterVerses = vi.fn().mockResolvedValue([
    { verse: 1, text: 'In the beginning was the Word.' },
  ]);

  beforeEach(async () => {
    studyLoading.set(false);
    studyError.set(null);
    retryStudy.mockReset();
    fetchChapterVerses.mockClear();

    await TestBed.configureTestingModule({
      imports: [BibleStudySheetComponent],
      providers: [
        {
          provide: BibleService,
          useValue: {
            studyLoading,
            studyError,
            retryStudy,
            version: () => 'kjv',
            bookNameForAbbrev: (abbrev: string) => (abbrev === 'JHN' ? 'John' : abbrev),
            fetchChapterVerses,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BibleStudySheetComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('verseNumber', 16);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows empty state when no study terms are available', () => {
    fixture.componentRef.setInput('terms', []);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('No study concepts available for this verse.');
  });

  it('shows loading and error states with retry action', () => {
    fixture.componentRef.setInput('terms', []);
    studyLoading.set(true);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Loading study concepts...');

    studyLoading.set(false);
    studyError.set('Unable to load study notes.');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Unable to load study notes.');

    const retried = vi.fn();
    component.retried.subscribe(retried);
    (el.querySelector('.retry-btn') as HTMLButtonElement).click();
    expect(retried).toHaveBeenCalledTimes(1);
    expect(retryStudy).toHaveBeenCalledTimes(1);
  });

  it('renders original-language header with RTL direction for Hebrew and auto-expands single concept', () => {
    const terms: StudyTerm[] = [
      {
        concept_name: 'Beginning',
        definition: 'The first point in time or origin.',
        biblical_meaning: 'Points to the sovereign initiation of creation.',
        historical_context: 'Ancient Near Eastern cosmogony contrast.',
        cultural_context: 'Covenantal opening framing.',
        surface_forms: ['In the beginning'],
        citations: ['John 1:1'],
        original_language: {
          lemma: 'רֵאשִׁית',
          strongs: 'H7225',
          transliteration: 'reshit',
          lexical_meaning: 'first, chief, beginning',
        },
      },
    ];
    fixture.componentRef.setInput('terms', terms);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const lemma = el.querySelector('.orig-lemma');
    expect(lemma?.getAttribute('dir')).toBe('rtl');
    expect(lemma?.textContent?.trim()).toBe('רֵאשִׁית');
    expect(el.querySelector('.orig-badge')?.textContent?.trim()).toBe('H7225 · reshit');
    expect(el.textContent).toContain('The first point in time or origin.');
    expect(el.textContent).toContain('Beginning');
    expect(el.textContent).toContain('In the beginning');

    const toggle = el.querySelector('.deep-dive-toggle') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(el.textContent).toContain('Points to the sovereign initiation of creation.');
    expect(el.textContent).toContain('Covenantal opening framing.');

    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('.deep-dive-panel')).toBeNull();
  });

  it('copies concept text to clipboard and displays copied state', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    fixture.componentRef.setInput('terms', [
      {
        concept_name: 'Agape',
        definition: 'Self-giving covenant love.',
        original_language: { lemma: 'ἀγάπη', strongs: 'G26', transliteration: 'agape' },
      },
    ]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.orig-lemma')?.getAttribute('dir')).toBe('ltr');
    const copyBtn = el.querySelector('.copy-btn') as HTMLButtonElement;
    copyBtn.click();
    fixture.detectChanges();

    expect(writeText).toHaveBeenCalledWith('Agape: Self-giving covenant love.');
    expect(copyBtn.textContent).toContain('Copied');
  });

  it('switches to References (N) tab, resolves previews, and emits jumpToCrossRef', async () => {
    fixture.componentRef.setInput('terms', []);
    fixture.componentRef.setInput('crossRefs', [{ b: 43, bt: 'JHN', c: 1, v: 1 }]);
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const refsTab = el.querySelector('#study-tab-references') as HTMLButtonElement;
    expect(refsTab.textContent?.trim()).toBe('References (1)');

    const jumpSpy = vi.fn();
    component.jumpToCrossRef.subscribe(jumpSpy);

    refsTab.click();
    fixture.detectChanges();

    expect(el.textContent).toContain('John 1:1');
    expect(el.textContent).toContain('In the beginning was the Word.');

    (el.querySelector('.ref-card') as HTMLButtonElement).click();
    expect(jumpSpy).toHaveBeenCalledWith({ abbrev: 'JHN', chapter: 1, verse: 1 });
  });

  it('shows empty state on References tab when there are no cross-references', () => {
    fixture.componentRef.setInput('terms', []);
    fixture.componentRef.setInput('crossRefs', []);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('#study-tab-references') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el.textContent).toContain('No cross-references for this verse.');
  });
});
