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

  it('shares one language across contexts and remembers each response-depth choice', () => {
    const fixture = TestBed.createComponent(AskAiSettingsComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('h1')?.textContent).toBe('Ask AI settings');
    const languageButton = root.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    expect(languageButton.textContent).toContain('Choose a language');
    languageButton.click();
    fixture.detectChanges();
    chooseLanguage(root, 'Tamil', () => fixture.detectChanges());

    const contexts = root.querySelectorAll<HTMLButtonElement>('.contexts button');
    expect(Array.from(contexts, (item) => item.textContent?.trim())).toEqual(['Verse', 'Videos', 'Moments']);
    const depth = () => root.querySelectorAll<HTMLInputElement>('input[name="ask-ai-depth"]');
    expect(depth()[1].checked).toBe(true);
    depth()[0].click();
    fixture.detectChanges();
    expect(depth()[0].checked).toBe(true);

    const press = (tab: HTMLButtonElement, key: string) => {
      tab.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };
    contexts[0].focus();
    press(contexts[0], 'Tab');
    expect(contexts[0].getAttribute('aria-selected')).toBe('true');
    press(contexts[0], 'ArrowLeft');
    expect(contexts[2].getAttribute('aria-selected')).toBe('true');
    press(contexts[2], 'Home');
    expect(contexts[0].getAttribute('aria-selected')).toBe('true');
    press(contexts[0], 'ArrowRight');
    expect(contexts[1].getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(contexts[1]);
    expect(languageButton.textContent).toContain('Tamil');
    expect(depth()[1].checked).toBe(true);
    depth()[0].click();
    fixture.detectChanges();
    press(contexts[1], 'End');
    expect(contexts[2].getAttribute('aria-selected')).toBe('true');
    expect(depth()[1].checked).toBe(true);

    contexts[0].click();
    fixture.detectChanges();
    expect(depth()[0].checked).toBe(true);
    depth()[1].click();
    fixture.detectChanges();

    const restored = new AiSearchLauncherService();
    expect(restored.preferences()).toEqual({
      language: 'ta',
      modes: { verse: 'detailed', video: 'quick', moments: 'detailed' },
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
    expect(launcher.preferences().language).toBe('ta');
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
      .toEqual(['Read as article', 'Give me detailed analysis']);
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
    expect(launcher.preferences().language).toBe('ta');

    launcher.launchVideoSummary({ videoId: 'video2' });
    fixture.detectChanges();
    expect(chip().textContent).toContain('Tamil');
    actions()[1].click();
    fixture.detectChanges();
    const detail = new URL(open.mock.calls[1][0] as string).searchParams.get('q');
    expect(detail?.startsWith('Respond in Tamil.\n')).toBe(true);
    expect(detail).toContain('Recall Q&A');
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
});
