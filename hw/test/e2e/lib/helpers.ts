// Helper ตาม TEST-PLAN §2.1 · ทำงานผ่าน UI (data-testid) เป็นหลัก · ใช้ /api/test/* เฉพาะเตรียมสถานะ
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { expect, type APIRequestContext, type Locator, type Page, type Response } from '@playwright/test';
import { APP_DIR, COMPOSE_PROJECT, PASSWORD, TEST_KEY } from './env';
import { EDGE_FILES, img, mimeOf, type FilePayload } from './fixtures';

// ---------------------------------------------------------------------------
// บัญชีและบทบาท (README-final หัวข้อ 2)
// ---------------------------------------------------------------------------
export type User = 'staff1' | 'staff2' | 'reviewer1' | 'admin1';
export type Role = 'staffU1' | 'staffU2' | 'reviewer' | 'admin';
/** login ตามบทบาท → ชื่อบัญชี */
export const ROLE_USER: Record<Role, User> = { staffU1: 'staff1', staffU2: 'staff2', reviewer: 'reviewer1', admin: 'admin1' };
/** หน้าแรกหลังล็อกอินของแต่ละบัญชี (EXPLORATION CH-1) */
export const HOME: Record<User, string> = { staff1: '/submit', staff2: '/submit', reviewer1: '/results', admin1: '/telemetry' };

export const FINAL_STATUSES = ['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR'] as const;
export type FinalStatus = (typeof FINAL_STATUSES)[number];
export type Status = FinalStatus | 'QUEUED' | 'PROCESSING';

const tid = (id: string) => `[data-testid="${id}"]`;

// ---------------------------------------------------------------------------
// เตรียมสถานะ (/api/test/*) · header X-Test-Key
// ---------------------------------------------------------------------------
/** POST /api/test/reset → 200 · ล้างรายการทั้งหมด · Dispatcher ทำงาน · data-seq เริ่มใหม่ (ใช้ใน beforeEach ทุกข้อ) */
export async function reset(request: APIRequestContext): Promise<void> {
  const r = await request.post('/api/test/reset', { headers: { 'X-Test-Key': TEST_KEY } });
  expect(r.status(), `POST /api/test/reset → ${r.status()} ${await r.text()}`).toBe(200);
}

/** POST /api/test/dispatcher {"paused": p} → 200 */
export async function pause(request: APIRequestContext, paused: boolean): Promise<void> {
  const r = await request.post('/api/test/dispatcher', { headers: { 'X-Test-Key': TEST_KEY }, data: { paused } });
  expect(r.status(), `POST /api/test/dispatcher ${JSON.stringify({ paused })} → ${r.status()}`).toBe(200);
}

// ---------------------------------------------------------------------------
// ล็อกอิน (UI)
// ---------------------------------------------------------------------------
/** goto /login → กรอก login-username / login-password → click login-submit → รอ URL ไม่ใช่ /login */
export async function login(page: Page, user: User | string, password: string = PASSWORD): Promise<void> {
  await page.goto('/login');
  await page.locator(tid('login-username')).fill(user);
  await page.locator(tid('login-password')).fill(password);
  await page.locator(tid('login-submit')).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15_000 });
}

/** login ตามบทบาท (staffU1 · staffU2 · reviewer · admin) */
export async function loginAs(page: Page, role: Role): Promise<User> {
  const user = ROLE_USER[role];
  await login(page, user);
  return user;
}

// ---------------------------------------------------------------------------
// ส่งงาน
// ---------------------------------------------------------------------------
/** ชื่อไฟล์ (สร้างภาพตาม TEST-DATA) · path · หรือ payload {name,mimeType,buffer} */
export type FileArg = string | FilePayload;

function toInputFiles(files: FileArg[]): (string | FilePayload)[] {
  return files.map((f) => (typeof f === 'string' && !path.isAbsolute(f) ? img(f) : f));
}

function toPayloads(files: FileArg[]): FilePayload[] {
  return files.map((f) => {
    if (typeof f !== 'string') return f;
    const p = path.isAbsolute(f) ? f : img(f);
    return { name: path.basename(p), mimeType: mimeOf(p), buffer: fs.readFileSync(p) };
  });
}

const isSubmitPost = (r: Response) => new URL(r.url()).pathname === '/api/submit' && r.request().method() === 'POST';

async function fillSubmitForm(page: Page, files: FileArg[], urgent: boolean): Promise<void> {
  if (new URL(page.url()).pathname !== '/submit') await page.goto('/submit');
  if (files.length) await page.locator(tid('submit-files')).setInputFiles(toInputFiles(files));
  if (urgent) await page.locator(tid('submit-urgent')).check();
}

/**
 * ส่งชุดผ่าน UI ที่ต้องส่ง POST จริง (ชุดที่ UI รับ ≤ 30 ไฟล์) · คืน Response ของ POST /api/submit
 * (ตรวจ status / header retry-after ได้) · เมื่อได้ 201 เว็บจะพาไป /results เอง
 */
export async function submitUI(page: Page, files: FileArg[], { urgent = false } = {}): Promise<Response> {
  await fillSubmitForm(page, files, urgent);
  const [resp] = await Promise.all([page.waitForResponse(isSubmitPost), page.locator(tid('submit-send')).click()]);
  return resp;
}

export type RejectResult = { status: number | null; retryAfter: string | null; errorText: string; navigatedToResults: boolean };

/**
 * กรณีที่คาดว่าถูกปฏิเสธ: race ระหว่าง submit-error แสดง กับการถูกพาไป /results (แปลว่าถูกรับ)
 * ไม่รอ POST อย่างเดียว (UI อาจปฏิเสธก่อนส่ง) · คืนค่าดิบให้แต่ละข้อ assert เอง [D03-02]
 */
export async function submitUIExpectReject(page: Page, files: FileArg[], { urgent = false } = {}): Promise<RejectResult> {
  await fillSubmitForm(page, files, urgent);
  let resp: Response | null = null;
  const respP = page
    .waitForResponse(isSubmitPost, { timeout: 20_000 })
    .then((r) => (resp = r))
    .catch(() => null);
  await page.locator(tid('submit-send')).click();
  const err = page.locator(tid('submit-error'));
  const outcome = await Promise.race([
    err.waitFor({ state: 'visible', timeout: 20_000 }).then(() => 'error' as const),
    page.waitForURL('**/results', { timeout: 20_000 }).then(() => 'results' as const),
  ]).catch(() => 'timeout' as const);
  await Promise.race([respP, page.waitForTimeout(1000)]);
  const r = resp as Response | null;
  return {
    status: r ? r.status() : null,
    retryAfter: r ? (r.headers()['retry-after'] ?? null) : null,
    errorText: outcome === 'error' ? ((await err.textContent()) ?? '').trim() : '',
    navigatedToResults: outcome === 'results',
  };
}

export type ApiSubmitResult = { status: number; retryAfter: string | null; json: any; text: string };

/**
 * ส่งชุดด้วย API (สร้างข้อมูลจำนวนมาก · ส่งดิบ 0/31/ขนาดเกิน) ด้วย cookie ของบัญชีที่ page ล็อกอินอยู่
 * (page.request ใช้ cookie ร่วมกับ browser context) · ไม่ assert ในตัวเว้นแต่ส่ง `expect`
 */
export async function submitAPI(
  page: Page,
  files: FileArg[],
  { urgent = false, expect: expected }: { urgent?: boolean; expect?: number } = {},
): Promise<ApiSubmitResult> {
  const form = new FormData();
  for (const f of toPayloads(files)) form.append('files', new File([f.buffer], f.name, { type: f.mimeType }));
  if (urgent) form.append('urgent', 'on');
  const r = await page.request.post('/api/submit', { multipart: form, headers: { accept: 'application/json' } });
  const text = await r.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* ไม่ใช่ JSON */
  }
  const out = { status: r.status(), retryAfter: r.headers()['retry-after'] ?? null, json, text };
  if (expected !== undefined) expect(out.status, `submitAPI ${files.length} ไฟล์ → ${out.status} ${text.slice(0, 200)}`).toBe(expected);
  return out;
}

// ---------------------------------------------------------------------------
// หน้าผล
// ---------------------------------------------------------------------------
/** แถวผลของไฟล์ (data-item = ชื่อไฟล์รวมนามสกุล) */
export function row(page: Page, name: string): Locator {
  return page.locator(`[data-testid="result-row"][data-item="${name}"]`);
}
/** แถวผลตาม data-id (ใช้เมื่อชื่อไฟล์ซ้ำ) */
export function rowById(page: Page, id: string): Locator {
  return page.locator(`[data-testid="result-row"][data-id="${id}"]`);
}

type RowSnap = { id: string | null; item: string | null; status: string | null };
async function snapRows(page: Page): Promise<RowSnap[] | null> {
  try {
    return await page
      .locator(tid('result-row'))
      .evaluateAll((els) =>
        els.map((e) => ({ id: e.getAttribute('data-id'), item: e.getAttribute('data-item'), status: e.getAttribute('data-status') })),
      );
  } catch {
    return null; // หน้ากำลังเปลี่ยน
  }
}

/**
 * อยู่หน้า /results แล้ว expect.poll (ไม่ reload · หน้า poll เองทุก 2 วินาที) จนทุกไฟล์มีสถานะสุดท้าย
 * ผู้เรียกต้องเปิด /results ด้วยบัญชีที่เห็นแถวนั้นก่อน
 */
export async function waitFinal(page: Page, names: string[], timeout = 60_000): Promise<void> {
  await expect
    .poll(
      async () => {
        const rows = await snapRows(page);
        if (!rows) return ['(หน้ายังไม่พร้อม)'];
        return names.filter((n) => {
          const mine = rows.filter((r) => r.item === n);
          return mine.length === 0 || mine.some((r) => !FINAL_STATUSES.includes(r.status as FinalStatus));
        });
      },
      { timeout, intervals: [250, 500, 1000], message: `รายการที่ยังไม่ถึงสถานะสุดท้ายภายใน ${timeout / 1000} วินาที` },
    )
    .toEqual([]);
}

/** เหมือน waitFinal แต่อ้าง data-id (ชื่อไฟล์ซ้ำ) */
export async function waitFinalIds(page: Page, ids: string[], timeout = 60_000): Promise<void> {
  await expect
    .poll(
      async () => {
        const rows = await snapRows(page);
        if (!rows) return ['(หน้ายังไม่พร้อม)'];
        return ids.filter((id) => {
          const r = rows.find((x) => x.id === id);
          return !r || !FINAL_STATUSES.includes(r.status as FinalStatus);
        });
      },
      { timeout, intervals: [250, 500, 1000], message: `data-id ที่ยังไม่ถึงสถานะสุดท้ายภายใน ${timeout / 1000} วินาที` },
    )
    .toEqual([]);
}

/** อ่านแอตทริบิวต์ทั้งหมดของ result-row ทุกแถวในหน้า (ใช้เรียงตาม data-seq ฯลฯ) */
export async function readRows(page: Page): Promise<Record<string, string>[]> {
  return page.locator(tid('result-row')).evaluateAll((els) =>
    els.map((e) => Object.fromEntries([...e.attributes].filter((a) => a.name.startsWith('data-')).map((a) => [a.name.slice(5), a.value]))),
  );
}

/** แถวรายงานของเขต */
export function reportRow(page: Page, unit: string): Locator {
  return page.locator(`[data-testid="report-row"][data-unit="${unit}"]`);
}

/** แถว upstream ใน /telemetry */
export async function upstreamRows(page: Page): Promise<{ upstream: string; state: string; count: number }[]> {
  return page.locator(tid('upstream-row')).evaluateAll((els) =>
    els.map((e) => ({
      upstream: e.getAttribute('data-upstream') ?? '',
      state: e.getAttribute('data-state') ?? '',
      count: Number(e.getAttribute('data-count') ?? 'NaN'),
    })),
  );
}

/** อ่าน telemetry-pending (ต้องเป็นบัญชีที่เปิด /telemetry ได้ เช่น admin1) โดยไม่เปลี่ยนหน้า */
export async function readPending(page: Page): Promise<number> {
  const r = await page.request.get('/telemetry', { headers: { 'cache-control': 'no-store' } });
  const m = /data-testid="telemetry-pending"[^>]*>(\d+)</.exec(await r.text());
  if (!m) throw new Error(`อ่าน telemetry-pending ไม่ได้ (HTTP ${r.status()})`);
  return Number(m[1]);
}

/** รอจนจำนวนปกติค้าง P ≤ p (TC-RES-1) [D03-03] */
export async function waitQueueBelow(page: Page, p: number, timeout = 120_000): Promise<number> {
  let last = -1;
  await expect
    .poll(async () => (last = await readPending(page)), { timeout, intervals: [500, 1000], message: `telemetry-pending ≤ ${p}` })
    .toBeLessThanOrEqual(p);
  return last;
}

/** ชุดข้อมูลสด 21 + 1 ไฟล์ของ TEST-DATA §2 (ส่งหลัง reset ของข้อนั้นเอง) [D03-01] */
export async function setupDefaultsSeq(page: Page): Promise<ApiSubmitResult> {
  return submitAPI(page, [...EDGE_FILES], { expect: 201 });
}

/** วันนี้ตามเวลา Asia/Bangkok รูปแบบ YYYY-MM-DD (offset วัน ±) */
export function bangkokDate(offsetDays = 0): string {
  const d = new Date(Date.now() + 7 * 3600_000 + offsetDays * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/** docker compose -p coolercheck <args> ในโฟลเดอร์ app/ (หยุด/เปิด service ใน failover) */
export function compose(...args: string[]): string {
  return execFileSync('docker', ['compose', '-p', COMPOSE_PROJECT, ...args], { cwd: APP_DIR, encoding: 'utf8' });
}

// ---------------------------------------------------------------------------
// หลักฐานในวิดีโอ (ไม่แตะพฤติกรรมของเว็บ · แสดงเฉพาะใน browser ของชุดทดสอบ)
// ---------------------------------------------------------------------------
/** ป้ายมุมล่างขวาทุกหน้า (เช่น "TC-R1-1 · คาด ALERT") · pointer-events:none จึงไม่บังการคลิก */
export async function caption(page: Page, text: string): Promise<void> {
  await page.addInitScript((t) => {
    const put = () => {
      if (document.getElementById('__e2e_caption')) return;
      const d = document.createElement('div');
      d.id = '__e2e_caption';
      d.textContent = t;
      d.setAttribute(
        'style',
        'position:fixed;right:8px;bottom:8px;z-index:2147483647;pointer-events:none;background:rgba(15,23,42,.85);' +
          'color:#fff;font:600 14px/1.3 system-ui,sans-serif;padding:6px 10px;border-radius:6px;max-width:70%',
      );
      document.body.appendChild(d);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', put);
    else put();
  }, text);
}

/** เน้นแถวที่ assert ด้วย stylesheet (คงอยู่แม้หน้า poll แทน tbody ใหม่) แล้วเลื่อนให้เห็น */
export async function highlight(page: Page, selector: string): Promise<void> {
  await page.addStyleTag({ content: `${selector}{outline:3px solid #e11d48 !important;outline-offset:-3px}` });
  await page.locator(selector).first().scrollIntoViewIfNeeded();
}

/** selector ของแถวตามชื่อไฟล์ (ใช้กับ highlight) */
export const rowSelector = (name: string) => `[data-testid="result-row"][data-item="${name}"]`;
