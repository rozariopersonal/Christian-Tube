FROM intel/pytorch:xpu-2.15.0-ubuntu24.04

ENV DEBIAN_FRONTEND=noninteractive
ENV HF_HOME=/hf
ENV WHISPER_MODEL_DIR=/hf/faster-whisper-tiny
ENV LD_LIBRARY_PATH=/usr/lib/wsl/lib

# Install system dependencies, ffmpeg, and Node.js
RUN apt-get update && apt-get install -y --no-install-recommends \
      curl \
      ffmpeg \
      libsndfile1 \
      ca-certificates \
    && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# The Intel image supplies the XPU-enabled PyTorch, torchaudio, and Level Zero
# runtime. Keep torch and torchaudio out of requirements.txt so pip cannot
# replace these with CPU-only wheels.
COPY tools/transcriber/requirements.txt .
RUN python -m pip install --no-cache-dir -r requirements.txt

# 2. Bake the Parakeet model weights into the Docker image cache
RUN python -c "from nemo.collections.asr.models import ASRModel; ASRModel.from_pretrained('nvidia/parakeet-tdt-0.6b-v3')"
RUN python -c "from faster_whisper import WhisperModel; WhisperModel('tiny', device='cpu', compute_type='int8', download_root='/hf/faster-whisper-tiny')"

# 3. Install Node.js dependencies
COPY tools/transcriber/package.json tools/transcriber/tsconfig.json ./
RUN npm install

# 4. Copy application source and tests
COPY tools/transcriber/src ./src
COPY tools/transcriber/tests ./tests

ENV POLL_INTERVAL=60 \
    BATCH_LIMIT=5 \
    MAX_RETRIES=3 \
    CONTENT_VERSION=3 \
    TRANSCRIPT_NEON_SYNC_ENABLED=false \
    ASR_DEVICE=xpu \
    MIN_TRANSCRIPTION_DURATION_SECONDS=1800 \
    WORK_DIR=/work \
    PYTHON_BIN=python

CMD ["npm", "start"]
