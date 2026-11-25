import type {
  AnswerSelection,
  GradedSubmission,
  KatrolConfig,
  LjkTemplate,
  OptionLetter,
  RankedStudentEntry,
  StudentSubmission,
} from '../types/ljk';

export const OPTION_LETTERS: OptionLetter[] = ['A', 'B', 'C', 'D', 'E'];

export function createDefaultKatrolConfig(): KatrolConfig {
  return {
    enabled: false,
    method: 'linear_minmax',
    targetMin: 68,
    targetMax: 100,
    fixedDelta: 10,
    curveExponent: 0.65,
    kkmFloorRatio: 0.75,
    rounding: 'round',
  };
}

export function clampScore(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, val));
}

export function roundScore(val: number, rounding: KatrolConfig['rounding']): number {
  const clamped = clampScore(val);
  if (rounding === 'round') return Math.round(clamped);
  if (rounding === 'ceil') return Math.ceil(clamped);
  return Math.round(clamped * 100) / 100;
}

export function gradeAnswers(
  answers: AnswerSelection[],
  template: LjkTemplate
): {
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  multipleCount: number;
  rawScore: number;
} {
  let correctCount = 0;
  let wrongCount = 0;
  let blankCount = 0;
  let multipleCount = 0;

  let earnedWeight = 0;
  let totalWeight = 0;

  for (let i = 0; i < template.questionCount; i++) {
    const q = template.questions[i];
    const weight = q?.weight && q.weight > 0 ? q.weight : 1;
    totalWeight += weight;

    const ans = answers[i] ?? null;
    if (ans === null) {
      blankCount++;
    } else if (ans === 'MULTIPLE') {
      multipleCount++;
      wrongCount++;
      if (template.wrongPenalty > 0) {
        earnedWeight -= weight * template.wrongPenalty;
      }
    } else if (q && ans === q.correctOption) {
      correctCount++;
      earnedWeight += weight;
    } else {
      wrongCount++;
      if (template.wrongPenalty > 0) {
        earnedWeight -= weight * template.wrongPenalty;
      }
    }
  }

  const rawScore =
    totalWeight > 0 ? Math.round(clampScore((earnedWeight / totalWeight) * 100) * 100) / 100 : 0;

  return {
    correctCount,
    wrongCount,
    blankCount,
    multipleCount,
    rawScore,
  };
}

export function applyKatrolToScore(
  rawScore: number,
  allRawScores: number[],
  passingScore: number,
  config: KatrolConfig
): number {
  if (!config.enabled || config.method === 'none') {
    return roundScore(rawScore, config.rounding);
  }

  let curved = rawScore;

  if (config.method === 'fixed_boost') {
    curved = rawScore + config.fixedDelta;
  } else if (config.method === 'sqrt_curve') {
    const exp = Math.max(0.2, Math.min(1, config.curveExponent || 0.5));
    const ratio = clampScore(rawScore) / 100;
    curved = Math.pow(ratio, exp) * 100;
  } else if (config.method === 'linear_minmax') {
    const tMin = clampScore(config.targetMin);
    const tMax = clampScore(Math.max(tMin, config.targetMax));
    const validScores = allRawScores.filter((s) => Number.isFinite(s));
    const minClass = validScores.length > 0 ? Math.min(...validScores) : rawScore;
    const maxClass = validScores.length > 0 ? Math.max(...validScores) : rawScore;

    if (maxClass - minClass < 0.0001) {
      // All students have identical raw score -> map to midpoint or targetMax if already high
      curved = rawScore >= tMax ? rawScore : (tMin + tMax) / 2;
    } else {
      const normalized = (rawScore - minClass) / (maxClass - minClass);
      curved = tMin + normalized * (tMax - tMin);
    }
  } else if (config.method === 'kkm_floor') {
    if (rawScore < passingScore) {
      const ratio = Math.max(0, Math.min(1, config.kkmFloorRatio));
      curved = rawScore + (passingScore - rawScore) * ratio;
    } else {
      // Slight proportional preservation above KKM so top performers keep rank order
      curved = rawScore;
    }
  }

  return roundScore(curved, config.rounding);
}

export function getPredicate(score: number, passingScore: number): 'A' | 'B' | 'C' | 'D' {
  if (score >= 90) return 'A';
  if (score >= Math.max(80, passingScore + 5)) return 'B';
  if (score >= passingScore) return 'C';
  return 'D';
}

export function gradeSubmissionsWithKatrol(
  submissions: StudentSubmission[],
  template: LjkTemplate,
  config: KatrolConfig
): GradedSubmission[] {
  const allRaw = submissions.map((s) => s.rawScore);

  return submissions.map((sub) => {
    const finalScore = applyKatrolToScore(sub.rawScore, allRaw, template.passingScore, config);
    const deltaScore = Math.round((finalScore - sub.rawScore) * 100) / 100;
    return {
      ...sub,
      finalScore,
      deltaScore,
      passedRaw: sub.rawScore >= template.passingScore,
      passedFinal: finalScore >= template.passingScore,
      predicate: getPredicate(finalScore, template.passingScore),
    };
  });
}

export function suggestRecommendedColumns(questionCount: number): 1 | 2 | 3 | 4 {
  if (questionCount <= 15) return 1;
  if (questionCount <= 40) return 2;
  if (questionCount <= 75) return 3;
  return 4;
}

export function computeStudentRankings(
  gradedSubmissions: GradedSubmission[]
): RankedStudentEntry[] {
  if (gradedSubmissions.length === 0) return [];

  const sorted = [...gradedSubmissions].sort((a, b) => {
    if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
    if (b.rawScore !== a.rawScore) return b.rawScore - a.rawScore;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return a.studentName.localeCompare(b.studentName, 'id');
  });

  const maxScore = sorted[0].finalScore;
  let currentRank = 1;

  return sorted.map((submission, index) => {
    if (index > 0 && submission.finalScore < sorted[index - 1].finalScore) {
      currentRank = index + 1;
    }
    return {
      rank: currentRank,
      submission,
      isHighestScore: submission.finalScore === maxScore,
    };
  });
}

export function getTopScorerIds(ranked: RankedStudentEntry[]): string[] {
  return ranked.filter((entry) => entry.isHighestScore).map((entry) => entry.submission.id);
}

export interface SubmissionFilterOptions {
  searchQuery: string;
  classFilter: string;
  statusFilter: 'all' | 'passed' | 'remedial';
}

export function filterGradedSubmissions(
  gradedSubmissions: GradedSubmission[],
  options: SubmissionFilterOptions
): GradedSubmission[] {
  const q = options.searchQuery.trim().toLowerCase();
  const isNumericQuery = /^\d+$/.test(q);
  const normalizedNumericQuery = isNumericQuery ? String(Number(q)) : '';

  return gradedSubmissions.filter((s) => {
    if (options.classFilter !== 'all' && s.className !== options.classFilter) return false;
    if (options.statusFilter === 'passed' && !s.passedFinal) return false;
    if (options.statusFilter === 'remedial' && s.passedFinal) return false;

    if (q) {
      const matchName = s.studentName.toLowerCase().includes(q);
      const matchId = s.studentId.toLowerCase().includes(q);
      const absenRaw = (s.attendanceNumber ?? '').trim().toLowerCase();
      const matchAbsenText = absenRaw.includes(q);
      const matchAbsenNumeric =
        isNumericQuery && absenRaw !== '' && /^\d+$/.test(absenRaw)
          ? String(Number(absenRaw)) === normalizedNumericQuery
          : false;

      if (!matchName && !matchId && !matchAbsenText && !matchAbsenNumeric) {
        return false;
      }
    }

    return true;
  });
}

export function calculateSmartKatrolConfig(
  rawScores: number[],
  targetMean: number,
  passingScore: number
): KatrolConfig {
  const valid = rawScores.filter((s) => Number.isFinite(s));
  const base = createDefaultKatrolConfig();
  if (valid.length === 0) return base;

  const minRaw = Math.min(...valid);
  const maxRaw = Math.max(...valid);
  const meanRaw = valid.reduce((a, b) => a + b, 0) / valid.length;

  const tMin = Math.max(45, Math.min(75, Math.round(passingScore - (passingScore > 70 ? 10 : 5))));
  const tMean = Math.max(tMin + 5, Math.min(92, targetMean));

  let targetMinCalculated = tMin;
  let targetMaxCalculated = 100;

  if (maxRaw - minRaw > 0.5) {
    const slope = (tMean - tMin) / Math.max(1, meanRaw - minRaw);
    const intercept = tMean - slope * meanRaw;
    const estMax = Math.round(slope * maxRaw + intercept);
    targetMaxCalculated = Math.max(85, Math.min(100, estMax));
  } else {
    targetMinCalculated = Math.max(60, passingScore);
    targetMaxCalculated = 100;
  }

  return {
    ...base,
    enabled: true,
    method: 'linear_minmax',
    targetMin: targetMinCalculated,
    targetMax: targetMaxCalculated,
    rounding: 'round',
  };
}
