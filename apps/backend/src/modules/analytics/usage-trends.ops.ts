import {
  classifyLivePulse,
  round2,
  selectMaintenanceWindows,
  WindowCandidate,
} from './usage-trends.helpers';
import { UsageTrendsResponse } from './usage-trends.types';

/** Computes operational 2-hour maintenance windows, peak windows, and live 15-minute traffic pulse. */
export function computeOpsWindowsAndPulse(params: {
  currentDates: string[];
  currentDateDows: number[];
  nowOpsHour: number;
  safeTzOffset: number;
  opsActorsByDayHour: Map<string, Set<string>>;
  activeActorsLast15m: number;
  matchedHistoricalSlots: Set<string>[];
  hasTraffic: boolean;
}): {
  livePulse: UsageTrendsResponse['summary']['livePulse'];
  maintenanceWindows: UsageTrendsResponse['maintenanceWindows'];
} {
  const {
    currentDates,
    currentDateDows,
    nowOpsHour,
    safeTzOffset,
    opsActorsByDayHour,
    activeActorsLast15m,
    matchedHistoricalSlots,
    hasTraffic,
  } = params;

  const slotTotals2h = new Array<number>(168).fill(0);
  const slotCounts2h = new Array<number>(168).fill(0);

  for (let dIdx = 0; dIdx < currentDates.length; dIdx += 1) {
    const dateStr = currentDates[dIdx];
    const dow = currentDateDows[dIdx];
    const isToday = dIdx === currentDates.length - 1;

    for (let hour = 0; hour < 24; hour += 1) {
      if (isToday && hour > nowOpsHour) {
        continue;
      }
      const linearIdx = dow * 24 + hour;
      const firstSet = opsActorsByDayHour.get(`${dateStr}|${hour}`);

      if (isToday && hour >= nowOpsHour) {
        continue;
      }

      let secondSet: Set<string> | undefined;
      if (hour < 23) {
        secondSet = opsActorsByDayHour.get(`${dateStr}|${hour + 1}`);
      } else if (dIdx + 1 < currentDates.length) {
        secondSet = opsActorsByDayHour.get(`${currentDates[dIdx + 1]}|0`);
      }

      let unionSize = 0;
      if (firstSet && secondSet) {
        const union = new Set<string>(firstSet);
        for (const id of secondSet) union.add(id);
        unionSize = union.size;
      } else {
        unionSize = (firstSet?.size ?? 0) + (secondSet?.size ?? 0);
      }
      slotTotals2h[linearIdx] += unionSize;
      slotCounts2h[linearIdx] += 1;
    }
  }

  const candidates: WindowCandidate[] = [];
  for (let linearIdx = 0; linearIdx < 168; linearIdx += 1) {
    const count = slotCounts2h[linearIdx];
    if (count <= 0) continue;
    const avgRaw = slotTotals2h[linearIdx] / count;
    candidates.push({
      dow: Math.floor(linearIdx / 24),
      startHour: linearIdx % 24,
      linearIdx,
      avgActorsRaw: avgRaw,
      avgActiveActors: round2(avgRaw),
    });
  }

  const maintenanceWindows = selectMaintenanceWindows(
    candidates,
    safeTzOffset,
    hasTraffic,
  );

  // A missing historical slot is not evidence of zero traffic.
  const observedSlots = matchedHistoricalSlots.filter((slot) => slot.size > 0);
  const typicalActorsForSlot = observedSlots.length > 0
    ? observedSlots.reduce((sum, slot) => sum + slot.size, 0) / observedSlots.length
    : 0;
  const livePulse = classifyLivePulse(
    activeActorsLast15m,
    typicalActorsForSlot,
    observedSlots.length,
  );

  return { livePulse, maintenanceWindows };
}
