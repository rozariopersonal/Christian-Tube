import { TestBed } from '@angular/core/testing';
import { ShellVisibilityService } from './shell-visibility.service';

describe('ShellVisibilityService', () => {
  let service: ShellVisibilityService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ShellVisibilityService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('defaults to visible chrome', () => {
    expect(service.shortPlaying()).toBe(false);
    expect(service.explicitlyHidden()).toBe(false);
    expect(service.hideChrome()).toBe(false);
  });

  it('hides chrome while a Short is playing and restores when stopped', () => {
    service.setShortPlaying(true);
    expect(service.shortPlaying()).toBe(true);
    expect(service.hideChrome()).toBe(true);

    service.setShortPlaying(false);
    expect(service.shortPlaying()).toBe(false);
    expect(service.hideChrome()).toBe(false);
  });

  it('keeps chrome hidden if either shortPlaying or explicitlyHidden is true', () => {
    service.setShortPlaying(true);
    service.setExplicitlyHidden(true);
    expect(service.hideChrome()).toBe(true);

    service.setShortPlaying(false);
    expect(service.hideChrome()).toBe(true);

    service.setExplicitlyHidden(false);
    expect(service.hideChrome()).toBe(false);
  });
});
