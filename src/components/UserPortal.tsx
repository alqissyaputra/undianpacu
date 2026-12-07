import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  Camera,
  CheckCircle2,
  Images,
  KeyRound,
  MapPin,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fetchJalurMatches, fetchPortalData, updateOwnProfile } from '../lib/apiService';
import { formatDateShort, formatDateTime, formatEventDateRange } from '../lib/format';
import { SCHEMA_LIMITS, validateProfileInput } from '../lib/validation';
import {
  Announcement,
  AnnouncementCategory,
  EventStatus,
  Jalur,
  JalurPhoto,
  PacuEvent,
  PacuMatch,
} from '../types/models';
import { UserTab } from './AppShell';
import { EventDrawWorkspace } from './EventDrawWorkspace';
import { HeadToHeadPanel } from './HeadToHeadPanel';
import { DEFAULT_EVENT_IMAGE, DEFAULT_JALUR_IMAGE, SafeMediaImage } from './SafeMediaImage';
import { AccountStatusLabel, ApprovalStatusLabel, EventStatusLabel, UserRoleLabel } from './StatusText';

interface UserPortalProps {
  activeTab: UserTab;
  setActiveTab: (tab: UserTab) => void;
}

const EVENT_STATUS_FILTERS: ('Semua' | EventStatus)[] = ['Semua', 'Berlangsung', 'Akan Datang', 'Selesai'];
const ANNOUNCEMENT_CATEGORIES: ('Semua' | AnnouncementCategory)[] = [
  'Semua',
  'Umum',
  'Keamanan',
  'Pemeliharaan',
  'Kebijakan',
];

export function UserPortal({ activeTab, setActiveTab }: UserPortalProps) {
  const {
    user,
    profile,
    authReady,
    isApproved,
    hasPasswordProvider,
    syncVersion,
    changePassword,
    syncProfile,
  } = useAuth();
  const uid = user?.uid;
  const isSuspended = profile?.status === 'suspended';

  const [events, setEvents] = useState<PacuEvent[]>([]);
  const [jalurList, setJalurList] = useState<Jalur[]>([]);
  const [jalurPhotos, setJalurPhotos] = useState<JalurPhoto[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [loadingJalur, setLoadingJalur] = useState(true);
  const [loadingPhotos, setLoadingPhotos] = useState(true);
  const [loadingAnnouncements, setLoadingAnnouncements] = useState(true);
  const hasLoadedPortalRef = useRef(false);

  // Selected Event for Real-time Draw View & Head-to-Head Sync
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [jumpRoundNum, setJumpRoundNum] = useState<number | null>(null);
  const [jumpMatchId, setJumpMatchId] = useState<string | null>(null);
  const [h2hJalurAId, setH2hJalurAId] = useState('');
  const [h2hJalurBId, setH2hJalurBId] = useState('');
  const [eventStatusFilter, setEventStatusFilter] = useState<'Semua' | EventStatus>('Semua');
  const [eventSearch, setEventSearch] = useState('');

  // Jalur Profile, Ranking & Photo Gallery State
  const [jalurViewMode, setJalurViewMode] = useState<'ranking' | 'gallery'>('ranking');
  const [galleryJalurFilter, setGalleryJalurFilter] = useState<string>('Semua');
  const [lightboxPhoto, setLightboxPhoto] = useState<JalurPhoto | null>(null);
  const [jalurSearch, setJalurSearch] = useState('');
  const [kabupatenFilter, setKabupatenFilter] = useState<string>('Semua');
  const [kecamatanFilter, setKecamatanFilter] = useState<string>('Semua');
  const [selectedJalurDetail, setSelectedJalurDetail] = useState<Jalur | null>(null);
  const [jalurMatches, setJalurMatches] = useState<PacuMatch[]>([]);
  const [loadingJalurMatches, setLoadingJalurMatches] = useState(false);
  const loadedMatchesJalurRef = useRef<string | null>(null);

  // Announcements Filter
  const [annCategoryFilter, setAnnCategoryFilter] = useState<'Semua' | AnnouncementCategory>('Semua');

  // Profile Form
  const [profName, setProfName] = useState('');
  const [profDept, setProfDept] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profError, setProfError] = useState<string | null>(null);
  const [profSaved, setProfSaved] = useState(false);
  const [profSubmitting, setProfSubmitting] = useState(false);

  // Password Form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passError, setPassError] = useState<string | null>(null);
  const [passSaved, setPassSaved] = useState(false);
  const [passSubmitting, setPassSubmitting] = useState(false);

  useEffect(() => {
    if (profile) {
      setProfName(profile.displayName || '');
      setProfDept(profile.department || '');
      setProfPhone(profile.phone || '');
    }
  }, [profile]);

  useEffect(() => {
    if (!authReady || !uid || !isApproved) return;
    let cancelled = false;

    if (!hasLoadedPortalRef.current) {
      setLoadingEvents(true);
      setLoadingJalur(true);
      setLoadingPhotos(true);
      setLoadingAnnouncements(true);
    }

    fetchPortalData()
      .then((res) => {
        if (cancelled) return;
        hasLoadedPortalRef.current = true;
        setEvents(res.events);
        setJalurList(res.jalur);
        setJalurPhotos(res.jalurPhotos);
        setAnnouncements(res.announcements);
        setLoadingEvents(false);
        setLoadingJalur(false);
        setLoadingPhotos(false);
        setLoadingAnnouncements(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadingEvents(false);
        setLoadingJalur(false);
        setLoadingPhotos(false);
        setLoadingAnnouncements(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, uid, isApproved, syncVersion]);

  // Load match history when inspecting a Jalur profile
  useEffect(() => {
    if (!authReady || !uid || !isApproved || !selectedJalurDetail) {
      loadedMatchesJalurRef.current = null;
      setJalurMatches([]);
      return;
    }

    let cancelled = false;
    if (loadedMatchesJalurRef.current !== selectedJalurDetail.id) {
      setLoadingJalurMatches(true);
    }

    fetchJalurMatches(selectedJalurDetail.id)
      .then((res) => {
        if (cancelled) return;
        loadedMatchesJalurRef.current = selectedJalurDetail.id;
        setJalurMatches(res.matches);
        setLoadingJalurMatches(false);
      })
      .catch(() => {
        if (!cancelled) setLoadingJalurMatches(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, uid, isApproved, selectedJalurDetail, syncVersion]);

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) || null,
    [events, selectedEventId]
  );

  const filteredEvents = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    return events.filter((e) => {
      if (eventStatusFilter !== 'Semua' && e.status !== eventStatusFilter) return false;
      if (q) {
        return (
          e.namaIven.toLowerCase().includes(q) ||
          e.lokasi.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [events, eventStatusFilter, eventSearch]);

  const kabupatenOptions = useMemo(() => {
    const set = new Set(jalurList.map((j) => (j.kabupatenAsal || '').trim()).filter(Boolean));
    return ['Semua', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'id'))];
  }, [jalurList]);

  const kecamatanOptions = useMemo(() => {
    const base =
      kabupatenFilter === 'Semua'
        ? jalurList
        : jalurList.filter((j) => (j.kabupatenAsal || '') === kabupatenFilter);
    const set = new Set(base.map((j) => j.kecamatanAsal).filter(Boolean));
    return ['Semua', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'id'))];
  }, [jalurList, kabupatenFilter]);

  const filteredJalur = useMemo(() => {
    const q = jalurSearch.trim().toLowerCase();
    return jalurList.filter((j) => {
      if (kabupatenFilter !== 'Semua' && (j.kabupatenAsal || '') !== kabupatenFilter) return false;
      if (kecamatanFilter !== 'Semua' && j.kecamatanAsal !== kecamatanFilter) return false;
      if (q) {
        return (
          j.namaJalur.toLowerCase().includes(q) ||
          j.desaAsal.toLowerCase().includes(q) ||
          j.kecamatanAsal.toLowerCase().includes(q) ||
          (j.kabupatenAsal || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [jalurList, kabupatenFilter, kecamatanFilter, jalurSearch]);

  const filteredAnnouncements = useMemo(() => {
    if (annCategoryFilter === 'Semua') return announcements;
    return announcements.filter((a) => a.category === annCategoryFilter);
  }, [announcements, annCategoryFilter]);

  const eventMap = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const jalurById = useMemo(() => new Map(jalurList.map((j) => [j.id, j])), [jalurList]);

  const photosByJalur = useMemo(() => {
    const map = new Map<string, JalurPhoto[]>();
    jalurPhotos.forEach((p) => {
      const list = map.get(p.jalurId) || [];
      list.push(p);
      map.set(p.jalurId, list);
    });
    return map;
  }, [jalurPhotos]);

  const filteredGalleryPhotos = useMemo(() => {
    if (galleryJalurFilter === 'Semua') return jalurPhotos;
    return jalurPhotos.filter((p) => p.jalurId === galleryJalurFilter);
  }, [jalurPhotos, galleryJalurFilter]);

  const selectedJalurPhotos = useMemo(
    () => (selectedJalurDetail ? photosByJalur.get(selectedJalurDetail.id) || [] : []),
    [selectedJalurDetail, photosByJalur]
  );

  const topThreeJalur = useMemo(() => jalurList.slice(0, 3), [jalurList]);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || isSuspended) return;

    const validationError = validateProfileInput({
      displayName: profName,
      department: profDept,
      phone: profPhone,
    });
    if (validationError) {
      setProfError(validationError);
      return;
    }

    setProfSubmitting(true);
    setProfError(null);
    setProfSaved(false);
    try {
      const res = await updateOwnProfile({
        displayName: profName,
        department: profDept,
        phone: profPhone,
      });
      syncProfile(res.user);
      setProfSaved(true);
    } catch (err) {
      setProfError(err instanceof Error ? err.message : 'Gagal memperbarui profil.');
    } finally {
      setProfSubmitting(false);
    }
  };

  const handlePasswordSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError(null);
    setPassSaved(false);

    if (newPassword.length < 6) {
      setPassError('Kata sandi baru minimal 6 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPassError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }

    setPassSubmitting(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPassSaved(true);
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Gagal mengubah kata sandi.');
    } finally {
      setPassSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* IVEN PACU TAB */}
      {activeTab === 'events' && (
        selectedEvent ? (
          <EventDrawWorkspace
            event={selectedEvent}
            allJalur={jalurList}
            isAdminMode={false}
            initialRoundNumber={jumpRoundNum}
            highlightedMatchId={jumpMatchId}
            h2hPair={h2hJalurAId && h2hJalurBId ? [h2hJalurAId, h2hJalurBId] : null}
            onInspectHeadToHead={(aId, bId) => {
              setH2hJalurAId(aId);
              setH2hJalurBId(bId);
              setActiveTab('head2head');
            }}
            onBack={() => {
              setSelectedEventId(null);
              setJumpRoundNum(null);
              setJumpMatchId(null);
            }}
          />
        ) : (
          <div className="space-y-5">
            <div>
              <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">Iven Pacu Jalur</h1>
              <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                Pilih iven untuk melihat daftar peserta, undian Jalan Kiri vs Jalur Kanan, dan hasil pemenang secara real-time.
              </p>
            </div>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-1 p-1 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-lg overflow-x-auto">
                {EVENT_STATUS_FILTERS.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setEventStatusFilter(st)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      eventStatusFilter === st
                        ? 'bg-red-700 text-white'
                        : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-stone-400 dark:text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={eventSearch}
                  onChange={(e) => setEventSearch(e.target.value)}
                  placeholder="Cari nama iven atau tepian..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#141010] dark:text-stone-100 dark:border-[#2D2020] dark:focus:border-amber-400 rounded-lg focus:outline-none placeholder:text-stone-500"
                />
              </div>
            </div>

            {loadingEvents ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="h-48 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl animate-pulse" />
                <div className="h-48 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl animate-pulse" />
              </div>
            ) : filteredEvents.length === 0 ? (
              <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-10 text-center">
                <Trophy className="w-8 h-8 text-amber-500/70 dark:text-amber-400/60 mx-auto mb-3" />
                <p className="text-sm font-medium text-stone-800 dark:text-stone-200">Belum ada iven pacu tersedia</p>
                <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                  Iven yang ditambahkan oleh Administrator akan tampil di halaman ini.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {filteredEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="group bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden flex flex-col justify-between hover:border-red-400 dark:hover:border-amber-500/45 transition-colors shadow-xs dark:shadow-none"
                  >
                    <div>
                      <div className="relative h-48 bg-black overflow-hidden">
                        <SafeMediaImage
                          src={ev.fotoUrl}
                          fallbackSrc={DEFAULT_EVENT_IMAGE}
                          alt={ev.namaIven}
                          variant="event"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />
                        <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 flex items-end justify-between gap-3">
                          <div className="min-w-0">
                            <EventStatusLabel status={ev.status} light />
                            <h2 className="mt-1 font-display text-lg font-bold text-white leading-snug line-clamp-2">
                              {ev.namaIven}
                            </h2>
                          </div>
                          <span className="text-xs font-mono font-semibold text-amber-300 tabular-nums whitespace-nowrap shrink-0">
                            +{ev.winPoints} poin/menang
                          </span>
                        </div>
                      </div>

                      <div className="p-5 pb-0 space-y-2">
                        <p className="text-xs text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />
                          <span>
                            {ev.lokasi} · {formatEventDateRange(ev.tanggalMulai, ev.tanggalSelesai)}
                          </span>
                        </p>
                        <p className="text-xs text-stone-600 dark:text-stone-400 font-mono tabular-nums">
                          {ev.participantIds?.length || 0} jalur berpartisipasi · Putaran aktif #{ev.currentRound}
                        </p>
                        {ev.championJalurName && (
                          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                            Juara Iven: {ev.championJalurName}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="p-5 pt-4 mt-4 border-t border-stone-200 dark:border-[#221818] flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setJumpRoundNum(null);
                          setJumpMatchId(null);
                          setSelectedEventId(ev.id);
                        }}
                        className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-600 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Lihat Undian &amp; Bagan
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      )}

      {/* PROFIL JALUR, RANKING POIN & GALERI FOTO TAB */}
      {activeTab === 'jalur' && (
        <div className="space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">
                Profil Jalur &amp; Galeri Foto
              </h1>
              <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                Data seluruh jalur lengkap dengan foto profil, galeri dokumentasi, desa, kecamatan, kabupaten asal, dan klasemen poin.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-lg w-fit shrink-0">
              <button
                type="button"
                onClick={() => setJalurViewMode('ranking')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  jalurViewMode === 'ranking'
                    ? 'bg-red-700 text-white'
                    : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                <span>Klasemen &amp; Profil Jalur</span>
              </button>
              <button
                type="button"
                onClick={() => setJalurViewMode('gallery')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  jalurViewMode === 'gallery'
                    ? 'bg-red-700 text-white'
                    : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                }`}
              >
                <Images className="w-3.5 h-3.5" />
                <span className="tabular-nums">Galeri Foto Jalur ({jalurPhotos.length})</span>
              </button>
            </div>
          </div>

          {jalurViewMode === 'ranking' ? (
            <>
              {/* Top 3 Jalur Showcase */}
              {!loadingJalur &&
                topThreeJalur.length > 0 &&
                !jalurSearch.trim() &&
                kabupatenFilter === 'Semua' &&
                kecamatanFilter === 'Semua' && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {topThreeJalur.map((j, idx) => {
                      const photoCount = photosByJalur.get(j.id)?.length || 0;
                      return (
                        <button
                          key={j.id}
                          type="button"
                          onClick={() => setSelectedJalurDetail(j)}
                          className="group text-left bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden hover:border-amber-500 dark:hover:border-amber-400/55 transition-colors cursor-pointer shadow-xs dark:shadow-none"
                        >
                          <div className="relative h-40 bg-black overflow-hidden">
                            <SafeMediaImage
                              src={j.fotoUrl}
                              fallbackSrc={DEFAULT_JALUR_IMAGE}
                              alt={j.namaJalur}
                              variant="jalur"
                              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />
                            <div className="absolute inset-x-0 bottom-0 p-4 flex items-end justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs font-mono font-bold text-amber-300 tabular-nums">
                                  Peringkat #{idx + 1}
                                </p>
                                <h2 className="font-display text-base font-bold text-white truncate">
                                  {j.namaJalur}
                                </h2>
                              </div>
                              <span className="font-mono text-sm font-bold text-amber-300 tabular-nums shrink-0">
                                {j.totalPoints} poin
                              </span>
                            </div>
                          </div>
                          <div className="p-4 flex items-center justify-between gap-3 text-xs text-stone-700 dark:text-stone-300">
                            <span className="truncate">
                              {j.desaAsal}, Kec. {j.kecamatanAsal}
                              {j.kabupatenAsal ? `, ${j.kabupatenAsal}` : ''}
                            </span>
                            <span className="font-mono tabular-nums shrink-0 text-stone-500 dark:text-stone-400">
                              {j.totalWins} menang{photoCount > 0 ? ` · ${photoCount} foto` : ''}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2">
                    <label htmlFor="kabFilter" className="text-xs font-medium text-stone-600 dark:text-stone-400 whitespace-nowrap">
                      Kabupaten:
                    </label>
                    <select
                      id="kabFilter"
                      value={kabupatenFilter}
                      onChange={(e) => {
                        setKabupatenFilter(e.target.value);
                        setKecamatanFilter('Semua');
                      }}
                      className="px-3 py-2 text-sm bg-white text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#141010] dark:text-stone-100 dark:border-[#2D2020] dark:focus:border-amber-400 rounded-lg focus:outline-none"
                    >
                      {kabupatenOptions.map((kab) => (
                        <option key={kab} value={kab}>
                          {kab}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <label htmlFor="kecFilter" className="text-xs font-medium text-stone-600 dark:text-stone-400 whitespace-nowrap">
                      Kecamatan:
                    </label>
                    <select
                      id="kecFilter"
                      value={kecamatanFilter}
                      onChange={(e) => setKecamatanFilter(e.target.value)}
                      className="px-3 py-2 text-sm bg-white text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#141010] dark:text-stone-100 dark:border-[#2D2020] dark:focus:border-amber-400 rounded-lg focus:outline-none"
                    >
                      {kecamatanOptions.map((kec) => (
                        <option key={kec} value={kec}>
                          {kec}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="relative w-full lg:w-80">
                  <Search className="w-4 h-4 text-stone-400 dark:text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={jalurSearch}
                    onChange={(e) => setJalurSearch(e.target.value)}
                    placeholder="Cari jalur, desa, kecamatan, kabupaten..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#141010] dark:text-stone-100 dark:border-[#2D2020] dark:focus:border-amber-400 rounded-lg focus:outline-none placeholder:text-stone-500"
                  />
                </div>
              </div>

              <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden">
                {loadingJalur ? (
                  <div className="p-6 space-y-3">
                    <div className="h-11 bg-stone-200/70 dark:bg-[#1D1515] rounded animate-pulse" />
                    <div className="h-11 bg-stone-200/70 dark:bg-[#1D1515] rounded animate-pulse" />
                    <div className="h-11 bg-stone-200/70 dark:bg-[#1D1515] rounded animate-pulse" />
                  </div>
                ) : filteredJalur.length === 0 ? (
                  <div className="p-10 text-center">
                    <Award className="w-8 h-8 text-amber-500/70 dark:text-amber-400/60 mx-auto mb-3" />
                    <p className="text-sm font-medium text-stone-800 dark:text-stone-200">Belum ada data jalur</p>
                    <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                      Data jalur yang dikelola Administrator akan muncul pada daftar peringkat ini.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-stone-200 dark:border-[#2A1D1D] bg-[#FAF7F4] dark:bg-[#0E0B0B] text-xs font-medium text-stone-600 dark:text-stone-400">
                          <th className="py-3 px-5 whitespace-nowrap">Peringkat</th>
                          <th className="py-3 px-4">Profil Jalur</th>
                          <th className="py-3 px-4 whitespace-nowrap">Desa Asal</th>
                          <th className="py-3 px-4 whitespace-nowrap">Kecamatan Asal</th>
                          <th className="py-3 px-4 whitespace-nowrap">Kabupaten</th>
                          <th className="py-3 px-4 text-right whitespace-nowrap">Iven</th>
                          <th className="py-3 px-4 text-right whitespace-nowrap">Menang</th>
                          <th className="py-3 px-5 text-right whitespace-nowrap">Ranking Poin</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-200 dark:divide-[#221818] text-sm">
                        {filteredJalur.map((j) => {
                          const globalRank = jalurList.findIndex((item) => item.id === j.id) + 1;
                          const photoCount = photosByJalur.get(j.id)?.length || 0;
                          return (
                            <tr
                              key={j.id}
                              onClick={() => setSelectedJalurDetail(j)}
                              className="hover:bg-[#FAF7F4] dark:hover:bg-[#1C1414] cursor-pointer transition-colors"
                            >
                              <td className="py-3.5 px-5 font-mono text-xs font-semibold text-red-700 dark:text-amber-300 tabular-nums whitespace-nowrap">
                                #{globalRank}
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 rounded-lg overflow-hidden border border-stone-200 dark:border-[#332424] bg-stone-900 dark:bg-black shrink-0">
                                    <SafeMediaImage
                                      src={j.fotoUrl}
                                      fallbackSrc={DEFAULT_JALUR_IMAGE}
                                      alt={j.namaJalur}
                                      variant="jalur"
                                    />
                                  </div>
                                  <div className="min-w-0">
                                    <p className="font-semibold text-red-700 dark:text-amber-300 hover:underline truncate">
                                      {j.namaJalur}
                                    </p>
                                    {photoCount > 0 && (
                                      <p className="text-xs text-stone-600 dark:text-stone-400 inline-flex items-center gap-1 tabular-nums">
                                        <Camera className="w-3 h-3 text-red-600 dark:text-red-400" />
                                        <span>{photoCount} foto</span>
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-stone-800 dark:text-stone-200 whitespace-nowrap">{j.desaAsal}</td>
                              <td className="py-3.5 px-4 text-stone-700 dark:text-stone-300 whitespace-nowrap">{j.kecamatanAsal}</td>
                              <td className="py-3.5 px-4 text-stone-600 dark:text-stone-400 whitespace-nowrap">
                                {j.kabupatenAsal || '-'}
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono text-xs text-stone-600 dark:text-stone-400 tabular-nums">
                                {j.totalEvents}
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono text-xs text-stone-700 dark:text-stone-300 tabular-nums">
                                {j.totalWins}
                              </td>
                              <td className="py-3.5 px-5 text-right font-mono font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                                {j.totalPoints}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : (
            /* GALERI FOTO JALUR VIEW */
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <label htmlFor="galleryJalurFilter" className="text-xs font-medium text-stone-600 dark:text-stone-400 whitespace-nowrap">
                    Pilih Jalur:
                  </label>
                  <select
                    id="galleryJalurFilter"
                    value={galleryJalurFilter}
                    onChange={(e) => setGalleryJalurFilter(e.target.value)}
                    className="px-3 py-2 text-sm bg-white text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#141010] dark:text-stone-100 dark:border-[#2D2020] dark:focus:border-amber-400 rounded-lg focus:outline-none"
                  >
                    <option value="Semua">Semua Jalur ({jalurPhotos.length} foto)</option>
                    {jalurList.map((j) => {
                      const cnt = photosByJalur.get(j.id)?.length || 0;
                      return (
                        <option key={j.id} value={j.id}>
                          {j.namaJalur} ({cnt})
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              {loadingPhotos ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  <div className="h-56 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl animate-pulse" />
                  <div className="h-56 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl animate-pulse" />
                  <div className="h-56 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl animate-pulse" />
                </div>
              ) : filteredGalleryPhotos.length === 0 ? (
                <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-12 text-center">
                  <Images className="w-9 h-9 text-amber-500/70 dark:text-amber-400/60 mx-auto mb-3" />
                  <p className="text-sm font-medium text-stone-800 dark:text-stone-200">Belum ada foto di galeri jalur</p>
                  <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                    Foto dokumentasi jalur yang diunggah Administrator akan muncul di galeri ini.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filteredGalleryPhotos.map((photo) => {
                    const parentJalur = jalurById.get(photo.jalurId);
                    return (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => setLightboxPhoto(photo)}
                        className="group text-left bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden hover:border-red-400 dark:hover:border-amber-400/55 transition-colors cursor-pointer shadow-xs dark:shadow-none"
                      >
                        <div className="aspect-[4/3] bg-black overflow-hidden">
                          <img
                            src={photo.imageUrl}
                            alt={photo.caption || parentJalur?.namaJalur || 'Dokumentasi jalur'}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        </div>
                        <div className="p-4 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-display text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                              {parentJalur?.namaJalur || 'Jalur Pacu'}
                            </p>
                            <span className="text-xs font-mono text-stone-500 tabular-nums shrink-0">
                              {formatDateShort(photo.createdAt)}
                            </span>
                          </div>
                          {parentJalur && (
                            <p className="text-xs text-stone-600 dark:text-stone-400 truncate">
                              {parentJalur.desaAsal}, Kec. {parentJalur.kecamatanAsal}
                              {parentJalur.kabupatenAsal ? `, ${parentJalur.kabupatenAsal}` : ''}
                            </p>
                          )}
                          <p className="text-xs text-stone-700 dark:text-stone-300 line-clamp-2 pt-0.5">
                            {photo.caption || 'Dokumentasi jalur'}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* HEAD TO HEAD TAB */}
      {activeTab === 'head2head' && (
        <HeadToHeadPanel
          allJalur={jalurList}
          selectedAId={h2hJalurAId}
          selectedBId={h2hJalurBId}
          onSelectPair={(aId, bId) => {
            setH2hJalurAId(aId);
            setH2hJalurBId(bId);
          }}
          onOpenMatchInBracket={(eventId, roundNumber, matchId) => {
            setSelectedEventId(eventId);
            setJumpRoundNum(roundNumber);
            setJumpMatchId(matchId);
            setActiveTab('events');
          }}
        />
      )}

      {/* ANNOUNCEMENTS TAB */}
      {activeTab === 'announcements' && (
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">Pengumuman Panitia</h1>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
              Jadwal undian resmi, informasi teknis tepian, dan pengumuman dari administrator.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-lg w-fit overflow-x-auto">
            {ANNOUNCEMENT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setAnnCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  annCategoryFilter === cat
                    ? 'bg-red-700 text-white'
                    : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {loadingAnnouncements ? (
            <div className="space-y-4">
              <div className="h-28 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl animate-pulse" />
              <div className="h-28 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl animate-pulse" />
            </div>
          ) : filteredAnnouncements.length === 0 ? (
            <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-10 text-center">
              <Bell className="w-8 h-8 text-amber-500/70 dark:text-amber-400/60 mx-auto mb-3" />
              <p className="text-sm font-medium text-stone-800 dark:text-stone-200">Belum ada pengumuman tayang</p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredAnnouncements.map((ann) => (
                <article key={ann.id} className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-6">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                    <span className="font-medium text-amber-700 dark:text-amber-300">{ann.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>Oleh {ann.authorName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatDateTime(ann.createdAt)}</span>
                  </div>
                  <h2 className="mt-2 font-display text-lg font-bold text-stone-900 dark:text-stone-100">
                    {ann.title}
                  </h2>
                  <p className="mt-2 text-sm text-stone-700 dark:text-stone-300 leading-relaxed whitespace-pre-line">
                    {ann.content}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ATUR PROFIL, UBAH NAMA & PASSWORD TAB */}
      {activeTab === 'profile' && profile && (
        <div className="space-y-6 max-w-3xl">
          <div>
            <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">Atur Profil &amp; Keamanan</h1>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
              Ubah nama tampilan, asal daerah/instansi, nomor kontak, serta perbarui kata sandi akun Anda.
            </p>
          </div>

          {/* Profile Info Form */}
          <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-6 sm:p-8 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-6 border-b border-stone-200 dark:border-[#221818]">
              <div>
                <p className="text-xs text-stone-500 dark:text-stone-400">Email Akun</p>
                <p className="mt-1 text-sm font-medium text-stone-900 dark:text-stone-100 truncate">{profile.email}</p>
              </div>
              <div>
                <p className="text-xs text-stone-500 dark:text-stone-400">Peran &amp; Status ACC</p>
                <div className="mt-1 flex items-center gap-2">
                  <UserRoleLabel role={profile.role} />
                  <span className="text-stone-400 dark:text-stone-600">·</span>
                  <ApprovalStatusLabel status={profile.approvalStatus} />
                </div>
              </div>
              <div>
                <p className="text-xs text-stone-500 dark:text-stone-400">Keaktifan</p>
                <div className="mt-1">
                  <AccountStatusLabel status={profile.status} />
                </div>
              </div>
            </div>

            <form onSubmit={handleProfileSave} className="space-y-5">
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Ubah Nama &amp; Informasi Profil
              </h2>
              <div>
                <label htmlFor="profName" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                  Nama Lengkap
                </label>
                <input
                  id="profName"
                  type="text"
                  required
                  disabled={isSuspended}
                  maxLength={SCHEMA_LIMITS.DISPLAY_NAME_MAX}
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] dark:focus:border-amber-400 rounded-lg focus:outline-none disabled:opacity-50"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="profDept" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                    Desa / Kecamatan / Instansi
                  </label>
                  <input
                    id="profDept"
                    type="text"
                    disabled={isSuspended}
                    maxLength={SCHEMA_LIMITS.DEPARTMENT_MAX}
                    placeholder="Contoh: Kec. Pangean"
                    value={profDept}
                    onChange={(e) => setProfDept(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] dark:focus:border-amber-400 rounded-lg focus:outline-none disabled:opacity-50 placeholder:text-stone-500"
                  />
                </div>
                <div>
                  <label htmlFor="profPhone" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                    Nomor Telepon
                  </label>
                  <input
                    id="profPhone"
                    type="text"
                    disabled={isSuspended}
                    maxLength={SCHEMA_LIMITS.PHONE_MAX}
                    placeholder="Contoh: 0812-3456-7890"
                    value={profPhone}
                    onChange={(e) => setProfPhone(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] dark:focus:border-amber-400 rounded-lg focus:outline-none disabled:opacity-50 placeholder:text-stone-500"
                  />
                </div>
              </div>

              {profError && (
                <p className="text-sm text-red-800 bg-red-50 border border-red-200 dark:text-red-200 dark:bg-red-950/60 dark:border-red-800/70 rounded-lg p-3">
                  {profError}
                </p>
              )}
              {profSaved && (
                <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/50 dark:border-emerald-700/50 rounded-lg p-3 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Nama dan profil berhasil diperbarui.</span>
                </p>
              )}

              <div className="flex items-center justify-end">
                <button
                  type="submit"
                  disabled={profSubmitting || isSuspended}
                  className="px-5 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  {profSubmitting ? 'Menyimpan...' : 'Simpan Profil'}
                </button>
              </div>
            </form>
          </div>

          {/* Password Update Form */}
          <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-6 sm:p-8 space-y-5">
            <div className="flex items-start gap-3">
              <KeyRound className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                  {hasPasswordProvider ? 'Ubah Kata Sandi (Password)' : 'Atur Kata Sandi Login'}
                </h2>
                <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                  {hasPasswordProvider
                    ? 'Masukkan kata sandi saat ini dan kata sandi baru (minimal 6 karakter).'
                    : 'Atur kata sandi baru untuk akun Anda (minimal 6 karakter).'}
                </p>
              </div>
            </div>

            <form onSubmit={handlePasswordSave} className="space-y-4">
              {hasPasswordProvider && (
                <div>
                  <label htmlFor="curPass" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                    Kata Sandi Saat Ini
                  </label>
                  <input
                    id="curPass"
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] dark:focus:border-amber-400 rounded-lg focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="newPass" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                    Kata Sandi Baru
                  </label>
                  <input
                    id="newPass"
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] dark:focus:border-amber-400 rounded-lg focus:outline-none placeholder:text-stone-500"
                  />
                </div>
                <div>
                  <label htmlFor="confPass" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                    Konfirmasi Kata Sandi Baru
                  </label>
                  <input
                    id="confPass"
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ulangi kata sandi baru"
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] dark:focus:border-amber-400 rounded-lg focus:outline-none placeholder:text-stone-500"
                  />
                </div>
              </div>

              {passError && (
                <p className="text-xs text-red-800 bg-red-50 border border-red-200 dark:text-red-200 dark:bg-red-950/60 dark:border-red-800/70 rounded-lg p-3 leading-relaxed">
                  {passError}
                </p>
              )}
              {passSaved && (
                <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/50 dark:border-emerald-700/50 rounded-lg p-3 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Kata sandi berhasil diperbarui.</span>
                </p>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={passSubmitting || isSuspended}
                  className="px-5 py-2 text-sm font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  {passSubmitting ? 'Memperbarui...' : 'Ubah Kata Sandi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* JALUR PROFILE DETAIL MODAL */}
      {selectedJalurDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-2xl bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden max-h-[90vh] flex flex-col shadow-2xl">
            <div className="relative h-48 sm:h-56 bg-black shrink-0 overflow-hidden">
              <SafeMediaImage
                src={selectedJalurDetail.fotoUrl}
                fallbackSrc={DEFAULT_JALUR_IMAGE}
                alt={selectedJalurDetail.namaJalur}
                variant="jalur"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/50 to-black/25" />
              <button
                type="button"
                onClick={() => setSelectedJalurDetail(null)}
                className="absolute top-4 right-4 p-2 text-white bg-black/65 hover:bg-black/85 border border-amber-500/30 rounded-lg cursor-pointer"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6">
                <p className="text-xs font-medium text-amber-300">Profil Jalur</p>
                <h2 className="font-display text-2xl font-bold text-white">
                  {selectedJalurDetail.namaJalur}
                </h2>
                <p className="mt-0.5 text-xs text-stone-200">
                  {selectedJalurDetail.desaAsal}, Kec. {selectedJalurDetail.kecamatanAsal}
                  {selectedJalurDetail.kabupatenAsal
                    ? `, Kab. ${selectedJalurDetail.kabupatenAsal}`
                    : ''}
                </p>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                <div className="p-3.5 bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#2A1D1D] rounded-lg">
                  <p className="text-xs text-stone-600 dark:text-stone-400">Desa Asal</p>
                  <p className="mt-1 text-sm font-semibold text-stone-900 dark:text-stone-100">
                    {selectedJalurDetail.desaAsal}
                  </p>
                </div>
                <div className="p-3.5 bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#2A1D1D] rounded-lg">
                  <p className="text-xs text-stone-600 dark:text-stone-400">Kecamatan</p>
                  <p className="mt-1 text-sm font-semibold text-stone-900 dark:text-stone-100">
                    {selectedJalurDetail.kecamatanAsal}
                  </p>
                </div>
                <div className="p-3.5 bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#2A1D1D] rounded-lg col-span-2 sm:col-span-1">
                  <p className="text-xs text-stone-600 dark:text-stone-400">Kabupaten</p>
                  <p className="mt-1 text-sm font-semibold text-stone-900 dark:text-stone-100">
                    {selectedJalurDetail.kabupatenAsal || '-'}
                  </p>
                </div>
                <div className="p-3.5 bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#2A1D1D] rounded-lg">
                  <p className="text-xs text-stone-600 dark:text-stone-400">Total Menang</p>
                  <p className="mt-1 font-mono text-lg font-bold text-stone-900 dark:text-stone-100 tabular-nums">
                    {selectedJalurDetail.totalWins}
                  </p>
                </div>
                <div className="p-3.5 bg-red-50 dark:bg-red-950/35 border border-amber-400/70 dark:border-amber-400/40 rounded-lg col-span-1 sm:col-span-2">
                  <p className="text-xs text-amber-800 dark:text-amber-300 font-medium">Ranking Poin Keseluruhan</p>
                  <p className="mt-1 font-mono text-lg font-bold text-red-700 dark:text-amber-300 tabular-nums">
                    {selectedJalurDetail.totalPoints} poin
                  </p>
                </div>
              </div>

              {/* Galeri Foto Jalur inside Detail Modal */}
              <div>
                <h3 className="font-display text-sm font-bold text-stone-900 dark:text-stone-100 mb-3">
                  Galeri Foto Jalur ({selectedJalurPhotos.length})
                </h3>
                {selectedJalurPhotos.length === 0 ? (
                  <p className="text-xs text-stone-600 dark:text-stone-400 py-4 text-center border border-dashed border-stone-300 dark:border-[#332424] rounded-lg">
                    Belum ada foto galeri tambahan untuk jalur ini.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {selectedJalurPhotos.map((photo) => (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => setLightboxPhoto(photo)}
                        className="group text-left bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#2A1D1D] rounded-lg overflow-hidden hover:border-red-400 dark:hover:border-amber-400/50 transition-colors cursor-pointer"
                      >
                        <div className="aspect-[4/3] bg-black overflow-hidden">
                          <img
                            src={photo.imageUrl}
                            alt={photo.caption || selectedJalurDetail.namaJalur}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        </div>
                        {photo.caption && (
                          <p className="px-2.5 py-2 text-xs text-stone-700 dark:text-stone-300 line-clamp-1">
                            {photo.caption}
                          </p>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="font-display text-sm font-bold text-stone-900 dark:text-stone-100 mb-3">
                  Riwayat Pertandingan (Hilir)
                </h3>
                {loadingJalurMatches ? (
                  <div className="space-y-2">
                    <div className="h-10 bg-stone-200/70 dark:bg-[#1D1515] rounded animate-pulse" />
                    <div className="h-10 bg-stone-200/70 dark:bg-[#1D1515] rounded animate-pulse" />
                  </div>
                ) : jalurMatches.length === 0 ? (
                  <p className="text-xs text-stone-600 dark:text-stone-400 py-4 text-center border border-dashed border-stone-300 dark:border-[#332424] rounded-lg">
                    Jalur ini belum tercatat bertanding di iven mana pun.
                  </p>
                ) : (
                  <div className="divide-y divide-stone-200 dark:divide-[#221818] border border-stone-200 dark:border-[#2A1D1D] rounded-lg bg-[#FAF7F4] dark:bg-[#0E0B0B]">
                    {jalurMatches.map((m) => {
                      const ev = eventMap.get(m.eventId);
                      const isKiri = m.jalurKiriId === selectedJalurDetail.id;
                      const isWaiting = !m.isBay && !m.jalurKananId;
                      const opponent = m.isBay
                        ? 'BAY (Tanpa Lawan)'
                        : isWaiting
                        ? 'Belum Cabut Undi'
                        : isKiri
                        ? m.jalurKananName
                        : m.jalurKiriName;
                      const won = m.winnerJalurId === selectedJalurDetail.id;
                      return (
                        <div key={m.id} className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                          <div>
                            <p className="font-medium text-stone-900 dark:text-stone-100">
                              {ev?.namaIven || 'Iven'} · Putaran ke-{m.roundNumber} · Hilir ke-{m.matchOrder}
                            </p>
                            <p className="text-stone-600 dark:text-stone-400 mt-0.5">
                              {isKiri ? 'Jalan Kiri' : 'Jalur Kanan'} vs {opponent}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            {isWaiting ? (
                              <span className="font-medium text-amber-700 dark:text-amber-300">Belum Cabut Undi</span>
                            ) : m.winnerSide === 'none' ? (
                              <span className="text-stone-600 dark:text-stone-400">Menunggu</span>
                            ) : m.isBay ? (
                              <span className="font-medium text-amber-700 dark:text-amber-300">Lolos (Bay)</span>
                            ) : won ? (
                              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                Menang (+{ev?.winPoints || 0} poin)
                              </span>
                            ) : (
                              <span className="font-medium text-red-700 dark:text-red-400">Kalah</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PHOTO LIGHTBOX MODAL */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/85 dark:bg-black/90"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="w-full max-w-3xl bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                  {jalurById.get(lightboxPhoto.jalurId)?.namaJalur || 'Dokumentasi Jalur'}
                </p>
                <p className="text-xs text-stone-600 dark:text-stone-400 truncate">
                  {lightboxPhoto.caption || 'Dokumentasi jalur'} · {formatDateShort(lightboxPhoto.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="p-1.5 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded-md cursor-pointer"
                title="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[75vh]">
              <img
                src={lightboxPhoto.imageUrl}
                alt={
                  lightboxPhoto.caption ||
                  jalurById.get(lightboxPhoto.jalurId)?.namaJalur ||
                  'Dokumentasi jalur'
                }
                referrerPolicy="no-referrer"
                className="max-h-[75vh] w-auto max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
