import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Filter,
  Search,
  ShieldCheck,
  ScrollText,
  UserRound,
} from 'lucide-react';
import { getAuditLogs } from '../../services/dashboardApi';

const ROLE_LABELS = {
  admin: 'مدير المنصة',
  doctor: 'طبيب',
  patient: 'مريض',
  guest: 'زائر',
  system: 'النظام',
};

const METHOD_OPTIONS = ['POST', 'PUT', 'PATCH', 'DELETE'];

export default function AdminAudit() {
  const [items, setItems] = useState([]);
  const [stats, setStats] = useState({ total: 0, today: 0, failed: 0, uniqueAccounts: 0, byRole: {} });
  const [filters, setFilters] = useState({ q: '', role: '', method: '' });
  const [draftQuery, setDraftQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  function load(overrides = filters) {
    setLoading(true);
    setError('');
    getAuditLogs({ ...overrides, limit: 300 })
      .then((data) => {
        setItems(data.items || []);
        setStats(data.stats || { total: 0, today: 0, failed: 0, uniqueAccounts: 0, byRole: {} });
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(filters); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function submitSearch(event) {
    event.preventDefault();
    const next = { ...filters, q: draftQuery.trim() };
    setFilters(next);
    load(next);
  }

  function changeFilter(key, value) {
    const next = { ...filters, [key]: value };
    setFilters(next);
    load(next);
  }

  function clearFilters() {
    const next = { q: '', role: '', method: '' };
    setFilters(next);
    setDraftQuery('');
    load(next);
  }

  return (
    <div className="admin-page audit-page">
      <div className="page-intro">
        <div>
          <div className="breadcrumb">لوحة الإدارة <ArrowLeft size={13} /> سجل التدقيق</div>
          <h1>سجل التدقيق</h1>
          <p>تتبّع العمليات الحساسة التي نُفِّذت على المنصة: من أنشأ الحسابات، وعدّل الخطط، وأدار الجلسات.</p>
        </div>
        <span className="audit-live-badge"><ShieldCheck size={15} /> تسجيل تلقائي</span>
      </div>

      {error && <div className="error-banner" role="alert">{error}</div>}

      <div className="patient-stats audit-stats">
        <div><span>إجمالي السجلات</span><strong>{stats.total}</strong><small>كل العمليات المسجلة</small></div>
        <div><span>عمليات اليوم</span><strong>{stats.today}</strong><small>منذ بداية اليوم</small></div>
        <div><span>حسابات نشطة</span><strong>{stats.uniqueAccounts}</strong><small>ظهرت في السجل</small></div>
        <div><span>محاولات فاشلة</span><strong className={stats.failed ? 'danger-text' : ''}>{stats.failed}</strong><small>استجابات 4xx و5xx</small></div>
      </div>

      <form className="audit-toolbar" onSubmit={submitSearch}>
        <div className="search-box">
          <Search size={18} />
          <input value={draftQuery} onChange={(e) => setDraftQuery(e.target.value)} placeholder="ابحث في الإجراء أو الحساب أو المسار…" />
        </div>
        <div className="audit-filters">
          <Filter size={15} />
          <select value={filters.role} onChange={(e) => changeFilter('role', e.target.value)} aria-label="تصفية حسب الدور">
            <option value="">كل الأدوار</option>
            {Object.entries(ROLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select value={filters.method} onChange={(e) => changeFilter('method', e.target.value)} aria-label="تصفية حسب نوع الطلب">
            <option value="">كل الطلبات</option>
            {METHOD_OPTIONS.map((method) => <option key={method} value={method}>{method}</option>)}
          </select>
          {(filters.q || filters.role || filters.method) && <button type="button" className="secondary-button small" onClick={clearFilters}>مسح الفلاتر</button>}
        </div>
        <button type="submit" className="primary-button small">بحث</button>
      </form>

      <section className="panel admin-table-panel audit-table-panel">
        {loading ? (
          <div className="empty-state">جارٍ تحميل سجل التدقيق…</div>
        ) : items.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table audit-table">
              <thead>
                <tr><th>الوقت</th><th>الحساب</th><th>الإجراء</th><th>الطلب</th><th>الحالة</th></tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="audit-time">
                        <strong>{item.createdAt ? new Date(item.createdAt).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' }) : '—'}</strong>
                        <small>{item.createdAt ? new Date(item.createdAt).toLocaleDateString('ar', { dateStyle: 'medium' }) : ''}</small>
                      </div>
                    </td>
                    <td>
                      <div className="audit-account">
                        <div className={`admin-avatar ${item.accountRole === 'admin' ? '' : item.accountRole === 'doctor' ? 'patient' : 'muted'}`}>
                          {(item.accountName || ROLE_LABELS[item.accountRole] || '?').trim().charAt(0)}
                        </div>
                        <div>
                          <strong>{item.accountName || ROLE_LABELS[item.accountRole] || 'غير معروف'}</strong>
                          <small>{ROLE_LABELS[item.accountRole] || item.accountRole || 'زائر'}{item.ip ? ` · ${item.ip}` : ''}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="audit-action">
                        <strong>{item.action}</strong>
                        {item.detail && <small>{item.detail}</small>}
                      </div>
                    </td>
                    <td>
                      <div className="audit-path">
                        <span className={`method-badge method-${(item.method || '').toLowerCase()}`}>{item.method}</span>
                        <code>{item.path}</code>
                      </div>
                    </td>
                    <td>
                      <span className={`status-badge ${item.statusCode < 400 ? 'active' : 'inactive'}`}>
                        {item.statusCode < 400 ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                        {item.statusCode}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">{filters.q || filters.role || filters.method ? 'لا توجد سجلات مطابقة للفلاتر.' : 'لا توجد عمليات مسجلة بعد.'}</div>
        )}
      </section>

      <div className="audit-footer-note">
        <ScrollText size={15} /> يُسجَّل تلقائيًا كل طلب POST أو PUT أو PATCH أو DELETE على واجهات API، مع اسم الحساب ودوره والمسار ورمز الاستجابة.
        <UserRound size={15} /> تُحفظ السجلات بقاعدة البيانات نفسها.
      </div>
    </div>
  );
}
