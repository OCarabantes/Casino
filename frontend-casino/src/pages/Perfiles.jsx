import React, { useState, useEffect } from 'react';
import { FiPlus, FiTrash2, FiClock, FiShield, FiX, FiSave } from 'react-icons/fi';

const Perfiles = () => {
  const [perfiles, setPerfiles] = useState([]);
  const [selectedPerfil, setSelectedPerfil] = useState(null);
  const [reglas, setReglas] = useState([]);
  
  // Modals Info
  const [isPerfilModalOpen, setIsPerfilModalOpen] = useState(false);
  const [nuevoPerfilNombre, setNuevoPerfilNombre] = useState('');
  
  const [isReglaModalOpen, setIsReglaModalOpen] = useState(false);
  const [nuevaRegla, setNuevaRegla] = useState({ nombre_rango: '', hora_inicio: '', hora_fin: '' });

  const API_URL = `http://${window.location.hostname}:3000`;

  const fetchPerfiles = async () => {
    try {
      const res = await fetch(`${API_URL}/api/perfiles`);
      const data = await res.json();
      setPerfiles(data);
    } catch (e) { console.error(e); }
  };

  const fetchReglas = async (perfilId) => {
    try {
      const res = await fetch(`${API_URL}/api/perfiles/${perfilId}/reglas`);
      const data = await res.json();
      setReglas(data);
    } catch (e) { console.error(e); }
  };

  useEffect(() => { fetchPerfiles(); }, []);

  const handleSelectPerfil = (perfil) => {
    setSelectedPerfil(perfil);
    fetchReglas(perfil.id);
  };

  // --- PERFILES CRUD ---
  const handleCrearPerfil = async (e) => {
    e.preventDefault();
    if(!nuevoPerfilNombre) return;
    try {
      const res = await fetch(`${API_URL}/api/perfiles`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre: nuevoPerfilNombre })
      });
      if (res.ok) {
        setNuevoPerfilNombre('');
        setIsPerfilModalOpen(false);
        fetchPerfiles();
      }
    } catch(e) { alert("Error creando perfil"); }
  };

  const handleBorrarPerfil = async (e, id, nombre) => {
    e.stopPropagation();
    if(!window.confirm(`¿Borrar el rol '${nombre}' y todos sus permisos horarios?`)) return;
    try {
      const res = await fetch(`${API_URL}/api/perfiles/${id}`, { method: 'DELETE' });
      if (res.ok) {
        if (selectedPerfil && selectedPerfil.id === id) {
            setSelectedPerfil(null); setReglas([]);
        }
        fetchPerfiles();
      }
    } catch(e) { alert("Error borrando perfil"); }
  };

  // --- REGLAS CRUD ---
  const handleCrearRegla = async (e) => {
    e.preventDefault();
    if(!nuevaRegla.nombre_rango || !nuevaRegla.hora_inicio || !nuevaRegla.hora_fin) return alert("Completa todos los campos");
    if(nuevaRegla.hora_inicio >= nuevaRegla.hora_fin) return alert("La hora de término debe ser mayor a la de inicio");
    
    try {
      const res = await fetch(`${API_URL}/api/perfiles/${selectedPerfil.id}/reglas`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nuevaRegla)
      });
      if (res.ok) {
        setNuevaRegla({ nombre_rango: '', hora_inicio: '', hora_fin: '' });
        setIsReglaModalOpen(false);
        fetchReglas(selectedPerfil.id);
      }
    } catch(e) { alert("Error creando regla"); }
  };

  const handleBorrarRegla = async (id) => {
    if(!window.confirm("¿Eliminar este permiso horario?")) return;
    try {
      const res = await fetch(`${API_URL}/api/perfil_reglas/${id}`, { method: 'DELETE' });
      if (res.ok) { fetchReglas(selectedPerfil.id); }
    } catch(e) { alert("Error eliminando regla"); }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-6rem)]">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-800">Roles de Usuarios y Permisos</h1>
        <p className="text-sm text-gray-500">Gestiona qué roles existen y a qué hora tienen permitido el acceso al casino.</p>
      </div>

      <div className="flex flex-col md:flex-row gap-6 flex-1 min-h-0">
        
        {/* PANEL IZQUIERDO: LISTA DE PERFILES */}
        <div className="w-full md:w-1/3 bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col h-full overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
            <h2 className="font-bold text-gray-700 uppercase tracking-wider text-sm flex items-center">
                <FiShield className="mr-2 text-karmac-red"/> Roles del Sistema
            </h2>
            <button onClick={() => setIsPerfilModalOpen(true)} className="p-1.5 bg-karmac-red text-white flex items-center justify-center rounded-md hover:bg-red-700 transition" title="Crear Rol">
              <FiPlus size={16} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto custom-scrollbar p-2">
            {perfiles.length === 0 ? (
                <div className="text-center p-4 text-sm text-gray-400">No hay roles creados.</div>
            ) : (
                perfiles.map(p => (
                    <div 
                        key={p.id} 
                        onClick={() => handleSelectPerfil(p)}
                        className={`p-4 border-b border-gray-50 cursor-pointer flex justify-between items-center transition-colors rounded-lg mb-1
                            ${selectedPerfil?.id === p.id 
                                ? 'bg-red-50 border-red-200 shadow-sm' 
                                : 'hover:bg-gray-50 bg-white'}`}
                    >
                        <div>
                            <p className={`font-bold ${selectedPerfil?.id === p.id ? 'text-karmac-red' : 'text-gray-700'}`}>{p.nombre}</p>
                            <span className="text-xs text-gray-400 font-mono">ID: {p.id}</span>
                        </div>
                        <button onClick={(e) => handleBorrarPerfil(e, p.id, p.nombre)} className="p-2 text-gray-400 hover:text-red-500 transition-colors">
                            <FiTrash2 size={16}/>
                        </button>
                    </div>
                ))
            )}
          </div>
        </div>

        {/* PANEL DERECHO: DETALLE DE REGLAS */}
        <div className="w-full md:w-2/3 bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col h-full overflow-hidden">
          {selectedPerfil ? (
            <>
              <div className="p-4 border-b border-gray-200 bg-white flex justify-between items-center">
                <h2 className="text-lg font-black text-gray-800 flex items-center uppercase">
                  Permisos de Acceso para: <span className="text-karmac-red ml-2">{selectedPerfil.nombre}</span>
                </h2>
                <button onClick={() => setIsReglaModalOpen(true)} className="px-4 py-2 bg-gray-800 text-white flex items-center justify-center rounded-lg hover:bg-black transition text-sm font-medium shadow-sm">
                  <FiClock className="mr-2" /> Añadir Permiso Horario
                </button>
              </div>
              <div className="flex-1 overflow-y-auto bg-gray-50 p-6 custom-scrollbar">
                {reglas.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-gray-400">
                        <FiClock size={48} className="mb-4 text-gray-200"/>
                        <p className="text-lg font-medium">Este rol no tiene permisos asignados.</p>
                        <p className="text-sm">Agrega reglas horarias para permitir su ingreso.</p>
                    </div>
                ) : (
                   <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                     {reglas.map(r => (
                        <div key={r.id} className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm hover:shadow-md transition-shadow relative group">
                            <button onClick={() => handleBorrarRegla(r.id)} className="absolute top-4 right-4 text-gray-300 hover:text-red-500 transition opacity-0 group-hover:opacity-100"><FiTrash2 size={18}/></button>
                            <h3 className="font-bold text-gray-800 text-lg mb-2">{r.nombre_rango || 'Horario Autorizado'}</h3>
                            <div className="flex items-center text-gray-600 font-mono text-xl mt-3">
                                <span className="bg-green-100 text-green-800 px-3 py-1 rounded-md">{r.hora_inicio.substring(0,5)}</span>
                                <span className="mx-3 text-gray-400">-</span>
                                <span className="bg-red-100 text-red-800 px-3 py-1 rounded-md">{r.hora_fin.substring(0,5)}</span>
                            </div>
                        </div>
                     ))}
                   </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-gray-400 p-8 text-center bg-gray-50">
              <FiShield size={64} className="mb-6 text-gray-200"/>
              <h2 className="text-2xl font-bold text-gray-300 mb-2">Ningún Rol Seleccionado</h2>
              <p>Selecciona un rol del panel izquierdo para gestionar a qué hora se le permite el acceso a los empleados bajo dicho rol.</p>
            </div>
          )}
        </div>

      </div>

      {/* MODAL NUEVO PERFIL */}
      {isPerfilModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 blur-sm-bg">
          <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-sm animate-fade-in">
             <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-bold text-gray-800">Crear Rol de Usuario</h3>
                <button onClick={() => setIsPerfilModalOpen(false)} className="text-gray-400 hover:text-red-500"><FiX size={20}/></button>
             </div>
             <form onSubmit={handleCrearPerfil}>
                 <label className="block text-sm font-medium text-gray-700 mb-1">Nombre del Rol</label>
                 <input type="text" autoFocus required value={nuevoPerfilNombre} onChange={(e) => setNuevoPerfilNombre(e.target.value)} placeholder="Ej. Visita o Contratista" className="w-full border border-gray-300 rounded-lg p-2 focus:ring-2 focus:ring-red-500 mb-6 outline-none"/>
                 <button type="submit" className="w-full bg-karmac-red text-white py-2 rounded-lg font-medium hover:bg-red-700 flex justify-center items-center">
                    <FiSave className="mr-2"/> Guardar Rol
                 </button>
             </form>
          </div>
        </div>
      )}

      {/* MODAL NUEVA REGLA */}
      {isReglaModalOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black bg-opacity-50">
          <div className="bg-white h-full shadow-2xl p-6 w-full max-w-md animate-fade-in flex flex-col">
             <div className="flex justify-between items-center pb-4 border-b border-gray-100 mb-6">
                <h3 className="text-lg font-bold text-gray-800 uppercase tracking-widest">Añadir Rango Horario</h3>
                <button onClick={() => setIsReglaModalOpen(false)} className="text-gray-400 hover:text-red-500"><FiX size={24}/></button>
             </div>
             
             <div className="bg-red-50 text-red-800 p-3 rounded-lg text-sm mb-6 flex items-start border border-red-100">
                <FiClock className="mt-1 mr-2 flex-shrink-0"/> 
                <p>Otorga acceso al <b>{selectedPerfil?.nombre}</b> durante este recuadro temporal exacto.</p>
             </div>

             <form onSubmit={handleCrearRegla} className="flex-1 flex flex-col">
                 <div className="mb-5">
                    <label className="block text-sm font-bold text-gray-700 mb-1">Nombre Descriptivo</label>
                    <input type="text" autoFocus required value={nuevaRegla.nombre_rango} onChange={(e) => setNuevaRegla({...nuevaRegla, nombre_rango: e.target.value})} placeholder="Ej. Almuerzo Turno 1" className="w-full border border-gray-300 rounded-lg p-3 text-lg focus:ring-2 focus:ring-red-500 outline-none"/>
                 </div>
                 
                 <div className="grid grid-cols-2 gap-4 mb-6">
                     <div>
                        <label className="block text-sm font-bold text-gray-700 mb-1 text-green-700">Abre Acceso</label>
                        <input type="time" required value={nuevaRegla.hora_inicio} onChange={(e) => setNuevaRegla({...nuevaRegla, hora_inicio: e.target.value})} className="w-full border border-gray-300 rounded-lg p-3 text-xl font-mono focus:ring-2 focus:ring-green-500 outline-none"/>
                     </div>
                     <div>
                        <label className="block text-sm font-bold text-gray-700 mb-1 text-red-700">Cierra Acceso</label>
                        <input type="time" required value={nuevaRegla.hora_fin} onChange={(e) => setNuevaRegla({...nuevaRegla, hora_fin: e.target.value})} className="w-full border border-gray-300 rounded-lg p-3 text-xl font-mono focus:ring-2 focus:ring-red-500 outline-none"/>
                     </div>
                 </div>

                 <div className="mt-auto border-t border-gray-100 pt-6">
                    <button type="submit" className="w-full bg-gray-900 shadow-md text-white py-3 rounded-xl font-bold hover:bg-black uppercase tracking-wider flex justify-center items-center transition">
                        <FiSave className="mr-2"/> Habilitar Franja
                    </button>
                 </div>
             </form>
          </div>
        </div>
      )}

      <style>{`
        .blur-sm-bg { backdrop-filter: blur(2px); }
        .custom-scrollbar::-webkit-scrollbar { width: 6px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #d1d5db; border-radius: 4px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #9ca3af; }
        @keyframes fadeIn { from { opacity: 0; transform: scale(0.98); } to { opacity: 1; transform: scale(1); } }
        .animate-fade-in { animation: fadeIn 0.2s ease-out forwards; }
      `}</style>
    </div>
  );
};

export default Perfiles;
