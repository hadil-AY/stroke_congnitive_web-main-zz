import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Brain, CalendarDays, ClipboardCopy, Flame, LogOut, ShieldCheck, Smartphone, UserRound } from 'lucide-react';
import { clearAuth, getAccount } from '../../services/auth';
import { getMe, getPatientAppHome, logout } from '../../services/dashboardApi';

export default function PatientHome() {
  const account = getAccount();
  const [me, setMe] = useState(account);
  const [home, setHome] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    getMe().then((data) => setMe(data.account)).catch(() => {});
  }, []);

  useEffect(() => {
    if (me?.patientCode) getPatientAppHome(me.patientCode).then(setHome).catch(() => {});
  }, [me?.patientCode]);

  async function handleLogout() {
    try { await logout(); } catch { /* ignore */ }
    clearAuth();
    navigate('/login', { replace: true });
  }

  function copyCode() {
    if (me?.patientCode) navigator.clipboard?.writeText(me.patientCode);
  }

  return (
    <div className="patient-portal">
      <header className="patient-portal-top">
        <div className="auth-visual-brand">
          <div className="brand-mark"><Brain size={25} /></div>
          <div><strong>منصة التأهيل المعرفي</strong><span>بوابة المريض</span></div>
        </div>
        <button className="secondary-button" onClick={handleLogout}><LogOut size={16} /> تسجيل الخروج</button>
      </header>
      <main className="patient-portal-main">
        <section className="panel patient-portal-card">
          <div className="patient-portal-avatar"><UserRound size={30} /></div>
          <span className="status-badge active">حساب نشط</span>
          <h1>أهلًا، {me?.patientName || me?.name || 'بك'}</h1>
          <p>تم إنشاء حسابك بنجاح. استخدم الرمز أدناه عند تسجيل الدخول في تطبيق المريض.</p>
          {me?.patientCode && (
            <button className="patient-code-box" onClick={copyCode} title="نسخ الرمز">
              <span>رمز المريض</span>
              <strong>{me.patientCode}</strong>
              <ClipboardCopy size={17} />
            </button>
          )}
          {home && <div className="patient-home-insights">
            <div className="patient-insight">
              <div className="patient-insight-icon blue"><CalendarDays size={19} /></div>
              <div><span>الموعد القادم</span><strong>{home.nextAppointment ? `${new Date(home.nextAppointment.scheduledAt).toLocaleDateString('ar', { weekday: 'short', day: 'numeric', month: 'short' })} · ${new Date(home.nextAppointment.scheduledAt).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })}` : 'لا يوجد موعد قادم'}</strong><small>{home.nextAppointment?.type || 'سيظهر هنا عند جدولة الطبيب لموعدك'}</small></div>
            </div>
            <div className={`patient-insight adherence tone-${home.adherence.risk}`}>
              <div className="patient-insight-icon teal"><ShieldCheck size={19} /></div>
              <div><span>التزامك العام</span><strong>{home.adherence.compliance}%</strong><small>{home.adherence.riskLabel} · {home.adherence.exerciseDays7} أيام تمارين هذا الأسبوع</small></div>
              <div className="adherence-bar"><span style={{ width: `${home.adherence.compliance}%` }} /></div>
            </div>
            <div className="patient-insight">
              <div className="patient-insight-icon green"><Flame size={19} /></div>
              <div><span>الاستمرارية</span><strong>{home.adherence.streakWeeks} أسابيع متتالية</strong><small>نشاط منتظم في الجلسات والتمارين</small></div>
            </div>
          </div>}
          <div className="patient-portal-note">
            <Smartphone size={20} />
            <div><strong>تطبيق المريض</strong><span>افتح تطبيق التأهيل المعرفي على هاتفك وسجّل الدخول بالبريد وكلمة المرور اللذين حصلت عليهما من طبيبك.</span></div>
          </div>
          <button className="auth-submit" onClick={handleLogout}><LogOut size={17} /> تسجيل الخروج</button>
        </section>
      </main>
    </div>
  );
}
