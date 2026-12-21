import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ContentPreferencesService } from '../../../core/services/content-preferences.service';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import {
  AskAiLanguageDialogComponent,
  AskAiSettingsComponent,
} from './ask-ai-settings.component';

function chooseLanguage(root: HTMLElement, name: string, detectChanges: () => void) {
  const search = root.querySelector<HTMLInputElement>('input[type="search"]')!;
  if (name !== 'Match the source') {
    search.value = name;
    search.dispatchEvent(new Event('input', { bubbles: true }));
    detectChanges();
  }
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('.results button')];
  const button = buttons.find((item) => item.textContent?.trim().startsWith(name))
    ?? buttons.find((item) => item.textContent?.trim() === `Use “${name}”`);
  button!.click();
  detectChanges();
}

describe('Ask AI settings and first-use dialog', () => {
  const nativeShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
  const showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
  const nativeClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');

  beforeEach(() => {
    localStorage.clear();
    showModal.mockClear();
    // jsdom does not simulate the dialog top layer. Keep the real event wiring
    // and replace only the browser's promotion of the dialog to that layer.
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true, writable: true, value: showModal,
    });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true, writable: true,
      value: function (this: HTMLDialogElement) { this.open = false; },
    });
    TestBed.configureTestingModule({
      imports: [AskAiSettingsComponent, AskAiLanguageDialogComponent],
      providers: [{ provide: ContentPreferencesService, useValue: { preferredLanguages: () => ['ta', 'en', 'ml'] } }],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    vi.restoreAllMocks();
    if (nativeClose) Object.defineProperty(HTMLDialogElement.prototype, 'close', nativeClose);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
    if (nativeShowModal) {
      Object.defineProperty(HTMLDialogElement.prototype, 'showModal', nativeShowModal);
    } else {
      Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    }
  });

  it('shows Verse and Moments cards together and remembers each response-depth choice', () => {
    const fixture = TestBed.createComponent(AskAiSettingsComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('h1')?.textContent).toBe('Ask AI settings');
    const languageButton = root.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    expect(languageButton.textContent).toContain('Choose a language');
    languageButton.click();
    fixture.detectChanges();
    chooseLanguage(root, 'Tamil', () => fixture.detectChanges());

    const cards = [...root.querySelectorAll<HTMLElement>('.cards .card')];
    expect(cards.map((card) => card.querySelector('h2')?.textContent?.trim())).toEqual(['Verse', 'Moments']);
    expect(cards[0].textContent).toContain('Bible study guide');
    expect(cards[1].textContent).toContain('Answer from matched moments');
    expect(cards[0].querySelector('.depth-description')?.textContent?.trim())
      .toBe('A fuller explanation with context and references.');
    expect(cards[1].querySelector('.depth-description')?.textContent?.trim())
      .toBe('A fuller explanation with context and references.');

    const verseDepth = () => cards[0].querySelectorAll<HTMLInputElement>('input[type="radio"]');
    const momentsDepth = () => cards[1].querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect(verseDepth()[1].checked).toBe(true);
    expect(momentsDepth()[1].checked).toBe(true);

    verseDepth()[0].click();
    fixture.detectChanges();
    expect(verseDepth()[0].checked).toBe(true);
    expect(cards[0].querySelector('.depth-description')?.textContent?.trim())
      .toBe('A brief answer in a few points.');
    expect(momentsDepth()[1].checked).toBe(true);

    momentsDepth()[0].click();
    fixture.detectChanges();
    expect(momentsDepth()[0].checked).toBe(true);
    expect(cards[1].querySelector('.depth-description')?.textContent?.trim())
      .toBe('A brief answer in a few points.');

    expect(languageButton.textContent).toContain('Tamil');

    const restored = new AiSearchLauncherService();
    expect(restored.preferences()).toEqual({
      language: 'ta',
      modes: { verse: 'quick', video: 'detailed', moments: 'quick' },
    });
  });

  it('requires a language on first video use and launches the original request only on an action', () => {
    TestBed.overrideProvider(ContentPreferencesService, { useValue: { preferredLanguages: () => [] } });
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const fixture = TestBed.createComponent(AskAiLanguageDialogComponent);
    const launcher = TestBed.inject(AiSearchLauncherService);
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    expect(root.querySelector('dialog')).toBeNull();

    launcher.launchVideoSummary({ videoId: 'video1', title: 'Faith' });
    fixture.detectChanges();
    const dialog = root.querySelector('dialog')!;
    expect(showModal).toHaveBeenCalledOnce();
    expect(dialog.open).toBe(true);
    const submit = dialog.querySelectorAll<HTMLButtonElement>('.actions button')[1];
    expect(submit.disabled).toBe(true);
    expect(open).not.toHaveBeenCalled();
    expect(dialog.querySelector('input[type="search"]')).toBeNull();
    dialog.querySelector<HTMLButtonElement>('.language-chip')!.click();
    fixture.detectChanges();
    chooseLanguage(root, 'Tamil', () => fixture.detectChanges());
    expect(submit.disabled).toBe(false);
    submit.click();
    fixture.detectChanges();

    expect(root.querySelector('dialog')).toBeNull();
    expect(open).toHaveBeenCalledOnce();
    expect(open.mock.calls[0].slice(1)).toEqual(['_blank', 'noopener,noreferrer']);
    const prompt = new URL(open.mock.calls[0][0] as string).searchParams.get('q');
    expect(prompt?.startsWith('Respond in Tamil.\n')).toBe(true);
    expect(prompt).toContain('https://youtu.be/video1');
    expect(prompt).toContain('Focus only on the sermon');
    expect(prompt).toContain('Recall Q&A');
    expect(launcher.videoLanguageSelection()).toBe('Tamil');
    expect(launcher.preferences().language).toBeNull();
  });

  it('saves a custom Ask AI language in Settings without changing Read history', () => {
    const fixture = TestBed.createComponent(AskAiSettingsComponent);
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
    fixture.detectChanges();
    chooseLanguage(root, 'Lushootseed', () => fixture.detectChanges());
    const service = new AiSearchLauncherService();
    expect(service.askLanguageSelection()).toBe('Lushootseed');
    expect(service.recentAskLanguages()).toEqual(['Lushootseed']);
    expect(service.recentReadingLanguages()).toEqual([]);
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    service.launchBibleStudy({ reference: 'John 3:16' });
    expect(open).not.toHaveBeenCalled();
    service.confirmFirstLanguage(service.askLanguageSelection());
    const prompt = new URL(open.mock.calls[0][0] as string).searchParams.get('q');
    expect(prompt?.startsWith('Respond in Lushootseed.\n')).toBe(true);
  });

  it('uses a separate language picker and runs the selected video action directly', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const fixture = TestBed.createComponent(AskAiLanguageDialogComponent);
    const launcher = TestBed.inject(AiSearchLauncherService);
    const root = fixture.nativeElement as HTMLElement;
    const chip = () => root.querySelector<HTMLButtonElement>('.language-chip')!;
    const actions = () => [...root.querySelectorAll<HTMLButtonElement>('.actions button')];
    launcher.setLanguage('en');
    launcher.setMode('video', 'quick');
    launcher.launchVideoSummary({ videoId: 'video1' });
    fixture.detectChanges();
    expect(chip().textContent).toContain('English');
    expect(actions().map((button) => button.textContent?.trim()))
      .toEqual(['Read full message', 'Give me detailed analysis']);
    expect(root.querySelector('.picker[open]')).toBeNull();

    const originalAction = actions()[0];
    chip().click();
    fixture.detectChanges();
    const picker = root.querySelector<HTMLDialogElement>('.picker[open]')!;
    expect(picker).not.toBeNull();
    expect([...picker.querySelectorAll('.results button')].slice(0, 3).map((b) => b.textContent?.trim().split(/\s/)[0]))
      .toEqual(['English', 'Tamil', 'Malayalam']);
    picker.dispatchEvent(new Event('cancel', { cancelable: true }));
    fixture.detectChanges();
    expect(root.querySelector('.picker[open]')).toBeNull();
    expect(actions()[0]).toBe(originalAction);
    expect(open).not.toHaveBeenCalled();

    chip().click();
    fixture.detectChanges();
    const list = root.querySelector<HTMLElement>('.picker[open] .results')!;
    list.scrollTop = 150;
    const search = root.querySelector<HTMLInputElement>('.picker[open] input')!;
    search.value = 'Tamil';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(list.scrollTop).toBe(0);
    chooseLanguage(root, 'Tamil', () => fixture.detectChanges());
    expect(chip().textContent).toContain('Tamil');
    expect(root.querySelector('.picker[open]')).toBeNull();
    actions()[0].click();
    fixture.detectChanges();
    const article = new URL(open.mock.calls[0][0] as string).searchParams.get('q');
    expect(article?.startsWith('Respond in Tamil.\n')).toBe(true);
    expect(article).toContain('https://youtu.be/video1');
    expect(article).toContain('as a readable article');
    expect(article).toContain('Use only this video’s transcript');
    expect(article).toContain('If the transcript is unavailable');
    expect(article).not.toContain('Use verifiable books');
    expect(article).not.toContain('Recall Q&A');
    expect(launcher.videoLanguageSelection()).toBe('Tamil');
    expect(launcher.preferences().language).toBe('en');

    launcher.launchVideoSummary({ videoId: 'video2' });
    fixture.detectChanges();
    expect(chip().textContent).toContain('Tamil');
    actions()[1].click();
    fixture.detectChanges();
    const detail = new URL(open.mock.calls[1][0] as string).searchParams.get('q');
    expect(detail?.startsWith('Respond in Tamil.\n')).toBe(true);
    expect(detail).toContain('3–5 concise bullet points');
    expect(detail).not.toContain('Recall Q&A');
    expect(launcher.preferences().modes.video).toBe('quick');

    launcher.launchVideoSummary({ videoId: 'video3' });
    fixture.detectChanges();
    chip().click();
    fixture.detectChanges();
    chooseLanguage(root, 'Lushootseed', () => fixture.detectChanges());
    actions()[0].click();
    fixture.detectChanges();
    expect(new AiSearchLauncherService().recentReadingLanguages()).toEqual(['Lushootseed', 'Tamil']);
    expect(open).toHaveBeenCalledTimes(3);
  });

  it('shows the saved language before verse and moment requests, and updates it on choice', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const fixture = TestBed.createComponent(AskAiLanguageDialogComponent);
    const launcher = TestBed.inject(AiSearchLauncherService);
    const root = fixture.nativeElement as HTMLElement;
    const label = () => root.querySelector('.response-language strong')?.textContent?.trim();

    launcher.setLanguage('ta');
    launcher.launchBibleStudy({ reference: 'John 3:16' });
    fixture.detectChanges();
    expect(label()).toBe('Tamil');
    expect(open).not.toHaveBeenCalled();
    chooseLanguage(root, 'English', () => fixture.detectChanges());
    expect(label()).toBe('English');
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
    expect(new URL(open.mock.calls[0][0] as string).searchParams.get('q'))
      .toContain('Respond in English.');

    launcher.setLanguage('source');
    launcher.launchMomentsSummary({ userQuery: 'Hope', moments: [] });
    fixture.detectChanges();
    expect(label()).toBe('Match the source');
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape or Cancel without launching or storing a language', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const fixture = TestBed.createComponent(AskAiLanguageDialogComponent);
    const launcher = TestBed.inject(AiSearchLauncherService);
    const root = fixture.nativeElement as HTMLElement;

    launcher.launchBibleStudy({ reference: 'John 3:16' });
    fixture.detectChanges();
    root.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }));
    fixture.detectChanges();
    expect(root.querySelector('dialog')).toBeNull();

    launcher.launchMomentsSummary({ userQuery: 'Hope', moments: [] });
    fixture.detectChanges();
    chooseLanguage(root, 'Match the source', () => fixture.detectChanges());
    root.querySelector<HTMLButtonElement>('dialog footer button[type="button"]')!.click();
    fixture.detectChanges();

    expect(root.querySelector('dialog')).toBeNull();
    expect(launcher.preferences().language).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });

  it('shows save feedback, resets to defaults, and previews/copies sample prompts', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    const fixture = TestBed.createComponent(AskAiSettingsComponent);
    const launcher = TestBed.inject(AiSearchLauncherService);
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();

    // Verify accessibility links
    const langBtn = root.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    expect(langBtn.getAttribute('aria-controls')).toBe('ask-ai-language-picker-panel');
    const firstFieldset = root.querySelector('fieldset')!;
    const describedById = firstFieldset.getAttribute('aria-describedby')!;
    expect(root.querySelector(`#${describedById}`)?.classList.contains('depth-description')).toBe(true);

    // Change language and detail, assert live status feedback
    langBtn.click();
    fixture.detectChanges();
    chooseLanguage(root, 'Tamil', () => fixture.detectChanges());
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Saved response language: Tamil.');

    const verseQuickRadio = root.querySelectorAll<HTMLInputElement>('.cards .card input[type="radio"]')[0];
    verseQuickRadio.click();
    fixture.detectChanges();
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Saved Verse detail: Quick summary.');

    // Preview prompt shows Tamil quick summary prompt
    const verseActions = root.querySelectorAll<HTMLButtonElement>('.cards .card .card-actions button');
    verseActions[0].click();
    fixture.detectChanges();
    const preview = root.querySelector('.prompt-preview');
    expect(preview?.textContent).toContain('Respond in Tamil.');
    expect(preview?.textContent).toContain('3–5 concise bullet points');

    // Copy sample prompt writes to clipboard and shows confirmation
    verseActions[1].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(writeText).toHaveBeenCalledOnce();
    expect(writeText.mock.calls[0][0]).toContain('Respond in Tamil.');
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Sample prompt copied');

    // Clipboard failure shows error status
    writeText.mockRejectedValueOnce(new Error('denied'));
    verseActions[1].click();
    await fixture.whenStable();
    fixture.detectChanges();
    const status = root.querySelector('[role="status"]')!;
    expect(status.classList.contains('error')).toBe(true);
    expect(status.textContent).toContain('Unable to copy prompt');

    // Reset to defaults restores source language and detailed mode
    const resetBtn = root.querySelector<HTMLButtonElement>('.reset-btn')!;
    resetBtn.click();
    fixture.detectChanges();
    expect(launcher.preferences().language).toBe('source');
    expect(launcher.preferences().modes).toEqual({
      verse: 'detailed',
      video: 'detailed',
      moments: 'detailed',
    });
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Reset Ask AI settings to defaults.');
  });

  it('reads ?tab= query param on init and changes', async () => {
    const { ActivatedRoute, convertToParamMap } = await import('@angular/router');
    const { BehaviorSubject } = await import('rxjs');

    const queryParams$ = new BehaviorSubject(convertToParamMap({ tab: 'moments' }));
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [AskAiSettingsComponent],
      providers: [
        { provide: ContentPreferencesService, useValue: { preferredLanguages: () => ['en'] } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: queryParams$.value },
            queryParamMap: queryParams$.asObservable(),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(AskAiSettingsComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(fixture.componentInstance.activeTab()).toBe('moments');
    expect(root.querySelector('[data-tab="moments"]')?.classList.contains('active-tab')).toBe(true);
    expect(root.querySelector('[data-tab="verse"]')?.classList.contains('active-tab')).toBe(false);

    queryParams$.next(convertToParamMap({ tab: 'verse' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.activeTab()).toBe('verse');
    expect(root.querySelector('[data-tab="verse"]')?.classList.contains('active-tab')).toBe(true);

    queryParams$.next(convertToParamMap({ tab: 'unknown' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.activeTab()).toBeNull();
  });
});
