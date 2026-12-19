import React, { useMemo, useState } from 'react';
import { Award, Check, FileDown, Medal, Trophy } from 'lucide-react';
import type {
  GradedSubmission,
  KatrolConfig,
  LjkTemplate,
  SchoolIdentity,
} from '../types/ljk';
import { DEFAULT_SCHOOL_IDENTITY } from '../data/seedData';
import {
  computeStudentRankings,
  createDefaultKatrolConfig,
  getTopRankedEntries,
  getTopScorerIds,
} from '../utils/scoring';
import { exportTop10CertificatesToPdf } from '../utils/exporters';
import { HelpTooltip } from './HelpTooltip';

interface StudentRankingPanelProps {
  gradedSubmissions: GradedSubmission[];
  markedTopScorerIds: string[];
  onToggleMarkTopScorers: (topScorerIds: string[]) => void;
  katrolEnabled: boolean;
  template?: LjkTemplate;
  katrolConfig?: KatrolConfig;
  schoolIdentity?: SchoolIdentity;
  classFilterLabel?: string;
}

export const StudentRankingPanel: React.FC<StudentRankingPanelProps> = ({
  gradedSubmissions,
  markedTopScorerIds,
  onToggleMarkTopScorers,
  katrolEnabled,
  template,
  katrolConfig,
  schoolIdentity = DEFAULT_SCHOOL_IDENTITY,
  classFilterLabel,
}) => {
  const [rankScope, setRankScope] = useState<'top10' | 'all'>('top10');
  const [certNotice, setCertNotice] = useState<string | null>(null);

  const rankedEntries = useMemo(
    () => computeStudentRankings(gradedSubmissions),
    [gradedSubmissions]
  );

  const top10Entries = useMemo(
    () => getTopRankedEntries(rankedEntries, 10),
    [rankedEntries]
  );

  const displayedEntries = useMemo(
    () => (rankScope === 'top10' ? top10Entries : rankedEntries),
    [rankScope, top10Entries, rankedEntries]
  );

  const currentTopIds = useMemo(() => getTopScorerIds(rankedEntries), [rankedEntries]);
  const markedSet = useMemo(() => new Set(markedTopScorerIds), [markedTopScorerIds]);

  const allTopMarked =
    currentTopIds.length > 0 && currentTopIds.every((id) => markedSet.has(id));

  const markedTopNames = useMemo(
    () =>
      rankedEntries
        .filter((entry) => markedSet.has(entry.submission.id))
        .map((entry) => `${entry.submission.studentName} (${entry.submission.finalScore})`),
    [rankedEntries, markedSet]
  );

  const highestScore = rankedEntries.length > 0 ? rankedEntries[0].submission.finalScore : null;

  const handleExportCertificatesPdf = () => {
    if (top10Entries.length === 0) return;

    const nowIso = new Date().toISOString();
    const effectiveTemplate: LjkTemplate = template ?? {
      id: 'rekap-top10',
      name: 'Rekap Nilai Ujian',
      subject: schoolIdentity.subject,
      className: classFilterLabel || gradedSubmissions[0]?.className || 'Semua Kelas',
      examDate: nowIso.slice(0, 10),
      packageCode: 'A',
      questionCount: gradedSubmissions[0]?.answers.length || 40,
      optionCount: 4,
      columns: 2,
      passingScore: 75,
      wrongPenalty: 0,
      questions: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    exportTop10CertificatesToPdf({
      topEntries: top10Entries,
      template: effectiveTemplate,
      katrolConfig: katrolConfig ?? createDefaultKatrolConfig(),
      schoolIdentity,
      classFilterLabel,
    });

    setCertNotice(
      `Sertifikat apresiasi PDF untuk ${top10Entries.length} siswa peringkat 1–10 berhasil diunduh.`
    );
    setTimeout(() => setCertNotice(null), 3500);
  };

  return (
    <section
      aria-label="Peringkat Siswa Top 1–10"
      className="rounded-xl border border-slate-200 bg-white overflow-hidden"
    >
      <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <Trophy className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-slate-900">
                Peringkat Siswa Otomatis (Top 1–10)
              </h2>
              <HelpTooltip
                title="Cara Kerja Peringkat Siswa 1–10"
                content="Peringkat dihitung dinamis dari Nilai Akhir tertinggi ke terendah (menyesuaikan filter kelas dan pengaturan katrol). Nilai sama memperoleh peringkat seri dan ditentukan oleh nilai asli serta jumlah jawaban benar."
              />
            </div>
            <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
              {rankedEntries.length > 0 ? (
                <>
                  Menampilkan <strong className="font-semibold text-slate-900">{displayedEntries.length}</strong> dari{' '}
                  <strong className="font-semibold text-slate-900">{rankedEntries.length}</strong> siswa · Berbasis nilai{' '}
                  {katrolEnabled ? 'akhir (katrol)' : 'asli'} · Skor tertinggi:{' '}
                  <span className="font-mono font-bold text-slate-900">{highestScore}</span>
                </>
              ) : (
                'Belum ada data siswa yang dapat diperingkatkan pada filter ini.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
          {rankedEntries.length > top10Entries.length && (
            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setRankScope('top10')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  rankScope === 'top10'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Top 1–10 ({top10Entries.length})
              </button>
              <button
                type="button"
                onClick={() => setRankScope('all')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  rankScope === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua ({rankedEntries.length})
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={top10Entries.length === 0}
            onClick={handleExportCertificatesPdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 whitespace-nowrap shrink-0 disabled:opacity-45 transition-colors"
          >
            <FileDown className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            <span>Ekspor Sertifikat Top 1–10 (PDF)</span>
          </button>

          <button
            type="button"
            disabled={currentTopIds.length === 0}
            aria-pressed={allTopMarked}
            onClick={() => onToggleMarkTopScorers(currentTopIds)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-45 ${
              allTopMarked
                ? 'bg-amber-700 text-white hover:bg-amber-800'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            {allTopMarked ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hapus Tanda Skor Tertinggi</span>
              </>
            ) : (
              <>
                <Award className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tandai Peraih Skor Tertinggi</span>
              </>
            )}
          </button>
        </div>
      </div>

      {certNotice && (
        <div
          role="status"
          className="no-print flex items-center gap-2 border-b border-emerald-200 bg-emerald-50 px-5 py-2 text-xs font-medium text-emerald-800"
        >
          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>{certNotice}</span>
        </div>
      )}

      {markedTopNames.length > 0 && (
        <div
          role="status"
          className="flex items-center gap-2 border-b border-amber-200 bg-amber-50/80 px-5 py-2.5 text-xs font-medium text-amber-950"
        >
          <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
          <span>
            Peraih skor tertinggi ditandai: <strong className="font-semibold">{markedTopNames.join(', ')}</strong>
          </span>
        </div>
      )}

      {displayedEntries.length === 0 ? (
        <div className="px-5 py-8 text-center text-xs text-slate-500">
          Tidak ada data peringkat siswa yang sesuai dengan filter saat ini.
        </div>
      ) : (
        <div className="max-h-[420px] overflow-y-auto overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-2.5 px-4 w-28">Peringkat</th>
                <th className="py-2.5 px-3 text-center w-16">Absen</th>
                <th className="py-2.5 px-3">NIS</th>
                <th className="py-2.5 px-3">Nama Siswa</th>
                <th className="py-2.5 px-3">Kelas</th>
                <th className="py-2.5 px-3 text-right">Benar</th>
                <th className="py-2.5 px-3 text-right">Nilai Asli</th>
                <th className="py-2.5 px-3 text-right">Nilai Akhir</th>
                <th className="py-2.5 px-3 text-center">Predikat</th>
                <th className="py-2.5 px-4 text-right">Apresiasi / Penanda</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedEntries.map(({ rank, submission, isHighestScore }) => {
                const isMarked = markedSet.has(submission.id);
                const isTop10 = rank <= 10;
                return (
                  <tr
                    key={submission.id}
                    data-marked-top={isMarked ? 'true' : 'false'}
                    className={
                      isMarked
                        ? 'bg-amber-50/75 hover:bg-amber-50'
                        : isTop10
                          ? 'hover:bg-teal-50/40'
                          : 'hover:bg-slate-50/80'
                    }
                  >
                    <td className="py-2.5 px-4 font-mono text-xs font-bold tabular-nums text-slate-800 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className={`inline-flex h-6 min-w-8 items-center justify-center gap-1 rounded-md px-1.5 font-mono text-xs font-bold border ${
                            rank === 1
                              ? 'bg-amber-100 text-amber-900 border-amber-300'
                              : rank <= 3
                                ? 'bg-amber-50/80 text-amber-800 border-amber-200'
                                : isTop10
                                  ? 'bg-teal-50 text-teal-800 border-teal-200'
                                  : 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          {rank <= 3 && <Medal className="h-3 w-3 shrink-0" aria-hidden="true" />}
                          <span>#{rank}</span>
                        </span>
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono text-xs font-semibold tabular-nums text-slate-700 whitespace-nowrap">
                      {submission.attendanceNumber || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {submission.studentId}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">
                      {submission.studentName}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                      {submission.className}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                      {submission.correctCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-600">
                      {submission.rawScore}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-sm font-bold tabular-nums text-slate-900">
                      {submission.finalScore}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono text-xs font-bold text-slate-700">
                      {submission.predicate}
                    </td>
                    <td className="py-2.5 px-4 text-right text-xs whitespace-nowrap">
                      {isMarked ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                          <Trophy className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                          <span>Peraih Skor Tertinggi</span>
                        </span>
                      ) : isHighestScore ? (
                        <span className="font-medium text-amber-700">Skor tertinggi</span>
                      ) : isTop10 ? (
                        <span className="font-medium text-teal-700">Top {rank} (Sertifikat PDF)</span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

