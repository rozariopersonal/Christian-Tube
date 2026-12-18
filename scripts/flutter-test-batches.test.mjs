import assert from 'node:assert/strict';
import test from 'node:test';
import { isCoverageVmCrash, isolateTestBatches, mergeLineCoverage, partitionTests, runBatches } from './flutter-test-batches.mjs';

test('runs every discovered file exactly once with stable, non-empty partitions', () => {
  const files = ['test/z_test.dart', 'test/sub/d_test.dart', 'test/a_test.dart', 'test/c_test.dart'];
  const result = partitionTests(files, 3);
  assert.deepEqual(result, partitionTests([...files].reverse(), 3));
  assert.deepEqual(result.flat().sort(), [...files].sort());
  assert.ok(result.every((batch) => batch.length > 0));
  assert.throws(() => partitionTests([...files, files[0]], 3), /unique/);
  assert.throws(() => partitionTests(files, 5), /fill every batch/);
});

const one = 'SF:lib/a.dart\nDA:1,0\nDA:2,2\nend_of_record\n';
const two = 'SF:lib/a.dart\nDA:1,3\nDA:2,4\nDA:3,0\nend_of_record\nSF:lib/b.dart\nDA:4,1\nend_of_record\n';

test('sums hits, retains uncovered lines, and merges sources deterministically', () => {
  const combined = mergeLineCoverage([one, two]);
  assert.equal(combined, mergeLineCoverage([two, one]));
  assert.equal(combined, 'SF:lib/a.dart\nDA:1,3\nDA:2,6\nDA:3,0\nLF:3\nLH:2\nend_of_record\nSF:lib/b.dart\nDA:4,1\nLF:1\nLH:1\nend_of_record\n');
  assert.throws(() => mergeLineCoverage([one, '']), /batch 2/);
  assert.throws(() => mergeLineCoverage([one, 'SF:lib/a.dart\nDA:1,1']), /batch 2/);
});

test('attempts all batches but refuses partial results after a failed or missing batch', () => {
  const seen = [];
  assert.throws(() => runBatches([['a'], ['b'], ['c']], {
    run(files, i) {
      seen.push(...files);
      if (i === 1) throw new Error('native runner failure');
    },
    read(i) {
      if (i === 2) throw new Error('report missing');
      return one;
    },
  }), /Batch 1: native runner failure\nBatch 2: report missing/);
  assert.deepEqual(seen, ['a', 'b', 'c']);
});

test('requires a native coverage crash and rejects mixed and unclassified failures', () => {
  const log = [
    'getSourceReport: (112) Service has disappeared',
    'Shell subprocess crashed with segmentation fault.',
    'FlutterTesterTestDevice.finished',
    'CoverageCollector.collectCoverage',
  ].join('\n');
  const events = [
    { type: 'start' },
    { type: 'testDone', testID: 1, result: 'success' },
    { type: 'error', testID: 2, error: 'Shell subprocess crashed with segmentation fault.' },
    { type: 'testDone', testID: 2, result: 'error' },
  ];
  const json = (xs) => xs.map((x) => JSON.stringify(x)).join('\n');
  assert.ok(isCoverageVmCrash(log, json(events)));
  assert.equal(isCoverageVmCrash('timed out', json(events)), false);
  assert.equal(isCoverageVmCrash(log, ''), false);
  assert.equal(isCoverageVmCrash(log, json(events) + '\n{'), false);
  assert.equal(isCoverageVmCrash(log, json([...events, {
    type: 'error', testID: 3, error: 'Expected true; Actual false',
  }])), false);
  assert.equal(isCoverageVmCrash(log, json([...events, {
    type: 'testDone', testID: 3, result: 'failure',
  }])), false);
});

test('accepts only retry coverage, and never retries a second time', () => {
  const crash = Object.assign(new Error('native crash'), { retryableCoverageCrash: true });
  const attempts = [];
  let coverage;
  const merged = runBatches([['a']], {
    run(_files, _index, attempt) {
      attempts.push(attempt);
      coverage = attempt === 1 ? one : two;
      if (attempt === 1) throw crash;
    },
    read() { return coverage; },
  });
  assert.deepEqual(attempts, [1, 2]);
  assert.equal(merged, mergeLineCoverage([two]));
  attempts.length = 0;
  assert.throws(() => runBatches([['a']], {
    run(_files, _index, attempt) { attempts.push(attempt); throw crash; },
    read() { throw new Error('partial report should not be read'); },
  }), /native crash/);
  assert.deepEqual(attempts, [1, 2]);
});

test('isolates the native-crash suspect while running all tests exactly once', () => {
  const suspect = 'test/audio_track_list_tile_test.dart';
  const normal = ['test/a_test.dart', 'test/b_test.dart', 'test/c_test.dart'];
  const files = [...normal, suspect];
  const batches = isolateTestBatches(files, 3, [suspect, suspect]);
  assert.equal(batches.length, 3);
  assert.deepEqual(batches.at(-1), [suspect]);
  assert.deepEqual(batches.flat().sort(), [...files].sort());
  assert.deepEqual(isolateTestBatches(normal, 3, [suspect]), partitionTests(normal, 3));
  assert.throws(() => isolateTestBatches([...files, suspect], 3, [suspect]), /Duplicate paths/);
});
