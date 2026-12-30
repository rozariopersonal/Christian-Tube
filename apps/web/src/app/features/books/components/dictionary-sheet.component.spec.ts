import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DictionaryEntry,
  DictionaryService,
  GlossaryEntry,
} from '../../../core/services/dictionary.service';
import { DictionarySheetComponent } from './dictionary-sheet.component';

describe('DictionarySheetComponent', () => {
  let lookupMock: ReturnType<typeof vi.fn>;

  const sampleEntry: DictionaryEntry = {
    word: 'agape',
    phonetic: '/ˈæɡ.ə.peɪ/',
    transliteration: 'agapē',
    strongs: 'G26',
    audioUrl: 'https://example.com/agape.mp3',
    language: 'en',
    source: 'Free Dictionary',
    meanings: [
      {
        partOfSpeech: 'noun',
        definitions: [
          {
            definition: 'Selfless, sacrificial love.',
            example: 'Agape love seeks the good of others.',
          },
        ],
      },
    ],
  };

  beforeEach(async () => {
    if (typeof HTMLDialogElement !== 'undefined') {
      HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
        this.setAttribute('open', '');
      };
      HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
        this.removeAttribute('open');
      };
    }

    lookupMock = vi.fn().mockResolvedValue(sampleEntry);

    await TestBed.configureTestingModule({
      imports: [DictionarySheetComponent],
      providers: [
        {
          provide: DictionaryService,
          useValue: { lookup: lookupMock },
        },
      ],
    }).compileComponents();
  });

  it('renders loading state before lookup resolves', () => {
    let resolveFn!: (v: DictionaryEntry) => void;
    lookupMock.mockReturnValue(
      new Promise<DictionaryEntry>((resolve) => {
        resolveFn = resolve;
      }),
    );

    const fixture = TestBed.createComponent(DictionarySheetComponent);
    fixture.componentRef.setInput('word', 'agape');
    fixture.detectChanges();

    const status = fixture.nativeElement.querySelector('[role="status"]');
    expect(status?.textContent).toContain('Looking up "agape"');

    resolveFn(sampleEntry);
  });

  it('renders entry details, Strongs badge, source, and fallback notice', async () => {
    lookupMock.mockResolvedValue({
      ...sampleEntry,
      usedFallback: true,
      fallbackFrom: 'ta',
      matchedHeadword: 'agapao',
    });

    const fixture = TestBed.createComponent(DictionarySheetComponent);
    fixture.componentRef.setInput('word', 'agape');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('agape');
    expect(text).toContain('G26');
    expect(text).toContain('Free Dictionary');
    expect(text).toContain('Selfless, sacrificial love.');
    expect(text).toContain('Showing English fallback');
    expect(text).toContain('Matched root form:');
    expect(text).toContain('agapao');

    const listenBtn = fixture.nativeElement.querySelector(
      'button[aria-label="Listen to pronunciation of agape"]',
    );
    expect(listenBtn).toBeTruthy();
  });

  it('renders error state with Retry button that re-runs lookup', async () => {
    lookupMock.mockRejectedValueOnce(new Error('Network unavailable'));

    const fixture = TestBed.createComponent(DictionarySheetComponent);
    fixture.componentRef.setInput('word', 'grace');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const alert = fixture.nativeElement.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Network unavailable');

    lookupMock.mockResolvedValueOnce(sampleEntry);
    const retryBtn = fixture.nativeElement.querySelector(
      '.retry-btn button',
    ) as HTMLButtonElement;
    retryBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(lookupMock).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.textContent).toContain(
      'Selfless, sacrificial love.',
    );
  });

  it('switches language and re-runs lookup with selected code', async () => {
    const fixture = TestBed.createComponent(DictionarySheetComponent);
    fixture.componentRef.setInput('word', 'அன்பு');
    fixture.detectChanges();
    await fixture.whenStable();

    const taBtn = fixture.nativeElement.querySelector(
      'button[aria-label="Look up in Tamil"]',
    ) as HTMLButtonElement;
    taBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(taBtn.getAttribute('aria-pressed')).toBe('true');
    expect(lookupMock).toHaveBeenLastCalledWith('அன்பு', { langCode: 'ta' });
  });

  it('supports inline search submission for a new word', async () => {
    const fixture = TestBed.createComponent(DictionarySheetComponent);
    fixture.componentRef.setInput('word', 'agape');
    fixture.detectChanges();
    await fixture.whenStable();

    const toggle = fixture.nativeElement.querySelector(
      '.search-toggle',
    ) as HTMLButtonElement;
    toggle.click();
    fixture.detectChanges();

    const inputEl = fixture.nativeElement.querySelector(
      '.search-input',
    ) as HTMLInputElement;
    inputEl.value = 'mercy';
    inputEl.dispatchEvent(new Event('input'));

    const form = fixture.nativeElement.querySelector(
      'form[role="search"]',
    ) as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    expect(lookupMock).toHaveBeenLastCalledWith('mercy', { langCode: 'auto' });
  });

  it('renders structured GlossaryEntry with Strongs, original lemma, definitions, and examples', () => {
    const glossary: GlossaryEntry = {
      id: 'g-agape',
      headword: 'அன்பு',
      transliteration: 'anbu',
      pos: 'noun',
      glossEn: 'Unconditional love',
      definitionTa: 'சுயநலமற்ற தெய்வீக அன்பு.',
      definitionEn: 'Selfless, covenantal love.',
      originalLang: 'Greek',
      originalLemma: 'ἀγάπη',
      originalTranslit: 'agapē',
      strongs: 'g26',
      modernEquivalents: ['கருணை', 'பாசம்'],
      examples: [
        {
          sentenceTa: 'தேவன் அன்பாகவே இருக்கிறார்.',
          sentenceEn: 'God is love.',
        },
      ],
      notes: 'Used throughout the New Testament.',
    };

    const fixture = TestBed.createComponent(DictionarySheetComponent);
    fixture.componentRef.setInput('word', 'அன்பு');
    fixture.componentRef.setInput('glossaryEntry', glossary);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('G26');
    expect(text).toContain('பெயர்ச்சொல்');
    expect(text).toContain('ἀγάπη');
    expect(text).toContain('Unconditional love');
    expect(text).toContain('சுயநலமற்ற தெய்வீக அன்பு.');
    expect(text).toContain('Selfless, covenantal love.');
    expect(text).toContain('கருணை');
    expect(text).toContain('God is love.');
    expect(text).toContain('Used throughout the New Testament.');
    expect(lookupMock).not.toHaveBeenCalled();
  });
});
