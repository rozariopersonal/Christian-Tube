import { routes } from './app.routes';

describe('app.routes mobile-canonical redirects', () => {
  const shellRoute = routes.find((r) => r.path === '' && Array.isArray(r.children));
  const children = shellRoute?.children ?? [];

  const expectedRedirects: ReadonlyArray<[string, string]> = [
    ['profile', '/settings'],
    ['saved-scriptures', '/saved'],
    ['admin-users', '/admin/users'],
    ['audio/youtube', '/audio'],
    ['audio/archive', '/audio'],
    ['audio/songs', '/audio'],
  ];

  for (const [from, to] of expectedRedirects) {
    it(`redirects /${from} to ${to}`, () => {
      const match = children.find((r) => r.path === from);
      expect(match).toBeDefined();
      expect(match?.pathMatch).toBe('full');
      expect(match?.redirectTo).toBe(to);
    });
  }
});
