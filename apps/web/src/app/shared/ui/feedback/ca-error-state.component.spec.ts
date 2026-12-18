import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { CaEmptyStateComponent } from './ca-empty-state.component';
import { CaErrorStateComponent } from './ca-error-state.component';

describe('feedback states', () => {
  it('announces no results politely without exposing the decorative icon', () => {
    const fixture = TestBed.createComponent(CaEmptyStateComponent);
    fixture.componentRef.setInput('title', 'No results');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[role=status]')?.textContent).toContain('No results');
    expect(element.querySelector('.empty-circle')?.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelector('button')).toBeNull();
  });

  it('announces the failure separately from the native Retry button', () => {
    const fixture = TestBed.createComponent(CaErrorStateComponent);
    const retry = vi.fn();
    fixture.componentInstance.retry.subscribe(retry);
    fixture.componentRef.setInput('message', 'Test failure');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[role=alert]')?.textContent).toContain('Test failure');
    expect(element.querySelector('[role=alert] button')).toBeNull();
    const button = element.querySelector('button')!;
    expect(button.textContent).toContain('Retry');
    expect(button.disabled).toBe(false);
    button.click();
    expect(retry).toHaveBeenCalledOnce();

    fixture.componentRef.setInput('retrying', true);
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
  });
});
