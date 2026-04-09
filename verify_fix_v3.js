const mysql = require('mysql2/promise');

(async () => {
    try {
        const zk_id = 1219;
        const testCargo = "CARGO TEST " + Date.now();
        const testNombre = "ALVARADO MONICA TEST";
        
        console.log("1. Sending POST request to /api/zk/editar...");
        const res = await fetch('http://localhost:3000/api/zk/editar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                zk_id: zk_id,
                nombre_completo: testNombre,
                rut: '1219-0',
                perfil_id: 1,
                centro_costo_id: 4, // "ADM CONTABILIDAD"
                cargo_id: null,
                cargo: testCargo
            })
        });
        
        const data = await res.json();
        console.log("2. Result:", data);
        
        console.log("3. Verifying in DB...");
        const db = await mysql.createConnection({host:'localhost',user:'root',password:'admin',database:'zk_casino'});
        const [rows] = await db.query('SELECT * FROM usuarios WHERE zk_id = ?', [zk_id]);
        
        if (rows.length > 0) {
            const user = rows[0];
            console.log("DB Content:", user);
            if (user.cargo === testCargo) {
                console.log("✅ SUCCESS: Cargo string saved correctly.");
            } else {
                console.log("❌ ERROR: Cargo string NOT saved correctly.");
            }
            if (user.centro_costo_id === 4) {
                console.log("✅ SUCCESS: Area ID saved correctly.");
            } else {
                console.log("❌ ERROR: Area ID NOT saved correctly.");
            }
        } else {
            console.log("❌ ERROR: User not found in DB.");
        }
        
        await db.end();
        process.exit(0);
    } catch (e) {
        console.error("Verification failed:", e.message);
        process.exit(1);
    }
})();
