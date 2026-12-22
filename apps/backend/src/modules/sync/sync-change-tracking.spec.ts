import { changedSyncFields, SyncInvalidationBatch, VIDEO_SYNC_NAMESPACES } from './sync-change-tracking';

describe('changedSyncFields', () => {
  it('compares dates, arrays and stored JSON and ignores omitted fields', () => {
    const existing = {
      publishedAt: new Date('2025-01-01T00:00:00Z'),
      tags: ['a', 'b'], metadata: { topics: ['faith'] }, title: 'Title', description: null,
    };
    expect(changedSyncFields(existing, {
      publishedAt: new Date('2025-01-01T00:00:00Z'), tags: ['a', 'b'],
      metadata: { topics: ['faith'], language: undefined }, title: undefined, description: null,
    })).toEqual({});
    expect(changedSyncFields(existing, {
      publishedAt: new Date('2025-01-02T00:00:00Z'), tags: ['b', 'a'],
      metadata: { topics: ['hope'], language: undefined }, title: 'New',
    })).toEqual({
      publishedAt: new Date('2025-01-02T00:00:00Z'), tags: ['b', 'a'],
      metadata: { topics: ['hope'] }, title: 'New',
    });
  });

  it('preserves explicit nulls and ignores absent values', () => {
    expect(changedSyncFields({ title: 'old', metadata: {} }, {
      title: null, metadata: null, category: undefined,
    })).toEqual({ title: null, metadata: null });
  });
});

describe('SyncInvalidationBatch', () => {
  it('does nothing without changes and coalesces edits on final flush', async () => {
    const invalidate = jest.fn().mockResolvedValue(undefined);
    const batch = new SyncInvalidationBatch(invalidate, () => 0);
    await batch.flush();
    await batch.flushNew();
    await batch.record();
    await batch.record();
    await batch.flushNew();
    expect(invalidate).not.toHaveBeenCalled();
    await batch.flush();
    await batch.flush();
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith(...VIDEO_SYNC_NAMESPACES);
  });

  it('flushes new uploads at the page boundary and bounds long-running edits', async () => {
    let time = 0;
    const invalidate = jest.fn().mockResolvedValue(undefined);
    const batch = new SyncInvalidationBatch(invalidate, () => time);
    await batch.record(true);
    await batch.flushNew();
    expect(invalidate).toHaveBeenCalledTimes(1);
    await batch.record();
    time = 1999;
    await batch.flushIfDue();
    expect(invalidate).toHaveBeenCalledTimes(1);
    time = 2000;
    await batch.flushIfDue();
    expect(invalidate).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 50; i++) await batch.record();
    expect(invalidate).toHaveBeenCalledTimes(3);
  });
});
