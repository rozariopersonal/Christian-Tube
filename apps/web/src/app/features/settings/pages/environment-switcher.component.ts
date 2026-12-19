import { Component, inject, signal } from '@angular/core';
import { AppConfig, AppEnvironment, ENVIRONMENTS } from '../../../core/config/app-config';
import { EnvironmentSwitchService } from '../../../core/config/environment-switch.service';

@Component({
  selector: 'app-environment-switcher',
  standalone: true,
  styles: [`
    .field-group { display: grid; gap: 8px; margin-top: 16px; }
    .label { font-weight: 600; }
    .chip-wrap { display: flex; flex-wrap: wrap; gap: 8px; }
    [role="alertdialog"] { padding: 12px; border: 1px solid var(--border-color, currentColor); border-radius: 12px; }
  `],
  template: `
    @if (enabled) {
      <div class="field-group">
        <span class="label">Environment</span>
        <div class="chip-wrap" role="group" aria-label="Environment">
          @for (env of environments; track env) {
            <button type="button" class="pill-chip"
              [class.active]="switcher.current === env"
              [attr.aria-pressed]="switcher.current === env"
              (click)="select(env)">
              {{ env[0].toUpperCase() + env.slice(1) }}
            </button>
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
  readonly enabled = AppConfig.environmentSwitching;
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
