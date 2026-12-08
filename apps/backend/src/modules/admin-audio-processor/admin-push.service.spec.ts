import { ConfigService } from '@nestjs/config';
import { AdminPushService } from './admin-push.service';

describe('AdminPushService', () => {
  const makeService = () => {
    const configService = {
      get: jest.fn().mockReturnValue(''),
    } as unknown as ConfigService;

    const cache = {
      getPrefix: jest.fn().mockReturnValue('ct'),
      sadd: jest.fn().mockResolvedValue(1),
      srem: jest.fn().mockResolvedValue(1),
      smembers: jest.fn().mockResolvedValue(['tok-1', 'tok-2']),
    } as any;

    const service = new AdminPushService(configService, cache);
    const sendEachForMulticast = jest.fn().mockResolvedValue({
      responses: [{ success: true }, { success: true }],
    });
    (service as any).firebaseApp = {
      messaging: () => ({ sendEachForMulticast }),
    };

    return { service, cache, sendEachForMulticast };
  };

  it('sends visible notification + deep-link route for channel requests without collapseKey', async () => {
    const { service, sendEachForMulticast } = makeService();

    await service.notifyAdminRequest({
      kind: 'channel',
      requestId: 'creq-1',
      title: 'Grace Fellowship',
      submittedBy: 'member@example.com',
    });

    expect(sendEachForMulticast).toHaveBeenCalledTimes(1);
    const payload = sendEachForMulticast.mock.calls[0][0];
    expect(payload.tokens).toEqual(['tok-1', 'tok-2']);
    expect(payload.notification).toEqual({
      title: 'New Channel Request',
      body: '"Grace Fellowship" requested by member@example.com',
    });
    expect(payload.data).toMatchObject({
      type: 'channel_request',
      requestId: 'creq-1',
      route: '/channels?tab=requests&kind=channel',
    });
    expect(payload.android.collapseKey).toBeUndefined();
  });

  it('sends visible notification + deep-link route for video/short requests and prunes dead tokens', async () => {
    const { service, cache, sendEachForMulticast } = makeService();
    sendEachForMulticast.mockResolvedValueOnce({
      responses: [
        { success: true },
        { success: false, error: { code: 'messaging/registration-token-not-registered' } },
      ],
    });

    await service.notifyAdminRequest({
      kind: 'video',
      requestId: 'vreq-9',
      title: 'Morning Devotional',
      submittedBy: 'Anonymous',
      mediaKind: 'SHORT',
    });

    const payload = sendEachForMulticast.mock.calls[0][0];
    expect(payload.notification).toEqual({
      title: 'New Short Request',
      body: '"Morning Devotional" requested by Anonymous',
    });
    expect(payload.data).toMatchObject({
      type: 'video_request',
      requestId: 'vreq-9',
      route: '/channels?tab=requests&kind=video',
      mediaKind: 'SHORT',
    });
    expect(cache.srem).toHaveBeenCalledWith('ct:audio_proc:fcm_tokens', 'tok-2');
  });

  it('sends data-only push for notifyNewVideo and swallows multicast errors', async () => {
    const { service, sendEachForMulticast } = makeService();

    await service.notifyNewVideo({
      id: 'vid-1',
      title: 'Sunday Sermon',
      channelName: 'Grace',
    });
    expect(sendEachForMulticast).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: 'new_video_audio', videoId: 'vid-1' }),
      }),
    );

    sendEachForMulticast.mockRejectedValueOnce(new Error('network error'));
    await expect(
      service.notifyAdminRequest({
        kind: 'video',
        requestId: 'vreq-err',
        title: 'Test',
      }),
    ).resolves.toBeUndefined();
  });
});
