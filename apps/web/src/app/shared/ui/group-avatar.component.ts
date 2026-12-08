import { Component, Input } from '@angular/core';

export const WEB_GROUP_ICONS: Record<string, string> = {
  folder: '📁',
  church: '⛪',
  music_note: '🎵',
  bolt: '⚡',
  menu_book: '📖',
  favorite: '❤️',
  podcasts: '🎙️',
  auto_awesome: '✨',
  groups: '👥',
  mic: '🎤',
  headphones: '🎧',
  star: '⭐',
};

@Component({
  selector: 'app-group-avatar',
  standalone: true,
  template: `
    <span
      class="group-avatar"
      [style.width.px]="size"
      [style.height.px]="size"
      [attr.data-color]="iconColor || 'accent'"
      [attr.aria-label]="label || 'Group'"
    >
      {{ glyph }}
    </span>
  `,
  styles: [
    `
      .group-avatar {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: 8px;
        background: var(--ct-surface-variant, rgba(255, 255, 255, 0.08));
        border: 1px solid var(--ct-surface-border, rgba(255, 255, 255, 0.14));
        font-size: 0.9em;
        flex-shrink: 0;
      }
    `,
  ],
})
export class GroupAvatarComponent {
  @Input() iconName?: string;
  @Input() iconColor?: string;
  @Input() label?: string;
  @Input() size = 28;

  get glyph(): string {
    return (this.iconName && WEB_GROUP_ICONS[this.iconName]) || '📁';
  }
}
