const mysql = require('mysql2/promise');

function calcularDV(rut) {
    let suma = 0;
    let multiplicador = 2;
    let rutReverso = rut.toString().split('').reverse().join('');
    
    for (let i = 0; i < rutReverso.length; i++) {
        suma += parseInt(rutReverso[i]) * multiplicador;
        multiplicador++;
        if (multiplicador > 7) multiplicador = 2;
    }
    
    let resto = suma % 11;
    let dvr = 11 - resto;
    
    if (dvr === 11) return '0';
    if (dvr === 10) return 'K';
    return dvr.toString();
}

async function main() {
    const pool = mysql.createPool({ 
        host: 'localhost', 
        user: 'root', 
        password: 'admin', 
        database: 'zk_casino'
    });
    
    try {
        const [usuarios] = await pool.execute('SELECT zk_id, rut FROM usuarios');
        const [valeTipos] = await pool.execute('SELECT id FROM vale_tipo');
        
        console.log(`Encontrados ${usuarios.length} usuarios y ${valeTipos.length} tipos de vales.`);
        
        for (const user of usuarios) {
            // 1. Update RUT ONLY IF EMPTY
            if (!user.rut) {
                const dv = calcularDV(user.zk_id);
                const newRut = `${user.zk_id}-${dv}`;
                console.log(`Asignando nuevo RUT a ${user.zk_id}: ${newRut}`);
                await pool.execute('UPDATE usuarios SET rut = ? WHERE zk_id = ?', [newRut, user.zk_id]);
            }
            
            // 2. Assign daily vouchers (only if no limits exist)
            for (const vt of valeTipos) {
                const [existing] = await pool.execute(
                    'SELECT id FROM usuario_limites_diarios WHERE zk_usuario_id=? AND vale_tipo_id=?', 
                    [user.zk_id, vt.id]
                );
                
                if (existing.length === 0) {
                    await pool.execute(
                        'INSERT INTO usuario_limites_diarios (zk_usuario_id, vale_tipo_id, cantidad) VALUES (?, ?, ?)', 
                        [user.zk_id, vt.id, 1]
                    );
                }
            }
        }
        
        console.log('Proceso completado exitosamente.');
    } catch (e) {
        console.error('Error durante la ejecucion:', e);
    } finally {
        await pool.end();
    }
}

main();
