import { useState, useEffect, useCallback } from 'react';
import { studyApi, setAuthToken, getAuthToken } from '../services/studyApi';

const USER_CACHE_KEY = 'mochi_cached_user';

export function useStudyAuth() {
  const [user, setUser] = useState(() => {
    try {
      const cached = localStorage.getItem(USER_CACHE_KEY);
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const persistUser = useCallback((u) => {
    setUser(u);
    try {
      if (u) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(u));
      else localStorage.removeItem(USER_CACHE_KEY);
    } catch {}
  }, []);

  const refreshMe = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      persistUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await studyApi.getMe();
      if (!getAuthToken()) return;
      persistUser(res.user);
    } catch (err) {
      if (err.status === 401 || err.status === 403 || err.status === 404) {
        setAuthToken('');
        persistUser(null);
      }
      // If offline, keep cached user so offline sessions continue working
    } finally {
      setLoading(false);
    }
  }, [persistUser]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const loginWithGoogle = useCallback(
    async (idToken) => {
      setError('');
      const res = await studyApi.loginWithGoogle(idToken);
      setAuthToken(res.token);
      persistUser(res.user);
      return res;
    },
    [persistUser]
  );

  const completeOnboarding = useCallback(
    async (payload) => {
      setError('');
      const res = await studyApi.completeOnboarding(payload);
      if (res.token) setAuthToken(res.token);
      persistUser(res.user);
      return res.user;
    },
    [persistUser]
  );

  const updateProfile = useCallback(
    async (updates) => {
      const res = await studyApi.updateProfile(updates);
      persistUser(res.user);
      return res.user;
    },
    [persistUser]
  );

  const logout = useCallback(() => {
    setAuthToken('');
    persistUser(null);
  }, [persistUser]);

  const deleteAccount = useCallback(async () => {
    await studyApi.deleteAccount();
    setAuthToken('');
    persistUser(null);
  }, [persistUser]);

  return {
    user,
    loading,
    error,
    setError,
    loginWithGoogle,
    completeOnboarding,
    updateProfile,
    refreshMe,
    logout,
    deleteAccount,
  };
}
