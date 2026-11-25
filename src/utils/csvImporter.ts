import * as XLSX from 'xlsx';
import type { StudentSubmission } from '../types/ljk';
import { clampScore } from './scoring';

export interface CsvImportResult {
  submissions: StudentSubmission[];
  errors: string[];
  importedCount: number;
}

export function parseStudentCsv(
  csvText: string,
  templateId: string,
  defaultClassName: string,
  questionCount: number
): CsvImportResult {
  const errors: string[] = [];
  const submissions: StudentSubmission[] = [];

  try {
    const workbook = XLSX.read(csvText, { type: 'string' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return { submissions: [], errors: ['File CSV kosong atau tidak memiliki sheet yang valid.'], importedCount: 0 };
    }

    const worksheet = workbook.Sheets[firstSheetName];
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });

    if (rawRows.length === 0) {
      return { submissions: [], errors: ['Tidak ditemukan baris data di dalam file CSV.'], importedCount: 0 };
    }

    rawRows.forEach((row, idx) => {
      const rowNum = idx + 2; // 1-based index + header row
      // Normalize keys to lowercase string
      const normalizedRow: Record<string, string> = {};
      for (const [k, v] of Object.entries(row)) {
        const cleanKey = k.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
        normalizedRow[cleanKey] = String(v ?? '').trim();
      }

      // Extract fields with flexible aliases
      const name =
        normalizedRow['nama'] ||
        normalizedRow['nama_siswa'] ||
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

      const className =
        normalizedRow['kelas'] ||
        normalizedRow['class'] ||
        normalizedRow['rombel'] ||
        defaultClassName;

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
          // If input is <= questionCount, treat as correct count
          if (parsedNum <= questionCount && parsedNum >= 0 && !scoreInput.includes('.')) {
            rawScore = Math.round((parsedNum / questionCount) * 100);
          } else {
            rawScore = clampScore(parsedNum);
          }
        }
      }

      const correctCount = Math.round((rawScore / 100) * questionCount);
      const wrongCount = Math.max(0, questionCount - correctCount);

      const sub: StudentSubmission = {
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
        notes: 'Diimpor dari file CSV',
      };

      submissions.push(sub);
    });

    return {
      submissions,
      errors,
      importedCount: submissions.length,
    };
  } catch (err) {
    return {
      submissions: [],
      errors: [`Gagal memproses file CSV: ${err instanceof Error ? err.message : 'Format tidak dikenal'}`],
      importedCount: 0,
    };
  }
}

export function generateSampleCsvContent(): string {
  return `absen,nis,nama,kelas,nilai
01,241101,Alya Putri Ramadhani,XI IPA 1,95
02,241102,Bagas Pratama Wijaya,XI IPA 1,88
03,241103,Citra Dewi Lestari,XI IPA 1,72
04,241104,Dimas Aditya Saputra,XI IPA 1,65
05,241105,Eka Nurul Hidayah,XI IPA 1,80`;
}
