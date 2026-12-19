import BuildStamp from '../../components/BuildStamp';
import RequestForm from '../../components/RequestForm';

export const dynamic = 'force-dynamic';
export default function Login() {
  return <main className="login">
    <section className="panel">
      <img src="/logo.png" alt="" width="68" height="68" />
      <h1>เข้าสู่ระบบ CoolerCheck</h1>
      <RequestForm action="login" />
    </section>
    <BuildStamp />
  </main>;
}
