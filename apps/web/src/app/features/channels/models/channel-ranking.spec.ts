import { normalizeChannel } from './channel.model';
import { rankChannels } from './channel-ranking';

const channel = (id: string, title: string, language?: string, subscriberCount = 0) =>
  normalizeChannel({ id, title, language, subscriberCount });
const watch = (id: string, channelId: string) => ({ video: { id, channelId } });

describe('channel discovery ordering', () => {
  it('uses distinct watched titles before language, then leaves other languages visible', () => {
    const channels = [
      channel('other', 'A', 'fr', 500000),
      channel('ta', 'Z', 'Tamil'),
      channel('en', 'M', 'English'),
      channel('later', 'B', 'ml'),
    ];
    const history = [watch('v1', 'en'), watch('v2', 'en'), watch('v3', 'ta'), watch('v3', 'ta')];
    expect(rankChannels(channels, history, ['ta']).map((ch) => ch.id)).toEqual([
      'en',
      'ta',
      'other',
      'later',
    ]);
    expect(channels[0].id).toBe('other');
  });

  it('falls back to preferred languages, case-insensitive title then ID when there is no history', () => {
    const channels = [
      channel('z', 'alpha', 'Tamil'),
      channel('a', 'Alpha', 'ta'),
      channel('unknown', '0', ''),
      channel('en', 'ZZ', 'en'),
    ];
    expect(rankChannels(channels, [], [' தமிழ் ', 'en']).map((ch) => ch.id)).toEqual([
      'a',
      'z',
      'en',
      'unknown',
    ]);
    expect(rankChannels(channels, [], ['All']).map((ch) => ch.id)).toEqual([
      'unknown',
      'a',
      'z',
      'en',
    ]);
  });

  it('considers only the latest 100 unique valid watches and ignores incomplete rows', () => {
    const channels = [channel('old', 'A'), channel('recent', 'Z')];
    const history = [
      watch('', 'old'),
      ...Array.from({ length: 100 }, (_, id) => watch(String(id), 'recent')),
      watch('old', 'old'),
    ];
    expect(rankChannels(channels, history, []).map((ch) => ch.id)).toEqual(['recent', 'old']);
  });
});
