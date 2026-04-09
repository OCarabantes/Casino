const mysql = require('mysql2/promise');

async function checkSpecificUser() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino'
    });
    
    try {
        const [rows] = await pool.execute('SELECT zk_id, rut, nombre_completo FROM usuarios WHERE zk_id = 12191324');
        console.table(rows);
        await pool.end();
    } catch (error) {
        console.error('Error:', error);
    }
}

checkSpecificUser();
