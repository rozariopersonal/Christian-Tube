import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CaChipComponent } from '../../../shared/ui/primitives/ca-chip.component';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { ArticleCollectionsService } from '../services/article-collections.service';
import { ArticleProgressComponent } from './article-progress.component';

@Component({
  selector: 'app-article-controls', standalone: true, imports: [CaChipComponent, ArticleProgressComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="controls">
      @if (showAvatar()) { <app-article-progress [percent]="percent()" /> }
      <ca-chip label="Read later" variant="filter" size="sm" leadingIcon="schedule"
        [selected]="!!state().later" (clicked)="collections.later(articleKey())" />
      <ca-chip label="Favourite" variant="filter" size="sm"
        [leadingIcon]="state().favourite ? 'favorite' : 'favorite_border'"
        [selected]="!!state().favourite" (clicked)="collections.favourite(articleKey())" />
      @if (reader()) {
        <ca-chip label="Ask AI" variant="action" size="sm" leadingIcon="auto_awesome" (clicked)="ask()" />
      }
    </div>
  `,
  styles: [`
    .controls { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
  `],
})
export class ArticleControlsComponent {
  readonly collections = inject(ArticleCollectionsService);
  private readonly ai = inject(AiSearchLauncherService);
  readonly articleKey = input.required<string>();
  readonly title = input('');
  readonly sources = input<string[]>([]);
  readonly reader = input(false);
  readonly showAvatar = input(true);
  readonly state = computed(() => this.collections.get(this.articleKey()));
  readonly percent = computed(() => Math.round(this.state().progress?.percent ?? 0));
  ask(): void { this.ai.launchArticles(this.title(), this.sources(), true); }
}
