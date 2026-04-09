const fetch = require('node-fetch');

async function verifyAPI() {
    const API_URL = 'http://localhost:3000';
    try {
        const response = await fetch(`${API_URL}/api/usuarios`);
        const data = await response.json();
        const users = data.users || [];
        
        // Find a user who only has a varchar cargo (e.g., Jaime Ancalaf Silva)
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
            console.log('⚠️ Jaime Ancalaf Silva not found in the list.');
        }

        // Find a user who has a cargo_id (e.g., Victor Barros Carrasco)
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

    } catch (error) {
        console.error('Error during verification:', error);
    }
}

verifyAPI();
