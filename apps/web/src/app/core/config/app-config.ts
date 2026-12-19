import { isDevMode } from '@angular/core';

export const ENVIRONMENTS = ['alpha', 'beta', 'prod'] as const;
export type AppEnvironment = typeof ENVIRONMENTS[number];
export const ENVIRONMENT_STORAGE_KEY = 'app_environment';

export interface RuntimeConfig {
  apiBaseUrl?: string;
  environment?: AppEnvironment;
  environmentSwitching?: boolean;
  apiBaseUrls?: Partial<Record<AppEnvironment, string>>;
}

const runtime = typeof window !== 'undefined'
  ? (window as { __APP_CONFIG__?: RuntimeConfig }).__APP_CONFIG__
  : undefined;

const defaultUrls: Record<AppEnvironment, string> = {
  alpha: 'https://christianapp-alpha.onrender.com',
  beta: 'https://christianapp-beta.onrender.com',
  prod: 'https://christianapp-zjdh.onrender.com',
};

export function readEnvironment(
  config: RuntimeConfig | undefined = runtime,
  storage?: Pick<Storage, 'getItem'>,
): AppEnvironment {
  if (config?.environmentSwitching) {
    try {
      const selected = (storage ?? localStorage).getItem(ENVIRONMENT_STORAGE_KEY);
      if (ENVIRONMENTS.includes(selected as AppEnvironment)) return selected as AppEnvironment;
    } catch {
      // Storage may be unavailable.
    }
  }
  return config?.environment ?? 'prod';
}

export const activeEnvironment = readEnvironment();
const localBackend = typeof window !== 'undefined' && isDevMode() &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

export const AppConfig = {
  instanceId: 'christian_tube',
  appName: 'ChristianApp',
  environmentSwitching: runtime?.environmentSwitching === true,
  apiBaseUrl: runtime?.environmentSwitching
    ? runtime.apiBaseUrls?.[activeEnvironment] || defaultUrls[activeEnvironment]
    : runtime?.apiBaseUrl || (localBackend ? 'http://127.0.0.1:3000' : defaultUrls.prod),
  releasesRepo: 'rozariopersonal/Christian-Tube-Releases',
  googleClientId: '269717576774-u01upfu4n1nit8o2t5bclteihvl9qv75.apps.googleusercontent.com',
  defaultCategories: [
    'All', 'Worship', 'Sermons', 'Testimonies', 'Bible Study', 'Youth', 'Gospel Music', 'Kids',
  ],
  defaultBibleVersion: 'NASB',
} as const;
