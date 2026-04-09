const mysql = require('mysql2/promise');

async function checkSchema() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino'
    });
    
    try {
        const [rows] = await pool.execute('DESCRIBE usuarios');
        console.log('--- Estructura de Tabla usuarios ---');
        console.table(rows);
        await pool.end();
    } catch (error) {
        console.error('Error:', error);
    }
}

checkSchema();
