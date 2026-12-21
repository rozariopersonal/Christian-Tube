import { Component, inject, signal } from '@angular/core';
import { AppEnvironment, ENVIRONMENTS } from '../../../core/config/app-config';
import { EnvironmentSwitchService } from '../../../core/config/environment-switch.service';
import { CaChipComponent } from '../../../shared/ui/primitives/ca-chip.component';

@Component({
  selector: 'app-environment-switcher',
  standalone: true,
  imports: [CaChipComponent],
  styles: [`
    .field-group { display: grid; gap: 8px; margin-top: 16px; }
    .label { font-weight: 600; }
    .chip-wrap { display: flex; flex-wrap: wrap; gap: 8px; }
    [role="alertdialog"] { padding: 12px; border: 1px solid var(--surface-border); border-radius: 12px; background: var(--surface-variant); }
  `],
  template: `
    @if (switcher.canSwitch()) {
      <div class="field-group">
        <span class="label">Environment</span>
        <div class="chip-wrap" role="group" aria-label="Environment">
          @for (env of environments; track env) {
            <ca-chip variant="choice"
              [label]="env[0].toUpperCase() + env.slice(1)"
              [selected]="switcher.current === env"
              (clicked)="select(env)" />
          }
        </div>
        @if (pending(); as env) {
          <div role="alertdialog" aria-label="Confirm environment switch" aria-modal="true">
            <p>Switch to {{ env }}? This signs you out, clears this app's browser data and reloads the page.</p>
            <div class="chip-wrap">
              <button type="button" class="pill-chip" (click)="pending.set(null)">Cancel</button>
              <button type="button" class="pill-chip active" (click)="confirm()">Switch environment</button>
            </div>
          </div>
        }
      </div>
    }
  `,
})
export class EnvironmentSwitcherComponent {
  readonly switcher = inject(EnvironmentSwitchService);
  readonly environments = ENVIRONMENTS;
  readonly pending = signal<AppEnvironment | null>(null);

  select(env: AppEnvironment): void {
    this.pending.set(env === this.switcher.current ? null : env);
  }

  confirm(): void {
    const env = this.pending();
    if (!env) return;
    this.pending.set(null);
    void this.switcher.switchTo(env);
  }
}
