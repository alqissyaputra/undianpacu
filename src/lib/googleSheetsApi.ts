import {
  buildSheetTablesFromPayload,
  DATABASE_SHEET_TABS,
  GUIDE_SHEET_TAB,
  OVERFLOW_SHEET_TAB,
  parsePayloadFromSheetTables,
  type SheetDatabasePayload,
  type SheetTableData,
} from './sheetsPayloadMapper.ts';

export const DEFAULT_DATABASE_SPREADSHEET_ID = '1o02Vjnx8K1-5VEMj8BFCWIft-iNpVWexNg2nwQjEbkY';
export const DEFAULT_DATABASE_SPREADSHEET_URL = `https://docs.google.com/spreadsheets/d/${DEFAULT_DATABASE_SPREADSHEET_ID}/edit?usp=sharing`;
export const DEFAULT_APPS_SCRIPT_WEBHOOK_URL =
  'https://script.google.com/macros/s/AKfycbw3YLUeyiTRcE1Ge4JNr_Me43h89JAfpD8p9WHv6wTd4rgPws-8fR7uBtIitE8GkWPFlQ/exec';

export interface CreatedSpreadsheetResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  totalRowsWritten: number;
  counts: Record<string, number>;
}

export class GoogleSheetsAuthExpiredError extends Error {
  constructor(message = 'Izin akses Google Sheets sudah kedaluwarsa. Klik hubungkan akun Google kembali.') {
    super(message);
    this.name = 'GoogleSheetsAuthExpiredError';
  }
}

export function extractSpreadsheetIdFromInput(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,})/);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }
  const direct = trimmed.replace(/[^a-zA-Z0-9_-]/g, '');
  return direct.length >= 10 ? direct : '';
}

function buildGuideRows(): Array<Array<string | number | boolean>> {
  return [
    ['Status', 'Judul', 'Informasi Sinkronisasi Database Undian Pacu'],
    [
      'Aktif',
      'Database Google Sheet Otomatis',
      'Seluruh 13 tabel database Undian Pacu + _overflow_blobs terhubung langsung dan tersinkronisasi otomatis setiap ada perubahan data.',
    ],
  ];
}

const DATA_ONLY_TABS: string[] = [
  ...DATABASE_SHEET_TABS,
  OVERFLOW_SHEET_TAB,
];

const ALL_MANAGED_TABS: string[] = [
  GUIDE_SHEET_TAB,
  ...DATA_ONLY_TABS,
];

function toColumnLetter(colCount: number): string {
  let n = Math.max(1, colCount);
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function escapeSheetTitleForA1(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

function buildValueRangesForTables(
  tables: SheetTableData[],
  includeGuide = true
): Array<{
  range: string;
  majorDimension: 'ROWS';
  values: Array<Array<string | number | boolean>>;
}> {
  const ranges: Array<{
    range: string;
    majorDimension: 'ROWS';
    values: Array<Array<string | number | boolean>>;
  }> = [];

  if (includeGuide) {
    const guideRows = buildGuideRows();
    ranges.push({
      range: `${escapeSheetTitleForA1(GUIDE_SHEET_TAB)}!A1:C${guideRows.length}`,
      majorDimension: 'ROWS',
      values: guideRows,
    });
  }

  for (const tbl of tables) {
    const safeHeaders = tbl.headers.length > 0 ? tbl.headers : ['id'];
    const endCol = toColumnLetter(safeHeaders.length);
    const values: Array<Array<string | number | boolean>> = [safeHeaders];
    for (const row of tbl.rows) {
      const normalizedRow: Array<string | number | boolean> = [];
      for (let c = 0; c < safeHeaders.length; c += 1) {
        const cell = c < row.length ? row[c] : '';
        normalizedRow.push(cell === null || cell === undefined ? '' : cell);
      }
      values.push(normalizedRow);
    }
    ranges.push({
      range: `${escapeSheetTitleForA1(tbl.name)}!A1:${endCol}${values.length}`,
      majorDimension: 'ROWS',
      values,
    });
  }

  return ranges;
}

async function callGoogleSheetsApi<T>(
  accessToken: string,
  url: string,
  init: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new GoogleSheetsAuthExpiredError(
      'Sesi akses Google Sheets berakhir (401). Silakan klik Hubungkan Akun Google kembali.'
    );
  }

  const rawText = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    parsed = {};
  }

  if (!res.ok) {
    const googleErr =
      parsed.error && typeof parsed.error === 'object'
        ? (parsed.error as { message?: string; status?: string })
        : null;
    const msg =
      googleErr?.message ||
      `Google Sheets API gagal (${res.status}). Pastikan izin akses Google Sheets disetujui.`;
    throw new Error(msg);
  }

  return parsed as T;
}

async function writeValueRangesInChunks(
  accessToken: string,
  spreadsheetId: string,
  ranges: Array<{
    range: string;
    majorDimension: 'ROWS';
    values: Array<Array<string | number | boolean>>;
  }>
): Promise<void> {
  const MAX_CHUNK_BYTES = 1800000;
  let currentBatch: typeof ranges = [];
  let currentBytes = 0;

  const flushBatch = async () => {
    if (currentBatch.length === 0) return;
    await callGoogleSheetsApi(
      accessToken,
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: currentBatch,
        }),
      }
    );
    currentBatch = [];
    currentBytes = 0;
  };

  for (const item of ranges) {
    const itemSize = JSON.stringify(item).length;
    if (currentBatch.length > 0 && currentBytes + itemSize > MAX_CHUNK_BYTES) {
      await flushBatch();
    }
    currentBatch.push(item);
    currentBytes += itemSize;
  }

  await flushBatch();
}

export async function createAndPopulateDatabaseSpreadsheet(
  accessToken: string,
  payload: SheetDatabasePayload,
  title = 'Database Undian Pacu (Auto-Sync Apps Script)'
): Promise<CreatedSpreadsheetResult> {
  const { tables, counts } = buildSheetTablesFromPayload(payload);

  const created = await callGoogleSheetsApi<{
    spreadsheetId: string;
    spreadsheetUrl: string;
  }>(accessToken, 'https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: title.trim() || 'Database Undian Pacu (Auto-Sync Apps Script)',
        locale: 'id_ID',
      },
      sheets: ALL_MANAGED_TABS.map((tabName, index) => ({
        properties: {
          title: tabName,
          index,
          gridProperties: {
            frozenRowCount: 1,
          },
        },
      })),
    }),
  });

  const ranges = buildValueRangesForTables(tables);
  await writeValueRangesInChunks(accessToken, created.spreadsheetId, ranges);

  const totalRowsWritten = tables.reduce((sum, tbl) => sum + tbl.rows.length, 0);
  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    totalRowsWritten,
    counts,
  };
}

export async function overwriteExistingDatabaseSpreadsheet(
  accessToken: string,
  spreadsheetId: string,
  payload: SheetDatabasePayload
): Promise<CreatedSpreadsheetResult> {
  const cleanId = extractSpreadsheetIdFromInput(spreadsheetId);
  if (!cleanId) {
    throw new Error('ID Google Spreadsheet tidak valid.');
  }

  const meta = await callGoogleSheetsApi<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      cleanId
    )}?fields=spreadsheetId,spreadsheetUrl,sheets.properties.title`,
    { method: 'GET' }
  );

  const existingTitles = new Set<string>(
    (meta.sheets || [])
      .map((s) => s.properties?.title || '')
      .filter(Boolean)
  );

  const missingTabs = DATA_ONLY_TABS.filter((tab) => !existingTitles.has(tab));
  if (missingTabs.length > 0) {
    await callGoogleSheetsApi(
      accessToken,
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}:batchUpdate`,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTabs.map((tabName) => ({
            addSheet: {
              properties: {
                title: tabName,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          })),
        }),
      }
    );
  }

  const tabsToClear = DATA_ONLY_TABS.filter(
    (tab) => existingTitles.has(tab) || missingTabs.includes(tab)
  );
  if (tabsToClear.length > 0) {
    await callGoogleSheetsApi(
      accessToken,
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values:batchClear`,
      {
        method: 'POST',
        body: JSON.stringify({
          ranges: tabsToClear.map((tab) => escapeSheetTitleForA1(tab)),
        }),
      }
    );
  }

  const { tables, counts } = buildSheetTablesFromPayload(payload);
  const ranges = buildValueRangesForTables(tables, false);
  await writeValueRangesInChunks(accessToken, cleanId, ranges);

  const totalRowsWritten = tables.reduce((sum, tbl) => sum + tbl.rows.length, 0);
  return {
    spreadsheetId: cleanId,
    spreadsheetUrl:
      meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${cleanId}/edit`,
    totalRowsWritten,
    counts,
  };
}

export async function readDatabaseFromSpreadsheet(
  accessToken: string,
  spreadsheetId: string
): Promise<SheetDatabasePayload> {
  const cleanId = extractSpreadsheetIdFromInput(spreadsheetId);
  if (!cleanId) {
    throw new Error('ID Google Spreadsheet tidak valid.');
  }

  const meta = await callGoogleSheetsApi<{
    spreadsheetId: string;
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      cleanId
    )}?fields=spreadsheetId,sheets.properties.title`,
    { method: 'GET' }
  );

  const existingTitles = new Set<string>(
    (meta.sheets || [])
      .map((s) => s.properties?.title || '')
      .filter(Boolean)
  );

  const tabsToRead = DATA_ONLY_TABS.filter((t) => existingTitles.has(t));
  const sheetMap: Record<string, unknown[][]> = {};
  if (tabsToRead.length === 0) {
    return parsePayloadFromSheetTables(sheetMap);
  }

  const rangeParams = tabsToRead
    .map((t) => `ranges=${encodeURIComponent(escapeSheetTitleForA1(t))}`)
    .join('&');

  const batchRes = await callGoogleSheetsApi<{
    valueRanges?: Array<{ range?: string; values?: unknown[][] }>;
  }>(
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      cleanId
    )}/values:batchGet?${rangeParams}&valueRenderOption=UNFORMATTED_VALUE`,
    { method: 'GET' }
  );

  const valueRanges = batchRes.valueRanges || [];
  for (let i = 0; i < tabsToRead.length; i += 1) {
    const tabName = tabsToRead[i];
    const vr = valueRanges[i];
    sheetMap[tabName] = Array.isArray(vr?.values) ? vr.values : [];
  }

  return parsePayloadFromSheetTables(sheetMap);
}
