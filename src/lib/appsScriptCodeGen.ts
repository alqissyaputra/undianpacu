export function generateRandomSyncSecretHex(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateGoogleAppsScriptCode(options: {
  spreadsheetId?: string;
  secretToken: string;
}): string {
  const safeSpreadsheetId = (options.spreadsheetId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const safeSecret = (options.secretToken || '').replace(/['"\\`\r\n]/g, '');

  return `/**
 * ============================================================================
 * GOOGLE APPS SCRIPT - DATABASE OTOMATIS UNDIAN PACU
 * ============================================================================
 * Cara pasang:
 * 1. Buka Google Spreadsheet Anda -> menu Ekstensi (Extensions) -> Apps Script
 * 2. Hapus semua kode bawaan, tempel seluruh kode ini, lalu klik Simpan (Ctrl+S)
 * 3. Klik Terapkan (Deploy) -> Deployment baru (New deployment)
 * 4. Jenis: Aplikasi web (Web app)
 *    - Jalankan sebagai: Saya (Me)
 *    - Yang memiliki akses: Siapa saja (Anyone)
 * 5. Klik Terapkan (Deploy), izinkan akses, lalu salin "URL Aplikasi web"
 *    (https://script.google.com/macros/s/.../exec) ke panel Admin Undian Pacu!
 * ============================================================================
 */

var SPREADSHEET_ID = '${safeSpreadsheetId}';
var SYNC_SECRET = '${safeSecret}';

var DATABASE_TABS = [
  'app_settings',
  'users',
  'jalur',
  'jalur_photos',
  'events',
  'rounds',
  'matches',
  'announcements',
  'articles',
  'suggestions',
  'predictions',
  'reward_redemptions',
  'audit_logs',
  '_overflow_blobs'
];

function getTargetSpreadsheet_() {
  if (SPREADSHEET_ID && SPREADSHEET_ID.length > 5) {
    return SpreadsheetApp.openById(SPREADSHEET_ID);
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

function isAuthorized_(secret) {
  if (!SYNC_SECRET) return true;
  var a = String(secret || '');
  var b = String(SYNC_SECRET || '');
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateSheet_(ss, name) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
  }
  return sh;
}

function writeSheetTable_(ss, name, headers, rows) {
  var sh = getOrCreateSheet_(ss, name);
  sh.clearContents();

  var safeHeaders = Array.isArray(headers) ? headers : [];
  var safeRows = Array.isArray(rows) ? rows : [];
  var allValues = [];

  if (safeHeaders.length > 0) {
    allValues.push(safeHeaders);
  }
  for (var i = 0; i < safeRows.length; i++) {
    var row = safeRows[i];
    var padded = [];
    for (var c = 0; c < safeHeaders.length; c++) {
      var val = row && c < row.length ? row[c] : '';
      padded.push(val === null || val === undefined ? '' : val);
    }
    allValues.push(padded);
  }

  if (allValues.length > 0 && allValues[0].length > 0) {
    sh.getRange(1, 1, allValues.length, allValues[0].length).setValues(allValues);
    sh.setFrozenRows(1);
  }
  return safeRows.length;
}

function readAllSheetTables_(ss) {
  var result = {};
  for (var i = 0; i < DATABASE_TABS.length; i++) {
    var tabName = DATABASE_TABS[i];
    var sh = ss.getSheetByName(tabName);
    if (!sh) {
      result[tabName] = [];
      continue;
    }
    var lastRow = sh.getLastRow();
    var lastCol = sh.getLastColumn();
    if (lastRow < 1 || lastCol < 1) {
      result[tabName] = [];
      continue;
    }
    result[tabName] = sh.getRange(1, 1, lastRow, lastCol).getValues();
  }
  return result;
}

function doGet(e) {
  return jsonOut_({
    ok: true,
    service: 'Undian Pacu Google Apps Script Database Bridge',
    spreadsheetBound: Boolean(getTargetSpreadsheet_()),
    timestamp: Date.now()
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(raw);

    if (!isAuthorized_(body.secret)) {
      return jsonOut_({ ok: false, error: 'Token rahasia Apps Script tidak cocok.' });
    }

    var ss = getTargetSpreadsheet_();
    if (!ss) {
      return jsonOut_({ ok: false, error: 'Spreadsheet tidak ditemukan. Isi SPREADSHEET_ID pada Code.gs.' });
    }

    var action = String(body.action || 'ping');

    if (action === 'ping') {
      var existingTabs = ss.getSheets().map(function (s) { return s.getName(); });
      return jsonOut_({
        ok: true,
        spreadsheetId: ss.getId(),
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        tabs: existingTabs,
        timestamp: Date.now()
      });
    }

    if (action === 'syncAll') {
      var tables = Array.isArray(body.tables) ? body.tables : [];
      var counts = {};
      for (var i = 0; i < tables.length; i++) {
        var tbl = tables[i];
        if (!tbl || !tbl.name) continue;
        counts[tbl.name] = writeSheetTable_(ss, tbl.name, tbl.headers, tbl.rows);
      }

      var statusSheet = ss.getSheetByName('_Panduan_AppsScript');
      if (statusSheet) {
        statusSheet.getRange('B2').setValue(new Date().toISOString());
      }

      SpreadsheetApp.flush();
      return jsonOut_({
        ok: true,
        syncedAt: Date.now(),
        spreadsheetId: ss.getId(),
        spreadsheetUrl: ss.getUrl(),
        counts: counts
      });
    }

    if (action === 'pullAll') {
      var sheetsData = readAllSheetTables_(ss);
      return jsonOut_({
        ok: true,
        pulledAt: Date.now(),
        spreadsheetId: ss.getId(),
        spreadsheetUrl: ss.getUrl(),
        sheets: sheetsData
      });
    }

    return jsonOut_({ ok: false, error: 'Aksi tidak dikenal: ' + action });
  } catch (err) {
    return jsonOut_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  } finally {
    lock.releaseLock();
  }
}
`;
}
