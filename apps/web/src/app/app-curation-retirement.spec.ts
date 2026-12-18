import { routes } from './app.routes';

const retiredPaths = [
  'curated-videos', 'curated-videos/:id', 'submit-video',
  'request-video', 'video-groups/edit',
];

describe('Retired curation routes', () => {
  it('redirects old links instead of loading curation screens', () => {
    const children = routes.find((route) => route.path === '')?.children ?? [];
    for (const path of retiredPaths) {
      const route = children.find((entry) => entry.path === path);
      expect(route?.redirectTo).toBe(path === 'curated-videos/:id' ? '/watch/:id' : '/feed');
      expect(route?.pathMatch).toBe('full');
      expect(route?.loadComponent).toBeUndefined();
    }
    expect(children.find((route) => route.path === 'watch/:id')?.loadComponent).toBeDefined();
    expect(children.find((route) => route.path === 'channels')?.loadComponent).toBeDefined();
  });
});
