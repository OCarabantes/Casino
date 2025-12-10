import React, { useState, useEffect, useRef } from 'react';
import { FiSearch, FiUserPlus, FiEdit3, FiSave, FiX, FiRefreshCw, FiBriefcase, FiMapPin, FiUser } from 'react-icons/fi';

const Usuarios = () => {
  const [users, setUsers] = useState([]);
  const [areas, setAreas] = useState([]);
  const [cargos, setCargos] = useState([]);
  const [perfiles, setPerfiles] = useState([]);
  const [loading, setLoading] = useState(true);

  const initialForm = { zk_id: '', nombre_completo: '', perfil_id: 1, centro_costo_id: '', cargo_id: '' };
  const [formData, setFormData] = useState(initialForm);
  
  const [areaSearch, setAreaSearch] = useState('');
  const [cargoSearch, setCargoSearch] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [showAreaSuggestions, setShowAreaSuggestions] = useState(false);
  const [showCargoSuggestions, setShowCargoSuggestions] = useState(false);

  const areaRef = useRef(null);
  const cargoRef = useRef(null);
  const API_URL = `http://${window.location.hostname}:3000`;

  const fetchData = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/usuarios`);
      const data = await response.json();
      setUsers(data.users || []);
      setAreas(data.areas || []);
      setPerfiles(data.perfiles || []);
      setCargos(data.cargos || []);
    } catch (error) { console.error(error); } finally { setLoading(false); }
  };

  useEffect(() => { 
    fetchData();
    const handleClickOutside = (event) => {
      if (areaRef.current && !areaRef.current.contains(event.target)) setShowAreaSuggestions(false);
      if (cargoRef.current && !cargoRef.current.contains(event.target)) setShowCargoSuggestions(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // --- FUNCIÓN GUARDAR EN RELOJ Y BD ---
  const handleSubmit = async (e) => {
    e.preventDefault();
    if(!window.confirm(`¿Confirmas actualizar al usuario ${formData.nombre_completo} en el reloj físico?`)) return;

    try {
      // Usamos la nueva ruta que actualiza el ZK
      const res = await fetch(`${API_URL}/api/zk/editar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });
      const result = await res.json();
      
      if (res.ok) { 
        alert('✅ Éxito: ' + result.message);
        fetchData(); 
        handleClear(); 
      }
      else { 
        alert('⚠️ Error: ' + result.error); 
      }
    } catch (error) { alert('Error de conexión'); }
  };

  const filteredAreas = areas.filter(a => a.nombre.toLowerCase().includes(areaSearch.toLowerCase()) || a.codigo.toLowerCase().includes(areaSearch.toLowerCase()));
  const filteredCargos = cargos.filter(c => c.nombre.toLowerCase().includes(cargoSearch.toLowerCase()));
  const filteredUsers = users.filter(u => u.nombre_completo.toLowerCase().includes(searchTerm.toLowerCase()) || String(u.zk_id).includes(searchTerm));

  const selectArea = (area) => { setFormData({ ...formData, centro_costo_id: area.id }); setAreaSearch(`[${area.codigo}] ${area.nombre}`); setShowAreaSuggestions(false); };
  const selectCargo = (cargo) => { setFormData({ ...formData, cargo_id: cargo.id }); setCargoSearch(cargo.nombre); setShowCargoSuggestions(false); };

  const handleEdit = (user) => {
    setFormData({
      zk_id: user.zk_id,
      nombre_completo: user.nombre_completo,
      perfil_id: user.perfil_id || 1,
      centro_costo_id: user.area_id || '',
      cargo_id: user.cargo_id || ''
    });
    setAreaSearch(user.area_id ? `[${user.area_codigo}] ${user.area_nombre}` : '');
    setCargoSearch(user.cargo_nombre || '');
  };

  const handleClear = () => { setFormData(initialForm); setAreaSearch(''); setCargoSearch(''); };

  return (
    <div className="flex flex-col xl:flex-row gap-6 h-[calc(100vh-100px)]">
      
      <div className="w-full xl:w-1/3 min-w-[350px]">
        <div className="bg-white p-6 rounded-xl shadow-md border border-gray-200 h-full flex flex-col sticky top-6 overflow-visible z-50">
          <div className="flex justify-between mb-6 border-b pb-4">
            <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2"><FiUserPlus className="text-karmac-red"/> {formData.zk_id ? 'Editar' : 'Nuevo'}</h2>
            <button onClick={handleClear}><FiX size={20} className="text-gray-400 hover:text-red-500"/></button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5 flex-grow relative">
            <div><label className="label-std">ID Reloj</label><input type="number" value={formData.zk_id} onChange={e=>setFormData({...formData,zk_id:e.target.value})} className="input-style font-bold" required /></div>
            <div><label className="label-std">Nombre</label><input type="text" value={formData.nombre_completo} onChange={e=>setFormData({...formData,nombre_completo:e.target.value.toUpperCase()})} className="input-style pl-10" required /><FiUser className="absolute left-3 top-[98px] text-gray-400"/></div>
            
            <div ref={cargoRef} className="relative">
                <label className="label-std">Cargo</label>
                <input type="text" value={cargoSearch} onChange={e=>{setCargoSearch(e.target.value); setShowCargoSuggestions(true);}} onFocus={()=>setShowCargoSuggestions(true)} className="input-style pl-10" placeholder="Buscar..." />
                <FiBriefcase className="absolute left-3 top-9 text-gray-400"/>
                {showCargoSuggestions && (<ul className="dropdown-list">{filteredCargos.length > 0 ? filteredCargos.map(c => <li key={c.id} onClick={()=>selectCargo(c)}>{c.nombre}</li>) : <li className="no-result">Sin resultados</li>}</ul>)}
            </div>

            <div className="grid grid-cols-2 gap-4">
                <div><label className="label-std">Perfil</label><select value={formData.perfil_id} onChange={e=>setFormData({...formData,perfil_id:e.target.value})} className="input-style">{perfiles.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></div>
                <div ref={areaRef} className="relative">
                    <label className="label-std">Área</label>
                    <input type="text" value={areaSearch} onChange={e=>{setAreaSearch(e.target.value); setShowAreaSuggestions(true);}} onFocus={()=>setShowAreaSuggestions(true)} className="input-style pl-10" placeholder="Buscar..." />
                    <FiMapPin className="absolute left-3 top-9 text-gray-400"/>
                    {showAreaSuggestions && (<ul className="dropdown-list" style={{width:'200%'}}>{filteredAreas.length > 0 ? filteredAreas.map(a => <li key={a.id} onClick={()=>selectArea(a)}><span className="text-red-600 font-bold">{a.codigo}</span> - {a.nombre}</li>) : <li className="no-result">Sin resultados</li>}</ul>)}
                </div>
            </div>

            <button type="submit" className="btn-primary w-full py-3 mt-4"><FiSave className="mr-2"/> GUARDAR Y ACTUALIZAR RELOJ</button>
          </form>
        </div>
      </div>

      <div className="w-full xl:w-2/3 bg-white rounded-xl shadow-md border border-gray-200 overflow-hidden flex flex-col z-0">
        <div className="p-4 border-b flex justify-between items-center bg-gray-50"><h3 className="font-bold text-gray-700 flex gap-2"><FiRefreshCw onClick={fetchData} className="cursor-pointer hover:text-blue-500"/> Empleados ({users.length})</h3><div className="relative w-64"><FiSearch className="absolute left-3 top-3 text-gray-400"/><input type="text" placeholder="Buscar..." value={searchTerm} onChange={e=>setSearchTerm(e.target.value)} className="input-style pl-10"/></div></div>
        <div className="flex-grow overflow-auto">
          <table className="min-w-full divide-y divide-gray-100">
            <thead className="bg-gray-100 sticky top-0"><tr><th className="px-6 py-3 text-left text-xs font-bold uppercase text-gray-500">ID</th><th className="px-6 py-3 text-left text-xs font-bold uppercase text-gray-500">Nombre</th><th className="px-6 py-3 text-left text-xs font-bold uppercase text-gray-500">Cargo</th><th className="px-6 py-3 text-left text-xs font-bold uppercase text-gray-500">Área</th><th className="px-6 py-3"></th></tr></thead>
            <tbody>
              {filteredUsers.map(u => (
                <tr key={u.zk_id} className="hover:bg-red-50 cursor-pointer" onClick={()=>handleEdit(u)}>
                  <td className="px-6 py-3 font-bold text-gray-700">{u.zk_id}</td>
                  <td className="px-6 py-3 text-sm">{u.nombre_completo}</td>
                  <td className="px-6 py-3 text-xs font-bold text-blue-600">{u.cargo_nombre || '-'}</td>
                  <td className="px-6 py-3 text-xs text-gray-500">{u.area_codigo ? `[${u.area_codigo}] ${u.area_nombre}` : '-'}</td>
                  <td className="px-6 py-3 text-right"><FiEdit3 className="text-gray-400"/></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <style>{`.label-std{font-size:0.75rem; font-weight:700; color:#6b7280; text-transform:uppercase; display:block; margin-bottom:4px;} .input-style{width:100%; padding:10px 12px; border:1px solid #e5e7eb; border-radius:6px; font-size:0.875rem; outline:none; transition:all 0.2s;} .input-style:focus{border-color:#D71920; ring:1px #D71920;} .pl-10{padding-left:2.5rem!important;} .btn-primary{display:flex; align-items:center; justify-content:center; background:#D71920; color:white; font-weight:bold; border-radius:6px; transition:0.2s; border:none; cursor:pointer;} .btn-primary:hover{background:#b31217;} .dropdown-list{position:absolute;z-index:9999;left:0;right:0;top:100%;background:white;border:1px solid #e5e7eb;border-radius:0 0 8px 8px;max-height:200px;overflow-y:auto;box-shadow:0 10px 15px -3px rgba(0,0,0,0.1);} .dropdown-list li{padding:8px 12px;cursor:pointer;font-size:0.85rem;border-bottom:1px solid #f3f4f6;} .dropdown-list li:hover{background-color:#fef2f2;} .no-result{padding:8px;color:#9ca3af;font-style:italic;}`}</style>
    </div>
  );
};
export default Usuarios;