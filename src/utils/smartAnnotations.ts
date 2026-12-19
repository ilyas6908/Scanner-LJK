import type {
  GradedSubmission,
  LjkTemplate,
  SmartAnnotationPayload,
  SmartAnnotationResult,
  SmartAnnotationWrongItemDetail,
  StudentAiSummaryTopicStat,
} from '../types/ljk';
import { buildStudentAnswerDetails, getQuestionTypeLabel } from './scoring';

export function buildSmartAnnotationPayload(
  submission: GradedSubmission,
  template: LjkTemplate
): SmartAnnotationPayload {
  const details = buildStudentAnswerDetails(submission.answers, template);
  const allNull = submission.answers.every(
    (a) => a === null || (Array.isArray(a) && a.length === 0)
  );
  const hasPerQuestionData = !(
    allNull &&
    (submission.correctCount > 0 || submission.wrongCount > 0)
  );

  let topicBreakdown: StudentAiSummaryTopicStat[] = [];
  let masteredTopics: string[] = [];
  let wrongItems: SmartAnnotationWrongItemDetail[] = [];

  if (hasPerQuestionData) {
    topicBreakdown = details.topicBreakdown
      .map((tb) => ({
        topic: tb.topic,
        correct: tb.correct,
        total: tb.total,
        wrongCount: Math.max(0, tb.total - tb.correct),
        accuracy: tb.accuracy,
      }))
      .sort((a, b) => {
        if (b.wrongCount !== a.wrongCount) return b.wrongCount - a.wrongCount;
        return a.accuracy - b.accuracy;
      });

    masteredTopics = details.topicBreakdown
      .filter((tb) => tb.total > 0 && tb.accuracy >= template.passingScore)
      .sort((a, b) => {
        if (b.accuracy !== a.accuracy) return b.accuracy - a.accuracy;
        return b.total - a.total;
      })
      .map((tb) => `${tb.topic} (${tb.correct}/${tb.total}, ${tb.accuracy}%)`);

    wrongItems = details.items
      .filter((it) => it.status !== 'correct')
      .slice(0, 30)
      .map((it) => ({
        displayNumber: it.displayNumber,
        topic: it.topic,
        questionType: getQuestionTypeLabel(it.questionType),
        status: it.status === 'blank' ? 'blank' : it.status === 'multiple' ? 'multiple' : 'wrong',
        studentAnswer: it.studentAnswerDisplay,
        correctKey: it.correctKeyDisplay,
      }));
  }

  return {
    studentName: submission.studentName,
    className: submission.className || template.className,
    subject: template.subject,
    examName: template.name,
    rawScore: submission.rawScore,
    finalScore: submission.finalScore,
    passingScore: template.passingScore,
    passedFinal: submission.passedFinal,
    correctCount: submission.correctCount,
    wrongCount: submission.wrongCount,
    blankCount: submission.blankCount,
    multipleCount: submission.multipleCount,
    totalQuestions: template.questionCount,
    hasPerQuestionData,
    topicBreakdown,
    masteredTopics,
    wrongItems,
  };
}

export function getSmartAnnotationSignature(
  submission: GradedSubmission,
  template: LjkTemplate
): string {
  const answersFingerprint = submission.answers
    .map((a) => (Array.isArray(a) ? a.join('+') : a ?? '_'))
    .join(',');

  return [
    submission.id,
    submission.rawScore,
    submission.finalScore,
    submission.correctCount,
    submission.wrongCount,
    submission.blankCount,
    submission.multipleCount,
    template.id,
    template.passingScore,
    template.updatedAt,
    answersFingerprint,
  ].join('|');
}

const CHUNK_SIZE = 6;
const MAX_CONCURRENT = 2;

async function fetchAnnotationChunk(
  chunk: Array<{ id: string; payload: SmartAnnotationPayload }>
): Promise<Record<string, SmartAnnotationResult>> {
  const res = await fetch('/api/student-smart-annotations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: chunk }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    annotations?: Record<string, SmartAnnotationResult>;
    error?: string;
  };

  if (!res.ok || !data.annotations) {
    throw new Error(
      data.error || `Gagal menghasilkan Smart Annotations AI (HTTP ${res.status}).`
    );
  }

  return data.annotations;
}

export async function fetchSmartAnnotations(
  items: Array<{ id: string; payload: SmartAnnotationPayload }>,
  onChunkComplete?: (partial: Record<string, SmartAnnotationResult>) => void
): Promise<Record<string, SmartAnnotationResult>> {
  if (items.length === 0) return {};

  const chunks: Array<Array<{ id: string; payload: SmartAnnotationPayload }>> = [];
  for (let i = 0; i < items.length; i += CHUNK_SIZE) {
    chunks.push(items.slice(i, i + CHUNK_SIZE));
  }

  const merged: Record<string, SmartAnnotationResult> = {};
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (nextIndex < chunks.length) {
      const idx = nextIndex++;
      const result = await fetchAnnotationChunk(chunks[idx]);
      Object.assign(merged, result);
      onChunkComplete?.(result);
    }
  }

  const workerCount = Math.min(MAX_CONCURRENT, chunks.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return merged;
}
