# บันทึกผลรัน กลุ่ม 1 (ข้อขั้นต่ำ · 20 ข้อ · `@g1`)

บล็อก D05 (yolo2) · 20 ธันวาคม 2026 · ระบบโหมดจำลอง `http://127.0.0.1:3430` (`BUG_MODE=0` · `AI_MODE=mock` อ่านจาก container `web`)
คำสั่ง: `cd test/e2e && npx playwright test --grep @g1` · Playwright 1.66.1 · Chromium · 1 worker

## สรุป

| รอบ | เริ่ม (UTC) | ผ่าน | ไม่ผ่าน | flaky | เวลา | ไฟล์ผล |
|---|---|---|---|---|---|---|
| 1 | 2026-12-19T18:04:13Z | **20** | 0 | 0 | 99.0 วินาที | [results-group1.json](results-group1.json) (ตอนรันคือ `results.json`) · [run-group1.log](run-group1.log) |
| 2 (ตรวจความนิ่ง) | 2026-12-19T18:06:00Z | **20** | 0 | 0 | 98.5 วินาที | [results-group1-run2.json](results-group1-run2.json) · [run-group1-run2.log](run-group1-run2.log) |

- EC-1 (กลุ่ม 1 ผ่านใน `BUG_MODE=0`) = **20 / 20 = 100 %** · ผลสองรอบตรงกันทุกข้อ (EC-8 · flaky = 0)
- **ไม่มีข้อที่ไม่ผ่าน** จึงไม่มีข้อที่ต้องจัดเป็น เว็บผิด / แผนผิด / สคริปต์ผิด · ไม่ได้แก้ผลที่คาดหวังจาก TEST-PLAN §3 ข้อใด
- วิดีโอ 960×540 ของรอบ 1 อยู่ใน `test/e2e/test-results/` (ยาว 6.6–6.8 วินาทีต่อข้อ) · แผนที่ TC → วิดีโอ: [videos-group1.tsv](videos-group1.tsv)
- `results.json` จะถูกเขียนทับเมื่อ D06 รันทั้งชุด · สำเนาผลของกลุ่ม 1 อยู่ที่ `results-group1.json`

## ผลรายข้อ (รอบ 1 · ค่าจริงจาก `result-row` ที่บันทึกใน annotation `row` ของ results.json)

| รหัส | ไฟล์ | คาด | ได้ `data-status` | cola/fanta/sprite | attempts | seq | upstream | ผล |
|---|---|---|---|---|---|---|---|---|
| TC-R1-1 | `a3_f3_s3.jpg` | ALERT | ALERT | 3/3/3 | 1 | 1 | :8101 | ผ่าน |
| TC-R1-2 | `a4_f3_s3.jpg` | WARN | WARN | 4/3/3 | 1 | 1 | :8201 | ผ่าน |
| TC-R1-3 | `a5_f3_s3.jpg` | WARN | WARN | 5/3/3 | 1 | 1 | :8101 | ผ่าน |
| TC-R1-4 | `a7_f6_s6.jpg` | WARN | WARN | 7/6/6 | 1 | 1 | :8201 | ผ่าน |
| TC-R1-5 | `a8_f6_s6.jpg` | OK | OK | 8/6/6 | 1 | 1 | :8101 | ผ่าน |
| TC-R1-6 | `a9_f6_s6.jpg` | OK | OK | 9/6/6 | 1 | 1 | :8201 | ผ่าน |
| TC-R2-1 | `a12_f12_s0.jpg` | ALERT | ALERT | 12/12/0 | 1 | 1 | :8101 | ผ่าน |
| TC-R3-1 | `a12_f12_s1.jpg` | WARN | WARN | 12/12/1 | 1 | 1 | :8201 | ผ่าน |
| TC-R3-2 | `a12_f12_s2.jpg` | WARN | WARN | 12/12/2 | 1 | 1 | :8101 | ผ่าน |
| TC-R3-3 | `a12_f12_s3.jpg` | OK | OK | 12/12/3 | 1 | 1 | :8201 | ผ่าน |
| TC-R3-4 | `a12_f12_s4.jpg` | OK | OK | 12/12/4 | 1 | 1 | :8101 | ผ่าน |
| TC-R4-1 | `a0_f0_s0.jpg` | INVALID | INVALID | 0/0/0 | 1 | 1 | :8201 | ผ่าน |
| TC-R4-2 | `a1_f0_s0.jpg` | ALERT | ALERT | 1/0/0 | 1 | 1 | :8101 | ผ่าน |
| TC-R4-3 | `a1_f1_s0.jpg` | ALERT | ALERT | 1/1/0 | 1 | 1 | :8201 | ผ่าน |
| TC-R4-4 | `a20_f18_s6.jpg` | OK | OK | 20/18/6 | 1 | 1 | :8101 | ผ่าน |
| TC-R4-5 | `a20_f19_s6.jpg` | OK | OK | 20/19/6 | 1 | 1 | :8201 | ผ่าน |
| TC-R4-6 | `a20_f20_s6.jpg` | INVALID | INVALID | 20/20/6 | 1 | 1 | :8101 | ผ่าน |
| TC-PRI-1 | `a0_f0_s0_p.jpg` | INVALID | INVALID | 0/0/0 | 1 | 1 | :8201 | ผ่าน |
| TC-PRI-2 | `a30_f15_s1.jpg` | INVALID | INVALID | 30/15/1 | 1 | 1 | :8101 | ผ่าน |
| TC-MOCK-1 | `cooler.jpg` | OK · 8/8/8 | OK | 8/8/8 | 1 | 1 | :8201 | ผ่าน |

ทุกข้อผ่านผลที่คาดหวังร่วมด้วย: 1 แถว · `data-unit="U1"` · `data-urgent="false"` · `data-attempts="1"` · `data-seq` / `data-upstream` / `data-request-id` ไม่ว่าง · `data-original-status` = `data-status` · `submit-error` ไม่แสดง · POST `/api/submit` = 201

## ข้อสังเกต (ไม่กระทบผลกลุ่ม 1)

1. `build-stamp` ในวิดีโอแสดง commit เป็น `unknown` (`hw-29a-9t631h · mock · unknown · <UTC>`) ตรงกับข้อสงสัย S1 · เป็นเรื่องของ TC-BUILD-1 (กลุ่ม 2 · D06) ไม่ใช่กลุ่ม 1
2. upstream สลับ `:8101` / `:8201` ระหว่างข้อ (หลัง reset แต่ละครั้ง) สอดคล้องกับ `least_conn` · `data-seq` เริ่มที่ 1 ทุกข้อ ยืนยันว่า reset ตั้งเลขลำดับใหม่
3. ภาพทดสอบเป็น JPEG จริง 640×360 วาดชื่อไฟล์บนภาพ (ffmpeg · `lib/fixtures.ts`) ไม่มีข้อใดได้ `ERROR` จากภาพปลอม (S3)
4. ข้อจำกัดที่กลุ่ม 1 ไม่ได้วัด: ใช้ไฟล์ละ 1 ข้อตามแผน จึงไม่ได้ตรวจกรณีส่ง 21 ไฟล์ในชุดเดียว (TEST-DATA §2 บอกว่าทำได้) · helper `setupDefaultsSeq()` มีไว้สำหรับกรณีนั้น
