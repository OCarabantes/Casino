import React, { useState, useEffect } from 'react';
import { FiActivity, FiCheckCircle, FiArrowLeft, FiUsers } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import logoKarmac from '../assets/logo.png';

const MonitorVivo = () => {
  const [ultimoMarcaje, setUltimoMarcaje] = useState(null);
  const [historial, setHistorial] = useState([]);
  const [horaActual, setHoraActual] = useState(new Date());
  
  const [valeActualNombre, setValeActualNombre] = useState('General');
  const [conteoActual, setConteoActual] = useState(0);

  const API_URL = `http://${window.location.hostname}:3000`;

  const fetchData = async () => {
    try {
      const localISO = (d) => { const z = d.getTimezoneOffset() * 5000; return new Date(d.getTime() - z).toISOString().split('T')[0]; };
      const hoy = localISO(new Date());
      
      const response = await fetch(`${API_URL}/api/dashboard?inicio=${hoy}&fin=${hoy}`);
      const data = await response.json();
      
      const logs = data.logs || [];
      const stats = data.stats || [];
      const vales = data.vales || [];

      if (logs.length > 0) {
        if (!ultimoMarcaje || logs[0].id !== ultimoMarcaje.id) {
            setUltimoMarcaje(logs[0]);
            setHistorial(logs.slice(1, 7)); 
        }
      }

      const ahora = new Date().toLocaleTimeString('es-CL', { hour12: false });
      const valeActivo = vales.find(v => ahora >= v.hora_inicio && ahora <= v.hora_termino);
      
      if (valeActivo) {
        setValeActualNombre(valeActivo.nombre);
        const statVale = stats.find(s => s.title === valeActivo.nombre);
        setConteoActual(statVale ? statVale.value : 0);
      } else {
        setValeActualNombre('Total Día');
        const total = stats.reduce((acc, curr) => acc + curr.value, 0);
        setConteoActual(total);
      }

    } catch (error) { console.error("Conexión perdida...", error); }
  };

  useEffect(() => {
    fetchData();
    const timerClock = setInterval(() => setHoraActual(new Date()), 1000);
    const timerData = setInterval(fetchData, 2000); 
    return () => { clearInterval(timerClock); clearInterval(timerData); };
  }, []);

  return (
    // CAMBIO: overflow-y-auto en móvil, overflow-hidden en lg (escritorio)
    <div className="min-h-screen bg-gray-50 text-gray-800 flex flex-col p-2 md:p-6 overflow-y-auto lg:overflow-hidden font-sans">
      
      {/* HEADER */}
      {/* CAMBIO: Flex wrap y ajustes de tamaño de texto para móviles */}
      <div className="flex flex-col sm:flex-row justify-between items-center mb-4 pb-4 gap-2 sm:gap-0">
        <div className="flex items-center gap-4 w-full sm:w-auto justify-center sm:justify-start">
          <Link to="/" className="bg-white shadow-sm hover:bg-gray-100 p-2 rounded-full transition-colors text-gray-600 hover:text-karmac-red border border-gray-200">
             <FiArrowLeft size={20} className="md:w-6 md:h-6" />
          </Link>
          <h1 className="text-xl md:text-3xl font-bold text-karmac-red flex items-center gap-2 text-center">
            Monitor Casino
          </h1>
        </div>
        <div className="text-center sm:text-right w-full sm:w-auto bg-white sm:bg-transparent p-2 sm:p-0 rounded-lg shadow-sm sm:shadow-none">
          <div className="text-2xl md:text-4xl font-mono font-bold text-gray-800 tracking-wider">
            {horaActual.toLocaleTimeString()}
          </div>
          <div className="text-xs md:text-sm text-gray-500 uppercase font-semibold">
            {horaActual.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
          </div>
        </div>
      </div>

      {/* CONTENEDOR PRINCIPAL */}
      {/* CAMBIO: flex-col en móvil (apilado), row en lg. min-h-0 solo en desktop para el efecto kiosk */}
      <div className="flex flex-col lg:flex-row gap-4 md:gap-8 flex-1 lg:min-h-0">
        
        {/* --- TARJETA ROJA CENTRAL --- */}
        {/* CAMBIO: Altura mínima en móvil para que no se aplaste */}
        <div className="w-full lg:w-8/12 bg-karmac-red rounded-3xl shadow-2xl p-4 md:p-8 flex flex-col items-center justify-between relative overflow-hidden border border-red-600 text-white min-h-[500px] lg:min-h-0">
          
            {/* 1. CONTADOR GIGANTE (CENTRO) */}
            <div className="flex-1 flex flex-col justify-center items-center z-10 w-full mt-4 lg:mt-0">
                 <div className="flex items-center gap-2 md:gap-3 text-red-200 opacity-90 bg-black/20 px-4 md:px-6 py-2 rounded-full transform scale-90 md:scale-100">
                    <FiUsers size={20} className="md:w-7 md:h-7" />
                    <span className="text-lg md:text-2xl font-bold uppercase tracking-widest">{valeActualNombre}</span>
                 </div>
                 
                 {/* NÚMERO RESPONSIVE: Usa clamp o text-9xl hasta tamaños personalizados grandes */}
                 <div className="leading-none font-black text-white drop-shadow-2xl filter flex items-center justify-center my-4 md:my-2 transition-all duration-300">
                   {/* En móvil es text-9xl, en tablet mas grande, en desktop enorme */}
                   <span className="text-[8rem] sm:text-[12rem] md:text-[15rem] lg:text-[20rem] xl:text-[25rem]">
                     {conteoActual}
                   </span>
                 </div>
                 
                 <p className="text-red-200 font-bold uppercase tracking-wider text-base md:text-xl">Ingresados Hoy</p>
            </div>

            {/* 2. INFO USUARIO (INFERIOR) */}
            <div className="w-full text-center z-10 mt-auto pt-4 md:pt-6 border-t border-white/20 pb-4 lg:pb-0">
                {ultimoMarcaje ? (
                    <div className="animate-fade-in-up">
                         <div className="mb-2 inline-block">
                            <span className="bg-white text-karmac-red px-3 py-1 md:px-4 md:py-1 rounded-full text-[10px] md:text-xs font-bold uppercase tracking-wider shadow-sm flex items-center gap-2">
                                <FiCheckCircle size={12} /> Último Ingreso
                            </span>
                         </div>
                         
                         {/* Texto ajustable para nombres largos en móvil */}
                         <h2 className="text-2xl sm:text-4xl md:text-6xl font-black text-white leading-tight uppercase drop-shadow-md truncate px-2 md:px-4">
                            {ultimoMarcaje.nombre_completo}
                         </h2>
                         
                         <div className="text-red-100 text-lg md:text-xl font-medium uppercase tracking-widest mt-1 opacity-90">
                            {ultimoMarcaje.nombre_vale || 'General'}
                         </div>
                    </div>
                ) : (
                    <div className="text-xl md:text-2xl text-white/50 animate-pulse py-4">Esperando marcaje...</div>
                )}
            </div>

            {/* DECORACIÓN FONDO - Ajustado tamaño */}
            <div className="absolute top-10 right-10 text-red-800 opacity-20 rotate-12 pointer-events-none">
                <FiActivity className="w-48 h-48 md:w-80 md:h-80 lg:w-[400px] lg:h-[400px]" />
            </div>
        </div>

        {/* --- COLUMNA DERECHA (HISTORIAL + LOGO) --- */}
        <div className="w-full lg:w-4/12 flex flex-col gap-4 md:gap-6 mb-4 lg:mb-0">
            
            {/* TARJETA HISTORIAL */}
            {/* En móvil altura fija con scroll, en desktop ocupa el resto */}
            <div className="bg-white rounded-3xl border border-gray-200 shadow-sm p-4 md:p-6 flex flex-col flex-1 h-[400px] lg:h-auto min-h-0">
                <h3 className="text-base md:text-lg font-bold text-gray-700 mb-4 md:mb-6 flex items-center gap-2 uppercase tracking-wider border-b border-gray-100 pb-3">
                    <FiActivity className="text-karmac-red"/> Historial Reciente
                </h3>
                
                <div className="flex-1 overflow-y-auto space-y-3 pr-2 custom-scrollbar">
                    {historial.map((log) => (
                    <div key={log.id} className="flex items-center p-3 md:p-4 bg-gray-50 rounded-xl border border-gray-100 hover:border-red-200 transition-all group">
                        <div className="h-10 w-10 md:h-12 md:w-12 rounded-full bg-gray-200 flex items-center justify-center font-bold text-gray-500 mr-3 md:mr-4 shrink-0 group-hover:bg-karmac-red group-hover:text-white transition-colors text-sm md:text-lg">
                        {log.nombre_completo.charAt(0)}
                        </div>
                        <div className="min-w-0 flex-1">
                        <p className="text-sm md:text-base font-bold text-gray-800 truncate">{log.nombre_completo}</p>
                        <p className="text-[10px] md:text-xs font-semibold text-gray-500 uppercase mt-1">{log.nombre_vale || 'General'}</p>
                        </div>
                        <div className="text-right pl-2">
                            <span className="text-lg md:text-xl font-bold text-karmac-red block">{log.fecha_hora.split(' ')[1].substring(0, 5)}</span>
                        </div>
                    </div>
                    ))}
                </div>
            </div>

            {/* LOGO AL PIE */}
            <div className="flex justify-center items-center p-2 md:p-4 opacity-80">
                <img src={logoKarmac} alt="Karmac" className="h-16 md:h-20 object-contain" />
            </div>

        </div>

      </div>
      
      <style>{`
        @keyframes fadeInUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
        .animate-fade-in-up { animation: fadeInUp 0.5s ease-out forwards; }
        .custom-scrollbar::-webkit-scrollbar { width: 5px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #e5e7eb; border-radius: 3px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #d1d5db; }
        .bg-karmac-red { background-color: #D71920; }
        .text-karmac-red { color: #D71920; }
      `}</style>
    </div>
  );
};

export default MonitorVivo;