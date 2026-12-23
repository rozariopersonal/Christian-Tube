import { runRequestBackgroundWork } from './request-background-work';

describe('request background work', () => {
  it('waits for work on Cloud Run', async () => {
    const work = jest.fn().mockResolvedValue(undefined);
    await expect(runRequestBackgroundWork(work, jest.fn(), true)).resolves.toBe(true);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('propagates Cloud Run failures to the caller', async () => {
    await expect(runRequestBackgroundWork(async () => { throw new Error('failed'); }, jest.fn(), true))
      .rejects.toThrow('failed');
  });

  it('reports background failures on other hosts', async () => {
    const error = new Error('failed');
    const onError = jest.fn();
    await expect(runRequestBackgroundWork(async () => { throw error; }, onError, false)).resolves.toBe(false);
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(onError).toHaveBeenCalledWith(error);
  });
});
