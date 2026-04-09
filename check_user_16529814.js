const mysql = require('mysql2/promise');

async function checkSpecificUser() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino'
    });
    try {
        const [rows] = await pool.execute('SELECT zk_id, uid, nombre_completo FROM usuarios WHERE zk_id = 16529814');
        console.log(JSON.stringify(rows[0], null, 2));
    } catch (e) {
        console.error(e);
    } finally {
        await pool.end();
    }
}

checkSpecificUser();
