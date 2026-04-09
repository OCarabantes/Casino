const mysql = require('mysql2/promise');
async function check() {
    const pool = mysql.createPool({ host: 'localhost', user: 'root', password: 'admin', database: 'zk_casino' });
    try {
        let [rows] = await pool.execute('SELECT * FROM vale_tipo');
        console.table(rows);
        await pool.end();
    } catch (e) { console.error(e); }
}
check();
