import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Images,
  MapPin,
  Medal,
  Plus,
  Share2,
  Star,
  Swords,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useFavorites } from '../context/FavoritesContext';
import { useTheme } from '../context/ThemeContext';
import {
  fetchJalurMatches,
  fetchPublicJalurMatches,
  submitUserJalurPhoto,
} from '../lib/apiService';
import { formatDateShort, formatEventDateRange } from '../lib/format';
import { buildJalurSharePayload, SharePayload } from '../lib/shareUtils';
import { DEFAULT_PORTAL_SETTINGS, Jalur, JalurPhoto, PacuEvent, PacuMatch } from '../types/models';
import { ImagePickerField } from './ImagePickerField';
import { JalurName } from './JalurName';
import { DEFAULT_EVENT_IMAGE, DEFAULT_JALUR_IMAGE, SafeMediaImage } from './SafeMediaImage';
import { ShareModal } from './ShareModal';

interface JalurProfileViewProps {
  jalur: Jalur;
  allJalur: Jalur[];
  events: PacuEvent[];
  allMatches: PacuMatch[];
  photos: JalurPhoto[];
  canUploadPhoto: boolean;
  onBack: () => void;
  onOpenJalurProfile: (jalurId: string) => void;
  onOpenEvent: (eventId: string) => void;
  onRequestLogin?: () => void;
  onPhotoUploaded?: () => void;
}

export function JalurProfileView({
  jalur,
  allJalur,
  events,
  allMatches,
  photos,
  canUploadPhoto,
  onBack,
  onOpenJalurProfile,
  onOpenEvent,
  onRequestLogin,
  onPhotoUploaded,
}: JalurProfileViewProps) {
  const { authReady, user, isApproved, syncVersion, publicPortal } = useAuth();
  const { isFavorite, toggleFavorite } = useFavorites();
  const { jalurUseAlphabetOnly, jalurTextTransform } = useTheme();
  const portalSettings = publicPortal?.portalSettings || DEFAULT_PORTAL_SETTINGS;
  const [fetchedMatches, setFetchedMatches] = useState<PacuMatch[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(true);
  const [lightboxPhoto, setLightboxPhoto] = useState<JalurPhoto | null>(null);
  const [sharePayload, setSharePayload] = useState<SharePayload | null>(null);
  const favorited = isFavorite(jalur.id);

  // User Gallery Upload Modal (#2)
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadImageUrl, setUploadImageUrl] = useState('');
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    setLoadingMatches(true);
    const loader =
      user && isApproved
        ? fetchJalurMatches(jalur.id)
        : fetchPublicJalurMatches(jalur.id);

    loader
      .then((res) => {
        if (cancelled) return;
        setFetchedMatches(res.matches || []);
        setLoadingMatches(false);
      })
      .catch(() => {
        if (!cancelled) setLoadingMatches(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, isApproved, jalur.id, syncVersion]);

  const eventMap = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const jalurById = useMemo(() => new Map(allJalur.map((j) => [j.id, j])), [allJalur]);

  const rankNumber = useMemo(() => {
    const idx = allJalur.findIndex((j) => j.id === jalur.id);
    return idx >= 0 ? idx + 1 : null;
  }, [allJalur, jalur.id]);

  // Merge fetchedMatches + fallback allMatches
  const matches = useMemo(() => {
    const map = new Map<string, PacuMatch>();
    allMatches
      .filter((m) => m.jalurKiriId === jalur.id || m.jalurKananId === jalur.id)
      .forEach((m) => map.set(m.id, m));
    fetchedMatches.forEach((m) => map.set(m.id, m));
    return Array.from(map.values()).sort((a, b) => {
      const evA = eventMap.get(a.eventId)?.tanggalMulai || '';
      const evB = eventMap.get(b.eventId)?.tanggalMulai || '';
      if (evA !== evB) return evB.localeCompare(evA);
      if (a.roundNumber !== b.roundNumber) return b.roundNumber - a.roundNumber;
      return b.matchOrder - a.matchOrder;
    });
  }, [fetchedMatches, allMatches, jalur.id, eventMap]);

  // #18: Win / Loss Stats & Last 5 Form
  const recordStats = useMemo(() => {
    let wins = 0;
    let losses = 0;
    let bays = 0;
    const recentForm: Array<{
      id: string;
      result: 'M' | 'K' | 'BAY';
      eventName: string;
      opponent: string;
    }> = [];

    for (const m of matches) {
      const isKiri = m.jalurKiriId === jalur.id;
      const oppName = m.isBay
        ? 'BAY'
        : isKiri
        ? m.jalurKananName || 'Belum Cabut Undi'
        : m.jalurKiriName || 'Belum Cabut Undi';
      const evName = eventMap.get(m.eventId)?.namaIven || 'Iven Pacu';

      if (m.isBay && m.winnerSide === 'bay' && isKiri) {
        bays += 1;
        if (recentForm.length < 5) {
          recentForm.push({ id: m.id, result: 'BAY', eventName: evName, opponent: 'BAY' });
        }
      } else if (m.winnerSide === 'kiri' || m.winnerSide === 'kanan') {
        const won = (m.winnerSide === 'kiri' && isKiri) || (m.winnerSide === 'kanan' && !isKiri);
        if (won) wins += 1;
        else losses += 1;
        if (recentForm.length < 5) {
          recentForm.push({
            id: m.id,
            result: won ? 'M' : 'K',
            eventName: evName,
            opponent: oppName,
          });
        }
      }
    }

    const decided = wins + losses;
    const winRate = decided > 0 ? Math.round((wins / decided) * 100) : 0;
    return { wins, losses, bays, decided, winRate, recentForm };
  }, [matches, jalur.id, eventMap]);

  // #15: Lawan Selanjutnya (Upcoming un-decided match in active/upcoming events)
  const upcomingNextMatches = useMemo(() => {
    return matches.filter((m) => {
      if (m.winnerSide !== 'none' || m.isBay) return false;
      const ev = eventMap.get(m.eventId);
      if (ev && ev.status === 'Selesai') return false;
      return Boolean(m.jalurKiriId) && Boolean(m.jalurKananId);
    });
  }, [matches, eventMap]);

  // #4: Auto-synced Iven yang Dimenangkan lengkap dengan foto ivennya
  const wonEvents = useMemo(() => {
    const items: Array<{ event: PacuEvent; rank: number; hadiah?: string }> = [];
    for (const ev of events) {
      const podiumEntry = ev.champions?.find((c) => c.jalurId === jalur.id);
      if (podiumEntry) {
        items.push({ event: ev, rank: podiumEntry.rank, hadiah: podiumEntry.hadiah });
      } else if (ev.championJalurId === jalur.id) {
        items.push({ event: ev, rank: 1 });
      }
    }
    return items.sort((a, b) => a.rank - b.rank || b.event.tanggalMulai.localeCompare(a.event.tanggalMulai));
  }, [events, jalur.id]);

  // Hitungan Prestasi Podium Iven: Juara 1, Juara 2, Juara 3, Peringkat 10 Besar
  const podiumStats = useMemo(() => {
    let juara1 = 0;
    let juara2 = 0;
    let juara3 = 0;
    let top10 = 0;
    for (const item of wonEvents) {
      if (item.rank === 1) juara1 += 1;
      else if (item.rank === 2) juara2 += 1;
      else if (item.rank === 3) juara3 += 1;
      if (item.rank >= 1 && item.rank <= 10) top10 += 1;
    }
    return { juara1, juara2, juara3, top10 };
  }, [wonEvents]);

  // Approved gallery photos for this Jalur (#2)
  const approvedPhotos = useMemo(
    () =>
      photos.filter(
        (p) =>
          p.jalurId === jalur.id &&
          (!p.approvalStatus || p.approvalStatus === 'approved')
      ),
    [photos, jalur.id]
  );

  const tukangList = useMemo(() => jalur.daftarTukang || [], [jalur.daftarTukang]);

  const handleUserUploadPhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadImageUrl.trim()) {
      setUploadError('Pilih atau unggah foto terlebih dahulu.');
      return;
    }
    setUploadBusy(true);
    setUploadError(null);
    setUploadSuccess(null);
    try {
      await submitUserJalurPhoto({
        jalurId: jalur.id,
        imageUrl: uploadImageUrl.trim(),
        caption: uploadCaption.trim(),
      });
      setUploadImageUrl('');
      setUploadCaption('');
      setUploadModalOpen(false);
      setUploadSuccess(
        'Foto berhasil dikirim ke Admin. Foto akan tampil di galeri publik setelah disetujui (ACC) Administrator.'
      );
      onPhotoUploaded?.();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal mengirim foto.');
    } finally {
      setUploadBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Back & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-theme-accent" />
            <span>Kembali</span>
          </button>

          <button
            type="button"
            onClick={() => toggleFavorite(jalur.id)}
            aria-pressed={favorited}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
              favorited
                ? 'bg-amber-500/20 border-amber-500 text-amber-800 dark:text-amber-300'
                : 'bg-white dark:bg-[#0F172A] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-500'
            }`}
          >
            <Star
              className={`w-4 h-4 shrink-0 ${
                favorited ? 'text-amber-500 fill-amber-400' : 'text-amber-500'
              }`}
            />
            <span>{favorited ? 'Jalur Favorit' : 'Favoritkan'}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setSharePayload(
                buildJalurSharePayload(jalur, {
                  rankNumber,
                  juara1Count: podiumStats.juara1,
                  winRate: recordStats.winRate,
                  typo: {
                    useAlphabetOnly: jalurUseAlphabetOnly,
                    textTransform: jalurTextTransform,
                  },
                })
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Share2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Bagikan</span>
          </button>
        </div>

        {rankNumber && (
          <span className="text-xs font-mono font-bold text-theme-accent tabular-nums">
            Peringkat Klasemen Nasional #{rankNumber}
          </span>
        )}
      </div>

      {uploadSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700/60 text-xs sm:text-sm text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{uploadSuccess}</span>
          </div>
          <button type="button" onClick={() => setUploadSuccess(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Hero Profil Jalur */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-5 relative h-56 sm:h-64 lg:h-auto bg-slate-950">
            <SafeMediaImage
              src={jalur.fotoUrl}
              fallbackSrc={DEFAULT_JALUR_IMAGE}
              alt={jalur.namaJalur}
              variant="jalur"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent lg:hidden" />
          </div>

          <div className="lg:col-span-7 p-5 sm:p-7 space-y-5">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-theme-accent">
                Profil Resmi Jalur Pacu
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                <JalurName name={jalur.namaJalur} />
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-theme-accent shrink-0" />
                <span>
                  Desa {jalur.desaAsal}, Kec. {jalur.kecamatanAsal}
                  {jalur.kabupatenAsal ? `, ${jalur.kabupatenAsal}` : ''}
                </span>
              </p>
            </div>

            {/* KPI Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Total Poin', value: jalur.totalPoints, accent: 'text-theme-accent' },
                { label: 'Total Menang', value: jalur.totalWins, accent: 'text-emerald-600 dark:text-emerald-400' },
                { label: 'Iven Diikuti', value: jalur.totalEvents, accent: 'text-theme-primary' },
                { label: 'Rasio Menang', value: `${recordStats.winRate}%`, accent: 'text-sky-600 dark:text-sky-400' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800"
                >
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{stat.label}</p>
                  <p className={`mt-1 font-display text-xl font-extrabold tabular-nums ${stat.accent}`}>
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>

            {/* Hitungan Prestasi Juara 1, Juara 2, Juara 3, & Peringkat 10 Besar */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-500" />
                <span>Catatan Prestasi Podium &amp; 10 Besar Iven</span>
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/60">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">Juara 1</p>
                    <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  </div>
                  <p className="mt-1 font-display text-xl font-extrabold tabular-nums text-amber-700 dark:text-amber-300">
                    {podiumStats.juara1}×
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">Juara 2</p>
                    <Medal className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300 shrink-0" />
                  </div>
                  <p className="mt-1 font-display text-xl font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
                    {podiumStats.juara2}×
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-orange-50/70 dark:bg-orange-950/25 border border-orange-200 dark:border-orange-800/60">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[11px] font-semibold text-orange-800 dark:text-orange-300">Juara 3</p>
                    <Medal className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
                  </div>
                  <p className="mt-1 font-display text-xl font-extrabold tabular-nums text-orange-700 dark:text-orange-300">
                    {podiumStats.juara3}×
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/60">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                      Peringkat 10 Besar
                    </p>
                    <Award className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  </div>
                  <p className="mt-1 font-display text-xl font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
                    {podiumStats.top10}×
                  </p>
                </div>
              </div>
            </div>

            {/* #18: Catatan Menang & Kalah Terakhir */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-amber-500" />
                  <span>Catatan Laga Terakhir (Menang / Kalah)</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  Rekor Laga: {recordStats.wins} Menang · {recordStats.losses} Kalah
                  {recordStats.bays > 0 ? ` · ${recordStats.bays} BAY` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {recordStats.recentForm.length === 0 ? (
                  <span className="text-xs text-slate-400">Belum ada laga tercatat</span>
                ) : (
                  recordStats.recentForm.map((item) => (
                    <span
                      key={item.id}
                      title={`${item.eventName} vs ${item.opponent}`}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold tabular-nums border ${
                        item.result === 'M'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700/60'
                          : item.result === 'K'
                          ? 'bg-red-50 text-red-700 border-red-300 dark:bg-red-950/60 dark:text-red-300 dark:border-red-700/60'
                          : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700/60'
                      }`}
                    >
                      {item.result === 'M' ? 'Menang' : item.result === 'K' ? 'Kalah' : 'BAY'}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* #15: Lawan Selanjutnya (Tersinkron dengan Undian Aktif) */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Swords className="w-5 h-5 text-theme-accent shrink-0" />
            <span>{portalSettings.jalurNextMatchSectionTitle || 'Lawan Selanjutnya di Undian'}</span>
          </h2>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {upcomingNextMatches.length} jadwal
          </span>
        </div>

        {upcomingNextMatches.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-600 dark:text-slate-400 flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-400 shrink-0" />
            <span>Belum ada undian aktif yang belum berpacu untuk jalur ini saat ini.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {upcomingNextMatches.map((m) => {
              const ev = eventMap.get(m.eventId);
              const isKiri = m.jalurKiriId === jalur.id;
              const oppId = isKiri ? m.jalurKananId : m.jalurKiriId;
              const oppName = isKiri ? m.jalurKananName : m.jalurKiriName;
              const oppAsal = isKiri ? m.jalurKananAsal : m.jalurKiriAsal;
              const oppJalur = oppId ? jalurById.get(oppId) : undefined;

              return (
                <div
                  key={m.id}
                  className="rounded-xl border border-amber-400/70 dark:border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/15 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2 text-xs">
                    <span className="font-semibold text-theme-primary leading-snug">
                      {ev?.namaIven || 'Iven Pacu'}
                    </span>
                    <span className="font-mono font-bold text-theme-accent shrink-0 tabular-nums">
                      Putaran {m.roundNumber} · Hilir #{m.matchOrder}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 shrink-0">
                      <SafeMediaImage
                        src={oppJalur?.fotoUrl}
                        fallbackSrc={DEFAULT_JALUR_IMAGE}
                        alt={oppName}
                        variant="jalur"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        <JalurName name={jalur.namaJalur} className="font-semibold" /> ({isKiri ? 'Jalan Kiri' : 'Jalan Kanan'}) vs
                      </p>
                      <button
                        type="button"
                        onClick={() => oppId && onOpenJalurProfile(oppId)}
                        className="font-display text-base font-bold text-slate-900 dark:text-white hover:text-theme-primary hover:underline text-left leading-snug block cursor-pointer"
                      >
                        <JalurName name={oppName} />
                      </button>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-snug">
                        {oppAsal || '-'} · Lawan di {isKiri ? 'Jalan Kanan' : 'Jalan Kiri'}
                      </p>
                    </div>
                  </div>

                  {ev && (
                    <button
                      type="button"
                      onClick={() => onOpenEvent(ev.id)}
                      className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-theme-primary transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>Buka Undian Iven</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* #4: Iven yang Pernah Dimenangkan (Auto-synced + Event Photo) + #3: Daftar Nama Tukang */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Won Events (#4): 7 cols */}
        <section className="lg:col-span-7 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Crown className="w-5 h-5 text-amber-500 shrink-0" />
              <span>
                {portalSettings.jalurWinsSectionTitle || 'Iven yang Pernah Dimenangkan'} ({wonEvents.length})
              </span>
            </h2>
            {wonEvents.length > 0 && (
              <p className="text-[11px] font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                Juara 1: {podiumStats.juara1} · Juara 2: {podiumStats.juara2} · Juara 3: {podiumStats.juara3} · 10 Besar: {podiumStats.top10}
              </p>
            )}
          </div>

          {wonEvents.length === 0 ? (
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 py-4">
              Belum ada gelar juara podium iven yang tercatat untuk jalur ini.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {wonEvents.map(({ event: ev, rank, hadiah }) => (
                <div
                  key={`${ev.id}-${rank}`}
                  onClick={() => onOpenEvent(ev.id)}
                  className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 overflow-hidden hover:border-amber-500/70 transition-colors cursor-pointer"
                >
                  <div className="relative h-40 bg-slate-950">
                    <SafeMediaImage
                      src={ev.fotoUrl}
                      fallbackSrc={DEFAULT_EVENT_IMAGE}
                      alt={ev.namaIven}
                      variant="event"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent p-3 flex flex-col justify-between gap-2">
                      <span className="self-start inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[11px] font-bold shrink-0">
                        <Trophy className="w-3 h-3" />
                        <span>Juara {rank}</span>
                      </span>
                      <h3 className="font-display text-sm font-bold text-white leading-snug">
                        {ev.namaIven}
                      </h3>
                    </div>
                  </div>
                  <div className="p-3 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    <p className="flex items-center gap-1.5 truncate">
                      <MapPin className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="truncate">{ev.lokasi}</span>
                    </p>
                    <p className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 tabular-nums">
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>{formatEventDateRange(ev.tanggalMulai, ev.tanggalSelesai)}</span>
                    </p>
                    {hadiah && (
                      <p className="font-semibold text-emerald-700 dark:text-emerald-400 truncate">
                        {hadiah}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Daftar Nama Tukang (#3): 5 cols */}
        <section className="lg:col-span-5 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-theme-accent shrink-0" />
              <span>
                {portalSettings.tukangSectionTitle || 'Daftar Nama Tukang'} ({tukangList.length})
              </span>
            </h2>
          </div>

          {tukangList.length === 0 ? (
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 py-4">
              {portalSettings.tukangEmptyText ||
                'Daftar nama tukang belum ditambahkan oleh Administrator.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {tukangList.map((t, idx) => (
                <div
                  key={`${t.nama}-${idx}`}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900/50 text-xs sm:text-sm"
                >
                  <span className="font-semibold text-slate-900 dark:text-white truncate">
                    {t.nama}
                  </span>
                  <span className="text-xs font-medium text-theme-accent shrink-0">
                    {t.peran || 'Tukang Jalur'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* #14: Riwayat Pertandingan Rapi Tabel seperti di Hilir */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Award className="w-5 h-5 text-theme-accent shrink-0" />
              <span>
                {portalSettings.jalurHistorySectionTitle || 'Riwayat Pertandingan Jalur'} ({matches.length})
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Data tersusun rapi: nama jalur lawan, asal lawan, jalan, dan iven pacu.
            </p>
          </div>
        </div>

        {loadingMatches && matches.length === 0 ? (
          <div className="p-6 space-y-2.5">
            <div className="h-10 bg-slate-200/70 dark:bg-slate-800 rounded animate-pulse" />
            <div className="h-10 bg-slate-200/70 dark:bg-slate-800 rounded animate-pulse" />
          </div>
        ) : matches.length === 0 ? (
          <div className="p-8 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Belum ada riwayat pertandingan yang tercatat untuk jalur ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">Iven Pacu</th>
                  <th className="py-3 px-4 whitespace-nowrap">Putaran / Hilir</th>
                  <th className="py-3 px-4 whitespace-nowrap">Jalan</th>
                  <th className="py-3 px-4">Jalur Lawan</th>
                  <th className="py-3 px-4">Asal Lawan</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Hasil</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
                {matches.map((m) => {
                  const ev = eventMap.get(m.eventId);
                  const isKiri = m.jalurKiriId === jalur.id;
                  const oppId = isKiri ? m.jalurKananId : m.jalurKiriId;
                  const oppName = m.isBay
                    ? 'BAY (Tanpa Lawan)'
                    : isKiri
                    ? m.jalurKananName || 'Belum Cabut Undi'
                    : m.jalurKiriName || 'Belum Cabut Undi';
                  const oppAsal = m.isBay
                    ? '-'
                    : isKiri
                    ? m.jalurKananAsal || '-'
                    : m.jalurKiriAsal || '-';

                  const isBayWin = m.isBay && m.winnerSide === 'bay' && isKiri;
                  const isWin =
                    isBayWin ||
                    (m.winnerSide === 'kiri' && isKiri) ||
                    (m.winnerSide === 'kanan' && !isKiri);
                  const isLoss =
                    (m.winnerSide === 'kanan' && isKiri) ||
                    (m.winnerSide === 'kiri' && !isKiri);

                  return (
                    <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => ev && onOpenEvent(ev.id)}
                          className="font-semibold text-theme-primary hover:underline text-left cursor-pointer"
                        >
                          {ev?.namaIven || 'Iven Pacu'}
                        </button>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                        Put. {m.roundNumber} · Hilir #{m.matchOrder}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs font-medium text-slate-700 dark:text-slate-300">
                        {isKiri ? 'Jalan Kiri' : 'Jalan Kanan'}
                      </td>
                      <td className="py-3 px-4 font-semibold">
                        {oppId && !m.isBay ? (
                          <button
                            type="button"
                            onClick={() => onOpenJalurProfile(oppId)}
                            className="text-slate-900 dark:text-white hover:text-theme-primary hover:underline text-left cursor-pointer"
                          >
                            <JalurName name={oppName} />
                          </button>
                        ) : (
                          <span className="text-slate-500">{oppName}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                        {oppAsal}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {isBayWin ? (
                          <span className="font-bold text-amber-600 dark:text-amber-300">Lolos BAY</span>
                        ) : isWin ? (
                          <span className="font-bold text-emerald-700 dark:text-emerald-400">Menang</span>
                        ) : isLoss ? (
                          <span className="font-semibold text-red-600 dark:text-red-400">Kalah</span>
                        ) : (
                          <span className="text-xs text-slate-500">Menunggu</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* #2: Galeri Foto Jalur (Disetujui Admin) + Tombol Tambah Foto Pengguna */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Images className="w-5 h-5 text-theme-accent shrink-0" />
              <span>
                {portalSettings.jalurGallerySectionTitle || 'Galeri Foto Jalur'} ({approvedPhotos.length})
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Foto yang dikirim pengguna tampil setelah di-ACC oleh Administrator.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!canUploadPhoto) {
                onRequestLogin?.();
              } else {
                setUploadError(null);
                setUploadModalOpen(true);
              }
            }}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-theme-primary transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{canUploadPhoto ? 'Tambah Foto ke Galeri' : 'Masuk untuk Kirim Foto'}</span>
          </button>
        </div>

        {approvedPhotos.length === 0 ? (
          <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center">
            <Camera className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Belum ada foto terverifikasi di galeri jalur ini.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {approvedPhotos.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setLightboxPhoto(p)}
                className="group text-left rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-900/60 hover:border-amber-500/60 transition-colors cursor-pointer"
              >
                <div className="aspect-[4/3] bg-black overflow-hidden">
                  <img
                    src={p.imageUrl}
                    alt={p.caption || jalur.namaJalur}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="p-3 space-y-1">
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200 line-clamp-2">
                    {p.caption || 'Dokumentasi jalur'}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="truncate">{p.uploadedByName || 'Kontributor'}</span>
                    <span className="tabular-nums shrink-0">{formatDateShort(p.createdAt)}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Lightbox Modal */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl bg-white dark:bg-[#0F172A] rounded-2xl overflow-hidden border border-slate-700"
          >
            <div className="relative bg-black max-h-[75vh] flex items-center justify-center">
              <img
                src={lightboxPhoto.imageUrl}
                alt={lightboxPhoto.caption || jalur.namaJalur}
                className="max-h-[75vh] w-auto object-contain"
              />
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="absolute top-3 right-3 p-2 rounded-full bg-black/60 text-white hover:bg-black/80 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex items-center justify-between gap-3 text-xs sm:text-sm">
              <span className="font-medium text-slate-900 dark:text-white">
                {lightboxPhoto.caption ? lightboxPhoto.caption : <JalurName name={jalur.namaJalur} />}
              </span>
              <span className="text-slate-500 shrink-0">{formatDateShort(lightboxPhoto.createdAt)}</span>
            </div>
          </div>
        </div>
      )}

      {/* User Upload Gallery Modal (#2) */}
      {uploadModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden shadow-2xl">
            <div className="h-1 bg-theme-stripe" />
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Kirim Foto ke Galeri <JalurName name={jalur.namaJalur} />
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Foto akan muncul di galeri setelah disetujui (ACC) oleh Admin.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleUserUploadPhoto(e)} className="p-5 space-y-4">
              <ImagePickerField
                label="Pilih Foto Dokumentasi Jalur"
                value={uploadImageUrl}
                onChange={setUploadImageUrl}
              />

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Keterangan / Caption Foto
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={uploadCaption}
                  onChange={(e) => setUploadCaption(e.target.value)}
                  placeholder="Contoh: Persiapan turun ke tepian..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>

              {uploadError && (
                <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-2.5 rounded-lg">
                  {uploadError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUploadModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={uploadBusy}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-theme-primary disabled:opacity-50 cursor-pointer"
                >
                  {uploadBusy ? 'Mengirim...' : 'Kirim Foto (Menunggu ACC)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ShareModal payload={sharePayload} onClose={() => setSharePayload(null)} />
    </div>
  );
}
