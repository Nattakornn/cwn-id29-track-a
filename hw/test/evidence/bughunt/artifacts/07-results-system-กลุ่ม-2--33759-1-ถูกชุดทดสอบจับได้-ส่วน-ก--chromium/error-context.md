# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 07-results-system.spec.ts >> กลุ่ม 2 · 4.12–4.14 หน้าผล telemetry และระบบ >> TC-BUGMODE-1 ค่าเริ่มต้น BUG_MODE=0 และโหมด BUG_MODE=1 ถูกชุดทดสอบจับได้ (ส่วน ก)
- Location: tests/07-results-system.spec.ts:292:3

# Error details

```
Error: BUG_MODE ใน container web

expect(received).toBe(expected) // Object.is equality

Expected: "0"
Received: "1"
```

# Test source

```ts
  198 |       await highlight(p, tid('build-stamp'));
  199 |       expect.soft(text, `${url} มี STUDENT_TAG`).toContain('hw-29a-9t631h');
  200 |       expect.soft(text, `${url} มีโหมด mock`).toContain('mock');
  201 |       expect.soft(text, `${url} มี commit แบบสั้น (7–12 hex)`).toMatch(/\b[0-9a-f]{7,12}\b/);
  202 |       const m = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?Z/.exec(text);
  203 |       expect.soft(m, `${url} มีเวลา UTC`).not.toBeNull();
  204 |       if (m) expect.soft(Math.abs(Date.parse(m[0]) - Date.now()), `${url} เวลา UTC ห่างนาฬิกาเครื่องทดสอบ (ms)`).toBeLessThanOrEqual(120_000);
  205 |       await sleep(600);
  206 |     };
  207 |     await caption(page, 'TC-BUILD-1 · build-stamp: tag · mock · commit · UTC');
  208 |     await check(page, '(ไม่ล็อกอิน)', '/login');
  209 |     const s1 = await as('staff1');
  210 |     await caption(s1, 'TC-BUILD-1 · /submit');
  211 |     await check(s1, 'staff1', '/submit');
  212 |     const rv = await as('reviewer1');
  213 |     await caption(rv, 'TC-BUILD-1 · /results · /report');
  214 |     await check(rv, 'reviewer1', '/results');
  215 |     await check(rv, 'reviewer1', '/report');
  216 |     const adm = await as('admin1');
  217 |     await caption(adm, 'TC-BUILD-1 · /telemetry');
  218 |     await check(adm, 'admin1', '/telemetry');
  219 |     note('build-stamp', seen);
  220 |   });
  221 | 
  222 |   test('TC-HEALTH-1 /api/health ตอบ 200 {"status":"ok"}', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-16 · NFR-06 · V1' }] }, async ({ page, request }) => {
  223 |     const r = await request.get('/api/health');
  224 |     expect(r.status()).toBe(200);
  225 |     const body = await r.json();
  226 |     expect(body).toEqual({ status: 'ok' });
  227 |     note('health', { status: r.status(), body, contentType: r.headers()['content-type'] });
  228 |     const resp = await page.goto('/api/health'); // ไม่ล็อกอิน · อัดหลักฐาน
  229 |     expect(resp?.status()).toBe(200);
  230 |     expect(new URL(page.url()).pathname).toBe('/api/health');
  231 |     await expect(page.locator('body')).toContainText('"status":"ok"');
  232 |     await sleep(1500);
  233 |   });
  234 | 
  235 |   test('TC-API-1 API ทดสอบต้องมี key · reset ล้างข้อมูลและตั้ง data-seq ใหม่', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-15 · BR-G4' }] }, async ({ as, api, request }) => {
  236 |     const KA = 'a9_f7_s5_k_a.jpg';
  237 |     const KB = 'a9_f7_s5_k_b.jpg';
  238 |     const KC = 'a9_f7_s5_k_c.jpg';
  239 |     const st1 = await api('staff1');
  240 |     const rvApi = await api('reviewer1');
  241 |     await submitReq(st1, [KA], { expect: 201 });
  242 |     const ka = (await waitAllFinalReq(rvApi, 1, 60_000))[0];
  243 |     expect(ka.seq, `${KA} data-seq`).toBe('1');
  244 | 
  245 |     const rv = await as('reviewer1');
  246 |     await caption(rv, 'TC-API-1 · ไม่มี key / key ผิด → 403 · แถวยังอยู่');
  247 |     await rv.goto('/results');
  248 |     await expect(row(rv, KA)).toHaveCount(1);
  249 |     await highlight(rv, rowSelector(KA));
  250 |     const log: Record<string, number> = {};
  251 |     const stillThere = async (label: string) =>
  252 |       expect((await rowsReq(rvApi)).some((r) => r.item === KA), `${KA} ยังอยู่ทันทีหลัง ${label}`).toBe(true);
  253 | 
  254 |     let r = await request.post('/api/test/reset');
  255 |     log['reset ไม่มี key'] = r.status();
  256 |     expect(r.status(), 'reset ไม่มี key').toBe(403);
  257 |     await stillThere('reset ไม่มี key');
  258 |     r = await request.post('/api/test/reset', { headers: { 'X-Test-Key': 'wrong' } });
  259 |     log['reset key ผิด'] = r.status();
  260 |     expect(r.status(), 'reset key ผิด').toBe(403);
  261 |     await stillThere('reset key ผิด');
  262 |     r = await request.post('/api/test/dispatcher', { data: { paused: true } });
  263 |     log['dispatcher ไม่มี key'] = r.status();
  264 |     expect(r.status(), 'dispatcher ไม่มี key').toBe(403);
  265 |     r = await request.post('/api/test/dispatcher', { headers: { 'X-Test-Key': 'wrong' }, data: { paused: true } });
  266 |     log['dispatcher key ผิด'] = r.status();
  267 |     expect(r.status(), 'dispatcher key ผิด').toBe(403);
  268 |     await submitReq(st1, [KC], { expect: 201 });
  269 |     const two = await waitAllFinalReq(rvApi, 2, 30_000); // คิวยังเดิน (ไม่ค้าง QUEUED)
  270 |     expect(two.find((x) => x.item === KC)?.status, `${KC} จบได้ (dispatcher ไม่ถูกหยุด)`).toBe('OK');
  271 |     await expect(row(rv, KC)).toHaveCount(1, { timeout: 10_000 });
  272 |     await sleep(600);
  273 |     r = await request.post('/api/test/dispatcher', { headers: { 'X-Test-Key': TEST_KEY }, data: { paused: 'yes' } });
  274 |     log['dispatcher body ผิดรูป'] = r.status();
  275 |     expect(r.status(), 'dispatcher {"paused":"yes"}').toBe(400);
  276 | 
  277 |     await caption(rv, 'TC-API-1 · reset ด้วย key ถูก → 0 แถว · แถวใหม่ seq 1');
  278 |     r = await request.post('/api/test/reset', { headers: { 'X-Test-Key': TEST_KEY } });
  279 |     log['reset key ถูก'] = r.status();
  280 |     expect(r.status(), 'reset key ถูก').toBe(200);
  281 |     expect((await rowsReq(rvApi)).length, 'result-row หลัง reset').toBe(0);
  282 |     await expect(rv.locator(tid('result-row'))).toHaveCount(0, { timeout: 10_000 });
  283 |     await sleep(600);
  284 |     await submitReq(st1, [KB], { expect: 201 });
  285 |     await waitFinal(rv, [KB], 60_000);
  286 |     await expect(row(rv, KB)).toHaveAttribute('data-seq', '1');
  287 |     await highlight(rv, rowSelector(KB));
  288 |     note('http', log);
  289 |     await sleep(1200);
  290 |   });
  291 | 
  292 |   test('TC-BUGMODE-1 ค่าเริ่มต้น BUG_MODE=0 และโหมด BUG_MODE=1 ถูกชุดทดสอบจับได้ (ส่วน ก)', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-17 · V17 · ส่วน (ข) รันในบล็อก D08' }] }, async ({ page }) => {
  293 |     const example = fs.readFileSync(path.join(APP_DIR, '.env.example'), 'utf8');
  294 |     const exVal = /^BUG_MODE=(.*)$/m.exec(example)?.[1]?.trim();
  295 |     const container = compose('exec', '-T', 'web', 'printenv', 'BUG_MODE').trim();
  296 |     note('BUG_MODE', { envExample: exVal, container });
  297 |     expect(exVal, 'BUG_MODE ใน app/.env.example').toBe('0');
> 298 |     expect(container, 'BUG_MODE ใน container web').toBe('0');
      |                                                    ^ Error: BUG_MODE ใน container web
  299 | 
  300 |     // ผลกลุ่ม 1 ของรอบนี้ด้วยข้อมูลสดหลัง reset ของข้อนี้เอง (22 ไฟล์ค่าขอบ) [D03-01]
  301 |     const EXPECT: Record<string, string> = {
  302 |       'a3_f3_s3.jpg': 'ALERT', 'a4_f3_s3.jpg': 'WARN', 'a5_f3_s3.jpg': 'WARN', 'a7_f6_s6.jpg': 'WARN', 'a8_f6_s6.jpg': 'OK',
  303 |       'a9_f6_s6.jpg': 'OK', 'a12_f12_s0.jpg': 'ALERT', 'a12_f12_s1.jpg': 'WARN', 'a12_f12_s2.jpg': 'WARN', 'a12_f12_s3.jpg': 'OK',
  304 |       'a12_f12_s4.jpg': 'OK', 'a0_f0_s0.jpg': 'INVALID', 'a1_f0_s0.jpg': 'ALERT', 'a1_f1_s0.jpg': 'ALERT', 'a20_f18_s6.jpg': 'OK',
  305 |       'a20_f19_s6.jpg': 'OK', 'a20_f20_s6.jpg': 'INVALID', 'a0_f0_s0_p.jpg': 'INVALID', 'a30_f15_s1.jpg': 'INVALID',
  306 |       'a3_f3_s3_p.jpg': 'ALERT', 'cooler.jpg': 'OK', 'a4_f3_s2.jpg': 'ALERT',
  307 |     };
  308 |     await caption(page, `TC-BUGMODE-1 · BUG_MODE=${container} · ค่าขอบกลุ่ม 1 ตามคาด`);
  309 |     await login(page, 'staff1');
  310 |     await setupDefaultsSeq(page);
  311 |     await page.goto('/results');
  312 |     await waitFinal(page, Object.keys(EXPECT));
  313 |     const got = Object.fromEntries((await readRows(page)).map((r) => [r.item, r.status]));
  314 |     note('statuses', got);
  315 |     for (const [f, st] of Object.entries(EXPECT)) expect.soft(got[f], f).toBe(st);
  316 |     expect(Object.entries(EXPECT).filter(([f, st]) => got[f] !== st), 'ไฟล์ที่ผลไม่ตรง').toEqual([]);
  317 |     await sleep(1500);
  318 |   });
  319 | });
  320 | 
```