import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { loginDestination } from '../contexts/auth-session';
import AuthLayout from '../components/common/AuthLayout';
import AuthFieldError from '../components/common/AuthFieldError';
import PasswordInput from '../components/common/PasswordInput';
import PasswordRequirements from '../components/common/PasswordRequirements';
import { validatePassword } from '../utils/passwordPolicy';
import { useAuth } from '../contexts/auth-api';
import GoogleSignIn from '../components/common/GoogleSignIn';
import ResendVerification from '../components/common/ResendVerification';
import { usePageTitle } from '../utils/page-title';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignUpPage() {
  usePageTitle('Đăng ký');
  const navigate = useNavigate();
  const location = useLocation();
  const { register } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState(/** @type {Record<string, string>} */ ({}));
  const [submitting, setSubmitting] = useState(false);
  const [pendingVerification, setPendingVerification] = useState(null);

  // Kiểm tra tức thời: ô xác nhận chỉ hiện sau khi mật khẩu đạt đủ mọi điều kiện.
  const passwordValid = validatePassword(password) === null;
  const mismatch = passwordValid && confirmPassword !== '' && confirmPassword !== password;

  function handlePasswordChange(value) {
    setPassword(value);
    if (validatePassword(value) !== null) setConfirmPassword('');
  }

  function validate() {
    /** @type {Record<string, string>} */
    const next = {};
    if (!fullName.trim()) next.fullName = 'Vui lòng nhập họ và tên';
    if (!EMAIL_PATTERN.test(email.trim())) next.email = 'Email không hợp lệ';
    const passwordError = validatePassword(password);
    if (passwordError) next.password = passwordError;
    else if (confirmPassword !== password) next.confirmPassword = 'Mật khẩu không khớp';
    return next;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const next = validate();
    setErrors(next);
    if (Object.keys(next).length) return;

    setSubmitting(true);
    try {
      const result = await register(email.trim().toLowerCase(), password, fullName.trim());
      if (result?.verificationRequired) {
        setPendingVerification({ email: email.trim().toLowerCase(), ...result });
        return;
      }
      navigate(loginDestination(location.state?.from), { replace: true });
    } catch (err) {
      setErrors({ email: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  if (pendingVerification) {
    return (
      <AuthLayout mode="signup">
        <header className="auth-fig-head">
          <h1 className="auth-title">Kiểm tra email của bạn</h1>
        </header>
        <div className="auth-success-notice" role="status">
          <p>{pendingVerification.message}</p>
          <p style={{ marginTop: '8px', fontWeight: 400 }}>
            Thư được gửi tới <strong>{pendingVerification.email}</strong>. Bạn cần xác minh email trước khi đăng nhập.
          </p>
        </div>
        <ResendVerification email={pendingVerification.email} initialCooldown={pendingVerification.emailSent ? 60 : 0} />
        <p className="auth-footer-text">
          Đã xác minh xong? <Link to="/login" state={location.state}>Đăng nhập</Link>
        </p>
      </AuthLayout>
    );
  }

  const confirmError = errors.confirmPassword || (mismatch ? 'Mật khẩu không khớp' : '');

  return (
    <AuthLayout mode="signup">
      <header className="auth-fig-head">
        <h1 className="auth-title">Tạo tài khoản mới</h1>
        <p className="auth-subtitle">Vui lòng điền thông tin để bắt đầu</p>
      </header>

      <div className="auth-fig-google"><GoogleSignIn signup /></div>

      <div className="auth-divider">Hoặc</div>

      <form onSubmit={handleSubmit} noValidate>
        <div className="auth-field">
          <label htmlFor="fullName">Họ và tên</label>
          <div className={`auth-input-wrap ${errors.fullName ? 'has-error' : ''}`}>
            <input
              id="fullName"
              required
              autoComplete="name"
              maxLength={200}
              type="text"
              placeholder="Nguyễn Văn A"
              aria-invalid={Boolean(errors.fullName)}
              aria-describedby={errors.fullName ? 'signup-fullname-error' : undefined}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>
          {errors.fullName && <AuthFieldError id="signup-fullname-error">{errors.fullName}</AuthFieldError>}
        </div>

        <div className="auth-field">
          <label htmlFor="email">Email</label>
          <div className={`auth-input-wrap ${errors.email ? 'has-error' : ''}`}>
            <input
              id="email"
              required
              maxLength={200}
              autoComplete="username"
              type="email"
              placeholder="email@vi-du.com"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'signup-email-error' : undefined}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          {errors.email && <AuthFieldError id="signup-email-error">{errors.email}</AuthFieldError>}
        </div>

        <div className="auth-field">
          <label htmlFor="password">Mật khẩu</label>
          <PasswordInput
            id="password"
            required
            minLength={8}
            autoComplete="new-password"
            placeholder="Nhập mật khẩu"
            hasError={Boolean(errors.password)}
            aria-invalid={Boolean(errors.password)}
            aria-describedby={[!passwordValid && 'signup-password-requirements', errors.password && 'signup-password-error'].filter(Boolean).join(' ') || undefined}
            value={password}
            onChange={(e) => handlePasswordChange(e.target.value)}
          />
          {!passwordValid && <PasswordRequirements id="signup-password-requirements" value={password} />}
          {errors.password && <AuthFieldError id="signup-password-error">{errors.password}</AuthFieldError>}
        </div>

        {passwordValid && (
          <div className="auth-field auth-field--reveal">
            <label htmlFor="confirmPassword">Xác nhận mật khẩu</label>
            <PasswordInput
              id="confirmPassword"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="Nhập lại mật khẩu"
              hasError={Boolean(confirmError)}
              aria-invalid={Boolean(confirmError)}
              aria-describedby={confirmError ? 'signup-confirm-error' : undefined}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
            {confirmError && <AuthFieldError id="signup-confirm-error">{confirmError}</AuthFieldError>}
          </div>
        )}

        <button type="submit" className="auth-submit-btn auth-submit-spaced" disabled={submitting}>
          {submitting ? 'Đang đăng ký...' : 'Đăng ký'}
        </button>
      </form>

      <p className="auth-footer-text">
        Đã có tài khoản? <Link to="/login" state={location.state}>Đăng nhập ngay</Link>
      </p>
    </AuthLayout>
  );
}
