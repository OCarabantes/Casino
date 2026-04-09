import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { FiSearch, FiUserPlus, FiEdit3, FiTrash2, FiSave, FiX, FiRefreshCw, FiBriefcase, FiMapPin, FiUser, FiActivity } from 'react-icons/fi';

const Usuarios = () => {
  const [users, setUsers] = useState([]);
  const [areas, setAreas] = useState([]);
  const [cargos, setCargos] = useState([]);
  const [perfiles, setPerfiles] = useState([]);
  const [vales, setVales] = useState([]);
  const [limites, setLimites] = useState({});
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();

  const initialForm = { zk_id: '', rut: '', nombre_completo: '', perfil_id: 1, centro_costo_id: '', cargo_id: '', cargo: '', activo: 1 };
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
      setVales(data.vales || []);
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

  // --- FUNCIÓN VALIDAR RUT ---
  const validarRut = (rutCompleto) => {
    if (!rutCompleto) return false;
    // Limpiar puntos y guiones intermedios, dejar solo números y el dígito verificador final
    const cleanRut = rutCompleto.replace(/\./g, '').replace(/ /g, '');
    if (!/^[0-9]+[-|‐]{1}[0-9kK]{1}$/.test(cleanRut)) return false;
    
    let [rut, dv] = cleanRut.split('-');
    dv = dv.toLowerCase();
    
    let suma = 0;
    let mul = 2;
    for (let i = rut.length - 1; i >= 0; i--) {
        suma += parseInt(rut[i]) * mul;
        mul = (mul === 7) ? 2 : mul + 1;
    }
    
    let res = 11 - (suma % 11);
    let dvEsperado = res === 11 ? '0' : res === 10 ? 'k' : res.toString();
    
    return dv === dvEsperado;
  };

  // --- FUNCIÓN GUARDAR EN BD ---
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (formData.rut && !validarRut(formData.rut)) {
      alert("⚠️ El RUT ingresado no es válido. Formato esperado: 12345678-9");
      return;
    }

    if(!window.confirm(`¿Confirmas guardar los datos del empleado ${formData.nombre_completo} en la base de datos?`)) return;

    try {
      // Usamos la nueva ruta que actualiza el ZK
      const res = await fetch(`${API_URL}/api/zk/editar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });
      const result = await res.json();
      
      if (res.ok) { 
        const limitesArray = Object.keys(limites)
           .filter(id => limites[id] !== '')
           .map(id => ({ vale_tipo_id: parseInt(id), cantidad: limites[id] }));
        
        await fetch(`${API_URL}/api/usuarios/${formData.zk_id}/limites`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ limites: limitesArray })
        });

        alert('✅ Éxito: ' + result.message);
        fetchData(); 
        handleClear(); 
      }
      else { 
        alert('⚠️ Error: ' + result.error); 
      }
    } catch (error) { alert('Error de conexión'); }
  };

  const handleDelete = async (zk_id, nombre) => {
    const password = window.prompt(`⚠ ADVERTENCIA: Vas a DESACTIVAR al usuario ${nombre} (ID: ${zk_id}) de la base de datos y del reloj.\n\nPara confirmar, ingresa tu CONTRASEÑA de administrador:`);
    
    if (password === null) return; // Cancelado
    if (!password) {
      alert("Debes ingresar la contraseña para continuar.");
      return;
    }

    try {
      const res = await fetch(`${API_URL}/api/zk/usuarios/${zk_id}`, { 
        method: 'DELETE',
        headers: {
          'admin-user': user?.usuario || '',
          'admin-password': password
        }
      });
      const result = await res.json();
      
      if (res.ok) { 
        alert('✅ Éxito: ' + result.message);
        fetchData();
        if(formData.zk_id == zk_id) handleClear();
      }
      else { 
        alert('⚠️ Error: ' + (result.error || result.message)); 
      }
    } catch (error) { alert('Error de conexión al desactivar'); }
  };

  const handleReactivate = async (zk_id, nombre) => {
    if(!window.confirm(`¿Deseas REACTIVAR al usuario ${nombre} (ID: ${zk_id})?`)) return;

    try {
      const res = await fetch(`${API_URL}/api/zk/usuarios/${zk_id}/activar`, { method: 'POST' });
      const result = await res.json();
      if (res.ok) {
        alert('✅ Usuario reactivado');
        fetchData();
      } else {
        alert('⚠️ Error: ' + result.error);
      }
    } catch (e) { alert('Error de conexión'); }
  };

  const filteredAreas = areas.filter(a => {
    const search = areaSearch.toLowerCase();
    return a.nombre.toLowerCase().includes(search) || 
           a.codigo.toLowerCase().includes(search) ||
           `[${a.codigo}] ${a.nombre}`.toLowerCase().includes(search);
  });

  const filteredCargos = cargos.filter(c => {
    const search = cargoSearch.toLowerCase();
    return c.nombre.toLowerCase().includes(search);
  });
  const filteredUsers = users.filter(u => u.nombre_completo.toLowerCase().includes(searchTerm.toLowerCase()) || String(u.zk_id).includes(searchTerm));

  const selectArea = (area) => { 
    setFormData({ ...formData, centro_costo_id: area.id }); 
    setAreaSearch(`[${area.codigo}] ${area.nombre}`); 
    setShowAreaSuggestions(false); 
  };
  const selectCargo = (cargo) => { 
    setFormData({ ...formData, cargo_id: cargo.id, cargo: cargo.nombre }); 
    setCargoSearch(cargo.nombre); 
    setShowCargoSuggestions(false); 
  };

  const clearCargo = () => { 
    setFormData({ ...formData, cargo_id: '', cargo: '' }); 
    setCargoSearch(''); 
    setShowCargoSuggestions(false);
  };
  const clearArea = () => { 
    setFormData({ ...formData, centro_costo_id: '' }); 
    setAreaSearch(''); 
    setShowAreaSuggestions(false);
  };

  const handleEdit = async (user) => {
    setFormData({
      zk_id: user.zk_id,
      rut: user.rut || '',
      nombre_completo: user.nombre_completo,
      perfil_id: user.perfil_id || 1,
      centro_costo_id: user.centro_costo_id || '',
      cargo_id: user.cargo_id || '',
      cargo: user.cargo || '',
      activo: user.activo !== undefined ? user.activo : 1
    });
    setAreaSearch(user.area_id ? `[${user.area_codigo}] ${user.area_nombre}` : '');
    setCargoSearch(user.cargo_nombre || '');
    
    try {
      const res = await fetch(`${API_URL}/api/usuarios/${user.zk_id}/limites`);
      const data = await res.json();
      const newLimites = {};
      data.forEach(l => { newLimites[l.vale_tipo_id] = l.cantidad; });
      setLimites(newLimites);
    } catch(e) {}
  };

  const handleClear = () => { setFormData(initialForm); setAreaSearch(''); setCargoSearch(''); setLimites({}); };

  return (
    <div className="flex flex-col xl:flex-row gap-6 h-[calc(100vh-100px)]">
      
      <div className="w-full xl:w-1/3 min-w-[350px]">
        <div className="bg-white p-6 rounded-xl shadow-md border border-gray-200 h-full flex flex-col sticky top-6 overflow-visible z-50">
          <div className="flex justify-between mb-6 border-b pb-4">
            <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2"><FiUserPlus className="text-karmac-red"/> {formData.zk_id ? 'Editar' : 'Nuevo'}</h2>
            <button onClick={handleClear}><FiX size={20} className="text-gray-400 hover:text-red-500"/></button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5 flex-grow relative">
            <div className="grid grid-cols-2 gap-4">
               <div><label className="label-std">ID Reloj</label><input type="number" value={formData.zk_id} onChange={e=>setFormData({...formData,zk_id:e.target.value})} className="input-style font-bold" required /></div>
               <div><label className="label-std">RUT</label><input type="text" value={formData.rut} onChange={e=>setFormData({...formData,rut:e.target.value})} className="input-style" placeholder="12345678-9" /></div>
            </div>
            <div className="relative"><label className="label-std">Nombre</label><input type="text" value={formData.nombre_completo} onChange={e=>setFormData({...formData,nombre_completo:e.target.value.toUpperCase()})} className="input-style pl-10" required /><FiUser className="absolute left-3 top-9 text-gray-400 pointer-events-none"/></div>
            
            <div ref={cargoRef} className="relative">
                <label className="label-std">Cargo</label>
                <div className="relative">
                    <input 
                      type="text" 
                      value={cargoSearch} 
                      onChange={e => {
                        const val = e.target.value;
                        setCargoSearch(val); 
                        setFormData({...formData, cargo: val, cargo_id: ''}); 
                        setShowCargoSuggestions(true);
                      }} 
                      onFocus={() => {
                        setCargoSearch(''); // Limpiar para mostrar todos al enfocar
                        setShowCargoSuggestions(true);
                      }} 
                      className="input-style pl-10 pr-10" 
                      placeholder="Buscar o escribir cargo..." 
                    />
                    <FiBriefcase className="absolute left-3 top-3 text-gray-400 pointer-events-none"/>
                    {cargoSearch && (
                        <button type="button" onClick={clearCargo} className="absolute right-3 top-3 text-gray-400 hover:text-red-500">
                            <FiX size={16} />
                        </button>
                    )}
                </div>
                {showCargoSuggestions && (
                  <ul className="dropdown-list">
                    {filteredCargos.length > 0 ? (
                      filteredCargos.map(c => <li key={c.id} onClick={() => selectCargo(c)}>{c.nombre}</li>)
                    ) : (
                      <li className="no-result">{cargoSearch ? "Sin resultados (se guardará como texto libre)" : "Cargando cargos..."}</li>
                    )}
                  </ul>
                )}
            </div>

            <div className="grid grid-cols-2 gap-4">
                <div><label className="label-std">Perfil</label><select value={formData.perfil_id} onChange={e=>setFormData({...formData,perfil_id:e.target.value})} className="input-style">{perfiles.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></div>
                <div ref={areaRef} className="relative">
                    <label className="label-std">Área</label>
                    <div className="relative">
                        <input 
                          type="text" 
                          value={areaSearch} 
                          onChange={e => {
                            const val = e.target.value;
                            setAreaSearch(val); 
                            setFormData({...formData, centro_costo_id: ''}); // Limpiar ID si se escribe manualmente
                            setShowAreaSuggestions(true);
                          }} 
                          onFocus={() => {
                            setAreaSearch(''); // Limpiar para mostrar todos al enfocar
                            setShowAreaSuggestions(true);
                          }} 
                          className="input-style pl-10 pr-10" 
                          placeholder="Buscar área..." 
                        />
                        <FiMapPin className="absolute left-3 top-3 text-gray-400 pointer-events-none"/>
                        {areaSearch && (
                            <button type="button" onClick={clearArea} className="absolute right-3 top-3 text-gray-400 hover:text-red-500">
                                <FiX size={16} />
                            </button>
                        )}
                    </div>
                    {showAreaSuggestions && (
                      <ul className="dropdown-list" style={{width:'200%'}}>
                        {filteredAreas.length > 0 ? (
                          filteredAreas.map(a => (
                            <li key={a.id} onClick={() => selectArea(a)}>
                              <span className="text-red-600 font-bold">{a.codigo}</span> - {a.nombre}
                            </li>
                          ))
                        ) : (
                          <li className="no-result">{areaSearch ? "Sin resultados" : "Cargando áreas..."}</li>
                        )}
                      </ul>
                    )}
                </div>
            </div>

            <div className="mt-4 border-t pt-4">
              <h3 className="font-bold text-gray-700 mb-3 flex items-center gap-2 text-sm uppercase"><FiActivity className="text-karmac-red" /> Límites Diarios</h3>
              <div className="grid grid-cols-2 gap-3 max-h-[150px] overflow-y-auto pr-2 custom-scrollbar">
                  {vales.map(v => (
                      <div key={v.id} className="flex flex-col bg-gray-50 p-2 rounded border border-gray-100">
                         <label className="text-[10px] font-bold text-gray-600 mb-1 truncate" title={v.nombre}>{v.nombre}</label>
                         <input type="number" min="0" placeholder="Ej: 1" 
                            value={limites[v.id] !== undefined ? limites[v.id] : ''}
                            onChange={e => setLimites({...limites, [v.id]: e.target.value === '' ? '' : parseInt(e.target.value)})}
                            className="input-style !py-1 !px-2 !text-sm" />
                      </div>
                  ))}
              </div>
              <p className="text-[10px] text-gray-400 mt-2 leading-tight">* Deja en blanco para aplicar límite por defecto (1 para General, sin límite para resto). 0 = prohibir.</p>
            </div>

            <button type="submit" className="btn-primary w-full py-3 mt-4"><FiSave className="mr-2"/> GUARDAR EMPLEADO</button>
          </form>
        </div>
      </div>

      <div className="w-full xl:w-2/3 bg-white rounded-xl shadow-md border border-gray-200 overflow-hidden flex flex-col z-0">
        <div className="p-4 border-b flex justify-between items-center bg-gray-50"><h3 className="font-bold text-gray-700 flex gap-2"><FiRefreshCw onClick={fetchData} className="cursor-pointer hover:text-blue-500"/> Empleados ({users.length})</h3><div className="relative w-64"><FiSearch className="absolute left-3 top-3 text-gray-400"/><input type="text" placeholder="Buscar..." value={searchTerm} onChange={e=>setSearchTerm(e.target.value)} className="input-style pl-10"/></div></div>
        <div className="flex-grow overflow-auto">
          <table className="min-w-full divide-y divide-gray-100">
            <thead className="bg-gray-100 sticky top-0"><tr><th className="px-6 py-3 text-left text-xs font-bold uppercase text-gray-500">ID</th><th className="px-6 py-3 text-left text-xs font-bold uppercase text-gray-500">RUT</th><th className="px-6 py-3 text-left text-xs font-bold uppercase text-gray-500">Nombre</th><th className="px-6 py-3 text-left text-xs font-bold uppercase text-gray-500">Cargo</th><th className="px-6 py-3 text-left text-xs font-bold uppercase text-gray-500">Área</th><th className="px-6 py-3"></th></tr></thead>
            <tbody>
              {filteredUsers.map(u => (
                <tr key={u.zk_id} className={`hover:bg-red-50 cursor-pointer ${u.activo === 0 ? 'bg-gray-50' : ''}`} onClick={()=>handleEdit(u)}>
                  <td className="px-6 py-3 font-bold text-gray-700">
                    <div className="flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${u.activo === 0 ? 'bg-gray-300' : 'bg-green-500'}`} title={u.activo === 0 ? 'Inactivo' : 'Activo'}></span>
                      {u.zk_id}
                    </div>
                  </td>
                  <td className="px-6 py-3 text-sm text-gray-500">{u.rut || '-'}</td>
                  <td className={`px-6 py-3 text-sm ${u.activo === 0 ? 'text-gray-400 line-through' : ''}`}>{u.nombre_completo}</td>
                  <td className="px-6 py-3 text-xs font-bold text-blue-600">{u.cargo_nombre || '-'}</td>
                  <td className="px-6 py-3 text-xs text-gray-500">{u.area_codigo ? `[${u.area_codigo}] ${u.area_nombre}` : '-'}</td>
                  <td className="px-6 py-3 text-right">
                    <button className="p-1"><FiEdit3 className="text-gray-400 hover:text-blue-500"/></button>
                    {u.activo === 0 ? (
                      <button className="p-1 ml-2" onClick={(e) => { e.stopPropagation(); handleReactivate(u.zk_id, u.nombre_completo); }} title="Reactivar">
                        <FiRefreshCw className="text-green-500 hover:text-green-700"/>
                      </button>
                    ) : (
                      <button className="p-1 ml-2" onClick={(e) => { e.stopPropagation(); handleDelete(u.zk_id, u.nombre_completo); }} title="Desactivar">
                        <FiTrash2 className="text-red-400 hover:text-red-600"/>
                      </button>
                    )}
                  </td>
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