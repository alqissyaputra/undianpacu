import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crown,
  Download,
  Hash,
  Layers,
  LayoutGrid,
  MessageSquareText,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Stamp,
  Swords,
  Table2,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  assignMatchOpponent,
  createManualMatch,
  createNextRound,
  crownEventChampion,
  deletePacuMatch,
  fetchEventDraw,
  renamePacuRound,
  setMatchRacing,
  setMatchWinner,
  swapMatchSides,
  updateEventParticipants,
  updateMatchLanes,
  updateMatchNote,
  updateRoundJalurSlots,
} from '../lib/apiService';
import { exportAduanPacuPdf, PdfExportScope } from '../lib/pdfExport';
import { formatEventDateRange } from '../lib/format';
import { SCHEMA_LIMITS } from '../lib/validation';
import {
  DEFAULT_PDF_WATERMARK_CONFIG,
  Jalur,
  PacuEvent,
  PacuMatch,
  PacuRound,
  PdfWatermarkConfig,
} from '../types/models';
import { DEFAULT_EVENT_IMAGE, DEFAULT_JALUR_IMAGE, SafeMediaImage } from './SafeMediaImage';
import { EventStatusLabel } from './StatusText';
import { WatermarkSettingsModal } from './WatermarkSettingsModal';

interface EventDrawWorkspaceProps {
  event: PacuEvent;
  allJalur: Jalur[];
  isAdminMode: boolean;
  onBack: () => void;
  initialRoundNumber?: number | null;
  highlightedMatchId?: string | null;
  h2hPair?: [string, string] | null;
  onInspectHeadToHead?: (jalurAId: string, jalurBId: string) => void;
  onEditEvent?: () => void;
}

export function EventDrawWorkspace({
  event,
  allJalur,
  isAdminMode,
  onBack,
  initialRoundNumber,
  highlightedMatchId,
  h2hPair,
  onInspectHeadToHead,
  onEditEvent,
}: EventDrawWorkspaceProps) {
  const { user, authReady, syncVersion } = useAuth();
  const uid = user?.uid;

  const [rounds, setRounds] = useState<PacuRound[]>([]);
  const [matches, setMatches] = useState<PacuMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const loadedEventRef = useRef<string | null>(null);
  const [subTab, setSubTab] = useState<'bagan' | 'peserta'>('bagan');
  const [selectedRoundNum, setSelectedRoundNum] = useState<number>(
    initialRoundNumber || event.currentRound || 1
  );

  // Edit Round (Hari ke, Putaran ke, Nama Putaran) state
  const [editingRoundId, setEditingRoundId] = useState<string | null>(null);
  const [roundDayDraft, setRoundDayDraft] = useState('1');
  const [roundNumberDraft, setRoundNumberDraft] = useState('1');
  const [roundNameDraft, setRoundNameDraft] = useState('');
  const [roundError, setRoundError] = useState<string | null>(null);

  // Add Round Modal state
  const [addRoundModalOpen, setAddRoundModalOpen] = useState(false);
  const [newRoundDay, setNewRoundDay] = useState('1');
  const [newRoundNum, setNewRoundNum] = useState('2');
  const [newRoundName, setNewRoundName] = useState('');
  const [addRoundError, setAddRoundError] = useState<string | null>(null);

  // Participant selection state (Admin)
  const [selectedParticipantIds, setSelectedParticipantIds] = useState<string[]>(
    event.participantIds || []
  );
  const [participantSearch, setParticipantSearch] = useState('');
  const [savingParticipants, setSavingParticipants] = useState(false);
  const [participantsSavedMsg, setParticipantsSavedMsg] = useState(false);

  // Draw / action busy & error state
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Aduan Pacu View Mode, PDF Export & Watermark Settings
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [pdfScopeValue, setPdfScopeValue] = useState<string>('round');
  const [showPrevRoundWinners, setShowPrevRoundWinners] = useState(false);
  const [watermarkConfig, setWatermarkConfig] = useState<PdfWatermarkConfig>(
    DEFAULT_PDF_WATERMARK_CONFIG
  );
  const [watermarkModalOpen, setWatermarkModalOpen] = useState(false);

  // Jumlah Jalur & Auto Hilir Slots Modal
  const [slotsModalOpen, setSlotsModalOpen] = useState(false);
  const [slotsJalurCount, setSlotsJalurCount] = useState('8');

  // Unified Non-Sequential Edit Table Slot / Undian Hilir Modal
  const [editMatchTarget, setEditMatchTarget] = useState<PacuMatch | null>(null);
  const [editMatchFocusSide, setEditMatchFocusSide] = useState<'kiri' | 'kanan'>('kiri');
  const [editMatchOrder, setEditMatchOrder] = useState('1');
  const [editKiriId, setEditKiriId] = useState('');
  const [editKananChoice, setEditKananChoice] = useState('');
  const [editKiriSearch, setEditKiriSearch] = useState('');
  const [editKananSearch, setEditKananSearch] = useState('');

  // Manual match modal (also supports non-sequential Hilir ke- & optional empty side)
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualMatchOrder, setManualMatchOrder] = useState('1');
  const [manualKiriId, setManualKiriId] = useState('');
  const [manualKananChoice, setManualKananChoice] = useState(''); // '' = Belum Cabut Undi, '__BAY__' = BAY, else jalurId
  const [manualKiriSearch, setManualKiriSearch] = useState('');
  const [manualKananSearch, setManualKananSearch] = useState('');
  const [manualNote, setManualNote] = useState('');

  // Assign opponent ("Cabut Undi") modal for waiting / BAY matches
  const [assignTargetMatch, setAssignTargetMatch] = useState<PacuMatch | null>(null);
  const [assignKananId, setAssignKananId] = useState('');
  const [assignKananSearch, setAssignKananSearch] = useState('');

  // Inline match note ("Keterangan Tambahan") editor
  const [editingNoteMatchId, setEditingNoteMatchId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  useEffect(() => {
    setSelectedParticipantIds(event.participantIds || []);
  }, [event.id, event.participantIds]);

  useEffect(() => {
    if (initialRoundNumber && initialRoundNumber >= 1) {
      setSubTab('bagan');
      setSelectedRoundNum(initialRoundNumber);
    }
  }, [initialRoundNumber, event.id]);

  useEffect(() => {
    if (!authReady || !uid) return;
    let cancelled = false;
    if (loadedEventRef.current !== event.id) {
      setLoading(true);
    }

    fetchEventDraw(event.id)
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
  }, [authReady, uid, event.id, syncVersion, initialRoundNumber]);

  const jalurById = useMemo(
    () => new Map(allJalur.map((j) => [j.id, j])),
    [allJalur]
  );

  const participatingJalur = useMemo(() => {
    const idSet = new Set(event.participantIds || []);
    return allJalur.filter((j) => idSet.has(j.id));
  }, [allJalur, event.participantIds]);

  const currentRoundObj = useMemo(
    () => rounds.find((r) => r.roundNumber === selectedRoundNum),
    [rounds, selectedRoundNum]
  );

  const currentRoundMatches = useMemo(
    () => matches.filter((m) => m.roundNumber === selectedRoundNum),
    [matches, selectedRoundNum]
  );

  const availableDays = useMemo(() => {
    const days = new Set<number>();
    rounds.forEach((r) => days.add(r.dayNumber || 1));
    return Array.from(days).sort((a, b) => a - b);
  }, [rounds]);

  const activeRacingMatches = useMemo(
    () =>
      matches
        .filter(
          (m) =>
            Boolean(m.isRacing) &&
            !m.isBay &&
            Boolean(m.jalurKiriId) &&
            Boolean(m.jalurKananId) &&
            m.winnerSide === 'none'
        )
        .sort((a, b) =>
          a.roundNumber !== b.roundNumber ? a.roundNumber - b.roundNumber : a.matchOrder - b.matchOrder
        ),
    [matches]
  );

  // Detect any Head-to-Head pair meeting in this event's Bagan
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
    const winnerIds = currentRoundMatches
      .map((m) => m.winnerJalurId)
      .filter((id) => Boolean(id));
    const jalurMap = new Map(allJalur.map((j) => [j.id, j]));
    return winnerIds.map((id) => jalurMap.get(id)).filter((j): j is Jalur => Boolean(j));
  }, [currentRoundMatches, allJalur]);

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

  // Jalur waiting alone ("Belum Cabut Undi") in the current round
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
      .filter((m) => m.roundNumber === selectedRoundNum - 1 && m.winnerSide !== 'none' && Boolean(m.winnerJalurId))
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

  const handleToggleParticipant = (jalurId: string) => {
    setParticipantsSavedMsg(false);
    setSelectedParticipantIds((prev) =>
      prev.includes(jalurId) ? prev.filter((id) => id !== jalurId) : [...prev, jalurId]
    );
  };

  const handleSaveParticipants = async () => {
    if (!uid) return;
    setSavingParticipants(true);
    setParticipantsSavedMsg(false);
    try {
      await updateEventParticipants(event.id, selectedParticipantIds);
      setParticipantsSavedMsg(true);
    } finally {
      setSavingParticipants(false);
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
        ? 'Putaran Final'
        : roundWinners.length > 0 && roundWinners.length <= 4
        ? 'Semifinal'
        : `Putaran ${nextNum}`;
    const defaultDay = currentRoundObj?.dayNumber || 1;

    setBusyAction(true);
    setActionError(null);
    try {
      await createNextRound(event.id, nextNum, defaultNextName, defaultDay);
      setSelectedRoundNum(nextNum);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal membuat putaran berikutnya.');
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
        : participatingJalur.length) ||
      (currentRoundMatches.length > 0 ? currentRoundMatches.length * 2 : 8);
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

  const handleOpenEditMatchModal = (
    match: PacuMatch,
    focusSide: 'kiri' | 'kanan' = 'kiri'
  ) => {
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
      setActionError('Jalan Kiri dan Jalur Kanan tidak boleh sama.');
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

  const handleDownloadPdf = () => {
    let scope: PdfExportScope = 'round';
    let selectedDayNum = currentRoundObj?.dayNumber || 1;
    if (pdfScopeValue === 'all') {
      scope = 'all';
    } else if (pdfScopeValue.startsWith('day:')) {
      scope = 'day';
      const parsedDay = Number(pdfScopeValue.slice(4));
      if (Number.isFinite(parsedDay) && parsedDay >= 1) {
        selectedDayNum = parsedDay;
      }
    }

    const roundDayMap = new Map(rounds.map((r) => [r.roundNumber, r.dayNumber || 1]));
    const scopeMatches = matches.filter((m) => {
      if (scope === 'round') return m.roundNumber === selectedRoundNum;
      if (scope === 'day') return (roundDayMap.get(m.roundNumber) || 1) === selectedDayNum;
      return true;
    });

    if (scopeMatches.length === 0) {
      setActionError('Belum ada data hilir aduan pacu pada cakupan yang dipilih untuk dicetak ke PDF.');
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

  const handleOpenManualModal = (preselectedKiriId?: string) => {
    const unpaired = primaryModalPool.filter((j) => !scheduledJalurIdsInRound.has(j.id));
    const defaultPool = unpaired.length > 0 ? unpaired : primaryModalPool;
    const chosenKiriId = preselectedKiriId || defaultPool[0]?.id || '';
    const defaultKanan = defaultPool.find((j) => j.id !== chosenKiriId);

    const usedOrders = new Set(currentRoundMatches.map((m) => m.matchOrder));
    let suggestedOrder = 1;
    while (usedOrders.has(suggestedOrder)) {
      suggestedOrder += 1;
    }

    setManualMatchOrder(String(suggestedOrder));
    setManualKiriId(chosenKiriId);
    setManualKananChoice(defaultKanan?.id || '');
    setManualKiriSearch('');
    setManualKananSearch('');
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
      setActionError('Jalan Kiri dan Jalur Kanan tidak boleh sama.');
      return;
    }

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
        keterangan: manualNote.trim(),
      });
      setManualModalOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menambahkan hilir.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleOpenAssignOpponentModal = (match: PacuMatch) => {
    const candidateWaiting = allJalur.find(
      (j) => j.id !== match.jalurKiriId && waitingSoloJalurIdsInRound.has(j.id)
    );
    const candidateOther = allJalur.find(
      (j) =>
        j.id !== match.jalurKiriId &&
        !scheduledJalurIdsInRound.has(j.id) &&
        (participatingJalur.length === 0 || participatingJalur.some((p) => p.id === j.id))
    );
    setAssignTargetMatch(match);
    setAssignKananSearch('');
    setAssignKananId(
      candidateWaiting?.id ||
        candidateOther?.id ||
        allJalur.find((j) => j.id !== match.jalurKiriId)?.id ||
        ''
    );
    setActionError(null);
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
      setMatches((prev) =>
        prev.map((m) => (m.id === matchId ? { ...m, isRacing: false } : m))
      );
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
    setMatches((prev) =>
      prev.map((m) => (m.id === matchId ? { ...m, isRacing: nextRacing } : m))
    );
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

  // Pool of opponents for "Cabut Undi / Pilih Lawan" modal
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

  return (
    <div className="space-y-6">
      {/* Back & Visual Event Banner Header */}
      <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden shadow-xs dark:shadow-none">
        <div className="relative h-52 sm:h-64 bg-black overflow-hidden">
          <SafeMediaImage
            src={event.fotoUrl}
            fallbackSrc={DEFAULT_EVENT_IMAGE}
            alt={event.namaIven}
            variant="event"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0909] via-[#140A0A]/65 to-black/35" />

          <div className="absolute inset-0 p-5 sm:p-6 flex flex-col justify-between">
            <div>
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-100 bg-black/65 hover:bg-black/85 border border-amber-500/30 rounded-lg transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-amber-400" />
                <span>Kembali ke Daftar Iven</span>
              </button>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <EventStatusLabel status={event.status} light />
                  <span className="text-stone-400" aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-amber-300 tabular-nums">
                    +{event.winPoints} poin/menang
                  </span>
                </div>
                <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  {event.namaIven}
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-stone-200 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>
                    {event.lokasi} · {formatEventDateRange(event.tanggalMulai, event.tanggalSelesai)} ·{' '}
                    <span className="font-mono tabular-nums text-amber-200">{participatingJalur.length} jalur peserta</span>
                  </span>
                  {isAdminMode && onEditEvent && (
                    <button
                      type="button"
                      onClick={onEditEvent}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-amber-200 bg-black/60 hover:bg-black/80 border border-amber-400/45 rounded transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Ubah Jadwal / Info</span>
                    </button>
                  )}
                </p>
              </div>

              {event.championJalurName && (
                <div className="px-4 py-2.5 bg-black/80 border border-amber-400/55 rounded-lg flex items-center gap-2.5 shrink-0">
                  <Crown className="w-5 h-5 text-amber-400 shrink-0" />
                  <div>
                    <p className="text-xs text-amber-300 font-medium">Juara Iven</p>
                    <p className="text-sm font-bold text-white">{event.championJalurName}</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="px-5 sm:px-6 py-3.5 bg-[#FAF7F4] dark:bg-[#110D0D] border-t border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-[#0B0909] border border-stone-200 dark:border-[#2A1D1D] rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setSubTab('bagan')}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'bagan'
                  ? 'bg-red-700 text-white'
                  : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
              }`}
            >
              Bagan &amp; Putaran Hilir
            </button>
            <button
              type="button"
              onClick={() => setSubTab('peserta')}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'peserta'
                  ? 'bg-red-700 text-white'
                  : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
              }`}
            >
              Peserta Jalur ({participatingJalur.length})
            </button>
          </div>
        </div>
      </div>

      {/* BAGAN & PUTARAN TAB */}
      {subTab === 'bagan' && (
        <div className="space-y-5">
          {/* Automatic Head-to-Head Meeting Detection Banner inside Bagan */}
          {h2hMeetingsInEvent.length > 0 && h2hPair && (
            <div className="bg-gradient-to-r from-red-50 via-white to-amber-50 dark:from-red-950/80 dark:via-[#1C1111] dark:to-amber-950/50 border border-amber-400 dark:border-amber-400/60 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                  <Swords className="w-4 h-4 shrink-0" />
                  <span>Pertemuan Head to Head Pilihan Anda Terdeteksi di Bagan Ini</span>
                </div>
                <p className="text-sm font-bold text-stone-900 dark:text-white">
                  {jalurById.get(h2hPair[0])?.namaJalur || 'Jalur A'} vs{' '}
                  {jalurById.get(h2hPair[1])?.namaJalur || 'Jalur B'}
                </p>
                <p className="text-xs text-stone-700 dark:text-stone-300 font-mono tabular-nums">
                  {h2hMeetingsInEvent
                    .map((m) => {
                      const r = rounds.find((rnd) => rnd.roundNumber === m.roundNumber);
                      return `Hari ke-${r?.dayNumber || 1} · Putaran ke-${m.roundNumber} · Hilir ke-${m.matchOrder}`;
                    })
                    .join(' | ')}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {h2hMeetingsInEvent.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedRoundNum(m.roundNumber)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      selectedRoundNum === m.roundNumber
                        ? 'bg-amber-400 text-neutral-950'
                        : 'bg-white text-amber-800 border border-amber-400 hover:bg-amber-50 dark:bg-[#1B1414] dark:text-amber-300 dark:border-amber-500/40 dark:hover:bg-[#261C1C]'
                    }`}
                  >
                    Buka Putaran ke-{m.roundNumber} · Hilir ke-{m.matchOrder}
                  </button>
                ))}
              </div>
            </div>
          )}

          {actionError && (
            <div className="p-3.5 text-xs text-red-800 bg-red-50 border border-red-200 dark:text-red-200 dark:bg-red-950/60 dark:border-red-800/70 rounded-xl flex items-center justify-between gap-3">
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="text-red-700 hover:text-red-900 dark:text-red-300 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Round Navigation & Hari / Putaran Editor */}
          <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                {rounds.map((r) => {
                  const active = r.roundNumber === selectedRoundNum;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedRoundNum(r.roundNumber)}
                      className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-red-700 text-white border-red-600'
                          : 'bg-[#FAF7F4] text-stone-700 border-stone-300 hover:border-red-400 hover:text-red-700 dark:bg-[#0B0909] dark:text-stone-300 dark:border-[#2D2020] dark:hover:border-amber-500/40 dark:hover:text-amber-200'
                      }`}
                    >
                      <span className="font-mono tabular-nums">
                        Hari ke-{r.dayNumber || 1} · Putaran ke-{r.roundNumber}
                      </span>
                      {r.roundName && r.roundName !== `Putaran ${r.roundNumber}` && (
                        <span className="ml-1.5 opacity-90">({r.roundName})</span>
                      )}
                    </button>
                  );
                })}
                {isAdminMode && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={handleOpenAddRoundModal}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-stone-700 bg-[#FAF7F4] hover:border-red-500 hover:text-red-700 border border-dashed border-stone-300 dark:text-stone-300 dark:bg-[#0B0909] dark:hover:border-amber-400/50 dark:hover:text-amber-300 dark:border-[#3B2A2A] rounded-lg transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Putaran Baru</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* View Mode Toggle: Tabel | Kartu */}
                <div className="inline-flex items-center p-1 bg-stone-100 dark:bg-[#0B0909] border border-stone-200 dark:border-[#2A1D1D] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setViewMode('table')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      viewMode === 'table'
                        ? 'bg-red-700 text-white'
                        : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Tabel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('cards')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      viewMode === 'cards'
                        ? 'bg-red-700 text-white'
                        : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Kartu</span>
                  </button>
                </div>

                {/* PDF Download Controls */}
                <div className="inline-flex items-center rounded-lg border border-stone-300 dark:border-[#332424] bg-[#FAF7F4] dark:bg-[#0B0909] overflow-hidden">
                  <select
                    aria-label="Cakupan PDF"
                    value={pdfScopeValue}
                    onChange={(e) => setPdfScopeValue(e.target.value)}
                    className="px-2.5 py-2 text-xs font-medium bg-transparent text-stone-700 dark:text-stone-300 focus:outline-none cursor-pointer"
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
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download PDF</span>
                  </button>
                </div>

                {isAdminMode && currentRoundObj && (
                  <>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleOpenSlotsModal}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-800 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-100 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Hash className="w-3.5 h-3.5 text-red-700 dark:text-amber-400" />
                      <span>Atur Jumlah Jalur</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyAction || allJalur.length === 0}
                      onClick={() => handleOpenManualModal()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Hilir</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWatermarkModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 dark:text-amber-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      title="Atur kop surat tengah atas, warna ekspor, dan watermark PDF"
                    >
                      <Stamp className="w-3.5 h-3.5" />
                      <span>Setting Kop &amp; PDF</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Selected Round Header + Editable Hari ke / Putaran ke / Nama */}
            {currentRoundObj && (
              <div className="pt-4 border-t border-stone-200 dark:border-[#221818] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  {editingRoundId === currentRoundObj.id ? (
                    <div className="space-y-2 w-full">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="text-xs text-stone-600 dark:text-stone-400">
                          Hari ke-:
                          <input
                            type="number"
                            min={1}
                            max={SCHEMA_LIMITS.DAY_NUMBER_MAX}
                            value={roundDayDraft}
                            onChange={(e) => setRoundDayDraft(e.target.value)}
                            className="ml-1.5 w-16 px-2.5 py-1.5 text-sm font-mono bg-[#FAF7F4] text-stone-900 border border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-amber-400 rounded-md focus:outline-none"
                          />
                        </label>
                        <label className="text-xs text-stone-600 dark:text-stone-400">
                          Putaran ke-:
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={roundNumberDraft}
                            onChange={(e) => setRoundNumberDraft(e.target.value)}
                            className="ml-1.5 w-16 px-2.5 py-1.5 text-sm font-mono bg-[#FAF7F4] text-stone-900 border border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-amber-400 rounded-md focus:outline-none"
                          />
                        </label>
                        <input
                          type="text"
                          maxLength={SCHEMA_LIMITS.ROUND_NAME_MAX}
                          value={roundNameDraft}
                          onChange={(e) => setRoundNameDraft(e.target.value)}
                          placeholder="Nama putaran"
                          className="px-3 py-1.5 text-sm bg-[#FAF7F4] text-stone-900 border border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-amber-400 rounded-md focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleSaveRoundMeta(currentRoundObj.id)}
                          className="p-1.5 text-neutral-950 bg-amber-400 hover:bg-amber-300 rounded-md cursor-pointer"
                          title="Simpan hari dan putaran"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRoundId(null);
                            setRoundError(null);
                          }}
                          className="p-1.5 text-stone-600 hover:text-stone-900 bg-stone-100 border border-stone-200 dark:text-stone-400 dark:hover:text-stone-100 dark:bg-[#1B1414] dark:border-transparent rounded-md cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      {roundError && <p className="text-xs text-red-700 dark:text-red-300">{roundError}</p>}
                    </div>
                  ) : (
                    <>
                      <h2 className="font-display text-lg font-bold text-red-700 dark:text-amber-300 tabular-nums">
                        Hari ke-{currentRoundObj.dayNumber || 1} · Putaran ke-{currentRoundObj.roundNumber}
                        {currentRoundObj.roundName &&
                        currentRoundObj.roundName !== `Putaran ${currentRoundObj.roundNumber}`
                          ? ` — ${currentRoundObj.roundName}`
                          : ''}
                      </h2>
                      {(currentRoundObj.targetJalurCount || currentRoundMatches.length > 0) && (
                        <span className="text-xs font-mono text-stone-600 dark:text-stone-400 tabular-nums">
                          {currentRoundObj.targetJalurCount
                            ? `· ${currentRoundObj.targetJalurCount} Jalur → ${Math.ceil(currentRoundObj.targetJalurCount / 2)} Hilir${currentRoundObj.targetJalurCount % 2 === 1 ? ' (1 BAY)' : ''}`
                            : `· ${currentRoundMatches.length} Hilir`}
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
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-stone-700 hover:text-red-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:hover:text-amber-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#2D2020] rounded-md transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Atur Hari / Putaran</span>
                        </button>
                      )}
                    </>
                  )}
                </div>

                {/* Next Round / Crown Champion Actions */}
                {isAdminMode && currentRoundMatches.length > 0 && (
                  <div className="flex items-center gap-2">
                    {roundWinners.length >= 2 && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleCreateNextRound()}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                        <span>
                          {existingNextRound
                            ? `Buka Putaran ke-${existingNextRound.roundNumber} (${roundWinners.length} Jalur Lolos)`
                            : `Buat Putaran Berikutnya (${roundWinners.length} Jalur Lolos)`}
                        </span>
                      </button>
                    )}

                    {roundWinners.length === 1 && currentRoundMatches.length === 1 && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleCrownChampion()}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Crown className="w-3.5 h-3.5" />
                        <span>Tetapkan {roundWinners[0].namaJalur} sebagai Juara Iven</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Keterangan Yang Menang Putaran Sebelumnya (default minimized) */}
          {selectedRoundNum > 1 && (
            <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowPrevRoundWinners((prev) => !prev)}
                aria-expanded={showPrevRoundWinners}
                className="w-full px-4 py-3 sm:px-5 sm:py-3.5 flex flex-wrap items-center justify-between gap-2.5 text-left hover:bg-[#FAF7F4] dark:hover:bg-[#191313] transition-colors cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-sm sm:text-base font-bold text-stone-900 dark:text-stone-100">
                    Lolos
                  </h3>
                  {showPrevRoundWinners && (
                    <p className="mt-0.5 text-xs text-stone-600 dark:text-stone-400">
                      Daftar jalur pemenang yang lolos dari Putaran ke-{selectedRoundNum - 1} untuk disusun ke hilir secara manual atau cabut undi.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {previousRoundWinnerDetails.length > 0 && (
                    <div className="text-[11px] sm:text-xs font-medium text-stone-700 dark:text-stone-300 tabular-nums">
                      <span>{previousRoundWinnerDetails.length} Lolos</span>
                      <span className="mx-1.5 text-stone-400">·</span>
                      <span className="text-amber-700 dark:text-amber-300 font-semibold">
                        {previousRoundWinnerDetails.filter((w) => w.scheduledMatchOrder === null).length} Belum
                      </span>
                      <span className="mx-1.5 text-stone-400">·</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        {previousRoundWinnerDetails.filter((w) => w.scheduledMatchOrder !== null).length} Terjadwal
                      </span>
                    </div>
                  )}
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-stone-700 bg-stone-100 border border-stone-300 dark:text-amber-300 dark:bg-[#1B1414] dark:border-[#332424] rounded-md whitespace-nowrap">
                    {showPrevRoundWinners ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                        <span>Minimize</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                        <span>Perbesar</span>
                      </>
                    )}
                  </span>
                </div>
              </button>

              {showPrevRoundWinners && (
                <div className="px-4 pb-4 pt-3 sm:px-5 sm:pb-5 border-t border-stone-200 dark:border-[#241A1A]">
                  {previousRoundWinnerDetails.length === 0 ? (
                    <p className="text-xs text-stone-600 dark:text-stone-400">
                      Belum ada pemenang yang ditetapkan pada Putaran ke-{selectedRoundNum - 1}.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {previousRoundWinnerDetails.map((item) => {
                        const isScheduled = item.scheduledMatchOrder !== null;
                        return (
                          <div
                            key={item.jalur.id}
                            className={`p-3.5 rounded-lg border flex flex-col justify-between gap-2.5 ${
                              isScheduled
                                ? 'bg-[#FAF7F4] border-stone-200 dark:bg-[#0E0B0B] dark:border-[#241A1A]'
                                : 'bg-amber-50/70 border-amber-300 dark:bg-[#19120D] dark:border-amber-500/40'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-mono font-semibold text-red-700 dark:text-amber-300 tabular-nums">
                                  {item.isBay ? `BAY Hilir ke-${item.sourceMatchOrder}` : `Menang Hilir ke-${item.sourceMatchOrder}`}
                                </span>
                                {isScheduled ? (
                                  <span className="font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                                    Masuk Hilir ke-{item.scheduledMatchOrder}
                                  </span>
                                ) : (
                                  <span className="font-semibold text-amber-800 dark:text-amber-300">
                                    Belum masuk hilir
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                                {item.jalur.namaJalur}
                              </p>
                              <p className="text-xs text-stone-600 dark:text-stone-400 truncate">
                                {item.jalur.desaAsal}, Kec. {item.jalur.kecamatanAsal}
                                {item.jalur.kabupatenAsal ? `, ${item.jalur.kabupatenAsal}` : ''}
                              </p>
                            </div>

                            {isAdminMode && !isScheduled && (
                              <button
                                type="button"
                                onClick={() => handleOpenManualModal(item.jalur.id)}
                                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-600 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5 shrink-0" />
                                <span>Pasangkan di Hilir</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Live "Sedang Berpacu" Raised Popup (hidup nyala pelan) */}
          {activeRacingMatches.length > 0 && (
            <div className="space-y-2.5 sm:space-y-3">
              {activeRacingMatches.map((liveMatch) => {
                const liveRound = rounds.find((r) => r.roundNumber === liveMatch.roundNumber);
                const isOtherRound = liveMatch.roundNumber !== selectedRoundNum;
                return (
                  <div
                    key={`live-popup-${liveMatch.id}`}
                    className="animate-racing-glow rounded-xl border-2 border-red-600 dark:border-amber-400 bg-gradient-to-r from-amber-50 via-white to-red-50 dark:from-[#26160D] dark:via-[#1F1212] dark:to-[#281212] p-3 sm:p-4 sm:px-5"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
                      <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0">
                        <span
                          className="animate-racing-lamp mt-1 sm:mt-0 w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-red-600 dark:bg-amber-400 shadow-[0_0_12px_rgba(220,38,38,0.85)] dark:shadow-[0_0_12px_rgba(245,158,11,0.95)] shrink-0"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-red-700 dark:text-amber-300">
                            <span>Sedang Berpacu</span>
                            <span className="text-stone-400" aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              H{liveRound?.dayNumber || 1} · P{liveMatch.roundNumber} · Hilir #{liveMatch.matchOrder}
                            </span>
                          </div>
                          <p className="mt-0.5 sm:mt-1 font-jalur text-sm sm:text-lg font-extrabold text-stone-950 dark:text-white leading-snug">
                            <span className="text-red-700 dark:text-red-400 text-[10px] sm:text-xs font-sans font-bold uppercase mr-1">
                              Kiri:
                            </span>
                            {liveMatch.jalurKiriName}
                            <span className="mx-1.5 sm:mx-2 text-stone-400 font-sans text-[10px] sm:text-xs font-bold">VS</span>
                            <span className="text-amber-700 dark:text-amber-400 text-[10px] sm:text-xs font-sans font-bold uppercase mr-1">
                              Kanan:
                            </span>
                            {liveMatch.jalurKananName}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                        {isOtherRound && (
                          <button
                            type="button"
                            onClick={() => setSelectedRoundNum(liveMatch.roundNumber)}
                            className="px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-stone-800 bg-white hover:bg-stone-100 border border-stone-300 dark:text-amber-200 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-amber-500/40 rounded-lg cursor-pointer whitespace-nowrap"
                          >
                            Buka Putaran {liveMatch.roundNumber}
                          </button>
                        )}
                        {isAdminMode && (
                          <>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleSetWinner(liveMatch.id, 'kiri')}
                              className="px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                            >
                              Menang Kiri
                            </button>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleSetWinner(liveMatch.id, 'kanan')}
                              className="px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                            >
                              Menang Kanan
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Matches List (Table View & Card View) */}
          {loading ? (
            <div className="space-y-3">
              <div className="h-24 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl animate-pulse" />
              <div className="h-24 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl animate-pulse" />
            </div>
          ) : currentRoundMatches.length === 0 ? (
            <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-10 text-center">
              <Layers className="w-9 h-9 text-stone-400 dark:text-stone-500 mx-auto mb-3" />
              <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">Belum ada tabel / pasangan hilir di putaran ini</p>
              <p className="mt-1 text-xs text-stone-600 dark:text-stone-400 max-w-md mx-auto">
                {isAdminMode
                  ? participatingJalur.length === 0
                    ? 'Silakan buka tab Peserta Jalur terlebih dahulu, atau klik "Atur Jumlah Jalur" untuk langsung membuat tabel hilir.'
                    : selectedRoundNum > 1
                    ? 'Klik "Atur Jumlah Jalur" untuk membagi slot hilir otomatis (ganjil = 1 BAY) atau klik "Tambah Hilir".'
                    : 'Klik "Atur Jumlah Jalur" untuk langsung membuat tabel hilir (otomatis dibagi 2, ganjil = 1 BAY) lalu isi tabel secara bebas.'
                  : 'Panitia sedang menyusun pasangan hilir untuk putaran ini. Hasil akan tampil otomatis secara real-time.'}
              </p>
              {isAdminMode && currentRoundObj && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenSlotsModal}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-600 rounded-lg cursor-pointer"
                  >
                    <Hash className="w-3.5 h-3.5" />
                    <span>Atur Jumlah Jalur &amp; Buat Tabel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenManualModal()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Hilir Manual</span>
                  </button>
                </div>
              )}
            </div>
          ) : viewMode === 'table' ? (
            <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden shadow-xs dark:shadow-none">
              <div className="h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
              {isAdminMode && (
                <div className="px-4 py-2.5 bg-[#FAF7F4] dark:bg-[#0E0B0B] border-b border-stone-200 dark:border-[#241A1A] flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 dark:text-stone-400">
                  <span>
                    Klik langsung sel <strong className="text-stone-900 dark:text-stone-100">Jalan Kiri</strong>,{' '}
                    <strong className="text-stone-900 dark:text-stone-100">Jalan Kanan</strong>, atau baris tabel mana saja untuk menentukan jalur pengisi hilir tanpa harus berurutan.
                  </span>
                  <span className="font-mono text-red-700 dark:text-amber-300 font-semibold tabular-nums">
                    {currentRoundMatches.length} Baris Hilir
                  </span>
                </div>
              )}
              <div className="overflow-x-auto py-1">
                <table className="w-full table-fixed sm:table-auto text-left border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-[#2A1D1D] bg-[#FAF7F4] dark:bg-[#0E0B0B] text-[10px] sm:text-xs font-bold tracking-wide uppercase text-stone-700 dark:text-stone-300">
                      <th className="py-2.5 px-2 sm:py-3.5 sm:px-4 sm:min-w-[220px]">Jalan Kiri</th>
                      <th className="w-12 sm:w-auto py-2.5 px-1 sm:py-3.5 sm:px-4 text-center whitespace-nowrap bg-red-50/70 dark:bg-[#170F0F] border-x border-stone-200 dark:border-[#2A1D1D] text-red-800 dark:text-amber-300">
                        Hilir
                      </th>
                      <th className="py-2.5 px-2 sm:py-3.5 sm:px-4 sm:min-w-[220px]">Jalan Kanan</th>
                      <th className="hidden md:table-cell py-3.5 px-4 min-w-[185px]">Status &amp; Keterangan</th>
                      {isAdminMode && (
                        <th className="w-24 sm:w-auto py-2.5 px-1.5 sm:py-3.5 sm:px-4 text-right whitespace-nowrap">Aksi</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-[#221818] text-xs">
                    {currentRoundMatches.map((match) => {
                      const hasKiri = Boolean(match.jalurKiriId);
                      const hasKanan = Boolean(match.jalurKananId);
                      const isCurrentlyRacing =
                        Boolean(match.isRacing) && !match.isBay && hasKiri && hasKanan && match.winnerSide === 'none';
                      const kiriWon = match.winnerSide === 'kiri' || (match.winnerSide === 'bay' && hasKiri);
                      const kananWon = match.winnerSide === 'kanan';
                      const kiriLost = match.winnerSide === 'kanan';
                      const kananLost = match.winnerSide === 'kiri';
                      const kiriJalur = hasKiri ? jalurById.get(match.jalurKiriId) : undefined;
                      const kananJalur = hasKanan ? jalurById.get(match.jalurKananId) : undefined;
                      const matchesSelectedH2H = Boolean(
                        h2hPair &&
                          hasKiri &&
                          hasKanan &&
                          ((match.jalurKiriId === h2hPair[0] && match.jalurKananId === h2hPair[1]) ||
                            (match.jalurKiriId === h2hPair[1] && match.jalurKananId === h2hPair[0]))
                      );
                      const isHighlighted = highlightedMatchId === match.id || matchesSelectedH2H;
                      const canEditLanes = isAdminMode && match.winnerSide !== 'kiri' && match.winnerSide !== 'kanan';

                      return (
                        <tr
                          key={match.id}
                          onClick={() => {
                            if (canEditLanes && editingNoteMatchId !== match.id) {
                              handleOpenEditMatchModal(match, hasKiri ? 'kanan' : 'kiri');
                            }
                          }}
                          className={`transition-all duration-300 ${
                            isCurrentlyRacing
                              ? `animate-racing-glow relative z-10 bg-gradient-to-r from-amber-50 via-white to-red-50 dark:from-[#26160D] dark:via-[#1F1212] dark:to-[#281212] ring-2 ring-inset ring-red-600 dark:ring-amber-400 ${
                                  canEditLanes ? 'cursor-pointer' : ''
                                }`
                              : isHighlighted
                              ? 'bg-amber-50/75 dark:bg-amber-950/25'
                              : canEditLanes
                              ? 'hover:bg-amber-50/35 dark:hover:bg-[#191313] cursor-pointer'
                              : 'hover:bg-[#FAF7F4] dark:hover:bg-[#191313]'
                          }`}
                        >
                          {/* Jalan Kiri */}
                          <td
                            className={`py-2.5 px-2 sm:py-4 sm:px-4 align-middle ${
                              kiriWon
                                ? 'bg-amber-50/70 dark:bg-amber-950/15'
                                : kiriLost
                                ? 'opacity-60'
                                : ''
                            }`}
                            onClick={(e) => {
                              if (canEditLanes) {
                                e.stopPropagation();
                                handleOpenEditMatchModal(match, 'kiri');
                              }
                            }}
                          >
                            {hasKiri ? (
                              <div className="flex items-center gap-2 sm:gap-3 group">
                                <div className="hidden sm:block w-12 h-12 rounded-lg overflow-hidden border border-stone-200 dark:border-[#3A2828] bg-stone-900 dark:bg-black shrink-0">
                                  <SafeMediaImage
                                    src={kiriJalur?.fotoUrl}
                                    fallbackSrc={DEFAULT_JALUR_IMAGE}
                                    alt={match.jalurKiriName}
                                    variant="jalur"
                                  />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1 sm:gap-2 text-[9px] sm:text-[11px] mb-0.5">
                                    <span className="font-semibold uppercase tracking-wider text-red-700 dark:text-red-400">
                                      Kiri
                                      <span className="hidden sm:inline"> · Jalan</span>
                                    </span>
                                    {kiriWon && (
                                      <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                        · {match.isBay ? 'BAY' : 'Menang'}
                                      </span>
                                    )}
                                    {kiriLost && (
                                      <span className="font-medium text-stone-500 dark:text-stone-400">· Kalah</span>
                                    )}
                                  </div>
                                  <p
                                    className={`font-jalur text-xs sm:text-[21px] font-extrabold tracking-tight leading-tight sm:leading-snug break-words ${
                                      kiriWon
                                        ? 'text-emerald-800 dark:text-amber-300'
                                        : 'text-stone-950 dark:text-white'
                                    }`}
                                  >
                                    {match.jalurKiriName}
                                  </p>
                                  <p className="text-[10px] sm:text-xs text-stone-600 dark:text-stone-400 truncate mt-0.5">
                                    {match.jalurKiriAsal || '-'}
                                  </p>
                                  {canEditLanes && (
                                    <span className="hidden sm:inline-block mt-1 text-[11px] font-medium text-red-700 dark:text-amber-300 opacity-0 group-hover:opacity-100 transition-opacity">
                                      Klik untuk ubah Jalan Kiri
                                    </span>
                                  )}
                                </div>
                              </div>
                            ) : canEditLanes ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenEditMatchModal(match, 'kiri');
                                }}
                                className="w-full text-left px-2 py-1.5 sm:px-3.5 sm:py-2.5 rounded-lg border border-dashed border-amber-400/80 bg-amber-50/70 hover:bg-amber-100/80 dark:bg-[#19120D] dark:hover:bg-[#231810] dark:border-amber-500/45 transition-colors cursor-pointer"
                              >
                                <span className="font-jalur text-[11px] sm:text-sm font-bold text-amber-800 dark:text-amber-300 block">
                                  + Pilih Kiri
                                </span>
                                <span className="hidden sm:inline text-[11px] text-stone-600 dark:text-stone-400">
                                  Belum cabut undi
                                </span>
                              </button>
                            ) : (
                              <span className="font-jalur text-xs sm:text-base font-bold italic text-stone-400 dark:text-stone-500">
                                Belum Cabut Undi
                              </span>
                            )}
                          </td>

                          {/* CENTER COLUMN: Nomor Hilir + Mini H2H */}
                          <td
                            className="py-2 px-1 sm:py-4 sm:px-3 align-middle text-center whitespace-nowrap bg-gradient-to-b from-red-50/85 via-amber-50/45 to-red-50/75 dark:from-[#1B1010] dark:via-[#150E0C] dark:to-[#130C0C] border-x border-stone-200 dark:border-[#2A1D1D]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex flex-col items-center justify-center gap-1">
                              {isCurrentlyRacing && (
                                <span
                                  className="animate-racing-lamp md:hidden w-2 h-2 rounded-full bg-red-600 dark:bg-amber-400"
                                  title="Sedang Berpacu"
                                />
                              )}
                              <span className="font-jalur text-xl sm:text-4xl font-extrabold tracking-tight text-red-700 dark:text-amber-300 leading-none tabular-nums">
                                {match.matchOrder}
                              </span>
                              {onInspectHeadToHead && !match.isBay && hasKiri && hasKanan && (
                                <button
                                  type="button"
                                  onClick={() => onInspectHeadToHead(match.jalurKiriId, match.jalurKananId)}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[9px] sm:text-[10px] font-semibold text-amber-800 bg-amber-100/90 hover:bg-amber-200 border border-amber-300 dark:text-amber-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded cursor-pointer"
                                  title="Head to Head"
                                >
                                  <Swords className="w-2.5 h-2.5 shrink-0" />
                                  <span>H2H</span>
                                </button>
                              )}
                            </div>
                          </td>

                          {/* Jalan Kanan */}
                          <td
                            className={`py-2.5 px-2 sm:py-4 sm:px-4 align-middle ${
                              kananWon
                                ? 'bg-amber-50/70 dark:bg-amber-950/15'
                                : kananLost
                                ? 'opacity-60'
                                : ''
                            }`}
                            onClick={(e) => {
                              if (canEditLanes) {
                                e.stopPropagation();
                                handleOpenEditMatchModal(match, 'kanan');
                              }
                            }}
                          >
                            {match.isBay ? (
                              canEditLanes ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenEditMatchModal(match, 'kanan');
                                  }}
                                  className="w-full text-left px-2 py-1.5 sm:px-3.5 sm:py-2.5 rounded-lg border border-dashed border-stone-300 bg-stone-50 hover:bg-stone-100 dark:bg-[#0E0B0B] dark:hover:bg-[#191313] dark:border-[#382727] transition-colors cursor-pointer"
                                >
                                  <span className="font-jalur text-xs sm:text-base font-extrabold text-amber-700 dark:text-amber-300 block">
                                    BAY
                                  </span>
                                  <span className="hidden sm:inline text-[11px] text-stone-600 dark:text-stone-400">
                                    {hasKiri
                                      ? 'Klik jika ingin ubah menjadi lawan tanding'
                                      : 'Pilih jalur penerima BAY di Jalan Kiri'}
                                  </span>
                                </button>
                              ) : (
                                <div>
                                  <p className="font-jalur text-xs sm:text-lg font-extrabold text-amber-700 dark:text-amber-300">
                                    BAY (Tanpa Lawan)
                                  </p>
                                  <p className="hidden sm:block text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                                    {hasKiri ? 'Lolos ke putaran berikutnya' : 'Menunggu jalur penerima BAY'}
                                  </p>
                                </div>
                              )
                            ) : hasKanan ? (
                              <div className="flex items-center gap-2 sm:gap-3 group">
                                <div className="hidden sm:block w-12 h-12 rounded-lg overflow-hidden border border-stone-200 dark:border-[#3A2828] bg-stone-900 dark:bg-black shrink-0">
                                  <SafeMediaImage
                                    src={kananJalur?.fotoUrl}
                                    fallbackSrc={DEFAULT_JALUR_IMAGE}
                                    alt={match.jalurKananName}
                                    variant="jalur"
                                  />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1 sm:gap-2 text-[9px] sm:text-[11px] mb-0.5">
                                    <span className="font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                                      Kanan
                                      <span className="hidden sm:inline"> · Jalan</span>
                                    </span>
                                    {kananWon && (
                                      <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                        · Menang
                                      </span>
                                    )}
                                    {kananLost && (
                                      <span className="font-medium text-stone-500 dark:text-stone-400">· Kalah</span>
                                    )}
                                  </div>
                                  <p
                                    className={`font-jalur text-xs sm:text-[21px] font-extrabold tracking-tight leading-tight sm:leading-snug break-words ${
                                      kananWon
                                        ? 'text-emerald-800 dark:text-amber-300'
                                        : 'text-stone-950 dark:text-white'
                                    }`}
                                  >
                                    {match.jalurKananName}
                                  </p>
                                  <p className="text-[10px] sm:text-xs text-stone-600 dark:text-stone-400 truncate mt-0.5">
                                    {match.jalurKananAsal || '-'}
                                  </p>
                                  {canEditLanes && (
                                    <span className="hidden sm:inline-block mt-1 text-[11px] font-medium text-red-700 dark:text-amber-300 opacity-0 group-hover:opacity-100 transition-opacity">
                                      Klik untuk ubah Jalan Kanan
                                    </span>
                                  )}
                                </div>
                              </div>
                            ) : canEditLanes ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenEditMatchModal(match, 'kanan');
                                }}
                                className="w-full text-left px-2 py-1.5 sm:px-3.5 sm:py-2.5 rounded-lg border border-dashed border-amber-400/80 bg-amber-50/70 hover:bg-amber-100/80 dark:bg-[#19120D] dark:hover:bg-[#231810] dark:border-amber-500/45 transition-colors cursor-pointer"
                              >
                                <span className="font-jalur text-[11px] sm:text-sm font-bold text-amber-800 dark:text-amber-300 block">
                                  + Pilih Kanan
                                </span>
                                <span className="hidden sm:inline text-[11px] text-stone-600 dark:text-stone-400">
                                  Belum cabut undi
                                </span>
                              </button>
                            ) : (
                              <span className="font-jalur text-xs sm:text-base font-bold italic text-amber-700/80 dark:text-amber-300/80">
                                Belum Cabut Undi
                              </span>
                            )}
                          </td>

                          {/* Status & Keterangan (Desktop/Tablet only, hidden on mobile) */}
                          <td
                            className="hidden md:table-cell py-4 px-4 align-middle space-y-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div>
                              {match.isBay ? (
                                hasKiri ? (
                                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                                    Lolos BAY ({match.jalurKiriName})
                                  </span>
                                ) : (
                                  <span className="font-medium text-amber-700 dark:text-amber-300">
                                    Slot BAY (Menunggu Jalur)
                                  </span>
                                )
                              ) : !hasKiri || !hasKanan ? (
                                <span className="font-medium text-amber-700 dark:text-amber-300">
                                  Belum Cabut Undi
                                </span>
                              ) : isCurrentlyRacing ? (
                                <span className="inline-flex items-center gap-1.5 font-bold text-red-700 dark:text-amber-300">
                                  <span className="animate-racing-lamp w-2.5 h-2.5 rounded-full bg-red-600 dark:bg-amber-400 shadow-[0_0_8px_rgba(220,38,38,0.8)] shrink-0" />
                                  <span>Sedang Berpacu</span>
                                </span>
                              ) : match.winnerSide === 'none' ? (
                                <span className="text-stone-600 dark:text-stone-400">Menunggu Hasil</span>
                              ) : (
                                <span className="font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    {match.winnerSide === 'kiri' ? 'Menang Kiri: ' : 'Menang Kanan: '}
                                    {match.winnerJalurName}
                                  </span>
                                </span>
                              )}
                            </div>

                            {editingNoteMatchId === match.id ? (
                              <div className="space-y-1.5 min-w-[180px]">
                                <input
                                  type="text"
                                  maxLength={SCHEMA_LIMITS.MATCH_NOTE_MAX}
                                  value={noteDraft}
                                  onChange={(e) => setNoteDraft(e.target.value)}
                                  placeholder="Catatan hilir..."
                                  className="w-full px-2.5 py-1 text-xs bg-white text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] dark:focus:border-amber-400 rounded focus:outline-none"
                                />
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() => void handleSaveMatchNote(match.id)}
                                    className="px-2.5 py-1 text-[11px] font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 rounded cursor-pointer"
                                  >
                                    Simpan
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingNoteMatchId(null)}
                                    className="px-2.5 py-1 text-[11px] text-stone-700 bg-stone-100 dark:text-stone-300 dark:bg-[#1B1414] rounded cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-start justify-between gap-2 text-[11px] text-stone-600 dark:text-stone-400">
                                <span className="truncate max-w-[200px]">
                                  {match.keterangan ? `Ket: ${match.keterangan}` : 'Tanpa keterangan'}
                                </span>
                                {isAdminMode && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingNoteMatchId(match.id);
                                      setNoteDraft(match.keterangan || '');
                                    }}
                                    title="Tambah / ubah keterangan"
                                    className="p-0.5 text-stone-400 hover:text-amber-700 dark:hover:text-amber-300 shrink-0 cursor-pointer"
                                  >
                                    <MessageSquareText className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>

                          {/* Actions (Admin only — H2H moved to center Hilir column!) */}
                          {isAdminMode && (
                            <td
                              className="py-2 px-1.5 sm:py-4 sm:px-4 align-middle text-right sm:whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex flex-wrap items-center justify-end gap-1 sm:gap-1.5">
                                {canEditLanes && (
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() => handleOpenEditMatchModal(match, hasKiri ? 'kanan' : 'kiri')}
                                    className="px-2 py-1 text-[10px] sm:text-[11px] font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 rounded cursor-pointer"
                                  >
                                    Pilih
                                  </button>
                                )}

                                {!match.isBay && hasKiri && hasKanan && (
                                  <>
                                    {match.winnerSide === 'none' && (
                                      <label
                                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 sm:px-2 sm:py-1 text-[10px] sm:text-[11px] font-semibold rounded border cursor-pointer transition-colors ${
                                          isCurrentlyRacing
                                            ? 'bg-red-700 text-white border-red-700 dark:bg-amber-400 dark:text-neutral-950 dark:border-amber-400'
                                            : 'bg-white text-stone-800 border-stone-300 hover:border-red-600 dark:bg-[#1B1414] dark:text-stone-200 dark:border-[#332424] dark:hover:border-amber-400'
                                        }`}
                                        title="Tandai hilir ini sedang berpacu"
                                      >
                                        <input
                                          type="checkbox"
                                          disabled={busyAction}
                                          checked={Boolean(match.isRacing)}
                                          onChange={(e) => void handleToggleRacing(match.id, e.target.checked)}
                                          className="w-3 h-3 sm:w-3.5 sm:h-3.5 accent-amber-400 dark:accent-red-700 cursor-pointer"
                                        />
                                        <span className="sm:hidden">Pacu</span>
                                        <span className="hidden sm:inline">Sedang Berpacu</span>
                                      </label>
                                    )}
                                    <button
                                      type="button"
                                      disabled={busyAction}
                                      onClick={() => void handleSetWinner(match.id, 'kiri')}
                                      className={`px-1.5 py-0.5 sm:px-2 sm:py-1 text-[10px] sm:text-[11px] font-medium rounded cursor-pointer ${
                                        match.winnerSide === 'kiri'
                                          ? 'bg-emerald-700 text-white'
                                          : 'bg-stone-100 text-stone-800 border border-stone-300 hover:border-emerald-500 dark:bg-[#1B1414] dark:text-stone-200 dark:border-[#332424]'
                                      }`}
                                    >
                                      M.Kiri
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyAction}
                                      onClick={() => void handleSetWinner(match.id, 'kanan')}
                                      className={`px-1.5 py-0.5 sm:px-2 sm:py-1 text-[10px] sm:text-[11px] font-medium rounded cursor-pointer ${
                                        match.winnerSide === 'kanan'
                                          ? 'bg-emerald-700 text-white'
                                          : 'bg-stone-100 text-stone-800 border border-stone-300 hover:border-emerald-500 dark:bg-[#1B1414] dark:text-stone-200 dark:border-[#332424]'
                                      }`}
                                    >
                                      M.Kanan
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyAction}
                                      onClick={() => void swapMatchSides(match.id)}
                                      title="Tukar Kiri / Kanan"
                                      className="hidden sm:inline-flex p-1 text-stone-600 hover:text-amber-700 bg-stone-100 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:border-[#332424] rounded cursor-pointer"
                                    >
                                      <ArrowLeftRight className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}

                                {match.winnerSide !== 'none' && !match.isBay && (
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() => void handleSetWinner(match.id, 'none')}
                                    title="Reset hasil pemenang"
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 sm:px-2 sm:py-1 text-[10px] sm:text-[11px] font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 dark:text-amber-300 dark:bg-amber-950/50 dark:border-amber-500/35 rounded cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span className="hidden sm:inline">Reset</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => void deletePacuMatch(match.id)}
                                  title="Hapus hilir"
                                  className="p-1 text-stone-500 hover:text-red-700 hover:bg-red-50 dark:text-stone-400 dark:hover:text-red-400 dark:hover:bg-red-950/60 rounded cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {currentRoundMatches.map((match) => {
                const hasKiri = Boolean(match.jalurKiriId);
                const hasKanan = Boolean(match.jalurKananId);
                const isWaitingOpponent = !match.isBay && (!hasKiri || !hasKanan);
                const isCurrentlyRacing =
                  Boolean(match.isRacing) && !match.isBay && hasKiri && hasKanan && match.winnerSide === 'none';
                const kiriWon = match.winnerSide === 'kiri' || (match.winnerSide === 'bay' && hasKiri);
                const kananWon = match.winnerSide === 'kanan';
                const kiriLost = match.winnerSide === 'kanan';
                const kananLost = match.winnerSide === 'kiri';
                const kiriJalur = hasKiri ? jalurById.get(match.jalurKiriId) : undefined;
                const kananJalur = hasKanan ? jalurById.get(match.jalurKananId) : undefined;
                const matchesSelectedH2H = Boolean(
                  h2hPair &&
                    hasKiri &&
                    hasKanan &&
                    ((match.jalurKiriId === h2hPair[0] && match.jalurKananId === h2hPair[1]) ||
                      (match.jalurKiriId === h2hPair[1] && match.jalurKananId === h2hPair[0]))
                );
                const isHighlighted = highlightedMatchId === match.id || matchesSelectedH2H;
                const canEditLanes = isAdminMode && match.winnerSide !== 'kiri' && match.winnerSide !== 'kanan';

                return (
                  <div
                    key={match.id}
                    className={`rounded-xl p-3 sm:p-5 space-y-2.5 sm:space-y-4 transition-all duration-300 ${
                      isCurrentlyRacing
                        ? 'animate-racing-glow relative z-10 bg-gradient-to-br from-white via-amber-50/55 to-red-50/50 dark:from-[#231313] dark:via-[#1B120D] dark:to-[#211111] border-2 border-red-600 dark:border-amber-400'
                        : isHighlighted
                        ? 'bg-white dark:bg-[#141010] border border-amber-500 dark:border-amber-400 ring-1 ring-amber-400/50'
                        : 'bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D]'
                    }`}
                  >
                    {isCurrentlyRacing && (
                      <div className="-mx-3 -mt-3 sm:-mx-5 sm:-mt-5 mb-2 h-1.5 rounded-t-[10px] bg-gradient-to-r from-red-600 via-amber-400 to-red-600" />
                    )}

                    {/* Header: Hari ke / Putaran ke + Status */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-stone-600 dark:text-stone-400 border-b border-stone-200 dark:border-[#221818] pb-2 sm:pb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-stone-700 dark:text-stone-300 tabular-nums">
                          Hari ke-{currentRoundObj?.dayNumber || 1} · Putaran ke-{match.roundNumber}
                        </span>
                        {matchesSelectedH2H && (
                          <span className="font-semibold text-amber-800 dark:text-amber-200 inline-flex items-center gap-1">
                            <Swords className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-600 dark:text-amber-400" />
                            <span>H2H Pilihan</span>
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {match.isBay ? (
                          <span className="font-medium text-amber-700 dark:text-amber-300">
                            {hasKiri ? `BAY · Put. ${match.roundNumber}` : 'Slot BAY'}
                          </span>
                        ) : isWaitingOpponent ? (
                          <span className="font-semibold text-amber-700 dark:text-amber-300">
                            Belum Cabut Undi
                          </span>
                        ) : isCurrentlyRacing ? (
                          <span className="inline-flex items-center gap-1.5 font-bold text-red-700 dark:text-amber-300">
                            <span className="animate-racing-lamp w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-red-600 dark:bg-amber-400 shadow-[0_0_8px_rgba(220,38,38,0.8)] shrink-0" />
                            <span>Sedang Berpacu</span>
                          </span>
                        ) : match.winnerSide === 'none' ? (
                          <span className="hidden sm:inline">Menunggu hasil perlombaan</span>
                        ) : (
                          <span className="font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                            <span className="truncate max-w-[175px] sm:max-w-none">
                              {match.winnerJalurName}
                              <span className="hidden sm:inline">
                                {' '}
                                (+{event.winPoints} poin) · Lolos Putaran ke-{match.roundNumber + 1}
                              </span>
                            </span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Two Lanes with Centered Hilir + Mini H2H (compact side-by-side even on mobile) */}
                    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:grid-cols-12 gap-1.5 sm:gap-3 lg:gap-4 items-stretch lg:items-center">
                      {/* Jalan Kiri */}
                      <div
                        className={`lg:col-span-5 p-2 sm:p-4 rounded-lg border transition-colors ${
                          !hasKiri
                            ? 'bg-amber-50/70 border-dashed border-amber-400 dark:bg-[#120D0D] dark:border-dashed dark:border-amber-500/45'
                            : kiriWon
                            ? 'bg-amber-50 border-amber-400 dark:bg-amber-950/25 dark:border-amber-400/60'
                            : kiriLost
                            ? 'bg-[#FAF7F4] border-stone-200 opacity-60 dark:bg-[#0E0B0B] dark:border-[#261B1B] dark:opacity-55'
                            : 'bg-[#FAF7F4] border-stone-200 dark:bg-[#0E0B0B] dark:border-[#2D2020]'
                        }`}
                      >
                        {!hasKiri ? (
                          <div>
                            <div className="flex items-center justify-between gap-1 text-[10px] sm:text-xs text-stone-600 dark:text-stone-400 mb-0.5">
                              <span className="font-semibold uppercase tracking-wider text-red-700 dark:text-red-400">
                                Jalan Kiri
                              </span>
                            </div>
                            <p className="font-jalur text-xs sm:text-lg font-extrabold text-amber-800 dark:text-amber-200">
                              Belum Cabut Undi
                            </p>
                            <p className="hidden sm:block text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                              {match.isBay
                                ? 'Slot BAY ganjil — pilih jalur penerima BAY pada Jalan Kiri.'
                                : 'Menunggu panitia memilih jalur untuk Jalan Kiri.'}
                            </p>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 sm:gap-3.5">
                            <div className="hidden sm:block w-13 h-13 rounded-lg overflow-hidden border border-stone-200 dark:border-[#332424] bg-stone-900 dark:bg-black shrink-0">
                              <SafeMediaImage
                                src={kiriJalur?.fotoUrl}
                                fallbackSrc={DEFAULT_JALUR_IMAGE}
                                alt={match.jalurKiriName}
                                variant="jalur"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1 text-[10px] sm:text-xs text-stone-600 dark:text-stone-400 mb-0.5">
                                <span className="font-semibold uppercase tracking-wider text-red-700 dark:text-red-400">
                                  Jalan Kiri
                                </span>
                                {kiriWon && (
                                  <span className="font-semibold text-emerald-700 dark:text-amber-300">
                                    {match.isBay ? 'BAY' : 'Menang'}
                                  </span>
                                )}
                                {kiriLost && <span className="font-medium text-red-700 dark:text-red-400">Kalah</span>}
                              </div>
                              <p className="font-jalur text-xs sm:text-[22px] font-extrabold tracking-tight text-stone-950 dark:text-white leading-tight sm:leading-snug break-words">
                                {match.jalurKiriName}
                              </p>
                              <p className="text-[10px] sm:text-xs text-stone-600 dark:text-stone-400 mt-0.5 truncate">
                                {match.jalurKiriAsal}
                              </p>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Centered Nomor Hilir + Mini H2H */}
                      <div className="lg:col-span-2 min-w-[46px] sm:min-w-[68px] flex flex-col items-center justify-center gap-1 text-center py-2 px-1.5 sm:py-3 sm:px-2 rounded-lg bg-gradient-to-b from-red-50/90 to-amber-50/60 dark:from-[#1B1010] dark:to-[#120B0B] border border-stone-200 dark:border-[#2A1D1D]">
                        <span className="font-jalur text-xl sm:text-4xl font-extrabold text-red-700 dark:text-amber-300 leading-none tabular-nums">
                          {match.matchOrder}
                        </span>
                        {onInspectHeadToHead && !match.isBay && hasKiri && hasKanan && (
                          <button
                            type="button"
                            onClick={() => onInspectHeadToHead(match.jalurKiriId, match.jalurKananId)}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[9px] sm:text-[10px] font-semibold text-amber-800 bg-amber-100/90 hover:bg-amber-200 border border-amber-300 dark:text-amber-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded cursor-pointer whitespace-nowrap"
                            title="Bandingkan Head to Head kedua jalur ini"
                          >
                            <Swords className="w-2.5 h-2.5 shrink-0" />
                            <span>H2H</span>
                          </button>
                        )}
                      </div>

                      {/* Jalan Kanan */}
                      <div
                        className={`lg:col-span-5 p-2 sm:p-4 rounded-lg border transition-colors ${
                          match.isBay
                            ? 'bg-stone-50 border-dashed border-stone-300 dark:bg-[#0E0B0B] dark:border-dashed dark:border-[#382727]'
                            : !hasKanan
                            ? 'bg-amber-50/70 border-dashed border-amber-400 dark:bg-[#120D0D] dark:border-dashed dark:border-amber-500/45'
                            : kananWon
                            ? 'bg-amber-50 border-amber-400 dark:bg-amber-950/25 dark:border-amber-400/60'
                            : kananLost
                            ? 'bg-[#FAF7F4] border-stone-200 opacity-60 dark:bg-[#0E0B0B] dark:border-[#261B1B] dark:opacity-55'
                            : 'bg-[#FAF7F4] border-stone-200 dark:bg-[#0E0B0B] dark:border-[#2D2020]'
                        }`}
                      >
                        {match.isBay ? (
                          <div>
                            <div className="flex items-center justify-between gap-1 text-[10px] sm:text-xs text-stone-600 dark:text-stone-400 mb-0.5">
                              <span className="font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                                Jalan Kanan
                              </span>
                            </div>
                            <p className="font-jalur text-xs sm:text-lg font-extrabold text-stone-600 dark:text-stone-400">
                              Tanpa Lawan (BAY)
                            </p>
                            <p className="hidden sm:block text-xs text-stone-500 mt-0.5">
                              Jalan Kiri masuk daftar pemenang putaran berikutnya
                            </p>
                          </div>
                        ) : !hasKanan ? (
                          <div>
                            <div className="flex items-center justify-between gap-1 text-[10px] sm:text-xs text-stone-600 dark:text-stone-400 mb-0.5">
                              <span className="font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                                Jalan Kanan
                              </span>
                            </div>
                            <p className="font-jalur text-xs sm:text-lg font-extrabold text-amber-800 dark:text-amber-200">
                              Belum Cabut Undi
                            </p>
                            <p className="hidden sm:block text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                              Menunggu panitia menentukan lawan tanding atau status BAY.
                            </p>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 sm:gap-3.5">
                            <div className="hidden sm:block w-13 h-13 rounded-lg overflow-hidden border border-stone-200 dark:border-[#332424] bg-stone-900 dark:bg-black shrink-0">
                              <SafeMediaImage
                                src={kananJalur?.fotoUrl}
                                fallbackSrc={DEFAULT_JALUR_IMAGE}
                                alt={match.jalurKananName || 'Jalan Kanan'}
                                variant="jalur"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1 text-[10px] sm:text-xs text-stone-600 dark:text-stone-400 mb-0.5">
                                <span className="font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                                  Jalan Kanan
                                </span>
                                {kananWon && <span className="font-semibold text-emerald-700 dark:text-amber-300">Menang</span>}
                                {kananLost && <span className="font-medium text-red-700 dark:text-red-400">Kalah</span>}
                              </div>
                              <p className="font-jalur text-xs sm:text-[22px] font-extrabold tracking-tight text-stone-950 dark:text-white leading-tight sm:leading-snug break-words">
                                {match.jalurKananName}
                              </p>
                              <p className="text-[10px] sm:text-xs text-stone-600 dark:text-stone-400 mt-0.5 truncate">
                                {match.jalurKananAsal}
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Keterangan Tambahan (Hidden on mobile phones, shown on tablet/desktop or when actively editing) */}
                    {(match.keterangan || editingNoteMatchId === match.id) && (
                      <div
                        className={`${
                          editingNoteMatchId === match.id ? 'block' : 'hidden md:block'
                        } px-4 py-3 bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#261B1B] rounded-lg`}
                      >
                        {editingNoteMatchId === match.id ? (
                          <div className="space-y-2">
                            <label
                              htmlFor={`note-${match.id}`}
                              className="block text-xs font-medium text-amber-800 dark:text-amber-300"
                            >
                              Keterangan Tambahan Hilir
                            </label>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                id={`note-${match.id}`}
                                type="text"
                                maxLength={SCHEMA_LIMITS.MATCH_NOTE_MAX}
                                value={noteDraft}
                                onChange={(e) => setNoteDraft(e.target.value)}
                                placeholder="Contoh: Jalur pemenang ulang / catatan kondisi tepian..."
                                className="flex-1 px-3 py-1.5 text-xs bg-white text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#141010] dark:text-stone-100 dark:border-[#332424] dark:focus:border-amber-400 rounded-md focus:outline-none placeholder:text-stone-500"
                              />
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => void handleSaveMatchNote(match.id)}
                                  className="px-3 py-1.5 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 rounded-md cursor-pointer"
                                >
                                  Simpan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingNoteMatchId(null)}
                                  className="px-3 py-1.5 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-md cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start gap-2 text-xs text-stone-700 dark:text-stone-300">
                            <MessageSquareText className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                            <span>
                              <strong className="font-medium text-amber-800 dark:text-amber-200">Keterangan:</strong>{' '}
                              {match.keterangan}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Admin Match Controls */}
                    {isAdminMode && (
                      <div className="pt-3 border-t border-stone-200 dark:border-[#221818] flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {canEditLanes && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => handleOpenEditMatchModal(match, hasKiri ? 'kanan' : 'kiri')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              <span>Isi / Ubah Undian</span>
                            </button>
                          )}

                          {!match.isBay && hasKiri && !hasKanan && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleMarkAsBay(match.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-200 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <span>Jadikan BAY</span>
                            </button>
                          )}

                          {!match.isBay && hasKiri && hasKanan && (
                            <>
                              {match.winnerSide === 'none' && (
                                <label
                                  className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer transition-colors whitespace-nowrap ${
                                    isCurrentlyRacing
                                      ? 'bg-red-700 text-white border-red-700 dark:bg-amber-400 dark:text-neutral-950 dark:border-amber-400'
                                      : 'bg-white text-stone-800 border-stone-300 hover:border-red-600 dark:bg-[#1B1414] dark:text-stone-200 dark:border-[#332424] dark:hover:border-amber-400'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    disabled={busyAction}
                                    checked={Boolean(match.isRacing)}
                                    onChange={(e) => void handleToggleRacing(match.id, e.target.checked)}
                                    className="w-4 h-4 accent-amber-400 dark:accent-red-700 cursor-pointer"
                                  />
                                  <span>Sedang Berpacu</span>
                                </label>
                              )}
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void handleSetWinner(match.id, 'kiri')}
                                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                                  match.winnerSide === 'kiri'
                                    ? 'bg-emerald-700 text-white'
                                    : 'bg-stone-100 text-stone-800 border border-stone-300 hover:border-emerald-500 hover:text-emerald-700 dark:bg-[#1B1414] dark:text-stone-200 dark:border-[#332424] dark:hover:border-emerald-500/50 dark:hover:text-emerald-300'
                                }`}
                              >
                                Menang Jalan Kiri
                              </button>
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void handleSetWinner(match.id, 'kanan')}
                                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                                  match.winnerSide === 'kanan'
                                    ? 'bg-emerald-700 text-white'
                                    : 'bg-stone-100 text-stone-800 border border-stone-300 hover:border-emerald-500 hover:text-emerald-700 dark:bg-[#1B1414] dark:text-stone-200 dark:border-[#332424] dark:hover:border-emerald-500/50 dark:hover:text-emerald-300'
                                }`}
                              >
                                Menang Jalan Kanan
                              </button>
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void swapMatchSides(match.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-md whitespace-nowrap cursor-pointer"
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                <span>Tukar Kiri/Kanan</span>
                              </button>
                              {match.winnerSide !== 'none' && (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => void handleSetWinner(match.id, 'none')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 dark:text-amber-300 dark:bg-amber-950/50 dark:hover:bg-amber-900/50 dark:border-amber-500/35 rounded-md whitespace-nowrap cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Reset Hasil</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => {
                              if (editingNoteMatchId === match.id) {
                                setEditingNoteMatchId(null);
                              } else {
                                setEditingNoteMatchId(match.id);
                                setNoteDraft(match.keterangan || '');
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-md whitespace-nowrap cursor-pointer"
                            title="Tambah atau ubah keterangan hilir"
                          >
                            <MessageSquareText className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                            <span>{match.keterangan ? 'Ubah Keterangan' : 'Tambah Keterangan'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void deletePacuMatch(match.id)}
                            title="Hapus hilir"
                            className="p-1.5 text-stone-500 hover:text-red-700 hover:bg-red-50 dark:text-stone-400 dark:hover:text-red-400 dark:hover:bg-red-950/60 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PARTICIPANTS TAB */}
      {subTab === 'peserta' && (
        <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100">
                Daftar Jalur Peserta Iven
              </h2>
              <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                {isAdminMode
                  ? 'Pilih jalur yang berpartisipasi pada iven ini, lalu simpan sebelum menyusun pasangan hilir.'
                  : 'Seluruh jalur yang terdaftar mengikuti perlombaan pada iven ini.'}
              </p>
            </div>
            {isAdminMode && (
              <div className="flex items-center gap-3">
                {participantsSavedMsg && (
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Peserta tersimpan</span>
                )}
                <button
                  type="button"
                  disabled={savingParticipants}
                  onClick={() => void handleSaveParticipants()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  {savingParticipants
                    ? 'Menyimpan...'
                    : `Simpan Peserta (${selectedParticipantIds.length})`}
                </button>
              </div>
            )}
          </div>

          {isAdminMode ? (
            <>
              <div className="relative max-w-sm">
                <Search className="w-4 h-4 text-stone-400 dark:text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={participantSearch}
                  onChange={(e) => setParticipantSearch(e.target.value)}
                  placeholder="Cari jalur, desa, kecamatan, kabupaten..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] dark:focus:border-amber-400 rounded-lg focus:outline-none placeholder:text-stone-500"
                />
              </div>

              {allJalur.length === 0 ? (
                <div className="p-8 text-center border border-dashed border-stone-300 dark:border-[#332424] rounded-lg bg-[#FAF7F4] dark:bg-[#0E0B0B]">
                  <Award className="w-8 h-8 text-stone-400 dark:text-stone-500 mx-auto mb-2" />
                  <p className="text-sm font-medium text-stone-800 dark:text-stone-200">Master data jalur masih kosong</p>
                  <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                    Tambahkan jalur terlebih dahulu di menu Kelola Jalur.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredMasterJalur.map((j) => {
                    const checked = selectedParticipantIds.includes(j.id);
                    return (
                      <label
                        key={j.id}
                        className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-red-50 border-red-300 dark:bg-red-950/35 dark:border-amber-400/50'
                            : 'bg-[#FAF7F4] border-stone-200 hover:border-stone-300 dark:bg-[#0E0B0B] dark:border-[#2A1D1D] dark:hover:border-[#3D2B2B]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleParticipant(j.id)}
                          className="w-4 h-4 rounded border-stone-300 dark:border-[#332424] accent-red-700 dark:accent-amber-400 shrink-0"
                        />
                        <div className="w-10 h-10 rounded-md overflow-hidden border border-stone-200 dark:border-[#332424] bg-stone-900 dark:bg-black shrink-0">
                          <SafeMediaImage
                            src={j.fotoUrl}
                            fallbackSrc={DEFAULT_JALUR_IMAGE}
                            alt={j.namaJalur}
                            variant="jalur"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">{j.namaJalur}</p>
                          <p className="text-xs text-stone-600 dark:text-stone-400 truncate">
                            {j.desaAsal}, Kec. {j.kecamatanAsal}
                            {j.kabupatenAsal ? `, ${j.kabupatenAsal}` : ''}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </>
          ) : participatingJalur.length === 0 ? (
            <div className="p-8 text-center">
              <Users className="w-8 h-8 text-stone-400 dark:text-stone-500 mx-auto mb-2" />
              <p className="text-sm font-medium text-stone-800 dark:text-stone-200">Belum ada jalur peserta yang ditetapkan</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-[#2A1D1D] bg-[#FAF7F4] dark:bg-[#0E0B0B] text-xs font-medium text-stone-600 dark:text-stone-400">
                    <th className="py-2.5 px-4">No</th>
                    <th className="py-2.5 px-4">Nama Jalur</th>
                    <th className="py-2.5 px-4">Desa Asal</th>
                    <th className="py-2.5 px-4">Kecamatan Asal</th>
                    <th className="py-2.5 px-4">Kabupaten</th>
                    <th className="py-2.5 px-4 text-right">Total Poin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200 dark:divide-[#221818] text-sm">
                  {participatingJalur.map((j, idx) => (
                    <tr key={j.id} className="hover:bg-[#FAF7F4] dark:hover:bg-[#191313]">
                      <td className="py-2.5 px-4 font-mono text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-md overflow-hidden border border-stone-200 dark:border-[#332424] bg-stone-900 dark:bg-black shrink-0">
                            <SafeMediaImage
                              src={j.fotoUrl}
                              fallbackSrc={DEFAULT_JALUR_IMAGE}
                              alt={j.namaJalur}
                              variant="jalur"
                            />
                          </div>
                          <span className="font-medium text-stone-900 dark:text-stone-100">{j.namaJalur}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-stone-700 dark:text-stone-300">{j.desaAsal}</td>
                      <td className="py-2.5 px-4 text-stone-700 dark:text-stone-300">{j.kecamatanAsal}</td>
                      <td className="py-2.5 px-4 text-stone-600 dark:text-stone-400">{j.kabupatenAsal || '-'}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                        {j.totalPoints}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ADD NEW HARI & PUTARAN MODAL */}
      {addRoundModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden shadow-2xl">
            <div className="h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
            <div className="px-6 py-4 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Tambah Hari &amp; Putaran Baru
              </h2>
              <button
                type="button"
                onClick={() => setAddRoundModalOpen(false)}
                className="p-1 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitNewRound} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="newRoundDay" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Hari ke-
                  </label>
                  <input
                    id="newRoundDay"
                    type="number"
                    min={1}
                    max={SCHEMA_LIMITS.DAY_NUMBER_MAX}
                    required
                    value={newRoundDay}
                    onChange={(e) => setNewRoundDay(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] dark:focus:border-amber-400 rounded-lg focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="newRoundNum" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Putaran ke-
                  </label>
                  <input
                    id="newRoundNum"
                    type="number"
                    min={1}
                    max={20}
                    required
                    value={newRoundNum}
                    onChange={(e) => setNewRoundNum(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] dark:focus:border-amber-400 rounded-lg focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="newRoundName" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Nama Putaran
                </label>
                <input
                  id="newRoundName"
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.ROUND_NAME_MAX}
                  value={newRoundName}
                  onChange={(e) => setNewRoundName(e.target.value)}
                  placeholder="Contoh: Putaran 2 / Semifinal / Final"
                  className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] dark:focus:border-amber-400 rounded-lg focus:outline-none placeholder:text-stone-500"
                />
              </div>

              {addRoundError && (
                <p className="text-xs text-red-800 bg-red-50 border border-red-200 dark:text-red-200 dark:bg-red-950/60 dark:border-red-800/70 rounded-lg p-3">
                  {addRoundError}
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setAddRoundModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {busyAction ? 'Menyimpan...' : 'Buat Putaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MANUAL MATCH MODAL */}
      {manualModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl shadow-2xl">
            <div className="h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
            <div className="px-6 py-4 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Tambah Hilir (Hari ke-{currentRoundObj?.dayNumber || 1} · Putaran ke-{selectedRoundNum})
              </h2>
              <button
                type="button"
                onClick={() => setManualModalOpen(false)}
                className="p-1 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateManualMatch} className="p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                <div>
                  <label htmlFor="manualMatchOrder" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Nomor Hilir (Hilir ke-)
                  </label>
                  <input
                    id="manualMatchOrder"
                    type="number"
                    min={1}
                    max={200}
                    required
                    value={manualMatchOrder}
                    onChange={(e) => setManualMatchOrder(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-mono border border-stone-300 rounded-lg bg-[#FAF7F4] text-stone-900 focus:border-red-700 dark:border-[#332424] dark:bg-[#0B0909] dark:text-stone-100 dark:focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <p className="sm:col-span-2 text-xs text-stone-600 dark:text-stone-400">
                  Isi nomor hilir secara bebas jika cabut undi tidak berurutan (misal langsung ke Hilir ke-9). Anda juga bisa mengosongkan salah satu sisi terlebih dahulu.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <SearchableJalurPicker
                  label="Jalan Kiri"
                  searchQuery={manualKiriSearch}
                  onSearchChange={setManualKiriSearch}
                  selectedValue={manualKiriId}
                  onSelect={(val) => {
                    setManualKiriId(val);
                    if (val && manualKananChoice === val) {
                      setManualKananChoice('');
                    }
                  }}
                  specialOptions={[
                    {
                      value: '',
                      title: 'Belum Cabut Undi (Kosongkan Jalan Kiri)',
                      subtitle: 'Biarkan Jalan Kiri kosong dan tentukan nanti.',
                    },
                  ]}
                  groups={
                    secondaryModalPool.length > 0
                      ? [
                          { label: 'Jalur Lolos Putaran Sebelumnya', items: primaryModalPool },
                          { label: 'Peserta Iven Lainnya', items: secondaryModalPool },
                        ]
                      : [{ label: 'Daftar Jalur', items: primaryModalPool }]
                  }
                  scheduledIds={scheduledJalurIdsInRound}
                />

                <SearchableJalurPicker
                  label="Jalan Kanan (Lawan / Belum Cabut Undi / BAY)"
                  searchQuery={manualKananSearch}
                  onSearchChange={setManualKananSearch}
                  selectedValue={manualKananChoice}
                  onSelect={setManualKananChoice}
                  specialOptions={[
                    {
                      value: '',
                      title: 'Belum Cabut Undi (Menunggu Lawan)',
                      subtitle: 'Biarkan Jalan Kanan menunggu hasil cabut undi.',
                    },
                    {
                      value: '__BAY__',
                      title: 'Tanpa Lawan (BAY — Lolos Otomatis)',
                      subtitle: 'Jalan Kiri langsung dicatat menang BAY pada putaran ini.',
                    },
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
                            label: 'Daftar Lawan Tersedia',
                            items: primaryModalPool.filter((j) => j.id !== manualKiriId),
                          },
                        ]
                  }
                  scheduledIds={scheduledJalurIdsInRound}
                />
              </div>

              <div>
                <label htmlFor="manualNote" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Keterangan Tambahan (Opsional)
                </label>
                <input
                  id="manualNote"
                  type="text"
                  maxLength={SCHEMA_LIMITS.MATCH_NOTE_MAX}
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  placeholder="Contoh: Hilir pembuka / catatan khusus panitia..."
                  className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg bg-[#FAF7F4] text-stone-900 focus:border-red-700 dark:border-[#332424] dark:bg-[#0B0909] dark:text-stone-100 dark:focus:border-amber-400 focus:outline-none placeholder:text-stone-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setManualModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {busyAction ? 'Menyimpan...' : 'Tambahkan Hilir'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ATUR JUMLAH JALUR & OTOMATIS SLOT HILIR MODAL */}
      {slotsModalOpen && currentRoundObj && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden shadow-2xl">
            <div className="h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
            <div className="px-6 py-4 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Atur Jumlah Jalur (Putaran ke-{currentRoundObj.roundNumber})
              </h2>
              <button
                type="button"
                onClick={() => setSlotsModalOpen(false)}
                className="p-1 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitSlots} className="p-6 space-y-4">
              <div>
                <label htmlFor="slotsJalurCount" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Jumlah Jalur pada Putaran Ini
                </label>
                <input
                  id="slotsJalurCount"
                  type="number"
                  min={1}
                  max={200}
                  required
                  value={slotsJalurCount}
                  onChange={(e) => setSlotsJalurCount(e.target.value)}
                  className="w-full px-3.5 py-2 text-base font-mono font-bold bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] dark:focus:border-amber-400 rounded-lg focus:outline-none"
                />
                {(participatingJalur.length > 0 || (selectedRoundNum > 1 && previousRoundWinners.length > 0)) && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {participatingJalur.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSlotsJalurCount(String(participatingJalur.length))}
                        className="px-2.5 py-1 text-xs font-medium bg-stone-100 hover:bg-stone-200 text-stone-700 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:text-stone-300 border border-stone-300 dark:border-[#332424] rounded cursor-pointer"
                      >
                        Peserta Iven ({participatingJalur.length} jalur)
                      </button>
                    )}
                    {selectedRoundNum > 1 && previousRoundWinners.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSlotsJalurCount(String(previousRoundWinners.length))}
                        className="px-2.5 py-1 text-xs font-medium bg-amber-50 hover:bg-amber-100 text-amber-800 dark:bg-[#19120D] dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 rounded cursor-pointer"
                      >
                        Lolos Putaran {selectedRoundNum - 1} ({previousRoundWinners.length} jalur)
                      </button>
                    )}
                  </div>
                )}
              </div>

              {(() => {
                const n = Number(slotsJalurCount);
                const valid = Number.isInteger(n) && n >= 1 && n <= 200;
                if (!valid) return null;
                const hilirTotal = Math.ceil(n / 2);
                const isOdd = n % 2 === 1;
                return (
                  <div className="p-3.5 rounded-lg bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#2A1D1D] space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-stone-600 dark:text-stone-400">Jumlah Hilir Otomatis:</span>
                      <span className="font-mono font-bold text-red-700 dark:text-amber-300 tabular-nums">
                        {hilirTotal} Hilir (Hilir 1 s/d {hilirTotal})
                      </span>
                    </div>
                    <p className={isOdd ? 'font-semibold text-amber-800 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-400'}>
                      {isOdd
                        ? `Jumlah jalur ganjil (${n}): ${Math.floor(n / 2)} hilir berpasangan + otomatis 1 slot BAY di Hilir ke-${hilirTotal}.`
                        : `Jumlah jalur genap (${n}): ${hilirTotal} hilir berpasangan penuh (tanpa BAY).`}
                    </p>
                    <p className="text-stone-500 dark:text-stone-400 pt-0.5">
                      Hilir yang sudah diisi tidak akan tertimpa; baris kosong siap dipilih bebas tanpa urutan.
                    </p>
                  </div>
                );
              })()}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setSlotsModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {busyAction ? 'Menyimpan...' : 'Buat / Sesuaikan Tabel Hilir'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* UNIFIED EDIT TABLE SLOT / ISI UNDIAN HILIR MODAL */}
      {editMatchTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl shadow-2xl">
            <div className="h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
            <div className="px-6 py-4 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                  Isi / Ubah Tabel Hilir ke-{editMatchTarget.matchOrder}
                </h2>
                <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                  Hari ke-{currentRoundObj?.dayNumber || 1} · Putaran ke-{editMatchTarget.roundNumber} · Pilih jalur pengisi Jalan Kiri, Jalan Kanan, atau status BAY.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditMatchTarget(null)}
                className="p-1 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitEditMatch} className="p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                <div>
                  <label htmlFor="editMatchOrder" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Nomor Hilir (Hilir ke-)
                  </label>
                  <input
                    id="editMatchOrder"
                    type="number"
                    min={1}
                    max={200}
                    required
                    value={editMatchOrder}
                    onChange={(e) => setEditMatchOrder(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-mono border border-stone-300 rounded-lg bg-[#FAF7F4] text-stone-900 focus:border-red-700 dark:border-[#332424] dark:bg-[#0B0909] dark:text-stone-100 dark:focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <p className="sm:col-span-2 text-xs text-stone-600 dark:text-stone-400">
                  Anda dapat memindahkan baris ini ke nomor hilir lain atau langsung mengisi salah satu maupun kedua lajur sesuai hasil cabut undi.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div
                  className={`rounded-xl p-3 border ${
                    editMatchFocusSide === 'kiri'
                      ? 'border-amber-400 dark:border-amber-400/60 bg-amber-50/30 dark:bg-amber-950/10'
                      : 'border-stone-200 dark:border-[#241A1A]'
                  }`}
                >
                  <SearchableJalurPicker
                    label="Jalan Kiri"
                    searchQuery={editKiriSearch}
                    onSearchChange={setEditKiriSearch}
                    selectedValue={editKiriId}
                    onSelect={(val) => {
                      setEditKiriId(val);
                      if (val && editKananChoice === val) {
                        setEditKananChoice('');
                      }
                    }}
                    specialOptions={[
                      {
                        value: '',
                        title: 'Belum Cabut Undi (Kosongkan Jalan Kiri)',
                        subtitle: 'Kosongkan kolom Jalan Kiri pada baris tabel ini.',
                      },
                    ]}
                    groups={
                      secondaryModalPool.length > 0
                        ? [
                            { label: 'Jalur Lolos Putaran Sebelumnya', items: primaryModalPool },
                            { label: 'Peserta Iven Lainnya', items: secondaryModalPool },
                          ]
                        : [{ label: 'Daftar Jalur', items: primaryModalPool }]
                    }
                    scheduledIds={scheduledJalurIdsInRound}
                  />
                </div>

                <div
                  className={`rounded-xl p-3 border ${
                    editMatchFocusSide === 'kanan'
                      ? 'border-amber-400 dark:border-amber-400/60 bg-amber-50/30 dark:bg-amber-950/10'
                      : 'border-stone-200 dark:border-[#241A1A]'
                  }`}
                >
                  <SearchableJalurPicker
                    label="Jalan Kanan (Lawan / Belum Undi / BAY)"
                    searchQuery={editKananSearch}
                    onSearchChange={setEditKananSearch}
                    selectedValue={editKananChoice}
                    onSelect={setEditKananChoice}
                    specialOptions={[
                      {
                        value: '',
                        title: 'Belum Cabut Undi (Kosongkan Jalan Kanan)',
                        subtitle: 'Kosongkan kolom Jalan Kanan menunggu hasil cabut undi.',
                      },
                      {
                        value: '__BAY__',
                        title: 'Jadikan BAY (Tanpa Lawan)',
                        subtitle: 'Hilir ini ditetapkan sebagai slot BAY (lolos tanpa lawan).',
                      },
                    ]}
                    groups={
                      secondaryModalPool.length > 0
                        ? [
                            {
                              label: 'Jalur Lolos Putaran Sebelumnya',
                              items: primaryModalPool.filter((j) => j.id !== editKiriId),
                            },
                            {
                              label: 'Peserta Iven Lainnya',
                              items: secondaryModalPool.filter((j) => j.id !== editKiriId),
                            },
                          ]
                        : [
                            {
                              label: 'Daftar Lawan Tersedia',
                              items: primaryModalPool.filter((j) => j.id !== editKiriId),
                            },
                          ]
                    }
                    scheduledIds={scheduledJalurIdsInRound}
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditMatchTarget(null)}
                  className="px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 text-sm font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {busyAction ? 'Menyimpan...' : 'Simpan Pengisi Tabel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ASSIGN OPPONENT / CABUT UNDI MODAL */}
      {assignTargetMatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl shadow-2xl">
            <div className="h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
            <div className="px-6 py-4 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Cabut Undi Lawan (Hilir ke-{assignTargetMatch.matchOrder})
              </h2>
              <button
                type="button"
                onClick={() => setAssignTargetMatch(null)}
                className="p-1 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmAssignOpponent} className="p-6 space-y-4">
              <div className="p-3 bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#2A1D1D] rounded-lg">
                <p className="text-xs text-stone-600 dark:text-stone-400">Jalan Kiri</p>
                <p className="text-sm font-bold text-red-700 dark:text-amber-300">{assignTargetMatch.jalurKiriName || 'Belum dipilih'}</p>
                {assignTargetMatch.jalurKiriAsal && (
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">{assignTargetMatch.jalurKiriAsal}</p>
                )}
              </div>

              <SearchableJalurPicker
                label="Cari & Pilih Jalan Kanan (Hasil Cabut Undi)"
                searchQuery={assignKananSearch}
                onSearchChange={setAssignKananSearch}
                selectedValue={assignKananId}
                onSelect={setAssignKananId}
                specialOptions={[
                  {
                    value: '__BAY__',
                    title: 'Jadikan BAY (Tanpa Lawan)',
                    subtitle: 'Jalan Kiri menang BAY dan masuk daftar lolos putaran berikutnya.',
                  },
                ]}
                groups={[
                  { label: 'Jalur Menunggu Lawan di Putaran Ini', items: assignOpponentPools.waiting },
                  { label: 'Peserta Iven Lainnya', items: assignOpponentPools.otherParticipants },
                  { label: 'Semua Jalur Terdaftar', items: assignOpponentPools.rest },
                ]}
                scheduledIds={scheduledJalurIdsInRound}
                waitingIds={waitingSoloJalurIdsInRound}
              />

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setAssignTargetMatch(null)}
                  className="px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busyAction || !assignKananId}
                  className="px-4 py-2 text-sm font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {busyAction ? 'Menyimpan...' : 'Tetapkan Lawan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* WATERMARK SETTINGS MODAL (ADMIN) */}
      <WatermarkSettingsModal
        open={watermarkModalOpen}
        config={watermarkConfig}
        onClose={() => setWatermarkModalOpen(false)}
        onSaved={(updated) => setWatermarkConfig(updated)}
      />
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
      (j.kabupatenAsal || '').toLowerCase().includes(q) ||
      (j.alamatSingkat || '').toLowerCase().includes(q)
    );
  };

  const filteredGroups = groups
    .map((g) => ({
      label: g.label,
      items: g.items.filter(matchesQuery),
    }))
    .filter((g) => g.items.length > 0);

  const selectedJalur = groups.flatMap((g) => g.items).find((j) => j.id === selectedValue);
  const selectedSpecial = specialOptions.find((opt) => opt.value === selectedValue);

  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-stone-700 dark:text-stone-300">
        {label}
      </label>

      <div className="relative">
        <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Ketik nama jalur, desa, atau kecamatan..."
          className="w-full pl-9 pr-8 py-2 text-sm border border-stone-300 rounded-lg bg-[#FAF7F4] text-stone-900 focus:border-red-700 dark:border-[#332424] dark:bg-[#0B0909] dark:text-stone-100 dark:focus:border-amber-400 focus:outline-none placeholder:text-stone-500"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="Bersihkan pencarian"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {(selectedJalur || selectedSpecial) && (
        <div className="px-3 py-2 rounded-lg bg-amber-50/80 border border-amber-300 dark:bg-amber-950/25 dark:border-amber-500/40 text-xs">
          <span className="text-stone-600 dark:text-stone-400">Terpilih: </span>
          <span className="font-semibold text-stone-900 dark:text-stone-100">
            {selectedSpecial ? selectedSpecial.title : selectedJalur?.namaJalur}
          </span>
          {selectedJalur && (
            <span className="text-stone-600 dark:text-stone-400"> ({selectedJalur.desaAsal})</span>
          )}
        </div>
      )}

      <div className="max-h-56 overflow-y-auto rounded-lg border border-stone-200 dark:border-[#2A1D1D] bg-[#FAF7F4] dark:bg-[#0B0909] divide-y divide-stone-200 dark:divide-[#201616]">
        {!q &&
          specialOptions.map((opt) => {
            const active = selectedValue === opt.value;
            return (
              <button
                key={opt.value || '__empty__'}
                type="button"
                onClick={() => onSelect(opt.value)}
                className={`w-full px-3 py-2.5 text-left transition-colors flex items-start justify-between gap-2 cursor-pointer ${
                  active
                    ? 'bg-red-50 dark:bg-red-950/35'
                    : 'hover:bg-stone-100 dark:hover:bg-[#171111]'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                    {opt.title}
                  </p>
                  <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                    {opt.subtitle}
                  </p>
                </div>
                {active && <Check className="w-4 h-4 text-red-700 dark:text-amber-300 shrink-0 mt-0.5" />}
              </button>
            );
          })}

        {filteredGroups.length === 0 ? (
          <div className="p-4 text-center text-xs text-stone-500 dark:text-stone-400">
            Tidak ada jalur yang cocok dengan kata kunci &ldquo;{searchQuery.trim()}&rdquo;.
          </div>
        ) : (
          filteredGroups.map((group) => (
            <div key={group.label}>
              <div className="px-3 py-1.5 text-[11px] font-semibold text-stone-600 dark:text-stone-400 bg-stone-100/90 dark:bg-[#141010] sticky top-0 z-10 border-b border-stone-200 dark:border-[#241A1A]">
                {group.label} ({group.items.length})
              </div>
              <div className="divide-y divide-stone-200/70 dark:divide-[#1D1515]">
                {group.items.map((j) => {
                  const active = selectedValue === j.id;
                  const isWaiting = waitingIds?.has(j.id);
                  const isScheduled = scheduledIds?.has(j.id);
                  return (
                    <button
                      key={j.id}
                      type="button"
                      onClick={() => onSelect(j.id)}
                      className={`w-full px-3 py-2 text-left transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                        active
                          ? 'bg-red-50 dark:bg-red-950/40'
                          : 'hover:bg-stone-100 dark:hover:bg-[#171111]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-semibold truncate ${
                            active
                              ? 'text-red-800 dark:text-amber-300'
                              : 'text-stone-900 dark:text-stone-100'
                          }`}
                        >
                          {j.namaJalur}
                        </p>
                        <p className="text-[11px] text-stone-600 dark:text-stone-400 truncate">
                          {j.desaAsal}, Kec. {j.kecamatanAsal}
                          {j.kabupatenAsal ? `, ${j.kabupatenAsal}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {isWaiting ? (
                          <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                            Menunggu lawan
                          </span>
                        ) : isScheduled ? (
                          <span className="text-[11px] text-stone-500 dark:text-stone-400">
                            Terjadwal
                          </span>
                        ) : null}
                        {active && (
                          <Check className="w-4 h-4 text-red-700 dark:text-amber-300 shrink-0" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
