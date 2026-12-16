import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { AuthService } from './core/auth/auth.service';
import { MainShellComponent } from './core/layout/main-shell.component';
import { ContentPreferencesService } from './core/services/content-preferences.service';
import { VideoFeedComponent } from './features/videos/pages/video-feed.component';

const adminGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.isAdmin() || (await auth.checkIsAdmin())) {
    return true;
  }
  return router.createUrlTree(['/videos']);
};

export const routes: Routes = [
  {
    path: 'onboarding',
    loadComponent: () =>
      import('./features/onboarding/pages/onboarding.component').then(
        (m) => m.OnboardingComponent,
      ),
  },
  {
    path: '',
    component: MainShellComponent,
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: () => inject(ContentPreferencesService).defaultRoute(),
      },
      { path: 'feed', component: VideoFeedComponent },
      {
        path: 'subscriptions',
        loadComponent: () =>
          import('./features/videos/pages/subscriptions.component').then(
            (m) => m.SubscriptionsComponent,
          ),
      },
      {
        path: 'history',
        loadComponent: () =>
          import('./features/videos/pages/history.component').then(
            (m) => m.HistoryComponent,
          ),
      },
      {
        path: 'watch-later',
        loadComponent: () =>
          import('./features/videos/pages/watch-later.component').then(
            (m) => m.WatchLaterComponent,
          ),
      },
      {
        path: 'playlists',
        loadComponent: () =>
          import('./features/videos/pages/playlists.component').then(
            (m) => m.PlaylistsComponent,
          ),
      },
      {
        path: 'playlists/:id',
        loadComponent: () =>
          import('./features/videos/pages/playlist-detail.component').then(
            (m) => m.PlaylistDetailComponent,
          ),
      },
      {
        path: 'shorts',
        loadComponent: () =>
          import('./features/videos/pages/shorts.component').then(
            (m) => m.ShortsComponent,
          ),
      },
      {
        path: 'words',
        loadComponent: () =>
          import('./features/words/pages/words-feed.component').then(
            (m) => m.WordsFeedComponent,
          ),
      },
      {
        path: 'watch/:id',
        loadComponent: () =>
          import('./features/videos/pages/watch-video.component').then(
            (m) => m.WatchVideoComponent,
          ),
      },
      {
        path: 'channels',
        loadComponent: () =>
          import('./features/channels/pages/channels.component').then(
            (m) => m.ChannelsComponent,
          ),
      },
      {
        path: 'channels/:id',
        loadComponent: () =>
          import('./features/channels/pages/channel-detail.component').then(
            (m) => m.ChannelDetailComponent,
          ),
      },
      {
        path: 'search',
        loadComponent: () =>
          import('./features/videos/pages/search.component').then(
            (m) => m.SearchComponent,
          ),
      },
      {
        path: 'bible',
        loadComponent: () =>
          import('./features/bible/pages/bible-reader.component').then(
            (m) => m.BibleReaderComponent,
          ),
      },
      {
        path: 'bible/search',
        loadComponent: () =>
          import('./features/bible/pages/bible-search.component').then(
            (m) => m.BibleSearchPageComponent,
          ),
      },
      {
        path: 'bible/:version/:book/:chapter',
        loadComponent: () =>
          import('./features/bible/pages/bible-reader.component').then(
            (m) => m.BibleReaderComponent,
          ),
      },
      {
        path: 'bible/:version/:book/:chapter/:verse',
        loadComponent: () =>
          import('./features/bible/pages/bible-reader.component').then(
            (m) => m.BibleReaderComponent,
          ),
      },
      {
        path: 'books',
        loadComponent: () =>
          import('./features/books/pages/books-catalog.component').then(
            (m) => m.BooksCatalogComponent,
          ),
      },
      {
        path: 'books/:id',
        loadComponent: () =>
          import('./features/books/pages/book-reader.component').then(
            (m) => m.BookReaderComponent,
          ),
      },
      {
        path: 'books/:id/chapter/:chapter',
        loadComponent: () =>
          import('./features/books/pages/book-reader.component').then(
            (m) => m.BookReaderComponent,
          ),
      },
      {
        path: 'articles',
        loadComponent: () =>
          import('./features/articles/pages/articles-browser.component').then(
            (m) => m.ArticlesBrowserComponent,
          ),
      },
      {
        path: 'article/:id',
        loadComponent: () =>
          import('./features/articles/pages/article-reader.component').then(
            (m) => m.ArticleReaderComponent,
          ),
      },
      {
        path: 'library',
        loadComponent: () =>
          import('./features/library/pages/library-hub.component').then(
            (m) => m.LibraryHubComponent,
          ),
      },
      {
        path: 'songs',
        loadComponent: () =>
          import('./features/songs/pages/songs-library.component').then(
            (m) => m.SongsLibraryComponent,
          ),
      },
      {
        path: 'song/:id',
        loadComponent: () =>
          import('./features/songs/pages/song-reader.component').then(
            (m) => m.SongReaderComponent,
          ),
      },
      {
        path: 'audio',
        loadComponent: () =>
          import('./features/audio/pages/audio-library.component').then(
            (m) => m.AudioLibraryComponent,
          ),
      },
      {
        path: 'audio/series/:id',
        loadComponent: () =>
          import('./features/audio/pages/audio-series-detail.component').then(
            (m) => m.AudioSeriesDetailComponent,
          ),
      },
      {
        path: 'profile/ask-ai',
        loadComponent: () =>
          import('./features/settings/pages/ask-ai-settings.component').then(
            (m) => m.AskAiSettingsComponent,
          ),
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('./features/settings/pages/settings.component').then(
            (m) => m.SettingsComponent,
          ),
      },
      {
        path: 'admin/users',
        loadComponent: () =>
          import('./features/settings/pages/admin-users.component').then(
            (m) => m.AdminUsersComponent,
          ),
      },
      {
        path: 'admin/analytics',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/admin/pages/admin-analytics.component').then(
            (m) => m.AdminAnalyticsComponent,
          ),
      },
      {
        path: 'curated-videos',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/curated/pages/curated-videos.component').then(
            (m) => m.CuratedVideosComponent,
          ),
      },
      {
        path: 'curated-videos/:id',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/curated/pages/curated-video-detail.component').then(
            (m) => m.CuratedVideoDetailComponent,
          ),
      },
      {
        path: 'video-groups/edit',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/curated/pages/group-editor.component').then(
            (m) => m.GroupEditorComponent,
          ),
      },
      {
        path: 'submit-video',
        loadComponent: () =>
          import('./features/curated/pages/submit-video.component').then(
            (m) => m.SubmitVideoComponent,
          ),
      },
      {
        path: 'request-video',
        loadComponent: () =>
          import('./features/curated/pages/submit-video.component').then(
            (m) => m.SubmitVideoComponent,
          ),
      },
      {
        path: 'design-system',
        loadComponent: () =>
          import('./features/design-system/pages/design-system-gallery.component').then(
            (m) => m.DesignSystemGalleryComponent,
          ),
      },
    ],
  },
  {
    path: '**',
    redirectTo: () => inject(ContentPreferencesService).defaultRoute(),
  },
];
