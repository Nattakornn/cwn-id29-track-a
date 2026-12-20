// กลุ่ม 2 · 4.12 หน้าผลตรวจ · 4.13 telemetry/กระจายงาน (ส่วนที่ไม่หยุด service) · 4.14 ระบบ · 9 ข้อ · tag @g2
// TC-RES-1 · RES-2 · PERF-1 · TEL-1 · LB-1 · BUILD-1 · HEALTH-1 · API-1 · BUGMODE-1 (ส่วน ก · ส่วน ข อยู่ในบล็อก D08)
// ข้อที่หยุด mock-ai-1 (TC-FO-1 · TC-TEL-2) อยู่ไฟล์ 08 ซึ่งรันท้ายสุด (TEST-PLAN §8)
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from '../lib/group2';
import {
  caption,
  compose,
  highlight,
  login,
  pause,
  readRows,
  reset,
  row,
  rowSelector,
  setupDefaultsSeq,
  submitUI,
  upstreamRows,
  waitFinal,
  waitQueueBelow,
} from '../lib/helpers';
import { bulk, img } from '../lib/fixtures';
import { APP_DIR, TEST_KEY } from '../lib/env';
import { logLines, note, rowsReq, seqNames, sleep, submitOK, submitReq, waitAllFinalReq } from '../lib/group2';

const tid = (id: string) => `[data-testid="${id}"]`;

test.describe('กลุ่ม 2 · 4.12–4.14 หน้าผล telemetry และระบบ', () => {
  test.beforeEach(async ({ request }) => {
    await reset(request);
  });
  test.afterEach(async ({ request }) => {
    await pause(request, false);
  });

  // ------------------------------------------------------------------ 4.12 หน้าผลตรวจ
  test('TC-RES-1 300 แถวในหน้าเดียว ไม่แบ่งหน้า ใหม่อยู่บน', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-08' }] }, async ({ as, api }) => {
    test.setTimeout(480_000);
    const st1 = await api('staff1');
    const ad = await api('admin1');
    const waited: number[] = [];
    for (let b = 1; b <= 10; b++) {
      const bb = String(b).padStart(2, '0');
      waited.push(await waitQueueBelow({ request: ad } as unknown as Page, 170, 180_000)); // P ≤ 170 ก่อนส่งทุกชุด [D03-03]
      await submitReq(st1, bulk(seqNames(`a9_f7_s5_pg${bb}_`, 1, 30, 3)), { expect: 201 });
    }
    note('pendingBeforeEachBatch', waited);
    await waitAllFinalReq(st1, 300, 300_000);

    const rv = await as('reviewer1');
    await caption(rv, 'TC-RES-1 · 300 แถวหน้าเดียว · บนสุด pg10 → ล่างสุด pg01');
    await rv.goto('/results');
    await expect(rv.locator(tid('result-row'))).toHaveCount(300);
    await expect(rv.locator('a[rel="next"], [aria-label*="pagination" i], [data-testid*="pagination"]')).toHaveCount(0);
    await expect(rv.getByRole('link', { name: /ถัดไป|next|หน้า\s*\d+/i })).toHaveCount(0);
    await expect(rv.getByRole('button', { name: /ถัดไป|next|หน้า\s*\d+/i })).toHaveCount(0);
    const items = (await readRows(rv)).map((r) => r.item);
    const batch = items.map((i) => /_pg(\d\d)_/.exec(i)?.[1] ?? '?');
    const order = batch.filter((b, i) => i === 0 || b !== batch[i - 1]);
    note('firstLast', { first: items[0], last: items[items.length - 1], batchOrder: order });
    expect(batch[0], 'แถวแรกอยู่ในชุด pg10').toBe('10');
    expect.soft(items[0], 'แถวแรก').toBe('a9_f7_s5_pg10_030.jpg');
    expect(batch[batch.length - 1], 'แถวสุดท้ายอยู่ในชุด pg01').toBe('01');
    expect(order, 'ลำดับชุดจากบนลงล่าง').toEqual(['10', '09', '08', '07', '06', '05', '04', '03', '02', '01']);
    await highlight(rv, rowSelector(items[0]));
    await sleep(800);
    await rv.locator(tid('result-row')).last().scrollIntoViewIfNeeded();
    await highlight(rv, rowSelector(items[items.length - 1]));
    await sleep(1200);
  });

  test('TC-RES-2 หน้า /results อัปเดตเอง และแถวมี data-* ครบ', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-08 · FR-05 · FR-02' }] }, async ({ page, as, request }) => {
    const F = ['a9_f7_s5_live1.jpg', 'a9_f7_s5_live2.jpg'];
    await pause(request, true);
    await caption(page, 'TC-RES-2 · QUEUED → OK เองโดยไม่ reload');
    await login(page, 'staff1');
    await submitOK(page, F);
    for (const f of F) await expect(row(page, f)).toHaveAttribute('data-status', 'QUEUED');
    await page.evaluate(() => ((window as unknown as { __e2eNoReload: string }).__e2eNoReload = 'same-document'));
    await sleep(800);
    await pause(request, false); // เปิดจาก API · ไม่ reload หน้า
    await expect
      .poll(async () => Promise.all(F.map((f) => row(page, f).getAttribute('data-status'))), { timeout: 30_000, message: 'สถานะเปลี่ยนเป็น OK เองภายใน 30 วินาที' })
      .toEqual(['OK', 'OK']);
    expect(await page.evaluate(() => (window as unknown as { __e2eNoReload?: string }).__e2eNoReload), 'หน้าไม่ถูก reload').toBe('same-document');
    await highlight(page, tid('result-row'));

    const KEYS = ['item', 'unit', 'urgent', 'status', 'original-status', 'seq', 'attempts', 'upstream', 'request-id'];
    const rows = (await readRows(page)).filter((r) => F.includes(r.item));
    for (const r of rows) {
      for (const k of KEYS) expect.soft(Object.keys(r), `${r.item} มี data-${k}`).toContain(k);
      expect.soft(r.upstream, `${r.item} data-upstream รูปแบบ host:port`).toMatch(/^[\w.-]+:\d+$/);
      expect.soft(r['request-id'], `${r.item} data-request-id`).toMatch(/\S/);
    }
    note('rows', rows);
    await sleep(800);

    const adm = await as('admin1');
    await caption(adm, 'TC-RES-2 · data-upstream ตรงกับ upstream-row');
    await adm.goto('/telemetry');
    const ups = (await upstreamRows(adm)).map((u) => u.upstream);
    for (const r of rows) expect(ups, `${r.item} upstream ${r.upstream} อยู่ใน upstream-row`).toContain(r.upstream);
    const log = logLines();
    for (const r of rows) {
      const line = log.find((l) => l.split('|')[0] === r['request-id']);
      expect(line, `request_id ${r['request-id']} อยู่คอลัมน์แรกของ nginx_access.log`).toBeTruthy();
      expect(line).toMatch(/\|hw-29a-9t631h$/);
    }
    note('upstreams', ups);
    await sleep(1000);
  });

  test('TC-PERF-1 ชุด 30 ภาพได้สถานะสุดท้ายครบภายใน 60 วินาที', { tag: '@g2', annotation: [{ type: 'ref', description: 'NFR-05 · FR-08 · FR-05' }] }, async ({ page }) => {
    const names = seqNames('a9_f7_s5_t', 1, 30, 2);
    for (const n of names) img(n);
    await caption(page, 'TC-PERF-1 · 30 ภาพ → OK ครบ ≤ 60 วินาที');
    await login(page, 'staff1');
    const resp = await submitUI(page, names);
    const t0 = Date.now();
    expect(resp.status()).toBe(201);
    await page.waitForURL('**/results');
    await waitFinal(page, names, 60_000);
    const ms = Date.now() - t0;
    note('elapsedMs', ms);
    expect(ms, 'เวลาตั้งแต่ 201 ถึงครบ 30 แถว (ms)').toBeLessThanOrEqual(60_000);
    const rows = await readRows(page);
    expect(rows.length).toBe(30);
    expect(rows.filter((r) => r.status === 'ERROR').length, 'ERROR').toBe(0);
    for (const r of rows) expect.soft(r.status, r.item).toBe('OK');
    await sleep(1200);
  });

  // ------------------------------------------------------------------ 4.13 telemetry · กระจายงาน
  test('TC-TEL-1 telemetry-pending = จำนวนปกติที่ค้าง (ไม่นับด่วน)', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-12 · BR-G6' }] }, async ({ as, request }) => {
    await pause(request, true);
    const s1 = await as('staff1');
    await caption(s1, 'TC-TEL-1 · staff1 ปกติ 7');
    await submitOK(s1, seqNames('a9_f7_s5_tp', 1, 7));
    const s2 = await as('staff2');
    await caption(s2, 'TC-TEL-1 · staff2 ด่วน 3');
    await submitOK(s2, seqNames('a9_f7_s5_tu', 1, 3), { urgent: true });
    const adm = await as('admin1');
    await caption(adm, 'TC-TEL-1 · pending 7 (ไม่นับด่วน) → 0 · upstream 2 แถว');
    await adm.goto('/telemetry');
    const pending = adm.locator(tid('telemetry-pending'));
    await expect(pending).toHaveText('7');
    await sleep(1000);
    await adm.evaluate(() => ((window as unknown as { __e2eNoReload: string }).__e2eNoReload = 'same-document'));
    await pause(request, false);
    await expect(pending, 'ลดเป็น 0 ภายใน 30 วินาที (ไม่ reload)').toHaveText('0', { timeout: 30_000 });
    await expect(adm.locator(tid('upstream-row')), 'upstream-row').toHaveCount(2, { timeout: 30_000 });
    expect(await adm.evaluate(() => (window as unknown as { __e2eNoReload?: string }).__e2eNoReload)).toBe('same-document');
    note('upstreams', await upstreamRows(adm));
    await sleep(1200);
  });

  test('TC-LB-1 30 รายการกระจายไป 2 upstream', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-12 · FR-05 · NFR-04 · V15' }] }, async ({ page, as }) => {
    const names = seqNames('a9_f7_s5_lb', 1, 30, 2);
    for (const n of names) img(n);
    const mark = logLines().length;
    await caption(page, 'TC-LB-1 · 30 ภาพ → 2 upstream');
    await login(page, 'staff1');
    await submitOK(page, names);
    await waitFinal(page, names);
    const adm = await as('admin1');
    await caption(adm, 'TC-LB-1 · upstream-row 2 แถว · up · count รวม 30');
    await adm.goto('/telemetry');
    await expect(adm.locator(tid('upstream-row'))).toHaveCount(2);
    const ups = await upstreamRows(adm);
    for (const u of ups) {
      expect(u.count, `${u.upstream} data-count`).toBeGreaterThan(0);
      expect(u.state, `${u.upstream} data-state`).toBe('up');
    }
    expect(ups.reduce((s, u) => s + u.count, 0), 'ผลรวม data-count').toBe(30);
    await highlight(adm, tid('upstream-row'));
    const fresh = logLines().slice(mark);
    const addrs = [...new Set(fresh.map((l) => l.split('|')[2]))];
    note('telemetry', ups);
    note('nginx', { newLines: fresh.length, upstreamAddrs: addrs });
    expect.soft(fresh.length, 'บรรทัดใหม่ใน nginx_access.log').toBe(30);
    expect(addrs.length, 'ที่อยู่ upstream ไม่ซ้ำในล็อก').toBe(2);
    expect(fresh.every((l) => l.endsWith('hw-29a-9t631h')), 'ทุกบรรทัดลงท้าย hw-29a-9t631h').toBe(true);
    await sleep(1500);
  });

  // ------------------------------------------------------------------ 4.14 ระบบ
  test('TC-BUILD-1 build-stamp ทุกหน้ามี 4 ส่วน', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-13' }] }, async ({ page, as }) => {
    const seen: Record<string, string>[] = [];
    const check = async (p: Page, who: string, url: string) => {
      await p.goto(url);
      const stamp = p.locator(tid('build-stamp'));
      await expect(stamp, `${who} ${url} build-stamp 1 ชิ้น`).toHaveCount(1);
      const text = ((await stamp.textContent()) ?? '').trim();
      seen.push({ who, url, text });
      await stamp.scrollIntoViewIfNeeded();
      await highlight(p, tid('build-stamp'));
      expect.soft(text, `${url} มี STUDENT_TAG`).toContain('hw-29a-9t631h');
      expect.soft(text, `${url} มีโหมด mock`).toContain('mock');
      expect.soft(text, `${url} มี commit แบบสั้น (7–12 hex)`).toMatch(/\b[0-9a-f]{7,12}\b/);
      const m = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?Z/.exec(text);
      expect.soft(m, `${url} มีเวลา UTC`).not.toBeNull();
      if (m) expect.soft(Math.abs(Date.parse(m[0]) - Date.now()), `${url} เวลา UTC ห่างนาฬิกาเครื่องทดสอบ (ms)`).toBeLessThanOrEqual(120_000);
      await sleep(600);
    };
    await caption(page, 'TC-BUILD-1 · build-stamp: tag · mock · commit · UTC');
    await check(page, '(ไม่ล็อกอิน)', '/login');
    const s1 = await as('staff1');
    await caption(s1, 'TC-BUILD-1 · /submit');
    await check(s1, 'staff1', '/submit');
    const rv = await as('reviewer1');
    await caption(rv, 'TC-BUILD-1 · /results · /report');
    await check(rv, 'reviewer1', '/results');
    await check(rv, 'reviewer1', '/report');
    const adm = await as('admin1');
    await caption(adm, 'TC-BUILD-1 · /telemetry');
    await check(adm, 'admin1', '/telemetry');
    note('build-stamp', seen);
  });

  test('TC-HEALTH-1 /api/health ตอบ 200 {"status":"ok"}', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-16 · NFR-06 · V1' }] }, async ({ page, request }) => {
    const r = await request.get('/api/health');
    expect(r.status()).toBe(200);
    const body = await r.json();
    expect(body).toEqual({ status: 'ok' });
    note('health', { status: r.status(), body, contentType: r.headers()['content-type'] });
    const resp = await page.goto('/api/health'); // ไม่ล็อกอิน · อัดหลักฐาน
    expect(resp?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe('/api/health');
    await expect(page.locator('body')).toContainText('"status":"ok"');
    await sleep(1500);
  });

  test('TC-API-1 API ทดสอบต้องมี key · reset ล้างข้อมูลและตั้ง data-seq ใหม่', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-15 · BR-G4' }] }, async ({ as, api, request }) => {
    const KA = 'a9_f7_s5_k_a.jpg';
    const KB = 'a9_f7_s5_k_b.jpg';
    const KC = 'a9_f7_s5_k_c.jpg';
    const st1 = await api('staff1');
    const rvApi = await api('reviewer1');
    await submitReq(st1, [KA], { expect: 201 });
    const ka = (await waitAllFinalReq(rvApi, 1, 60_000))[0];
    expect(ka.seq, `${KA} data-seq`).toBe('1');

    const rv = await as('reviewer1');
    await caption(rv, 'TC-API-1 · ไม่มี key / key ผิด → 403 · แถวยังอยู่');
    await rv.goto('/results');
    await expect(row(rv, KA)).toHaveCount(1);
    await highlight(rv, rowSelector(KA));
    const log: Record<string, number> = {};
    const stillThere = async (label: string) =>
      expect((await rowsReq(rvApi)).some((r) => r.item === KA), `${KA} ยังอยู่ทันทีหลัง ${label}`).toBe(true);

    let r = await request.post('/api/test/reset');
    log['reset ไม่มี key'] = r.status();
    expect(r.status(), 'reset ไม่มี key').toBe(403);
    await stillThere('reset ไม่มี key');
    r = await request.post('/api/test/reset', { headers: { 'X-Test-Key': 'wrong' } });
    log['reset key ผิด'] = r.status();
    expect(r.status(), 'reset key ผิด').toBe(403);
    await stillThere('reset key ผิด');
    r = await request.post('/api/test/dispatcher', { data: { paused: true } });
    log['dispatcher ไม่มี key'] = r.status();
    expect(r.status(), 'dispatcher ไม่มี key').toBe(403);
    r = await request.post('/api/test/dispatcher', { headers: { 'X-Test-Key': 'wrong' }, data: { paused: true } });
    log['dispatcher key ผิด'] = r.status();
    expect(r.status(), 'dispatcher key ผิด').toBe(403);
    await submitReq(st1, [KC], { expect: 201 });
    const two = await waitAllFinalReq(rvApi, 2, 30_000); // คิวยังเดิน (ไม่ค้าง QUEUED)
    expect(two.find((x) => x.item === KC)?.status, `${KC} จบได้ (dispatcher ไม่ถูกหยุด)`).toBe('OK');
    await expect(row(rv, KC)).toHaveCount(1, { timeout: 10_000 });
    await sleep(600);
    r = await request.post('/api/test/dispatcher', { headers: { 'X-Test-Key': TEST_KEY }, data: { paused: 'yes' } });
    log['dispatcher body ผิดรูป'] = r.status();
    expect(r.status(), 'dispatcher {"paused":"yes"}').toBe(400);

    await caption(rv, 'TC-API-1 · reset ด้วย key ถูก → 0 แถว · แถวใหม่ seq 1');
    r = await request.post('/api/test/reset', { headers: { 'X-Test-Key': TEST_KEY } });
    log['reset key ถูก'] = r.status();
    expect(r.status(), 'reset key ถูก').toBe(200);
    expect((await rowsReq(rvApi)).length, 'result-row หลัง reset').toBe(0);
    await expect(rv.locator(tid('result-row'))).toHaveCount(0, { timeout: 10_000 });
    await sleep(600);
    await submitReq(st1, [KB], { expect: 201 });
    await waitFinal(rv, [KB], 60_000);
    await expect(row(rv, KB)).toHaveAttribute('data-seq', '1');
    await highlight(rv, rowSelector(KB));
    note('http', log);
    await sleep(1200);
  });

  test('TC-BUGMODE-1 ค่าเริ่มต้น BUG_MODE=0 และโหมด BUG_MODE=1 ถูกชุดทดสอบจับได้ (ส่วน ก)', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-17 · V17 · ส่วน (ข) รันในบล็อก D08' }] }, async ({ page }) => {
    const example = fs.readFileSync(path.join(APP_DIR, '.env.example'), 'utf8');
    const exVal = /^BUG_MODE=(.*)$/m.exec(example)?.[1]?.trim();
    const container = compose('exec', '-T', 'web', 'printenv', 'BUG_MODE').trim();
    note('BUG_MODE', { envExample: exVal, container });
    expect(exVal, 'BUG_MODE ใน app/.env.example').toBe('0');
    expect(container, 'BUG_MODE ใน container web').toBe('0');

    // ผลกลุ่ม 1 ของรอบนี้ด้วยข้อมูลสดหลัง reset ของข้อนี้เอง (22 ไฟล์ค่าขอบ) [D03-01]
    const EXPECT: Record<string, string> = {
      'a3_f3_s3.jpg': 'ALERT', 'a4_f3_s3.jpg': 'WARN', 'a5_f3_s3.jpg': 'WARN', 'a7_f6_s6.jpg': 'WARN', 'a8_f6_s6.jpg': 'OK',
      'a9_f6_s6.jpg': 'OK', 'a12_f12_s0.jpg': 'ALERT', 'a12_f12_s1.jpg': 'WARN', 'a12_f12_s2.jpg': 'WARN', 'a12_f12_s3.jpg': 'OK',
      'a12_f12_s4.jpg': 'OK', 'a0_f0_s0.jpg': 'INVALID', 'a1_f0_s0.jpg': 'ALERT', 'a1_f1_s0.jpg': 'ALERT', 'a20_f18_s6.jpg': 'OK',
      'a20_f19_s6.jpg': 'OK', 'a20_f20_s6.jpg': 'INVALID', 'a0_f0_s0_p.jpg': 'INVALID', 'a30_f15_s1.jpg': 'INVALID',
      'a3_f3_s3_p.jpg': 'ALERT', 'cooler.jpg': 'OK', 'a4_f3_s2.jpg': 'ALERT',
    };
    await caption(page, `TC-BUGMODE-1 · BUG_MODE=${container} · ค่าขอบกลุ่ม 1 ตามคาด`);
    await login(page, 'staff1');
    await setupDefaultsSeq(page);
    await page.goto('/results');
    await waitFinal(page, Object.keys(EXPECT));
    const got = Object.fromEntries((await readRows(page)).map((r) => [r.item, r.status]));
    note('statuses', got);
    for (const [f, st] of Object.entries(EXPECT)) expect.soft(got[f], f).toBe(st);
    expect(Object.entries(EXPECT).filter(([f, st]) => got[f] !== st), 'ไฟล์ที่ผลไม่ตรง').toEqual([]);
    await sleep(1500);
  });
});
