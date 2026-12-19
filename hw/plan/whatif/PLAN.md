# PLAN · coolercheck

**โจทย์:** สร้างระบบ CoolerCheck (ข้อ 10 · แทร็ก A · เลขผู้สอบ 29 · ป้ายเครื่อง STUDENT_TAG=hw-29a-9t631h · nonce 9t631h0a49mu · SEED 912017764) ครบตามเอกสารใน /workspace/coolercheck/ref/docs/ (DESIGN.md เป็นหลัก) : เว็บ Next.js + PostgreSQL Outbox + Dispatcher พอร์ต 3430 พร้อมโหมดจำลอง nginx + mock-ai-0/1 ที่เปิดได้ด้วย cp .env.example .env && docker compose up -d --build · และชุดสคริปต์ AI ที่รันบนเครื่องเช่า 2 GPU: เทรน YOLO11s (ช่วง train ไม่เกิน 60 นาที), FastAPI micro-batching (พอร์ต 8101-8104 / 8201-8204) หลัง NGINX least_conn แบบ c1/c2/c3, วัด validation + ชุดวัดผลลับ, loadgen, failover, summarize และ Live Training Dashboard · กติกาและรูปแบบไฟล์ผลยึด /workspace/coolercheck/ref/README-final.md และ /workspace/coolercheck/ref/problem.md · ห้ามใส่ API key หรือรหัสผ่านจริงในไฟล์ใด

วางแผนเมื่อ 18/12/2026 23:51 · MAX_AGENTS 6 · บัญชี cyolo1, yolo1, yolo2 · ตัวปรับเวลา k {"yolo": 0.6925, "*": 0.6925}

> แผนนี้ยังไม่ได้รันจริง — KC-QUEST เลือกบัญชีจากโควตา แล้วจำลองเวลาตาม dependency

## 1) โควตาของแต่ละบัญชี

| บัญชี | แพลน | ใช้ไป 5 ชม. | ใช้ไปสัปดาห์ | headroom | รีเซ็ต/หมดอายุ (ชม.) | U | slot | ที่มา |
|---|---|---|---|---|---|---|---|---|
| cyolo1 | default | 20% | 0% | **80%** | 168.0 | 0.125 | 3 | สมมติ (--accounts) |
| yolo1 | default | 20% | 0% | **80%** | 168.0 | 0.125 | 3 | สมมติ (--accounts) |
| yolo2 | default | 100% | 0% | **0%** | 168.0 | 0.125 | 0 | สมมติ (--accounts) |

- ⚠ ทุกบัญชีเป็นค่าสมมติ (--accounts มี % ครบ) → ไม่ได้เรียก team.py check/quota

## 2) DAG + สกิล + บัญชี

![DAG](dag.png)

**สายวิกฤต:** B01 → B03 → B07 → B08 → B13 · ยาว 9.6M tok

## 3) ตารางแจกงาน (เหตุผล KC-QUEST ทุกบล็อก)

| บล็อก | สกิล | ชื่อ | ขนาด · c | รอ | rank | บัญชี (บทบาท) | เริ่ม–จบ (นาที) | เหตุผล KC-QUEST |
|---|---|---|---|---|---|---|---|---|
| **B01** | ⚙️ cyolo | โครงโปรเจกต์ docker-compose · .env.example · Next.js scaffold | S · 0.6 | – | 9.6 | cyolo1 (ทำ) | 0.0–5.2 | ทำ: cyolo1 27.3 (U=0.125 F=0.002 S=0.784 S=0.7 L=0.0) · 0.60M ≈ 5ชม. 1.56% / สัปดาห์ 0.2% |
| B09 | 🧠 yolo | เตรียมข้อมูล + เทรน YOLO11s + baseline.pt + เลือก conf_threshold | L · 3 | – | 7.5 | yolo1 (ทำ) | 0.0–17.3 | ทำ: yolo1 27.7 (U=0.125 F=0.01 S=0.722 S=0.781 L=0.0) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% |
| B10 | ⚙️ cyolo | GPU serving: FastAPI micro-batching + NGINX c1/c2/c3 | M · 1.5 | – | 6 | cyolo1 (ทำ) | 0.0–13.0 | ทำ: cyolo1 19.5 (U=0.125 F=0.005 S=0.745 S=0.438 L=0.333) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |
| B02 | 🖼️ image | โลโก้ CoolerCheck | S · 0.6 | – | 5.1 | cyolo1 (ทำ) | 0.0–5.2 | ทำ: cyolo1 14.9 (U=0.125 F=0.002 S=0.73 S=0.372 L=0.667) · 0.60M ≈ 5ชม. 1.56% / สัปดาห์ 0.2% |
| **B03** | ⚙️ cyolo | PostgreSQL schema · migrate · seed บัญชีทดสอบ | M · 1.5 | B01 | 9 | cyolo1 (ทำ) | 5.2–18.2 | ทำ: cyolo1 22.0 (U=0.125 F=0.005 S=0.691 S=0.657 L=0.333) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |
| B04 | 🔍 review | กติกา R1–R4 · G1–G12 · BUG_MODE · สิทธิ์ · รายงาน + unit tests | M · 1.5 | B01 | 9 | yolo1 (ทำ), cyolo1 (ตรวจ) | 5.2–17.7 | ทำ: yolo1 26.1 (U=0.125 F=0.005 S=0.683 S=0.938 L=0.333) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% <br> ตรวจ: cyolo1 18.4 (U=0.125 F=0.001 S=0.679 S=0.657 L=0.667) · 0.45M ≈ 5ชม. 1.17% / สัปดาห์ 0.15% |
| B05 | ⚙️ cyolo | mock-ai-0/1 และ NGINX โหมดจำลอง | S · 0.6 | B01 | 5.1 | cyolo1 (ทำ) | 13.0–18.2 | ทำ: cyolo1 13.9 (U=0.125 F=0.002 S=0.663 S=0.372 L=0.667) · 0.60M ≈ 5ชม. 1.56% / สัปดาห์ 0.2% |
| B11 | 🧠 yolo | วัดผล: eval validation + ชุดลับ · loadgen · failover · summarize | L · 3 | B09, B10 | 4.5 | yolo1 (ทำ) | 17.3–34.6 | ทำ: yolo1 18.0 (U=0.125 F=0.01 S=0.605 S=0.469 L=0.333) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% |
| B12 | ⚙️ cyolo | Live Training Dashboard + สคริปต์จับภาพ timelapse | M · 1.5 | – | 3 | cyolo1 (ทำ) | 17.7–30.7 | ทำ: cyolo1 11.1 (U=0.125 F=0.005 S=0.624 S=0.218 L=0.667) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |
| **B07** | 🧠 yolo | API routes (auth · submit · results · override · report · telemetry · test · health) | L · 3 | B03, B04 | 7.5 | yolo1 (ทำ) | 18.2–35.5 | ทำ: yolo1 21.5 (U=0.125 F=0.01 S=0.527 S=0.781 L=0.333) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% |
| B06 | 🔍 review | Outbox Dispatcher (G4 4:1 · G5 ลองซ้ำ · upstream_stats) | L · 3 | B03, B04, B05 | 4.5 | yolo1 (ทำ), cyolo1 (ตรวจ) | 18.2–43.3 | ทำ: yolo1 12.3 (U=0.125 F=0.01 S=0.449 S=0.469 L=0.667) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% <br> ตรวจ: cyolo1 15.7 (U=0.125 F=0.003 S=0.601 S=0.328 L=0.333) · 0.90M ≈ 5ชม. 2.34% / สัปดาห์ 0.29% |
| **B08** | 🧠 yolo | หน้าเว็บทุกเส้นทาง + data-testid + build-stamp | L · 3 | B02, B07 | 4.5 | yolo1 (ทำ) | 35.5–52.8 | ทำ: yolo1 14.5 (U=0.125 F=0.01 S=0.371 S=0.469 L=0.333) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% |
| **B13** | ⚙️ cyolo | รวมระบบ · docker compose โหมดจำลอง · smoke test | M · 1.5 | B06, B08, B11, B12 | 1.5 | cyolo1 (ทำ) | 52.8–65.8 | ทำ: cyolo1 15.2 (U=0.125 F=0.005 S=0.562 S=0.109 L=0.0) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |

## 4) Gantt แผน

![Gantt](gantt-plan.png)

## 5) รอบแจกงาน

| นาทีที่ | บล็อกที่เริ่ม |
|---|---|
| 0 | B01→cyolo1, B09→yolo1, B10→cyolo1, B02→cyolo1 |
| 5.2 | B03→cyolo1, B04→yolo1+cyolo1 |
| 13 | B05→cyolo1 |
| 17.3 | B11→yolo1 |
| 17.7 | B12→cyolo1 |
| 18.2 | B07→yolo1, B06→yolo1+cyolo1 |
| 35.5 | B08→yolo1 |
| 52.8 | B13→cyolo1 |

## 6) สรุป

- บล็อก 13 · แจกได้ 13 · agent พร้อมกันสูงสุด 5/6
- เวลาประมาณ 65.8 นาที (แท่ง Gantt) · ไฟล์ผลของทีม: `/workspace/plans/coolercheck-whatif/app/`

ต่อไป: `dagplan.py export coolercheck-whatif` → `dagplan.py run coolercheck-whatif` → `dagplan.py report coolercheck-whatif`
