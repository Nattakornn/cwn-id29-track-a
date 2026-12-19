# DATA-CARD · CoolerCheck · hw-29a-9t631h

| เรื่อง | ค่า |
|---|---|
| Dataset | [`roboflow-100/soda-bottles` version 4](https://universe.roboflow.com/roboflow-100/soda-bottles/dataset/4) (Roboflow 100 · Roboflow Universe) |
| สัญญาอนุญาต | **CC BY 4.0** · ต้องให้เครดิต Roboflow 100 / Roboflow Universe เมื่อนำไปใช้หรือเผยแพร่ต่อ |
| รูปแบบ | YOLO (`yolov8`) · ดาวน์โหลดด้วย `ROBOFLOW_API_KEY` (Roboflow REST export API) |
| ดาวน์โหลด/เตรียมเมื่อ (UTC) | 2026-12-19T15:49:47.135Z |
| ที่เก็บบนเครื่อง | `/root/hw/data/soda-bottles-4` |
| คลาส (เลขใน `data.yaml`) | 0 `coca-cola` → `cola` · 1 `fanta` · 2 `sprite` (ยึดชื่อคลาส) |
| ชื่อคลาสใน yaml ต้นฉบับ | `coca-cola`, `fanta`, `sprite` |
| ปรับเลขคลาส | ไม่ต้องปรับ (ลำดับตรงอยู่แล้ว) |
| seed | 912017764 (ไม่ได้สุ่มแบ่งใหม่ · ใช้ split เดิมของ Roboflow ทั้งชุด) |

## จำนวนต่อ split

| split | ใช้ทำอะไร | ภาพ | ที่โจทย์กำหนด | กรอบรวม | กรอบ/ภาพ เฉลี่ย | ต่ำสุด | สูงสุด |
|---|---|---:|---:|---:|---:|---:|---:|
| train | เทรน | 1,547 | 1,547 | 42,756 | 27.64 | 4 | 41 |
| val (`valid/`) | เลือก checkpoint และ `conf_threshold` | 486 | 486 | 9,344 | 19.23 | 3 | 39 |
| test | **ไม่ใช้** (ห้ามตามโจทย์) | – | 216 | – | – | – | – |
| **รวมที่ใช้** | | **2,033** | **2,033** | 52,100 | | | |

Test Set: ลบโฟลเดอร์ `/root/hw/data/soda-bottles-4/test` (216 ภาพ) ออกจากเครื่องทันทีหลังดาวน์โหลด · ไม่อยู่ใน `data.yaml` และ `split.json`

## การกระจายคลาส (จำนวนกรอบจากเฉลย)

| คลาส (`answer`) | ชื่อในเฉลย | train | % ของ train | val | % ของ val |
|---|---|---:|---:|---:|---:|
| `cola` | `coca-cola` | 14,556 | 34.0% | 3,144 | 33.6% |
| `fanta` | `fanta` | 13,535 | 31.7% | 2,993 | 32.0% |
| `sprite` | `sprite` | 14,665 | 34.3% | 3,207 | 34.3% |
| รวม | | 42,756 | 100% | 9,344 | 100% |

## สถานะตามกติกา R1–R4 + G7 ที่คิดจากเฉลย

| สถานะ | train | % | val | % |
|---|---:|---:|---:|---:|
| `OK` | 1,253 | 81.0% | 217 | 44.7% |
| `WARN` | 191 | 12.3% | 120 | 24.7% |
| `ALERT` | 103 | 6.7% | 149 | 30.7% |
| `INVALID` | 0 | 0.0% | 0 | 0.0% |

Training Set ส่วนมากเป็นตู้เต็ม ส่วน Validation Set มีตู้ที่ของเหลือน้อยมากกว่า (problem.md §2) จึงเลือก `conf_threshold` บน val ด้วย `ai/train/pick_threshold.py`

## ตรวจความถูกต้อง

- ภาพที่ไม่มีไฟล์ label (นับเป็น 0 กรอบ): train 0 · val 0
- ภาพซ้ำ (sha256 เดียวกัน) ระหว่าง train กับ val: ไม่มี
- ขนาดภาพ (สุ่มดู ≤ 50 ภาพต่อ split): train {'1920×1080': 52} · val {'1920×1080': 54}
- `split.json` sha256: `132e3614118e3d26b2ac8ef4d59f4212616e3a07f270c91dac21592059772d35` · `data.yaml` sha256: `eae1cd46d2b6b7307f8b15245ca1406f82db800753ae709a375fbe7ad8c681c8`

ผลิตโดย `ai/train/prepare_data.py` · id ใน `split.json` = ชื่อไฟล์ภาพไม่รวมนามสกุล
