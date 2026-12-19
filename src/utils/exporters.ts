import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import type {
  ClassAverageStat,
  GradedSubmission,
  ItemAnalysisResult,
  ItemStatusLabel,
  KatrolConfig,
  KurmerReportBundle,
  LearningSummary,
  LjkTemplate,
  RankedStudentEntry,
  RemedialCalendarSession,
  RemedialPlanReport,
  SchoolIdentity,
  TrendMode,
  TrendPoint,
} from '../types/ljk';
import { DEFAULT_SCHOOL_IDENTITY } from '../data/seedData';
import {
  buildKurmerReportBundle,
  buildRemedialScheduleIcs,
  classifyKurmerItemP,
  formatIndonesianDate,
  resolveKurmerMeta,
} from './analytics';
import { ASAS_SUBJECT_LIST, computeBubbleLayout, FIDUCIAL_NORM } from './omrEngine';
import {
  compareStudentToClassAverage,
  computeClassScoreAverages,
  formatQuestionKeyDisplay,
  getOptionDisplayLabel,
  getQuestionDisplayLabel,
} from './scoring';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function safeSlug(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'ljk';
}

function describeKatrol(config: KatrolConfig): string {
  if (!config.enabled || config.method === 'none') return 'Tidak Aktif (Nilai Asli)';
  switch (config.method) {
    case 'linear_minmax':
      return `Linear Min-Max (${config.targetMin} – ${config.targetMax})`;
    case 'fixed_boost':
      return `Tambah Poin Tetap (+${config.fixedDelta})`;
    case 'sqrt_curve':
      return `Kurva Pangkat (eksponen ${config.curveExponent})`;
    case 'kkm_floor':
      return `Angkat Menuju KKM (${Math.round(config.kkmFloorRatio * 100)}%)`;
    default:
      return 'Aktif';
  }
}

function formatTrendModeLabel(mode: TrendMode = 'per_exam'): string {
  switch (mode) {
    case 'per_date':
      return 'Per Tanggal Penilaian';
    case 'per_month':
      return 'Per Bulan';
    case 'per_semester':
      return 'Per Semester';
    default:
      return 'Per Ujian';
  }
}

export async function buildRekapExcelWorkbook(
  graded: GradedSubmission[],
  template: LjkTemplate,
  katrolConfig: KatrolConfig,
  summary: LearningSummary,
  itemAnalysis: ItemAnalysisResult[],
  schoolIdentity: SchoolIdentity = DEFAULT_SCHOOL_IDENTITY,
  classAverages?: Record<string, ClassAverageStat>
): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = `${schoolIdentity.teacherName} — ${schoolIdentity.schoolName}`;
  workbook.created = new Date();
  const resolvedClassAverages =
    classAverages ?? computeClassScoreAverages(graded, template.className);

  const headerBgColor = '0F766E'; // teal-700
  const headerFontColor = 'FFFFFF';
  const zebraBgColor = 'F8FAFC'; // slate-50
  const borderColor = 'CBD5E1'; // slate-300

  // -------------------------------------------------------------
  // Sheet 1: Rekap Nilai Siswa
  // -------------------------------------------------------------
  const wsRekap = workbook.addWorksheet('Rekap Nilai');
  wsRekap.views = [{ showGridLines: true }];

  wsRekap.mergeCells('A1:S1');
  const titleCell = wsRekap.getCell('A1');
  titleCell.value = `${schoolIdentity.schoolName.toUpperCase()} — REKAP NILAI: ${template.name.toUpperCase()}`;
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: '0F766E' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  wsRekap.getRow(1).height = 30;

  wsRekap.mergeCells('A2:S2');
  const subtitleCell = wsRekap.getCell('A2');
  subtitleCell.value = `Mapel: ${template.subject || schoolIdentity.subject} | Guru: ${schoolIdentity.teacherName} (NIP. ${schoolIdentity.teacherNip}) | Kelas: ${template.className} | Tanggal: ${template.examDate} | KKM: ${template.passingScore} | Katrol: ${describeKatrol(katrolConfig)}`;
  subtitleCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: '475569' } };
  wsRekap.getRow(2).height = 20;

  wsRekap.addRow([]);

  const rekapHeaders = [
    'No',
    'No. Absen',
    'NIS',
    'Nama Siswa',
    'Kelas',
    'Benar',
    'Salah',
    'Kosong',
    'Ganda',
    'Nilai Asli',
    'Selisih Katrol',
    'Nilai Akhir',
    'Rata-rata Kelas',
    'Selisih vs Rata-rata',
    'Perbandingan Kelas',
    'Predikat',
    'Status',
    'Sumber',
    'Catatan Guru',
  ];

  const headerRow = wsRekap.addRow(rekapHeaders);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: headerBgColor } };
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: headerFontColor } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: borderColor } },
      bottom: { style: 'thin', color: { argb: borderColor } },
      left: { style: 'thin', color: { argb: borderColor } },
      right: { style: 'thin', color: { argb: borderColor } },
    };
  });

  graded.forEach((s, idx) => {
    const cmp = compareStudentToClassAverage(s, resolvedClassAverages, template.className);
    const rowData = [
      idx + 1,
      s.attendanceNumber || '-',
      s.studentId,
      s.studentName,
      s.className,
      s.correctCount,
      s.wrongCount,
      s.blankCount,
      s.multipleCount,
      s.rawScore,
      s.deltaScore,
      s.finalScore,
      cmp.classMeanFinal,
      cmp.deltaFromClassMean,
      cmp.label,
      s.predicate,
      s.passedFinal ? 'Tuntas' : 'Remedial',
      s.source === 'camera' ? 'Kamera OMR' : s.source === 'upload' ? 'Unggah Gambar' : 'Manual',
      s.notes || '-',
    ];
    const row = wsRekap.addRow(rowData);
    row.height = 20;
    const isEven = idx % 2 === 1;

    row.eachCell((cell, colNumber) => {
      if (isEven) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraBgColor } };
      }
      cell.font = { name: 'Calibri', size: 10 };
      cell.border = {
        top: { style: 'thin', color: { argb: borderColor } },
        bottom: { style: 'thin', color: { argb: borderColor } },
        left: { style: 'thin', color: { argb: borderColor } },
        right: { style: 'thin', color: { argb: borderColor } },
      };

      if ([1, 2, 6, 7, 8, 9, 10, 11, 12, 13, 14].includes(colNumber)) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if ([15, 16, 17, 18].includes(colNumber)) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        if (colNumber === 15) {
          cell.font = {
            name: 'Calibri',
            size: 10,
            bold: true,
            color: {
              argb:
                cmp.status === 'above'
                  ? '047857'
                  : cmp.status === 'below'
                    ? 'B45309'
                    : '475569',
            },
          };
        }
        if (colNumber === 17) {
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: s.passedFinal ? '047857' : 'B91C1C' } };
        }
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });
  });

  wsRekap.columns.forEach((col) => {
    let maxLength = 10;
    col.eachCell?.({ includeEmpty: true }, (cell) => {
      const val = cell.value ? String(cell.value) : '';
      if (val.length > maxLength) maxLength = val.length;
    });
    col.width = Math.min(Math.max(maxLength + 3, 10), 35);
  });

  // -------------------------------------------------------------
  // Sheet 2: Ringkasan & Topik Kelas
  // -------------------------------------------------------------
  const wsSummary = workbook.addWorksheet('Ringkasan Kelas');
  wsSummary.views = [{ showGridLines: true }];

  wsSummary.mergeCells('A1:B1');
  const sumTitle = wsSummary.getCell('A1');
  sumTitle.value = 'RINGKASAN STATISTIK & HASIL BELAJAR KELAS';
  sumTitle.font = { name: 'Calibri', size: 13, bold: true, color: { argb: '0F766E' } };
  sumTitle.alignment = { vertical: 'middle', horizontal: 'left' };
  wsSummary.getRow(1).height = 28;
  wsSummary.addRow([]);

  const summaryHeader = wsSummary.addRow(['Metrik / Indikator', 'Nilai / Hasil']);
  summaryHeader.height = 24;
  summaryHeader.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: headerBgColor } };
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: headerFontColor } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: borderColor } },
      bottom: { style: 'thin', color: { argb: borderColor } },
      left: { style: 'thin', color: { argb: borderColor } },
      right: { style: 'thin', color: { argb: borderColor } },
    };
  });

  const sumRows = [
    ['Nama Sekolah', schoolIdentity.schoolName],
    ['Guru Mata Pelajaran', `${schoolIdentity.teacherName} (NIP. ${schoolIdentity.teacherNip})`],
    ['Kepala Sekolah', `${schoolIdentity.principalName} (NIP. ${schoolIdentity.principalNip})`],
    ['Nama Ujian', template.name],
    ['Mata Pelajaran', template.subject || schoolIdentity.subject],
    ['Kelas / Rombel', template.className],
    ['Tanggal Ujian', template.examDate],
    ['KKM', template.passingScore],
    ['Metode Katrol Nilai', describeKatrol(katrolConfig)],
    ['Jumlah Peserta Ujian', summary.totalStudents],
    ['Rata-rata Nilai Asli', summary.rawMean],
    ['Rata-rata Nilai Akhir (Katrol)', summary.finalMean],
    ['Median Nilai Akhir', summary.finalMedian],
    ['Simpangan Baku (Std Dev)', summary.finalStdDev],
    ['Nilai Tertinggi (Akhir)', summary.finalMax],
    ['Nilai Terendah (Akhir)', summary.finalMin],
    ['Jumlah Tuntas KKM', summary.finalPassCount],
    ['Jumlah Remedial', summary.totalStudents - summary.finalPassCount],
    ['Ketuntasan Klasikal (%)', `${summary.finalPassRate}%`],
  ];

  sumRows.forEach(([metric, val], idx) => {
    const row = wsSummary.addRow([metric, val]);
    row.height = 20;
    const isEven = idx % 2 === 1;
    row.eachCell((cell, colNum) => {
      if (isEven) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraBgColor } };
      cell.font = { name: 'Calibri', size: 10 };
      cell.border = {
        top: { style: 'thin', color: { argb: borderColor } },
        bottom: { style: 'thin', color: { argb: borderColor } },
        left: { style: 'thin', color: { argb: borderColor } },
        right: { style: 'thin', color: { argb: borderColor } },
      };
      if (colNum === 2) cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });
  });

  wsSummary.getColumn(1).width = 32;
  wsSummary.getColumn(2).width = 25;

  // -------------------------------------------------------------
  // Sheet 3: Analisis Butir Soal
  // -------------------------------------------------------------
  const wsItems = workbook.addWorksheet('Analisis Butir Soal');
  wsItems.views = [{ showGridLines: true }];

  wsItems.mergeCells('A1:J1');
  const itemTitle = wsItems.getCell('A1');
  itemTitle.value = 'ANALISIS PSIKOMETRIK BUTIR SOAL (TINGKAT KESUKARAN & DAYA PEMBEDA)';
  itemTitle.font = { name: 'Calibri', size: 13, bold: true, color: { argb: '0F766E' } };
  itemTitle.alignment = { vertical: 'middle', horizontal: 'left' };
  wsItems.getRow(1).height = 28;
  wsItems.addRow([]);

  const itemHeaders = [
    'No Soal',
    'Kunci',
    'Topik / KD',
    'Jml Benar',
    'Tingkat Kesukaran (P)',
    'Kategori P',
    'Daya Pembeda (D)',
    'Kategori D',
    'Status Soal',
    'Rekomendasi Perbaikan',
  ];

  const itemHeaderRow = wsItems.addRow(itemHeaders);
  itemHeaderRow.height = 24;
  itemHeaderRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: headerBgColor } };
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: headerFontColor } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: borderColor } },
      bottom: { style: 'thin', color: { argb: borderColor } },
      left: { style: 'thin', color: { argb: borderColor } },
      right: { style: 'thin', color: { argb: borderColor } },
    };
  });

  itemAnalysis.forEach((item, idx) => {
    const qItem = template.questions[item.questionNumber - 1];
    const keyDisplay = qItem ? formatQuestionKeyDisplay(qItem) : item.correctOption;
    const rowData = [
      item.questionNumber,
      keyDisplay,
      item.topic,
      item.correctCount,
      item.difficultyIndex,
      item.difficultyLabel,
      item.discriminationIndex,
      item.discriminationLabel,
      item.status,
      item.recommendation,
    ];
    const row = wsItems.addRow(rowData);
    row.height = 20;
    const isEven = idx % 2 === 1;

    row.eachCell((cell, colNumber) => {
      if (isEven) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraBgColor } };
      cell.font = { name: 'Calibri', size: 10 };
      cell.border = {
        top: { style: 'thin', color: { argb: borderColor } },
        bottom: { style: 'thin', color: { argb: borderColor } },
        left: { style: 'thin', color: { argb: borderColor } },
        right: { style: 'thin', color: { argb: borderColor } },
      };
      if ([1, 2, 4, 5, 6, 7, 8, 9].includes(colNumber)) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });
  });

  wsItems.columns.forEach((col) => {
    let maxLength = 12;
    col.eachCell?.({ includeEmpty: true }, (cell) => {
      const val = cell.value ? String(cell.value) : '';
      if (val.length > maxLength) maxLength = val.length;
    });
    col.width = Math.min(Math.max(maxLength + 3, 12), 45);
  });

  return workbook;
}

export async function exportToExcel(
  graded: GradedSubmission[],
  template: LjkTemplate,
  katrolConfig: KatrolConfig,
  summary: LearningSummary,
  itemAnalysis: ItemAnalysisResult[],
  schoolIdentity: SchoolIdentity = DEFAULT_SCHOOL_IDENTITY,
  classAverages?: Record<string, ClassAverageStat>
): Promise<void> {
  const workbook = await buildRekapExcelWorkbook(
    graded,
    template,
    katrolConfig,
    summary,
    itemAnalysis,
    schoolIdentity,
    classAverages
  );
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `rekap-analisis-${safeSlug(template.name)}.xlsx`);
}

function csvEscapeCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildRekapCsvContent(
  graded: GradedSubmission[],
  template: LjkTemplate,
  katrolConfig: KatrolConfig,
  classAverages?: Record<string, ClassAverageStat>
): string {
  const katrolDesc = describeKatrol(katrolConfig);
  const resolvedClassAverages =
    classAverages ?? computeClassScoreAverages(graded, template.className);
  const headers = [
    'No',
    'No. Absen',
    'NIS',
    'Nama Siswa',
    'Kelas',
    'Mata Pelajaran',
    'Nama Ujian',
    'Benar',
    'Salah',
    'Kosong',
    'Ganda',
    'Nilai Asli',
    'Selisih Katrol',
    'Nilai Akhir',
    'Rata-rata Kelas',
    'Selisih vs Rata-rata',
    'Perbandingan Kelas',
    'Predikat',
    'Status',
    'KKM',
    'Metode Katrol',
    'Sumber',
    'Waktu Scan',
    'Catatan Guru',
  ];

  const lines: string[] = [headers.map(csvEscapeCell).join(',')];

  graded.forEach((s, idx) => {
    const cmp = compareStudentToClassAverage(s, resolvedClassAverages, template.className);
    const sourceLabel =
      s.source === 'camera'
        ? 'Kamera OMR'
        : s.source === 'upload'
          ? 'Unggah Gambar'
          : 'Manual';
    const row = [
      idx + 1,
      s.attendanceNumber || '-',
      s.studentId,
      s.studentName,
      s.className,
      template.subject,
      template.name,
      s.correctCount,
      s.wrongCount,
      s.blankCount,
      s.multipleCount,
      s.rawScore,
      s.deltaScore,
      s.finalScore,
      cmp.classMeanFinal,
      cmp.deltaFromClassMean,
      cmp.label,
      s.predicate,
      s.passedFinal ? 'Tuntas' : 'Remedial',
      template.passingScore,
      katrolDesc,
      sourceLabel,
      s.scannedAt,
      s.notes || '',
    ];
    lines.push(row.map(csvEscapeCell).join(','));
  });

  return lines.join('\r\n');
}

export function exportRekapToCsv(
  graded: GradedSubmission[],
  template: LjkTemplate,
  katrolConfig: KatrolConfig,
  classAverages?: Record<string, ClassAverageStat>
): void {
  const csv = buildRekapCsvContent(graded, template, katrolConfig, classAverages);
  // Add UTF-8 BOM so Excel opens Indonesian characters and columns cleanly
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `rekap-nilai-${safeSlug(template.name)}.csv`);
}

export function buildReportDocxDocument(
  graded: GradedSubmission[],
  template: LjkTemplate,
  katrolConfig: KatrolConfig,
  summary: LearningSummary,
  itemAnalysis: ItemAnalysisResult[],
  schoolIdentity: SchoolIdentity = DEFAULT_SCHOOL_IDENTITY
): Document {
  const borderStyle = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: 'CBD5E1',
  };
  const cellBorders = {
    top: borderStyle,
    bottom: borderStyle,
    left: borderStyle,
    right: borderStyle,
  };
  const noBorder = {
    style: BorderStyle.NONE,
    size: 0,
    color: 'FFFFFF',
  };
  const noBorders = {
    top: noBorder,
    bottom: noBorder,
    left: noBorder,
    right: noBorder,
  };

  const makeCell = (
    text: string,
    options: {
      bold?: boolean;
      align?: (typeof AlignmentType)[keyof typeof AlignmentType];
      fill?: string;
      textColor?: string;
      size?: number;
      widthPct?: number;
    } = {}
  ) =>
    new TableCell({
      borders: cellBorders,
      shading: options.fill ? { fill: options.fill } : undefined,
      width: options.widthPct
        ? { size: options.widthPct, type: WidthType.PERCENTAGE }
        : undefined,
      margins: { top: 80, bottom: 80, left: 100, right: 100 },
      children: [
        new Paragraph({
          alignment: options.align ?? AlignmentType.LEFT,
          children: [
            new TextRun({
              text,
              bold: options.bold ?? false,
              size: options.size ?? 18,
              color: options.textColor ?? '0F172A',
              font: 'Calibri',
            }),
          ],
        }),
      ],
    });

  const makeMetaCell = (label: string, value: string) =>
    new TableCell({
      borders: cellBorders,
      shading: { fill: 'F8FAFC' },
      margins: { top: 70, bottom: 70, left: 110, right: 110 },
      children: [
        new Paragraph({
          children: [
            new TextRun({ text: `${label}: `, bold: true, size: 18, color: '334155', font: 'Calibri' }),
            new TextRun({ text: value, size: 18, color: '0F172A', font: 'Calibri' }),
          ],
        }),
      ],
    });

  const instLines = (template.institutionHeader || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const subLines = (template.examSubtitle || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const headerParagraphs: Paragraph[] = [
    ...(instLines.length > 0
      ? instLines.map(
          (line, i) =>
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: i === instLines.length - 1 ? 60 : 20 },
              children: [
                new TextRun({
                  text: line.toUpperCase(),
                  bold: true,
                  size: i === instLines.length - 1 ? 26 : 22,
                  color: '0F172A',
                  font: 'Calibri',
                }),
              ],
            })
        )
      : [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 30 },
            children: [
              new TextRun({
                text: schoolIdentity.schoolName.toUpperCase(),
                bold: true,
                size: 28,
                color: '0F172A',
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: 'LAPORAN RESMI HASIL PENILAIAN & ANALISIS EVALUASI BELAJAR',
                bold: true,
                size: 23,
                color: '0F766E',
                font: 'Calibri',
              }),
            ],
          }),
        ]),
    ...subLines.map(
      (line) =>
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 30 },
          children: [
            new TextRun({
              text: line,
              bold: true,
              size: 20,
              color: '334155',
              font: 'Calibri',
            }),
          ],
        })
    ),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      border: {
        bottom: { style: BorderStyle.DOUBLE, size: 12, color: '0F766E' },
      },
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: `${template.name} — ${template.subject || schoolIdentity.subject}`,
          bold: true,
          size: 22,
          color: '0F766E',
          font: 'Calibri',
        }),
      ],
    }),
  ];

  const metaTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          makeMetaCell('Sekolah', schoolIdentity.schoolName),
          makeMetaCell('Mata Pelajaran', template.subject || schoolIdentity.subject),
        ],
      }),
      new TableRow({
        children: [
          makeMetaCell('Nama Ujian', template.name),
          makeMetaCell(
            'Guru Mata Pelajaran',
            `${schoolIdentity.teacherName}${schoolIdentity.teacherNip ? ` (NIP. ${schoolIdentity.teacherNip})` : ''}`
          ),
        ],
      }),
      new TableRow({
        children: [
          makeMetaCell('Kelas / Rombel', `${template.className} (Paket ${template.packageCode})`),
          makeMetaCell('Tanggal Pelaksanaan', template.examDate),
        ],
      }),
      new TableRow({
        children: [
          makeMetaCell('Jumlah Soal & KKM', `${template.questionCount} butir · KKM ${template.passingScore}`),
          makeMetaCell('Metode Katrol Nilai', describeKatrol(katrolConfig)),
        ],
      }),
    ],
  });

  const statsTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeCell('Peserta', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
          makeCell('Rata-rata Asli', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
          makeCell('Rata-rata Akhir', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
          makeCell('Median / SD', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
          makeCell('Min – Max', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
          makeCell('Ketuntasan Klasikal', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
        ],
      }),
      new TableRow({
        children: [
          makeCell(`${summary.totalStudents} siswa`, { bold: true, align: AlignmentType.CENTER }),
          makeCell(String(summary.rawMean), { align: AlignmentType.CENTER }),
          makeCell(String(summary.finalMean), { bold: true, align: AlignmentType.CENTER, textColor: '0F766E' }),
          makeCell(`${summary.finalMedian} / ${summary.finalStdDev}`, { align: AlignmentType.CENTER }),
          makeCell(`${summary.finalMin} – ${summary.finalMax}`, { align: AlignmentType.CENTER }),
          makeCell(
            `${summary.finalPassRate}% (${summary.finalPassCount}/${summary.totalStudents} Tuntas)`,
            { bold: true, align: AlignmentType.CENTER, textColor: summary.finalPassRate >= 75 ? '047857' : 'B91C1C' }
          ),
        ],
      }),
    ],
  });

  const recapHeader = new TableRow({
    tableHeader: true,
    children: [
      makeCell('No', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
      makeCell('Absen', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
      makeCell('NIS', { bold: true, fill: '0F766E', textColor: 'FFFFFF' }),
      makeCell('Nama Siswa', { bold: true, fill: '0F766E', textColor: 'FFFFFF' }),
      makeCell('Kelas', { bold: true, fill: '0F766E', textColor: 'FFFFFF' }),
      makeCell('Benar', { bold: true, align: AlignmentType.RIGHT, fill: '0F766E', textColor: 'FFFFFF' }),
      makeCell('Asli', { bold: true, align: AlignmentType.RIGHT, fill: '0F766E', textColor: 'FFFFFF' }),
      makeCell('Akhir', { bold: true, align: AlignmentType.RIGHT, fill: '0F766E', textColor: 'FFFFFF' }),
      makeCell('Pred.', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
      makeCell('Status', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
      makeCell('Catatan Guru', { bold: true, fill: '0F766E', textColor: 'FFFFFF' }),
    ],
  });

  const recapRows = graded.map((s, idx) => {
    const zebra = idx % 2 === 1 ? 'F8FAFC' : undefined;
    return new TableRow({
      children: [
        makeCell(String(idx + 1), { align: AlignmentType.CENTER, fill: zebra }),
        makeCell(s.attendanceNumber || '-', { align: AlignmentType.CENTER, fill: zebra }),
        makeCell(s.studentId, { fill: zebra }),
        makeCell(s.studentName, { bold: true, fill: zebra }),
        makeCell(s.className, { fill: zebra }),
        makeCell(`${s.correctCount}/${template.questionCount}`, { align: AlignmentType.RIGHT, fill: zebra }),
        makeCell(String(s.rawScore), { align: AlignmentType.RIGHT, fill: zebra }),
        makeCell(String(s.finalScore), { bold: true, align: AlignmentType.RIGHT, fill: zebra }),
        makeCell(s.predicate, { bold: true, align: AlignmentType.CENTER, fill: zebra }),
        makeCell(s.passedFinal ? 'Tuntas' : 'Remedial', {
          bold: true,
          align: AlignmentType.CENTER,
          fill: zebra,
          textColor: s.passedFinal ? '047857' : 'B91C1C',
        }),
        makeCell(s.notes || '-', { fill: zebra }),
      ],
    });
  });

  const itemHeader = new TableRow({
    tableHeader: true,
    children: [
      makeCell('No', { bold: true, align: AlignmentType.CENTER, fill: '1E293B', textColor: 'FFFFFF' }),
      makeCell('Kunci', { bold: true, align: AlignmentType.CENTER, fill: '1E293B', textColor: 'FFFFFF' }),
      makeCell('Topik / KD', { bold: true, fill: '1E293B', textColor: 'FFFFFF' }),
      makeCell('P (Kesukaran)', { bold: true, align: AlignmentType.RIGHT, fill: '1E293B', textColor: 'FFFFFF' }),
      makeCell('D (Pembeda)', { bold: true, align: AlignmentType.RIGHT, fill: '1E293B', textColor: 'FFFFFF' }),
      makeCell('Status Soal', { bold: true, fill: '1E293B', textColor: 'FFFFFF' }),
    ],
  });

  const itemRows = itemAnalysis.map((it, idx) => {
    const qItem = template.questions[it.questionNumber - 1];
    const keyDisplay = qItem ? formatQuestionKeyDisplay(qItem) : it.correctOption;
    const zebra = idx % 2 === 1 ? 'F8FAFC' : undefined;
    return new TableRow({
      children: [
        makeCell(String(it.questionNumber), { align: AlignmentType.CENTER, fill: zebra }),
        makeCell(keyDisplay, { bold: true, align: AlignmentType.CENTER, fill: zebra }),
        makeCell(it.topic, { fill: zebra }),
        makeCell(`${it.difficultyIndex.toFixed(2)} (${it.difficultyLabel})`, { align: AlignmentType.RIGHT, fill: zebra }),
        makeCell(`${it.discriminationIndex.toFixed(2)} (${it.discriminationLabel})`, { align: AlignmentType.RIGHT, fill: zebra }),
        makeCell(it.status, { fill: zebra }),
      ],
    });
  });

  const formattedDate = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const signatureTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            borders: noBorders,
            width: { size: 50, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 240, after: 40 },
                children: [new TextRun({ text: 'Mengetahui,', size: 19, font: 'Calibri' })],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 720 },
                children: [
                  new TextRun({
                    text: `Kepala ${schoolIdentity.schoolName}`,
                    bold: true,
                    size: 19,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: schoolIdentity.principalName || '_____________________________',
                    bold: true,
                    underline: {},
                    size: 19,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `NIP. ${schoolIdentity.principalNip || '........................................'}`,
                    size: 17,
                    color: '334155',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            borders: noBorders,
            width: { size: 50, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 240, after: 40 },
                children: [new TextRun({ text: `Dicetak tanggal ${formattedDate}`, size: 19, font: 'Calibri' })],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 720 },
                children: [
                  new TextRun({
                    text: `Guru Mata Pelajaran (${schoolIdentity.subject || template.subject})`,
                    bold: true,
                    size: 19,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: schoolIdentity.teacherName || '_____________________________',
                    bold: true,
                    underline: {},
                    size: 19,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `NIP. ${schoolIdentity.teacherNip || '........................................'}`,
                    size: 17,
                    color: '334155',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  return new Document({
    creator: 'KoreksiLJK',
    title: `Laporan Rekap Nilai — ${template.name}`,
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 850,
              right: 850,
              bottom: 850,
              left: 850,
            },
          },
        },
        children: [
          ...headerParagraphs,
          metaTable,
          new Paragraph({ spacing: { before: 160, after: 80 }, children: [] }),
          statsTable,
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 260, after: 120 },
            children: [
              new TextRun({
                text: 'A. Rekapitulasi Nilai & Ketuntasan Siswa',
                bold: true,
                size: 23,
                color: '0F172A',
                font: 'Calibri',
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [recapHeader, ...recapRows],
          }),
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 320, after: 120 },
            children: [
              new TextRun({
                text: 'B. Ringkasan Analisis Butir Soal',
                bold: true,
                size: 23,
                color: '0F172A',
                font: 'Calibri',
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [itemHeader, ...itemRows],
          }),
          signatureTable,
        ],
      },
    ],
  });
}

export async function exportToDocx(
  graded: GradedSubmission[],
  template: LjkTemplate,
  katrolConfig: KatrolConfig,
  summary: LearningSummary,
  itemAnalysis: ItemAnalysisResult[],
  schoolIdentity: SchoolIdentity = DEFAULT_SCHOOL_IDENTITY
): Promise<void> {
  const doc = buildReportDocxDocument(
    graded,
    template,
    katrolConfig,
    summary,
    itemAnalysis,
    schoolIdentity
  );
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `laporan-resmi-${safeSlug(template.name)}.docx`);
}

export function exportReportToPdf(
  graded: GradedSubmission[],
  template: LjkTemplate,
  katrolConfig: KatrolConfig,
  summary: LearningSummary,
  itemAnalysis: ItemAnalysisResult[],
  schoolIdentity: SchoolIdentity = DEFAULT_SCHOOL_IDENTITY
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(`${schoolIdentity.schoolName} — ${template.name}`, 14, 15);

  doc.setFontSize(9.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Mapel: ${template.subject || schoolIdentity.subject}  |  Guru: ${schoolIdentity.teacherName} (NIP. ${schoolIdentity.teacherNip})  |  Kelas: ${template.className}`,
    14,
    21
  );
  doc.text(
    `Katrol: ${describeKatrol(katrolConfig)}  |  Peserta: ${summary.totalStudents}  |  Rata-rata Akhir: ${summary.finalMean}  |  Ketuntasan: ${summary.finalPassRate}%`,
    14,
    26
  );

  autoTable(doc, {
    startY: 33,
    head: [['No', 'Absen', 'NIS', 'Nama Siswa', 'Kelas', 'Benar', 'Asli', 'Akhir', 'Status', 'Catatan']],
    body: graded.map((s, i) => [
      i + 1,
      s.attendanceNumber || '-',
      s.studentId,
      s.studentName,
      s.className,
      `${s.correctCount}/${template.questionCount}`,
      s.rawScore,
      s.finalScore,
      s.passedFinal ? 'Tuntas' : 'Remedial',
      s.notes || '-',
    ]),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255 },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { halign: 'center', cellWidth: 11 },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right', fontStyle: 'bold' },
      8: { halign: 'center' },
      9: { cellWidth: 34 },
    },
  });

  doc.addPage();
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('Analisis Butir Soal Klasik', 14, 16);

  autoTable(doc, {
    startY: 22,
    head: [['No', 'Kunci', 'Topik / KD', 'Benar', 'Kesukaran (P)', 'Daya Pembeda (D)', 'Status']],
    body: itemAnalysis.map((it) => {
      const qItem = template.questions[it.questionNumber - 1];
      const keyDisplay = qItem ? formatQuestionKeyDisplay(qItem) : it.correctOption;
      return [
        it.questionNumber,
        keyDisplay,
        it.topic,
        it.correctCount,
        `${it.difficultyIndex.toFixed(2)} (${it.difficultyLabel})`,
        `${it.discriminationIndex.toFixed(2)} (${it.discriminationLabel})`,
        it.status,
      ];
    }),
    styles: { fontSize: 8.2, cellPadding: 2 },
    headStyles: { fillColor: [30, 41, 59], textColor: 255 },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 180) + 14;
  const sigY = finalY > 245 ? (doc.addPage(), 25) : finalY;
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('Mengetahui,', 42, sigY, { align: 'center' });
  doc.text(`Kepala ${schoolIdentity.schoolName}`, 42, sigY + 5, { align: 'center' });
  doc.text(schoolIdentity.principalName, 42, sigY + 22, { align: 'center' });
  doc.setFontSize(8);
  doc.text(`NIP. ${schoolIdentity.principalNip}`, 42, sigY + 26.5, { align: 'center' });

  doc.setFontSize(9);
  doc.text(`Guru Mata Pelajaran (${schoolIdentity.subject})`, 162, sigY + 5, { align: 'center' });
  doc.text(schoolIdentity.teacherName, 162, sigY + 22, { align: 'center' });
  doc.setFontSize(8);
  doc.text(`NIP. ${schoolIdentity.teacherNip}`, 162, sigY + 26.5, { align: 'center' });

  doc.save(`laporan-${safeSlug(template.name)}.pdf`);
}

export interface AnalysisChartsPdfInput {
  template: LjkTemplate;
  summary: LearningSummary;
  itemAnalysis: ItemAnalysisResult[];
  filteredItems: ItemAnalysisResult[];
  statusFilter: 'all' | ItemStatusLabel;
  trendPoints: TrendPoint[];
  trendMode: TrendMode;
  katrolConfig: KatrolConfig;
  schoolIdentity?: SchoolIdentity;
  gradedSubmissions?: GradedSubmission[];
}

export interface AutoGeneratePdfInput {
  graded: GradedSubmission[];
  template: LjkTemplate;
  katrolConfig: KatrolConfig;
  summary: LearningSummary;
  itemAnalysis: ItemAnalysisResult[];
  trendPoints: TrendPoint[];
  trendMode?: TrendMode;
  schoolIdentity?: SchoolIdentity;
}

const QUAL_SEGMENTS: Array<{
  label: ItemStatusLabel;
  color: readonly [number, number, number];
  desc: string;
}> = [
  { label: 'Diterima', color: [5, 150, 105], desc: 'Layak masuk bank soal' },
  { label: 'Revisi Pengecoh', color: [2, 132, 199], desc: 'Pengecoh kurang efektif (<5%)' },
  { label: 'Perlu Perbaikan', color: [217, 119, 6], desc: 'Terlalu mudah/sukar atau D<0.20' },
  { label: 'Dibuang', color: [220, 38, 38], desc: 'Daya pembeda negatif/rendah' },
];

function drawPdfSchoolHeader(
  doc: jsPDF,
  params: {
    template: LjkTemplate;
    katrolConfig: KatrolConfig;
    schoolIdentity: SchoolIdentity;
    subtitle: string;
  }
): void {
  const { template, katrolConfig, schoolIdentity, subtitle } = params;
  const pageW = 210;
  const marginX = 14;

  doc.setFontSize(12.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(schoolIdentity.schoolName.toUpperCase(), pageW / 2, 13, { align: 'center' });

  doc.setFontSize(10.5);
  doc.setTextColor(15, 118, 110);
  doc.text(subtitle, pageW / 2, 18.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${template.name}  |  Mapel: ${template.subject || schoolIdentity.subject}  |  Kelas: ${template.className}  |  Tanggal: ${template.examDate}  |  KKM: ${template.passingScore}`,
    pageW / 2,
    23.5,
    { align: 'center' }
  );
  doc.text(
    `Guru: ${schoolIdentity.teacherName} (NIP. ${schoolIdentity.teacherNip})  |  Katrol: ${describeKatrol(katrolConfig)}`,
    pageW / 2,
    27.8,
    { align: 'center' }
  );

  doc.setDrawColor(15, 118, 110);
  doc.setLineWidth(0.6);
  doc.line(marginX, 30.5, pageW - marginX, 30.5);
  doc.setLineWidth(0.2);
  doc.line(marginX, 31.5, pageW - marginX, 31.5);
}

function drawPdfKpiStrip(
  doc: jsPDF,
  template: LjkTemplate,
  summary: LearningSummary,
  kpiY: number
): void {
  const pageW = 210;
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const kpiGap = 3;
  const kpiW = (contentW - kpiGap * 3) / 4;
  const kpiH = 18;
  const remedialCount = Math.max(0, summary.totalStudents - summary.finalPassCount);
  const remedialRate = Math.max(0, Math.round((100 - summary.finalPassRate) * 10) / 10);

  const kpiCards = [
    {
      title: 'Batas KKM & Soal',
      val: String(template.passingScore),
      sub: `${template.questionCount} butir · ${summary.totalStudents} siswa`,
      color: [15, 23, 42] as const,
    },
    {
      title: 'Rata-rata Kelas',
      val: `${summary.finalMean}`,
      sub: `Asli: ${summary.rawMean} · Median: ${summary.finalMedian}`,
      color: [15, 118, 110] as const,
    },
    {
      title: 'Siswa Tuntas KKM',
      val: `${summary.finalPassCount} (${summary.finalPassRate}%)`,
      sub: summary.finalMean >= template.passingScore ? 'Klasikal: Tuntas' : 'Perlu Penguatan',
      color: [4, 120, 87] as const,
    },
    {
      title: 'Siswa Remedial',
      val: `${remedialCount} (${remedialRate}%)`,
      sub: `Min ${summary.finalMin} – Max ${summary.finalMax}`,
      color: [185, 28, 28] as const,
    },
  ];

  kpiCards.forEach((card, i) => {
    const x = marginX + i * (kpiW + kpiGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, kpiY, kpiW, kpiH, 1.5, 1.5, 'FD');

    doc.setFontSize(7.2);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(card.title, x + 2.5, kpiY + 4.8);

    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(card.color[0], card.color[1], card.color[2]);
    doc.text(card.val, x + 2.5, kpiY + 11.2);

    doc.setFontSize(6.8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(card.sub.slice(0, 32), x + 2.5, kpiY + 15.6);
  });
}

function drawPdfAnalysisOverviewCharts(
  doc: jsPDF,
  params: {
    template: LjkTemplate;
    summary: LearningSummary;
    itemAnalysis: ItemAnalysisResult[];
    trendPoints: TrendPoint[];
    trendMode: TrendMode;
    trendBoxY: number;
  }
): void {
  const { template, summary, itemAnalysis, trendPoints, trendMode, trendBoxY } = params;
  const pageW = 210;
  const marginX = 14;
  const contentW = pageW - marginX * 2;

  // Chart 1: Analisis Tren Perkembangan Nilai Kelas
  const trendBoxH = 66;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, trendBoxY, contentW, trendBoxH, 1.8, 1.8, 'FD');

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(
    `1. Grafik Tren Perkembangan Nilai Kelas (${formatTrendModeLabel(trendMode)})`,
    marginX + 3.5,
    trendBoxY + 6
  );

  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.setDrawColor(15, 118, 110);
  doc.setLineWidth(0.7);
  doc.line(122, trendBoxY + 5, 128, trendBoxY + 5);
  doc.setTextColor(51, 65, 85);
  doc.text('Nilai Akhir', 129.5, trendBoxY + 5.8);

  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.5);
  doc.line(148, trendBoxY + 5, 154, trendBoxY + 5);
  doc.text('Nilai Asli', 155.5, trendBoxY + 5.8);

  doc.setDrawColor(217, 119, 6);
  doc.line(172, trendBoxY + 5, 178, trendBoxY + 5);
  doc.text('KKM', 179.5, trendBoxY + 5.8);

  const tPlotX = marginX + 12;
  const tPlotY = trendBoxY + 11;
  const tPlotW = contentW - 18;
  const tPlotH = 40;

  [0, 25, 50, 75, 100].forEach((val) => {
    const gy = tPlotY + tPlotH - (val / 100) * tPlotH;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(tPlotX, gy, tPlotX + tPlotW, gy);
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(String(val), tPlotX - 2, gy + 1, { align: 'right' });
  });

  if (trendPoints.length === 0) {
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('Belum ada data tren penilaian untuk ditampilkan.', pageW / 2, tPlotY + tPlotH / 2, {
      align: 'center',
    });
  } else {
    const n = trendPoints.length;
    const getTX = (idx: number) =>
      n === 1 ? tPlotX + tPlotW / 2 : tPlotX + 12 + (idx / (n - 1)) * (tPlotW - 24);
    const getTY = (score: number) =>
      tPlotY + tPlotH - (Math.max(0, Math.min(100, score)) / 100) * tPlotH;

    if (n === 1) {
      const ky = getTY(trendPoints[0].passingScore);
      doc.setDrawColor(217, 119, 6);
      doc.setLineWidth(0.4);
      doc.setLineDashPattern([1.5, 1.5], 0);
      doc.line(tPlotX + 8, ky, tPlotX + tPlotW - 8, ky);
    } else {
      doc.setDrawColor(217, 119, 6);
      doc.setLineWidth(0.4);
      doc.setLineDashPattern([1.5, 1.5], 0);
      for (let i = 1; i < n; i++) {
        doc.line(
          getTX(i - 1),
          getTY(trendPoints[i - 1].passingScore),
          getTX(i),
          getTY(trendPoints[i].passingScore)
        );
      }
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.45);
      doc.setLineDashPattern([2, 1.5], 0);
      for (let i = 1; i < n; i++) {
        doc.line(
          getTX(i - 1),
          getTY(trendPoints[i - 1].rawMean),
          getTX(i),
          getTY(trendPoints[i].rawMean)
        );
      }
      doc.setLineDashPattern([], 0);
      doc.setDrawColor(15, 118, 110);
      doc.setLineWidth(0.8);
      for (let i = 1; i < n; i++) {
        doc.line(
          getTX(i - 1),
          getTY(trendPoints[i - 1].finalMean),
          getTX(i),
          getTY(trendPoints[i].finalMean)
        );
      }
    }
    doc.setLineDashPattern([], 0);

    trendPoints.forEach((pt, idx) => {
      const cx = getTX(idx);
      const cyRaw = getTY(pt.rawMean);
      const cyFinal = getTY(pt.finalMean);

      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.45);
      doc.circle(cx, cyRaw, 1.1, 'FD');

      doc.setFillColor(15, 118, 110);
      doc.setDrawColor(255, 255, 255);
      doc.setLineWidth(0.4);
      doc.circle(cx, cyFinal, 1.5, 'FD');

      doc.setFontSize(7);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 118, 110);
      doc.text(String(pt.finalMean), cx, cyFinal - 2.3, { align: 'center' });

      const lbl = pt.label.length > 20 ? `${pt.label.slice(0, 18)}…` : pt.label;
      doc.setFontSize(6.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.text(lbl, cx, tPlotY + tPlotH + 4.5, { align: 'center' });
      doc.setFontSize(6);
      doc.setTextColor(148, 163, 184);
      doc.text(pt.date, cx, tPlotY + tPlotH + 8.2, { align: 'center' });
    });
  }

  // Chart 2 (Left): Distribusi Nilai Siswa & Chart 3 (Right): Capaian per Topik / KD
  const midY = trendBoxY + trendBoxH + 4;
  const midH = 78;
  const halfW = (contentW - 4) / 2;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, midY, halfW, midH, 1.8, 1.8, 'FD');

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('2. Distribusi Nilai (Asli vs Akhir)', marginX + 3.5, midY + 6);

  doc.setFillColor(148, 163, 184);
  doc.rect(marginX + 3.5, midY + 9, 2.8, 2.5, 'F');
  doc.setFontSize(6.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Nilai Asli', marginX + 7.5, midY + 11.2);

  doc.setFillColor(13, 148, 136);
  doc.rect(marginX + 24, midY + 9, 2.8, 2.5, 'F');
  doc.text('Nilai Akhir', marginX + 28, midY + 11.2);

  const dPlotX = marginX + 9;
  const dPlotY = midY + 17;
  const dPlotW = halfW - 13;
  const dPlotH = 48;
  const maxBucket = Math.max(
    4,
    ...summary.distribution.map((b) => Math.max(b.rawCount, b.finalCount))
  );
  const maxBucketCeil = Math.ceil(maxBucket / 4) * 4;

  [0, 0.25, 0.5, 0.75, 1].forEach((frac) => {
    const gy = dPlotY + dPlotH - frac * dPlotH;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(dPlotX, gy, dPlotX + dPlotW, gy);
    doc.setFontSize(6.2);
    doc.setTextColor(148, 163, 184);
    doc.text(String(Math.round(frac * maxBucketCeil)), dPlotX - 1.5, gy + 1, { align: 'right' });
  });

  const bucketCount = Math.max(1, summary.distribution.length);
  const groupSpan = dPlotW / bucketCount;
  const barW = Math.min(4.8, (groupSpan - 3) / 2);

  summary.distribution.forEach((b, idx) => {
    const gx = dPlotX + idx * groupSpan + (groupSpan - (barW * 2 + 1)) / 2;
    const rawH = Math.max(0.8, (b.rawCount / maxBucketCeil) * dPlotH);
    const finH = Math.max(0.8, (b.finalCount / maxBucketCeil) * dPlotH);

    doc.setFillColor(148, 163, 184);
    doc.rect(gx, dPlotY + dPlotH - rawH, barW, rawH, 'F');
    doc.setFillColor(13, 148, 136);
    doc.rect(gx + barW + 1, dPlotY + dPlotH - finH, barW, finH, 'F');

    doc.setFontSize(6);
    doc.setTextColor(71, 85, 105);
    doc.text(String(b.rawCount), gx + barW / 2, dPlotY + dPlotH - rawH - 1.2, { align: 'center' });
    doc.setTextColor(15, 118, 110);
    doc.text(String(b.finalCount), gx + barW + 1 + barW / 2, dPlotY + dPlotH - finH - 1.2, {
      align: 'center',
    });

    doc.setFontSize(6.2);
    doc.setTextColor(51, 65, 85);
    doc.text(b.label, gx + barW + 0.5, dPlotY + dPlotH + 4.5, { align: 'center' });
  });

  // Right box: Topic mastery
  const rightX = marginX + halfW + 4;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(rightX, midY, halfW, midH, 1.8, 1.8, 'FD');

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('3. Capaian per Topik / KD', rightX + 3.5, midY + 6);

  doc.setFontSize(6.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(`Garis vertikal = batas KKM (${template.passingScore}%)`, rightX + 3.5, midY + 10.5);

  const topics = summary.topicAnalysis.slice(0, 7);
  const tBarX = rightX + 3.5;
  const tBarW = halfW - 7;
  topics.forEach((tp, idx) => {
    const ty = midY + 16 + idx * 8.6;
    const shortTopic = tp.topic.length > 26 ? `${tp.topic.slice(0, 24)}…` : tp.topic;
    doc.setFontSize(6.8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text(`${shortTopic} (${tp.questionCount})`, tBarX, ty);

    doc.setFont('helvetica', 'normal');
    if (tp.masteryStatus === 'Tuntas') doc.setTextColor(4, 120, 87);
    else if (tp.masteryStatus === 'Perlu Penguatan') doc.setTextColor(180, 83, 9);
    else doc.setTextColor(185, 28, 28);
    doc.text(`${tp.averageAccuracy}% · ${tp.masteryStatus}`, tBarX + tBarW, ty, { align: 'right' });

    const barY = ty + 1.5;
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(tBarX, barY, tBarW, 2.8, 1, 1, 'F');

    const fillW = Math.max(0.8, (Math.min(100, tp.averageAccuracy) / 100) * tBarW);
    if (tp.masteryStatus === 'Tuntas') doc.setFillColor(5, 150, 105);
    else if (tp.masteryStatus === 'Perlu Penguatan') doc.setFillColor(245, 158, 11);
    else doc.setFillColor(220, 38, 38);
    doc.roundedRect(tBarX, barY, fillW, 2.8, 1, 1, 'F');

    const kkmX = tBarX + (Math.min(100, template.passingScore) / 100) * tBarW;
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.4);
    doc.line(kkmX, barY - 0.5, kkmX, barY + 3.3);
  });

  // Chart 4: Kelayakan Butir Soal
  const qualY = midY + midH + 4;
  const qualH = 38;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, qualY, contentW, qualH, 1.8, 1.8, 'FD');

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('4. Ringkasan Kelayakan Bank Soal (Berdasarkan Indeks P, D, & Pengecoh)', marginX + 3.5, qualY + 6);

  const counts: Record<ItemStatusLabel, number> = {
    Diterima: 0,
    'Revisi Pengecoh': 0,
    'Perlu Perbaikan': 0,
    Dibuang: 0,
  };
  for (const it of itemAnalysis) counts[it.status]++;
  const totalQ = Math.max(1, itemAnalysis.length);

  const stackX = marginX + 3.5;
  const stackY = qualY + 9.5;
  const stackW = contentW - 7;
  const stackH = 4.2;

  doc.setFillColor(241, 245, 249);
  doc.rect(stackX, stackY, stackW, stackH, 'F');
  let curStackX = stackX;
  QUAL_SEGMENTS.forEach((seg) => {
    const w = (counts[seg.label] / totalQ) * stackW;
    if (w > 0) {
      doc.setFillColor(seg.color[0], seg.color[1], seg.color[2]);
      doc.rect(curStackX, stackY, w, stackH, 'F');
      curStackX += w;
    }
  });

  const segBoxW = (stackW - 9) / 4;
  QUAL_SEGMENTS.forEach((seg, idx) => {
    const bx = stackX + idx * (segBoxW + 3);
    const by = qualY + 17;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(bx, by, segBoxW, 17, 1.2, 1.2, 'FD');

    doc.setFillColor(seg.color[0], seg.color[1], seg.color[2]);
    doc.circle(bx + 3.5, by + 4.8, 1.3, 'F');

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(seg.color[0], seg.color[1], seg.color[2]);
    doc.text(seg.label, bx + 6, by + 5.6);

    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`${counts[seg.label]} soal`, bx + 3, by + 11.4);

    doc.setFontSize(6);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(seg.desc, bx + 3, by + 15.2);
  });
}

function drawPdfQuadrantChart(
  doc: jsPDF,
  allItems: ItemAnalysisResult[],
  plottedItems: ItemAnalysisResult[],
  scBoxY: number
): number {
  const pageW = 210;
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const scBoxH = 88;

  const counts: Record<ItemStatusLabel, number> = {
    Diterima: 0,
    'Revisi Pengecoh': 0,
    'Perlu Perbaikan': 0,
    Dibuang: 0,
  };
  for (const it of allItems) counts[it.status]++;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, scBoxY, contentW, scBoxH, 1.8, 1.8, 'FD');

  const pX = marginX + 14;
  const pY = scBoxY + 9;
  const pW = contentW - 22;
  const pH = 63;

  const mapPX = (pVal: number) => pX + Math.max(0, Math.min(1, pVal)) * pW;
  const mapDY = (dVal: number) =>
    pY + pH - ((Math.max(-0.35, Math.min(1, dVal)) + 0.4) / 1.4) * pH;

  const izX0 = mapPX(0.3);
  const izX1 = mapPX(0.7);
  const izY0 = mapDY(1.0);
  const izY1 = mapDY(0.3);
  doc.setFillColor(240, 253, 250);
  doc.setDrawColor(153, 246, 228);
  doc.setLineDashPattern([2, 1.5], 0);
  doc.rect(izX0, izY0, izX1 - izX0, izY1 - izY0, 'FD');
  doc.setLineDashPattern([], 0);

  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 118, 110);
  doc.text('Zona Soal Ideal (P 0.30–0.70, D ≥ 0.30)', (izX0 + izX1) / 2, izY0 - 2, {
    align: 'center',
  });

  [-0.2, 0.0, 0.2, 0.3, 0.5, 0.8, 1.0].forEach((dVal) => {
    const gy = mapDY(dVal);
    doc.setDrawColor(
      dVal === 0 || dVal === 0.2 ? 203 : 241,
      dVal === 0 || dVal === 0.2 ? 213 : 245,
      dVal === 0 || dVal === 0.2 ? 225 : 249
    );
    doc.setLineWidth(0.2);
    doc.line(pX, gy, pX + pW, gy);
    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(dVal.toFixed(1), pX - 2, gy + 1, { align: 'right' });
  });

  [0, 0.2, 0.3, 0.5, 0.7, 0.8, 1.0].forEach((pVal) => {
    const gx = mapPX(pVal);
    doc.setDrawColor(241, 245, 249);
    doc.setLineWidth(0.2);
    doc.line(gx, pY, gx, pY + pH);
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(pVal.toFixed(1), gx, pY + pH + 4, { align: 'center' });
  });

  doc.setFontSize(7.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Tingkat Kesukaran (P): Sukar (<0.30) · Sedang (0.30–0.70) · Mudah (>0.70)',
    pX + pW / 2,
    pY + pH + 9,
    { align: 'center' }
  );

  plottedItems.forEach((it) => {
    const cx = mapPX(it.difficultyIndex);
    const cy = mapDY(it.discriminationIndex);
    if (it.status === 'Diterima') doc.setFillColor(5, 150, 105);
    else if (it.status === 'Revisi Pengecoh') doc.setFillColor(2, 132, 199);
    else if (it.status === 'Perlu Perbaikan') doc.setFillColor(217, 119, 6);
    else doc.setFillColor(220, 38, 38);

    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.35);
    doc.circle(cx, cy, 2.7, 'FD');

    doc.setFontSize(6);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);
    doc.text(String(it.questionNumber), cx, cy + 0.9, { align: 'center' });
  });

  let legX = marginX + 14;
  const legY = scBoxY + scBoxH - 3.2;
  QUAL_SEGMENTS.forEach((seg) => {
    doc.setFillColor(seg.color[0], seg.color[1], seg.color[2]);
    doc.circle(legX, legY - 0.8, 1.3, 'F');
    doc.setFontSize(6.8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(`${seg.label} (${counts[seg.label]})`, legX + 2.5, legY);
    legX += 42;
  });

  return scBoxY + scBoxH;
}

function drawPdfSignatureBlock(
  doc: jsPDF,
  schoolIdentity: SchoolIdentity,
  subject: string,
  tableEndY: number
): void {
  const sigY = tableEndY > 246 ? (doc.addPage(), 26) : tableEndY;
  const formattedDate = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  doc.setFontSize(8.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text('Mengetahui,', 46, sigY, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.text(`Kepala ${schoolIdentity.schoolName}`, 46, sigY + 4.5, { align: 'center' });
  doc.text(schoolIdentity.principalName, 46, sigY + 21, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(`NIP/NBM. ${schoolIdentity.principalNip}`, 46, sigY + 25.2, { align: 'center' });

  doc.setFontSize(8.8);
  doc.text(formattedDate, 160, sigY, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.text(`Guru Mata Pelajaran (${schoolIdentity.subject || subject})`, 160, sigY + 4.5, {
    align: 'center',
  });
  doc.text(schoolIdentity.teacherName, 160, sigY + 21, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(`NIP/NBM. ${schoolIdentity.teacherNip}`, 160, sigY + 25.2, { align: 'center' });
}

export function buildAnalysisChartsPdfDocument(input: AnalysisChartsPdfInput): jsPDF {
  const {
    template,
    summary,
    itemAnalysis,
    filteredItems,
    statusFilter,
    trendPoints,
    trendMode,
    katrolConfig,
    schoolIdentity = DEFAULT_SCHOOL_IDENTITY,
  } = input;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const marginX = 14;

  drawPdfSchoolHeader(doc, {
    template,
    katrolConfig,
    schoolIdentity,
    subtitle: 'LAMPIRAN GRAFIK ANALISIS HASIL BELAJAR & BUTIR SOAL',
  });
  drawPdfKpiStrip(doc, template, summary, 34.5);
  drawPdfAnalysisOverviewCharts(doc, {
    template,
    summary,
    itemAnalysis,
    trendPoints,
    trendMode,
    trendBoxY: 56,
  });

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Halaman 1/2 — Lampiran Grafik Evaluasi Ujian (${schoolIdentity.schoolName})`,
    pageW / 2,
    288,
    { align: 'center' }
  );

  // Page 2: Quadrant Scatter, Item Table & Signatures
  doc.addPage();
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('5. Peta Kuadran Butir Soal: Tingkat Kesukaran (P) vs Daya Pembeda (D)', marginX, 15);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  const filterText = statusFilter === 'all' ? 'Semua Status Soal' : `Filter Aktif: ${statusFilter}`;
  doc.text(
    `${template.name} (${template.subject || schoolIdentity.subject})  |  ${filterText} (${filteredItems.length} dari ${itemAnalysis.length} soal ditampilkan)`,
    marginX,
    20
  );

  drawPdfQuadrantChart(doc, itemAnalysis, filteredItems, 23.5);

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('6. Rincian Analisis Butir Soal & Sebaran Pengecoh', marginX, 119);

  autoTable(doc, {
    startY: 122,
    head: [['No', 'Kunci', 'Topik / KD', 'Benar', 'Kesukaran (P)', 'Daya Pembeda (D)', 'Sebaran Opsi', 'Status']],
    body: filteredItems.map((it, idx) => {
      const qItem = template.questions[it.questionNumber - 1];
      const dispNum = qItem ? getQuestionDisplayLabel(qItem, idx) : String(it.questionNumber);
      const dispKey = qItem ? formatQuestionKeyDisplay(qItem) : it.correctOption;
      const distText = it.distractors.map((d) => `${d.option}:${Math.round(d.percentage)}%`).join(' ');
      return [
        dispNum,
        dispKey,
        it.topic,
        `${it.correctCount}/${it.totalResponses}`,
        `${it.difficultyIndex.toFixed(2)} (${it.difficultyLabel})`,
        `${it.discriminationIndex.toFixed(2)} (${it.discriminationLabel})`,
        distText,
        it.status,
      ];
    }),
    styles: { fontSize: 7.2, cellPadding: 1.6 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255 },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { halign: 'center', cellWidth: 14 },
      3: { halign: 'center', cellWidth: 14 },
      7: { cellWidth: 24 },
    },
  });

  const tableEndY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 180) + 12;
  drawPdfSignatureBlock(doc, schoolIdentity, template.subject, tableEndY);

  return doc;
}

export function exportAnalysisChartsToPdf(input: AnalysisChartsPdfInput): void {
  const doc = buildAnalysisChartsPdfDocument(input);
  doc.save(`grafik-analisis-${safeSlug(input.template.name)}.pdf`);
}

export function buildUnifiedAutoPdfDocument(input: AutoGeneratePdfInput): jsPDF {
  const {
    graded,
    template,
    katrolConfig,
    summary,
    itemAnalysis,
    trendPoints,
    trendMode = 'per_exam',
    schoolIdentity = DEFAULT_SCHOOL_IDENTITY,
  } = input;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const marginX = 14;

  // ------------------------------------------------------------------
  // BAGIAN 1: Header Sekolah Resmi + KPI Kelas + Tabel Rekap Nilai Siswa
  // ------------------------------------------------------------------
  drawPdfSchoolHeader(doc, {
    template,
    katrolConfig,
    schoolIdentity,
    subtitle: 'LAPORAN LENGKAP REKAPITULASI NILAI & ANALISIS EVALUASI UJIAN',
  });
  drawPdfKpiStrip(doc, template, summary, 34.5);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('A. Rekapitulasi Nilai & Ketuntasan Siswa', marginX, 58.5);

  doc.setFontSize(7.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Total ${graded.length} siswa ditampilkan · Katrol: ${describeKatrol(katrolConfig)} · Batas KKM: ${template.passingScore}`,
    marginX,
    62.5
  );

  autoTable(doc, {
    startY: 65,
    head: [
      ['No', 'Absen', 'NIS', 'Nama Siswa', 'Kelas', 'Benar', 'Asli', 'Akhir', 'Pred', 'Status', 'Catatan Guru'],
    ],
    body: graded.map((s, i) => [
      i + 1,
      s.attendanceNumber || '-',
      s.studentId,
      s.studentName,
      s.className,
      `${s.correctCount}/${template.questionCount}`,
      s.rawScore,
      s.finalScore,
      s.predicate,
      s.passedFinal ? 'Tuntas' : 'Remedial',
      s.notes || '-',
    ]),
    styles: { fontSize: 7.5, cellPadding: 1.8 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 7.5 },
      1: { halign: 'center', cellWidth: 10 },
      2: { cellWidth: 17 },
      5: { halign: 'center', cellWidth: 12 },
      6: { halign: 'right', cellWidth: 10 },
      7: { halign: 'right', fontStyle: 'bold', cellWidth: 11 },
      8: { halign: 'center', cellWidth: 9 },
      9: { halign: 'center', cellWidth: 15 },
      10: { cellWidth: 30 },
    },
    margin: { left: marginX, right: marginX, bottom: 18 },
  });

  // ------------------------------------------------------------------
  // BAGIAN 2: Grafik Analisis Hasil Belajar (Tren, Distribusi, Topik, Kelayakan)
  // ------------------------------------------------------------------
  doc.addPage();
  doc.setFontSize(10.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('B. Grafik Analisis Hasil Belajar, Distribusi Nilai & Capaian Topik', marginX, 15);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${schoolIdentity.schoolName}  |  ${template.name} (${template.subject || schoolIdentity.subject})`,
    marginX,
    19.8
  );

  drawPdfAnalysisOverviewCharts(doc, {
    template,
    summary,
    itemAnalysis,
    trendPoints,
    trendMode,
    trendBoxY: 23.5,
  });

  // ------------------------------------------------------------------
  // BAGIAN 3: Peta Kuadran P vs D, Tabel Analisis Butir Soal & TTD Guru/Kepsek
  // ------------------------------------------------------------------
  doc.addPage();
  doc.setFontSize(10.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('C. Peta Kuadran Butir Soal (Kesukaran P vs Daya Pembeda D) & Rincian Soal', marginX, 15);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Menampilkan ${itemAnalysis.length} butir soal · Zona ideal: P 0.30–0.70 dan D ≥ 0.30`,
    marginX,
    19.8
  );

  const quadBottomY = drawPdfQuadrantChart(doc, itemAnalysis, itemAnalysis, 23.5);

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('D. Rincian Analisis Butir Soal & Sebaran Pengecoh', marginX, quadBottomY + 7.5);

  autoTable(doc, {
    startY: quadBottomY + 10.5,
    head: [['No', 'Kunci', 'Topik / KD', 'Benar', 'Kesukaran (P)', 'Daya Pembeda (D)', 'Sebaran Opsi', 'Status']],
    body: itemAnalysis.map((it, idx) => {
      const qItem = template.questions[it.questionNumber - 1];
      const dispNum = qItem ? getQuestionDisplayLabel(qItem, idx) : String(it.questionNumber);
      const dispKey = qItem ? formatQuestionKeyDisplay(qItem) : it.correctOption;
      const distText = it.distractors.map((d) => `${d.option}:${Math.round(d.percentage)}%`).join(' ');
      return [
        dispNum,
        dispKey,
        it.topic,
        `${it.correctCount}/${it.totalResponses}`,
        `${it.difficultyIndex.toFixed(2)} (${it.difficultyLabel})`,
        `${it.discriminationIndex.toFixed(2)} (${it.discriminationLabel})`,
        distText,
        it.status,
      ];
    }),
    styles: { fontSize: 7.2, cellPadding: 1.6 },
    headStyles: { fillColor: [30, 41, 59], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { halign: 'center', cellWidth: 14 },
      3: { halign: 'center', cellWidth: 14 },
      7: { cellWidth: 24 },
    },
    margin: { left: marginX, right: marginX, bottom: 18 },
  });

  const endY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 190) + 12;
  drawPdfSignatureBlock(doc, schoolIdentity, template.subject, endY);

  // Page numbering footer across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, 285, pageW - marginX, 285);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${schoolIdentity.schoolName} — ${template.name}`,
      marginX,
      289.5
    );
    doc.text(`Halaman ${p} dari ${totalPages}`, pageW - marginX, 289.5, { align: 'right' });
  }

  return doc;
}

export function exportAutoGeneratedReportPdf(input: AutoGeneratePdfInput): void {
  const doc = buildUnifiedAutoPdfDocument(input);
  doc.save(`laporan-lengkap-${safeSlug(input.template.name)}.pdf`);
}

export interface RemedialPdfInput {
  plan: RemedialPlanReport;
  template: LjkTemplate;
  katrolConfig: KatrolConfig;
  schoolIdentity?: SchoolIdentity;
}

export function buildRemedialListPdfDocument(input: RemedialPdfInput): jsPDF {
  const {
    plan,
    template,
    katrolConfig,
    schoolIdentity = DEFAULT_SCHOOL_IDENTITY,
  } = input;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const marginX = 14;
  const contentW = pageW - marginX * 2;

  drawPdfSchoolHeader(doc, {
    template,
    katrolConfig,
    schoolIdentity,
    subtitle: 'DAFTAR SISWA REMEDIAL & MATERI PRIORITAS BELAJAR',
  });

  // Compact summary strip
  const boxY = 34.5;
  const boxH = 14;
  doc.setFillColor(254, 242, 242);
  doc.setDrawColor(252, 165, 165);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, boxY, contentW, boxH, 1.5, 1.5, 'FD');

  doc.setFontSize(8.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(153, 27, 27);
  doc.text(
    `Siswa Perlu Remedial: ${plan.remedialCount} dari ${plan.totalStudents} siswa (KKM: ${plan.passingScore})`,
    marginX + 3.5,
    boxY + 5.5
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Topik Prioritas Diulang: ${
      plan.topicNeeds.length > 0
        ? plan.topicNeeds.slice(0, 4).map((t) => `${t.topic} (${t.classAccuracy}%)`).join(' · ')
        : 'Tidak ada topik bermasalah'
    }`.slice(0, 115),
    marginX + 3.5,
    boxY + 10.5
  );

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('A. Daftar Siswa yang Harus Mengikuti Remedial & Materi Belajar', marginX, 55);

  if (plan.students.length === 0) {
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(4, 120, 87);
    doc.text(
      'Seluruh peserta telah mencapai atau melampaui KKM. Tidak ada siswa yang perlu remedial.',
      marginX,
      62
    );
    var afterStudentTableY = 68;
  } else {
    autoTable(doc, {
      startY: 58,
      head: [
        [
          'No',
          'Absen',
          'NIS',
          'Nama Siswa',
          'Kelas',
          'Nilai',
          'Kurang',
          'Soal Salah/Kosong',
          'Materi Soal yang Harus Dipelajari',
        ],
      ],
      body: plan.students.map((entry, idx) => {
        const missed = [...entry.wrongNumbers, ...entry.blankNumbers];
        const missedText = entry.hasPerQuestionData
          ? missed.length > 0
            ? missed.slice(0, 8).map((n) => `#${n}`).join(', ') + (missed.length > 8 ? ` (+${missed.length - 8})` : '')
            : '-'
          : 'Data skor impor';
        return [
          idx + 1,
          entry.student.attendanceNumber || '-',
          entry.student.studentId,
          entry.student.studentName,
          entry.student.className,
          entry.student.finalScore,
          `-${entry.scoreGap}`,
          missedText,
          entry.studyMaterials.join('\n'),
        ];
      }),
      styles: { fontSize: 7.4, cellPadding: 1.8, overflow: 'linebreak' },
      headStyles: { fillColor: [185, 28, 28], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [255, 251, 251] },
      columnStyles: {
        0: { halign: 'center', cellWidth: 7 },
        1: { halign: 'center', cellWidth: 10 },
        2: { cellWidth: 16 },
        3: { cellWidth: 28 },
        4: { halign: 'center', cellWidth: 12 },
        5: { halign: 'right', fontStyle: 'bold', cellWidth: 11 },
        6: { halign: 'right', cellWidth: 12 },
        7: { cellWidth: 26 },
        8: { cellWidth: 60 },
      },
      margin: { left: marginX, right: marginX, bottom: 18 },
    });
    var afterStudentTableY =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 120) + 9;
  }

  let topicTitleY = afterStudentTableY;
  if (topicTitleY > 230) {
    doc.addPage();
    topicTitleY = 18;
  }

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('B. Peta Materi Soal Prioritas Remedial (Berdasarkan Analisis Butir Soal)', marginX, topicTitleY);

  autoTable(doc, {
    startY: topicTitleY + 3,
    head: [['No', 'Topik / Materi Soal', 'Jml Soal', 'Nomor Soal', 'Ketuntasan Kelas', 'Butir Sukar/Revisi', 'Fokus Tindak Lanjut']],
    body: plan.topicNeeds.map((tp, idx) => [
      idx + 1,
      tp.topic,
      tp.questionNumbers.length,
      tp.questionNumbers.slice(0, 8).map((n) => `#${n}`).join(', ') + (tp.questionNumbers.length > 8 ? '...' : ''),
      `${tp.classAccuracy}% (${tp.masteryStatus})`,
      tp.difficultItems.length > 0 ? tp.difficultItems.slice(0, 6).map((n) => `#${n}`).join(', ') : '—',
      tp.recommendedFocus,
    ]),
    styles: { fontSize: 7.4, cellPadding: 1.8 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 7 },
      2: { halign: 'center', cellWidth: 13 },
      4: { halign: 'center', cellWidth: 28 },
    },
    margin: { left: marginX, right: marginX, bottom: 18 },
  });

  const endY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 180) + 12;
  drawPdfSignatureBlock(doc, schoolIdentity, template.subject, endY);

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, 285, pageW - marginX, 285);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${schoolIdentity.schoolName} — Daftar Remedial (${template.name})`,
      marginX,
      289.5
    );
    doc.text(`Halaman ${p} dari ${totalPages}`, pageW - marginX, 289.5, { align: 'right' });
  }

  return doc;
}

export function exportRemedialListToPdf(input: RemedialPdfInput): void {
  const doc = buildRemedialListPdfDocument(input);
  doc.save(`daftar-remedial-${safeSlug(input.template.name)}.pdf`);
}

async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array | undefined> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(undefined);
        return;
      }
      blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf))).catch(() => resolve(undefined));
    }, 'image/png');
  });
}

async function renderAnalysisChartsToPngs(input: AnalysisChartsPdfInput): Promise<{
  trendPng?: Uint8Array;
  distPng?: Uint8Array;
  quadrantPng?: Uint8Array;
}> {
  if (typeof document === 'undefined') return {};
  try {
    const out: { trendPng?: Uint8Array; distPng?: Uint8Array; quadrantPng?: Uint8Array } = {};

    // 1. Trend Chart PNG
    const trendCanvas = document.createElement('canvas');
    trendCanvas.width = 960;
    trendCanvas.height = 300;
    const tCtx = trendCanvas.getContext('2d');
    if (tCtx) {
      tCtx.fillStyle = '#ffffff';
      tCtx.fillRect(0, 0, trendCanvas.width, trendCanvas.height);
      tCtx.fillStyle = '#0f172a';
      tCtx.font = 'bold 18px sans-serif';
      tCtx.fillText(
        `Grafik Tren Perkembangan Nilai (${formatTrendModeLabel(input.trendMode)})`,
        24,
        28
      );

      const pX = 56;
      const pY = 48;
      const pW = 870;
      const pH = 195;
      tCtx.font = '12px monospace';
      [0, 25, 50, 75, 100].forEach((v) => {
        const y = pY + pH - (v / 100) * pH;
        tCtx.strokeStyle = '#e2e8f0';
        tCtx.lineWidth = 1;
        tCtx.beginPath();
        tCtx.moveTo(pX, y);
        tCtx.lineTo(pX + pW, y);
        tCtx.stroke();
        tCtx.fillStyle = '#64748b';
        tCtx.textAlign = 'right';
        tCtx.fillText(String(v), pX - 8, y + 4);
      });

      const pts = input.trendPoints;
      if (pts.length > 0) {
        const n = pts.length;
        const getX = (i: number) => (n === 1 ? pX + pW / 2 : pX + 45 + (i / (n - 1)) * (pW - 90));
        const getY = (score: number) => pY + pH - (Math.max(0, Math.min(100, score)) / 100) * pH;

        if (n > 1) {
          tCtx.strokeStyle = '#94a3b8';
          tCtx.lineWidth = 2;
          tCtx.setLineDash([6, 4]);
          tCtx.beginPath();
          pts.forEach((p, i) => (i === 0 ? tCtx.moveTo(getX(i), getY(p.rawMean)) : tCtx.lineTo(getX(i), getY(p.rawMean))));
          tCtx.stroke();

          tCtx.strokeStyle = '#0f766e';
          tCtx.lineWidth = 3;
          tCtx.setLineDash([]);
          tCtx.beginPath();
          pts.forEach((p, i) => (i === 0 ? tCtx.moveTo(getX(i), getY(p.finalMean)) : tCtx.lineTo(getX(i), getY(p.finalMean))));
          tCtx.stroke();
        }

        pts.forEach((p, i) => {
          const cx = getX(i);
          const cy = getY(p.finalMean);
          tCtx.fillStyle = '#0f766e';
          tCtx.beginPath();
          tCtx.arc(cx, cy, 6, 0, Math.PI * 2);
          tCtx.fill();
          tCtx.fillStyle = '#0f766e';
          tCtx.font = 'bold 12px monospace';
          tCtx.textAlign = 'center';
          tCtx.fillText(String(p.finalMean), cx, cy - 12);
          tCtx.fillStyle = '#334155';
          tCtx.font = '11px sans-serif';
          tCtx.fillText(p.label.slice(0, 18), cx, pY + pH + 20);
          tCtx.fillStyle = '#94a3b8';
          tCtx.fillText(p.date, cx, pY + pH + 35);
        });
      }
      out.trendPng = await canvasToPngBytes(trendCanvas);
    }

    // 2. Distribution Chart PNG
    const distCanvas = document.createElement('canvas');
    distCanvas.width = 760;
    distCanvas.height = 300;
    const dCtx = distCanvas.getContext('2d');
    if (dCtx) {
      dCtx.fillStyle = '#ffffff';
      dCtx.fillRect(0, 0, distCanvas.width, distCanvas.height);
      dCtx.fillStyle = '#0f172a';
      dCtx.font = 'bold 17px sans-serif';
      dCtx.fillText('Grafik Distribusi Nilai Siswa (Asli vs Akhir)', 24, 28);

      const pX = 52;
      const pY = 50;
      const pW = 680;
      const pH = 200;
      const maxB = Math.max(4, ...input.summary.distribution.map((b) => Math.max(b.rawCount, b.finalCount)));
      const maxCeil = Math.ceil(maxB / 4) * 4;

      [0, 0.25, 0.5, 0.75, 1].forEach((f) => {
        const y = pY + pH - f * pH;
        dCtx.strokeStyle = '#e2e8f0';
        dCtx.beginPath();
        dCtx.moveTo(pX, y);
        dCtx.lineTo(pX + pW, y);
        dCtx.stroke();
        dCtx.fillStyle = '#64748b';
        dCtx.font = '11px monospace';
        dCtx.textAlign = 'right';
        dCtx.fillText(String(Math.round(f * maxCeil)), pX - 8, y + 4);
      });

      const span = pW / Math.max(1, input.summary.distribution.length);
      const bW = Math.min(28, (span - 20) / 2);
      input.summary.distribution.forEach((b, i) => {
        const gx = pX + i * span + (span - (bW * 2 + 6)) / 2;
        const rH = Math.max(2, (b.rawCount / maxCeil) * pH);
        const fH = Math.max(2, (b.finalCount / maxCeil) * pH);
        dCtx.fillStyle = '#94a3b8';
        dCtx.fillRect(gx, pY + pH - rH, bW, rH);
        dCtx.fillStyle = '#0d9488';
        dCtx.fillRect(gx + bW + 6, pY + pH - fH, bW, fH);
        dCtx.fillStyle = '#334155';
        dCtx.font = 'bold 11px monospace';
        dCtx.textAlign = 'center';
        dCtx.fillText(String(b.rawCount), gx + bW / 2, pY + pH - rH - 5);
        dCtx.fillStyle = '#0f766e';
        dCtx.fillText(String(b.finalCount), gx + bW + 6 + bW / 2, pY + pH - fH - 5);
        dCtx.fillStyle = '#334155';
        dCtx.fillText(b.label, gx + bW + 3, pY + pH + 20);
      });
      out.distPng = await canvasToPngBytes(distCanvas);
    }

    // 3. Quadrant Scatter PNG
    const quadCanvas = document.createElement('canvas');
    quadCanvas.width = 900;
    quadCanvas.height = 360;
    const qCtx = quadCanvas.getContext('2d');
    if (qCtx) {
      qCtx.fillStyle = '#ffffff';
      qCtx.fillRect(0, 0, quadCanvas.width, quadCanvas.height);
      qCtx.fillStyle = '#0f172a';
      qCtx.font = 'bold 17px sans-serif';
      qCtx.fillText('Peta Kuadran Butir Soal: Kesukaran (P) vs Daya Pembeda (D)', 24, 28);

      const pX = 64;
      const pY = 48;
      const pW = 800;
      const pH = 260;
      const mapPX = (p: number) => pX + Math.max(0, Math.min(1, p)) * pW;
      const mapDY = (d: number) => pY + pH - ((Math.max(-0.35, Math.min(1, d)) + 0.4) / 1.4) * pH;

      qCtx.fillStyle = '#f0fdfa';
      qCtx.strokeStyle = '#99f6e4';
      qCtx.fillRect(mapPX(0.3), mapDY(1.0), mapPX(0.7) - mapPX(0.3), mapDY(0.3) - mapDY(1.0));
      qCtx.strokeRect(mapPX(0.3), mapDY(1.0), mapPX(0.7) - mapPX(0.3), mapDY(0.3) - mapDY(1.0));

      [-0.2, 0.0, 0.2, 0.3, 0.5, 0.8, 1.0].forEach((d) => {
        const y = mapDY(d);
        qCtx.strokeStyle = d === 0 || d === 0.2 ? '#cbd5e1' : '#f1f5f9';
        qCtx.beginPath();
        qCtx.moveTo(pX, y);
        qCtx.lineTo(pX + pW, y);
        qCtx.stroke();
        qCtx.fillStyle = '#64748b';
        qCtx.font = '11px monospace';
        qCtx.textAlign = 'right';
        qCtx.fillText(d.toFixed(1), pX - 8, y + 4);
      });

      [0, 0.2, 0.3, 0.5, 0.7, 0.8, 1.0].forEach((p) => {
        const x = mapPX(p);
        qCtx.strokeStyle = '#f1f5f9';
        qCtx.beginPath();
        qCtx.moveTo(x, pY);
        qCtx.lineTo(x, pY + pH);
        qCtx.stroke();
        qCtx.fillStyle = '#64748b';
        qCtx.textAlign = 'center';
        qCtx.fillText(p.toFixed(1), x, pY + pH + 18);
      });

      input.filteredItems.forEach((it) => {
        const cx = mapPX(it.difficultyIndex);
        const cy = mapDY(it.discriminationIndex);
        qCtx.fillStyle =
          it.status === 'Diterima'
            ? '#059669'
            : it.status === 'Revisi Pengecoh'
              ? '#0284c7'
              : it.status === 'Perlu Perbaikan'
                ? '#d97706'
                : '#dc2626';
        qCtx.beginPath();
        qCtx.arc(cx, cy, 12, 0, Math.PI * 2);
        qCtx.fill();
        qCtx.strokeStyle = '#ffffff';
        qCtx.lineWidth = 2;
        qCtx.stroke();
        qCtx.fillStyle = '#ffffff';
        qCtx.font = 'bold 10px monospace';
        qCtx.textAlign = 'center';
        qCtx.fillText(String(it.questionNumber), cx, cy + 3.5);
      });
      out.quadrantPng = await canvasToPngBytes(quadCanvas);
    }

    return out;
  } catch {
    return {};
  }
}

export function buildAnalysisDocxDocument(
  input: AnalysisChartsPdfInput,
  chartPngs: { trendPng?: Uint8Array; distPng?: Uint8Array; quadrantPng?: Uint8Array } = {}
): Document {
  const {
    template,
    summary,
    itemAnalysis,
    filteredItems,
    statusFilter,
    trendPoints,
    trendMode,
    katrolConfig,
    schoolIdentity = DEFAULT_SCHOOL_IDENTITY,
  } = input;

  const borderStyle = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
  const cellBorders = { top: borderStyle, bottom: borderStyle, left: borderStyle, right: borderStyle };
  const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const noBorders = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder };

  const makeCell = (
    text: string,
    opts: {
      bold?: boolean;
      align?: (typeof AlignmentType)[keyof typeof AlignmentType];
      fill?: string;
      textColor?: string;
      size?: number;
    } = {}
  ) =>
    new TableCell({
      borders: cellBorders,
      shading: opts.fill ? { fill: opts.fill } : undefined,
      margins: { top: 75, bottom: 75, left: 95, right: 95 },
      children: [
        new Paragraph({
          alignment: opts.align ?? AlignmentType.LEFT,
          children: [
            new TextRun({
              text,
              bold: opts.bold ?? false,
              size: opts.size ?? 18,
              color: opts.textColor ?? '0F172A',
              font: 'Calibri',
            }),
          ],
        }),
      ],
    });

  const makeMetaCell = (label: string, value: string) =>
    new TableCell({
      borders: cellBorders,
      shading: { fill: 'F8FAFC' },
      margins: { top: 70, bottom: 70, left: 100, right: 100 },
      children: [
        new Paragraph({
          children: [
            new TextRun({ text: `${label}: `, bold: true, size: 18, color: '334155', font: 'Calibri' }),
            new TextRun({ text: value, size: 18, color: '0F172A', font: 'Calibri' }),
          ],
        }),
      ],
    });

  const formattedDate = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const filterText = statusFilter === 'all' ? 'Semua Status Soal' : `Filter: ${statusFilter}`;
  const remedialCount = Math.max(0, summary.totalStudents - summary.finalPassCount);

  const counts: Record<ItemStatusLabel, number> = {
    Diterima: 0,
    'Revisi Pengecoh': 0,
    'Perlu Perbaikan': 0,
    Dibuang: 0,
  };
  for (const it of itemAnalysis) counts[it.status]++;

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 30 },
      children: [
        new TextRun({
          text: schoolIdentity.schoolName.toUpperCase(),
          bold: true,
          size: 28,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: 'ANALISIS BUTIR SOAL, REMEDIAL & PENGAYAAN — KURIKULUM MERDEKA (2026/2027)',
          bold: true,
          size: 22,
          color: '1E3A5F',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      border: { bottom: { style: BorderStyle.DOUBLE, size: 12, color: '1E3A5F' } },
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: `${template.name} — ${template.subject || schoolIdentity.subject}`,
          bold: true,
          size: 20,
          color: '1E3A5F',
          font: 'Calibri',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeMetaCell('Satuan Pendidikan', schoolIdentity.schoolName),
            makeMetaCell('Mata Pelajaran', template.subject || schoolIdentity.subject),
          ],
        }),
        new TableRow({
          children: [
            makeMetaCell('Jenis Asesmen', resolveKurmerMeta(template, schoolIdentity).assessmentType),
            makeMetaCell(
              'Guru Mata Pelajaran',
              `${schoolIdentity.teacherName} (NIP/NBM. ${schoolIdentity.teacherNip})`
            ),
          ],
        }),
        new TableRow({
          children: [
            makeMetaCell('Kelas / Fase', resolveKurmerMeta(template, schoolIdentity).classAndFase),
            makeMetaCell(
              'Tanggal & KKTP',
              `${formatIndonesianDate(template.examDate)} · KKTP ${template.passingScore} · Pengayaan ≥ ${resolveKurmerMeta(template, schoolIdentity).enrichmentThreshold}`
            ),
          ],
        }),
        new TableRow({
          children: [
            makeMetaCell('Semester / TP', resolveKurmerMeta(template, schoolIdentity).semesterAndYear),
            makeMetaCell('Cakupan Analisis', `${filterText} (${filteredItems.length}/${itemAnalysis.length} soal) · Katrol: ${describeKatrol(katrolConfig)}`),
          ],
        }),
      ],
    }),
    new Paragraph({ spacing: { before: 140, after: 80 }, children: [] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Peserta', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('Rata-rata Asli', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('Rata-rata Akhir', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('Tuntas KKM', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('Remedial', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
          ],
        }),
        new TableRow({
          children: [
            makeCell(`${summary.totalStudents} siswa`, { bold: true, align: AlignmentType.CENTER }),
            makeCell(String(summary.rawMean), { align: AlignmentType.CENTER }),
            makeCell(String(summary.finalMean), { bold: true, align: AlignmentType.CENTER, textColor: '0F766E' }),
            makeCell(`${summary.finalPassCount} (${summary.finalPassRate}%)`, {
              bold: true,
              align: AlignmentType.CENTER,
              textColor: '047857',
            }),
            makeCell(`${remedialCount} (${Math.max(0, Math.round((100 - summary.finalPassRate) * 10) / 10)}%)`, {
              bold: true,
              align: AlignmentType.CENTER,
              textColor: 'B91C1C',
            }),
          ],
        }),
      ],
    }),
  ];

  // Embedded PNG Charts (when running in browser)
  if (chartPngs.trendPng) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 220, after: 80 },
        children: [
          new TextRun({
            text: 'A. Visualisasi Grafik Tren Perkembangan Nilai',
            bold: true,
            size: 22,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new ImageRun({
            data: chartPngs.trendPng,
            type: 'png',
            transformation: { width: 580, height: 181 },
          }),
        ],
      })
    );
  }

  // Trend Table
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 200, after: 80 },
      children: [
        new TextRun({
          text: `Data Tren Nilai Kelas (${formatTrendModeLabel(trendMode)})`,
          bold: true,
          size: 21,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Ujian / Periode', { bold: true, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('Tanggal', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('Peserta', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('Rata-rata Asli', { bold: true, align: AlignmentType.RIGHT, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('Rata-rata Akhir', { bold: true, align: AlignmentType.RIGHT, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('Ketuntasan', { bold: true, align: AlignmentType.RIGHT, fill: '0F766E', textColor: 'FFFFFF' }),
          ],
        }),
        ...trendPoints.map((tp, idx) => {
          const z = idx % 2 === 1 ? 'F8FAFC' : undefined;
          return new TableRow({
            children: [
              makeCell(tp.label, { bold: true, fill: z }),
              makeCell(tp.date, { align: AlignmentType.CENTER, fill: z }),
              makeCell(String(tp.studentCount), { align: AlignmentType.CENTER, fill: z }),
              makeCell(String(tp.rawMean), { align: AlignmentType.RIGHT, fill: z }),
              makeCell(String(tp.finalMean), { bold: true, align: AlignmentType.RIGHT, fill: z, textColor: '0F766E' }),
              makeCell(`${tp.passRate}%`, { align: AlignmentType.RIGHT, fill: z }),
            ],
          });
        }),
      ],
    })
  );

  if (chartPngs.distPng) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 220, after: 80 },
        children: [
          new TextRun({
            text: 'B. Grafik Distribusi Nilai & Capaian Topik / KD',
            bold: true,
            size: 22,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new ImageRun({
            data: chartPngs.distPng,
            type: 'png',
            transformation: { width: 540, height: 213 },
          }),
        ],
      })
    );
  }

  // Topic Mastery Table
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 200, after: 80 },
      children: [
        new TextRun({
          text: 'Capaian Ketuntasan per Topik / Kompetensi Dasar',
          bold: true,
          size: 21,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Topik / KD', { bold: true, fill: '1E293B', textColor: 'FFFFFF' }),
            makeCell('Jumlah Soal', { bold: true, align: AlignmentType.CENTER, fill: '1E293B', textColor: 'FFFFFF' }),
            makeCell('Rata-rata Ketepatan', { bold: true, align: AlignmentType.RIGHT, fill: '1E293B', textColor: 'FFFFFF' }),
            makeCell('Status', { bold: true, align: AlignmentType.CENTER, fill: '1E293B', textColor: 'FFFFFF' }),
          ],
        }),
        ...summary.topicAnalysis.map((tp, idx) => {
          const z = idx % 2 === 1 ? 'F8FAFC' : undefined;
          return new TableRow({
            children: [
              makeCell(tp.topic, { bold: true, fill: z }),
              makeCell(String(tp.questionCount), { align: AlignmentType.CENTER, fill: z }),
              makeCell(`${tp.averageAccuracy}%`, { bold: true, align: AlignmentType.RIGHT, fill: z }),
              makeCell(tp.masteryStatus, {
                bold: true,
                align: AlignmentType.CENTER,
                fill: z,
                textColor: tp.masteryStatus === 'Tuntas' ? '047857' : tp.masteryStatus === 'Perlu Penguatan' ? 'B45309' : 'B91C1C',
              }),
            ],
          });
        }),
      ],
    })
  );

  if (chartPngs.quadrantPng) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 220, after: 80 },
        children: [
          new TextRun({
            text: 'C. Peta Kuadran Butir Soal (Kesukaran P vs Daya Pembeda D)',
            bold: true,
            size: 22,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new ImageRun({
            data: chartPngs.quadrantPng,
            type: 'png',
            transformation: { width: 570, height: 228 },
          }),
        ],
      })
    );
  }

  // Quality Summary + Filtered Item Table
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 220, after: 80 },
      children: [
        new TextRun({
          text: `D. Ringkasan Kelayakan & Rincian Butir Soal (${filterText})`,
          bold: true,
          size: 22,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: `Diterima: ${counts.Diterima} soal  |  Revisi Pengecoh: ${counts['Revisi Pengecoh']} soal  |  Perlu Perbaikan: ${counts['Perlu Perbaikan']} soal  |  Dibuang: ${counts.Dibuang} soal`,
          bold: true,
          size: 18,
          color: '334155',
          font: 'Calibri',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('No', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('Kunci', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('Topik / KD', { bold: true, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('Benar', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('P (Kesukaran)', { bold: true, align: AlignmentType.RIGHT, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('D (Pembeda)', { bold: true, align: AlignmentType.RIGHT, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('Sebaran Opsi', { bold: true, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('Status', { bold: true, align: AlignmentType.CENTER, fill: '0F766E', textColor: 'FFFFFF' }),
            makeCell('Rekomendasi', { bold: true, fill: '0F766E', textColor: 'FFFFFF' }),
          ],
        }),
        ...filteredItems.map((it, idx) => {
          const qItem = template.questions[it.questionNumber - 1];
          const dispNum = qItem ? getQuestionDisplayLabel(qItem, idx) : String(it.questionNumber);
          const keyDisplay = qItem ? formatQuestionKeyDisplay(qItem) : it.correctOption;
          const distText = it.distractors.map((d) => `${d.option}:${Math.round(d.percentage)}%`).join(' ');
          const z = idx % 2 === 1 ? 'F8FAFC' : undefined;
          return new TableRow({
            children: [
              makeCell(dispNum, { bold: true, align: AlignmentType.CENTER, fill: z }),
              makeCell(keyDisplay, { bold: true, align: AlignmentType.CENTER, fill: z }),
              makeCell(it.topic, { fill: z }),
              makeCell(`${it.correctCount}/${it.totalResponses}`, { align: AlignmentType.CENTER, fill: z }),
              makeCell(`${it.difficultyIndex.toFixed(2)} (${it.difficultyLabel})`, { align: AlignmentType.RIGHT, fill: z }),
              makeCell(`${it.discriminationIndex.toFixed(2)} (${it.discriminationLabel})`, { align: AlignmentType.RIGHT, fill: z }),
              makeCell(distText, { fill: z, size: 16 }),
              makeCell(it.status, { bold: true, align: AlignmentType.CENTER, fill: z }),
              makeCell(it.recommendation, { fill: z, size: 16 }),
            ],
          });
        }),
      ],
    }),
    // Signature Block
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              borders: noBorders,
              width: { size: 50, type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 280, after: 40 },
                  children: [new TextRun({ text: 'Mengetahui,', size: 19, font: 'Calibri' })],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { after: 720 },
                  children: [
                    new TextRun({
                      text: `Kepala ${schoolIdentity.schoolName}`,
                      bold: true,
                      size: 19,
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: schoolIdentity.principalName,
                      bold: true,
                      underline: {},
                      size: 19,
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: `NIP. ${schoolIdentity.principalNip}`,
                      size: 17,
                      color: '334155',
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              borders: noBorders,
              width: { size: 50, type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 280, after: 40 },
                  children: [new TextRun({ text: `Dicetak tanggal ${formattedDate}`, size: 19, font: 'Calibri' })],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { after: 720 },
                  children: [
                    new TextRun({
                      text: `Guru Mata Pelajaran (${schoolIdentity.subject || template.subject})`,
                      bold: true,
                      size: 19,
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: schoolIdentity.teacherName,
                      bold: true,
                      underline: {},
                      size: 19,
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: `NIP. ${schoolIdentity.teacherNip}`,
                      size: 17,
                      color: '334155',
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  return new Document({
    creator: `${schoolIdentity.teacherName} — ${schoolIdentity.schoolName}`,
    title: `Laporan Analisis & Grafik — ${template.name}`,
    sections: [
      {
        properties: {
          page: { margin: { top: 800, right: 800, bottom: 800, left: 800 } },
        },
        children,
      },
    ],
  });
}

export async function exportAnalysisToDocx(input: AnalysisChartsPdfInput): Promise<void> {
  const pngs = await renderAnalysisChartsToPngs(input);
  const doc = buildAnalysisDocxDocument(input, pngs);
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `laporan-analisis-${safeSlug(input.template.name)}.docx`);
}

export async function buildKurmerExcelWorkbook(
  bundle: KurmerReportBundle
): Promise<ExcelJS.Workbook> {
  const { meta, summary, itemSummaries, matrixRows, remedialRows, enrichmentRows } = bundle;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = `${meta.teacherName} — ${meta.schoolName}`;
  workbook.created = new Date();

  const navy = '1E3A5F';
  const subNavy = '274B7A';
  const sectionBg = 'E2E8F0';
  const yellowBg = 'FEF9C3';
  const greenBg = 'DCFCE7';
  const greenText = '166534';
  const redBg = 'FEE2E2';
  const redText = '991B1B';
  const skyBg = 'E0F2FE';
  const skyText = '075985';
  const borderCol = '94A3B8';
  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: borderCol } },
    bottom: { style: 'thin', color: { argb: borderCol } },
    left: { style: 'thin', color: { argb: borderCol } },
    right: { style: 'thin', color: { argb: borderCol } },
  };

  const colLetter = (num: number): string => {
    let n = num;
    let out = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  };

  const appendKurmerSignature = (ws: ExcelJS.Worksheet, leftCol = 1, rightCol = 5) => {
    ws.addRow([]);
    const r1 = ws.addRow([]);
    r1.getCell(leftCol).value = 'Mengetahui,';
    r1.getCell(rightCol).value = `${meta.city}, ${meta.examDateFormatted}`;
    const r2 = ws.addRow([]);
    r2.getCell(leftCol).value = 'Kepala Sekolah,';
    r2.getCell(rightCol).value = 'Guru Mata Pelajaran,';
    ws.addRow([]);
    ws.addRow([]);
    ws.addRow([]);
    const rName = ws.addRow([]);
    rName.getCell(leftCol).value = meta.principalName;
    rName.getCell(leftCol).font = { name: 'Calibri', size: 10, bold: true, underline: true };
    rName.getCell(rightCol).value = meta.teacherName;
    rName.getCell(rightCol).font = { name: 'Calibri', size: 10, bold: true, underline: true };
    const rNip = ws.addRow([]);
    rNip.getCell(leftCol).value = `NIP/NBM. ${meta.principalNip}`;
    rNip.getCell(leftCol).font = { name: 'Calibri', size: 10 };
    rNip.getCell(rightCol).value = `NIP/NBM. ${meta.teacherNip}`;
    rNip.getCell(rightCol).font = { name: 'Calibri', size: 10 };
  };

  // SHEET 1: 1_IDENTITAS
  const wsId = workbook.addWorksheet('1_IDENTITAS', {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1 },
  });
  wsId.mergeCells('A1:F1');
  wsId.getCell('A1').value = 'APLIKASI ANALISIS BUTIR SOAL, REMEDIAL & PENGAYAAN';
  wsId.getCell('A1').font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFF' } };
  wsId.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
  wsId.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
  wsId.getRow(1).height = 24;

  wsId.mergeCells('A2:F2');
  wsId.getCell('A2').value = 'KURIKULUM MERDEKA — PENDEKATAN PEMBELAJARAN MENDALAM (2026/2027)';
  wsId.getCell('A2').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFF' } };
  wsId.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
  wsId.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle' };
  wsId.getRow(2).height = 20;

  wsId.addRow([]);

  wsId.mergeCells('A4:C4');
  wsId.getCell('A4').value = 'A. IDENTITAS & PENGATURAN (EDIT SEL BERWARNA KUNING)';
  wsId.getCell('A4').font = { name: 'Calibri', size: 10, bold: true, color: { argb: navy } };
  wsId.getCell('A4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: sectionBg } };
  wsId.getCell('A4').border = thinBorder;
  wsId.getCell('B4').border = thinBorder;
  wsId.getCell('C4').border = thinBorder;

  wsId.mergeCells('E4:F4');
  wsId.getCell('E4').value = 'B. RINGKASAN HASIL KELAS (OTOMATIS)';
  wsId.getCell('E4').font = { name: 'Calibri', size: 10, bold: true, color: { argb: navy } };
  wsId.getCell('E4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: sectionBg } };
  wsId.getCell('E4').border = thinBorder;
  wsId.getCell('F4').border = thinBorder;
  wsId.getRow(4).height = 20;

  const identityRows: Array<[string, string | number]> = [
    ['Nama Satuan Pendidikan', meta.schoolName],
    ['Mata Pelajaran', meta.subject],
    ['Kelas / Fase', meta.classAndFase],
    ['Semester / Tahun Pelajaran', meta.semesterAndYear],
    ['Jenis Asesmen', meta.assessmentType],
    ['Tanggal Pelaksanaan', meta.examDateFormatted],
    ['Nama Guru Mata Pelajaran', meta.teacherName],
    ['NIP / NBM Guru', meta.teacherNip],
    ['Nama Kepala Sekolah', meta.principalName],
    ['NIP / NBM Kepala Sekolah', meta.principalNip],
    ['KKTP (Batas Minimal Tuntas)', meta.kktp],
    ['Batas Minimal Pengayaan', meta.enrichmentThreshold],
  ];

  const summaryRows: Array<[string, string | number]> = [
    ['Jumlah Soal PG Aktif', summary.activeQuestionCount],
    ['Jumlah Peserta Didik Terisi', summary.studentCount],
    ['Rata-Rata Nilai Kelas', summary.averageScore],
    ['Nilai Tertinggi', summary.highestScore],
    ['Nilai Terendah', summary.lowestScore],
    ['Jumlah Siswa TUNTAS', summary.tuntasCount],
    ['Jumlah Siswa REMEDIAL', summary.remedialCount],
    ['Jumlah Siswa PENGAYAAN', summary.pengayaanCount],
    ['Persentase Ketuntasan Klasikal', `${summary.classicalMasteryRate.toFixed(1)}%`],
  ];

  identityRows.forEach(([lbl, val], idx) => {
    const rNum = 5 + idx;
    wsId.mergeCells(`B${rNum}:C${rNum}`);
    const cLabel = wsId.getCell(`A${rNum}`);
    cLabel.value = lbl;
    cLabel.font = { name: 'Calibri', size: 10, bold: true };
    cLabel.border = thinBorder;
    cLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F8FAFC' } };

    const cVal = wsId.getCell(`B${rNum}`);
    cVal.value = val;
    cVal.font = { name: 'Calibri', size: 10, bold: typeof val === 'number' };
    cVal.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: yellowBg } };
    cVal.alignment = {
      horizontal: typeof val === 'number' ? 'center' : 'left',
      vertical: 'middle',
    };
    cVal.border = thinBorder;
    wsId.getCell(`C${rNum}`).border = thinBorder;

    if (idx < summaryRows.length) {
      const [sLbl, sVal] = summaryRows[idx];
      const csLbl = wsId.getCell(`E${rNum}`);
      csLbl.value = sLbl;
      csLbl.font = { name: 'Calibri', size: 10, bold: true };
      csLbl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F8FAFC' } };
      csLbl.border = thinBorder;

      const csVal = wsId.getCell(`F${rNum}`);
      csVal.value = sVal;
      csVal.font = { name: 'Calibri', size: 10, bold: true };
      csVal.alignment = { horizontal: 'center', vertical: 'middle' };
      csVal.border = thinBorder;
    }
    wsId.getRow(rNum).height = 19;
  });

  wsId.addRow([]);
  const guideHdrRow = 18;
  wsId.mergeCells(`A${guideHdrRow}:F${guideHdrRow}`);
  wsId.getCell(`A${guideHdrRow}`).value = 'C. PETUNJUK SINGKAT PENGGUNAAN';
  wsId.getCell(`A${guideHdrRow}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: navy } };
  wsId.getCell(`A${guideHdrRow}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: sectionBg } };
  for (let c = 1; c <= 6; c++) wsId.getCell(guideHdrRow, c).border = thinBorder;

  wsId.mergeCells('A19:F22');
  wsId.getCell('A19').value = [
    '1. Edit seluruh kolom berwarna KUNING pada Sheet "1_IDENTITAS" (termasuk angka KKTP dan Batas Pengayaan).',
    '2. Buka Sheet "2_ANALISIS_PG": Kunci Jawaban berada tepat di bawah header, diikuti matriks jawaban siswa dan statistik butir soal.',
    '3. Nilai akhir, status Tuntas/Remedial/Pengayaan, serta indeks kesukaran (P = B/JS) setiap butir soal otomatis terhitung.',
    '4. Daftar siswa Remedial otomatis tampil pada Sheet "3_PROGRAM_REMEDIAL", dan siswa Pengayaan otomatis tampil pada Sheet "4_PROGRAM_PENGAYAAN".',
  ].join('\n');
  wsId.getCell('A19').font = { name: 'Calibri', size: 9.5 };
  wsId.getCell('A19').alignment = { wrapText: true, vertical: 'top' };
  for (let r = 19; r <= 22; r++) {
    for (let c = 1; c <= 6; c++) wsId.getCell(r, c).border = thinBorder;
  }

  wsId.getColumn(1).width = 30;
  wsId.getColumn(2).width = 24;
  wsId.getColumn(3).width = 18;
  wsId.getColumn(4).width = 4;
  wsId.getColumn(5).width = 32;
  wsId.getColumn(6).width = 18;
  appendKurmerSignature(wsId, 1, 5);

  // SHEET 2: 2_ANALISIS_PG
  const qCount = Math.max(1, itemSummaries.length);
  const totalCols = 2 + qCount + 5;
  const lastCol = colLetter(totalCols);
  const wsMat = workbook.addWorksheet('2_ANALISIS_PG', {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  wsMat.mergeCells(`A1:${lastCol}1`);
  wsMat.getCell('A1').value =
    'ANALISIS BUTIR SOAL PILIHAN GANDA & KETUNTASAN BELAJAR (KURIKULUM MERDEKA 2026/2027)';
  wsMat.getCell('A1').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFF' } };
  wsMat.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
  wsMat.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
  wsMat.getRow(1).height = 24;

  wsMat.mergeCells(`A2:${lastCol}2`);
  wsMat.getCell('A2').value =
    `Satuan Pendidikan: ${meta.schoolName}  |  Mata Pelajaran: ${meta.subject}  |  Kelas / Fase: ${meta.classAndFase}`;
  wsMat.getCell('A2').font = { name: 'Calibri', size: 9.5, bold: true };
  wsMat.mergeCells(`A3:${lastCol}3`);
  wsMat.getCell('A3').value =
    `Jenis Asesmen: ${meta.assessmentType}  |  Semester / TP: ${meta.semesterAndYear}  |  KKTP: ${meta.kktp}  |  Pengayaan >= ${meta.enrichmentThreshold}`;
  wsMat.getCell('A3').font = { name: 'Calibri', size: 9.5, bold: true };
  wsMat.addRow([]);

  // Header rows 5-6
  wsMat.mergeCells('A5:A6');
  wsMat.getCell('A5').value = 'No';
  wsMat.mergeCells('B5:B6');
  wsMat.getCell('B5').value = 'Nama Peserta Didik';
  const qStartCol = 3;
  const qEndCol = 2 + qCount;
  wsMat.mergeCells(`${colLetter(qStartCol)}5:${colLetter(qEndCol)}5`);
  wsMat.getCell(5, qStartCol).value = 'JAWABAN SISWA PER NOMOR SOAL';

  itemSummaries.forEach((it, idx) => {
    wsMat.getCell(6, qStartCol + idx).value = it.displayNumber;
  });

  const rightHeaders = ['Benar', 'Salah', 'Nilai', 'Status KKTP', 'Tindak Lanjut'];
  rightHeaders.forEach((h, idx) => {
    const colIdx = qEndCol + 1 + idx;
    wsMat.mergeCells(`${colLetter(colIdx)}5:${colLetter(colIdx)}6`);
    wsMat.getCell(5, colIdx).value = h;
  });

  for (let r = 5; r <= 6; r++) {
    for (let c = 1; c <= totalCols; c++) {
      const cell = wsMat.getCell(r, c);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: r === 6 && c >= qStartCol && c <= qEndCol ? subNavy : navy },
      };
      cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFF' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = thinBorder;
    }
  }
  wsMat.getRow(5).height = 20;
  wsMat.getRow(6).height = 18;

  // Row 7: Kunci Jawaban
  wsMat.mergeCells('A7:B7');
  wsMat.getCell('A7').value = 'KUNCI JAWABAN';
  itemSummaries.forEach((it, idx) => {
    wsMat.getCell(7, qStartCol + idx).value = it.keyDisplay;
  });
  wsMat.getCell(7, qEndCol + 1).value = summary.activeQuestionCount;
  wsMat.getCell(7, qEndCol + 2).value = '-';
  wsMat.getCell(7, qEndCol + 3).value = 100;
  wsMat.getCell(7, qEndCol + 4).value = `KKTP: ${meta.kktp}`;
  wsMat.getCell(7, qEndCol + 5).value = 'Otomatis';
  for (let c = 1; c <= totalCols; c++) {
    const cell = wsMat.getCell(7, c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: yellowBg } };
    cell.font = { name: 'Calibri', size: 9, bold: true };
    cell.alignment = { horizontal: c <= 2 ? 'left' : 'center', vertical: 'middle' };
    cell.border = thinBorder;
  }
  wsMat.getRow(7).height = 19;

  // Student Rows
  matrixRows.forEach((row) => {
    const r = wsMat.addRow([
      row.no,
      row.studentName,
      ...row.answersDisplay,
      row.correctCount,
      row.wrongCount,
      row.score,
      row.statusKktp,
      row.followUp,
    ]);
    r.eachCell((cell, colNum) => {
      cell.font = { name: 'Calibri', size: 9 };
      cell.border = thinBorder;
      cell.alignment = {
        horizontal: colNum === 2 ? 'left' : 'center',
        vertical: 'middle',
      };
      if (colNum >= qStartCol && colNum <= qEndCol) {
        const ok = row.correctFlags[colNum - qStartCol];
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: ok ? 'ECFDF5' : 'FEF2F2' },
        };
      }
      if (colNum === qEndCol + 4) {
        const pass = row.statusKktp === 'TUNTAS';
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: pass ? greenBg : redBg } };
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: pass ? greenText : redText } };
      }
      if (colNum === qEndCol + 5) {
        const bg =
          row.followUp === 'PENGAYAAN' ? skyBg : row.followUp === 'TUNTAS' ? greenBg : redBg;
        const fg =
          row.followUp === 'PENGAYAAN' ? skyText : row.followUp === 'TUNTAS' ? greenText : redText;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: fg } };
      }
    });
  });

  // Bottom 6 Summary Rows aligned with columns + right-hand class summary
  const bottomSummaryDefs: Array<{
    label: string;
    values: Array<string | number>;
    rightLabel: string;
    rightValue: string | number;
  }> = [
    {
      label: 'Jumlah Siswa Menjawab Benar',
      values: itemSummaries.map((it) => it.correctCount),
      rightLabel: 'Rata-Rata Nilai',
      rightValue: summary.averageScore.toFixed(1),
    },
    {
      label: 'Jumlah Siswa Menjawab Salah',
      values: itemSummaries.map((it) => it.wrongCount),
      rightLabel: 'Nilai Tertinggi',
      rightValue: summary.highestScore.toFixed(1),
    },
    {
      label: 'Indeks Kesukaran Soal (P = B/JS)',
      values: itemSummaries.map((it) => Number(it.difficultyIndex.toFixed(2))),
      rightLabel: 'Nilai Terendah',
      rightValue: summary.lowestScore.toFixed(1),
    },
    {
      label: 'Kategori Tingkat Kesukaran',
      values: itemSummaries.map((it) => it.category),
      rightLabel: 'Siswa Tuntas',
      rightValue: summary.tuntasCount,
    },
    {
      label: 'Persentase Benar (%)',
      values: itemSummaries.map((it) => `${it.percentCorrect}%`),
      rightLabel: 'Siswa Remedial',
      rightValue: summary.remedialCount,
    },
    {
      label: 'Rekomendasi Butir Soal',
      values: itemSummaries.map((it) => it.recommendation),
      rightLabel: 'Ketuntasan Klasikal',
      rightValue: `${summary.classicalMasteryRate.toFixed(1)}%`,
    },
  ];

  bottomSummaryDefs.forEach((def, idx) => {
    const r = wsMat.addRow([]);
    const rIdx = r.number;
    wsMat.mergeCells(`A${rIdx}:B${rIdx}`);
    r.getCell(1).value = def.label;
    r.getCell(1).font = { name: 'Calibri', size: 8.5, bold: true };
    r.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };

    def.values.forEach((val, qIdx) => {
      const c = r.getCell(qStartCol + qIdx);
      c.value = val;
      c.font = { name: 'Calibri', size: 8, bold: idx >= 3 };
      c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });

    wsMat.mergeCells(`${colLetter(qEndCol + 1)}${rIdx}:${colLetter(qEndCol + 3)}${rIdx}`);
    const rl = r.getCell(qEndCol + 1);
    rl.value = def.rightLabel;
    rl.font = { name: 'Calibri', size: 8.5, bold: true };
    rl.alignment = { horizontal: 'right', vertical: 'middle' };

    wsMat.mergeCells(`${colLetter(qEndCol + 4)}${rIdx}:${colLetter(qEndCol + 5)}${rIdx}`);
    const rv = r.getCell(qEndCol + 4);
    rv.value = def.rightValue;
    rv.font = { name: 'Calibri', size: 9, bold: true };
    rv.alignment = { horizontal: 'center', vertical: 'middle' };

    for (let c = 1; c <= totalCols; c++) {
      const cell = r.getCell(c);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: idx % 2 === 0 ? 'F1F5F9' : 'FFFFFF' },
      };
      cell.border = thinBorder;
    }
    r.height = idx === 5 ? 26 : 18;
  });

  wsMat.getColumn(1).width = 5;
  wsMat.getColumn(2).width = 24;
  for (let c = qStartCol; c <= qEndCol; c++) wsMat.getColumn(c).width = 9;
  wsMat.getColumn(qEndCol + 1).width = 7.5;
  wsMat.getColumn(qEndCol + 2).width = 7.5;
  wsMat.getColumn(qEndCol + 3).width = 8;
  wsMat.getColumn(qEndCol + 4).width = 14;
  wsMat.getColumn(qEndCol + 5).width = 14;
  appendKurmerSignature(wsMat, 2, Math.max(4, qEndCol + 1));

  // SHEET 3: 3_PROGRAM_REMEDIAL
  const wsRem = workbook.addWorksheet('3_PROGRAM_REMEDIAL', {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  wsRem.mergeCells('A1:H1');
  wsRem.getCell('A1').value = 'PROGRAM & DAFTAR PELAKSANAAN REMEDIAL (OTOMATIS DARI ANALISIS SOAL)';
  wsRem.getCell('A1').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFF' } };
  wsRem.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
  wsRem.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
  wsRem.getRow(1).height = 24;

  wsRem.mergeCells('A2:D2');
  wsRem.getCell('A2').value = `Satuan Pendidikan: ${meta.schoolName}`;
  wsRem.getCell('A2').font = { name: 'Calibri', size: 9.5, bold: true };
  wsRem.mergeCells('E2:H2');
  wsRem.getCell('E2').value = `Mata Pelajaran: ${meta.subject}`;
  wsRem.getCell('E2').font = { name: 'Calibri', size: 9.5, bold: true };
  wsRem.mergeCells('A3:D3');
  wsRem.getCell('A3').value = `Kelas / Fase: ${meta.classAndFase}  |  KKTP: ${meta.kktp}`;
  wsRem.getCell('A3').font = { name: 'Calibri', size: 9.5, bold: true };
  wsRem.mergeCells('E3:H3');
  wsRem.getCell('E3').value = `Jenis Asesmen: ${meta.assessmentType}`;
  wsRem.getCell('E3').font = { name: 'Calibri', size: 9.5, bold: true };
  wsRem.addRow([]);

  const remHdr = wsRem.addRow([
    'No',
    'Nama Peserta Didik (Otomatis)',
    'Nilai Awal',
    'TP / Materi yang Belum Dikuasai',
    'Bentuk Pembelajaran Remedial',
    'Nilai Remedial',
    'Nilai Akhir',
    'Keterangan (Otomatis)',
  ]);
  remHdr.height = 28;
  remHdr.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = thinBorder;
  });

  const remMinRows = Math.max(remedialRows.length, 15);
  for (let i = 0; i < remMinRows; i++) {
    const row = remedialRows[i];
    const r = wsRem.addRow([
      i + 1,
      row?.studentName ?? '',
      row?.initialScore ?? '',
      row ? row.remedialTopics || row.autoSuggestedTopics : '',
      row?.remedialMethod ?? '',
      row?.remedialScore ?? '',
      '',
      '',
    ]);
    const rNum = r.number;
    if (row) {
      r.getCell(7).value = {
        formula: `IF(F${rNum}="",C${rNum},MAX(C${rNum},F${rNum}))`,
        result: row.finalScore,
      };
      r.getCell(8).value = {
        formula: `IF(G${rNum}>=${meta.kktp},"TUNTAS","BELUM TUNTAS")`,
        result: row.status,
      };
    }
    r.eachCell((cell, colNum) => {
      cell.font = { name: 'Calibri', size: 9.5 };
      cell.border = thinBorder;
      cell.alignment = {
        horizontal: colNum === 2 || colNum === 4 || colNum === 5 ? 'left' : 'center',
        vertical: 'middle',
        wrapText: true,
      };
      if (colNum === 4 || colNum === 5 || colNum === 6) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: yellowBg } };
      }
      if (row && colNum === 8) {
        const pass = row.status === 'TUNTAS';
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: pass ? greenBg : redBg } };
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: pass ? greenText : redText } };
      }
    });
    r.height = 19;
  }

  wsRem.addRow([
    '*Catatan: Kolom berwarna kuning diisi guru setelah remedial. Nilai Akhir mengambil nilai terbaik (MAX) antara Nilai Awal dan Nilai Remedial.',
  ]).font = { name: 'Calibri', size: 8.5, italic: true };
  wsRem.getColumn(1).width = 5;
  wsRem.getColumn(2).width = 26;
  wsRem.getColumn(3).width = 11;
  wsRem.getColumn(4).width = 30;
  wsRem.getColumn(5).width = 24;
  wsRem.getColumn(6).width = 13;
  wsRem.getColumn(7).width = 12;
  wsRem.getColumn(8).width = 17;
  appendKurmerSignature(wsRem, 2, 6);

  // SHEET 4: 4_PROGRAM_PENGAYAAN
  const wsEnr = workbook.addWorksheet('4_PROGRAM_PENGAYAAN', {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  wsEnr.mergeCells('A1:F1');
  wsEnr.getCell('A1').value = 'PROGRAM & DAFTAR PELAKSANAAN PENGAYAAN (OTOMATIS DARI ANALISIS SOAL)';
  wsEnr.getCell('A1').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFF' } };
  wsEnr.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
  wsEnr.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
  wsEnr.getRow(1).height = 24;

  wsEnr.mergeCells('A2:C2');
  wsEnr.getCell('A2').value = `Satuan Pendidikan: ${meta.schoolName}`;
  wsEnr.getCell('A2').font = { name: 'Calibri', size: 9.5, bold: true };
  wsEnr.mergeCells('D2:F2');
  wsEnr.getCell('D2').value = `Mata Pelajaran: ${meta.subject}`;
  wsEnr.getCell('D2').font = { name: 'Calibri', size: 9.5, bold: true };
  wsEnr.mergeCells('A3:C3');
  wsEnr.getCell('A3').value = `Kelas / Fase: ${meta.classAndFase}  |  Batas Pengayaan >= ${meta.enrichmentThreshold}`;
  wsEnr.getCell('A3').font = { name: 'Calibri', size: 9.5, bold: true };
  wsEnr.mergeCells('D3:F3');
  wsEnr.getCell('D3').value = `Jenis Asesmen: ${meta.assessmentType}`;
  wsEnr.getCell('D3').font = { name: 'Calibri', size: 9.5, bold: true };
  wsEnr.addRow([]);

  const enrHdr = wsEnr.addRow([
    'No',
    'Nama Peserta Didik (Otomatis)',
    'Nilai Asesmen (Otomatis)',
    'Bentuk Kegiatan Pengayaan (Proyek / HOTS / Tutor Sebaya)',
    'Produk / Hasil Pengayaan',
    'Catatan / Apresiasi Guru',
  ]);
  enrHdr.height = 28;
  enrHdr.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = thinBorder;
  });

  const enrMinRows = Math.max(enrichmentRows.length, 15);
  for (let i = 0; i < enrMinRows; i++) {
    const row = enrichmentRows[i];
    const r = wsEnr.addRow([
      i + 1,
      row?.studentName ?? '',
      row?.assessmentScore ?? '',
      row?.enrichmentActivity ?? '',
      row?.enrichmentProduct ?? '',
      row?.enrichmentNotes ?? '',
    ]);
    r.eachCell((cell, colNum) => {
      cell.font = { name: 'Calibri', size: 9.5, bold: colNum === 3 && Boolean(row) };
      cell.border = thinBorder;
      cell.alignment = {
        horizontal: colNum === 1 || colNum === 3 ? 'center' : 'left',
        vertical: 'middle',
        wrapText: true,
      };
      if (colNum >= 4) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: yellowBg } };
      }
    });
    r.height = 19;
  }

  wsEnr.getColumn(1).width = 5;
  wsEnr.getColumn(2).width = 28;
  wsEnr.getColumn(3).width = 16;
  wsEnr.getColumn(4).width = 34;
  wsEnr.getColumn(5).width = 28;
  wsEnr.getColumn(6).width = 28;
  appendKurmerSignature(wsEnr, 2, 5);

  return workbook;
}

export async function exportKurmerToExcel(bundle: KurmerReportBundle): Promise<void> {
  const workbook = await buildKurmerExcelWorkbook(bundle);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `analisis-kurmer-2026-${safeSlug(bundle.meta.assessmentType)}.xlsx`);
}

export function buildKurmerPdfDocument(bundle: KurmerReportBundle): jsPDF {
  const { meta, summary, itemSummaries, matrixRows, remedialRows, enrichmentRows } = bundle;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = 297;
  const marginX = 12;
  const contentW = pageW - marginX * 2;
  const navyRgb: [number, number, number] = [30, 58, 95];

  const drawBanner = (title: string, subtitle: string, sheetLabel: string) => {
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(sheetLabel, pageW - marginX, 9, { align: 'right' });
    doc.setFillColor(navyRgb[0], navyRgb[1], navyRgb[2]);
    doc.rect(marginX, 12, contentW, subtitle ? 13.5 : 9, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(title, pageW / 2, subtitle ? 17.5 : 17.8, { align: 'center' });
    if (subtitle) {
      doc.setFontSize(8.8);
      doc.text(subtitle, pageW / 2, 22.8, { align: 'center' });
    }
    doc.setTextColor(15, 23, 42);
  };

  const drawKurmerSig = (startY: number) => {
    const sigY = startY > 158 ? (doc.addPage(), 26) : startY;
    doc.setFontSize(8.8);
    doc.setFont('helvetica', 'normal');
    doc.text('Mengetahui,', 34, sigY);
    doc.text('Kepala Sekolah,', 34, sigY + 4.5);
    doc.setFont('helvetica', 'bold');
    doc.text(meta.principalName, 34, sigY + 23);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`NIP/NBM. ${meta.principalNip}`, 34, sigY + 27.5);

    doc.setFontSize(8.8);
    doc.text(`${meta.city}, ${meta.examDateFormatted}`, 208, sigY);
    doc.text('Guru Mata Pelajaran,', 208, sigY + 4.5);
    doc.setFont('helvetica', 'bold');
    doc.text(meta.teacherName, 208, sigY + 23);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`NIP/NBM. ${meta.teacherNip}`, 208, sigY + 27.5);
  };

  // PAGE 1: 1_IDENTITAS
  drawBanner(
    'APLIKASI ANALISIS BUTIR SOAL, REMEDIAL & PENGAYAAN',
    'KURIKULUM MERDEKA — PENDEKATAN PEMBELAJARAN MENDALAM (2026/2027)',
    '1_IDENTITAS'
  );

  autoTable(doc, {
    startY: 31,
    head: [['A. IDENTITAS & PENGATURAN', 'NILAI / KETERANGAN']],
    body: [
      ['Nama Satuan Pendidikan', meta.schoolName],
      ['Mata Pelajaran', meta.subject],
      ['Kelas / Fase', meta.classAndFase],
      ['Semester / Tahun Pelajaran', meta.semesterAndYear],
      ['Jenis Asesmen', meta.assessmentType],
      ['Tanggal Pelaksanaan', meta.examDateFormatted],
      ['Nama Guru Mata Pelajaran', meta.teacherName],
      ['NIP / NBM Guru', meta.teacherNip],
      ['Nama Kepala Sekolah', meta.principalName],
      ['NIP / NBM Kepala Sekolah', meta.principalNip],
      ['KKTP (Batas Minimal Tuntas)', String(meta.kktp)],
      ['Batas Minimal Pengayaan', String(meta.enrichmentThreshold)],
    ],
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 2.2 },
    headStyles: { fillColor: [226, 232, 240], textColor: navyRgb, fontStyle: 'bold' },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 62, fillColor: [248, 250, 252] },
      1: { cellWidth: 100, fillColor: [254, 249, 195] },
    },
    margin: { left: marginX },
    tableWidth: 162,
  });

  autoTable(doc, {
    startY: 31,
    head: [['B. RINGKASAN HASIL KELAS (OTOMATIS)', 'NILAI']],
    body: [
      ['Jumlah Soal PG Aktif', String(summary.activeQuestionCount)],
      ['Jumlah Peserta Didik Terisi', String(summary.studentCount)],
      ['Rata-Rata Nilai Kelas', summary.averageScore.toFixed(1)],
      ['Nilai Tertinggi', summary.highestScore.toFixed(1)],
      ['Nilai Terendah', summary.lowestScore.toFixed(1)],
      ['Jumlah Siswa TUNTAS', String(summary.tuntasCount)],
      ['Jumlah Siswa REMEDIAL', String(summary.remedialCount)],
      ['Jumlah Siswa PENGAYAAN', String(summary.pengayaanCount)],
      ['Persentase Ketuntasan Klasikal', `${summary.classicalMasteryRate.toFixed(1)}%`],
    ],
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 2.2 },
    headStyles: { fillColor: [226, 232, 240], textColor: navyRgb, fontStyle: 'bold' },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 74, fillColor: [248, 250, 252] },
      1: { halign: 'center', fontStyle: 'bold', cellWidth: 28 },
    },
    margin: { left: marginX + 170 },
    tableWidth: 102,
  });

  autoTable(doc, {
    startY: 130,
    head: [['C. PETUNJUK SINGKAT PENGGUNAAN']],
    body: [
      [
        '1. Sesuaikan kolom identitas, KKTP, dan Batas Minimal Pengayaan.\n' +
          '2. Halaman 2_ANALISIS_PG menyajikan matriks jawaban peserta didik, indeks kesukaran (P = B/JS), dan rekomendasi butir soal.\n' +
          '3. Halaman 3_PROGRAM_REMEDIAL memuat peserta didik di bawah KKTP dengan Nilai Akhir = MAX(Nilai Awal, Nilai Remedial).\n' +
          `4. Halaman 4_PROGRAM_PENGAYAAN memuat peserta didik dengan nilai >= ${meta.enrichmentThreshold}.`,
      ],
    ],
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: [226, 232, 240], textColor: navyRgb, fontStyle: 'bold' },
    margin: { left: marginX, right: marginX },
  });

  // PAGE 2+: 2_ANALISIS_PG (chunk questions at max 20 per page so text never garbles)
  const qChunkSize = 20;
  for (let startQ = 0; startQ < Math.max(1, itemSummaries.length); startQ += qChunkSize) {
    doc.addPage();
    const sliceItems = itemSummaries.slice(startQ, startQ + qChunkSize);
    drawBanner(
      'ANALISIS BUTIR SOAL PILIHAN GANDA & KETUNTASAN BELAJAR (KURIKULUM MERDEKA 2026/2027)',
      '',
      sliceItems.length < itemSummaries.length
        ? `2_ANALISIS_PG (Soal ${startQ + 1}–${startQ + sliceItems.length})`
        : '2_ANALISIS_PG'
    );

    doc.setFontSize(7.8);
    doc.setFont('helvetica', 'bold');
    doc.text(
      `Satuan Pendidikan: ${meta.schoolName}   |   Mata Pelajaran: ${meta.subject}   |   Kelas / Fase: ${meta.classAndFase}`,
      marginX,
      26
    );
    doc.text(
      `Jenis Asesmen: ${meta.assessmentType}   |   Semester / TP: ${meta.semesterAndYear}   |   KKTP: ${meta.kktp} | Pengayaan >= ${meta.enrichmentThreshold}`,
      marginX,
      30.5
    );

    const headRow = [
      'No',
      'Nama Peserta Didik',
      ...sliceItems.map((it) => it.displayNumber),
      'Bnr',
      'Slh',
      'Nilai',
      'Status KKTP',
      'Tindak Lanjut',
    ];

    const bodyRows: Array<Array<string | number>> = [
      [
        '',
        'KUNCI JAWABAN',
        ...sliceItems.map((it) => it.keyDisplay),
        summary.activeQuestionCount,
        '-',
        100,
        `KKTP: ${meta.kktp}`,
        'Otomatis',
      ],
      ...matrixRows.map((row) => [
        row.no,
        row.studentName,
        ...row.answersDisplay.slice(startQ, startQ + qChunkSize),
        row.correctCount,
        row.wrongCount,
        row.score,
        row.statusKktp,
        row.followUp,
      ]),
      ['', 'Jml Benar', ...sliceItems.map((it) => it.correctCount), 'Rata-Rata', '', '', '', summary.averageScore.toFixed(1)],
      ['', 'Jml Salah', ...sliceItems.map((it) => it.wrongCount), 'Tertinggi', '', '', '', summary.highestScore.toFixed(1)],
      ['', 'Indeks P (B/JS)', ...sliceItems.map((it) => it.difficultyIndex.toFixed(2)), 'Terendah', '', '', '', summary.lowestScore.toFixed(1)],
      ['', 'Kategori', ...sliceItems.map((it) => it.category), 'Tuntas', '', '', '', summary.tuntasCount],
      ['', '% Benar', ...sliceItems.map((it) => `${it.percentCorrect}%`), 'Remedial', '', '', '', summary.remedialCount],
      [
        '',
        'Rekomendasi',
        ...sliceItems.map((it) =>
          it.recommendation === 'Dipakai'
            ? 'Dipakai'
            : it.recommendation === 'Revisi (Mudah)'
              ? 'Rev(M)'
              : 'Rev(S)'
        ),
        'Klasikal',
        '',
        '',
        '',
        `${summary.classicalMasteryRate.toFixed(1)}%`,
      ],
    ];

    autoTable(doc, {
      startY: 33.5,
      head: [headRow],
      body: bodyRows,
      theme: 'grid',
      styles: { fontSize: 6.2, cellPadding: 1.1, halign: 'center', valign: 'middle' },
      headStyles: { fillColor: navyRgb, textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 7 },
        1: { halign: 'left', cellWidth: 38 },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.row.index === 0) {
          data.cell.styles.fillColor = [254, 249, 195];
          data.cell.styles.fontStyle = 'bold';
        }
        const statusColIdx = 2 + sliceItems.length + 3;
        const followColIdx = 2 + sliceItems.length + 4;
        if (data.section === 'body' && data.row.index > 0 && data.row.index <= matrixRows.length) {
          if (data.column.index === statusColIdx) {
            const pass = String(data.cell.raw) === 'TUNTAS';
            data.cell.styles.fillColor = pass ? [220, 252, 231] : [254, 226, 226];
            data.cell.styles.textColor = pass ? [22, 101, 52] : [153, 27, 27];
            data.cell.styles.fontStyle = 'bold';
          }
          if (data.column.index === followColIdx) {
            const raw = String(data.cell.raw);
            data.cell.styles.fillColor =
              raw === 'PENGAYAAN' ? [224, 242, 254] : raw === 'TUNTAS' ? [220, 252, 231] : [254, 226, 226];
            data.cell.styles.textColor =
              raw === 'PENGAYAAN' ? [7, 89, 133] : raw === 'TUNTAS' ? [22, 101, 52] : [153, 27, 27];
            data.cell.styles.fontStyle = 'bold';
          }
        }
        if (data.section === 'body' && data.row.index > matrixRows.length) {
          data.cell.styles.fillColor = [241, 245, 249];
          data.cell.styles.fontStyle = 'bold';
        }
      },
      margin: { left: marginX, right: marginX, bottom: 12 },
    });
  }

  // PAGE 3: 3_PROGRAM_REMEDIAL
  doc.addPage();
  drawBanner(
    'PROGRAM & DAFTAR PELAKSANAAN REMEDIAL (OTOMATIS DARI ANALISIS SOAL)',
    '',
    '3_PROGRAM_REMEDIAL'
  );
  doc.setFontSize(8.2);
  doc.setFont('helvetica', 'bold');
  doc.text(`Satuan Pendidikan: ${meta.schoolName}`, marginX, 27);
  doc.text(`Mata Pelajaran: ${meta.subject}`, 165, 27);
  doc.text(`Kelas / Fase: ${meta.classAndFase}   |   KKTP: ${meta.kktp}`, marginX, 32);
  doc.text(`Jenis Asesmen: ${meta.assessmentType}`, 165, 32);

  const remBody = Array.from({ length: Math.max(remedialRows.length, 15) }, (_, i) => {
    const r = remedialRows[i];
    return [
      i + 1,
      r?.studentName ?? '',
      r?.initialScore ?? '',
      r ? r.remedialTopics || r.autoSuggestedTopics : '',
      r?.remedialMethod ?? '',
      r?.remedialScore ?? '',
      r?.finalScore ?? '',
      r?.status ?? '',
    ];
  });

  autoTable(doc, {
    startY: 36,
    head: [[
      'No',
      'Nama Peserta Didik (Otomatis)',
      'Nilai Awal',
      'TP / Materi yang Belum Dikuasai',
      'Bentuk Pembelajaran Remedial',
      'Nilai Remedial',
      'Nilai Akhir',
      'Keterangan (Otomatis)',
    ]],
    body: remBody,
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 1.9, valign: 'middle' },
    headStyles: { fillColor: navyRgb, textColor: 255, halign: 'center', fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { cellWidth: 50 },
      2: { halign: 'center', cellWidth: 18 },
      3: { cellWidth: 66, fillColor: [254, 249, 195] },
      4: { cellWidth: 50, fillColor: [254, 249, 195] },
      5: { halign: 'center', cellWidth: 22, fillColor: [254, 249, 195] },
      6: { halign: 'center', cellWidth: 22, fontStyle: 'bold' },
      7: { halign: 'center', cellWidth: 35, fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 7 && data.cell.raw) {
        const pass = String(data.cell.raw) === 'TUNTAS';
        data.cell.styles.fillColor = pass ? [220, 252, 231] : [254, 226, 226];
        data.cell.styles.textColor = pass ? [22, 101, 52] : [153, 27, 27];
      }
    },
    margin: { left: marginX, right: marginX },
  });

  const remEndY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 120) + 5;
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(71, 85, 105);
  doc.text(
    '*Catatan: Kolom berwarna kuning diisi guru setelah remedial. Nilai Akhir mengambil nilai terbaik (MAX) antara Nilai Awal dan Nilai Remedial.',
    marginX,
    remEndY
  );
  doc.setTextColor(15, 23, 42);
  drawKurmerSig(remEndY + 9);

  // PAGE 4: 4_PROGRAM_PENGAYAAN
  doc.addPage();
  drawBanner(
    'PROGRAM & DAFTAR PELAKSANAAN PENGAYAAN (OTOMATIS DARI ANALISIS SOAL)',
    '',
    '4_PROGRAM_PENGAYAAN'
  );
  doc.setFontSize(8.2);
  doc.setFont('helvetica', 'bold');
  doc.text(`Satuan Pendidikan: ${meta.schoolName}`, marginX, 27);
  doc.text(`Mata Pelajaran: ${meta.subject}`, 165, 27);
  doc.text(
    `Kelas / Fase: ${meta.classAndFase}   |   Batas Pengayaan >= ${meta.enrichmentThreshold}`,
    marginX,
    32
  );
  doc.text(`Jenis Asesmen: ${meta.assessmentType}`, 165, 32);

  const enrBody = Array.from({ length: Math.max(enrichmentRows.length, 15) }, (_, i) => {
    const r = enrichmentRows[i];
    return [
      i + 1,
      r?.studentName ?? '',
      r?.assessmentScore ?? '',
      r?.enrichmentActivity ?? '',
      r?.enrichmentProduct ?? '',
      r?.enrichmentNotes ?? '',
    ];
  });

  autoTable(doc, {
    startY: 36,
    head: [[
      'No',
      'Nama Peserta Didik (Otomatis)',
      'Nilai Asesmen (Otomatis)',
      'Bentuk Kegiatan Pengayaan (Proyek / HOTS / Tutor Sebaya)',
      'Produk / Hasil Pengayaan',
      'Catatan / Apresiasi Guru',
    ]],
    body: enrBody,
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 1.9, valign: 'middle' },
    headStyles: { fillColor: navyRgb, textColor: 255, halign: 'center', fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { cellWidth: 55 },
      2: { halign: 'center', cellWidth: 28, fontStyle: 'bold' },
      3: { cellWidth: 70, fillColor: [254, 249, 195] },
      4: { cellWidth: 55, fillColor: [254, 249, 195] },
      5: { cellWidth: 55, fillColor: [254, 249, 195] },
    },
    margin: { left: marginX, right: marginX },
  });

  const enrEndY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 120) + 12;
  drawKurmerSig(enrEndY);

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`${p} / ${totalPages}`, pageW - marginX, 204, { align: 'right' });
  }

  return doc;
}

export function exportKurmerToPdf(bundle: KurmerReportBundle): void {
  const doc = buildKurmerPdfDocument(bundle);
  doc.save(`analisis-kurmer-2026-${safeSlug(bundle.meta.assessmentType)}.pdf`);
}

export async function buildAnalysisExcelWorkbook(
  input: AnalysisChartsPdfInput
): Promise<ExcelJS.Workbook> {
  const {
    template,
    summary,
    itemAnalysis,
    gradedSubmissions = [],
    schoolIdentity = DEFAULT_SCHOOL_IDENTITY,
  } = input;

  const bundle = buildKurmerReportBundle({
    gradedSubmissions,
    template,
    schoolIdentity,
  });

  // Fallback for legacy callers that pass summary & itemAnalysis without gradedSubmissions
  if (bundle.matrixRows.length === 0 && summary.totalStudents > 0) {
    bundle.summary.studentCount = summary.totalStudents;
    bundle.summary.averageScore = Math.round(summary.finalMean * 10) / 10;
    bundle.summary.highestScore = summary.finalMax;
    bundle.summary.lowestScore = summary.finalMin;
    bundle.summary.tuntasCount = summary.finalPassCount;
    bundle.summary.remedialCount = Math.max(0, summary.totalStudents - summary.finalPassCount);
    bundle.summary.classicalMasteryRate = summary.finalPassRate;
    bundle.itemSummaries = itemAnalysis.map((it, idx) => {
      const q = template.questions[it.questionNumber - 1];
      const p = Math.round(it.difficultyIndex * 100) / 100;
      const { category, recommendation } = classifyKurmerItemP(p);
      return {
        questionNumber: it.questionNumber,
        displayNumber: q ? getQuestionDisplayLabel(q, idx) : String(it.questionNumber),
        keyDisplay: q ? formatQuestionKeyDisplay(q) : it.correctOption,
        topic: it.topic,
        correctCount: it.correctCount,
        wrongCount: Math.max(0, it.totalResponses - it.correctCount),
        totalResponses: it.totalResponses,
        difficultyIndex: p,
        category,
        percentCorrect: Math.round(p * 100),
        recommendation,
      };
    });
  }

  return buildKurmerExcelWorkbook(bundle);
}

export async function exportAnalysisToExcel(input: AnalysisChartsPdfInput): Promise<void> {
  const workbook = await buildAnalysisExcelWorkbook(input);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `laporan-analisis-kurmer-2026-${safeSlug(input.template.name)}.xlsx`);
}

export function exportTemplateToPdf(template: LjkTemplate): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;

  // Draw 4 corner fiducial black squares matching FIDUCIAL_NORM
  const tl = { x: pageW * FIDUCIAL_NORM.tl.x, y: pageH * FIDUCIAL_NORM.tl.y };
  const tr = { x: pageW * FIDUCIAL_NORM.tr.x, y: pageH * FIDUCIAL_NORM.tr.y };
  const bl = { x: pageW * FIDUCIAL_NORM.bl.x, y: pageH * FIDUCIAL_NORM.bl.y };
  const br = { x: pageW * FIDUCIAL_NORM.br.x, y: pageH * FIDUCIAL_NORM.br.y };
  const mSize = Math.min(pageW, pageH) * FIDUCIAL_NORM.markerSize;

  doc.setFillColor(15, 23, 42);
  for (const pt of [tl, tr, bl, br]) {
    doc.rect(pt.x - mSize / 2, pt.y - mSize / 2, mSize, mSize, 'F');
  }

  const quadW = tr.x - tl.x;
  const quadH = bl.y - tl.y;
  const mapPt = (u: number, v: number) => ({
    x: tl.x + quadW * u,
    y: tl.y + quadH * v,
  });

  const isAsas = template.layoutPreset === 'mojokerto_asas';

  if (isAsas) {
    const rectUV = (u0: number, v0: number, u1: number, v1: number, fillBlue = false) => {
      const p0 = mapPt(u0, v0);
      const p1 = mapPt(u1, v1);
      doc.setDrawColor(29, 78, 216);
      doc.setLineWidth(0.35);
      if (fillBlue) {
        doc.setFillColor(29, 78, 216);
        doc.rect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y, 'FD');
      } else {
        doc.rect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
      }
    };

    rectUV(0.02, 0.01, 0.53, 0.19);
    rectUV(0.03, 0.022, 0.11, 0.095);
    const emb = mapPt(0.07, 0.058);
    doc.circle(emb.x, emb.y, pageW * 0.024, 'S');

    const instLines = (
      template.institutionHeader ||
      'PEMERINTAH KABUPATEN MOJOKERTO\nDINAS PENDIDIKAN\nSMP NEGERI KABUPATEN MOJOKERTO'
    ).split('\n');
    const subLines = (
      template.examSubtitle ||
      'ASESMEN SUMATIF AKHIR SEMESTER I\nTAHUN PELAJARAN 2025/2026'
    ).split('\n');

    doc.setTextColor(29, 78, 216);
    doc.setFontSize(7.5);
    instLines.slice(0, 3).forEach((line, i) => {
      const p = mapPt(0.32, 0.024 + i * 0.014);
      doc.text(line, p.x, p.y, { align: 'center' });
    });
    doc.setFontSize(8.2);
    subLines.slice(0, 2).forEach((line, i) => {
      const p = mapPt(0.32, 0.068 + i * 0.015);
      doc.text(line, p.x, p.y, { align: 'center' });
    });

    rectUV(0.02, 0.098, 0.53, 0.118, true);
    const ljP = mapPt(0.275, 0.11);
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8.5);
    doc.text('LEMBAR JAWABAN', ljP.x, ljP.y, { align: 'center' });

    doc.setTextColor(29, 78, 216);
    doc.setFontSize(6.5);
    const ccmP = mapPt(0.275, 0.132);
    doc.text('CONTOH CARA MENGHITAMKAN: BENAR [●]  |  Salah [✕]', ccmP.x, ccmP.y, { align: 'center' });

    rectUV(0.545, 0.01, 0.98, 0.19);
    const petP = mapPt(0.76, 0.026);
    doc.setFontSize(7);
    doc.text('PETUNJUK PENGISIAN', petP.x, petP.y, { align: 'center' });
    doc.setFontSize(5.8);
    [
      '1. Isilah hanya dengan Pensil 2B',
      '2. Hitamkan jawaban yang Anda anggap benar',
      '3. Tulislah Nama, Kelas & Sekolah di kolom',
      '4. Tulislah Nomor Peserta & Tanggal Ujian',
      '5. Hitamkan bulatan Mata Pelajaran sesuai',
      '6. Bubuhkan Tanda Tangan di kotak tersedia',
      '7. Hapus sebersih mungkin jika ada kesalahan',
      '8. Lembar Jawaban tidak boleh kotor/sobek',
    ].forEach((hLine, i) => {
      const pt = mapPt(0.558, 0.048 + i * 0.017);
      doc.text(hLine, pt.x, pt.y);
    });

    rectUV(0.02, 0.2, 0.33, 0.42);
    const npP = mapPt(0.175, 0.214);
    doc.setFontSize(6.5);
    doc.text('NOMOR PESERTA', npP.x, npP.y, { align: 'center' });
    [0.04, 0.065, 0.105, 0.13, 0.155, 0.195, 0.22, 0.245, 0.285].forEach((uCol) => {
      rectUV(uCol - 0.011, 0.224, uCol + 0.011, 0.244);
      for (let d = 0; d <= 9; d++) {
        const bp = mapPt(uCol, 0.258 + d * 0.016);
        doc.circle(bp.x, bp.y, 1.1, 'S');
        doc.setFontSize(4.8);
        doc.text(String(d), bp.x, bp.y + 0.5, { align: 'center' });
      }
    });

    rectUV(0.34, 0.2, 0.58, 0.28);
    doc.setFontSize(6.5);
    doc.text('NAMA PESERTA', mapPt(0.46, 0.214).x, mapPt(0.46, 0.214).y, { align: 'center' });
    rectUV(0.34, 0.29, 0.455, 0.35);
    rectUV(0.465, 0.29, 0.58, 0.35);
    doc.text('KELAS', mapPt(0.397, 0.303).x, mapPt(0.397, 0.303).y, { align: 'center' });
    doc.text('TANDA TANGAN', mapPt(0.522, 0.303).x, mapPt(0.522, 0.303).y, { align: 'center' });
    doc.setTextColor(15, 23, 42);
    doc.text(template.className, mapPt(0.397, 0.33).x, mapPt(0.397, 0.33).y, { align: 'center' });
    doc.setTextColor(29, 78, 216);
    rectUV(0.34, 0.36, 0.58, 0.42);
    doc.text('NAMA SEKOLAH', mapPt(0.46, 0.373).x, mapPt(0.46, 0.373).y, { align: 'center' });

    rectUV(0.59, 0.2, 0.74, 0.42);
    doc.text('TANGGAL UJIAN', mapPt(0.665, 0.214).x, mapPt(0.665, 0.214).y, { align: 'center' });
    [0.61, 0.632, 0.656, 0.678, 0.702, 0.724].forEach((uCol) => {
      rectUV(uCol - 0.009, 0.224, uCol + 0.009, 0.244);
      for (let d = 0; d <= 9; d++) {
        const bp = mapPt(uCol, 0.258 + d * 0.016);
        doc.circle(bp.x, bp.y, 1.05, 'S');
        doc.setFontSize(4.6);
        doc.text(String(d), bp.x, bp.y + 0.5, { align: 'center' });
      }
    });

    rectUV(0.75, 0.2, 0.98, 0.42);
    doc.setFontSize(6.2);
    doc.text('MATA PELAJARAN', mapPt(0.865, 0.214).x, mapPt(0.865, 0.214).y, { align: 'center' });
    ASAS_SUBJECT_LIST.forEach((subj, i) => {
      const vSubj = 0.236 + i * 0.0155;
      const bp = mapPt(0.77, vSubj);
      doc.circle(bp.x, bp.y, 1.1, 'S');
      const lp = mapPt(0.785, vSubj + 0.002);
      doc.setFontSize(5.4);
      doc.text(subj, lp.x, lp.y);
    });

    rectUV(0.02, 0.43, 0.98, 0.72);
    doc.setFontSize(8);
    doc.text('JAWABAN   (Hitamkan salah satu jawaban yang paling benar)', mapPt(0.5, 0.447).x, mapPt(0.5, 0.447).y, {
      align: 'center',
    });
    doc.setFontSize(9);
    doc.text('I.', mapPt(0.032, 0.489).x, mapPt(0.032, 0.489).y);
    doc.text('II.', mapPt(0.735, 0.489).x, mapPt(0.735, 0.489).y);
    doc.text('III.', mapPt(0.025, 0.744).x, mapPt(0.025, 0.744).y);
    doc.setDrawColor(96, 165, 250);
    doc.setLineWidth(0.25);
    for (let lineIdx = 0; lineIdx < 9; lineIdx++) {
      const vLine = 0.76 + lineIdx * 0.023;
      const pL = mapPt(0.025, vLine);
      const pR = mapPt(0.975, vLine);
      doc.line(pL.x, pL.y, pR.x, pR.y);
    }
  } else {
    // Header frame
    const hTL = mapPt(0.04, 0.02);
    const hBR = mapPt(0.96, 0.19);
    doc.setDrawColor(51, 65, 85);
    doc.setLineWidth(0.4);
    doc.rect(hTL.x, hTL.y, hBR.x - hTL.x, hBR.y - hTL.y);

    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text('LEMBAR JAWABAN KOMPUTER (LJK)', hTL.x + 4, hTL.y + 8);

    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `${template.name}  |  ${template.subject}  |  Paket ${template.packageCode}`,
      hTL.x + 4,
      hTL.y + 15
    );
    doc.text(
      'Nama Siswa: _____________________________    NIS: _______________',
      hTL.x + 4,
      hTL.y + 24
    );
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Kelas: ${template.className}  •  Tanggal: ${template.examDate}  •  Hitamkan bulatan penuh menggunakan pensil 2B/pulpen hitam`,
      hTL.x + 4,
      hTL.y + 32
    );
  }

  // Bubbles
  const slots = computeBubbleLayout(template);
  const refScale = Math.min(quadW, quadH);
  const seenQ = new Set<number>();

  for (const slot of slots) {
    if (!seenQ.has(slot.questionIndex)) {
      seenQ.add(slot.questionIndex);
      const offsetU = isAsas ? 0.042 : template.columns === 1 ? 0.13 : 0.15 / template.columns;
      const qNumU = Math.max(0.03, slot.u - offsetU);
      const qPos = mapPt(qNumU, slot.v);
      doc.setFontSize(isAsas ? 7 : 8.5);
      if (isAsas) doc.setTextColor(29, 78, 216);
      else doc.setTextColor(15, 23, 42);
      doc.text(
        isAsas ? `${slot.displayNumber}` : `${String(slot.displayNumber).padStart(2, '0')}.`,
        qPos.x,
        qPos.y + 0.8,
        { align: 'center' }
      );
    }

    const pt = mapPt(slot.u, slot.v);
    const r = Math.max(isAsas ? 1.4 : 1.8, slot.radiusNorm * refScale);
    if (isAsas) doc.setDrawColor(29, 78, 216);
    else doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.3);
    doc.circle(pt.x, pt.y, r, 'S');

    doc.setFontSize(Math.max(5.5, r * 2.2));
    if (isAsas) doc.setTextColor(29, 78, 216);
    else doc.setTextColor(71, 85, 105);
    doc.text(slot.displayOption || getOptionDisplayLabel(slot.option), pt.x, pt.y + r * 0.35, {
      align: 'center',
    });
  }

  doc.save(`template-ljk-${safeSlug(template.name)}.pdf`);
}

export interface Top10CertificatesPdfInput {
  topEntries: RankedStudentEntry[];
  template: LjkTemplate;
  katrolConfig: KatrolConfig;
  schoolIdentity?: SchoolIdentity;
  classFilterLabel?: string;
}

export function buildTop10CertificatesPdfDocument(
  input: Top10CertificatesPdfInput
): jsPDF {
  const {
    topEntries,
    template,
    katrolConfig,
    schoolIdentity = DEFAULT_SCHOOL_IDENTITY,
    classFilterLabel,
  } = input;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = 297;
  const pageH = 210;
  const centerX = pageW / 2;

  const entriesToRender = topEntries.filter((e) => e.rank <= 10);
  const formattedIssueDate = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const subjectName = template.subject || schoolIdentity.subject;

  const drawFrame = () => {
    // Subtle cream parchment background
    doc.setFillColor(255, 253, 247);
    doc.rect(0, 0, pageW, pageH, 'F');

    // Outer teal frame
    doc.setDrawColor(15, 118, 110);
    doc.setLineWidth(1.5);
    doc.rect(10, 10, pageW - 20, pageH - 20);

    // Inner gold frame
    doc.setDrawColor(180, 83, 9);
    doc.setLineWidth(0.55);
    doc.rect(13.5, 13.5, pageW - 27, pageH - 27);

    // Subtle corner geometric accents
    doc.setFillColor(15, 118, 110);
    const corners: Array<[number, number]> = [
      [10, 10],
      [pageW - 16, 10],
      [10, pageH - 16],
      [pageW - 16, pageH - 16],
    ];
    for (const [cx, cy] of corners) {
      doc.rect(cx, cy, 6, 6, 'F');
    }
    doc.setFillColor(217, 119, 6);
    const innerCorners: Array<[number, number]> = [
      [12.5, 12.5],
      [pageW - 15.5, 12.5],
      [12.5, pageH - 15.5],
      [pageW - 15.5, pageH - 15.5],
    ];
    for (const [cx, cy] of innerCorners) {
      doc.rect(cx, cy, 3, 3, 'F');
    }
  };

  if (entriesToRender.length === 0) {
    drawFrame();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(15, 118, 110);
    doc.text('SERTIFIKAT APRESIASI PERINGKAT 1–10', centerX, 88, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(71, 85, 105);
    doc.text(
      'Belum ada data siswa peringkat 1–10 yang tersedia untuk diekspor.',
      centerX,
      102,
      { align: 'center' }
    );
    return doc;
  }

  entriesToRender.forEach((entry, idx) => {
    if (idx > 0) {
      doc.addPage('a4', 'landscape');
    }

    const { rank, submission, isHighestScore } = entry;
    const isPodium = rank <= 3;

    drawFrame();

    // Institution Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(51, 65, 85);
    doc.text(schoolIdentity.schoolName.toUpperCase(), centerX, 26, {
      align: 'center',
      maxWidth: 220,
    });

    const scopeLabel = classFilterLabel
      ? `KELAS ${classFilterLabel.toUpperCase()} · ${subjectName.toUpperCase()}`
      : `${template.className.toUpperCase()} · ${subjectName.toUpperCase()}`;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(scopeLabel, centerX, 31.5, { align: 'center' });

    // Decorative top rule
    doc.setDrawColor(217, 119, 6);
    doc.setLineWidth(0.45);
    doc.line(74, 35, pageW - 74, 35);

    // Main Certificate Title
    doc.setFont('times', 'bold');
    doc.setFontSize(28);
    doc.setTextColor(15, 118, 110);
    doc.text('SERTIFIKAT APRESIASI', centerX, 49, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(180, 83, 9);
    doc.text('PENGHARGAAN PRESTASI AKADEMIK SISWA TERBAIK (TOP 10)', centerX, 56, {
      align: 'center',
    });

    // Rank Ribbon Badge
    const badgeW = isHighestScore ? 104 : 78;
    const badgeH = 10.5;
    const badgeX = centerX - badgeW / 2;
    const badgeY = 61.5;

    if (isPodium) {
      doc.setFillColor(254, 243, 199);
      doc.setDrawColor(217, 119, 6);
    } else {
      doc.setFillColor(240, 253, 250);
      doc.setDrawColor(15, 118, 110);
    }
    doc.setLineWidth(0.5);
    doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    if (isPodium) {
      doc.setTextColor(146, 64, 14);
    } else {
      doc.setTextColor(15, 118, 110);
    }
    const rankLabel = isHighestScore
      ? `PERINGKAT #${rank} · PERAIH NILAI TERTINGGI`
      : `PERINGKAT #${rank} TERBAIK`;
    doc.text(rankLabel, centerX, badgeY + 6.9, { align: 'center' });

    // Recipient Lead-in
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Diberikan dengan bangga kepada:', centerX, 82, { align: 'center' });

    // Student Name
    const nameFontSize = submission.studentName.length > 34 ? 19 : 23;
    doc.setFont('times', 'bold');
    doc.setFontSize(nameFontSize);
    doc.setTextColor(15, 23, 42);
    doc.text(submission.studentName, centerX, 94.5, {
      align: 'center',
      maxWidth: 235,
    });

    // Underline below student name
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.4);
    doc.line(68, 98.5, pageW - 68, 98.5);

    // Student IDs
    const studentMetaParts = [
      `NIS: ${submission.studentId || '-'}`,
      `Kelas: ${submission.className || template.className}`,
    ];
    if (submission.attendanceNumber) {
      studentMetaParts.push(`No. Absen: ${submission.attendanceNumber}`);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(51, 65, 85);
    doc.text(studentMetaParts.join('   •   '), centerX, 105.5, { align: 'center' });

    // Achievement Summary Box
    const boxX = 36;
    const boxW = pageW - 72;
    const boxY = 112;
    const boxH = 31;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.roundedRect(boxX, boxY, boxW, boxH, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Atas pencapaian prestasi akademik pada ${template.name} (${subjectName}) tanggal ${template.examDate}:`,
      centerX,
      boxY + 8,
      { align: 'center', maxWidth: boxW - 12 }
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 118, 110);
    doc.text(
      `Nilai Akhir: ${submission.finalScore}   |   Predikat: ${submission.predicate}   |   Benar: ${submission.correctCount}/${template.questionCount}`,
      centerX,
      boxY + 17.5,
      { align: 'center' }
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139);
    const scoreDetailNote = katrolConfig.enabled
      ? `Nilai Asli: ${submission.rawScore} · Penyesuaian: ${describeKatrol(katrolConfig)} · Status: ${submission.passedFinal ? 'Tuntas KKM' : 'Remedial'}`
      : `KKM: ${template.passingScore} · Status: ${submission.passedFinal ? 'Tuntas KKM' : 'Remedial'}`;
    doc.text(scoreDetailNote, centerX, boxY + 25, { align: 'center', maxWidth: boxW - 12 });

    // Center Emblem / Seal
    doc.setDrawColor(217, 119, 6);
    doc.setLineWidth(0.6);
    doc.circle(centerX, 169, 13.5, 'S');
    doc.setDrawColor(15, 118, 110);
    doc.setLineWidth(0.3);
    doc.circle(centerX, 169, 11.2, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(180, 83, 9);
    doc.text('TOP 10', centerX, 166.5, { align: 'center' });
    doc.setFontSize(11);
    doc.setTextColor(15, 118, 110);
    doc.text(`#${rank}`, centerX, 172.5, { align: 'center' });
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text('APRESIASI', centerX, 176.8, { align: 'center' });

    // Signature Blocks
    const leftSigX = 64;
    const rightSigX = pageW - 64;
    const sigTopY = 154;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text('Mengetahui,', leftSigX, sigTopY, { align: 'center' });
    doc.text('Kepala Sekolah', leftSigX, sigTopY + 5, { align: 'center' });

    doc.text(`Diterbitkan, ${formattedIssueDate}`, rightSigX, sigTopY, { align: 'center' });
    doc.text('Guru Mata Pelajaran', rightSigX, sigTopY + 5, { align: 'center' });

    // Signature Names
    const sigNameY = 180;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(schoolIdentity.principalName || '-', leftSigX, sigNameY, { align: 'center' });
    doc.text(schoolIdentity.teacherName || '-', rightSigX, sigNameY, { align: 'center' });

    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.3);
    doc.line(leftSigX - 28, sigNameY + 1.5, leftSigX + 28, sigNameY + 1.5);
    doc.line(rightSigX - 28, sigNameY + 1.5, rightSigX + 28, sigNameY + 1.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    if (schoolIdentity.principalNip) {
      doc.text(`NIP. ${schoolIdentity.principalNip}`, leftSigX, sigNameY + 5.8, {
        align: 'center',
      });
    }
    if (schoolIdentity.teacherNip) {
      doc.text(`NIP. ${schoolIdentity.teacherNip}`, rightSigX, sigNameY + 5.8, {
        align: 'center',
      });
    }
  });

  return doc;
}

export function exportTop10CertificatesToPdf(input: Top10CertificatesPdfInput): void {
  const doc = buildTop10CertificatesPdfDocument(input);
  doc.save(`sertifikat-apresiasi-top10-${safeSlug(input.template.name)}.pdf`);
}

export function exportRemedialScheduleIcs(
  sessions: RemedialCalendarSession[],
  template: LjkTemplate,
  schoolIdentity: SchoolIdentity = DEFAULT_SCHOOL_IDENTITY
): void {
  const ics = buildRemedialScheduleIcs(
    sessions,
    schoolIdentity.schoolName,
    schoolIdentity.teacherName
  );
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  triggerDownload(blob, `jadwal-remedial-${safeSlug(template.name)}.ics`);
}

export function buildRemedialSchedulePdfDocument(input: {
  sessions: RemedialCalendarSession[];
  template: LjkTemplate;
  schoolIdentity?: SchoolIdentity;
}): jsPDF {
  const { sessions, template, schoolIdentity = DEFAULT_SCHOOL_IDENTITY } = input;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 118, 110);
  doc.text(schoolIdentity.schoolName.toUpperCase(), 14, 16);

  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('JADWAL SESI REMEDIAL KELAS (OTOMATIS BERBASIS KKM)', 14, 24);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Ujian: ${template.name}  •  Mapel: ${template.subject || schoolIdentity.subject}  •  KKM: ${template.passingScore}`,
    14,
    30
  );

  const totalRemedial = sessions.reduce((acc, s) => acc + s.students.length, 0);
  doc.text(
    `Total Sesi Kelas: ${sessions.length} sesi  •  Total Siswa Belum Tuntas KKM: ${totalRemedial} siswa`,
    14,
    35.5
  );

  const rows = sessions.map((s, idx) => [
    String(idx + 1),
    s.date,
    `${s.startTime}–${s.endTime}`,
    s.className,
    s.room,
    `${s.students.length} siswa`,
    s.focusTopics.join(', ') || '-',
    s.students.map((st) => `${st.studentName} (${st.finalScore})`).join(', '),
  ]);

  autoTable(doc, {
    startY: 41,
    head: [['No', 'Tanggal', 'Waktu', 'Kelas', 'Ruang', 'Peserta', 'Fokus Materi', 'Daftar Siswa Remedial']],
    body: rows,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [15, 23, 42], valign: 'top' },
    headStyles: { fillColor: [15, 118, 110], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { cellWidth: 22 },
      2: { cellWidth: 22 },
      3: { cellWidth: 16 },
      4: { cellWidth: 20 },
      5: { halign: 'center', cellWidth: 16 },
      6: { cellWidth: 34 },
      7: { cellWidth: 43 },
    },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 120) + 12;
  const sigY = finalY > 252 ? (doc.addPage(), 25) : finalY;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text('Mengetahui,', 46, sigY, { align: 'center' });
  doc.text('Kepala Sekolah', 46, sigY + 4.5, { align: 'center' });
  doc.text('Guru Mata Pelajaran', 162, sigY + 4.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.text(schoolIdentity.principalName || '-', 46, sigY + 22, { align: 'center' });
  doc.text(schoolIdentity.teacherName || '-', 162, sigY + 22, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  if (schoolIdentity.principalNip) {
    doc.text(`NIP. ${schoolIdentity.principalNip}`, 46, sigY + 26.5, { align: 'center' });
  }
  if (schoolIdentity.teacherNip) {
    doc.text(`NIP. ${schoolIdentity.teacherNip}`, 162, sigY + 26.5, { align: 'center' });
  }

  return doc;
}

export function exportRemedialScheduleToPdf(input: {
  sessions: RemedialCalendarSession[];
  template: LjkTemplate;
  schoolIdentity?: SchoolIdentity;
}): void {
  const doc = buildRemedialSchedulePdfDocument(input);
  doc.save(`jadwal-remedial-${safeSlug(input.template.name)}.pdf`);
}
