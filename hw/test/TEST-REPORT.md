# Test Report · CoolerCheck (ข้อ 10 · แทร็ก A · เลขผู้สอบ 29 · `hw-29a-9t631h`)

ระยะ D · Verification (โหมดจำลอง) · บล็อก D07 · 20 ธันวาคม 2026
ที่มาของผล: [`evidence/run/results.json`](evidence/run/results.json) (reporter JSON ของ Playwright รอบเต็มของ D06) · ทุกตัวเลขในรายงานนี้คำนวณจากไฟล์นั้น

## 1. รอบที่รายงาน

| เรื่อง | ค่า |
|---|---|
| ระบบ | `http://127.0.0.1:3430` · `docker compose -p coolercheck` (`down -v` → `up -d --build`) · `.env` = `.env.example` · `BUG_MODE=0` · `ENABLE_TEST_API=1` · `AI_MODE=mock` |
| ชุดทดสอบ | `test/e2e` · Playwright 1.66.1 · Chromium · 1 worker · retries 0 · viewport 960×540 · วิดีโอเปิดทุกข้อ |
| คำสั่ง | `cd test/e2e && npx playwright test` (ทั้งชุด 65 ข้อ ไม่ใช้ `--grep`) |
| เวลา | เริ่ม `2026-12-20T01:25:39Z` (08:25:39 น. ไทย) · ใช้ 377.4 วินาที |
| แผน | [`TEST-PLAN.md`](TEST-PLAN.md) 65 ข้อ (กลุ่ม 1 `@g1` 20 ข้อ · กลุ่ม 2 `@g2` 45 ข้อ) · รหัสในแผนตรงกับชื่อ test 1:1 ครบ 65/65 ([coverage.txt](evidence/run/coverage.txt)) |
| ข้อห้าม | ไม่ได้แก้ไฟล์ใน `app/` · ไม่ได้แก้ผลที่คาดหวังของข้อใดหลังเห็นผล |

## 2. สรุปผล

| กลุ่ม | ทั้งหมด | ผ่าน | ไม่ผ่าน | flaky | skipped | อัตราผ่าน |
|---|---|---|---|---|---|---|
| 1 · ข้อขั้นต่ำของโจทย์ (`@g1`) | 20 | **20** | 0 | 0 | 0 | 100.0 % |
| 2 · กติกากลาง สิทธิ์ ระบบ (`@g2`) | 45 | **43** | 2 | 0 | 0 | 95.6 % |
| **รวม** | **65** | **63** | **2** | **0** | **0** | **96.9 %** |

ตรงกับ `stats` ใน results.json: `expected 63 · unexpected 2 · flaky 0 · skipped 0`

ข้อที่ไม่ผ่าน 2 ข้อ จัดเป็น **เว็บผิด ทั้ง 2 ข้อ** (แผนผิด 0 · สคริปต์ผิด 0):

| รหัส | จัดเป็น | ความรุนแรง | สรุป |
|---|---|---|---|
| TC-G2-1 | **เว็บผิด** (การตั้งค่า Next.js) | **สูง** (BR-G2 · BR-G1 · FR-02 · V7) | ชุดที่ถูกกติกา (ไฟล์ 5,242,880 + 5,242,879 ไบต์ + PNG) ถูกปฏิเสธ 400 `rule:"FORMAT"` เพราะ body เกิน 10 MB ถูกตัด |
| TC-BUILD-1 | **เว็บผิด** (การตั้งค่า build) | ปานกลาง (FR-13) | `build-stamp` แสดง commit เป็น `unknown` แทน commit แบบสั้น |

## 3. ผลรายข้อ (65 ข้อ)

- **เวลา** = `duration` ของ test ใน results.json · **เริ่ม** = `startTime` (UTC)
- **GIF** = `evidence/gif/TC-<รหัส>.gif` · ความยาวและขนาดวัดด้วย `ffprobe` ([gif-check.txt](evidence/run/gif-check.txt))
- ความยาว GIF ไม่เท่ากับเวลาของ test เพราะวิดีโอเริ่มเมื่อเปิดหน้าที่อัด (ช่วงสร้างข้อมูลผ่าน API ไม่อัดตาม TEST-PLAN §2.3) และจบเมื่อปิดหน้า เช่น TC-TEL-2 ใช้ 31.7 วินาที แต่หน้าที่อัดยาว 19.0 วินาที

| # | รหัส | กลุ่ม | ผล | เวลา (วินาที) | เริ่ม (UTC) | GIF | ยาว GIF (วินาที) | ขนาด GIF (MB) | หมายเหตุ GIF |
|---|---|---|---|---|---|---|---|---|---|
| 1 | TC-R1-1 | 1 | ✅ ผ่าน | 5.0 | 01:25:40 | [TC-R1-1.gif](../evidence/gif/TC-R1-1.gif) | 6.60 | 0.74 | — |
| 2 | TC-R1-2 | 1 | ✅ ผ่าน | 5.0 | 01:25:45 | [TC-R1-2.gif](../evidence/gif/TC-R1-2.gif) | 6.70 | 0.77 | — |
| 3 | TC-R1-3 | 1 | ✅ ผ่าน | 5.0 | 01:25:50 | [TC-R1-3.gif](../evidence/gif/TC-R1-3.gif) | 6.80 | 0.71 | — |
| 4 | TC-R1-4 | 1 | ✅ ผ่าน | 4.9 | 01:25:55 | [TC-R1-4.gif](../evidence/gif/TC-R1-4.gif) | 6.70 | 0.75 | — |
| 5 | TC-R1-5 | 1 | ✅ ผ่าน | 4.9 | 01:26:00 | [TC-R1-5.gif](../evidence/gif/TC-R1-5.gif) | 6.60 | 0.73 | — |
| 6 | TC-R1-6 | 1 | ✅ ผ่าน | 4.8 | 01:26:05 | [TC-R1-6.gif](../evidence/gif/TC-R1-6.gif) | 6.60 | 0.76 | — |
| 7 | TC-R2-1 | 1 | ✅ ผ่าน | 4.8 | 01:26:10 | [TC-R2-1.gif](../evidence/gif/TC-R2-1.gif) | 6.60 | 0.76 | — |
| 8 | TC-R3-1 | 1 | ✅ ผ่าน | 4.9 | 01:26:15 | [TC-R3-1.gif](../evidence/gif/TC-R3-1.gif) | 6.60 | 0.79 | — |
| 9 | TC-R3-2 | 1 | ✅ ผ่าน | 4.8 | 01:26:20 | [TC-R3-2.gif](../evidence/gif/TC-R3-2.gif) | 6.60 | 0.75 | — |
| 10 | TC-R3-3 | 1 | ✅ ผ่าน | 4.9 | 01:26:24 | [TC-R3-3.gif](../evidence/gif/TC-R3-3.gif) | 6.70 | 0.76 | — |
| 11 | TC-R3-4 | 1 | ✅ ผ่าน | 5.0 | 01:26:29 | [TC-R3-4.gif](../evidence/gif/TC-R3-4.gif) | 6.70 | 0.67 | — |
| 12 | TC-R4-1 | 1 | ✅ ผ่าน | 4.8 | 01:26:34 | [TC-R4-1.gif](../evidence/gif/TC-R4-1.gif) | 6.60 | 0.72 | — |
| 13 | TC-R4-2 | 1 | ✅ ผ่าน | 4.9 | 01:26:39 | [TC-R4-2.gif](../evidence/gif/TC-R4-2.gif) | 6.70 | 0.74 | — |
| 14 | TC-R4-3 | 1 | ✅ ผ่าน | 5.1 | 01:26:44 | [TC-R4-3.gif](../evidence/gif/TC-R4-3.gif) | 6.70 | 0.72 | — |
| 15 | TC-R4-4 | 1 | ✅ ผ่าน | 5.1 | 01:26:49 | [TC-R4-4.gif](../evidence/gif/TC-R4-4.gif) | 6.80 | 0.78 | — |
| 16 | TC-R4-5 | 1 | ✅ ผ่าน | 4.9 | 01:26:54 | [TC-R4-5.gif](../evidence/gif/TC-R4-5.gif) | 6.70 | 0.73 | — |
| 17 | TC-R4-6 | 1 | ✅ ผ่าน | 5.0 | 01:26:59 | [TC-R4-6.gif](../evidence/gif/TC-R4-6.gif) | 6.80 | 0.79 | — |
| 18 | TC-PRI-1 | 1 | ✅ ผ่าน | 4.9 | 01:27:04 | [TC-PRI-1.gif](../evidence/gif/TC-PRI-1.gif) | 6.70 | 0.75 | — |
| 19 | TC-PRI-2 | 1 | ✅ ผ่าน | 4.8 | 01:27:09 | [TC-PRI-2.gif](../evidence/gif/TC-PRI-2.gif) | 6.60 | 0.66 | — |
| 20 | TC-MOCK-1 | 1 | ✅ ผ่าน | 4.9 | 01:27:14 | [TC-MOCK-1.gif](../evidence/gif/TC-MOCK-1.gif) | 6.70 | 0.68 | — |
| 21 | TC-AUTH-1 | 2 | ✅ ผ่าน | 5.8 | 01:27:19 | [TC-AUTH-1.gif](../evidence/gif/TC-AUTH-1.gif) | 12.40 | 1.19 | ต่อ 4 วิดีโอ (หลายบัญชี) |
| 22 | TC-AUTH-2 | 2 | ✅ ผ่าน | 2.7 | 01:27:24 | [TC-AUTH-2.gif](../evidence/gif/TC-AUTH-2.gif) | 4.20 | 0.24 | — |
| 23 | TC-PERM-1 | 2 | ✅ ผ่าน | 3.4 | 01:27:27 | [TC-PERM-1.gif](../evidence/gif/TC-PERM-1.gif) | 14.10 | 1.56 | ต่อ 3 วิดีโอ (หลายบัญชี) |
| 24 | TC-PERM-2 | 2 | ✅ ผ่าน | 3.5 | 01:27:31 | [TC-PERM-2.gif](../evidence/gif/TC-PERM-2.gif) | 7.80 | 0.54 | ต่อ 2 วิดีโอ (หลายบัญชี) |
| 25 | TC-PERM-3 | 2 | ✅ ผ่าน | 3.9 | 01:27:34 | [TC-PERM-3.gif](../evidence/gif/TC-PERM-3.gif) | 13.60 | 0.63 | ต่อ 3 วิดีโอ (หลายบัญชี) |
| 26 | TC-PERM-4 | 2 | ✅ ผ่าน | 3.5 | 01:27:38 | [TC-PERM-4.gif](../evidence/gif/TC-PERM-4.gif) | 7.90 | 1.00 | ต่อ 2 วิดีโอ (หลายบัญชี) |
| 27 | TC-G1-1 | 2 | ✅ ผ่าน | 7.8 | 01:27:41 | [TC-G1-1.gif](../evidence/gif/TC-G1-1.gif) | 10.30 | 1.11 | — |
| 28 | TC-G1-2 | 2 | ✅ ผ่าน | 4.6 | 01:27:49 | [TC-G1-2.gif](../evidence/gif/TC-G1-2.gif) | 6.30 | 0.47 | — |
| 29 | TC-G2-1 | 2 | ❌ ไม่ผ่าน | 0.5 | 01:27:54 | [TC-G2-1.gif](../evidence/gif/TC-G2-1.gif) | 1.30 | 0.25 | — |
| 30 | TC-G2-2 | 2 | ✅ ผ่าน | 2.7 | 01:27:55 | [TC-G2-2.gif](../evidence/gif/TC-G2-2.gif) | 4.20 | 0.43 | — |
| 31 | TC-G2-3 | 2 | ✅ ผ่าน | 3.6 | 01:27:57 | [TC-G2-3.gif](../evidence/gif/TC-G2-3.gif) | 5.20 | 0.53 | — |
| 32 | TC-G3-1 | 2 | ✅ ผ่าน | 5.5 | 01:28:01 | [TC-G3-1.gif](../evidence/gif/TC-G3-1.gif) | 7.20 | 1.35 | — |
| 33 | TC-G3-2 | 2 | ✅ ผ่าน | 2.6 | 01:28:07 | [TC-G3-2.gif](../evidence/gif/TC-G3-2.gif) | 4.10 | 0.44 | — |
| 34 | TC-G4-1 | 2 | ✅ ผ่าน | 6.6 | 01:28:09 | [TC-G4-1.gif](../evidence/gif/TC-G4-1.gif) | 19.50 | 2.51 | ต่อ 3 วิดีโอ (หลายบัญชี) · เร่ง ×1.118 (ต้นฉบับ 21.80 วินาที) · max_colors 48 |
| 35 | TC-G4-2 | 2 | ✅ ผ่าน | 5.8 | 01:28:16 | [TC-G4-2.gif](../evidence/gif/TC-G4-2.gif) | 19.40 | 2.38 | ต่อ 3 วิดีโอ (หลายบัญชี) · เร่ง ×1.054 (ต้นฉบับ 20.56 วินาที) |
| 36 | TC-G5-1 | 2 | ✅ ผ่าน | 7.1 | 01:28:21 | [TC-G5-1.gif](../evidence/gif/TC-G5-1.gif) | 8.80 | 0.81 | — |
| 37 | TC-G5-2 | 2 | ✅ ผ่าน | 10.3 | 01:28:29 | [TC-G5-2.gif](../evidence/gif/TC-G5-2.gif) | 12.10 | 0.77 | — |
| 38 | TC-G6-1 | 2 | ✅ ผ่าน | 2.7 | 01:28:39 | [TC-G6-1.gif](../evidence/gif/TC-G6-1.gif) | 7.60 | 1.26 | ต่อ 2 วิดีโอ (หลายบัญชี) |
| 39 | TC-G6-2 | 2 | ✅ ผ่าน | 3.4 | 01:28:42 | [TC-G6-2.gif](../evidence/gif/TC-G6-2.gif) | 8.20 | 0.74 | ต่อ 2 วิดีโอ (หลายบัญชี) |
| 40 | TC-G6-3 | 2 | ✅ ผ่าน | 4.4 | 01:28:45 | [TC-G6-3.gif](../evidence/gif/TC-G6-3.gif) | 9.40 | 1.36 | ต่อ 2 วิดีโอ (หลายบัญชี) |
| 41 | TC-PRI-3 | 2 | ✅ ผ่าน | 4.6 | 01:28:49 | [TC-PRI-3.gif](../evidence/gif/TC-PRI-3.gif) | 6.40 | 0.84 | — |
| 42 | TC-MOCK-2 | 2 | ✅ ผ่าน | 4.6 | 01:28:54 | [TC-MOCK-2.gif](../evidence/gif/TC-MOCK-2.gif) | 6.40 | 0.64 | — |
| 43 | TC-G8-1 | 2 | ✅ ผ่าน | 5.2 | 01:28:59 | [TC-G8-1.gif](../evidence/gif/TC-G8-1.gif) | 6.00 | 0.84 | — |
| 44 | TC-G8-2 | 2 | ✅ ผ่าน | 5.3 | 01:29:04 | [TC-G8-2.gif](../evidence/gif/TC-G8-2.gif) | 9.60 | 2.11 | ต่อ 2 วิดีโอ (หลายบัญชี) |
| 45 | TC-G8-3 | 2 | ✅ ผ่าน | 3.1 | 01:29:09 | [TC-G8-3.gif](../evidence/gif/TC-G8-3.gif) | 4.30 | 0.86 | — |
| 46 | TC-G9-1 | 2 | ✅ ผ่าน | 2.9 | 01:29:12 | [TC-G9-1.gif](../evidence/gif/TC-G9-1.gif) | 3.80 | 0.62 | — |
| 47 | TC-G9-2 | 2 | ✅ ผ่าน | 3.7 | 01:29:15 | [TC-G9-2.gif](../evidence/gif/TC-G9-2.gif) | 3.80 | 0.54 | — |
| 48 | TC-G9-3 | 2 | ✅ ผ่าน | 6.4 | 01:29:19 | [TC-G9-3.gif](../evidence/gif/TC-G9-3.gif) | 4.40 | 0.63 | — |
| 49 | TC-G9-4 | 2 | ✅ ผ่าน | 4.3 | 01:29:25 | [TC-G9-4.gif](../evidence/gif/TC-G9-4.gif) | 5.50 | 1.03 | — |
| 50 | TC-G9-5 | 2 | ✅ ผ่าน | 3.1 | 01:29:29 | [TC-G9-5.gif](../evidence/gif/TC-G9-5.gif) | 4.10 | 0.55 | — |
| 51 | TC-G10-1 | 2 | ✅ ผ่าน | 10.5 | 01:29:33 | [TC-G10-1.gif](../evidence/gif/TC-G10-1.gif) | 3.90 | 0.54 | — |
| 52 | TC-G10-2 | 2 | ✅ ผ่าน | 2.6 | 01:29:43 | [TC-G10-2.gif](../evidence/gif/TC-G10-2.gif) | 1.80 | 0.45 | — |
| 53 | TC-G10-3 | 2 | ✅ ผ่าน | 10.6 | 01:29:46 | [TC-G10-3.gif](../evidence/gif/TC-G10-3.gif) | 3.90 | 0.55 | — |
| 54 | TC-G11-1 | 2 | ✅ ผ่าน | 3.7 | 01:29:56 | [TC-G11-1.gif](../evidence/gif/TC-G11-1.gif) | 5.10 | 0.63 | — |
| 55 | TC-RES-1 | 2 | ✅ ผ่าน | 19.8 | 01:30:00 | [TC-RES-1.gif](../evidence/gif/TC-RES-1.gif) | 5.10 | 0.94 | — |
| 56 | TC-RES-2 | 2 | ✅ ผ่าน | 5.6 | 01:30:20 | [TC-RES-2.gif](../evidence/gif/TC-RES-2.gif) | 10.50 | 1.02 | ต่อ 2 วิดีโอ (หลายบัญชี) |
| 57 | TC-PERF-1 | 2 | ✅ ผ่าน | 5.9 | 01:30:26 | [TC-PERF-1.gif](../evidence/gif/TC-PERF-1.gif) | 7.70 | 0.76 | — |
| 58 | TC-TEL-1 | 2 | ✅ ผ่าน | 5.6 | 01:30:31 | [TC-TEL-1.gif](../evidence/gif/TC-TEL-1.gif) | 19.60 | 2.29 | ต่อ 3 วิดีโอ (หลายบัญชี) · เร่ง ×1.099 (ต้นฉบับ 21.44 วินาที) |
| 59 | TC-LB-1 | 2 | ✅ ผ่าน | 6.6 | 01:30:37 | [TC-LB-1.gif](../evidence/gif/TC-LB-1.gif) | 12.20 | 1.43 | ต่อ 2 วิดีโอ (หลายบัญชี) |
| 60 | TC-BUILD-1 | 2 | ❌ ไม่ผ่าน | 5.4 | 01:30:44 | [TC-BUILD-1.gif](../evidence/gif/TC-BUILD-1.gif) | 19.50 | 1.46 | ต่อ 4 วิดีโอ (หลายบัญชี) · เร่ง ×1.019 (ต้นฉบับ 19.88 วินาที) |
| 61 | TC-HEALTH-1 | 2 | ✅ ผ่าน | 1.8 | 01:30:49 | [TC-HEALTH-1.gif](../evidence/gif/TC-HEALTH-1.gif) | 3.60 | 0.02 | — |
| 62 | TC-API-1 | 2 | ✅ ผ่าน | 9.5 | 01:30:51 | [TC-API-1.gif](../evidence/gif/TC-API-1.gif) | 10.50 | 0.92 | — |
| 63 | TC-BUGMODE-1 | 2 | ✅ ผ่าน | 5.0 | 01:31:01 | [TC-BUGMODE-1.gif](../evidence/gif/TC-BUGMODE-1.gif) | 6.80 | 0.84 | — |
| 64 | TC-FO-1 | 2 | ✅ ผ่าน | 18.5 | 01:31:06 | [TC-FO-1.gif](../evidence/gif/TC-FO-1.gif) | 9.20 | 1.19 | — |
| 65 | TC-TEL-2 | 2 | ✅ ผ่าน | 31.7 | 01:31:24 | [TC-TEL-2.gif](../evidence/gif/TC-TEL-2.gif) | 19.00 | 1.16 | — |

## 4. ข้อที่ไม่ผ่านและการจัดสาเหตุ

เกณฑ์การจัด: **เว็บผิด** = เว็บทำงานไม่ตรงข้อกำหนดในเอกสาร (REQUIREMENTS/DESIGN/README) · **แผนผิด** = ผลที่คาดหวังในแผนไม่ตรงข้อกำหนด · **สคริปต์ผิด** = สคริปต์/ข้อมูลทดสอบ/สภาพแวดล้อมทำให้ล้มทั้งที่เว็บถูก

### 4.1 TC-G2-1 · ไฟล์ 5,242,879 และ 5,242,880 ไบต์ และ PNG ถูกรับ → ❌ · **เว็บผิด** · สูง

- **คาด:** `POST /api/submit` 201 · 3 แถว · ทุกไฟล์ ≤ 5 MB (5,242,880 ไบต์) และชุดมี 3 ภาพ (≤ 30) จึงถูกกติกา BR-G1/BR-G2
- **ได้:** 400 `{"error":"อ่านข้อมูลที่ส่งมาไม่ได้","rule":"FORMAT"}` · `submit-error` = "อ่านข้อมูลที่ส่งมาไม่ได้" · ไม่มีแถวถูกบันทึก (ล้มที่ 0.5 วินาที) · GIF: [TC-G2-1.gif](../evidence/gif/TC-G2-1.gif)
- **เหตุผลที่เป็นเว็บผิด ไม่ใช่สคริปต์/แผนผิด:**
  - ล็อกของ container `web` ในรอบนี้: `Request body exceeded 10MB for /api/submit. Only the first 10MB will be available unless configured.` → Next.js middleware ตัด body ที่ 10 MB → `req.formData()` อ่านไม่ได้ → route ตอบ `FORMAT`
  - ยืนยันแยกส่วนด้วย curl (D06): ส่งไฟล์ 5,242,880 ไบต์เดี่ยว → 201 · 5,242,879 เดี่ยว → 201 · สองไฟล์รวม ~10.5 MB → **400** · 5,242,879 + PNG (~5.25 MB) → 201 → ขึ้นกับ **ขนาดรวมของ body** ไม่ใช่ขนาดต่อไฟล์หรือชนิดไฟล์
  - ขนาด fixture ตรวจด้วย `fs.statSync` ตรงค่าขอบ (5,242,880 · 5,242,879 · PNG 5,378 ไบต์ magic `89 50 4E 47`) → ข้อมูลทดสอบถูก
  - ข้อกำหนดไม่มีเพดานขนาดรวมต่อชุด (มีเพียง 1–30 ภาพ และ ≤ 5 MB ต่อภาพ) → ผลที่คาดหวังของแผนถูก · ชุด 30 ภาพ × ~5 MB ที่กติกาอนุญาตก็จะถูกปฏิเสธเช่นกัน
  - ไม่ผ่านซ้ำ 2 ครั้ง: รอบทดลองของไฟล์ `03-submit-g1-g3` (D06) และรอบเต็มนี้
- **ข้อเสนอแก้ (ไม่ได้แก้ตามกติกา):** ตั้งเพดาน body ของ middleware ใน `next.config` ให้ ≥ 30 × 5 MB + overhead หรือไม่ให้ middleware ครอบ `/api/submit` · ควรเพิ่ม TC ชุด 30 ภาพ × 5 MB ในแผนรอบถัดไป

### 4.2 TC-BUILD-1 · `build-stamp` ทุกหน้ามี 4 ส่วน → ❌ · **เว็บผิด (การตั้งค่า)** · ปานกลาง

- **คาด:** ทุกหน้ามี `build-stamp` 1 ชิ้น ประกอบด้วย `hw-29a-9t631h` · `mock` · commit แบบสั้น (`/\b[0-9a-f]{7,12}\b/`) · เวลา UTC ของเซิร์ฟเวอร์ (FR-13)
- **ได้:** ทุกหน้า (`/login` · `/submit` · `/results` · `/report` · `/telemetry`) แสดง `hw-29a-9t631h · mock · unknown · 2026-12-20T01:30:4xZ` → ส่วน commit = `unknown` · ส่วนอื่นผ่านทุกหน้า · GIF: [TC-BUILD-1.gif](../evidence/gif/TC-BUILD-1.gif)
- **เหตุผลที่เป็นเว็บผิด:** FR-13 กำหนดให้มี commit แบบสั้น · `.env.example` ตั้ง `GIT_COMMIT=` ว่าง และ `app/` ไม่ใช่ git repo เว็บจึงไม่มีทางได้ค่า commit เมื่อเปิดตามขั้นตอนมาตรฐาน (ข้อสงสัย S1 จากการสำรวจ D01 · คาดไว้ใน TEST-PLAN §8) · ค่า `unknown` เห็นใน `build-stamp` ของทุก GIF ทั้ง 65 ไฟล์ จึงไม่ใช่ผลจากจังหวะเวลา
- **ข้อเสนอแก้:** ฝัง commit ตอน build (เช่น build arg จาก `git rev-parse --short HEAD`) หรือให้ `.env.example` อธิบายการตั้ง `GIT_COMMIT`

## 5. เทียบเกณฑ์ออก (Exit Criteria · TEST-PLAN §7)

| # | เงื่อนไข | เป้าหมาย | ได้จริง | ผล |
|---|---|---|---|---|
| EC-1 | กลุ่ม 1 ผ่านใน `BUG_MODE=0` | 20 / 20 = 100 % | **20 / 20 = 100 %** (และ 20/20 อีก 2 รอบใน `results-group1.json` · `results-group1-run2.json`) | ✅ |
| EC-2 | ทั้งหมดผ่านใน `BUG_MODE=0` | ≥ 95 % (≥ 62 / 65) | **63 / 65 = 96.9 %** | ✅ |
| EC-3 | ข้อที่ผูกกับ V1–V16 (ตาราง 5.4) ผ่าน | 100 % | **49 / 50 = 98.0 %** (TC-G2-1 ของ V7 ไม่ผ่าน) | ❌ |
| EC-4 | บั๊กสูงที่ยังเปิด · บั๊กปานกลางที่ค้าง | สูง 0 · ปานกลาง ≤ 2 และบันทึกใน TEST-REPORT | สูง **1** (TC-G2-1) · ปานกลาง **1** (TC-BUILD-1) บันทึกในหัวข้อ 4 | ❌ (ส่วนสูง) · ✅ (ส่วนปานกลาง) |
| EC-5 | ข้อไม่ผ่านที่ไม่ได้จัดสาเหตุ | 0 | **0** (จัดครบ 2/2: เว็บผิด 2 · แผนผิด 0 · สคริปต์ผิด 0) | ✅ |
| EC-6 | FR · BR ที่มี TC ถูกรันอย่างน้อย 1 ข้อ | FR 17/17 · BR 16/16 | **FR 17/17 · BR 16/16** (ทุก TC ถูกรัน 65/65 · skipped 0) | ✅ |
| EC-7 | GIF ต่อ TC ตามเพดาน (10 fps · 960 px · ≤ 3 MB · ≤ 20 วินาที) | 65 / 65 | **65 / 65** (ยาวสุด 19.60 วินาที · ใหญ่สุด 2.51 MB · ดูหัวข้อ 6) | ✅ |
| EC-8 | ข้อที่ไม่ผ่านถูกรันซ้ำได้ผลเดิม · flaky = 0 | 2 รอบติดกัน · flaky 0 | flaky **0** · TC-G2-1 ไม่ผ่าน 2 ครั้ง (รอบทดลองไฟล์ 03 + รอบเต็ม) และยืนยันด้วย curl · TC-BUILD-1 มีผล E2E ใน results.json **1 รอบ** (สาเหตุคงที่: `GIT_COMMIT` ว่าง · `unknown` เห็นในทุก 65 GIF) | ⚠️ ยังไม่ครบ — ยังไม่มีรอบซ้ำแบบเต็ม 2 รอบติดกันที่บันทึกเป็นไฟล์ผล |
| EC-9 | (D08) `BUG_MODE=1` ชุดทดสอบไม่ผ่าน ≥ 3 กติกา | ≥ 3 กติกา | อยู่ในบล็อก D08 (ยังไม่มีผลในรายงานนี้) | ⏳ รอ D08 |

**สรุปเกณฑ์ออก:** ผ่าน 5 ข้อ (EC-1 · EC-2 · EC-5 · EC-6 · EC-7) · ไม่ผ่าน 2 ข้อ (EC-3 · EC-4) · ยังไม่ครบ 1 ข้อ (EC-8) · รอ D08 1 ข้อ (EC-9) → **ยังไม่ผ่านเกณฑ์ออก** เพราะบั๊กสูง TC-G2-1 ยังเปิดอยู่ (ต้องแก้เว็บแล้วรันซ้ำ ซึ่งอยู่นอกขอบเขตเพราะห้ามแก้ `app/`)

## 6. หลักฐาน GIF

- ต้นทาง: วิดีโอ `.webm` ของรอบเต็ม (`test/e2e/test-results/`) ตามแผนที่ [videos-full.tsv](evidence/run/videos-full.tsv) · สคริปต์ [make-gifs.py](evidence/run/make-gifs.py) · บันทึกการสร้าง [gif-build.tsv](evidence/run/gif-build.tsv) · ตรวจด้วย [gif-check.py](evidence/run/gif-check.py) → [gif-check.txt](evidence/run/gif-check.txt)
- สูตร: `fps=10,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=none` (สูตรของงาน) · เพิ่มป้ายกลางบนของภาพ `TC-<รหัส> | PASS/FAIL` (ป้ายมุมล่างขวาเป็นของชุดทดสอบเองที่อยู่ในวิดีโอ)
- **ข้อที่เปิดหลายบัญชี** (15 ข้อ เช่น TC-AUTH-1 · TC-PERM-1…4 · TC-G4-1 · TC-BUILD-1): Playwright อัดวิดีโอแยกต่อบัญชี จึงต่อวิดีโอตามลำดับ attachment (concat) และติดป้าย `i/n <บัญชี>` ให้รู้ว่าช่วงนั้นเป็นของบัญชีใด
- **ข้อที่ไม่ได้ตัด** ทุกข้อใช้วิดีโอเต็ม · **ข้อที่เร่งด้วย `setpts=PTS/k`** เพราะต่อวิดีโอหลายบัญชีแล้วยาวเกิน 19.5 วินาที (เผื่อจากเพดาน 20):

  | รหัส | ยาวต้นฉบับรวม (วินาที) | k (เร่ง) | ยาว GIF (วินาที) |
  |---|---|---|---|
  | TC-G4-1 | 21.80 (3 บัญชี) | ×1.118 | 19.50 |
  | TC-G4-2 | 20.56 (3 บัญชี) | ×1.054 | 19.50 |
  | TC-TEL-1 | 21.44 (3 บัญชี) | ×1.099 | 19.60 |
  | TC-BUILD-1 | 19.88 (4 หน้า) | ×1.019 | 19.50 |

- **ข้อที่ลดสี** เพราะเกิน 3 MB ที่ 64 สี: TC-G4-1 → `max_colors=48` (2.51 MB) · ไม่มีข้อใดต้องลด fps (ทุกไฟล์ 10 fps)
- ผล ffprobe: codec gif · 960×540 · 10 fps ครบ 65/65 · ยาว 1.30–19.60 วินาที · ขนาด 0.02–2.51 MB · ไม่มีไฟล์ขาดหรือเกินจากรายชื่อใน results.json

## 7. ความเสี่ยงคงเหลือและสิ่งที่ยังไม่ได้ทดสอบ

| เรื่อง | สถานะ |
|---|---|
| G5 timeout 60 วินาที (ขอบ 60/61) | ไม่ได้วัดใน E2E (mock ไม่ควบคุมเวลา) · ต้องทดสอบระดับ unit ของ Dispatcher |
| G9 ขอบเที่ยงคืนไทย (23:59:59 / 00:00:00) | TC-G9-5 ผ่านแต่ **ไม่ได้พิสูจน์เขตเวลา** เพราะรันเวลา 08:29 น. ไทย (วัน UTC = วันไทย) · ต้องรันช่วง 00:00–06:59 น. ไทย หรือทดสอบ unit ด้วยนาฬิกาจำลอง |
| ประวัติการแก้ผล (S2) | TC-G8-3 ผ่านโดยตรวจจาก DB · หน้าเว็บยังไม่แสดงผู้แก้/เวลา |
| ปิด `ENABLE_TEST_API` | ไม่มีกรณีใน 65 ข้อ · ต้องรันแยกด้วย `.env` ชุดอื่น |
| Bearer · conf เท่าเกณฑ์ · โค้ดเดียวสองโหมด | ยืนยันไม่ได้ใน E2E โหมดจำลอง |
| TC-BUGMODE-1 ส่วน (ข) `BUG_MODE=1` | อยู่ในบล็อก D08 |
| ข้อสังเกตจากรอบทดลอง | NGINX ปิด upstream ที่ล้มไว้ `fail_timeout=10s` · TC-TEL-2 ต้องรอพ้นช่วงนี้ก่อนตรวจว่า `:8201` กลับ `up` (เสนอให้แผนระบุเวลารอ ≥ fail_timeout) |

## 8. ไฟล์อ้างอิง

- ผลรัน: [results.json](evidence/run/results.json) · [run-full.log](evidence/run/run-full.log) · [notes-group1.md](evidence/run/notes-group1.md) · [notes-group2.md](evidence/run/notes-group2.md) · [coverage.txt](evidence/run/coverage.txt)
- GIF: [`../evidence/gif/`](../evidence/gif/) (65 ไฟล์) · [gif-check.txt](evidence/run/gif-check.txt) · [gif-build.tsv](evidence/run/gif-build.tsv)
- trace/ภาพหน้าจอของข้อที่ไม่ผ่าน: `test/e2e/test-results/03-submit-g1-g3-…-PNG-ถูกรับ-chromium/` · `test/e2e/test-results/07-results-system-…-uild-stamp-…/`

## 9. รันซ้ำหลังแก้เว็บ (เพิ่มหลัง D08 · ผลในหัวข้อ 1–8 คงเดิม)

ผลในหัวข้อ 1–8 เป็นผลของรอบ D06 ก่อนแก้เว็บ จึงไม่แก้ หัวข้อนี้บันทึกการแก้บั๊ก 2 ข้อของหัวข้อ 4 แล้วรันซ้ำวันที่ 20 ธันวาคม 2026 ในโหมดจำลอง `BUG_MODE=0` ด้วย Chromium 1 worker และ retries 0

| บั๊ก | สาเหตุ | สิ่งที่แก้ | รันซ้ำเฉพาะข้อ (2 รอบติดกัน) |
|---|---|---|---|
| TC-G2-1 · สูง | middleware ของ Next.js 15.5 อ่าน body ได้ 10 MB โดยค่าเริ่มต้น ชุดที่ถูกกติกาเกินจึงถูกตัดแล้วได้ 400 `FORMAT` | `app/web/next.config.mjs` ตั้ง `experimental.middlewareClientMaxBodySize: '32mb'` เท่ากับ `client_max_body_size 32m` ของ NGINX ซึ่งรับชุดใหญ่สุดที่กติกายอมได้ (30 × 5 MB) | ผ่าน 2/2 · [run1](evidence/retest/run1.log) · [run2](evidence/retest/run2.log) · [TC-G2-1-retest.gif](../evidence/gif/TC-G2-1-retest.gif) |
| TC-BUILD-1 · ปานกลาง | `GIT_COMMIT` ใน `.env.example` ว่าง build-stamp จึงแสดง `unknown` | เปิดระบบด้วย `GIT_COMMIT=$(git rev-parse --short HEAD) docker compose up -d --build` (ค่าใน shell ทับค่าว่างใน `.env`) และเพิ่มคำอธิบายใน `.env.example` รอบนี้ใช้ commit `4f2eeb2` | ผ่าน 2/2 · [run1](evidence/retest/run1.log) · [run2](evidence/retest/run2.log) · [TC-BUILD-1-retest.gif](../evidence/gif/TC-BUILD-1-retest.gif) |

**Regression ทั้งชุดหลังแก้:** [ผ่าน 65/65](evidence/retest/regression.log) · ไม่ผ่าน 0 · ข้าม 0 · flaky 0 · ใช้ 383.5 วินาที เริ่ม 01:55:33 UTC ([results-regression.json](evidence/retest/results-regression.json))

| เกณฑ์ออก | ก่อนแก้ | หลังแก้ |
|---|---|---|
| EC-3 ข้อที่ผูกกับ V1–V16 ผ่าน 100 % | 49/50 ❌ | 50/50 ✅ |
| EC-4 บั๊กสูงที่เปิด 0 · ปานกลาง ≤ 2 | สูง 1 ❌ | สูง 0 · ปานกลาง 0 ✅ |
| EC-8 ข้อที่ไม่ผ่านรันซ้ำได้ผลเดิม · flaky 0 | ⚠️ | ทั้ง 2 ข้อผ่าน 2 รอบติดกัน · regression flaky 0 ✅ |
| EC-9 BUG-HUNT จับได้ 3/3 | รอ D08 | 3/3 ✅ ([BUG-HUNT.md](BUG-HUNT.md)) |

**สรุปหลังรันซ้ำ:** ผ่านเกณฑ์ออกครบ 9/9 ข้อ (EC-1 ถึง EC-9) จึงส่งมอบได้ในส่วนของการทดสอบโหมดจำลอง

ไฟล์ `test/e2e/test-results/` ที่หัวข้อ 8 อ้างถึงถูกเขียนทับเมื่อรัน regression และไม่ได้ commit เพราะเป็นวิดีโอและ trace ขนาดใหญ่ ข้อความ error ของรอบ D06 อยู่ในหัวข้อ 4 และใน [results.json](evidence/run/results.json)

### 9.1 รันซ้ำรอบ 2 หลังเปลี่ยนวิธีอ่าน commit ของ build-stamp

วันที่ 20 ธันวาคม 2026 `app/web/lib/git-commit.ts` เปลี่ยนให้ build-stamp อ่าน commit จากโฟลเดอร์ `.git` ของ repository ที่ `docker-compose.yml` mount แบบอ่านอย่างเดียว เมื่อไม่ได้ตั้ง `GIT_COMMIT` จึงเปิดด้วย 3 คำสั่งตาม README ได้ commit จริง

- ตรวจด้วย clone ใหม่ของ repository: `cp .env.example .env && docker compose up -d --build` แล้ว `/api/health` ตอบใน 30 วินาที · `build-stamp` แสดง `data-commit` ตรงกับ `git rev-parse --short HEAD` · `tsc --noEmit` ผ่าน
- **Regression ทั้งชุด:** [ผ่าน 65/65](evidence/retest/regression2.log) · ไม่ผ่าน 0 · flaky 0 · 397.0 วินาที เริ่ม 07:42:55 UTC ([results-regression2.json](evidence/retest/results-regression2.json)) · รอบนี้ใช้ app ในพื้นที่ทดสอบซึ่งตั้ง `GIT_COMMIT` ไว้ใน `.env` จึงยืนยันว่าการเปลี่ยนโค้ดไม่ทำให้ข้ออื่นพัง ส่วนเส้นทางอ่านจาก `.git` ยืนยันด้วย clone ใหม่ข้างต้น
