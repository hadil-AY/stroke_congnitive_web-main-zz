import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Filter, Play,
  Plus, Search, UserRound, UserX, Wrench, XCircle,
} from 'lucide-react';
import {
  cancelSession, completeSession, createSession, getAvailability, getPatients,
  getSessions, noShowSession, updateSession,
} from '../../services/dashboardApi';

const WEEKDAYS = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const FILTERS = ['الكل', 'مجدولة', 'مكتملة', 'لم يحضر', 'ملغاة'];

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parseDay = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const asLocalInput = (date) => `${dayKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
const formatTime = (iso) => new Date(iso).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' });
const formatDay = (key) => parseDay(key).toLocaleDateString('ar', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const statusClass = (status) => status === 'مكتملة' ? 'done' : status === 'ملغاة' ? 'cancelled' : status === 'لم يحضر' ? 'noshow' : 'scheduled';
const statusIcon = (status) => status === 'مكتملة' ? <CheckCircle2 size={13} /> : status === 'ملغاة' ? <XCircle size={13} /> : status === 'لم يحضر' ? <UserX size={13} /> : <Clock3 size={13} />;

export default function Sessions() {
  const requestedPatient = new URLSearchParams(window.location.search).get('patientId') || '';
  const [rows, setRows] = useState([]);
  const [patients, setPatients] = useState([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('الكل');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const [completing, setCompleting] = useState(null);
  const [scoreInput, setScoreInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(null);
  const [formPatient, setFormPatient] = useState(requestedPatient);
  const [apptAt, setApptAt] = useState('');
  const [availability, setAvailability] = useState([]);
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState(() => dayKey(new Date()));

  const load = () => {
    setLoading(true);
    getSessions()
      .then((r) => setRows(r.items))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    getPatients()
      .then((r) => {
        setPatients(r.items);
        if (!requestedPatient && r.items.length) setFormPatient(String(r.items[0].id));
        if (requestedPatient && r.items.some((p) => String(p.id) === requestedPatient)) setFormPatient(requestedPatient);
      })
      .catch((e) => setError(e.message));
  }, []);

  const byDay = useMemo(() => {
    const map = {};
    rows.forEach((s) => {
      const key = dayKey(new Date(s.scheduledAt));
      (map[key] = map[key] || []).push(s);
    });
    Object.values(map).forEach((list) => list.sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt)));
    return map;
  }, [rows]);

  const calendarCells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const cells = Array(first.getDay()).fill(null);
    for (let d = 1; d <= days; d += 1) cells.push(new Date(month.getFullYear(), month.getMonth(), d));
    return cells;
  }, [month]);

  const todayKey = dayKey(new Date());
  const filtered = useMemo(
    () => rows.filter((s) => (filter === 'الكل' || s.status === filter) && `${s.patient} ${s.type} ${s.patientCode}`.includes(query.trim())),
    [rows, filter, query],
  );
  const selectedSessions = byDay[selectedDay] || [];

  const stats = {
    today: rows.filter((s) => dayKey(new Date(s.scheduledAt)) === todayKey && s.status !== 'ملغاة').length,
    upcoming: rows.filter((s) => new Date(s.scheduledAt) > new Date() && s.status === 'مجدولة').length,
    completed: rows.filter((s) => s.status === 'مكتملة').length,
    noShow: rows.filter((s) => s.status === 'لم يحضر').length,
  };

  async function loadAvailability(day) {
    try {
      const data = await getAvailability(day);
      setAvailability(data.slots || []);
    } catch {
      setAvailability([]);
    }
  }

  function openAdd() {
    setEditing(null);
    setError('');
    const base = selectedDay === todayKey ? asLocalInput(new Date(Date.now() + 60 * 60 * 1000)) : `${selectedDay}T09:00`;
    setApptAt(base);
    setAdding(true);
    loadAvailability(base.slice(0, 10));
  }

  function openEdit(session) {
    setEditing(session);
    setAdding(true);
    setError('');
    setApptAt(session.scheduledAt.slice(0, 16));
    setFormPatient(String(session.patientId));
    loadAvailability(session.scheduledAt.slice(0, 10));
  }

  function closeForm() {
    setAdding(false);
    setEditing(null);
  }

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    const data = new FormData(e.currentTarget);
    const payload = {
      type: data.get('type'),
      scheduledAt: data.get('scheduledAt'),
      durationMinutes: Number(data.get('durationMinutes')),
    };
    try {
      if (editing) {
        await updateSession(editing.id, payload);
        setNotice('تم تحديث الموعد بنجاح.');
      } else {
        await createSession({ ...payload, patientId: Number(data.get('patientId')) });
        setNotice('تم حفظ الموعد وسيظهر للمريض في تطبيقه.');
      }
      closeForm();
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function act(id, action, message) {
    setBusy(id);
    setError('');
    try {
      await action();
      setNotice(message);
      load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function submitComplete(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const value = scoreInput === '' ? null : Number(scoreInput);
      await completeSession(completing.id, value);
      setCompleting(null);
      setScoreInput('');
      setNotice('تم تسجيل إتمام الجلسة وحفظ نتيجتها.');
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function sessionActions(session, compact = false) {
    if (session.status === 'ملغاة') return null;
    return <div className={`session-actions ${compact ? 'compact' : ''}`}>
      {session.status !== 'مكتملة' && <button className="action-done" disabled={busy === session.id} onClick={() => { setCompleting(session); setScoreInput(''); }}><CheckCircle2 size={13} /> إتمام</button>}
      {session.status === 'مجدولة' && <button className="action-noshow" disabled={busy === session.id} onClick={() => act(session.id, () => noShowSession(session.id), 'تم تسجيل عدم الحضور.')}><UserX size={13} /> لم يحضر</button>}
      {session.status !== 'مكتملة' && <button className="action-edit" disabled={busy === session.id} onClick={() => openEdit(session)}><Wrench size={13} /> تعديل</button>}
      {session.status !== 'مكتملة' && <button className="action-cancel" disabled={busy === session.id} onClick={() => act(session.id, () => cancelSession(session.id), 'تم إلغاء الموعد.')}><XCircle size={13} /> إلغاء</button>}
    </div>;
  }

  return <div className="sessions-page">
    <div className="page-intro sessions-intro">
      <div>
        <div className="breadcrumb">الجلسات</div>
        <h1>الجلسات والمواعيد</h1>
        <p>تقويم شهري تفاعلي، مع كشف التعارض تلقائيًا وتسجيل الحضور والغياب.</p>
      </div>
      <button className="primary-button" onClick={openAdd}><Plus size={16} /> جدولة موعد</button>
    </div>

    {error && <div className="error-banner" role="alert">{error}<button onClick={() => setError('')}>×</button></div>}
    {notice && <div className="success-banner"><CheckCircle2 size={17} />{notice}<button onClick={() => setNotice('')}>×</button></div>}

    <div className="session-stats">
      <div><span>مواعيد اليوم</span><strong>{stats.today}</strong><small>غير الملغاة</small></div>
      <div><span>قادمة</span><strong>{stats.upcoming}</strong><small>بانتظار موعدها</small></div>
      <div><span>مكتملة</span><strong>{stats.completed}</strong><small>جلسات منجزة</small></div>
      <div><span>لم يحضر</span><strong>{stats.noShow}</strong><small>حالات تغيّب</small></div>
    </div>

    {adding && <form className="panel session-create-form" onSubmit={submit}>
      <div className="form-heading">
        <div><h3>{editing ? 'تعديل الموعد' : 'إضافة موعد للمريض'}</h3><p>يتحقق النظام من تعارض المواعيد قبل الحفظ.</p></div>
        <CalendarDays size={22} />
      </div>
      <div className="session-form-grid">
        <label>المريض
          <select name="patientId" value={formPatient} onChange={(e) => setFormPatient(e.target.value)} disabled={!!editing} required>
            {patients.map((p) => <option value={p.id} key={p.id}>{p.name} · {p.patientCode}</option>)}
          </select>
        </label>
        <label>نوع الجلسة<input name="type" defaultValue={editing?.type || 'جلسة تأهيل معرفي'} required /></label>
        <label>التاريخ والوقت
          <input type="datetime-local" name="scheduledAt" value={apptAt} onChange={(e) => { setApptAt(e.target.value); if (e.target.value.length >= 10) loadAvailability(e.target.value.slice(0, 10)); }} required />
        </label>
        <label>المدة بالدقائق<input type="number" name="durationMinutes" defaultValue={editing?.durationMinutes ?? 30} min="1" max="240" /></label>
      </div>
      {availability.length > 0 && <div className="availability-strip">
        <span>أوقات اليوم:</span>
        {availability.map((slot) => <button type="button" key={slot.time} className={slot.available ? 'free' : 'busy'} disabled={!slot.available} title={slot.available ? 'متاح' : 'مشغول'} onClick={() => setApptAt(`${apptAt.slice(0, 10)}T${slot.time}`)}>{slot.time}</button>)}
      </div>}
      <div className="form-actions">
        <button className="primary-button" disabled={saving}>{saving ? 'جارٍ الحفظ…' : 'حفظ الموعد'}</button>
        <button type="button" className="secondary-button" onClick={closeForm}>إلغاء</button>
      </div>
    </form>}

    <div className="calendar-layout">
      <section className="panel calendar-panel">
        <div className="calendar-head">
          <div><h2>{MONTHS[month.getMonth()]} {month.getFullYear()}</h2><p>اضغط على أي يوم لعرض مواعيده</p></div>
          <div className="calendar-nav">
            <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="الشهر السابق"><ChevronRight size={17} /></button>
            <button onClick={() => { const now = new Date(); setMonth(new Date(now.getFullYear(), now.getMonth(), 1)); setSelectedDay(dayKey(now)); }}>اليوم</button>
            <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="الشهر التالي"><ChevronLeft size={17} /></button>
          </div>
        </div>
        <div className="calendar-weekdays">{WEEKDAYS.map((d) => <span key={d}>{d}</span>)}</div>
        <div className="calendar-grid">
          {calendarCells.map((date, i) => {
            if (!date) return <span className="calendar-empty" key={`e${i}`} />;
            const key = dayKey(date);
            const items = byDay[key] || [];
            const hasUpcoming = items.some((s) => s.status === 'مجدولة');
            const hasDone = items.some((s) => s.status === 'مكتملة');
            const hasNoShow = items.some((s) => s.status === 'لم يحضر');
            return <button type="button" key={key} className={`calendar-day ${key === selectedDay ? 'selected' : ''} ${key === todayKey ? 'today' : ''}`} onClick={() => setSelectedDay(key)}>
              <span className="day-number">{date.getDate()}</span>
              {items.length > 0 && <span className="day-count">{items.length}</span>}
              <span className="day-dots">
                {hasUpcoming && <i className="dot scheduled" />}
                {hasDone && <i className="dot done" />}
                {hasNoShow && <i className="dot noshow" />}
              </span>
            </button>;
          })}
        </div>
      </section>

      <section className="panel day-agenda">
        <div className="section-heading"><div><h3>مواعيد {formatDay(selectedDay)}</h3><p>{selectedSessions.length ? `${selectedSessions.length} موعد مسجل` : 'لا توجد مواعيد في هذا اليوم'}</p></div><CalendarDays size={19} /></div>
        <div className="agenda-list">
          {selectedSessions.map((s) => <article className="agenda-item" key={s.id}>
            <div className="agenda-time">{formatTime(s.scheduledAt)}</div>
            <div className="agenda-body">
              <strong>{s.patient}</strong>
              <span>{s.type} · {s.durationMinutes} دقيقة</span>
              <span className={`session-status ${statusClass(s.status)}`}>{statusIcon(s.status)} {s.status}</span>
              {sessionActions(s, true)}
            </div>
          </article>)}
          {!selectedSessions.length && <div className="empty-state">اختر يومًا آخر أو أضف موعدًا جديدًا.</div>}
        </div>
        <button className="text-button agenda-add" onClick={openAdd}><Plus size={14} /> إضافة موعد في هذا اليوم</button>
      </section>
    </div>

    <section className="panel sessions-management">
      <div className="session-toolbar">
        <div className="search-box"><Search size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث باسم المريض أو نوع الجلسة…" /></div>
        <div className="session-filters">{FILTERS.map((f) => <button key={f} onClick={() => setFilter(f)} className={filter === f ? 'active' : ''}><Filter size={13} />{f}</button>)}</div>
      </div>
      <div className="sessions-full-table-wrap">
        <table className="sessions-full-table">
          <thead><tr><th>المريض</th><th>نوع الجلسة</th><th>التاريخ</th><th>الوقت</th><th>المدة</th><th>النتيجة</th><th>الحالة</th><th>إجراءات</th></tr></thead>
          <tbody>{filtered.map((s) => <tr key={s.id}>
            <td><div className="session-patient"><span className="session-avatar"><UserRound size={15} /></span><b>{s.patient}</b></div></td>
            <td>{s.type}</td>
            <td><CalendarDays size={14} /> {new Date(s.scheduledAt).toLocaleDateString('ar')}</td>
            <td><Clock3 size={14} /> {formatTime(s.scheduledAt)}</td>
            <td>{s.durationMinutes} دقيقة</td>
            <td>{s.score == null ? '—' : <b className="session-score">{Math.round(s.score)}%</b>}</td>
            <td><span className={`session-status ${statusClass(s.status)}`}>{statusIcon(s.status)} {s.status}</span></td>
            <td>{sessionActions(s)}</td>
          </tr>)}</tbody>
        </table>
        {loading && <div className="empty-state">جارٍ التحميل…</div>}
        {!loading && !filtered.length && <div className="empty-state">لا توجد جلسات مطابقة.</div>}
      </div>
      <div className="table-footer"><span>عرض {filtered.length} جلسة</span><button className="text-button" onClick={load}>تحديث</button></div>
    </section>

    {completing && <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
      <form className="admin-modal" onSubmit={submitComplete}>
        <div className="admin-modal-head"><div><h3>تسجيل إتمام الجلسة</h3><p>{completing.patient} — {completing.type}</p></div><button type="button" className="icon-action" onClick={() => setCompleting(null)} aria-label="إغلاق"><XCircle size={17} /></button></div>
        <label className="admin-field"><span>نتيجة الجلسة % (اختياري)</span><input type="number" min="0" max="100" value={scoreInput} onChange={(e) => setScoreInput(e.target.value)} placeholder="مثال: 82" autoFocus /></label>
        <div className="admin-modal-actions"><button type="submit" className="primary-button" disabled={saving}>{saving ? 'جارٍ الحفظ…' : 'تأكيد الإتمام'}</button><button type="button" className="secondary-button" onClick={() => setCompleting(null)}>إلغاء</button></div>
      </form>
    </div>}
  </div>;
}
