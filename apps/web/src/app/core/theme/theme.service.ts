import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { WebAnalyticsService } from '../analytics/web-analytics.service';
import { UserSyncService } from '../services/user-sync.service';

export type ThemeMode = 'system' | 'light' | 'dark';

export type AppColorThemeId =
  | 'blue'
  | 'red'
  | 'green'
  | 'purple'
  | 'amber'
  | 'pink'
  | 'teal'
  | 'youtubeBlack'
  | 'midnightBlue'
  | 'forestGreen'
  | 'deepTeal'
  | 'plum'
  | 'burgundy';

export interface AppColorTheme {
  id: AppColorThemeId;
  name: string;
  color: string;
}

export const APP_COLOR_THEMES: readonly AppColorTheme[] = [
  { id: 'blue', name: 'Sapphire Blue', color: '#3B82F6' },
  { id: 'red', name: 'Royal Crimson', color: '#DC2626' },
  { id: 'green', name: 'Emerald Green', color: '#10B981' },
  { id: 'purple', name: 'Violet Purple', color: '#8B5CF6' },
  { id: 'amber', name: 'Warm Amber', color: '#F59E0B' },
  { id: 'pink', name: 'Rose Pink', color: '#EC4899' },
  { id: 'teal', name: 'Cyan Teal', color: '#06B6D4' },
  { id: 'youtubeBlack', name: 'YouTube Black', color: '#000000' },
  { id: 'midnightBlue', name: 'Midnight Blue', color: '#1E40AF' },
  { id: 'forestGreen', name: 'Forest Green', color: '#166534' },
  { id: 'deepTeal', name: 'Deep Teal', color: '#115E59' },
  { id: 'plum', name: 'Deep Plum', color: '#6B21A8' },
  { id: 'burgundy', name: 'Burgundy', color: '#9F1239' },
];

export const APP_FONT_FAMILIES = [
  'Inter',
  'Outfit',
  'Roboto',
  'Poppins',
  'Nunito',
  'Playfair Display',
] as const;

export type AppFontFamily = (typeof APP_FONT_FAMILIES)[number];

const LAZY_GOOGLE_FONTS: Partial<Record<AppFontFamily, string>> = {
  Roboto: 'https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap',
  Poppins: 'https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap',
  Nunito: 'https://fonts.googleapis.com/css2?family=Nunito:wght@400;500;600;700&display=swap',
  'Playfair Display':
    'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;600;700&display=swap',
};

const KEY_THEME_MODE = 'theme_mode';
const KEY_COLOR_THEME = 'color_theme';
const KEY_AMOLED = 'is_amoled';
const KEY_APP_FONT = 'app_font_family';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

function relativeLuminance(hex: string): number {
  const [rRaw, gRaw, bRaw] = hexToRgb(hex);
  const r = rRaw / 255;
  const g = gRaw / 255;
  const b = bRaw / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(a: string, b: string): number {
  const x = relativeLuminance(a);
  const y = relativeLuminance(b);
  return x > y ? (x + 0.05) / (y + 0.05) : (y + 0.05) / (x + 0.05);
}

function lerpHex(from: string, to: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(from);
  const [r2, g2, b2] = hexToRgb(to);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

/**
 * Matches mobile `AppTokens.accentText`: blends accent toward the active theme's
 * primary surface ink until it reaches WCAG AA (4.5:1) against bg, surface, and
 * surface-variant.
 */
export function computeAccentText(accentHex: string, dark: boolean, amoled: boolean): string {
  const surfaceInk = dark ? (amoled ? '#FFFFFF' : '#F8FAFC') : '#0F172A';
  const surfaces = dark
    ? amoled
      ? ['#000000', '#0A0A0A', '#141414']
      : ['#0F172A', '#1E293B', '#162032']
    : ['#F8FAFC', '#FFFFFF', '#F1F5F9'];

  for (let step = 0; step <= 20; step++) {
    const candidate = lerpHex(accentHex, surfaceInk, step / 20);
    if (surfaces.every((s) => contrastRatio(candidate, s) >= 4.5)) {
      return candidate;
    }
  }
  return surfaceInk;
}

function contrastOnColor(hex: string): string {
  return relativeLuminance(hex) > 0.179 ? '#0F172A' : '#FFFFFF';
}

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly doc = inject(DOCUMENT);
  private readonly auth = inject(AuthService);
  private readonly userSync = inject(UserSyncService);
  private readonly analytics = inject(WebAnalyticsService);
  private readonly systemDark = signal(
    typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches,
  );

  readonly themeMode = signal<ThemeMode>(this.readThemeMode());
  readonly colorTheme = signal<AppColorTheme>(this.readColorTheme());
  readonly isAmoled = signal<boolean>(this.readAmoled());
  readonly appFont = signal<AppFontFamily>(this.readAppFont());

  readonly isDark = computed(() => {
    const mode = this.themeMode();
    if (mode === 'dark') return true;
    if (mode === 'light') return false;
    return this.systemDark();
  });

  constructor() {
    if (typeof window !== 'undefined' && window.matchMedia) {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      mql.addEventListener?.('change', (e) => this.systemDark.set(e.matches));
    }

    effect(() => {
      const root = this.doc.documentElement;
      const dark = this.isDark();
      const amoled = this.isAmoled();
      const accent = this.colorTheme();
      const font = this.appFont();

      // Black needs a light foreground accent on dark surfaces. The swatch
      // retains its original color in the picker.
      const effectiveAccent =
        accent.id === 'youtubeBlack' && dark
          ? amoled
            ? '#FFFFFF'
            : '#F8FAFC'
          : accent.color;

      const accentText = computeAccentText(effectiveAccent, dark, amoled);

      root.setAttribute('data-theme', dark ? 'dark' : 'light');
      root.setAttribute('data-amoled', dark && amoled ? 'true' : 'false');
      root.setAttribute('data-accent', accent.id);
      root.style.setProperty('--accent', effectiveAccent);
      root.style.setProperty('--accent-text', accentText);
      root.style.setProperty('--on-accent', contrastOnColor(accentText));

      this.ensureFontLoaded(font);
      this.doc.body.style.fontFamily = `'${font}', system-ui, -apple-system, sans-serif`;

      const metaTheme = this.doc.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute(
          'content',
          dark ? (amoled ? '#000000' : '#0F172A') : '#F8FAFC',
        );
      }
    });
  }

  setThemeMode(mode: ThemeMode, sync = true): void {
    const prev = this.themeMode();
    this.themeMode.set(mode);
    this.writeStorage(KEY_THEME_MODE, mode);
    if (sync) {
      this.analytics.trackSettingChange('themeMode', prev, mode);
      if (this.auth.isAuthenticated()) {
        this.userSync.enqueuePreference('themeMode', mode);
      }
    }
  }

  setColorTheme(id: AppColorTheme['id'], sync = true): void {
    const prev = this.colorTheme().id;
    const found = APP_COLOR_THEMES.find((c) => c.id === id) ?? APP_COLOR_THEMES[0];
    this.colorTheme.set(found);
    this.writeStorage(KEY_COLOR_THEME, found.id);
    if (sync) {
      this.analytics.trackSettingChange('accentColor', prev, found.id);
      if (this.auth.isAuthenticated()) {
        this.userSync.enqueuePreference('accentColor', found.id);
      }
    }
  }

  setAmoled(enabled: boolean, sync = true): void {
    const prev = this.isAmoled();
    this.isAmoled.set(enabled);
    this.writeStorage(KEY_AMOLED, String(enabled));
    if (sync) {
      this.analytics.trackSettingChange('isAmoled', prev, enabled);
    }
  }

  setAppFont(font: AppFontFamily, sync = true): void {
    const prev = this.appFont();
    this.appFont.set(font);
    this.writeStorage(KEY_APP_FONT, font);
    if (sync) {
      this.analytics.trackSettingChange('appFont', prev, font);
    }
  }

  private ensureFontLoaded(font: AppFontFamily): void {
    const href = LAZY_GOOGLE_FONTS[font];
    if (!href || !this.doc.head) return;
    if (this.doc.head.querySelector(`link[data-ca-font="${font}"]`)) return;
    const link = this.doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.setAttribute('data-ca-font', font);
    this.doc.head.appendChild(link);
  }

  private readAppFont(): AppFontFamily {
    const raw = this.readStorage(KEY_APP_FONT);
    return APP_FONT_FAMILIES.find((f) => f === raw) ?? 'Inter';
  }

  private readThemeMode(): ThemeMode {
    const raw = this.readStorage(KEY_THEME_MODE);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
    return 'system';
  }

  private readColorTheme(): AppColorTheme {
    const raw = this.readStorage(KEY_COLOR_THEME);
    return APP_COLOR_THEMES.find((c) => c.id === raw) ?? APP_COLOR_THEMES[0];
  }

  private readAmoled(): boolean {
    return this.readStorage(KEY_AMOLED) === 'true';
  }

  private readStorage(key: string): string | null {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }

  private writeStorage(key: string, value: string): void {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
}
