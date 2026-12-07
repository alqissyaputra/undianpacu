function toDate(value: number | string | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateTime(ts: number | string | Date | null | undefined): string {
  const date = toDate(ts);
  if (!date) return 'Baru saja';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatDateShort(ts: number | string | Date | null | undefined): string {
  const date = toDate(ts);
  if (!date) return 'Baru saja';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatEventDateRange(
  tanggalMulai: string,
  tanggalSelesai?: string | null
): string {
  const startRaw = (tanggalMulai || '').trim();
  const endRaw = (tanggalSelesai || '').trim();
  if (!startRaw) return '-';

  const isoRe = /^(\d{4})-(\d{2})-(\d{2})$/;
  const startMatch = isoRe.exec(startRaw);
  const endMatch = endRaw ? isoRe.exec(endRaw) : null;

  if (!startMatch) {
    if (endRaw && endRaw !== startRaw) {
      return `${startRaw} s/d ${endRaw}`;
    }
    return startRaw;
  }

  const startDate = new Date(
    Number(startMatch[1]),
    Number(startMatch[2]) - 1,
    Number(startMatch[3])
  );
  const fullFmt = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  if (!endRaw || endRaw === startRaw || !endMatch) {
    if (endRaw && endRaw !== startRaw) {
      return `${fullFmt.format(startDate)} s/d ${endRaw}`;
    }
    return fullFmt.format(startDate);
  }

  const endDate = new Date(Number(endMatch[1]), Number(endMatch[2]) - 1, Number(endMatch[3]));

  if (startMatch[1] === endMatch[1] && startMatch[2] === endMatch[2]) {
    const startDay = startMatch[3];
    return `${startDay} – ${fullFmt.format(endDate)}`;
  }

  if (startMatch[1] === endMatch[1]) {
    const dayMonthFmt = new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
    });
    return `${dayMonthFmt.format(startDate)} – ${fullFmt.format(endDate)}`;
  }

  return `${fullFmt.format(startDate)} – ${fullFmt.format(endDate)}`;
}

export function sortByCreatedDesc<
  T extends { createdAt: number | string | Date | null | undefined },
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const da = toDate(a.createdAt);
    const db = toDate(b.createdAt);
    const ta = da ? da.getTime() : Date.now();
    const tb = db ? db.getTime() : Date.now();
    return tb - ta;
  });
}
