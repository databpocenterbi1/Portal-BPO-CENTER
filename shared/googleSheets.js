// shared/googleSheets.js
const { GoogleSpreadsheet } = require('google-spreadsheet');
const rawCreds = require('./credentials.json');

const creds = {
  client_email: rawCreds.client_email,
  private_key: rawCreds.private_key.replace(/\\n/g, '\n'),
};

const SPREADSHEET_ID = '10ME0J4TcQZUVJ0WDsaG-4E_hN5oCIBP7uWjAqj9LbJo';

async function getSheetByName(sheetName) {
  const doc = new GoogleSpreadsheet(SPREADSHEET_ID);
  await doc.useServiceAccountAuth(creds);
  await doc.loadInfo();
  const sheet = doc.sheetsByTitle[sheetName];
  if (!sheet) throw new Error(`❌ No se encontró la hoja '${sheetName}'`);
  return sheet;
}

async function getRows(sheetName) {
  const sheet = await getSheetByName(sheetName);
  const rows = await sheet.getRows();
  return rows;
}

module.exports = {
  getRows,
  getSheetByName,   // ⬅️ añade esto
};

