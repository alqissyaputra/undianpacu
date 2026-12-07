import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Eye, GitBranch, Lock, RotateCcw, Save } from 'lucide-react';
import { resetAdminLandingConfig, updateAdminLandingConfig } from '../lib/apiService';
import { formatDateTime } from '../lib/format';
import { SCHEMA_LIMITS, validateLandingInput } from '../lib/validation';
import { DEFAULT_HERO_IMAGE_PATH, DEFAULT_LANDING_CONFIG, LandingConfig } from '../types/models';
import { ImagePickerField } from './ImagePickerField';
import { SafeMediaImage } from './SafeMediaImage';

interface LandingAppearancePanelProps {
  config: LandingConfig;
  loading: boolean;
  onSaved: (next: LandingConfig) => void;
}

export function LandingAppearancePanel({
  config,
  loading,
  onSaved,
}: LandingAppearancePanelProps) {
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
      setNotice('Tampilan dan foto halaman sebelum login berhasil disimpan. Pengunjung akan langsung melihat perubahan ini.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan tampilan sebelum login.');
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
      setNotice('Tampilan dan foto halaman sebelum login telah dikembalikan ke pengaturan bawaan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengembalikan tampilan bawaan.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-6 space-y-4">
        <div className="h-6 w-56 bg-stone-200/70 dark:bg-[#1D1515] rounded animate-pulse" />
        <div className="h-44 bg-stone-200/70 dark:bg-[#1D1515] rounded animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">
            Atur Tampilan Sebelum Login
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            Sesuaikan foto utama, judul sambutan, pengumuman singkat, dan kartu informasi yang tampil sebelum pengguna masuk.
          </p>
        </div>
        {config.updatedAt ? (
          <span className="text-xs font-mono text-stone-600 dark:text-stone-400 tabular-nums whitespace-nowrap">
            Terakhir diubah: {formatDateTime(config.updatedAt)}
          </span>
        ) : null}
      </div>

      {/* Live Preview */}
      <section className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden">
        <div className="px-6 py-3.5 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 text-red-700 dark:text-amber-400 shrink-0" />
            <h2 className="font-display text-sm font-bold text-stone-900 dark:text-stone-100">
              Pratinjau Langsung Halaman Masuk
            </h2>
          </div>
          <span className="text-xs text-stone-500 dark:text-stone-400">
            {brandTitle || DEFAULT_LANDING_CONFIG.brandTitle}
          </span>
        </div>

        <div className="p-6 bg-[#FAF7F4] dark:bg-[#0B0909]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-6 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-6 flex flex-col justify-between">
              <div>
                {heroKicker.trim() ? (
                  <p className="text-xs font-semibold text-red-700 dark:text-amber-300">
                    {heroKicker}
                  </p>
                ) : null}
                <h3 className="mt-2 font-display text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 leading-tight">
                  {heroTitle || DEFAULT_LANDING_CONFIG.heroTitle}
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                  {heroDescription || DEFAULT_LANDING_CONFIG.heroDescription}
                </p>

                {noticeText.trim() ? (
                  <div className="mt-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 dark:bg-amber-950/40 dark:border-amber-600/35 dark:text-amber-200 text-xs leading-relaxed">
                    {noticeText}
                  </div>
                ) : null}
              </div>

              <div className="mt-5 pt-4 border-t border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                <span>Formulir Masuk &amp; Daftar Akun</span>
                <span className="font-medium text-red-700 dark:text-amber-300">Aktif di sebelah kanan/bawah</span>
              </div>
            </div>

            <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-stone-200 dark:border-[#2A1D1D] bg-stone-900 dark:bg-[#141010] min-h-[240px]">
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
              <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-4">
                <div className="flex items-center gap-2 text-red-700 dark:text-amber-300">
                  <GitBranch className="w-4 h-4 shrink-0" />
                  <p className="font-display text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                    {card1Title || DEFAULT_LANDING_CONFIG.card1Title}
                  </p>
                </div>
                <p className="mt-1.5 text-xs text-stone-600 dark:text-stone-400 line-clamp-2">
                  {card1Description || DEFAULT_LANDING_CONFIG.card1Description}
                </p>
              </div>

              <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-4">
                <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
                  <Award className="w-4 h-4 shrink-0" />
                  <p className="font-display text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                    {card2Title || DEFAULT_LANDING_CONFIG.card2Title}
                  </p>
                </div>
                <p className="mt-1.5 text-xs text-stone-600 dark:text-stone-400 line-clamp-2">
                  {card2Description || DEFAULT_LANDING_CONFIG.card2Description}
                </p>
              </div>

              <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-4">
                <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
                  <Lock className="w-4 h-4 shrink-0" />
                  <p className="font-display text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                    {card3Title || DEFAULT_LANDING_CONFIG.card3Title}
                  </p>
                </div>
                <p className="mt-1.5 text-xs text-stone-600 dark:text-stone-400 line-clamp-2">
                  {card3Description || DEFAULT_LANDING_CONFIG.card3Description}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Editor Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden"
      >
        <div className="h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
        <div className="p-6 lg:p-8 space-y-8">
          {/* Section 1: Hero Photo */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4">
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                1. Foto Utama Halaman Masuk
              </h2>
              <p className="mt-1 text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                Unggah poster iven, foto pacu jalur terbaru, atau masukkan tautan gambar. Kosongkan jika ingin memakai foto bawaan.
              </p>
            </div>

            <div className="lg:col-span-8 space-y-4">
              <ImagePickerField
                label="Foto yang Ditampilkan Sebelum Login"
                value={heroImageUrl}
                onChange={setHeroImageUrl}
                fallbackPreview={DEFAULT_HERO_IMAGE_PATH}
                aspectClass="aspect-[16/9]"
                helperText="Format JPG, PNG, atau WebP. Jika menggunakan poster acara yang sudah ada teksnya, nonaktifkan teks overlay di bawah."
              />

              <div>
                <label
                  htmlFor="landingImgAlt"
                  className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
                >
                  Deskripsi Singkat Foto (Alt Text)
                </label>
                <input
                  id="landingImgAlt"
                  type="text"
                  maxLength={SCHEMA_LIMITS.LANDING_ALT_MAX}
                  value={heroImageAlt}
                  onChange={(e) => setHeroImageAlt(e.target.value)}
                  placeholder="Contoh: Perlombaan Pacu Jalur Tepian Narosa"
                  className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400 placeholder:text-stone-500"
                />
              </div>

              <label className="inline-flex items-center gap-2.5 text-sm text-stone-800 dark:text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPhotoOverlay}
                  onChange={(e) => setShowPhotoOverlay(e.target.checked)}
                  className="w-4 h-4 rounded border-stone-300 dark:border-[#332424] bg-[#FAF7F4] dark:bg-[#0B0909] accent-red-700 dark:accent-amber-400"
                />
                <span>Tampilkan teks &amp; gradasi gelap di atas foto</span>
              </label>

              {showPhotoOverlay && (
                <div className="grid grid-cols-1 gap-4 pt-1">
                  <div>
                    <label
                      htmlFor="overlayKicker"
                      className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
                    >
                      Baris Keterangan Kuning di Atas Foto
                    </label>
                    <input
                      id="overlayKicker"
                      type="text"
                      maxLength={SCHEMA_LIMITS.LANDING_KICKER_MAX}
                      value={heroOverlayKicker}
                      onChange={(e) => setHeroOverlayKicker(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="overlayText"
                      className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
                    >
                      Kalimat Utama di Atas Foto
                    </label>
                    <textarea
                      id="overlayText"
                      rows={2}
                      maxLength={SCHEMA_LIMITS.LANDING_DESC_MAX}
                      value={heroOverlayText}
                      onChange={(e) => setHeroOverlayText(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <hr className="border-stone-200 dark:border-[#2A1D1D]" />

          {/* Section 2: Hero Welcome Copy */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4">
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                2. Judul &amp; Sambutan Utama
              </h2>
              <p className="mt-1 text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                Teks yang tampil di bilah atas dan di atas formulir masuk pengguna.
              </p>
            </div>

            <div className="lg:col-span-8 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="landingBrand"
                    className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
                  >
                    Nama Portal (Header)
                  </label>
                  <input
                    id="landingBrand"
                    type="text"
                    required
                    minLength={2}
                    maxLength={SCHEMA_LIMITS.LANDING_BRAND_MAX}
                    value={brandTitle}
                    onChange={(e) => setBrandTitle(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                  />
                </div>
                <div>
                  <label
                    htmlFor="landingKicker"
                    className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
                  >
                    Subjudul Kecil (Kicker)
                  </label>
                  <input
                    id="landingKicker"
                    type="text"
                    maxLength={SCHEMA_LIMITS.LANDING_KICKER_MAX}
                    value={heroKicker}
                    onChange={(e) => setHeroKicker(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="landingTitle"
                  className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
                >
                  Judul Utama Halaman Login
                </label>
                <input
                  id="landingTitle"
                  type="text"
                  required
                  minLength={3}
                  maxLength={SCHEMA_LIMITS.LANDING_TITLE_MAX}
                  value={heroTitle}
                  onChange={(e) => setHeroTitle(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                />
              </div>

              <div>
                <label
                  htmlFor="landingDesc"
                  className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
                >
                  Deskripsi Sambutan
                </label>
                <textarea
                  id="landingDesc"
                  rows={3}
                  required
                  minLength={5}
                  maxLength={SCHEMA_LIMITS.LANDING_DESC_MAX}
                  value={heroDescription}
                  onChange={(e) => setHeroDescription(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                />
              </div>

              <div>
                <label
                  htmlFor="landingNotice"
                  className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
                >
                  Papan Pengumuman Publik Sebelum Login (Opsional)
                </label>
                <input
                  id="landingNotice"
                  type="text"
                  maxLength={SCHEMA_LIMITS.LANDING_NOTICE_MAX}
                  value={noticeText}
                  onChange={(e) => setNoticeText(e.target.value)}
                  placeholder="Contoh: Technical meeting & cabut undi dimulai pukul 09.00 WIB di Gedung Pancasila."
                  className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400 placeholder:text-stone-500"
                />
              </div>
            </div>
          </div>

          <hr className="border-stone-200 dark:border-[#2A1D1D]" />

          {/* Section 3: Feature Cards & Footer */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4">
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                3. Kartu Fitur &amp; Footer
              </h2>
              <p className="mt-1 text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                Sesuaikan tiga kotak informasi di bawah halaman login atau sembunyikan jika ingin tampilan lebih ringkas.
              </p>
            </div>

            <div className="lg:col-span-8 space-y-5">
              <label className="inline-flex items-center gap-2.5 text-sm text-stone-800 dark:text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showFeatureCards}
                  onChange={(e) => setShowFeatureCards(e.target.checked)}
                  className="w-4 h-4 rounded border-stone-300 dark:border-[#332424] bg-[#FAF7F4] dark:bg-[#0B0909] accent-red-700 dark:accent-amber-400"
                />
                <span>Tampilkan 3 kartu informasi di bagian bawah halaman masuk</span>
              </label>

              {showFeatureCards && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#2A1D1D] space-y-3">
                    <p className="text-xs font-semibold text-red-700 dark:text-amber-300">Kartu 1</p>
                    <input
                      type="text"
                      maxLength={SCHEMA_LIMITS.LANDING_CARD_TITLE_MAX}
                      value={card1Title}
                      onChange={(e) => setCard1Title(e.target.value)}
                      placeholder="Judul kartu 1"
                      className="w-full px-3 py-1.5 text-sm bg-white text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                    />
                    <textarea
                      rows={2}
                      maxLength={SCHEMA_LIMITS.LANDING_CARD_DESC_MAX}
                      value={card1Description}
                      onChange={(e) => setCard1Description(e.target.value)}
                      placeholder="Keterangan kartu 1"
                      className="w-full px-3 py-1.5 text-sm bg-white text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                    />
                  </div>

                  <div className="p-4 rounded-xl bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#2A1D1D] space-y-3">
                    <p className="text-xs font-semibold text-red-700 dark:text-amber-300">Kartu 2</p>
                    <input
                      type="text"
                      maxLength={SCHEMA_LIMITS.LANDING_CARD_TITLE_MAX}
                      value={card2Title}
                      onChange={(e) => setCard2Title(e.target.value)}
                      placeholder="Judul kartu 2"
                      className="w-full px-3 py-1.5 text-sm bg-white text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                    />
                    <textarea
                      rows={2}
                      maxLength={SCHEMA_LIMITS.LANDING_CARD_DESC_MAX}
                      value={card2Description}
                      onChange={(e) => setCard2Description(e.target.value)}
                      placeholder="Keterangan kartu 2"
                      className="w-full px-3 py-1.5 text-sm bg-white text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                    />
                  </div>

                  <div className="p-4 rounded-xl bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#2A1D1D] space-y-3">
                    <p className="text-xs font-semibold text-red-700 dark:text-amber-300">Kartu 3</p>
                    <input
                      type="text"
                      maxLength={SCHEMA_LIMITS.LANDING_CARD_TITLE_MAX}
                      value={card3Title}
                      onChange={(e) => setCard3Title(e.target.value)}
                      placeholder="Judul kartu 3"
                      className="w-full px-3 py-1.5 text-sm bg-white text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                    />
                    <textarea
                      rows={2}
                      maxLength={SCHEMA_LIMITS.LANDING_CARD_DESC_MAX}
                      value={card3Description}
                      onChange={(e) => setCard3Description(e.target.value)}
                      placeholder="Keterangan kartu 3"
                      className="w-full px-3 py-1.5 text-sm bg-white text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <label
                    htmlFor="footerLeft"
                    className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
                  >
                    Teks Footer Kiri
                  </label>
                  <input
                    id="footerLeft"
                    type="text"
                    maxLength={SCHEMA_LIMITS.LANDING_FOOTER_MAX}
                    value={footerLeftText}
                    onChange={(e) => setFooterLeftText(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                  />
                </div>
                <div>
                  <label
                    htmlFor="footerRight"
                    className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
                  >
                    Teks Footer Kanan
                  </label>
                  <input
                    id="footerRight"
                    type="text"
                    maxLength={SCHEMA_LIMITS.LANDING_FOOTER_MAX}
                    value={footerRightText}
                    onChange={(e) => setFooterRightText(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                  />
                </div>
              </div>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 dark:text-red-200 dark:bg-red-950/60 dark:border-red-800/70 rounded-lg"
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="p-3.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 dark:text-emerald-200 dark:bg-emerald-950/60 dark:border-emerald-700/60 rounded-lg flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <div className="pt-4 border-t border-stone-200 dark:border-[#2A1D1D] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {!confirmReset ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Kembalikan ke Bawaan</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-medium text-red-700 dark:text-amber-300">
                  Yakin reset foto &amp; teks ke bawaan?
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleReset()}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-md cursor-pointer"
                >
                  Ya, Reset
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-1.5 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-md cursor-pointer"
                >
                  Batal
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>{busy ? 'Menyimpan...' : 'Simpan Tampilan Login'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
