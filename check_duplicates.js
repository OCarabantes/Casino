const mysql = require('mysql2/promise');

async function checkDuplicates() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino'
    });
    
    try {
        const [rows] = await pool.execute(`
            SELECT nombre_completo, COUNT(*) as count, GROUP_CONCAT(zk_id) as ids 
            FROM usuarios 
            GROUP BY nombre_completo 
            HAVING count > 1 
            LIMIT 20
        `);
        console.log('--- Usuarios Duplicados por Nombre ---');
        console.table(rows);
        await pool.end();
    } catch (error) {
        console.error('Error:', error);
    }
}

checkDuplicates();
