const mysql = require('mysql2/promise');

async function checkRuts() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino'
    });
    
    try {
        const [rows] = await pool.execute('SELECT zk_id, rut, nombre_completo FROM usuarios LIMIT 10');
        console.log('--- Datos de Usuarios (Primeros 10) ---');
        console.table(rows);
        
        const [nullRuts] = await pool.execute('SELECT COUNT(*) as count FROM usuarios WHERE rut IS NULL OR rut = ""');
        console.log(`Usuarios sin RUT: ${nullRuts[0].count}`);
        
        await pool.end();
    } catch (error) {
        console.error('Error:', error);
    }
}

checkRuts();
