import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { SermonMoment } from '../services/sermon-rag.service';
import { MomentListSectionComponent } from './moment-list-section.component';

const moments: SermonMoment[] = [
  {
    id: 'm1',
    videoId: 'aaaaaaaaaaa',
    title: 'Faith Over Fear',
    speaker: 'Zac Poonen',
    startSeconds: 95,
    endSeconds: 130,
    score: 0.032,
    text: 'God has not given us a spirit of fear.',
    tier: 'best',
  },
  {
    id: 'm2',
    videoId: 'bbbbbbbbbbb',
    title: 'Abundant Grace',
    speaker: 'Zac Poonen',
    startSeconds: 3665,
    endSeconds: 3700,
    score: 0.026,
    text: 'My grace is sufficient for you.',
    tier: 'strong',
  },
];

describe('MomentListSectionComponent', () => {
  it('renders rows with active aria-current and emits selectIndex on click', () => {
    const fixture = TestBed.createComponent(MomentListSectionComponent);
    const selectSpy = vi.fn();
    fixture.componentInstance.selectIndex.subscribe(selectSpy);
    fixture.componentRef.setInput('momentContext', {
      query: 'faith',
      moments,
      index: 1,
    });
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('section')?.getAttribute('aria-label')).toBe('More sermon moments');
    expect(root.querySelector('.list-title')?.textContent?.trim()).toBe('More moments · 2 / 2');

    const rows = [...root.querySelectorAll<HTMLButtonElement>('.moment-row')];
    expect(rows).toHaveLength(2);
    expect(rows[0].getAttribute('aria-current')).toBeNull();
    expect(rows[1].getAttribute('aria-current')).toBe('true');
    expect(rows[1].classList.contains('active')).toBe(true);
    expect(rows[0].querySelector('.ts-badge')?.textContent?.trim()).toBe('1:35');
    expect(rows[1].querySelector('.ts-badge')?.textContent?.trim()).toContain('1:01:05');

    rows[0].click();
    expect(selectSpy).toHaveBeenCalledWith(0);

    // Collapsible header toggles visibility
    const headerBtn = root.querySelector<HTMLButtonElement>('.list-head')!;
    expect(headerBtn.getAttribute('aria-expanded')).toBe('true');
    headerBtn.click();
    fixture.detectChanges();
    expect(headerBtn.getAttribute('aria-expanded')).toBe('false');
    expect(root.querySelectorAll('.moment-row')).toHaveLength(0);
    headerBtn.click();
    fixture.detectChanges();
    expect(root.querySelectorAll('.moment-row')).toHaveLength(2);
  });

  it('hides the section when fewer than 2 moments are provided', () => {
    const fixture = TestBed.createComponent(MomentListSectionComponent);
    fixture.componentRef.setInput('momentContext', {
      query: 'faith',
      moments: [moments[0]],
      index: 0,
    });
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('section')).toBeNull();
  });
});
