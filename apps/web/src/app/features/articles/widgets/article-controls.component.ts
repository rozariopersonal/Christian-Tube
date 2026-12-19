import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CaChipComponent } from '../../../shared/ui/primitives/ca-chip.component';
import { AiSearchLauncherService } from '../../../core/services/ai-search-launcher.service';
import { ArticleCollectionsService } from '../services/article-collections.service';

@Component({
  selector: 'app-article-controls', standalone: true, imports: [CaChipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="controls">
      <span class="avatar" [class.done]="percent() >= 100" [style.--progress]="percent() + '%'"
        [attr.aria-label]="percent() >= 100 ? 'Completed' : 'Reading progress ' + percent() + '%'" role="img">
        <span class="inside">
          @if (percent() >= 100) { <span class="material-symbols-rounded">check</span> }
          @else if (percent() > 0) { {{ percent() }}% }
          @else { <span class="material-symbols-rounded">auto_stories</span> }
        </span>
      </span>
      <ca-chip label="Read later" variant="action" size="sm" leadingIcon="schedule"
        [selected]="!!state().later" (clicked)="collections.later(articleKey())" />
      <ca-chip label="Favourite" variant="action" size="sm"
        [leadingIcon]="state().favourite ? 'favorite' : 'favorite_border'"
        [selected]="!!state().favourite" (clicked)="collections.favourite(articleKey())" />
      @if (reader()) {
        <ca-chip label="Ask AI" variant="action" size="sm" leadingIcon="auto_awesome" (clicked)="ask()" />
      }
    </div>
  `,
  styles: [`
    .controls { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
    .avatar { display:inline-flex; width:34px; height:34px; border-radius:50%; padding:2px;
      background:conic-gradient(var(--accent) var(--progress), var(--surface-border) 0); color:var(--accent); }
    .inside { width:100%; height:100%; border-radius:50%; display:grid; place-items:center;
      background:var(--surface); font-size:10px; font-weight:700; }
    .material-symbols-rounded { font-size:18px; }
    .done,.done .inside { background:var(--success, #15803d); color:white; }
  `],
})
export class ArticleControlsComponent {
  readonly collections = inject(ArticleCollectionsService);
  private readonly ai = inject(AiSearchLauncherService);
  readonly articleKey = input.required<string>();
  readonly title = input('');
  readonly sources = input<string[]>([]);
  readonly reader = input(false);
  readonly state = computed(() => this.collections.get(this.articleKey()));
  readonly percent = computed(() => Math.round(this.state().progress?.percent ?? 0));
  ask(): void { this.ai.launchArticles(this.title(), this.sources(), true); }
}
