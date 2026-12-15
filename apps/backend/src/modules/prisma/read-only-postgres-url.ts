/** Add a PostgreSQL session default that makes every implicit transaction read-only. */
export function asReadOnlyPostgresUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    const options = url.searchParams.get('options')?.trim() || '';
    if (!options.includes('default_transaction_read_only=on')) {
      url.searchParams.set(
        'options',
        `${options} -c default_transaction_read_only=on`.trim(),
      );
    }
    return url.toString();
  } catch {
    return rawUrl;
  }
}
