const mysql = require('mysql2/promise');
async function checkData() {
    const pool = mysql.createPool({ host: 'localhost', user: 'root', password: 'admin', database: 'zk_casino' });
    try {
        const [users] = await pool.execute('SELECT zk_id, nombre_completo, cargo_id, centro_costo_id FROM usuarios LIMIT 10');
        console.log('--- usuarios sample ---');
        console.table(users);
        
        const [cargos] = await pool.execute('SELECT * FROM cargos LIMIT 10');
        console.log('--- cargos sample ---');
        console.table(cargos);

        const [areas] = await pool.execute('SELECT * FROM centros_costo LIMIT 10');
        console.log('--- centros_costo sample ---');
        console.table(areas);

        await pool.end();
    } catch (error) { console.error(error); }
}
checkData();
