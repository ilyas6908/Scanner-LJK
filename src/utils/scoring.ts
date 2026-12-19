import type {
  AnswerSelection,
  ClassAverageStat,
  ClassRelativeComparison,
  GradedSubmission,
  KatrolConfig,
  LjkTemplate,
  OptionLetter,
  PgComplexScoringMode,
  QuestionKeyItem,
  QuestionType,
  QuestionTypeScoringRule,
  RankedStudentEntry,
  RelativePerformanceStatus,
  StudentSubmission,
  TemplateScoringConfig,
} from '../types/ljk';

export const OPTION_LETTERS: OptionLetter[] = ['A', 'B', 'C', 'D', 'E'];

export function getOptionDisplayLabel(
  option: OptionLetter,
  optionType: QuestionKeyItem['optionType'] = 'ABCD'
): string {
  if (optionType === '1234') {
    const map: Record<OptionLetter, string> = { A: '1', B: '2', C: '3', D: '4', E: '5' };
    return map[option] ?? option;
  }
  if (optionType === 'BS') {
    return option === 'A' ? 'B' : option === 'B' ? 'S' : option;
  }
  return option;
}

export const ALL_QUESTION_TYPES: QuestionType[] = [
  'pg_single',
  'pg_complex',
  'true_false',
  'matching',
  'short_answer',
  'essay',
];

export function resolveQuestionType(q?: Partial<QuestionKeyItem>): QuestionType {
  if (q?.questionType) return q.questionType;
  if (q?.optionType === 'BS') return 'true_false';
  if (q?.allowMultipleAnswers) return 'pg_complex';
  return 'pg_single';
}

export function getQuestionTypeLabel(type?: QuestionKeyItem['questionType']): string {
  switch (type) {
    case 'pg_complex':
      return 'PG Kompleks';
    case 'true_false':
      return 'Benar / Salah';
    case 'matching':
      return 'Menjodohkan';
    case 'short_answer':
      return 'Isian Singkat';
    case 'essay':
      return 'Uraian';
    default:
      return 'Pilihan Ganda';
  }
}

export function getDefaultQuestionTypeScoringRule(
  qType: QuestionType
): QuestionTypeScoringRule {
  switch (qType) {
    case 'pg_complex':
      return { pointsPerQuestion: 2, wrongPenalty: 0, pgComplexMode: 'exact' };
    case 'true_false':
      return { pointsPerQuestion: 1, wrongPenalty: 0 };
    case 'matching':
      return { pointsPerQuestion: 2, wrongPenalty: 0 };
    case 'short_answer':
      return { pointsPerQuestion: 2, wrongPenalty: 0 };
    case 'essay':
      return { pointsPerQuestion: 5, wrongPenalty: 0 };
    default:
      return { pointsPerQuestion: 1, wrongPenalty: 0 };
  }
}

export function createDefaultScoringConfig(
  template?: Pick<LjkTemplate, 'questions' | 'wrongPenalty' | 'scoringConfig'>
): TemplateScoringConfig {
  const existing = template?.scoringConfig;
  const rulesByType: Partial<Record<QuestionType, QuestionTypeScoringRule>> = {};
  for (const qType of ALL_QUESTION_TYPES) {
    const base = getDefaultQuestionTypeScoringRule(qType);
    const saved = existing?.rulesByType?.[qType];
    const matchingQuestions = template?.questions?.filter((q) => resolveQuestionType(q) === qType) ?? [];
    const inferredPoints =
      saved?.pointsPerQuestion && saved.pointsPerQuestion > 0
        ? saved.pointsPerQuestion
        : matchingQuestions.length > 0 && matchingQuestions[0].weight > 0
          ? matchingQuestions[0].weight
          : base.pointsPerQuestion;
    rulesByType[qType] = {
      pointsPerQuestion: inferredPoints,
      wrongPenalty:
        saved?.wrongPenalty !== undefined && saved.wrongPenalty >= 0
          ? saved.wrongPenalty
          : base.wrongPenalty,
      ...(qType === 'pg_complex'
        ? { pgComplexMode: saved?.pgComplexMode ?? base.pgComplexMode ?? 'exact' }
        : {}),
    };
  }
  return {
    scaleMode: existing?.scaleMode ?? 'normalized_100',
    rulesByType,
  };
}

export function getEffectiveQuestionScoringRule(
  q: QuestionKeyItem | undefined,
  template: Pick<LjkTemplate, 'wrongPenalty' | 'scoringConfig'>
): {
  questionType: QuestionType;
  points: number;
  wrongPenalty: number;
  pgComplexMode: PgComplexScoringMode;
} {
  const questionType = resolveQuestionType(q);
  const typeRule = template.scoringConfig?.rulesByType?.[questionType];
  const points =
    typeRule && Number.isFinite(typeRule.pointsPerQuestion) && typeRule.pointsPerQuestion > 0
      ? typeRule.pointsPerQuestion
      : q?.weight && q.weight > 0
        ? q.weight
        : 1;
  const wrongPenalty =
    typeRule && Number.isFinite(typeRule.wrongPenalty) && typeRule.wrongPenalty >= 0
      ? typeRule.wrongPenalty
      : template.wrongPenalty > 0
        ? points * template.wrongPenalty
        : 0;
  const pgComplexMode: PgComplexScoringMode =
    template.scoringConfig?.rulesByType?.pg_complex?.pgComplexMode ?? 'exact';

  return { questionType, points, wrongPenalty, pgComplexMode };
}

export interface QuestionTypePointsBreakdown {
  questionType: QuestionType;
  label: string;
  count: number;
  pointsPerQuestion: number;
  wrongPenalty: number;
  subtotalPoints: number;
  pgComplexMode?: PgComplexScoringMode;
}

export function computeTemplateMaxPointsSummary(template: LjkTemplate): {
  totalMaxPoints: number;
  scaleMode: TemplateScoringConfig['scaleMode'];
  breakdown: QuestionTypePointsBreakdown[];
} {
  const counts = new Map<QuestionType, number>();
  for (let i = 0; i < template.questionCount; i++) {
    const qType = resolveQuestionType(template.questions[i]);
    counts.set(qType, (counts.get(qType) ?? 0) + 1);
  }

  const resolvedConfig = createDefaultScoringConfig(template);
  const breakdown: QuestionTypePointsBreakdown[] = [];
  let totalMaxPoints = 0;

  for (const qType of ALL_QUESTION_TYPES) {
    const count = counts.get(qType) ?? 0;
    const rule = resolvedConfig.rulesByType[qType] ?? getDefaultQuestionTypeScoringRule(qType);
    const subtotalPoints = Math.round(count * rule.pointsPerQuestion * 100) / 100;
    totalMaxPoints += subtotalPoints;
    breakdown.push({
      questionType: qType,
      label: getQuestionTypeLabel(qType),
      count,
      pointsPerQuestion: rule.pointsPerQuestion,
      wrongPenalty: rule.wrongPenalty,
      subtotalPoints,
      pgComplexMode: qType === 'pg_complex' ? rule.pgComplexMode ?? 'exact' : undefined,
    });
  }

  return {
    totalMaxPoints: Math.round(totalMaxPoints * 100) / 100,
    scaleMode: resolvedConfig.scaleMode,
    breakdown,
  };
}

export function getQuestionDisplayLabel(q: QuestionKeyItem, index: number): string {
  const num = q.displayNumber ?? q.number ?? index + 1;
  return q.sectionLabel ? `${q.sectionLabel} ${num}` : String(num).padStart(2, '0');
}

export function getQuestionCorrectOptions(
  q?: Pick<QuestionKeyItem, 'correctOption' | 'correctOptions' | 'allowMultipleAnswers'>
): OptionLetter[] {
  if (!q) return ['A'];
  if (q.allowMultipleAnswers && Array.isArray(q.correctOptions) && q.correctOptions.length > 0) {
    const unique = Array.from(new Set(q.correctOptions));
    return OPTION_LETTERS.filter((o) => unique.includes(o));
  }
  return [q.correctOption];
}

export function isAnswerOptionSelected(ans: AnswerSelection, opt: OptionLetter): boolean {
  if (Array.isArray(ans)) return ans.includes(opt);
  return ans === opt;
}

export function isSelectionCorrect(ans: AnswerSelection, q?: QuestionKeyItem): boolean {
  if (!q || ans === null || ans === 'MULTIPLE') return false;
  if (q.questionType === 'short_answer' || q.questionType === 'essay') {
    if (typeof ans !== 'string' || !q.correctTextAnswer) return false;
    return ans.trim().toLowerCase() === q.correctTextAnswer.trim().toLowerCase();
  }
  if (q.questionType === 'matching' && q.correctTextAnswer?.trim()) {
    if (typeof ans === 'string') {
      return ans.trim().toLowerCase() === q.correctTextAnswer.trim().toLowerCase();
    }
    return false;
  }
  if (q.allowMultipleAnswers) {
    const selected = Array.isArray(ans) ? Array.from(new Set(ans)) : [ans];
    if (selected.length === 0) return false;
    const expected = getQuestionCorrectOptions(q);
    return selected.length === expected.length && expected.every((k) => selected.includes(k));
  }
  if (Array.isArray(ans)) {
    return ans.length === 1 && ans[0] === q.correctOption;
  }
  return ans === q.correctOption;
}

export function formatQuestionKeyDisplay(q: QuestionKeyItem): string {
  if (q.questionType === 'short_answer' || q.questionType === 'essay') {
    return q.correctTextAnswer?.trim() || (q.questionType === 'essay' ? 'Rubrik Uraian' : '—');
  }
  if (q.questionType === 'matching' && q.correctTextAnswer?.trim()) {
    return q.correctTextAnswer.trim();
  }
  if (q.optionType === 'BS') {
    return q.correctOption === 'A' ? 'Benar' : 'Salah';
  }
  const keys = getQuestionCorrectOptions(q);
  return keys.map((k) => getOptionDisplayLabel(k, q.optionType)).join(', ');
}

export type AnswerItemStatus = 'correct' | 'wrong' | 'blank' | 'multiple';

export interface StudentQuestionDetail {
  questionIndex: number;
  displayNumber: string;
  sectionLabel?: string;
  questionType: QuestionKeyItem['questionType'];
  topic: string;
  studentAnswerDisplay: string;
  correctKeyDisplay: string;
  status: AnswerItemStatus;
}

export interface StudentTopicBreakdown {
  topic: string;
  correct: number;
  total: number;
  accuracy: number;
}

export function formatStudentAnswerDisplay(
  ans: AnswerSelection,
  q?: QuestionKeyItem
): string {
  if (ans === null || (Array.isArray(ans) && ans.length === 0)) return '—';
  if (ans === 'MULTIPLE') return 'Ganda';
  if (Array.isArray(ans)) {
    return ans.map((o) => getOptionDisplayLabel(o, q?.optionType)).join(', ');
  }
  if (q?.questionType === 'short_answer' || q?.questionType === 'essay') {
    return String(ans);
  }
  if (q?.questionType === 'matching' && q.correctTextAnswer?.trim()) {
    return String(ans);
  }
  if (q?.optionType === 'BS') {
    if (ans === 'A') return 'Benar';
    if (ans === 'B') return 'Salah';
  }
  if (OPTION_LETTERS.includes(ans as OptionLetter)) {
    return getOptionDisplayLabel(ans as OptionLetter, q?.optionType);
  }
  return String(ans);
}

export function buildStudentAnswerDetails(
  answers: AnswerSelection[],
  template: LjkTemplate
): {
  items: StudentQuestionDetail[];
  topicBreakdown: StudentTopicBreakdown[];
  wrongNumbers: string[];
} {
  const items: StudentQuestionDetail[] = [];
  const topicMap = new Map<string, { correct: number; total: number }>();
  const wrongNumbers: string[] = [];

  for (let i = 0; i < template.questionCount; i++) {
    const q = template.questions[i] ?? {
      number: i + 1,
      correctOption: 'A' as OptionLetter,
      topic: 'Umum',
      weight: 1,
    };
    const ans = answers[i] ?? null;
    const isBlank = ans === null || (Array.isArray(ans) && ans.length === 0);

    let status: AnswerItemStatus;
    if (isBlank) {
      status = 'blank';
    } else if (ans === 'MULTIPLE') {
      status = 'multiple';
    } else if (isSelectionCorrect(ans, q)) {
      status = 'correct';
    } else {
      status = 'wrong';
    }

    const displayNumber = getQuestionDisplayLabel(q, i);
    if (status === 'wrong' || status === 'multiple') {
      wrongNumbers.push(displayNumber);
    }

    const topicName = q.topic || 'Umum';
    const curTopic = topicMap.get(topicName) ?? { correct: 0, total: 0 };
    curTopic.total += 1;
    if (status === 'correct') curTopic.correct += 1;
    topicMap.set(topicName, curTopic);

    items.push({
      questionIndex: i,
      displayNumber,
      sectionLabel: q.sectionLabel,
      questionType: q.questionType ?? 'pg_single',
      topic: topicName,
      studentAnswerDisplay: formatStudentAnswerDisplay(ans, q),
      correctKeyDisplay: formatQuestionKeyDisplay(q),
      status,
    });
  }

  const topicBreakdown: StudentTopicBreakdown[] = Array.from(topicMap.entries()).map(
    ([topic, stat]) => ({
      topic,
      correct: stat.correct,
      total: stat.total,
      accuracy: stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0,
    })
  );

  return { items, topicBreakdown, wrongNumbers };
}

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
    const { questionType, points, wrongPenalty, pgComplexMode } =
      getEffectiveQuestionScoringRule(q, template);
    totalWeight += points;

    const ans = answers[i] ?? null;
    const isBlank = ans === null || (Array.isArray(ans) && ans.length === 0);
    if (isBlank) {
      blankCount++;
    } else if (ans === 'MULTIPLE') {
      multipleCount++;
      wrongCount++;
      if (wrongPenalty > 0) {
        earnedWeight -= wrongPenalty;
      }
    } else if (isSelectionCorrect(ans, q)) {
      correctCount++;
      earnedWeight += points;
    } else if (
      questionType === 'pg_complex' &&
      pgComplexMode === 'partial' &&
      q?.allowMultipleAnswers
    ) {
      const selected = Array.isArray(ans)
        ? Array.from(new Set(ans))
        : OPTION_LETTERS.includes(ans as OptionLetter)
          ? [ans as OptionLetter]
          : [];
      const expected = getQuestionCorrectOptions(q);
      const hits = selected.filter((opt) => expected.includes(opt)).length;
      const falseHits = selected.filter((opt) => !expected.includes(opt)).length;
      const ratio = expected.length > 0 ? Math.max(0, (hits - falseHits) / expected.length) : 0;

      if (ratio > 0) {
        earnedWeight += points * ratio;
        // Not fully right, count as wrong for accuracy stats unless 100% matched above
        wrongCount++;
      } else {
        wrongCount++;
        if (wrongPenalty > 0) {
          earnedWeight -= wrongPenalty;
        }
      }
    } else {
      wrongCount++;
      if (wrongPenalty > 0) {
        earnedWeight -= wrongPenalty;
      }
    }
  }

  const scaleMode = template.scoringConfig?.scaleMode ?? 'normalized_100';
  const rawScore =
    scaleMode === 'sum_points'
      ? Math.round(clampScore(earnedWeight) * 100) / 100
      : totalWeight > 0
        ? Math.round(clampScore((earnedWeight / totalWeight) * 100) * 100) / 100
        : 0;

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

export function getTopRankedEntries(
  rankedOrGraded: RankedStudentEntry[] | GradedSubmission[],
  maxRank = 10
): RankedStudentEntry[] {
  if (rankedOrGraded.length === 0) return [];
  const first = rankedOrGraded[0] as RankedStudentEntry | GradedSubmission;
  const ranked: RankedStudentEntry[] =
    'rank' in first && 'submission' in first
      ? (rankedOrGraded as RankedStudentEntry[])
      : computeStudentRankings(rankedOrGraded as GradedSubmission[]);

  return ranked.filter((entry) => entry.rank <= maxRank);
}

export function buildRankLookupBySubmissionId(
  ranked: RankedStudentEntry[]
): Map<string, RankedStudentEntry> {
  const map = new Map<string, RankedStudentEntry>();
  for (const entry of ranked) {
    map.set(entry.submission.id, entry);
  }
  return map;
}

export function computeClassScoreAverages(
  gradedSubmissions: GradedSubmission[],
  fallbackClassName = 'Umum'
): Record<string, ClassAverageStat> {
  const buckets = new Map<string, { rawSum: number; finalSum: number; count: number }>();

  for (const s of gradedSubmissions) {
    const cls = (s.className || fallbackClassName || 'Umum').trim();
    const cur = buckets.get(cls) ?? { rawSum: 0, finalSum: 0, count: 0 };
    cur.rawSum += s.rawScore;
    cur.finalSum += s.finalScore;
    cur.count += 1;
    buckets.set(cls, cur);
  }

  const result: Record<string, ClassAverageStat> = {};
  for (const [cls, stat] of buckets.entries()) {
    result[cls] = {
      className: cls,
      studentCount: stat.count,
      rawMean: Math.round((stat.rawSum / stat.count) * 10) / 10,
      finalMean: Math.round((stat.finalSum / stat.count) * 10) / 10,
    };
  }
  return result;
}

export function compareStudentToClassAverage(
  submission: GradedSubmission,
  classAverages: Record<string, ClassAverageStat>,
  fallbackClassName = 'Umum'
): ClassRelativeComparison {
  const cls = (submission.className || fallbackClassName || 'Umum').trim();
  const stat = classAverages[cls];
  const classMeanFinal = stat ? stat.finalMean : Math.round(submission.finalScore * 10) / 10;
  const classMeanRaw = stat ? stat.rawMean : Math.round(submission.rawScore * 10) / 10;
  const deltaFromClassMean = Math.round((submission.finalScore - classMeanFinal) * 10) / 10;

  let status: RelativePerformanceStatus;
  let label: string;
  if (Math.abs(deltaFromClassMean) < 0.05) {
    status = 'equal';
    label = 'Sesuai Rata-rata';
  } else if (deltaFromClassMean > 0) {
    status = 'above';
    label = 'Di Atas Rata-rata';
  } else {
    status = 'below';
    label = 'Di Bawah Rata-rata';
  }

  return {
    className: cls,
    classMeanFinal,
    classMeanRaw,
    deltaFromClassMean: Math.abs(deltaFromClassMean) < 0.05 ? 0 : deltaFromClassMean,
    status,
    label,
  };
}

export interface SubmissionFilterOptions {
  searchQuery: string;
  classFilter: string;
  statusFilter: 'all' | 'passed' | 'remedial';
  relativeFilter?: 'all' | RelativePerformanceStatus;
  classAverages?: Record<string, ClassAverageStat>;
  fallbackClassName?: string;
}

export function filterGradedSubmissions(
  gradedSubmissions: GradedSubmission[],
  options: SubmissionFilterOptions
): GradedSubmission[] {
  const q = options.searchQuery.trim().toLowerCase();
  const isNumericQuery = /^\d+$/.test(q);
  const normalizedNumericQuery = isNumericQuery ? String(Number(q)) : '';
  const relFilter = options.relativeFilter ?? 'all';
  const averages =
    relFilter !== 'all'
      ? options.classAverages ??
        computeClassScoreAverages(gradedSubmissions, options.fallbackClassName)
      : null;

  return gradedSubmissions.filter((s) => {
    if (options.classFilter !== 'all' && s.className !== options.classFilter) return false;
    if (options.statusFilter === 'passed' && !s.passedFinal) return false;
    if (options.statusFilter === 'remedial' && s.passedFinal) return false;

    if (relFilter !== 'all' && averages) {
      const cmp = compareStudentToClassAverage(s, averages, options.fallbackClassName);
      if (cmp.status !== relFilter) return false;
    }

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
