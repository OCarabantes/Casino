const mysql = require('mysql2/promise');

async function findSimilar() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino' 
    });

    try {
        const keywords = ['JEFE', 'AREA', 'ENCARGADO', 'GESTION', 'PERSONAS', 'CONTABLE', 'ASISTENTE', 'SUPERVISOR', 'ASEO'];
        let query = 'SELECT id, nombre FROM cargos WHERE ';
        query += keywords.map(k => `nombre LIKE "%${k}%"`).join(' OR ');

        const [rows] = await pool.execute(query);
        console.table(rows);
        
        await pool.end();
    } catch (error) {
        console.error(error);
    }
}

findSimilar();
