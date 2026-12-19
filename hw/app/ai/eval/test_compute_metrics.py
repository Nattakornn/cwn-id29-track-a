#!/usr/bin/env python3
"""Self-test of compute_metrics.py (problem.md §6 worked example + schema checks). stdlib only.

    python3 ai/eval/test_compute_metrics.py       # from app/
"""
from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import compute_metrics as CM  # noqa: E402


def line(i, model, answer, truth=None, conf=0.9, rid=None):
    boxes = []
    if answer is not None:
        for key, cls in (("cola", "coca-cola"), ("fanta", "fanta"), ("sprite", "sprite")):
            boxes += [{"cls": cls, "conf": round(conf - 0.01 * k, 4), "xyxy": [0, 0, 1, 1]} for k in range(answer[key])]
        boxes.append({"cls": "fanta", "conf": 0.12, "xyxy": [0, 0, 1, 1]})  # below threshold: not counted
    rec = {"tag": CM.TAG, "id": i, "model": model, "request_id": rid or f"{abs(hash((i, model))):032x}"[-32:],
           "x_upstream": "127.0.0.1:8101", "t_send": "2026-12-20T08:15:30.123Z", "t_recv": "2026-12-20T08:15:30.171Z",
           "status": 200 if answer is not None else 0,
           "raw": {"boxes": boxes, "conf_threshold": 0.25, "imgsz": 640} if answer is not None else {},
           "answer": answer, "error": None if answer is not None else "timeout > 60 s"}
    if truth is not None:
        rec["truth"] = truth
    return rec


C = lambda a, f, s: {"cola": a, "fanta": f, "sprite": s}  # noqa: E731
TRUTH = [C(8, 6, 6), C(12, 12, 0), C(3, 3, 3), C(10, 9, 8)]
ANS = [C(8, 6, 5), C(12, 11, 0), C(3, 3, 4), C(10, 9, 8)]


class WorkedExample(unittest.TestCase):
    def write(self, d, name, recs):
        p = Path(d) / name
        p.write_text("".join(json.dumps(r) + "\n" for r in recs))
        return p

    def test_problem_md_example_inline_truth(self):
        with tempfile.TemporaryDirectory() as d:
            recs = [line(f"i{k}", "trained", a, t) for k, (a, t) in enumerate(zip(ANS, TRUTH))]
            recs += [line(f"i{k}", "baseline", C(1, 1, 1) if k else None, t) for k, t in enumerate(TRUTH)]
            rep = CM.run([self.write(d, "val_predictions.jsonl", recs)], manifest=None, truth_path=None, tag=CM.TAG)
            fr = next(iter(rep["files"].values()))["models"]
            m = fr["trained"]["metrics"]
            self.assertEqual((m["status_agreement"], m["wape_sprite"], m["wape_total"]), (50.0, 11.8, 3.8))
            self.assertEqual(fr["trained"]["issues"], 0)
            self.assertEqual(fr["baseline"]["null_answers"], 1)
            self.assertEqual(rep["comparison"]["trained_status_agreement"], 50.0)
            self.assertTrue(rep["ok"])

    def test_truth_file_manifest_and_missing(self):
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "manifest.csv").write_text("id,sha256\n" + "".join(f"i{k},x\n" for k in range(4)))
            (Path(d) / "truth.csv").write_text("id,coca-cola,fanta,sprite\n"
                                               + "".join(f"i{k},{t['cola']},{t['fanta']},{t['sprite']}\n"
                                                         for k, t in enumerate(TRUTH)))
            p = self.write(d, "predictions.jsonl", [line(f"i{k}", "trained", a) for k, a in enumerate(ANS[:3])])
            rep = CM.run([p], manifest=None, truth_path=Path(d) / "truth.csv", tag=CM.TAG)
            r = rep["files"][str(p)]["models"]["trained"]
            self.assertEqual(r["missing"], 1)              # i3 has no line → counts as wrong, check fails
            self.assertEqual(r["metrics"]["status_agreement"], 25.0)
            self.assertFalse(rep["ok"])

    def test_detects_bad_answer_and_constant_conf(self):
        with tempfile.TemporaryDirectory() as d:
            bad = line("i0", "trained", C(1, 0, 0))
            bad["answer"] = C(2, 0, 0)                     # not the recount of raw
            other = line("i1", "trained", C(0, 0, 0))
            other["raw"]["boxes"] = []
            p = self.write(d, "predictions.jsonl", [bad, other])
            rep = CM.run([p], manifest=None, truth_path=None, tag=CM.TAG)
            ex = " ".join(rep["files"][str(p)]["models"]["trained"]["issue_examples"])
            self.assertIn("recount", ex)
            self.assertFalse(rep["ok"])


if __name__ == "__main__":
    unittest.main(verbosity=1)
