// กลุ่ม 2 · 4.1 เข้าสู่ระบบและสิทธิ์ (FR-01 · BR-G12 · V1 · V14) · 6 ข้อ · tag @g2 · TEST-PLAN §4.1
import { test, expect } from '../lib/group2';
import {
  bangkokDate,
  caption,
  highlight,
  HOME,
  reset,
  row,
  rowSelector,
  waitFinal,
  type User,
} from '../lib/helpers';
import { attrs, byItem, expectDenied, note, rowsReq, sleep, submitOK, submitReq, waitAllFinalReq } from '../lib/group2';

const tid = (id: string) => `[data-testid="${id}"]`;

test.describe('กลุ่ม 2 · 4.1 เข้าสู่ระบบและสิทธิ์', () => {
  test.beforeEach(async ({ request }) => {
    await reset(request);
  });

  test('TC-AUTH-1 ล็อกอินครบ 4 บัญชีและออกจากระบบ', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-01 · BR-G12 · V1' }] }, async ({ browser, baseURL }) => {
    const users: User[] = ['staff1', 'staff2', 'reviewer1', 'admin1'];
    const landed: Record<string, string> = {};
    for (const user of users) {
      await test.step(`${user}: context ใหม่ → login → หน้าแรก ${HOME[user]}`, async () => {
        const context = await browser.newContext({
          baseURL,
          viewport: { width: 960, height: 540 },
          recordVideo: { dir: test.info().outputDir, size: { width: 960, height: 540 } },
        });
        const page = await context.newPage();
        await caption(page, `TC-AUTH-1 · ${user} · คาดหน้าแรก ${HOME[user]}`);
        try {
          await page.goto('/login');
          await page.locator(tid('login-username')).fill(user);
          await page.locator(tid('login-password')).fill('Hw-test-pass');
          const [resp] = await Promise.all([
            page.waitForResponse((r) => new URL(r.url()).pathname === '/api/login'),
            page.locator(tid('login-submit')).click(),
          ]);
          expect(resp.status(), `POST /api/login ${user}`).toBe(200);
          await page.waitForURL((u) => !u.pathname.startsWith('/login'));
          landed[user] = new URL(page.url()).pathname;
          await expect(page.locator(tid('login-error'))).toHaveCount(0);
          expect(landed[user], `หน้าแรกของ ${user}`).toBe(HOME[user]);
          if (user === 'staff1' || user === 'staff2') await expect(page.locator(tid('submit-files'))).toBeAttached();
          if (user === 'reviewer1') await expect(page.locator(tid('results-table'))).toBeVisible();
          if (user === 'admin1') await expect(page.locator(tid('telemetry-pending'))).toBeVisible();
          await sleep(800);

          if (user === 'staff2') {
            await page.locator("a[href='/logout']").first().click();
            await page.waitForURL('**/login');
            await page.goto('/results');
            expect(new URL(page.url()).pathname, 'หลัง logout goto /results').toBe('/login');
            await expect(page.locator(tid('login-username'))).toBeVisible();
            await sleep(800);
          }
        } finally {
          const v = page.video();
          await context.close();
          if (v) await test.info().attach(`video-${user}`, { path: await v.path(), contentType: 'video/webm' }).catch(() => undefined);
        }
      });
    }
    note('landed', landed);
  });

  test('TC-AUTH-2 รหัสผ่านผิดเข้าไม่ได้', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-01 · V1' }] }, async ({ page }) => {
    await caption(page, 'TC-AUTH-2 · รหัสผิด / ผู้ใช้ไม่มี → login-error · อยู่ /login');
    await page.goto('/login');
    await expect(page.locator(tid('login-password'))).toHaveAttribute('type', 'password');
    const errors: Record<string, string> = {};
    for (const [u, p] of [
      ['staff1', 'wrong-pass'],
      ['nobody', 'Hw-test-pass'],
    ]) {
      await test.step(`${u} / ${p === 'Hw-test-pass' ? 'Hw-test-pass' : p} → login-error ทันที`, async () => {
        await page.locator(tid('login-username')).fill(u);
        await page.locator(tid('login-password')).fill(p);
        const [resp] = await Promise.all([
          page.waitForResponse((r) => new URL(r.url()).pathname === '/api/login'),
          page.locator(tid('login-submit')).click(),
        ]);
        expect(resp.status(), 'POST /api/login ต้องไม่สำเร็จ').not.toBe(200);
        const err = page.locator(tid('login-error'));
        await expect(err).toBeVisible();
        await expect(err).not.toHaveText(/^\s*$/);
        errors[u] = ((await err.textContent()) ?? '').trim();
        expect(new URL(page.url()).pathname).toBe('/login');
        await sleep(700);
      });
    }
    note('login-error', errors);
    await page.goto('/results');
    expect(new URL(page.url()).pathname, 'goto /results โดยไม่ล็อกอิน').toBe('/login');
    await sleep(800);
  });

  test('TC-PERM-1 staff2 ไม่เห็นรายการของ U1 · reviewer เห็นทุกเขต', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G12 · FR-08 · V14' }] }, async ({ as }) => {
    const F1 = 'a9_f7_s5_u1only.jpg';
    const F2 = 'a12_f12_s0_u2only.jpg';
    const s1 = await as('staff1');
    await caption(s1, 'TC-PERM-1 · staff1 ส่ง U1');
    await submitOK(s1, [F1]);
    const s2 = await as('staff2');
    await caption(s2, 'TC-PERM-1 · staff2 ต้องไม่เห็นแถว U1');
    await submitOK(s2, [F2]);

    const rv = await as('reviewer1');
    await caption(rv, 'TC-PERM-1 · reviewer1 เห็นทุกเขต (2 แถว)');
    await rv.goto('/results');
    await waitFinal(rv, [F1, F2]);

    await test.step('staff2 /results: U1 = 0 · U2 = 1', async () => {
      await s2.goto('/results');
      await expect(s2.locator('[data-testid="result-row"][data-unit="U2"]')).toHaveCount(1);
      await expect(s2.locator('[data-testid="result-row"][data-unit="U1"]')).toHaveCount(0);
      await expect(row(s2, F1)).toHaveCount(0);
      await sleep(800);
    });
    await test.step('staff1 /results: U2 = 0 · U1 = 1', async () => {
      await s1.goto('/results');
      await expect(s1.locator('[data-testid="result-row"][data-unit="U1"]')).toHaveCount(1);
      await expect(s1.locator('[data-testid="result-row"][data-unit="U2"]')).toHaveCount(0);
    });
    await test.step('reviewer1: 2 แถว (U1 + U2)', async () => {
      await expect(rv.locator(tid('result-row'))).toHaveCount(2);
      await expect(rv.locator('[data-testid="result-row"][data-unit="U1"]')).toHaveCount(1);
      await expect(rv.locator('[data-testid="result-row"][data-unit="U2"]')).toHaveCount(1);
      await highlight(rv, tid('result-row'));
      await sleep(1000);
    });
  });

  test('TC-PERM-2 admin1 ส่งงานและแก้ผลไม่ได้', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G12 · BR-G8 · FR-09 · V14' }] }, async ({ as, api }) => {
    const PERM = 'a9_f7_s5_perm.jpg';
    const ADM = 'a9_f7_s5_adm.jpg';
    // เงื่อนไขก่อน: staff1 ส่ง a9_f7_s5_perm.jpg จนได้ OK · จด data-id ด้วย reviewer1 (ไม่อัดวิดีโอ)
    const st1 = await api('staff1');
    await submitReq(st1, [PERM], { expect: 201 });
    const rvApi = await api('reviewer1');
    const before = byItem(await waitAllFinalReq(rvApi, 1, 60_000), PERM)[0];
    expect(before.status).toBe('OK');
    const id = before.id;

    const ad = await as('admin1');
    await caption(ad, 'TC-PERM-2 · admin1 ส่งงาน/แก้ผลไม่ได้ (403 หรือ /login)');
    const denied = await expectDenied(ad, '/submit');
    await expect(ad.locator(tid('submit-files'))).toHaveCount(0);

    const sub = await test.step('admin1 POST /api/submit → 403', async () => {
      const r = await submitReq(ad.request, [ADM]);
      expect(r.status, `admin1 POST /api/submit → ${r.status} ${r.text.slice(0, 120)}`).toBe(403);
      return r.status;
    });
    const ov = await test.step(`admin1 POST /api/items/${id}/override → 403`, async () => {
      const r = await ad.request.post(`/api/items/${id}/override`, { data: { status: 'ALERT', reason: 'admin ลองแก้ผลนะ' } });
      expect(r.status(), `override โดย admin1 → ${r.status()}`).toBe(403);
      return r.status();
    });
    const res = await expectDenied(ad, '/results');
    await expect(ad.locator(tid('override-open'))).toHaveCount(0);
    await sleep(800);

    const rv = await as('reviewer1');
    await caption(rv, 'TC-PERM-2 · reviewer1: ไม่มีแถว adm · perm ยัง OK');
    await rv.goto('/results');
    await expect(row(rv, ADM)).toHaveCount(0);
    await expect(row(rv, PERM)).toHaveAttribute('data-status', 'OK');
    await expect(row(rv, PERM)).toHaveAttribute('data-original-status', 'OK');
    await expect(rv.locator(tid('result-row'))).toHaveCount(1);
    await highlight(rv, rowSelector(PERM));
    note('perm2', { submitPage: denied, apiSubmit: sub, apiOverride: ov, resultsPage: res });
    await sleep(1000);
  });

  test('TC-PERM-3 ผู้ส่งงานเปิด /telemetry และ /report ไม่ได้ · ผู้ไม่ล็อกอินถูกพาไป /login', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G12 · FR-01 · FR-12 · V14' }] }, async ({ page, as }) => {
    const seen: unknown[] = [];
    const s1 = await as('staff1');
    await caption(s1, 'TC-PERM-3 · staff1 เปิด /telemetry /report ไม่ได้');
    for (const p of ['/telemetry', '/report']) {
      seen.push({ user: 'staff1', ...(await expectDenied(s1, p)) });
      await expect(s1.locator(tid('telemetry-pending'))).toHaveCount(0);
      await expect(s1.locator(tid('report-row'))).toHaveCount(0);
      await sleep(500);
    }
    const csv = await s1.request.get(`/api/report/csv?date=${bangkokDate()}`);
    expect(csv.status(), 'CSV ของ staff1').toBe(403);
    seen.push({ user: 'staff1', path: '/api/report/csv', status: csv.status() });

    const rv = await as('reviewer1');
    await caption(rv, 'TC-PERM-3 · reviewer1 เปิด /telemetry ไม่ได้');
    seen.push({ user: 'reviewer1', ...(await expectDenied(rv, '/telemetry')) });
    await expect(rv.locator(tid('telemetry-pending'))).toHaveCount(0);

    await caption(page, 'TC-PERM-3 · ไม่ล็อกอิน → /login');
    for (const p of ['/submit', '/results', '/report', '/telemetry']) {
      seen.push({ user: '(ไม่ล็อกอิน)', ...(await expectDenied(page, p)) });
      await expect(page.locator(tid('telemetry-pending'))).toHaveCount(0);
      await expect(page.locator(tid('report-row'))).toHaveCount(0);
      await sleep(400);
    }
    note('denied', seen);
  });

  test('TC-PERM-4 ปุ่มแก้ผลเห็นเฉพาะผู้ตรวจทาน · staff เรียก API แก้ผลไม่ได้', { tag: '@g2', annotation: [{ type: 'ref', description: 'BR-G8 · BR-G12 · FR-09 · V12' }] }, async ({ as, api }) => {
    const F = 'a7_f6_s6_perm.jpg';
    const st1 = await api('staff1');
    await submitReq(st1, [F], { expect: 201 });
    const r0 = byItem(await waitAllFinalReq(st1, 1, 60_000), F)[0];
    expect(r0.status).toBe('WARN');

    const s1 = await as('staff1');
    await caption(s1, 'TC-PERM-4 · staff1 ไม่มีปุ่มแก้ผล · API → 403');
    await s1.goto('/results');
    await expect(row(s1, F)).toHaveCount(1);
    await expect(s1.locator(tid('override-open'))).toHaveCount(0);
    const r = await s1.request.post(`/api/items/${r0.id}/override`, { data: { status: 'OK', reason: '1234567890' } });
    expect(r.status(), 'staff1 POST override').toBe(403);
    expect((await rowsReq(st1)).find((x) => x.id === r0.id)?.status, 'แถวยัง WARN หลัง staff1 ลองแก้').toBe('WARN');
    await expect(row(s1, F)).toHaveAttribute('data-status', 'WARN');
    await sleep(800);

    const rv = await as('reviewer1');
    await caption(rv, 'TC-PERM-4 · reviewer1 เห็นปุ่มแก้ผล 1 ปุ่มในแถวนี้');
    await rv.goto('/results');
    const btn = row(rv, F).locator(tid('override-open'));
    await expect(btn).toHaveCount(1);
    await expect(btn).toBeVisible();
    await highlight(rv, `${rowSelector(F)} [data-testid="override-open"]`);
    note('row', await attrs(row(rv, F)));
    await sleep(1000);
  });
});
