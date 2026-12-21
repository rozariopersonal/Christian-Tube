import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';

export type CaAvatarSize = 'xs' | 'sm' | 'card' | 'md' | 'lg' | 'xl';
export type CaAvatarRing = 'none' | 'accent' | 'live';

@Component({
  selector: 'ca-avatar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="ca-avatar"
      [class]="'ca-avatar size-' + size() + ' ring-' + ring()"
      [class.is-clickable]="clickable()"
      [attr.role]="clickable() ? 'button' : null"
      [attr.tabindex]="clickable() ? 0 : null"
      [attr.aria-label]="name().trim() || null"
      (click)="onClick($event)"
      (keydown.enter)="onClick($event)"
      (keydown.space)="onKeySpace($event)"
    >
      @if (source() && !errored()) {
        <img
          [src]="source()"
          [alt]="name()"
          class="avatar-img"
          [class.is-loaded]="loaded()"
          loading="lazy"
          (load)="loaded.set(true)"
          (error)="errored.set(true)"
        />
      }
      @if (!source() || errored() || !loaded()) {
        @if (initial()) {
          <span class="avatar-initial" aria-hidden="true">{{ initial() }}</span>
        } @else {
          <span class="material-symbols-rounded avatar-fallback-icon" aria-hidden="true">person</span>
        }
      }
    </span>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        flex-shrink: 0;
      }

      .ca-avatar {
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: var(--radius-pill);
        background-color: var(--accent-soft);
        color: var(--accent-text);
        overflow: hidden;
        font-weight: 700;
        user-select: none;
      }

      .size-xs {
        width: 24px;
        height: 24px;
        font-size: 11px;
      }
      .size-sm {
        width: 32px;
        height: 32px;
        font-size: 13px;
      }
      .size-card {
        width: 36px;
        height: 36px;
        font-size: 14px;
      }
      .size-md {
        width: 40px;
        height: 40px;
        font-size: 15px;
      }
      .size-lg {
        width: 56px;
        height: 56px;
        font-size: 20px;
      }
      .size-xl {
        width: 80px;
        height: 80px;
        font-size: 28px;
      }

      .ring-accent {
        box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--accent);
      }
      .ring-live {
        box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--error);
      }

      .is-clickable {
        cursor: pointer;
        transition:
          box-shadow var(--dur-fast) var(--ease-standard),
          opacity var(--dur-fast) var(--ease-standard);
      }

      @media (hover: hover) {
        .is-clickable:hover {
          opacity: 0.9;
        }
      }

      .is-clickable:active {
        opacity: 0.78;
      }

      .is-clickable:focus-visible {
        outline: var(--border-focus) solid var(--accent);
        outline-offset: 2px;
      }

      .avatar-img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
        opacity: 0;
        transition: opacity var(--dur-fast) var(--ease-standard);
      }

      .avatar-img.is-loaded {
        opacity: 1;
      }

      .avatar-fallback-icon {
        font-size: 60%;
      }
    `,
  ],
})
export class CaAvatarComponent {
  readonly imageUrl = input<string | undefined>(undefined);
  readonly name = input('');
  readonly size = input<CaAvatarSize>('md');
  readonly ring = input<CaAvatarRing>('none');
  readonly clickable = input(false);

  readonly clicked = output<Event>();

  protected readonly source = computed(() => this.imageUrl()?.trim() ?? '');
  protected readonly loaded = linkedSignal<boolean>(() => {
    this.source();
    return false;
  });
  protected readonly errored = linkedSignal<boolean>(() => {
    this.source();
    return false;
  });

  protected readonly initial = computed(() => {
    const trimmed = this.name().trim();
    if (!trimmed) return '';
    return Array.from(trimmed)[0]?.toUpperCase() ?? '';
  });

  protected onClick(event: Event): void {
    if (!this.clickable()) return;
    this.clicked.emit(event);
  }

  protected onKeySpace(event: Event): void {
    if (!this.clickable()) return;
    event.preventDefault();
    this.clicked.emit(event);
  }
}
