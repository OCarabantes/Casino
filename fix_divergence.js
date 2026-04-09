const mysql = require('mysql2/promise');

function normalize(str) {
    if (!str) return '';
    return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

async function fixDivergence() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino' 
    });

    try {
        console.log('--- Iniciando sincronización de Cargos ---');
        let [cargos] = await pool.execute('SELECT id, nombre FROM cargos');
        const [usersWithCargo] = await pool.execute('SELECT zk_id, nombre_completo, cargo FROM usuarios WHERE cargo_id IS NULL AND cargo IS NOT NULL');

        let cargoUpdates = 0;
        let cargosCreados = 0;

        for (const user of usersWithCargo) {
            const userCargoNorm = normalize(user.cargo);
            let match = cargos.find(c => normalize(c.nombre) === userCargoNorm);
            
            if (!match) {
                console.log(`🆕 Creando cargo: "${user.cargo}"`);
                const [ins] = await pool.execute('INSERT INTO cargos (nombre) VALUES (?)', [user.cargo.trim().toUpperCase()]);
                match = { id: ins.insertId, nombre: user.cargo };
                // Actualizar la lista local de cargos para evitar duplicados en el mismo loop
                cargos.push(match);
                cargosCreados++;
            }

            if (match) {
                await pool.execute('UPDATE usuarios SET cargo_id = ? WHERE zk_id = ?', [match.id, user.zk_id]);
                cargoUpdates++;
            }
        }
        
        console.log(`\n✅ Sincronización completa:`);
        console.log(`- ${cargosCreados} nuevos cargos creados.`);
        console.log(`- ${cargoUpdates} usuarios vinculados con cargo_id.`);

        await pool.end();
    } catch (error) {
        console.error('❌ Error:', error);
    }
}

fixDivergence();
