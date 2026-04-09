const mysql = require('mysql2/promise');

async function searchFrancisco() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino'
    });
    
    try {
        const [rows] = await pool.execute("SELECT zk_id, rut, nombre_completo FROM usuarios WHERE nombre_completo LIKE '%Francisco%'");
        console.table(rows);
        await pool.end();
    } catch (error) {
        console.error('Error:', error);
    }
}

searchFrancisco();
