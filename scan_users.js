const mysql = require('mysql2/promise');

async function checkUsers() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino'
    });
    try {
        const [rows] = await pool.execute('SELECT * FROM usuarios ORDER BY zk_id');
        console.log(`Total usuarios: ${rows.length}`);
        
        // Ver si hay usuarios con nombres "extraños" o incompletos
        const badUsers = rows.filter(u => !u.nombre_completo || u.nombre_completo.length < 3);
        console.log('Usuarios con problemas de nombre:');
        console.log(JSON.stringify(badUsers, null, 2));
        
        // Ver los últimos 5 usuarios
        console.log('Últimos 5 usuarios:');
        console.log(JSON.stringify(rows.slice(-5), null, 2));

    } catch (e) {
        console.error(e);
    } finally {
        await pool.end();
    }
}

checkUsers();
