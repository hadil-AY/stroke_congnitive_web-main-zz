import { useEffect, useMemo, useState } from 'react';
import { BarChart3, CheckCircle2, ClipboardCheck, Clock3, Filter, Search, UserRound, X } from 'lucide-react';
import { approvePatientPlan, createAssessment, getAssessments, getPatients } from '../../services/dashboardApi';

const labels = { memory: 'الذاكرة', attention: 'الانتباه', reaction_speed: 'سرعة الاستجابة', problem_solving: 'حل المشكلات', visual_perception: 'الإدراك البصري' };
const levelCodes = { 'مبتدئ': '1', 'متوسط': '2', 'متقدم': '3' };
const domains = Object.keys(labels);
const statusLabel = (value) => value === 'pending_review' || value === 'بانتظار المراجعة' ? 'بانتظار المراجعة' : value === 'مجدول' ? 'مجدول' : value;

export default function Assessments() {
  const [items, setItems] = useState([]), [patients, setPatients] = useState([]), [query, setQuery] = useState(''), [filter, setFilter] = useState('الكل'), [adding, setAdding] = useState(false), [error, setError] = useState(''), [loading, setLoading] = useState(true), [review, setReview] = useState(null), [level, setLevel] = useState('1'), [selectedDomains, setSelectedDomains] = useState([]), [planNote, setPlanNote] = useState(''), [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true); setError('');
    try { const r = await getAssessments(); setItems(r.items); }
    catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); getPatients().then(r => setPatients(r.items)).catch(e => setError(e.message)); }, []);
  const filtered = useMemo(() => items.filter(a => (filter === 'الكل' || statusLabel(a.status) === filter) && `${a.patient} ${a.type} ${(a.domains || []).map(d => labels[d] || d).join(' ')}`.includes(query.trim())), [items, filter, query]);

  async function submit(e) {
    e.preventDefault(); const d = new FormData(e.currentTarget);
    try { await createAssessment({ patientId: Number(d.get('patientId')), type: d.get('type'), domains, assessedAt: new Date(d.get('assessedAt')).toISOString(), durationMinutes: Number(d.get('durationMinutes')), status: 'مجدول' }); setAdding(false); await load(); }
    catch (err) { setError(err.message); }
  }
  function openReview(a) {
    const patient = patients.find(p => p.id === a.patientId);
    const initial = Object.keys(a.domainScores || {});
    setReview({ ...a, patientId: a.patientId, patientCode: patient?.patientCode });
    setSelectedDomains(initial.length ? initial : domains.filter(d => (patient?.assignedDomains || []).includes(d)));
    setLevel(levelCodes[patient?.level] || '1'); setPlanNote(patient?.clinicianPlanNote || '');
  }
  async function saveApproval() {
    if (!review?.patientId || !selectedDomains.length) return;
    setSaving(true); setError('');
    try {
      await approvePatientPlan(review.patientId, { level: Number(level), domains: selectedDomains, planNote });
      setReview(null); await load();
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  }

  const pending = items.filter(a => statusLabel(a.status) === 'بانتظار المراجعة');
  const complete = items.filter(a => a.status === 'مكتمل');
  const avg = complete.length ? Math.round(complete.reduce((s, a) => s + (a.score || 0), 0) / complete.length) : 0;
  return <div className="assessments-page">
    <div className="page-intro assessments-intro"><div><div className="breadcrumb">التقييمات</div><h1>التقييمات</h1><p>راجع تقييم المريض الأولي، ثم اعتمد مستوى التدريب والمجالات التي ستدخل في خطته.</p></div><button className="primary-button" onClick={() => setAdding(x => !x)}><ClipboardCheck size={16}/> جدولة تقييم</button></div>
    {error && <div className="error-banner">{error}</div>}
    <div className="assessment-stats"><div className="assessment-stat"><span>بانتظار المراجعة</span><strong>{pending.length}</strong><small>تقييمات أرسلها المرضى</small><Clock3 size={21}/></div><div className="assessment-stat"><span>التقييمات المكتملة</span><strong>{complete.length}</strong><small>بعد مراجعة المعالج</small><CheckCircle2 size={21}/></div><div className="assessment-stat"><span>متوسط النتيجة</span><strong>{complete.length ? `${avg}%` : '—'}</strong><small>للتقييمات المكتملة</small><BarChart3 size={21}/></div><div className="assessment-stat"><span>المجالات الأساسية</span><strong>5</strong><small>المعتمدة للنسخة الأولى</small><ClipboardCheck size={21}/></div></div>
    {adding && <form className="panel assessment-create-form" onSubmit={submit}><h3>جدولة تقييم</h3><label>المريض<select name="patientId" required>{patients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>نوع التقييم<input name="type" defaultValue="التقييم المعرفي" required/></label><label>الموعد<input name="assessedAt" type="datetime-local" required/></label><label>المدة بالدقائق<input name="durationMinutes" type="number" min="1" defaultValue="25"/></label><button className="primary-button">حفظ</button><button type="button" className="secondary-button" onClick={() => setAdding(false)}>إلغاء</button></form>}
    <section className="panel assessments-management"><div className="assessment-toolbar"><div className="search-box assessment-search"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="ابحث باسم المريض أو نوع التقييم…"/></div><div className="session-filters">{['الكل', 'بانتظار المراجعة', 'مجدول', 'مكتمل'].map(f => <button key={f} onClick={() => setFilter(f)} className={filter === f ? 'active' : ''}><Filter size={13}/>{f}</button>)}</div></div>
      <div className="assessments-table-wrap"><table className="assessments-table"><thead><tr><th>المريض</th><th>نوع التقييم</th><th>المجالات</th><th>التاريخ</th><th>المدة</th><th>النتيجة</th><th>الحالة والإجراء</th></tr></thead><tbody>{filtered.map(a => <tr key={a.id}><td><div className="assessment-patient"><span className="assessment-avatar"><UserRound size={15}/></span><b>{a.patient}</b></div></td><td>{a.type}</td><td><div className="domain-tags">{(a.domains || []).map(d => <span key={d}>{labels[d] || d}</span>)}</div></td><td>{new Date(a.assessedAt).toLocaleDateString('ar')}</td><td>{a.durationMinutes} دقيقة</td><td>{a.score == null ? '—' : `${Math.round(a.score)}%`}</td><td>{statusLabel(a.status) === 'بانتظار المراجعة' ? <button className="primary-button" onClick={() => openReview(a)}>مراجعة واعتماد الخطة</button> : <span className={`assessment-status ${a.status === 'مكتمل' ? 'done' : 'scheduled'}`}>{statusLabel(a.status)}</span>}</td></tr>)}</tbody></table>{loading && <div className="empty-state">جارٍ التحميل…</div>}{!loading && !filtered.length && <div className="empty-state">لا توجد تقييمات.</div>}</div><div className="table-footer"><span>عرض {filtered.length} تقييم</span><button className="text-button" onClick={load}>تحديث</button></div></section>
    {review && <div className="modal-backdrop" role="presentation" onClick={() => !saving && setReview(null)}><section className="panel assessment-review-modal" role="dialog" aria-modal="true" aria-labelledby="assessment-review-title" onClick={e => e.stopPropagation()}><div className="section-heading"><div><h2 id="assessment-review-title">مراجعة التقييم الأولي</h2><p>{review.patient} · {review.patientCode || ''}</p></div><button className="icon-button" onClick={() => setReview(null)} aria-label="إغلاق"><X size={18}/></button></div><h3>درجات المجالات</h3><div className="review-score-grid">{Object.entries(review.domainScores || {}).map(([d, score]) => <div key={d}><span>{labels[d] || d}</span><strong>{Math.round(score)}%</strong></div>)}</div><label className="review-label">المستوى التدريبي<select value={level} onChange={e => setLevel(e.target.value)}><option value="1">مبتدئ</option><option value="2">متوسط</option><option value="3">متقدم</option></select></label><h3>مجالات الخطة</h3><div className="review-domain-list">{domains.map(d => <label key={d}><input type="checkbox" checked={selectedDomains.includes(d)} onChange={e => setSelectedDomains(v => e.target.checked ? [...v, d] : v.filter(x => x !== d))}/>{labels[d]}</label>)}</div><label className="review-label">ملاحظة الخطة<textarea value={planNote} onChange={e => setPlanNote(e.target.value)} rows="3" placeholder="ملاحظة للمريض أو توجيه للفريق"/></label><div className="review-actions"><button className="secondary-button" onClick={() => setReview(null)} disabled={saving}>إلغاء</button><button className="primary-button" onClick={saveApproval} disabled={saving || !selectedDomains.length}>{saving ? 'جارٍ الحفظ…' : 'اعتماد وإرسال الخطة'}</button></div></section></div>}
  </div>;
}
