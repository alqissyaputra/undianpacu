import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { formatJalurDisplayName } from '../lib/themeUtils';
import { DEFAULT_PORTAL_SETTINGS } from '../types/models';
import { useAuth } from './AuthContext';
import { useTheme } from './ThemeContext';

export type FavoriteNotificationKind = 'racing' | 'upcoming' | 'win';

export interface FavoriteNotificationItem {
  id: string;
  kind: FavoriteNotificationKind;
  jalurId: string;
  jalurName: string;
  opponentName: string;
  eventId: string;
  eventName: string;
  roundNumber: number;
  matchId: string;
  matchOrder: number;
  title: string;
  subtitle: string;
  timestamp: number;
  isBay: boolean;
}

interface FavoritesContextValue {
  favoriteIds: string[];
  favoriteSet: Set<string>;
  isFavorite: (jalurId?: string | null) => boolean;
  toggleFavorite: (jalurId: string) => void;
  notifications: FavoriteNotificationItem[];
  unreadCount: number;
  readIds: Set<string>;
  markRead: (notifId: string) => void;
  markAllRead: () => void;
  browserAlertsSupported: boolean;
  browserAlertsEnabled: boolean;
  browserPermission: NotificationPermission | 'unsupported';
  toggleBrowserAlerts: () => Promise<void>;
}

const FavoritesContext = createContext<FavoritesContextValue | null>(null);

const FAV_IDS_KEY_PREFIX = 'undian_pacu_fav_jalur_';
const FAV_READ_KEY_PREFIX = 'undian_pacu_fav_read_';
const FAV_BROWSER_ALERTS_KEY = 'undian_pacu_fav_browser_alerts';

function readStringArrayFromStorage(key: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  } catch {
    return [];
  }
}

function writeStringArrayToStorage(key: string, values: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function FavoritesProvider({ children }: { children: React.ReactNode }) {
  const { user, publicPortal } = useAuth();
  const { jalurUseAlphabetOnly, jalurTextTransform } = useTheme();
  const storageScope = user?.uid ? user.uid : 'guest';
  const favStorageKey = `${FAV_IDS_KEY_PREFIX}${storageScope}`;
  const readStorageKey = `${FAV_READ_KEY_PREFIX}${storageScope}`;

  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    readStringArrayFromStorage(favStorageKey)
  );
  const [readIdsList, setReadIdsList] = useState<string[]>(() =>
    readStringArrayFromStorage(readStorageKey)
  );

  const browserAlertsSupported =
    typeof window !== 'undefined' && typeof window.Notification !== 'undefined';

  const [browserPermission, setBrowserPermission] = useState<NotificationPermission | 'unsupported'>(
    () => (browserAlertsSupported ? window.Notification.permission : 'unsupported')
  );

  const [browserAlertsEnabled, setBrowserAlertsEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(FAV_BROWSER_ALERTS_KEY) === 'true';
    } catch {
      return false;
    }
  });

  // Reload scoped favorites/read state when user logs in or out
  useEffect(() => {
    setFavoriteIds(readStringArrayFromStorage(favStorageKey));
    setReadIdsList(readStringArrayFromStorage(readStorageKey));
  }, [favStorageKey, readStorageKey]);

  useEffect(() => {
    writeStringArrayToStorage(favStorageKey, favoriteIds);
  }, [favStorageKey, favoriteIds]);

  useEffect(() => {
    writeStringArrayToStorage(readStorageKey, readIdsList.slice(-150));
  }, [readStorageKey, readIdsList]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(FAV_BROWSER_ALERTS_KEY, String(browserAlertsEnabled));
    } catch {
      // Ignore storage error
    }
  }, [browserAlertsEnabled]);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const readIds = useMemo(() => new Set(readIdsList), [readIdsList]);

  const isFavorite = useCallback(
    (jalurId?: string | null) => Boolean(jalurId && favoriteSet.has(jalurId)),
    [favoriteSet]
  );

  const toggleFavorite = useCallback((jalurId: string) => {
    if (!jalurId) return;
    setFavoriteIds((prev) =>
      prev.includes(jalurId) ? prev.filter((id) => id !== jalurId) : [...prev, jalurId]
    );
  }, []);

  const notifications = useMemo<FavoriteNotificationItem[]>(() => {
    if (favoriteIds.length === 0 || !publicPortal) return [];
    const events = publicPortal.events || [];
    const allMatches = publicPortal.allMatches || [];
    const jalurList = publicPortal.jalur || [];
    const portalSettings = publicPortal.portalSettings || DEFAULT_PORTAL_SETTINGS;
    const useAlpha = portalSettings.jalurUseAlphabetOnly ?? jalurUseAlphabetOnly;
    const textTf = portalSettings.jalurTextTransform ?? jalurTextTransform;

    const fmt = (raw: string) => formatJalurDisplayName(raw, useAlpha, textTf);
    const eventMap = new Map(events.map((e) => [e.id, e]));
    const jalurMap = new Map(jalurList.map((j) => [j.id, j]));

    const racingItems: FavoriteNotificationItem[] = [];
    const upcomingItems: FavoriteNotificationItem[] = [];
    const winItems: FavoriteNotificationItem[] = [];

    for (const m of allMatches) {
      const ev = eventMap.get(m.eventId);
      if (!ev) continue;

      const kiriFav = Boolean(m.jalurKiriId && favoriteSet.has(m.jalurKiriId));
      const kananFav = Boolean(m.jalurKananId && favoriteSet.has(m.jalurKananId));
      if (!kiriFav && !kananFav) continue;

      const favSideJalurId = kiriFav ? m.jalurKiriId : m.jalurKananId;
      const favRawName =
        (kiriFav ? m.jalurKiriName : m.jalurKananName) ||
        jalurMap.get(favSideJalurId)?.namaJalur ||
        'Jalur Favorit';
      const oppRawName = m.isBay
        ? 'BAY (Tanpa Lawan)'
        : kiriFav
        ? m.jalurKananName || 'Menunggu Lawan'
        : m.jalurKiriName || 'Menunggu Lawan';

      const favFormatted = fmt(favRawName);
      const oppFormatted = m.isBay ? 'BAY' : fmt(oppRawName);
      const ts = m.updatedAt || m.createdAt || 0;

      // 1. Currently Racing
      if (m.isRacing && !m.isBay && m.winnerSide === 'none') {
        const bothFav = kiriFav && kananFav;
        const label = bothFav
          ? `${fmt(m.jalurKiriName)} vs ${fmt(m.jalurKananName)}`
          : favFormatted;
        racingItems.push({
          id: `racing_${m.id}_${favSideJalurId}`,
          kind: 'racing',
          jalurId: favSideJalurId,
          jalurName: label,
          opponentName: bothFav ? '' : oppFormatted,
          eventId: ev.id,
          eventName: ev.namaIven,
          roundNumber: m.roundNumber,
          matchId: m.id,
          matchOrder: m.matchOrder,
          title: `${label} Sedang Berpacu!`,
          subtitle: bothFav
            ? `${ev.namaIven} · Putaran ${m.roundNumber} · Hilir #${m.matchOrder}`
            : `${ev.namaIven} · Putaran ${m.roundNumber} · Hilir #${m.matchOrder} vs ${oppFormatted}`,
          timestamp: ts || Date.now(),
          isBay: false,
        });
        continue;
      }

      // 2. Upcoming / Scheduled in Active or Upcoming Events
      if (m.winnerSide === 'none' && (ev.status === 'Berlangsung' || ev.status === 'Akan Datang')) {
        const bothFav = kiriFav && kananFav;
        const label = bothFav
          ? `${fmt(m.jalurKiriName)} vs ${fmt(m.jalurKananName)}`
          : favFormatted;
        upcomingItems.push({
          id: `upcoming_${m.id}_${favSideJalurId}`,
          kind: 'upcoming',
          jalurId: favSideJalurId,
          jalurName: label,
          opponentName: bothFav ? '' : oppFormatted,
          eventId: ev.id,
          eventName: ev.namaIven,
          roundNumber: m.roundNumber,
          matchId: m.id,
          matchOrder: m.matchOrder,
          title: `Jadwal Hilir #${m.matchOrder}: ${label}`,
          subtitle: m.isBay
            ? `${ev.namaIven} · Putaran ${m.roundNumber} · Lolos BAY`
            : bothFav
            ? `${ev.namaIven} · Putaran ${m.roundNumber} (Sesama Favorit)`
            : `${ev.namaIven} · Putaran ${m.roundNumber} · Lawan: ${oppFormatted}`,
          timestamp: ts,
          isBay: m.isBay,
        });
        continue;
      }

      // 3. Won / Advanced
      if (
        (m.winnerSide === 'kiri' || m.winnerSide === 'kanan' || m.winnerSide === 'bay') &&
        m.winnerJalurId &&
        favoriteSet.has(m.winnerJalurId)
      ) {
        const winName = fmt(m.winnerJalurName || jalurMap.get(m.winnerJalurId)?.namaJalur || '');
        const loserName = m.isBay
          ? 'BAY'
          : m.winnerSide === 'kiri'
          ? fmt(m.jalurKananName)
          : fmt(m.jalurKiriName);
        winItems.push({
          id: `win_${m.id}_${m.winnerSide}_${m.winnerJalurId}`,
          kind: 'win',
          jalurId: m.winnerJalurId,
          jalurName: winName,
          opponentName: loserName,
          eventId: ev.id,
          eventName: ev.namaIven,
          roundNumber: m.roundNumber,
          matchId: m.id,
          matchOrder: m.matchOrder,
          title: m.isBay
            ? `${winName} Lolos (BAY)`
            : `${winName} Menang Hilir #${m.matchOrder}!`,
          subtitle: m.isBay
            ? `${ev.namaIven} · Putaran ${m.roundNumber}`
            : `${ev.namaIven} · Putaran ${m.roundNumber} · Kalahkan ${loserName}`,
          timestamp: ts,
          isBay: m.isBay,
        });
      }
    }

    racingItems.sort((a, b) => b.timestamp - a.timestamp || a.matchOrder - b.matchOrder);
    upcomingItems.sort((a, b) => a.roundNumber - b.roundNumber || a.matchOrder - b.matchOrder);
    winItems.sort((a, b) => b.timestamp - a.timestamp || b.roundNumber - a.roundNumber);

    return [...racingItems, ...upcomingItems.slice(0, 12), ...winItems.slice(0, 10)];
  }, [favoriteIds.length, favoriteSet, publicPortal, jalurUseAlphabetOnly, jalurTextTransform]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !readIds.has(n.id)).length,
    [notifications, readIds]
  );

  const markRead = useCallback((notifId: string) => {
    setReadIdsList((prev) => (prev.includes(notifId) ? prev : [...prev, notifId]));
  }, []);

  const markAllRead = useCallback(() => {
    setReadIdsList((prev) => {
      const nextSet = new Set(prev);
      notifications.forEach((n) => nextSet.add(n.id));
      return Array.from(nextSet);
    });
  }, [notifications]);

  // Trigger optional browser push notifications when new live/win transitions occur after initial hydration
  const seenBrowserNotifIdsRef = useRef<Set<string>>(new Set());
  const browserNotifierReadyRef = useRef(false);

  useEffect(() => {
    if (!publicPortal) return;
    if (!browserNotifierReadyRef.current) {
      notifications.forEach((n) => seenBrowserNotifIdsRef.current.add(n.id));
      browserNotifierReadyRef.current = true;
      return;
    }

    if (!browserAlertsSupported || !browserAlertsEnabled || window.Notification.permission !== 'granted') {
      notifications.forEach((n) => seenBrowserNotifIdsRef.current.add(n.id));
      return;
    }

    for (const item of notifications) {
      if (seenBrowserNotifIdsRef.current.has(item.id)) continue;
      seenBrowserNotifIdsRef.current.add(item.id);
      if (item.kind === 'racing' || item.kind === 'win') {
        try {
          new window.Notification(item.title, {
            body: item.subtitle,
            tag: item.id,
          });
        } catch {
          // Ignore environments blocking Notification constructor
        }
      }
    }
  }, [notifications, publicPortal, browserAlertsSupported, browserAlertsEnabled]);

  const toggleBrowserAlerts = useCallback(async () => {
    if (!browserAlertsSupported) return;
    if (browserAlertsEnabled) {
      setBrowserAlertsEnabled(false);
      return;
    }
    try {
      const perm =
        window.Notification.permission === 'granted'
          ? 'granted'
          : await window.Notification.requestPermission();
      setBrowserPermission(perm);
      if (perm === 'granted') {
        setBrowserAlertsEnabled(true);
      }
    } catch {
      // Ignore permission rejection
    }
  }, [browserAlertsSupported, browserAlertsEnabled]);

  const value = useMemo<FavoritesContextValue>(
    () => ({
      favoriteIds,
      favoriteSet,
      isFavorite,
      toggleFavorite,
      notifications,
      unreadCount,
      readIds,
      markRead,
      markAllRead,
      browserAlertsSupported,
      browserAlertsEnabled,
      browserPermission,
      toggleBrowserAlerts,
    }),
    [
      favoriteIds,
      favoriteSet,
      isFavorite,
      toggleFavorite,
      notifications,
      unreadCount,
      readIds,
      markRead,
      markAllRead,
      browserAlertsSupported,
      browserAlertsEnabled,
      browserPermission,
      toggleBrowserAlerts,
    ]
  );

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

export function useFavorites(): FavoritesContextValue {
  const ctx = useContext(FavoritesContext);
  if (!ctx) {
    throw new Error('useFavorites must be used inside FavoritesProvider');
  }
  return ctx;
}
