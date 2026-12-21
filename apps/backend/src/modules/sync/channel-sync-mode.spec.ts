import { isIncrementalChannelSync } from './channel-sync-mode';
describe('channel sync mode', () => {
  it('continues existing partial V2 catalogs incrementally', () => {
    expect(isIncrementalChannelSync('PARTIAL', null, false, true)).toBe(true);
    expect(isIncrementalChannelSync('PARTIAL', null, false, false)).toBe(false);
  });
  it('honors full sync and resumable cursors', () => {
    expect(isIncrementalChannelSync('COMPLETED', null, false, true)).toBe(true);
    expect(isIncrementalChannelSync('COMPLETED', null, true, true)).toBe(false);
    expect(isIncrementalChannelSync('SYNCING', 'cursor', false, true)).toBe(false);
    expect(isIncrementalChannelSync('IDLE', null, false, true)).toBe(false);
  });
});
