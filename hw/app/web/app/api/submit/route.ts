// POST /api/submit · CoolerCheck (DESIGN.md §3 · §6.1 · §6.4 · §7)
//   multipart/form-data: files (1–30 ภาพ JPG/PNG ≤ 5,242,880 ไบต์) + urgent (true/1/on)
//   ลำดับตรวจ G1 → G2 → G3 (ไม่ใช้ DB) → BEGIN · pg_advisory_xact_lock(6) · นับ P → G6
//   ผ่าน: INSERT batch + items (QUEUED) · เขียนไฟล์ลง UPLOAD_DIR (/data/uploads) · COMMIT · 201
//   ไม่ผ่าน: 400 / 429 + Retry-After · ไม่บันทึกรายการหรือไฟล์ใด
// กติกาทั้งหมดมาจาก lib/rules.ts · สิทธิ์จาก lib/auth.ts + lib/access.ts (ห้ามเขียนซ้ำ)

import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Pool, type PoolClient } from 'pg';
import { submitUnit } from '../../../lib/access';
import { forbidden, requireAction } from '../../../lib/auth';
import {
  detectImageKind,
  validateBatch,
  validateSubmission,
  type CheckResult,
  type FileInfo,
} from '../../../lib/rules';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UPLOAD_DIR = process.env.UPLOAD_DIR || '/data/uploads';
/** DESIGN §6.4 · ล็อกเดียวกันทุกคำขอ ให้การนับ P กับ INSERT ไม่แข่งกัน */
const SUBMIT_LOCK_KEY = 6;

// ---------------------------------------------------------------------------
// DB pool (ใช้ร่วมกันใน process เดียว · ไม่สร้างซ้ำตอน hot reload)
// ---------------------------------------------------------------------------
const g = globalThis as unknown as { __coolercheckPgPool?: Pool };
function pool(): Pool {
  if (!g.__coolercheckPgPool) {
    g.__coolercheckPgPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
  }
  return g.__coolercheckPgPool;
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

function rejected(r: Extract<CheckResult, { ok: false }>): Response {
  const headers: Record<string, string> = {};
  if (r.httpStatus === 429 && r.retryAfter !== undefined) headers['Retry-After'] = String(r.retryAfter);
  return json({ error: r.error, rule: r.rule, ...(r.retryAfter !== undefined ? { retryAfter: r.retryAfter } : {}) }, r.httpStatus, headers);
}

function parseUrgent(v: FormDataEntryValue | null): boolean {
  if (typeof v !== 'string') return false;
  return ['true', '1', 'on', 'yes'].includes(v.trim().toLowerCase());
}

/** ชื่อไฟล์ที่แสดง (data-item): ตัดพาธทิ้ง เหลือแต่ชื่อ */
function displayName(name: string, idx: number): string {
  const base = (name || '').split(/[\\/]/).pop()?.trim() ?? '';
  return base || `upload-${idx + 1}`;
}

type Upload = { file: File; name: string; info: FileInfo };

async function collectUploads(form: FormData): Promise<Upload[]> {
  const entries = [...form.getAll('files'), ...form.getAll('files[]'), ...form.getAll('file')];
  const files = entries.filter((e): e is File => typeof e === 'object' && e !== null && 'arrayBuffer' in e);
  const out: Upload[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const name = displayName(file.name, i);
    // อ่านเฉพาะ 8 ไบต์แรกสำหรับ magic bytes (ไฟล์ใหญ่เกินไม่ต้องอ่านทั้งไฟล์)
    const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    out.push({ file, name, info: { name, size: file.size, head } });
  }
  return out;
}

async function rollback(client: PoolClient): Promise<void> {
  try {
    await client.query('ROLLBACK');
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// POST
// ---------------------------------------------------------------------------
export async function POST(req: Request): Promise<Response> {
  // สิทธิ์ (G12): เฉพาะ staff ที่มีหน่วยงาน · ตรวจซ้ำแม้ middleware ตรวจแล้ว
  const user = await requireAction(req, 'submit');
  if (user instanceof Response) return user;
  const unitId = submitUnit(user);
  if (!unitId) return forbidden();

  const ctype = req.headers.get('content-type') ?? '';
  if (!ctype.toLowerCase().startsWith('multipart/form-data')) {
    return json({ error: 'ต้องส่งแบบ multipart/form-data', rule: 'FORMAT' }, 400);
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json({ error: 'อ่านข้อมูลที่ส่งมาไม่ได้', rule: 'FORMAT' }, 400);
  }

  const urgent = parseUrgent(form.get('urgent'));
  const uploads = await collectUploads(form);
  const infos = uploads.map((u) => u.info);

  // G1 → G2 → G3 ก่อนเปิด transaction
  const pre = validateBatch(infos, urgent);
  if (!pre.ok) return rejected(pre);

  const client = await pool().connect();
  const batchDirName = randomUUID();
  const batchDir = path.join(UPLOAD_DIR, batchDirName);
  let wroteFiles = false;
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [SUBMIT_LOCK_KEY]);
    const { rows } = await client.query<{ p: string }>(
      `SELECT count(*) AS p FROM items WHERE NOT urgent AND status IN ('QUEUED', 'PROCESSING')`,
    );
    const pending = Number(rows[0]?.p ?? 0);

    // G1 → G2 → G3 → G6 (ชุดด่วนข้าม G6 ใน rules.ts)
    const check = validateSubmission(infos, urgent, pending);
    if (!check.ok) {
      await rollback(client);
      return rejected(check);
    }

    const batch = await client.query<{ id: number; received_at: Date }>(
      `INSERT INTO batches (user_id, unit_id, urgent, item_count)
       VALUES ($1, $2, $3, $4) RETURNING id, received_at`,
      [user.id, unitId, urgent, uploads.length],
    );
    const batchId = batch.rows[0].id;
    const receivedAt = batch.rows[0].received_at;

    await mkdir(batchDir, { recursive: true });
    wroteFiles = true;

    const items: { id: number; filename: string; urgent: boolean; status: string }[] = [];
    // INSERT ทีละรายการตามลำดับในชุด → id เรียงตามลำดับ (ใช้ตัดสินลำดับเมื่อ received_at เท่ากัน)
    for (let i = 0; i < uploads.length; i++) {
      const u = uploads[i];
      const bytes = new Uint8Array(await u.file.arrayBuffer());
      const ext = detectImageKind(bytes) === 'png' ? 'png' : 'jpg';
      const filePath = path.join(batchDir, `${String(i + 1).padStart(2, '0')}.${ext}`);
      await writeFile(filePath, bytes);
      const ins = await client.query<{ id: string }>(
        `INSERT INTO items (batch_id, unit_id, urgent, filename, file_path, size_bytes, received_at, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'QUEUED') RETURNING id`,
        [batchId, unitId, urgent, u.name, filePath, bytes.byteLength, receivedAt],
      );
      items.push({ id: Number(ins.rows[0].id), filename: u.name, urgent, status: 'QUEUED' });
    }

    await client.query('COMMIT');
    return json(
      { batchId, unit: unitId, urgent, count: items.length, receivedAt, items },
      201,
    );
  } catch (err) {
    await rollback(client);
    if (wroteFiles) await rm(batchDir, { recursive: true, force: true }).catch(() => undefined);
    console.error('[api/submit] failed', err);
    return json({ error: 'บันทึกงานไม่สำเร็จ ลองใหม่อีกครั้ง', rule: 'SERVER' }, 500);
  } finally {
    client.release();
  }
}
