import { GState, jsPDF } from 'jspdf';
import autoTable, { RowInput } from 'jspdf-autotable';
import { formatEventDateRange } from './format';
import {
  DEFAULT_PDF_WATERMARK_CONFIG,
  Jalur,
  PacuEvent,
  PacuMatch,
  PacuRound,
  PdfWatermarkColor,
  PdfWatermarkConfig,
} from '../types/models';

type RgbTuple = [number, number, number];

const WATERMARK_RGB: Record<PdfWatermarkColor, RgbTuple> = {
  red: [185, 28, 28],
  amber: [180, 120, 10],
  slate: [71, 85, 105],
  black: [20, 20, 20],
};

function hexToRgb(hex: string | undefined, fallback: RgbTuple): RgbTuple {
  if (!hex) return fallback;
  const cleaned = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return fallback;
  return [
    parseInt(cleaned.slice(0, 2), 16),
    parseInt(cleaned.slice(2, 4), 16),
    parseInt(cleaned.slice(4, 6), 16),
  ];
}

function darkenRgb(rgb: RgbTuple, factor = 0.82): RgbTuple {
  return [
    Math.max(0, Math.round(rgb[0] * factor)),
    Math.max(0, Math.round(rgb[1] * factor)),
    Math.max(0, Math.round(rgb[2] * factor)),
  ];
}

function mixWithWhite(rgb: RgbTuple, whiteWeight = 0.92): RgbTuple {
  const colorWeight = 1 - whiteWeight;
  return [
    Math.min(255, Math.round(rgb[0] * colorWeight + 255 * whiteWeight)),
    Math.min(255, Math.round(rgb[1] * colorWeight + 255 * whiteWeight)),
    Math.min(255, Math.round(rgb[2] * colorWeight + 255 * whiteWeight)),
  ];
}

function sanitizePdfFilename(raw: string): string {
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || 'aduan-pacu';
}

function applyWatermarkToPage(
  doc: jsPDF,
  config: PdfWatermarkConfig,
  pageWidth: number,
  pageHeight: number
): void {
  if (!config.enabled || !config.text.trim()) return;

  const [r, g, b] = WATERMARK_RGB[config.color] || WATERMARK_RGB.red;
  const opacity = Math.min(0.45, Math.max(0.05, config.opacity));
  const angle = Math.min(60, Math.max(-60, config.angle));
  const baseFont = Math.min(72, Math.max(20, config.fontSize));

  doc.saveGraphicsState();
  doc.setGState(new GState({ opacity }));
  doc.setTextColor(r, g, b);

  if (config.layout === 'tiled') {
    const tileFont = Math.max(14, Math.round(baseFont * 0.5));
    const subFont = Math.max(9, Math.round(tileFont * 0.42));
    const cols = [pageWidth * 0.22, pageWidth * 0.54, pageWidth * 0.84];
    const rows = [pageHeight * 0.3, pageHeight * 0.72];

    for (const y of rows) {
      for (const x of cols) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(tileFont);
        doc.text(config.text, x, y, { angle, align: 'center', baseline: 'middle' });
        if (config.subtext.trim()) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(subFont);
          doc.text(config.subtext.trim(), x, y + tileFont * 0.42, {
            angle,
            align: 'center',
            baseline: 'middle',
          });
        }
      }
    }
  } else {
    const cx = pageWidth / 2;
    const cy = pageHeight / 2 + 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(baseFont);
    doc.text(config.text, cx, cy, { angle, align: 'center', baseline: 'middle' });

    if (config.subtext.trim()) {
      const subFont = Math.max(11, Math.round(baseFont * 0.36));
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(subFont);
      doc.text(config.subtext.trim(), cx, cy + Math.round(baseFont * 0.42), {
        angle,
        align: 'center',
        baseline: 'middle',
      });
    }
  }

  doc.restoreGraphicsState();
}

function resolveShortAddress(
  jalurId: string,
  fallbackAsal: string,
  jalurMap: Map<string, Jalur>
): string {
  const jalur = jalurId ? jalurMap.get(jalurId) : undefined;
  const customShort = jalur?.alamatSingkat?.trim();
  if (customShort) return customShort;

  if (jalur) {
    const compact = [jalur.desaAsal, jalur.kecamatanAsal].filter(Boolean).join(', ');
    if (compact) return compact;
  }

  const parts = fallbackAsal
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 0) {
    return parts.slice(0, 2).join(', ');
  }
  return '-';
}

export type PdfExportScope = 'round' | 'day' | 'all';

export interface ExportAduanPacuPdfOptions {
  event: PacuEvent;
  rounds: PacuRound[];
  matches: PacuMatch[];
  allJalur: Jalur[];
  scope: PdfExportScope;
  selectedRoundNum: number;
  selectedDayNum?: number;
  watermarkConfig?: PdfWatermarkConfig | null;
}

interface PdfLayoutPreset {
  orientation: 'landscape' | 'portrait';
  marginX: number;
  bottomMargin: number;
  kopHeaderFontSize: number;
  titleFontSize: number;
  metaFontSize: number;
  scopeFontSize: number;
  kopLineStep: number;
  nameFontSize: number;
  addrFontSize: number;
  hilirNumberFontSize: number;
  headFontSize: number;
  cellPadding: number;
  centerColWidth: number;
  nameRatio: number;
}

const PDF_LAYOUT_PRESETS: PdfLayoutPreset[] = [
  // 1. Spacious A4 Landscape
  {
    orientation: 'landscape',
    marginX: 12,
    bottomMargin: 13,
    kopHeaderFontSize: 9.5,
    titleFontSize: 14,
    metaFontSize: 8.6,
    scopeFontSize: 9.6,
    kopLineStep: 4.5,
    nameFontSize: 10.5,
    addrFontSize: 9,
    hilirNumberFontSize: 13.5,
    headFontSize: 9.2,
    cellPadding: 3.0,
    centerColWidth: 20,
    nameRatio: 0.62,
  },
  // 2. Medium A4 Landscape
  {
    orientation: 'landscape',
    marginX: 10,
    bottomMargin: 11,
    kopHeaderFontSize: 8.8,
    titleFontSize: 12.8,
    metaFontSize: 8.2,
    scopeFontSize: 9.0,
    kopLineStep: 4.1,
    nameFontSize: 9.2,
    addrFontSize: 8,
    hilirNumberFontSize: 11.5,
    headFontSize: 8.5,
    cellPadding: 2.0,
    centerColWidth: 18,
    nameRatio: 0.62,
  },
  // 3. Balanced A4 Portrait
  {
    orientation: 'portrait',
    marginX: 9,
    bottomMargin: 11,
    kopHeaderFontSize: 8.6,
    titleFontSize: 12.2,
    metaFontSize: 8.0,
    scopeFontSize: 8.8,
    kopLineStep: 4.0,
    nameFontSize: 9.2,
    addrFontSize: 8,
    hilirNumberFontSize: 11.5,
    headFontSize: 8.4,
    cellPadding: 1.9,
    centerColWidth: 15,
    nameRatio: 0.61,
  },
  // 4. Compact A4 Portrait
  {
    orientation: 'portrait',
    marginX: 8,
    bottomMargin: 10,
    kopHeaderFontSize: 8.0,
    titleFontSize: 11.2,
    metaFontSize: 7.5,
    scopeFontSize: 8.3,
    kopLineStep: 3.6,
    nameFontSize: 8.2,
    addrFontSize: 7.2,
    hilirNumberFontSize: 10,
    headFontSize: 7.8,
    cellPadding: 1.35,
    centerColWidth: 14,
    nameRatio: 0.61,
  },
  // 5. Dense A4 Portrait (~45 rows)
  {
    orientation: 'portrait',
    marginX: 7,
    bottomMargin: 9,
    kopHeaderFontSize: 7.6,
    titleFontSize: 10.5,
    metaFontSize: 7.2,
    scopeFontSize: 8.0,
    kopLineStep: 3.4,
    nameFontSize: 7.3,
    addrFontSize: 6.5,
    hilirNumberFontSize: 9,
    headFontSize: 7.2,
    cellPadding: 0.95,
    centerColWidth: 13,
    nameRatio: 0.61,
  },
  // 6. Ultra-dense A4 Portrait (~60+ rows on 1 page)
  {
    orientation: 'portrait',
    marginX: 6,
    bottomMargin: 8.5,
    kopHeaderFontSize: 7.2,
    titleFontSize: 9.8,
    metaFontSize: 6.8,
    scopeFontSize: 7.6,
    kopLineStep: 3.1,
    nameFontSize: 6.5,
    addrFontSize: 5.9,
    hilirNumberFontSize: 8.2,
    headFontSize: 6.8,
    cellPadding: 0.68,
    centerColWidth: 12,
    nameRatio: 0.61,
  },
];

type PdfTableRowMeta =
  | { kind: 'group'; label: string }
  | { kind: 'match'; match: PacuMatch };

function drawWinnerHalfBorder(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  height: number,
  side: 'left-half' | 'right-half',
  lineWidth: number
): void {
  const inset = 0.35;
  const topY = y + inset;
  const bottomY = y + height - inset;

  doc.saveGraphicsState();
  doc.setDrawColor(22, 163, 74);
  doc.setLineWidth(lineWidth);

  if (side === 'left-half') {
    const leftX = x + inset;
    doc.line(leftX, topY, x + width, topY);
    doc.line(leftX, bottomY, x + width, bottomY);
    doc.line(leftX, topY, leftX, bottomY);
  } else {
    const rightX = x + width - inset;
    doc.line(x, topY, rightX, topY);
    doc.line(x, bottomY, rightX, bottomY);
    doc.line(rightX, topY, rightX, bottomY);
  }

  doc.restoreGraphicsState();
}

function buildPdfWithPreset(
  preset: PdfLayoutPreset,
  event: PacuEvent,
  rounds: PacuRound[],
  filteredMatches: PacuMatch[],
  jalurMap: Map<string, Jalur>,
  scope: PdfExportScope,
  selectedRoundNum: number,
  selectedDayNum: number,
  wm: PdfWatermarkConfig
): jsPDF {
  const roundMap = new Map(rounds.map((r) => [r.roundNumber, r]));
  const selectedRoundObj = roundMap.get(selectedRoundNum);

  const primaryRgb = hexToRgb(wm.exportPrimaryColor, [153, 27, 27]);
  const primaryDarkRgb = darkenRgb(primaryRgb, 0.8);
  const primarySoftRgb = mixWithWhite(primaryRgb, 0.93);
  const primaryBorderRgb = mixWithWhite(primaryRgb, 0.35);
  const accentRgb = hexToRgb(wm.exportAccentColor, [245, 158, 11]);

  const doc = new jsPDF({
    orientation: preset.orientation,
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { marginX } = preset;
  const usableWidth = pageWidth - marginX * 2;
  const sideTotalWidth = (usableWidth - preset.centerColWidth) / 2;
  const nameColWidth = sideTotalWidth * preset.nameRatio;
  const addrColWidth = sideTotalWidth - nameColWidth;
  const centerX = pageWidth / 2;

  // Top primary & accent bar
  doc.setFillColor(...primaryRgb);
  doc.rect(0, 0, pageWidth, 2.8, 'F');
  doc.setFillColor(...accentRgb);
  doc.rect(0, 2.8, pageWidth, 0.9, 'F');

  // Centered Kop Surat
  let cursorY = 8.0;
  const kopHeaderLine = (wm.kopHeaderLine || '').trim();
  const mainTitle = (wm.kopTitle || '').trim() || `DAFTAR ADUAN PACU — ${event.namaIven.toUpperCase()}`;
  const kopSubLine = (wm.kopSubLine || '').trim();

  if (kopHeaderLine) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(preset.kopHeaderFontSize);
    doc.setTextColor(...primaryRgb);
    const headerLines = doc.splitTextToSize(kopHeaderLine, usableWidth - 8) as string[];
    for (const line of headerLines) {
      doc.text(line, centerX, cursorY, { align: 'center' });
      cursorY += preset.kopLineStep * 0.9;
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(preset.titleFontSize);
  doc.setTextColor(24, 24, 27);
  const titleLines = doc.splitTextToSize(mainTitle, usableWidth - 6) as string[];
  for (const line of titleLines) {
    doc.text(line, centerX, cursorY, { align: 'center' });
    cursorY += preset.kopLineStep * 1.12;
  }

  if (kopSubLine) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(preset.metaFontSize);
    doc.setTextColor(82, 82, 91);
    const subLines = doc.splitTextToSize(kopSubLine, usableWidth - 8) as string[];
    for (const line of subLines) {
      doc.text(line, centerX, cursorY, { align: 'center' });
      cursorY += preset.kopLineStep * 0.88;
    }
  }

  const dateLabel = formatEventDateRange(event.tanggalMulai, event.tanggalSelesai);
  const metaLine = `Lokasi: ${event.lokasi}   |   Jadwal: ${dateLabel}`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(preset.metaFontSize);
  doc.setTextColor(82, 82, 91);
  doc.text(metaLine, centerX, cursorY, { align: 'center' });
  cursorY += preset.kopLineStep * 0.92;

  const uniqueRoundNums = Array.from(new Set(filteredMatches.map((m) => m.roundNumber)));
  const uniqueDayNums = Array.from(
    new Set(filteredMatches.map((m) => roundMap.get(m.roundNumber)?.dayNumber || 1))
  );

  let scopeTitle = '';
  if (scope === 'round') {
    const customName =
      selectedRoundObj?.roundName && selectedRoundObj.roundName !== `Putaran ${selectedRoundNum}`
        ? ` (${selectedRoundObj.roundName})`
        : '';
    scopeTitle = `Hari ke-${selectedRoundObj?.dayNumber || 1} · Putaran ke-${selectedRoundNum}${customName}`;
  } else if (scope === 'day') {
    scopeTitle = `Hari ke-${selectedDayNum} · Seluruh Putaran (${uniqueRoundNums.length} Putaran · ${filteredMatches.length} Hilir)`;
  } else {
    scopeTitle = `Seluruh Hari & Putaran (${uniqueDayNums.length} Hari · ${uniqueRoundNums.length} Putaran · ${filteredMatches.length} Hilir)`;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(preset.scopeFontSize);
  doc.setTextColor(...primaryRgb);
  doc.text(scopeTitle, centerX, cursorY, { align: 'center' });
  cursorY += 2.2;

  // Classic Kop double divider
  doc.setDrawColor(...primaryRgb);
  doc.setLineWidth(0.65);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(0.28);
  doc.line(marginX, cursorY + 0.95, pageWidth - marginX, cursorY + 0.95);

  const tableStartY = cursorY + 3.2;

  // Build rows with optional round/day group separator rows when multi-round or multi-day
  const showGroupRows = scope !== 'round' && (uniqueRoundNums.length > 1 || scope === 'all');
  const rowMeta: PdfTableRowMeta[] = [];
  const tableBody: RowInput[] = [];

  let lastRoundSeen: number | null = null;
  for (const m of filteredMatches) {
    if (showGroupRows && m.roundNumber !== lastRoundSeen) {
      lastRoundSeen = m.roundNumber;
      const rnd = roundMap.get(m.roundNumber);
      const dayNo = rnd?.dayNumber || 1;
      const customRnd =
        rnd?.roundName && rnd.roundName !== `Putaran ${m.roundNumber}` ? ` (${rnd.roundName})` : '';
      const label = `Hari ke-${dayNo} · Putaran ke-${m.roundNumber}${customRnd}`;
      rowMeta.push({ kind: 'group', label });
      tableBody.push([
        {
          content: label,
          colSpan: 5,
          styles: {
            halign: 'left',
            fontStyle: 'bold',
            fontSize: Math.max(6.4, preset.headFontSize - 0.5),
            fillColor: primarySoftRgb,
            textColor: primaryRgb,
            cellPadding: {
              top: Math.max(0.75, preset.cellPadding * 0.65),
              bottom: Math.max(0.75, preset.cellPadding * 0.65),
              left: 2.5,
              right: 2.5,
            },
          },
        },
      ]);
    }

    const kiriName = !m.jalurKiriId ? 'Belum Cabut Undi' : m.jalurKiriName;
    const kiriAddr = !m.jalurKiriId
      ? '-'
      : resolveShortAddress(m.jalurKiriId, m.jalurKiriAsal, jalurMap);

    const kananName = m.isBay
      ? 'BAY (Tanpa Lawan)'
      : !m.jalurKananId
      ? 'Belum Cabut Undi'
      : m.jalurKananName;
    const kananAddr =
      m.isBay || !m.jalurKananId
        ? '-'
        : resolveShortAddress(m.jalurKananId, m.jalurKananAsal, jalurMap);

    rowMeta.push({ kind: 'match', match: m });
    tableBody.push([kiriName, kiriAddr, String(m.matchOrder), kananName, kananAddr]);
  }

  autoTable(doc, {
    startY: tableStartY,
    margin: { left: marginX, right: marginX, bottom: preset.bottomMargin },
    head: [
      [
        { content: 'Jalan Kiri', colSpan: 2, styles: { halign: 'center' } },
        { content: 'Hilir', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: 'Jalan Kanan', colSpan: 2, styles: { halign: 'center' } },
      ],
      [
        { content: 'Nama Jalur', styles: { halign: 'left' } },
        { content: 'Alamat', styles: { halign: 'left' } },
        { content: 'Nama Jalur', styles: { halign: 'left' } },
        { content: 'Alamat', styles: { halign: 'left' } },
      ],
    ],
    body:
      tableBody.length > 0
        ? tableBody
        : [['Belum ada daftar aduan pacu.', '-', '-', '-', '-']],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: preset.nameFontSize,
      cellPadding: preset.cellPadding,
      textColor: [24, 24, 27],
      lineColor: [200, 196, 192],
      lineWidth: 0.22,
      valign: 'middle',
      overflow: 'linebreak',
      fillColor: [255, 255, 255],
    },
    headStyles: {
      fillColor: primaryRgb,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: preset.headFontSize,
      lineColor: primaryBorderRgb,
      lineWidth: 0.22,
      cellPadding: Math.max(1.05, preset.cellPadding * 0.85),
    },
    columnStyles: {
      0: { cellWidth: nameColWidth, fontStyle: 'bold', fontSize: preset.nameFontSize },
      1: {
        cellWidth: addrColWidth,
        fontStyle: 'normal',
        fontSize: preset.addrFontSize,
        textColor: [75, 75, 82],
      },
      2: {
        cellWidth: preset.centerColWidth,
        halign: 'center',
        fontStyle: 'bold',
        fontSize: preset.hilirNumberFontSize,
        textColor: primaryRgb,
        fillColor: primarySoftRgb,
      },
      3: { cellWidth: nameColWidth, fontStyle: 'bold', fontSize: preset.nameFontSize },
      4: {
        cellWidth: addrColWidth,
        fontStyle: 'normal',
        fontSize: preset.addrFontSize,
        textColor: [75, 75, 82],
      },
    },
    didParseCell: (data) => {
      if (data.section === 'head' && data.row.index === 1) {
        data.cell.styles.fillColor = primaryDarkRgb;
        data.cell.styles.fontSize = Math.max(6.2, preset.headFontSize - 0.8);
      }
      if (data.section !== 'body') return;
      const meta = rowMeta[data.row.index];
      if (!meta || meta.kind !== 'match') return;
      const { match } = meta;

      const kiriWon =
        match.winnerSide === 'kiri' || (match.winnerSide === 'bay' && Boolean(match.jalurKiriId));
      const kananWon = match.winnerSide === 'kanan';

      if ((data.column.index === 0 || data.column.index === 1) && kiriWon) {
        data.cell.styles.fillColor = [240, 253, 244];
        data.cell.styles.textColor = [20, 83, 45];
      } else if ((data.column.index === 3 || data.column.index === 4) && kananWon) {
        data.cell.styles.fillColor = [240, 253, 244];
        data.cell.styles.textColor = [20, 83, 45];
      }
    },
    didDrawCell: (data) => {
      if (data.section !== 'body') return;
      const meta = rowMeta[data.row.index];
      if (!meta || meta.kind !== 'match') return;
      const { match } = meta;

      const kiriWon =
        match.winnerSide === 'kiri' || (match.winnerSide === 'bay' && Boolean(match.jalurKiriId));
      const kananWon = match.winnerSide === 'kanan';
      const winLineWidth = preset.cellPadding < 1.5 ? 0.65 : 0.9;

      if (kiriWon && data.column.index === 0) {
        drawWinnerHalfBorder(
          doc,
          data.cell.x,
          data.cell.y,
          data.cell.width,
          data.cell.height,
          'left-half',
          winLineWidth
        );
      } else if (kiriWon && data.column.index === 1) {
        drawWinnerHalfBorder(
          doc,
          data.cell.x,
          data.cell.y,
          data.cell.width,
          data.cell.height,
          'right-half',
          winLineWidth
        );
      } else if (kananWon && data.column.index === 3) {
        drawWinnerHalfBorder(
          doc,
          data.cell.x,
          data.cell.y,
          data.cell.width,
          data.cell.height,
          'left-half',
          winLineWidth
        );
      } else if (kananWon && data.column.index === 4) {
        drawWinnerHalfBorder(
          doc,
          data.cell.x,
          data.cell.y,
          data.cell.width,
          data.cell.height,
          'right-half',
          winLineWidth
        );
      }
    },
  });

  const printedAt = new Date().toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);

    doc.setDrawColor(214, 211, 209);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 8.5, pageWidth - marginX, pageHeight - 8.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(113, 113, 122);
    doc.text(
      `Undian Pacu · ${event.namaIven} · Dicetak ${printedAt}`,
      marginX,
      pageHeight - 4.8
    );
    doc.text(`Halaman ${page} dari ${totalPages}`, pageWidth - marginX, pageHeight - 4.8, {
      align: 'right',
    });

    applyWatermarkToPage(doc, wm, pageWidth, pageHeight);
  }

  return doc;
}

export function exportAduanPacuPdf({
  event,
  rounds,
  matches,
  allJalur,
  scope,
  selectedRoundNum,
  selectedDayNum = 1,
  watermarkConfig,
}: ExportAduanPacuPdfOptions): void {
  const wm = watermarkConfig || DEFAULT_PDF_WATERMARK_CONFIG;
  const jalurMap = new Map(allJalur.map((j) => [j.id, j]));
  const roundMap = new Map(rounds.map((r) => [r.roundNumber, r]));

  const filteredMatches = matches
    .filter((m) => {
      if (scope === 'round') return m.roundNumber === selectedRoundNum;
      if (scope === 'day') {
        const dayNo = roundMap.get(m.roundNumber)?.dayNumber || 1;
        return dayNo === selectedDayNum;
      }
      return true;
    })
    .sort((a, b) => {
      const dayA = roundMap.get(a.roundNumber)?.dayNumber || 1;
      const dayB = roundMap.get(b.roundNumber)?.dayNumber || 1;
      if (dayA !== dayB) return dayA - dayB;
      if (a.roundNumber !== b.roundNumber) return a.roundNumber - b.roundNumber;
      return a.matchOrder - b.matchOrder;
    });

  let chosenDoc: jsPDF | null = null;
  for (const preset of PDF_LAYOUT_PRESETS) {
    const candidate = buildPdfWithPreset(
      preset,
      event,
      rounds,
      filteredMatches,
      jalurMap,
      scope,
      selectedRoundNum,
      selectedDayNum,
      wm
    );
    chosenDoc = candidate;
    if (candidate.getNumberOfPages() === 1) {
      break;
    }
  }

  const suffix =
    scope === 'round'
      ? `putaran-${selectedRoundNum}`
      : scope === 'day'
      ? `hari-${selectedDayNum}`
      : 'semua-hari';
  const filename = `aduan-pacu-${sanitizePdfFilename(event.namaIven)}-${suffix}.pdf`;
  (
    chosenDoc ||
    buildPdfWithPreset(
      PDF_LAYOUT_PRESETS[0],
      event,
      rounds,
      filteredMatches,
      jalurMap,
      scope,
      selectedRoundNum,
      selectedDayNum,
      wm
    )
  ).save(filename);
}
