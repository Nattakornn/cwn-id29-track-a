import { clearSessionCookieHeader } from '../../../lib/auth';
import { json } from '../../../lib/db';

export const dynamic = 'force-dynamic';

export async function POST(): Promise<Response> {
  return json({ ok: true }, 200, { 'set-cookie': clearSessionCookieHeader() });
}
