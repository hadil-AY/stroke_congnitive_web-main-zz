import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Brain,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  Stethoscope,
  Users,
} from 'lucide-react';
import { clearAuth, getAccount } from '../../services/auth';
import { logout } from '../../services/dashboardApi';

const items = [
  ['نظرة عامة', LayoutDashboard, '/admin'],
  ['الأطباء', Stethoscope, '/admin/doctors'],
  ['طلبات كلمة المرور', KeyRound, '/admin/requests'],
  ['المرضى', Users, '/admin/patients'],
  ['سجل التدقيق', ScrollText, '/admin/audit'],
];

export default function AdminLayout() {
  const [open, setOpen] = useState(false);
  const account = getAccount();
  const navigate = useNavigate();

  async function handleLogout() {
    try { await logout(); } catch { /* ignore */ }
    clearAuth();
    navigate('/login', { replace: true });
  }

  return (
    <div className="app-shell admin-shell">
      {open && <button className="sidebar-backdrop" aria-label="إغلاق القائمة" onClick={() => setOpen(false)} />}
      <aside className={`sidebar admin-sidebar ${open ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><Brain size={25} /></div>
          <div><strong>منصة التأهيل</strong><span>لوحة الإدارة</span></div>
        </div>
        <nav className="nav-list" aria-label="تنقل لوحة الإدارة">
          {items.map(([label, Icon, to]) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/admin'}
              onClick={() => setOpen(false)}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon size={18} /><span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-right">
            <button className="icon-button mobile-menu" onClick={() => setOpen(true)}><Menu size={22} /></button>
            <div className="topbar-title"><span className="eyebrow">لوحة الإدارة</span><strong>إدارة حسابات المنصة</strong></div>
          </div>
          <div className="topbar-left">
            <div className="doctor-profile">
              <div className="avatar">{(account?.name || 'م').trim().charAt(0)}</div>
              <div><strong>{account?.name || 'مدير المنصة'}</strong><small>مدير المنصة</small></div>
            </div>
            <button className="logout-icon" onClick={handleLogout} title="تسجيل الخروج" aria-label="تسجيل الخروج"><LogOut size={18} /></button>
          </div>
        </header>
        <main className="page-content"><Outlet /></main>
      </div>
    </div>
  );
}
