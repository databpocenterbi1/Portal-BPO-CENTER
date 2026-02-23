// controllers/tableros.controller.js
const { getRows } = require('../../shared/googleSheets');
const { getAadAccessToken } = require('../../services/token-aad');   // Token AAD dinámico (ROPC + caché)
const { writeRegistro } = require('../../services/logs');            // Registros / TokenLogs

const RELAXED = String(process.env.RELAXED_MATCH_ON_EMPTY || '1') === '1';

/** ==== Normalizaciones estilo Apps Script ==== */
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
function normHeader(x) {
  return String(x ?? '')
    .normalize('NFKC')
    .replace(/\u00A0/g, ' ')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}
function cleanText(v) {
  return String(v ?? '')
    .normalize('NFKC')
    .replace(/\u00A0/g, ' ')
    .trim();
}

/** ==== Acceso robusto a celdas por cabecera o por índice ==== */
/** Orden en ambas hojas (confirmado):
 *  0: Nombre | 1: Contraseña | 2: Tablero Asignado | 3: Nombre Tablero | 4: Empresa
 */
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

/** ==== Parseo de "Tablero Asignado" ==== */
function extractIframeSrc(html){
  const m = String(html||'').match(/<iframe\b[^>]*\bsrc="([^"]+)"/i);
  return m ? m[1] : null;
}
function normalizeAsignado(asignado){
  if (!asignado) return { iframeSrc: null, embedUrl: null };
  const s = String(asignado).trim();
  if (/^<iframe\b/i.test(s)) {
    const src = extractIframeSrc(s);
    if (!src) return { iframeSrc: null, embedUrl: null };
    if (src.includes('app.powerbi.com')) return { iframeSrc: null, embedUrl: src };
    return { iframeSrc: src, embedUrl: null };
  }
  if (s.includes('app.powerbi.com')) return { iframeSrc: null, embedUrl: s };
  return { iframeSrc: s, embedUrl: null };
}

/** ==== Verificación de pertenencia (autorización fina) ==== */
/** Valida que el tablero 'nombreBuscado' pertenezca al usuario logueado
 *  (Nombre + Contraseña + Empresa) en la hoja indicada ('usuarios' | 'usuarios_licencia').
 */
async function userOwnsTablero(req, nombreBuscado, hoja) {
  const uName = normUser(req.session.user?.nombre);
  const uPass = normPass(req.session.user?.password);
  // Empresa tomada del query o la primera de sesión (si existe)
  const empresaSel = cleanText(req.query.empresa || req.session.user?.empresas?.[0] || '');

  const data = await getRows(hoja);
  const match = data.find(row => {
    const n  = normUser(getCell(row, 'Nombre', 0));
    const p  = normPass(getCell(row, 'Contraseña', 1));
    const nt = cleanText(getCell(row, 'Nombre Tablero', 3));
    const e  = cleanText(getCell(row, 'Empresa', 4));
    const okLogin = (n === uName && p === uPass);
    const okNombre = (nt.toLowerCase() === cleanText(nombreBuscado).toLowerCase());
    const okEmpresa = (!empresaSel || e === empresaSel);
    return okLogin && okNombre && okEmpresa;
  });

  return match || null;
}

/** ==== Listado principal con logs de diagnóstico y fallback controlado ==== */
async function showTableros(req, res) {
  const user = req.session.user;
  if (!user) return res.redirect('/auth/login');

  const nombreUsuario = normUser(user.nombre);
  const passwordUsuario = normPass(user.password);

  // 1) Sanea SIEMPRE las empresas de sesión (y sobreescribe la sesión de una vez)
  let empresasSesionLimpias = Array.isArray(user.empresas)
    ? user.empresas.map(cleanText).map(s => (s.length ? s : null)).filter(Boolean)
    : [];
  req.session.user.empresas = empresasSesionLimpias; // ← clave para que el layout no reciba [null]

  // empresa seleccionada (limpia también el querystring)
  let empresaSeleccionada = cleanText(req.query.empresa) || empresasSesionLimpias[0] || null;

  // 2) Lee hojas
  let tablerosUsuarios = [];
  let tablerosLicencia = [];
  try {
    [tablerosUsuarios, tablerosLicencia] = await Promise.all([
      getRows('usuarios'),
      getRows('usuarios_licencia')
    ]);
  } catch (err) {
    console.error('❌ Error cargando hojas:', err);
  }

  // 3) Filtro de login estricto (normalizado)
  const filaMatchesLogin = (row) => {
    const n = normUser(getCell(row, 'Nombre', 0));
    const p = normPass(getCell(row, 'Contraseña', 1));
    return n === nombreUsuario && p === passwordUsuario;
  };

  // 4) Reconstruye empresas desde Sheets (limpias), luego sobreescribe sesión SIEMPRE
  const empSet = new Set();
  for (const r of tablerosUsuarios) {
    if (filaMatchesLogin(r)) {
      const e = cleanText(getCell(r, 'Empresa', 4));
      if (e) empSet.add(e);
    }
  }
  for (const r of tablerosLicencia) {
    if (filaMatchesLogin(r)) {
      const e = cleanText(getCell(r, 'Empresa', 4));
      if (e) empSet.add(e);
    }
  }
  const empresasLimpias = Array.from(empSet);

  // sobreescribe la sesión y la variable que el layout usa
  req.session.user.empresas = empresasLimpias;

  // 5) Asegura empresaSeleccionada consistente
  if (empresasLimpias.length > 0) {
    if (!empresaSeleccionada || !empresasLimpias.includes(empresaSeleccionada)) {
      empresaSeleccionada = empresasLimpias[0];
    }
  } else {
    empresaSeleccionada = null; // sin empresas → no filtrar por empresa
  }

  // 6) Construcción de tableros
  let tablerosFiltrados = [];
  try {
    const filaMatchesEmpresaYLogin = (row) => {
      if (!filaMatchesLogin(row)) return false;
      if (!empresaSeleccionada) return true; // sin empresa → listatodo del usuario
      const emp = cleanText(getCell(row, 'Empresa', 4));
      return emp === empresaSeleccionada;
    };

    const tablerosNormales = (tablerosUsuarios || [])
      .filter(filaMatchesEmpresaYLogin)
      .map(row => {
        const asignado = getCell(row, 'Tablero Asignado', 2);
        const nombreTab = getCell(row, 'Nombre Tablero', 3);
        const norm = normalizeAsignado(asignado);
        return {
          nombre: cleanText(nombreTab),
          iframeHtml: norm.iframeSrc ? `<iframe src="${norm.iframeSrc}"></iframe>` : asignado,
          tipo: 'simple'
        };
      });

    const tablerosConLicencia = (tablerosLicencia || [])
      .filter(filaMatchesEmpresaYLogin)
      .map(row => {
        const asignado = getCell(row, 'Tablero Asignado', 2);
        const nombreTab = getCell(row, 'Nombre Tablero', 3);
        const norm = normalizeAsignado(asignado);
        return {
          nombre: cleanText(nombreTab),
          embedUrl: norm.embedUrl,
          tipo: 'aad'
        };
      })
      .filter(x => !!x.embedUrl);

    tablerosFiltrados = [...tablerosNormales, ...tablerosConLicencia];
  } catch (err) {
    console.error('❌ Error al construir tableros:', err);
  }

  // El layout usaba user.tableros para decidir si mostrar acordeón; igual lo rellenamos
  req.session.user.tableros = tablerosFiltrados;

  // 7) Render
  res.render('layout', {
    titulo: 'Tableros BI',
    modulo: 'tableros',
    user: req.session.user,          // sesión ya con empresas limpias
    empresaSeleccionada,
    tableros: tablerosFiltrados,
    empresas: empresasLimpias        // el layout ahora depende de esto (como te dejé)
  });
}

/** ==== Visor AAD (token dinámico + log) con autorización por pertenencia ==== */
// === Visor AAD: ya NO incrustamos token desde el servidor ===
async function mostrarVisorSeguro(req, res) {
  const { nombre, empresa } = req.query;
  const actor = req.session.user?.nombre || '';

  if (!nombre)  return res.status(400).send('Falta "nombre"');
  if (!empresa) return res.status(400).send('Falta "empresa"');

  try {
    const uIn  = normUser(req.session.user?.nombre);
    const pIn  = normPass(req.session.user?.password);
    const empIn = String(empresa).normalize('NFKC').replace(/\u00A0/g,' ').trim();

    const data = await getRows('usuarios_licencia');

    const fila = data.find(row =>
      normUser(getCell(row, 'Nombre', 0)) === uIn &&
      normPass(getCell(row, 'Contraseña', 1)) === pIn &&
      String(getCell(row, 'Empresa', 4)).normalize('NFKC').replace(/\u00A0/g,' ').trim() === empIn &&
      String(getCell(row, 'Nombre Tablero', 3)).normalize('NFKC').replace(/\u00A0/g,' ').trim().toLowerCase() ===
        String(nombre).normalize('NFKC').replace(/\u00A0/g,' ').trim().toLowerCase()
    );

    if (!fila) return res.status(404).send('No se encontró el tablero para este usuario/empresa.');

    const asignado = getCell(fila, 'Tablero Asignado', 2);
    const { embedUrl } = normalizeAsignado(asignado);
    if (!embedUrl) return res.status(400).send('EmbedUrl no válido');

    const token = await getAadAccessToken();
    try { await writeRegistro(actor, 'Abrió Tablero', nombre); } catch {}

    res.render('modules/visor-embed', { titulo: nombre, embedUrl, token });
  } catch (err) {
    console.error(err);
    res.status(500).send('Error interno');
  }
}


// === Endpoint seguro para pedir un token (solo sesiones válidas) ===
async function getAadTokenApi(req, res) {
  // requireAuth ya debe garantizar req.session.user; doble check por seguridad
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: 'No autorizado' });
  }

  try {
    const token = await getAadAccessToken();

    // headers de seguridad para evitar que el token sea cacheado
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    // opcionalmente: res.set('Referrer-Policy', 'no-referrer');

    return res.json({ accessToken: token });
  } catch (e) {
    console.error('Error al obtener token AAD:', e);
    return res.status(500).json({ error: 'No se pudo obtener token' });
  }
}


/** ==== Refresh de token para tokenExpired ==== */
async function getAadTokenApi(_req, res) {
  try {
    const token = await getAadAccessToken();
    res.json({ accessToken: token });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
}

/** ==== Visor público (fullscreen + log) con autorización por pertenencia ==== */
function makeFullPageFromSrc(src, title){
  const safeTitle = String(title||'Tablero').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const safeSrc   = String(src||'').replace(/&/g,'&amp;').replace(/"/g,'&quot;');
  return `<!DOCTYPE html>
<html><head>
<meta charset="UTF-8"><title>${safeTitle}</title>
<link rel="icon" href="/images/power-bi.png" type="image/png" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<style>*{box-sizing:border-box}html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#000}
iframe{position:absolute;inset:0;width:100%!important;height:100%!important;border:0!important;display:block!important}</style>
</head><body><iframe src="${safeSrc}"></iframe></body></html>`;
}

async function visorEmbedHTML(req, res) {
  const { nombre, empresa } = req.query;
  const actor = req.session.user?.nombre || '';

  if (!nombre)  return res.status(400).send('Falta "nombre"');
  if (!empresa) return res.status(400).send('Falta "empresa"');

  try {
    const uIn  = normUser(req.session.user?.nombre);
    const pIn  = normPass(req.session.user?.password);
    const empIn = String(empresa).normalize('NFKC').replace(/\u00A0/g,' ').trim();

    const data = await getRows('usuarios');

    const fila = data.find(row =>
      normUser(getCell(row, 'Nombre', 0)) === uIn &&
      normPass(getCell(row, 'Contraseña', 1)) === pIn &&
      String(getCell(row, 'Empresa', 4)).normalize('NFKC').replace(/\u00A0/g,' ').trim() === empIn &&
      String(getCell(row, 'Nombre Tablero', 3)).normalize('NFKC').replace(/\u00A0/g,' ').trim().toLowerCase() ===
        String(nombre).normalize('NFKC').replace(/\u00A0/g,' ').trim().toLowerCase()
    );

    if (!fila) return res.status(404).send('No se encontró el tablero para este usuario/empresa.');

    const asignado = String(getCell(fila, 'Tablero Asignado', 2) || '').trim();

    let src = asignado;
    if (/^<iframe\b/i.test(asignado)) {
      const s = extractIframeSrc(asignado);
      if (!s) return res.status(400).send('Iframe inválido');
      src = s;
    }

    const html = makeFullPageFromSrc(src, nombre);
    try { await writeRegistro(actor, 'Abrió Tablero', nombre); } catch {}

    res.setHeader('Content-Type', 'text/html');
    return res.send(html);
  } catch (err) {
    console.error('❌ Error al servir visor público:', err);
    return res.status(500).send('Error interno');
  }
}


/** ==== Compatibilidad opcional (/tableros/iframe si aún se usa en algún lado) ==== */
async function getIframeActualizado(req, res) {
  const { nombre } = req.query;
  if (!nombre) return res.status(400).send('Faltan parámetros');
  try {
    const data = await getRows('usuarios_licencia');
    const fila = data.find(row =>
      String(getCell(row, 'Nombre Tablero', 3)).trim().toLowerCase() === String(nombre).trim().toLowerCase()
    );
    if (!fila) return res.status(404).send('No se encontró el tablero');
    const asignado = getCell(fila, 'Tablero Asignado', 2);
    const norm = normalizeAsignado(asignado);
    if (!norm.iframeSrc) return res.status(404).send('No hay iframe');
    return res.json({ iframeHtml: `<iframe src="${norm.iframeSrc}"></iframe>` });
  } catch (err) {
    console.error(err);
    res.status(500).send('Error interno');
  }
}

module.exports = {
  showTableros,
  mostrarVisorSeguro,
  getAadTokenApi,
  visorEmbedHTML,
  getIframeActualizado
};
