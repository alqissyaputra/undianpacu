import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  MapPin,
  Newspaper,
  PlayCircle,
  Radio,
  Sparkles,
  Swords,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { LeaderboardEntry, PortalStatsSummary } from '../lib/apiService';
import {
  Article,
  ArticleCategory,
  DEFAULT_ARTICLE_CATEGORIES,
  Jalur,
  LandingConfig,
  PacuEvent,
  PacuMatch,
  PortalSettingsConfig,
  Prediction,
} from '../types/models';
import { JalurName } from './JalurName';
import { DEFAULT_EVENT_IMAGE, DEFAULT_HERO_IMAGE, SafeMediaImage } from './SafeMediaImage';

interface PortalBerandaProps {
  landingConfig: LandingConfig;
  portalSettings: PortalSettingsConfig;
  stats: PortalStatsSummary;
  events: PacuEvent[];
  jalur: Jalur[];
  allMatches: PacuMatch[];
  leaderboard: LeaderboardEntry[];
  articles: Article[];
  predictions: Prediction[];
  onNavigateEvents: (mode?: 'all' | 'finished' | 'live') => void;
  onOpenEvent: (eventId: string) => void;
  onOpenJalurProfile: (jalurId: string) => void;
  onOpenCommunity: () => void;
}

function formatCountdownParts(targetDateStr: string, nowMs: number) {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(targetDateStr)
    ? new Date(`${targetDateStr}T08:00:00+07:00`).getTime()
    : Date.parse(targetDateStr);
  if (!Number.isFinite(parsed)) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }
  const diff = Math.max(0, parsed - nowMs);
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((diff / (1000 * 60)) % 60);
  const seconds = Math.floor((diff / 1000) % 60);
  return { days, hours, minutes, seconds, expired: false };
}

export function PortalBeranda({
  landingConfig,
  portalSettings,
  stats,
  events,
  jalur,
  allMatches,
  leaderboard,
  articles,
  predictions,
  onNavigateEvents,
  onOpenEvent,
  onOpenJalurProfile,
  onOpenCommunity,
}: PortalBerandaProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [articleCategory, setArticleCategory] = useState<'Semua' | ArticleCategory>('Semua');
  const [activeArticle, setActiveArticle] = useState<Article | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const upcomingEvents = useMemo(
    () =>
      events
        .filter((e) => e.status === 'Akan Datang')
        .sort((a, b) => a.tanggalMulai.localeCompare(b.tanggalMulai)),
    [events]
  );

  const liveEvents = useMemo(() => events.filter((e) => e.status === 'Berlangsung'), [events]);

  const finishedEvents = useMemo(
    () =>
      events
        .filter((e) => e.status === 'Selesai')
        .sort((a, b) => b.tanggalMulai.localeCompare(a.tanggalMulai)),
    [events]
  );

  const nextEvent = upcomingEvents[0] || liveEvents[0] || events[0] || null;
  const countdownDateStr =
    portalSettings.nextEventDateOverride?.trim() || nextEvent?.tanggalMulai || '';
  const countdownTitle =
    portalSettings.nextEventTitleOverride?.trim() ||
    nextEvent?.namaIven ||
    'Festival Pacu Jalur Nasional';

  const countdown = useMemo(
    () => formatCountdownParts(countdownDateStr, nowMs),
    [countdownDateStr, nowMs]
  );

  // Race / Match Insight Hari Ini
  const insight = useMemo(() => {
    const racingNow = allMatches.filter((m) => m.isRacing);
    const pendingMatches = allMatches.filter((m) => !m.isBay && m.winnerSide === 'none');
    const decidedMatches = allMatches.filter((m) => !m.isBay && (m.winnerSide === 'kiri' || m.winnerSide === 'kanan'));
    const kiriWins = decidedMatches.filter((m) => m.winnerSide === 'kiri').length;
    const kananWins = decidedMatches.filter((m) => m.winnerSide === 'kanan').length;
    const topFavorite = jalur[0] || null;

    // Momentum Jalur (most recent wins across latest matches)
    const momentumScores = new Map<string, { name: string; id: string; recentWins: number }>();
    for (const m of decidedMatches.slice(0, 30)) {
      if (m.winnerJalurId) {
        const cur = momentumScores.get(m.winnerJalurId) || {
          id: m.winnerJalurId,
          name: m.winnerJalurName,
          recentWins: 0,
        };
        cur.recentWins += 1;
        momentumScores.set(m.winnerJalurId, cur);
      }
    }
    const momentumLeader =
      Array.from(momentumScores.values()).sort((a, b) => b.recentWins - a.recentWins)[0] ||
      (topFavorite
        ? { id: topFavorite.id, name: topFavorite.namaJalur, recentWins: topFavorite.totalWins }
        : null);

    const settledPreds = predictions.filter((p) => p.status === 'won' || p.status === 'lost');
    const wonPreds = settledPreds.filter((p) => p.status === 'won').length;
    const accuracyPct =
      settledPreds.length > 0 ? Math.round((wonPreds / settledPreds.length) * 100) : 78;

    return {
      todayActiveCount: racingNow.length > 0 ? racingNow.length : pendingMatches.length,
      racingNow,
      spotlightMatch: racingNow[0] || pendingMatches[0] || decidedMatches[0] || null,
      kiriWins,
      kananWins,
      topFavorite,
      momentumLeader,
      accuracyPct,
      totalPredictions: predictions.length,
    };
  }, [allMatches, jalur, predictions]);

  const articleCategoryOptions = useMemo(() => {
    const base =
      portalSettings.articleCategories && portalSettings.articleCategories.length > 0
        ? portalSettings.articleCategories
        : DEFAULT_ARTICLE_CATEGORIES;
    const seen = new Set<string>();
    const out: string[] = [];
    for (const c of [...base, ...articles.map((a) => a.category)]) {
      const clean = (c || '').trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
    }
    return out;
  }, [portalSettings.articleCategories, articles]);

  useEffect(() => {
    if (articleCategory !== 'Semua' && !articleCategoryOptions.includes(articleCategory)) {
      setArticleCategory('Semua');
    }
  }, [articleCategory, articleCategoryOptions]);

  const filteredArticles = useMemo(() => {
    if (articleCategory === 'Semua') return articles;
    return articles.filter((a) => a.category === articleCategory);
  }, [articles, articleCategory]);

  const top5Leaderboard = useMemo(() => leaderboard.slice(0, 5), [leaderboard]);

  return (
    <div className="space-y-8">
      {/* Editable Notice Banner */}
      {landingConfig.noticeText.trim() && (
        <div className="bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-700/60 rounded-xl px-4 py-3 flex items-start gap-3 text-xs sm:text-sm text-amber-950 dark:text-amber-200">
          <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">{landingConfig.noticeText}</p>
        </div>
      )}

      {/* Hero Section + Next Event Countdown Card */}
      <section className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-theme-hero text-white shadow-sm">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-6 sm:p-8 lg:p-10 items-center">
          {/* Left Hero Copy + 3 CTAs */}
          <div className="lg:col-span-7 space-y-5 min-w-0">
            {landingConfig.heroKicker && (
              <p className="text-xs font-semibold tracking-wide text-amber-300">
                {landingConfig.heroKicker}
              </p>
            )}
            <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-white leading-tight text-balance">
              {landingConfig.heroTitle}
            </h1>
            <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-2xl">
              {landingConfig.heroDescription}
            </p>

            {/* 3 CTAs Required by Sports Portal Spec */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigateEvents('all')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors cursor-pointer"
              >
                <Calendar className="w-4 h-4 shrink-0" />
                <span>{portalSettings.heroCtaPrimaryText || 'Lihat Event'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigateEvents('finished')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-white/12 hover:bg-white/20 text-white border border-white/25 transition-colors cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-amber-300 shrink-0" />
                <span>{portalSettings.heroCtaSecondaryText || 'Hasil Terkini'}</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigateEvents('live')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-red-600/90 hover:bg-red-500 text-white border border-red-400/50 transition-colors cursor-pointer"
              >
                <Radio className="w-4 h-4 animate-pulse shrink-0" />
                <span>{portalSettings.heroCtaLiveText || 'Live Center'}</span>
              </button>
            </div>
          </div>

          {/* Right: Event Berikutnya Card + Live Countdown */}
          <div className="lg:col-span-5">
            <div className="rounded-xl bg-slate-950/65 backdrop-blur-sm border border-white/15 overflow-hidden">
              <button
                type="button"
                disabled={!nextEvent}
                onClick={() => nextEvent && onOpenEvent(nextEvent.id)}
                className={`group relative h-44 sm:h-48 w-full text-left bg-slate-900 block overflow-hidden ${
                  nextEvent ? 'cursor-pointer' : 'cursor-default'
                }`}
              >
                <SafeMediaImage
                  src={nextEvent?.fotoUrl || landingConfig.heroImageUrl}
                  fallbackSrc={DEFAULT_HERO_IMAGE}
                  alt={countdownTitle}
                  variant="event"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-transparent flex flex-col justify-end p-4">
                  <span className="text-[11px] font-semibold text-amber-300 uppercase tracking-wider">
                    {portalSettings.nextEventBadgeLabel || 'Event Berikutnya'}
                  </span>
                  <h2 className="font-display text-base sm:text-lg font-bold text-white group-hover:text-amber-200 transition-colors leading-snug">
                    {countdownTitle}
                  </h2>
                </div>
              </button>

              <div className="p-4 space-y-3.5">
                {nextEvent && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="leading-snug">{nextEvent.lokasi}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{countdownDateStr || nextEvent.tanggalMulai}</span>
                    </span>
                  </div>
                )}

                {/* Countdown Timer: Hari, Jam, Menit, Detik */}
                <div>
                  <p className="text-[11px] text-slate-400 mb-2">
                    {countdown.expired ? 'Iven sedang berlangsung / jadwal telah tiba' : 'Dimulai dalam:'}
                  </p>
                  <div className="grid grid-cols-4 gap-2 text-center">
                    {[
                      { label: 'Hari', val: countdown.days },
                      { label: 'Jam', val: countdown.hours },
                      { label: 'Menit', val: countdown.minutes },
                      { label: 'Detik', val: countdown.seconds },
                    ].map((unit) => (
                      <div
                        key={unit.label}
                        className="rounded-lg bg-white/10 border border-white/15 py-2 px-1"
                      >
                        <p className="font-display text-lg sm:text-xl font-bold text-amber-300 tabular-nums leading-none">
                          {String(unit.val).padStart(2, '0')}
                        </p>
                        <p className="mt-1 text-[10px] font-medium text-slate-300 uppercase">
                          {unit.label}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {nextEvent && (
                  <button
                    type="button"
                    onClick={() => onOpenEvent(nextEvent.id)}
                    className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/20 text-amber-200 border border-white/15 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Buka Info &amp; Undian Iven</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4 KPI Stat Cards */}
      <section aria-label="Statistik Ringkas Portal">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              label: portalSettings.kpiEventLabel || 'Total Event',
              value: stats.totalEvents,
              sub: `${liveEvents.length} berlangsung · ${upcomingEvents.length} mendatang`,
              icon: Calendar,
              accent: 'text-theme-primary',
            },
            {
              label: portalSettings.kpiJalurLabel || 'Total Jalur Terdaftar',
              value: stats.totalJalur,
              sub: portalSettings.kpiJalurSubLabel || 'Peserta lintas kabupaten',
              icon: Award,
              accent: 'text-amber-600 dark:text-amber-400',
            },
            {
              label: portalSettings.kpiMatchLabel || 'Total Pertandingan',
              value: stats.totalMatches,
              sub: `${insight.kiriWins + insight.kananWins} hilir tuntas`,
              icon: Swords,
              accent: 'text-emerald-600 dark:text-emerald-400',
            },
            {
              label: portalSettings.kpiUserLabel || 'Total Anggota Komunitas',
              value: stats.totalUsers,
              sub: portalSettings.kpiUserSubLabel || 'Pengguna terdaftar',
              icon: Users,
              accent: 'text-sky-600 dark:text-sky-400',
            },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {kpi.label}
                  </span>
                  <Icon className={`w-4 h-4 shrink-0 ${kpi.accent}`} />
                </div>
                <p className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {kpi.value}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                  {kpi.sub}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Race / Match Insight Hari Ini */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-theme-accent shrink-0" />
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {portalSettings.insightSectionTitle || 'Race Insight Hari Ini'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {portalSettings.insightSectionSubtitle ||
                  'Ringkasan laga aktif, jalur unggulan, indikator momentum, dan akurasi tebakan komunitas'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenCommunity}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-theme-primary transition-colors cursor-pointer"
          >
            <Flame className="w-3.5 h-3.5 text-amber-300" />
            <span>{portalSettings.navTebakCtaLabel || 'Tebak Pemenang'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Laga Aktif / Sorotan */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Laga Aktif &amp; Sorotan
            </p>
            {insight.spotlightMatch ? (
              <>
                <p className="font-display text-sm font-bold text-slate-900 dark:text-white leading-snug">
                  <button
                    type="button"
                    onClick={() =>
                      insight.spotlightMatch?.jalurKiriId &&
                      onOpenJalurProfile(insight.spotlightMatch.jalurKiriId)
                    }
                    className="hover:underline text-left cursor-pointer"
                  >
                    {insight.spotlightMatch.jalurKiriName ? (
                      <JalurName name={insight.spotlightMatch.jalurKiriName} />
                    ) : (
                      'Menunggu'
                    )}
                  </button>{' '}
                  <span className="text-theme-accent">vs</span>{' '}
                  <button
                    type="button"
                    onClick={() =>
                      insight.spotlightMatch?.jalurKananId &&
                      onOpenJalurProfile(insight.spotlightMatch.jalurKananId)
                    }
                    className="hover:underline text-left cursor-pointer"
                  >
                    {insight.spotlightMatch.jalurKananName ? (
                      <JalurName name={insight.spotlightMatch.jalurKananName} />
                    ) : (
                      'Menunggu'
                    )}
                  </button>
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                  Putaran {insight.spotlightMatch.roundNumber} · Hilir #{insight.spotlightMatch.matchOrder} ·{' '}
                  {insight.racingNow.length > 0 ? 'Sedang Berpacu' : `${insight.todayActiveCount} hilir aktif`}
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">Belum ada laga terjadwal</p>
            )}
          </div>

          {/* Card 2: Jalur Favorit */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Jalur Favorit Poin Tertinggi
            </p>
            {insight.topFavorite ? (
              <>
                <button
                  type="button"
                  onClick={() => onOpenJalurProfile(insight.topFavorite!.id)}
                  className="font-display text-sm font-bold text-theme-primary hover:underline text-left leading-snug block w-full cursor-pointer"
                >
                  <JalurName name={insight.topFavorite.namaJalur} />
                </button>
                <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                  {insight.topFavorite.totalPoints} poin · {insight.topFavorite.totalWins} menang
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-500">-</p>
            )}
          </div>

          {/* Card 3: Indikator Momentum */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Momentum Tertinggi
            </p>
            {insight.momentumLeader ? (
              <>
                <button
                  type="button"
                  onClick={() => onOpenJalurProfile(insight.momentumLeader!.id)}
                  className="font-display text-sm font-bold text-emerald-700 dark:text-emerald-300 hover:underline text-left leading-snug block w-full cursor-pointer"
                >
                  <JalurName name={insight.momentumLeader.name} />
                </button>
                <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                  {insight.momentumLeader.recentWins} kemenangan terbaru · Tren Naik
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-500">-</p>
            )}
          </div>

          {/* Card 4: Akurasi Prediksi Komunitas */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Akurasi Prediksi Komunitas
            </p>
            <div className="flex items-baseline gap-2">
              <span className="font-display text-2xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                {insight.accuracyPct}%
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                ({insight.totalPredictions} tebakan)
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div
                className="h-full bg-amber-500 rounded-full"
                style={{ width: `${insight.accuracyPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Event Center (Upcoming & Executed Recaps) + Top 5 Leaderboard */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Event Center: 8 cols */}
        <div className="lg:col-span-8 space-y-6 min-w-0">
          {/* Event yang Akan Dilaksanakan & Berlangsung */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Calendar className="w-5 h-5 text-theme-accent shrink-0" />
                <span>
                  {portalSettings.upcomingEventsSectionTitle || 'Event yang Akan & Sedang Dilaksanakan'}
                </span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigateEvents('all')}
                className="text-xs font-semibold text-theme-primary hover:underline cursor-pointer shrink-0"
              >
                Semua Iven
              </button>
            </div>

            {[...liveEvents, ...upcomingEvents].length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                Belum ada iven mendatang atau berlangsung saat ini.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[...liveEvents, ...upcomingEvents].slice(0, 4).map((ev) => (
                  <div
                    key={ev.id}
                    onClick={() => onOpenEvent(ev.id)}
                    className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 overflow-hidden hover:border-amber-500/60 transition-colors cursor-pointer flex flex-col"
                  >
                    <div className="relative h-40 bg-slate-900">
                      <SafeMediaImage
                        src={ev.fotoUrl}
                        fallbackSrc={DEFAULT_EVENT_IMAGE}
                        alt={ev.namaIven}
                        variant="event"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent p-3.5 flex flex-col justify-between gap-2">
                        <span
                          className={`self-start text-[11px] font-bold px-2 py-0.5 rounded shrink-0 ${
                            ev.status === 'Berlangsung'
                              ? 'bg-red-600 text-white'
                              : 'bg-amber-500 text-slate-950'
                          }`}
                        >
                          {ev.status === 'Berlangsung' ? 'LIVE Berlangsung' : 'Akan Datang'}
                        </span>
                        <h3 className="font-display text-sm sm:text-base font-bold text-white leading-snug group-hover:text-amber-300">
                          {ev.namaIven}
                        </h3>
                      </div>
                    </div>
                    <div className="p-3.5 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
                      <div className="flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                        <span className="leading-snug">{ev.lokasi}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{ev.tanggalMulai}</span>
                        <span>{ev.participantIds.length || ev.estimatedJalurCount || 0} jalur</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Rekapan Event yang Telah Dilaksanakan */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  {portalSettings.finishedEventsSectionTitle || 'Rekapan Event yang Telah Dilaksanakan'}
                </span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigateEvents('finished')}
                className="text-xs font-semibold text-theme-primary hover:underline cursor-pointer shrink-0"
              >
                Arsip Lengkap
              </button>
            </div>

            {finishedEvents.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                Belum ada rekapan iven selesai.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {finishedEvents.slice(0, 5).map((ev) => (
                  <div
                    key={ev.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenEvent(ev.id)}
                        aria-label={`Buka iven ${ev.namaIven}`}
                        className="w-14 h-12 rounded-lg overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700 bg-slate-900 cursor-pointer hover:border-amber-500 transition-colors"
                      >
                        <SafeMediaImage
                          src={ev.fotoUrl}
                          fallbackSrc={DEFAULT_EVENT_IMAGE}
                          alt={ev.namaIven}
                          variant="event"
                        />
                      </button>
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenEvent(ev.id)}
                          className="font-display text-sm font-bold text-slate-900 dark:text-white hover:text-theme-primary hover:underline text-left leading-snug block cursor-pointer"
                        >
                          {ev.namaIven}
                        </button>
                        <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug">
                          {ev.lokasi} · {ev.tanggalMulai}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {ev.championJalurId ? (
                        <button
                          type="button"
                          onClick={() => onOpenJalurProfile(ev.championJalurId)}
                          className="text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trophy className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Juara 1: <JalurName name={ev.championJalurName} />
                          </span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Selesai</span>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenEvent(ev.id)}
                        className="px-2.5 py-1 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Hasil
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Top 5 Leaderboard Widget: 4 cols */}
        <div className="lg:col-span-4 space-y-6 min-w-0">
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-500 shrink-0" />
                <span>{portalSettings.leaderboardSectionTitle || 'Top 5 Leaderboard Prediksi'}</span>
              </h2>
            </div>

            {top5Leaderboard.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                Belum ada peserta komunitas dengan poin prediksi. Jadilah yang pertama menebak pemenang!
              </p>
            ) : (
              <div className="space-y-2.5">
                {top5Leaderboard.map((entry, idx) => (
                  <div
                    key={entry.uid}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-bold tabular-nums shrink-0 ${
                          idx === 0
                            ? 'bg-amber-500 text-slate-950'
                            : idx === 1
                            ? 'bg-slate-300 text-slate-900'
                            : idx === 2
                            ? 'bg-amber-700 text-white'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      {entry.photoURL ? (
                        <img
                          src={entry.photoURL}
                          alt={entry.displayName}
                          className="w-8 h-8 rounded-full object-cover border border-amber-500/40 shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-theme-primary flex items-center justify-center text-xs font-bold shrink-0">
                          {entry.displayName.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                          {entry.displayName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                          {entry.department || 'Komunitas Pacu'}
                        </p>
                      </div>
                    </div>
                    <span className="font-display text-sm font-bold text-theme-accent tabular-nums shrink-0">
                      {entry.points} pts
                    </span>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={onOpenCommunity}
              className="w-full py-2.5 px-4 rounded-lg text-xs font-bold bg-theme-primary transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <PlayCircle className="w-4 h-4" />
              <span>Main Tebak Pemenang &amp; Tukar Poin</span>
            </button>
          </div>
        </div>
      </section>

      {/* Media & Artikel Section */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2">
            <Newspaper className="w-5 h-5 text-theme-accent shrink-0" />
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {portalSettings.mediaSectionTitle || 'Media & Artikel Pacu Jalur'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {['Semua', ...articleCategoryOptions].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setArticleCategory(cat)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  articleCategory === cat
                    ? 'bg-theme-primary border-transparent'
                    : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {filteredArticles.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
            Belum ada artikel pada kategori ini.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {filteredArticles.slice(0, 6).map((art) => (
              <article
                key={art.id}
                onClick={() => setActiveArticle(art)}
                className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 overflow-hidden flex flex-col cursor-pointer hover:border-amber-500/60 transition-colors"
              >
                <div className="h-40 bg-slate-900 overflow-hidden">
                  <SafeMediaImage
                    src={art.imageUrl}
                    fallbackSrc={DEFAULT_EVENT_IMAGE}
                    alt={art.title}
                    variant="event"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <p className="text-[11px] font-bold text-theme-accent uppercase tracking-wide">
                      {art.category}
                    </p>
                    <h3 className="mt-1 font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug group-hover:text-theme-primary">
                      {art.title}
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {art.summary}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">Oleh: {art.authorName}</span>
                    <span className="text-theme-primary font-semibold inline-flex items-center gap-1 shrink-0">
                      <BookOpen className="w-3 h-3" />
                      Baca
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Full Article Modal */}
      {activeArticle && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setActiveArticle(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl"
          >
            <div className="relative h-52 sm:h-64 bg-slate-900">
              <SafeMediaImage
                src={activeArticle.imageUrl}
                fallbackSrc={DEFAULT_EVENT_IMAGE}
                alt={activeArticle.title}
                variant="event"
              />
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                aria-label="Tutup artikel"
                className="absolute top-3 right-3 p-2 rounded-full bg-black/60 text-white hover:bg-black/80 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="text-xs font-semibold text-theme-accent">
                {activeArticle.category} · Penulis: {activeArticle.authorName}
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-snug">
                {activeArticle.title}
              </h2>
              <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                {activeArticle.content}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
