import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { SHARDS, BATCHES_PER_SHARD, discoverTests, isCoverageVmCrash, isConfirmedWatchdogCrash, recoverCoverageBatch, groupBatches, mergeLineCoverage, mergeShardReports, partitionTests, runBatches } from './flutter-test-batches.mjs';

test('native watchdog recovery requires complete successful test events', () => {
  const log = 'FLUTTER_NATIVE_FINALIZATION_CRASH_CONFIRMED\nShell subprocess crashed with segmentation fault.\nFlutterTesterTestDevice.finished\nunhandled error during finalization of test:';
  const events = [
    { type: 'start' }, { type: 'testStart', test: { id: 1 } },
    { type: 'testDone', testID: 1, result: 'success' },
  ];
  const json = (items) => items.map((item) => JSON.stringify(item)).join('\n');
  assert.equal(isConfirmedWatchdogCrash(log, json(events)), true);
  assert.equal(isConfirmedWatchdogCrash(log.replace('CONFIRMED', ''), json(events)), false);
  assert.equal(isConfirmedWatchdogCrash(log, json(events.slice(0, 2))), false);
  assert.equal(isConfirmedWatchdogCrash(log, json([...events, { type: 'error', error: 'assertion' }])), false);
  assert.equal(isConfirmedWatchdogCrash(log, json([events[0], events[1], { ...events[2], result: 'failure' }])), false);
  assert.equal(isConfirmedWatchdogCrash(log, '{'), false);
});

test('splits only native crashes and merges every successful leaf coverage', () => {
  const calls = [];
  const native = () => Object.assign(new Error('native'), { retryableCoverageCrash: true });
  const coverage = recoverCoverageBatch(['a', 'b', 'c'], (files) => {
    calls.push(files.join(','));
    if (files.length > 1) throw native();
    return `SF:lib/${files[0]}.dart\nDA:1,1\nend_of_record\n`;
  });
  assert.deepEqual(calls, ['a,b,c', 'a,b', 'a', 'b', 'c']);
  assert.equal((coverage.match(/^SF:/gm) ?? []).length, 3);
  assert.throws(() => recoverCoverageBatch(['a'], () => { throw native(); }), /native/);
  assert.throws(() => recoverCoverageBatch(['a', 'b'], () => { throw new Error('assertion'); }), /assertion/);
  assert.throws(() => recoverCoverageBatch(['a'], () => ''), /incomplete line coverage/);
  let tries = 0;
  assert.match(recoverCoverageBatch(['a'], () => {
    if (++tries === 1) throw native();
    return 'SF:lib/a.dart\nDA:1,1\nend_of_record\n';
  }), /SF:lib\/a.dart/);
  assert.equal(tries, 2);
});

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
  const disposedLog = log.replace('(112) Service has disappeared', '(-32000) Service connection disposed');
  const disposedEvents = [...events, {
    type: 'error', testID: 2, error: 'getSourceReport: (-32000) Service connection disposed',
  }];
  assert.ok(isCoverageVmCrash(disposedLog, json(disposedEvents)));
  assert.equal(isCoverageVmCrash(disposedLog, json([...disposedEvents, {
    type: 'error', testID: 3, error: 'Expected true; Actual false',
  }])), false);
  assert.equal(isCoverageVmCrash('getSourceReport: (-32000) Service connection disposed', json(disposedEvents)), false);
  const finalization = [
    'unhandled error during finalization of test:',
    'Shell subprocess crashed with segmentation fault.',
    'FlutterTesterTestDevice.finished',
  ].join('\n');
  assert.ok(isCoverageVmCrash(finalization, json(events)));
  assert.equal(isCoverageVmCrash(finalization, json([...events, {
    type: 'error', testID: 3, error: 'Expected true; Actual false',
  }])), false);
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

test('parallel shards contain disjoint, reproducible batches and every test exactly once', () => {
  const files = Array.from({ length: 40 }, (_, i) => `test/${i}_test.dart`);
  const groups = groupBatches(files, SHARDS, BATCHES_PER_SHARD);
  assert.equal(groups.length, 5);
  assert.ok(groups.every((group) => group.length === BATCHES_PER_SHARD));
  assert.deepEqual(groups.flat(2).sort(), [...files].sort());
  assert.deepEqual(groups, groupBatches([...files].reverse(), SHARDS, BATCHES_PER_SHARD));
  assert.throws(() => groupBatches(files, 4, 0), /Invalid Flutter shard layout/);
});

test('the five CI shards cover the complete Flutter inventory and require every LCOV report', () => {
  const root = fileURLToPath(new URL('../apps/mobile/', import.meta.url));
  const files = discoverTests(root);
  const groups = groupBatches(files, SHARDS, BATCHES_PER_SHARD);
  const workflow = readFileSync(new URL('../.github/workflows/pr_validation.yml', import.meta.url), 'utf8');
  const matrix = workflow.match(/shard: \[([\d, ]+)\]/)?.[1].split(',').map(Number);
  assert.deepEqual(matrix, Array.from({ length: SHARDS }, (_, i) => i));
  assert.deepEqual(groups.flat(2).sort(), [...files].sort());
  assert.equal(new Set(groups.flat(2)).size, files.length);

  const read = (shard, batch) => ({
    files: groups[shard][batch - 1],
    report: `SF:lib/shard-${shard}-batch-${batch}.dart\nDA:1,1\nend_of_record\n`,
  });
  const merged = mergeShardReports(groups, read);
  assert.equal((merged.match(/^SF:/gm) ?? []).length,
    groups.reduce((count, batches) => count + batches.length, 0));
  assert.throws(() => mergeShardReports(groups, (shard, batch) =>
    shard === SHARDS - 1 ? { ...read(shard, batch), report: '' } : read(shard, batch)),
  /incomplete line coverage/);
});

test('fan-in rejects missing or wrong inventory and retains complete coverage', () => {
  const groups = [[['test/a_test.dart']], [['test/b_test.dart']]];
  const success = (i) => ({ files: groups[i][0], report: i === 0 ? one : two });
  assert.equal(mergeShardReports(groups, success), mergeLineCoverage([one, two]));
  assert.throws(() => mergeShardReports(groups, (i) => i ? { files: [], report: two } : success(i)),
    /incorrect test inventory/);
  assert.throws(() => mergeShardReports(groups, (i) => {
    if (i) throw new Error('missing artifact');
    return success(i);
  }), /missing artifact/);
  assert.throws(() => mergeShardReports(groups, (i) => ({ ...success(i), report: i ? '' : one })),
    /incomplete line coverage/);
});


test('isolates the native-teardown suite without changing other batches or making its coverage optional', () => {
  const audio = path.join('test', 'audio_track_url_resolution_test.dart');
  const files = [audio, ...Array.from({ length: 24 }, (_, i) => `test/${i}_test.dart`)];
  const original = partitionTests(files, SHARDS * BATCHES_PER_SHARD);
  const index = original.findIndex((batch) => batch.includes(audio));
  const groups = groupBatches(files, SHARDS, BATCHES_PER_SHARD);
  const shard = Math.floor(index / BATCHES_PER_SHARD);
  assert.deepEqual(groups[shard].at(-1), [audio]);
  assert.deepEqual(groups.flat().filter((batch) => !batch.includes(audio)),
    original.map((batch) => batch.filter((file) => file !== audio)));
  assert.deepEqual(groups.flat(2).sort(), [...files].sort());
  const reportFor = (shard, batch) => ({
    files: groups[shard][batch - 1],
    report: groups[shard][batch - 1].includes(audio) ? two : one,
  });
  assert.match(mergeShardReports(groups, reportFor), /SF:lib\/b\.dart/);
  assert.throws(() => mergeShardReports(groups, (shard, batch) => {
    const r = reportFor(shard, batch);
    return r.files.includes(audio) ? { ...r, report: '' } : r;
  }), /Missing or incomplete line coverage/);
});

test('keeps native-crash suites independently covered', () => {
  const isolated = [
    path.join('test', 'bible_passage_navigator_test.dart'),
    path.join('test', 'bible_version_pill_test.dart'),
    path.join('test', 'audio_track_list_tile_test.dart'),
  ];
  const files = [...isolated, ...Array.from({ length: 40 }, (_, i) => `test/${i}_test.dart`)];
  const groups = groupBatches(files, SHARDS, BATCHES_PER_SHARD);
  for (const file of isolated) {
    assert.deepEqual(groups.flat().filter((batch) => batch.includes(file)), [[file]]);
  }
  assert.deepEqual(groups.flat(2).sort(), [...files].sort());
});
