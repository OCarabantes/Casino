import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { 
  FiMenu, FiX, FiMonitor, FiSettings, FiLogOut, 
  FiFileText, FiChevronDown, FiChevronRight, FiUsers, FiLayers, FiActivity, FiShield, FiVolume2
} from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';
import logoKarmac from '../assets/logo.png';

const Layout = ({ children }) => {
  const { user, logout } = useAuth();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [openModule, setOpenModule] = useState(null); 
  const location = useLocation();

  // --- ESTA ES LA FUNCIÓN QUE FALTABA ---
  const closeSidebar = () => setIsSidebarOpen(false);

  const toggleModule = (module) => {
    setOpenModule(openModule === module ? null : module);
  };

  const isActive = (path) => location.pathname === path;

  return (
    <div className="flex h-screen overflow-hidden bg-gray-100">
      
      {/* SIDEBAR */}
      <aside 
        className={`
          fixed inset-y-0 left-0 z-50 w-64 bg-white shadow-xl transform transition-transform duration-300 ease-in-out flex flex-col border-r border-gray-200
          ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'} 
          md:relative md:translate-x-0
        `}
      >
        {/* LOGO */}
        <div className="h-24 flex items-center justify-center border-b border-gray-200 p-4 bg-white">
          <img src={logoKarmac} alt="Karmac" className="h-12 w-auto object-contain" />
        </div>

        {/* NAVEGACIÓN */}
        <div className="flex-1 overflow-y-auto py-6 space-y-1 px-3">
          
          <div className="mb-6">
            <p className="px-3 text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Principal</p>
            <Link to="/" onClick={closeSidebar} className={`flex items-center px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${isActive('/') ? 'bg-red-50 text-karmac-red' : 'text-gray-700 hover:bg-gray-100 hover:text-karmac-red'}`}>
              <FiMonitor className={`mr-3 h-5 w-5 ${isActive('/') ? 'text-karmac-red' : 'text-gray-400'}`} />
              Monitor / Dashboard
            </Link>
          </div>

          {/* MANTENIMIENTO */}
          <div className="mb-2">
            <button onClick={() => toggleModule('mantenimiento')} className="w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium text-gray-700 rounded-lg hover:bg-gray-100 hover:text-karmac-red transition-colors focus:outline-none">
              <div className="flex items-center"><FiSettings className="mr-3 h-5 w-5 text-gray-400" /> Mantenimiento</div>
              {openModule === 'mantenimiento' ? <FiChevronDown /> : <FiChevronRight />}
            </button>
            
            {openModule === 'mantenimiento' && (
              <div className="ml-4 mt-1 border-l-2 border-gray-100 pl-2 space-y-1">
                <Link to="/usuarios" onClick={closeSidebar} className={`block px-3 py-2 text-sm rounded-md ${isActive('/usuarios') ? 'text-karmac-red font-bold bg-red-50' : 'text-gray-600 hover:text-karmac-red'}`}>
                  <span className="flex items-center"><FiUsers className="mr-2"/> Empleados</span>
                </Link>
                <Link to="/vales" onClick={closeSidebar} className={`block px-3 py-2 text-sm rounded-md ${isActive('/vales') ? 'text-karmac-red font-bold bg-red-50' : 'text-gray-600 hover:text-karmac-red'}`}>
                  <span className="flex items-center"><FiLayers className="mr-2"/> Tipos de Vale</span>
                </Link>
                {/* SOLICITADO: Módulo de Roles y Permisos Horarios */}
                <Link to="/perfiles" onClick={closeSidebar} className={`block px-3 py-2 text-sm rounded-md ${isActive('/perfiles') ? 'text-karmac-red font-bold bg-red-50' : 'text-gray-600 hover:text-karmac-red'}`}>
                  <span className="flex items-center"><FiShield className="mr-2"/> Roles de Casino</span>
                </Link>
                {/* SOLICITADO: CRUD de Usuarios Sistema (App Dashboard) */}
                <Link to="/usuarios-sistema" onClick={closeSidebar} className={`block px-3 py-2 text-sm rounded-md ${isActive('/usuarios-sistema') ? 'text-karmac-red font-bold bg-red-50' : 'text-gray-600 hover:text-karmac-red'}`}>
                  <span className="flex items-center"><FiShield className="mr-2"/> Cuentas Sistema</span>
                </Link>
                {/* NUEVO: Configuración de Audio de Pantalla en Vivo */}
                <Link to="/configuracion-audio" onClick={closeSidebar} className={`block px-3 py-2 text-sm rounded-md ${isActive('/configuracion-audio') ? 'text-karmac-red font-bold bg-red-50' : 'text-gray-600 hover:text-karmac-red'}`}>
                  <span className="flex items-center"><FiVolume2 className="mr-2"/> Audio en Vivo</span>
                </Link>
              </div>
            )}
          </div>
{/* Dentro de la sección "Principal" del menú */}
<div className="mb-6">
  <p className="px-3 text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Principal</p>
  
  <Link to="/" onClick={closeSidebar} className="...">
    <FiMonitor className="..." /> Monitor / Dashboard
  </Link>

  {/* NUEVO BOTÓN */}
  <Link 
    to="/vivo" 
    onClick={closeSidebar} 
    className={`flex items-center px-3 py-2.5 text-sm font-medium rounded-lg transition-colors mt-1 ${isActive('/vivo') ? 'bg-red-50 text-karmac-red' : 'text-gray-700 hover:bg-gray-100 hover:text-karmac-red'}`}
  >
    <FiActivity className={`mr-3 h-5 w-5 ${isActive('/vivo') ? 'text-karmac-red' : 'text-gray-400'}`} />
    Pantalla en Vivo
  </Link>
</div>

          {/* REPORTES */}
          <div className="mb-2">
            <button onClick={() => toggleModule('reporte')} className="w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium text-gray-700 rounded-lg hover:bg-gray-100 hover:text-karmac-red transition-colors focus:outline-none">
              <div className="flex items-center"><FiFileText className="mr-3 h-5 w-5 text-gray-400" /> Reportes</div>
              {openModule === 'reporte' ? <FiChevronDown /> : <FiChevronRight />}
            </button>
            
            {openModule === 'reporte' && (
              <div className="ml-4 mt-1 border-l-2 border-gray-100 pl-2 space-y-1">
                {/* AQUI ESTABA EL ERROR: Ahora usa la función closeSidebar correctamente */}
                <Link to="/reportes" onClick={closeSidebar} className={`block px-3 py-2 text-sm rounded-md ${isActive('/reportes') ? 'text-karmac-red font-bold bg-red-50' : 'text-gray-600 hover:text-karmac-red'}`}>
                  Reporte General
                </Link>
                <Link to="/configuracion-correo" onClick={closeSidebar} className={`block px-3 py-2 text-sm rounded-md ${isActive('/configuracion-correo') ? 'text-karmac-red font-bold bg-red-50' : 'text-gray-600 hover:text-karmac-red'}`}>
                  Configuración de Envío
                </Link>
              </div>
            )}
          </div>
        </div>



        {/* FOOTER */}
        <div className="p-4 border-t border-gray-200 bg-gray-50">
          <div className="flex items-center mb-3">
            <div className="w-8 h-8 rounded-full bg-karmac-red text-white flex items-center justify-center font-bold text-sm mr-3">
              {user?.nombre ? user.nombre.charAt(0).toUpperCase() : 'U'}
            </div>
            <div>
              <p className="text-sm font-bold text-gray-800">{user?.nombre || 'Usuario'}</p>
              <p className="text-xs text-gray-500">{user?.perfil_id === 2 ? 'Administrador' : 'General'}</p>
            </div>
          </div>
          <button onClick={logout} className="flex items-center justify-center w-full px-4 py-2 text-sm font-medium text-white bg-white border border-gray-300 text-gray-700 rounded-lg hover:bg-red-50 hover:text-karmac-red hover:border-karmac-red transition-all">
            <FiLogOut className="mr-2" /> Cerrar Sesión
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="md:hidden flex items-center justify-between p-4 bg-white shadow-sm border-b border-gray-200 z-10">
           <img src={logoKarmac} className="h-8 w-auto" />
           <button onClick={() => setIsSidebarOpen(!isSidebarOpen)}><FiMenu size={24} /></button>
        </header>
        <main className="flex-1 overflow-x-hidden overflow-y-auto bg-gray-100 p-6">{children}</main>
      </div>
      {isSidebarOpen && <div className="fixed inset-0 z-40 bg-black opacity-50 md:hidden" onClick={closeSidebar}></div>}
    </div>
  );
};

export default Layout;