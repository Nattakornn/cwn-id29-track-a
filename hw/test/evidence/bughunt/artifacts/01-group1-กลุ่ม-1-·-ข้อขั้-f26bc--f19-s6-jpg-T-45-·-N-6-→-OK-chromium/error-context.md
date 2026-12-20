# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 01-group1.spec.ts >> กลุ่ม 1 · ข้อขั้นต่ำ R1–R4 · G7 · MOCK >> TC-R4-5 R4 T = 45 เท่ากับเส้น · a20_f19_s6.jpg (T 45 · N 6) → OK
- Location: tests/01-group1.spec.ts:61:5

# Error details

```
Error: data-status

expect(locator).toHaveAttribute(expected) failed

Locator:  locator('[data-testid="result-row"][data-item="a20_f19_s6.jpg"]')
Expected: "OK"
Received: "INVALID"
Timeout:  10000ms

Call log:
  - data-status locator('[data-testid="result-row"][data-item="a20_f19_s6.jpg"]') with timeout 10000ms
  - waiting for locator('[data-testid="result-row"][data-item="a20_f19_s6.jpg"]')
    24 × locator resolved to <tr data-id="1" data-seq="1" data-unit="U1" data-cola="20" data-fanta="19" data-sprite="6" data-attempts="1" data-urgent="false" data-status="INVALID" data-testid="result-row" data-item="a20_f19_s6.jpg" data-original-status="INVALID" data-upstream="172.20.0.4:8201" data-request-id="aa5e1b3b678426382c01e1ea8759cf87">…</tr>
       - unexpected value "INVALID"

```

```yaml
- row "a20_f19_s6.jpg U1 เขตเหนือ INVALID · ภาพใช้ไม่ได้ 20 19 6 1 1 172.20.0.4:8201 20/12/69 08:41:13":
  - cell "a20_f19_s6.jpg"
  - cell "U1 เขตเหนือ"
  - cell "INVALID · ภาพใช้ไม่ได้"
  - cell "20"
  - cell "19"
  - cell "6"
  - cell "1"
  - cell "1"
  - cell "172.20.0.4:8201"
  - cell "20/12/69 08:41:13"
```

# Test source

```ts
  1   | // กลุ่ม 1 · ข้อขั้นต่ำของโจทย์ (หัวข้อ 9) · 20 ข้อ · tag @g1 · TEST-PLAN §3
  2   | // ขั้นตอนมาตรฐาน (ทุกข้อ):
  3   | //   reset() → login staff1 → submitUI([ไฟล์ของข้อนั้น 1 ไฟล์]) คาด 201 และ submit-error ไม่แสดง
  4   | //   → /results (เว็บพาไปเองหลัง 201 · ไม่ reload) → waitFinal → assert แอตทริบิวต์ของ row(ไฟล์)
  5   | // ผลที่คาดหวังร่วม: 1 แถว · data-unit=U1 · data-urgent=false · data-attempts=1 · data-seq / data-upstream /
  6   | //   data-request-id ไม่ว่าง · data-original-status = data-status
  7   | import { test, expect } from '../lib/test';
  8   | import { caption, highlight, login, reset, row, rowSelector, submitUI, waitFinal, type FinalStatus } from '../lib/helpers';
  9   | 
  10  | type Case = {
  11  |   id: string;
  12  |   ref: string;
  13  |   what: string;
  14  |   file: string;
  15  |   T: number;
  16  |   N: number;
  17  |   status: FinalStatus;
  18  |   /** TC-MOCK-1: ต้องแสดงจำนวนแต่ละยี่ห้อ [cola, fanta, sprite] (D03-07) */
  19  |   counts?: [number, number, number];
  20  | };
  21  | 
  22  | // ตาราง §3 ของ TEST-PLAN.md (= TEST-DATA §2) · ห้ามแก้ผลที่คาดหวังเพื่อให้ผ่าน
  23  | const CASES: Case[] = [
  24  |   { id: 'TC-R1-1', ref: 'FR-06 · BR-R1 · V2', what: 'R1 T = 10 ต่ำกว่าเส้น', file: 'a3_f3_s3.jpg', T: 9, N: 3, status: 'ALERT' },
  25  |   { id: 'TC-R1-2', ref: 'FR-06 · BR-R1 · V2', what: 'R1 T = 10 เท่ากับเส้น', file: 'a4_f3_s3.jpg', T: 10, N: 3, status: 'WARN' },
  26  |   { id: 'TC-R1-3', ref: 'FR-06 · BR-R1 · V2', what: 'R1 T = 10 สูงกว่าเส้น', file: 'a5_f3_s3.jpg', T: 11, N: 3, status: 'WARN' },
  27  |   { id: 'TC-R1-4', ref: 'FR-06 · BR-R1 · V2', what: 'R1 T = 20 ต่ำกว่าเส้น', file: 'a7_f6_s6.jpg', T: 19, N: 6, status: 'WARN' },
  28  |   { id: 'TC-R1-5', ref: 'FR-06 · BR-R1 · V2 · V1', what: 'R1 T = 20 เท่ากับเส้น', file: 'a8_f6_s6.jpg', T: 20, N: 6, status: 'OK' },
  29  |   { id: 'TC-R1-6', ref: 'FR-06 · BR-R1 · V2', what: 'R1 T = 20 สูงกว่าเส้น', file: 'a9_f6_s6.jpg', T: 21, N: 6, status: 'OK' },
  30  |   { id: 'TC-R2-1', ref: 'FR-06 · BR-R2 · V3', what: 'R2 N = 0', file: 'a12_f12_s0.jpg', T: 24, N: 0, status: 'ALERT' },
  31  |   { id: 'TC-R3-1', ref: 'FR-06 · BR-R3 · BR-R2 · V3 · V4', what: 'R3 N = 1', file: 'a12_f12_s1.jpg', T: 25, N: 1, status: 'WARN' },
  32  |   { id: 'TC-R3-2', ref: 'FR-06 · BR-R3 · V3 · V4', what: 'R3 N = 2 ต่ำกว่าเส้น N = 3', file: 'a12_f12_s2.jpg', T: 26, N: 2, status: 'WARN' },
  33  |   { id: 'TC-R3-3', ref: 'FR-06 · BR-R3 · V4', what: 'R3 N = 3 เท่ากับเส้น', file: 'a12_f12_s3.jpg', T: 27, N: 3, status: 'OK' },
  34  |   { id: 'TC-R3-4', ref: 'FR-06 · BR-R3 · V4', what: 'R3 N = 4 สูงกว่าเส้น', file: 'a12_f12_s4.jpg', T: 28, N: 4, status: 'OK' },
  35  |   { id: 'TC-R4-1', ref: 'FR-06 · BR-R4 · BR-G7 · V5', what: 'R4 T = 0', file: 'a0_f0_s0.jpg', T: 0, N: 0, status: 'INVALID' },
  36  |   { id: 'TC-R4-2', ref: 'FR-06 · BR-R4 · BR-R1 · BR-R2 · V5', what: 'R4 T = 1', file: 'a1_f0_s0.jpg', T: 1, N: 0, status: 'ALERT' },
  37  |   { id: 'TC-R4-3', ref: 'FR-06 · BR-R4 · BR-R1 · BR-R2 · V5', what: 'R4 T = 2', file: 'a1_f1_s0.jpg', T: 2, N: 0, status: 'ALERT' },
  38  |   { id: 'TC-R4-4', ref: 'FR-06 · BR-R4 · V5', what: 'R4 T = 45 ต่ำกว่าเส้น', file: 'a20_f18_s6.jpg', T: 44, N: 6, status: 'OK' },
  39  |   { id: 'TC-R4-5', ref: 'FR-06 · BR-R4 · V5', what: 'R4 T = 45 เท่ากับเส้น', file: 'a20_f19_s6.jpg', T: 45, N: 6, status: 'OK' },
  40  |   { id: 'TC-R4-6', ref: 'FR-06 · BR-R4 · V5', what: 'R4 T = 45 สูงกว่าเส้น', file: 'a20_f20_s6.jpg', T: 46, N: 6, status: 'INVALID' },
  41  |   { id: 'TC-PRI-1', ref: 'FR-06 · BR-G7 · V6', what: 'G7 R2 + R4 → INVALID ไม่ใช่ ALERT', file: 'a0_f0_s0_p.jpg', T: 0, N: 0, status: 'INVALID' },
  42  |   { id: 'TC-PRI-2', ref: 'FR-06 · BR-G7 · V6', what: 'G7 R3 + R4 → INVALID ไม่ใช่ WARN', file: 'a30_f15_s1.jpg', T: 46, N: 1, status: 'INVALID' },
  43  |   {
  44  |     id: 'TC-MOCK-1',
  45  |     ref: 'FR-14 · FR-06 · BR-R1',
  46  |     what: 'ชื่อไม่ตรงรูปแบบ → a8_f8_s8 และแสดงจำนวน 3 ยี่ห้อ',
  47  |     file: 'cooler.jpg',
  48  |     T: 24,
  49  |     N: 8,
  50  |     status: 'OK',
  51  |     counts: [8, 8, 8],
  52  |   },
  53  | ];
  54  | 
  55  | test.describe('กลุ่ม 1 · ข้อขั้นต่ำ R1–R4 · G7 · MOCK', () => {
  56  |   test.beforeEach(async ({ request }) => {
  57  |     await reset(request); // reset ก่อนทุกข้อ · ไม่ส่งข้อมูลใน beforeAll (D03-01)
  58  |   });
  59  | 
  60  |   for (const c of CASES) {
  61  |     test(
  62  |       `${c.id} ${c.what} · ${c.file} (T ${c.T} · N ${c.N}) → ${c.status}`,
  63  |       { tag: '@g1', annotation: [{ type: 'ref', description: c.ref }] },
  64  |       async ({ page }) => {
  65  |         await caption(page, `${c.id} · ${c.file} · T ${c.T} · N ${c.N} · คาด ${c.status}`);
  66  | 
  67  |         await test.step('1. login staff1', async () => {
  68  |           await login(page, 'staff1');
  69  |         });
  70  | 
  71  |         await test.step(`2. submitUI [${c.file}] → 201`, async () => {
  72  |           const resp = await submitUI(page, [c.file]);
  73  |           expect(resp.status(), `POST /api/submit → ${resp.status()}`).toBe(201);
  74  |           await page.waitForURL('**/results'); // เว็บพาไป /results เองหลังส่งสำเร็จ (ไม่ reload ระหว่างรอ)
  75  |           await expect(page.locator('[data-testid="submit-error"]')).toBeHidden();
  76  |         });
  77  | 
  78  |         await test.step('3. /results → waitFinal (≤ 60 วินาที)', async () => {
  79  |           await waitFinal(page, [c.file]);
  80  |         });
  81  | 
  82  |         await test.step(`4. assert row(${c.file})`, async () => {
  83  |           const r = row(page, c.file);
  84  |           await expect(r, 'result-row ของไฟล์นี้ต้องมี 1 แถว').toHaveCount(1);
  85  |           await highlight(page, rowSelector(c.file));
> 86  |           await expect(r, 'data-status').toHaveAttribute('data-status', c.status);
      |                                          ^ Error: data-status
  87  | 
  88  |           const a = await r.evaluate((e) =>
  89  |             Object.fromEntries([...e.attributes].filter((x) => x.name.startsWith('data-')).map((x) => [x.name, x.value])),
  90  |           );
  91  |           test.info().annotations.push({ type: 'row', description: JSON.stringify(a) });
  92  |           expect.soft(a['data-unit'], 'data-unit').toBe('U1');
  93  |           expect.soft(a['data-urgent'], 'data-urgent').toBe('false');
  94  |           expect.soft(a['data-attempts'], 'data-attempts').toBe('1');
  95  |           expect.soft(a['data-seq'], 'data-seq ไม่ว่าง').toMatch(/^\d+$/);
  96  |           expect.soft(a['data-upstream'], 'data-upstream ไม่ว่าง').toMatch(/\S/);
  97  |           expect.soft(a['data-request-id'], 'data-request-id ไม่ว่าง').toMatch(/\S/);
  98  |           expect.soft(a['data-original-status'], 'data-original-status = data-status').toBe(a['data-status']);
  99  |           if (c.counts) {
  100 |             const [cola, fanta, sprite] = c.counts.map(String);
  101 |             expect(a['data-cola'], 'data-cola (ต้องมีแอตทริบิวต์ · FR-14)').toBe(cola);
  102 |             expect(a['data-fanta'], 'data-fanta').toBe(fanta);
  103 |             expect(a['data-sprite'], 'data-sprite').toBe(sprite);
  104 |           }
  105 |         });
  106 | 
  107 |         await page.waitForTimeout(1500); // ค้างภาพผลไว้ท้ายวิดีโอสำหรับ GIF
  108 |       },
  109 |     );
  110 |   }
  111 | });
  112 | 
```