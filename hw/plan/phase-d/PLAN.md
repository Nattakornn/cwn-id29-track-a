# PLAN · coolercheck-d

**โจทย์:** ระยะ D · Verification (โหมดจำลอง) ของ CoolerCheck (ข้อ 10 · แทร็ก A · เลขผู้สอบ 29 · STUDENT_TAG=hw-29a-9t631h) · โฟลเดอร์ฐาน /workspace/plans/coolercheck มี app/ (เว็บ Next.js + PostgreSQL + Dispatcher + nginx + mock-ai-0/1) · ผลงานทั้งหมดอยู่ใต้ /workspace/plans/coolercheck/test/ และ /workspace/plans/coolercheck/evidence/gif/ · เปิดระบบโหมดจำลอง: cd /workspace/plans/coolercheck/app && (test -f .env || cp .env.example .env) && WEB_PORT=3430 docker compose -p coolercheck up -d --build แล้วรอ http://127.0.0.1:3430/api/health ได้ {"status":"ok"} · บัญชี staff1 · staff2 · reviewer1 · admin1 รหัส Hw-test-pass · API ทดสอบ /api/test/* ใช้ header ตาม TEST_KEY=hw-test-key (ENABLE_TEST_API=1) · เอกสาร: /workspace/coolercheck/ref/README-final.md (หัวข้อ ระยะ D, เว็บโหมดจำลอง 1–5, data-testid, หมวด V) · /workspace/coolercheck/ref/problem.md (หัวข้อ 9 = Test Case ขั้นต่ำ 20 ข้อ) · /workspace/coolercheck/ref/docs/{USER-STORIES,REQUIREMENTS,DESIGN,TEST-DATA}.md · ห้ามค้นหาหรือเปิด BUGS-SECRET.md จนกว่าบล็อก D08 จะรันชุดทดสอบเสร็จ · ห้ามแก้โค้ดเว็บใน app/ (ถ้าเจอบั๊กให้บันทึก ไม่แก้) · ห้ามใส่ความลับจริงในไฟล์ใด · GIF ของ Test Case: GIF 10 fps กว้าง 960 px ไม่เกิน 3 MB และยาวไม่เกิน 20 วินาที ชื่อ evidence/gif/TC-<รหัส>.gif

วางแผนเมื่อ 20/12/2026 00:31 · MAX_AGENTS 6 · บัญชี cyolo1, yolo1, yolo2 · ตัวปรับเวลา k {"yolo": 0.4076, "*": 0.1778, "cyolo": 0.14, "image": 0.1, "review": 0.1148}

> แผนนี้ยังไม่ได้รันจริง — KC-QUEST เลือกบัญชีจากโควตา แล้วจำลองเวลาตาม dependency

## 1) โควตาของแต่ละบัญชี

| บัญชี | แพลน | ใช้ไป 5 ชม. | ใช้ไปสัปดาห์ | headroom | รีเซ็ต/หมดอายุ (ชม.) | U | slot | ที่มา |
|---|---|---|---|---|---|---|---|---|
| cyolo1 | plus | 29% | 26% | **71%** | 136.5 | 0.15 | 3 | team.py quota |
| yolo1 | default | 22% | 11% | **78%** | 131.5 | 0.154 | 3 | team.py quota |
| yolo2 | default | 72% | 11% | **28%** | 163.5 | 0.128 | 3 | team.py quota |


## 2) DAG + สกิล + บัญชี

![DAG](dag.png)

**สายวิกฤต:** D01 → D02 → D03 → D04 → D05 → D06 → D07 → D08 · ยาว 13.2M tok

## 3) ตารางแจกงาน (เหตุผล KC-QUEST ทุกบล็อก)

| บล็อก | สกิล | ชื่อ | ขนาด · c | รอ | rank | บัญชี (บทบาท) | เริ่ม–จบ (นาที) | เหตุผล KC-QUEST |
|---|---|---|---|---|---|---|---|---|
| **D01** | 🧠 yolo | Test Charter ≥ 4 ใบ + สำรวจเว็บด้วย playwright-cli | M · 1.5 | – | 13.2 | yolo1 (ทำ) | 0.0–5.1 | ทำ: yolo1 32.4 (U=0.154 F=0.005 S=0.741 S=1.0 L=0.0) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% · อันดับ 2 yolo2 23.8 |
| **D02** | 🧠 yolo | Test Plan ≥ 30 Test Case + Traceability + Exit Criteria | M · 1.5 | D01 | 11.7 | yolo1 (ทำ) | 5.1–10.2 | ทำ: yolo1 30.1 (U=0.154 F=0.006 S=0.702 S=0.886 L=0.0) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% · อันดับ 2 yolo2 22.1 |
| **D03** | ⚙️ cyolo | ตรวจไขว้ Test Plan โดย CLI อีกค่าย | S · 0.6 | D02 | 10.2 | cyolo1 (ทำ) | 10.2–11.2 | ทำ: cyolo1 24.6 (U=0.15 F=0.003 S=0.694 S=0.541 L=0.0) · 0.60M ≈ 5ชม. 1.56% / สัปดาห์ 0.2% |
| **D04** | 🧠 yolo | แก้ Test Plan ตามข้อรุนแรงสูงของผู้ตรวจ | S · 0.6 | D03 | 9.6 | yolo1 (ทำ) | 11.2–13.3 | ทำ: yolo1 27.4 (U=0.154 F=0.002 S=0.686 S=0.727 L=0.0) · 0.60M ≈ 5ชม. 1.56% / สัปดาห์ 0.2% · อันดับ 2 yolo2 20.0 |
| **D05** | 🧠 yolo | Playwright: โครงโปรเจกต์ + กลุ่ม 1 (ข้อขั้นต่ำ) รันผ่าน | L · 3 | D04 | 9 | yolo1 (ทำ) | 13.3–23.5 | ทำ: yolo1 25.7 (U=0.154 F=0.011 S=0.608 S=0.682 L=0.0) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% · อันดับ 2 yolo2 18.6 |
| **D06** | 🧠 yolo | Playwright: กลุ่ม 2 (Test Case ที่เหลือทั้งหมด) + รันทั้งชุด | L · 3 | D05 | 6 | yolo1 (ทำ) | 23.5–33.7 | ทำ: yolo1 21.2 (U=0.154 F=0.011 S=0.53 S=0.455 L=0.0) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% · อันดับ 2 yolo2 15.2 |
| **D07** | 🧠 yolo | GIF ทุก Test Case + TEST-REPORT.md | M · 1.5 | D06 | 3 | yolo1 (ทำ) | 33.7–38.8 | ทำ: yolo1 17.0 (U=0.154 F=0.006 S=0.491 S=0.227 L=0.0) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% · อันดับ 2 yolo2 12.2 |
| **D08** | ⚙️ cyolo | BUG-HUNT: รันทั้งชุดกับ BUG_MODE=1 | M · 1.5 | D07 | 1.5 | cyolo1 (ทำ) | 38.8–41.4 | ทำ: cyolo1 17.2 (U=0.15 F=0.007 S=0.655 S=0.08 L=0.0) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |

## 4) Gantt แผน

![Gantt](gantt-plan.png)

## 5) รอบแจกงาน

| นาทีที่ | บล็อกที่เริ่ม |
|---|---|
| 0 | D01→yolo1 |
| 5.1 | D02→yolo1 |
| 10.2 | D03→cyolo1 |
| 11.2 | D04→yolo1 |
| 13.3 | D05→yolo1 |
| 23.5 | D06→yolo1 |
| 33.7 | D07→yolo1 |
| 38.8 | D08→cyolo1 |

## 6) สรุป

- บล็อก 8 · แจกได้ 8 · agent พร้อมกันสูงสุด 1/6
- เวลาประมาณ 41.4 นาที (แท่ง Gantt) · ไฟล์ผลของทีม: `/workspace/plans/coolercheck-d/app/`

ต่อไป: `dagplan.py export coolercheck-d` → `dagplan.py run coolercheck-d` → `dagplan.py report coolercheck-d`
