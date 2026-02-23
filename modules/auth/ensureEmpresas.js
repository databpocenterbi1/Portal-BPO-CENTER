// modules/auth/ensureEmpresas.js
const { getRows } = require('../../shared/googleSheets');

function normUser(x) {
  return String(x ?? '').normalize('NFKC').replace(/\u00A0/g, ' ').trim().toLowerCase();
}
function normPass(x) {
  return String(x ?? '').normalize('NFKC').replace(/\u00A0/g, ' ').trim();
}
function clean(v) {
  return String(v ?? '').normalize('NFKC').replace(/\u00A0/g, ' ').trim();
}
function getCell(row, header, idx) {
  if (row && Object.prototype.hasOwnProperty.call(row, header)) {
    const v = row[header];
    if (v !== undefined && v !== null && String(v).length) return v;
  }
  const v2 = row?._rawData?.[idx];
  return (v2 !== undefined && v2 !== null && String(v2).length) ? v2 : '';
}

// TTL simple por sesión para no golpear Sheets en cada request
const TTL_MS = 60 * 1000;

module.exports = async function ensureEmpresas(req, _res, next) {
  try {
    const u = req.session?.user;
    if (!u || !u.nombre) return next();

    // Si ya hay empresas en sesión y no venció el TTL, seguimos
    const now = Date.now();
    if (Array.isArray(u.empresas) && u.empresas.length > 0 && u._empresasCachedAt && (now - u._empresasCachedAt) < TTL_MS) {
      return next();
    }

    const nombre = normUser(u.nombre);
    const pass   = normPass(u.password);

    const [usuarios, licencias] = await Promise.all([
      getRows('usuarios'),
      getRows('usuarios_licencia')
    ]);

    const emp = new Set();

    const matches = (row) => {
      const n = normUser(getCell(row, 'Nombre', 0));
      const p = normPass(getCell(row, 'Contraseña', 1));
      return n === nombre && p === pass;
    };

    for (const r of usuarios) {
      if (matches(r)) {
        const e = clean(getCell(r, 'Empresa', 4));
        if (e) emp.add(e);
      }
    }
    for (const r of licencias) {
      if (matches(r)) {
        const e = clean(getCell(r, 'Empresa', 4));
        if (e) emp.add(e);
      }
    }

    req.session.user.empresas = Array.from(emp);
    req.session.user._empresasCachedAt = now;

    return next();
  } catch (e) {
    // En caso de error, no rompemos navegación
    return next();
  }
};
