const ZKLib = require('node-zklib');

async function dumpZkUsers() {
    const zk = new ZKLib('192.168.10.24', 4370, 10000, 4000);
    try {
        console.log('Conectando al reloj...');
        await zk.createSocket();
        console.log('Obteniendo usuarios...');
        const users = await zk.getUsers();
        
        console.log('--- Datos Raw del Reloj (Primeros 5) ---');
        console.log(JSON.stringify(users.data.slice(0, 5), null, 2));
        
        await zk.disconnect();
    } catch (error) {
        console.error('Error:', error);
    }
}

dumpZkUsers();
