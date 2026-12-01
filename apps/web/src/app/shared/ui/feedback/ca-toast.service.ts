import { Injectable, signal } from '@angular/core';

export type CaToastVariant = 'neutral' | 'success' | 'warning' | 'error';

export interface CaToastMessage {
  id: number;
  message: string;
  variant: CaToastVariant;
  actionLabel?: string;
  onAction?: () => void;
}

@Injectable({ providedIn: 'root' })
export class CaToastService {
  private nextId = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  readonly current = signal<CaToastMessage | null>(null);

  show(
    message: string,
    options: {
      variant?: CaToastVariant;
      durationMs?: number;
      actionLabel?: string;
      onAction?: () => void;
    } = {},
  ): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    const id = ++this.nextId;
    const variant = options.variant ?? 'neutral';
    this.current.set({
      id,
      message,
      variant,
      actionLabel: options.actionLabel,
      onAction: options.onAction,
    });

    const duration = options.durationMs ?? (options.actionLabel ? 6000 : 4000);
    this.timer = setTimeout(() => {
      if (this.current()?.id === id) {
        this.current.set(null);
      }
    }, duration);
  }

  dismiss(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.current.set(null);
  }
}
