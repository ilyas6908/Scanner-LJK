import React, { useState } from 'react';
import { CheckCircle2, Download, RefreshCw, RotateCcw, Upload } from 'lucide-react';
import type { LjkTemplate, StudentSubmission } from '../types/ljk';
import { HelpTooltip } from './HelpTooltip';

interface BackupRoadmapViewProps {
  templates: LjkTemplate[];
  submissions: StudentSubmission[];
  onExportJson: () => void;
  onImportJsonFile: (file: File) => void;
  onRestoreDemoData: () => void;
  onClearSubmissions: () => void;
  restoreStatus: { type: 'success' | 'error'; message: string } | null;
}

const ROADMAP_RECOMMENDATIONS = [
  {
    index: '01. Pengenalan Identitas Siswa via OCR / QR Code',
    priority: 'Prioritas Tinggi',
    detail:
      'Tambahkan blok QR Code atau bulatan angka NIS otomatis pada template LJK agar saat kamera memindai selembar kertas, nama dan NIS siswa langsung terisi tanpa mengetik manual.',
  },
  {
    index: '02. Pemindaian Beruntun (Batch Scan Mode)',
    priority: 'Prioritas Tinggi',
    detail:
      'Tambahkan deteksi stabilitas frame otomatis (auto-shutter) di kamera sehingga guru cukup mengarahkan kertas satu per satu ke depan kamera dan sistem otomatis menyimpan dalam 1 detik.',
  },
  {
    index: '03. Pemrosesan OpenCV WebAssembly & Koreksi Perspektif Penuh',
    priority: 'Teknis Lanjutan',
    detail:
      'Untuk kondisi foto sangat miring (>15°) atau kertas agak terlipat, integrasikan transformasi homografi perspektif penuh (4-point perspective warp) serta deteksi pencahayaan adaptif.',
  },
  {
    index: '04. Sinkronisasi Cloud & Integrasi Dapodik / e-Rapor',
    priority: 'Ekosistem Sekolah',
    detail:
      'Hubungkan penyimpanan lokal ke database sekolah atau Google Sheets/Drive dengan akun guru agar rekap nilai langsung sinkron dengan format impor e-Rapor Kurikulum Merdeka.',
  },
  {
    index: '05. Bank Soal Remedial & Umpan Balik Siswa Otomatis',
    priority: 'Pedagogis',
    detail:
      'Manfaatkan hasil analisis per Topik/KD di aplikasi untuk menghasilkan lembar latihan remedial terpersonalisasi bagi siswa yang belum tuntas pada kompetensi tertentu.',
  },
  {
    index: '06. Mode Ujian Multi-Paket (Paket A, B, C, D) dalam Satu Kelas',
    priority: 'Keamanan Ujian',
    detail:
      'Tambahkan pembacaan bulatan Kode Paket pada header LJK sehingga guru dapat memindai lembar acak siswa dengan paket soal berbeda dalam satu sesi pemindaian.',
  },
];

export const BackupRoadmapView: React.FC<BackupRoadmapViewProps> = ({
  templates,
  submissions,
  onExportJson,
  onImportJsonFile,
  onRestoreDemoData,
  onClearSubmissions,
  restoreStatus,
}) => {
  const [confirmResetDemo, setConfirmResetDemo] = useState(false);
  const [confirmClearSubs, setConfirmClearSubs] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportJsonFile(file);
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Backup & Restore JSON serta Saran Pengembangan
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Amankan seluruh template LJK, kunci jawaban, hasil scan siswa, dan pengaturan katrol nilai dalam satu file JSON.
        </p>
      </div>

      {/* Backup & Restore Panel */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between border-b border-slate-100 pb-5">
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="font-display text-base font-bold text-slate-900">
                Cadangan & Pemulihan Data Lokal (JSON)
              </h2>
              <HelpTooltip
                title="Fungsi File Backup JSON"
                content="File JSON menyimpan salinan lengkap seluruh template ujian, kunci jawaban, skor siswa, dan setelan katrol sehingga aman dipindahkan ke komputer atau browser lain."
              />
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Data tersimpan otomatis di browser Anda:{' '}
              <strong className="font-mono tabular-nums text-slate-900">{templates.length} template</strong> ·{' '}
              <strong className="font-mono tabular-nums text-slate-900">{submissions.length} lembar jawaban</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onExportJson}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Backup Data (.json)
            </button>

            <label className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0">
              <Upload className="h-4 w-4 text-slate-700" aria-hidden="true" />
              Restore File (.json)
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {restoreStatus && (
          <div
            role={restoreStatus.type === 'error' ? 'alert' : 'status'}
            className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-xs font-medium ${
              restoreStatus.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{restoreStatus.message}</span>
          </div>
        )}

        {/* Maintenance & Reset Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-slate-500">
            Gunakan file backup JSON untuk memindahkan data antar perangkat atau mengarsipkan hasil ujian semester.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {!confirmResetDemo ? (
              <button
                type="button"
                onClick={() => setConfirmResetDemo(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Muat Ulang Data Contoh
              </button>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs">
                <span className="text-amber-900 font-medium">Timpa dengan data contoh?</span>
                <button
                  type="button"
                  onClick={() => {
                    onRestoreDemoData();
                    setConfirmResetDemo(false);
                  }}
                  className="font-semibold text-amber-900 underline"
                >
                  Ya, Muat
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetDemo(false)}
                  className="text-slate-600 underline"
                >
                  Batal
                </button>
              </div>
            )}

            {!confirmClearSubs ? (
              <button
                type="button"
                onClick={() => setConfirmClearSubs(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Kosongkan Hasil Scan
              </button>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs">
                <span className="text-red-900 font-medium">Hapus semua hasil scan?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearSubmissions();
                    setConfirmClearSubs(false);
                  }}
                  className="font-semibold text-red-700 underline"
                >
                  Ya, Kosongkan
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearSubs(false)}
                  className="text-slate-600 underline"
                >
                  Batal
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Suggestions for App Development */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Saran Pengembangan Aplikasi Selanjutnya
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            Rekomendasi teknis dan fungsional untuk meningkatkan keandalan koreksi LJK di lingkungan sekolah maupun perguruan tinggi.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {ROADMAP_RECOMMENDATIONS.map((item) => (
            <article
              key={item.index}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-2"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-slate-900">{item.index}</h3>
                <span className="text-[11px] font-medium text-teal-700 whitespace-nowrap shrink-0">
                  {item.priority}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600">{item.detail}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
};
