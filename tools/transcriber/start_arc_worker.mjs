import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '../..');
const envFile = process.env.ENV_FILE || 'envs/neon.env';

dotenv.config({ path: path.join(repoRoot, 'envs/common.env') });
dotenv.config({ path: path.join(repoRoot, envFile) });

const localUrl = new URL(
  process.env.TRANSCRIBER_LOCAL_DATABASE_URL ||
    process.env.LOCAL_DATABASE_URL ||
    'postgresql://postgres:postgres@127.0.0.1:5432/christiantube'
);
if (localUrl.hostname === 'db') localUrl.hostname = '127.0.0.1';
process.env.TRANSCRIBER_LOCAL_DATABASE_URL = localUrl.toString();
process.env.TRANSCRIPT_NEON_SYNC_ENABLED = 'false';
process.env.ASR_DEVICE = 'xpu';
process.env.PYTHON_BIN ||= path.join(repoRoot, '.cache', 'arc-venv', 'Scripts', 'python.exe');
process.env.PARAKEET_MODEL ||= path.join(repoRoot, '.cache', 'parakeet-tdt-0.6b-v3.nemo');
process.env.WHISPER_LANGUAGE_MODEL ||= path.join(repoRoot, '.cache', 'faster-whisper-tiny-flat');
process.env.WORK_DIR ||= path.join(repoRoot, '.transcriber-work');

for (const [name, requiredPath] of [
  ['PYTHON_BIN', process.env.PYTHON_BIN],
  ['PARAKEET_MODEL', process.env.PARAKEET_MODEL],
  ['WHISPER_LANGUAGE_MODEL', process.env.WHISPER_LANGUAGE_MODEL],
]) {
  if (!fs.existsSync(requiredPath)) throw new Error(`${name} not found: ${requiredPath}`);
}
fs.mkdirSync(process.env.WORK_DIR, { recursive: true });

const runner = path.join(scriptDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const child = spawn(process.execPath, [runner, 'src/cli.ts'], {
  cwd: scriptDir,
  env: process.env,
  stdio: 'inherit',
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
child.on('error', (error) => {
  console.error(`[arc-worker] Failed to start transcriber: ${error.message}`);
  process.exitCode = 1;
});
child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
