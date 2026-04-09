const mysql = require('mysql2/promise');

async function verify() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino'
    });
    
    try {
        console.log('--- Muestra de usuarios (RUTs generados) ---');
        const [usuarios] = await pool.execute('SELECT zk_id, rut, nombre_completo FROM usuarios LIMIT 5');
        console.table(usuarios);

        console.log('--- Muestra de limites diarios ---');
        const [limites] = await pool.execute('SELECT u.zk_usuario_id, v.nombre as vale_tipo, u.cantidad FROM usuario_limites_diarios u JOIN vale_tipo v ON u.vale_tipo_id = v.id LIMIT 8');
        console.table(limites);

        const [totales] = await pool.execute('SELECT count(*) as total_limites_insertados FROM usuario_limites_diarios');
        console.log(`Total registros en limites_diarios: ${totales[0].total_limites_insertados}`);

    } catch (e) {
        console.error(e);
    } finally {
        await pool.end();
    }
}
verify();
