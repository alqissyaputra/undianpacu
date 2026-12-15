import {
  AccountStatus,
  Announcement,
  AnnouncementCategory,
  ApprovalStatus,
  Article,
  ArticleCategory,
  AuditLog,
  BOOTSTRAPPED_ADMIN_EMAIL,
  CustomThemeColors,
  DEFAULT_CUSTOM_THEME_COLORS,
  DEFAULT_LANDING_CONFIG,
  DEFAULT_PDF_WATERMARK_CONFIG,
  DEFAULT_REWARD_CATALOG,
  DEFAULT_SPONSOR_CONFIG,
  DEFAULT_THEME_CONFIG,
  THEME_PRESET_IDS,
  DatabaseQuotaReport,
  DatabaseRestoreResult,
  EventBookingSlot,
  EventChampionEntry,
  EventGalleryItem,
  EventStatus,
  Jalur,
  JalurPhoto,
  LandingConfig,
  MatchType,
  PacuEvent,
  PacuMatch,
  PacuRound,
  PdfWatermarkColor,
  PdfWatermarkConfig,
  PdfWatermarkLayout,
  PortalSettingsConfig,
  Prediction,
  RewardItem,
  RewardRedemption,
  SponsorConfig,
  SponsorItem,
  Suggestion,
  SuggestionStatus,
  ThemeConfig,
  ThemePresetId,
  TukangMember,
  UserProfile,
  UserRole,
  WinnerSide,
  normalizePortalSettingsConfig,
} from '../types/models';
import {
  getAuthToken,
  getLocalVersion,
  isBackendUnavailableError,
  isKnownStaticHostname,
  isStaticDeployment,
  markBackendUnavailable,
  notifyDataMutated,
  registerAdminMutateHook,
  registerApiMutateHook,
  registerBackendRecoveredHook,
  registerBackendUnavailableHook,
  registerUnauthorizedHook,
  setAuthToken,
  sqlApiRequestRaw,
} from './apiServiceHelper';
import {
  buildSeededEventDrawFallback,
  buildSeededPortalFallback,
  isLocalFallbackToken,
  localBootstrapAdmin,
  localChangeOwnPassword,
  localGetAdminStatus,
  localLoginAdmin,
  localLoginUser,
  localRegisterUser,
  localUpdateOwnProfile,
} from './localAuthFallback';
import {
  fsAddJalurPhoto,
  fsAssignMatchOpponent,
  fsBulkImportJalur,
  fsCreateAnnouncement,
  fsCreateArticle,
  fsCreateJalur,
  fsCreateManualMatch,
  fsCreateNextRound,
  fsCreatePacuEvent,
  fsCrownEventChampion,
  fsDeleteAnnouncement,
  fsDeleteArticle,
  fsDeleteJalur,
  fsDeleteJalurPhoto,
  fsDeletePacuEvent,
  fsDeletePacuMatch,
  fsDeleteSuggestion,
  fsDeleteUser,
  fsFetchAdminOverview,
  fsFetchAdminSuggestions,
  fsFetchEventDraw,
  fsFetchHeadToHead,
  fsFetchJalurMatches,
  fsFetchMyPredictions,
  fsFetchMyRewardRedemptions,
  fsFetchMySuggestions,
  fsFetchPortalData,
  fsFetchPublicLandingConfig,
  fsFetchPublicPortalData,
  fsFetchWatermarkConfig,
  fsImportEventDraw,
  fsRecalculateAllJalurPoints,
  fsRedeemReward,
  fsRenamePacuRound,
  fsSaveAppSetting,
  fsSetJalurPhotoApproval,
  fsSetMatchRacing,
  fsSetMatchWinner,
  fsSetUserApproval,
  fsSubmitPrediction,
  fsSubmitSuggestion,
  fsSwapMatchSides,
  fsToggleAnnouncementPublish,
  fsToggleUserRole,
  fsToggleUserStatus,
  fsUpdateArticle,
  fsUpdateEventChampions,
  fsUpdateEventDetails,
  fsUpdateEventParticipants,
  fsUpdateJalur,
  fsUpdateJalurTukang,
  fsUpdateMatchLanes,
  fsUpdateMatchNote,
  fsUpdateMatchType,
  fsUpdateOwnProfile,
  fsUpdatePacuEvent,
  fsUpdateRoundJalurSlots,
  fsUpdateSuggestionStatus,
  fsUpdateUserDepartment,
  fsUpdateUserPhoto,
} from './firestoreFallback';
import {
  fetchFirebaseExportFromServer,
  syncExportPayloadToFirestore,
  type FirebaseExportPayload,
} from './firebaseSync';
import {
  isSafeImageUrl,
  SCHEMA_LIMITS,
  validateAnnouncementInput,
  validateArticleInput,
  validateEventInput,
  validateJalurInput,
  validateLandingInput,
  validateProfileInput,
  validateSuggestionInput,
} from './validation';

export {
  getAuthToken,
  isBackendUnavailableError,
  isLocalFallbackToken,
  isStaticDeployment,
  markBackendUnavailable,
  notifyDataMutated,
  registerAdminMutateHook,
  registerApiMutateHook,
  registerBackendRecoveredHook,
  registerBackendUnavailableHook,
  registerUnauthorizedHook,
  setAuthToken,
};

const sqlApiRequest = sqlApiRequestRaw;

function toMillis(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return null;
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

function normalizeHexColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.trim().toUpperCase();
  return HEX_COLOR_PATTERN.test(cleaned) ? cleaned : fallback;
}

export function normalizeLandingConfig(raw?: Partial<LandingConfig> | null): LandingConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const strOrDefault = (val: unknown, fallback: string, maxLen: number): string => {
    if (typeof val !== 'string') return fallback;
    const cleaned = val.trim().slice(0, maxLen);
    return cleaned || fallback;
  };
  const strOrEmpty = (val: unknown, maxLen: number): string => {
    if (typeof val !== 'string') return '';
    return val.trim().slice(0, maxLen);
  };

  return {
    brandTitle: strOrDefault(src.brandTitle, DEFAULT_LANDING_CONFIG.brandTitle, SCHEMA_LIMITS.LANDING_BRAND_MAX),
    heroKicker:
      src.heroKicker === ''
        ? ''
        : strOrDefault(src.heroKicker, DEFAULT_LANDING_CONFIG.heroKicker, SCHEMA_LIMITS.LANDING_KICKER_MAX),
    heroTitle: strOrDefault(src.heroTitle, DEFAULT_LANDING_CONFIG.heroTitle, SCHEMA_LIMITS.LANDING_TITLE_MAX),
    heroDescription: strOrDefault(
      src.heroDescription,
      DEFAULT_LANDING_CONFIG.heroDescription,
      SCHEMA_LIMITS.LANDING_DESC_MAX
    ),
    noticeText: strOrEmpty(src.noticeText, SCHEMA_LIMITS.LANDING_NOTICE_MAX),
    heroImageUrl:
      typeof src.heroImageUrl === 'string' && isSafeImageUrl(src.heroImageUrl)
        ? src.heroImageUrl.trim().slice(0, SCHEMA_LIMITS.IMAGE_URL_MAX)
        : '',
    heroImageAlt: strOrDefault(src.heroImageAlt, DEFAULT_LANDING_CONFIG.heroImageAlt, SCHEMA_LIMITS.LANDING_ALT_MAX),
    showPhotoOverlay:
      typeof src.showPhotoOverlay === 'boolean' ? src.showPhotoOverlay : DEFAULT_LANDING_CONFIG.showPhotoOverlay,
    heroOverlayKicker:
      src.heroOverlayKicker === ''
        ? ''
        : strOrDefault(
            src.heroOverlayKicker,
            DEFAULT_LANDING_CONFIG.heroOverlayKicker,
            SCHEMA_LIMITS.LANDING_KICKER_MAX
          ),
    heroOverlayText:
      src.heroOverlayText === ''
        ? ''
        : strOrDefault(
            src.heroOverlayText,
            DEFAULT_LANDING_CONFIG.heroOverlayText,
            SCHEMA_LIMITS.LANDING_DESC_MAX
          ),
    showFeatureCards:
      typeof src.showFeatureCards === 'boolean' ? src.showFeatureCards : DEFAULT_LANDING_CONFIG.showFeatureCards,
    card1Title: strOrDefault(src.card1Title, DEFAULT_LANDING_CONFIG.card1Title, SCHEMA_LIMITS.LANDING_CARD_TITLE_MAX),
    card1Description: strOrDefault(
      src.card1Description,
      DEFAULT_LANDING_CONFIG.card1Description,
      SCHEMA_LIMITS.LANDING_CARD_DESC_MAX
    ),
    card2Title: strOrDefault(src.card2Title, DEFAULT_LANDING_CONFIG.card2Title, SCHEMA_LIMITS.LANDING_CARD_TITLE_MAX),
    card2Description: strOrDefault(
      src.card2Description,
      DEFAULT_LANDING_CONFIG.card2Description,
      SCHEMA_LIMITS.LANDING_CARD_DESC_MAX
    ),
    card3Title: strOrDefault(src.card3Title, DEFAULT_LANDING_CONFIG.card3Title, SCHEMA_LIMITS.LANDING_CARD_TITLE_MAX),
    card3Description: strOrDefault(
      src.card3Description,
      DEFAULT_LANDING_CONFIG.card3Description,
      SCHEMA_LIMITS.LANDING_CARD_DESC_MAX
    ),
    footerLeftText: strOrDefault(
      src.footerLeftText,
      DEFAULT_LANDING_CONFIG.footerLeftText,
      SCHEMA_LIMITS.LANDING_FOOTER_MAX
    ),
    footerRightText: strOrDefault(
      src.footerRightText,
      DEFAULT_LANDING_CONFIG.footerRightText,
      SCHEMA_LIMITS.LANDING_FOOTER_MAX
    ),
    updatedAt: toMillis(src.updatedAt),
  };
}

export function normalizePdfWatermarkConfig(raw?: Partial<PdfWatermarkConfig> | null): PdfWatermarkConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const validColors: PdfWatermarkColor[] = ['red', 'amber', 'slate', 'black'];
  const validLayouts: PdfWatermarkLayout[] = ['diagonal', 'tiled'];

  const color = validColors.includes(src.color as PdfWatermarkColor)
    ? (src.color as PdfWatermarkColor)
    : DEFAULT_PDF_WATERMARK_CONFIG.color;
  const layout = validLayouts.includes(src.layout as PdfWatermarkLayout)
    ? (src.layout as PdfWatermarkLayout)
    : DEFAULT_PDF_WATERMARK_CONFIG.layout;

  const opacityRaw = Number(src.opacity);
  const opacity = Number.isFinite(opacityRaw)
    ? Math.min(SCHEMA_LIMITS.WATERMARK_OPACITY_MAX, Math.max(SCHEMA_LIMITS.WATERMARK_OPACITY_MIN, opacityRaw))
    : DEFAULT_PDF_WATERMARK_CONFIG.opacity;

  const angleRaw = Number(src.angle);
  const angle = Number.isFinite(angleRaw)
    ? Math.min(SCHEMA_LIMITS.WATERMARK_ANGLE_MAX, Math.max(SCHEMA_LIMITS.WATERMARK_ANGLE_MIN, Math.round(angleRaw)))
    : DEFAULT_PDF_WATERMARK_CONFIG.angle;

  const fontRaw = Number(src.fontSize);
  const fontSize = Number.isFinite(fontRaw)
    ? Math.min(SCHEMA_LIMITS.WATERMARK_FONT_MAX, Math.max(SCHEMA_LIMITS.WATERMARK_FONT_MIN, Math.round(fontRaw)))
    : DEFAULT_PDF_WATERMARK_CONFIG.fontSize;

  const text =
    typeof src.text === 'string' && src.text.trim()
      ? src.text.trim().slice(0, SCHEMA_LIMITS.WATERMARK_TEXT_MAX)
      : DEFAULT_PDF_WATERMARK_CONFIG.text;
  const subtext =
    typeof src.subtext === 'string'
      ? src.subtext.trim().slice(0, SCHEMA_LIMITS.WATERMARK_SUBTEXT_MAX)
      : DEFAULT_PDF_WATERMARK_CONFIG.subtext;

  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_PDF_WATERMARK_CONFIG.enabled,
    text,
    subtext,
    color,
    opacity,
    angle,
    fontSize,
    layout,
    kopHeaderLine:
      typeof src.kopHeaderLine === 'string'
        ? src.kopHeaderLine.trim().slice(0, SCHEMA_LIMITS.KOP_HEADER_MAX)
        : DEFAULT_PDF_WATERMARK_CONFIG.kopHeaderLine,
    kopTitle:
      typeof src.kopTitle === 'string'
        ? src.kopTitle.trim().slice(0, SCHEMA_LIMITS.KOP_TITLE_MAX)
        : DEFAULT_PDF_WATERMARK_CONFIG.kopTitle,
    kopSubLine:
      typeof src.kopSubLine === 'string'
        ? src.kopSubLine.trim().slice(0, SCHEMA_LIMITS.KOP_SUBLINE_MAX)
        : DEFAULT_PDF_WATERMARK_CONFIG.kopSubLine,
    exportPrimaryColor: normalizeHexColor(
      src.exportPrimaryColor,
      DEFAULT_PDF_WATERMARK_CONFIG.exportPrimaryColor
    ),
    exportAccentColor: normalizeHexColor(
      src.exportAccentColor,
      DEFAULT_PDF_WATERMARK_CONFIG.exportAccentColor
    ),
    updatedAt: toMillis(src.updatedAt),
  };
}

export function normalizeSponsorConfig(raw?: Partial<SponsorConfig> | null): SponsorConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawList = Array.isArray(src.sponsors) ? src.sponsors : DEFAULT_SPONSOR_CONFIG.sponsors;
  const sponsors: SponsorItem[] = rawList
    .filter((s): s is SponsorItem => Boolean(s && typeof s === 'object'))
    .slice(0, 12)
    .map((s, idx) => ({
      id: cleanStr(s.id, 60) || `sp_${idx + 1}`,
      name: cleanStr(s.name, 80) || 'Mitra Sponsor',
      tier: s.tier === 'utama' ? 'utama' : 'pendukung',
      tagline: cleanStr(s.tagline, 140),
      imageUrl: typeof s.imageUrl === 'string' && isSafeImageUrl(s.imageUrl) ? s.imageUrl.trim() : '',
      linkUrl: typeof s.linkUrl === 'string' && /^https?:\/\//i.test(s.linkUrl.trim()) ? s.linkUrl.trim().slice(0, 500) : '',
    }));

  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_SPONSOR_CONFIG.enabled,
    bannerTitle: cleanStr(src.bannerTitle, 140) || DEFAULT_SPONSOR_CONFIG.bannerTitle,
    bannerSubtitle: cleanStr(src.bannerSubtitle, 200) || DEFAULT_SPONSOR_CONFIG.bannerSubtitle,
    sponsors,
    updatedAt: toMillis(src.updatedAt),
  };
}

function normalizeHexThemeValue(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && /^#[0-9A-Fa-f]{6}$/.test(raw.trim())) {
    return raw.trim().toUpperCase();
  }
  return fallback.toUpperCase();
}

export function normalizeThemeConfig(raw?: Partial<ThemeConfig> | null): ThemeConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const isValid =
    typeof src.presetId === 'string' &&
    (THEME_PRESET_IDS as readonly string[]).includes(src.presetId);
  const rawCustom =
    src.customColors && typeof src.customColors === 'object'
      ? (src.customColors as Partial<CustomThemeColors>)
      : {};
  return {
    presetId: isValid ? (src.presetId as ThemePresetId) : DEFAULT_THEME_CONFIG.presetId,
    customColors: {
      primary: normalizeHexThemeValue(rawCustom.primary, DEFAULT_CUSTOM_THEME_COLORS.primary),
      accent: normalizeHexThemeValue(rawCustom.accent, DEFAULT_CUSTOM_THEME_COLORS.accent),
      pageBg: normalizeHexThemeValue(
        rawCustom.pageBg,
        DEFAULT_CUSTOM_THEME_COLORS.pageBg || '#F8FAFC'
      ),
      darkPageBg: normalizeHexThemeValue(
        rawCustom.darkPageBg,
        DEFAULT_CUSTOM_THEME_COLORS.darkPageBg || '#070D19'
      ),
    },
    updatedAt: toMillis(src.updatedAt),
  };
}

export function normalizePortalSettings(raw?: Partial<PortalSettingsConfig> | null): PortalSettingsConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  return normalizePortalSettingsConfig({
    ...src,
    updatedAt: toMillis(src.updatedAt),
  });
}

// --- Public & Auth Helpers ---

export interface AdminStatusResponse {
  adminEmail: string;
  adminName?: string;
  needsBootstrap: boolean;
  envOverrideActive: boolean;
  firebaseAuthEnabled?: boolean;
}

export interface PasswordAuthResponse {
  token: string;
  user: UserProfile;
  version: number;
}

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  photoURL: string;
  points: number;
  badges: string[];
  department: string;
}

export interface PortalStatsSummary {
  totalEvents: number;
  totalJalur: number;
  totalMatches: number;
  totalUsers: number;
}

export interface PublicPortalDataResponse {
  version: number;
  landingConfig: LandingConfig;
  sponsorConfig: SponsorConfig;
  themeConfig: ThemeConfig;
  portalSettings: PortalSettingsConfig;
  stats: PortalStatsSummary;
  leaderboard: LeaderboardEntry[];
  events: PacuEvent[];
  jalur: Jalur[];
  jalurPhotos: JalurPhoto[];
  allMatches: PacuMatch[];
  announcements: Announcement[];
  articles: Article[];
  predictions: Prediction[];
  rewardCatalog: RewardItem[];
}

export async function fetchPublicLandingConfig(): Promise<{
  version: number;
  landingConfig: LandingConfig;
}> {
  if (isStaticDeployment()) {
    try {
      const cfg = await fsFetchPublicLandingConfig();
      return { version: getLocalVersion(), landingConfig: normalizeLandingConfig(cfg) };
    } catch {
      return { version: getLocalVersion(), landingConfig: DEFAULT_LANDING_CONFIG };
    }
  }
  try {
    const data = await sqlApiRequest<{ version: number; landingConfig: Partial<LandingConfig> }>(
      'GET',
      '/api/public/landing',
      undefined,
      false
    );
    return {
      version: typeof data.version === 'number' ? data.version : getLocalVersion(),
      landingConfig: normalizeLandingConfig(data.landingConfig),
    };
  } catch {
    return { version: getLocalVersion(), landingConfig: DEFAULT_LANDING_CONFIG };
  }
}

export async function fetchPublicPortalData(): Promise<PublicPortalDataResponse> {
  const loadFallback = async (): Promise<PublicPortalDataResponse> => {
    try {
      const data = await fsFetchPublicPortalData();
      return {
        version: getLocalVersion(),
        landingConfig: normalizeLandingConfig(data.landingConfig),
        sponsorConfig: normalizeSponsorConfig(data.sponsorConfig),
        themeConfig: normalizeThemeConfig(data.themeConfig),
        portalSettings: normalizePortalSettings(data.portalSettings),
        stats: data.stats,
        leaderboard: data.leaderboard,
        events: data.events,
        jalur: data.jalur,
        jalurPhotos: data.jalurPhotos,
        allMatches: data.allMatches,
        announcements: data.announcements,
        articles: data.articles,
        predictions: data.predictions,
        rewardCatalog: data.rewardCatalog,
      };
    } catch {
      return buildSeededPortalFallback(getLocalVersion());
    }
  };

  if (isStaticDeployment()) {
    return loadFallback();
  }
  try {
    const data = await sqlApiRequest<PublicPortalDataResponse>('GET', '/api/public/portal', undefined, false);
    return {
      ...data,
      landingConfig: normalizeLandingConfig(data.landingConfig),
      sponsorConfig: normalizeSponsorConfig(data.sponsorConfig),
      themeConfig: normalizeThemeConfig(data.themeConfig),
      portalSettings: normalizePortalSettings(data.portalSettings),
      rewardCatalog: data.rewardCatalog?.length ? data.rewardCatalog : DEFAULT_REWARD_CATALOG,
    };
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      return loadFallback();
    }
    throw err;
  }
}

export async function fetchPublicEventDraw(eventId: string): Promise<{
  version: number;
  rounds: PacuRound[];
  matches: PacuMatch[];
  pdfWatermarkConfig: PdfWatermarkConfig;
}> {
  const loadFallback = async () => {
    try {
      const data = await fsFetchEventDraw(eventId);
      return {
        version: getLocalVersion(),
        rounds: data.rounds,
        matches: data.matches,
        pdfWatermarkConfig: normalizePdfWatermarkConfig(data.pdfWatermarkConfig),
      };
    } catch {
      return buildSeededEventDrawFallback(eventId, getLocalVersion());
    }
  };
  if (isStaticDeployment()) {
    return loadFallback();
  }
  try {
    const data = await sqlApiRequest<{
      version: number;
      rounds: PacuRound[];
      matches: PacuMatch[];
      pdfWatermarkConfig: Partial<PdfWatermarkConfig>;
    }>('GET', `/api/public/events/${encodeURIComponent(eventId)}/draw`, undefined, false);
    return {
      ...data,
      pdfWatermarkConfig: normalizePdfWatermarkConfig(data.pdfWatermarkConfig),
    };
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      return loadFallback();
    }
    throw err;
  }
}

export async function fetchPublicJalurMatches(
  jalurId: string
): Promise<{ version: number; matches: PacuMatch[] }> {
  if (isStaticDeployment()) {
    const matches = await fsFetchJalurMatches(jalurId);
    return { version: getLocalVersion(), matches };
  }
  try {
    return await sqlApiRequest<{ version: number; matches: PacuMatch[] }>(
      'GET',
      `/api/public/jalur/${encodeURIComponent(jalurId)}/matches`,
      undefined,
      false
    );
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      const matches = await fsFetchJalurMatches(jalurId);
      return { version: getLocalVersion(), matches };
    }
    throw err;
  }
}

export async function fetchPublicHeadToHead(
  jalurAId: string,
  jalurBId: string
): Promise<HeadToHeadResponse> {
  if (!jalurAId || !jalurBId || jalurAId === jalurBId) {
    throw new Error('Pilih dua jalur yang berbeda untuk melihat Head to Head.');
  }
  if (isStaticDeployment()) {
    const res = await fsFetchHeadToHead(jalurAId, jalurBId);
    return { version: getLocalVersion(), ...res };
  }
  try {
    return await sqlApiRequest<HeadToHeadResponse>(
      'GET',
      `/api/public/head-to-head?jalurA=${encodeURIComponent(jalurAId)}&jalurB=${encodeURIComponent(jalurBId)}`,
      undefined,
      false
    );
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      const res = await fsFetchHeadToHead(jalurAId, jalurBId);
      return { version: getLocalVersion(), ...res };
    }
    throw err;
  }
}

export async function fetchAdminAuthStatus(): Promise<AdminStatusResponse> {
  if (isKnownStaticHostname()) {
    return localGetAdminStatus();
  }
  try {
    return await sqlApiRequest<AdminStatusResponse>('GET', '/api/auth/admin-status', undefined, false);
  } catch {
    return localGetAdminStatus();
  }
}

export async function fetchSyncState(): Promise<{ user: UserProfile; version: number }> {
  return sqlApiRequest<{ user: UserProfile; version: number }>('GET', '/api/sync');
}

export async function loginWithNamePassword(
  displayName: string,
  password: string
): Promise<PasswordAuthResponse> {
  if (isKnownStaticHostname()) {
    return localLoginUser(displayName, password, getLocalVersion());
  }
  try {
    return await sqlApiRequest<PasswordAuthResponse>(
      'POST',
      '/api/auth/login',
      { displayName, password },
      false
    );
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      return localLoginUser(displayName, password, getLocalVersion());
    }
    throw err;
  }
}

export async function registerWithNamePassword(
  displayName: string,
  password: string,
  phone: string
): Promise<PasswordAuthResponse> {
  if (isKnownStaticHostname()) {
    return localRegisterUser(displayName, password, phone, getLocalVersion());
  }
  try {
    return await sqlApiRequest<PasswordAuthResponse>(
      'POST',
      '/api/auth/register',
      { displayName, password, phone },
      false
    );
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      return localRegisterUser(displayName, password, phone, getLocalVersion());
    }
    throw err;
  }
}

export async function bootstrapAdminPassword(
  displayName: string,
  password: string
): Promise<PasswordAuthResponse> {
  if (isKnownStaticHostname()) {
    return localBootstrapAdmin(displayName, password, getLocalVersion());
  }
  try {
    return await sqlApiRequest<PasswordAuthResponse>(
      'POST',
      '/api/auth/admin-bootstrap',
      { displayName, password },
      false
    );
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      return localBootstrapAdmin(displayName, password, getLocalVersion());
    }
    throw err;
  }
}

export async function loginAdminWithPassword(
  displayName: string,
  password: string
): Promise<PasswordAuthResponse> {
  if (isKnownStaticHostname()) {
    return localLoginAdmin(displayName, password, getLocalVersion());
  }
  try {
    return await sqlApiRequest<PasswordAuthResponse>(
      'POST',
      '/api/auth/admin-login',
      { displayName, password },
      false
    );
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      return localLoginAdmin(displayName, password, getLocalVersion());
    }
    throw err;
  }
}

export async function changeOwnPassword(newPassword: string): Promise<{ ok: boolean; version: number }> {
  const activeToken = getAuthToken();
  if (isLocalFallbackToken(activeToken) || isKnownStaticHostname()) {
    const res = await localChangeOwnPassword(activeToken || '', newPassword, getLocalVersion());
    notifyDataMutated(res.version);
    return res;
  }
  try {
    return await sqlApiRequest<{ ok: boolean; version: number }>(
      'POST',
      '/api/auth/change-password',
      { newPassword }
    );
  } catch (err) {
    if (isBackendUnavailableError(err) && activeToken) {
      const res = await localChangeOwnPassword(activeToken, newPassword, getLocalVersion());
      notifyDataMutated(res.version);
      return res;
    }
    throw err;
  }
}

export async function updateOwnProfile(input: {
  displayName: string;
  department: string;
  phone: string;
}): Promise<{ user: UserProfile; version: number }> {
  const validationErr = validateProfileInput(input);
  if (validationErr) throw new Error(validationErr);
  const activeToken = getAuthToken();
  if (isLocalFallbackToken(activeToken) || isStaticDeployment()) {
    if (activeToken && isLocalFallbackToken(activeToken)) {
      const updated = localUpdateOwnProfile(activeToken, input, getLocalVersion());
      notifyDataMutated(updated.version);
      return updated;
    }
    const updated = await fsUpdateOwnProfile(input);
    notifyDataMutated();
    return { user: updated, version: getLocalVersion() };
  }
  const result = await sqlApiRequest<{ user: UserProfile; version: number }>('PATCH', '/api/profile', {
    displayName: cleanStr(input.displayName, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
    department: cleanStr(input.department, SCHEMA_LIMITS.DEPARTMENT_MAX),
    phone: cleanStr(input.phone, SCHEMA_LIMITS.PHONE_MAX),
  });
  return result;
}

// --- Portal Read Endpoints ---

export interface PortalDataResponse {
  version: number;
  events: PacuEvent[];
  jalur: Jalur[];
  allMatches: PacuMatch[];
  jalurPhotos: JalurPhoto[];
  announcements: Announcement[];
  articles: Article[];
  predictions: Prediction[];
  leaderboard: LeaderboardEntry[];
  stats: PortalStatsSummary;
  sponsorConfig: SponsorConfig;
  themeConfig: ThemeConfig;
  portalSettings: PortalSettingsConfig;
  rewardCatalog: RewardItem[];
}

export async function fetchPortalData(isAdmin = false): Promise<PortalDataResponse> {
  const loadFallback = async (): Promise<PortalDataResponse> => {
    try {
      const data = await fsFetchPortalData(isAdmin);
      return {
        version: getLocalVersion(),
        ...data,
        sponsorConfig: normalizeSponsorConfig(data.sponsorConfig),
        themeConfig: normalizeThemeConfig(data.themeConfig),
        portalSettings: normalizePortalSettings(data.portalSettings),
      };
    } catch {
      return buildSeededPortalFallback(getLocalVersion());
    }
  };
  if (isStaticDeployment()) {
    return loadFallback();
  }
  try {
    const data = await sqlApiRequest<PortalDataResponse>('GET', '/api/portal-data');
    return {
      ...data,
      sponsorConfig: normalizeSponsorConfig(data.sponsorConfig),
      themeConfig: normalizeThemeConfig(data.themeConfig),
      portalSettings: normalizePortalSettings(data.portalSettings),
      rewardCatalog: data.rewardCatalog?.length ? data.rewardCatalog : DEFAULT_REWARD_CATALOG,
    };
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      return loadFallback();
    }
    throw err;
  }
}

export async function fetchPdfWatermarkConfig(): Promise<{
  version: number;
  pdfWatermarkConfig: PdfWatermarkConfig;
}> {
  const loadFromFirestore = async () => {
    const cfg = await fsFetchWatermarkConfig();
    return { version: getLocalVersion(), pdfWatermarkConfig: normalizePdfWatermarkConfig(cfg) };
  };
  if (isStaticDeployment()) {
    return loadFromFirestore();
  }
  try {
    const data = await sqlApiRequest<{
      version: number;
      pdfWatermarkConfig: Partial<PdfWatermarkConfig>;
    }>('GET', '/api/watermark');
    return {
      version: typeof data.version === 'number' ? data.version : getLocalVersion(),
      pdfWatermarkConfig: normalizePdfWatermarkConfig(data.pdfWatermarkConfig),
    };
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      return loadFromFirestore();
    }
    throw err;
  }
}

export async function fetchEventDraw(eventId: string): Promise<{
  version: number;
  rounds: PacuRound[];
  matches: PacuMatch[];
  pdfWatermarkConfig: PdfWatermarkConfig;
}> {
  const loadFromFirestore = async () => {
    const data = await fsFetchEventDraw(eventId);
    return {
      version: getLocalVersion(),
      rounds: data.rounds,
      matches: data.matches,
      pdfWatermarkConfig: normalizePdfWatermarkConfig(data.pdfWatermarkConfig),
    };
  };
  if (isStaticDeployment()) {
    return loadFromFirestore();
  }
  try {
    const data = await sqlApiRequest<{
      version: number;
      rounds: PacuRound[];
      matches: PacuMatch[];
      pdfWatermarkConfig: Partial<PdfWatermarkConfig>;
    }>('GET', `/api/events/${encodeURIComponent(eventId)}/draw`);
    return {
      ...data,
      pdfWatermarkConfig: normalizePdfWatermarkConfig(data.pdfWatermarkConfig),
    };
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      return loadFromFirestore();
    }
    throw err;
  }
}

export async function fetchJalurMatches(
  jalurId: string
): Promise<{ version: number; matches: PacuMatch[] }> {
  if (isStaticDeployment()) {
    const matches = await fsFetchJalurMatches(jalurId);
    return { version: getLocalVersion(), matches };
  }
  try {
    return await sqlApiRequest<{ version: number; matches: PacuMatch[] }>(
      'GET',
      `/api/jalur/${encodeURIComponent(jalurId)}/matches`
    );
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      const matches = await fsFetchJalurMatches(jalurId);
      return { version: getLocalVersion(), matches };
    }
    throw err;
  }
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

export async function fetchHeadToHead(
  jalurAId: string,
  jalurBId: string
): Promise<HeadToHeadResponse> {
  if (!jalurAId || !jalurBId || jalurAId === jalurBId) {
    throw new Error('Pilih dua jalur yang berbeda untuk melihat Head to Head.');
  }
  if (isStaticDeployment()) {
    const res = await fsFetchHeadToHead(jalurAId, jalurBId);
    return { version: getLocalVersion(), ...res };
  }
  try {
    return await sqlApiRequest<HeadToHeadResponse>(
      'GET',
      `/api/head-to-head?jalurA=${encodeURIComponent(jalurAId)}&jalurB=${encodeURIComponent(jalurBId)}`
    );
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      const res = await fsFetchHeadToHead(jalurAId, jalurBId);
      return { version: getLocalVersion(), ...res };
    }
    throw err;
  }
}

// --- Suggestions & Gamification & User Gallery Upload ---

export async function fetchMySuggestions(): Promise<{ items: Suggestion[] }> {
  if (isStaticDeployment()) {
    const items = await fsFetchMySuggestions();
    return { items };
  }
  try {
    return await sqlApiRequest<{ items: Suggestion[] }>('GET', '/api/suggestions/mine');
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      const items = await fsFetchMySuggestions();
      return { items };
    }
    throw err;
  }
}

export async function submitSuggestion(input: {
  subject: string;
  message: string;
}): Promise<{ id: string; version: number }> {
  const err = validateSuggestionInput(input);
  if (err) throw new Error(err);
  if (isStaticDeployment()) {
    const id = await fsSubmitSuggestion(input.subject, input.message);
    notifyDataMutated();
    return { id, version: getLocalVersion() };
  }
  try {
    return await sqlApiRequest<{ id: string; version: number }>('POST', '/api/suggestions', {
      subject: cleanStr(input.subject, SCHEMA_LIMITS.SUGGESTION_SUBJECT_MAX),
      message: cleanStr(input.message, SCHEMA_LIMITS.SUGGESTION_MESSAGE_MAX),
    });
  } catch (reqErr) {
    if (isBackendUnavailableError(reqErr)) {
      const id = await fsSubmitSuggestion(input.subject, input.message);
      notifyDataMutated();
      return { id, version: getLocalVersion() };
    }
    throw reqErr;
  }
}

export async function submitUserJalurPhoto(input: {
  jalurId: string;
  imageUrl: string;
  caption: string;
}): Promise<{ id: string; approvalStatus: ApprovalStatus; version: number }> {
  if (!isSafeImageUrl(input.imageUrl) || input.imageUrl.trim().length < 5) {
    throw new Error('URL atau unggahan gambar tidak valid.');
  }
  if (isStaticDeployment()) {
    const res = await fsAddJalurPhoto(input, false);
    notifyDataMutated();
    return { ...res, version: getLocalVersion() };
  }
  try {
    return await sqlApiRequest<{ id: string; approvalStatus: ApprovalStatus; version: number }>(
      'POST',
      `/api/jalur/${encodeURIComponent(input.jalurId)}/photos`,
      { imageUrl: input.imageUrl, caption: input.caption }
    );
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      const res = await fsAddJalurPhoto(input, false);
      notifyDataMutated();
      return { ...res, version: getLocalVersion() };
    }
    throw err;
  }
}

export async function fetchMyPredictions(): Promise<{ items: Prediction[] }> {
  if (isStaticDeployment()) {
    const items = await fsFetchMyPredictions();
    return { items };
  }
  try {
    return await sqlApiRequest<{ items: Prediction[] }>('GET', '/api/predictions');
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      const items = await fsFetchMyPredictions();
      return { items };
    }
    throw err;
  }
}

export async function submitMatchPrediction(input: {
  eventId: string;
  matchId: string;
  predictedJalurId: string;
}): Promise<{ id: string; version: number }> {
  if (isStaticDeployment()) {
    const id = await fsSubmitPrediction(input.eventId, input.matchId, input.predictedJalurId);
    notifyDataMutated();
    return { id, version: getLocalVersion() };
  }
  try {
    return await sqlApiRequest<{ id: string; version: number }>('POST', '/api/predictions', input);
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      const id = await fsSubmitPrediction(input.eventId, input.matchId, input.predictedJalurId);
      notifyDataMutated();
      return { id, version: getLocalVersion() };
    }
    throw err;
  }
}

export async function fetchMyRewardRedemptions(): Promise<{ items: RewardRedemption[] }> {
  if (isStaticDeployment()) {
    const items = await fsFetchMyRewardRedemptions();
    return { items };
  }
  try {
    return await sqlApiRequest<{ items: RewardRedemption[] }>('GET', '/api/rewards/redemptions');
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      const items = await fsFetchMyRewardRedemptions();
      return { items };
    }
    throw err;
  }
}

export async function redeemRewardItem(
  rewardId: string
): Promise<{ id: string; remainingPoints: number; version: number }> {
  if (isStaticDeployment()) {
    const res = await fsRedeemReward(rewardId);
    notifyDataMutated();
    return { ...res, version: getLocalVersion() };
  }
  try {
    return await sqlApiRequest<{ id: string; remainingPoints: number; version: number }>(
      'POST',
      '/api/rewards/redeem',
      { rewardId }
    );
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      const res = await fsRedeemReward(rewardId);
      notifyDataMutated();
      return { ...res, version: getLocalVersion() };
    }
    throw err;
  }
}

// --- Admin Read & Settings ---

export interface AdminOverviewResponse {
  version: number;
  users: UserProfile[];
  events: PacuEvent[];
  jalur: Jalur[];
  jalurPhotos: JalurPhoto[];
  announcements: Announcement[];
  auditLogs: AuditLog[];
  suggestions: Suggestion[];
  articles: Article[];
  landingConfig: LandingConfig;
  pdfWatermarkConfig: PdfWatermarkConfig;
  sponsorConfig: SponsorConfig;
  themeConfig: ThemeConfig;
  portalSettings: PortalSettingsConfig;
}

export async function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  const loadFromFirestore = async (): Promise<AdminOverviewResponse> => {
    const data = await fsFetchAdminOverview();
    return {
      version: getLocalVersion(),
      users: data.users,
      events: data.events,
      jalur: data.jalur,
      jalurPhotos: data.jalurPhotos,
      announcements: data.announcements,
      auditLogs: data.auditLogs,
      suggestions: data.suggestions,
      articles: data.articles,
      landingConfig: normalizeLandingConfig(data.landingConfig),
      pdfWatermarkConfig: normalizePdfWatermarkConfig(data.pdfWatermarkConfig),
      sponsorConfig: normalizeSponsorConfig(data.sponsorConfig),
      themeConfig: normalizeThemeConfig(data.themeConfig),
      portalSettings: normalizePortalSettings(data.portalSettings),
    };
  };
  if (isStaticDeployment()) {
    return loadFromFirestore();
  }
  try {
    const data = await sqlApiRequest<AdminOverviewResponse>('GET', '/api/admin/overview');
    return {
      ...data,
      suggestions: data.suggestions || [],
      articles: data.articles || [],
      landingConfig: normalizeLandingConfig(data.landingConfig),
      pdfWatermarkConfig: normalizePdfWatermarkConfig(data.pdfWatermarkConfig),
      sponsorConfig: normalizeSponsorConfig(data.sponsorConfig),
      themeConfig: normalizeThemeConfig(data.themeConfig),
      portalSettings: normalizePortalSettings(data.portalSettings),
    };
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      return loadFromFirestore();
    }
    throw err;
  }
}

export async function updateAdminSponsorConfig(
  input: Omit<SponsorConfig, 'updatedAt'>
): Promise<{ ok: boolean; sponsorConfig: SponsorConfig; version: number }> {
  const normalized = normalizeSponsorConfig({ ...input, updatedAt: Date.now() });
  if (isStaticDeployment()) {
    await fsSaveAppSetting(
      'sponsor',
      normalized as unknown as Record<string, unknown>,
      'Ubah Slot Sponsor',
      normalized.enabled ? 'Aktif' : 'Nonaktif',
      `Slot sponsor diperbarui (${normalized.sponsors.length} mitra).`
    );
    notifyDataMutated();
    return { ok: true, sponsorConfig: normalized, version: getLocalVersion() };
  }
  return sqlApiRequest<{ ok: boolean; sponsorConfig: SponsorConfig; version: number }>(
    'PUT',
    '/api/admin/sponsor',
    normalized
  );
}

export async function updateAdminThemeConfig(
  presetId: ThemePresetId,
  customColors?: CustomThemeColors
): Promise<{ ok: boolean; themeConfig: ThemeConfig; version: number }> {
  const normalized = normalizeThemeConfig({ presetId, customColors, updatedAt: Date.now() });
  if (isStaticDeployment()) {
    await fsSaveAppSetting(
      'theme',
      normalized as unknown as Record<string, unknown>,
      'Ubah Tema Warna Portal',
      normalized.presetId,
      normalized.presetId === 'custom'
        ? `Tema warna manual diterapkan (${normalized.customColors?.primary} / ${normalized.customColors?.accent}).`
        : `Tema warna diubah menjadi ${normalized.presetId}.`
    );
    notifyDataMutated();
    return { ok: true, themeConfig: normalized, version: getLocalVersion() };
  }
  return sqlApiRequest<{ ok: boolean; themeConfig: ThemeConfig; version: number }>(
    'PUT',
    '/api/admin/theme',
    normalized
  );
}

export async function updateAdminPortalSettings(
  input: Omit<PortalSettingsConfig, 'updatedAt'>
): Promise<{ ok: boolean; portalSettings: PortalSettingsConfig; version: number }> {
  const normalized = normalizePortalSettings({ ...input, updatedAt: Date.now() });
  if (isStaticDeployment()) {
    await fsSaveAppSetting(
      'portal',
      normalized as unknown as Record<string, unknown>,
      'Ubah Pengaturan Portal Publik & Beranda',
      normalized.publicEventsEnabled ? 'Publik Aktif' : 'Wajib Login',
      'Pengaturan akses publik & CTA beranda diperbarui.'
    );
    notifyDataMutated();
    return { ok: true, portalSettings: normalized, version: getLocalVersion() };
  }
  return sqlApiRequest<{ ok: boolean; portalSettings: PortalSettingsConfig; version: number }>(
    'PUT',
    '/api/admin/portal-settings',
    normalized
  );
}

export async function updateAdminPdfWatermarkConfig(
  input: Omit<PdfWatermarkConfig, 'updatedAt'>
): Promise<{ ok: boolean; pdfWatermarkConfig: PdfWatermarkConfig; version: number }> {
  const normalized = normalizePdfWatermarkConfig({ ...input, updatedAt: Date.now() });
  if (isStaticDeployment()) {
    await fsSaveAppSetting(
      'watermark',
      normalized as unknown as Record<string, unknown>,
      'Ubah Pengaturan Kop, Warna & Watermark PDF',
      normalized.kopHeaderLine || normalized.text,
      'Pengaturan kop, warna ekspor, dan watermark PDF diperbarui.'
    );
    notifyDataMutated();
    return { ok: true, pdfWatermarkConfig: normalized, version: getLocalVersion() };
  }
  return sqlApiRequest<{ ok: boolean; pdfWatermarkConfig: PdfWatermarkConfig; version: number }>(
    'PUT',
    '/api/admin/watermark',
    normalized
  );
}

export async function resetAdminPdfWatermarkConfig(): Promise<{
  ok: boolean;
  pdfWatermarkConfig: PdfWatermarkConfig;
  version: number;
}> {
  if (isStaticDeployment()) {
    const resetCfg: PdfWatermarkConfig = { ...DEFAULT_PDF_WATERMARK_CONFIG, updatedAt: Date.now() };
    await fsSaveAppSetting(
      'watermark',
      resetCfg as unknown as Record<string, unknown>,
      'Reset Pengaturan Kop, Warna & Watermark PDF',
      DEFAULT_PDF_WATERMARK_CONFIG.text,
      'Pengaturan kop, warna ekspor, dan watermark PDF dikembalikan ke bawaan.'
    );
    notifyDataMutated();
    return { ok: true, pdfWatermarkConfig: resetCfg, version: getLocalVersion() };
  }
  return sqlApiRequest<{ ok: boolean; pdfWatermarkConfig: PdfWatermarkConfig; version: number }>(
    'POST',
    '/api/admin/watermark/reset'
  );
}

export async function updateAdminLandingConfig(
  input: Omit<LandingConfig, 'updatedAt'>
): Promise<{ ok: boolean; landingConfig: LandingConfig; version: number }> {
  const errMsg = validateLandingInput(input);
  if (errMsg) throw new Error(errMsg);
  const normalized = normalizeLandingConfig({ ...input, updatedAt: Date.now() });
  if (isStaticDeployment()) {
    await fsSaveAppSetting(
      'landing',
      normalized as unknown as Record<string, unknown>,
      'Ubah Tampilan Beranda',
      normalized.brandTitle,
      'Tampilan & foto beranda diperbarui.'
    );
    notifyDataMutated();
    return { ok: true, landingConfig: normalized, version: getLocalVersion() };
  }
  return sqlApiRequest<{ ok: boolean; landingConfig: LandingConfig; version: number }>(
    'PUT',
    '/api/admin/landing',
    normalized
  );
}

export async function resetAdminLandingConfig(): Promise<{
  ok: boolean;
  landingConfig: LandingConfig;
  version: number;
}> {
  if (isStaticDeployment()) {
    const resetCfg: LandingConfig = { ...DEFAULT_LANDING_CONFIG, updatedAt: Date.now() };
    await fsSaveAppSetting(
      'landing',
      resetCfg as unknown as Record<string, unknown>,
      'Reset Tampilan Beranda',
      DEFAULT_LANDING_CONFIG.brandTitle,
      'Tampilan beranda dikembalikan ke bawaan.'
    );
    notifyDataMutated();
    return { ok: true, landingConfig: resetCfg, version: getLocalVersion() };
  }
  return sqlApiRequest<{ ok: boolean; landingConfig: LandingConfig; version: number }>(
    'POST',
    '/api/admin/landing/reset'
  );
}

// --- Admin Users Management ---

export async function adminSetUserApproval(
  targetUid: string,
  approvalStatus: ApprovalStatus
): Promise<void> {
  if (isStaticDeployment()) {
    await fsSetUserApproval(targetUid, approvalStatus);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('POST', `/api/admin/users/${encodeURIComponent(targetUid)}/approval`, {
    approvalStatus,
  });
}

export async function adminToggleUserRole(targetUid: string, role: UserRole): Promise<void> {
  if (isStaticDeployment()) {
    await fsToggleUserRole(targetUid, role);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('POST', `/api/admin/users/${encodeURIComponent(targetUid)}/role`, { role });
}

export async function adminToggleUserStatus(
  targetUid: string,
  status: AccountStatus
): Promise<void> {
  if (isStaticDeployment()) {
    await fsToggleUserStatus(targetUid, status);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('POST', `/api/admin/users/${encodeURIComponent(targetUid)}/status`, { status });
}

export async function adminUpdateUserDepartment(
  targetUid: string,
  department: string
): Promise<void> {
  const cleaned = cleanStr(department, SCHEMA_LIMITS.DEPARTMENT_MAX);
  if (isStaticDeployment()) {
    await fsUpdateUserDepartment(targetUid, cleaned);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('PATCH', `/api/admin/users/${encodeURIComponent(targetUid)}/department`, {
    department: cleaned,
  });
}

export async function adminUpdateUserPhoto(
  targetUid: string,
  photoURL: string
): Promise<void> {
  const cleaned = cleanStr(photoURL, SCHEMA_LIMITS.IMAGE_URL_MAX);
  if (cleaned && !isSafeImageUrl(cleaned)) {
    throw new Error('Format URL atau unggahan foto profil tidak valid.');
  }
  if (isStaticDeployment()) {
    await fsUpdateUserPhoto(targetUid, cleaned);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('PATCH', `/api/admin/users/${encodeURIComponent(targetUid)}/photo`, {
    photoURL: cleaned,
  });
}

export async function adminDeleteUser(targetUid: string): Promise<void> {
  if (isStaticDeployment()) {
    await fsDeleteUser(targetUid);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('DELETE', `/api/admin/users/${encodeURIComponent(targetUid)}`);
}

export async function adminSetUserPassword(targetUid: string, newPassword: string): Promise<void> {
  const errMsg = 'Pengaturan kata sandi lokal memerlukan server backend aktif.';
  if (isStaticDeployment()) {
    throw new Error(errMsg);
  }
  try {
    await sqlApiRequest('POST', `/api/admin/users/${encodeURIComponent(targetUid)}/password`, {
      newPassword,
    });
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      throw new Error(errMsg);
    }
    throw err;
  }
}

// --- Jalur, Tukang & Photos ---

export interface ParsedJalurDraft {
  namaJalur: string;
  desaAsal: string;
  kecamatanAsal: string;
  kabupatenAsal: string;
  alamatSingkat?: string;
  fotoUrl?: string;
  daftarTukang?: TukangMember[];
}

function parseJalurTextDeterministic(rawText: string, defaultKabupaten = ''): ParsedJalurDraft[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\d+[.)\-\s]+/, '').trim())
    .filter((line) => line.length >= 3);

  const fallbackKab = cleanStr(defaultKabupaten, SCHEMA_LIMITS.KABUPATEN_MAX) || 'Kuantan Singingi';
  const items: ParsedJalurDraft[] = [];

  for (const line of lines.slice(0, 120)) {
    const dashSplit = line.split(/\s+[-–—]\s+/);
    const namaRaw = dashSplit[0]?.trim() || '';
    const rest = dashSplit.slice(1).join(', ').trim();
    const commaParts = (rest || line)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const namaJalur = cleanStr(dashSplit.length > 1 ? namaRaw : commaParts[0] || line, SCHEMA_LIMITS.JALUR_NAME_MAX);
    const areaParts = dashSplit.length > 1 ? commaParts : commaParts.slice(1);
    const cleanPrefix = (val: string, re: RegExp) => val.replace(re, '').trim();

    let desa = cleanPrefix(areaParts[0] || '', /^(desa|kel\.?|kelurahan)\s+/i);
    let kec = cleanPrefix(areaParts[1] || '', /^(kec\.?|kecamatan)\s+/i);
    let kab = cleanPrefix(areaParts[2] || '', /^(kab\.?|kabupaten)\s+/i);

    if (!desa) desa = '-';
    if (!kec) kec = '-';
    if (!kab) kab = fallbackKab;

    if (namaJalur.length >= 2) {
      items.push({
        namaJalur,
        desaAsal: cleanStr(desa.length >= 2 ? desa : `${desa} `, SCHEMA_LIMITS.DESA_MAX) || 'Desa',
        kecamatanAsal: cleanStr(kec.length >= 2 ? kec : `${kec} `, SCHEMA_LIMITS.KECAMATAN_MAX) || 'Kecamatan',
        kabupatenAsal: cleanStr(kab, SCHEMA_LIMITS.KABUPATEN_MAX) || fallbackKab,
        alamatSingkat: cleanStr(
          [desa, kec].filter((x) => x && x !== '-').join(', '),
          SCHEMA_LIMITS.ALAMAT_SINGKAT_MAX
        ),
      });
    }
  }
  return items;
}

export async function aiParseJalurText(
  rawText: string,
  defaultKabupaten?: string
): Promise<{ items: ParsedJalurDraft[] }> {
  if (!isStaticDeployment()) {
    try {
      const data = await sqlApiRequest<{ items?: ParsedJalurDraft[] }>(
        'POST',
        '/api/admin/jalur/ai-parse',
        { rawText, defaultKabupaten: defaultKabupaten || '' }
      );
      if (data && Array.isArray(data.items) && data.items.length > 0) {
        return { items: data.items };
      }
    } catch {
      // Fall back cleanly to deterministic parser
    }
  }
  return { items: parseJalurTextDeterministic(rawText, defaultKabupaten) };
}

export async function recalculateAllJalurPoints(): Promise<void> {
  if (isStaticDeployment()) {
    await fsRecalculateAllJalurPoints();
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('POST', '/api/admin/jalur/recalculate');
}

export async function bulkImportJalur(
  items: ParsedJalurDraft[]
): Promise<{ createdCount: number; version: number }> {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Tidak ada data jalur untuk diimpor.');
  }
  if (isStaticDeployment()) {
    const createdCount = await fsBulkImportJalur(items);
    notifyDataMutated();
    return { createdCount, version: getLocalVersion() };
  }
  try {
    return await sqlApiRequest<{ createdCount: number; version: number }>(
      'POST',
      '/api/admin/jalur/bulk',
      { items }
    );
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      const createdCount = await fsBulkImportJalur(items);
      notifyDataMutated();
      return { createdCount, version: getLocalVersion() };
    }
    throw err;
  }
}

export async function createJalur(input: {
  namaJalur: string;
  desaAsal: string;
  kecamatanAsal: string;
  kabupatenAsal: string;
  alamatSingkat?: string;
  fotoUrl?: string;
  daftarTukang?: TukangMember[];
}): Promise<string> {
  const err = validateJalurInput(input);
  if (err) throw new Error(err);
  if (isStaticDeployment()) {
    const id = await fsCreateJalur(input);
    notifyDataMutated();
    return id;
  }
  const data = await sqlApiRequest<{ id: string }>('POST', '/api/admin/jalur', input);
  return data.id;
}

export async function updateJalur(
  jalurId: string,
  input: {
    namaJalur: string;
    desaAsal: string;
    kecamatanAsal: string;
    kabupatenAsal: string;
    alamatSingkat?: string;
    fotoUrl?: string;
    daftarTukang?: TukangMember[];
  }
): Promise<void> {
  const err = validateJalurInput(input);
  if (err) throw new Error(err);
  if (isStaticDeployment()) {
    await fsUpdateJalur(jalurId, input);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('PATCH', `/api/admin/jalur/${encodeURIComponent(jalurId)}`, input);
}

export async function adminUpdateJalurTukang(
  jalurId: string,
  daftarTukang: TukangMember[]
): Promise<void> {
  if (isStaticDeployment()) {
    await fsUpdateJalurTukang(jalurId, daftarTukang);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('PATCH', `/api/admin/jalur/${encodeURIComponent(jalurId)}/tukang`, {
    daftarTukang,
  });
}

export async function deleteJalur(jalurId: string): Promise<void> {
  if (isStaticDeployment()) {
    await fsDeleteJalur(jalurId);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('DELETE', `/api/admin/jalur/${encodeURIComponent(jalurId)}`);
}

export async function addJalurPhoto(input: {
  jalurId: string;
  imageUrl: string;
  caption: string;
}): Promise<string> {
  if (!isSafeImageUrl(input.imageUrl) || input.imageUrl.trim().length < 5) {
    throw new Error('URL atau unggahan gambar tidak valid.');
  }
  if (isStaticDeployment()) {
    const res = await fsAddJalurPhoto(input, true);
    notifyDataMutated();
    return res.id;
  }
  const data = await sqlApiRequest<{ id: string }>(
    'POST',
    `/api/admin/jalur/${encodeURIComponent(input.jalurId)}/photos`,
    { imageUrl: input.imageUrl, caption: input.caption }
  );
  return data.id;
}

export async function adminSetJalurPhotoApproval(
  photoId: string,
  approvalStatus: ApprovalStatus
): Promise<void> {
  if (isStaticDeployment()) {
    await fsSetJalurPhotoApproval(photoId, approvalStatus);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('PATCH', `/api/admin/jalur-photos/${encodeURIComponent(photoId)}/approval`, {
    approvalStatus,
  });
}

export async function deleteJalurPhoto(photoId: string): Promise<void> {
  if (isStaticDeployment()) {
    await fsDeleteJalurPhoto(photoId);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('DELETE', `/api/admin/jalur-photos/${encodeURIComponent(photoId)}`);
}

// --- Events, Rounds, Matches, Champions & Import ---

export async function createPacuEvent(input: {
  namaIven: string;
  lokasi: string;
  tanggalMulai: string;
  tanggalSelesai?: string;
  fotoUrl?: string;
  description?: string;
  streamUrl?: string;
  estimatedJalurCount?: number;
  winPoints: number;
  status: EventStatus;
  predictionsClosed?: boolean;
  predictionsCloseAt?: number | null;
}): Promise<string> {
  const err = validateEventInput(input);
  if (err) throw new Error(err);
  if (isStaticDeployment()) {
    const id = await fsCreatePacuEvent(input);
    notifyDataMutated();
    return id;
  }
  const data = await sqlApiRequest<{ id: string }>('POST', '/api/admin/events', input);
  return data.id;
}

export async function updatePacuEvent(
  eventId: string,
  input: {
    namaIven: string;
    lokasi: string;
    tanggalMulai: string;
    tanggalSelesai?: string;
    fotoUrl?: string;
    description?: string;
    streamUrl?: string;
    estimatedJalurCount?: number;
    winPoints: number;
    status: EventStatus;
    predictionsClosed?: boolean;
    predictionsCloseAt?: number | null;
  }
): Promise<void> {
  const err = validateEventInput(input);
  if (err) throw new Error(err);
  if (isStaticDeployment()) {
    await fsUpdatePacuEvent(eventId, input);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('PATCH', `/api/admin/events/${encodeURIComponent(eventId)}`, input);
}

export async function adminUpdateEventDetails(
  eventId: string,
  input: {
    description?: string;
    streamUrl?: string;
    estimatedJalurCount?: number;
    bookingSlots?: EventBookingSlot[];
    eventGallery?: EventGalleryItem[];
    predictionsClosed?: boolean;
    predictionsCloseAt?: number | null;
  }
): Promise<void> {
  if (isStaticDeployment()) {
    await fsUpdateEventDetails(eventId, input);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('PUT', `/api/admin/events/${encodeURIComponent(eventId)}/details`, input);
}

export async function adminUpdateEventChampions(
  eventId: string,
  champions: EventChampionEntry[],
  markFinished = false
): Promise<void> {
  if (isStaticDeployment()) {
    await fsUpdateEventChampions(eventId, champions, markFinished);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('PUT', `/api/admin/events/${encodeURIComponent(eventId)}/champions`, {
    champions,
    markFinished,
  });
}

export async function adminImportEventDraw(
  eventId: string,
  roundId: string,
  rows: Array<{
    matchOrder?: number;
    kiriId?: string;
    kiriName?: string;
    kananId?: string;
    kananName?: string;
    isBay?: boolean;
    matchType?: MatchType;
    winnerSide?: WinnerSide;
    keterangan?: string;
  }>
): Promise<{ importedCount: number }> {
  if (isStaticDeployment()) {
    const importedCount = await fsImportEventDraw(eventId, roundId, rows);
    notifyDataMutated();
    return { importedCount };
  }
  const data = await sqlApiRequest<{ importedCount: number }>(
    'POST',
    `/api/admin/events/${encodeURIComponent(eventId)}/import-draw`,
    { roundId, rows }
  );
  return { importedCount: data.importedCount };
}

export async function deletePacuEvent(eventId: string): Promise<void> {
  if (isStaticDeployment()) {
    await fsDeletePacuEvent(eventId);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('DELETE', `/api/admin/events/${encodeURIComponent(eventId)}`);
}

export async function updateEventParticipants(
  eventId: string,
  participantIds: string[]
): Promise<void> {
  const cleanIds = Array.from(new Set(participantIds.filter((x) => typeof x === 'string' && x.trim())));
  if (isStaticDeployment()) {
    await fsUpdateEventParticipants(eventId, cleanIds);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest(
    'PUT',
    `/api/admin/events/${encodeURIComponent(eventId)}/participants`,
    { participantIds: cleanIds }
  );
}

export async function createNextRound(
  eventId: string,
  roundNumber: number,
  roundName: string,
  dayNumber = 1
): Promise<string> {
  const cleanedName = cleanStr(roundName, SCHEMA_LIMITS.ROUND_NAME_MAX) || `Putaran ke-${roundNumber}`;
  const validDay = Math.max(1, Math.min(30, Math.round(Number(dayNumber) || 1)));
  if (isStaticDeployment()) {
    const id = await fsCreateNextRound(eventId, roundNumber, cleanedName, validDay);
    notifyDataMutated();
    return id;
  }
  const data = await sqlApiRequest<{ id: string }>(
    'POST',
    `/api/admin/events/${encodeURIComponent(eventId)}/rounds`,
    { roundNumber, roundName: cleanedName, dayNumber: validDay }
  );
  return data.id;
}

export async function renamePacuRound(
  roundId: string,
  roundName: string,
  dayNumber?: number,
  roundNumber?: number
): Promise<void> {
  const cleanedName = cleanStr(roundName, SCHEMA_LIMITS.ROUND_NAME_MAX);
  if (cleanedName.length < SCHEMA_LIMITS.ROUND_NAME_MIN) {
    throw new Error('Nama putaran minimal 2 karakter.');
  }
  if (isStaticDeployment()) {
    await fsRenamePacuRound(roundId, cleanedName, dayNumber, roundNumber);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('PATCH', `/api/admin/rounds/${encodeURIComponent(roundId)}`, {
    roundName: cleanedName,
    ...(dayNumber !== undefined ? { dayNumber } : {}),
    ...(roundNumber !== undefined ? { roundNumber } : {}),
  });
}

export async function updateRoundJalurSlots(
  roundId: string,
  jumlahJalur: number
): Promise<{
  ok: boolean;
  jumlahJalur: number;
  totalHilir: number;
  hasOddBay: boolean;
  version: number;
}> {
  if (!Number.isInteger(jumlahJalur) || jumlahJalur < 1 || jumlahJalur > 200) {
    throw new Error('Jumlah jalur harus berupa bilangan bulat antara 1 hingga 200.');
  }
  if (isStaticDeployment()) {
    const res = await fsUpdateRoundJalurSlots(roundId, jumlahJalur);
    notifyDataMutated();
    return res;
  }
  return sqlApiRequest<{
    ok: boolean;
    jumlahJalur: number;
    totalHilir: number;
    hasOddBay: boolean;
    version: number;
  }>('PUT', `/api/admin/rounds/${encodeURIComponent(roundId)}/slots`, { jumlahJalur });
}

export async function createManualMatch(input: {
  eventId: string;
  roundId: string;
  roundNumber: number;
  matchOrder: number;
  kiriId?: string;
  kananId?: string;
  isBay?: boolean;
  matchType?: MatchType;
  keterangan?: string;
}): Promise<void> {
  const kiriId = (input.kiriId || '').trim();
  const kananId = (input.kananId || '').trim();
  if (kiriId && kananId && kiriId === kananId) {
    throw new Error('Jalan Kiri dan Jalan Kanan tidak boleh sama.');
  }
  if (isStaticDeployment()) {
    await fsCreateManualMatch(input);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('POST', `/api/admin/events/${encodeURIComponent(input.eventId)}/matches`, {
    roundId: input.roundId,
    roundNumber: input.roundNumber,
    matchOrder: input.matchOrder,
    kiriId,
    kananId,
    isBay: Boolean(input.isBay),
    matchType: input.matchType || 'regular',
    keterangan: input.keterangan || '',
  });
}

export async function updateMatchLanes(
  matchId: string,
  input: { kiriId?: string; kananId?: string; isBay?: boolean; matchOrder?: number }
): Promise<void> {
  if (isStaticDeployment()) {
    await fsUpdateMatchLanes(matchId, input);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('PUT', `/api/admin/matches/${encodeURIComponent(matchId)}/lanes`, input);
}

export async function assignMatchOpponent(
  matchId: string,
  input: { kananId?: string; isBay?: boolean }
): Promise<void> {
  if (isStaticDeployment()) {
    await fsAssignMatchOpponent(matchId, input);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('PATCH', `/api/admin/matches/${encodeURIComponent(matchId)}/opponent`, input);
}

export async function updateMatchNote(matchId: string, keterangan: string): Promise<void> {
  const cleanNote = cleanStr(keterangan, SCHEMA_LIMITS.MATCH_NOTE_MAX);
  if (isStaticDeployment()) {
    await fsUpdateMatchNote(matchId, cleanNote);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('PATCH', `/api/admin/matches/${encodeURIComponent(matchId)}/note`, {
    keterangan: cleanNote,
  });
}

export async function updateMatchType(matchId: string, matchType: MatchType): Promise<void> {
  if (isStaticDeployment()) {
    await fsUpdateMatchType(matchId, matchType);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('PATCH', `/api/admin/matches/${encodeURIComponent(matchId)}/match-type`, {
    matchType,
  });
}

export async function swapMatchSides(matchId: string): Promise<void> {
  if (isStaticDeployment()) {
    await fsSwapMatchSides(matchId);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('POST', `/api/admin/matches/${encodeURIComponent(matchId)}/swap`);
}

export async function setMatchWinner(
  matchId: string,
  winnerSide: 'kiri' | 'kanan' | 'none'
): Promise<void> {
  if (isStaticDeployment()) {
    await fsSetMatchWinner(matchId, winnerSide);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('POST', `/api/admin/matches/${encodeURIComponent(matchId)}/winner`, {
    winnerSide,
  });
}

export async function setMatchRacing(
  matchId: string,
  isRacing: boolean
): Promise<{ ok: boolean; isRacing: boolean; version: number }> {
  if (isStaticDeployment()) {
    await fsSetMatchRacing(matchId, isRacing);
    notifyDataMutated();
    return { ok: true, isRacing, version: getLocalVersion() };
  }
  return sqlApiRequest<{ ok: boolean; isRacing: boolean; version: number }>(
    'PATCH',
    `/api/admin/matches/${encodeURIComponent(matchId)}/racing`,
    { isRacing }
  );
}

export async function deletePacuMatch(matchId: string): Promise<void> {
  if (isStaticDeployment()) {
    await fsDeletePacuMatch(matchId);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('DELETE', `/api/admin/matches/${encodeURIComponent(matchId)}`);
}

export async function crownEventChampion(
  eventId: string,
  championId: string,
  championName: string
): Promise<void> {
  if (isStaticDeployment()) {
    await fsCrownEventChampion(eventId, championId, championName);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('POST', `/api/admin/events/${encodeURIComponent(eventId)}/champion`, {
    championId,
    championName,
  });
}

// --- Announcements, Suggestions & Articles Admin ---

export async function adminCreateAnnouncement(input: {
  title: string;
  content: string;
  category: AnnouncementCategory;
  published: boolean;
}): Promise<string> {
  const err = validateAnnouncementInput(input);
  if (err) throw new Error(err);
  if (isStaticDeployment()) {
    const id = await fsCreateAnnouncement(input);
    notifyDataMutated();
    return id;
  }
  const data = await sqlApiRequest<{ id: string }>('POST', '/api/admin/announcements', input);
  return data.id;
}

export async function adminToggleAnnouncementPublish(
  id: string,
  published: boolean
): Promise<void> {
  if (isStaticDeployment()) {
    await fsToggleAnnouncementPublish(id, published);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('PATCH', `/api/admin/announcements/${encodeURIComponent(id)}`, {
    published: Boolean(published),
  });
}

export async function adminDeleteAnnouncement(id: string): Promise<void> {
  if (isStaticDeployment()) {
    await fsDeleteAnnouncement(id);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('DELETE', `/api/admin/announcements/${encodeURIComponent(id)}`);
}

export async function adminFetchSuggestions(): Promise<{ items: Suggestion[] }> {
  if (isStaticDeployment()) {
    const items = await fsFetchAdminSuggestions();
    return { items };
  }
  try {
    return await sqlApiRequest<{ items: Suggestion[] }>('GET', '/api/admin/suggestions');
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      const items = await fsFetchAdminSuggestions();
      return { items };
    }
    throw err;
  }
}

export async function adminUpdateSuggestionStatus(
  id: string,
  status: SuggestionStatus
): Promise<void> {
  if (isStaticDeployment()) {
    await fsUpdateSuggestionStatus(id, status);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('PATCH', `/api/admin/suggestions/${encodeURIComponent(id)}`, { status });
}

export async function adminDeleteSuggestion(id: string): Promise<void> {
  if (isStaticDeployment()) {
    await fsDeleteSuggestion(id);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('DELETE', `/api/admin/suggestions/${encodeURIComponent(id)}`);
}

export async function adminCreateArticle(input: {
  title: string;
  category: ArticleCategory;
  summary: string;
  content: string;
  imageUrl?: string;
  published: boolean;
}): Promise<string> {
  const err = validateArticleInput(input);
  if (err) throw new Error(err);
  if (isStaticDeployment()) {
    const id = await fsCreateArticle(input);
    notifyDataMutated();
    return id;
  }
  const data = await sqlApiRequest<{ id: string }>('POST', '/api/admin/articles', input);
  return data.id;
}

export async function adminUpdateArticle(
  id: string,
  input: Partial<{
    title: string;
    category: ArticleCategory;
    summary: string;
    content: string;
    imageUrl: string;
    published: boolean;
  }>
): Promise<void> {
  if (input.category !== undefined) {
    const cleanCat = input.category.trim();
    if (
      cleanCat.length < SCHEMA_LIMITS.ARTICLE_CATEGORY_MIN ||
      cleanCat.length > SCHEMA_LIMITS.ARTICLE_CATEGORY_MAX
    ) {
      throw new Error(
        `Kategori artikel harus antara ${SCHEMA_LIMITS.ARTICLE_CATEGORY_MIN} hingga ${SCHEMA_LIMITS.ARTICLE_CATEGORY_MAX} karakter.`
      );
    }
  }
  if (isStaticDeployment()) {
    await fsUpdateArticle(id, input);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('PATCH', `/api/admin/articles/${encodeURIComponent(id)}`, input);
}

export async function adminDeleteArticle(id: string): Promise<void> {
  if (isStaticDeployment()) {
    await fsDeleteArticle(id);
    notifyDataMutated();
    return;
  }
  await sqlApiRequest('DELETE', `/api/admin/articles/${encodeURIComponent(id)}`);
}

export async function adminGenerateMatchSummaryDraft(event: PacuEvent, eventMatches: PacuMatch[]): Promise<{
  title: string;
  category: ArticleCategory;
  summary: string;
  content: string;
  imageUrl: string;
}> {
  if (!isStaticDeployment()) {
    try {
      const data = await sqlApiRequest<{
        draft: {
          title: string;
          category: ArticleCategory;
          summary: string;
          content: string;
          imageUrl: string;
        };
      }>('POST', '/api/admin/articles/generate-summary', { eventId: event.id });
      if (data?.draft) return data.draft;
    } catch {
      // fallback to local deterministic builder
    }
  }
  const decided = eventMatches.filter((m) => m.winnerSide === 'kiri' || m.winnerSide === 'kanan');
  const kiriWins = decided.filter((m) => m.winnerSide === 'kiri').length;
  const kananWins = decided.filter((m) => m.winnerSide === 'kanan').length;
  const highlights = decided
    .slice(0, 6)
    .map(
      (m) =>
        `• Hilir ${m.matchOrder} (Putaran ${m.roundNumber}): ${m.jalurKiriName} vs ${m.jalurKananName} — Pemenang: ${m.winnerJalurName}`
    )
    .join('\n');

  const summary = `Rekap resmi ${event.namaIven} di ${event.lokasi}: ${event.participantIds.length} jalur bertanding, ${decided.length} hilir selesai dengan statistik Jalan Kiri ${kiriWins} menang vs Jalan Kanan ${kananWins} menang.`;
  return {
    title: `Laporan Hasil ${event.namaIven}: ${
      event.championJalurName ? `${event.championJalurName} Juara` : `${decided.length} Hilir Tuntas`
    }`.slice(0, SCHEMA_LIMITS.ARTICLE_TITLE_MAX),
    category: 'Berita',
    summary: summary.slice(0, SCHEMA_LIMITS.ARTICLE_SUMMARY_MAX),
    content: `${summary}\n\n${
      event.championJalurName ? `Podium Utama diraih oleh jalur ${event.championJalurName}.\n\n` : ''
    }Ringkasan Hilir Terakhir:\n${highlights || 'Belum ada hilir yang diputuskan.'}`,
    imageUrl: event.fotoUrl || '/src/assets/images/event_pacu_banner_1796617677098.jpg',
  };
}

export async function fetchAdminDatabaseStats(): Promise<DatabaseQuotaReport> {
  if (!isStaticDeployment()) {
    return sqlApiRequest<DatabaseQuotaReport>('GET', '/api/admin/database-stats');
  }
  const overview = await fsFetchAdminOverview();
  const payload = await fetchAdminDatabaseBackupPayload();
  const estBytes = new Blob([JSON.stringify(payload)]).size;
  const tables = [
    { table: 'users', label: 'Akun Pengguna', rowCount: overview.users.length, sizeBytes: new Blob([JSON.stringify(overview.users)]).size },
    { table: 'jalur', label: 'Master Jalur & Tukang', rowCount: overview.jalur.length, sizeBytes: new Blob([JSON.stringify(overview.jalur)]).size },
    { table: 'jalur_photos', label: 'Galeri Foto Jalur', rowCount: overview.jalurPhotos.length, sizeBytes: new Blob([JSON.stringify(overview.jalurPhotos)]).size },
    { table: 'events', label: 'Data Iven & Juara', rowCount: overview.events.length, sizeBytes: new Blob([JSON.stringify(overview.events)]).size },
    { table: 'rounds', label: 'Putaran Undian', rowCount: payload.rounds.length, sizeBytes: new Blob([JSON.stringify(payload.rounds)]).size },
    { table: 'matches', label: 'Bagan Hilir Pacu', rowCount: payload.matches.length, sizeBytes: new Blob([JSON.stringify(payload.matches)]).size },
    { table: 'articles', label: 'Artikel Media', rowCount: overview.articles.length, sizeBytes: new Blob([JSON.stringify(overview.articles)]).size },
    { table: 'announcements', label: 'Pengumuman Panitia', rowCount: overview.announcements.length, sizeBytes: new Blob([JSON.stringify(overview.announcements)]).size },
    { table: 'suggestions', label: 'Saran Masuk', rowCount: overview.suggestions.length, sizeBytes: new Blob([JSON.stringify(overview.suggestions)]).size },
    { table: 'audit_logs', label: 'Log Aktivitas Admin', rowCount: overview.auditLogs.length, sizeBytes: new Blob([JSON.stringify(overview.auditLogs)]).size },
    { table: 'app_settings', label: 'Pengaturan Portal & Tema', rowCount: 5, sizeBytes: new Blob([JSON.stringify(payload.appSettings)]).size },
  ];
  const userTablesBytes = tables.reduce((sum, t) => sum + t.sizeBytes, 0);
  const largeDocs: Array<{ collection: string; id: string; label: string; sizeBytes: number }> = [];
  let largestDoc: { collection: string; id: string; label: string; sizeBytes: number } | null = null;
  const inspectRec = (col: string, id: string, label: string, rec: unknown) => {
    const sz = new Blob([JSON.stringify(rec)]).size;
    if (!largestDoc || sz > largestDoc.sizeBytes) largestDoc = { collection: col, id, label, sizeBytes: sz };
    if (sz >= 150000) largeDocs.push({ collection: col, id, label, sizeBytes: sz });
  };
  for (const j of payload.jalur) inspectRec('jalur', j.id, j.namaJalur, j);
  for (const e of payload.events) inspectRec('events', e.id, e.namaIven, e);
  for (const a of payload.articles) inspectRec('articles', a.id, a.title, a);
  for (const u of payload.users) inspectRec('users', u.uid, u.displayName, u);
  inspectRec('app_settings', 'landing', 'Konfigurasi Beranda', payload.appSettings.landing);
  inspectRec('app_settings', 'sponsor', 'Konfigurasi Sponsor', payload.appSettings.sponsor);

  return {
    engine: 'Firebase Firestore (Mode Statis)',
    databaseName: 'ai-studio-155c2f1f-65bb-4b17-8b5b-1a1b91c75067',
    totalBytes: estBytes,
    userTablesBytes,
    totalRows: tables.reduce((sum, t) => sum + t.rowCount, 0),
    estimatedBackupBytes: estBytes,
    largestDoc,
    largeDocsCount: largeDocs.length,
    largeDocs: largeDocs.slice(0, 15),
    tables,
    checkedAt: Date.now(),
  };
}

export async function fetchAdminDatabaseBackupPayload(): Promise<FirebaseExportPayload> {
  if (!isStaticDeployment()) {
    return fetchFirebaseExportFromServer();
  }
  const overview = await fsFetchAdminOverview();
  const draws = await Promise.all(overview.events.map((e) => fsFetchEventDraw(e.id).catch(() => ({ rounds: [], matches: [] }))));
  const rounds = draws.flatMap((d) => d.rounds);
  const matches = draws.flatMap((d) => d.matches);
  const wm = await fsFetchWatermarkConfig();
  return {
    version: getLocalVersion(),
    users: overview.users,
    jalur: overview.jalur,
    jalurPhotos: overview.jalurPhotos,
    events: overview.events,
    rounds,
    matches,
    announcements: overview.announcements,
    suggestions: overview.suggestions,
    articles: overview.articles,
    predictions: [],
    rewardRedemptions: [],
    auditLogs: overview.auditLogs,
    appSettings: {
      landing: { ...DEFAULT_LANDING_CONFIG, ...(overview.landingConfig || {}) },
      watermark: { ...DEFAULT_PDF_WATERMARK_CONFIG, ...(wm || {}) },
      sponsor: { ...DEFAULT_SPONSOR_CONFIG, ...(overview.sponsorConfig || {}) },
      theme: { ...DEFAULT_THEME_CONFIG, ...(overview.themeConfig || {}) },
      portal: normalizePortalSettingsConfig(overview.portalSettings),
    },
  };
}

export async function restoreAdminDatabaseBackup(
  payload: FirebaseExportPayload
): Promise<DatabaseRestoreResult> {
  if (!isStaticDeployment()) {
    const res = await sqlApiRequest<DatabaseRestoreResult>('POST', '/api/admin/database-restore', payload);
    notifyDataMutated();
    return res;
  }
  const summary = await syncExportPayloadToFirestore(payload);
  notifyDataMutated();
  return {
    restoredAt: summary.syncedAt,
    counts: {
      appSettings: summary.counts.appSettings,
      users: summary.counts.users,
      jalur: summary.counts.jalur,
      jalurPhotos: summary.counts.jalurPhotos,
      events: summary.counts.events,
      rounds: summary.counts.rounds,
      matches: summary.counts.matches,
      announcements: summary.counts.announcements,
      articles: summary.counts.articles,
      suggestions: summary.counts.suggestions,
      predictions: summary.counts.predictions,
      rewardRedemptions: summary.counts.rewardRedemptions,
    },
  };
}

// --- Google Sheets & Apps Script Auto-Sync API ---

export interface AppsScriptPublicStatus {
  enabled: boolean;
  scriptUrl: string;
  envWebhookActive: boolean;
  envSecretActive: boolean;
  hasSecret: boolean;
  spreadsheetId: string;
  spreadsheetUrl: string;
  autoHydrateOnEmpty: boolean;
  lastSyncedAt: number | null;
  lastSyncStatus: 'idle' | 'syncing' | 'ok' | 'error';
  lastSyncMessage: string | null;
  lastSyncedCounts: Record<string, number> | null;
  syncInFlight: boolean;
}

export async function fetchAppsScriptStatus(): Promise<AppsScriptPublicStatus> {
  return sqlApiRequest<AppsScriptPublicStatus>('GET', '/api/admin/apps-script/status');
}

export async function saveAppsScriptConfig(input: {
  enabled?: boolean;
  scriptUrl?: string;
  secretToken?: string;
  clearSecret?: boolean;
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  autoHydrateOnEmpty?: boolean;
}): Promise<AppsScriptPublicStatus> {
  return sqlApiRequest<AppsScriptPublicStatus>('PUT', '/api/admin/apps-script/config', input);
}

export async function testAppsScriptConnection(input?: {
  scriptUrl?: string;
  secretToken?: string;
}): Promise<{
  ok: true;
  spreadsheetId: string;
  spreadsheetName: string;
  spreadsheetUrl: string;
  tabs: string[];
  status: AppsScriptPublicStatus;
}> {
  return sqlApiRequest('POST', '/api/admin/apps-script/test', input || {});
}

export async function triggerAppsScriptSyncNow(): Promise<{
  ok: true;
  status: AppsScriptPublicStatus;
  counts: Record<string, number>;
}> {
  return sqlApiRequest('POST', '/api/admin/apps-script/sync-now');
}

export async function pullAndRestoreFromAppsScript(): Promise<{
  ok: true;
  result: DatabaseRestoreResult;
  status: AppsScriptPublicStatus;
}> {
  const res = await sqlApiRequest<{
    ok: true;
    result: DatabaseRestoreResult;
    status: AppsScriptPublicStatus;
  }>('POST', '/api/admin/apps-script/pull-restore');
  notifyDataMutated();
  return res;
}

export async function fetchAdminSheetsOAuthToken(): Promise<{
  accessToken: string | null;
  expiresAt: number | null;
}> {
  if (isStaticDeployment()) {
    return { accessToken: null, expiresAt: null };
  }
  return sqlApiRequest<{ accessToken: string | null; expiresAt: number | null }>(
    'GET',
    '/api/admin/google-sheets/token'
  );
}

export async function saveAdminSheetsOAuthToken(
  accessToken: string
): Promise<{ ok: boolean; expiresAt: number }> {
  if (isStaticDeployment()) {
    return { ok: false, expiresAt: 0 };
  }
  return sqlApiRequest<{ ok: boolean; expiresAt: number }>(
    'PUT',
    '/api/admin/google-sheets/token',
    { accessToken }
  );
}

export async function clearAdminSheetsOAuthToken(): Promise<void> {
  if (isStaticDeployment()) return;
  await sqlApiRequest('DELETE', '/api/admin/google-sheets/token').catch(() => {});
}
