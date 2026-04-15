// --- 1. REEMPLAZA LA RUTA /api/dashboard (Línea ~312) ---
app.get('/api/dashboard', async (req, res) => {
    try {
        const { inicio, fin, usuario, vale_id } = req.query;
        let where = "WHERE a.fecha_hora >= ? AND a.fecha_hora <= ?";
        let p = [inicio, fin];

        if (usuario) {
            where += ` AND (u.nombre_completo LIKE ? OR u.zk_id LIKE ? OR u.rut LIKE ?)`;
            p.push(`%${usuario}%`, `%${usuario}%`, `%${usuario}%`);
        }
        if (vale_id && vale_id !== 'null') {
            where += ` AND v.id = ?`;
            p.push(vale_id);
        }

        // CORRECCIÓN: Usamos DISTINCT ON (a.id) y el ORDER BY empieza por a.id
        const logs = await dbQuery(`
            SELECT DISTINCT ON (a.id) 
                   a.fecha_hora as fecha_hora_sort, 
                   a.id, 
                   TO_CHAR(a.fecha_hora, 'YYYY-MM-DD HH24:MI:SS') as fecha_hora, 
                   u.zk_id, u.nombre_completo, u.rut, c.nombre as area, c.codigo as area_codigo, 
                   v.nombre as nombre_vale, t.nombre as horario, a.tipo_evento_id 
            FROM asistencias a 
            LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id 
            LEFT JOIN centros_costo c ON u.centro_costo_id = c.id 
            LEFT JOIN vale_tipo v ON a.fecha_hora::time BETWEEN v.hora_inicio AND v.hora_termino 
            LEFT JOIN turnos t ON v.turno_id = t.id
            ${where} 
            ORDER BY a.id, a.fecha_hora DESC`, p);
        
        const vales = await dbQuery('SELECT * FROM vale_tipo ORDER BY nombre ASC');
        res.json({ logs, vales });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// --- 2. REEMPLAZA LA FUNCIÓN generateVoucherExcel (Línea ~456) ---
async function generateVoucherExcel(inicio, fin, res) {
    try {
        const workbook = new excel.Workbook();
        const sheet = workbook.addWorksheet('Reporte Casino');

        // CORRECCIÓN: Quitamos el DISTINCT simple que rompe el Excel
        const rows = await dbQuery(`
            SELECT a.id,
                   u.zk_id, u.nombre_completo, u.rut, c.nombre as area, c.codigo as area_codigo, 
                   cg.nombre as cargo, TO_CHAR(a.fecha_hora, 'YYYY-MM-DD HH24:MI:SS') as fecha_hora, 
                   COALESCE(v.nombre, 'Sin Vale') as vale, t.nombre as turno,
                   CASE WHEN u.perfil_id=2 THEN 'Admin' ELSE 'General' END as perfil
            FROM asistencias a
            LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id
            LEFT JOIN centros_costo c ON u.centro_costo_id = c.id
            LEFT JOIN cargos cg ON u.cargo_id = cg.id
            LEFT JOIN vale_tipo v ON a.fecha_hora::time BETWEEN v.hora_inicio AND v.hora_termino
            LEFT JOIN turnos t ON v.turno_id = t.id
            WHERE a.fecha_hora >= ? AND a.fecha_hora <= ?
            ORDER BY a.fecha_hora ASC`, [inicio, fin]);

        sheet.columns = [
            { header: 'ID ZK', key: 'zk_id' },
            { header: 'Nombre', key: 'nombre_completo' },
            { header: 'RUT', key: 'rut' },
            { header: 'Área', key: 'area' },
            { header: 'Cargo', key: 'cargo' },
            { header: 'Fecha/Hora', key: 'fecha_hora' },
            { header: 'Vale', key: 'vale' },
            { header: 'Turno', key: 'turno' }
        ];

        sheet.addRows(rows);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=reporte_casino.xlsx');
        await workbook.xlsx.write(res);
        res.end();
    } catch (e) { res.status(500).send(e.message); }
}

// --- 3. REEMPLAZA LA RUTA /api/reporte/data (Línea ~554) ---
app.get('/api/reporte/data', async (req, res) => {
    try {
        const { inicio, fin, usuario, vale_id } = req.query;
        let where = "WHERE a.fecha_hora >= ? AND a.fecha_hora <= ?";
        let p = [inicio, fin];

        if (usuario) {
            where += ` AND (u.nombre_completo LIKE ? OR u.zk_id LIKE ? OR u.rut LIKE ?)`;
            p.push(`%${usuario}%`, `%${usuario}%`, `%${usuario}%`);
        }
        if (vale_id && vale_id !== 'null') {
            where += ` AND v.id = ?`;
            p.push(vale_id);
        }

        // CORRECCIÓN: Misma lógica de DISTINCT ON para que el reporte de la tabla funcione
        const logs = await dbQuery(`
            SELECT DISTINCT ON (a.id) 
                   a.fecha_hora as fecha_hora_sort, 
                   a.id, 
                   TO_CHAR(a.fecha_hora, 'YYYY-MM-DD HH24:MI:SS') as fecha_hora, 
                   u.zk_id, u.nombre_completo, u.rut, c.nombre as area, c.codigo as area_codigo, 
                   v.nombre as nombre_vale, t.nombre as horario, a.tipo_evento_id 
            FROM asistencias a 
            LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id 
            LEFT JOIN centros_costo c ON u.centro_costo_id = c.id 
            LEFT JOIN vale_tipo v ON a.fecha_hora::time BETWEEN v.hora_inicio AND v.hora_termino 
            LEFT JOIN turnos t ON v.turno_id = t.id
            ${where} 
            ORDER BY a.id, a.fecha_hora DESC`, p);
        
        const vales = await dbQuery('SELECT * FROM vale_tipo ORDER BY nombre ASC');
        res.json({ logs, vales });
    } catch (e) { res.status(500).json({ error: e.message }); }
});