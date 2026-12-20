import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

const TTL_SECONDS = 13 * 60 * 60;

@Injectable()
export class SermonProxyTokenService {
  constructor(private readonly config: ConfigService) {}

  private keys(): string[] {
    const raw = this.config.get<string>('auth.jwtKeysRaw') ?? process.env.AUTH_JWT_KEYS ?? '';
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        return Object.values(parsed).filter((v): v is string => typeof v === 'string' && v.length > 0).reverse();
      } catch { return []; }
    }
    const fallback = this.config.get<string>('auth.jwtSecretFallback') ?? process.env.AUTH_JWT_SECRET;
    return fallback ? [fallback] : [];
  }

  private signature(message: string, key: string): Buffer {
    const scopedKey = createHmac('sha256', key).update('sermon-search-proxy-v1').digest();
    return createHmac('sha256', scopedKey).update(message).digest();
  }

  issue(): string | null {
    const key = this.keys()[0];
    if (!key) return null;
    const expires = Math.floor(Date.now() / 1000) + TTL_SECONDS;
    const message = 'mp1.' + expires + '.' + randomBytes(12).toString('base64url');
    return message + '.' + this.signature(message, key).toString('base64url');
  }

  verify(token: string): boolean {
    const parts = token.split('.');
    if (parts.length !== 4 || parts[0] !== 'mp1' || !/^\d{10}$/.test(parts[1]) ||
        !/^[A-Za-z0-9_-]{16}$/.test(parts[2]) || !/^[A-Za-z0-9_-]{43}$/.test(parts[3])) return false;
    const now = Math.floor(Date.now() / 1000);
    const expires = Number(parts[1]);
    if (expires <= now || expires > now + TTL_SECONDS + 60) return false;
    const signature = Buffer.from(parts[3], 'base64url');
    return this.keys().some(key => {
      const expected = this.signature(parts.slice(0, 3).join('.'), key);
      return signature.length === expected.length && timingSafeEqual(signature, expected);
    });
  }

  publicUrl(): string | null {
    const raw = this.config.get<string>('SERMON_PROXY_PUBLIC_URL') || process.env.SERMON_PROXY_PUBLIC_URL;
    if (!raw) return null;
    try {
      const url = new URL(raw);
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') return null;
      return url.origin + '/api/sermon-rag';
    } catch { return null; }
  }
}
