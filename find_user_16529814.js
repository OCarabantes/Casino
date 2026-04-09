const mysql = require('mysql2/promise');

async function findUser() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino'
    });
    try {
        const [rows] = await pool.execute('SELECT * FROM usuarios WHERE zk_id = 16529814');
        console.log('Resultado de búsqueda para 16529814:');
        console.log(JSON.stringify(rows, null, 2));
    } catch (e) {
        console.error(e);
    } finally {
        await pool.end();
    }
}

findUser();
