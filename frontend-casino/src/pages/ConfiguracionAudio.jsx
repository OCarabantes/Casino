import React, { useState, useEffect } from 'react';
import { FiSave, FiVolume2, FiUploadCloud, FiPlay, FiCheckCircle } from 'react-icons/fi';

const ConfiguracionAudio = () => {
  const [volumen, setVolumen] = useState(50);
  const [file, setFile] = useState(null);
  const [audioUrl, setAudioUrl] = useState('');
  const [mensaje, setMensaje] = useState({ texto: '', tipo: '' });
  const [isSaving, setIsSaving] = useState(false);

  const API_URL = `http://${window.location.hostname}:3000`;

  const fetchConfig = async () => {
    try {
      const res = await fetch(`${API_URL}/api/config`);
      const data = await res.json();
      if (data.volumenAudio) setVolumen(data.volumenAudio);
      if (data.audioFilename) setAudioUrl(`${API_URL}/public/audio/${data.audioFilename}?t=${Date.now()}`);
    } catch (e) {
      console.error("Error cargando configuración", e);
    }
  };

  useEffect(() => {
    fetchConfig();
  }, []);

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
        const selectedFile = e.target.files[0];
        if (selectedFile.type !== 'audio/mpeg' && !selectedFile.name.endsWith('.mp3')) {
            setMensaje({ texto: 'Por favor, selecciona un archivo MP3 válido.', tipo: 'error' });
            return;
        }
        setFile(selectedFile);
        // Crear una URL temporal para previsualizar
        if (audioUrl && !audioUrl.includes('uploads')) URL.revokeObjectURL(audioUrl);
        setAudioUrl(URL.createObjectURL(selectedFile));
    }
  };

  const handleTestAudio = () => {
      if (!audioUrl) {
          setMensaje({ texto: "No hay audio cargado para probar.", tipo: "error" });
          return;
      }
      
      const audio = new Audio(audioUrl);
      audio.volume = volumen / 100;
      audio.play().catch(e => setMensaje({ texto: "Error al reproducir: " + e.message, tipo: "error" }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    setMensaje({ texto: '', tipo: '' });

    const formData = new FormData();
    formData.append('volumen', volumen);
    if (file) {
      formData.append('audio', file);
    }

    try {
      const res = await fetch(`${API_URL}/api/config/audio`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      
      if (data.success) {
        setMensaje({ texto: 'Configuración guardada exitosamente.', tipo: 'success' });
        fetchConfig(); // Recargar URL real guardada
      } else {
        setMensaje({ texto: data.error || 'Error al guardar configuración', tipo: 'error' });
      }
    } catch (error) {
      setMensaje({ texto: 'Error de conexión con el servidor', tipo: 'error' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto h-full flex flex-col pt-4">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="p-6 border-b border-gray-100 bg-gray-50 flex items-center justify-between">
            <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-3">
                <FiVolume2 className="text-karmac-red" />
                Configuración de Audio en Vivo
            </h1>
        </div>
        
        <div className="p-6 md:p-8">
            <p className="text-gray-600 mb-8 max-w-2xl">
                Configura el sonido que se reproducirá de forma instantánea en la "Pantalla en Vivo" cada vez que un usuario marque exitosamente en el Reloj ZKTeco.
            </p>

            {mensaje.texto && (
                <div className={`p-4 mb-6 rounded-lg font-medium flex items-center gap-2 ${mensaje.tipo === 'error' ? 'bg-red-50 text-red-600 border border-red-200' : 'bg-green-50 text-green-600 border border-green-200'}`}>
                    {mensaje.tipo === 'success' && <FiCheckCircle />}
                    {mensaje.texto}
                </div>
            )}

            <form onSubmit={handleSave} className="space-y-8">
                
                {/* SECCIÓN CARGA DE AUDIO */}
                <div className="space-y-4">
                    <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest">1. Archivo de Sonido (.MP3)</h3>
                    
                    <div className="border-2 border-dashed border-gray-300 rounded-xl p-8 flex flex-col items-center justify-center bg-gray-50 hover:bg-red-50 hover:border-red-300 transition-colors group relative cursor-pointer">
                         <input 
                            type="file" 
                            accept=".mp3,audio/mpeg" 
                            onChange={handleFileChange}
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                         />
                         <div className="w-16 h-16 bg-white rounded-full shadow-sm flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                             <FiUploadCloud className="w-8 h-8 text-karmac-red" />
                         </div>
                         <p className="font-bold text-gray-700 text-lg mb-1 group-hover:text-karmac-red">
                             {file ? file.name : (audioUrl ? "Audio Actual Cargado" : "Haz clic o arrastra un archivo MP3 aquí")}
                         </p>
                         <p className="text-sm text-gray-500">
                             {file ? "Archivo listo para guardar" : "Tamaño máximo recomendado: 2MB"}
                         </p>
                    </div>
                </div>

                {/* SECCIÓN CONTROL DE VOLUMEN */}
                <div className="space-y-4 pt-4 border-t border-gray-100">
                    <div className="flex justify-between items-center">
                        <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest">2. Nivel de Volumen</h3>
                        <span className="text-2xl font-black text-karmac-red">{volumen}%</span>
                    </div>
                    
                    <div className="flex items-center gap-4">
                        <FiVolume2 className="text-gray-400 w-6 h-6" />
                        <input 
                            type="range" 
                            min="0" 
                            max="100" 
                            value={volumen} 
                            onChange={(e) => setVolumen(parseInt(e.target.value))}
                            className="w-full h-3 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-karmac-red"
                        />
                    </div>
                    
                    <div className="flex justify-between text-xs font-bold text-gray-400">
                        <span>Min (Silencio)</span>
                        <span>Medio</span>
                        <span>Max (Fuerte)</span>
                    </div>
                </div>

                {/* BOTONES DE ACCIÓN */}
                <div className="flex gap-4 pt-8 pb-2">
                    <button 
                        type="button" 
                        onClick={handleTestAudio}
                        disabled={!audioUrl}
                        className="flex-1 py-3 px-4 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed border border-gray-200"
                    >
                        <FiPlay /> PROBAR SONIDO
                    </button>
                    
                    <button 
                        type="submit" 
                        disabled={isSaving}
                        className="flex-1 py-3 px-4 bg-karmac-red hover:bg-red-700 text-white font-bold rounded-xl transition-colors flex items-center justify-center gap-2 shadow-md shadow-red-200 disabled:opacity-70 disabled:cursor-wait"
                    >
                        <FiSave /> {isSaving ? 'GUARDANDO...' : 'GUARDAR CONFIGURACIÓN'}
                    </button>
                </div>

            </form>
        </div>
      </div>
    </div>
  );
};

export default ConfiguracionAudio;
