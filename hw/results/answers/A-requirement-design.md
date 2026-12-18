# คำตอบของ AI · ระยะ A (A1–A4)

**วันที่:** 2026-12-18 · **ผู้ตอบ:** Claude Code (Claude Opus 5.5)

| ขั้น | ไฟล์ | สรุป |
|---|---|---|
| A1 | `docs/USER-STORIES.md` | 18 เรื่อง (Must 13 · Should 4 · Could 1) ทุกเรื่องเป็นบทบาทผู้ส่งงาน ผู้ตรวจทาน หรือผู้ดูแลระบบ และอ้างบรรทัดของบทสัมภาษณ์ |
| A2 | `docs/REQUIREMENTS.md` | FR 17 ข้อ · BR 16 ข้อ (G1–G12 · R1–R4) พร้อมค่าขอบ 3 จุดตรงตารางโจทย์ · NFR 8 ข้อ (p95 ≤ 1,000 ms · error < 1% · `status_agreement` ≥ 80.0 · ดีกว่า Baseline ≥ 5.0) · ตาราง User Story → Requirement |
| A3 | `docs/DESIGN.md` | Mermaid 4 ภาพ (Architecture · ER · Sequence · State ตรวจแล้วว่าวาดได้) · API contract `POST /v1/detect` · การออกแบบ G3 · G4 · G5 · G6 · ข้อกำหนดของเว็บเพื่อการตรวจครบ 5 ส่วน |
| A4 | `docs/TEST-DATA.md` · `docs/BUGS-SECRET.md` | ข้อมูลค่าขอบทุกจุดของ R1–R4 และ G1–G12 · บั๊ก 3 ข้อที่ค่าขอบ: R1 (T = 20) · R4 (T = 45) · G6 (P + n = 200) |

การตัดสินใจหลักในการออกแบบ:
- Dispatcher ส่ง `attempt` ในคำขอ ทำให้ mock ทำ `fail2` ได้โดยไม่ต้องเก็บสถานะ แม้ครั้งถัดไปไปตก upstream อีกตัว
- G4 หยิบงานใน transaction ที่ล็อกแถว `dispatcher_state` · `data-seq` ตั้งเฉพาะการหยิบครั้งแรก
- G6 นับ P ภายใต้ `pg_advisory_xact_lock` เพื่อไม่ให้ชุดที่ส่งพร้อมกันเกินเพดาน
- อัตราปกติคิดเป็นจำนวนเต็มหน่วย 0.1 (`rate10`) ทั้งการปัดและการเทียบสีแดง
