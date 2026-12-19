#!/usr/bin/env python3
"""CoolerCheck · choose ``conf_threshold`` on the Validation Set and write it to train-config.json.

What it does (problem.md §3, §4, §6):
  * runs ``best.pt`` ONCE on all 486 val images, keeping every box with conf ≥ 0.10 exactly like
    ``ai/serve/server.py`` (cv2 decode ignoring EXIF orientation · ``conf=0.10-1e-7`` · ``max_det=3000``
    · conf rounded to 4 decimals · same ``imgsz`` as training, read from train-config.json).
  * ground truth = per-class box counts of the YOLO labels (``ai.common.rules.counts_from_yolo_label``).
  * for every conf_threshold 0.10, 0.15, …, 0.90 (17 values) computes ``status_agreement`` (R1–R4 + G7)
    and WAPE with ``ai/common/rules.py`` and picks the highest ``status_agreement``;
    ties → lower ``wape_total`` → lower threshold.
  * writes ``conf_threshold`` + ``conf_threshold_status: "selected …"`` (train.py keeps that value) and a
    ``conf_threshold_selection`` block into ``$RESULTS_DIR/train/train-config.json`` (atomic), plus
    ``threshold-sweep.csv`` / ``threshold-sweep.json`` next to it.
  * the Test Set is never touched: images come from the ``val`` entry of data.yaml and must match the
    ``val`` list of split.json (sha256) on a full run.
  * ``--with-baseline`` also reports baseline.pt at the chosen threshold (Baseline uses the same value).

Run on the rented box after train.py (GPU 0, ~1 min):
    python3 ai/train/pick_threshold.py

Dry run on CPU (after ``prepare_data.py --dry-run``; uses a dry-run best.pt if present, otherwise
synthetic "noisy oracle" boxes so the sweep + config writing can be checked without ultralytics):
    DATA_DIR=/tmp/hw-dry/data RESULTS_DIR=/tmp/hw-dry/results python3 ai/train/pick_threshold.py --dry-run
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import os
import random
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
APP_DIR = HERE.parents[1]
for p in (str(APP_DIR), str(HERE)):
    if p not in sys.path:
        sys.path.insert(0, p)

from ai.common.rules import (  # noqa: E402
    CLASSES, MIN_RAW_CONF, RAW_CLASS_NAMES, THRESHOLD_GRID, count_answer, counts_from_yolo_label,
    quality_metrics,
)

NONCE = "9t631h0a49mu"
SEED = int(hashlib.sha256(NONCE.encode()).hexdigest()[:8], 16)  # 912017764
EXPECTED_VAL = 486
MAX_DET = 3000  # same as ai/serve/server.py
STATUS_PREFIX = "selected"  # train.py keeps a conf_threshold whose status starts with this


def ts_utc() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def log(msg: str) -> None:
    print(f"[pick_threshold.py {ts_utc()}] {msg}", flush=True)


def die(msg: str) -> None:
    log("ERROR " + msg)
    sys.exit(1)


def atomic_write_text(path: Path, text: str) -> None:
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def label_path(img: Path) -> Path:
    parts = list(img.parts)
    for i in range(len(parts) - 1, -1, -1):
        if parts[i] == "images":
            parts[i] = "labels"
            break
    return Path(*parts).with_suffix(".txt")


# --------------------------------------------------------------------------- predictions
def predict_boxes(weights: Path, imgs: list[Path], imgsz: int, device: str, batch: int) -> list[list[dict]]:
    """Boxes with conf ≥ 0.10 per image, produced the same way as ai/serve/server.py."""
    import cv2
    import numpy as np
    from ultralytics import YOLO

    os.environ.setdefault("YOLO_OFFLINE", "true")
    model = YOLO(str(weights), task="detect")
    names = model.names
    log(f"model {weights.name} names={names} imgsz={imgsz} device={device} images={len(imgs)}")
    out: list[list[dict]] = []
    t0 = time.time()
    for i in range(0, len(imgs), batch):
        chunk = imgs[i:i + batch]
        arrays = []
        for p in chunk:
            im = cv2.imdecode(np.fromfile(str(p), dtype=np.uint8), cv2.IMREAD_COLOR | cv2.IMREAD_IGNORE_ORIENTATION)
            if im is None:
                die(f"cannot decode {p}")
            arrays.append(im)
        results = model.predict(source=arrays, device=device, imgsz=imgsz, conf=MIN_RAW_CONF - 1e-7,
                                max_det=MAX_DET, verbose=False, save=False)
        for r in results:
            boxes = []
            for x1, y1, x2, y2, conf, cls in r.boxes.data.cpu().tolist():
                if conf >= MIN_RAW_CONF:
                    boxes.append({"cls": r.names[int(cls)], "conf": round(conf, 4)})
            out.append(boxes)
        if (i // batch) % 10 == 0:
            log(f"  {min(i + batch, len(imgs))}/{len(imgs)} images ({time.time() - t0:.0f}s)")
    if len(out) != len(imgs):
        die("prediction count does not match image count")
    return out


def synthetic_boxes(truths: list[dict], seed: int) -> list[list[dict]]:
    """DRY RUN ONLY: noisy oracle – true boxes with random conf, some misses and false positives."""
    rng = random.Random(seed)
    out = []
    for t in truths:
        boxes = []
        for k in CLASSES:
            for _ in range(t[k]):
                boxes.append({"cls": RAW_CLASS_NAMES[k], "conf": round(rng.betavariate(5, 2), 4)})
            for _ in range(rng.randint(0, 3)):
                boxes.append({"cls": RAW_CLASS_NAMES[k], "conf": round(rng.uniform(0.10, 0.45), 4)})
        out.append([b for b in boxes if b["conf"] >= MIN_RAW_CONF])
    return out


# --------------------------------------------------------------------------- sweep
def sweep(boxes: list[list[dict]], truths: list[dict]) -> list[dict]:
    rows = []
    for thr in THRESHOLD_GRID:
        answers = [count_answer(b, thr) for b in boxes]
        m = quality_metrics(answers, truths)
        rows.append({"conf_threshold": thr, **m})
    return rows


def choose(rows: list[dict]) -> dict:
    def key(r):
        sa = r["status_agreement"] if r["status_agreement"] is not None else -1.0
        wt = r["wape_total"] if r["wape_total"] is not None else float("inf")
        return (-sa, wt, r["conf_threshold"])

    return sorted(rows, key=key)[0]


# --------------------------------------------------------------------------- main
def parse_args():
    ap = argparse.ArgumentParser(
        description="CoolerCheck · pick conf_threshold (0.10–0.90 step 0.05) with the highest status_agreement "
                    "on the Validation Set and write it into train-config.json",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter)
    ap.add_argument("--results-dir", default=None,
                    help="reads/writes <results-dir>/train (default $RESULTS_DIR or /root/hw/results; "
                         "--dry-run default /tmp/hw-dry/results)")
    ap.add_argument("--data", default=None,
                    help="dataset data.yaml (default: $DATA_YAML or first data.yaml under $DATA_DIR, like train.py)")
    ap.add_argument("--weights", default=None, help="checkpoint to tune (default <results>/train/weights/best.pt)")
    ap.add_argument("--imgsz", type=int, default=None,
                    help="inference size (default: image_size from train-config.json – must equal training)")
    ap.add_argument("--device", default=os.environ.get("TRAIN_DEVICE"), help="'0' (default with CUDA) or 'cpu'")
    ap.add_argument("--batch", type=int, default=16, help="images per predict() call")
    ap.add_argument("--with-baseline", action="store_true",
                    help="also score weights/baseline.pt at the chosen threshold (informational)")
    ap.add_argument("--no-write", action="store_true", help="print the sweep but do not touch train-config.json")
    ap.add_argument("--no-sha-check", action="store_true", help="skip val sha256 comparison with split.json")
    ap.add_argument("--limit", type=int, default=0, help="use only the first N val images (dry run only)")
    ap.add_argument("--dry-run", action="store_true",
                    help="CPU smoke test: allows != 486 images, uses synthetic boxes when best.pt/ultralytics "
                         "are unavailable, marks the result as dry_run")
    return ap.parse_args()


def main() -> int:
    args = parse_args()
    t0 = time.time()
    if args.limit and not args.dry_run:
        die("--limit is only allowed with --dry-run (the threshold must be chosen on all 486 val images)")
    dry_root = Path(tempfile.gettempdir()) / "hw-dry"
    if args.dry_run and not os.environ.get("DATA_DIR") and not os.environ.get("DATA_YAML") and not args.data:
        os.environ["DATA_DIR"] = str(dry_root / "data")
    import train as T  # ai/train/train.py: same data.yaml discovery and image listing as training

    results = Path(args.results_dir or os.environ.get("RESULTS_DIR")
                   or (dry_root / "results" if args.dry_run else "/root/hw/results")).expanduser().resolve()
    out = results / "train"
    cfg_path = out / "train-config.json"
    cfg = json.loads(cfg_path.read_text(encoding="utf-8")) if cfg_path.is_file() else None
    if cfg is None and not args.dry_run:
        die(f"{cfg_path} not found – run ai/train/train.py first")
    if args.dry_run and cfg is not None and not cfg.get("dry_run") and not args.no_write:
        die(f"{cfg_path} belongs to a real run; use a scratch --results-dir/$RESULTS_DIR (or --no-write) for --dry-run")
    cfg = cfg or {"dry_run": True, "image_size": args.imgsz or 320}
    imgsz = args.imgsz or cfg.get("image_size") or cfg.get("imgsz")
    if not isinstance(imgsz, int) or imgsz <= 0:
        die("imgsz unknown: pass --imgsz or fix image_size in train-config.json")
    if args.imgsz and cfg.get("image_size") not in (None, args.imgsz):
        log(f"WARNING --imgsz {args.imgsz} differs from training image_size {cfg.get('image_size')}")

    data_yaml = T.find_data_yaml(args.data)
    names, _, val_dir = T.load_dataset(data_yaml)
    imgs = T.list_images(val_dir)
    if args.limit:
        imgs = imgs[:args.limit]
    log(f"data.yaml={data_yaml} val={len(imgs)} ({val_dir})")
    if not args.dry_run and len(imgs) != EXPECTED_VAL:
        die(f"val has {len(imgs)} images, expected {EXPECTED_VAL}")

    split_path = out / "split.json"
    ids = [p.stem for p in imgs]
    if split_path.is_file():
        sp = json.loads(split_path.read_text(encoding="utf-8"))
        by_sha = {e["sha256"]: e["id"] for e in sp.get("val", [])}
        if not args.no_sha_check:
            shas = [T.sha256_file(p) for p in imgs]
            missing = [p.name for p, s in zip(imgs, shas) if s not in by_sha]
            if missing:
                msg = f"{len(missing)} val images are not in split.json val (e.g. {missing[0]})"
                if args.dry_run:
                    log("WARNING " + msg)
                else:
                    die(msg)
            ids = [by_sha.get(s, p.stem) for p, s in zip(imgs, shas)]
    elif not args.dry_run:
        die(f"{split_path} not found – run ai/train/prepare_data.py first")

    truths = [counts_from_yolo_label(label_path(p), names) for p in imgs]

    weights = Path(args.weights).expanduser().resolve() if args.weights else out / "weights" / "best.pt"
    device = args.device
    try:
        import torch

        device = device or ("0" if torch.cuda.is_available() else "cpu")
    except ImportError:
        device = device or "cpu"
    source = "model"
    try:
        if not weights.is_file():
            raise FileNotFoundError(weights)
        boxes = predict_boxes(weights, imgs, imgsz, device, args.batch)
    except (FileNotFoundError, ImportError) as e:
        if not args.dry_run:
            die(f"cannot run the model: {type(e).__name__}: {e}")
        log(f"DRY RUN: {type(e).__name__}: {e} → synthetic noisy-oracle boxes")
        boxes, source = synthetic_boxes(truths, SEED), "synthetic (dry run)"

    rows = sweep(boxes, truths)
    best = choose(rows)
    thr = best["conf_threshold"]

    print(f"\n{'conf':>5} {'status_agr':>10} {'wape_cola':>9} {'wape_fanta':>10} {'wape_sprite':>11} {'wape_total':>10}")
    for r in rows:
        mark = "  ← selected" if r is best else ""
        print(f"{r['conf_threshold']:5.2f} {r['status_agreement']!s:>10} {r['wape_cola']!s:>9} {r['wape_fanta']!s:>10} "
              f"{r['wape_sprite']!s:>11} {r['wape_total']!s:>10}{mark}")
    print()

    baseline = None
    if args.with_baseline:
        bw = weights.parent / "baseline.pt"
        if bw.is_file() and source == "model":
            bboxes = predict_boxes(bw, imgs, imgsz, device, args.batch)
            baseline = {"weights": bw.name, "sha256": T.sha256_file(bw),
                        **quality_metrics([count_answer(b, thr) for b in bboxes], truths)}
            log(f"baseline.pt @ {thr:.2f}: status_agreement={baseline['status_agreement']}")
        else:
            log("WARNING --with-baseline: baseline.pt missing or no model run; skipped")

    selection = {
        "selected_utc": ts_utc(),
        "script": "ai/train/pick_threshold.py",
        "split": "val",
        "val_images": len(imgs),
        "metric": "status_agreement (R1–R4 + G7, ai/common/rules.py)",
        "tie_break": "lower wape_total, then lower conf_threshold",
        "grid": list(THRESHOLD_GRID),
        "status_agreement": best["status_agreement"],
        "wape_total": best["wape_total"],
        "weights": weights.name if source == "model" else None,
        "weights_sha256": T.sha256_file(weights) if source == "model" else None,
        "imgsz": imgsz,
        "predict": {"conf_min": MIN_RAW_CONF, "max_det": MAX_DET, "decode": "cv2 IGNORE_ORIENTATION",
                    "conf_round": 4},
        "box_source": source,
        "dry_run": bool(args.dry_run),
    }
    if baseline:
        selection["baseline_at_threshold"] = baseline

    out.mkdir(parents=True, exist_ok=True)
    with io.StringIO() as buf:
        w = csv.DictWriter(buf, fieldnames=list(rows[0].keys()) + ["selected"], lineterminator="\n")
        w.writeheader()
        for r in rows:
            w.writerow({**r, "selected": int(r is best)})
        sweep_csv = buf.getvalue()
    sweep_doc = {"selection": selection, "rows": rows,
                 "per_image": [{"id": i, "truth": t, "answer": count_answer(b, thr), "n_boxes_ge_0.10": len(b)}
                               for i, t, b in zip(ids, truths, boxes)]}

    if args.no_write:
        log(f"--no-write: would set conf_threshold={thr:.2f} (status_agreement {best['status_agreement']})")
        return 0
    atomic_write_text(out / "threshold-sweep.csv", sweep_csv)
    atomic_write_text(out / "threshold-sweep.json", json.dumps(sweep_doc, indent=1, ensure_ascii=False) + "\n")
    # re-read right before writing so concurrent edits of other keys are not lost
    cfg = json.loads(cfg_path.read_text(encoding="utf-8")) if cfg_path.is_file() else cfg
    cfg["conf_threshold"] = thr
    cfg["conf_threshold_status"] = (f"{STATUS_PREFIX} on validation ({len(imgs)} images) by ai/train/pick_threshold.py: "
                                    f"max status_agreement {best['status_agreement']} over 0.10–0.90 step 0.05")
    cfg["conf_threshold_selection"] = selection
    atomic_write_text(cfg_path, json.dumps(cfg, indent=2, ensure_ascii=False) + "\n")
    log(f"conf_threshold={thr:.2f} status_agreement={best['status_agreement']} wape_total={best['wape_total']} "
        f"→ {cfg_path} · threshold-sweep.csv/json ({time.time() - t0:.1f}s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
