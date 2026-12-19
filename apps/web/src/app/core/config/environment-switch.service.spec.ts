import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { IndexedDbCacheService } from '../storage/indexed-db-cache.service';
import { AppConfig, ENVIRONMENT_STORAGE_KEY } from './app-config';
import { EnvironmentSwitchService, RELOAD_APP } from './environment-switch.service';

describe('EnvironmentSwitchService', () => {
  const auth = { signOut: vi.fn() };
  const cache = { close: vi.fn().mockResolvedValue(undefined) };
  const reload = vi.fn();
  const original = AppConfig.environmentSwitching;

  beforeEach(() => {
    Object.defineProperty(AppConfig, 'environmentSwitching', { value: true, configurable: true });
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: IndexedDbCacheService, useValue: cache },
        { provide: RELOAD_APP, useValue: reload },
      ],
    });
  });

  afterEach(() => {
    Object.defineProperty(AppConfig, 'environmentSwitching', { value: original, configurable: true });
    localStorage.clear();
    sessionStorage.clear();
  });

  it('signs out, clears storage and saves the selected environment before reloading', async () => {
    localStorage.setItem('user', 'old');
    sessionStorage.setItem('session', 'old');
    const service = TestBed.inject(EnvironmentSwitchService);
    const target = service.current === 'beta' ? 'prod' : 'beta';
    await service.switchTo(target);
    expect(auth.signOut).toHaveBeenCalledOnce();
    expect(cache.close).toHaveBeenCalledOnce();
    expect(localStorage.getItem('user')).toBeNull();
    expect(sessionStorage.length).toBe(0);
    expect(localStorage.getItem(ENVIRONMENT_STORAGE_KEY)).toBe(target);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('does nothing when selecting the current environment', async () => {
    const service = TestBed.inject(EnvironmentSwitchService);
    await service.switchTo(service.current);
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('does nothing when switching is disabled', async () => {
    Object.defineProperty(AppConfig, 'environmentSwitching', { value: false, configurable: true });
    const service = TestBed.inject(EnvironmentSwitchService);
    await service.switchTo(service.current === 'beta' ? 'prod' : 'beta');
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});
