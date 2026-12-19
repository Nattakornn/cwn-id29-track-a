#!/usr/bin/env python3
"""CoolerCheck · results/serving/loadgen_raw.jsonl → results/serving/summary.json (track A · hw-29a-9t631h).

Uses the hw_checker definitions of README-final "การวัด Serving" (the same ``level_stats`` /
``nearest_rank`` as loadgen.py, so the reported numbers equal what hw_checker recomputes):

  * counted requests of a level = ``t_start`` in [level_start + 10 s, level_start + 70 s)
  * error rate = counted errors ÷ counted × 100 (error = status != 200: HTTP != 200 · timeout · no connection)
  * p95 = nearest rank over counted successful ``latency_ms = t_end − t_start``
  * throughput = counted successful ÷ 60 s
  * level passes when p95 ≤ 1000 ms AND error rate < 1 % (problem.md §8)
  * capacity of c1/c2/c3 = largest N that ran and passed, using the FIRST run (``run`` = 1) only; reruns are
    listed too (``run`` = 2, …) but never change the capacity · no level passed → 0
  * failover (config ``failover``, first run): N = n_users, second 0 = ``level_start``; errors by ``t_start`` in
    [0, 30) · [30, 40) · [40, 90) s; a request that started before the stop but had not finished when the
    upstreams were stopped (``t_end`` after ``stop_utc`` of failover_timeline.json, or no ``t_end``) counts in
    [30, 40); pass = errors_40_90 == 0.

    python3 ai/loadgen/summarize.py                     # /root/hw/results/serving/{loadgen_raw.jsonl → summary.json}
    python3 ai/loadgen/summarize.py --raw x.jsonl --timeline t.json --out s.json
    python3 ai/loadgen/summarize.py --check             # compare an existing summary.json (±1 %, exact counts)

Reads ``loadgen_raw.jsonl`` or ``loadgen_raw.jsonl.gz``. stdlib only.
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import sys
from pathlib import Path
from typing import Any, Iterable

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import loadgen as LG  # noqa: E402  (level_stats · nearest_rank · parse_iso · constants)

CONFIGS = ("c1", "c2", "c3")
FAILOVER_WINDOWS_S = (30, 40, 90)  # [0,30) · [30,40) · [40,90)
RESULTS = Path(os.getenv("RESULTS_DIR", str(LG.HW_ROOT / "results")))


# --------------------------------------------------------------------------- io

def load_raw(path: Path) -> list[dict]:
    if not path.is_file() and Path(str(path) + ".gz").is_file():
        path = Path(str(path) + ".gz")
    opener = gzip.open if path.suffix == ".gz" else open
    recs = []
    with opener(path, "rt", encoding="utf-8") as fh:
        for n, line in enumerate(fh, 1):
            line = line.strip()
            if not line:
                continue
            try:
                recs.append(json.loads(line))
            except ValueError as exc:
                raise SystemExit(f"{path}:{n}: not JSON ({exc})")
    return recs


def group_levels(records: Iterable[dict], config: str) -> dict[tuple[int, int], list[dict]]:
    """{(n, run): [records]} of one config, in file order."""
    out: dict[tuple[int, int], list[dict]] = {}
    for r in records:
        if r.get("config") == config:
            out.setdefault((int(r["n"]), int(r["run"])), []).append(r)
    return out


# --------------------------------------------------------------------------- stats

def config_summary(records: list[dict], *, warmup_s: float = LG.WARMUP_S, measure_s: float = LG.MEASURE_S,
                   slo_p95_ms: int = LG.SLO_P95_MS, slo_error_pct: int = LG.SLO_ERROR_PCT,
                   config: str = "c3") -> dict:
    levels = []
    for (n, run), recs in sorted(group_levels(records, config).items()):
        st = LG.level_stats(recs, warmup_s, measure_s, slo_p95_ms, slo_error_pct)
        levels.append({"n": n, "run": run, "requests": st["requests"], "errors": st["errors"],
                       "error_rate_pct": st["error_rate_pct"], "throughput_rps": st["throughput_rps"],
                       "p95_ms": st["p95_ms"], "pass": st["pass"],
                       "level_start": recs[0]["level_start"], "sent_total": len(recs)})
    capacity = max((lv["n"] for lv in levels if lv["run"] == 1 and lv["pass"]), default=0)
    return {"capacity": capacity, "levels": levels}


def _ms(text: str | None) -> int | None:
    return LG.parse_iso(text) if text else None


def failover_stats(records: list[dict], stop_ms: int | None = None,
                   windows_s: tuple[float, float, float] = FAILOVER_WINDOWS_S) -> dict:
    """Error counts per failover window for the records of ONE failover run.

    ``stop_ms`` = epoch ms when the GPU 1 group was stopped (default: second ``windows_s[0]``).
    """
    if not records:
        return {"n_users": 0, "errors_0_30": 0, "errors_30_40": 0, "errors_40_90": 0,
                "requests_0_30": 0, "requests_30_40": 0, "requests_40_90": 0, "pass": False}
    t0 = LG.parse_iso(records[0]["level_start"])
    a, b, c = (int(round(w * 1000)) for w in windows_s)
    stop = stop_ms if stop_ms is not None else t0 + a
    req = [0, 0, 0]
    err = [0, 0, 0]
    for r in records:
        rel = LG.parse_iso(r["t_start"]) - t0
        if rel < 0 or rel >= c:
            continue
        if rel < a:
            # started before second 30 but not finished when the upstreams were stopped → [30, 40)
            # (loadgen leaves t_end null for timeouts / broken connections: treated as not finished)
            t_end = _ms(r.get("t_end"))
            k = 1 if t_end is None or t_end > stop else 0
        elif rel < b:
            k = 1
        else:
            k = 2
        req[k] += 1
        if LG.is_error(r):
            err[k] += 1
    return {"n_users": int(records[0]["n"]), "run": int(records[0]["run"]),
            "level_start": records[0]["level_start"],
            "errors_0_30": err[0], "errors_30_40": err[1], "errors_40_90": err[2],
            "requests_0_30": req[0], "requests_30_40": req[1], "requests_40_90": req[2],
            "pass": err[2] == 0}


def failover_summary(records: list[dict], timeline: dict | None) -> dict | None:
    runs = group_levels(records, "failover")
    if not runs:
        return None
    first_key = min(runs, key=lambda k: (k[1], k[0]))  # run 1 (hw_checker uses the first run)
    recs = runs[first_key]
    stop_ms, windows = None, FAILOVER_WINDOWS_S
    note = None
    if timeline:
        if timeline.get("t0_utc") == recs[0]["level_start"]:
            stop_ms = _ms(timeline.get("stop_utc"))
            if isinstance(timeline.get("windows_s"), list) and len(timeline["windows_s"]) == 3:
                windows = tuple(timeline["windows_s"])
        else:
            note = "failover_timeline.json belongs to another run; stop time assumed at second 30"
    out = failover_stats(recs, stop_ms, windows)
    if stop_ms is not None:
        out["stop_utc"] = timeline["stop_utc"]
    if len(runs) > 1:
        out["note_runs"] = f"{len(runs)} failover runs recorded; summary uses run {first_key[1]}"
    if note:
        out["note"] = note
    return out


def build_summary(records: list[dict], timeline: dict | None = None, *, tag: str = LG.DEFAULT_TAG,
                  slo_p95_ms: int = LG.SLO_P95_MS, slo_error_pct: int = LG.SLO_ERROR_PCT,
                  warmup_s: float = LG.WARMUP_S, measure_s: float = LG.MEASURE_S) -> dict:
    tags = {r.get("tag") for r in records}
    summary: dict[str, Any] = {
        "tag": tag,
        "slo": {"p95_ms": slo_p95_ms, "error_rate_pct": slo_error_pct,
                "rule": f"p95_ms <= {slo_p95_ms} and error_rate_pct < {slo_error_pct}"},
    }
    for cfg in CONFIGS:
        summary[cfg] = config_summary(records, warmup_s=warmup_s, measure_s=measure_s, slo_p95_ms=slo_p95_ms,
                                      slo_error_pct=slo_error_pct, config=cfg)
    fo = failover_summary(records, timeline)
    if fo is not None:
        summary["failover"] = fo
    if tags - {tag}:
        summary["warning_tags"] = sorted(str(t) for t in tags - {tag})
    return summary


# --------------------------------------------------------------------------- compare

def _close(reported, computed) -> bool:
    if isinstance(computed, bool) or isinstance(reported, bool) or computed is None or reported is None:
        return reported == computed
    if computed == 0:
        return reported == 0
    return abs(reported - computed) <= abs(computed) * 0.01


def compare(reported: dict, computed: dict) -> list[str]:
    """Differences hw_checker K10 would flag (±1 %; capacity and error counts exact)."""
    diffs = []
    for cfg in CONFIGS:
        r, c = reported.get(cfg) or {}, computed[cfg]
        if r.get("capacity") != c["capacity"]:
            diffs.append(f"{cfg}.capacity {r.get('capacity')} != {c['capacity']}")
        rl = {(lv.get("n"), lv.get("run", 1)): lv for lv in r.get("levels", [])}
        for lv in c["levels"]:
            got = rl.get((lv["n"], lv["run"]))
            if got is None:
                diffs.append(f"{cfg} N={lv['n']} run={lv['run']} missing")
                continue
            for k in ("requests", "errors", "pass"):
                if k in got and got[k] != lv[k]:
                    diffs.append(f"{cfg} N={lv['n']} run={lv['run']} {k} {got[k]} != {lv[k]}")
            for k in ("error_rate_pct", "throughput_rps", "p95_ms"):
                if not _close(got.get(k), lv[k]):
                    diffs.append(f"{cfg} N={lv['n']} run={lv['run']} {k} {got.get(k)} vs {lv[k]} (> 1 %)")
    if "failover" in computed:
        r, c = reported.get("failover") or {}, computed["failover"]
        for k in ("n_users", "errors_0_30", "errors_30_40", "errors_40_90", "pass"):
            if r.get(k) != c[k]:
                diffs.append(f"failover.{k} {r.get(k)} != {c[k]}")
    return diffs


# --------------------------------------------------------------------------- CLI

def parse_args(argv=None):
    ap = argparse.ArgumentParser(
        description="CoolerCheck: summarize loadgen_raw.jsonl (c1/c2/c3 levels, capacity, failover) into "
                    "summary.json with the hw_checker definitions",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter)
    ap.add_argument("--raw", type=Path, default=RESULTS / "serving" / "loadgen_raw.jsonl")
    ap.add_argument("--timeline", type=Path, default=None,
                    help="failover_timeline.json (default: next to --raw, if present)")
    ap.add_argument("--out", type=Path, default=None, help="default: summary.json next to --raw")
    ap.add_argument("--tag", default=os.getenv("STUDENT_TAG", LG.DEFAULT_TAG))
    ap.add_argument("--slo-p95-ms", type=int, default=LG.SLO_P95_MS)
    ap.add_argument("--slo-error-pct", type=int, default=LG.SLO_ERROR_PCT)
    ap.add_argument("--warmup", type=float, default=LG.WARMUP_S, help="testing only; protocol = 10")
    ap.add_argument("--measure", type=float, default=LG.MEASURE_S, help="testing only; protocol = 60")
    ap.add_argument("--check", action="store_true",
                    help="do not write; compare the existing --out file with a fresh computation (exit 1 on diff)")
    ap.add_argument("--stdout", action="store_true", help="print the summary instead of writing it")
    return ap.parse_args(argv)


def main(argv=None) -> int:
    args = parse_args(argv)
    if not args.raw.is_file() and not Path(str(args.raw) + ".gz").is_file():
        raise SystemExit(f"{args.raw} not found")
    out = args.out or args.raw.with_name("summary.json")
    tl_path = args.timeline or args.raw.with_name("failover_timeline.json")
    timeline = json.loads(tl_path.read_text(encoding="utf-8")) if tl_path.is_file() else None
    summary = build_summary(load_raw(args.raw), timeline, tag=args.tag,
                            slo_p95_ms=args.slo_p95_ms, slo_error_pct=args.slo_error_pct,
                            warmup_s=args.warmup, measure_s=args.measure)
    if (args.warmup, args.measure) != (LG.WARMUP_S, LG.MEASURE_S):
        summary["warning_protocol"] = f"warmup {args.warmup:g} s / measure {args.measure:g} s (protocol: 10 / 60)"
    if args.check:
        if not out.is_file():
            raise SystemExit(f"{out} not found")
        diffs = compare(json.loads(out.read_text(encoding="utf-8")), summary)
        for d in diffs:
            print("DIFF", d)
        print("summary.json matches loadgen_raw.jsonl" if not diffs else f"{len(diffs)} differences")
        return 1 if diffs else 0
    text = json.dumps(summary, ensure_ascii=False, indent=1) + "\n"
    if args.stdout:
        print(text, end="")
        return 0
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_name(out.name + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, out)
    caps = " ".join(f"{c}={summary[c]['capacity']}" for c in CONFIGS)
    fo = summary.get("failover")
    fo_txt = (f" · failover N={fo['n_users']} errors {fo['errors_0_30']}/{fo['errors_30_40']}/{fo['errors_40_90']} "
              f"pass={fo['pass']}") if fo else ""
    print(f"wrote {out} · capacity {caps}{fo_txt}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
