import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyTranscript, localPipelineUrl, prismaDestinationUrl,
} from '../src/prisma_export.js';

test('local transcription cannot point at a remote database', () => {
  assert.equal(localPipelineUrl('postgresql://user:pw@db:5432/christiantube'), true);
  assert.equal(localPipelineUrl('postgresql://user:pw@localhost:5432/christiantube'), true);
  assert.equal(localPipelineUrl('postgresql://user:pw@pooled.db.prisma.io/postgres'), false);
  assert.equal(localPipelineUrl('postgresql://user:pw@db:5432/other'), false);
  assert.equal(localPipelineUrl('invalid'), false);
});

test('Prisma exports require the configured destination identity', () => {
  const url = 'postgresql://approved:pw@pooled.db.prisma.io:5432/postgres';
  assert.equal(prismaDestinationUrl(url, 'approved'), true);
  assert.equal(prismaDestinationUrl(url, 'other'), false);
  assert.equal(prismaDestinationUrl(url, ''), false);
  assert.equal(prismaDestinationUrl(url.replace('pooled.db.prisma.io', 'db'), 'approved'), false);
  assert.equal(prismaDestinationUrl('invalid', 'approved'), false);
});

test('existing production content is never replaced by a conflicting local transcript', () => {
  assert.equal(classifyTranscript('a'), 'missing_video');
  assert.equal(classifyTranscript('a', { hash: null }), 'ready');
  assert.equal(classifyTranscript('a', { hash: 'a' }), 'synced');
  assert.equal(classifyTranscript('a', { hash: 'b' }), 'conflict');
});
