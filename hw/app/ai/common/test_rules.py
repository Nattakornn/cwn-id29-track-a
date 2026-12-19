"""Self-test of ai/common/rules.py · every boundary of TEST-DATA.md §2 + problem.md §5, §6.

Run from app/ (stdlib unittest, pytest also collects it):
    python3 -m ai.common.test_rules          # or: python3 ai/common/test_rules.py · pytest ai/common
"""
from __future__ import annotations

import os
import re
import sys
import tempfile
import unittest
from pathlib import Path

if __package__ in (None, ""):  # allow `python3 ai/common/test_rules.py`
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from ai.common.rules import (  # noqa: E402
    THRESHOLD_GRID, count_answer, counts_from_yolo_label, evaluate, quality_metrics, round1,
    status_agreement, wape,
)

# TEST-DATA.md §2 · (TC id, file, T, N, expected status) – identical to web/tests/rules.test.ts BUG_MODE=0
BOUNDARY = [
    ("TC-R1-1", "a3_f3_s3.jpg", 9, 3, "ALERT"),
    ("TC-R1-2", "a4_f3_s3.jpg", 10, 3, "WARN"),
    ("TC-R1-3", "a5_f3_s3.jpg", 11, 3, "WARN"),
    ("TC-R1-4", "a7_f6_s6.jpg", 19, 6, "WARN"),
    ("TC-R1-5", "a8_f6_s6.jpg", 20, 6, "OK"),
    ("TC-R1-6", "a9_f6_s6.jpg", 21, 6, "OK"),
    ("TC-R2-1", "a12_f12_s0.jpg", 24, 0, "ALERT"),
    ("TC-R3-1", "a12_f12_s1.jpg", 25, 1, "WARN"),
    ("TC-R3-2", "a12_f12_s2.jpg", 26, 2, "WARN"),
    ("TC-R3-3", "a12_f12_s3.jpg", 27, 3, "OK"),
    ("TC-R3-4", "a12_f12_s4.jpg", 28, 4, "OK"),
    ("TC-R4-1", "a0_f0_s0.jpg", 0, 0, "INVALID"),
    ("TC-R4-2", "a1_f0_s0.jpg", 1, 0, "ALERT"),
    ("TC-R4-3", "a1_f1_s0.jpg", 2, 0, "ALERT"),
    ("TC-R4-4", "a20_f18_s6.jpg", 44, 6, "OK"),
    ("TC-R4-5", "a20_f19_s6.jpg", 45, 6, "OK"),
    ("TC-R4-6", "a20_f20_s6.jpg", 46, 6, "INVALID"),
    ("TC-PRI-1", "a0_f0_s0_p.jpg", 0, 0, "INVALID"),
    ("TC-PRI-2", "a30_f15_s1.jpg", 46, 1, "INVALID"),
    ("TC-PRI-3", "a3_f3_s3_p.jpg", 9, 3, "ALERT"),
    ("TC-MOCK-1", "cooler.jpg", 24, 8, "OK"),
]


def mock_counts(filename: str) -> dict:
    """Same filename parser as mock-ai (TEST-DATA.md §1)."""
    m = re.match(r"^a(\d+)_f(\d+)_s(\d+)(_[^.]*)?\.(jpe?g|png)$", filename, re.I)
    if not m:
        return {"cola": 8, "fanta": 8, "sprite": 8}
    return {"cola": int(m[1]), "fanta": int(m[2]), "sprite": int(m[3])}


def mock_raw(c: dict, conf: float = 0.9, thr: float = 0.25) -> dict:
    boxes = []
    for cls, k in (("coca-cola", "cola"), ("fanta", "fanta"), ("sprite", "sprite")):
        boxes += [{"cls": cls, "conf": conf, "xyxy": [0, 0, 10, 10]} for _ in range(c[k])]
    return {"model": "trained", "imgsz": 640, "conf_threshold": thr, "width": 640, "height": 360,
            "boxes": boxes, "infer_ms": 1}


class TestBoundaries(unittest.TestCase):
    def test_test_data_section2(self):
        self.assertEqual(len(BOUNDARY), 21)
        for tc, name, t, n, want in BOUNDARY:
            with self.subTest(tc=tc):
                c = mock_counts(name)
                self.assertEqual(sum(c.values()), t)
                self.assertEqual(min(c.values()), n)
                self.assertEqual(evaluate(c), want)
                # end to end through the raw answer like the web does (countAnswer → evaluate)
                self.assertEqual(evaluate(count_answer(mock_raw(c))), want)

    def test_problem_boundary_table(self):
        # problem.md §5 "ตารางค่าขอบ" incl. the R2 row (N = 1 line)
        table = {
            (7, 6, 6): "WARN", (8, 6, 6): "OK", (9, 6, 6): "OK",
            (3, 3, 3): "ALERT", (4, 3, 3): "WARN", (5, 3, 3): "WARN",
            (12, 12, 0): "ALERT", (12, 12, 1): "WARN", (12, 12, 2): "WARN",
            (12, 12, 3): "OK", (12, 12, 4): "OK",
            (20, 18, 6): "OK", (20, 19, 6): "OK", (20, 20, 6): "INVALID",
            (0, 0, 0): "INVALID", (1, 0, 0): "ALERT", (1, 1, 0): "ALERT",
        }
        for (a, f, s), want in table.items():
            with self.subTest(c=(a, f, s)):
                self.assertEqual(evaluate({"cola": a, "fanta": f, "sprite": s}), want)

    def test_g7_priority(self):
        self.assertEqual(evaluate({"cola": 0, "fanta": 0, "sprite": 0}), "INVALID")   # R2 + R4
        self.assertEqual(evaluate({"cola": 30, "fanta": 15, "sprite": 1}), "INVALID")  # R3 + R4
        self.assertEqual(evaluate({"cola": 3, "fanta": 3, "sprite": 3}), "ALERT")    # R1 ALERT, N = 3
        self.assertEqual(evaluate({"cola": 46, "fanta": 0, "sprite": 0}), "INVALID")  # R2 + R4
        self.assertEqual(evaluate({"cola": 9, "fanta": 9, "sprite": 1}), "WARN")     # T 19 WARN + R3 WARN
        self.assertEqual(evaluate({"cola": 15, "fanta": 15, "sprite": 1}), "WARN")   # R1 OK + R3 WARN
        self.assertEqual(evaluate(None), "INVALID")                                   # null → zeros

    def test_exhaustive_against_spec(self):
        """Every (cola, fanta, sprite) up to 47 each vs. a literal re-statement of R1–R4 + G7."""
        rank = {"INVALID": 3, "ALERT": 2, "WARN": 1, "OK": 0}
        for a in range(48):
            for f in range(48):
                for s in range(0, 48, 3 if a + f > 50 else 1):
                    t, n = a + f + s, min(a, f, s)
                    hits = ["OK" if t >= 20 else "WARN" if t >= 10 else "ALERT"]  # R1
                    if n == 0:
                        hits.append("ALERT")  # R2
                    if n in (1, 2):
                        hits.append("WARN")  # R3
                    if t == 0 or t > 45:
                        hits.append("INVALID")  # R4
                    want = max(hits, key=rank.get)
                    self.assertEqual(evaluate({"cola": a, "fanta": f, "sprite": s}), want, (a, f, s))


class TestCountAnswer(unittest.TestCase):
    def test_threshold_inclusive_and_alias(self):
        raw = {"conf_threshold": 0.5, "boxes": [
            {"cls": "coca-cola", "conf": 0.5, "xyxy": [0, 0, 1, 1]},   # == threshold → counted
            {"cls": "coca-cola", "conf": 0.4999, "xyxy": [0, 0, 1, 1]},
            {"cls": "Coca-Cola ", "conf": 0.9, "xyxy": [0, 0, 1, 1]},  # trim + lower-case
            {"cls": "fanta", "conf": 0.7, "xyxy": [0, 0, 1, 1]},
            {"cls": "sprite", "conf": 0.1, "xyxy": [0, 0, 1, 1]},
            {"cls": "pepsi", "conf": 0.99, "xyxy": [0, 0, 1, 1]},      # other class ignored
            {"cls": "fanta", "conf": "0.9"},                            # malformed conf ignored
            "garbage",
        ]}
        self.assertEqual(count_answer(raw), {"cola": 2, "fanta": 1, "sprite": 0})
        # explicit threshold overrides raw["conf_threshold"]
        self.assertEqual(count_answer(raw, 0.1), {"cola": 3, "fanta": 1, "sprite": 1})
        self.assertEqual(count_answer(raw, 0.9), {"cola": 1, "fanta": 0, "sprite": 0})

    def test_default_and_shapes(self):
        boxes = [{"cls": "sprite", "conf": 0.25}, {"cls": "sprite", "conf": 0.2}]
        self.assertEqual(count_answer({"boxes": boxes}), {"cola": 0, "fanta": 0, "sprite": 1})  # 0.25 default
        self.assertEqual(count_answer(boxes, 0.2), {"cola": 0, "fanta": 0, "sprite": 2})        # bare list
        self.assertEqual(count_answer([("cola", 0.3), ("fanta", 0.95)], 0.3), {"cola": 1, "fanta": 1, "sprite": 0})
        self.assertEqual(count_answer(None), {"cola": 0, "fanta": 0, "sprite": 0})
        self.assertEqual(count_answer({"boxes": "x"}), {"cola": 0, "fanta": 0, "sprite": 0})

    def test_grid(self):
        self.assertEqual(len(THRESHOLD_GRID), 17)
        self.assertEqual(THRESHOLD_GRID[0], 0.10)
        self.assertEqual(THRESHOLD_GRID[-1], 0.90)
        self.assertIn(0.35, THRESHOLD_GRID)
        self.assertEqual(list(THRESHOLD_GRID), sorted(set(THRESHOLD_GRID)))


class TestMetrics(unittest.TestCase):
    def test_problem_worked_example(self):
        truth = [{"cola": 8, "fanta": 6, "sprite": 6}, {"cola": 12, "fanta": 12, "sprite": 0},
                 {"cola": 3, "fanta": 3, "sprite": 3}, {"cola": 10, "fanta": 9, "sprite": 8}]
        ans = [{"cola": 8, "fanta": 6, "sprite": 5}, {"cola": 12, "fanta": 11, "sprite": 0},
               {"cola": 3, "fanta": 3, "sprite": 4}, {"cola": 10, "fanta": 9, "sprite": 8}]
        self.assertEqual(status_agreement(ans, truth), 50.0)
        self.assertEqual(wape(ans, truth, "sprite"), 11.8)
        self.assertEqual(wape(ans, truth, "total"), 3.8)
        m = quality_metrics(ans, truth)
        self.assertEqual(m["M"], 4)
        self.assertEqual(m["wape_cola"], 0.0)
        self.assertEqual(m["wape_fanta"], 3.3)  # 1 ÷ (6+12+3+9 = 30) × 100

    def test_null_answer(self):
        truth = [{"cola": 0, "fanta": 0, "sprite": 0}, {"cola": 9, "fanta": 7, "sprite": 5}]
        # null is a mismatch even when the truth is INVALID (zeros) – and counts as 0 for WAPE
        self.assertEqual(status_agreement([None, {"cola": 9, "fanta": 7, "sprite": 5}], truth), 50.0)
        self.assertEqual(wape([None, None], truth, "total"), 100.0)
        self.assertIsNone(status_agreement([], []))
        with self.assertRaises(ValueError):
            status_agreement([None], [])

    def test_round_half_up(self):
        self.assertEqual(round1(1, 16), 6.3)     # 6.25 → 6.3 (G9 style)
        self.assertEqual(round1(2, 3), 66.7)
        self.assertEqual(round1(82, 137), 59.9)
        self.assertEqual(round1(1, 8), 12.5)
        self.assertEqual(round1(1, 1600), 0.1)  # 0.0625 → 0.1
        self.assertIsNone(round1(0, 0))
        self.assertEqual(round1(0.5, 4.0), 12.5)


class TestYoloLabels(unittest.TestCase):
    def test_counts_by_name(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "x.txt"
            p.write_text("0 0.5 0.5 0.1 0.1\n2 0.1 0.1 0.1 0.1\n2 0.2 0.2 0.1 0.1\n\n7 0 0 0 0\n1 .3 .3 .1 .1\n")
            self.assertEqual(counts_from_yolo_label(p, ["coca-cola", "fanta", "sprite"]),
                             {"cola": 1, "fanta": 1, "sprite": 2})
            # a different index order in data.yaml is resolved by NAME
            self.assertEqual(counts_from_yolo_label(p, {0: "sprite", 1: "coca-cola", 2: "fanta"}),
                             {"cola": 1, "fanta": 2, "sprite": 1})
            self.assertEqual(counts_from_yolo_label(Path(d) / "missing.txt", ["coca-cola"]),
                             {"cola": 0, "fanta": 0, "sprite": 0})


if __name__ == "__main__":
    unittest.main(verbosity=1 if os.environ.get("QUIET") else 2)
