import { spawnSync } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SHARDS = 5;
export const BATCHES_PER_SHARD = 3;
// Flutter's native runner can hang/crash during finalization after all five
// assertions in this suite pass when it is part of a multi-file coverage batch.
// Keep it required with independent LCOV; do not reshuffle any other suites.
const AUDIO_URL_TEST = path.join('test', 'audio_track_url_resolution_test.dart');
const BIBLE_NAVIGATOR_TEST = path.join('test', 'bible_passage_navigator_test.dart');
const BIBLE_VERSION_PILL_TEST = path.join('test', 'bible_version_pill_test.dart');
// This suite completed its assertions but twice crashed flutter_tester during
// finalization in the shared Linux coverage batch. Keep its LCOV required.
const BIBLE_CROSS_CHAPTER_TEST = path.join('test', 'bible_cross_chapter_selection_test.dart');
const project = fileURLToPath(new URL('../apps/mobile/', import.meta.url));

export function discoverTests(root, directory = 'test') {
  return readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    const candidate = path.join(directory, entry.name);
    if (entry.isDirectory()) return discoverTests(root, candidate);
    return entry.isFile() && entry.name.endsWith('_test.dart') ? [candidate] : [];
  });
}

export function partitionTests(files, count) {
  if (!Number.isInteger(count) || count < 1 || files.length < count ||
      new Set(files).size !== files.length) {
    throw new Error('Test inventory must contain unique paths and fill every batch');
  }
  const batches = Array.from({ length: count }, () => []);
  [...files].sort().forEach((file, i) => batches[i % count].push(file));
  return batches;
}

export function groupBatches(files, shardCount, batchesPerShard) {
  if (!Number.isInteger(shardCount) || shardCount < 1 ||
      !Number.isInteger(batchesPerShard) || batchesPerShard < 1) {
    throw new Error('Invalid Flutter shard layout');
  }
  const batches = partitionTests(files, shardCount * batchesPerShard);
  const groups = Array.from({ length: shardCount }, (_, i) =>
    batches.slice(i * batchesPerShard, (i + 1) * batchesPerShard));
  for (const group of groups) {
    for (const isolated of [AUDIO_URL_TEST, BIBLE_NAVIGATOR_TEST, BIBLE_VERSION_PILL_TEST, BIBLE_CROSS_CHAPTER_TEST]) {
      const batch = group.find((files) => files.includes(isolated));
      if (batch && batch.length > 1) {
        batch.splice(batch.indexOf(isolated), 1);
        group.push([isolated]);
      }
    }
  }
  return groups;
}

export function mergeShardReports(groups, read) {
  const reports = [];
  for (const [shard, batches] of groups.entries()) {
    for (const [batch, expected] of batches.entries()) {
      const { files, report } = read(shard, batch + 1);
      if (!Array.isArray(files) || JSON.stringify(files) !== JSON.stringify(expected)) {
        throw new Error(`Flutter shard ${shard}, batch ${batch + 1}: incorrect test inventory`);
      }
      reports.push(report);
    }
  }
  return mergeLineCoverage(reports);
}

// Merge only LCOV line data (SF/DA), the data used by the diff coverage gate.
// Retain explicit zero hits and sum hits across all invocations for each line.
export function mergeLineCoverage(reports) {
  if (!reports.length) throw new Error('No batch coverage reports');
  const coverage = new Map();
  for (const [i, report] of reports.entries()) {
    let source;
    let count = 0;
    for (const line of report.trim().split(/\r?\n/)) {
      if (line.startsWith('SF:')) {
        if (source !== undefined) throw new Error(`Unfinished coverage record in batch ${i + 1}`);
        source = line.slice(3);
        if (!source) throw new Error(`Missing source in batch ${i + 1}`);
        if (!coverage.has(source)) coverage.set(source, new Map());
      } else if (line.startsWith('DA:')) {
        const match = /^DA:([1-9]\d*),(\d+)(?:,[^,]+)?$/.exec(line);
        if (source === undefined || !match) {
          throw new Error(`Invalid line coverage in batch ${i + 1}: ${line}`);
        }
        const [, lineNum, hits] = match;
        const sourceLines = coverage.get(source);
        sourceLines.set(Number(lineNum), (sourceLines.get(Number(lineNum)) ?? 0) + Number(hits));
        count++;
      } else if (line === 'end_of_record') {
        source = undefined;
      }
    }
    if (source !== undefined || count === 0) {
      throw new Error(`Missing or incomplete line coverage in batch ${i + 1}`);
    }
  }

  return [...coverage.keys()].sort().map((source) => {
    const lines = [...coverage.get(source)].sort(([a], [b]) => a - b);
    return [
      `SF:${source}`,
      ...lines.map(([line, hits]) => `DA:${line},${hits}`),
      `LF:${lines.length}`,
      `LH:${lines.filter(([, hits]) => hits > 0).length}`,
      'end_of_record',
    ].join('\n');
  }).join('\n') + '\n';
}

// Only retry an explicitly reported native coverage-VM crash. The JSON
// reporter is independent of the human log: a real assertion, load error,
// or malformed/missing reporter output makes the batch fail, not retry.
export function isCoverageVmCrash(log, jsonReport) {
  const coverageFailure = /getSourceReport: \(112\) Service has disappeared/.test(log) &&
    log.includes('CoverageCollector.collectCoverage');
  const finalizationFailure = log.includes('unhandled error during finalization of test:');
  if ((!coverageFailure && !finalizationFailure) ||
      !log.includes('Shell subprocess crashed with segmentation fault.') ||
      !log.includes('FlutterTesterTestDevice.finished') ||
      /❌[^\n]*\(failed\)/.test(log)) return false;

  let events;
  try {
    events = jsonReport.trim().split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
  } catch {
    return false;
  }
  if (!events.some(({ type }) => type === 'start') ||
      !events.some(({ type, result }) => type === 'testDone' && result === 'success')) return false;

  const errors = events.filter(({ type }) => type === 'error');
  const nativeCrash = (message) =>
    /(?:^|TestDeviceException\()Shell subprocess crashed with segmentation fault\.(?:$|\))/.test(message) ||
    /^getSourceReport: \(112\) Service has disappeared$/.test(message);
  if (!errors.length || errors.some(({ error, testID }) =>
    !Number.isInteger(testID) || typeof error !== 'string' || !nativeCrash(error.trim()))) return false;

  const nativeIds = new Set(errors.map(({ testID }) => testID));
  return !events.some(({ type, result, testID }) =>
    type === 'testDone' && result !== 'success' && !nativeIds.has(testID));
}

export function runBatches(batches, { run, read }) {
  const reports = [];
  const failures = [];
  for (const [i, batch] of batches.entries()) {
    try {
      try {
        run(batch, i + 1, 1);
      } catch (error) {
        if (error.retryableCoverageCrash !== true) throw error;
        console.warn(`Batch ${i + 1}: verified native coverage VM crash; retrying once`);
        run(batch, i + 1, 2);
      }
      reports.push(read(i + 1));
    } catch (error) {
      failures.push(`Batch ${i + 1}: ${error.message}`);
    }
  }
  if (failures.length || reports.length !== batches.length) {
    throw new Error(failures.join('\n') || 'Incomplete Flutter coverage batches');
  }
  return mergeLineCoverage(reports);
}

function runShard(groups, shard, coverageDir) {
  const batches = groups[shard];
  if (!batches) throw new Error(`Invalid Flutter shard: ${shard}`);
  const batchDir = path.join(coverageDir, 'pr-shard');
  mkdirSync(coverageDir, { recursive: true });
  rmSync(batchDir, { force: true, recursive: true });
  mkdirSync(batchDir);
  const report = (i) => path.join(batchDir, `batch-${i}.info`);
  runBatches(batches, {
    run(files, index, attempt) {
      console.log(`Flutter test batch ${index}/${batches.length} (shard ${shard}): ${files.length === 1 ? files[0] : `${files.length} files`} (attempt ${attempt})`);
      const output = path.join(batchDir, `batch-${index}-attempt-${attempt}.log`);
      const events = path.join(batchDir, `batch-${index}-attempt-${attempt}.json`);
      // A failed attempt's partial LCOV must never satisfy the retry.
      rmSync(report(index), { force: true });
      const fd = openSync(output, 'w');
      let result;
      try {
        result = spawnSync(process.execPath, [
          fileURLToPath(new URL('./watch-flutter-coverage.mjs', import.meta.url)),
          output, 'test', '--no-pub',
          '--coverage', '--ignore-timeouts', '--concurrency=1', '--reporter=github',
          `--file-reporter=json:${events}`, `--coverage-path=${report(index)}`, ...files,
        ], { cwd: project, stdio: ['ignore', fd, fd] });
      } finally {
        closeSync(fd);
      }
      const log = readFileSync(output, 'utf8');
      process.stdout.write(log);
      if (result.error) throw result.error;
      if (result.status !== 0) {
        const error = new Error(`Flutter failed (exit ${result.status ?? result.signal})`);
        // Never retry without positive machine-readable evidence; absence,
        // truncation, or unrelated failures all leave the original failure.
        try {
          error.retryableCoverageCrash = isCoverageVmCrash(log, readFileSync(events, 'utf8'));
        } catch {}
        throw error;
      }
    },
    read(index) { return readFileSync(report(index), 'utf8'); },
  });
  for (const [i, files] of batches.entries()) {
    writeFileSync(path.join(batchDir, `batch-${i + 1}.json`), JSON.stringify(files));
  }
}

function main(args) {
  const groups = groupBatches(discoverTests(project), SHARDS, BATCHES_PER_SHARD);
  const coverageDir = path.join(project, 'coverage');
  if (args.length === 2 && args[0] === 'shard' && /^\d+$/.test(args[1])) {
    runShard(groups, Number(args[1]), coverageDir);
    return;
  }
  if (args.length !== 1 || args[0] !== 'aggregate') {
    throw new Error('Usage: flutter-test-batches.mjs shard INDEX | aggregate');
  }
  const finalReport = path.join(coverageDir, 'lcov.info');
  rmSync(finalReport, { force: true });
  const artifactRoot = path.join(coverageDir, 'pr-artifacts');
  const expected = groups.map((_, i) => `flutter-coverage-shard-${i}`).sort();
  const received = readdirSync(artifactRoot).sort();
  if (JSON.stringify(received) !== JSON.stringify(expected)) {
    throw new Error('Flutter shard artifacts are incomplete or unexpected');
  }
  const merged = mergeShardReports(groups, (shard, index) => {
    const source = path.join(artifactRoot, `flutter-coverage-shard-${shard}`, `batch-${index}`);
    return { files: JSON.parse(readFileSync(`${source}.json`, 'utf8')), report: readFileSync(`${source}.info`, 'utf8') };
  });
  writeFileSync(finalReport, merged);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
