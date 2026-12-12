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

function filterAndSortExportMatches(
  rounds: PacuRound[],
  matches: PacuMatch[],
  scope: PdfExportScope,
  selectedRoundNum: number,
  selectedDayNum: number
): PacuMatch[] {
  const roundMap = new Map(rounds.map((r) => [r.roundNumber, r]));
  return matches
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

  const primaryRgb = hexToRgb(wm.exportPrimaryColor, [30, 58, 138]);
  const primaryDarkRgb = darkenRgb(primaryRgb, 0.8);
  const primarySoftRgb = mixWithWhite(primaryRgb, 0.93);
  const primaryBorderRgb = mixWithWhite(primaryRgb, 0.35);
  const accentRgb = hexToRgb(wm.exportAccentColor, [217, 119, 6]);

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

  doc.setFillColor(...primaryRgb);
  doc.rect(0, 0, pageWidth, 2.8, 'F');
  doc.setFillColor(...accentRgb);
  doc.rect(0, 2.8, pageWidth, 0.9, 'F');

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
  const metaLine = `Lokasi: ${event.lokasi}   |   Jadwal: ${dateLabel}   |   Status: ${event.status}`;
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

  doc.setDrawColor(...primaryRgb);
  doc.setLineWidth(0.65);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(0.28);
  doc.line(marginX, cursorY + 0.95, pageWidth - marginX, cursorY + 0.95);

  const tableStartY = cursorY + 3.2;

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

  // Requirement #21: Winner cells highlight via bold crisp GREEN TEXT (no green border boxes)
  const WINNER_GREEN_TEXT: RgbTuple = [21, 128, 61];
  const WINNER_GREEN_MUTED: RgbTuple = [22, 163, 74];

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
      lineColor: [203, 213, 225],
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

      if (data.column.index === 2) {
        // Clear plain text so didDrawCell draws small "Hilir ke" above large bold number
        data.cell.text = [''];
        data.cell.styles.minCellHeight =
          preset.nameFontSize >= 9
            ? Math.max(8.2, preset.hilirNumberFontSize * 0.72 + 2.4)
            : Math.max(5.8, preset.hilirNumberFontSize * 0.68 + 1.4);
        return;
      }

      const kiriWon =
        match.winnerSide === 'kiri' || (match.winnerSide === 'bay' && Boolean(match.jalurKiriId));
      const kananWon = match.winnerSide === 'kanan';

      if (data.column.index === 0 && kiriWon) {
        data.cell.styles.textColor = WINNER_GREEN_TEXT;
        data.cell.styles.fontStyle = 'bold';
      } else if (data.column.index === 1 && kiriWon) {
        data.cell.styles.textColor = WINNER_GREEN_MUTED;
        data.cell.styles.fontStyle = 'bold';
      } else if (data.column.index === 3 && kananWon) {
        data.cell.styles.textColor = WINNER_GREEN_TEXT;
        data.cell.styles.fontStyle = 'bold';
      } else if (data.column.index === 4 && kananWon) {
        data.cell.styles.textColor = WINNER_GREEN_MUTED;
        data.cell.styles.fontStyle = 'bold';
      }
    },
    didDrawCell: (data) => {
      if (data.section !== 'body' || data.column.index !== 2) return;
      const meta = rowMeta[data.row.index];
      if (!meta || meta.kind !== 'match') return;
      const cx = data.cell.x + data.cell.width / 2;
      const cellH = data.cell.height;
      const smallLabelSize = Math.max(4.6, Math.min(6.4, preset.hilirNumberFontSize * 0.44));
      doc.setTextColor(...primaryRgb);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(smallLabelSize);
      doc.text('Hilir ke', cx, data.cell.y + cellH * 0.32, {
        align: 'center',
        baseline: 'middle',
      });
      doc.setFontSize(preset.hilirNumberFontSize);
      doc.text(String(meta.match.matchOrder), cx, data.cell.y + cellH * 0.69, {
        align: 'center',
        baseline: 'middle',
      });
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
      `Undian Pacu · ${event.namaIven} · Pemenang ditandai teks hijau`,
      marginX,
      pageHeight - 4.8
    );
    doc.text(`Dicetak ${printedAt} · Hal ${page}/${totalPages}`, pageWidth - marginX, pageHeight - 4.8, {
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
  const filteredMatches = filterAndSortExportMatches(
    rounds,
    matches,
    scope,
    selectedRoundNum,
    selectedDayNum
  );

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

// --- PNG Image Export (Requirement #21) ---

export function exportAduanPacuImage({
  event,
  rounds,
  matches,
  allJalur,
  scope,
  selectedRoundNum,
  selectedDayNum = 1,
  watermarkConfig,
}: ExportAduanPacuPdfOptions): void {
  if (typeof document === 'undefined') return;

  const wm = watermarkConfig || DEFAULT_PDF_WATERMARK_CONFIG;
  const jalurMap = new Map(allJalur.map((j) => [j.id, j]));
  const roundMap = new Map(rounds.map((r) => [r.roundNumber, r]));
  const filteredMatches = filterAndSortExportMatches(
    rounds,
    matches,
    scope,
    selectedRoundNum,
    selectedDayNum
  );

  const primaryHex = wm.exportPrimaryColor || '#1E3A8A';
  const accentHex = wm.exportAccentColor || '#D97706';

  const rowHeight = 52;
  const groupHeight = 34;
  const headerHeight = 165;
  const tableHeaderHeight = 58;
  const footerHeight = 46;
  const width = 1280;
  const padX = 40;

  let lastRound = -1;
  const showGroups = scope !== 'round';
  const rows: Array<{ type: 'group'; label: string } | { type: 'match'; m: PacuMatch }> = [];
  for (const m of filteredMatches) {
    if (showGroups && m.roundNumber !== lastRound) {
      lastRound = m.roundNumber;
      const r = roundMap.get(m.roundNumber);
      rows.push({
        type: 'group',
        label: `Hari ke-${r?.dayNumber || 1} · Putaran ke-${m.roundNumber}${r?.roundName ? ` (${r.roundName})` : ''}`,
      });
    }
    rows.push({ type: 'match', m });
  }

  const bodyHeight =
    rows.length === 0
      ? rowHeight
      : rows.reduce((sum, item) => sum + (item.type === 'group' ? groupHeight : rowHeight), 0);
  const height = headerHeight + tableHeaderHeight + bodyHeight + footerHeight + 24;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Top bars
  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, width, 10);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 10, width, 4);

  // Header
  ctx.textAlign = 'center';
  ctx.fillStyle = primaryHex;
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText((wm.kopHeaderLine || 'PANITIA PELAKSANA FESTIVAL PACU JALUR').toUpperCase(), width / 2, 46);

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(
    (wm.kopTitle || `DAFTAR ADUAN PACU — ${event.namaIven}`).toUpperCase().slice(0, 76),
    width / 2,
    80
  );

  ctx.fillStyle = '#475569';
  ctx.font = '15px sans-serif';
  ctx.fillText(
    `Lokasi: ${event.lokasi}  |  Jadwal: ${formatEventDateRange(event.tanggalMulai, event.tanggalSelesai)}  |  Status: ${event.status}`,
    width / 2,
    108
  );

  const selectedRoundObj = roundMap.get(selectedRoundNum);
  const scopeLabel =
    scope === 'round'
      ? `Hari ke-${selectedRoundObj?.dayNumber || 1} · Putaran ke-${selectedRoundNum} (${selectedRoundObj?.roundName || ''})`
      : scope === 'day'
      ? `Hari ke-${selectedDayNum} · ${filteredMatches.length} Hilir`
      : `Seluruh Hari & Putaran · ${filteredMatches.length} Hilir`;
  ctx.fillStyle = primaryHex;
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText(scopeLabel, width / 2, 134);

  ctx.strokeStyle = primaryHex;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, 150);
  ctx.lineTo(width - padX, 150);
  ctx.stroke();

  const tableWidth = width - padX * 2;
  const centerW = 84;
  const sideW = (tableWidth - centerW) / 2;
  const nameW = sideW * 0.6;
  const addrW = sideW - nameW;

  let y = headerHeight;

  // Table header
  ctx.fillStyle = primaryHex;
  ctx.fillRect(padX, y, sideW, 28);
  ctx.fillRect(padX + sideW, y, centerW, tableHeaderHeight);
  ctx.fillRect(padX + sideW + centerW, y, sideW, 28);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('JALAN KIRI', padX + sideW / 2, y + 19);
  ctx.fillText('HILIR', padX + sideW + centerW / 2, y + 34);
  ctx.fillText('JALAN KANAN', padX + sideW + centerW + sideW / 2, y + 19);

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(padX, y + 28, sideW, 30);
  ctx.fillRect(padX + sideW + centerW, y + 28, sideW, 30);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Nama Jalur', padX + 12, y + 47);
  ctx.fillText('Alamat', padX + nameW + 10, y + 47);
  ctx.fillText('Nama Jalur', padX + sideW + centerW + 12, y + 47);
  ctx.fillText('Alamat', padX + sideW + centerW + nameW + 10, y + 47);

  y += tableHeaderHeight;

  if (rows.length === 0) {
    ctx.strokeStyle = '#CBD5E1';
    ctx.strokeRect(padX, y, tableWidth, rowHeight);
    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'center';
    ctx.font = '14px sans-serif';
    ctx.fillText('Belum ada daftar aduan pacu.', width / 2, y + 28);
    y += rowHeight;
  } else {
    for (const item of rows) {
      if (item.type === 'group') {
        ctx.fillStyle = '#F1F5F9';
        ctx.fillRect(padX, y, tableWidth, groupHeight);
        ctx.strokeStyle = '#CBD5E1';
        ctx.strokeRect(padX, y, tableWidth, groupHeight);
        ctx.fillStyle = primaryHex;
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(item.label, padX + 12, y + 22);
        y += groupHeight;
        continue;
      }

      const { m } = item;
      const kiriWon = m.winnerSide === 'kiri' || (m.winnerSide === 'bay' && Boolean(m.jalurKiriId));
      const kananWon = m.winnerSide === 'kanan';

      // Row background
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(padX, y, tableWidth, rowHeight);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(padX + sideW, y, centerW, rowHeight);

      // Grid lines
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1;
      ctx.strokeRect(padX, y, nameW, rowHeight);
      ctx.strokeRect(padX + nameW, y, addrW, rowHeight);
      ctx.strokeRect(padX + sideW, y, centerW, rowHeight);
      ctx.strokeRect(padX + sideW + centerW, y, nameW, rowHeight);
      ctx.strokeRect(padX + sideW + centerW + nameW, y, addrW, rowHeight);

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

      // Left cell text (green text if kiri won!)
      ctx.textAlign = 'left';
      ctx.fillStyle = kiriWon ? '#15803D' : '#0F172A';
      ctx.font = 'bold 15px "Bricolage Grotesque", sans-serif';
      ctx.fillText(kiriName.slice(0, 32), padX + 12, y + 31);

      ctx.fillStyle = kiriWon ? '#16A34A' : '#475569';
      ctx.font = kiriWon ? 'bold 12px sans-serif' : '12px sans-serif';
      ctx.fillText(kiriAddr.slice(0, 26), padX + nameW + 10, y + 31);

      // Center small "Hilir ke" label above large bold number
      ctx.textAlign = 'center';
      ctx.fillStyle = primaryHex;
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('Hilir ke', padX + sideW + centerW / 2, y + 18);
      ctx.font = 'bold 21px "Bricolage Grotesque", sans-serif';
      ctx.fillText(String(m.matchOrder), padX + sideW + centerW / 2, y + 41);

      // Right cell text (green text if kanan won!)
      ctx.textAlign = 'left';
      ctx.fillStyle = kananWon ? '#15803D' : m.isBay ? '#B45309' : '#0F172A';
      ctx.font = 'bold 15px "Bricolage Grotesque", sans-serif';
      ctx.fillText(kananName.slice(0, 32), padX + sideW + centerW + 12, y + 31);

      ctx.fillStyle = kananWon ? '#16A34A' : '#475569';
      ctx.font = kananWon ? 'bold 12px sans-serif' : '12px sans-serif';
      ctx.fillText(kananAddr.slice(0, 26), padX + sideW + centerW + nameW + 10, y + 31);

      y += rowHeight;
    }
  }

  // Watermark overlay on image
  if (wm.enabled && wm.text.trim()) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.35, Math.max(0.06, wm.opacity));
    ctx.translate(width / 2, height / 2);
    ctx.rotate((wm.angle * Math.PI) / 180);
    ctx.fillStyle = '#B91C1C';
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(wm.text, 0, 0);
    ctx.restore();
  }

  // Footer
  ctx.fillStyle = '#64748B';
  ctx.font = '12px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Undian Pacu · ${event.namaIven} · Pemenang ditandai teks hijau`, padX, height - 18);
  ctx.textAlign = 'right';
  ctx.fillText(new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }), width - padX, height - 18);

  const link = document.createElement('a');
  const suffix =
    scope === 'round'
      ? `putaran-${selectedRoundNum}`
      : scope === 'day'
      ? `hari-${selectedDayNum}`
      : 'semua-hari';
  link.download = `aduan-pacu-${sanitizePdfFilename(event.namaIven)}-${suffix}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

// --- Admin Import Hasil Undian Parser (Requirement #21) ---

export interface ImportedDrawRow {
  matchOrder: number;
  kiriId: string;
  kiriName: string;
  kananId: string;
  kananName: string;
  isBay: boolean;
  winnerSide: 'kiri' | 'kanan' | 'bay' | 'none';
  keterangan: string;
}

export function parseDrawImportText(rawText: string, allJalur: Jalur[]): ImportedDrawRow[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const lookupJalur = (nameOrId: string): Jalur | undefined => {
    const clean = nameOrId.trim().toLowerCase();
    if (!clean || clean === 'bay' || clean === '-') return undefined;
    return (
      allJalur.find((j) => j.id.toLowerCase() === clean) ||
      allJalur.find((j) => j.namaJalur.toLowerCase() === clean) ||
      allJalur.find((j) => j.namaJalur.toLowerCase().includes(clean))
    );
  };

  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as Array<Record<string, unknown>>;
      if (Array.isArray(parsed)) {
        return parsed.map((row, idx) => {
          const kiriRaw = String(row.kiriId || row.jalurKiriName || row.kiri || '');
          const kananRaw = String(row.kananId || row.jalurKananName || row.kanan || '');
          const kiriJ = lookupJalur(kiriRaw);
          const kananJ = lookupJalur(kananRaw);
          const isBay = Boolean(row.isBay) || /^bay$/i.test(kananRaw.trim());
          const rawWinner = String(row.winnerSide || row.menang || 'none').toLowerCase();
          const winnerSide: 'kiri' | 'kanan' | 'bay' | 'none' =
            isBay ? 'bay' : rawWinner === 'kiri' ? 'kiri' : rawWinner === 'kanan' ? 'kanan' : 'none';
          return {
            matchOrder: Number(row.matchOrder || row.hilir) || idx + 1,
            kiriId: kiriJ?.id || '',
            kiriName: kiriJ?.namaJalur || kiriRaw,
            kananId: isBay ? '' : kananJ?.id || '',
            kananName: isBay ? 'BAY' : kananJ?.namaJalur || kananRaw,
            isBay,
            winnerSide,
            keterangan: String(row.keterangan || ''),
          };
        });
      }
    } catch {
      // Fallback to line parsing
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2 && !/^hilir[\s,;|]+/i.test(l));

  const results: ImportedDrawRow[] = [];
  lines.forEach((line, idx) => {
    // Supported formats:
    // "1 | Tuah Keramat vs Siposan Rimbo | kiri | Final"
    // "1. Tuah Keramat vs BAY"
    // "Tuah Keramat, Siposan Rimbo, kiri"
    const vsSplit = line.split(/\s+vs\.?\s+/i);
    let order = idx + 1;
    let kiriRaw = '';
    let kananRaw = '';
    let winnerRaw = '';
    let noteRaw = '';

    if (vsSplit.length === 2) {
      const leftPart = vsSplit[0].trim();
      const orderMatch = leftPart.match(/^(\d+)\s*[.):|\-]\s*(.+)$/);
      if (orderMatch) {
        order = parseInt(orderMatch[1], 10) || idx + 1;
        kiriRaw = orderMatch[2].trim();
      } else {
        kiriRaw = leftPart;
      }

      const rightPieces = vsSplit[1].split(/[|;]/).map((s) => s.trim());
      kananRaw = rightPieces[0] || '';
      winnerRaw = (rightPieces[1] || '').toLowerCase();
      noteRaw = rightPieces.slice(2).join(' ');
    } else {
      const cols = line.split(/[|;,\t]+/).map((s) => s.trim());
      if (cols.length >= 2 && /^\d+$/.test(cols[0])) {
        order = parseInt(cols[0], 10) || idx + 1;
        kiriRaw = cols[1] || '';
        kananRaw = cols[2] || '';
        winnerRaw = (cols[3] || '').toLowerCase();
        noteRaw = cols.slice(4).join(' ');
      } else {
        kiriRaw = cols[0] || '';
        kananRaw = cols[1] || '';
        winnerRaw = (cols[2] || '').toLowerCase();
        noteRaw = cols.slice(3).join(' ');
      }
    }

    const kiriJ = lookupJalur(kiriRaw);
    const kananJ = lookupJalur(kananRaw);
    const isBay = /^bay/i.test(kananRaw.trim());
    let winnerSide: 'kiri' | 'kanan' | 'bay' | 'none' = isBay ? 'bay' : 'none';
    if (!isBay) {
      if (winnerRaw.includes('kiri') || (kiriJ && winnerRaw.includes(kiriJ.namaJalur.toLowerCase()))) {
        winnerSide = 'kiri';
      } else if (
        winnerRaw.includes('kanan') ||
        (kananJ && winnerRaw.includes(kananJ.namaJalur.toLowerCase()))
      ) {
        winnerSide = 'kanan';
      }
    }

    if (kiriRaw || kananRaw) {
      results.push({
        matchOrder: order,
        kiriId: kiriJ?.id || '',
        kiriName: kiriJ?.namaJalur || kiriRaw,
        kananId: isBay ? '' : kananJ?.id || '',
        kananName: isBay ? 'BAY' : kananJ?.namaJalur || kananRaw,
        isBay,
        winnerSide,
        keterangan: noteRaw,
      });
    }
  });

  return results;
}
