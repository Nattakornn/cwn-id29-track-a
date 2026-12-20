# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 07-results-system.spec.ts >> กลุ่ม 2 · 4.12–4.14 หน้าผล telemetry และระบบ >> TC-BUILD-1 build-stamp ทุกหน้ามี 4 ส่วน
- Location: tests/07-results-system.spec.ts:189:3

# Error details

```
Error: /login มี commit แบบสั้น (7–12 hex)

expect(received).toMatch(expected)

Expected pattern: /\b[0-9a-f]{7,12}\b/
Received string:  "hw-29a-9t631h · mock · unknown · 2026-12-20T01:44:49Z"
```

```
Error: /submit มี commit แบบสั้น (7–12 hex)

expect(received).toMatch(expected)

Expected pattern: /\b[0-9a-f]{7,12}\b/
Received string:  "hw-29a-9t631h · mock · unknown · 2026-12-20T01:44:51Z"
```

```
Error: /results มี commit แบบสั้น (7–12 hex)

expect(received).toMatch(expected)

Expected pattern: /\b[0-9a-f]{7,12}\b/
Received string:  "hw-29a-9t631h · mock · unknown · 2026-12-20T01:44:51Z"
```

```
Error: /report มี commit แบบสั้น (7–12 hex)

expect(received).toMatch(expected)

Expected pattern: /\b[0-9a-f]{7,12}\b/
Received string:  "hw-29a-9t631h · mock · unknown · 2026-12-20T01:44:52Z"
```

```
Error: /telemetry มี commit แบบสั้น (7–12 hex)

expect(received).toMatch(expected)

Expected pattern: /\b[0-9a-f]{7,12}\b/
Received string:  "hw-29a-9t631h · mock · unknown · 2026-12-20T01:44:53Z"
```

# Page snapshot

```yaml
- generic [active] [ref=f2e1]:
  - main [ref=f2e2]:
    - generic [ref=f2e3]:
      - strong [ref=f2e5]: CoolerCheck
      - navigation [ref=f2e6]:
        - link "ส่งงาน" [ref=f2e7] [cursor=pointer]:
          - /url: ""
        - link "ผลตรวจ" [ref=f2e8] [cursor=pointer]:
          - /url: /results
        - generic [ref=f2e9]: staff1 · ผู้ส่งงาน · U1
        - link "ออกจากระบบ" [ref=f2e10] [cursor=pointer]:
          - /url: /logout
    - generic [ref=f2e11]:
      - heading "ส่งภาพตู้แช่ · U1" [level=1] [ref=f2e12]
      - generic [ref=f2e13]:
        - generic [ref=f2e14]:
          - text: เลือกภาพ JPG หรือ PNG จำนวน 1–30 ภาพ ขนาดไม่เกิน 5 MB ต่อภาพ
          - button "เลือกภาพ JPG หรือ PNG จำนวน 1–30 ภาพ ขนาดไม่เกิน 5 MB ต่อภาพ" [ref=f2e15]
        - generic [ref=f2e16]:
          - checkbox "ส่งด่วนทั้งชุด (สูงสุด 5 ภาพ)" [ref=f2e17]
          - text: ส่งด่วนทั้งชุด (สูงสุด 5 ภาพ)
        - button "ส่งภาพตรวจ" [ref=f2e18] [cursor=pointer]
    - generic [ref=f2e19]: hw-29a-9t631h · mock · unknown · 2026-12-20T01:44:51Z
  - generic: TC-BUILD-1 · /submit
  - alert [ref=f2e20]
```

# Test source

```ts
  101 |     await caption(adm, 'TC-RES-2 · data-upstream ตรงกับ upstream-row');
  102 |     await adm.goto('/telemetry');
  103 |     const ups = (await upstreamRows(adm)).map((u) => u.upstream);
  104 |     for (const r of rows) expect(ups, `${r.item} upstream ${r.upstream} อยู่ใน upstream-row`).toContain(r.upstream);
  105 |     const log = logLines();
  106 |     for (const r of rows) {
  107 |       const line = log.find((l) => l.split('|')[0] === r['request-id']);
  108 |       expect(line, `request_id ${r['request-id']} อยู่คอลัมน์แรกของ nginx_access.log`).toBeTruthy();
  109 |       expect(line).toMatch(/\|hw-29a-9t631h$/);
  110 |     }
  111 |     note('upstreams', ups);
  112 |     await sleep(1000);
  113 |   });
  114 | 
  115 |   test('TC-PERF-1 ชุด 30 ภาพได้สถานะสุดท้ายครบภายใน 60 วินาที', { tag: '@g2', annotation: [{ type: 'ref', description: 'NFR-05 · FR-08 · FR-05' }] }, async ({ page }) => {
  116 |     const names = seqNames('a9_f7_s5_t', 1, 30, 2);
  117 |     for (const n of names) img(n);
  118 |     await caption(page, 'TC-PERF-1 · 30 ภาพ → OK ครบ ≤ 60 วินาที');
  119 |     await login(page, 'staff1');
  120 |     const resp = await submitUI(page, names);
  121 |     const t0 = Date.now();
  122 |     expect(resp.status()).toBe(201);
  123 |     await page.waitForURL('**/results');
  124 |     await waitFinal(page, names, 60_000);
  125 |     const ms = Date.now() - t0;
  126 |     note('elapsedMs', ms);
  127 |     expect(ms, 'เวลาตั้งแต่ 201 ถึงครบ 30 แถว (ms)').toBeLessThanOrEqual(60_000);
  128 |     const rows = await readRows(page);
  129 |     expect(rows.length).toBe(30);
  130 |     expect(rows.filter((r) => r.status === 'ERROR').length, 'ERROR').toBe(0);
  131 |     for (const r of rows) expect.soft(r.status, r.item).toBe('OK');
  132 |     await sleep(1200);
  133 |   });
  134 | 
  135 |   // ------------------------------------------------------------------ 4.13 telemetry · กระจายงาน
  136 |   test('TC-TEL-1 telemetry-pending = จำนวนปกติที่ค้าง (ไม่นับด่วน)', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-12 · BR-G6' }] }, async ({ as, request }) => {
  137 |     await pause(request, true);
  138 |     const s1 = await as('staff1');
  139 |     await caption(s1, 'TC-TEL-1 · staff1 ปกติ 7');
  140 |     await submitOK(s1, seqNames('a9_f7_s5_tp', 1, 7));
  141 |     const s2 = await as('staff2');
  142 |     await caption(s2, 'TC-TEL-1 · staff2 ด่วน 3');
  143 |     await submitOK(s2, seqNames('a9_f7_s5_tu', 1, 3), { urgent: true });
  144 |     const adm = await as('admin1');
  145 |     await caption(adm, 'TC-TEL-1 · pending 7 (ไม่นับด่วน) → 0 · upstream 2 แถว');
  146 |     await adm.goto('/telemetry');
  147 |     const pending = adm.locator(tid('telemetry-pending'));
  148 |     await expect(pending).toHaveText('7');
  149 |     await sleep(1000);
  150 |     await adm.evaluate(() => ((window as unknown as { __e2eNoReload: string }).__e2eNoReload = 'same-document'));
  151 |     await pause(request, false);
  152 |     await expect(pending, 'ลดเป็น 0 ภายใน 30 วินาที (ไม่ reload)').toHaveText('0', { timeout: 30_000 });
  153 |     await expect(adm.locator(tid('upstream-row')), 'upstream-row').toHaveCount(2, { timeout: 30_000 });
  154 |     expect(await adm.evaluate(() => (window as unknown as { __e2eNoReload?: string }).__e2eNoReload)).toBe('same-document');
  155 |     note('upstreams', await upstreamRows(adm));
  156 |     await sleep(1200);
  157 |   });
  158 | 
  159 |   test('TC-LB-1 30 รายการกระจายไป 2 upstream', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-12 · FR-05 · NFR-04 · V15' }] }, async ({ page, as }) => {
  160 |     const names = seqNames('a9_f7_s5_lb', 1, 30, 2);
  161 |     for (const n of names) img(n);
  162 |     const mark = logLines().length;
  163 |     await caption(page, 'TC-LB-1 · 30 ภาพ → 2 upstream');
  164 |     await login(page, 'staff1');
  165 |     await submitOK(page, names);
  166 |     await waitFinal(page, names);
  167 |     const adm = await as('admin1');
  168 |     await caption(adm, 'TC-LB-1 · upstream-row 2 แถว · up · count รวม 30');
  169 |     await adm.goto('/telemetry');
  170 |     await expect(adm.locator(tid('upstream-row'))).toHaveCount(2);
  171 |     const ups = await upstreamRows(adm);
  172 |     for (const u of ups) {
  173 |       expect(u.count, `${u.upstream} data-count`).toBeGreaterThan(0);
  174 |       expect(u.state, `${u.upstream} data-state`).toBe('up');
  175 |     }
  176 |     expect(ups.reduce((s, u) => s + u.count, 0), 'ผลรวม data-count').toBe(30);
  177 |     await highlight(adm, tid('upstream-row'));
  178 |     const fresh = logLines().slice(mark);
  179 |     const addrs = [...new Set(fresh.map((l) => l.split('|')[2]))];
  180 |     note('telemetry', ups);
  181 |     note('nginx', { newLines: fresh.length, upstreamAddrs: addrs });
  182 |     expect.soft(fresh.length, 'บรรทัดใหม่ใน nginx_access.log').toBe(30);
  183 |     expect(addrs.length, 'ที่อยู่ upstream ไม่ซ้ำในล็อก').toBe(2);
  184 |     expect(fresh.every((l) => l.endsWith('hw-29a-9t631h')), 'ทุกบรรทัดลงท้าย hw-29a-9t631h').toBe(true);
  185 |     await sleep(1500);
  186 |   });
  187 | 
  188 |   // ------------------------------------------------------------------ 4.14 ระบบ
  189 |   test('TC-BUILD-1 build-stamp ทุกหน้ามี 4 ส่วน', { tag: '@g2', annotation: [{ type: 'ref', description: 'FR-13' }] }, async ({ page, as }) => {
  190 |     const seen: Record<string, string>[] = [];
  191 |     const check = async (p: Page, who: string, url: string) => {
  192 |       await p.goto(url);
  193 |       const stamp = p.locator(tid('build-stamp'));
  194 |       await expect(stamp, `${who} ${url} build-stamp 1 ชิ้น`).toHaveCount(1);
  195 |       const text = ((await stamp.textContent()) ?? '').trim();
  196 |       seen.push({ who, url, text });
  197 |       await stamp.scrollIntoViewIfNeeded();
  198 |       await highlight(p, tid('build-stamp'));
  199 |       expect.soft(text, `${url} มี STUDENT_TAG`).toContain('hw-29a-9t631h');
  200 |       expect.soft(text, `${url} มีโหมด mock`).toContain('mock');
> 201 |       expect.soft(text, `${url} มี commit แบบสั้น (7–12 hex)`).toMatch(/\b[0-9a-f]{7,12}\b/);
      |                                                                ^ Error: /telemetry มี commit แบบสั้น (7–12 hex)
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
  298 |     expect(container, 'BUG_MODE ใน container web').toBe('0');
  299 | 
  300 |     // ผลกลุ่ม 1 ของรอบนี้ด้วยข้อมูลสดหลัง reset ของข้อนี้เอง (22 ไฟล์ค่าขอบ) [D03-01]
  301 |     const EXPECT: Record<string, string> = {
```