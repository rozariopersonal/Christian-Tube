import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CaChipComponent } from '../../../shared/ui/primitives/ca-chip.component';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { ArticleCollectionsService } from '../services/article-collections.service';

@Component({
  selector: 'app-article-controls', standalone: true, imports: [CaChipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="controls" [class.reader]="reader()" role="group" aria-label="Article actions">
      <ca-chip label="Read later" variant="filter" [size]="reader() ? 'md' : 'sm'" leadingIcon="schedule"
        [selected]="!!state().later" (clicked)="collections.later(articleKey())" />
      <ca-chip class="favourite" [class.is-favourite]="!!state().favourite" label="Favourite" variant="filter" [size]="reader() ? 'md' : 'sm'"
        [leadingIcon]="state().favourite ? 'favorite' : 'favorite_border'"
        [selected]="!!state().favourite" (clicked)="collections.favourite(articleKey())" />
      @if (reader()) {
        <ca-chip label="Ask AI" variant="action" size="md" leadingIcon="auto_awesome" [filled]="true" (clicked)="ask()" />
      }
    </div>
  `,
  styles: [`
    .controls { display:flex; align-items:center; flex-wrap:wrap; gap:var(--space-2); }
    .favourite.is-favourite { --accent:var(--favourite); --accent-soft:var(--favourite-soft); --accent-text:var(--favourite); }
    .reader .favourite { order:-1; }
  `],
})
export class ArticleControlsComponent {
  readonly collections = inject(ArticleCollectionsService);
  private readonly ai = inject(AiSearchLauncherService);
  readonly articleKey = input.required<string>();
  readonly title = input('');
  readonly articleUrl = input('');
  readonly reader = input(false);
  readonly state = computed(() => this.collections.get(this.articleKey()));
  ask(): void { this.ai.launchArticles(this.title(), [this.articleUrl()], true); }
}
