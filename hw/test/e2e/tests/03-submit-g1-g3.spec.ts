// กลุ่ม 2 · 4.2 ขนาดชุดและไฟล์ (G1 · G2) + 4.3 ชุดด่วน (G3) · 7 ข้อ · tag @g2 · TEST-PLAN §4.2–4.3
// กรณีคาดว่าถูกปฏิเสธใช้ submitUIExpectReject (ฝั่ง UI) + submitAPI สถานะดิบ (ฝั่ง server) [D03-02]
import fs from 'node:fs';
import { test, expect } from '../lib/group2';
import { caption, highlight, login, pause, readRows, reset, row, rowSelector, submitAPI, submitUIExpectReject, waitFinal } from '../lib/helpers';
import { img, SIZE_FILES } from '../lib/fixtures';
import { note, seqNames, sleep, submitOK } from '../lib/group2';

const tid = (id: string) => `[data-testid="${id}"]`;

/** ไปหน้า /results แล้วนับ result-row (staff1 เห็นเขต U1) */
async function countRows(page: import('@playwright/test').Page): Promise<number> {
  await page.goto('/results');
  return page.locator(tid('result-row')).count();
}

test.describe('กลุ่ม 2 · 4.2–4.3 ขนาดชุด ไฟล์ และชุดด่วน', () => {
  test.beforeEach(async ({ request }) => {
    await reset(request);
  });
  test.afterEach(async ({ request }) => {
    await pause(request, false);
  });

  test('TC-G1-1 ชุด 1 และ 30 ภาพถูกรับ', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G1 · FR-02 · V7' }] }, async ({ page, request }) => {
    test.setTimeout(180_000);
    const one = 'a9_f7_s5.jpg';
    const thirty = seqNames('a9_f7_s5_', 1, 30, 2);
    for (const f of [one, ...thirty]) img(f);
    await pause(request, true);
    await caption(page, 'TC-G1-1 · ชุด 1 ภาพ + ชุด 30 ภาพ → 201 · 31 แถว QUEUED → OK');
    await login(page, 'staff1');
    await submitOK(page, [one]);
    await submitOK(page, thirty);

    await test.step('ก่อนเปิด Dispatcher: 31 แถว QUEUED · U1 · seq ว่าง · attempts 0', async () => {
      await page.goto('/results');
      await expect(page.locator(tid('result-row'))).toHaveCount(31);
      const rows = await readRows(page);
      for (const r of rows) {
        expect.soft(r.status, `${r.item} status`).toBe('QUEUED');
        expect.soft(r.unit, `${r.item} unit`).toBe('U1');
        expect.soft(r.seq, `${r.item} seq`).toBe('');
        expect.soft(r.attempts, `${r.item} attempts`).toBe('0');
      }
      await sleep(800);
    });
    await pause(request, false);
    await waitFinal(page, [one, ...thirty]);
    const rows = await readRows(page);
    expect(rows.length).toBe(31);
    for (const r of rows) expect.soft(r.status, `${r.item}`).toBe('OK');
    note('statuses', Object.fromEntries(rows.map((r) => [r.item, r.status])));
    await sleep(1000);
  });

  test('TC-G1-2 ชุด 31 ภาพ และชุด 0 ภาพถูกปฏิเสธทั้งชุด', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G1 · FR-03 · V7' }] }, async ({ page }) => {
    const x31 = seqNames('a9_f7_s5_x', 1, 31, 2);
    for (const f of x31) img(f);
    await caption(page, 'TC-G1-2 · ชุด 31 ภาพ / 0 ภาพ → ปฏิเสธ · 0 แถว');
    await login(page, 'staff1');
    expect(await countRows(page), 'result-row ก่อนเริ่ม').toBe(0);

    await page.goto('/submit');
    const ui31 = await submitUIExpectReject(page, x31);
    expect(ui31.navigatedToResults, 'UI 31 ภาพต้องไม่ถูกพาไป /results').toBe(false);
    expect(ui31.errorText, 'submit-error (31 ภาพ)').not.toBe('');
    await sleep(800);

    await page.goto('/submit');
    const ui0 = await submitUIExpectReject(page, []);
    expect(ui0.navigatedToResults, 'UI 0 ภาพต้องไม่ถูกพาไป /results').toBe(false);
    expect(ui0.errorText, 'submit-error (0 ภาพ)').not.toBe('');
    await sleep(800);

    const api31 = await submitAPI(page, x31);
    expect(api31.status, `API 31 ภาพ → ${api31.status} ${api31.text.slice(0, 120)}`).toBe(400);
    expect(api31.json?.rule, 'rule (31)').toBe('G1');
    // 0 ภาพ: ส่ง FormData ว่างแบบเดียวกับที่ฟอร์มส่ง (fetch ในหน้า ใช้ cookie ของ staff1)
    const api0 = await page.evaluate(async () => {
      const r = await fetch('/api/submit', { method: 'POST', body: new FormData(), headers: { accept: 'application/json' } });
      return { status: r.status, text: await r.text() };
    });
    expect(api0.status, `API 0 ภาพ → ${api0.status} ${api0.text.slice(0, 120)}`).toBe(400);
    expect(JSON.parse(api0.text).rule, 'rule (0)').toBe('G1');

    expect(await countRows(page), 'result-row หลังปฏิเสธทั้งหมด').toBe(0);
    note('reject', { ui31, ui0, api31: { status: api31.status, json: api31.json }, api0 });
    await sleep(1000);
  });

  test('TC-G2-1 ไฟล์ 5,242,879 และ 5,242,880 ไบต์ และ PNG ถูกรับ', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G2 · FR-02 · V7' }] }, async ({ page }) => {
    const files = ['a9_f7_s5_5mb.jpg', 'a9_f7_s5_5mbm1.jpg', 'a9_f7_s5.png'];
    const sizes = Object.fromEntries(files.map((f) => [f, fs.statSync(img(f)).size]));
    expect(sizes['a9_f7_s5_5mb.jpg']).toBe(5_242_880);
    expect(sizes['a9_f7_s5_5mbm1.jpg']).toBe(5_242_879);
    expect(SIZE_FILES['a9_f7_s5_5mb.jpg']).toBe(5_242_880);
    expect(fs.readFileSync(img('a9_f7_s5.png')).subarray(0, 4).toString('hex')).toBe('89504e47');
    note('sizes', sizes);
    await caption(page, 'TC-G2-1 · 5,242,880 / 5,242,879 ไบต์ + PNG → รับ · OK');
    await login(page, 'staff1');
    await submitOK(page, files);
    await waitFinal(page, files);
    await expect(page.locator(tid('result-row'))).toHaveCount(3);
    for (const f of files) await expect(row(page, f)).toHaveAttribute('data-status', 'OK');
    await highlight(page, tid('result-row'));
    await sleep(1000);
  });

  test('TC-G2-2 ไฟล์ 5,242,881 ไบต์ทำให้ปฏิเสธทั้งชุด', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G2 · FR-03 · V7' }] }, async ({ page }) => {
    const files = ['a9_f7_s5_s1.jpg', 'a9_f7_s5_s2.jpg', 'a9_f7_s5_5mbp1.jpg'];
    expect(fs.statSync(img('a9_f7_s5_5mbp1.jpg')).size).toBe(5_242_881);
    for (const f of files) img(f);
    await caption(page, 'TC-G2-2 · มีไฟล์ 5,242,881 ไบต์ → 400 · 0 แถว');
    await login(page, 'staff1');
    await page.goto('/submit');
    const r = await submitUIExpectReject(page, files);
    expect(r.status, 'HTTP ของ POST /api/submit').toBe(400);
    expect(r.navigatedToResults).toBe(false);
    expect(r.errorText, 'submit-error').not.toBe('');
    expect.soft(r.errorText, 'submit-error ระบุชื่อไฟล์ที่เกิน').toContain('a9_f7_s5_5mbp1.jpg');
    await sleep(1000);
    expect(await countRows(page), 'result-row (ภาพปกติ _s1 _s2 ก็ต้องไม่ถูกบันทึก)').toBe(0);
    note('reject', r);
    await sleep(800);
  });

  test('TC-G2-3 GIF และไฟล์ข้อความนามสกุล .jpg ถูกปฏิเสธทั้งชุด', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G2 · FR-03' }] }, async ({ page }) => {
    const fake = fs.readFileSync(img('a9_f7_s5_fake.jpg')).subarray(0, 4).toString('hex');
    expect(fake.startsWith('ffd8ff') || fake === '89504e47', 'ไฟล์ปลอมต้องไม่มี magic bytes ของ JPEG/PNG').toBe(false);
    expect(fs.readFileSync(img('a9_f7_s5.gif')).subarray(0, 3).toString()).toBe('GIF');
    await caption(page, 'TC-G2-3 · GIF / ไฟล์ข้อความ .jpg → 400 · 0 แถว');
    await login(page, 'staff1');
    const out: unknown[] = [];
    for (const files of [
      ['a9_f7_s5_g1.jpg', 'a9_f7_s5.gif'],
      ['a9_f7_s5_g2.jpg', 'a9_f7_s5_fake.jpg'],
    ]) {
      await page.goto('/submit');
      const r = await submitUIExpectReject(page, files);
      expect(r.status, `${files.join(' + ')} → HTTP`).toBe(400);
      expect(r.navigatedToResults).toBe(false);
      expect(r.errorText, 'submit-error').not.toBe('');
      out.push({ files, ...r });
      await sleep(900);
    }
    expect(await countRows(page), 'result-row').toBe(0);
    note('reject', out);
    await sleep(800);
  });

  test('TC-G3-1 ชุดด่วน 4 และ 5 ภาพถูกรับ · data-urgent="true" ทุกแถว', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G3 · FR-04 · V8' }] }, async ({ page }) => {
    const q4 = seqNames('a9_f7_s5_q', 1, 4);
    const u5 = seqNames('a9_f7_s5_u', 1, 5);
    const nrm = 'a9_f7_s5_nrm.jpg';
    await caption(page, 'TC-G3-1 · ด่วน 4 + ด่วน 5 → รับ · urgent=true · ปกติ 1 → false');
    await login(page, 'staff1');
    await submitOK(page, q4, { urgent: true });
    await submitOK(page, u5, { urgent: true });
    await submitOK(page, [nrm]);
    await waitFinal(page, [...q4, ...u5, nrm]);
    await expect(page.locator(tid('result-row'))).toHaveCount(10);
    for (const f of [...q4, ...u5]) {
      await expect.soft(row(page, f), `${f} urgent`).toHaveAttribute('data-urgent', 'true');
      await expect.soft(row(page, f), `${f} status`).toHaveAttribute('data-status', 'OK');
    }
    await expect(row(page, nrm)).toHaveAttribute('data-urgent', 'false');
    await expect(row(page, nrm)).toHaveAttribute('data-status', 'OK');
    await highlight(page, rowSelector(nrm));
    note('rows', (await readRows(page)).map((r) => `${r.item}|${r.urgent}|${r.status}`));
    await sleep(1000);
  });

  test('TC-G3-2 ชุดด่วน 6 ภาพถูกปฏิเสธทั้งชุด', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G3 · FR-03 · FR-04 · V8' }] }, async ({ page }) => {
    const v6 = seqNames('a9_f7_s5_v', 1, 6);
    await caption(page, 'TC-G3-2 · ชุดด่วน 6 ภาพ → 400 (G3) · 0 แถว');
    await login(page, 'staff1');
    await page.goto('/submit');
    const ui = await submitUIExpectReject(page, v6, { urgent: true });
    expect(ui.status, 'HTTP (UI)').toBe(400);
    expect(ui.navigatedToResults).toBe(false);
    expect(ui.errorText, 'submit-error').not.toBe('');
    await sleep(900);
    expect(await countRows(page), 'result-row หลัง UI').toBe(0);
    const api = await submitAPI(page, v6, { urgent: true });
    expect(api.status, `API → ${api.status} ${api.text.slice(0, 120)}`).toBe(400);
    expect(api.json?.rule).toBe('G3');
    expect(await countRows(page), 'result-row หลัง API').toBe(0);
    note('reject', { ui, api: { status: api.status, json: api.json } });
    await sleep(800);
  });
});
