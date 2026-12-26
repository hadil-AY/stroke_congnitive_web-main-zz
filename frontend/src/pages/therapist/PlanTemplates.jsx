import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Clock3,
  Gauge,
  Layers,
  ListChecks,
  Pencil,
  Plus,
  Power,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  applyPlanTemplate,
  createPlanTemplate,
  deletePlanTemplate,
  getExercises,
  getPatients,
  getPlanTemplates,
  updatePlanTemplate,
} from '../../services/dashboardApi';

const DOMAIN_OPTIONS = [
  { id: 'memory', label: 'الذاكرة' },
  { id: 'attention', label: 'الانتباه' },
  { id: 'reaction_speed', label: 'سرعة الاستجابة' },
  { id: 'problem_solving', label: 'حل المشكلات' },
  { id: 'visual_perception', label: 'الإدراك البصري' },
];
const DOMAIN_LABELS = Object.fromEntries(DOMAIN_OPTIONS.map((item) => [item.id, item.label]));
const LEVELS = { 1: 'مبتدئ', 2: 'متوسط', 3: 'متقدم' };

const EMPTY_FORM = {
  name: '',
  description: '',
  targetLevel: 'متوسط',
  difficultyLevel: 2,
  durationWeeks: 8,
  sessionsPerWeek: 3,
  domains: [],
  exercises: [],
  isActive: true,
};

export default function PlanTemplates() {
  const [templates, setTemplates] = useState([]);
  const [library, setLibrary] = useState([]);
  const [patients, setPatients] = useState([]);
  const [stats, setStats] = useState({ active: 0, domains: 0, averageWeeks: 0 });
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [applyModal, setApplyModal] = useState(null);
  const [applyPatientId, setApplyPatientId] = useState('');
  const [applying, setApplying] = useState(false);

  function notify(message) {
    setToast(message);
    window.setTimeout(() => setToast(''), 3000);
  }

  function load() {
    setLoading(true);
    setError('');
    Promise.all([
      getPlanTemplates('', true),
      getExercises(),
      getPatients(),
    ])
      .then(([templateData, exerciseData, patientData]) => {
        setTemplates(templateData.items || []);
        setStats(templateData.stats || { active: 0, domains: 0, averageWeeks: 0 });
        setLibrary(exerciseData.items || []);
        setPatients(patientData.items || []);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(load, []);

  const filtered = useMemo(
    () => templates.filter((template) =>
      `${template.name} ${template.description} ${(template.domains || []).map((d) => DOMAIN_LABELS[d] || d).join(' ')}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    ),
    [templates, query],
  );

  const groupedLibrary = useMemo(() => {
    const groups = {};
    library.forEach((exercise) => {
      if (!groups[exercise.domain]) groups[exercise.domain] = [];
      groups[exercise.domain].push(exercise);
    });
    return groups;
  }, [library]);

  function openCreate() {
    setEditing(null);
    setForm({ ...EMPTY_FORM, domains: [], exercises: [] });
    setFormOpen(true);
    setError('');
  }

  function openEdit(template) {
    setEditing(template);
    setForm({
      name: template.name,
      description: template.description || '',
      targetLevel: template.targetLevel || 'متوسط',
      difficultyLevel: template.difficultyLevel || 2,
      durationWeeks: template.durationWeeks || 8,
      sessionsPerWeek: template.sessionsPerWeek || 3,
      domains: template.domains || [],
      exercises: (template.exercises || []).map((item) => ({ slug: item.slug, level: item.level || 2 })),
      isActive: template.isActive,
    });
    setFormOpen(true);
    setError('');
  }

  function updateField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function toggleDomain(domain) {
    setForm((prev) => ({
      ...prev,
      domains: prev.domains.includes(domain)
        ? prev.domains.filter((item) => item !== domain)
        : [...prev.domains, domain],
    }));
  }

  function toggleExercise(exercise) {
    setForm((prev) => {
      const exists = prev.exercises.some((item) => item.slug === exercise.slug);
      return {
        ...prev,
        exercises: exists
          ? prev.exercises.filter((item) => item.slug !== exercise.slug)
          : [...prev.exercises, { slug: exercise.slug, level: prev.difficultyLevel }],
        domains: prev.domains.includes(exercise.domain)
          ? prev.domains
          : [...prev.domains, exercise.domain],
      };
    });
  }

  function setExerciseLevel(slug, level) {
    setForm((prev) => ({
      ...prev,
      exercises: prev.exercises.map((item) => (item.slug === slug ? { ...item, level: Number(level) } : item)),
    }));
  }

  async function submitForm(event) {
    event.preventDefault();
    setError('');
    if (!form.name.trim()) {
      setError('اكتب اسم القالب');
      return;
    }
    if (!form.domains.length) {
      setError('اختر مجالًا معرفيًا واحدًا على الأقل');
      return;
    }
    if (!form.exercises.length) {
      setError('اختر تمرينًا واحدًا على الأقل');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        name: form.name.trim(),
        description: form.description.trim(),
        difficultyLevel: Number(form.difficultyLevel),
        durationWeeks: Number(form.durationWeeks),
        sessionsPerWeek: Number(form.sessionsPerWeek),
      };
      if (editing) {
        await updatePlanTemplate(editing.id, payload);
        notify('تم تحديث قالب الخطة');
      } else {
        await createPlanTemplate(payload);
        notify('تم إنشاء قالب الخطة');
      }
      setFormOpen(false);
      setEditing(null);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function deactivate(template) {
    if (!window.confirm(`تعطيل قالب «${template.name}»؟ لن يظهر في قائمة التطبيق على المرضى.`)) return;
    try {
      await deletePlanTemplate(template.id);
      notify('تم تعطيل القالب');
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  function openApply(template) {
    setApplyModal(template);
    setApplyPatientId('');
    setError('');
  }

  async function submitApply(event) {
    event.preventDefault();
    if (!applyPatientId) {
      setError('اختر المريض أولًا');
      return;
    }
    setApplying(true);
    try {
      const result = await applyPlanTemplate(Number(applyPatientId), applyModal.id);
      notify(`تم تطبيق القالب على ${patients.find((p) => String(p.id) === String(applyPatientId))?.name || 'المريض'}`);
      setApplyModal(null);
      setApplyPatientId('');
      if (result.plan) setStats((prev) => ({ ...prev }));
    } catch (err) {
      setError(err.message);
    } finally {
      setApplying(false);
    }
  }

  return (
    <div className="plan-templates-page">
      <div className="page-intro">
        <div>
          <div className="breadcrumb">بوابة المعالج <Layers size={13} /> قوالب الخطط</div>
          <h1>قوالب الخطط العلاجية</h1>
          <p>أنشئ قوالب جاهزة لمجالات ومستويات مختلفة، ثم طبّقها على أي مريض بضغطة واحدة.</p>
        </div>
        <button className="primary-button" onClick={formOpen ? () => setFormOpen(false) : openCreate}>
          {formOpen ? <X size={17} /> : <Plus size={17} />}
          {formOpen ? 'إغلاق النموذج' : 'إنشاء قالب جديد'}
        </button>
      </div>

      {error && <div className="error-banner" role="alert">{error}</div>}
      {toast && <div className="save-toast"><CheckCircle2 size={16} /> {toast}</div>}

      <div className="patient-stats template-stats">
        <div><span>قوالب نشطة</span><strong>{stats.active}</strong><small>جاهزة للتطبيق</small></div>
        <div><span>إجمالي القوالب</span><strong>{templates.length}</strong><small>نشطة ومعطلة</small></div>
        <div><span>مجالات مغطاة</span><strong>{stats.domains}</strong><small>مجالات معرفية</small></div>
        <div><span>متوسط المدة</span><strong>{stats.averageWeeks}</strong><small>أسبوعًا للقالب</small></div>
      </div>

      {formOpen && (
        <form className="panel template-form-panel" onSubmit={submitForm}>
          <div className="panel-heading">
            <div><h2>{editing ? 'تعديل قالب الخطة' : 'قالب خطة جديد'}</h2><p>حدد المستوى والمدة والمجالات والتمارين التي سيطبّقها القالب.</p></div>
            <Sparkles size={20} />
          </div>
          <div className="template-form-grid">
            <label><span>اسم القالب</span><input value={form.name} onChange={(e) => updateField('name', e.target.value)} required placeholder="مثال: خطة تأهيل الذاكرة الأساسية" /></label>
            <label><span>المستوى المستهدف</span>
              <select value={form.targetLevel} onChange={(e) => updateField('targetLevel', e.target.value)}>
                {Object.entries(LEVELS).map(([code, label]) => <option key={code} value={label}>{label}</option>)}
              </select>
            </label>
            <label><span>درجة الصعوبة</span>
              <select value={form.difficultyLevel} onChange={(e) => updateField('difficultyLevel', Number(e.target.value))}>
                {Object.entries(LEVELS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </label>
            <label><span>مدة الخطة (أسابيع)</span><input type="number" min="1" max="52" value={form.durationWeeks} onChange={(e) => updateField('durationWeeks', e.target.value)} /></label>
            <label><span>جلسات أسبوعيًا</span><input type="number" min="1" max="14" value={form.sessionsPerWeek} onChange={(e) => updateField('sessionsPerWeek', e.target.value)} /></label>
            <label className="template-active-field">
              <input type="checkbox" checked={form.isActive} onChange={(e) => updateField('isActive', e.target.checked)} />
              <span>قالب نشط ومتاح للتطبيق</span>
            </label>
            <label className="template-description-field"><span>وصف القالب</span><textarea rows="3" value={form.description} onChange={(e) => updateField('description', e.target.value)} placeholder="اشرح لمن يصلح هذا القالب وما هدفه." /></label>
          </div>

          <div className="template-section">
            <div className="template-section-head"><strong>المجالات المعرفية</strong><small>اختر مجالًا واحدًا على الأقل</small></div>
            <div className="template-chip-grid">
              {DOMAIN_OPTIONS.map((domain) => (
                <button
                  key={domain.id}
                  type="button"
                  className={`template-chip ${form.domains.includes(domain.id) ? 'selected' : ''}`}
                  onClick={() => toggleDomain(domain.id)}
                >
                  {form.domains.includes(domain.id) ? <CheckCircle2 size={14} /> : <Plus size={14} />}
                  {domain.label}
                </button>
              ))}
            </div>
          </div>

          <div className="template-section">
            <div className="template-section-head"><strong>تمارين القالب</strong><small>{form.exercises.length} تمرين مختار</small></div>
            <div className="template-exercise-library">
              {Object.entries(groupedLibrary).map(([domain, exercises]) => (
                <div className="template-exercise-group" key={domain}>
                  <div className="template-exercise-group-head"><span>{DOMAIN_LABELS[domain] || domain}</span><small>{exercises.length} تمارين</small></div>
                  {exercises.map((exercise) => {
                    const selected = form.exercises.find((item) => item.slug === exercise.slug);
                    return (
                      <div className={`template-exercise-row ${selected ? 'selected' : ''}`} key={exercise.slug}>
                        <label>
                          <input type="checkbox" checked={Boolean(selected)} onChange={() => toggleExercise(exercise)} />
                          <span><strong>{exercise.title}</strong><small>{exercise.durationMinutes} دقائق</small></span>
                        </label>
                        {selected && (
                          <select value={selected.level} onChange={(e) => setExerciseLevel(exercise.slug, e.target.value)} aria-label={`مستوى ${exercise.title}`}>
                            {Object.entries(LEVELS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                          </select>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className="admin-form-actions">
            <button type="submit" className="primary-button" disabled={saving}>{saving ? 'جارٍ الحفظ…' : editing ? 'حفظ التعديلات' : 'إنشاء القالب'}</button>
            <button type="button" className="secondary-button" onClick={() => { setFormOpen(false); setEditing(null); }}>إلغاء</button>
          </div>
        </form>
      )}

      <div className="admin-toolbar">
        <div className="search-box">
          <Search size={18} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث باسم القالب أو المجال…" />
        </div>
        <span className="admin-count">{filtered.length} من {templates.length} قالب</span>
      </div>

      {loading ? (
        <div className="empty-state">جارٍ تحميل قوالب الخطط…</div>
      ) : filtered.length ? (
        <div className="template-card-grid">
          {filtered.map((template) => (
            <article className={`panel template-card ${template.isActive ? '' : 'inactive'}`} key={template.id}>
              <div className="template-card-head">
                <div className="template-card-icon"><Layers size={20} /></div>
                <div>
                  <div className="template-title-row">
                    <h3>{template.name}</h3>
                    <span className={`status-badge ${template.isActive ? 'active' : 'inactive'}`}>{template.isActive ? 'نشط' : 'معطل'}</span>
                  </div>
                  <p>{template.description || 'لا يوجد وصف لهذا القالب.'}</p>
                </div>
              </div>
              <div className="template-badges">
                <span><Gauge size={13} /> {template.difficultyLabel}</span>
                <span><CalendarDays size={13} /> {template.durationWeeks} أسابيع</span>
                <span><Clock3 size={13} /> {template.sessionsPerWeek} جلسات/أسبوع</span>
                <span><ListChecks size={13} /> {template.exerciseCount} تمارين</span>
              </div>
              <div className="template-domain-tags">
                {(template.domains || []).map((domain) => <span key={domain}>{DOMAIN_LABELS[domain] || domain}</span>)}
              </div>
              <div className="template-exercise-list">
                {(template.exercises || []).slice(0, 5).map((exercise) => (
                  <div key={exercise.slug}>
                    <span>{exercise.title}</span>
                    <small>{exercise.levelLabel}</small>
                  </div>
                ))}
                {(template.exercises || []).length > 5 && <small className="more">+ {(template.exercises || []).length - 5} تمارين أخرى</small>}
              </div>
              <div className="template-card-actions">
                <button className="primary-button small" onClick={() => openApply(template)} disabled={!template.isActive}><Send size={14} /> تطبيق على مريض</button>
                <button className="secondary-button small" onClick={() => openEdit(template)}><Pencil size={14} /> تعديل</button>
                {template.isActive && <button className="icon-action danger" onClick={() => deactivate(template)} title="تعطيل القالب" aria-label="تعطيل القالب"><Trash2 size={15} /></button>}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">{query ? 'لا توجد قوالب مطابقة للبحث.' : 'لا توجد قوالب بعد. أنشئ أول قالب خطة.'}</div>
      )}

      {applyModal && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <form className="admin-modal" onSubmit={submitApply}>
            <div className="admin-modal-head">
              <div><h3>تطبيق قالب على مريض</h3><p>{applyModal.name} — {applyModal.exerciseCount} تمارين · {applyModal.durationWeeks} أسابيع</p></div>
              <button type="button" className="icon-action" onClick={() => setApplyModal(null)} aria-label="إغلاق"><X size={17} /></button>
            </div>
            <label className="admin-field">
              <span>اختر المريض</span>
              <select value={applyPatientId} onChange={(e) => setApplyPatientId(e.target.value)} required autoFocus>
                <option value="">اختر مريضًا…</option>
                {patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.name} — {patient.patientCode}</option>)}
              </select>
            </label>
            <div className="template-apply-note">
              <Users size={15} />
              <span>سيتم استبدال تمارين الخطة النشطة للمريض بتمارين هذا القالب وتحديث مستواه المستهدف.</span>
            </div>
            <div className="admin-modal-actions">
              <button type="submit" className="primary-button" disabled={applying}>{applying ? 'جارٍ التطبيق…' : 'تطبيق القالب'}</button>
              <button type="button" className="secondary-button" onClick={() => setApplyModal(null)}>إلغاء</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
