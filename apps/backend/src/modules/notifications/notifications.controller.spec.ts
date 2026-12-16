import { AdminNotificationsController, NotificationsController } from './notifications.controller';

describe('NotificationsController & AdminNotificationsController', () => {
  it('delegates user device-token registration, unregistration, notifications list, and markRead', async () => {
    const videoPushService = {
      registerDeviceToken: jest.fn().mockResolvedValue({ status: 'ok' }),
      unregisterDeviceToken: jest.fn().mockResolvedValue({ status: 'ok' }),
      getUserNotifications: jest.fn().mockResolvedValue({ items: [], unreadCount: 0 }),
      markNotificationsRead: jest.fn().mockResolvedValue({ status: 'ok' }),
    } as any;
    const controller = new NotificationsController(videoPushService);
    const user = { userId: 'u1', email: 'u1@example.com' } as any;

    await expect(
      controller.registerDeviceToken(user, { token: 'tok-1', platform: 'android' }),
    ).resolves.toEqual({ status: 'ok' });
    expect(videoPushService.registerDeviceToken).toHaveBeenCalledWith(user, {
      token: 'tok-1',
      platform: 'android',
    });

    await expect(controller.unregisterDeviceToken(user, { token: 'tok-1' })).resolves.toEqual({
      status: 'ok',
    });
    expect(videoPushService.unregisterDeviceToken).toHaveBeenCalledWith('u1', 'tok-1');

    await expect(controller.getNotifications(user, '25')).resolves.toEqual({
      items: [],
      unreadCount: 0,
    });
    // Older builds omit the flag and must keep receiving server receipts.
    expect(videoPushService.getUserNotifications).toHaveBeenCalledWith('u1', 25, true);

    // Device-local builds explicitly skip server receipts.
    await expect(controller.getNotifications(user, 'invalid', 'false')).resolves.toEqual({
      items: [],
      unreadCount: 0,
    });
    expect(videoPushService.getUserNotifications).toHaveBeenLastCalledWith('u1', 40, false);

    await expect(controller.markRead(user, { videoId: 'v1' })).resolves.toEqual({
      status: 'ok',
    });
    expect(videoPushService.markNotificationsRead).toHaveBeenCalledWith('u1', {
      videoId: 'v1',
    });
  });

  it('delegates admin device-token registration and unregistration', async () => {
    const adminPushService = {
      registerToken: jest.fn().mockResolvedValue(undefined),
      unregisterToken: jest.fn().mockResolvedValue(undefined),
    } as any;
    const controller = new AdminNotificationsController(adminPushService);

    await expect(controller.registerDeviceToken({ token: 'admin-tok' })).resolves.toEqual({
      status: 'ok',
    });
    expect(adminPushService.registerToken).toHaveBeenCalledWith('admin-tok');

    await expect(controller.unregisterDeviceToken({ token: 'admin-tok' })).resolves.toEqual({
      status: 'ok',
    });
    expect(adminPushService.unregisterToken).toHaveBeenCalledWith('admin-tok');
  });
});
