"""CoolerCheck · shared code of ai/eval (track A · hw-29a-9t631h). Not a CLI.

* ``run_items``   sends every item once through NGINX (http://127.0.0.1:8080) with a fixed number of
                  concurrent requests (4), in the given order (ORDER from the nonce), without retries,
                  and returns one predictions.jsonl record per item (README-final "schema ของ
                  predictions.jsonl"). ``request_id`` / ``x_upstream`` are copied from the
                  ``X-Request-Id`` / ``X-Upstream`` response headers exactly as received.
* ``MockNginx``   dry-run stand-in for NGINX + server.py on a free loopback port (stdlib only):
                  checks the Bearer key, answers like ``/v1/detect`` with synthetic boxes, sets the two
                  headers and writes an nginx-format access/error log. Never used in a graded run.
* ``make_dry_hidden`` synthetic ``hidden_eval/`` (images + manifest.csv) + a truth CSV for dry runs.

stdlib only (urllib + threads) so eval runs without aiohttp; loadgen/failover use aiohttp.
"""
from __future__ import annotations

import base64
import csv
import hashlib
import http.client
import json
import os
import random
import re
import socket
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Iterable, Mapping

APP_DIR = Path(__file__).resolve().parents[2]
for _p in (str(APP_DIR), str(APP_DIR / "ai" / "loadgen")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import loadgen as LG  # noqa: E402  (compute_order · read_manifest · prepare_bodies · iso_ms · WallClock)
from ai.common.rules import (  # noqa: E402
    CLASSES, MIN_RAW_CONF, RAW_CLASS_NAMES, class_key, count_answer,
)

TAG = LG.DEFAULT_TAG                      # hw-29a-9t631h
NONCE = LG.DEFAULT_NONCE                  # 9t631h0a49mu
DEFAULT_URL = LG.DEFAULT_URL              # http://127.0.0.1:8080/v1/detect
CONCURRENCY = 4                           # README-final: ส่งพร้อมกัน 4 คำขอ
TIMEOUT_S = 60                            # เกิน 60 วินาที = ไม่สำเร็จ
MODELS = ("baseline", "trained")          # README-final: Baseline round first, then trained
HW_ROOT = Path(os.getenv("HW_ROOT", "/root/hw"))
DRY_ROOT = Path(tempfile.gettempdir()) / "hw-dry"
REQUEST_ID_RE = re.compile(r"^[0-9a-f]{32}$")
UPSTREAM_RE = re.compile(r"^127\.0\.0\.1:(81|82)0[1-4]$")
RECORD_KEYS = ("tag", "id", "model", "request_id", "x_upstream", "t_send", "t_recv", "status",
               "raw", "answer", "truth", "error")

iso_ms = LG.iso_ms
compute_order = LG.compute_order


# --------------------------------------------------------------------------- small helpers

def log(prog: str, msg: str) -> None:
    print(f"[{prog} {iso_ms(time.time())}] {msg}", file=sys.stderr, flush=True)


def results_dir(explicit: str | None, dry_run: bool) -> Path:
    base = explicit or os.environ.get("RESULTS_DIR") or (
        str(DRY_ROOT / "results") if dry_run else str(HW_ROOT / "results"))
    path = Path(base).expanduser().resolve()
    if dry_run and path == (HW_ROOT / "results").resolve():
        raise SystemExit(f"--dry-run must not write into the real {path}; use a scratch --results-dir")
    return path


def read_phase(phase_file: str | os.PathLike) -> str | None:
    p = Path(phase_file).expanduser()
    return p.read_text(encoding="utf-8").strip() if p.is_file() else None


def check_url(url: str, allow_non_local: bool) -> None:
    if not allow_non_local and not url.startswith("http://127.0.0.1:8080/"):
        raise SystemExit("eval must go through NGINX at http://127.0.0.1:8080 (README-final: "
                         "ห้ามเรียก upstream ตรง)")


def atomic_write_lines(path: Path, records: Iterable[Mapping[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    with tmp.open("w", encoding="utf-8") as fh:
        for rec in records:
            fh.write(json.dumps(rec, ensure_ascii=False, separators=(",", ":")) + "\n")
        fh.flush()
        os.fsync(fh.fileno())
    os.replace(tmp, path)


def upstream_group(x_upstream: str | None) -> str | None:
    """'127.0.0.1:8203' → 'gpu1' · NGINX retries ('a, b') count for the LAST address (the one that answered)."""
    if not x_upstream:
        return None
    last = x_upstream.split(",")[-1].strip()
    if last.startswith("127.0.0.1:81"):
        return "gpu0"
    if last.startswith("127.0.0.1:82"):
        return "gpu1"
    return "other"


# --------------------------------------------------------------------------- one request

_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # never route 127.0.0.1 via a proxy


def _clean_raw(body: Any) -> tuple[dict, str | None]:
    """server.py response → schema ``raw`` (boxes · conf_threshold · imgsz) + error text if unusable."""
    if not isinstance(body, dict):
        return {}, "response is not a JSON object"
    raw = {"boxes": body.get("boxes"), "conf_threshold": body.get("conf_threshold"), "imgsz": body.get("imgsz")}
    boxes = raw["boxes"]
    if not isinstance(boxes, list):
        return raw, "response has no 'boxes' list"
    for b in boxes:
        if not (isinstance(b, dict) and isinstance(b.get("cls"), str)
                and isinstance(b.get("conf"), (int, float)) and not isinstance(b.get("conf"), bool)
                and isinstance(b.get("xyxy"), list) and len(b["xyxy"]) == 4):
            return raw, f"malformed box {str(b)[:80]}"
        if class_key(b["cls"]) is None:
            return raw, f"unknown class {b['cls']!r}"
        if b["conf"] < MIN_RAW_CONF or b["conf"] > 1:
            return raw, f"conf {b['conf']} outside [0.10, 1]"
    thr = raw["conf_threshold"]
    if not isinstance(thr, (int, float)) or isinstance(thr, bool) or not 0.10 <= thr <= 0.90:
        return raw, f"conf_threshold {thr!r} outside 0.10–0.90"
    if not isinstance(raw["imgsz"], int) or isinstance(raw["imgsz"], bool) or raw["imgsz"] <= 0:
        return raw, f"bad imgsz {raw['imgsz']!r}"
    return raw, None


def post_once(url: str, api_key: str, body: bytes, model: str, clock: "LG.WallClock",
              timeout_s: float = TIMEOUT_S) -> dict:
    """POST one item (no retry). Returns request_id · x_upstream · t_send · t_recv · status · raw · answer · error."""
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json", "X-Attempt": "1"}
    rec: dict[str, Any] = {"request_id": None, "x_upstream": None, "t_send": None, "t_recv": None,
                           "status": 0, "raw": {}, "answer": None, "error": None}
    data = b""
    t0 = clock.now()
    rec["t_send"] = iso_ms(t0)
    try:
        req = urllib.request.Request(url, data=body, headers=headers, method="POST")
        try:
            resp = _OPENER.open(req, timeout=timeout_s)
        except urllib.error.HTTPError as exc:  # non-2xx still carries NGINX headers
            resp = exc
        with resp:
            rec["request_id"] = resp.headers.get("X-Request-Id")
            rec["x_upstream"] = resp.headers.get("X-Upstream")
            rec["status"] = int(resp.status if hasattr(resp, "status") else resp.code)
            try:
                data = resp.read()
            except (OSError, http.client.HTTPException) as exc:
                rec["status"] = 0
                rec["error"] = f"body read failed: {type(exc).__name__}: {exc}"[:300]
    except (socket.timeout, TimeoutError):
        rec["status"] = 0
        rec["error"] = f"timeout > {timeout_s:g} s"
    except (urllib.error.URLError, OSError, http.client.HTTPException, ValueError) as exc:
        rec["status"] = 0
        rec["error"] = f"{type(exc).__name__}: {exc}"[:300]
    t1 = clock.now()
    rec["t_recv"] = iso_ms(t1)
    if rec["error"] is None and t1 - t0 > timeout_s:
        rec["status"] = 0
        rec["error"] = f"timeout > {timeout_s:g} s ({t1 - t0:.1f} s)"
    if rec["error"] is None and rec["status"] != 200:
        rec["error"] = f"HTTP {rec['status']}"
    if rec["error"] is None:
        try:
            parsed = json.loads(data)
        except ValueError:
            rec["error"] = "response is not JSON"
        else:
            raw, err = _clean_raw(parsed)
            rec["raw"] = raw
            if err is None and isinstance(parsed, dict) and parsed.get("model") not in (None, model):
                err = f"server answered model {parsed.get('model')!r}, expected {model!r}"
            if err is None:
                rec["answer"] = count_answer(raw)  # boxes with conf ≥ raw.conf_threshold only
            else:
                rec["error"] = "unparseable response: " + err
    return rec


def run_items(items: list[tuple[str, Callable[[], bytes]]], *, url: str, api_key: str, model: str,
              tag: str, truths: Mapping[str, Mapping[str, int]] | None = None,
              concurrency: int = CONCURRENCY, timeout_s: float = TIMEOUT_S,
              progress: Callable[[int, int, dict], None] | None = None) -> list[dict]:
    """Send each item exactly once, ``concurrency`` at a time, dispatched in list order.

    ``items`` = [(id, body_factory)] already in ORDER. Records come back in the same order.
    """
    clock = LG.WallClock()
    lock = threading.Lock()
    done = [0]

    def work(pair: tuple[str, Callable[[], bytes]]) -> dict:
        item_id, make_body = pair
        try:
            body = make_body()
        except Exception as exc:  # unreadable input: still one line, never dropped
            res = {"request_id": None, "x_upstream": None, "t_send": iso_ms(clock.now()),
                   "t_recv": iso_ms(clock.now()), "status": 0, "raw": {}, "answer": None,
                   "error": f"input not sent: {type(exc).__name__}: {exc}"[:300]}
        else:
            res = post_once(url, api_key, body, model, clock, timeout_s)
        rec = {"tag": tag, "id": item_id, "model": model, **res}
        if truths is not None:
            rec["truth"] = dict(truths[item_id])
        rec = {k: rec[k] for k in RECORD_KEYS if k in rec}
        with lock:
            done[0] += 1
            if progress:
                progress(done[0], len(items), rec)
        return rec

    # ThreadPoolExecutor takes work FIFO, so requests start in ORDER with at most `concurrency` in flight
    with ThreadPoolExecutor(max_workers=concurrency, thread_name_prefix=f"eval-{model}") as ex:
        return list(ex.map(work, items))


def run_report(records: list[dict]) -> dict:
    """Counts used in the console summary (errors · upstream share · thresholds seen)."""
    groups: dict[str, int] = {}
    for r in records:
        g = upstream_group(r.get("x_upstream")) or "none"
        groups[g] = groups.get(g, 0) + 1
    thr = sorted({r["raw"].get("conf_threshold") for r in records
                  if isinstance(r.get("raw"), dict) and r.get("answer") is not None})
    bad_rid = sum(1 for r in records if not (isinstance(r.get("request_id"), str)
                                             and REQUEST_ID_RE.match(r["request_id"])))
    n = len(records)
    return {
        "items": n,
        "ok": sum(1 for r in records if r.get("answer") is not None),
        "errors": sum(1 for r in records if r.get("answer") is None),
        "upstream_groups": groups,
        "gpu0_pct": round(groups.get("gpu0", 0) * 100 / n, 1) if n else 0.0,
        "gpu1_pct": round(groups.get("gpu1", 0) * 100 / n, 1) if n else 0.0,
        "conf_thresholds": thr,
        "missing_request_id": bad_rid,
    }


def body_factory(folder: Path, row: Mapping[str, str], model: str, check_sha: bool) -> Callable[[], bytes]:
    """Lazy request body built with loadgen.prepare_bodies (same JSON as loadgen / the dispatcher)."""
    row = dict(row)

    def make() -> bytes:
        return LG.prepare_bodies(folder, [row], model, check_sha=check_sha)[row["id"]]

    return make


# --------------------------------------------------------------------------- dry run: data

_TINY_JPEG = base64.b64decode(  # 1×1 grey JPEG (same bytes as prepare_data.py)
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////"
    "////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA="
)


def make_dry_hidden(hidden: Path, truth_csv: Path, n: int, seed: int) -> None:
    """Synthetic hidden_eval/: <random id>.jpg + manifest.csv (id,sha256) · truth CSV kept OUTSIDE hidden/."""
    rng = random.Random(seed)
    hidden.mkdir(parents=True, exist_ok=True)
    for old in hidden.glob("*.jpg"):
        old.unlink()
    rows, truth = [], []
    for i in range(n):
        item_id = hashlib.sha256(f"dry-hidden-{seed}-{i}".encode()).hexdigest()[:8]
        data = _TINY_JPEG + f"dry-hidden-{i}".encode()  # bytes after EOI keep the JPEG valid and unique
        (hidden / f"{item_id}.jpg").write_bytes(data)
        rows.append({"id": item_id, "sha256": hashlib.sha256(data).hexdigest()})
        truth.append({"id": item_id, **{k: rng.choice([0, 1, 2, 3, 5, 7, 9, 12, 15]) for k in CLASSES}})
    with (hidden / "manifest.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["id", "sha256"])
        w.writeheader()
        w.writerows(rows)
    truth_csv.parent.mkdir(parents=True, exist_ok=True)
    with truth_csv.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["id", *CLASSES])
        w.writeheader()
        w.writerows(truth)


def read_truth_csv(path: Path) -> dict[str, dict[str, int]]:
    with path.open(newline="", encoding="utf-8") as fh:
        return {r["id"]: {k: int(r[k]) for k in CLASSES} for r in csv.DictReader(fh)}


# --------------------------------------------------------------------------- dry run: mock NGINX

def synthetic_boxes(item_id: str, model: str, truth: Mapping[str, int] | None) -> list[dict]:
    """Deterministic fake detections: trained ≈ truth with confident boxes, baseline misses/low conf."""
    rng = random.Random(int(hashlib.sha256(f"{item_id}:{model}".encode()).hexdigest()[:12], 16))
    if truth is None:
        truth = {k: rng.randint(0, 12) for k in CLASSES}
    boxes = []
    for key in CLASSES:
        for _ in range(int(truth.get(key, 0))):
            if model == "trained":
                conf = rng.uniform(0.45, 0.98) if rng.random() > 0.06 else rng.uniform(0.10, 0.24)
            else:
                conf = rng.uniform(0.10, 0.60)
            boxes.append((key, conf))
        for _ in range(rng.choice([0, 0, 0, 1] if model == "trained" else [0, 1, 1, 2])):
            boxes.append((key, rng.uniform(0.10, 0.35)))
    out = []
    for key, conf in boxes:
        x, y = rng.randint(0, 1800), rng.randint(0, 900)
        out.append({"cls": RAW_CLASS_NAMES[key], "conf": round(conf, 4),
                    "xyxy": [x, y, x + rng.randint(40, 110), y + rng.randint(120, 170)]})
    out.sort(key=lambda b: -b["conf"])
    return out


class _QuietServer(ThreadingHTTPServer):
    def handle_error(self, request, client_address):  # client gave up (timeout test): not an error here
        if not isinstance(sys.exc_info()[1], (BrokenPipeError, ConnectionResetError)):
            super().handle_error(request, client_address)


class MockNginx:
    """Loopback stand-in for NGINX + 8 workers (dry run only).

    ``stop_gpu1()`` / ``start_gpu1()`` emulate ``stop_all.sh --gpu1`` / ``start_c3.sh --gpu1``: the first
    request that least_conn would give to an 82xx port after the stop is "retried" by NGINX, so its
    X-Upstream holds two addresses (like ``proxy_next_upstream``) and an error-log line is written.
    """

    def __init__(self, api_key: str, *, truths: Mapping[str, Mapping[str, int]] | None = None,
                 log_dir: Path | None = None, conf_threshold: float = 0.25, imgsz: int = 640,
                 latency_ms: tuple[int, int] = (5, 25), tag: str = TAG) -> None:
        self.api_key, self.truths, self.thr, self.imgsz = api_key, dict(truths or {}), conf_threshold, imgsz
        self.latency, self.tag = latency_ms, tag
        self.gpu0 = [f"127.0.0.1:{p}" for p in (8101, 8102, 8103, 8104)]
        self.gpu1 = [f"127.0.0.1:{p}" for p in (8201, 8202, 8203, 8204)]
        self.gpu1_up = True
        self._rr = 0
        self._retry_pending = False
        self._lock = threading.Lock()
        self._log_lock = threading.Lock()
        self.access_log = self.error_log = None
        if log_dir is not None:
            log_dir.mkdir(parents=True, exist_ok=True)
            self.access_log = log_dir / "mock_nginx_access.log"
            self.error_log = log_dir / "mock_nginx_error.log"
        self.server = _QuietServer(("127.0.0.1", 0), self._handler())
        self.server.daemon_threads = True
        self.port = self.server.server_address[1]
        self.url = f"http://127.0.0.1:{self.port}/v1/detect"
        self._thread = threading.Thread(target=self.server.serve_forever, name="mock-nginx", daemon=True)

    # -- lifecycle
    def __enter__(self) -> "MockNginx":
        self._thread.start()
        return self

    def __exit__(self, *exc) -> None:
        self.server.shutdown()
        self.server.server_close()

    def stop_gpu1(self) -> None:
        with self._lock:
            self.gpu1_up, self._retry_pending = False, True

    def start_gpu1(self) -> None:
        with self._lock:
            self.gpu1_up = True

    # -- routing
    def _pick(self) -> str:
        with self._lock:
            pool = self.gpu0 + self.gpu1
            addr = pool[self._rr % len(pool)]
            self._rr += 1
            if addr in self.gpu1 and not self.gpu1_up:
                fallback = self.gpu0[self._rr % len(self.gpu0)]
                if self._retry_pending:  # NGINX marks it failed (max_fails=1) after the first refused connect
                    self._retry_pending = False
                    self._write(self.error_log, time.strftime("%Y/%m/%d %H:%M:%S", time.localtime())
                                + f" [error] 1#1: *1 connect() failed (111: Connection refused) while connecting "
                                f"to upstream, client: 127.0.0.1, server: , request: \"POST /v1/detect HTTP/1.1\", "
                                f"upstream: \"http://{addr}/v1/detect\", host: \"127.0.0.1:8080\"")
                    return f"{addr}, {fallback}"
                return fallback
            return addr

    def _write(self, path: Path | None, line: str) -> None:
        if path is not None:
            with self._log_lock:
                with path.open("a", encoding="utf-8") as fh:
                    fh.write(line + "\n")

    def _handler(self):
        mock = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *a):  # quiet
                pass

            def _send(self, status: int, payload: dict, upstream: str | None, t0: float) -> None:
                rid = uuid.uuid4().hex
                data = json.dumps(payload).encode()
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("X-Request-Id", rid)
                if upstream:  # NGINX does not send an add_header whose value is empty (e.g. 401 before proxying)
                    self.send_header("X-Upstream", upstream)
                self.end_headers()
                self.wfile.write(data)
                now = time.time()
                mock._write(mock.access_log, f"{rid}|{now:.3f}|{upstream or '-'}|{now - t0:.3f}|{now - t0:.3f}|"
                                             f"{status}|{self.command}|{self.path.split('?')[0]}|{mock.tag}")

            def do_GET(self):
                t0 = time.time()
                if self.headers.get("Authorization") != f"Bearer {mock.api_key}":
                    return self._send(401, {"detail": "unauthorized"}, None, t0)
                self._send(200, {"status": "ok"}, mock._pick(), t0)

            def do_POST(self):
                t0 = time.time()
                body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
                if self.headers.get("Authorization") != f"Bearer {mock.api_key}":
                    return self._send(401, {"detail": "unauthorized"}, None, t0)
                try:
                    req = json.loads(body)
                    item_id, model = req["item_id"], req.get("model", "trained")
                    base64.b64decode(req["image_b64"], validate=True)
                except (ValueError, KeyError, TypeError):
                    return self._send(400, {"detail": "bad request"}, mock._pick(), t0)
                upstream = mock._pick()
                rng = random.Random(f"{item_id}:{model}:lat")
                time.sleep(rng.randint(*mock.latency) / 1000)
                boxes = synthetic_boxes(item_id, model, mock.truths.get(item_id))
                self._send(200, {"model": model, "imgsz": mock.imgsz, "conf_threshold": mock.thr,
                                 "width": 1920, "height": 1080, "boxes": boxes, "infer_ms": 7},
                           upstream, t0)

        return Handler

