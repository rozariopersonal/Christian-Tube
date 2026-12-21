const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { decodeUtf8, readUtf8Stream } = require('../lib/utf8_stream');

test('preserves Tamil and emoji split across every byte boundary', async () => {
  const text = 'தமிழ் க 🙏';
  const chunks = [...Buffer.from(text)].map(byte => Buffer.from([byte]));
  assert.equal(await readUtf8Stream(Readable.from(chunks)), text);
});

test('rejects truncated, invalid, and already replaced text', async () => {
  assert.throws(() => decodeUtf8(Buffer.from([0xe0, 0xae])), /encoded data/);
  assert.throws(() => decodeUtf8(Buffer.from([0xff])), /encoded data/);
  assert.throws(() => decodeUtf8(Buffer.from('\uFFFD')), /replacement/);
  await assert.rejects(readUtf8Stream(Readable.from([Buffer.from([0xff])])));
});

test('propagates stream errors', async () => {
  const stream = Readable.from((async function* () {
    yield Buffer.from('partial');
    throw new Error('connection lost');
  })());
  await assert.rejects(readUtf8Stream(stream), /connection lost/);
});
