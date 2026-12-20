// กลุ่ม 2 · 4.7 ลำดับสถานะและ MOCK เพิ่มเติม (FR-06 · FR-14 · BR-G7) · 2 ข้อ · tag @g2 · TEST-PLAN §4.7
import { test, expect } from '../lib/group2';
import { caption, highlight, login, reset, row, rowSelector, waitFinal } from '../lib/helpers';
import { attrs, note, sleep, submitOK } from '../lib/group2';

test.describe('กลุ่ม 2 · 4.7 G7 และ MOCK เพิ่มเติม', () => {
  test.beforeEach(async ({ request }) => {
    await reset(request);
  });

  test('TC-PRI-3 R1 ALERT ชนะ R3 WARN (N = 3 ไม่เข้า R3 · N = 2 เข้า R3 แต่ยัง ALERT)', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G7 · BR-R1 · FR-06 · V6' }] }, async ({ page }) => {
    const A = 'a3_f3_s3_p.jpg';
    const B = 'a4_f3_s2.jpg';
    await caption(page, 'TC-PRI-3 · a3_f3_s3_p → ALERT · a4_f3_s2 (R1+R3) → ALERT ไม่ใช่ WARN');
    await login(page, 'staff1');
    await submitOK(page, [A, B]);
    await waitFinal(page, [A, B]);
    await expect(row(page, A)).toHaveAttribute('data-status', 'ALERT');
    await expect(row(page, A)).toHaveAttribute('data-attempts', '1');
    await expect(row(page, B)).toHaveAttribute('data-status', 'ALERT');
    await highlight(page, rowSelector(B));
    note('rows', { [A]: await attrs(row(page, A)), [B]: await attrs(row(page, B)) });
    await sleep(1200);
  });

  test('TC-MOCK-2 ชื่อไฟล์มีข้อความต่อท้ายยังอ่านจำนวนได้ และแสดงจำนวน 3 ยี่ห้อ', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-14 · FR-06 · FR-08' }] }, async ({ page }) => {
    const A = 'a9_f7_s5_a.jpg';
    const B = 'a12_f12_s0_b.png';
    await caption(page, 'TC-MOCK-2 · a9_f7_s5_a → OK 9/7/5 · a12_f12_s0_b.png → ALERT 12/12/0');
    await login(page, 'staff1');
    await submitOK(page, [A, B]);
    await waitFinal(page, [A, B]);
    const ra = row(page, A);
    await expect(ra).toHaveAttribute('data-status', 'OK');
    await expect(ra).toHaveAttribute('data-cola', '9');
    await expect(ra).toHaveAttribute('data-fanta', '7');
    await expect(ra).toHaveAttribute('data-sprite', '5');
    await expect(ra.locator('[data-testid="result-cola"]')).toHaveText('9');
    await expect(ra.locator('[data-testid="result-fanta"]')).toHaveText('7');
    await expect(ra.locator('[data-testid="result-sprite"]')).toHaveText('5');
    const rb = row(page, B);
    await expect(rb).toHaveAttribute('data-status', 'ALERT');
    await expect(rb).toHaveAttribute('data-cola', '12');
    await expect(rb).toHaveAttribute('data-fanta', '12');
    await expect(rb).toHaveAttribute('data-sprite', '0');
    await highlight(page, rowSelector(A));
    note('rows', { [A]: await attrs(ra), [B]: await attrs(rb) });
    await sleep(1200);
  });
});
