import { useState } from 'react';
import { request, useAuth } from '../contexts/auth-api';
import { ActionMenu, Notice, Pagination } from '../components/classes/LmsCommon';
import MissionSelect from '../components/classes/MissionSelect';
import { useLmsResource } from '../components/classes/use-lms-resource';
import ConfirmDialog from '../components/classes/ConfirmDialog';
import OrbitalGraticule from '../components/common/OrbitalGraticule';
import { usePageTitle } from '../utils/page-title';

const roleLabels = { admin: 'Quản trị viên', teacher: 'Giảng viên', user: 'Người dùng' };

function confirmMessage(pending) {
  if (pending.remove) return 'Tài khoản sẽ đăng xuất ngay, không đăng nhập lại được và bị gỡ khỏi mọi lớp. Dữ liệu học tập vẫn được giữ lại và email này không thể đăng ký mới. Không thể hoàn tác trên giao diện.';
  if (pending.resetLink) return 'Liên kết đặt lại chỉ dùng một lần và tự hết hạn sau ít phút. Yêu cầu chờ hiện tại sẽ được xử lý.';
  if (pending.reset) return 'Mật khẩu hiện tại sẽ ngừng hoạt động ngay. Mật khẩu tạm chỉ hiển thị một lần.';
  return 'Quyền truy cập sẽ được cập nhật ngay với các phiên đang đăng nhập.';
}

export default function AdminUsersPage() {
  usePageTitle('Quản lý tài khoản');
  const { user: currentUser } = useAuth();
  const [filters, setFilters] = useState({ search: '', role: '', status: '', pending_reset: '' });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState({});
  const [issued, setIssued] = useState(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const query = new URLSearchParams({ page: String(page), ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) });
  const { data, loading, error, reload } = useLmsResource(`/api/admin/users?${query}`);
  const filter = (key, value) => { setFilters(current => ({ ...current, [key]: value })); setPage(1); setPending(null); };

  function copyIssued() {
    const text = issued.kind === 'link' ? issued.reset_url : issued.temporary_password;
    navigator.clipboard?.writeText(text).then(() => { setCopied(true); setCopyError(false); }, () => setCopyError(true));
  }

  async function save() {
    setBusy(true); setNotice({}); setIssued(null);
    try {
      if (pending.resetLink) {
        const res = await request(`/api/admin/users/${pending.user.id}/reset-link`, { method: 'POST' });
        setIssued({ kind: 'link', ...res }); setCopied(false); setCopyError(false);
        setPending(null);
        reload();
        return;
      }
      if (pending.remove) {
        await request(`/api/admin/users/${pending.user.id}`, { method: 'DELETE' });
        setNotice({ message: `Đã xóa tài khoản ${pending.user.email}.` });
        setPending(null);
        reload();
        return;
      }
      if (pending.reset) {
        const res = await request(`/api/admin/users/${pending.user.id}/reset-password`, { method: 'POST' });
        setIssued({ kind: 'password', ...res }); setCopied(false); setCopyError(false);
        setPending(null);
        reload();
        return;
      }
      await request('/api/admin/users', { method: 'PATCH', body: JSON.stringify({ user_id: pending.user.id, ...pending.change }) });
      setNotice({ message: `Đã cập nhật tài khoản ${pending.user.email}.` }); setPending(null); reload();
    } catch (failure) { setNotice({ error: failure.message }); }
    finally { setBusy(false); }
  }

  return (
    <div className="mc-page">
      <header className="mc-hero">
        <OrbitalGraticule />
        <div className="mc-hero-copy">
          <span className="pf-callsign">CUBESAT // QUẢN LÝ TÀI KHOẢN</span>
          <h1>Quản lý tài khoản</h1>
          <p>Phân quyền giảng viên, kiểm soát trạng thái truy cập và cấp lại mật khẩu an toàn.</p>
        </div>
        <div className="mc-hero-actions">
          {data && (
            <div className="mc-hero-stat">
              <strong>{data.total}</strong>
              <span>Tài khoản</span>
            </div>
          )}
          <button type="button" className="pf-hero-cta" onClick={reload}>Tải lại</button>
        </div>
      </header>

      <section className="pf-panel mc-filter-panel">
        <div className="pf-panel-head mc-panel-head--tight">
          <div>
            <span className="pf-panel-kicker">BỘ LỌC TÌM KIẾM</span>
            <h2>Tra cứu người dùng</h2>
          </div>
        </div>
        <form className="mc-filter-grid" onSubmit={event => { event.preventDefault(); filter('search', search.trim()); }}>
          <label>
            <span>Tìm tài khoản</span>
            <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Tên hoặc email" maxLength={200} />
          </label>
          <label>
            <span>Vai trò</span>
            <MissionSelect
              value={filters.role}
              onChange={value => filter('role', value)}
              options={[
                { value: '', label: 'Tất cả vai trò' },
                { value: 'admin', label: 'Quản trị viên', tone: 'admin' },
                { value: 'teacher', label: 'Giảng viên', tone: 'draft' },
                { value: 'user', label: 'Người dùng' },
              ]}
            />
          </label>
          <label>
            <span>Trạng thái</span>
            <MissionSelect
              value={filters.status}
              onChange={value => filter('status', value)}
              options={[
                { value: '', label: 'Tất cả trạng thái' },
                { value: 'active', label: 'Hoạt động', tone: 'active' },
                { value: 'locked', label: 'Đã khóa', tone: 'locked' },
              ]}
            />
          </label>
          <label>
            <span>Cấp lại mật khẩu</span>
            <MissionSelect
              value={filters.pending_reset}
              onChange={value => filter('pending_reset', value)}
              options={[
                { value: '', label: 'Tất cả' },
                { value: 'true', label: 'Đang chờ cấp lại', tone: 'draft' },
              ]}
            />
          </label>
          <button type="submit" className="pf-primary-btn">Tìm kiếm</button>
        </form>
      </section>

      <Notice {...notice} />

      {pending && (
        <ConfirmDialog
          tone={pending.remove || pending.change?.status === 'locked' ? 'danger' : 'info'}
          icon={pending.change?.status === 'locked' ? 'lock' : ''}
          title={`${pending.label} tài khoản ${pending.user.email}?`}
          message={confirmMessage(pending)}
          confirmLabel={pending.remove ? 'Xóa tài khoản' : pending.change?.status === 'locked' ? 'Khóa tài khoản' : 'Xác nhận'}
          onConfirm={() => { if (!busy) save(); }}
          onCancel={() => { if (!busy) setPending(null); }}
        />
      )}

      {issued && (
        <ConfirmDialog
          wide
          locked
          showClose
          tone="info"
          title={issued.kind === 'link' ? 'Liên kết đặt lại mật khẩu' : 'Mật khẩu tạm'}
          message={issued.kind === 'link'
            ? (issued.email_sent ? `Đã gửi email đặt lại mật khẩu tới ${issued.email}. Liên kết dự phòng:` : `Liên kết dùng một lần cho ${issued.email}:`)
            : `Mật khẩu tạm của ${issued.email}:`}
          confirmLabel={copied ? 'Đã sao chép' : issued.kind === 'link' ? 'Sao chép liên kết' : 'Sao chép'}
          cancelLabel={null}
          onConfirm={copyIssued}
          onCancel={() => setIssued(null)}
        >
          <code className="confirm-code">{issued.kind === 'link' ? issued.reset_url : issued.temporary_password}</code>
          <p className="confirm-note">{issued.kind === 'link'
            ? (issued.email_sent
              ? `Người dùng mở thư (kể cả mục Thư rác) để tự đặt mật khẩu mới trước ${new Date(issued.expires_at).toLocaleString('vi-VN')}. Chỉ gửi thủ công liên kết trên nếu họ không nhận được thư; liên kết chỉ dùng được 1 lần và không hiển thị lại.`
              : `Gửi riêng liên kết này cho người dùng để tự đặt mật khẩu mới (hết hạn lúc ${new Date(issued.expires_at).toLocaleString('vi-VN')}). Liên kết chỉ dùng được 1 lần và không hiển thị lại.`)
            : 'Gửi riêng cho người dùng và nhắc họ đổi mật khẩu trong trang Hồ sơ sau khi đăng nhập. Mật khẩu này sẽ không hiển thị lại.'}</p>
          {copyError && <p className="confirm-note" role="alert">Không sao chép được. Hãy chọn và sao chép thủ công.</p>}
        </ConfirmDialog>
      )}

      {loading ? (
        <div className="pf-panel"><p className="pf-empty-note" role="status">Đang tải tài khoản…</p></div>
      ) : error ? (
        <div className="pf-panel"><Notice error={error} /><button type="button" className="pf-primary-btn" onClick={reload}>Thử lại</button></div>
      ) : (
        <section className="pf-panel">
          <div className="pf-panel-head">
            <div>
              <span className="pf-panel-kicker">DANH SÁCH TÀI KHOẢN</span>
              <h2>Tài khoản hệ thống</h2>
            </div>
            <span className="pf-count-chip">{data.total} tài khoản</span>
          </div>

          <div className="mc-table-wrap admin-users-table">
            <table>
              <caption className="sr-only">Danh sách tài khoản</caption>
              <thead><tr><th>Người dùng</th><th>Vai trò</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
              <tbody>
                {data.items.map(user => (
                  <tr key={user.id}>
                    <td>
                      <div className="mc-user-cell">
                        <span className="mc-user-avatar" aria-hidden="true">{(user.full_name || user.email || '?')[0].toUpperCase()}</span>
                        <div className="mc-user-meta">
                          <strong>{user.full_name || 'Chưa có tên'}</strong>
                          <span className="mc-table-sub">{user.email}</span>
                          {user.pending_password_reset && <span className="admin-reset-badge">Đang chờ cấp lại mật khẩu</span>}
                        </div>
                      </div>
                    </td>
                    <td data-label="Vai trò"><span className={`mc-role-pill is-${user.role}`}>{roleLabels[user.role]}</span></td>
                    <td data-label="Trạng thái"><span className={`mc-pill is-${user.status}`}>{user.status === 'active' ? 'Hoạt động' : 'Đã khóa'}</span></td>
                    <td data-label="Thao tác">
                      <div className="lms-actions">
                        {user.id === currentUser?.id && <span className="mc-table-sub">Tài khoản của bạn</span>}
                        {user.role === 'admin' && user.id !== currentUser?.id && <span className="mc-table-sub">Tài khoản quản trị</span>}
                        {user.role !== 'admin' && (
                          <button
                            type="button"
                            className="mc-action-btn"
                            disabled={busy}
                            onClick={() => { setNotice({}); setPending({ user, change: { role: user.role === 'teacher' ? 'user' : 'teacher' }, label: user.role === 'teacher' ? 'Thu hồi quyền giảng viên của' : 'Cấp quyền giảng viên cho' }); }}
                          >
                            {user.role === 'teacher' ? 'Thu hồi quyền GV' : 'Cấp quyền GV'}
                          </button>
                        )}
                        {/* Nobody can lock themselves out: the own row has no lock action (the server refuses it too). */}
                        {user.id !== currentUser?.id && (
                          <ActionMenu
                            label={`Thao tác khác cho ${user.email}`}
                            disabled={busy}
                            items={[
                              { label: user.status === 'active' ? 'Khóa tài khoản' : 'Mở khóa tài khoản', onSelect: () => { setNotice({}); setPending({ user, change: { status: user.status === 'active' ? 'locked' : 'active' }, label: user.status === 'active' ? 'Khóa' : 'Mở khóa' }); } },
                              user.role !== 'admin' && { label: 'Cấp link đặt lại mật khẩu', onSelect: () => { setNotice({}); setIssued(null); setPending({ user, resetLink: true, label: 'Cấp link đặt lại mật khẩu cho' }); } },
                              user.role !== 'admin' && { label: 'Cấp mật khẩu tạm', onSelect: () => { setNotice({}); setIssued(null); setPending({ user, reset: true, label: 'Cấp mật khẩu tạm cho' }); } },
                              user.role !== 'admin' && { label: 'Xóa tài khoản', danger: true, onSelect: () => { setNotice({}); setIssued(null); setPending({ user, remove: true, label: 'Xóa' }); } },
                            ]}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.items.length && <div className="pf-empty-box">Không có tài khoản phù hợp. Hãy thử tên, email hoặc bộ lọc khác.</div>}
          <Pagination page={page} total={data.total} onChange={setPage} disabled={busy} />
        </section>
      )}
    </div>
  );
}
