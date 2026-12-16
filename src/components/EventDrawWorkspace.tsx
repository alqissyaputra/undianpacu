import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Award,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  Download,
  FileSpreadsheet,
  GripVertical,
  Hash,
  Image as ImageIcon,
  Info,
  Layers,
  LayoutGrid,
  Lock,
  MapPin,
  MessageSquareText,
  Pencil,
  Plus,
  Printer,
  Radio,
  RotateCcw,
  Search,
  Share2,
  Shuffle,
  Stamp,
  Star,
  Swords,
  Table2,
  Trash2,
  Trophy,
  Unlock,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useAuth } from '../context/AuthContext';
import { useFavorites } from '../context/FavoritesContext';
import { useTheme } from '../context/ThemeContext';
import { buildEventSharePayload, buildMatchSharePayload, SharePayload } from '../lib/shareUtils';
import { formatJalurDisplayName } from '../lib/themeUtils';
import {
  adminImportEventDraw,
  adminUpdateEventDetails,
  assignMatchOpponent,
  createManualMatch,
  createNextRound,
  crownEventChampion,
  deletePacuMatch,
  fetchEventDraw,
  fetchPublicEventDraw,
  renamePacuRound,
  setMatchRacing,
  setMatchWinner,
  swapMatchSides,
  updateEventParticipants,
  updateMatchLanes,
  updateMatchNote,
  updateMatchType,
  updateRoundJalurSlots,
} from '../lib/apiService';
import { formatDateTime, formatEventDateRange } from '../lib/format';
import { computeAutoPodiumFromMatches } from '../lib/podiumUtils';
import {
  exportAduanPacuImage,
  exportAduanPacuPdf,
  ImportedDrawRow,
  parseDrawImportText,
  PdfExportScope,
} from '../lib/pdfExport';
import { SCHEMA_LIMITS } from '../lib/validation';
import {
  DEFAULT_PDF_WATERMARK_CONFIG,
  DEFAULT_PORTAL_SETTINGS,
  EventBookingSlot,
  EventGalleryItem,
  getEventPredictionStatus,
  Jalur,
  MatchType,
  PacuEvent,
  PacuMatch,
  PacuRound,
  PdfWatermarkConfig,
  Prediction,
} from '../types/models';
import { ImagePickerField } from './ImagePickerField';
import { JalurName } from './JalurName';
import { DEFAULT_EVENT_IMAGE, DEFAULT_JALUR_IMAGE, SafeMediaImage } from './SafeMediaImage';
import { ShareModal } from './ShareModal';
import { EventStatusLabel } from './StatusText';
import { WatermarkSettingsModal } from './WatermarkSettingsModal';

export type EventWorkspaceTab =
  | 'info'
  | 'peserta'
  | 'undian'
  | 'statistik'
  | 'prestasi'
  | 'cetak';

type DrawTableSize = 'kecil' | 'sedang' | 'besar';
const DRAW_TABLE_SIZE_STORAGE_KEY = 'undian_pacu_draw_table_size';
const DRAW_SHOW_PREDICT_STORAGE_KEY = 'undian_pacu_show_table_predict';

interface EventDrawWorkspaceProps {
  event: PacuEvent;
  allJalur: Jalur[];
  isAdminMode: boolean;
  onBack: () => void;
  initialRoundNumber?: number | null;
  initialSubTab?: EventWorkspaceTab;
  highlightedMatchId?: string | null;
  h2hPair?: [string, string] | null;
  onInspectHeadToHead?: (jalurAId: string, jalurBId: string) => void;
  onOpenJalurProfile?: (jalurId: string) => void;
  onEditEvent?: () => void;
  onManageChampions?: () => void;
  myPredictions?: Prediction[];
  canPredict?: boolean;
  predBusyMatchId?: string | null;
  onPredictMatch?: (eventId: string, matchId: string, predictedJalurId: string) => void;
  onEventUpdated?: () => void;
}

function toDateTimeLocalInput(ms?: number | null): string {
  if (!ms || !Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EventDrawWorkspace({
  event,
  allJalur,
  isAdminMode,
  onBack,
  initialRoundNumber,
  initialSubTab,
  highlightedMatchId,
  h2hPair,
  onInspectHeadToHead,
  onOpenJalurProfile,
  onEditEvent,
  onManageChampions,
  myPredictions,
  canPredict,
  predBusyMatchId,
  onPredictMatch,
  onEventUpdated,
}: EventDrawWorkspaceProps) {
  const { user, authReady, isApproved, syncVersion, publicPortal } = useAuth();
  const { jalurUseAlphabetOnly, jalurTextTransform } = useTheme();
  const { favoriteIds, isFavorite, toggleFavorite } = useFavorites();
  const formatJalurText = (rawName: string) =>
    formatJalurDisplayName(rawName, jalurUseAlphabetOnly, jalurTextTransform);
  const portalSettings = publicPortal?.portalSettings || DEFAULT_PORTAL_SETTINGS;
  const uid = user?.uid;

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [predClosedDraft, setPredClosedDraft] = useState<boolean>(
    Boolean(event.predictionsClosed)
  );
  const [predCloseAtDraft, setPredCloseAtDraft] = useState<string>(() =>
    toDateTimeLocalInput(event.predictionsCloseAt)
  );
  const [savingPredControl, setSavingPredControl] = useState(false);

  const [rounds, setRounds] = useState<PacuRound[]>([]);
  const [matches, setMatches] = useState<PacuMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const loadedEventRef = useRef<string | null>(null);
  const [subTab, setSubTab] = useState<EventWorkspaceTab>(initialSubTab || 'undian');
  const [selectedRoundNum, setSelectedRoundNum] = useState<number>(
    initialRoundNumber || event.currentRound || 1
  );

  // Edit Round (Hari ke, Putaran ke, Nama Putaran)
  const [editingRoundId, setEditingRoundId] = useState<string | null>(null);
  const [roundDayDraft, setRoundDayDraft] = useState('1');
  const [roundNumberDraft, setRoundNumberDraft] = useState('1');
  const [roundNameDraft, setRoundNameDraft] = useState('');
  const [roundError, setRoundError] = useState<string | null>(null);

  // Add Round Modal
  const [addRoundModalOpen, setAddRoundModalOpen] = useState(false);
  const [newRoundDay, setNewRoundDay] = useState('1');
  const [newRoundNum, setNewRoundNum] = useState('2');
  const [newRoundName, setNewRoundName] = useState('');
  const [addRoundError, setAddRoundError] = useState<string | null>(null);

  // Participant, Estimated Count & Booking Slots (Admin)
  const [selectedParticipantIds, setSelectedParticipantIds] = useState<string[]>(
    event.participantIds || []
  );
  const [participantSearch, setParticipantSearch] = useState('');
  const [savingParticipants, setSavingParticipants] = useState(false);
  const [participantsSavedMsg, setParticipantsSavedMsg] = useState(false);
  const [estimatedDraft, setEstimatedDraft] = useState(
    String(event.estimatedJalurCount || event.participantIds?.length || 16)
  );
  const [bookingSlotsDraft, setBookingSlotsDraft] = useState<EventBookingSlot[]>(
    event.bookingSlots || []
  );
  const [newBookingLabel, setNewBookingLabel] = useState('');
  const [newBookingNote, setNewBookingNote] = useState('');

  // Event Gallery & Description (Info Event Tab)
  const [eventGalleryDraft, setEventGalleryDraft] = useState<EventGalleryItem[]>(
    event.eventGallery || []
  );
  const [newGalleryUrl, setNewGalleryUrl] = useState('');
  const [newGalleryCaption, setNewGalleryCaption] = useState('');
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsMsg, setDetailsMsg] = useState<string | null>(null);
  const [galleryLightbox, setGalleryLightbox] = useState<EventGalleryItem | null>(null);

  // Draw / action busy & error state
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Aduan Pacu View Mode, Table Size, Search, PDF/PNG Export & Import Draw
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [drawTableSize, setDrawTableSize] = useState<DrawTableSize>(() => {
    try {
      const saved = window.localStorage.getItem(DRAW_TABLE_SIZE_STORAGE_KEY);
      if (saved === 'kecil' || saved === 'sedang' || saved === 'besar') {
        return saved;
      }
      if (typeof window !== 'undefined' && window.innerWidth < 640) {
        return 'kecil';
      }
    } catch {
      // Ignore storage access failure
    }
    return 'sedang';
  });
  const [drawSearchQuery, setDrawSearchQuery] = useState('');
  const [onlyFavoriteMatches, setOnlyFavoriteMatches] = useState(false);
  const [sharePayload, setSharePayload] = useState<SharePayload | null>(null);
  const [showTablePredict, setShowTablePredict] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(DRAW_SHOW_PREDICT_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const drawSearchInputRef = useRef<HTMLInputElement | null>(null);
  const drawResultsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAW_TABLE_SIZE_STORAGE_KEY, drawTableSize);
    } catch {
      // Ignore storage write failure
    }
  }, [drawTableSize]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAW_SHOW_PREDICT_STORAGE_KEY, String(showTablePredict));
    } catch {
      // Ignore storage write failure
    }
  }, [showTablePredict]);

  const [pdfScopeValue, setPdfScopeValue] = useState<string>('round');
  const [showPrevRoundWinners, setShowPrevRoundWinners] = useState(false);
  const [watermarkConfig, setWatermarkConfig] = useState<PdfWatermarkConfig>(
    DEFAULT_PDF_WATERMARK_CONFIG
  );
  const [watermarkModalOpen, setWatermarkModalOpen] = useState(false);

  // Drag & Drop + Multi-checkbox Pool Assignment (#16)
  const [draggedJalurId, setDraggedJalurId] = useState<string | null>(null);
  const [checkedPoolIds, setCheckedPoolIds] = useState<string[]>([]);
  const [poolSearch, setPoolSearch] = useState('');
  const [showPoolPanel, setShowPoolPanel] = useState(true);

  // Import Hasil Undian (#21)
  const [importText, setImportText] = useState('');
  const [parsedImportRows, setParsedImportRows] = useState<ImportedDrawRow[]>([]);
  const [importingDraw, setImportingDraw] = useState(false);

  // Jumlah Jalur & Auto Hilir Slots Modal
  const [slotsModalOpen, setSlotsModalOpen] = useState(false);
  const [slotsJalurCount, setSlotsJalurCount] = useState('8');

  // Edit Match Lanes Modal
  const [editMatchTarget, setEditMatchTarget] = useState<PacuMatch | null>(null);
  const [editMatchFocusSide, setEditMatchFocusSide] = useState<'kiri' | 'kanan'>('kiri');
  const [editMatchOrder, setEditMatchOrder] = useState('1');
  const [editKiriId, setEditKiriId] = useState('');
  const [editKananChoice, setEditKananChoice] = useState('');
  const [editKiriSearch, setEditKiriSearch] = useState('');
  const [editKananSearch, setEditKananSearch] = useState('');

  // Manual Match Modal
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualMatchOrder, setManualMatchOrder] = useState('1');
  const [manualKiriId, setManualKiriId] = useState('');
  const [manualKananChoice, setManualKananChoice] = useState('');
  const [manualKiriSearch, setManualKiriSearch] = useState('');
  const [manualKananSearch, setManualKananSearch] = useState('');
  const [manualMatchType, setManualMatchType] = useState<MatchType>('regular');
  const [manualNote, setManualNote] = useState('');

  // Assign Opponent Modal
  const [assignTargetMatch, setAssignTargetMatch] = useState<PacuMatch | null>(null);
  const [assignKananId, setAssignKananId] = useState('');
  const [assignKananSearch, setAssignKananSearch] = useState('');

  // Inline match note editor
  const [editingNoteMatchId, setEditingNoteMatchId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  useEffect(() => {
    setSelectedParticipantIds(event.participantIds || []);
    setEstimatedDraft(String(event.estimatedJalurCount || event.participantIds?.length || 16));
    setBookingSlotsDraft(event.bookingSlots || []);
    setEventGalleryDraft(event.eventGallery || []);
    setPredClosedDraft(Boolean(event.predictionsClosed));
    setPredCloseAtDraft(toDateTimeLocalInput(event.predictionsCloseAt));
  }, [
    event.id,
    event.participantIds,
    event.estimatedJalurCount,
    event.bookingSlots,
    event.eventGallery,
    event.predictionsClosed,
    event.predictionsCloseAt,
  ]);

  useEffect(() => {
    if (!event.predictionsCloseAt) return;
    const timer = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [event.predictionsCloseAt]);

  const effectiveCloseAtMs = useMemo(() => {
    const clean = predCloseAtDraft.trim();
    if (!clean) return null;
    const parsed = Date.parse(clean);
    return Number.isFinite(parsed) ? parsed : null;
  }, [predCloseAtDraft]);

  const predStatus = useMemo(
    () =>
      getEventPredictionStatus(
        {
          ...event,
          predictionsClosed: predClosedDraft,
          predictionsCloseAt: effectiveCloseAtMs,
        },
        nowMs
      ),
    [event, predClosedDraft, effectiveCloseAtMs, nowMs]
  );

  const myPredByMatchId = useMemo(() => {
    const map = new Map<string, Prediction>();
    (myPredictions || []).forEach((p) => map.set(p.matchId, p));
    return map;
  }, [myPredictions]);

  useEffect(() => {
    if (initialRoundNumber && initialRoundNumber >= 1) {
      setSubTab('undian');
      setSelectedRoundNum(initialRoundNumber);
    }
  }, [initialRoundNumber, event.id]);

  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    if (loadedEventRef.current !== event.id) {
      setLoading(true);
    }

    const loader =
      user && isApproved
        ? fetchEventDraw(event.id)
        : fetchPublicEventDraw(event.id);

    loader
      .then((res) => {
        if (cancelled) return;
        loadedEventRef.current = event.id;
        setRounds(res.rounds);
        setMatches(res.matches);
        if (res.pdfWatermarkConfig) {
          setWatermarkConfig(res.pdfWatermarkConfig);
        }
        if (res.rounds.length > 0) {
          setSelectedRoundNum((prev) => {
            if (initialRoundNumber && res.rounds.some((r) => r.roundNumber === initialRoundNumber)) {
              return initialRoundNumber;
            }
            return res.rounds.some((r) => r.roundNumber === prev)
              ? prev
              : res.rounds[res.rounds.length - 1].roundNumber;
          });
        }
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, isApproved, event.id, syncVersion, initialRoundNumber]);

  const jalurById = useMemo(() => new Map(allJalur.map((j) => [j.id, j])), [allJalur]);

  const participatingJalur = useMemo(() => {
    const idSet = new Set(event.participantIds || []);
    return allJalur.filter((j) => idSet.has(j.id));
  }, [allJalur, event.participantIds]);

  const currentRoundObj = useMemo(
    () => rounds.find((r) => r.roundNumber === selectedRoundNum),
    [rounds, selectedRoundNum]
  );

  const currentRoundMatches = useMemo(
    () =>
      matches
        .filter((m) => m.roundNumber === selectedRoundNum)
        .sort((a, b) => a.matchOrder - b.matchOrder),
    [matches, selectedRoundNum]
  );

  useEffect(() => {
    if (!highlightedMatchId || loading || subTab !== 'undian') return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`draw-match-${highlightedMatchId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [highlightedMatchId, loading, subTab, selectedRoundNum]);

  const filteredRoundMatches = useMemo(() => {
    const raw = drawSearchQuery.trim().toLowerCase();
    const hilirToken = raw.replace(/^(hilir\s*(ke)?\s*#?|#)/i, '').trim();
    const isNumericQuery = hilirToken.length > 0 && /^\d+$/.test(hilirToken);

    return currentRoundMatches.filter((m) => {
      if (
        onlyFavoriteMatches &&
        !isFavorite(m.jalurKiriId) &&
        !isFavorite(m.jalurKananId)
      ) {
        return false;
      }
      if (!raw) return true;
      if (isNumericQuery) {
        const orderStr = String(m.matchOrder);
        if (orderStr === hilirToken || orderStr.includes(hilirToken)) {
          return true;
        }
      }
      if (m.isBay && raw.includes('bay')) {
        return true;
      }
      const candidates = [
        m.jalurKiriName,
        m.jalurKiriName
          ? formatJalurDisplayName(m.jalurKiriName, jalurUseAlphabetOnly, jalurTextTransform)
          : '',
        m.jalurKananName,
        m.jalurKananName
          ? formatJalurDisplayName(m.jalurKananName, jalurUseAlphabetOnly, jalurTextTransform)
          : '',
        m.winnerJalurName,
        m.winnerJalurName
          ? formatJalurDisplayName(m.winnerJalurName, jalurUseAlphabetOnly, jalurTextTransform)
          : '',
        m.jalurKiriAsal,
        m.jalurKananAsal,
        m.keterangan,
      ];
      return candidates.some((field) => Boolean(field && field.toLowerCase().includes(raw)));
    });
  }, [
    currentRoundMatches,
    onlyFavoriteMatches,
    isFavorite,
    drawSearchQuery,
    jalurUseAlphabetOnly,
    jalurTextTransform,
  ]);

  const availableDays = useMemo(() => {
    const days = new Set<number>();
    rounds.forEach((r) => days.add(r.dayNumber || 1));
    return Array.from(days).sort((a, b) => a - b);
  }, [rounds]);

  // H2H meeting detection
  const h2hMeetingsInEvent = useMemo(() => {
    if (!h2hPair || !h2hPair[0] || !h2hPair[1]) return [];
    const [aId, bId] = h2hPair;
    return matches.filter(
      (m) =>
        (m.jalurKiriId === aId && m.jalurKananId === bId) ||
        (m.jalurKiriId === bId && m.jalurKananId === aId)
    );
  }, [h2hPair, matches]);

  const roundWinners = useMemo(() => {
    if (currentRoundMatches.length === 0) return [];
    const allResolved = currentRoundMatches.every((m) => m.winnerSide !== 'none');
    if (!allResolved) return [];
    const winnerIds = currentRoundMatches.map((m) => m.winnerJalurId).filter(Boolean);
    return winnerIds.map((id) => jalurById.get(id)).filter((j): j is Jalur => Boolean(j));
  }, [currentRoundMatches, jalurById]);

  const existingNextRound = useMemo(
    () => rounds.find((r) => r.roundNumber === selectedRoundNum + 1),
    [rounds, selectedRoundNum]
  );

  const maxRoundNum = useMemo(
    () => (rounds.length > 0 ? Math.max(...rounds.map((r) => r.roundNumber)) : 1),
    [rounds]
  );

  const scheduledJalurIdsInRound = useMemo(() => {
    const ids = new Set<string>();
    currentRoundMatches.forEach((m) => {
      if (m.jalurKiriId) ids.add(m.jalurKiriId);
      if (m.jalurKananId) ids.add(m.jalurKananId);
    });
    return ids;
  }, [currentRoundMatches]);

  const waitingSoloJalurIdsInRound = useMemo(() => {
    const ids = new Set<string>();
    currentRoundMatches.forEach((m) => {
      if (!m.isBay && !m.jalurKananId && m.jalurKiriId) {
        ids.add(m.jalurKiriId);
      }
    });
    return ids;
  }, [currentRoundMatches]);

  const previousRoundWinnerDetails = useMemo(() => {
    if (selectedRoundNum <= 1) return [];
    const prevMatches = matches
      .filter(
        (m) =>
          m.roundNumber === selectedRoundNum - 1 &&
          m.winnerSide !== 'none' &&
          Boolean(m.winnerJalurId)
      )
      .sort((a, b) => a.matchOrder - b.matchOrder);
    const seen = new Set<string>();
    const list: {
      jalur: Jalur;
      sourceMatchOrder: number;
      isBay: boolean;
      scheduledMatchOrder: number | null;
    }[] = [];
    for (const pm of prevMatches) {
      if (seen.has(pm.winnerJalurId)) continue;
      const jalur = jalurById.get(pm.winnerJalurId);
      if (!jalur) continue;
      seen.add(pm.winnerJalurId);
      const currentMatch = currentRoundMatches.find(
        (cm) => cm.jalurKiriId === jalur.id || cm.jalurKananId === jalur.id
      );
      list.push({
        jalur,
        sourceMatchOrder: pm.matchOrder,
        isBay: pm.isBay,
        scheduledMatchOrder: currentMatch ? currentMatch.matchOrder : null,
      });
    }
    return list;
  }, [selectedRoundNum, matches, jalurById, currentRoundMatches]);

  const previousRoundWinners = useMemo(() => {
    if (selectedRoundNum <= 1) return participatingJalur;
    return previousRoundWinnerDetails.map((item) => item.jalur);
  }, [selectedRoundNum, participatingJalur, previousRoundWinnerDetails]);

  // #16: Restrict Draw Pool strictly to registered Jalur (Round 1) or previous-round winners (Round 2+)
  const eligiblePoolForRound = useMemo(() => {
    if (selectedRoundNum > 1) {
      return previousRoundWinners;
    }
    return participatingJalur;
  }, [selectedRoundNum, previousRoundWinners, participatingJalur]);

  const availablePoolToDraw = useMemo(() => {
    const q = poolSearch.trim().toLowerCase();
    return eligiblePoolForRound.filter((j) => {
      if (scheduledJalurIdsInRound.has(j.id)) return false;
      if (!q) return true;
      return (
        j.namaJalur.toLowerCase().includes(q) ||
        j.desaAsal.toLowerCase().includes(q) ||
        j.kecamatanAsal.toLowerCase().includes(q)
      );
    });
  }, [eligiblePoolForRound, scheduledJalurIdsInRound, poolSearch]);

  const primaryModalPool = useMemo(() => {
    if (selectedRoundNum > 1 && previousRoundWinners.length > 0) {
      return previousRoundWinners;
    }
    return participatingJalur.length > 0 ? participatingJalur : allJalur;
  }, [selectedRoundNum, previousRoundWinners, participatingJalur, allJalur]);

  const secondaryModalPool = useMemo(() => {
    const base = participatingJalur.length > 0 ? participatingJalur : allJalur;
    if (selectedRoundNum <= 1 || previousRoundWinners.length === 0) return [];
    const primaryIds = new Set(previousRoundWinners.map((j) => j.id));
    return base.filter((j) => !primaryIds.has(j.id));
  }, [selectedRoundNum, previousRoundWinners, participatingJalur, allJalur]);

  // #16: Detect Final Segitiga & BAY Runner-up Playoff (Perebutan Juara 2)
  const finalSegitigaPlayoffCandidate = useMemo(() => {
    if (selectedRoundNum < 2) return null;
    const prevMatches = matches.filter((m) => m.roundNumber === selectedRoundNum - 1);
    const prevRacing = prevMatches.find(
      (m) => !m.isBay && (m.winnerSide === 'kiri' || m.winnerSide === 'kanan')
    );
    const prevBay = prevMatches.find((m) => m.isBay && Boolean(m.jalurKiriId));
    const isPrevTriFinal =
      prevMatches.length === 2 && Boolean(prevRacing) && Boolean(prevBay);
    if (!isPrevTriFinal || !prevRacing || !prevBay) return null;

    // In current round: look for a decided final match where the BAY team lost
    const decidedFinal = currentRoundMatches.find(
      (m) =>
        !m.isBay &&
        m.matchType !== 'perebutan_juara_2' &&
        (m.winnerSide === 'kiri' || m.winnerSide === 'kanan')
    );
    if (!decidedFinal) return null;

    const alreadyCreated = currentRoundMatches.some(
      (m) => m.matchType === 'perebutan_juara_2'
    );
    if (alreadyCreated) return null;

    const finalLoserId =
      decidedFinal.winnerSide === 'kiri' ? decidedFinal.jalurKananId : decidedFinal.jalurKiriId;
    const bayTeamId = prevBay.jalurKiriId;
    if (finalLoserId !== bayTeamId) return null;

    const triLoserId =
      prevRacing.winnerSide === 'kiri' ? prevRacing.jalurKananId : prevRacing.jalurKiriId;
    if (!triLoserId || triLoserId === finalLoserId) return null;

    return {
      bayTeam: jalurById.get(finalLoserId) || null,
      triLoser: jalurById.get(triLoserId) || null,
    };
  }, [selectedRoundNum, matches, currentRoundMatches, jalurById]);

  // Semifinal (4 Jalur) -> Auto-create Perebutan Juara 3 & 4 + Final fallback check
  const semifinalFollowupCandidate = useMemo(() => {
    const mainMatches = currentRoundMatches.filter(
      (m) =>
        !m.isBay &&
        m.matchType !== 'perebutan_juara_2' &&
        m.matchType !== 'perebutan_juara_3_4' &&
        m.matchType !== 'perebutan_juara_3_4_cabut_undi'
    );
    if (mainMatches.length !== 2) return null;
    const allDecided = mainMatches.every(
      (m) =>
        (m.winnerSide === 'kiri' || m.winnerSide === 'kanan') &&
        Boolean(m.jalurKiriId) &&
        Boolean(m.jalurKananId)
    );
    if (!allDecided) return null;

    const nextMatches = matches.filter((m) => m.roundNumber === selectedRoundNum + 1);
    const hasThirdPlace = nextMatches.some(
      (m) =>
        m.matchType === 'perebutan_juara_3_4' ||
        m.matchType === 'perebutan_juara_3_4_cabut_undi'
    );
    if (hasThirdPlace) return null;

    const winners = mainMatches
      .map((m) => (m.winnerSide === 'kiri' ? m.jalurKiriId : m.jalurKananId))
      .filter(Boolean);
    const losers = mainMatches
      .map((m) => (m.winnerSide === 'kiri' ? m.jalurKananId : m.jalurKiriId))
      .filter(Boolean);
    if (winners.length !== 2 || losers.length !== 2) return null;

    return {
      winnerA: jalurById.get(winners[0]) || null,
      winnerB: jalurById.get(winners[1]) || null,
      loserA: jalurById.get(losers[0]) || null,
      loserB: jalurById.get(losers[1]) || null,
    };
  }, [currentRoundMatches, matches, selectedRoundNum, jalurById]);

  const isFinalSegitigaRound = useMemo(() => {
    if (eligiblePoolForRound.length === 3 || currentRoundObj?.targetJalurCount === 3) return true;
    const name = (currentRoundObj?.roundName || '').toLowerCase();
    return name.includes('segitiga');
  }, [eligiblePoolForRound.length, currentRoundObj]);

  const isSemifinalRound = useMemo(() => {
    if (isFinalSegitigaRound) return false;
    if (eligiblePoolForRound.length === 4 || currentRoundObj?.targetJalurCount === 4) return true;
    const name = (currentRoundObj?.roundName || '').toLowerCase();
    return name.includes('semifinal');
  }, [isFinalSegitigaRound, eligiblePoolForRound.length, currentRoundObj]);

  // Lane Statistics ("Statistik Jalan" tab #19) — excludes draw-only Perebutan Juara 3 & 4
  const laneStats = useMemo(() => {
    const isCabutUndiOnly = (m: PacuMatch) => m.matchType === 'perebutan_juara_3_4_cabut_undi';
    const decided = matches.filter(
      (m) =>
        !m.isBay &&
        !isCabutUndiOnly(m) &&
        (m.winnerSide === 'kiri' || m.winnerSide === 'kanan')
    );
    const kiriWins = decided.filter((m) => m.winnerSide === 'kiri').length;
    const kananWins = decided.filter((m) => m.winnerSide === 'kanan').length;
    const totalDecided = decided.length;
    const bayCount = matches.filter((m) => m.isBay).length;
    const pendingCount = matches.filter(
      (m) => !m.isBay && !isCabutUndiOnly(m) && m.winnerSide === 'none'
    ).length;

    const byRound = rounds.map((r) => {
      const rm = matches.filter((m) => m.roundNumber === r.roundNumber);
      const rDecided = rm.filter(
        (m) =>
          !m.isBay &&
          !isCabutUndiOnly(m) &&
          (m.winnerSide === 'kiri' || m.winnerSide === 'kanan')
      );
      return {
        round: r,
        total: rm.length,
        kiri: rDecided.filter((m) => m.winnerSide === 'kiri').length,
        kanan: rDecided.filter((m) => m.winnerSide === 'kanan').length,
        bay: rm.filter((m) => m.isBay).length,
      };
    });

    return {
      kiriWins,
      kananWins,
      totalDecided,
      kiriPct: totalDecided > 0 ? Math.round((kiriWins / totalDecided) * 100) : 0,
      kananPct: totalDecided > 0 ? Math.round((kananWins / totalDecided) * 100) : 0,
      bayCount,
      pendingCount,
      byRound,
    };
  }, [matches, rounds]);

  // Ranked Champions list ("Prestasi" tab #19 & auto podium from final match winners)
  const autoPodium = useMemo(
    () => computeAutoPodiumFromMatches(matches, event.champions || []),
    [matches, event.champions]
  );

  const rankedChampions = useMemo(() => {
    if (event.champions && event.champions.length > 0) {
      return [...event.champions].sort((a, b) => a.rank - b.rank);
    }
    if (autoPodium.isFinalConcluded && autoPodium.podium.length > 0) {
      return autoPodium.podium;
    }
    if (event.championJalurId) {
      return [
        {
          rank: 1,
          jalurId: event.championJalurId,
          jalurName: event.championJalurName,
          hadiah: 'Juara I',
        },
      ];
    }
    return [];
  }, [event.champions, autoPodium, event.championJalurId, event.championJalurName]);

  const filteredMasterJalur = useMemo(() => {
    const q = participantSearch.trim().toLowerCase();
    if (!q) return allJalur;
    return allJalur.filter(
      (j) =>
        j.namaJalur.toLowerCase().includes(q) ||
        j.desaAsal.toLowerCase().includes(q) ||
        j.kecamatanAsal.toLowerCase().includes(q) ||
        (j.kabupatenAsal || '').toLowerCase().includes(q)
    );
  }, [allJalur, participantSearch]);

  // --- Handlers ---

  const handleToggleParticipant = (jalurId: string) => {
    setParticipantsSavedMsg(false);
    setSelectedParticipantIds((prev) =>
      prev.includes(jalurId) ? prev.filter((id) => id !== jalurId) : [...prev, jalurId]
    );
  };

  const handleSaveParticipantsAndBooking = async () => {
    if (!uid) return;
    setSavingParticipants(true);
    setParticipantsSavedMsg(false);
    setActionError(null);
    try {
      await updateEventParticipants(event.id, selectedParticipantIds);
      const est = Number(estimatedDraft);
      await adminUpdateEventDetails(event.id, {
        estimatedJalurCount: Number.isFinite(est) && est >= 0 ? est : selectedParticipantIds.length,
        bookingSlots: bookingSlotsDraft,
      });
      setParticipantsSavedMsg(true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menyimpan peserta & booking.');
    } finally {
      setSavingParticipants(false);
    }
  };

  const handleAddBookingSlot = () => {
    if (!newBookingLabel.trim()) return;
    setBookingSlotsDraft((prev) => [
      ...prev,
      {
        id: `bk_${Date.now()}`,
        label: newBookingLabel.trim(),
        catatan: newBookingNote.trim(),
      },
    ]);
    setNewBookingLabel('');
    setNewBookingNote('');
  };

  const handleSaveEventGallery = async (nextGallery: EventGalleryItem[]) => {
    setSavingDetails(true);
    setDetailsMsg(null);
    try {
      await adminUpdateEventDetails(event.id, { eventGallery: nextGallery });
      setEventGalleryDraft(nextGallery);
      setDetailsMsg('Galeri iven berhasil diperbarui.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal memperbarui galeri iven.');
    } finally {
      setSavingDetails(false);
    }
  };

  const handleSavePredictionControl = async (
    nextClosed: boolean,
    nextCloseAtStr: string
  ) => {
    setSavingPredControl(true);
    setActionError(null);
    setActionNotice(null);
    const parsedCloseAt = nextCloseAtStr.trim() ? Date.parse(nextCloseAtStr.trim()) : null;
    const closeAtMs =
      parsedCloseAt !== null && Number.isFinite(parsedCloseAt) ? parsedCloseAt : null;
    try {
      await adminUpdateEventDetails(event.id, {
        predictionsClosed: nextClosed,
        predictionsCloseAt: closeAtMs,
      });
      setPredClosedDraft(nextClosed);
      setPredCloseAtDraft(toDateTimeLocalInput(closeAtMs));
      setActionNotice(
        nextClosed
          ? 'Tebak pemenang untuk iven ini berhasil ditutup.'
          : closeAtMs
          ? `Jadwal tutup otomatis tebakan disimpan (${formatDateTime(closeAtMs)}).`
          : 'Tebak pemenang untuk iven ini dalam keadaan terbuka.'
      );
      onEventUpdated?.();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Gagal menyimpan kontrol tebak pemenang.'
      );
    } finally {
      setSavingPredControl(false);
    }
  };

  const handleCreateNextRound = async () => {
    if (!uid) return;
    const nextNum = selectedRoundNum + 1;
    if (existingNextRound) {
      setSelectedRoundNum(nextNum);
      return;
    }

    const defaultNextName =
      roundWinners.length === 2
        ? semifinalFollowupCandidate
          ? 'Final & Juara 3-4'
          : 'Putaran Final'
        : roundWinners.length === 3
        ? 'Final Segitiga'
        : roundWinners.length === 4
        ? 'Semifinal'
        : `Putaran ${nextNum}`;
    const defaultDay = currentRoundObj?.dayNumber || 1;

    setBusyAction(true);
    setActionError(null);
    try {
      const newRoundId = await createNextRound(event.id, nextNum, defaultNextName, defaultDay);
      if (roundWinners.length === 3 && newRoundId) {
        await updateRoundJalurSlots(newRoundId, 3);
        setActionNotice('Putaran Final Segitiga (2 Berlawan + 1 BAY) berhasil disiapkan.');
      } else if (semifinalFollowupCandidate?.loserA && semifinalFollowupCandidate?.loserB && newRoundId) {
        await createManualMatch({
          eventId: event.id,
          roundId: newRoundId,
          roundNumber: nextNum,
          matchOrder: 1,
          kiriId: semifinalFollowupCandidate.loserA.id,
          kananId: semifinalFollowupCandidate.loserB.id,
          isBay: false,
          matchType: 'perebutan_juara_3_4',
          keterangan: 'Perebutan Juara 3 & 4 (Kalah Semifinal)',
        });
        if (semifinalFollowupCandidate.winnerA && semifinalFollowupCandidate.winnerB) {
          await createManualMatch({
            eventId: event.id,
            roundId: newRoundId,
            roundNumber: nextNum,
            matchOrder: 2,
            kiriId: semifinalFollowupCandidate.winnerA.id,
            kananId: semifinalFollowupCandidate.winnerB.id,
            isBay: false,
            matchType: 'regular',
            keterangan: 'Final Juara 1 & 2',
          });
        }
        setActionNotice('Hilir Perebutan Juara 3 & 4 serta Final otomatis dibuat.');
      }
      setSelectedRoundNum(nextNum);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal membuat putaran berikutnya.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleGenerateSemifinalFollowup = async () => {
    if (
      !semifinalFollowupCandidate?.loserA ||
      !semifinalFollowupCandidate?.loserB ||
      !semifinalFollowupCandidate?.winnerA ||
      !semifinalFollowupCandidate?.winnerB
    ) {
      return;
    }
    setBusyAction(true);
    setActionError(null);
    try {
      const nextNum = selectedRoundNum + 1;
      let targetRoundId = existingNextRound?.id || '';
      if (!targetRoundId) {
        targetRoundId = await createNextRound(
          event.id,
          nextNum,
          'Final & Juara 3-4',
          currentRoundObj?.dayNumber || 1
        );
      }
      const nextMatches = matches.filter((m) => m.roundNumber === nextNum);
      let nextOrder =
        nextMatches.length > 0 ? Math.max(...nextMatches.map((m) => m.matchOrder)) + 1 : 1;

      await createManualMatch({
        eventId: event.id,
        roundId: targetRoundId,
        roundNumber: nextNum,
        matchOrder: nextOrder,
        kiriId: semifinalFollowupCandidate.loserA.id,
        kananId: semifinalFollowupCandidate.loserB.id,
        isBay: false,
        matchType: 'perebutan_juara_3_4',
        keterangan: 'Perebutan Juara 3 & 4 (Kalah Semifinal)',
      });
      nextOrder += 1;

      const alreadyHasMainFinal = nextMatches.some(
        (m) =>
          !m.isBay &&
          m.matchType !== 'perebutan_juara_3_4' &&
          m.matchType !== 'perebutan_juara_3_4_cabut_undi' &&
          ((m.jalurKiriId === semifinalFollowupCandidate.winnerA?.id &&
            m.jalurKananId === semifinalFollowupCandidate.winnerB?.id) ||
            (m.jalurKiriId === semifinalFollowupCandidate.winnerB?.id &&
              m.jalurKananId === semifinalFollowupCandidate.winnerA?.id))
      );
      if (!alreadyHasMainFinal) {
        await createManualMatch({
          eventId: event.id,
          roundId: targetRoundId,
          roundNumber: nextNum,
          matchOrder: nextOrder,
          kiriId: semifinalFollowupCandidate.winnerA.id,
          kananId: semifinalFollowupCandidate.winnerB.id,
          isBay: false,
          matchType: 'regular',
          keterangan: 'Final Juara 1 & 2',
        });
      }
      setSelectedRoundNum(nextNum);
      setActionNotice('Hilir Perebutan Juara 3 & 4 serta Final berhasil dibuat.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal membuat hilir Perebutan Juara 3 & 4.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleCabutUndi = async (match: PacuMatch) => {
    const nextType: MatchType =
      match.matchType === 'perebutan_juara_3_4_cabut_undi'
        ? 'perebutan_juara_3_4'
        : 'perebutan_juara_3_4_cabut_undi';
    setBusyAction(true);
    setActionError(null);
    try {
      await updateMatchType(match.id, nextType);
      setActionNotice(
        nextType === 'perebutan_juara_3_4_cabut_undi'
          ? `Hilir #${match.matchOrder} ditandai Tidak Hilir (Hanya Cabut Undi).`
          : `Hilir #${match.matchOrder} dikembalikan ke mode Pacu Hilir Juara 3 & 4.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal mengubah mode cabut undi.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleAcakCabutUndi = async (match: PacuMatch) => {
    if (!match.jalurKiriId || !match.jalurKananId) return;
    const chosenSide: 'kiri' | 'kanan' = Math.random() < 0.5 ? 'kiri' : 'kanan';
    const winnerName = chosenSide === 'kiri' ? match.jalurKiriName : match.jalurKananName;
    await handleSetWinner(match.id, chosenSide);
    setActionNotice(`Hasil Cabut Undi Hilir #${match.matchOrder}: ${winnerName} meraih Juara 3.`);
  };

  const handleGeneratePerebutanJuara2 = async () => {
    if (!currentRoundObj || !finalSegitigaPlayoffCandidate?.bayTeam || !finalSegitigaPlayoffCandidate?.triLoser) {
      return;
    }
    setBusyAction(true);
    setActionError(null);
    try {
      const nextOrder =
        (currentRoundMatches.length > 0
          ? Math.max(...currentRoundMatches.map((m) => m.matchOrder))
          : 0) + 1;
      await createManualMatch({
        eventId: event.id,
        roundId: currentRoundObj.id,
        roundNumber: selectedRoundNum,
        matchOrder: nextOrder,
        kiriId: finalSegitigaPlayoffCandidate.bayTeam.id,
        kananId: finalSegitigaPlayoffCandidate.triLoser.id,
        isBay: false,
        matchType: 'perebutan_juara_2',
        keterangan: 'Perebutan Juara 2 (Tim BAY Kalah Final vs Kalah Final Segitiga)',
      });
      setActionNotice('Hilir Perebutan Juara 2 berhasil dibuat otomatis.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal membuat laga Perebutan Juara 2.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDropJalurIntoLane = async (
    match: PacuMatch,
    side: 'kiri' | 'kanan',
    jalurId: string
  ) => {
    if (!isAdminMode || !jalurId) return;
    if (match.winnerSide === 'kiri' || match.winnerSide === 'kanan') return;
    const nextKiri = side === 'kiri' ? jalurId : match.jalurKiriId;
    const nextKanan = side === 'kanan' ? jalurId : match.jalurKananId;
    if (nextKiri && nextKanan && nextKiri === nextKanan) {
      setActionError('Jalan Kiri dan Jalan Kanan tidak boleh jalur yang sama.');
      return;
    }
    setBusyAction(true);
    setActionError(null);
    try {
      await updateMatchLanes(match.id, {
        kiriId: nextKiri,
        kananId: nextKanan,
        isBay: false,
        matchOrder: match.matchOrder,
      });
      setCheckedPoolIds((prev) => prev.filter((id) => id !== jalurId));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menaruh jalur ke hilir.');
    } finally {
      setBusyAction(false);
      setDraggedJalurId(null);
    }
  };

  // Multi-checkbox Quick Fill into open Hilir table slots (#16)
  const handleQuickAssignCheckedPool = async () => {
    if (!isAdminMode || checkedPoolIds.length === 0) return;
    const queue = checkedPoolIds.filter((id) => !scheduledJalurIdsInRound.has(id));
    if (queue.length === 0) return;

    setBusyAction(true);
    setActionError(null);
    try {
      let cursor = 0;
      for (const m of currentRoundMatches) {
        if (cursor >= queue.length) break;
        if (m.winnerSide === 'kiri' || m.winnerSide === 'kanan') continue;
        let nextKiri = m.jalurKiriId;
        let nextKanan = m.isBay ? '' : m.jalurKananId;
        let changed = false;

        if (!nextKiri && cursor < queue.length) {
          nextKiri = queue[cursor++];
          changed = true;
        }
        if (!m.isBay && !nextKanan && cursor < queue.length && queue[cursor] !== nextKiri) {
          nextKanan = queue[cursor++];
          changed = true;
        }
        if (changed) {
          await updateMatchLanes(m.id, {
            kiriId: nextKiri,
            kananId: nextKanan,
            isBay: m.isBay,
            matchOrder: m.matchOrder,
          });
        }
      }
      setCheckedPoolIds([]);
      setActionNotice(`${cursor} jalur berhasil dimasukkan ke tabel hilir.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal mengisi hilir otomatis.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleOpenAddRoundModal = () => {
    const nextNum = maxRoundNum + 1;
    const lastRound = rounds.find((r) => r.roundNumber === maxRoundNum);
    setNewRoundDay(String(lastRound?.dayNumber || 1));
    setNewRoundNum(String(nextNum));
    setNewRoundName(`Putaran ${nextNum}`);
    setAddRoundError(null);
    setAddRoundModalOpen(true);
  };

  const handleSubmitNewRound = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    const dayVal = Number(newRoundDay);
    const numVal = Number(newRoundNum);
    if (!Number.isInteger(dayVal) || dayVal < 1 || dayVal > SCHEMA_LIMITS.DAY_NUMBER_MAX) {
      setAddRoundError(`Hari ke- harus antara 1 hingga ${SCHEMA_LIMITS.DAY_NUMBER_MAX}.`);
      return;
    }
    if (!Number.isInteger(numVal) || numVal < 1 || numVal > 20) {
      setAddRoundError('Putaran ke- harus antara 1 hingga 20.');
      return;
    }
    if (newRoundName.trim().length < SCHEMA_LIMITS.ROUND_NAME_MIN) {
      setAddRoundError('Nama putaran minimal 2 karakter.');
      return;
    }

    setBusyAction(true);
    setAddRoundError(null);
    try {
      await createNextRound(event.id, numVal, newRoundName.trim(), dayVal);
      setSelectedRoundNum(numVal);
      setAddRoundModalOpen(false);
    } catch (err) {
      setAddRoundError(err instanceof Error ? err.message : 'Gagal menambahkan putaran.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCrownChampion = async () => {
    if (!uid || roundWinners.length !== 1) return;
    const champ = roundWinners[0];
    setBusyAction(true);
    setActionError(null);
    try {
      await crownEventChampion(event.id, champ.id, champ.namaJalur);
      setActionNotice(`${champ.namaJalur} ditetapkan sebagai Juara 1.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menetapkan juara iven.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveRoundMeta = async (roundId: string) => {
    const dayVal = Number(roundDayDraft);
    const numVal = Number(roundNumberDraft);
    if (!roundNameDraft.trim()) {
      setRoundError('Nama putaran wajib diisi.');
      return;
    }
    if (!Number.isInteger(dayVal) || dayVal < 1 || dayVal > SCHEMA_LIMITS.DAY_NUMBER_MAX) {
      setRoundError(`Hari ke- harus antara 1 hingga ${SCHEMA_LIMITS.DAY_NUMBER_MAX}.`);
      return;
    }
    if (!Number.isInteger(numVal) || numVal < 1 || numVal > 20) {
      setRoundError('Putaran ke- harus antara 1 hingga 20.');
      return;
    }

    setBusyAction(true);
    setRoundError(null);
    try {
      await renamePacuRound(roundId, roundNameDraft.trim(), dayVal, numVal);
      setSelectedRoundNum(numVal);
      setEditingRoundId(null);
    } catch (err) {
      setRoundError(err instanceof Error ? err.message : 'Gagal memperbarui putaran.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleOpenSlotsModal = () => {
    const suggestedCount =
      currentRoundObj?.targetJalurCount ||
      (selectedRoundNum > 1 && previousRoundWinners.length > 0
        ? previousRoundWinners.length
        : participatingJalur.length || event.estimatedJalurCount) ||
      8;
    setSlotsJalurCount(String(suggestedCount));
    setActionError(null);
    setSlotsModalOpen(true);
  };

  const handleSubmitSlots = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentRoundObj) return;
    const jumlah = Number(slotsJalurCount);
    if (!Number.isInteger(jumlah) || jumlah < 1 || jumlah > 200) {
      setActionError('Jumlah jalur harus antara 1 hingga 200.');
      return;
    }
    setBusyAction(true);
    setActionError(null);
    try {
      await updateRoundJalurSlots(currentRoundObj.id, jumlah);
      setSlotsModalOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal mengatur jumlah jalur & hilir.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleOpenEditMatchModal = (match: PacuMatch, focusSide: 'kiri' | 'kanan' = 'kiri') => {
    setEditMatchTarget(match);
    setEditMatchFocusSide(focusSide);
    setEditMatchOrder(String(match.matchOrder));
    setEditKiriId(match.jalurKiriId || '');
    setEditKananChoice(match.isBay ? '__BAY__' : match.jalurKananId || '');
    setEditKiriSearch('');
    setEditKananSearch('');
    setActionError(null);
  };

  const handleSubmitEditMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editMatchTarget) return;
    const orderNum = Number(editMatchOrder);
    if (!Number.isInteger(orderNum) || orderNum < 1 || orderNum > 200) {
      setActionError('Nomor hilir harus antara 1 hingga 200.');
      return;
    }
    const isBayChoice = editKananChoice === '__BAY__';
    const kananId = !isBayChoice ? editKananChoice : '';
    if (editKiriId && kananId && editKiriId === kananId) {
      setActionError('Jalan Kiri dan Jalan Kanan tidak boleh sama.');
      return;
    }

    setBusyAction(true);
    setActionError(null);
    try {
      await updateMatchLanes(editMatchTarget.id, {
        kiriId: editKiriId,
        kananId,
        isBay: isBayChoice,
        matchOrder: orderNum,
      });
      setEditMatchTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal memperbarui pengisi tabel hilir.');
    } finally {
      setBusyAction(false);
    }
  };

  const resolveScopeArgs = (): { scope: PdfExportScope; selectedDayNum: number; count: number } => {
    let scope: PdfExportScope = 'round';
    let selectedDayNum = currentRoundObj?.dayNumber || 1;
    if (pdfScopeValue === 'all') {
      scope = 'all';
    } else if (pdfScopeValue.startsWith('day:')) {
      scope = 'day';
      const parsedDay = Number(pdfScopeValue.slice(4));
      if (Number.isFinite(parsedDay) && parsedDay >= 1) selectedDayNum = parsedDay;
    }
    const roundDayMap = new Map(rounds.map((r) => [r.roundNumber, r.dayNumber || 1]));
    const count = matches.filter((m) => {
      if (scope === 'round') return m.roundNumber === selectedRoundNum;
      if (scope === 'day') return (roundDayMap.get(m.roundNumber) || 1) === selectedDayNum;
      return true;
    }).length;
    return { scope, selectedDayNum, count };
  };

  const handleDownloadPdf = () => {
    const { scope, selectedDayNum, count } = resolveScopeArgs();
    if (count === 0) {
      setActionError('Belum ada data hilir pada cakupan yang dipilih untuk dicetak.');
      return;
    }
    setActionError(null);
    exportAduanPacuPdf({
      event,
      rounds,
      matches,
      allJalur,
      scope,
      selectedRoundNum,
      selectedDayNum,
      watermarkConfig,
    });
  };

  const handleDownloadImage = () => {
    const { scope, selectedDayNum, count } = resolveScopeArgs();
    if (count === 0) {
      setActionError('Belum ada data hilir pada cakupan yang dipilih untuk diekspor ke gambar.');
      return;
    }
    setActionError(null);
    exportAduanPacuImage({
      event,
      rounds,
      matches,
      allJalur,
      scope,
      selectedRoundNum,
      selectedDayNum,
      watermarkConfig,
    });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      try {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array' });
        const firstSheet = workbook.SheetNames[0];
        if (!firstSheet) {
          setActionError('File Excel undian tidak memiliki sheet yang terbaca.');
          return;
        }
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[firstSheet], {
          defval: '',
        });
        const mapped = rows.map((row, idx) => {
          const norm: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(row)) {
            norm[k.toLowerCase().replace(/[^a-z0-9]/g, '')] = v;
          }
          const hilir = Number(norm.hilir || norm.matchorder || norm.no || idx + 1) || idx + 1;
          const kiri = String(
            norm.jalurkiri || norm.jalankiri || norm.kiri || norm.namajalurkiri || ''
          ).trim();
          const kanan = String(
            norm.jalurkanan || norm.jalankanan || norm.kanan || norm.namajalurkanan || ''
          ).trim();
          const menang = String(norm.pemenang || norm.menang || norm.winnerside || 'none')
            .trim()
            .toLowerCase();
          const ket = String(norm.keterangan || norm.catatan || norm.note || '').trim();
          return {
            matchOrder: hilir,
            jalurKiriName: kiri,
            jalurKananName: kanan,
            isBay: /^bay$/i.test(kanan),
            winnerSide: menang,
            keterangan: ket,
          };
        });
        const jsonPreview = JSON.stringify(mapped, null, 2);
        setImportText(jsonPreview);
        setParsedImportRows(parseDrawImportText(jsonPreview, allJalur));
      } catch (err) {
        setActionError(
          err instanceof Error ? `Gagal membaca Excel undian: ${err.message}` : 'File Excel tidak valid.'
        );
      }
      return;
    }
    const text = await file.text();
    setImportText(text);
    setParsedImportRows(parseDrawImportText(text, allJalur));
  };

  const handleConfirmImportDraw = async () => {
    if (!currentRoundObj || parsedImportRows.length === 0) return;
    setImportingDraw(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const res = await adminImportEventDraw(
        event.id,
        currentRoundObj.id,
        parsedImportRows.map((r) => ({
          matchOrder: r.matchOrder,
          kiriId: r.kiriId,
          kiriName: r.kiriName,
          kananId: r.kananId,
          kananName: r.kananName,
          isBay: r.isBay,
          winnerSide: r.winnerSide,
          keterangan: r.keterangan,
        }))
      );
      setImportText('');
      setParsedImportRows([]);
      setActionNotice(`${res.importedCount} baris undian berhasil diimpor ke Putaran ${selectedRoundNum}.`);
      setSubTab('undian');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal mengimpor hasil undian.');
    } finally {
      setImportingDraw(false);
    }
  };

  const handleOpenManualModal = (preselectedKiriId?: string) => {
    const unpaired = primaryModalPool.filter((j) => !scheduledJalurIdsInRound.has(j.id));
    const defaultPool = unpaired.length > 0 ? unpaired : primaryModalPool;
    const chosenKiriId = preselectedKiriId || defaultPool[0]?.id || '';
    const defaultKanan = defaultPool.find((j) => j.id !== chosenKiriId);

    const usedOrders = new Set(currentRoundMatches.map((m) => m.matchOrder));
    let suggestedOrder = 1;
    while (usedOrders.has(suggestedOrder)) suggestedOrder += 1;

    setManualMatchOrder(String(suggestedOrder));
    setManualKiriId(chosenKiriId);
    setManualKananChoice(defaultKanan?.id || '');
    setManualKiriSearch('');
    setManualKananSearch('');
    setManualMatchType(isFinalSegitigaRound ? 'final_segitiga' : 'regular');
    setManualNote('');
    setActionError(null);
    setManualModalOpen(true);
  };

  const handleCreateManualMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentRoundObj) return;
    const orderVal = Number(manualMatchOrder);
    if (!Number.isInteger(orderVal) || orderVal < 1 || orderVal > 200) {
      setActionError('Nomor Hilir harus antara 1 hingga 200.');
      return;
    }
    const kiri = manualKiriId ? allJalur.find((j) => j.id === manualKiriId) || null : null;
    const isBayChoice = manualKananChoice === '__BAY__';
    const kanan =
      manualKananChoice && !isBayChoice
        ? allJalur.find((j) => j.id === manualKananChoice) || null
        : null;
    if (kiri && kanan && kanan.id === kiri.id) {
      setActionError('Jalan Kiri dan Jalan Kanan tidak boleh sama.');
      return;
    }

    const resolvedMatchType: MatchType = isBayChoice ? 'regular' : manualMatchType;

    setBusyAction(true);
    setActionError(null);
    try {
      await createManualMatch({
        eventId: event.id,
        roundId: currentRoundObj.id,
        roundNumber: selectedRoundNum,
        matchOrder: orderVal,
        kiriId: kiri?.id || '',
        kananId: kanan?.id || '',
        isBay: isBayChoice,
        matchType: resolvedMatchType,
        keterangan: manualNote.trim(),
      });
      setManualModalOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menambahkan hilir.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmAssignOpponent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTargetMatch) return;
    setBusyAction(true);
    setActionError(null);
    try {
      if (assignKananId === '__BAY__') {
        await assignMatchOpponent(assignTargetMatch.id, { isBay: true });
      } else {
        await assignMatchOpponent(assignTargetMatch.id, { kananId: assignKananId });
      }
      setAssignTargetMatch(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menetapkan lawan cabut undi.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleMarkAsBay = async (matchId: string) => {
    setBusyAction(true);
    setActionError(null);
    try {
      await assignMatchOpponent(matchId, { isBay: true });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menetapkan BAY.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSetWinner = async (matchId: string, side: 'kiri' | 'kanan' | 'none') => {
    setBusyAction(true);
    setActionError(null);
    if (side !== 'none') {
      setMatches((prev) => prev.map((m) => (m.id === matchId ? { ...m, isRacing: false } : m)));
    }
    try {
      await setMatchWinner(matchId, side);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal memperbarui pemenang hilir.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleRacing = async (matchId: string, nextRacing: boolean) => {
    setBusyAction(true);
    setActionError(null);
    setMatches((prev) => prev.map((m) => (m.id === matchId ? { ...m, isRacing: nextRacing } : m)));
    try {
      await setMatchRacing(matchId, nextRacing);
    } catch (err) {
      setMatches((prev) =>
        prev.map((m) => (m.id === matchId ? { ...m, isRacing: !nextRacing } : m))
      );
      setActionError(err instanceof Error ? err.message : 'Gagal mengubah status sedang berpacu.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveMatchNote = async (matchId: string) => {
    setBusyAction(true);
    setActionError(null);
    try {
      await updateMatchNote(matchId, noteDraft.trim());
      setEditingNoteMatchId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menyimpan keterangan hilir.');
    } finally {
      setBusyAction(false);
    }
  };

  const assignOpponentPools = useMemo(() => {
    if (!assignTargetMatch) {
      return { waiting: [] as Jalur[], otherParticipants: [] as Jalur[], rest: [] as Jalur[] };
    }
    const excludeId = assignTargetMatch.jalurKiriId;
    const waiting = allJalur.filter(
      (j) => j.id !== excludeId && waitingSoloJalurIdsInRound.has(j.id)
    );
    const waitingSet = new Set(waiting.map((j) => j.id));
    const participantSet = new Set(participatingJalur.map((j) => j.id));
    const otherParticipants = allJalur.filter(
      (j) => j.id !== excludeId && !waitingSet.has(j.id) && participantSet.has(j.id)
    );
    const otherSet = new Set(otherParticipants.map((j) => j.id));
    const rest = allJalur.filter(
      (j) => j.id !== excludeId && !waitingSet.has(j.id) && !otherSet.has(j.id)
    );
    return { waiting, otherParticipants, rest };
  }, [assignTargetMatch, allJalur, waitingSoloJalurIdsInRound, participatingJalur]);

  // 6 Sub-buttons below Event Banner (#19) — Dynamic labels editable by Admin
  const SUB_TABS: { id: EventWorkspaceTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'info', label: portalSettings.eventTabInfoLabel || 'a. Info Event', icon: Info },
    {
      id: 'peserta',
      label: `${portalSettings.eventTabPesertaLabel || 'b. Peserta'} (${participatingJalur.length})`,
      icon: Users,
    },
    { id: 'undian', label: portalSettings.eventTabUndianLabel || 'c. Undian', icon: Swords },
    { id: 'statistik', label: portalSettings.eventTabStatistikLabel || 'd. Statistik Jalan', icon: BarChart3 },
    { id: 'prestasi', label: portalSettings.eventTabPrestasiLabel || 'e. Prestasi', icon: Trophy },
    { id: 'cetak', label: portalSettings.eventTabCetakLabel || 'f. Cetak Undian', icon: Printer },
  ];

  return (
    <div className="space-y-6">
      {/* Top Banner + 6 Sub-Buttons (#19) */}
      <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
        <div className="relative h-52 sm:h-64 bg-slate-950 overflow-hidden">
          <SafeMediaImage
            src={event.fotoUrl}
            fallbackSrc={DEFAULT_EVENT_IMAGE}
            alt={event.namaIven}
            variant="event"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-black/30" />

          <div className="absolute inset-0 p-4 sm:p-6 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-black/65 hover:bg-black/85 border border-white/20 rounded-lg transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-amber-400" />
                <span>Kembali</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSharePayload(
                      buildEventSharePayload(event, {
                        roundNumber: subTab === 'undian' ? selectedRoundNum : undefined,
                        roundName: subTab === 'undian' ? currentRoundObj?.roundName : undefined,
                        totalMatchesInRound:
                          subTab === 'undian' ? currentRoundMatches.length : undefined,
                        typo: {
                          useAlphabetOnly: jalurUseAlphabetOnly,
                          textTransform: jalurTextTransform,
                        },
                      })
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-black/65 hover:bg-black/85 border border-white/25 rounded-lg transition-colors cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Bagikan</span>
                </button>
                {event.streamUrl && (
                  <a
                    href={event.streamUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-red-600/90 hover:bg-red-500 rounded-lg"
                  >
                    <Radio className="w-3.5 h-3.5 animate-pulse" />
                    <span>Live Stream</span>
                  </a>
                )}
              </div>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <EventStatusLabel status={event.status} light />
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-amber-300 tabular-nums">
                    +{event.winPoints} poin/menang
                  </span>
                </div>
                <h1 className="mt-1 font-display text-xl sm:text-3xl font-extrabold text-white tracking-tight">
                  {event.namaIven}
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-200 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>
                    {event.lokasi} · {formatEventDateRange(event.tanggalMulai, event.tanggalSelesai)} ·{' '}
                    <span className="font-mono tabular-nums text-amber-300">
                      {participatingJalur.length} terdaftar
                      {event.estimatedJalurCount ? ` / perkiraan ${event.estimatedJalurCount} jalur` : ''}
                    </span>
                  </span>
                  {isAdminMode && onEditEvent && (
                    <button
                      type="button"
                      onClick={onEditEvent}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-amber-200 bg-black/60 hover:bg-black/80 border border-amber-400/45 rounded cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Ubah Info Iven</span>
                    </button>
                  )}
                </p>
              </div>

              {event.championJalurName && (
                <button
                  type="button"
                  onClick={() => event.championJalurId && onOpenJalurProfile?.(event.championJalurId)}
                  className="px-4 py-2 bg-black/80 border border-amber-400/55 rounded-xl flex items-center gap-2.5 shrink-0 text-left hover:border-amber-300 cursor-pointer"
                >
                  <Crown className="w-5 h-5 text-amber-400 shrink-0" />
                  <div>
                    <p className="text-[11px] text-amber-300 font-medium">Juara 1 Iven</p>
                    <p className="text-sm font-bold text-white hover:underline">
                      <JalurName name={event.championJalurName} />
                    </p>
                  </div>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 6 Sub-Buttons Bar (#19) — Mobile scrollable without clipping (#8) */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50 dark:bg-slate-900/70 border-t border-slate-200 dark:border-slate-800 overflow-x-auto">
          <div className="flex items-center gap-1.5 min-w-max">
            {SUB_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-theme-primary shadow-xs'
                      : 'bg-white dark:bg-[#0F172A] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Global Action Banners */}
      {actionError && (
        <div className="p-3.5 text-xs text-red-800 bg-red-50 border border-red-200 dark:text-red-200 dark:bg-red-950/60 dark:border-red-800/70 rounded-xl flex items-center justify-between gap-3">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {actionNotice && (
        <div className="p-3.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 dark:text-emerald-200 dark:bg-emerald-950/60 dark:border-emerald-800/70 rounded-xl flex items-center justify-between gap-3">
          <span>{actionNotice}</span>
          <button type="button" onClick={() => setActionNotice(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ==================== A. INFO EVENT TAB ==================== */}
      {subTab === 'info' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: 'Jalur Terdaftar', value: participatingJalur.length },
              { label: 'Perkiraan Jalur', value: event.estimatedJalurCount || participatingJalur.length },
              { label: 'Jumlah Hari', value: availableDays.length || 1 },
              { label: 'Jumlah Hilir', value: matches.length },
            ].map((item) => (
              <div
                key={item.label}
                className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4"
              >
                <p className="text-xs text-slate-500 dark:text-slate-400">{item.label}</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-theme-primary tabular-nums">
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-3">
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              Keterangan &amp; Informasi Iven
            </h2>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {event.description?.trim() ||
                `Perlombaan Pacu Jalur resmi ${event.namaIven} bertempat di ${event.lokasi} pada tanggal ${formatEventDateRange(
                  event.tanggalMulai,
                  event.tanggalSelesai
                )}. Menggunakan sistem gugur Jalan Kiri vs Jalan Kanan serta Final Segitiga apabila tersisa 3 jalur.`}
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-theme-accent" />
                {event.lokasi}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-theme-accent" />
                {formatEventDateRange(event.tanggalMulai, event.tanggalSelesai)}
              </span>
              <span>
                Booking Belum Bernama: {bookingSlotsDraft.length} slot
              </span>
            </div>
          </div>

          {/* Galeri Iven */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ImageIcon className="w-5 h-5 text-theme-accent" />
                <span>Galeri Iven ({eventGalleryDraft.length})</span>
              </h2>
            </div>

            {isAdminMode && (
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 space-y-3">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Tambah Foto Galeri Iven (Admin)
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                  <ImagePickerField
                    label="Foto Dokumentasi Iven"
                    value={newGalleryUrl}
                    onChange={setNewGalleryUrl}
                  />
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Keterangan Foto
                      </label>
                      <input
                        type="text"
                        value={newGalleryCaption}
                        onChange={(e) => setNewGalleryCaption(e.target.value)}
                        placeholder="Contoh: Pembukaan di Tepian..."
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={savingDetails || !newGalleryUrl.trim()}
                      onClick={() => {
                        const next = [
                          ...eventGalleryDraft,
                          {
                            id: `eg_${Date.now()}`,
                            imageUrl: newGalleryUrl.trim(),
                            caption: newGalleryCaption.trim() || event.namaIven,
                          },
                        ];
                        void handleSaveEventGallery(next);
                        setNewGalleryUrl('');
                        setNewGalleryCaption('');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-theme-primary disabled:opacity-50 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Tambahkan ke Galeri Iven</span>
                    </button>
                  </div>
                </div>
                {detailsMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{detailsMsg}</p>}
              </div>
            )}

            {eventGalleryDraft.length === 0 ? (
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 py-4">
                Belum ada foto tambahan pada galeri iven ini.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {eventGalleryDraft.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-900/60"
                  >
                    <button
                      type="button"
                      onClick={() => setGalleryLightbox(item)}
                      className="w-full aspect-[16/10] bg-black overflow-hidden block cursor-pointer"
                    >
                      <img
                        src={item.imageUrl}
                        alt={item.caption}
                        className="w-full h-full object-cover hover:scale-105 transition-transform"
                      />
                    </button>
                    <div className="p-3 flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-700 dark:text-slate-200 truncate">{item.caption}</span>
                      {isAdminMode && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleSaveEventGallery(
                              eventGalleryDraft.filter((g) => g.id !== item.id)
                            )
                          }
                          className="text-red-600 hover:text-red-700 shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== B. PESERTA & BOOKING SLOTS TAB ==================== */}
      {subTab === 'peserta' && (
        <div className="space-y-6">
          {/* Recap Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Perkiraan Jalur Ikut</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-theme-primary tabular-nums">
                {event.estimatedJalurCount || participatingJalur.length} Jalur
              </p>
            </div>
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Sudah Terdaftar (Ada Nama)</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {participatingJalur.length} Jalur
              </p>
            </div>
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Booking Belum Ada Nama Jalur</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                {bookingSlotsDraft.length} Slot
              </p>
            </div>
          </div>

          {isAdminMode ? (
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-6">
              {/* Perkiraan & Simpan */}
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-end gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Perkiraan Jumlah Jalur yang Ikut
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={250}
                      value={estimatedDraft}
                      onChange={(e) => setEstimatedDraft(e.target.value)}
                      className="w-36 px-3 py-2 text-sm font-mono font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    Terceklis:{' '}
                    <strong className="text-theme-primary">{selectedParticipantIds.length}</strong> jalur ·
                    Booking:{' '}
                    <strong className="text-amber-600 dark:text-amber-400">{bookingSlotsDraft.length}</strong>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {participantsSavedMsg && (
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                      Tersimpan
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={savingParticipants}
                    onClick={() => void handleSaveParticipantsAndBooking()}
                    className="px-4 py-2 text-xs font-bold rounded-lg bg-theme-primary disabled:opacity-50 cursor-pointer"
                  >
                    {savingParticipants ? 'Menyimpan...' : 'Simpan Peserta, Perkiraan & Booking'}
                  </button>
                </div>
              </div>

              {/* Multi-Checkbox Participant Picker (#16) */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Pilih Jalur Peserta (Bisa Ceklis Langsung Banyak)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Hanya jalur yang diceklis di sini yang akan muncul pada daftar undian Putaran 1.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={participantSearch}
                      onChange={(e) => setParticipantSearch(e.target.value)}
                      placeholder="Cari jalur atau desa..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-96 overflow-y-auto p-1">
                  {filteredMasterJalur.map((j) => {
                    const checked = selectedParticipantIds.includes(j.id);
                    return (
                      <label
                        key={j.id}
                        className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-theme-soft border-amber-500/70'
                            : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 hover:border-slate-400'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleParticipant(j.id)}
                          className="mt-0.5 accent-[var(--theme-primary)] w-4 h-4 shrink-0 cursor-pointer"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                            <JalurName name={j.namaJalur} />
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {j.desaAsal}, {j.kecamatanAsal}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Booking Slots without Jalur Name (#19b) */}
              <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Daftar Booking Slot (Belum Ada Nama Jalur)
                </h3>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newBookingLabel}
                    onChange={(e) => setNewBookingLabel(e.target.value)}
                    placeholder="Label booking (misal: Utusan Kec. Cerenti #1)"
                    className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    value={newBookingNote}
                    onChange={(e) => setNewBookingNote(e.target.value)}
                    placeholder="Catatan (opsional)"
                    className="sm:w-56 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                  />
                  <button
                    type="button"
                    onClick={handleAddBookingSlot}
                    className="px-4 py-2 text-xs font-bold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer shrink-0"
                  >
                    + Tambah Booking
                  </button>
                </div>
                {bookingSlotsDraft.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {bookingSlotsDraft.map((bk, idx) => (
                      <div
                        key={bk.id}
                        className="p-3 rounded-lg border border-dashed border-amber-400/70 bg-amber-50/40 dark:bg-amber-950/15 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-white truncate">
                            #{idx + 1} · {bk.label}
                          </p>
                          {bk.catatan && (
                            <p className="text-[11px] text-slate-500 truncate">{bk.catatan}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setBookingSlotsDraft((prev) => prev.filter((item) => item.id !== bk.id))
                          }
                          className="text-red-600 hover:text-red-700 shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Public/User View of Registered Participants + Booking Slots */
            <div className="space-y-6">
              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                  Jalur Terdaftar di Iven Ini ({participatingJalur.length})
                </h2>
                {participatingJalur.length === 0 ? (
                  <p className="text-xs sm:text-sm text-slate-500">
                    Belum ada jalur peserta yang didaftarkan oleh panitia.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {participatingJalur.map((j, idx) => {
                      const fav = isFavorite(j.id);
                      return (
                        <div
                          key={j.id}
                          className="flex items-center gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 hover:border-amber-500/60 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenJalurProfile?.(j.id)}
                            className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <span className="font-mono text-xs font-bold text-theme-accent w-6 shrink-0 tabular-nums">
                              {idx + 1}.
                            </span>
                            <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-slate-900">
                              <SafeMediaImage
                                src={j.fotoUrl}
                                fallbackSrc={DEFAULT_JALUR_IMAGE}
                                alt={j.namaJalur}
                                variant="jalur"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug hover:underline truncate">
                                <JalurName name={j.namaJalur} />
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug truncate">
                                {j.desaAsal}, {j.kecamatanAsal}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleFavorite(j.id)}
                            aria-label={fav ? `Hapus ${j.namaJalur} dari favorit` : `Favoritkan ${j.namaJalur}`}
                            aria-pressed={fav}
                            title={fav ? 'Hapus dari Jalur Favorit' : 'Tambahkan ke Jalur Favorit'}
                            className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                fav ? 'text-amber-500 fill-amber-400' : 'text-slate-400'
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {bookingSlotsDraft.length > 0 && (
                <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-3">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Booking Slot (Menunggu Nama Jalur) ({bookingSlotsDraft.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {bookingSlotsDraft.map((bk, idx) => (
                      <div
                        key={bk.id}
                        className="p-3 rounded-xl border border-dashed border-amber-400/70 bg-amber-50/40 dark:bg-amber-950/15 text-xs"
                      >
                        <p className="font-bold text-slate-900 dark:text-white">
                          Slot #{idx + 1} · {bk.label}
                        </p>
                        {bk.catatan && (
                          <p className="text-slate-500 dark:text-slate-400 mt-0.5">{bk.catatan}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== C. UNDIAN TAB (#16 DRAG & DROP + MULTI-CHECKBOX + FINAL SEGITIGA) ==================== */}
      {subTab === 'undian' && (
        <div className="space-y-5">
          {/* H2H Alert inside Draw */}
          {h2hMeetingsInEvent.length > 0 && h2hPair && (
            <div className="bg-theme-soft border border-amber-400/70 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-theme-accent flex items-center gap-1.5">
                  <Swords className="w-4 h-4" />
                  <span>Pertemuan Head to Head Terdeteksi</span>
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                  <JalurName name={jalurById.get(h2hPair[0])?.namaJalur || ''} /> vs{' '}
                  <JalurName name={jalurById.get(h2hPair[1])?.namaJalur || ''} />
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {h2hMeetingsInEvent.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedRoundNum(m.roundNumber)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-400 text-slate-950 cursor-pointer"
                  >
                    Buka Putaran {m.roundNumber} · Hilir #{m.matchOrder}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Round Bar & View Controls */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {rounds.map((r) => {
                  const active = r.roundNumber === selectedRoundNum;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedRoundNum(r.roundNumber)}
                      className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-theme-primary border-transparent'
                          : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <span className="tabular-nums">
                        Hari {r.dayNumber || 1} · Put. {r.roundNumber}
                      </span>
                      {r.roundName && r.roundName !== `Putaran ${r.roundNumber}` && (
                        <span className="ml-1 opacity-90">({r.roundName})</span>
                      )}
                    </button>
                  );
                })}
                {isAdminMode && (
                  <button
                    type="button"
                    onClick={handleOpenAddRoundModal}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-amber-500 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Putaran Baru</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setViewMode('table')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                      viewMode === 'table'
                        ? 'bg-theme-primary'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Tabel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('cards')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                      viewMode === 'cards'
                        ? 'bg-theme-primary'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Kartu</span>
                  </button>
                </div>

                {/* Ukuran Tabel Undian (Kecil pas layar HP, Sedang, Besar) */}
                <div
                  role="group"
                  aria-label="Ukuran tabel undian"
                  className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <span className="hidden sm:inline px-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    Tabel:
                  </span>
                  {(
                    [
                      { id: 'kecil', label: 'Kecil' },
                      { id: 'sedang', label: 'Sedang' },
                      { id: 'besar', label: 'Besar' },
                    ] as const
                  ).map((opt) => {
                    const active = viewMode === 'table' && drawTableSize === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setDrawTableSize(opt.id);
                          setViewMode('table');
                        }}
                        title={
                          opt.id === 'kecil'
                            ? 'Ukuran kecil (kiri-kanan pas layar HP)'
                            : opt.id === 'sedang'
                            ? 'Ukuran tabel sedang'
                            : 'Ukuran tabel besar'
                        }
                        className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? 'bg-theme-primary'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {!isAdminMode && onPredictMatch && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showTablePredict}
                    onClick={() => {
                      setShowTablePredict((prev) => !prev);
                      setViewMode('table');
                    }}
                    title={
                      showTablePredict
                        ? 'Sembunyikan tombol tebak jalur di tabel'
                        : 'Aktifkan tombol tebak jalur di tabel'
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      showTablePredict
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-emerald-500'
                    }`}
                  >
                    <Swords className="w-3 h-3 shrink-0" />
                    <span>{showTablePredict ? 'Tebak: Aktif' : 'Tebak Jalur'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setSubTab('cetak')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-theme-accent" />
                  <span>PDF / PNG</span>
                </button>

                {isAdminMode && currentRoundObj && (
                  <>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleOpenSlotsModal}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 cursor-pointer"
                    >
                      <Hash className="w-3.5 h-3.5 text-theme-accent" />
                      <span>Atur Jumlah Jalur</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => handleOpenManualModal()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Hilir</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Selected Round Meta + Next Round / Final Segitiga / Crown Champion */}
            {currentRoundObj && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  {editingRoundId === currentRoundObj.id ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={roundDayDraft}
                          onChange={(e) => setRoundDayDraft(e.target.value)}
                          className="w-16 px-2 py-1 text-xs font-mono border rounded bg-slate-50 dark:bg-slate-900"
                        />
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={roundNumberDraft}
                          onChange={(e) => setRoundNumberDraft(e.target.value)}
                          className="w-16 px-2 py-1 text-xs font-mono border rounded bg-slate-50 dark:bg-slate-900"
                        />
                        <input
                          type="text"
                          value={roundNameDraft}
                          onChange={(e) => setRoundNameDraft(e.target.value)}
                          className="px-2.5 py-1 text-xs border rounded bg-slate-50 dark:bg-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveRoundMeta(currentRoundObj.id)}
                          className="p-1.5 rounded bg-amber-400 text-slate-950 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingRoundId(null)}
                          className="p-1.5 rounded border cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {roundError && <p className="text-xs text-red-600">{roundError}</p>}
                    </div>
                  ) : (
                    <>
                      <h2 className="font-display text-base sm:text-lg font-bold text-theme-primary tabular-nums">
                        Hari ke-{currentRoundObj.dayNumber || 1} · Putaran ke-{currentRoundObj.roundNumber}
                        {currentRoundObj.roundName &&
                        currentRoundObj.roundName !== `Putaran ${currentRoundObj.roundNumber}`
                          ? ` — ${currentRoundObj.roundName}`
                          : ''}
                      </h2>
                      {isFinalSegitigaRound && (
                        <span className="px-2 py-0.5 text-[11px] font-bold rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40">
                          Final Segitiga (3 Jalur · 2 Berlawan + 1 BAY)
                        </span>
                      )}
                      {isSemifinalRound && (
                        <span className="px-2 py-0.5 text-[11px] font-bold rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/35">
                          Semifinal (4 Jalur · Otomatis Final &amp; Juara 3-4)
                        </span>
                      )}
                      {isAdminMode && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRoundId(currentRoundObj.id);
                            setRoundDayDraft(String(currentRoundObj.dayNumber || 1));
                            setRoundNumberDraft(String(currentRoundObj.roundNumber));
                            setRoundNameDraft(currentRoundObj.roundName);
                            setRoundError(null);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border rounded bg-slate-50 dark:bg-slate-900 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      )}
                    </>
                  )}
                </div>

                {isAdminMode && (
                  <div className="flex flex-wrap items-center gap-2">
                    {semifinalFollowupCandidate?.loserA && semifinalFollowupCandidate?.loserB && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleGenerateSemifinalFollowup()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-sky-700 hover:bg-sky-600 rounded-lg cursor-pointer"
                      >
                        <Trophy className="w-3.5 h-3.5" />
                        <span>
                          Buat Final &amp; Perebutan Juara 3-4 (
                          {formatJalurText(semifinalFollowupCandidate.loserA.namaJalur)} vs{' '}
                          {formatJalurText(semifinalFollowupCandidate.loserB.namaJalur)})
                        </span>
                      </button>
                    )}

                    {finalSegitigaPlayoffCandidate?.bayTeam && finalSegitigaPlayoffCandidate?.triLoser && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleGeneratePerebutanJuara2()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer"
                      >
                        <Swords className="w-3.5 h-3.5" />
                        <span>
                          Buat Perebutan Juara 2 (
                          {formatJalurText(finalSegitigaPlayoffCandidate.bayTeam.namaJalur)} vs{' '}
                          {formatJalurText(finalSegitigaPlayoffCandidate.triLoser.namaJalur)})
                        </span>
                      </button>
                    )}

                    {roundWinners.length >= 2 && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleCreateNextRound()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg cursor-pointer"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                        <span>
                          {existingNextRound
                            ? `Buka Putaran ${existingNextRound.roundNumber} (${roundWinners.length} Lolos)`
                            : roundWinners.length === 3
                            ? 'Buat Final Segitiga (2 Berlawan + 1 BAY)'
                            : roundWinners.length === 4
                            ? 'Buat Putaran Semifinal (4 Jalur)'
                            : semifinalFollowupCandidate
                            ? 'Buat Final & Juara 3-4'
                            : `Buat Putaran Berikutnya (${roundWinners.length} Lolos)`}
                        </span>
                      </button>
                    )}

                    {roundWinners.length === 1 && currentRoundMatches.length === 1 && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleCrownChampion()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer"
                      >
                        <Crown className="w-3.5 h-3.5" />
                        <span>Tetapkan {formatJalurText(roundWinners[0].namaJalur)} Juara 1</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Pencarian Nomor Hilir & Nama Jalur */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!drawSearchQuery.trim()) {
                  drawSearchInputRef.current?.focus();
                  return;
                }
                drawResultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <div className="relative flex-1 min-w-0 sm:max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={drawSearchInputRef}
                    type="text"
                    value={drawSearchQuery}
                    onChange={(e) => setDrawSearchQuery(e.target.value)}
                    placeholder="Cari nomor hilir atau nama jalur..."
                    aria-label="Cari nomor hilir atau nama jalur"
                    className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--theme-primary)]"
                  />
                  {drawSearchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setDrawSearchQuery('');
                        drawSearchInputRef.current?.focus();
                      }}
                      title="Hapus pencarian"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-theme-primary cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Cari</span>
                </button>
                {(favoriteIds.length > 0 || onlyFavoriteMatches) && (
                  <button
                    type="button"
                    onClick={() => setOnlyFavoriteMatches((p) => !p)}
                    aria-pressed={onlyFavoriteMatches}
                    title="Tampilkan hanya hilir dengan jalur favorit"
                    className={`inline-flex items-center gap-1 px-3 py-2 text-xs font-bold rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      onlyFavoriteMatches
                        ? 'bg-amber-500/20 border-amber-500 text-amber-800 dark:text-amber-300'
                        : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-500'
                    }`}
                  >
                    <Star
                      className={`w-3.5 h-3.5 shrink-0 ${
                        onlyFavoriteMatches ? 'text-amber-500 fill-amber-400' : 'text-amber-500'
                      }`}
                    />
                    <span className="hidden sm:inline">Favorit</span>
                  </button>
                )}
                {(drawSearchQuery.trim() || onlyFavoriteMatches) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawSearchQuery('');
                      setOnlyFavoriteMatches(false);
                    }}
                    className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Reset
                  </button>
                )}
              </div>

              {currentRoundMatches.length > 0 && (
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                  {drawSearchQuery.trim() || onlyFavoriteMatches
                    ? `Menampilkan ${filteredRoundMatches.length} dari ${currentRoundMatches.length} hilir`
                    : `${currentRoundMatches.length} hilir pada putaran ini`}
                </p>
              )}
            </form>
          </div>

          {/* Per-event Tebak Pemenang Admin Controls */}
          {isAdminMode && (
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {predStatus.isOpen ? (
                    <Unlock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Kontrol Tebak Pemenang Iven Ini:
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      predStatus.isOpen
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {predStatus.label}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Admin dapat menutup tebakan secara manual atau menjadwalkan jam tutup otomatis khusus untuk iven ini.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingPredControl}
                  onClick={() => void handleSavePredictionControl(!predClosedDraft, predCloseAtDraft)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                    predClosedDraft
                      ? 'bg-emerald-700 hover:bg-emerald-600 text-white'
                      : 'bg-red-600 hover:bg-red-500 text-white'
                  }`}
                >
                  {predClosedDraft ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  <span>{predClosedDraft ? 'Buka Kembali Tebakan' : 'Tutup Tebakan Sekarang'}</span>
                </button>

                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="datetime-local"
                    aria-label="Jadwal tutup otomatis tebak pemenang"
                    value={predCloseAtDraft}
                    onChange={(e) => setPredCloseAtDraft(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <button
                    type="button"
                    disabled={savingPredControl}
                    onClick={() => void handleSavePredictionControl(predClosedDraft, predCloseAtDraft)}
                    className="px-3 py-1.5 text-xs font-bold rounded-lg bg-theme-primary cursor-pointer"
                  >
                    Simpan Jam
                  </button>
                  {predCloseAtDraft && (
                    <button
                      type="button"
                      disabled={savingPredControl}
                      onClick={() => void handleSavePredictionControl(predClosedDraft, '')}
                      className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Reset Jam
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* #16: Admin Drag-and-Drop + Multi-Checkbox Pool Drawer (Filtered by Registered / Previous Winners) */}
          {isAdminMode && (
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    {selectedRoundNum > 1
                      ? `Daftar Jalur Lolos Putaran ${selectedRoundNum - 1} (${availablePoolToDraw.length} Belum Masuk Tabel)`
                      : `Daftar Jalur Terdaftar di Iven (${availablePoolToDraw.length} Belum Masuk Tabel)`}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Seret (Drag &amp; Drop) jalur ke sel Jalan Kiri / Jalan Kanan tabel di bawah, atau ceklis beberapa jalur lalu klik Isi Otomatis.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {checkedPoolIds.length > 0 && currentRoundMatches.length > 0 && (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleQuickAssignCheckedPool()}
                      className="px-3 py-1.5 text-xs font-bold rounded-lg bg-theme-primary cursor-pointer"
                    >
                      Masukkan {checkedPoolIds.length} Jalur ke Slot Kosong
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowPoolPanel((p) => !p)}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                  >
                    {showPoolPanel ? 'Sembunyikan' : 'Tampilkan'}
                  </button>
                </div>
              </div>

              {showPoolPanel && (
                <div className="p-4 space-y-3">
                  <div className="relative max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={poolSearch}
                      onChange={(e) => setPoolSearch(e.target.value)}
                      placeholder="Filter jalur siap undi..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />
                  </div>

                  {eligiblePoolForRound.length === 0 ? (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                      {selectedRoundNum > 1
                        ? `Belum ada pemenang yang diputuskan dari Putaran ke-${selectedRoundNum - 1}.`
                        : 'Belum ada jalur yang ditandai ikut di tab "b. Peserta".'}
                    </p>
                  ) : availablePoolToDraw.length === 0 ? (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                      Seluruh jalur yang memenuhi syarat pada putaran ini sudah masuk ke tabel hilir.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto">
                      {availablePoolToDraw.map((j) => {
                        const checked = checkedPoolIds.includes(j.id);
                        return (
                          <div
                            key={j.id}
                            draggable
                            onDragStart={(e) => {
                              setDraggedJalurId(j.id);
                              e.dataTransfer.setData('text/plain', j.id);
                            }}
                            className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-grab active:cursor-grabbing transition-colors ${
                              checked
                                ? 'bg-theme-soft border-amber-500/70'
                                : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-amber-400'
                            }`}
                          >
                            <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setCheckedPoolIds((prev) =>
                                  prev.includes(j.id)
                                    ? prev.filter((id) => id !== j.id)
                                    : [...prev, j.id]
                                )
                              }
                              className="w-3.5 h-3.5 accent-[var(--theme-primary)] shrink-0 cursor-pointer"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                                <JalurName name={j.namaJalur} />
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                                {j.desaAsal}, {j.kecamatanAsal}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Round 2+ Previous Winners Collapsible */}
          {selectedRoundNum > 1 && previousRoundWinnerDetails.length > 0 && (
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowPrevRoundWinners((p) => !p)}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-900/50 cursor-pointer"
              >
                <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                  Daftar Lolos dari Putaran {selectedRoundNum - 1} ({previousRoundWinnerDetails.length})
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-theme-accent">
                  {showPrevRoundWinners ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  <span>{showPrevRoundWinners ? 'Tutup' : 'Lihat Daftar'}</span>
                </span>
              </button>
              {showPrevRoundWinners && (
                <div className="p-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {previousRoundWinnerDetails.map((w) => (
                    <div
                      key={w.jalur.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex items-center justify-between gap-2 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenJalurProfile?.(w.jalur.id)}
                        className="font-bold text-slate-900 dark:text-white hover:underline leading-snug text-left cursor-pointer"
                      >
                        <JalurName name={w.jalur.namaJalur} />
                      </button>
                      <span
                        className={`shrink-0 font-mono font-semibold ${
                          w.scheduledMatchOrder
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-300'
                        }`}
                      >
                        {w.scheduledMatchOrder ? `Hilir #${w.scheduledMatchOrder}` : 'Belum masuk'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Before pairs drawn: if no matches yet, show registered participants (#16) */}
          {loading ? (
            <div className="space-y-3">
              <div className="h-24 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
              <div className="h-24 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
            </div>
          ) : currentRoundMatches.length === 0 ? (
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-5">
              <div className="text-center space-y-2">
                <Layers className="w-8 h-8 text-theme-accent mx-auto" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Lawan Belum Ditentukan — {eligiblePoolForRound.length} Jalur Siap Undi
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
                  {isAdminMode
                    ? 'Klik "Atur Jumlah Jalur" untuk membuat baris tabel hilir otomatis (misal 16 jalur = 8 hilir, 3 jalur Final Segitiga = 1 berpacu + 1 BAY), lalu seret atau pilih jalur ke tabel.'
                    : 'Berikut nama-nama jalur yang mengikuti putaran ini sebelum cabut undi lawan ditetapkan.'}
                </p>
                {isAdminMode && currentRoundObj && (
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleOpenSlotsModal}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-theme-primary cursor-pointer"
                    >
                      <Hash className="w-3.5 h-3.5" />
                      <span>Atur Jumlah Jalur &amp; Buat Tabel Otomatis</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenManualModal()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Hilir Manual</span>
                    </button>
                  </div>
                )}
              </div>

              {eligiblePoolForRound.length > 0 && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {eligiblePoolForRound.map((j, idx) => (
                    <button
                      key={j.id}
                      type="button"
                      onClick={() => onOpenJalurProfile?.(j.id)}
                      className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 text-left hover:border-amber-400 cursor-pointer"
                    >
                      <span className="font-mono text-xs font-bold text-theme-accent w-5 tabular-nums">
                        {idx + 1}.
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug hover:underline">
                          <JalurName name={j.namaJalur} />
                        </p>
                        <p className="text-[11px] text-slate-500 leading-snug">
                          {j.desaAsal}, {j.kecamatanAsal}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : filteredRoundMatches.length === 0 ? (
            <div
              ref={drawResultsRef}
              className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3"
            >
              <Search className="w-8 h-8 text-slate-400 mx-auto" />
              <div className="space-y-1">
                <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Hilir atau nama jalur tidak ditemukan
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {onlyFavoriteMatches && !drawSearchQuery.trim()
                    ? `Belum ada hilir dengan jalur favorit Anda pada Putaran ke-${selectedRoundNum}.`
                    : `Tidak ada hasil untuk pencarian "${drawSearchQuery.trim()}" pada Putaran ke-${selectedRoundNum}.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDrawSearchQuery('');
                  setOnlyFavoriteMatches(false);
                  drawSearchInputRef.current?.focus();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-theme-primary cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Tampilkan Semua Hilir</span>
              </button>
            </div>
          ) : viewMode === 'table' ? (
            /* RESPONSIVE TABLE WITH DRAG & DROP + CLICKABLE PROFILES (#8, #13, #16) */
            <div
              ref={drawResultsRef}
              className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
            >
              <div className="h-1 bg-theme-stripe" />
              <div className={drawTableSize === 'kecil' ? 'overflow-x-hidden md:overflow-x-auto' : 'overflow-x-auto'}>
                <table
                  className={`w-full text-left border-collapse ${
                    drawTableSize === 'kecil'
                      ? 'table-fixed md:table-auto'
                      : drawTableSize === 'besar'
                      ? 'min-w-[780px]'
                      : 'min-w-[620px]'
                  }`}
                >
                  <thead>
                    <tr
                      className={`border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 ${
                        drawTableSize === 'kecil'
                          ? 'text-[10px]'
                          : drawTableSize === 'besar'
                          ? 'text-xs'
                          : 'text-[11px]'
                      }`}
                    >
                      <th
                        className={
                          drawTableSize === 'kecil'
                            ? 'py-2 px-1.5 sm:px-3 w-[41%] md:w-[33%]'
                            : drawTableSize === 'besar'
                            ? 'py-3.5 px-5 w-[35%]'
                            : 'py-3 px-4 w-[35%]'
                        }
                      >
                        Jalan Kiri
                      </th>
                      <th
                        className={`text-center bg-theme-soft text-theme-primary border-x border-slate-200 dark:border-slate-800 ${
                          drawTableSize === 'kecil'
                            ? 'py-2 px-1 w-[18%] md:w-16'
                            : drawTableSize === 'besar'
                            ? 'py-3.5 px-3 w-24'
                            : 'py-3 px-2 w-16'
                        }`}
                      >
                        Hilir
                      </th>
                      <th
                        className={
                          drawTableSize === 'kecil'
                            ? 'py-2 px-1.5 sm:px-3 w-[41%] md:w-[33%]'
                            : drawTableSize === 'besar'
                            ? 'py-3.5 px-5 w-[35%]'
                            : 'py-3 px-4 w-[35%]'
                        }
                      >
                        Jalan Kanan
                      </th>
                      <th
                        className={`hidden md:table-cell ${
                          drawTableSize === 'kecil'
                            ? 'py-2 px-3'
                            : drawTableSize === 'besar'
                            ? 'py-3.5 px-5'
                            : 'py-3 px-4'
                        }`}
                      >
                        Status &amp; Ket
                      </th>
                      {isAdminMode && (
                        <th
                          className={`text-right ${
                            drawTableSize === 'kecil'
                              ? 'hidden md:table-cell py-2 px-3'
                              : drawTableSize === 'besar'
                              ? 'py-3.5 px-5'
                              : 'py-3 px-4'
                          }`}
                        >
                          Aksi
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {filteredRoundMatches.map((match) => {
                      const hasKiri = Boolean(match.jalurKiriId);
                      const hasKanan = Boolean(match.jalurKananId);
                      const isCurrentlyRacing =
                        Boolean(match.isRacing) &&
                        !match.isBay &&
                        hasKiri &&
                        hasKanan &&
                        match.winnerSide === 'none';
                      const kiriWon =
                        match.winnerSide === 'kiri' || (match.winnerSide === 'bay' && hasKiri);
                      const kananWon = match.winnerSide === 'kanan';
                      const kiriJalur = hasKiri ? jalurById.get(match.jalurKiriId) : undefined;
                      const kananJalur = hasKanan ? jalurById.get(match.jalurKananId) : undefined;
                      const canEditLanes =
                        isAdminMode && match.winnerSide !== 'kiri' && match.winnerSide !== 'kanan';

                      const cellPad =
                        drawTableSize === 'kecil'
                          ? 'py-2 px-1.5 sm:px-3'
                          : drawTableSize === 'besar'
                          ? 'py-4 px-5'
                          : 'py-3 px-4';
                      const centerPad =
                        drawTableSize === 'kecil'
                          ? 'py-2 px-1'
                          : drawTableSize === 'besar'
                          ? 'py-4 px-3'
                          : 'py-3 px-2';
                      const thumbCls =
                        drawTableSize === 'kecil'
                          ? 'hidden md:block w-8 h-8 rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 shrink-0'
                          : drawTableSize === 'besar'
                          ? 'hidden sm:block w-14 h-14 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 shrink-0'
                          : 'hidden sm:block w-10 h-10 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 shrink-0';
                      const nameSizeCls =
                        drawTableSize === 'kecil'
                          ? 'text-[11px] sm:text-xs leading-tight'
                          : drawTableSize === 'besar'
                          ? 'text-lg sm:text-2xl leading-snug'
                          : 'text-base sm:text-lg';
                      const asalSizeCls =
                        drawTableSize === 'kecil'
                          ? 'text-[9px] sm:text-[10px]'
                          : drawTableSize === 'besar'
                          ? 'text-xs sm:text-sm'
                          : 'text-[11px]';
                      const laneLabelCls =
                        drawTableSize === 'kecil'
                          ? 'text-[9px] sm:text-[10px]'
                          : drawTableSize === 'besar'
                          ? 'text-[11px]'
                          : 'text-[10px]';
                      const predBtnCls =
                        drawTableSize === 'kecil'
                          ? 'mt-0.5 px-1.5 py-[2px] text-[9px] leading-tight'
                          : drawTableSize === 'besar'
                          ? 'mt-1.5 px-2 py-0.5 text-[11px] leading-tight'
                          : 'mt-1 px-2 py-[2px] text-[10px] leading-tight';

                      const renderAdminButtons = (compactMobile: boolean) => (
                        <div
                          className={`inline-flex flex-wrap items-center gap-1 ${
                            compactMobile ? 'justify-start w-full' : 'justify-end'
                          }`}
                        >
                          {(match.matchType === 'perebutan_juara_3_4' ||
                            match.matchType === 'perebutan_juara_3_4_cabut_undi') &&
                            !match.isBay && (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void handleToggleCabutUndi(match)}
                                title="Ubah mode antara Pacu Hilir atau Tidak Hilir (Cabut Undi)"
                                className={`px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                                  match.matchType === 'perebutan_juara_3_4_cabut_undi'
                                    ? 'bg-purple-700 text-white border-purple-700'
                                    : 'border-purple-400 text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/30'
                                }`}
                              >
                                {match.matchType === 'perebutan_juara_3_4_cabut_undi'
                                  ? 'Mode Pacu Hilir'
                                  : 'Tidak Hilir (Cabut Undi)'}
                              </button>
                            )}
                          {canEditLanes && (
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenEditMatchModal(match, hasKiri ? 'kanan' : 'kiri')
                              }
                              className="px-2 py-1 text-[11px] font-bold rounded bg-amber-400 text-slate-950 cursor-pointer"
                            >
                              Pilih
                            </button>
                          )}
                          {!match.isBay && hasKiri && hasKanan && (
                            <>
                              {match.matchType === 'perebutan_juara_3_4_cabut_undi' ? (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => void handleAcakCabutUndi(match)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold rounded bg-purple-600 hover:bg-purple-500 text-white cursor-pointer"
                                >
                                  <Shuffle className="w-3 h-3" />
                                  <span>Acak Undi</span>
                                </button>
                              ) : (
                                match.winnerSide === 'none' && (
                                  <label
                                    className={`inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer select-none ${
                                      isCurrentlyRacing
                                        ? 'bg-red-600 text-white border-red-600 shadow-sm'
                                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={isCurrentlyRacing}
                                      onChange={() =>
                                        void handleToggleRacing(match.id, !match.isRacing)
                                      }
                                      className="w-3.5 h-3.5 accent-amber-300 cursor-pointer"
                                    />
                                    <span>Sedang Berpacu</span>
                                  </label>
                                )
                              )}
                              <button
                                type="button"
                                onClick={() => void handleSetWinner(match.id, 'kiri')}
                                className={`px-2 py-1 text-[11px] font-bold rounded cursor-pointer ${
                                  match.winnerSide === 'kiri'
                                    ? 'bg-emerald-700 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700'
                                }`}
                              >
                                {match.matchType === 'perebutan_juara_3_4_cabut_undi'
                                  ? 'Undi Kiri'
                                  : 'M.Kiri'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSetWinner(match.id, 'kanan')}
                                className={`px-2 py-1 text-[11px] font-bold rounded cursor-pointer ${
                                  match.winnerSide === 'kanan'
                                    ? 'bg-emerald-700 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700'
                                }`}
                              >
                                {match.matchType === 'perebutan_juara_3_4_cabut_undi'
                                  ? 'Undi Kanan'
                                  : 'M.Kanan'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void swapMatchSides(match.id)}
                                title="Tukar Jalan Kiri / Kanan"
                                className="p-1 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                              >
                                <ArrowLeftRight className="w-3 h-3" />
                              </button>
                            </>
                          )}
                          {match.winnerSide !== 'none' && !match.isBay && (
                            <button
                              type="button"
                              onClick={() => void handleSetWinner(match.id, 'none')}
                              title="Reset Pemenang"
                              className="p-1 rounded border border-amber-400 text-amber-600 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void deletePacuMatch(match.id)}
                            title="Hapus Hilir"
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );

                      return (
                        <React.Fragment key={match.id}>
                          <tr
                            id={`draw-match-${match.id}`}
                            className={`transition-colors ${
                              isCurrentlyRacing
                                ? 'animate-racing-glow bg-amber-50/40 dark:bg-amber-950/15'
                                : highlightedMatchId === match.id
                                ? 'bg-amber-100/70 dark:bg-amber-950/35 ring-2 ring-inset ring-amber-400/70'
                                : 'hover:bg-slate-50/70 dark:hover:bg-slate-900/40'
                            }`}
                          >
                            {/* Jalan Kiri */}
                            <td
                              onDragOver={(e) => {
                                if (canEditLanes) e.preventDefault();
                              }}
                              onDrop={(e) => {
                                if (!canEditLanes) return;
                                e.preventDefault();
                                const id = e.dataTransfer.getData('text/plain') || draggedJalurId;
                                if (id) void handleDropJalurIntoLane(match, 'kiri', id);
                              }}
                              className={`${cellPad} align-middle`}
                            >
                              {hasKiri ? (
                                <div className={`flex items-center ${drawTableSize === 'kecil' ? 'gap-1.5 md:gap-2' : 'gap-2.5 sm:gap-3'}`}>
                                  <div className={thumbCls}>
                                    <SafeMediaImage
                                      src={kiriJalur?.fotoUrl}
                                      fallbackSrc={DEFAULT_JALUR_IMAGE}
                                      alt={match.jalurKiriName}
                                      variant="jalur"
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className={`flex flex-wrap items-center gap-1 ${laneLabelCls}`}>
                                      <span className="font-bold uppercase text-red-600 dark:text-red-400">
                                        Kiri
                                      </span>
                                      {kiriWon && (
                                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                          · {match.isBay ? 'BAY' : 'Menang'}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-start gap-1">
                                      <button
                                        type="button"
                                        onClick={() => onOpenJalurProfile?.(match.jalurKiriId)}
                                        className={`font-display ${nameSizeCls} font-extrabold text-left hover:underline cursor-pointer break-words min-w-0 ${
                                          kiriWon
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : 'text-slate-900 dark:text-white'
                                        }`}
                                      >
                                        <JalurName name={match.jalurKiriName} />
                                      </button>
                                      {drawTableSize === 'kecil' ? (
                                        isFavorite(match.jalurKiriId) && (
                                          <Star
                                            className="w-2.5 h-2.5 text-amber-500 fill-amber-400 shrink-0 mt-0.5"
                                            aria-label="Jalur Favorit"
                                          />
                                        )
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => toggleFavorite(match.jalurKiriId)}
                                          title={
                                            isFavorite(match.jalurKiriId)
                                              ? 'Hapus dari favorit'
                                              : 'Favoritkan jalur ini'
                                          }
                                          aria-label={
                                            isFavorite(match.jalurKiriId)
                                              ? `Hapus ${match.jalurKiriName} dari favorit`
                                              : `Favoritkan ${match.jalurKiriName}`
                                          }
                                          className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 mt-0.5"
                                        >
                                          <Star
                                            className={`w-3.5 h-3.5 ${
                                              isFavorite(match.jalurKiriId)
                                                ? 'text-amber-500 fill-amber-400'
                                                : 'text-slate-300 dark:text-slate-600 hover:text-amber-500'
                                            }`}
                                          />
                                        </button>
                                      )}
                                    </div>
                                    <p className={`${asalSizeCls} text-slate-500 dark:text-slate-400 truncate`}>
                                      {match.jalurKiriAsal || '-'}
                                    </p>
                                    {!isAdminMode &&
                                      showTablePredict &&
                                      !match.isBay &&
                                      hasKiri &&
                                      hasKanan &&
                                      match.winnerSide === 'none' &&
                                      onPredictMatch && (() => {
                                        const myPred = myPredByMatchId.get(match.id);
                                        const pickedKiri = myPred?.predictedJalurId === match.jalurKiriId;
                                        const busy = predBusyMatchId === match.id;
                                        return (
                                          <button
                                            type="button"
                                            disabled={!predStatus.isOpen || busy}
                                            onClick={() =>
                                              onPredictMatch(event.id, match.id, match.jalurKiriId)
                                            }
                                            className={`inline-flex items-center gap-1 font-semibold rounded border transition-colors ${predBtnCls} ${
                                              pickedKiri
                                                ? 'bg-emerald-600 text-white border-emerald-600'
                                                : predStatus.isOpen
                                                ? 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-amber-500 cursor-pointer'
                                                : 'bg-slate-100 dark:bg-slate-900/50 text-slate-400 border-slate-200 dark:border-slate-800 cursor-not-allowed'
                                            }`}
                                          >
                                            {pickedKiri ? (
                                              <>
                                                <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                                <span>{drawTableSize === 'besar' ? 'Tebakan Anda' : 'Dipilih'}</span>
                                              </>
                                            ) : predStatus.isOpen ? (
                                              <span>
                                                {busy
                                                  ? 'Menyimpan...'
                                                  : drawTableSize === 'besar'
                                                  ? 'Tebak Menang'
                                                  : 'Tebak'}
                                              </span>
                                            ) : (
                                              <span>Ditutup</span>
                                            )}
                                          </button>
                                        );
                                      })()}
                                  </div>
                                </div>
                              ) : canEditLanes ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditMatchModal(match, 'kiri')}
                                  className={`w-full text-left rounded-lg border border-dashed border-amber-400 bg-amber-50/50 dark:bg-amber-950/15 font-semibold text-amber-800 dark:text-amber-300 cursor-pointer ${
                                    drawTableSize === 'kecil'
                                      ? 'px-1.5 py-1.5 text-[10px]'
                                      : 'px-3 py-2 text-xs'
                                  }`}
                                >
                                  {drawTableSize === 'kecil' ? '+ Pilih Kiri' : '+ Pilih / Lepas Drag Kiri'}
                                </button>
                              ) : (
                                <span
                                  className={`italic text-slate-400 ${
                                    drawTableSize === 'kecil' ? 'text-[10px]' : ''
                                  }`}
                                >
                                  Belum Cabut Undi
                                </span>
                              )}
                            </td>

                            {/* Center Hilir + H2H */}
                            <td className={`${centerPad} align-middle text-center bg-theme-soft border-x border-slate-200 dark:border-slate-800`}>
                              <div className="flex flex-col items-center gap-1">
                                {match.matchType === 'perebutan_juara_2' && (
                                  <span className="text-[8px] sm:text-[9px] font-bold uppercase text-amber-700 dark:text-amber-300 leading-tight">
                                    Juara 2
                                  </span>
                                )}
                                {match.matchType === 'perebutan_juara_3_4' && (
                                  <span className="text-[8px] sm:text-[9px] font-bold uppercase text-sky-700 dark:text-sky-300 leading-tight">
                                    Juara 3-4
                                  </span>
                                )}
                                {match.matchType === 'perebutan_juara_3_4_cabut_undi' && (
                                  <span className="text-[8px] sm:text-[9px] font-bold uppercase text-purple-700 dark:text-purple-300 leading-tight">
                                    Juara 3-4
                                    <br />
                                    Cabut Undi
                                  </span>
                                )}
                                {match.matchType === 'final_segitiga' && (
                                  <span className="text-[8px] sm:text-[9px] font-bold uppercase text-amber-700 dark:text-amber-300 leading-tight">
                                    Segitiga
                                  </span>
                                )}
                                <div className="flex flex-col items-center leading-none">
                                  <span
                                    className={`font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 ${
                                      drawTableSize === 'kecil'
                                        ? 'text-[8px] sm:text-[9px]'
                                        : drawTableSize === 'besar'
                                        ? 'text-[11px]'
                                        : 'text-[10px]'
                                    }`}
                                  >
                                    {drawTableSize === 'kecil' ? 'Hilir' : 'Hilir ke'}
                                  </span>
                                  <span
                                    className={`font-display font-extrabold text-theme-primary tabular-nums mt-0.5 ${
                                      drawTableSize === 'kecil'
                                        ? 'text-base sm:text-xl'
                                        : drawTableSize === 'besar'
                                        ? 'text-3xl sm:text-4xl'
                                        : 'text-2xl sm:text-3xl'
                                    }`}
                                  >
                                    {match.matchOrder}
                                  </span>
                                </div>
                                {drawTableSize === 'kecil' && isCurrentlyRacing && (
                                  <span className="md:hidden text-[8px] font-bold uppercase text-red-600 dark:text-amber-300 leading-none">
                                    Berpacu
                                  </span>
                                )}
                                {onInspectHeadToHead && !match.isBay && hasKiri && hasKanan && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onInspectHeadToHead(match.jalurKiriId, match.jalurKananId)
                                    }
                                    className={`inline-flex items-center gap-0.5 font-bold bg-amber-100 dark:bg-slate-800 text-amber-800 dark:text-amber-300 rounded cursor-pointer ${
                                      drawTableSize === 'kecil'
                                        ? 'px-1 py-0.5 text-[9px]'
                                        : 'px-1.5 py-0.5 text-[10px]'
                                    }`}
                                  >
                                    <Swords className="w-2.5 h-2.5" />
                                    <span>H2H</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSharePayload(
                                      buildMatchSharePayload(event, match, {
                                        useAlphabetOnly: jalurUseAlphabetOnly,
                                        textTransform: jalurTextTransform,
                                      })
                                    )
                                  }
                                  title="Bagikan hilir ini ke WhatsApp & Media Sosial"
                                  aria-label={`Bagikan Hilir ke-${match.matchOrder}`}
                                  className="md:hidden inline-flex items-center justify-center p-1 rounded text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100/70 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Share2 className="w-3 h-3" />
                                </button>
                              </div>
                            </td>

                            {/* Jalan Kanan */}
                            <td
                              onDragOver={(e) => {
                                if (canEditLanes) e.preventDefault();
                              }}
                              onDrop={(e) => {
                                if (!canEditLanes) return;
                                e.preventDefault();
                                const id = e.dataTransfer.getData('text/plain') || draggedJalurId;
                                if (id) void handleDropJalurIntoLane(match, 'kanan', id);
                              }}
                              className={`${cellPad} align-middle`}
                            >
                              {match.isBay ? (
                                <div className="space-y-0.5">
                                  <span
                                    className={`font-display font-extrabold text-amber-700 dark:text-amber-300 ${
                                      drawTableSize === 'kecil'
                                        ? 'text-[11px] sm:text-xs'
                                        : drawTableSize === 'besar'
                                        ? 'text-base sm:text-lg'
                                        : 'text-sm'
                                    }`}
                                  >
                                    BAY (Tanpa Lawan)
                                  </span>
                                  {canEditLanes && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditMatchModal(match, 'kanan')}
                                      className="block text-[10px] sm:text-[11px] text-theme-primary hover:underline cursor-pointer"
                                    >
                                      Ubah / Isi Lawan
                                    </button>
                                  )}
                                </div>
                              ) : hasKanan ? (
                                <div className={`flex items-center ${drawTableSize === 'kecil' ? 'gap-1.5 md:gap-2' : 'gap-2.5 sm:gap-3'}`}>
                                  <div className={thumbCls}>
                                    <SafeMediaImage
                                      src={kananJalur?.fotoUrl}
                                      fallbackSrc={DEFAULT_JALUR_IMAGE}
                                      alt={match.jalurKananName}
                                      variant="jalur"
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className={`flex flex-wrap items-center gap-1 ${laneLabelCls}`}>
                                      <span className="font-bold uppercase text-amber-600 dark:text-amber-400">
                                        Kanan
                                      </span>
                                      {kananWon && (
                                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                          · Menang
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-start gap-1">
                                      <button
                                        type="button"
                                        onClick={() => onOpenJalurProfile?.(match.jalurKananId)}
                                        className={`font-display ${nameSizeCls} font-extrabold text-left hover:underline cursor-pointer break-words min-w-0 ${
                                          kananWon
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : 'text-slate-900 dark:text-white'
                                        }`}
                                      >
                                        <JalurName name={match.jalurKananName} />
                                      </button>
                                      {drawTableSize === 'kecil' ? (
                                        isFavorite(match.jalurKananId) && (
                                          <Star
                                            className="w-2.5 h-2.5 text-amber-500 fill-amber-400 shrink-0 mt-0.5"
                                            aria-label="Jalur Favorit"
                                          />
                                        )
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => toggleFavorite(match.jalurKananId)}
                                          title={
                                            isFavorite(match.jalurKananId)
                                              ? 'Hapus dari favorit'
                                              : 'Favoritkan jalur ini'
                                          }
                                          aria-label={
                                            isFavorite(match.jalurKananId)
                                              ? `Hapus ${match.jalurKananName} dari favorit`
                                              : `Favoritkan ${match.jalurKananName}`
                                          }
                                          className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 mt-0.5"
                                        >
                                          <Star
                                            className={`w-3.5 h-3.5 ${
                                              isFavorite(match.jalurKananId)
                                                ? 'text-amber-500 fill-amber-400'
                                                : 'text-slate-300 dark:text-slate-600 hover:text-amber-500'
                                            }`}
                                          />
                                        </button>
                                      )}
                                    </div>
                                    <p className={`${asalSizeCls} text-slate-500 dark:text-slate-400 truncate`}>
                                      {match.jalurKananAsal || '-'}
                                    </p>
                                    {!isAdminMode &&
                                      showTablePredict &&
                                      !match.isBay &&
                                      hasKiri &&
                                      hasKanan &&
                                      match.winnerSide === 'none' &&
                                      onPredictMatch && (() => {
                                        const myPred = myPredByMatchId.get(match.id);
                                        const pickedKanan = myPred?.predictedJalurId === match.jalurKananId;
                                        const busy = predBusyMatchId === match.id;
                                        return (
                                          <button
                                            type="button"
                                            disabled={!predStatus.isOpen || busy}
                                            onClick={() =>
                                              onPredictMatch(event.id, match.id, match.jalurKananId)
                                            }
                                            className={`inline-flex items-center gap-1 font-semibold rounded border transition-colors ${predBtnCls} ${
                                              pickedKanan
                                                ? 'bg-emerald-600 text-white border-emerald-600'
                                                : predStatus.isOpen
                                                ? 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-amber-500 cursor-pointer'
                                                : 'bg-slate-100 dark:bg-slate-900/50 text-slate-400 border-slate-200 dark:border-slate-800 cursor-not-allowed'
                                            }`}
                                          >
                                            {pickedKanan ? (
                                              <>
                                                <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                                <span>{drawTableSize === 'besar' ? 'Tebakan Anda' : 'Dipilih'}</span>
                                              </>
                                            ) : predStatus.isOpen ? (
                                              <span>
                                                {busy
                                                  ? 'Menyimpan...'
                                                  : drawTableSize === 'besar'
                                                  ? 'Tebak Menang'
                                                  : 'Tebak'}
                                              </span>
                                            ) : (
                                              <span>Ditutup</span>
                                            )}
                                          </button>
                                        );
                                      })()}
                                  </div>
                                </div>
                              ) : canEditLanes ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditMatchModal(match, 'kanan')}
                                  className={`w-full text-left rounded-lg border border-dashed border-amber-400 bg-amber-50/50 dark:bg-amber-950/15 font-semibold text-amber-800 dark:text-amber-300 cursor-pointer ${
                                    drawTableSize === 'kecil'
                                      ? 'px-1.5 py-1.5 text-[10px]'
                                      : 'px-3 py-2 text-xs'
                                  }`}
                                >
                                  {drawTableSize === 'kecil' ? '+ Pilih Kanan' : '+ Pilih / Lepas Drag Kanan'}
                                </button>
                              ) : (
                                <span
                                  className={`italic text-slate-400 ${
                                    drawTableSize === 'kecil' ? 'text-[10px]' : ''
                                  }`}
                                >
                                  Belum Cabut Undi
                                </span>
                              )}
                            </td>

                            {/* Status & Keterangan */}
                            <td
                              className={`${cellPad} align-middle hidden md:table-cell ${
                                drawTableSize === 'besar' ? 'text-xs sm:text-sm' : ''
                              }`}
                            >
                              <div>
                                {match.isBay ? (
                                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                                    Lolos BAY
                                  </span>
                                ) : match.matchType === 'perebutan_juara_3_4_cabut_undi' ? (
                                  match.winnerSide !== 'none' ? (
                                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                      Juara 3 (Undi): <JalurName name={match.winnerJalurName} />
                                    </span>
                                  ) : (
                                    <span className="font-semibold text-purple-700 dark:text-purple-300">
                                      Tidak Hilir · Hanya Cabut Undi
                                    </span>
                                  )
                                ) : isCurrentlyRacing ? (
                                  <span className="font-bold text-red-600 dark:text-amber-300">
                                    Sedang Berpacu
                                  </span>
                                ) : match.winnerSide !== 'none' ? (
                                  <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                    Menang: <JalurName name={match.winnerJalurName} />
                                  </span>
                                ) : (
                                  <span className="text-slate-500">Menunggu Hasil</span>
                                )}
                              </div>
                              {editingNoteMatchId === match.id ? (
                                <div className="mt-1 flex items-center gap-1">
                                  <input
                                    type="text"
                                    value={noteDraft}
                                    onChange={(e) => setNoteDraft(e.target.value)}
                                    className="px-2 py-1 text-[11px] border rounded w-36 bg-white dark:bg-slate-900"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => void handleSaveMatchNote(match.id)}
                                    className="px-2 py-1 text-[10px] font-bold bg-amber-400 text-slate-950 rounded cursor-pointer"
                                  >
                                    OK
                                  </button>
                                </div>
                              ) : Boolean(match.keterangan?.trim()) || isAdminMode ? (
                                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                                  {Boolean(match.keterangan?.trim()) && (
                                    <span className="truncate max-w-[160px]">
                                      {match.keterangan}
                                    </span>
                                  )}
                                  {isAdminMode && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingNoteMatchId(match.id);
                                        setNoteDraft(match.keterangan || '');
                                      }}
                                      title={match.keterangan?.trim() ? 'Edit catatan hilir' : 'Tambah catatan hilir'}
                                      className="inline-flex items-center gap-1 text-slate-400 hover:text-amber-500 cursor-pointer"
                                    >
                                      <MessageSquareText className="w-3 h-3" />
                                      {!match.keterangan?.trim() && (
                                        <span className="text-[10px]">+ Catatan</span>
                                      )}
                                    </button>
                                  )}
                                </div>
                              ) : null}
                              <button
                                type="button"
                                onClick={() =>
                                  setSharePayload(
                                    buildMatchSharePayload(event, match, {
                                      useAlphabetOnly: jalurUseAlphabetOnly,
                                      textTransform: jalurTextTransform,
                                    })
                                  )
                                }
                                title="Bagikan hilir ini ke WhatsApp & Media Sosial"
                                className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                              >
                                <Share2 className="w-3 h-3 shrink-0" />
                                <span>Bagikan Hilir</span>
                              </button>
                            </td>

                            {/* Admin Actions */}
                            {isAdminMode && (
                              <td
                                className={`${cellPad} align-middle text-right whitespace-nowrap ${
                                  drawTableSize === 'kecil' ? 'hidden md:table-cell' : ''
                                }`}
                              >
                                {renderAdminButtons(false)}
                              </td>
                            )}
                          </tr>

                          {/* Mobile Admin Actions Row when table size is Kecil (keeps Kiri | Hilir | Kanan edge-to-edge on phone screens) */}
                          {isAdminMode && drawTableSize === 'kecil' && (
                            <tr className="md:hidden bg-slate-50/70 dark:bg-slate-900/50">
                              <td colSpan={3} className="px-2 py-1.5">
                                {renderAdminButtons(true)}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* Card View */
            <div ref={drawResultsRef} className="space-y-4">
              {filteredRoundMatches.map((match) => {
                const hasKiri = Boolean(match.jalurKiriId);
                const hasKanan = Boolean(match.jalurKananId);
                const isCurrentlyRacing =
                  Boolean(match.isRacing) &&
                  !match.isBay &&
                  hasKiri &&
                  hasKanan &&
                  match.winnerSide === 'none';
                const kiriWon =
                  match.winnerSide === 'kiri' || (match.winnerSide === 'bay' && hasKiri);
                const kananWon = match.winnerSide === 'kanan';
                const isCabutUndiOnly = match.matchType === 'perebutan_juara_3_4_cabut_undi';
                const matchTypeTag =
                  match.matchType === 'perebutan_juara_2'
                    ? 'Perebutan Juara 2'
                    : match.matchType === 'perebutan_juara_3_4'
                    ? 'Perebutan Juara 3 & 4'
                    : isCabutUndiOnly
                    ? 'Juara 3 & 4 · Tidak Hilir (Cabut Undi)'
                    : match.matchType === 'final_segitiga'
                    ? 'Final Segitiga'
                    : '';
                return (
                  <div
                    key={match.id}
                    id={`draw-match-${match.id}`}
                    className={`rounded-xl p-4 sm:p-5 space-y-3 border transition-all ${
                      isCurrentlyRacing
                        ? 'animate-racing-glow bg-amber-50/50 dark:bg-amber-950/20 border-amber-400 shadow-lg -translate-y-0.5'
                        : highlightedMatchId === match.id
                        ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-400 ring-2 ring-amber-400/50'
                        : 'bg-white dark:bg-[#0F172A] border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800 pb-2">
                      <div className="flex items-center gap-2.5">
                        <div className="inline-flex flex-col items-center px-2.5 py-1 rounded-lg bg-theme-soft border border-slate-200 dark:border-slate-800 leading-none">
                          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                            Hilir ke
                          </span>
                          <span className="font-display text-lg font-extrabold text-theme-primary tabular-nums mt-0.5">
                            {match.matchOrder}
                          </span>
                        </div>
                        <span className="font-mono font-bold text-theme-accent">
                          Putaran {match.roundNumber}
                          {matchTypeTag ? ` · ${matchTypeTag}` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 font-semibold ${
                            isCurrentlyRacing
                              ? 'text-red-600 dark:text-amber-300 font-bold'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {isCurrentlyRacing && (
                            <span className="w-2 h-2 rounded-full bg-red-600 animate-racing-lamp" />
                          )}
                          <span>
                            {match.winnerSide !== 'none' ? (
                              <>
                                {isCabutUndiOnly ? 'Juara 3 Undi' : 'Pemenang'}:{' '}
                                <JalurName name={match.winnerJalurName} />
                              </>
                            ) : isCabutUndiOnly ? (
                              'Tidak Hilir · Cabut Undi'
                            ) : isCurrentlyRacing ? (
                              'Sedang Berpacu'
                            ) : (
                              'Terjadwal'
                            )}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSharePayload(
                              buildMatchSharePayload(event, match, {
                                useAlphabetOnly: jalurUseAlphabetOnly,
                                textTransform: jalurTextTransform,
                              })
                            )
                          }
                          title="Bagikan hilir ini ke WhatsApp & Media Sosial"
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Share2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          <span>Bagikan</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-11 gap-3 items-center">
                      <div className="sm:col-span-5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50">
                        <p className="text-[10px] font-bold uppercase text-red-600">Jalan Kiri</p>
                        {hasKiri ? (
                          <>
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => onOpenJalurProfile?.(match.jalurKiriId)}
                                className={`font-display text-base sm:text-lg font-extrabold hover:underline text-left cursor-pointer ${
                                  kiriWon ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-white'
                                }`}
                              >
                                <JalurName name={match.jalurKiriName} />
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleFavorite(match.jalurKiriId)}
                                aria-label={
                                  isFavorite(match.jalurKiriId)
                                    ? `Hapus ${match.jalurKiriName} dari favorit`
                                    : `Favoritkan ${match.jalurKiriName}`
                                }
                                className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                              >
                                <Star
                                  className={`w-4 h-4 ${
                                    isFavorite(match.jalurKiriId)
                                      ? 'text-amber-500 fill-amber-400'
                                      : 'text-slate-400 hover:text-amber-500'
                                  }`}
                                />
                              </button>
                            </div>
                            <p className="text-xs text-slate-500">{match.jalurKiriAsal}</p>
                          </>
                        ) : (
                          <p className="text-xs italic text-slate-400">Belum Cabut Undi</p>
                        )}
                      </div>

                      <div className="sm:col-span-1 text-center font-display font-extrabold text-lg text-theme-primary">
                        VS
                      </div>

                      <div className="sm:col-span-5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50">
                        <p className="text-[10px] font-bold uppercase text-amber-600">Jalan Kanan</p>
                        {match.isBay ? (
                          <p className="font-display text-base font-bold text-amber-600">BAY (Tanpa Lawan)</p>
                        ) : hasKanan ? (
                          <>
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => onOpenJalurProfile?.(match.jalurKananId)}
                                className={`font-display text-base sm:text-lg font-extrabold hover:underline text-left cursor-pointer ${
                                  kananWon ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-white'
                                }`}
                              >
                                <JalurName name={match.jalurKananName} />
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleFavorite(match.jalurKananId)}
                                aria-label={
                                  isFavorite(match.jalurKananId)
                                    ? `Hapus ${match.jalurKananName} dari favorit`
                                    : `Favoritkan ${match.jalurKananName}`
                                }
                                className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                              >
                                <Star
                                  className={`w-4 h-4 ${
                                    isFavorite(match.jalurKananId)
                                      ? 'text-amber-500 fill-amber-400'
                                      : 'text-slate-400 hover:text-amber-500'
                                  }`}
                                />
                              </button>
                            </div>
                            <p className="text-xs text-slate-500">{match.jalurKananAsal}</p>
                          </>
                        ) : (
                          <p className="text-xs italic text-slate-400">Belum Cabut Undi</p>
                        )}
                      </div>
                    </div>

                    {!isAdminMode &&
                      !match.isBay &&
                      hasKiri &&
                      hasKanan &&
                      match.winnerSide === 'none' &&
                      onPredictMatch && (() => {
                        const myPred = myPredByMatchId.get(match.id);
                        const busy = predBusyMatchId === match.id;
                        return (
                          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                              {predStatus.isOpen ? (
                                <Swords className="w-3.5 h-3.5 text-theme-accent" />
                              ) : (
                                <Lock className="w-3.5 h-3.5 text-amber-600" />
                              )}
                              <span>
                                {predStatus.isOpen
                                  ? myPred ? (
                                      <>
                                        Tebakan Anda:{' '}
                                        <JalurName name={myPred.predictedJalurName} />
                                      </>
                                    )
                                  : 'Tebak Pemenang Hilir Ini'
                                  : predStatus.label}
                              </span>
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={!predStatus.isOpen || busy}
                                onClick={() =>
                                  onPredictMatch(event.id, match.id, match.jalurKiriId)
                                }
                                className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                                  myPred?.predictedJalurId === match.jalurKiriId
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : predStatus.isOpen
                                    ? 'bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700 hover:border-amber-500 cursor-pointer'
                                    : 'bg-slate-100 dark:bg-slate-900/50 text-slate-400 border-slate-200 dark:border-slate-800 cursor-not-allowed'
                                }`}
                              >
                                Tebak Kiri
                              </button>
                              <button
                                type="button"
                                disabled={!predStatus.isOpen || busy}
                                onClick={() =>
                                  onPredictMatch(event.id, match.id, match.jalurKananId)
                                }
                                className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                                  myPred?.predictedJalurId === match.jalurKananId
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : predStatus.isOpen
                                    ? 'bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-700 hover:border-amber-500 cursor-pointer'
                                    : 'bg-slate-100 dark:bg-slate-900/50 text-slate-400 border-slate-200 dark:border-slate-800 cursor-not-allowed'
                                }`}
                              >
                                Tebak Kanan
                              </button>
                            </div>
                          </div>
                        );
                      })()}

                    {isAdminMode && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                        {(match.matchType === 'perebutan_juara_3_4' ||
                          match.matchType === 'perebutan_juara_3_4_cabut_undi') &&
                          !match.isBay && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleToggleCabutUndi(match)}
                              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                                isCabutUndiOnly
                                  ? 'bg-purple-700 text-white border-purple-700'
                                  : 'border-purple-400 text-purple-700 dark:text-purple-300'
                              }`}
                            >
                              {isCabutUndiOnly ? 'Mode Pacu Hilir' : 'Tidak Hilir (Cabut Undi)'}
                            </button>
                          )}
                        {match.winnerSide !== 'kiri' && match.winnerSide !== 'kanan' && (
                          <button
                            type="button"
                            onClick={() => handleOpenEditMatchModal(match, hasKiri ? 'kanan' : 'kiri')}
                            className="px-3 py-1.5 text-xs font-bold bg-amber-400 text-slate-950 rounded-lg cursor-pointer"
                          >
                            Isi / Ubah Undian
                          </button>
                        )}
                        {!match.isBay && hasKiri && !hasKanan && (
                          <button
                            type="button"
                            onClick={() => void handleMarkAsBay(match.id)}
                            className="px-3 py-1.5 text-xs font-medium border rounded-lg cursor-pointer"
                          >
                            Jadikan BAY
                          </button>
                        )}
                        {!match.isBay && hasKiri && hasKanan && (
                          <>
                            {isCabutUndiOnly ? (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void handleAcakCabutUndi(match)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold bg-purple-600 text-white rounded-lg cursor-pointer"
                              >
                                <Shuffle className="w-3.5 h-3.5" />
                                <span>Acak Undi</span>
                              </button>
                            ) : (
                              match.winnerSide === 'none' && (
                                <label
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer select-none ${
                                    isCurrentlyRacing
                                      ? 'bg-red-600 text-white border-red-600'
                                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isCurrentlyRacing}
                                    onChange={() =>
                                      void handleToggleRacing(match.id, !match.isRacing)
                                    }
                                    className="w-3.5 h-3.5 accent-amber-300 cursor-pointer"
                                  />
                                  <span>Sedang Berpacu</span>
                                </label>
                              )
                            )}
                            <button
                              type="button"
                              onClick={() => void handleSetWinner(match.id, 'kiri')}
                              className="px-3 py-1.5 text-xs font-bold bg-emerald-700 text-white rounded-lg cursor-pointer"
                            >
                              {isCabutUndiOnly ? 'Menang Undi Kiri' : 'Menang Kiri'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSetWinner(match.id, 'kanan')}
                              className="px-3 py-1.5 text-xs font-bold bg-emerald-700 text-white rounded-lg cursor-pointer"
                            >
                              {isCabutUndiOnly ? 'Menang Undi Kanan' : 'Menang Kanan'}
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== D. STATISTIK JALAN TAB (#19d) ==================== */}
      {subTab === 'statistik' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-500">Menang Jalan Kiri</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-red-600 dark:text-red-400 tabular-nums">
                {laneStats.kiriWins} ({laneStats.kiriPct}%)
              </p>
            </div>
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-500">Menang Jalan Kanan</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                {laneStats.kananWins} ({laneStats.kananPct}%)
              </p>
            </div>
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-500">Total Hilir Tuntas</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {laneStats.totalDecided}
              </p>
            </div>
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <p className="text-xs text-slate-500">BAY / Menunggu</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-theme-primary tabular-nums">
                {laneStats.bayCount} / {laneStats.pendingCount}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Perbandingan Dominasi Jalan Kiri vs Jalan Kanan
            </h2>
            <div className="w-full h-4 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
              <div
                className="bg-red-600 h-full transition-all"
                style={{ width: `${laneStats.kiriPct || 50}%` }}
              />
              <div
                className="bg-amber-500 h-full transition-all"
                style={{ width: `${laneStats.kananPct || 50}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-red-600 dark:text-red-400">Jalan Kiri: {laneStats.kiriPct}%</span>
              <span className="text-amber-600 dark:text-amber-400">Jalan Kanan: {laneStats.kananPct}%</span>
            </div>

            <div className="overflow-x-auto pt-3">
              <table className="w-full text-left border-collapse min-w-[480px] text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70">
                    <th className="py-2.5 px-4">Putaran</th>
                    <th className="py-2.5 px-4 text-right">Hilir</th>
                    <th className="py-2.5 px-4 text-right">Menang Kiri</th>
                    <th className="py-2.5 px-4 text-right">Menang Kanan</th>
                    <th className="py-2.5 px-4 text-right">BAY</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {laneStats.byRound.map((row) => (
                    <tr key={row.round.id}>
                      <td className="py-2.5 px-4 font-semibold">
                        Hari {row.round.dayNumber || 1} · {row.round.roundName}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums">{row.total}</td>
                      <td className="py-2.5 px-4 text-right text-red-600 dark:text-red-400 font-bold tabular-nums">
                        {row.kiri}
                      </td>
                      <td className="py-2.5 px-4 text-right text-amber-600 dark:text-amber-400 font-bold tabular-nums">
                        {row.kanan}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums">{row.bay}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== E. PRESTASI / RANKING JUARA TAB (#19e) ==================== */}
      {subTab === 'prestasi' && (
        <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-500" />
                <span>Prestasi &amp; Ranking Juara {event.namaIven}</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pemenang podium otomatis terisi dari pemenang hilir terakhir, tersinkron ke profil jalur beserta foto iven, dan tetap dapat diubah oleh Admin.
              </p>
            </div>
            {isAdminMode && onManageChampions && (
              <button
                type="button"
                onClick={onManageChampions}
                className="px-4 py-2 text-xs font-bold rounded-lg bg-theme-primary cursor-pointer"
              >
                Kelola / Ubah Juara Podium
              </button>
            )}
          </div>

          {rankedChampions.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
              <Award className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Ranking Juara belum ditetapkan untuk iven ini.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[520px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-xs font-semibold">
                    <th className="py-3 px-4">Peringkat</th>
                    <th className="py-3 px-4">Nama Jalur</th>
                    <th className="py-3 px-4">Asal Daerah</th>
                    <th className="py-3 px-4 text-right">Keterangan / Hadiah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {rankedChampions.map((entry) => {
                    const j = jalurById.get(entry.jalurId);
                    return (
                      <tr key={`${entry.rank}-${entry.jalurId}`} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                        <td className="py-3 px-4 font-display font-extrabold text-amber-600 dark:text-amber-400">
                          Juara {entry.rank}
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => entry.jalurId && onOpenJalurProfile?.(entry.jalurId)}
                            className="font-bold text-theme-primary hover:underline cursor-pointer"
                          >
                            <JalurName name={entry.jalurName} />
                          </button>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                          {j ? `${j.desaAsal}, ${j.kecamatanAsal}` : '-'}
                        </td>
                        <td className="py-3 px-4 text-right text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          {entry.hadiah || (entry.rank === 1 ? 'Piala Bergilir & Juara Utama' : `Podium #${entry.rank}`)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ==================== F. CETAK UNDIAN TAB (#19f & #21) ==================== */}
      {subTab === 'cetak' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Cetak &amp; Ekspor Undian (PDF &amp; Gambar PNG)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Jalur pemenang ditampilkan dengan teks hijau tebal tanpa kotak pembatas.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Cakupan Ekspor"
                  value={pdfScopeValue}
                  onChange={(e) => setPdfScopeValue(e.target.value)}
                  className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                >
                  <option value="round">Putaran Ini (Put. {selectedRoundNum})</option>
                  {availableDays.map((dayNum) => (
                    <option key={dayNum} value={`day:${dayNum}`}>
                      Hari ke-{dayNum} (Semua Putaran)
                    </option>
                  ))}
                  <option value="all">Semua Hari (Seluruh Iven)</option>
                </select>

                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-theme-primary cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Ekspor PDF</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadImage}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>Ekspor Gambar PNG</span>
                </button>

                {isAdminMode && (
                  <button
                    type="button"
                    onClick={() => setWatermarkModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                  >
                    <Stamp className="w-3.5 h-3.5 text-theme-accent" />
                    <span>Setting Kop &amp; PDF</span>
                  </button>
                )}
              </div>
            </div>

            {/* Clean Printable Preview Table (Green bold text winners!) */}
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-left border-collapse min-w-[540px] text-xs sm:text-sm">
                <thead>
                  <tr className="bg-theme-primary text-white">
                    <th className="py-2.5 px-4">Jalan Kiri</th>
                    <th className="py-2.5 px-2 text-center w-16">Hilir</th>
                    <th className="py-2.5 px-4">Jalan Kanan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {currentRoundMatches.map((m) => {
                    const kiriWon =
                      m.winnerSide === 'kiri' || (m.winnerSide === 'bay' && Boolean(m.jalurKiriId));
                    const kananWon = m.winnerSide === 'kanan';
                    return (
                      <tr key={m.id}>
                        <td className="py-2.5 px-4">
                          <span
                            className={`font-display text-sm sm:text-base font-extrabold ${
                              kiriWon
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {m.jalurKiriName ? (
                              <JalurName name={m.jalurKiriName} />
                            ) : (
                              'Belum Cabut Undi'
                            )}
                          </span>
                          {m.jalurKiriAsal && (
                            <span className="block text-[11px] text-slate-500">{m.jalurKiriAsal}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono font-bold text-theme-primary tabular-nums bg-theme-soft">
                          {m.matchType === 'perebutan_juara_3_4_cabut_undi' && (
                            <span className="block text-[9px] font-sans font-bold uppercase text-purple-700 dark:text-purple-300">
                              Juara 3-4 Undi
                            </span>
                          )}
                          {m.matchType === 'perebutan_juara_3_4' && (
                            <span className="block text-[9px] font-sans font-bold uppercase text-sky-700 dark:text-sky-300">
                              Juara 3-4
                            </span>
                          )}
                          {m.matchType === 'perebutan_juara_2' && (
                            <span className="block text-[9px] font-sans font-bold uppercase text-amber-700 dark:text-amber-300">
                              Juara 2
                            </span>
                          )}
                          <span className="block text-[9px] font-sans font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 leading-none">
                            Hilir ke
                          </span>
                          <span className="block font-display text-lg sm:text-xl font-extrabold leading-tight">
                            {m.matchOrder}
                          </span>
                        </td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`font-display text-sm sm:text-base font-extrabold ${
                              kananWon
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : m.isBay
                                ? 'text-amber-600'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {m.isBay ? (
                              'BAY (Tanpa Lawan)'
                            ) : m.jalurKananName ? (
                              <JalurName name={m.jalurKananName} />
                            ) : (
                              'Belum Cabut Undi'
                            )}
                          </span>
                          {!m.isBay && m.jalurKananAsal && (
                            <span className="block text-[11px] text-slate-500">{m.jalurKananAsal}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Admin Import Hasil Undian (#21) */}
          {isAdminMode && currentRoundObj && (
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-theme-accent" />
                    <span>Import Hasil Undian ke Putaran {selectedRoundNum} (Admin)</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tempel teks baris (misal: &ldquo;1. Tuah Keramat vs Siposan Rimbo | kiri&rdquo;) atau unggah file Excel (.xlsx/.xls), .csv, .txt, atau .json.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
                  <Upload className="w-3.5 h-3.5 text-theme-accent" />
                  <span>Pilih File (.xlsx/.csv/.json/.txt)</span>
                  <input
                    type="file"
                    accept=".txt,.csv,.json,.xlsx,.xls"
                    onChange={(e) => void handleImportFile(e)}
                    className="hidden"
                  />
                </label>
              </div>

              <textarea
                rows={5}
                value={importText}
                onChange={(e) => {
                  setImportText(e.target.value);
                  setParsedImportRows(parseDrawImportText(e.target.value, allJalur));
                }}
                placeholder={`Contoh:\n1. Tuah Keramat vs Siposan Rimbo | kiri\n2. Pulau Laghe vs BAY`}
                className="w-full px-3.5 py-2.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              />

              {parsedImportRows.length > 0 && (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Terdeteksi {parsedImportRows.length} baris hilir siap diimpor:
                  </p>
                  <div className="max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {parsedImportRows.map((row, idx) => (
                      <div key={idx} className="px-3 py-2 flex items-center justify-between gap-2">
                        <span>
                          <strong>Hilir #{row.matchOrder}:</strong> {row.kiriName || '-'} vs{' '}
                          {row.isBay ? 'BAY' : row.kananName || '-'}
                        </span>
                        <span className="font-semibold text-emerald-600">
                          {row.winnerSide === 'none' ? 'Menunggu' : `Menang: ${row.winnerSide}`}
                        </span>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={importingDraw}
                    onClick={() => void handleConfirmImportDraw()}
                    className="px-4 py-2 text-xs font-bold rounded-lg bg-theme-primary disabled:opacity-50 cursor-pointer"
                  >
                    {importingDraw
                      ? 'Mengimpor...'
                      : `Impor ${parsedImportRows.length} Baris ke Putaran ${selectedRoundNum}`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Gallery Lightbox */}
      {galleryLightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setGalleryLightbox(null)}
        >
          <div onClick={(e) => e.stopPropagation()} className="max-w-3xl w-full bg-white dark:bg-[#0F172A] rounded-2xl overflow-hidden">
            <img
              src={galleryLightbox.imageUrl}
              alt={galleryLightbox.caption}
              className="w-full max-h-[75vh] object-contain bg-black"
            />
            <div className="p-4 flex items-center justify-between text-xs">
              <span>{galleryLightbox.caption}</span>
              <button type="button" onClick={() => setGalleryLightbox(null)} className="font-bold cursor-pointer">
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD NEW HARI & PUTARAN MODAL */}
      {addRoundModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="w-full max-w-md bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden shadow-2xl">
            <div className="h-1 bg-theme-stripe" />
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-base font-bold">Tambah Hari &amp; Putaran Baru</h2>
              <button type="button" onClick={() => setAddRoundModalOpen(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitNewRound} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Hari ke-</label>
                  <input
                    type="number"
                    min={1}
                    max={SCHEMA_LIMITS.DAY_NUMBER_MAX}
                    required
                    value={newRoundDay}
                    onChange={(e) => setNewRoundDay(e.target.value)}
                    className="w-full px-3 py-2 text-sm border rounded-lg bg-slate-50 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Putaran ke-</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    required
                    value={newRoundNum}
                    onChange={(e) => setNewRoundNum(e.target.value)}
                    className="w-full px-3 py-2 text-sm border rounded-lg bg-slate-50 dark:bg-slate-900"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Nama Putaran</label>
                <input
                  type="text"
                  required
                  value={newRoundName}
                  onChange={(e) => setNewRoundName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border rounded-lg bg-slate-50 dark:bg-slate-900"
                />
              </div>
              {addRoundError && <p className="text-xs text-red-600">{addRoundError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddRoundModalOpen(false)}
                  className="px-4 py-2 text-xs rounded-lg border cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-theme-primary cursor-pointer"
                >
                  Buat Putaran
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MANUAL MATCH MODAL */}
      {manualModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl">
            <div className="h-1 bg-theme-stripe" />
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-base font-bold">
                Tambah Hilir (Putaran ke-{selectedRoundNum})
              </h2>
              <button type="button" onClick={() => setManualModalOpen(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateManualMatch} className="p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Nomor Hilir</label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    required
                    value={manualMatchOrder}
                    onChange={(e) => setManualMatchOrder(e.target.value)}
                    className="w-32 px-3 py-2 text-sm font-mono border rounded-lg bg-slate-50 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Jenis Hilir</label>
                  <select
                    value={manualMatchType}
                    onChange={(e) => setManualMatchType(e.target.value as MatchType)}
                    className="w-full px-3 py-2 text-sm border rounded-lg bg-slate-50 dark:bg-slate-900"
                  >
                    <option value="regular">Reguler / Final</option>
                    <option value="final_segitiga">Final Segitiga (3 Jalur)</option>
                    <option value="perebutan_juara_3_4">Perebutan Juara 3 &amp; 4 (Pacu Hilir)</option>
                    <option value="perebutan_juara_3_4_cabut_undi">
                      Perebutan Juara 3 &amp; 4 (Tidak Hilir · Cabut Undi)
                    </option>
                    <option value="perebutan_juara_2">Perebutan Juara 2</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <SearchableJalurPicker
                  label="Jalan Kiri"
                  searchQuery={manualKiriSearch}
                  onSearchChange={setManualKiriSearch}
                  selectedValue={manualKiriId}
                  onSelect={(val) => {
                    setManualKiriId(val);
                    if (val && manualKananChoice === val) setManualKananChoice('');
                  }}
                  specialOptions={[{ value: '', title: 'Belum Cabut Undi', subtitle: 'Kosongkan Jalan Kiri' }]}
                  groups={
                    secondaryModalPool.length > 0
                      ? [
                          { label: 'Jalur Lolos Putaran Sebelumnya', items: primaryModalPool },
                          { label: 'Peserta Iven Lainnya', items: secondaryModalPool },
                        ]
                      : [{ label: 'Daftar Jalur Peserta', items: primaryModalPool }]
                  }
                  scheduledIds={scheduledJalurIdsInRound}
                />
                <SearchableJalurPicker
                  label="Jalan Kanan"
                  searchQuery={manualKananSearch}
                  onSearchChange={setManualKananSearch}
                  selectedValue={manualKananChoice}
                  onSelect={setManualKananChoice}
                  specialOptions={[
                    { value: '', title: 'Belum Cabut Undi', subtitle: 'Kosongkan Jalan Kanan' },
                    { value: '__BAY__', title: 'BAY (Tanpa Lawan)', subtitle: 'Jalan Kiri lolos BAY' },
                  ]}
                  groups={
                    secondaryModalPool.length > 0
                      ? [
                          {
                            label: 'Jalur Lolos Putaran Sebelumnya',
                            items: primaryModalPool.filter((j) => j.id !== manualKiriId),
                          },
                          {
                            label: 'Peserta Iven Lainnya',
                            items: secondaryModalPool.filter((j) => j.id !== manualKiriId),
                          },
                        ]
                      : [
                          {
                            label: 'Daftar Lawan Peserta',
                            items: primaryModalPool.filter((j) => j.id !== manualKiriId),
                          },
                        ]
                  }
                  scheduledIds={scheduledJalurIdsInRound}
                />
              </div>
              <input
                type="text"
                value={manualNote}
                onChange={(e) => setManualNote(e.target.value)}
                placeholder="Catatan tambahan (opsional)"
                className="w-full px-3 py-2 text-sm border rounded-lg bg-slate-50 dark:bg-slate-900"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setManualModalOpen(false)}
                  className="px-4 py-2 text-xs rounded-lg border cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-theme-primary cursor-pointer"
                >
                  Tambahkan Hilir
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ATUR JUMLAH JALUR MODAL */}
      {slotsModalOpen && currentRoundObj && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="w-full max-w-md bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden shadow-2xl">
            <div className="h-1 bg-theme-stripe" />
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-base font-bold">
                Atur Jumlah Jalur (Putaran {currentRoundObj.roundNumber})
              </h2>
              <button type="button" onClick={() => setSlotsModalOpen(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitSlots} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Jumlah Jalur di Putaran Ini</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  required
                  value={slotsJalurCount}
                  onChange={(e) => setSlotsJalurCount(e.target.value)}
                  className="w-full px-3.5 py-2 text-base font-mono font-bold border rounded-lg bg-slate-50 dark:bg-slate-900"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  {participatingJalur.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSlotsJalurCount(String(participatingJalur.length))}
                      className="px-2.5 py-1 text-xs border rounded cursor-pointer"
                    >
                      Sesuai Terdaftar ({participatingJalur.length})
                    </button>
                  )}
                  {selectedRoundNum > 1 && previousRoundWinners.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSlotsJalurCount(String(previousRoundWinners.length))}
                      className="px-2.5 py-1 text-xs border rounded text-amber-700 dark:text-amber-300 cursor-pointer"
                    >
                      Lolos Putaran {selectedRoundNum - 1} ({previousRoundWinners.length})
                    </button>
                  )}
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSlotsModalOpen(false)}
                  className="px-4 py-2 text-xs rounded-lg border cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-theme-primary cursor-pointer"
                >
                  Buat Tabel Hilir
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT TABLE SLOT MODAL */}
      {editMatchTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl">
            <div className="h-1 bg-theme-stripe" />
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-base font-bold">
                Isi / Ubah Hilir ke-{editMatchTarget.matchOrder}
              </h2>
              <button type="button" onClick={() => setEditMatchTarget(null)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitEditMatch} className="p-6 space-y-5">
              <div>
                <label className="block text-xs font-medium mb-1">Nomor Hilir</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  required
                  value={editMatchOrder}
                  onChange={(e) => setEditMatchOrder(e.target.value)}
                  className="w-32 px-3 py-2 text-sm font-mono border rounded-lg bg-slate-50 dark:bg-slate-900"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className={editMatchFocusSide === 'kiri' ? 'ring-1 ring-amber-400 rounded-xl p-2' : 'p-2'}>
                  <SearchableJalurPicker
                    label="Jalan Kiri"
                    searchQuery={editKiriSearch}
                    onSearchChange={setEditKiriSearch}
                    selectedValue={editKiriId}
                    onSelect={(val) => {
                      setEditKiriId(val);
                      if (val && editKananChoice === val) setEditKananChoice('');
                    }}
                    specialOptions={[{ value: '', title: 'Kosongkan Jalan Kiri', subtitle: 'Belum cabut undi' }]}
                    groups={
                      secondaryModalPool.length > 0
                        ? [
                            { label: 'Jalur Lolos Putaran Sebelumnya', items: primaryModalPool },
                            { label: 'Peserta Lainnya', items: secondaryModalPool },
                          ]
                        : [{ label: 'Daftar Jalur Peserta', items: primaryModalPool }]
                    }
                    scheduledIds={scheduledJalurIdsInRound}
                  />
                </div>
                <div className={editMatchFocusSide === 'kanan' ? 'ring-1 ring-amber-400 rounded-xl p-2' : 'p-2'}>
                  <SearchableJalurPicker
                    label="Jalan Kanan"
                    searchQuery={editKananSearch}
                    onSearchChange={setEditKananSearch}
                    selectedValue={editKananChoice}
                    onSelect={setEditKananChoice}
                    specialOptions={[
                      { value: '', title: 'Kosongkan Jalan Kanan', subtitle: 'Belum cabut undi' },
                      { value: '__BAY__', title: 'Jadikan BAY', subtitle: 'Lolos tanpa lawan' },
                    ]}
                    groups={
                      secondaryModalPool.length > 0
                        ? [
                            {
                              label: 'Jalur Lolos Putaran Sebelumnya',
                              items: primaryModalPool.filter((j) => j.id !== editKiriId),
                            },
                            {
                              label: 'Peserta Lainnya',
                              items: secondaryModalPool.filter((j) => j.id !== editKiriId),
                            },
                          ]
                        : [
                            {
                              label: 'Daftar Lawan Peserta',
                              items: primaryModalPool.filter((j) => j.id !== editKiriId),
                            },
                          ]
                    }
                    scheduledIds={scheduledJalurIdsInRound}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditMatchTarget(null)}
                  className="px-4 py-2 text-xs rounded-lg border cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-amber-400 text-slate-950 cursor-pointer"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ASSIGN OPPONENT MODAL */}
      {assignTargetMatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl">
            <div className="h-1 bg-theme-stripe" />
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-base font-bold">
                Cabut Undi Lawan (Hilir #{assignTargetMatch.matchOrder})
              </h2>
              <button type="button" onClick={() => setAssignTargetMatch(null)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmAssignOpponent} className="p-6 space-y-4">
              <SearchableJalurPicker
                label="Pilih Jalan Kanan"
                searchQuery={assignKananSearch}
                onSearchChange={setAssignKananSearch}
                selectedValue={assignKananId}
                onSelect={setAssignKananId}
                specialOptions={[{ value: '__BAY__', title: 'Jadikan BAY', subtitle: 'Lolos tanpa lawan' }]}
                groups={[
                  { label: 'Menunggu Lawan', items: assignOpponentPools.waiting },
                  { label: 'Peserta Iven', items: assignOpponentPools.otherParticipants },
                  { label: 'Semua Jalur', items: assignOpponentPools.rest },
                ]}
                scheduledIds={scheduledJalurIdsInRound}
                waitingIds={waitingSoloJalurIdsInRound}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAssignTargetMatch(null)}
                  className="px-4 py-2 text-xs rounded-lg border cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busyAction || !assignKananId}
                  className="px-4 py-2 text-xs font-bold rounded-lg bg-amber-400 text-slate-950 cursor-pointer"
                >
                  Tetapkan Lawan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* WATERMARK SETTINGS MODAL */}
      <WatermarkSettingsModal
        open={watermarkModalOpen}
        config={watermarkConfig}
        onClose={() => setWatermarkModalOpen(false)}
        onSaved={(updated) => setWatermarkConfig(updated)}
      />

      <ShareModal payload={sharePayload} onClose={() => setSharePayload(null)} />
    </div>
  );
}

interface SearchableJalurPickerProps {
  label: string;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  selectedValue: string;
  onSelect: (val: string) => void;
  specialOptions?: { value: string; title: string; subtitle: string }[];
  groups: { label: string; items: Jalur[] }[];
  scheduledIds?: Set<string>;
  waitingIds?: Set<string>;
}

function SearchableJalurPicker({
  label,
  searchQuery,
  onSearchChange,
  selectedValue,
  onSelect,
  specialOptions = [],
  groups,
  scheduledIds,
  waitingIds,
}: SearchableJalurPickerProps) {
  const q = searchQuery.trim().toLowerCase();
  const matchesQuery = (j: Jalur) => {
    if (!q) return true;
    return (
      j.namaJalur.toLowerCase().includes(q) ||
      j.desaAsal.toLowerCase().includes(q) ||
      j.kecamatanAsal.toLowerCase().includes(q) ||
      (j.kabupatenAsal || '').toLowerCase().includes(q)
    );
  };

  const filteredGroups = groups
    .map((g) => ({ label: g.label, items: g.items.filter(matchesQuery) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="space-y-2">
      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">{label}</label>
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Cari nama jalur atau desa..."
          className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900"
        />
      </div>
      <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
        {!q &&
          specialOptions.map((opt) => (
            <button
              key={opt.value || '__empty__'}
              type="button"
              onClick={() => onSelect(opt.value)}
              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between cursor-pointer ${
                selectedValue === opt.value ? 'bg-theme-soft font-bold' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <div>
                <p className="text-theme-accent font-semibold">{opt.title}</p>
                <p className="text-[11px] text-slate-500">{opt.subtitle}</p>
              </div>
              {selectedValue === opt.value && <Check className="w-3.5 h-3.5 text-theme-primary" />}
            </button>
          ))}
        {filteredGroups.map((group) => (
          <div key={group.label}>
            <div className="px-3 py-1 text-[10px] font-bold uppercase text-slate-500 bg-slate-100 dark:bg-slate-950 sticky top-0">
              {group.label} ({group.items.length})
            </div>
            {group.items.map((j) => {
              const active = selectedValue === j.id;
              const isWait = waitingIds?.has(j.id);
              const isSched = scheduledIds?.has(j.id);
              return (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => onSelect(j.id)}
                  className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between cursor-pointer ${
                    active ? 'bg-theme-soft font-bold' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold">
                      <JalurName name={j.namaJalur} />
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {j.desaAsal}, {j.kecamatanAsal}
                    </p>
                  </div>
                  <span className="text-[10px] text-slate-500 shrink-0">
                    {isWait ? 'Menunggu' : isSched ? 'Terjadwal' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
