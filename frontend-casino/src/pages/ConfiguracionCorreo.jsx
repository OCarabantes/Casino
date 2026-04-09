import React, { useState, useEffect } from 'react';
import { FiMail, FiServer, FiLock, FiUsers, FiSave, FiCheckCircle, FiInfo } from 'react-icons/fi';

const ConfiguracionCorreo = () => {
  const [config, setConfig] = useState({
    host: 'smtp.gmail.com',
    port: 465,
    user: '',
    pass: '',
    destinatarios: '',
    activo: 1
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [mensaje, setMensaje] = useState({ tipo: '', texto: '' });

  const API_URL = `http://${window.location.hostname}:3000`;

  useEffect(() => {
    fetchConfig();
  }, []);

  const fetchConfig = async () => {
    try {
      const res = await fetch(`${API_URL}/api/config/correo`);
      const data = await res.json();
      setConfig({ ...data, pass: '' }); // No mostramos la contraseña por seguridad
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMensaje({ tipo: '', texto: '' });

    try {
      const res = await fetch(`${API_URL}/api/config/correo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config)
      });
      if (res.ok) {
        setMensaje({ tipo: 'success', texto: 'Configuración guardada correctamente' });
        setTimeout(() => setMensaje({ tipo: '', texto: '' }), 3000);
      } else {
        const error = await res.json();
        setMensaje({ tipo: 'error', texto: error.error || 'Error al guardar' });
      }
    } catch (e) {
      setMensaje({ tipo: 'error', texto: 'Error de conexión' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-10 text-center">Cargando configuración...</div>;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="border-b border-gray-200 pb-4">
        <h1 className="text-2xl font-bold text-gray-800">Configuración de Envío de Reportes</h1>
        <p className="text-sm text-gray-500">Configura el servidor de correo para el envío automático de reportes de vales.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="label-std">Servidor SMTP</label>
                  <div className="relative">
                    <FiServer className="absolute left-3 top-3 text-gray-400" />
                    <input 
                      type="text" 
                      value={config.host} 
                      onChange={e => setConfig({...config, host: e.target.value})}
                      className="input-style pl-10" 
                      placeholder="smtp.gmail.com"
                      required
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="label-std">Puerto</label>
                  <input 
                    type="number" 
                    value={config.port} 
                    onChange={e => setConfig({...config, port: parseInt(e.target.value)})}
                    className="input-style" 
                    placeholder="465"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="label-std">Correo Remitente</label>
                <div className="relative">
                  <FiMail className="absolute left-3 top-3 text-gray-400" />
                  <input 
                    type="email" 
                    value={config.user} 
                    onChange={e => setConfig({...config, user: e.target.value})}
                    className="input-style pl-10" 
                    placeholder="ejemplo@gmail.com"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="label-std">Contraseña / App Password</label>
                <div className="relative">
                  <FiLock className="absolute left-3 top-3 text-gray-400" />
                  <input 
                    type="password" 
                    value={config.pass} 
                    onChange={e => setConfig({...config, pass: e.target.value})}
                    className="input-style pl-10" 
                    placeholder="Dejar vacío si no deseas cambiarla"
                  />
                </div>
                <p className="text-[10px] text-gray-400">Si usas Gmail, debes usar una "Contraseña de Aplicación".</p>
              </div>

              <div className="space-y-1">
                <label className="label-std">Destinatarios (separados por coma)</label>
                <div className="relative">
                  <FiUsers className="absolute left-3 top-3 text-gray-400" />
                  <textarea 
                    value={config.destinatarios} 
                    onChange={e => setConfig({...config, destinatarios: e.target.value})}
                    className="input-style pl-10 h-24 pt-2" 
                    placeholder="correo1@empresa.com, correo2@empresa.com"
                    required
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input 
                  type="checkbox" 
                  checked={config.activo === 1} 
                  onChange={e => setConfig({...config, activo: e.target.checked ? 1 : 0})}
                  id="chk-activo"
                  className="w-4 h-4 text-red-600 border-gray-300 rounded focus:ring-red-500"
                />
                <label htmlFor="chk-activo" className="text-sm font-medium text-gray-700 cursor-pointer">Activar envío automático después de cada franja horaria</label>
              </div>
            </div>

            <div className="p-4 bg-gray-50 border-t border-gray-200 flex justify-between items-center">
              {mensaje.texto && (
                <div className={`text-sm font-medium flex items-center gap-2 ${mensaje.tipo === 'success' ? 'text-green-600' : 'text-red-600'}`}>
                  {mensaje.tipo === 'success' && <FiCheckCircle />}
                  {mensaje.texto}
                </div>
              )}
              <button 
                type="submit" 
                disabled={saving}
                className="btn-primary bg-red-600 hover:bg-red-700 px-8"
              >
                <FiSave className="mr-2" /> {saving ? 'Guardando...' : 'GUARDAR CONFIGURACIÓN'}
              </button>
            </div>
          </form>
        </div>

        <div className="space-y-6">
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="p-4 bg-gray-50 border-b border-gray-200">
              <h3 className="font-bold text-gray-700 flex items-center gap-2"><FiCheckCircle className="text-indigo-500"/> Enviar Prueba Manual</h3>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs text-gray-500">Usa esto para verificar que la configuración guardada funciona correctamente.</p>
              <button 
                type="button"
                onClick={async () => {
                  const fechaStr = new Date().toISOString().split('T')[0];
                  if (!window.confirm(`¿Enviar un reporte de prueba del día de hoy (${fechaStr}) a los destinatarios configurados?`)) return;
                  try {
                    const res = await fetch(`${API_URL}/api/reporte/enviar-prueba`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ fecha: fechaStr, vale_id: null })
                    });
                    if (res.ok) alert("✅ Prueba enviada exitosamente.");
                    else { const err = await res.json(); alert("⚠️ Error: " + err.error); }
                  } catch (e) { alert("❌ Error de conexión al servidor."); }
                }}
                className="btn-primary bg-indigo-600 hover:bg-indigo-700 w-full"
              >
                <FiMail className="mr-2" /> PROBAR ENVÍO AHORA
              </button>
            </div>
          </div>

          <div className="bg-blue-50 border border-blue-100 rounded-xl p-5">
            <h3 className="text-blue-800 font-bold flex items-center gap-2 mb-3">
              <FiInfo /> Importante
            </h3>
            <ul className="text-xs text-blue-700 space-y-2 list-disc pl-4">
              <li>Los reportes se envían automáticamente 5 minutos después del término de cada tipo de vale (ej: Almuerzo termina a las 16:00, envío reporte a las 16:05).</li>
              <li>Asegúrate de que el puerto sea el correcto (465 para SSL, 587 para TLS).</li>
              <li>Para Gmail, activa la "Verificación en dos pasos" y genera una "Contraseña de Aplicación".</li>
            </ul>
          </div>
          
          <div className="bg-gray-50 border border-gray-200 rounded-xl p-5 italic text-gray-500 text-xs">
            "Este sistema no guarda correos en su servidor, se envían directamente a través de tu proveedor SMTP proporcionado."
          </div>
        </div>
      </div>

      <style>{`.label-std{font-size:0.75rem; font-weight:700; color:#6b7280; text-transform:uppercase; display:block; margin-bottom:4px;} .input-style{width:100%; padding:10px 12px; border:1px solid #e5e7eb; border-radius:6px; font-size:0.875rem; outline:none; transition:all 0.2s;} .input-style:focus{border-color:#D71920; ring:1px #D71920;} .pl-10{padding-left:2.5rem!important;} .btn-primary{display:flex; align-items:center; justify-content:center; color:white; font-weight:bold; border-radius:6px; transition:0.2s; border:none; cursor:pointer; padding:10px;}`}</style>
    </div>
  );
};

export default ConfiguracionCorreo;
