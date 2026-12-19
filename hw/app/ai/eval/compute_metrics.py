#!/usr/bin/env python3
"""CoolerCheck · problem.md §6 metrics + schema check for predictions files (stdlib only).

Inputs: one or more of ``baseline_predictions.jsonl`` · ``predictions.jsonl`` · ``val_predictions.jsonl``
(a file may hold both models, like val_predictions.jsonl). For every (file, model):

  * schema check (README-final "schema ของ predictions.jsonl", hw_checker K9 style): field types, tag,
    32-hex request_id, upstream 127.0.0.1:81xx/82xx, ISO ms timestamps, raw boxes with conf ≥ 0.10,
    one conf_threshold, ``answer`` recomputed from ``raw`` (conf ≥ conf_threshold) must match,
    conf not constant, ids unique and complete against ``manifest.csv`` (or the ids of split.json val).
  * metrics with ai/common/rules.py (same code as pick_threshold.py / the web):
    ``status_agreement`` (R1–R4 + G7) · ``wape_cola`` · ``wape_fanta`` · ``wape_sprite`` · ``wape_total``,
    rounded half-up to 1 decimal. Missing ids and ``answer: null`` count as wrong with all counts 0.
  * truth: the inline ``truth`` field (val_predictions.jsonl) or ``--truth`` (answer key of the hidden set:
    CSV ``id,cola,fanta,sprite`` (``coca-cola`` accepted) · JSONL / JSON with ``id`` + counts or ``truth``/
    ``answer`` object · JSON ``{id: counts}``). Without truth only the checks are reported.
  * baseline vs trained: ``delta_status_agreement`` (problem.md §7 asks ≥ 5.0; target trained ≥ 80.0).

    python3 ai/eval/compute_metrics.py /root/hw/results/train/val_predictions.jsonl
    python3 ai/eval/compute_metrics.py /root/hw/results/quality/baseline_predictions.jsonl \\
        /root/hw/results/quality/predictions.jsonl --truth hidden_truth.csv --json-out metrics.json

Exit 0 when every file passes the checks (``--strict``: exit 1 otherwise).
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Any, Mapping

APP_DIR = Path(__file__).resolve().parents[2]
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

from ai.common.rules import (  # noqa: E402
    CLASSES, MIN_RAW_CONF, class_key, count_answer, normalize_counts, quality_metrics,
)

TAG = "hw-29a-9t631h"
REQUEST_ID_RE = re.compile(r"^[0-9a-f]{32}$")
UPSTREAM_RE = re.compile(r"^127\.0\.0\.1:(81|82)0[1-4]$")
ISO_RE = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$")
REQUIRED = ("tag", "id", "model", "request_id", "x_upstream", "t_send", "t_recv", "status", "raw",
            "answer", "error")
TARGET_SA = 80.0
TARGET_DELTA = 5.0


# --------------------------------------------------------------------------- loading

def load_jsonl(path: Path) -> tuple[list[dict], list[str]]:
    recs, issues = [], []
    with path.open(encoding="utf-8") as fh:
        for n, line in enumerate(fh, 1):
            if not line.strip():
                continue
            try:
                obj = json.loads(line)
            except ValueError as exc:
                issues.append(f"line {n}: not JSON ({exc})")
                continue
            if not isinstance(obj, dict):
                issues.append(f"line {n}: not an object")
                continue
            obj["_line"] = n
            recs.append(obj)
    return recs, issues


def read_ids_csv(path: Path) -> list[str]:
    with path.open(newline="", encoding="utf-8") as fh:
        return [(r.get("id") or "").strip() for r in csv.DictReader(fh)]


def _counts_from(obj: Mapping[str, Any]) -> dict[str, int]:
    for k in ("truth", "answer", "counts"):
        if isinstance(obj.get(k), Mapping):
            obj = obj[k]
            break
    out = {c: 0 for c in CLASSES}
    for k, v in obj.items():
        key = class_key(k)
        if key is not None and v not in (None, ""):
            out[key] = int(float(v))
    return out


def load_truth(path: Path) -> dict[str, dict[str, int]]:
    """Answer key → {id: {cola, fanta, sprite}} (CSV / JSONL / JSON; see module doc)."""
    text = path.read_text(encoding="utf-8")
    if path.suffix.lower() == ".csv":
        rows = list(csv.DictReader(text.splitlines()))
        return {r["id"].strip(): _counts_from(r) for r in rows}
    try:
        doc = json.loads(text)
    except ValueError:
        doc = [json.loads(line) for line in text.splitlines() if line.strip()]
    if isinstance(doc, dict) and not {"id"} & set(doc):
        return {str(k): _counts_from(v) for k, v in doc.items()}
    if isinstance(doc, dict):
        doc = [doc]
    return {str(r["id"]): _counts_from(r) for r in doc}


# --------------------------------------------------------------------------- checks

def _iso_ok(v: Any) -> bool:
    if not isinstance(v, str) or not ISO_RE.match(v):
        return False
    try:
        datetime.strptime(v, "%Y-%m-%dT%H:%M:%S.%fZ")
        return True
    except ValueError:
        return False


def check_record(r: dict, tag: str) -> list[str]:
    """Schema issues of one line (empty list = fine)."""
    issues = [f"missing field {k!r}" for k in REQUIRED if k not in r]
    if issues:
        return issues
    if r["tag"] != tag:
        issues.append(f"tag {r['tag']!r} != {tag!r}")
    if not isinstance(r["id"], str) or not r["id"]:
        issues.append("id is not a non-empty string")
    if r["model"] not in ("baseline", "trained"):
        issues.append(f"model {r['model']!r}")
    if not (isinstance(r["request_id"], str) and REQUEST_ID_RE.match(r["request_id"])):
        issues.append(f"request_id {r['request_id']!r} is not 32 hex chars")
    xu = r["x_upstream"]
    if not (isinstance(xu, str) and xu and all(UPSTREAM_RE.match(a.strip()) for a in xu.split(","))):
        issues.append(f"x_upstream {xu!r} is not 127.0.0.1:81xx/82xx")
    for k in ("t_send", "t_recv"):
        if not _iso_ok(r[k]):
            issues.append(f"{k} {r[k]!r} is not UTC ISO 8601 with ms")
    if _iso_ok(r["t_send"]) and _iso_ok(r["t_recv"]) and r["t_recv"] < r["t_send"]:
        issues.append("t_recv before t_send")
    if not isinstance(r["status"], int) or isinstance(r["status"], bool):
        issues.append("status is not an integer")
    if not isinstance(r["raw"], dict):
        issues.append("raw is not an object")
    if r["error"] is not None and not isinstance(r["error"], str):
        issues.append("error is neither string nor null")
    ans = r["answer"]
    if ans is None:
        if not r["error"]:
            issues.append("answer is null without an error")
        return issues
    if not isinstance(ans, dict) or set(ans) != set(CLASSES) or not all(
            isinstance(ans[k], int) and not isinstance(ans[k], bool) and 0 <= ans[k] <= 999 for k in CLASSES):
        issues.append(f"answer {ans!r} is not {{cola, fanta, sprite}} integers 0–999")
    if r["status"] != 200:
        issues.append(f"answer present but status {r['status']}")
    raw = r["raw"] if isinstance(r["raw"], dict) else {}
    boxes, thr = raw.get("boxes"), raw.get("conf_threshold")
    if not isinstance(boxes, list):
        issues.append("raw.boxes missing")
    else:
        for b in boxes:
            if not (isinstance(b, dict) and class_key(b.get("cls")) and isinstance(b.get("conf"), (int, float))
                    and isinstance(b.get("xyxy"), list) and len(b["xyxy"]) == 4):
                issues.append(f"bad box {str(b)[:60]}")
                break
            if b["conf"] < MIN_RAW_CONF or b["conf"] > 1 or round(b["conf"], 4) != b["conf"]:
                issues.append(f"box conf {b['conf']} not in [0.10, 1] with 4 decimals")
                break
    if not isinstance(thr, (int, float)) or not 0.10 <= thr <= 0.90:
        issues.append(f"raw.conf_threshold {thr!r} not in 0.10–0.90")
    if not isinstance(raw.get("imgsz"), int):
        issues.append("raw.imgsz missing")
    if isinstance(boxes, list) and isinstance(thr, (int, float)) and isinstance(ans, dict):
        if count_answer(raw) != normalize_counts(ans):
            issues.append(f"answer {ans} != recount from raw {count_answer(raw)}")
    return issues


def evaluate_group(recs: list[dict], *, expected_ids: list[str] | None, truth: Mapping[str, Mapping] | None,
                   tag: str) -> dict:
    """Checks + metrics for the lines of ONE model of one file."""
    issues: list[str] = []
    for r in recs:
        for msg in check_record(r, tag):
            issues.append(f"line {r['_line']} id={r.get('id')}: {msg}")
    ids = [r.get("id") for r in recs]
    dup = sorted(i for i, c in Counter(ids).items() if c > 1)
    if dup:
        issues.append(f"{len(dup)} duplicated ids (e.g. {dup[:3]})")
    by_id = {r.get("id"): r for r in recs}
    universe = expected_ids if expected_ids is not None else list(dict.fromkeys(ids))
    missing = [i for i in universe if i not in by_id]
    extra = [i for i in by_id if expected_ids is not None and i not in set(expected_ids)]
    if missing:
        issues.append(f"{len(missing)} ids of the manifest have no line (e.g. {missing[:3]})")
    if extra:
        issues.append(f"{len(extra)} ids are not in the manifest (e.g. {extra[:3]})")
    confs = {b.get("conf") for r in recs if isinstance(r.get("raw"), dict)
             for b in (r["raw"].get("boxes") or []) if isinstance(b, dict)}
    if len(confs) <= 1 and any(r.get("answer") is not None for r in recs):
        issues.append("conf is constant over the whole file")
    thrs = sorted({r["raw"].get("conf_threshold") for r in recs
                   if isinstance(r.get("raw"), dict) and r.get("answer") is not None})
    if len(thrs) > 1:
        issues.append(f"more than one conf_threshold: {thrs}")
    ups = Counter()
    for r in recs:
        last = (r.get("x_upstream") or "").split(",")[-1].strip()
        ups["gpu0" if last.startswith("127.0.0.1:81") else "gpu1" if last.startswith("127.0.0.1:82") else "none"] += 1

    out: dict[str, Any] = {
        "lines": len(recs), "expected": len(universe), "missing": len(missing), "extra": len(extra),
        "duplicates": len(dup), "null_answers": sum(1 for r in recs if r.get("answer") is None),
        "conf_threshold": thrs[0] if len(thrs) == 1 else thrs,
        "upstream_share_pct": {k: round(v * 100 / len(recs), 1) for k, v in sorted(ups.items())} if recs else {},
        "issues": len(issues), "issue_examples": issues[:10],
    }
    # truth per id: inline field first, then the answer key
    tmap: dict[str, Any] = {}
    for i in universe:
        r = by_id.get(i)
        if r is not None and isinstance(r.get("truth"), Mapping):
            tmap[i] = r["truth"]
        elif truth is not None and i in truth:
            tmap[i] = truth[i]
    out["truth_coverage"] = f"{len(tmap)}/{len(universe)}"
    if universe and len(tmap) == len(universe):
        answers = [by_id[i].get("answer") if i in by_id else None for i in universe]
        out["metrics"] = quality_metrics(answers, [tmap[i] for i in universe])
    else:
        out["metrics"] = None
        if tmap:
            out["note"] = "truth incomplete: metrics not computed (hw_checker scores all M items)"
    return out


def load_nginx_log(path: Path) -> dict[str, tuple[float, str]]:
    """nginx_access.log (format ``hw``: request_id|msec|upstream_addr|…) → {request_id: (msec, upstream)}."""
    out: dict[str, tuple[float, str]] = {}
    with path.open(encoding="utf-8", errors="replace") as fh:
        for line in fh:
            parts = line.rstrip("\n").split("|")
            if len(parts) >= 3 and REQUEST_ID_RE.match(parts[0]):
                try:
                    out[parts[0]] = (float(parts[1]), parts[2])
                except ValueError:
                    continue
    return out


def check_nginx(recs: list[dict], log: Mapping[str, tuple[float, str]]) -> list[str]:
    """K7: request_id seen by NGINX · x_upstream == $upstream_addr · |t_recv − $msec| ≤ 2.0 s."""
    issues = []
    for r in recs:
        rid = r.get("request_id")
        if not rid:
            continue
        if rid not in log:
            issues.append(f"line {r['_line']}: request_id {rid} not in nginx_access.log")
            continue
        msec, up = log[rid]
        if (r.get("x_upstream") or "") != up:
            issues.append(f"line {r['_line']}: x_upstream {r.get('x_upstream')!r} != log {up!r}")
        if _iso_ok(r.get("t_recv")):
            t = datetime.strptime(r["t_recv"].replace("Z", "+0000"), "%Y-%m-%dT%H:%M:%S.%f%z").timestamp()
            if abs(t - msec) > 2.0:
                issues.append(f"line {r['_line']}: |t_recv - msec| = {abs(t - msec):.3f} s > 2.0 s")
    return issues


def run(files: list[Path], *, manifest: Path | None, truth_path: Path | None, tag: str,
        nginx_log: Path | None = None) -> dict:
    truth = load_truth(truth_path) if truth_path else None
    nlog = load_nginx_log(nginx_log) if nginx_log else None
    report: dict[str, Any] = {"tag": tag, "files": {}}
    best: dict[str, dict] = {}
    for f in files:
        recs, parse_issues = load_jsonl(f)
        man = manifest or (f.parent / "manifest.csv" if (f.parent / "manifest.csv").is_file() else None)
        expected = read_ids_csv(man) if man else None
        groups: dict[str, list[dict]] = {}
        for r in recs:
            groups.setdefault(str(r.get("model")), []).append(r)
        fr: dict[str, Any] = {"manifest": str(man) if man else None, "parse_issues": parse_issues, "models": {}}
        for model, grp in sorted(groups.items()):
            res = evaluate_group(grp, expected_ids=expected, truth=truth, tag=tag)
            if nlog is not None:
                k7 = check_nginx(grp, nlog)
                res["nginx_log_issues"] = len(k7)
                res["issues"] += len(k7)
                res["issue_examples"] = (res["issue_examples"] + k7)[:10]
            fr["models"][model] = res
            if res["metrics"] is not None:
                best[model] = res["metrics"]
        report["files"][str(f)] = fr
    if "baseline" in best and "trained" in best:
        sa_b, sa_t = best["baseline"]["status_agreement"], best["trained"]["status_agreement"]
        if sa_b is not None and sa_t is not None:
            delta = round(sa_t - sa_b, 1)
            report["comparison"] = {
                "baseline_status_agreement": sa_b, "trained_status_agreement": sa_t,
                "delta_status_agreement": delta,
                "trained_ge_80": sa_t >= TARGET_SA, "delta_ge_5": round(delta * 10) >= TARGET_DELTA * 10,
            }
    report["ok"] = all(not fr["parse_issues"] and all(m["issues"] == 0 for m in fr["models"].values())
                       for fr in report["files"].values())
    return report


def print_report(rep: dict) -> None:
    for f, fr in rep["files"].items():
        print(f"== {f}  (manifest: {fr['manifest']})")
        for msg in fr["parse_issues"][:5]:
            print(f"   PARSE {msg}")
        for model, m in fr["models"].items():
            met = m["metrics"]
            mtxt = ("  ".join(f"{k}={v}" for k, v in met.items()) if met
                    else f"metrics: n/a (truth {m['truth_coverage']})")
            print(f"   [{model}] lines={m['lines']}/{m['expected']} missing={m['missing']} dup={m['duplicates']} "
                  f"null={m['null_answers']} thr={m['conf_threshold']} upstream%={m['upstream_share_pct']} "
                  f"issues={m['issues']}")
            print(f"   [{model}] {mtxt}")
            for msg in m["issue_examples"]:
                print(f"   [{model}] ISSUE {msg}")
    if "comparison" in rep:
        c = rep["comparison"]
        print(f"== trained {c['trained_status_agreement']} vs baseline {c['baseline_status_agreement']} → "
              f"delta {c['delta_status_agreement']} (≥ 5.0: {c['delta_ge_5']}) · trained ≥ 80.0: {c['trained_ge_80']}")
    print(f"== checks {'PASS' if rep['ok'] else 'FAIL'}")


def parse_args(argv=None):
    ap = argparse.ArgumentParser(
        description="CoolerCheck: check predictions*.jsonl against the schema/manifest and compute "
                    "status_agreement + WAPE (problem.md §6) per model",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter)
    ap.add_argument("files", nargs="+", type=Path, help="predictions jsonl file(s)")
    ap.add_argument("--manifest", type=Path, default=None,
                    help="manifest.csv with the expected ids (default: manifest.csv next to each file, if any)")
    ap.add_argument("--truth", type=Path, default=None, help="answer key (CSV/JSONL/JSON) when lines have no 'truth'")
    ap.add_argument("--nginx-log", type=Path, default=None,
                    help="also check request_id / x_upstream / time against this nginx_access.log (hw_checker K7)")
    ap.add_argument("--tag", default=TAG)
    ap.add_argument("--json-out", type=Path, default=None, help="also write the report as JSON")
    ap.add_argument("--strict", action="store_true", help="exit 1 when any check fails")
    return ap.parse_args(argv)


def main(argv=None) -> int:
    args = parse_args(argv)
    for f in args.files:
        if not f.is_file():
            raise SystemExit(f"{f} not found")
    rep = run(args.files, manifest=args.manifest, truth_path=args.truth, tag=args.tag,
              nginx_log=args.nginx_log)
    print_report(rep)
    if args.json_out:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(json.dumps(rep, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return 1 if args.strict and not rep["ok"] else 0


if __name__ == "__main__":
    sys.exit(main())
