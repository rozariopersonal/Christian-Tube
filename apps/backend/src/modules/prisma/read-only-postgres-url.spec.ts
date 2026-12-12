import { asReadOnlyPostgresUrl } from './read-only-postgres-url';

describe('asReadOnlyPostgresUrl', () => {
  it('adds the read-only session option without dropping existing options', () => {
    const result = new URL(asReadOnlyPostgresUrl('postgresql://user:pass@localhost/db?sslmode=require&options=-c%20search_path%3Dpublic'));

    expect(result.searchParams.get('sslmode')).toBe('require');
    expect(result.searchParams.get('options')).toBe('-c search_path=public -c default_transaction_read_only=on');
  });

  it('does not duplicate an existing read-only setting and leaves malformed input untouched', () => {
    const configured = 'postgresql://localhost/db?options=-c%20default_transaction_read_only%3Don';
    expect(asReadOnlyPostgresUrl(configured)).toBe(configured);
    expect(asReadOnlyPostgresUrl('not a database url')).toBe('not a database url');
  });
});
