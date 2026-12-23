const renderOrigin = 'https://christianapp-prod-v2.onrender.com';

export function isAllowedV2WebSubOrigin(configured?: string, approvedCloudRun?: string): boolean {
  const origin = configured?.replace(/\/$/, '');
  if (origin === renderOrigin) return true;
  if (!origin || origin !== approvedCloudRun?.replace(/\/$/, '')) return false;
  try {
    const url = new URL(origin);
    return url.protocol === 'https:' && url.origin === origin && url.hostname.endsWith('.run.app');
  } catch {
    return false;
  }
}
