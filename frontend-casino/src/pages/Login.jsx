import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { FiEye, FiEyeOff } from 'react-icons/fi'; // <--- IMPORTAMOS LOS ÍCONOS
import logoKarmac from '../assets/logo.png';

const Login = () => {
  const [formData, setFormData] = useState({ usuario: '', password: '' });
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false); // <--- ESTADO PARA VISIBILIDAD
  
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    
    const result = await login(formData.usuario, formData.password);
    
    if (result.success) {
      navigate('/');
    } else {
      setError(result.message);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100 px-4">
      <div className="bg-white p-8 rounded-xl shadow-2xl w-full max-w-md border-t-8 border-karmac-red">
        
        <div className="flex justify-center mb-8">
          <img src={logoKarmac} alt="Karmac" className="h-20 w-auto object-contain" />
        </div>
        
        <h2 className="text-2xl font-bold text-center text-gray-800 mb-2">Bienvenido</h2>
        <p className="text-center text-gray-500 mb-6 text-sm">Sistema de Control de Casino</p>
        
        {error && (
          <div className="bg-red-50 text-red-600 p-3 rounded-lg text-sm mb-4 border border-red-200 text-center font-semibold animate-pulse">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1 uppercase">Correo o Usuario</label>
            <input 
              type="text" 
              className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-karmac-red focus:border-transparent outline-none transition-all"
              placeholder="ej. usuario@karmac.cl"
              value={formData.usuario}
              onChange={(e) => setFormData({...formData, usuario: e.target.value})}
              required
              autoFocus
            />
          </div>
          
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1 uppercase">Contraseña</label>
            <div className="relative"> {/* Contenedor relativo para posicionar el ícono */}
                <input 
                  type={showPassword ? "text" : "password"} // <--- TIPO DINÁMICO
                  className="w-full border border-gray-300 rounded-lg px-4 py-3 pr-10 focus:ring-2 focus:ring-karmac-red focus:border-transparent outline-none transition-all"
                  placeholder="••••••••"
                  value={formData.password}
                  onChange={(e) => setFormData({...formData, password: e.target.value})}
                  required
                />
                
                {/* BOTÓN DEL OJO */}
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-karmac-red focus:outline-none transition-colors"
                  tabIndex="-1" // Para que no se seleccione con TAB antes del botón Ingresar
                >
                  {showPassword ? <FiEyeOff size={20} /> : <FiEye size={20} />}
                </button>
            </div>
          </div>

          <button 
            type="submit" 
            className="w-full bg-karmac-red text-white font-bold py-3 rounded-lg hover:bg-red-700 transition-colors duration-200 shadow-md mt-4 active:transform active:scale-95"
          >
            INICIAR SESIÓN
          </button>
        </form>
        
        <div className="mt-8 text-center border-t border-gray-100 pt-4">
          <p className="text-xs text-gray-400">© 2025 Karmac - Dep.TI- J.Peña/O.Carabantes/vs:2.1</p>
        </div>
      </div>
    </div>
  );
};

export default Login;