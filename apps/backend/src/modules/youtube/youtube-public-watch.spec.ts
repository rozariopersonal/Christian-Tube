import { publicChannelVideoItem, publicWatchItem } from './youtube-public-watch';

const id = 'abcdefghijk';
const channel = 'UC' + 'a'.repeat(22);
const date = new Date('2026-01-01T00:00:00Z');
const player = () => ({
  playabilityStatus: { status: 'OK', playableInEmbed: true },
  videoDetails: { videoId: id, channelId: channel, isPrivate: false, isLiveContent: false,
    lengthSeconds: '125', title: 'A "quoted" {title}', author: 'Author', viewCount: '12',
    thumbnail: { thumbnails: [{ url: 'https://example.org/image.jpg' }] } },
  microformat: { playerMicroformatRenderer: { isUnlisted: false } },
  captions: { playerCaptionsTracklistRenderer: { captionTracks: [{}] } },
});
const html = (value: unknown) => '<script>var ytInitialPlayerResponse = ' + JSON.stringify(value) + ';</script>';

describe('public watch verification', () => {
  it('requires a matching completed channel listing with a resolved duration', () => {
    const video = { videoId: id, title: 'Video', thumbnail: '', durationSeconds: 3601, isLiveOrUpcoming: false };
    expect(publicChannelVideoItem(video, id, channel, date)).toMatchObject({
      id, snippet: { channelId: channel }, contentDetails: { duration: 'PT1H1S' }, status: { privacyStatus: 'public' },
    });
    for (const changes of [{ videoId: 'other' }, { title: '' }, { isLiveOrUpcoming: true },
      { isLiveOrUpcoming: undefined }, { durationSeconds: 0 }, { durationSeconds: NaN }, { durationSeconds: -1 }]) {
      expect(publicChannelVideoItem({ ...video, ...changes }, id, channel, date)).toBeNull();
    }
    expect(publicChannelVideoItem(video, id, channel, new Date('invalid'))).toBeNull();
  });

  it('maps an explicitly public, completed video for its expected channel', () => {
    const result = publicWatchItem(html(player()), id, channel, date);
    expect(result).toMatchObject({ id, snippet: { channelId: channel, title: 'A "quoted" {title}',
      publishedAt: date.toISOString(), liveBroadcastContent: 'none' },
      contentDetails: { duration: 'PT2M5S', caption: true }, statistics: { viewCount: '12' },
      status: { privacyStatus: 'public', embeddable: true } });
  });

  it.each([
    { videoId: 'other' }, { channelId: 'other' }, { isPrivate: true }, { isPrivate: undefined },
    { isLiveContent: true }, { isLiveContent: undefined }, { isLive: true }, { isUpcoming: true }, { isLiveNow: true },
    { lengthSeconds: '0' }, { lengthSeconds: 'invalid' }, { title: '' },
  ])('rejects unverifiable video details %o', (changes) => {
    const value = player();
    expect(publicWatchItem(html({ ...value, videoDetails: { ...value.videoDetails, ...changes } }), id, channel, date)).toBeNull();
  });

  it('rejects unlisted, unavailable, malformed and undated pages', () => {
    const value = player();
    expect(publicWatchItem(html({ ...value, microformat: { playerMicroformatRenderer: { isUnlisted: true } } }), id, channel, date)).toBeNull();
    expect(publicWatchItem(html({ ...value, playabilityStatus: { status: 'ERROR' } }), id, channel, date)).toBeNull();
    expect(publicWatchItem('ytInitialPlayerResponse = {broken}', id, channel, date)).toBeNull();
    expect(publicWatchItem('ytInitialPlayerResponse = {', id, channel, date)).toBeNull();
    expect(publicWatchItem('ytInitialPlayerResponse = null', id, channel, date)).toBeNull();
    expect(publicWatchItem('', id, channel, date)).toBeNull();
    expect(publicWatchItem(html(value), id, channel, new Date('invalid'))).toBeNull();
  });

  it('rejects an active premiere reported in the player microformat', () => {
    const value = player();
    value.microformat.playerMicroformatRenderer = {
      isUnlisted: false, liveBroadcastDetails: { isLiveNow: true },
    } as typeof value.microformat.playerMicroformatRenderer;
    expect(publicWatchItem(html(value), id, channel, date)).toBeNull();
  });
});
