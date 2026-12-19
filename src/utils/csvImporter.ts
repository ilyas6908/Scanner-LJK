import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import type {
  RosterStudent,
  StudentSubmission,
} from '../types/ljk';
import { JUNIOR_HIGH_CLASS_OPTIONS } from '../data/seedData';
import { clampScore } from './scoring';

export interface CsvImportResult {
  submissions: StudentSubmission[];
  errors: string[];
  importedCount: number;
}

export interface RosterImportResult {
  students: RosterStudent[];
  errors: string[];
  importedCount: number;
}

export function normalizeClassName(raw: string, fallback = '7A'): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const cleaned = trimmed.replace(/^kelas\s+/i, '').trim();
  const jhsMatch = cleaned.match(/^([789])\s*[-_.\s]?\s*([a-hA-H])$/);
  if (jhsMatch) {
    return `${jhsMatch[1]}${jhsMatch[2].toUpperCase()}`;
  }
  return trimmed;
}

function readSpreadsheetRows(
  bufferOrText: ArrayBuffer | string,
  fileName = 'data.csv'
): { rows: Record<string, unknown>[]; error?: string } {
  const lower = fileName.toLowerCase();
  const isExcel = lower.endsWith('.xlsx') || lower.endsWith('.xls');

  let workbook: XLSX.WorkBook;
  if (typeof bufferOrText === 'string') {
    workbook = XLSX.read(bufferOrText, { type: 'string' });
  } else if (isExcel) {
    workbook = XLSX.read(new Uint8Array(bufferOrText), { type: 'array' });
  } else {
    const decoded = new TextDecoder('utf-8').decode(new Uint8Array(bufferOrText));
    workbook = XLSX.read(decoded, { type: 'string' });
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return { rows: [], error: 'File kosong atau tidak memiliki sheet yang valid.' };
  }

  const worksheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });
  if (rows.length === 0) {
    return { rows: [], error: 'Tidak ditemukan baris data di dalam file.' };
  }
  return { rows };
}

function normalizeRowKeys(row: Record<string, unknown>): Record<string, string> {
  const normalizedRow: Record<string, string> = {};
  for (const [k, v] of Object.entries(row)) {
    const cleanKey = k.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    normalizedRow[cleanKey] = String(v ?? '').trim();
  }
  return normalizedRow;
}

function parseRowsToSubmissions(
  rawRows: Record<string, unknown>[],
  templateId: string,
  defaultClassName: string,
  questionCount: number
): CsvImportResult {
  const errors: string[] = [];
  const submissions: StudentSubmission[] = [];

  rawRows.forEach((row, idx) => {
    const rowNum = idx + 2;
    const normalizedRow = normalizeRowKeys(row);

    const name =
      normalizedRow['nama'] ||
      normalizedRow['nama_siswa'] ||
      normalizedRow['nama_lengkap'] ||
      normalizedRow['name'] ||
      normalizedRow['student_name'] ||
      '';

    const nis =
      normalizedRow['nis'] ||
      normalizedRow['nisn'] ||
      normalizedRow['id'] ||
      normalizedRow['nomor_peserta'] ||
      `24${String(rowNum).padStart(4, '0')}`;

    const absen =
      normalizedRow['absen'] ||
      normalizedRow['no_absen'] ||
      normalizedRow['nomor_absen'] ||
      normalizedRow['no'] ||
      String(idx + 1);

    const className = normalizeClassName(
      normalizedRow['kelas'] ||
        normalizedRow['class'] ||
        normalizedRow['rombel'] ||
        defaultClassName,
      defaultClassName
    );

    const scoreInput =
      normalizedRow['nilai'] ||
      normalizedRow['score'] ||
      normalizedRow['nilai_akhir'] ||
      normalizedRow['raw_score'] ||
      normalizedRow['benar'] ||
      '';

    if (!name) {
      errors.push(`Baris ${rowNum}: Dilewati karena nama siswa kosong.`);
      return;
    }

    let rawScore = 75;
    if (scoreInput !== '') {
      const parsedNum = Number(scoreInput);
      if (Number.isFinite(parsedNum)) {
        if (parsedNum <= questionCount && parsedNum >= 0 && !scoreInput.includes('.')) {
          rawScore = Math.round((parsedNum / questionCount) * 100);
        } else {
          rawScore = clampScore(parsedNum);
        }
      }
    }

    const correctCount = Math.round((rawScore / 100) * questionCount);
    const wrongCount = Math.max(0, questionCount - correctCount);

    submissions.push({
      id: `csv-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      templateId,
      studentName: name,
      studentId: nis,
      attendanceNumber: absen,
      className,
      scannedAt: new Date().toISOString(),
      source: 'upload',
      answers: Array.from({ length: questionCount }, () => null),
      correctCount,
      wrongCount,
      blankCount: 0,
      multipleCount: 0,
      rawScore,
      confidenceScore: 98,
      notes: 'Diimpor dari file CSV/Excel',
    });
  });

  return {
    submissions,
    errors,
    importedCount: submissions.length,
  };
}

export function parseStudentCsv(
  csvText: string,
  templateId: string,
  defaultClassName: string,
  questionCount: number
): CsvImportResult {
  try {
    const { rows, error } = readSpreadsheetRows(csvText, 'data.csv');
    if (error) {
      return { submissions: [], errors: [error], importedCount: 0 };
    }
    return parseRowsToSubmissions(rows, templateId, defaultClassName, questionCount);
  } catch (err) {
    return {
      submissions: [],
      errors: [`Gagal memproses file CSV: ${err instanceof Error ? err.message : 'Format tidak dikenal'}`],
      importedCount: 0,
    };
  }
}

export function parseStudentScoresBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  templateId: string,
  defaultClassName: string,
  questionCount: number
): CsvImportResult {
  try {
    const { rows, error } = readSpreadsheetRows(buffer, fileName);
    if (error) {
      return { submissions: [], errors: [error], importedCount: 0 };
    }
    return parseRowsToSubmissions(rows, templateId, defaultClassName, questionCount);
  } catch (err) {
    return {
      submissions: [],
      errors: [`Gagal memproses file: ${err instanceof Error ? err.message : 'Format tidak dikenal'}`],
      importedCount: 0,
    };
  }
}

export function parseRosterSpreadsheet(
  bufferOrText: ArrayBuffer | string,
  fileName: string,
  defaultClassName = '7A'
): RosterImportResult {
  const errors: string[] = [];
  const students: RosterStudent[] = [];

  try {
    const { rows, error } = readSpreadsheetRows(bufferOrText, fileName);
    if (error) {
      return { students: [], errors: [error], importedCount: 0 };
    }

    const fallbackClass = normalizeClassName(defaultClassName, '7A');

    rows.forEach((row, idx) => {
      const rowNum = idx + 2;
      const normalizedRow = normalizeRowKeys(row);

      const name =
        normalizedRow['nama'] ||
        normalizedRow['nama_siswa'] ||
        normalizedRow['nama_lengkap'] ||
        normalizedRow['name'] ||
        normalizedRow['student_name'] ||
        normalizedRow['peserta'] ||
        '';

      const rawClass =
        normalizedRow['kelas'] ||
        normalizedRow['class'] ||
        normalizedRow['rombel'] ||
        normalizedRow['kelas_rombel'] ||
        fallbackClass;
      const className = normalizeClassName(rawClass, fallbackClass);

      const absen =
        normalizedRow['absen'] ||
        normalizedRow['no_absen'] ||
        normalizedRow['nomor_absen'] ||
        normalizedRow['no'] ||
        normalizedRow['urut'] ||
        String(idx + 1).padStart(2, '0');

      const nis =
        normalizedRow['nis'] ||
        normalizedRow['nisn'] ||
        normalizedRow['id'] ||
        normalizedRow['nomor_peserta'] ||
        normalizedRow['no_peserta'] ||
        `${className}-${String(idx + 1).padStart(3, '0')}`;

      if (!name) {
        errors.push(`Baris ${rowNum}: Dilewati karena kolom nama siswa kosong.`);
        return;
      }

      students.push({
        id: `ros-${className.toLowerCase().replace(/[^a-z0-9]/g, '')}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        studentName: name,
        studentId: nis,
        attendanceNumber: absen,
        className,
      });
    });

    return {
      students,
      errors,
      importedCount: students.length,
    };
  } catch (err) {
    return {
      students: [],
      errors: [`Gagal membaca file daftar siswa: ${err instanceof Error ? err.message : 'Format tidak dikenal'}`],
      importedCount: 0,
    };
  }
}

export function mergeRosterStudents(
  existing: RosterStudent[],
  incoming: RosterStudent[],
  mode: 'merge' | 'replace_classes' | 'replace_all'
): RosterStudent[] {
  if (mode === 'replace_all') {
    return incoming;
  }
  if (mode === 'replace_classes') {
    const incomingClasses = new Set(incoming.map((s) => s.className));
    const kept = existing.filter((s) => !incomingClasses.has(s.className));
    return [...kept, ...incoming];
  }
  // merge / upsert by (className + studentId) or (className + lowercased studentName)
  const next = [...existing];
  for (const item of incoming) {
    const matchIdx = next.findIndex(
      (ex) =>
        ex.className === item.className &&
        ((item.studentId && ex.studentId === item.studentId) ||
          ex.studentName.trim().toLowerCase() === item.studentName.trim().toLowerCase())
    );
    if (matchIdx >= 0) {
      next[matchIdx] = {
        ...next[matchIdx],
        studentName: item.studentName,
        studentId: item.studentId,
        attendanceNumber: item.attendanceNumber,
        className: item.className,
      };
    } else {
      next.push(item);
    }
  }
  return next;
}

export function generateRosterTemplateCsv(): string {
  return `absen,nis,nama,kelas
01,267101,Ahmad Fauzi Pratama,7A
02,267102,Alya Putri Ramadhani,7A
03,267103,Bagas Aditya Saputra,7A
01,267201,Fajar Rizky Nugroho,7B
02,267202,Gita Maharani Kusuma,7B
01,258101,Joko Susanto,8A
02,258102,Kartika Sari Putri,8A
01,249801,Rina Oktaviani,9H`;
}

export async function buildRosterTemplateWorkbook(): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'KoreksiLJK';
  workbook.created = new Date();

  const ws = workbook.addWorksheet('Daftar Siswa');
  ws.views = [{ showGridLines: true }];

  const headers = ['No Absen', 'NIS', 'Nama Siswa', 'Kelas'];
  const headerRow = ws.addRow(headers);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '0F766E' } };
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'CBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'CBD5E1' } },
      left: { style: 'thin', color: { argb: 'CBD5E1' } },
      right: { style: 'thin', color: { argb: 'CBD5E1' } },
    };
  });

  const sampleRows: Array<[string, string, string, string]> = [
    ['01', '267101', 'Ahmad Fauzi Pratama', '7A'],
    ['02', '267102', 'Alya Putri Ramadhani', '7A'],
    ['03', '267103', 'Bagas Aditya Saputra', '7A'],
    ['01', '267201', 'Fajar Rizky Nugroho', '7B'],
    ['02', '267202', 'Gita Maharani Kusuma', '7B'],
    ['01', '258101', 'Joko Susanto', '8A'],
    ['02', '258102', 'Kartika Sari Putri', '8A'],
    ['01', '249101', 'Naufal Rizky Ramadhan', '9A'],
    ['01', '249801', 'Rina Oktaviani', '9H'],
  ];

  sampleRows.forEach((vals, idx) => {
    const r = ws.addRow(vals);
    r.height = 20;
    r.eachCell((cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 10.5, color: { argb: '0F172A' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber === 3 ? 'left' : 'center',
      };
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F8FAFC' } };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'E2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'E2E8F0' } },
        left: { style: 'thin', color: { argb: 'E2E8F0' } },
        right: { style: 'thin', color: { argb: 'E2E8F0' } },
      };
    });
  });

  ws.columns = [
    { width: 14 },
    { width: 18 },
    { width: 34 },
    { width: 14 },
  ];

  // Sheet 2: Panduan & Kode Kelas 7A-9H
  const wsGuide = workbook.addWorksheet('Kode Kelas 7A-9H');
  wsGuide.addRow(['PANDUAN PENGISIAN TEMPLATE DAFTAR SISWA']).font = {
    name: 'Calibri',
    size: 12,
    bold: true,
    color: { argb: '0F766E' },
  };
  wsGuide.addRow(['1. Jangan mengubah nama kolom pada baris 1 sheet "Daftar Siswa" (No Absen, NIS, Nama Siswa, Kelas).']);
  wsGuide.addRow(['2. Isi kolom Kelas sesuai kode kelas 7A s.d. 9H agar otomatis sinkron dengan dropdown kelas di Scanner LJK.']);
  wsGuide.addRow(['3. Hapus baris contoh lalu isi seluruh data siswa kelas Anda, kemudian simpan sebagai .xlsx atau .csv.']);
  wsGuide.addRow([]);
  wsGuide.addRow(['Daftar Kode Kelas Tersedia (7A – 9H):']).font = { bold: true };
  JUNIOR_HIGH_CLASS_OPTIONS.forEach((cls) => {
    wsGuide.addRow([cls]);
  });
  wsGuide.getColumn(1).width = 75;

  return workbook;
}

export async function downloadRosterTemplateXlsx(): Promise<void> {
  const workbook = await buildRosterTemplateWorkbook();
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'template-daftar-siswa-7A-9H.xlsx';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function generateSampleCsvContent(): string {
  return `absen,nis,nama,kelas,nilai
01,241101,Alya Putri Ramadhani,7A,95
02,241102,Bagas Pratama Wijaya,7A,88
03,241103,Citra Dewi Lestari,7B,72
04,241104,Dimas Aditya Saputra,8A,65
05,241105,Eka Nurul Hidayah,9H,80`;
}

export async function buildRosterExportWorkbook(
  students: RosterStudent[]
): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'KoreksiLJK';
  workbook.created = new Date();

  const ws = workbook.addWorksheet('Daftar Siswa');
  ws.views = [{ showGridLines: true }];

  const headers = ['No', 'No Absen', 'NIS', 'Nama Siswa', 'Kelas'];
  const headerRow = ws.addRow(headers);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '0F766E' } };
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'CBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'CBD5E1' } },
      left: { style: 'thin', color: { argb: 'CBD5E1' } },
      right: { style: 'thin', color: { argb: 'CBD5E1' } },
    };
  });

  const sorted = [...students].sort((a, b) => {
    const clsCmp = a.className.localeCompare(b.className, 'id');
    if (clsCmp !== 0) return clsCmp;
    const na = Number(a.attendanceNumber);
    const nb = Number(b.attendanceNumber);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
    return a.studentName.localeCompare(b.studentName, 'id');
  });

  sorted.forEach((st, idx) => {
    const r = ws.addRow([
      idx + 1,
      st.attendanceNumber,
      st.studentId,
      st.studentName,
      st.className,
    ]);
    r.height = 20;
    r.eachCell((cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 10.5, color: { argb: '0F172A' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber === 4 ? 'left' : 'center',
      };
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F8FAFC' } };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'E2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'E2E8F0' } },
        left: { style: 'thin', color: { argb: 'E2E8F0' } },
        right: { style: 'thin', color: { argb: 'E2E8F0' } },
      };
    });
  });

  ws.columns = [
    { width: 8 },
    { width: 14 },
    { width: 18 },
    { width: 34 },
    { width: 12 },
  ];

  return workbook;
}

export async function downloadRosterExportXlsx(students: RosterStudent[]): Promise<void> {
  const workbook = await buildRosterExportWorkbook(students);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `daftar-siswa-nyata-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
