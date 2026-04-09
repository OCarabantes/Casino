const mysql = require('mysql2/promise');

async function checkTriggers() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino'
    });
    try {
        const [rows] = await pool.execute('SHOW TRIGGERS');
        console.log(JSON.stringify(rows, null, 2));
        
        const [foreignKeys] = await pool.execute(`
            SELECT 
                TABLE_NAME, 
                COLUMN_NAME, 
                CONSTRAINT_NAME, 
                REFERENCED_TABLE_NAME, 
                REFERENCED_COLUMN_NAME
            FROM
                INFORMATION_SCHEMA.KEY_COLUMN_USAGE
            WHERE
                REFERENCED_TABLE_SCHEMA = 'zk_casino' 
                AND REFERENCED_TABLE_NAME = 'usuarios';
        `);
        console.log('Foreign Keys referencing usuarios:');
        console.log(JSON.stringify(foreignKeys, null, 2));

    } catch (e) {
        console.error(e);
    } finally {
        await pool.end();
    }
}

checkTriggers();
