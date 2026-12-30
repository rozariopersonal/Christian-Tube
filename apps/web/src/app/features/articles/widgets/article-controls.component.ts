import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CaChipComponent } from '../../../shared/ui/primitives/ca-chip.component';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { ArticleCollectionsService } from '../services/article-collections.service';

@Component({
  selector: 'app-article-controls', standalone: true, imports: [CaChipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="controls" [class.reader]="reader()" [class.icon-only]="iconOnly()" role="group" aria-label="Article actions">
      @if (iconOnly()) {
        <button
          type="button"
          class="icon-ctrl"
          [class.is-selected]="!!state().later"
          [attr.aria-pressed]="!!state().later"
          aria-label="Read later"
          title="Read later"
          (click)="collections.later(articleKey())"
        >
          <span class="material-symbols-rounded" aria-hidden="true">schedule</span>
        </button>
        <button
          type="button"
          class="icon-ctrl favourite"
          [class.is-selected]="!!state().favourite"
          [class.is-favourite]="!!state().favourite"
          [attr.aria-pressed]="!!state().favourite"
          aria-label="Favourite"
          title="Favourite"
          (click)="collections.favourite(articleKey())"
        >
          <span class="material-symbols-rounded" aria-hidden="true">
            {{ state().favourite ? 'favorite' : 'favorite_border' }}
          </span>
        </button>
        @if (reader()) {
          <button
            type="button"
            class="icon-ctrl is-action"
            aria-label="Ask AI"
            title="Ask AI"
            (click)="ask()"
          >
            <span class="material-symbols-rounded" aria-hidden="true">auto_awesome</span>
          </button>
        }
      } @else {
        <ca-chip label="Read later" variant="filter" [size]="reader() ? 'md' : 'sm'" leadingIcon="schedule"
          [selected]="!!state().later" (clicked)="collections.later(articleKey())" />
        <ca-chip class="favourite" [class.is-favourite]="!!state().favourite" label="Favourite" variant="filter" [size]="reader() ? 'md' : 'sm'"
          [leadingIcon]="state().favourite ? 'favorite' : 'favorite_border'"
          [selected]="!!state().favourite" (clicked)="collections.favourite(articleKey())" />
        @if (reader()) {
          <ca-chip label="Ask AI" variant="action" size="md" leadingIcon="auto_awesome" [filled]="true" (clicked)="ask()" />
        }
      }
    </div>
  `,
  styles: [`
    .controls { display:flex; align-items:center; flex-wrap:wrap; gap:var(--space-2); }
    .controls.icon-only { gap:var(--space-1); flex-wrap:nowrap; }
    .favourite.is-favourite { --accent:var(--favourite); --accent-soft:var(--favourite-soft); --accent-text:var(--favourite); }
    .reader .favourite { order:-1; }
    .icon-ctrl {
      display:inline-flex;
      align-items:center;
      justify-content:center;
      width:32px;
      height:32px;
      border-radius:var(--radius-pill);
      border:var(--border-hairline) solid var(--surface-border);
      background-color:var(--surface-variant);
      color:var(--on-surface-muted);
      cursor:pointer;
      transition:
        background-color var(--dur-fast) var(--ease-standard),
        border-color var(--dur-fast) var(--ease-standard),
        color var(--dur-fast) var(--ease-standard);
    }
    .icon-ctrl .material-symbols-rounded { font-size:18px; }
    .icon-ctrl.is-selected {
      background-color:var(--accent-soft);
      border-color: var(--accent);
      color:var(--accent-text);
    }
    .icon-ctrl.is-action {
      background-color:var(--accent-text);
      border-color: var(--accent);
      color:var(--on-accent);
    }
    @media (hover: hover) {
      .icon-ctrl:hover:not(.is-selected):not(.is-action) {
        background-color:var(--surface-hover);
        border-color:var(--surface-border-strong);
        color:var(--on-surface);
      }
    }
    .icon-ctrl:focus-visible {
      outline:var(--border-focus) solid var(--accent);
      outline-offset:2px;
    }
    @media (pointer: coarse) {
      .icon-ctrl {
        min-width:var(--touch-min);
        min-height:var(--touch-min);
      }
    }
  `],
})
export class ArticleControlsComponent {
  readonly collections = inject(ArticleCollectionsService);
  private readonly ai = inject(AiSearchLauncherService);
  readonly articleKey = input.required<string>();
  readonly title = input('');
  readonly articleUrl = input('');
  readonly reader = input(false);
  readonly iconOnly = input<boolean>(false);
  readonly state = computed(() => this.collections.get(this.articleKey()));
  ask(): void { this.ai.launchArticles(this.title(), [this.articleUrl()], true); }
}
