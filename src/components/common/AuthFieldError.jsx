import { AlertCircleIcon } from './AuthIcons';

// Lỗi dưới ô nhập theo Figma: biểu tượng tròn cảnh báo + dòng chữ đỏ nhỏ.
export default function AuthFieldError({ id, children }) {
  return (
    <div id={id} className="auth-error-text auth-error-text--inline" role="alert">
      <span className="auth-error-icon" aria-hidden="true"><AlertCircleIcon /></span>
      <span>{children}</span>
    </div>
  );
}
