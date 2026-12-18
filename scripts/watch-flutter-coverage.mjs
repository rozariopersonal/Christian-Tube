import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

// Flutter can hang after the native test shell crashes during finalization.
// Stop the process group only after the characteristic diagnostic is present.
const [log, ...args] = process.argv.slice(2);
if (!log || !args.length) throw new Error('Expected log path and Flutter arguments');
const child = spawn('flutter', args, { detached: true, stdio: 'inherit' });
let stopped = false;
let stopTimer;
let killTimer;
function killGroup(signal) {
  if (child.pid) {
    try { process.kill(-child.pid, signal); } catch {}
  }
}
process.on('SIGTERM', () => {
  killGroup('SIGKILL');
  process.exit(1);
});
const monitor = setInterval(() => {
  let output;
  try { output = readFileSync(log, 'utf8'); } catch { return; }
  if (stopped || !output.includes('Shell subprocess crashed with segmentation fault.') ||
      !output.includes('FlutterTesterTestDevice.finished') ||
      !output.includes('unhandled error during finalization of test:')) return;
  stopped = true;
  writeFileSync(`${log}.confirmed`, `FLUTTER_NATIVE_FINALIZATION_CRASH_CONFIRMED\n${output}`);
  // Give the JSON reporter time to flush its error and completed test events.
  stopTimer = setTimeout(() => {
    killGroup('SIGTERM');
    killTimer = setTimeout(() => {
      killGroup('SIGKILL');
    }, 2000);
    killTimer.unref();
  }, 2000);
}, 500);
child.on('error', (error) => {
  console.error(error);
  clearInterval(monitor);
  process.exitCode = 1;
});
child.on('close', (code) => {
  if (stopped) killGroup('SIGKILL');
  clearInterval(monitor);
  clearTimeout(stopTimer);
  clearTimeout(killTimer);
  process.exitCode = stopped ? 125 : (code ?? 1);
});
