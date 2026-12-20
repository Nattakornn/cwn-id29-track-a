// Helper เพิ่มเติมของกลุ่ม 2 (D06) · ต่อยอดจาก lib/test.ts และ lib/helpers.ts ของ D05 โดยไม่แก้ไฟล์เดิม
//
//  - fixture `api(user)` : APIRequestContext ที่ล็อกอินแล้ว (POST /api/login) · ใช้สร้างข้อมูลจำนวนมาก/รอผล
//    โดยไม่อัดวิดีโอ (TEST-PLAN §2.3: ช่วงสร้างข้อมูลผ่าน API ไม่ต้องอัด) · ปิดให้เองตอนจบข้อ
//  - อ่าน result-row / telemetry-pending จาก HTML ของหน้าเว็บ (ไม่เปลี่ยนหน้าที่กำลังอัด)
//  - submitOK (UI ส่งแล้วต้องได้ 201) · expectDenied (หน้า → /login หรือ 403) · override ผ่านกล่อง UI
//  - nginx_access.log · psql ใน container db · รอ mock-ai กลับมาพร้อม (failover)
// ทุกค่าที่ใช้เป็นค่าโหมดจำลองที่เปิดเผยใน .env.example (ไม่มีความลับจริง)
import fs from 'node:fs';
import path from 'node:path';
import type { APIRequestContext, Locator, Page, Response } from '@playwright/test';
import { test as base, expect } from './test';
import { APP_DIR, PASSWORD } from './env';
import {
  compose,
  FINAL_STATUSES,
  readPending,
  row,
  submitAPI,
  submitUI,
  type ApiSubmitResult,
  type FileArg,
  type User,
} from './helpers';
import { img } from './fixtures';

type G2Fixtures = {
  /** APIRequestContext ของบัญชี `user` ที่ล็อกอินแล้ว (ไม่อัดวิดีโอ) */
  api: (user: User) => Promise<APIRequestContext>;
};

export const test = base.extend<G2Fixtures>({
  api: async ({ playwright, baseURL }, use) => {
    const made: APIRequestContext[] = [];
    await use(async (user: User) => {
      const ctx = await playwright.request.newContext({ baseURL });
      made.push(ctx);
      const r = await ctx.post('/api/login', { data: { username: user, password: PASSWORD } });
      expect(r.status(), `POST /api/login (${user}) → ${r.status()}`).toBe(200);
      return ctx;
    });
    for (const c of made) await c.dispose().catch(() => undefined);
  },
});
export { expect };

const tid = (id: string) => `[data-testid="${id}"]`;
export type Row = Record<string, string>;

// ---------------------------------------------------------------------------
// ส่งงาน
// ---------------------------------------------------------------------------
/** submitAPI ของ D05 กับ APIRequestContext (cookie ของบัญชีนั้น) · คืนสถานะดิบ */
export function submitReq(
  ctx: APIRequestContext,
  files: FileArg[],
  opts: { urgent?: boolean; expect?: number } = {},
): Promise<ApiSubmitResult> {
  return submitAPI({ request: ctx } as unknown as Page, files, opts);
}

/** ส่งหลายชุด (ชุดละ ≤ 30) ด้วย API และ assert 201 ทุกชุด */
export async function submitChunks(ctx: APIRequestContext, files: FileArg[], size = 30): Promise<void> {
  for (let i = 0; i < files.length; i += size) await submitReq(ctx, files.slice(i, i + size), { expect: 201 });
}

/** UI ส่งชุดที่ต้องถูกรับ: response 201 → เว็บพาไป /results เอง · submit-error ไม่แสดง */
export async function submitOK(page: Page, files: FileArg[], opts: { urgent?: boolean } = {}): Promise<Response> {
  for (const f of files) if (typeof f === 'string' && !path.isAbsolute(f)) img(f); // สร้างภาพก่อนกดส่ง
  const resp = await submitUI(page, files, opts);
  expect(resp.status(), `POST /api/submit (${files.length} ไฟล์) → ${resp.status()}`).toBe(201);
  await page.waitForURL('**/results');
  await expect(page.locator(tid('submit-error'))).toBeHidden();
  return resp;
}

/** ชื่อไฟล์ลำดับ เช่น seqNames('a9_f7_s5_', 1, 30, 2) → a9_f7_s5_01.jpg … a9_f7_s5_30.jpg */
export function seqNames(prefix: string, from: number, to: number, pad = 0, ext = '.jpg'): string[] {
  const out: string[] = [];
  for (let i = from; i <= to; i++) out.push(`${prefix}${String(i).padStart(pad, '0')}${ext}`);
  return out;
}

// ---------------------------------------------------------------------------
// อ่านผลจาก HTML (ไม่แตะหน้าที่อัดวิดีโอ)
// ---------------------------------------------------------------------------
const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** แอตทริบิวต์ data-* ของ result-row ทุกแถวจาก GET /results ของบัญชีนั้น (เรียงตามหน้า) */
export async function rowsReq(ctx: APIRequestContext): Promise<Row[]> {
  const r = await ctx.get('/results', { headers: { 'cache-control': 'no-store' } });
  expect(new URL(r.url()).pathname, 'GET /results ต้องไม่ถูกพาไป /login').toBe('/results');
  const html = await r.text();
  const out: Row[] = [];
  for (const m of html.matchAll(/<tr\b([^>]*\bdata-testid="result-row"[^>]*)>/g)) {
    const a: Row = {};
    for (const x of m[1].matchAll(/\bdata-([a-z-]+)="([^"]*)"/g)) a[x[1]] = decode(x[2]);
    out.push(a);
  }
  return out;
}

const isFinal = (s: string | undefined) => FINAL_STATUSES.includes(s as (typeof FINAL_STATUSES)[number]);

/** รอจนเห็นครบ n แถวและทุกแถวถึงสถานะสุดท้าย (อ่าน HTML ซ้ำ ไม่อัดวิดีโอ) · คืนแถวทั้งหมด */
export async function waitAllFinalReq(ctx: APIRequestContext, n: number, timeout = 120_000): Promise<Row[]> {
  let rows: Row[] = [];
  await expect
    .poll(
      async () => {
        rows = await rowsReq(ctx);
        return `${rows.length}/${n} แถว · ยังไม่จบ ${rows.filter((r) => !isFinal(r.status)).length}`;
      },
      { timeout, intervals: [500, 1000, 2000], message: `รอ ${n} แถวถึงสถานะสุดท้าย ภายใน ${timeout / 1000} วินาที` },
    )
    .toBe(`${n}/${n} แถว · ยังไม่จบ 0`);
  return rows;
}

/** แถวของไฟล์ (ชื่อซ้ำได้) */
export const byItem = (rows: Row[], name: string) => rows.filter((r) => r.item === name);

/** telemetry-pending ผ่าน APIRequestContext ของบัญชีที่เปิด /telemetry ได้ */
export function pendingReq(ctx: APIRequestContext): Promise<number> {
  return readPending({ request: ctx } as unknown as Page);
}

/** แอตทริบิวต์ data-* ของ locator (แถวเดียว) */
export async function attrs(loc: Locator): Promise<Row> {
  return loc.evaluate((e) =>
    Object.fromEntries([...e.attributes].filter((x) => x.name.startsWith('data-')).map((x) => [x.name.slice(5), x.value])),
  );
}

/** แถวรายงาน (report-row) ทุกเขตในหน้า */
export async function reportRows(page: Page): Promise<Row[]> {
  return page.locator(tid('report-row')).evaluateAll((els) =>
    els.map((e) => Object.fromEntries([...e.attributes].filter((a) => a.name.startsWith('data-')).map((a) => [a.name.slice(5), a.value]))),
  );
}

// ---------------------------------------------------------------------------
// สิทธิ์
// ---------------------------------------------------------------------------
/** goto path แล้วต้องได้ URL /login หรือ HTTP 403 (README-final ข้อกำหนดเว็บ · G12) */
export async function expectDenied(page: Page, p: string): Promise<{ path: string; url: string; status: number | null }> {
  const resp = await page.goto(p);
  const url = new URL(page.url());
  const status = resp ? resp.status() : null;
  expect(url.pathname === '/login' || status === 403, `${p} → URL ${url.pathname} · HTTP ${status} (ต้อง /login หรือ 403)`).toBe(true);
  return { path: p, url: url.pathname, status };
}

// ---------------------------------------------------------------------------
// แก้ผล (กล่อง override-* ของ reviewer) · TEST-PLAN §4.8
// ---------------------------------------------------------------------------
const isOverridePost = (r: Response) => /\/override$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST';

/** เปิดกล่องแก้ผลของแถว (ต้องเป็น reviewer ที่ /results) */
export async function openOverride(page: Page, file: string): Promise<void> {
  await row(page, file).locator(tid('override-open')).click();
  await expect(page.locator(tid('override-dialog'))).toBeVisible();
}

/** เลือกสถานะ + กรอกเหตุผล + กดบันทึก (กล่องต้องเปิดอยู่) · คืน HTTP status ของ POST override */
export async function submitOverride(page: Page, status: string, reason: string): Promise<number> {
  await page.locator(tid('override-status')).selectOption(status);
  await page.locator(tid('override-reason')).fill(reason);
  const [resp] = await Promise.all([page.waitForResponse(isOverridePost), page.locator(tid('override-submit')).click()]);
  return resp.status();
}

/** แก้ผลจนสำเร็จ: กล่องต้องปิด · override-error ไม่แสดง · แถวเปลี่ยนเป็นสถานะใหม่ (หน้า poll เอง) */
export async function overrideOK(page: Page, file: string, status: string, reason: string): Promise<void> {
  await openOverride(page, file);
  const code = await submitOverride(page, status, reason);
  expect(code, `override ${file} → ${status} · HTTP ${code}`).toBe(200);
  await expect(page.locator(tid('override-dialog'))).toBeHidden();
  await expect(page.locator(tid('override-error'))).toBeHidden();
  await expect(row(page, file)).toHaveAttribute('data-status', status, { timeout: 10_000 });
}

// ---------------------------------------------------------------------------
// ระบบ: nginx log · psql · mock-ai
// ---------------------------------------------------------------------------
export const NGINX_LOG = path.join(APP_DIR, 'logs', 'nginx_access.log');

/** บรรทัดทั้งหมดของ app/logs/nginx_access.log (รูปแบบ request_id|เวลา|upstream|…|hw-29a-9t631h) */
export function logLines(): string[] {
  if (!fs.existsSync(NGINX_LOG)) return [];
  return fs.readFileSync(NGINX_LOG, 'utf8').split('\n').filter((l) => l.trim() !== '');
}

/** psql -At ใน container db (คั่นช่องด้วย |) */
export function psql(sql: string): string[] {
  const out = compose('exec', '-T', 'db', 'psql', '-U', 'coolercheck', '-d', 'coolercheck', '-At', '-c', sql);
  return out.split('\n').filter((l) => l.trim() !== '');
}

/**
 * รอ mock-ai รับการเชื่อมต่อ (หลัง docker compose start): GET /health จากใน container ของมันเอง
 * /health ต้องมี Bearer จึงตอบ 401 เมื่อไม่ส่ง key · ได้ HTTP ใด ๆ ถือว่าพร้อม (ไม่ต้องใช้ key ในชุดทดสอบ)
 */
export async function waitMockUp(service: 'mock-ai-0' | 'mock-ai-1', port: number, timeout = 60_000): Promise<void> {
  const until = Date.now() + timeout;
  let last = '';
  const js = `fetch('http://127.0.0.1:${port}/health').then(r=>{console.log(r.status);process.exit(0)}).catch(()=>process.exit(1))`;
  while (Date.now() < until) {
    try {
      compose('exec', '-T', service, 'node', '-e', js);
      return;
    } catch (e) {
      last = String(e).slice(0, 200);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${service} ไม่พร้อมภายใน ${timeout / 1000} วินาที: ${last}`);
}

/** เปิด mock-ai-1 คืน (afterEach ของ TC-FO-1 · TC-TEL-2) และรอจนตอบ /health */
export async function restoreMockAi1(): Promise<void> {
  compose('start', 'mock-ai-1');
  await waitMockUp('mock-ai-1', 8201);
}

/** หน่วงเวลา (ใช้ค้างภาพผลท้ายวิดีโอ หรือรอตามแผน) */
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** บันทึกค่าที่วัดได้ลง annotation ของ results.json */
export function note(type: string, value: unknown): void {
  test.info().annotations.push({ type, description: typeof value === 'string' ? value : JSON.stringify(value) });
}
