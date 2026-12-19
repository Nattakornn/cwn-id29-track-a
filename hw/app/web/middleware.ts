// CoolerCheck · ตรวจสิทธิ์ทุกคำขอ (G12) · หน้าเว็บ → redirect /login · API → 403 · route ตรวจซ้ำอีกชั้น
import { NextResponse, type NextRequest } from 'next/server';
import { guardRequest } from './lib/auth';

export async function middleware(req: NextRequest) {
  const res = await guardRequest(req);
  if (!res) return NextResponse.next();
  if (res.status === 307 || res.status === 302) {
    return NextResponse.redirect(new URL('/login', req.url), 307);
  }
  return res;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|logo.png).*)'],
};
