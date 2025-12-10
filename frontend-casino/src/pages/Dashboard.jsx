import React, { useState, useEffect } from 'react';
import { FiDownload, FiSearch, FiClock, FiRefreshCw, FiCalendar, FiFilter } from 'react-icons/fi';

const Dashboard = () => {
  const [logs, setLogs] = useState([]);
  const [stats, setStats] = useState([]);
  const [valesList, setValesList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  // URL DINÁMICA
  const API_URL = `http://${window.location.hostname}:3000`;

  const hoy = new Date();
  const localISO = (d) => { const z = d.getTimezoneOffset() * 60000; return new Date(d.getTime() - z).toISOString().split('T')[0]; };
  
  const [filtros, setFiltros] = useState({
    inicio: localISO(hoy),
    fin: localISO(hoy),
    usuario: '',
    vale_id: ''
  });

  const [horaActual, setHoraActual] = useState(new Date());

  const fetchData = async () => {
    try {
      const query = new URLSearchParams(filtros).toString();
      const response = await fetch(`${API_URL}/api/dashboard?${query}`);
      const data = await response.json();

      setLogs(Array.isArray(data.logs) ? data.logs : []);
      setStats(Array.isArray(data.stats) ? data.stats : []);
      setValesList(Array.isArray(data.vales) ? data.vales : []);
      setLoading(false);
    } catch (error) {
      console.error("Error:", error);
      setLoading(false);
    }
  };

  const triggerSync = async () => {
    setSyncing(true);
    try {
      await fetch(`${API_URL}/sync`);
      setTimeout(() => { fetchData(); setSyncing(false); }, 2000);
    } catch (error) {
      console.error("Error en sync:", error);
      setSyncing(false);
    }
  };

  useEffect(() => {
    fetchData();
    const timer = setInterval(() => setHoraActual(new Date()), 1000);
    const autoRefresh = setInterval(fetchData, 10000);
    return () => { clearInterval(timer); clearInterval(autoRefresh); };
  }, []);

  const handleFilterChange = (e) => {
    setFiltros({ ...filtros, [e.target.name]: e.target.value });
  };

  const descargarExcel = () => {
    const query = new URLSearchParams(filtros).toString();
    window.location.href = `${API_URL}/reporte/descargar?${query}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-center bg-white p-4 rounded-xl shadow-sm border border-gray-200">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Panel de Control</h1>
          <p className="text-sm text-gray-500">Monitor en Tiempo Real</p>
        </div>
        <div className="mt-4 md:mt-0 flex items-center gap-3 bg-red-50 px-4 py-2 rounded-lg border border-red-100">
          <FiClock className="text-karmac-red h-5 w-5" />
          <div className="text-right">
            <span className="block text-xl font-bold text-karmac-red leading-none">{horaActual.toLocaleTimeString()}</span>
            <span className="text-xs text-gray-600 font-medium">{horaActual.toLocaleDateString()}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-lg shadow-sm border-l-4 border-l-gray-800 flex flex-col justify-between">
          <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">TOTAL FILTRADO</p>
          <p className="mt-1 text-3xl font-extrabold text-gray-800">
            {stats.reduce((acc, curr) => acc + (parseInt(curr.value) || 0), 0)}
          </p>
        </div>
        {stats.map((stat, index) => (
          <div key={index} className="bg-white p-5 rounded-lg shadow-sm border-l-4 border-l-blue-500 flex flex-col justify-between">
            <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">{stat.title}</p>
            <p className="mt-1 text-3xl font-extrabold text-gray-800">{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-white p-5 rounded-xl shadow-sm border border-gray-200">
        <div className="flex flex-col lg:flex-row gap-6 justify-between items-end">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 w-full lg:w-3/4">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-gray-500 uppercase"><FiCalendar className="inline mr-1"/>Desde</label>
              <input type="date" name="inicio" value={filtros.inicio} onChange={handleFilterChange} className="input-style" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-gray-500 uppercase"><FiCalendar className="inline mr-1"/>Hasta</label>
              <input type="date" name="fin" value={filtros.fin} onChange={handleFilterChange} className="input-style" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-gray-500 uppercase"><FiSearch className="inline mr-1"/>Usuario</label>
              <input type="text" name="usuario" value={filtros.usuario} onChange={handleFilterChange} placeholder="Nombre..." className="input-style" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-gray-500 uppercase"><FiFilter className="inline mr-1"/>Vale</label>
              <select name="vale_id" value={filtros.vale_id} onChange={handleFilterChange} className="input-style">
                <option value="">Todos</option>
                {valesList.map(v => <option key={v.id} value={v.id}>{v.nombre}</option>)}
              </select>
            </div>
          </div>
          <div className="flex gap-3 w-full lg:w-auto justify-end">
            <button onClick={() => {setLoading(true); fetchData();}} className="btn-action bg-gray-700 hover:bg-gray-800 text-white"><FiSearch className="text-lg" /> Filtrar</button>
            <button onClick={descargarExcel} className="btn-action bg-green-600 hover:bg-green-700 text-white"><FiDownload className="text-lg" /> Excel</button>
            <button onClick={triggerSync} disabled={syncing} className={`btn-action text-white ${syncing ? 'bg-blue-400' : 'bg-blue-600 hover:bg-blue-700'}`}><FiRefreshCw className={`text-lg ${syncing ? 'animate-spin' : ''}`} /> {syncing ? '...' : 'Sync'}</button>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-800 text-white">
              <tr>{['Fecha Hora', 'ID', 'Nombre Completo', 'Vale / Turno', 'Área', 'Evento'].map(h => (<th key={h} className="px-6 py-4 text-left text-xs font-bold uppercase tracking-wider whitespace-nowrap">{h}</th>))}</tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {loading ? <tr><td colSpan="6" className="p-8 text-center text-gray-500">Cargando...</td></tr> : 
               logs.length === 0 ? <tr><td colSpan="6" className="p-8 text-center text-gray-500">No hay registros.</td></tr> :
               logs.map((log) => (
                  <tr key={log.id} className="hover:bg-red-50 transition-colors group">
                    <td className="px-6 py-4 text-sm text-gray-600 font-mono whitespace-nowrap">{log.fecha_hora}</td>
                    <td className="px-6 py-4 text-sm font-bold text-gray-800 group-hover:text-karmac-red transition-colors">{log.zk_id}</td>
                    <td className="px-6 py-4 text-sm text-gray-800 font-medium">{log.nombre_completo}</td>
                    <td className="px-6 py-4">{log.nombre_vale ? <span className="bg-blue-50 text-blue-700 px-3 py-1 rounded-md text-xs font-bold border border-blue-200 inline-flex items-center gap-1">{log.nombre_vale} {log.horario && <span className="text-gray-400 font-normal ml-1 hidden sm:inline">({log.horario})</span>}</span> : <span className="text-gray-300 text-xs italic">-</span>}</td>
                    <td className="px-6 py-4 text-sm text-gray-500 font-mono text-xs">{log.area_codigo ? <span className="bg-gray-100 px-1 rounded mr-1">{log.area_codigo}</span> : ''}{log.area || '-'}</td>
                    <td className="px-6 py-4"><span className="bg-green-100 text-green-700 px-3 py-1 rounded-full text-xs font-bold flex items-center w-fit gap-1"><div className="w-2 h-2 bg-green-500 rounded-full"></div> Entrada</span></td>
                  </tr>
               ))}
            </tbody>
          </table>
        </div>
      </div>
      <style>{`.input-style { width: 100%; padding: 8px 12px; border: 1px solid #e2e8f0; border-radius: 6px; font-size: 0.875rem; outline: none; transition: border-color 0.2s; } .input-style:focus { border-color: #D71920; box-shadow: 0 0 0 1px #D71920; } .btn-action { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 10px 16px; border-radius: 6px; color: white; font-weight: 600; font-size: 0.875rem; transition: all 0.2s; box-shadow: 0 1px 2px rgba(0,0,0,0.05); min-width: 100px; } .btn-action:active { transform: translateY(1px); }`}</style>
    </div>
  );
};

export default Dashboard;