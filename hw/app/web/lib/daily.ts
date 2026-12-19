import { pool } from './db';
import { REPORT_SQL, rowsFromCounts } from './report';

export async function dailyReport(date: string) {
  const { rows } = await pool().query(REPORT_SQL, [date]);
  return rowsFromCounts(date, rows);
}
