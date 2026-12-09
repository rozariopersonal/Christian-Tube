#!/usr/bin/env python3
"""Lightweight Parakeet-TDT ASR inference runner.

Loads NVIDIA Parakeet-TDT once, transcribes audio chunks with native timestamps=True,
and outputs word timestamps JSON.

Usage:
  1. Pipe mode (Recommended - keeps model warm):
     python asr_runner.py --pipe
     Input:  {"audio": "/path/to/chunk.wav", "offset": 12.5}
     Output: {"success": true, "words": [{"word": "Hello", "start": 12.5, "end": 12.9}, ...]}

  2. Direct CLI mode:
     python asr_runner.py /path/to/chunk.wav --offset 12.5
"""

import argparse
import json
import logging
import os
import subprocess
import sys
import time

# Suppress NeMo / PyTorch / Lhotse chatter
os.environ["TF_CPP_MIN_LOG_LEVEL"] = "3"
logging.basicConfig(level=logging.ERROR)
for quiet in (
    "nemo_logger",
    "nemo",
    "pytorch_lightning",
    "lightning",
    "fabric",
    "absl",
    "onnx",
    "onnxruntime",
    "lhotse",
):
    logging.getLogger(quiet).setLevel(logging.CRITICAL)

try:
    from nemo.utils import logging as nemo_logging
    nemo_logging.set_verbosity(nemo_logging.ERROR)
except Exception:
    pass

try:
    import warnings
    warnings.filterwarnings("ignore")
except Exception:
    pass

try:
    from loguru import logger as _luru
    _luru.disable("nemo_logger")
except Exception:
    pass

PARAKEET_MODEL = os.environ.get("PARAKEET_MODEL", "nvidia/parakeet-tdt-0.6b-v3")
ASR_DEVICE = os.environ.get("ASR_DEVICE", "cpu")


def load_model():
    from nemo.collections.asr.models import ASRModel
    from asr_device import configure_model_for_device

    t0 = time.time()
    sys.stderr.write(
        f"[asr_runner] Loading Parakeet model '{PARAKEET_MODEL}' on {ASR_DEVICE}...\n"
    )
    sys.stderr.flush()
    if os.path.isfile(PARAKEET_MODEL):
        model = ASRModel.restore_from(PARAKEET_MODEL, map_location="cpu")
    else:
        model = ASRModel.from_pretrained(PARAKEET_MODEL, map_location="cpu")
    model = configure_model_for_device(model, ASR_DEVICE)
    sys.stderr.write(
        f"[asr_runner] Model loaded on {ASR_DEVICE} in {time.time() - t0:.1f}s\n"
    )
    sys.stderr.flush()
    return model


def transcribe_file(model, wav_path: str, offset: float = 0.0) -> list[dict]:
    if not os.path.exists(wav_path):
        raise FileNotFoundError(f"Audio file not found: {wav_path}")

    # Transcribe with native word timestamps
    started = time.perf_counter()
    hypotheses = model.transcribe([wav_path], timestamps=True, verbose=False)
    if ASR_DEVICE.strip().lower() == "xpu":
        import torch
        torch.xpu.synchronize()
    sys.stderr.write(
        f"[asr_runner] Transcription finished in {time.perf_counter() - started:.2f}s "
        f"on {ASR_DEVICE}\n"
    )
    sys.stderr.flush()
    if not hypotheses:
        return []

    hyp = hypotheses[0]
    raw_words = []

    # Check for word-level timestamps on hypothesis
    if hasattr(hyp, "timestamp") and isinstance(hyp.timestamp, dict) and "word" in hyp.timestamp:
        raw_words = hyp.timestamp["word"]
    elif hasattr(hyp, "words"):
        raw_words = hyp.words

    words = []
    for item in raw_words:
        w_text = item.get("word") or item.get("text") or ""
        w_text = str(w_text).strip()
        if not w_text:
            continue

        w_start = round(float(item.get("start", 0.0)) + offset, 2)
        w_end = round(float(item.get("end", 0.0)) + offset, 2)
        words.append({
            "word": w_text,
            "start": w_start,
            "end": w_end,
        })

    return words


def load_language_model():
    from faster_whisper import WhisperModel

    model_dir = os.environ.get("WHISPER_MODEL_DIR", "/hf/faster-whisper-tiny")
    return WhisperModel(
        os.environ.get("WHISPER_LANGUAGE_MODEL", "tiny"),
        device="cpu",
        compute_type="int8",
        cpu_threads=max(1, int(os.environ.get("WHISPER_CPU_THREADS", "2"))),
        download_root=model_dir,
    )


def detect_audio_languages(model, audio_path: str, duration: float) -> list[dict]:
    """Detect language in six short windows across the file, without full ASR."""
    import numpy as np

    if duration < 12:
        raise ValueError("Audio is too short for language verification")

    samples = []
    for fraction in (0.05, 0.23, 0.41, 0.59, 0.77, 0.95):
        offset = max(0.0, min(duration - 12.0, duration * fraction - 6.0))
        command = [
            "ffmpeg", "-v", "error", "-ss", f"{offset:.3f}", "-i", audio_path,
            "-t", "12", "-f", "f32le", "-ac", "1", "-ar", "16000", "pipe:1",
        ]
        result = subprocess.run(command, check=True, capture_output=True)
        audio = np.frombuffer(result.stdout, dtype=np.float32)
        if audio.size < 16000:
            continue
        _, info = model.transcribe(
            audio,
            language=None,
            beam_size=1,
            vad_filter=True,
            without_timestamps=True,
            condition_on_previous_text=False,
        )
        samples.append({
            "language": str(info.language or "").lower(),
            "probability": round(float(info.language_probability or 0.0), 4),
            "offsetSeconds": round(offset, 2),
        })
    return samples


def run_pipe(model, language_model):
    """Processes requests over stdin/stdout."""
    sys.stdout.write("READY\n")
    sys.stdout.flush()

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        if line == "PING":
            sys.stdout.write("PONG\n")
            sys.stdout.flush()
            continue
        if line == "QUIT":
            break

        try:
            req = json.loads(line)
            audio_path = req["audio"]
            if req.get("op") == "detect_language":
                samples = detect_audio_languages(language_model, audio_path, float(req["duration"]))
                response = {"success": True, "languageSamples": samples}
            else:
                offset = float(req.get("offset", 0.0))
                words = transcribe_file(model, audio_path, offset)
                response = {"success": True, "words": words}
        except Exception as e:
            response = {"success": False, "error": str(e), "words": []}

        sys.stdout.write("RES:" + json.dumps(response) + "\n")
        sys.stdout.flush()


def main():
    parser = argparse.ArgumentParser(description="Parakeet ASR Runner")
    parser.add_argument("audio", nargs="?", help="Path to WAV audio file")
    parser.add_argument("--offset", type=float, default=0.0, help="Time offset in seconds")
    parser.add_argument("--pipe", action="store_true", help="Run in continuous pipe mode")
    args = parser.parse_args()

    model = load_model()
    language_model = load_language_model() if args.pipe else None

    if args.pipe:
        run_pipe(model, language_model)
    elif args.audio:
        words = transcribe_file(model, args.audio, args.offset)
        print(json.dumps(words, indent=2))
    else:
        parser.print_help()


if __name__ == "__main__":
    main()
