const mysql = require('mysql2/promise');
async function searchColumns() {
    const pool = mysql.createPool({ host: 'localhost', user: 'root', password: 'admin', database: 'zk_casino' });
    try {
        const [rows] = await pool.execute("SELECT TABLE_NAME, COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE COLUMN_NAME LIKE '%area%' OR COLUMN_NAME LIKE '%cargo%' OR COLUMN_NAME LIKE '%centro_costo%'");
        console.table(rows);
        await pool.end();
    } catch (error) { console.error(error); }
}
searchColumns();
