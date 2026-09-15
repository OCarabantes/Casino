// test-auth-integration.mjs
const AUTH_API_URL = process.env.USERS_API_URL || 'http://localhost:3010';

async function testAuthIntegration() {
  console.log('🧪 Iniciando pruebas de integración Auth API <-> Casino...\n');

  // Test 1: Autenticación Super Administrador
  console.log('--- Test 1: Login de Super Administrador (admin@empresa.cl) ---');
  const adminRes = await fetch(`${AUTH_API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@empresa.cl', password: 'AdminPassword123!' }),
  });
  const adminData = await adminRes.json();
  if (!adminRes.ok || !adminData.success) {
    throw new Error(`Test 1 falló: ${JSON.stringify(adminData)}`);
  }
  const adminToken = adminData.data.accessToken;
  const casinoApp = adminData.data.applications.find((a) => a.code === 'CASINO');
  if (!casinoApp) {
    throw new Error('Test 1 falló: La aplicación CASINO no aparece en applications del admin');
  }
  console.log(`✅ Login exitoso. CASINO app detectada con rol: ${casinoApp.role.code} (${casinoApp.role.name})`);
  console.log(`   Permisos otorgados: ${JSON.stringify(casinoApp.permissions)}`);

  // Test 2: Comprobación de acceso vía endpoint /api/auth/access/CASINO
  console.log('\n--- Test 2: Verificación de acceso /api/auth/access/CASINO ---');
  const accessRes = await fetch(`${AUTH_API_URL}/api/auth/access/CASINO`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const accessData = await accessRes.json();
  if (!accessRes.ok || !accessData.success || !accessData.data.allowed) {
    throw new Error(`Test 2 falló: ${JSON.stringify(accessData)}`);
  }
  console.log(`✅ Acceso verificado a CASINO: allowed = ${accessData.data.allowed}`);

  // Test 3: Credenciales erróneas
  console.log('\n--- Test 3: Verificación de contraseña incorrecta ---');
  const badRes = await fetch(`${AUTH_API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@empresa.cl', password: 'PasswordIncorrecta999' }),
  });
  if (badRes.status === 401) {
    console.log('✅ Rechazado correctamente con HTTP 401 (Credenciales incorrectas)');
  } else {
    throw new Error(`Test 3 falló: Se esperaba 401 pero se obtuvo ${badRes.status}`);
  }

  // Test 4: Verificación de roles y permisos registrados en CASINO
  console.log('\n--- Test 4: Verificación de roles y permisos de CASINO ---');
  const appsRes = await fetch(`${AUTH_API_URL}/api/applications`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const appsData = await appsRes.json();
  const casino = appsData.data.find((a) => a.code === 'CASINO');
  console.log(`✅ Aplicación CASINO ID: ${casino.id}`);

  const rolesRes = await fetch(`${AUTH_API_URL}/api/applications/${casino.id}/roles`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const rolesData = await rolesRes.json();
  console.log(`✅ Roles registrados: ${rolesData.data.map((r) => r.code).join(', ')}`);

  const permsRes = await fetch(`${AUTH_API_URL}/api/applications/${casino.id}/permissions`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const permsData = await permsRes.json();
  console.log(`✅ Permisos registrados: ${permsData.data.map((p) => p.code).join(', ')}`);

  console.log('\n🎉 ¡TODAS LAS PRUEBAS DE INTEGRACIÓN PASARON EXITOSAMENTE!');
}

testAuthIntegration().catch((e) => {
  console.error('❌ Error en prueba:', e);
  process.exit(1);
});
