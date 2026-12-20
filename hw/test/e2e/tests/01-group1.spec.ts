// กลุ่ม 1 · ข้อขั้นต่ำของโจทย์ (หัวข้อ 9) · 20 ข้อ · tag @g1 · TEST-PLAN §3
// ขั้นตอนมาตรฐาน (ทุกข้อ):
//   reset() → login staff1 → submitUI([ไฟล์ของข้อนั้น 1 ไฟล์]) คาด 201 และ submit-error ไม่แสดง
//   → /results (เว็บพาไปเองหลัง 201 · ไม่ reload) → waitFinal → assert แอตทริบิวต์ของ row(ไฟล์)
// ผลที่คาดหวังร่วม: 1 แถว · data-unit=U1 · data-urgent=false · data-attempts=1 · data-seq / data-upstream /
//   data-request-id ไม่ว่าง · data-original-status = data-status
import { test, expect } from '../lib/test';
import { caption, highlight, login, reset, row, rowSelector, submitUI, waitFinal, type FinalStatus } from '../lib/helpers';

type Case = {
  id: string;
  ref: string;
  what: string;
  file: string;
  T: number;
  N: number;
  status: FinalStatus;
  /** TC-MOCK-1: ต้องแสดงจำนวนแต่ละยี่ห้อ [cola, fanta, sprite] (D03-07) */
  counts?: [number, number, number];
};

// ตาราง §3 ของ TEST-PLAN.md (= TEST-DATA §2) · ห้ามแก้ผลที่คาดหวังเพื่อให้ผ่าน
const CASES: Case[] = [
  { id: 'TC-R1-1', ref: 'FR-06 · BR-R1 · V2', what: 'R1 T = 10 ต่ำกว่าเส้น', file: 'a3_f3_s3.jpg', T: 9, N: 3, status: 'ALERT' },
  { id: 'TC-R1-2', ref: 'FR-06 · BR-R1 · V2', what: 'R1 T = 10 เท่ากับเส้น', file: 'a4_f3_s3.jpg', T: 10, N: 3, status: 'WARN' },
  { id: 'TC-R1-3', ref: 'FR-06 · BR-R1 · V2', what: 'R1 T = 10 สูงกว่าเส้น', file: 'a5_f3_s3.jpg', T: 11, N: 3, status: 'WARN' },
  { id: 'TC-R1-4', ref: 'FR-06 · BR-R1 · V2', what: 'R1 T = 20 ต่ำกว่าเส้น', file: 'a7_f6_s6.jpg', T: 19, N: 6, status: 'WARN' },
  { id: 'TC-R1-5', ref: 'FR-06 · BR-R1 · V2 · V1', what: 'R1 T = 20 เท่ากับเส้น', file: 'a8_f6_s6.jpg', T: 20, N: 6, status: 'OK' },
  { id: 'TC-R1-6', ref: 'FR-06 · BR-R1 · V2', what: 'R1 T = 20 สูงกว่าเส้น', file: 'a9_f6_s6.jpg', T: 21, N: 6, status: 'OK' },
  { id: 'TC-R2-1', ref: 'FR-06 · BR-R2 · V3', what: 'R2 N = 0', file: 'a12_f12_s0.jpg', T: 24, N: 0, status: 'ALERT' },
  { id: 'TC-R3-1', ref: 'FR-06 · BR-R3 · BR-R2 · V3 · V4', what: 'R3 N = 1', file: 'a12_f12_s1.jpg', T: 25, N: 1, status: 'WARN' },
  { id: 'TC-R3-2', ref: 'FR-06 · BR-R3 · V3 · V4', what: 'R3 N = 2 ต่ำกว่าเส้น N = 3', file: 'a12_f12_s2.jpg', T: 26, N: 2, status: 'WARN' },
  { id: 'TC-R3-3', ref: 'FR-06 · BR-R3 · V4', what: 'R3 N = 3 เท่ากับเส้น', file: 'a12_f12_s3.jpg', T: 27, N: 3, status: 'OK' },
  { id: 'TC-R3-4', ref: 'FR-06 · BR-R3 · V4', what: 'R3 N = 4 สูงกว่าเส้น', file: 'a12_f12_s4.jpg', T: 28, N: 4, status: 'OK' },
  { id: 'TC-R4-1', ref: 'FR-06 · BR-R4 · BR-G7 · V5', what: 'R4 T = 0', file: 'a0_f0_s0.jpg', T: 0, N: 0, status: 'INVALID' },
  { id: 'TC-R4-2', ref: 'FR-06 · BR-R4 · BR-R1 · BR-R2 · V5', what: 'R4 T = 1', file: 'a1_f0_s0.jpg', T: 1, N: 0, status: 'ALERT' },
  { id: 'TC-R4-3', ref: 'FR-06 · BR-R4 · BR-R1 · BR-R2 · V5', what: 'R4 T = 2', file: 'a1_f1_s0.jpg', T: 2, N: 0, status: 'ALERT' },
  { id: 'TC-R4-4', ref: 'FR-06 · BR-R4 · V5', what: 'R4 T = 45 ต่ำกว่าเส้น', file: 'a20_f18_s6.jpg', T: 44, N: 6, status: 'OK' },
  { id: 'TC-R4-5', ref: 'FR-06 · BR-R4 · V5', what: 'R4 T = 45 เท่ากับเส้น', file: 'a20_f19_s6.jpg', T: 45, N: 6, status: 'OK' },
  { id: 'TC-R4-6', ref: 'FR-06 · BR-R4 · V5', what: 'R4 T = 45 สูงกว่าเส้น', file: 'a20_f20_s6.jpg', T: 46, N: 6, status: 'INVALID' },
  { id: 'TC-PRI-1', ref: 'FR-06 · BR-G7 · V6', what: 'G7 R2 + R4 → INVALID ไม่ใช่ ALERT', file: 'a0_f0_s0_p.jpg', T: 0, N: 0, status: 'INVALID' },
  { id: 'TC-PRI-2', ref: 'FR-06 · BR-G7 · V6', what: 'G7 R3 + R4 → INVALID ไม่ใช่ WARN', file: 'a30_f15_s1.jpg', T: 46, N: 1, status: 'INVALID' },
  {
    id: 'TC-MOCK-1',
    ref: 'FR-14 · FR-06 · BR-R1',
    what: 'ชื่อไม่ตรงรูปแบบ → a8_f8_s8 และแสดงจำนวน 3 ยี่ห้อ',
    file: 'cooler.jpg',
    T: 24,
    N: 8,
    status: 'OK',
    counts: [8, 8, 8],
  },
];

test.describe('กลุ่ม 1 · ข้อขั้นต่ำ R1–R4 · G7 · MOCK', () => {
  test.beforeEach(async ({ request }) => {
    await reset(request); // reset ก่อนทุกข้อ · ไม่ส่งข้อมูลใน beforeAll (D03-01)
  });

  for (const c of CASES) {
    test(
      `${c.id} ${c.what} · ${c.file} (T ${c.T} · N ${c.N}) → ${c.status}`,
      { tag: '@g1', annotation: [{ type: 'ref', description: c.ref }] },
      async ({ page }) => {
        await caption(page, `${c.id} · ${c.file} · T ${c.T} · N ${c.N} · คาด ${c.status}`);

        await test.step('1. login staff1', async () => {
          await login(page, 'staff1');
        });

        await test.step(`2. submitUI [${c.file}] → 201`, async () => {
          const resp = await submitUI(page, [c.file]);
          expect(resp.status(), `POST /api/submit → ${resp.status()}`).toBe(201);
          await page.waitForURL('**/results'); // เว็บพาไป /results เองหลังส่งสำเร็จ (ไม่ reload ระหว่างรอ)
          await expect(page.locator('[data-testid="submit-error"]')).toBeHidden();
        });

        await test.step('3. /results → waitFinal (≤ 60 วินาที)', async () => {
          await waitFinal(page, [c.file]);
        });

        await test.step(`4. assert row(${c.file})`, async () => {
          const r = row(page, c.file);
          await expect(r, 'result-row ของไฟล์นี้ต้องมี 1 แถว').toHaveCount(1);
          await highlight(page, rowSelector(c.file));
          await expect(r, 'data-status').toHaveAttribute('data-status', c.status);

          const a = await r.evaluate((e) =>
            Object.fromEntries([...e.attributes].filter((x) => x.name.startsWith('data-')).map((x) => [x.name, x.value])),
          );
          test.info().annotations.push({ type: 'row', description: JSON.stringify(a) });
          expect.soft(a['data-unit'], 'data-unit').toBe('U1');
          expect.soft(a['data-urgent'], 'data-urgent').toBe('false');
          expect.soft(a['data-attempts'], 'data-attempts').toBe('1');
          expect.soft(a['data-seq'], 'data-seq ไม่ว่าง').toMatch(/^\d+$/);
          expect.soft(a['data-upstream'], 'data-upstream ไม่ว่าง').toMatch(/\S/);
          expect.soft(a['data-request-id'], 'data-request-id ไม่ว่าง').toMatch(/\S/);
          expect.soft(a['data-original-status'], 'data-original-status = data-status').toBe(a['data-status']);
          if (c.counts) {
            const [cola, fanta, sprite] = c.counts.map(String);
            expect(a['data-cola'], 'data-cola (ต้องมีแอตทริบิวต์ · FR-14)').toBe(cola);
            expect(a['data-fanta'], 'data-fanta').toBe(fanta);
            expect(a['data-sprite'], 'data-sprite').toBe(sprite);
          }
        });

        await page.waitForTimeout(1500); // ค้างภาพผลไว้ท้ายวิดีโอสำหรับ GIF
      },
    );
  }
});
