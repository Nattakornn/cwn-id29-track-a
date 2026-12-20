# REPORT · coolercheck

**run:** `coolercheck-20261218-235125` · `/workspace/.agent-team/coolercheck-20261218-235125` · โจทย์: สร้างระบบ CoolerCheck (ข้อ 10 · แทร็ก A · เลขผู้สอบ 29 · ป้ายเครื่อง STUDENT_TAG=hw-29a-9t631h · nonce 9t631h0a49mu · SEED 912017764) ครบตามเอกสารใน /workspace/coolercheck/ref/docs/ (DESIGN.md เป็นหลัก) : เว็บ Next.js + PostgreSQL Outbox + Dispatcher พอร์ต 3430 พร้อมโหมดจำลอง nginx + mock-ai-0/1 ที่เปิดได้ด้วย cp .env.example .env && docker compose up -d --build · และชุดสคริปต์ AI ที่รันบนเครื่องเช่า 2 GPU: เทรน YOLO11s (ช่วง train ไม่เกิน 60 นาที), FastAPI micro-batching (พอร์ต 8101-8104 / 8201-8204) หลัง NGINX least_conn แบบ c1/c2/c3, วัด validation + ชุดวัดผลลับ, loadgen, failover, summarize และ Live Training Dashboard · กติกาและรูปแบบไฟล์ผลยึด /workspace/coolercheck/ref/README-final.md และ /workspace/coolercheck/ref/problem.md · ห้ามใส่ API key หรือรหัสผ่านจริงในไฟล์ใด

## ตารางบล็อก (แผน vs จริง)

| บล็อก | สกิล | บัญชีแผน | บัญชีจริง | นาทีแผน | นาทีจริง | tokens (ไม่รวม cache read) | ครั้ง | สถานะ | ไฟล์ผล |
|---|---|---|---|---|---|---|---|---|---|
| **B01** | ⚙️ cyolo | cyolo1(ทำ) | cyolo1(ทำ) | 5.19 | 0.50 | 22,249 | 1 | ok | ✅ docker-compose.yml |
| B02 | 🖼️ image | cyolo1(ทำ) | cyolo1(ทำ) | 5.19 | 0.65 | 8,096 | 1 | ok | ✅ web/public/logo.png |
| **B03** | ⚙️ cyolo | cyolo1(ทำ) | cyolo1(ทำ) | 12.98 | 1.00 | 25,123 | 1 | ok | ✅ web/db/schema.sql |
| B04 | 🔍 review | yolo2(ทำ), cyolo1(ตรวจ) | yolo2(ทำ), cyolo1(ตรวจ), yolo1(ทำ) | 12.55 | 2.33 | 486,565 | 8 | ok | ✅ web/lib/rules.ts |
| B05 | ⚙️ cyolo | cyolo1(ทำ) | cyolo1(ทำ) | 5.19 | 0.55 | 24,739 | 1 | ok | ✅ nginx/templates/default.conf.template |
| B06 | 🔍 review | yolo2(ทำ), cyolo1(ตรวจ) | yolo2(ทำ), cyolo1(ตรวจ), yolo1(ทำ), yolo1(ตรวจ) | 25.10 | 1.37 | 747,147 | 16 | ok | ✅ web/dispatcher/index.ts |
| **B07** | 🧠 yolo | yolo2(ทำ) | yolo1(ทำ) | 17.31 | 1.03 | 50,673 | 1 | ok | ✅ web/app/api/submit/route.ts |
| **B08** | 🧠 yolo | yolo2(ทำ) | yolo1(ทำ) | 17.31 | 2.48 | 78,142 | 1 | ok | ✅ web/app/results/page.tsx |
| B09 | 🧠 yolo | yolo2(ทำ) | yolo1(ทำ) | 17.31 | 6.42 | 145,980 | 1 | ok | ✅ ai/train/train.py |
| B10 | ⚙️ cyolo | cyolo1(ทำ) | cyolo1(ทำ) | 12.98 | 2.05 | 40,425 | 1 | ok | ✅ ai/serve/server.py |
| B11 | 🧠 yolo | yolo2(ทำ) | yolo1(ทำ) | 17.31 | 3.37 | 92,056 | 1 | ok | ✅ ai/loadgen/loadgen.py |
| B12 | ⚙️ cyolo | cyolo1(ทำ) | cyolo1(ทำ) | 12.98 | 2.48 | 27,359 | 1 | ok | ✅ dashboard/capture.mjs |
| **B13** | ⚙️ cyolo | cyolo1(ทำ) | cyolo1(ทำ) | 12.98 | 6.75 | 120,560 | 1 | ok | ✅ TEST.md |

- tokens รวมของบล็อก **1,869,114** = ผลรวมจาก ledger ของ run (35 การเรียก) **1,869,114** ✅ ตรงกัน
- การเรียกที่ไม่ใช่บล็อก (ตรวจความพร้อม ฯลฯ): 0 ครั้ง · 0 tokens (ไม่นับในตาราง)
- เวลารวม: แผน 73.1 นาที · จริง 496.6 นาที
- บล็อกเสร็จ 13/13

## ภาพ

![Gantt จริง](gantt-actual.png)

![แผน vs จริง](compare.png)

## ความต่างระหว่างแผนกับของจริง

- B04: แผน yolo2(ทำ), cyolo1(ตรวจ) → จริง yolo2(ทำ), cyolo1(ตรวจ), yolo1(ทำ)
- B06: แผน yolo2(ทำ), cyolo1(ตรวจ) → จริง yolo2(ทำ), cyolo1(ตรวจ), yolo1(ทำ), yolo1(ตรวจ)
- B07: แผน yolo2(ทำ) → จริง yolo1(ทำ)
- B08: แผน yolo2(ทำ) → จริง yolo1(ทำ)
- B09: แผน yolo2(ทำ) → จริง yolo1(ทำ)
- B11: แผน yolo2(ทำ) → จริง yolo1(ทำ)
- (export ส่งเป็นฝั่ง yolo/cyolo ไม่ผูกบัญชี เพื่อให้ failover ของ agent-team ทำงาน → agent-team เลือกบัญชีในฝั่งเองตามโหลด/โควตา ดู references/run.md)
- event worker_switch: B06#r1 cyolo1→ cyolo1 ล้มเพราะ limit
- event worker_stop:  → โควตา 82% ≥ เกณฑ์ 80%

## ตัวปรับเวลา k (calib.json)

`/workspace/plans/calib.json`: {"cyolo": 0.1481, "image": 0.0867, "review": 0.068, "yolo": 0.133}

k = นาทีจริง ÷ นาทีแผน (ก่อนคูณ k) แยกตามสกิล · `plan` ครั้งถัดไปคูณเวลาแต่ละบล็อกด้วย k ของสกิลนั้น

## เหตุการณ์ระหว่างรันจริง (บันทึกโดยผู้สอบ)

เวลารวม 496.6 นาทีนับจากเริ่ม run ถึงบล็อกสุดท้าย รวมช่วงที่หยุดรอโควตาและพักข้ามคืน · เวลาทำงานจริงของบล็อกทั้งหมดรวมกันตามคอลัมน์ "นาทีจริง" ≈ 31 นาที

| เวลา (Asia/Bangkok) | เหตุการณ์ | สิ่งที่ทำ |
|---|---|---|
| 18 ธ.ค. 23:51 | เริ่ม run ด้วย yolo1 · yolo2 · cyolo1 | — |
| 19 ธ.ค. 00:00 | B04 ไม่ได้ `APPROVED` ใน 2 รอบ (ผู้ตรวจขอจำกัด fallback ของ `SESSION_SECRET` เฉพาะโหมด mock และตรวจ magic bytes ของ JPEG ครบ 3 ไบต์) · B06 B07 B08 B13 ถูกบล็อก | `--resume` พร้อม `--set B04.max_rounds=4` → ผ่านรอบ 2 |
| 00:10 | B06 ไม่ผ่าน 4 รอบ: ข้อ deadlock ของ `upstream_stats` แก้แล้ว แต่ผู้ตรวจยังขอ `web/Dockerfile` และ `web/package.json` ที่ B01 ไม่ได้สร้าง ขณะที่ prompt ของบล็อกจำกัดให้เขียนเฉพาะไฟล์ผลหลัก | `--set B06.prompt=…` เปลี่ยนบรรทัดจำกัดเป็น "เขียนได้ทุกไฟล์ที่เกณฑ์เสร็จระบุ · สร้าง package.json/Dockerfile/start.sh ได้" |
| 00:2x | cyolo1 (Codex บัญชีเดียวที่ล็อกอิน) โควตา 5 ชั่วโมงหมด รีเซ็ต 04:48 | ย้ายผู้ตรวจ B06 เป็น yolo1 และ B13 เป็นฝั่ง yolo · ตั้ง `--threshold 90` ให้ yolo2 · **B06 จึงผ่านด้วยการตรวจแบบ Claude ตรวจ Claude (ไม่ข้ามค่าย)** |
| 00:48 | ผู้สอบสั่งพักงาน ขณะ B13 กำลังรัน | หยุด process ของ run · B13 รันใหม่ทั้งบล็อกเมื่อ resume |
| 08:01 | resume เมื่อโควตารีเซ็ต · B13 กลับไปที่ cyolo1 | B13 ผ่าน (ผล smoke test อยู่ใน `app/TEST.md`) |

บทเรียน: (1) แผนที่ให้ Codex บัญชีเดียวทำงานหนักมีจุดล้มจุดเดียว ตรงกับ What-if ใน PLAN.md (2) เกณฑ์เสร็จของบล็อก review ต้องสอดคล้องกับสิทธิ์เขียนไฟล์ใน prompt มิฉะนั้นวนรอบไม่จบ (3) บล็อก scaffold (B01) ควรมีเกณฑ์ตรวจว่า `web/package.json` และ `web/Dockerfile` มีจริง

## บล็อกที่คลาดจากแผนมากที่สุด: B06 (Dispatcher)

- **ตัวเลข:** แผน 25.10 นาที 1 รอบ · จริง 16 ครั้ง 747,147 tokens (40 % ของ tokens ทั้ง run 1,869,114) · ผู้ทำและผู้ตรวจเปลี่ยนจาก yolo2 + cyolo1 เป็น yolo2 · cyolo1 · yolo1 (ทำ) · yolo1 (ตรวจ)
- **เวลา:** คอลัมน์ "นาทีจริง" 1.37 นาทีเป็นเวลาของรอบที่ผ่าน แต่ B06 ทำให้ B07 · B08 · B13 รอ และเป็นเหตุหลักที่เวลารวมจริง 496.6 นาที ห่างจากแผน 73.1 นาที (ร่วมกับการรอโควตาและพักข้ามคืน)
- **สาเหตุ:** (1) ผู้ตรวจไม่ `APPROVED` 4 รอบ เพราะขอ `web/Dockerfile` และ `web/package.json` ที่บล็อก B01 ไม่ได้สร้าง ขณะที่ prompt ของ B06 จำกัดให้เขียนเฉพาะไฟล์ผลหลัก (2) โควตาของ cyolo1 หมดกลางรอบ (`worker_switch` · limit) จึงต้องย้ายผู้ตรวจไป yolo1
- **สิ่งที่ทำ:** แก้ prompt ให้เขียนได้ทุกไฟล์ที่จำเป็นแล้ว `--resume` (ตารางเหตุการณ์ด้านบน) · ครั้งหน้าควรใส่ Dockerfile/package.json ใน output ของ B01 และตั้ง `max_rounds` ของบล็อก review ที่ซับซ้อนเป็น 4 ตั้งแต่แผน
