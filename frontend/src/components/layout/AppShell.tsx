import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuthStore } from '@/store/auth.store';
import { useRouteFocus } from '@/hooks/useRouteFocus';
import { Sidebar } from './Sidebar';
import { ToastContainer } from './ToastContainer';
import './AppShell.css';

export function AppShell() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const location = useLocation();
  const mainRef = useRouteFocus();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <div className="app-shell">
        <Sidebar />

        <main className="app-main" id="main-content" ref={mainRef} tabIndex={-1}>
          <div key={location.pathname} className="page-transition page-enter">
            <Outlet />
          </div>
        </main>
      </div>
      <ToastContainer />
    </>
  );
}
