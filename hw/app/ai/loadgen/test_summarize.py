#!/usr/bin/env python3
"""Self-test of summarize.py against the hw_checker definitions (stdlib unittest, no network, no aiohttp).

    python3 ai/loadgen/test_summarize.py          # from app/
    python3 -m unittest ai/loadgen/test_summarize.py
"""
from __future__ import annotations

import argparse
import gzip
import json
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import loadgen as LG  # noqa: E402
import summarize as S  # noqa: E402

T0 = 1_797_000_000.0  # 2026-12-xx, any epoch works


def rec(config, n, run, level_start, t_start, latency_ms=100, status=200, user=0, ended=True):
    """One loadgen_raw.jsonl line; times in seconds relative to T0."""
    ts = T0 + t_start
    return {"tag": LG.DEFAULT_TAG, "config": config, "n": n, "run": run, "user": user, "item_id": "x",
            "level_start": LG.iso_ms(T0 + level_start), "request_id": "a" * 32, "x_upstream": "127.0.0.1:8101",
            "status": status, "error": None if status == 200 else f"HTTP {status}",
            "t_start": LG.iso_ms(ts), "t_first": LG.iso_ms(ts + latency_ms / 1000) if ended else None,
            "t_end": LG.iso_ms(ts + latency_ms / 1000) if ended else None}


def level(config, n, run, start, latencies, errors=0, step=0.5):
    """Requests spread over the measuring window [start+10, start+70) plus warm-up / late noise."""
    out = [rec(config, n, run, start, start + 1, latency_ms=99_999)]          # warm-up: ignored
    t = start + 10
    for lat in latencies:
        out.append(rec(config, n, run, start, t, lat))
        t += step
    for _ in range(errors):
        out.append(rec(config, n, run, start, t, 5, status=502))
        t += step
    out.append(rec(config, n, run, start, start + 70, latency_ms=99_999))     # at 70 s: ignored
    return out


class Percentile(unittest.TestCase):
    def test_nearest_rank_examples(self):
        xs = list(range(1, 21))  # README-final: 20 values → p95 = 19th, p5 = 1st
        self.assertEqual(LG.nearest_rank(xs, 95), 19)
        self.assertEqual(LG.nearest_rank(xs, 5), 1)
        self.assertEqual(LG.nearest_rank([7], 95), 7)
        self.assertIsNone(LG.nearest_rank([], 95))
        self.assertEqual(LG.nearest_rank(range(1, 101), 95), 95)
        self.assertEqual(LG.nearest_rank(range(1, 102), 95), 96)  # ceil(95.95) = 96


class Levels(unittest.TestCase):
    def test_window_errors_throughput_pass(self):
        lats = [100] * 99 + [2000]
        recs = level("c1", 1, 1, 0, lats, errors=0)
        st = S.config_summary(recs, config="c1")["levels"][0]
        self.assertEqual(st["requests"], 100)              # warm-up and t_start = 70 s excluded
        self.assertEqual(st["errors"], 0)
        self.assertEqual(st["p95_ms"], 100)
        self.assertAlmostEqual(st["throughput_rps"], 100 / 60, places=3)
        self.assertTrue(st["pass"])

    def test_error_rate_boundary(self):
        # 1 error in 100 → 1.0 % → NOT < 1 % → fail · 1 error in 101 → 0.99 % → pass
        st = S.config_summary(level("c2", 4, 1, 0, [10] * 99, errors=1, step=0.1), config="c2")["levels"][0]
        self.assertEqual((st["requests"], st["errors"], st["error_rate_pct"], st["pass"]), (100, 1, 1.0, False))
        st = S.config_summary(level("c2", 4, 1, 0, [10] * 100, errors=1, step=0.1), config="c2")["levels"][0]
        self.assertEqual(st["errors"], 1)
        self.assertTrue(st["pass"])
        self.assertAlmostEqual(st["throughput_rps"], 100 / 60, places=3)  # errors are not throughput

    def test_p95_boundary_1000ms(self):
        ok = S.config_summary(level("c1", 2, 1, 0, [1000] * 20), config="c1")["levels"][0]
        bad = S.config_summary(level("c1", 2, 1, 0, [1001] * 20), config="c1")["levels"][0]
        self.assertTrue(ok["pass"])
        self.assertFalse(bad["pass"])

    def test_p95_only_successful_and_inflight_end_counts(self):
        recs = level("c1", 1, 1, 0, [100] * 19)
        recs.append(rec("c1", 1, 1, 0, 69.9, latency_ms=900))  # starts inside window, ends after: counted
        st = S.config_summary(recs, config="c1")["levels"][0]
        self.assertEqual(st["requests"], 20)
        self.assertEqual(st["p95_ms"], 100)                    # 19th of 20 sorted values
        recs.append(rec("c1", 1, 1, 0, 30, status=0, ended=False))  # timeout: error, no latency
        st = S.config_summary(recs, config="c1")["levels"][0]
        self.assertEqual((st["requests"], st["errors"]), (21, 1))

    def test_capacity_uses_first_run_only(self):
        recs = (level("c3", 1, 1, 0, [50] * 50) + level("c3", 2, 1, 100, [50] * 50)
                + level("c3", 4, 1, 200, [3000] * 50) + level("c3", 8, 1, 300, [3000] * 50)
                + level("c3", 4, 2, 400, [50] * 50))                     # rerun passes, ignored
        c3 = S.config_summary(recs, config="c3")
        self.assertEqual(c3["capacity"], 2)
        self.assertEqual([(lv["n"], lv["run"], lv["pass"]) for lv in c3["levels"]],
                         [(1, 1, True), (2, 1, True), (4, 1, False), (4, 2, True), (8, 1, False)])

    def test_capacity_zero_and_max_passing(self):
        self.assertEqual(S.config_summary(level("c1", 1, 1, 0, [5000] * 10), config="c1")["capacity"], 0)
        recs = level("c2", 1, 1, 0, [10] * 10) + level("c2", 2, 1, 100, [5000] * 10) + level("c2", 4, 1, 200, [10] * 10)
        self.assertEqual(S.config_summary(recs, config="c2")["capacity"], 4)  # highest N that passed


class Failover(unittest.TestCase):
    def fo(self):
        return [
            rec("failover", 4, 1, 0, 5, 100),                        # [0,30) ok
            rec("failover", 4, 1, 0, 10, 100, status=502),           # [0,30) error
            rec("failover", 4, 1, 0, 29.8, 400, status=502),         # started < 30, ends after stop → [30,40)
            rec("failover", 4, 1, 0, 29.0, 100, status=502),         # ended 29.1 < stop 29.5 → [0,30)
            rec("failover", 4, 1, 0, 28.0, 0, status=0, ended=False),  # no t_end → not finished → [30,40)
            rec("failover", 4, 1, 0, 35, 100, status=502),           # [30,40)
            rec("failover", 4, 1, 0, 40, 100),                       # [40,90)
            rec("failover", 4, 1, 0, 89.9, 100),                     # [40,90)
            rec("failover", 4, 1, 0, 90.0, 100, status=502),         # ≥ 90 s: not counted
        ]

    def test_windows(self):
        st = S.failover_stats(self.fo(), stop_ms=LG.parse_iso(LG.iso_ms(T0 + 29.5)))
        self.assertEqual((st["errors_0_30"], st["errors_30_40"], st["errors_40_90"]), (2, 3, 0))
        self.assertEqual((st["requests_0_30"], st["requests_30_40"], st["requests_40_90"]), (3, 3, 2))
        self.assertEqual(st["n_users"], 4)
        self.assertTrue(st["pass"])

    def test_fail_and_default_stop(self):
        recs = self.fo() + [rec("failover", 4, 1, 0, 50, 10, status=0, ended=False)]
        st = S.failover_stats(recs)  # stop assumed at second 30
        self.assertEqual(st["errors_40_90"], 1)
        self.assertFalse(st["pass"])

    def test_timeline_used_only_for_matching_run(self):
        recs = self.fo()
        tl = {"t0_utc": recs[0]["level_start"], "stop_utc": LG.iso_ms(T0 + 28.5)}
        st = S.failover_summary(recs, tl)
        # stop at 28.5: the 28.0/29.0/29.8 requests all straddle the stop → [30,40)
        self.assertEqual((st["errors_0_30"], st["errors_30_40"]), (1, 4))
        st = S.failover_summary(recs, {"t0_utc": LG.iso_ms(T0 + 999), "stop_utc": LG.iso_ms(T0 + 28.5)})
        self.assertIn("note", st)
        self.assertEqual(st["errors_30_40"], 3)


class SummaryFile(unittest.TestCase):
    def test_build_schema_and_check(self):
        recs = (level("c1", 1, 1, 0, [200] * 30) + level("c1", 2, 1, 100, [3000] * 30)
                + level("c1", 4, 1, 200, [3000] * 30)
                + level("c2", 1, 1, 300, [100] * 30) + level("c3", 1, 1, 400, [100] * 30)
                + [rec("failover", 1, 1, 500, 501, 100)])
        s = S.build_summary(recs)
        self.assertEqual(s["slo"]["p95_ms"], 1000)
        for cfg in ("c1", "c2", "c3"):
            self.assertIn("capacity", s[cfg])
            for lv in s[cfg]["levels"]:
                for k in ("n", "run", "requests", "error_rate_pct", "throughput_rps", "pass", "p95_ms"):
                    self.assertIn(k, lv)
        self.assertEqual((s["c1"]["capacity"], s["c2"]["capacity"], s["c3"]["capacity"]), (1, 1, 1))
        for k in ("n_users", "errors_0_30", "errors_30_40", "errors_40_90", "pass"):
            self.assertIn(k, s["failover"])
        self.assertEqual(S.compare(s, s), [])
        bad = json.loads(json.dumps(s))
        bad["c1"]["levels"][0]["throughput_rps"] *= 1.02
        bad["c2"]["capacity"] = 2
        self.assertEqual(len(S.compare(bad, s)), 2)
        ok = json.loads(json.dumps(s))
        ok["c1"]["levels"][0]["throughput_rps"] *= 1.005  # within 1 %
        self.assertEqual(S.compare(ok, s), [])

    def test_cli_roundtrip_with_gzip(self):
        recs = level("c1", 1, 1, 0, [100] * 20) + [rec("failover", 2, 1, 100, 140, 50)]
        with tempfile.TemporaryDirectory() as d:
            raw = Path(d) / "loadgen_raw.jsonl"
            with gzip.open(str(raw) + ".gz", "wt", encoding="utf-8") as fh:
                fh.writelines(json.dumps(r) + "\n" for r in recs)
            (Path(d) / "failover_timeline.json").write_text(json.dumps(
                {"t0_utc": LG.iso_ms(T0 + 100), "stop_utc": LG.iso_ms(T0 + 130)}))
            self.assertEqual(S.main(["--raw", str(raw)]), 0)
            out = json.loads((Path(d) / "summary.json").read_text())
            self.assertEqual(out["c1"]["capacity"], 1)
            self.assertEqual(out["failover"]["stop_utc"], LG.iso_ms(T0 + 130))
            self.assertEqual(S.main(["--raw", str(raw), "--check"]), 0)


if __name__ == "__main__":
    unittest.main(verbosity=1)
