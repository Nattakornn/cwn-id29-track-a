'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function Refresh() {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) router.refresh(); }, 2000);
    return () => clearInterval(id);
  }, [router]);
  return null;
}
