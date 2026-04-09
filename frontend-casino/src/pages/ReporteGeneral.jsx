import React, { useState, useEffect } from 'react';
import { FiDownload, FiSearch, FiRefreshCw, FiFilter, FiCalendar, FiMail } from 'react-icons/fi';

const ReporteGeneral = () => {
  const [logs, setLogs] = useState([]);
  const [filteredLogs, setFilteredLogs] = useState([]);
  const [valesList, setValesList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const API_URL = `http://${window.location.hostname}:3000`;

  const hoy = new Date();
  const localISO = (d) => { const z = d.getTimezoneOffset() * 60000; return new Date(d.getTime() - z).toISOString().split('T')[0]; };
  
  const [rango, setRango] = useState({
    inicio: localISO(new Date(hoy.getFullYear(), hoy.getMonth(), 1)),
    fin: localISO(hoy)
  });

  const [busqueda, setBusqueda] = useState('');
  const [filtroVale, setFiltroVale] = useState('');

  const fetchData = async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams(rango).toString();
      const response = await fetch(`${API_URL}/api/reporte/data?${query}`);
      const data = await response.json();
      setLogs(data.logs || []);
      setFilteredLogs(data.logs || []);
      setValesList(data.vales || []);
    } catch (error) { console.error("Error:", error); } 
    finally { setLoading(false); }
  };

  const triggerSync = async () => {
    setSyncing(true);
    try { await fetch(`${API_URL}/sync`); await fetchData(); } 
    catch (error) { console.error("Error:", error); } 
    finally { setSyncing(false); }
  };

  useEffect(() => { fetchData().then(() => triggerSync()); }, []);

  useEffect(() => {
    let temp = logs;
    if (busqueda) {
      temp = temp.filter(l => l.nombre_completo.toLowerCase().includes(busqueda.toLowerCase()) || String(l.zk_id).includes(busqueda));
    }
    if (filtroVale) {
      const valeObj = valesList.find(v => String(v.id) === filtroVale);
      if (valeObj) temp = temp.filter(l => l.nombre_vale === valeObj.nombre);
      else if (filtroVale === 'null') temp = temp.filter(l => !l.nombre_vale || l.nombre_vale === 'Sin Vale');
    }
    setFilteredLogs(temp);
  }, [busqueda, filtroVale, logs]);

  const descargarExcel = () => {
    const query = new URLSearchParams({ inicio: rango.inicio, fin: rango.fin, usuario: busqueda, vale_id: filtroVale }).toString();
    window.location.href = `${API_URL}/reporte/descargar?${query}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-center border-b border-gray-200 pb-4 gap-4">
        <div><h1 className="text-2xl font-bold text-gray-800">Reporte General</h1><p className="text-sm text-gray-500">Consulta detallada de asistencias</p></div>
        <button onClick={triggerSync} disabled={syncing} className={`btn-primary ${syncing ? 'bg-blue-400' : 'bg-blue-600 hover:bg-blue-700'}`}><FiRefreshCw className={`mr-2 ${syncing ? 'animate-spin' : ''}`} />{syncing ? 'Sincronizando...' : 'Sincronizar Ahora'}</button>
      </div>

      <div className="bg-white p-5 rounded-xl shadow-sm border border-gray-200">
        <div className="flex flex-col xl:flex-row gap-6 justify-between items-end">
            <div className="flex gap-4 items-end bg-gray-50 p-3 rounded-lg border border-gray-100 w-full xl:w-auto">
                <div className="flex-1 w-full"><label className="text-xs font-bold text-gray-500 uppercase flex items-center gap-1 mb-1"><FiCalendar/> Desde</label><input type="date" value={rango.inicio} onChange={e => setRango({...rango, inicio: e.target.value})} className="input-style" /></div>
                <div className="flex-1 w-full"><label className="text-xs font-bold text-gray-500 uppercase flex items-center gap-1 mb-1"><FiCalendar/> Hasta</label><input type="date" value={rango.fin} onChange={e => setRango({...rango, fin: e.target.value})} className="input-style" /></div>
                <button onClick={fetchData} className="btn-primary bg-gray-700 hover:bg-gray-800 h-[38px] w-full sm:w-auto">Cargar</button>
            </div>
            <div className="flex flex-col sm:flex-row gap-4 flex-1 w-full">
                <div className="flex-1"><label className="text-xs font-bold text-gray-500 uppercase flex items-center gap-1 mb-1"><FiSearch/> Buscar</label><input type="text" placeholder="Nombre, ID, Área..." value={busqueda} onChange={e => setBusqueda(e.target.value)} className="input-style w-full border-blue-300 focus:ring-blue-500" /></div>
                <div className="sm:w-48"><label className="text-xs font-bold text-gray-500 uppercase flex items-center gap-1 mb-1"><FiFilter/> Tipo Vale</label><select value={filtroVale} onChange={e => setFiltroVale(e.target.value)} className="input-style w-full"><option value="">Todos</option>{valesList.map(v => <option key={v.id} value={v.id}>{v.nombre}</option>)}</select></div>
            </div>
            <button onClick={descargarExcel} className="btn-primary bg-green-600 hover:bg-green-700 h-[38px] w-full xl:w-auto"><FiDownload className="mr-2" /> Exportar</button>
            <button 
                onClick={async () => {
                if (!window.confirm(`¿Enviar reporte de prueba por correo para el día ${rango.inicio}?`)) return;
                try {
                    const res = await fetch(`${API_URL}/api/reporte/enviar-prueba`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ fecha: rango.inicio, vale_id: filtroVale })
                    });
                    if (res.ok) alert("✅ Reporte enviado correctamente");
                    else { const err = await res.json(); alert("⚠️ Error: " + err.error); }
                } catch (e) { alert("❌ Error de conexión"); }
                }}
                className="btn-primary bg-indigo-600 hover:bg-indigo-700 h-[38px] w-full xl:w-auto"
                title="Enviar reporte de la fecha 'Desde' por correo"
            >
                <FiMail className="mr-2" /> Enviar por Email
            </button>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="p-3 bg-gray-50 border-b border-gray-200 flex justify-between items-center"><span className="text-xs font-bold text-gray-500 uppercase">Registros encontrados: {filteredLogs.length}</span></div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-800 text-white"><tr>{['Fecha Hora', 'ID', 'RUT', 'Nombre Completo', 'Vale / Turno', 'Área', 'Evento'].map(h => (<th key={h} className="px-6 py-3 text-left text-xs font-bold uppercase tracking-wider">{h}</th>))}</tr></thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {loading ? <tr><td colSpan="7" className="p-10 text-center text-gray-500">Cargando...</td></tr> : 
               filteredLogs.length === 0 ? <tr><td colSpan="7" className="p-10 text-center text-gray-500 italic">No hay resultados.</td></tr> :
               filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-red-50 transition-colors">
                    <td className="px-6 py-3 text-sm text-gray-600 font-mono whitespace-nowrap">{log.fecha_hora}</td>
                    <td className="px-6 py-3 text-sm font-bold text-gray-800">{log.zk_id}</td>
                    <td className="px-6 py-3 text-sm text-gray-600 font-medium">{log.rut || '-'}</td>
                    <td className="px-6 py-3 text-sm text-gray-800 font-medium">{log.nombre_completo}</td>
                    <td className="px-6 py-3">{log.nombre_vale ? <span className="bg-blue-50 text-blue-700 px-2 py-1 rounded text-xs font-bold border border-blue-200">{log.nombre_vale}</span> : <span className="text-gray-300 text-xs">-</span>}</td>
                    <td className="px-6 py-3 text-sm text-gray-500 font-mono text-xs">{log.area_codigo ? `[${log.area_codigo}] ` : ''}{log.area || '-'}</td>
                    <td className="px-6 py-3"><span className="bg-green-100 text-green-700 px-2 py-1 rounded-full text-xs font-bold">Entrada</span></td>
                  </tr>
               ))}
            </tbody>
          </table>
        </div>
      </div>
      <style>{`.input-style { width: 100%; padding: 8px 12px; border: 1px solid #e2e8f0; border-radius: 6px; font-size: 0.875rem; outline: none; transition: border-color 0.2s; } .input-style:focus { border-color: #D71920; box-shadow: 0 0 0 1px #D71920; } .btn-primary { display: flex; align-items: center; justify-content: center; padding: 8px 16px; border-radius: 6px; color: white; font-weight: 600; font-size: 0.875rem; border: none; cursor: pointer; transition: all 0.2s; box-shadow: 0 1px 2px rgba(0,0,0,0.05); min-width: 100px; } .btn-primary:hover { opacity: 0.9; transform: translateY(-1px); }`}</style>
    </div>
  );
};

export default ReporteGeneral;