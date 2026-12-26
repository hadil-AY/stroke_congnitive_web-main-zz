import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileText,
  Gauge,
  KeyRound,
  Layers,
  MessageCircle,
  Minus,
  Play,
  RefreshCw,
  Target,
  TrendingDown,
  TrendingUp,
  UserRound,
  Wand2,
  X,
} from 'lucide-react';
import {
  applyAdaptivePlan,
  applyPlanTemplate,
  createPatientAccount,
  getAdaptivePlan,
  getPatient,
  getPlanTemplates,
} from '../../services/dashboardApi';

const labels = {
  memory: 'الذاكرة',
  attention: 'الانتباه',
  reaction_speed: 'سرعة الاستجابة',
  problem_solving: 'حل المشكلات',
  visual_perception: 'الإدراك البصري',
};

function ActionIcon({ action }) {
  if (action === 'raise') return <TrendingUp size={13} />;
  if (action === 'lower') return <TrendingDown size={13} />;
  return <Minus size={13} />;
}

export default function PatientProfile() {
  const { id } = useParams();
  const [patient, setPatient] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [adaptive, setAdaptive] = useState(null);
  const [templateId, setTemplateId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [accountModal, setAccountModal] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [applyingTemplate, setApplyingTemplate] = useState(false);
  const [applyingAdaptive, setApplyingAdaptive] = useState(false);

  function notify(message) {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3200);
  }

  function loadPatient() {
    return getPatient(id)
      .then((data) => setPatient(data))
      .catch((err) => setError(err.message));
  }

  function loadAdaptive() {
    return getAdaptivePlan(id)
      .then((data) => setAdaptive(data))
      .catch(() => setAdaptive(null));
  }

  useEffect(() => {
    let active = true;
    setError('');
    getPatient(id)
      .then((data) => { if (active) setPatient(data); })
      .catch((err) => { if (active) setError(err.message); });
    getPlanTemplates()
      .then((data) => { if (active) setTemplates(data.items || []); })
      .catch(() => { if (active) setTemplates([]); });
    getAdaptivePlan(id)
      .then((data) => { if (active) setAdaptive(data); })
      .catch(() => { if (active) setAdaptive(null); });
    return () => { active = false; };
  }, [id]);

  async function submitAccount(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await createPatientAccount(patient.id, { email: email.trim(), password });
      setPatient((prev) => ({ ...prev, account: { email: email.trim(), isActive: true } }));
      setAccountModal(false);
      setEmail('');
      setPassword('');
      notify('تم إنشاء حساب دخول للمريض بنجاح');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleApplyTemplate() {
    if (!templateId || !patient) return;
    setApplyingTemplate(true);
    setError('');
    try {
      const result = await applyPlanTemplate(patient.id, Number(templateId));
      await loadPatient();
      await loadAdaptive();
      setTemplateId('');
      notify(`تم تطبيق «${result.plan?.templateName || result.plan?.title || 'القالب'}» على خطة المريض`);
    } catch (err) {
      setError(err.message);
    } finally {
      setApplyingTemplate(false);
    }
  }

  async function handleApplyAdaptive() {
    if (!patient) return;
    setApplyingAdaptive(true);
    setError('');
    try {
      const result = await applyAdaptivePlan(patient.id);
      setAdaptive(result.adaptive);
      await loadPatient();
      notify(`تم تحديث مستوى الصعوبة إلى «${result.adaptive?.currentLevelLabel || 'المستوى المقترح'}»`);
    } catch (err) {
      setError(err.message);
    } finally {
      setApplyingAdaptive(false);
    }
  }

  if (error && !patient) {
    return (
      <div className="patient-profile-page">
        <div className="error-banner">{error}</div>
        <Link to="/therapist/patients">العودة إلى المرضى</Link>
      </div>
    );
  }
  if (!patient) return <div className="empty-state">جارٍ تحميل ملف المريض…</div>;

  const plan = patient.plan;
  const hasSuggestions = Boolean(
    adaptive && (adaptive.changed || (adaptive.domains || []).some((item) => item.action !== 'keep')),
  );
  const enoughSamples = Boolean(adaptive && adaptive.sampleSize >= adaptive.minSample);

  return (
    <div className="patient-profile-page">
      <div className="profile-topbar">
        <div>
          <div className="breadcrumb"><Link to="/therapist/patients">المرضى</Link><ArrowRight size={13} /> ملف المريض</div>
          <h1>ملف المريض</h1>
        </div>
        <div className="profile-actions">
          {patient.account ? (
            <span className="account-pill"><KeyRound size={13} /> {patient.account.email}</span>
          ) : (
            <button className="secondary-button" onClick={() => setAccountModal(true)}><KeyRound size={16} /> إنشاء حساب دخول</button>
          )}
          <Link className="secondary-button" to={`/therapist/chats?patientId=${patient.id}`}><MessageCircle size={16} /> محادثة المريض</Link>
          <button className="secondary-button" onClick={() => window.print()}><FileText size={16} /> طباعة الملف</button>
          <Link className="secondary-button" to={`/therapist/exercises?patientId=${patient.id}`}><Activity size={16} /> إدارة التمارين</Link>
          <Link className="primary-button" to={`/therapist/sessions?patientId=${patient.id}`}><Play size={16} /> جدولة موعد</Link>
        </div>
      </div>

      {error && <div className="error-banner" role="alert">{error}</div>}
      {notice && <div className="save-toast"><CheckCircle2 size={16} /> {notice}</div>}

      <section className="panel patient-hero">
        <div className="patient-identity">
          <div className="profile-avatar"><UserRound size={28} /></div>
          <div>
            <div className="identity-title"><h2>{patient.name}</h2><span className="patient-status stable">{patient.status}</span></div>
            <p>{patient.diagnosis}</p>
            <span className="patient-id">{patient.patientCode}</span>
          </div>
        </div>
        <div className="hero-progress">
          <div><span>آخر نتيجة تقييم</span><strong>{patient.progress}%</strong></div>
          <div className="large-progress"><span style={{ width: `${patient.progress}%` }} /></div>
          <small>مصدرها آخر تقييم مكتمل</small>
        </div>
      </section>

      {patient.adherence && (
        <section className={`panel adherence-panel risk-${patient.adherence.risk}`}>
          <div className="section-heading">
            <div><h3>مؤشر الالتزام</h3><p>محسوب تلقائيًا من الجلسات والتمارين المسجلة</p></div>
            <Activity size={19} />
          </div>
          <div className="adherence-grid">
            <div className="adherence-main">
              <span>الالتزام العام</span>
              <strong>{patient.adherence.compliance}%</strong>
              <small className={`risk-badge risk-${patient.adherence.risk}`}>{patient.adherence.riskLabel}</small>
              <div className="adherence-bar big"><span style={{ width: `${patient.adherence.compliance}%` }} /></div>
            </div>
            <div className="adherence-metric"><span>نسبة الحضور</span><b>{patient.adherence.attendanceRate}%</b><small>{patient.adherence.completedSessions} مكتملة · {patient.adherence.missedSessions} متغيبة</small></div>
            <div className="adherence-metric"><span>تمارين آخر 7 أيام</span><b>{patient.adherence.exerciseDays7} / 7</b><small>{patient.adherence.exerciseDays28} يومًا خلال الشهر</small></div>
            <div className="adherence-metric"><span>أسابيع متتالية</span><b>{patient.adherence.streakWeeks}</b><small>نشاط منتظم</small></div>
            <div className="adherence-metric"><span>الموعد القادم</span><b>{patient.adherence.nextAppointmentAt ? new Date(patient.adherence.nextAppointmentAt).toLocaleDateString('ar', { day: 'numeric', month: 'short' }) : '—'}</b><small>{patient.adherence.nextAppointmentAt ? new Date(patient.adherence.nextAppointmentAt).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' }) : 'لا يوجد موعد قادم'}</small></div>
          </div>
        </section>
      )}

      <div className="profile-grid">
        <section className="panel info-panel">
          <div className="section-heading">
            <div><h3>المعلومات الأساسية والطبية</h3><p>البيانات المسجلة من ملف المريض في التطبيق</p></div>
            <UserRound size={19} />
          </div>
          <div className="info-grid">
            <div><span>العمر</span><b>{patient.age ? `${patient.age} سنة` : '—'}</b></div>
            <div><span>الجنس</span><b>{patient.gender || '—'}</b></div>
            <div><span>رقم الهاتف</span><b>{patient.phone || '—'}</b></div>
            <div><span>تاريخ السكتة</span><b>{patient.strokeDate || '—'}</b></div>
            <div><span>الجانب المصاب</span><b>{patient.affectedSide || '—'}</b></div>
            <div><span>التشخيص</span><b>{patient.diagnosis || patient.condition || '—'}</b></div>
            <div><span>جهة الطوارئ</span><b>{patient.emergencyContact || '—'}</b></div>
            <div><span>العنوان</span><b>{patient.address || '—'}</b></div>
            <div><span>المستوى</span><b>{patient.level}</b></div>
            <div><span>تاريخ التسجيل</span><b>{new Date(patient.createdAt).toLocaleDateString('ar')}</b></div>
          </div>
        </section>

        <section className="panel treatment-card">
          <div className="section-heading">
            <div><h3>الخطة الحالية</h3><p>{plan?.title || 'لا توجد خطة مفعلة'}</p></div>
            <Target size={19} />
          </div>
          {plan ? (
            <>
              <div className="plan-row">
                <div><strong>{plan.exercises.length} تمارين مرتبطة</strong><span>{plan.sessionsPerWeek} جلسات أسبوعيًا</span></div>
                <b>الأسبوع {plan.currentWeek}</b>
              </div>
              <div className="plan-meta-badges">
                <span className="plan-badge"><Gauge size={12} /> {plan.difficultyLabel || patient.level}</span>
                <span className="plan-badge"><CalendarDays size={12} /> {plan.durationWeeks || 8} أسابيع</span>
                {plan.templateName && <span className="plan-badge template"><Layers size={12} /> {plan.templateName}</span>}
                <span className={`plan-badge ${plan.adaptive ? 'adaptive-on' : 'adaptive-off'}`}><Wand2 size={12} /> {plan.adaptive ? 'صعوبة تكيفية مفعّلة' : 'صعوبة يدوية'}</span>
              </div>
              {plan.exercises.map((exercise) => (
                <div className="plan-meta" key={exercise.id}>
                  <span><CheckCircle2 size={14} />{exercise.title}</span>
                  <b>{exercise.level}</b>
                </div>
              ))}
            </>
          ) : (
            <p>أضف تمرينًا من المكتبة أو طبّق قالبًا لإنشاء خطة لهذا المريض.</p>
          )}
        </section>
      </div>

      <div className="profile-grid plan-tools-grid">
        <section className="panel template-apply-panel">
          <div className="section-heading">
            <div><h3>تطبيق قالب خطة علاجية</h3><p>اختر قالبًا جاهزًا لاستبدال تمارين الخطة الحالية ومستواها.</p></div>
            <Layers size={19} />
          </div>
          {templates.length ? (
            <>
              <div className="template-select-row">
                <select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                  <option value="">اختر قالب خطة…</option>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name} — {template.difficultyLabel} · {template.durationWeeks} أسابيع
                    </option>
                  ))}
                </select>
                <button className="primary-button" onClick={handleApplyTemplate} disabled={!templateId || applyingTemplate}>
                  {applyingTemplate ? 'جارٍ التطبيق…' : 'تطبيق القالب'}
                </button>
              </div>
              <p className="template-hint">
                القالب يضبط المستوى المستهدف وعدد الجلسات الأسبوعية ومدة الخطة، ويمكن تعديل التمارين لاحقًا.
              </p>
              <Link className="inline-link" to="/therapist/plan-templates">إدارة قوالب الخطط <ArrowRight size={13} /></Link>
            </>
          ) : (
            <div className="empty-state">لا توجد قوالب مفعّلة. أنشئ أول قالب من صفحة قوالب الخطط.</div>
          )}
        </section>

        <section className={`panel adaptive-panel ${hasSuggestions ? 'has-suggestion' : ''}`}>
          <div className="section-heading">
            <div><h3>الصعوبة التكيفية</h3><p>اقتراح مستوى جديد بناءً على نتائج آخر 30 يومًا.</p></div>
            <Gauge size={19} />
          </div>
          {adaptive ? (
            <>
              <div className="adaptive-summary">
                <div><span>المستوى الحالي</span><strong>{adaptive.currentLevelLabel}</strong></div>
                <div><span>المقترح</span><strong className={adaptive.changed ? 'suggested' : ''}>{adaptive.suggestedLevelLabel}</strong></div>
                <div><span>متوسط النتائج</span><strong>{adaptive.overallAverage == null ? '—' : `${adaptive.overallAverage}%`}</strong></div>
                <div><span>حجم العينة</span><strong>{adaptive.sampleSize}</strong></div>
              </div>
              <div className={`adaptive-note ${hasSuggestions ? 'active' : ''}`}>
                <Wand2 size={14} /> {adaptive.reason}
              </div>
              <div className="adaptive-domains">
                {(adaptive.domains || []).map((item) => (
                  <div className="adaptive-domain-row" key={item.domain}>
                    <div className="adaptive-domain-name">
                      <strong>{item.label}</strong>
                      <small>{item.count ? `${item.count} نتيجة · متوسط ${item.average}%` : 'لا توجد نتائج'}</small>
                    </div>
                    <div className="adaptive-levels">
                      <span>{item.currentLevelLabel}</span>
                      <ActionIcon action={item.action} />
                      <b className={`action-${item.action}`}>{item.suggestedLevelLabel}</b>
                    </div>
                  </div>
                ))}
              </div>
              <div className="adaptive-actions">
                <button className="primary-button" onClick={handleApplyAdaptive} disabled={!enoughSamples || !hasSuggestions || applyingAdaptive}>
                  {applyingAdaptive ? 'جارٍ التحديث…' : 'تطبيق المستوى المقترح'}
                </button>
                <button className="secondary-button" onClick={loadAdaptive} disabled={applyingAdaptive}>
                  <RefreshCw size={14} /> تحديث الاقتراح
                </button>
              </div>
              {!enoughSamples && <p className="template-hint">تحتاج 3 نتائج على الأقل لتفعيل اقتراح موثوق.</p>}
            </>
          ) : (
            <div className="empty-state">جارٍ حساب الصعوبة التكيفية…</div>
          )}
        </section>
      </div>

      <div className="profile-grid lower-grid">
        <section className="panel cognitive-panel">
          <div className="section-heading">
            <div><h3>الملف المعرفي</h3><p>آخر درجات المجالات في التقييم</p></div>
            <Activity size={19} />
          </div>
          {patient.assessments[0]?.domainScores
            ? Object.entries(patient.assessments[0].domainScores).map(([domain, score]) => (
              <div className="cognitive-item" key={domain}>
                <div className="cognitive-title"><b>{labels[domain] || domain}</b><strong>{Math.round(score)}%</strong></div>
                <div className="cognitive-track"><span style={{ width: `${score}%` }} /></div>
              </div>
            ))
            : <div className="empty-state">لا توجد درجات تقييم مسجلة.</div>}
        </section>

        <section className="panel profile-sessions">
          <div className="section-heading">
            <div><h3>الجلسات والتقييمات</h3><p>أحدث السجلات المحفوظة</p></div>
            <CalendarDays size={19} />
          </div>
          {patient.sessions.map((session) => (
            <div className="profile-session-row" key={`s${session.id}`}>
              <span><Clock3 size={14} /> {session.type}</span>
              <small>{new Date(session.scheduledAt).toLocaleDateString('ar')} · {session.status} {session.score != null ? `· ${session.score}%` : ''}</small>
            </div>
          ))}
          {patient.assessments.map((assessment) => (
            <div className="profile-session-row" key={`a${assessment.id}`}>
              <span>{assessment.type}</span>
              <small>{new Date(assessment.assessedAt).toLocaleDateString('ar')} · {assessment.status} {assessment.score != null ? `· ${Math.round(assessment.score)}%` : ''}</small>
            </div>
          ))}
          {!patient.sessions.length && !patient.assessments.length && <div className="empty-state">لا توجد سجلات بعد.</div>}
        </section>
      </div>

      {accountModal && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <form className="admin-modal" onSubmit={submitAccount}>
            <div className="admin-modal-head">
              <div><h3>إنشاء حساب دخول للمريض</h3><p>{patient.name} — {patient.patientCode}</p></div>
              <button type="button" className="icon-action" onClick={() => setAccountModal(false)} aria-label="إغلاق"><X size={17} /></button>
            </div>
            <label className="admin-field"><span>البريد الإلكتروني</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="patient@example.com" autoFocus /></label>
            <label className="admin-field"><span>كلمة المرور</span><input type="text" value={password} onChange={(e) => setPassword(e.target.value)} minLength="6" required placeholder="6 أحرف على الأقل" /></label>
            <div className="admin-modal-actions">
              <button type="submit" className="primary-button" disabled={saving}>{saving ? 'جارٍ الحفظ…' : 'إنشاء الحساب'}</button>
              <button type="button" className="secondary-button" onClick={() => setAccountModal(false)}>إلغاء</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
