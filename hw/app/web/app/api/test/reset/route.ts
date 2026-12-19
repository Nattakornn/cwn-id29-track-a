// POST /api/test/reset · ล้างรายการทั้งหมด + ไฟล์อัปโหลด · คงบัญชี · ตั้ง dispatcher_state ใหม่
import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { json, pool } from '../../../../lib/db';
import { testApiGuard } from '../../../../lib/testapi';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request): Promise<Response> {
  const denied = testApiGuard(req);
  if (denied) return denied;
  const client = await pool().connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(6)');
    await client.query('LOCK TABLE dispatcher_state IN EXCLUSIVE MODE');
    await client.query('TRUNCATE overrides, item_attempts, items, batches, upstream_stats RESTART IDENTITY');
    await client.query(
      `INSERT INTO dispatcher_state (id, paused, consecutive_urgent, next_seq) VALUES (1, false, 0, 0)
       ON CONFLICT (id) DO UPDATE SET paused = false, consecutive_urgent = 0, next_seq = 0`,
    );
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('[api/test/reset]', e);
    return json({ error: 'reset failed' }, 500);
  } finally {
    client.release();
  }
  const dir = process.env.UPLOAD_DIR || '/data/uploads';
  try {
    for (const name of await readdir(dir)) await rm(path.join(dir, name), { recursive: true, force: true });
  } catch {
    /* โฟลเดอร์ไม่มี */
  }
  return json({ ok: true });
}
