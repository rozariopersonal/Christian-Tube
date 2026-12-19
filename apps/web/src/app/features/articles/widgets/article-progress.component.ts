import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-article-progress', standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="avatar" [class.done]="percent() >= 100" [style.--progress]="percent() + '%'"
      [attr.aria-label]="percent() >= 100 ? 'Completed' : 'Reading progress ' + percent() + '%'" role="img">
      <span class="inside">
        @if (percent() >= 100) { <span class="material-symbols-rounded">check</span> }
        @else if (percent() > 0) { {{ percent() }}% }
        @else { <span class="material-symbols-rounded">auto_stories</span> }
      </span>
    </span>
  `,
  styles: [`
    :host { display:inline-flex; flex-shrink:0; }
    .avatar { display:inline-flex; width:34px; height:34px; border-radius:50%; padding:2px;
      background:conic-gradient(var(--accent) var(--progress), var(--surface-border) 0); color:var(--accent); }
    .inside { width:100%; height:100%; border-radius:50%; display:grid; place-items:center;
      background:var(--surface); font-size:10px; font-weight:700; }
    .material-symbols-rounded { font-size:18px; }
    .done,.done .inside { background:var(--success); color:var(--on-success); }
  `],
})
export class ArticleProgressComponent {
  readonly value = input(0, { alias: 'percent' });
  readonly percent = computed(() => Math.round(Math.max(0, Math.min(100, this.value()))));
}
