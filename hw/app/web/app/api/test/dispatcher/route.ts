// POST /api/test/dispatcher {"paused": true|false} · หยุดหรือเปิดการหยิบงาน
import { json, pool } from '../../../../lib/db';
import { testApiGuard } from '../../../../lib/testapi';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request): Promise<Response> {
  const denied = testApiGuard(req);
  if (denied) return denied;
  let paused: unknown;
  try {
    paused = ((await req.json()) as { paused?: unknown }).paused;
  } catch {
    return json({ error: 'body ต้องเป็น {"paused": true|false}' }, 400);
  }
  if (typeof paused !== 'boolean') return json({ error: 'body ต้องเป็น {"paused": true|false}' }, 400);
  const { rows } = await pool().query(
    'UPDATE dispatcher_state SET paused = $1 WHERE id = 1 RETURNING paused, consecutive_urgent, next_seq',
    [paused],
  );
  return json({ ok: true, state: rows[0] ?? null });
}
