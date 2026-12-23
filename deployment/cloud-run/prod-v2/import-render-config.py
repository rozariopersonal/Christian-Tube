"""Copy the current Render V2 configuration to Secret Manager without printing values."""
import argparse
import json
import os
import re
import subprocess
import urllib.request
from pathlib import Path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--render-token-file", required=True)
    parser.add_argument("--gcloud", default="gcloud")
    parser.add_argument("--project", required=True)
    parser.add_argument("--secret", default="ct-prod-v2-config")
    parser.add_argument("--new-version", action="store_true")
    args = parser.parse_args()
    token = re.search(r"rnd_[A-Za-z0-9_-]+", Path(args.render_token_file).read_text(encoding="utf-8-sig"))
    if not token:
        raise SystemExit("Render token was not found")
    request = urllib.request.Request(
        "https://api.render.com/v1/services/srv-dcj89na9lscs73a2ap2g/env-vars?limit=100",
        headers={"Authorization": "Bearer " + token.group(), "Accept": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        entries = json.load(response)
    config = {item["key"]: item["value"] for entry in entries for item in [entry.get("envVar", entry)]}
    required = ("DATABASE_URL", "DIRECT_URL", "AUTH_JWT_KEYS", "WEB_SUB_V2_SECRET")
    if any(not config.get(key) for key in required):
        raise SystemExit("Render production configuration is incomplete")
    if config.get("PRODUCTION_GENERATION") != "v2" or config.get("PROD_V2_MIGRATIONS_READY") != "true":
        raise SystemExit("Render production V2 schema is not approved")
    validation = subprocess.run(
        ["node", "deployment/prod-v2/validate-migration-url.cjs"],
        env={**os.environ, **config}, capture_output=True,
    )
    if validation.returncode:
        raise SystemExit("Production database URL validation failed")
    config.pop("PORT", None)
    config.pop("API_BASE_URL", None)
    payload = json.dumps(config, ensure_ascii=True, separators=(",", ":")).encode()
    if len(payload) > 32768:
        raise SystemExit("Configuration exceeds the environment variable size limit")
    command = [args.gcloud, "secrets"]
    if args.new_version:
        command += ["versions", "add", args.secret]
    else:
        command += ["create", args.secret, "--replication-policy=automatic"]
    command += ["--project=" + args.project, "--data-file=-", "--quiet"]
    result = subprocess.run(command, input=payload, capture_output=True)
    if result.returncode:
        raise SystemExit("Secret Manager import failed; inspect project permissions and secret existence")
    print("Production configuration imported to Secret Manager")


if __name__ == "__main__":
    main()
