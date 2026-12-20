# DELIVERY · CoolerCheck · ข้อ 10 · แทร็ก A · `hw-29a-9t631h`

ขั้น E3 · ณัฏฐกร มีชัย · เลขผู้สอบ 29 · 20 ธันวาคม 2026

## 1. สรุปผู้บริหาร

**ส่งมอบได้** ผ่านเกณฑ์ออก EC-1 ถึง EC-9 ของ [TEST-PLAN.md](test/TEST-PLAN.md) หัวข้อ 7 ครบ และผ่าน SLO · Failover ของโจทย์ · เกณฑ์คุณภาพ NFR-03 (ส่วนต่างจาก Baseline ≥ 5 จุด) ไม่ใช่เกณฑ์ออกของการทดสอบและไม่ผ่านบน validation ดูหัวข้อ 4 · ผลบนชุดวัดผลลับรอผู้ตรวจแจ้ง

- **เว็บ (โหมดจำลอง):** Playwright 65 Test Case รอบ D06 ผ่าน 63 · ไม่ผ่าน 2 ข้อ (เว็บผิดทั้งคู่) แก้แล้วรันซ้ำผ่าน 2 รอบติดกัน และ regression ทั้งชุด **ผ่าน 65/65** ([TEST-REPORT.md หัวข้อ 9](test/TEST-REPORT.md)) · ทุก User Story ระดับ Must (13 เรื่อง) มี Test Case และผ่านทั้งหมด
- **BUG-HUNT:** เปิด `BUG_MODE=1` แล้วชุดทดสอบจับบั๊กได้ **3/3** (R1 · R4 · G6) ([BUG-HUNT.md](test/BUG-HUNT.md))
- **โมเดล:** YOLO11s ที่เทรน ได้ `status_agreement` บน validation **98.1 %** (Baseline epoch 3 ได้ 97.3 %) ผ่านค่าเป้าหมาย ≥ 80 ([COMPARE.md](results/train/COMPARE.md))
- **Serving บน 2 × RTX 3090:** SLO p95 ≤ 1,000 ms และ error < 1 % · ความจุ c1 = **32** · c2 = **64** · c3 = **192** ผู้ใช้พร้อมกัน · error 0 ทุกขั้น · Failover ที่ 96 ผู้ใช้ **pass** error 0 ([SERVING.md](results/serving/SERVING.md))
- **ค่าใช้จ่าย:** $0.594 สำหรับเครื่องที่ใช้งาน และ $0.624 เมื่อรวมเครื่องที่เปิดไม่ขึ้น ([cost.md](results/cost.md))

## 2. User Story → Requirement → Test Case → ผล (Must ทั้งหมด)

ที่มา: User Story และ Requirement จาก [REQUIREMENTS.md](docs/REQUIREMENTS.md) หัวข้อ US → FR/BR · Test Case จากตาราง Traceability ของ [TEST-PLAN.md](test/TEST-PLAN.md) หัวข้อ 5 · ผลจาก [regression หลังแก้](test/evidence/retest/results-regression.json) (65/65) · ผลรอบแรกอยู่ใน [results.json](test/evidence/run/results.json) (63/65)

| User Story (Must) | Requirement | Test Case | ผล |
|---|---|---|---|
| US-01 เข้าสู่ระบบ | FR-01 · BR-G12 | TC-AUTH-1 · TC-AUTH-2 · TC-PERM-3 · TC-PERM-1 · TC-PERM-2 · TC-PERM-4 | ผ่าน 6/6 |
| US-02 ส่งภาพเป็นชุด | FR-02 · FR-03 · BR-G1 | TC-G1-1 · TC-G2-1 · TC-MOCK-2 · TC-RES-2 · TC-G1-2 · TC-G2-2 · TC-G2-3 · TC-G3-2 · TC-G6-1 · TC-G6-2 | ผ่าน 10/10 (TC-G2-1 ไม่ผ่านในรอบ D06 · ผ่านหลังแก้) |
| US-03 ตรวจชนิดและขนาดไฟล์ | FR-03 · BR-G2 | TC-G1-2 · TC-G2-2 · TC-G2-3 · TC-G3-2 · TC-G6-1 · TC-G6-2 · TC-G2-1 | ผ่าน 7/7 (TC-G2-1 ไม่ผ่านในรอบ D06 · ผ่านหลังแก้) |
| US-04 ชุดด่วน | FR-04 · BR-G3 | TC-G3-1 · TC-G3-2 · TC-G4-1 · TC-G6-3 | ผ่าน 4/4 |
| US-05 ลำดับ 4 : 1 | FR-05 · BR-G4 | TC-G4-1 · TC-G4-2 · TC-RES-2 · TC-LB-1 · TC-FO-1 · TC-PERF-1 · TC-API-1 | ผ่าน 7/7 |
| US-06 นับขวด 3 ยี่ห้อ | FR-05 · FR-06 · FR-08 · FR-14 · NFR-02 · NFR-03 | TC-G4-1 · TC-G4-2 · TC-RES-2 · TC-LB-1 · TC-FO-1 · TC-PERF-1 · TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 · TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-R3-4 · TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-R4-4 · TC-R4-5 · TC-R4-6 · TC-R2-1 · TC-PRI-1 · TC-PRI-2 · TC-PRI-3 · TC-MOCK-1 · TC-MOCK-2 · TC-RES-1 · TC-PERM-1 · TC-G5-1 · TC-G5-2 | ผ่าน 32/32 · NFR-02 · NFR-03 วัดบน GPU ในระยะ C (ดูหัวข้อ 3) |
| US-07 สต็อกรวม | FR-06 · BR-R1 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 · TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-R3-4 · TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-R4-4 · TC-R4-5 · TC-R4-6 · TC-R2-1 · TC-PRI-1 · TC-PRI-2 · TC-PRI-3 · TC-MOCK-1 · TC-MOCK-2 | ผ่าน 22/22 |
| US-08 ยี่ห้อหมด/ใกล้หมด | FR-06 · BR-R2 · BR-R3 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 · TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-R3-4 · TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-R4-4 · TC-R4-5 · TC-R4-6 · TC-R2-1 · TC-PRI-1 · TC-PRI-2 · TC-PRI-3 · TC-MOCK-1 · TC-MOCK-2 | ผ่าน 22/22 |
| US-09 ภาพใช้ไม่ได้ + ลำดับสถานะ | FR-06 · BR-R4 · BR-G7 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 · TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-R3-4 · TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-R4-4 · TC-R4-5 · TC-R4-6 · TC-R2-1 · TC-PRI-1 · TC-PRI-2 · TC-PRI-3 · TC-MOCK-1 · TC-MOCK-2 | ผ่าน 22/22 |
| US-10 ลองซ้ำ 3 ครั้ง | FR-07 · BR-G5 | TC-G5-1 · TC-G5-2 · TC-FO-1 | ผ่าน 3/3 |
| US-11 เพดาน 429 | FR-03 · BR-G6 | TC-G1-2 · TC-G2-2 · TC-G2-3 · TC-G3-2 · TC-G6-1 · TC-G6-2 · TC-G6-3 · TC-TEL-1 | ผ่าน 8/8 |
| US-12 แก้ผล | FR-09 · BR-G8 · NFR-08 | TC-G8-1 · TC-G8-2 · TC-G8-3 · TC-G9-4 · TC-PERM-2 · TC-PERM-4 · TC-RES-2 · TC-LB-1 | ผ่าน 8/8 |
| US-13 สิทธิ์ | FR-01 · BR-G12 · NFR-07 | TC-AUTH-1 · TC-AUTH-2 · TC-PERM-3 · TC-PERM-1 · TC-PERM-2 · TC-PERM-4 | ผ่าน 6/6 · NFR-07 ตรวจในระยะ C (Bearer ผ่าน NGINX · 401 เมื่อ key ผิด) |

ข้อที่ไม่ผ่านในรอบ D06 และการแก้:

| Test Case | สาเหตุ | แก้ | ผลรันซ้ำ |
|---|---|---|---|
| TC-G2-1 (สูง) | middleware ของ Next.js อ่าน body ได้ 10 MB ชุดที่ถูกกติกาใหญ่กว่านั้นจึงได้ 400 `FORMAT` | `app/web/next.config.mjs` ตั้ง `experimental.middlewareClientMaxBodySize: '32mb'` เท่ากับ NGINX | ผ่าน 2/2 · [GIF](evidence/gif/TC-G2-1-retest.gif) |
| TC-BUILD-1 (ปานกลาง) | `GIT_COMMIT` ว่าง build-stamp จึงแสดง `unknown` | `app/web/lib/git-commit.ts` อ่าน commit จากโฟลเดอร์ `.git` ของ repository ที่ `docker-compose.yml` mount ไว้แบบอ่านอย่างเดียว เปิดด้วย 3 คำสั่งตาม README ก็ได้ commit จริง (ยังตั้ง `GIT_COMMIT` ทับได้) · แก้ครั้งแรกด้วยการตั้ง env ตอนเปิด แล้วเปลี่ยนเป็นวิธีนี้วันที่ 20 ธ.ค. | ผ่าน 2/2 · [GIF](evidence/gif/TC-BUILD-1-retest.gif) · regression รอบ 2 ผ่าน (TEST-REPORT หัวข้อ 9) |

## 3. ผล Serving และคุณภาพบน GPU

| แบบ | ค่าที่ใช้ | ความจุ (ผ่าน SLO) | p95 ที่ความจุ | throughput ที่ความจุ | ขั้นแรกที่ไม่ผ่าน |
|---|---|---:|---:|---:|---|
| c1 | 1 process · GPU 0 · `MAX_BATCH=1` | 32 | 930 ms | 37.1 rps | N = 48 · p95 1,410 ms |
| c2 | 1 process · GPU 0 · batch 32 · รอ 5 ms | 64 | 963 ms | 76.0 rps | N = 96 · p95 1,437 ms |
| c3 | 4 process × 2 GPU หลัง NGINX `least_conn` | 192 | 731 ms | 321.4 rps | N = 256 · p95 1,204 ms |

- ตัวเลขจาก [summary.json](results/serving/summary.json) ซึ่งคำนวณจาก `loadgen_raw.jsonl` · error = 0 ทุกขั้นของทั้ง 3 แบบ
- **Failover** (N = 96 · หยุด GPU 1 ที่วินาที 30): error ช่วง [0, 30) · [30, 40) · [40, 90) = 0 · 0 · 0 → **pass** ([failover_timeline.json](results/serving/failover_timeline.json))
- **E2E โหมด GPU:** ส่ง 10 รายการแรกของ ORDER ผ่านเว็บ ได้สถานะครบใน 6.4 วินาที มี upstream ทั้ง GPU 0 และ GPU 1 ([E2E.md](results/deploy/E2E.md) · [gpu-e2e.gif](evidence/gif/gpu-e2e.gif))
- **คุณภาพ (NFR-02 · NFR-03):** validation 486 ภาพ trained 98.1 % · baseline 97.3 % · ส่วนต่าง +0.8 · ผลบนชุดวัดผลลับ 200 ภาพผู้ตรวจคำนวณจาก [predictions.jsonl](results/quality/predictions.jsonl) และ [baseline_predictions.jsonl](results/quality/baseline_predictions.jsonl)

## 4. สิ่งที่ยังไม่ผ่านหรือมีข้อจำกัด

| เรื่อง | สถานะ | เหตุผล / สิ่งที่ควรทำต่อ |
|---|---|---|
| NFR-03 ส่วนต่างจาก Baseline ≥ 5.0 จุด (C2b) | ❌ บน validation (+0.8) | Baseline (epoch 3) ได้ 97.3 % แล้ว เพดานเหลือ 2.7 จุด ส่วนต่าง 5 จุดจึงเป็นไปไม่ได้บนชุดนี้ · ค่าบนชุดลับรอผู้ตรวจแจ้ง |
| `gpu-failover.gif` | ⚠️ ครอบวินาที 25–60 และเร่ง ×1.75 | เว็บเปลี่ยนแถว 82xx เป็น `down` เมื่อไม่มีคำตอบเกิน 30 วินาที (เห็นที่วินาที 47–59) จึงต้องครอบช่วงยาวกว่า 25–45 แล้วเร่งให้ยาว ≤ 20 วินาที ตามเพดาน GIF · รายละเอียดใน SERVING.md หัวข้อ 4 |
| G5 timeout 60 วินาที · G9 ขอบเที่ยงคืนเวลาไทย · ปิด `ENABLE_TEST_API` | ยังไม่ได้ทดสอบใน E2E | ระบุใน TEST-REPORT หัวข้อ 7 · ควรเพิ่ม unit test ที่ควบคุมเวลาได้ |
| การแก้เว็บหลังวัด GPU | ⚠️ | การแก้ทั้ง 2 ข้อทำหลังลบเครื่อง GPU แล้ว ผลระยะ C จึงวัดกับเว็บก่อนแก้ การแก้ไม่กระทบเส้นทางไปฝั่ง AI (เปลี่ยนเฉพาะเพดาน body ของ middleware และค่า build-stamp) |

## 5. ข้อสรุปตามเกณฑ์ออก

| เกณฑ์ (TEST-PLAN หัวข้อ 7 และโจทย์) | เป้า | ผล | สถานะ |
|---|---|---|---|
| EC-1 กลุ่ม 1 ผ่าน | 20/20 | 20/20 | ✅ |
| EC-2 ทั้งหมดผ่าน | ≥ 62/65 | 65/65 หลังแก้ (63/65 รอบแรก) | ✅ |
| EC-3 ข้อที่ผูก V1–V16 ผ่าน | 100 % | 50/50 หลังแก้ | ✅ |
| EC-4 บั๊กสูงที่เปิด · ปานกลางที่ค้าง | 0 · ≤ 2 | 0 · 0 | ✅ |
| EC-5 ข้อไม่ผ่านที่ไม่ได้จัดสาเหตุ | 0 | 0 | ✅ |
| EC-6 ทุก FR · BR มี TC ที่รัน | 17/17 · 16/16 | 17/17 · 16/16 | ✅ |
| EC-7 GIF ตามเพดาน | 65/65 | 65/65 + GIF รันซ้ำ 2 ไฟล์ | ✅ |
| EC-8 flaky | 0 | 0 | ✅ |
| EC-9 BUG-HUNT | ≥ 3 กติกา | 3/3 | ✅ |
| SLO Serving (p95 ≤ 1,000 ms · error < 1 %) | มีความจุ ≥ 1 ขั้นทุกแบบ | 32 · 64 · 192 | ✅ |
| Failover (โจทย์: ผ่านเมื่อ error ช่วง [40, 90) = 0) | 0 | 0 (ทุกช่วง 0) | ✅ |
| คุณภาพ ≥ 80.0 (validation) | ≥ 80.0 | 98.1 | ✅ |
| คุณภาพ − Baseline ≥ 5.0 (validation) | ≥ 5.0 | +0.8 | ❌ |

**ข้อสรุป: ส่งมอบได้ตามเกณฑ์ออก** ระบบเว็บผ่าน EC-1 ถึง EC-9 ครบ และ Serving ผ่าน SLO กับ Failover ข้อที่ไม่ผ่านข้อเดียวคือเกณฑ์คุณภาพ NFR-03 (ส่วนต่างจาก Baseline) ซึ่งไม่ใช่เกณฑ์ออกของการทดสอบ และมาจากข้อจำกัดของชุดข้อมูล (Baseline ได้ 97.3 % เหลือเพดาน 2.7 จุด) โมเดลที่เทรนยังดีกว่า Baseline ทั้ง `status_agreement` (+0.8) และ `wape_total` (4.4 → 2.4)

## 6. การแก้หลังส่งครั้งแรก (20 ธ.ค. 2026)

| เรื่อง | สิ่งที่ทำ | เหตุผล |
|---|---|---|
| `results/serving/loadgen_raw.jsonl` · `nginx_error.log` | ใส่ไฟล์ดิบแทน `.gz` | ผู้ตรวจต้องใช้ชื่อไฟล์เดิม และ sha256 ของไฟล์ดิบตรงกับค่าล่าสุดใน `heartbeat.jsonl` (บรรทัดเวลา 16:57:22Z และ 16:57:50Z ช่วง `failover`) |
| `results/serving/server_81xx.log` · `server_82xx.log` (8 ไฟล์) | เอาออกจาก repository | สำเนาที่คัดลอกกลับมาตรงกับ heartbeat ช่วง `failover` (16:57:50Z และ 16:57:56Z) แต่ตอนปิด process ในช่วง `teardown` server เขียนบรรทัดปิดต่อท้าย heartbeat บรรทัดสุดท้ายจึงเป็นฉบับที่ยาวกว่า และฉบับนั้นไม่ได้คัดลอกกลับก่อนลบเครื่อง ไฟล์เหล่านี้ไม่อยู่ในรายการไฟล์ที่โจทย์กำหนด จึงเอาออกแทนการเก็บฉบับที่ hash ไม่ตรงค่าล่าสุด |
| build-stamp | อ่าน commit จาก `.git` อัตโนมัติ | ดูตารางในหัวข้อ 2 |
| `plan/REPORT.md` · `test/PLAN-REVIEW.md` | เพิ่มหัวข้อบล็อกที่คลาดจากแผนมากที่สุด และลิงก์ ledger ของ run ระยะ D | ให้ครบตามเกณฑ์ B3a และ D3 |

## 7. หลักฐานและการส่ง

- weights: Release `hw-final` ของ repository นี้ (`best.pt` · `baseline.pt`) · sha256 ตรงกับ [model-card.json](results/train/model-card.json)
- branch `evidence-live`: `heartbeat.jsonl` · timelapse · `vast_instance_start.json` · `vast_instance_end.json` · `instances_empty.txt` · `vast_billing.csv` · `vast_backcheck.mp4`
- `submission.json` ช่อง `hw_final_commit` ชี้ commit เนื้อหาสุดท้าย · tag `hw-final` อยู่ที่ commit ถัดไปซึ่งแก้เฉพาะช่องนั้น
- การทำงานของทีม AI: [plan/](plan/) (ระยะ B · AI · D) · [agent-team/](agent-team/) · prompt ทั้งหมดใน [PROMPTS.md](PROMPTS.md)
