import { PrismaService } from '../prisma/prisma.service';
import { AdminUsageTrendsService } from './admin-usage-trends.service';
import {
  clampTzOffset,
  classifyLivePulse,
  computeTrendDeltaPct,
  formatOffsetSuffix,
  formatWindowLabels,
  getDaypartKey,
  readEventTzOffset,
  round1,
  round2,
  selectMaintenanceWindows,
} from './usage-trends.helpers';

interface MockPrisma {
  analyticsEvent: {
    findMany: jest.Mock;
  };
}

function createMockPrisma(): MockPrisma {
  return {
    analyticsEvent: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
}

interface EventStub {
  actorId: string;
  deviceId?: string;
  clientTimestamp?: string | null;
  platform?: string;
  appVersion?: string | null;
  featureKey?: string;
  durationMs?: number;
  sessionId?: string | null;
  metadata?: unknown;
  createdAt: Date | string;
}

let eventId = 0;
function ev(stub: EventStub) {
  const createdAt = stub.createdAt instanceof Date ? stub.createdAt : new Date(stub.createdAt);
  return {
    id: `test-event-${eventId++}`,
    deviceId: stub.deviceId ?? stub.actorId,
    clientTimestamp: stub.clientTimestamp === null
      ? null
      : stub.clientTimestamp === undefined
        ? createdAt
        : new Date(stub.clientTimestamp),
    actorId: stub.actorId,
    platform: stub.platform ?? 'android',
    appVersion: stub.appVersion === undefined ? '2.4.0' : stub.appVersion,
    featureKey: stub.featureKey ?? 'bible_reader',
    durationMs: stub.durationMs ?? 60_000,
    sessionId: stub.sessionId === undefined ? null : stub.sessionId,
    metadata: { _analyticsOccurrenceSource: 'client', ...(typeof stub.metadata === 'object' && stub.metadata ? stub.metadata : {}) },
    createdAt,
  };
}

describe('AdminUsageTrendsService & helpers', () => {
  let mockPrisma: MockPrisma;
  let service: AdminUsageTrendsService;

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma = createMockPrisma();
    service = new AdminUsageTrendsService(mockPrisma as unknown as PrismaService);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('helpers', () => {
    it('clamps tz offsets, handles invalid inputs, and reads metadata.tzOffsetMinutes', () => {
      expect(clampTzOffset(330)).toBe(330);
      expect(clampTzOffset(-999)).toBe(-720);
      expect(clampTzOffset(999)).toBe(840);
      expect(clampTzOffset(Number.NaN)).toBe(0);

      expect(readEventTzOffset({ tzOffsetMinutes: 0 }, 330)).toBe(0);
      expect(readEventTzOffset({ tzOffsetMinutes: -900 }, 330)).toBe(-720);
      expect(readEventTzOffset({ tzOffsetMinutes: '330' }, 330)).toBe(330);
      expect(readEventTzOffset(['invalid'], -300)).toBe(-300);
      expect(readEventTzOffset(null, 330)).toBe(330);

      expect(round1(Number.NaN)).toBe(0);
      expect(round1(-0)).toBe(0);
      expect(round2(Number.NaN)).toBe(0);
      expect(round2(-0)).toBe(0);
      expect(computeTrendDeltaPct(0, 0)).toBe(0);
      expect(computeTrendDeltaPct(5, 0)).toBe(100);
      expect(computeTrendDeltaPct(15, 10)).toBe(50);
    });

    it('formats UTC and local labels accurately across midnight and week wrap', () => {
      expect(formatOffsetSuffix(0)).toBe('UTC');
      expect(formatOffsetSuffix(330)).toBe('UTC+05:30');
      expect(formatOffsetSuffix(-300)).toBe('UTC-05:00');

      const istWed = formatWindowLabels(3, 2, 330);
      expect(istWed).toEqual({
        endHour: 4,
        localLabel: 'Wed 02:00–04:00 UTC+05:30',
        utcLabel: 'Tue 20:30–22:30 UTC',
      });

      const istSun = formatWindowLabels(0, 1, 330);
      expect(istSun).toEqual({
        endHour: 3,
        localLabel: 'Sun 01:00–03:00 UTC+05:30',
        utcLabel: 'Sat 19:30–21:30 UTC',
      });

      const estSat = formatWindowLabels(6, 22, -300);
      expect(estSat).toEqual({
        endHour: 0,
        localLabel: 'Sat 22:00–00:00 UTC-05:00',
        utcLabel: 'Sun 03:00–05:00 UTC',
      });

      expect(getDaypartKey(5)).toBe('early_morning');
      expect(getDaypartKey(8)).toBe('morning');
      expect(getDaypartKey(12)).toBe('afternoon');
      expect(getDaypartKey(17)).toBe('evening');
      expect(getDaypartKey(21)).toBe('night');
      expect(getDaypartKey(2)).toBe('night');
    });

    it('compares equal-duration slots and never implies safe deployment', () => {
      expect(classifyLivePulse(0, 10, 5)).toEqual({
        activeActorsLast15m: 0,
        typicalActorsForSlot: 10,
        status: 'insufficient_data',
        dataStatus: 'insufficient_data',
        safeToDeployNow: false,
      });
      expect(classifyLivePulse(2, 10, 5)).toMatchObject({
        status: 'quiet', dataStatus: 'observed', safeToDeployNow: false,
      });
      expect(classifyLivePulse(10, 10, 5).status).toBe('normal');
      expect(classifyLivePulse(14, 10, 5).status).toBe('busy');
      expect(classifyLivePulse(20, 10, 5).status).toBe('peak');
      expect(classifyLivePulse(10, 0, 5).status).toBe('insufficient_data');
      expect(classifyLivePulse(10, 5, 1).status).toBe('insufficient_data');
    });

    it('handles empty and zero-peak candidates in selectMaintenanceWindows', () => {
      expect(selectMaintenanceWindows([], 0, true)).toEqual({
        recommended: [],
        avoidPeaks: [],
      });
      expect(
        selectMaintenanceWindows(
          [
            {
              dow: 0,
              startHour: 2,
              linearIdx: 2,
              avgActorsRaw: 0,
              avgActiveActors: 0,
            },
          ],
          0,
          true,
        ),
      ).toEqual({
        recommended: [],
        avoidPeaks: [],
      });
    });
  });

  it('keeps replays out of live and compares the same historical 15 minutes', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-14T18:02:00Z'));
    const received = '2026-12-14T18:01:00Z';
    const events = [
      ev({ actorId: 'live', createdAt: received, clientTimestamp: '2026-12-14T17:57:00Z' }),
      ev({ actorId: 'replay', createdAt: received, clientTimestamp: '2026-12-13T17:57:00Z' }),
      ev({ actorId: 'unknown', createdAt: received, clientTimestamp: null }),
      ev({ actorId: 'invalid', createdAt: received, clientTimestamp: 'invalid' }),
      ev({ actorId: 'future', createdAt: received, clientTimestamp: '2026-12-15T12:00:00Z' }),
      ev({ actorId: 'receipt-only', createdAt: received, metadata: { _analyticsOccurrenceSource: 'receipt' } }),
      ev({ actorId: 'legacy-receipt', createdAt: received, metadata: { _analyticsOccurrenceSource: undefined } }),
      ev({ actorId: 'legacy-valid', createdAt: '2026-12-13T18:01:00Z', clientTimestamp: '2026-12-13T17:57:00Z', metadata: { _analyticsOccurrenceSource: undefined } }),
      ev({ actorId: 'bad-receipt', createdAt: 'bad-date' }),
      ev({ actorId: 'late-receipt', createdAt: '2026-12-15T18:00:00Z' }),
    ];
    // These slots cross an hour boundary and only share the same trailing
    // 15-minute interval; whole-hour actors must not enter the comparison.
    for (const day of ['2026-12-07', '2026-11-30']) {
      for (const actorId of ['a', 'b', 'c']) {
        events.push(ev({ actorId, createdAt: `${day}T18:00:00Z` }));
      }
      events.push(ev({ actorId: 'outside', createdAt: `${day}T17:43:00Z` }));
    }
    mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce(events);
    const res = await service.getUsageTrends(7, 'android', 360, 'ops');
    expect(res.summary.livePulse).toMatchObject({
      activeActorsLast15m: 1,
      typicalActorsForSlot: 3,
      status: 'quiet',
      dataStatus: 'observed',
      safeToDeployNow: false,
    });
    expect(res.dailySeries.find((d) => d.date === '2026-12-13')).toMatchObject({ events: 2 });
  });

  it('assigns each Android installation to the latest version even when receipt is out of order', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00Z'));
    mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce([
      ev({ actorId: 'guest', deviceId: 'device-a', appVersion: '1.0', createdAt: '2026-12-14T11:59:00Z', clientTimestamp: '2026-12-12T09:30:00Z' }),
      ev({ actorId: 'account', deviceId: 'device-a', appVersion: '2.0', createdAt: '2026-12-14T11:00:00Z' }),
      ev({ actorId: 'account', deviceId: 'device-b', appVersion: '1.0', createdAt: '2026-12-14T11:00:00Z' }),
      ev({ actorId: 'account', deviceId: 'device-a', appVersion: '1.0', createdAt: '2026-12-07T11:00:00Z' }),
      ev({ actorId: 'account', deviceId: 'device-a', appVersion: '1.0', createdAt: '2026-12-14T11:00:00Z' }),
      ev({ actorId: 'other', deviceId: '', appVersion: '3.0', createdAt: '2026-12-14T11:00:00Z' }),
      ev({ actorId: 'other', deviceId: 'web', platform: 'web', appVersion: '3.0', createdAt: '2026-12-14T11:00:00Z' }),
    ]);
    const res = await service.getUsageTrends(14);
    expect(res.versionAdoption).toEqual([
      expect.objectContaining({ appVersion: '1.0', activeActors: 1, sharePct: 50, trend7dPct: 0 }),
      expect.objectContaining({ appVersion: '2.0', activeActors: 1, sharePct: 50, trend7dPct: 100 }),
    ]);
  });

  it('reads a 90-day comparison in fixed-size pages with a stable cursor and receipt fence', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00Z'));
    const firstPage = Array.from({ length: 2000 }, () => ev({
      actorId: 'one', sessionId: 'one-session', createdAt: '2026-12-14T11:00:00Z',
    }));
    mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce(firstPage).mockResolvedValueOnce([
      ev({ actorId: 'two', sessionId: 'other-session', createdAt: '2026-12-14T11:00:00Z' }),
    ]);
    const res = await service.getUsageTrends(90);
    const query = expect.objectContaining({
      take: 2000,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      where: { platform: 'android', createdAt: {
        gte: new Date(Date.now() - 182 * 86400000),
        lte: new Date('2026-12-14T12:00:00Z'),
      } },
    });
    expect(mockPrisma.analyticsEvent.findMany).toHaveBeenNthCalledWith(1, query);
    expect(mockPrisma.analyticsEvent.findMany).toHaveBeenNthCalledWith(2,
      expect.objectContaining({ cursor: { id: firstPage.at(-1)?.id }, skip: 1 }));
    expect(res.dailySeries.at(-1)).toMatchObject({ dau: 2, events: 2001 });
    expect(res.summary.totalSessions).toBe(2);
  });

  describe('empty database / zero events', () => {
    it('returns continuous zero-filled dailySeries without NaN or division by zero', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

      const res = await service.getUsageTrends(7, 'android', 330, 'ops');

      expect(mockPrisma.analyticsEvent.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ platform: 'android' }),
        }),
      );

      expect(res.days).toBe(7);
      expect(res.platform).toBe('android');
      expect(res.tzOffsetMinutes).toBe(330);
      expect(res.timeBasis).toBe('ops');
      expect(res.generatedAt).toBe('2026-12-14T12:00:00.000Z');

      expect(res.summary).toEqual({
        avgDau: 0,
        wau: 0,
        mau: 0,
        stickinessPct: 0,
        totalSessions: 0,
        avgSessionSec: 0,
        sessionsPerUserPerDay: 0,
        dauTrendDeltaPct: 0,
        eventsTrendDeltaPct: 0,
        livePulse: {
          activeActorsLast15m: 0,
          typicalActorsForSlot: 0,
          status: 'insufficient_data',
          dataStatus: 'insufficient_data',
          safeToDeployNow: false,
        },
      });

      expect(res.dailySeries).toHaveLength(7);
      expect(res.dailySeries[0].date).toBe('2026-12-08');
      expect(res.dailySeries[6].date).toBe('2026-12-14');
      expect(res.dailySeries.every((d) => d.dau === 0 && d.ma7Dau === 0)).toBe(
        true,
      );

      expect(res.maintenanceWindows).toEqual({
        recommended: [],
        avoidPeaks: [],
      });
      expect(res.daypartBreakdown).toHaveLength(5);
      expect(res.daypartBreakdown.every((d) => d.events === 0 && d.sharePct === 0)).toBe(
        true,
      );
      expect(res.weekdayVsWeekend).toEqual({
        weekdayAvgDau: 0,
        saturdayAvgDau: 0,
        sundayAvgDau: 0,
        sundayLiftPct: 0,
        weekdayAvgEvents: 0,
        weekendAvgEvents: 0,
      });
      expect(res.featureTrends).toEqual([]);
      expect(res.versionAdoption).toEqual([]);
      expect(res.sessionDepth.durationBuckets.every((b) => b.sessions === 0)).toBe(
        true,
      );
      expect(res.sessionDepth.returnCadence.every((c) => c.actors === 0)).toBe(
        true,
      );
    });
  });

  describe('maintenance window ranking (ops TZ)', () => {
    it('ranks top 3 non-overlapping quiet windows and top 3 non-overlapping peak windows with risk tiers', async () => {
      // 2026-12-14T18:29:00Z = 2026-12-14 23:59 IST so Dec 8..14 all 7 days are complete up to 23:00 IST
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T18:29:00.000Z'));

      const events: ReturnType<typeof ev>[] = [];
      const istOffsetMs = 330 * 60_000;
      const baseMidnightIstMs = Date.UTC(2026, 11, 8, 0, 0, 0) - istOffsetMs;

      for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
        const dayDate = new Date(
          Date.UTC(2026, 11, 8 + dayOffset, 0, 0, 0),
        );
        const dow = dayDate.getUTCDay();

        for (let localHour = 0; localHour < 24; localHour += 1) {
          const ts = new Date(
            baseMidnightIstMs +
              dayOffset * 86_400_000 +
              localHour * 3_600_000 +
              10 * 60_000,
          );
          if (ts.getTime() > Date.UTC(2026, 11, 14, 18, 29, 0)) continue;

          // Quiet windows:
          // 1) Wed (dow=3) 02:00-04:00 -> 0 actors (safe, 0%)
          // 2) Thu (dow=4) 03:00-05:00 -> 2 actors (safe, 5% <= 15%)
          // 3) Fri (dow=5) 01:00-03:00 -> 6 actors (safe/low depending on peak: 6/30=20% -> low)
          // Peak windows:
          // 1) Sun (dow=0) 10:00-12:00 -> 30 actors (100%)
          // 2) Tue (dow=2) 19:00-21:00 -> 26 actors
          // 3) Sat (dow=6) 20:00-22:00 -> 22 actors
          let count = 10;
          if (dow === 3 && (localHour === 2 || localHour === 3)) count = 0;
          else if (dow === 4 && (localHour === 3 || localHour === 4)) count = 1;
          else if (dow === 5 && (localHour === 1 || localHour === 2)) count = 3;
          else if (dow === 0 && (localHour === 10 || localHour === 11)) count = 15;
          else if (dow === 2 && (localHour === 19 || localHour === 20)) count = 13;
          else if (dow === 6 && (localHour === 20 || localHour === 21)) count = 11;

          for (let a = 0; a < count; a += 1) {
            events.push(
              ev({
                actorId: `u:d${dayOffset}-h${localHour}-a${a}`,
                featureKey: 'video_player',
                createdAt: ts,
              }),
            );
          }
        }
      }

      mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce(events);

      const res = await service.getUsageTrends(7, 'all', 330, 'ops');

      expect(res.maintenanceWindows.recommended).toHaveLength(3);
      expect(res.maintenanceWindows.recommended[0]).toEqual({
        rank: 1,
        dow: 3,
        startHour: 2,
        endHour: 4,
        localLabel: 'Wed 02:00–04:00 UTC+05:30',
        utcLabel: 'Tue 20:30–22:30 UTC',
        avgActiveActors: 0,
        pctOfDailyPeak: 0,
        risk: 'safe',
      });
      expect(res.maintenanceWindows.recommended[1]).toMatchObject({
        rank: 2,
        dow: 4,
        startHour: 3,
        endHour: 5,
        avgActiveActors: 2,
        risk: 'safe',
      });
      expect(res.maintenanceWindows.recommended[2]).toMatchObject({
        rank: 3,
        dow: 5,
        startHour: 1,
        endHour: 3,
        avgActiveActors: 6,
        pctOfDailyPeak: 20,
        risk: 'low',
      });

      expect(res.maintenanceWindows.avoidPeaks).toHaveLength(3);
      expect(res.maintenanceWindows.avoidPeaks[0]).toMatchObject({
        dow: 0,
        startHour: 10,
        endHour: 12,
        avgActiveActors: 30,
        pctOfDailyPeak: 100,
      });
      expect(res.maintenanceWindows.avoidPeaks[1]).toMatchObject({
        dow: 2,
        startHour: 19,
        endHour: 21,
        avgActiveActors: 26,
      });
      expect(res.maintenanceWindows.avoidPeaks[2]).toMatchObject({
        dow: 6,
        startHour: 20,
        endHour: 22,
        avgActiveActors: 22,
      });
    });

    it('assigns moderate risk when quietest window exceeds 30% of peak', () => {
      const candidates = [
        { dow: 0, startHour: 2, linearIdx: 2, avgActorsRaw: 4, avgActiveActors: 4 },
        { dow: 0, startHour: 3, linearIdx: 3, avgActorsRaw: 4.5, avgActiveActors: 4.5 },
        { dow: 0, startHour: 4, linearIdx: 4, avgActorsRaw: 5, avgActiveActors: 5 },
        { dow: 0, startHour: 6, linearIdx: 6, avgActorsRaw: 6, avgActiveActors: 6 },
        { dow: 0, startHour: 10, linearIdx: 10, avgActorsRaw: 10, avgActiveActors: 10 },
      ];
      const windows = selectMaintenanceWindows(candidates, 0, true);
      expect(windows.recommended[0]).toMatchObject({
        dow: 0,
        startHour: 2,
        pctOfDailyPeak: 40,
        risk: 'moderate',
      });
      // Window 3 overlaps window 2, so next non-overlapping are 4 (50%) and 6 (60%)
      expect(windows.recommended[1].startHour).toBe(4);
      expect(windows.recommended[2].startHour).toBe(6);
    });
  });

  describe('ops vs user_local timezone shifting & daypart breakdown', () => {
    it('classifies IST and EST 07:00 local events under early_morning in user_local mode vs ops UTC mode', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T22:00:00.000Z'));

      const events = [
        // IST (+330) user at 07:00 IST = 01:30 UTC
        ev({
          actorId: 'u:ist',
          featureKey: 'bible_reader',
          metadata: { tzOffsetMinutes: 330 },
          createdAt: '2026-12-14T01:30:00.000Z',
        }),
        // EST (-300) user at 07:00 EST = 12:00 UTC
        ev({
          actorId: 'u:est',
          featureKey: 'bible_reader',
          metadata: { tzOffsetMinutes: -300 },
          createdAt: '2026-12-14T12:00:00.000Z',
        }),
        // Event with no tzOffsetMinutes falls back to requested tzOffsetMinutes (0) -> 06:00 -> early_morning
        ev({
          actorId: 'u:fallback',
          featureKey: 'shorts',
          metadata: null,
          createdAt: '2026-12-14T06:00:00.000Z',
        }),
        // East-TZ event crossing midnight relative to UTC ops (21:30 UTC + 330m = Dec 15 03:00 -> night, clamped to Dec 14 in dailySeries)
        ev({
          actorId: 'u:east-late',
          featureKey: 'audio_sermons',
          metadata: { tzOffsetMinutes: 330 },
          createdAt: '2026-12-14T21:30:00.000Z',
        }),
      ];

      mockPrisma.analyticsEvent.findMany.mockResolvedValue(events);

      const userLocal = await service.getUsageTrends(7, 'all', 0, 'user_local');
      const earlyMorningLocal = userLocal.daypartBreakdown.find(
        (d) => d.key === 'early_morning',
      )!;
      expect(earlyMorningLocal.events).toBe(3);
      expect(earlyMorningLocal.uniqueActors).toBe(3);
      expect(earlyMorningLocal.sharePct).toBe(75);
      expect(earlyMorningLocal.topFeatures).toEqual([
        { featureKey: 'bible_reader', label: 'Bible Reader', sharePct: 66.7 },
        { featureKey: 'shorts', label: 'Shorts', sharePct: 33.3 },
      ]);

      const nightLocal = userLocal.daypartBreakdown.find(
        (d) => d.key === 'night',
      )!;
      expect(nightLocal.events).toBe(1);
      expect(userLocal.dailySeries[6]).toMatchObject({
        date: '2026-12-14',
        events: 4,
        dau: 4,
      });

      const opsUtc = await service.getUsageTrends(7, 'all', 0, 'ops');
      expect(
        opsUtc.daypartBreakdown.find((d) => d.key === 'early_morning')?.events,
      ).toBe(1); // only 06:00 UTC
      expect(
        opsUtc.daypartBreakdown.find((d) => d.key === 'afternoon')?.events,
      ).toBe(1); // 12:00 UTC
      expect(
        opsUtc.daypartBreakdown.find((d) => d.key === 'night')?.events,
      ).toBe(2); // 01:30 UTC + 21:30 UTC
    });
  });

  describe('dailySeries, new vs returning, 7d MA, stickiness, Sunday lift, features, versions, session depth', () => {
    it('computes complete trends response accurately across multi-week data', async () => {
      // Monday 2026-12-14T12:00:00Z
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

      const events: ReturnType<typeof ev>[] = [];

      // Prior 30d actor (Nov 25 -> before 14-day window starting Dec 1): u:veteran
      events.push(
        ev({
          actorId: 'u:veteran',
          platform: 'android',
          appVersion: '2.3.1',
          featureKey: 'bible_reader',
          createdAt: '2026-11-25T10:00:00.000Z',
        }),
      );

      // Previous equal 14-day window (Nov 17..Nov 30): 1 actor per day on Nov 18 & Nov 19, 2 events total
      events.push(
        ev({
          actorId: 'u:prev-1',
          platform: 'web',
          appVersion: 'web-1.8.0',
          featureKey: 'video_feed',
          createdAt: '2026-11-18T10:00:00.000Z',
        }),
        ev({
          actorId: 'u:prev-2',
          platform: 'web',
          appVersion: 'web-1.8.0',
          featureKey: 'video_feed',
          createdAt: '2026-11-19T10:00:00.000Z',
        }),
      );

      // Current 14-day window: Dec 1 .. Dec 14
      // u:veteran is active every day Dec 8 .. Dec 14 (7/7 daily cadence!) -> returning actor on Dec 8!
      for (let d = 8; d <= 14; d += 1) {
        const dayStr = String(d).padStart(2, '0');
        events.push(
          ev({
            actorId: 'u:veteran',
            platform: 'android',
            appVersion: '2.4.0',
            featureKey: 'bible_reader',
            sessionId: `s-vet-${d}`,
            durationMs: 120_000, // 2m -> 1_to_5m
            createdAt: `2026-12-${dayStr}T06:00:00.000Z`,
          }),
        );
      }

      // u:regular active on 5 days (Dec 9, 10, 11, 12, 13 -> 4_to_6_days), new on Dec 9
      for (const d of [9, 10, 11, 12, 13]) {
        const dayStr = String(d).padStart(2, '0');
        events.push(
          ev({
            actorId: 'u:regular',
            platform: 'ios',
            appVersion: '2.4.0',
            featureKey: 'shorts',
            sessionId: `s-reg-${d}`,
            durationMs: 420_000, // 7m -> 5_to_15m
            createdAt: `2026-12-${dayStr}T14:00:00.000Z`,
          }),
        );
      }

      // u:casual active on 2 days (Dec 10, Dec 13 -> 2_to_3_days), null sessionId tested
      events.push(
        ev({
          actorId: 'u:casual',
          platform: 'web',
          appVersion: 'web-1.9.0',
          featureKey: 'books',
          sessionId: null,
          durationMs: 0,
          createdAt: '2026-12-10T18:00:00.000Z',
        }),
        ev({
          actorId: 'u:casual',
          platform: 'web',
          appVersion: 'web-1.9.0',
          featureKey: 'books',
          sessionId: null,
          durationMs: 0,
          // 20 min later same session (1_to_5m? 20m -> over_15m!)
          createdAt: '2026-12-10T18:20:00.000Z',
        }),
        ev({
          actorId: 'u:casual',
          platform: 'web',
          appVersion: 'web-1.9.0',
          featureKey: 'articles',
          sessionId: null,
          durationMs: 30_000, // under_1m
          createdAt: '2026-12-13T18:00:00.000Z',
        }),
      );

      // Sunday Dec 13 (dow=0) extra congregation spike: 5 new actors (1_day cadence)
      for (let i = 1; i <= 5; i += 1) {
        events.push(
          ev({
            actorId: `u:sun-${i}`,
            platform: i <= 2 ? 'desktop' : 'android',
            appVersion: i <= 2 ? null : '2.3.1',
            featureKey: 'audio_sermons',
            sessionId: `s-sun-${i}`,
            durationMs: 1_000_000, // >15m -> over_15m
            createdAt: '2026-12-13T10:00:00.000Z',
          }),
        );
      }

      // Add extra features (>6 total) + an 'other' feature to test top-6 limit & filtering
      events.push(
        ev({
          actorId: 'u:veteran',
          platform: 'android',
          appVersion: '2.4.0',
          featureKey: 'songs',
          sessionId: 's-vet-14',
          durationMs: 0,
          createdAt: '2026-12-14T06:05:00.000Z',
        }),
        ev({
          actorId: 'u:veteran',
          platform: 'android',
          appVersion: '2.4.0',
          featureKey: 'playlists',
          sessionId: 's-vet-14',
          durationMs: 0,
          createdAt: '2026-12-14T06:06:00.000Z',
        }),
        ev({
          actorId: 'u:veteran',
          platform: 'backend',
          appVersion: '2.4.0',
          featureKey: 'unrecognized_custom',
          sessionId: 's-vet-14',
          durationMs: 0,
          createdAt: '2026-12-14T06:07:00.000Z',
        }),
      );

      // Preceding 7d (Dec 1..Dec 7) version usage for 2.3.1 to verify negative trend7dPct
      events.push(
        ev({
          actorId: 'u:old-ver-1',
          platform: 'android',
          appVersion: '2.3.1',
          featureKey: 'video_feed',
          sessionId: 's-old-1',
          durationMs: 20_000,
          createdAt: '2026-12-02T10:00:00.000Z',
        }),
        ev({
          actorId: 'u:old-ver-2',
          platform: 'android',
          appVersion: '2.3.1',
          featureKey: 'video_feed',
          sessionId: 's-old-2',
          durationMs: 20_000,
          createdAt: '2026-12-03T10:00:00.000Z',
        }),
      );

      // Future event (> now) must be ignored
      events.push(
        ev({
          actorId: 'u:future',
          createdAt: '2026-12-15T00:00:00.000Z',
        }),
      );

      mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce(events);

      const res = await service.getUsageTrends(14, 'all', 0, 'ops');

      expect(res.dailySeries).toHaveLength(14);
      // Dec 8: u:veteran (seen in prior 30d -> returningActors: 1, newActors: 0)
      const dec8 = res.dailySeries.find((d) => d.date === '2026-12-08')!;
      expect(dec8).toMatchObject({
        dau: 1,
        newActors: 0,
        returningActors: 1,
      });

      // Dec 13 (Sunday): u:veteran + u:regular + u:casual (returning) + 5 u:sun-* (new) = 8 DAU
      const dec13 = res.dailySeries.find((d) => d.date === '2026-12-13')!;
      expect(dec13).toMatchObject({
        dau: 8,
        newActors: 5,
        returningActors: 3,
        byPlatform: {
          android: 4, // u:veteran + 3 u:sun-*
          ios: 1,
          web: 1,
          desktop: 2,
        },
      });

      // Dec 14: u:veteran on android + backend
      const dec14 = res.dailySeries.find((d) => d.date === '2026-12-14')!;
      expect(dec14.byPlatform.backend).toBe(1);

      // Check 7-day rolling MA on Dec 13: Dec 7 (0), 8 (1), 9 (2), 10 (3), 11 (2), 12 (2), 13 (8) => 18/7 = 2.6
      expect(dec13.ma7Dau).toBe(2.6);

      // Summary WAU / MAU / Stickiness
      // Trailing 7d (Dec 8..14): u:veteran, u:regular, u:casual, 5 sun-* = 8
      // Trailing 30d (Nov 15..Dec 14): 8 + u:prev-1, u:prev-2, u:old-ver-1, u:old-ver-2 = 12
      expect(res.summary.wau).toBe(8);
      expect(res.summary.mau).toBe(12);
      expect(res.summary.stickinessPct).toBe(
        round1((res.summary.avgDau / res.summary.mau) * 100),
      );
      expect(res.summary.dauTrendDeltaPct).toBeGreaterThan(0);
      expect(res.summary.eventsTrendDeltaPct).toBeGreaterThan(0);

      // Sunday lift > 0
      expect(res.weekdayVsWeekend.sundayAvgDau).toBe(4); // (Dec 6: 0 + Dec 13: 8) / 2
      expect(res.weekdayVsWeekend.sundayLiftPct).toBeGreaterThan(0);

      // Feature trends: capped at 6, sorted by currentEvents desc, 'other' excluded
      expect(res.featureTrends).toHaveLength(6);
      expect(res.featureTrends[0].featureKey).toBe('bible_reader');
      expect(res.featureTrends[0].peakDaypart).toBe('early_morning');
      expect(res.featureTrends[0].dailySparkline).toHaveLength(14);
      expect(res.featureTrends.some((f) => f.featureKey === 'other')).toBe(false);

      // Version adoption
      expect(res.versionAdoption).toHaveLength(2);
      expect(res.versionAdoption.every((row) => row.platform === 'android')).toBe(true);
      const android231 = res.versionAdoption.find(
        (v) => v.appVersion === '2.3.1' && v.platform === 'android',
      );
      expect(android231).toMatchObject({
        activeActors: 5, // 3 sun + 2 old-ver
      });
      // Last 7d: 3 actors (u:sun-3,4,5), prev 7d (Dec 1..7): 2 actors (u:old-ver-1,2) => +50%
      expect(android231?.trend7dPct).toBe(50);

      // Session depth duration buckets & cadence
      const bucketMap = new Map(
        res.sessionDepth.durationBuckets.map((b) => [b.key, b.sessions]),
      );
      expect(bucketMap.get('under_1m')).toBe(3); // s-old-1, s-old-2, u:casual Dec 13
      expect(bucketMap.get('1_to_5m')).toBe(7); // 7 u:veteran sessions
      expect(bucketMap.get('5_to_15m')).toBe(5); // 5 u:regular sessions
      expect(bucketMap.get('over_15m')).toBe(6); // 5 u:sun-* + 1 u:casual 20m span

      const cadenceMap = new Map(
        res.sessionDepth.returnCadence.map((c) => [c.key, c.actors]),
      );
      expect(cadenceMap.get('daily')).toBe(1); // u:veteran
      expect(cadenceMap.get('4_to_6_days')).toBe(1); // u:regular
      expect(cadenceMap.get('2_to_3_days')).toBe(1); // u:casual
      expect(cadenceMap.get('1_day')).toBe(5); // u:sun-1..5
    });

    it('returns every active installation version and handles livePulse states', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:10:00.000Z'));

      const events: ReturnType<typeof ev>[] = [];
      // Every active version must be visible, including low-adoption releases.
      for (let v = 1; v <= 10; v += 1) {
        const actorsCount = 11 - v;
        for (let a = 1; a <= actorsCount; a += 1) {
          events.push(
            ev({
              actorId: `u:v${v}-a${a}`,
              appVersion: `1.${v}.0`,
              platform: 'android',
              createdAt: '2026-12-10T10:00:00.000Z',
            }),
          );
        }
      }

      // Prior Mondays (Nov 16, 23, 30, Dec 7) at 12:05Z with 4 actors each -> typicalActorsForSlot = 4
      for (const iso of [
        '2026-11-16T12:05:00.000Z',
        '2026-11-23T12:05:00.000Z',
        '2026-11-30T12:05:00.000Z',
        '2026-12-07T12:05:00.000Z',
      ]) {
        for (let i = 1; i <= 4; i += 1) {
          events.push(
            ev({
              actorId: `u:v1-a${i}`,
              appVersion: '1.1.0',
              createdAt: iso,
            }),
          );
        }
      }

      // 8 actors in last 15m (2x typical 4 -> peak)
      for (let i = 1; i <= 8; i += 1) {
        events.push(
          ev({
            actorId: `u:v1-a${i}`,
            appVersion: '1.1.0',
            createdAt: '2026-12-14T12:05:00.000Z',
          }),
        );
      }

      mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce(events);

      const res = await service.getUsageTrends(30, 'all', 0, 'ops');
      expect(res.versionAdoption).toHaveLength(10);
      expect(res.versionAdoption.map((row) => row.appVersion)).toContain('1.10.0');
      expect(res.versionAdoption[0].appVersion).toBe('1.1.0');
      expect(res.summary.livePulse).toEqual({
        activeActorsLast15m: 8,
        typicalActorsForSlot: 4,
        status: 'peak',
        dataStatus: 'observed',
        safeToDeployNow: false,
      });
    });

    it('computes sundayLiftPct = 100 when weekdayAvgDau is 0 and sundayAvgDau > 0', async () => {
      // 2026-12-13 is Sunday
      jest.useFakeTimers().setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

      mockPrisma.analyticsEvent.findMany.mockResolvedValueOnce([
        ev({
          actorId: 'u:sun-only',
          createdAt: '2026-12-13T10:00:00.000Z',
        }),
      ]);

      const res = await service.getUsageTrends(2, 'all', 0, 'ops');
      expect(res.weekdayVsWeekend.weekdayAvgDau).toBe(0);
      expect(res.weekdayVsWeekend.sundayAvgDau).toBe(1);
      expect(res.weekdayVsWeekend.sundayLiftPct).toBe(100);
    });
  });
});
