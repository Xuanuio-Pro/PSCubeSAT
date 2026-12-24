import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/auth-api';
import Header from '../layout/Header';
import LoadError from '../common/LoadError';
import './classes.css';

const MISSION_SHELL_ROUTES = new Set(['/classes', '/admin/dashboard', '/admin/users']);

export default function LmsLayout({ roles = null, publicPreview = false, nested = false }) {
  const { user, classMode, hasClasses } = useAuth();
  const location = useLocation();
  const normalizedPath = location.pathname.length > 1 ? location.pathname.replace(/\/+$/, '') : location.pathname;
  const isLearningPage = /^\/classes\/\d+\/learn$/.test(normalizedPath);
  const isAdminUsers = normalizedPath === '/admin/users';
  const isMissionShell = MISSION_SHELL_ROUTES.has(normalizedPath);
  // The preview is the same full-screen player as /classes/:id/learn; the app Header carries home/login.
  if (publicPreview) return <div className="lms-shell is-learning-shell"><Outlet /></div>;
  if (classMode === null) return isMissionShell
    ? <div className="mc-shell"><Header inline /><div className="lms-shell is-mission-shell" role="status"><div className="mc-status-note">Đang tải lớp học…</div></div></div>
    : <div className="lms-shell" role="status">Đang tải lớp học…</div>;
  if (!classMode && !(isAdminUsers && user?.role === 'admin')) {
    const errNode = <LoadError error="Học theo lớp chưa được bật. Vui lòng liên hệ quản trị viên để biết thời gian mở lớp." info={{ status: 409, code: 'LMS_OFF' }} home="/" homeLabel="Về trang chủ" />;
    return isMissionShell ? <div className="mc-shell"><Header inline /><div className="lms-shell is-mission-shell">{errNode}</div></div> : <div className="lms-shell">{errNode}</div>;
  }
  if (!isAdminUsers && user?.role === 'user' && !hasClasses) {
    return <Navigate to="/lab0" replace />;
  }
  if (roles && !roles.includes(user?.role)) {
    const errNode = <LoadError error={roles.includes('teacher') ? 'Trang này chỉ dành cho giảng viên và quản trị viên.' : 'Trang này chỉ dành cho quản trị viên.'} info={{ status: 403, code: 'FORBIDDEN_ROLE' }} />;
    return isMissionShell ? <div className="mc-shell"><Header inline /><div className="lms-shell is-mission-shell">{errNode}</div></div> : <div className="lms-shell">{errNode}</div>;
  }
  // A role guard nested inside another LmsLayout only checks the role; the parent already draws the shell and nav.
  if (nested) return <Outlet />;

  const navBar = !isLearningPage && user.role !== 'user' && (
    <nav className={`lms-nav${isMissionShell ? ' mc-nav' : ''}`} aria-label="Quản lý học tập">
      {classMode && <NavLink to="/classes">Lớp học</NavLink>}
      {user.role === 'admin' && (
        <>
          {classMode && <NavLink to="/admin/dashboard">Tổng quan</NavLink>}
          <NavLink to="/admin/users">Tài khoản</NavLink>
        </>
      )}
    </nav>
  );

  if (isMissionShell) {
    return (
      <div className="mc-shell">
        <Header inline />
        <div className="lms-shell is-mission-shell">
          <div className="mc-container">
            {navBar}
            <Outlet />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`lms-shell${isLearningPage ? ' is-learning-shell' : ''}`}>
      {/* Students usually belong to a single class, so they get no class-list tab (the header keeps a link). */}
      {navBar}
      <Outlet />
    </div>
  );
}
