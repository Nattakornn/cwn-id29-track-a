// อ่านผู้ใช้จาก cookie ใน Server Component
import { cookies } from 'next/headers';
import type { SessionUser } from './access';
import { SESSION_COOKIE, verifySessionToken } from './auth';

export async function currentUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  return verifySessionToken(jar.get(SESSION_COOKIE)?.value);
}
