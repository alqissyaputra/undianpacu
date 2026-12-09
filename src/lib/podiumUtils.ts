import type { EventChampionEntry } from '../types/models.ts';

export interface PodiumMatchLike {
  roundNumber: number;
  matchOrder: number;
  jalurKiriId: string;
  jalurKiriName: string;
  jalurKananId: string;
  jalurKananName: string;
  isBay: boolean;
  matchType?: string | null;
  winnerSide: string;
  winnerJalurId: string;
  winnerJalurName: string;
}

export interface AutoPodiumResult {
  podium: EventChampionEntry[];
  isFinalConcluded: boolean;
}

interface JalurPick {
  jalurId: string;
  jalurName: string;
}

function getMatchWinner(m: PodiumMatchLike): JalurPick | null {
  if (m.winnerSide === 'kiri' && m.jalurKiriId) {
    return { jalurId: m.jalurKiriId, jalurName: m.jalurKiriName || 'Jalur' };
  }
  if (m.winnerSide === 'kanan' && m.jalurKananId) {
    return { jalurId: m.jalurKananId, jalurName: m.jalurKananName || 'Jalur' };
  }
  return null;
}

function getMatchLoser(m: PodiumMatchLike): JalurPick | null {
  if (m.winnerSide === 'kiri' && m.jalurKananId) {
    return { jalurId: m.jalurKananId, jalurName: m.jalurKananName || 'Jalur' };
  }
  if (m.winnerSide === 'kanan' && m.jalurKiriId) {
    return { jalurId: m.jalurKiriId, jalurName: m.jalurKiriName || 'Jalur' };
  }
  return null;
}

function attachExistingPrizes(
  picks: Array<{ rank: number; jalurId: string; jalurName: string }>,
  existingChampions: EventChampionEntry[] = []
): EventChampionEntry[] {
  return picks.map((p) => {
    const bySameJalur = existingChampions.find((c) => c.jalurId === p.jalurId);
    const bySameRank = existingChampions.find((c) => c.rank === p.rank);
    const hadiah = bySameJalur?.hadiah || bySameRank?.hadiah || '';
    return {
      rank: p.rank,
      jalurId: p.jalurId,
      jalurName: p.jalurName,
      hadiah,
    };
  });
}

function isThirdPlaceMatch(m: PodiumMatchLike): boolean {
  return (
    m.matchType === 'perebutan_juara_3_4' || m.matchType === 'perebutan_juara_3_4_cabut_undi'
  );
}

function isSpecialPlayoffMatch(m: PodiumMatchLike): boolean {
  return m.matchType === 'perebutan_juara_2' || isThirdPlaceMatch(m);
}

/**
 * Automatically derives podium rankings (Juara 1, 2, 3, dst) from the final/latest
 * bracket matches of an event, supporting knockout, Semifinal + Perebutan Juara 3 & 4
 * (pacu / cabut undi), and Final Segitiga + Playoff Juara 2.
 */
export function computeAutoPodiumFromMatches(
  rawMatches: PodiumMatchLike[],
  existingChampions: EventChampionEntry[] = []
): AutoPodiumResult {
  const allMatches = rawMatches.filter((m) => m.roundNumber >= 1);
  const assignedMatches = allMatches.filter((m) => Boolean(m.jalurKiriId || m.jalurKananId));
  const decidedRacing = assignedMatches.filter(
    (m) => !m.isBay && (m.winnerSide === 'kiri' || m.winnerSide === 'kanan')
  );

  if (decidedRacing.length === 0) {
    return { podium: [], isFinalConcluded: false };
  }

  const highestAssignedRound = Math.max(...assignedMatches.map((m) => m.roundNumber));
  const topAllSlots = allMatches.filter((m) => m.roundNumber === highestAssignedRound);
  const topAssigned = assignedMatches
    .filter((m) => m.roundNumber === highestAssignedRound)
    .sort((a, b) => a.matchOrder - b.matchOrder);

  const mainTopAssigned = topAssigned.filter((m) => !isSpecialPlayoffMatch(m));
  const playoffTopAssigned = topAssigned.filter((m) => m.matchType === 'perebutan_juara_2');
  const thirdPlaceTopAssigned = topAssigned.filter(isThirdPlaceMatch);
  const emptyMainSlots = topAllSlots.filter(
    (m) => !isSpecialPlayoffMatch(m) && !m.jalurKiriId && !m.jalurKananId
  );

  const isSingleFinalRound =
    mainTopAssigned.length === 1 &&
    !mainTopAssigned[0].isBay &&
    (mainTopAssigned[0].winnerSide === 'kiri' || mainTopAssigned[0].winnerSide === 'kanan') &&
    emptyMainSlots.length === 0 &&
    (highestAssignedRound > 1 || topAllSlots.length <= 2);

  if (!isSingleFinalRound) {
    return { podium: [], isFinalConcluded: false };
  }

  const finalMatch = mainTopAssigned[0];
  const finalWinner = getMatchWinner(finalMatch);
  const finalLoser = getMatchLoser(finalMatch);
  if (!finalWinner) {
    return { podium: [], isFinalConcluded: false };
  }

  const picks: Array<{ rank: number; jalurId: string; jalurName: string }> = [];
  const usedIds = new Set<string>();
  const pushUnique = (rank: number, item: JalurPick | null) => {
    if (!item || !item.jalurId || usedIds.has(item.jalurId)) return;
    usedIds.add(item.jalurId);
    picks.push({ rank, jalurId: item.jalurId, jalurName: item.jalurName });
  };

  pushUnique(1, finalWinner);

  const prevAssigned = assignedMatches
    .filter((m) => m.roundNumber === highestAssignedRound - 1)
    .sort((a, b) => a.matchOrder - b.matchOrder);
  const prevRacing = prevAssigned.filter(
    (m) => !m.isBay && (m.winnerSide === 'kiri' || m.winnerSide === 'kanan')
  );
  const prevBay = prevAssigned.find((m) => m.isBay && Boolean(m.jalurKiriId));
  const isPrevTriFinal = prevAssigned.length === 2 && prevRacing.length === 1 && Boolean(prevBay);

  const playoffMatch = playoffTopAssigned[0];
  const thirdPlaceMatch = thirdPlaceTopAssigned[0];

  if (playoffMatch) {
    const playoffDecided =
      !playoffMatch.isBay &&
      (playoffMatch.winnerSide === 'kiri' || playoffMatch.winnerSide === 'kanan');
    if (playoffDecided) {
      pushUnique(2, getMatchWinner(playoffMatch));
      pushUnique(3, getMatchLoser(playoffMatch));
    }
  } else if (thirdPlaceMatch) {
    pushUnique(2, finalLoser);
    const thirdDecided =
      !thirdPlaceMatch.isBay &&
      (thirdPlaceMatch.winnerSide === 'kiri' || thirdPlaceMatch.winnerSide === 'kanan');
    if (thirdDecided) {
      pushUnique(3, getMatchWinner(thirdPlaceMatch));
      pushUnique(4, getMatchLoser(thirdPlaceMatch));
    }
  } else if (isPrevTriFinal && prevRacing[0] && prevBay) {
    const triLoser = getMatchLoser(prevRacing[0]);
    pushUnique(2, finalLoser);
    pushUnique(3, triLoser);
  } else {
    pushUnique(2, finalLoser);
    let nextRank = 3;
    for (const pm of prevRacing) {
      const loser = getMatchLoser(pm);
      if (loser && !usedIds.has(loser.jalurId)) {
        pushUnique(nextRank, loser);
        nextRank += 1;
      }
    }
  }

  return {
    podium: attachExistingPrizes(picks, existingChampions),
    isFinalConcluded: true,
  };
}

/**
 * Fallback extractor for Admin's manual "Isi Otomatis dari Pemenang Terakhir" button
 * when a tournament hasn't strictly reached a 1-match Final yet.
 */
export function extractLatestWinnersPodium(
  rawMatches: PodiumMatchLike[],
  existingChampions: EventChampionEntry[] = []
): EventChampionEntry[] {
  const strict = computeAutoPodiumFromMatches(rawMatches, existingChampions);
  if (strict.isFinalConcluded && strict.podium.length > 0) {
    return strict.podium;
  }

  const assignedMatches = rawMatches.filter((m) => Boolean(m.jalurKiriId || m.jalurKananId));
  const decidedRacing = assignedMatches.filter(
    (m) => !m.isBay && (m.winnerSide === 'kiri' || m.winnerSide === 'kanan')
  );
  if (decidedRacing.length === 0) return [];

  const highestDecidedRound = Math.max(...decidedRacing.map((m) => m.roundNumber));
  const roundMatches = decidedRacing
    .filter((m) => m.roundNumber === highestDecidedRound)
    .sort((a, b) => a.matchOrder - b.matchOrder);

  const picks: Array<{ rank: number; jalurId: string; jalurName: string }> = [];
  const usedIds = new Set<string>();
  let nextRank = 1;

  for (const m of roundMatches) {
    const w = getMatchWinner(m);
    if (w && !usedIds.has(w.jalurId)) {
      usedIds.add(w.jalurId);
      picks.push({ rank: nextRank, jalurId: w.jalurId, jalurName: w.jalurName });
      nextRank += 1;
    }
  }
  for (const m of roundMatches) {
    if (picks.length >= 4) break;
    const l = getMatchLoser(m);
    if (l && !usedIds.has(l.jalurId)) {
      usedIds.add(l.jalurId);
      picks.push({ rank: nextRank, jalurId: l.jalurId, jalurName: l.jalurName });
      nextRank += 1;
    }
  }

  return attachExistingPrizes(picks, existingChampions);
}
