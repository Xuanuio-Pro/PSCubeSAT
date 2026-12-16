import { useState } from 'react';
import { Link } from 'react-router-dom';
import { request } from '../contexts/auth-api';
import { Notice, Pagination } from '../components/classes/LmsCommon';
import { useLmsResource } from '../components/classes/use-lms-resource';
import OrbitalGraticule from '../components/common/OrbitalGraticule';
import { usePageTitle } from '../utils/page-title';
import LoadError from '../components/common/LoadError';

const roles = { admin: 'Quản trị viên', teacher: 'Giảng viên', user: 'Người dùng' };
const statuses = { active: 'Đang mở', draft: 'Bản nháp', archived: 'Đã lưu trữ' };
const modes = {
  enabled: 'Bật — học theo lớp',
  read_only: 'Tạm dừng — chỉ xem',
  off: 'Tắt — học như trước',
};
const percent = value => value === null ? '—' : `${Math.round(value * 100)}%`;

function ClassModes() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLmsResource(`/api/classes?page=${page}&page_size=20`);
  const [pending, setPending] = useState(null);
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState({});
  const [busy, setBusy] = useState(false);

  async function save(event) {
    event.preventDefault(); setBusy(true); setNotice({});
    try {
      await request(`/api/admin/classes/${pending.classroom.id}/lms-mode`, { method: 'PATCH', body: JSON.stringify({ lms_mode: pending.mode, reason }) });
      setNotice({ message: `Đã chuyển lớp ${pending.classroom.code} sang “${modes[pending.mode]}”.` }); setPending(null); setReason(''); reload();
    } catch (failure) { setNotice({ error: failure.message }); }
    finally { setBusy(false); }
  }

  return (
    <section className="pf-panel">
      <div className="pf-panel-head">
        <div>
          <span className="pf-panel-kicker">CHẾ ĐỘ THÍ ĐIỂM</span>
          <h2>Chế độ học theo lớp (thí điểm)</h2>
        </div>
      </div>
      <p className="mc-panel-sub">Chọn cách từng lớp dùng hệ thống mới. Đổi chế độ luôn hỏi lại và cần ghi lý do.</p>
      <ul className="mc-mode-help">
        <li><strong>Bật:</strong> sinh viên học theo lộ trình, tiến độ và Lab Test của lớp.</li>
        <li><strong>Tạm dừng:</strong> giữ nguyên dữ liệu và kết quả, nhưng không ai làm bài hay nộp bài được; sinh viên chỉ xem lại và học nội dung trải nghiệm. Dùng khi cần dừng khẩn cấp.</li>
        <li><strong>Tắt:</strong> sinh viên của lớp quay về cách học trước đây (các trang Lab cũ).</li>
      </ul>
      <Notice {...notice} />{error && <Notice error={error} />}
      {loading ? (
        <p className="pf-empty-note" role="status">Đang tải danh sách lớp…</p>
      ) : data && (
        <>
          <div className="mc-table-wrap">
            <table>
              <caption className="sr-only">Chế độ học theo lớp</caption>
              <thead><tr><th>Lớp</th><th>Trạng thái</th><th>Chế độ</th></tr></thead>
              <tbody>
                {data.items.map(item => (
                  <tr key={item.id}>
                    <td>
                      <Link className="mc-table-link" to={`/classes/${item.id}`}><strong>{item.name}</strong></Link>
                      <span className="mc-table-sub">{item.code}</span>
                    </td>
                    <td><span className={`mc-pill is-${item.status}`}>{statuses[item.status]}</span></td>
                    <td>
                      <label className="sr-only" htmlFor={`mode-${item.id}`}>Chế độ lớp {item.code}</label>
                      <select
                        id={`mode-${item.id}`}
                        className="mc-select"
                        value={pending?.classroom.id === item.id ? pending.mode : item.lms_mode}
                        onChange={event => setPending(event.target.value === item.lms_mode ? null : { classroom: item, mode: event.target.value })}
                      >
                        {Object.entries(modes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} total={data.total} onChange={next => { setPage(next); setPending(null); }} disabled={busy} />
        </>
      )}
      {pending && (
        <form className="mc-confirm-box" onSubmit={save}>
          <p>Chuyển lớp <strong>{pending.classroom.code}</strong> từ “{modes[pending.classroom.lms_mode]}” sang “{modes[pending.mode]}”? Thay đổi có hiệu lực ngay với mọi phiên đang mở.</p>
          <label className="mc-confirm-label">
            <span>Lý do (lưu nhật ký)</span>
            <textarea required minLength={5} maxLength={1000} rows={2} value={reason} onChange={event => setReason(event.target.value)} />
          </label>
          <div className="mc-form-actions">
            <button type="submit" className="pf-primary-btn" disabled={busy}>Xác nhận</button>
            <button type="button" className="mc-ghost-btn" disabled={busy} onClick={() => setPending(null)}>Hủy</button>
          </div>
        </form>
      )}
    </section>
  );
}

export default function AdminDashboardPage() {
  usePageTitle('Tổng quan');
  const { data, error, errorInfo, loading, reload } = useLmsResource('/api/admin/dashboard');

  if (loading) {
    return (
      <div className="mc-page">
        <div className="pf-panel"><p className="pf-empty-note" role="status">Đang tổng hợp số liệu…</p></div>
      </div>
    );
  }
  if (error) return <LoadError error={error} info={errorInfo} onRetry={reload} home="/admin/users" homeLabel="Về quản lý tài khoản" />;

  const total = Object.values(data.users).reduce((sum, item) => sum + Object.values(item).reduce((a, b) => a + b, 0), 0);

  return (
    <div className="mc-page">
      <header className="mc-hero">
        <OrbitalGraticule />
        <div className="mc-hero-copy">
          <span className="pf-callsign">CUBESAT // TỔNG QUAN HỆ THỐNG</span>
          <h1>Tổng quan hệ thống</h1>
        </div>
        <div className="mc-hero-actions">
          <button type="button" className="pf-hero-cta" onClick={reload}>Cập nhật số liệu</button>
        </div>
      </header>

      <div className="mc-kpi-grid">
        <article className="mc-kpi-card">
          <span className="pf-panel-kicker">TÀI KHOẢN</span>
          <strong>{total}</strong>
          <small>Tổng số người dùng</small>
        </article>
        <article className="mc-kpi-card">
          <span className="pf-panel-kicker">LỚP ĐANG MỞ</span>
          <strong>{data.classes.by_status.active}</strong>
          <small>Học theo lớp</small>
        </article>
        <article className="mc-kpi-card">
          <span className="pf-panel-kicker">HOẠT ĐỘNG 7 NGÀY</span>
          <strong>{data.active_students.last_7_days}</strong>
          <small>SV hoạt động gần đây</small>
        </article>
        <article className="mc-kpi-card">
          <span className="pf-panel-kicker">HOẠT ĐỘNG 30 NGÀY</span>
          <strong>{data.active_students.last_30_days}</strong>
          <small>SV hoạt động trong tháng</small>
        </article>
      </div>

      <div className="mc-dash-grid">
        <section className="pf-panel">
          <div className="pf-panel-head">
            <div>
              <span className="pf-panel-kicker">PHÂN BỔ VAI TRÒ</span>
              <h2>Tài khoản theo vai trò</h2>
            </div>
          </div>
          <div className="mc-table-wrap">
            <table>
              <caption className="sr-only">Thống kê số lượng tài khoản theo vai trò và trạng thái</caption>
              <thead><tr><th>Vai trò</th><th>Đang hoạt động</th><th>Đã khóa</th></tr></thead>
              <tbody>
                {Object.entries(roles).map(([key, label]) => (
                  <tr key={key}>
                    <td><strong>{label}</strong></td>
                    <td><span className="mc-num-pill is-active">{data.users[key]?.active || 0}</span></td>
                    <td><span className="mc-num-pill is-locked">{data.users[key]?.locked || 0}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="pf-panel">
          <div className="pf-panel-head">
            <div>
              <span className="pf-panel-kicker">TIẾN ĐỘ &amp; LAB TEST</span>
              <h2>Hoàn thành và Lab Test theo lab</h2>
            </div>
          </div>
          <p className="mc-panel-sub">{data.definitions.completion_rate} {data.definitions.average_best_score}</p>
          {!data.labs.length ? (
            <div className="pf-empty-box">Chưa có lớp đang mở với chương trình đã xuất bản.</div>
          ) : (
            <div className="mc-table-wrap">
              <table>
                <caption className="sr-only">Tỷ lệ hoàn thành và điểm trung bình Lab Test theo từng lab</caption>
                <thead><tr><th>Lab</th><th>Tỷ lệ hoàn thành</th><th>SV đạt / SV có lab</th><th>Điểm Lab Test TB</th><th>SV đã thi</th></tr></thead>
                <tbody>
                  {data.labs.map(lab => {
                    const rate = lab.completion_rate === null ? 0 : Math.round(lab.completion_rate * 100);
                    return (
                      <tr key={lab.id}>
                        <td><span className="pf-lab-code">LAB 0{lab.id}</span></td>
                        <td>
                          <div className="mc-rate-cell">
                            <strong>{percent(lab.completion_rate)}</strong>
                            <span className="pf-lab-mini-bar" aria-hidden="true"><span style={{ width: `${rate}%` }} /></span>
                          </div>
                        </td>
                        <td>{lab.completed_students}/{lab.eligible_students}</td>
                        <td><strong>{lab.average_best_score === null ? '—' : `${lab.average_best_score}/5`}</strong></td>
                        <td>{lab.scored_students}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <ClassModes />
    </div>
  );
}
