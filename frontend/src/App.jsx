import { Navigate, Route, Routes } from 'react-router-dom';
import TherapistLayout from './components/layout/TherapistLayout';
import AdminLayout from './components/layout/AdminLayout';
import Dashboard from './pages/therapist/Dashboard';
import Patients from './pages/therapist/Patients';
import PatientProfile from './pages/therapist/PatientProfile';
import Sessions from './pages/therapist/Sessions';
import Exercises from './pages/therapist/Exercises';
import PlanTemplates from './pages/therapist/PlanTemplates';
import Assessments from './pages/therapist/Assessments';
import Reports from './pages/therapist/Reports';
import Analytics from './pages/therapist/Analytics';
import Notifications from './pages/therapist/Notifications';
import Chats from './pages/therapist/Chats';
import Settings from './pages/therapist/Settings';
import LoginPage from './pages/auth/LoginPage';
import PatientHome from './pages/patient/PatientHome';
import AdminOverview from './pages/admin/AdminOverview';
import AdminDoctors from './pages/admin/AdminDoctors';
import AdminRequests from './pages/admin/AdminRequests';
import AdminPatients from './pages/admin/AdminPatients';
import AdminAudit from './pages/admin/AdminAudit';
import { getAuth, homePathFor } from './services/auth';

function RequireRole({ role, children }) {
  const auth = getAuth();
  if (!auth) return <Navigate to="/login" replace />;
  if (auth.account.role !== role) return <Navigate to={homePathFor(auth.account.role)} replace />;
  return children;
}

function GuestOnly({ children }) {
  const auth = getAuth();
  if (auth) return <Navigate to={homePathFor(auth.account.role)} replace />;
  return children;
}

function HomeRedirect() {
  const auth = getAuth();
  return <Navigate to={auth ? homePathFor(auth.account.role) : '/login'} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />

      <Route path="/patient" element={<RequireRole role="patient"><PatientHome /></RequireRole>} />

      <Route path="/admin" element={<RequireRole role="admin"><AdminLayout /></RequireRole>}>
        <Route index element={<AdminOverview />} />
        <Route path="doctors" element={<AdminDoctors />} />
        <Route path="requests" element={<AdminRequests />} />
        <Route path="patients" element={<AdminPatients />} />
        <Route path="audit" element={<AdminAudit />} />
      </Route>

      <Route element={<RequireRole role="doctor"><TherapistLayout /></RequireRole>}>
        <Route path="/therapist/dashboard" element={<Dashboard />} />
        <Route path="/therapist/patients" element={<Patients />} />
        <Route path="/therapist/patients/:id" element={<PatientProfile />} />
        <Route path="/therapist/sessions" element={<Sessions />} />
        <Route path="/therapist/exercises" element={<Exercises />} />
        <Route path="/therapist/plan-templates" element={<PlanTemplates />} />
        <Route path="/therapist/assessments" element={<Assessments />} />
        <Route path="/therapist/reports" element={<Reports />} />
        <Route path="/therapist/analytics" element={<Analytics />} />
        <Route path="/therapist/notifications" element={<Notifications />} />
        <Route path="/therapist/chats" element={<Chats />} />
        <Route path="/therapist/settings" element={<Settings />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
