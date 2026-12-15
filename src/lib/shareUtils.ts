import { formatEventDateRange } from './format';
import { formatJalurDisplayName } from './themeUtils';
import { Jalur, JalurTextTransform, PacuEvent, PacuMatch } from '../types/models';

export interface SharePayload {
  title: string;
  subtitle?: string;
  text: string;
  url: string;
}

export interface JalurTypographyOptions {
  useAlphabetOnly?: boolean;
  textTransform?: JalurTextTransform;
}

export function buildPortalShareUrl(params: {
  eventId?: string;
  roundNumber?: number;
  matchId?: string;
  jalurId?: string;
}): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  url.hash = '';
  url.search = '';
  if (params.jalurId) {
    url.searchParams.set('jalur', params.jalurId);
  } else if (params.eventId) {
    url.searchParams.set('event', params.eventId);
    if (params.roundNumber && params.roundNumber >= 1) {
      url.searchParams.set('round', String(params.roundNumber));
    }
    if (params.matchId) {
      url.searchParams.set('match', params.matchId);
    }
  }
  return url.toString();
}

export function buildWhatsAppShareHref(text: string, url: string): string {
  const combined = url ? `${text}\n\n${url}` : text;
  return `https://wa.me/?text=${encodeURIComponent(combined)}`;
}

export function buildFacebookShareHref(url: string, quoteText?: string): string {
  const u = new URL('https://www.facebook.com/sharer/sharer.php');
  u.searchParams.set('u', url);
  if (quoteText) {
    u.searchParams.set('quote', quoteText);
  }
  return u.toString();
}

export function buildXShareHref(text: string, url: string): string {
  const u = new URL('https://twitter.com/intent/tweet');
  u.searchParams.set('text', text);
  if (url) {
    u.searchParams.set('url', url);
  }
  return u.toString();
}

export function buildEventSharePayload(
  event: PacuEvent,
  options?: {
    roundNumber?: number;
    roundName?: string;
    totalMatchesInRound?: number;
    typo?: JalurTypographyOptions;
  }
): SharePayload {
  const useAlpha = options?.typo?.useAlphabetOnly ?? false;
  const textTf = options?.typo?.textTransform ?? 'none';
  const dateRange = formatEventDateRange(event.tanggalMulai, event.tanggalSelesai);
  const url = buildPortalShareUrl({
    eventId: event.id,
    roundNumber: options?.roundNumber,
  });

  const lines = [
    `*${event.namaIven}*`,
    `Lokasi: ${event.lokasi}`,
    `Jadwal: ${dateRange} (${event.status})`,
  ];

  if (options?.roundNumber) {
    const rLabel =
      options.roundName && options.roundName !== `Putaran ${options.roundNumber}`
        ? `Putaran ${options.roundNumber} (${options.roundName})`
        : `Putaran ${options.roundNumber}`;
    lines.push(
      typeof options.totalMatchesInRound === 'number'
        ? `Undian: ${rLabel} · ${options.totalMatchesInRound} hilir`
        : `Undian: ${rLabel}`
    );
  } else {
    lines.push(`Peserta: ${event.participantIds?.length || 0} jalur terdaftar`);
  }

  if (event.championJalurName) {
    lines.push(`Juara 1: ${formatJalurDisplayName(event.championJalurName, useAlpha, textTf)}`);
  }

  lines.push('Pantau bagan undian & hasil lengkapnya di Undian Pacu:');

  return {
    title: `Bagikan Iven: ${event.namaIven}`,
    subtitle: options?.roundNumber ? `Putaran ke-${options.roundNumber}` : event.lokasi,
    text: lines.join('\n'),
    url,
  };
}

export function buildMatchSharePayload(
  event: PacuEvent,
  match: PacuMatch,
  typo?: JalurTypographyOptions
): SharePayload {
  const useAlpha = typo?.useAlphabetOnly ?? false;
  const textTf = typo?.textTransform ?? 'none';
  const fmt = (raw?: string) => (raw ? formatJalurDisplayName(raw, useAlpha, textTf) : '');

  const kiriName = match.jalurKiriName ? fmt(match.jalurKiriName) : 'Belum Cabut Undi';
  const kananName = match.isBay
    ? 'BAY (Tanpa Lawan)'
    : match.jalurKananName
    ? fmt(match.jalurKananName)
    : 'Belum Cabut Undi';

  const statusLine = match.isBay
    ? `Status: Lolos BAY (${kiriName})`
    : match.winnerSide === 'kiri' || match.winnerSide === 'kanan'
    ? `Pemenang: ${fmt(match.winnerJalurName)}`
    : match.isRacing
    ? 'Status: SEDANG BERPACU LIVE!'
    : 'Status: Menunggu Hasil Pacu';

  const url = buildPortalShareUrl({
    eventId: event.id,
    roundNumber: match.roundNumber,
    matchId: match.id,
  });

  const text = [
    `*Hilir ke-${match.matchOrder} · Putaran ${match.roundNumber}*`,
    `${event.namaIven} (${event.lokasi})`,
    `Jalan Kiri: ${kiriName}`,
    `Jalan Kanan: ${kananName}`,
    statusLine,
    'Lihat detail hilir & undian lengkap di Undian Pacu:',
  ].join('\n');

  return {
    title: `Bagikan Hilir ke-${match.matchOrder}`,
    subtitle: `${kiriName} vs ${kananName}`,
    text,
    url,
  };
}

export function buildJalurSharePayload(
  jalur: Jalur,
  options?: {
    rankNumber?: number | null;
    juara1Count?: number;
    winRate?: number;
    typo?: JalurTypographyOptions;
  }
): SharePayload {
  const useAlpha = options?.typo?.useAlphabetOnly ?? false;
  const textTf = options?.typo?.textTransform ?? 'none';
  const displayName = formatJalurDisplayName(jalur.namaJalur, useAlpha, textTf);
  const asal = [
    jalur.desaAsal ? `Desa ${jalur.desaAsal}` : '',
    jalur.kecamatanAsal ? `Kec. ${jalur.kecamatanAsal}` : '',
    jalur.kabupatenAsal || '',
  ]
    .filter(Boolean)
    .join(', ');

  const url = buildPortalShareUrl({ jalurId: jalur.id });

  const statsParts = [
    `${jalur.totalWins} menang`,
    `${jalur.totalPoints} poin`,
    `${jalur.totalEvents} iven`,
  ];
  if (typeof options?.winRate === 'number') {
    statsParts.push(`rasio ${options.winRate}%`);
  }
  if (typeof options?.juara1Count === 'number' && options.juara1Count > 0) {
    statsParts.push(`${options.juara1Count}x Juara 1`);
  }

  const lines = [
    `*Profil Jalur: ${displayName}*`,
    asal ? `Asal: ${asal}` : '',
    options?.rankNumber ? `Peringkat Klasemen: #${options.rankNumber}` : '',
    `Statistik: ${statsParts.join(' · ')}`,
    'Lihat profil lengkap, daftar tukang, & jadwal hilir di Undian Pacu:',
  ].filter(Boolean);

  return {
    title: `Bagikan Profil ${displayName}`,
    subtitle: asal || undefined,
    text: lines.join('\n'),
    url,
  };
}
