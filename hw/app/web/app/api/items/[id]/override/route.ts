import { requireAction } from '../../../../../lib/auth';
import { json, pool } from '../../../../../lib/db';
import { validateOverride } from '../../../../../lib/rules';

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireAction(req, 'override');
  if (user instanceof Response) return user;
  const { id } = await context.params;
  if (!/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n)
    return json({ error: 'รหัสรายการไม่ถูกต้อง' }, 400);
  const input = await req.json().catch(() => null);
  const status = input?.status;
  const reason = input?.reason;
  const check = validateOverride({ role: user.role, status, reason });
  if (!check.ok) return json({ error: check.error }, check.httpStatus);
  // Lock before reading old_status and keep the audit entry and update atomic.
  const { rows } = await pool().query(`
    WITH prior AS (
      SELECT id, status FROM items WHERE id = $1 AND status NOT IN ('QUEUED','PROCESSING') FOR UPDATE
    ), history AS (
      INSERT INTO overrides (item_id,user_id,old_status,new_status,reason)
      SELECT id,$2,status,$3,$4 FROM prior RETURNING item_id
    )
    UPDATE items i SET status = $3 FROM history WHERE i.id = history.item_id
    RETURNING i.id, i.status, i.original_status`, [id, user.id, status, reason.trim()]);
  return rows.length ? json(rows[0]) : json({ error: 'ไม่พบรายการที่ประมวลผลเสร็จแล้ว' }, 409);
}
