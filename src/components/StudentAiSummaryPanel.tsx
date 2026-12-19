import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BookOpenCheck,
  Check,
  Loader2,
  MessageSquarePlus,
  Minus,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type {
  GradedSubmission,
  KatrolConfig,
  LearningSummary,
  LjkTemplate,
  StudentAiSummaryResult,
} from '../types/ljk';
import {
  buildStudentAiSummaryPayload,
  fetchStudentAiSummary,
  getStudentAiSummarySignature,
} from '../utils/aiSummary';

interface StudentAiSummaryPanelProps {
  submission: GradedSubmission;
  template: LjkTemplate;
  summary: LearningSummary;
  katrolConfig: KatrolConfig;
  cachedEntry?: { signature: string; data: StudentAiSummaryResult };
  onSummaryLoaded?: (
    studentId: string,
    signature: string,
    data: StudentAiSummaryResult
  ) => void;
  onApplyToTeacherNote?: (studentId: string, noteText: string) => void;
}

export const StudentAiSummaryPanel: React.FC<StudentAiSummaryPanelProps> = ({
  submission,
  template,
  summary,
  katrolConfig,
  cachedEntry,
  onSummaryLoaded,
  onApplyToTeacherNote,
}) => {
  const signature = useMemo(
    () => getStudentAiSummarySignature(submission, template, summary, katrolConfig),
    [submission, template, summary, katrolConfig]
  );

  const isCacheValid = cachedEntry?.signature === signature;
  const [aiResult, setAiResult] = useState<StudentAiSummaryResult | null>(
    isCacheValid ? cachedEntry.data : null
  );
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedToNote, setCopiedToNote] = useState(false);
  const lastFetchedSignatureRef = useRef<string | null>(
    isCacheValid ? signature : null
  );

  const generateSummary = useCallback(
    async (force = false) => {
      if (!force && isCacheValid && cachedEntry) {
        setAiResult(cachedEntry.data);
        return;
      }

      setLoading(true);
      setErrorMsg(null);
      try {
        const payload = buildStudentAiSummaryPayload(
          submission,
          template,
          summary,
          katrolConfig
        );
        const result = await fetchStudentAiSummary(payload);
        lastFetchedSignatureRef.current = signature;
        setAiResult(result);
        onSummaryLoaded?.(submission.id, signature, result);
      } catch (err: unknown) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Gagal memuat ringkasan performa AI.'
        );
      } finally {
        setLoading(false);
      }
    },
    [
      isCacheValid,
      cachedEntry,
      submission,
      template,
      summary,
      katrolConfig,
      signature,
      onSummaryLoaded,
    ]
  );

  useEffect(() => {
    if (isCacheValid && cachedEntry) {
      setAiResult(cachedEntry.data);
      lastFetchedSignatureRef.current = signature;
      return;
    }
    if (lastFetchedSignatureRef.current !== signature) {
      lastFetchedSignatureRef.current = signature;
      void generateSummary(true);
    }
  }, [isCacheValid, cachedEntry, signature, generateSummary]);

  const diffFromMean =
    Math.round((submission.finalScore - summary.finalMean) * 10) / 10;

  const handleApplyNote = () => {
    if (!aiResult || !onApplyToTeacherNote) return;
    const topicsText =
      aiResult.priorityTopics.length > 0
        ? ` Fokus topik: ${aiResult.priorityTopics.join(', ')}.`
        : '';
    const noteText = `${aiResult.performanceNarrative} ${aiResult.remedialAdvice}${topicsText}`.trim();
    onApplyToTeacherNote(submission.id, noteText);
    setCopiedToNote(true);
    setTimeout(() => setCopiedToNote(false), 2600);
  };

  return (
    <section
      aria-label={`Ringkasan AI untuk ${submission.studentName}`}
      className="rounded-xl border border-teal-200 bg-gradient-to-br from-teal-50/80 via-white to-slate-50 p-4 space-y-3"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-teal-100 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="rounded-lg bg-teal-700 p-1.5 text-white shrink-0">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <div>
            <h4 className="font-display text-xs font-bold text-slate-900">
              Ringkasan Performa &amp; Saran Remedial Otomatis (AI)
            </h4>
            <p className="text-[11px] text-slate-500">
              Analisis naratif nilai, posisi terhadap rata-rata kelas ({summary.finalMean}), dan prioritas topik remedial.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 no-print">
          <span
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-mono text-[11px] font-bold tabular-nums border ${
              diffFromMean > 0
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : diffFromMean < 0
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : 'border-slate-200 bg-slate-100 text-slate-700'
            }`}
          >
            {diffFromMean > 0 ? (
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            ) : diffFromMean < 0 ? (
              <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Minus className="h-3 w-3" aria-hidden="true" />
            )}
            {diffFromMean > 0
              ? `+${diffFromMean} vs Rata-rata`
              : diffFromMean < 0
                ? `${diffFromMean} vs Rata-rata`
                : 'Sama dgn Rata-rata'}
          </span>

          {aiResult && onApplyToTeacherNote && (
            <button
              type="button"
              onClick={handleApplyNote}
              className="inline-flex items-center gap-1 rounded-md border border-teal-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-50"
            >
              {copiedToNote ? (
                <>
                  <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                  Tersimpan ke Catatan
                </>
              ) : (
                <>
                  <MessageSquarePlus className="h-3 w-3" aria-hidden="true" />
                  Jadikan Catatan Guru
                </>
              )}
            </button>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => generateSummary(true)}
            title="Buat ulang ringkasan AI"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Perbarui
          </button>
        </div>
      </div>

      {loading && !aiResult && (
        <div className="flex items-center gap-2.5 py-3 text-xs text-teal-800">
          <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
          <span>Menyusun narasi performa &amp; saran remedial berbasis topik untuk {submission.studentName}...</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-700 mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => generateSummary(true)}
            className="self-start sm:self-auto rounded-md border border-red-300 bg-white px-3 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-100 shrink-0"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {aiResult && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3 text-xs">
          <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wide text-teal-800">
              Narasi Performa Siswa
            </div>
            <p className="leading-relaxed text-slate-700">
              {aiResult.performanceNarrative}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-700">
              Perbandingan vs Rata-rata Kelas
            </div>
            <p className="leading-relaxed text-slate-700">
              {aiResult.classComparison}
            </p>
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-900">
              <BookOpenCheck className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
              Saran Remedial Topik Spesifik
            </div>
            <p className="leading-relaxed text-slate-800">
              {aiResult.remedialAdvice}
            </p>
            {aiResult.priorityTopics.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                {aiResult.priorityTopics.map((topic) => (
                  <span
                    key={topic}
                    className="rounded border border-amber-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-amber-900"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
