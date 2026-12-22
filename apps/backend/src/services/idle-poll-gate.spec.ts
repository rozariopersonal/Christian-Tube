import { IdlePollGate } from './idle-poll-gate';

describe('IdlePollGate', () => {
  it('backs off only after repeated idle polls and resumes normal cadence for work', () => {
    const gate = new IdlePollGate();
    expect(gate.shouldPoll(0)).toBe(true);
    gate.record(false, 0);
    expect(gate.shouldPoll(299_999)).toBe(false);
    expect(gate.shouldPoll(300_000)).toBe(true);
    gate.record(false, 300_000);
    expect(gate.shouldPoll(1_199_999)).toBe(false);
    expect(gate.shouldPoll(1_200_000)).toBe(true);
    gate.record(true, 1_200_000);
    expect(gate.shouldPoll(1_500_000)).toBe(true);
    gate.record(null, 1_500_000);
    expect(gate.shouldPoll(1_500_000)).toBe(true);
  });
});
