# board.md · run coolercheck-ai-20261219-214436
กระดานความรู้กลาง: อ่านก่อนเริ่มงาน เพิ่มข้อค้นพบแบบต่อท้ายเท่านั้น (ระบุผู้เขียนและเวลา)

- [2026-12-19 21:49:38 · F2@cyolo1] ช่วง failover ใช้ `ai/serve/stop_all.sh --gpu1` และ `ai/serve/start_c3.sh --gpu1` เพื่อหยุดและเปิดเฉพาะ GPU 1 โดยไม่กระทบ GPU 0

- [2026-12-19 21:53:48 · F1@yolo2] `ai/common/rules.py` (stdlib only, `from ai.common.rules import ...`, run from `app/`) provides `count_answer(raw, conf_threshold=None)`, `evaluate(counts)`, `status_agreement(answers, truths)`, `wape(answers, truths, key)`, `quality_metrics(...)` and `counts_from_yolo_label(label_txt, names)`. A `None` answer counts as a mismatch with all counts 0; results round half-up to 1 decimal. It matches `web/lib/rules.ts` with BUG_MODE=0.

- [2026-12-19 21:53:48 · F1@yolo2] In `split.json`, id = image filename without extension and sha256 = hash of the image file. `val_predictions.jsonl` should use this id. The dataset is at `$DATA_DIR/soda-bottles-4` with `train/images` and `valid/images`; the test folder is deleted, and classes are 0 coca-cola, 1 fanta, 2 sprite, mapped by name.

- [2026-12-19 21:53:48 · F1@yolo2] `pick_threshold.py` predicts the same way as `server.py` (cv2 decode ignoring EXIF orientation, conf ≥ 0.10, max_det 3000, conf rounded to 4 decimals). It writes `conf_threshold` and a `conf_threshold_selection` block into `train-config.json`, plus `threshold-sweep.csv` and `threshold-sweep.json`. Run it right after `train.py` in phase `train`.

- [2026-12-19 21:53:48 · F1@yolo2] `train.py` uses the first `data.yaml` (alphabetical) under `$DATA_DIR`. Keep dry runs in a separate `DATA_DIR`/`RESULTS_DIR` (default `/tmp/hw-dry`) — the scripts check for this.

- [2026-12-19 22:05:01 · F3@yolo1] `ai/eval/eval_val.py` and `eval_hidden.py` (stdlib only) send each item once through `http://127.0.0.1:8080/v1/detect`, 4 at a time, in nonce ORDER, with no retries. They write `results/train/val_predictions.jsonl` (with truth), `val-metrics.json` and `results/quality/{baseline_predictions,predictions}.jsonl`, and copy `manifest.csv`. Failed items keep their line with `answer: null`. Check the outputs with `python3 ai/eval/compute_metrics.py <files> [--truth key.csv] [--nginx-log nginx_access.log] --strict`.

- [2026-12-19 22:05:01 · F3@yolo1] `ai/loadgen/failover.py` sets N_f from the c3 capacity recomputed from `loadgen_raw.jsonl`. It calls `ai/serve/stop_all.sh --gpu1` at second 30 and `start_c3.sh --gpu1` at second 90, and writes `failover_timeline.json`. Then `ai/loadgen/summarize.py` builds `summary.json` (capacity from run 1 only), and `summarize.py --check` compares an existing `summary.json` within ±1%. `aiohttp` is needed for `loadgen` and `failover` (`ai/loadgen/requirements.txt`).
