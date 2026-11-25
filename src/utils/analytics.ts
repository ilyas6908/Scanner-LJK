import type {
  DifficultyLabel,
  DiscriminationLabel,
  DistributionBucket,
  DistractorStat,
  GradedSubmission,
  ItemAnalysisResult,
  ItemStatusLabel,
  KatrolConfig,
  LearningSummary,
  LjkTemplate,
  OptionLetter,
  StudentSubmission,
  TopicAnalysisResult,
} from '../types/ljk';
import { OPTION_LETTERS, gradeSubmissionsWithKatrol } from './scoring';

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
      if (sub.answers[i] === q?.correctOption) {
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
    const topic = q?.topic?.trim() || 'Umum';

    let correctCount = 0;
    let blankCount = 0;
    let multipleCount = 0;
    const optionCounts: Record<OptionLetter, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };

    for (const sub of submissions) {
      const ans = sub.answers[i] ?? null;
      if (ans === null) {
        blankCount++;
      } else if (ans === 'MULTIPLE') {
        multipleCount++;
      } else {
        optionCounts[ans] = (optionCounts[ans] ?? 0) + 1;
        if (ans === correctOpt) {
          correctCount++;
        }
      }
    }

    const difficultyIndex = n > 0 ? Math.round((correctCount / n) * 1000) / 1000 : 0;

    let discriminationIndex = 0;
    if (n >= 2 && groupSize > 0) {
      const upperCorrect = upperGroup.filter((s) => s.answers[i] === correctOpt).length;
      const lowerCorrect = lowerGroup.filter((s) => s.answers[i] === correctOpt).length;
      discriminationIndex =
        Math.round((upperCorrect / upperGroup.length - lowerCorrect / lowerGroup.length) * 1000) /
        1000;
    }

    const distractors: DistractorStat[] = activeOptions.map((opt) => {
      const count = optionCounts[opt] ?? 0;
      const percentage = n > 0 ? Math.round((count / n) * 1000) / 10 : 0;
      const isCorrect = opt === correctOpt;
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
