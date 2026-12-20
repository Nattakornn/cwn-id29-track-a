// กลุ่ม 2 · 4.8 แก้ผล (G8) · 4.9 อัตราปกติรายวัน (G9) · 4.10 สีแดง (G10) · 4.11 CSV (G11) · 12 ข้อ · tag @g2
// ข้อมูลตั้งต้นส่งด้วย API ของ staff1/staff2 แล้วรอผลครบ (ไม่อัดวิดีโอ) · ขั้นตอนหลัก (แก้ผล · รายงาน) ทำผ่าน UI ของ reviewer1
import fs from 'node:fs';
import { test, expect } from '../lib/group2';
import { bangkokDate, caption, highlight, reportRow, reset, row, rowSelector, waitFinal } from '../lib/helpers';
import { bulk } from '../lib/fixtures';
import {
  attrs,
  byItem,
  note,
  openOverride,
  overrideOK,
  psql,
  reportRows,
  rowsReq,
  seqNames,
  sleep,
  submitChunks,
  submitOverride,
  submitReq,
  waitAllFinalReq,
} from '../lib/group2';
import type { APIRequestContext, Page } from '@playwright/test';

const tid = (id: string) => `[data-testid="${id}"]`;
type Api = (u: 'staff1' | 'staff2' | 'reviewer1' | 'admin1') => Promise<APIRequestContext>;

const O = ['a7_f6_s6_o1.jpg', 'a7_f6_s6_o2.jpg', 'a7_f6_s6_o3.jpg', 'a7_f6_s6_o4.jpg'];
/** §4.8 เงื่อนไขก่อนร่วม: staff1 ส่ง o1–o4 (WARN ทั้งหมด) จนเสร็จ */
async function setupOverride(api: Api): Promise<void> {
  const st1 = await api('staff1');
  await submitReq(st1, O, { expect: 201 });
  const rows = await waitAllFinalReq(st1, 4, 60_000);
  for (const r of rows) expect(r.status, `${r.item} ตั้งต้น`).toBe('WARN');
}

const K = ['a9_f7_s5_k1.jpg', 'a9_f7_s5_k2.jpg', 'a7_f6_s6_k3.jpg', 'a0_f0_s0_k4.jpg'];
/** ข้อมูลของ TC-G9-1 (OK 2 · WARN 1 · INVALID 1) */
async function setupG9(api: Api): Promise<void> {
  const st1 = await api('staff1');
  await submitReq(st1, K, { expect: 201 });
  await waitAllFinalReq(st1, 4, 60_000);
}

/** reviewer1 /report แล้วอ่านแถวเขต */
async function openReport(page: Page, date?: string): Promise<void> {
  await page.goto(date ? `/report?date=${date}` : '/report');
  await expect(page.locator(tid('report-row')).first()).toBeAttached();
}

async function expectReport(page: Page, unit: string, want: Record<string, string>): Promise<Record<string, string>> {
  const r = reportRow(page, unit);
  await expect(r, `report-row ${unit}`).toHaveCount(1);
  for (const [k, v] of Object.entries(want)) await expect.soft(r, `${unit} data-${k}`).toHaveAttribute(`data-${k}`, v);
  return attrs(r);
}

/** เลือกวันใน report-date (DatePicker พาไป /report?date=…) */
async function pickDate(page: Page, date: string): Promise<void> {
  await page.locator(tid('report-date')).fill(date);
  await page.waitForURL(`**/report?date=${date}`);
  await expect(page.locator(tid('report-date'))).toHaveValue(date);
}

/** กด report-export-csv แล้วอ่านไฟล์ที่ดาวน์โหลด */
async function downloadCsv(page: Page): Promise<{ name: string; text: string }> {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator(tid('report-export-csv')).click()]);
  const p = await dl.path();
  return { name: dl.suggestedFilename(), text: fs.readFileSync(p, 'utf8') };
}

const CSV_HEADER = 'date,unit,total,ok,warn,alert,invalid,error,ok_rate';

/** เทียบ CSV กับ report-row ทุกเขตในหน้า (ค่าทุกช่อง) */
async function compareCsv(page: Page, text: string): Promise<Record<string, string>> {
  const lines = text.split(/\r?\n/).filter((l) => l !== '');
  expect(lines[0], 'บรรทัดแรกของ CSV').toBe(CSV_HEADER);
  const date = await page.locator(tid('report-date')).inputValue();
  const rr = await reportRows(page);
  expect(lines.length - 1, 'จำนวนแถวข้อมูล = จำนวน report-row').toBe(rr.length);
  const byUnit: Record<string, string> = {};
  for (const l of lines.slice(1)) byUnit[l.split(',')[1]] = l;
  for (const r of rr) {
    const want = [date, r.unit, r.total, r['n-ok'], r['n-warn'], r['n-alert'], r['n-invalid'], r['n-error'], r['ok-rate']].join(',');
    expect.soft(byUnit[r.unit], `CSV แถว ${r.unit} ตรงกับ report-row`).toBe(want);
  }
  return byUnit;
}

test.describe('กลุ่ม 2 · 4.8–4.11 แก้ผล รายงาน สีแดง CSV', () => {
  test.beforeEach(async ({ request }) => {
    await reset(request);
  });

  // ------------------------------------------------------------------ 4.8 แก้ผล
  test('TC-G8-1 เหตุผล 9 ตัวอักษร (รวมกรณีช่องว่างหัวท้าย) ถูกปฏิเสธ', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G8 · FR-09 · V12' }] }, async ({ as, api }) => {
    await setupOverride(api);
    const reasons = ['123456789', '   123456789   ', 'ตรวจซ้ำแล'];
    expect([...'ตรวจซ้ำแล'].length, 'ตรวจซ้ำแล = 9 code point').toBe(9);
    expect('   123456789   '.trim().length).toBe(9);
    const rv = await as('reviewer1');
    await caption(rv, 'TC-G8-1 · เหตุผล 9 ตัวอักษร → override-error · แถวยัง WARN');
    await rv.goto('/results');
    await openOverride(rv, O[0]);
    const seen: unknown[] = [];
    for (const reason of reasons) {
      const code = await submitOverride(rv, 'OK', reason);
      const err = rv.locator(tid('override-error'));
      await expect(err, `override-error (${JSON.stringify(reason)})`).toBeVisible();
      await expect(err).not.toHaveText(/^\s*$/);
      expect(code, `HTTP ต้องไม่สำเร็จ (${JSON.stringify(reason)})`).not.toBe(200);
      seen.push({ reason, http: code, error: (await err.textContent())?.trim() });
      await sleep(700);
    }
    note('rejected', seen);
    await rv.locator(tid('override-cancel')).click();
    await expect(row(rv, O[0])).toHaveAttribute('data-status', 'WARN');
    await expect(row(rv, O[0])).toHaveAttribute('data-original-status', 'WARN');
    const db = await rowsReq(await api('reviewer1'));
    expect(byItem(db, O[0])[0].status, 'สถานะจาก /results ใหม่').toBe('WARN');
    await highlight(rv, rowSelector(O[0]));
    await sleep(1000);
  });

  test('TC-G8-2 เหตุผล 10 · 11 ตัวอักษร และภาษาไทย 12 code point ถูกรับ · สถานะเดิมยังอยู่', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G8 · FR-09 · V12' }] }, async ({ as, api }) => {
    await setupOverride(api);
    expect([...'ภาพมืดนับขาด'].length, 'ภาพมืดนับขาด = 12 code point').toBe(12);
    const plan: [string, string, string][] = [
      [O[1], 'OK', '1234567890'],
      [O[2], 'ALERT', '12345678901'],
      [O[3], 'INVALID', 'ภาพมืดนับขาด'],
    ];
    const rv = await as('reviewer1');
    await caption(rv, 'TC-G8-2 · เหตุผล 10 / 11 / ไทย 12 → แก้ได้ · original ยัง WARN');
    await rv.goto('/results');
    for (const [f, st, reason] of plan) {
      await overrideOK(rv, f, st, reason);
      await sleep(500);
    }
    for (const [f, st] of plan) {
      await expect(row(rv, f)).toHaveAttribute('data-status', st);
      await expect(row(rv, f)).toHaveAttribute('data-original-status', 'WARN');
    }
    await highlight(rv, tid('result-row'));
    await sleep(800);
    const s1 = await as('staff1');
    await caption(s1, 'TC-G8-2 · staff1 เห็นสถานะหลังแก้เหมือนกัน');
    await s1.goto('/results');
    for (const [f, st] of plan) {
      await expect(row(s1, f)).toHaveAttribute('data-status', st);
      await expect(row(s1, f)).toHaveAttribute('data-original-status', 'WARN');
    }
    note('rows', await Promise.all(plan.map(([f]) => attrs(row(s1, f)))));
    await sleep(1000);
  });

  test('TC-G8-3 ประวัติการแก้เก็บสถานะเดิม ผู้แก้ เวลา เหตุผล แบบเพิ่มอย่างเดียว', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G8 · FR-09 · NFR-08' }] }, async ({ as, api }) => {
    await setupOverride(api);
    const t0 = Date.now() / 1000;
    const rv = await as('reviewer1');
    await caption(rv, 'TC-G8-3 · WARN → OK → ALERT · ประวัติ 2 แถวใน DB');
    await rv.goto('/results');
    await overrideOK(rv, O[0], 'OK', 'แก้ครั้งที่หนึ่ง');
    await sleep(500);
    await overrideOK(rv, O[0], 'ALERT', 'แก้ครั้งที่สอง');
    await expect(row(rv, O[0])).toHaveAttribute('data-status', 'ALERT');
    await expect(row(rv, O[0])).toHaveAttribute('data-original-status', 'WARN');
    await highlight(rv, rowSelector(O[0]));
    const lines = psql(
      'select o.old_status,o.new_status,u.username,o.reason,o.created_at,extract(epoch from o.created_at) ' +
        'from overrides o join users u on u.id=o.user_id join items i on i.id=o.item_id ' +
        `where i.filename='${O[0]}' order by o.id`,
    );
    note('db', lines);
    expect(lines.length, 'จำนวนแถวประวัติ').toBe(2);
    const [a, b] = lines.map((l) => l.split('|'));
    expect(a.slice(0, 4)).toEqual(['WARN', 'OK', 'reviewer1', 'แก้ครั้งที่หนึ่ง']);
    expect(b.slice(0, 4)).toEqual(['OK', 'ALERT', 'reviewer1', 'แก้ครั้งที่สอง']);
    for (const r of [a, b]) {
      expect(r[4], 'created_at ไม่ว่าง').toMatch(/\d{4}-\d{2}-\d{2}/);
      expect(Math.abs(Number(r[5]) - t0), 'created_at ห่างเวลาทดสอบ (วินาที)').toBeLessThanOrEqual(300);
    }
    await sleep(1200);
  });

  // ------------------------------------------------------------------ 4.9 อัตราปกติรายวัน
  test('TC-G9-1 66.7 ไม่นับ INVALID', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G9 · FR-10 · V13' }] }, async ({ as, api }) => {
    await setupG9(api);
    const rv = await as('reviewer1');
    await caption(rv, 'TC-G9-1 · OK 2 · WARN 1 · INVALID 1 → U1 66.7');
    await openReport(rv);
    const u1 = await expectReport(rv, 'U1', { 'ok-rate': '66.7', total: '4', 'n-ok': '2', 'n-warn': '1', 'n-alert': '0', 'n-invalid': '1', 'n-error': '0', alert: 'none' });
    const u2 = await expectReport(rv, 'U2', { total: '0', 'ok-rate': 'NA' });
    await highlight(rv, '[data-testid="report-row"][data-unit="U1"]');
    note('report', { U1: u1, U2: u2 });
    await sleep(1500);
  });

  test('TC-G9-2 ปัดครึ่งขึ้น 1 ÷ 16 = 6.25 → 6.3', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G9 · BR-G10 · FR-10 · V13' }] }, async ({ as, api }) => {
    const st1 = await api('staff1');
    await submitReq(st1, bulk(['a9_f7_s5_h1.jpg', ...seqNames('a7_f6_s6_h', 1, 15, 2)]), { expect: 201 });
    await waitAllFinalReq(st1, 16, 60_000);
    const rv = await as('reviewer1');
    await caption(rv, 'TC-G9-2 · OK 1 + WARN 15 → 6.3 · แดง');
    await openReport(rv);
    const u1 = await expectReport(rv, 'U1', { 'ok-rate': '6.3', 'n-ok': '1', 'n-warn': '15', total: '16', alert: 'red' });
    await highlight(rv, '[data-testid="report-row"][data-unit="U1"]');
    note('report', u1);
    await sleep(1500);
  });

  test('TC-G9-3 มีเฉพาะ INVALID/ERROR หรือไม่มีข้อมูล → NA', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G9 · BR-G11 · FR-10 · FR-11 · V13' }] }, async ({ as, api }) => {
    const st1 = await api('staff1');
    await submitReq(st1, ['a0_f0_s0_na.jpg', 'poison_na.jpg'], { expect: 201 });
    await waitAllFinalReq(st1, 2, 60_000);
    const today = bangkokDate();
    const yesterday = bangkokDate(-1);
    const rv = await as('reviewer1');
    await caption(rv, 'TC-G9-3 · INVALID 1 + ERROR 1 → NA · เมื่อวาน → NA');
    await openReport(rv);
    const u1 = await expectReport(rv, 'U1', { 'ok-rate': 'NA', total: '2', 'n-invalid': '1', 'n-error': '1', alert: 'none' });
    await highlight(rv, '[data-testid="report-row"][data-unit="U1"]');
    await sleep(1000);
    await pickDate(rv, yesterday);
    const ys = await reportRows(rv);
    expect(ys.length, 'report-row เมื่อวาน').toBeGreaterThan(0);
    for (const r of ys) {
      expect.soft(r.total, `${r.unit} เมื่อวาน total`).toBe('0');
      expect.soft(r['ok-rate'], `${r.unit} เมื่อวาน ok-rate`).toBe('NA');
    }
    const csv = await rv.request.get(`/api/report/csv?date=${today}`);
    expect(csv.status()).toBe(200);
    const text = await csv.text();
    const l1 = text.split(/\r?\n/).find((l) => l.split(',')[1] === 'U1') ?? '';
    expect(l1.split(',')[8], 'CSV U1 ok_rate').toBe('NA');
    note('report', { today: u1, yesterday: ys, csvU1: l1 });
    await sleep(1000);
  });

  test('TC-G9-4 อัตราเปลี่ยนตามการแก้ผล (66.7 → 100.0)', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G9 · BR-G8 · FR-09 · FR-10 · V13' }] }, async ({ as, api }) => {
    await setupG9(api);
    const rv = await as('reviewer1');
    await caption(rv, 'TC-G9-4 · 66.7 → แก้ k3 WARN→OK → 100.0');
    await openReport(rv);
    await expectReport(rv, 'U1', { 'ok-rate': '66.7' });
    await sleep(800);
    await rv.goto('/results');
    await overrideOK(rv, 'a7_f6_s6_k3.jpg', 'OK', 'นับใหม่แล้วครบ20');
    await sleep(600);
    await openReport(rv);
    const u1 = await expectReport(rv, 'U1', { 'ok-rate': '100.0', 'n-ok': '3', 'n-warn': '0', total: '4' });
    await highlight(rv, '[data-testid="report-row"][data-unit="U1"]');
    note('after', u1);
    await sleep(1500);
  });

  test('TC-G9-5 วันของรายงานคือวันตามเวลา Asia/Bangkok', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G9 · FR-10' }] }, async ({ as, api }) => {
    const st1 = await api('staff1');
    await submitReq(st1, ['a9_f7_s5_d1.jpg'], { expect: 201 });
    await waitAllFinalReq(st1, 1, 60_000);
    const thai = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
    const utc = new Date().toISOString().slice(0, 10);
    const rv = await as('reviewer1');
    await caption(rv, `TC-G9-5 · report-date = วันไทย ${thai}`);
    await openReport(rv);
    await expect(rv.locator(tid('report-date'))).toHaveValue(thai);
    const u1 = await expectReport(rv, 'U1', { total: '1', 'ok-rate': '100.0' });
    await highlight(rv, '[data-testid="report-row"][data-unit="U1"]');
    await sleep(1000);
    const runAt = new Date().toISOString();
    if (utc !== thai) {
      await pickDate(rv, utc);
      await expectReport(rv, 'U1', { total: '0' });
      note('timezone', `พิสูจน์เขตเวลาแล้ว: รันเวลา ${runAt} · วัน UTC ${utc} ≠ วันไทย ${thai} · วัน UTC มี total 0`);
    } else {
      note('timezone', `ไม่ได้พิสูจน์เขตเวลา: รันเวลา ${runAt} (UTC) · วัน UTC = วันไทย = ${thai} (ต้องรันช่วง 00:00–06:59 น. ไทย · D03-08)`);
    }
    note('report', u1);
    await sleep(800);
  });

  // ------------------------------------------------------------------ 4.10 สีแดง
  const RED: { id: string; ok: number; warn: number; tag: string; pad: number; rate: string; alert: string; what: string }[] = [
    { id: 'TC-G10-1', ok: 82, warn: 55, tag: 'ra', pad: 3, rate: '59.9', alert: 'red', what: '82 ÷ 137 = 59.85 → 59.9 แดง' },
    { id: 'TC-G10-2', ok: 3, warn: 2, tag: 'rb', pad: 0, rate: '60.0', alert: 'none', what: '3 ÷ 5 = 60.0 ไม่แดง' },
    { id: 'TC-G10-3', ok: 83, warn: 55, tag: 'rc', pad: 3, rate: '60.1', alert: 'none', what: '83 ÷ 138 = 60.14 → 60.1 ไม่แดง' },
  ];
  for (const c of RED) {
    test(`${c.id} ${c.what}`, { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G10 · BR-G9 · FR-10 · V13' }] }, async ({ as, api }) => {
      test.setTimeout(300_000);
      const names = [...seqNames(`a9_f7_s5_${c.tag}`, 1, c.ok, c.pad), ...seqNames(`a7_f6_s6_${c.tag}`, 1, c.warn, c.pad)];
      const st1 = await api('staff1');
      await submitChunks(st1, bulk(names)); // ชุดละ ≤ 30 · Dispatcher ทำงาน
      const rows = await waitAllFinalReq(st1, names.length, 240_000);
      expect(rows.filter((r) => r.status === 'OK').length, 'OK').toBe(c.ok);
      expect(rows.filter((r) => r.status === 'WARN').length, 'WARN').toBe(c.warn);
      const rv = await as('reviewer1');
      await caption(rv, `${c.id} · OK ${c.ok} + WARN ${c.warn} → ${c.rate} · ${c.alert}`);
      await openReport(rv);
      const u1 = await expectReport(rv, 'U1', { 'ok-rate': c.rate, alert: c.alert, total: String(c.ok + c.warn) });
      await highlight(rv, '[data-testid="report-row"][data-unit="U1"]');
      note('report', u1);
      await sleep(1500);
    });
  }

  // ------------------------------------------------------------------ 4.11 CSV
  test('TC-G11-1 CSV คอลัมน์ถูกลำดับและตัวเลขตรงกับ report-row', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G11 · FR-11 · V13' }] }, async ({ as, api }) => {
    const st1 = await api('staff1');
    await submitReq(st1, K, { expect: 201 });
    const st2 = await api('staff2');
    await submitReq(st2, ['a12_f12_s1_c.jpg', 'a3_f3_s3_c.jpg'], { expect: 201 });
    const rv = await as('reviewer1');
    await caption(rv, 'TC-G11-1 · รอผลครบ 6 รายการ → CSV ตรงกับ report-row (วันนี้ + เมื่อวาน)');
    await rv.goto('/results');
    await waitFinal(rv, [...K, 'a12_f12_s1_c.jpg', 'a3_f3_s3_c.jpg']);
    await expect(rv.locator(tid('result-row'))).toHaveCount(6);
    await sleep(600);

    await openReport(rv);
    const today = await rv.locator(tid('report-date')).inputValue();
    const t = await downloadCsv(rv);
    const rowsT = await compareCsv(rv, t.text);
    expect(rowsT.U1, 'CSV U1').toBe(`${today},U1,4,2,1,0,1,0,66.7`);
    expect(rowsT.U2, 'CSV U2').toBe(`${today},U2,2,0,1,1,0,0,0.0`);
    await highlight(rv, tid('report-row'));
    await sleep(800);

    const yesterday = bangkokDate(-1);
    await pickDate(rv, yesterday);
    const y = await downloadCsv(rv);
    const rowsY = await compareCsv(rv, y.text);
    for (const [unit, l] of Object.entries(rowsY)) {
      const f = l.split(',');
      expect.soft(f[0], `${unit} date`).toBe(yesterday);
      expect.soft(f[2], `${unit} total`).toBe('0');
      expect.soft(f[8], `${unit} ok_rate`).toBe('NA');
    }
    note('csv', { today: { name: t.name, text: t.text }, yesterday: { name: y.name, text: y.text } });
    await sleep(1000);
  });
});
