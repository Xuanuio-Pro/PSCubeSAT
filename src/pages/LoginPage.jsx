import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { loginDestination } from '../contexts/auth-session';
import AuthLayout from '../components/common/AuthLayout';
import PasswordInput from '../components/common/PasswordInput';
import AuthFieldError from '../components/common/AuthFieldError';
import GoogleSignIn from '../components/common/GoogleSignIn';
import ResendVerification from '../components/common/ResendVerification';
import { useAuth } from '../contexts/auth-api';
import { usePageTitle } from '../utils/page-title';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginPage() {
  usePageTitle('Đăng nhập');
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [errors, setErrors] = useState(/** @type {Record<string, string>} */ ({}));
  const [submitting, setSubmitting] = useState(false);
  const [unverifiedEmail, setUnverifiedEmail] = useState('');

  function validate() {
    /** @type {Record<string, string>} */
    const next = {};
    if (!EMAIL_PATTERN.test(email.trim())) next.email = 'Email không hợp lệ';
    if (!password) next.password = 'Vui lòng nhập mật khẩu';
    return next;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const next = validate();
    setErrors(next);
    setUnverifiedEmail('');
    if (Object.keys(next).length) return;

    setSubmitting(true);
    try {
      const currentUser = await login(email.trim().toLowerCase(), password, remember);
      if (currentUser?.role === 'admin') {
        throw new Error('Tài khoản quản trị chỉ được đăng nhập từ trang quản trị.');
      }
      navigate(loginDestination(location.state?.from), { replace: true });
    } catch (err) {
      if (err.code === 'EMAIL_NOT_VERIFIED') setUnverifiedEmail(email.trim().toLowerCase());
      setErrors({ password: err.message || 'Đăng nhập không thành công.' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout mode="login">
      <header className="auth-fig-head">
        <h1 className="auth-title">Chào mừng trở lại</h1>
        <p className="auth-subtitle">Vui lòng đăng nhập để tiếp tục lộ trình học CubeSat</p>
      </header>

      <div className="auth-fig-google"><GoogleSignIn remember={remember} /></div>

      <div className="auth-divider">Hoặc</div>

      <form onSubmit={handleSubmit} noValidate>
        <div className="auth-field">
          <label htmlFor="email">Email</label>
          <div className={`auth-input-wrap ${errors.email ? 'has-error' : ''}`}>
            <input
              id="email"
              type="email"
              required
              maxLength={200}
              autoComplete="username"
              placeholder="yourname@company.com"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'login-email-error' : undefined}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          {errors.email && <AuthFieldError id="login-email-error">{errors.email}</AuthFieldError>}
        </div>

        <div className="auth-field">
          <label htmlFor="password">Mật khẩu</label>
          <PasswordInput
            id="password"
            required
            autoComplete="current-password"
            placeholder="Nhập mật khẩu"
            hasError={Boolean(errors.password)}
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? 'login-password-error' : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {errors.password && <AuthFieldError id="login-password-error">{errors.password}</AuthFieldError>}
          {unverifiedEmail && <ResendVerification email={unverifiedEmail} />}
        </div>

        <div className="auth-row-between">
          <label className="auth-checkbox">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Lưu thiết bị này
          </label>
          <Link to="/forgot-password" className="auth-link-btn">
            Quên mật khẩu?
          </Link>
        </div>

        <button type="submit" className="auth-submit-btn" disabled={submitting}>
          {submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
        </button>
      </form>

      <p className="auth-footer-text">
        Bạn là người dùng mới? <Link to="/signup" state={location.state}>Tạo tài khoản mới ngay</Link>
      </p>
    </AuthLayout>
  );
}
