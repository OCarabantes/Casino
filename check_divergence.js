const mysql = require('mysql2/promise');
async function checkDivergence() {
    const pool = mysql.createPool({ host: 'localhost', user: 'root', password: 'admin', database: 'zk_casino' });
    try {
        const [rows] = await pool.execute('SELECT zk_id, nombre_completo, cargo, cargo_id FROM usuarios WHERE cargo IS NOT NULL AND cargo_id IS NULL LIMIT 10');
        console.log('--- users with cargo varchar but no cargo_id ---');
        console.table(rows);
        
        const [rows2] = await pool.execute('SELECT zk_id, nombre_completo, centro_costo_id FROM usuarios WHERE centro_costo_id IS NOT NULL LIMIT 10');
        console.log('--- users with centro_costo_id ---');
        console.table(rows2);

        await pool.end();
    } catch (error) { console.error(error); }
}
checkDivergence();
