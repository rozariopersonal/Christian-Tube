import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-article-progress', standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="avatar" [class.done]="percent() >= 100" [style.--progress]="percent() + '%'"
      [attr.aria-label]="percent() >= 100 ? 'Completed' : 'Reading progress ' + percent() + '%'" role="img">
      <span class="inside">
        @if (percent() >= 100) { <span class="material-symbols-rounded" aria-hidden="true">check</span> }
        @else if (percent() > 0) { {{ percent() }}% }
        @else { <span class="material-symbols-rounded" aria-hidden="true">auto_stories</span> }
      </span>
    </span>
  `,
  styles: [`
    :host { display:inline-flex; flex-shrink:0; }
    .avatar { display:inline-flex; width:36px; height:36px; border-radius:var(--radius-pill); padding:2.5px;
      background:conic-gradient(var(--accent) var(--progress), var(--surface-border) 0); color:var(--accent-text); }
    .inside { width:100%; height:100%; border-radius:var(--radius-pill); display:grid; place-items:center;
      background:var(--surface); font-size:10px; font-weight:700; font-variant-numeric:tabular-nums; }
    .material-symbols-rounded { font-size:18px; }
    .done,.done .inside { background:var(--success); color:var(--on-success); }
  `],
})
export class ArticleProgressComponent {
  readonly value = input(0, { alias: 'percent' });
  readonly percent = computed(() => Math.round(Math.max(0, Math.min(100, this.value()))));
}
