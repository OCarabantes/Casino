const mysql = require('mysql2/promise');
async function checkCount() {
    const pool = mysql.createPool({ host: 'localhost', user: 'root', password: 'admin', database: 'zk_casino' });
    try {
        const [cargoCount] = await pool.execute('SELECT COUNT(*) as count FROM cargos');
        console.log('--- cargos count ---');
        console.log(cargoCount[0].count);
        
        const [areaCount] = await pool.execute('SELECT COUNT(*) as count FROM centros_costo');
        console.log('--- centros_costo count ---');
        console.log(areaCount[0].count);

        await pool.end();
    } catch (error) { console.error(error); }
}
checkCount();
