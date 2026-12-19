import { redirect } from 'next/navigation';
import { can } from '../../lib/access';
import { currentUser } from '../../lib/session';
import { pool } from '../../lib/db';
import BuildStamp from '../../components/BuildStamp';
import Nav from '../../components/Nav';
import Refresh from './Refresh';

export default async function Telemetry() {
  const user = await currentUser();
  if (!user || !can(user, 'view_telemetry')) redirect('/login');
  const { rows: [queue] } = await pool().query(`
    SELECT count(*)::int AS pending FROM items WHERE NOT urgent AND status IN ('QUEUED','PROCESSING')`);
  const { rows } = await pool().query(`
    WITH seen AS (
      SELECT *, greatest(last_ok_at, last_fail_at) AS last_seen FROM upstream_stats
    )
    SELECT upstream, count, CASE
      WHEN NOT last_ok OR (last_seen < now() - interval '30 seconds'
        AND max(last_seen) OVER () >= now() - interval '30 seconds') THEN 'down'
      ELSE 'up' END AS state
    FROM seen ORDER BY upstream`);
  return <main>
    <Nav user={user} current="/telemetry" />
    <Refresh />
    <section className="panel">
      <h1>สถานะระบบ</h1>
      <p>งานปกติที่รอหรือกำลังประมวลผล <strong data-testid="telemetry-pending">{queue.pending}</strong> ภาพ</p>
      <table>
        <thead><tr><th>เซิร์ฟเวอร์ AI</th><th>สถานะ</th><th>คำขอที่สำเร็จ</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.upstream} data-testid="upstream-row" data-upstream={r.upstream}
          data-state={r.state} data-count={r.count}>
          <td>{r.upstream}</td><td>{r.state}</td><td>{r.count}</td>
        </tr>)}</tbody>
      </table>
      {!rows.length && <p>ยังไม่มีคำขอไปยังเซิร์ฟเวอร์ AI</p>}
    </section>
    <BuildStamp />
  </main>;
}
