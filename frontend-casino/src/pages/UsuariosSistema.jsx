import React, { useState, useEffect } from 'react';
import { FiSearch, FiUserPlus, FiEdit3, FiTrash2, FiSave, FiX, FiShield, FiUser } from 'react-icons/fi';

const UsuariosSistema = () => {
  const [usuarios, setUsuarios] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  
  const initialForm = { id: '', usuario: '', password: '', nombre: '', perfil_id: 1 };
  const [formData, setFormData] = useState(initialForm);

  const API_URL = window.location.origin + "/casino";

  const fetchData = async () => {
    try {
      const res = await fetch(`${API_URL}/api/usuarios_sistema`);
      const data = await res.json();
      setUsuarios(data);
    } catch (error) { console.error('Error fetching data:', error); }
  };

  useEffect(() => { fetchData(); }, []);

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if(!formData.usuario || !formData.nombre) return alert("Completa los campos obligatorios");
    if(!isEditing && !formData.password) return alert("Debes asignar una contraseña al nuevo usuario.");

    try {
      const url = isEditing ? `${API_URL}/api/usuarios_sistema/${formData.id}` : `${API_URL}/api/usuarios_sistema`;
      const method = isEditing ? 'PUT' : 'POST';
      
      // Si estamos editando y el password está vacío, el backend no lo tocará
      const payload = { ...formData };
      if (isEditing && !payload.password) delete payload.password;

      const res = await fetch(url, {
        method, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result = await res.json();
      
      if (result.success) {
        alert(`✅ Usuario ${isEditing ? 'actualizado' : 'creado'} correctamente.`);
        fetchData();
        handleClear();
      } else {
        alert('⚠️ Error: ' + result.error);
      }
    } catch (error) { alert('Error de conexión'); }
  };

  const handleEdit = (user) => {
    setFormData({ ...user, password: '' }); // Limpiamos password por seguridad
    setIsEditing(true);
    setIsModalOpen(true);
  };

  const handleDelete = async (id, nombre) => {
    if(!window.confirm(`¿Seguro que deseas ELIMINAR al usuario de sistema: ${nombre}? \nPerderá el acceso web.`)) return;
    try {
      const res = await fetch(`${API_URL}/api/usuarios_sistema/${id}`, { method: 'DELETE' });
      if (res.ok) { fetchData(); }
    } catch (error) { alert("Error eliminando usuario."); }
  };

  const handleClear = () => {
    setFormData(initialForm);
    setIsEditing(false);
    setIsModalOpen(false);
  };

  const filteredUsers = usuarios.filter(u => u.nombre?.toLowerCase().includes(searchTerm.toLowerCase()) || u.usuario.toLowerCase().includes(searchTerm.toLowerCase()));

  return (
    <div className="flex flex-col h-[calc(100vh-6rem)]">
      <div className="flex justify-between items-center mb-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Cuentas Sistema Web</h1>
          <p className="text-sm text-gray-500">Cuentas de acceso y modo de contingencia local de Casino.</p>
        </div>
        <button onClick={() => setIsModalOpen(true)} className="bg-karmac-red text-white py-2 px-4 rounded-lg shadow-md hover:bg-red-700 transition flex items-center">
          <FiUserPlus className="mr-2" /> Nueva Cuenta Local
        </button>
      </div>

      {/* Banner Informativo sobre API Central de Usuarios */}
      <div className="bg-blue-50 border-l-4 border-blue-600 p-4 rounded-r-lg mb-6 shadow-sm">
        <div className="flex items-start">
          <FiShield className="text-blue-600 text-xl mr-3 mt-0.5 flex-shrink-0" />
          <div className="text-sm text-blue-900">
            <span className="font-bold">Autenticación Centralizada Activa:</span> Los usuarios, correos corporativos y roles principales se gestionan centralmente en la <strong>API de Usuarios</strong> (puerto 3010). Las cuentas listadas abajo corresponden al modo local de <em>contingencia y rescate</em> en caso de caída de red.
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 mb-6">
        <div className="relative w-full md:w-1/3">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none"><FiSearch className="h-5 w-5 text-gray-400" /></div>
          <input type="text" placeholder="Buscar por nombre o usuario..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-red-500 focus:border-red-500 text-sm" />
        </div>
      </div>

      <div className="flex-1 overflow-hidden bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col">
        <div className="overflow-auto flex-1 custom-scrollbar">
          <table className="min-w-full divide-y divide-gray-200 relative">
            <thead className="bg-gray-50 sticky top-0 z-10 shadow-sm">
              <tr>
                <th className="px-6 py-3 text-left pl-8"><FiUser className="text-gray-400" /></th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Nombre</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Usuario (Login)</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Perfil Privilegio</th>
                <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">Acciones</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredUsers.map((u) => (
                <tr key={u.id} className="hover:bg-red-50 transition-colors cursor-pointer group">
                  <td className="px-6 py-3 text-sm font-semibold text-gray-400 pl-8">{u.id}</td>
                  <td className="px-6 py-3 text-sm font-bold text-gray-800">{u.nombre || '-'}</td>
                  <td className="px-6 py-3 text-sm font-mono text-gray-600">{u.usuario}</td>
                  <td className="px-6 py-3 text-xs">
                     <span className={`px-2 py-1 rounded border font-semibold flex items-center w-fit gap-1 ${u.perfil_id === 2 ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-gray-100 text-gray-600 border-gray-200'}`}>
                       <FiShield /> {u.perfil_id === 2 ? 'Administrador' : 'Estándar'}
                     </span>
                  </td>
                  <td className="px-6 py-3 text-right">
                    <button onClick={() => handleEdit(u)} className="p-1"><FiEdit3 className="text-gray-400 hover:text-blue-500"/></button>
                    <button onClick={() => handleDelete(u.id, u.nombre || u.usuario)} className="p-1 ml-2"><FiTrash2 className="text-red-400 hover:text-red-600"/></button>
                  </td>
                </tr>
              ))}
              {filteredUsers.length === 0 && (
                <tr><td colSpan="5" className="px-6 py-8 text-center text-gray-500">Ningún administrador coincide con tu búsqueda.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black bg-opacity-50">
          <div className="w-full md:w-1/3 bg-white h-full shadow-2xl animate-fade-in flex flex-col">
            <div className="flex justify-between items-center p-6 border-b border-gray-200">
              <h2 className="text-xl font-bold text-gray-800">{isEditing ? 'Editar Cuenta' : 'Nueva Cuenta'}</h2>
              <button onClick={handleClear} className="text-gray-400 hover:text-red-500"><FiX size={24} /></button>
            </div>
            
            <form onSubmit={handleSubmit} className="p-6 flex-1 overflow-y-auto space-y-4">
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nombre Descriptivo</label>
                <input type="text" name="nombre" required value={formData.nombre} onChange={handleChange} className="w-full border border-gray-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-red-500 outline-none" placeholder="Ej. Juan Pérez"/>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nombre de Usuario (Para el Login)</label>
                <input type="text" name="usuario" required value={formData.usuario} onChange={handleChange} className="w-full border border-gray-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-red-500 outline-none" placeholder="Ej. jperez"/>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Contraseña {isEditing && <span className="text-xs text-gray-400 font-normal">(Dejar en blanco para conservar actual)</span>}
                </label>
                <input type="password" name="password" required={!isEditing} value={formData.password} onChange={handleChange} className="w-full border border-gray-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-red-500 outline-none"/>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nivel de Privilegios</label>
                <select name="perfil_id" value={formData.perfil_id} onChange={handleChange} className="w-full border border-gray-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-red-500 outline-none bg-white">
                  <option value={1}>1 - Estándar / Operador</option>
                  <option value={2}>2 - Administrador Sistema</option>
                </select>
                <p className="text-xs text-gray-500 mt-1 mt-2">Los administradores (2) pueden borrar datos y ver configuraciones maestras.</p>
              </div>

              <div className="pt-6 border-t border-gray-100 flex gap-4 mt-8">
                <button type="button" onClick={handleClear} className="flex-1 py-2 px-4 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 font-medium transition">Cancelar</button>
                <button type="submit" className="flex-1 flex justify-center items-center py-2 px-4 bg-karmac-red text-white rounded-lg hover:bg-red-700 shadow-md font-medium transition">
                  <FiSave className="mr-2" /> Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default UsuariosSistema;
