import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, CheckCircle2, Filter, KeyRound, Plus, Search, UserRound } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { createPatient, getPatients } from '../../services/dashboardApi';

const filters = ['الكل', 'مستقر', 'يحتاج متابعة', 'يحتاج مراجعة'];

export default function Patients() {
  const [patients, setPatients] = useState([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('الكل');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [withAccount, setWithAccount] = useState(false);
  const navigate = useNavigate();

  const load = () => {
    setLoading(true);
    getPatients()
      .then((r) => setPatients(r.items))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const filtered = useMemo(
    () => patients.filter((p) => (filter === 'الكل' || p.status === filter) && `${p.name} ${p.condition} ${p.patientCode} ${p.account?.email || ''}`.includes(query.trim())),
    [patients, query, filter],
  );

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    const d = new FormData(e.currentTarget);
    const email = String(d.get('email') || '').trim();
    const password = String(d.get('password') || '');
    if (email && password.length < 6) {
      setSaving(false);
      setError('كلمة مرور حساب المريض يجب أن تكون 6 أحرف على الأقل');
      return;
    }
    try {
      await createPatient({
        name: d.get('name'),
        age: d.get('age') ? Number(d.get('age')) : null,
        phone: d.get('phone') || '',
        condition: d.get('condition'),
        diagnosis: d.get('condition'),
        level: d.get('level'),
        assignedDomains: [],
        email: email || null,
        password: email ? password : null,
      });
      setAdding(false);
      setWithAccount(false);
      setNotice(email ? 'تم إضافة المريض وإنشاء حساب دخول له' : 'تم إضافة المريض بنجاح');
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const counts = filters.slice(1).map((s) => patients.filter((p) => p.status === s).length);
  const averageAdherence = patients.length ? Math.round(patients.reduce((total, p) => total + (p.adherence?.compliance || 0), 0) / patients.length) : 0;
  const atRisk = patients.filter((p) => p.adherence?.risk === 'high').length;

  return <div className="patients-page">
    <div className="page-intro patients-intro">
      <div>
        <div className="breadcrumb">الرئيسية <ChevronLeft size={13} /> المرضى</div>
        <h1>المرضى</h1>
        <p>إدارة ومتابعة حالات المرضى وبرامج التأهيل المعرفي، وإنشاء حسابات دخول لهم.</p>
      </div>
      <button className="primary-button" onClick={() => { setAdding((v) => !v); setWithAccount(false); setError(''); }}><Plus size={17} /> إضافة مريض</button>
    </div>

    {error && <div className="error-banner" role="alert">{error}</div>}
    {notice && <div className="save-toast"><CheckCircle2 size={16} /> {notice}</div>}

    <div className="patient-stats">
      <div><span>إجمالي المرضى</span><strong>{patients.length}</strong><small>حالة مسجلة</small></div>
      {filters.slice(1).map((s, i) => <div key={s}><span>{s}</span><strong>{counts[i]}</strong><small>حسب الحالة الحالية</small></div>)}
      <div><span>متوسط الالتزام</span><strong>{averageAdherence}%</strong><small>{atRisk ? `${atRisk} حالة بحاجة لمتابعة` : 'جميع الحالات منتظمة'}</small></div>
    </div>

    {adding && <form className="panel patient-create-form" onSubmit={submit}>
      <h3>إضافة مريض</h3>
      <div className="patient-form-grid">
        <label>الاسم<input name="name" required minLength="2" /></label>
        <label>العمر<input name="age" type="number" min="1" max="120" /></label>
        <label>رقم الهاتف<input name="phone" placeholder="059..." /></label>
        <label>الحالة / التشخيص<input name="condition" defaultValue="تأهيل معرفي" required /></label>
        <label>المستوى<select name="level"><option>مبتدئ</option><option>متوسط</option><option>متقدم</option></select></label>
      </div>

      <label className="patient-account-toggle">
        <input type="checkbox" checked={withAccount} onChange={(e) => setWithAccount(e.target.checked)} />
        <span><KeyRound size={16} /> إنشاء حساب دخول للمريض</span>
        <small>اختياري — يستخدمه المريض لتسجيل الدخول إلى تطبيق المريض.</small>
      </label>

      {withAccount && <div className="patient-form-grid account-fields">
        <label>البريد الإلكتروني للمريض<input name="email" type="email" required placeholder="patient@example.com" /></label>
        <label>كلمة المرور<input name="password" type="text" required minLength="6" placeholder="6 أحرف على الأقل" /></label>
      </div>}

      <div className="patient-form-actions">
        <button className="primary-button" disabled={saving}>{saving ? 'جارٍ الحفظ…' : 'حفظ المريض'}</button>
        <button type="button" className="secondary-button" onClick={() => setAdding(false)}>إلغاء</button>
      </div>
    </form>}

    <section className="panel patients-panel">
      <div className="patients-toolbar"><div className="search-box"><Search size={18} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث عن الاسم أو الحالة أو الرقم…" /></div><div className="filter-box"><Filter size={16} /> <span>التصفية</span></div></div>
      <div className="filter-tabs">{filters.map((item) => <button key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{item}</button>)}</div>
      {loading ? <div className="empty-state">جارٍ تحميل المرضى…</div> : <div className="patients-table-wrap"><table className="patients-table"><thead><tr><th>المريض</th><th>العمر</th><th>الحالة / التشخيص</th><th>المستوى</th><th>التقدم</th><th>الالتزام</th><th>آخر جلسة</th><th>الحالة</th><th>حساب الدخول</th></tr></thead><tbody>{filtered.map((p) => <tr key={p.id} onClick={() => navigate(`/therapist/patients/${p.id}`)} className="clickable-row"><td><div className="patient-cell"><div className="patient-avatar"><UserRound size={17} /></div><div><strong>{p.name}</strong><small>#{p.id} · {p.patientCode}</small></div></div></td><td>{p.age ? `${p.age} سنة` : '—'}</td><td>{p.condition}</td><td><span className="level-pill">{p.level}</span></td><td><div className="progress-cell"><div className="progress-track"><span style={{ width: `${p.progress}%` }} /></div><b>{p.progress}%</b></div></td><td><div className={`adherence-cell tone-${p.adherence?.risk || 'low'}`}><div className="adherence-bar"><span style={{ width: `${p.adherence?.compliance || 0}%` }} /></div><div><b>{p.adherence?.compliance ?? 0}%</b><small>{p.adherence?.riskLabel || '—'}</small></div></div></td><td>{p.lastSession ? new Date(p.lastSession).toLocaleString('ar', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</td><td><span className={`patient-status ${p.status === 'مستقر' ? 'stable' : p.status === 'يحتاج متابعة' ? 'follow' : 'review'}`}>{p.status}</span></td><td>{p.account ? <span className="account-pill"><KeyRound size={12} /> {p.account.email}</span> : <span className="muted-dash">لا يوجد</span>}</td></tr>)}</tbody></table>{!filtered.length && <div className="empty-state">{loading ? 'جارٍ التحميل…' : 'لا توجد نتائج مطابقة.'}</div>}</div>}
      <div className="table-footer"><span>عرض {filtered.length} من أصل {patients.length} مريض</span><button className="text-button" onClick={load}>تحديث البيانات</button></div>
    </section>
  </div>;
}
