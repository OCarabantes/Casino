const mysql = require('mysql2/promise');
async function checkSchema() {
    const pool = mysql.createPool({ host: 'localhost', user: 'root', password: 'admin', database: 'zk_casino' });
    try {
        let [rows] = await pool.execute('DESCRIBE usuarios');
        console.log('--- usuarios ---');
        console.table(rows);
        await pool.end();
    } catch (error) { console.error(error); }
}
checkSchema();
