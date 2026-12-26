import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, CalendarClock, CalendarDays, Flame, ShieldCheck, TrendingUp, Users } from 'lucide-react';
import StatCard from '../../components/dashboard/StatCard';
import PerformanceChart from '../../components/dashboard/PerformanceChart';
import PatientStatusChart from '../../components/dashboard/PatientStatusChart';
import TodaySessions from '../../components/dashboard/TodaySessions';
import AIRecommendations from '../../components/dashboard/AIRecommendations';
import { getTherapistDashboard } from '../../services/dashboardApi';

function formatCount(value) {
  const number = Number(value);
  return Number.isFinite(number) ? new Intl.NumberFormat('ar').format(number) : '—';
}

function formatPercentage(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return (number > 0 ? '+' : '') + formatCount(number) + '%';
}

export default function Dashboard() {
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const response = await getTherapistDashboard();
      if (!response || typeof response !== 'object') {
        throw new Error('استجابة الخادم غير صالحة');
      }
      setDashboard(response);
    } catch (requestError) {
      setError(requestError.message || 'تعذر تحميل بيانات لوحة التحكم');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const stats = dashboard?.stats || {};
  const patientStatus = dashboard?.patientStatus || {};
  const sessions = Array.isArray(dashboard?.todaySessions) ? dashboard.todaySessions : [];
  const recommendations = Array.isArray(dashboard?.aiRecommendations) ? dashboard.aiRecommendations : [];
  const performanceTrend = Array.isArray(dashboard?.performanceTrend) ? dashboard.performanceTrend : [];
  const adherence = dashboard?.adherence || {};
  const adherenceItems = Array.isArray(dashboard?.adherenceItems) ? dashboard.adherenceItems : [];
  const upcomingAppointments = Array.isArray(dashboard?.upcomingAppointments) ? dashboard.upcomingAppointments : [];

  return (
    <div className="dashboard-page">
      <div className="page-intro">
        <div>
          <h1>لوحة التحكم الرئيسية</h1>
          <p>نظرة عامة على المرضى والجلسات وأداء التأهيل.</p>
        </div>
        <div className="date-badge">
          {new Intl.DateTimeFormat('ar', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())}
        </div>
      </div>

      {loading && <div className="dashboard-feedback" role="status">جاري تحميل بيانات لوحة التحكم...</div>}
      {error && (
        <div className="dashboard-feedback error" role="alert">
          <span>{error}</span>
          <button className="dashboard-retry" onClick={loadDashboard}>إعادة المحاولة</button>
        </div>
      )}

      <div className="stats-grid">
        <StatCard icon={Users} label="إجمالي المرضى" value={loading ? '…' : formatCount(stats.totalPatients)} hint="إجمالي المرضى المسجلين" tone="blue" />
        <StatCard icon={CalendarDays} label="جلسات اليوم" value={loading ? '…' : formatCount(stats.todaySessions)} hint="إجمالي الجلسات المجدولة اليوم" tone="teal" />
        <StatCard icon={Activity} label="يحتاجون متابعة" value={loading ? '…' : formatCount(stats.needsReview)} hint="حالات تحتاج مراجعة المعالج" tone="red" />
        <StatCard icon={TrendingUp} label="متوسط التحسن" value={loading ? '…' : formatPercentage(stats.averageImprovement)} hint="متوسط التحسن المسجل" tone="green" />
      </div>

      <div className="dashboard-grid dashboard-grid-top">
        <PerformanceChart data={performanceTrend} loading={loading} />
        <PatientStatusChart patientStatus={patientStatus} totalPatients={stats.totalPatients} loading={loading} />
      </div>

      <div className="dashboard-grid dashboard-grid-insights">
        <section className="panel adherence-overview-panel">
          <div className="panel-heading"><div><h2>مؤشر الالتزام</h2><p>أقل الحالات التزامًا خلال الفترة الأخيرة</p></div><ShieldCheck size={20} /></div>
          <div className="adherence-summary">
            <div><span>متوسط الالتزام</span><strong>{loading ? '…' : `${adherence.averageAdherence ?? 0}%`}</strong></div>
            <div><span>حالات معرّضة للانقطاع</span><strong>{loading ? '…' : (adherence.atRisk ?? 0)}</strong></div>
            <div><span>مواعيد قادمة</span><strong>{loading ? '…' : (adherence.upcoming ?? 0)}</strong></div>
          </div>
          {loading ? <div className="dashboard-empty">جاري حساب المؤشرات…</div> : adherenceItems.length ? <div className="adherence-list">{adherenceItems.map((item) => <Link className="adherence-row" key={item.patientId} to={`/therapist/patients/${item.patientId}`}><div className="adherence-row-head"><strong>{item.name}</strong><span className={`risk-badge risk-${item.adherence.risk}`}>{item.adherence.riskLabel}</span></div><div className={`adherence-bar tone-${item.adherence.risk}`}><span style={{ width: `${item.adherence.compliance}%` }} /></div><small>{item.adherence.compliance}% التزام · {item.adherence.exerciseDays7} أيام تمارين هذا الأسبوع</small></Link>)}</div> : <div className="dashboard-empty">لا توجد بيانات التزام بعد.</div>}
        </section>

        <section className="panel upcoming-panel">
          <div className="panel-heading"><div><h2>المواعيد القادمة</h2><p>أقرب الجلسات المجدولة</p></div><CalendarClock size={20} /></div>
          {loading ? <div className="dashboard-empty">جاري تحميل المواعيد…</div> : upcomingAppointments.length ? <div className="upcoming-list">{upcomingAppointments.map((item) => <div className="upcoming-row" key={item.id}><div className="upcoming-date"><strong>{new Date(item.scheduledAt).toLocaleDateString('ar', { day: 'numeric' })}</strong><span>{new Date(item.scheduledAt).toLocaleDateString('ar', { month: 'short' })}</span></div><div className="upcoming-body"><strong>{item.patient}</strong><span>{item.type} · {item.time}</span></div><span className="upcoming-duration"><Flame size={13} /> {item.duration} د</span></div>)}</div> : <div className="dashboard-empty">لا توجد مواعيد قادمة مسجلة.</div>}
        </section>
      </div>

      <div className="dashboard-grid dashboard-grid-bottom">
        <TodaySessions sessions={sessions} loading={loading} />
        <AIRecommendations recommendations={recommendations} loading={loading} />
      </div>
    </div>
  );
}
