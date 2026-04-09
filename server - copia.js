const express = require('express');
const cors = require('cors');
const session = require('express-session');
const ZKLib = require('node-zklib');
const mysql = require('mysql2/promise');
const excel = require('exceljs');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const app = express();
const port = 3000;

// --- CONFIGURACIÓN ---
const dbConfig = { 
    host: 'localhost', 
    user: 'root', 
    password: 'admin', 
    database: 'zk_casino',
    dateStrings: true, 
    timezone: '-03:00' 
};

const zkConfig = { ip: '192.168.10.24', port: 4370, timeout: 10000, inport: 5200 };

const sseClients = new Set();

// --- MIDDLEWARES ---
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
    secret: 'karmac_secret_key_99',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1800000 } // 30 min
}));

// Servir la carpeta pública (para el audio)
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'public/uploads')));

// Configuración de Multer
const storage = multer.diskStorage({
  destination: function (req, file, cb) { cb(null, path.join(__dirname, 'public/uploads')) },
  filename: function (req, file, cb) { cb(null, 'audio_confirmacion.mp3') }
});
const upload = multer({ storage: storage });

process.on('unhandledRejection', (r) => console.log('Info System:', r.message || r));
process.on('uncaughtException', (e) => console.log('Error System:', e.message));

// ============================================================
// 1. ROBOT DE SINCRONIZACIÓN AUTOMÁTICA
// ============================================================
let sincronizando = false;

async function sincronizarAutomaticamente(rtLog = null) {
    if (sincronizando && !rtLog) return;
    if (!rtLog) sincronizando = true;
    
    let zk = null;
    let conn = null;
    try {
        conn = await mysql.createConnection(dbConfig);

        // Si no es un log en tiempo real, sincronizamos usuarios
        if (!rtLog) {
            zk = new ZKLib(zkConfig.ip, zkConfig.port, 10000, 4000);
            await new Promise((resolve, reject) => {
                let done = false;
                zk.createSocket((err) => { if (!done) { if (err) return reject(err); done = true; resolve(); } });
                setTimeout(() => { if (!done) { done = true; resolve(); } }, 3000);
            });

            const users = await zk.getUsers();
            if (users && users.data) {
                for (const u of users.data) {
                    const uid = u.userId;
                    const name = (u.name && u.name.trim() !== '') ? u.name : `Empleado ${uid}`;
                    await conn.execute(
                        `INSERT INTO usuarios (zk_id, nombre_completo, perfil_id) VALUES (?, ?, 1) 
                         ON DUPLICATE KEY UPDATE nombre_completo = VALUES(nombre_completo)`, 
                        [uid, name]
                    );
                }
            }
        }

        let procesarLogs = [];
        if (rtLog) {
            // Un solo log viene desde tiempo real, lo envolvemos en un arreglo
            procesarLogs = [rtLog];
        } else {
            // Descargar historial si no es tiempo real
            const logs = await zk.getAttendances();
            if (logs && logs.data) procesarLogs = logs.data;
        }

        let nuevos = 0;

        for (const log of procesarLogs) {
            if (!log.recordTime) continue;
                
                const d = new Date(log.recordTime);
                const fmt = (n) => String(n).padStart(2,'0');
                const fechaStr = `${d.getFullYear()}-${fmt(d.getMonth()+1)}-${fmt(d.getDate())}`;
                const horaStr = `${fmt(d.getHours())}:${fmt(d.getMinutes())}:${fmt(d.getSeconds())}`;
                const fechaSQL = `${fechaStr} ${horaStr}`;
                
                const userId = (log.deviceUserId !== undefined) ? log.deviceUserId : (log.uid || 0);
                const action = (log.action !== undefined) ? log.action : 0; 

                let permitir = true;
                const [rows] = await conn.execute(`SELECT perfil_id FROM usuarios WHERE zk_id = ?`, [userId]);
                const perfilId = (rows.length > 0) ? rows[0].perfil_id : 1;

                if (perfilId === 1) { 
                    const [vales] = await conn.execute(`SELECT * FROM vale_tipo WHERE ? BETWEEN hora_inicio AND hora_termino`, [horaStr]);
                    if (vales.length > 0) {
                        const vale = vales[0];
                        const [conteo] = await conn.execute(
                            `SELECT COUNT(*) as cnt FROM asistencias 
                             WHERE zk_usuario_id = ? AND DATE(fecha_hora) = ? 
                             AND TIME(fecha_hora) BETWEEN ? AND ?`,
                            [userId, fechaStr, vale.hora_inicio, vale.hora_termino]
                        );
                        if (conteo[0].cnt > 0) permitir = false;
                    }
                }

                if (permitir) {
                    const [res] = await conn.execute(
                        `INSERT IGNORE INTO asistencias (zk_usuario_id, fecha_hora, tipo_evento_id) VALUES (?, ?, ?)`,
                        [userId, fechaSQL, action]
                    );
                    if (res.affectedRows > 0) {
                        nuevos++;
                        const [logsSQL] = await conn.execute(`
                            SELECT DISTINCT a.id, a.fecha_hora, u.zk_id, u.rut, u.nombre_completo, c.nombre as area, c.codigo as area_codigo, 
                                   v.nombre as nombre_vale, t.nombre as horario, a.tipo_evento_id 
                            FROM asistencias a 
                            LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id 
                            LEFT JOIN centros_costo c ON u.centro_costo_id = c.id 
                            LEFT JOIN vale_tipo v ON TIME(a.fecha_hora) BETWEEN v.hora_inicio AND v.hora_termino 
                            LEFT JOIN turnos t ON v.turno_id = t.id
                            WHERE a.id = ?`, [res.insertId]);
                        if(logsSQL.length > 0) {
                            const payload = JSON.stringify({ type: 'marcaje', data: logsSQL[0] });
                            sseClients.forEach(c => c.write(`data: ${payload}\n\n`));
                        }
                    }
                } // END IF PERMITIR
        } // END FOR PROCESAR_LOGS

        await conn.end();
        if (nuevos > 0) console.log(`✅ [AUTO] Sync: ${nuevos} nuevos.`);

    } catch (e) {
        if (e.code !== 'ETIMEDOUT') console.error("❌ Sync Error:", e.message);
    } finally {
        if (zk) { try { await zk.disconnect(); } catch(e) {} }
        if (!rtLog) sincronizando = false;
    }
}

// Reducimos la frecuencia de la sync pesada ya que confiamos en RT, una cada 5 minutos
setInterval(() => sincronizarAutomaticamente(), 300000);
setTimeout(() => sincronizarAutomaticamente(), 3000);

let zkRealTime = null;
let rTimeConnected = false;
let realTimeConnecting = false;

async function keepRealTimeConnected() {
    if (rTimeConnected || realTimeConnecting) return;
    realTimeConnecting = true;
    
    try {
        if(zkRealTime) {
            try { await zkRealTime.disconnect(); } catch(e){}
        }
        
        zkRealTime = new ZKLib(zkConfig.ip, zkConfig.port, 10000, 4000);
        
        // Conectar formalmente
        await zkRealTime.createSocket();
        
        // Habilitar la escucha RT
        zkRealTime.getRealTimeLogs(async (log) => {
            if(log && log.recordTime) {
               console.log("⚡ [RT] Marca Instantánea!", log.deviceUserId || log.uid);
               sincronizarAutomaticamente(log);
            }
        });

        rTimeConnected = true;
        console.log("✅ [RT] Escucha de Tiempo Real ZK ACTIVADA.");
        
    } catch(e) {
        console.log("⚠️ [RT] RT Listener fallido, reintentando después...", e.message);
        rTimeConnected = false;
        if(zkRealTime) { try { await zkRealTime.disconnect(); } catch(ex){} }
    } finally {
        realTimeConnecting = false;
    }
}
setInterval(keepRealTimeConnected, 15000); // Revisión cada 15 segundos en vez de 5
setTimeout(keepRealTimeConnected, 1000);


// ============================================================
// 2. RUTAS API
// ============================================================

app.get('/api/live', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    sseClients.add(res);
    req.on('close', () => { sseClients.delete(res); });
});

// LOGIN
app.post('/api/login', async (req, res) => {
    const { usuario, password } = req.body;
    try {
        const conn = await mysql.createConnection(dbConfig);
        const [rows] = await conn.execute('SELECT * FROM usuarios_sistema WHERE usuario = ? AND password = ?', [usuario, password]);
        if (rows.length > 0) {
            const user = rows[0];
            const [log] = await conn.execute('INSERT INTO login_logs (usuario_id, usuario_nombre, ip_address) VALUES (?, ?, ?)', [user.id, user.nombre, req.ip]);
            await conn.end();
            req.session.user = user;
            res.json({ success: true, user, logId: log.insertId });
        } else {
            await conn.end();
            res.status(401).json({ success: false, message: "Credenciales incorrectas" });
        }
    } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/logout', async (req, res) => {
    req.session.destroy();
    if (req.body.logId) {
        try { const c = await mysql.createConnection(dbConfig); await c.execute('UPDATE login_logs SET fecha_fin = NOW() WHERE id = ?', [req.body.logId]); await c.end(); } catch(e){}
    }
    res.json({ success: true });
});

// ============================================================
// CONFIGURACIÓN AUDIO
// ============================================================
const configFile = path.join(__dirname, 'config.json');

app.get('/api/config', (req, res) => {
    try {
        if (!fs.existsSync(configFile)) {
            fs.writeFileSync(configFile, JSON.stringify({ volumenAudio: 50, audioFilename: '' }));
        }
        const config = JSON.parse(fs.readFileSync(configFile));
        res.json(config);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/config/audio', upload.single('audio'), (req, res) => {
    try {
        let config = { volumenAudio: 50, audioFilename: '' };
        if (fs.existsSync(configFile)) {
            config = JSON.parse(fs.readFileSync(configFile));
        }

        // Si se subió campo volumen, actualizamos
        if (req.body.volumen) {
            config.volumenAudio = parseInt(req.body.volumen);
        }

        // Si se subió un archivo, lo asignamos
        if (req.file) {
            config.audioFilename = req.file.filename;
        }

        fs.writeFileSync(configFile, JSON.stringify(config));
        res.json({ success: true, config });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ============================================================
// CRUD USUARIOS DEL SISTEMA (APP DASHBOARD)
// ============================================================

app.get('/api/usuarios_sistema', async (req, res) => {
    try {
        const conn = await mysql.createConnection(dbConfig);
        const [rows] = await conn.execute('SELECT id, usuario, nombre, perfil_id FROM usuarios_sistema');
        await conn.end();
        res.json(rows);
    } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/usuarios_sistema', async (req, res) => {
    const { usuario, password, nombre, perfil_id } = req.body;
    try {
        const conn = await mysql.createConnection(dbConfig);
        const [result] = await conn.execute(
            'INSERT INTO usuarios_sistema (usuario, password, nombre, perfil_id) VALUES (?, ?, ?, ?)',
            [usuario, password, nombre, perfil_id]
        );
        await conn.end();
        res.json({ success: true, id: result.insertId });
    } catch(e) { res.status(500).json({ success: false, error: e.message }); }
});

app.put('/api/usuarios_sistema/:id', async (req, res) => {
    const { id } = req.params;
    const { usuario, password, nombre, perfil_id } = req.body;
    try {
        const conn = await mysql.createConnection(dbConfig);
        if (password) {
            await conn.execute(
                'UPDATE usuarios_sistema SET usuario=?, password=?, nombre=?, perfil_id=? WHERE id=?',
                [usuario, password, nombre, perfil_id, id]
            );
        } else {
            await conn.execute(
                'UPDATE usuarios_sistema SET usuario=?, nombre=?, perfil_id=? WHERE id=?',
                [usuario, nombre, perfil_id, id]
            );
        }
        await conn.end();
        res.json({ success: true });
    } catch(e) { res.status(500).json({ success: false, error: e.message }); }
});

app.delete('/api/usuarios_sistema/:id', async (req, res) => {
    const { id } = req.params;
    try {
        const conn = await mysql.createConnection(dbConfig);
        await conn.execute('DELETE FROM usuarios_sistema WHERE id = ?', [id]);
        await conn.end();
        res.json({ success: true });
    } catch(e) { res.status(500).json({ success: false, error: e.message }); }
});

// ============================================================
// CRUD ROLES Y PERMISOS (PERFILES / REGLAS)
// ============================================================

// 1. Obtener todos los Perfiles (Roles)
app.get('/api/perfiles', async (req, res) => {
    try {
        const conn = await mysql.createConnection(dbConfig);
        const [rows] = await conn.execute('SELECT id, nombre FROM perfiles ORDER BY id ASC');
        await conn.end();
        res.json(rows);
    } catch(e) { res.status(500).json({ error: e.message }); }
});

// 2. Crear un Perfil Nuevo
app.post('/api/perfiles', async (req, res) => {
    const { nombre } = req.body;
    try {
        const conn = await mysql.createConnection(dbConfig);
        const [result] = await conn.execute('INSERT INTO perfiles (nombre) VALUES (?)', [nombre]);
        await conn.end();
        res.json({ success: true, id: result.insertId });
    } catch(e) { res.status(500).json({ success: false, error: e.message }); }
});

// 3. Eliminar un Perfil (Y elimina sus reglas en cascada si es necesario)
app.delete('/api/perfiles/:id', async (req, res) => {
    const { id } = req.params;
    try {
        const conn = await mysql.createConnection(dbConfig);
        await conn.execute('DELETE FROM perfil_reglas WHERE perfil_id = ?', [id]);
        await conn.execute('DELETE FROM perfiles WHERE id = ?', [id]);
        await conn.end();
        res.json({ success: true, message: "Perfil y reglas eliminados" });
    } catch(e) { res.status(500).json({ success: false, error: e.message }); }
});

// 4. Obtener Reglas (Permisos Horarios) de un perfil especifico
app.get('/api/perfiles/:id/reglas', async (req, res) => {
    const { id } = req.params;
    try {
        const conn = await mysql.createConnection(dbConfig);
        const [rows] = await conn.execute('SELECT id, nombre_rango, hora_inicio, hora_fin FROM perfil_reglas WHERE perfil_id = ? ORDER BY hora_inicio ASC', [id]);
        await conn.end();
        res.json(rows);
    } catch(e) { res.status(500).json({ error: e.message }); }
});

// 5. Añadir (POST) una nueva regla horaria a un perfil
app.post('/api/perfiles/:id/reglas', async (req, res) => {
    const { id } = req.params;
    const { nombre_rango, hora_inicio, hora_fin } = req.body;
    try {
        const conn = await mysql.createConnection(dbConfig);
        const [result] = await conn.execute(
            'INSERT INTO perfil_reglas (perfil_id, nombre_rango, hora_inicio, hora_fin) VALUES (?, ?, ?, ?)',
            [id, nombre_rango, hora_inicio, hora_fin]
        );
        await conn.end();
        res.json({ success: true, id: result.insertId });
    } catch(e) { res.status(500).json({ success: false, error: e.message }); }
});

// 6. Eliminar una regla específica
app.delete('/api/perfil_reglas/:regla_id', async (req, res) => {
    const { regla_id } = req.params;
    try {
        const conn = await mysql.createConnection(dbConfig);
        await conn.execute('DELETE FROM perfil_reglas WHERE id = ?', [regla_id]);
        await conn.end();
        res.json({ success: true });
    } catch(e) { res.status(500).json({ success: false, error: e.message }); }
});

// DASHBOARD
app.get('/api/dashboard', async (req, res) => {
    try {
        const conn = await mysql.createConnection(dbConfig);
        let { inicio, fin, usuario, vale_id } = req.query;

        if (!inicio) { 
            const now = new Date(); 
            const l = (d) => { const z = d.getTimezoneOffset() * 60000; return new Date(d.getTime() - z).toISOString().split('T')[0]; }; 
            inicio = l(now); fin = l(now); 
        }
        const finSQL = fin + ' 23:59:59';
        
        let where = `WHERE a.fecha_hora >= ? AND a.fecha_hora <= ?`;
        const p = [inicio, finSQL];
        
        if (usuario) { where += ` AND (u.nombre_completo LIKE ? OR u.zk_id LIKE ?)`; p.push(`%${usuario}%`, `%${usuario}%`); }
        if (vale_id) { where += ` AND v.id = ?`; p.push(vale_id); }

        const [stats] = await conn.execute(`
            SELECT COALESCE(v.nombre, 'Sin Clasificar') as title, COUNT(DISTINCT a.id) as value 
            FROM asistencias a 
            LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id 
            LEFT JOIN vale_tipo v ON TIME(a.fecha_hora) BETWEEN v.hora_inicio AND v.hora_termino 
            ${where} GROUP BY v.nombre`, p);
        
        const [logs] = await conn.execute(`
            SELECT DISTINCT a.id, a.fecha_hora, u.zk_id, u.rut, u.nombre_completo, c.nombre as area, c.codigo as area_codigo, 
                   v.nombre as nombre_vale, t.nombre as horario, a.tipo_evento_id 
            FROM asistencias a 
            LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id 
            LEFT JOIN centros_costo c ON u.centro_costo_id = c.id 
            LEFT JOIN vale_tipo v ON TIME(a.fecha_hora) BETWEEN v.hora_inicio AND v.hora_termino 
            LEFT JOIN turnos t ON v.turno_id = t.id
            ${where} ORDER BY a.fecha_hora DESC`, p);
        
        const [vales] = await conn.execute('SELECT * FROM vale_tipo ORDER BY nombre ASC');
        await conn.end();
        res.json({ stats, logs, vales });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// USUARIOS
app.get('/api/usuarios', async (req, res) => {
    try {
        const conn = await mysql.createConnection(dbConfig);
        const [users] = await conn.execute(`SELECT u.zk_id, u.rut, u.nombre_completo, u.perfil_id, u.cargo_id, c.id as area_id, c.codigo as area_codigo, c.nombre as area_nombre, cg.nombre as cargo_nombre FROM usuarios u LEFT JOIN centros_costo c ON u.centro_costo_id = c.id LEFT JOIN cargos cg ON u.cargo_id = cg.id ORDER BY u.nombre_completo ASC`);
        const [areas] = await conn.execute('SELECT * FROM centros_costo ORDER BY codigo ASC');
        const [perfiles] = await conn.execute('SELECT * FROM perfiles ORDER BY id ASC');
        const [cargos] = await conn.execute('SELECT * FROM cargos ORDER BY nombre ASC');
        await conn.end();
        res.json({ users, areas, perfiles, cargos });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/usuarios', async (req, res) => {
    let { zk_id, nombre_completo, perfil_id, centro_costo_id, cargo_id } = req.body;
    if (!centro_costo_id) centro_costo_id = null;
    if (!cargo_id) cargo_id = null;
    if (!perfil_id) perfil_id = 1;

    try {
        const conn = await mysql.createConnection(dbConfig);
        await conn.execute(
            `INSERT INTO usuarios (zk_id, nombre_completo, perfil_id, centro_costo_id, cargo_id) VALUES (?,?,?,?,?) 
             ON DUPLICATE KEY UPDATE nombre_completo=?, perfil_id=?, centro_costo_id=?, cargo_id=?`, 
            [zk_id, nombre_completo, perfil_id, centro_costo_id, cargo_id, nombre_completo, perfil_id, centro_costo_id, cargo_id]
        );
        await conn.end();
        res.json({ success: true });
    } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/zk/editar', async (req, res) => {
    let { zk_id, rut, nombre_completo, perfil_id, centro_costo_id, cargo_id } = req.body;
    if (!centro_costo_id) centro_costo_id = null;
    if (!cargo_id) cargo_id = null;
    if (!perfil_id) perfil_id = 1;

    // Validación de RUT Chileno
    if (rut) {
        if (!/^[0-9]+[-|‐]{1}[0-9kK]{1}$/.test(rut)) {
            return res.status(400).json({ success: false, error: "El RUT ingresado no tiene un formato válido (Ej: 12345678-9)" });
        }
        let tmp = rut.split('-');
        let digv = tmp[1]; 
        let dRut = tmp[0];
        if (digv == 'K') digv = 'k';
        let M = 0, S = 1;
        for (; dRut; dRut = Math.floor(dRut / 10)) { S = (S + dRut % 10 * (9 - M++ % 6)) % 11; }
        
        let dvCalc = S ? S - 1 : 'k';
        if (dvCalc.toString() !== digv.toLowerCase()) {
             return res.status(400).json({ success: false, error: "El RUT ingresado no es un RUT válido en Chile (Dígito verificador incorrecto)." });
        }
    } else {
        rut = null;
    }

    try {
        // 1. Guardar en Base de Datos MySQL
        const conn = await mysql.createConnection(dbConfig);
        await conn.execute(
            `INSERT INTO usuarios (zk_id, rut, nombre_completo, perfil_id, centro_costo_id, cargo_id) VALUES (?,?,?,?,?,?) 
             ON DUPLICATE KEY UPDATE rut=?, nombre_completo=?, perfil_id=?, centro_costo_id=?, cargo_id=?`, 
            [zk_id, rut, nombre_completo, perfil_id, centro_costo_id, cargo_id, rut, nombre_completo, perfil_id, centro_costo_id, cargo_id]
        );
        await conn.end();

        // 2. Intentar guardar en Reloj ZKTeco
        let zkSuccess = false;

        // Preparar el Buffer del comando CMD_USER_WRQ (Comando 8)
        // Estructura UserData de 72 bytes en ZKTeco
        const userBuffer = Buffer.alloc(72);
        userBuffer.fill(0);
        
        // UID (2 bytes)
        userBuffer.writeUInt16LE(parseInt(zk_id), 0);
        
        // Role (1 byte, 0 = User, 14 = Admin)
        userBuffer.writeUInt8(parseInt(perfil_id) === 2 ? 14 : 0, 2);
        
        // Password (8 bytes) - Vacio
        // Name (24 bytes)
        const nameBuf = Buffer.from(nombre_completo.substring(0, 24).padEnd(24, '\0'), 'utf8');
        nameBuf.copy(userBuffer, 11);
        
        // Card (4 bytes) - Sin tarjeta por ahora
        // Group (1 byte) - Grupo 1 por defecto
        userBuffer.writeUInt8(1, 39);
        
        // User ID String (24 bytes)
        const userIdStrBuf = Buffer.from(String(zk_id).padEnd(24, '\0'), 'ascii');
        userIdStrBuf.copy(userBuffer, 48);

        let localZk = null;

        try {
            if (rTimeConnected && zkRealTime && zkRealTime.zklibTcp && zkRealTime.zklibTcp.socket) {
                console.log("Reutilizando conexión RT para editar usuario...");
                await zkRealTime.executeCmd(8, userBuffer);
                zkSuccess = true;
            } else {
                console.log("Conexión RT no disponible, creando nueva para editar usuario...");
                localZk = new ZKLib(zkConfig.ip, zkConfig.port, 5000, 4000);
                await new Promise((resolve, reject) => {
                    let done = false;
                    localZk.createSocket((err) => { if (!done) { if (err) return reject(err); done = true; resolve(); } });
                    setTimeout(() => { if (!done) { done = true; reject(new Error("Timeout comunicando con ZKTeco")); } }, 3000);
                });
                await localZk.executeCmd(8, userBuffer);
                zkSuccess = true;
            }
        } catch (zkErr) {
            console.error("Error actualizando ZK:", zkErr.message);
        } finally {
            if (localZk) { try { await localZk.disconnect(); } catch(e){} }
        }

        if (zkSuccess) {
            res.json({ success: true, message: "Usuario actualizado en BD y Reloj ZKTeco exitosamente." });
        } else {
            res.json({ success: true, message: "Usuario actualizado en la BD local pero hubo un error de conexión con el Reloj ZKTeco." });
        }

    } catch(e) { 
        res.status(500).json({ success: false, error: e.message }); 
    }
});

app.delete('/api/zk/usuarios/:zk_id', async (req, res) => {
    const { zk_id } = req.params;

    try {
        // 1. Borrar de Base de Datos MySQL (incluyendo FKs en cascada)
        const conn = await mysql.createConnection(dbConfig);
        await conn.execute('DELETE FROM asistencias WHERE zk_usuario_id = ?', [zk_id]);
        await conn.execute('DELETE FROM usuarios WHERE zk_id = ?', [zk_id]);
        await conn.end();

        // 2. Intentar borrar del Reloj ZKTeco
        let zkSuccess = false;
        
        // Preparar el Buffer del comando CMD_DELETE_USER (Comando 18)
        // Estructura: uid (2 bytes UInt16LE)
        const uidBuffer = Buffer.alloc(2);
        uidBuffer.writeUInt16LE(parseInt(zk_id), 0);

        let localZk = null;

        try {
            if (rTimeConnected && zkRealTime && zkRealTime.zklibTcp && zkRealTime.zklibTcp.socket) {
                console.log("Reutilizando conexión RT para eliminar usuario...");
                await zkRealTime.executeCmd(18, uidBuffer); // 18 = COMMANDS.CMD_DELETE_USER
                zkSuccess = true;
            } else {
                console.log("Conexión RT no disponible, creando nueva para eliminar usuario...");
                localZk = new ZKLib(zkConfig.ip, zkConfig.port, 5000, 4000);
                await new Promise((resolve, reject) => {
                    let done = false;
                    localZk.createSocket((err) => { if (!done) { if (err) return reject(err); done = true; resolve(); } });
                    setTimeout(() => { if (!done) { done = true; reject(new Error("Timeout comunicando con ZKTeco")); } }, 3000);
                });
                await localZk.executeCmd(18, uidBuffer);
                zkSuccess = true;
            }
        } catch (zkErr) {
            console.error("Error eliminando ZK:", zkErr.message);
        } finally {
            if (localZk) { try { await localZk.disconnect(); } catch(e){} }
        }

        if (zkSuccess) {
            res.json({ success: true, message: "Usuario eliminado de la BD y Reloj ZKTeco." });
        } else {
            res.json({ success: true, message: "Usuario eliminado de la BD local pero hubo un error de conexión con el Reloj ZKTeco." });
        }

    } catch(e) { 
        res.status(500).json({ success: false, error: e.message }); 
    }
});

// VALES
app.get('/api/vales', async (req, res) => {
    try {
        const conn = await mysql.createConnection(dbConfig);
        const [vales] = await conn.execute(`SELECT v.*, t.nombre as turno_nombre FROM vale_tipo v LEFT JOIN turnos t ON v.turno_id = t.id ORDER BY v.hora_inicio`);
        const [turnos] = await conn.execute('SELECT * FROM turnos ORDER BY nombre');
        await conn.end();
        res.json({ vales, turnos });
    } catch(e) { res.status(500).json({error:e.message}); }
});

app.post('/api/vales', async (req, res) => {
    const { id, nombre, hora_inicio, hora_termino, turno_id } = req.body;
    const tid = turno_id || null;
    try {
        const conn = await mysql.createConnection(dbConfig);
        if(id) await conn.execute('UPDATE vale_tipo SET nombre=?, hora_inicio=?, hora_termino=?, turno_id=? WHERE id=?', [nombre, hora_inicio, hora_termino, tid, id]);
        else await conn.execute('INSERT INTO vale_tipo (nombre, hora_inicio, hora_termino, turno_id) VALUES (?,?,?,?)', [nombre, hora_inicio, hora_termino, tid]);
        await conn.end();
        res.json({ success: true });
    } catch(e) { res.status(500).json({error:e.message}); }
});

app.delete('/api/vales/:id', async (req, res) => {
    try {
        const conn = await mysql.createConnection(dbConfig);
        await conn.execute('DELETE FROM vale_tipo WHERE id=?', [req.params.id]);
        await conn.end();
        res.json({ success: true });
    } catch(e) { res.status(500).json({error:e.message}); }
});

// ==========================================
// API EXCEL (MODIFICADA)
// ==========================================
app.get('/reporte/descargar', async (req, res) => {
    const { inicio, fin, usuario, vale_id } = req.query;
    if(!inicio) return res.send("Error: Faltan fechas");

    try {
        const conn = await mysql.createConnection(dbConfig);
        let sql = `
            SELECT DISTINCT u.zk_id, u.rut, u.nombre_completo, c.nombre as area, c.codigo as area_codigo, 
                   cg.nombre as cargo, a.fecha_hora, COALESCE(v.nombre, 'Sin Vale') as vale, t.nombre as turno, 
                   CASE WHEN u.perfil_id=2 THEN 'Admin' ELSE 'General' END as perfil
            FROM asistencias a
            LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id
            LEFT JOIN centros_costo c ON u.centro_costo_id = c.id
            LEFT JOIN cargos cg ON u.cargo_id = cg.id
            LEFT JOIN vale_tipo v ON TIME(a.fecha_hora) BETWEEN v.hora_inicio AND v.hora_termino
            LEFT JOIN turnos t ON v.turno_id = t.id
            WHERE a.fecha_hora >= ? AND a.fecha_hora <= ?
        `;
        const params = [inicio, fin + ' 23:59:59'];
        if (usuario) { sql += " AND (u.nombre_completo LIKE ? OR u.zk_id LIKE ?)"; params.push(`%${usuario}%`, `%${usuario}%`); }
        if (vale_id) { sql += " AND v.id = ?"; params.push(vale_id); }
        sql += " ORDER BY a.fecha_hora ASC";

        const [rows] = await conn.execute(sql, params);
        await conn.end();

        const wb = new excel.Workbook(); 
        const sh = wb.addWorksheet('Reporte');
        
        try { if (fs.existsSync('logo.png')) { const id = wb.addImage({ filename: 'logo.png', extension: 'png' }); sh.addImage(id, { tl: { col: 0, row: 0 }, br: { col: 2, row: 4 } }); } } catch(e){}

        sh.mergeCells('C1:H2'); sh.getCell('C1').value = 'REPORTE DE ASISTENCIA'; 
        sh.getCell('C1').font={size:16,bold:true}; sh.getCell('C1').alignment={vertical:'middle',horizontal:'center'};
        
        sh.mergeCells('C3:H4'); sh.getCell('C3').value = `Periodo: ${inicio} al ${fin}`; 
        sh.getCell('C3').alignment={vertical:'middle',horizontal:'center'};

        const resumen = {}; rows.forEach(r => { const k=r.vale||'Sin Vale'; resumen[k]=(resumen[k]||0)+1; });
        let row=6; sh.getCell(`A${row}`).value="RESUMEN:"; sh.getCell(`A${row}`).font={bold:true,underline:true}; row++;
        Object.keys(resumen).forEach(k => { sh.getCell(`A${row}`).value=k; sh.getCell(`B${row}`).value=resumen[k]; row++; });
        sh.getCell(`A${row}`).value="TOTAL"; sh.getCell(`A${row}`).font={bold:true}; sh.getCell(`B${row}`).value=rows.length; sh.getCell(`B${row}`).font={bold:true}; row+=2;

        // --- CABECERAS MODIFICADAS ---
        sh.getRow(row).values = ['ID','RUT','Nombre','Cargo','Fecha','Hora','Vale','Turno','Centro Costos', 'Código']; // Quitamos Perfil
        sh.getRow(row).font={bold:true,color:{argb:'FFFFFFFF'}}; sh.getRow(row).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF007BFF'}};
        
        // --- COLUMNAS MODIFICADAS ---
        sh.columns=[
            {key:'id',width:12}, 
            {key:'rut',width:15}, 
            {key:'n',width:35}, 
            {key:'c',width:20},
            {key:'f',width:15}, 
            {key:'h',width:12}, 
            {key:'v',width:15}, 
            {key:'t',width:15}, 
            {key:'an',width:30}, // Nombre Área
            {key:'ac',width:15}  // Código Área
        ];

        rows.forEach(r => {
            const pt = r.fecha_hora.split(' ');
            sh.addRow({ 
                id: r.zk_id, 
                rut: r.rut || '-',
                n: r.nombre_completo, 
                c: r.cargo||'-', 
                f: pt[0], 
                h: pt[1], 
                v: r.vale, 
                t: r.turno||'-', 
                an: r.area || '-',        // Nombre Centro Costo
                ac: r.area_codigo || '-'  // Código (sin corchetes)
            });
        });

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename=Reporte_${inicio}.xlsx`);
        await wb.xlsx.write(res); res.end();

    } catch (e) { res.send(e.message); }
});

// API Reporte General
app.get('/api/reporte/data', async (req, res) => { res.redirect(`/api/dashboard?${new URLSearchParams(req.query).toString()}`); });

// Sync Manual
app.get('/sync', async (req, res) => {
    sincronizando = false;
    sincronizarAutomaticamente();
    res.json({ success: true, message: "Sincronización iniciada" });
});

// ============================================================
// MODULO: CONFIGURACIÓN DE AUDIO
// ============================================================

const CONFIG_FILE = path.join(__dirname, 'config.json');

// Obtener Configuración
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

// Guardar Configuración e Imagen/Audio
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
        res.json({ success: true, message: "Configuración guardada extiosamenente." });
    } catch (e) {
        console.error("Error guardando audio", e);
        res.status(500).json({ error: "No se pudo guardar la configuración." });
    }
});

app.listen(port, () => console.log(`\n=== SERVER LISTO: http://localhost:${port} ===\n`));