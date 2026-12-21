import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CaButtonComponent } from '../primitives/ca-button.component';
import { CaIconButtonComponent } from '../primitives/ca-icon-button.component';

export type CaBannerVariant = 'info' | 'success' | 'warning' | 'error';

const BANNER_ICONS: Record<CaBannerVariant, string> = {
  info: 'info',
  success: 'check_circle',
  warning: 'warning_amber',
  error: 'error_outline',
};

@Component({
  selector: 'ca-banner',
  standalone: true,
  imports: [CaButtonComponent, CaIconButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ca-banner" [class]="'ca-banner variant-' + variant()">
      <span class="material-symbols-rounded banner-icon" aria-hidden="true">
        {{ icon() || defaultIcon() }}
      </span>
      <div
        class="banner-copy"
        [attr.role]="variant() === 'error' ? 'alert' : 'status'"
        [attr.aria-live]="variant() === 'error' ? 'assertive' : 'polite'"
      >
        @if (title()) {
          <div class="banner-title">{{ title() }}</div>
        }
        <div class="banner-msg">{{ message() }}</div>
      </div>
      @if (actionLabel() || dismissible()) {
        <div class="banner-actions">
          @if (actionLabel()) {
            <ca-button
              variant="ghost"
              size="sm"
              [label]="actionLabel()"
              [loading]="actionLoading()"
              (clicked)="actionClick.emit()"
            />
          }
          @if (dismissible()) {
            <ca-icon-button icon="close" label="Dismiss" size="sm" (clicked)="dismissed.emit()" />
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .ca-banner {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-3) var(--space-4);
        border-radius: var(--radius-md);
        border: var(--border-hairline) solid transparent;
        min-width: 0;
      }

      .variant-info {
        background-color: var(--info-soft);
        border-color: color-mix(in srgb, var(--info) 30%, transparent);
      }
      .variant-info .banner-icon {
        color: var(--info);
      }

      .variant-success {
        background-color: var(--success-soft);
        border-color: color-mix(in srgb, var(--success) 30%, transparent);
      }
      .variant-success .banner-icon {
        color: var(--success);
      }

      .variant-warning {
        background-color: var(--warning-soft);
        border-color: color-mix(in srgb, var(--warning) 30%, transparent);
      }
      .variant-warning .banner-icon {
        color: var(--warning);
      }

      .variant-error {
        background-color: var(--error-soft);
        border-color: color-mix(in srgb, var(--error) 30%, transparent);
      }
      .variant-error .banner-icon {
        color: var(--error);
      }

      .banner-icon {
        font-size: 20px;
        flex-shrink: 0;
      }

      .banner-copy {
        flex: 1 1 160px;
        min-width: 0;
        overflow-wrap: anywhere;
      }

      .banner-title {
        color: var(--on-surface);
        font-size: var(--text-title-sm);
        font-weight: 600;
      }

      .banner-msg {
        font-size: var(--text-body-sm);
        color: var(--on-surface);
        line-height: 1.4;
      }

      .banner-actions {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        flex-shrink: 0;
        margin-inline-start: auto;
      }
    `,
  ],
})
export class CaBannerComponent {
  readonly variant = input<CaBannerVariant>('info');
  readonly title = input<string | undefined>(undefined);
  readonly message = input.required<string>();
  readonly icon = input<string | undefined>(undefined);
  readonly actionLabel = input<string | undefined>(undefined);
  readonly actionLoading = input(false);
  readonly dismissible = input(false);

  readonly actionClick = output<void>();
  readonly dismissed = output<void>();

  protected defaultIcon(): string {
    return BANNER_ICONS[this.variant()];
  }
}
