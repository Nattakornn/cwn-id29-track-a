# PLAN · coolercheck

**โจทย์:** สร้างระบบ CoolerCheck (ข้อ 10 · แทร็ก A · เลขผู้สอบ 29 · ป้ายเครื่อง STUDENT_TAG=hw-29a-9t631h · nonce 9t631h0a49mu · SEED 912017764) ครบตามเอกสารใน /workspace/coolercheck/ref/docs/ (DESIGN.md เป็นหลัก) : เว็บ Next.js + PostgreSQL Outbox + Dispatcher พอร์ต 3430 พร้อมโหมดจำลอง nginx + mock-ai-0/1 ที่เปิดได้ด้วย cp .env.example .env && docker compose up -d --build · และชุดสคริปต์ AI ที่รันบนเครื่องเช่า 2 GPU: เทรน YOLO11s (ช่วง train ไม่เกิน 60 นาที), FastAPI micro-batching (พอร์ต 8101-8104 / 8201-8204) หลัง NGINX least_conn แบบ c1/c2/c3, วัด validation + ชุดวัดผลลับ, loadgen, failover, summarize และ Live Training Dashboard · กติกาและรูปแบบไฟล์ผลยึด /workspace/coolercheck/ref/README-final.md และ /workspace/coolercheck/ref/problem.md · ห้ามใส่ API key หรือรหัสผ่านจริงในไฟล์ใด

วางแผนเมื่อ 18/12/2026 23:51 · MAX_AGENTS 6 · บัญชี cyolo1, yolo1, yolo2 · ตัวปรับเวลา k {"yolo": 0.6925, "*": 0.6925}

> แผนนี้ยังไม่ได้รันจริง — KC-QUEST เลือกบัญชีจากโควตา แล้วจำลองเวลาตาม dependency

## 1) โควตาของแต่ละบัญชี

| บัญชี | แพลน | ใช้ไป 5 ชม. | ใช้ไปสัปดาห์ | headroom | รีเซ็ต/หมดอายุ (ชม.) | U | slot | ที่มา |
|---|---|---|---|---|---|---|---|---|
| cyolo1 | plus | 0% | 0% | **100%** | 161.1 | 0.13 | 3 | team.py quota |
| yolo1 | default | 0% | 0% | **100%** | 156.1 | 0.133 | 3 | team.py quota |
| yolo2 | default | 8% | 71% | **29%** | 20.1 | 0.544 | 3 | team.py quota |


## 2) DAG + สกิล + บัญชี

![DAG](dag.png)

**สายวิกฤต:** B01 → B03 → B07 → B08 → B13 · ยาว 9.6M tok

## 3) ตารางแจกงาน (เหตุผล KC-QUEST ทุกบล็อก)

| บล็อก | สกิล | ชื่อ | ขนาด · c | รอ | rank | บัญชี (บทบาท) | เริ่ม–จบ (นาที) | เหตุผล KC-QUEST |
|---|---|---|---|---|---|---|---|---|
| **B01** | ⚙️ cyolo | โครงโปรเจกต์ docker-compose · .env.example · Next.js scaffold | S · 0.6 | – | 9.6 | cyolo1 (ทำ) | 0.0–5.2 | ทำ: cyolo1 30.5 (U=0.13 F=0.002 S=0.984 S=0.7 L=0.0) · 0.60M ≈ 5ชม. 1.56% / สัปดาห์ 0.2% |
| B09 | 🧠 yolo | เตรียมข้อมูล + เทรน YOLO11s + baseline.pt + เลือก conf_threshold | L · 3 | – | 7.5 | yolo2 (ทำ) | 0.0–17.3 | ทำ: yolo2 46.8 (U=0.544 F=0.034 S=0.842 S=0.781 L=0.0) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% · อันดับ 2 yolo1 31.1 |
| B10 | ⚙️ cyolo | GPU serving: FastAPI micro-batching + NGINX c1/c2/c3 | M · 1.5 | – | 6 | cyolo1 (ทำ) | 0.0–13.0 | ทำ: cyolo1 22.7 (U=0.13 F=0.005 S=0.945 S=0.438 L=0.333) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |
| B02 | 🖼️ image | โลโก้ CoolerCheck | S · 0.6 | – | 5.1 | cyolo1 (ทำ) | 0.0–5.2 | ทำ: cyolo1 18.1 (U=0.13 F=0.002 S=0.93 S=0.372 L=0.667) · 0.60M ≈ 5ชม. 1.56% / สัปดาห์ 0.2% |
| **B03** | ⚙️ cyolo | PostgreSQL schema · migrate · seed บัญชีทดสอบ | M · 1.5 | B01 | 9 | cyolo1 (ทำ) | 5.2–18.2 | ทำ: cyolo1 25.2 (U=0.13 F=0.005 S=0.891 S=0.657 L=0.333) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |
| B05 | ⚙️ cyolo | mock-ai-0/1 และ NGINX โหมดจำลอง | S · 0.6 | B01 | 5.1 | cyolo1 (ทำ) | 5.2–10.4 | ทำ: cyolo1 17.3 (U=0.13 F=0.002 S=0.875 S=0.372 L=0.667) · 0.60M ≈ 5ชม. 1.56% / สัปดาห์ 0.2% |
| B12 | ⚙️ cyolo | Live Training Dashboard + สคริปต์จับภาพ timelapse | M · 1.5 | – | 3 | cyolo1 (ทำ) | 10.4–23.4 | ทำ: cyolo1 14.4 (U=0.13 F=0.005 S=0.836 S=0.218 L=0.667) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |
| B04 | 🔍 review | กติกา R1–R4 · G1–G12 · BUG_MODE · สิทธิ์ · รายงาน + unit tests | M · 1.5 | B01 | 9 | yolo2 (ทำ), cyolo1 (ตรวจ) | 13.0–25.5 | ทำ: yolo2 44.9 (U=0.544 F=0.017 S=0.803 S=0.938 L=0.333) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% · อันดับ 2 yolo1 33.9 <br> ตรวจ: cyolo1 20.8 (U=0.13 F=0.001 S=0.824 S=0.657 L=0.667) · 0.45M ≈ 5ชม. 1.17% / สัปดาห์ 0.15% |
| B11 | 🧠 yolo | วัดผล: eval validation + ชุดลับ · loadgen · failover · summarize | L · 3 | B09, B10 | 4.5 | yolo2 (ทำ) | 17.3–34.6 | ทำ: yolo2 37.0 (U=0.544 F=0.035 S=0.725 S=0.469 L=0.333) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% · อันดับ 2 yolo1 26.4 |
| **B07** | 🧠 yolo | API routes (auth · submit · results · override · report · telemetry · test · health) | L · 3 | B03, B04 | 7.5 | yolo2 (ทำ) | 25.5–42.8 | ทำ: yolo2 40.6 (U=0.544 F=0.037 S=0.647 S=0.781 L=0.333) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% · อันดับ 2 yolo1 31.1 |
| B06 | 🔍 review | Outbox Dispatcher (G4 4:1 · G5 ลองซ้ำ · upstream_stats) | L · 3 | B03, B04, B05 | 4.5 | yolo2 (ทำ), cyolo1 (ตรวจ) | 25.5–50.6 | ทำ: yolo2 31.4 (U=0.544 F=0.038 S=0.569 S=0.469 L=0.667) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% · อันดับ 2 yolo1 26.4 <br> ตรวจ: cyolo1 22.2 (U=0.13 F=0.003 S=0.801 S=0.328 L=0.0) · 0.90M ≈ 5ชม. 2.34% / สัปดาห์ 0.29% |
| **B08** | 🧠 yolo | หน้าเว็บทุกเส้นทาง + data-testid + build-stamp | L · 3 | B02, B07 | 4.5 | yolo2 (ทำ) | 42.8–60.2 | ทำ: yolo2 33.6 (U=0.544 F=0.04 S=0.491 S=0.469 L=0.333) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% · อันดับ 2 yolo1 26.4 |
| **B13** | ⚙️ cyolo | รวมระบบ · docker compose โหมดจำลอง · smoke test | M · 1.5 | B06, B08, B11, B12 | 1.5 | cyolo1 (ทำ) | 60.2–73.1 | ทำ: cyolo1 18.4 (U=0.13 F=0.005 S=0.762 S=0.109 L=0.0) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |

## 4) Gantt แผน

![Gantt](gantt-plan.png)

## 5) รอบแจกงาน

| นาทีที่ | บล็อกที่เริ่ม |
|---|---|
| 0 | B01→cyolo1, B10→cyolo1, B02→cyolo1, B09→yolo2 |
| 5.2 | B03→cyolo1, B05→cyolo1 |
| 10.4 | B12→cyolo1 |
| 13 | B04→yolo2+cyolo1 |
| 17.3 | B11→yolo2 |
| 25.5 | B07→yolo2, B06→yolo2+cyolo1 |
| 42.8 | B08→yolo2 |
| 60.2 | B13→cyolo1 |

## 6) สรุป

- บล็อก 13 · แจกได้ 13 · agent พร้อมกันสูงสุด 5/6
- เวลาประมาณ 73.1 นาที (แท่ง Gantt) · ไฟล์ผลของทีม: `/workspace/plans/coolercheck/app/`

ต่อไป: `dagplan.py export coolercheck` → `dagplan.py run coolercheck` → `dagplan.py report coolercheck`

## 7) บล็อกที่เสี่ยงที่สุด และ What-if

### บล็อกที่เสี่ยงที่สุด: B06 · Outbox Dispatcher

| เหตุผล | รายละเอียด |
|---|---|
| รอ 3 บล็อก | ต้องรอ B03 (schema) · B04 (กติกา) · B05 (mock-ai) ถ้าบล็อกใดช้าหรือผิด B06 จะเลื่อนตาม และ B13 ต้องรอ B06 |
| งานพร้อมกันหลาย worker | G4 (ลำดับ 4 : 1 · `seq` เฉพาะครั้งแรก) ต้องล็อก `dispatcher_state` ใน transaction เดียว · การอัปเดต `upstream_stats` จาก 4 worker เสี่ยง deadlock · ทดสอบให้เห็นบั๊กได้ยากเพราะขึ้นกับจังหวะเวลา |
| เป็นบล็อก `review` ขนาด L | ผู้ตรวจอีกฝั่งอาจไม่อนุมัติภายใน `max_rounds=2` ทำให้ทั้งสายวิกฤตต้องรอ |
| ผลกระทบต่อการตรวจ | V9 (G4) · V10 (G5) · V15–V16 (2 upstream · Failover) ขึ้นกับบล็อกนี้ทั้งหมด |

แผนรับมือ: ให้ B06 มี `web/tests/dispatcher.test.ts` ของกรณี V9 · ถ้าไม่ผ่าน review ให้รันต่อด้วย `--resume` และเพิ่ม `max_rounds`

### What-if: บัญชี yolo2 โควตาหมด (สมมติ headroom 0%)

แผนสมมติอยู่ที่ [whatif/PLAN.md](whatif/PLAN.md) และ [whatif/gantt-plan.png](whatif/gantt-plan.png) (`--accounts yolo1:80,yolo2:0,cyolo1:80`)

| | แผนจริง | What-if yolo2 = 0% |
|---|---|---|
| เวลารวมโดยประมาณ | ≈ 73.1 นาที | ≈ 65.8 นาที |
| ผู้ทำบล็อก `yolo` (B07 · B08 · B09 · B11) และผู้ทำ B04 · B06 | yolo2 | yolo1 ทั้งหมด |
| บล็อกที่ทำไม่ได้ | – | ไม่มี |

สรุป: ถ้า yolo2 หมด แผนยังจบได้ครบเพราะ yolo1 รับงานฝั่ง Claude แทน และเร็วขึ้นเล็กน้อยเพราะ yolo1 มี headroom มากกว่า (ค่า U ต่ำกว่า) · ความเสี่ยงที่เหลือคือ cyolo1 เป็นบัญชีฝั่ง Codex บัญชีเดียว ถ้า cyolo1 หมด บล็อก `cyolo` และผู้ตรวจของบล็อก `review` จะไม่มีคนทำ ต้องย้ายไปฝั่ง Claude ด้วย `--set <บล็อก>.account=yolo`
