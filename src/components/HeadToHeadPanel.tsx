import React, { useEffect, useMemo, useState } from 'react';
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
import { fetchHeadToHead, HeadToHeadResponse } from '../lib/apiService';
import { Jalur } from '../types/models';
import { DEFAULT_JALUR_IMAGE, SafeMediaImage } from './SafeMediaImage';
import { EventStatusLabel } from './StatusText';

interface HeadToHeadPanelProps {
  allJalur: Jalur[];
  selectedAId: string;
  selectedBId: string;
  onSelectPair: (jalurAId: string, jalurBId: string) => void;
  onOpenMatchInBracket: (eventId: string, roundNumber: number, matchId: string) => void;
}

export function HeadToHeadPanel({
  allJalur,
  selectedAId,
  selectedBId,
  onSelectPair,
  onOpenMatchInBracket,
}: HeadToHeadPanelProps) {
  const { authReady, user, isApproved, syncVersion } = useAuth();
  const [searchA, setSearchA] = useState('');
  const [searchB, setSearchB] = useState('');
  const [data, setData] = useState<HeadToHeadResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const previewA = useMemo(
    () => allJalur.find((j) => j.id === selectedAId) || null,
    [allJalur, selectedAId]
  );
  const previewB = useMemo(
    () => allJalur.find((j) => j.id === selectedBId) || null,
    [allJalur, selectedBId]
  );

  useEffect(() => {
    if (!authReady || !user || !isApproved) return;
    if (!selectedAId || !selectedBId || selectedAId === selectedBId) {
      setData(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchHeadToHead(selectedAId, selectedBId)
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
        <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">Head to Head Jalur</h1>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
          Pilih dua jalur untuk membandingkan statistik, riwayat pertemuan, serta memantau otomatis jika keduanya bertemu di bagan undian iven.
        </p>
      </div>

      {/* Dual Jalur Selector */}
      <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-5 sm:p-6 space-y-5">
        {allJalur.length < 2 ? (
          <div className="p-8 text-center">
            <Swords className="w-8 h-8 text-amber-600/70 dark:text-amber-400/60 mx-auto mb-3" />
            <p className="text-sm font-medium text-stone-800 dark:text-stone-200">Minimal diperlukan 2 jalur terdaftar</p>
            <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
              Tambahkan minimal dua data jalur di menu Kelola Jalur untuk mulai membandingkan Head to Head.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-11 gap-4 items-end">
            {/* Jalur A Selector */}
            <div className="lg:col-span-5 space-y-2">
              <label htmlFor="h2hJalurA" className="block text-xs font-semibold text-amber-700 dark:text-amber-300">
                Jalur Pertama (A)
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 dark:text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchA}
                  onChange={(e) => setSearchA(e.target.value)}
                  placeholder="Filter nama jalur / desa..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#2D2020] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400 placeholder:text-stone-500"
                />
              </div>
              <select
                id="h2hJalurA"
                value={selectedAId}
                onChange={(e) => onSelectPair(e.target.value, selectedBId)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400"
              >
                <option value="">— Pilih Jalur Pertama —</option>
                {jalurOptionsA.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.namaJalur} — {j.desaAsal}, {j.kecamatanAsal}
                    {j.kabupatenAsal ? ` (${j.kabupatenAsal})` : ''}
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
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-amber-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-amber-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4" />
                <span className="lg:hidden">Tukar</span>
              </button>
            </div>

            {/* Jalur B Selector */}
            <div className="lg:col-span-5 space-y-2">
              <label htmlFor="h2hJalurB" className="block text-xs font-semibold text-red-700 dark:text-red-400">
                Jalur Kedua (B)
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 dark:text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchB}
                  onChange={(e) => setSearchB(e.target.value)}
                  placeholder="Filter nama jalur / desa..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#2D2020] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400 placeholder:text-stone-500"
                />
              </div>
              <select
                id="h2hJalurB"
                value={selectedBId}
                onChange={(e) => onSelectPair(selectedAId, e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400"
              >
                <option value="">— Pilih Jalur Kedua —</option>
                {jalurOptionsB.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.namaJalur} — {j.desaAsal}, {j.kecamatanAsal}
                    {j.kabupatenAsal ? ` (${j.kabupatenAsal})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Empty prompt if pair not complete */}
      {allJalur.length >= 2 && (!selectedAId || !selectedBId) && (
        <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-10 text-center space-y-3">
          <Swords className="w-9 h-9 text-amber-600/80 dark:text-amber-400/70 mx-auto" />
          <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            Pilih dua jalur di atas untuk melihat perbandingan Head to Head
          </p>
          <p className="text-xs text-stone-600 dark:text-stone-400 max-w-md mx-auto">
            Saat kedua jalur sudah dipilih, setiap pertemuan keduanya di bagan undian iven akan otomatis terdeteksi di sini dan ditandai pada bagan.
          </p>
          {allJalur.length >= 2 && (
            <button
              type="button"
              onClick={() => onSelectPair(allJalur[0].id, allJalur[1].id)}
              className="mt-2 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Bandingkan Peringkat #1 vs #2</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-800/70 rounded-xl p-4 text-sm dark:text-red-200">
          {error}
        </div>
      )}

      {loading && selectedAId && selectedBId && (
        <div className="space-y-4">
          <div className="h-44 bg-stone-200/70 dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl animate-pulse" />
          <div className="h-32 bg-stone-200/70 dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl animate-pulse" />
        </div>
      )}

      {/* Comparison & Automatic Bracket Match Detection */}
      {!loading && data && previewA && previewB && (
        <div className="space-y-6">
          {/* Active Bracket Meeting Alert */}
          {activeBracketMeetings.length > 0 && (
            <div className="bg-gradient-to-r from-red-50 via-white to-amber-50 border border-amber-400 dark:bg-gradient-to-r dark:from-red-950/75 dark:via-[#1C1111] dark:to-amber-950/45 dark:border-amber-400/60 rounded-xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                    Pertemuan Aktif Terdeteksi di Bagan Iven
                  </p>
                  <p className="font-display text-base font-bold text-stone-900 dark:text-white">
                    {data.jalurA.namaJalur} vs {data.jalurB.namaJalur} bertemu di bagan undian
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-amber-800 dark:text-amber-300 tabular-nums whitespace-nowrap shrink-0">
                  {activeBracketMeetings.length} hilir
                </span>
              </div>

              <div className="divide-y divide-stone-200 border border-stone-200 bg-white dark:divide-[#342323] dark:border-[#3B2626] rounded-lg dark:bg-[#0D0909]/85">
                {activeBracketMeetings.map((m) => (
                  <div
                    key={m.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-stone-900 dark:text-stone-100">{m.eventName}</span>
                        <span className="text-stone-400 dark:text-stone-600" aria-hidden="true">·</span>
                        <EventStatusLabel status={m.eventStatus} />
                      </div>
                      <p className="text-xs font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                        Hari ke-{m.dayNumber} · Putaran ke-{m.roundNumber} ({m.roundName}) · Hilir ke-{m.matchOrder}
                      </p>
                      <p className="text-xs text-stone-600 dark:text-stone-400">
                        Jalan Kiri: <span className="text-stone-900 dark:text-stone-200 font-medium">{m.jalurKiriName}</span> vs Jalur Kanan:{' '}
                        <span className="text-stone-900 dark:text-stone-200 font-medium">{m.jalurKananName}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenMatchInBracket(m.eventId, m.roundNumber, m.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
          <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-5 sm:p-6">
            <div className="grid grid-cols-1 lg:grid-cols-11 gap-5 items-center">
              {/* Jalur A Profile */}
              <div className="lg:col-span-4 flex items-center gap-4">
                <div className="w-16 h-16 rounded-xl overflow-hidden border border-amber-500/50 dark:border-amber-400/40 bg-black shrink-0">
                  <SafeMediaImage
                    src={data.jalurA.fotoUrl}
                    fallbackSrc={DEFAULT_JALUR_IMAGE}
                    alt={data.jalurA.namaJalur}
                    variant="jalur"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-amber-700 dark:text-amber-300">Jalur Pertama</p>
                  <h2 className="font-display text-lg font-bold text-stone-900 dark:text-white truncate">
                    {data.jalurA.namaJalur}
                  </h2>
                  <p className="text-xs text-stone-600 dark:text-stone-400 truncate">
                    {data.jalurA.desaAsal}, Kec. {data.jalurA.kecamatanAsal}
                    {data.jalurA.kabupatenAsal ? `, ${data.jalurA.kabupatenAsal}` : ''}
                  </p>
                  <p className="mt-1 text-xs font-mono text-stone-700 dark:text-stone-300 tabular-nums">
                    {data.jalurA.totalPoints} poin · {data.jalurA.totalWins} menang
                  </p>
                </div>
              </div>

              {/* H2H Score Center */}
              <div className="lg:col-span-3 py-4 px-5 bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#2A1D1D] rounded-xl text-center space-y-1.5">
                <p className="text-xs font-medium text-stone-600 dark:text-stone-400">Skor Head to Head</p>
                <div className="flex items-center justify-center gap-4 font-mono text-3xl font-bold tabular-nums">
                  <span className="text-amber-700 dark:text-amber-300">{data.summary.aWins}</span>
                  <span className="text-base text-stone-400 dark:text-stone-600">:</span>
                  <span className="text-red-700 dark:text-red-400">{data.summary.bWins}</span>
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 font-mono tabular-nums">
                  {data.summary.totalMeetings} pertemuan
                  {data.summary.pendingCount > 0 ? ` · ${data.summary.pendingCount} menunggu` : ''}
                </p>
              </div>

              {/* Jalur B Profile */}
              <div className="lg:col-span-4 flex items-center gap-4 lg:flex-row-reverse lg:text-right">
                <div className="w-16 h-16 rounded-xl overflow-hidden border border-red-500/40 bg-black shrink-0">
                  <SafeMediaImage
                    src={data.jalurB.fotoUrl}
                    fallbackSrc={DEFAULT_JALUR_IMAGE}
                    alt={data.jalurB.namaJalur}
                    variant="jalur"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-red-700 dark:text-red-400">Jalur Kedua</p>
                  <h2 className="font-display text-lg font-bold text-stone-900 dark:text-white truncate">
                    {data.jalurB.namaJalur}
                  </h2>
                  <p className="text-xs text-stone-600 dark:text-stone-400 truncate">
                    {data.jalurB.desaAsal}, Kec. {data.jalurB.kecamatanAsal}
                    {data.jalurB.kabupatenAsal ? `, ${data.jalurB.kabupatenAsal}` : ''}
                  </p>
                  <p className="mt-1 text-xs font-mono text-stone-700 dark:text-stone-300 tabular-nums">
                    {data.jalurB.totalPoints} poin · {data.jalurB.totalWins} menang
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* All Meetings History & Bracket Links */}
          <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between gap-4">
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Riwayat &amp; Jadwal Pertemuan ({data.matches.length})
              </h2>
              <span className="text-xs text-stone-600 dark:text-stone-400">
                Otomatis tersinkron dengan seluruh bagan iven
              </span>
            </div>

            {data.matches.length === 0 ? (
              <div className="p-10 text-center">
                <Trophy className="w-8 h-8 text-stone-400 dark:text-stone-500 mx-auto mb-3" />
                <p className="text-sm font-medium text-stone-800 dark:text-stone-200">
                  Kedua jalur ini belum pernah bertemu di bagan iven
                </p>
                <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                  Jika panitia memasangkan kedua jalur ini di salah satu iven, jadwal dan hasil hilir akan otomatis muncul di halaman ini dan di bagan.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-stone-200 dark:divide-[#221818]">
                {data.matches.map((m) => {
                  const aIsKiri = m.jalurKiriId === data.jalurA.id;
                  const winnerIsA = m.winnerJalurId === data.jalurA.id;
                  const winnerIsB = m.winnerJalurId === data.jalurB.id;

                  return (
                    <div
                      key={m.id}
                      className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-stone-50 dark:hover:bg-[#191313] transition-colors"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-stone-900 dark:text-stone-100">{m.eventName}</span>
                          <span className="text-stone-400 dark:text-stone-600" aria-hidden="true">·</span>
                          <EventStatusLabel status={m.eventStatus} />
                          {m.eventLokasi && (
                            <>
                              <span className="text-stone-400 dark:text-stone-600" aria-hidden="true">·</span>
                              <span className="text-stone-600 dark:text-stone-400 inline-flex items-center gap-1">
                                <MapPin className="w-3 h-3" />
                                {m.eventLokasi}
                              </span>
                            </>
                          )}
                          {m.eventTanggal && (
                            <>
                              <span className="text-stone-400 dark:text-stone-600" aria-hidden="true">·</span>
                              <span className="text-stone-600 dark:text-stone-400 inline-flex items-center gap-1 font-mono tabular-nums">
                                <Calendar className="w-3 h-3" />
                                {m.eventTanggal}
                              </span>
                            </>
                          )}
                        </div>

                        <p className="text-xs font-mono font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                          Hari ke-{m.dayNumber} · Putaran ke-{m.roundNumber} ({m.roundName}) · Hilir ke-{m.matchOrder}
                        </p>

                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span
                            className={
                              aIsKiri
                                ? 'font-bold text-amber-700 dark:text-amber-300'
                                : 'font-bold text-red-700 dark:text-red-400'
                            }
                          >
                            {m.jalurKiriName}
                          </span>
                          <span className="text-xs text-stone-500">(Jalan Kiri)</span>
                          <span className="text-xs font-mono text-stone-500 dark:text-stone-400">vs</span>
                          <span
                            className={
                              !aIsKiri
                                ? 'font-bold text-amber-700 dark:text-amber-300'
                                : 'font-bold text-red-700 dark:text-red-400'
                            }
                          >
                            {m.jalurKananName}
                          </span>
                          <span className="text-xs text-stone-500">(Jalur Kanan)</span>
                        </div>

                        {m.keterangan && (
                          <p className="text-xs text-stone-700 dark:text-stone-300 italic">
                            Keterangan: {m.keterangan}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 shrink-0">
                        {m.winnerSide === 'none' ? (
                          <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                            Menunggu hasil hilir
                          </span>
                        ) : (
                          <span
                            className={`text-xs font-semibold inline-flex items-center gap-1 ${
                              winnerIsA
                                ? 'text-amber-700 dark:text-amber-300'
                                : winnerIsB
                                ? 'text-red-700 dark:text-red-300'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              Pemenang: {m.winnerJalurName} (+{m.winPoints} poin)
                            </span>
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenMatchInBracket(m.eventId, m.roundNumber, m.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-200 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-md whitespace-nowrap cursor-pointer"
                        >
                          <span>Buka di Bagan</span>
                          <ArrowRight className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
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
