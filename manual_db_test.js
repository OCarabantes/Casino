const mysql = require('mysql2/promise');

(async () => {
    try {
        const zk_id = 9999;
        const testCargo = "MANUAL CARGO TEST";
        const testNombre = "TEST USER";
        
        const db = await mysql.createConnection({host:'localhost',user:'root',password:'admin',database:'zk_casino'});
        
        console.log("1. Running SQL manually...");
        const [res] = await db.execute(
            `INSERT INTO usuarios (zk_id, nombre_completo, rut, perfil_id, centro_costo_id, cargo_id, cargo) VALUES (?,?,?,?,?,?,?)
             ON DUPLICATE KEY UPDATE nombre_completo=?, rut=?, perfil_id=?, centro_costo_id=?, cargo_id=?, cargo=?`,
            [zk_id, testNombre, '9999-9', 1, 4, null, testCargo, testNombre, '9999-9', 1, 4, null, testCargo]
        );
        console.log("MySQL Response:", res);
        
        console.log("2. Verifying...");
        const [rows] = await db.query('SELECT * FROM usuarios WHERE zk_id = ?', [zk_id]);
        console.log("DB Result:", rows[0]);
        
        await db.end();
        process.exit(0);
    } catch (e) {
        console.error("Manual test failed:", e.message);
        process.exit(1);
    }
})();
