import { SermonMoment } from '../services/sermon-rag.service';

/**
 * The ranked moment list a player was opened from, plus the active index.
 */
export interface MomentPlaybackContext {
  query: string;
  moments: readonly SermonMoment[];
  index: number;
}

export function clampMomentIndex(ctx: MomentPlaybackContext, index: number): number {
  if (ctx.moments.length === 0) return 0;
  return Math.max(0, Math.min(ctx.moments.length - 1, index));
}

export function withMomentIndex(
  ctx: MomentPlaybackContext,
  index: number,
): MomentPlaybackContext {
  return {
    query: ctx.query,
    moments: ctx.moments,
    index: clampMomentIndex(ctx, index),
  };
}

export function getActiveMoment(ctx: MomentPlaybackContext): SermonMoment | null {
  if (ctx.moments.length === 0) return null;
  return ctx.moments[clampMomentIndex(ctx, ctx.index)] ?? null;
}

export function isValidMomentPlaybackContext(value: unknown): value is MomentPlaybackContext {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<MomentPlaybackContext>;
  return (
    typeof candidate.query === 'string' &&
    Array.isArray(candidate.moments) &&
    candidate.moments.length > 0 &&
    typeof candidate.index === 'number' &&
    Number.isFinite(candidate.index) &&
    candidate.moments.every(
      (m) =>
        m !== null &&
        typeof m === 'object' &&
        typeof m.videoId === 'string' &&
        m.videoId.length > 0 &&
        typeof m.startSeconds === 'number' &&
        Number.isFinite(m.startSeconds),
    )
  );
}
