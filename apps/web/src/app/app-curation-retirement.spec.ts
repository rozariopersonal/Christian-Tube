import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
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

@Component({ template: '' })
class DestinationProbe {}

describe('Legacy curation bookmarks', () => {
  beforeEach(() => {
    const redirects = (routes.find((route) => route.path === '')?.children ?? [])
      .filter((route) => retiredPaths.includes(route.path ?? ''));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          ...redirects,
          { path: 'feed', component: DestinationProbe },
          { path: 'watch/:id', component: DestinationProbe },
        ]),
      ],
    });
  });

  it('opens the ordinary player for a saved curation detail URL', async () => {
    await RouterTestingHarness.create('/curated-videos/abc12345678');
    expect(TestBed.inject(Router).url).toBe('/watch/abc12345678');
  });

  it('opens the feed rather than loading the old submission editor', async () => {
    await RouterTestingHarness.create('/submit-video');
    expect(TestBed.inject(Router).url).toBe('/feed');
  });
});
