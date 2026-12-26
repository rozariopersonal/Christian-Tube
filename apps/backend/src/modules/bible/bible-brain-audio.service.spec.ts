import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import {
  BibleBrainAudioService,
  normalizeBibleBrainTimings,
} from './bible-brain-audio.service';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('BibleBrainAudioService', () => {
  let cacheService: {
    isEnabled: jest.Mock;
    getOrSet: jest.Mock;
  };

  const makeConfig = (key?: string) =>
    ({
      get: jest.fn((k: string) => (k === 'bibleBrainApiKey' ? key : undefined)),
    }) as unknown as ConfigService;

  beforeEach(() => {
    jest.resetAllMocks();
    cacheService = {
      isEnabled: jest.fn().mockReturnValue(true),
      getOrSet: jest.fn(
        async (_ns: string, _key: string, _ttl: number, loader: () => Promise<any>) =>
          loader(),
      ),
    };
  });

  it('reports unconfigured status and throws NotFound when key is missing', async () => {
    const svc = new BibleBrainAudioService(makeConfig(undefined), cacheService as any);
    expect(await svc.getAudioStatus()).toEqual({
      bibleBrainConfigured: false,
      supportedVersionIds: [],
    });
    await expect(svc.getChapterAudio('TAOBVSI', 1, 1)).rejects.toThrow(NotFoundException);
  });

  it('validates invalid book/chapter and unmapped versions', async () => {
    const svc = new BibleBrainAudioService(makeConfig('bb-key'), cacheService as any);
    await expect(svc.getChapterAudio('UNKNOWN_VER', 1, 1)).rejects.toThrow(NotFoundException);
    await expect(svc.getChapterAudio('TAOBVSI', 99, 1)).rejects.toThrow(BadRequestException);
    await expect(svc.getChapterAudio('TAOBVSI', 1, 0)).rejects.toThrow(BadRequestException);
  });

  it('resolves OT/NT filesets, prefers timestamped ones, and returns audioLinks + timings', async () => {
    const svc = new BibleBrainAudioService(makeConfig('bb-key'), cacheService as any);

    mockedAxios.get.mockImplementation(async (url: string) => {
      if (url.endsWith('/bibles')) {
        return {
          data: {
            data: [
              {
                abbr: 'TAMOV',
                filesets: {
                  'dbp-prod': [
                    { id: 'TAMOVSO1DA', type: 'audio_drama', size: 'OT' },
                    { id: 'TAMOVSN1DA', type: 'audio_drama', size: 'NT' },
                    { id: 'TAMOVSO1', type: 'audio', size: 'OT' },
                  ],
                },
              },
            ],
          },
        } as any;
      }
      if (url.endsWith('/timestamps')) {
        return {
          data: { data: [{ fileset_id: 'TAMOVSO1DA' }] },
        } as any;
      }
      if (url.includes('/filesets/TAMOVSO1DA/GEN/1')) {
        return {
          data: { data: [{ path: 'https://cdn.example/tamov_gen1_drama.mp3' }] },
        } as any;
      }
      if (url.includes('/filesets/TAMOVSO1/GEN/1')) {
        return {
          data: { data: [{ path: 'https://cdn.example/tamov_gen1_std.mp3' }] },
        } as any;
      }
      if (url.includes('/timestamps/TAMOVSO1DA/GEN/1')) {
        return {
          data: {
            data: [
              { verse_start: 1, timestamp: 0.0 },
              { verse_start: 2, timestamp: 4.5 },
              { verse_start: 3, timestamp: 9.2 },
            ],
          },
        } as any;
      }
      if (url.includes('/timestamps/TAMOVSO1/GEN/1')) {
        throw new Error('No timings');
      }
      throw new Error(`Unexpected url: ${url}`);
    });

    const res = await svc.getChapterAudio('taobvsi', 1, 1);
    expect(res).toEqual({
      versionId: 'TAOBVSI',
      bookNumber: 1,
      chapter: 1,
      provider: 'biblebrain',
      audioLinks: {
        dramatized: 'https://cdn.example/tamov_gen1_drama.mp3',
        standard: 'https://cdn.example/tamov_gen1_std.mp3',
      },
      timings: {
        dramatized: [0, 4.5, 9.2],
      },
    });
  });

  it('normalizes unsorted and gapped verse timestamps monotonically', () => {
    expect(
      normalizeBibleBrainTimings({
        data: [
          { verse_start: 3, timestamp: 10.5 },
          { verse_start: 1, timestamp: 0.5 },
        ],
      }),
    ).toEqual([0.5, 0.5, 10.5]);
    expect(normalizeBibleBrainTimings({ data: [] })).toEqual([]);
  });
});
