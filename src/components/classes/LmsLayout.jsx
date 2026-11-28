import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/auth-api';
import './classes.css';

function BackIcon() {
  return (
    <svg className="lms-nav-back-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="19" y1="12" x2="5" y2="12" />
      <polyline points="12 19 5 12 12 5" />
    </svg>
  );
}

function ClassesIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
    </svg>
  );
}

export default function LmsLayout({ roles = null, publicPreview = false, nested = false }) {
  const { user, classMode } = useAuth();
  const location = useLocation();
  const isLearningPage = /^\/classes\/\d+\/learn$/.test(location.pathname);
  const isInsideClass = /^\/classes\/\d+/.test(location.pathname);
  const isAdminUsers = location.pathname === '/admin/users';
  // The preview is the same full-screen player as /classes/:id/learn; the app Header carries home/login.
  if (publicPreview) return <div className="lms-shell is-learning-shell"><Outlet /></div>;
  if (classMode === null) return <div className="lms-shell" role="status">Đang tải lớp học…</div>;
  if (!classMode && !(isAdminUsers && user?.role === 'admin')) {
    return <section className="lms-shell"><h1>Lớp học chưa được bật</h1><p>Vui lòng liên hệ quản trị viên để biết thời gian mở lớp.</p></section>;
  }
  if (roles && !roles.includes(user?.role)) return <section className="lms-shell" role="alert"><h1>Bạn không có quyền truy cập</h1><p>Trang này chỉ dành cho quản trị viên.</p><NavLink to="/classes">Về lớp của tôi</NavLink></section>;
  // A role guard nested inside another LmsLayout only checks the role; the parent already draws the shell and nav.
  if (nested) return <Outlet />;
  const isSingleNav = user.role !== 'admin';
  return <div className={`lms-shell${isLearningPage ? ' is-learning-shell' : ''}`}>
    {!isLearningPage && <nav className={`lms-nav${isSingleNav ? ' is-single' : ''}`} aria-label="Quản lý học tập">
      {classMode && <NavLink to="/classes">
        {isInsideClass ? <BackIcon /> : <ClassesIcon />}
        <span>{user.role === 'user' ? 'Lớp của tôi' : 'Lớp học'}</span>
      </NavLink>}
      {user.role === 'admin' && <>{classMode && <NavLink to="/admin/dashboard">Tổng quan</NavLink>}<NavLink to="/admin/users">Tài khoản</NavLink></>}
    </nav>}
    <Outlet />
  </div>;
}
