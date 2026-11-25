export type OptionLetter = 'A' | 'B' | 'C' | 'D' | 'E';

export interface QuestionKeyItem {
  number: number;
  correctOption: OptionLetter;
  topic: string;
  weight: number;
}

export interface LjkTemplate {
  id: string;
  name: string;
  subject: string;
  className: string;
  examDate: string;
  packageCode: string;
  questionCount: number;
  optionCount: 4 | 5;
  columns: 1 | 2 | 3 | 4;
  passingScore: number; // KKM (0-100)
  wrongPenalty: number; // 0 by default, or e.g. -0.25 if negative marking enabled
  questions: QuestionKeyItem[];
  createdAt: string;
  updatedAt: string;
}

export type AnswerSelection = OptionLetter | null | 'MULTIPLE';

export interface StudentSubmission {
  id: string;
  templateId: string;
  studentName: string;
  studentId: string; // NIS / NIM
  attendanceNumber?: string; // Nomor Absen
  className: string;
  scannedAt: string;
  source: 'camera' | 'upload' | 'simulation' | 'manual';
  answers: AnswerSelection[]; // length === template.questionCount
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  multipleCount: number;
  rawScore: number; // 0 - 100
  confidenceScore?: number; // 0 - 100 OMR detection confidence
  notes?: string;
}

export type KatrolMethod =
  | 'none'
  | 'linear_minmax'
  | 'fixed_boost'
  | 'sqrt_curve'
  | 'kkm_floor';

export interface KatrolConfig {
  enabled: boolean;
  method: KatrolMethod;
  targetMin: number; // for linear_minmax
  targetMax: number; // for linear_minmax
  fixedDelta: number; // for fixed_boost
  curveExponent: number; // for sqrt_curve (e.g. 0.5 for square root, 0.65 milder)
  kkmFloorRatio: number; // 0..1 lift percentage toward KKM for students below KKM
  rounding: 'none' | 'round' | 'ceil';
}

export interface GradedSubmission extends StudentSubmission {
  finalScore: number;
  deltaScore: number;
  passedRaw: boolean;
  passedFinal: boolean;
  predicate: 'A' | 'B' | 'C' | 'D';
}

export interface DistractorStat {
  option: OptionLetter;
  count: number;
  percentage: number;
  isCorrect: boolean;
  isEffective: boolean; // >= 5% for distractors or correct option
}

export type DifficultyLabel = 'Sukar' | 'Sedang' | 'Mudah';
export type DiscriminationLabel = 'Sangat Baik' | 'Baik' | 'Cukup' | 'Jelek';
export type ItemStatusLabel = 'Diterima' | 'Revisi Pengecoh' | 'Perlu Perbaikan' | 'Dibuang';

export interface ItemAnalysisResult {
  questionNumber: number;
  correctOption: OptionLetter;
  topic: string;
  totalResponses: number;
  correctCount: number;
  blankCount: number;
  multipleCount: number;
  difficultyIndex: number; // P (0..1)
  difficultyLabel: DifficultyLabel;
  discriminationIndex: number; // D (-1..1)
  discriminationLabel: DiscriminationLabel;
  distractors: DistractorStat[];
  status: ItemStatusLabel;
  recommendation: string;
}

export interface TopicAnalysisResult {
  topic: string;
  questionCount: number;
  averageAccuracy: number; // 0..100
  masteryStatus: 'Tuntas' | 'Perlu Penguatan' | 'Remedial';
}

export interface DistributionBucket {
  label: string;
  min: number;
  max: number;
  rawCount: number;
  finalCount: number;
}

export interface LearningSummary {
  totalStudents: number;
  rawMean: number;
  finalMean: number;
  rawMedian: number;
  finalMedian: number;
  rawStdDev: number;
  finalStdDev: number;
  rawMin: number;
  rawMax: number;
  finalMin: number;
  finalMax: number;
  rawPassCount: number;
  finalPassCount: number;
  rawPassRate: number;
  finalPassRate: number;
  distribution: DistributionBucket[];
  topicAnalysis: TopicAnalysisResult[];
}

export interface RankedStudentEntry {
  rank: number;
  submission: GradedSubmission;
  isHighestScore: boolean;
}

export interface AppBackupData {
  version: string;
  exportedAt: string;
  templates: LjkTemplate[];
  submissions: StudentSubmission[];
  katrolByTemplate: Record<string, KatrolConfig>;
  activeTemplateId: string;
  markedTopScorersByTemplate?: Record<string, string[]>;
}

export type ActiveTab = 'scan' | 'template' | 'rekap' | 'analisis' | 'cadangkan';
