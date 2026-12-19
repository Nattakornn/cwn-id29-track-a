#!/usr/bin/env python3
"""CoolerCheck · B09 · Fine-tune YOLO11s on roboflow-100/soda-bottles v4 (track A).

What it does (README-final.md "ระยะ M" + problem.md §2, §3, §6):
  * fine-tunes ``yolo11s.pt`` on the Training Set (1,547 images) and validates on
    the Validation Set (486 images) only; the Test Set is never passed to
    Ultralytics (a sanitized data yaml with only ``train``/``val`` is generated).
  * seed = int(sha256(NONCE)[:8], 16) = 912017764 for python/numpy/torch/Ultralytics.
  * NO ``time=`` argument (Ultralytics ignores ``epochs`` when ``time`` is set).
    Instead a planner measures epoch duration and shrinks ``epochs`` (never below
    10) so that training + final validation end before ``--max-minutes`` (50).
  * copies ``baseline.pt`` right after Ultralytics saved the epoch-3 checkpoint
    (epoch counted from 1) – same run, same imgsz.
  * writes, while running, into ``$RESULTS_DIR/train`` (default /root/hw/results):
      train-log.csv    one row per optimizer step  tag,ts_utc,step,epoch,train_loss,lr,gpu_mem_mb
      val-log.csv      one row per epoch            tag,ts_utc,epoch,step,val_loss,val_metric
      train-config.json, model-card.json, curves.png,
      weights/best.pt, weights/baseline.pt
    ``train_loss`` = box+cls+dfl of the batch that triggered the optimizer step,
    ``gpu_mem_mb`` = torch.cuda.memory_reserved() in MiB, ``val_metric`` = mAP50.
  * ``conf_threshold`` in train-config.json is a placeholder until
    ``ai/train/pick_threshold.py`` overwrites it with the value chosen on val.

Run on the rented box (phase must be ``train``):
    echo train > ~/hw/PHASE
    python3 ai/train/train.py --data /root/hw/data/soda-bottles-4/data.yaml

Dry run on CPU (writes to a scratch RESULTS_DIR, subsamples train+val):
    RESULTS_DIR=/tmp/hw-dry/results python3 ai/train/train.py \
        --data <dataset>/data.yaml --epochs 1 --fraction 0.02 --device cpu --imgsz 320
"""
from __future__ import annotations

import argparse
import csv
import glob
import hashlib
import json
import math
import os
import random
import shutil
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

NONCE = "9t631h0a49mu"
TAG_DEFAULT = "hw-29a-9t631h"
SEED = int(hashlib.sha256(NONCE.encode()).hexdigest()[:8], 16)  # 912017764
assert SEED == 912017764, SEED

EXPECTED_TRAIN = 1547
EXPECTED_VAL = 486
REQUIRED_CLASSES = ("coca-cola", "fanta", "sprite")  # names win over indices
MIN_EPOCHS = 10
BASELINE_EPOCH = 3  # 1-based
IMG_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}

TRAIN_LOG_HEADER = ["tag", "ts_utc", "step", "epoch", "train_loss", "lr", "gpu_mem_mb"]
VAL_LOG_HEADER = ["tag", "ts_utc", "epoch", "step", "val_loss", "val_metric"]


# --------------------------------------------------------------------------- utils
def ts_utc() -> str:
    """ISO-8601 UTC with milliseconds and trailing Z."""
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def sha256_file(path: Path, chunk: int = 1 << 20) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(chunk), b""):
            h.update(block)
    return h.hexdigest()


def log(msg: str) -> None:
    print(f"[train.py {ts_utc()}] {msg}", flush=True)


def atomic_write_text(path: Path, text: str) -> None:
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def atomic_copy(src: Path, dst: Path) -> None:
    tmp = dst.with_name(dst.name + ".tmp")
    shutil.copyfile(src, tmp)
    os.replace(tmp, dst)


def seed_everything(seed: int, deterministic: bool) -> None:
    os.environ["PYTHONHASHSEED"] = str(seed)
    if deterministic:
        os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
    random.seed(seed)
    import numpy as np
    import torch

    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


# --------------------------------------------------------------------------- dataset
def list_images(d: Path) -> list[Path]:
    return sorted(p for p in d.rglob("*") if p.is_file() and p.suffix.lower() in IMG_EXT)


def find_data_yaml(explicit: str | None) -> Path:
    if explicit:
        p = Path(explicit).expanduser().resolve()
        if not p.is_file():
            sys.exit(f"--data {p} not found")
        return p
    if os.environ.get("DATA_YAML"):
        return find_data_yaml(os.environ["DATA_YAML"])
    data_dir = Path(os.environ.get("DATA_DIR", "/root/hw/data")).expanduser()
    hits = sorted(glob.glob(str(data_dir / "**" / "data.yaml"), recursive=True))
    if not hits:
        sys.exit(f"no data.yaml under {data_dir}; run ai/train/prepare_data.py first or pass --data")
    return Path(hits[0]).resolve()


def resolve_split_dir(yaml_dir: Path, value, split: str) -> Path:
    """Roboflow writes paths like ``../train/images``; resolve them robustly."""
    aliases = {"train": ["train"], "val": ["valid", "val", "validation"]}[split]
    cands: list[Path] = []
    if isinstance(value, str) and value:
        v = Path(value)
        cands += [v] if v.is_absolute() else [yaml_dir / v, yaml_dir / value.lstrip("./").lstrip("/")]
        cands.append(yaml_dir / v.name if v.name != "images" else yaml_dir / v.parent.name / "images")
    for a in aliases:
        cands += [yaml_dir / a / "images", yaml_dir / a]
    for c in cands:
        c = c.resolve()
        if c.is_dir() and list_images(c):
            return c
    sys.exit(f"cannot resolve '{split}' images from data.yaml value {value!r} (looked in {yaml_dir})")


def load_dataset(data_yaml: Path):
    import yaml

    cfg = yaml.safe_load(data_yaml.read_text(encoding="utf-8"))
    names = cfg.get("names")
    if isinstance(names, dict):
        names = [names[k] for k in sorted(names, key=int)]
    if not names:
        sys.exit("data.yaml has no 'names'")
    names = [str(n) for n in names]
    missing = [c for c in REQUIRED_CLASSES if c not in [n.lower() for n in names]]
    if missing:
        log(f"WARNING class names {names} lack {missing}; serving maps by NAME, check data.yaml")
    ydir = data_yaml.parent
    train_dir = resolve_split_dir(ydir, cfg.get("train"), "train")
    val_dir = resolve_split_dir(ydir, cfg.get("val"), "val")
    return names, train_dir, val_dir


def check_split(split_json: Path, train_imgs: list[Path], val_imgs: list[Path], full: bool,
                verify_sha: bool) -> dict:
    """Make sure we train on exactly what split.json (from prepare_data.py) declares."""
    info = {"split_json": str(split_json), "checked": False}
    if not split_json.is_file():
        msg = f"{split_json} not found (prepare_data.py writes it in phase setup)"
        if full:
            sys.exit("ERROR " + msg)
        log("WARNING " + msg)
        return info
    sp = json.loads(split_json.read_text(encoding="utf-8"))
    n_tr, n_va = len(sp.get("train", [])), len(sp.get("val", []))
    info.update(split_train=n_tr, split_val=n_va, disk_train=len(train_imgs), disk_val=len(val_imgs))
    if full and (len(train_imgs), len(val_imgs)) != (EXPECTED_TRAIN, EXPECTED_VAL):
        sys.exit(f"ERROR images on disk train={len(train_imgs)} val={len(val_imgs)}, "
                 f"expected {EXPECTED_TRAIN}/{EXPECTED_VAL}")
    if (n_tr, n_va) != (len(train_imgs), len(val_imgs)):
        msg = f"split.json train/val={n_tr}/{n_va} but disk has {len(train_imgs)}/{len(val_imgs)}"
        if full:
            sys.exit("ERROR " + msg)
        log("WARNING " + msg)
    if verify_sha:
        for key, imgs in (("train", train_imgs), ("val", val_imgs)):
            want = {e["sha256"] for e in sp.get(key, []) if isinstance(e, dict) and "sha256" in e}
            have = {sha256_file(p) for p in imgs}
            if want and have != want:
                msg = f"sha256 set of {key} images differs from split.json ({len(have ^ want)} mismatches)"
                if full:
                    sys.exit("ERROR " + msg)
                log("WARNING " + msg)
        info["sha256_verified"] = True
    info["checked"] = True
    return info


def subsample(imgs: list[Path], fraction: float, seed: int, minimum: int = 4) -> list[Path]:
    if fraction >= 1.0:
        return imgs
    k = max(minimum, int(round(len(imgs) * fraction)))
    rng = random.Random(seed)
    return sorted(rng.sample(imgs, min(k, len(imgs))))


def write_sanitized_yaml(work: Path, names: list[str], train_dir: Path, val_src) -> Path:
    """Only train + val, absolute paths; the test split is deliberately absent."""
    import yaml

    out = work / "data.train-val.yaml"
    doc = {"path": str(work), "train": str(train_dir), "val": str(val_src),
           "nc": len(names), "names": {i: n for i, n in enumerate(names)}}
    out.write_text(yaml.safe_dump(doc, sort_keys=False, allow_unicode=True), encoding="utf-8")
    return out


# --------------------------------------------------------------------------- logger
class RunLogger:
    """Ultralytics callbacks → train-log.csv / val-log.csv / baseline.pt / planner."""

    def __init__(self, args, out: Path, weights: Path, t_script: float):
        self.args = args
        self.tag = args.tag
        self.out = out
        self.weights = weights
        self.t_script = t_script
        self.t_train_start: float | None = None
        self.step = 0
        self.best_epoch: int | None = None
        self.best_fitness: float | None = None
        self.baseline_saved = False
        self.epoch_times: list[float] = []
        self.val_times: list[float] = []
        self.t_epoch_start: float | None = None
        self.t_train_epoch_end: float | None = None
        self.planned_epochs = args.epochs
        self.stopped_by_budget = False
        self.in_final_eval = False
        self._steps_in_epoch: dict[int, int] = {}
        self.final_metrics: dict = {}
        self.val_rows: list[dict] = []
        self.train_rows: list[tuple[int, float, float]] = []  # step, epoch_float, loss
        self._tf = open(out / "train-log.csv", "w", newline="", encoding="utf-8", buffering=1)
        self._vf = open(out / "val-log.csv", "w", newline="", encoding="utf-8", buffering=1)
        self._tw = csv.writer(self._tf)
        self._vw = csv.writer(self._vf)
        self._tw.writerow(TRAIN_LOG_HEADER)
        self._vw.writerow(VAL_LOG_HEADER)
        self._tf.flush()
        self._vf.flush()

    # -- helpers
    @staticmethod
    def _gpu_mem_mb(trainer) -> int:
        import torch

        dev = getattr(trainer, "device", None)
        if dev is None or getattr(dev, "type", "cpu") != "cuda" or not torch.cuda.is_available():
            return 0
        return int(round(torch.cuda.memory_reserved(dev) / (1024 ** 2)))

    @staticmethod
    def _lr(trainer) -> float:
        groups = trainer.optimizer.param_groups
        # the conv-weight group carries the "real" LR; the bias group warms down from 0.1
        named = [g for g in groups if g.get("param_group") == "weight"]
        g = named[0] if named else max(groups, key=lambda g: (g.get("weight_decay", 0.0), len(g["params"])))
        return float(g["lr"])

    @staticmethod
    def _loss_sum(items) -> float:
        """box+cls+dfl of one batch · Ultralytics >=8.4 gives a dict, older versions a tensor."""
        if items is None:
            return float("nan")
        if isinstance(items, dict):
            keys = [k for k in items if any(t in k for t in ("box", "cls", "dfl"))] or list(items)
            return float(sum(float(items[k]) for k in keys))
        return float(items.detach().float()[:3].sum().item())

    def budget_s(self) -> float:
        return self.args.max_minutes * 60.0

    # -- callbacks
    def on_train_start(self, trainer):
        self.t_train_start = time.time()
        self.t_epoch_start = self.t_train_start
        original = trainer.optimizer_step

        def optimizer_step_and_log(*a, **kw):
            r = original(*a, **kw)
            self._log_step(trainer)
            return r

        trainer.optimizer_step = optimizer_step_and_log  # instance attr shadows the method
        original_final_eval = trainer.final_eval

        def final_eval_flagged(*a, **kw):
            # final_eval re-fires on_fit_epoch_end for best.pt; that is not a training epoch
            self.in_final_eval = True
            return original_final_eval(*a, **kw)

        trainer.final_eval = final_eval_flagged
        log(f"training started · train batches/epoch={len(trainer.train_loader)} "
            f"accumulate={getattr(trainer, 'accumulate', '?')} device={trainer.device}")

    def _log_step(self, trainer):
        self.step += 1
        try:
            loss = self._loss_sum(getattr(trainer, "loss_items", None))
        except Exception:  # pragma: no cover
            loss = float("nan")
        epoch = int(trainer.epoch) + 1
        self._tw.writerow([self.tag, ts_utc(), self.step, epoch, f"{loss:.6f}",
                           f"{self._lr(trainer):.8g}", self._gpu_mem_mb(trainer)])
        # x position for curves.png: epoch index + fraction of this epoch's expected steps
        self._steps_in_epoch[trainer.epoch] = self._steps_in_epoch.get(trainer.epoch, 0) + 1
        per_epoch = max(1, len(trainer.train_loader) // max(1, int(getattr(trainer, "accumulate", 1))))
        frac = min(1.0, self._steps_in_epoch[trainer.epoch] / per_epoch)
        self.train_rows.append((self.step, trainer.epoch + frac, loss))

    def on_train_epoch_start(self, trainer):
        self.t_epoch_start = time.time()

    def on_train_epoch_end(self, trainer):
        self.t_train_epoch_end = time.time()

    def on_model_save(self, trainer):
        epoch = int(trainer.epoch) + 1
        if epoch == BASELINE_EPOCH and not self.baseline_saved:
            last = Path(trainer.last)
            if last.is_file():
                tmp = self.weights / "baseline.pt.part"
                shutil.copyfile(last, tmp)
                try:  # drop optimizer state → loadable, smaller release asset
                    from ultralytics.utils.torch_utils import strip_optimizer

                    strip_optimizer(str(tmp))
                except Exception as e:  # keep full checkpoint if stripping fails
                    log(f"WARNING strip_optimizer(baseline) failed: {e}")
                os.replace(tmp, self.weights / "baseline.pt")
                self.baseline_saved = True
                log(f"baseline.pt saved from epoch {epoch} checkpoint ({last})")
            else:
                log(f"WARNING epoch {epoch} saved but {last} missing; baseline not copied")

    @staticmethod
    def _val_loss(m: dict) -> float:
        keys = [k for k in m if k.startswith("val/") and any(t in k for t in ("box", "cls", "dfl"))]
        return float(sum(float(m[k]) for k in keys)) if keys else float("nan")

    def on_fit_epoch_end(self, trainer):
        now = time.time()
        m = dict(trainer.metrics or {})
        if self.in_final_eval:
            self.final_metrics = {k: float(v) for k, v in m.items() if isinstance(v, (int, float))}
            log(f"final validation of best.pt: mAP50={m.get('metrics/mAP50(B)')}")
            return
        epoch = int(trainer.epoch) + 1
        val_loss = self._val_loss(m)
        map50 = float(m.get("metrics/mAP50(B)", float("nan")))
        map5095 = float(m.get("metrics/mAP50-95(B)", float("nan")))
        self._vw.writerow([self.tag, ts_utc(), epoch, self.step, f"{val_loss:.6f}", f"{map50:.6f}"])
        self.val_rows.append({"epoch": epoch, "step": self.step, "val_loss": val_loss,
                              "map50": map50, "map50_95": map5095})
        fit = getattr(trainer, "fitness", None)
        bf = getattr(trainer, "best_fitness", None)
        if fit is not None and bf is not None and float(fit) >= float(bf):
            self.best_epoch, self.best_fitness = epoch, float(fit)
        if self.t_epoch_start is not None:
            self.epoch_times.append(now - self.t_epoch_start)
        if self.t_train_epoch_end is not None:
            self.val_times.append(now - self.t_train_epoch_end)
        log(f"epoch {epoch}/{trainer.epochs} val_loss={val_loss:.4f} mAP50={map50:.4f} "
            f"mAP50-95={map5095:.4f} step={self.step} elapsed={(now - self.t_script) / 60:.1f}min")
        try:
            draw_curves(self.out / "curves.png", self.train_rows, self.val_rows, self.best_epoch)
        except Exception as e:  # plotting must never kill training
            log(f"WARNING curves.png: {e}")
        self._plan(trainer, epoch, now)

    def _plan(self, trainer, epoch: int, now: float):
        """Shrink the epoch count so train + final val end before the budget (no time=)."""
        if trainer.stop or not self.epoch_times:
            return
        recent = self.epoch_times[-3:]
        per_epoch = max(sum(recent) / len(recent), max(recent) * 0.9)
        final_val = (max(self.val_times) if self.val_times else per_epoch) * 1.5
        safety = self.args.safety_seconds
        elapsed = now - self.t_script
        left = self.budget_s() - elapsed - final_val - safety
        affordable = epoch + max(0, math.floor(left / per_epoch))
        floor_epochs = min(MIN_EPOCHS, self.args.epochs)
        new_epochs = max(floor_epochs, min(trainer.epochs, affordable))
        if new_epochs < trainer.epochs:
            log(f"time planner: {per_epoch:.1f}s/epoch, budget {self.args.max_minutes}min → "
                f"epochs {trainer.epochs} → {new_epochs}")
            if affordable < floor_epochs:
                log(f"WARNING even {floor_epochs} epochs will not fit the budget; lower --imgsz/--batch")
            trainer.epochs = trainer.args.epochs = new_epochs
            self.planned_epochs = new_epochs
            self.stopped_by_budget = True
            # rebuild LR schedule for the new length (same as Ultralytics' own time= logic);
            # the close_mosaic gate (epoch >= epochs - close_mosaic) follows trainer.epochs by itself
            try:
                trainer._setup_scheduler()
                trainer.scheduler.last_epoch = trainer.epoch
            except Exception as e:
                log(f"WARNING scheduler rebuild failed: {e}")
            if epoch >= new_epochs:
                trainer.stop = True
        # hard guard: never start an epoch that cannot finish
        if epoch >= floor_epochs and elapsed + per_epoch + final_val + safety > self.budget_s():
            trainer.stop = True
            self.stopped_by_budget = True
            log("time guard: stopping after this epoch")

    def close(self):
        for f in (self._tf, self._vf):
            try:
                f.flush()
                f.close()
            except Exception:
                pass


# --------------------------------------------------------------------------- plot
def draw_curves(path: Path, train_rows, val_rows, best_epoch) -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    surface, ink, ink2, grid = "#fcfcfb", "#1f1f1e", "#5f5e58", "#e6e5e0"
    blue, orange = "#2a78d6", "#eb6834"
    fig, axes = plt.subplots(1, 2, figsize=(12, 4.2), dpi=110, facecolor=surface)
    for ax in axes:
        ax.set_facecolor(surface)
        ax.grid(True, color=grid, linewidth=0.8)
        ax.set_axisbelow(True)
        for s in ("top", "right"):
            ax.spines[s].set_visible(False)
        for s in ("left", "bottom"):
            ax.spines[s].set_color(grid)
        ax.tick_params(colors=ink2, labelsize=9)

    ax = axes[0]
    if train_rows:
        xs = [r[1] for r in train_rows]
        ys = [r[2] for r in train_rows]
        ax.plot(xs, ys, color=blue, linewidth=0.8, alpha=0.35)
        k = max(1, len(ys) // 50)
        sm = [sum(ys[max(0, i - k + 1): i + 1]) / len(ys[max(0, i - k + 1): i + 1]) for i in range(len(ys))]
        ax.plot(xs, sm, color=blue, linewidth=2, label="train loss (per step, smoothed)")
    if val_rows:
        ax.plot([r["epoch"] for r in val_rows], [r["val_loss"] for r in val_rows], color=orange,
                linewidth=2, marker="o", markersize=5, markeredgecolor=surface, label="val loss (per epoch)")
    ax.set_title("Loss = box + cls + dfl", color=ink, fontsize=11, loc="left")
    ax.set_xlabel("epoch", color=ink2, fontsize=9)
    ax.legend(frameon=False, fontsize=9, labelcolor=ink)

    ax = axes[1]
    if val_rows:
        ep = [r["epoch"] for r in val_rows]
        mp = [r["map50"] for r in val_rows]
        ax.plot(ep, mp, color=blue, linewidth=2, marker="o", markersize=5, markeredgecolor=surface)
        for e, lab in ((BASELINE_EPOCH, "baseline (epoch 3)"), (best_epoch, "best")):
            if e is not None and e in ep:
                v = mp[ep.index(e)]
                ax.annotate(f"{lab}: {v:.3f}", (e, v), textcoords="offset points", xytext=(6, -14),
                            fontsize=9, color=ink)
    ax.set_title("Validation mAP50", color=ink, fontsize=11, loc="left")
    ax.set_xlabel("epoch", color=ink2, fontsize=9)
    ax.set_ylim(0, 1)
    fig.suptitle(f"{TAG_DEFAULT} · YOLO11s fine-tune · soda-bottles v4", color=ink2, fontsize=9, x=0.01,
                 ha="left")
    fig.tight_layout()
    tmp = path.with_name(path.name + ".tmp.png")
    fig.savefig(tmp, facecolor=surface)
    plt.close(fig)
    os.replace(tmp, path)


# --------------------------------------------------------------------------- main
def parse_args():
    ap = argparse.ArgumentParser(description="CoolerCheck B09 · YOLO11s fine-tune with evidence logs")
    ap.add_argument("--data", help="data.yaml inside the downloaded dataset (default: $DATA_YAML or "
                                   "first data.yaml under $DATA_DIR=/root/hw/data)")
    ap.add_argument("--model", default="yolo11s.pt")
    ap.add_argument("--epochs", type=int, default=int(os.environ.get("EPOCHS", 40)),
                    help="upper bound; the time planner may shrink it (never below 10)")
    ap.add_argument("--imgsz", type=int, default=int(os.environ.get("IMGSZ", 960)))
    ap.add_argument("--batch", type=int, default=int(os.environ.get("BATCH", 16)))
    ap.add_argument("--lr0", type=float, default=0.001)
    ap.add_argument("--optimizer", default="AdamW")
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--device", default=os.environ.get("TRAIN_DEVICE"),
                    help="'0' (default when CUDA is available) or 'cpu'; single GPU (callbacks do not survive DDP)")
    ap.add_argument("--fraction", type=float, default=1.0, help="<1 = dry run (subsamples train AND val)")
    ap.add_argument("--cache", default="disk",
                    help="disk (deterministic, .npy next to images) | ram (faster, non-deterministic) | none")
    ap.add_argument("--max-minutes", type=float, default=50.0,
                    help="hard wall-clock budget of this script (problem limit is 60 for the whole phase)")
    ap.add_argument("--safety-seconds", type=float, default=90.0)
    ap.add_argument("--conf-threshold", type=float, default=0.25,
                    help="placeholder written to train-config.json; pick_threshold.py replaces it")
    ap.add_argument("--tag", default=os.environ.get("STUDENT_TAG", TAG_DEFAULT))
    ap.add_argument("--results-dir", default=os.environ.get("RESULTS_DIR", "/root/hw/results"))
    ap.add_argument("--work-dir", default=None, help="Ultralytics run dir (default: <results>/../runs)")
    ap.add_argument("--phase-file", default=os.path.expanduser("~/hw/PHASE"))
    ap.add_argument("--ignore-phase", action="store_true", help="skip the PHASE==train check")
    ap.add_argument("--overwrite", action="store_true", help="allow replacing an existing train-log.csv")
    ap.add_argument("--no-sha-check", action="store_true", help="skip sha256 comparison with split.json")
    return ap.parse_args()


def main() -> int:
    t_script = time.time()
    args = parse_args()
    full = args.fraction >= 1.0
    if args.tag != TAG_DEFAULT:
        log(f"WARNING tag {args.tag!r} differs from {TAG_DEFAULT!r}")
    if full and args.epochs < MIN_EPOCHS:
        sys.exit(f"ERROR --epochs must be >= {MIN_EPOCHS} for the real run (got {args.epochs})")
    if args.max_minutes > 55:
        sys.exit("ERROR --max-minutes > 55 leaves no margin for the 60-minute train phase")

    # phase check (K5: every train-log ts_utc must fall inside phase=train)
    pf = Path(args.phase_file)
    phase = pf.read_text().strip() if pf.is_file() else None
    if phase != "train" and not args.ignore_phase:
        if phase is None and not full:
            log(f"note: {pf} missing (ok for a local dry run)")
        else:
            sys.exit(f"ERROR phase is {phase!r}; run `echo train > {pf}` first (or --ignore-phase)")

    results = Path(args.results_dir).expanduser().resolve()
    out = results / "train"
    weights = out / "weights"
    weights.mkdir(parents=True, exist_ok=True)
    if (out / "train-log.csv").is_file() and (out / "train-log.csv").stat().st_size > 80 and not args.overwrite:
        sys.exit(f"ERROR {out / 'train-log.csv'} already has rows; pass --overwrite to start a new run")
    for stale in ("baseline.pt", "best.pt"):
        (weights / stale).unlink(missing_ok=True)
    work = Path(args.work_dir).expanduser().resolve() if args.work_dir else results.parent / "runs"
    work.mkdir(parents=True, exist_ok=True)

    seed_everything(SEED, deterministic=True)
    import torch

    device = args.device or ("0" if torch.cuda.is_available() else "cpu")
    if full and device == "cpu":
        log("WARNING full run on CPU will not fit the budget")
    if "," in str(device):
        sys.exit("ERROR use a single GPU: logging callbacks do not run inside Ultralytics DDP workers")

    # dataset
    data_yaml = find_data_yaml(args.data)
    names, train_dir, val_dir = load_dataset(data_yaml)
    train_imgs, val_imgs = list_images(train_dir), list_images(val_dir)
    log(f"data.yaml={data_yaml} names={names} train={len(train_imgs)} ({train_dir}) "
        f"val={len(val_imgs)} ({val_dir})")
    split_info = check_split(out / "split.json", train_imgs, val_imgs, full, verify_sha=not args.no_sha_check)

    val_src: Path = val_dir
    if not full:  # dry run: also shrink val so one epoch is quick on CPU
        sub = subsample(val_imgs, args.fraction, SEED)
        val_src = work / "val-subset.txt"
        val_src.write_text("\n".join(str(p) for p in sub) + "\n", encoding="utf-8")
        log(f"dry run: val subset {len(sub)} images, train fraction {args.fraction}")
    data_tv = write_sanitized_yaml(work, names, train_dir, val_src)

    from ultralytics import YOLO

    model = YOLO(args.model)
    rl = RunLogger(args, out, weights, t_script)
    for ev in ("on_train_start", "on_train_epoch_start", "on_train_epoch_end", "on_model_save",
               "on_fit_epoch_end"):
        model.add_callback(ev, getattr(rl, ev))

    cache = False if str(args.cache).lower() in ("none", "false", "0", "") else args.cache
    train_kwargs = dict(
        data=str(data_tv), epochs=args.epochs, imgsz=args.imgsz, batch=args.batch, device=device,
        workers=args.workers, seed=SEED, deterministic=True, optimizer=args.optimizer, lr0=args.lr0,
        fraction=args.fraction, cache=cache, project=str(work), name="yolo11s", exist_ok=True,
        plots=False, val=True, save=True, save_period=-1, patience=1000, verbose=True,
        amp=device != "cpu",
    )  # NOTE: no time= on purpose (Ultralytics then ignores epochs)
    config = {
        "tag": args.tag,
        "base_model": "yolo11s.pt",
        "method": "finetune",
        "seed": SEED,
        "epochs": args.epochs,
        "batch_size": args.batch,
        "learning_rate": args.lr0,
        "image_size": args.imgsz,
        "gpus": 1,
        "conf_threshold": args.conf_threshold,
        "selected_checkpoint": "best.pt",
        "optimizer": args.optimizer,
        "max_epochs_requested": args.epochs,
        "time_budget_minutes": args.max_minutes,
        "dataset": "roboflow-100/soda-bottles v4 (train 1547 · val 486 · test not used)",
        "class_names": names,
        "dry_run": not full,
        "fraction": args.fraction,
        "conf_threshold_status": "placeholder until ai/train/pick_threshold.py selects it on val",
    }
    atomic_write_text(out / "train-config.json", json.dumps(config, indent=2, ensure_ascii=False) + "\n")

    exit_code = 0
    try:
        model.train(**train_kwargs)
    except KeyboardInterrupt:
        log("interrupted")
        exit_code = 130
    finally:
        rl.close()
    t_end = time.time()

    # collect weights
    run_w = work / "yolo11s" / "weights"
    best_src = run_w / "best.pt" if (run_w / "best.pt").is_file() else run_w / "last.pt"
    if best_src.is_file():
        atomic_copy(best_src, weights / "best.pt")
    else:
        log("ERROR no best.pt/last.pt produced")
        exit_code = exit_code or 1

    epochs_done = len(rl.val_rows)
    try:
        draw_curves(out / "curves.png", rl.train_rows, rl.val_rows, rl.best_epoch)
    except Exception as e:
        log(f"WARNING curves.png: {e}")

    config.update(
        epochs=epochs_done,
        selected_checkpoint=f"best.pt (epoch {rl.best_epoch}, max Ultralytics fitness "
                            f"0.1·mAP50+0.9·mAP50-95 on validation)" if rl.best_epoch else "best.pt",
        epochs_planned_final=rl.planned_epochs,
        stopped_by_time_planner=rl.stopped_by_budget,
        optimizer_steps=rl.step,
        split_check=split_info,
    )
    prev = out / "train-config.json"
    try:  # keep a conf_threshold that pick_threshold.py may already have written
        old = json.loads(prev.read_text(encoding="utf-8"))
        if old.get("conf_threshold_status", "").startswith("selected"):
            config["conf_threshold"] = old["conf_threshold"]
            config["conf_threshold_status"] = old["conf_threshold_status"]
    except Exception:
        pass
    atomic_write_text(prev, json.dumps(config, indent=2, ensure_ascii=False) + "\n")

    files = []
    for n in ("best.pt", "baseline.pt"):
        p = weights / n
        if p.is_file():
            files.append({"name": n, "sha256": sha256_file(p), "bytes": p.stat().st_size})
    train_seconds = round(t_end - (rl.t_train_start or t_script), 1)
    card = {
        "tag": args.tag,
        "base_model": "yolo11s.pt",
        "train_seconds": train_seconds,
        "best_epoch": rl.best_epoch,
        "files": files,
        "epochs": epochs_done,
        "image_size": args.imgsz,
        "seed": SEED,
        "script_seconds": round(t_end - t_script, 1),
        "val_mAP50_best": next((r["map50"] for r in rl.val_rows if r["epoch"] == rl.best_epoch), None),
        "val_mAP50_baseline_epoch3": next((r["map50"] for r in rl.val_rows if r["epoch"] == BASELINE_EPOCH), None),
        "class_names": names,
        "final_val_best": {k: v for k, v in rl.final_metrics.items() if k.startswith("metrics/")},
    }
    atomic_write_text(out / "model-card.json", json.dumps(card, indent=2, ensure_ascii=False) + "\n")

    if full and epochs_done < MIN_EPOCHS:
        log(f"ERROR only {epochs_done} epochs completed (< {MIN_EPOCHS})")
        exit_code = exit_code or 2
    if epochs_done >= BASELINE_EPOCH and not rl.baseline_saved:
        log("ERROR baseline.pt was not written")
        exit_code = exit_code or 3
    if (t_end - t_script) / 60 > args.max_minutes:
        log(f"WARNING script took {(t_end - t_script) / 60:.1f} min > budget {args.max_minutes}")
    log(f"done · epochs={epochs_done} steps={rl.step} best_epoch={rl.best_epoch} "
        f"baseline={'yes' if rl.baseline_saved else 'no'} wall={(t_end - t_script) / 60:.1f}min → {out}")
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
