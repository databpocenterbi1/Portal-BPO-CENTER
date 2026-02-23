/***************************************
 * GMASIVOS - Portal BI (Code.gs completo)
 * Regla:
 *  - Hoja "usuarios"          => tableros públicos (sin token)
 *  - Hoja "usuarios_licencia" => tableros con token (Aad)
 ***************************************/

function doGet(e) {
  if (e && e.parameter && e.parameter.ticket) {
    return serveTicket_(e.parameter.ticket);
  }
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('GMASIVOS - Portal BI')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** ======= LOGIN Y LECTURA ======= */

function validateLogin(username, password) {
  var ss = SpreadsheetApp.openById('1CUX_l6C7N-uercSR-iXx-ejtnKWZ_hN-MUlRFee2C5A');

  username = sanitizeInput(username);
  password = sanitizeInput(password);

  // 1) Hoja 'usuarios' => públicos
  var usuariosSheet = ss.getSheetByName('usuarios');
  var usuariosData = usuariosSheet.getDataRange().getValues();
  var tableros = checkCredentialsPublic(usuariosData, username, password);

  if (tableros.length > 0) {
    try { logUserLogin(username); } catch (e) { Logger.log('logUserLogin error (usuarios): ' + e); }
    return tableros;
  }

  // 2) Hoja 'usuarios_licencia' => con token
  var usuariosLicenciaSheet = ss.getSheetByName('usuarios_licencia');
  var usuariosLicenciaData = usuariosLicenciaSheet.getDataRange().getValues();
  tableros = checkCredentialsLicenciaToken(usuariosLicenciaData, username, password);

  if (tableros.length > 0) {
    try { logUserLogin(username); } catch (e) { Logger.log('logUserLogin error (usuarios_licencia): ' + e); }
  }

  return tableros.length > 0 ? tableros : null;
}


function sanitizeInput(input) {
  return String(input || '').replace(/[^\w\s@.\-]/gi, '');
}

/**
 * Hoja 'usuarios' (PÚBLICOS)
 * Columnas esperadas:
 * 0: username, 1: password, 2: iframeHtml (publish-to-web), 3: nombre
 */
function checkCredentialsPublic(data, username, password) {
  var tableros = [];
  for (var i = 1; i < data.length; i++) {
    if (data[i][0] === username && data[i][1] === password) {
      var iframeHtml = data[i][2];
      var nombre     = data[i][3];

      // Siempre público: extraemos <iframe src> y servimos wrapper
      var openUrl = createTicketForPublicIframe_(iframeHtml, nombre);

      tableros.push({ nombre: nombre, iframeHtml: iframeHtml, openUrl: openUrl });
    }
  }
  return tableros;
}

/**
 * Hoja 'usuarios_licencia' (CON TOKEN)
 * Columnas típicas (según tu proceso de carga):
 * 0: username, 1: password, 2: EmbedUrl (C), 3: nombre, 7: (a veces HTML generado)
 * Usaremos C (EmbedUrl) para generar el HTML server-side con token (seguro).
 */
function checkCredentialsLicenciaToken(data, username, password) {
  var tableros = [];
  for (var i = 1; i < data.length; i++) {
    if (data[i][0] === username && data[i][1] === password) {
      var embedUrl   = data[i][2];   // C
      var nombre     = data[i][3];   // D
      var email      = data[i][4];   // E (si la tienes en la hoja)
      var passwordBI = data[i][5];   // F (si la tienes en la hoja)

      var openUrl;
      if (embedUrl) {
        // >>> PASAMOS también email/password de la fila (si existen)
        openUrl = createTicketForEmbedUrl_(embedUrl, nombre, email, passwordBI);
      } else {
        var htmlContent = data[i][7]; // H (fallback)
        openUrl = createTicketForHtmlAuto_(htmlContent, nombre);
      }
      tableros.push({ nombre: nombre, iframeHtml: embedUrl || '', openUrl: openUrl });
    }
  }
  return tableros;
}


/** ======= TICKETS (one-shot) ======= */

/* Público: guarda el src del iframe y sirve un wrapper limpio */
function createTicketForPublicIframe_(iframeHtml, nombre) {
  var src = extractIframeSrc_(String(iframeHtml || ''));
  var ticket = Utilities.getUuid();
  var payload = {
    kind: 'html-iframe',  // solo src
    src: src,
    nombre: nombre || 'Tablero'
  };
  CacheService.getScriptCache().put('TICKET_' + ticket, JSON.stringify(payload), 300);
  return ScriptApp.getService().getUrl() + '?ticket=' + encodeURIComponent(ticket);
}

/* Con token (usuarios_licencia): guarda el embedUrl; el servidor inyecta el token */
function createTicketForEmbedUrl_(embedUrl, nombre, emailOpt, passwordOpt) {
  var ticket = Utilities.getUuid();
  var payload = {
    kind: 'pbi-embed',
    embedUrl: embedUrl,
    nombre: nombre || 'Tablero',
    email: emailOpt || null,
    password: passwordOpt || null
  };
  CacheService.getScriptCache().put('TICKET_' + ticket, JSON.stringify(payload), 300);
  return ScriptApp.getService().getUrl() + '?ticket=' + encodeURIComponent(ticket);
}


/* Fallback para HTML “crudo” si alguna fila no trae embedUrl */
function createTicketForHtmlAuto_(htmlContent, nombre) {
  var isFull = /<html[\s\S]*?>/i.test(String(htmlContent || ''));
  var ticket = Utilities.getUuid();
  var payload = {
    kind: isFull ? 'html-direct' : 'html-snippet',
    html: htmlContent,
    nombre: nombre || 'Tablero'
  };
  CacheService.getScriptCache().put('TICKET_' + ticket, JSON.stringify(payload), 300);
  return ScriptApp.getService().getUrl() + '?ticket=' + encodeURIComponent(ticket);
}

function serveTicket_(ticket) {
  var cache = CacheService.getScriptCache();
  var raw = cache.get('TICKET_' + ticket);
  if (!raw) {
    return HtmlService.createHtmlOutput(
      '<!DOCTYPE html><html><body style="font-family:sans-serif;padding:20px">Token Expirado por Seguridad, vuelve a ingresar al portal</body></html>')
      .setTitle('No disponible')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
  cache.remove('TICKET_' + ticket); // one-shot

  var data = JSON.parse(raw);
  var nombre = data.nombre || 'Tablero';

  try {
    if (data.kind === 'html-iframe') {
      var page1 = wrapperForIframeSrc_(data.src, nombre);
      return HtmlService.createHtmlOutput(page1)
        .setTitle(nombre)
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);

    } else if (data.kind === 'pbi-embed') {
      var page2 = buildPbiPageFromEmbedUrl_(data.embedUrl, data.nombre || nombre, data.email, data.password);
      return HtmlService.createHtmlOutput(page2)
        .setTitle(data.nombre || nombre)
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);

    } else if (data.kind === 'html-direct') {
      return HtmlService.createHtmlOutput(data.html)
        .setTitle(nombre)
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);

    } else if (data.kind === 'html-snippet') {
      var page3 = wrapSnippet_(data.html, nombre);
      return HtmlService.createHtmlOutput(page3)
        .setTitle(nombre)
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    }

    return HtmlService.createHtmlOutput('<!DOCTYPE html><html><body>Tipo de ticket no soportado.</body></html>')
      .setTitle('No disponible')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);

  } catch (err) {
    var esc = String(err).replace(/</g,'&lt;').replace(/>/g,'&gt;');
    return HtmlService.createHtmlOutput(
      '<!DOCTYPE html><html><body style="font-family:sans-serif;padding:20px;color:#b91c1c">Error al abrir el tablero:<br><pre>'+esc+'</pre></body></html>')
      .setTitle('Error')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
}

/** ======= GENERADORES DE PÁGINA ======= */

/* Público: construye una página mínima con el iframe a pantalla completa */
function wrapperForIframeSrc_(src, nombre){
  var safeSrc = String(src||'').replace(/&/g,'&amp;').replace(/"/g,'&quot;');
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml_(nombre)}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    html,body{margin:0;padding:0;height:100%;background:#000;overflow:hidden;}
    iframe{position:fixed;inset:0;width:100vw;height:100vh;border:0;display:block;}
  </style>
</head>
<body>
  <iframe src="${safeSrc}"></iframe>
</body>
</html>`;
}


/* Fallback para HTML parcial (snippet) */
function wrapSnippet_(snippetHtml, nombre){
  var content = String(snippetHtml || '');
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml_(nombre)}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    html,body{margin:0;padding:0;height:100%;background:#000;overflow:hidden;}
    iframe{position:fixed;inset:0;width:100vw;height:100vh;border:0;display:block;}
    /* Si el snippet trae un contenedor propio, aún ocupará toda la pantalla gracias a fixed+inset */
  </style>
</head>
<body>
  ${content}
</body>
</html>`;
}


function buildPbiPageFromEmbedUrl_(embedUrl, nombre, emailOpt, passwordOpt){
  if (!embedUrl) throw new Error('EmbedUrl vacío');
  var token = getAzureAdAccessToken_(emailOpt, passwordOpt);

  var safeTitle = escapeHtml_(nombre);
  var html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${safeTitle}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <script src="https://cdnjs.cloudflare.com/ajax/libs/powerbi-client/2.9.0/powerbi.min.js"></script>
  <style>
    html,body{margin:0;padding:0;height:100%;background:#000;overflow:hidden;}
    #reportContainer{position:fixed;inset:0;width:100vw;height:100vh;}
  </style>
</head>
<body>
  <div id="reportContainer"></div>
  <script>
    (function(){
      var models = window['powerbi-client'].models;
      var config = {
        type: 'report',
        tokenType: models.TokenType.Aad,
        accessToken: ${JSON.stringify(String(token))},
        embedUrl: ${JSON.stringify(String(embedUrl))},
        settings: {
          filterPaneEnabled: false,
          navContentPaneEnabled: true,
          panes: { pageNavigation: { visible: true } }
        }
      };
      var el = document.getElementById('reportContainer');
      window.powerbi.embed(el, config);
    })();
  </script>
</body>
</html>`;
  return html;
}



function getAzureAdAccessToken_(emailOpt, passwordOpt){
  var props = PropertiesService.getScriptProperties();
  var username = (emailOpt && String(emailOpt).trim()) || props.getProperty('USERNAME');
  var password = (passwordOpt && String(passwordOpt).trim()) || props.getProperty('PASSWORD');
  var clientId = props.getProperty('CLIENT_ID');
  var clientSecret = props.getProperty('CLIENT_SECRET');

  if (!clientId || !clientSecret) throw new Error('Faltan CLIENT_ID o CLIENT_SECRET en Script Properties');
  if (!username || !password) throw new Error('No hay credenciales de usuario: ni en la fila (E/F) ni en Script Properties');

  // ROPC v1 (tu flujo actual)
  var url = "https://login.microsoftonline.com/common/oauth2/token";
  var payloadStr =
    'grant_type=' + encodeURIComponent('password') +
    '&client_id=' + encodeURIComponent(clientId) +
    '&client_secret=' + encodeURIComponent(clientSecret) +
    '&resource=' + encodeURIComponent('https://analysis.windows.net/powerbi/api') +
    '&username=' + encodeURIComponent(username) +
    '&password=' + encodeURIComponent(password);

  var resp = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/x-www-form-urlencoded",
    payload: payloadStr,
    muteHttpExceptions: true
  });
  var code = resp.getResponseCode();
  if (code < 200 || code >= 300) throw new Error("Azure AD error " + code + ": " + resp.getContentText());
  var json = JSON.parse(resp.getContentText());
  if (!json || !json.access_token) throw new Error('No se recibió access_token');
  return json.access_token;
}



/** ======= HELPERS ======= */

function extractIframeSrc_(html){
  var m = String(html||'').match(/<iframe\b[^>]*\bsrc="([^"]+)"[^>]*>/i);
  if (!m) throw new Error("El HTML no contiene un <iframe src='...'> válido");
  return m[1];
}

function escapeHtml_(s){
  return String(s||'')
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;')
    .replace(/'/g,'&#39;');
}
