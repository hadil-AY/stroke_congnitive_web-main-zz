import { useEffect, useState } from 'react';
import { Bell, Check, ChevronLeft, Clock3, KeyRound, LockKeyhole, Palette, Save, ShieldCheck, UserRound } from 'lucide-react';
import { changePassword, getSettings, saveSettings } from '../../services/dashboardApi';
import { getAccount, roleLabel } from '../../services/auth';

const sections = [
  { id: 'profile', label: 'الملف الشخصي', icon: UserRound },
  { id: 'notifications', label: 'الإشعارات', icon: Bell },
  { id: 'security', label: 'الأمان والخصوصية', icon: ShieldCheck },
  { id: 'appearance', label: 'المظهر', icon: Palette },
];

export default function Settings() {
  const account = getAccount();
  const [active, setActive] = useState('profile');
  const [saved, setSaved] = useState(false);
  const [email, setEmail] = useState(true);
  const [sessions, setSessions] = useState(true);
  const [reports, setReports] = useState(true);
  const [compact, setCompact] = useState(false);
  const [profile, setProfile] = useState({ name: account?.name || 'د. أحمد محمد', title: 'معالج معرفي', email: account?.email || 'ahmad@example.com', phone: '', bio: '' });
  const [reminderMinutes, setReminderMinutes] = useState('30');
  const [error, setError] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordMsg, setPasswordMsg] = useState('');
  const [passwordErr, setPasswordErr] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);

  useEffect(() => { getSettings().then((data) => {
    if (data.profile && Object.keys(data.profile).length) setProfile((p) => ({ ...p, ...data.profile }));
    if (data.notifications) { setEmail(data.notifications.email ?? true); setSessions(data.notifications.sessions ?? true); setReports(data.notifications.reports ?? true); setReminderMinutes(String(data.notifications.reminderMinutes ?? 30)); }
    if (data.appearance) setCompact(data.appearance.compact ?? false);
  }).catch((e) => setError(e.message)); }, []);

  const save = async () => { setError(''); try { await saveSettings({ profile, notifications: { email, sessions, reports, reminderMinutes: Number(reminderMinutes) }, appearance: { compact } }); setSaved(true); window.setTimeout(() => setSaved(false), 2200); } catch (e) { setError(e.message); } };
  const submitPassword = async (e) => { e.preventDefault(); setPasswordBusy(true); setPasswordErr(''); setPasswordMsg(''); try { const data = await changePassword({ currentPassword, newPassword }); setPasswordMsg(data.message || 'تم تحديث كلمة المرور'); setCurrentPassword(''); setNewPassword(''); } catch (err) { setPasswordErr(err.message); } finally { setPasswordBusy(false); } };

  return (
    <div className="settings-page">
      <div className="page-intro settings-intro">
        <div><h1>الإعدادات</h1><p>تحكم في بيانات الحساب والإشعارات والمظهر من مكان واحد.</p></div>
        <button className="primary-button" onClick={save}><Save size={16}/> حفظ التغييرات</button>
      </div>

      {saved && <div className="save-toast"><Check size={16}/> تم حفظ التغييرات بنجاح</div>}
      {error && <div className="error-banner" role="alert">{error}</div>}

      <div className="settings-layout">
        <aside className="panel settings-nav">
          <div className="settings-user"><div className="settings-avatar">{(account?.name || 'د').trim().charAt(0)}</div><div><strong>{account?.name || 'د. أحمد محمد'}</strong><span>{roleLabel(account?.role || 'doctor')}</span></div></div>
          <div className="settings-nav-list">{sections.map(({ id, label, icon: Icon }) => <button key={id} className={active === id ? 'active' : ''} onClick={() => setActive(id)}><Icon size={17}/><span>{label}</span><ChevronLeft size={14}/></button>)}</div>
        </aside>

        <section className="panel settings-content">
          {active === 'profile' && <>
            <div className="settings-section-heading"><div><h2>الملف الشخصي</h2><p>المعلومات الأساسية التي تظهر داخل المنصة.</p></div><UserRound size={20}/></div>
            <div className="settings-form-grid">
              <label><span>الاسم الكامل</span><input value={profile.name||''} onChange={e=>setProfile({...profile,name:e.target.value})} /></label>
              <label><span>المسمى الوظيفي</span><input value={profile.title||''} onChange={e=>setProfile({...profile,title:e.target.value})} /></label>
              <label><span>البريد الإلكتروني</span><input value={profile.email||''} type="email" onChange={e=>setProfile({...profile,email:e.target.value})} /></label>
              <label><span>رقم الهاتف</span><input value={profile.phone||''} onChange={e=>setProfile({...profile,phone:e.target.value})} /></label>
              <label className="full"><span>نبذة مختصرة</span><textarea value={profile.bio||''} onChange={e=>setProfile({...profile,bio:e.target.value})} rows="4" /></label>
            </div>
          </>}

          {active === 'notifications' && <>
            <div className="settings-section-heading"><div><h2>إعدادات الإشعارات</h2><p>اختر التنبيهات التي تريد استقبالها أثناء العمل.</p></div><Bell size={22} className="settings-heading-icon"/></div>
            <div className="settings-option-list">
              <Toggle title="تنبيهات البريد الإلكتروني" text="استقبال ملخصات وتحديثات مهمة على البريد." value={email} onChange={setEmail}/>
              <Toggle title="تذكير الجلسات" text="تنبيه قبل بدء الجلسات المجدولة." value={sessions} onChange={setSessions}/>
              <Toggle title="جاهزية التقارير" text="تنبيه عند اكتمال تقرير يحتاج إلى مراجعة." value={reports} onChange={setReports}/>
            </div>
            <div className="settings-info"><Clock3 size={17}/><div><strong>توقيت التذكيرات</strong><span>تفضيل محفوظ؛ إرسال التذكيرات الفعلي يحتاج خدمة إشعارات.</span></div><select value={reminderMinutes} onChange={e=>setReminderMinutes(e.target.value)}><option value="15">15 دقيقة</option><option value="30">30 دقيقة</option><option value="60">ساعة</option></select></div>
          </>}

          {active === 'security' && <>
            <div className="settings-section-heading"><div><h2>الأمان والخصوصية</h2><p>إدارة خيارات حماية الحساب وبيانات المرضى.</p></div><LockKeyhole size={22} className="settings-heading-icon"/></div>
            <div className="security-cards"><div><ShieldCheck size={18}/><strong>تسجيل الدخول مفعّل</strong><p>كل مستخدم يدخل بحسابه، ومدير المنصة يدير حسابات الأطباء والاستعادة.</p><span>أدوار المنصة: مدير، طبيب، مريض</span></div><div><LockKeyhole size={18}/><strong>استعادة كلمة المرور</strong><p>إذا نسيت كلمة المرور استخدم خيار «نسيت كلمة المرور» في صفحة الدخول، وسيصل الطلب إلى مدير المنصة.</p></div></div>
            <form className="settings-password-form" onSubmit={submitPassword}>
              <div className="settings-section-heading"><div><h3>تغيير كلمة المرور</h3><p>حدّث كلمة مرور حسابك الحالي.</p></div><KeyRound size={20} className="settings-heading-icon"/></div>
              {passwordErr && <div className="error-banner" role="alert">{passwordErr}</div>}
              {passwordMsg && <div className="save-toast"><Check size={15}/> {passwordMsg}</div>}
              <div className="settings-form-grid">
                <label><span>كلمة المرور الحالية</span><input type="password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} required autoComplete="current-password"/></label>
                <label><span>كلمة المرور الجديدة</span><input type="password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} required minLength="6" autoComplete="new-password"/></label>
              </div>
              <button className="primary-button" disabled={passwordBusy}>{passwordBusy?'جارٍ الحفظ…':'تحديث كلمة المرور'}</button>
            </form>
          </>}

          {active === 'appearance' && <>
            <div className="settings-section-heading"><div><h2>المظهر</h2><p>خصّص طريقة عرض المنصة بما يناسب أسلوب عملك.</p></div><Palette size={22} className="settings-heading-icon"/></div>
            <div className="theme-preview"><div className="theme-card selected"><div className="theme-mini-sidebar"/><div className="theme-mini-content"><i/><i/><i/></div><b>الوضع الفاتح</b><span>المظهر الحالي</span></div><div className="theme-card disabled"><div className="theme-mini-sidebar dark"/><div className="theme-mini-content dark"><i/><i/><i/></div><b>الوضع الداكن</b><span>متاح لاحقًا</span></div></div>
            <Toggle title="عرض أكثر اختصارًا" text="تقليل المسافات الداخلية لعرض معلومات أكثر في الشاشة." value={compact} onChange={setCompact}/>
          </>}
        </section>
      </div>
    </div>
  );
}

function Toggle({ title, text, value, onChange }) {
  return <div className="settings-toggle-row"><div><strong>{title}</strong><p>{text}</p></div><button className={`toggle ${value ? 'on' : ''}`} onClick={() => onChange(!value)} aria-label={title}><span/></button></div>;
}
