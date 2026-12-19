import './style.css';
// Root layout ขั้นต่ำ (Next.js App Router ต้องมี) · ไม่ใส่ build-stamp เพราะแต่ละหน้าใส่เอง (ดู B08)
import type { ReactNode } from 'react';

export const metadata = { title: 'CoolerCheck' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
