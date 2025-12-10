const express = require('express');
const cors = require('cors');
const session = require('express-session');
const ZKLib = require('node-zklib');
const mysql = require('mysql2/promise');
const excel = require('exceljs');
const fs = require('fs');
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

// --- MIDDLEWARES ---
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
    secret: 'karmac_secret_key_99',
    resave: false, saveUninitialized: false,
    cookie: { maxAge: 1800000 }
}));

process.on('unhandledRejection', (r) => console.log('Info:', r.message || r));
process.on('uncaughtException', (e) => console.log('Error:', e.message));

// Variable de control para no chocar con el robot
let sincronizando = false;

// ============================================================
// 1. ROBOT DE SINCRONIZACIÓN AUTOMÁTICA
// ============================================================
async function sincronizarAutomaticamente() {
    if (sincronizando) return;
    sincronizando = true;
    
    let zk = new ZKLib(zkConfig.ip, zkConfig.port, 10000, 4000);
    try {
        await new Promise((resolve, reject) => {
            let done = false;
            zk.createSocket((err) => { if (!done) { if (err) return reject(err); done = true; resolve(); } });
            setTimeout(() => { if (!done) { done = true; resolve(); } }, 3000);
        });

        const conn = await mysql.createConnection(dbConfig);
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

        const logs = await zk.getAttendances();
        let nuevos = 0;
        if (logs && logs.data) {
            for (const log of logs.data) {
                if (!log.recordTime) continue;
                const d = new Date(log.recordTime);
                const fmt = (n) => String(n).padStart(2,'0');
                const fechaSQL = `${d.getFullYear()}-${fmt(d.getMonth()+1)}-${fmt(d.getDate())} ${fmt(d.getHours())}:${fmt(d.getMinutes())}:${fmt(d.getSeconds())}`;
                
                const userId = (log.deviceUserId !== undefined) ? log.deviceUserId : (log.uid || 0);
                const action = (log.action !== undefined) ? log.action : 0; 

                let permitir = true;
                const [rows] = await conn.execute(`SELECT perfil_id FROM usuarios WHERE zk_id = ?`, [userId]);
                const perfilId = (rows.length > 0) ? rows[0].perfil_id : 1;

                if (perfilId === 1) { 
                    const horaOnly = fechaSQL.split(' ')[1]; const fechaOnly = fechaSQL.split(' ')[0];
                    const [vales] = await conn.execute(`SELECT * FROM vale_tipo WHERE ? BETWEEN hora_inicio AND hora_termino`, [horaOnly]);
                    if (vales.length > 0) {
                        const vale = vales[0];
                        const [conteo] = await conn.execute(
                            `SELECT COUNT(*) as cnt FROM asistencias 
                             WHERE zk_usuario_id = ? AND DATE(fecha_hora) = ? 
                             AND TIME(fecha_hora) BETWEEN ? AND ?`,
                            [userId, fechaOnly, vale.hora_inicio, vale.hora_termino]
                        );
                        if (conteo[0].cnt > 0) permitir = false;
                    }
                }

                if (permitir) {
                    const [res] = await conn.execute(
                        `INSERT IGNORE INTO asistencias (zk_usuario_id, fecha_hora, tipo_evento_id) VALUES (?, ?, ?)`,
                        [userId, fechaSQL, action]
                    );
                    if (res.affectedRows > 0) nuevos++;
                }
            }
        }
        await conn.end();
        if (nuevos > 0) console.log(`✅ [AUTO] Sync: ${nuevos} nuevos.`);

    } catch (e) {
        if (e.code !== 'ETIMEDOUT') console.error("❌ Sync Error:", e.message);
    } finally {
        try { await zk.disconnect(); } catch(e) {}
        sincronizando = false;
    }
}

setInterval(sincronizarAutomaticamente, 60000);
setTimeout(sincronizarAutomaticamente, 3000);


// ============================================================
// 2. RUTAS API (MODIFICADAS PARA EDICIÓN EN RELOJ)
// ============================================================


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
        } else { await conn.end(); res.status(401).json({ success: false, message: "Credenciales incorrectas" }); }
    } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/logout', async (req, res) => {
    req.session.destroy();
    if (req.body.logId) {
        try { const c = await mysql.createConnection(dbConfig); await c.execute('UPDATE login_logs SET fecha_fin = NOW() WHERE id = ?', [req.body.logId]); await c.end(); } catch(e){}
    }
    res.json({ success: true });
});

// API DATOS
app.get('/api/dashboard', async (req, res) => {
    try {
        const conn = await mysql.createConnection(dbConfig);
        let { inicio, fin, usuario, vale_id } = req.query;
        if (!inicio) { const n=new Date(); const l=(d)=>{const z=d.getTimezoneOffset()*60000;return new Date(d.getTime()-z).toISOString().split('T')[0];}; inicio=l(n); fin=l(n); }
        const finSQL = fin + ' 23:59:59';
        
        let where = `WHERE a.fecha_hora >= ? AND a.fecha_hora <= ?`;
        const p = [inicio, finSQL];
        if (usuario) { where += ` AND (u.nombre_completo LIKE ? OR u.zk_id LIKE ?)`; p.push(`%${usuario}%`, `%${usuario}%`); }
        if (vale_id) { where += ` AND v.id = ?`; p.push(vale_id); }

        const [stats] = await conn.execute(`SELECT COALESCE(v.nombre, 'Sin Clasificar') as title, COUNT(DISTINCT a.id) as value FROM asistencias a LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id LEFT JOIN vale_tipo v ON TIME(a.fecha_hora) BETWEEN v.hora_inicio AND v.hora_termino ${where} GROUP BY v.nombre`, p);
        const [logs] = await conn.execute(`SELECT DISTINCT a.id, a.fecha_hora, u.zk_id, u.nombre_completo, c.nombre as area, c.codigo as area_codigo, v.nombre as nombre_vale, t.nombre as horario, a.tipo_evento_id FROM asistencias a LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id LEFT JOIN centros_costo c ON u.centro_costo_id = c.id LEFT JOIN vale_tipo v ON TIME(a.fecha_hora) BETWEEN v.hora_inicio AND v.hora_termino LEFT JOIN turnos t ON v.turno_id = t.id ${where} ORDER BY a.fecha_hora DESC`, p);
        const [vales] = await conn.execute('SELECT * FROM vale_tipo ORDER BY nombre ASC');
        await conn.end();
        res.json({ stats, logs, vales });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// USUARIOS (LECTURA)
app.get('/api/usuarios', async (req, res) => {
    try {
        const conn = await mysql.createConnection(dbConfig);
        const [users] = await conn.execute(`SELECT u.zk_id, u.nombre_completo, u.perfil_id, u.cargo_id, c.id as area_id, c.codigo as area_codigo, c.nombre as area_nombre, cg.nombre as cargo_nombre FROM usuarios u LEFT JOIN centros_costo c ON u.centro_costo_id = c.id LEFT JOIN cargos cg ON u.cargo_id = cg.id ORDER BY u.nombre_completo ASC`);
        const [areas] = await conn.execute('SELECT * FROM centros_costo ORDER BY codigo ASC');
        const [perfiles] = await conn.execute('SELECT * FROM perfiles ORDER BY id ASC');
        const [cargos] = await conn.execute('SELECT * FROM cargos ORDER BY nombre ASC');
        await conn.end();
        res.json({ users, areas, perfiles, cargos });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// USUARIOS (GUARDAR/ACTUALIZAR) - Sincroniza con Reloj y BD
app.post('/api/usuarios', async (req, res) => {
    if (sincronizando) {
        return res.status(503).json({ error: "El sistema está sincronizando. Intente en unos segundos." });
    }
    sincronizando = true;

    const { zk_id, nombre_completo, perfil_id, centro_costo_id, cargo_id } = req.body;
    
    if (!zk_id || !nombre_completo) {
        sincronizando = false;
        return res.status(400).json({ error: "Faltan datos obligatorios: zk_id y nombre_completo" });
    }

    const pid = perfil_id || 1;
    const cc_id = centro_costo_id || null;
    const cg_id = cargo_id || null;

    let zk = new ZKLib(zkConfig.ip, zkConfig.port, 10000, 4000);
    
    try {
        // 1. Conectar al Reloj
        await new Promise((resolve, reject) => {
            let done = false;
            zk.createSocket((err) => { 
                if (!done) { 
                    if (err) return reject(err); 
                    done = true; 
                    resolve(); 
                } 
            });
            setTimeout(() => { if (!done) { done = true; resolve(); } }, 5000);
        });

        // 2. Actualizar en el Reloj (Nombre y Permisos)
        // setUser(uid, userid, name, password, role, cardno)
        // Rol 14 = Admin, 0 = Usuario normal
        const role = (pid == 2) ? 14 : 0; 
        const nameClean = nombre_completo.substring(0, 24); // ZK tiene límite de caracteres

        await zk.setUser(zk_id, zk_id, nameClean, "", role, 0);
        console.log(`✅ Usuario ${zk_id} actualizado en Reloj: ${nameClean} (Rol: ${role})`);

        await zk.disconnect();

        // 3. Actualizar en Base de Datos Local
        const conn = await mysql.createConnection(dbConfig);
        const [result] = await conn.execute(
            `INSERT INTO usuarios (zk_id, nombre_completo, perfil_id, centro_costo_id, cargo_id) 
             VALUES (?, ?, ?, ?, ?) 
             ON DUPLICATE KEY UPDATE 
             nombre_completo = VALUES(nombre_completo), 
             perfil_id = VALUES(perfil_id), 
             centro_costo_id = VALUES(centro_costo_id), 
             cargo_id = VALUES(cargo_id)`, 
            [zk_id, nombre_completo, pid, cc_id, cg_id]
        );
        await conn.end();

        const accion = result.affectedRows === 1 ? 'creado' : 'actualizado';
        console.log(`✅ Usuario ${zk_id} ${accion} en Base de Datos`);

        res.json({ 
            success: true, 
            message: `Usuario ${accion} exitosamente en Reloj y Base de Datos`,
            data: { zk_id, nombre_completo, perfil_id: pid, centro_costo_id: cc_id, cargo_id: cg_id }
        });

    } catch (e) {
        console.error("❌ Error guardando usuario:", e.message);
        try { await zk.disconnect(); } catch(err) {}
        res.status(500).json({ 
            error: "Error al sincronizar con el reloj", 
            detalle: e.message 
        });
    } finally {
        sincronizando = false;
    }
});

// VALES
app.get('/api/vales', async (req, res) => {
    try { const conn = await mysql.createConnection(dbConfig); const [vales] = await conn.execute(`SELECT v.*, t.nombre as turno_nombre FROM vale_tipo v LEFT JOIN turnos t ON v.turno_id = t.id ORDER BY v.hora_inicio`); const [turnos] = await conn.execute('SELECT * FROM turnos ORDER BY nombre'); await conn.end(); res.json({ vales, turnos }); } catch(e) { res.status(500).json({error:e.message}); }
});
app.post('/api/vales', async (req, res) => {
    const { id, nombre, hora_inicio, hora_termino, turno_id } = req.body; const tid = turno_id || null;
    try { const conn = await mysql.createConnection(dbConfig); if(id) await conn.execute('UPDATE vale_tipo SET nombre=?, hora_inicio=?, hora_termino=?, turno_id=? WHERE id=?', [nombre, hora_inicio, hora_termino, tid, id]); else await conn.execute('INSERT INTO vale_tipo (nombre, hora_inicio, hora_termino, turno_id) VALUES (?,?,?,?)', [nombre, hora_inicio, hora_termino, tid]); await conn.end(); res.json({ success: true }); } catch(e) { res.status(500).json({error:e.message}); }
});
app.delete('/api/vales/:id', async (req, res) => { try { const conn = await mysql.createConnection(dbConfig); await conn.execute('DELETE FROM vale_tipo WHERE id=?', [req.params.id]); await conn.end(); res.json({ success: true }); } catch(e) { res.status(500).json({error:e.message}); } });

// EXCEL
app.get('/reporte/descargar', async (req, res) => {
    const { inicio, fin, usuario, vale_id } = req.query; if(!inicio) return res.send("Error: Fechas");
    try {
        const conn = await mysql.createConnection(dbConfig);
        let sql = `SELECT DISTINCT u.zk_id, u.nombre_completo, c.nombre as area, c.codigo as area_codigo, cg.nombre as cargo, a.fecha_hora, COALESCE(v.nombre, 'Sin Vale') as vale, t.nombre as turno, CASE WHEN u.perfil_id=2 THEN 'Admin' ELSE 'General' END as perfil FROM asistencias a LEFT JOIN usuarios u ON a.zk_usuario_id=u.zk_id LEFT JOIN centros_costo c ON u.centro_costo_id=c.id LEFT JOIN cargos cg ON u.cargo_id=cg.id LEFT JOIN vale_tipo v ON TIME(a.fecha_hora) BETWEEN v.hora_inicio AND v.hora_termino LEFT JOIN turnos t ON v.turno_id = t.id WHERE a.fecha_hora >= ? AND a.fecha_hora <= ?`;
        const p = [inicio, fin+' 23:59:59']; if(usuario) { sql += " AND (u.nombre_completo LIKE ? OR u.zk_id LIKE ?)"; p.push(`%${usuario}%`, `%${usuario}%`); } if(vale_id) { sql += " AND v.id = ?"; p.push(vale_id); } sql += " ORDER BY a.fecha_hora ASC";
        const [rows] = await conn.execute(sql, p); await conn.end();
        const wb = new excel.Workbook(); const sh = wb.addWorksheet('Reporte');
        try { if (fs.existsSync('logo.png')) { const id = wb.addImage({ filename: 'logo.png', extension: 'png' }); sh.addImage(id, { tl: { col: 0, row: 0 }, br: { col: 2, row: 4 } }); } } catch(e){}
        sh.mergeCells('C1:H2'); sh.getCell('C1').value='REPORTE DE ASISTENCIA'; sh.getCell('C1').font={size:16,bold:true}; sh.getCell('C1').alignment={vertical:'middle',horizontal:'center'};
        sh.mergeCells('C3:H4'); sh.getCell('C3').value=`${inicio} al ${fin}`; sh.getCell('C3').alignment={vertical:'middle',horizontal:'center'};
        const resumen = {}; rows.forEach(r => { const k=r.vale||'Sin Vale'; resumen[k]=(resumen[k]||0)+1; }); let row=6; sh.getCell(`A${row}`).value="RESUMEN:"; sh.getCell(`A${row}`).font={bold:true,underline:true}; row++; Object.keys(resumen).forEach(k => { sh.getCell(`A${row}`).value=k; sh.getCell(`B${row}`).value=resumen[k]; row++; }); row++;
        sh.getRow(row).values = ['ID','Nombre','Cargo','Fecha','Hora','Vale','Turno','C. Costo','Perfil']; sh.getRow(row).font={bold:true,color:{argb:'FFFFFFFF'}}; sh.getRow(row).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF007BFF'}};
        sh.columns=[{key:'id',width:12},{key:'n',width:35},{key:'c',width:20},{key:'f',width:15},{key:'h',width:12},{key:'v',width:15},{key:'t',width:15},{key:'a',width:30},{key:'p',width:15}];
        rows.forEach(r => { const pt = r.fecha_hora.split(' '); const ar = r.area ? `[${r.area_codigo}] ${r.area}` : '-'; sh.addRow({ id: r.zk_id, n: r.nombre_completo, c: r.cargo||'-', f: pt[0], h: pt[1], v: r.vale, t: r.turno||'-', a: ar, p: r.perfil }); });
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); res.setHeader('Content-Disposition', `attachment; filename=Reporte_${inicio}.xlsx`); await wb.xlsx.write(res); res.end();
    } catch(e) { res.send(e.message); }
});

app.get('/api/reporte/data', async (req, res) => { res.redirect(`/api/dashboard?${new URLSearchParams(req.query).toString()}`); });
app.get('/sync', (req, res) => { sincronizando=false; sincronizarAutomaticamente(); res.json({ success: true }); });

app.listen(port, () => console.log(`\n=== SERVER LISTO: http://localhost:${port} ===\n`));