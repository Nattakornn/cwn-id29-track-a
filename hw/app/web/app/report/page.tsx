import { redirect } from 'next/navigation';
import { can } from '../../lib/access';
import { currentUser } from '../../lib/session';
import { bangkokDate, isValidDate } from '../../lib/report';
import { dailyReport } from '../../lib/daily';
import BuildStamp from '../../components/BuildStamp';
import Nav from '../../components/Nav';
import DatePicker from './DatePicker';

export default async function Report({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const user = await currentUser();
  if (!user || !can(user, 'view_report')) redirect('/login');
  const selected = (await searchParams).date;
  const date = selected && isValidDate(selected) ? selected : bangkokDate();
  const rows = await dailyReport(date);
  return <main>
    <Nav user={user} current="/report" />
    <section className="panel">
      <h1>รายงานรายวัน</h1>
      <div className="toolbar">
        <DatePicker date={date} />
        <a className="download" data-testid="report-export-csv" href={'/api/report/csv?date=' + date} download>ดาวน์โหลด CSV</a>
      </div>
      <table>
        <thead><tr>{['เขต','ทั้งหมด','OK','WARN','ALERT','INVALID','ERROR','อัตราปกติ (%)'].map(t => <th key={t}>{t}</th>)}</tr></thead>
        <tbody>{rows.map(r => <tr key={r.unit} data-testid="report-row" data-unit={r.unit}
          data-ok-rate={r.okRate} data-alert={r.alert_color} data-total={r.total} data-n-ok={r.ok}
          data-n-warn={r.warn} data-n-alert={r.alert} data-n-invalid={r.invalid} data-n-error={r.error}>
          <td>{r.unit}</td><td>{r.total}</td><td>{r.ok}</td><td>{r.warn}</td><td>{r.alert}</td>
          <td>{r.invalid}</td><td>{r.error}</td><td>{r.okRate}</td>
        </tr>)}</tbody>
      </table>
      <p>อัตราปกติคิดจาก OK, WARN และ ALERT เท่านั้น แถวสีแดงมีอัตราปกติต่ำกว่า 60%</p>
    </section>
    <BuildStamp />
  </main>;
}
