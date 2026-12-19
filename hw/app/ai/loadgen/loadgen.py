#!/usr/bin/env python3
"""CoolerCheck closed-loop load generator (track A, README-final "การวัด Serving").

Runs on the rented GPU machine and always targets NGINX at http://127.0.0.1:8080.

    export AI_API_KEY=...            # never hard-code the key
    export NONCE=9t631h0a49mu        # ORDER comes from the nonce
    python ai/loadgen/loadgen.py --config c1
    python ai/loadgen/loadgen.py --config c2
    python ai/loadgen/loadgen.py --config c3

Protocol (fixed):
  * levels N = 1, 2, 4, 8, 16, 32, 48, 64, 96, 128, 192, 256, run in order
  * each level: warm-up 10 s (not counted) + measure 60 s, think time 0
  * user u sends request j with ORDER[(u + j) % len(ORDER)]
  * per-request timeout 60 s; error = HTTP != 200, timeout or connection failure
  * SLO of a level: p95(latency_ms) <= 1000 and error rate < 1 %
  * stop after 2 consecutive levels fail the SLO, or after the last level
  * every request (warm-up and errors included) becomes one line of
    results/serving/loadgen_raw.jsonl; reruns of the same (config, n) get run = 2, 3, ...

The statistics helpers (`nearest_rank`, `level_stats`, `parse_iso`) follow the
hw_checker definitions exactly and are meant to be imported by summarize.py.
`run_closed_loop` is meant to be imported by failover.py (config "failover").
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import csv
import hashlib
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Iterable

HW_ROOT = Path(os.getenv("HW_ROOT", "/root/hw"))
DEFAULT_URL = "http://127.0.0.1:8080/v1/detect"
DEFAULT_TAG = "hw-29a-9t631h"
DEFAULT_NONCE = "9t631h0a49mu"
LEVELS = (1, 2, 4, 8, 16, 32, 48, 64, 96, 128, 192, 256)
WARMUP_S = 10
MEASURE_S = 60
TIMEOUT_S = 60
SLO_P95_MS = 1000
SLO_ERROR_PCT = 1          # pass when error rate < 1 %
STOP_AFTER_FAILS = 2
CONFIGS = ("c1", "c2", "c3", "failover")
IMAGE_EXTS = (".jpg", ".jpeg", ".png", ".JPG", ".JPEG", ".PNG")


# --------------------------------------------------------------------------- time

def iso_ms(epoch_s: float) -> str:
    """UTC ISO 8601 with millisecond precision (truncated), e.g. 2026-12-20T08:15:30.123Z."""
    ms = int(epoch_s * 1000)
    sec, rem = divmod(ms, 1000)
    return datetime.fromtimestamp(sec, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S") + f".{rem:03d}Z"


def parse_iso(text: str) -> int:
    """ISO 8601 'YYYY-MM-DDTHH:MM:SS.mmmZ' -> integer epoch milliseconds."""
    dt = datetime.strptime(text.replace("Z", "+0000"), "%Y-%m-%dT%H:%M:%S.%f%z")
    return int(dt.timestamp()) * 1000 + dt.microsecond // 1000


class WallClock:
    """Wall-clock timestamps derived from perf_counter so they never jump mid-level."""

    def __init__(self) -> None:
        self.wall0 = time.time()
        self.perf0 = time.perf_counter()

    def now(self) -> float:
        return self.wall0 + (time.perf_counter() - self.perf0)


# --------------------------------------------------------------------------- statistics

def nearest_rank(values: Iterable[float], q_pct: int):
    """Nearest-rank percentile: xs[ceil(q * len(xs)) - 1] with q given in integer percent."""
    xs = sorted(values)
    if not xs:
        return None
    rank = -(-q_pct * len(xs) // 100)          # integer ceil, avoids float error
    return xs[max(rank, 1) - 1]


def is_error(rec: dict) -> bool:
    return rec.get("status") != 200


def latency_ms(rec: dict):
    if rec.get("t_end") is None or rec.get("t_start") is None:
        return None
    return parse_iso(rec["t_end"]) - parse_iso(rec["t_start"])


def level_stats(records: list[dict], warmup_s: int = WARMUP_S, measure_s: int = MEASURE_S,
                slo_p95_ms: int = SLO_P95_MS, slo_error_pct: int = SLO_ERROR_PCT) -> dict:
    """Stats of one (config, n, run) exactly as hw_checker defines them.

    Counted requests: t_start in [level_start + warmup, level_start + warmup + measure).
    """
    if not records:
        return {"requests": 0, "errors": 0, "error_rate_pct": 0.0, "throughput_rps": 0.0,
                "p95_ms": None, "pass": False}
    start_ms = parse_iso(records[0]["level_start"])
    lo, hi = start_ms + warmup_s * 1000, start_ms + (warmup_s + measure_s) * 1000
    counted = [r for r in records if lo <= parse_iso(r["t_start"]) < hi]
    errors = sum(1 for r in counted if is_error(r))
    ok_lat = [latency_ms(r) for r in counted if not is_error(r)]
    ok_lat = [v for v in ok_lat if v is not None]
    n_req = len(counted)
    err_pct = errors * 100 / n_req if n_req else 0.0
    p95 = nearest_rank(ok_lat, 95)
    passed = (n_req > 0 and p95 is not None and p95 <= slo_p95_ms
              and errors * 100 < slo_error_pct * n_req)     # integer compare: rate < 1 %
    return {
        "requests": n_req,
        "errors": errors,
        "error_rate_pct": round(err_pct, 4),
        "throughput_rps": round(len(ok_lat) / measure_s, 4),
        "p95_ms": p95,
        "pass": bool(passed),
    }


# --------------------------------------------------------------------------- input data

def compute_order(ids: list[str], nonce: str) -> list[str]:
    return sorted(ids, key=lambda i: hashlib.sha256(f"{nonce}:{i}".encode()).hexdigest())


def read_manifest(path: Path) -> list[dict]:
    if not path.is_file():
        raise SystemExit(f"manifest not found: {path} (set --hidden-dir/--manifest or HIDDEN_DIR)")
    with path.open(newline="", encoding="utf-8") as fh:
        rows = [{k.strip(): (v or "").strip() for k, v in row.items()} for row in csv.DictReader(fh)]
    if not rows or "id" not in rows[0]:
        raise SystemExit(f"{path}: manifest.csv needs an 'id' column")
    ids = [r["id"] for r in rows]
    if len(set(ids)) != len(ids):
        raise SystemExit(f"{path}: duplicate id in manifest.csv")
    return rows


def find_image(folder: Path, item_id: str) -> Path:
    for ext in IMAGE_EXTS:
        p = folder / f"{item_id}{ext}"
        if p.is_file():
            return p
    hits = [p for p in folder.glob(f"{item_id}.*") if p.is_file()]
    if len(hits) != 1:
        raise SystemExit(f"image for id {item_id!r} not found (or ambiguous) in {folder}")
    return hits[0]


def prepare_bodies(folder: Path, manifest: list[dict], model: str = "trained",
                   check_sha: bool = True) -> dict[str, bytes]:
    """Read every image once and pre-encode the full JSON request body in memory."""
    bodies: dict[str, bytes] = {}
    for row in manifest:
        item_id = row["id"]
        path = find_image(folder, item_id)
        data = path.read_bytes()
        want = row.get("sha256", "").lower()
        if check_sha and want and hashlib.sha256(data).hexdigest() != want:
            raise SystemExit(f"sha256 mismatch for {path} (manifest {want})")
        payload = {
            "item_id": item_id,
            "filename": path.name,
            "attempt": 1,
            "model": model,
            "image_b64": base64.b64encode(data).decode("ascii"),
        }
        bodies[item_id] = json.dumps(payload, separators=(",", ":")).encode()
    return bodies


# --------------------------------------------------------------------------- load engine

def request_headers(api_key: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json",
            "X-Attempt": "1"}


async def one_request(session, url: str, headers: dict, body: bytes, clock: WallClock,
                      timeout_s: float) -> dict:
    """Send one request. Header values are recorded exactly as NGINX returned them."""
    import aiohttp

    rec = {"request_id": None, "x_upstream": None, "status": 0,
           "t_start": None, "t_first": None, "t_end": None, "error": None}
    t_start = clock.now()
    rec["t_start"] = iso_ms(t_start)
    try:
        # total= covers connect + upload + waiting + body; works on Python >= 3.8
        async with session.post(url, data=body, headers=headers,
                                timeout=aiohttp.ClientTimeout(total=timeout_s)) as resp:
            rec["t_first"] = iso_ms(clock.now())
            rec["request_id"] = resp.headers.get("X-Request-Id")
            rec["x_upstream"] = resp.headers.get("X-Upstream")
            await resp.read()
            rec["t_end"] = iso_ms(clock.now())
            rec["status"] = resp.status
            if resp.status != 200:
                rec["error"] = f"HTTP {resp.status}"
    except asyncio.TimeoutError:   # includes aiohttp.ServerTimeoutError
        rec.update(status=0, t_end=None, error=f"timeout > {timeout_s:g} s")
    except (aiohttp.ClientError, OSError) as exc:
        rec.update(status=0, t_end=None, error=f"{type(exc).__name__}: {exc}"[:300])
    return rec


async def run_closed_loop(*, url: str, api_key: str, bodies: dict[str, bytes], order: list[str],
                          n: int, duration_s: float, config: str, run: int, tag: str,
                          on_record: Callable[[dict], None], timeout_s: float = TIMEOUT_S,
                          clock: WallClock | None = None, level_start: float | None = None) -> str:
    """Run n closed-loop users with think time 0 for duration_s seconds.

    A user starts a new request only while now < level_start + duration_s; requests
    already in flight are allowed to finish (bounded by timeout_s). Returns level_start (ISO).
    """
    import aiohttp

    clock = clock or WallClock()
    headers = request_headers(api_key)
    connector = aiohttp.TCPConnector(limit=0, force_close=False, enable_cleanup_closed=True)
    timeout = aiohttp.ClientTimeout(total=timeout_s)
    async with aiohttp.ClientSession(connector=connector, timeout=timeout,
                                     auto_decompress=False, skip_auto_headers=("User-Agent",)) as session:
        start = clock.now() if level_start is None else level_start
        start_iso = iso_ms(start)
        stop_at = start + duration_s

        async def user(u: int) -> None:
            j = 0
            while clock.now() < stop_at:
                item_id = order[(u + j) % len(order)]
                rec = await one_request(session, url, headers, bodies[item_id], clock, timeout_s)
                on_record({"tag": tag, "config": config, "n": n, "run": run, "user": u,
                           "item_id": item_id, "level_start": start_iso, **rec})
                j += 1

        await asyncio.gather(*(user(u) for u in range(n)))
    return start_iso


class RawWriter:
    """Appends one JSON line per request and flushes so a crash loses little."""

    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self.fh = path.open("a", encoding="utf-8")
        self.records: list[dict] = []

    def __call__(self, rec: dict) -> None:
        self.records.append(rec)
        self.fh.write(json.dumps(rec, ensure_ascii=False, separators=(",", ":")) + "\n")

    def flush(self) -> None:
        self.fh.flush()
        os.fsync(self.fh.fileno())

    def close(self) -> None:
        self.flush()
        self.fh.close()


def existing_runs(path: Path) -> dict[tuple[str, int], int]:
    """Highest run number already recorded per (config, n)."""
    runs: dict[tuple[str, int], int] = {}
    if path.is_file():
        with path.open(encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    rec = json.loads(line)
                    key = (rec["config"], int(rec["n"]))
                    runs[key] = max(runs.get(key, 0), int(rec["run"]))
                except (ValueError, KeyError, TypeError):
                    continue
    return runs


async def run_levels(args, bodies: dict[str, bytes], order: list[str]) -> list[dict]:
    out = Path(args.out)
    prior = existing_runs(out)
    writer = RawWriter(out)
    results, fails = [], 0
    try:
        for n in args.levels:
            run = prior.get((args.config, n), 0) + 1
            if run > 1:
                log(f"[{args.config}] N={n}: already recorded, this is run {run} "
                    "(hw_checker uses run 1)")
            first = len(writer.records)
            clock = WallClock()
            await run_closed_loop(url=args.url, api_key=args.api_key, bodies=bodies, order=order,
                                  n=n, duration_s=args.warmup + args.measure, config=args.config,
                                  run=run, tag=args.tag, on_record=writer,
                                  timeout_s=args.timeout, clock=clock)
            writer.flush()
            recs = writer.records[first:]
            st = level_stats(recs, args.warmup, args.measure, args.slo_p95_ms, args.slo_error_pct)
            st = {"n": n, "run": run, **st, "sent_total": len(recs)}
            results.append(st)
            log(f"[{args.config}] N={n:<3} run={run} requests={st['requests']:<6} "
                f"errors={st['errors']:<4} err%={st['error_rate_pct']:<7} "
                f"p95={st['p95_ms']} ms rps={st['throughput_rps']} pass={st['pass']}")
            fails = 0 if st["pass"] else fails + 1
            if fails >= STOP_AFTER_FAILS:
                log(f"[{args.config}] stop: {STOP_AFTER_FAILS} consecutive levels failed the SLO")
                break
            if args.gap > 0:
                await asyncio.sleep(args.gap)
    finally:
        writer.close()
    capacity = max((r["n"] for r in results if r["pass"]), default=0)
    log(f"[{args.config}] capacity = {capacity}")
    return results


# --------------------------------------------------------------------------- CLI

def log(msg: str) -> None:
    print(f"{iso_ms(time.time())} {msg}", file=sys.stderr, flush=True)


def parse_args(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--config", required=True, choices=("c1", "c2", "c3"),
                   help="serving configuration currently behind NGINX")
    p.add_argument("--url", default=os.getenv("LOADGEN_URL", DEFAULT_URL))
    p.add_argument("--hidden-dir", default=os.getenv("HIDDEN_DIR", str(HW_ROOT / "hidden_eval")))
    p.add_argument("--manifest", default=None, help="default: <hidden-dir>/manifest.csv")
    p.add_argument("--out", default=str(HW_ROOT / "results" / "serving" / "loadgen_raw.jsonl"))
    p.add_argument("--tag", default=os.getenv("STUDENT_TAG", DEFAULT_TAG))
    p.add_argument("--nonce", default=os.getenv("NONCE", DEFAULT_NONCE))
    p.add_argument("--model", default="trained", choices=("trained", "baseline"))
    p.add_argument("--levels", default=",".join(map(str, LEVELS)),
                   help="comma-separated user counts (default: the fixed protocol)")
    p.add_argument("--warmup", type=float, default=WARMUP_S)
    p.add_argument("--measure", type=float, default=MEASURE_S)
    p.add_argument("--timeout", type=float, default=TIMEOUT_S)
    p.add_argument("--slo-p95-ms", type=int, default=SLO_P95_MS)
    p.add_argument("--slo-error-pct", type=int, default=SLO_ERROR_PCT)
    p.add_argument("--gap", type=float, default=0.0, help="pause between levels (s)")
    p.add_argument("--allow-non-local", action="store_true",
                   help="only for local testing; the graded run must use 127.0.0.1:8080")
    p.add_argument("--no-sha-check", action="store_true")
    args = p.parse_args(argv)
    args.levels = [int(x) for x in args.levels.split(",") if x.strip()]
    if any(n < 1 for n in args.levels):
        p.error("levels must be positive")
    if not args.allow_non_local and not args.url.startswith("http://127.0.0.1:8080/"):
        p.error("loadgen must go through NGINX at http://127.0.0.1:8080 (see README-final)")
    args.api_key = os.getenv("AI_API_KEY", "")
    if not args.api_key:
        p.error("set AI_API_KEY in the environment (NGINX answers 401 without it)")
    if args.tag != DEFAULT_TAG:
        log(f"warning: tag {args.tag!r} differs from {DEFAULT_TAG!r}")
    return args


def main(argv=None) -> int:
    args = parse_args(argv)
    hidden = Path(args.hidden_dir)
    manifest = read_manifest(Path(args.manifest) if args.manifest else hidden / "manifest.csv")
    order = compute_order([r["id"] for r in manifest], args.nonce)
    log(f"loading {len(order)} images from {hidden} into memory ...")
    bodies = prepare_bodies(hidden, manifest, args.model, check_sha=not args.no_sha_check)
    log(f"ready: config={args.config} levels={args.levels} url={args.url} out={args.out}")
    try:
        import uvloop  # optional, lowers client-side overhead at N=256
        uvloop.install()
    except ImportError:
        pass
    results = asyncio.run(run_levels(args, bodies, order))
    capacity = max((r["n"] for r in results if r["pass"]), default=0)
    print(json.dumps({"config": args.config, "capacity": capacity, "levels": results},
                     ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
