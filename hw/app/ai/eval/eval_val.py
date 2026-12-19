#!/usr/bin/env python3
"""CoolerCheck · M3 (phase ``eval``) · baseline + trained on the own Validation Set through NGINX.

  * val images = the ``val`` entry of data.yaml (found like train.py: ``--data`` / $DATA_YAML / first data.yaml
    under $DATA_DIR) and must match the ``val`` list of ``$RESULTS_DIR/train/split.json`` by sha256
    (id = split.json id = image file stem). The Test Set is never read.
  * truth = per-class box counts of the YOLO label (``ai.common.rules.counts_from_yolo_label``, class by NAME).
  * sends every val image once per model through NGINX http://127.0.0.1:8080/v1/detect (README-final: M3 and
    C2 go through NGINX) with the same client as eval_hidden.py: 4 in flight, ORDER from the nonce over the val
    ids, no retries, timeout 60 s, request_id / x_upstream from the response headers.
  * writes ``$RESULTS_DIR/train/val_predictions.jsonl`` – baseline lines first, then trained – in the
    predictions.jsonl schema plus ``truth`` ({cola, fanta, sprite}) on every line, and
    ``$RESULTS_DIR/train/val-metrics.json`` (status_agreement + WAPE per model, ai/eval/compute_metrics.py)
    for COMPARE.md.

Rented box (``echo eval > ~/hw/PHASE`` · c3 + NGINX up · after pick_threshold.py):
    export AI_API_KEY=...
    python3 ai/eval/eval_val.py

CPU dry run (uses the prepare_data.py --dry-run dataset under /tmp/hw-dry/data, or makes one; mock NGINX):
    python3 ai/eval/eval_val.py --dry-run
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
APP_DIR = HERE.parents[1]
for _p in (str(HERE), str(APP_DIR / "ai" / "train")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import evalcore as E  # noqa: E402
import compute_metrics as CM  # noqa: E402
from ai.common.rules import counts_from_yolo_label  # noqa: E402

PROG = "eval_val.py"
EXPECTED_VAL = 486
OUT_NAME = "val_predictions.jsonl"


def parse_args(argv=None):
    ap = argparse.ArgumentParser(
        description="CoolerCheck M3: baseline + trained on the Validation Set via NGINX (4 concurrent) → "
                    "results/train/val_predictions.jsonl (with truth) + val-metrics.json",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter)
    ap.add_argument("--data", default=None, help="data.yaml (default $DATA_YAML or first data.yaml under $DATA_DIR)")
    ap.add_argument("--results-dir", default=None,
                    help="reads split.json / writes <results-dir>/train (default $RESULTS_DIR or $HW_ROOT/results; "
                         "--dry-run: /tmp/hw-dry/results)")
    ap.add_argument("--model", choices=("both", "baseline", "trained"), default="both")
    ap.add_argument("--url", default=os.getenv("EVAL_URL", E.DEFAULT_URL))
    ap.add_argument("--tag", default=os.getenv("STUDENT_TAG", E.TAG))
    ap.add_argument("--nonce", default=os.getenv("NONCE", E.NONCE))
    ap.add_argument("--timeout", type=float, default=E.TIMEOUT_S)
    ap.add_argument("--force", action="store_true", help="overwrite an existing val_predictions.jsonl")
    ap.add_argument("--no-sha-check", action="store_true", help="skip sha256 comparison with split.json")
    ap.add_argument("--phase-file", default=os.getenv("PHASE_FILE", str(E.HW_ROOT / "PHASE")))
    ap.add_argument("--allow-non-local", action="store_true", help="local testing only")
    ap.add_argument("--limit", type=int, default=0, help="first N val images only (dry run only)")
    ap.add_argument("--dry-run", action="store_true",
                    help="CPU smoke test with a loopback mock NGINX; allows != 486 images; writes under /tmp/hw-dry")
    return ap.parse_args(argv)


def dry_dataset() -> None:
    """Point DATA_DIR at /tmp/hw-dry/data and create the prepare_data.py synthetic dataset if none exists."""
    data_dir = Path(os.environ.setdefault("DATA_DIR", str(E.DRY_ROOT / "data")))
    if not list(data_dir.glob("**/data.yaml")):
        import prepare_data as P  # ai/train/prepare_data.py (F1)

        P.make_dry_dataset(data_dir / "soda-bottles-4-dryrun", {"train": 4, "val": 12, "test": 2})
        E.log(PROG, f"DRY RUN: synthetic dataset in {data_dir}")


def main(argv=None) -> int:
    args = parse_args(argv)
    if args.limit and not args.dry_run:
        raise SystemExit("--limit is only allowed with --dry-run (M3 uses all 486 val images)")
    if args.dry_run and not (args.data or os.environ.get("DATA_YAML")):
        dry_dataset()
    import train as T  # ai/train/train.py: same data.yaml discovery / image listing as training
    import prepare_data as P

    results = E.results_dir(args.results_dir, args.dry_run)
    out_dir = results / "train"
    out = out_dir / OUT_NAME
    models = list(E.MODELS) if args.model == "both" else [args.model]
    if out.exists() and not (args.force or args.dry_run):
        raise SystemExit(f"{out} exists; use --force to send the val set again")

    if not args.dry_run:
        E.check_url(args.url, args.allow_non_local)
        api_key = os.getenv("AI_API_KEY", "")
        if not api_key:
            raise SystemExit("set AI_API_KEY in the environment (NGINX answers 401 without it)")
        phase = E.read_phase(args.phase_file)
        if phase != "eval":
            E.log(PROG, f"WARNING phase is {phase!r}; README-final runs M3 in phase 'eval'")
    else:
        api_key = "dry-run-key"

    data_yaml = T.find_data_yaml(args.data)
    names, _, val_dir = T.load_dataset(data_yaml)
    imgs = T.list_images(val_dir)
    if args.limit:
        imgs = imgs[:args.limit]
    E.log(PROG, f"data.yaml={data_yaml} val={len(imgs)} ({val_dir})")
    if not args.dry_run and len(imgs) != EXPECTED_VAL:
        raise SystemExit(f"val has {len(imgs)} images, expected {EXPECTED_VAL}")

    # ids + sha256 from split.json (id = stem; the sha256 proves it is the frozen val split)
    shas = {p: T.sha256_file(p) for p in imgs}
    split_path = out_dir / "split.json"
    if split_path.is_file():
        by_sha = {e["sha256"]: e["id"] for e in json.loads(split_path.read_text(encoding="utf-8")).get("val", [])}
        missing = [p.name for p in imgs if shas[p] not in by_sha]
        if missing and not args.no_sha_check:
            msg = f"{len(missing)} val images are not in split.json val (e.g. {missing[0]})"
            if not args.dry_run:
                raise SystemExit(msg)
            E.log(PROG, "WARNING " + msg)
        ids = {p: by_sha.get(shas[p], p.stem) for p in imgs}
    elif args.dry_run:
        ids = {p: p.stem for p in imgs}
    else:
        raise SystemExit(f"{split_path} not found – run ai/train/prepare_data.py first")
    if len(set(ids.values())) != len(ids):
        raise SystemExit("duplicate val ids")

    by_id = {ids[p]: p for p in imgs}
    truths = {ids[p]: counts_from_yolo_label(P.label_path(p), names) for p in imgs}
    order = E.compute_order(list(by_id), args.nonce)

    def items(model: str):
        out = []
        for i in order:
            p = by_id[i]
            row = {"id": p.stem, "sha256": shas[p]}  # loadgen.prepare_bodies looks the file up by stem
            make = E.body_factory(p.parent, row, model, not args.no_sha_check)
            if i != p.stem:  # split id differs from the file stem: keep the split id in the body
                make = _rename(make, p.stem, i)
            out.append((i, make))
        return out

    def run(url: str) -> list[dict]:
        allrecs = []
        for model in models:
            step = max(1, len(order) // 10)

            def progress(done, total, rec, model=model):
                if done % step == 0 or done == total:
                    E.log(PROG, f"[{model}] {done}/{total} status={rec['status']} upstream={rec['x_upstream']}")

            recs = E.run_items(items(model), url=url, api_key=api_key, model=model, tag=args.tag,
                               truths=truths, timeout_s=args.timeout, progress=progress)
            rep = E.run_report(recs)
            E.log(PROG, f"[{model}] ok={rep['ok']} errors={rep['errors']} gpu0={rep['gpu0_pct']}% "
                        f"gpu1={rep['gpu1_pct']}% conf_threshold={rep['conf_thresholds']}")
            allrecs += recs
        return allrecs

    if args.dry_run:
        with E.MockNginx(api_key, truths=truths, log_dir=results / "serving", tag=args.tag) as mock:
            E.log(PROG, f"DRY RUN: mock NGINX at {mock.url} (not a graded run)")
            recs = run(mock.url)
    else:
        recs = run(args.url)
    E.atomic_write_lines(out, recs)

    rep = CM.run([out], manifest=None, truth_path=None, tag=args.tag)
    fr = rep["files"][str(out)]
    metrics = {"tag": args.tag, "val_images": len(order), "data_yaml": str(data_yaml), "dry_run": args.dry_run,
               "models": {m: r["metrics"] for m, r in fr["models"].items()},
               "checks": {m: {k: r[k] for k in ("lines", "null_answers", "issues", "issue_examples")}
                          for m, r in fr["models"].items()},
               "comparison": rep.get("comparison")}
    (out_dir / "val-metrics.json").write_text(json.dumps(metrics, ensure_ascii=False, indent=1) + "\n",
                                              encoding="utf-8")
    CM.print_report(rep)
    E.log(PROG, f"wrote {out} ({len(recs)} lines) and {out_dir / 'val-metrics.json'}")
    return 0


def _rename(make, stem: str, new_id: str):
    def wrapped() -> bytes:
        body = json.loads(make())
        body["item_id"] = new_id
        return json.dumps(body, separators=(",", ":")).encode()
    return wrapped


if __name__ == "__main__":
    sys.exit(main())
