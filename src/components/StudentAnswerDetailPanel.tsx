import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, HelpCircle, XCircle } from 'lucide-react';
import type {
  GradedSubmission,
  KatrolConfig,
  LearningSummary,
  LjkTemplate,
  StudentAiSummaryResult,
} from '../types/ljk';
import { buildStudentAnswerDetails } from '../utils/scoring';
import { StudentAiSummaryPanel } from './StudentAiSummaryPanel';

interface StudentAnswerDetailPanelProps {
  submission: GradedSubmission;
  template: LjkTemplate;
  summary?: LearningSummary;
  katrolConfig?: KatrolConfig;
  cachedAiSummary?: { signature: string; data: StudentAiSummaryResult };
  onAiSummaryLoaded?: (
    studentId: string,
    signature: string,
    data: StudentAiSummaryResult
  ) => void;
  onApplyAiToTeacherNote?: (studentId: string, noteText: string) => void;
}

type DetailFilter = 'all' | 'wrong' | 'blank' | 'correct';

export const StudentAnswerDetailPanel: React.FC<StudentAnswerDetailPanelProps> = ({
  submission,
  template,
  summary,
  katrolConfig,
  cachedAiSummary,
  onAiSummaryLoaded,
  onApplyAiToTeacherNote,
}) => {
  const [detailFilter, setDetailFilter] = useState<DetailFilter>('all');

  const details = useMemo(
    () => buildStudentAnswerDetails(submission.answers, template),
    [submission.answers, template]
  );

  const hasPerQuestionData = useMemo(() => {
    const allNull = submission.answers.every(
      (a) => a === null || (Array.isArray(a) && a.length === 0)
    );
    return !(allNull && (submission.correctCount > 0 || submission.wrongCount > 0));
  }, [submission.answers, submission.correctCount, submission.wrongCount]);

  const counts = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    let blank = 0;
    for (const item of details.items) {
      if (item.status === 'correct') correct++;
      else if (item.status === 'blank') blank++;
      else wrong++;
    }
    return { correct, wrong, blank, total: details.items.length };
  }, [details.items]);

  const visibleItems = useMemo(() => {
    if (detailFilter === 'all') return details.items;
    if (detailFilter === 'wrong') {
      return details.items.filter((i) => i.status === 'wrong' || i.status === 'multiple');
    }
    return details.items.filter((i) => i.status === detailFilter);
  }, [details.items, detailFilter]);

  const aiPanel =
    summary && katrolConfig ? (
      <StudentAiSummaryPanel
        submission={submission}
        template={template}
        summary={summary}
        katrolConfig={katrolConfig}
        cachedEntry={cachedAiSummary}
        onSummaryLoaded={onAiSummaryLoaded}
        onApplyToTeacherNote={onApplyAiToTeacherNote}
      />
    ) : null;

  if (!hasPerQuestionData) {
    return (
      <div className="space-y-4">
        {aiPanel}
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-semibold">Rincian jawaban per soal tidak tersedia.</span>{' '}
            Data siswa ini diimpor hanya berupa skor rekap total (tanpa kolom jawaban nomor 1–{template.questionCount}).
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {aiPanel}
      {/* Per-Student Topic Mastery Breakdown */}
      {details.topicBreakdown.length > 0 && (
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Penguasaan per Topik / KD ({submission.studentName})
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {details.topicBreakdown.map((tb) => {
              const passedTopic = tb.accuracy >= template.passingScore;
              return (
                <div
                  key={tb.topic}
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    passedTopic
                      ? 'border-emerald-200 bg-emerald-50/50'
                      : 'border-red-200 bg-red-50/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 truncate" title={tb.topic}>
                      {tb.topic}
                    </span>
                    <span
                      className={`font-mono font-bold tabular-nums shrink-0 ${
                        passedTopic ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {tb.correct}/{tb.total} ({tb.accuracy}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/80 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        passedTopic ? 'bg-emerald-600' : 'bg-red-600'
                      }`}
                      style={{ width: `${tb.accuracy}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filter Tabs + Summary Counts */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Perbandingan Jawaban Siswa vs Kunci Jawaban
        </div>
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
          {(
            [
              { id: 'all', label: `Semua (${counts.total})` },
              { id: 'wrong', label: `Salah / Ganda (${counts.wrong})` },
              { id: 'blank', label: `Kosong (${counts.blank})` },
              { id: 'correct', label: `Benar (${counts.correct})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDetailFilter(tab.id)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                detailFilter === tab.id
                  ? tab.id === 'wrong'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Question-by-question comparison grid */}
      {visibleItems.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 py-5 text-center text-xs text-slate-500">
          Tidak ada butir soal pada kategori ini.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {visibleItems.map((item) => {
            const isWrong = item.status === 'wrong' || item.status === 'multiple';
            const isBlank = item.status === 'blank';

            return (
              <div
                key={item.questionIndex}
                className={`rounded-lg border p-2.5 text-xs transition-colors ${
                  isWrong
                    ? 'border-red-300 bg-red-50 ring-1 ring-red-200/70'
                    : isBlank
                      ? 'border-amber-300 bg-amber-50/70'
                      : 'border-emerald-200 bg-emerald-50/40'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    #{item.displayNumber}
                  </span>
                  {isWrong ? (
                    <span className="inline-flex items-center gap-0.5 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      <XCircle className="h-2.5 w-2.5" aria-hidden="true" />
                      {item.status === 'multiple' ? 'GANDA' : 'SALAH'}
                    </span>
                  ) : isBlank ? (
                    <span className="inline-flex items-center gap-0.5 rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      <HelpCircle className="h-2.5 w-2.5" aria-hidden="true" />
                      KOSONG
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                      BENAR
                    </span>
                  )}
                </div>

                <div
                  className="mt-1 truncate text-[10px] text-slate-500"
                  title={item.topic}
                >
                  {item.topic}
                </div>

                <div className="mt-2 flex items-center justify-between gap-1 border-t border-black/5 pt-1.5 font-mono text-[11px]">
                  <div className="min-w-0">
                    <span className="text-[10px] font-sans text-slate-500 block">Siswa</span>
                    <span
                      className={`font-bold truncate block ${
                        isWrong
                          ? 'text-red-700 line-through decoration-red-500'
                          : isBlank
                            ? 'text-amber-700'
                            : 'text-emerald-800'
                      }`}
                      title={item.studentAnswerDisplay}
                    >
                      {item.studentAnswerDisplay}
                    </span>
                  </div>
                  <div className="text-right min-w-0">
                    <span className="text-[10px] font-sans text-slate-500 block">Kunci</span>
                    <span
                      className="font-bold text-emerald-700 truncate block"
                      title={item.correctKeyDisplay}
                    >
                      {item.correctKeyDisplay}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
