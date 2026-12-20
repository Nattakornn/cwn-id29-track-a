# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 04-dispatcher-g4-g6.spec.ts >> กลุ่ม 2 · 4.4–4.6 Dispatcher G4 · G5 · G6 >> TC-G6-3 คิวเต็มแล้วชุดด่วนยังรับ · Retry-After ตามสูตร (P + n = 209 → 120)
- Location: tests/04-dispatcher-g4-g6.spec.ts:217:3

# Error details

```
Error: submitAPI 20 ไฟล์ → 429 {"error":"คิวเต็ม ลองใหม่ใน 60 วินาที","rule":"G6","retryAfter":60}

expect(received).toBe(expected) // Object.is equality

Expected: 201
Received: 429
```

# Test source

```ts
  47  |   await page.locator(tid('login-password')).fill(password);
  48  |   await page.locator(tid('login-submit')).click();
  49  |   await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15_000 });
  50  | }
  51  | 
  52  | /** login ตามบทบาท (staffU1 · staffU2 · reviewer · admin) */
  53  | export async function loginAs(page: Page, role: Role): Promise<User> {
  54  |   const user = ROLE_USER[role];
  55  |   await login(page, user);
  56  |   return user;
  57  | }
  58  | 
  59  | // ---------------------------------------------------------------------------
  60  | // ส่งงาน
  61  | // ---------------------------------------------------------------------------
  62  | /** ชื่อไฟล์ (สร้างภาพตาม TEST-DATA) · path · หรือ payload {name,mimeType,buffer} */
  63  | export type FileArg = string | FilePayload;
  64  | 
  65  | function toInputFiles(files: FileArg[]): (string | FilePayload)[] {
  66  |   return files.map((f) => (typeof f === 'string' && !path.isAbsolute(f) ? img(f) : f));
  67  | }
  68  | 
  69  | function toPayloads(files: FileArg[]): FilePayload[] {
  70  |   return files.map((f) => {
  71  |     if (typeof f !== 'string') return f;
  72  |     const p = path.isAbsolute(f) ? f : img(f);
  73  |     return { name: path.basename(p), mimeType: mimeOf(p), buffer: fs.readFileSync(p) };
  74  |   });
  75  | }
  76  | 
  77  | const isSubmitPost = (r: Response) => new URL(r.url()).pathname === '/api/submit' && r.request().method() === 'POST';
  78  | 
  79  | async function fillSubmitForm(page: Page, files: FileArg[], urgent: boolean): Promise<void> {
  80  |   if (new URL(page.url()).pathname !== '/submit') await page.goto('/submit');
  81  |   if (files.length) await page.locator(tid('submit-files')).setInputFiles(toInputFiles(files));
  82  |   if (urgent) await page.locator(tid('submit-urgent')).check();
  83  | }
  84  | 
  85  | /**
  86  |  * ส่งชุดผ่าน UI ที่ต้องส่ง POST จริง (ชุดที่ UI รับ ≤ 30 ไฟล์) · คืน Response ของ POST /api/submit
  87  |  * (ตรวจ status / header retry-after ได้) · เมื่อได้ 201 เว็บจะพาไป /results เอง
  88  |  */
  89  | export async function submitUI(page: Page, files: FileArg[], { urgent = false } = {}): Promise<Response> {
  90  |   await fillSubmitForm(page, files, urgent);
  91  |   const [resp] = await Promise.all([page.waitForResponse(isSubmitPost), page.locator(tid('submit-send')).click()]);
  92  |   return resp;
  93  | }
  94  | 
  95  | export type RejectResult = { status: number | null; retryAfter: string | null; errorText: string; navigatedToResults: boolean };
  96  | 
  97  | /**
  98  |  * กรณีที่คาดว่าถูกปฏิเสธ: race ระหว่าง submit-error แสดง กับการถูกพาไป /results (แปลว่าถูกรับ)
  99  |  * ไม่รอ POST อย่างเดียว (UI อาจปฏิเสธก่อนส่ง) · คืนค่าดิบให้แต่ละข้อ assert เอง [D03-02]
  100 |  */
  101 | export async function submitUIExpectReject(page: Page, files: FileArg[], { urgent = false } = {}): Promise<RejectResult> {
  102 |   await fillSubmitForm(page, files, urgent);
  103 |   let resp: Response | null = null;
  104 |   const respP = page
  105 |     .waitForResponse(isSubmitPost, { timeout: 20_000 })
  106 |     .then((r) => (resp = r))
  107 |     .catch(() => null);
  108 |   await page.locator(tid('submit-send')).click();
  109 |   const err = page.locator(tid('submit-error'));
  110 |   const outcome = await Promise.race([
  111 |     err.waitFor({ state: 'visible', timeout: 20_000 }).then(() => 'error' as const),
  112 |     page.waitForURL('**/results', { timeout: 20_000 }).then(() => 'results' as const),
  113 |   ]).catch(() => 'timeout' as const);
  114 |   await Promise.race([respP, page.waitForTimeout(1000)]);
  115 |   const r = resp as Response | null;
  116 |   return {
  117 |     status: r ? r.status() : null,
  118 |     retryAfter: r ? (r.headers()['retry-after'] ?? null) : null,
  119 |     errorText: outcome === 'error' ? ((await err.textContent()) ?? '').trim() : '',
  120 |     navigatedToResults: outcome === 'results',
  121 |   };
  122 | }
  123 | 
  124 | export type ApiSubmitResult = { status: number; retryAfter: string | null; json: any; text: string };
  125 | 
  126 | /**
  127 |  * ส่งชุดด้วย API (สร้างข้อมูลจำนวนมาก · ส่งดิบ 0/31/ขนาดเกิน) ด้วย cookie ของบัญชีที่ page ล็อกอินอยู่
  128 |  * (page.request ใช้ cookie ร่วมกับ browser context) · ไม่ assert ในตัวเว้นแต่ส่ง `expect`
  129 |  */
  130 | export async function submitAPI(
  131 |   page: Page,
  132 |   files: FileArg[],
  133 |   { urgent = false, expect: expected }: { urgent?: boolean; expect?: number } = {},
  134 | ): Promise<ApiSubmitResult> {
  135 |   const form = new FormData();
  136 |   for (const f of toPayloads(files)) form.append('files', new File([f.buffer], f.name, { type: f.mimeType }));
  137 |   if (urgent) form.append('urgent', 'on');
  138 |   const r = await page.request.post('/api/submit', { multipart: form, headers: { accept: 'application/json' } });
  139 |   const text = await r.text();
  140 |   let json: any = null;
  141 |   try {
  142 |     json = JSON.parse(text);
  143 |   } catch {
  144 |     /* ไม่ใช่ JSON */
  145 |   }
  146 |   const out = { status: r.status(), retryAfter: r.headers()['retry-after'] ?? null, json, text };
> 147 |   if (expected !== undefined) expect(out.status, `submitAPI ${files.length} ไฟล์ → ${out.status} ${text.slice(0, 200)}`).toBe(expected);
      |                                                                                                                          ^ Error: submitAPI 20 ไฟล์ → 429 {"error":"คิวเต็ม ลองใหม่ใน 60 วินาที","rule":"G6","retryAfter":60}
  148 |   return out;
  149 | }
  150 | 
  151 | // ---------------------------------------------------------------------------
  152 | // หน้าผล
  153 | // ---------------------------------------------------------------------------
  154 | /** แถวผลของไฟล์ (data-item = ชื่อไฟล์รวมนามสกุล) */
  155 | export function row(page: Page, name: string): Locator {
  156 |   return page.locator(`[data-testid="result-row"][data-item="${name}"]`);
  157 | }
  158 | /** แถวผลตาม data-id (ใช้เมื่อชื่อไฟล์ซ้ำ) */
  159 | export function rowById(page: Page, id: string): Locator {
  160 |   return page.locator(`[data-testid="result-row"][data-id="${id}"]`);
  161 | }
  162 | 
  163 | type RowSnap = { id: string | null; item: string | null; status: string | null };
  164 | async function snapRows(page: Page): Promise<RowSnap[] | null> {
  165 |   try {
  166 |     return await page
  167 |       .locator(tid('result-row'))
  168 |       .evaluateAll((els) =>
  169 |         els.map((e) => ({ id: e.getAttribute('data-id'), item: e.getAttribute('data-item'), status: e.getAttribute('data-status') })),
  170 |       );
  171 |   } catch {
  172 |     return null; // หน้ากำลังเปลี่ยน
  173 |   }
  174 | }
  175 | 
  176 | /**
  177 |  * อยู่หน้า /results แล้ว expect.poll (ไม่ reload · หน้า poll เองทุก 2 วินาที) จนทุกไฟล์มีสถานะสุดท้าย
  178 |  * ผู้เรียกต้องเปิด /results ด้วยบัญชีที่เห็นแถวนั้นก่อน
  179 |  */
  180 | export async function waitFinal(page: Page, names: string[], timeout = 60_000): Promise<void> {
  181 |   await expect
  182 |     .poll(
  183 |       async () => {
  184 |         const rows = await snapRows(page);
  185 |         if (!rows) return ['(หน้ายังไม่พร้อม)'];
  186 |         return names.filter((n) => {
  187 |           const mine = rows.filter((r) => r.item === n);
  188 |           return mine.length === 0 || mine.some((r) => !FINAL_STATUSES.includes(r.status as FinalStatus));
  189 |         });
  190 |       },
  191 |       { timeout, intervals: [250, 500, 1000], message: `รายการที่ยังไม่ถึงสถานะสุดท้ายภายใน ${timeout / 1000} วินาที` },
  192 |     )
  193 |     .toEqual([]);
  194 | }
  195 | 
  196 | /** เหมือน waitFinal แต่อ้าง data-id (ชื่อไฟล์ซ้ำ) */
  197 | export async function waitFinalIds(page: Page, ids: string[], timeout = 60_000): Promise<void> {
  198 |   await expect
  199 |     .poll(
  200 |       async () => {
  201 |         const rows = await snapRows(page);
  202 |         if (!rows) return ['(หน้ายังไม่พร้อม)'];
  203 |         return ids.filter((id) => {
  204 |           const r = rows.find((x) => x.id === id);
  205 |           return !r || !FINAL_STATUSES.includes(r.status as FinalStatus);
  206 |         });
  207 |       },
  208 |       { timeout, intervals: [250, 500, 1000], message: `data-id ที่ยังไม่ถึงสถานะสุดท้ายภายใน ${timeout / 1000} วินาที` },
  209 |     )
  210 |     .toEqual([]);
  211 | }
  212 | 
  213 | /** อ่านแอตทริบิวต์ทั้งหมดของ result-row ทุกแถวในหน้า (ใช้เรียงตาม data-seq ฯลฯ) */
  214 | export async function readRows(page: Page): Promise<Record<string, string>[]> {
  215 |   return page.locator(tid('result-row')).evaluateAll((els) =>
  216 |     els.map((e) => Object.fromEntries([...e.attributes].filter((a) => a.name.startsWith('data-')).map((a) => [a.name.slice(5), a.value]))),
  217 |   );
  218 | }
  219 | 
  220 | /** แถวรายงานของเขต */
  221 | export function reportRow(page: Page, unit: string): Locator {
  222 |   return page.locator(`[data-testid="report-row"][data-unit="${unit}"]`);
  223 | }
  224 | 
  225 | /** แถว upstream ใน /telemetry */
  226 | export async function upstreamRows(page: Page): Promise<{ upstream: string; state: string; count: number }[]> {
  227 |   return page.locator(tid('upstream-row')).evaluateAll((els) =>
  228 |     els.map((e) => ({
  229 |       upstream: e.getAttribute('data-upstream') ?? '',
  230 |       state: e.getAttribute('data-state') ?? '',
  231 |       count: Number(e.getAttribute('data-count') ?? 'NaN'),
  232 |     })),
  233 |   );
  234 | }
  235 | 
  236 | /** อ่าน telemetry-pending (ต้องเป็นบัญชีที่เปิด /telemetry ได้ เช่น admin1) โดยไม่เปลี่ยนหน้า */
  237 | export async function readPending(page: Page): Promise<number> {
  238 |   const r = await page.request.get('/telemetry', { headers: { 'cache-control': 'no-store' } });
  239 |   const m = /data-testid="telemetry-pending"[^>]*>(\d+)</.exec(await r.text());
  240 |   if (!m) throw new Error(`อ่าน telemetry-pending ไม่ได้ (HTTP ${r.status()})`);
  241 |   return Number(m[1]);
  242 | }
  243 | 
  244 | /** รอจนจำนวนปกติค้าง P ≤ p (TC-RES-1) [D03-03] */
  245 | export async function waitQueueBelow(page: Page, p: number, timeout = 120_000): Promise<number> {
  246 |   let last = -1;
  247 |   await expect
```