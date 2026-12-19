/**
 * Entre Refeições como Web App do Google Apps Script.
 * A própria planilha é o banco de dados: o aba "_dados" guarda o estado completo (JSON)
 * e as demais abas mostram os registros de forma legível.
 */
var BLOB_SHEET = '_dados', CHUNK = 40000;

function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('Entre Refeições')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function loadState() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(BLOB_SHEET);
  if (!sh || sh.getLastRow() === 0) return '';
  return sh.getRange(1, 1, sh.getLastRow(), 1).getValues().map(function (r) { return r[0]; }).join('');
}

function saveAll(json, tabs) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    writeBlob_(ss, json);
    writeTabs_(ss, tabs);
    return true;
  } finally { lock.releaseLock(); }
}

function writeBlob_(ss, json) {
  var sh = ss.getSheetByName(BLOB_SHEET) || ss.insertSheet(BLOB_SHEET);
  sh.clearContents();
  var rows = [];
  for (var i = 0; i < json.length; i += CHUNK) rows.push([json.substr(i, CHUNK)]);
  if (rows.length) sh.getRange(1, 1, rows.length, 1).setValues(rows);
  sh.hideSheet();
}

function writeTabs_(ss, tabs) {
  Object.keys(tabs).forEach(function (name) {
    var rows = tabs[name], sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.clearContents();
    if (rows.length && rows[0].length) sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
    sh.setFrozenRows(1);
  });
}
