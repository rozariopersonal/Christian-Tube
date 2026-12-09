# Intel Arc transcription worker

The normal Docker transcriber remains CPU-only. `tools/transcriber/start_arc_worker.mjs`
starts the same queue worker on Windows and directs Parakeet inference to Intel
XPU; local Postgres stays in Docker and Neon transcript sync stays disabled.

The Arc path requires an isolated Python 3.12 environment containing PyTorch
`2.15.0+xpu`, NeMo ASR `3.0.0`, and faster-whisper `1.2.1`. Put the Parakeet
checkpoint at `.cache/parakeet-tdt-0.6b-v3.nemo` and a flat faster-whisper tiny
model directory at `.cache/faster-whisper-tiny-flat`. These model/runtime files
are local ignored artifacts, not repository files. The launcher expects the
environment at `.cache/arc-venv` and a reachable local Postgres port at 5432.

Stop `christianapp-transcriber` before launching the native worker so only one
worker claims transcription rows:

```powershell
docker stop christianapp-transcriber
node tools/transcriber/start_arc_worker.mjs
```

Use `Ctrl+C` to stop it. To roll back, stop the native process and run
`docker start christianapp-transcriber`. The normal Docker image defaults to
`ASR_DEVICE=cpu`; XPU mode fails closed if PyTorch cannot see an Arc device.

The GPU benchmark used the same 60-second English WAV and timestamped output:

| Runtime | Torch CPU threads | Inference | Real-time factor |
| --- | ---: | ---: | ---: |
| CPU | 2 | 13.45 s | 0.224 |
| CPU | 4 | 9.81 s | 0.164 |
| Arc XPU, FP16, greedy TDT | 4 | 10.28 s | 0.171 |

XPU was about 24% faster than the two-thread CPU run, but about 5% slower than
four-thread CPU. The GPU path also reduced model allocation from roughly 2.55 GB
to 1.51 GB peak. It uses the GPU for Parakeet model execution; ffmpeg, Whisper
language detection, orchestration, and database work still use the CPU. The
Arc requires NeMo's single-item greedy decoder because its batched TDT joint
operation fails on the current XPU backend.
