import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { request, useAuth } from '../contexts/auth-api';
import { ClassFields, Notice, Pagination } from '../components/classes/LmsCommon';
import MissionSelect from '../components/classes/MissionSelect';
import { useLmsResource } from '../components/classes/use-lms-resource';
import OrbitalGraticule from '../components/common/OrbitalGraticule';
import EmptyState from '../components/common/EmptyState';
import { usePageTitle } from '../utils/page-title';
import LoadError from '../components/common/LoadError';

const statusLabels = { draft: 'Bản nháp', active: 'Đang mở', archived: 'Đã lưu trữ' };

function TeacherPicker({ value, onChange }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const { data, loading, error } = useLmsResource(`/api/admin/users?role=teacher&status=active&search=${encodeURIComponent(query)}`);
  const teacherOptions = (data?.items || []).map(user => ({
    value: String(user.id),
    label: user.full_name || user.email,
    sub: user.email,
    avatar: (user.full_name || user.email || '?')[0].toUpperCase(),
  }));
  return <div className="lms-teacher-picker">
    <label>Tìm giảng viên<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Tên hoặc email giảng viên" /></label>
    <button type="button" className="mc-ghost-btn" onClick={() => { setQuery(search); onChange(''); }}>Tìm giảng viên</button>
    <label>Giảng viên phụ trách<MissionSelect required value={value} onChange={onChange} options={teacherOptions} disabled={loading} placeholder={loading ? 'Đang tải…' : 'Chọn giảng viên'} /></label>
    <Notice error={error} />
    {data?.total > 20 && <p>Đang hiển thị 20 kết quả. Nhập email để tìm đúng giảng viên.</p>}
  </div>;
}

export default function ClassesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canCreate = ['admin', 'teacher'].includes(user.role);
  usePageTitle(canCreate ? 'Lớp học' : 'Lớp của tôi');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ code: '', name: '', description: '', term: '', status: 'draft' });
  const [teacher, setTeacher] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const { data, error, errorInfo, loading, reload } = useLmsResource(`/api/classes?page=${page}`);

  async function create(event) {
    event.preventDefault(); setBusy(true); setFailure('');
    try {
      const created = await request('/api/classes', { method: 'POST', body: JSON.stringify({ ...form, ...(user.role === 'admin' ? { teacher_id: Number(teacher) } : {}) }) });
      navigate(`/classes/${created.id}`);
    } catch (err) { setFailure(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="mc-page">
      <header className="mc-hero">
        <OrbitalGraticule />
        <div className="mc-hero-copy">
          <span className="pf-callsign">{canCreate ? 'CUBESAT // QUẢN LÝ LỚP HỌC' : 'CUBESAT // LỚP HỌC CỦA TÔI'}</span>
          <h1>{canCreate ? 'Lớp học' : 'Lớp của tôi'}</h1>
          <p>{canCreate ? 'Quản lý lớp phụ trách, theo dõi sĩ số và tiến độ thực hành của sinh viên.' : 'Các lớp bạn đang tham gia và thông tin lộ trình từ giảng viên.'}</p>
        </div>
        <div className="mc-hero-actions">
          {data && (
            <div className="mc-hero-stat">
              <strong>{data.total}</strong>
              <span>Lớp học</span>
            </div>
          )}
          {canCreate && (
            <button type="button" className="pf-hero-cta" onClick={() => setCreating(!creating)}>
              {creating ? 'Đóng biểu mẫu' : (
                <>
                  <svg className="pf-plus-icon" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                    <path d="M7 2.5v9M2.5 7h9" />
                  </svg>
                  <span>Tạo lớp học</span>
                </>
              )}
            </button>
          )}
        </div>
      </header>

      {creating && (
        <form className="pf-panel mc-form-panel" onSubmit={create}>
          <div className="pf-panel-head">
            <div>
              <span className="pf-panel-kicker">KHỞI TẠO LỚP MỚI</span>
              <h2>Tạo lớp học</h2>
            </div>
          </div>
          <ClassFields value={form} onChange={setForm} creating />
          {user.role === 'admin' && <TeacherPicker value={teacher} onChange={setTeacher} />}
          <Notice error={failure} />
          <div className="mc-form-actions">
            <button type="submit" className="pf-primary-btn" disabled={busy}>{busy ? 'Đang tạo…' : 'Tạo lớp'}</button>
            <button type="button" className="mc-ghost-btn" disabled={busy} onClick={() => setCreating(false)}>Hủy</button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="pf-panel"><p className="pf-empty-note" role="status">Đang tải lớp học…</p></div>
      ) : error ? (
        <LoadError error={error} info={errorInfo} onRetry={reload} home="/" homeLabel="Về trang chủ" />
      ) : (
        <>
          {!data.items.length ? (
            <div className="pf-panel">
              <EmptyState
                icon="class"
                title={canCreate ? 'Chưa có lớp học' : 'Bạn chưa tham gia lớp nào'}
                text={canCreate ? 'Tạo lớp đầu tiên để thêm sinh viên đã đăng ký tài khoản.' : 'Gửi email tài khoản của bạn cho giảng viên để được thêm vào lớp.'}
              />
            </div>
          ) : (
            <div className="mc-class-grid">
              {data.items.map(item => (
                <article key={item.id} className={`mc-class-card is-${item.status}`}>
                  <div className="mc-class-top">
                    <span className="mc-class-code">{item.code}{item.term ? ` · ${item.term}` : ''}</span>
                    <span className={`mc-pill is-${item.status}`}>{statusLabels[item.status]}</span>
                  </div>
                  <div className="mc-class-body">
                    <h2><Link className="mc-class-link" to={`/classes/${item.id}`}>{item.name}</Link></h2>
                    <p>{item.description || 'Chưa có mô tả lớp.'}</p>
                  </div>
                  <div className="mc-class-foot">
                    {item.student_count != null ? (
                      <dl className="mc-class-stats">
                        <div><dt>Sĩ số</dt><dd>{item.student_count} SV</dd></div>
                        <div><dt>Tiến độ TB</dt><dd>{item.average_percent == null ? '—' : `${Math.round(item.average_percent)}%`}</dd></div>
                      </dl>
                    ) : <span />}
                    <Link className="mc-class-cta" to={`/classes/${item.id}`}>
                      <span>{item.can_manage ? 'Quản lý lớp' : 'Xem lớp'}</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
          <Pagination page={page} total={data.total} onChange={setPage} />
        </>
      )}
    </div>
  );
}
