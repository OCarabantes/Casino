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
const port = process.env.PORT || 3000;

// --- CONFIGURACIÓN BASE DE DATOS (PostgreSQL Pool) ---
const pool = new Pool({
    host:     process.env.DB_HOST     || 'localhost',
    user:     process.env.DB_USER     || 'root',
    password: process.env.DB_PASSWORD || 'admin',
    database: process.env.DB_NAME     || 'zk_casino',
    port:     parseInt(process.env.DB_PORT || '5432'),
});

// Auto-migración para que login_logs acepte IDs de usuarios alfanuméricos / UUIDs de la API Central
pool.query(`
    DO $$
    BEGIN
        IF EXISTS (
            SELECT 1 FROM information_schema.columns 
            WHERE table_name = 'login_logs' AND column_name = 'usuario_id' AND data_type = 'integer'
        ) THEN
            ALTER TABLE login_logs ALTER COLUMN usuario_id TYPE VARCHAR(100);
        END IF;
    END $$;
`).catch(err => console.log('Aviso migración login_logs:', err.message));

// Helper: ejecutar query pg con la misma interfaz que mysql2
// Retorna array de filas directamente (equivalente al [rows] de mysql2)
const dbQuery = async (sql, params = []) => {
    const result = await pool.query(sql, params);
    return result.rows;
};

const zkIp   = process.env.ZK_IP   || '192.168.10.24';
const zkPort = parseInt(process.env.ZK_PORT || '4370');
const zkConfig = { ip: zkIp, port: zkPort, timeout: 10000, inport: 5200 };
const CONFIG_FILE = path.join(__dirname, 'config.json');

const usersApiConfig = {
    url: (process.env.USERS_API_URL || 'http://localhost:3010').replace(/\/$/, ''),
    clientId: process.env.USERS_API_CLIENT_ID || '',
    clientSecret: process.env.USERS_API_CLIENT_SECRET || '',
    company: process.env.USERS_API_COMPANY || '',
    pageSize: Math.min(Math.max(parseInt(process.env.USERS_API_PAGE_SIZE || '100'), 1), 100),
    timeoutMs: Math.max(parseInt(process.env.USERS_API_TIMEOUT_MS || '10000'), 1000)
};

const usersApiEnabled = () => Boolean(
    usersApiConfig.url && usersApiConfig.clientId && usersApiConfig.clientSecret && usersApiConfig.company
);

const normalizeRut = (rut) => String(rut || '').replace(/\./g, '').replace(/\s/g, '').toLowerCase();
const normalizeCompany = (company) => String(company || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

const zkIdFromRut = (rut) => {
    const normalized = normalizeRut(rut);
    const match = normalized.match(/^(\d{7,8})-[0-9k]$/);
    return match ? match[1] : null;
};

const fetchCompanyUsers = async () => {
    if (!usersApiEnabled()) return null;

    const authorization = `Basic ${Buffer.from(`${usersApiConfig.clientId}:${usersApiConfig.clientSecret}`).toString('base64')}`;
    const users = [];
    let page = 1;
    let total = null;

    while (total === null || users.length < total) {
        const params = new URLSearchParams({
            page: String(page),
            limit: String(usersApiConfig.pageSize),
            company: usersApiConfig.company,
            sortBy: 'createdAt',
            sortOrder: 'ASC'
        });
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), usersApiConfig.timeoutMs);
        let response;
        try {
            response = await fetch(`${usersApiConfig.url}/api/integrations/users?${params}`, {
                headers: { Authorization: authorization, Accept: 'application/json' },
                signal: controller.signal
            });
        } finally {
            clearTimeout(timeout);
        }

        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(`API de usuarios respondió ${response.status}: ${body?.error?.message || body?.error || response.statusText}`);
        }
        if (!Array.isArray(body.data) || !body.pagination) {
            throw new Error('Respuesta inválida de la API de usuarios');
        }

        users.push(...body.data);
        total = Number(body.pagination.total);
        if (body.data.length === 0 || page >= Number(body.pagination.totalPages)) break;
        page += 1;
    }

    return users;
};

const syncCompanyUsers = async () => {
    const externalUsers = await fetchCompanyUsers();
    if (!externalUsers) return { configured: false, imported: 0, skipped: 0 };

    let imported = 0;
    let skipped = 0;
    const expectedCompany = normalizeCompany(usersApiConfig.company);
    for (const externalUser of externalUsers) {
        if (normalizeCompany(externalUser.company) !== expectedCompany) {
            continue;
        }
        const zkId = zkIdFromRut(externalUser.rut);
        if (!zkId) {
            skipped += 1;
            continue;
        }

        const fullName = `${externalUser.firstName || ''} ${externalUser.lastName || ''}`.trim().toUpperCase();
        if (!fullName) {
            skipped += 1;
            continue;
        }

        let centroCostoId = null;
        const department = externalUser.department;
        if (department?.name) {
            const existingArea = await dbQuery(
                `SELECT id FROM centros_costo
                 WHERE ($1::text IS NOT NULL AND codigo = $1) OR nombre = $2
                 ORDER BY id LIMIT 1`,
                [department.code || null, department.name]
            );
            if (existingArea.length === 0) {
                const insertedArea = await dbQuery(
                    'INSERT INTO centros_costo (codigo, nombre) VALUES ($1, $2) RETURNING id',
                    [department.code || null, department.name]
                );
                existingArea.push(insertedArea[0]);
            }
            centroCostoId = existingArea[0]?.id || null;
        }

        let cargoId = null;
        const cargo = externalUser.position || externalUser.cargo;
        if (cargo) {
            const cargoRows = await dbQuery(
                `INSERT INTO cargos (nombre) VALUES ($1)
                 ON CONFLICT (nombre) DO UPDATE SET nombre = EXCLUDED.nombre RETURNING id`,
                [cargo]
            );
            cargoId = cargoRows[0]?.id || (await dbQuery('SELECT id FROM cargos WHERE nombre = $1', [cargo]))[0]?.id || null;
        }

        await pool.query(
            `INSERT INTO usuarios (zk_id, nombre_completo, rut, centro_costo_id, cargo_id, cargo, activo)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             ON CONFLICT (zk_id) DO UPDATE SET
               nombre_completo = EXCLUDED.nombre_completo,
               rut = EXCLUDED.rut,
               centro_costo_id = EXCLUDED.centro_costo_id,
               cargo_id = EXCLUDED.cargo_id,
               cargo = EXCLUDED.cargo,
               activo = EXCLUDED.activo`,
            [zkId, fullName, normalizeRut(externalUser.rut), centroCostoId, cargoId, cargo || null, externalUser.active === true ? 1 : 0]
        );
        imported += 1;
    }

    return { configured: true, imported, skipped };
};

// --- SERVER SENT EVENTS (SSE) PARA TIEMPO REAL ---
const sseClients = new Set();
const notifyClients = (data) => {
    for (const client of sseClients) {
        client.write(`data: ${JSON.stringify(data)}\n\n`);
    }
};

// --- CONFIGURACIÓN DE MULTER ---
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const dir = path.join(__dirname, 'public', 'audio');
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
    },
    filename: (req, file, cb) => {
        cb(null, 'campana' + path.extname(file.originalname));
    }
});
const upload = multer({ storage });

// --- MIDDLEWARES ---
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/public', express.static(path.join(__dirname, 'public')));

app.use(session({
    secret: process.env.SESSION_SECRET || 'karmac_secret_key_99',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1800000 }
}));

// Helper para extraer el mensaje real de un ZKError o Error estándar
const zkMsg = (e) => {
    if (!e) return 'unknown error';
    if (e.err && e.err.message) return e.err.message;
    if (e.err && e.err.code) return e.err.code;
    if (e.message) return e.message;
    if (e.code) return e.code;
    return String(e);
};

const ZK_IGNORABLE_MSGS = [
    'ETIMEDOUT', 'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND',
    "Socket isn't connected", 'TIMEOUT', 'ERR_OUT_OF_RANGE'
];
const isZkNoise = (e) => {
    const msg = zkMsg(e);
    return ZK_IGNORABLE_MSGS.some(k => msg.includes(k));
};

process.on('unhandledRejection', (r) => {
    if (isZkNoise(r)) return;
    const msg = (r && r.err && r.err.message) || (r && r.message) || String(r);
    console.log('Info System:', msg);
});
process.on('uncaughtException', (e) => {
    if (isZkNoise(e)) return;
    console.log('Error System:', e.message || String(e));
});


// ============================================================
// 1. ROBOT DE SINCRONIZACIÓN (TIEMPO REAL)
// ============================================================
let sincronizando = false;
let horaSincronizada = false;
let syncCycles = 0;
let realtimeZk = null;
let realtimeConnecting = false;
let realtimeReconnectTimer = null;
let realtimeProcessQueue = Promise.resolve();

const FALLBACK_SYNC_INTERVAL_MS = 10 * 60 * 1000;
const FAST_FALLBACK_SYNC_INTERVAL_MS = parseInt(process.env.FAST_FALLBACK_SYNC_INTERVAL_MS || '3000');
const RECENT_SYNC_LOOKBACK_HOURS = parseInt(process.env.RECENT_SYNC_LOOKBACK_HOURS || '12');
const REALTIME_STALE_MS = parseInt(process.env.REALTIME_STALE_MS || '5000');
const REALTIME_RECONNECT_MS = 5000;
let lastRealtimeConnectedAt = 0;
let lastRealtimeEventAt = 0;

const toFechaParts = (value) => {
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return null;

    const fmt = (n) => String(n).padStart(2, '0');
    const fechaStr = `${d.getFullYear()}-${fmt(d.getMonth() + 1)}-${fmt(d.getDate())}`;
    const horaStr = `${fmt(d.getHours())}:${fmt(d.getMinutes())}:${fmt(d.getSeconds())}`;
    return { d, fechaStr, horaStr, fechaSQL: `${fechaStr} ${horaStr}` };
};

async function processAttendanceLog(log, options = {}) {
    const recordTime = log.recordTime || log.attTime;
    const rawUserId = (log.deviceUserId !== undefined) ? log.deviceUserId : (log.userId !== undefined ? log.userId : log.uid);
    const userId = rawUserId !== undefined && rawUserId !== null ? String(rawUserId).trim() : '';
    if (!recordTime || !userId) return false;

    const parts = toFechaParts(recordTime);
    if (!parts) return false;
    const { d, fechaStr, horaStr, fechaSQL } = parts;

    if (options.minDate && d < options.minDate) return false;

    const action = (log.action !== undefined) ? log.action : 0;
    let permitir = true;

    const rows = await dbQuery(
        `SELECT perfil_id, nombre_completo, rut, activo FROM usuarios WHERE zk_id = $1`,
        [userId]
    );
    const perfilId = (rows.length > 0) ? rows[0].perfil_id : 1;
    const userData = rows.length > 0 ? rows[0] : { nombre_completo: `Empleado ${userId}`, rut: null, activo: 1 };

    if (userData.activo === 0) return false;

    const vales = await dbQuery(
        `SELECT * FROM vale_tipo WHERE $1::time BETWEEN hora_inicio AND hora_termino`,
        [horaStr]
    );
    const vale = vales.length > 0 ? vales[0] : null;

    if (vale) {
        const limites = await dbQuery(
            `SELECT cantidad FROM usuario_limites_diarios WHERE zk_usuario_id = $1 AND vale_tipo_id = $2`,
            [userId, vale.id]
        );

        let limitePermitido = 9999;
        if (limites.length > 0) {
            limitePermitido = limites[0].cantidad;
        } else {
            limitePermitido = (perfilId === 1) ? 1 : 9999;
        }

        if (limitePermitido < 9999) {
            const conteo = await dbQuery(
                `SELECT COUNT(*) as cnt FROM asistencias
                 WHERE zk_usuario_id = $1 AND DATE(fecha_hora) = $2::date
                 AND fecha_hora::time BETWEEN $3::time AND $4::time`,
                [userId, fechaStr, vale.hora_inicio, vale.hora_termino]
            );
            if (parseInt(conteo[0].cnt) >= limitePermitido) permitir = false;
        }
    }

    if (!permitir) return false;

    const res = await pool.query(
        `INSERT INTO asistencias (zk_usuario_id, fecha_hora, tipo_evento_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (zk_usuario_id, fecha_hora) DO NOTHING
         RETURNING id`,
        [userId, fechaSQL, action]
    );

    if (res.rowCount === 0) return false;

    if (options.notify !== false) {
        notifyClients({
            type: 'NUEVA_MARCACION',
            data: {
                id: res.rows[0].id,
                zk_id: userId,
                nombre_completo: userData.nombre_completo,
                rut: userData.rut,
                fecha_hora: fechaSQL,
                nombre_vale: vale ? vale.nombre : 'General'
            }
        });
    }

    return true;
}

async function syncUsersFromDevice(zk) {
    const users = await zk.getUsers();
    if (!users || !users.data) return;

    const dbUsers = await dbQuery('SELECT zk_id, nombre_completo FROM usuarios');
    const nameMap = new Map(dbUsers.map(u => [u.zk_id, u.nombre_completo]));

    for (const u of users.data) {
        const uid = u.uid;
        const userId = u.userId;
        const deviceName = (u.name && u.name.trim() !== '') ? u.name : `Empleado ${userId}`;

        let finalName = deviceName;
        const currentDbName = nameMap.get(Number(userId));
        if (currentDbName && !currentDbName.startsWith('Empleado ')) {
            finalName = currentDbName;
        }

        await pool.query(
            `INSERT INTO usuarios (zk_id, uid, nombre_completo, perfil_id)
             VALUES ($1, $2, $3, 1)
             ON CONFLICT (zk_id) DO UPDATE SET uid = EXCLUDED.uid, nombre_completo = $3`,
            [userId, uid, finalName]
        );
    }
}

async function autoSync(options = {}) {
    if (sincronizando) return;
    sincronizando = true;

    const {
        notifyNew = false,
        recentOnly = false,
        syncUsers = false,
        label = 'AUTO-RESPALDO'
    } = options;

    let zk = new ZKLib(zkConfig.ip, zkConfig.port, 10000, 4000);
    try {
        await new Promise((resolve, reject) => {
            let done = false;
            zk.createSocket((err) => { if (!done) { if (err) return reject(err); done = true; resolve(); } });
            setTimeout(() => { if (!done) { done = true; resolve(); } }, 3000);
        });

        if (!horaSincronizada) {
            try {
                await zk.setTime(new Date());
                console.log('🕒 [ZK] Hora sincronizada.');
                horaSincronizada = true;
            } catch (e) {}
        }

        if (syncUsers) {
            await syncUsersFromDevice(zk);
        }

        const logs = await zk.getAttendances();
        let nuevos = 0;
        const minDate = new Date();
        if (recentOnly) {
            minDate.setHours(minDate.getHours() - RECENT_SYNC_LOOKBACK_HOURS);
        } else {
            minDate.setDate(minDate.getDate() - 7);
        }

        if (logs && logs.data) {
            const orderedLogs = logs.data
                .slice()
                .sort((a, b) => new Date(a.recordTime || a.attTime) - new Date(b.recordTime || b.attTime));

            for (const log of orderedLogs) {
                if (await processAttendanceLog(log, { minDate, notify: notifyNew })) nuevos++;
            }
        }

        if (nuevos > 0) console.log(`✅ [${label}] Sync: ${nuevos} nuevas marcaciones ingresadas.`);
    } catch (e) {
        if (!isZkNoise(e)) {
            console.error('❌ Sync Error:', zkMsg(e));
        }
    } finally {
        try { await zk.disconnect(); } catch (e) {}
        sincronizando = false;
        syncCycles++;
    }
}

function isRealtimeHealthy() {
    if (!realtimeZk) return false;
    const lastActivity = Math.max(lastRealtimeConnectedAt, lastRealtimeEventAt);
    return Date.now() - lastActivity <= REALTIME_STALE_MS;
}

function scheduleRealtimeReconnect() {
    if (realtimeReconnectTimer) return;
    realtimeReconnectTimer = setTimeout(() => {
        realtimeReconnectTimer = null;
        startRealtimeListener();
    }, REALTIME_RECONNECT_MS);
}

async function startRealtimeListener() {
    if (realtimeConnecting || realtimeZk) return;
    realtimeConnecting = true;

    const zk = new ZKLib(zkConfig.ip, zkConfig.port, 10000, 4000);
    try {
        await new Promise((resolve, reject) => {
            let done = false;
            zk.createSocket((err) => { if (!done) { if (err) return reject(err); done = true; resolve(); } });
            setTimeout(() => { if (!done) { done = true; resolve(); } }, 3000);
        });

        realtimeZk = zk;
        lastRealtimeConnectedAt = Date.now();
        console.log('✅ [ZK-REALTIME] Escuchando marcaciones en vivo.');

        const socket = zk.zklibTcp && zk.zklibTcp.socket;
        if (socket) {
            socket.on('close', () => {
                realtimeZk = null;
                scheduleRealtimeReconnect();
            });
            socket.on('error', (e) => {
                if (!isZkNoise(e)) console.error('❌ [ZK-REALTIME] Socket:', zkMsg(e));
            });
        }

        await zk.getRealTimeLogs((data) => {
            lastRealtimeEventAt = Date.now();
            realtimeProcessQueue = realtimeProcessQueue
                .then(async () => {
                    const inserted = await processAttendanceLog(data);
                    if (inserted) console.log(`✅ [ZK-REALTIME] Marcación ingresada: ${data.userId || data.deviceUserId}`);
                })
                .catch((e) => {
                    if (!isZkNoise(e)) console.error('❌ [ZK-REALTIME] Error procesando marcación:', zkMsg(e));
                });
        });
    } catch (e) {
        try { await zk.disconnect(); } catch (err) {}
        if (!isZkNoise(e)) console.error('❌ [ZK-REALTIME] Error:', zkMsg(e));
        scheduleRealtimeReconnect();
    } finally {
        realtimeConnecting = false;
    }
}

setTimeout(startRealtimeListener, 2000);

// Respaldo rápido: si el canal en vivo no está sano, consulta el reloj con una ventana corta
// y notifica por SSE. Esto mantiene la pantalla bajo 10s aun cuando CMD_REG_EVENT falle.
setTimeout(() => {
    if (!isRealtimeHealthy()) {
        autoSync({ notifyNew: true, recentOnly: true, label: 'RESPALDO-RAPIDO' });
    }
}, FAST_FALLBACK_SYNC_INTERVAL_MS);

setInterval(() => {
    if (!isRealtimeHealthy()) {
        autoSync({ notifyNew: true, recentOnly: true, label: 'RESPALDO-RAPIDO' });
    }
}, FAST_FALLBACK_SYNC_INTERVAL_MS);

// Sincronización completa anti-pérdida. No notifica a la pantalla para no revivir marcas antiguas.
setInterval(() => {
    autoSync({ notifyNew: false, recentOnly: false, syncUsers: true, label: 'SYNC-COMPLETA' });
}, FALLBACK_SYNC_INTERVAL_MS);


// ============================================================
// 2. RUTAS API DE CONFIGURACIÓN Y AUDIO
// ============================================================

app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
});

// Keepalive para mantener vivas conexiones SSE en móviles y proxies
setInterval(() => {
    for (const client of sseClients) {
        try { client.write(': ping\n\n'); } catch(e) {}
    }
}, 25000);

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
            currentConfig = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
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

// Helper de resolución de correos según entrada de usuario
const resolveCandidateEmails = (input) => {
    const trimmed = String(input || '').trim();
    if (!trimmed) return [];
    if (trimmed.includes('@')) return [trimmed.toLowerCase()];
    if (trimmed.toLowerCase() === 'admin') return ['admin@empresa.cl', `${trimmed.toLowerCase()}@karmac.cl`];
    return [`${trimmed.toLowerCase()}@karmac.cl`, `${trimmed.toLowerCase()}@karmac.local`];
};

app.post('/api/login', async (req, res) => {
    const rawUser = String(req.body.usuario || req.body.email || '').trim();
    const password = String(req.body.password || '');

    if (!rawUser || !password) {
        return res.status(400).json({ success: false, message: 'Usuario y contraseña son requeridos' });
    }

    let centralAuthSuccess = false;
    let centralAuthData = null;
    let centralErrorMessage = null;

    // 1. Intento de autenticación contra la API Central de Usuarios
    if (usersApiConfig.url) {
        const candidates = resolveCandidateEmails(rawUser);
        for (const emailAttempt of candidates) {
            try {
                const controller = new AbortController();
                const timeout = setTimeout(() => controller.abort(), 6000);
                const authRes = await fetch(`${usersApiConfig.url}/api/auth/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                    body: JSON.stringify({ email: emailAttempt, password }),
                    signal: controller.signal
                }).finally(() => clearTimeout(timeout));

                const authJson = await authRes.json().catch(() => ({}));
                if (authRes.ok && authJson.success && authJson.data) {
                    centralAuthSuccess = true;
                    centralAuthData = authJson.data;
                    break;
                } else if (authRes.status === 401 || authRes.status === 403) {
                    centralErrorMessage = authJson.error?.message || 'Credenciales incorrectas';
                }
            } catch (fetchErr) {
                console.warn('API Central de usuarios no disponible para login:', fetchErr.message);
                break;
            }
        }
    }

    // Si la API Central autenticó con éxito
    if (centralAuthSuccess && centralAuthData) {
        const { user, applications, accessToken, refreshToken } = centralAuthData;
        const isSuperAdmin = Boolean(user.isSuperAdmin);
        const casinoApp = (applications || []).find(a => (a.code || '').toUpperCase() === 'CASINO');

        // Validar autorización para la app CASINO
        if (!isSuperAdmin && !casinoApp) {
            return res.status(403).json({
                success: false,
                message: 'Tu cuenta está activa, pero no tiene permisos asignados para acceder al sistema de Casino.'
            });
        }

        const roleCode = isSuperAdmin ? 'SUPER_ADMIN' : (casinoApp?.role?.code || 'VISOR');
        const roleName = isSuperAdmin ? 'Super Administrador' : (casinoApp?.role?.name || 'Visualizador');
        const permissions = isSuperAdmin ? ['*'] : (casinoApp?.permissions || []);
        const perfil_id = (isSuperAdmin || roleCode === 'ADMIN') ? 2 : 1;

        const sessionUser = {
            id: user.id,
            email: user.email,
            usuario: user.email.split('@')[0],
            nombre: `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email,
            rut: user.rut || null,
            cargo: user.cargo || user.position || null,
            department: user.department?.name || null,
            perfil_id,
            role: roleCode,
            roleName,
            permissions,
            isSuperAdmin,
            authSource: 'central',
            accessToken,
            refreshToken
        };

        req.session.user = sessionUser;

        let logId = null;
        try {
            const log = await pool.query(
                'INSERT INTO login_logs (usuario_id, usuario_nombre, ip_address) VALUES ($1, $2, $3) RETURNING id',
                [String(sessionUser.id), sessionUser.nombre, req.ip]
            );
            logId = log.rows[0]?.id;
        } catch (e) {}

        return res.json({ success: true, user: sessionUser, logId });
    }

    // 2. Modo Contingencia / Rescate Local (usuarios_sistema de PostgreSQL)
    try {
        const rows = await dbQuery(
            'SELECT * FROM usuarios_sistema WHERE usuario = $1 AND password = $2',
            [rawUser, password]
        );
        if (rows.length > 0) {
            const user = rows[0];
            const sessionUser = {
                id: String(user.id),
                email: `${user.usuario}@karmac.local`,
                usuario: user.usuario,
                nombre: user.nombre || user.usuario,
                perfil_id: user.perfil_id,
                role: user.perfil_id === 2 ? 'ADMIN' : 'VISOR',
                roleName: user.perfil_id === 2 ? 'Administrador (Contingencia)' : 'General (Contingencia)',
                permissions: user.perfil_id === 2 ? ['*'] : ['dashboard.view', 'monitor.view', 'reports.view'],
                isSuperAdmin: user.perfil_id === 2,
                authSource: 'local_fallback'
            };

            req.session.user = sessionUser;

            let logId = null;
            try {
                const log = await pool.query(
                    'INSERT INTO login_logs (usuario_id, usuario_nombre, ip_address) VALUES ($1, $2, $3) RETURNING id',
                    [String(user.id), user.nombre, req.ip]
                );
                logId = log.rows[0]?.id;
            } catch (e) {}

            return res.json({ success: true, user: sessionUser, logId });
        }
    } catch (e) {
        console.error('Error verificando usuario local:', e.message);
    }

    return res.status(401).json({
        success: false,
        message: centralErrorMessage || 'Credenciales incorrectas'
    });
});

app.post('/api/logout', async (req, res) => {
    const logId = req.body?.logId;
    if (logId) {
        try { await pool.query('UPDATE login_logs SET fecha_fin = NOW() WHERE id = $1', [logId]); } catch (e) {}
    }
    req.session.destroy();
    res.json({ success: true });
});

app.get('/api/auth/me', (req, res) => {
    if (req.session && req.session.user) {
        return res.json({ success: true, user: req.session.user });
    }
    res.status(401).json({ success: false, message: 'No autenticado' });
});

// Rutas de Usuarios Sistema (Cuentas Locales de Contingencia)
app.get('/api/usuarios_sistema', async (req, res) => {
    try {
        const rows = await dbQuery('SELECT id, usuario, nombre, perfil_id FROM usuarios_sistema ORDER BY id ASC');
        res.json(rows);
    } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/usuarios_sistema', async (req, res) => {
    const { usuario, password, nombre, perfil_id } = req.body;
    try {
        const result = await dbQuery(
            'INSERT INTO usuarios_sistema (usuario, password, nombre, perfil_id) VALUES ($1, $2, $3, $4) RETURNING id',
            [usuario, password, nombre, perfil_id]
        );
        res.json({ success: true, id: result[0]?.id });
    } catch(e) { res.status(500).json({ success: false, error: e.message }); }
});

app.put('/api/usuarios_sistema/:id', async (req, res) => {
    const { id } = req.params;
    const { usuario, password, nombre, perfil_id } = req.body;
    try {
        if (password) {
            await pool.query(
                'UPDATE usuarios_sistema SET usuario=$1, password=$2, nombre=$3, perfil_id=$4 WHERE id=$5',
                [usuario, password, nombre, perfil_id, id]
            );
        } else {
            await pool.query(
                'UPDATE usuarios_sistema SET usuario=$1, nombre=$2, perfil_id=$3 WHERE id=$4',
                [usuario, nombre, perfil_id, id]
            );
        }
        res.json({ success: true });
    } catch(e) { res.status(500).json({ success: false, error: e.message }); }
});

app.delete('/api/usuarios_sistema/:id', async (req, res) => {
    const { id } = req.params;
    try {
        await pool.query('DELETE FROM usuarios_sistema WHERE id = $1', [id]);
        res.json({ success: true });
    } catch(e) { res.status(500).json({ success: false, error: e.message }); }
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

        let where = `WHERE a.fecha_hora >= $1 AND a.fecha_hora <= $2`;
        const p = [inicio, finSQL];
        let pi = 3;

        if (usuario) {
            where += ` AND (u.nombre_completo ILIKE $${pi} OR u.zk_id::text ILIKE $${pi} OR u.rut ILIKE $${pi})`;
            p.push(`%${usuario}%`); pi++;
        }
        if (vale_id) { where += ` AND v.id = $${pi}`; p.push(vale_id); pi++; }

        const stats = await dbQuery(`
            SELECT COALESCE(v.nombre, 'Sin Clasificar') as title, COUNT(DISTINCT a.id)::int as value
            FROM asistencias a
            LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id
            LEFT JOIN vale_tipo v ON a.fecha_hora::time BETWEEN v.hora_inicio AND v.hora_termino
            ${where} GROUP BY v.nombre`, p);

        const logs = await dbQuery(`
            SELECT DISTINCT a.id, a.fecha_hora, u.zk_id, u.nombre_completo, u.rut,
                   c.nombre as area, c.codigo as area_codigo,
                   v.nombre as nombre_vale, t.nombre as horario, a.tipo_evento_id
            FROM asistencias a
            LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id
            LEFT JOIN centros_costo c ON u.centro_costo_id = c.id
            LEFT JOIN vale_tipo v ON a.fecha_hora::time BETWEEN v.hora_inicio AND v.hora_termino
            LEFT JOIN turnos t ON v.turno_id = t.id
            ${where} ORDER BY a.fecha_hora DESC`, p);

        const vales = await dbQuery('SELECT * FROM vale_tipo ORDER BY nombre ASC');
        res.json({ stats, logs, vales });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/usuarios', async (req, res) => {
    try {
        let sync = { configured: false, imported: 0, skipped: 0 };
        if (usersApiEnabled()) {
            sync = await syncCompanyUsers();
        }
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
        res.json({
            users,
            areas,
            perfiles,
            cargos,
            vales,
            source: sync.configured ? 'users-api' : 'local',
            sync
        });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/usuarios', async (req, res) => {
    let { zk_id, nombre_completo, rut, perfil_id, centro_costo_id, cargo_id, cargo, activo } = req.body;
    if (!centro_costo_id) centro_costo_id = null;
    if (!cargo_id) cargo_id = null;
    if (!perfil_id) perfil_id = 1;
    if (activo === undefined) activo = 1;
    try {
        await pool.query(
            `INSERT INTO usuarios (zk_id, nombre_completo, rut, perfil_id, centro_costo_id, cargo_id, cargo, activo)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
             ON CONFLICT (zk_id) DO UPDATE SET
               nombre_completo=$2, rut=$3, perfil_id=$4, centro_costo_id=$5, cargo_id=$6, cargo=$7, activo=$8`,
            [zk_id, nombre_completo, rut, perfil_id, centro_costo_id, cargo_id, cargo, activo]
        );
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/zk/editar', async (req, res) => {
    let { zk_id, nombre_completo, rut, perfil_id, centro_costo_id, cargo_id, cargo, activo } = req.body;
    if (!centro_costo_id) centro_costo_id = null;
    if (!cargo_id) cargo_id = null;
    if (!perfil_id) perfil_id = 1;
    if (activo === undefined) activo = 1;

    if (rut) {
        rut = rut.replace(/\./g, '').replace(/ /g, '').toLowerCase();
        if (!/^[0-9]+[-|‐]{1}[0-9kK]{1}$/.test(rut)) {
            return res.status(400).json({ error: "El RUT ingresado no es válido. Formato esperado: 12345678-9" });
        }
    }

    try {
        const userRows = await dbQuery('SELECT uid FROM usuarios WHERE zk_id = $1', [zk_id]);
        let internal_uid = (userRows.length > 0 && userRows[0].uid) ? userRows[0].uid : null;

        await pool.query(
            `INSERT INTO usuarios (zk_id, nombre_completo, rut, perfil_id, centro_costo_id, cargo_id, cargo, activo)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
             ON CONFLICT (zk_id) DO UPDATE SET
               nombre_completo=$2, rut=$3, perfil_id=$4, centro_costo_id=$5, cargo_id=$6, cargo=$7, activo=$8`,
            [zk_id, nombre_completo, rut, perfil_id, centro_costo_id, cargo_id, cargo, activo]
        );

        let zk = new ZKLib(zkConfig.ip, zkConfig.port, 5000, 4000);
        let zkSyncError = null;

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
                    await pool.query('UPDATE usuarios SET uid = $1 WHERE zk_id = $2', [internal_uid, zk_id]);
                }
            } catch (e) { console.warn("No se pudo obtener el UID del reloj:", zkMsg(e)); }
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
                userBuffer.writeUInt16LE(parseInt(internal_uid), 0);
                userBuffer.writeUInt8(parseInt(perfil_id) === 2 ? 14 : 0, 2);
                const nameBuf = Buffer.from(nombre_completo.substring(0, 24).padEnd(24, '\0'), 'utf8');
                nameBuf.copy(userBuffer, 11);
                userBuffer.writeUInt8(1, 39);
                const userIdStrBuf = Buffer.from(String(zk_id).padEnd(24, '\0'), 'ascii');
                userIdStrBuf.copy(userBuffer, 48);

                await zk.executeCmd(8, userBuffer);
                await zk.executeCmd(1013);
                console.log(`✅ [ZK] Usuario ${zk_id} (UID: ${internal_uid}) sincronizado.`);
            } catch (e) {
                zkSyncError = zkMsg(e);
                console.warn(`⚠️ [ZK] No se pudo sincronizar: ${zkSyncError}`);
            }
        } else {
            zkSyncError = "No se encontró el índice interno (UID) del usuario en el reloj.";
        }

        try { await zk.disconnect(); } catch (e) {}

        res.json({
            success: true,
            message: zkSyncError
                ? `Usuario guardado, pero no se sincronizó en el reloj: ${zkSyncError}`
                : 'Usuario actualizado y sincronizado en el reloj.'
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.delete('/api/zk/usuarios/:id', async (req, res) => {
    const { id } = req.params;
    const adminUser = req.headers['admin-user'];
    const adminPassword = req.headers['admin-password'];

    if (!adminUser || !adminPassword) {
        return res.status(401).json({ error: "Se requiere autenticación de administrador." });
    }

    try {
        const adminRows = await dbQuery(
            'SELECT * FROM usuarios_sistema WHERE usuario = $1 AND password = $2',
            [adminUser, adminPassword]
        );
        if (adminRows.length === 0) {
            return res.status(403).json({ error: "Contraseña de administrador incorrecta." });
        }

        const userRows = await dbQuery('SELECT uid, nombre_completo FROM usuarios WHERE zk_id = $1', [id]);
        if (userRows.length === 0) {
            return res.status(404).json({ error: "Usuario no encontrado." });
        }

        const internal_uid = userRows[0].uid;
        const nombre = userRows[0].nombre_completo;
        let zkSyncMessage = "";

        if (internal_uid) {
            let zk = new ZKLib(zkConfig.ip, zkConfig.port, 5000, 4000);
            try {
                await new Promise((resolve, reject) => {
                    let done = false;
                    zk.createSocket((err) => { if (!done) { if (err) return reject(err); done = true; resolve(); } });
                    setTimeout(() => { if (!done) { done = true; resolve(); } }, 2000);
                });
                await zk.executeCmd(18, Buffer.from(String(id).padEnd(24, '\0'), 'ascii'));
                await zk.executeCmd(1013);
                zkSyncMessage = "Sincronizado con el reloj.";
                console.log(`✅ [ZK] Usuario ${id} eliminado del reloj.`);
            } catch (e) {
                zkSyncMessage = `No se pudo borrar del reloj: ${zkMsg(e)}`;
            } finally {
                try { await zk.disconnect(); } catch (e) {}
            }
        }

        await pool.query('UPDATE usuarios SET activo = 0 WHERE zk_id = $1', [id]);

        res.json({ success: true, message: `Usuario ${nombre} DESACTIVADO. ${zkSyncMessage}` });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/zk/usuarios/:id/activar', async (req, res) => {
    const { id } = req.params;
    try {
        const result = await pool.query('UPDATE usuarios SET activo = 1 WHERE zk_id = $1', [id]);
        if (result.rowCount > 0) {
            res.json({ success: true, message: "Usuario reactivado correctamente." });
        } else {
            res.status(404).json({ error: "Usuario no encontrado." });
        }
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/usuarios/:id/limites', async (req, res) => {
    try {
        const rows = await dbQuery(
            'SELECT vale_tipo_id, cantidad FROM usuario_limites_diarios WHERE zk_usuario_id = $1',
            [req.params.id]
        );
        res.json(rows);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/usuarios/:id/limites', async (req, res) => {
    const { id } = req.params;
    const { limites } = req.body;
    try {
        await pool.query('DELETE FROM usuario_limites_diarios WHERE zk_usuario_id = $1', [id]);
        if (limites && Array.isArray(limites)) {
            for (let l of limites) {
                if (l.cantidad !== null && l.cantidad !== undefined) {
                    await pool.query(
                        'INSERT INTO usuario_limites_diarios (zk_usuario_id, vale_tipo_id, cantidad) VALUES ($1,$2,$3)',
                        [id, l.vale_tipo_id, l.cantidad]
                    );
                }
            }
        }
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/vales', async (req, res) => {
    try {
        const vales = await dbQuery(
            `SELECT v.*, t.nombre as turno_nombre FROM vale_tipo v LEFT JOIN turnos t ON v.turno_id = t.id ORDER BY v.hora_inicio`
        );
        const turnos = await dbQuery('SELECT * FROM turnos ORDER BY nombre');
        res.json({ vales, turnos });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/vales', async (req, res) => {
    const { id, nombre, hora_inicio, hora_termino, turno_id } = req.body;
    const tid = turno_id || null;
    try {
        if (id) {
            await pool.query(
                'UPDATE vale_tipo SET nombre=$1, hora_inicio=$2, hora_termino=$3, turno_id=$4 WHERE id=$5',
                [nombre, hora_inicio, hora_termino, tid, id]
            );
        } else {
            await pool.query(
                'INSERT INTO vale_tipo (nombre, hora_inicio, hora_termino, turno_id) VALUES ($1,$2,$3,$4)',
                [nombre, hora_inicio, hora_termino, tid]
            );
        }
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/vales/:id', async (req, res) => {
    try {
        await pool.query('DELETE FROM vale_tipo WHERE id=$1', [req.params.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// --- CONFIGURACIÓN DE CORREO ---
app.get('/api/config/correo', async (req, res) => {
    try {
        const rows = await dbQuery('SELECT host, port, "user", destinatarios, activo FROM config_correo LIMIT 1');
        res.json(rows[0] || { host: 'smtp.gmail.com', port: 465, user: '', destinatarios: '', activo: 1 });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/config/correo', async (req, res) => {
    const { host, port, user, pass, destinatarios, activo } = req.body;
    try {
        const rows = await dbQuery('SELECT id FROM config_correo LIMIT 1');
        if (rows.length > 0) {
            if (pass) {
                await pool.query(
                    'UPDATE config_correo SET host=$1, port=$2, "user"=$3, pass=$4, destinatarios=$5, activo=$6 WHERE id=$7',
                    [host, port, user, pass, destinatarios, activo, rows[0].id]
                );
            } else {
                await pool.query(
                    'UPDATE config_correo SET host=$1, port=$2, "user"=$3, destinatarios=$4, activo=$5 WHERE id=$6',
                    [host, port, user, destinatarios, activo, rows[0].id]
                );
            }
        } else {
            await pool.query(
                'INSERT INTO config_correo (host, port, "user", pass, destinatarios, activo) VALUES ($1,$2,$3,$4,$5,$6)',
                [host, port, user, pass || '', destinatarios, activo]
            );
        }
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// ============================================================
// 4. REPORTES EXCEL
// ============================================================

const generateVoucherExcel = async (inicio, fin, usuario, vale_id) => {
    let sql = `
        SELECT DISTINCT u.zk_id, u.nombre_completo, u.rut, c.nombre as area, c.codigo as area_codigo,
               cg.nombre as cargo, a.fecha_hora, COALESCE(v.nombre, 'Sin Vale') as vale,
               t.nombre as turno, CASE WHEN u.perfil_id=2 THEN 'Admin' ELSE 'General' END as perfil
        FROM asistencias a
        LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id
        LEFT JOIN centros_costo c ON u.centro_costo_id = c.id
        LEFT JOIN cargos cg ON u.cargo_id = cg.id
        LEFT JOIN vale_tipo v ON a.fecha_hora::time BETWEEN v.hora_inicio AND v.hora_termino
        LEFT JOIN turnos t ON v.turno_id = t.id
        WHERE a.fecha_hora >= $1 AND a.fecha_hora <= $2
    `;
    const params = [inicio, fin + ' 23:59:59'];
    let pi = 3;
    if (usuario) {
        sql += ` AND (u.nombre_completo ILIKE $${pi} OR u.zk_id::text ILIKE $${pi} OR u.rut ILIKE $${pi})`;
        params.push(`%${usuario}%`); pi++;
    }
    if (vale_id && vale_id !== 'null') {
        sql += ` AND v.id = $${pi}`;
        params.push(vale_id); pi++;
    }
    sql += ` ORDER BY a.fecha_hora ASC`;

    const rows = await dbQuery(sql, params);

    const workbook = new excel.Workbook();
    const sheet = workbook.addWorksheet('Reporte');

    try { if (fs.existsSync('logo.png')) { const id = workbook.addImage({ filename: 'logo.png', extension: 'png' }); sheet.addImage(id, { tl: { col: 0, row: 0 }, br: { col: 2, row: 4 } }); } } catch (e) {}

    sheet.mergeCells('C1:I2'); sheet.getCell('C1').value = 'REPORTE DE ASISTENCIA';
    sheet.getCell('C1').font = { size: 16, bold: true }; sheet.getCell('C1').alignment = { vertical: 'middle', horizontal: 'center' };

    sheet.mergeCells('C3:I4'); sheet.getCell('C3').value = `Periodo: ${inicio} al ${fin}`;
    sheet.getCell('C3').alignment = { vertical: 'middle', horizontal: 'center' };

    const resumen = {}; rows.forEach(r => { const k = r.vale || 'Sin Vale'; resumen[k] = (resumen[k] || 0) + 1; });
    let row = 6; sheet.getCell(`A${row}`).value = "RESUMEN:"; sheet.getCell(`A${row}`).font = { bold: true, underline: true }; row++;
    Object.keys(resumen).forEach(k => { sheet.getCell(`A${row}`).value = k; sheet.getCell(`B${row}`).value = resumen[k]; row++; });
    sheet.getCell(`A${row}`).value = "TOTAL"; sheet.getCell(`A${row}`).font = { bold: true };
    sheet.getCell(`B${row}`).value = rows.length; sheet.getCell(`B${row}`).font = { bold: true }; row += 2;

    sheet.getRow(row).values = ['ID', 'RUT', 'Nombre', 'Cargo', 'Fecha', 'Hora', 'Vale', 'Turno', 'Centro Costos', 'Código'];
    sheet.getRow(row).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(row).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF007BFF' } };
    sheet.columns = [
        { key: 'id', width: 12 }, { key: 'rut', width: 15 }, { key: 'n', width: 35 }, { key: 'c', width: 20 },
        { key: 'f', width: 15 }, { key: 'h', width: 12 }, { key: 'v', width: 15 },
        { key: 't', width: 15 }, { key: 'an', width: 30 }, { key: 'ac', width: 15 }
    ];

    rows.forEach(r => {
        // fecha_hora puede venir como Date o como string dependiendo del driver pg
        const fh = r.fecha_hora instanceof Date
            ? r.fecha_hora.toISOString().replace('T', ' ').substring(0, 19)
            : String(r.fecha_hora);
        const pt = fh.split(' ');
        sheet.addRow({
            id: r.zk_id, rut: r.rut || '-', n: r.nombre_completo, c: r.cargo || '-',
            f: pt[0], h: pt[1],
            v: r.vale, t: r.turno || '-',
            an: r.area || '-', ac: r.area_codigo || '-'
        });
    });
    return workbook;
};

app.get('/reporte/descargar', async (req, res) => {
    const { inicio, fin, usuario, vale_id } = req.query;
    if (!inicio) return res.send("Error: Fechas requeridas");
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
            auth: { user: c.user, pass: c.pass }
        });

        const valeRows = await dbQuery('SELECT nombre FROM vale_tipo WHERE id = $1', [vale_id]);
        const nombreVale = valeRows.length > 0 ? valeRows[0].nombre : 'General';

        const workbook = await generateVoucherExcel(fecha, fecha, null, vale_id);
        const buffer = await workbook.xlsx.writeBuffer();

        const mailOptions = {
            from: `"Casino ZK" <${c.user}>`,
            to: c.destinatarios,
            subject: `Reporte de Vales: ${nombreVale} - ${fecha}`,
            text: `Adjunto el reporte de vales emitidos para ${nombreVale} en la fecha ${fecha}.`,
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

    const dateStr = now.toISOString().split('T')[0];

    try {
        const vales = await dbQuery('SELECT id, nombre, hora_termino FROM vale_tipo');
        for (const v of vales) {
            const [h, m] = v.hora_termino.split(':');
            const endMins = parseInt(h) * 60 + parseInt(m);
            if (currentMinutes === endMins + 5) {
                console.log(`🕒 Automatización: Enviando reporte de ${v.nombre}...`);
                await sendReportByEmail(dateStr, v.id);
            }
        }
    } catch (e) { console.error("Error en scheduler:", e.message); }
}, 60000);

app.get('/api/reporte/data', async (req, res) => {
    try {
        let { inicio, fin, usuario, vale_id } = req.query;

        if (!inicio) {
            const now = new Date();
            const l = (d) => { const z = d.getTimezoneOffset() * 60000; return new Date(d.getTime() - z).toISOString().split('T')[0]; };
            inicio = l(now); fin = l(now);
        }
        const finSQL = fin + ' 23:59:59';

        let where = `WHERE a.fecha_hora >= $1 AND a.fecha_hora <= $2`;
        const p = [inicio, finSQL];
        let pi = 3;

        if (usuario) {
            where += ` AND (u.nombre_completo ILIKE $${pi} OR u.zk_id::text ILIKE $${pi} OR u.rut ILIKE $${pi})`;
            p.push(`%${usuario}%`); pi++;
        }
        if (vale_id && vale_id !== 'null') { where += ` AND v.id = $${pi}`; p.push(vale_id); pi++; }

        const logs = await dbQuery(`
            SELECT DISTINCT a.id, a.fecha_hora, u.zk_id, u.nombre_completo, u.rut,
                   c.nombre as area, c.codigo as area_codigo,
                   v.nombre as nombre_vale, t.nombre as horario, a.tipo_evento_id
            FROM asistencias a
            LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id
            LEFT JOIN centros_costo c ON u.centro_costo_id = c.id
            LEFT JOIN vale_tipo v ON a.fecha_hora::time BETWEEN v.hora_inicio AND v.hora_termino
            LEFT JOIN turnos t ON v.turno_id = t.id
            ${where} ORDER BY a.fecha_hora DESC`, p);

        const vales = await dbQuery('SELECT * FROM vale_tipo ORDER BY nombre ASC');
        res.json({ logs, vales });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/sync', (req, res) => { sincronizando = false; autoSync(); res.json({ success: true }); });

// Servir frontend React
app.use(express.static(path.join(__dirname, 'frontend-casino/dist')));
app.get('/{*path}', (req, res) => res.sendFile(path.join(__dirname, 'frontend-casino/dist/index.html')));

app.listen(port, () => console.log(`\n=== SERVER LISTO: http://localhost:${port} ===\n`));