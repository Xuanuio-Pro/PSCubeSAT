import { Link } from 'react-router-dom';
import logo from '../../assets/logo.svg';
import { HomeIcon } from './HeaderIcons';

export default function AuthLayout({ children, variant = 'user', mode = '' }) {
  const isAdmin = variant === 'admin';
  if (!isAdmin) {
    // Giao diện đăng nhập / đăng ký theo Figma "Log In" và "Sign Up": nửa trái logo, nửa phải thẻ biểu mẫu.
    // Trang cố định theo khung nhìn, không cuộn dọc.
    return (
      <div className={`auth-fig${mode ? ` auth-fig--${mode}` : ''}`}>
        <div className="auth-fig-brand">
          <img src={logo} alt="PTIT CubeSat LMS" className="auth-fig-logo" draggable="false" />
        </div>
        <main className="auth-fig-panel">
          <div className="auth-fig-card">{children}</div>
        </main>
        <Link to="/" className="auth-fig-home" aria-label="Về trang chủ CubeSAT PTIT LMS" title="Về trang chủ">
          <HomeIcon size={22} />
        </Link>
      </div>
    );
  }
  return (
    <div className="auth-shell auth-shell--admin">
      <div className="auth-visual auth-visual--admin">
        <div className="auth-visual-inner">
          <div className="auth-visual-header">
            <span className="auth-badge">CUBESAT // QUẢN TRỊ</span>
            <span className="auth-status-pill">Hệ thống sẵn sàng</span>
          </div>
          <div className="auth-visual-brand">
            <img src={logo} alt="PTIT CubeSat LMS" className="auth-visual-logo" />
          </div>
          <div className="auth-visual-copy">
            <h2>Bảng điều khiển vận hành đào tạo</h2>
            <p>
              Quản trị tài khoản, phân quyền giảng viên và giám sát vận hành hệ thống đào tạo trong một giao diện thống nhất.
            </p>
            <div className="auth-visual-specs" aria-hidden="true">
              <div><strong>OBC · ESP32</strong><span>Biên dịch C++ &amp; Blockly</span></div>
              <div><strong>WEB SERIAL</strong><span>Nạp firmware &amp; đọc mạch</span></div>
              <div><strong>TELEMETRY 3D</strong><span>Giám sát quỹ đạo thời gian thực</span></div>
            </div>
          </div>
        </div>
      </div>
      <div className="auth-panel auth-panel--admin">
        <div className="auth-form-wrap auth-form-wrap--admin">
          <Link to="/" className="auth-home-link" aria-label="Về trang chủ CubeSAT PTIT LMS">
            <img src={logo} alt="" /><span><strong>CubeSAT</strong><small>Về trang chủ</small></span>
          </Link>
          {children}
        </div>
      </div>
    </div>
  );
}
