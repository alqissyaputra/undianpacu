import React, { useEffect, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Eye,
  FileText,
  GitBranch,
  Globe,
  Lock,
  Megaphone,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Type,
  Users,
} from 'lucide-react';
import { JALUR_FONT_OPTIONS, THEME_PRESET_OPTIONS, useTheme } from '../context/ThemeContext';
import {
  resetAdminLandingConfig,
  updateAdminLandingConfig,
  updateAdminPortalSettings,
  updateAdminSponsorConfig,
  updateAdminThemeConfig,
} from '../lib/apiService';
import { formatDateTime } from '../lib/format';
import {
  clampJalurFontScale,
  computeThemeCssVars,
  formatJalurDisplayName,
  JALUR_TEXT_TRANSFORM_OPTIONS,
  resolveJalurFontCss,
  resolveThemeColors,
  sanitizeHexColor,
} from '../lib/themeUtils';
import { SCHEMA_LIMITS, validateLandingInput } from '../lib/validation';
import DEFAULT_HERO_IMAGE_PATH from '../assets/images/pacu_hero_crimson_gold_1796619009897.jpg';
import {
  CustomThemeColors,
  DEFAULT_ARTICLE_CATEGORIES,
  DEFAULT_CUSTOM_THEME_COLORS,
  DEFAULT_LANDING_CONFIG,
  DEFAULT_PORTAL_SETTINGS,
  DEFAULT_TUKANG_CATEGORIES,
  LandingConfig,
  PortalSettingsConfig,
  SponsorConfig,
  SponsorItem,
  ThemeConfig,
  ThemePresetId,
} from '../types/models';
import { ImagePickerField } from './ImagePickerField';
import { DEFAULT_JALUR_IMAGE, SafeMediaImage } from './SafeMediaImage';

interface LandingAppearancePanelProps {
  config: LandingConfig;
  sponsorConfig: SponsorConfig;
  themeConfig: ThemeConfig;
  portalSettings: PortalSettingsConfig;
  loading: boolean;
  onSaved: (next: LandingConfig) => void;
  onSavedSponsor: (next: SponsorConfig) => void;
  onSavedTheme: (next: ThemeConfig) => void;
  onSavedPortalSettings: (next: PortalSettingsConfig) => void;
}

export function LandingAppearancePanel({
  config,
  sponsorConfig,
  themeConfig,
  portalSettings,
  loading,
  onSaved,
  onSavedSponsor,
  onSavedTheme,
  onSavedPortalSettings,
}: LandingAppearancePanelProps) {
  const { applyThemeSelection, applyJalurTypography, setDefaultJalurPhotoUrl } = useTheme();

  // --- Unified Portal Settings Draft (#9, #20 + Tukang Title/Categories + All Titles/Copy) ---
  const toPortalDraft = (
    src: PortalSettingsConfig
  ): Omit<PortalSettingsConfig, 'updatedAt'> => {
    const { updatedAt: _omit, ...rest } = { ...DEFAULT_PORTAL_SETTINGS, ...src };
    return {
      ...rest,
      tukangCategories:
        Array.isArray(src.tukangCategories) && src.tukangCategories.length > 0
          ? [...src.tukangCategories]
          : [...DEFAULT_TUKANG_CATEGORIES],
      articleCategories:
        Array.isArray(src.articleCategories) && src.articleCategories.length > 0
          ? [...src.articleCategories]
          : [...DEFAULT_ARTICLE_CATEGORIES],
    };
  };

  const [portalDraft, setPortalDraft] = useState<Omit<PortalSettingsConfig, 'updatedAt'>>(() =>
    toPortalDraft(portalSettings)
  );
  const [newTukangCategory, setNewTukangCategory] = useState('');
  const [newArticleCategory, setNewArticleCategory] = useState('');
  const [copySubTab, setCopySubTab] = useState<'nav' | 'beranda' | 'pages' | 'event' | 'jalur'>('nav');
  const [portalBusy, setPortalBusy] = useState(false);
  const [portalNotice, setPortalNotice] = useState<string | null>(null);
  const [tukangNotice, setTukangNotice] = useState<string | null>(null);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const [typographyNotice, setTypographyNotice] = useState<string | null>(null);

  // --- Theme Color Preset & Manual Custom (#11) ---
  const [activePreset, setActivePreset] = useState<ThemePresetId>(themeConfig.presetId);
  const [customDraft, setCustomDraft] = useState<CustomThemeColors>(() => ({
    ...DEFAULT_CUSTOM_THEME_COLORS,
    ...(themeConfig.customColors || {}),
  }));
  const [themeBusy, setThemeBusy] = useState(false);
  const [themeNotice, setThemeNotice] = useState<string | null>(null);

  // --- Top Sponsor Slot (#7) ---
  const [sponsorEnabled, setSponsorEnabled] = useState(sponsorConfig.enabled);
  const [sponsorBannerTitle, setSponsorBannerTitle] = useState(sponsorConfig.bannerTitle);
  const [sponsorBannerSubtitle, setSponsorBannerSubtitle] = useState(sponsorConfig.bannerSubtitle);
  const [sponsorsList, setSponsorsList] = useState<SponsorItem[]>(sponsorConfig.sponsors);
  const [newSpName, setNewSpName] = useState('');
  const [newSpTier, setNewSpTier] = useState<'utama' | 'pendukung'>('pendukung');
  const [newSpTagline, setNewSpTagline] = useState('');
  const [newSpImg, setNewSpImg] = useState('');
  const [newSpLink, setNewSpLink] = useState('');
  const [sponsorBusy, setSponsorBusy] = useState(false);
  const [sponsorNotice, setSponsorNotice] = useState<string | null>(null);

  // --- Landing Hero & Copy ---
  const [brandTitle, setBrandTitle] = useState(config.brandTitle);
  const [heroKicker, setHeroKicker] = useState(config.heroKicker);
  const [heroTitle, setHeroTitle] = useState(config.heroTitle);
  const [heroDescription, setHeroDescription] = useState(config.heroDescription);
  const [noticeText, setNoticeText] = useState(config.noticeText);
  const [heroImageUrl, setHeroImageUrl] = useState(config.heroImageUrl);
  const [heroImageAlt, setHeroImageAlt] = useState(config.heroImageAlt);
  const [showPhotoOverlay, setShowPhotoOverlay] = useState(config.showPhotoOverlay);
  const [heroOverlayKicker, setHeroOverlayKicker] = useState(config.heroOverlayKicker);
  const [heroOverlayText, setHeroOverlayText] = useState(config.heroOverlayText);
  const [showFeatureCards, setShowFeatureCards] = useState(config.showFeatureCards);
  const [card1Title, setCard1Title] = useState(config.card1Title);
  const [card1Description, setCard1Description] = useState(config.card1Description);
  const [card2Title, setCard2Title] = useState(config.card2Title);
  const [card2Description, setCard2Description] = useState(config.card2Description);
  const [card3Title, setCard3Title] = useState(config.card3Title);
  const [card3Description, setCard3Description] = useState(config.card3Description);
  const [footerLeftText, setFooterLeftText] = useState(config.footerLeftText);
  const [footerRightText, setFooterRightText] = useState(config.footerRightText);

  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const applyConfigToDraft = (src: LandingConfig) => {
    setBrandTitle(src.brandTitle);
    setHeroKicker(src.heroKicker);
    setHeroTitle(src.heroTitle);
    setHeroDescription(src.heroDescription);
    setNoticeText(src.noticeText);
    setHeroImageUrl(src.heroImageUrl);
    setHeroImageAlt(src.heroImageAlt);
    setShowPhotoOverlay(src.showPhotoOverlay);
    setHeroOverlayKicker(src.heroOverlayKicker);
    setHeroOverlayText(src.heroOverlayText);
    setShowFeatureCards(src.showFeatureCards);
    setCard1Title(src.card1Title);
    setCard1Description(src.card1Description);
    setCard2Title(src.card2Title);
    setCard2Description(src.card2Description);
    setCard3Title(src.card3Title);
    setCard3Description(src.card3Description);
    setFooterLeftText(src.footerLeftText);
    setFooterRightText(src.footerRightText);
  };

  useEffect(() => {
    applyConfigToDraft(config);
  }, [config]);

  useEffect(() => {
    setPortalDraft(toPortalDraft(portalSettings));
  }, [portalSettings]);

  useEffect(() => {
    setActivePreset(themeConfig.presetId);
    setCustomDraft({
      ...DEFAULT_CUSTOM_THEME_COLORS,
      ...(themeConfig.customColors || {}),
    });
  }, [themeConfig]);

  useEffect(() => {
    setSponsorEnabled(sponsorConfig.enabled);
    setSponsorBannerTitle(sponsorConfig.bannerTitle);
    setSponsorBannerSubtitle(sponsorConfig.bannerSubtitle);
    setSponsorsList(sponsorConfig.sponsors);
  }, [sponsorConfig]);

  const persistPortalDraft = async (
    draftOverride?: Omit<PortalSettingsConfig, 'updatedAt'>,
    target: 'portal' | 'tukang' | 'copy' | 'typography' = 'portal'
  ) => {
    const payload = draftOverride || portalDraft;
    setPortalBusy(true);
    setPortalNotice(null);
    setTukangNotice(null);
    setCopyNotice(null);
    setTypographyNotice(null);
    setError(null);
    try {
      const res = await updateAdminPortalSettings(payload);
      onSavedPortalSettings(res.portalSettings);
      applyJalurTypography(
        res.portalSettings.jalurFontFamily,
        res.portalSettings.jalurFontScale,
        res.portalSettings.jalurUseAlphabetOnly,
        res.portalSettings.jalurTextTransform
      );
      setDefaultJalurPhotoUrl(res.portalSettings.defaultJalurPhotoUrl || '');
      if (target === 'tukang') {
        setTukangNotice(
          `Judul "${res.portalSettings.tukangSectionTitle}" dan ${res.portalSettings.tukangCategories.length} kategori berhasil disimpan.`
        );
      } else if (target === 'copy') {
        setCopyNotice('Semua judul dan tulisan portal berhasil disimpan dan langsung aktif.');
      } else if (target === 'typography') {
        const fontLabel =
          JALUR_FONT_OPTIONS.find((f) => f.id === res.portalSettings.jalurFontFamily)?.name ||
          res.portalSettings.jalurFontFamily;
        const alphaLabel = res.portalSettings.jalurUseAlphabetOnly
          ? ' · Hanya Huruf Alphabet (A–Z)'
          : ' · Semua Karakter';
        const caseLabel =
          JALUR_TEXT_TRANSFORM_OPTIONS.find((c) => c.id === res.portalSettings.jalurTextTransform)
            ?.label || 'Sesuai Asli';
        setTypographyNotice(
          `Tampilan nama jalur disimpan: "${fontLabel}" (${res.portalSettings.jalurFontScale}%${alphaLabel} · ${caseLabel}).`
        );
      } else {
        setPortalNotice(
          payload.publicEventsEnabled
            ? 'Pengaturan portal disimpan: Iven dan data portal tampil untuk semua pengunjung tanpa login.'
            : 'Pengaturan portal disimpan: Pengunjung wajib login dan di-ACC untuk membuka iven.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan portal.');
    } finally {
      setPortalBusy(false);
    }
  };

  const handleSavePortalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistPortalDraft(undefined, 'portal');
  };

  const handleAddTukangCategory = () => {
    const clean = newTukangCategory.trim().slice(0, 60);
    if (!clean) return;
    if (portalDraft.tukangCategories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setNewTukangCategory('');
      return;
    }
    setPortalDraft((prev) => ({
      ...prev,
      tukangCategories: [...prev.tukangCategories, clean],
    }));
    setNewTukangCategory('');
  };

  const handleAddArticleCategory = () => {
    const clean = newArticleCategory.trim().slice(0, 60);
    if (clean.length < 2) return;
    if (portalDraft.articleCategories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setNewArticleCategory('');
      return;
    }
    setPortalDraft((prev) => ({
      ...prev,
      articleCategories: [...prev.articleCategories, clean],
    }));
    setNewArticleCategory('');
  };

  const handleResetAllTitlesAndCategories = async () => {
    const resetDraft: Omit<PortalSettingsConfig, 'updatedAt'> = {
      ...toPortalDraft(DEFAULT_PORTAL_SETTINGS),
      publicEventsEnabled: portalDraft.publicEventsEnabled,
      nextEventTitleOverride: portalDraft.nextEventTitleOverride,
      nextEventDateOverride: portalDraft.nextEventDateOverride,
      jalurFontFamily: portalDraft.jalurFontFamily,
      jalurFontScale: portalDraft.jalurFontScale,
      jalurUseAlphabetOnly: portalDraft.jalurUseAlphabetOnly,
      jalurTextTransform: portalDraft.jalurTextTransform,
      defaultJalurPhotoUrl: portalDraft.defaultJalurPhotoUrl,
    };
    setPortalDraft(resetDraft);
    await persistPortalDraft(resetDraft, 'copy');
  };

  const handleSelectThemePreset = async (presetId: ThemePresetId) => {
    setActivePreset(presetId);
    applyThemeSelection(presetId, customDraft);
    setThemeBusy(true);
    setThemeNotice(null);
    setError(null);
    try {
      const res = await updateAdminThemeConfig(presetId, customDraft);
      onSavedTheme(res.themeConfig);
      const label = THEME_PRESET_OPTIONS.find((o) => o.id === presetId)?.name || presetId;
      setThemeNotice(`Tema warna portal berhasil diubah ke "${label}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan tema warna.');
    } finally {
      setThemeBusy(false);
    }
  };

  const handleCopyActivePresetToManual = () => {
    const baseColors = resolveThemeColors(
      activePreset === 'custom' ? 'navy-gold' : activePreset,
      customDraft
    );
    setCustomDraft(baseColors);
    setThemeNotice(
      'Warna dari preset aktif disalin ke editor manual. Silakan sesuaikan lalu klik Terapkan Tema Manual.'
    );
  };

  const handleSaveCustomTheme = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: CustomThemeColors = {
      primary: sanitizeHexColor(customDraft.primary, DEFAULT_CUSTOM_THEME_COLORS.primary),
      accent: sanitizeHexColor(customDraft.accent, DEFAULT_CUSTOM_THEME_COLORS.accent),
      pageBg: sanitizeHexColor(
        customDraft.pageBg,
        DEFAULT_CUSTOM_THEME_COLORS.pageBg || '#F8FAFC'
      ),
      darkPageBg: sanitizeHexColor(
        customDraft.darkPageBg,
        DEFAULT_CUSTOM_THEME_COLORS.darkPageBg || '#070D19'
      ),
    };
    setCustomDraft(cleaned);
    setActivePreset('custom');
    applyThemeSelection('custom', cleaned);
    setThemeBusy(true);
    setThemeNotice(null);
    setError(null);
    try {
      const res = await updateAdminThemeConfig('custom', cleaned);
      onSavedTheme(res.themeConfig);
      setThemeNotice(
        `Tema warna manual (${cleaned.primary} / ${cleaned.accent}) berhasil disimpan dan langsung aktif di seluruh portal.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan tema warna manual.');
    } finally {
      setThemeBusy(false);
    }
  };

  const handleAddSponsor = () => {
    if (!newSpName.trim()) return;
    setSponsorsList((prev) => [
      ...prev,
      {
        id: `sp_${Date.now()}`,
        name: newSpName.trim(),
        tier: newSpTier,
        tagline: newSpTagline.trim(),
        imageUrl: newSpImg.trim(),
        linkUrl: newSpLink.trim(),
      },
    ]);
    setNewSpName('');
    setNewSpTagline('');
    setNewSpImg('');
    setNewSpLink('');
  };

  const handleSaveSponsors = async (e: React.FormEvent) => {
    e.preventDefault();
    setSponsorBusy(true);
    setSponsorNotice(null);
    setError(null);
    try {
      const res = await updateAdminSponsorConfig({
        enabled: sponsorEnabled,
        bannerTitle: sponsorBannerTitle.trim(),
        bannerSubtitle: sponsorBannerSubtitle.trim(),
        sponsors: sponsorsList,
      });
      onSavedSponsor(res.sponsorConfig);
      setSponsorNotice(
        sponsorEnabled
          ? 'Slot sponsor atas web berhasil diperbarui dan ditampilkan.'
          : 'Slot sponsor atas web dinonaktifkan.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan sponsor.');
    } finally {
      setSponsorBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const validationErr = validateLandingInput({
      brandTitle,
      heroTitle,
      heroDescription,
      heroImageUrl,
    });
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setBusy(true);
    try {
      const res = await updateAdminLandingConfig({
        brandTitle: brandTitle.trim(),
        heroKicker: heroKicker.trim(),
        heroTitle: heroTitle.trim(),
        heroDescription: heroDescription.trim(),
        noticeText: noticeText.trim(),
        heroImageUrl: heroImageUrl.trim(),
        heroImageAlt: heroImageAlt.trim() || DEFAULT_LANDING_CONFIG.heroImageAlt,
        showPhotoOverlay,
        heroOverlayKicker: heroOverlayKicker.trim(),
        heroOverlayText: heroOverlayText.trim(),
        showFeatureCards,
        card1Title: card1Title.trim() || DEFAULT_LANDING_CONFIG.card1Title,
        card1Description: card1Description.trim() || DEFAULT_LANDING_CONFIG.card1Description,
        card2Title: card2Title.trim() || DEFAULT_LANDING_CONFIG.card2Title,
        card2Description: card2Description.trim() || DEFAULT_LANDING_CONFIG.card2Description,
        card3Title: card3Title.trim() || DEFAULT_LANDING_CONFIG.card3Title,
        card3Description: card3Description.trim() || DEFAULT_LANDING_CONFIG.card3Description,
        footerLeftText: footerLeftText.trim() || DEFAULT_LANDING_CONFIG.footerLeftText,
        footerRightText: footerRightText.trim() || DEFAULT_LANDING_CONFIG.footerRightText,
      });
      onSaved(res.landingConfig);
      setConfirmReset(false);
      setNotice('Tampilan Beranda dan halaman masuk berhasil disimpan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan tampilan.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await resetAdminLandingConfig();
      onSaved(res.landingConfig);
      applyConfigToDraft(res.landingConfig);
      setConfirmReset(false);
      setNotice('Tampilan beranda dikembalikan ke pengaturan bawaan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengembalikan tampilan bawaan.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="h-6 w-56 bg-slate-200/70 dark:bg-slate-800 rounded animate-pulse" />
        <div className="h-44 bg-slate-200/70 dark:bg-slate-800 rounded animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Tema Warna, Slot Sponsor, Akses Publik &amp; Beranda
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Atur skema warna portal, slot sponsor bagian atas, akses iven tanpa login, serta teks dan foto Beranda utama.
          </p>
        </div>
        {config.updatedAt ? (
          <span className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
            Diperbarui: {formatDateTime(config.updatedAt)}
          </span>
        ) : null}
      </div>

      {error && (
        <div className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 dark:text-red-200 dark:bg-red-950/60 rounded-xl">
          {error}
        </div>
      )}

      {/* #11: TEMA WARNA PORTAL (BERBAGAI WARNA OLEH ADMIN) */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Palette className="w-5 h-5 text-theme-accent" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Tema Warna Portal (Berlaku untuk Semua Pengunjung)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pilih palet warna utama portal. Perubahan langsung diterapkan di seluruh halaman.
              </p>
            </div>
          </div>
          {themeBusy && <span className="text-xs text-theme-accent font-semibold">Menyimpan...</span>}
        </div>

        <div className="p-6 space-y-6">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Pilihan Preset Warna ({THEME_PRESET_OPTIONS.length} Tema Siap Pakai)
              </p>
              {activePreset === 'custom' && (
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded bg-theme-soft text-theme-primary border">
                  Saat Ini Menggunakan Tema Manual
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
              {THEME_PRESET_OPTIONS.map((opt) => {
                const selected = activePreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={themeBusy}
                    onClick={() => void handleSelectThemePreset(opt.id)}
                    className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                      selected
                        ? 'border-amber-500 ring-2 ring-amber-400/50 bg-theme-soft'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 hover:border-amber-400/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-5 h-5 rounded-md border border-white/40 shadow-xs"
                          style={{ backgroundColor: opt.primarySwatch }}
                        />
                        <span
                          className="w-5 h-5 rounded-md border border-white/40 shadow-xs"
                          style={{ backgroundColor: opt.accentSwatch }}
                        />
                      </div>
                      {selected && <Check className="w-4 h-4 text-theme-primary" />}
                    </div>
                    <p className="font-display text-xs font-bold text-slate-900 dark:text-white leading-snug">
                      {opt.name}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400 leading-snug line-clamp-2">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Manual Custom Color Theme Builder */}
          <form
            onSubmit={(e) => void handleSaveCustomTheme(e)}
            className={`p-5 rounded-xl border space-y-4 ${
              activePreset === 'custom'
                ? 'border-amber-500 ring-2 ring-amber-400/40 bg-theme-soft'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Atur Tema Warna Manual (Kustom)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pilih kombinasi warna utama, aksen, dan latar halaman sesuka hati menggunakan pemilih warna atau kode HEX.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyActivePresetToManual}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Salin dari Preset</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Warna Utama (Primary)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Pilih Warna Utama"
                    value={sanitizeHexColor(customDraft.primary, '#1E3A8A')}
                    onChange={(e) =>
                      setCustomDraft((prev) => ({ ...prev, primary: e.target.value.toUpperCase() }))
                    }
                    className="w-10 h-9 p-0.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer shrink-0"
                  />
                  <input
                    type="text"
                    value={customDraft.primary}
                    maxLength={7}
                    onChange={(e) =>
                      setCustomDraft((prev) => ({ ...prev, primary: e.target.value.toUpperCase() }))
                    }
                    placeholder="#1E3A8A"
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Warna Aksen / Sorotan
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Pilih Warna Aksen"
                    value={sanitizeHexColor(customDraft.accent, '#F59E0B')}
                    onChange={(e) =>
                      setCustomDraft((prev) => ({ ...prev, accent: e.target.value.toUpperCase() }))
                    }
                    className="w-10 h-9 p-0.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer shrink-0"
                  />
                  <input
                    type="text"
                    value={customDraft.accent}
                    maxLength={7}
                    onChange={(e) =>
                      setCustomDraft((prev) => ({ ...prev, accent: e.target.value.toUpperCase() }))
                    }
                    placeholder="#F59E0B"
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Latar Halaman Terang
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Pilih Latar Terang"
                    value={sanitizeHexColor(customDraft.pageBg, '#F8FAFC')}
                    onChange={(e) =>
                      setCustomDraft((prev) => ({ ...prev, pageBg: e.target.value.toUpperCase() }))
                    }
                    className="w-10 h-9 p-0.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer shrink-0"
                  />
                  <input
                    type="text"
                    value={customDraft.pageBg || '#F8FAFC'}
                    maxLength={7}
                    onChange={(e) =>
                      setCustomDraft((prev) => ({ ...prev, pageBg: e.target.value.toUpperCase() }))
                    }
                    placeholder="#F8FAFC"
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Latar Halaman Gelap
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Pilih Latar Gelap"
                    value={sanitizeHexColor(customDraft.darkPageBg, '#070D19')}
                    onChange={(e) =>
                      setCustomDraft((prev) => ({
                        ...prev,
                        darkPageBg: e.target.value.toUpperCase(),
                      }))
                    }
                    className="w-10 h-9 p-0.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer shrink-0"
                  />
                  <input
                    type="text"
                    value={customDraft.darkPageBg || '#070D19'}
                    maxLength={7}
                    onChange={(e) =>
                      setCustomDraft((prev) => ({
                        ...prev,
                        darkPageBg: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="#070D19"
                    className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-500 dark:text-slate-400">Pratinjau:</span>
                <span
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold shadow-xs"
                  style={{
                    backgroundColor: sanitizeHexColor(customDraft.primary, '#1E3A8A'),
                    color: computeThemeCssVars('custom', customDraft)['--theme-on-primary'],
                  }}
                >
                  <span>Tombol Utama</span>
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{
                      backgroundColor: sanitizeHexColor(customDraft.accent, '#F59E0B'),
                    }}
                  />
                </span>
              </div>

              <button
                type="submit"
                disabled={themeBusy}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold bg-theme-primary disabled:opacity-50 rounded-lg cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{themeBusy ? 'Menyimpan...' : 'Terapkan & Simpan Tema Manual'}</span>
              </button>
            </div>
          </form>

          {themeNotice && (
            <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>{themeNotice}</span>
            </p>
          )}
        </div>
      </section>

      {/* TAMPILAN NAMA JALUR: JENIS & UKURAN FONT */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Type className="w-5 h-5 text-theme-accent shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Tampilan Nama Jalur (Jenis &amp; Ukuran Font)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Atur besar kecil huruf dan jenis font nama jalur di bagan undian, profil jalur, klasemen, dan direktori. Font bawaan saat ini adalah Bricolage Grotesque (100%).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const nextDraft: Omit<PortalSettingsConfig, 'updatedAt'> = {
                ...portalDraft,
                jalurFontFamily: DEFAULT_PORTAL_SETTINGS.jalurFontFamily,
                jalurFontScale: DEFAULT_PORTAL_SETTINGS.jalurFontScale,
                jalurUseAlphabetOnly: DEFAULT_PORTAL_SETTINGS.jalurUseAlphabetOnly,
                jalurTextTransform: DEFAULT_PORTAL_SETTINGS.jalurTextTransform,
              };
              setPortalDraft(nextDraft);
              applyJalurTypography(
                DEFAULT_PORTAL_SETTINGS.jalurFontFamily,
                DEFAULT_PORTAL_SETTINGS.jalurFontScale,
                DEFAULT_PORTAL_SETTINGS.jalurUseAlphabetOnly,
                DEFAULT_PORTAL_SETTINGS.jalurTextTransform
              );
              void persistPortalDraft(nextDraft, 'typography');
            }}
            disabled={portalBusy}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Kembalikan Font Bawaan</span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void persistPortalDraft(undefined, 'typography');
          }}
          className="p-6 space-y-6"
        >
          {/* Pratinjau Langsung Nama Jalur */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Pratinjau Tampilan Nama Jalur di Bagan Undian &amp; Profil
              </span>
              <span className="font-mono text-theme-accent font-bold tabular-nums">
                {JALUR_FONT_OPTIONS.find((f) => f.id === portalDraft.jalurFontFamily)?.name ||
                  'Bricolage Grotesque'}{' '}
                · {clampJalurFontScale(portalDraft.jalurFontScale)}% ·{' '}
                {portalDraft.jalurUseAlphabetOnly ? 'Alphabet (A–Z)' : 'Semua Karakter'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-11 gap-3 items-center bg-white dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="md:col-span-5">
                <p className="text-[10px] font-bold uppercase text-red-600 dark:text-red-400">
                  Jalan Kiri
                </p>
                <p
                  className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-snug"
                  style={{
                    fontFamily: resolveJalurFontCss(portalDraft.jalurFontFamily),
                    fontSize: `${((18 * clampJalurFontScale(portalDraft.jalurFontScale)) / 100).toFixed(1)}px`,
                  }}
                >
                  {formatJalurDisplayName(
                    'Putri Mandi Suka Maju 01',
                    portalDraft.jalurUseAlphabetOnly,
                    portalDraft.jalurTextTransform
                  )}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Desa Suka Maju, Kec. Kuantan Tengah
                </p>
              </div>
              <div className="md:col-span-1 text-center font-mono text-xs font-bold text-theme-accent">
                VS
              </div>
              <div className="md:col-span-5 md:text-right">
                <p className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400">
                  Jalan Kanan
                </p>
                <p
                  className="text-base sm:text-lg font-extrabold text-emerald-700 dark:text-emerald-400 leading-snug"
                  style={{
                    fontFamily: resolveJalurFontCss(portalDraft.jalurFontFamily),
                    fontSize: `${((18 * clampJalurFontScale(portalDraft.jalurFontScale)) / 100).toFixed(1)}px`,
                  }}
                >
                  {formatJalurDisplayName(
                    'Tulang Bawang Tuah Keramat #2',
                    portalDraft.jalurUseAlphabetOnly,
                    portalDraft.jalurTextTransform
                  )}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Desa Seberang Taluk, Kec. Kuantan Tengah
                </p>
              </div>
            </div>
          </div>

          {/* Pilihan Jenis Font */}
          <div className="space-y-3">
            <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Pilih Jenis Font Nama Jalur
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {JALUR_FONT_OPTIONS.map((font) => {
                const selected = portalDraft.jalurFontFamily === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    onClick={() => {
                      setPortalDraft((prev) => ({ ...prev, jalurFontFamily: font.id }));
                      applyJalurTypography(
                        font.id,
                        portalDraft.jalurFontScale,
                        portalDraft.jalurUseAlphabetOnly,
                        portalDraft.jalurTextTransform
                      );
                    }}
                    className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                      selected
                        ? 'border-amber-500 ring-2 ring-amber-400/50 bg-theme-soft'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 hover:border-amber-400/60'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-theme-accent">
                          {font.badge}
                        </span>
                        {selected && <Check className="w-4 h-4 text-theme-primary shrink-0" />}
                      </div>
                      <p
                        className="text-base font-extrabold text-slate-900 dark:text-white leading-snug"
                        style={{ fontFamily: font.cssStack }}
                      >
                        Keramat Jati
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        {font.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                        {font.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pengaturan Besar / Kecil Huruf */}
          <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Ukuran Besar / Kecil Nama Jalur ({clampJalurFontScale(portalDraft.jalurFontScale)}%)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pilih ukuran cepat atau geser pengatur persentase (80% – 150%). Nilai bawaan 100%.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: 'Kecil (85%)', val: 85 },
                  { label: 'Normal (100%)', val: 100 },
                  { label: 'Agak Besar (115%)', val: 115 },
                  { label: 'Besar (130%)', val: 130 },
                  { label: 'Sangat Besar (145%)', val: 145 },
                ].map((preset) => {
                  const active = clampJalurFontScale(portalDraft.jalurFontScale) === preset.val;
                  return (
                    <button
                      key={preset.val}
                      type="button"
                      onClick={() => {
                        setPortalDraft((prev) => ({ ...prev, jalurFontScale: preset.val }));
                        applyJalurTypography(
                          portalDraft.jalurFontFamily,
                          preset.val,
                          portalDraft.jalurUseAlphabetOnly,
                          portalDraft.jalurTextTransform
                        );
                      }}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-theme-primary border-transparent'
                          : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs font-mono text-slate-500 shrink-0">80%</span>
              <input
                type="range"
                min={80}
                max={150}
                step={5}
                aria-label="Skala ukuran huruf nama jalur"
                value={clampJalurFontScale(portalDraft.jalurFontScale)}
                onChange={(e) => {
                  const nextScale = clampJalurFontScale(Number(e.target.value));
                  setPortalDraft((prev) => ({ ...prev, jalurFontScale: nextScale }));
                  applyJalurTypography(
                    portalDraft.jalurFontFamily,
                    nextScale,
                    portalDraft.jalurUseAlphabetOnly,
                    portalDraft.jalurTextTransform
                  );
                }}
                className="flex-1 accent-amber-500 cursor-pointer"
              />
              <span className="text-xs font-mono text-slate-500 shrink-0">150%</span>
            </div>
          </div>

          {/* Aturan Huruf Alphabet & Kapitalisasi Nama Jalur */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Aturan Huruf Alphabet Nama Jalur
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Atur apakah tampilan nama jalur menyaring hanya huruf alphabet (A–Z) atau menampilkan seluruh karakter asli (angka, tanda baca, simbol).
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPortalDraft((prev) => ({ ...prev, jalurUseAlphabetOnly: false }));
                    applyJalurTypography(
                      portalDraft.jalurFontFamily,
                      portalDraft.jalurFontScale,
                      false,
                      portalDraft.jalurTextTransform
                    );
                  }}
                  className={`p-3 text-left rounded-xl border transition-colors cursor-pointer ${
                    !portalDraft.jalurUseAlphabetOnly
                      ? 'bg-theme-primary border-transparent'
                      : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <p className="text-xs font-bold">Semua Karakter</p>
                  <p className="text-[11px] opacity-85 mt-0.5">Tampilkan angka, tanda kutip &amp; simbol asli</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPortalDraft((prev) => ({ ...prev, jalurUseAlphabetOnly: true }));
                    applyJalurTypography(
                      portalDraft.jalurFontFamily,
                      portalDraft.jalurFontScale,
                      true,
                      portalDraft.jalurTextTransform
                    );
                  }}
                  className={`p-3 text-left rounded-xl border transition-colors cursor-pointer ${
                    portalDraft.jalurUseAlphabetOnly
                      ? 'bg-theme-primary border-transparent'
                      : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <p className="text-xs font-bold">Hanya Huruf Alphabet (A–Z)</p>
                  <p className="text-[11px] opacity-85 mt-0.5">Hanya menampilkan huruf alphabet &amp; spasi</p>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Format Kapitalisasi Huruf Alphabet
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Pilih gaya penulisan huruf pada nama jalur di seluruh halaman portal.
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                {JALUR_TEXT_TRANSFORM_OPTIONS.map((opt) => {
                  const active = (portalDraft.jalurTextTransform || 'none') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setPortalDraft((prev) => ({ ...prev, jalurTextTransform: opt.id }));
                        applyJalurTypography(
                          portalDraft.jalurFontFamily,
                          portalDraft.jalurFontScale,
                          portalDraft.jalurUseAlphabetOnly,
                          opt.id
                        );
                      }}
                      className={`p-2.5 text-left rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'bg-theme-primary border-transparent'
                          : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <p className="text-xs font-bold">{opt.label}</p>
                      <p className="text-[11px] opacity-85 mt-0.5 line-clamp-2">{opt.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Foto Profil Default Jalur (untuk Jalur tanpa foto khusus) */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Foto Profil Default Jalur (Belum Punya Foto)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Foto ini otomatis muncul di profil, direktori, klasemen, dan bagan untuk semua jalur yang belum memiliki foto profil khusus.
                </p>
              </div>
              {portalDraft.defaultJalurPhotoUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setPortalDraft((prev) => ({ ...prev, defaultJalurPhotoUrl: '' }))
                  }
                  className="text-xs font-semibold text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                >
                  Pakai Foto Bawaan Aplikasi
                </button>
              )}
            </div>
            <div className="max-w-md">
              <ImagePickerField
                label="Gambar Default Jalur (Opsional)"
                value={portalDraft.defaultJalurPhotoUrl || ''}
                onChange={(nextUrl) =>
                  setPortalDraft((prev) => ({ ...prev, defaultJalurPhotoUrl: nextUrl }))
                }
                fallbackPreview={DEFAULT_JALUR_IMAGE}
                aspectClass="aspect-[16/9]"
              />
            </div>
          </div>

          {typographyNotice && (
            <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>{typographyNotice}</span>
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={portalBusy}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold rounded-lg bg-theme-primary disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{portalBusy ? 'Menyimpan...' : 'Simpan Tampilan Nama Jalur'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* #9 & #20: AKSES PUBLIK TANPA LOGIN + CTA & COUNTDOWN BERANDA */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <Globe className="w-5 h-5 text-theme-accent" />
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Akses Iven Tanpa Login, Tombol CTA &amp; Hitung Mundur Beranda
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aktifkan agar menu Iven, Profil Jalur, H2H, dan Beranda dapat dilihat langsung tanpa login.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSavePortalSettings(e)} className="p-6 space-y-5">
          <label className="flex items-start gap-3 p-4 rounded-xl border border-amber-400/50 bg-amber-50/50 dark:bg-amber-950/20 cursor-pointer">
            <input
              type="checkbox"
              checked={portalDraft.publicEventsEnabled}
              onChange={(e) =>
                setPortalDraft((prev) => ({ ...prev, publicEventsEnabled: e.target.checked }))
              }
              className="mt-0.5 w-4 h-4 rounded accent-amber-500"
            />
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Aktif untuk Semua — Tampilkan Menu Iven &amp; Portal Tanpa Login
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Jika dicentang, pengunjung dapat langsung membuka Iven, Undian, Profil Jalur, dan Statistik tanpa login. Jika dimatikan, pengunjung wajib masuk &amp; di-ACC Admin.
              </p>
            </div>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tombol CTA 1 (Hero)
              </label>
              <input
                type="text"
                maxLength={40}
                value={portalDraft.heroCtaPrimaryText}
                onChange={(e) =>
                  setPortalDraft((prev) => ({ ...prev, heroCtaPrimaryText: e.target.value }))
                }
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tombol CTA 2 (Hero)
              </label>
              <input
                type="text"
                maxLength={40}
                value={portalDraft.heroCtaSecondaryText}
                onChange={(e) =>
                  setPortalDraft((prev) => ({ ...prev, heroCtaSecondaryText: e.target.value }))
                }
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tombol CTA 3 (Live)
              </label>
              <input
                type="text"
                maxLength={40}
                value={portalDraft.heroCtaLiveText}
                onChange={(e) =>
                  setPortalDraft((prev) => ({ ...prev, heroCtaLiveText: e.target.value }))
                }
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Judul Event Berikutnya (Opsional, Kosongkan = Otomatis dari Iven)
              </label>
              <input
                type="text"
                maxLength={120}
                value={portalDraft.nextEventTitleOverride || ''}
                onChange={(e) =>
                  setPortalDraft((prev) => ({ ...prev, nextEventTitleOverride: e.target.value }))
                }
                placeholder="Otomatis menggunakan iven mendatang terdekat"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tanggal Target Hitung Mundur (Opsional, YYYY-MM-DD)
              </label>
              <input
                type="date"
                value={portalDraft.nextEventDateOverride || ''}
                onChange={(e) =>
                  setPortalDraft((prev) => ({ ...prev, nextEventDateOverride: e.target.value }))
                }
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          {portalNotice && (
            <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>{portalNotice}</span>
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={portalBusy}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold rounded-lg bg-theme-primary disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{portalBusy ? 'Menyimpan...' : 'Simpan Pengaturan Akses & Beranda'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* JUDUL & KATEGORI DAFTAR NAMA TUKANG / PERSONEL JALUR */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <Users className="w-5 h-5 text-theme-accent" />
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Judul &amp; Kategori Daftar Nama Tukang / Personel Jalur
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ubah judul bagian daftar tukang, label satuan, dan ubah atau tambah kategori peran (misalnya Tukang Tari menjadi Togak Luan).
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void persistPortalDraft(undefined, 'tukang');
          }}
          className="p-6 space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Judul Bagian di Profil Jalur
              </label>
              <input
                type="text"
                maxLength={80}
                value={portalDraft.tukangSectionTitle}
                onChange={(e) =>
                  setPortalDraft((prev) => ({ ...prev, tukangSectionTitle: e.target.value }))
                }
                placeholder="Contoh: Daftar Nama Tukang / Kru Jalur"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Label Satuan Jumlah (di Kartu &amp; Tombol Admin)
              </label>
              <input
                type="text"
                maxLength={40}
                value={portalDraft.tukangUnitLabel}
                onChange={(e) =>
                  setPortalDraft((prev) => ({ ...prev, tukangUnitLabel: e.target.value }))
                }
                placeholder="Contoh: Tukang / Personel / Kru"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Teks Jika Daftar Personel Masih Kosong
            </label>
            <input
              type="text"
              maxLength={240}
              value={portalDraft.tukangEmptyText}
              onChange={(e) =>
                setPortalDraft((prev) => ({ ...prev, tukangEmptyText: e.target.value }))
              }
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Daftar Kategori Peran ({portalDraft.tukangCategories.length}) — Klik teks untuk mengganti nama kategori:
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {portalDraft.tukangCategories.map((cat, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 rounded-lg p-1.5"
                >
                  <input
                    type="text"
                    maxLength={60}
                    value={cat}
                    onChange={(e) => {
                      const next = [...portalDraft.tukangCategories];
                      next[idx] = e.target.value;
                      setPortalDraft((prev) => ({ ...prev, tukangCategories: next }));
                    }}
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded"
                  />
                  <button
                    type="button"
                    disabled={portalDraft.tukangCategories.length <= 1}
                    onClick={() =>
                      setPortalDraft((prev) => ({
                        ...prev,
                        tukangCategories: prev.tukangCategories.filter((_, i) => i !== idx),
                      }))
                    }
                    title="Hapus kategori ini"
                    className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                type="text"
                maxLength={60}
                value={newTukangCategory}
                onChange={(e) => setNewTukangCategory(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTukangCategory();
                  }
                }}
                placeholder="Tambah kategori baru (mis. Togak Luan, Tukang Onjai)..."
                className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
              <button
                type="button"
                onClick={handleAddTukangCategory}
                disabled={!newTukangCategory.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-amber-500 text-slate-950 disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Kategori</span>
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Kategori Artikel Media ({portalDraft.articleCategories.length}) — Klik teks untuk mengubah nama kategori:
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {portalDraft.articleCategories.map((cat, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 rounded-lg p-1.5"
                >
                  <input
                    type="text"
                    maxLength={60}
                    value={cat}
                    onChange={(e) => {
                      const next = [...portalDraft.articleCategories];
                      next[idx] = e.target.value;
                      setPortalDraft((prev) => ({ ...prev, articleCategories: next }));
                    }}
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded"
                  />
                  <button
                    type="button"
                    disabled={portalDraft.articleCategories.length <= 1}
                    onClick={() =>
                      setPortalDraft((prev) => ({
                        ...prev,
                        articleCategories: prev.articleCategories.filter((_, i) => i !== idx),
                      }))
                    }
                    title="Hapus kategori artikel ini"
                    className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                type="text"
                maxLength={60}
                value={newArticleCategory}
                onChange={(e) => setNewArticleCategory(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddArticleCategory();
                  }
                }}
                placeholder="Tambah kategori artikel baru (mis. Liputan Lapangan, Tokoh Adat)..."
                className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
              <button
                type="button"
                onClick={handleAddArticleCategory}
                disabled={newArticleCategory.trim().length < 2}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-amber-500 text-slate-950 disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Kategori Media</span>
              </button>
            </div>
          </div>

          {tukangNotice && (
            <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>{tukangNotice}</span>
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={portalBusy}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold rounded-lg bg-theme-primary disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{portalBusy ? 'Menyimpan...' : 'Simpan Pengaturan Kategori'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* UBAH SEMUA JUDUL & TULISAN MENU PORTAL */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-theme-accent shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Ubah Semua Judul &amp; Tulisan Portal
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sesuaikan seluruh nama menu navigasi, judul bagian beranda, judul halaman, hingga detail profil jalur.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg overflow-x-auto">
            {[
              { id: 'nav' as const, label: 'Menu Navigasi' },
              { id: 'beranda' as const, label: 'Bagian Beranda' },
              { id: 'pages' as const, label: 'Judul Halaman' },
              { id: 'event' as const, label: 'Menu Event' },
              { id: 'jalur' as const, label: 'Profil Jalur' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setCopySubTab(t.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                  copySubTab === t.id
                    ? 'bg-theme-primary'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void persistPortalDraft(undefined, 'copy');
          }}
          className="p-6 space-y-5"
        >
          {copySubTab === 'nav' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(
                [
                  ['navBerandaLabel', 'Menu Beranda'],
                  ['navKompetisiLabel', 'Dropdown Kompetisi'],
                  ['navEventsLabel', 'Submenu Iven & Undian'],
                  ['navLiveLabel', 'Submenu Live Center'],
                  ['navDataCenterLabel', 'Dropdown Data Center'],
                  ['navJalurLabel', 'Submenu Profil Jalur & Tukang'],
                  ['navPoinLabel', 'Submenu Poin Jalur'],
                  ['navH2hLabel', 'Submenu Head to Head'],
                  ['navHallOfFameLabel', 'Submenu Hall of Fame'],
                  ['navMediaLabel', 'Dropdown Media'],
                  ['navMediaSubLabel', 'Submenu Artikel & Galeri'],
                  ['navCommunityLabel', 'Menu Community'],
                  ['navSaranLabel', 'Menu Saran'],
                  ['navTebakCtaLabel', 'Tombol Cepat Kanan Atas'],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {label}
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={portalDraft[field]}
                    onChange={(e) =>
                      setPortalDraft((prev) => ({ ...prev, [field]: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              ))}
            </div>
          )}

          {copySubTab === 'beranda' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(
                [
                  ['nextEventBadgeLabel', 'Label Kartu Event Berikutnya'],
                  ['kpiEventLabel', 'Judul Kartu Statistik 1 (Event)'],
                  ['kpiJalurLabel', 'Judul Kartu Statistik 2 (Jalur)'],
                  ['kpiJalurSubLabel', 'Keterangan Kartu Statistik 2'],
                  ['kpiMatchLabel', 'Judul Kartu Statistik 3 (Pertandingan)'],
                  ['kpiUserLabel', 'Judul Kartu Statistik 4 (Pengguna)'],
                  ['kpiUserSubLabel', 'Keterangan Kartu Statistik 4'],
                  ['insightSectionTitle', 'Judul Bagian Race Insight'],
                  ['insightSectionSubtitle', 'Subjudul Bagian Race Insight'],
                  ['upcomingEventsSectionTitle', 'Judul Bagian Event Mendatang'],
                  ['finishedEventsSectionTitle', 'Judul Bagian Rekapan Event Selesai'],
                  ['leaderboardSectionTitle', 'Judul Widget Leaderboard'],
                  ['mediaSectionTitle', 'Judul Bagian Media & Artikel'],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {label}
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={portalDraft[field]}
                    onChange={(e) =>
                      setPortalDraft((prev) => ({ ...prev, [field]: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              ))}
            </div>
          )}

          {copySubTab === 'pages' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(
                [
                  ['eventsPageTitle', 'Judul Halaman Iven & Undian'],
                  ['eventsPageSubtitle', 'Keterangan Halaman Iven'],
                  ['livePageTitle', 'Judul Halaman Live Center'],
                  ['livePageSubtitle', 'Keterangan Halaman Live Center'],
                  ['jalurDirPageTitle', 'Judul Halaman Direktori Jalur'],
                  ['jalurDirPageSubtitle', 'Keterangan Halaman Direktori Jalur'],
                  ['poinPageTitle', 'Judul Halaman Poin Jalur'],
                  ['poinPageSubtitle', 'Keterangan Halaman Poin Jalur'],
                  ['h2hPageTitle', 'Judul Halaman Head to Head'],
                  ['h2hPageSubtitle', 'Keterangan Halaman Head to Head'],
                  ['hallOfFamePageTitle', 'Judul Halaman Hall of Fame'],
                  ['hallOfFamePageSubtitle', 'Keterangan Halaman Hall of Fame'],
                  ['mediaPageTitle', 'Judul Halaman Media Center'],
                  ['mediaPageSubtitle', 'Keterangan Halaman Media Center'],
                  ['communityPageTitle', 'Judul Halaman Community'],
                  ['communityPageSubtitle', 'Keterangan Halaman Community'],
                  ['saranPageTitle', 'Judul Halaman Saran'],
                  ['saranPageSubtitle', 'Keterangan Halaman Saran'],
                  ['profilePageTitle', 'Judul Halaman Profil Saya'],
                  ['profilePageSubtitle', 'Keterangan Halaman Profil Saya'],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {label}
                  </label>
                  <input
                    type="text"
                    maxLength={260}
                    value={portalDraft[field]}
                    onChange={(e) =>
                      setPortalDraft((prev) => ({ ...prev, [field]: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              ))}
            </div>
          )}

          {copySubTab === 'event' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(
                [
                  ['eventTabInfoLabel', 'Tombol Tab 1 (Info Event)'],
                  ['eventTabPesertaLabel', 'Tombol Tab 2 (Peserta)'],
                  ['eventTabUndianLabel', 'Tombol Tab 3 (Undian)'],
                  ['eventTabStatistikLabel', 'Tombol Tab 4 (Statistik Jalan)'],
                  ['eventTabPrestasiLabel', 'Tombol Tab 5 (Prestasi)'],
                  ['eventTabCetakLabel', 'Tombol Tab 6 (Cetak Undian)'],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {label}
                  </label>
                  <input
                    type="text"
                    maxLength={50}
                    value={portalDraft[field]}
                    onChange={(e) =>
                      setPortalDraft((prev) => ({ ...prev, [field]: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              ))}
            </div>
          )}

          {copySubTab === 'jalur' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(
                [
                  ['jalurNextMatchSectionTitle', 'Judul Bagian Lawan Selanjutnya'],
                  ['jalurWinsSectionTitle', 'Judul Bagian Iven Dimenangkan'],
                  ['jalurHistorySectionTitle', 'Judul Bagian Riwayat Pertandingan'],
                  ['jalurGallerySectionTitle', 'Judul Bagian Galeri Foto Jalur'],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {label}
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={portalDraft[field]}
                    onChange={(e) =>
                      setPortalDraft((prev) => ({ ...prev, [field]: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              ))}
            </div>
          )}

          {copyNotice && (
            <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>{copyNotice}</span>
            </p>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={portalBusy}
              onClick={() => void handleResetAllTitlesAndCategories()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Kembalikan Judul &amp; Kategori ke Bawaan</span>
            </button>
            <button
              type="submit"
              disabled={portalBusy}
              className="inline-flex items-center justify-center gap-2 px-5 py-2 text-xs font-bold rounded-lg bg-theme-primary disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{portalBusy ? 'Menyimpan...' : 'Simpan Semua Judul & Tulisan'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* #7: SLOT SPONSOR ATAS WEB */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <Megaphone className="w-5 h-5 text-theme-accent" />
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Slot Sponsor Atas Web (Gambar &amp; Tulisan — Bisa Dinonaktifkan)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tampilkan sponsor utama &amp; pendukung di bagian paling atas portal, atau nonaktifkan kapan saja.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSaveSponsors(e)} className="p-6 space-y-5">
          <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={sponsorEnabled}
              onChange={(e) => setSponsorEnabled(e.target.checked)}
              className="w-4 h-4 rounded accent-amber-500"
            />
            <span>Aktifkan Slot Sponsor di Bagian Atas Web</span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Judul Bagian Sponsor
              </label>
              <input
                type="text"
                maxLength={140}
                value={sponsorBannerTitle}
                onChange={(e) => setSponsorBannerTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Subjudul Sponsor
              </label>
              <input
                type="text"
                maxLength={200}
                value={sponsorBannerSubtitle}
                onChange={(e) => setSponsorBannerSubtitle(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          {/* Existing Sponsors */}
          <div className="space-y-2.5">
            <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Daftar Mitra Sponsor ({sponsorsList.length})
            </p>
            {sponsorsList.map((sp, idx) => (
              <div
                key={sp.id}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {sp.imageUrl && (
                    <img
                      src={sp.imageUrl}
                      alt={sp.name}
                      className="w-12 h-10 rounded-lg object-cover border border-slate-300 dark:border-slate-700 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      [{sp.tier === 'utama' ? 'Sponsor Utama' : 'Pendukung'}] {sp.name}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{sp.tagline || '-'}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSponsorsList((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 rounded cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          {/* Add New Sponsor */}
          <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 space-y-3">
            <p className="text-xs font-bold text-theme-accent">Tambah Slot Sponsor Baru</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={newSpName}
                onChange={(e) => setNewSpName(e.target.value)}
                placeholder="Nama Sponsor *"
                className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
              <select
                value={newSpTier}
                onChange={(e) => setNewSpTier(e.target.value as 'utama' | 'pendukung')}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="utama">Sponsor Utama (Banner Besar)</option>
                <option value="pendukung">Sponsor Pendukung</option>
              </select>
              <input
                type="text"
                value={newSpTagline}
                onChange={(e) => setNewSpTagline(e.target.value)}
                placeholder="Teks / Tagline Sponsor"
                className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <ImagePickerField
              label="Gambar / Logo Sponsor"
              value={newSpImg}
              onChange={setNewSpImg}
              aspectClass="aspect-[16/9]"
            />
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                type="url"
                value={newSpLink}
                onChange={(e) => setNewSpLink(e.target.value)}
                placeholder="Tautan URL Sponsor (opsional, https://...)"
                className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
              <button
                type="button"
                onClick={handleAddSponsor}
                disabled={!newSpName.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-amber-500 text-slate-950 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Sponsor ke Daftar</span>
              </button>
            </div>
          </div>

          {sponsorNotice && (
            <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>{sponsorNotice}</span>
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={sponsorBusy}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold rounded-lg bg-theme-primary disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{sponsorBusy ? 'Menyimpan...' : 'Simpan Slot Sponsor'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Live Preview Hero & Copy */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 text-theme-accent shrink-0" />
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Pratinjau &amp; Editor Konten Beranda / Halaman Login
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            {brandTitle || DEFAULT_LANDING_CONFIG.brandTitle}
          </span>
        </div>

        <div className="p-6 bg-slate-50 dark:bg-slate-950">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-6 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
              <div>
                {heroKicker.trim() ? (
                  <p className="text-xs font-semibold text-theme-accent">{heroKicker}</p>
                ) : null}
                <h3 className="mt-2 font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-tight">
                  {heroTitle || DEFAULT_LANDING_CONFIG.heroTitle}
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {heroDescription || DEFAULT_LANDING_CONFIG.heroDescription}
                </p>

                {noticeText.trim() ? (
                  <div className="mt-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 dark:bg-amber-950/40 dark:border-amber-600/35 dark:text-amber-200 text-xs leading-relaxed">
                    {noticeText}
                  </div>
                ) : null}
              </div>

              <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                <span>Brand: {brandTitle}</span>
                <span className="font-medium text-theme-primary">Aktif di Beranda &amp; Login</span>
              </div>
            </div>

            <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 min-h-[220px]">
              <SafeMediaImage
                src={heroImageUrl}
                fallbackSrc={DEFAULT_HERO_IMAGE_PATH}
                alt={heroImageAlt || DEFAULT_LANDING_CONFIG.heroImageAlt}
                variant="event"
                className="w-full h-full object-cover"
              />
              {showPhotoOverlay && (heroOverlayKicker.trim() || heroOverlayText.trim()) ? (
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/15 flex flex-col justify-end p-6">
                  {heroOverlayKicker.trim() ? (
                    <p className="text-xs font-semibold text-amber-300">{heroOverlayKicker}</p>
                  ) : null}
                  {heroOverlayText.trim() ? (
                    <p className="mt-1.5 font-display text-base font-semibold text-white max-w-md">
                      {heroOverlayText}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          {showFeatureCards && (
            <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <div className="flex items-center gap-2 text-theme-primary">
                  <GitBranch className="w-4 h-4 shrink-0" />
                  <p className="font-display text-sm font-semibold truncate">
                    {card1Title || DEFAULT_LANDING_CONFIG.card1Title}
                  </p>
                </div>
                <p className="mt-1.5 text-xs text-slate-500 line-clamp-2">
                  {card1Description || DEFAULT_LANDING_CONFIG.card1Description}
                </p>
              </div>
              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <div className="flex items-center gap-2 text-theme-accent">
                  <Award className="w-4 h-4 shrink-0" />
                  <p className="font-display text-sm font-semibold truncate">
                    {card2Title || DEFAULT_LANDING_CONFIG.card2Title}
                  </p>
                </div>
                <p className="mt-1.5 text-xs text-slate-500 line-clamp-2">
                  {card2Description || DEFAULT_LANDING_CONFIG.card2Description}
                </p>
              </div>
              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                  <Lock className="w-4 h-4 shrink-0" />
                  <p className="font-display text-sm font-semibold truncate">
                    {card3Title || DEFAULT_LANDING_CONFIG.card3Title}
                  </p>
                </div>
                <p className="mt-1.5 text-xs text-slate-500 line-clamp-2">
                  {card3Description || DEFAULT_LANDING_CONFIG.card3Description}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Hero & Copy Editor Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
      >
        <div className="h-1 bg-theme-stripe" />
        <div className="p-6 lg:p-8 space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                1. Foto Utama Beranda &amp; Halaman Masuk
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Unggah poster atau foto utama beranda portal.
              </p>
            </div>
            <div className="lg:col-span-8 space-y-4">
              <ImagePickerField
                label="Foto Utama Hero"
                value={heroImageUrl}
                onChange={setHeroImageUrl}
                fallbackPreview={DEFAULT_HERO_IMAGE_PATH}
                aspectClass="aspect-[16/9]"
              />
              <input
                type="text"
                maxLength={SCHEMA_LIMITS.LANDING_ALT_MAX}
                value={heroImageAlt}
                onChange={(e) => setHeroImageAlt(e.target.value)}
                placeholder="Alt text gambar..."
                className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <hr className="border-slate-200 dark:border-slate-800" />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                2. Judul, Keterangan &amp; Pengumuman Beranda
              </h2>
            </div>
            <div className="lg:col-span-8 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nama Portal (Navbar)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={SCHEMA_LIMITS.LANDING_BRAND_MAX}
                    value={brandTitle}
                    onChange={(e) => setBrandTitle(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Subjudul Kecil (Kicker)
                  </label>
                  <input
                    type="text"
                    maxLength={SCHEMA_LIMITS.LANDING_KICKER_MAX}
                    value={heroKicker}
                    onChange={(e) => setHeroKicker(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Judul Utama Beranda
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={SCHEMA_LIMITS.LANDING_TITLE_MAX}
                  value={heroTitle}
                  onChange={(e) => setHeroTitle(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Deskripsi Sambutan
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  maxLength={SCHEMA_LIMITS.LANDING_DESC_MAX}
                  value={heroDescription}
                  onChange={(e) => setHeroDescription(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Papan Pengumuman Singkat di Beranda (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={SCHEMA_LIMITS.LANDING_NOTICE_MAX}
                  value={noticeText}
                  onChange={(e) => setNoticeText(e.target.value)}
                  placeholder="Contoh: Technical meeting & cabut undi dimulai pukul 09.00 WIB..."
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Teks Footer Kiri
                  </label>
                  <input
                    type="text"
                    maxLength={SCHEMA_LIMITS.LANDING_FOOTER_MAX}
                    value={footerLeftText}
                    onChange={(e) => setFooterLeftText(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Teks Footer Kanan
                  </label>
                  <input
                    type="text"
                    maxLength={SCHEMA_LIMITS.LANDING_FOOTER_MAX}
                    value={footerRightText}
                    onChange={(e) => setFooterRightText(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
            </div>
          </div>

          {notice && (
            <div className="p-3.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 dark:text-emerald-200 dark:bg-emerald-950/60 rounded-lg flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {!confirmReset ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Kembalikan ke Bawaan</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-medium text-red-700 dark:text-amber-300">
                  Yakin reset foto &amp; teks beranda?
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleReset()}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 rounded-md cursor-pointer"
                >
                  Ya, Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-1.5 text-xs font-medium border rounded-md cursor-pointer"
                >
                  Batal
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-bold rounded-lg bg-theme-primary disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{busy ? 'Menyimpan...' : 'Simpan Konten Beranda'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
