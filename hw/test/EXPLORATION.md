# บันทึกการสำรวจ (Exploratory Testing) · CoolerCheck · ระยะ D1

ข้อ 10 · แทร็ก A · เลขผู้สอบ 29 · `STUDENT_TAG=hw-29a-9t631h` · Charter อยู่ใน [CHARTERS.md](CHARTERS.md)
วันที่สำรวจ 20 ธันวาคม 2026 เวลา 00:33–00:47 น. (เวลาไทย) · ผู้สำรวจ: agent D01 (yolo1)

## สภาพแวดล้อม

| เรื่อง | ค่า |
|---|---|
| เปิดระบบ | `cd app && (test -f .env \|\| cp .env.example .env) && WEB_PORT=3430 docker compose -p coolercheck up -d --build` → `GET /api/health` = `{"status":"ok"}` (5 service: web · db · nginx · mock-ai-0 · mock-ai-1) |
| `.env` | ค่าจาก `.env.example` ไม่แก้: `AI_MODE=mock` · `BUG_MODE=0` · `MOCK_DELAY_MS=200` · `ENABLE_TEST_API=1` · `TEST_KEY=hw-test-key` |
| เครื่องมือ | `playwright-cli` 0.1.27 ติดตั้งด้วย `npm i -g @playwright/cli@latest` · **ต้องใช้ `open --browser=chromium`** เพราะค่าตั้งต้นเรียก Google Chrome ที่ `/opt/google/chrome/chrome` ซึ่งไม่มีในเครื่อง (Chromium 1259 อยู่ใน `/ms-playwright`) · `curl` ใช้เฉพาะ `/api/health` และ `/api/test/*` |
| แยกบัญชี | ใช้ session ของ `playwright-cli` แยกต่อบัญชี: `-s=staff1` · `-s=staff2` · `-s=reviewer1` · `-s=admin1` (เบราว์เซอร์คนละตัว cookie ไม่ปนกัน) |
| ข้อมูลทดสอบ | `test/exploration-data/make-data.sh /tmp/d01data` สร้างภาพจริงด้วย ffmpeg (JPEG/PNG/GIF 320×180) · ขนาดพอดีด้วย `truncate` (5,242,879 · 5,242,880 · 5,242,881 ไบต์) · ไม่ commit ไฟล์ภาพ (รวม ~16 MB) |
| สคริปต์ช่วย | `test/exploration-data/{pw,login,submit,rows,apisubmit,override}` เป็น bash ที่เรียก `playwright-cli` และบันทึกทุกคำสั่ง + ผลลง `test/evidence/exploration/commands-CH*.log` (รวม 438 คำสั่ง) |
| upstream | `mock-ai-0` = `172.20.0.4:8101` · `mock-ai-1` = `172.20.0.3:8201` (IP ของ Docker network อาจเปลี่ยนเมื่อสร้างใหม่) |

### รูปแบบคำสั่ง playwright-cli ที่ใช้จริง (ดูครบใน commands-CH*.log)

```bash
playwright-cli -s=staff1 open --browser=chromium http://127.0.0.1:3430/login
playwright-cli -s=staff1 fill "[data-testid=login-username]" staff1
playwright-cli -s=staff1 fill "[data-testid=login-password]" Hw-test-pass
playwright-cli -s=staff1 click "[data-testid=login-submit]"
playwright-cli -s=staff1 goto http://127.0.0.1:3430/submit
playwright-cli -s=staff1 click "[data-testid=submit-files]"        # เปิด file chooser
playwright-cli -s=staff1 upload /tmp/d01data/edge/a3_f3_s3.jpg ...  # ตอบ file chooser
playwright-cli -s=staff1 check "[data-testid=submit-urgent]"
playwright-cli -s=staff1 click "[data-testid=submit-send]"
playwright-cli -s=staff1 eval "() => document.querySelector('[data-testid=submit-error]')?.innerText"
playwright-cli -s=staff1 requests                 # ดูรหัส HTTP ของ /api/submit
playwright-cli -s=staff1 response-headers 353     # ดู Retry-After
playwright-cli -s=reviewer1 select "[data-testid=override-status]" OK
playwright-cli -s=reviewer1 fill "[data-testid=override-reason]" 1234567890
playwright-cli -s=reviewer1 click "[data-testid=report-export-csv]"   # ไฟล์ลง .playwright-cli/
playwright-cli -s=reviewer1 screenshot --filename=CH3-01-report-60.png
playwright-cli -s=reviewer1 snapshot --filename=snap-CH3-report.yml
playwright-cli close-all
```

การทดสอบระดับ API (ข้ามการตรวจฝั่ง client) ทำผ่าน `playwright-cli -s=<บัญชี> eval "async () => fetch('/api/submit', …)"` เพื่อใช้ cookie ของบัญชีนั้นจริง

---

## CH-1 · สิทธิ์และการมองเห็นตามบทบาท (30 นาที · staff1 · staff2 · reviewer1 · admin1 · ไม่ล็อกอิน)

| # | ขั้นตอน / คำสั่ง | ผลที่คาด | ผลที่พบ | หลักฐาน | ผล |
|---|---|---|---|---|---|
| 1.1 | `fill login-username staff1` · `fill login-password wrong-pass` · `click login-submit` | อยู่ที่ `/login` · `login-error` แสดงข้อความ · ช่องรหัสเป็น `type=password` | `/login` · "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" · `type="password"` | CH1-01-login-error.png | ผ่าน |
| 1.2 | ล็อกอิน 4 บัญชีด้วย `Hw-test-pass` | ทุกบัญชีเข้าได้ · หน้าแรกตามบทบาท | staff1/staff2 → `/submit` (หัวข้อ "ส่งภาพตู้แช่ · U1/U2") · reviewer1 → `/results` · admin1 → `/telemetry` | CH1-02-landing-*.png · snap-CH1-landing-*.yml | ผ่าน |
| 1.3 | ดูเมนู (`snapshot`) | staff: ส่งงาน+ผลตรวจ · reviewer: ผลตรวจ+รายงาน · admin: สถานะระบบเท่านั้น | ตรงตามคาดทุกบทบาท | snap-CH1-landing-*.yml | ผ่าน |
| 1.4 | `build-stamp` ทุกหน้า | `STUDENT_TAG` · `AI_MODE` · commit แบบสั้น · เวลา UTC | `hw-29a-9t631h · mock · unknown · 2026-12-19T17:33:58Z` → **commit แสดง `unknown`** (เพราะ `GIT_COMMIT=` ว่างใน `.env.example`) | CH1-01 (ท้ายหน้า) | **ข้อสงสัย S1** |
| 1.5 | staff1 ส่ง `a9_f7_s5_u1only.jpg` · staff2 ส่ง `a12_f12_s0_u2only.jpg` แล้ว `eval` อ่าน `result-row` ของแต่ละบัญชี | staff1 เห็นเฉพาะ U1 · staff2 เห็นเฉพาะ U2 · reviewer1 เห็นทั้ง 2 · staff ไม่มี `override-open` | staff1 1 แถว (U1) · staff2 1 แถว (U2) · reviewer1 2 แถว + `override-open` ทุกแถว · staff ไม่มีปุ่ม | CH1-03 · CH1-04 · CH1-05 | ผ่าน |
| 1.6 | `goto` URL ตรง 4 หน้า × 4 บัญชี (16 กรณี) | ไม่มีสิทธิ์ → `/login` หรือ 403 | staff → `/report` `/telemetry` ถูกส่งไป `/login` · reviewer1 → `/submit` `/telemetry` ไป `/login` · admin1 → `/submit` `/results` `/report` ไป `/login` · หน้าที่มีสิทธิ์เปิดได้ทั้งหมด | CH1-06-admin1-results-redirect.png · commands-CH1.log | ผ่าน |
| 1.7 | `eval fetch('/api/items/2/override')` ด้วย staff1 · staff2 · admin1 | 403 | 403 `{"error":"forbidden"}` ทั้ง 3 บัญชี | commands-CH1.log | ผ่าน |
| 1.8 | `eval fetch('/api/submit')` ด้วย admin1 และ reviewer1 | 403 ไม่บันทึกรายการ | 403 ทั้งคู่ | commands-CH1.log | ผ่าน |
| 1.9 | `eval fetch('/api/report/csv')` ด้วย staff1 · staff2 · admin1 · reviewer1 | เฉพาะ reviewer1 ได้ 200 | staff/admin 403 · reviewer1 200 | commands-CH1.log | ผ่าน |
| 1.10 | ไม่ล็อกอิน (`curl`) `/results` `/telemetry` และ POST override | 307 → `/login` / 403 | 307 → `/login` · 403 | commands-CH1.log | ผ่าน |
| 1.11 | `click "a[href='/logout']"` แล้ว `goto /results` | ออกจากระบบ cookie หาย กลับ `/login` | `/login` · `cookie-list` = ไม่มี cookie | CH1-07-staff2-after-logout.png | ผ่าน |
| 1.12 | admin1 ถูกพาไป `/login` (ข้อ 1.6) แล้ว `goto /telemetry` | session ยังอยู่ | ยังเข้า `/telemetry` ได้ (redirect ไม่ล้าง session) แต่หน้า `/login` แสดงฟอร์มล็อกอินทั้งที่ล็อกอินอยู่ | commands-CH1.log | ข้อสังเกต S7 |

หมายเหตุ: `click "text=ออกจากระบบ"` ครั้งแรกไม่ทำงานเพราะ selector แบบ `text=` ไม่รองรับใน `playwright-cli` (เป็นข้อผิดพลาดของผู้สำรวจ ไม่ใช่ของเว็บ) · console มี 404 ของ `/favicon.ico` ทุกหน้า (ความงาม ไม่กระทบ)

## CH-2 · การส่งงาน ค่าขอบ ขนาดไฟล์ และคิว (45 นาที · staff1 · staff2 · admin1 · reviewer1 นับแถว)

| # | ขั้นตอน / คำสั่ง | ผลที่คาด | ผลที่พบ | หลักฐาน | ผล |
|---|---|---|---|---|---|
| 2.1 | `upload` 21 ไฟล์ค่าขอบ (TEST-DATA §2) ในชุดเดียว | สถานะตามตาราง: OK 7 · WARN 5 · ALERT 5 · INVALID 4 | ตรงทั้ง 21 ไฟล์ (เช่น `a3_f3_s3` ALERT · `a4_f3_s3` WARN · `a8_f6_s6` OK · `a12_f12_s0` ALERT · `a12_f12_s3` OK · `a20_f19_s6` OK · `a20_f20_s6` INVALID · `a30_f15_s1` INVALID · `cooler.jpg` OK) · `data-attempts`=1 ทุกแถว | CH2-01-edge-21-results.png · commands-CH2.log | ผ่าน |
| 2.2 | ชุด 31 ภาพ (UI) | ปฏิเสธทั้งชุด · `submit-error` · แถวไม่เพิ่ม | "เลือกภาพได้ 1–30 ภาพต่อชุด" · แถว 21 → 21 | CH2-02-batch31-rejected.png | ผ่าน |
| 2.3 | กดส่งโดยไม่เลือกไฟล์ (0) | ปฏิเสธ | ข้อความเดียวกับ 2.2 · แถวไม่เพิ่ม | CH2-03-batch0-rejected.png | ผ่าน |
| 2.4 | ชุด 30 ภาพ (UI) | รับ 30 แถว | 21 → 51 | commands-CH2.log | ผ่าน |
| 2.5 | API ตรง 31 / 0 / ด่วน 6 / ด่วน 5 / 1 | 400 · 400 · 400 · 201 · 201 (server ตรวจเองไม่พึ่ง client) | 400 `rule:G1` · 400 `G1` · 400 `G3` · 201 · 201 | commands-CH2.log | ผ่าน |
| 2.6 | ชุด `5mbp1` (5,242,881 ไบต์) + ภาพปกติ 2 ภาพ | ปฏิเสธทั้งชุด รวมภาพปกติ | "ไฟล์ใหญ่เกิน 5 MB: a9_f7_s5_5mbp1.jpg" · แถวไม่เพิ่ม (57 → 57) | CH2-04-5mbp1-rejected.png | ผ่าน |
| 2.7 | `5mb` (5,242,880) และ `5mbm1` (5,242,879) | รับ · สถานะ OK | รับทั้งคู่ OK | commands-CH2.log | ผ่าน |
| 2.8 | API ตรงขนาด 5,242,880 / 5,242,881 | 201 / 400 | 201 / 400 `rule:G2` | commands-CH2.log | ผ่าน |
| 2.9 | GIF จริง · ข้อความนามสกุล .jpg · GIF นามสกุล .jpg | ปฏิเสธทั้งชุด (ตรวจ magic bytes) | "รับเฉพาะภาพ JPG หรือ PNG: …" ทั้ง 3 กรณี | CH2-05-gif-rejected.png | ผ่าน |
| 2.10 | PNG จริง | รับ | รับ OK | commands-CH2.log | ผ่าน |
| 2.11 | API: ชื่อ `.txt` แต่เนื้อเป็น JPEG · ชื่อ `.jpg` แต่เนื้อเป็น PNG | ไม่ระบุชัดในสเปก (สเปกตรวจ magic bytes) | รับทั้งคู่ (201) — ไม่ตรวจนามสกุล | commands-CH2.log | ข้อสังเกต S4 |
| 2.12 | ด่วน 6 (UI) | ปฏิเสธทั้งชุด | "ชุดด่วนมีได้ไม่เกิน 5 รายการ" แถวไม่เพิ่ม | CH2-06-urgent6-rejected.png | ผ่าน |
| 2.13 | ด่วน 5 (UI) | รับ · `data-urgent="true"` ทุกแถว | รับ 5 แถว `urg=true` | commands-CH2.log | ผ่าน |
| 2.14 | `reset` + หยุด Dispatcher · staff1 API 30×6 = 180 · staff2 API 19 → `telemetry-pending` | 199 | 199 | commands-CH2.log | ผ่าน |
| 2.15 | staff2 ส่ง 1 ภาพ (UI) (P + n = 200) | รับ | รับ | commands-CH2.log | ผ่าน |
| 2.16 | staff1 ส่ง 1 ภาพ (UI) (P + n = 201) · `requests` · `response-headers` | 429 · `Retry-After: 60` · `submit-error` · ไม่บันทึก | `[POST] /api/submit => [429]` · `retry-after: 60` · "คิวเต็ม ลองใหม่ใน 60 วินาที" | CH2-07-queue-201-429.png | ผ่าน |
| 2.17 | API n = 9 · 16 · 17 · 30 ที่ P = 200 | Retry-After = 120 · 120 · 180 · 240 (สูตร max(60, ⌈(P+n−200)/8⌉×60)) | 120 · 120 · 180 · 240 | commands-CH2.log | ผ่าน |
| 2.18 | ด่วน 5 ที่ P = 200 · `telemetry-pending` | รับ · pending ยัง 200 (ไม่นับด่วน) | รับ · pending = 200 | CH2-08-telemetry-pending-200.png | ผ่าน |
| 2.19 | เปิด Dispatcher แล้วดูผล 205 รายการ | รายการปกติได้ OK | **199 รายการที่ส่งผ่าน `eval fetch` ได้ `ERROR` (`data-attempts`=3)** · ล็อก NGINX = HTTP 400 จาก mock · สาเหตุ: ไฟล์ทดสอบเป็น JPEG 22 ไบต์ที่มีแค่ magic bytes เปิดเป็นภาพไม่ได้ → mock ตอบ `400 cannot open image` | commands-CH2.log · `app/logs/nginx_access.log` | ข้อสังเกต S3 (ข้อมูลทดสอบผิด ไม่ใช่บั๊ก) |

หลังข้อ 2.19 เปลี่ยน `apisubmit` ให้ใช้ JPEG จริง 320×180 ทุกครั้ง ผลหลังจากนั้นเป็น OK ตามคาด

## CH-3 · ผลตรวจ แก้ผล และรายงาน CSV (40 นาที · staff1 · staff2 · reviewer1)

ข้อมูล: `reset` → staff1 ส่ง `a8_f6_s6_r1..r3` (OK) · `a7_f6_s6_r1..r2` (WARN) · `a0_f0_s0_r1` (INVALID) · staff2 ส่ง `a12_f12_s1` (WARN) · `a3_f3_s3` (ALERT) · `a8_f6_s6` (OK)

| # | ขั้นตอน / คำสั่ง | ผลที่คาด | ผลที่พบ | หลักฐาน | ผล |
|---|---|---|---|---|---|
| 3.1 | reviewer1 `goto /report` (เวลาเครื่อง 17:40 UTC = 00:40 เวลาไทย) | `report-date` = 2026-12-20 (วันไทย ไม่ใช่ 19 ตาม UTC) | `2026-12-20` | CH3-01-report-60.png | ผ่าน |
| 3.2 | อ่าน `report-row` | U1: total 6 · ok 3 · warn 2 · invalid 1 · ok_rate 60.0 · alert none · U2: 3 · 1/1/1 · 33.3 · red | ตรงทุกค่า · U1 ตัวอักษรสีปกติ · U2 สีแดง `rgb(166,27,24)` | CH3-01-report-60.png | ผ่าน (G9 ไม่นับ INVALID · G10 ที่ 60.0 พอดีไม่แดง) |
| 3.3 | แก้ผล `a7_f6_s6_r1` เหตุผล `123456789` (9) | ปฏิเสธ · `override-error` · สถานะไม่เปลี่ยน | "เหตุผลต้องยาวอย่างน้อย 10 ตัวอักษร" · WARN เดิม | CH3-02-override-9chars-rejected.png | ผ่าน |
| 3.4 | เหตุผล `"   123456789   "` (9 หลังตัดช่องว่าง) · `ตรวจซ้ำแล` (9 code point) | ปฏิเสธ | ปฏิเสธทั้งคู่ | commands-CH3.log | ผ่าน |
| 3.5 | เหตุผล `1234567890` (10) → OK | รับ · status OK · original WARN | รับ · `data-status=OK` · `data-original-status=WARN` | CH3-03-override-10chars-ok.png | ผ่าน |
| 3.6 | เหตุผล `12345678901` (11) แก้ `a8_f6_s6_r1` OK → ALERT | รับ · original OK | รับ · ALERT · orig OK | commands-CH3.log | ผ่าน |
| 3.7 | API ตรง: 9 ตัว · 9 + ช่องว่าง · ช่องว่างล้วน 10 · `\t123456789\n` · `ตรวจซ้ำแล้ว` (11 code point) | 400 ×4 · 200 | 400 ×4 · 200 | commands-CH3.log | ผ่าน |
| 3.8 | API: status `ERROR` · `FOO` · id ไม่มีอยู่ | ปฏิเสธ | 400 "สถานะที่เลือกไม่ถูกต้อง" ×2 · 409 "ไม่พบรายการที่ประมวลผลเสร็จแล้ว" | commands-CH3.log | ผ่าน |
| 3.9 | API: แก้ `a8_f6_s6_r2` OK → OK (สถานะเดิม) | ไม่ระบุในสเปก | รับ 200 · แถวขึ้น "แก้แล้ว 1 ครั้ง" ทั้งที่สถานะไม่เปลี่ยน | CH3-07-results-override-history.png | ข้อสังเกต S5 |
| 3.10 | staff2 API ส่ง `a7_f6_s6_w_*` 13 ภาพ (WARN) → U2 = OK 1 · WARN 14 · ALERT 1 | ok_rate = 1/16 = 6.25 → **6.3** (ปัดครึ่งขึ้น) · red | `6.3` · red | CH3-04-report-after-override-and-6.3.png | ผ่าน |
| 3.11 | ดู U1 หลังแก้ผล 3 ครั้ง | ใช้สถานะหลังแก้: OK 3 · WARN 1 · ALERT 1 → 60.0 | OK 3 · WARN 1 · ALERT 1 · INVALID 1 · 60.0 · none | CH3-04 | ผ่าน |
| 3.12 | `click report-export-csv` (ดาวน์โหลดได้ `report_2026-12-20.csv`) | หัว `date,unit,total,ok,warn,alert,invalid,error,ok_rate` · 1 แถว/เขต · ตัวเลขตรง `report-row` | หัวถูกลำดับ · `2026-12-20,U1,6,3,1,1,1,0,60.0` · `2026-12-20,U2,16,1,14,1,0,0,6.3` ตรงหน้าเว็บ · ขึ้นบรรทัดด้วย LF | CH3-05-report-2026-12-20.csv | ผ่าน |
| 3.13 | `fill report-date 2026-12-19` (วันที่ไม่มีข้อมูล) | 2 แถว total 0 · ok_rate `NA` · ไม่แดง | U1/U2 `NA` · none · total 0 · CSV ก็เป็น `NA` | CH3-06-report-empty-day-NA.png | ผ่าน |
| 3.14 | API CSV `date=bad-date` · `2026-02-30` · ว่าง | ปฏิเสธ | 400 "วันที่ไม่ถูกต้อง" ทั้ง 3 | commands-CH3.log | ผ่าน |
| 3.15 | ดูรายละเอียดการแก้ในหน้า `/results` | ตามบทสัมภาษณ์ "เก็บสถานะเดิม ชื่อคนแก้ และเวลาที่แก้ไว้ให้ดูย้อนหลัง" | แถวแสดงเพียง "ระบบคิด: OK · แก้แล้ว 1 ครั้ง" **ไม่แสดงชื่อผู้แก้ เวลา หรือเหตุผล** (ไม่มี tooltip/title) | CH3-07-results-override-history.png | **ข้อสงสัย S2** |
| 3.16 | staff1 ดู `/results` หลังแก้ผล | เห็นสถานะหลังแก้ · original เดิม | `a8_f6_s6_r1 ALERT orig=OK` · `a7_f6_s6_r1 OK orig=WARN` | commands-CH3.log | ผ่าน |
| 3.17 | ดูวันที่ในตารางผล | อ่านง่าย | แสดง `20/12/69 00:40:26` (พ.ศ. 2 หลัก) | CH3-07 | ข้อสังเกต S6 |

## CH-4 · telemetry การกระจายงาน และลองซ้ำ (40 นาที · staff1 · staff2 · admin1 · reviewer1)

| # | ขั้นตอน / คำสั่ง | ผลที่คาด | ผลที่พบ | หลักฐาน | ผล |
|---|---|---|---|---|---|
| 4.1 | `reset` · หยุด Dispatcher · staff1 ส่งปกติ 10 (UI) · ด่วน `ua1..5` (UI) · staff2 ด่วน `ub1..5` (UI) | ค้าง `QUEUED` · `data-seq` ว่าง · `data-attempts`=0 | 20 แถว QUEUED · seq ว่าง · att 0 · `data-original-status` ว่าง | CH4-01-paused-queued.png | ผ่าน |
| 4.2 | เปิด Dispatcher แล้วเรียงตาม `data-seq` | ไม่มีด่วนติดกันเกิน 4 ขณะมีปกติรอ · ด่วนทุกตัวถูกหยิบก่อนปกติรายการที่ 3 · ในกลุ่มเรียงตามเวลารับ | `UUUUNUUUUNUUNNNNNNNN` · ua1–ua4, n01, ua5, ub1–ub3, n02, ub4, ub5, n03… | CH4-02-seq-after-resume.png | ผ่าน |
| 4.3 | หยุด · ด่วน 5 (U1) + ด่วน 5 (U2) ไม่มีปกติรอ · เปิด | ด่วนติดกันได้ไม่จำกัด | seq 21–30 เป็นด่วนติดกัน 10 รายการ ตามลำดับรับ | commands-CH4.log | ผ่าน |
| 4.4 | ส่ง `a9_f7_s5_fail2.jpg` · `poison_1.jpg` · `a9_f7_s5_ok.jpg` ชุดเดียว | fail2 → OK att 3 · poison → ERROR att 3 · ok → OK att 1 | ตรงทั้ง 3 · ล็อก NGINX: poison 500×3 · fail2 500,500,200 · ไม่มีครั้งที่ 4 · ระยะห่างระหว่างครั้ง ~1.2 วินาที | CH4-03-retry-fail2-poison.png | ผ่าน |
| 4.5 | ส่ง `lb01..lb30` (UI) แล้ว `eval` นับสถานะสุดท้ายโดยไม่ reload | ครบ 30 ภายใน 60 วินาที · หน้า `/results` อัปเดตเอง | ครบ 30 OK ในรอบแรกของการวนตรวจ (ไม่ต้อง reload) | CH4-04-lb30-results-autoupdate.png | ผ่าน |
| 4.6 | admin1 `/telemetry` | 2 `upstream-row` `data-count` > 0 · up · ตรงล็อก | `172.20.0.3:8201 up 15` · `172.20.0.4:8101 up 15` · ล็อกจับคู่ `data-request-id` ได้ 15/15 HTTP 200 | CH4-05-telemetry-2-upstreams.png | ผ่าน |
| 4.7 | `docker compose -p coolercheck stop mock-ai-1` → รอ 10 วินาที → ส่ง `fo01..fo20` (UI) | 20 รายการไม่มี ERROR | 20 OK ใน 6.7 วินาที (รวมอัปโหลด) · `data-attempts`=1 ทุกแถว · `data-upstream`=8101 · ล็อกมี 2 คำขอ `8201, 8101` (NGINX failover ภายในคำขอเดียว) | CH4-06-failover-20-results.png | ผ่าน |
| 4.8 | `/telemetry` หลังหยุด mock-ai-1 | 8201 `down` | `8201 down count=0` · `8101 up count=20` | CH4-07-telemetry-after-stop-mock-ai-1.png | ผ่าน |
| 4.9 | `docker compose -p coolercheck start mock-ai-1` · ส่ง 10 ภาพ | 8201 กลับเป็น up | `8201 up 4` · `8101 up 26` | commands-CH4.log | ผ่าน |
| 4.10 | ค้างหน้า `/telemetry` แล้วส่งอีก 6 ภาพ (ไม่ reload) | ตัวเลขอัปเดตเอง | count 4→7 · 26→29 | commands-CH4.log | ผ่าน |
| 4.11 | `/api/test/reset` ไม่มี key · key ผิด · dispatcher body `{"paused":"yes"}` | 403 · 403 · 400 | 403 · 403 · 400 | commands-CH4.log | ผ่าน |
| 4.12 | ส่ง 30 × 10 = 300 ภาพ แล้ว reviewer1 `/results` | 300 แถวหน้าเดียว ไม่แบ่งหน้า ใหม่อยู่บน | 300 แถว OK · แถวแรก `p10_030` แถวสุดท้าย `p1_001` · ไม่มีตัวแบ่งหน้า | CH4-08-results-300-rows.png | ผ่าน |
| 4.13 | G5 กรณีเกิน 60 วินาที (timeout) | ลองซ้ำเมื่อเกิน 60 วินาที | **สำรวจไม่ได้ในโหมดจำลอง** (ไม่มีชื่อไฟล์ที่ทำให้ mock ช้า · `MOCK_DELAY_MS` เป็นค่ากลางทั้งระบบ) | — | ช่องว่างการทดสอบ S8 |

หลังสำรวจเสร็จ: เรียก `/api/test/reset` · `mock-ai-1` เปิดกลับแล้ว · `playwright-cli close-all` · ระบบยังเปิดอยู่ให้บล็อกถัดไปใช้

---

## สรุปข้อสงสัยที่อาจเป็นบั๊ก (ส่งต่อ D02 เขียน Test Case)

| รหัส | ความรุนแรง (ประเมิน) | เรื่อง | รายละเอียด | ข้อเสนอสำหรับ D02 |
|---|---|---|---|---|
| S1 | ปานกลาง | `build-stamp` แสดง commit `unknown` | README ข้อกำหนดเว็บ 4 ให้แสดง "รหัส commit แบบสั้น" · `.env.example` มี `GIT_COMMIT=` ว่าง และ build ไม่อ่านจาก git (`app/` ไม่ใช่ git repo) | TC ตรวจ `build-stamp` มี 4 ส่วน และส่วนที่ 3 ตรง `/^[0-9a-f]{7,}$/` (คาดว่าจะไม่ผ่านในสภาพนี้ → จัดเป็น "เว็บผิด/ตั้งค่า") |
| S2 | ต่ำ–ปานกลาง | ไม่แสดงผู้แก้ เวลา เหตุผล | บทสัมภาษณ์: "เก็บสถานะเดิม ชื่อคนแก้ และเวลาที่แก้ไว้ให้ดูย้อนหลัง" · หน้าเว็บแสดงแค่สถานะเดิมและจำนวนครั้ง (ข้อมูลอาจอยู่ในตาราง `overrides` แต่ดูจาก UI ไม่ได้) | TC ตรวจว่าหลังแก้ผลดูชื่อ `reviewer1` และเวลาได้ (UI หรือ DB) |
| S3 | ข้อมูลทดสอบ | JPEG ที่มีแค่ magic bytes ถูกรับแล้วกลายเป็น `ERROR` | เว็บตรวจเฉพาะ magic bytes ตามสเปก จึงรับไฟล์ที่เปิดไม่ได้ · mock ตอบ 400 → ลองซ้ำ 3 ครั้ง → `ERROR` (สอดคล้อง G5) | สคริปต์ e2e ต้องใช้ภาพจริงเสมอ (ใช้ `make-data.sh` หรือ sharp/ffmpeg) มิฉะนั้นจะได้ผล "สคริปต์ผิด" |
| S4 | ต่ำ | ไม่ตรวจนามสกุลไฟล์ | `.txt` ที่เนื้อเป็น JPEG ถูกรับ · `.jpg` ที่เนื้อเป็น PNG ถูกรับ | บันทึกเป็นพฤติกรรมที่ยอมรับ (สเปกระบุ magic bytes) หรือถามผู้ใช้ |
| S5 | ต่ำ | แก้ผลเป็นสถานะเดิมได้ | OK → OK ถูกนับเป็น "แก้แล้ว 1 ครั้ง" | ไม่บังคับ · อาจเพิ่ม TC เชิงสำรวจ |
| S6 | ต่ำ | รูปแบบวันที่ `20/12/69` | ปี พ.ศ. 2 หลัก อาจสับสนกับ ค.ศ. | ไม่ต้องมี TC |
| S7 | ต่ำ | ผู้ใช้ที่ล็อกอินอยู่ถูกพาไป `/login` แล้วเห็นฟอร์มล็อกอิน | เป็นไปตามข้อกำหนด ("พากลับ `/login` หรือ 403") แต่ UX สับสน | ใช้ TC G12 ตรวจ URL = `/login` หรือ 403 |
| S8 | ช่องว่าง | G5 กรณี timeout 60 วินาที | ทดสอบไม่ได้ในโหมดจำลอง | ระบุใน TEST-PLAN เป็นข้อจำกัด / ทดสอบระดับ unit (Vitest) แทน |

**ไม่พบบั๊กที่ขัดกับกติกา R1–R4 · G1–G12 โดยตรงใน `BUG_MODE=0`** · ค่าขอบทุกจุดที่สำรวจ (21 ไฟล์ R1–R4/G7 · G1 0/1/30/31 · G2 ±1 ไบต์ · G3 5/6 · G4 · G5 · G6 199/200/201 + Retry-After 4 ค่า · G8 9/10/11 · G9 60.0/6.3/NA · G10 · G11 · G12 16 กรณี) ให้ผลตามคาด

## ข้อเท็จจริงที่บล็อกถัดไปใช้ได้

- API ส่งชุด: `POST /api/submit` multipart ช่อง `files` (หลายไฟล์) + `urgent=on` · ตอบ 201 JSON (`batchId` · `items[].id`) เมื่อส่ง `accept: application/json` · ถูกปฏิเสธได้ 400 `{"error","rule":"G1|G2|G3"}` หรือ 429 + `Retry-After`
- API แก้ผล: `POST /api/items/<data-id>/override` JSON `{"status","reason"}` · `result-row` มี `data-id` · รายการที่ยังไม่เสร็จได้ 409
- `result-row` มี `data-cola` `data-fanta` `data-sprite` เพิ่มจากที่สเปกกำหนด
- CSV: `GET /api/report/csv?date=YYYY-MM-DD` · ชื่อไฟล์ดาวน์โหลด `report_<date>.csv`
- Dispatcher หยิบรายการเรียงตามลำดับไฟล์ที่อัปโหลดในชุด · ลองซ้ำห่างกัน ~1.2 วินาที · 30 ภาพเสร็จภายในไม่กี่วินาที
- `docker compose stop mock-ai-1` ต้องตามด้วย `docker compose -p coolercheck start mock-ai-1` ไม่เช่นนั้น `upstream-row` 8201 จะเป็น `down` และ V15 จะไม่ผ่าน

## รายการหลักฐาน (`test/evidence/exploration/`)

| ไฟล์ | Charter |
|---|---|
| CH1-01 … CH1-07 (`.png`) · `snap-CH1-*.yml` · `commands-CH1.log` · `commands-CH1-extra.log` | CH-1 |
| CH2-01 … CH2-08 (`.png`) · `commands-CH2.log` | CH-2 |
| CH3-01 … CH3-07 (`.png`, `CH3-05-report-2026-12-20.csv`) · `snap-CH3-*.yml` · `commands-CH3.log` | CH-3 |
| CH4-01 … CH4-08 (`.png`) · `commands-CH4.log` | CH-4 |
| `.playwright-cli/` (snapshot และ console log อัตโนมัติของ playwright-cli) | ทุกใบ |
