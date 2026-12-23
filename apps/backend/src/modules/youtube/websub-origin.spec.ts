import { isAllowedV2WebSubOrigin } from './websub-origin';

describe('production WebSub origin', () => {
  const cloudRun = 'https://christianapp-prod-v2-123.us-west1.run.app';

  it('preserves the Render production origin', () => {
    expect(isAllowedV2WebSubOrigin('https://christianapp-prod-v2.onrender.com/')).toBe(true);
  });

  it('accepts only the explicitly approved Cloud Run origin', () => {
    expect(isAllowedV2WebSubOrigin(cloudRun + '/', cloudRun)).toBe(true);
    expect(isAllowedV2WebSubOrigin(cloudRun)).toBe(false);
    expect(isAllowedV2WebSubOrigin(cloudRun, 'https://other.run.app')).toBe(false);
  });

  it.each([
    undefined, 'not a URL', 'http://service.run.app', 'https://service.run.app.evil.test',
    'https://user@service.run.app', 'https://service.run.app/path',
    'https://service.run.app?x=1', 'https://service.run.app#fragment',
  ])('rejects an invalid approved origin %s', (origin) => {
    expect(isAllowedV2WebSubOrigin(origin, origin)).toBe(false);
  });
});
