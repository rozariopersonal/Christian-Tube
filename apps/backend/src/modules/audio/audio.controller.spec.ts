import { NotAcceptableException } from '@nestjs/common';
import { AudioController } from './audio.controller';
import { AudioService } from './audio.service';
import { gunzipSync } from 'node:zlib';

describe('AudioController sync responses', () => {
  const service = { getFullSyncPayload: jest.fn(), getSyncData: jest.fn() };
  const controller = new AudioController({} as any, service as unknown as AudioService);
  const response = () => ({
    vary: jest.fn(), type: jest.fn(), set: jest.fn(),
    send: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis(),
  });
  beforeEach(() => jest.resetAllMocks());

  it('sends compressed full sync when gzip is accepted', async () => {
    const body = Buffer.from('compressed');
    service.getFullSyncPayload.mockResolvedValue(body);
    const req = { headers: { 'accept-encoding': 'gzip' }, acceptsEncodings: () => 'gzip' };
    const res = response();
    await controller.getSyncData(undefined, req as any, res as any);
    expect(service.getFullSyncPayload).toHaveBeenCalledWith(true);
    expect(res.vary).toHaveBeenCalledWith('Accept-Encoding');
    expect(res.set).toHaveBeenCalledWith('Content-Encoding', 'gzip');
    expect(res.send).toHaveBeenCalledWith(body);
  });

  it('preserves identity JSON for clients without gzip', async () => {
    const body = Buffer.from('{"data":[]}');
    service.getFullSyncPayload.mockResolvedValue(body);
    const res = response();
    await controller.getSyncData('0', { headers: {} } as any, res as any);
    expect(service.getFullSyncPayload).toHaveBeenCalledWith(false);
    expect(res.set).not.toHaveBeenCalled();
    expect(res.send).toHaveBeenCalledWith(body);
  });

  it('rejects unsupported encodings and leaves delta sync unchanged', async () => {
    const res = response();
    await expect(controller.getSyncData(undefined, {
      headers: { 'accept-encoding': 'identity;q=0' }, acceptsEncodings: () => false,
    } as any, res as any)).rejects.toBeInstanceOf(NotAcceptableException);
    service.getSyncData.mockResolvedValue([{ id: 's1' }]);
    await controller.getSyncData('123', { headers: {} } as any, res as any);
    expect(service.getSyncData).toHaveBeenCalledWith(123);
    expect(res.json).toHaveBeenCalledWith({ data: [{ id: 's1' }] });
  });

  it('compresses large deltas for gzip clients and preserves their JSON', async () => {
    const data = [{ id: 's1', tracks: [{ id: 't1', title: 'Teaching '.repeat(300) }] }];
    service.getSyncData.mockResolvedValue(data);
    const req = { headers: { 'accept-encoding': 'gzip' }, acceptsEncodings: () => 'gzip' };
    const res = response();
    await controller.getSyncData('123', req as any, res as any, '1');
    expect(service.getSyncData).toHaveBeenCalledWith(123, true);
    expect(res.vary).toHaveBeenCalledWith('Accept-Encoding');
    expect(res.set).toHaveBeenCalledWith('Content-Encoding', 'gzip');
    expect(JSON.parse(gunzipSync(res.send.mock.calls[0][0]).toString())).toEqual({ data });
  });

  it('uses identity for small deltas unless the client requires gzip', async () => {
    service.getSyncData.mockResolvedValue([]);
    const req = { headers: { 'accept-encoding': 'gzip' }, acceptsEncodings: () => 'gzip' };
    const res = response();
    await controller.getSyncData('123', req as any, res as any);
    expect(res.json).toHaveBeenCalledWith({ data: [] });
    const required = { headers: { 'accept-encoding': 'gzip, identity;q=0' },
      acceptsEncodings: (...encodings: string[]) => encodings.length > 1 ? 'gzip' : false };
    const compressed = response();
    await controller.getSyncData('123', required as any, compressed as any);
    expect(JSON.parse(gunzipSync(compressed.send.mock.calls[0][0]).toString())).toEqual({ data: [] });
  });

  it('rejects unsupported delta encodings', async () => {
    await expect(controller.getSyncData('123', {
      headers: { 'accept-encoding': 'identity;q=0' }, acceptsEncodings: () => false,
    } as any, response() as any)).rejects.toBeInstanceOf(NotAcceptableException);
    expect(service.getSyncData).not.toHaveBeenCalled();
  });
});
