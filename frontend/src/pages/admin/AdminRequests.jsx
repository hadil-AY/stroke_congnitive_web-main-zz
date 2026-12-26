import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock3,
  KeyRound,
  Mail,
  ShieldCheck,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  dismissResetRequest,
  getResetRequests,
  resolveResetRequest,
} from '../../services/dashboardApi';

const tabs = [
  ['pending', 'المعلّقة'],
  ['resolved', 'المعالجة'],
  ['dismissed', 'المرفوضة'],
  ['all', 'الكل'],
];

export default function AdminRequests() {
  const [requests, setRequests] = useState([]);
  const [tab, setTab] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [modal, setModal] = useState(null);
  const [password, setPassword] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [busy, setBusy] = useState(false);

  function notify(message) {
    setToast(message);
    window.setTimeout(() => setToast(''), 2600);
  }

  function load() {
    setLoading(true);
    const status = tab === 'all' ? '' : tab;
    getResetRequests(status)
      .then((data) => setRequests(data.items))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }

  useEffect(load, [tab]);

  const pendingCount = useMemo(() => requests.filter((r) => r.status === 'pending').length, [requests]);

  async function dismiss(request) {
    if (!window.confirm(`رفض طلب ${request.email} دون تغيير كلمة المرور؟`)) return;
    try {
      await dismissResetRequest(request.id);
      notify('تم رفض الطلب');
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  function openResolve(request) {
    setModal(request);
    setPassword('');
    setIsActive(request.account?.isActive ?? true);
    setError('');
  }

  async function submitResolve(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await resolveResetRequest(modal.id, { password, isActive });
      setModal(null);
      setPassword('');
      notify('تم تعيين كلمة المرور وإغلاق الطلب');
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-page">
      <div className="page-intro">
        <div>
          <div className="breadcrumb">لوحة الإدارة <ArrowLeft size={13} /> طلبات كلمة المرور</div>
          <h1>طلبات استعادة كلمة المرور</h1>
          <p>راجع الطلبات الواردة، عيّن كلمة مرور مؤقتة، ثم سلّمها لصاحب الحساب.</p>
        </div>
      </div>

      {error && <div className="error-banner" role="alert">{error}</div>}
      {toast && <div className="save-toast"><CheckCircle2 size={16} /> {toast}</div>}

      <div className="admin-tabs">
        {tabs.map(([value, label]) => (
          <button key={value} className={tab === value ? 'active' : ''} onClick={() => setTab(value)}>
            {label}{value === 'pending' && pendingCount ? <b>{pendingCount}</b> : null}
          </button>
        ))}
      </div>

      <section className="panel admin-table-panel">
        {loading ? (
          <div className="empty-state">جارٍ تحميل الطلبات…</div>
        ) : requests.length ? (
          <div className="admin-request-list">
            {requests.map((request) => (
              <article key={request.id} className={`admin-request-card ${request.status}`}>
                <div className={`admin-request-icon ${request.status}`}>
                  {request.status === 'pending' ? <Clock3 size={19} /> : request.status === 'resolved' ? <CheckCircle2 size={19} /> : <XCircle size={19} />}
                </div>
                <div className="admin-request-main">
                  <div className="admin-request-top">
                    <div>
                      <strong>{request.account?.name || request.email}</strong>
                      <span><Mail size={13} /> {request.email}</span>
                    </div>
                    <span className={`status-badge ${request.status}`}>
                      {request.status === 'pending' ? 'معلّق' : request.status === 'resolved' ? 'تمت المعالجة' : 'مرفوض'}
                    </span>
                  </div>
                  {request.note && <p className="admin-request-note">“{request.note}”</p>}
                  <div className="admin-request-meta">
                    <span>وصل: {request.createdAt ? new Date(request.createdAt).toLocaleString('ar', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</span>
                    {request.resolvedAt && <span>أُغلق: {new Date(request.resolvedAt).toLocaleString('ar', { dateStyle: 'medium', timeStyle: 'short' })}</span>}
                    {!request.account && <span className="warn">لا يوجد حساب بهذا البريد</span>}
                  </div>
                </div>
                {request.status === 'pending' && (
                  <div className="admin-request-actions">
                    <button className="primary-button" onClick={() => openResolve(request)} disabled={!request.account}>
                      <KeyRound size={16} /> تعيين كلمة مرور
                    </button>
                    <button className="secondary-button" onClick={() => dismiss(request)}>رفض</button>
                  </div>
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className="admin-empty-good">
            <ShieldCheck size={24} />
            <div>
              <strong>لا توجد طلبات في هذا القسم</strong>
              <span>{tab === 'pending' ? 'كل طلبات استعادة كلمة المرور تمت معالجتها.' : 'لم تُسجّل طلبات بهذه الحالة بعد.'}</span>
            </div>
          </div>
        )}
      </section>

      {modal && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <form className="admin-modal" onSubmit={submitResolve}>
            <div className="admin-modal-head">
              <div><h3>تعيين كلمة مرور مؤقتة</h3><p>{modal.account?.name || modal.email} — {modal.email}</p></div>
              <button type="button" className="icon-action" onClick={() => setModal(null)} aria-label="إغلاق"><X size={17} /></button>
            </div>
            <label className="admin-field"><span>كلمة المرور الجديدة</span><input type="text" value={password} onChange={(e) => setPassword(e.target.value)} minLength="6" required placeholder="6 أحرف على الأقل" autoFocus /></label>
            <label className="admin-checkbox">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              <span><UserCheck size={15} /> تفعيل الحساب بعد التعيين</span>
            </label>
            <div className="admin-modal-actions">
              <button type="submit" className="primary-button" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ وإغلاق الطلب'}</button>
              <button type="button" className="secondary-button" onClick={() => setModal(null)}>إلغاء</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
