import React, { useState, useEffect } from 'react';
import { FiActivity, FiCheckCircle, FiArrowLeft, FiUsers, FiMaximize2, FiMinimize2 } from 'react-icons/fi';
import { Link, useLocation } from 'react-router-dom';
import logoKarmac from '../assets/logo.png';

const MonitorVivo = () => {
  const [ultimoMarcaje, setUltimoMarcaje] = useState(null);
  const [historial, setHistorial] = useState([]);
  const [horaActual, setHoraActual] = useState(new Date());
  
  const [valeActualNombre, setValeActualNombre] = useState('General');
  const [conteoActual, setConteoActual] = useState(0);
  const [audioConfig, setAudioConfig] = useState({ url: '', volumen: 0.5 });
  const [sonidoHabilitado, setSonidoHabilitado] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const location = useLocation();
  const isPublico = location.pathname === '/publico';

  const toggleFullscreen = () => {
    const docEl = document.documentElement;
    const requestFs = docEl.requestFullscreen || docEl.webkitRequestFullscreen || docEl.mozRequestFullScreen || docEl.msRequestFullscreen;
    const exitFs = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;

    if (!document.fullscreenElement && !document.webkitFullscreenElement && !document.mozFullScreenElement && !document.msFullscreenElement) {
      if (requestFs) {
        requestFs.call(docEl).catch((err) => {
          console.error(`Error attempting to enable full-screen mode: ${err.message}`);
        });
      }
      setIsFullscreen(true);
    } else {
      if (exitFs) {
        exitFs.call(document);
      }
      setIsFullscreen(false);
    }
  };

  // Escuchar cambios de fullscreen (por si el usuario presiona ESC)
  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement);
      setIsFullscreen(isFs);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);
    
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  }, []);

  const API_URL = `http://${window.location.hostname}:3000`;

  // Cargar configuración de audio
  const fetchAudioConfig = async () => {
      try {
          const response = await fetch(`${API_URL}/api/config`);
          const data = await response.json();
          if (data.audioFilename) {
              setAudioConfig({
                  url: `${API_URL}/public/audio/${data.audioFilename}?t=${Date.now()}`,
                  volumen: data.volumenAudio !== undefined ? data.volumenAudio / 100 : 0.5
              });
          }
      } catch (e) { console.error("Error cargando config audio", e); }
  };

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
    fetchData(); // Carga inicial
    fetchAudioConfig(); // Cargar audio inicial
    const sse = new EventSource(`${API_URL}/api/events`);
    
    sse.onmessage = (event) => {
        try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'NUEVA_MARCACION') {
                const nuevo = msg.data;
                setHistorial(prev => [nuevo, ...prev].slice(0, 6));
                setUltimoMarcaje(nuevo);
                
                // --- NUEVO SISTEMA DE AUDIO CUSTOM ---
                fetchConfigAndPlay();

                fetchData(); // Refrescar totales/counters estadísticos
            }
        } catch(e) {}
    };

    // Helper para obtener config fresca y reproducir (por si cambiaron volumen vía otra pestaña)
    const fetchConfigAndPlay = async () => {
       try {
          const res = await fetch(`${API_URL}/api/config`);
          const data = await res.json();
          if (data.audioFilename) {
              const audio = new Audio(`${API_URL}/public/audio/${data.audioFilename}?t=${Date.now()}`);
              audio.volume = data.volumenAudio !== undefined ? data.volumenAudio / 100 : 0.5;
              audio.play().catch(e => console.log("Navegador bloquea autoplay", e));
          } else {
             // Fallback al robot si no hay audio
             const synth = window.speechSynthesis;
             const ut = new SpeechSynthesisUtterance("Acceso correcto");
             ut.lang = "es-ES";
             synth.speak(ut);
          }
       } catch (e) {
           console.error("Fallo audio:", e);
       }
    };

    const timerClock = setInterval(() => setHoraActual(new Date()), 1000);
    return () => { 
        clearInterval(timerClock); 
        sse.close();
    };
  }, []);

  return (
    // CAMBIO: overflow-y-auto en móvil, overflow-hidden en lg (escritorio)
    <div className="min-h-screen bg-gray-50 text-gray-800 flex flex-col p-2 md:p-6 overflow-y-auto lg:overflow-hidden font-sans relative">
      
      {!sonidoHabilitado && (
        <div className="fixed inset-0 bg-black/80 z-[9999] flex items-center justify-center backdrop-blur-sm">
            <button 
              onClick={() => {
                  setSonidoHabilitado(true);
                  // Activar pantalla completa al iniciar (compatibilidad extendida)
                  const docEl = document.documentElement;
                  const requestFs = docEl.requestFullscreen || docEl.webkitRequestFullscreen || docEl.mozRequestFullScreen || docEl.msRequestFullscreen;
                  if (requestFs && !document.fullscreenElement && !document.webkitFullscreenElement && !document.mozFullScreenElement && !document.msFullscreenElement) {
                    requestFs.call(docEl).catch(e => console.log("Fullscreen bloqueado", e));
                  }
                  // Truco para desbloquear el AudioContext del navegador con una interacción del propio usuario
                  const silence = new Audio();
                  silence.play().catch(e=>{});
              }} 
              className="bg-white text-karmac-red border-4 border-karmac-red font-black text-xl md:text-3xl px-8 py-6 rounded-3xl shadow-[0_0_50px_rgba(215,25,32,0.4)] flex flex-col items-center gap-4 hover:scale-105 transition-all text-center"
           >
              <div className="bg-red-50 p-4 rounded-full mb-2">
                 <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>
              </div>
              INICIAR MONITOR EN<br/>PANTALLA COMPLETA
           </button>
        </div>
      )}

      {/* HEADER */}
      {/* CAMBIO: Flex wrap y ajustes de tamaño de texto para móviles */}
      <div className="flex flex-col sm:flex-row justify-between items-center mb-4 pb-4 gap-2 sm:gap-0">
        <div className="flex items-center gap-4 w-full sm:w-auto justify-center sm:justify-start">
          {!isPublico && (
            <Link to="/" className="bg-white shadow-sm hover:bg-gray-100 p-2 rounded-full transition-colors text-gray-600 hover:text-karmac-red border border-gray-200">
               <FiArrowLeft size={20} className="md:w-6 md:h-6" />
            </Link>
          )}
          <h1 className="text-xl md:text-3xl font-bold text-karmac-red flex items-center gap-2 text-center">
            Monitor Casino
          </h1>
          <button 
            onClick={toggleFullscreen}
            className="bg-white shadow-sm hover:bg-gray-100 p-2 rounded-full transition-colors text-gray-500 hover:text-karmac-red border border-gray-200 ml-2"
            title={isFullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
          >
            {isFullscreen ? <FiMinimize2 size={18} /> : <FiMaximize2 size={18} />}
          </button>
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
                         {ultimoMarcaje.fecha_hora && (
                            <div className="text-red-200 text-sm md:text-base font-bold mt-1 opacity-80">
                               {ultimoMarcaje.fecha_hora.split(' ')[1]}
                            </div>
                         )}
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