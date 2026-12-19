import type {
  GradedSubmission,
  KatrolConfig,
  LearningSummary,
  LjkTemplate,
  StudentAiSummaryPayload,
  StudentAiSummaryResult,
  StudentAiSummaryTopicStat,
} from '../types/ljk';
import { buildStudentAnswerDetails } from './scoring';

export function buildStudentAiSummaryPayload(
  submission: GradedSubmission,
  template: LjkTemplate,
  summary: LearningSummary,
  katrolConfig: KatrolConfig
): StudentAiSummaryPayload {
  const details = buildStudentAnswerDetails(submission.answers, template);
  const allNull = submission.answers.every(
    (a) => a === null || (Array.isArray(a) && a.length === 0)
  );
  const hasPerQuestionData = !(
    allNull &&
    (submission.correctCount > 0 || submission.wrongCount > 0)
  );

  let topicBreakdown: StudentAiSummaryTopicStat[] = [];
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
    totalQuestions: template.questionCount,
    classMeanFinal: summary.finalMean,
    classMeanRaw: summary.rawMean,
    classPassRate: summary.finalPassRate,
    katrolEnabled: katrolConfig.enabled,
    hasPerQuestionData,
    topicBreakdown,
    wrongQuestionNumbers: hasPerQuestionData ? details.wrongNumbers : [],
  };
}

export function getStudentAiSummarySignature(
  submission: GradedSubmission,
  template: LjkTemplate,
  summary: LearningSummary,
  katrolConfig: KatrolConfig
): string {
  return [
    submission.id,
    submission.rawScore,
    submission.finalScore,
    submission.correctCount,
    submission.wrongCount,
    template.id,
    template.passingScore,
    summary.finalMean,
    katrolConfig.enabled ? katrolConfig.method : 'off',
  ].join('|');
}

// Concurrency-limited request queue (max 2 concurrent) to avoid burst rate limits
const MAX_CONCURRENT = 2;
let activeCount = 0;
const waitQueue: Array<() => void> = [];

function acquireSlot(): Promise<void> {
  if (activeCount < MAX_CONCURRENT) {
    activeCount++;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waitQueue.push(() => {
      activeCount++;
      resolve();
    });
  });
}

function releaseSlot(): void {
  activeCount = Math.max(0, activeCount - 1);
  const next = waitQueue.shift();
  if (next) next();
}

export async function fetchStudentAiSummary(
  payload: StudentAiSummaryPayload
): Promise<StudentAiSummaryResult> {
  await acquireSlot();
  try {
    const res = await fetch('/api/student-ai-summary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = (await res.json().catch(() => ({}))) as {
      summary?: StudentAiSummaryResult;
      error?: string;
    };

    if (!res.ok || !data.summary) {
      throw new Error(
        data.error || `Gagal menghasilkan ringkasan AI (HTTP ${res.status}).`
      );
    }

    return data.summary;
  } finally {
    releaseSlot();
  }
}
