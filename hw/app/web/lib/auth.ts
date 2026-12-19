// CoolerCheck · session แบบ cookie ที่ลงลายมือชื่อ HMAC-SHA256 (Web Crypto)
// ใช้ได้ทั้ง middleware (Edge runtime) และ route handler (Node) · ไม่มี dependency ภายนอก
// การตรวจรหัสผ่าน (bcrypt) อยู่ที่ route เข้าสู่ระบบ · ไฟล์นี้ดูแลเฉพาะ session และการตรวจสิทธิ์ของคำขอ
import { can, checkAccess, isRole, type Action, type SessionUser } from './access';

export const SESSION_COOKIE = 'cc_session';
export const SESSION_TTL_SECONDS = 12 * 60 * 60;

type Payload = SessionUser & { exp: number };

const enc = new TextEncoder();
const dec = new TextDecoder();

/** โหมดจำลอง = AI_MODE ว่างหรือ "mock" (ค่าเริ่มต้นของ .env.example) */
export function isMockMode(env: Record<string, string | undefined> = process.env): boolean {
  const m = (env.AI_MODE ?? '').trim().toLowerCase();
  return m === '' || m === 'mock';
}

/**
 * secret ของ session: ใช้ SESSION_SECRET เสมอเมื่อมีค่า
 * ค่าสำรองใช้ได้เฉพาะโหมดจำลอง · โหมดอื่น (เช่น gpu) ที่ไม่ได้ตั้ง SESSION_SECRET จะ throw (fail-closed)
 */
export function resolveSessionSecret(env: Record<string, string | undefined> = process.env): string {
  const s = env.SESSION_SECRET;
  if (s && s.length > 0) return s;
  if (isMockMode(env)) return `coolercheck-session:${env.STUDENT_TAG ?? 'local'}`;
  throw new Error('SESSION_SECRET is required');
}

function secret(): string {
  return resolveSessionSecret();
}

function b64urlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmac(data: string, key = secret()): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** สร้าง token ของ session (ค่า cookie) */
export async function createSessionToken(
  user: SessionUser,
  opts: { now?: number; ttlSeconds?: number; secret?: string } = {},
): Promise<string> {
  const now = opts.now ?? Date.now();
  const payload: Payload = {
    id: user.id,
    username: user.username,
    role: user.role,
    unit: user.unit ?? null,
    exp: Math.floor(now / 1000) + (opts.ttlSeconds ?? SESSION_TTL_SECONDS),
  };
  const body = b64urlEncode(enc.encode(JSON.stringify(payload)));
  const sig = b64urlEncode(await hmac(body, opts.secret));
  return `${body}.${sig}`;
}

/** ตรวจ token · ไม่ถูกต้องหรือหมดอายุ → null */
export async function verifySessionToken(
  token: string | null | undefined,
  opts: { now?: number; secret?: string } = {},
): Promise<SessionUser | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    const expected = await hmac(parts[0], opts.secret);
    if (!timingSafeEqual(expected, b64urlDecode(parts[1]))) return null;
    const p = JSON.parse(dec.decode(b64urlDecode(parts[0]))) as Partial<Payload>;
    const now = Math.floor((opts.now ?? Date.now()) / 1000);
    if (typeof p.exp !== 'number' || p.exp <= now) return null;
    if (typeof p.id !== 'number' || typeof p.username !== 'string' || !isRole(p.role)) return null;
    return { id: p.id, username: p.username, role: p.role, unit: p.unit ?? null };
  } catch {
    return null;
  }
}

/** อ่านค่า cookie ชื่อ name จาก header Cookie */
export function readCookie(cookieHeader: string | null | undefined, name = SESSION_COOKIE): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** คำขอแบบใดก็ได้ที่มี headers (Request · NextRequest) หรือ cookies.get (NextRequest · cookies()) */
export type RequestLike = {
  headers?: { get(name: string): string | null };
  cookies?: { get(name: string): { value: string } | undefined };
};

export function tokenFromRequest(req: RequestLike): string | null {
  const c = req.cookies?.get(SESSION_COOKIE)?.value;
  if (c) return c;
  return readCookie(req.headers?.get('cookie'));
}

export async function getSessionUser(req: RequestLike): Promise<SessionUser | null> {
  return verifySessionToken(tokenFromRequest(req));
}

/** ค่า header Set-Cookie สำหรับเข้าสู่ระบบ */
export function sessionCookieHeader(token: string, maxAge = SESSION_TTL_SECONDS): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

/** ค่า header Set-Cookie สำหรับออกจากระบบ */
export function clearSessionCookieHeader(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function forbidden(): Response {
  return new Response(JSON.stringify({ error: 'forbidden' }), {
    status: 403,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

/**
 * ใช้ใน route handler: คืนผู้ใช้เมื่อมีสิทธิ์ action · ไม่มีสิทธิ์คืน Response 403
 *   const u = await requireAction(req, 'override'); if (u instanceof Response) return u;
 */
export async function requireAction(req: RequestLike, action: Action): Promise<SessionUser | Response> {
  const user = await getSessionUser(req);
  if (!user || !can(user, action)) return forbidden();
  return user;
}

/** ใช้ใน route handler ที่ต้องล็อกอินแต่ไม่จำกัดบทบาท */
export async function requireUser(req: RequestLike): Promise<SessionUser | Response> {
  const user = await getSessionUser(req);
  return user ?? forbidden();
}

/**
 * ใช้ใน middleware: ตัดสินจาก path + method + session
 * คืน null เมื่อผ่าน · คืน Response (redirect /login หรือ 403) เมื่อไม่ผ่าน
 */
export async function guardRequest(req: RequestLike & { url: string; method?: string }): Promise<Response | null> {
  const url = new URL(req.url);
  const user = await getSessionUser(req);
  const d = checkAccess(url.pathname, req.method ?? 'GET', user);
  if (d.allow) return null;
  if (d.redirect) return Response.redirect(new URL(d.redirect, url), 307);
  return forbidden();
}
