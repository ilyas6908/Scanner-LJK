import React from 'react';
import { AlertTriangle, ArrowDownRight, CalendarClock, CheckCircle2, GraduationCap } from 'lucide-react';
import type { ExecutiveSummaryData, LjkTemplate } from '../types/ljk';

interface ExecutiveSummaryPanelProps {
  template: LjkTemplate;
  executiveSummary: ExecutiveSummaryData;
  onJumpToDifficultTopics?: () => void;
  onJumpToRemedialCalendar?: () => void;
}

export const ExecutiveSummaryPanel: React.FC<ExecutiveSummaryPanelProps> = ({
  template,
  executiveSummary,
  onJumpToDifficultTopics,
  onJumpToRemedialCalendar,
}) => {
  const {
    totalStudents,
    rawMean,
    finalMean,
    passingScore,
    passCount,
    passRate,
    remedialCount,
    criticalThreshold,
    criticalAttentionCount,
    criticalStudents,
    highestScore,
    lowestScore,
    katrolApplied,
  } = executiveSummary;

  const meanPassed = finalMean >= passingScore;

  return (
    <section
      aria-label="Executive Summary"
      className="rounded-xl border border-slate-200 bg-white overflow-hidden"
    >
      {/* Header Bar */}
      <div className="flex flex-col gap-2 border-b border-slate-200 bg-slate-50/70 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900">
            Executive Summary
          </h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
            <span>{template.name}</span>
            <span aria-hidden="true">·</span>
            <span>{template.subject}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">KKM {passingScore}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{totalStudents} peserta</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          {onJumpToDifficultTopics && (
            <button
              type="button"
              onClick={onJumpToDifficultTopics}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 transition-colors"
            >
              <ArrowDownRight className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              Topik Tersulit
            </button>
          )}
          {onJumpToRemedialCalendar && (
            <button
              type="button"
              onClick={onJumpToRemedialCalendar}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0 transition-colors"
            >
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              Jadwal Remedial
            </button>
          )}
        </div>
      </div>

      {totalStudents === 0 ? (
        <div className="px-5 py-6 text-sm text-slate-500">
          Belum ada hasil pemindaian atau input nilai siswa pada template ini. Lakukan scan LJK terlebih dahulu untuk menampilkan ringkasan eksekutif kelas.
        </div>
      ) : (
        <div className="grid grid-cols-1 divide-y divide-slate-200 md:grid-cols-3 md:divide-x md:divide-y-0">
          {/* KPI 1: Rata-rata Nilai Kelas */}
          <div className="p-5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
              <span>Rata-rata Nilai Kelas</span>
              <GraduationCap className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
            </div>
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-3xl font-bold tracking-tight tabular-nums text-slate-900">
                {finalMean}
              </span>
              <span
                className={`text-xs font-semibold ${
                  meanPassed ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {meanPassed ? 'Di Atas KKM' : 'Di Bawah KKM'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 tabular-nums">
              <span>Nilai asli: {rawMean}</span>
              <span aria-hidden="true">·</span>
              <span>Tertinggi: {highestScore}</span>
              <span aria-hidden="true">·</span>
              <span>Terendah: {lowestScore}</span>
            </div>
            {katrolApplied && (
              <div className="text-[11px] font-medium text-teal-700">
                Sudah termasuk penyesuaian katrol nilai
              </div>
            )}
          </div>

          {/* KPI 2: Tingkat Kelulusan */}
          <div className="p-5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
              <span>Tingkat Kelulusan (Tuntas KKM)</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
            </div>
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-3xl font-bold tracking-tight tabular-nums text-emerald-700">
                {passRate}%
              </span>
              <span className="text-xs font-medium text-slate-600 tabular-nums">
                {passCount} / {totalStudents} siswa
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full bg-emerald-600 transition-all"
                style={{ width: `${Math.max(0, Math.min(100, passRate))}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 tabular-nums">
              <span>Tuntas: {passCount} siswa</span>
              <span aria-hidden="true">·</span>
              <span>Belum tuntas: {remedialCount} siswa</span>
            </div>
          </div>

          {/* KPI 3: Siswa Membutuhkan Perhatian Khusus (Skor Sangat Rendah) */}
          <div className="p-5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
              <span>Perhatian Khusus (Skor Sangat Rendah)</span>
              <AlertTriangle
                className={`h-4 w-4 shrink-0 ${
                  criticalAttentionCount > 0 ? 'text-red-600' : 'text-slate-400'
                }`}
                aria-hidden="true"
              />
            </div>
            <div className="flex items-baseline gap-2.5">
              <span
                className={`font-mono text-3xl font-bold tracking-tight tabular-nums ${
                  criticalAttentionCount > 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {criticalAttentionCount}
              </span>
              <span className="text-xs font-medium text-slate-600">
                siswa butuh intervensi
              </span>
            </div>
            <div className="text-xs text-slate-500 tabular-nums">
              Ambang skor sangat rendah: &lt; {criticalThreshold} (perlu pendampingan intensif)
            </div>
            {criticalStudents.length > 0 ? (
              <div className="pt-1 text-xs text-slate-700 space-y-0.5">
                {criticalStudents.slice(0, 3).map((st) => (
                  <div
                    key={st.id}
                    className="flex items-center justify-between gap-2 border-t border-slate-100 pt-1"
                  >
                    <span className="truncate font-medium">
                      {st.studentName}{' '}
                      <span className="font-normal text-slate-500">({st.className})</span>
                    </span>
                    <span className="font-mono font-semibold text-red-700 tabular-nums shrink-0">
                      {st.finalScore}
                    </span>
                  </div>
                ))}
                {criticalStudents.length > 3 && (
                  <div className="text-[11px] text-slate-500 pt-0.5">
                    +{criticalStudents.length - 3} siswa lainnya di bawah skor {criticalThreshold}
                  </div>
                )}
              </div>
            ) : (
              <div className="pt-1 text-xs font-medium text-emerald-700">
                Tidak ada siswa dengan skor sangat rendah pada ujian ini.
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
