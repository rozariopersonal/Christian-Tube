"""Import the existing Render staging settings without writing secret values to disk."""
import argparse
import json
import re
import subprocess
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

SERVICE_IDS = {
    "alpha": "srv-dcgcn3mc6qcc73egf7s0",
    "beta": "srv-dcgcn2sipgvc73f67qv0",
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--token-file", required=True)
    parser.add_argument("--gcloud", required=True)
    parser.add_argument("--project", required=True)
    args = parser.parse_args()
    match = re.search(r"rnd_[A-Za-z0-9_-]+", Path(args.token_file).read_text(encoding="utf-8-sig"))
    if not match:
        raise SystemExit("Render token not found")
    configs = {}
    for channel, service in SERVICE_IDS.items():
        request = urllib.request.Request(
            f"https://api.render.com/v1/services/{service}/env-vars?limit=100",
            headers={"Authorization": "Bearer " + match.group(), "Accept": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=30) as response:
            rows = json.load(response)
        if len(rows) >= 100:
            raise SystemExit("Unexpected paginated Render configuration")
        config = {v["key"]: v["value"] for row in rows for v in [row.get("envVar", row)]}
        if not config.get("DATABASE_URL") or not config.get("DIRECT_URL") or not config.get("AUTH_JWT_SECRET"):
            raise SystemExit(f"{channel} configuration is incomplete")
        host = urlparse(config["DIRECT_URL"]).hostname
        pooled = urlparse(config["DATABASE_URL"]).hostname
        if not host or not host.endswith(".neon.tech") or pooled.replace("-pooler.", ".") != host:
            raise SystemExit(f"{channel} database endpoints do not match")
        config.pop("PORT", None)
        config.pop("API_BASE_URL", None)
        config.update({
            "CACHE_PREFIX": f"ct:christian_tube_{channel}",
            "CLONE_DB_ON_DEPLOY": "false",
            "SYNC_ON_BOOT": "false",
        })
        configs[channel] = (host, config)
    if configs["alpha"][0] == configs["beta"][0]:
        raise SystemExit("Alpha and Beta must use different databases")
    for channel, (host, config) in configs.items():
        payload = json.dumps(config, separators=(",", ":")).encode()
        if len(payload) > 32768:
            raise SystemExit("Configuration exceeds the Cloud Run environment limit")
        result = subprocess.run([
            args.gcloud, "secrets", "create", f"ct-{channel}-config",
            "--replication-policy=automatic", "--project=" + args.project, "--data-file=-", "--quiet",
        ], input=payload, capture_output=True)
        if result.returncode:
            raise SystemExit(f"Could not create {channel} secret; check permissions or existing secret")
        print(f"Created ct-{channel}-config; database host {host}")


if __name__ == "__main__":
    main()
