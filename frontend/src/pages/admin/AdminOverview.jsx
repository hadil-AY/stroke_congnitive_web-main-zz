import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock3,
  KeyRound,
  ShieldAlert,
  Stethoscope,
  UserCheck,
  Users,
} from 'lucide-react';
import { getAdminOverview } from '../../services/dashboardApi';

export default function AdminOverview() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getAdminOverview()
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="admin-loading">جارٍ تحميل لوحة الإدارة…</div>;
  if (error) return <div className="error-banner" role="alert">{error}</div>;

  const stats = [
    { label: 'حسابات الأطباء', value: data?.doctors ?? 0, hint: `${data?.activeDoctors ?? 0} حساب نشط`, icon: Stethoscope, tone: 'blue' },
    { label: 'المرضى المسجلون', value: data?.patients ?? 0, hint: `${data?.patientAccounts ?? 0} لديهم حساب دخول`, icon: Users, tone: 'teal' },
    { label: 'طلبات كلمة المرور', value: data?.pendingRequests ?? 0, hint: 'بانتظار مراجعة المدير', icon: KeyRound, tone: (data?.pendingRequests ?? 0) ? 'red' : 'green' },
    { label: 'جاهزية النظام', value: 'مفعّل', hint: 'تسجيل دخول وصلاحيات', icon: ShieldAlert, tone: 'green' },
  ];

  return (
    <div className="admin-page">
      <div className="page-intro">
        <div>
          <div className="breadcrumb">لوحة الإدارة <ArrowLeft size={13} /> نظرة عامة</div>
          <h1>نظرة عامة</h1>
          <p>ملخص سريع لحسابات الأطباء والمرضى وطلبات استعادة كلمة المرور.</p>
        </div>
        <Link className="primary-button" to="/admin/doctors"><Stethoscope size={17} /> إنشاء حساب طبيب</Link>
      </div>

      <div className="admin-stats">
        {stats.map(({ label, value, hint, icon: Icon, tone }) => (
          <div className="admin-stat" key={label}>
            <div className={`stat-icon ${tone}`}><Icon size={21} /></div>
            <div>
              <span>{label}</span>
              <strong>{value}</strong>
              <small>{hint}</small>
            </div>
          </div>
        ))}
      </div>

      <div className="admin-overview-grid">
        <section className="panel">
          <div className="panel-heading">
            <div><h2>أحدث الأطباء</h2><p>آخر الحسابات التي تم إنشاؤها على المنصة.</p></div>
            <Link className="text-button" to="/admin/doctors">عرض الكل <ArrowLeft size={13} /></Link>
          </div>
          {data?.recentDoctors?.length ? (
            <div className="admin-mini-list">
              {data.recentDoctors.map((doctor) => (
                <div className="admin-mini-row" key={doctor.id}>
                  <div className="admin-avatar">{(doctor.name || 'ط').trim().charAt(0)}</div>
                  <div className="admin-mini-copy">
                    <strong>{doctor.name}</strong>
                    <span>{doctor.email}</span>
                  </div>
                  <span className={`status-badge ${doctor.isActive ? 'active' : 'inactive'}`}>
                    {doctor.isActive ? 'نشط' : 'موقوف'}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">لا يوجد أطباء بعد. ابدأ بإنشاء أول حساب طبيب.</div>
          )}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div><h2>طلبات كلمة المرور</h2><p>طلبات واردة من المستخدمين وتحتاج إجراءً.</p></div>
            <Link className="text-button" to="/admin/requests">إدارة الطلبات <ArrowLeft size={13} /></Link>
          </div>
          {data?.recentRequests?.length ? (
            <div className="admin-mini-list">
              {data.recentRequests.map((request) => (
                <div className="admin-mini-row" key={request.id}>
                  <div className="admin-request-icon"><Clock3 size={17} /></div>
                  <div className="admin-mini-copy">
                    <strong>{request.account?.name || request.email}</strong>
                    <span>{request.email}</span>
                  </div>
                  <span className="status-badge pending">معلّق</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="admin-empty-good"><CheckCircle2 size={22} /><div><strong>لا توجد طلبات معلّقة</strong><span>كل حسابات المستخدمين تعمل بشكل طبيعي.</span></div></div>
          )}
        </section>
      </div>

      <section className="panel admin-quick-panel">
        <div className="panel-heading"><div><h2>بداية سريعة</h2><p>الخطوات الأساسية لإدارة المنصة.</p></div></div>
        <div className="admin-quick-grid">
          <Link to="/admin/doctors"><UserCheck size={20} /><div><strong>إنشاء حساب طبيب</strong><span>أضف طبيبًا جديدًا وسلّمه بيانات الدخول.</span></div></Link>
          <Link to="/admin/requests"><KeyRound size={20} /><div><strong>مراجعة طلبات الاستعادة</strong><span>عيّن كلمة مرور مؤقتة للمستخدم.</span></div></Link>
          <Link to="/admin/patients"><Users size={20} /><div><strong>متابعة حسابات المرضى</strong><span>اعرف من يملك حساب دخول من المرضى.</span></div></Link>
        </div>
      </section>
    </div>
  );
}
