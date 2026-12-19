import type {
  DifficultTopicClassStat,
  DifficultTopicEntry,
  DifficultyLabel,
  DiscriminationLabel,
  DistributionBucket,
  DistractorStat,
  ExecutiveSummaryData,
  GradedSubmission,
  ItemAnalysisResult,
  ItemStatusLabel,
  KatrolConfig,
  KurmerClassSummary,
  KurmerEnrichmentRow,
  KurmerFollowUpStatus,
  KurmerItemCategory,
  KurmerItemRecommendation,
  KurmerItemSummary,
  KurmerMatrixRow,
  KurmerRemedialRow,
  KurmerReportBundle,
  KurmerResolvedMeta,
  LearningSummary,
  LjkTemplate,
  OptionLetter,
  RemedialCalendarAutoConfig,
  RemedialCalendarSession,
  RemedialPlanReport,
  RemedialSessionStudent,
  RemedialStudentEntry,
  RemedialTopicNeed,
  RemedialWeakTopic,
  SchoolIdentity,
  StudentSubmission,
  TopicAnalysisResult,
  TrendMode,
  TrendPoint,
} from '../types/ljk';
import {
  OPTION_LETTERS,
  buildStudentAnswerDetails,
  createDefaultKatrolConfig,
  formatQuestionKeyDisplay,
  formatStudentAnswerDisplay,
  getQuestionCorrectOptions,
  getQuestionDisplayLabel,
  gradeSubmissionsWithKatrol,
  isSelectionCorrect,
} from './scoring';

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 100) / 100;
  }
  return Math.round(sorted[mid] * 100) / 100;
}

function computeStdDev(values: number[], mean: number): number {
  if (values.length <= 1) return 0;
  const variance =
    values.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / values.length;
  return Math.round(Math.sqrt(variance) * 100) / 100;
}

export function computeLearningSummary(
  submissions: StudentSubmission[],
  template: LjkTemplate,
  katrolConfig: KatrolConfig
): LearningSummary {
  const graded: GradedSubmission[] = gradeSubmissionsWithKatrol(
    submissions,
    template,
    katrolConfig
  );

  const n = graded.length;
  const rawScores = graded.map((s) => s.rawScore);
  const finalScores = graded.map((s) => s.finalScore);

  const rawMean = n > 0 ? Math.round((rawScores.reduce((a, b) => a + b, 0) / n) * 100) / 100 : 0;
  const finalMean =
    n > 0 ? Math.round((finalScores.reduce((a, b) => a + b, 0) / n) * 100) / 100 : 0;

  const rawPassCount = graded.filter((s) => s.passedRaw).length;
  const finalPassCount = graded.filter((s) => s.passedFinal).length;

  const buckets: DistributionBucket[] = [
    { label: '0–49', min: 0, max: 49.999, rawCount: 0, finalCount: 0 },
    { label: '50–59', min: 50, max: 59.999, rawCount: 0, finalCount: 0 },
    { label: '60–69', min: 60, max: 69.999, rawCount: 0, finalCount: 0 },
    { label: '70–79', min: 70, max: 79.999, rawCount: 0, finalCount: 0 },
    { label: '80–89', min: 80, max: 89.999, rawCount: 0, finalCount: 0 },
    { label: '90–100', min: 90, max: 100.01, rawCount: 0, finalCount: 0 },
  ];

  for (const s of graded) {
    for (const b of buckets) {
      if (s.rawScore >= b.min && s.rawScore <= b.max) b.rawCount++;
      if (s.finalScore >= b.min && s.finalScore <= b.max) b.finalCount++;
    }
  }

  // Topic / KD mastery
  const topicMap = new Map<string, { qCount: number; correctTotal: number; attempts: number }>();
  for (let i = 0; i < template.questionCount; i++) {
    const q = template.questions[i];
    const topicName = q?.topic?.trim() || 'Umum';
    if (!topicMap.has(topicName)) {
      topicMap.set(topicName, { qCount: 0, correctTotal: 0, attempts: 0 });
    }
    const entry = topicMap.get(topicName)!;
    entry.qCount++;
    for (const sub of submissions) {
      entry.attempts++;
      if (isSelectionCorrect(sub.answers[i] ?? null, q)) {
        entry.correctTotal++;
      }
    }
  }

  const topicAnalysis: TopicAnalysisResult[] = Array.from(topicMap.entries()).map(
    ([topic, data]) => {
      const avg = data.attempts > 0 ? Math.round((data.correctTotal / data.attempts) * 1000) / 10 : 0;
      const masteryStatus: TopicAnalysisResult['masteryStatus'] =
        avg >= template.passingScore
          ? 'Tuntas'
          : avg >= Math.max(50, template.passingScore - 15)
            ? 'Perlu Penguatan'
            : 'Remedial';
      return {
        topic,
        questionCount: data.qCount,
        averageAccuracy: avg,
        masteryStatus,
      };
    }
  );

  return {
    totalStudents: n,
    rawMean,
    finalMean,
    rawMedian: computeMedian(rawScores),
    finalMedian: computeMedian(finalScores),
    rawStdDev: computeStdDev(rawScores, rawMean),
    finalStdDev: computeStdDev(finalScores, finalMean),
    rawMin: n > 0 ? Math.min(...rawScores) : 0,
    rawMax: n > 0 ? Math.max(...rawScores) : 0,
    finalMin: n > 0 ? Math.min(...finalScores) : 0,
    finalMax: n > 0 ? Math.max(...finalScores) : 0,
    rawPassCount,
    finalPassCount,
    rawPassRate: n > 0 ? Math.round((rawPassCount / n) * 1000) / 10 : 0,
    finalPassRate: n > 0 ? Math.round((finalPassCount / n) * 1000) / 10 : 0,
    distribution: buckets,
    topicAnalysis,
  };
}

export function classifyDifficulty(p: number): DifficultyLabel {
  if (p < 0.3) return 'Sukar';
  if (p <= 0.7) return 'Sedang';
  return 'Mudah';
}

export function classifyDiscrimination(d: number): DiscriminationLabel {
  if (d >= 0.4) return 'Sangat Baik';
  if (d >= 0.3) return 'Baik';
  if (d >= 0.2) return 'Cukup';
  return 'Jelek';
}

export function computeItemAnalysis(
  submissions: StudentSubmission[],
  template: LjkTemplate
): ItemAnalysisResult[] {
  const n = submissions.length;
  const activeOptions: OptionLetter[] = OPTION_LETTERS.slice(0, template.optionCount);

  // Upper 27% & Lower 27% groups for Discrimination Index (D)
  const sortedByScore = [...submissions].sort((a, b) => b.rawScore - a.rawScore);
  const groupSize = n >= 4 ? Math.max(1, Math.round(n * 0.27)) : Math.floor(n / 2);
  const upperGroup = sortedByScore.slice(0, groupSize);
  const lowerGroup = sortedByScore.slice(Math.max(0, n - groupSize));

  const results: ItemAnalysisResult[] = [];

  for (let i = 0; i < template.questionCount; i++) {
    const q = template.questions[i];
    const correctOpt = q?.correctOption ?? 'A';
    const correctOpts = getQuestionCorrectOptions(q);
    const topic = q?.topic?.trim() || 'Umum';

    let correctCount = 0;
    let blankCount = 0;
    let multipleCount = 0;
    const optionCounts: Record<OptionLetter, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };

    for (const sub of submissions) {
      const ans = sub.answers[i] ?? null;
      if (ans === null || (Array.isArray(ans) && ans.length === 0)) {
        blankCount++;
      } else if (ans === 'MULTIPLE') {
        multipleCount++;
      } else if (Array.isArray(ans)) {
        for (const o of ans) {
          optionCounts[o] = (optionCounts[o] ?? 0) + 1;
        }
        if (isSelectionCorrect(ans, q)) {
          correctCount++;
        }
      } else {
        if (ans in optionCounts) {
          const optKey = ans as OptionLetter;
          optionCounts[optKey] = (optionCounts[optKey] ?? 0) + 1;
        }
        if (isSelectionCorrect(ans, q)) {
          correctCount++;
        }
      }
    }

    const difficultyIndex = n > 0 ? Math.round((correctCount / n) * 1000) / 1000 : 0;

    let discriminationIndex = 0;
    if (n >= 2 && groupSize > 0) {
      const upperCorrect = upperGroup.filter((s) => isSelectionCorrect(s.answers[i] ?? null, q)).length;
      const lowerCorrect = lowerGroup.filter((s) => isSelectionCorrect(s.answers[i] ?? null, q)).length;
      discriminationIndex =
        Math.round((upperCorrect / upperGroup.length - lowerCorrect / lowerGroup.length) * 1000) /
        1000;
    }

    const distractors: DistractorStat[] = activeOptions.map((opt) => {
      const count = optionCounts[opt] ?? 0;
      const percentage = n > 0 ? Math.round((count / n) * 1000) / 10 : 0;
      const isCorrect = correctOpts.includes(opt);
      const isEffective = isCorrect ? percentage >= 20 : percentage >= 5;
      return {
        option: opt,
        count,
        percentage,
        isCorrect,
        isEffective,
      };
    });

    const ineffectiveDistractors = distractors.filter((d) => !d.isCorrect && !d.isEffective).length;

    let status: ItemStatusLabel = 'Diterima';
    let recommendation = 'Butir soal berfungsi baik; simpan ke bank soal.';

    if (n < 3) {
      status = 'Perlu Perbaikan';
      recommendation = 'Tambahkan minimal 3 lembar jawaban siswa agar daya pembeda akurat.';
    } else if (discriminationIndex < 0.1) {
      status = 'Dibuang';
      recommendation =
        'Daya pembeda sangat rendah/negatif; periksa kunci jawaban atau ganti butir soal.';
    } else if (discriminationIndex < 0.2 || difficultyIndex < 0.15 || difficultyIndex > 0.92) {
      status = 'Perlu Perbaikan';
      recommendation =
        difficultyIndex > 0.92
          ? 'Soal terlalu mudah (P > 0.92); tingkatkan kompleksitas stimulus.'
          : difficultyIndex < 0.15
            ? 'Soal terlalu sukar (P < 0.15); sederhanakan redaksi atau cek materi.'
            : 'Daya pembeda kurang (D < 0.20); perbaiki kalimat soal agar membedakan pemahaman.';
    } else if (ineffectiveDistractors > 0) {
      status = 'Revisi Pengecoh';
      recommendation = `${ineffectiveDistractors} opsi pengecoh jarang dipilih (<5%); buat pengecoh lebih masuk akal.`;
    }

    results.push({
      questionNumber: i + 1,
      correctOption: correctOpt,
      correctOptions: correctOpts,
      topic,
      totalResponses: n,
      correctCount,
      blankCount,
      multipleCount,
      difficultyIndex,
      difficultyLabel: classifyDifficulty(difficultyIndex),
      discriminationIndex,
      discriminationLabel: classifyDiscrimination(discriminationIndex),
      distractors,
      status,
      recommendation,
    });
  }

  return results;
}

const SHORT_MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];

function resolveSubmissionEffectiveDate(
  sub: StudentSubmission,
  tpl: LjkTemplate | undefined
): string {
  const tplDate = (tpl?.examDate || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(tplDate)) return tplDate;
  const scanDate = (sub.scannedAt || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(scanDate)) return scanDate;
  const createdDate = (tpl?.createdAt || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(createdDate)) return createdDate;
  return 'Tanpa Tanggal';
}

function formatMonthLabelId(ym: string): string {
  const match = ym.match(/^(\d{4})-(\d{2})$/);
  if (!match) return ym;
  const monthIdx = Number(match[2]) - 1;
  const monthName = SHORT_MONTHS_ID[monthIdx] ?? match[2];
  return `${monthName} ${match[1]}`;
}

function resolveSemesterInfo(ymd: string): { sortKey: string; label: string; periodText: string } {
  const match = ymd.match(/^(\d{4})-(\d{2})/);
  if (!match) {
    return { sortKey: '0000-0', label: 'Tanpa Periode', periodText: ymd };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month >= 7) {
    return {
      sortKey: `${year}-1`,
      label: `Sem. Ganjil ${year}/${year + 1}`,
      periodText: `Jul–Des ${year}`,
    };
  }
  return {
    sortKey: `${year - 1}-2`,
    label: `Sem. Genap ${year - 1}/${year}`,
    periodText: `Jan–Jun ${year}`,
  };
}

function aggregateBucketToTrendPoint(params: {
  id: string;
  label: string;
  date: string;
  subject: string;
  className: string;
  subs: StudentSubmission[];
  tplMap: Map<string, LjkTemplate>;
  katrolByTemplate: Record<string, KatrolConfig>;
}): TrendPoint {
  const { id, label, date, subject, className, subs, tplMap, katrolByTemplate } = params;
  let rawSum = 0;
  let finalSum = 0;
  let passCount = 0;
  let kkmSum = 0;
  let gradedCount = 0;

  const byTpl = new Map<string, StudentSubmission[]>();
  for (const s of subs) {
    const arr = byTpl.get(s.templateId) ?? [];
    arr.push(s);
    byTpl.set(s.templateId, arr);
  }

  for (const [tplId, tplSubs] of byTpl.entries()) {
    const tpl = tplMap.get(tplId);
    if (!tpl) continue;
    const cfg = katrolByTemplate[tplId] ?? createDefaultKatrolConfig();
    const graded = gradeSubmissionsWithKatrol(tplSubs, tpl, cfg);
    for (const g of graded) {
      rawSum += g.rawScore;
      finalSum += g.finalScore;
      if (g.passedFinal) passCount++;
      kkmSum += tpl.passingScore;
      gradedCount++;
    }
  }

  const n = gradedCount || subs.length;
  return {
    id,
    label,
    date,
    subject,
    className,
    studentCount: n,
    examCount: byTpl.size,
    rawMean: n > 0 ? Math.round((rawSum / n) * 100) / 100 : 0,
    finalMean: n > 0 ? Math.round((finalSum / n) * 100) / 100 : 0,
    passingScore: n > 0 ? Math.round(kkmSum / n) : 75,
    passRate: n > 0 ? Math.round((passCount / n) * 1000) / 10 : 0,
  };
}

export function computeTrendAnalysis(
  templates: LjkTemplate[],
  submissions: StudentSubmission[],
  katrolByTemplate: Record<string, KatrolConfig>,
  mode: TrendMode = 'per_exam',
  classFilter: string = 'all'
): TrendPoint[] {
  const tplMap = new Map(templates.map((t) => [t.id, t]));
  const scopedSubs =
    classFilter && classFilter !== 'all'
      ? submissions.filter(
          (s) => (s.className || '').trim().toLowerCase() === classFilter.trim().toLowerCase()
        )
      : submissions;

  if (mode === 'per_date') {
    const byDate = new Map<string, StudentSubmission[]>();
    for (const sub of scopedSubs) {
      const tpl = tplMap.get(sub.templateId);
      const dateKey = (sub.scannedAt || '').slice(0, 10) || (tpl?.examDate || '').slice(0, 10) || 'Tanpa Tanggal';
      const list = byDate.get(dateKey) ?? [];
      list.push(sub);
      byDate.set(dateKey, list);
    }

    const sortedDates = Array.from(byDate.keys()).sort();
    return sortedDates.map((date) =>
      aggregateBucketToTrendPoint({
        id: `date-${date}`,
        label: date,
        date,
        subject: 'Semua Mapel',
        className: classFilter === 'all' ? 'Gabungan' : classFilter,
        subs: byDate.get(date) ?? [],
        tplMap,
        katrolByTemplate,
      })
    );
  }

  if (mode === 'per_month') {
    const byMonth = new Map<string, StudentSubmission[]>();
    for (const sub of scopedSubs) {
      const tpl = tplMap.get(sub.templateId);
      const effDate = resolveSubmissionEffectiveDate(sub, tpl);
      const monthKey = /^\d{4}-\d{2}/.test(effDate) ? effDate.slice(0, 7) : 'Tanpa Bulan';
      const list = byMonth.get(monthKey) ?? [];
      list.push(sub);
      byMonth.set(monthKey, list);
    }

    const sortedMonths = Array.from(byMonth.keys()).sort();
    return sortedMonths.map((monthKey) => {
      const subs = byMonth.get(monthKey) ?? [];
      const subjects = new Set(subs.map((s) => tplMap.get(s.templateId)?.subject).filter(Boolean));
      return aggregateBucketToTrendPoint({
        id: `month-${monthKey}`,
        label: formatMonthLabelId(monthKey),
        date: monthKey,
        subject: subjects.size === 1 ? Array.from(subjects)[0]! : 'Semua Mapel',
        className: classFilter === 'all' ? 'Semua Kelas' : classFilter,
        subs,
        tplMap,
        katrolByTemplate,
      });
    });
  }

  if (mode === 'per_semester') {
    const bySem = new Map<
      string,
      { label: string; periodText: string; subs: StudentSubmission[] }
    >();
    for (const sub of scopedSubs) {
      const tpl = tplMap.get(sub.templateId);
      const effDate = resolveSubmissionEffectiveDate(sub, tpl);
      const sem = resolveSemesterInfo(effDate);
      const existing = bySem.get(sem.sortKey);
      if (existing) {
        existing.subs.push(sub);
      } else {
        bySem.set(sem.sortKey, { label: sem.label, periodText: sem.periodText, subs: [sub] });
      }
    }

    const sortedKeys = Array.from(bySem.keys()).sort();
    return sortedKeys.map((sortKey) => {
      const bucket = bySem.get(sortKey)!;
      const subjects = new Set(bucket.subs.map((s) => tplMap.get(s.templateId)?.subject).filter(Boolean));
      return aggregateBucketToTrendPoint({
        id: `sem-${sortKey}`,
        label: bucket.label,
        date: bucket.periodText,
        subject: subjects.size === 1 ? Array.from(subjects)[0]! : 'Semua Mapel',
        className: classFilter === 'all' ? 'Semua Kelas' : classFilter,
        subs: bucket.subs,
        tplMap,
        katrolByTemplate,
      });
    });
  }

  // Default: per_exam sorted chronologically by examDate, then createdAt
  const sortedTemplates = [...templates].sort((a, b) => {
    const dCmp = (a.examDate || '').localeCompare(b.examDate || '');
    if (dCmp !== 0) return dCmp;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });

  const points: TrendPoint[] = [];
  for (const tpl of sortedTemplates) {
    const tplSubs = scopedSubs.filter((s) => s.templateId === tpl.id);
    if (tplSubs.length === 0) continue;

    const cfg = katrolByTemplate[tpl.id] ?? createDefaultKatrolConfig();
    const graded = gradeSubmissionsWithKatrol(tplSubs, tpl, cfg);
    const n = graded.length;
    const rawMean = Math.round((graded.reduce((a, b) => a + b.rawScore, 0) / n) * 100) / 100;
    const finalMean = Math.round((graded.reduce((a, b) => a + b.finalScore, 0) / n) * 100) / 100;
    const passCount = graded.filter((g) => g.passedFinal).length;

    points.push({
      id: tpl.id,
      label: tpl.name,
      date: tpl.examDate || tpl.createdAt.slice(0, 10),
      subject: tpl.subject,
      className: classFilter === 'all' ? tpl.className : classFilter,
      studentCount: n,
      examCount: 1,
      rawMean,
      finalMean,
      passingScore: tpl.passingScore,
      passRate: Math.round((passCount / n) * 1000) / 10,
    });
  }

  return points;
}

export function buildRemedialPlan(
  gradedSubmissions: GradedSubmission[],
  template: LjkTemplate,
  summary: LearningSummary,
  itemAnalysis: ItemAnalysisResult[]
): RemedialPlanReport {
  // 1. Build topic-level remedial map from item analysis + topic mastery
  const questionsByTopic = new Map<string, string[]>();
  const difficultByTopic = new Map<string, string[]>();

  for (let i = 0; i < template.questionCount; i++) {
    const q = template.questions[i];
    const topicName = q?.topic?.trim() || 'Umum';
    const dispNum = q ? getQuestionDisplayLabel(q, i) : String(i + 1).padStart(2, '0');
    const qArr = questionsByTopic.get(topicName) ?? [];
    qArr.push(dispNum);
    questionsByTopic.set(topicName, qArr);

    const itemStat = itemAnalysis[i];
    if (
      itemStat &&
      (itemStat.difficultyIndex < 0.5 ||
        itemStat.status === 'Perlu Perbaikan' ||
        itemStat.status === 'Dibuang')
    ) {
      const dArr = difficultByTopic.get(topicName) ?? [];
      dArr.push(dispNum);
      difficultByTopic.set(topicName, dArr);
    }
  }

  const allTopicNeeds: RemedialTopicNeed[] = summary.topicAnalysis.map((tp) => {
    const qNums = questionsByTopic.get(tp.topic) ?? [];
    const diffNums = difficultByTopic.get(tp.topic) ?? [];
    const recommendedFocus =
      diffNums.length > 0
        ? `Ulangi konsep inti pada soal #${diffNums.slice(0, 6).join(', #')}${diffNums.length > 6 ? '...' : ''} (ketuntasan kelas ${tp.averageAccuracy}%)`
        : `Penguatan latihan terstruktur (ketuntasan kelas ${tp.averageAccuracy}%)`;
    return {
      topic: tp.topic,
      questionNumbers: qNums,
      classAccuracy: tp.averageAccuracy,
      difficultItems: diffNums,
      masteryStatus: tp.masteryStatus,
      recommendedFocus,
    };
  });

  const urgentTopics = allTopicNeeds
    .filter((t) => t.masteryStatus !== 'Tuntas' || t.difficultItems.length > 0)
    .sort((a, b) => a.classAccuracy - b.classAccuracy);

  const topicNeeds: RemedialTopicNeed[] =
    urgentTopics.length > 0
      ? urgentTopics
      : [...allTopicNeeds].sort((a, b) => a.classAccuracy - b.classAccuracy).slice(0, 2);

  // 2. Filter students below KKM & cross-reference their wrong/blank questions with topics
  const remedialRaw = gradedSubmissions.filter((s) => !s.passedFinal);
  const sortedRemedial = [...remedialRaw].sort((a, b) => {
    const clsCmp = (a.className || '').localeCompare(b.className || '', 'id');
    if (clsCmp !== 0) return clsCmp;
    const absA = Number(a.attendanceNumber);
    const absB = Number(b.attendanceNumber);
    if (Number.isFinite(absA) && Number.isFinite(absB) && absA !== absB) {
      return absA - absB;
    }
    return a.finalScore - b.finalScore;
  });

  const students: RemedialStudentEntry[] = sortedRemedial.map((student) => {
    const hasPerQuestionData = !(
      student.answers.every((a) => a === null || (Array.isArray(a) && a.length === 0)) &&
      (student.correctCount > 0 || student.wrongCount > 0)
    );

    const details = buildStudentAnswerDetails(student.answers, template);
    const wrongNumbers = details.items
      .filter((it) => it.status === 'wrong' || it.status === 'multiple')
      .map((it) => it.displayNumber);
    const blankNumbers = details.items
      .filter((it) => it.status === 'blank')
      .map((it) => it.displayNumber);

    const topicMissMap = new Map<string, string[]>();
    for (const it of details.items) {
      if (it.status !== 'correct') {
        const list = topicMissMap.get(it.topic) ?? [];
        list.push(it.displayNumber);
        topicMissMap.set(it.topic, list);
      }
    }

    const weakTopics: RemedialWeakTopic[] = details.topicBreakdown
      .map((tb) => {
        const missedNums = topicMissMap.get(tb.topic) ?? [];
        return {
          topic: tb.topic,
          correct: tb.correct,
          total: tb.total,
          wrongCount: Math.max(0, tb.total - tb.correct),
          accuracy: tb.accuracy,
          questionNumbers: missedNums,
        };
      })
      .filter((wt) => wt.wrongCount > 0 || wt.accuracy < template.passingScore)
      .sort((a, b) => {
        if (b.wrongCount !== a.wrongCount) return b.wrongCount - a.wrongCount;
        return a.accuracy - b.accuracy;
      });

    let studyMaterials: string[] = [];
    if (hasPerQuestionData && weakTopics.length > 0) {
      studyMaterials = weakTopics.slice(0, 4).map((wt) => {
        const qList = wt.questionNumbers.slice(0, 5).map((n) => `#${n}`).join(', ');
        const suffix = wt.questionNumbers.length > 5 ? ', ...' : '';
        return `${wt.topic} (Salah/Kosong ${wt.wrongCount}/${wt.total} soal: ${qList}${suffix})`;
      });
    } else if (topicNeeds.length > 0) {
      studyMaterials = topicNeeds.slice(0, 3).map((tn) => {
        const qList = tn.questionNumbers.slice(0, 4).map((n) => `#${n}`).join(', ');
        return `${tn.topic} (Ketuntasan kelas ${tn.classAccuracy}%${qList ? `, Soal ${qList}` : ''})`;
      });
    } else {
      studyMaterials = ['Pendampingan penguasaan kompetensi inti sesuai kisi-kisi ujian.'];
    }

    const scoreGap = Math.max(0, Math.round((template.passingScore - student.finalScore) * 100) / 100);

    return {
      student,
      scoreGap,
      wrongNumbers,
      blankNumbers,
      weakTopics,
      studyMaterials,
      hasPerQuestionData,
    };
  });

  return {
    passingScore: template.passingScore,
    totalStudents: gradedSubmissions.length,
    remedialCount: students.length,
    students,
    topicNeeds,
  };
}

function hasPerQuestionAnswerData(sub: StudentSubmission): boolean {
  const allNull = sub.answers.every(
    (a) => a === null || (Array.isArray(a) && a.length === 0)
  );
  return !(allNull && (sub.correctCount > 0 || sub.wrongCount > 0));
}

export function computeCollectiveDifficultTopics(params: {
  templates: LjkTemplate[];
  submissions: StudentSubmission[];
  scope?: 'active_template' | 'all_templates';
  activeTemplateId?: string;
}): DifficultTopicEntry[] {
  const { templates, submissions, scope = 'active_template', activeTemplateId } = params;
  const scopedTemplates =
    scope === 'active_template' && activeTemplateId
      ? templates.filter((t) => t.id === activeTemplateId)
      : templates;

  const subsByTpl = new Map<string, StudentSubmission[]>();
  for (const s of submissions) {
    if (!hasPerQuestionAnswerData(s)) continue;
    const arr = subsByTpl.get(s.templateId) ?? [];
    arr.push(s);
    subsByTpl.set(s.templateId, arr);
  }

  interface TopicAccumulator {
    topic: string;
    subjectCount: Map<string, number>;
    questionCount: number;
    totalCorrect: number;
    totalAttempts: number;
    pWeightedSum: number;
    pQuestionCount: number;
    passingScoreWeightedSum: number;
    hardQuestions: Array<{ label: string; accuracy: number }>;
    classMap: Map<string, { correct: number; attempts: number; studentIds: Set<string> }>;
  }

  const topicAccMap = new Map<string, TopicAccumulator>();

  for (const tpl of scopedTemplates) {
    const tplSubs = subsByTpl.get(tpl.id) ?? [];
    if (tplSubs.length === 0) continue;

    for (let i = 0; i < tpl.questionCount; i++) {
      const q = tpl.questions[i];
      const topicName = q?.topic?.trim() || 'Umum';
      const subjectName = tpl.subject?.trim() || 'Umum';
      const dispNum = q ? getQuestionDisplayLabel(q, i) : String(i + 1).padStart(2, '0');
      const key = scope === 'all_templates' ? `${topicName}__${subjectName}` : topicName;

      let acc = topicAccMap.get(key);
      if (!acc) {
        acc = {
          topic: topicName,
          subjectCount: new Map(),
          questionCount: 0,
          totalCorrect: 0,
          totalAttempts: 0,
          pWeightedSum: 0,
          pQuestionCount: 0,
          passingScoreWeightedSum: 0,
          hardQuestions: [],
          classMap: new Map(),
        };
        topicAccMap.set(key, acc);
      }

      acc.subjectCount.set(subjectName, (acc.subjectCount.get(subjectName) ?? 0) + 1);
      acc.questionCount += 1;

      let qCorrect = 0;
      for (const sub of tplSubs) {
        const clsName = (sub.className || tpl.className || 'Umum').trim();
        const clsEntry = acc.classMap.get(clsName) ?? {
          correct: 0,
          attempts: 0,
          studentIds: new Set<string>(),
        };
        clsEntry.studentIds.add(sub.id);
        clsEntry.attempts += 1;
        acc.totalAttempts += 1;
        acc.passingScoreWeightedSum += tpl.passingScore;

        if (isSelectionCorrect(sub.answers[i] ?? null, q)) {
          qCorrect += 1;
          acc.totalCorrect += 1;
          clsEntry.correct += 1;
        }
        acc.classMap.set(clsName, clsEntry);
      }

      const itemP = tplSubs.length > 0 ? qCorrect / tplSubs.length : 0;
      acc.pWeightedSum += itemP;
      acc.pQuestionCount += 1;

      if (itemP * 100 < tpl.passingScore) {
        const label =
          scope === 'all_templates' && scopedTemplates.length > 1
            ? `${tpl.name.slice(0, 14)} #${dispNum}`
            : `#${dispNum}`;
        acc.hardQuestions.push({ label, accuracy: Math.round(itemP * 1000) / 10 });
      }
    }
  }

  const results: DifficultTopicEntry[] = [];
  for (const acc of topicAccMap.values()) {
    if (acc.totalAttempts === 0) continue;
    const averageAccuracy = Math.round((acc.totalCorrect / acc.totalAttempts) * 1000) / 10;
    const errorRate = Math.round((100 - averageAccuracy) * 10) / 10;
    const averageDifficultyP =
      acc.pQuestionCount > 0 ? Math.round((acc.pWeightedSum / acc.pQuestionCount) * 1000) / 1000 : 0;
    const avgPassingScore = acc.passingScoreWeightedSum / acc.totalAttempts;
    const masteryStatus: TopicAnalysisResult['masteryStatus'] =
      averageAccuracy >= avgPassingScore
        ? 'Tuntas'
        : averageAccuracy >= Math.max(50, avgPassingScore - 15)
          ? 'Perlu Penguatan'
          : 'Remedial';

    let topSubject = 'Umum';
    let topSubjCount = -1;
    for (const [subj, cnt] of acc.subjectCount.entries()) {
      if (cnt > topSubjCount) {
        topSubjCount = cnt;
        topSubject = subj;
      }
    }

    const classBreakdown: DifficultTopicClassStat[] = Array.from(acc.classMap.entries())
      .map(([className, st]) => ({
        className,
        accuracy: st.attempts > 0 ? Math.round((st.correct / st.attempts) * 1000) / 10 : 0,
        studentCount: st.studentIds.size,
      }))
      .sort((a, b) => a.accuracy - b.accuracy);

    const hardQuestionNumbers = [...acc.hardQuestions]
      .sort((a, b) => a.accuracy - b.accuracy)
      .map((h) => h.label);

    results.push({
      topic: acc.topic,
      subject: topSubject,
      questionCount: acc.questionCount,
      averageAccuracy,
      errorRate,
      averageDifficultyP,
      masteryStatus,
      hardQuestionNumbers,
      totalAttempts: acc.totalAttempts,
      totalWrongOrBlank: Math.max(0, acc.totalAttempts - acc.totalCorrect),
      classBreakdown,
    });
  }

  return results.sort((a, b) => {
    if (a.averageAccuracy !== b.averageAccuracy) return a.averageAccuracy - b.averageAccuracy;
    if (b.totalWrongOrBlank !== a.totalWrongOrBlank) return b.totalWrongOrBlank - a.totalWrongOrBlank;
    return a.averageDifficultyP - b.averageDifficultyP;
  });
}

function parseYmdToUtcDate(ymd: string): Date {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  }
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function formatUtcDateYmd(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addMinutesToTime(hhmm: string, minutesToAdd: number): string {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  const baseMins = m ? Number(m[1]) * 60 + Number(m[2]) : 13 * 60 + 30;
  const total = Math.min(23 * 60 + 55, Math.max(0, baseMins + minutesToAdd));
  const h = String(Math.floor(total / 60)).padStart(2, '0');
  const min = String(total % 60).padStart(2, '0');
  return `${h}:${min}`;
}

export function computeNextSchoolWeekday(baseDateStr?: string): string {
  const base =
    baseDateStr && /^\d{4}-\d{2}-\d{2}$/.test(baseDateStr)
      ? parseYmdToUtcDate(baseDateStr)
      : (() => {
          const now = new Date();
          return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
        })();
  const candidate = new Date(base.getTime() + 86400000);
  while (candidate.getUTCDay() === 0 || candidate.getUTCDay() === 6) {
    candidate.setUTCDate(candidate.getUTCDate() + 1);
  }
  return formatUtcDateYmd(candidate);
}

export function createDefaultRemedialCalendarConfig(
  baseDateStr?: string
): RemedialCalendarAutoConfig {
  return {
    startDate: computeNextSchoolWeekday(baseDateStr),
    defaultStartTime: '13:30',
    durationMinutes: 60,
    sessionsPerDay: 1,
    skipWeekends: true,
    defaultRoom: 'Ruang Kelas',
  };
}

export function generateAutoRemedialSchedule(params: {
  plan: RemedialPlanReport;
  template: LjkTemplate;
  config: RemedialCalendarAutoConfig;
  existingSessions?: RemedialCalendarSession[];
}): RemedialCalendarSession[] {
  const { plan, template, config, existingSessions = [] } = params;
  if (plan.students.length === 0) return [];

  const existingByClass = new Map<string, RemedialCalendarSession>();
  for (const ex of existingSessions) {
    existingByClass.set(ex.className, ex);
  }

  // Group remedial students by className
  const byClass = new Map<string, RemedialStudentEntry[]>();
  for (const entry of plan.students) {
    const cls = (entry.student.className || template.className || 'Umum').trim();
    const list = byClass.get(cls) ?? [];
    list.push(entry);
    byClass.set(cls, list);
  }

  const sortedClasses = Array.from(byClass.keys()).sort((a, b) =>
    a.localeCompare(b, 'id', { numeric: true })
  );

  let currentDay = parseYmdToUtcDate(config.startDate);
  if (config.skipWeekends) {
    while (currentDay.getUTCDay() === 0 || currentDay.getUTCDay() === 6) {
      currentDay.setUTCDate(currentDay.getUTCDate() + 1);
    }
  }

  const sessionsPerDay = config.sessionsPerDay === 2 ? 2 : 1;
  const duration = Math.max(20, Math.min(180, config.durationMinutes || 60));
  const sessions: RemedialCalendarSession[] = [];

  sortedClasses.forEach((cls, idx) => {
    if (idx > 0 && idx % sessionsPerDay === 0) {
      currentDay.setUTCDate(currentDay.getUTCDate() + 1);
      if (config.skipWeekends) {
        while (currentDay.getUTCDay() === 0 || currentDay.getUTCDay() === 6) {
          currentDay.setUTCDate(currentDay.getUTCDate() + 1);
        }
      }
    }

    const slotIndex = idx % sessionsPerDay;
    const slotStart =
      slotIndex === 0
        ? config.defaultStartTime || '13:30'
        : addMinutesToTime(config.defaultStartTime || '13:30', duration + 15);
    const slotEnd = addMinutesToTime(slotStart, duration);

    const classEntries = byClass.get(cls) ?? [];
    const topicFreq = new Map<string, number>();

    const students: RemedialSessionStudent[] = classEntries.map((ce) => {
      const weakTopics = ce.weakTopics.slice(0, 3).map((wt) => wt.topic);
      for (const wt of ce.weakTopics) {
        topicFreq.set(wt.topic, (topicFreq.get(wt.topic) ?? 0) + wt.wrongCount + 1);
      }
      return {
        id: ce.student.id,
        studentName: ce.student.studentName,
        studentId: ce.student.studentId,
        attendanceNumber: ce.student.attendanceNumber ?? '',
        finalScore: ce.student.finalScore,
        scoreGap: ce.scoreGap,
        weakTopics,
      };
    });

    const topClassTopics = Array.from(topicFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([topic]) => topic);

    const focusTopics =
      topClassTopics.length > 0
        ? topClassTopics
        : plan.topicNeeds.slice(0, 3).map((tn) => tn.topic);

    const existing = existingByClass.get(cls);
    const defaultRoom =
      config.defaultRoom && config.defaultRoom !== 'Ruang Kelas'
        ? config.defaultRoom
        : `Ruang ${cls}`;

    sessions.push({
      id: `rem-${template.id}-${cls.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`,
      templateId: template.id,
      examName: template.name,
      subject: template.subject,
      className: cls,
      date: formatUtcDateYmd(currentDay),
      startTime: slotStart,
      endTime: slotEnd,
      room: existing?.room || defaultRoom,
      focusTopics,
      students,
      status: existing?.status === 'selesai' ? 'selesai' : 'terjadwal',
      notes: existing?.notes,
    });
  });

  return sessions;
}

function escapeIcsText(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

export function buildRemedialScheduleIcs(
  sessions: RemedialCalendarSession[],
  schoolName = 'Sekolah',
  teacherName = 'Guru Mata Pelajaran'
): string {
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//KoreksiLJK//Kalender Remedial Kelas//ID',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const s of sessions) {
    const dateCompact = s.date.replace(/-/g, '');
    const startCompact = `${s.startTime.replace(':', '')}00`;
    const endCompact = `${s.endTime.replace(':', '')}00`;
    const studentListText = s.students
      .map((st) => `- ${st.studentName} (NIS ${st.studentId}, Nilai ${st.finalScore})`)
      .join('\n');
    const description = [
      `Ujian: ${s.examName} (${s.subject})`,
      `Kelas: ${s.className} (${s.students.length} siswa belum mencapai KKM)`,
      `Fokus Materi: ${s.focusTopics.join(', ') || 'Penguatan Kompetensi Inti'}`,
      `Pengajar: ${teacherName} - ${schoolName}`,
      s.notes ? `Catatan: ${s.notes}` : '',
      '',
      'Daftar Siswa Remedial:',
      studentListText,
    ]
      .filter(Boolean)
      .join('\n');

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${s.id}@koreksiljk.local`);
    lines.push(`DTSTAMP:${nowStamp}`);
    lines.push(`DTSTART:${dateCompact}T${startCompact}`);
    lines.push(`DTEND:${dateCompact}T${endCompact}`);
    lines.push(`SUMMARY:${escapeIcsText(`Remedial ${s.className} - ${s.subject} (${s.students.length} siswa)`)}`);
    lines.push(`LOCATION:${escapeIcsText(s.room)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
    lines.push(`STATUS:${s.status === 'selesai' ? 'CONFIRMED' : 'TENTATIVE'}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function computeExecutiveSummary(
  gradedSubmissions: GradedSubmission[],
  template: LjkTemplate,
  summary: LearningSummary,
  katrolConfig: KatrolConfig
): ExecutiveSummaryData {
  const totalStudents = gradedSubmissions.length;
  const criticalThreshold = Math.max(
    40,
    Math.min(60, Math.round(template.passingScore * 0.7))
  );

  const criticalStudents = gradedSubmissions
    .filter((s) => s.finalScore < criticalThreshold)
    .sort((a, b) => a.finalScore - b.finalScore)
    .map((s) => ({
      id: s.id,
      studentName: s.studentName,
      className: s.className,
      finalScore: s.finalScore,
      rawScore: s.rawScore,
    }));

  const passCount = summary.finalPassCount;
  const remedialCount = Math.max(0, totalStudents - passCount);

  return {
    totalStudents,
    rawMean: summary.rawMean,
    finalMean: summary.finalMean,
    passingScore: template.passingScore,
    passCount,
    passRate: summary.finalPassRate,
    remedialCount,
    criticalThreshold,
    criticalAttentionCount: criticalStudents.length,
    criticalStudents,
    highestScore: summary.finalMax,
    lowestScore: summary.finalMin,
    katrolApplied: Boolean(katrolConfig.enabled && katrolConfig.method !== 'none'),
  };
}

const LONG_MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatIndonesianDate(dateStr?: string): string {
  const raw = (dateStr ?? '').trim();
  const ymdMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]) - 1;
    const day = Number(ymdMatch[3]);
    if (month >= 0 && month < 12 && day >= 1 && day <= 31) {
      return `${day} ${LONG_MONTHS_ID[month]} ${year}`;
    }
  }
  const now = new Date();
  return `${now.getDate()} ${LONG_MONTHS_ID[now.getMonth()]} ${now.getFullYear()}`;
}

export function inferFaseFromClassName(className?: string): string {
  const upper = (className ?? '').trim().toUpperCase();
  if (!upper) return 'Fase D';
  if (/\b(XII|12|XI|11)\b/.test(upper)) return 'Fase F';
  if (/\b(X|10)\b/.test(upper)) return 'Fase E';
  if (/\b(IX|VIII|VII|9|8|7)\b/.test(upper) || /^[789][A-Z]/.test(upper)) return 'Fase D';
  if (/\b(VI|V|6|5)\b/.test(upper) || /^[56][A-Z]/.test(upper)) return 'Fase C';
  if (/\b(IV|III|4|3)\b/.test(upper) || /^[34][A-Z]/.test(upper)) return 'Fase B';
  if (/\b(II|I|2|1)\b/.test(upper) || /^[12][A-Z]/.test(upper)) return 'Fase A';
  return 'Fase D';
}

function inferCityFromSchoolName(schoolName: string): string {
  const lower = schoolName.toLowerCase();
  if (lower.includes('jakarta')) return 'Jakarta';
  if (lower.includes('mojokerto')) return 'Mojokerto';
  if (lower.includes('gondang')) return 'Gondang';
  if (lower.includes('surabaya')) return 'Surabaya';
  if (lower.includes('bandung')) return 'Bandung';
  if (lower.includes('yogyakarta')) return 'Yogyakarta';
  if (lower.includes('semarang')) return 'Semarang';
  return 'Mojokerto';
}

function inferSemesterAndYear(dateStr?: string): { semester: string; academicYear: string } {
  const match = (dateStr ?? '').match(/^(\d{4})-(\d{2})/);
  const year = match ? Number(match[1]) : new Date().getFullYear();
  const month = match ? Number(match[2]) : new Date().getMonth() + 1;
  if (month >= 7) {
    return { semester: 'Ganjil', academicYear: `${year}-${year + 1}` };
  }
  return { semester: 'Genap', academicYear: `${year - 1}-${year}` };
}

export function resolveKurmerMeta(
  template: LjkTemplate,
  schoolIdentity?: SchoolIdentity
): KurmerResolvedMeta {
  const schoolName = schoolIdentity?.schoolName || template.institutionHeader || 'Satuan Pendidikan';
  const subject = template.subject || schoolIdentity?.subject || 'Mata Pelajaran';
  const classLabel = (template.className || 'Umum').trim();
  const km = template.kurmerMeta;
  const fase = (km?.fase?.trim() || inferFaseFromClassName(classLabel));
  const examDateIso = (template.examDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const inferredTerm = inferSemesterAndYear(examDateIso);
  const semester = km?.semester?.trim() || inferredTerm.semester;
  const academicYear = km?.academicYear?.trim() || inferredTerm.academicYear;
  const assessmentType = km?.assessmentType?.trim() || template.name;
  const kktp = Math.max(0, Math.min(100, Number(template.passingScore ?? 75)));
  const rawEnrichment =
    typeof km?.enrichmentThreshold === 'number' && !Number.isNaN(km.enrichmentThreshold)
      ? km.enrichmentThreshold
      : 90;
  const enrichmentThreshold = Math.max(kktp, Math.min(100, Math.round(rawEnrichment)));
  const city = km?.city?.trim() || inferCityFromSchoolName(schoolName);

  return {
    schoolName,
    subject,
    classLabel,
    fase,
    classAndFase: `${classLabel} / ${fase}`,
    semester,
    academicYear,
    semesterAndYear: `${semester} / ${academicYear}`,
    assessmentType,
    examDateIso,
    examDateFormatted: formatIndonesianDate(examDateIso),
    teacherName: schoolIdentity?.teacherName || 'Guru Mata Pelajaran',
    teacherNip: schoolIdentity?.teacherNip || '-',
    principalName: schoolIdentity?.principalName || 'Kepala Sekolah',
    principalNip: schoolIdentity?.principalNip || '-',
    city,
    kktp,
    enrichmentThreshold,
  };
}

export function classifyKurmerItemP(p: number): {
  category: KurmerItemCategory;
  recommendation: KurmerItemRecommendation;
} {
  if (p > 0.7) {
    return { category: 'Mudah', recommendation: 'Revisi (Mudah)' };
  }
  if (p >= 0.3) {
    return { category: 'Sedang', recommendation: 'Dipakai' };
  }
  return { category: 'Sukar', recommendation: 'Revisi (Sukar)' };
}

export function classifyKurmerFollowUp(
  score: number,
  kktp: number,
  enrichmentThreshold: number
): KurmerFollowUpStatus {
  if (score >= enrichmentThreshold) return 'PENGAYAAN';
  if (score >= kktp) return 'TUNTAS';
  return 'REMEDIAL';
}

export function buildKurmerReportBundle(params: {
  gradedSubmissions: GradedSubmission[];
  template: LjkTemplate;
  schoolIdentity?: SchoolIdentity;
}): KurmerReportBundle {
  const { gradedSubmissions, template, schoolIdentity } = params;
  const meta = resolveKurmerMeta(template, schoolIdentity);
  const qCount = Math.max(1, template.questionCount);

  const sortedSubs = [...gradedSubmissions].sort((a, b) => {
    const nameCmp = a.studentName.localeCompare(b.studentName, 'id', { sensitivity: 'base' });
    if (nameCmp !== 0) return nameCmp;
    return (a.className || '').localeCompare(b.className || '', 'id');
  });

  const itemCorrectTotals = new Array<number>(qCount).fill(0);
  const matrixRows: KurmerMatrixRow[] = [];
  const remedialRows: KurmerRemedialRow[] = [];
  const enrichmentRows: KurmerEnrichmentRow[] = [];

  sortedSubs.forEach((sub, idx) => {
    const answersDisplay: string[] = [];
    const correctFlags: boolean[] = [];
    let correctCount = 0;
    const missedTopics = new Set<string>();

    for (let i = 0; i < qCount; i++) {
      const q = template.questions[i];
      const ans = sub.answers?.[i] ?? null;
      const isOk = Boolean(q && isSelectionCorrect(ans, q));
      if (isOk) {
        correctCount++;
        itemCorrectTotals[i]++;
      } else if (q?.topic?.trim()) {
        missedTopics.add(q.topic.trim());
      }
      correctFlags.push(isOk);

      const disp = q ? formatStudentAnswerDisplay(ans, q) : ans === null ? '' : String(ans);
      answersDisplay.push(disp === 'Kosong' || disp === '-' ? '' : disp === 'Ganda' ? 'Ganda' : disp);
    }

    const wrongCount = Math.max(0, qCount - correctCount);
    const score = Math.round(sub.finalScore * 100) / 100;
    const statusKktp: 'TUNTAS' | 'BELUM TUNTAS' = score >= meta.kktp ? 'TUNTAS' : 'BELUM TUNTAS';
    const followUp = classifyKurmerFollowUp(score, meta.kktp, meta.enrichmentThreshold);

    matrixRows.push({
      no: idx + 1,
      submissionId: sub.id,
      studentName: sub.studentName,
      studentId: sub.studentId || '-',
      attendanceNumber: sub.attendanceNumber || '-',
      className: sub.className || meta.classLabel,
      answersDisplay,
      correctFlags,
      correctCount,
      wrongCount,
      score,
      statusKktp,
      followUp,
      remedialScore: sub.remedialScore,
      notes: sub.notes,
    });

    if (followUp === 'REMEDIAL') {
      const hasRem = typeof sub.remedialScore === 'number' && !Number.isNaN(sub.remedialScore);
      const finalRemedialScore = hasRem ? Math.max(score, sub.remedialScore!) : score;
      const suggestedTopics = Array.from(missedTopics).slice(0, 3).join(', ');
      remedialRows.push({
        no: remedialRows.length + 1,
        submissionId: sub.id,
        studentName: sub.studentName,
        studentId: sub.studentId || '-',
        className: sub.className || meta.classLabel,
        initialScore: score,
        remedialTopics: sub.remedialTopics ?? '',
        autoSuggestedTopics: suggestedTopics,
        remedialMethod: sub.remedialMethod ?? '',
        remedialScore: hasRem ? sub.remedialScore : undefined,
        finalScore: Math.round(finalRemedialScore * 100) / 100,
        status: finalRemedialScore >= meta.kktp ? 'TUNTAS' : 'BELUM TUNTAS',
      });
    } else if (followUp === 'PENGAYAAN') {
      enrichmentRows.push({
        no: enrichmentRows.length + 1,
        submissionId: sub.id,
        studentName: sub.studentName,
        studentId: sub.studentId || '-',
        className: sub.className || meta.classLabel,
        assessmentScore: score,
        enrichmentActivity: sub.enrichmentActivity ?? '',
        enrichmentProduct: sub.enrichmentProduct ?? '',
        enrichmentNotes: sub.enrichmentNotes ?? '',
      });
    }
  });

  const studentCount = matrixRows.length;
  const itemSummaries: KurmerItemSummary[] = [];
  for (let i = 0; i < qCount; i++) {
    const q = template.questions[i];
    const correct = itemCorrectTotals[i];
    const wrong = Math.max(0, studentCount - correct);
    const p = studentCount > 0 ? Math.round((correct / studentCount) * 100) / 100 : 0;
    const { category, recommendation } = classifyKurmerItemP(p);
    itemSummaries.push({
      questionNumber: i + 1,
      displayNumber: q ? getQuestionDisplayLabel(q, i) : String(i + 1),
      keyDisplay: q ? formatQuestionKeyDisplay(q) : '-',
      topic: q?.topic?.trim() || 'Umum',
      correctCount: correct,
      wrongCount: wrong,
      totalResponses: studentCount,
      difficultyIndex: p,
      category,
      percentCorrect: studentCount > 0 ? Math.round((correct / studentCount) * 100) : 0,
      recommendation,
    });
  }

  const scores = matrixRows.map((r) => r.score);
  const averageScore =
    studentCount > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / studentCount) * 10) / 10 : 0;
  const highestScore = studentCount > 0 ? Math.max(...scores) : 0;
  const lowestScore = studentCount > 0 ? Math.min(...scores) : 0;
  const tuntasCount = matrixRows.filter((r) => r.statusKktp === 'TUNTAS').length;
  const remedialCount = remedialRows.length;
  const pengayaanCount = enrichmentRows.length;
  const classicalMasteryRate =
    studentCount > 0 ? Math.round((tuntasCount / studentCount) * 1000) / 10 : 0;

  const summary: KurmerClassSummary = {
    activeQuestionCount: qCount,
    studentCount,
    averageScore,
    highestScore,
    lowestScore,
    tuntasCount,
    remedialCount,
    pengayaanCount,
    classicalMasteryRate,
  };

  return {
    meta,
    summary,
    itemSummaries,
    matrixRows,
    remedialRows,
    enrichmentRows,
  };
}

