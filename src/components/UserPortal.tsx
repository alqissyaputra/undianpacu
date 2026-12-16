import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Gift,
  History,
  Images,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  MessageSquarePlus,
  Newspaper,
  Radio,
  RefreshCw,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Swords,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useFavorites } from '../context/FavoritesContext';
import { useTheme } from '../context/ThemeContext';
import {
  changeOwnPassword,
  fetchMyPredictions,
  fetchMyRewardRedemptions,
  fetchMySuggestions,
  fetchPortalData,
  LeaderboardEntry,
  PortalStatsSummary,
  redeemRewardItem,
  submitMatchPrediction,
  submitSuggestion,
  updateOwnProfile,
} from '../lib/apiService';
import { formatDateShort, formatDateTime, formatEventDateRange } from '../lib/format';
import { buildEventSharePayload, buildMatchSharePayload, SharePayload } from '../lib/shareUtils';
import { formatJalurDisplayName } from '../lib/themeUtils';
import { SCHEMA_LIMITS, validateProfileInput } from '../lib/validation';
import {
  Announcement,
  AnnouncementCategory,
  Article,
  ArticleCategory,
  DEFAULT_ARTICLE_CATEGORIES,
  DEFAULT_LANDING_CONFIG,
  DEFAULT_PORTAL_SETTINGS,
  DEFAULT_REWARD_CATALOG,
  EventStatus,
  getEventPredictionStatus,
  Jalur,
  JalurPhoto,
  PacuEvent,
  PacuMatch,
  Prediction,
  RewardItem,
  RewardRedemption,
  Suggestion,
} from '../types/models';
import { UserTab } from './AppShell';
import { EventDrawWorkspace } from './EventDrawWorkspace';
import { HeadToHeadPanel } from './HeadToHeadPanel';
import { JalurName } from './JalurName';
import { JalurProfileView } from './JalurProfileView';
import { PortalBeranda } from './PortalBeranda';
import { DEFAULT_EVENT_IMAGE, DEFAULT_JALUR_IMAGE, SafeMediaImage } from './SafeMediaImage';
import { ShareModal } from './ShareModal';
import {
  AccountStatusLabel,
  ApprovalStatusLabel,
  EventStatusLabel,
  UserRoleLabel,
} from './StatusText';

interface UserPortalProps {
  activeTab: UserTab;
  setActiveTab: (tab: UserTab) => void;
  selectedJalurId: string | null;
  setSelectedJalurId: (id: string | null) => void;
  selectedEventId: string | null;
  setSelectedEventId: (id: string | null) => void;
  jumpRoundNum: number | null;
  setJumpRoundNum: (round: number | null) => void;
  jumpMatchId: string | null;
  setJumpMatchId: (matchId: string | null) => void;
  onRequestLogin: () => void;
}

const EVENT_STATUS_FILTERS: ('Semua' | EventStatus)[] = [
  'Semua',
  'Berlangsung',
  'Akan Datang',
  'Selesai',
];
const ANNOUNCEMENT_CATEGORIES: ('Semua' | AnnouncementCategory)[] = [
  'Semua',
  'Umum',
  'Keamanan',
  'Pemeliharaan',
  'Kebijakan',
];

const BADGE_DEFINITIONS = [
  {
    id: 'Pendatang Tepian',
    title: 'Pendatang Tepian',
    desc: 'Bergabung & aktif di portal Pacu Jalur',
    threshold: 0,
  },
  {
    id: 'Penebak Jitu',
    title: 'Penebak Jitu',
    desc: 'Meraih minimal 25 poin prediksi pemenang',
    threshold: 25,
  },
  {
    id: 'Pengamat Laga',
    title: 'Pengamat Laga',
    desc: 'Meraih minimal 75 poin prediksi komunitas',
    threshold: 75,
  },
  {
    id: 'Suhu Tepian Narosa',
    title: 'Suhu Tepian Narosa',
    desc: 'Meraih minimal 150 poin dan membuka badge emas',
    threshold: 150,
  },
];

export function UserPortal({
  activeTab,
  setActiveTab,
  selectedJalurId,
  setSelectedJalurId,
  selectedEventId,
  setSelectedEventId,
  jumpRoundNum,
  setJumpRoundNum,
  jumpMatchId,
  setJumpMatchId,
  onRequestLogin,
}: UserPortalProps) {
  const {
    user,
    profile,
    authReady,
    isApproved,
    publicPortal,
    publicLoading,
    refreshPublicPortal,
    syncVersion,
    syncProfile,
    logout,
  } = useAuth();
  const { jalurUseAlphabetOnly, jalurTextTransform } = useTheme();
  const { favoriteIds, isFavorite, toggleFavorite } = useFavorites();
  const uid = user?.uid;
  const isSuspended = profile?.status === 'suspended';
  const [sharePayload, setSharePayload] = useState<SharePayload | null>(null);

  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdSaved, setPwdSaved] = useState(false);

  const [authPortalData, setAuthPortalData] = useState<{
    events: PacuEvent[];
    jalur: Jalur[];
    allMatches: PacuMatch[];
    jalurPhotos: JalurPhoto[];
    announcements: Announcement[];
    articles: Article[];
    predictions: Prediction[];
    leaderboard: LeaderboardEntry[];
    stats: PortalStatsSummary;
    rewardCatalog: RewardItem[];
  } | null>(null);

  // User-specific personal state
  const [myPredictions, setMyPredictions] = useState<Prediction[]>([]);
  const [myRedemptions, setMyRedemptions] = useState<RewardRedemption[]>([]);
  const [mySuggestions, setMySuggestions] = useState<Suggestion[]>([]);

  // Event & Bracket navigation
  const [h2hJalurAId, setH2hJalurAId] = useState('');
  const [h2hJalurBId, setH2hJalurBId] = useState('');
  const [eventStatusFilter, setEventStatusFilter] = useState<'Semua' | EventStatus>('Semua');
  const [eventSearch, setEventSearch] = useState('');

  // Jalur directory & Poin filtering
  const [jalurSearch, setJalurSearch] = useState('');
  const [kabupatenFilter, setKabupatenFilter] = useState<string>('Semua');
  const [kecamatanFilter, setKecamatanFilter] = useState<string>('Semua');
  const [onlyFavJalur, setOnlyFavJalur] = useState(false);

  // Media Center state
  const [mediaSubTab, setMediaSubTab] = useState<'articles' | 'gallery' | 'announcements'>('articles');
  const [articleCategory, setArticleCategory] = useState<'Semua' | ArticleCategory>('Semua');
  const [activeArticle, setActiveArticle] = useState<Article | null>(null);
  const [galleryJalurFilter, setGalleryJalurFilter] = useState<string>('Semua');
  const [lightboxPhoto, setLightboxPhoto] = useState<JalurPhoto | null>(null);
  const [annCategoryFilter, setAnnCategoryFilter] = useState<'Semua' | AnnouncementCategory>('Semua');

  // Gamification actions & filters
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [predEventFilter, setPredEventFilter] = useState<string>('Semua');
  const [predSearch, setPredSearch] = useState('');
  const [predStatusFilter, setPredStatusFilter] = useState<'Semua' | 'Terbuka' | 'Sudah Tebak'>(
    'Semua'
  );
  const [predBusyMatchId, setPredBusyMatchId] = useState<string | null>(null);
  const [predFeedback, setPredFeedback] = useState<string | null>(null);
  const [redeemBusyId, setRedeemBusyId] = useState<string | null>(null);
  const [redeemFeedback, setRedeemFeedback] = useState<string | null>(null);
  const [dismissedLiveSignature, setDismissedLiveSignature] = useState<string | null>(null);
  const [refreshingLive, setRefreshingLive] = useState(false);

  // Suggestions Form (#6)
  const [suggSubject, setSuggSubject] = useState('');
  const [suggMessage, setSuggMessage] = useState('');
  const [suggBusy, setSuggBusy] = useState(false);
  const [suggError, setSuggError] = useState<string | null>(null);
  const [suggSaved, setSuggSaved] = useState(false);

  // Profile Form
  const [profName, setProfName] = useState('');
  const [profDept, setProfDept] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profError, setProfError] = useState<string | null>(null);
  const [profSaved, setProfSaved] = useState(false);
  const [profSubmitting, setProfSubmitting] = useState(false);

  useEffect(() => {
    if (profile) {
      setProfName(profile.displayName || '');
      setProfDept(profile.department || '');
      setProfPhone(profile.phone || '');
    }
  }, [profile]);

  // Fetch authenticated portal data & personal data when logged in & approved
  useEffect(() => {
    if (!authReady || !uid || !isApproved) {
      setAuthPortalData(null);
      setMyPredictions([]);
      setMyRedemptions([]);
      setMySuggestions([]);
      return;
    }

    let cancelled = false;
    fetchPortalData()
      .then((res) => {
        if (cancelled) return;
        setAuthPortalData({
          events: res.events,
          jalur: res.jalur,
          allMatches: res.allMatches,
          jalurPhotos: res.jalurPhotos,
          announcements: res.announcements,
          articles: res.articles,
          predictions: res.predictions,
          leaderboard: res.leaderboard,
          stats: res.stats,
          rewardCatalog: res.rewardCatalog,
        });
      })
      .catch(() => {});

    Promise.all([
      fetchMyPredictions().catch(() => ({ items: [] as Prediction[] })),
      fetchMyRewardRedemptions().catch(() => ({ items: [] as RewardRedemption[] })),
      fetchMySuggestions().catch(() => ({ items: [] as Suggestion[] })),
    ]).then(([preds, reds, suggs]) => {
      if (cancelled) return;
      setMyPredictions(preds.items || []);
      setMyRedemptions(reds.items || []);
      setMySuggestions(suggs.items || []);
    });

    return () => {
      cancelled = true;
    };
  }, [authReady, uid, isApproved, syncVersion]);

  // Unified data source: authenticated snapshot OR public portal snapshot
  const events = authPortalData?.events ?? publicPortal?.events ?? [];
  const jalurList = authPortalData?.jalur ?? publicPortal?.jalur ?? [];
  const allMatches = authPortalData?.allMatches ?? publicPortal?.allMatches ?? [];
  const rawJalurPhotos = authPortalData?.jalurPhotos ?? publicPortal?.jalurPhotos ?? [];
  const announcements = authPortalData?.announcements ?? publicPortal?.announcements ?? [];
  const articles = authPortalData?.articles ?? publicPortal?.articles ?? [];
  const predictions = authPortalData?.predictions ?? publicPortal?.predictions ?? [];
  const leaderboard = authPortalData?.leaderboard ?? publicPortal?.leaderboard ?? [];
  const stats = authPortalData?.stats ??
    publicPortal?.stats ?? {
      totalEvents: events.length,
      totalJalur: jalurList.length,
      totalMatches: allMatches.length,
      totalUsers: 0,
    };
  const rewardCatalog =
    authPortalData?.rewardCatalog ?? publicPortal?.rewardCatalog ?? DEFAULT_REWARD_CATALOG;
  const landingConfig = publicPortal?.landingConfig ?? DEFAULT_LANDING_CONFIG;
  const portalSettings = publicPortal?.portalSettings ?? DEFAULT_PORTAL_SETTINGS;

  // Public gallery only shows admin-approved photos (#2)
  const approvedPhotos = useMemo(
    () =>
      rawJalurPhotos.filter((p) => !p.approvalStatus || p.approvalStatus === 'approved'),
    [rawJalurPhotos]
  );

  const eventMap = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const jalurById = useMemo(() => new Map(jalurList.map((j) => [j.id, j])), [jalurList]);

  const selectedJalur = useMemo(
    () => (selectedJalurId ? jalurById.get(selectedJalurId) || null : null),
    [jalurById, selectedJalurId]
  );

  const selectedEvent = useMemo(
    () => (selectedEventId ? eventMap.get(selectedEventId) || null : null),
    [eventMap, selectedEventId]
  );

  const photosByJalur = useMemo(() => {
    const map = new Map<string, JalurPhoto[]>();
    approvedPhotos.forEach((p) => {
      const list = map.get(p.jalurId) || [];
      list.push(p);
      map.set(p.jalurId, list);
    });
    return map;
  }, [approvedPhotos]);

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
      if (onlyFavJalur && !isFavorite(j.id)) return false;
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
  }, [jalurList, onlyFavJalur, isFavorite, kabupatenFilter, kecamatanFilter, jalurSearch]);

  const filteredEvents = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    return events.filter((e) => {
      if (eventStatusFilter !== 'Semua' && e.status !== eventStatusFilter) return false;
      if (q) {
        return e.namaIven.toLowerCase().includes(q) || e.lokasi.toLowerCase().includes(q);
      }
      return true;
    });
  }, [events, eventStatusFilter, eventSearch]);

  // Compute ELO rating & win/loss per Jalur for "Poin Jalur & Pusat Statistik" (#12)
  const jalurStandings = useMemo(() => {
    const recordMap = new Map<string, { wins: number; losses: number }>();
    for (const m of allMatches) {
      if (m.isBay || (m.winnerSide !== 'kiri' && m.winnerSide !== 'kanan')) continue;
      const winId = m.winnerJalurId;
      const loseId = m.winnerSide === 'kiri' ? m.jalurKananId : m.jalurKiriId;
      if (winId) {
        const cur = recordMap.get(winId) || { wins: 0, losses: 0 };
        cur.wins += 1;
        recordMap.set(winId, cur);
      }
      if (loseId) {
        const cur = recordMap.get(loseId) || { wins: 0, losses: 0 };
        cur.losses += 1;
        recordMap.set(loseId, cur);
      }
    }
    return filteredJalur.map((j) => {
      const rec = recordMap.get(j.id) || { wins: j.totalWins, losses: 0 };
      const decided = rec.wins + rec.losses;
      const winRate = decided > 0 ? Math.round((rec.wins / decided) * 100) : 0;
      const elo = 1200 + j.totalWins * 25 + j.totalPoints;
      return {
        jalur: j,
        globalRank: jalurList.findIndex((x) => x.id === j.id) + 1,
        wins: Math.max(j.totalWins, rec.wins),
        losses: rec.losses,
        winRate,
        elo,
      };
    });
  }, [filteredJalur, jalurList, allMatches]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  // Open matches available for "Tebak Pemenang" (every paired undecided match)
  const openPredictableMatches = useMemo(() => {
    const list = allMatches.filter(
      (m) => !m.isBay && m.winnerSide === 'none' && Boolean(m.jalurKiriId) && Boolean(m.jalurKananId)
    );
    return [...list].sort((a, b) => {
      const evA = eventMap.get(a.eventId);
      const evB = eventMap.get(b.eventId);
      const openA = evA ? getEventPredictionStatus(evA, nowMs).isOpen : false;
      const openB = evB ? getEventPredictionStatus(evB, nowMs).isOpen : false;
      if (openA !== openB) return openA ? -1 : 1;
      if (a.eventId !== b.eventId) {
        return (evA?.namaIven || '').localeCompare(evB?.namaIven || '');
      }
      if (a.roundNumber !== b.roundNumber) return a.roundNumber - b.roundNumber;
      return a.matchOrder - b.matchOrder;
    });
  }, [allMatches, eventMap, nowMs]);

  const myPredictionByMatch = useMemo(() => {
    const map = new Map<string, Prediction>();
    myPredictions.forEach((p) => map.set(p.matchId, p));
    return map;
  }, [myPredictions]);

  const filteredPredictableMatches = useMemo(() => {
    const q = predSearch.trim().toLowerCase();
    return openPredictableMatches.filter((m) => {
      if (predEventFilter !== 'Semua' && m.eventId !== predEventFilter) return false;
      const ev = eventMap.get(m.eventId);
      const st = ev ? getEventPredictionStatus(ev, nowMs) : { isOpen: false };
      if (predStatusFilter === 'Terbuka' && !st.isOpen) return false;
      if (predStatusFilter === 'Sudah Tebak' && !myPredictionByMatch.has(m.id)) return false;
      if (q) {
        const hay = `${m.jalurKiriName} ${m.jalurKananName} ${ev?.namaIven || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    openPredictableMatches,
    predEventFilter,
    predStatusFilter,
    predSearch,
    eventMap,
    nowMs,
    myPredictionByMatch,
  ]);

  // Live Center matches & timeline
  const liveEvents = useMemo(
    () => events.filter((e) => e.status === 'Berlangsung'),
    [events]
  );
  const racingMatches = useMemo(
    () => allMatches.filter((m) => Boolean(m.isRacing) && !m.isBay && m.winnerSide === 'none'),
    [allMatches]
  );
  const livePopupSignature = useMemo(
    () => racingMatches.map((m) => `${m.id}:${m.matchOrder}`).join('|'),
    [racingMatches]
  );
  const recentCompletedMatches = useMemo(
    () =>
      allMatches
        .filter((m) => !m.isBay && (m.winnerSide === 'kiri' || m.winnerSide === 'kanan'))
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
        .slice(0, 15),
    [allMatches]
  );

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

  const filteredGalleryPhotos = useMemo(() => {
    if (galleryJalurFilter === 'Semua') return approvedPhotos;
    return approvedPhotos.filter((p) => p.jalurId === galleryJalurFilter);
  }, [approvedPhotos, galleryJalurFilter]);

  const filteredAnnouncements = useMemo(() => {
    if (annCategoryFilter === 'Semua') return announcements;
    return announcements.filter((a) => a.category === annCategoryFilter);
  }, [announcements, annCategoryFilter]);

  // Handlers
  const handlePredict = async (eventId: string, matchId: string, predictedJalurId: string) => {
    if (!user || !isApproved) {
      onRequestLogin();
      return;
    }
    setPredBusyMatchId(matchId);
    setPredFeedback(null);
    try {
      await submitMatchPrediction({ eventId, matchId, predictedJalurId });
      const res = await fetchMyPredictions();
      setMyPredictions(res.items || []);
      setPredFeedback('Prediksi Anda berhasil disimpan! +10 poin menanti jika tebakan tepat.');
    } catch (err) {
      setPredFeedback(err instanceof Error ? err.message : 'Gagal mengirim prediksi.');
    } finally {
      setPredBusyMatchId(null);
    }
  };

  const handleRedeem = async (item: RewardItem) => {
    if (!user || !isApproved) {
      onRequestLogin();
      return;
    }
    setRedeemBusyId(item.id);
    setRedeemFeedback(null);
    try {
      const res = await redeemRewardItem(item.id);
      if (profile) {
        syncProfile({ ...profile, points: res.remainingPoints });
      }
      const reds = await fetchMyRewardRedemptions();
      setMyRedemptions(reds.items || []);
      setRedeemFeedback(`Berhasil menukar "${item.title}"! Sisa poin: ${res.remainingPoints}.`);
    } catch (err) {
      setRedeemFeedback(err instanceof Error ? err.message : 'Gagal menukar reward.');
    } finally {
      setRedeemBusyId(null);
    }
  };

  const handleSubmitSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isApproved) {
      onRequestLogin();
      return;
    }
    setSuggBusy(true);
    setSuggError(null);
    setSuggSaved(false);
    try {
      await submitSuggestion({ subject: suggSubject, message: suggMessage });
      setSuggSubject('');
      setSuggMessage('');
      setSuggSaved(true);
      const res = await fetchMySuggestions();
      setMySuggestions(res.items || []);
    } catch (err) {
      setSuggError(err instanceof Error ? err.message : 'Gagal mengirim saran.');
    } finally {
      setSuggBusy(false);
    }
  };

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

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || isSuspended) return;
    const minLen = profile.role === 'admin' ? 6 : 4;
    if (newPwd.length < minLen) {
      setPwdError(`Kata sandi baru minimal ${minLen} karakter.`);
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdError('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    setPwdBusy(true);
    setPwdError(null);
    setPwdSaved(false);
    try {
      await changeOwnPassword(newPwd);
      setNewPwd('');
      setConfirmPwd('');
      setPwdSaved(true);
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.');
    } finally {
      setPwdBusy(false);
    }
  };

  const openJalurDetailPage = (jalurId: string) => {
    setSelectedJalurId(jalurId);
  };

  const openEventWorkspace = (
    eventId: string,
    roundNumber?: number,
    matchId?: string
  ) => {
    setSelectedJalurId(null);
    setSelectedEventId(eventId);
    setJumpRoundNum(roundNumber ?? null);
    setJumpMatchId(matchId ?? null);
    setActiveTab('events');
  };

  const handleRefreshLiveNow = async () => {
    setRefreshingLive(true);
    try {
      await refreshPublicPortal();
    } finally {
      setTimeout(() => setRefreshingLive(false), 350);
    }
  };

  if (publicLoading && events.length === 0 && jalurList.length === 0) {
    return (
      <div className="space-y-4">
        <div className="h-56 bg-slate-200/70 dark:bg-slate-800/60 rounded-2xl animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="h-24 bg-slate-200/70 dark:bg-slate-800/60 rounded-xl animate-pulse" />
          <div className="h-24 bg-slate-200/70 dark:bg-slate-800/60 rounded-xl animate-pulse" />
          <div className="h-24 bg-slate-200/70 dark:bg-slate-800/60 rounded-xl animate-pulse" />
          <div className="h-24 bg-slate-200/70 dark:bg-slate-800/60 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  // #13: Clicking any Jalur name anywhere opens the full JalurProfileView page
  if (selectedJalur) {
    return (
      <JalurProfileView
        jalur={selectedJalur}
        allJalur={jalurList}
        events={events}
        allMatches={allMatches}
        photos={rawJalurPhotos}
        canUploadPhoto={Boolean(user && isApproved)}
        onBack={() => setSelectedJalurId(null)}
        onOpenJalurProfile={openJalurDetailPage}
        onOpenEvent={(evId) => openEventWorkspace(evId)}
        onRequestLogin={onRequestLogin}
        onPhotoUploaded={() => void refreshPublicPortal()}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. BERANDA UTAMA */}
      {activeTab === 'beranda' && (
        <PortalBeranda
          landingConfig={landingConfig}
          portalSettings={portalSettings}
          stats={stats}
          events={events}
          jalur={jalurList}
          allMatches={allMatches}
          leaderboard={leaderboard}
          articles={articles}
          predictions={predictions}
          onNavigateEvents={(mode) => {
            if (mode === 'live') {
              setActiveTab('live');
            } else {
              setEventStatusFilter(mode === 'finished' ? 'Selesai' : 'Semua');
              setSelectedEventId(null);
              setActiveTab('events');
            }
          }}
          onOpenEvent={(evId) => openEventWorkspace(evId)}
          onOpenJalurProfile={openJalurDetailPage}
          onOpenCommunity={() => setActiveTab('community')}
        />
      )}

      {/* 2. IVEN & UNDIAN PACU */}
      {activeTab === 'events' &&
        (selectedEvent ? (
          <EventDrawWorkspace
            event={selectedEvent}
            allJalur={jalurList}
            isAdminMode={false}
            initialRoundNumber={jumpRoundNum}
            highlightedMatchId={jumpMatchId}
            h2hPair={h2hJalurAId && h2hJalurBId ? [h2hJalurAId, h2hJalurBId] : null}
            myPredictions={myPredictions}
            canPredict={Boolean(user && isApproved && !isSuspended)}
            predBusyMatchId={predBusyMatchId}
            onPredictMatch={handlePredict}
            onEventUpdated={() => void refreshPublicPortal()}
            onInspectHeadToHead={(aId, bId) => {
              setH2hJalurAId(aId);
              setH2hJalurBId(bId);
              setActiveTab('head2head');
            }}
            onOpenJalurProfile={openJalurDetailPage}
            onBack={() => {
              setSelectedEventId(null);
              setJumpRoundNum(null);
              setJumpMatchId(null);
            }}
          />
        ) : (
          <div className="space-y-5">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
                {portalSettings.eventsPageTitle || 'Jadwal & Iven Pacu Jalur'}
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {portalSettings.eventsPageSubtitle ||
                  'Pilih iven untuk membuka Bagan Undian, Jalur Peserta, Status Live, dan Prestasi secara langsung.'}
              </p>
            </div>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-1 p-1 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                {EVENT_STATUS_FILTERS.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setEventStatusFilter(st)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      eventStatusFilter === st
                        ? 'bg-theme-primary'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={eventSearch}
                  onChange={(e) => setEventSearch(e.target.value)}
                  placeholder="Cari nama iven atau tepian..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white text-slate-900 border border-slate-300 dark:bg-[#0F172A] dark:text-slate-100 dark:border-slate-700 rounded-lg focus:outline-none"
                />
              </div>
            </div>

            {filteredEvents.length === 0 ? (
              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
                <Trophy className="w-8 h-8 text-theme-accent mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Belum ada iven pacu tersedia
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {filteredEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="group bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between hover:border-amber-500/60 transition-colors shadow-xs"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => openEventWorkspace(ev.id)}
                        aria-label={`Buka iven ${ev.namaIven}`}
                        className="relative h-52 sm:h-56 w-full text-left bg-black overflow-hidden block cursor-pointer"
                      >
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
                            <h2 className="mt-1 font-display text-lg font-bold text-white leading-snug">
                              {ev.namaIven}
                            </h2>
                          </div>
                          <span className="text-xs font-mono font-semibold text-amber-300 tabular-nums whitespace-nowrap shrink-0">
                            +{ev.winPoints} poin/menang
                          </span>
                        </div>
                      </button>

                      <div className="p-5 pb-0 space-y-2">
                        <p className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-theme-accent shrink-0" />
                          <span>
                            {ev.lokasi} · {formatEventDateRange(ev.tanggalMulai, ev.tanggalSelesai)}
                          </span>
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                          {ev.participantIds?.length || 0} jalur terdaftar
                          {ev.estimatedJalurCount ? ` / perkiraan ${ev.estimatedJalurCount}` : ''} ·
                          Putaran aktif #{ev.currentRound}
                        </p>
                        {(() => {
                          const predSt = getEventPredictionStatus(ev, nowMs);
                          return (
                            <p
                              className={`text-xs font-semibold flex items-center gap-1.5 ${
                                predSt.isOpen
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {predSt.isOpen ? (
                                <Swords className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <Lock className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>Tebak Pemenang: {predSt.label}</span>
                            </p>
                          );
                        })()}
                        {ev.championJalurName && (
                          <button
                            type="button"
                            onClick={() =>
                              ev.championJalurId && openJalurDetailPage(ev.championJalurId)
                            }
                            className="text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline text-left cursor-pointer"
                          >
                            Juara 1: <JalurName name={ev.championJalurName} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="p-5 pt-4 mt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => openEventWorkspace(ev.id)}
                        className="px-4 py-2 text-xs font-bold rounded-lg bg-theme-primary transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Buka Undian
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

      {/* 3. LIVE CENTER & TIMELINE */}
      {activeTab === 'live' && (
        <div className="space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-red-500/10 border border-red-500/30 text-[11px] font-bold text-red-600 dark:text-red-400">
                  <span className="w-2 h-2 rounded-full bg-red-600 animate-racing-lamp" />
                  <span>LIVE AUTO-SYNC · 3 DETIK</span>
                </span>
              </div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Radio className="w-6 h-6 text-red-500 animate-pulse" />
                <span>{portalSettings.livePageTitle || 'Live Center & Timeline Pertandingan'}</span>
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {portalSettings.livePageSubtitle ||
                  'Pantau siaran langsung, hilir yang sedang berpacu real-time, dan hasil pertandingan terkini.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleRefreshLiveNow()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-theme-accent ${refreshingLive ? 'animate-spin' : ''}`} />
                <span>Segarkan Live</span>
              </button>
            </div>
          </div>

          {/* Live Stream & Active Events */}
          {liveEvents.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {liveEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="bg-white dark:bg-[#0F172A] border border-red-400/50 rounded-xl overflow-hidden shadow-xs"
                >
                  {ev.streamUrl && ev.streamUrl.includes('youtube') ? (
                    <div className="aspect-video bg-black">
                      <iframe
                        src={ev.streamUrl.replace('watch?v=', 'embed/')}
                        title={ev.namaIven}
                        className="w-full h-full"
                        allowFullScreen
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openEventWorkspace(ev.id)}
                      aria-label={`Buka undian ${ev.namaIven}`}
                      className="group relative h-44 w-full text-left bg-slate-950 block overflow-hidden cursor-pointer"
                    >
                      <SafeMediaImage
                        src={ev.fotoUrl}
                        fallbackSrc={DEFAULT_EVENT_IMAGE}
                        alt={ev.namaIven}
                        variant="event"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent flex items-end p-4">
                        <span className="px-2.5 py-1 rounded bg-red-600 text-white text-xs font-bold">
                          LIVE BERLANGSUNG
                        </span>
                      </div>
                    </button>
                  )}
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-display text-base font-bold text-slate-900 dark:text-white leading-snug">
                        {ev.namaIven}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug">
                        {ev.lokasi} · Putaran #{ev.currentRound}
                      </p>
                    </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setSharePayload(
                              buildEventSharePayload(ev, {
                                roundNumber: ev.currentRound,
                                typo: {
                                  useAlphabetOnly: jalurUseAlphabetOnly,
                                  textTransform: jalurTextTransform,
                                },
                              })
                            )
                          }
                          title="Bagikan iven ke WhatsApp & Media Sosial"
                          className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEventWorkspace(ev.id)}
                          className="px-3.5 py-2 text-xs font-bold rounded-lg bg-theme-primary cursor-pointer"
                        >
                          Buka Undian
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

          {/* Sedang Berpacu Real-Time */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Flame className="w-5 h-5 text-red-500" />
              <span>Hilir Sedang Berpacu ({racingMatches.length})</span>
            </h2>
            {racingMatches.length === 0 ? (
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 py-4">
                Belum ada hilir yang ditandai sedang berpacu detik ini. Daftar otomatis terbarui setiap 3 detik.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {racingMatches.map((m) => {
                  const ev = eventMap.get(m.eventId);
                  const kiriFav = isFavorite(m.jalurKiriId);
                  const kananFav = isFavorite(m.jalurKananId);
                  return (
                    <div
                      key={m.id}
                      className="rounded-xl border border-amber-400 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-2.5 animate-racing-glow"
                    >
                      <div className="flex items-start justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-semibold text-theme-primary leading-snug block truncate">
                            {ev?.namaIven || 'Iven Pacu'}
                          </span>
                          {(kiriFav || kananFav) && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-300 mt-0.5">
                              <Star className="w-3 h-3 text-amber-500 fill-amber-400" />
                              <span>Jalur Favorit Anda</span>
                            </span>
                          )}
                        </div>
                        <span className="inline-flex items-center gap-1.5 font-mono font-bold text-red-600 dark:text-amber-300 shrink-0">
                          <span className="w-2 h-2 rounded-full bg-red-600 animate-racing-lamp" />
                          <span>SEDANG BERPACU · Hilir ke-{m.matchOrder}</span>
                        </span>
                      </div>
                      <div className="grid grid-cols-11 items-center gap-2 text-sm font-bold">
                        <button
                          type="button"
                          onClick={() => m.jalurKiriId && openJalurDetailPage(m.jalurKiriId)}
                          className="col-span-5 text-left hover:underline text-slate-900 dark:text-white leading-snug cursor-pointer inline-flex items-center gap-1"
                        >
                          {kiriFav && (
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                          )}
                          <JalurName name={m.jalurKiriName} />
                        </button>
                        <span className="col-span-1 text-center text-xs text-theme-accent">vs</span>
                        <button
                          type="button"
                          onClick={() => m.jalurKananId && openJalurDetailPage(m.jalurKananId)}
                          className="col-span-5 text-right hover:underline text-slate-900 dark:text-white leading-snug cursor-pointer inline-flex items-center justify-end gap-1"
                        >
                          <JalurName name={m.jalurKananName} />
                          {kananFav && (
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                          )}
                        </button>
                      </div>
                      {ev && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEventWorkspace(ev.id, m.roundNumber, m.id)}
                            className="flex-1 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            Lihat di Bagan Putaran {m.roundNumber}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSharePayload(
                                buildMatchSharePayload(ev, m, {
                                  useAlphabetOnly: jalurUseAlphabetOnly,
                                  textTransform: jalurTextTransform,
                                })
                              )
                            }
                            title="Bagikan hilir ini ke WhatsApp & Media Sosial"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                          >
                            <Share2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>Bagikan</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Activity Timeline */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="w-5 h-5 text-theme-accent" />
              <span>Timeline Hasil Pertandingan Terkini</span>
            </h2>
            {recentCompletedMatches.length === 0 ? (
              <p className="text-xs sm:text-sm text-slate-500 py-4">Belum ada hasil pertandingan.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {recentCompletedMatches.map((m) => {
                  const ev = eventMap.get(m.eventId);
                  return (
                    <div
                      key={m.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {ev?.namaIven || 'Iven'} · Putaran {m.roundNumber} · Hilir #{m.matchOrder}
                        </p>
                        <p className="text-slate-900 dark:text-slate-100">
                          <button
                            type="button"
                            onClick={() => m.jalurKiriId && openJalurDetailPage(m.jalurKiriId)}
                            className={`hover:underline cursor-pointer ${
                              m.winnerSide === 'kiri'
                                ? 'font-bold text-emerald-700 dark:text-emerald-400'
                                : ''
                            }`}
                          >
                            <JalurName name={m.jalurKiriName} />
                          </button>{' '}
                          vs{' '}
                          <button
                            type="button"
                            onClick={() => m.jalurKananId && openJalurDetailPage(m.jalurKananId)}
                            className={`hover:underline cursor-pointer ${
                              m.winnerSide === 'kanan'
                                ? 'font-bold text-emerald-700 dark:text-emerald-400'
                                : ''
                            }`}
                          >
                            <JalurName name={m.jalurKananName} />
                          </button>
                        </p>
                      </div>
                      <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                        Menang: <JalurName name={m.winnerJalurName} />
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. PROFIL JALUR DIRECTORY (Separated from Poin Jalur #12; click opens JalurProfileView #13) */}
      {activeTab === 'jalur' && (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
                {portalSettings.jalurDirPageTitle || 'Direktori Profil Jalur'}
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {portalSettings.jalurDirPageSubtitle ||
                  'Klik kartu atau nama jalur untuk membuka halaman profil lengkap beserta daftar personel/tukang, lawan selanjutnya, riwayat laga, prestasi juara, dan galeri foto.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('poin')}
              className="self-start md:self-auto inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-theme-soft text-theme-primary border cursor-pointer"
            >
              <BarChart3 className="w-4 h-4" />
              <span>{portalSettings.navPoinLabel || 'Buka Poin Jalur & Statistik'}</span>
            </button>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label htmlFor="kabFilterDir" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Kabupaten:
                </label>
                <select
                  id="kabFilterDir"
                  value={kabupatenFilter}
                  onChange={(e) => {
                    setKabupatenFilter(e.target.value);
                    setKecamatanFilter('Semua');
                  }}
                  className="px-3 py-2 text-sm bg-white text-slate-900 border border-slate-300 dark:bg-[#0F172A] dark:text-slate-100 dark:border-slate-700 rounded-lg"
                >
                  {kabupatenOptions.map((kab) => (
                    <option key={kab} value={kab}>
                      {kab}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor="kecFilterDir" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Kecamatan:
                </label>
                <select
                  id="kecFilterDir"
                  value={kecamatanFilter}
                  onChange={(e) => setKecamatanFilter(e.target.value)}
                  className="px-3 py-2 text-sm bg-white text-slate-900 border border-slate-300 dark:bg-[#0F172A] dark:text-slate-100 dark:border-slate-700 rounded-lg"
                >
                  {kecamatanOptions.map((kec) => (
                    <option key={kec} value={kec}>
                      {kec}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setOnlyFavJalur((p) => !p)}
                aria-pressed={onlyFavJalur}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                  onlyFavJalur
                    ? 'bg-amber-500/20 border-amber-500 text-amber-800 dark:text-amber-300'
                    : 'bg-white dark:bg-[#0F172A] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-500'
                }`}
              >
                <Star
                  className={`w-3.5 h-3.5 ${
                    onlyFavJalur || favoriteIds.length > 0
                      ? 'text-amber-500 fill-amber-400'
                      : 'text-slate-400'
                  }`}
                />
                <span>Favorit ({favoriteIds.length})</span>
              </button>
            </div>

            <div className="relative w-full lg:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={jalurSearch}
                onChange={(e) => setJalurSearch(e.target.value)}
                placeholder="Cari jalur, desa, kecamatan..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white text-slate-900 border border-slate-300 dark:bg-[#0F172A] dark:text-slate-100 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          {filteredJalur.length === 0 ? (
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
              <Award className="w-8 h-8 text-theme-accent mx-auto" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {onlyFavJalur
                  ? 'Belum ada jalur favorit yang sesuai filter.'
                  : 'Belum ada jalur yang sesuai pencarian.'}
              </p>
              {onlyFavJalur && (
                <button
                  type="button"
                  onClick={() => setOnlyFavJalur(false)}
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Tampilkan Semua Jalur
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredJalur.map((j) => {
                const photoCnt = photosByJalur.get(j.id)?.length || 0;
                const tukangCnt = j.daftarTukang?.length || 0;
                const fav = isFavorite(j.id);
                return (
                  <div
                    key={j.id}
                    className="group relative bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden hover:border-amber-500/70 transition-colors flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => toggleFavorite(j.id)}
                      aria-label={fav ? `Hapus ${j.namaJalur} dari favorit` : `Favoritkan ${j.namaJalur}`}
                      aria-pressed={fav}
                      title={fav ? 'Hapus dari Jalur Favorit' : 'Tambahkan ke Jalur Favorit'}
                      className={`absolute top-2.5 right-2.5 z-10 p-2 rounded-lg border backdrop-blur-xs transition-colors cursor-pointer ${
                        fav
                          ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                          : 'bg-black/55 text-white border-white/25 hover:bg-black/75'
                      }`}
                    >
                      <Star className={`w-4 h-4 ${fav ? 'fill-slate-950' : ''}`} />
                    </button>

                    <button
                      type="button"
                      onClick={() => openJalurDetailPage(j.id)}
                      className="text-left flex-1 flex flex-col cursor-pointer"
                    >
                      <div className="relative h-48 w-full bg-slate-950 overflow-hidden">
                        <SafeMediaImage
                          src={j.fotoUrl}
                          fallbackSrc={DEFAULT_JALUR_IMAGE}
                          alt={j.namaJalur}
                          variant="jalur"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent p-4 flex flex-col justify-end">
                          <h2 className="font-display text-base sm:text-lg font-bold text-white group-hover:text-amber-300 leading-snug">
                            <JalurName name={j.namaJalur} />
                          </h2>
                          <p className="text-xs text-slate-300 leading-snug mt-0.5">
                            Desa {j.desaAsal}, Kec. {j.kecamatanAsal}
                          </p>
                        </div>
                      </div>

                      <div className="w-full p-4 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                        <span className="truncate">
                          {tukangCnt} {(portalSettings.tukangUnitLabel || 'tukang').toLowerCase()} · {photoCnt} foto
                        </span>
                        <span className="font-mono font-bold text-theme-accent shrink-0 tabular-nums">
                          {j.totalPoints} poin
                        </span>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 5. POIN JALUR & PUSAT STATISTIK (Separated Menu #12) */}
      {activeTab === 'poin' && (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
                {portalSettings.poinPageTitle || 'Poin Jalur & Pusat Statistik'}
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {portalSettings.poinPageSubtitle ||
                  'Klasemen poin kemenangan, rating ELO jalur, rasio kemenangan, dan statistik partisipasi lintas tepian. Klik nama jalur untuk melihat profilnya.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('jalur')}
              className="self-start md:self-auto inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-theme-soft text-theme-primary border cursor-pointer"
            >
              <Award className="w-4 h-4" />
              <span>{portalSettings.jalurDirPageTitle || 'Buka Direktori Profil Jalur'}</span>
            </button>
          </div>

          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={jalurSearch}
              onChange={(e) => setJalurSearch(e.target.value)}
              placeholder="Filter klasemen nama jalur / asal..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white text-slate-900 border border-slate-300 dark:bg-[#0F172A] dark:text-slate-100 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[740px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4 whitespace-nowrap">Rank</th>
                    <th className="py-3 px-4">Nama Jalur</th>
                    <th className="py-3 px-4">Asal Desa / Kecamatan</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Rating ELO</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Iven</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Menang</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Rasio Menang</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Total Poin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {jalurStandings.map(({ jalur: j, globalRank, wins, winRate, elo }) => (
                    <tr
                      key={j.id}
                      onClick={() => openJalurDetailPage(j.id)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-900/50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-bold text-theme-accent tabular-nums">
                        #{globalRank}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg overflow-hidden bg-slate-900 shrink-0">
                            <SafeMediaImage
                              src={j.fotoUrl}
                              fallbackSrc={DEFAULT_JALUR_IMAGE}
                              alt={j.namaJalur}
                              variant="jalur"
                            />
                          </div>
                          <span className="font-semibold text-theme-primary hover:underline">
                            <JalurName name={j.namaJalur} />
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                        {j.desaAsal}, Kec. {j.kecamatanAsal}
                        {j.kabupatenAsal ? `, ${j.kabupatenAsal}` : ''}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-sky-600 dark:text-sky-400 font-semibold tabular-nums">
                        {elo}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        {j.totalEvents}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {wins}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        {winRate}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-theme-accent tabular-nums">
                        {j.totalPoints}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 6. HEAD TO HEAD */}
      {activeTab === 'head2head' && (
        <HeadToHeadPanel
          allJalur={jalurList}
          selectedAId={h2hJalurAId}
          selectedBId={h2hJalurBId}
          onSelectPair={(aId, bId) => {
            setH2hJalurAId(aId);
            setH2hJalurBId(bId);
          }}
          onOpenMatchInBracket={(eventId, roundNumber, matchId) =>
            openEventWorkspace(eventId, roundNumber, matchId)
          }
          onOpenJalurProfile={openJalurDetailPage}
        />
      )}

      {/* 7. HALL OF FAME & ARSIP HISTORIS */}
      {activeTab === 'halloffame' && (
        <div className="space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Crown className="w-6 h-6 text-amber-500" />
              <span>{portalSettings.hallOfFamePageTitle || 'Hall of Fame & Arsip Juara Iven'}</span>
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {portalSettings.hallOfFamePageSubtitle ||
                'Rekor sepanjang masa jalur berprestasi dan arsip historis juara tiap iven yang telah dilaksanakan.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {jalurList.slice(0, 3).map((j, idx) => (
              <button
                key={j.id}
                type="button"
                onClick={() => openJalurDetailPage(j.id)}
                className="text-left bg-white dark:bg-[#0F172A] border border-amber-400/50 rounded-2xl overflow-hidden hover:border-amber-500 transition-colors cursor-pointer"
              >
                <div className="relative h-44 bg-slate-950">
                  <SafeMediaImage
                    src={j.fotoUrl}
                    fallbackSrc={DEFAULT_JALUR_IMAGE}
                    alt={j.namaJalur}
                    variant="jalur"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent p-4 flex flex-col justify-between">
                    <span className="self-start px-2.5 py-0.5 rounded bg-amber-500 text-slate-950 text-xs font-bold">
                      Legenda Peringkat #{idx + 1}
                    </span>
                    <div>
                      <h2 className="font-display text-lg font-bold text-white">
                        <JalurName name={j.namaJalur} />
                      </h2>
                      <p className="text-xs text-slate-300">
                        {j.desaAsal}, {j.kecamatanAsal}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="p-4 flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                    {j.totalWins} Kemenangan
                  </span>
                  <span className="text-theme-accent font-bold">{j.totalPoints} Poin</span>
                </div>
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <History className="w-5 h-5 text-theme-accent" />
                <span>Arsip Historis Iven &amp; Pemenang</span>
              </h2>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {events.filter((e) => e.status === 'Selesai' || e.championJalurName).length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">
                  Belum ada arsip juara iven yang selesai.
                </p>
              ) : (
                events
                  .filter((e) => e.status === 'Selesai' || e.championJalurName)
                  .map((ev) => (
                    <div
                      key={ev.id}
                      className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => openEventWorkspace(ev.id)}
                          aria-label={`Buka arsip ${ev.namaIven}`}
                          className="w-16 h-12 rounded-lg overflow-hidden bg-slate-900 shrink-0 cursor-pointer border border-transparent hover:border-amber-500 transition-colors"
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
                            onClick={() => openEventWorkspace(ev.id)}
                            className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white hover:text-theme-primary hover:underline text-left leading-snug block cursor-pointer"
                          >
                            {ev.namaIven}
                          </button>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {ev.lokasi} · {formatEventDateRange(ev.tanggalMulai, ev.tanggalSelesai)}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {(ev.champions && ev.champions.length > 0
                          ? ev.champions
                          : ev.championJalurName
                          ? [
                              {
                                rank: 1,
                                jalurId: ev.championJalurId,
                                jalurName: ev.championJalurName,
                              },
                            ]
                          : []
                        ).map((c) => (
                          <button
                            key={`${ev.id}-${c.rank}`}
                            type="button"
                            onClick={() => c.jalurId && openJalurDetailPage(c.jalurId)}
                            className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300/70 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:underline cursor-pointer"
                          >
                            Juara {c.rank}: <JalurName name={c.jalurName} />
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 8. MEDIA CENTER (Artikel, Galeri Foto ACC, Pengumuman) */}
      {activeTab === 'media' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
                {portalSettings.mediaPageTitle || 'Media Center & Informasi'}
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {portalSettings.mediaPageSubtitle ||
                  'Liputan berita pacu jalur, opini & sejarah budaya, galeri foto jalur terverifikasi, serta pengumuman panitia.'}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
              {[
                { id: 'articles' as const, label: `Artikel (${articles.length})`, icon: Newspaper },
                { id: 'gallery' as const, label: `Galeri (${approvedPhotos.length})`, icon: Images },
                { id: 'announcements' as const, label: `Pengumuman (${announcements.length})`, icon: Bell },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setMediaSubTab(t.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                      mediaSubTab === t.id
                        ? 'bg-theme-primary'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {mediaSubTab === 'articles' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-1.5">
                {['Semua', ...articleCategoryOptions].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setArticleCategory(cat)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                      articleCategory === cat
                        ? 'bg-theme-primary border-transparent'
                        : 'bg-white dark:bg-[#0F172A] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {filteredArticles.length === 0 ? (
                <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
                  <Newspaper className="w-8 h-8 text-theme-accent mx-auto mb-2" />
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Belum ada artikel pada kategori ini.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {filteredArticles.map((art) => (
                    <article
                      key={art.id}
                      onClick={() => setActiveArticle(art)}
                      className="group bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col cursor-pointer hover:border-amber-500/60"
                    >
                      <div className="h-44 bg-slate-900 overflow-hidden">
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
                          <p className="text-[11px] font-bold text-theme-accent uppercase">
                            {art.category}
                          </p>
                          <h2 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white leading-snug">
                            {art.title}
                          </h2>
                          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                            {art.summary}
                          </p>
                        </div>
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
                          <span className="truncate">Oleh: {art.authorName}</span>
                          <span className="text-theme-primary font-semibold inline-flex items-center gap-1">
                            <BookOpen className="w-3 h-3" /> Baca
                          </span>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {mediaSubTab === 'gallery' && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <label htmlFor="galJalurFilter" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Filter Jalur:
                </label>
                <select
                  id="galJalurFilter"
                  value={galleryJalurFilter}
                  onChange={(e) => setGalleryJalurFilter(e.target.value)}
                  className="px-3 py-2 text-sm bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value="Semua">Semua Jalur ({approvedPhotos.length} foto)</option>
                  {jalurList.map((j) => (
                    <option key={j.id} value={j.id}>
                      {formatJalurDisplayName(j.namaJalur, jalurUseAlphabetOnly, jalurTextTransform)} ({photosByJalur.get(j.id)?.length || 0})
                    </option>
                  ))}
                </select>
              </div>

              {filteredGalleryPhotos.length === 0 ? (
                <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
                  <Images className="w-8 h-8 text-theme-accent mx-auto mb-2" />
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Belum ada foto galeri yang di-ACC Administrator.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filteredGalleryPhotos.map((photo) => {
                    const parentJalur = jalurById.get(photo.jalurId);
                    return (
                      <div
                        key={photo.id}
                        className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => setLightboxPhoto(photo)}
                          className="w-full aspect-[4/3] bg-black overflow-hidden block cursor-pointer"
                        >
                          <img
                            src={photo.imageUrl}
                            alt={photo.caption || parentJalur?.namaJalur || 'Galeri'}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                          />
                        </button>
                        <div className="p-4 space-y-1">
                          <button
                            type="button"
                            onClick={() => parentJalur && openJalurDetailPage(parentJalur.id)}
                            className="font-display text-sm font-bold text-theme-primary hover:underline text-left cursor-pointer"
                          >
                            {parentJalur?.namaJalur ? (
                              <JalurName name={parentJalur.namaJalur} />
                            ) : (
                              'Jalur Pacu'
                            )}
                          </button>
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                            {photo.caption || 'Dokumentasi jalur'}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {mediaSubTab === 'announcements' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {ANNOUNCEMENT_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setAnnCategoryFilter(cat)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                      annCategoryFilter === cat
                        ? 'bg-theme-primary border-transparent'
                        : 'bg-white dark:bg-[#0F172A] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              {filteredAnnouncements.map((ann) => (
                <article
                  key={ann.id}
                  className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2"
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-theme-accent">{ann.category}</span>
                    <span>·</span>
                    <span>{ann.authorName}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{formatDateTime(ann.createdAt)}</span>
                  </div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {ann.title}
                  </h2>
                  <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line">
                    {ann.content}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 9. GAMIFICATION & COMMUNITY (Tebak Pemenang, Poin, Badges, Reward) */}
      {activeTab === 'community' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Flame className="w-6 h-6 text-amber-500" />
                <span>{portalSettings.communityPageTitle || 'Komunitas Tebak Pemenang & Reward'}</span>
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {portalSettings.communityPageSubtitle ||
                  'Tebak pemenang hilir yang belum berpacu, raih +10 poin tiap tebakan benar, buka lencana prestasi, dan tukarkan poin di katalog reward.'}
              </p>
            </div>
            {profile && isApproved ? (
              <div className="px-4 py-2.5 rounded-xl bg-theme-soft border border-amber-400/50 flex items-center gap-3 shrink-0">
                <Star className="w-5 h-5 text-amber-500" />
                <div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">Poin Anda</p>
                  <p className="font-display text-lg font-extrabold text-theme-primary tabular-nums">
                    {profile.points ?? 0} poin
                  </p>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={onRequestLogin}
                className="self-start sm:self-auto inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold rounded-lg bg-theme-primary cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Masuk untuk Ikut Tebak Pemenang</span>
              </button>
            )}
          </div>

          {predFeedback && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700/60 text-xs sm:text-sm text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-3">
              <span>{predFeedback}</span>
              <button type="button" onClick={() => setPredFeedback(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {redeemFeedback && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 text-xs sm:text-sm text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3">
              <span>{redeemFeedback}</span>
              <button type="button" onClick={() => setRedeemFeedback(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Tebak Pemenang Pertandingan Terbuka (Semua Jalur yang Sudah Ada Lawan) */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Swords className="w-5 h-5 text-theme-accent" />
                  <span>
                    Jadwal Laga Terbuka untuk Tebakan ({filteredPredictableMatches.length} dari{' '}
                    {openPredictableMatches.length})
                  </span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Setiap jalur yang sudah memiliki lawan tampil di sini. Penguncian tebakan mengikuti jadwal masing-masing iven.
                </p>
              </div>

              {openPredictableMatches.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full sm:w-52">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={predSearch}
                      onChange={(e) => setPredSearch(e.target.value)}
                      placeholder="Cari nama jalur atau iven..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <select
                    aria-label="Filter Iven Tebak Pemenang"
                    value={predEventFilter}
                    onChange={(e) => setPredEventFilter(e.target.value)}
                    className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  >
                    <option value="Semua">Semua Iven</option>
                    {events
                      .filter((ev) => openPredictableMatches.some((m) => m.eventId === ev.id))
                      .map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.namaIven}
                        </option>
                      ))}
                  </select>
                  <select
                    aria-label="Filter Status Tebakan"
                    value={predStatusFilter}
                    onChange={(e) =>
                      setPredStatusFilter(e.target.value as 'Semua' | 'Terbuka' | 'Sudah Tebak')
                    }
                    className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  >
                    <option value="Semua">Semua Status</option>
                    <option value="Terbuka">Masih Dibuka</option>
                    <option value="Sudah Tebak">Sudah Saya Tebak</option>
                  </select>
                </div>
              )}
            </div>

            {filteredPredictableMatches.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">
                {openPredictableMatches.length === 0
                  ? 'Semua hilir pada undian saat ini sudah memiliki pemenang atau belum diisi pasangan jalurnya.'
                  : 'Tidak ada hilir yang cocok dengan filter pencarian Anda.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredPredictableMatches.map((m) => {
                  const ev = eventMap.get(m.eventId);
                  const existingPred = myPredictionByMatch.get(m.id);
                  const busy = predBusyMatchId === m.id;
                  const predSt = ev
                    ? getEventPredictionStatus(ev, nowMs)
                    : { isOpen: false, reason: 'event_missing' as const, label: 'Iven Ditutup' };
                  return (
                    <div
                      key={m.id}
                      className={`rounded-xl border p-4 space-y-3 ${
                        predSt.isOpen
                          ? 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60'
                          : 'border-amber-300/60 dark:border-amber-800/40 bg-amber-50/30 dark:bg-slate-900/40 opacity-90'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => ev && openEventWorkspace(ev.id, m.roundNumber, m.id)}
                            className="font-semibold text-theme-primary hover:underline leading-snug text-left cursor-pointer"
                          >
                            {ev?.namaIven || 'Iven Pacu'}
                          </button>
                          <p
                            className={`text-[11px] font-semibold mt-0.5 flex items-center gap-1 ${
                              predSt.isOpen
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {predSt.isOpen ? (
                              <Clock className="w-3 h-3 shrink-0" />
                            ) : (
                              <Lock className="w-3 h-3 shrink-0" />
                            )}
                            <span>
                              {predSt.label}
                              {ev?.predictionsCloseAt
                                ? ` · ${formatDateTime(ev.predictionsCloseAt)}`
                                : ''}
                            </span>
                          </p>
                        </div>
                        <span className="font-mono text-slate-500 tabular-nums shrink-0">
                          Put. {m.roundNumber} · Hilir #{m.matchOrder}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={busy || !predSt.isOpen}
                          onClick={() => handlePredict(m.eventId, m.id, m.jalurKiriId)}
                          className={`p-3 rounded-lg border text-left transition-colors ${
                            existingPred?.predictedJalurId === m.jalurKiriId
                              ? 'bg-emerald-50 border-emerald-500 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
                              : predSt.isOpen
                              ? 'bg-white dark:bg-[#0F172A] border-slate-200 dark:border-slate-700 hover:border-amber-500 cursor-pointer'
                              : 'bg-slate-100 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          <p className="text-[10px] font-bold uppercase text-theme-accent">Jalan Kiri</p>
                          <p className="font-display text-xs sm:text-sm font-bold leading-snug mt-0.5">
                            <JalurName name={m.jalurKiriName} />
                          </p>
                        </button>

                        <button
                          type="button"
                          disabled={busy || !predSt.isOpen}
                          onClick={() => handlePredict(m.eventId, m.id, m.jalurKananId)}
                          className={`p-3 rounded-lg border text-left transition-colors ${
                            existingPred?.predictedJalurId === m.jalurKananId
                              ? 'bg-emerald-50 border-emerald-500 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
                              : predSt.isOpen
                              ? 'bg-white dark:bg-[#0F172A] border-slate-200 dark:border-slate-700 hover:border-amber-500 cursor-pointer'
                              : 'bg-slate-100 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          <p className="text-[10px] font-bold uppercase text-sky-600 dark:text-sky-400">
                            Jalan Kanan
                          </p>
                          <p className="font-display text-xs sm:text-sm font-bold leading-snug mt-0.5">
                            <JalurName name={m.jalurKananName} />
                          </p>
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        {existingPred ? (
                          <p className="font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Pilihan Anda: <JalurName name={existingPred.predictedJalurName} />
                            </span>
                          </p>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">
                            {predSt.isOpen
                              ? 'Pilih pemenang untuk raih +10 poin'
                              : 'Tebak pemenang sudah dikunci'}
                          </span>
                        )}
                        {ev && (
                          <button
                            type="button"
                            onClick={() => openEventWorkspace(ev.id, m.roundNumber, m.id)}
                            className="font-semibold text-theme-primary hover:underline shrink-0 cursor-pointer"
                          >
                            Buka Undian
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Badges + Reward Catalog */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Badges */}
            <div className="lg:col-span-5 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-theme-accent" />
                <span>Lencana (Badges) Komunitas</span>
              </h2>
              <div className="space-y-3">
                {BADGE_DEFINITIONS.map((b) => {
                  const unlocked = (profile?.points ?? 0) >= b.threshold && Boolean(profile);
                  return (
                    <div
                      key={b.id}
                      className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                        unlocked
                          ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-400/60'
                          : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 opacity-75'
                      }`}
                    >
                      <div>
                        <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                          {b.title}
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">{b.desc}</p>
                      </div>
                      <span
                        className={`text-xs font-bold shrink-0 ${
                          unlocked ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'
                        }`}
                      >
                        {unlocked ? 'Terbuka' : `${b.threshold} pts`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Reward Catalog */}
            <div className="lg:col-span-7 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Gift className="w-5 h-5 text-amber-500" />
                <span>Tukar Poin di Katalog Reward</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {rewardCatalog.map((item) => {
                  const canAfford = Boolean(profile && isApproved && profile.points >= item.costPoints);
                  return (
                    <div
                      key={item.id}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-col justify-between space-y-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-theme-accent tabular-nums">
                            {item.costPoints} poin
                          </span>
                          <Trophy className="w-4 h-4 text-amber-500" />
                        </div>
                        <h3 className="mt-1 font-display text-sm font-bold text-slate-900 dark:text-white">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                          {item.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={redeemBusyId === item.id || (Boolean(profile && isApproved) && !canAfford)}
                        onClick={() => handleRedeem(item)}
                        className="w-full py-2 px-3 rounded-lg text-xs font-bold bg-theme-primary disabled:opacity-45 cursor-pointer"
                      >
                        {redeemBusyId === item.id
                          ? 'Memproses...'
                          : !profile || !isApproved
                          ? 'Masuk untuk Tukar Poin'
                          : canAfford
                          ? 'Tukar Poin Sekarang'
                          : `Butuh ${item.costPoints} Poin`}
                      </button>
                    </div>
                  );
                })}
              </div>

              {myRedemptions.length > 0 && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Riwayat Penukaran Reward Anda ({myRedemptions.length})
                  </p>
                  {myRedemptions.map((r) => (
                    <div
                      key={r.id}
                      className="text-xs flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/70 last:border-0"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {r.rewardTitle}
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        -{r.costPoints} pts · {r.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Full Leaderboard */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-500" />
                <span>Papan Peringkat Komunitas ({leaderboard.length})</span>
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[540px]">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4">Peringkat</th>
                    <th className="py-3 px-4">Anggota</th>
                    <th className="py-3 px-4">Asal / Komunitas</th>
                    <th className="py-3 px-4 text-right">Poin Prediksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {leaderboard.map((entry, idx) => (
                    <tr key={entry.uid}>
                      <td className="py-3 px-4 font-mono text-xs font-bold text-theme-accent tabular-nums">
                        #{idx + 1}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                        {entry.displayName}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400">
                        {entry.department || '-'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-theme-primary tabular-nums">
                        {entry.points}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 10. MENU SARAN KE ADMIN (#6) */}
      {activeTab === 'saran' && (
        <div className="space-y-6 max-w-3xl">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <MessageSquarePlus className="w-6 h-6 text-theme-accent" />
              <span>{portalSettings.saranPageTitle || 'Kirim Saran & Masukan ke Admin'}</span>
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {portalSettings.saranPageSubtitle ||
                'Sampaikan masukan, koreksi data jalur/tukang, atau usulan fitur langsung kepada Administrator portal.'}
            </p>
          </div>

          {!profile || !isApproved ? (
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-4">
              <UserCheck className="w-9 h-9 text-theme-accent mx-auto" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {profile && !isApproved
                  ? `Akun "${profile.displayName}" sedang menunggu ACC Administrator sebelum dapat mengirim saran.`
                  : 'Masuk dengan Nama & Kata Sandi akun Anda untuk mengirim saran dan memantau tanggapan Admin.'}
              </p>
              {!profile ? (
                <button
                  type="button"
                  onClick={onRequestLogin}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-lg bg-theme-primary cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Masuk / Daftar Akun</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Keluar Akun</span>
                </button>
              )}
            </div>
          ) : (
            <>
              <form
                onSubmit={handleSubmitSuggestion}
                className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
              >
                <div>
                  <label htmlFor="suggSubj" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Judul / Topik Saran
                  </label>
                  <input
                    id="suggSubj"
                    type="text"
                    required
                    maxLength={SCHEMA_LIMITS.SUGGESTION_SUBJECT_MAX}
                    value={suggSubject}
                    onChange={(e) => setSuggSubject(e.target.value)}
                    placeholder="Contoh: Tambahan nama tukang Jalur..."
                    className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="suggMsg" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Isi Pesan / Saran Lengkap
                  </label>
                  <textarea
                    id="suggMsg"
                    required
                    rows={4}
                    maxLength={SCHEMA_LIMITS.SUGGESTION_MESSAGE_MAX}
                    value={suggMessage}
                    onChange={(e) => setSuggMessage(e.target.value)}
                    placeholder="Tuliskan saran atau koreksi data secara rinci..."
                    className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                {suggError && (
                  <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-3 rounded-lg">
                    {suggError}
                  </p>
                )}
                {suggSaved && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-lg flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Saran Anda telah dikirim ke kotak masuk Administrator!</span>
                  </p>
                )}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={suggBusy || isSuspended}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-lg bg-theme-primary disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{suggBusy ? 'Mengirim...' : 'Kirim Saran ke Admin'}</span>
                  </button>
                </div>
              </form>

              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Riwayat Saran Anda ({mySuggestions.length})
                </h2>
                {mySuggestions.length === 0 ? (
                  <p className="text-xs text-slate-500">Anda belum pernah mengirim saran.</p>
                ) : (
                  <div className="space-y-3">
                    {mySuggestions.map((s) => (
                      <div
                        key={s.id}
                        className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            {s.subject}
                          </h3>
                          <span
                            className={`text-xs font-bold shrink-0 ${
                              s.status === 'Selesai'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : s.status === 'Dibaca'
                                ? 'text-sky-700 dark:text-sky-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {s.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line">
                          {s.message}
                        </p>
                        <p className="text-[11px] text-slate-400 font-mono">
                          {formatDateTime(s.createdAt)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* 11. ATUR PROFIL PENGGUNA (#1 foto kosong default kecuali diisi admin) */}
      {activeTab === 'profile' && (
        <div className="space-y-6 max-w-3xl">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
              {portalSettings.profilePageTitle || 'Profil Akun Saya'}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {portalSettings.profilePageSubtitle ||
                'Kelola nama tampilan, asal daerah/komunitas, dan kontak Anda. Foto profil diatur secara khusus oleh Administrator.'}
            </p>
          </div>

          {!profile ? (
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-4">
              <Users className="w-9 h-9 text-theme-accent mx-auto" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Silakan masuk menggunakan Nama &amp; Kata Sandi untuk melihat &amp; mengatur profil Anda.
              </p>
              <button
                type="button"
                onClick={onRequestLogin}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-lg bg-theme-primary cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Masuk / Daftar Akun</span>
              </button>
            </div>
          ) : !isApproved ? (
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-xs text-slate-500">Nama Akun</p>
                  <p className="text-base font-bold text-slate-900 dark:text-white">
                    {profile.displayName}
                  </p>
                </div>
                <ApprovalStatusLabel status={profile.approvalStatus} />
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {profile.approvalStatus === 'rejected'
                  ? 'Permintaan persetujuan akun Anda belum disetujui Administrator. Silakan hubungi panitia untuk informasi lanjut.'
                  : 'Akun Anda sudah berhasil didaftarkan dan sedang menunggu persetujuan (ACC) dari Administrator agar dapat mengikuti Tebak Pemenang, mengirim saran, dan mengubah profil.'}
              </p>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Keluar Akun</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
                  {profile.photoURL ? (
                    <img
                      src={profile.photoURL}
                      alt={profile.displayName}
                      className="w-16 h-16 rounded-full object-cover border-2 border-amber-500/60 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-full bg-slate-200 dark:bg-slate-800 border border-dashed border-slate-400 flex items-center justify-center text-xs text-slate-500 shrink-0 text-center p-2">
                      Foto Kosong
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1">
                    <div>
                      <p className="text-xs text-slate-500">
                        {profile.email.endsWith('@akun.pacu') ? 'Metode Masuk' : 'Email Akun'}
                      </p>
                      <p className="mt-0.5 text-sm font-medium text-slate-900 dark:text-white truncate">
                        {profile.email.endsWith('@akun.pacu')
                          ? 'Nama & Kata Sandi'
                          : profile.email}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Peran &amp; Status ACC</p>
                      <div className="mt-0.5 flex items-center gap-2">
                        <UserRoleLabel role={profile.role} />
                        <span>·</span>
                        <ApprovalStatusLabel status={profile.approvalStatus} />
                      </div>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Keaktifan</p>
                      <div className="mt-0.5">
                        <AccountStatusLabel status={profile.status} />
                      </div>
                    </div>
                  </div>
                </div>

                <form onSubmit={handleProfileSave} className="space-y-5">
                  <div>
                    <label htmlFor="profName" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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
                      className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <label htmlFor="profDept" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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
                        className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="profPhone" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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
                        className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>

                  {profError && (
                    <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                      {profError}
                    </p>
                  )}
                  {profSaved && (
                    <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Profil berhasil diperbarui.</span>
                    </p>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={profSubmitting || isSuspended}
                      className="px-5 py-2.5 text-sm font-bold rounded-lg bg-theme-primary disabled:opacity-50 cursor-pointer"
                    >
                      {profSubmitting ? 'Menyimpan...' : 'Simpan Profil'}
                    </button>
                  </div>
                </form>
              </div>

              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-5">
                <div className="flex items-start gap-3">
                  <KeyRound className="w-5 h-5 text-theme-accent shrink-0 mt-0.5" />
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Kata Sandi Login
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      Atur atau perbarui kata sandi yang tersimpan di database untuk masuk menggunakan Nama Pengguna &amp; Kata Sandi.
                    </p>
                  </div>
                </div>

                <form onSubmit={handlePasswordUpdate} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="newLocalPwd" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Kata Sandi Baru
                      </label>
                      <input
                        id="newLocalPwd"
                        type="password"
                        required
                        minLength={profile.role === 'admin' ? 6 : 4}
                        maxLength={72}
                        disabled={isSuspended}
                        placeholder={profile.role === 'admin' ? 'Minimal 6 karakter' : 'Minimal 4 karakter'}
                        value={newPwd}
                        onChange={(e) => setNewPwd(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="confirmLocalPwd" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Ulangi Kata Sandi Baru
                      </label>
                      <input
                        id="confirmLocalPwd"
                        type="password"
                        required
                        minLength={profile.role === 'admin' ? 6 : 4}
                        maxLength={72}
                        disabled={isSuspended}
                        placeholder="Ketik ulang kata sandi"
                        value={confirmPwd}
                        onChange={(e) => setConfirmPwd(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>

                  {pwdError && (
                    <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                      {pwdError}
                    </p>
                  )}
                  {pwdSaved && (
                    <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Kata sandi akun berhasil disimpan.</span>
                    </p>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={pwdBusy || isSuspended}
                      className="px-5 py-2.5 text-sm font-bold rounded-lg bg-theme-primary disabled:opacity-50 cursor-pointer"
                    >
                      {pwdBusy ? 'Menyimpan...' : 'Simpan Kata Sandi'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Article Reader Modal */}
      {activeArticle && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setActiveArticle(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl"
          >
            <div className="relative h-56 bg-slate-900">
              <SafeMediaImage
                src={activeArticle.imageUrl}
                fallbackSrc={DEFAULT_EVENT_IMAGE}
                alt={activeArticle.title}
                variant="event"
              />
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                className="absolute top-3 right-3 p-2 rounded-full bg-black/60 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs font-semibold text-theme-accent">
                {activeArticle.category} · {activeArticle.authorName}
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                {activeArticle.title}
              </h2>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                {activeArticle.content}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Gallery Lightbox */}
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
                alt={lightboxPhoto.caption || 'Foto Jalur'}
                className="max-h-[75vh] w-auto object-contain"
              />
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="absolute top-3 right-3 p-2 rounded-full bg-black/60 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex items-center justify-between text-xs sm:text-sm">
              <span className="font-medium text-slate-900 dark:text-white">
                {lightboxPhoto.caption || 'Dokumentasi Jalur'}
              </span>
              <span className="text-slate-500">{formatDateShort(lightboxPhoto.createdAt)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Floating Non-Blocking Live Racing Popup (#23) */}
      {racingMatches.length > 0 &&
        activeTab !== 'live' &&
        dismissedLiveSignature !== livePopupSignature && (
          <aside
            aria-label="Hilir Sedang Berpacu"
            className="fixed bottom-4 right-4 z-40 w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-white dark:bg-[#0F172A] border-2 border-amber-400 p-4 space-y-3 animate-racing-glow"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-racing-lamp shrink-0" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-red-600 dark:text-amber-300">
                  Sedang Berpacu ({racingMatches.length})
                </span>
              </div>
              <button
                type="button"
                aria-label="Tutup notifikasi sedang berpacu"
                onClick={() => setDismissedLiveSignature(livePopupSignature)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto pr-0.5">
              {racingMatches.slice(0, 2).map((m) => {
                const ev = eventMap.get(m.eventId);
                const kiriFav = isFavorite(m.jalurKiriId);
                const kananFav = isFavorite(m.jalurKananId);
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-2.5 space-y-1.5 ${
                      kiriFav || kananFav
                        ? 'border-amber-500 bg-amber-100/70 dark:bg-amber-950/35'
                        : 'border-amber-200 dark:border-slate-700 bg-amber-50/60 dark:bg-slate-900/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-theme-primary truncate inline-flex items-center gap-1">
                        {(kiriFav || kananFav) && (
                          <Star className="w-3 h-3 text-amber-500 fill-amber-400 shrink-0" />
                        )}
                        <span className="truncate">{ev?.namaIven || 'Iven Pacu'}</span>
                      </span>
                      <span className="font-mono font-bold text-slate-700 dark:text-amber-300 shrink-0">
                        Hilir ke-{m.matchOrder}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-900 dark:text-white">
                      <span className="truncate flex-1">
                        <JalurName name={m.jalurKiriName} />
                      </span>
                      <span className="text-[10px] font-mono text-theme-accent shrink-0">vs</span>
                      <span className="truncate flex-1 text-right">
                        <JalurName name={m.jalurKananName} />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const first = racingMatches[0];
                  const ev = first ? eventMap.get(first.eventId) : undefined;
                  if (ev && first) {
                    openEventWorkspace(ev.id, first.roundNumber, first.id);
                  } else {
                    setActiveTab('live');
                  }
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg bg-theme-primary cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Buka Undian Live</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('live')}
                className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Semua Live
              </button>
            </div>
          </aside>
        )}

      <ShareModal payload={sharePayload} onClose={() => setSharePayload(null)} />
    </div>
  );
}
