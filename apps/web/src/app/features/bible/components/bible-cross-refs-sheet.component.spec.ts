import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BibleService } from '../services/bible.service';
import { BibleCrossRefsSheetComponent } from './bible-cross-refs-sheet.component';

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('BibleCrossRefsSheetComponent', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function () {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close ??= function () {
      this.removeAttribute('open');
    };
  });
  const createComponent = async (overrides?: {
    loading?: boolean;
    error?: string | null;
    fetchChapterVerses?: ReturnType<typeof vi.fn>;
    bookNameForAbbrev?: (abbrev: string, bookNum?: number) => string;
  }) => {
    const crossRefsLoading = signal(overrides?.loading ?? false);
    const crossRefsError = signal<string | null>(overrides?.error ?? null);
    const retryCrossRefs = vi.fn().mockResolvedValue(undefined);
    const fetchChapterVerses =
      overrides?.fetchChapterVerses ?? vi.fn().mockResolvedValue([]);
    const bookNameForAbbrev =
      overrides?.bookNameForAbbrev ??
      ((abbrev: string, bookNum?: number) => {
        if (abbrev === 'JHN' || bookNum === 43) return 'John';
        if (abbrev === 'ROM' || bookNum === 45) return 'Romans';
        return abbrev;
      });

    await TestBed.configureTestingModule({
      imports: [BibleCrossRefsSheetComponent],
      providers: [
        {
          provide: BibleService,
          useValue: {
            version: signal('kjv'),
            crossRefsLoading,
            crossRefsError,
            retryCrossRefs,
            fetchChapterVerses,
            bookNameForAbbrev,
          },
        },
      ],
    }).compileComponents();

    const fixture: ComponentFixture<BibleCrossRefsSheetComponent> = TestBed.createComponent(
      BibleCrossRefsSheetComponent,
    );
    fixture.componentRef.setInput('referenceLabel', 'Genesis 1:1');
    return { fixture, component: fixture.componentInstance, retryCrossRefs, fetchChapterVerses };
  };

  it('shows empty state when refs list is empty', async () => {
    const { fixture } = await createComponent();
    fixture.componentRef.setInput('refs', []);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'No cross-references for this verse.',
    );
  });

  it('shows error state and triggers retry', async () => {
    const { fixture, component, retryCrossRefs } = await createComponent({
      error: 'Unable to load cross-references.',
    });
    fixture.componentRef.setInput('refs', []);
    fixture.detectChanges();

    const retried = vi.fn();
    component.retried.subscribe(retried);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Unable to load cross-references.');

    (el.querySelector('.retry-btn') as HTMLButtonElement).click();
    expect(retried).toHaveBeenCalledTimes(1);
    expect(retryCrossRefs).toHaveBeenCalledTimes(1);
  });

  it('renders localized full book names, resolves preview text, and emits jumpTo', async () => {
    const fetchChapterVerses = vi.fn().mockImplementation(async (_v: string, bookNum: number) => {
      if (bookNum === 43) {
        return [
          { verse: 1, text: 'In the beginning was the Word,' },
          { verse: 2, text: 'The same was in the beginning with God.' },
        ];
      }
      return [];
    });

    const { fixture, component } = await createComponent({ fetchChapterVerses });
    fixture.componentRef.setInput('refs', [
      { bt: 'JHN', c: 1, v: 1, e: 2 },
      { b: 45, bt: '', c: 5, v: 8 },
    ]);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const cards = el.querySelectorAll('.ref-card');
    expect(cards.length).toBe(2);
    expect(cards[0].textContent).toContain('John 1:1-2');
    expect(cards[0].textContent).toContain('1. In the beginning was the Word,');
    expect(cards[1].textContent).toContain('Romans 5:8');
    expect(cards[1].textContent).toContain('Text not available in this translation');

    const jumped = vi.fn();
    component.jumpTo.subscribe(jumped);
    (cards[1] as HTMLButtonElement).click();
    expect(jumped).toHaveBeenCalledWith({ abbrev: 'ROM', chapter: 5, verse: 8 });
  });
});
