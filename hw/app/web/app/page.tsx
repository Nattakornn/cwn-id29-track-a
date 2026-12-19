import { redirect } from 'next/navigation';
import { homePath } from '../lib/access';
import { currentUser } from '../lib/session';

export default async function Home() {
  const user = await currentUser();
  redirect(user ? homePath(user.role) : '/login');
}
