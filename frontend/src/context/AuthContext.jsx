import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi, getAccessToken } from '../api/index.js';
import { setAccessToken, setRefreshHandler, setUnauthorizedHandler } from '../api/apiClient.js';

const AuthContext = createContext(null);

// Refresh tokens rotate, so two concurrent refreshes would invalidate the
// session (the second uses an already-consumed cookie). One in-flight call only.
let refreshPromise = null;

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);

  const clearSession = useCallback(() => {
    setUser(null);
    setAccessToken(null);
  }, []);

  const loadMe = useCallback(async () => {
    const result = await authApi.me();
    setUser(result.data);
    return result.data;
  }, []);

  const signIn = useCallback(async (username, password) => {
    const result = await authApi.login({ username, password });
    setAccessToken(result.data.accessToken);
    // /auth/me carries the effective permissions the UI gates on; the login
    // payload only has the identity.
    return loadMe();
  }, [loadMe]);

  const signOut = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      /* the session may already be gone */
    }
    clearSession();
  }, [clearSession]);

  const refreshSession = useCallback(() => {
    if (refreshPromise) return refreshPromise;

    // Uses the httpOnly refresh cookie; never re-enters the 401 retry path.
    setAccessToken(null);
    refreshPromise = (async () => {
      try {
        const result = await authApi.refresh();
        setAccessToken(result.data.accessToken);
        await loadMe();
        return true;
      } catch {
        clearSession();
        return false;
      } finally {
        refreshPromise = null;
      }
    })();

    return refreshPromise;
  }, [loadMe, clearSession]);

  useEffect(() => {
    setRefreshHandler(refreshSession);
    setUnauthorizedHandler(clearSession);

    (async () => {
      // The access token lives only in memory, so after a reload the session is
      // restored from the refresh cookie rather than thrown away.
      if (getAccessToken()) {
        try {
          await loadMe();
          setBooting(false);
          return;
        } catch {
          /* fall through to a cookie refresh */
        }
      }
      await refreshSession();
      setBooting(false);
    })();
  }, [loadMe, refreshSession, clearSession]);

  const value = useMemo(
    () => ({ user, booting, signIn, signOut, refreshSession, reloadUser: loadMe }),
    [user, booting, signIn, signOut, refreshSession, loadMe],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
