import {
  AccountStatus,
  Announcement,
  AnnouncementCategory,
  ApprovalStatus,
  AuditLog,
  EventStatus,
  Jalur,
  JalurPhoto,
  LandingConfig,
  PacuEvent,
  PacuMatch,
  PacuRound,
  PdfWatermarkConfig,
  UserProfile,
  UserRole,
} from '../types/models';

// In-memory session token (never persisted to localStorage or sessionStorage)
let inMemoryToken: string | null = null;
let onMutateHook: ((version?: number) => void) | null = null;

export function setApiSessionToken(token: string | null): void {
  inMemoryToken = token;
}

export function getApiSessionToken(): string | null {
  return inMemoryToken;
}

export function registerApiMutateHook(hook: ((version?: number) => void) | null): void {
  onMutateHook = hook;
}

function resolveApiUrl(url: string): string {
  if (!url.startsWith('/api/')) return url;
  const base = import.meta.env.BASE_URL || './';
  if (base === '/' || base === './') {
    return url;
  }
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${url.slice(1)}`;
}

async function apiRequest<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    auth?: boolean;
    notifyMutation?: boolean;
  } = {}
): Promise<T> {
  const { method = 'GET', body, auth = true, notifyMutation = false } = options;
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth && inMemoryToken) {
    headers['Authorization'] = `Bearer ${inMemoryToken}`;
  }

  const res = await fetch(resolveApiUrl(url), {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = (
    contentType.includes('application/json')
      ? await res.json().catch(() => ({}))
      : {}
  ) as T & { error?: string; version?: number };
  if (!res.ok) {
    if (res.status === 404 && !contentType.includes('application/json')) {
      throw new Error(
        'Layanan backend API tidak ditemukan pada hosting statis ini. Jalankan server Node.js untuk login dan penyimpanan data.'
      );
    }
    throw new Error(data.error || `Permintaan gagal (${res.status}).`);
  }

  if (notifyMutation && onMutateHook) {
    onMutateHook(data.version);
  }
  return data;
}

// --- Auth & Admin Bootstrap ---

export interface AdminStatusResponse {
  adminEmail: string;
  needsBootstrap: boolean;
  envOverrideActive: boolean;
}

export interface AuthSessionResponse {
  token: string;
  user: UserProfile;
  version: number;
}

export function fetchPublicLandingConfig(): Promise<{ version: number; landingConfig: LandingConfig }> {
  return apiRequest<{ version: number; landingConfig: LandingConfig }>('/api/public/landing', {
    auth: false,
  });
}

export function fetchAdminAuthStatus(): Promise<AdminStatusResponse> {
  return apiRequest<AdminStatusResponse>('/api/auth/admin-status', { auth: false });
}

export function bootstrapAdminPassword(email: string, password: string): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/auth/admin-bootstrap', {
    method: 'POST',
    body: { email, password },
    auth: false,
  });
}

export function loginWithCredentials(email: string, password: string): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/auth/login', {
    method: 'POST',
    body: { email, password },
    auth: false,
  });
}

export function registerUserAccount(
  displayName: string,
  email: string,
  password: string
): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/auth/register', {
    method: 'POST',
    body: { displayName, email, password },
    auth: false,
  });
}

export function fetchSyncState(): Promise<{ user: UserProfile; version: number }> {
  return apiRequest<{ user: UserProfile; version: number }>('/api/sync');
}

export function updateOwnProfile(input: {
  displayName: string;
  department: string;
  phone: string;
}): Promise<{ user: UserProfile; version: number }> {
  return apiRequest('/api/profile', {
    method: 'PATCH',
    body: input,
    notifyMutation: true,
  });
}

export async function changeOwnPassword(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; token?: string; version: number }> {
  const res = await apiRequest<{ ok: boolean; token?: string; version: number }>(
    '/api/auth/change-password',
    {
      method: 'POST',
      body: { currentPassword, newPassword },
    }
  );
  if (res.token) {
    setApiSessionToken(res.token);
  }
  return res;
}

export function requestUserPasswordReset(
  email: string
): Promise<{ ok: boolean; message: string }> {
  return apiRequest<{ ok: boolean; message: string }>('/api/auth/request-password-reset', {
    method: 'POST',
    body: { email },
    auth: false,
  });
}

// --- Portal Read Endpoints ---

export interface PortalDataResponse {
  version: number;
  events: PacuEvent[];
  jalur: Jalur[];
  jalurPhotos: JalurPhoto[];
  announcements: Announcement[];
}

export function fetchPortalData(): Promise<PortalDataResponse> {
  return apiRequest<PortalDataResponse>('/api/portal-data');
}

export function fetchEventDraw(
  eventId: string
): Promise<{
  version: number;
  rounds: PacuRound[];
  matches: PacuMatch[];
  pdfWatermarkConfig: PdfWatermarkConfig;
}> {
  return apiRequest(`/api/events/${encodeURIComponent(eventId)}/draw`);
}

export function fetchPdfWatermarkConfig(): Promise<{
  version: number;
  pdfWatermarkConfig: PdfWatermarkConfig;
}> {
  return apiRequest('/api/watermark');
}

export function fetchJalurMatches(
  jalurId: string
): Promise<{ version: number; matches: PacuMatch[] }> {
  return apiRequest(`/api/jalur/${encodeURIComponent(jalurId)}/matches`);
}

export interface HeadToHeadMatchRecord extends PacuMatch {
  eventName: string;
  eventStatus: EventStatus;
  eventLokasi: string;
  eventTanggal: string;
  winPoints: number;
  dayNumber: number;
  roundName: string;
}

export interface HeadToHeadResponse {
  version: number;
  jalurA: Jalur;
  jalurB: Jalur;
  summary: {
    totalMeetings: number;
    aWins: number;
    bWins: number;
    pendingCount: number;
  };
  matches: HeadToHeadMatchRecord[];
}

export function fetchHeadToHead(
  jalurAId: string,
  jalurBId: string
): Promise<HeadToHeadResponse> {
  const params = new URLSearchParams({
    jalurA: jalurAId,
    jalurB: jalurBId,
  });
  return apiRequest<HeadToHeadResponse>(`/api/head-to-head?${params.toString()}`);
}

// --- Admin Read & Management ---

export interface AdminOverviewResponse {
  version: number;
  users: UserProfile[];
  events: PacuEvent[];
  jalur: Jalur[];
  jalurPhotos: JalurPhoto[];
  announcements: Announcement[];
  auditLogs: AuditLog[];
  landingConfig: LandingConfig;
  pdfWatermarkConfig: PdfWatermarkConfig;
}

export function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  return apiRequest<AdminOverviewResponse>('/api/admin/overview');
}

export function updateAdminPdfWatermarkConfig(
  input: Omit<PdfWatermarkConfig, 'updatedAt'>
): Promise<{ ok: boolean; pdfWatermarkConfig: PdfWatermarkConfig; version: number }> {
  return apiRequest<{ ok: boolean; pdfWatermarkConfig: PdfWatermarkConfig; version: number }>(
    '/api/admin/watermark',
    {
      method: 'PUT',
      body: input,
      notifyMutation: true,
    }
  );
}

export function resetAdminPdfWatermarkConfig(): Promise<{
  ok: boolean;
  pdfWatermarkConfig: PdfWatermarkConfig;
  version: number;
}> {
  return apiRequest<{ ok: boolean; pdfWatermarkConfig: PdfWatermarkConfig; version: number }>(
    '/api/admin/watermark/reset',
    {
      method: 'POST',
      notifyMutation: true,
    }
  );
}

export function updateAdminLandingConfig(
  input: Omit<LandingConfig, 'updatedAt'>
): Promise<{ ok: boolean; landingConfig: LandingConfig; version: number }> {
  return apiRequest<{ ok: boolean; landingConfig: LandingConfig; version: number }>('/api/admin/landing', {
    method: 'PUT',
    body: input,
    notifyMutation: true,
  });
}

export function resetAdminLandingConfig(): Promise<{
  ok: boolean;
  landingConfig: LandingConfig;
  version: number;
}> {
  return apiRequest<{ ok: boolean; landingConfig: LandingConfig; version: number }>(
    '/api/admin/landing/reset',
    {
      method: 'POST',
      notifyMutation: true,
    }
  );
}

export function adminSetUserApproval(
  targetUid: string,
  approvalStatus: ApprovalStatus
): Promise<void> {
  return apiRequest(`/api/admin/users/${encodeURIComponent(targetUid)}/approval`, {
    method: 'POST',
    body: { approvalStatus },
    notifyMutation: true,
  });
}

export function adminToggleUserRole(targetUid: string, role: UserRole): Promise<void> {
  return apiRequest(`/api/admin/users/${encodeURIComponent(targetUid)}/role`, {
    method: 'POST',
    body: { role },
    notifyMutation: true,
  });
}

export function adminToggleUserStatus(targetUid: string, status: AccountStatus): Promise<void> {
  return apiRequest(`/api/admin/users/${encodeURIComponent(targetUid)}/status`, {
    method: 'POST',
    body: { status },
    notifyMutation: true,
  });
}

export function adminUpdateUserDepartment(targetUid: string, department: string): Promise<void> {
  return apiRequest(`/api/admin/users/${encodeURIComponent(targetUid)}/department`, {
    method: 'PATCH',
    body: { department },
    notifyMutation: true,
  });
}

export function adminResetUserPassword(targetUid: string, newPassword: string): Promise<void> {
  return apiRequest(`/api/admin/users/${encodeURIComponent(targetUid)}/reset-password`, {
    method: 'POST',
    body: { newPassword },
    notifyMutation: true,
  });
}

// --- Jalur & Photos ---

export interface ParsedJalurDraft {
  namaJalur: string;
  desaAsal: string;
  kecamatanAsal: string;
  kabupatenAsal: string;
  alamatSingkat?: string;
}

export function aiParseJalurText(
  rawText: string,
  defaultKabupaten?: string
): Promise<{ items: ParsedJalurDraft[] }> {
  return apiRequest<{ items: ParsedJalurDraft[] }>('/api/admin/jalur/ai-parse', {
    method: 'POST',
    body: { rawText, defaultKabupaten: defaultKabupaten || '' },
  });
}

export function bulkImportJalur(
  items: ParsedJalurDraft[]
): Promise<{ createdCount: number; version: number }> {
  return apiRequest<{ createdCount: number; version: number }>('/api/admin/jalur/bulk', {
    method: 'POST',
    body: { items },
    notifyMutation: true,
  });
}

export function recalculateAllJalurPoints(): Promise<void> {
  return apiRequest('/api/admin/jalur/recalculate', {
    method: 'POST',
    notifyMutation: true,
  });
}

export async function createJalur(input: {
  namaJalur: string;
  desaAsal: string;
  kecamatanAsal: string;
  kabupatenAsal: string;
  alamatSingkat?: string;
  fotoUrl?: string;
}): Promise<string> {
  const res = await apiRequest<{ id: string }>('/api/admin/jalur', {
    method: 'POST',
    body: input,
    notifyMutation: true,
  });
  return res.id;
}

export function updateJalur(
  jalurId: string,
  input: {
    namaJalur: string;
    desaAsal: string;
    kecamatanAsal: string;
    kabupatenAsal: string;
    alamatSingkat?: string;
    fotoUrl?: string;
  }
): Promise<void> {
  return apiRequest(`/api/admin/jalur/${encodeURIComponent(jalurId)}`, {
    method: 'PATCH',
    body: input,
    notifyMutation: true,
  });
}

export function deleteJalur(jalurId: string): Promise<void> {
  return apiRequest(`/api/admin/jalur/${encodeURIComponent(jalurId)}`, {
    method: 'DELETE',
    notifyMutation: true,
  });
}

export async function addJalurPhoto(input: {
  jalurId: string;
  imageUrl: string;
  caption: string;
}): Promise<string> {
  const res = await apiRequest<{ id: string }>(
    `/api/admin/jalur/${encodeURIComponent(input.jalurId)}/photos`,
    {
      method: 'POST',
      body: { imageUrl: input.imageUrl, caption: input.caption },
      notifyMutation: true,
    }
  );
  return res.id;
}

export function deleteJalurPhoto(photoId: string): Promise<void> {
  return apiRequest(`/api/admin/jalur-photos/${encodeURIComponent(photoId)}`, {
    method: 'DELETE',
    notifyMutation: true,
  });
}

// --- Events, Rounds & Matches ---

export async function createPacuEvent(input: {
  namaIven: string;
  lokasi: string;
  tanggalMulai: string;
  tanggalSelesai?: string;
  fotoUrl?: string;
  winPoints: number;
  status: EventStatus;
}): Promise<string> {
  const res = await apiRequest<{ id: string }>('/api/admin/events', {
    method: 'POST',
    body: input,
    notifyMutation: true,
  });
  return res.id;
}

export function updatePacuEvent(
  eventId: string,
  input: {
    namaIven: string;
    lokasi: string;
    tanggalMulai: string;
    tanggalSelesai?: string;
    fotoUrl?: string;
    winPoints: number;
    status: EventStatus;
  }
): Promise<void> {
  return apiRequest(`/api/admin/events/${encodeURIComponent(eventId)}`, {
    method: 'PATCH',
    body: input,
    notifyMutation: true,
  });
}

export function deletePacuEvent(eventId: string): Promise<void> {
  return apiRequest(`/api/admin/events/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
    notifyMutation: true,
  });
}

export function updateEventParticipants(eventId: string, participantIds: string[]): Promise<void> {
  return apiRequest(`/api/admin/events/${encodeURIComponent(eventId)}/participants`, {
    method: 'PUT',
    body: { participantIds },
    notifyMutation: true,
  });
}

export async function createNextRound(
  eventId: string,
  roundNumber: number,
  roundName: string,
  dayNumber = 1
): Promise<string> {
  const res = await apiRequest<{ id: string }>(
    `/api/admin/events/${encodeURIComponent(eventId)}/rounds`,
    {
      method: 'POST',
      body: { roundNumber, roundName, dayNumber },
      notifyMutation: true,
    }
  );
  return res.id;
}

export function renamePacuRound(
  roundId: string,
  roundName: string,
  dayNumber?: number,
  roundNumber?: number
): Promise<void> {
  return apiRequest(`/api/admin/rounds/${encodeURIComponent(roundId)}`, {
    method: 'PATCH',
    body: {
      roundName,
      ...(typeof dayNumber === 'number' ? { dayNumber } : {}),
      ...(typeof roundNumber === 'number' ? { roundNumber } : {}),
    },
    notifyMutation: true,
  });
}

export function updateRoundJalurSlots(
  roundId: string,
  jumlahJalur: number
): Promise<{ ok: boolean; jumlahJalur: number; totalHilir: number; hasOddBay: boolean; version: number }> {
  return apiRequest(`/api/admin/rounds/${encodeURIComponent(roundId)}/slots`, {
    method: 'PUT',
    body: { jumlahJalur },
    notifyMutation: true,
  });
}

export function createManualMatch(input: {
  eventId: string;
  roundId: string;
  roundNumber: number;
  matchOrder: number;
  kiriId?: string;
  kananId?: string;
  isBay?: boolean;
  keterangan?: string;
}): Promise<void> {
  return apiRequest(`/api/admin/events/${encodeURIComponent(input.eventId)}/matches`, {
    method: 'POST',
    body: input,
    notifyMutation: true,
  });
}

export function updateMatchLanes(
  matchId: string,
  input: { kiriId?: string; kananId?: string; isBay?: boolean; matchOrder?: number }
): Promise<void> {
  return apiRequest(`/api/admin/matches/${encodeURIComponent(matchId)}/lanes`, {
    method: 'PUT',
    body: input,
    notifyMutation: true,
  });
}

export function assignMatchOpponent(
  matchId: string,
  input: { kananId?: string; isBay?: boolean }
): Promise<void> {
  return apiRequest(`/api/admin/matches/${encodeURIComponent(matchId)}/opponent`, {
    method: 'PATCH',
    body: input,
    notifyMutation: true,
  });
}

export function updateMatchNote(matchId: string, keterangan: string): Promise<void> {
  return apiRequest(`/api/admin/matches/${encodeURIComponent(matchId)}/note`, {
    method: 'PATCH',
    body: { keterangan },
    notifyMutation: true,
  });
}

export function swapMatchSides(matchId: string): Promise<void> {
  return apiRequest(`/api/admin/matches/${encodeURIComponent(matchId)}/swap`, {
    method: 'POST',
    notifyMutation: true,
  });
}

export function setMatchWinner(
  matchId: string,
  winnerSide: 'kiri' | 'kanan' | 'none'
): Promise<void> {
  return apiRequest(`/api/admin/matches/${encodeURIComponent(matchId)}/winner`, {
    method: 'POST',
    body: { winnerSide },
    notifyMutation: true,
  });
}

export function setMatchRacing(
  matchId: string,
  isRacing: boolean
): Promise<{ ok: boolean; isRacing: boolean; version: number }> {
  return apiRequest(`/api/admin/matches/${encodeURIComponent(matchId)}/racing`, {
    method: 'PATCH',
    body: { isRacing },
    notifyMutation: true,
  });
}

export function deletePacuMatch(matchId: string): Promise<void> {
  return apiRequest(`/api/admin/matches/${encodeURIComponent(matchId)}`, {
    method: 'DELETE',
    notifyMutation: true,
  });
}

export function crownEventChampion(
  eventId: string,
  championId: string,
  championName: string
): Promise<void> {
  return apiRequest(`/api/admin/events/${encodeURIComponent(eventId)}/champion`, {
    method: 'POST',
    body: { championId, championName },
    notifyMutation: true,
  });
}

// --- Announcements ---

export async function adminCreateAnnouncement(input: {
  title: string;
  content: string;
  category: AnnouncementCategory;
  published: boolean;
}): Promise<string> {
  const res = await apiRequest<{ id: string }>('/api/admin/announcements', {
    method: 'POST',
    body: input,
    notifyMutation: true,
  });
  return res.id;
}

export function adminToggleAnnouncementPublish(id: string, published: boolean): Promise<void> {
  return apiRequest(`/api/admin/announcements/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { published },
    notifyMutation: true,
  });
}

export function adminDeleteAnnouncement(id: string): Promise<void> {
  return apiRequest(`/api/admin/announcements/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    notifyMutation: true,
  });
}
