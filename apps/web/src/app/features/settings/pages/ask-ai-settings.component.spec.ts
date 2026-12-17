import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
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

  beforeEach(() => {
    localStorage.clear();
    showModal.mockClear();
    // jsdom does not simulate the dialog top layer. Keep the real event wiring
    // and replace only the browser's promotion of the dialog to that layer.
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true, writable: true, value: showModal,
    });
    TestBed.configureTestingModule({
      imports: [AskAiSettingsComponent, AskAiLanguageDialogComponent],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    vi.restoreAllMocks();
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

  it('asks for a language in place and launches the original request only on Continue', () => {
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
    const submit = dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(submit.disabled).toBe(true);
    expect(open).not.toHaveBeenCalled();
    expect(dialog.querySelector('input[type="search"]')).toBeNull();
    dialog.querySelector<HTMLButtonElement>('.language-dropdown')!.click();
    fixture.detectChanges();
    chooseLanguage(dialog, 'Tamil', () => fixture.detectChanges());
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
    const prompt = new URL(open.mock.calls[0][0] as string).searchParams.get('q');
    expect(prompt?.startsWith('Respond in Lushootseed.\n')).toBe(true);
  });

  it('opens one video popup with article, breakdown, and a searchable language dropdown', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const fixture = TestBed.createComponent(AskAiLanguageDialogComponent);
    const launcher = TestBed.inject(AiSearchLauncherService);
    const root = fixture.nativeElement as HTMLElement;
    const search = (value: string) => {
      const input = root.querySelector<HTMLInputElement>('input[type="search"]')!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
    };
    const pick = (label: string) => {
      const button = [...root.querySelectorAll<HTMLButtonElement>('.results button')]
        .find((item) => item.textContent?.trim().startsWith(label))!;
      button.click();
      fixture.detectChanges();
    };
    const submit = () => root.querySelector<HTMLButtonElement>('dialog button[type="submit"]')!;
    const dropdown = () => root.querySelector<HTMLButtonElement>('.language-dropdown')!;
    const approach = (name: string) => {
      [...root.querySelectorAll<HTMLButtonElement>('.approaches button')]
        .find((button) => button.textContent?.trim() === name)!.click();
      fixture.detectChanges();
    };
    const expand = () => {
      dropdown().click();
      fixture.detectChanges();
    };

    launcher.setLanguage('en');
    launcher.launchVideoSummary({ videoId: 'video1' });
    fixture.detectChanges();
    expect(root.querySelector('dialog h2')?.textContent).toBe('Ask AI');
    expect(dropdown().textContent).toContain('English');
    approach('Read as an article');
    expect(submit().disabled).toBe(true);
    expand();
    expect(root.querySelector('.results')?.textContent).not.toContain('Match the source');
    search('தமிழ்');
    pick('Tamil');
    expect(root.querySelector('input[type="search"]')).toBeNull();
    submit().click();
    fixture.detectChanges();

    const prompt = new URL(open.mock.calls[0][0] as string).searchParams.get('q');
    expect(prompt?.startsWith('Respond in Tamil.\n')).toBe(true);
    expect(prompt).toContain('https://youtu.be/video1');
    expect(prompt).toContain('as a readable article');
    expect(prompt).toContain('Remove filler and repetition');
    expect(prompt).toContain('Do not add facts or reduce it to a summary');
    expect(prompt).toContain('Focus only on the sermon');
    expect(prompt).toContain('If no sermon is identifiable or accessible, say so');
    expect(prompt).not.toContain('Recall Q&A');
    expect(launcher.preferences().language).toBe('en');
    expect(launcher.pendingContext()).toBeNull();

    launcher.launchVideoSummary({ videoId: 'video2' });
    fixture.detectChanges();
    approach('Read as an article');
    expect(dropdown().textContent).toContain('Tamil');
    approach('Break it down for me');
    expect(dropdown().textContent).toContain('English');
    approach('Read as an article');
    expand();
    expect(root.querySelector('.results button')?.textContent).toContain('Tamil');
    search('Lushootseed');
    pick('Use “Lushootseed”');
    submit().click();
    fixture.detectChanges();
    expect(new AiSearchLauncherService().recentReadingLanguages()).toEqual(['Lushootseed', 'Tamil']);
    expect(new URL(open.mock.calls[1][0] as string).searchParams.get('q'))
      .toContain('Respond in Lushootseed.\n');

    launcher.launchVideoSummary({ videoId: 'video3' });
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('dialog footer button[type="button"]')!.click();
    fixture.detectChanges();
    expect(open).toHaveBeenCalledTimes(2);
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
