import { ArrowLeft, Clock3 } from 'lucide-react';

function getSessionName(session) {
  if (session.patientName) return session.patientName;
  if (typeof session.patient === 'string') return session.patient;
  return session.patient?.name || session.name || 'المريض';
}

function getSessionType(session) {
  return session.sessionType || session.exerciseName || session.type || 'جلسة تأهيل';
}

function getSessionTime(session) {
  const rawTime = session.time || session.scheduledAt || session.startTime || session.dateTime;
  if (!rawTime) return 'الوقت غير محدد';
  if (typeof rawTime === 'string' && /^\d{1,2}:\d{2}/.test(rawTime)) return rawTime;

  const date = new Date(rawTime);
  if (Number.isNaN(date.getTime())) return String(rawTime);
  return new Intl.DateTimeFormat('ar', { hour: '2-digit', minute: '2-digit' }).format(date);
}

function getSessionStatus(session) {
  const status = String(session.status || '').toLowerCase();
  return ['completed', 'complete', 'done', 'مكتملة'].includes(status) ? 'مكتملة' : 'قادمة';
}

function getInitials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('') || 'م';
}

export default function TodaySessions({ sessions = [], loading = false }) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <div><h2>جلسات اليوم</h2><p>أقرب الجلسات المجدولة</p></div>
        <button className="text-button">عرض الكل <ArrowLeft size={15} /></button>
      </div>
      {loading ? (
        <div className="dashboard-empty" role="status">جاري تحميل الجلسات...</div>
      ) : sessions.length === 0 ? (
        <div className="dashboard-empty">لا توجد تفاصيل جلسات اليوم لعرضها.</div>
      ) : (
        <div className="session-list">
          {sessions.map((session, index) => {
            const name = getSessionName(session);
            const status = getSessionStatus(session);
            const key = session.id || name + '-' + getSessionTime(session) + '-' + index;
            return (
              <div className="session-row" key={key}>
                <div className="patient-mini">
                  <div className="mini-avatar">{getInitials(name)}</div>
                  <div><strong>{name}</strong><span>{getSessionType(session)}</span></div>
                </div>
                <div className="session-time"><Clock3 size={15} />{getSessionTime(session)}</div>
                <span className={'status-pill ' + (status === 'مكتملة' ? 'success' : 'info')}>{status}</span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
