# ai/eval + ai/loadgen (F3) · CoolerCheck แทร็ก A · `hw-29a-9t631h`

วัดคุณภาพ (M3 · C2) · Failover (C4) · สรุป Serving (C3/C4) · ทุกสคริปต์มี `--help` · รันจาก `app/` (`cd ~/hw/app`) · ยิงผ่าน NGINX `http://127.0.0.1:8080` เท่านั้น · key อ่านจาก `AI_API_KEY` ใน environment (ห้ามเขียนลงไฟล์)

| ไฟล์ | ขั้น · ช่วง (`~/hw/PHASE`) | เขียน |
|---|---|---|
| `ai/eval/eval_val.py` | M3 · `eval` | `results/train/val_predictions.jsonl` (baseline + trained · มี `truth`) · `results/train/val-metrics.json` |
| `ai/eval/eval_hidden.py` | C2 · `eval` | `results/quality/baseline_predictions.jsonl` · `results/quality/predictions.jsonl` · `results/quality/manifest.csv` |
| `ai/eval/compute_metrics.py` | M4 / ตรวจเอง | `status_agreement` · `wape_*` ต่อโมเดล + ตรวจ schema / ครบตาม manifest / `answer` = นับใหม่จาก `raw` / (ตัวเลือก) K7 กับ `nginx_access.log` |
| `ai/loadgen/loadgen.py` | C3 · `load` | `results/serving/loadgen_raw.jsonl` (config c1/c2/c3) |
| `ai/loadgen/failover.py` | C4 · `failover` | `loadgen_raw.jsonl` (config `failover`) · `results/serving/failover_timeline.json` |
| `ai/loadgen/summarize.py` | C3/C4 | `results/serving/summary.json` (นิยามของ hw_checker · `--check` เทียบไฟล์เดิม ±1 %) |
| `ai/eval/evalcore.py` | – | โค้ดร่วม: client 4 คำขอพร้อมกัน · mock NGINX สำหรับ dry run |

กติกาที่โค้ดบังคับ: ORDER = `sorted(ids, key=sha256(f"{NONCE}:{id}"))` (`loadgen.compute_order`) · 1 คำขอต่อรายการ ไม่ลองซ้ำ · 4 คำขอพร้อมกัน · timeout 60 วินาที · รายการที่ล้มเหลวยังมี 1 บรรทัด (`answer: null` + `error`) · `request_id` / `x_upstream` คัดลอกจาก header `X-Request-Id` / `X-Upstream` · `answer` = จำนวนกรอบที่ `conf` ≥ `raw.conf_threshold` (`ai/common/rules.count_answer`) · ไม่ยอมเขียนทับไฟล์ผลเดิม (ต้อง `--force`)

## ลำดับบนเครื่องเช่า

```bash
python3 -m pip install -r ai/loadgen/requirements.txt          # aiohttp (loadgen/failover)
read -rsp 'AI_API_KEY ' AI_API_KEY && echo && export AI_API_KEY
(cd ai/serve && ./start_c3.sh && ./switch_config.sh c3)          # F2

echo eval > ~/hw/PHASE
python3 ai/eval/eval_val.py                                      # M3: 486 × 2 คำขอ
python3 ai/eval/eval_hidden.py                                   # C2: baseline → trained
python3 ai/eval/compute_metrics.py ~/hw/results/train/val_predictions.jsonl
python3 ai/eval/compute_metrics.py ~/hw/results/quality/baseline_predictions.jsonl \
    ~/hw/results/quality/predictions.jsonl --nginx-log ~/hw/results/serving/nginx_access.log --strict

echo load > ~/hw/PHASE                                           # c1 → c2 → c3 ตาม ai/serve/README.md
python3 ai/loadgen/summarize.py                                  # ดูความจุ c3

echo failover > ~/hw/PHASE                                       # c3 ต้องเปิดอยู่
python3 ai/loadgen/failover.py                                   # N_f = max(1, ⌊cap_c3 × 0.5⌋) · 90 s · stop_all.sh --gpu1 ที่วินาที 30
python3 ai/loadgen/summarize.py && python3 ai/loadgen/summarize.py --check
```

`failover.py` เรียก `ai/serve/stop_all.sh --gpu1` ที่วินาที 30 โดยไม่หยุดยิง และ `ai/serve/start_c3.sh --gpu1` ที่วินาที 90 (`--stop-cmd` / `--start-cmd` / `--no-restart` เปลี่ยนได้) · เขียนบรรทัด `nginx_error.log` ที่เกี่ยวกับ 82xx ภายใน 10 วินาทีหลังหยุดลงใน timeline เพื่อดู K11 · exit 1 เมื่อ error ช่วง [40, 90) > 0

`summarize.py` นับคำขอของขั้นจาก `t_start` ∈ [เริ่มขั้น + 10 s, + 70 s) · p95 แบบ nearest-rank บนคำขอสำเร็จ · ผ่าน = p95 ≤ 1000 ms และ error < 1 % · ความจุใช้ `run` = 1 เท่านั้น · Failover: คำขอที่เริ่มก่อนวินาที 30 แต่ยังไม่จบตอนหยุด (`t_end` หลัง `stop_utc` หรือไม่มี `t_end`) นับเป็นช่วง [30, 40)

## Dry run บน CPU (ไม่ต้องมี GPU · key · weights · เขียนใต้ `/tmp/hw-dry`)

```bash
python3 ai/eval/eval_hidden.py --dry-run          # hidden set สังเคราะห์ + mock NGINX บนพอร์ตว่าง
python3 ai/eval/compute_metrics.py /tmp/hw-dry/results/quality/*predictions.jsonl --truth /tmp/hw-dry/hidden_truth.dry.csv \
    --nginx-log /tmp/hw-dry/results/serving/mock_nginx_access.log --strict
python3 ai/train/prepare_data.py --dry-run && python3 ai/eval/eval_val.py --dry-run
python3 ai/loadgen/failover.py --dry-run --quick  # ต้องมี aiohttp · 9 วินาที หยุดที่วินาที 3
python3 ai/loadgen/summarize.py --raw /tmp/hw-dry/results/serving/loadgen_raw.jsonl --stdout
python3 ai/loadgen/test_summarize.py && python3 ai/eval/test_compute_metrics.py
```

mock NGINX ใช้เฉพาะ `--dry-run` · ไฟล์ของ dry run มี `dry_run: true` หรืออยู่ใต้ `/tmp/hw-dry` และสคริปต์ปฏิเสธการเขียน dry run ลง `/root/hw/results`
