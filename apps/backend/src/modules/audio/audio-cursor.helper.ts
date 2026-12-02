import { ConflictException } from '@nestjs/common';
import { createHash, createHmac, timingSafeEqual } from 'crypto';

export const AUDIO_CURSOR_TTL_SECONDS = 15 * 60; // 15 minutes

export interface AudioCursorPayload {
  offset: number;
  fp: string;
  exp: number;
}

/**
 * Computes a deterministic fingerprint over the route and normalized filter
 * parameters so a cursor minted for one query cannot be replayed against a
 * different filter/sort/revision combination.
 */
export function buildRequestFingerprint(
  route: string,
  params: Record<string, unknown>,
): string {
  const normalized = canonicalizeValue({ route, params });
  return createHash('sha256')
    .update(JSON.stringify(normalized))
    .digest('hex')
    .slice(0, 32);
}

/**
 * Encodes a stateless HMAC-SHA256 signed cursor token:
 * `base64url(JSON({ offset, fp, exp })) + "." + base64url(HMAC-SHA256)`
 */
export function encodeAudioCursor(
  input: { offset: number; fp: string; exp?: number },
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): string {
  const payload: AudioCursorPayload = {
    offset: Math.max(0, Math.floor(input.offset)),
    fp: input.fp,
    exp: input.exp ?? nowSec + AUDIO_CURSOR_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url',
  );
  const sig = signPayload(encodedPayload, secret);
  return `${encodedPayload}.${sig}`;
}

/**
 * Verifies signature, expiration, and request fingerprint of a stateless
 * cursor. Throws HTTP 409 Conflict (`CURSOR_EXPIRED`) on any invalid,
 * tampered, expired, or mismatched cursor.
 */
export function decodeAudioCursor(
  cursor: string,
  expectedFp: string,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): AudioCursorPayload {
  const fail = (message: string): never => {
    throw new ConflictException({
      code: 'CURSOR_EXPIRED',
      message,
    });
  };

  if (!cursor || typeof cursor !== 'string') {
    fail('Pagination cursor is invalid or expired. Please refresh results.');
  }

  const parts = cursor.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    fail('Pagination cursor is malformed or expired. Please refresh results.');
  }

  const [encodedPayload, providedSig] = parts;
  const expectedSig = signPayload(encodedPayload, secret);

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    fail('Pagination cursor signature is invalid. Please refresh results.');
  }

  let parsed: unknown;
  try {
    const json = Buffer.from(encodedPayload, 'base64url').toString('utf8');
    parsed = JSON.parse(json);
  } catch {
    fail('Pagination cursor payload is unreadable. Please refresh results.');
  }

  if (!parsed || typeof parsed !== 'object') {
    fail('Pagination cursor payload is invalid. Please refresh results.');
  }

  const { offset, fp, exp } = parsed as Partial<AudioCursorPayload>;
  if (
    typeof offset !== 'number' ||
    !Number.isInteger(offset) ||
    offset < 0 ||
    typeof fp !== 'string' ||
    typeof exp !== 'number' ||
    !Number.isFinite(exp)
  ) {
    fail('Pagination cursor fields are invalid. Please refresh results.');
  }

  if (exp <= nowSec) {
    fail('Pagination cursor has expired. Please refresh results.');
  }

  if (fp !== expectedFp) {
    fail(
      'Pagination cursor does not match the current query or catalog revision. Please refresh results.',
    );
  }

  return { offset, fp, exp };
}

function signPayload(encodedPayload: string, secret: string): string {
  return createHmac('sha256', secret || 'christian-tube-audio-cursor-default')
    .update(encodedPayload)
    .digest('base64url');
}

function canonicalizeValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    return value.map((v) => canonicalizeValue(v));
  }
  if (typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const val = (value as Record<string, unknown>)[key];
      if (val !== undefined) {
        sorted[key] = canonicalizeValue(val);
      }
    }
    return sorted;
  }
  return value;
}
