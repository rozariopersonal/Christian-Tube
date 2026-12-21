import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'ca-google-sign-in-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="ca-google-btn"
      [class.full-width]="fullWidth()"
      [disabled]="disabled() || loading()"
      [attr.aria-busy]="loading() || null"
      (click)="clicked.emit($event)"
    >
      <svg class="google-g" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
        />
        <path
          fill="#34A853"
          d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
        />
        <path
          fill="#FBBC05"
          d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
        />
        <path
          fill="#EA4335"
          d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
        />
      </svg>
      <span>{{ loading() ? 'Signing in...' : label() }}</span>
    </button>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        max-width: 100%;
      }

      .ca-google-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-3);
        max-width: 100%;
        height: 44px;
        padding-inline: var(--space-5);
        border-radius: var(--radius-pill);
        background-color: #ffffff;
        border: 1px solid #747775;
        color: #1f1f1f;
        font-family: 'Roboto', var(--font-sans);
        font-size: 14px;
        font-weight: 500;
        white-space: nowrap;
        transition: background-color var(--dur-fast) var(--ease-standard);
      }

      .ca-google-btn:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      @media (pointer: coarse) {
        .ca-google-btn {
          min-height: var(--touch-min);
        }
      }

      @media (hover: hover) {
        .ca-google-btn:hover:not(:disabled) {
          background-color: #f8fafc;
        }
      }

      :host-context([data-theme='dark']) .ca-google-btn {
        background-color: #131314;
        border-color: #8e918f;
        color: #e3e3e3;
      }

      @media (hover: hover) {
        :host-context([data-theme='dark']) .ca-google-btn:hover:not(:disabled) {
          background-color: #1f1f21;
        }
      }

      .full-width {
        width: 100%;
      }

      .ca-google-btn:disabled {
        opacity: var(--opacity-disabled-fg);
        cursor: not-allowed;
      }
    `,
  ],
})
export class CaGoogleSignInButtonComponent {
  readonly label = input('Continue with Google');
  readonly fullWidth = input(false);
  readonly loading = input(false);
  readonly disabled = input(false);

  readonly clicked = output<MouseEvent>();
}
