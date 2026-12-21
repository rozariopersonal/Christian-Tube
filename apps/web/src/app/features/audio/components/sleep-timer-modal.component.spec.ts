import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AudioPlayerService } from '../services/audio-player.service';
import { SleepTimerModalComponent } from './sleep-timer-modal.component';

describe('SleepTimerModalComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SleepTimerModalComponent],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('marks active sleep timer preset with aria-pressed and shows status region', () => {
    const fixture = TestBed.createComponent(SleepTimerModalComponent);
    const player = TestBed.inject(AudioPlayerService);

    player.sleepTimerMode.set('end_of_track');
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const status = root.querySelector('.sleep-status');
    expect(status?.getAttribute('role')).toBe('status');
    expect(status?.textContent).toContain('Stops at end of current track');

    const activeBtn = root.querySelector('.sleep-opt.active');
    expect(activeBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(activeBtn?.textContent).toContain('End of track');
  });

  it('closes on Escape key press', () => {
    const fixture = TestBed.createComponent(SleepTimerModalComponent);
    const closedSpy = vi.fn();
    fixture.componentInstance.closed.subscribe(closedSpy);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closedSpy).toHaveBeenCalledOnce();
  });
});
