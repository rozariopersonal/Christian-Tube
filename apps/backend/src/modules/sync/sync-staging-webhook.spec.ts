import { SyncController } from './sync.controller';
import { InvalidWebSubPayload } from './websub-relay';

describe('staging Cloud Run WebSub', () => {
  const oldChannel = process.env.STAGING_CHANNEL;
  const oldEnabled = process.env.CLOUD_RUN_SCHEDULED_TASKS;

  afterEach(() => {
    if (oldChannel === undefined) delete process.env.STAGING_CHANNEL;
    else process.env.STAGING_CHANNEL = oldChannel;
    if (oldEnabled === undefined) delete process.env.CLOUD_RUN_SCHEDULED_TASKS;
    else process.env.CLOUD_RUN_SCHEDULED_TASKS = oldEnabled;
  });

  function setup() {
    const sync = {
      handleRelayedWebSubPush: jest.fn().mockResolvedValue(undefined),
      handleWebSubPushNotification: jest.fn().mockResolvedValue(undefined),
    };
    const response = { status: jest.fn().mockReturnThis(), send: jest.fn() };
    const controller = new SyncController(sync as any, {} as any, { isV2: () => false } as any);
    return { sync, response, controller };
  }

  it('waits for the video write before acknowledging a staging push', async () => {
    process.env.STAGING_CHANNEL = 'alpha';
    process.env.CLOUD_RUN_SCHEDULED_TASKS = 'true';
    const { sync, response, controller } = setup();
    let complete!: () => void;
    sync.handleRelayedWebSubPush.mockReturnValue(new Promise<void>(resolve => { complete = resolve; }));
    const result = controller.handleWebSubPush({ headers: {} }, '<feed/>', response as any);
    expect(response.status).not.toHaveBeenCalled();
    complete();
    await result;
    expect(sync.handleRelayedWebSubPush).toHaveBeenCalledWith('<feed/>');
    expect(response.status).toHaveBeenCalledWith(204);
  });

  it('rejects invalid payloads and requests retries on processing failures', async () => {
    process.env.STAGING_CHANNEL = 'beta';
    process.env.CLOUD_RUN_SCHEDULED_TASKS = 'true';
    const { sync, response, controller } = setup();
    sync.handleRelayedWebSubPush.mockRejectedValueOnce(new InvalidWebSubPayload());
    await expect(controller.handleWebSubPush({ headers: {} }, 'bad', response as any))
      .rejects.toMatchObject({ status: 400 });
    sync.handleRelayedWebSubPush.mockRejectedValueOnce(new Error('unavailable'));
    await expect(controller.handleWebSubPush({ headers: {} }, '<feed/>', response as any))
      .rejects.toMatchObject({ status: 503 });
    expect(response.status).not.toHaveBeenCalled();
  });

  it('preserves the legacy handler outside staging Cloud Run', async () => {
    delete process.env.STAGING_CHANNEL;
    process.env.CLOUD_RUN_SCHEDULED_TASKS = 'true';
    const { sync, response, controller } = setup();
    await controller.handleWebSubPush({ headers: {} }, '<feed/>', response as any);
    expect(sync.handleWebSubPushNotification).toHaveBeenCalledWith('<feed/>');
    expect(sync.handleRelayedWebSubPush).not.toHaveBeenCalled();
  });
});
