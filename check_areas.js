const mysql = require('mysql2/promise');

const pool = mysql.createPool({ 
    host: 'localhost', 
    user: 'root', 
    password: 'admin', 
    database: 'zk_casino'
});

async function test() {
    try {
        const [areas] = await pool.execute('SELECT * FROM centros_costo');
        console.log('Areas:', JSON.stringify(areas, null, 2));
        process.exit(0);
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
}

test();
