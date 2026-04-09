const mysql = require('mysql2/promise');

async function checkTables() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino'
    });
    
    try {
        const [rows] = await pool.execute('SHOW TABLES');
        console.table(rows);
        await pool.end();
    } catch (error) {
        console.error('Error:', error);
    }
}

checkTables();
