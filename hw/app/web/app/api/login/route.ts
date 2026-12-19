// POST /api/login · รับ JSON {username, password} หรือ form · ตรวจ bcrypt · ตั้ง cookie cc_session
import bcrypt from 'bcryptjs';
import { homePath, isRole } from '../../../lib/access';
import { createSessionToken, sessionCookieHeader } from '../../../lib/auth';
import { json, pool } from '../../../lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BAD = 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง';

export async function POST(req: Request): Promise<Response> {
  let username = '';
  let password = '';
  const ctype = req.headers.get('content-type') ?? '';
  try {
    if (ctype.includes('application/json')) {
      const b = (await req.json()) as { username?: unknown; password?: unknown };
      username = typeof b.username === 'string' ? b.username : '';
      password = typeof b.password === 'string' ? b.password : '';
    } else {
      const f = await req.formData();
      username = String(f.get('username') ?? '');
      password = String(f.get('password') ?? '');
    }
  } catch {
    return json({ error: BAD }, 400);
  }
  username = username.trim();
  if (!username || !password) return json({ error: BAD }, 401);

  const { rows } = await pool().query<{ id: number; username: string; password_hash: string; role: string; unit_id: string | null }>(
    'SELECT id, username, password_hash, role, unit_id FROM users WHERE username = $1',
    [username],
  );
  const u = rows[0];
  const ok = u ? await bcrypt.compare(password, u.password_hash) : false;
  if (!u || !ok || !isRole(u.role)) return json({ error: BAD }, 401);

  const user = { id: u.id, username: u.username, role: u.role, unit: u.unit_id };
  const token = await createSessionToken(user);
  return json({ ok: true, user, redirect: homePath(u.role) }, 200, { 'set-cookie': sessionCookieHeader(token) });
}
