/** Reserved marker, overwritten at ingestion, never taken from client metadata. */
export const OCCURRENCE_SOURCE = '_analyticsOccurrenceSource';
const MAX_CLOCK_SKEW_MS = 2 * 60 * 1000;
// Older batches stored their receipt time as the event time if no timestamp
// was supplied. Near-identical legacy times cannot prove live observation.
const LEGACY_RECEIPT_MARGIN_MS = 1000;

export function readClientOccurrence(
  value: Date | string | null | undefined,
  receivedAt: Date,
): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  const ms = date.getTime();
  return Number.isFinite(ms) &&
    ms > 0 &&
    ms <= receivedAt.getTime() + MAX_CLOCK_SKEW_MS
    ? date
    : null;
}

export function occurrenceForAnalytics(
  row: {
    createdAt: Date;
    clientTimestamp?: Date | null;
    metadata?: unknown;
  },
  now: Date,
): { occurredAt: Date; verified: boolean } | null {
  const received = row.createdAt;
  const receivedMs = received.getTime();
  if (!Number.isFinite(receivedMs) || receivedMs > now.getTime()) return null;
  const client = readClientOccurrence(row.clientTimestamp, received);
  const source = row.metadata && typeof row.metadata === 'object'
    ? (row.metadata as Record<string, unknown>)[OCCURRENCE_SOURCE]
    : undefined;
  if (!client || client > now || source === 'receipt') {
    return { occurredAt: received, verified: false };
  }
  const verified = source === 'client' ||
    Math.abs(receivedMs - client.getTime()) > LEGACY_RECEIPT_MARGIN_MS;
  return { occurredAt: client, verified };
}
