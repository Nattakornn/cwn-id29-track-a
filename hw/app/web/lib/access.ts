// CoolerCheck · สิทธิ์ 3 บทบาทตาม G12 · ฟังก์ชันล้วน ใช้ได้ทั้ง middleware (Edge) และ route handler
//   staff    (ผู้ส่งงาน)    : ส่งงาน · ดูผลของเขตตัวเอง
//   reviewer (ผู้ตรวจทาน)  : ดูผลทุกเขต · แก้ผล · ดูรายงาน/CSV
//   admin    (ผู้ดูแลระบบ) : ดู /telemetry อย่างเดียว
// ไม่มีสิทธิ์: หน้าเว็บ → redirect /login · API → 403

export type Role = 'staff' | 'reviewer' | 'admin';
export const ROLES: readonly Role[] = ['staff', 'reviewer', 'admin'];

export type Action = 'submit' | 'view_results' | 'override' | 'view_report' | 'view_telemetry';

export type SessionUser = {
  id: number;
  username: string;
  role: Role;
  /** U1 · U2 สำหรับ staff · null สำหรับ reviewer และ admin */
  unit: string | null;
};

export const PERMISSIONS: Record<Action, readonly Role[]> = {
  submit: ['staff'],
  view_results: ['staff', 'reviewer'],
  override: ['reviewer'],
  view_report: ['reviewer'],
  view_telemetry: ['admin'],
};

export function isRole(v: unknown): v is Role {
  return typeof v === 'string' && (ROLES as readonly string[]).includes(v);
}

export function can(user: Pick<SessionUser, 'role'> | null | undefined, action: Action): boolean {
  return !!user && isRole(user.role) && PERMISSIONS[action].includes(user.role);
}

/**
 * ขอบเขตเขตที่ผู้ใช้เห็นใน /results
 *  - { all: true }            reviewer เห็นทุกเขต
 *  - { all: false, units }    staff เห็นเฉพาะเขตตัวเอง
 *  - null                     ไม่มีสิทธิ์ดูผล (admin หรือไม่ได้ล็อกอิน)
 */
export type UnitScope = { all: true } | { all: false; units: string[] };

export function resultScope(user: SessionUser | null | undefined): UnitScope | null {
  if (!can(user, 'view_results') || !user) return null;
  if (user.role === 'reviewer') return { all: true };
  return { all: false, units: user.unit ? [user.unit] : [] };
}

export function canSeeUnit(user: SessionUser | null | undefined, unitId: string): boolean {
  const scope = resultScope(user);
  if (!scope) return false;
  return scope.all || scope.units.includes(unitId);
}

/** หน่วยงานที่ผู้ส่งงานใช้บันทึกชุด (null = ส่งไม่ได้) */
export function submitUnit(user: SessionUser | null | undefined): string | null {
  if (!can(user, 'submit') || !user?.unit) return null;
  return user.unit;
}

/** หน้าแรกของแต่ละบทบาทหลังล็อกอิน */
export function homePath(role: Role): string {
  switch (role) {
    case 'staff':
      return '/submit';
    case 'reviewer':
      return '/results';
    case 'admin':
      return '/telemetry';
  }
}

// ---------------------------------------------------------------------------
// ตารางเส้นทาง → สิทธิ์ (ใช้ใน middleware และ route)
// ---------------------------------------------------------------------------

type Rule = {
  /** ตรวจด้วย prefix ของ path (ตรงทั้งคำหรือมี / ต่อ) หรือ RegExp */
  match: string | RegExp;
  /** 'public' = ไม่ต้องล็อกอิน · 'any' = ล็อกอินบทบาทใดก็ได้ · หรือ action */
  need: 'public' | 'any' | Action;
  methods?: readonly string[];
};

// เรียงจากเจาะจงไปทั่วไป · ตัวแรกที่ตรงใช้ตัดสิน
export const ROUTE_RULES: readonly Rule[] = [
  { match: '/login', need: 'public' },
  { match: '/logout', need: 'public' },
  { match: '/api/health', need: 'public' },
  { match: '/api/login', need: 'public' },
  { match: '/api/logout', need: 'public' },
  { match: '/api/auth', need: 'public' },
  { match: '/api/test', need: 'public' }, // route ตรวจ ENABLE_TEST_API + X-Test-Key เอง
  { match: '/_next', need: 'public' },
  { match: '/favicon.ico', need: 'public' },
  { match: '/logo.png', need: 'public' },

  // แก้ผล (ต้องมาก่อนกฎของ /api/items และ /api/results)
  { match: /^\/api\/(?:.+\/)?overrides?(?:\/|$)/, need: 'override' },

  { match: '/submit', need: 'submit' },
  { match: '/api/submit', need: 'submit' },

  { match: '/results', need: 'view_results' },
  { match: '/api/results', need: 'view_results' },
  { match: '/api/items', need: 'view_results' },

  { match: '/report', need: 'view_report' },
  { match: '/api/report', need: 'view_report' },

  { match: '/telemetry', need: 'view_telemetry' },
  { match: '/api/telemetry', need: 'view_telemetry' },

  { match: '/me', need: 'any' },
  { match: '/api/me', need: 'any' },
];

function matches(rule: Rule, pathname: string, method: string): boolean {
  if (rule.methods && !rule.methods.includes(method)) return false;
  if (typeof rule.match === 'string') {
    return pathname === rule.match || pathname.startsWith(rule.match + '/');
  }
  return rule.match.test(pathname);
}

export function isApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}

/** สิทธิ์ที่เส้นทางนี้ต้องการ · เส้นทางที่ไม่อยู่ในตารางต้องล็อกอิน */
export function requiredFor(pathname: string, method = 'GET'): Rule['need'] {
  const m = method.toUpperCase();
  for (const r of ROUTE_RULES) if (matches(r, pathname, m)) return r.need;
  return 'any';
}

export type AccessDecision =
  | { allow: true }
  | { allow: false; status: 403; redirect: null }
  | { allow: false; status: 307; redirect: '/login' };

/** ตัดสินสิทธิ์ของคำขอ · หน้าเว็บที่ไม่ผ่าน → redirect /login · API ที่ไม่ผ่าน → 403 */
export function checkAccess(
  pathname: string,
  method: string,
  user: SessionUser | null | undefined,
): AccessDecision {
  const need = requiredFor(pathname, method);
  let ok: boolean;
  if (need === 'public') ok = true;
  else if (need === 'any') ok = !!user && isRole(user.role);
  else ok = can(user, need);
  if (ok) return { allow: true };
  if (isApiPath(pathname)) return { allow: false, status: 403, redirect: null };
  return { allow: false, status: 307, redirect: '/login' };
}
