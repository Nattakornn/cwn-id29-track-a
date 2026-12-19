#!/usr/bin/env python3
"""Read-only CoolerCheck telemetry over a loopback SSH forward."""
import argparse
import csv
import json
import os
import subprocess
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


def command(*args):
    try:
        return subprocess.check_output(args, text=True, stderr=subprocess.DEVNULL,
                                       timeout=1.5).strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def rows(path):
    try:
        with path.open(encoding="utf-8-sig") as f:
            yield from (r for r in csv.DictReader(f) if None not in r.values())
    except (OSError, UnicodeError, csv.Error):
        return


def history(path):
    data = list(rows(path))
    stride = max(1, len(data) // 400)
    return data[:-1:stride] + data[-1:]


def progress(path, total):
    upstream = Counter()
    errors = done = 0
    try:
        with path.open("rb") as f:
            for line in f:
                if not line.strip():
                    continue
                try:
                    row = json.loads(line)
                    if not isinstance(row, dict):
                        raise ValueError
                except (ValueError, UnicodeError):
                    if line.endswith(b"\n"):
                        errors += 1
                    continue
                done += 1
                upstream[str(row.get("x_upstream") or "unknown")] += 1
                errors += int(row.get("status") != 200 or row.get("answer") is None)
    except FileNotFoundError:
        pass
    return dict(done=done, total=total, errors=errors, upstream=upstream)


def snapshot(a):
    fields = "index,name,utilization.gpu,memory.used,memory.total"
    output = "" if a.dry_run else command("nvidia-smi", "--query-gpu=" + fields,
                                         "--format=csv,noheader,nounits")
    gpus = [dict(zip(("index", "name", "util", "used", "total"), row))
            for row in csv.reader(output.splitlines(), skipinitialspace=True) if len(row) == 5]
    try:
        phase = a.phase_file.read_text().strip()
    except OSError:
        phase = ""
    sha = command("git", "-C", a.evidence, "rev-parse", "--short", "HEAD")
    total = a.total or sum(1 for r in rows(a.manifest) if r.get("id")) or None
    return dict(phase=phase, sha=sha, gpus=gpus, dry_run=a.dry_run,
                train=history(a.results / "train/train-log.csv"),
                val=history(a.results / "train/val-log.csv"),
                evaluation={key: progress(a.results / "quality" / name, total)
                            for key, name in [("baseline", "baseline_predictions.jsonl"),
                                              ("trained", "predictions.jsonl")]})


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--port", type=int, default=os.getenv("AGENT_PORT", "9100"))
    p.add_argument("--results", type=Path, default=os.getenv("RESULTS_DIR", "~/hw/results"))
    p.add_argument("--phase-file", type=Path, default=os.getenv("PHASE_FILE", "~/hw/PHASE"))
    p.add_argument("--evidence", type=Path, default=os.getenv("EVIDENCE_DIR", "~/evidence"))
    p.add_argument("--manifest", type=Path, default=os.getenv("MANIFEST"))
    p.add_argument("--total", type=int, default=os.getenv("EVAL_TOTAL"))
    p.add_argument("--dry-run", action="store_true", help="Skip GPU query and print one snapshot")
    p.add_argument("--serve", action="store_true", help="Serve even during CPU dry run")
    p.add_argument("--once", action="store_true", help="Print one snapshot and exit")
    a = p.parse_args()
    for key, value in vars(a).items():
        if isinstance(value, Path):
            setattr(a, key, value.expanduser())
    if not a.manifest:
        a.manifest = a.results / "quality/manifest.csv"
    if a.once or (a.dry_run and not a.serve):
        print(json.dumps(snapshot(a)))
        return

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path not in ("/", "/agent"):
                return self.send_error(404)
            try:
                body = json.dumps(snapshot(a)).encode()
            except OSError:
                return self.send_error(503)
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    ThreadingHTTPServer(("127.0.0.1", a.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
