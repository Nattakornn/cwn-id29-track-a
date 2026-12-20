// กลุ่ม 2 · 4.13 Failover (หยุด/เปิด mock-ai-1) · 2 ข้อ · tag @g2 · รันท้ายสุดของชุด (TEST-PLAN §8 · §9 ข้อ 7)
// ทุกข้อเปิด mock-ai-1 คืนใน afterEach ด้วย docker compose -p coolercheck start mock-ai-1 แล้วรอจนตอบ /health
// assert upstream ด้วยพอร์ต :8101 / :8201 (IP เปลี่ยนได้)
import { test, expect } from '../lib/group2';
import { caption, compose, highlight, reset, row, upstreamRows, waitFinal } from '../lib/helpers';
import { img } from '../lib/fixtures';
import { note, restoreMockAi1, seqNames, sleep, submitOK, submitReq, waitAllFinalReq } from '../lib/group2';

const tid = (id: string) => `[data-testid="${id}"]`;

test.describe('กลุ่ม 2 · 4.13 Failover (หยุด mock-ai-1)', () => {
  test.beforeEach(async ({ request }) => {
    await reset(request);
  });
  test.afterEach(async () => {
    await restoreMockAi1(); // docker compose -p coolercheck start mock-ai-1
  });

  test('TC-FO-1 หยุด mock-ai-1 แล้ว 20 รายการไม่มี ERROR', { tag: '@g2', annotation: [{ type: 'ref', description: 'NFR-04 · FR-05 · FR-07 · V16' }] }, async ({ as }) => {
    test.setTimeout(180_000);
    const names = seqNames('a9_f7_s5_fo', 1, 20, 2);
    for (const n of names) img(n);
    compose('stop', 'mock-ai-1');
    note('compose', 'docker compose -p coolercheck stop mock-ai-1');
    await sleep(10_000);
    const s1 = await as('staff1');
    await caption(s1, 'TC-FO-1 · mock-ai-1 หยุด · 20 ภาพ → ไม่มี ERROR · upstream :8101');
    await submitOK(s1, names);
    await waitFinal(s1, names, 60_000);
    const rows = await s1.locator(tid('result-row')).evaluateAll((els) =>
      els.map((e) => ({ item: e.getAttribute('data-item'), status: e.getAttribute('data-status'), upstream: e.getAttribute('data-upstream'), attempts: e.getAttribute('data-attempts') })),
    );
    note('rows', rows);
    expect(rows.length).toBe(20);
    expect(rows.filter((r) => r.status === 'ERROR').length, 'ERROR').toBe(0);
    for (const r of rows) {
      expect.soft(r.status, `${r.item} status`).toBe('OK');
      expect.soft(r.upstream ?? '', `${r.item} upstream เป็น mock-ai-0 (:8101)`).toMatch(/:8101$/);
    }
    await highlight(s1, tid('result-row'));
    await sleep(1500);
  });

  test('TC-TEL-2 upstream-row เป็น down เมื่อ upstream หยุด และกลับ up เมื่อเปิด', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-12 · NFR-04' }] }, async ({ as, api, request }) => {
    test.setTimeout(240_000);
    compose('stop', 'mock-ai-1');
    await sleep(10_000);
    const st1 = await api('staff1');
    const tSd = Date.now(); // คำขอแรกของชุดนี้ชน :8201 ที่หยุดอยู่ (connect timeout 3 วินาที) แล้ว NGINX ปิด :8201 ไว้ fail_timeout=10s
    await submitReq(st1, seqNames('a9_f7_s5_sd', 1, 10, 2), { expect: 201 });
    await waitAllFinalReq(st1, 10, 90_000);

    const adm = await as('admin1');
    await caption(adm, 'TC-TEL-2 · mock-ai-1 หยุด → :8201 down · :8101 up');
    await adm.goto('/telemetry');
    const find = async (port: string) => (await upstreamRows(adm)).find((u) => u.upstream.endsWith(`:${port}`));
    await expect.poll(async () => (await find('8201'))?.state, { timeout: 30_000, message: ':8201 down' }).toBe('down');
    const u1 = await find('8101');
    expect(u1?.state, ':8101 state').toBe('up');
    expect(u1?.count ?? 0, ':8101 data-count').toBeGreaterThanOrEqual(10);
    const down = await upstreamRows(adm);
    await highlight(adm, '[data-testid="upstream-row"][data-state="down"]');
    await sleep(1500);

    await adm.evaluate(() => ((window as unknown as { __e2eNoReload: string }).__e2eNoReload = 'same-document'));
    await caption(adm, 'TC-TEL-2 · เปิด mock-ai-1 คืน → :8201 up ภายใน 30 วินาที (ไม่ reload)');
    await restoreMockAi1();
    const h = await request.get('/api/health');
    expect(h.status()).toBe(200);
    // แผน: รอ /api/health และ 5 วินาที · เพิ่มเงื่อนไขให้พ้นช่วง fail_timeout=10s ของ NGINX (app/nginx/templates · max_fails=1)
    // นับจากความล้มเหลวครั้งล่าสุดของ :8201 (≤ tSd + 3 วินาที) ไม่เช่นนั้น NGINX ข้าม :8201 ทั้งชุด (พบในรอบทดลอง · notes-group2.md)
    const waitMs = Math.max(5_000, tSd + 3_000 + 10_000 + 3_000 - Date.now());
    note('waitBeforeSecondBatchMs', waitMs);
    await sleep(waitMs);
    await submitReq(st1, seqNames('a9_f7_s5_su', 1, 10, 2), { expect: 201 });
    await expect
      .poll(async () => {
        const u = await find('8201');
        return `${u?.state}|${(u?.count ?? 0) > 0}`;
      }, { timeout: 30_000, message: ':8201 กลับเป็น up และ data-count > 0 ภายใน 30 วินาที' })
      .toBe('up|true');
    expect(await adm.evaluate(() => (window as unknown as { __e2eNoReload?: string }).__e2eNoReload), 'หน้า /telemetry ไม่ถูก reload').toBe('same-document');
    await waitAllFinalReq(st1, 20, 60_000);
    note('telemetry', { whileStopped: down, afterStart: await upstreamRows(adm) });
    await highlight(adm, tid('upstream-row'));
    await sleep(1500);
  });
});
