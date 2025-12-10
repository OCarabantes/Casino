const ZKLib = require('node-zklib');

// Configuración
const ip = '192.168.10.24';
const port = 4370;

console.log("--- INICIANDO DIAGNÓSTICO UDP ---");
console.log(`Objetivo: ${ip}:${port}`);

const run = async () => {
    // Instancia básica
    const zk = new ZKLib(ip, port, 5000, 4000);

    try {
        console.log("1. Intentando abrir socket UDP...");
        
        // FORZADO DE UDP:
        // La librería node-zklib usa (callback, isUdp)
        // Pasamos null como callback para usar promesas, y true para UDP.
        await new Promise((resolve, reject) => {
            zk.createSocket((err) => {
                if (err) return reject(err);
                resolve();
            }, true); // <--- ESTE 'true' ES VITAL
        });

        console.log("   [OK] Socket UDP abierto.");

        console.log("2. Solicitando Info del Dispositivo...");
        const info = await zk.getInfo();
        console.log("   [OK] Respuesta recibida:", info);

        console.log("3. Intentando desconectar...");
        await zk.disconnect();
        console.log("--- PRUEBA EXITOSA ---");
        console.log("El dispositivo funciona en UDP. Ahora podemos arreglar el server.js.");

    } catch (e) {
        console.error("\n[FALLO] El diagnóstico falló.");
        console.error("Error:", e);
        
        if (e.code === 'EHOSTUNREACH') {
            console.log("\n--> CAUSA: El cable está desconectado o la IP no existe en esta red.");
        }
    }
};

run();