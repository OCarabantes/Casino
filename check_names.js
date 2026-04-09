const mysql = require('mysql2/promise');

async function checkNames() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino'
    });
    
    try {
        const [rows] = await pool.execute("SELECT nombre_completo FROM usuarios WHERE nombre_completo REGEXP '[0-9]' LIMIT 20");
        console.log('--- Nombres que contienen números ---');
        console.table(rows);
        await pool.end();
    } catch (error) {
        console.error('Error:', error);
    }
}

checkNames();
