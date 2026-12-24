import { useEffect, useState } from 'react';
import { request } from '../../contexts/auth-api';

export default function DeviceManager() {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [newSecret, setNewSecret] = useState(null);

  function loadDevices() {
    setLoading(true);
    request('/api/devices')
      .then(setDevices)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(loadDevices, []);

  async function handleCreate(e) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setError('');
    try {
      const res = await request('/api/devices/register', {
        method: 'POST',
        body: JSON.stringify({ device_name: newName.trim() }),
      });
      setNewSecret(res);
      setNewName('');
      loadDevices();
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(deviceUid) {
    if (!confirm(`Xoá thiết bị ${deviceUid}? Hành động này không thể hoàn tác.`)) return;
    try {
      await request(`/api/devices/${deviceUid}`, { method: 'DELETE' });
      setDevices((prev) => prev.filter((d) => d.device_uid !== deviceUid));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="pf-panel" aria-labelledby="pf-devices-heading">
      <div className="pf-panel-head">
        <div>
          <span className="pf-panel-kicker">PHẦN CỨNG &amp; MQTT</span>
          <h2 id="pf-devices-heading">Quản lý thiết bị</h2>
        </div>
        <span className="pf-count-chip">{devices.length} thiết bị</span>
      </div>

      {error && <div className="pf-alert pf-alert--error" role="alert">⚠ {error}</div>}

      {newSecret && (
        <div className="pf-secret-vault" role="status">
          <div className="pf-secret-title">Đã tạo thiết bị “{newSecret.device_name}”</div>
          <div className="pf-secret-code">
            <div><span>UID</span><strong>{newSecret.device_uid}</strong></div>
            <div><span>MQTT</span><strong>{newSecret.mqtt_username}</strong></div>
            <div><span>Secret</span><strong>{newSecret.device_secret}</strong></div>
          </div>
          <p className="pf-secret-note">Lưu lại secret này ngay — sẽ không hiển thị lại lần sau.</p>
        </div>
      )}

      <form onSubmit={handleCreate} className="pf-device-form">
        <input
          type="text"
          placeholder="Tên thiết bị mới (vd: CubeSat của tôi)"
          aria-label="Tên thiết bị mới"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <button type="submit" className="pf-primary-btn" disabled={creating}>
          {creating ? 'Đang tạo...' : (
            <>
              <svg className="pf-plus-icon" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <path d="M7 2.5v9M2.5 7h9" />
              </svg>
              <span>Thêm</span>
            </>
          )}
        </button>
      </form>

      {loading ? (
        <div className="pf-empty-note">Đang tải danh sách thiết bị...</div>
      ) : devices.length === 0 ? (
        <div className="pf-empty-box">Bạn chưa có thiết bị nào. Đăng ký thiết bị CubeSat đầu tiên ở phía trên.</div>
      ) : (
        <div className="pf-device-list">
          {devices.map((d) => (
            <div key={d.device_uid} className="pf-device-row">
              <div className="pf-device-info">
                <div className="pf-device-name">{d.device_name}</div>
                <div className="pf-device-uid">{d.device_uid}</div>
              </div>
              <div className="pf-device-actions">
                <span className={`pf-device-status is-${d.status || 'offline'}`}>
                  <span className="pf-device-dot" aria-hidden="true" />
                  {d.status || 'offline'}
                </span>
                <button type="button" className="pf-ghost-danger" onClick={() => handleDelete(d.device_uid)}>
                  Xoá
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
