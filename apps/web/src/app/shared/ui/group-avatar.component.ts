import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

export const WEB_GROUP_ICONS: Record<string, string> = {
  folder: 'folder',
  church: 'church',
  music_note: 'music_note',
  bolt: 'bolt',
  menu_book: 'menu_book',
  favorite: 'favorite',
  podcasts: 'podcasts',
  auto_awesome: 'auto_awesome',
  groups: 'groups',
  mic: 'mic',
  headphones: 'headphones',
  star: 'star',
};

@Component({
  selector: 'app-group-avatar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="group-avatar"
      role="img"
      [style.width.px]="size"
      [style.height.px]="size"
      [style.border-radius.px]="borderRadius"
      [attr.data-color]="iconColor || 'accent'"
      [attr.aria-label]="label || 'Group'"
    >
      <span
        class="material-symbols-rounded group-avatar-icon"
        [style.font-size.px]="iconSize"
        aria-hidden="true"
      >
        {{ symbolName }}
      </span>
    </span>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        flex-shrink: 0;
      }

      .group-avatar {
        --group-tint: var(--accent);
        --group-fg: var(--accent-text);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background-color: color-mix(in srgb, var(--group-tint) 14%, transparent);
        border: var(--border-hairline) solid color-mix(in srgb, var(--group-tint) 32%, transparent);
        color: var(--group-fg);
        flex-shrink: 0;
      }

      .group-avatar[data-color='primary'],
      .group-avatar[data-color='accent'] {
        --group-tint: var(--accent);
        --group-fg: var(--accent-text);
      }

      .group-avatar[data-color='favourite'] {
        --group-tint: var(--favourite);
        --group-fg: var(--favourite);
      }

      .group-avatar[data-color='watchLater'] {
        --group-tint: var(--watch-later);
        --group-fg: var(--watch-later);
      }

      .group-avatar[data-color='secondary'] {
        --group-tint: var(--info);
        --group-fg: var(--info);
      }

      .group-avatar[data-color='tertiary'] {
        --group-tint: var(--success);
        --group-fg: var(--success);
      }

      .group-avatar-icon {
        line-height: 1;
      }
    `,
  ],
})
export class GroupAvatarComponent {
  @Input() iconName?: string;
  @Input() iconColor?: string;
  @Input() label?: string;
  @Input() size = 28;
  @Input() fallbackMediaKind?: string;

  get symbolName(): string {
    if (this.iconName && WEB_GROUP_ICONS[this.iconName]) {
      return WEB_GROUP_ICONS[this.iconName];
    }
    switch (this.fallbackMediaKind?.toUpperCase()) {
      case 'SONG':
        return 'music_note';
      case 'SHORT':
        return 'bolt';
      default:
        return 'folder';
    }
  }

  get iconSize(): number {
    return Math.round(this.size * 0.56);
  }

  get borderRadius(): number {
    return Math.round(this.size * 0.3);
  }
}
