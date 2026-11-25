import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import type {
  GradedSubmission,
  ItemAnalysisResult,
  KatrolConfig,
  LearningSummary,
  LjkTemplate,
} from '../types/ljk';
import { computeBubbleLayout, FIDUCIAL_NORM } from './omrEngine';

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

export async function exportToExcel(
  graded: GradedSubmission[],
  template: LjkTemplate,
  katrolConfig: KatrolConfig,
  summary: LearningSummary,
  itemAnalysis: ItemAnalysisResult[]
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'KoreksiLJK - Ilyas Auliya Alqarany Spensago @2026';
  workbook.created = new Date();

  const headerBgColor = '0F766E'; // teal-700
  const headerFontColor = 'FFFFFF';
  const zebraBgColor = 'F8FAFC'; // slate-50
  const borderColor = 'CBD5E1'; // slate-300

  // -------------------------------------------------------------
  // Sheet 1: Rekap Nilai Siswa
  // -------------------------------------------------------------
  const wsRekap = workbook.addWorksheet('Rekap Nilai');
  wsRekap.views = [{ showGridLines: true }];

  wsRekap.mergeCells('A1:O1');
  const titleCell = wsRekap.getCell('A1');
  titleCell.value = `REKAP NILAI & ANALISIS UJIAN: ${template.name.toUpperCase()}`;
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: '0F766E' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  wsRekap.getRow(1).height = 30;

  wsRekap.mergeCells('A2:O2');
  const subtitleCell = wsRekap.getCell('A2');
  subtitleCell.value = `Mata Pelajaran: ${template.subject} | Kelas: ${template.className} | Tanggal: ${template.examDate} | KKM: ${template.passingScore} | Katrol: ${describeKatrol(katrolConfig)}`;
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
    'Predikat',
    'Status',
    'Sumber',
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
      s.predicate,
      s.passedFinal ? 'Tuntas' : 'Remedial',
      s.source === 'camera' ? 'Kamera OMR' : s.source === 'upload' ? 'Unggah Gambar' : s.source === 'simulation' ? 'Simulasi' : 'Manual',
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

      if ([1, 2, 6, 7, 8, 9, 10, 11, 12].includes(colNumber)) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if ([13, 14, 15].includes(colNumber)) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        if (colNumber === 14) {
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
    ['Nama Ujian', template.name],
    ['Mata Pelajaran', template.subject],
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
    const rowData = [
      item.questionNumber,
      item.correctOption,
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

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `rekap-analisis-${safeSlug(template.name)}.xlsx`);
}

export async function exportToDocx(
  graded: GradedSubmission[],
  template: LjkTemplate,
  katrolConfig: KatrolConfig,
  summary: LearningSummary,
  itemAnalysis: ItemAnalysisResult[]
): Promise<void> {
  const borderStyle = {
    style: BorderStyle.SINGLE,
    size: 1,
    color: 'CBD5E1',
  };
  const cellBorders = {
    top: borderStyle,
    bottom: borderStyle,
    left: borderStyle,
    right: borderStyle,
  };

  const makeCell = (text: string, bold = false, align: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT) =>
    new TableCell({
      borders: cellBorders,
      margins: { top: 80, bottom: 80, left: 100, right: 100 },
      children: [
        new Paragraph({
          alignment: align,
          children: [new TextRun({ text, bold, size: 19, font: 'Calibri' })],
        }),
      ],
    });

  const recapHeader = new TableRow({
    tableHeader: true,
    children: [
      makeCell('No', true, AlignmentType.CENTER),
      makeCell('Absen', true, AlignmentType.CENTER),
      makeCell('NIS', true),
      makeCell('Nama Siswa', true),
      makeCell('Kelas', true),
      makeCell('Benar', true, AlignmentType.RIGHT),
      makeCell('Nilai Asli', true, AlignmentType.RIGHT),
      makeCell('Nilai Akhir', true, AlignmentType.RIGHT),
      makeCell('Status', true, AlignmentType.CENTER),
    ],
  });

  const recapRows = graded.map(
    (s, idx) =>
      new TableRow({
        children: [
          makeCell(String(idx + 1), false, AlignmentType.CENTER),
          makeCell(s.attendanceNumber || '-', false, AlignmentType.CENTER),
          makeCell(s.studentId),
          makeCell(s.studentName),
          makeCell(s.className),
          makeCell(String(s.correctCount), false, AlignmentType.RIGHT),
          makeCell(String(s.rawScore), false, AlignmentType.RIGHT),
          makeCell(String(s.finalScore), true, AlignmentType.RIGHT),
          makeCell(s.passedFinal ? 'Tuntas' : 'Remedial', false, AlignmentType.CENTER),
        ],
      })
  );

  const itemHeader = new TableRow({
    tableHeader: true,
    children: [
      makeCell('No', true, AlignmentType.CENTER),
      makeCell('Kunci', true, AlignmentType.CENTER),
      makeCell('Topik / KD', true),
      makeCell('P (Kesukaran)', true, AlignmentType.RIGHT),
      makeCell('D (Pembeda)', true, AlignmentType.RIGHT),
      makeCell('Status Soal', true),
    ],
  });

  const itemRows = itemAnalysis.map(
    (it) =>
      new TableRow({
        children: [
          makeCell(String(it.questionNumber), false, AlignmentType.CENTER),
          makeCell(it.correctOption, true, AlignmentType.CENTER),
          makeCell(it.topic),
          makeCell(`${it.difficultyIndex.toFixed(2)} (${it.difficultyLabel})`, false, AlignmentType.RIGHT),
          makeCell(`${it.discriminationIndex.toFixed(2)} (${it.discriminationLabel})`, false, AlignmentType.RIGHT),
          makeCell(it.status),
        ],
      })
  );

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            children: [new TextRun({ text: `Laporan Hasil Koreksi LJK — ${template.name}`, bold: true })],
          }),
          new Paragraph({
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: `Mata Pelajaran: ${template.subject}  |  Kelas: ${template.className}  |  Paket: ${template.packageCode}  |  KKM: ${template.passingScore}`,
                size: 20,
                color: '475569',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 240 },
            children: [
              new TextRun({
                text: `Peserta: ${summary.totalStudents} siswa  |  Rata-rata Asli: ${summary.rawMean}  |  Rata-rata Akhir (${describeKatrol(katrolConfig)}): ${summary.finalMean}  |  Ketuntasan: ${summary.finalPassRate}%`,
                size: 20,
              }),
            ],
          }),
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 120, after: 120 },
            children: [new TextRun({ text: 'A. Rekapitulasi Nilai Siswa', bold: true })],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [recapHeader, ...recapRows],
          }),
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 320, after: 120 },
            children: [new TextRun({ text: 'B. Ringkasan Analisis Butir Soal', bold: true })],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [itemHeader, ...itemRows],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `laporan-${safeSlug(template.name)}.docx`);
}

export function exportReportToPdf(
  graded: GradedSubmission[],
  template: LjkTemplate,
  katrolConfig: KatrolConfig,
  summary: LearningSummary,
  itemAnalysis: ItemAnalysisResult[]
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(`Laporan Koreksi & Analisis LJK — ${template.name}`, 14, 16);

  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Mapel: ${template.subject}  |  Kelas: ${template.className}  |  Paket: ${template.packageCode}  |  KKM: ${template.passingScore}`,
    14,
    22
  );
  doc.text(
    `Katrol: ${describeKatrol(katrolConfig)}  |  Peserta: ${summary.totalStudents}  |  Rata-rata Akhir: ${summary.finalMean}  |  Ketuntasan: ${summary.finalPassRate}%`,
    14,
    27
  );

  autoTable(doc, {
    startY: 33,
    head: [['No', 'Absen', 'NIS', 'Nama Siswa', 'Kelas', 'Benar', 'Asli', 'Akhir', 'Status']],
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
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    headStyles: { fillColor: [15, 118, 110], textColor: 255 },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { halign: 'center', cellWidth: 12 },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right', fontStyle: 'bold' },
      8: { halign: 'center' },
    },
  });

  doc.addPage();
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('Analisis Butir Soal Klasik', 14, 16);

  autoTable(doc, {
    startY: 22,
    head: [['No', 'Kunci', 'Topik / KD', 'Benar', 'Kesukaran (P)', 'Daya Pembeda (D)', 'Status']],
    body: itemAnalysis.map((it) => [
      it.questionNumber,
      it.correctOption,
      it.topic,
      it.correctCount,
      `${it.difficultyIndex.toFixed(2)} (${it.difficultyLabel})`,
      `${it.discriminationIndex.toFixed(2)} (${it.discriminationLabel})`,
      it.status,
    ]),
    styles: { fontSize: 8.2, cellPadding: 2 },
    headStyles: { fillColor: [30, 41, 59], textColor: 255 },
  });

  doc.save(`laporan-${safeSlug(template.name)}.pdf`);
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

  // Bubbles
  const slots = computeBubbleLayout(template);
  const refScale = Math.min(quadW, quadH);
  const seenQ = new Set<number>();

  for (const slot of slots) {
    if (!seenQ.has(slot.questionIndex)) {
      seenQ.add(slot.questionIndex);
      const qNumU = Math.max(0.03, slot.u - (template.columns === 1 ? 0.13 : 0.15 / template.columns));
      const qPos = mapPt(qNumU, slot.v);
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`${String(slot.questionNumber).padStart(2, '0')}.`, qPos.x, qPos.y + 1, {
        align: 'center',
      });
    }

    const pt = mapPt(slot.u, slot.v);
    const r = Math.max(1.8, slot.radiusNorm * refScale);
    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.3);
    doc.circle(pt.x, pt.y, r, 'S');

    doc.setFontSize(Math.max(6.5, r * 2.2));
    doc.setTextColor(71, 85, 105);
    doc.text(slot.option, pt.x, pt.y + r * 0.35, { align: 'center' });
  }

  doc.save(`template-ljk-${safeSlug(template.name)}.pdf`);
}
