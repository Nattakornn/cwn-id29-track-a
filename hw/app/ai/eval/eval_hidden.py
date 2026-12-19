#!/usr/bin/env python3
"""CoolerCheck · C2 (phase ``eval``) · quality run on the hidden eval set through NGINX.

README-final "การวัดคุณภาพบนชุดวัดผลลับ" (track A · hw-29a-9t631h · nonce 9t631h0a49mu):
  * reads ``hidden_eval/manifest.csv`` (id, sha256) and the images ``hidden_eval/<id>.<jpg|png>``
    (sha256 checked), ORDER = sorted(ids, key=sha256(f"{NONCE}:{id}")) – same ``compute_order`` as loadgen.
  * 2 rounds, Baseline first: ``model=baseline`` → ``$RESULTS_DIR/quality/baseline_predictions.jsonl``,
    ``model=trained`` → ``$RESULTS_DIR/quality/predictions.jsonl``. Both rounds hit the same workers, so
    imgsz and conf_threshold (train-config.json) are identical.
  * every item is sent exactly ONCE to http://127.0.0.1:8080/v1/detect (NGINX of configuration 3, never an
    upstream port), 4 requests in flight, dispatched in ORDER, no retries, timeout 60 s.
  * one JSON line per manifest id (schema "predictions.jsonl"): tag · id · model · request_id / x_upstream
    copied from the X-Request-Id / X-Upstream headers · t_send / t_recv (UTC ms) · status (0 = no
    connection / timeout) · raw {boxes (all conf ≥ 0.10), conf_threshold, imgsz} · answer = per-class count of
    boxes with conf ≥ conf_threshold (ai/common/rules.count_answer) · error. Failures keep their line with
    ``answer: null`` and an ``error`` (counted as wrong, never dropped, never re-sent).
  * copies manifest.csv to ``$RESULTS_DIR/quality/manifest.csv`` (commit that, never the images).
  * refuses to overwrite an existing output (a second run would re-send items) unless ``--force``.

Rented box (``echo eval > ~/hw/PHASE`` · c3 started and NGINX on :8080):
    export AI_API_KEY=...                         # never hard-code the key
    python3 ai/eval/eval_hidden.py                # both rounds, ~1–2 min
    python3 ai/eval/compute_metrics.py /root/hw/results/quality/*predictions.jsonl

CPU dry run (synthetic hidden set + loopback mock NGINX, writes under /tmp/hw-dry):
    python3 ai/eval/eval_hidden.py --dry-run
"""
from __future__ import annotations

import argparse
import os
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import evalcore as E  # noqa: E402

PROG = "eval_hidden.py"
OUT_NAMES = {"baseline": "baseline_predictions.jsonl", "trained": "predictions.jsonl"}


def parse_args(argv=None):
    ap = argparse.ArgumentParser(
        description="CoolerCheck C2: send every hidden_eval item once through NGINX (4 concurrent, ORDER from "
                    "the nonce) for baseline and trained → results/quality/{baseline_predictions,predictions}.jsonl",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter)
    ap.add_argument("--model", choices=("both", "baseline", "trained"), default="both",
                    help="round(s) to run; 'both' = baseline then trained")
    ap.add_argument("--url", default=os.getenv("EVAL_URL", E.DEFAULT_URL), help="NGINX endpoint")
    ap.add_argument("--hidden-dir", default=os.getenv("HIDDEN_DIR"),
                    help="folder with the hidden images + manifest.csv (default $HIDDEN_DIR or $HW_ROOT/hidden_eval; "
                         "--dry-run: /tmp/hw-dry/hidden_eval)")
    ap.add_argument("--manifest", default=None, help="default <hidden-dir>/manifest.csv")
    ap.add_argument("--results-dir", default=None,
                    help="writes <results-dir>/quality (default $RESULTS_DIR or $HW_ROOT/results; "
                         "--dry-run: /tmp/hw-dry/results)")
    ap.add_argument("--tag", default=os.getenv("STUDENT_TAG", E.TAG))
    ap.add_argument("--nonce", default=os.getenv("NONCE", E.NONCE))
    ap.add_argument("--timeout", type=float, default=E.TIMEOUT_S, help="per request (s)")
    ap.add_argument("--force", action="store_true", help="overwrite existing output (re-sends every item)")
    ap.add_argument("--no-sha-check", action="store_true", help="skip image sha256 vs manifest")
    ap.add_argument("--phase-file", default=os.getenv("PHASE_FILE", str(E.HW_ROOT / "PHASE")))
    ap.add_argument("--allow-non-local", action="store_true",
                    help="local testing only; the graded run must use http://127.0.0.1:8080")
    ap.add_argument("--dry-run", action="store_true",
                    help="CPU smoke test: synthetic hidden set + loopback mock NGINX, outputs under /tmp/hw-dry")
    ap.add_argument("--dry-items", type=int, default=24, help="synthetic items for --dry-run")
    return ap.parse_args(argv)


def main(argv=None) -> int:
    args = parse_args(argv)
    results = E.results_dir(args.results_dir, args.dry_run)
    out_dir = results / "quality"
    models = list(E.MODELS) if args.model == "both" else [args.model]

    if args.dry_run:
        hidden = Path(args.hidden_dir or E.DRY_ROOT / "hidden_eval").expanduser().resolve()
        if hidden == (E.HW_ROOT / "hidden_eval").resolve():
            raise SystemExit("--dry-run must not touch the real hidden_eval/")
        truth_csv = hidden.parent / "hidden_truth.dry.csv"
        E.make_dry_hidden(hidden, truth_csv, args.dry_items, seed=912017764)
        api_key = "dry-run-key"
    else:
        hidden = Path(args.hidden_dir or E.HW_ROOT / "hidden_eval").expanduser().resolve()
        E.check_url(args.url, args.allow_non_local)
        api_key = os.getenv("AI_API_KEY", "")
        if not api_key:
            raise SystemExit("set AI_API_KEY in the environment (NGINX answers 401 without it)")
        phase = E.read_phase(args.phase_file)
        if phase != "eval":
            E.log(PROG, f"WARNING phase is {phase!r}; README-final runs C2 in phase 'eval'")
    if args.tag != E.TAG:
        E.log(PROG, f"WARNING tag {args.tag!r} differs from {E.TAG!r}")

    manifest_path = Path(args.manifest) if args.manifest else hidden / "manifest.csv"
    manifest = E.LG.read_manifest(manifest_path)
    rows = {r["id"]: r for r in manifest}
    order = E.compute_order(list(rows), args.nonce)
    E.log(PROG, f"{len(order)} items · ORDER[:3]={order[:3]} · models={models} · concurrency={E.CONCURRENCY}")

    outs = {m: out_dir / OUT_NAMES[m] for m in models}
    exists = [str(p) for p in outs.values() if p.exists()]
    if exists and not (args.force or args.dry_run):
        raise SystemExit(f"{exists} already exist; each item is sent once (README-final: ห้ามส่งซ้ำ). "
                         "Use --force only if the earlier run is void.")
    out_dir.mkdir(parents=True, exist_ok=True)
    if manifest_path.resolve() != (out_dir / "manifest.csv").resolve():
        shutil.copyfile(manifest_path, out_dir / "manifest.csv")

    def run(url: str) -> int:
        bad = 0
        for model in models:
            items = [(i, E.body_factory(hidden, rows[i], model, not args.no_sha_check)) for i in order]
            step = max(1, len(items) // 10)

            def progress(done, total, rec, model=model):
                if done % step == 0 or done == total:
                    E.log(PROG, f"[{model}] {done}/{total} last={rec['id']} status={rec['status']} "
                                f"upstream={rec['x_upstream']}")

            recs = E.run_items(items, url=url, api_key=api_key, model=model, tag=args.tag,
                               timeout_s=args.timeout, progress=progress)
            E.atomic_write_lines(outs[model], recs)
            rep = E.run_report(recs)
            E.log(PROG, f"[{model}] wrote {outs[model]} · ok={rep['ok']} errors={rep['errors']} "
                        f"gpu0={rep['gpu0_pct']}% gpu1={rep['gpu1_pct']}% conf_threshold={rep['conf_thresholds']}")
            if rep["missing_request_id"]:
                E.log(PROG, f"[{model}] WARNING {rep['missing_request_id']} lines without a 32-hex X-Request-Id")
            if min(rep["gpu0_pct"], rep["gpu1_pct"]) < 20:
                E.log(PROG, f"[{model}] WARNING a GPU group got < 20 % of the requests (hw_checker K8)")
            if len(rep["conf_thresholds"]) > 1:
                E.log(PROG, f"[{model}] WARNING more than one conf_threshold seen: {rep['conf_thresholds']}")
            bad += rep["errors"]
        return bad

    if args.dry_run:
        with E.MockNginx(api_key, truths=E.read_truth_csv(truth_csv), log_dir=results / "serving",
                         tag=args.tag) as mock:
            E.log(PROG, f"DRY RUN: mock NGINX at {mock.url} (not a graded run)")
            bad = run(mock.url)
        E.log(PROG, f"dry truth: {truth_csv} → python3 ai/eval/compute_metrics.py {out_dir}/*predictions.jsonl "
                    f"--truth {truth_csv}")
    else:
        bad = run(args.url)
    if bad:
        E.log(PROG, f"{bad} lines have answer=null (kept, counted as wrong; do not re-send)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
