import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Printer,
  RotateCcw,
  ScanLine,
  Search,
  SlidersHorizontal,
  Trash2,
  Trophy,
  Upload,
  Sparkles,
  X,
  Send,
} from 'lucide-react';
import type {
  GradedSubmission,
  ItemAnalysisResult,
  KatrolConfig,
  KatrolMethod,
  LearningSummary,
  LjkTemplate,
  StudentSubmission,
} from '../types/ljk';
import { filterGradedSubmissions } from '../utils/scoring';
import { exportToDocx, exportToExcel, exportReportToPdf } from '../utils/exporters';
import { HelpTooltip } from './HelpTooltip';
import { StudentRankingPanel } from './StudentRankingPanel';
import { SmartAdjustmentModal } from './SmartAdjustmentModal';
import { CsvImportModal } from './CsvImportModal';
import { SendReportModal } from './SendReportModal';

interface RecapKatrolViewProps {
  template: LjkTemplate;
  submissions: StudentSubmission[];
  gradedSubmissions: GradedSubmission[];
  summary: LearningSummary;
  itemAnalysis: ItemAnalysisResult[];
  katrolConfig: KatrolConfig;
  markedTopScorerIds: string[];
  onChangeKatrol: (next: KatrolConfig) => void;
  onToggleMarkTopScorers: (topScorerIds: string[]) => void;
  onDeleteSubmission: (id: string) => void;
  onImportSubmissions: (submissions: StudentSubmission[]) => void;
  onGoToScanner: () => void;
}

const KATROL_METHOD_LABELS: Array<{ id: KatrolMethod; title: string; desc: string }> = [
  {
    id: 'linear_minmax',
    title: 'Linear Min–Max',
    desc: 'Memetakan nilai terendah dan tertinggi kelas ke rentang target baru secara proporsional.',
  },
  {
    id: 'fixed_boost',
    title: 'Tambah Poin Tetap',
    desc: 'Menambahkan sejumlah poin tetap (+Delta) kepada seluruh siswa (maksimal 100).',
  },
  {
    id: 'sqrt_curve',
    title: 'Kurva Pangkat / Akar',
    desc: 'Mengangkat nilai bawah lebih tinggi sambil menjaga peringkat nilai atas tetap wajar.',
  },
  {
    id: 'kkm_floor',
    title: 'Angkat Menuju KKM',
    desc: 'Mengangkat nilai siswa yang masih di bawah KKM menuju batas ketuntasan.',
  },
];

export const RecapKatrolView: React.FC<RecapKatrolViewProps> = ({
  template,
  submissions,
  gradedSubmissions,
  summary,
  itemAnalysis,
  katrolConfig,
  markedTopScorerIds,
  onChangeKatrol,
  onToggleMarkTopScorers,
  onDeleteSubmission,
  onImportSubmissions,
  onGoToScanner,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'passed' | 'remedial'>('all');
  const [exportingDocx, setExportingDocx] = useState(false);
  const [smartModalOpen, setSmartModalOpen] = useState(false);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [sendModalOpen, setSendModalOpen] = useState(false);

  const classes = useMemo(() => {
    const set = new Set<string>();
    for (const s of gradedSubmissions) {
      if (s.className) set.add(s.className);
    }
    return Array.from(set).sort();
  }, [gradedSubmissions]);

  const filtered = useMemo(
    () =>
      filterGradedSubmissions(gradedSubmissions, {
        searchQuery,
        classFilter,
        statusFilter,
      }),
    [gradedSubmissions, searchQuery, classFilter, statusFilter]
  );

  const hasActiveFilters =
    searchQuery.trim() !== '' || classFilter !== 'all' || statusFilter !== 'all';

  const handleResetFilters = () => {
    setSearchQuery('');
    setClassFilter('all');
    setStatusFilter('all');
  };

  const handleToggleKatrol = () => {
    const nextEnabled = !katrolConfig.enabled;
    onChangeKatrol({
      ...katrolConfig,
      enabled: nextEnabled,
      method: nextEnabled && katrolConfig.method === 'none' ? 'linear_minmax' : katrolConfig.method,
    });
  };

  const handleResetKatrol = () => {
    onChangeKatrol({
      ...katrolConfig,
      enabled: false,
    });
  };

  const handleExportDocx = async () => {
    setExportingDocx(true);
    try {
      await exportToDocx(filtered, template, katrolConfig, summary, itemAnalysis);
    } finally {
      setExportingDocx(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Export Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Rekap Hasil Nilai & Konversi Katrol
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {template.name} · {template.subject} · KKM{' '}
            <span className="font-mono tabular-nums font-semibold">{template.passingScore}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={() => setCsvModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            Impor CSV / Nilai
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => exportToExcel(filtered, template, katrolConfig, summary, itemAnalysis)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            Unduh Excel (.xlsx)
          </button>
          <button
            type="button"
            disabled={filtered.length === 0 || exportingDocx}
            onClick={handleExportDocx}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <FileText className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
            {exportingDocx ? 'Menyiapkan DOCX...' : 'Unduh Word (.docx)'}
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => exportReportToPdf(filtered, template, katrolConfig, summary, itemAnalysis)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <FileText className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
            Unduh PDF
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Cetak Rekap
          </button>
        </div>
      </div>

      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Peserta Terkoreksi</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {summary.totalStudents} <span className="text-sm font-normal text-slate-500">siswa</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {template.questionCount} butir soal
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Rata-rata Kelas</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {summary.finalMean}
            {katrolConfig.enabled && (
              <span className="ml-2 text-xs font-normal text-teal-700">
                (dari {summary.rawMean})
              </span>
            )}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Median {summary.finalMedian} · SD {summary.finalStdDev}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Ketuntasan Klasikal</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
            {summary.finalPassRate}%
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary.finalPassCount} dari {summary.totalStudents} tuntas (Asli: {summary.rawPassCount})
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Rentang Nilai Akhir</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {summary.finalMin} – {summary.finalMax}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Rentang Asli: {summary.rawMin} – {summary.rawMax}
          </div>
        </div>
      </div>

      {/* Cetak Laporan PDF Module Card */}
      <section
        aria-label="Modul Cetak Laporan PDF"
        className="rounded-xl border border-teal-200 bg-teal-50/60 p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between no-print"
      >
        <div className="flex items-start gap-3.5">
          <div className="rounded-xl bg-teal-700 p-2.5 text-white shrink-0">
            <Printer className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-base font-bold text-slate-900">
                Modul Cetak Laporan Rekap Nilai & Analisis (PDF)
              </h2>
              <span className="rounded-full bg-teal-200 px-2 py-0.5 text-[10px] font-bold text-teal-900">
                Resmi Kelas
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Unduh laporan rekapitulasi nilai lengkap per kelas beserta statistik rata-rata, ketuntasan klasikal, dan analisis psikometrik butir soal dalam format PDF siap cetak.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => setSendModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-teal-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-45 shadow-xs transition-all"
          >
            <Send className="h-4 w-4 text-teal-700" aria-hidden="true" />
            Kirim Laporan
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => exportReportToPdf(filtered, template, katrolConfig, summary, itemAnalysis)}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45 shadow-sm transition-all"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            Cetak Laporan PDF
          </button>
        </div>
      </section>

      {/* Interactive Katrol / Grade Conversion Control Deck */}
      <section
        aria-label="Panel Konversi dan Katrol Nilai"
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 no-print"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <SlidersHorizontal className="h-5 w-5 text-teal-700 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Konversi / Katrol Nilai Siswa
                </h2>
                <HelpTooltip
                  title="Cara Kerja Katrol Nilai"
                  content="Nilai asli siswa tetap tersimpan aman. Aktifkan katrol lalu pilih metode seperti Linear Min–Max atau gunakan Smart Adjustment berbasis regresi linear untuk menentukan parameter optimal secara otomatis."
                />
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                Sesuaikan skala nilai kelas secara proporsional tanpa mengubah skor mentah asli.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={submissions.length === 0}
              onClick={() => setSmartModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              Smart Adjustment (Regresi)
            </button>
            {katrolConfig.enabled && (
              <button
                type="button"
                onClick={handleResetKatrol}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset ke Nilai Asli
              </button>
            )}
            <button
              type="button"
              aria-pressed={katrolConfig.enabled}
              onClick={handleToggleKatrol}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                katrolConfig.enabled
                  ? 'bg-teal-700 text-white hover:bg-teal-800'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              {katrolConfig.enabled ? 'Katrol Nilai: AKTIF' : 'Aktifkan Katrol Nilai'}
            </button>
          </div>
        </div>

        {/* Katrol Method Selector & Parameters */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
          <div className="lg:col-span-7 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {KATROL_METHOD_LABELS.map((m) => {
              const selected = katrolConfig.method === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    onChangeKatrol({
                      ...katrolConfig,
                      enabled: true,
                      method: m.id,
                    })
                  }
                  className={`text-left rounded-lg border p-3 transition-colors ${
                    selected && katrolConfig.enabled
                      ? 'border-teal-600 bg-teal-50/60'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900">{m.title}</div>
                  <div className="mt-1 text-[11px] leading-relaxed text-slate-600">{m.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-5 rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
            {katrolConfig.method === 'linear_minmax' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="katrol-tmin" className="block text-xs font-medium text-slate-700 mb-1">
                    Target Nilai Minimum
                  </label>
                  <input
                    id="katrol-tmin"
                    type="number"
                    min={0}
                    max={99}
                    value={katrolConfig.targetMin}
                    onChange={(e) =>
                      onChangeKatrol({
                        ...katrolConfig,
                        enabled: true,
                        targetMin: Math.max(0, Math.min(99, Number(e.target.value) || 0)),
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-mono tabular-nums text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="katrol-tmax" className="block text-xs font-medium text-slate-700 mb-1">
                    Target Nilai Maksimum
                  </label>
                  <input
                    id="katrol-tmax"
                    type="number"
                    min={1}
                    max={100}
                    value={katrolConfig.targetMax}
                    onChange={(e) =>
                      onChangeKatrol({
                        ...katrolConfig,
                        enabled: true,
                        targetMax: Math.max(1, Math.min(100, Number(e.target.value) || 100)),
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-mono tabular-nums text-slate-900"
                  />
                </div>
              </div>
            )}

            {katrolConfig.method === 'fixed_boost' && (
              <div>
                <label htmlFor="katrol-delta" className="block text-xs font-medium text-slate-700 mb-1">
                  Tambahan Poin Tetap: <span className="font-mono font-bold">+{katrolConfig.fixedDelta} poin</span>
                </label>
                <input
                  id="katrol-delta"
                  type="range"
                  min={1}
                  max={40}
                  value={katrolConfig.fixedDelta}
                  onChange={(e) =>
                    onChangeKatrol({
                      ...katrolConfig,
                      enabled: true,
                      fixedDelta: Number(e.target.value),
                    })
                  }
                  className="w-full accent-teal-700"
                />
              </div>
            )}

            {katrolConfig.method === 'sqrt_curve' && (
              <div>
                <label htmlFor="katrol-exp" className="block text-xs font-medium text-slate-700 mb-1">
                  Eksponen Kurva: <span className="font-mono font-bold">{katrolConfig.curveExponent}</span>{' '}
                  <span className="text-slate-500">(0.50 = akar kuadrat)</span>
                </label>
                <input
                  id="katrol-exp"
                  type="range"
                  min={0.35}
                  max={0.95}
                  step={0.05}
                  value={katrolConfig.curveExponent}
                  onChange={(e) =>
                    onChangeKatrol({
                      ...katrolConfig,
                      enabled: true,
                      curveExponent: Number(e.target.value),
                    })
                  }
                  className="w-full accent-teal-700"
                />
              </div>
            )}

            {katrolConfig.method === 'kkm_floor' && (
              <div>
                <label htmlFor="katrol-kkm-ratio" className="block text-xs font-medium text-slate-700 mb-1">
                  Persentase Angkat Menuju KKM ({template.passingScore}):{' '}
                  <span className="font-mono font-bold">
                    {Math.round(katrolConfig.kkmFloorRatio * 100)}%
                  </span>
                </label>
                <input
                  id="katrol-kkm-ratio"
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={katrolConfig.kkmFloorRatio}
                  onChange={(e) =>
                    onChangeKatrol({
                      ...katrolConfig,
                      enabled: true,
                      kkmFloorRatio: Number(e.target.value),
                    })
                  }
                  className="w-full accent-teal-700"
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
              <label htmlFor="katrol-rounding" className="text-xs font-medium text-slate-700">
                Pembulatan Nilai Akhir
              </label>
              <select
                id="katrol-rounding"
                value={katrolConfig.rounding}
                onChange={(e) =>
                  onChangeKatrol({
                    ...katrolConfig,
                    rounding: e.target.value as KatrolConfig['rounding'],
                  })
                }
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
              >
                <option value="round">Bulatkan Terdekat</option>
                <option value="ceil">Bulatkan ke Atas</option>
                <option value="none">Desimal (2 digit)</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Search & Filter Toolbar */}
      <div className="space-y-2 no-print">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama siswa, no. absen, atau NIS..."
              aria-label="Cari nama siswa atau nomor absen"
              className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-9 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus kata kunci pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter kelas"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
            >
              <option value="all">Semua Kelas</option>
              {classes.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'passed', label: 'Tuntas' },
                  { id: 'remedial', label: 'Remedial' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {gradedSubmissions.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
            <span>
              Menampilkan <strong className="font-semibold text-slate-900">{filtered.length}</strong> dari{' '}
              <strong className="font-semibold text-slate-900">{gradedSubmissions.length}</strong> siswa
              {hasActiveFilters ? ' (terfilter)' : ''}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="font-medium text-teal-700 hover:text-teal-800 underline"
              >
                Reset Filter
              </button>
            )}
          </div>
        )}
      </div>

      {/* Student Ranking Module (Highest to Lowest) */}
      {submissions.length > 0 && (
        <StudentRankingPanel
          gradedSubmissions={filtered}
          markedTopScorerIds={markedTopScorerIds}
          onToggleMarkTopScorers={onToggleMarkTopScorers}
          katrolEnabled={katrolConfig.enabled}
        />
      )}

      {/* High-Density Student Grade Table or Empty State */}
      {submissions.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
          <ScanLine className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
          <h3 className="font-display text-base font-bold text-slate-900">
            Belum ada lembar jawaban terscan untuk template ini
          </h3>
          <p className="mx-auto max-w-md text-xs text-slate-600">
            Mulai scan menggunakan kamera, unggah foto LJK, jalankan simulasi, atau impor data dari file CSV untuk melihat rekapitulasi nilai otomatis.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onGoToScanner}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <ScanLine className="h-3.5 w-3.5" aria-hidden="true" />
              Buka Scanner LJK
            </button>
            <button
              type="button"
              onClick={() => setCsvModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              Impor Data CSV
            </button>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-3 text-center w-12">No</th>
                  <th className="py-2.5 px-3 text-center w-16">Absen</th>
                  <th className="py-2.5 px-3">NIS</th>
                  <th className="py-2.5 px-3">Nama Siswa</th>
                  <th className="py-2.5 px-3">Kelas</th>
                  <th className="py-2.5 px-3 text-right">B / S / K</th>
                  <th className="py-2.5 px-3 text-right">Nilai Asli</th>
                  <th className="py-2.5 px-3 text-right">Katrol</th>
                  <th className="py-2.5 px-3 text-right">Nilai Akhir</th>
                  <th className="py-2.5 px-3 text-center">Predikat</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-right no-print">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s, idx) => {
                  const isTopMarked = markedTopScorerIds.includes(s.id);
                  return (
                  <tr
                    key={s.id}
                    className={`transition-colors ${
                      isTopMarked ? 'bg-amber-50/70 hover:bg-amber-50' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-2.5 px-3 text-center font-mono text-xs text-slate-500 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono text-xs font-semibold text-slate-700 tabular-nums">
                      {s.attendanceNumber || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-700 tabular-nums">
                      {s.studentId}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <span>{s.studentName}</span>
                        {isTopMarked && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800">
                            <Trophy className="h-3 w-3 text-amber-600" aria-hidden="true" />
                            <span>Skor Tertinggi</span>
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                      {s.className}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-600">
                      <span className="text-emerald-700 font-semibold">{s.correctCount}</span> /{' '}
                      <span className="text-red-700">{s.wrongCount}</span> / {s.blankCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                      {s.rawScore}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                      {s.deltaScore > 0 ? (
                        <span className="text-teal-700 font-medium">+{s.deltaScore}</span>
                      ) : s.deltaScore < 0 ? (
                        <span className="text-red-700 font-medium">{s.deltaScore}</span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-sm font-bold tabular-nums text-slate-900">
                      {s.finalScore}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono text-xs font-bold text-slate-700">
                      {s.predicate}
                    </td>
                    <td className="py-2.5 px-3 text-center text-xs font-semibold whitespace-nowrap">
                      <span className={s.passedFinal ? 'text-emerald-700' : 'text-red-700'}>
                        {s.passedFinal ? 'Tuntas' : 'Remedial'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right no-print">
                      <button
                        type="button"
                        onClick={() => onDeleteSubmission(s.id)}
                        aria-label={`Hapus hasil ${s.studentName}`}
                        className="inline-flex items-center justify-center rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={12} className="py-8 text-center text-xs text-slate-500">
                      Tidak ada siswa yang cocok dengan filter pencarian saat ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Smart Adjustment Modal */}
      <SmartAdjustmentModal
        open={smartModalOpen}
        template={template}
        submissions={submissions}
        katrolConfig={katrolConfig}
        onApplySmartKatrol={(cfg) => {
          onChangeKatrol(cfg);
        }}
        onClose={() => setSmartModalOpen(false)}
      />

      {/* CSV Import Modal */}
      <CsvImportModal
        open={csvModalOpen}
        template={template}
        onImportSubmissions={onImportSubmissions}
        onClose={() => setCsvModalOpen(false)}
      />

      {/* Send Report Modal */}
      <SendReportModal
        open={sendModalOpen}
        onClose={() => setSendModalOpen(false)}
        graded={filtered}
        template={template}
        katrolConfig={katrolConfig}
        summary={summary}
      />
    </div>
  );
};
