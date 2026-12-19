import React, { useState } from 'react';
import { Upload, X, FileSpreadsheet, CheckCircle2, AlertCircle, Download } from 'lucide-react';
import type { LjkTemplate, StudentSubmission } from '../types/ljk';
import {
  parseStudentScoresBuffer,
  generateSampleCsvContent,
} from '../utils/csvImporter';

interface CsvImportModalProps {
  open: boolean;
  template: LjkTemplate;
  onImportSubmissions: (submissions: StudentSubmission[]) => void;
  onClose: () => void;
}

export const CsvImportModal: React.FC<CsvImportModalProps> = ({
  open,
  template,
  onImportSubmissions,
  onClose,
}) => {
  const [importResult, setImportResult] = useState<{
    importedCount: number;
    errors: string[];
    submissions: StudentSubmission[];
  } | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFileName(file.name);
    setErrorMessage(null);
    setImportResult(null);

    try {
      const buffer = await file.arrayBuffer();
      const result = parseStudentScoresBuffer(
        buffer,
        file.name,
        template.id,
        template.className,
        template.questionCount
      );
      setImportResult(result);
    } catch {
      setErrorMessage('Gagal membaca file yang dipilih. Pastikan format CSV atau Excel (.xlsx) valid.');
    }
    e.target.value = '';
  };

  const handleDownloadTemplate = () => {
    const csv = generateSampleCsvContent();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'template-impor-nilai-siswa.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleConfirmImport = () => {
    if (importResult && importResult.submissions.length > 0) {
      onImportSubmissions(importResult.submissions);
      setImportResult(null);
      setSelectedFileName(null);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs" onClick={onClose} />
      <div
        role="dialog"
        aria-labelledby="csv-modal-title"
        className="relative z-10 w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
              <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="csv-modal-title" className="font-display text-base font-bold text-slate-900">
                Impor Nilai Siswa dari CSV / Excel
              </h2>
              <p className="text-xs text-slate-600">
                Template: {template.name} ({template.subject})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div>
              <div className="text-xs font-semibold text-slate-800">Butuh format kolom standar?</div>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Unduh template CSV berisi kolom absen, NIS, nama, kelas, dan nilai.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              Unduh Template CSV
            </button>
          </div>

          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center space-y-3">
            <Upload className="mx-auto h-8 w-8 text-teal-700" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium text-slate-900">
                {selectedFileName ? `File terpilih: ${selectedFileName}` : 'Pilih file CSV atau Excel (.csv, .xlsx)'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Kolom dikenali otomatis: absen, nis/nisn, nama, kelas, nilai
              </p>
            </div>
            <label className="cursor-pointer inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Cari File CSV / Excel
              <input
                type="file"
                accept=".csv,.txt,.xlsx,.xls"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          {importResult && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                <span>Berhasil membaca {importResult.importedCount} data siswa dari file.</span>
              </div>
              {importResult.errors.length > 0 && (
                <div className="space-y-1 pt-1 text-amber-800 max-h-24 overflow-y-auto">
                  {importResult.errors.map((err, idx) => (
                    <div key={idx} className="text-[11px]">• {err}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={!importResult || importResult.importedCount === 0}
              onClick={handleConfirmImport}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45 shadow-sm"
            >
              Impor {importResult ? importResult.importedCount : 0} Siswa ke Rekap
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
