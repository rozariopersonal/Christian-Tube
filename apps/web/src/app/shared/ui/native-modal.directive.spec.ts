import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NativeModalDirective } from './native-modal.directive';

@Component({
  imports: [NativeModalDirective],
  template: `
    <button class="outer-trigger" (click)="outer.set(true)">Open settings</button>
    @if (outer()) {
      <dialog appNativeModal aria-label="Settings" (modalDismiss)="outer.set(false)">
        <button class="inner-trigger" autofocus (click)="inner.set(true)">Open picker</button>
        @if (inner()) {
          <dialog appNativeModal aria-label="Picker" [modalDismissible]="dismissible()"
            (modalDismiss)="inner.set(false)">
            <button autofocus (click)="inner.set(false)">Close picker</button>
          </dialog>
        }
      </dialog>
    }
  `,
})
class Harness {
  readonly outer = signal(false);
  readonly inner = signal(false);
  readonly dismissible = signal(true);
}

describe('NativeModalDirective', () => {
  beforeEach(() => {
    // jsdom does not implement dialog.showModal()/close() or native focus behavior.
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: { configurable: true, value(this: HTMLDialogElement) {
        this.open = true;
        this.querySelector<HTMLElement>('[autofocus]')?.focus();
      } },
      close: { configurable: true, value(this: HTMLDialogElement) {
        this.open = false;
      } },
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
    document.documentElement.style.removeProperty('overflow');
  });

  it('locks until the last modal is removed and ignores cancel on a nondismissible picker', async () => {
    const fixture = TestBed.createComponent(Harness);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const trigger = host.querySelector<HTMLButtonElement>('.outer-trigger')!;
    document.documentElement.style.overflow = 'scroll';
    trigger.focus();
    trigger.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const outer = host.querySelector<HTMLDialogElement>('[aria-label="Settings"]')!;
    expect(outer.open).toBe(true);
    expect(document.documentElement.style.overflow).toBe('hidden');

    const pickerTrigger = host.querySelector<HTMLButtonElement>('.inner-trigger')!;
    pickerTrigger.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const inner = host.querySelector<HTMLDialogElement>('[aria-label="Picker"]')!;
    expect(inner.open).toBe(true);

    fixture.componentInstance.dismissible.set(false);
    fixture.detectChanges();
    expect(inner.dispatchEvent(new Event('cancel', { cancelable: true }))).toBe(false);
    expect(inner.open).toBe(true);

    fixture.componentInstance.dismissible.set(true);
    fixture.detectChanges();
    inner.dispatchEvent(new Event('cancel', { cancelable: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.querySelector('[aria-label="Picker"]')).toBeNull();
    expect(outer.open).toBe(true);
    expect(document.activeElement).toBe(pickerTrigger);
    expect(document.documentElement.style.overflow).toBe('hidden');

    outer.dispatchEvent(new Event('cancel', { cancelable: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.querySelector('[aria-label="Settings"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(document.documentElement.style.overflow).toBe('scroll');
  });
});
