const mysql = require('mysql2/promise');

async function checkAsistencias() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino'
    });
    
    try {
        const [rows] = await pool.execute('SELECT zk_usuario_id, fecha_hora FROM asistencias ORDER BY fecha_hora DESC LIMIT 10');
        console.log('--- Últimas Asistencias ---');
        console.table(rows);
        
        const [orphans] = await pool.execute(`
            SELECT a.zk_usuario_id, COUNT(*) as count 
            FROM asistencias a 
            LEFT JOIN usuarios u ON a.zk_usuario_id = u.zk_id 
            WHERE u.zk_id IS NULL 
            GROUP BY a.zk_usuario_id
        `);
        console.log('--- Asistencias sin Usuario en BD ---');
        console.table(orphans);
        
        await pool.end();
    } catch (error) {
        console.error('Error:', error);
    }
}

checkAsistencias();
