# PLAN · coolercheck-ai

**โจทย์:** เติมสคริปต์ฝั่ง AI ที่ยังขาดของ CoolerCheck (แทร็ก A · hw-29a-9t631h · nonce 9t631h0a49mu · SEED 912017764) ในโฟลเดอร์ app เดิม ให้รันระยะ M · C บนเครื่องเช่า 2 GPU ได้ครบ

วางแผนเมื่อ 19/12/2026 21:44 · MAX_AGENTS 6 · บัญชี cyolo1, yolo1, yolo2 · ตัวปรับเวลา k {"yolo": 0.4076, "*": 0.1778, "cyolo": 0.14, "image": 0.1, "review": 0.1148}

> แผนนี้ยังไม่ได้รันจริง — KC-QUEST เลือกบัญชีจากโควตา แล้วจำลองเวลาตาม dependency

## 1) โควตาของแต่ละบัญชี

| บัญชี | แพลน | ใช้ไป 5 ชม. | ใช้ไปสัปดาห์ | headroom | รีเซ็ต/หมดอายุ (ชม.) | U | slot | ที่มา |
|---|---|---|---|---|---|---|---|---|
| cyolo1 | plus | 0% | 16% | **84%** | 139.3 | 0.147 | 3 | team.py quota |
| yolo1 | default | 0% | 9% | **91%** | 134.3 | 0.152 | 3 | team.py quota |
| yolo2 | default | 5% | 1% | **95%** | 166.3 | 0.126 | 3 | team.py quota |


## 2) DAG + สกิล + บัญชี

![DAG](dag.png)

**สายวิกฤต:** F1 → F3 · ยาว 4.5M tok

## 3) ตารางแจกงาน (เหตุผล KC-QUEST ทุกบล็อก)

| บล็อก | สกิล | ชื่อ | ขนาด · c | รอ | rank | บัญชี (บทบาท) | เริ่ม–จบ (นาที) | เหตุผล KC-QUEST |
|---|---|---|---|---|---|---|---|---|
| **F1** | 🧠 yolo | เติม ai/train: prepare_data · rules.py · pick_threshold · requirements · README | M · 1.5 | – | 4.5 | yolo1 (ทำ) | 0.0–5.1 | ทำ: yolo1 35.6 (U=0.152 F=0.005 S=0.961 S=1.0 L=0.0) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% · อันดับ 2 yolo2 33.8 |
| F2 | ⚙️ cyolo | เติม ai/serve: start_c1/2/3 · stop_all · nginx.conf · nginx_c1/c2 · README | M · 1.5 | – | 1.5 | cyolo1 (ทำ) | 0.0–2.6 | ทำ: cyolo1 23.9 (U=0.147 F=0.006 S=0.961 S=0.233 L=0.0) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |
| F4 | ⚙️ cyolo | เติม gpu_agent + dashboard server/หน้า + backcheck | M · 1.5 | – | 1.5 | cyolo1 (ทำ) | 0.0–2.6 | ทำ: cyolo1 20.0 (U=0.147 F=0.006 S=0.922 S=0.233 L=0.333) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |
| **F3** | 🧠 yolo | เติม ai/eval + failover + summarize | L · 3 | F1 | 3 | yolo1 (ทำ) | 5.1–15.3 | ทำ: yolo1 29.5 (U=0.152 F=0.011 S=0.883 S=0.667 L=0.0) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% · อันดับ 2 yolo2 28.3 |

## 4) Gantt แผน

![Gantt](gantt-plan.png)

## 5) รอบแจกงาน

| นาทีที่ | บล็อกที่เริ่ม |
|---|---|
| 0 | F2→cyolo1, F4→cyolo1, F1→yolo1 |
| 5.1 | F3→yolo1 |

## 6) สรุป

- บล็อก 4 · แจกได้ 4 · agent พร้อมกันสูงสุด 3/6
- เวลาประมาณ 15.3 นาที (แท่ง Gantt) · ไฟล์ผลของทีม: `/workspace/plans/coolercheck-ai/app/`

ต่อไป: `dagplan.py export coolercheck-ai` → `dagplan.py run coolercheck-ai` → `dagplan.py report coolercheck-ai`
