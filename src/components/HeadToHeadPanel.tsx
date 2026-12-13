import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Calendar,
  CheckCircle2,
  MapPin,
  Search,
  Swords,
  Trophy,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  fetchHeadToHead,
  fetchPublicHeadToHead,
  HeadToHeadResponse,
} from '../lib/apiService';
import { formatJalurDisplayName } from '../lib/themeUtils';
import { DEFAULT_PORTAL_SETTINGS, Jalur } from '../types/models';
import { JalurName } from './JalurName';
import { DEFAULT_JALUR_IMAGE, SafeMediaImage } from './SafeMediaImage';
import { EventStatusLabel } from './StatusText';

interface HeadToHeadPanelProps {
  allJalur: Jalur[];
  selectedAId: string;
  selectedBId: string;
  onSelectPair: (jalurAId: string, jalurBId: string) => void;
  onOpenMatchInBracket: (eventId: string, roundNumber: number, matchId: string) => void;
  onOpenJalurProfile?: (jalurId: string) => void;
}

export function HeadToHeadPanel({
  allJalur,
  selectedAId,
  selectedBId,
  onSelectPair,
  onOpenMatchInBracket,
  onOpenJalurProfile,
}: HeadToHeadPanelProps) {
  const { authReady, user, isApproved, syncVersion, publicPortal } = useAuth();
  const { jalurUseAlphabetOnly, jalurTextTransform } = useTheme();
  const portalSettings = publicPortal?.portalSettings || DEFAULT_PORTAL_SETTINGS;
  const [searchA, setSearchA] = useState('');
  const [searchB, setSearchB] = useState('');
  const [focusA, setFocusA] = useState(false);
  const [focusB, setFocusB] = useState(false);
  const [data, setData] = useState<HeadToHeadResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boxARef = useRef<HTMLDivElement>(null);
  const boxBRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (boxARef.current && !boxARef.current.contains(e.target as Node)) {
        setFocusA(false);
      }
      if (boxBRef.current && !boxBRef.current.contains(e.target as Node)) {
        setFocusB(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const jalurOptionsA = useMemo(() => {
    const q = searchA.trim().toLowerCase();
    return allJalur.filter((j) => {
      if (j.id === selectedBId) return false;
      if (!q) return true;
      return (
        j.namaJalur.toLowerCase().includes(q) ||
        j.desaAsal.toLowerCase().includes(q) ||
        j.kecamatanAsal.toLowerCase().includes(q) ||
        (j.kabupatenAsal || '').toLowerCase().includes(q)
      );
    });
  }, [allJalur, selectedBId, searchA]);

  const jalurOptionsB = useMemo(() => {
    const q = searchB.trim().toLowerCase();
    return allJalur.filter((j) => {
      if (j.id === selectedAId) return false;
      if (!q) return true;
      return (
        j.namaJalur.toLowerCase().includes(q) ||
        j.desaAsal.toLowerCase().includes(q) ||
        j.kecamatanAsal.toLowerCase().includes(q) ||
        (j.kabupatenAsal || '').toLowerCase().includes(q)
      );
    });
  }, [allJalur, selectedAId, searchB]);

  // #17: Always compute top 5 recommended Jalur on focus / search
  const recommendationsA = useMemo(() => jalurOptionsA.slice(0, 5), [jalurOptionsA]);
  const recommendationsB = useMemo(() => jalurOptionsB.slice(0, 5), [jalurOptionsB]);

  const previewA = useMemo(
    () => allJalur.find((j) => j.id === selectedAId) || null,
    [allJalur, selectedAId]
  );
  const previewB = useMemo(
    () => allJalur.find((j) => j.id === selectedBId) || null,
    [allJalur, selectedBId]
  );

  useEffect(() => {
    if (!authReady) return;
    if (!selectedAId || !selectedBId || selectedAId === selectedBId) {
      setData(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const fetcher =
      user && isApproved
        ? fetchHeadToHead(selectedAId, selectedBId)
        : fetchPublicHeadToHead(selectedAId, selectedBId);

    fetcher
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat data Head to Head.');
        setData(null);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, isApproved, selectedAId, selectedBId, syncVersion]);

  const activeBracketMeetings = useMemo(() => {
    if (!data) return [];
    return data.matches.filter(
      (m) => m.winnerSide === 'none' || m.eventStatus === 'Berlangsung' || m.eventStatus === 'Akan Datang'
    );
  }, [data]);

  const handleSwapSelection = () => {
    onSelectPair(selectedBId, selectedAId);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
          {portalSettings.h2hPageTitle || 'Head to Head Jalur'}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {portalSettings.h2hPageSubtitle ||
            'Tekan kolom pencarian untuk melihat langsung rekomendasi 5 jalur sesuai pencarian, lalu bandingkan riwayat pertemuan di bagan undian.'}
        </p>
      </div>

      {/* Dual Jalur Selector */}
      <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
        {allJalur.length < 2 ? (
          <div className="p-8 text-center">
            <Swords className="w-8 h-8 text-theme-accent mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Minimal diperlukan 2 jalur terdaftar
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Tambahkan minimal dua data jalur di menu Kelola Jalur untuk mulai membandingkan Head to Head.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-11 gap-4 items-end">
            {/* Jalur A Selector with Instant 5 Recommendations (#17) */}
            <div ref={boxARef} className="lg:col-span-5 space-y-2 relative">
              <label htmlFor="h2hSearchA" className="block text-xs font-semibold text-theme-accent">
                Jalur Pertama (A)
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="h2hSearchA"
                  type="text"
                  value={searchA}
                  onFocus={() => setFocusA(true)}
                  onChange={(e) => {
                    setSearchA(e.target.value);
                    setFocusA(true);
                  }}
                  placeholder="Cari nama jalur / desa (muncul 5 rekomendasi)..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 text-slate-900 border border-slate-300 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
                {focusA && (
                  <div className="absolute left-0 right-0 mt-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-30 p-1.5 space-y-1">
                    <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Rekomendasi {recommendationsA.length} Jalur
                    </p>
                    {recommendationsA.length === 0 ? (
                      <p className="px-2.5 py-2 text-xs text-slate-500">
                        Tidak ada jalur yang cocok.
                      </p>
                    ) : (
                      recommendationsA.map((j) => (
                        <button
                          key={j.id}
                          type="button"
                          onClick={() => {
                            onSelectPair(j.id, selectedBId);
                            setSearchA('');
                            setFocusA(false);
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            selectedAId === j.id
                              ? 'bg-theme-soft text-theme-primary font-bold'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-7 h-7 rounded overflow-hidden shrink-0 bg-slate-900">
                              <SafeMediaImage
                                src={j.fotoUrl}
                                fallbackSrc={DEFAULT_JALUR_IMAGE}
                                alt={j.namaJalur}
                                variant="jalur"
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 dark:text-white truncate">
                                <JalurName name={j.namaJalur} />
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {j.desaAsal}, {j.kecamatanAsal}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono text-[11px] text-theme-accent shrink-0 tabular-nums">
                            {j.totalPoints} pts
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <select
                aria-label="Pilih Jalur Pertama"
                value={selectedAId}
                onChange={(e) => onSelectPair(e.target.value, selectedBId)}
                className="w-full px-3.5 py-2 text-sm bg-slate-50 text-slate-900 border border-slate-300 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700 rounded-lg focus:outline-none"
              >
                <option value="">— Pilih Jalur Pertama —</option>
                {jalurOptionsA.map((j) => (
                  <option key={j.id} value={j.id}>
                    {formatJalurDisplayName(j.namaJalur, jalurUseAlphabetOnly, jalurTextTransform)} — {j.desaAsal}, {j.kecamatanAsal}
                  </option>
                ))}
              </select>
            </div>

            {/* Swap Button */}
            <div className="lg:col-span-1 flex items-center justify-center">
              <button
                type="button"
                onClick={handleSwapSelection}
                disabled={!selectedAId && !selectedBId}
                title="Tukar posisi Jalur A dan Jalur B"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-theme-accent bg-slate-100 hover:bg-slate-200 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4" />
                <span className="lg:hidden">Tukar</span>
              </button>
            </div>

            {/* Jalur B Selector with Instant 5 Recommendations (#17) */}
            <div ref={boxBRef} className="lg:col-span-5 space-y-2 relative">
              <label htmlFor="h2hSearchB" className="block text-xs font-semibold text-theme-primary">
                Jalur Kedua (B)
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="h2hSearchB"
                  type="text"
                  value={searchB}
                  onFocus={() => setFocusB(true)}
                  onChange={(e) => {
                    setSearchB(e.target.value);
                    setFocusB(true);
                  }}
                  placeholder="Cari nama jalur / desa (muncul 5 rekomendasi)..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 text-slate-900 border border-slate-300 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
                {focusB && (
                  <div className="absolute left-0 right-0 mt-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-30 p-1.5 space-y-1">
                    <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Rekomendasi {recommendationsB.length} Jalur
                    </p>
                    {recommendationsB.length === 0 ? (
                      <p className="px-2.5 py-2 text-xs text-slate-500">
                        Tidak ada jalur yang cocok.
                      </p>
                    ) : (
                      recommendationsB.map((j) => (
                        <button
                          key={j.id}
                          type="button"
                          onClick={() => {
                            onSelectPair(selectedAId, j.id);
                            setSearchB('');
                            setFocusB(false);
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            selectedBId === j.id
                              ? 'bg-theme-soft text-theme-primary font-bold'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-7 h-7 rounded overflow-hidden shrink-0 bg-slate-900">
                              <SafeMediaImage
                                src={j.fotoUrl}
                                fallbackSrc={DEFAULT_JALUR_IMAGE}
                                alt={j.namaJalur}
                                variant="jalur"
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 dark:text-white truncate">
                                <JalurName name={j.namaJalur} />
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {j.desaAsal}, {j.kecamatanAsal}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono text-[11px] text-theme-accent shrink-0 tabular-nums">
                            {j.totalPoints} pts
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <select
                aria-label="Pilih Jalur Kedua"
                value={selectedBId}
                onChange={(e) => onSelectPair(selectedAId, e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-slate-50 text-slate-900 border border-slate-300 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700 rounded-lg focus:outline-none"
              >
                <option value="">— Pilih Jalur Kedua —</option>
                {jalurOptionsB.map((j) => (
                  <option key={j.id} value={j.id}>
                    {formatJalurDisplayName(j.namaJalur, jalurUseAlphabetOnly, jalurTextTransform)} — {j.desaAsal}, {j.kecamatanAsal}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Empty prompt if pair not complete */}
      {allJalur.length >= 2 && (!selectedAId || !selectedBId) && (
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <Swords className="w-9 h-9 text-theme-accent mx-auto" />
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Pilih dua jalur di atas untuk melihat perbandingan Head to Head
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            Saat kedua jalur sudah dipilih, setiap pertemuan keduanya di bagan undian iven akan otomatis terdeteksi di sini dan ditandai pada bagan.
          </p>
          <button
            type="button"
            onClick={() => onSelectPair(allJalur[0].id, allJalur[1].id)}
            className="mt-2 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <span>Bandingkan Peringkat #1 vs #2</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-800/70 rounded-xl p-4 text-sm dark:text-red-200">
          {error}
        </div>
      )}

      {loading && selectedAId && selectedBId && (
        <div className="space-y-4">
          <div className="h-44 bg-slate-200/70 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
          <div className="h-32 bg-slate-200/70 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
        </div>
      )}

      {/* Comparison & Automatic Bracket Match Detection */}
      {!loading && data && previewA && previewB && (
        <div className="space-y-6">
          {/* Active Bracket Meeting Alert */}
          {activeBracketMeetings.length > 0 && (
            <div className="bg-theme-soft border border-amber-400/70 rounded-xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-theme-accent">
                    Pertemuan Aktif Terdeteksi di Bagan Iven
                  </p>
                  <p className="font-display text-base font-bold text-slate-900 dark:text-white">
                    <JalurName name={data.jalurA.namaJalur} /> vs{' '}
                    <JalurName name={data.jalurB.namaJalur} /> bertemu di bagan undian
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-theme-accent tabular-nums whitespace-nowrap shrink-0">
                  {activeBracketMeetings.length} hilir
                </span>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] rounded-lg">
                {activeBracketMeetings.map((m) => (
                  <div
                    key={m.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {m.eventName}
                        </span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <EventStatusLabel status={m.eventStatus} />
                      </div>
                      <p className="text-xs font-mono text-theme-accent tabular-nums">
                        Hari ke-{m.dayNumber} · Putaran ke-{m.roundNumber} ({m.roundName}) · Hilir ke-{m.matchOrder}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Jalan Kiri:{' '}
                        <span className="text-slate-900 dark:text-slate-200 font-medium">
                          {m.jalurKiriName}
                        </span>{' '}
                        vs Jalan Kanan:{' '}
                        <span className="text-slate-900 dark:text-slate-200 font-medium">
                          {m.jalurKananName}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenMatchInBracket(m.eventId, m.roundNumber, m.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Lihat di Bagan</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Side-by-Side Comparison Card */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
            <div className="grid grid-cols-1 lg:grid-cols-11 gap-5 items-center">
              {/* Jalur A Profile */}
              <div className="lg:col-span-4 flex items-center gap-4">
                <div className="w-16 h-16 rounded-xl overflow-hidden border border-amber-500/40 bg-black shrink-0">
                  <SafeMediaImage
                    src={data.jalurA.fotoUrl}
                    fallbackSrc={DEFAULT_JALUR_IMAGE}
                    alt={data.jalurA.namaJalur}
                    variant="jalur"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-theme-accent">Jalur Pertama</p>
                  <button
                    type="button"
                    onClick={() => onOpenJalurProfile?.(data.jalurA.id)}
                    className="font-display text-lg font-bold text-slate-900 dark:text-white hover:text-theme-primary hover:underline text-left truncate block cursor-pointer"
                  >
                    <JalurName name={data.jalurA.namaJalur} />
                  </button>
                  <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                    {data.jalurA.desaAsal}, Kec. {data.jalurA.kecamatanAsal}
                  </p>
                  <p className="mt-1 text-xs font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                    {data.jalurA.totalPoints} poin · {data.jalurA.totalWins} menang
                  </p>
                </div>
              </div>

              {/* H2H Score Center */}
              <div className="lg:col-span-3 py-4 px-5 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl text-center space-y-1.5">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Skor Head to Head
                </p>
                <div className="flex items-center justify-center gap-4 font-mono text-3xl font-bold tabular-nums">
                  <span className="text-theme-accent">{data.summary.aWins}</span>
                  <span className="text-base text-slate-400">:</span>
                  <span className="text-theme-primary">{data.summary.bWins}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                  {data.summary.totalMeetings} pertemuan
                  {data.summary.pendingCount > 0 ? ` · ${data.summary.pendingCount} menunggu` : ''}
                </p>
              </div>

              {/* Jalur B Profile */}
              <div className="lg:col-span-4 flex items-center gap-4 lg:flex-row-reverse lg:text-right">
                <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-black shrink-0">
                  <SafeMediaImage
                    src={data.jalurB.fotoUrl}
                    fallbackSrc={DEFAULT_JALUR_IMAGE}
                    alt={data.jalurB.namaJalur}
                    variant="jalur"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-theme-primary">Jalur Kedua</p>
                  <button
                    type="button"
                    onClick={() => onOpenJalurProfile?.(data.jalurB.id)}
                    className="font-display text-lg font-bold text-slate-900 dark:text-white hover:text-theme-primary hover:underline truncate block cursor-pointer"
                  >
                    <JalurName name={data.jalurB.namaJalur} />
                  </button>
                  <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                    {data.jalurB.desaAsal}, Kec. {data.jalurB.kecamatanAsal}
                  </p>
                  <p className="mt-1 text-xs font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                    {data.jalurB.totalPoints} poin · {data.jalurB.totalWins} menang
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* All Meetings History & Bracket Links */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Riwayat &amp; Jadwal Pertemuan ({data.matches.length})
              </h2>
              <span className="text-xs text-slate-600 dark:text-slate-400">
                Klik nama jalur untuk membuka profil lengkap
              </span>
            </div>

            {data.matches.length === 0 ? (
              <div className="p-10 text-center">
                <Trophy className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Kedua jalur ini belum pernah bertemu di bagan iven
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Jika panitia memasangkan kedua jalur ini di salah satu iven, jadwal dan hasil hilir akan otomatis muncul di halaman ini.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.matches.map((m) => {
                  const aIsKiri = m.jalurKiriId === data.jalurA.id;
                  const winnerIsA = m.winnerJalurId === data.jalurA.id;
                  const winnerIsB = m.winnerJalurId === data.jalurB.id;

                  return (
                    <div
                      key={m.id}
                      className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {m.eventName}
                          </span>
                          <span className="text-slate-400" aria-hidden="true">·</span>
                          <EventStatusLabel status={m.eventStatus} />
                          {m.eventLokasi && (
                            <>
                              <span className="text-slate-400" aria-hidden="true">·</span>
                              <span className="text-slate-600 dark:text-slate-400 inline-flex items-center gap-1">
                                <MapPin className="w-3 h-3" />
                                {m.eventLokasi}
                              </span>
                            </>
                          )}
                          {m.eventTanggal && (
                            <>
                              <span className="text-slate-400" aria-hidden="true">·</span>
                              <span className="text-slate-600 dark:text-slate-400 inline-flex items-center gap-1 font-mono tabular-nums">
                                <Calendar className="w-3 h-3" />
                                {m.eventTanggal}
                              </span>
                            </>
                          )}
                        </div>

                        <p className="text-xs font-mono font-semibold text-theme-accent tabular-nums">
                          Hari ke-{m.dayNumber} · Putaran ke-{m.roundNumber} ({m.roundName}) · Hilir ke-{m.matchOrder}
                        </p>

                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <button
                            type="button"
                            onClick={() => onOpenJalurProfile?.(m.jalurKiriId)}
                            className={`hover:underline cursor-pointer ${
                              aIsKiri
                                ? 'font-bold text-theme-accent'
                                : 'font-bold text-theme-primary'
                            }`}
                          >
                            <JalurName name={m.jalurKiriName} />
                          </button>
                          <span className="text-xs text-slate-500">(Jalan Kiri)</span>
                          <span className="text-xs font-mono text-slate-500">vs</span>
                          <button
                            type="button"
                            onClick={() => onOpenJalurProfile?.(m.jalurKananId)}
                            className={`hover:underline cursor-pointer ${
                              !aIsKiri
                                ? 'font-bold text-theme-accent'
                                : 'font-bold text-theme-primary'
                            }`}
                          >
                            <JalurName name={m.jalurKananName} />
                          </button>
                          <span className="text-xs text-slate-500">(Jalan Kanan)</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 shrink-0">
                        {m.winnerSide === 'none' ? (
                          <span className="text-xs font-medium text-theme-accent">
                            Menunggu hasil hilir
                          </span>
                        ) : (
                          <span
                            className={`text-xs font-semibold inline-flex items-center gap-1 ${
                              winnerIsA
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : winnerIsB
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              Pemenang: <JalurName name={m.winnerJalurName} /> (+{m.winPoints} poin)
                            </span>
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenMatchInBracket(m.eventId, m.roundNumber, m.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 dark:text-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 rounded-md whitespace-nowrap cursor-pointer"
                        >
                          <span>Buka di Bagan</span>
                          <ArrowRight className="w-3.5 h-3.5 text-theme-accent" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
