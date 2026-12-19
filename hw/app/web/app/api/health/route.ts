// GET /api/health · 200 {"status":"ok"} เมื่อฐานข้อมูลพร้อม
import { json, pool } from '../../../lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  try {
    await pool().query('SELECT 1 FROM dispatcher_state WHERE id = 1');
    return json({ status: 'ok' });
  } catch {
    return json({ status: 'error' }, 503);
  }
}
