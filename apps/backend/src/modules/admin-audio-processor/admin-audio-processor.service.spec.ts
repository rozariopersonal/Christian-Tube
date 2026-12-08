import { ConflictException, NotFoundException } from "@nestjs/common";
import { AdminAudioProcessorService } from "./admin-audio-processor.service";

describe("AdminAudioProcessorService", () => {
  let service: AdminAudioProcessorService;
  let prisma: any;
  let cache: any;
  let audioCom: any;
  let push: any;

  beforeEach(() => {
    prisma = {
      video: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockResolvedValue({}),
      },
      audioTrack: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      $queryRawUnsafe: jest.fn().mockResolvedValue([
        {
          uploaded: 0,
          resolved: 0,
          awaiting: 0,
          requeued: 0,
        },
      ]),
      $executeRawUnsafe: jest.fn().mockResolvedValue(1),
    };
    cache = {
      getPrefix: jest.fn().mockReturnValue("ct:christian_tube"),
      getString: jest.fn().mockResolvedValue(null),
      mgetStrings: jest.fn().mockResolvedValue([]),
      setString: jest.fn().mockResolvedValue(undefined),
      setNxEx: jest.fn().mockResolvedValue(true),
      delKey: jest.fn().mockResolvedValue(undefined),
      zadd: jest.fn().mockResolvedValue(undefined),
      zrange: jest.fn().mockResolvedValue([]),
      zrem: jest.fn().mockResolvedValue(undefined),
      zremrangebyscore: jest.fn().mockResolvedValue(undefined),
      lpushTrim: jest.fn().mockResolvedValue(undefined),
      lrange: jest.fn().mockResolvedValue([]),
      invalidate: jest.fn().mockResolvedValue(undefined),
    };
    audioCom = {
      createAudio: jest.fn(),
      triggerSuccessHook: jest.fn().mockResolvedValue(undefined),
      getOrCreateCollection: jest.fn().mockResolvedValue("col_1"),
      addToCollection: jest.fn().mockResolvedValue("ok"),
      addToChannelCollection: jest.fn().mockResolvedValue("col_1"),
      resolveStreamUrl: jest
        .fn()
        .mockResolvedValue("https://cdn.audio.com/stream.mp3"),
    };
    push = {
      notifyNewVideo: jest.fn().mockResolvedValue(undefined),
      isConfigured: jest.fn().mockReturnValue(false),
      getRegisteredTokenCount: jest.fn().mockResolvedValue(0),
      registerToken: jest.fn().mockResolvedValue(undefined),
      unregisterToken: jest.fn().mockResolvedValue(undefined),
    };
    service = new AdminAudioProcessorService(prisma, cache, audioCom, push);
  });

  it("serves warm pending list from Redis with 0 Neon queries using MGET", async () => {
    cache.getString.mockResolvedValueOnce("1"); // pending_72h_seeded
    cache.zrange.mockResolvedValueOnce(["vid1"]);
    cache.mgetStrings.mockResolvedValueOnce([
      JSON.stringify({
        id: "vid1",
        title: "Sunday Sermon",
        channelName: "CFC India",
        channelId: "UC_1",
        publishedAt: new Date().toISOString(),
        duration: "45:00",
        thumbnail: "https://img/1.jpg",
        isSongChannel: false,
      }),
    ]);

    const items = await service.getPendingVideos(72);
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe("vid1");
    expect(prisma.video.findMany).not.toHaveBeenCalled();
    expect(cache.zremrangebyscore).toHaveBeenCalled();
    expect(cache.mgetStrings).toHaveBeenCalledTimes(1);
  });

  it("prioritizes daily devotion channels, then configured priority channels", async () => {
    const videos = [
      {
        id: "regular",
        channelName: "General Sermons",
        publishedAt: "2026-12-08T10:00:00Z",
      },
      {
        id: "chennai",
        channelName: "CHENNAI CFC",
        publishedAt: "2026-12-08T09:00:00Z",
      },
      {
        id: "daily",
        channelName: "CFC Daily Devotions Telugu - Zac Poonen",
        publishedAt: "2026-12-07T10:00:00Z",
      },
      {
        id: "cfc",
        channelName: "CFC India - Zac Poonen",
        publishedAt: "2026-12-08T08:00:00Z",
      },
    ];
    cache.getString.mockResolvedValueOnce("1");
    cache.zrange.mockResolvedValueOnce(videos.map((video) => video.id));
    cache.mgetStrings.mockResolvedValueOnce(
      videos.map((video) =>
        JSON.stringify({
          ...video,
          channelId: "UC_1",
          title: video.id,
          duration: "10:00",
          thumbnail: "",
          isSongChannel: false,
        }),
      ),
    );

    const result = await service.getPendingVideos(72);
    expect(result.map((video) => video.id)).toEqual([
      "daily",
      "chennai",
      "cfc",
      "regular",
    ]);
  });

  it("reports uploaded, resolved, awaiting, and requeued stream URL counts", async () => {
    prisma.$queryRawUnsafe
      .mockResolvedValueOnce([
        {
          uploaded: 40,
          resolved: 31,
          awaiting: 9,
          requeued: 2,
        },
      ])
      .mockResolvedValueOnce([
        {
          channelName: "CFC DAILY DEVOTION TAMIL",
          total: 25,
          completed: 20,
          pending: 4,
          errors: 1,
          skipped: 0,
          streamReady: 15,
          streamAwaiting: 5,
        },
        {
          channelName: "CFC India",
          total: 10,
          completed: 8,
          pending: 1,
          errors: 0,
          skipped: 1,
          streamReady: 4,
          streamAwaiting: 2,
        },
      ]);
    const report = await service.getReport();

    expect(report.streamUrlStats).toEqual({
      uploaded: 40,
      resolved: 31,
      awaiting: 9,
      requeued: 2,
    });
    expect(report.videoTotals).toEqual({
      total: 35,
      completed: 28,
      pending: 5,
      errors: 1,
      skipped: 1,
    });
    expect(report.channelStats.map((row: any) => row.channelName)).toEqual([
      "CFC DAILY DEVOTION TAMIL",
      "CFC India",
    ]);
    expect(prisma.$queryRawUnsafe).toHaveBeenCalledWith(
      expect.stringContaining("processedBy' IN ('desktop', 'mobile')"),
    );
    expect(prisma.$queryRawUnsafe).toHaveBeenCalledWith(
      expect.stringContaining('GROUP BY v."channelName"'),
    );
  });

  it("counts recent activity statuses and mobile/desktop completion sources", async () => {
    const now = new Date().toISOString();
    cache.lrange.mockResolvedValueOnce(
      [
        { status: "completed", source: "mobile" },
        { status: "completed", source: "desktop" },
        { status: "failed", source: "mobile" },
        { status: "dead", source: "desktop" },
        { status: "short", source: "mobile" },
        { status: "ignored", source: "mobile" },
      ].map((event, index) =>
        JSON.stringify({
          videoId: `video-${index}`,
          title: "Sermon",
          channelName: "CFC India",
          at: now,
          ...event,
        }),
      ),
    );
    prisma.$queryRawUnsafe
      .mockResolvedValueOnce([
        { uploaded: 0, resolved: 0, awaiting: 0, requeued: 0 },
      ])
      .mockResolvedValueOnce([]);

    const report = await service.getReport();

    expect(report.last24h).toEqual({
      completed: 2,
      failed: 2,
      skipped: 2,
      mobileCompleted: 1,
      desktopCompleted: 1,
    });
    expect(report.recentActivity).toHaveLength(6);
  });

  it("completes a channel upload and stores its stream URL in the catalog", async () => {
    cache.getString.mockResolvedValueOnce(
      JSON.stringify({
        audioId: "audio-1",
        successHook: "https://internal.audio/hook",
        videoId: "video-1",
        adminEmail: "admin@test.com",
        title: "Sunday message",
        channelName: "CFC India",
        channelId: "channel-1",
        thumbnail: "https://img/video-1",
        publishedAt: "2026-12-01T00:00:00.000Z",
        speaker: "Zac Poonen",
        language: "English",
        category: "Sermon",
        mediaKind: "VIDEO",
        groupId: null,
        groupName: null,
      }),
    );

    const result = await service.completeUpload({
      uploadSessionId: "session-1",
      durationSeconds: 65.9,
      bytesUploaded: 1000,
    });

    expect(result).toEqual({
      audioUrl: "https://audio.com/audio-1",
      streamUrl: "https://cdn.audio.com/stream.mp3",
    });
    expect(audioCom.addToChannelCollection).toHaveBeenCalledWith(
      "CFC India",
      "audio-1",
    );
    expect(prisma.video.update).toHaveBeenCalledWith({
      where: { id: "video-1" },
      data: { audioUrl: "https://audio.com/audio-1" },
    });
    expect(cache.invalidate).toHaveBeenCalledWith(
      "videos",
      "channels",
      "audio",
    );
  });

  it("keeps curated songs in their grouped series and removes empty old series", async () => {
    cache.getString.mockResolvedValueOnce(
      JSON.stringify({
        audioId: "song-1",
        successHook: null,
        videoId: "video-song-1",
        adminEmail: "admin@test.com",
        title: "Amazing Grace",
        channelName: "CFC Songs",
        channelId: "channel-2",
        thumbnail: "https://img/song-1",
        publishedAt: "2026-12-01T00:00:00.000Z",
        speaker: "Choir",
        language: "Tamil",
        category: "Song",
        mediaKind: "SONG",
        groupId: "collection-1",
        groupName: "Tamil Hymns",
      }),
    );
    prisma.audioTrack.findMany.mockResolvedValueOnce([
      { seriesId: "grp-legacy-collection" },
    ]);

    await service.completeUpload({
      uploadSessionId: "song-session",
      durationSeconds: 180,
    });

    expect(prisma.$executeRawUnsafe).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM "AudioSeries"'),
      "grp-legacy-collection",
    );
    expect(audioCom.addToChannelCollection).toHaveBeenCalledWith(
      "Tamil Hymns",
      "song-1",
    );
  });

  it("filters ineligible new videos and queues eligible channel videos", async () => {
    await service.enqueuePendingVideo({
      id: "already-audio",
      title: "Already processed",
      channelName: "CFC India",
      channelId: "channel-1",
      publishedAt: new Date(),
      audioUrl: "https://audio.com/already-audio",
    });
    await service.enqueuePendingVideo({
      id: "short-video",
      title: "Short",
      channelName: "CFC India",
      channelId: "channel-1",
      publishedAt: new Date(),
      type: "SHORT",
    });
    await service.enqueuePendingVideo({
      id: "fresh-video",
      title: "Fresh sermon",
      channelName: "CFC India",
      channelId: "channel-1",
      publishedAt: new Date(),
    });

    expect(cache.zadd).toHaveBeenCalledWith(
      expect.stringContaining("pending_72h"),
      expect.any(Number),
      "fresh-video",
    );
    expect(push.notifyNewVideo).toHaveBeenCalledWith({
      id: "fresh-video",
      title: "Fresh sermon",
      channelName: "CFC India",
    });
  });

  it("requires a token before registering an admin device", async () => {
    await expect(service.registerDeviceToken("")).rejects.toThrow(
      "token is required",
    );
    await service.registerDeviceToken("token-1");
    expect(push.registerToken).toHaveBeenCalledWith("token-1");
  });

  it("rejects duplicate claim with 409 Conflict", async () => {
    cache.setNxEx.mockResolvedValueOnce(false);
    await expect(service.claimVideo("vid1", "admin2@test.com")).rejects.toThrow(
      ConflictException,
    );
  });

  it("never leaks successHook from upload-session to mobile client", async () => {
    prisma.video.findUnique.mockResolvedValueOnce({
      id: "vid1",
      title: "Grace and Truth - Zac Poonen",
      description: "Sunday message",
      thumbnail: "https://img/1.jpg",
      channelId: "UC_1",
      channelName: "CFC India",
      publishedAt: new Date("2026-11-26T10:00:00Z"),
      tags: ["sermon"],
      channel: { name: "CFC India", language: "English" },
    });
    audioCom.createAudio.mockResolvedValueOnce({
      audioId: "9999",
      uploadUrl: "https://storage.audio.com/presigned-put",
      successHook: "https://api.audio.com/internal-hook-secret",
    });

    const res = await service.createUploadSession(
      { videoId: "vid1", mime: "audio/mp4", size: 123456 },
      "admin@test.com",
    );
    expect(res.uploadUrl).toBe("https://storage.audio.com/presigned-put");
    expect(res.uploadSessionId).toBeTruthy();
    expect((res as any).successHook).toBeUndefined();
    expect((res as any).audioId).toBeUndefined();
  });

  it("throws NotFoundException when completing an expired upload session", async () => {
    cache.getString.mockResolvedValueOnce(null);
    await expect(
      service.completeUpload({ uploadSessionId: "expired" }),
    ).rejects.toThrow(NotFoundException);
  });
});
