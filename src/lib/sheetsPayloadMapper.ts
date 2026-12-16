import {
  DEFAULT_LANDING_CONFIG,
  DEFAULT_PDF_WATERMARK_CONFIG,
  DEFAULT_PORTAL_SETTINGS,
  DEFAULT_SPONSOR_CONFIG,
  DEFAULT_THEME_CONFIG,
  type Announcement,
  type AnnouncementCategory,
  type Article,
  type AuditLog,
  type EventBookingSlot,
  type EventChampionEntry,
  type EventGalleryItem,
  type EventStatus,
  type Jalur,
  type JalurPhoto,
  type LandingConfig,
  type MatchType,
  type PacuEvent,
  type PacuMatch,
  type PacuRound,
  type PdfWatermarkConfig,
  type PortalSettingsConfig,
  type Prediction,
  type PredictionStatus,
  type RewardRedemption,
  type SponsorConfig,
  type Suggestion,
  type SuggestionStatus,
  type ThemeConfig,
  type TukangMember,
  type UserProfile,
  type WinnerSide,
} from '../types/models.ts';

export interface SheetDatabasePayload {
  version: number;
  users: UserProfile[];
  jalur: Jalur[];
  jalurPhotos: JalurPhoto[];
  events: PacuEvent[];
  rounds: PacuRound[];
  matches: PacuMatch[];
  announcements: Announcement[];
  suggestions: Suggestion[];
  articles: Article[];
  predictions: Prediction[];
  rewardRedemptions: RewardRedemption[];
  auditLogs: AuditLog[];
  appSettings: {
    landing: LandingConfig;
    watermark: PdfWatermarkConfig;
    sponsor: SponsorConfig;
    theme: ThemeConfig;
    portal: PortalSettingsConfig;
  };
}

export interface SheetTableData {
  name: string;
  headers: string[];
  rows: Array<Array<string | number | boolean>>;
}

export const DATABASE_SHEET_TABS = [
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
] as const;

export const OVERFLOW_SHEET_TAB = '_overflow_blobs';
export const GUIDE_SHEET_TAB = '_Panduan_AppsScript';

const CELL_CHUNK_LIMIT = 45000;
const OVF_PREFIX = '__OVF__:';

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toNumOrNull(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return Math.round(val);
  if (typeof val === 'string' && val.trim()) {
    const n = Number(val);
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }
  return null;
}

function toInt(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val);
  if (typeof val === 'string' && val.trim()) {
    const n = Number(val);
    if (Number.isFinite(n)) return Math.round(n);
  }
  return fallback;
}

function toBool(val: unknown, fallback = false): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower === 'true' || lower === '1' || lower === 'ya') return true;
    if (lower === 'false' || lower === '0' || lower === 'tidak') return false;
  }
  return fallback;
}

function sanitizeSheetText(raw: unknown): string {
  const s = String(raw ?? '');
  // Strip NUL bytes; prefix leading spreadsheet formula characters safely if needed is avoided for lossless JSON,
  // instead preserve exact strings except NUL.
  return s.replace(/\0/g, '');
}

function encodeCell(
  raw: unknown,
  keyPrefix: string,
  overflowRows: Array<Array<string | number | boolean>>
): string | number | boolean {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (typeof raw === 'boolean') return raw;
  const text = sanitizeSheetText(raw);
  if (text.length <= CELL_CHUNK_LIMIT) {
    return text;
  }
  const chunkKey = keyPrefix;
  let partIdx = 0;
  for (let i = 0; i < text.length; i += CELL_CHUNK_LIMIT) {
    overflowRows.push([chunkKey, partIdx, text.slice(i, i + CELL_CHUNK_LIMIT)]);
    partIdx += 1;
  }
  return `${OVF_PREFIX}${chunkKey}`;
}

export function buildSheetTablesFromPayload(payload: SheetDatabasePayload): {
  tables: SheetTableData[];
  counts: Record<string, number>;
} {
  const overflowRows: Array<Array<string | number | boolean>> = [];

  const settingsEntries: Array<[string, unknown]> = [
    ['landing', payload.appSettings?.landing || DEFAULT_LANDING_CONFIG],
    ['watermark', payload.appSettings?.watermark || DEFAULT_PDF_WATERMARK_CONFIG],
    ['sponsor', payload.appSettings?.sponsor || DEFAULT_SPONSOR_CONFIG],
    ['theme', payload.appSettings?.theme || DEFAULT_THEME_CONFIG],
    ['portal', payload.appSettings?.portal || DEFAULT_PORTAL_SETTINGS],
  ];

  const appSettingsRows = settingsEntries.map(([key, obj]) => [
    key,
    toInt(payload.version, 1),
    toNumOrNull((obj as { updatedAt?: number | null } | null)?.updatedAt) ?? Date.now(),
    encodeCell(JSON.stringify(obj), `cfg_${key}`, overflowRows),
  ]);

  const userRows = (payload.users || []).map((u, idx) => [
    u.uid,
    u.displayName,
    u.email,
    encodeCell(u.photoURL || '', `usr_${idx}_photo`, overflowRows),
    u.department || '',
    u.phone || '',
    u.role,
    u.status,
    u.approvalStatus,
    toInt(u.points, 0),
    encodeCell(JSON.stringify(u.badges || []), `usr_${idx}_badges`, overflowRows),
    u.passwordResetRequestedAt ?? '',
    u.createdAt ?? '',
    u.updatedAt ?? '',
  ]);

  const jalurRows = (payload.jalur || []).map((j, idx) => [
    j.id,
    j.namaJalur,
    j.desaAsal,
    j.kecamatanAsal,
    j.kabupatenAsal,
    j.alamatSingkat || '',
    encodeCell(j.fotoUrl || '', `jlr_${idx}_foto`, overflowRows),
    encodeCell(JSON.stringify(j.daftarTukang || []), `jlr_${idx}_tukang`, overflowRows),
    toInt(j.totalPoints, 0),
    toInt(j.totalWins, 0),
    toInt(j.totalEvents, 0),
    j.createdBy || '',
    j.createdAt ?? '',
    j.updatedAt ?? '',
  ]);

  const photoRows = (payload.jalurPhotos || []).map((p, idx) => [
    p.id,
    p.jalurId,
    encodeCell(p.imageUrl || '', `pho_${idx}_img`, overflowRows),
    p.caption || '',
    p.uploadedBy || '',
    p.uploadedByName || '',
    p.approvalStatus || 'approved',
    p.createdAt ?? '',
  ]);

  const eventRows = (payload.events || []).map((ev, idx) => [
    ev.id,
    ev.namaIven,
    ev.lokasi,
    ev.tanggalMulai,
    ev.tanggalSelesai || ev.tanggalMulai,
    encodeCell(ev.fotoUrl || '', `evt_${idx}_foto`, overflowRows),
    encodeCell(ev.description || '', `evt_${idx}_desc`, overflowRows),
    toInt(ev.estimatedJalurCount, 0),
    encodeCell(JSON.stringify(ev.bookingSlots || []), `evt_${idx}_slots`, overflowRows),
    encodeCell(JSON.stringify(ev.eventGallery || []), `evt_${idx}_gal`, overflowRows),
    encodeCell(JSON.stringify(ev.champions || []), `evt_${idx}_champ`, overflowRows),
    ev.streamUrl || '',
    toInt(ev.winPoints, 10),
    ev.status || 'Akan Datang',
    toInt(ev.currentRound, 1),
    encodeCell(JSON.stringify(ev.participantIds || []), `evt_${idx}_part`, overflowRows),
    ev.championJalurId || '',
    ev.championJalurName || '',
    Boolean(ev.predictionsClosed),
    ev.predictionsCloseAt ?? '',
    ev.createdBy || '',
    ev.createdAt ?? '',
    ev.updatedAt ?? '',
  ]);

  const roundRows = (payload.rounds || []).map((r) => [
    r.id,
    r.eventId,
    toInt(r.dayNumber, 1),
    toInt(r.roundNumber, 1),
    r.roundName,
    toInt(r.targetJalurCount, 0),
    r.createdAt ?? '',
    r.updatedAt ?? '',
  ]);

  const matchRows = (payload.matches || []).map((m) => [
    m.id,
    m.eventId,
    m.roundId,
    toInt(m.roundNumber, 1),
    toInt(m.matchOrder, 1),
    m.jalurKiriId || '',
    m.jalurKiriName || '',
    m.jalurKiriAsal || '',
    m.jalurKananId || '',
    m.jalurKananName || '',
    m.jalurKananAsal || '',
    Boolean(m.isBay),
    Boolean(m.isRacing),
    m.matchType || 'regular',
    m.winnerSide || 'none',
    m.winnerJalurId || '',
    m.winnerJalurName || '',
    m.keterangan || '',
    m.createdAt ?? '',
    m.updatedAt ?? '',
  ]);

  const announcementRows = (payload.announcements || []).map((a) => [
    a.id,
    a.title,
    a.content,
    a.category || 'Umum',
    a.authorId || '',
    a.authorName || 'Panitia',
    a.published !== false,
    a.createdAt ?? '',
    a.updatedAt ?? '',
  ]);

  const articleRows = (payload.articles || []).map((art, idx) => [
    art.id,
    art.title,
    art.category || 'Berita',
    art.summary || '',
    encodeCell(art.content || '', `art_${idx}_content`, overflowRows),
    encodeCell(art.imageUrl || '', `art_${idx}_img`, overflowRows),
    art.authorId || '',
    art.authorName || 'Redaksi',
    art.published !== false,
    art.createdAt ?? '',
    art.updatedAt ?? '',
  ]);

  const suggestionRows = (payload.suggestions || []).map((s) => [
    s.id,
    s.userId || '',
    s.userName || '',
    s.userEmail || '',
    s.subject || '',
    s.message || '',
    s.status || 'Baru',
    s.createdAt ?? '',
    s.updatedAt ?? '',
  ]);

  const predictionRows = (payload.predictions || []).map((pr) => [
    pr.id,
    pr.userId,
    pr.userName,
    pr.eventId,
    pr.matchId,
    pr.predictedJalurId,
    pr.predictedJalurName,
    pr.status || 'pending',
    toInt(pr.pointsAwarded, 0),
    pr.createdAt ?? '',
    pr.updatedAt ?? '',
  ]);

  const redemptionRows = (payload.rewardRedemptions || []).map((rr) => [
    rr.id,
    rr.userId,
    rr.userName,
    rr.rewardId,
    rr.rewardTitle,
    toInt(rr.costPoints, 0),
    rr.status || 'Diproses Panitia',
    rr.createdAt ?? '',
  ]);

  const auditRows = (payload.auditLogs || []).map((l) => [
    l.id,
    l.actorId || '',
    l.actorName || '',
    l.action || '',
    l.targetId || '',
    l.targetLabel || '',
    l.details || '',
    l.createdAt ?? '',
  ]);

  const tables: SheetTableData[] = [
    {
      name: 'app_settings',
      headers: ['settingKey', 'version', 'updatedAt', 'payloadJson'],
      rows: appSettingsRows,
    },
    {
      name: 'users',
      headers: [
        'uid',
        'displayName',
        'email',
        'photoURL',
        'department',
        'phone',
        'role',
        'status',
        'approvalStatus',
        'points',
        'badgesJson',
        'passwordResetRequestedAt',
        'createdAt',
        'updatedAt',
      ],
      rows: userRows,
    },
    {
      name: 'jalur',
      headers: [
        'id',
        'namaJalur',
        'desaAsal',
        'kecamatanAsal',
        'kabupatenAsal',
        'alamatSingkat',
        'fotoUrl',
        'daftarTukangJson',
        'totalPoints',
        'totalWins',
        'totalEvents',
        'createdBy',
        'createdAt',
        'updatedAt',
      ],
      rows: jalurRows,
    },
    {
      name: 'jalur_photos',
      headers: [
        'id',
        'jalurId',
        'imageUrl',
        'caption',
        'uploadedBy',
        'uploadedByName',
        'approvalStatus',
        'createdAt',
      ],
      rows: photoRows,
    },
    {
      name: 'events',
      headers: [
        'id',
        'namaIven',
        'lokasi',
        'tanggalMulai',
        'tanggalSelesai',
        'fotoUrl',
        'description',
        'estimatedJalurCount',
        'bookingSlotsJson',
        'eventGalleryJson',
        'championsJson',
        'streamUrl',
        'winPoints',
        'status',
        'currentRound',
        'participantIdsJson',
        'championJalurId',
        'championJalurName',
        'predictionsClosed',
        'predictionsCloseAt',
        'createdBy',
        'createdAt',
        'updatedAt',
      ],
      rows: eventRows,
    },
    {
      name: 'rounds',
      headers: [
        'id',
        'eventId',
        'dayNumber',
        'roundNumber',
        'roundName',
        'targetJalurCount',
        'createdAt',
        'updatedAt',
      ],
      rows: roundRows,
    },
    {
      name: 'matches',
      headers: [
        'id',
        'eventId',
        'roundId',
        'roundNumber',
        'matchOrder',
        'jalurKiriId',
        'jalurKiriName',
        'jalurKiriAsal',
        'jalurKananId',
        'jalurKananName',
        'jalurKananAsal',
        'isBay',
        'isRacing',
        'matchType',
        'winnerSide',
        'winnerJalurId',
        'winnerJalurName',
        'keterangan',
        'createdAt',
        'updatedAt',
      ],
      rows: matchRows,
    },
    {
      name: 'announcements',
      headers: [
        'id',
        'title',
        'content',
        'category',
        'authorId',
        'authorName',
        'published',
        'createdAt',
        'updatedAt',
      ],
      rows: announcementRows,
    },
    {
      name: 'articles',
      headers: [
        'id',
        'title',
        'category',
        'summary',
        'content',
        'imageUrl',
        'authorId',
        'authorName',
        'published',
        'createdAt',
        'updatedAt',
      ],
      rows: articleRows,
    },
    {
      name: 'suggestions',
      headers: [
        'id',
        'userId',
        'userName',
        'userEmail',
        'subject',
        'message',
        'status',
        'createdAt',
        'updatedAt',
      ],
      rows: suggestionRows,
    },
    {
      name: 'predictions',
      headers: [
        'id',
        'userId',
        'userName',
        'eventId',
        'matchId',
        'predictedJalurId',
        'predictedJalurName',
        'status',
        'pointsAwarded',
        'createdAt',
        'updatedAt',
      ],
      rows: predictionRows,
    },
    {
      name: 'reward_redemptions',
      headers: [
        'id',
        'userId',
        'userName',
        'rewardId',
        'rewardTitle',
        'costPoints',
        'status',
        'createdAt',
      ],
      rows: redemptionRows,
    },
    {
      name: 'audit_logs',
      headers: [
        'id',
        'actorId',
        'actorName',
        'action',
        'targetId',
        'targetLabel',
        'details',
        'createdAt',
      ],
      rows: auditRows,
    },
    {
      name: OVERFLOW_SHEET_TAB,
      headers: ['chunkKey', 'partIndex', 'chunkData'],
      rows: overflowRows,
    },
  ];

  const counts: Record<string, number> = {
    appSettings: appSettingsRows.length,
    users: userRows.length,
    jalur: jalurRows.length,
    jalurPhotos: photoRows.length,
    events: eventRows.length,
    rounds: roundRows.length,
    matches: matchRows.length,
    announcements: announcementRows.length,
    articles: articleRows.length,
    suggestions: suggestionRows.length,
    predictions: predictionRows.length,
    rewardRedemptions: redemptionRows.length,
    auditLogs: auditRows.length,
  };

  return { tables, counts };
}

function sheetToObjects(
  grid: unknown[][] | undefined,
  overflowMap: Map<string, string>
): Array<Record<string, unknown>> {
  if (!Array.isArray(grid) || grid.length < 2) return [];
  const headers = (grid[0] || []).map((h) => String(h ?? '').trim());
  const out: Array<Record<string, unknown>> = [];

  for (let r = 1; r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    const obj: Record<string, unknown> = {};
    let hasValue = false;
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      if (!key) continue;
      let cell = row[c];
      if (typeof cell === 'string' && cell.startsWith(OVF_PREFIX)) {
        const ovfKey = cell.slice(OVF_PREFIX.length);
        cell = overflowMap.get(ovfKey) ?? '';
      }
      if (cell !== undefined && cell !== null && String(cell) !== '') {
        hasValue = true;
      }
      obj[key] = cell ?? '';
    }
    if (hasValue) out.push(obj);
  }
  return out;
}

export function parsePayloadFromSheetTables(
  sheetsMap: Record<string, unknown[][]>
): SheetDatabasePayload {
  const overflowMap = new Map<string, string>();
  const ovfGrid = sheetsMap[OVERFLOW_SHEET_TAB];
  if (Array.isArray(ovfGrid) && ovfGrid.length > 1) {
    const byKey = new Map<string, Array<{ part: number; data: string }>>();
    for (let i = 1; i < ovfGrid.length; i++) {
      const row = ovfGrid[i];
      if (!Array.isArray(row)) continue;
      const key = String(row[0] || '');
      if (!key) continue;
      const part = toInt(row[1], 0);
      const data = String(row[2] || '');
      const list = byKey.get(key) || [];
      list.push({ part, data });
      byKey.set(key, list);
    }
    for (const [k, parts] of byKey.entries()) {
      parts.sort((a, b) => a.part - b.part);
      overflowMap.set(k, parts.map((p) => p.data).join(''));
    }
  }

  let version = 1;
  const settingsRaw = sheetToObjects(sheetsMap['app_settings'], overflowMap);
  const settingsMap = new Map<string, Record<string, unknown>>();
  for (const row of settingsRaw) {
    const key = String(row.settingKey || '').trim();
    if (!key) continue;
    version = Math.max(version, toInt(row.version, 1));
    settingsMap.set(key, safeJsonParse<Record<string, unknown>>(row.payloadJson, {}));
  }

  const users: UserProfile[] = sheetToObjects(sheetsMap['users'], overflowMap)
    .map((r) => ({
      uid: String(r.uid || '').trim(),
      displayName: String(r.displayName || 'Pengguna'),
      email: String(r.email || ''),
      photoURL: String(r.photoURL || ''),
      department: String(r.department || ''),
      phone: String(r.phone || ''),
      role: (r.role === 'admin' ? 'admin' : 'user') as UserProfile['role'],
      status: (r.status === 'suspended' ? 'suspended' : 'active') as UserProfile['status'],
      approvalStatus: (
        r.approvalStatus === 'approved' || r.approvalStatus === 'rejected'
          ? r.approvalStatus
          : 'pending'
      ) as UserProfile['approvalStatus'],
      points: toInt(r.points, 0),
      badges: safeJsonParse<string[]>(r.badgesJson, []),
      passwordResetRequestedAt: toNumOrNull(r.passwordResetRequestedAt),
      createdAt: toNumOrNull(r.createdAt),
      updatedAt: toNumOrNull(r.updatedAt),
    }))
    .filter((u) => Boolean(u.uid));

  const jalur: Jalur[] = sheetToObjects(sheetsMap['jalur'], overflowMap)
    .map((r) => ({
      id: String(r.id || '').trim(),
      namaJalur: String(r.namaJalur || ''),
      desaAsal: String(r.desaAsal || ''),
      kecamatanAsal: String(r.kecamatanAsal || ''),
      kabupatenAsal: String(r.kabupatenAsal || ''),
      alamatSingkat: String(r.alamatSingkat || ''),
      fotoUrl: String(r.fotoUrl || ''),
      daftarTukang: safeJsonParse<TukangMember[]>(r.daftarTukangJson, []),
      totalPoints: toInt(r.totalPoints, 0),
      totalWins: toInt(r.totalWins, 0),
      totalEvents: toInt(r.totalEvents, 0),
      createdBy: String(r.createdBy || ''),
      createdAt: toNumOrNull(r.createdAt),
      updatedAt: toNumOrNull(r.updatedAt),
    }))
    .filter((j) => Boolean(j.id));

  const jalurPhotos: JalurPhoto[] = sheetToObjects(sheetsMap['jalur_photos'], overflowMap)
    .map((r) => ({
      id: String(r.id || '').trim(),
      jalurId: String(r.jalurId || '').trim(),
      imageUrl: String(r.imageUrl || ''),
      caption: String(r.caption || ''),
      uploadedBy: String(r.uploadedBy || ''),
      uploadedByName: String(r.uploadedByName || ''),
      approvalStatus: (
        r.approvalStatus === 'pending' || r.approvalStatus === 'rejected'
          ? r.approvalStatus
          : 'approved'
      ) as JalurPhoto['approvalStatus'],
      createdAt: toNumOrNull(r.createdAt),
    }))
    .filter((p) => Boolean(p.id && p.jalurId));

  const events: PacuEvent[] = sheetToObjects(sheetsMap['events'], overflowMap)
    .map((r) => ({
      id: String(r.id || '').trim(),
      namaIven: String(r.namaIven || ''),
      lokasi: String(r.lokasi || ''),
      tanggalMulai: String(r.tanggalMulai || ''),
      tanggalSelesai: String(r.tanggalSelesai || r.tanggalMulai || ''),
      fotoUrl: String(r.fotoUrl || ''),
      description: String(r.description || ''),
      estimatedJalurCount: toInt(r.estimatedJalurCount, 0),
      bookingSlots: safeJsonParse<EventBookingSlot[]>(r.bookingSlotsJson, []),
      eventGallery: safeJsonParse<EventGalleryItem[]>(r.eventGalleryJson, []),
      champions: safeJsonParse<EventChampionEntry[]>(r.championsJson, []),
      streamUrl: String(r.streamUrl || ''),
      winPoints: toInt(r.winPoints, 10),
      status: (['Akan Datang', 'Berlangsung', 'Selesai'].includes(String(r.status))
        ? r.status
        : 'Akan Datang') as EventStatus,
      currentRound: toInt(r.currentRound, 1),
      participantIds: safeJsonParse<string[]>(r.participantIdsJson, []),
      championJalurId: String(r.championJalurId || ''),
      championJalurName: String(r.championJalurName || ''),
      predictionsClosed: toBool(r.predictionsClosed, false),
      predictionsCloseAt: toNumOrNull(r.predictionsCloseAt),
      createdBy: String(r.createdBy || ''),
      createdAt: toNumOrNull(r.createdAt),
      updatedAt: toNumOrNull(r.updatedAt),
    }))
    .filter((ev) => Boolean(ev.id));

  const rounds: PacuRound[] = sheetToObjects(sheetsMap['rounds'], overflowMap)
    .map((r) => ({
      id: String(r.id || '').trim(),
      eventId: String(r.eventId || '').trim(),
      dayNumber: toInt(r.dayNumber, 1),
      roundNumber: toInt(r.roundNumber, 1),
      roundName: String(r.roundName || ''),
      targetJalurCount: toInt(r.targetJalurCount, 0),
      createdAt: toNumOrNull(r.createdAt),
      updatedAt: toNumOrNull(r.updatedAt),
    }))
    .filter((rnd) => Boolean(rnd.id && rnd.eventId));

  const matches: PacuMatch[] = sheetToObjects(sheetsMap['matches'], overflowMap)
    .map((r) => ({
      id: String(r.id || '').trim(),
      eventId: String(r.eventId || '').trim(),
      roundId: String(r.roundId || '').trim(),
      roundNumber: toInt(r.roundNumber, 1),
      matchOrder: toInt(r.matchOrder, 1),
      jalurKiriId: String(r.jalurKiriId || ''),
      jalurKiriName: String(r.jalurKiriName || ''),
      jalurKiriAsal: String(r.jalurKiriAsal || ''),
      jalurKananId: String(r.jalurKananId || ''),
      jalurKananName: String(r.jalurKananName || ''),
      jalurKananAsal: String(r.jalurKananAsal || ''),
      isBay: toBool(r.isBay, false),
      isRacing: toBool(r.isRacing, false),
      matchType: ([
        'regular',
        'final_segitiga',
        'perebutan_juara_2',
        'perebutan_juara_3_4',
        'perebutan_juara_3_4_cabut_undi',
      ].includes(String(r.matchType))
        ? r.matchType
        : 'regular') as MatchType,
      winnerSide: (['kiri', 'kanan', 'bay', 'none'].includes(String(r.winnerSide))
        ? r.winnerSide
        : 'none') as WinnerSide,
      winnerJalurId: String(r.winnerJalurId || ''),
      winnerJalurName: String(r.winnerJalurName || ''),
      keterangan: String(r.keterangan || ''),
      createdAt: toNumOrNull(r.createdAt),
      updatedAt: toNumOrNull(r.updatedAt),
    }))
    .filter((m) => Boolean(m.id && m.eventId && m.roundId));

  const announcements: Announcement[] = sheetToObjects(sheetsMap['announcements'], overflowMap)
    .map((r) => ({
      id: String(r.id || '').trim(),
      title: String(r.title || ''),
      content: String(r.content || ''),
      category: (['Umum', 'Keamanan', 'Pemeliharaan', 'Kebijakan'].includes(String(r.category))
        ? r.category
        : 'Umum') as AnnouncementCategory,
      authorId: String(r.authorId || ''),
      authorName: String(r.authorName || ''),
      published: toBool(r.published, true),
      createdAt: toNumOrNull(r.createdAt),
      updatedAt: toNumOrNull(r.updatedAt),
    }))
    .filter((a) => Boolean(a.id));

  const articles: Article[] = sheetToObjects(sheetsMap['articles'], overflowMap)
    .map((r) => ({
      id: String(r.id || '').trim(),
      title: String(r.title || ''),
      category: String(r.category || 'Berita'),
      summary: String(r.summary || ''),
      content: String(r.content || ''),
      imageUrl: String(r.imageUrl || ''),
      authorId: String(r.authorId || ''),
      authorName: String(r.authorName || ''),
      published: toBool(r.published, true),
      createdAt: toNumOrNull(r.createdAt),
      updatedAt: toNumOrNull(r.updatedAt),
    }))
    .filter((art) => Boolean(art.id));

  const suggestions: Suggestion[] = sheetToObjects(sheetsMap['suggestions'], overflowMap)
    .map((r) => ({
      id: String(r.id || '').trim(),
      userId: String(r.userId || ''),
      userName: String(r.userName || 'Pengguna'),
      userEmail: String(r.userEmail || ''),
      subject: String(r.subject || ''),
      message: String(r.message || ''),
      status: (['Baru', 'Dibaca', 'Selesai'].includes(String(r.status))
        ? r.status
        : 'Baru') as SuggestionStatus,
      createdAt: toNumOrNull(r.createdAt),
      updatedAt: toNumOrNull(r.updatedAt),
    }))
    .filter((s) => Boolean(s.id));

  const predictions: Prediction[] = sheetToObjects(sheetsMap['predictions'], overflowMap)
    .map((r) => ({
      id: String(r.id || '').trim(),
      userId: String(r.userId || '').trim(),
      userName: String(r.userName || 'Pengguna'),
      eventId: String(r.eventId || '').trim(),
      matchId: String(r.matchId || '').trim(),
      predictedJalurId: String(r.predictedJalurId || '').trim(),
      predictedJalurName: String(r.predictedJalurName || ''),
      status: (['pending', 'won', 'lost'].includes(String(r.status))
        ? r.status
        : 'pending') as PredictionStatus,
      pointsAwarded: toInt(r.pointsAwarded, 0),
      createdAt: toNumOrNull(r.createdAt),
      updatedAt: toNumOrNull(r.updatedAt),
    }))
    .filter((p) => Boolean(p.id && p.userId));

  const rewardRedemptions: RewardRedemption[] = sheetToObjects(
    sheetsMap['reward_redemptions'],
    overflowMap
  )
    .map((r) => ({
      id: String(r.id || '').trim(),
      userId: String(r.userId || '').trim(),
      userName: String(r.userName || 'Pengguna'),
      rewardId: String(r.rewardId || ''),
      rewardTitle: String(r.rewardTitle || ''),
      costPoints: toInt(r.costPoints, 0),
      status: String(r.status || 'Diproses Panitia'),
      createdAt: toNumOrNull(r.createdAt),
    }))
    .filter((rr) => Boolean(rr.id && rr.userId));

  const auditLogs: AuditLog[] = sheetToObjects(sheetsMap['audit_logs'], overflowMap)
    .map((r) => ({
      id: String(r.id || '').trim(),
      actorId: String(r.actorId || ''),
      actorName: String(r.actorName || ''),
      action: String(r.action || ''),
      targetId: String(r.targetId || ''),
      targetLabel: String(r.targetLabel || ''),
      details: String(r.details || ''),
      createdAt: toNumOrNull(r.createdAt),
    }))
    .filter((l) => Boolean(l.id));

  return {
    version,
    users,
    jalur,
    jalurPhotos,
    events,
    rounds,
    matches,
    announcements,
    suggestions,
    articles,
    predictions,
    rewardRedemptions,
    auditLogs,
    appSettings: {
      landing: {
        ...DEFAULT_LANDING_CONFIG,
        ...((settingsMap.get('landing') as unknown as Partial<LandingConfig>) || {}),
      },
      watermark: {
        ...DEFAULT_PDF_WATERMARK_CONFIG,
        ...((settingsMap.get('watermark') as unknown as Partial<PdfWatermarkConfig>) || {}),
      },
      sponsor: {
        ...DEFAULT_SPONSOR_CONFIG,
        ...((settingsMap.get('sponsor') as unknown as Partial<SponsorConfig>) || {}),
      },
      theme: {
        ...DEFAULT_THEME_CONFIG,
        ...((settingsMap.get('theme') as unknown as Partial<ThemeConfig>) || {}),
      },
      portal: {
        ...DEFAULT_PORTAL_SETTINGS,
        ...((settingsMap.get('portal') as unknown as Partial<PortalSettingsConfig>) || {}),
      },
    },
  };
}
