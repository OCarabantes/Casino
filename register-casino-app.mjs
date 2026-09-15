// register-casino-app.mjs
const AUTH_API_URL = process.env.USERS_API_URL || 'http://localhost:3010';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@empresa.cl';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'AdminPassword123!';

async function main() {
  console.log(`📡 Conectando a ${AUTH_API_URL} como ${ADMIN_EMAIL}...`);

  // 1. Iniciar sesión en la API Central
  const loginRes = await fetch(`${AUTH_API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });

  const loginData = await loginRes.json();
  if (!loginRes.ok || !loginData.success) {
    throw new Error(`Error en login: ${JSON.stringify(loginData)}`);
  }

  const token = loginData.data.accessToken;
  const adminUser = loginData.data.user;
  console.log(`✅ Autenticado como ${adminUser.firstName} ${adminUser.lastName} (${adminUser.email})`);

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // 2. Comprobar si la aplicación ya existe
  const appsRes = await fetch(`${AUTH_API_URL}/api/applications`, { headers });
  const appsData = await appsRes.json();
  let app = (appsData.data || []).find((a) => a.code === 'CASINO');

  if (!app) {
    console.log('📦 Registrando aplicación CASINO...');
    const createAppRes = await fetch(`${AUTH_API_URL}/api/applications`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        code: 'CASINO',
        name: 'Casino Karmac',
        description: 'Control de turnos, vales de alimentación y asistencia biométrica',
        url: 'http://192.168.10.25/casino',
      }),
    });
    const createAppData = await createAppRes.json();
    if (!createAppRes.ok || !createAppData.success) {
      throw new Error(`Error creando app CASINO: ${JSON.stringify(createAppData)}`);
    }
    app = createAppData.data;
    console.log(`✅ Aplicación CASINO creada con ID: ${app.id}`);
    if (app.clientId && app.clientSecret) {
      console.log(`   ClientId: ${app.clientId}`);
      console.log(`   ClientSecret: ${app.clientSecret}`);
    }
  } else {
    console.log(`ℹ️ Aplicación CASINO ya existe (ID: ${app.id})`);
  }

  // 3. Crear o verificar Roles
  const rolesDef = [
    { code: 'ADMIN', name: 'Administrador de Casino', description: 'Acceso total a administración, mantenedores, vales y reportes' },
    { code: 'SUPERVISOR', name: 'Supervisor de Casino', description: 'Acceso operativo a dashboard, empleados, vales y reportes' },
    { code: 'VISOR', name: 'Visualizador', description: 'Acceso de solo lectura a monitor/dashboard, pantalla en vivo y reportes' },
  ];

  const rolesRes = await fetch(`${AUTH_API_URL}/api/applications/${app.id}/roles`, { headers });
  const rolesData = await rolesRes.json();
  const existingRoles = rolesData.data || [];

  const roleMap = {};

  for (const r of rolesDef) {
    let existing = existingRoles.find((er) => er.code === r.code);
    if (!existing) {
      console.log(`➕ Creando rol ${r.code}...`);
      const createRoleRes = await fetch(`${AUTH_API_URL}/api/applications/${app.id}/roles`, {
        method: 'POST',
        headers,
        body: JSON.stringify(r),
      });
      const createRoleData = await createRoleRes.json();
      if (!createRoleRes.ok || !createRoleData.success) {
        throw new Error(`Error creando rol ${r.code}: ${JSON.stringify(createRoleData)}`);
      }
      existing = createRoleData.data;
      console.log(`✅ Rol ${r.code} creado (ID: ${existing.id})`);
    } else {
      console.log(`ℹ️ Rol ${r.code} ya existe (ID: ${existing.id})`);
    }
    roleMap[r.code] = existing;
  }

  // 4. Crear o verificar Permisos
  const permissionsDef = [
    { code: 'dashboard.view', name: 'Ver Dashboard', description: 'Ver métricas y asistencias' },
    { code: 'monitor.view', name: 'Ver Monitor en Vivo', description: 'Ver pantalla en vivo de marcas' },
    { code: 'reports.view', name: 'Ver Reportes', description: 'Consultar y exportar reportes' },
    { code: 'employees.manage', name: 'Gestionar Empleados', description: 'Crear, editar y activar empleados biométricos' },
    { code: 'vales.manage', name: 'Gestionar Vales', description: 'Crear y configurar tipos de vales y horarios' },
    { code: 'config.manage', name: 'Configuración del Sistema', description: 'Configurar audio, correos y parámetros' },
  ];

  const permsRes = await fetch(`${AUTH_API_URL}/api/applications/${app.id}/permissions`, { headers });
  const permsData = await permsRes.json();
  const existingPerms = permsData.data || [];

  const permMap = {};

  for (const p of permissionsDef) {
    let existing = existingPerms.find((ep) => ep.code === p.code);
    if (!existing) {
      console.log(`➕ Creando permiso ${p.code}...`);
      const createPermRes = await fetch(`${AUTH_API_URL}/api/applications/${app.id}/permissions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(p),
      });
      const createPermData = await createPermRes.json();
      if (!createPermRes.ok || !createPermData.success) {
        throw new Error(`Error creando permiso ${p.code}: ${JSON.stringify(createPermData)}`);
      }
      existing = createPermData.data;
      console.log(`✅ Permiso ${p.code} creado (ID: ${existing.id})`);
    } else {
      console.log(`ℹ️ Permiso ${p.code} ya existe (ID: ${existing.id})`);
    }
    permMap[p.code] = existing;
  }

  // 5. Asignar permisos a roles
  const rolePermissions = {
    ADMIN: Object.keys(permMap),
    SUPERVISOR: ['dashboard.view', 'monitor.view', 'reports.view', 'employees.manage', 'vales.manage'],
    VISOR: ['dashboard.view', 'monitor.view', 'reports.view'],
  };

  for (const [roleCode, permCodes] of Object.entries(rolePermissions)) {
    const role = roleMap[roleCode];
    if (!role) continue;
    const permIds = permCodes.map((c) => permMap[c]?.id).filter(Boolean);
    console.log(`🔗 Asignando permisos a rol ${roleCode}...`);
    const assignRes = await fetch(`${AUTH_API_URL}/api/roles/${role.id}/permissions`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ permissions: permIds }),
    });
    if (!assignRes.ok) {
      console.warn(`⚠️ No se pudieron asignar permisos al rol ${roleCode}: ${await assignRes.text()}`);
    } else {
      console.log(`✅ Permisos asignados a ${roleCode} (${permIds.length} permisos)`);
    }
  }

  // 6. Asignar rol ADMIN al usuario administrador en esta app
  console.log(`👤 Asignando rol ADMIN a usuario ${adminUser.email} para CASINO...`);
  const assignUserRes = await fetch(`${AUTH_API_URL}/api/users/${adminUser.id}/applications`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ applicationId: app.id, roleId: roleMap.ADMIN.id }),
  });
  if (assignUserRes.ok) {
    console.log(`✅ Acceso ADMIN asignado a ${adminUser.email}`);
  } else {
    console.log(`ℹ️ Usuario ya tenía asignación o fue procesada: ${assignUserRes.status}`);
  }

  console.log('\n🎉 ¡Registro de CASINO completado con éxito!');
}

main().catch((err) => {
  console.error('❌ Error ejecutando registro:', err);
  process.exit(1);
});
