import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CaBannerComponent } from './ca-banner.component';
import { CaDialogComponent } from './ca-dialog.component';
import { CaDownloadButtonComponent } from './ca-download-button.component';
import { CaModalSheetComponent } from './ca-modal-sheet.component';
import { CaPopoverComponent } from './ca-popover.component';
import { CaProgressComponent } from './ca-progress.component';
import { CaSkeletonComponent } from './ca-skeleton.component';
import { CaToastHostComponent } from './ca-toast-host.component';
import { CaToastService } from './ca-toast.service';

@Component({
  standalone: true,
  imports: [CaPopoverComponent],
  template: `
    <ca-popover [items]="items" ariaLabel="Actions menu">
      <button popoverTrigger type="button">Open</button>
    </ca-popover>
  `,
})
class PopoverHostComponent {
  readonly items = [{ id: 'share', label: 'Share', icon: 'share' }];
}

describe('feedback widgets', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sets polite status for info banner and assertive alert for error banner separate from actions', () => {
    const fixture = TestBed.createComponent(CaBannerComponent);
    fixture.componentRef.setInput('message', 'Saved successfully');
    fixture.componentRef.setInput('variant', 'info');
    fixture.componentRef.setInput('dismissible', true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=status]')?.getAttribute('aria-live')).toBe(
      'polite',
    );
    expect(fixture.nativeElement.querySelector('[role=status] button')).toBeNull();

    fixture.componentRef.setInput('variant', 'error');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=alert]')?.getAttribute('aria-live')).toBe(
      'assertive',
    );
    expect(fixture.nativeElement.querySelector('[role=alert] button')).toBeNull();
  });

  it('renders dialog with alertdialog role when tone is danger and badge icon', () => {
    const proto = HTMLDialogElement.prototype;
    const origShowModalDesc = Object.getOwnPropertyDescriptor(proto, 'showModal');
    const origCloseDesc = Object.getOwnPropertyDescriptor(proto, 'close');
    Object.defineProperty(proto, 'showModal', {
      configurable: true,
      writable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute('open', '');
      },
    });
    Object.defineProperty(proto, 'close', {
      configurable: true,
      writable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute('open');
      },
    });

    try {
      const fixture = TestBed.createComponent(CaDialogComponent);
      fixture.componentRef.setInput('open', true);
      fixture.componentRef.setInput('title', 'Delete item');
      fixture.componentRef.setInput('message', 'This cannot be undone.');
      fixture.componentRef.setInput('tone', 'danger');
      fixture.detectChanges();

      const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
      expect(dialog.getAttribute('role')).toBe('alertdialog');
      expect(dialog.getAttribute('aria-label')).toBe('Delete item');
      expect(dialog.querySelector('.dialog-icon-badge.is-danger')).not.toBeNull();
      fixture.destroy();
    } finally {
      if (origShowModalDesc) Object.defineProperty(proto, 'showModal', origShowModalDesc);
      else delete (proto as unknown as Record<string, unknown>)['showModal'];
      if (origCloseDesc) Object.defineProperty(proto, 'close', origCloseDesc);
      else delete (proto as unknown as Record<string, unknown>)['close'];
    }
  });

  it('opens popover menu with aria-label and closes on Escape', () => {
    const fixture = TestBed.createComponent(PopoverHostComponent);
    fixture.detectChanges();

    const trigger = fixture.nativeElement.querySelector('button[popoverTrigger]') as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();

    const panel = fixture.nativeElement.querySelector('.pop-panel') as HTMLElement;
    expect(panel.getAttribute('role')).toBe('menu');
    expect(panel.getAttribute('aria-label')).toBe('Actions menu');

    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.pop-panel')).toBeNull();
  });

  it('exposes progressbar aria attributes for linear and circular variants', () => {
    const fixture = TestBed.createComponent(CaProgressComponent);
    fixture.componentRef.setInput('value', 0.45);
    fixture.componentRef.setInput('ariaLabel', 'Upload progress');
    fixture.detectChanges();

    const linear = fixture.nativeElement.querySelector('[role=progressbar]') as HTMLElement;
    expect(linear.getAttribute('aria-valuenow')).toBe('45');
    expect(linear.getAttribute('aria-label')).toBe('Upload progress');

    fixture.componentRef.setInput('variant', 'circular');
    fixture.componentRef.setInput('ariaLabel', 'Fetching videos');
    fixture.detectChanges();

    const circular = fixture.nativeElement.querySelector('[role=progressbar]') as HTMLElement;
    expect(circular.getAttribute('aria-label')).toBe('Fetching videos');
  });

  it('renders decorative videoCard skeleton with three text lines hidden from AT', () => {
    const fixture = TestBed.createComponent(CaSkeletonComponent);
    fixture.componentRef.setInput('preset', 'videoCard');
    fixture.detectChanges();

    const card = fixture.nativeElement.querySelector('.sk-video-card') as HTMLElement;
    expect(card.getAttribute('aria-hidden')).toBe('true');
    expect(card.querySelectorAll('.sk-line').length).toBe(3);
  });

  it('renders toast notifications with matching live region roles separate from dismiss button', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(CaToastHostComponent);
    const service = TestBed.inject(CaToastService);

    service.show('Error saving', { variant: 'error' });
    fixture.detectChanges();
    const alert = fixture.nativeElement.querySelector('[role=alert]') as HTMLElement;
    expect(alert.getAttribute('aria-live')).toBe('assertive');
    expect(alert.textContent).toContain('Error saving');
    expect(alert.querySelector('button')).toBeNull();

    service.dismiss();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ca-toast')).toBeNull();
  });

  it('cycles download button states, aria-busy, disabled, and action outputs', () => {
    const fixture = TestBed.createComponent(CaDownloadButtonComponent);
    const onDownload = vi.fn();
    const onCancel = vi.fn();
    const onRemove = vi.fn();
    const onRetry = vi.fn();
    fixture.componentInstance.download.subscribe(onDownload);
    fixture.componentInstance.cancel.subscribe(onCancel);
    fixture.componentInstance.remove.subscribe(onRemove);
    fixture.componentInstance.retry.subscribe(onRetry);
    fixture.componentRef.setInput('itemName', 'KJV Bible');
    fixture.detectChanges();

    const btn = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(btn.getAttribute('aria-label')).toBe('Download KJV Bible');
    expect(btn.getAttribute('aria-busy')).toBeNull();
    btn.click();
    expect(onDownload).toHaveBeenCalledOnce();

    fixture.componentRef.setInput('state', 'downloading');
    fixture.componentRef.setInput('progress', 0.5);
    fixture.detectChanges();
    expect(btn.getAttribute('aria-busy')).toBe('true');
    btn.click();
    expect(onCancel).toHaveBeenCalledOnce();

    fixture.componentRef.setInput('state', 'downloaded');
    fixture.detectChanges();
    expect(btn.getAttribute('aria-busy')).toBeNull();
    btn.click();
    expect(onRemove).toHaveBeenCalledOnce();

    fixture.componentRef.setInput('state', 'error');
    fixture.detectChanges();
    btn.click();
    expect(onRetry).toHaveBeenCalledOnce();

    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(btn.disabled).toBe(true);
    btn.click();
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('renders ca-modal-sheet close control even without title when dismissible', () => {
    const proto = HTMLDialogElement.prototype;
    const origShowModalDesc = Object.getOwnPropertyDescriptor(proto, 'showModal');
    const origCloseDesc = Object.getOwnPropertyDescriptor(proto, 'close');
    Object.defineProperty(proto, 'showModal', {
      configurable: true,
      writable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute('open', '');
      },
    });
    Object.defineProperty(proto, 'close', {
      configurable: true,
      writable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute('open');
      },
    });

    try {
      const fixture = TestBed.createComponent(CaModalSheetComponent);
      const closed = vi.fn();
      fixture.componentInstance.closed.subscribe(closed);
      fixture.componentRef.setInput('open', true);
      fixture.componentRef.setInput('accessibleLabel', 'Filter sheet');
      fixture.detectChanges();

      const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
      expect(dialog.getAttribute('aria-label')).toBe('Filter sheet');
      expect(dialog.querySelector('.sheet-header.no-title')).not.toBeNull();
      const closeBtn = dialog.querySelector('button[aria-label="Close"]') as HTMLButtonElement;
      closeBtn.click();
      expect(closed).toHaveBeenCalledOnce();
      fixture.destroy();
    } finally {
      if (origShowModalDesc) Object.defineProperty(proto, 'showModal', origShowModalDesc);
      else delete (proto as unknown as Record<string, unknown>)['showModal'];
      if (origCloseDesc) Object.defineProperty(proto, 'close', origCloseDesc);
      else delete (proto as unknown as Record<string, unknown>)['close'];
    }
  });
});
