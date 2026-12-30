import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { WebAnalyticsService } from '../analytics/web-analytics.service';
import { UserSyncService } from '../services/user-sync.service';
import { APP_COLOR_THEMES, ThemeService, computeAccentText } from './theme.service';

function luminance(hex: string): number {
  const clean = hex.replace('#', '');
  const channel = (i: number) => {
    const v = parseInt(clean.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return x > y ? (x + 0.05) / (y + 0.05) : (y + 0.05) / (x + 0.05);
}

function mixHex(a: string, b: string, t: number): string {
  const cleanA = a.replace('#', '');
  const cleanB = b.replace('#', '');
  const mix = (i: number) => {
    const c1 = parseInt(cleanA.slice(i, i + 2), 16);
    const c2 = parseInt(cleanB.slice(i, i + 2), 16);
    return Math.round(c1 + (c2 - c1) * t)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${mix(0)}${mix(2)}${mix(4)}`;
}

describe('computeAccentText', () => {
  it('guarantees WCAG AA >= 4.5:1 contrast across all accents and accent-soft fills in light, dark, and AMOLED themes', () => {
    const modes: Array<{ dark: boolean; amoled: boolean; surfaces: string[] }> = [
      { dark: false, amoled: false, surfaces: ['#F8FAFC', '#FFFFFF', '#F1F5F9'] },
      { dark: true, amoled: false, surfaces: ['#0F172A', '#1E293B', '#162032', '#283548'] },
      { dark: true, amoled: true, surfaces: ['#000000', '#0A0A0A', '#141414', '#1C1C1C'] },
    ];

    for (const mode of modes) {
      for (const theme of APP_COLOR_THEMES) {
        const ink = computeAccentText(theme.color, mode.dark, mode.amoled);
        expect(ink).toMatch(/^#[0-9a-f]{6}$/i);
        for (const surface of mode.surfaces) {
          expect(contrast(ink, surface)).toBeGreaterThanOrEqual(4.5);
          expect(contrast(ink, mixHex(surface, theme.color, 0.14))).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});

describe('ThemeService', () => {
  let service: ThemeService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        ThemeService,
        { provide: AuthService, useValue: { isAuthenticated: () => false } },
        { provide: UserSyncService, useValue: { enqueuePreference: () => undefined } },
        { provide: WebAnalyticsService, useValue: { trackSettingChange: () => undefined } },
      ],
    });
    service = TestBed.inject(ThemeService);
    TestBed.flushEffects();
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('applies theme mode, AMOLED flag, accent color, and --accent-text to documentElement', () => {
    const root = document.documentElement;

    service.setThemeMode('dark', false);
    service.setAmoled(true, false);
    service.setColorTheme('amber', false);
    TestBed.flushEffects();

    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(root.getAttribute('data-amoled')).toBe('true');
    expect(root.getAttribute('data-accent')).toBe('amber');
    expect(root.style.getPropertyValue('--accent').toLowerCase()).toBe('#f59e0b');
    expect(root.style.getPropertyValue('--accent-text')).toMatch(/^#[0-9a-f]{6}$/i);

    service.setThemeMode('light', false);
    TestBed.flushEffects();

    expect(root.getAttribute('data-theme')).toBe('light');
    expect(root.getAttribute('data-amoled')).toBe('false');
    expect(contrast(root.style.getPropertyValue('--accent-text'), '#FFFFFF')).toBeGreaterThanOrEqual(
      4.5,
    );
  });
});
