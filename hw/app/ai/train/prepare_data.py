#!/usr/bin/env python3
"""CoolerCheck · M1 (phase ``setup``) · download roboflow-100/soda-bottles v4 and freeze the split.

What it does (problem.md §2 · README-final.md M1 / ``results/train/split.json``):
  * downloads ``roboflow-100/soda-bottles`` **version 4** in YOLO format with ``ROBOFLOW_API_KEY``
    from the environment (never printed, never written) into ``$DATA_DIR/soda-bottles-4``
    (Roboflow SDK; falls back to the Roboflow REST export API when the SDK is not installed).
  * uses the Training Set (1,547 images) and the Validation Set (486 images) only – the Test Set
    (216 images) is deleted from disk (``--keep-test`` keeps the folder) and is never listed in
    ``data.yaml`` or ``split.json``.
  * makes class indices follow the class NAMES ``coca-cola``/``fanta``/``sprite`` → 0/1/2 (labels are
    remapped only if Roboflow ships a different order or extra classes); the original yaml is kept as
    ``data.roboflow.yaml``.
  * writes ``<dataset>/data.yaml`` (absolute ``train``/``val`` paths, no ``test``) that
    ``ai/train/train.py`` finds by itself under ``$DATA_DIR`` and reads with ``load_dataset``.
  * writes into ``$RESULTS_DIR/train`` (default /root/hw/results/train):
      split.json    {"train": [{"id", "sha256"}, …1547], "val": [{"id", "sha256"}, …486], …meta}
                    id = image file stem, sha256 = sha256 of the image file bytes
      data.yaml     copy of the dataset data.yaml used for training (problem.md §10)
      DATA-CARD.md  counts per split and class, boxes per image, R1–R4 status mix, licence CC BY 4.0
  * exits non-zero when the image counts are not exactly 1,547 / 486 (``--allow-count-mismatch``
    turns that into a warning, e.g. for a local copy).

Run on the rented box (phase ``setup``):
    echo setup > ~/hw/PHASE
    export ROBOFLOW_API_KEY=...          # from .env, never commit it
    python3 ai/train/prepare_data.py

Dry run on CPU without network (synthetic Roboflow-shaped dataset, scratch dirs):
    DATA_DIR=/tmp/hw-dry/data RESULTS_DIR=/tmp/hw-dry/results python3 ai/train/prepare_data.py --dry-run
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import random
import shutil
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

APP_DIR = Path(__file__).resolve().parents[2]
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

from ai.common.rules import CLASSES, RAW_CLASS_NAMES, STATUS_PRIORITY, class_key, evaluate  # noqa: E402

NONCE = "9t631h0a49mu"
TAG_DEFAULT = "hw-29a-9t631h"
SEED = int(hashlib.sha256(NONCE.encode()).hexdigest()[:8], 16)  # 912017764
assert SEED == 912017764, SEED

WORKSPACE = "roboflow-100"
PROJECT = "soda-bottles"
VERSION = 4
UNIVERSE_URL = f"https://universe.roboflow.com/{WORKSPACE}/{PROJECT}/dataset/{VERSION}"
LICENSE = "CC BY 4.0"
EXPECTED = {"train": 1547, "val": 486}
EXPECTED_TEST = 216
TARGET_NAMES = [RAW_CLASS_NAMES[k] for k in CLASSES]  # ["coca-cola", "fanta", "sprite"]
IMG_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}  # same as train.py
SPLIT_ALIASES = {"train": ["train"], "val": ["valid", "val", "validation"], "test": ["test"]}
MARKER = ".coolercheck-prepared.json"


# --------------------------------------------------------------------------- utils
def ts_utc() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def log(msg: str) -> None:
    print(f"[prepare_data.py {ts_utc()}] {msg}", flush=True)


def die(msg: str, code: int = 1) -> None:
    log("ERROR " + msg)
    sys.exit(code)


def sha256_file(path: Path, chunk: int = 1 << 20) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(chunk), b""):
            h.update(block)
    return h.hexdigest()


def atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def list_images(d: Path) -> list[Path]:
    """Same rule as train.py ``list_images`` so split.json matches what train.py hashes."""
    return sorted(p for p in d.rglob("*") if p.is_file() and p.suffix.lower() in IMG_EXT)


def redact(text: str, secret: str | None) -> str:
    return text.replace(secret, "<ROBOFLOW_API_KEY>") if secret else text


def load_yaml(path: Path) -> dict:
    import yaml

    doc = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    if not isinstance(doc, dict):
        die(f"{path} is not a mapping")
    return doc


def dump_yaml(doc: dict) -> str:
    import yaml

    return yaml.safe_dump(doc, sort_keys=False, allow_unicode=True)


def names_list(names) -> list[str]:
    if isinstance(names, dict):
        return [str(names[k]) for k in sorted(names, key=int)]
    return [str(n) for n in (names or [])]


# --------------------------------------------------------------------------- download
def download_sdk(api_key: str, fmt: str, dest: Path) -> None:
    from roboflow import Roboflow  # type: ignore

    rf = Roboflow(api_key=api_key)
    version = rf.workspace(WORKSPACE).project(PROJECT).version(VERSION)
    version.download(fmt, location=str(dest), overwrite=True)


def _http_json(url: str, api_key: str, timeout: float = 60) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "coolercheck-prepare-data/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")[:300]
        raise RuntimeError(redact(f"HTTP {e.code} from Roboflow API: {body}", api_key)) from None
    except urllib.error.URLError as e:
        raise RuntimeError(redact(f"cannot reach Roboflow API: {e.reason}", api_key)) from None


def download_rest(api_key: str, fmt: str, dest: Path, poll_seconds: float = 600) -> None:
    """Roboflow REST export: GET /{ws}/{project}/{version}/{format}?api_key → export.link (zip)."""
    q = urllib.parse.urlencode({"api_key": api_key})
    url = f"https://api.roboflow.com/{WORKSPACE}/{PROJECT}/{VERSION}/{fmt}?{q}"
    t0 = time.time()
    link = None
    while time.time() - t0 < poll_seconds:
        doc = _http_json(url, api_key)
        link = (doc.get("export") or {}).get("link")
        if link:
            break
        log(f"export not ready yet ({redact(json.dumps(doc)[:120], api_key)}), waiting 10 s")
        time.sleep(10)
    if not link:
        raise RuntimeError("Roboflow export link not available after polling")
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent, prefix=".dl-") as tmp:
        zpath = Path(tmp) / "dataset.zip"
        log("downloading export zip (~635 MB) …")
        req = urllib.request.Request(link, headers={"User-Agent": "coolercheck-prepare-data/1.0"})
        with urllib.request.urlopen(req, timeout=120) as r, open(zpath, "wb") as f:
            shutil.copyfileobj(r, f, length=1 << 22)
        log(f"zip {zpath.stat().st_size / 1e6:.1f} MB, extracting")
        with zipfile.ZipFile(zpath) as z:  # extractall strips absolute paths and '..'
            z.extractall(dest)


def download(api_key_env: str, method: str, fmt: str, dest: Path) -> str:
    api_key = os.environ.get(api_key_env, "").strip()
    if not api_key:
        die(f"${api_key_env} is empty – export it from .env (do not pass it on the command line)")
    if dest.exists():
        shutil.rmtree(dest)
    dest.mkdir(parents=True)
    use_sdk = method == "sdk"
    if method == "auto":
        try:
            import roboflow  # noqa: F401

            use_sdk = True
        except ImportError:
            log("roboflow SDK not installed → REST export API")
    try:
        if use_sdk:
            log(f"downloading {WORKSPACE}/{PROJECT} v{VERSION} ({fmt}) with the roboflow SDK → {dest}")
            download_sdk(api_key, fmt, dest)
        else:
            log(f"downloading {WORKSPACE}/{PROJECT} v{VERSION} ({fmt}) with the REST API → {dest}")
            download_rest(api_key, fmt, dest)
        return "roboflow SDK" if use_sdk else "Roboflow REST export API"
    except SystemExit:
        raise
    except Exception as e:  # never leak the key through a traceback
        die(redact(f"download failed: {type(e).__name__}: {e}", api_key))
    return "?"


# --------------------------------------------------------------------------- dry run data
# 1×1 grey baseline JPEG (fallback when Pillow is missing)
_TINY_JPEG = base64.b64decode(
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////"
    "////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA="
)


def make_dry_dataset(dest: Path, n: dict[str, int]) -> None:
    """Small Roboflow-shaped dataset (train/valid/test + data.yaml with ../ paths) for a CPU dry run."""
    if dest.exists():
        shutil.rmtree(dest)
    rng = random.Random(SEED)
    try:
        from PIL import Image, ImageDraw  # type: ignore
    except ImportError:
        Image = None
    colors = [(200, 30, 30), (240, 140, 20), (40, 160, 60)]
    for split, folder in (("train", "train"), ("val", "valid"), ("test", "test")):
        (dest / folder / "images").mkdir(parents=True)
        (dest / folder / "labels").mkdir(parents=True)
        for i in range(n[split]):
            stem = f"dry_{folder}_{i:03d}_jpg.rf.{hashlib.md5(f'{folder}{i}'.encode()).hexdigest()[:20]}"
            k = rng.randint(1, 12) if split != "test" else 3
            boxes = []
            for _ in range(k):
                c = rng.randrange(3)
                cx, cy = rng.uniform(0.1, 0.9), rng.uniform(0.15, 0.85)
                w, h = rng.uniform(0.04, 0.08), rng.uniform(0.15, 0.25)
                boxes.append((c, cx, cy, w, h))
            img_path = dest / folder / "images" / f"{stem}.jpg"
            if Image is not None:
                W, H = 320, 180
                im = Image.new("RGB", (W, H), (rng.randint(180, 230),) * 3)
                d = ImageDraw.Draw(im)
                for c, cx, cy, w, h in boxes:
                    d.rectangle([(cx - w / 2) * W, (cy - h / 2) * H, (cx + w / 2) * W, (cy + h / 2) * H],
                                fill=colors[c])
                im.save(img_path, "JPEG", quality=85)
            else:  # unique bytes after EOI keep the JPEG valid and the sha256 distinct
                img_path.write_bytes(_TINY_JPEG + f"{folder}{i}".encode())
            (dest / folder / "labels" / f"{stem}.txt").write_text(
                "".join(f"{c} {cx:.6f} {cy:.6f} {w:.6f} {h:.6f}\n" for c, cx, cy, w, h in boxes))
    doc = {"train": "../train/images", "val": "../valid/images", "test": "../test/images",
           "nc": 3, "names": TARGET_NAMES,
           "roboflow": {"workspace": WORKSPACE, "project": PROJECT, "version": VERSION,
                        "license": LICENSE, "url": UNIVERSE_URL, "note": "SYNTHETIC dry-run data"}}
    (dest / "data.yaml").write_text(dump_yaml(doc), encoding="utf-8")


# --------------------------------------------------------------------------- dataset layout
def find_dataset_yaml(root: Path) -> Path:
    for name in ("data.roboflow.yaml", "data.yaml"):  # the original wins on re-runs
        if (root / name).is_file():
            return root / name
    hits = sorted(root.rglob("data.yaml"))
    if not hits:
        die(f"no data.yaml under {root}")
    return hits[0]


def split_dir(root: Path, split: str) -> Path | None:
    for a in SPLIT_ALIASES[split]:
        d = root / a / "images"
        if d.is_dir():
            return d
    for a in SPLIT_ALIASES[split]:
        d = root / a
        if d.is_dir() and list_images(d):
            return d
    return None


def label_path(img: Path) -> Path:
    """``…/train/images/x.jpg`` → ``…/train/labels/x.txt`` (Ultralytics rule)."""
    parts = list(img.parts)
    for i in range(len(parts) - 1, -1, -1):
        if parts[i] == "images":
            parts[i] = "labels"
            break
    return Path(*parts).with_suffix(".txt")


def remap_labels(label_dirs: list[Path], src_names: list[str]) -> dict:
    """Rewrite class indices so that names map to TARGET_NAMES order; drop unknown classes."""
    mapping: dict[int, int | None] = {}
    for i, n in enumerate(src_names):
        k = class_key(n)
        mapping[i] = CLASSES.index(k) if k else None
    identity = all(mapping.get(i) == i for i in range(len(src_names))) and len(src_names) == 3
    stats = {"identity": identity, "mapping": {src_names[i]: (TARGET_NAMES[j] if j is not None else None)
                                               for i, j in mapping.items()},
             "files_rewritten": 0, "boxes_dropped": 0}
    if identity:
        return stats
    for d in label_dirs:
        for p in sorted(d.glob("*.txt")):
            out, changed = [], False
            for line in p.read_text(encoding="utf-8", errors="replace").splitlines():
                parts = line.split()
                if not parts:
                    continue
                try:
                    idx = int(float(parts[0]))
                except ValueError:
                    changed = True
                    continue
                j = mapping.get(idx)
                if j is None:
                    stats["boxes_dropped"] += 1
                    changed = True
                    continue
                if j != idx:
                    changed = True
                out.append(" ".join([str(j)] + parts[1:]))
            if changed:
                p.write_text("".join(x + "\n" for x in out), encoding="utf-8")
                stats["files_rewritten"] += 1
    return stats


def unique_ids(entries: dict[str, list[dict]]) -> None:
    """id = file stem; on a (rare) collision across splits append the first 8 hex of sha256."""
    seen: Counter = Counter(e["id"] for es in entries.values() for e in es)
    for es in entries.values():
        for e in es:
            if seen[e["id"]] > 1:
                e["id"] = f"{e['id']}-{e['sha256'][:8]}"


# --------------------------------------------------------------------------- stats / card
def image_size(path: Path) -> tuple[int, int] | None:
    try:
        from PIL import Image  # type: ignore

        with Image.open(path) as im:
            return im.size
    except Exception:
        return None


def split_stats(imgs: list[Path]) -> dict:
    per_class = Counter()
    per_img_total, statuses, sizes = [], Counter(), Counter()
    missing_labels = 0
    from ai.common.rules import counts_from_yolo_label

    for p in imgs:
        lp = label_path(p)
        if not lp.is_file():
            missing_labels += 1
        c = counts_from_yolo_label(lp, TARGET_NAMES)
        per_class.update(c)
        per_img_total.append(sum(c.values()))
        statuses[evaluate(c)] += 1
    for p in imgs[:: max(1, len(imgs) // 50)]:  # image sizes from a ≤50-image sample
        s = image_size(p)
        sizes[f"{s[0]}×{s[1]}" if s else "unknown"] += 1
    n = len(imgs)
    return {
        "images": n,
        "missing_label_files": missing_labels,
        "boxes": {k: per_class.get(k, 0) for k in CLASSES},
        "boxes_total": sum(per_img_total),
        "boxes_per_image_mean": round(sum(per_img_total) / n, 2) if n else None,
        "boxes_per_image_min": min(per_img_total) if n else None,
        "boxes_per_image_max": max(per_img_total) if n else None,
        "status": {s: statuses.get(s, 0) for s in STATUS_PRIORITY},
        "image_size_sample": dict(sizes),
    }


def pct(a: int, b: int) -> str:
    return f"{100 * a / b:.1f}%" if b else "–"


def write_data_card(path: Path, *, stats: dict, meta: dict) -> None:
    tr, va = stats["train"], stats["val"]
    L = []
    L.append(f"# DATA-CARD · CoolerCheck · {meta['tag']}")
    L.append("")
    if meta["dry_run"]:
        L.append("> **DRY RUN** – synthetic images, not the real dataset. Do not commit this file.")
        L.append("")
    L.append("| เรื่อง | ค่า |")
    L.append("|---|---|")
    L.append(f"| Dataset | [`{WORKSPACE}/{PROJECT}` version {VERSION}]({UNIVERSE_URL}) (Roboflow 100 · Roboflow Universe) |")
    L.append(f"| สัญญาอนุญาต | **{LICENSE}** · ต้องให้เครดิต Roboflow 100 / Roboflow Universe เมื่อนำไปใช้หรือเผยแพร่ต่อ |")
    L.append(f"| รูปแบบ | YOLO (`{meta['format']}`) · ดาวน์โหลดด้วย `ROBOFLOW_API_KEY` ({meta['method']}) |")
    L.append(f"| ดาวน์โหลด/เตรียมเมื่อ (UTC) | {meta['created_utc']} |")
    L.append(f"| ที่เก็บบนเครื่อง | `{meta['dataset_dir']}` |")
    L.append(f"| คลาส (เลขใน `data.yaml`) | 0 `coca-cola` → `cola` · 1 `fanta` · 2 `sprite` (ยึดชื่อคลาส) |")
    L.append(f"| ชื่อคลาสใน yaml ต้นฉบับ | {', '.join(f'`{n}`' for n in meta['source_names'])} |")
    rm = meta["remap"]
    L.append("| ปรับเลขคลาส | " + ("ไม่ต้องปรับ (ลำดับตรงอยู่แล้ว)" if rm["identity"] else
             f"remap ตามชื่อ {rm['mapping']} · แก้ {rm['files_rewritten']} ไฟล์ · ทิ้ง {rm['boxes_dropped']} กรอบ") + " |")
    L.append(f"| seed | {SEED} (ไม่ได้สุ่มแบ่งใหม่ · ใช้ split เดิมของ Roboflow ทั้งชุด) |")
    L.append("")
    L.append("## จำนวนต่อ split")
    L.append("")
    L.append("| split | ใช้ทำอะไร | ภาพ | ที่โจทย์กำหนด | กรอบรวม | กรอบ/ภาพ เฉลี่ย | ต่ำสุด | สูงสุด |")
    L.append("|---|---|---:|---:|---:|---:|---:|---:|")
    L.append(f"| train | เทรน | {tr['images']:,} | {EXPECTED['train']:,} | {tr['boxes_total']:,} | "
             f"{tr['boxes_per_image_mean']} | {tr['boxes_per_image_min']} | {tr['boxes_per_image_max']} |")
    L.append(f"| val (`valid/`) | เลือก checkpoint และ `conf_threshold` | {va['images']:,} | {EXPECTED['val']:,} | "
             f"{va['boxes_total']:,} | {va['boxes_per_image_mean']} | {va['boxes_per_image_min']} | {va['boxes_per_image_max']} |")
    L.append(f"| test | **ไม่ใช้** (ห้ามตามโจทย์) | – | {EXPECTED_TEST} | – | – | – | – |")
    L.append(f"| **รวมที่ใช้** | | **{tr['images'] + va['images']:,}** | **{EXPECTED['train'] + EXPECTED['val']:,}** | "
             f"{tr['boxes_total'] + va['boxes_total']:,} | | | |")
    L.append("")
    L.append(f"Test Set: {meta['test_note']}")
    L.append("")
    L.append("## การกระจายคลาส (จำนวนกรอบจากเฉลย)")
    L.append("")
    L.append("| คลาส (`answer`) | ชื่อในเฉลย | train | % ของ train | val | % ของ val |")
    L.append("|---|---|---:|---:|---:|---:|")
    for k in CLASSES:
        L.append(f"| `{k}` | `{RAW_CLASS_NAMES[k]}` | {tr['boxes'][k]:,} | {pct(tr['boxes'][k], tr['boxes_total'])} | "
                 f"{va['boxes'][k]:,} | {pct(va['boxes'][k], va['boxes_total'])} |")
    L.append(f"| รวม | | {tr['boxes_total']:,} | 100% | {va['boxes_total']:,} | 100% |")
    L.append("")
    L.append("## สถานะตามกติกา R1–R4 + G7 ที่คิดจากเฉลย")
    L.append("")
    L.append("| สถานะ | train | % | val | % |")
    L.append("|---|---:|---:|---:|---:|")
    for s in reversed(STATUS_PRIORITY):
        L.append(f"| `{s}` | {tr['status'][s]:,} | {pct(tr['status'][s], tr['images'])} | "
                 f"{va['status'][s]:,} | {pct(va['status'][s], va['images'])} |")
    L.append("")
    L.append("Training Set ส่วนมากเป็นตู้เต็ม ส่วน Validation Set มีตู้ที่ของเหลือน้อยมากกว่า (problem.md §2) "
             "จึงเลือก `conf_threshold` บน val ด้วย `ai/train/pick_threshold.py`")
    L.append("")
    L.append("## ตรวจความถูกต้อง")
    L.append("")
    L.append(f"- ภาพที่ไม่มีไฟล์ label (นับเป็น 0 กรอบ): train {tr['missing_label_files']} · val {va['missing_label_files']}")
    L.append(f"- ภาพซ้ำ (sha256 เดียวกัน) ระหว่าง train กับ val: {meta['dup_train_val']}")
    L.append(f"- ขนาดภาพ (สุ่มดู ≤ 50 ภาพต่อ split): train {tr['image_size_sample']} · val {va['image_size_sample']}")
    L.append(f"- `split.json` sha256: `{meta['split_sha256']}` · `data.yaml` sha256: `{meta['yaml_sha256']}`")
    if meta.get("count_warning"):
        L.append(f"- **คำเตือน:** {meta['count_warning']}")
    L.append("")
    L.append("ผลิตโดย `ai/train/prepare_data.py` · id ใน `split.json` = ชื่อไฟล์ภาพไม่รวมนามสกุล")
    atomic_write_text(path, "\n".join(L) + "\n")


# --------------------------------------------------------------------------- main
def parse_args():
    ap = argparse.ArgumentParser(
        description="CoolerCheck M1 · download roboflow-100/soda-bottles v4, keep train 1547 + val 486, "
                    "drop test, write split.json · data.yaml · DATA-CARD.md",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter)
    ap.add_argument("--data-dir", default=None,
                    help="parent folder of the dataset (default $DATA_DIR or /root/hw/data; train.py searches it "
                         "for data.yaml) · --dry-run default /tmp/hw-dry/data")
    ap.add_argument("--dataset-name", default=None,
                    help="folder under --data-dir (default soda-bottles-4, soda-bottles-4-dryrun with --dry-run)")
    ap.add_argument("--results-dir", default=None,
                    help="outputs go to <results-dir>/train (default $RESULTS_DIR or /root/hw/results) · "
                         "--dry-run default /tmp/hw-dry/results")
    ap.add_argument("--api-key-env", default="ROBOFLOW_API_KEY", help="name of the env var holding the key")
    ap.add_argument("--method", choices=["auto", "sdk", "rest"], default="auto",
                    help="roboflow SDK or REST export API (auto = SDK when installed)")
    ap.add_argument("--format", default="yolov8", help="Roboflow export format (YOLO txt labels)")
    ap.add_argument("--source-dir", default=None,
                    help="use an already downloaded/extracted dataset folder instead of downloading")
    ap.add_argument("--force-download", action="store_true", help="re-download even if the dataset exists")
    ap.add_argument("--keep-test", action="store_true",
                    help="keep the test/ folder on disk (it is still excluded from data.yaml and split.json)")
    ap.add_argument("--allow-count-mismatch", action="store_true",
                    help="warn instead of failing when train/val are not 1547/486")
    ap.add_argument("--dry-run", action="store_true",
                    help="no network: build a tiny synthetic dataset (CPU smoke test of the pipeline)")
    ap.add_argument("--dry-sizes", default="12,6,3", help="train,val,test image counts for --dry-run")
    ap.add_argument("--tag", default=os.environ.get("STUDENT_TAG", TAG_DEFAULT))
    ap.add_argument("--phase-file", default=os.path.expanduser("~/hw/PHASE"))
    return ap.parse_args()


def main() -> int:
    args = parse_args()
    t0 = time.time()
    try:
        import yaml  # noqa: F401
    except ImportError:
        die("PyYAML missing: pip install -r ai/train/requirements.txt")

    pf = Path(args.phase_file)
    phase = pf.read_text().strip() if pf.is_file() else None
    if phase not in (None, "setup") and not args.dry_run:
        log(f"WARNING phase is {phase!r}; README-final.md expects split.json in phase 'setup'")

    dry_root = Path(tempfile.gettempdir()) / "hw-dry"
    data_dir = Path(args.data_dir or os.environ.get("DATA_DIR")
                    or (dry_root / "data" if args.dry_run else "/root/hw/data")).expanduser().resolve()
    out = Path(args.results_dir or os.environ.get("RESULTS_DIR")
               or (dry_root / "results" if args.dry_run else "/root/hw/results")).expanduser().resolve() / "train"
    if args.dry_run:
        # never clobber real outputs: a dry run may only replace a dry-run split.json
        old = out / "split.json"
        if old.is_file() and not json.loads(old.read_text(encoding="utf-8")).get("dry_run"):
            die(f"{old} is a real split.json; point --results-dir/$RESULTS_DIR somewhere else for --dry-run")
        hits = [p for p in data_dir.glob("*/data.yaml") if p.parent.name != "soda-bottles-4-dryrun"]
        if hits:
            die(f"{data_dir} already holds {hits[0]}; train.py takes the FIRST data.yaml under $DATA_DIR, "
                "so use a separate --data-dir/$DATA_DIR for --dry-run")
    name = args.dataset_name or ("soda-bottles-4-dryrun" if args.dry_run else f"{PROJECT}-{VERSION}")
    method = "dry-run"

    if args.dry_run:
        ds = data_dir / name
        sizes = [int(x) for x in args.dry_sizes.split(",")]
        log(f"DRY RUN: synthetic dataset {sizes} → {ds}")
        make_dry_dataset(ds, {"train": sizes[0], "val": sizes[1], "test": sizes[2]})
    elif args.source_dir:
        ds = Path(args.source_dir).expanduser().resolve()
        if not ds.is_dir():
            die(f"--source-dir {ds} not found")
        method = "local copy"
    else:
        ds = data_dir / name
        marker = ds / MARKER
        if marker.is_file() and not args.force_download:
            log(f"dataset already prepared at {ds} (use --force-download to fetch again)")
            method = json.loads(marker.read_text(encoding="utf-8")).get("method", "cached")
        else:
            method = download(args.api_key_env, args.method, args.format, ds)

    src_yaml = find_dataset_yaml(ds)
    root = src_yaml.parent
    orig_yaml = root / "data.roboflow.yaml"
    if not orig_yaml.is_file():
        shutil.copyfile(src_yaml, orig_yaml)
    src_doc = load_yaml(orig_yaml)
    src_names = names_list(src_doc.get("names"))
    if not src_names:
        die(f"{orig_yaml} has no 'names'")
    have = {class_key(x) for x in src_names}
    missing = [RAW_CLASS_NAMES[k] for k in CLASSES if k not in have]
    if missing:
        die(f"class names {src_names} lack {missing} (problem.md §2 expects coca-cola · fanta · sprite)")

    dirs = {s: split_dir(root, s) for s in ("train", "val", "test")}
    for s in ("train", "val"):
        if dirs[s] is None:
            die(f"no {s} images under {root} (looked for {SPLIT_ALIASES[s]})")
    imgs = {s: list_images(dirs[s]) for s in ("train", "val")}
    log(f"dataset {root}: train={len(imgs['train'])} val={len(imgs['val'])} "
        f"test={'absent' if dirs['test'] is None else len(list_images(dirs['test']))} names={src_names}")

    count_warning = None
    if not args.dry_run and (len(imgs["train"]), len(imgs["val"])) != (EXPECTED["train"], EXPECTED["val"]):
        count_warning = (f"train/val = {len(imgs['train'])}/{len(imgs['val'])}, problem.md §2 requires "
                         f"{EXPECTED['train']}/{EXPECTED['val']}")
        if not args.allow_count_mismatch:
            die(count_warning + " (wrong dataset version?)")
        log("WARNING " + count_warning)

    # class indices follow names (idempotent: the marker remembers a finished remap)
    marker = root / MARKER
    prev = json.loads(marker.read_text(encoding="utf-8")) if marker.is_file() else {}
    if prev.get("remap"):
        remap = prev["remap"]
    else:
        label_dirs = [label_path(d / "x.jpg").parent for d in (dirs["train"], dirs["val"])]
        remap = remap_labels([d for d in label_dirs if d.is_dir()], src_names)
        if not remap["identity"]:
            log(f"remapped labels by class name: {remap}")

    # test split: never used
    if dirs["test"] is not None:
        test_root = dirs["test"].parent if dirs["test"].name == "images" else dirs["test"]
        n_test = len(list_images(test_root))
        if args.keep_test:
            test_note = (f"มี {n_test} ภาพอยู่ที่ `{test_root}` แต่**ไม่ถูกใส่**ใน `data.yaml` และ `split.json` "
                         "จึงไม่ถูกใช้เทรน เลือก checkpoint หรือเลือก `conf_threshold`")
        else:
            shutil.rmtree(test_root)
            test_note = f"ลบโฟลเดอร์ `{test_root}` ({n_test} ภาพ) ออกจากเครื่องทันทีหลังดาวน์โหลด · ไม่อยู่ใน `data.yaml` และ `split.json`"
        log(f"test split: {test_note}")
    else:
        test_note = prev.get("test_note") or "ไม่มีโฟลเดอร์ test บนเครื่อง · ไม่อยู่ใน `data.yaml` และ `split.json`"

    # data.yaml that train.py reads (absolute paths, train + val only)
    data_doc = {
        "path": str(root),
        "train": str(dirs["train"]),
        "val": str(dirs["val"]),
        "nc": len(TARGET_NAMES),
        "names": list(TARGET_NAMES),
        "roboflow": {"workspace": WORKSPACE, "project": PROJECT, "version": VERSION, "license": LICENSE,
                     "url": UNIVERSE_URL},
        "coolercheck": {"tag": args.tag, "test_split": "excluded (problem.md §2)",
                        "source_names": src_names, "dry_run": bool(args.dry_run)},
    }
    yaml_text = dump_yaml(data_doc)
    atomic_write_text(root / "data.yaml", yaml_text)

    # split.json (id + sha256 of the image bytes)
    log("hashing images …")
    entries = {s: [{"id": p.stem, "sha256": sha256_file(p)} for p in imgs[s]] for s in ("train", "val")}
    unique_ids(entries)
    dup = {e["sha256"] for e in entries["train"]} & {e["sha256"] for e in entries["val"]}
    created = ts_utc()
    split_doc = {
        "tag": args.tag,
        "dataset": f"{WORKSPACE}/{PROJECT} v{VERSION}",
        "license": LICENSE,
        "created_utc": created,
        "counts": {"train": len(entries["train"]), "val": len(entries["val"])},
        "id_rule": "image file name without extension",
        "sha256_rule": "sha256 of the image file bytes",
        "test": "not used",
        "dry_run": bool(args.dry_run),
        "train": entries["train"],
        "val": entries["val"],
    }
    split_text = json.dumps(split_doc, indent=1, ensure_ascii=False) + "\n"
    atomic_write_text(out / "split.json", split_text)
    atomic_write_text(out / "data.yaml", yaml_text)

    stats = {s: split_stats(imgs[s]) for s in ("train", "val")}
    meta = {
        "tag": args.tag, "dry_run": args.dry_run, "format": args.format, "method": method,
        "created_utc": created, "dataset_dir": str(root), "source_names": src_names, "remap": remap,
        "test_note": test_note,
        "dup_train_val": f"{len(dup)} ภาพ" if dup else "ไม่มี",
        "split_sha256": hashlib.sha256(split_text.encode()).hexdigest(),
        "yaml_sha256": hashlib.sha256(yaml_text.encode()).hexdigest(),
        "count_warning": count_warning,
    }
    write_data_card(out / "DATA-CARD.md", stats=stats, meta=meta)
    atomic_write_text(marker, json.dumps({"method": method, "remap": remap, "test_note": test_note,
                                          "prepared_utc": created}, ensure_ascii=False, indent=2) + "\n")
    if dup:
        log(f"WARNING {len(dup)} identical images in train and val")
    log(f"done in {time.time() - t0:.1f}s · train={len(entries['train'])} val={len(entries['val'])} → "
        f"{out}/split.json · data.yaml · DATA-CARD.md · dataset yaml {root / 'data.yaml'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
