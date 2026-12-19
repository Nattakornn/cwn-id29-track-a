// GET /logout · ล้าง cookie แล้วกลับไป /login
import { clearSessionCookieHeader } from '../../lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  return new Response(null, { status: 303, headers: { location: '/login', 'set-cookie': clearSessionCookieHeader() } });
}
