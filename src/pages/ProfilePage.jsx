import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth, request } from '../contexts/auth-api';
import { LABS } from '../data/lab-metadata';
import Header from '../components/layout/Header';
import OrbitalGraticule from '../components/common/OrbitalGraticule';
import { CheckIcon, LockIcon, UserIcon } from '../components/common/HeaderIcons';
import cubeLogoWhite from '../assets/lab-ui/icon-cube-logo.svg';
import PasswordInput from '../components/common/PasswordInput';
import PasswordRequirements from '../components/common/PasswordRequirements';
import { validatePassword } from '../utils/passwordPolicy';
import DeviceManager from '../components/profile/DeviceManager';
import { usePageTitle } from '../utils/page-title';

const ROLE_LABEL = { admin: 'Quản trị viên', teacher: 'Giảng viên', user: 'Học viên' };

function OrbitalProgressRing({ percent, completedCount, totalCount }) {
  const r = 52;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - Math.min(100, Math.max(0, percent)) / 100);

  return (
    <div className="pf-orbit-ring" aria-label={`Hoàn thành ${completedCount} trên ${totalCount} lab (${percent}%)`}>
      <svg viewBox="0 0 132 132" className="pf-orbit-svg" aria-hidden="true">
        <defs>
          <linearGradient id="pf-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#7dd3fc" />
            <stop offset="100%" stopColor="#ffffff" />
          </linearGradient>
        </defs>
        <circle cx="66" cy="66" r={r + 10} className="pf-orbit-outer-dashed" />
        <circle cx="66" cy="66" r={r} className="pf-orbit-track" />
        <circle
          cx="66"
          cy="66"
          r={r}
          className="pf-orbit-fill"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="pf-orbit-center">
        <strong>{percent}%</strong>
        <span>{completedCount}/{totalCount} LAB</span>
      </div>
    </div>
  );
}

function ProfilePassportHero({ user, completedCount, nextLab, onContinue }) {
  const roleName = ROLE_LABEL[user.role] || user.role;
  const joinDate = user.created_at ? new Date(user.created_at).toLocaleDateString('vi-VN') : '—';
  const overallPercent = Math.round((completedCount / LABS.length) * 100);

  return (
    <section className="pf-hero" aria-label="Thông tin cá nhân">
      <OrbitalGraticule />

      <div className="pf-hero-main">
        <div className="pf-avatar-wrap" aria-hidden="true">
          <span className="pf-avatar-ring" />
          <span className="pf-avatar-core">
            <UserIcon size={38} strokeWidth={1.8} />
          </span>
        </div>

        <div className="pf-identity">
          <div className="pf-badges">
            <span className="pf-role-badge">{roleName}</span>
            <span className="pf-callsign">CUBESAT // FLIGHT PASSPORT</span>
          </div>
          <h1 className="pf-name">{user.full_name || user.email}</h1>

          <dl className="pf-meta-grid">
            <div className="pf-meta-item">
              <dt>Họ và tên</dt>
              <dd>{user.full_name || '—'}</dd>
            </div>
            <div className="pf-meta-item">
              <dt>Email</dt>
              <dd>{user.email}</dd>
            </div>
            <div className="pf-meta-item">
              <dt>Vai trò</dt>
              <dd>{roleName}</dd>
            </div>
            <div className="pf-meta-item">
              <dt>Ngày tham gia</dt>
              <dd>{joinDate}</dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="pf-hero-aside">
        <OrbitalProgressRing percent={overallPercent} completedCount={completedCount} totalCount={LABS.length} />
        {nextLab && (
          <button type="button" className="pf-hero-cta" onClick={() => onContinue(nextLab)}>
            <span>Tiếp tục Lab {nextLab.id}</span>
            <span aria-hidden="true">→</span>
          </button>
        )}
      </div>
    </section>
  );
}

function ChangePasswordForm() {
  const { changePassword } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess(false);
    const passwordError = validatePassword(newPassword);
    if (passwordError) return setError(passwordError);
    if (newPassword !== confirmPassword) return setError('Mật khẩu xác nhận không khớp');

    setSubmitting(true);
    try {
      await changePassword(currentPassword, newPassword);
      setSuccess(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="pf-panel" aria-labelledby="pf-password-heading">
      <div className="pf-panel-head">
        <div>
          <span className="pf-panel-kicker">BẢO MẬT TÀI KHOẢN</span>
          <h2 id="pf-password-heading">Đổi mật khẩu</h2>
        </div>
      </div>
      <form onSubmit={handleSubmit} className="pf-form">
        <div className="pf-field">
          <label htmlFor="profile-current-password">Mật khẩu hiện tại</label>
          <PasswordInput
            id="profile-current-password"
            autoComplete="current-password"
            placeholder="Nhập mật khẩu hiện tại"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'profile-password-error' : undefined}
          />
        </div>
        <div className="pf-field">
          <label htmlFor="profile-new-password">Mật khẩu mới</label>
          <PasswordInput
            id="profile-new-password"
            autoComplete="new-password"
            placeholder="Nhập mật khẩu mới"
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'profile-password-requirements profile-password-error' : 'profile-password-requirements'}
          />
          <PasswordRequirements id="profile-password-requirements" value={newPassword} />
        </div>
        <div className="pf-field">
          <label htmlFor="profile-confirm-password">Xác nhận mật khẩu mới</label>
          <PasswordInput
            id="profile-confirm-password"
            autoComplete="new-password"
            placeholder="Nhập lại mật khẩu mới"
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'profile-password-error' : undefined}
          />
        </div>
        {error && <div id="profile-password-error" className="pf-alert pf-alert--error" role="alert">⚠ {error}</div>}
        {success && <div className="pf-alert pf-alert--success" role="status">✓ Đã đổi mật khẩu thành công</div>}
        <button type="submit" className="pf-primary-btn" disabled={submitting}>
          {submitting ? 'Đang lưu...' : 'Cập nhật mật khẩu'}
        </button>
      </form>
    </section>
  );
}

function LearningProgressSection({ labStates, completedCount, loading }) {
  const navigate = useNavigate();

  return (
    <section className="pf-panel pf-panel--progress" aria-labelledby="pf-progress-heading">
      <div className="pf-panel-head">
        <div>
          <span className="pf-panel-kicker">LỘ TRÌNH THỰC HÀNH</span>
          <h2 id="pf-progress-heading">Tiến độ học tập</h2>
        </div>
        <div className="pf-progress-counter">
          <strong>{completedCount}/{LABS.length}</strong>
          <span>lab hoàn thành</span>
        </div>
      </div>

      <div className="pf-seg-bar" role="progressbar" aria-valuemin={0} aria-valuemax={LABS.length} aria-valuenow={completedCount} aria-label={`${completedCount} trên ${LABS.length} lab hoàn thành`}>
        {labStates.map(({ lab, status }) => (
          <span key={lab.id} className={`pf-seg-cell is-${status}`} title={`Lab ${lab.id}: ${lab.title}`} />
        ))}
      </div>

      {loading ? (
        <div className="pf-empty-note">Đang tải tiến độ...</div>
      ) : (
        <div className="pf-lab-grid">
          {labStates.map(({ lab, done, isLocked, percent, status, label }) => (
            <button
              type="button"
              key={lab.id}
              disabled={isLocked}
              onClick={() => {
                if (!isLocked) navigate(`/${lab.slug}`);
              }}
              title={isLocked ? 'Cần hoàn thành lab trước để mở khóa' : `Lab ${lab.id}: ${lab.title}`}
              className={`pf-lab-card is-${status}`}
            >
              {done && (
                <>
                  <svg className="pf-lab-done-orbit" viewBox="0 0 220 120" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
                    <path d="M-20 112 Q 95 28 240 16" />
                    <circle cx="161.15" cy="28.36" r="3.2" />
                  </svg>
                  <img src={cubeLogoWhite} alt="" className="pf-lab-watermark" aria-hidden="true" draggable="false" />
                </>
              )}
              <div className="pf-lab-card-top">
                <span className="pf-lab-code">LAB 0{lab.id}</span>
                <span className={`pf-lab-status-icon is-${status}`} aria-hidden="true">
                  {done ? <CheckIcon size={13} /> : isLocked ? <LockIcon size={13} /> : <span className="pf-pulse-dot" />}
                </span>
              </div>

              <h3 className="pf-lab-title">Lab {lab.id}: {lab.title}</h3>

              <div className="pf-lab-card-foot">
                <span className={`pf-status-pill is-${status}`}>{label}</span>
                {!isLocked && (
                  <span className="pf-lab-mini-bar" aria-hidden="true">
                    <span style={{ width: `${percent}%` }} />
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export default function ProfilePage() {
  usePageTitle('Hồ sơ');
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [progressByLab, setProgressByLab] = useState({});
  const [lessonsByLab, setLessonsByLab] = useState({});
  const [progressLoading, setProgressLoading] = useState(true);

  useEffect(() => {
    if (!loading && !user) navigate('/login');
  }, [loading, user, navigate]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    Promise.all([
      request('/api/progress').catch(() => []),
      request('/api/curriculum/legacy').catch(() => []),
    ])
      .then(([rows, catalog]) => {
        if (!active) return;
        const map = {};
        (rows || []).forEach((r) => { map[r.lab_id] = r; });
        setProgressByLab(map);
        const lessonMap = {};
        (catalog || []).forEach((lab) => { lessonMap[lab.id] = lab.lessons || []; });
        setLessonsByLab(lessonMap);
      })
      .finally(() => { if (active) setProgressLoading(false); });
    return () => { active = false; };
  }, [user]);

  if (loading || !user) return null;

  const isPrivileged = user.role === 'teacher' || user.role === 'admin';
  const labStates = LABS.map((lab) => {
    const p = progressByLab[lab.id];
    const done = Boolean(p?.completed_at);
    const previousLab = LABS.find((item) => item.id === lab.id - 1);
    const previousDone = previousLab ? Boolean(progressByLab[previousLab.id]?.completed_at) : true;
    const isLocked = !done && !isPrivileged && lab.id > 0 && !previousDone;

    let percent = 0;
    if (done) {
      percent = 100;
    } else if (!isLocked) {
      const lessons = lessonsByLab[lab.id] || [];
      let completedLessonsCount = 0;
      if (lab.id === 0) {
        if (p?.video_watched || p?.lessons?.['overview']?.completed) completedLessonsCount++;
        if (p?.doc_viewed || p?.lessons?.['document']?.completed) completedLessonsCount++;
        if (p?.lessons?.['components']?.completed) completedLessonsCount++;
      } else {
        completedLessonsCount = lessons.filter((l) => Boolean(p?.lessons?.[l.id]?.completed)).length;
      }
      percent = lessons.length > 0 ? Math.round((completedLessonsCount / lessons.length) * 100) : 0;
    }

    const status = done ? 'completed' : isLocked ? 'locked' : 'in-progress';
    const label = done ? 'Đã hoàn thành' : isLocked ? 'Chưa mở' : percent === 0 ? 'Chưa bắt đầu' : `Đang học (${percent}%)`;
    return { lab, done, isLocked, percent, status, label };
  });

  const completedCount = labStates.filter((s) => s.done).length;
  const nextLab = (labStates.find((s) => !s.done && !s.isLocked) || labStates[0])?.lab;

  return (
    <div className="pf-shell profile-page">
      <Header inline />
      <div className="pf-container">
        <ProfilePassportHero
          user={user}
          completedCount={completedCount}
          nextLab={nextLab}
          onContinue={(lab) => navigate(`/${lab.slug}`)}
        />

        <div className="pf-bento">
          <div className="pf-bento-main">
            <LearningProgressSection
              labStates={labStates}
              completedCount={completedCount}
              loading={progressLoading}
            />
          </div>
          <div className="pf-bento-side">
            <DeviceManager />
            <ChangePasswordForm />
          </div>
        </div>
      </div>
    </div>
  );
}
