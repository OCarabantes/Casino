const mysql = require('mysql2/promise');
async function checkSchema() {
    const pool = mysql.createPool({ host: 'localhost', user: 'root', password: 'admin', database: 'zk_casino' });
    try {
        let [rows] = await pool.execute('DESCRIBE usuario_limites_diarios');
        console.log('--- usuario_limites_diarios ---');
        console.table(rows);
        [rows] = await pool.execute('DESCRIBE perfil_reglas');
        console.log('--- perfil_reglas ---');
        console.table(rows);
        [rows] = await pool.execute('DESCRIBE vale_tipo');
        console.log('--- vale_tipo ---');
        console.table(rows);
        await pool.end();
    } catch (error) { console.error(error); }
}
checkSchema();
