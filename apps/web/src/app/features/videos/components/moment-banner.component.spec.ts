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
  it('renders index, formatted time, query, quote, and emits transport/dismiss events', () => {
    const fixture = TestBed.createComponent(MomentBannerComponent);
    const component = fixture.componentInstance;
    const prevSpy = vi.fn();
    const replaySpy = vi.fn();
    const nextSpy = vi.fn();
    const dismissSpy = vi.fn();
    component.previous.subscribe(prevSpy);
    component.replay.subscribe(replaySpy);
    component.next.subscribe(nextSpy);
    component.dismiss.subscribe(dismissSpy);

    const ctx: MomentPlaybackContext = { query: 'fear', moments, index: 0 };
    fixture.componentRef.setInput('momentContext', ctx);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.index-pill')?.textContent?.trim()).toBe('1 / 2');
    expect(root.querySelector('.time-pill')?.textContent?.trim()).toBe('1:35');
    expect(root.querySelector('.query-label')?.textContent).toContain('fear');
    expect(root.querySelector('.moment-quote')?.textContent).toContain(
      'God has not given us a spirit of fear.',
    );

    const buttons = [...root.querySelectorAll<HTMLButtonElement>('.transport-btn')];
    expect(buttons[0].disabled).toBe(true); // Prev disabled at index 0
    expect(buttons[2].disabled).toBe(false); // Next enabled

    buttons[1].click();
    expect(replaySpy).toHaveBeenCalledOnce();
    buttons[2].click();
    expect(nextSpy).toHaveBeenCalledOnce();

    root.querySelector<HTMLButtonElement>('.dismiss-btn')!.click();
    expect(dismissSpy).toHaveBeenCalledOnce();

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

  it('emits copyLink, share, and saveNote with the active moment', () => {
    const fixture = TestBed.createComponent(MomentBannerComponent);
    const component = fixture.componentInstance;
    const copySpy = vi.fn();
    const shareSpy = vi.fn();
    const noteSpy = vi.fn();
    component.copyLink.subscribe(copySpy);
    component.share.subscribe(shareSpy);
    component.saveNote.subscribe(noteSpy);

    fixture.componentRef.setInput('momentContext', {
      query: 'fear',
      moments,
      index: 1,
    });
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const actionButtons = [
      ...root.querySelectorAll<HTMLButtonElement>('.moment-action-btn'),
    ];
    expect(root.querySelector('.transport-row')?.getAttribute('role')).toBe('group');
    expect(root.querySelector('.moment-actions-row')?.getAttribute('role')).toBe('group');
    expect(actionButtons).toHaveLength(3);
    expect(actionButtons[0].textContent).toContain('Copy link');
    expect(actionButtons[1].textContent).toContain('Share');
    expect(actionButtons[2].textContent).toContain('Save note');

    actionButtons[0].click();
    actionButtons[1].click();
    actionButtons[2].click();

    expect(copySpy).toHaveBeenCalledWith(moments[1]);
    expect(shareSpy).toHaveBeenCalledWith(moments[1]);
    expect(noteSpy).toHaveBeenCalledWith(moments[1]);
  });
});
