import { Injectable, computed, signal } from '@angular/core';

export type CaToastVariant = 'neutral' | 'success' | 'warning' | 'error';
export type LegacyToastTone = 'info' | CaToastVariant;

export interface CaToastOptions {
  variant?: CaToastVariant;
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void;
}

export interface CaToastMessage {
  id: number;
  message: string;
  variant: CaToastVariant;
  tone: LegacyToastTone;
  actionLabel?: string;
  onAction?: () => void;
}

@Injectable({ providedIn: 'root' })
export class CaToastService {
  private nextId = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  readonly toasts = signal<CaToastMessage[]>([]);
  readonly current = computed(() => this.toasts().at(-1) ?? null);

  show(
    message: string,
    optionsOrTone: CaToastOptions | LegacyToastTone = {},
    durationMsOverride?: number,
  ): void {
    const clean = message.trim();
    if (!clean) return;

    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    const opts: CaToastOptions =
      typeof optionsOrTone === 'string'
        ? {
            variant: optionsOrTone === 'info' ? 'neutral' : optionsOrTone,
            durationMs: durationMsOverride,
          }
        : optionsOrTone;

    const id = ++this.nextId;
    const variant = opts.variant ?? 'neutral';
    const tone: LegacyToastTone = variant === 'neutral' ? 'info' : variant;
    const entry: CaToastMessage = {
      id,
      message: clean,
      variant,
      tone,
      actionLabel: opts.actionLabel,
      onAction: opts.onAction,
    };
    this.toasts.update((list) => [...list.slice(-3), entry]);

    const duration = opts.durationMs ?? (opts.actionLabel ? 6000 : 4000);
    if (duration > 0) {
      this.timer = setTimeout(() => {
        if (this.current()?.id === id) {
          this.dismiss();
        }
      }, duration);
    }
  }

  dismiss(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.toasts.set([]);
  }

  clear(): void {
    this.dismiss();
  }
}
