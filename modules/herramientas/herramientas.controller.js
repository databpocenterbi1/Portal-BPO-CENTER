// modules/herramientas/herramientas.controller.js
const { getRows } = require('../../shared/googleSheets');

/* ==== Helpers de normalización (idénticos a los usados en tableros) ==== */
function norm(s) {
  return String(s ?? '')
    .normalize('NFKC')
    .replace(/\u00A0/g, ' ')
    .trim();
}
function normUser(x) { return norm(x).toLowerCase(); }
function normPass(x) { return norm(x); }
function normHeader(x) {
  return String(x ?? '')
    .normalize('NFKC')
    .replace(/\u00A0/g, ' ')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Acceso robusto a celdas por cabecera o índice.
 * Orden esperado:
 *  0: Nombre
 *  1: Contraseña
 *  2: Link
 *  3: Nombre_herramienta
 */
function getCell(row, wantedHeader, fallbackIndex) {
  // 1) Acceso directo (propiedad)
  if (row && Object.prototype.hasOwnProperty.call(row, wantedHeader)) {
    const v = row[wantedHeader];
    if (v !== undefined && v !== null && String(v).length) return v;
  }
  // 2) Buscar por header normalizado
  const headers = row?._sheet?.headerValues || [];
  const idxByHeader = headers.findIndex(h => normHeader(h) === normHeader(wantedHeader));
  if (idxByHeader >= 0) {
    const v = row?._rawData?.[idxByHeader];
    if (v !== undefined && v !== null && String(v).length) return v;
  }
  // 3) Fallback por índice
  if (typeof fallbackIndex === 'number') {
    const v = row?._rawData?.[fallbackIndex];
    if (v !== undefined && v !== null && String(v).length) return v;
  }
  // 4) Variantes menores del header (espacios)
  const variants = [wantedHeader, wantedHeader.replace(/\s+/g, ' ').trim()];
  for (const key of variants) {
    if (row && Object.prototype.hasOwnProperty.call(row, key)) {
      const v = row[key];
      if (v !== undefined && v !== null && String(v).length) return v;
    }
  }
  return '';
}

/* ==== Controlador principal ==== */
async function showHerramientas(req, res) {
  const user = req.session.user;
  if (!user) return res.redirect('/auth/login');

  const uIn = normUser(user.nombre);
  const pIn = normPass(user.password);

  let herramientasFiltradas = [];

  try {
    const data = await getRows('usuarios_herramientas');

    herramientasFiltradas = (data || [])
      .filter(row =>
        normUser(getCell(row, 'Nombre', 0)) === uIn &&
        normPass(getCell(row, 'Contraseña', 1)) === pIn
      )
      .map(row => ({
        // opcional: id estable por si luego quieres abrir por id
        id: row._rowNumber,
        nombre: norm(getCell(row, 'Nombre_herramienta', 3)),
        url: norm(getCell(row, 'Link', 2))
      }));
  } catch (error) {
    console.error('Error al cargar herramientas:', error);
  }

  res.render('layout', {
    titulo: 'Herramientas',
    modulo: 'herramientas',
    user,
    herramientas: herramientasFiltradas,
    empresas: user.empresas || [],
    empresaSeleccionada: null
  });
}

module.exports = { showHerramientas };
