import React, { createContext, useContext, useState, useEffect } from 'react';
import { apiService } from '../services/api.service';
import { STORAGE_KEYS, ROLE_DEFAULT_PERMISSIONS } from '../config/constants';

const AuthContext = createContext(null);

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser]                   = useState(null);
  const [loading, setLoading]             = useState(true);
  const [isAuthenticated, setIsAuth]      = useState(false);

  useEffect(() => { initializeAuth(); }, []);

  const initializeAuth = async () => {
    try {
      const token     = localStorage.getItem(STORAGE_KEYS.TOKEN);
      const savedUser = localStorage.getItem(STORAGE_KEYS.USER);

      if (token && savedUser) {
        // Verify token against online backend via relative path
        const { data, error } = await apiService.get('/api/auth/me');
        if (data && !error) {
          setUser(data.user || data);
          setIsAuth(true);
        } else {
          _clear();
        }
      }
    } catch {
      _clear();
    } finally {
      setLoading(false);
    }
  };

  const login = async (email, password) => {
    const { data, error } = await apiService.post('/api/auth/login', { email, password });
    if (error) return { success: false, error: error.message };

    if (data?.token && data?.user) {
      localStorage.setItem(STORAGE_KEYS.TOKEN, data.token);
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(data.user));
      if (data.refreshToken) localStorage.setItem('refreshToken', data.refreshToken);
      setUser(data.user);
      setIsAuth(true);
      apiService.setAuthToken(data.token);
      return { success: true, user: data.user };
    }

    return { success: false, error: 'Invalid response from server' };
  };

  const logout = async () => {
    try { await apiService.post('/api/auth/logout'); } catch {}
    _clear();
    window.location.href = '/login';
  };

  const _clear = () => {
    localStorage.removeItem(STORAGE_KEYS.TOKEN);
    localStorage.removeItem(STORAGE_KEYS.USER);
    localStorage.removeItem('refreshToken');
    setUser(null);
    setIsAuth(false);
    apiService.clearAuthToken();
  };

  const updateUser = (userData) => {
    setUser(userData);
    localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(userData));
  };

  const hasPermission = (permission) => {
    if (!user) return false;
    if (user.role === 'super_admin' || user.role === 'admin') return true;
    if (user.permissions?.includes(permission) || user.permissions?.includes('*')) return true;
    const rolePerms = ROLE_DEFAULT_PERMISSIONS[user.role] || [];
    return rolePerms.includes('*') || rolePerms.includes(permission);
  };

  const hasRole    = (role)  => !!user && user.role === role;
  const hasAnyRole = (roles) => !!user && roles.includes(user.role);

  return (
    <AuthContext.Provider value={{
      user, loading, isAuthenticated,
      login, logout, updateUser,
      hasPermission, hasRole, hasAnyRole,
    }}>
      {children}
    </AuthContext.Provider>
  );
};
