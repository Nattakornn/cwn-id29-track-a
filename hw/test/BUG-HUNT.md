# BUG-HUNT · CoolerCheck · D08

**ชุด Playwright ของทีมจับได้ 3/3 บั๊ก** ที่ค่าขอบของ R1, R4 และ G6 ผ่านเกณฑ์ EC-9 ของ [แผนทดสอบ](TEST-PLAN.md) ไม่มีบั๊กที่พลาดหรือกรณีที่ต้องเพิ่มเพื่อจับสามข้อนี้ ชุดผู้สอนสำหรับ V17 ยังไม่ได้รัน

ข้อ 10 · แทร็ก A · เลขผู้สอบ 29 · `hw-29a-9t631h` · โหมดจำลอง · 20 ธันวาคม 2026

## หลักฐานที่ยืนยันแต่ละบั๊ก

นับกติกาละครั้งเมื่อข้อทดสอบเดียวกันผ่านในโหมด 0 แล้วล้มที่ค่าขอบในโหมด 1 ตรวจผลจาก [JSON รอบฐาน](evidence/run/results.json) และ [JSON รอบ D08](evidence/bughunt/results.json) โดยเลขบรรทัดด้านล่างอ้างถึง [บันทึก Playwright](evidence/bughunt/run-full.log)

| บั๊ก | กติกา | Test Case ที่จับได้โดยตรง | จุดที่ตรวจ | ผลโหมด 0 | ผลโหมด 1 | บรรทัด |
|---|---|---|---|---|---|---|
| BUG-01 | R1 | **TC-R1-5** | `a8_f6_s6.jpg` รวม 20 | `OK` | `WARN` | 102–147 |
| BUG-02 | R4 | **TC-R4-5** | `a20_f19_s6.jpg` รวม 45 | `OK` | `INVALID` | 148–193 |
| BUG-03 | G6 | **TC-G6-1** | คิวปกติ 199 ภาพ ส่งเพิ่ม 1 ภาพ | HTTP 201 | HTTP 429 | 233–252 |

ข้อข้างเคียงที่ยอดรวม 19, 21, 44 และ 46 ผ่านทั้งสองรอบ ส่วน TC-G6-1 หยุด Dispatcher และตรวจคิวตั้งต้น 198 ภาพ การส่งภาพที่ 199 สำเร็จทั้งสองรอบ จุดที่ผิดคือคำขอภาพที่ 200 ตาม [บรรทัด 181 ของสคริปต์](e2e/tests/04-dispatcher-g4-g6.spec.ts#L181)

## ผลทั้งชุด

| รอบ | กลุ่ม 1 ผ่าน | กลุ่ม 2 ผ่าน | รวมผ่าน | ไม่ผ่าน | ข้าม / flaky |
|---|---:|---:|---:|---:|---:|
| [D06 รอบฐานที่ D07 รายงาน](TEST-REPORT.md) · `BUG_MODE=0` | 20/20 | 43/45 | 63/65 | 2 | 0 / 0 |
| D08 · `BUG_MODE=1` | 18/20 | 38/45 | 56/65 | 9 | 0 / 0 |

[ผลต่าง 7 ข้อ](evidence/bughunt/changed.tsv) เปลี่ยนจากผ่านเป็นไม่ผ่านทั้งหมด แบ่งเป็น 3 ข้อที่ยืนยันบั๊กโดยตรงในตาราง และอีก 4 ข้อดังนี้

- **TC-G6-2 และ TC-G6-3** ได้ HTTP 429 ขณะเตรียมคิวจาก 180 เป็น 200 ภาพ จึงยังไม่ถึงขั้นตรวจคำขอที่ 201 หรือทดสอบชุดด่วนและเวลารอ
- **TC-RES-1** อ่านคิวได้ 170 ภาพก่อนส่งชุดละ 30 ภาพครั้งที่ 8 แล้วได้ 429 ระบุ G6 จึงยังไม่ถึงขั้นตรวจหน้าผล 300 แถว ทั้งสามข้อนี้เป็นผลจาก BUG-03
- **TC-BUGMODE-1 ส่วน ก** ตรวจว่าค่าใน container เป็น `0` แต่รอบนี้ตั้งใจเปิด `1` จึงล้มตามเงื่อนไขของสคริปต์ ส่วน ข คือการเปรียบเทียบสองรอบในรายงานนี้

อีก 2 ข้อที่ไม่ผ่านทั้งสองรอบคือ **TC-G2-1** ได้ HTTP 400 เมื่อส่งชุดไฟล์ที่ถูกต้อง และ **TC-BUILD-1** แสดง commit เป็น `unknown` จึงแยกออกจากยอดบั๊กที่พบเฉพาะโหมด 1

## วิธีรันและตรวจสอบ

รันใน Chromium ด้วย 1 worker และ retries 0 เริ่ม 08:39:47 น. เวลาไทย ใช้ 370.3 วินาที [Playwright จบด้วยรหัส 1](evidence/bughunt/exit.log) เพราะมีข้อที่ไม่ผ่าน รันครบทั้ง 65 ข้อโดยแยกวิดีโอและ trace ไปที่ [artifacts](evidence/bughunt/artifacts/) เพื่อรักษาหลักฐานรอบฐาน

```bash
# เริ่มจาก app/
docker compose -p coolercheck down -v
BUG_MODE=1 WEB_PORT=3430 docker compose -p coolercheck up -d --build
# ตรวจ BUG_MODE ใน web และรอ /api/health ตอบ {"status":"ok"}
E="$(realpath ../test/evidence)/bughunt"
(
  cd ../test/e2e
  RESULTS_JSON="$E/results.json" npx playwright test --output="$E/artifacts" > "$E/run-full.log" 2>&1
)
```

[บันทึกการเปิดระบบ](evidence/bughunt/startup.log) และ [ค่าจาก container](evidence/bughunt/environment.log) ยืนยันโหมดทดสอบ ตรวจชื่อ กลุ่ม และไฟล์ของทั้ง 65 ข้อด้วย [compare.py](evidence/bughunt/compare.py) ได้ [ยอดเปรียบเทียบ](evidence/bughunt/comparison.log) และตรวจ [SHA-256 ก่อนรัน](evidence/bughunt/before.sha256) ของ spec, helper, config และ JSON รอบฐาน [ผ่านทุกรายการ](evidence/bughunt/verified.log)

รอบทดสอบจบ 08:45:58 น. เก็บผลต่างและ [SHA-256 ของหลักฐาน](evidence/bughunt/evidence.sha256) แล้ว [คืนระบบเป็น BUG_MODE=0](evidence/bughunt/restore.log) ตรวจสุขภาพผ่านเวลา 08:46:01 น. เปิดเฉลยเวลา 08:46:08 น. เพื่อจับคู่รหัสบั๊กก่อนเขียนรายงานฉบับนี้ ไม่มีการแก้ spec หรือผลรันหลังเปิดเฉลย

ตรวจหลักฐานซ้ำได้จาก `app/` โดยไม่ต้องรันเว็บใหม่

```bash
sha256sum -c ../test/evidence/bughunt/before.sha256
(cd ../test/evidence/bughunt && sha256sum -c --quiet evidence.sha256 && python3 compare.py | diff -u changed.tsv -)
```
