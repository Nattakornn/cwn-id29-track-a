import type { SessionUser } from '../lib/access';

const ROLE_LABEL: Record<string, string> = { staff: 'ผู้ส่งงาน', reviewer: 'ผู้ตรวจทาน', admin: 'ผู้ดูแลระบบ' };

export default function Nav({ user, current }: { user: SessionUser; current: string }) {
  const link = (href: string, label: string) => (
    <a href={href} aria-current={current === href ? 'page' : undefined} style={{ fontWeight: current === href ? 700 : 400 }}>
      {label}
    </a>
  );
  return (
    <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '12px 0', borderBottom: '1px solid #e2e8f0', marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <img src="/logo.png" alt="" width={32} height={32} />
        <strong>CoolerCheck</strong>
      </div>
      <nav style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
        {user.role === 'staff' ? link('/submit', 'ส่งงาน') : null}
        {user.role !== 'admin' ? link('/results', 'ผลตรวจ') : null}
        {user.role === 'reviewer' ? link('/report', 'รายงานรายวัน') : null}
        {user.role === 'admin' ? link('/telemetry', 'สถานะระบบ') : null}
        <span style={{ color: '#64748b' }}>
          {user.username} · {ROLE_LABEL[user.role] ?? user.role}
          {user.unit ? ` · ${user.unit}` : ''}
        </span>
        <a href="/logout">ออกจากระบบ</a>
      </nav>
    </header>
  );
}
