import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Video } from '../../features/videos/models/video.model';
import { PlaylistService } from '../../features/videos/services/playlist.service';
import { VideoLibraryService } from '../../features/videos/services/video-library.service';
import { VideoWatchedOverlaysComponent } from './video-watched-overlays.component';

function makeVideo(overrides: Partial<Video> = {}): Video {
  return {
    id: 'vid-1',
    title: 'Walk in the Spirit',
    thumbnailUrl: 'https://example.com/thumb.jpg',
    channelId: 'ch-1',
    channelTitle: 'Grace Church',
    viewCount: 1200,
    publishedAt: '2026-01-01T00:00:00Z',
    duration: '10:00',
    isLive: false,
    ...overrides,
  };
}

describe('VideoWatchedOverlaysComponent', () => {
  let fixture: ComponentFixture<VideoWatchedOverlaysComponent>;
  let library: VideoLibraryService;
  let playlists: PlaylistService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [VideoWatchedOverlaysComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    library = TestBed.inject(VideoLibraryService);
    playlists = TestBed.inject(PlaylistService);
    fixture = TestBed.createComponent(VideoWatchedOverlaysComponent);
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('renders N% · In progress, Watch Later, and Playlist badges', () => {
    const video = makeVideo({ id: 'vid-ov-1' });
    library.recordProgress(video, 240, 600);
    library.toggleWatchLater(video);
    playlists.createPlaylist('Favorites Study', null, video);
    playlists.createPlaylist('Sunday Prep', null, video);

    fixture.componentRef.setInput('videoId', 'vid-ov-1');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.in-progress-badge')?.textContent).toContain('40% · In progress');
    expect(el.querySelector('.watch-later-badge')?.textContent).toContain('Watch Later');
    expect(el.querySelector('.playlist-badge')?.textContent).toContain('Sunday Prep +1');
    expect(el.querySelector('.progress-track')).not.toBeNull();
  });

  it('suppresses watch status badges when showWatchStatusBadges is false', () => {
    const video = makeVideo({ id: 'vid-ov-2' });
    library.markWatched(video);
    library.toggleWatchLater(video);

    fixture.componentRef.setInput('videoId', 'vid-ov-2');
    fixture.componentRef.setInput('showWatchStatusBadges', false);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.watched-badge')).toBeNull();
    expect(el.querySelector('.in-progress-badge')).toBeNull();
    expect(el.querySelector('.watch-later-badge')?.textContent).toContain('Watch Later');
  });
});
