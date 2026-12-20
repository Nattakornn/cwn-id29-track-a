# Test Charters · CoolerCheck (ข้อ 10 · แทร็ก A · `hw-29a-9t631h`)

ระยะ D1 · ใช้กับเว็บโหมดจำลอง (`AI_MODE=mock` · `BUG_MODE=0` · `MOCK_DELAY_MS=200`) ที่ `http://127.0.0.1:3430`
เครื่องมือหลัก: `playwright-cli` 0.1.27 (`npm i -g @playwright/cli@latest`) · `curl` (เฉพาะ `/api/health` · `/api/test/*` และอ่าน header ที่เบราว์เซอร์ไม่แสดง) · ข้อมูลภาพสร้างตาม `docs/TEST-DATA.md` หัวข้อ 1–3
บันทึกผลการสำรวจของทุกใบอยู่ใน [EXPLORATION.md](EXPLORATION.md) · ภาพหน้าจออยู่ใน `test/evidence/exploration/`

รูปแบบ: **Explore** <พื้นที่> **with** <เครื่องมือ/ข้อมูล> **to discover** <ความเสี่ยง>

| ใบ | หัวข้อ | กติกาที่เกี่ยว | ระยะเวลา | บัญชีที่ใช้ |
|---|---|---|---|---|
| CH-1 | สิทธิ์และการมองเห็นตามบทบาท | G12 · FR-01 · FR-13 | 30 นาที | staff1 · staff2 · reviewer1 · admin1 · ผู้ไม่ล็อกอิน |
| CH-2 | การส่งงาน ค่าขอบ ขนาดไฟล์ และคิว | G1 · G2 · G3 · G6 · R1–R4 · G7 | 45 นาที | staff1 · staff2 · (admin1 สำหรับ telemetry) |
| CH-3 | ผลตรวจ แก้ผล และรายงาน CSV | G8 · G9 · G10 · G11 · FR-08–FR-11 | 40 นาที | staff1 · reviewer1 · staff2 · admin1 |
| CH-4 | telemetry การกระจายงาน และลองซ้ำ | G4 · G5 · FR-05 · FR-07 · FR-12 · NFR-04 | 40 นาที | staff1 · admin1 · reviewer1 |

---

## CH-1 · สิทธิ์และการมองเห็นตามบทบาท

**Explore** หน้า `/login` `/submit` `/results` `/report` `/telemetry` และ API ส่งงาน/แก้ผล
**with** `playwright-cli` ล็อกอินทีละบัญชีทั้ง 4 บัญชี + ผู้ไม่ล็อกอิน · รหัสผ่านผิด · ชุดภาพของ U1 และ U2 · เปิด URL ตรงโดยไม่ผ่านเมนู
**to discover** ข้อมูลรั่วข้ามเขต (staff2 เห็นรายการ U1) · บทบาทที่ไม่มีสิทธิ์เข้าหน้าได้ (staff → `/telemetry` · admin → `/submit` หรือแก้ผล · staff → `/report`) · ปุ่ม `override-open` โผล่ให้คนที่ไม่มีสิทธิ์ · ล็อกอินผิดแต่เข้าได้ หรือไม่แสดง `login-error`

- **ระยะเวลา:** 30 นาที
- **บัญชีที่ใช้:** staff1 (U1) · staff2 (U2) · reviewer1 · admin1 · ผู้ไม่ล็อกอิน
- **ข้อมูล:** `a9_f7_s5_u1.jpg` (ส่งโดย staff1) · `a9_f7_s5_u2.jpg` (ส่งโดย staff2) · รหัสผิด `wrong-pass`
- **ประเด็นที่ต้องดู:** เมนูของแต่ละบทบาท · `build-stamp` ทุกหน้า · ผลเมื่อเปิด URL ตรง (redirect `/login` หรือ 403) · จำนวน `result-row` และ `data-unit` ที่แต่ละบทบาทเห็น · ปุ่ม `override-open`

## CH-2 · การส่งงาน ค่าขอบ ขนาดไฟล์ และคิว

**Explore** หน้า `/submit` และ API ส่งชุด
**with** `playwright-cli upload` ไฟล์ภาพที่สร้างตาม TEST-DATA (21 ไฟล์ค่าขอบ R1–R4 · ชุด 30/31 ภาพ · ไฟล์ 5,242,880 / 5,242,881 ไบต์ · GIF · ไฟล์ปลอมนามสกุล .jpg · ชุดด่วน 5/6) และ `POST /api/test/dispatcher` เพื่อสร้างคิวค้าง
**to discover** สถานะผิดที่ค่าขอบ (off-by-one ที่ T = 10 · 20 · 45 · N = 0–3) · ลำดับสถานะ G7 ผิด · ชุดที่ควรถูกปฏิเสธแต่บันทึกบางรายการ · ขนาดไฟล์ตรวจด้วย > แทน ≥ · ตรวจนามสกุลแทนเนื้อไฟล์ · เพดานด่วน 5 · เพดานคิว 200 นับผิด (นับรวมด่วน/นับเฉพาะ QUEUED) · `Retry-After` ผิด

- **ระยะเวลา:** 45 นาที
- **บัญชีที่ใช้:** staff1 (หลัก) · staff2 (ส่งคิวของอีกเขตเพื่อดูว่า P นับทั้งระบบ) · admin1 (ดู `telemetry-pending`)
- **ข้อมูล:** `test/exploration-data/` (สร้างด้วยสคริปต์ในบันทึก CH-2)
- **ประเด็นที่ต้องดู:** ข้อความใน `submit-error` · จำนวนแถวก่อน/หลังการปฏิเสธ · `data-status` ของ 21 ไฟล์ค่าขอบ · `data-urgent` · รหัส HTTP และ header `Retry-After` ของคำขอที่ถูกปฏิเสธ (ดูด้วย `playwright-cli requests` / `response-headers`)

## CH-3 · ผลตรวจ แก้ผล และรายงาน CSV

**Explore** หน้า `/results` (กล่องแก้ผล `override-*`) และ `/report` (`report-date` · `report-row` · `report-export-csv`)
**with** `playwright-cli` ล็อกอิน reviewer1 แก้ผลด้วยเหตุผลยาว 9 · 10 · 11 ตัวอักษร (รวมภาษาไทยและช่องว่างหัวท้าย) · ชุดภาพที่ทำให้อัตราปกติเป็น 60.0 / 59.9 / NA · ดาวน์โหลด CSV แล้วเทียบกับ `report-row`
**to discover** เหตุผลสั้นกว่า 10 ตัวอักษรถูกรับ (นับ byte แทนตัวอักษร · ไม่ตัดช่องว่าง) · สถานะเดิมหายหลังแก้ · รายงานใช้สถานะก่อนแก้ · นับ `INVALID`/`ERROR` เข้าตัวหาร · ปัดเศษผิด · สีแดงที่ 60.0 พอดี · CSV คอลัมน์ผิดลำดับหรือตัวเลขไม่ตรงหน้าเว็บ · วันตามเวลา UTC แทน Asia/Bangkok

- **ระยะเวลา:** 40 นาที
- **บัญชีที่ใช้:** staff1 (ส่งภาพ U1) · reviewer1 (แก้ผล ดูรายงาน) · staff2/admin1 (ลองเปิด `/report` และแก้ผล)
- **ข้อมูล:** U1 = `a8_f6_s6` ×3 (OK) + `a7_f6_s6` ×2 (WARN) → 3/5 = 60.0 · `a0_f0_s0` (INVALID ไม่นับ) · เหตุผล `123456789` / `1234567890` / `12345678901` / `"  ตรวจซ้ำแล้ว  "`
- **ประเด็นที่ต้องดู:** `data-status` · `data-original-status` ก่อน/หลังแก้ · `data-ok-rate` `data-alert` ของ `report-row` · หัวและแถวของ CSV · ค่าเริ่มต้นของ `report-date`

## CH-4 · telemetry การกระจายงาน และลองซ้ำ

**Explore** หน้า `/telemetry` (`telemetry-pending` · `upstream-row`) แอตทริบิวต์ `data-seq` `data-attempts` `data-upstream` `data-request-id` ของ `result-row` และล็อก `app/logs/nginx_access.log`
**with** `playwright-cli` + `POST /api/test/dispatcher` (หยุด → ส่งปกติ 10 + ด่วน 5 + 5 → เปิด) · ไฟล์ `fail2` / `poison` · ชุด 30 ภาพ · `docker compose stop mock-ai-1` (หลังสำรวจส่วนอื่นเสร็จ แล้วเปิดกลับ)
**to discover** ด่วนติดกันเกิน 4 ขณะมีปกติรอ · ด่วนไม่ถูกหยิบก่อน · ลองซ้ำเกิน 3 ครั้งหรือไม่ลองซ้ำ · `poison` ทำให้รายการอื่นในชุดค้าง · งานไปลง upstream เดียว · `data-state`/`data-count` ไม่ตรงกับล็อก · ปิด upstream หนึ่งแล้วรายการกลายเป็น `ERROR` · `telemetry-pending` นับด่วนรวม

- **ระยะเวลา:** 40 นาที
- **บัญชีที่ใช้:** staff1 (ส่งงาน) · admin1 (`/telemetry`) · reviewer1 (ดูผลรวม)
- **ข้อมูล:** `a9_f7_s5_n01..n10.jpg` (ปกติ) · `a9_f7_s5_ua1..ua5` / `ub1..ub5` (ด่วน 2 ชุด) · `a9_f7_s5_fail2.jpg` · `poison_1.jpg` · `a9_f7_s5_ok.jpg` · `a9_f7_s5_lb01..lb30.jpg`
- **ประเด็นที่ต้องดู:** ลำดับ `data-seq` (U/N) · `data-attempts` · `data-upstream` 2 ค่า · `data-count` เทียบกับจำนวนบรรทัดในล็อก · `data-state` หลังหยุด `mock-ai-1`
