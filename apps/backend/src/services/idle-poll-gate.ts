const ACTIVE_INTERVAL_MS = 5 * 60_000;
const IDLE_INTERVAL_MS = 15 * 60_000;

// Scheduled workers keep their normal cadence while busy and back off when idle.
// Failures are retried on the next scheduled tick.
export class IdlePollGate {
  private nextAt = 0;
  private idleRuns = 0;

  shouldPoll(now = Date.now()): boolean {
    return now >= this.nextAt;
  }

  record(workFound: boolean | null, now = Date.now()): void {
    if (workFound === null) {
      this.nextAt = 0;
      this.idleRuns = 0;
      return;
    }
    this.idleRuns = workFound ? 0 : this.idleRuns + 1;
    this.nextAt = now + (this.idleRuns >= 2 ? IDLE_INTERVAL_MS : ACTIVE_INTERVAL_MS);
  }
}
