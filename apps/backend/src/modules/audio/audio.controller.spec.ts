import { NotAcceptableException } from '@nestjs/common';
import { AudioController } from './audio.controller';
import { AudioService } from './audio.service';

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
});
