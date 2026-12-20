# REPORT · coolercheck-d

**run:** `coolercheck-d-20261220-003206` · `/workspace/.agent-team/coolercheck-d-20261220-003206` · โจทย์: ระยะ D · Verification (โหมดจำลอง) ของ CoolerCheck (ข้อ 10 · แทร็ก A · เลขผู้สอบ 29 · STUDENT_TAG=hw-29a-9t631h) · โฟลเดอร์ฐาน /workspace/plans/coolercheck มี app/ (เว็บ Next.js + PostgreSQL + Dispatcher + nginx + mock-ai-0/1) · ผลงานทั้งหมดอยู่ใต้ /workspace/plans/coolercheck/test/ และ /workspace/plans/coolercheck/evidence/gif/ · เปิดระบบโหมดจำลอง: cd /workspace/plans/coolercheck/app && (test -f .env || cp .env.example .env) && WEB_PORT=3430 docker compose -p coolercheck up -d --build แล้วรอ http://127.0.0.1:3430/api/health ได้ {"status":"ok"} · บัญชี staff1 · staff2 · reviewer1 · admin1 รหัส Hw-test-pass · API ทดสอบ /api/test/* ใช้ header ตาม TEST_KEY=hw-test-key (ENABLE_TEST_API=1) · เอกสาร: /workspace/coolercheck/ref/README-final.md (หัวข้อ ระยะ D, เว็บโหมดจำลอง 1–5, data-testid, หมวด V) · /workspace/coolercheck/ref/problem.md (หัวข้อ 9 = Test Case ขั้นต่ำ 20 ข้อ) · /workspace/coolercheck/ref/docs/{USER-STORIES,REQUIREMENTS,DESIGN,TEST-DATA}.md · ห้ามค้นหาหรือเปิด BUGS-SECRET.md จนกว่าบล็อก D08 จะรันชุดทดสอบเสร็จ · ห้ามแก้โค้ดเว็บใน app/ (ถ้าเจอบั๊กให้บันทึก ไม่แก้) · ห้ามใส่ความลับจริงในไฟล์ใด · GIF ของ Test Case: GIF 10 fps กว้าง 960 px ไม่เกิน 3 MB และยาวไม่เกิน 20 วินาที ชื่อ evidence/gif/TC-<รหัส>.gif

## ตารางบล็อก (แผน vs จริง)

| บล็อก | สกิล | บัญชีแผน | บัญชีจริง | นาทีแผน | นาทีจริง | tokens (ไม่รวม cache read) | ครั้ง | สถานะ | ไฟล์ผล |
|---|---|---|---|---|---|---|---|---|---|
| **D01** | 🧠 yolo | yolo1(ทำ) | yolo1(ทำ) | 5.09 | 15.68 | 194,131 | 1 | ok | ❌ test/EXPLORATION.md |
| **D02** | 🧠 yolo | yolo1(ทำ) | yolo1(ทำ) | 5.09 | 6.05 | 159,572 | 1 | ok | ❌ test/TEST-PLAN.md |
| **D03** | ⚙️ cyolo | cyolo1(ทำ) | cyolo1(ทำ) | 1.05 | 1.72 | 59,716 | 1 | ok | ❌ test/PLAN-REVIEW.md |
| **D04** | 🧠 yolo | yolo1(ทำ) | yolo1(ทำ) | 2.04 | 1.70 | 89,199 | 1 | ok | ❌ test/TEST-PLAN.md |
| **D05** | 🧠 yolo | yolo1(ทำ) | yolo2(ทำ) | 10.19 | 11.67 | 203,499 | 1 | ok | ❌ test/e2e/playwright.config.ts |
| **D06** | 🧠 yolo | yolo1(ทำ) | yolo2(ทำ) | 10.19 | 33.45 | 378,493 | 1 | ok | ❌ test/evidence/run/results.json |
| **D07** | 🧠 yolo | yolo1(ทำ) | yolo1(ทำ) | 5.09 | 5.02 | 116,987 | 1 | ok | ❌ test/TEST-REPORT.md |
| **D08** | ⚙️ cyolo | cyolo1(ทำ) | cyolo1(ทำ) | 2.62 | 7.77 | 58,188 | 1 | ok | ❌ test/BUG-HUNT.md |

- tokens รวมของบล็อก **1,259,785** = ผลรวมจาก ledger ของ run (8 การเรียก) **1,259,785** ✅ ตรงกัน
- การเรียกที่ไม่ใช่บล็อก (ตรวจความพร้อม ฯลฯ): 0 ครั้ง · 0 tokens (ไม่นับในตาราง)
- เวลารวม: แผน 41.4 นาที · จริง 494.7 นาที
- บล็อกเสร็จ 8/8

## ภาพ

![Gantt จริง](gantt-actual.png)

![แผน vs จริง](compare.png)

## ความต่างระหว่างแผนกับของจริง

- D05: แผน yolo1(ทำ) → จริง yolo2(ทำ)
- D06: แผน yolo1(ทำ) → จริง yolo2(ทำ)
- (export ส่งเป็นฝั่ง yolo/cyolo ไม่ผูกบัญชี เพื่อให้ failover ของ agent-team ทำงาน → agent-team เลือกบัญชีในฝั่งเองตามโหลด/โควตา ดู references/run.md)
- event worker_stop:  → โควตา 80% ≥ เกณฑ์ 80%
- event worker_switch: D05 yolo1→yolo2 บัญชี yolo1 หยุดรับงาน: โควตา 80% ≥ เกณฑ์ 80%
- event worker_switch: D07 yolo1→yolo2 บัญชี yolo1 หยุดรับงาน: โควตา 80% ≥ เกณฑ์ 80%
- event worker_stop:  → โควตา 89% ≥ เกณฑ์ 80%
- event worker_switch: D06 yolo2→ บัญชี yolo2 หยุดรับงาน: โควตา 89% ≥ เกณฑ์ 80%
- event worker_switch: D07 yolo2→ บัญชี yolo2 หยุดรับงาน: โควตา 89% ≥ เกณฑ์ 80%

## ตัวปรับเวลา k (calib.json)

`/workspace/plans/calib.json`: {"yolo": 0.7953, "cyolo": 0.3613}

k = นาทีจริง ÷ นาทีแผน (ก่อนคูณ k) แยกตามสกิล · `plan` ครั้งถัดไปคูณเวลาแต่ละบล็อกด้วย k ของสกิลนั้น
