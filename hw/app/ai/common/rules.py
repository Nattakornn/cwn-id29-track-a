"""CoolerCheck · R1–R4 + G7 status rules, answer counting and quality metrics (Python port).

Single source of truth for the Python side; mirrors ``web/lib/rules.ts`` with BUG_MODE=0
(the web's BUG_MODE is a test fixture for the web only, metrics never use it).

  * ``count_answer(raw, conf_threshold)``  problem.md §4 – boxes with conf ≥ conf_threshold per class,
    ``coca-cola`` → ``cola`` (same aliases as ``CLASS_MAP`` in rules.ts), other classes ignored.
  * ``evaluate(counts)``                   problem.md §5 – R1–R4 resolved with G7
    (INVALID > ALERT > WARN > OK).
  * ``status_agreement`` · ``wape`` · ``quality_metrics``  problem.md §6 – an ``answer`` of ``None``
    counts as a status mismatch and as 0 for every class; results rounded half-up to 1 decimal.
  * ``counts_from_yolo_label``            ground truth counts from a YOLO ``labels/*.txt`` file.

stdlib only (no numpy) so serve/eval/train can all import it:
    from ai.common.rules import count_answer, evaluate, status_agreement
Run ``python3 -m ai.common.test_rules`` from ``app/`` for the self-test.
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Iterable, Mapping, Sequence

__all__ = [
    "CLASSES", "RAW_CLASS_NAMES", "OK_MIN_TOTAL", "MAX_VALID_TOTAL", "ALERT_BELOW_TOTAL", "LOW_STOCK_MAX",
    "STATUS_PRIORITY", "DEFAULT_CONF_THRESHOLD", "MIN_RAW_CONF", "THRESHOLD_GRID",
    "class_key", "zero_counts", "normalize_counts", "total_of", "min_of", "evaluate", "status_of",
    "count_answer", "counts_from_yolo_label", "round1", "status_agreement", "wape", "quality_metrics",
]

# answer keys (problem.md §4) and the raw class names of the dataset (problem.md §2)
CLASSES: tuple[str, str, str] = ("cola", "fanta", "sprite")
RAW_CLASS_NAMES: dict[str, str] = {"cola": "coca-cola", "fanta": "fanta", "sprite": "sprite"}

# R1–R4 thresholds · identical to rules.ts with BUG_MODE=0
OK_MIN_TOTAL = 20       # R1 · T ≥ 20 → OK
ALERT_BELOW_TOTAL = 10  # R1 · T < 10 → ALERT
LOW_STOCK_MAX = 2       # R3 · N = 1 or 2 → at least WARN
MAX_VALID_TOTAL = 45    # R4 · T > 45 → INVALID (T = 0 → INVALID too)
STATUS_PRIORITY: tuple[str, ...] = ("INVALID", "ALERT", "WARN", "OK")  # G7

DEFAULT_CONF_THRESHOLD = 0.25  # rules.ts DEFAULT_CONF_THRESHOLD (only when raw has none)
MIN_RAW_CONF = 0.10            # raw must contain every box with conf ≥ 0.10
# pick_threshold grid: 0.10, 0.15, …, 0.90 (17 values, exact 2-decimal floats)
THRESHOLD_GRID: tuple[float, ...] = tuple(round(0.10 + 0.05 * i, 2) for i in range(17))

# same aliases as CLASS_MAP in web/lib/rules.ts (lower-cased, trimmed)
_CLASS_MAP: dict[str, str] = {
    "coca-cola": "cola",
    "cocacola": "cola",
    "coca_cola": "cola",
    "cola": "cola",
    "fanta": "fanta",
    "sprite": "sprite",
}


def class_key(name: Any) -> str | None:
    """Raw class name → answer key (``coca-cola`` → ``cola``) · unknown → None."""
    if not isinstance(name, str):
        return None
    return _CLASS_MAP.get(name.strip().lower())


def zero_counts() -> dict[str, int]:
    return {k: 0 for k in CLASSES}


def _is_finite_number(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def normalize_counts(c: Mapping[str, Any] | None) -> dict[str, int]:
    """``None`` / missing keys → 0 (problem.md §6: a null answer counts as 0 for every class)."""
    out = zero_counts()
    if not isinstance(c, Mapping):
        return out
    for k in CLASSES:
        v = c.get(k, 0)
        if _is_finite_number(v):
            out[k] = int(v)
    return out


def total_of(c: Mapping[str, Any] | None) -> int:
    n = normalize_counts(c)
    return n["cola"] + n["fanta"] + n["sprite"]


def min_of(c: Mapping[str, Any] | None) -> int:
    n = normalize_counts(c)
    return min(n["cola"], n["fanta"], n["sprite"])


def evaluate(c: Mapping[str, Any] | None) -> str:
    """Status from counts; return order is G7 (INVALID > ALERT > WARN > OK) – same as rules.ts."""
    t = total_of(c)
    n = min_of(c)
    if t == 0 or t > MAX_VALID_TOTAL:
        return "INVALID"  # R4
    if t < ALERT_BELOW_TOTAL or n == 0:
        return "ALERT"  # R1 · R2
    if t < OK_MIN_TOTAL or n <= LOW_STOCK_MAX:
        return "WARN"  # R1 · R3
    return "OK"


status_of = evaluate  # alias


def _raw_threshold(raw: Any) -> float:
    if isinstance(raw, Mapping) and _is_finite_number(raw.get("conf_threshold")):
        return float(raw["conf_threshold"])
    return DEFAULT_CONF_THRESHOLD


def count_answer(raw: Any, conf_threshold: float | None = None) -> dict[str, int]:
    """Count boxes with ``conf ≥ conf_threshold`` per class.

    ``raw`` is either the ``/v1/detect`` response / predictions ``raw`` object (``{"boxes": [...],
    "conf_threshold": x}``) or a bare list of boxes. When ``conf_threshold`` is None the value from
    ``raw["conf_threshold"]`` is used (fallback 0.25 like rules.ts). Malformed boxes and other classes
    are skipped. Boxes may be dicts ``{"cls", "conf"}`` or tuples ``(cls, conf, ...)``.
    """
    out = zero_counts()
    if conf_threshold is None:
        thr = _raw_threshold(raw)
    else:
        thr = float(conf_threshold)
    if isinstance(raw, Mapping):
        boxes = raw.get("boxes")
    else:
        boxes = raw
    if not isinstance(boxes, (list, tuple)):
        return out
    for b in boxes:
        if isinstance(b, Mapping):
            cls, conf = b.get("cls"), b.get("conf")
        elif isinstance(b, (list, tuple)) and len(b) >= 2:
            cls, conf = b[0], b[1]
        else:
            continue
        key = class_key(cls)
        if key is None or not _is_finite_number(conf):
            continue
        if conf >= thr:
            out[key] += 1
    return out


def counts_from_yolo_label(path: str | Path, names: Sequence[str] | Mapping[int, str]) -> dict[str, int]:
    """Ground-truth counts from a YOLO label file (``<cls> <cx> <cy> <w> <h>`` per line).

    ``names`` is the ``names`` of data.yaml (list or {index: name}); classes are mapped by NAME.
    A missing label file means an image without objects (all zeros).
    """
    lookup = dict(enumerate(names)) if not isinstance(names, Mapping) else {int(k): v for k, v in names.items()}
    out = zero_counts()
    p = Path(path)
    if not p.is_file():
        return out
    for line in p.read_text(encoding="utf-8", errors="replace").splitlines():
        parts = line.split()
        if not parts:
            continue
        try:
            idx = int(float(parts[0]))
        except ValueError:
            continue
        key = class_key(lookup.get(idx))
        if key is not None:
            out[key] += 1
    return out


def round1(num: float, den: float) -> float | None:
    """``num ÷ den × 100`` rounded half-up to 1 decimal · den = 0 → None.

    Integer inputs are rounded exactly (no binary float drift: 6.25 → 6.3, 11.764… → 11.8).
    """
    if den == 0:
        return None
    if isinstance(num, int) and isinstance(den, int):
        tenths = (2000 * num + den) // (2 * den)  # floor(1000·num/den + 0.5)
        return tenths / 10
    from decimal import ROUND_HALF_UP, Decimal

    return float((Decimal(repr(num)) * 100 / Decimal(repr(den))).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def _pairs(answers: Iterable[Any], truths: Iterable[Any]) -> list[tuple[Any, Any]]:
    a, t = list(answers), list(truths)
    if len(a) != len(t):
        raise ValueError(f"answers ({len(a)}) and truths ({len(t)}) differ in length")
    return list(zip(a, t))


def status_agreement(answers: Iterable[Mapping[str, Any] | None], truths: Iterable[Mapping[str, Any]]) -> float | None:
    """% of images whose status from ``answer`` equals the status from the truth (1 decimal).

    ``answer`` None → always a mismatch (problem.md §6) · M = number of pairs · M = 0 → None.
    """
    pairs = _pairs(answers, truths)
    hit = sum(1 for a, t in pairs if a is not None and evaluate(a) == evaluate(t))
    return round1(hit, len(pairs))


def wape(answers: Iterable[Mapping[str, Any] | None], truths: Iterable[Mapping[str, Any]], key: str) -> float | None:
    """WAPE of one class (``cola``/``fanta``/``sprite``) or ``total`` (T) · Σ truth = 0 → None."""
    pairs = _pairs(answers, truths)
    if key == "total":
        f = total_of
    elif key in CLASSES:
        def f(c):
            return normalize_counts(c)[key]
    else:
        raise ValueError(f"unknown wape key {key!r}")
    err = sum(abs(f(a) - f(t)) for a, t in pairs)  # f(None) = 0
    den = sum(f(t) for _, t in pairs)
    return round1(err, den)


def quality_metrics(answers: Iterable[Mapping[str, Any] | None], truths: Iterable[Mapping[str, Any]]) -> dict[str, Any]:
    """All metrics of problem.md §6 in one dict."""
    pairs = _pairs(answers, truths)
    a = [p[0] for p in pairs]
    t = [p[1] for p in pairs]
    return {
        "M": len(pairs),
        "status_agreement": status_agreement(a, t),
        "wape_cola": wape(a, t, "cola"),
        "wape_fanta": wape(a, t, "fanta"),
        "wape_sprite": wape(a, t, "sprite"),
        "wape_total": wape(a, t, "total"),
    }
