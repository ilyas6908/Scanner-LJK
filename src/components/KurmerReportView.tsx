import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpenCheck,
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  Info,
  Sparkles,
  Table2,
  UserCheck,
} from 'lucide-react';
import type {
  GradedSubmission,
  KurmerAssessmentMeta,
  KurmerReportBundle,
  LjkTemplate,
  SchoolIdentity,
  StudentSubmission,
} from '../types/ljk';
import { buildKurmerReportBundle } from '../utils/analytics';

type KurmerSheetTab = 'identitas' | 'analisis_pg' | 'remedial' | 'pengayaan';

const REMEDIAL_METHOD_OPTIONS = [
  'Bimbingan Perorangan',
  'Belajar Kelompok',
  'Tutor Sebaya',
  'Pembelajaran Ulang',
  'Penugasan Terstruktur',
];

const ENRICHMENT_ACTIVITY_OPTIONS = [
  'Proyek Mini / Kontekstual',
  'Latihan Soal HOTS / Penalaran',
  'Tutor Sebaya',
  'Studi Literatur / Riset Kecil',
  'Presentasi Karya',
];

export type FollowUpPatch = Partial<
  Pick<
    StudentSubmission,
    | 'remedialScore'
    | 'remedialTopics'
    | 'remedialMethod'
    | 'enrichmentActivity'
    | 'enrichmentProduct'
    | 'enrichmentNotes'
  >
>;

interface KurmerReportViewProps {
  template: LjkTemplate;
  gradedSubmissions: GradedSubmission[];
  schoolIdentity: SchoolIdentity;
  onUpdateTemplateKurmerMeta?: (patch: Partial<KurmerAssessmentMeta> & { passingScore?: number }) => void;
  onUpdateSubmissionFollowUp?: (submissionId: string, patch: FollowUpPatch) => void;
  onExportKurmerExcel?: (bundle: KurmerReportBundle) => Promise<void> | void;
  onExportKurmerPdf?: (bundle: KurmerReportBundle) => void;
}

export const KurmerReportView: React.FC<KurmerReportViewProps> = ({
  template,
  gradedSubmissions,
  schoolIdentity,
  onUpdateTemplateKurmerMeta,
  onUpdateSubmissionFollowUp,
  onExportKurmerExcel,
  onExportKurmerPdf,
}) => {
  const [activeSheet, setActiveSheet] = useState<KurmerSheetTab>('identitas');
  const [exportingExcel, setExportingExcel] = useState(false);

  const bundle = useMemo(
    () =>
      buildKurmerReportBundle({
        gradedSubmissions,
        template,
        schoolIdentity,
      }),
    [gradedSubmissions, template, schoolIdentity]
  );

  const { meta, summary, itemSummaries, matrixRows, remedialRows, enrichmentRows } = bundle;

  const handleExcelClick = async () => {
    if (!onExportKurmerExcel) return;
    setExportingExcel(true);
    try {
      await onExportKurmerExcel(bundle);
    } finally {
      setExportingExcel(false);
    }
  };

  const tabs: Array<{ id: KurmerSheetTab; label: string; count?: number; icon: React.ReactNode }> = [
    {
      id: 'identitas',
      label: '1_IDENTITAS',
      icon: <Info className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'analisis_pg',
      label: '2_ANALISIS_PG',
      count: summary.studentCount,
      icon: <Table2 className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'remedial',
      label: '3_PROGRAM_REMEDIAL',
      count: summary.remedialCount,
      icon: <BookOpenCheck className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'pengayaan',
      label: '4_PROGRAM_PENGAYAAN',
      count: summary.pengayaanCount,
      icon: <Award className="h-3.5 w-3.5" aria-hidden="true" />,
    },
  ];

  const renderSignatureBlock = () => (
    <div className="mt-6 grid grid-cols-1 gap-6 border-t border-slate-200 pt-5 text-xs text-slate-800 sm:grid-cols-2">
      <div className="sm:pl-8">
        <div>Mengetahui,</div>
        <div className="font-semibold">Kepala Sekolah,</div>
        <div className="mt-14 font-bold underline decoration-slate-400 underline-offset-2">
          {meta.principalName}
        </div>
        <div className="text-[11px] text-slate-600">NIP/NBM. {meta.principalNip || '-'}</div>
      </div>
      <div className="sm:text-left sm:pl-24">
        <div>
          {meta.city}, {meta.examDateFormatted}
        </div>
        <div className="font-semibold">Guru Mata Pelajaran,</div>
        <div className="mt-14 font-bold underline decoration-slate-400 underline-offset-2">
          {meta.teacherName}
        </div>
        <div className="text-[11px] text-slate-600">NIP/NBM. {meta.teacherNip || '-'}</div>
      </div>
    </div>
  );

  return (
    <section
      aria-label="Format Analisis Butir Soal, Remedial & Pengayaan Kurikulum Merdeka 2026"
      className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs"
    >
      {/* Navy Official Banner */}
      <div className="bg-[#1e3a5f] px-5 py-4 text-white flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-200">
            Format Resmi Kemendikdasmen · Kurikulum Merdeka (2026/2027)
          </div>
          <h2 className="font-display text-base sm:text-lg font-bold tracking-tight">
            Aplikasi Analisis Butir Soal, Remedial &amp; Pengayaan
          </h2>
          <p className="text-xs text-slate-200">
            Pendekatan Pembelajaran Mendalam · KKTP: <strong>{meta.kktp}</strong> · Pengayaan ≥{' '}
            <strong>{meta.enrichmentThreshold}</strong> · {meta.semesterAndYear}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          {onExportKurmerExcel && (
            <button
              type="button"
              disabled={summary.activeQuestionCount === 0 || exportingExcel}
              onClick={handleExcelClick}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-45 whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              {exportingExcel ? 'Menyiapkan...' : 'Excel 4 Sheet (.xlsx)'}
            </button>
          )}
          {onExportKurmerPdf && (
            <button
              type="button"
              disabled={summary.activeQuestionCount === 0}
              onClick={() => onExportKurmerPdf(bundle)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-xs font-semibold text-white hover:bg-white/25 border border-white/25 disabled:opacity-45 whitespace-nowrap"
            >
              <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
              PDF Kurmer 2026
            </button>
          )}
        </div>
      </div>

      {/* Sheet Switcher Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50 px-3 pt-2 no-print">
        {tabs.map((tab) => {
          const isActive = activeSheet === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSheet(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-t-lg px-3.5 py-2 text-xs font-semibold transition-colors border-t border-x ${
                isActive
                  ? 'bg-white text-[#1e3a5f] border-slate-200 -mb-px'
                  : 'bg-transparent text-slate-600 border-transparent hover:text-slate-900 hover:bg-slate-100/80'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                    isActive ? 'bg-[#1e3a5f]/10 text-[#1e3a5f]' : 'bg-slate-200/80 text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Sheet Content */}
      <div className="p-4 sm:p-5">
        {/* SHEET 1: 1_IDENTITAS */}
        {activeSheet === 'identitas' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left: A. Identitas & Pengaturan */}
              <div className="lg:col-span-7 overflow-hidden rounded-lg border border-slate-300">
                <div className="bg-slate-200/80 px-3 py-2 text-xs font-bold uppercase tracking-wide text-[#1e3a5f] border-b border-slate-300">
                  A. Identitas &amp; Pengaturan (Edit Kolom Berwarna Kuning)
                </div>
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-slate-200">
                    <tr>
                      <td className="w-2/5 bg-slate-50 px-3 py-2 font-semibold text-slate-700 border-r border-slate-200">
                        Nama Satuan Pendidikan
                      </td>
                      <td className="bg-yellow-50 px-3 py-1.5 font-medium text-slate-900">
                        {meta.schoolName}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700 border-r border-slate-200">
                        Mata Pelajaran
                      </td>
                      <td className="bg-yellow-50 px-3 py-1.5 font-medium text-slate-900">
                        {meta.subject}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700 border-r border-slate-200">
                        Kelas / Fase
                      </td>
                      <td className="bg-yellow-50 px-2 py-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-900 whitespace-nowrap">
                            {meta.classLabel} /
                          </span>
                          <select
                            aria-label="Pilih Fase Kurikulum Merdeka"
                            value={meta.fase}
                            onChange={(e) =>
                              onUpdateTemplateKurmerMeta?.({ fase: e.target.value })
                            }
                            disabled={!onUpdateTemplateKurmerMeta}
                            className="w-full rounded border border-amber-300 bg-yellow-100/80 px-2 py-1 text-xs font-semibold text-slate-900 focus:border-[#1e3a5f] focus:outline-none disabled:opacity-70"
                          >
                            {['Fase A', 'Fase B', 'Fase C', 'Fase D', 'Fase E', 'Fase F'].map(
                              (f) => (
                                <option key={f} value={f}>
                                  {f}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700 border-r border-slate-200">
                        Semester / Tahun Pelajaran
                      </td>
                      <td className="bg-yellow-50 px-2 py-1">
                        <div className="flex items-center gap-2">
                          <select
                            aria-label="Pilih Semester"
                            value={meta.semester}
                            onChange={(e) =>
                              onUpdateTemplateKurmerMeta?.({ semester: e.target.value })
                            }
                            disabled={!onUpdateTemplateKurmerMeta}
                            className="rounded border border-amber-300 bg-yellow-100/80 px-2 py-1 text-xs font-semibold text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                          >
                            <option value="Ganjil">Ganjil</option>
                            <option value="Genap">Genap</option>
                          </select>
                          <span className="text-slate-500">/</span>
                          <input
                            type="text"
                            aria-label="Tahun Pelajaran"
                            value={meta.academicYear}
                            onChange={(e) =>
                              onUpdateTemplateKurmerMeta?.({ academicYear: e.target.value })
                            }
                            disabled={!onUpdateTemplateKurmerMeta}
                            placeholder="2026-2027"
                            className="w-full rounded border border-amber-300 bg-yellow-100/80 px-2 py-1 text-xs font-semibold text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                          />
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700 border-r border-slate-200">
                        Jenis Asesmen
                      </td>
                      <td className="bg-yellow-50 px-2 py-1">
                        <input
                          type="text"
                          aria-label="Jenis Asesmen"
                          value={meta.assessmentType}
                          onChange={(e) =>
                            onUpdateTemplateKurmerMeta?.({ assessmentType: e.target.value })
                          }
                          disabled={!onUpdateTemplateKurmerMeta}
                          placeholder="Sumatif Akhir Semester (SAS) Ganjil"
                          className="w-full rounded border border-amber-300 bg-yellow-100/80 px-2 py-1 text-xs font-semibold text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                        />
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700 border-r border-slate-200">
                        Tanggal Pelaksanaan
                      </td>
                      <td className="bg-yellow-50 px-3 py-1.5 font-medium text-slate-900 flex items-center justify-between gap-2">
                        <span>{meta.examDateFormatted}</span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                          Kota:
                          <input
                            type="text"
                            aria-label="Kota Tanda Tangan"
                            value={meta.city}
                            onChange={(e) =>
                              onUpdateTemplateKurmerMeta?.({ city: e.target.value })
                            }
                            disabled={!onUpdateTemplateKurmerMeta}
                            className="w-24 rounded border border-amber-300 bg-yellow-100/80 px-1.5 py-0.5 text-[11px] font-semibold text-slate-900"
                          />
                        </span>
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700 border-r border-slate-200">
                        Nama Guru Mata Pelajaran
                      </td>
                      <td className="bg-yellow-50 px-3 py-1.5 font-medium text-slate-900">
                        {meta.teacherName}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700 border-r border-slate-200">
                        NIP / NBM Guru
                      </td>
                      <td className="bg-yellow-50 px-3 py-1.5 font-mono text-slate-900">
                        {meta.teacherNip}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700 border-r border-slate-200">
                        Nama Kepala Sekolah
                      </td>
                      <td className="bg-yellow-50 px-3 py-1.5 font-medium text-slate-900">
                        {meta.principalName}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700 border-r border-slate-200">
                        NIP / NBM Kepala Sekolah
                      </td>
                      <td className="bg-yellow-50 px-3 py-1.5 font-mono text-slate-900">
                        {meta.principalNip}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700 border-r border-slate-200">
                        KKTP (Batas Minimal Tuntas)
                      </td>
                      <td className="bg-yellow-50 px-2 py-1">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          aria-label="KKTP Batas Minimal Tuntas"
                          value={meta.kktp}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                            onUpdateTemplateKurmerMeta?.({ passingScore: val });
                          }}
                          disabled={!onUpdateTemplateKurmerMeta}
                          className="w-24 rounded border border-amber-300 bg-yellow-100 px-2 py-1 text-center font-mono text-xs font-bold tabular-nums text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                        />
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-slate-50 px-3 py-2 font-semibold text-slate-700 border-r border-slate-200">
                        Batas Minimal Pengayaan
                      </td>
                      <td className="bg-yellow-50 px-2 py-1">
                        <input
                          type="number"
                          min={meta.kktp}
                          max={100}
                          aria-label="Batas Minimal Pengayaan"
                          value={meta.enrichmentThreshold}
                          onChange={(e) => {
                            const val = Math.max(
                              meta.kktp,
                              Math.min(100, Number(e.target.value) || 90)
                            );
                            onUpdateTemplateKurmerMeta?.({ enrichmentThreshold: val });
                          }}
                          disabled={!onUpdateTemplateKurmerMeta}
                          className="w-24 rounded border border-amber-300 bg-yellow-100 px-2 py-1 text-center font-mono text-xs font-bold tabular-nums text-slate-900 focus:border-[#1e3a5f] focus:outline-none"
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Right: B. Ringkasan Hasil Kelas (Otomatis) */}
              <div className="lg:col-span-5 overflow-hidden rounded-lg border border-slate-300 self-start">
                <div className="bg-slate-200/80 px-3 py-2 text-xs font-bold uppercase tracking-wide text-[#1e3a5f] border-b border-slate-300">
                  B. Ringkasan Hasil Kelas (Otomatis)
                </div>
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-slate-200">
                    {[
                      { label: 'Jumlah Soal PG Aktif', value: String(summary.activeQuestionCount) },
                      { label: 'Jumlah Peserta Didik Terisi', value: String(summary.studentCount) },
                      { label: 'Rata-Rata Nilai Kelas', value: summary.averageScore.toFixed(1) },
                      { label: 'Nilai Tertinggi', value: summary.highestScore.toFixed(1) },
                      { label: 'Nilai Terendah', value: summary.lowestScore.toFixed(1) },
                      {
                        label: 'Jumlah Siswa TUNTAS',
                        value: String(summary.tuntasCount),
                        cls: 'text-emerald-700 font-bold',
                      },
                      {
                        label: 'Jumlah Siswa REMEDIAL',
                        value: String(summary.remedialCount),
                        cls: 'text-rose-700 font-bold',
                      },
                      {
                        label: 'Jumlah Siswa PENGAYAAN',
                        value: String(summary.pengayaanCount),
                        cls: 'text-sky-700 font-bold',
                      },
                      {
                        label: 'Persentase Ketuntasan Klasikal',
                        value: `${summary.classicalMasteryRate.toFixed(1)}%`,
                        cls:
                          summary.classicalMasteryRate >= 75
                            ? 'text-emerald-700 font-bold'
                            : 'text-rose-700 font-bold',
                      },
                    ].map((row) => (
                      <tr key={row.label}>
                        <td className="bg-slate-50 px-3 py-2.5 font-semibold text-slate-700 border-r border-slate-200">
                          {row.label}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-center font-mono text-sm tabular-nums ${
                            row.cls ?? 'font-bold text-slate-900'
                          }`}
                        >
                          {row.value}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* C. Petunjuk Singkat Penggunaan */}
            <div className="rounded-lg border border-slate-300 overflow-hidden">
              <div className="bg-slate-200/80 px-3 py-2 text-xs font-bold uppercase tracking-wide text-[#1e3a5f] border-b border-slate-300">
                C. Petunjuk Singkat Penggunaan
              </div>
              <ol className="list-decimal list-inside space-y-1 px-4 py-3 text-xs text-slate-700">
                <li>
                  Sesuaikan kolom berwarna <strong>KUNING</strong> pada Sheet{' '}
                  <strong>1_IDENTITAS</strong> (Fase, Semester/TP, Jenis Asesmen, KKTP, dan Batas
                  Pengayaan).
                </li>
                <li>
                  Buka Sheet <strong>2_ANALISIS_PG</strong> untuk melihat matriks jawaban setiap
                  peserta didik, indeks kesukaran (P = B/JS), kategori tingkat kesukaran, serta
                  rekomendasi butir soal.
                </li>
                <li>
                  Peserta didik dengan nilai di bawah KKTP otomatis tampil pada Sheet{' '}
                  <strong>3_PROGRAM_REMEDIAL</strong>; kolom kuning dapat langsung diisi untuk
                  menghitung <strong>Nilai Akhir = MAX(Nilai Awal, Nilai Remedial)</strong>.
                </li>
                <li>
                  Peserta didik dengan nilai ≥ {meta.enrichmentThreshold} otomatis tampil pada Sheet{' '}
                  <strong>4_PROGRAM_PENGAYAAN</strong> lengkap dengan kolom kegiatan, produk, dan
                  apresiasi guru.
                </li>
              </ol>
            </div>
          </div>
        )}

        {/* SHEET 2: 2_ANALISIS_PG */}
        {activeSheet === 'analisis_pg' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  <strong>Satuan Pendidikan:</strong> {meta.schoolName}
                </span>
                <span>
                  <strong>Mata Pelajaran:</strong> {meta.subject}
                </span>
                <span>
                  <strong>Kelas / Fase:</strong> {meta.classAndFase}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  <strong>Jenis Asesmen:</strong> {meta.assessmentType}
                </span>
                <span>
                  <strong>Semester / TP:</strong> {meta.semesterAndYear}
                </span>
                <span className="font-bold text-[#1e3a5f]">
                  KKTP: {meta.kktp} | Pengayaan ≥ {meta.enrichmentThreshold}
                </span>
              </div>
            </div>

            {matrixRows.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 py-10 text-center text-xs text-slate-500">
                Belum ada lembar jawaban siswa pada template ini. Lakukan pemindaian LJK terlebih
                dahulu untuk mengisi matriks analisis.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-300">
                <table className="min-w-full border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-[#1e3a5f] text-white">
                      <th
                        rowSpan={2}
                        className="sticky left-0 z-20 w-9 border border-slate-500/40 bg-[#1e3a5f] px-1.5 py-2 text-center font-bold"
                      >
                        No
                      </th>
                      <th
                        rowSpan={2}
                        className="sticky left-9 z-20 min-w-[165px] max-w-[200px] border border-slate-500/40 bg-[#1e3a5f] px-2.5 py-2 text-left font-bold"
                      >
                        Nama Peserta Didik
                      </th>
                      <th
                        colSpan={itemSummaries.length}
                        className="border border-slate-500/40 px-2 py-1 text-center font-bold uppercase tracking-wide"
                      >
                        Jawaban Siswa Per Nomor Soal
                      </th>
                      <th
                        rowSpan={2}
                        className="w-12 border border-slate-500/40 px-1.5 py-2 text-center font-bold"
                      >
                        Benar
                      </th>
                      <th
                        rowSpan={2}
                        className="w-12 border border-slate-500/40 px-1.5 py-2 text-center font-bold"
                      >
                        Salah
                      </th>
                      <th
                        rowSpan={2}
                        className="w-14 border border-slate-500/40 px-1.5 py-2 text-center font-bold"
                      >
                        Nilai
                      </th>
                      <th
                        rowSpan={2}
                        className="min-w-[92px] border border-slate-500/40 px-2 py-2 text-center font-bold"
                      >
                        Status KKTP
                      </th>
                      <th
                        rowSpan={2}
                        className="min-w-[92px] border border-slate-500/40 px-2 py-2 text-center font-bold"
                      >
                        Tindak Lanjut
                      </th>
                    </tr>
                    <tr className="bg-[#274b7a] text-white">
                      {itemSummaries.map((it) => (
                        <th
                          key={it.questionNumber}
                          title={`Soal ${it.displayNumber} — ${it.topic}`}
                          className="min-w-[28px] border border-slate-500/40 px-1 py-1 text-center font-mono text-[10px] font-bold"
                        >
                          {it.displayNumber}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {/* Row KUNCI JAWABAN */}
                    <tr className="bg-yellow-100 font-bold text-slate-900">
                      <td
                        colSpan={2}
                        className="sticky left-0 z-10 border border-slate-300 bg-yellow-100 px-2.5 py-1.5 text-left uppercase tracking-wide text-[10px]"
                      >
                        Kunci Jawaban
                      </td>
                      {itemSummaries.map((it) => (
                        <td
                          key={`key-${it.questionNumber}`}
                          className="border border-slate-300 px-1 py-1 text-center font-mono text-[10px]"
                        >
                          {it.keyDisplay}
                        </td>
                      ))}
                      <td className="border border-slate-300 px-1.5 py-1 text-center font-mono">
                        {summary.activeQuestionCount}
                      </td>
                      <td className="border border-slate-300 px-1.5 py-1 text-center">-</td>
                      <td className="border border-slate-300 px-1.5 py-1 text-center font-mono">
                        100
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center text-[10px]">
                        KKTP: {meta.kktp}
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center text-[10px]">
                        Otomatis
                      </td>
                    </tr>

                    {/* Student Rows */}
                    {matrixRows.map((row) => (
                      <tr key={row.submissionId} className="hover:bg-slate-50">
                        <td className="sticky left-0 z-10 border border-slate-200 bg-white px-1.5 py-1 text-center font-mono tabular-nums text-slate-600">
                          {row.no}
                        </td>
                        <td className="sticky left-9 z-10 border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-900 whitespace-nowrap">
                          {row.studentName}
                        </td>
                        {row.answersDisplay.map((ans, idx) => {
                          const ok = row.correctFlags[idx];
                          return (
                            <td
                              key={`${row.submissionId}-${idx}`}
                              className={`border border-slate-200 px-0.5 py-1 text-center font-mono text-[10px] ${
                                ok
                                  ? 'bg-emerald-50/70 text-emerald-800 font-semibold'
                                  : 'bg-rose-50/60 text-rose-700'
                              }`}
                            >
                              {ans || '·'}
                            </td>
                          );
                        })}
                        <td className="border border-slate-200 px-1.5 py-1 text-center font-mono tabular-nums font-semibold text-slate-900">
                          {row.correctCount}
                        </td>
                        <td className="border border-slate-200 px-1.5 py-1 text-center font-mono tabular-nums text-slate-600">
                          {row.wrongCount}
                        </td>
                        <td className="border border-slate-200 px-1.5 py-1 text-center font-mono tabular-nums font-bold text-slate-900">
                          {row.score}
                        </td>
                        <td
                          className={`border border-slate-200 px-1.5 py-1 text-center font-bold text-[10px] whitespace-nowrap ${
                            row.statusKktp === 'TUNTAS'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {row.statusKktp}
                        </td>
                        <td
                          className={`border border-slate-200 px-1.5 py-1 text-center font-bold text-[10px] whitespace-nowrap ${
                            row.followUp === 'PENGAYAAN'
                              ? 'bg-sky-100 text-sky-800'
                              : row.followUp === 'TUNTAS'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {row.followUp}
                        </td>
                      </tr>
                    ))}

                    {/* Bottom 6 Summary Rows aligned with columns + right-hand class summary */}
                    <tr className="bg-slate-100 font-semibold text-slate-800">
                      <td
                        colSpan={2}
                        className="sticky left-0 z-10 border border-slate-300 bg-slate-100 px-2.5 py-1.5"
                      >
                        Jumlah Siswa Menjawab Benar
                      </td>
                      {itemSummaries.map((it) => (
                        <td
                          key={`ok-${it.questionNumber}`}
                          className="border border-slate-300 px-1 py-1 text-center font-mono tabular-nums"
                        >
                          {it.correctCount}
                        </td>
                      ))}
                      <td colSpan={3} className="border border-slate-300 px-2 py-1 text-right">
                        Rata-Rata Nilai
                      </td>
                      <td colSpan={2} className="border border-slate-300 px-2 py-1 text-center font-mono font-bold">
                        {summary.averageScore.toFixed(1)}
                      </td>
                    </tr>
                    <tr className="bg-slate-50 font-semibold text-slate-800">
                      <td
                        colSpan={2}
                        className="sticky left-0 z-10 border border-slate-300 bg-slate-50 px-2.5 py-1.5"
                      >
                        Jumlah Siswa Menjawab Salah
                      </td>
                      {itemSummaries.map((it) => (
                        <td
                          key={`err-${it.questionNumber}`}
                          className="border border-slate-300 px-1 py-1 text-center font-mono tabular-nums"
                        >
                          {it.wrongCount}
                        </td>
                      ))}
                      <td colSpan={3} className="border border-slate-300 px-2 py-1 text-right">
                        Nilai Tertinggi
                      </td>
                      <td colSpan={2} className="border border-slate-300 px-2 py-1 text-center font-mono font-bold">
                        {summary.highestScore.toFixed(1)}
                      </td>
                    </tr>
                    <tr className="bg-slate-100 font-semibold text-slate-800">
                      <td
                        colSpan={2}
                        className="sticky left-0 z-10 border border-slate-300 bg-slate-100 px-2.5 py-1.5"
                      >
                        Indeks Kesukaran Soal (P = B/JS)
                      </td>
                      {itemSummaries.map((it) => (
                        <td
                          key={`p-${it.questionNumber}`}
                          className="border border-slate-300 px-1 py-1 text-center font-mono tabular-nums text-[10px]"
                        >
                          {it.difficultyIndex.toFixed(2)}
                        </td>
                      ))}
                      <td colSpan={3} className="border border-slate-300 px-2 py-1 text-right">
                        Nilai Terendah
                      </td>
                      <td colSpan={2} className="border border-slate-300 px-2 py-1 text-center font-mono font-bold">
                        {summary.lowestScore.toFixed(1)}
                      </td>
                    </tr>
                    <tr className="bg-slate-50 font-semibold text-slate-800">
                      <td
                        colSpan={2}
                        className="sticky left-0 z-10 border border-slate-300 bg-slate-50 px-2.5 py-1.5"
                      >
                        Kategori Tingkat Kesukaran
                      </td>
                      {itemSummaries.map((it) => (
                        <td
                          key={`cat-${it.questionNumber}`}
                          className={`border border-slate-300 px-0.5 py-1 text-center text-[9.5px] font-bold ${
                            it.category === 'Sedang'
                              ? 'text-emerald-700'
                              : it.category === 'Mudah'
                                ? 'text-sky-700'
                                : 'text-rose-700'
                          }`}
                        >
                          {it.category}
                        </td>
                      ))}
                      <td colSpan={3} className="border border-slate-300 px-2 py-1 text-right">
                        Siswa Tuntas
                      </td>
                      <td colSpan={2} className="border border-slate-300 px-2 py-1 text-center font-mono font-bold text-emerald-700">
                        {summary.tuntasCount}
                      </td>
                    </tr>
                    <tr className="bg-slate-100 font-semibold text-slate-800">
                      <td
                        colSpan={2}
                        className="sticky left-0 z-10 border border-slate-300 bg-slate-100 px-2.5 py-1.5"
                      >
                        Persentase Benar (%)
                      </td>
                      {itemSummaries.map((it) => (
                        <td
                          key={`pct-${it.questionNumber}`}
                          className="border border-slate-300 px-0.5 py-1 text-center font-mono text-[10px]"
                        >
                          {it.percentCorrect}%
                        </td>
                      ))}
                      <td colSpan={3} className="border border-slate-300 px-2 py-1 text-right">
                        Siswa Remedial
                      </td>
                      <td colSpan={2} className="border border-slate-300 px-2 py-1 text-center font-mono font-bold text-rose-700">
                        {summary.remedialCount}
                      </td>
                    </tr>
                    <tr className="bg-slate-50 font-semibold text-slate-800">
                      <td
                        colSpan={2}
                        className="sticky left-0 z-10 border border-slate-300 bg-slate-50 px-2.5 py-1.5"
                      >
                        Rekomendasi Butir Soal
                      </td>
                      {itemSummaries.map((it) => (
                        <td
                          key={`rec-${it.questionNumber}`}
                          title={`P = ${it.difficultyIndex.toFixed(2)} (${it.category}) → ${it.recommendation}`}
                          className={`border border-slate-300 px-0.5 py-1 text-center text-[9px] leading-tight font-bold ${
                            it.recommendation === 'Dipakai'
                              ? 'text-emerald-700 bg-emerald-50/60'
                              : it.recommendation === 'Revisi (Mudah)'
                                ? 'text-amber-800 bg-amber-50/60'
                                : 'text-rose-700 bg-rose-50/60'
                          }`}
                        >
                          {it.recommendation === 'Dipakai'
                            ? 'Dipakai'
                            : it.recommendation === 'Revisi (Mudah)'
                              ? 'Rev. (M)'
                              : 'Rev. (S)'}
                        </td>
                      ))}
                      <td colSpan={3} className="border border-slate-300 px-2 py-1 text-right">
                        Ketuntasan Klasikal
                      </td>
                      <td
                        colSpan={2}
                        className={`border border-slate-300 px-2 py-1 text-center font-mono font-bold ${
                          summary.classicalMasteryRate >= 75
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {summary.classicalMasteryRate.toFixed(1)}%
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-[11px] text-slate-500">
              Catatan rekomendasi butir soal (Kurikulum Merdeka 2026):{' '}
              <strong>P &gt; 0.70</strong> = Mudah → Revisi (Mudah),{' '}
              <strong>0.30 ≤ P ≤ 0.70</strong> = Sedang → Dipakai,{' '}
              <strong>P &lt; 0.30</strong> = Sukar → Revisi (Sukar).
            </p>
          </div>
        )}

        {/* SHEET 3: 3_PROGRAM_REMEDIAL */}
        {activeSheet === 'remedial' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <div>
                <strong>Satuan Pendidikan:</strong> {meta.schoolName} ·{' '}
                <strong>Kelas / Fase:</strong> {meta.classAndFase} · <strong>KKTP:</strong>{' '}
                {meta.kktp}
              </div>
              <div>
                <strong>Mata Pelajaran:</strong> {meta.subject} · <strong>Jenis Asesmen:</strong>{' '}
                {meta.assessmentType}
              </div>
            </div>

            {remedialRows.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 py-10 text-center">
                <CheckCircle2 className="h-7 w-7 text-emerald-600" aria-hidden="true" />
                <div className="text-sm font-bold text-emerald-900">
                  Seluruh peserta didik telah mencapai KKTP ({meta.kktp})
                </div>
                <p className="text-xs text-emerald-700">
                  Tidak ada peserta didik yang memerlukan program remedial pada asesmen ini.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-300">
                <datalist id="kurmer-remedial-methods">
                  {REMEDIAL_METHOD_OPTIONS.map((opt) => (
                    <option key={opt} value={opt} />
                  ))}
                </datalist>
                <table className="min-w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#1e3a5f] text-white">
                      <th className="w-10 border border-slate-500/40 px-2 py-2.5 text-center">No</th>
                      <th className="min-w-[165px] border border-slate-500/40 px-2.5 py-2.5 text-left">
                        Nama Peserta Didik (Otomatis)
                      </th>
                      <th className="w-20 border border-slate-500/40 px-2 py-2.5 text-center">
                        Nilai Awal
                      </th>
                      <th className="min-w-[200px] border border-slate-500/40 px-2.5 py-2.5 text-left">
                        TP / Materi yang Belum Dikuasai
                      </th>
                      <th className="min-w-[180px] border border-slate-500/40 px-2.5 py-2.5 text-left">
                        Bentuk Pembelajaran Remedial
                      </th>
                      <th className="w-24 border border-slate-500/40 px-2 py-2.5 text-center">
                        Nilai Remedial
                      </th>
                      <th className="w-24 border border-slate-500/40 px-2 py-2.5 text-center">
                        Nilai Akhir
                      </th>
                      <th className="w-28 border border-slate-500/40 px-2 py-2.5 text-center">
                        Keterangan (Otomatis)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {remedialRows.map((row) => (
                      <tr key={row.submissionId} className="hover:bg-slate-50/70">
                        <td className="border border-slate-200 px-2 py-2 text-center font-mono tabular-nums text-slate-600">
                          {row.no}
                        </td>
                        <td className="border border-slate-200 px-2.5 py-2 font-medium text-slate-900">
                          <div>{row.studentName}</div>
                          <div className="text-[10px] text-slate-500">{row.className}</div>
                        </td>
                        <td className="border border-slate-200 px-2 py-2 text-center font-mono font-bold tabular-nums text-rose-700">
                          {row.initialScore}
                        </td>
                        <td className="border border-slate-200 bg-yellow-50/90 p-1">
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              aria-label={`TP yang belum dikuasai untuk ${row.studentName}`}
                              value={row.remedialTopics}
                              placeholder={row.autoSuggestedTopics || 'Isi TP / materi...'}
                              onChange={(e) =>
                                onUpdateSubmissionFollowUp?.(row.submissionId, {
                                  remedialTopics: e.target.value,
                                })
                              }
                              disabled={!onUpdateSubmissionFollowUp}
                              className="w-full rounded border border-transparent bg-transparent px-1.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-400 focus:bg-white focus:outline-none"
                            />
                            {!row.remedialTopics &&
                              row.autoSuggestedTopics &&
                              onUpdateSubmissionFollowUp && (
                                <button
                                  type="button"
                                  title="Isi otomatis dari topik soal yang salah"
                                  onClick={() =>
                                    onUpdateSubmissionFollowUp(row.submissionId, {
                                      remedialTopics: row.autoSuggestedTopics,
                                    })
                                  }
                                  className="shrink-0 rounded bg-amber-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 hover:bg-amber-300"
                                >
                                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                                </button>
                              )}
                          </div>
                        </td>
                        <td className="border border-slate-200 bg-yellow-50/90 p-1">
                          <input
                            type="text"
                            list="kurmer-remedial-methods"
                            aria-label={`Bentuk pembelajaran remedial untuk ${row.studentName}`}
                            value={row.remedialMethod}
                            placeholder="Tutor sebaya / Bimbingan..."
                            onChange={(e) =>
                              onUpdateSubmissionFollowUp?.(row.submissionId, {
                                remedialMethod: e.target.value,
                              })
                            }
                            disabled={!onUpdateSubmissionFollowUp}
                            className="w-full rounded border border-transparent bg-transparent px-1.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-400 focus:bg-white focus:outline-none"
                          />
                        </td>
                        <td className="border border-slate-200 bg-yellow-50/90 p-1">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            aria-label={`Nilai remedial untuk ${row.studentName}`}
                            value={row.remedialScore ?? ''}
                            placeholder="-"
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '') {
                                onUpdateSubmissionFollowUp?.(row.submissionId, {
                                  remedialScore: undefined,
                                });
                              } else {
                                const num = Math.max(0, Math.min(100, Number(raw)));
                                if (!Number.isNaN(num)) {
                                  onUpdateSubmissionFollowUp?.(row.submissionId, {
                                    remedialScore: num,
                                  });
                                }
                              }
                            }}
                            disabled={!onUpdateSubmissionFollowUp}
                            className="w-full rounded border border-transparent bg-transparent px-1.5 py-1 text-center font-mono text-xs font-bold tabular-nums text-slate-900 focus:border-amber-400 focus:bg-white focus:outline-none"
                          />
                        </td>
                        <td className="border border-slate-200 px-2 py-2 text-center font-mono font-bold tabular-nums text-slate-900">
                          {row.finalScore}
                        </td>
                        <td
                          className={`border border-slate-200 px-2 py-2 text-center text-[11px] font-bold whitespace-nowrap ${
                            row.status === 'TUNTAS'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {row.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="text-[11px] italic text-slate-600">
              *Catatan: Kolom berwarna kuning diisi guru setelah remedial. Nilai Akhir mengambil
              nilai terbaik (MAX) antara Nilai Awal dan Nilai Remedial.
            </p>
            {renderSignatureBlock()}
          </div>
        )}

        {/* SHEET 4: 4_PROGRAM_PENGAYAAN */}
        {activeSheet === 'pengayaan' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <div>
                <strong>Satuan Pendidikan:</strong> {meta.schoolName} ·{' '}
                <strong>Kelas / Fase:</strong> {meta.classAndFase} ·{' '}
                <strong>Batas Pengayaan ≥ {meta.enrichmentThreshold}</strong>
              </div>
              <div>
                <strong>Mata Pelajaran:</strong> {meta.subject} · <strong>Jenis Asesmen:</strong>{' '}
                {meta.assessmentType}
              </div>
            </div>

            {enrichmentRows.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 py-10 text-center">
                <UserCheck className="h-7 w-7 text-slate-400" aria-hidden="true" />
                <div className="text-sm font-bold text-slate-700">
                  Belum ada peserta didik dengan nilai ≥ {meta.enrichmentThreshold}
                </div>
                <p className="text-xs text-slate-500">
                  Ubah batas minimal pengayaan pada tab 1_IDENTITAS jika diperlukan.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-300">
                <datalist id="kurmer-enrichment-activities">
                  {ENRICHMENT_ACTIVITY_OPTIONS.map((opt) => (
                    <option key={opt} value={opt} />
                  ))}
                </datalist>
                <table className="min-w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#1e3a5f] text-white">
                      <th className="w-10 border border-slate-500/40 px-2 py-2.5 text-center">No</th>
                      <th className="min-w-[175px] border border-slate-500/40 px-2.5 py-2.5 text-left">
                        Nama Peserta Didik (Otomatis)
                      </th>
                      <th className="w-28 border border-slate-500/40 px-2 py-2.5 text-center">
                        Nilai Asesmen (Otomatis)
                      </th>
                      <th className="min-w-[220px] border border-slate-500/40 px-2.5 py-2.5 text-left">
                        Bentuk Kegiatan Pengayaan (Proyek / HOTS / Tutor Sebaya)
                      </th>
                      <th className="min-w-[180px] border border-slate-500/40 px-2.5 py-2.5 text-left">
                        Produk / Hasil Pengayaan
                      </th>
                      <th className="min-w-[180px] border border-slate-500/40 px-2.5 py-2.5 text-left">
                        Catatan / Apresiasi Guru
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {enrichmentRows.map((row) => (
                      <tr key={row.submissionId} className="hover:bg-slate-50/70">
                        <td className="border border-slate-200 px-2 py-2 text-center font-mono tabular-nums text-slate-600">
                          {row.no}
                        </td>
                        <td className="border border-slate-200 px-2.5 py-2 font-medium text-slate-900">
                          <div>{row.studentName}</div>
                          <div className="text-[10px] text-slate-500">{row.className}</div>
                        </td>
                        <td className="border border-slate-200 bg-sky-50/60 px-2 py-2 text-center font-mono font-bold tabular-nums text-sky-800">
                          {row.assessmentScore}
                        </td>
                        <td className="border border-slate-200 bg-yellow-50/90 p-1">
                          <input
                            type="text"
                            list="kurmer-enrichment-activities"
                            aria-label={`Bentuk kegiatan pengayaan untuk ${row.studentName}`}
                            value={row.enrichmentActivity}
                            placeholder="Proyek / HOTS / Tutor sebaya..."
                            onChange={(e) =>
                              onUpdateSubmissionFollowUp?.(row.submissionId, {
                                enrichmentActivity: e.target.value,
                              })
                            }
                            disabled={!onUpdateSubmissionFollowUp}
                            className="w-full rounded border border-transparent bg-transparent px-1.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-400 focus:bg-white focus:outline-none"
                          />
                        </td>
                        <td className="border border-slate-200 bg-yellow-50/90 p-1">
                          <input
                            type="text"
                            aria-label={`Produk atau hasil pengayaan untuk ${row.studentName}`}
                            value={row.enrichmentProduct}
                            placeholder="Makalah / Poster / Solusi HOTS..."
                            onChange={(e) =>
                              onUpdateSubmissionFollowUp?.(row.submissionId, {
                                enrichmentProduct: e.target.value,
                              })
                            }
                            disabled={!onUpdateSubmissionFollowUp}
                            className="w-full rounded border border-transparent bg-transparent px-1.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-400 focus:bg-white focus:outline-none"
                          />
                        </td>
                        <td className="border border-slate-200 bg-yellow-50/90 p-1">
                          <input
                            type="text"
                            aria-label={`Catatan atau apresiasi guru untuk ${row.studentName}`}
                            value={row.enrichmentNotes}
                            placeholder="Apresiasi / catatan..."
                            onChange={(e) =>
                              onUpdateSubmissionFollowUp?.(row.submissionId, {
                                enrichmentNotes: e.target.value,
                              })
                            }
                            disabled={!onUpdateSubmissionFollowUp}
                            className="w-full rounded border border-transparent bg-transparent px-1.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-400 focus:bg-white focus:outline-none"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {renderSignatureBlock()}
          </div>
        )}
      </div>
    </section>
  );
};
