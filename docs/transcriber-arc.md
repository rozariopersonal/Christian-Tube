# Intel Arc transcription worker

The Docker transcriber uses Intel's XPU-enabled PyTorch image and the same
queue worker as the native launcher. On Windows, Docker Desktop must use its
WSL2 backend with an Intel Arc driver that exposes `/dev/dxg`. Compose passes
that device through and mounts `/usr/lib/wsl` so Level Zero can discover the
GPU.

Build and start the transcriber from the repository root:

```powershell
docker compose up -d --build transcriber
docker logs -f christianapp-transcriber
```

The first image build downloads and caches Parakeet and faster-whisper. The
worker uses the existing local Postgres database and `content-work` volume;
transcript Neon sync remains disabled. To confirm Arc is visible in the
container, run:

```powershell
docker exec christianapp-transcriber python -c "import torch; print(torch.xpu.is_available(), torch.xpu.get_device_name(0))"
```

This Docker configuration requires the WSL2 Arc device. If that device is not
available, XPU startup fails closed. `tools/transcriber/start_arc_worker.mjs`
remains available for running the same worker directly on Windows with a
separate local Python environment.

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

The native GPU benchmark used the same 60-second English WAV and timestamped
output:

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

The Docker runtime was also exercised against a real local queue item. It saw
one `Intel(R) Graphics [0x7d55]` XPU, loaded Parakeet in 36 seconds, and emitted
timestamped transcript chunks on XPU. Initial chunk inference took 21.87–33.36
seconds for approximately 118–123 seconds of audio; this is an operational
smoke check, not a controlled CPU-vs-Docker benchmark.
