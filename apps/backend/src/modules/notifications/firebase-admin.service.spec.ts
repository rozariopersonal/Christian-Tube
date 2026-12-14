import { AdminPushService } from './admin-push.service';
import { FirebaseAdminService } from './firebase-admin.service';

describe('FirebaseAdminService', () => {
  const prevEnv = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

  afterEach(() => {
    if (prevEnv === undefined) {
      delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    } else {
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON = prevEnv;
    }
    jest.restoreAllMocks();
  });

  it('reports not configured and returns null when env is empty', () => {
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const cfg = { get: jest.fn().mockReturnValue('') } as any;
    const svc = new FirebaseAdminService(cfg);

    expect(svc.isConfigured()).toBe(false);
    expect(svc.getApp()).toBeNull();
    // Second call uses cached initAttempted
    expect(svc.getApp()).toBeNull();
  });

  it('handles invalid JSON gracefully without throwing', () => {
    const cfg = { get: jest.fn().mockReturnValue('{bad-json') } as any;
    const svc = new FirebaseAdminService(cfg);

    expect(svc.isConfigured()).toBe(true);
    expect(svc.getApp()).toBeNull();
  });

  it('initializes or reuses firebase-admin app when valid JSON is provided', () => {
    const fakeApp = { messaging: jest.fn() };
    jest.mock('firebase-admin', () => ({
      apps: [],
      app: jest.fn().mockReturnValue(fakeApp),
      initializeApp: jest.fn().mockReturnValue(fakeApp),
      credential: { cert: jest.fn().mockReturnValue({}) },
    }), { virtual: true });

    const cfg = {
      get: jest.fn().mockReturnValue(JSON.stringify({ project_id: 'demo' })),
    } as any;
    const svc = new FirebaseAdminService(cfg);

    expect(svc.isConfigured()).toBe(true);
    expect(svc.getApp()).toBeDefined();
    expect(svc.getApp()).toBe(svc.getApp());
  });

  it('AdminPushService delegates ensureFirebase to shared FirebaseAdminService', async () => {
    const sendEachForMulticast = jest.fn().mockResolvedValue({ responses: [{ success: true }] });
    const sharedAdmin = {
      getApp: jest.fn().mockReturnValue({ messaging: () => ({ sendEachForMulticast }) }),
    } as any;
    const cfg = { get: jest.fn() } as any;
    const cache = {
      getPrefix: jest.fn().mockReturnValue('ct:christian_tube'),
      smembers: jest.fn().mockResolvedValue(['tok1']),
    } as any;
    const adminPush = new AdminPushService(cfg, cache, sharedAdmin);

    await adminPush.notifyAdminRequest({
      kind: 'video',
      requestId: 'req-1',
      title: 'T',
    });
    expect(sharedAdmin.getApp).toHaveBeenCalled();
    expect(sendEachForMulticast).toHaveBeenCalledTimes(1);
  });
});
