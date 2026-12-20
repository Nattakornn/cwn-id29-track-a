# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 04-dispatcher-g4-g6.spec.ts >> กลุ่ม 2 · 4.4–4.6 Dispatcher G4 · G5 · G6 >> TC-G6-1 P + n = 199 และ 200 ถูกรับ · P นับทั้งระบบ
- Location: tests/04-dispatcher-g4-g6.spec.ts:171:3

# Error details

```
Error: POST /api/submit (1 ไฟล์) → 429

expect(received).toBe(expected) // Object.is equality

Expected: 201
Received: 429
```

# Page snapshot

```yaml
- generic [active] [ref=f3e1]:
  - main [ref=f3e2]:
    - generic [ref=f3e3]:
      - strong [ref=f3e5]: CoolerCheck
      - navigation [ref=f3e6]:
        - link "ส่งงาน" [ref=f3e7] [cursor=pointer]:
          - /url: ""
        - link "ผลตรวจ" [ref=f3e8] [cursor=pointer]:
          - /url: /results
        - generic [ref=f3e9]: staff2 · ผู้ส่งงาน · U2
        - link "ออกจากระบบ" [ref=f3e10] [cursor=pointer]:
          - /url: /logout
    - generic [ref=f3e11]:
      - heading "ส่งภาพตู้แช่ · U2" [level=1] [ref=f3e12]
      - generic [ref=f3e13]:
        - generic [ref=f3e14]:
          - text: เลือกภาพ JPG หรือ PNG จำนวน 1–30 ภาพ ขนาดไม่เกิน 5 MB ต่อภาพ
          - button "เลือกภาพ JPG หรือ PNG จำนวน 1–30 ภาพ ขนาดไม่เกิน 5 MB ต่อภาพ" [ref=f3e15]
        - generic [ref=f3e16]:
          - checkbox "ส่งด่วนทั้งชุด (สูงสุด 5 ภาพ)" [ref=f3e17]
          - text: ส่งด่วนทั้งชุด (สูงสุด 5 ภาพ)
        - button "ส่งภาพตรวจ" [ref=f3e18] [cursor=pointer]
        - alert [ref=f3e19]: คิวเต็ม ลองใหม่ใน 60 วินาที
    - generic [ref=f3e20]: hw-29a-9t631h · mock · unknown · 2026-12-20T01:43:06Z
  - generic: TC-G6-1 · P = 198 · ส่ง 1 (P+n = 199) และ 1 (= 200) → 201
  - alert [ref=f3e21]
```

# Test source

```ts
  1   | // Helper เพิ่มเติมของกลุ่ม 2 (D06) · ต่อยอดจาก lib/test.ts และ lib/helpers.ts ของ D05 โดยไม่แก้ไฟล์เดิม
  2   | //
  3   | //  - fixture `api(user)` : APIRequestContext ที่ล็อกอินแล้ว (POST /api/login) · ใช้สร้างข้อมูลจำนวนมาก/รอผล
  4   | //    โดยไม่อัดวิดีโอ (TEST-PLAN §2.3: ช่วงสร้างข้อมูลผ่าน API ไม่ต้องอัด) · ปิดให้เองตอนจบข้อ
  5   | //  - อ่าน result-row / telemetry-pending จาก HTML ของหน้าเว็บ (ไม่เปลี่ยนหน้าที่กำลังอัด)
  6   | //  - submitOK (UI ส่งแล้วต้องได้ 201) · expectDenied (หน้า → /login หรือ 403) · override ผ่านกล่อง UI
  7   | //  - nginx_access.log · psql ใน container db · รอ mock-ai กลับมาพร้อม (failover)
  8   | // ทุกค่าที่ใช้เป็นค่าโหมดจำลองที่เปิดเผยใน .env.example (ไม่มีความลับจริง)
  9   | import fs from 'node:fs';
  10  | import path from 'node:path';
  11  | import type { APIRequestContext, Locator, Page, Response } from '@playwright/test';
  12  | import { test as base, expect } from './test';
  13  | import { APP_DIR, PASSWORD } from './env';
  14  | import {
  15  |   compose,
  16  |   FINAL_STATUSES,
  17  |   readPending,
  18  |   row,
  19  |   submitAPI,
  20  |   submitUI,
  21  |   type ApiSubmitResult,
  22  |   type FileArg,
  23  |   type User,
  24  | } from './helpers';
  25  | import { img } from './fixtures';
  26  | 
  27  | type G2Fixtures = {
  28  |   /** APIRequestContext ของบัญชี `user` ที่ล็อกอินแล้ว (ไม่อัดวิดีโอ) */
  29  |   api: (user: User) => Promise<APIRequestContext>;
  30  | };
  31  | 
  32  | export const test = base.extend<G2Fixtures>({
  33  |   api: async ({ playwright, baseURL }, use) => {
  34  |     const made: APIRequestContext[] = [];
  35  |     await use(async (user: User) => {
  36  |       const ctx = await playwright.request.newContext({ baseURL });
  37  |       made.push(ctx);
  38  |       const r = await ctx.post('/api/login', { data: { username: user, password: PASSWORD } });
  39  |       expect(r.status(), `POST /api/login (${user}) → ${r.status()}`).toBe(200);
  40  |       return ctx;
  41  |     });
  42  |     for (const c of made) await c.dispose().catch(() => undefined);
  43  |   },
  44  | });
  45  | export { expect };
  46  | 
  47  | const tid = (id: string) => `[data-testid="${id}"]`;
  48  | export type Row = Record<string, string>;
  49  | 
  50  | // ---------------------------------------------------------------------------
  51  | // ส่งงาน
  52  | // ---------------------------------------------------------------------------
  53  | /** submitAPI ของ D05 กับ APIRequestContext (cookie ของบัญชีนั้น) · คืนสถานะดิบ */
  54  | export function submitReq(
  55  |   ctx: APIRequestContext,
  56  |   files: FileArg[],
  57  |   opts: { urgent?: boolean; expect?: number } = {},
  58  | ): Promise<ApiSubmitResult> {
  59  |   return submitAPI({ request: ctx } as unknown as Page, files, opts);
  60  | }
  61  | 
  62  | /** ส่งหลายชุด (ชุดละ ≤ 30) ด้วย API และ assert 201 ทุกชุด */
  63  | export async function submitChunks(ctx: APIRequestContext, files: FileArg[], size = 30): Promise<void> {
  64  |   for (let i = 0; i < files.length; i += size) await submitReq(ctx, files.slice(i, i + size), { expect: 201 });
  65  | }
  66  | 
  67  | /** UI ส่งชุดที่ต้องถูกรับ: response 201 → เว็บพาไป /results เอง · submit-error ไม่แสดง */
  68  | export async function submitOK(page: Page, files: FileArg[], opts: { urgent?: boolean } = {}): Promise<Response> {
  69  |   for (const f of files) if (typeof f === 'string' && !path.isAbsolute(f)) img(f); // สร้างภาพก่อนกดส่ง
  70  |   const resp = await submitUI(page, files, opts);
> 71  |   expect(resp.status(), `POST /api/submit (${files.length} ไฟล์) → ${resp.status()}`).toBe(201);
      |                                                                                       ^ Error: POST /api/submit (1 ไฟล์) → 429
  72  |   await page.waitForURL('**/results');
  73  |   await expect(page.locator(tid('submit-error'))).toBeHidden();
  74  |   return resp;
  75  | }
  76  | 
  77  | /** ชื่อไฟล์ลำดับ เช่น seqNames('a9_f7_s5_', 1, 30, 2) → a9_f7_s5_01.jpg … a9_f7_s5_30.jpg */
  78  | export function seqNames(prefix: string, from: number, to: number, pad = 0, ext = '.jpg'): string[] {
  79  |   const out: string[] = [];
  80  |   for (let i = from; i <= to; i++) out.push(`${prefix}${String(i).padStart(pad, '0')}${ext}`);
  81  |   return out;
  82  | }
  83  | 
  84  | // ---------------------------------------------------------------------------
  85  | // อ่านผลจาก HTML (ไม่แตะหน้าที่อัดวิดีโอ)
  86  | // ---------------------------------------------------------------------------
  87  | const decode = (s: string) =>
  88  |   s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  89  | 
  90  | /** แอตทริบิวต์ data-* ของ result-row ทุกแถวจาก GET /results ของบัญชีนั้น (เรียงตามหน้า) */
  91  | export async function rowsReq(ctx: APIRequestContext): Promise<Row[]> {
  92  |   const r = await ctx.get('/results', { headers: { 'cache-control': 'no-store' } });
  93  |   expect(new URL(r.url()).pathname, 'GET /results ต้องไม่ถูกพาไป /login').toBe('/results');
  94  |   const html = await r.text();
  95  |   const out: Row[] = [];
  96  |   for (const m of html.matchAll(/<tr\b([^>]*\bdata-testid="result-row"[^>]*)>/g)) {
  97  |     const a: Row = {};
  98  |     for (const x of m[1].matchAll(/\bdata-([a-z-]+)="([^"]*)"/g)) a[x[1]] = decode(x[2]);
  99  |     out.push(a);
  100 |   }
  101 |   return out;
  102 | }
  103 | 
  104 | const isFinal = (s: string | undefined) => FINAL_STATUSES.includes(s as (typeof FINAL_STATUSES)[number]);
  105 | 
  106 | /** รอจนเห็นครบ n แถวและทุกแถวถึงสถานะสุดท้าย (อ่าน HTML ซ้ำ ไม่อัดวิดีโอ) · คืนแถวทั้งหมด */
  107 | export async function waitAllFinalReq(ctx: APIRequestContext, n: number, timeout = 120_000): Promise<Row[]> {
  108 |   let rows: Row[] = [];
  109 |   await expect
  110 |     .poll(
  111 |       async () => {
  112 |         rows = await rowsReq(ctx);
  113 |         return `${rows.length}/${n} แถว · ยังไม่จบ ${rows.filter((r) => !isFinal(r.status)).length}`;
  114 |       },
  115 |       { timeout, intervals: [500, 1000, 2000], message: `รอ ${n} แถวถึงสถานะสุดท้าย ภายใน ${timeout / 1000} วินาที` },
  116 |     )
  117 |     .toBe(`${n}/${n} แถว · ยังไม่จบ 0`);
  118 |   return rows;
  119 | }
  120 | 
  121 | /** แถวของไฟล์ (ชื่อซ้ำได้) */
  122 | export const byItem = (rows: Row[], name: string) => rows.filter((r) => r.item === name);
  123 | 
  124 | /** telemetry-pending ผ่าน APIRequestContext ของบัญชีที่เปิด /telemetry ได้ */
  125 | export function pendingReq(ctx: APIRequestContext): Promise<number> {
  126 |   return readPending({ request: ctx } as unknown as Page);
  127 | }
  128 | 
  129 | /** แอตทริบิวต์ data-* ของ locator (แถวเดียว) */
  130 | export async function attrs(loc: Locator): Promise<Row> {
  131 |   return loc.evaluate((e) =>
  132 |     Object.fromEntries([...e.attributes].filter((x) => x.name.startsWith('data-')).map((x) => [x.name.slice(5), x.value])),
  133 |   );
  134 | }
  135 | 
  136 | /** แถวรายงาน (report-row) ทุกเขตในหน้า */
  137 | export async function reportRows(page: Page): Promise<Row[]> {
  138 |   return page.locator(tid('report-row')).evaluateAll((els) =>
  139 |     els.map((e) => Object.fromEntries([...e.attributes].filter((a) => a.name.startsWith('data-')).map((a) => [a.name.slice(5), a.value]))),
  140 |   );
  141 | }
  142 | 
  143 | // ---------------------------------------------------------------------------
  144 | // สิทธิ์
  145 | // ---------------------------------------------------------------------------
  146 | /** goto path แล้วต้องได้ URL /login หรือ HTTP 403 (README-final ข้อกำหนดเว็บ · G12) */
  147 | export async function expectDenied(page: Page, p: string): Promise<{ path: string; url: string; status: number | null }> {
  148 |   const resp = await page.goto(p);
  149 |   const url = new URL(page.url());
  150 |   const status = resp ? resp.status() : null;
  151 |   expect(url.pathname === '/login' || status === 403, `${p} → URL ${url.pathname} · HTTP ${status} (ต้อง /login หรือ 403)`).toBe(true);
  152 |   return { path: p, url: url.pathname, status };
  153 | }
  154 | 
  155 | // ---------------------------------------------------------------------------
  156 | // แก้ผล (กล่อง override-* ของ reviewer) · TEST-PLAN §4.8
  157 | // ---------------------------------------------------------------------------
  158 | const isOverridePost = (r: Response) => /\/override$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST';
  159 | 
  160 | /** เปิดกล่องแก้ผลของแถว (ต้องเป็น reviewer ที่ /results) */
  161 | export async function openOverride(page: Page, file: string): Promise<void> {
  162 |   await row(page, file).locator(tid('override-open')).click();
  163 |   await expect(page.locator(tid('override-dialog'))).toBeVisible();
  164 | }
  165 | 
  166 | /** เลือกสถานะ + กรอกเหตุผล + กดบันทึก (กล่องต้องเปิดอยู่) · คืน HTTP status ของ POST override */
  167 | export async function submitOverride(page: Page, status: string, reason: string): Promise<number> {
  168 |   await page.locator(tid('override-status')).selectOption(status);
  169 |   await page.locator(tid('override-reason')).fill(reason);
  170 |   const [resp] = await Promise.all([page.waitForResponse(isOverridePost), page.locator(tid('override-submit')).click()]);
  171 |   return resp.status();
```