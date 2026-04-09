const http = require('http');

const data = JSON.stringify({
    zk_id: 16529814,
    nombre_completo: "ALVARO GUZMAN (TEST)",
    rut: "16529814-4",
    perfil_id: 1
});

const options = {
    hostname: 'localhost',
    port: 3000,
    path: '/api/zk/editar',
    method: 'POST',
    headers: {
        'Content-Type': 'application/json',
        'Content-Length': data.length
    }
};

const req = http.request(options, (res) => {
    let body = '';
    res.on('data', (chunk) => body += chunk);
    res.on('end', () => {
        console.log('Status:', res.statusCode);
        console.log('Response:', body);
    });
});

req.on('error', (e) => {
    console.error(`Problem with request: ${e.message}`);
});

req.write(data);
req.end();
