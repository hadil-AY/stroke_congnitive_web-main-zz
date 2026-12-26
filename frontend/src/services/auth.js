const STORAGE_KEY = 'rehab_auth_v1';

export function getAuth() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data?.token || !data?.account) return null;
    return data;
  } catch {
    return null;
  }
}

export function getToken() {
  return getAuth()?.token || '';
}

export function getAccount() {
  return getAuth()?.account || null;
}

export function saveAuth(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  return data;
}

export function updateAccount(patch) {
  const current = getAuth();
  if (!current) return null;
  const next = { ...current, account: { ...current.account, ...patch } };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function clearAuth() {
  localStorage.removeItem(STORAGE_KEY);
}

export function homePathFor(role) {
  if (role === 'admin') return '/admin';
  if (role === 'patient') return '/patient';
  return '/therapist/dashboard';
}

export function roleLabel(role) {
  if (role === 'admin') return 'مدير المنصة';
  if (role === 'patient') return 'مريض';
  return 'معالج';
}
