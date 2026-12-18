import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeLineCoverage, partitionTests, runBatches } from './flutter-test-batches.mjs';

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
