import { ConfigService } from '@nestjs/config';
import { SermonProxyTokenService } from './sermon-proxy-token.service';
import { SermonProxyController } from './sermon-proxy.controller';

describe('Moment compatibility proxy', () => {
  const values: Record<string, string> = {
    'auth.jwtKeysRaw': '{"v1":"test-secret-one"}',
    SERMON_PROXY_PUBLIC_URL: 'https://example.onrender.com',
    'sermonVector.namespace': 'video-chunks',
  };
  const config = { get: (key: string) => values[key] } as unknown as ConfigService;
  const tokens = new SermonProxyTokenService(config);
  const rag = { search: jest.fn().mockResolvedValue([{ id: 'chunk', score: 0.9 }]) };
  const controller = new SermonProxyController(tokens, rag as any, config);

  it('issues scoped tokens and rejects tampering', () => {
    const token = tokens.issue()!;
    expect(tokens.verify(token)).toBe(true);
    expect(tokens.verify(token + 'x')).toBe(false);
    expect(tokens.verify('ordinary-access-token')).toBe(false);
    expect(tokens.publicUrl()).toBe('https://example.onrender.com/api/sermon-rag');
  });
  it('accepts only the configured namespace and bounded queries', async () => {
    const auth = 'Bearer ' + tokens.issue();
    await expect(controller.query(auth, 'video-chunks', { data: 'hope', topK: 99, queryMode: 'HYBRID' }))
      .resolves.toEqual({ result: [{ id: 'chunk', score: 0.9 }] });
    expect(rag.search).toHaveBeenCalledWith('hope', 50);
    await expect(controller.query(auth, 'other', { data: 'hope' })).rejects.toThrow();
    await expect(controller.query('', 'video-chunks', { data: 'hope' })).rejects.toThrow();
    await expect(controller.query(auth, 'video-chunks', { data: 'x'.repeat(1001) })).rejects.toThrow();
  });
});
