/**
 * Entre Refeições → Google Sheets
 * 1) Na planilha: Extensões > Apps Script, cole este arquivo.
 * 2) Engrenagem "Configurações do projeto" > Propriedades do script > adicione TOKEN = (uma senha longa sua).
 * 3) Implantar > Nova implantação > App da Web: executar como "Eu", acesso "Qualquer pessoa".
 * 4) Copie a URL do app da Web e o token para Ajustes > Google Sheets, no app.
 */
function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var token = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!token || data.token !== token) return out_({ ok: false, error: 'token' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(data.tabs).forEach(function (name) {
    var rows = data.tabs[name];
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.clearContents();
    if (rows.length) sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
    sh.setFrozenRows(1);
  });
  var first = ss.getSheetByName('Sheet1') || ss.getSheetByName('Página1');
  if (first && ss.getSheets().length > 1 && first.getLastRow() === 0) ss.deleteSheet(first);
  return out_({ ok: true, at: new Date().toISOString() });
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
