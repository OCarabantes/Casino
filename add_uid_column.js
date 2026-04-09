const mysql = require('mysql2/promise');

async function addUidColumn() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino'
    });
    try {
        console.log('Agregando columna uid a la tabla usuarios...');
        await pool.execute('ALTER TABLE usuarios ADD COLUMN uid INT NULL AFTER zk_id');
        console.log('✅ Columna uid agregada correctamente.');
    } catch (e) {
        if (e.code === 'ER_DUP_COLUMN_NAME') {
            console.log('ℹ️ La columna uid ya existe.');
        } else {
            console.error('❌ Error al agregar columna:', e);
        }
    } finally {
        await pool.end();
    }
}

addUidColumn();
