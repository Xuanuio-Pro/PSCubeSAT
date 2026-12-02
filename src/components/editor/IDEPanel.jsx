import { useEffect, useRef, useState, useCallback, useId } from 'react';
import BlocklyEditor from './BlocklyEditor';
import MonacoEditor from './MonacoEditor';
import CloudCompiler from '../serial/CloudCompiler';
import WebFlasher from '../serial/WebFlasher';
import { sourceKey, loadDraft, downloadFile, DEFAULT_ARDUINO_CODE } from './project-files.js';
import { cppToWorkspace } from './cpp-to-blockly.js';
import { isBlankSketch } from './sample-code.js';
import notificationIcon from '../../assets/lab-ui/icon-notification-outline.svg';

function restoreDocument(labId, exerciseId, storageScope) {
  try {
    const saved = JSON.parse(loadDraft(sourceKey, labId, exerciseId, storageScope) || 'null');
    if (saved?.version === 2 && typeof saved.code === 'string') return { text: saved.code, origin: 'cpp', legacyManualCode: saved.legacyManualCode || '' };
    if (saved?.mode === 'manual' && typeof saved.manualCode === 'string') return { text: saved.manualCode, origin: 'cpp', legacyManualCode: '' };
    return { text: null, origin: 'blocks', legacyManualCode: saved?.manualCode || '' };
  } catch { return { text: null, origin: 'blocks', legacyManualCode: '' }; }
}

// Icon toàn màn hình (nét #094174 như bộ Hicon Outline); exit = bốn góc quay vào trong.
function FullscreenIcon({ exit = false }) {
  const d = exit
    ? 'M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4M15 4v3.5A1.5 1.5 0 0 0 16.5 9H20M9 20v-3.5A1.5 1.5 0 0 0 7.5 15H4M15 20v-3.5a1.5 1.5 0 0 1 1.5-1.5H20'
    : 'M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M20 9V5.5A1.5 1.5 0 0 0 18.5 4H15M4 15v3.5A1.5 1.5 0 0 0 5.5 20H9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15';
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#094174" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

// loadSample: optional () => Promise<string>; when given, an untouched editor offers "Bắt đầu từ mã mẫu?".
export default function IDEPanel({ labId, exerciseId = '', storageScope = '', legacyFallback = false, setCode, variant = 'default', showToolbar = true, loadSample = undefined }) {
  return <LabIDE key={`${labId}:${exerciseId}:${storageScope}`} {...{ labId, exerciseId, storageScope, legacyFallback, setCode, variant, showToolbar, loadSample }} />;
}

function LabIDE({ labId, exerciseId, storageScope, legacyFallback, setCode, variant, showToolbar, loadSample }) {
  const [document, setDocument] = useState(() => restoreDocument(labId, exerciseId, storageScope));
  const [tab, setTab] = useState('cpp');
  const [generated, setGenerated] = useState({ code: '', issues: [] });
  const [sync, setSync] = useState({ status: 'pending', error: '' });
  const [workspaceUpdate, setWorkspaceUpdate] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [message, setMessage] = useState('');
  const [sample, setSample] = useState({ dismissed: false, busy: false, error: '' });
  const [notifyOpen, setNotifyOpen] = useState(false);
  const expandButtonRef = useRef(null);
  const notifyRef = useRef(null);
  const notifyButtonRef = useRef(null);
  const lastGeneratedCode = useRef(null);
  const id = useId();
  const fileStem = exerciseId || `cubesat-lab${labId}`;
  const onGenerated = useCallback((result, reason = 'blocks') => {
    const unchanged = lastGeneratedCode.current === result.code;
    lastGeneratedCode.current = result.code;
    setGenerated(result);
    if (reason === 'cpp') {
      setWorkspaceUpdate(null);
      setSync({ status: 'synced', error: '' });
      return;
    }
    if (reason === 'blocks') setWorkspaceUpdate(null);
    // Layout, comments and collapse events must not replace the student's
    // formatting or resynchronize C++ when the generated program is unchanged.
    if (reason === 'blocks' && unchanged) return;
    setDocument(current => reason === 'load' && current.origin === 'cpp'
      ? current : { ...current, text: result.code, origin: 'blocks' });
  }, []);

  useEffect(() => {
    if (document.origin !== 'cpp' || document.text === null) return;
    const timer = setTimeout(() => {
      try {
        const state = cppToWorkspace(document.text, labId);
        setWorkspaceUpdate({ state });
      } catch (error) {
        setSync({ status: 'error', error: error.message });
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [document.text, document.origin, labId]);

  const pendingCpp = document.origin === 'cpp' && sync.status !== 'synced';
  const effectiveCode = pendingCpp ? '' : document.text || '';
  useEffect(() => { setCode(effectiveCode); }, [effectiveCode, setCode]);
  useEffect(() => {
    if (document.text === null) return;
    try { localStorage.setItem(sourceKey(labId, exerciseId, storageScope), JSON.stringify({ version: 2, code: document.text, legacyManualCode: document.legacyManualCode })); }
    catch { setMessage('Không lưu được mã C++ trên máy. Hãy tải file .ino để giữ lại.'); }
  }, [document.text, document.legacyManualCode, labId, exerciseId, storageScope]);
  useEffect(() => {
    if (!expanded) return;
    const listener = event => {
      if (event.key === 'Escape') { setExpanded(false); expandButtonRef.current?.focus(); }
    };
    window.document.addEventListener('keydown', listener);
    return () => window.document.removeEventListener('keydown', listener);
  }, [expanded]);
  // Bảng thông báo: đóng khi bấm ra ngoài hoặc nhấn Esc (Esc không thu gọn toàn màn hình khi bảng đang mở).
  useEffect(() => {
    if (!notifyOpen) return;
    const onKey = event => {
      if (event.key !== 'Escape') return;
      event.stopImmediatePropagation();
      setNotifyOpen(false); notifyButtonRef.current?.focus();
    };
    const onPointer = event => { if (notifyRef.current && !notifyRef.current.contains(event.target)) setNotifyOpen(false); };
    window.document.addEventListener('keydown', onKey, true);
    window.document.addEventListener('pointerdown', onPointer);
    return () => { window.document.removeEventListener('keydown', onKey, true); window.document.removeEventListener('pointerdown', onPointer); };
  }, [notifyOpen]);

  const editCpp = value => {
    const text = value ?? '';
    if (text === document.text) return;
    setSync({ status: 'pending', error: '' });
    setDocument(current => ({ ...current, text, origin: 'cpp' }));
  };
  // Only offered while the sketch is still the empty starter, so a student's own code is never replaced.
  const offerSample = Boolean(loadSample) && !sample.dismissed && isBlankSketch(document.text);
  const useSample = async () => {
    setSample(current => ({ ...current, busy: true, error: '' }));
    try {
      const code = await loadSample();
      if (!isBlankSketch(document.text)) { setSample({ dismissed: true, busy: false, error: '' }); return; }
      editCpp(code);
      setTab('cpp');
      setSample({ dismissed: true, busy: false, error: '' });
      setMessage('Đã nạp mã mẫu vào editor. Đọc kỹ, chỉnh theo yêu cầu bài rồi mới nạp xuống mạch.');
    } catch (error) {
      setSample(current => ({ ...current, busy: false, error: error.message || 'Không tải được mã mẫu.' }));
    }
  };
  const backupCpp = () => { if (document.text) downloadFile(`${fileStem}-cpp-ban-sao.ino`, document.text, 'text/plain'); };
  const restoreLegacy = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(sourceKey(labId, exerciseId)) || localStorage.getItem(sourceKey(labId)) || 'null');
      const code = saved?.version === 2 ? saved.code : saved?.manualCode;
      if (typeof code !== 'string') throw new Error('Không tìm thấy bản C++ cũ phù hợp.');
      backupCpp(); editCpp(code);
      setMessage('Đã khôi phục C++ cũ vào bài hiện tại. Bản lưu cũ được giữ lại.');
    } catch (error) { setMessage(error.message); }
  };

  const syncText = pendingCpp ? sync.status === 'error' ? 'Chưa đồng bộ' : 'Đang đồng bộ…' : generated.issues.length ? 'Blockly cần sửa lỗi' : 'Đã đồng bộ';
  const syncTone = pendingCpp ? sync.status === 'error' ? 'error' : 'pending' : generated.issues.length ? 'warn' : 'ok';
  // Chấm đỏ trên chuông khi có việc cần người học để ý (mời nạp mã mẫu, thông báo mới, đang/lỗi đồng bộ, lỗi Blockly).
  const attention = offerSample || Boolean(message) || pendingCpp || generated.issues.length > 0;
  const restoreLegacyAvailable = Boolean(storageScope || legacyFallback);

  return <div className={`card ide-panel cube-ide ide-panel--${variant}${expanded ? ' cube-ide--expanded' : ''}`}>
    <div className="cube-ide-header">
      <button type="button" className="cube-icon-btn cube-expand" ref={expandButtonRef} aria-pressed={expanded}
        aria-label={expanded ? 'Thu gọn editor' : 'Mở editor toàn màn hình'} title={expanded ? 'Thu gọn (Esc)' : 'Toàn màn hình'}
        onClick={() => setExpanded(value => !value)}><FullscreenIcon exit={expanded} /></button>
      <div className="cube-ide-tabs" role="tablist" aria-label="Chế độ lập trình">
        {['blocks', 'cpp'].map((item, i) => <button key={item} type="button" role="tab" id={`${id}-${item}-tab`} aria-controls={`${id}-${item}`} aria-selected={tab === item} tabIndex={tab === item ? 0 : -1} onKeyDown={event => {
          if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
            event.preventDefault();
            const next = event.key === 'Home' ? 'blocks' : event.key === 'End' ? 'cpp' : i === 0 ? 'cpp' : 'blocks';
            setTab(next); window.document.getElementById(`${id}-${next}-tab`)?.focus();
          }
        }} onClick={() => setTab(item)}>{i === 0 ? 'Kéo thả' : 'Mã nguồn C++'}</button>)}
      </div>
      <div className="cube-notify" ref={notifyRef}>
        <button type="button" className="cube-icon-btn cube-notify-toggle" ref={notifyButtonRef} aria-expanded={notifyOpen} aria-controls={`${id}-notify`}
          aria-label={attention ? 'Thông báo mã nguồn (có mục cần xem)' : 'Thông báo mã nguồn'} title="Thông báo"
          onClick={() => setNotifyOpen(value => !value)}>
          <img src={notificationIcon} alt="" width="20" height="20" draggable="false" />
          {attention && <span className="cube-notify-badge" aria-hidden="true" />}
        </button>
        <div id={`${id}-notify`} className={`cube-notify-panel${notifyOpen ? ' is-open' : ''}`} role="dialog" aria-label="Thông báo mã nguồn" inert={!notifyOpen}>
          <div className={`cube-notify-item cube-notify-state is-${syncTone}`} role="status">
            <span className="cube-notify-dot" aria-hidden="true" />
            <span><strong>{syncText}</strong><small>{exerciseId || `Lab ${labId}`} · C++ ↔ Blockly</small></span>
          </div>
          {offerSample && <div className="cube-notify-item is-info" role="status">
            <span>{sample.error || 'Bắt đầu từ mã mẫu? Editor đang trống; bạn có thể nạp mã mẫu của bài để đọc và sửa.'}</span>
            <span className="cube-notify-actions">
              <button type="button" className="is-primary" disabled={sample.busy} onClick={useSample}>{sample.busy ? 'Đang tải…' : 'Nạp mã mẫu'}</button>
              <button type="button" onClick={() => setSample(current => ({ ...current, dismissed: true }))}>Tự viết</button>
            </span>
          </div>}
          {message && <div className="cube-notify-item is-info" role="status">
            <span>{message}</span>
            <span className="cube-notify-actions"><button type="button" onClick={() => setMessage('')}>Đóng</button></span>
          </div>}
          {pendingCpp && <div className={`cube-notify-item ${sync.status === 'error' ? 'is-error' : 'is-info'}`} role={sync.status === 'error' ? 'alert' : 'status'}>
            <span>{sync.error || 'Đang cập nhật các block từ C++…'} {sync.status === 'error' ? 'Bài Blockly gần nhất được giữ lại. Sửa C++ để tiếp tục đồng bộ.' : ''}</span>
            {sync.status === 'error' && generated.code && <span className="cube-notify-actions"><button type="button" onClick={() => { backupCpp(); setDocument(current => ({ ...current, text: generated.code, origin: 'blocks' })); }}>Lấy lại C++ từ block</button></span>}
          </div>}
          <div className="cube-notify-tools" aria-label="Tệp mã nguồn">
            <small>Mã C++ tự lưu trên máy và tự cập nhật Blockly.</small>
            <span className="cube-notify-actions">
              <button type="button" disabled={!document.text} onClick={() => downloadFile(`${fileStem}.ino`, document.text, 'text/plain')}>Tải .ino</button>
              {restoreLegacyAvailable && <button type="button" onClick={restoreLegacy}>Khôi phục C++ cũ</button>}
              {document.legacyManualCode && <button type="button" onClick={() => { backupCpp(); setSync({ status: 'pending', error: '' }); setDocument(current => ({ ...current, text: current.legacyManualCode, legacyManualCode: '', origin: 'cpp' })); }}>Mở bản C++ cũ</button>}
            </span>
          </div>
        </div>
      </div>
    </div>
    <div className="cube-ide-body" id={`${id}-blocks`} role="tabpanel" aria-labelledby={`${id}-blocks-tab`} hidden={tab !== 'blocks'} inert={pendingCpp}>
      <BlocklyEditor labId={labId} exerciseId={exerciseId} storageScope={storageScope} legacyFallback={legacyFallback} onCodeChange={onGenerated} active={tab === 'blocks'} workspaceUpdate={workspaceUpdate} />
    </div>
    <div className="cube-ide-body cube-source-panel" id={`${id}-cpp`} role="tabpanel" aria-labelledby={`${id}-cpp-tab`} hidden={tab !== 'cpp'}>
      <div className="cube-monaco"><MonacoEditor code={document.text ?? DEFAULT_ARDUINO_CODE} onChange={editCpp} height="100%" /></div>
    </div>
    {showToolbar && <div className="blockly-toolbar"><CloudCompiler code={effectiveCode} labId={labId} inline /><WebFlasher code={effectiveCode} labId={labId} inline /></div>}
  </div>;
}
