import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef,
  inject, input, output, signal, viewChild,
} from '@angular/core';
import {
  ASK_AI_LANGUAGES, AiSearchLauncherService, AskAiContext,
} from '../../../core/services/ai-search-launcher.service';

@Component({
  selector: 'app-ask-ai-language-select',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label>
      {{ allowSource() ? 'Response language' : 'Reading language' }}
      <select [value]="selected()" (change)="selectedChange.emit($any($event.target).value)">
        <option value="" disabled [selected]="!selected()">Choose a language</option>
        @for (option of languages; track option.id) {
          @if (allowSource() || option.id !== 'source') {
            <option [value]="option.id" [selected]="option.id === selected()">{{ option.label }}</option>
          }
        }
      </select>
    </label>
  `,
  styles: [`
    label { display: grid; gap: .45rem; font-weight: 600; }
    select { width: 100%; min-height: 44px; padding: .65rem; font: inherit;
      color: inherit; background: var(--surface-elevated); border: 1px solid var(--surface-border); border-radius: .6rem; }
  `],
})
export class AskAiLanguageSelectComponent {
  readonly selected = input('');
  readonly allowSource = input(true);
  readonly selectedChange = output<string>();
  readonly languages = ASK_AI_LANGUAGES;
}

@Component({
  selector: 'app-ask-ai-first-language',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AskAiLanguageSelectComponent],
  template: `
    <dialog #dialog aria-labelledby="ask-ai-dialog-title" (cancel)="launcher.cancelFirstLanguage()">
      <h2 id="ask-ai-dialog-title">{{ launcher.pendingRead() ? 'Read video' : 'Ask AI' }}</h2>
      @if (launcher.pendingRead()) {
        <p>Choose the language you want to read in.</p>
      } @else {
        <p>Choose the language you’d like the answer in. You can change this later in Ask AI settings.</p>
      }
      <form (submit)="confirm($event)">
        <app-ask-ai-language-select [selected]="chosen()" [allowSource]="!launcher.pendingRead()"
          (selectedChange)="chosen.set($event)" />
        <footer>
          <button type="button" (click)="launcher.cancelFirstLanguage()">Cancel</button>
          <button class="primary" type="submit" [disabled]="!chosen()">{{ launcher.pendingRead() ? 'Read' : 'Continue' }}</button>
        </footer>
      </form>
    </dialog>
  `,
  styles: [`
    dialog { box-sizing: border-box; width: min(27rem, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem); padding: 1.35rem;
      border: 1px solid var(--surface-border); border-radius: 1rem; color: var(--on-surface); background: var(--surface-elevated); }
    dialog::backdrop { background: rgb(0 0 0 / 55%); backdrop-filter: blur(4px); }
    h2 { margin: 0; } p { margin: .5rem 0 1rem; color: var(--on-surface-muted); }
    footer { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: .5rem; margin-top: 1.25rem; }
    button { min-height: 44px; padding: .5rem .85rem; border-radius: .65rem; border: 1px solid var(--surface-border);
      color: inherit; background: var(--surface-variant); font: inherit; cursor: pointer; }
    .primary { background: var(--primary); color: var(--on-primary); }
    button:disabled { opacity: .55; cursor: default; }
  `],
})
export class AskAiFirstLanguageComponent implements AfterViewInit {
  readonly launcher = inject(AiSearchLauncherService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly chosen = signal('');

  ngAfterViewInit(): void {
    this.dialog().nativeElement.showModal();
  }

  confirm(event: Event): void {
    event.preventDefault();
    this.launcher.confirmFirstLanguage(this.chosen());
  }
}

@Component({
  selector: 'app-ask-ai-language-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AskAiFirstLanguageComponent],
  template: `@if (launcher.pendingContext()) { <app-ask-ai-first-language /> }`,
})
export class AskAiLanguageDialogComponent {
  readonly launcher = inject(AiSearchLauncherService);
}

@Component({
  selector: 'app-ask-ai-settings',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AskAiLanguageSelectComponent],
  template: `
    <main>
      <header>
        <h1>Ask AI settings</h1>
        <p>Choose a response language and level of detail. Changes save automatically on this browser.</p>
      </header>
      <app-ask-ai-language-select [selected]="launcher.preferences().language ?? ''"
        (selectedChange)="launcher.setLanguage($event)" />
      <div role="tablist" aria-label="Ask AI contexts" class="contexts" (keydown)="onTabsKeydown($event)">
        @for (item of contexts; track item.id) {
          <button type="button" role="tab" [id]="'ask-ai-tab-' + item.id" aria-controls="ask-ai-depth-panel"
            [attr.aria-selected]="activeContext() === item.id" [attr.tabindex]="activeContext() === item.id ? 0 : -1"
            (click)="activeContext.set(item.id)">{{ item.label }}</button>
        }
      </div>
      <section id="ask-ai-depth-panel" role="tabpanel" [attr.aria-labelledby]="'ask-ai-tab-' + activeContext()">
        <fieldset>
          <legend>Response depth</legend>
          <label><input type="radio" name="ask-ai-depth" [checked]="mode() === 'quick'"
            (change)="launcher.setMode(activeContext(), 'quick')" /> Quick summary</label>
          <label><input type="radio" name="ask-ai-depth" [checked]="mode() === 'detailed'"
            (change)="launcher.setMode(activeContext(), 'detailed')" /> Detailed</label>
        </fieldset>
      </section>
    </main>
  `,
  styles: [`
    main { box-sizing: border-box; max-width: 44rem; margin-inline: auto; padding: 1.25rem; color: var(--on-surface); }
    header { margin-bottom: 1.4rem; } h1 { margin: 0 0 .5rem; }
    p { color: var(--on-surface-muted); margin: 0; }
    .contexts { display: flex; flex-wrap: wrap; gap: .5rem; margin-block: 1.5rem 1rem; }
    button { min-height: 44px; padding: .5rem 1rem; border: 1px solid var(--surface-border);
      border-radius: 999px; color: inherit; background: var(--surface-variant); font: inherit; cursor: pointer; }
    button[aria-selected="true"] { background: var(--primary); color: var(--on-primary); }
    fieldset { padding: .75rem 1rem; border: 1px solid var(--surface-border); border-radius: .75rem; }
    fieldset label { display: flex; align-items: center; min-height: 44px; gap: .65rem; cursor: pointer; }
  `],
})
export class AskAiSettingsComponent {
  readonly launcher = inject(AiSearchLauncherService);
  readonly contexts: ReadonlyArray<{ id: AskAiContext; label: string }> = [
    { id: 'verse', label: 'Verse' }, { id: 'video', label: 'Videos' }, { id: 'moments', label: 'Moments' },
  ];
  readonly activeContext = signal<AskAiContext>('verse');

  onTabsKeydown(event: KeyboardEvent): void {
    const contexts = this.contexts;
    const active = contexts.findIndex((item) => item.id === this.activeContext());
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = (active + 1) % contexts.length;
        break;
      case 'ArrowLeft':
        next = (active + contexts.length - 1) % contexts.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = contexts.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const { id } = contexts[next];
    this.activeContext.set(id);
    (event.currentTarget as HTMLElement).querySelector<HTMLButtonElement>(`#ask-ai-tab-${id}`)?.focus();
  }

  mode() {
    return this.launcher.preferences().modes[this.activeContext()];
  }
}
