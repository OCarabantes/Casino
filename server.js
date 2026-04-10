const express = require('express');
const cors = require('cors');
const session = require('express-session');
const ZKLib = require('node-zklib');
const { Pool } = require('pg');
const excel = require('exceljs');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const nodemailer = require('nodemailer');

const app = express();
const port = 3000;

// --- CONFIGURACIÓN BASE DE DATOS (Optimizada con Pool) ---
// El Pool mantiene conexiones abiertas y las reutiliza, evitando caídas por exceso de tráfico
const pool = new Pool({
    host:     process.env.DB_HOST     || 'postgres',
    user:     process.env.DB_USER     || 'zk_admin',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME     || 'zk_casino',
    port:     parseInt(process.env.DB_PORT || '5432'),
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
});

// ── Helper pg: ejecutar query con parámetros posicionales ──────
// Convierte sintaxis mysql2 a pg y normaliza el resultado
async function dbQuery(sql, params = []) {
    // Reemplazar ? por $1, $2... para pg
    let i = 0;
    const pgSql = sql.replace(/\?/g, () => `$${++i}`);
    const result = await pool.query(pgSql, params);
    return result.rows;
}


const zkConfig = { ip: process.env.ZK_IP || '192.168.10.24', port: parseInt(process.env.ZK_PORT || '4370'), timeout: 10000, inport: 5200 };
const CONFIG_FILE = path.join(__dirname, 'config.json');

// --- SERVER SENT EVENTS (SSE) PARA TIEMPO REAL ---
const sseClients = new Set();

// Función para enviar mensajes a todos los clientes web conectados
const notifyClients = (data) => {
    for (const client of sseClients) {
        client.write(`data: ${JSON.stringify(data)}\n\n`);
    }
};

// --- CONFIGURACIÓN DE MULTER (Subida de Archivos) ---
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const dir = path.join(__dirname, 'public', 'audio');
        // Crea la carpeta automáticamente si no existe
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
    },
    filename: (req, file, cb) => {
        // Guarda el archivo manteniendo su extensión original
        cb(null, 'campana' + path.extname(file.originalname));
    }
});
const upload = multer({ storage });

// --- MIDDLEWARES ---
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Servir la carpeta pública (para reproducir el audio en el frontend)
app.use('/public', express.static(path.join(__dirname, 'public')));

app.use(session({
    secret: process.env.SESSION_SECRET || 'karmac_secret_key_99',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1800000 } // 30 min
}));

process.on('unhandledRejection', (r) => console.log('Info System:', r.message || r));
process.on('uncaughtException', (e) => console.log('Error System:', e.message));


// ============================================================
// 1. ROBOT DE SINCRONIZACIÓN (TIEMPO REAL)
// ============================================================
let sincronizando = false;
let horaSincronizada = false;
let syncCycles = 0;

async function autoSync() {
    if (sincronizando) return;
    sincronizando = true;
    
    let zk = new ZKLib(zkConfig.ip, zkConfig.port, 10000, 4000);
    try {
        await new Promise((resolve, reject) => {
            let done = false;
            zk.createSocket((err) => { if (!done) { if (err) return reject(err); done = true; resolve(); } });
            setTimeout(() => { if (!done) { done = true; resolve(); } }, 3000);
        });

        // Corregir desfase de hora
        if (!horaSincronizada) {
            try {
                await zk.setTime(new Date());
                console.log("🕒 [ZK] Hora sincronizada con el servidor.");
                horaSincronizada = true;
            } catch (e) {
                // Si falla en un ciclo, intentará en el siguiente
            }
        }

        // Optimización: Solo descargar lista completa de usuarios cada 10 ciclos (aprox 30 segundos) 
        // para no sobrecargar de ping al CPU del reloj
        if (syncCycles % 10 === 0) {
            const users = await zk.getUsers();
            if (users && users.data) {
                // Pre-cargar nombres actuales de la base de datos
                const dbUsers = await dbQuery('SELECT zk_id, nombre_completo FROM usuarios');
                const nameMap = new Map(dbUsers.map(u => [u.zk_id, u.nombre_completo]));

                for (const u of users.data) {
                    const uid = u.uid; // El indice interno del reloj
                    const userId = u.userId; // El ID que ve el usuario (badge number)
                    const deviceName = (u.name && u.name.trim() !== '') ? u.name : `Empleado ${userId}`;
                    
                    let finalName = deviceName;
                    // IMPORTANTE: userId del reloj es string, zk_id en DB es int. 
                    // Convertimos a Number para que el Map.get funcione correctamente.
                    const currentDbName = nameMap.get(Number(userId));

                    if (currentDbName && !currentDbName.startsWith('Empleado ')) {
                        finalName = currentDbName;
                    }

                    await dbQuery(
                        `INSERT INTO usuarios (zk_id, uid, nombre_completo, perfil_id) VALUES ($1, $2, $3, 1) ON CONFLICT (zk_id) DO UPDATE SET uid = EXCLUDED.uid, nombre_completo = EXCLUDED.nombre_completo`, 
                        [userId, uid, finalName]
                    );
                }
            }
        }

        const logs = await zk.getAttendances();
        let nuevos = 0;

        // --- OPTIMIZACIÓN ANTILAG ---
        // Pre-cargar log de la base de datos de los ultimos 7 dias para evitar consultas SQL por cada uno de los 50.000 logs historicos del ZK
        const asistRecientes = await dbQuery(`SELECT zk_usuario_id, fecha_hora FROM asistencias WHERE fecha_hora >= NOW() - INTERVAL '7 days'`);
        const asistSet = new Set(asistRecientes.map(a => { const fh = typeof a.fecha_hora === 'string' ? a.fecha_hora : a.fecha_hora.toISOString().replace('T',' ').substring(0,19); return `${a.zk_usuario_id}_${fh}`; }));
        
        const hace7Dias = new Date();
        hace7Dias.setDate(hace7Dias.getDate() - 7);

        if (logs && logs.data) {
            for (const log of logs.data) {
                if (!log.recordTime) continue;
                
                const d = new Date(log.recordTime);
                if (d < hace7Dias) continue; // Ignorar logs viejísimos al instante
                
                const fmt = (n) => String(n).padStart(2,'0');
                const fechaStr = `${d.getFullYear()}-${fmt(d.getMonth()+1)}-${fmt(d.getDate())}`;
                const horaStr = `${fmt(d.getHours())}:${fmt(d.getMinutes())}:${fmt(d.getSeconds())}`;
                const fechaSQL = `${fechaStr} ${horaStr}`;
                
                const userId = (log.deviceUserId !== undefined) ? log.deviceUserId : (log.uid || 0);
                
                // Si la asistencia exacta ya está registrada en la DB (cacheada en el Set), sáltala en milisegundos
                if (asistSet.has(`${userId}_${fechaSQL}`)) continue;

                const action = (log.action !== undefined) ? log.action : 0; 
                let permitir = true;
                const rows = await dbQuery(`SELECT perfil_id, nombre_completo, rut, activo FROM usuarios WHERE zk_id = ?`, [userId]);
                const perfilId = (rows.length > 0) ? rows[0].perfil_id : 1;
                const userData = rows.length > 0 ? rows[0] : { nombre_completo: `Empleado ${userId}`, rut: null, activo: 1 };

                if (userData.activo === 0) continue; // Ignorar marcaciones de usuarios inactivados

                const vales = await dbQuery(`SELECT * FROM vale_tipo WHERE ? BETWEEN hora_inicio AND hora_termino`, [horaStr]);
                if (vales.length > 0) {
                    const vale = vales[0];
                    
                    // Consultar si el ususario tiene un límite perzonalizado
                    const limites = await dbQuery(
                        `SELECT cantidad FROM usuario_limites_diarios WHERE zk_usuario_id = ? AND vale_tipo_id = ?`,
                        [userId, vale.id]
                    );

                    let limitePermitido = 9999;
                    if (limites.length > 0) {
                        limitePermitido = limites[0].cantidad;
                    } else {
                        // Comportamiento por defecto original: Perfil 1 (General) = 1 vale, el resto infinito.
                        limitePermitido = (perfilId === 1) ? 1 : 9999;
                    }

                    if (limitePermitido < 9999) {
                        const conteo = await dbQuery(
                            `SELECT COUNT(*) FROM asistencias 
                             WHERE zk_usuario_id = ? AND fecha_hora::date = ? 
                             AND fecha_hora::time BETWEEN ? AND ?`,
                            [userId, fechaStr, vale.hora_inicio, vale.hora_termino]
                        );
                        if (parseInt(conteo[0].count) >= limitePermitido) permitir = false;
                    }
                }

                if (permitir) {
                    const asistResult = await pool.query(
                        `INSERT INTO asistencias (zk_usuario_id, fecha_hora, tipo_evento_id) VALUES ($1, $2, $3) ON CONFLICT (zk_usuario_id, fecha_hora) DO NOTHING`,
                        [userId, fechaSQL, action]
                    );
                    if (asistResult.rowCount > 0) {
                        nuevos++;
                        
                        // Emitir evento por SSE a todos los Frontends conectados
                        notifyClients({
                            type: 'NUEVA_MARCACION',
                            data: {
                                zk_id: userId,
                                nombre_completo: userData.nombre_completo,
                                rut: userData.rut,
                                fecha_hora: fechaSQL.toString()
                            }
                        });
                    }
                }
            }
        }
        
        if (nuevos > 0) console.log(`✅ [AUTO-TIEMPO REAL] Sync: ${nuevos} nuevas marcaciones ingresadas.`);

    } catch (e) {
        if (e.code !== 'ETIMEDOUT') console.error("❌ Sync Error:", e.message);
    } finally {
        try { await zk.disconnect(); } catch(e) {}
        sincronizando = false;
        syncCycles++;
    }
}

// Bucle en TIEMPO REAL: Cada 3 segundos
setInterval(autoSync, 3000); 
setTimeout(autoSync, 2000);


// ============================================================
// 2. RUTAS API DE CONFIGURACIÓN Y AUDIO
// ============================================================

app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
});

app.get('/api/config', (req, res) => {
    try {
        if (fs.existsSync(CONFIG_FILE)) {
            const data = fs.readFileSync(CONFIG_FILE, 'utf8');
            res.json(JSON.parse(data));
        } else {
            res.json({ volumenAudio: 50, audioFilename: '' });
        }
    } catch (e) {
        res.status(500).json({ error: "Error leyendo configuración." });
    }
});

app.post('/api/config/audio', upload.single('audio'), (req, res) => {
    try {
        let currentConfig = { volumenAudio: 50, audioFilename: '' };
        
        if (fs.existsSync(CONFIG_FILE)) {
            const data = fs.readFileSync(CONFIG_FILE, 'utf8');
            currentConfig = JSON.parse(data);
        }

        if (req.body.volumen !== undefined) {
             currentConfig.volumenAudio = parseInt(req.body.volumen);
        }

        if (req.file) {
             currentConfig.audioFilename = req.file.filename;
        }

        fs.writeFileSync(CONFIG_FILE, JSON.stringify(currentConfig, null, 2), 'utf8');
        res.json({ success: true, message: "Configuración guardada correctamente", config: currentConfig });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});


// ============================================================
// 3. RUTAS API GENERALES
// ============================================================

app.post('/api/login', async (req, res) => {
    const { usuario, password } = req.body;
    try {
        const rows = await dbQuery('SELECT * FROM usuarios_sistema WHERE usuario = ? AND password = ?', [usuario, password]);
        if (rows.length > 0) {
            const user = rows[0];
            const logRows = await dbQuery('INSERT INTO login_logs (usuario_id, usuario_nombre, ip_address) VALUES ($1, $2, $3) RETURNING id', [user.id, user.nombre, req.ip]);
            req.session.user = user;
            res.json({ success: true, user, logId: logRows[0] ? logRows[0].id : null });
        } else {
            res.status(401).json({ success: false, message: "Credenciales incorrectas" });
        }
    } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/logout', async (req, res) => {
    req.session.destroy();
    if (req.body.logId) {
        try { await dbQuery('UPDATE login_logs SET fecha_fin = NOW() WHERE id = ?', [req.body.logId]); } catch(e){}
    }
    res.json({ success: true });
});

app.get('/api/dashboard', async (req, res) => {
    try {
        let { inicio, fin, usuario, vale_id } = req.query;

        if (!inicio) { 
            const now = new Date(); 
            const l = (d) => { const z = d.getTimezoneOffset() * 60000; return new Date(d.getTime() - z).toISOString().split('T')[0]; }; 
            inicio = l(now); fin = l(now); 
        }
        const finSQL = fin + ' 23:59:59';
        
        let where = `WHERE a.fecha_hora >= ? AND a.fecha_hora <= ?`;
        const p = [inicio, finSQL];
        
        if (usuario) { where += ` AND (u.nombre_completo LIKE ? OR u.zk_id LIKE ? OR u.rut LIKE ?)`; p.push(`%${usuario}%`, `%${usuario}%`, `%${usuario}%`); }
        if (vale_id) { where += ` AND v.id = ?`; p.push(vale_id); }

        const stats = await dbQuery(`
            SELECT COALESCE(v.nombre, 'Sin Clasificar') as title, COUNT(DISTINCT a.id)::int as value 
            FROM asistencias a 
            LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id 
            LEFT JOIN vale_tipo v ON a.fecha_hora::time BETWEEN v.hora_inicio AND v.hora_termino 
            ${where} GROUP BY v.nombre`, p);
        
        const logs = await dbQuery(`
            SELECT DISTINCT TO_CHAR(a.fecha_hora, 'YYYY-MM-DD HH24:MI:SS') as fecha_hora_sort, a.id, TO_CHAR(a.fecha_hora, 'YYYY-MM-DD HH24:MI:SS') as fecha_hora, u.zk_id, u.nombre_completo, u.rut, c.nombre as area, c.codigo as area_codigo, 
                   v.nombre as nombre_vale, t.nombre as horario, a.tipo_evento_id 
            FROM asistencias a 
            LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id 
            LEFT JOIN centros_costo c ON u.centro_costo_id = c.id 
            LEFT JOIN vale_tipo v ON a.fecha_hora::time BETWEEN v.hora_inicio AND v.hora_termino 
            LEFT JOIN turnos t ON v.turno_id = t.id
            ${where} ORDER BY fecha_hora_sort DESC`, p);
        
        const vales = await dbQuery('SELECT * FROM vale_tipo ORDER BY nombre ASC');
        res.json({ stats, logs, vales });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/usuarios', async (req, res) => {
    try {
        const users = await dbQuery(`
            SELECT u.zk_id, u.nombre_completo, u.rut, u.perfil_id, u.cargo_id, u.centro_costo_id, u.cargo, u.activo,
                   c.id as area_id, c.codigo as area_codigo, c.nombre as area_nombre, 
                   COALESCE(cg.nombre, u.cargo) as cargo_nombre 
            FROM usuarios u 
            LEFT JOIN centros_costo c ON u.centro_costo_id = c.id 
            LEFT JOIN cargos cg ON u.cargo_id = cg.id 
            ORDER BY u.activo DESC, u.nombre_completo ASC
        `);
        const areas = await dbQuery('SELECT * FROM centros_costo ORDER BY codigo ASC');
        const perfiles = await dbQuery('SELECT * FROM perfiles ORDER BY id ASC');
        const cargos = await dbQuery('SELECT * FROM cargos ORDER BY nombre ASC');
        const vales = await dbQuery('SELECT id, nombre FROM vale_tipo ORDER BY hora_inicio ASC');
        res.json({ users, areas, perfiles, cargos, vales });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/usuarios', async (req, res) => {
    let { zk_id, nombre_completo, rut, perfil_id, centro_costo_id, cargo_id, cargo, activo } = req.body;
    if (!centro_costo_id) centro_costo_id = null;
    if (!cargo_id) cargo_id = null;
    if (!perfil_id) perfil_id = 1;
    if (activo === undefined) activo = 1;

    try {
        await dbQuery(
            `INSERT INTO usuarios (zk_id, nombre_completo, rut, perfil_id, centro_costo_id, cargo_id, cargo, activo) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT (zk_id) DO UPDATE SET nombre_completo=EXCLUDED.nombre_completo, rut=EXCLUDED.rut, perfil_id=EXCLUDED.perfil_id, centro_costo_id=EXCLUDED.centro_costo_id, cargo_id=EXCLUDED.cargo_id, cargo=EXCLUDED.cargo, activo=EXCLUDED.activo`, 
            [zk_id, nombre_completo, rut, perfil_id, centro_costo_id, cargo_id, cargo, activo]
        );
        res.json({ success: true });
    } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/zk/editar', async (req, res) => {
    let { zk_id, nombre_completo, rut, perfil_id, centro_costo_id, cargo_id, cargo, activo } = req.body;
    if (!centro_costo_id) centro_costo_id = null;
    if (!cargo_id) cargo_id = null;
    if (!perfil_id) perfil_id = 1;
    if (activo === undefined) activo = 1;

    // Normalizar y validar RUT Chileno
    if (rut) {
        rut = rut.replace(/\./g, '').replace(/ /g, '').toLowerCase();
        if (!/^[0-9]+[-|‐]{1}[0-9kK]{1}$/.test(rut)) {
            // Si el formato es totalmente inválido, retornamos error para ser consistentes con el frontend
            return res.status(400).json({ error: "El RUT ingresado no es válido. Formato esperado: 12345678-9" });
        }
    }

    try {
        // 0. Buscar el uid interno en la base de datos
        const userRows = await dbQuery('SELECT uid FROM usuarios WHERE zk_id = ?', [zk_id]);
        let internal_uid = (userRows.length > 0 && userRows[0].uid) ? userRows[0].uid : null;

        // 1. Guardar en Base de Datos (Actualizar todo incluyendo el nombre y estado)
        await dbQuery(
            `INSERT INTO usuarios (zk_id, nombre_completo, rut, perfil_id, centro_costo_id, cargo_id, cargo, activo) VALUES (?,?,?,?,?,?,?,?)
             ON DUPLICATE KEY UPDATE nombre_completo=?, rut=?, perfil_id=?, centro_costo_id=?, cargo_id=?, cargo=?, activo=?`,
            [zk_id, nombre_completo, rut, perfil_id, centro_costo_id, cargo_id, cargo, activo]
        );

        // 2. Intentar actualizar en el Reloj ZKTeco (Sincronización inversa de NOMBRE solamente)
        let zk = new ZKLib(zkConfig.ip, zkConfig.port, 5000, 4000);
        let zkSyncError = null;

        // Si no tenemos el uid, no podemos actualizar con seguridad mediante buffer directo (Comando 8)
        // Intentaremos obtenerlo si no existe
        if (!internal_uid) {
             try {
                await new Promise((resolve, reject) => {
                    let done = false;
                    zk.createSocket((err) => { if (!done) { if (err) return reject(err); done = true; resolve(); } });
                    setTimeout(() => { if (!done) { done = true; resolve(); } }, 2000);
                });
                const users = await zk.getUsers();
                const found = users.data.find(u => u.userId == zk_id);
                if (found) {
                    internal_uid = found.uid;
                    await dbQuery('UPDATE usuarios SET uid = ? WHERE zk_id = ?', [internal_uid, zk_id]);
                }
             } catch(e) { console.warn("No se pudo obtener el UID del reloj:", e.message); }
        }

        if (internal_uid) {
            try {
                if (!zk.zklibTcp.socket) {
                    await new Promise((resolve, reject) => {
                        let done = false;
                        zk.createSocket((err) => { if (!done) { if (err) return reject(err); done = true; resolve(); } });
                        setTimeout(() => { if (!done) { done = true; resolve(); } }, 2000);
                    });
                }

                const userBuffer = Buffer.alloc(72);
                userBuffer.fill(0);
                // Usamos el internal_uid (16-bit) para los primeros 2 bytes
                userBuffer.writeUInt16LE(parseInt(internal_uid), 0);
                userBuffer.writeUInt8(parseInt(perfil_id) === 2 ? 14 : 0, 2); 
                const nameBuf = Buffer.from(nombre_completo.substring(0, 24).padEnd(24, '\0'), 'utf8');
                nameBuf.copy(userBuffer, 11);
                userBuffer.writeUInt8(1, 39); 
                const userIdStrBuf = Buffer.from(String(zk_id).padEnd(24, '\0'), 'ascii');
                userIdStrBuf.copy(userBuffer, 48);

                await zk.executeCmd(8, userBuffer); // CMD_USER_WRQ
                await zk.executeCmd(1013); // CMD_REFRESHDATA (Obligatorio para que el reloj "despierte" y muestre el cambio)
                console.log(`✅ [ZK] Usuario ${zk_id} (UID: ${internal_uid}) sincronizado en el reloj.`);
            } catch (e) {
                zkSyncError = e.message;
                console.warn(`⚠️ [ZK] No se pudo sincronizar el reloj: ${e.message}`);
            }
        } else {
            zkSyncError = "No se encontró el índice interno (UID) del usuario en el reloj para sincronizar el nombre.";
        }

        try { await zk.disconnect(); } catch(e){}

        res.json({ 
            success: true, 
            message: zkSyncError 
                ? `Usuario guardado en base de datos, pero no se sincronizó el nombre en el reloj: ${zkSyncError}` 
                : 'Usuario actualizado en base de datos y nombre sincronizado en el reloj.' 
        });
    } catch(e) {
        res.status(500).json({ error: e.message });
    }
});

app.delete('/api/zk/usuarios/:id', async (req, res) => {
    const { id } = req.params;
    const adminUser = req.headers['admin-user'];
    const adminPassword = req.headers['admin-password'];

    if (!adminUser || !adminPassword) {
        return res.status(401).json({ error: "Se requiere autenticación de administrador para esta acción." });
    }

    try {
        // 1. Verificar credenciales del administrador (Nivel de seguridad adicional)
        const adminRows = await dbQuery(
            'SELECT * FROM usuarios_sistema WHERE usuario = ? AND password = ?', 
            [adminUser, adminPassword]
        );
        if (adminRows.length === 0) {
            return res.status(403).json({ error: "Contraseña de administrador incorrecta." });
        }

        // 2. Obtener UID interno para borrar del reloj
        const userRows = await dbQuery('SELECT uid, nombre_completo FROM usuarios WHERE zk_id = ?', [id]);
        if (userRows.length === 0) {
            return res.status(404).json({ error: "Usuario no encontrado en la base de datos." });
        }
        
        const internal_uid = userRows[0].uid;
        const nombre = userRows[0].nombre_completo;
        let zkSyncMessage = "";

        // 3. Intentar borrar del reloj ZKTeco si tenemos el UID
        if (internal_uid) {
            let zk = new ZKLib(zkConfig.ip, zkConfig.port, 5000, 4000);
            try {
                await new Promise((resolve, reject) => {
                    let done = false;
                    zk.createSocket((err) => { if (!done) { if (err) return reject(err); done = true; resolve(); } });
                    setTimeout(() => { if (!done) { done = true; resolve(); } }, 2000);
                });

                // CMD_DELETE_USER = 18. El reloj espera el ID o UID dependiendo del firmware.
                // Usualmente es el ID de usuario (zk_id) pasado como string o el UID como buffer.
                // Probamos con el comando nativo de borrado.
                await zk.executeCmd(18, Buffer.from(String(id).padEnd(24, '\0'), 'ascii')); 
                await zk.executeCmd(1013); // CMD_REFRESHDATA
                zkSyncMessage = "Sincronizado con el reloj.";
                console.log(`✅ [ZK] Usuario ${id} eliminado del reloj.`);
            } catch (e) {
                zkSyncMessage = `No se pudo borrar del reloj: ${e.message}`;
                console.warn(`⚠️ [ZK] Error al borrar usuario del reloj: ${e.message}`);
            } finally {
                try { await zk.disconnect(); } catch(e){}
            }
        }

        // 4. DESACTIVAR de la base de datos (antes DELETE)
        await dbQuery('UPDATE usuarios SET activo = 0 WHERE zk_id=?', [id]);
        
        res.json({ 
            success: true, 
            message: `Usuario ${nombre} DESACTIVADO correctamente. ${zkSyncMessage}` 
        });
    } catch(e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/zk/usuarios/:id/activar', async (req, res) => {
    const { id } = req.params;
    try {
        const pgRes = await pool.query('UPDATE usuarios SET activo = 1 WHERE zk_id = $1', [id]);
        if (pgRes.rowCount > 0) {
            res.json({ success: true, message: "Usuario reactivado correctamente." });
        } else {
            res.status(404).json({ error: "Usuario no encontrado." });
        }
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/usuarios/:id/limites', async (req, res) => {
    try {
        const rows = await dbQuery('SELECT vale_tipo_id, cantidad FROM usuario_limites_diarios WHERE zk_usuario_id = ?', [req.params.id]);
        res.json(rows);
    } catch(e) { res.status(500).json({error:e.message}); }
});

app.post('/api/usuarios/:id/limites', async (req, res) => {
    const { id } = req.params;
    const { limites } = req.body; // Array: [{vale_tipo_id: 1, cantidad: 2}, ...]
    try {
        await dbQuery('DELETE FROM usuario_limites_diarios WHERE zk_usuario_id = ?', [id]);
        if (limites && Array.isArray(limites)) {
            for (let l of limites) {
                if (l.cantidad !== null && l.cantidad !== undefined) {
                    await dbQuery('INSERT INTO usuario_limites_diarios (zk_usuario_id, vale_tipo_id, cantidad) VALUES (?,?,?)', [id, l.vale_tipo_id, l.cantidad]);
                }
            }
        }
        res.json({ success: true });
    } catch(e) { res.status(500).json({error:e.message}); }
});

app.get('/api/vales', async (req, res) => {
    try {
        const vales = await dbQuery(`SELECT v.*, t.nombre as turno_nombre FROM vale_tipo v LEFT JOIN turnos t ON v.turno_id = t.id ORDER BY v.hora_inicio`);
        const turnos = await dbQuery('SELECT * FROM turnos ORDER BY nombre');
        res.json({ vales, turnos });
    } catch(e) { res.status(500).json({error:e.message}); }
});

app.post('/api/vales', async (req, res) => {
    const { id, nombre, hora_inicio, hora_termino, turno_id } = req.body;
    const tid = turno_id || null;
    try {
        if(id) {
            await dbQuery('UPDATE vale_tipo SET nombre=?, hora_inicio=?, hora_termino=?, turno_id=? WHERE id=?', [nombre, hora_inicio, hora_termino, tid, id]);
        } else {
            await dbQuery('INSERT INTO vale_tipo (nombre, hora_inicio, hora_termino, turno_id) VALUES (?,?,?,?)', [nombre, hora_inicio, hora_termino, tid]);
        }
        res.json({ success: true });
    } catch(e) { res.status(500).json({error:e.message}); }
});

app.delete('/api/vales/:id', async (req, res) => {
    try {
        await dbQuery('DELETE FROM vale_tipo WHERE id=?', [req.params.id]);
        res.json({ success: true });
    } catch(e) { res.status(500).json({error:e.message}); }
});

// --- CONFIGURACIÓN DE CORREO ---
app.get('/api/config/correo', async (req, res) => {
    try {
        const rows = await dbQuery('SELECT host, port, "user", destinatarios, activo FROM config_correo LIMIT 1');
        res.json(rows[0] || { host: 'smtp.gmail.com', port: 465, user: '', destinatarios: '', activo: 1 });
    } catch(e) { res.status(500).json({error:e.message}); }
});

app.post('/api/config/correo', async (req, res) => {
    const { host, port, user, pass, destinatarios, activo } = req.body;
    try {
        const rows = await dbQuery('SELECT id FROM config_correo LIMIT 1');
        if (rows.length > 0) {
            let sql = 'UPDATE config_correo SET host=?, port=?, "user"=?, destinatarios=?, activo=?';
            const params = [host, port, user, destinatarios, activo];
            if (pass) { sql += ', pass=?'; params.push(pass); }
            sql += ' WHERE id=?'; params.push(rows[0].id);
            await dbQuery(sql, params);
        } else {
            await dbQuery('INSERT INTO config_correo (host, port, "user", pass, destinatarios, activo) VALUES (?,?,?,?,?,?)', 
            [host, port, user, pass || '', destinatarios, activo]);
        }
        res.json({ success: true });
    } catch(e) { res.status(500).json({error:e.message}); }
});
const generateVoucherExcel = async (inicio, fin, usuario, vale_id) => {
    let sql = `
        SELECT DISTINCT u.zk_id, u.nombre_completo, u.rut, c.nombre as area, c.codigo as area_codigo, 
               cg.nombre as cargo, TO_CHAR(a.fecha_hora, 'YYYY-MM-DD HH24:MI:SS') as fecha_hora, COALESCE(v.nombre, 'Sin Vale') as vale, t.nombre as turno, 
               CASE WHEN u.perfil_id=2 THEN 'Admin' ELSE 'General' END as perfil
        FROM asistencias a
        LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id
        LEFT JOIN centros_costo c ON u.centro_costo_id = c.id
        LEFT JOIN cargos cg ON u.cargo_id = cg.id
        LEFT JOIN vale_tipo v ON a.fecha_hora::time BETWEEN v.hora_inicio AND v.hora_termino
        LEFT JOIN turnos t ON v.turno_id = t.id
        WHERE a.fecha_hora >= ? AND a.fecha_hora <= ?
    `;
    const params = [inicio, fin + ' 23:59:59'];
    if (usuario) { sql += " AND (u.nombre_completo LIKE ? OR u.zk_id LIKE ? OR u.rut LIKE ?)"; params.push(`%${usuario}%`, `%${usuario}%`, `%${usuario}%`); }
    if (vale_id && vale_id !== 'null') { sql += " AND v.id = ?"; params.push(vale_id); }
    sql += " ORDER BY a.fecha_hora ASC";

    const rows = await dbQuery(sql, params);

    const workbook = new excel.Workbook(); 
    const sheet = workbook.addWorksheet('Reporte');
    
    try { if (fs.existsSync('logo.png')) { const id = workbook.addImage({ filename: 'logo.png', extension: 'png' }); sheet.addImage(id, { tl: { col: 0, row: 0 }, br: { col: 2, row: 4 } }); } } catch(e){}

    sheet.mergeCells('C1:I2'); sheet.getCell('C1').value = 'REPORTE DE ASISTENCIA'; 
    sheet.getCell('C1').font={size:16,bold:true}; sheet.getCell('C1').alignment={vertical:'middle',horizontal:'center'};
    
    sheet.mergeCells('C3:I4'); sheet.getCell('C3').value = `Periodo: ${inicio} al ${fin}`; 
    sheet.getCell('C3').alignment={vertical:'middle',horizontal:'center'};

    const resumen = {}; rows.forEach(r => { const k=r.vale||'Sin Vale'; resumen[k]=(resumen[k]||0)+1; });
    let row=6; sheet.getCell(`A${row}`).value="RESUMEN:"; sheet.getCell(`A${row}`).font={bold:true,underline:true}; row++;
    Object.keys(resumen).forEach(k => { sheet.getCell(`A${row}`).value=k; sheet.getCell(`B${row}`).value=resumen[k]; row++; });
    sheet.getCell(`A${row}`).value="TOTAL"; sheet.getCell(`A${row}`).font={bold:true}; sheet.getCell(`B${row}`).value=rows.length; sheet.getCell(`B${row}`).font={bold:true}; row+=2;

    sheet.getRow(row).values = ['ID','RUT','Nombre','Cargo','Fecha','Hora','Vale','Turno','Centro Costos', 'Código'];
    sheet.getRow(row).font={bold:true,color:{argb:'FFFFFFFF'}}; sheet.getRow(row).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF007BFF'}};
    sheet.columns=[
        {key:'id',width:12}, {key:'rut',width:15}, {key:'n',width:35}, {key:'c',width:20},
        {key:'f',width:15}, {key:'h',width:12}, {key:'v',width:15}, 
        {key:'t',width:15}, {key:'an',width:30}, {key:'ac',width:15}
    ];

    rows.forEach(r => {
        const fh = typeof r.fecha_hora === 'string' ? r.fecha_hora : r.fecha_hora.toISOString().replace('T',' ').substring(0,19); const pt = fh.split(' ');
        sheet.addRow({ 
            id: r.zk_id, rut: r.rut || '-', n: r.nombre_completo, c: r.cargo||'-', 
            f: pt[0], h: pt[1], 
            v: r.vale, t: r.turno||'-', 
            an: r.area || '-', ac: r.area_codigo || '-'
        });
    });
    return workbook;
};

app.get('/reporte/descargar', async (req, res) => {
    const { inicio, fin, usuario, vale_id } = req.query;
    if(!inicio) return res.send("Error: Fechas");
    try {
        const workbook = await generateVoucherExcel(inicio, fin, usuario, vale_id);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename=Reporte_${inicio}.xlsx`);
        await workbook.xlsx.write(res); res.end();
    } catch (e) { res.send(e.message); }
});

const sendReportByEmail = async (fecha, vale_id = null) => {
    try {
        const config = await dbQuery('SELECT * FROM config_correo WHERE activo = 1 LIMIT 1');
        if (!config || config.length === 0) return { success: false, error: 'Correo no configurado o inactivo' };
        
        const c = config[0];
        const transporter = nodemailer.createTransport({
            host: c.host, port: c.port, secure: c.port === 465,
            auth: { user: c["user"] || c.user, pass: c.pass }
        });

        const valeRows = await dbQuery('SELECT nombre FROM vale_tipo WHERE id = ?', [vale_id]);
        const nombreVale = valeRows.length > 0 ? valeRows[0].nombre : 'General';

        const workbook = await generateVoucherExcel(fecha, fecha, null, vale_id);
        const buffer = await workbook.xlsx.writeBuffer();

        const mailOptions = {
            from: `"Casino ZK" <${c.user}>`,
            to: c.destinatarios,
            subject: `Reporte de Vales: ${nombreVale} - ${fecha}`,
            text: `Adjunto se encuentra el reporte de vales emitidos para ${nombreVale} en la fecha ${fecha}.`,
            attachments: [{ filename: `Reporte_${nombreVale}_${fecha}.xlsx`, content: buffer }]
        };

        await transporter.sendMail(mailOptions);
        return { success: true };
    } catch (e) {
        console.error("Error enviando correo:", e.message);
        return { success: false, error: e.message };
    }
};

app.post('/api/reporte/enviar-prueba', async (req, res) => {
    const { fecha, vale_id } = req.body;
    const result = await sendReportByEmail(fecha, vale_id);
    if (result.success) res.json({ success: true, message: 'Correo enviado correctamente' });
    else res.status(500).json({ error: result.error });
});

// --- AUTOMATIZACIÓN DE REPORTES ---
let lastCheckedMinutes = -1;
setInterval(async () => {
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    if (currentMinutes === lastCheckedMinutes) return;
    lastCheckedMinutes = currentMinutes;

    const timeStr = now.toTimeString().split(' ')[0].substring(0, 5); // HH:mm
    const dateStr = now.toISOString().split('T')[0];

    try {
        // Buscamos vales que terminaron hace exactamente 5 minutos (o según configuración)
        // Por simplicidad, buscamos los que coincidan con la hora actual en un mapeo o similar
        // El usuario mencionó 16:05 para Almuerzo (que termina a las 16:00)
        const vales = await dbQuery('SELECT id, nombre, hora_termino FROM vale_tipo');
        for (const v of vales) {
            const horaTermStr = typeof v.hora_termino === 'string' ? v.hora_termino : String(v.hora_termino); const [h, m] = horaTermStr.split(':');
            const endMins = parseInt(h) * 60 + parseInt(m);
            if (currentMinutes === endMins + 5) {
                console.log(`🕒 Automatización: Enviando reporte de ${v.nombre}...`);
                await sendReportByEmail(dateStr, v.id);
            }
        }
    } catch (e) { console.error("Error en scheduler:", e.message); }
}, 60000); // Revisar cada minuto

app.get('/api/reporte/data', async (req, res) => {
    try {
        let { inicio, fin, usuario, vale_id } = req.query;

        if (!inicio) { 
            const now = new Date(); 
            const l = (d) => { const z = d.getTimezoneOffset() * 60000; return new Date(d.getTime() - z).toISOString().split('T')[0]; }; 
            inicio = l(now); fin = l(now); 
        }
        const finSQL = fin + ' 23:59:59';
        
        let where = `WHERE a.fecha_hora >= ? AND a.fecha_hora <= ?`;
        const p = [inicio, finSQL];
        
        if (usuario) { where += ` AND (u.nombre_completo LIKE ? OR u.zk_id LIKE ? OR u.rut LIKE ?)`; p.push(`%${usuario}%`, `%${usuario}%`, `%${usuario}%`); }
        if (vale_id && vale_id !== 'null') { where += ` AND v.id = ?`; p.push(vale_id); }

        const logs = await dbQuery(`
            SELECT DISTINCT TO_CHAR(a.fecha_hora, 'YYYY-MM-DD HH24:MI:SS') as fecha_hora_sort, a.id, TO_CHAR(a.fecha_hora, 'YYYY-MM-DD HH24:MI:SS') as fecha_hora, u.zk_id, u.nombre_completo, u.rut, c.nombre as area, c.codigo as area_codigo, 
                   v.nombre as nombre_vale, t.nombre as horario, a.tipo_evento_id 
            FROM asistencias a 
            LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id 
            LEFT JOIN centros_costo c ON u.centro_costo_id = c.id 
            LEFT JOIN vale_tipo v ON a.fecha_hora::time BETWEEN v.hora_inicio AND v.hora_termino 
            LEFT JOIN turnos t ON v.turno_id = t.id
            ${where} ORDER BY fecha_hora_sort DESC`, p);
        
        const vales = await dbQuery('SELECT * FROM vale_tipo ORDER BY nombre ASC');
        res.json({ logs, vales });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/sync', (req, res) => { sincronizando=false; autoSync(); res.json({ success: true }); });

// Servir frontend React
app.use(express.static(path.join(__dirname, 'frontend-casino/dist')));
app.get('/{*path}', (req, res) => res.sendFile(path.join(__dirname, 'frontend-casino/dist/index.html')));

app.listen(port, () => console.log(`\n=== SERVER LISTO: http://localhost:${port} ===\n`));