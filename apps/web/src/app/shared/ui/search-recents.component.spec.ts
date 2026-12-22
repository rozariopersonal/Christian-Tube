import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { SearchRecentsComponent } from './search-recents.component';

describe('SearchRecentsComponent', () => {
  it('renders recent searches with history icon, bold prefix match, and emits actions', () => {
    const fixture = TestBed.createComponent(SearchRecentsComponent);
    const component = fixture.componentInstance;
    const picked = vi.fn();
    const filled = vi.fn();
    const removed = vi.fn();
    const clearedAll = vi.fn();
    component.picked.subscribe(picked);
    component.filled.subscribe(filled);
    component.removed.subscribe(removed);
    component.clearedAll.subscribe(clearedAll);

    fixture.componentRef.setInput('terms', ['grace alone', 'faith over fear']);
    fixture.componentRef.setInput('highlight', 'gr');
    fixture.componentRef.setInput('typing', true);
    fixture.componentRef.setInput('showFill', true);
    fixture.componentRef.setInput('showClearAll', true);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('section')?.getAttribute('aria-label')).toBe('Recent searches');
    expect(root.querySelectorAll('.recent-ico')).toHaveLength(2);
    expect(root.querySelector('.recent-pick strong')?.textContent).toBe('gr');
    // When typing is true, Clear all and per-row remove buttons are hidden.
    expect(root.querySelector('.recent-remove')).toBeNull();
    expect(root.querySelector('.recent-clear-all')).toBeNull();

    root.querySelector<HTMLButtonElement>('.recent-pick')!.click();
    expect(picked).toHaveBeenCalledWith('grace alone');

    const fillBtn = root.querySelector<HTMLButtonElement>('.recent-fill')!;
    expect(fillBtn.getAttribute('aria-label')).toBe('Fill search: grace alone');
    fillBtn.click();
    expect(filled).toHaveBeenCalledWith('grace alone');

    // When typing is false, Clear all and remove buttons reappear and prefix bolding turns off.
    fixture.componentRef.setInput('typing', false);
    fixture.detectChanges();
    expect(root.querySelector('.recent-pick strong')).toBeNull();

    const removeBtn = root.querySelector<HTMLButtonElement>('.recent-remove')!;
    expect(removeBtn.getAttribute('aria-label')).toBe('Remove search: grace alone');
    removeBtn.click();
    expect(removed).toHaveBeenCalledWith('grace alone');

    root.querySelector<HTMLButtonElement>('.recent-clear-all')!.click();
    expect(clearedAll).toHaveBeenCalledOnce();
  });

  it('shows emptyHint with role=status when there are no terms', () => {
    const fixture = TestBed.createComponent(SearchRecentsComponent);
    fixture.componentRef.setInput('terms', []);
    fixture.componentRef.setInput('emptyHint', 'Your recent searches will appear here.');
    fixture.detectChanges();

    const empty = (fixture.nativeElement as HTMLElement).querySelector('.recents-empty');
    expect(empty?.getAttribute('role')).toBe('status');
    expect(empty?.textContent?.trim()).toBe('Your recent searches will appear here.');
  });
});
