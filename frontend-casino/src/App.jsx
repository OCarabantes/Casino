import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';

import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Usuarios from './pages/Usuarios';
import Vales from './pages/Vales';
import Login from './pages/Login';
import ReporteGeneral from './pages/ReporteGeneral';
import MonitorVivo from './pages/MonitorVivo'; // Importar Monitor

const ProtectedRoute = ({ children }) => {
  const { user } = useAuth();
  const storedUser = localStorage.getItem('karmac_user');
  if (!user && !storedUser) return <Navigate to="/login" replace />;
  return children;
};

// Wrapper para las páginas con Menú
const AppLayout = ({ children }) => <Layout>{children}</Layout>;

function App() {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          <Route path="/login" element={<Login />} />

          {/* --- RUTA PANTALLA COMPLETA (SIN MENÚ) --- */}
          <Route 
            path="/vivo" 
            element={
              <ProtectedRoute>
                <MonitorVivo /> {/* Sin AppLayout */}
              </ProtectedRoute>
            } 
          />

          {/* --- RUTAS CON MENÚ LATERAL --- */}
          <Route path="/" element={<ProtectedRoute><AppLayout><Dashboard /></AppLayout></ProtectedRoute>} />
          <Route path="/usuarios" element={<ProtectedRoute><AppLayout><Usuarios /></AppLayout></ProtectedRoute>} />
          <Route path="/vales" element={<ProtectedRoute><AppLayout><Vales /></AppLayout></ProtectedRoute>} />
          <Route path="/reportes" element={<ProtectedRoute><AppLayout><ReporteGeneral /></AppLayout></ProtectedRoute>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;