#!/usr/bin/env python3
"""Backfill ``durationSeconds`` for archive audio tracks in ``releases/audio/series/*.json``.

Legacy archive tracks (primarily MP3s hosted on ``cfcindia.org`` and
``rlcfchurch.org``) were imported with ``durationSeconds: 0``. This script
probes each track whose ``durationSeconds`` is ``0`` (or missing) using
``ffprobe`` over HTTP range requests (no full file download required) and
writes the rounded integer duration back to the series JSON.

Files are rewritten in place only when at least one track's duration is
updated (UTF-8, ``ensure_ascii=False``, ``indent=2``, no trailing newline).

Usage:
    python scripts/backfill_archive_durations.py [--dry-run] [--limit 10]
        [--file releases/audio/series/a_balanced_christian_life.json]
        [--workers 12] [--timeout 20]
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

SERIES_DIR = Path(__file__).resolve().parent.parent / "releases" / "audio" / "series"
AUDIO_COM_RE = re.compile(r"^https?://audio\.com/\d+/?$")


def log(msg: str) -> None:
    print(f"[durations] {msg}", flush=True)


def probe_duration(url: str, timeout: int = 20, retries: int = 2) -> int | None:
    """Return rounded duration in seconds for ``url`` using ``ffprobe``, or None."""
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        url,
    ]
    for attempt in range(1, retries + 1):
        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=timeout,
            )
            if proc.returncode == 0:
                raw = proc.stdout.strip()
                if raw and raw != "N/A":
                    seconds = round(float(raw))
                    if seconds > 0:
                        return seconds
        except (subprocess.TimeoutExpired, ValueError, OSError):
            pass
        if attempt < retries:
            time.sleep(1.0 * attempt)
    return None


def iter_series_files(single_file: str | None) -> list[Path]:
    if single_file:
        path = Path(single_file)
        if not path.is_absolute():
            path = Path.cwd() / path
        if not path.exists():
            raise SystemExit(f"File not found: {path}")
        return [path]
    if not SERIES_DIR.exists():
        raise SystemExit(f"Series directory not found: {SERIES_DIR}")
    return sorted(
        p for p in SERIES_DIR.glob("*.json") if p.name != "audiocom_uploads.json"
    )


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Backfill durationSeconds for archive tracks in releases/audio/series/*.json"
    )
    parser.add_argument("--dry-run", action="store_true", help="Probe without writing files")
    parser.add_argument("--file", type=str, default=None, help="Single series JSON file to process")
    parser.add_argument("--limit", type=int, default=None, help="Max number of tracks to probe")
    parser.add_argument("--workers", type=int, default=12, help="Concurrent ffprobe workers (default: 12)")
    parser.add_argument("--timeout", type=int, default=20, help="Per-probe ffprobe timeout in seconds (default: 20)")
    args = parser.parse_args()

    if not shutil.which("ffprobe"):
        raise SystemExit("ffprobe is required on PATH.")

    files = iter_series_files(args.file)
    log(f"Scanning {len(files)} series file(s)...")

    probed = 0
    updated_tracks = 0
    updated_files = 0
    failed = 0

    for path in files:
        data = json.loads(path.read_text(encoding="utf-8"))
        tracks = data.get("tracks") or []
        targets: list[tuple[int, dict]] = []
        for idx, track in enumerate(tracks):
            dur = track.get("durationSeconds") or 0
            url = (track.get("audioUrl") or "").strip()
            if dur <= 0 and url.startswith(("http://", "https://")) and not AUDIO_COM_RE.match(url):
                targets.append((idx, track))

        if not targets:
            continue

        if args.limit is not None:
            remaining = args.limit - probed
            if remaining <= 0:
                break
            targets = targets[:remaining]

        file_changed = False
        with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
            future_map = {
                pool.submit(probe_duration, track["audioUrl"], args.timeout): (idx, track)
                for idx, track in targets
            }
            for fut in as_completed(future_map):
                idx, track = future_map[fut]
                probed += 1
                seconds = fut.result()
                if seconds is not None:
                    if not args.dry_run:
                        tracks[idx]["durationSeconds"] = seconds
                    file_changed = True
                    updated_tracks += 1
                else:
                    failed += 1
                    log(f"  WARN: failed to probe {path.name} -> {track.get('id')} ({track.get('audioUrl')})")

        if file_changed:
            updated_files += 1
            if not args.dry_run:
                path.write_text(
                    json.dumps(data, indent=2, ensure_ascii=False),
                    encoding="utf-8",
                )
            log(f"  {'[dry-run] ' if args.dry_run else ''}Updated {path.name} ({len(targets)} target(s))")

        if args.limit is not None and probed >= args.limit:
            break

    log(
        f"Done. Probed: {probed}, Updated tracks: {updated_tracks}, "
        f"Updated files: {updated_files}, Failed: {failed}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
