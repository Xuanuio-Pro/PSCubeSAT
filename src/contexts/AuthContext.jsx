import { useEffect, useState, useCallback } from 'react';
import { AuthContext, request } from './auth-api';
import { getAuthToken, saveAuthToken, clearAuthToken } from './auth-storage';
import { AUTH_EXPIRED_EVENT, tokenExpiresAt } from './auth-session';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [classMode, setClassMode] = useState(null);
  const [legacyAllowed, setLegacyAllowed] = useState(true);
  const [hasClasses, setHasClasses] = useState(false);
  const [lab0Only, setLab0Only] = useState(false);
  const userId = user?.id;

  const syncLmsConfig = useCallback((activeCheck = /** @type {() => boolean} */ (() => true)) => {
    return request('/api/lms/config')
      .then(config => {
        if (!activeCheck()) return;
        setLegacyAllowed(config.legacy_allowed !== false);
        setClassMode(config.class_mode);
        setHasClasses(Boolean(config.has_classes));
        setLab0Only(Boolean(config.lab0_only));
      })
      .catch(() => {
        // Never fall back to the unrestricted legacy curriculum when the
        // server-side LMS policy cannot be verified.
        if (!activeCheck()) return;
        setLegacyAllowed(false);
        setClassMode(true);
        setHasClasses(false);
        setLab0Only(false);
      });
  }, []);

  useEffect(() => {
    let active = true;
    setClassMode(null);
    if (!userId) {
      setHasClasses(false);
      setLab0Only(false);
      return () => { active = false; };
    }
    syncLmsConfig(() => active);
    return () => { active = false; };
  }, [userId, syncLmsConfig]);

  useEffect(() => {
    const expired = () => { setUser(null); setLoading(false); };
    window.addEventListener(AUTH_EXPIRED_EVENT, expired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, expired);
  }, []);

  useEffect(() => {
    if (!user) return;
    const token = getAuthToken();
    const expiry = tokenExpiresAt(token || '');
    const expire = () => {
      if (getAuthToken() !== token) return;
      clearAuthToken(); setUser(null);
    };
    let timer;
    const schedule = () => {
      if (expiry === null) return;
      const remaining = expiry - Date.now();
      if (remaining <= 0) expire();
      else timer = setTimeout(schedule, Math.min(remaining, 2147483647));
    };
    schedule();
    const verify = () => {
      if (getAuthToken() !== token) { setUser(null); return; }
      if (expiry !== null && Date.now() >= expiry) { expire(); return; }
      request('/api/auth/me').then(current => {
        if (getAuthToken() !== token) return;
        setUser(previous => previous &&
          (previous.role !== current.role || previous.full_name !== current.full_name) ? current : previous);
        syncLmsConfig(() => getAuthToken() === token);
      }).catch(() => {}); // 401 invalidates the verified session centrally.
    };
    const poll = setInterval(verify, 60000);
    window.addEventListener('focus', verify);
    const storage = () => { if (getAuthToken() !== token) setUser(null); };
    window.addEventListener('storage', storage);
    return () => { clearTimeout(timer); clearInterval(poll); window.removeEventListener('focus', verify); window.removeEventListener('storage', storage); };
  }, [user, syncLmsConfig]);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setLoading(false);
      return;
    }
    let active = true;
    request('/api/auth/me')
      .then(currentUser => { if (active && getAuthToken() === token) setUser(currentUser); })
      .catch(error => { if (active && getAuthToken() === token && error.status === 401) clearAuthToken(); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const applySession = useCallback((data, remember = true) => {
    saveAuthToken(data.access_token, remember);
    setUser(data.user);
    return data.user;
  }, []);

  const authenticate = useCallback(async (endpoint, payload, remember = true) => {
    const data = await request(endpoint, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return applySession(data, remember);
  }, [applySession]);

  const login = useCallback((email, password, remember = true) => (
    authenticate('/api/auth/login', { email, password }, remember)
  ), [authenticate]);

  const loginAdmin = useCallback((email, password, remember = true) => (
    authenticate('/api/admin/login', { email, password }, remember)
  ), [authenticate]);

  const registerAdmin = useCallback((email, password, fullName, remember = true) => (
    authenticate('/api/admin/signup', { email, password, full_name: fullName || undefined }, remember)
  ), [authenticate]);

  const register = useCallback(async (email, password, fullName, remember = true) => {
    const data = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, full_name: fullName || undefined }),
    });
    if (data.verification_required) {
      return { verificationRequired: true, emailSent: data.email_sent !== false, message: data.message };
    }
    return applySession(data, remember);
  }, [applySession]);

  const loginGoogle = useCallback((credential, remember = true) => (
    authenticate('/api/auth/google', { credential }, remember)
  ), [authenticate]);

  const logout = useCallback(async () => {
    const revoke = request('/api/auth/logout', { method: 'POST' });
    clearAuthToken();
    setUser(null); // Unmount services/USB immediately, even when the server is unavailable.
    try {
      await revoke;
    } catch {
      // Lỗi thu hồi token phía server không quan trọng bằng việc xoá phiên cục bộ
    }
  }, []);

  const changePassword = useCallback((currentPassword, newPassword) => {
    return request('/api/auth/password', {
      method: 'PATCH',
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    });
  }, []);

  const markVideoWatched = useCallback((labId) => {
    return request(`/api/progress/${labId}/video-watched`, { method: 'POST' });
  }, []);

  const markDocViewed = useCallback((labId) => {
    return request(`/api/progress/${labId}/doc-viewed`, { method: 'POST' });
  }, []);

  return (
    <AuthContext.Provider value={{
      user, loading, login, loginAdmin, registerAdmin, loginGoogle, register, logout, isAuthenticated: !!user,
      classMode, legacyAllowed, hasClasses, lab0Only,
      changePassword, markVideoWatched, markDocViewed,
    }}>
      {children}
    </AuthContext.Provider>
  );
}
