import React, { createContext, useState, useEffect, useContext } from 'react';

const AuthContext = createContext();

// TRUCO: Detecta automáticamente la IP del servidor
const SERVER_IP = window.location.hostname; 
const API_URL = window.location.origin + "/casino";

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);

  useEffect(() => {
    const storedUser = localStorage.getItem('karmac_user');
    if (storedUser) {
      setUser(JSON.parse(storedUser));
    }
  }, []);

  const login = async (usuario, password) => {
    try {
      const res = await fetch(`${API_URL}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario, password })
      });
      
      const data = await res.json();
      
      if (data.success) {
        setUser(data.user);
        localStorage.setItem('karmac_user', JSON.stringify(data.user));
        if(data.logId) localStorage.setItem('karmac_logId', data.logId);
        return { success: true };
      } else {
        return { success: false, message: data.message || 'Credenciales incorrectas' };
      }
    } catch (error) {
      console.error("Error Login:", error);
      return { success: false, message: 'No se puede conectar al servidor ' + API_URL };
    }
  };

  const logout = async () => {
    const logId = localStorage.getItem('karmac_logId');
    if (logId) {
      try {
        await fetch(`${API_URL}/api/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ logId })
        });
      } catch (e) { console.error(e); }
    }
    
    setUser(null);
    localStorage.removeItem('karmac_user');
    localStorage.removeItem('karmac_logId');
    window.location.href = '/casino/login';
  };

  const isAdmin = Boolean(
    user?.isSuperAdmin ||
    user?.role === 'ADMIN' ||
    user?.role === 'SUPER_ADMIN' ||
    user?.perfil_id === 2
  );

  const isSupervisor = Boolean(
    isAdmin ||
    user?.role === 'SUPERVISOR'
  );

  const hasPermission = (permissionCode) => {
    if (!user) return false;
    if (user.isSuperAdmin) return true;
    const perms = Array.isArray(user.permissions) ? user.permissions : [];
    if (perms.includes('*')) return true;
    return perms.includes(permissionCode);
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, isAdmin, isSupervisor, hasPermission }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
