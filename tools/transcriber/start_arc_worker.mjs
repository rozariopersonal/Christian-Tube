import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '../..');
const envRoot = [repoRoot, path.resolve(repoRoot, '../..')].find((candidate) =>
  fs.existsSync(path.join(candidate, 'envs', 'common.env'))
);
if (!envRoot) throw new Error('Could not find envs/common.env in this checkout or its main repository');
const envFile = process.env.ENV_FILE || 'envs/neon.env';

dotenv.config({ path: path.join(envRoot, 'envs/common.env') });
dotenv.config({ path: path.join(envRoot, envFile) });

const localUrl = new URL(
  process.env.TRANSCRIBER_LOCAL_DATABASE_URL ||
    process.env.LOCAL_DATABASE_URL ||
    'postgresql://postgres:postgres@127.0.0.1:5432/christiantube'
);
if (localUrl.hostname === 'db') localUrl.hostname = '127.0.0.1';
process.env.TRANSCRIBER_LOCAL_DATABASE_URL = localUrl.toString();
process.env.TRANSCRIPT_NEON_SYNC_ENABLED = 'false';
process.env.ASR_DEVICE = 'xpu';
const localPython = path.join(repoRoot, '.cache', 'arc-venv', 'Scripts', 'python.exe');
const localParakeet = path.join(repoRoot, '.cache', 'parakeet-tdt-0.6b-v3.nemo');
const localWhisper = path.join(repoRoot, '.cache', 'faster-whisper-tiny-flat');
if (!fs.existsSync(process.env.PYTHON_BIN || '')) process.env.PYTHON_BIN = localPython;
if (!fs.existsSync(process.env.PARAKEET_MODEL || '')) process.env.PARAKEET_MODEL = localParakeet;
if (!fs.existsSync(process.env.WHISPER_LANGUAGE_MODEL || '')) {
  process.env.WHISPER_LANGUAGE_MODEL = localWhisper;
}
if (
  !process.env.WORK_DIR ||
  (process.platform === 'win32' &&
    (process.env.WORK_DIR.startsWith('/') || !path.win32.isAbsolute(process.env.WORK_DIR)))
) {
  process.env.WORK_DIR = path.join(repoRoot, '.transcriber-work');
}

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
