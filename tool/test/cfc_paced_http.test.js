const test = require('node:test');
const assert = require('node:assert/strict');
const { createPacedFetcher, retryAfterMs } = require('../lib/cfc_paced_http');

test('parses both Retry-After forms', () => {
  assert.equal(retryAfterMs('12', 0), 12000);
  assert.equal(retryAfterMs('Thu, 01 Jan 1970 00:00:10 GMT', 4000), 6000);
  assert.equal(retryAfterMs('invalid', 0), null);
});

test('paces requests, honors rate limits and stops on persistent limits', async () => {
  let time = 0, calls = 0;
  const waits = [];
  const fetch = createPacedFetcher({
    now: () => time, wait: async ms => { waits.push(ms); time += ms; },
    request: async () => {
      calls++;
      if (calls === 1) throw Object.assign(new Error('limited'), { status: 429, retryAfter: '2' });
      return Buffer.from('தமிழ்');
    },
  });
  assert.equal(await fetch('https://example.test'), 'தமிழ்');
  assert.equal(await fetch('https://example.test'), 'தமிழ்');
  assert.ok(waits.includes(2000));
  assert.ok(waits.includes(1000));
  const blocked = createPacedFetcher({
    now: () => time, wait: async ms => { time += ms; },
    request: async () => { throw Object.assign(new Error('limited'), { status: 429, retryAfter: '600' }); },
  });
  await assert.rejects(blocked('https://example.test'), { code: 'CFC_RATE_LIMIT' });
});
