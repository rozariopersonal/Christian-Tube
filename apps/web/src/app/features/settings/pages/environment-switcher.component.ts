import { Component, inject, signal } from '@angular/core';
import { AppEnvironment, ENVIRONMENTS } from '../../../core/config/app-config';
import { EnvironmentSwitchService } from '../../../core/config/environment-switch.service';
import { CaChipComponent } from '../../../shared/ui/primitives/ca-chip.component';

@Component({
  selector: 'app-environment-switcher',
  standalone: true,
  imports: [CaChipComponent],
  styles: [`
    .field-group {
      display: grid;
      gap: var(--space-2);
      margin-top: var(--space-1);
      padding-top: var(--space-3);
      border-top: 1px solid var(--surface-border);
      min-width: 0;
    }
    .label {
      font-size: var(--text-body-sm);
      font-weight: 600;
      color: var(--on-surface-muted);
    }
    .chip-wrap { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    [role="alertdialog"] {
      padding: var(--space-3);
      border: 1px solid var(--surface-border);
      border-radius: var(--radius-md);
      background: var(--surface-variant);
      display: grid;
      gap: var(--space-3);
    }
    [role="alertdialog"] p {
      margin: 0;
      font-size: var(--text-body-sm);
      color: var(--on-surface);
      line-height: 1.45;
      overflow-wrap: anywhere;
    }
    .pill-chip:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    .pill-chip.active {
      color: var(--accent-text);
    }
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
