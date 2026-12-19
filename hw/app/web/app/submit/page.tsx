import { redirect } from 'next/navigation';
import { currentUser } from '../../lib/session';
import { can } from '../../lib/access';
import BuildStamp from '../../components/BuildStamp';
import Nav from '../../components/Nav';
import RequestForm from '../../components/RequestForm';

export default async function Submit() {
  const user = await currentUser();
  if (!user || !can(user, 'submit')) redirect('/login');
  return <main>
    <Nav user={user} current="/submit" />
    <section className="panel">
      <h1>ส่งภาพตู้แช่ · {user.unit}</h1>
      <RequestForm action="submit" />
    </section>
    <BuildStamp />
  </main>;
}
