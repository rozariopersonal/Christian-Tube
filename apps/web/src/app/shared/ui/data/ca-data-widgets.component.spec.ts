import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { CaDataTableComponent } from './ca-data-table.component';
import { CaInfiniteScrollFooterComponent } from './ca-infinite-scroll-footer.component';

describe('data widgets', () => {
  it('renders semantic table headers and supports keyboard row selection', () => {
    const fixture = TestBed.createComponent(CaDataTableComponent);
    const onRow = vi.fn();
    fixture.componentInstance.rowClick.subscribe(onRow);
    fixture.componentRef.setInput('ariaLabel', 'Recent sermons');
    fixture.componentRef.setInput('columns', [
      { key: 'title', label: 'Title' },
      { key: 'speaker', label: 'Speaker' },
    ]);
    const row = { title: 'Grace', speaker: 'John' };
    fixture.componentRef.setInput('rows', [row]);
    fixture.detectChanges();

    const table = fixture.nativeElement.querySelector('table') as HTMLTableElement;
    expect(table.getAttribute('aria-label')).toBe('Recent sermons');
    expect(table.querySelectorAll('th[scope="col"]').length).toBe(2);

    const tr = table.querySelector('tbody tr') as HTMLTableRowElement;
    expect(tr.getAttribute('tabindex')).toBe('0');
    tr.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(onRow).toHaveBeenCalledWith(row);

    const mobileCard = fixture.nativeElement.querySelector('.mobile-card') as HTMLElement;
    expect(mobileCard.getAttribute('role')).toBe('button');
    mobileCard.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    expect(onRow).toHaveBeenCalledTimes(2);
  });

  it('exposes progressbar, alert, and status roles in infinite scroll footer', () => {
    const fixture = TestBed.createComponent(CaInfiniteScrollFooterComponent);
    const onRetry = vi.fn();
    fixture.componentInstance.retry.subscribe(onRetry);

    fixture.componentRef.setInput('state', 'loading');
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[role=progressbar]')?.getAttribute('aria-label'),
    ).toBe('Loading more');

    fixture.componentRef.setInput('state', 'error');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=alert]')?.textContent).toContain(
      "Couldn't load more items.",
    );
    expect(fixture.nativeElement.querySelector('[role=alert] button')).toBeNull();
    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    expect(onRetry).toHaveBeenCalledOnce();

    fixture.componentRef.setInput('state', 'end');
    fixture.componentRef.setInput('endLabel', 'All caught up');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=status]')?.textContent).toContain(
      'All caught up',
    );
  });
});
