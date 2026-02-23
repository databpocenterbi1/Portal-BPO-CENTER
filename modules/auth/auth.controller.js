const { validateLogin } = require('./auth.service');
const { getRows } = require('../../shared/googleSheets'); // ← para reconstruir empresas si vienen vacías
const { writeRegistro } = require('../../services/logs');  // ← NUEVO: registra en hoja "Registros"

// ===== helpers iguales a los usados en tableros.controller =====
function normUser(x) {
  return String(x ?? '')
    .normalize('NFKC')
    .replace(/\u00A0/g, ' ')
    .trim()
    .toLowerCase();
}
function normPass(x) {
  return String(x ?? '')
    .normalize('NFKC')
    .replace(/\u00A0/g, ' ')
    .trim();
}
function cleanText(v) {
  return String(v ?? '')
    .normalize('NFKC')
    .replace(/\u00A0/g, ' ')
    .trim();
}
function cleanEmpresa(v) {
  const s = cleanText(v);
  return s.length ? s : null;
}

// Acceso robusto por índice/cabecera (mismo patrón que en tableros)
function normHeader(x) {
  return String(x ?? '')
    .normalize('NFKC')
    .replace(/\u00A0/g, ' ')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}
function getCell(row, wantedHeader, fallbackIndex) {
  if (row && Object.prototype.hasOwnProperty.call(row, wantedHeader)) {
    const v = row[wantedHeader];
    if (v !== undefined && v !== null && String(v).length) return v;
  }
  const headers = row?._sheet?.headerValues || [];
  const idxByHeader = headers.findIndex(h => normHeader(h) === normHeader(wantedHeader));
  if (idxByHeader >= 0) {
    const v = row?._rawData?.[idxByHeader];
    if (v !== undefined && v !== null && String(v).length) return v;
  }
  if (typeof fallbackIndex === 'number') {
    const v = row?._rawData?.[fallbackIndex];
    if (v !== undefined && v !== null && String(v).length) return v;
  }
  const variants = [wantedHeader, wantedHeader.replace(/\s+/g, ' ').trim()];
  for (const key of variants) {
    if (row && Object.prototype.hasOwnProperty.call(row, key)) {
      const v = row[key];
      if (v !== undefined && v !== null && String(v).length) return v;
    }
  }
  return '';
}

// ===== vistas de login
// GET /auth/login
function showLogin(req, res) {
  // evita cache del formulario de login
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');

  res.render('login', { error: null });
}

// ===== procesa login
async function doLogin(req, res) {
  const { username, password } = req.body;
  const userData = await validateLogin(username, password);

  if (!userData) {
    return res.render('login', { error: 'Usuario o contraseña inválidos.' });
  }

  // 1) sanea empresas del servicio (evita [null] / '' / NBSP)
  let empresas = Array.isArray(userData.empresas)
    ? userData.empresas.map(cleanEmpresa).filter(Boolean)
    : [];

  // 2) si se quedaron vacías, reconstruye desde Sheets con la estructura nueva (5 columnas)
  if (empresas.length === 0) {
    try {
      const [usuarios, usuariosLic] = await Promise.all([
        getRows('usuarios'),
        getRows('usuarios_licencia'),
      ]);
      const uIn = normUser(username);
      const pIn = normPass(password);

      const filaMatchesLogin = (row) =>
        normUser(getCell(row, 'Nombre', 0)) === uIn &&
        normPass(getCell(row, 'Contraseña', 1)) === pIn;

      const empSet = new Set();
      for (const r of usuarios) {
        if (filaMatchesLogin(r)) {
          const e = cleanEmpresa(getCell(r, 'Empresa', 4));
          if (e) empSet.add(e);
        }
      }
      for (const r of usuariosLic) {
        if (filaMatchesLogin(r)) {
          const e = cleanEmpresa(getCell(r, 'Empresa', 4));
          if (e) empSet.add(e);
        }
      }
      empresas = Array.from(empSet);
    } catch (e) {
      console.error('No se pudo reconstruir empresas en login:', e);
    }
  }

  // 3) arma sesión con empresas limpias (y deja campos previos igual)
  req.session.user = {
    nombre: username,
    password: password,
    correo: userData.correo || '',
    empresas,                                   // ← ya limpio/ reconstruido
    tableros: Array.isArray(userData.tableros) ? userData.tableros : [],
    herramientas: Array.isArray(userData.herramientas) ? userData.herramientas : [],
  };

  // 3.1) ✅ Registrar “Ingreso Portal” (como en Apps Script)
  try {
    await writeRegistro(username, 'Ingreso Portal', '');
  } catch (e) {
    console.error('❌ No se pudo registrar "Ingreso Portal":', e);
  }

  // 4) redirige como antes
  return res.redirect('/home');
}

// ===== logout
function logout(req, res) {
  req.session.destroy(err => {
    if (err) {
      console.error('Error al cerrar sesión:', err);
      return res.status(500).send('Error al cerrar sesión');
    }
    res.redirect('/auth/login');
  });
}

module.exports = {
  showLogin,
  doLogin,
  logout
};
