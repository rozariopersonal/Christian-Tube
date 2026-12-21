import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { AuthService } from './auth.service';

@Component({
  selector: 'app-google-sign-in-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #button class="gsi-host" [attr.aria-busy]="loading() || null"></div>
    @if (loading()) {
      <span class="gsi-status" role="status" aria-live="polite">Loading Google Sign-In…</span>
    } @else if (unavailable()) {
      <span class="gsi-error" role="alert">
        Google Sign-In couldn’t load. Check your connection and reload the page.
      </span>
    }
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-2);
        max-width: 100%;
      }

      .gsi-host {
        display: inline-flex;
        justify-content: center;
        max-width: 100%;
        min-height: var(--control-md);
      }

      .gsi-host:focus-within {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
        border-radius: var(--radius-pill);
      }

      .gsi-status {
        font-size: var(--text-body-sm);
        color: var(--on-surface-muted);
      }

      .gsi-error {
        font-size: var(--text-body-sm);
        color: var(--error);
        background-color: var(--error-soft);
        padding: var(--space-2) var(--space-3);
        border-radius: var(--radius-sm);
        text-align: center;
        line-height: 1.4;
      }

      @media (pointer: coarse) {
        .gsi-host {
          min-height: var(--touch-min);
        }
      }
    `,
  ],
})
export class GoogleSignInButtonComponent implements AfterViewInit, OnDestroy {
  private readonly auth = inject(AuthService);
  @ViewChild('button', { static: true }) button!: ElementRef<HTMLElement>;
  readonly loading = signal(true);
  readonly unavailable = signal(false);
  private timer: ReturnType<typeof setInterval> | undefined;
  private attempts = 0;

  ngAfterViewInit(): void {
    if (this.renderButton()) return;
    this.timer = setInterval(() => {
      if (this.renderButton()) {
        clearInterval(this.timer);
        this.timer = undefined;
      } else if (++this.attempts >= 40) {
        clearInterval(this.timer);
        this.timer = undefined;
        this.loading.set(false);
        this.unavailable.set(true);
      }
    }, 250);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private renderButton(): boolean {
    if (!this.auth.renderGoogleButton(this.button.nativeElement)) return false;
    this.loading.set(false);
    return true;
  }
}
