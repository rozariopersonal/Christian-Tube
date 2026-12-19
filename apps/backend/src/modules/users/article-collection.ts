import { BadRequestException } from '@nestjs/common';

type Event = {
  key: string;
  kind: 'favourite' | 'later' | 'progress' | 'complete';
  at: number;
  value: boolean | { session: string; started: number; percent: number; anchor?: number };
};

export function parseArticleEvent(input: unknown): Event {
  const e = input as Event;
  const invalid = () => { throw new BadRequestException('Invalid article collection event'); };
  if (!e || typeof e.key !== 'string' || !/^[a-z0-9_-]{1,20}:[a-zA-Z0-9_-]{1,160}$/.test(e.key)
    || !['favourite', 'later', 'progress', 'complete'].includes(e.kind)
    || !Number.isSafeInteger(e.at) || e.at < 1 || e.at > Date.now() + 60000) return invalid();
  if (e.kind === 'progress') {
    const v = e.value as Exclude<Event['value'], boolean>;
    if (!v || typeof v !== 'object' || typeof v.session !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(v.session)
      || !Number.isSafeInteger(v.started) || v.started < 1 || v.started > e.at
      || !Number.isFinite(v.percent) || v.percent < 0 || v.percent > 100
      || (v.anchor !== undefined && (!Number.isSafeInteger(v.anchor) || v.anchor < 0))) return invalid();
  } else if (typeof e.value !== 'boolean' || (e.kind === 'complete' && !e.value)) return invalid();
  return e;
}

export function mergeArticleEvent(previous: Record<string, any>, event: Event): Record<string, any> {
  const state = { ...previous };
  if (event.kind === 'complete') {
    state.completed = true;
    state.completedAt = Math.min(state.completedAt ?? event.at, event.at);
    if ((state.laterAt ?? 0) <= event.at) { state.later = false; state.laterAt = event.at; }
    return state;
  }
  if (event.kind === 'progress') {
    const value = event.value as Exclude<Event['value'], boolean>;
    const old = state.progress as typeof value | undefined;
    if (!old || value.started > old.started || (value.started === old.started && value.session > old.session)
      || (value.session === old.session && value.percent > old.percent)) state.progress = value;
    return state;
  }
  const stamp = event.kind + 'At';
  if ((state[stamp] ?? 0) < event.at || ((state[stamp] ?? 0) === event.at && event.value === false)) {
    state[event.kind] = event.value;
    state[stamp] = event.at;
  }
  return state;
}
