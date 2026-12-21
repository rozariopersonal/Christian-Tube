const { TextDecoder } = require('node:util');

/** Decode complete UTF-8 input without silently replacing invalid bytes. */
function decodeUtf8(bytes) {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (text.includes('\uFFFD')) {
    throw new Error('Source contains a Unicode replacement character');
  }
  return text;
}

/** Stream chunks can split a multibyte character at any byte boundary. */
async function readUtf8Stream(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return decodeUtf8(Buffer.concat(chunks));
}

module.exports = { decodeUtf8, readUtf8Stream };
