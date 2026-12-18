import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BATCHES = 6;
const BATCH_TIMEOUT = '4m';
const project = fileURLToPath(new URL('../apps/mobile/', import.meta.url));

function discoverTests(root, directory = 'test') {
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

export function runBatches(batches, { run, read }) {
  const reports = [];
  const failures = [];
  for (const [i, batch] of batches.entries()) {
    try {
      run(batch, i + 1);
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

function main() {
  const batches = partitionTests(discoverTests(project), BATCHES);
  const coverageDir = path.join(project, 'coverage');
  const finalReport = path.join(coverageDir, 'lcov.info');
  const batchDir = path.join(coverageDir, 'pr-batches');
  mkdirSync(coverageDir, { recursive: true });
  rmSync(finalReport, { force: true });
  rmSync(batchDir, { force: true, recursive: true });
  mkdirSync(batchDir);
  const report = (i) => path.join(batchDir, `batch-${i}.info`);
  const merged = runBatches(batches, {
    run(files, index) {
      console.log(`Flutter test batch ${index}/${BATCHES}: ${files.length} files`);
      const result = spawnSync('timeout', [
        '--kill-after=10s', BATCH_TIMEOUT, 'flutter', 'test', '--no-pub',
        '--coverage', '--concurrency=1', `--coverage-path=${report(index)}`, ...files,
      ], { cwd: project, stdio: 'inherit' });
      if (result.error) throw result.error;
      if (result.status === 124 || result.status === 137) {
        throw new Error(`Flutter did not finish within ${BATCH_TIMEOUT} (exit ${result.status})`);
      }
      if (result.status !== 0) {
        throw new Error(`Flutter failed (exit ${result.status ?? result.signal})`);
      }
    },
    read(index) { return readFileSync(report(index), 'utf8'); },
  });
  writeFileSync(finalReport, merged);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
