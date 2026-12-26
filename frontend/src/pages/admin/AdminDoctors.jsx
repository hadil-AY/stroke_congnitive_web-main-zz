import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Mail,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  ShieldOff,
  Stethoscope,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  createDoctorAccount,
  getDoctors,
  resetDoctorPassword,
  updateDoctorAccount,
} from '../../services/dashboardApi';

export default function AdminDoctors() {
  const [doctors, setDoctors] = useState([]);
  const [query, setQuery] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [modal, setModal] = useState(null);
  const [password, setPassword] = useState('');
  const [modalBusy, setModalBusy] = useState(false);

  function notify(message) {
    setToast(message);
    window.setTimeout(() => setToast(''), 2600);
  }

  function load() {
    setLoading(true);
    getDoctors()
      .then((data) => setDoctors(data.items))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }

  useEffect(load, []);

  const filtered = useMemo(
    () => doctors.filter((d) => `${d.name} ${d.email} ${d.phone || ''}`.toLowerCase().includes(query.trim().toLowerCase())),
    [doctors, query],
  );

  async function submitCreate(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setSaving(true);
    setError('');
    try {
      await createDoctorAccount({
        name: String(form.get('name') || '').trim(),
        email: String(form.get('email') || '').trim(),
        phone: String(form.get('phone') || '').trim(),
        password: String(form.get('password') || ''),
        otpEnabled: form.get('otpEnabled') === 'on',
      });
      formElement.reset();
      setShowCreate(false);
      notify('تم إنشاء حساب الطبيب بنجاح');
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(doctor) {
    const action = doctor.isActive ? 'إيقاف' : 'تفعيل';
    if (!window.confirm(`${action} حساب ${doctor.name}؟`)) return;
    try {
      await updateDoctorAccount(doctor.id, { isActive: !doctor.isActive });
      notify(`تم ${action} الحساب`);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggleOtp(doctor) {
    const action = doctor.otpEnabled ? 'إيقاف' : 'تفعيل';
    if (!window.confirm(`${action} التحقق بخطوتين (OTP) لحساب ${doctor.name}؟`)) return;
    try {
      await updateDoctorAccount(doctor.id, { otpEnabled: !doctor.otpEnabled });
      notify(`تم ${action} التحقق بخطوتين`);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  function openReset(doctor) {
    setModal({ doctor });
    setPassword('');
    setError('');
  }

  async function submitReset(event) {
    event.preventDefault();
    setModalBusy(true);
    setError('');
    try {
      await resetDoctorPassword(modal.doctor.id, password);
      setModal(null);
      setPassword('');
      notify('تم تعيين كلمة المرور الجديدة');
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setModalBusy(false);
    }
  }

  return (
    <div className="admin-page">
      <div className="page-intro">
        <div>
          <div className="breadcrumb">لوحة الإدارة <ArrowLeft size={13} /> الأطباء</div>
          <h1>حسابات الأطباء</h1>
          <p>أنشئ حسابات الأطباء، فعّلها أو أوقفها، وعيّن كلمات مرور جديدة عند الحاجة.</p>
        </div>
        <button className="primary-button" onClick={() => setShowCreate((v) => !v)}>
          {showCreate ? <X size={17} /> : <Plus size={17} />}
          {showCreate ? 'إغلاق النموذج' : 'إنشاء حساب طبيب'}
        </button>
      </div>

      {error && <div className="error-banner" role="alert">{error}</div>}
      {toast && <div className="save-toast"><CheckCircle2 size={16} /> {toast}</div>}

      {showCreate && (
        <form className="panel admin-form-panel" onSubmit={submitCreate}>
          <div className="panel-heading">
            <div><h2>بيانات الطبيب الجديد</h2><p>سيستخدم الطبيب البريد وكلمة المرور للدخول إلى بوابة المعالج.</p></div>
            <Stethoscope size={20} />
          </div>
          <div className="admin-form-grid">
            <label><span>الاسم الكامل</span><input name="name" required minLength="2" placeholder="د. اسم الطبيب" /></label>
            <label><span>البريد الإلكتروني</span><input name="email" type="email" required placeholder="doctor@example.com" /></label>
            <label><span>رقم الهاتف (اختياري)</span><input name="phone" placeholder="059..." /></label>
            <label><span>كلمة المرور</span><input name="password" type="text" required minLength="6" placeholder="6 أحرف على الأقل" /></label>
            <label className="admin-checkbox-field">
              <input name="otpEnabled" type="checkbox" />
              <span>تفعيل التحقق بخطوتين (OTP) عند الدخول</span>
            </label>
          </div>
          <div className="admin-form-actions">
            <button type="submit" className="primary-button" disabled={saving}>{saving ? 'جارٍ الحفظ…' : 'إنشاء الحساب'}</button>
            <button type="button" className="secondary-button" onClick={() => setShowCreate(false)}>إلغاء</button>
          </div>
        </form>
      )}

      <div className="admin-toolbar">
        <div className="search-box">
          <Search size={18} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث بالاسم أو البريد الإلكتروني…" />
        </div>
        <span className="admin-count">{filtered.length} من {doctors.length} طبيب</span>
      </div>

      <section className="panel admin-table-panel">
        {loading ? (
          <div className="empty-state">جارٍ تحميل الأطباء…</div>
        ) : filtered.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr><th>الطبيب</th><th>البريد الإلكتروني</th><th>الهاتف</th><th>الحالة</th><th>OTP</th><th>تاريخ الإنشاء</th><th>إجراءات</th></tr>
              </thead>
              <tbody>
                {filtered.map((doctor) => (
                  <tr key={doctor.id}>
                    <td>
                      <div className="admin-doctor-cell">
                        <div className={`admin-avatar ${doctor.isActive ? '' : 'muted'}`}>{(doctor.name || 'ط').trim().charAt(0)}</div>
                        <div><strong>{doctor.name}</strong><small>حساب طبيب #{doctor.id}</small></div>
                      </div>
                    </td>
                    <td><span className="admin-contact"><Mail size={14} /> {doctor.email}</span></td>
                    <td>{doctor.phone ? <span className="admin-contact"><Phone size={14} /> {doctor.phone}</span> : <span className="muted-dash">—</span>}</td>
                    <td><span className={`status-badge ${doctor.isActive ? 'active' : 'inactive'}`}>{doctor.isActive ? 'نشط' : 'موقوف'}</span></td>
                    <td><span className={`status-badge ${doctor.otpEnabled ? 'otp' : 'off'}`}>{doctor.otpEnabled ? 'مفعّل' : 'غير مفعّل'}</span></td>
                    <td>{doctor.createdAt ? new Date(doctor.createdAt).toLocaleDateString('ar', { dateStyle: 'medium' }) : '—'}</td>
                    <td>
                      <div className="admin-row-actions">
                        <button className="icon-action" onClick={() => openReset(doctor)} title="تعيين كلمة مرور جديدة" aria-label="تعيين كلمة مرور جديدة"><KeyRound size={16} /></button>
                        <button className={`icon-action ${doctor.otpEnabled ? 'success' : ''}`} onClick={() => toggleOtp(doctor)} title={doctor.otpEnabled ? 'إيقاف التحقق بخطوتين' : 'تفعيل التحقق بخطوتين'} aria-label={doctor.otpEnabled ? 'إيقاف التحقق بخطوتين' : 'تفعيل التحقق بخطوتين'}>
                          {doctor.otpEnabled ? <ShieldOff size={16} /> : <ShieldCheck size={16} />}
                        </button>
                        <button className={`icon-action ${doctor.isActive ? 'danger' : 'success'}`} onClick={() => toggleActive(doctor)} title={doctor.isActive ? 'إيقاف الحساب' : 'تفعيل الحساب'} aria-label={doctor.isActive ? 'إيقاف الحساب' : 'تفعيل الحساب'}>
                          {doctor.isActive ? <UserX size={16} /> : <UserCheck size={16} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">{query ? 'لا توجد نتائج مطابقة للبحث.' : 'لا يوجد أطباء بعد. أنشئ أول حساب طبيب.'}</div>
        )}
      </section>

      {modal && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <form className="admin-modal" onSubmit={submitReset}>
            <div className="admin-modal-head">
              <div><h3>تعيين كلمة مرور جديدة</h3><p>للطبيب: {modal.doctor.name} — {modal.doctor.email}</p></div>
              <button type="button" className="icon-action" onClick={() => setModal(null)} aria-label="إغلاق"><X size={17} /></button>
            </div>
            <label className="admin-field"><span>كلمة المرور الجديدة</span><input type="text" value={password} onChange={(e) => setPassword(e.target.value)} minLength="6" required placeholder="6 أحرف على الأقل" autoFocus /></label>
            <div className="admin-modal-actions">
              <button type="submit" className="primary-button" disabled={modalBusy}>{modalBusy ? 'جارٍ الحفظ…' : 'حفظ كلمة المرور'}</button>
              <button type="button" className="secondary-button" onClick={() => setModal(null)}>إلغاء</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
