const mysql = require('mysql2/promise');
async function checkOrphans() {
    const pool = mysql.createPool({ host: 'localhost', user: 'root', password: 'admin', database: 'zk_casino' });
    try {
        const [orphansArea] = await pool.execute('SELECT u.zk_id, u.nombre_completo, u.centro_costo_id FROM usuarios u LEFT JOIN centros_costo c ON u.centro_costo_id = c.id WHERE u.centro_costo_id IS NOT NULL AND c.id IS NULL');
        console.log('--- orphaned area ids ---');
        console.table(orphansArea);

        const [orphansCargo] = await pool.execute('SELECT u.zk_id, u.nombre_completo, u.cargo_id FROM usuarios u LEFT JOIN cargos c ON u.cargo_id = c.id WHERE u.cargo_id IS NOT NULL AND c.id IS NULL');
        console.log('--- orphaned cargo ids ---');
        console.table(orphansCargo);

        await pool.end();
    } catch (error) { console.error(error); }
}
checkOrphans();
