const mysql = require('mysql2/promise');
async function checkIds() {
    const pool = mysql.createPool({ host: 'localhost', user: 'root', password: 'admin', database: 'zk_casino' });
    try {
        const [cargo] = await pool.execute('SELECT * FROM cargos WHERE id = 1');
        console.log('--- cargo id 1 ---');
        console.log(cargo);
        
        const [area] = await pool.execute('SELECT * FROM centros_costo WHERE id = 5');
        console.log('--- area id 5 ---');
        console.log(area);

        await pool.end();
    } catch (error) { console.error(error); }
}
checkIds();
