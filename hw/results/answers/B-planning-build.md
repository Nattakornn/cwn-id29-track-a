# คำตอบของ AI · ระยะ B (แทร็ก A · ข้อ 10 CoolerCheck)

| ขั้น | ผลของ AI | ไฟล์ |
|---|---|---|
| B1 | แตกงาน 13 บล็อก · 5 สกิล (`cyolo` · `yolo` · `review` · `image` และ `exclusive` ของ B13) · บล็อก `review` 2 บล็อก (B04 กติกา · B06 Dispatcher) | [plan/blocks.json](../../plan/blocks.json) |
| B2 | DAG: สายวิกฤต B01 → B03 → B07 → B08 → B13 · แผน KC-QUEST ≈ 73.1 นาที · บล็อกเสี่ยงที่สุด B06 · What-if yolo2 = 0% → ≈ 65.8 นาที จบครบ | [plan/PLAN.md](../../plan/PLAN.md) · [plan/dag.png](../../plan/dag.png) · [plan/gantt-plan.png](../../plan/gantt-plan.png) |
| B3 | ทีมรันจริง 13/13 บล็อก · 35 การเรียก · 1,869,114 tokens · B04 ผ่านรอบ 2 · B06 ใช้ 16 การเรียกก่อนผ่าน · cyolo1 โควตาหมดกลางทาง | [plan/REPORT.md](../../plan/REPORT.md) · [plan/gantt-actual.png](../../plan/gantt-actual.png) · [agent-team/](../../agent-team/) |

## ผล smoke test ของ B13 (โหมดจำลอง · สรุปจาก [app/TEST.md](../../app/TEST.md))

| รายการ | ผล |
|---|---|
| `docker compose up -d --build` → `/api/health` 200 | 48.4 วินาที (เกณฑ์ ≤ 600) |
| ค่าขอบ 21 ไฟล์ของ TEST-DATA.md §2 | ตรง 21/21 |
| ชุด 30 ภาพ | OK ครบใน ≈ 2.0 วินาที (เกณฑ์ ≤ 60) · 2 upstream ฝั่งละ 15 |
| G5 `fail2` · `poison` | 500,500,200 → OK · 500×3 → ERROR |
| Failover (หยุด mock-ai-1) | 20/20 OK |
| G4 ลำดับหยิบ | `UUUUNUUUUNUUNNNNNNNN` |
| G6 | รายการที่ 201 ได้ 429 + `Retry-After: 60` · ด่วนยังรับ |
| Vitest | 218/218 ผ่าน (กติกา 208 · Dispatcher 10) |
