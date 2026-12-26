import { clearAuth, getToken } from './auth';

const API_URL =
  import.meta.env.VITE_API_URL || (import.meta.env.DEV ? '/api' : 'http://localhost:8000/api');

export async function api(path, options = {}) {
  const { skipAuth = false, ...rest } = options;
  const token = getToken();
  const headers = {
    ...(rest.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token && !skipAuth ? { Authorization: `Bearer ${token}` } : {}),
    ...rest.headers,
  };
  const response = await fetch(`${API_URL}${path}`, {
    ...rest,
    headers,
    body: rest.body && typeof rest.body !== 'string' ? JSON.stringify(rest.body) : rest.body,
  });
  if (response.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/forgot')) {
    clearAuth();
    if (window.location.pathname !== '/login') window.location.assign('/login');
  }
  if (!response.ok) {
    let message = 'تعذر تنفيذ الطلب';
    try { message = (await response.json()).detail || message; } catch { /* keep fallback */ }
    if (Array.isArray(message)) message = message.map((item) => item.msg || '').join('، ');
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  if (response.status === 204) return null;
  return response.json();
}

// ==== المصادقة والحسابات ====
export const login = (body) => api('/auth/login', { method: 'POST', body, skipAuth: true });
export const getMe = () => api('/auth/me');
export const logout = () => api('/auth/logout', { method: 'POST' });
export const forgotPassword = (body) => api('/auth/forgot-password', { method: 'POST', body, skipAuth: true });
export const changePassword = (body) => api('/auth/change-password', { method: 'POST', body });
export const verifyOtp = (body) => api('/auth/otp/verify', { method: 'POST', body, skipAuth: true });

// ==== لوحة الأدمن ====
export const getAdminOverview = () => api('/admin/overview');
export const getDoctors = () => api('/admin/doctors');
export const createDoctorAccount = (body) => api('/admin/doctors', { method: 'POST', body });
export const updateDoctorAccount = (id, body) => api(`/admin/doctors/${id}`, { method: 'PATCH', body });
export const resetDoctorPassword = (id, password) => api(`/admin/doctors/${id}/reset-password`, { method: 'POST', body: { password } });
export const getResetRequests = (status = '') => api(`/admin/reset-requests?status=${encodeURIComponent(status)}`);
export const resolveResetRequest = (id, body) => api(`/admin/reset-requests/${id}/resolve`, { method: 'POST', body });
export const dismissResetRequest = (id) => api(`/admin/reset-requests/${id}/dismiss`, { method: 'POST' });
export const getAdminPatients = () => api('/admin/patients');
export const getAuditLogs = (params = {}) => {
  const query = new URLSearchParams();
  if (params.q) query.set('q', params.q);
  if (params.role) query.set('role', params.role);
  if (params.method) query.set('method', params.method);
  if (params.limit) query.set('limit', params.limit);
  const suffix = query.toString();
  return api(`/admin/audit${suffix ? `?${suffix}` : ''}`);
};

// ==== بوابة المعالج ====
export const getTherapistDashboard = () => api('/therapist/dashboard');
export const getPatients = (q = '', status = '') => api(`/therapist/patients?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`);
export const createPatient = (body) => api('/therapist/patients', { method: 'POST', body });
export const createPatientAccount = (patientId, body) => api(`/therapist/patients/${patientId}/account`, { method: 'POST', body });
export const getPatient = (id) => api(`/therapist/patients/${id}`);
export const getExercises = (domain = '', q = '') => api(`/therapist/exercises?domain=${encodeURIComponent(domain)}&q=${encodeURIComponent(q)}`);
export const assignExercise = (patientId, exerciseId) => api(`/therapist/patients/${patientId}/plan/exercises/${exerciseId}`, { method: 'POST' });
export const removeExercise = (patientId, exerciseId) => api(`/therapist/patients/${patientId}/plan/exercises/${exerciseId}`, { method: 'DELETE' });
export const getSessions = () => api('/therapist/sessions');
export const createSession = (body) => api('/therapist/sessions', { method: 'POST', body });
export const updateSession = (id, body) => api(`/therapist/sessions/${id}`, { method: 'PATCH', body });
export const completeSession = (id, score) => api(`/therapist/sessions/${id}/complete`, { method: 'PATCH', body: score == null ? {} : { score } });
export const noShowSession = (id) => api(`/therapist/sessions/${id}/no-show`, { method: 'PATCH' });
export const cancelSession = (id) => api(`/therapist/sessions/${id}/cancel`, { method: 'PATCH' });
export const getAvailability = (date) => api(`/therapist/availability?date=${encodeURIComponent(date)}`);
export const getAdherence = () => api('/therapist/adherence');
export const getReminders = () => api('/therapist/reminders');
export const runReminders = () => api('/therapist/reminders/run', { method: 'POST' });
export const getAssessments = () => api('/therapist/assessments');
export const createAssessment = (body) => api('/therapist/assessments', { method: 'POST', body });
export const approvePatientPlan = (patientId, body) => api(`/therapist/patients/${patientId}/plan/approve`, { method: 'PUT', body });
export const getPlanTemplates = (q = '', includeInactive = false) => api(`/therapist/plan-templates?q=${encodeURIComponent(q)}&include_inactive=${includeInactive ? 'true' : 'false'}`);
export const createPlanTemplate = (body) => api('/therapist/plan-templates', { method: 'POST', body });
export const updatePlanTemplate = (id, body) => api(`/therapist/plan-templates/${id}`, { method: 'PUT', body });
export const deletePlanTemplate = (id) => api(`/therapist/plan-templates/${id}`, { method: 'DELETE' });
export const applyPlanTemplate = (patientId, templateId) => api(`/therapist/patients/${patientId}/plan/apply-template/${templateId}`, { method: 'POST' });
export const getAdaptivePlan = (patientId) => api(`/therapist/patients/${patientId}/plan/adaptive`);
export const applyAdaptivePlan = (patientId) => api(`/therapist/patients/${patientId}/plan/adaptive/apply`, { method: 'POST' });
export const getNotifications = () => api('/therapist/notifications');
export const markRead = (id) => api(`/therapist/notifications/${id}/read`, { method: 'PATCH' });
export const markAllRead = () => api('/therapist/notifications/read-all', { method: 'PATCH' });
export const getSettings = () => api('/therapist/settings');
export const saveSettings = (body) => api('/therapist/settings', { method: 'PUT', body });
export const getChats = () => api('/therapist/chats');
export const getMessages = (patientId) => api(`/therapist/patients/${patientId}/messages`);
export const sendMessage = (patientId, text) => api(`/therapist/patients/${patientId}/messages`, { method: 'POST', body: { text } });
export const markMessagesRead = (patientId) => api(`/therapist/patients/${patientId}/messages/read`, { method: 'PATCH' });
export const getPatientAppHome = (patientCode) => api(`/therapist/patient-app/${encodeURIComponent(patientCode)}/home`, { skipAuth: true });
