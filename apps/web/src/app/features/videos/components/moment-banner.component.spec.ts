import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { MomentPlaybackContext } from '../models/moment-playback-context.model';
import { SermonMoment } from '../services/sermon-rag.service';
import { MomentBannerComponent } from './moment-banner.component';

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

describe('MomentBannerComponent', () => {
  it('renders index, formatted time, query, quote, and emits transport events without dismiss or extra action row', () => {
    const fixture = TestBed.createComponent(MomentBannerComponent);
    const component = fixture.componentInstance;
    const prevSpy = vi.fn();
    const replaySpy = vi.fn();
    const nextSpy = vi.fn();
    component.previous.subscribe(prevSpy);
    component.replay.subscribe(replaySpy);
    component.next.subscribe(nextSpy);

    const ctx: MomentPlaybackContext = { query: 'fear', moments, index: 0 };
    fixture.componentRef.setInput('momentContext', ctx);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.accent-stripe')).not.toBeNull();
    expect(root.querySelector('.index-pill')?.textContent?.trim()).toBe('1 / 2');
    expect(root.querySelector('.time-pill')?.textContent?.trim()).toBe('1:35');
    expect(root.querySelector('.query-label')?.textContent).toContain('fear');
    expect(root.querySelector('.moment-quote')?.textContent).toContain(
      'God has not given us a spirit of fear.',
    );

    // Extra dismiss button and extra Copy link / Share / Save note row removed for mobile parity.
    expect(root.querySelector('.dismiss-btn')).toBeNull();
    expect(root.querySelector('.moment-actions-row')).toBeNull();

    const buttons = [...root.querySelectorAll<HTMLButtonElement>('.transport-btn')];
    expect(buttons).toHaveLength(3);
    expect(buttons[0].disabled).toBe(true); // Prev disabled at index 0
    expect(buttons[2].disabled).toBe(false); // Next enabled

    buttons[1].click();
    expect(replaySpy).toHaveBeenCalledOnce();
    buttons[2].click();
    expect(nextSpy).toHaveBeenCalledOnce();

    fixture.componentRef.setInput('momentContext', { ...ctx, index: 1 });
    fixture.detectChanges();
    expect(root.querySelector('.index-pill')?.textContent?.trim()).toBe('2 / 2');
    expect(root.querySelector('.time-pill')?.textContent?.trim()).toBe('1:01:05');
    const updatedButtons = [...root.querySelectorAll<HTMLButtonElement>('.transport-btn')];
    expect(updatedButtons[0].disabled).toBe(false);
    expect(updatedButtons[2].disabled).toBe(true);
    updatedButtons[0].click();
    expect(prevSpy).toHaveBeenCalledOnce();
  });

  it('hides Prev/Next and index pill for a single-moment context', () => {
    const fixture = TestBed.createComponent(MomentBannerComponent);
    fixture.componentRef.setInput('momentContext', {
      query: 'grace',
      moments: [moments[0]],
      index: 0,
    });
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.index-pill')).toBeNull();
    const buttons = root.querySelectorAll('.transport-btn');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toContain('Replay 1:35');
  });
});
