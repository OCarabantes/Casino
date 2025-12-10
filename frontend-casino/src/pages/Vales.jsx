import React, { useState, useEffect } from 'react';
import { FiSettings, FiEdit3, FiTrash2, FiSave, FiX, FiClock, FiRefreshCw, FiLayers } from 'react-icons/fi';

const Vales = () => {
  const [vales, setVales] = useState([]);
  const [turnosList, setTurnosList] = useState([]);
  const [loading, setLoading] = useState(true);
  const initialForm = { id: '', nombre: '', hora_inicio: '', hora_termino: '', turno_id: '' };
  const [formData, setFormData] = useState(initialForm);

  const API_URL = `http://${window.location.hostname}:3000`;

  const fetchData = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/vales`);
      const data = await response.json();
      setVales(data.vales || []);
      setTurnosList(data.turnos || []);
    } catch (error) { console.error("Error:", error); } 
    finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_URL}/api/vales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });
      if (res.ok) { fetchData(); handleClear(); alert('Guardado OK'); }
      else alert('Error al guardar');
    } catch (error) { alert('Error de conexión'); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('¿Eliminar?')) return;
    try {
      const res = await fetch(`${API_URL}/api/vales/${id}`, { method: 'DELETE' });
      if (res.ok) fetchData();
    } catch (error) { alert('Error de conexión'); }
  };

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });
  const handleEdit = (vale) => { setFormData({ id: vale.id, nombre: vale.nombre, hora_inicio: vale.hora_inicio, hora_termino: vale.hora_termino, turno_id: vale.turno_id || '' }); };
  const handleClear = () => setFormData(initialForm);

  return (
    <div className="flex flex-col xl:flex-row gap-6 h-[calc(100vh-100px)]">
      {/* FORMULARIO */}
      <div className="w-full xl:w-1/3 min-w-[350px]">
        <div className="bg-white p-6 rounded-xl shadow-md border border-gray-200 h-full flex flex-col sticky top-6">
          <div className="flex justify-between mb-6 border-b pb-4">
            <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2"><FiSettings className="text-karmac-red"/> {formData.id ? 'Editar Vale' : 'Nuevo Vale'}</h2>
            <button onClick={handleClear}><FiX/></button>
          </div>
          <form onSubmit={handleSubmit} className="space-y-5 flex-grow">
            <div><label className="label-std">Nombre del Vale</label><input type="text" name="nombre" value={formData.nombre} onChange={handleChange} className="input-style font-bold" placeholder="Ej: ALMUERZO" required /></div>
            <div className="grid grid-cols-2 gap-4">
              <div className="relative"><label className="label-std">Inicio</label><FiClock className="absolute left-3 top-9 text-gray-400"/><input type="time" name="hora_inicio" value={formData.hora_inicio} onChange={handleChange} className="input-style pl-10" required /></div>
              <div className="relative"><label className="label-std">Fin</label><FiClock className="absolute left-3 top-9 text-gray-400"/><input type="time" name="hora_termino" value={formData.hora_termino} onChange={handleChange} className="input-style pl-10" required /></div>
            </div>
            <div><label className="label-std">Grupo / Turno</label><div className="relative"><FiLayers className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/><select name="turno_id" value={formData.turno_id} onChange={handleChange} className="input-style pl-10" required><option value="">-- Seleccionar Turno --</option>{turnosList.map(t => (<option key={t.id} value={t.id}>{t.nombre}</option>))}</select></div></div>
            <div className="pt-6 mt-auto"><button type="submit" className="btn-primary w-full py-3"><FiSave className="mr-2"/> GUARDAR</button></div>
          </form>
        </div>
      </div>
      {/* LISTA */}
      <div className="w-full xl:w-2/3 bg-white rounded-xl shadow-md border border-gray-200 overflow-hidden flex flex-col">
        <div className="p-4 border-b flex justify-between items-center bg-gray-50"><h3 className="font-bold text-gray-700 flex items-center gap-2"><FiRefreshCw onClick={fetchData} className="cursor-pointer hover:text-blue-500"/> Configuración ({vales.length})</h3></div>
        <div className="flex-grow overflow-auto">
          <table className="min-w-full divide-y divide-gray-100">
            <thead className="bg-gray-100 sticky top-0"><tr><th className="px-6 py-3 text-left text-xs font-bold uppercase text-gray-500">Nombre</th><th className="px-6 py-3 text-left text-xs font-bold uppercase text-gray-500">Horario</th><th className="px-6 py-3 text-left text-xs font-bold uppercase text-gray-500">Grupo</th><th className="px-6 py-3"></th></tr></thead>
            <tbody>{loading?<tr><td colSpan="4" className="p-10 text-center">Cargando...</td></tr>:vales.map((v)=>(<tr key={v.id} className="hover:bg-red-50 cursor-pointer" onClick={()=>handleEdit(v)}><td className="px-6 py-4 font-bold text-gray-800">{v.nombre}</td><td className="px-6 py-4 text-sm text-gray-600 font-mono"><span className="bg-gray-100 px-2 py-1 rounded border border-gray-200">{v.hora_inicio} - {v.hora_termino}</span></td><td className="px-6 py-4"><span className="px-2 py-1 rounded-md text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">{v.turno_nombre||'Sin Asignar'}</span></td><td className="px-6 py-4 text-right flex justify-end gap-2"><button onClick={(e)=>{e.stopPropagation();handleDelete(v.id)}} className="text-red-400 hover:text-red-600 p-2 rounded-full hover:bg-white shadow-sm"><FiTrash2/></button></td></tr>))}</tbody>
          </table>
        </div>
      </div>
      <style>{`.label-std{font-size:0.75rem; font-weight:700; color:#6b7280; text-transform:uppercase; display:block; margin-bottom:4px;} .input-style{width:100%; padding:10px 12px; border:1px solid #e5e7eb; border-radius:6px; font-size:0.875rem; outline:none;} .input-style:focus{border-color:#D71920; ring:1px #D71920;} .pl-10{padding-left:2.5rem!important;} .btn-primary{display:flex; align-items:center; justify-content:center; background:#D71920; color:white; font-weight:bold; border-radius:6px; transition:0.2s; border:none; cursor:pointer;} .btn-primary:hover{background:#b31217;}`}</style>
    </div>
  );
};

export default Vales;