export interface FirestoreDailyUsageSnapshot {
  dateKey: string;
  readUnits: number;
  writeUnits: number;
  realtimeUnits: number;
  lastUpdatedAt: number | null;
}

const STORAGE_KEY = 'undian_pacu_fs_daily_usage_v1';

export function getPacificDateKey(now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function getNextQuotaResetCountdown(now = new Date()): {
  resetWibLabel: string;
  remainingLabel: string;
} {
  try {
    // Firestore resets at 00:00 America/Los_Angeles.
    const ptParts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(now);
    const ptHour = Number(ptParts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
    const ptMinute = Number(ptParts.find((p) => p.type === 'minute')?.value ?? '0');
    const minutesUntilReset = Math.max(1, 24 * 60 - (ptHour * 60 + ptMinute));
    const remH = Math.floor(minutesUntilReset / 60);
    const remM = minutesUntilReset % 60;

    // Approximate WIB reset time by adding minutesUntilReset to now
    const resetInstant = new Date(now.getTime() + minutesUntilReset * 60_000);
    const resetWib = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(resetInstant);

    return {
      resetWibLabel: `${resetWib} WIB`,
      remainingLabel: `${remH} jam ${remM} mnt`,
    };
  } catch {
    return {
      resetWibLabel: '15:00 WIB',
      remainingLabel: '-',
    };
  }
}

function createEmptySnapshot(dateKey = getPacificDateKey()): FirestoreDailyUsageSnapshot {
  return {
    dateKey,
    readUnits: 0,
    writeUnits: 0,
    realtimeUnits: 0,
    lastUpdatedAt: null,
  };
}

export function getFirestoreDailyUsage(): FirestoreDailyUsageSnapshot {
  const today = getPacificDateKey();
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return createEmptySnapshot(today);
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptySnapshot(today);
    const parsed = JSON.parse(raw) as Partial<FirestoreDailyUsageSnapshot>;
    if (!parsed || parsed.dateKey !== today) {
      const fresh = createEmptySnapshot(today);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
      return fresh;
    }
    return {
      dateKey: today,
      readUnits: Math.max(0, Math.round(Number(parsed.readUnits) || 0)),
      writeUnits: Math.max(0, Math.round(Number(parsed.writeUnits) || 0)),
      realtimeUnits: Math.max(0, Math.round(Number(parsed.realtimeUnits) || 0)),
      lastUpdatedAt: typeof parsed.lastUpdatedAt === 'number' ? parsed.lastUpdatedAt : null,
    };
  } catch {
    return createEmptySnapshot(today);
  }
}

function saveSnapshot(snap: FirestoreDailyUsageSnapshot): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
  } catch {
    // Ignore quota/storage access error
  }
}

export function estimateJsonBytes(value: unknown): number {
  try {
    return new Blob([JSON.stringify(value)]).size;
  } catch {
    return 1024;
  }
}

export function estimateWriteUnits(payload: unknown, minUnits = 1): number {
  const bytes = estimateJsonBytes(payload);
  return Math.max(minUnits, Math.ceil(bytes / 1024));
}

export function estimateReadUnits(docCount: number, approxBytes = 0): number {
  return Math.max(docCount, Math.ceil(approxBytes / 4096));
}

export function trackFirestoreReadUnits(units = 1): void {
  const add = Math.max(0, Math.round(units));
  if (add <= 0) return;
  const cur = getFirestoreDailyUsage();
  saveSnapshot({
    ...cur,
    readUnits: cur.readUnits + add,
    lastUpdatedAt: Date.now(),
  });
}

export function trackFirestoreWriteUnits(units = 1): void {
  const add = Math.max(0, Math.round(units));
  if (add <= 0) return;
  const cur = getFirestoreDailyUsage();
  saveSnapshot({
    ...cur,
    writeUnits: cur.writeUnits + add,
    lastUpdatedAt: Date.now(),
  });
}

export function trackFirestoreRealtimeUnits(units = 1): void {
  const add = Math.max(0, Math.round(units));
  if (add <= 0) return;
  const cur = getFirestoreDailyUsage();
  saveSnapshot({
    ...cur,
    realtimeUnits: cur.realtimeUnits + add,
    lastUpdatedAt: Date.now(),
  });
}

export function resetLocalFirestoreDailyUsage(): FirestoreDailyUsageSnapshot {
  const fresh = createEmptySnapshot(getPacificDateKey());
  saveSnapshot(fresh);
  return fresh;
}
