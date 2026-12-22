"""Upstash Redis checkpoints, retry scheduling and vector write budgets."""
import json
import time
from datetime import datetime, timezone

import requests


class BudgetExhausted(Exception):
    pass


class UpstashState:
    def __init__(self, url, token, namespace, session=None):
        if not url.startswith("https://") or not token:
            raise ValueError("Upstash Redis URL and token are required")
        self.url = url.rstrip("/")
        self.prefix = namespace + ":chunker:v2:"
        self.session = session or requests.Session()
        self.session.headers.update({"Authorization": "Bearer " + token})

    def command(self, *args):
        response = self.session.post(self.url, json=list(args), timeout=20)
        response.raise_for_status()
        body = response.json()
        if "error" in body or "result" not in body:
            raise RuntimeError("Upstash Redis command failed")
        return body["result"]

    def get(self, key):
        value = self.command("GET", self.prefix + key)
        return json.loads(value) if value is not None else None

    def put(self, key, value):
        self.command("SET", self.prefix + key, json.dumps(value, separators=(",", ":")))

    def get_many(self, keys):
        if not keys:
            return {}
        values = self.command("MGET", *(self.prefix + key for key in keys))
        return {key: json.loads(value) if value is not None else None for key, value in zip(keys, values)}

    def put_many(self, values):
        if not values:
            return
        args = []
        for key, value in values.items():
            args.extend((self.prefix + key, json.dumps(value, separators=(",", ":"))))
        self.command("MSET", *args)

    def budget_key(self):
        day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        return self.prefix + "budget:" + day

    def remaining(self, limit):
        used = self.command("GET", self.budget_key())
        return max(0, limit - int(used or 0))

    def reserve(self, count, limit):
        if count <= 0:
            return
        script = """
        local used = tonumber(redis.call('GET', KEYS[1]) or '0')
        local n = tonumber(ARGV[1])
        if used + n > tonumber(ARGV[2]) then return 0 end
        redis.call('INCRBY', KEYS[1], n)
        redis.call('EXPIRE', KEYS[1], 172800)
        return 1
        """
        if self.command("EVAL", script, 1, self.budget_key(), count, limit) != 1:
            raise BudgetExhausted()

    def retry(self, video_id, delay=300):
        self.command("ZADD", self.prefix + "retry", int(time.time()) + delay, video_id)

    def due(self, limit=10):
        return self.command("ZRANGEBYSCORE", self.prefix + "retry", "-inf", int(time.time()), "LIMIT", 0, limit) or []

    def remove_retries(self, video_ids):
        if video_ids:
            self.command("ZREM", self.prefix + "retry", *video_ids)

    def acquire(self, owner, seconds=600):
        return self.command("SET", self.prefix + "lock", owner, "NX", "EX", seconds) == "OK"

    def renew(self, owner, seconds=600):
        script = "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('EXPIRE',KEYS[1],ARGV[2]) end return 0"
        if self.command("EVAL", script, 1, self.prefix + "lock", owner, seconds) != 1:
            raise RuntimeError("Chunker lease lost")

    def release(self, owner):
        script = "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0"
        self.command("EVAL", script, 1, self.prefix + "lock", owner)

