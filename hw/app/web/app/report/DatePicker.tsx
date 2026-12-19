'use client';

export default function DatePicker({ date }: { date: string }) {
  return <label>วันที่รับภาพ (เวลาไทย)
    <input type="date" data-testid="report-date" defaultValue={date}
      onChange={e => { if (e.target.value) window.location.assign('/report?date=' + e.target.value); }} />
  </label>;
}
