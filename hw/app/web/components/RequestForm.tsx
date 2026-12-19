'use client';

import { useState, type FormEvent } from 'react';

export default function RequestForm({ action }: { action: 'login' | 'submit' }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const form = new FormData(event.currentTarget);
      if (action === 'submit' && !(event.currentTarget.elements.namedItem('files') as HTMLInputElement).files?.length)
        form.delete('files');
      const response = await fetch('/api/' + action, { method: 'POST', body: form });
      const data = await response.json();
      if (response.ok) {
        window.location.assign(action === 'login' ? data.redirect : '/results');
        return;
      }
      setError(data.error || 'ไม่สามารถดำเนินการได้');
    } catch {
      setError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองอีกครั้ง');
    }
    setBusy(false);
  }
  return <form onSubmit={send} method="post" encType="multipart/form-data">
    {action === 'login' ? <>
      <label>ชื่อผู้ใช้<input name="username" data-testid="login-username" autoComplete="username" required /></label>
      <label>รหัสผ่าน<input name="password" data-testid="login-password" type="password" autoComplete="current-password" required /></label>
      <button type="submit" data-testid="login-submit" disabled={busy}>เข้าสู่ระบบ</button>
    </> : <>
      <label>เลือกภาพ JPG หรือ PNG จำนวน 1–30 ภาพ ขนาดไม่เกิน 5 MB ต่อภาพ
        <input name="files" data-testid="submit-files" type="file" multiple accept="image/jpeg,image/png" />
      </label>
      <label><input name="urgent" data-testid="submit-urgent" type="checkbox" /> ส่งด่วนทั้งชุด (สูงสุด 5 ภาพ)</label>
      <button type="submit" data-testid="submit-send" disabled={busy}>{busy ? 'กำลังส่ง…' : 'ส่งภาพตรวจ'}</button>
    </>}
    <div role="alert" data-testid={action + '-error'} hidden={!error}>{error}</div>
  </form>;
}
