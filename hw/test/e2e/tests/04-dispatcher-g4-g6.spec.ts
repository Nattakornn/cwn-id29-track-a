// กลุ่ม 2 · 4.4 ลำดับหยิบ 4:1 (G4) · 4.5 ลองซ้ำ (G5) · 4.6 เพดานคิว 429 (G6) · 7 ข้อ · tag @g2 · TEST-PLAN §4.4–4.6
// ข้อมูลจำนวนมาก (G6) สร้างด้วย API ของบัญชีนั้น (ไม่อัดวิดีโอ) · ขั้นตอนหลักทำผ่าน UI
import { test, expect } from '../lib/group2';
import { caption, highlight, login, pause, readRows, reset, row, rowById, rowSelector, submitUI, waitFinal, waitFinalIds } from '../lib/helpers';
import { bulk } from '../lib/fixtures';
import {
  byItem,
  logLines,
  note,
  pendingReq,
  rowsReq,
  seqNames,
  sleep,
  submitChunks,
  submitOK,
  submitReq,
  waitAllFinalReq,
} from '../lib/group2';

const tid = (id: string) => `[data-testid="${id}"]`;
type Rows = Record<string, string>[];
const bySeq = (rows: Rows) => [...rows].sort((a, b) => Number(a.seq) - Number(b.seq));

/** สร้าง P = staff1 30 × 6 (180) + staff2 n2 ภาพปกติที่ค้างในคิว (Dispatcher หยุดอยู่) */
async function fillQueue(api: (u: 'staff1' | 'staff2') => Promise<import('@playwright/test').APIRequestContext>, n2: number) {
  const s1 = await api('staff1');
  const names1: string[] = [];
  for (let b = 1; b <= 6; b++) names1.push(...seqNames(`a9_f7_s5_q${b}_`, 1, 30, 2));
  await submitChunks(s1, bulk(names1));
  const s2 = await api('staff2');
  await submitReq(s2, bulk(seqNames('a9_f7_s5_q7_', 1, n2, 2)), { expect: 201 });
}

test.describe('กลุ่ม 2 · 4.4–4.6 Dispatcher G4 · G5 · G6', () => {
  test.beforeEach(async ({ request }) => {
    await reset(request);
  });
  test.afterEach(async ({ request }) => {
    await pause(request, false);
  });

  test('TC-G4-1 ปกติ 10 + ด่วน 5 + ด่วน 5 → ไม่มีด่วนติดกันเกิน 4 ขณะมีปกติรอ', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G4 · FR-05 · FR-04 · FR-15 · V9' }] }, async ({ as, request }) => {
    test.setTimeout(180_000);
    const N = seqNames('a9_f7_s5_n', 1, 10, 2);
    const UA = seqNames('a9_f7_s5_ua', 1, 5);
    const UB = seqNames('a9_f7_s5_ub', 1, 5);
    await pause(request, true);
    const s1 = await as('staff1');
    await caption(s1, 'TC-G4-1 · staff1 ปกติ 10 แล้วด่วน 5');
    await submitOK(s1, N);
    await submitOK(s1, UA, { urgent: true });
    const s2 = await as('staff2');
    await caption(s2, 'TC-G4-1 · staff2 ด่วน 5');
    await submitOK(s2, UB, { urgent: true });

    const rv = await as('reviewer1');
    await caption(rv, 'TC-G4-1 · คาดลำดับ UUUUNUUUUNUUNNNNNNNN');
    await rv.goto('/results');
    await expect(rv.locator(tid('result-row'))).toHaveCount(20);
    for (const r of await readRows(rv)) expect.soft(r.seq, `${r.item} seq ก่อนเปิด`).toBe('');
    await pause(request, false);
    await waitFinal(rv, [...N, ...UA, ...UB]);

    const sorted = bySeq(await readRows(rv));
    const seqs = sorted.map((r) => Number(r.seq));
    const pattern = sorted.map((r) => (r.urgent === 'true' ? 'U' : 'N')).join('');
    note('order', sorted.map((r) => `${r.seq}:${r.item}`));
    note('pattern', pattern);
    expect(seqs, 'data-seq = 1…20 ไม่ซ้ำ ไม่ข้าม').toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    // ไม่มีด่วนติดกัน > 4 ก่อนปกติตัวสุดท้ายถูกหยิบ
    const lastN = pattern.lastIndexOf('N');
    const runs = pattern.slice(0, lastN).match(/U+/g) ?? [];
    expect(Math.max(0, ...runs.map((s) => s.length)), 'ด่วนติดกันมากที่สุดขณะมีปกติรอ').toBeLessThanOrEqual(4);
    const seqOf = (f: string) => Number(sorted.find((r) => r.item === f)?.seq);
    for (const u of [...UA, ...UB]) expect.soft(seqOf(u), `${u} < n03`).toBeLessThan(seqOf('a9_f7_s5_n03.jpg'));
    expect([...UA, ...UB].map(seqOf), 'ด่วนเรียงตามเวลารับ ua1…ua5 ub1…ub5').toEqual([...[...UA, ...UB].map(seqOf)].sort((a, b) => a - b));
    expect(N.map(seqOf), 'ปกติเรียง n01…n10').toEqual([...N.map(seqOf)].sort((a, b) => a - b));
    expect(pattern, 'รูปแบบที่คาด').toBe('UUUUNUUUUNUUNNNNNNNN');
    await highlight(rv, '[data-testid="result-row"][data-urgent="false"]');
    await sleep(1200);
  });

  test('TC-G4-2 ไม่มีปกติรอ → ด่วนติดกันได้มากกว่า 4', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G4 · FR-05' }] }, async ({ as, request }) => {
    const UX = seqNames('a9_f7_s5_ux', 1, 5);
    const UY = seqNames('a9_f7_s5_uy', 1, 3);
    await pause(request, true);
    const s1 = await as('staff1');
    await caption(s1, 'TC-G4-2 · staff1 ด่วน 5');
    await submitOK(s1, UX, { urgent: true });
    const s2 = await as('staff2');
    await caption(s2, 'TC-G4-2 · staff2 ด่วน 3');
    await submitOK(s2, UY, { urgent: true });
    const rv = await as('reviewer1');
    await caption(rv, 'TC-G4-2 · ไม่มีปกติรอ → seq 1–8 เป็นด่วนติดกัน');
    await rv.goto('/results');
    await expect(rv.locator(tid('result-row'))).toHaveCount(8);
    await pause(request, false);
    await waitFinal(rv, [...UX, ...UY]);
    const sorted = bySeq(await readRows(rv));
    note('order', sorted.map((r) => `${r.seq}:${r.item}:${r.status}`));
    expect(sorted.map((r) => Number(r.seq))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(sorted.every((r) => r.urgent === 'true'), 'seq 1–8 เป็นด่วนทั้งหมด').toBe(true);
    expect(sorted.map((r) => r.item), 'เรียงตามเวลารับ').toEqual([...UX, ...UY]);
    for (const r of sorted) expect.soft(r.status, r.item).toBe('OK');
    await sleep(1200);
  });

  test('TC-G5-1 fail2 สำเร็จในครั้งที่ 3 · poison เป็น ERROR · รายการอื่นได้ผลครบ', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G5 · FR-07 · FR-14 · V10' }] }, async ({ page }) => {
    const F2 = 'a9_f7_s5_fail2.jpg';
    const P1 = 'poison_1.jpg';
    const OKF = 'a9_f7_s5_ok.jpg';
    await caption(page, 'TC-G5-1 · fail2 → OK attempts 3 · poison → ERROR attempts 3');
    await login(page, 'staff1');
    const mark = logLines().length;
    await submitOK(page, [F2, P1, OKF]);
    await waitFinal(page, [F2, P1, OKF], 60_000);
    await expect(row(page, F2)).toHaveAttribute('data-status', 'OK');
    await expect(row(page, F2)).toHaveAttribute('data-attempts', '3');
    await expect(row(page, P1)).toHaveAttribute('data-status', 'ERROR');
    await expect(row(page, P1)).toHaveAttribute('data-attempts', '3');
    await expect(row(page, OKF)).toHaveAttribute('data-status', 'OK');
    await expect(row(page, OKF)).toHaveAttribute('data-attempts', '1');
    const rows = await readRows(page);
    expect(rows.every((r) => Number(r.attempts) <= 3), 'ไม่มีแถว attempts > 3').toBe(true);
    await highlight(page, rowSelector(P1));
    // (เสริม) nginx_access.log: คำขอใหม่ = ok 1 + fail2 3 + poison 3 = 7 บรรทัด · 5xx = 5 (poison 3 + fail2 2) · ไม่มีครั้งที่ 4
    await sleep(500);
    const fresh = logLines().slice(mark);
    const s5xx = fresh.filter((l) => /^5\d\d$/.test(l.split('|')[5] ?? ''));
    const poisonId = rows.find((r) => r.item === P1)?.['request-id'] ?? '';
    note('nginx', { newLines: fresh.length, lines5xx: s5xx.length, poisonLastRequest: fresh.find((l) => l.startsWith(poisonId + '|')) ?? null });
    expect.soft(fresh.length, 'บรรทัดใหม่ใน nginx_access.log (1 + 3 + 3)').toBe(7);
    expect.soft(s5xx.length, 'บรรทัด HTTP 5xx (poison 3 + fail2 2)').toBe(5);
    await sleep(1000);
  });

  test('TC-G5-2 ผู้ส่งงานส่งรายการที่เป็น ERROR ใหม่ได้', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-07 · BR-G5' }] }, async ({ page, api }) => {
    const P2 = 'poison_2.jpg';
    const RS = 'a9_f7_s5_rs.jpg';
    // เงื่อนไขก่อน: staff1 ส่ง poison_2.jpg จนได้ ERROR attempts 3 (ไม่อัด)
    const st1 = await api('staff1');
    await submitReq(st1, [P2], { expect: 201 });
    const old = byItem(await waitAllFinalReq(st1, 1, 60_000), P2)[0];
    expect(old.status).toBe('ERROR');
    expect(old.attempts).toBe('3');

    await caption(page, 'TC-G5-2 · ส่ง poison_2.jpg ซ้ำ → แถวใหม่ ERROR attempts 3 · แถวเดิมไม่เปลี่ยน');
    await login(page, 'staff1');
    await submitOK(page, [P2, RS]);
    let newId = '';
    await expect
      .poll(async () => {
        const ids = await row(page, P2).evaluateAll((els) => els.map((e) => e.getAttribute('data-id') ?? ''));
        newId = ids.find((i) => i !== old.id) ?? '';
        return new Set(ids).size;
      }, { message: 'poison_2.jpg ต้องมี 2 data-id ต่างกัน' })
      .toBe(2);
    const rsId = (await row(page, RS).getAttribute('data-id')) ?? '';
    await waitFinalIds(page, [newId, rsId], 60_000);
    await expect(row(page, P2)).toHaveCount(2);
    await expect(rowById(page, old.id)).toHaveAttribute('data-status', 'ERROR');
    await expect(rowById(page, old.id)).toHaveAttribute('data-attempts', '3');
    await expect(rowById(page, newId)).toHaveAttribute('data-status', 'ERROR');
    await expect(rowById(page, newId)).toHaveAttribute('data-attempts', '3');
    await expect(rowById(page, rsId)).toHaveAttribute('data-status', 'OK');
    await highlight(page, rowSelector(P2));
    note('ids', { old: old.id, new: newId, rs: rsId });
    await sleep(1000);
  });

  test('TC-G6-1 P + n = 199 และ 200 ถูกรับ · P นับทั้งระบบ', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G6 · FR-03 · FR-12 · FR-15 · V11' }] }, async ({ as, api, request }) => {
    test.setTimeout(180_000);
    await pause(request, true);
    await fillQueue(api, 18); // P = 198 (staff1 180 + staff2 18)
    const ad = await api('admin1');
    expect(await pendingReq(ad), 'P ตั้งต้น').toBe(198);

    const s2 = await as('staff2');
    await caption(s2, 'TC-G6-1 · P = 198 · ส่ง 1 (P+n = 199) และ 1 (= 200) → 201');
    const r199 = await submitOK(s2, ['a9_f7_s5_p199.jpg']);
    const r200 = await submitOK(s2, ['a9_f7_s5_p200.jpg']);
    const adm = await as('admin1');
    await caption(adm, 'TC-G6-1 · telemetry-pending = 200');
    await adm.goto('/telemetry');
    await expect(adm.locator(tid('telemetry-pending'))).toHaveText('200');
    note('status', { p199: r199.status(), p200: r200.status() });
    await sleep(1200);
  });

  test('TC-G6-2 P + n = 201 → HTTP 429 + Retry-After: 60 ไม่บันทึก', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G6 · FR-03 · V11' }] }, async ({ as, api, request }) => {
    test.setTimeout(180_000);
    const F = 'a9_f7_s5_p201.jpg';
    await pause(request, true);
    await fillQueue(api, 20); // P = 200
    const s1 = await as('staff1');
    await caption(s1, 'TC-G6-2 · P = 200 · ส่ง 1 ภาพ → 429 · Retry-After 60');
    await s1.goto('/submit');
    const resp = await submitUI(s1, [F]);
    const ra = resp.headers()['retry-after'];
    expect(resp.status(), 'HTTP').toBe(429);
    expect(ra, 'Retry-After').toBe('60');
    const err = s1.locator(tid('submit-error'));
    await expect(err).toBeVisible();
    await expect(err).not.toHaveText(/^\s*$/);
    note('429', { status: resp.status(), retryAfter: ra, error: (await err.textContent())?.trim() });
    await sleep(1000);

    const rv = await api('reviewer1');
    expect(byItem(await rowsReq(rv), F).length, `แถว ${F}`).toBe(0);
    const adm = await as('admin1');
    await caption(adm, 'TC-G6-2 · telemetry-pending ยัง 200');
    await adm.goto('/telemetry');
    await expect(adm.locator(tid('telemetry-pending'))).toHaveText('200');
    await sleep(1000);
  });

  test('TC-G6-3 คิวเต็มแล้วชุดด่วนยังรับ · Retry-After ตามสูตร (P + n = 209 → 120)', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G6 · BR-G3 · FR-04 · V11' }] }, async ({ as, api, request }) => {
    test.setTimeout(180_000);
    const UQ = seqNames('a9_f7_s5_uq', 1, 5);
    await pause(request, true);
    await fillQueue(api, 20); // P = 200
    const s1 = await as('staff1');
    await caption(s1, 'TC-G6-3 · P = 200 · ด่วน 5 → 201 · ปกติ 9 → 429 Retry-After 120');
    await submitOK(s1, UQ, { urgent: true });
    for (const f of UQ) {
      await expect.soft(row(s1, f), `${f} urgent`).toHaveAttribute('data-urgent', 'true');
      await expect.soft(row(s1, f), `${f} status`).toHaveAttribute('data-status', 'QUEUED');
    }
    await highlight(s1, '[data-testid="result-row"][data-urgent="true"]');
    await sleep(800);
    const ad = await api('admin1');
    expect(await pendingReq(ad), 'telemetry-pending (ไม่นับด่วน)').toBe(200);
    const r9 = await submitReq(s1.request, seqNames('a9_f7_s5_r9_', 1, 9));
    expect(r9.status, `ปกติ 9 ภาพ → ${r9.status} ${r9.text.slice(0, 120)}`).toBe(429);
    expect(r9.retryAfter, 'Retry-After = max(60, ⌈9 ÷ 8⌉ × 60)').toBe('120');
    const rv = await api('reviewer1');
    expect((await rowsReq(rv)).filter((r) => r.item?.startsWith('a9_f7_s5_r9_')).length, 'แถว a9_f7_s5_r9_*').toBe(0);
    note('429', { status: r9.status, retryAfter: r9.retryAfter, json: r9.json });
    const adm = await as('admin1');
    await caption(adm, 'TC-G6-3 · telemetry-pending = 200 (ไม่นับด่วน 5)');
    await adm.goto('/telemetry');
    await expect(adm.locator(tid('telemetry-pending'))).toHaveText('200');
    await sleep(1000);
  });
});
