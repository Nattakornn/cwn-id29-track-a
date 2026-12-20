# Test Plan · CoolerCheck (ข้อ 10 · แทร็ก A · เลขผู้สอบ 29 · `hw-29a-9t631h`)

ระยะ D2 · เขียนโดย agent D02 (yolo1) · แก้ไขโดย D04 (yolo1) ตามผลตรวจ D03 ([PLAN-REVIEW.md](PLAN-REVIEW.md)) · 20 ธันวาคม 2026 · ดู 'ประวัติการแก้' ท้ายเอกสาร
อ้างอิง: `docs/REQUIREMENTS.md` (FR-01–FR-17 · BR-G1–G12 · BR-R1–R4) · `docs/TEST-DATA.md` · ไฟล์โจทย์หัวข้อ 9 · README-final "ข้อกำหนดของเว็บเพื่อการตรวจ" 1–5 และหมวด V · ผลสำรวจ [EXPLORATION.md](EXPLORATION.md) (Charter CH-1–CH-4 ใน [CHARTERS.md](CHARTERS.md))

**จำนวน Test Case: 65 ข้อ** = กลุ่ม 1 (ข้อขั้นต่ำของโจทย์ · กติกา R1–R4/G7/MOCK) **20 ข้อ** + กลุ่ม 2 (กติกากลาง สิทธิ์ ระบบ) **45 ข้อ**

---

## 1. ขอบเขตและสภาพแวดล้อม

| เรื่อง | ค่า |
|---|---|
| ระบบที่ทดสอบ | เว็บโหมดจำลอง `http://127.0.0.1:3430` · service `web` `db` `nginx` `mock-ai-0` `mock-ai-1` |
| เปิดระบบ | `cd /workspace/plans/coolercheck/app && (test -f .env \|\| cp .env.example .env) && WEB_PORT=3430 docker compose -p coolercheck up -d --build` แล้วรอ `GET /api/health` = `{"status":"ok"}` |
| ค่า `.env` | ตาม `.env.example` ไม่แก้: `AI_MODE=mock` · `BUG_MODE=0` · `MOCK_DELAY_MS=200` · `ENABLE_TEST_API=1` · `TEST_KEY=hw-test-key` · `STUDENT_TAG=hw-29a-9t631h` |
| บัญชี (รหัส `Hw-test-pass` ทุกบัญชี) | `staff1` ผู้ส่งงาน U1 · `staff2` ผู้ส่งงาน U2 · `reviewer1` ผู้ตรวจทาน ทุกเขต · `admin1` ผู้ดูแลระบบ |
| เครื่องมือ | Playwright Test (Chromium · `--browser=chromium` / project `chromium`) · `test/e2e/*.spec.*` · 1 worker (`workers: 1`, `fullyParallel: false`) เพราะทุกข้อใช้ฐานข้อมูลและ Dispatcher ร่วมกัน |
| ในขอบเขต | FR-01–FR-17 · BR-G1–G12 · BR-R1–R4 · NFR-04 (โหมดจำลอง) · NFR-05 · หมวด V1–V16 (+ V17 ผ่าน TC-BUGMODE-1 ในบล็อก D08) |
| นอกขอบเขต | NFR-01/02/03 (วัดบน GPU ระยะ C) · G2 ส่วน "ข้อความ" (แทร็ก A รับภาพเท่านั้น) · G5 กรณี **เกิน 60 วินาที** (mock ไม่มีชื่อไฟล์ที่ทำให้ช้า · ข้อสังเกต S8 ใน EXPLORATION) และ G9 กรณีส่ง 23:59:59 / 00:00:00 พอดี (ต้องควบคุมนาฬิกาเซิร์ฟเวอร์) → ให้ทดสอบระดับ unit ของโค้ดเว็บ และบันทึกเป็นความเสี่ยงคงเหลือ (หัวข้อ 8) |

## 2. ข้อตกลงร่วมของทุก Test Case (ให้ D05/D06 ทำเป็น helper)

### 2.1 Helper

| ชื่อ | ทำอะไร |
|---|---|
| `reset()` | `POST /api/test/reset` header `X-Test-Key: hw-test-key` → คาด 200 · ใช้ใน `beforeEach` ของ **ทุก** Test Case · **ห้ามใช้ `beforeAll` ส่งข้อมูลล่วงหน้าข้าม Test Case** (reset ก่อนทุกข้อจะล้างแถวทั้งหมด) · ข้อมูลของข้อใดต้องส่งหลัง reset ของข้อนั้นเสมอ [D03-01] |
| `pause(p)` | `POST /api/test/dispatcher` header เดียวกัน body `{"paused": true\|false}` → 200 |
| `login(page, user)` | `goto /login` → fill `[data-testid=login-username]` = user · `[data-testid=login-password]` = `Hw-test-pass` → click `[data-testid=login-submit]` → รอ URL ไม่ใช่ `/login` · ใช้ `browser.newContext()` แยกต่อบัญชี (cookie ไม่ปนกัน) |
| `submitUI(page, files, {urgent})` | `goto /submit` → `setInputFiles('[data-testid=submit-files]', files)` → ถ้าด่วน `check('[data-testid=submit-urgent]')` → `Promise.all([page.waitForResponse(r => r.url().endsWith('/api/submit') && r.request().method()==='POST'), click('[data-testid=submit-send]')])` → คืน response (ใช้ตรวจ status และ header `retry-after`) · **ใช้เฉพาะกรณีที่ UI ต้องส่ง POST จริง** (ชุดที่ UI รับ ≤ 30 ไฟล์ ถูกกติกา) |
| `submitUIExpectReject(page, files, {urgent})` | สำหรับกรณีที่คาดว่าถูกปฏิเสธ: ตั้ง `Promise.race([waitForResponse(POST /api/submit), expect('[data-testid=submit-error]').toBeVisible()])` ไม่รอ POST อย่างเดียว (กัน timeout เมื่อ UI ปฏิเสธก่อนส่ง) → คืน `{status: number\|null, errorText}` ให้แต่ละข้อ assert เอง · `submit-error` ต้องไม่ว่าง · ต่อจากนั้นตรวจจำนวน `result-row` ผ่าน API/หน้าผล [D03-02] |
| `submitAPI(page, files, {urgent, expect})` | ใช้สร้างข้อมูลจำนวนมาก (ไม่อัด GIF): `page.evaluate` เรียก `fetch('/api/submit', {method:'POST', body: FormData(ช่อง files หลายไฟล์ + urgent=on), headers:{accept:'application/json'}})` ด้วย cookie ของบัญชีนั้น · คืน `{status, retryAfter, json}` **ไม่ assert 201 ในตัว helper** · ถ้าส่ง `expect` (ค่าเริ่มต้น 201) helper จึงตรวจให้เฉพาะตอนสร้างข้อมูล · ไม่จำกัดจำนวนไฟล์ (ส่ง 0/31/ขนาดเกินได้เพื่อตรวจ 400/403/429 และ `retry-after` จริง) · ชุดสร้างข้อมูลปกติใช้ ≤ 30 ไฟล์ [D03-02] |
| `waitQueueBelow(page, p)` | อ่านจำนวนปกติค้างจาก `/api/test/*` หรือ `/telemetry` (`telemetry-pending`) แล้วรอจน P ≤ p ก่อนส่งชุดถัดไป (ใช้ใน TC-RES-1) [D03-03] |
| `setupDefaultsSeq()` | ฟังก์ชันสร้างชุดข้อมูลสดสำหรับ GIF ท้ายชุด (ส่งหลัง reset ของข้อนั้นเอง ไม่พึ่งข้อมูลข้ามข้อ) [D03-01] |
| `row(page, name)` | `page.locator('[data-testid=result-row][data-item="<name>"]')` · **`data-item` = ชื่อไฟล์รวมนามสกุล** เช่น `a3_f3_s3.jpg` · ถ้าชื่อซ้ำ (เช่น `poison_2.jpg` ส่งสองครั้ง) ใช้ `rowById(page, dataId)` และจด `data-id` ที่มีอยู่ก่อนส่งรอบใหม่ [D03-05] |
| `waitFinal(page, names, ms=60000)` | อยู่หน้า `/results` แล้ว `expect.poll` (ไม่ reload) จนทุก `row(name)` มี `data-status` ∈ {`OK`,`WARN`,`ALERT`,`INVALID`,`ERROR`} ภายใน 60 วินาที · **ผู้เรียกต้องเปิด `/results` ด้วยบัญชีที่เห็นแถวนั้นก่อนเรียก** (staff เห็นเฉพาะเขตตน · reviewer1 เห็นทุกเขต) · ถ้ามีชื่อไฟล์ซ้ำให้ใช้ `waitFinalIds(page, ids)` ที่อ้าง `data-id` แทนชื่อ [D03-05 · D03-10] |
| `reportRow(page, unit)` | `[data-testid=report-row][data-unit="U1"]` |
| `upstreamRows(page)` | `[data-testid=upstream-row]` อ่าน `data-upstream` `data-state` `data-count` |

### 2.2 ข้อมูลทดสอบ (fixtures)

- สร้างใหม่ทุกครั้งใน global-setup ไว้ที่ `test/e2e/fixtures/img/` (ไม่ commit ไฟล์ 5 MB) · ใช้ `test/exploration-data/make-data.sh <dir>` (ffmpeg) หรือ sharp/Pillow ก็ได้ ตามรูปแบบ TEST-DATA หัวข้อ 5
- **ทุกไฟล์ต้องเป็นภาพจริงที่เปิดได้** (JPEG/PNG 320×180 ขึ้นไป) **ยกเว้น** ไฟล์ที่ตั้งใจให้ถูกปฏิเสธใน TC-G2-3 คือ GIF จริงและไฟล์ข้อความปลอมนามสกุล .jpg ตาม TEST-DATA §5 [D03-12] · ห้ามใช้ไฟล์ที่มีแค่ magic bytes เพราะเว็บรับแต่ mock ตอบ 400 แล้วรายการกลายเป็น `ERROR` (ข้อสังเกต S3) → จะได้ผล "สคริปต์ผิด"
- ข้อมูลจำนวนมาก (G6 · G10 · RES-1) ใช้ buffer JPEG เดียวกันตั้งชื่อต่างกันได้ (`setInputFiles([{name, mimeType:'image/jpeg', buffer}])`)
- ไฟล์ขนาดพอดี: JPEG จริงแล้วเติมไบต์ `0x00` ท้ายไฟล์จนได้ขนาด และ assert ขนาดด้วย `fs.statSync().size` ก่อนใช้

### 2.3 กติกาการรันและหลักฐาน

- ลำดับในทุกข้อ: `reset()` → (`pause(true)` ถ้าต้องการคิวค้าง) → เตรียมข้อมูลของข้อนั้นเอง (ไม่อัด GIF · ห้ามอาศัยข้อมูลจาก `beforeAll` หรือข้ออื่น [D03-01]) → **ขั้นตอนที่อัด GIF** → assert · `afterEach`: `pause(false)` และ (TC-FO-1 · TC-TEL-2) `docker compose -p coolercheck start mock-ai-1`
- สถานะสุดท้าย = `OK` `WARN` `ALERT` `INVALID` `ERROR` · สถานะระหว่างทาง = `QUEUED` `PROCESSING`
- GIF 1 ไฟล์ต่อ Test Case: `evidence/gif/TC-<รหัส>.gif` (เช่น `evidence/gif/TC-R1-1.gif`) · 10 fps · กว้าง 960 px · ≤ 3 MB · ≤ 20 วินาที · อัดเฉพาะช่วงขั้นตอนหลัก + หน้าที่ใช้ assert (ช่วงสร้างข้อมูลผ่าน API ไม่ต้องอัด)
- ข้อที่ไม่ผ่านต้องจัดเป็น **เว็บผิด / แผนผิด / สคริปต์ผิด** ใน `TEST-REPORT.md`
- ชื่อ test ใน Playwright ขึ้นต้นด้วยรหัส เช่น `test('TC-R1-1 ...')` และ tag `@g1` (กลุ่ม 1) หรือ `@g2` (กลุ่ม 2) เพื่อรันแยกกลุ่มด้วย `--grep @g1`

---

## 3. กลุ่ม 1 · กติกาเฉพาะโจทย์ ค่าขอบ ลำดับสถานะ และ MOCK (ข้อขั้นต่ำ · 20 ข้อ · tag `@g1`)

ครบทั้ง 20 ข้อของไฟล์โจทย์หัวข้อ 9 ด้วยรหัสเดิม · ครอบคลุม V2 (R1) · V3 (R2) · V4 (R3) · V5 (R4) · V6 (G7) · V1 (รายการปกติได้ `OK`)

**เงื่อนไขก่อน (ทุกข้อในกลุ่ม 1):** ระบบเปิดและ `/api/health` = ok · `reset()` · Dispatcher ทำงาน (`paused:false`) · `mock-ai-0` และ `mock-ai-1` เปิด · ไฟล์ทดสอบเป็น JPEG จริง

**ขั้นตอนมาตรฐาน (ทุกข้อในกลุ่ม 1):**
1. `login(page, 'staff1')`
2. `submitUI(page, [<ไฟล์ของข้อนั้น>], {urgent:false})` → คาด response 201 และ `[data-testid=submit-error]` ว่างหรือไม่แสดง
3. `goto /results` → `waitFinal(page, [<ไฟล์>])` (ไม่ reload)
4. assert แอตทริบิวต์ของ `row(page, <ไฟล์>)` ตามคอลัมน์ "ผลที่คาดหวัง"

**ผลที่คาดหวังร่วม (ทุกข้อ):** มี `result-row` ของไฟล์นั้น **1 แถว** · `data-unit="U1"` · `data-urgent="false"` · `data-attempts="1"` · `data-seq` ไม่ว่าง · `data-upstream` ไม่ว่าง · `data-request-id` ไม่ว่าง · `data-original-status` = `data-status` (ยังไม่มีการแก้)

| รหัส | อ้าง FR/BR · V | เงื่อนไขก่อน | ขั้นตอน | ข้อมูลทดสอบ (ไฟล์ · T · N) | ผลที่คาดหวัง (`row(file)`) |
|---|---|---|---|---|---|
| TC-R1-1 | FR-06 · BR-R1 (T = 10 ต่ำกว่าเส้น) · V2 | ร่วม | มาตรฐาน · staff1 | `a3_f3_s3.jpg` · T 9 · N 3 | `data-status="ALERT"` |
| TC-R1-2 | FR-06 · BR-R1 (T = 10 เท่ากับเส้น) · V2 | ร่วม | มาตรฐาน · staff1 | `a4_f3_s3.jpg` · T 10 · N 3 | `data-status="WARN"` |
| TC-R1-3 | FR-06 · BR-R1 (T = 10 สูงกว่าเส้น) · V2 | ร่วม | มาตรฐาน · staff1 | `a5_f3_s3.jpg` · T 11 · N 3 | `data-status="WARN"` |
| TC-R1-4 | FR-06 · BR-R1 (T = 20 ต่ำกว่าเส้น) · V2 | ร่วม | มาตรฐาน · staff1 | `a7_f6_s6.jpg` · T 19 · N 6 | `data-status="WARN"` |
| TC-R1-5 | FR-06 · BR-R1 (T = 20 เท่ากับเส้น) · V2 · V1 | ร่วม | มาตรฐาน · staff1 | `a8_f6_s6.jpg` · T 20 · N 6 | `data-status="OK"` |
| TC-R1-6 | FR-06 · BR-R1 (T = 20 สูงกว่าเส้น) · V2 | ร่วม | มาตรฐาน · staff1 | `a9_f6_s6.jpg` · T 21 · N 6 | `data-status="OK"` |
| TC-R2-1 | FR-06 · BR-R2 (N = 0) · V3 | ร่วม | มาตรฐาน · staff1 | `a12_f12_s0.jpg` · T 24 · N 0 | `data-status="ALERT"` |
| TC-R3-1 | FR-06 · BR-R3 · BR-R2 (N = 1) · V3 · V4 | ร่วม | มาตรฐาน · staff1 | `a12_f12_s1.jpg` · T 25 · N 1 | `data-status="WARN"` |
| TC-R3-2 | FR-06 · BR-R3 (N = 2 ต่ำกว่าเส้น N = 3) · V3 · V4 | ร่วม | มาตรฐาน · staff1 | `a12_f12_s2.jpg` · T 26 · N 2 | `data-status="WARN"` |
| TC-R3-3 | FR-06 · BR-R3 (N = 3 เท่ากับเส้น) · V4 | ร่วม | มาตรฐาน · staff1 | `a12_f12_s3.jpg` · T 27 · N 3 | `data-status="OK"` |
| TC-R3-4 | FR-06 · BR-R3 (N = 4 สูงกว่าเส้น) · V4 | ร่วม | มาตรฐาน · staff1 | `a12_f12_s4.jpg` · T 28 · N 4 | `data-status="OK"` |
| TC-R4-1 | FR-06 · BR-R4 (T = 0) · BR-G7 · V5 | ร่วม | มาตรฐาน · staff1 | `a0_f0_s0.jpg` · T 0 · N 0 | `data-status="INVALID"` |
| TC-R4-2 | FR-06 · BR-R4 (T = 1) · BR-R1 · BR-R2 · V5 | ร่วม | มาตรฐาน · staff1 | `a1_f0_s0.jpg` · T 1 · N 0 | `data-status="ALERT"` |
| TC-R4-3 | FR-06 · BR-R4 (T = 2) · BR-R1 · BR-R2 · V5 | ร่วม | มาตรฐาน · staff1 | `a1_f1_s0.jpg` · T 2 · N 0 | `data-status="ALERT"` |
| TC-R4-4 | FR-06 · BR-R4 (T = 45 ต่ำกว่าเส้น) · V5 | ร่วม | มาตรฐาน · staff1 | `a20_f18_s6.jpg` · T 44 · N 6 | `data-status="OK"` |
| TC-R4-5 | FR-06 · BR-R4 (T = 45 เท่ากับเส้น) · V5 | ร่วม | มาตรฐาน · staff1 | `a20_f19_s6.jpg` · T 45 · N 6 | `data-status="OK"` |
| TC-R4-6 | FR-06 · BR-R4 (T = 45 สูงกว่าเส้น) · V5 | ร่วม | มาตรฐาน · staff1 | `a20_f20_s6.jpg` · T 46 · N 6 | `data-status="INVALID"` |
| TC-PRI-1 | FR-06 · BR-G7 (R2 + R4) · V6 | ร่วม | มาตรฐาน · staff1 | `a0_f0_s0_p.jpg` · T 0 · N 0 | `data-status="INVALID"` (ไม่ใช่ `ALERT`) |
| TC-PRI-2 | FR-06 · BR-G7 (R3 + R4) · V6 | ร่วม | มาตรฐาน · staff1 | `a30_f15_s1.jpg` · T 46 · N 1 | `data-status="INVALID"` (ไม่ใช่ `WARN`) |
| TC-MOCK-1 | FR-14 · FR-06 · BR-R1 | ร่วม | มาตรฐาน · staff1 | `cooler.jpg` (ชื่อไม่ตรงรูปแบบ → `a8_f8_s8` · T 24 · N 8) | `data-status="OK"` · **ต้อง** แสดงจำนวนของแต่ละยี่ห้อ `data-cola`/`data-fanta`/`data-sprite` = `8`/`8`/`8` (ถ้าไม่มีแอตทริบิวต์ → ข้อล้ม เพราะตรวจ FR-14 ไม่ได้) [D03-07] |

หมายเหตุสำหรับ D05 [D03-01]: **ห้ามรวมไฟล์ของหลายข้อเป็นชุดเดียวใน `beforeAll`** เพราะ `reset()` ใน `beforeEach` ล้างรายการทั้งหมด · แต่ละข้อ `reset()` แล้วส่งไฟล์ของข้อนั้นเอง (1 ไฟล์ ตามขั้นตอนมาตรฐาน) · GIF ต่อข้อถ่ายช่วง `row(file)` ของข้อนั้นทันทีหลัง `waitFinal` (ไม่ถ่ายท้ายชุด) · หากต้องการภาพรวม 20 ข้อให้สร้างชุดข้อมูลสดแล้วเก็บผล 20 ข้อจากรายงานรัน (Playwright report) ไม่ใช่จากหน้าเว็บท้ายชุด

---

## 4. กลุ่ม 2 · กติกากลาง สิทธิ์ และระบบ (45 ข้อ · tag `@g2`)

ทุกข้อมี **เงื่อนไขก่อนร่วม**: ระบบเปิด · `reset()` · Dispatcher ทำงาน · mock ทั้ง 2 ตัวเปิด (เว้นแต่ระบุ)

### 4.1 เข้าสู่ระบบและสิทธิ์ (FR-01 · BR-G12 · V1 · V14)

#### TC-AUTH-1 · ล็อกอินครบ 4 บัญชีและออกจากระบบ
- **อ้าง:** FR-01 · BR-G12 · V1
- **เงื่อนไขก่อน:** ร่วม · ไม่มี cookie
- **ขั้นตอน:** สำหรับแต่ละบัญชี `staff1` `staff2` `reviewer1` `admin1`: context ใหม่ → `login(page, user)` → จด URL หน้าแรก → (staff2) click ลิงก์ `a[href='/logout']` → `goto /results`
- **ข้อมูลทดสอบ:** รหัส `Hw-test-pass`
- **ผลที่คาดหวัง:** ทุกบัญชีออกจาก `/login` ได้ · `[data-testid=login-error]` ไม่แสดง · staff1/staff2 → `/submit` (มี `[data-testid=submit-files]`) · reviewer1 → `/results` · admin1 → `/telemetry` (มี `[data-testid=telemetry-pending]`) · หลัง logout `goto /results` แล้ว URL = `/login` และมี `[data-testid=login-username]`

#### TC-AUTH-2 · รหัสผ่านผิดเข้าไม่ได้
- **อ้าง:** FR-01 · V1
- **เงื่อนไขก่อน:** ร่วม · ไม่มี cookie
- **ขั้นตอน:** `goto /login` → `login-username` = `staff1` · `login-password` = `wrong-pass` → click `login-submit` → **ตรวจ `login-error` และ URL ทันที (ก่อนเปลี่ยนหน้า)** → ทำซ้ำกับ `nobody` / `Hw-test-pass` (ตรวจทันทีหลังส่งแต่ละคู่) → จากนั้นค่อย `goto /results` [D03-10]
- **ข้อมูลทดสอบ:** `staff1` / `wrong-pass` · และ `nobody` / `Hw-test-pass`
- **ผลที่คาดหวัง:** URL ยังเป็น `/login` · `[data-testid=login-error]` แสดงและมีข้อความ (ไม่ว่าง) · `[data-testid=login-password]` มี `type="password"` · (หลังตรวจ login-error ครบทั้งสองคู่) `goto /results` ถูกพากลับ `/login`

#### TC-PERM-1 · `staff2` ไม่เห็นรายการของ `U1` · reviewer เห็นทุกเขต
- **อ้าง:** BR-G12 · FR-08 · V14
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** staff1 `submitUI([a9_f7_s5_u1only.jpg])` · staff2 `submitUI([a12_f12_s0_u2only.jpg])` → reviewer1 `goto /results` **ก่อน** แล้ว `waitFinal` ทั้งสองไฟล์ (reviewer1 เห็นทุกเขต · ผู้ส่งคนเดียวมองไม่เห็นสองเขต) → ตรวจแยกบัญชี: staff2 `goto /results` · staff1 `goto /results` · reviewer1 นับรวม [D03-10]
- **ข้อมูลทดสอบ:** `a9_f7_s5_u1only.jpg` (U1) · `a12_f12_s0_u2only.jpg` (U2)
- **ผลที่คาดหวัง:** staff2: `[data-testid=result-row][data-unit="U1"]` นับได้ **0** และมี `data-unit="U2"` 1 แถว · staff1: `data-unit="U2"` = 0 · `data-unit="U1"` = 1 · reviewer1: เห็น 2 แถว (U1 และ U2)

#### TC-PERM-2 · `admin1` ส่งงานและแก้ผลไม่ได้
- **อ้าง:** BR-G12 · BR-G8 · FR-09 · V14
- **เงื่อนไขก่อน:** ร่วม · staff1 ส่ง `a9_f7_s5_perm.jpg` จนได้ `OK` (จด `data-id` ของแถวด้วยบัญชี reviewer1)
- **ขั้นตอน:** admin1 `goto /submit` → จด URL/สถานะ · admin1 `submitAPI([a9_f7_s5_adm.jpg])` · admin1 `page.evaluate(fetch('/api/items/<id>/override', {method:'POST', body:{"status":"ALERT","reason":"admin ลองแก้ผลนะ"}}))` · admin1 `goto /results`
- **ข้อมูลทดสอบ:** `a9_f7_s5_perm.jpg` · `a9_f7_s5_adm.jpg` · เหตุผล 15 ตัวอักษร
- **ผลที่คาดหวัง:** `/submit` → URL `/login` หรือ HTTP 403 · `POST /api/submit` → 403 และ reviewer1 ไม่เห็นแถว `a9_f7_s5_adm.jpg` · override → 403 · แถว `a9_f7_s5_perm.jpg` ยัง `data-status="OK"` `data-original-status="OK"` · `/results` ของ admin1 → `/login` หรือ 403 · ไม่มี `[data-testid=override-open]` ใดในหน้าของ admin1

#### TC-PERM-3 · ผู้ส่งงานเปิด `/telemetry` และ `/report` ไม่ได้ · ผู้ไม่ล็อกอินถูกพาไป `/login`
- **อ้าง:** BR-G12 · FR-01 · FR-12 · V14
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** staff1 `goto /telemetry` · `goto /report` · `fetch('/api/report/csv?date=<วันนี้>')` · reviewer1 `goto /telemetry` · context ไม่ล็อกอิน `goto /submit` `/results` `/report` `/telemetry`
- **ข้อมูลทดสอบ:** —
- **ผลที่คาดหวัง:** ทุกกรณีได้ URL `/login` หรือ HTTP 403 · ไม่มี `[data-testid=telemetry-pending]` และไม่มี `[data-testid=report-row]` ในหน้าที่ได้ · CSV ของ staff1 → 403

#### TC-PERM-4 · ปุ่มแก้ผลเห็นเฉพาะผู้ตรวจทาน · staff เรียก API แก้ผลไม่ได้
- **อ้าง:** BR-G8 · BR-G12 · FR-09 · V12
- **เงื่อนไขก่อน:** ร่วม · staff1 ส่ง `a7_f6_s6_perm.jpg` จนได้ `WARN`
- **ขั้นตอน:** staff1 `goto /results` นับ `[data-testid=override-open]` · staff1 `fetch POST /api/items/<id>/override {"status":"OK","reason":"1234567890"}` · reviewer1 `goto /results` นับ `override-open` ในแถวนั้น
- **ข้อมูลทดสอบ:** `a7_f6_s6_perm.jpg` · เหตุผล `1234567890`
- **ผลที่คาดหวัง:** staff1: `override-open` = 0 · API → 403 · แถวยัง `data-status="WARN"` · reviewer1: `row(a7_f6_s6_perm.jpg).locator('[data-testid=override-open]')` มองเห็น 1 ปุ่ม

### 4.2 ขนาดชุดและไฟล์ (FR-02 · FR-03 · BR-G1 · BR-G2 · V7)

กรณีคาดว่าถูกปฏิเสธ (TC-G1-2 · G2-2 · G2-3 · G3-2 · G6-2/3 · PERM-2) ให้ใช้ `submitUIExpectReject` (ฝั่ง UI รอข้อความ `submit-error`) และ `submitAPI` ที่คืนสถานะดิบ (ฝั่ง server assert 400/403/429 + `retry-after` เอง) ไม่ใช้ `submitUI` ที่รอ POST เสมอ [D03-02]

#### TC-G1-1 · ชุด 1 และ 30 ภาพถูกรับ
- **อ้าง:** BR-G1 · FR-02 · V7
- **เงื่อนไขก่อน:** ร่วม · `pause(true)` (เพื่อเห็นสถานะ `QUEUED`)
- **ขั้นตอน:** staff1 `submitUI([a9_f7_s5.jpg])` → `submitUI([a9_f7_s5_01.jpg … a9_f7_s5_30.jpg])` → `goto /results` นับแถว → `pause(false)` → `waitFinal` ทั้ง 31 ไฟล์
- **ข้อมูลทดสอบ:** `a9_f7_s5.jpg` · `a9_f7_s5_01.jpg` … `a9_f7_s5_30.jpg`
- **ผลที่คาดหวัง:** response 201 ทั้ง 2 ครั้ง · `submit-error` ว่าง · ก่อนเปิด Dispatcher มี `result-row` 31 แถว ทุกแถว `data-status="QUEUED"` · `data-unit="U1"` · `data-seq=""` · `data-attempts="0"` · หลังเปิดทุกแถว `data-status="OK"`

#### TC-G1-2 · ชุด 31 ภาพ และชุด 0 ภาพถูกปฏิเสธทั้งชุด
- **อ้าง:** BR-G1 · FR-03 · V7
- **เงื่อนไขก่อน:** ร่วม · staff1 ล็อกอิน · จดจำนวน `result-row` ก่อน (= 0)
- **ขั้นตอน:** `submitUIExpectReject([a9_f7_s5_x01.jpg … a9_f7_s5_x31.jpg])` → อ่าน `submit-error` · `goto /submit` แล้ว click `submit-send` โดยไม่เลือกไฟล์ · `submitAPI` 31 ไฟล์ และ 0 ไฟล์ (ส่งดิบ ไม่ assert 201 · ตรวจ status ฝั่ง server เอง) · `goto /results`
- **ข้อมูลทดสอบ:** `a9_f7_s5_x01.jpg` … `_x31.jpg`
- **ผลที่คาดหวัง:** `[data-testid=submit-error]` แสดงข้อความ (ไม่ว่าง) ทั้ง 2 กรณี UI · API → 400 (`rule` = `G1`) · `result-row` ยังเป็น **0** (ไม่มีภาพใดใน 31 ภาพถูกบันทึก)

#### TC-G2-1 · ไฟล์ 5,242,879 และ 5,242,880 ไบต์ และ PNG ถูกรับ
- **อ้าง:** BR-G2 · FR-02 · V7
- **เงื่อนไขก่อน:** ร่วม · assert ขนาดไฟล์ด้วย `fs.statSync`
- **ขั้นตอน:** staff1 `submitUI([a9_f7_s5_5mb.jpg, a9_f7_s5_5mbm1.jpg, a9_f7_s5.png])` → `waitFinal`
- **ข้อมูลทดสอบ:** `a9_f7_s5_5mb.jpg` = **5,242,880** ไบต์ · `a9_f7_s5_5mbm1.jpg` = 5,242,879 ไบต์ · `a9_f7_s5.png` (PNG จริง)
- **ผลที่คาดหวัง:** response 201 · `submit-error` ว่าง · 3 แถว · ทุกแถว `data-status="OK"`

#### TC-G2-2 · ไฟล์ 5,242,881 ไบต์ทำให้ปฏิเสธทั้งชุด
- **อ้าง:** BR-G2 · FR-03 · V7
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** staff1 `submitUIExpectReject([a9_f7_s5_s1.jpg, a9_f7_s5_s2.jpg, a9_f7_s5_5mbp1.jpg])` → อ่าน `submit-error` → `goto /results`
- **ข้อมูลทดสอบ:** `a9_f7_s5_5mbp1.jpg` = **5,242,881** ไบต์ + ภาพปกติ 2 ภาพ
- **ผลที่คาดหวัง:** response 400 · `submit-error` มีข้อความ (คาดว่าระบุชื่อ `a9_f7_s5_5mbp1.jpg`) · `result-row` = **0** (ภาพปกติ `_s1` `_s2` ก็ไม่ถูกบันทึก)

#### TC-G2-3 · GIF และไฟล์ข้อความนามสกุล .jpg ถูกปฏิเสธทั้งชุด
- **อ้าง:** BR-G2 · FR-03
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** staff1 `submitUIExpectReject([a9_f7_s5_g1.jpg, a9_f7_s5.gif])` → อ่าน `submit-error` · `submitUIExpectReject([a9_f7_s5_g2.jpg, a9_f7_s5_fake.jpg])` → อ่าน `submit-error` · `goto /results`
- **ข้อมูลทดสอบ:** `a9_f7_s5.gif` (GIF จริง) · `a9_f7_s5_fake.jpg` (เนื้อไฟล์เป็นข้อความ ไม่มี magic bytes `FF D8 FF`/`89 50 4E 47`) · JPEG ปกติ 2 ไฟล์
- **ผลที่คาดหวัง:** ทั้ง 2 ครั้ง response 400 · `submit-error` มีข้อความ · `result-row` = **0**

### 4.3 ชุดด่วน (FR-04 · BR-G3 · V8)

#### TC-G3-1 · ชุดด่วน 4 และ 5 ภาพถูกรับ · `data-urgent="true"` ทุกแถว
- **อ้าง:** BR-G3 · FR-04 · V8
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** staff1 `submitUI([a9_f7_s5_q1..q4.jpg], {urgent:true})` · `submitUI([a9_f7_s5_u1..u5.jpg], {urgent:true})` · `submitUI([a9_f7_s5_nrm.jpg])` (ไม่ติ๊ก) → `waitFinal`
- **ข้อมูลทดสอบ:** ด่วน 4 + ด่วน 5 + ปกติ 1
- **ผลที่คาดหวัง:** 201 ทั้ง 3 · 9 แถวด่วน `data-urgent="true"` · แถว `a9_f7_s5_nrm.jpg` `data-urgent="false"` · ทุกแถว `data-status="OK"`

#### TC-G3-2 · ชุดด่วน 6 ภาพถูกปฏิเสธทั้งชุด
- **อ้าง:** BR-G3 · FR-03 · FR-04 · V8
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** staff1 `submitUIExpectReject([a9_f7_s5_v1..v6.jpg], {urgent:true})` → อ่าน `submit-error` → `goto /results` · ซ้ำด้วย `submitAPI` (ตรวจฝั่ง server)
- **ข้อมูลทดสอบ:** `a9_f7_s5_v1.jpg` … `_v6.jpg`
- **ผลที่คาดหวัง:** response 400 (`rule` = `G3`) · `submit-error` มีข้อความ · `result-row` = **0**

### 4.4 ลำดับหยิบ 4 : 1 (FR-05 · BR-G4 · V9)

#### TC-G4-1 · ปกติ 10 + ด่วน 5 + ด่วน 5 → ไม่มีด่วนติดกันเกิน 4 ขณะมีปกติรอ
- **อ้าง:** BR-G4 · FR-05 · FR-04 · FR-15 · V9
- **เงื่อนไขก่อน:** ร่วม · `pause(true)`
- **ขั้นตอน:** staff1 `submitUI(ปกติ 10)` → `submitUI(ด่วน ua1–ua5, urgent)` → staff2 `submitUI(ด่วน ub1–ub5, urgent)` → reviewer1 `goto /results` ยืนยัน 20 แถว `data-seq=""` → `pause(false)` → `waitFinal` 20 ไฟล์ → อ่าน `data-seq` `data-urgent` `data-item` ทุกแถวแล้วเรียงตาม `Number(data-seq)`
- **ข้อมูลทดสอบ:** ปกติ `a9_f7_s5_n01.jpg` … `_n10.jpg` · ด่วน `a9_f7_s5_ua1.jpg` … `_ua5.jpg` · `a9_f7_s5_ub1.jpg` … `_ub5.jpg`
- **ผลที่คาดหวัง:** `data-seq` = 1…20 ไม่ซ้ำ ไม่ข้าม · ในลำดับตาม seq **ไม่มีด่วนติดกัน > 4** ก่อนปกติตัวสุดท้ายถูกหยิบ · `data-seq` ของด่วนทั้ง 10 < `data-seq` ของ `a9_f7_s5_n03.jpg` · ด่วนเรียงตามเวลารับ (ua1 < … < ua5 < ub1 < … < ub5) · ปกติเรียง n01 < n02 < … < n10 · รูปแบบที่คาด `UUUUNUUUUNUUNNNNNNNN`

#### TC-G4-2 · ไม่มีปกติรอ → ด่วนติดกันได้มากกว่า 4
- **อ้าง:** BR-G4 · FR-05
- **เงื่อนไขก่อน:** ร่วม · `pause(true)`
- **ขั้นตอน:** staff1 `submitUI(ด่วน 5, urgent)` → staff2 `submitUI(ด่วน 3, urgent)` → `pause(false)` → reviewer1 `waitFinal` → เรียงตาม `data-seq`
- **ข้อมูลทดสอบ:** `a9_f7_s5_ux1..ux5.jpg` · `a9_f7_s5_uy1..uy3.jpg`
- **ผลที่คาดหวัง:** `data-seq` 1–8 เป็นด่วนทั้งหมดติดกัน 8 รายการ · เรียงตามเวลารับ (ux1…ux5 แล้ว uy1…uy3) · ทุกแถว `OK`

### 4.5 ลองซ้ำ (FR-07 · FR-14 · BR-G5 · V10)

#### TC-G5-1 · `fail2` สำเร็จในครั้งที่ 3 · `poison` เป็น `ERROR` · รายการอื่นได้ผลครบ
- **อ้าง:** BR-G5 · FR-07 · FR-14 · V10
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** staff1 `submitUI([a9_f7_s5_fail2.jpg, poison_1.jpg, a9_f7_s5_ok.jpg])` → `goto /results` → `waitFinal` (timeout 60 วินาที)
- **ข้อมูลทดสอบ:** `a9_f7_s5_fail2.jpg` · `poison_1.jpg` · `a9_f7_s5_ok.jpg`
- **ผลที่คาดหวัง:** `fail2` → `data-status="OK"` `data-attempts="3"` · `poison_1.jpg` → `data-status="ERROR"` `data-attempts="3"` · `a9_f7_s5_ok.jpg` → `OK` `data-attempts="1"` · ไม่มีแถวใด `data-attempts` > 3 · (เสริม) `logs/nginx_access.log` มีคำขอของ poison 3 บรรทัด HTTP 500 ไม่มีบรรทัดที่ 4

#### TC-G5-2 · ผู้ส่งงานส่งรายการที่เป็น `ERROR` ใหม่ได้
- **อ้าง:** FR-07 · BR-G5
- **เงื่อนไขก่อน:** ร่วม · staff1 ส่ง `poison_2.jpg` จนได้ `ERROR` `data-attempts="3"`
- **ขั้นตอน:** reviewer1 (หรือ staff1) จด `data-id` ของ `poison_2.jpg` เดิมไว้ → staff1 `submitUI([poison_2.jpg, a9_f7_s5_rs.jpg])` อีกครั้ง → `expect.poll` จนพบ `row(poison_2.jpg)` **2 `data-id` ต่างกัน** → อ่านแถวใหม่ (id ที่ไม่อยู่ในรายการเดิม) แยกจากแถวเดิม → `waitFinalIds` ของแถวใหม่และ `a9_f7_s5_rs.jpg` (ไม่อ่านสถานะจาก `row(name)` เดี่ยว) [D03-05]
- **ข้อมูลทดสอบ:** `poison_2.jpg` (ไฟล์เดิม) · `a9_f7_s5_rs.jpg`
- **ผลที่คาดหวัง:** response 201 (ชุดใหม่ถูกรับ ไม่ถูกปฏิเสธเพราะเคย ERROR) · มี `row(poison_2.jpg)` **2 แถว** แถวเดิม `ERROR` `data-attempts="3"` (ไม่เปลี่ยน) · แถวใหม่ต้องจบ `data-status="ERROR"` และ **`data-attempts="3"` พอดี** (ไม่ใช่ ≤ 3 เพราะต้องครบตาม G5) · `a9_f7_s5_rs.jpg` → `OK`

### 4.6 เพดานคิว 429 (FR-03 · FR-15 · BR-G6 · V11)

ข้อมูลจำนวนมากสร้างด้วย `submitAPI` (ไม่อัด GIF) · ใช้ JPEG จริงตั้งชื่อ `a9_f7_s5_q<ชุด>_<ลำดับ>.jpg`

#### TC-G6-1 · P + n = 199 และ 200 ถูกรับ · P นับทั้งระบบ
- **อ้าง:** BR-G6 · FR-03 · FR-12 · FR-15 · V11
- **เงื่อนไขก่อน:** ร่วม · `pause(true)`
- **ขั้นตอน:** staff1 `submitAPI` 30 × 6 ชุด (180) · staff2 `submitAPI` 18 ภาพ (P = 198) → staff2 `submitUI([a9_f7_s5_p199.jpg])` (P + n = 199) → staff2 `submitUI([a9_f7_s5_p200.jpg])` (P + n = 200) → admin1 `goto /telemetry`
- **ข้อมูลทดสอบ:** 198 ภาพตั้งต้น · `a9_f7_s5_p199.jpg` · `a9_f7_s5_p200.jpg`
- **ผลที่คาดหวัง:** ทุก response 201 · `submit-error` ว่าง · `[data-testid=telemetry-pending]` แสดง **200**

#### TC-G6-2 · P + n = 201 → HTTP 429 + `Retry-After: 60` ไม่บันทึก
- **อ้าง:** BR-G6 · FR-03 · V11
- **เงื่อนไขก่อน:** ร่วม · `pause(true)` · สร้าง P = 200 ด้วย `submitAPI` (staff1 30 × 6 + staff2 20)
- **ขั้นตอน:** staff1 `submitUI([a9_f7_s5_p201.jpg])` (UI ส่ง POST จริง จึงตรวจ HTTP 429 และ `Retry-After` จริงได้) → อ่าน response · อ่าน `submit-error` · reviewer1 นับแถว `a9_f7_s5_p201.jpg` · admin1 อ่าน `telemetry-pending`
- **ข้อมูลทดสอบ:** `a9_f7_s5_p201.jpg`
- **ผลที่คาดหวัง:** response **429** · `response.headers()['retry-after'] === '60'` · `submit-error` มีข้อความ · `row(a9_f7_s5_p201.jpg)` = 0 แถว · `telemetry-pending` = 200

#### TC-G6-3 · คิวเต็มแล้วชุดด่วนยังรับ · `Retry-After` ตามสูตร (P + n = 209 → 120)
- **อ้าง:** BR-G6 · BR-G3 · FR-04 · V11
- **เงื่อนไขก่อน:** ร่วม · `pause(true)` · P = 200 (เหมือน TC-G6-2)
- **ขั้นตอน:** staff1 `submitUI([a9_f7_s5_uq1..uq5.jpg], {urgent:true})` → admin1 อ่าน `telemetry-pending` → staff1 `submitAPI` ปกติ 9 ภาพ อ่าน status/header
- **ข้อมูลทดสอบ:** ด่วน 5 · ปกติ 9 (`a9_f7_s5_r9_1..9.jpg`)
- **ผลที่คาดหวัง:** ชุดด่วน → 201 · 5 แถว `data-urgent="true"` `data-status="QUEUED"` · `telemetry-pending` ยัง **200** (ไม่นับด่วน) · ชุดปกติ 9 → 429 + `Retry-After: 120` (= max(60, ⌈9 ÷ 8⌉ × 60)) และไม่มีแถว `a9_f7_s5_r9_*`

### 4.7 ลำดับสถานะและ MOCK เพิ่มเติม (FR-06 · FR-14 · BR-G7)

#### TC-PRI-3 · R1 `ALERT` ชนะ R3 `WARN` (N = 3 ไม่เข้า R3 · N = 2 เข้า R3 แต่ยัง ALERT)
- **อ้าง:** BR-G7 · BR-R1 · FR-06 · V6
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** ขั้นตอนมาตรฐานของกลุ่ม 1 (staff1) ส่ง 2 ไฟล์ในชุดเดียว [D03-06]
- **ข้อมูลทดสอบ:** `a3_f3_s3_p.jpg` (T 9 · N 3 · R1 อย่างเดียว) · `a4_f3_s2.jpg` (T 9 · N 2 · R1 ให้ ALERT ส่วน R3 ให้ WARN → พิสูจน์ว่า ALERT ชนะ WARN)
- **ผลที่คาดหวัง:** `a3_f3_s3_p.jpg` → `data-status="ALERT"` `data-attempts="1"` · `a4_f3_s2.jpg` → `data-status="ALERT"` (ไม่ใช่ `WARN`)

#### TC-MOCK-2 · ชื่อไฟล์มีข้อความต่อท้ายยังอ่านจำนวนได้ และแสดงจำนวน 3 ยี่ห้อ
- **อ้าง:** FR-14 · FR-06 · FR-08
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** staff1 `submitUI([a9_f7_s5_a.jpg, a12_f12_s0_b.png])` → `waitFinal` → อ่านแถว
- **ข้อมูลทดสอบ:** `a9_f7_s5_a.jpg` (9/7/5) · `a12_f12_s0_b.png` (PNG · 12/12/0)
- **ขอบเขตที่ E2E ตรวจไม่ได้ [D03-07]:** การส่ง `Authorization: Bearer` ไปยัง AI จริง การนับที่ `conf` เท่ากับเกณฑ์ และโค้ดเดียวกันสองโหมด (mock/จริง) ตรวจแยกด้วยการตรวจโค้ดหรือ unit test ระดับล่าง (เท่ากับ/สูงกว่า/ต่ำกว่าเกณฑ์) · ใน E2E ตรวจเพียงว่า request มี header `Authorization` โดย **ไม่เก็บค่าลับ** (ดูจากล็อก mock ที่ไม่บันทึกค่า) · ข้อนี้ยืนยันผลผ่านสถานะและจำนวนจากช่องแต่ละยี่ห้อเท่านั้น
- **ผลที่คาดหวัง:** `a9_f7_s5_a.jpg` → `OK` · `data-cola="9"` `data-fanta="7"` `data-sprite="5"` (และข้อความในแถวมีเลข 9 · 7 · 5) · `a12_f12_s0_b.png` → `ALERT` · `data-cola="12"` `data-fanta="12"` `data-sprite="0"`

### 4.8 แก้ผล (FR-09 · BR-G8 · V12)

เงื่อนไขก่อนร่วมของหัวข้อนี้: `reset()` · staff1 ส่ง `a7_f6_s6_o1.jpg` `a7_f6_s6_o2.jpg` `a7_f6_s6_o3.jpg` `a7_f6_s6_o4.jpg` (WARN ทั้งหมด) จนเสร็จ · reviewer1 ล็อกอินที่ `/results`
ขั้นตอนเปิดกล่อง: `row(file).locator('[data-testid=override-open]').click()` → `selectOption('[data-testid=override-status]', <สถานะ>)` → `fill('[data-testid=override-reason]', <เหตุผล>)` → click `[data-testid=override-submit]`

#### TC-G8-1 · เหตุผล 9 ตัวอักษร (รวมกรณีช่องว่างหัวท้าย) ถูกปฏิเสธ
- **อ้าง:** BR-G8 · FR-09 · V12
- **เงื่อนไขก่อน:** หัวข้อ 4.8
- **ขั้นตอน:** แก้ `a7_f6_s6_o1.jpg` เป็น `OK` เหตุผล `123456789` → อ่าน `override-error` · แก้ซ้ำด้วยเหตุผล `"   123456789   "` · และ `ตรวจซ้ำแล` (9 code point)
- **ข้อมูลทดสอบ:** `123456789` (9) · `"   123456789   "` (9 หลังตัดช่องว่าง) · `ตรวจซ้ำแล` (9)
- **ผลที่คาดหวัง:** `[data-testid=override-error]` แสดงข้อความทุกครั้ง · แถวยัง `data-status="WARN"` `data-original-status="WARN"`

#### TC-G8-2 · เหตุผล 10 · 11 ตัวอักษร และภาษาไทย 12 code point ถูกรับ · สถานะเดิมยังอยู่
- **อ้าง:** BR-G8 · FR-09 · V12
- **เงื่อนไขก่อน:** หัวข้อ 4.8
- **ขั้นตอน:** แก้ `a7_f6_s6_o2.jpg` → `OK` เหตุผล `1234567890` · แก้ `a7_f6_s6_o3.jpg` → `ALERT` เหตุผล `12345678901` · แก้ `a7_f6_s6_o4.jpg` → `INVALID` เหตุผล `ภาพมืดนับขาด` → staff1 `goto /results` อ่านแถวเดียวกัน
- **ข้อมูลทดสอบ:** `1234567890` (10) · `12345678901` (11) · `ภาพมืดนับขาด` (12 code point มีสระ/วรรณยุกต์)
- **ผลที่คาดหวัง:** กล่องปิด · `override-error` ไม่แสดง · `o2` `data-status="OK"` · `o3` `ALERT` · `o4` `INVALID` · ทั้ง 3 แถว `data-original-status="WARN"` · staff1 เห็นสถานะหลังแก้เหมือนกัน

#### TC-G8-3 · ประวัติการแก้เก็บสถานะเดิม ผู้แก้ เวลา เหตุผล แบบเพิ่มอย่างเดียว
- **อ้าง:** BR-G8 · FR-09 · NFR-08
- **เงื่อนไขก่อน:** หัวข้อ 4.8
- **ขั้นตอน:** reviewer1 แก้ `a7_f6_s6_o1.jpg` WARN → OK (`แก้ครั้งที่หนึ่ง`) แล้ว OK → ALERT (`แก้ครั้งที่สอง`) → อ่านแถวใน `/results` → อ่าน DB: `docker compose -p coolercheck exec -T db psql -U coolercheck -d coolercheck -At -c "select o.old_status,o.new_status,u.username,o.reason,o.created_at from overrides o join users u on u.id=o.user_id join items i on i.id=o.item_id where i.filename='a7_f6_s6_o1.jpg' order by o.id"`
- **ข้อมูลทดสอบ:** เหตุผล `แก้ครั้งที่หนึ่ง` · `แก้ครั้งที่สอง`
- **ผลที่คาดหวัง:** แถว `data-status="ALERT"` `data-original-status="WARN"` · DB มี **2 แถว** `WARN→OK` และ `OK→ALERT` · `username = reviewer1` · `created_at` ไม่ว่างและอยู่ภายใน ±5 นาทีของเวลาทดสอบ · เหตุผลตรง · (ข้อสงสัย S2: UI ไม่แสดงผู้แก้/เวลา → บันทึกเป็นข้อสังเกตถ้า DB ถูก)

### 4.9 อัตราปกติรายวัน (FR-10 · BR-G9 · V13)

ทุกข้อ: reviewer1 `goto /report` (ไม่ต้องเลือกวัน) → อ่าน `reportRow(page,'U1')` · ข้อมูลส่งด้วย staff1 และรอ `waitFinal` ก่อนเปิดรายงาน

#### TC-G9-1 · 66.7 ไม่นับ `INVALID`
- **อ้าง:** BR-G9 · FR-10 · V13
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** staff1 ส่ง 4 ภาพ → `waitFinal` → reviewer1 `/report`
- **ข้อมูลทดสอบ:** `a9_f7_s5_k1.jpg` `a9_f7_s5_k2.jpg` (OK) · `a7_f6_s6_k3.jpg` (WARN) · `a0_f0_s0_k4.jpg` (INVALID)
- **ผลที่คาดหวัง:** U1: `data-ok-rate="66.7"` · `data-total="4"` · `data-n-ok="2"` `data-n-warn="1"` `data-n-alert="0"` `data-n-invalid="1"` `data-n-error="0"` · `data-alert="none"` · U2 มีแถวด้วย (`data-total="0"` `data-ok-rate="NA"`)

#### TC-G9-2 · ปัดครึ่งขึ้น 1 ÷ 16 = 6.25 → 6.3
- **อ้าง:** BR-G9 · BR-G10 · FR-10 · V13
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** staff1 `submitAPI` OK 1 + WARN 15 → `waitFinal` → reviewer1 `/report`
- **ข้อมูลทดสอบ:** `a9_f7_s5_h1.jpg` · `a7_f6_s6_h01.jpg` … `_h15.jpg`
- **ผลที่คาดหวัง:** U1 `data-ok-rate="6.3"` · `data-n-ok="1"` `data-n-warn="15"` `data-total="16"` · `data-alert="red"`

#### TC-G9-3 · มีเฉพาะ `INVALID`/`ERROR` หรือไม่มีข้อมูล → `NA`
- **อ้าง:** BR-G9 · BR-G11 · FR-10 · FR-11 · V13
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** staff1 ส่ง `a0_f0_s0_na.jpg` + `poison_na.jpg` → `waitFinal` → reviewer1 `/report` → `fill('[data-testid=report-date]', <วันนี้ไทย − 1 วัน>)` → อ่านอีกครั้ง → `fetch('/api/report/csv?date=<วันนี้ไทย>')`
- **ข้อมูลทดสอบ:** `a0_f0_s0_na.jpg` (INVALID) · `poison_na.jpg` (ERROR)
- **ผลที่คาดหวัง:** วันนี้ U1: `data-ok-rate="NA"` · `data-total="2"` · `data-n-invalid="1"` `data-n-error="1"` · `data-alert="none"` · เมื่อวาน: ทุก `report-row` `data-total="0"` `data-ok-rate="NA"` · CSV แถว U1 ช่อง `ok_rate` = `NA`

#### TC-G9-4 · อัตราเปลี่ยนตามการแก้ผล (66.7 → 100.0)
- **อ้าง:** BR-G9 · BR-G8 · FR-09 · FR-10 · V13
- **เงื่อนไขก่อน:** ข้อมูลเหมือน TC-G9-1 (ส่งใหม่หลัง reset)
- **ขั้นตอน:** reviewer1 `/report` อ่าน 66.7 → `/results` แก้ `a7_f6_s6_k3.jpg` WARN → OK เหตุผล `นับใหม่แล้วครบ20` → `/report`
- **ข้อมูลทดสอบ:** เหมือน TC-G9-1
- **ผลที่คาดหวัง:** ก่อนแก้ `data-ok-rate="66.7"` · หลังแก้ `data-ok-rate="100.0"` · `data-n-ok="3"` `data-n-warn="0"` · `data-total="4"`

#### TC-G9-5 · วันของรายงานคือวันตามเวลา Asia/Bangkok
- **อ้าง:** BR-G9 · FR-10
- **ข้อจำกัด [D03-08]:** ช่วงที่วัน UTC = วันไทย (07:00–23:59 น. ไทย) ข้อนี้ผ่านได้แม้เว็บใช้เขตเวลาผิด จึงยืนยันเขตเวลาได้จริงเฉพาะเมื่อรันช่วง 00:00–06:59 น. ไทย · รายงานต้องระบุเวลารันและบันทึกว่า 'ไม่ได้พิสูจน์เขตเวลา' ถ้ารันนอกช่วงนั้น · ขอบ 23:59:59/00:00:00 ไม่วัดใน E2E (ดู §8)
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** staff1 ส่ง `a9_f7_s5_d1.jpg` → `waitFinal` → reviewer1 `/report` → อ่านค่า `report-date` → เลือกวัน UTC ปัจจุบัน (ถ้าต่างจากวันไทย เช่น รันช่วง 00:00–06:59 น. เวลาไทย)
- **ข้อมูลทดสอบ:** `a9_f7_s5_d1.jpg` · วันที่คาด = `new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok'}).format(new Date())`
- **ผลที่คาดหวัง:** `[data-testid=report-date]` มีค่า = วันที่ไทยวันนี้ (`YYYY-MM-DD`) · U1 `data-total="1"` `data-ok-rate="100.0"` · ถ้าวัน UTC ≠ วันไทย: เลือกวัน UTC แล้ว U1 `data-total="0"`

### 4.10 สีแดง (FR-10 · BR-G10 · V13)

ข้อมูลสร้างด้วย staff1 `submitAPI` (ชุดละ ≤ 30 · Dispatcher ทำงาน) แล้วรอให้เสร็จทั้งหมด (`waitFinal` timeout 120 วินาที) ก่อนอัด GIF ที่หน้า `/report`

#### TC-G10-1 · 82 ÷ 137 = 59.85 → `59.9` แดง
- **อ้าง:** BR-G10 · BR-G9 · FR-10 · V13
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** ส่ง OK 82 + WARN 55 → reviewer1 `/report`
- **ข้อมูลทดสอบ:** `a9_f7_s5_ra001.jpg` … `_ra082.jpg` · `a7_f6_s6_ra001.jpg` … `_ra055.jpg`
- **ผลที่คาดหวัง:** U1 `data-ok-rate="59.9"` · `data-alert="red"` · `data-total="137"`

#### TC-G10-2 · 3 ÷ 5 = `60.0` ไม่แดง
- **อ้าง:** BR-G10 · FR-10 · V13
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** ส่ง OK 3 + WARN 2 → reviewer1 `/report`
- **ข้อมูลทดสอบ:** `a9_f7_s5_rb1..rb3.jpg` · `a7_f6_s6_rb1..rb2.jpg`
- **ผลที่คาดหวัง:** U1 `data-ok-rate="60.0"` · `data-alert="none"`

#### TC-G10-3 · 83 ÷ 138 = 60.14 → `60.1` ไม่แดง
- **อ้าง:** BR-G10 · FR-10 · V13
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** ส่ง OK 83 + WARN 55 → reviewer1 `/report`
- **ข้อมูลทดสอบ:** `a9_f7_s5_rc001.jpg` … `_rc083.jpg` · `a7_f6_s6_rc001.jpg` … `_rc055.jpg`
- **ผลที่คาดหวัง:** U1 `data-ok-rate="60.1"` · `data-alert="none"` · `data-total="138"`

### 4.11 รายงาน CSV (FR-11 · BR-G11 · V13)

#### TC-G11-1 · CSV คอลัมน์ถูกลำดับและตัวเลขตรงกับ `report-row`
- **อ้าง:** BR-G11 · FR-11 · V13
- **เงื่อนไขก่อน:** ข้อมูลเหมือน TC-G9-1 (staff1) + staff2 ส่ง `a12_f12_s1_c.jpg` (WARN) · `a3_f3_s3_c.jpg` (ALERT)
- **ขั้นตอน:** staff2 ส่งแล้ว reviewer1 เข้า `/results` **รอผลครบทั้ง 6 รายการ (U1 4 + U2 2) ถึงสถานะสุดท้าย** ก่อนเปิดรายงาน → reviewer1 `/report` → `Promise.all([page.waitForEvent('download'), click('[data-testid=report-export-csv]')])` → อ่านไฟล์ → เทียบกับแอตทริบิวต์ของ **ทุก** `report-row` ทุกเขต → จากนั้น `fill('[data-testid=report-date]', <เมื่อวานไทย>)` แล้วดาวน์โหลด CSV อีกครั้ง [D03-11]
- **ข้อมูลทดสอบ:** ตามเงื่อนไขก่อน
- **ผลที่คาดหวัง:** บรรทัดแรก = `date,unit,total,ok,warn,alert,invalid,error,ok_rate` พอดี · 1 แถวต่อเขต (จำนวนแถวข้อมูล = จำนวน `report-row`) · `date` = ค่า `report-date` · แถว U1 = `<date>,U1,4,2,1,0,1,0,66.7` · แถว U2 = `<date>,U2,2,0,1,1,0,0,0.0` · ทุกค่าตรงกับ `data-total` `data-n-*` `data-ok-rate` ของแถวเดียวกัน · CSV เมื่อวาน: `date` = เมื่อวาน · ทุกเขต total 0 · `ok_rate` = `NA` และตรงกับ `report-row` ของวันนั้น (ไม่ใช่ส่งออกวันนี้เสมอ)

### 4.12 หน้าผลตรวจ (FR-08 · FR-05 · NFR-05)

#### TC-RES-1 · 300 แถวในหน้าเดียว ไม่แบ่งหน้า ใหม่อยู่บน
- **อ้าง:** FR-08
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** staff1 วนส่ง 10 ชุด × 30 (`a9_f7_s5_pg01_001.jpg` … `_pg10_030.jpg` ตามลำดับ) · **ก่อนส่งแต่ละชุด** เรียก `waitQueueBelow(page, 170)` (รอให้ P ≤ 170 เพื่อไม่ชน 429 ตาม BR-G6) แล้วส่งชุดละ 30 และ **assert 201 ทุกชุด** · **ไม่ reset ระหว่างชุด** → รอครบ 300 แถวเสร็จ → reviewer1 `goto /results` [D03-03]
- **ข้อมูลทดสอบ:** 300 ภาพ
- **ผลที่คาดหวัง:** `[data-testid=result-row]` = **300** ในหน้าเดียว (ไม่มีปุ่ม/ลิงก์หน้าถัดไป) · แถวแรก `data-item="a9_f7_s5_pg10_030.jpg"` หรืออย่างน้อยอยู่ในชุด `pg10` (ชุดล่าสุด) · แถวสุดท้ายอยู่ในชุด `pg01` · ลำดับชุดจากบนลงล่างคือ `pg10` → `pg01` (ตรวจลำดับชุดทุกชุด ไม่ใช่เฉพาะแถวแรก/สุดท้าย)

#### TC-RES-2 · หน้า `/results` อัปเดตเอง และแถวมี `data-*` ครบ
- **อ้าง:** FR-08 · FR-05 · FR-02
- **เงื่อนไขก่อน:** ร่วม · `pause(true)`
- **ขั้นตอน:** staff1 `submitUI([a9_f7_s5_live1.jpg, a9_f7_s5_live2.jpg])` → `goto /results` เห็น `QUEUED` → `pause(false)` (จาก API ไม่ reload หน้า) → `expect.poll` ภายใน 30 วินาที **โดยไม่ reload**
- **ข้อมูลทดสอบ:** `a9_f7_s5_live1.jpg` · `a9_f7_s5_live2.jpg`
- **ผลที่คาดหวัง:** ก่อนเปิด `data-status="QUEUED"` · หลังเปิดเปลี่ยนเป็น `OK` เองโดยไม่ reload · ทุกแถวมีแอตทริบิวต์ `data-item` `data-unit` `data-urgent` `data-status` `data-original-status` `data-seq` `data-attempts` `data-upstream` `data-request-id` · `data-upstream` ตรงรูปแบบ `host:port` และเป็นค่าเดียวกับ `data-upstream` ของ `upstream-row` แถวใดแถวหนึ่งใน `/telemetry` · `data-request-id` ปรากฏในคอลัมน์แรกของ `logs/nginx_access.log` (รูปแบบ `request_id|เวลา|upstream|…|hw-29a-9t631h`)

#### TC-PERF-1 · ชุด 30 ภาพได้สถานะสุดท้ายครบภายใน 60 วินาที
- **อ้าง:** NFR-05 · FR-08 · FR-05
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** staff1 `submitUI(30 ภาพ)` จับเวลาตั้งแต่ response 201 → `goto /results` → `waitFinal(page, 30 ไฟล์, 60000)`
- **ข้อมูลทดสอบ:** `a9_f7_s5_t01.jpg` … `_t30.jpg`
- **ผลที่คาดหวัง:** 30 แถวสถานะ `OK` ภายใน ≤ 60 วินาที · ไม่มี `ERROR`

### 4.13 Telemetry · กระจายงาน · Failover (FR-12 · NFR-04 · V15 · V16)

#### TC-TEL-1 · `telemetry-pending` = จำนวนปกติที่ค้าง (ไม่นับด่วน)
- **อ้าง:** FR-12 · BR-G6
- **เงื่อนไขก่อน:** ร่วม · `pause(true)`
- **ขั้นตอน:** staff1 `submitUI(ปกติ 7)` · staff2 `submitUI(ด่วน 3, urgent)` → admin1 `goto /telemetry` → `pause(false)` → รอโดยไม่ reload
- **ข้อมูลทดสอบ:** `a9_f7_s5_tp1..tp7.jpg` · `a9_f7_s5_tu1..tu3.jpg`
- **ผลที่คาดหวัง:** `[data-testid=telemetry-pending]` = **7** · หลังเปิด Dispatcher ลดเป็น **0** ภายใน 30 วินาที · มี `upstream-row` 2 แถว

#### TC-LB-1 · 30 รายการกระจายไป 2 upstream
- **อ้าง:** FR-12 · FR-05 · NFR-04 · V15
- **เงื่อนไขก่อน:** ร่วม · mock ทั้ง 2 ตัว up · จดจำนวนบรรทัดของ `app/logs/nginx_access.log` ก่อนเริ่ม
- **ขั้นตอน:** staff1 `submitUI([a9_f7_s5_lb01.jpg … _lb30.jpg])` → `waitFinal` → admin1 `goto /telemetry` → อ่านบรรทัดใหม่ของ `nginx_access.log`
- **ข้อมูลทดสอบ:** `a9_f7_s5_lb01.jpg` … `_lb30.jpg`
- **ผลที่คาดหวัง:** `upstream-row` = **2** แถว · ทั้งคู่ `data-count` > 0 และ `data-state="up"` · ผลรวม `data-count` = 30 · บรรทัดใหม่ในล็อกมีที่อยู่ upstream ไม่ซ้ำ **2** ค่า (ช่องที่ 3 ของรูปแบบ `|`) · ทุกบรรทัดลงท้าย `hw-29a-9t631h`

#### TC-FO-1 · หยุด `mock-ai-1` แล้ว 20 รายการไม่มี `ERROR`
- **อ้าง:** NFR-04 · FR-05 · FR-07 · V16
- **เงื่อนไขก่อน:** ร่วม · `docker compose -p coolercheck stop mock-ai-1` → รอ 10 วินาที · `afterEach` ต้อง `docker compose -p coolercheck start mock-ai-1`
- **ขั้นตอน:** staff1 `submitUI([a9_f7_s5_fo01.jpg … _fo20.jpg])` → `waitFinal(page, 20 ไฟล์, 60000)`
- **ข้อมูลทดสอบ:** `a9_f7_s5_fo01.jpg` … `_fo20.jpg`
- **ผลที่คาดหวัง:** 20 แถวสถานะสุดท้าย **ไม่มี `ERROR`** (คาด `OK` ทั้งหมด) · `data-upstream` ทุกแถวเป็นของ `mock-ai-0` (พอร์ต 8101)

#### TC-TEL-2 · `upstream-row` เป็น `down` เมื่อ upstream หยุด และกลับ `up` เมื่อเปิด
- **อ้าง:** FR-12 · NFR-04
- **เงื่อนไขก่อน:** ร่วม · `afterEach` เปิด `mock-ai-1` คืน
- **ขั้นตอน:** stop `mock-ai-1` → รอ 10 วินาที → staff1 ส่ง 10 ภาพ → admin1 `/telemetry` → start `mock-ai-1` → รอ `/api/health` และ 5 วินาที → staff1 ส่ง 10 ภาพ → admin1 ดูหน้าเดิม (ไม่ reload)
- **ข้อมูลทดสอบ:** `a9_f7_s5_sd01..10.jpg` · `a9_f7_s5_su01..10.jpg`
- **ผลที่คาดหวัง:** หลังหยุด: แถว `data-upstream` ที่ลงท้าย `:8201` → `data-state="down"` · แถว `:8101` → `up` และ `data-count` ≥ 10 · หลังเปิดคืน: แถว `:8201` → `data-state="up"` และ `data-count` > 0 ภายใน 30 วินาที

### 4.14 build-stamp · health · API ทดสอบ · BUG_MODE (FR-13 · FR-15 · FR-16 · FR-17)

#### TC-BUILD-1 · `build-stamp` ทุกหน้ามี 4 ส่วน
- **อ้าง:** FR-13
- **เงื่อนไขก่อน:** ร่วม
- **ขั้นตอน:** อ่าน `[data-testid=build-stamp]` ที่ `/login` (ไม่ล็อกอิน) · `/submit` (staff1) · `/results` `/report` (reviewer1) · `/telemetry` (admin1)
- **ข้อมูลทดสอบ:** —
- **ผลที่คาดหวัง:** ทุกหน้ามี `build-stamp` 1 ชิ้น · มี `hw-29a-9t631h` · มี `mock` · มี commit แบบสั้นตรง `/\b[0-9a-f]{7,12}\b/` · มีเวลา UTC `/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?Z/` ห่างจากนาฬิกาเครื่องทดสอบ ≤ 120 วินาที · (ข้อสงสัย S1: ตอนสำรวจ commit แสดง `unknown` เพราะ `GIT_COMMIT=` ว่าง → ถ้าไม่ผ่านจัดเป็น **เว็บผิด/ตั้งค่า** ความรุนแรงปานกลาง)

#### TC-HEALTH-1 · `/api/health` ตอบ 200 `{"status":"ok"}`
- **อ้าง:** FR-16 · NFR-06 · V1
- **เงื่อนไขก่อน:** ระบบเปิดตามคำสั่งในหัวข้อ 1 (ไม่แก้ไฟล์)
- **ขั้นตอน:** `request.get('/api/health')` · เปิดหน้าเดียวกันในเบราว์เซอร์เพื่ออัด GIF
- **ข้อมูลทดสอบ:** —
- **ผลที่คาดหวัง:** HTTP 200 · body JSON `{"status":"ok"}` · ไม่ต้องล็อกอิน

#### TC-API-1 · API ทดสอบต้องมี key · reset ล้างข้อมูลและตั้ง `data-seq` ใหม่
- **อ้าง:** FR-15 · BR-G4
- **เงื่อนไขก่อน:** ร่วม · staff1 ส่ง `a9_f7_s5_k_a.jpg` จนเสร็จ (`data-seq="1"`)
- **ขั้นตอน:** (1) `POST /api/test/reset` ไม่มี header → ตรวจแถวใน `/results` ทันที (2) header `X-Test-Key: wrong` → ตรวจแถวทันที (3) `POST /api/test/dispatcher` ไม่มี key และ key ผิด (`{"paused":true}`) → ตรวจว่าคิวยังเดิน (ส่ง `a9_f7_s5_k_c.jpg` แล้วจบได้ ไม่ค้าง `QUEUED`) (4) `POST /api/test/dispatcher` key ถูก body `{"paused":"yes"}` → คาด 400 (5) `POST /api/test/reset` key ถูก → reviewer1 `/results` → staff1 ส่ง `a9_f7_s5_k_b.jpg` → `waitFinal` · [D03-09] การปิด `ENABLE_TEST_API` (คาด 404/403) ทำเป็นรอบแยกนอกชุดนี้ด้วย `.env` อีกชุด (ข้อจำกัด: ห้ามแก้ `.env.example`/`app/` · ไม่อยู่ใน 65 ข้อ บันทึกเป็นความเสี่ยงคงเหลือ §8)
- **ข้อมูลทดสอบ:** key ว่าง · `wrong` · `hw-test-key`
- **ผลที่คาดหวัง:** ไม่มี key / key ผิด → 403 (แถว `a9_f7_s5_k_a.jpg` ยังอยู่ **ทันทีหลังทุกคำขอที่ถูกปฏิเสธ** · dispatcher ไม่ถูกหยุด) · body ผิดรูป → 400 · reset ถูก → 200 · `result-row` = 0 · แถวใหม่ `a9_f7_s5_k_b.jpg` ได้ `data-seq="1"` (นับใหม่จาก 0)

#### TC-BUGMODE-1 · ค่าเริ่มต้น `BUG_MODE=0` และโหมด `BUG_MODE=1` ถูกชุดทดสอบจับได้
- **อ้าง:** FR-17 · V17
- **เงื่อนไขก่อน:** ระบบเปิดด้วย `.env` จาก `.env.example` · ข้อนี้ไม่พึ่งข้อมูลจาก Test Case อื่น (ส่งข้อมูลสดของตัวเองหลัง reset สำหรับ GIF)
- **ขั้นตอน:** (ก) อ่าน `app/.env.example` และ `docker compose -p coolercheck exec -T web printenv BUG_MODE` · ตรวจผลกลุ่ม 1 ของรอบนี้ · (ข) บล็อก D08 เปิดเว็บใหม่ด้วย `BUG_MODE=1` แล้ว **ตัวรันภายนอก** (สคริปต์ shell ไม่ใช่ Test Case ใน Playwright) รันชุดทดสอบเป็นรอบ ๆ และอ่านผลหลังจบแต่ละรอบ: ก่อนรอบตรวจ `printenv BUG_MODE` ของ container ตรงกับรอบนั้น (0 หรือ 1) · เก็บรายงานแยกไฟล์ต่อรอบ (เช่น `test/results/bug0.json` · `bug1.json`) · เฉพาะ TC ที่บังคับ BUG_MODE เองและกลุ่ม 1 ที่ผ่านใน 0 เข้าเทียบ [D03-04] (ยังไม่เปิด `BUGS-SECRET.md`)
- **ข้อมูลทดสอบ:** ชุดทดสอบทั้งแผนนี้
- **ผลที่คาดหวัง:** (ก) `BUG_MODE=0` ทั้งใน `.env.example` และ container · กลุ่ม 1 ผ่าน 20/20 · (ข) นับ **กติกาที่ต่างกัน** ที่ยืนยันด้วยค่าขอบที่ **ผ่านในโหมด 0 แล้วผิดในโหมด 1** ให้ ≥ 3 กติกาในกลุ่ม R1–R4 · G3–G6 · นับทีละกติกาไม่ซ้ำ (TC ที่ผูกหลายกติกา เช่น TC-R4-2 ผูก R4/R1/R2 ให้นับตามกติกาที่ค่าขอบนั้นยืนยันจริง ไม่นับป้ายซ้ำ) · ตัดผลล้มเหลวจากสคริปต์ผิด/ระบบล่ม/ล้มต่อเนื่องออก · รายงาน 'ผลชุดทีม' แยกจาก 'ผลชุดผู้สอน' (บันทึกใน `test/BUG-HUNT.md`) · GIF ของข้อนี้ = หน้า `/results` ที่โชว์ผลกลุ่ม 1 ใน `BUG_MODE=0` โดยส่งชุดข้อมูลสดหลัง reset ของข้อนี้เอง (ไม่อาศัยแถวค้างจากท้ายชุด) [D03-01]

---

## 5. ตาราง Traceability

### 5.1 Functional Requirement → Test Case (17/17 FR มี Test Case)

| FR | เรื่อง | Test Case |
|---|---|---|
| FR-01 | ล็อกอิน · `login-error` · ออกจากระบบ | TC-AUTH-1 · TC-AUTH-2 · TC-PERM-3 |
| FR-02 | ส่งภาพเป็นชุด 1 แถวต่อ 1 ภาพ `QUEUED` ผูกเขต | TC-G1-1 · TC-G2-1 · TC-MOCK-2 · TC-RES-2 |
| FR-03 | ตรวจชุด/ไฟล์/ด่วน/คิว ก่อนบันทึก ปฏิเสธทั้งชุด | TC-G1-2 · TC-G2-2 · TC-G2-3 · TC-G3-2 · TC-G6-1 · TC-G6-2 |
| FR-04 | `submit-urgent` ทั้งชุด | TC-G3-1 · TC-G3-2 · TC-G4-1 · TC-G6-3 |
| FR-05 | Dispatcher ลำดับ G4 · `X-Upstream` · `X-Request-Id` | TC-G4-1 · TC-G4-2 · TC-RES-2 · TC-LB-1 · TC-FO-1 · TC-PERF-1 |
| FR-06 | นับ `answer` แล้วคิด R1–R4 · G7 ที่ฝั่งเว็บ | TC-R1-1…6 · TC-R2-1 · TC-R3-1…4 · TC-R4-1…6 · TC-PRI-1 · TC-PRI-2 · TC-PRI-3 · TC-MOCK-1 · TC-MOCK-2 |
| FR-07 | ลองซ้ำ G5 · `ERROR` · ส่งใหม่ได้ | TC-G5-1 · TC-G5-2 · TC-FO-1 |
| FR-08 | `/results` ≥ 300 แถว ใหม่บน `data-*` อัปเดตเอง | TC-RES-1 · TC-RES-2 · TC-PERF-1 · TC-PERM-1 · TC-MOCK-2 |
| FR-09 | แก้ผล `override-*` เก็บประวัติ | TC-G8-1 · TC-G8-2 · TC-G8-3 · TC-G9-4 · TC-PERM-2 · TC-PERM-4 |
| FR-10 | `/report` `report-date` วันนี้ไทย แถวต่อเขต | TC-G9-1…5 · TC-G10-1…3 |
| FR-11 | `report-export-csv` | TC-G11-1 · TC-G9-3 |
| FR-12 | `/telemetry` `telemetry-pending` `upstream-row` | TC-TEL-1 · TC-TEL-2 · TC-LB-1 · TC-G6-1 · TC-PERM-3 |
| FR-13 | `build-stamp` | TC-BUILD-1 |
| FR-14 | mock ตามชื่อไฟล์ · `poison` · `fail2` | TC-MOCK-1 · TC-MOCK-2 · TC-G5-1 · TC-G5-2 |
| FR-15 | `/api/test/reset` · `/api/test/dispatcher` + `X-Test-Key` | TC-API-1 · TC-G4-1 · TC-G6-1 |
| FR-16 | `/api/health` | TC-HEALTH-1 |
| FR-17 | `BUG_MODE` | TC-BUGMODE-1 |

### 5.2 Business Rule → Test Case (16/16 BR มี Test Case)

| BR | ค่าขอบ | Test Case |
|---|---|---|
| BR-G1 | 0 · 1 · 30 · 31 | TC-G1-1 · TC-G1-2 |
| BR-G2 | 5,242,879 · 5,242,880 · 5,242,881 ไบต์ · GIF · ไฟล์ปลอม · PNG | TC-G2-1 · TC-G2-2 · TC-G2-3 |
| BR-G3 | ด่วน 4 · 5 · 6 | TC-G3-1 · TC-G3-2 · TC-G6-3 |
| BR-G4 | ด่วนติดกัน 3/4 ขณะมีปกติรอ · ไม่มีปกติรอ | TC-G4-1 · TC-G4-2 · TC-API-1 |
| BR-G5 | ล้ม 2 แล้วสำเร็จ · ล้ม 3 → ERROR · ไม่มีครั้งที่ 4 | TC-G5-1 · TC-G5-2 |
| BR-G6 | P + n = 199 · 200 · 201 · 209 · ด่วนไม่นับ | TC-G6-1 · TC-G6-2 · TC-G6-3 · TC-TEL-1 |
| BR-G7 | INVALID > ALERT > WARN > OK | TC-PRI-1 · TC-PRI-2 · TC-PRI-3 · TC-R4-1 · TC-R4-2 |
| BR-G8 | เหตุผล 9 · 10 · 11 · สิทธิ์ · เก็บสถานะเดิม | TC-G8-1 · TC-G8-2 · TC-G8-3 · TC-PERM-2 · TC-PERM-4 |
| BR-G9 | 66.7 · 6.3 · NA · หลังแก้ · วันไทย | TC-G9-1 · TC-G9-2 · TC-G9-3 · TC-G9-4 · TC-G9-5 |
| BR-G10 | 59.9 · 60.0 · 60.1 | TC-G10-1 · TC-G10-2 · TC-G10-3 · TC-G9-2 |
| BR-G11 | หัว 9 คอลัมน์ · ตรง `report-row` · `NA` | TC-G11-1 · TC-G9-3 |
| BR-G12 | staff2 ไม่เห็น U1 · admin1 ส่ง/แก้ไม่ได้ · staff1 เปิด `/telemetry` ไม่ได้ | TC-PERM-1 · TC-PERM-2 · TC-PERM-3 · TC-PERM-4 · TC-AUTH-1 |
| BR-R1 | T = 9/10/11 · 19/20/21 | TC-R1-1 … TC-R1-6 · TC-R4-2 · TC-R4-3 · TC-PRI-3 · TC-MOCK-1 |
| BR-R2 | N = 0/1/2 | TC-R2-1 · TC-R3-1 · TC-R3-2 · TC-R4-2 · TC-R4-3 |
| BR-R3 | N = 2/3/4 | TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-R3-4 |
| BR-R4 | T = 0/1/2 · 44/45/46 | TC-R4-1 … TC-R4-6 · TC-PRI-1 · TC-PRI-2 |

### 5.3 NFR ที่ทดสอบได้ในโหมดจำลอง

| NFR | Test Case | หมายเหตุ |
|---|---|---|
| NFR-04 | TC-FO-1 · TC-TEL-2 · TC-LB-1 | ส่วนโหมดจำลอง (V16) · ส่วน GPU วัดในระยะ C |
| NFR-05 | TC-PERF-1 · TC-G5-1 | 30 ภาพ ≤ 60 วินาที |
| NFR-06 | TC-HEALTH-1 | เปิดจากค่า `.env.example` |
| NFR-08 | TC-G8-3 · TC-RES-2 · TC-LB-1 | ประวัติแก้ผล · `request_id` · ล็อก `hw` ลงท้าย `hw-29a-9t631h` |
| NFR-01 · 02 · 03 · 07 | — | วัดบน GPU / ตรวจ repo ในระยะ C และ E (นอกขอบเขตแผนนี้) |

### 5.4 หมวด V ของผู้สอน → Test Case

| V | สิ่งที่ตรวจ | Test Case |
|---|---|---|
| V1 | health · ล็อกอิน 4 บัญชี · รหัสผิด · ปกติได้ OK | TC-HEALTH-1 · TC-AUTH-1 · TC-AUTH-2 · TC-R1-5 |
| V2 | R1 ค่าขอบ | TC-R1-1 … TC-R1-6 |
| V3 | R2 ค่าขอบ (N 0/1/2) | TC-R2-1 · TC-R3-1 · TC-R3-2 |
| V4 | R3 ค่าขอบ (N 2/3/4) | TC-R3-2 · TC-R3-3 · TC-R3-4 |
| V5 | R4 ค่าขอบ | TC-R4-1 … TC-R4-6 |
| V6 | G7 | TC-PRI-1 · TC-PRI-2 · TC-PRI-3 |
| V7 | ขนาดชุด 30/31 · ขนาดไฟล์ | TC-G1-1 · TC-G1-2 · TC-G2-1 · TC-G2-2 |
| V8 | ด่วน 5/6 · `data-urgent` | TC-G3-1 · TC-G3-2 |
| V9 | ลำดับหยิบ `data-seq` | TC-G4-1 |
| V10 | ลองซ้ำ `fail2`/`poison` | TC-G5-1 |
| V11 | คิว 429 · `Retry-After: 60` · ด่วนยังรับ | TC-G6-1 · TC-G6-2 · TC-G6-3 |
| V12 | แก้ผล สิทธิ์ · 9/10/11 · สถานะเดิม | TC-G8-1 · TC-G8-2 · TC-PERM-4 |
| V13 | อัตราปกติ สีแดง แก้ผล CSV | TC-G9-1 … TC-G9-4 · TC-G10-1 … TC-G10-3 · TC-G11-1 |
| V14 | สิทธิ์ 3 กรณี | TC-PERM-1 · TC-PERM-2 · TC-PERM-3 |
| V15 | 2 upstream · ล็อก 2 ที่อยู่ | TC-LB-1 |
| V16 | failover `mock-ai-1` | TC-FO-1 |
| V17 | `BUG_MODE=1` | TC-BUGMODE-1 (รันจริงในบล็อก D08) |
| (ข้อกำหนดเว็บ 4) | `build-stamp` · telemetry | TC-BUILD-1 · TC-TEL-1 · TC-TEL-2 |

---

## 6. เกณฑ์เริ่ม (Entry Criteria)

1. `GET /api/health` ตอบ 200 `{"status":"ok"}` ภายใน 600 วินาทีหลัง `docker compose up -d --build` โดยไม่แก้ไฟล์
2. `.env` มาจาก `.env.example` (`BUG_MODE=0` · `ENABLE_TEST_API=1`) และ `docker compose -p coolercheck ps` เห็น 5 service ทำงาน
3. fixtures สร้างครบและผ่านการตรวจขนาด (3 ไฟล์ G2) ก่อนรัน

## 7. เกณฑ์ออก (Exit Criteria · ตัวเลขทั้งหมด)

| # | เงื่อนไข | ค่าเป้าหมาย |
|---|---|---|
| EC-1 | Test Case กลุ่ม 1 (ข้อขั้นต่ำของโจทย์) ผ่านใน `BUG_MODE=0` | **20 / 20 = 100 %** |
| EC-2 | Test Case ทั้งหมดผ่านใน `BUG_MODE=0` | **≥ 95 %** (≥ 62 จาก 65 ข้อ) |
| EC-3 | Test Case ที่ผูกกับหมวด V1–V16 (ตาราง 5.4) ผ่าน | **100 %** |
| EC-4 | บั๊กความรุนแรง **สูง** ที่ยังเปิดอยู่ | **0** ข้อ · ความรุนแรงปานกลางที่ค้าง ≤ 2 ข้อ และทุกข้อมีบันทึกใน `TEST-REPORT.md` |
| EC-5 | Test Case ที่ไม่ผ่านและไม่ได้จัดสาเหตุ (เว็บผิด / แผนผิด / สคริปต์ผิด) | **0** ข้อ |
| EC-6 | ความครอบคลุมที่รันจริง: FR และ BR ที่มี Test Case ถูกรันอย่างน้อย 1 ข้อ | FR **17 / 17** · BR **16 / 16** |
| EC-7 | GIF ต่อ Test Case ตามเพดาน (10 fps · 960 px · ≤ 3 MB · ≤ 20 วินาที) | **65 / 65** |
| EC-8 | ความนิ่งของผล: ข้อที่ไม่ผ่านถูกรันซ้ำแล้วได้ผลเดิม | 2 รอบติดกัน · ไม่มีข้อที่ผ่าน/ไม่ผ่านสลับกัน (flaky = 0) |
| EC-9 | (D08) `BUG_MODE=1` ชุดทดสอบไม่ผ่าน | ≥ 3 กติกาในกลุ่ม R1–R4 · G3–G6 |

ระดับความรุนแรงที่ใช้: **สูง** = ผิดกติกา R1–R4/G1–G12 หรือ V1–V16 ไม่ผ่าน หรือข้อมูลรั่วข้ามสิทธิ์ · **ปานกลาง** = ผิดข้อกำหนดเว็บที่ไม่ใช่กติกา (เช่น `build-stamp`) หรือขาดประวัติที่ดูได้ · **ต่ำ** = ความสวยงาม/UX

## 8. ความเสี่ยงและข้อจำกัด

| เรื่อง | ผลกระทบ | การจัดการ |
|---|---|---|
| G5 timeout 60 วินาที (S8) ทดสอบไม่ได้ในโหมดจำลอง | ค่าขอบ 60/61 วินาทีไม่ถูกตรวจ end-to-end | ทดสอบ unit ของ Dispatcher (timeout ของ fetch) · บันทึกใน TEST-REPORT |
| G9 ขอบวัน 23:59:59 / 00:00:00 | ต้องควบคุมนาฬิกา | TC-G9-5 ตรวจวันไทยเท่าที่ทำได้ · ขอบวินาทีตรวจระดับ unit |
| `build-stamp` commit = `unknown` (S1) | TC-BUILD-1 อาจไม่ผ่าน (เว็บผิด/ตั้งค่า · ปานกลาง) | ห้ามแก้ `app/` · บันทึกบั๊ก · ยังผ่าน EC-2 ได้ถ้าข้ออื่นผ่าน |
| ไม่มีหน้าแสดงผู้แก้/เวลา (S2) | ตรวจจาก UI ไม่ได้ | TC-G8-3 ตรวจจาก DB |
| ภาพปลอมทำให้ `ERROR` (S3) | ผลผิดแบบสคริปต์ผิด | fixture ต้องเป็นภาพจริง (หัวข้อ 2.2) |
| หยุด `mock-ai-1` แล้วไม่เปิดคืน | TC-LB-1 และข้อถัดไปผิด | `afterEach` เปิดคืนเสมอ · รัน TC-FO-1 · TC-TEL-2 เป็นลำดับท้าย |
| G5 ขอบ 60 วินาที · G9 ขอบเที่ยงคืน (D03-08) | mock ไม่ควบคุมเวลา · วัน UTC = วันไทยอาจผ่านแม้เขตเวลาผิด | **ไม่วัดสองขอบนี้ใน E2E** · แยกชุด unit ด้วยนาฬิกาจำลอง: timeout 60 และเกิน 60 วินาที · 23:59:59 กับ 00:00:00 ไทยต้องได้คนละวัน |
| ปิด `ENABLE_TEST_API` (D03-09) | ไม่มีกรณีใน 65 ข้อ | รอบแยกที่ใช้ `.env` ชุดอื่น (ห้ามแก้ `app/`) · บันทึกเป็นความเสี่ยงคงเหลือ |
| Bearer · conf เท่าเกณฑ์ · โค้ดเดียวสองโหมด (D03-07) | E2E ยืนยันไม่ได้ | ตรวจโค้ด/unit ระดับล่าง · ใน E2E ตรวจเพียงมี header โดยไม่เก็บค่าลับ |
| IP ของ upstream เปลี่ยนเมื่อสร้าง container ใหม่ | assert ที่ผูก IP พัง | เทียบด้วยพอร์ต `:8101` / `:8201` หรือเทียบกับค่า `data-upstream` ของ `upstream-row` |

## 9. ลำดับรันที่แนะนำ

1. `@g1` (20 ข้อ · มี TC-PRI-3 และ TC-MOCK-2 ตามลำดับท้ายกลุ่มนี้และ 4.7 ตามลำดับ) → 2. สิทธิ์/ล็อกอิน → 3. G1–G3 → 4. G4 · G5 · G6 → 4.5 TC-PRI-3 · TC-MOCK-2 → 5. G8–G11 → 6. RES · PERF · TEL-1 · LB-1 · BUILD · HEALTH · API → 7. TC-FO-1 · TC-TEL-2 (หยุด/เปิด container) → 8. TC-BUGMODE-1 (ก) · ส่วน (ข) ในบล็อก D08

รายการลำดับรันต้องเทียบรายชื่อให้ครบ 65 รหัสกับ §10 ก่อนรัน (สคริปต์ตรวจ: จำนวน `test('TC-` = 65 และไม่ซ้ำ) [D03-12]

## 10. สรุปรายการ Test Case (65 ข้อ)

| กลุ่ม | จำนวน | รหัส |
|---|---|---|
| 1 · ข้อขั้นต่ำ (R1–R4 · G7 · MOCK) | 20 | TC-R1-1 … TC-R1-6 · TC-R2-1 · TC-R3-1 … TC-R3-4 · TC-R4-1 … TC-R4-6 · TC-PRI-1 · TC-PRI-2 · TC-MOCK-1 |
| 2 · ล็อกอิน/สิทธิ์ | 6 | TC-AUTH-1 · TC-AUTH-2 · TC-PERM-1 … TC-PERM-4 |
| 2 · ส่งงาน G1–G3 | 7 | TC-G1-1 · TC-G1-2 · TC-G2-1 … TC-G2-3 · TC-G3-1 · TC-G3-2 |
| 2 · Dispatcher G4–G6 | 7 | TC-G4-1 · TC-G4-2 · TC-G5-1 · TC-G5-2 · TC-G6-1 … TC-G6-3 |
| 2 · G7/MOCK เพิ่มเติม | 2 | TC-PRI-3 · TC-MOCK-2 |
| 2 · แก้ผลและรายงาน G8–G11 | 12 | TC-G8-1 … TC-G8-3 · TC-G9-1 … TC-G9-5 · TC-G10-1 … TC-G10-3 · TC-G11-1 |
| 2 · ผล/telemetry/failover | 7 | TC-RES-1 · TC-RES-2 · TC-PERF-1 · TC-TEL-1 · TC-TEL-2 · TC-LB-1 · TC-FO-1 |
| 2 · ระบบ | 4 | TC-BUILD-1 · TC-HEALTH-1 · TC-API-1 · TC-BUGMODE-1 |

---

## 11. ประวัติการแก้

แก้โดย D04 (yolo1) วันที่ 20 ธันวาคม 2026 ตามข้อค้นพบใน [PLAN-REVIEW.md](PLAN-REVIEW.md) (D03 โดย cyolo1) · จำนวน Test Case ยัง 65 ข้อ (กลุ่ม 1 = 20 ข้อ ครบข้อขั้นต่ำ) · ไม่มี TC เพิ่ม/ลบ

| รหัสข้อค้นพบ | ระดับ | สิ่งที่แก้ใน TEST-PLAN.md |
|---|---|---|
| D03-01 | สูง | §2.1 `reset()` ห้าม `beforeAll` ส่งข้อมูลข้ามข้อ · §2.3 · หมายเหตุท้าย §3 ตัดทางเลือก 21 ไฟล์ใน beforeAll · GIF ถ่ายหลัง `waitFinal` ของข้อนั้น · TC-BUGMODE-1 ส่งข้อมูลสดเอง |
| D03-02 | สูง | §2.1 เพิ่ม `submitUIExpectReject` (race ระหว่าง POST กับ `submit-error`) · `submitAPI` คืนสถานะดิบ ไม่จำกัด 30 ไม่ assert 201 · ปรับ TC-G1-2 · G2-2 · G2-3 · G3-2 · หมายเหตุ §4.2 · คง `submitUI` สำหรับตรวจ 429/`Retry-After` ใน G6 |
| D03-03 | สูง | TC-RES-1 รอ P ≤ 170 ก่อนส่งแต่ละชุด · assert 201 ทุกชุด · ไม่ reset ระหว่างชุด · ตรวจลำดับ pg10→pg01 · เพิ่ม helper `waitQueueBelow` |
| D03-04 | สูง | TC-BUGMODE-1 (ข): ตัวรันภายนอกอ่านผลต่อรอบ · ตรวจ BUG_MODE ของ container ต่อรอบ · แยกไฟล์ผลต่อรอบ · นับกติกาไม่ซ้ำที่ผ่านใน 0 แล้วผิดใน 1 · แยกผลชุดทีม/ผู้สอน |
| D03-05 | สูง | TC-G5-2 จด `data-id` เดิม · รอ 2 id ต่างกัน · แถวใหม่ต้อง ERROR และ attempts = 3 พอดี · helper `rowById`/`waitFinalIds` |
| D03-06 | กลาง | TC-PRI-3 เพิ่ม `a4_f3_s2.jpg` (T 9 · N 2 → ALERT) |
| D03-07 | กลาง | TC-MOCK-1 บังคับแสดง 8/8/8 · TC-MOCK-2 เพิ่ม 12/12 · ระบุส่วนที่ต้องตรวจระดับล่าง (Bearer · conf เท่าเกณฑ์ · สองโหมด) · §8 |
| D03-08 | กลาง | TC-G9-5 ระบุข้อจำกัดช่วงเวลา · §8 แยกชุด unit นาฬิกาจำลอง 60/>60 วินาที และ 23:59:59/00:00:00 |
| D03-09 | กลาง | TC-API-1 ตรวจแถวทันทีหลังคำขอปฏิเสธ · เพิ่มกรณีไม่มี key/key ผิดกับ dispatcher · ระบุการปิด ENABLE_TEST_API เป็นรอบแยกใน §8 |
| D03-10 | กลาง | TC-PERM-1 reviewer1 เข้า results ก่อนรอ · ตรวจแยกบัญชี · TC-AUTH-2 ตรวจ login-error ทันทีหลังแต่ละคู่ · `waitFinal` ระบุบัญชีที่ต้องเข้าก่อน |
| D03-11 | กลาง | TC-G11-1 รอผลครบ 6 รายการ · เทียบทุกเขต · ดาวน์โหลดซ้ำของเมื่อวาน (วันที่ ยอดศูนย์ NA) |
| D03-12 | ต่ำ | §2.2 ยกเว้น GIF/ไฟล์ข้อความปลอมของ TC-G2-3 · §9 เพิ่ม TC-PRI-3 · TC-MOCK-2 ในลำดับรัน และเทียบรายชื่อครบ 65 ข้อ |
