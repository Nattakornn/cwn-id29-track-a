# ai/train · CoolerCheck ระยะ M (แทร็ก A · `hw-29a-9t631h`)

เตรียมข้อมูล → เทรน YOLO11s → เลือก `conf_threshold` บน validation · ทุกสคริปต์มี `--help` และรัน dry-run บน CPU ได้

| ไฟล์ | หน้าที่ | ช่วง (`~/hw/PHASE`) | เขียนลง `$RESULTS_DIR/train/` |
|---|---|---|---|
| `prepare_data.py` | ดาวน์โหลด `roboflow-100/soda-bottles` รุ่น 4 · ใช้ train 1,547 + val 486 · ลบ test (216) | `setup` | `split.json` · `data.yaml` · `DATA-CARD.md` |
| `train.py` | fine-tune `yolo11s.pt` ≥ 10 epoch ภายใน 50 นาที · `baseline.pt` = จบ epoch 3 | `train` | `train-log.csv` · `val-log.csv` · `train-config.json` · `model-card.json` · `curves.png` · `weights/best.pt` · `weights/baseline.pt` |
| `pick_threshold.py` | ลอง `conf_threshold` 0.10–0.90 ทีละ 0.05 บน val เลือกค่าที่ `status_agreement` สูงสุด | `train` (ต่อจาก `train.py` ทันที) | `train-config.json` (`conf_threshold`) · `threshold-sweep.csv` · `threshold-sweep.json` |
| `../common/rules.py` | กติกา R1–R4 + G7 · `count_answer` · `status_agreement` · WAPE (ตรงกับ `web/lib/rules.ts`) | – | – |

ค่าตั้งต้น: `DATA_DIR=/root/hw/data` · `RESULTS_DIR=/root/hw/results` · SEED `912017764` (จาก nonce) · ห้ามใช้ Test Set ในการเทรน เลือก checkpoint หรือเลือก `conf_threshold`

## ลำดับคำสั่งบนเครื่องเช่า (Ubuntu · Python 3.11 · 2 GPU)

รันจากโฟลเดอร์ `app/` (`cd ~/hw/app`) และเปิด `recorder.py` ตาม README-final ก่อนเริ่ม

### 1 · setup (ติดตั้ง + ข้อมูล · 5–15 นาที)

```bash
mkdir -p ~/hw/results && echo setup > ~/hw/PHASE
python3 -m pip install -r ai/train/requirements.txt        # torch ใช้ของ image (CUDA) เดิม
python3 -c "import torch; print(torch.__version__, torch.cuda.device_count())"   # ต้องได้ 2
python3 -m ai.common.test_rules                             # ต้องขึ้น OK

set -a; . ./.env; set +a                                    # มี ROBOFLOW_API_KEY (ห้าม commit .env)
python3 ai/train/prepare_data.py                            # → data/soda-bottles-4 + results/train/{split.json,data.yaml,DATA-CARD.md}
```

- สคริปต์หยุดพร้อม exit 1 ถ้าจำนวนภาพไม่ใช่ train 1,547 · val 486 (รุ่น dataset ผิด)
- รันซ้ำได้: ถ้าดาวน์โหลดแล้วจะไม่โหลดใหม่ (`--force-download` เพื่อโหลดใหม่) · split.json ที่ได้เหมือนเดิม
- ไม่มีแพ็กเกจ `roboflow` ก็ได้ สคริปต์ใช้ REST API ของ Roboflow แทน (`--method rest`)
- ใช้ไฟล์ที่ดาวน์โหลดไว้แล้ว: `--source-dir /path/to/soda-bottles-4`
- เลขคลาสยึดชื่อ: ถ้า `data.yaml` ของ Roboflow เรียงต่างจาก `coca-cola`/`fanta`/`sprite` = 0/1/2 สคริปต์ปรับไฟล์ label ให้ และเก็บ yaml เดิมไว้เป็น `data.roboflow.yaml`

### 2 · train (ไม่เกิน 60 นาทีรวม pick_threshold)

```bash
echo train > ~/hw/PHASE
CUDA_VISIBLE_DEVICES=0 python3 ai/train/train.py           # หา data.yaml ใต้ $DATA_DIR เอง · GPU เดียว
```

`train.py` ตรวจว่าภาพบนดิสก์ตรงกับ `split.json` (จำนวน + sha256) ก่อนเทรน · ตั้ง epoch/imgsz ได้ด้วย `--epochs` `--imgsz` (ค่าตั้งต้น 40 · 960) · รายละเอียดอยู่ใน docstring ของ `train.py`

### 3 · pick_threshold (ต่อทันทีในช่วง train · ~1–2 นาทีบน GPU)

```bash
python3 ai/train/pick_threshold.py --device 0 --with-baseline
```

- รัน `best.pt` ครั้งเดียวกับ val 486 ภาพ เก็บทุกกรอบ conf ≥ 0.10 แบบเดียวกับ `ai/serve/server.py` (imgsz เดียวกับตอนเทรน จาก `train-config.json`) แล้วคิด `status_agreement` ทั้ง 17 ค่า
- เลือกค่าที่ `status_agreement` สูงสุด · เสมอกันเลือก `wape_total` ต่ำกว่า แล้วเลือกค่าที่น้อยกว่า
- เขียน `conf_threshold` และ `conf_threshold_status: "selected on validation …"` ลง `train-config.json` (`train.py` รันซ้ำก็ไม่ทับค่านี้) · `--with-baseline` บันทึกค่าของ `baseline.pt` ที่ threshold เดียวกันไว้ดูเฉย ๆ
- `--no-write` = แสดงตารางอย่างเดียว

หลังขั้นนี้ `ai/serve/server.py` อ่าน `conf_threshold` และ `image_size` จาก `train-config.json` ได้ทันที

## Dry run บน CPU (ไม่ใช้เน็ต ไม่ใช้ GPU)

```bash
export DATA_DIR=/tmp/hw-dry/data RESULTS_DIR=/tmp/hw-dry/results   # แยกจากของจริงเสมอ
python3 -m ai.common.test_rules
python3 ai/train/prepare_data.py --dry-run                         # ชุดข้อมูลสังเคราะห์ 12/6/3 ภาพ
python3 ai/train/train.py --epochs 1 --fraction 0.5 --device cpu --imgsz 320 --ignore-phase --cache none  # ต้องมี ultralytics
python3 ai/train/pick_threshold.py --dry-run --device cpu
```

- `prepare_data.py --dry-run` ไม่ยอมเขียนทับ `split.json` ของจริง และไม่ยอมสร้างข้อมูลสังเคราะห์ในโฟลเดอร์ที่มี dataset จริงอยู่ (`train.py` เลือก `data.yaml` ตัวแรกใต้ `$DATA_DIR`)
- `pick_threshold.py --dry-run` ใช้ `best.pt` ของ dry run ถ้ามี ไม่มีก็ใช้กรอบสังเคราะห์ (ระบุ `box_source` ในผล) · ผล dry run ห้าม commit

## ความลับ

`ROBOFLOW_API_KEY` อ่านจาก environment เท่านั้น ไม่รับเป็น argument ไม่พิมพ์ลงล็อก และไม่เขียนลงไฟล์ผล · ข้อความ error ที่มี key จะถูกแทนด้วย `<ROBOFLOW_API_KEY>`
