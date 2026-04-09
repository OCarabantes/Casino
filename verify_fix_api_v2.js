async function verifyAPI() {
    const API_URL = 'http://localhost:3000';
    try {
        const response = await fetch(`${API_URL}/api/usuarios`);
        const data = await response.json();
        const users = data.users || [];
        
        // Find a user who only has a varchar cargo (e.g., Jaime Ancalaf Silva, ZK ID 13112005)
        const jaime = users.find(u => u.zk_id == 13112005);
        if (jaime) {
            console.log('--- Verification for Jaime Ancalaf Silva ---');
            console.log('ZK ID:', jaime.zk_id);
            console.log('Cargo (varchar):', jaime.cargo);
            console.log('Cargo Nombre (result):', jaime.cargo_nombre);
            
            if (jaime.cargo_nombre === 'JEFE DE ÁREA') {
                console.log('✅ PASS: Cargo fallback working correctly.');
            } else {
                console.log('❌ FAIL: Cargo fallback not working.');
            }
        } else {
            console.log('⚠️ Jaime Ancalaf Silva not found in the list. Maybe I should use another target ID found in earlier check.');
            // Let's try ALVARO GUZMAN (TEST) - ZK ID 16529814
            const alvaro = users.find(u => u.zk_id == 16529814);
             if (alvaro) {
                 console.log('--- Verification for ALVARO GUZMAN (TEST) ---');
                 console.log('Cargo:', alvaro.cargo);
                 console.log('Cargo Nombre:', alvaro.cargo_nombre);
                 if (alvaro.cargo_nombre === 'OPERARIO') {
                     console.log('✅ PASS: Cargo fallback working correctly.');
                 } else {
                     console.log('❌ FAIL: Cargo fallback not working.');
                 }
             }
        }

        // Find a user who has a cargo_id (e.g., Victor Barros Carrasco - ZK ID 6739621)
        const victor = users.find(u => u.zk_id == 6739621);
        if (victor) {
             console.log('\n--- Verification for Victor Barros Carrasco ---');
             console.log('Cargo ID:', victor.cargo_id);
             console.log('Cargo Nombre:', victor.cargo_nombre);
             if (victor.cargo_nombre === 'OPERARIO') {
                 console.log('✅ PASS: Join working correctly.');
             } else {
                 console.log('❌ FAIL: Join failed.');
             }
        }

        // Verify Centro Costo
        const sebastian = users.find(u => u.zk_id == 57711);
        if (sebastian) {
            console.log('\n--- Verification for Sebastian (HERMAN) ---');
            console.log('Centro Costo ID (direct):', sebastian.centro_costo_id);
            console.log('Area ID (join):', sebastian.area_id);
            if (sebastian.centro_costo_id == 11 && sebastian.area_id == 11) {
                 console.log('✅ PASS: Area data correctly returned.');
            } else {
                 console.log('❌ FAIL: Area data mismatch.');
            }
        }

    } catch (error) {
        console.error('Error during verification:', error);
    }
}

verifyAPI();
