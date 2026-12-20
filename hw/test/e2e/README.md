# CoolerCheck · Playwright E2E (ระยะ D · โหมดจำลอง)

ชุดทดสอบตาม [`../TEST-PLAN.md`](../TEST-PLAN.md) · ทำงานกับเว็บผ่าน UI (`data-testid`) เป็นหลัก · ใช้ `/api/test/*` เฉพาะเตรียมสถานะ (reset · หยุด/เปิด Dispatcher)

## 1. เปิดระบบโหมดจำลอง

```bash
cd /workspace/plans/coolercheck/app
(test -f .env || cp .env.example .env)
WEB_PORT=3430 docker compose -p coolercheck up -d --build
curl -s http://127.0.0.1:3430/api/health     # ต้องได้ {"status":"ok"}
```

ใช้ค่าตาม `.env.example` โดยไม่แก้ (`AI_MODE=mock` · `BUG_MODE=0` · `ENABLE_TEST_API=1` · `TEST_KEY=hw-test-key` · `MOCK_DELAY_MS=200`)

## 2. ติดตั้ง

```bash
cd /workspace/plans/coolercheck/test/e2e
npm i
npx playwright install --with-deps chromium
```

ต้องมี `ffmpeg` ในเครื่อง (ใช้สร้างภาพทดสอบ)

## 3. รัน

```bash
npx playwright test                 # ทั้งชุด
npx playwright test --grep @g1      # กลุ่ม 1 · ข้อขั้นต่ำ 20 ข้อ (npm run test:g1)
npx playwright test --grep @g2      # กลุ่ม 2 (npm run test:g2)
npx playwright test -g 'TC-R1-1 '   # ข้อเดียว (เว้นวรรคท้ายรหัสกันชนกับ TC-R1-10…)
npx playwright test --list          # ดูรายชื่อ test
```

| env | ค่าปริยาย | ใช้ทำอะไร |
|---|---|---|
| `BASE_URL` | `http://127.0.0.1:3430` | URL ของเว็บ |
| `TEST_KEY` | `hw-test-key` | header `X-Test-Key` ของ `/api/test/*` |
| `TEST_PASSWORD` | `Hw-test-pass` | รหัสผ่านบัญชีทดสอบโหมดจำลอง |
| `RESULTS_JSON` | `../evidence/run/results.json` | ที่เขียนผล JSON (ใช้แยกไฟล์ต่อรอบ เช่น BUG_MODE=1) |
| `HEALTH_WAIT_MS` | `120000` | global-setup รอ `/api/health` นานเท่าไร |
| `COMPOSE_PROJECT` | `coolercheck` | ชื่อโปรเจกต์ของ `docker compose -p` (helper `compose()`) |

## 4. ผลที่ได้

| ที่อยู่ | เนื้อหา |
|---|---|
| หน้าจอ | reporter `list` |
| `../evidence/run/results.json` | reporter `json` ของรอบล่าสุด (ผลจริง · มี annotation `row` = แอตทริบิวต์ของ `result-row` ที่ assert) |
| `test-results/<test>/video.webm` | วิดีโอ 960×540 ของทุก test (`video: 'on'`) · ข้อที่เปิดหลายบัญชีมี `page@*.webm` เพิ่มและแนบเป็น attachment `video-<user>-<n>` · trace/screenshot เก็บเฉพาะข้อที่ไม่ผ่าน |
| `fixtures/img/` | ภาพทดสอบที่สร้างใหม่ทุกครั้ง + `MANIFEST.tsv` (ไม่ commit) |

ผลกลุ่ม 1 ของ D05: [`../evidence/run/notes-group1.md`](../evidence/run/notes-group1.md) (20/20 ผ่าน 2 รอบ) · แผนที่ TC → วิดีโอ `../evidence/run/videos-group1.tsv`
GIF (`evidence/gif/TC-<รหัส>.gif`) แปลงจากวิดีโอในบล็อก D07 (ffmpeg 10 fps · กว้าง 960 · ≤ 3 MB · ≤ 20 วินาที)

## 5. โครง

```
test/e2e/
├─ package.json             @playwright/test
├─ playwright.config.ts     baseURL จาก BASE_URL · workers 1 · video on 960x540 · reporter list + json
├─ lib/
│  ├─ env.ts                ค่ากลาง (URL · key · ขนาดวิดีโอ · path)
│  ├─ global-setup.ts       รอ /api/health · สร้าง fixtures ใหม่ · ตรวจขนาด 3 ไฟล์ G2 (Entry Criteria §6)
│  ├─ fixtures.ts           img(name) สร้างภาพจริงตามชื่อไฟล์ใน TEST-DATA.md · payload() · bulk()
│  ├─ helpers.ts            helper ตาม TEST-PLAN §2.1
│  └─ test.ts               test ที่เพิ่ม fixture as(user) (context แยกต่อบัญชี + อัดวิดีโอ)
└─ tests/
   └─ 01-group1.spec.ts     กลุ่ม 1 · 20 ข้อ · @g1
```

### Helper (TEST-PLAN §2.1)

| ชื่อ | ทำอะไร |
|---|---|
| `reset(request)` | `POST /api/test/reset` + `X-Test-Key` → 200 · เรียกใน `beforeEach` ทุกข้อ (ห้ามส่งข้อมูลใน `beforeAll`) |
| `pause(request, p)` | `POST /api/test/dispatcher {"paused": p}` → 200 |
| `login(page, user)` / `loginAs(page, role)` | ล็อกอินผ่าน UI (`login-username` · `login-password` · `login-submit`) แล้วรอ URL ไม่ใช่ `/login` · role = `staffU1` `staffU2` `reviewer` `admin` |
| `as(user)` (fixture ใน `lib/test.ts`) | เปิด context ใหม่ของบัญชีนั้นที่ล็อกอินแล้ว · ปิดและแนบวิดีโอให้ตอนจบข้อ |
| `img(name)` · `payload(name)` · `bulk(names)` | ภาพ JPEG/PNG 640×360 จริงวาดชื่อไฟล์ · ขนาดพอดีของ G2 ตามชื่อ (`_5mb` `_5mbm1` `_5mbp1`) · `*.gif` เป็น GIF จริง · `*_fake.jpg` เป็นไฟล์ข้อความ · `bulk` ใช้ JPEG ก้อนเดียวตั้งชื่อต่างกัน (ข้อมูลจำนวนมาก) |
| `submitUI(page, files, {urgent})` | กรอก `submit-files` (+ `submit-urgent`) แล้ว click `submit-send` · คืน Response ของ `POST /api/submit` · ได้ 201 แล้วเว็บพาไป `/results` เอง |
| `submitUIExpectReject(page, files, {urgent})` | race ระหว่าง `submit-error` แสดง กับถูกพาไป `/results` · คืน `{status, retryAfter, errorText, navigatedToResults}` |
| `submitAPI(page, files, {urgent, expect})` | ส่ง multipart ด้วย cookie ของ page (`page.request`) · คืน `{status, retryAfter, json, text}` · ส่ง 0/31/เกินขนาดได้ · assert เฉพาะเมื่อให้ `expect` |
| `row(page, name)` · `rowById(page, id)` · `readRows(page)` | แถว `result-row` ตาม `data-item` (ชื่อไฟล์รวมนามสกุล) หรือ `data-id` · อ่านแอตทริบิวต์ทุกแถว |
| `waitFinal(page, names, ms=60000)` · `waitFinalIds(page, ids)` | `expect.poll` (ไม่ reload) จนทุกแถวเป็น `OK` `WARN` `ALERT` `INVALID` `ERROR` · ต้องอยู่หน้า `/results` ของบัญชีที่เห็นแถวนั้นก่อน |
| `reportRow(page, unit)` · `upstreamRows(page)` · `readPending(page)` · `waitQueueBelow(page, p)` | รายงาน · upstream · `telemetry-pending` (บัญชีที่เปิด `/telemetry` ได้) |
| `setupDefaultsSeq(page)` | ส่ง 22 ไฟล์ค่าขอบของ TEST-DATA §2 เป็นชุดเดียวผ่าน API |
| `bangkokDate(offset)` · `compose(...args)` | วันที่ไทย `YYYY-MM-DD` · `docker compose -p coolercheck …` ใน `app/` (เช่น `compose('start','mock-ai-1')`) |
| `caption(page, text)` · `highlight(page, selector)` | ป้ายรหัส TC มุมล่างขวา และกรอบแดงรอบแถวที่ assert (เพื่อหลักฐานในวิดีโอ/GIF · ไม่แตะพฤติกรรมเว็บ) |

## 6. ข้อตกลงสำหรับ spec ใหม่ (D06)

- ไฟล์ใหม่ตั้งชื่อ `tests/NN-<หัวข้อ>.spec.ts` (เรียงตามลำดับรันใน TEST-PLAN §9 · ไฟล์ failover ให้ชื่อมาท้ายสุด)
- ชื่อ test ขึ้นต้นด้วยรหัส TC และมี 1 test ต่อ 1 รหัส · tag `{ tag: '@g2' }` · import `test, expect` จาก `../lib/test`
- `test.beforeEach(({request}) => reset(request))` · ข้อที่ `pause(true)` ให้ `pause(false)` ใน `afterEach` · ข้อที่หยุด `mock-ai-1` ให้ `compose('start','mock-ai-1')` ใน `afterEach`
- ข้อที่ไม่ผ่านห้ามแก้ผลที่คาดหวัง · บันทึกสาเหตุ (เว็บผิด / แผนผิด / สคริปต์ผิด) ใน `../evidence/run/notes-group*.md`
- เก็บแต่ละข้อให้สั้น (วิดีโอ ≤ 20 วินาทีเพื่อแปลงเป็น GIF ได้) · ส่วนสร้างข้อมูลจำนวนมากใช้ `submitAPI`/`bulk`

## 7. กลุ่ม 2 (D06) · 45 ข้อ `@g2`

| ไฟล์ | รหัส TC |
|---|---|
| `tests/02-auth-perm.spec.ts` | TC-AUTH-1 · TC-AUTH-2 · TC-PERM-1 … TC-PERM-4 |
| `tests/03-submit-g1-g3.spec.ts` | TC-G1-1 · TC-G1-2 · TC-G2-1 … TC-G2-3 · TC-G3-1 · TC-G3-2 |
| `tests/04-dispatcher-g4-g6.spec.ts` | TC-G4-1 · TC-G4-2 · TC-G5-1 · TC-G5-2 · TC-G6-1 … TC-G6-3 |
| `tests/05-pri-mock.spec.ts` | TC-PRI-3 · TC-MOCK-2 |
| `tests/06-override-report.spec.ts` | TC-G8-1 … TC-G8-3 · TC-G9-1 … TC-G9-5 · TC-G10-1 … TC-G10-3 · TC-G11-1 |
| `tests/07-results-system.spec.ts` | TC-RES-1 · TC-RES-2 · TC-PERF-1 · TC-TEL-1 · TC-LB-1 · TC-BUILD-1 · TC-HEALTH-1 · TC-API-1 · TC-BUGMODE-1 (ส่วน ก) |
| `tests/08-failover.spec.ts` | TC-FO-1 · TC-TEL-2 (หยุด/เปิด `mock-ai-1` · รันท้ายสุด · `afterEach` เปิดคืนและรอจนพร้อม) |

- spec กลุ่ม 2 import `test, expect` จาก `../lib/group2` (ขยาย `lib/test.ts` ด้วย fixture `api(user)` = APIRequestContext ที่ล็อกอินแล้ว ไม่อัดวิดีโอ · ใช้สร้างข้อมูลจำนวนมากตาม §2.3) · ไม่ได้แก้ helper เดิมของ D05
- helper เพิ่มใน `lib/group2.ts`: `submitReq` `submitChunks` `submitOK` `rowsReq` `waitAllFinalReq` `pendingReq` `expectDenied` `openOverride` `submitOverride` `overrideOK` `reportRows` `logLines` (`app/logs/nginx_access.log`) `psql` (container `db`) `waitMockUp` `restoreMockAi1` `note` (annotation ใน results.json)
- ข้อที่ใช้หลายบัญชีไม่มี `video.webm` ของ `page` แต่มี `page@*.webm` ต่อบัญชี และแนบเป็น attachment `video-*` ใน `results.json`
- ตรวจรหัส TC 1:1 กับ TEST-PLAN: `node tools/coverage.mjs ../evidence/run/results.json` → `../evidence/run/coverage.txt`
- รันทดลองให้ใช้ `RESULTS_JSON=.debug/x.json npx playwright test … --output=.debug/out` เพื่อไม่ทับ `results.json` และวิดีโอของรอบจริง
- ผลรอบจริงและข้อที่ไม่ผ่าน: [`../evidence/run/notes-group2.md`](../evidence/run/notes-group2.md)
