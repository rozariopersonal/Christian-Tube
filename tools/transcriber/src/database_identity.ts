export function approvedV2Url(value: string, expectedUser = process.env.PROD_V2_DATABASE_USER): boolean {
  try {
    const url = new URL(value);
    if (!['postgres:', 'postgresql:'].includes(url.protocol)) return false;
    if (url.hostname === 'pooled.db.prisma.io') {
      return Boolean(expectedUser && decodeURIComponent(url.username) === expectedUser &&
        url.pathname === '/postgres' && (!url.port || url.port === '5432'));
    }
    return /^ep-misty-queen-boz3phuo(?:-pooler)?\./.test(url.hostname);
  } catch {
    return false;
  }
}
