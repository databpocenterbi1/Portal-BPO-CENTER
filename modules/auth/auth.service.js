// modules/auth/auth.service.js
const { getRows } = require('../../shared/googleSheets');

async function validateLogin(username, password) {
  const usuariosData = await getRows('usuarios');
  const licenciaData = await getRows('usuarios_licencia');
  const herramientasData = await getRows('usuarios_herramientas');

  const tableros = [];
  const herramientas = [];
  const empresas = [];
  let correo = '';

  // --- Extraer tableros simples
  const credUsuarios = checkCredentials(usuariosData, username, password);
  tableros.push(...credUsuarios.tableros);
  empresas.push(...credUsuarios.empresas);
  if (credUsuarios.correo) correo = credUsuarios.correo;

  // --- Extraer tableros con licencia
  const credLicencia = checkCredentialsLicencia(licenciaData, username, password);
  tableros.push(...credLicencia.tableros);
  credLicencia.empresas.forEach(emp => {
    if (!empresas.includes(emp)) empresas.push(emp);
  });
  if (!correo && credLicencia.correo) correo = credLicencia.correo;

  // --- Extraer herramientas
  const credHerramientas = checkCredentialsHerramientas(herramientasData, username, password);
  herramientas.push(...credHerramientas.herramientas);
  if (!correo && credHerramientas.correo) correo = credHerramientas.correo;

  // --- Resultado final si hay acceso
  if (tableros.length > 0 || herramientas.length > 0) {
    await logUserLogin(username);
    return {
      nombre: username,
      password: password,
      correo,
      tableros,
      herramientas,
      empresas: [...new Set(empresas)]
    };
  }

  return null;
}

function checkCredentials(rows, username, password) {
  const tableros = [];
  const empresas = [];

  rows.forEach(row => {
    if (row._rawData[0] === username && row._rawData[1] === password) {
      const iframeHtml = row._rawData[2];
      const nombre = row._rawData[3];
      const email = row._rawData[4];
      const passwordBI = row._rawData[5];
      const empresa = row._rawData[6];

      const result = getPowerBIUrl(email, passwordBI, iframeHtml);
      tableros.push({ nombre, iframeHtml: result.iframeHtml, empresa });
      if (!empresas.includes(empresa)) empresas.push(empresa);
    }
  });

  return {
    tableros,
    empresas,
    correo: rows.find(row => row._rawData[0] === username && row._rawData[1] === password)?._rawData[4] || ''
  };
}

function checkCredentialsLicencia(rows, username, password) {
  const tableros = [];
  const empresas = [];

  rows.forEach(row => {
    if (row._rawData[0] === username && row._rawData[1] === password) {
      const nombre = row._rawData[3];
      const htmlContent = row._rawData[7];
      const empresa = row._rawData[8];
      tableros.push({ nombre, iframeHtml: htmlContent, empresa });
      if (!empresas.includes(empresa)) empresas.push(empresa);
    }
  });

  return {
    tableros,
    empresas,
    correo: rows.find(row => row._rawData[0] === username && row._rawData[1] === password)?._rawData[4] || ''
  };
}

function checkCredentialsHerramientas(rows, username, password) {
  const herramientas = [];

  rows.forEach(row => {
    if (row._rawData[0] === username && row._rawData[1] === password) {
      const link = row._rawData[2];
      const nombre_herramienta = row._rawData[3];
      herramientas.push({ nombre: nombre_herramienta, url: link });
    }
  });

  return {
    herramientas,
    correo: rows.find(row => row._rawData[0] === username && row._rawData[1] === password)?._rawData[4] || ''
  };
}

async function logUserLogin(username) {
  const { GoogleSpreadsheet } = require('google-spreadsheet');
  const creds = require('../../shared/credentials.json');
  const doc = new GoogleSpreadsheet('1gnjeEq935dZNBCw-2RFKUUbjK4VkexzYeuf0fPxrvpo');
  await doc.useServiceAccountAuth(creds);
  await doc.loadInfo();
  const sheet = doc.sheetsByTitle['Registros'];
  await sheet.addRow({ usuario: username, timestamp: new Date().toISOString() });
}

function getPowerBIUrl(email, password, iframeHtml) {
  return { iframeHtml };
}

module.exports = {
  validateLogin
};
