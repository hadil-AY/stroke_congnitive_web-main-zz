import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Brain,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { forgotPassword, login, verifyOtp } from '../../services/dashboardApi';
import { homePathFor, saveAuth } from '../../services/auth';

const demoAccounts = [
  { label: 'مدير المنصة', email: 'admin@rehab.app', password: 'admin123', tone: 'admin' },
  { label: 'طبيب', email: 'doctor@rehab.app', password: '123456', tone: 'doctor' },
  { label: 'طبيب (OTP)', email: 'otp@rehab.app', password: '123456', tone: 'otp' },
];

export default function LoginPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [note, setNote] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [otpChallenge, setOtpChallenge] = useState(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);

  async function submitLogin(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setInfo('');
    try {
      const data = await login({ email: email.trim(), password });
      if (data.otpRequired) {
        setOtpChallenge(data);
        setOtpCode(data.devCode || '');
        setInfo(data.message || 'أدخل رمز التحقق لإكمال الدخول.');
        return;
      }
      saveAuth(data);
      navigate(homePathFor(data.account.role), { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function submitOtp(event) {
    event.preventDefault();
    setOtpBusy(true);
    setError('');
    setInfo('');
    try {
      const data = await verifyOtp({ challengeId: otpChallenge.challengeId, code: otpCode.trim() });
      saveAuth(data);
      navigate(homePathFor(data.account.role), { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setOtpBusy(false);
    }
  }

  async function resendOtp() {
    setOtpBusy(true);
    setError('');
    setInfo('');
    try {
      const data = await login({ email: email.trim(), password });
      if (data.otpRequired) {
        setOtpChallenge(data);
        setOtpCode(data.devCode || '');
        setInfo('تم إرسال رمز تحقق جديد.');
      } else {
        saveAuth(data);
        navigate(homePathFor(data.account.role), { replace: true });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setOtpBusy(false);
    }
  }

  function cancelOtp() {
    setOtpChallenge(null);
    setOtpCode('');
    setInfo('');
    setError('');
  }

  async function submitForgot(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setInfo('');
    try {
      const data = await forgotPassword({ email: email.trim(), note: note.trim() });
      setInfo(data.message || 'تم إرسال الطلب إلى مدير المنصة.');
      setNote('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function switchMode(next) {
    setMode(next);
    setError('');
    setInfo('');
    setOtpChallenge(null);
    setOtpCode('');
    if (next === 'login') setNote('');
  }

  function fillDemo(account) {
    setEmail(account.email);
    setPassword(account.password);
    setMode('login');
    setError('');
    setInfo('');
    setOtpChallenge(null);
    setOtpCode('');
  }

  return (
    <div className="auth-page">
      <section className="auth-visual">
        <div className="auth-visual-brand">
          <div className="brand-mark"><Brain size={27} /></div>
          <div>
            <strong>منصة التأهيل المعرفي</strong>
            <span>رعاية ذكية، متابعة أوضح</span>
          </div>
        </div>
        <div className="auth-visual-copy">
          <span className="auth-pill"><Sparkles size={14} /> بوابة موحّدة للفريق العلاجي</span>
          <h1>كل ما يحتاجه فريق التأهيل في مكان واحد.</h1>
          <p>أدر حسابات الأطباء والمرضى، تابع الجلسات والتقييمات، وحافظ على وصول آمن لكل دور.</p>
          <ul>
            <li><ShieldCheck size={17} /> صلاحيات منفصلة للمدير والطبيب والمريض</li>
            <li><KeyRound size={17} /> استعادة كلمة المرور عبر مدير المنصة</li>
            <li><CheckCircle2 size={17} /> إدارة كاملة للمرضى والتمارين والرسائل</li>
          </ul>
        </div>
        <div className="auth-visual-footer">نسخة تجريبية — بيانات المرضى والجلسات لأغراض العرض فقط.</div>
      </section>

      <section className="auth-card-wrap">
        <div className="auth-card">
          <div className="auth-card-head">
            <span className="auth-mini-logo"><Brain size={22} /></span>
            <div>
              <h2>{mode === 'login' ? (otpChallenge ? 'التحقق بخطوتين' : 'تسجيل الدخول') : 'استعادة كلمة المرور'}</h2>
              <p>
                {mode === 'login'
                  ? (otpChallenge
                    ? `أدخل رمز التحقق المرسل إلى ${otpChallenge.email}.`
                    : 'أدخل بيانات حسابك للمتابعة إلى منصتك.')
                  : 'أرسل طلبًا إلى مدير المنصة لتعيين كلمة مرور جديدة.'}
              </p>
            </div>
          </div>

          {error && <div className="auth-alert error" role="alert"><AlertCircle size={17} /> {error}</div>}
          {info && <div className="auth-alert success" role="status"><CheckCircle2 size={17} /> {info}</div>}

          {mode === 'login' ? (
            otpChallenge ? (
              <form className="auth-form otp-form" onSubmit={submitOtp}>
                {otpChallenge.devCode && (
                  <div className="otp-demo-code">
                    <span>رمز العرض التجريبي</span>
                    <strong>{otpChallenge.devCode}</strong>
                    <button type="button" onClick={() => setOtpCode(otpChallenge.devCode)}>تعبئة الرمز</button>
                  </div>
                )}
                <label className="auth-field">
                  <span>رمز التحقق</span>
                  <div className="auth-input otp-input">
                    <ShieldCheck size={17} />
                    <input
                      type="text"
                      inputMode="numeric"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      autoComplete="one-time-code"
                      maxLength="6"
                      required
                      autoFocus
                      dir="ltr"
                    />
                  </div>
                </label>
                <button type="submit" className="auth-submit" disabled={otpBusy}>
                  {otpBusy ? 'جارٍ التحقق…' : 'تأكيد الدخول'}
                  {!otpBusy && <ArrowLeft size={17} />}
                </button>
                <div className="otp-actions">
                  <button type="button" className="auth-link" onClick={resendOtp} disabled={otpBusy}>
                    <RefreshCw size={13} /> إعادة إرسال الرمز
                  </button>
                  <button type="button" className="auth-link" onClick={cancelOtp} disabled={otpBusy}>
                    العودة لتسجيل الدخول
                  </button>
                </div>
              </form>
            ) : (
              <form className="auth-form" onSubmit={submitLogin}>
                <label className="auth-field">
                  <span>البريد الإلكتروني</span>
                  <div className="auth-input">
                    <Mail size={17} />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      autoComplete="username"
                      required
                    />
                  </div>
                </label>
                <label className="auth-field">
                  <span>كلمة المرور</span>
                  <div className="auth-input">
                    <LockKeyhole size={17} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="current-password"
                      required
                    />
                    <button type="button" className="auth-eye" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </label>
                <button type="submit" className="auth-submit" disabled={loading}>
                  {loading ? 'جارٍ التحقق…' : 'دخول إلى المنصة'}
                  {!loading && <ArrowLeft size={17} />}
                </button>
                <button type="button" className="auth-link" onClick={() => switchMode('forgot')}>
                  نسيت كلمة المرور؟
                </button>
              </form>
            )
          ) : (
            <form className="auth-form" onSubmit={submitForgot}>
              <label className="auth-field">
                <span>البريد الإلكتروني للحساب</span>
                <div className="auth-input">
                  <Mail size={17} />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    autoComplete="username"
                    required
                  />
                </div>
              </label>
              <label className="auth-field">
                <span>ملاحظة للمدير (اختياري)</span>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="مثال: أحتاج إعادة تعيين كلمة المرور لحسابي."
                  rows="3"
                />
              </label>
              <button type="submit" className="auth-submit" disabled={loading}>
                {loading ? 'جارٍ الإرسال…' : 'إرسال طلب الاستعادة'}
                {!loading && <ArrowLeft size={17} />}
              </button>
              <button type="button" className="auth-link" onClick={() => switchMode('login')}>
                العودة إلى تسجيل الدخول
              </button>
            </form>
          )}

          <div className="auth-demo">
            <div className="auth-demo-head"><span>حسابات تجريبية للدخول السريع</span><small>اضغط للتعبئة</small></div>
            <div className="auth-demo-grid">
              {demoAccounts.map((account) => (
                <button key={account.email} type="button" onClick={() => fillDemo(account)} className={`auth-demo-item ${account.tone}`}>
                  <strong>{account.label}</strong>
                  <span>{account.email}</span>
                  <small>{account.password}</small>
                </button>
              ))}
            </div>
          </div>
        </div>
        <p className="auth-copyright">© {new Date().getFullYear()} منصة التأهيل المعرفي</p>
      </section>
    </div>
  );
}
