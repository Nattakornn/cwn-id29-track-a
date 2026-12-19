#!/usr/bin/env python3
"""CoolerCheck · C4 (phase ``failover``) · failover test of configuration 3 (track A · hw-29a-9t631h).

README-final "Failover" (run after the c3 capacity is known, c3 workers + NGINX ``nginx.conf`` up):
  * N_f = max(1, ⌊capacity of c3 × 0.5⌋) closed-loop users (capacity recomputed from loadgen_raw.jsonl with
    summarize.py, i.e. the hw_checker definition; ``--capacity`` / ``--n-users`` override), think time 0,
    user u request j → ORDER[(u + j) % len(ORDER)], timeout 60 s, all through http://127.0.0.1:8080.
  * 90 s, no warm-up, second 0 = t0 = start of shooting (``level_start`` of every line).
  * at second 30 runs ``ai/serve/stop_all.sh --gpu1`` (all of 8201–8204 at once, F2) without pausing the load;
    at second 90 runs ``ai/serve/start_c3.sh --gpu1`` to bring the group back (``--no-restart`` skips it).
  * every request → one line ``config: "failover"`` in results/serving/loadgen_raw.jsonl (same writer/engine as
    loadgen.py: ``run_closed_loop`` · ``RawWriter``).
  * writes results/serving/failover_timeline.json: tag · t0_utc · stop_utc · restart_utc · stopped_upstreams ·
    n_users (+ run, windows, command exit codes, per-window error counts, nginx_error.log lines that show the
    82xx connect failures within 10 s after the stop).
  * pass = no error among requests that start in [40, 90) s. Then run summarize.py for summary.json.

Rented box:
    echo failover > ~/hw/PHASE
    export AI_API_KEY=...
    python3 ai/loadgen/failover.py            # ~95 s + restart time
    python3 ai/loadgen/summarize.py

CPU dry run (loopback mock NGINX, the stop/start commands are simulated, writes under /tmp/hw-dry;
needs ``pip install -r ai/loadgen/requirements.txt`` for aiohttp):
    python3 ai/loadgen/failover.py --dry-run --quick     # 9 s run, stop at second 3
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import shlex
import sys
import time
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
APP_DIR = HERE.parents[1]
for _p in (str(HERE), str(APP_DIR / "ai" / "eval")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import loadgen as LG  # noqa: E402
import summarize as S  # noqa: E402

PROG = "failover.py"
DURATION_S = 90
STOP_AT_S = 30
SETTLE_S = 40
GPU1_UPSTREAMS = [f"127.0.0.1:{p}" for p in (8201, 8202, 8203, 8204)]
SERVE_DIR = APP_DIR / "ai" / "serve"
DEFAULT_STOP = f"bash {SERVE_DIR / 'stop_all.sh'} --gpu1"
DEFAULT_START = f"bash {SERVE_DIR / 'start_c3.sh'} --gpu1"


def log(msg: str) -> None:
    print(f"[{PROG} {LG.iso_ms(time.time())}] {msg}", file=sys.stderr, flush=True)


def parse_args(argv=None):
    res = os.getenv("RESULTS_DIR", str(LG.HW_ROOT / "results"))
    ap = argparse.ArgumentParser(
        description="CoolerCheck C4: N_f closed-loop users for 90 s through NGINX, stop GPU 1 workers (82xx) at "
                    "second 30 → loadgen_raw.jsonl (config failover) + failover_timeline.json",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter)
    ap.add_argument("--url", default=os.getenv("LOADGEN_URL", LG.DEFAULT_URL))
    ap.add_argument("--hidden-dir", default=os.getenv("HIDDEN_DIR", str(LG.HW_ROOT / "hidden_eval")))
    ap.add_argument("--manifest", default=None, help="default: <hidden-dir>/manifest.csv")
    ap.add_argument("--results-dir", default=None,
                    help=f"serving files in <results-dir>/serving (default {res}; --dry-run: /tmp/hw-dry/results)")
    ap.add_argument("--tag", default=os.getenv("STUDENT_TAG", LG.DEFAULT_TAG))
    ap.add_argument("--nonce", default=os.getenv("NONCE", LG.DEFAULT_NONCE))
    ap.add_argument("--capacity", type=int, default=None,
                    help="c3 capacity (default: recomputed from loadgen_raw.jsonl, run 1)")
    ap.add_argument("--n-users", type=int, default=None, help="override N_f (normally derived from capacity)")
    ap.add_argument("--stop-cmd", default=os.getenv("FAILOVER_STOP_CMD", DEFAULT_STOP))
    ap.add_argument("--start-cmd", default=os.getenv("FAILOVER_START_CMD", DEFAULT_START))
    ap.add_argument("--no-restart", action="store_true", help="leave GPU 1 down after second 90")
    ap.add_argument("--timeout", type=float, default=LG.TIMEOUT_S)
    ap.add_argument("--force", action="store_true",
                    help="run although failover lines exist already (hw_checker keeps using run 1)")
    ap.add_argument("--no-sha-check", action="store_true")
    ap.add_argument("--phase-file", default=os.getenv("PHASE_FILE", str(LG.HW_ROOT / "PHASE")))
    ap.add_argument("--allow-non-local", action="store_true", help="local testing only")
    ap.add_argument("--dry-run", action="store_true",
                    help="CPU smoke test against a loopback mock NGINX; stop/start are simulated")
    ap.add_argument("--quick", action="store_true", help="with --dry-run: 9 s run, stop at 3 s, windows 3/4/9")
    args = ap.parse_args(argv)
    if args.quick and not args.dry_run:
        ap.error("--quick is only for --dry-run (the graded run is 90 s with the stop at second 30)")
    return args


def n_users_from(args, raw_path: Path) -> tuple[int, int | None]:
    if args.n_users is not None:
        if args.n_users < 1:
            raise SystemExit("--n-users must be ≥ 1")
        return args.n_users, args.capacity
    cap = args.capacity
    if cap is None:
        if not raw_path.is_file():
            raise SystemExit(f"{raw_path} not found: run loadgen.py --config c3 first or pass --capacity")
        c3 = S.config_summary(S.load_raw(raw_path), config="c3")
        if not c3["levels"]:
            raise SystemExit("no c3 levels in loadgen_raw.jsonl: run loadgen.py --config c3 first or pass --capacity")
        cap = c3["capacity"]
    return max(1, cap // 2), cap


async def run_cmd(cmd: str) -> tuple[int, str]:
    proc = await asyncio.create_subprocess_exec(*shlex.split(cmd), stdout=asyncio.subprocess.PIPE,
                                                stderr=asyncio.subprocess.STDOUT)
    out, _ = await proc.communicate()
    return proc.returncode, out.decode(errors="replace")[-2000:]


NGINX_TS = re.compile(r"^(\d{4}/\d\d/\d\d \d\d:\d\d:\d\d) \[(\w+)\]")


def nginx_error_evidence(path: Path, stop_epoch: float, upstreams: list[str]) -> list[str]:
    """error_log lines (local time, 1 s resolution) about a GPU 1 upstream in [stop − 1 s, stop + 10 s]."""
    if not path.is_file():
        return []
    hits = []
    with path.open(encoding="utf-8", errors="replace") as fh:
        for line in fh:
            m = NGINX_TS.match(line)
            if not m or not any(u in line for u in upstreams):
                continue
            ts = time.mktime(datetime.strptime(m.group(1), "%Y/%m/%d %H:%M:%S").timetuple())
            if stop_epoch - 1 <= ts <= stop_epoch + 11:
                hits.append(line.strip()[:300])
    return hits


async def scenario(args, *, url, api_key, bodies, order, n, run, writer, duration, stop_at,
                   stop_action, start_action) -> dict:
    clock = LG.WallClock()
    t0 = clock.now()
    tl: dict = {"t0_utc": LG.iso_ms(t0)}

    async def controller():
        await asyncio.sleep(max(0.0, t0 + stop_at - clock.now()))
        tl["stop_utc"] = LG.iso_ms(clock.now())
        log(f"second {clock.now() - t0:.2f}: stopping GPU 1 group")
        rc, out = await stop_action()
        tl["stop_done_utc"], tl["stop_rc"], tl["stop_output"] = LG.iso_ms(clock.now()), rc, out
        if rc != 0:
            log(f"WARNING stop command exit {rc}: {out[-300:]}")
        await asyncio.sleep(max(0.0, t0 + duration - clock.now()))
        if start_action is None:
            tl["restart_utc"] = None
            return
        tl["restart_utc"] = LG.iso_ms(clock.now())
        log(f"second {clock.now() - t0:.2f}: restarting GPU 1 group")
        rc, out = await start_action()
        tl["restart_done_utc"], tl["restart_rc"], tl["restart_output"] = LG.iso_ms(clock.now()), rc, out
        if rc != 0:
            log(f"WARNING start command exit {rc}: {out[-300:]}")

    ctl = asyncio.create_task(controller())
    level_start = await LG.run_closed_loop(url=url, api_key=api_key, bodies=bodies, order=order, n=n,
                                           duration_s=duration, config="failover", run=run, tag=args.tag,
                                           on_record=writer, timeout_s=args.timeout, clock=clock,
                                           level_start=t0)
    writer.flush()
    await ctl
    assert level_start == tl["t0_utc"]
    return tl


def main(argv=None) -> int:
    args = parse_args(argv)
    duration, stop_at, settle = (9, 3, 4) if args.quick else (DURATION_S, STOP_AT_S, SETTLE_S)
    if args.dry_run:
        import evalcore as E  # ai/eval/evalcore.py: mock NGINX + synthetic hidden set

        results = E.results_dir(args.results_dir, True)
        hidden = E.DRY_ROOT / "hidden_eval"
        if not (hidden / "manifest.csv").is_file():
            E.make_dry_hidden(hidden, hidden.parent / "hidden_truth.dry.csv", 24, seed=912017764)
        api_key = "dry-run-key"
    else:
        results = Path(args.results_dir or os.getenv("RESULTS_DIR", str(LG.HW_ROOT / "results"))).resolve()
        hidden = Path(args.hidden_dir)
        if not args.allow_non_local and not args.url.startswith("http://127.0.0.1:8080/"):
            raise SystemExit("failover must go through NGINX at http://127.0.0.1:8080")
        api_key = os.getenv("AI_API_KEY", "")
        if not api_key:
            raise SystemExit("set AI_API_KEY in the environment (NGINX answers 401 without it)")
        phase = Path(args.phase_file).expanduser()
        phase = phase.read_text().strip() if phase.is_file() else None
        if phase != "failover":
            log(f"WARNING phase is {phase!r}; README-final runs C4 in phase 'failover'")
        missing = [p for p in (8201, 8202, 8203, 8204)
                   if not (LG.HW_ROOT / "run" / "serve" / f"server_{p}.pid").is_file()]
        if missing:
            log(f"WARNING no pid file for GPU 1 ports {missing}: is c3 (start_c3.sh) running?")
    serving = results / "serving"
    raw_path = serving / "loadgen_raw.jsonl"
    tl_path = serving / "failover_timeline.json"

    if (args.dry_run and args.capacity is None and args.n_users is None
            and not (raw_path.is_file() and S.config_summary(S.load_raw(raw_path), config="c3")["levels"])):
        args.capacity = 8  # no dry c3 data: pretend capacity 8 → N_f 4
    n, cap = n_users_from(args, raw_path)
    prior = LG.existing_runs(raw_path)
    done_runs = [k for k in prior if k[0] == "failover"]
    if done_runs and not (args.force or args.dry_run):
        raise SystemExit(f"failover lines already in {raw_path} (hw_checker uses run 1); --force to add another run")
    run = prior.get(("failover", n), 0) + 1 if not done_runs else max(prior[k] for k in done_runs) + 1

    manifest = LG.read_manifest(Path(args.manifest) if args.manifest else hidden / "manifest.csv")
    order = LG.compute_order([r["id"] for r in manifest], args.nonce)
    bodies = LG.prepare_bodies(hidden, manifest, "trained", check_sha=not args.no_sha_check)
    log(f"c3 capacity={cap} → N_f={n} · run={run} · {duration} s, stop GPU 1 at second {stop_at} · "
        f"{len(order)} items · out={raw_path}")
    try:
        import aiohttp  # noqa: F401
    except ImportError:
        raise SystemExit("aiohttp missing: python3 -m pip install -r ai/loadgen/requirements.txt")

    writer = LG.RawWriter(raw_path)
    try:
        if args.dry_run:
            with E.MockNginx(api_key, log_dir=serving, tag=args.tag) as mock:
                async def stop_action():
                    mock.stop_gpu1()
                    return 0, "dry-run: mock GPU 1 group stopped"

                async def start_action():
                    mock.start_gpu1()
                    return 0, "dry-run: mock GPU 1 group started"

                log(f"DRY RUN: mock NGINX at {mock.url} (not a graded run)")
                tl = asyncio.run(scenario(args, url=mock.url, api_key=api_key, bodies=bodies, order=order, n=n,
                                          run=run, writer=writer, duration=duration, stop_at=stop_at,
                                          stop_action=stop_action,
                                          start_action=None if args.no_restart else start_action))
            err_log = serving / "mock_nginx_error.log"
        else:
            tl = asyncio.run(scenario(args, url=args.url, api_key=api_key, bodies=bodies, order=order, n=n,
                                      run=run, writer=writer, duration=duration, stop_at=stop_at,
                                      stop_action=lambda: run_cmd(args.stop_cmd),
                                      start_action=None if args.no_restart else (lambda: run_cmd(args.start_cmd))))
            err_log = serving / "nginx_error.log"
    finally:
        writer.close()

    recs = [r for r in writer.records if r["config"] == "failover"]
    stop_ms = LG.parse_iso(tl["stop_utc"])
    stats = S.failover_stats(recs, stop_ms, (stop_at, settle, duration))
    evidence = nginx_error_evidence(err_log, stop_ms / 1000, GPU1_UPSTREAMS)
    timeline = {
        "tag": args.tag,
        "t0_utc": tl["t0_utc"],
        "stop_utc": tl["stop_utc"],
        "restart_utc": tl.get("restart_utc"),
        "stopped_upstreams": GPU1_UPSTREAMS,
        "n_users": n,
        "run": run,
        "c3_capacity": cap,
        "duration_s": duration,
        "stop_at_s": round((stop_ms - LG.parse_iso(tl["t0_utc"])) / 1000, 3),
        "windows_s": [stop_at, settle, duration],
        "stop_cmd": "dry-run mock" if args.dry_run else args.stop_cmd,
        "stop_rc": tl.get("stop_rc"),
        "stop_done_utc": tl.get("stop_done_utc"),
        "start_cmd": None if args.no_restart else ("dry-run mock" if args.dry_run else args.start_cmd),
        "restart_rc": tl.get("restart_rc"),
        "restart_done_utc": tl.get("restart_done_utc"),
        "errors": {k: stats[k] for k in ("errors_0_30", "errors_30_40", "errors_40_90",
                                         "requests_0_30", "requests_30_40", "requests_40_90")},
        "pass": stats["pass"],
        "nginx_error_lines": evidence[:20],
        "dry_run": bool(args.dry_run),
    }
    tmp = tl_path.with_name(tl_path.name + ".tmp")
    tmp.write_text(json.dumps(timeline, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    os.replace(tmp, tl_path)
    log(f"stop at second {timeline['stop_at_s']} · errors [0,{stop_at})={stats['errors_0_30']} "
        f"[{stop_at},{settle})={stats['errors_30_40']} [{settle},{duration})={stats['errors_40_90']} · "
        f"pass={stats['pass']} · nginx_error lines for 82xx near the stop: {len(evidence)}")
    if abs(timeline["stop_at_s"] - stop_at) > 2:
        log("WARNING stop was more than 2 s away from the target second")
    if not evidence:
        log("WARNING no nginx_error.log line about 82xx within 10 s after the stop (needed for K11)")
    log(f"wrote {tl_path} → next: python3 ai/loadgen/summarize.py --raw {raw_path}")
    return 0 if stats["pass"] else 1


if __name__ == "__main__":
    sys.exit(main())
