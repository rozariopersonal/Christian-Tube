import {
  afterNextRender,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';

const scrollLocks = new WeakMap<Document, { count: number; previousOverflow: string }>();

function lockPageScroll(document: Document): () => void {
  const root = document.documentElement;
  let lock = scrollLocks.get(document);
  if (!lock) {
    lock = { count: 0, previousOverflow: root.style.overflow };
    scrollLocks.set(document, lock);
    root.style.overflow = 'hidden';
  }
  lock.count++;
  return () => {
    if (--lock.count === 0) {
      root.style.overflow = lock.previousOverflow;
      scrollLocks.delete(document);
    }
  };
}

/** Host on a conditionally rendered native dialog. Removing the view closes it. */
@Directive({
  selector: 'dialog[appNativeModal]',
  host: {
    '(cancel)': 'cancel($event)',
    '(pointerdown)': 'rememberPointer($event)',
    '(click)': 'dismissBackdrop($event)',
    '(keydown)': 'cycleTab($event)',
  },
})
export class NativeModalDirective {
  readonly modalDismissible = input(true);
  readonly modalDismiss = output<void>();

  private readonly dialog = inject<ElementRef<HTMLDialogElement>>(ElementRef).nativeElement;
  private startedOutside = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const dialog = this.dialog;
      if (!dialog.isConnected) return;

      const document = dialog.ownerDocument;
      const previousFocus = document.activeElement;
      dialog.showModal();
      const unlock = lockPageScroll(document);

      destroyRef.onDestroy(() => {
        if (dialog.open) dialog.close();
        unlock();
        // A conditionally rendered dialog can already be detached when Angular
        // destroys it. Restore the still-available opener in that case, without
        // taking focus from a selection, newly opened dialog, or next route.
        if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
          queueMicrotask(() => {
            if (document.activeElement === document.body) {
              previousFocus.focus({ preventScroll: true });
            }
          });
        }
      });
    });
  }

  protected cancel(event: Event): void {
    event.preventDefault();
    if (this.modalDismissible()) this.modalDismiss.emit();
  }

  protected rememberPointer(event: PointerEvent): void {
    this.startedOutside = this.isOutside(event);
  }

  protected dismissBackdrop(event: MouseEvent): void {
    const dismiss = this.startedOutside && this.isOutside(event);
    this.startedOutside = false;
    if (dismiss && this.modalDismissible()) this.modalDismiss.emit();
  }

  protected cycleTab(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || event.defaultPrevented
      || !(event.target instanceof Element) || event.target.closest('dialog') !== this.dialog) {
      return;
    }

    const tabbable = Array.from(this.dialog.querySelectorAll<HTMLElement>(
      'a[href], button, input, select, textarea, summary, [contenteditable], [tabindex]',
    )).filter(element =>
      element.closest('dialog') === this.dialog
      && element.tabIndex >= 0
      && !element.matches(':disabled')
      && !element.closest('[inert]')
      && element.getClientRects().length > 0
      && getComputedStyle(element).visibility === 'visible',
    );
    const first = tabbable[0];
    const last = tabbable.at(-1);
    const active = this.dialog.ownerDocument.activeElement;
    if (event.shiftKey && active === first && last) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last && first) {
      event.preventDefault();
      first.focus();
    }
  }

  private isOutside(event: MouseEvent): boolean {
    if (event.target !== this.dialog) return false;
    const rect = this.dialog.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right
      || event.clientY < rect.top || event.clientY > rect.bottom;
  }
}
