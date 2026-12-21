const test = require('node:test');
const assert = require('node:assert/strict');
const { imageDimensions, imageExtension } = require('../lib/book_covers');

test('recognizes PNG and JPEG dimensions and rejects non-images', () => {
  const png = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(png);
  png.writeUInt32BE(120, 16);
  png.writeUInt32BE(200, 20);
  assert.deepEqual(imageDimensions(png), { width: 120, height: 200 });
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 8, 8, 0, 200, 0, 120, 1]);
  assert.deepEqual(imageDimensions(jpeg), { width: 120, height: 200 });
  assert.equal(imageExtension(png), 'png');
  assert.equal(imageExtension(jpeg), 'jpg');
  assert.equal(imageExtension(Buffer.from('invalid')), null);
  assert.equal(imageDimensions(Buffer.from('<html>challenge</html>')), null);
  assert.equal(imageDimensions(Buffer.from([0xff, 0xd8, 0xff])), null);
});
