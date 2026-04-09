const mysql = require('mysql2/promise');
async function checkTables() {
    const pool = mysql.createPool({ host: 'localhost', user: 'root', password: 'admin', database: 'zk_casino' });
    try {
        let [rows] = await pool.execute('SHOW TABLES');
        console.log('--- TABLES ---');
        console.table(rows);
        
        [rows] = await pool.execute('DESCRIBE cargos');
        console.log('--- cargos ---');
        console.table(rows);

        [rows] = await pool.execute('DESCRIBE centros_costo');
        console.log('--- centros_costo ---');
        console.table(rows);

        await pool.end();
    } catch (error) { console.error(error); }
}
checkTables();
