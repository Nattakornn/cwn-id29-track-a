import { requireAction } from '../../../../lib/auth';
import { json } from '../../../../lib/db';
import { dailyReport } from '../../../../lib/daily';
import { bangkokDate, csvFilename, isValidDate, toCsv } from '../../../../lib/report';

export async function GET(req: Request) {
  const user = await requireAction(req, 'view_report');
  if (user instanceof Response) return user;
  const date = new URL(req.url).searchParams.get('date') ?? bangkokDate();
  if (!isValidDate(date)) return json({ error: 'วันที่ไม่ถูกต้อง' }, 400);
  return new Response(toCsv(await dailyReport(date)), { headers: {
    'content-type': 'text/csv; charset=utf-8',
    'content-disposition': 'attachment; filename="' + csvFilename(date) + '"',
    'cache-control': 'no-store',
  } });
}
