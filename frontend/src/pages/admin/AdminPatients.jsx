import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, KeyRound, Mail, Search, UserRound, Users } from 'lucide-react';
import { getAdminPatients } from '../../services/dashboardApi';

export default function AdminPatients() {
  const [patients, setPatients] = useState([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getAdminPatients()
      .then((data) => setPatients(data.items))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(
    () => patients.filter((p) => `${p.name} ${p.patientCode} ${p.condition} ${p.account?.email || ''}`.includes(query.trim())),
    [patients, query],
  );

  const withAccount = patients.filter((p) => p.account).length;

  return (
    <div className="admin-page">
      <div className="page-intro">
        <div>
          <div className="breadcrumb">لوحة الإدارة <ArrowLeft size={13} /> المرضى</div>
          <h1>حسابات المرضى</h1>
          <p>عرض المرضى المسجلين ومعرفة من يملك حساب دخول على المنصة.</p>
        </div>
      </div>

      {error && <div className="error-banner" role="alert">{error}</div>}

      <div className="admin-stats admin-stats-three">
        <div className="admin-stat">
          <div className="stat-icon blue"><Users size={21} /></div>
          <div><span>إجمالي المرضى</span><strong>{patients.length}</strong><small>حالة مسجلة في المنصة</small></div>
        </div>
        <div className="admin-stat">
          <div className="stat-icon teal"><KeyRound size={21} /></div>
          <div><span>لديهم حساب دخول</span><strong>{withAccount}</strong><small>يمكنهم الدخول إلى تطبيق المريض</small></div>
        </div>
        <div className="admin-stat">
          <div className="stat-icon green"><UserRound size={21} /></div>
          <div><span>بدون حساب</span><strong>{patients.length - withAccount}</strong><small>يمكن للطبيب إنشاء حساب لهم</small></div>
        </div>
      </div>

      <div className="admin-toolbar">
        <div className="search-box">
          <Search size={18} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث بالاسم أو رمز المريض أو البريد…" />
        </div>
        <span className="admin-count">{filtered.length} من {patients.length} مريض</span>
      </div>

      <section className="panel admin-table-panel">
        {loading ? (
          <div className="empty-state">جارٍ تحميل المرضى…</div>
        ) : filtered.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>المريض</th><th>رمز المريض</th><th>الحالة</th><th>المستوى</th><th>حساب الدخول</th></tr></thead>
              <tbody>
                {filtered.map((patient) => (
                  <tr key={patient.id}>
                    <td>
                      <div className="admin-doctor-cell">
                        <div className="admin-avatar patient">{(patient.name || 'م').trim().charAt(0)}</div>
                        <div><strong>{patient.name}</strong><small>{patient.condition} · {patient.age ? `${patient.age} سنة` : 'العمر غير مسجل'}</small></div>
                      </div>
                    </td>
                    <td><code className="admin-code">{patient.patientCode}</code></td>
                    <td><span className={`patient-status ${patient.status === 'مستقر' ? 'stable' : patient.status === 'يحتاج متابعة' ? 'follow' : 'review'}`}>{patient.status}</span></td>
                    <td><span className="level-pill">{patient.level}</span></td>
                    <td>
                      {patient.account ? (
                        <div className="admin-account-cell">
                          <span className={`status-badge ${patient.account.isActive ? 'active' : 'inactive'}`}>{patient.account.isActive ? 'نشط' : 'موقوف'}</span>
                          <span><Mail size={13} /> {patient.account.email}</span>
                        </div>
                      ) : (
                        <span className="admin-no-account">لا يوجد حساب</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">{query ? 'لا توجد نتائج مطابقة.' : 'لا يوجد مرضى بعد.'}</div>
        )}
      </section>
    </div>
  );
}
