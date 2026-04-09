const ZKLib = require('node-zklib');

async function findUser() {
    const zk = new ZKLib('192.168.10.24', 4370, 10000, 4000);
    try {
        await zk.createSocket();
        const users = await zk.getUsers();
        
        const targetId = "57711";
        const found = users.data.find(u => String(u.userId) === targetId || String(u.uid) === targetId);
        
        console.log(`Buscando ID ${targetId} en el reloj:`);
        console.log(found ? found : 'No encontrado');
        
        await zk.disconnect();
    } catch (error) {
        console.error('Error:', error);
    }
}

findUser();
