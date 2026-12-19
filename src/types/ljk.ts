export type OptionLetter = 'A' | 'B' | 'C' | 'D' | 'E';

export type LjkLayoutPreset = 'standard' | 'mojokerto_asas' | 'custom_photo';

export type QuestionType =
  | 'pg_single'
  | 'pg_complex'
  | 'true_false'
  | 'matching'
  | 'short_answer'
  | 'essay';

export interface LjkSectionConfig {
  id: string;
  sectionLabel: string;
  title: string;
  questionType: QuestionType;
  startNumber: number;
  endNumber: number;
  optionFormat: 'ABCD' | 'ABCDE' | '1234' | '12345' | 'BS' | 'MATCH' | 'TEXT';
  allowMultipleAnswers: boolean;
  columnsEstimate?: number;
}

export interface QuestionKeyItem {
  number: number;
  displayNumber?: number;
  sectionId?: string;
  sectionLabel?: string;
  questionType?: QuestionType;
  optionType?: 'ABCD' | '1234' | 'BS';
  allowMultipleAnswers?: boolean;
  correctOption: OptionLetter;
  correctOptions?: OptionLetter[];
  correctTextAnswer?: string;
  topic: string;
  weight: number;
}

export type ScoringScaleMode = 'normalized_100' | 'sum_points';
export type PgComplexScoringMode = 'exact' | 'partial';

export interface QuestionTypeScoringRule {
  pointsPerQuestion: number;
  wrongPenalty: number;
  pgComplexMode?: PgComplexScoringMode;
}

export interface TemplateScoringConfig {
  scaleMode: ScoringScaleMode;
  rulesByType: Partial<Record<QuestionType, QuestionTypeScoringRule>>;
}

export interface KurmerAssessmentMeta {
  fase?: string;
  semester?: string;
  academicYear?: string;
  assessmentType?: string;
  enrichmentThreshold?: number; // Default 90
  city?: string;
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
  passingScore: number; // KKTP / KKM (0-100)
  wrongPenalty: number; // 0 by default, or e.g. -0.25 if negative marking enabled
  layoutPreset?: LjkLayoutPreset;
  institutionHeader?: string;
  examSubtitle?: string;
  hasEssaySection?: boolean;
  sections?: LjkSectionConfig[];
  scoringConfig?: TemplateScoringConfig;
  kurmerMeta?: KurmerAssessmentMeta;
  sourcePhotoSummary?: string;
  questions: QuestionKeyItem[];
  createdAt: string;
  updatedAt: string;
}

export type AnswerSelection = OptionLetter | OptionLetter[] | (string & {}) | null | 'MULTIPLE';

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
  remedialScore?: number; // 0 - 100 optional remedial input score
  remedialTopics?: string; // TP / Materi yang Belum Dikuasai
  remedialMethod?: string; // Bentuk Pembelajaran Remedial
  enrichmentActivity?: string; // Bentuk Kegiatan Pengayaan
  enrichmentProduct?: string; // Produk / Hasil Pengayaan
  enrichmentNotes?: string; // Catatan / Apresiasi Guru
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
  correctOptions?: OptionLetter[];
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

export interface ExecutiveSummaryStudentAlert {
  id: string;
  studentName: string;
  className: string;
  finalScore: number;
  rawScore: number;
}

export interface ExecutiveSummaryData {
  totalStudents: number;
  rawMean: number;
  finalMean: number;
  passingScore: number;
  passCount: number;
  passRate: number;
  remedialCount: number;
  criticalThreshold: number;
  criticalAttentionCount: number;
  criticalStudents: ExecutiveSummaryStudentAlert[];
  highestScore: number;
  lowestScore: number;
  katrolApplied: boolean;
}

export interface RankedStudentEntry {
  rank: number;
  submission: GradedSubmission;
  isHighestScore: boolean;
}

export interface SchoolIdentity {
  schoolName: string;
  teacherName: string;
  teacherNip: string;
  subject: string;
  principalName: string;
  principalNip: string;
}

export interface RosterStudent {
  id: string;
  studentName: string;
  studentId: string;
  attendanceNumber: string;
  className: string;
}

export interface RemedialWeakTopic {
  topic: string;
  correct: number;
  total: number;
  wrongCount: number;
  accuracy: number;
  questionNumbers: string[];
}

export interface RemedialStudentEntry {
  student: GradedSubmission;
  scoreGap: number;
  wrongNumbers: string[];
  blankNumbers: string[];
  weakTopics: RemedialWeakTopic[];
  studyMaterials: string[];
  hasPerQuestionData: boolean;
}

export interface RemedialTopicNeed {
  topic: string;
  questionNumbers: string[];
  classAccuracy: number;
  difficultItems: string[];
  masteryStatus: TopicAnalysisResult['masteryStatus'];
  recommendedFocus: string;
}

export interface RemedialPlanReport {
  passingScore: number;
  totalStudents: number;
  remedialCount: number;
  students: RemedialStudentEntry[];
  topicNeeds: RemedialTopicNeed[];
}

export interface AppBackupData {
  version: string;
  exportedAt: string;
  templates: LjkTemplate[];
  submissions: StudentSubmission[];
  katrolByTemplate: Record<string, KatrolConfig>;
  activeTemplateId: string;
  markedTopScorersByTemplate?: Record<string, string[]>;
  schoolIdentity?: SchoolIdentity;
  rosterStudents?: RosterStudent[];
}

export type TrendMode = 'per_exam' | 'per_date' | 'per_month' | 'per_semester';

export interface TrendPoint {
  id: string;
  label: string;
  date: string;
  subject: string;
  className: string;
  studentCount: number;
  examCount?: number;
  rawMean: number;
  finalMean: number;
  passingScore: number;
  passRate: number;
}

export interface StudentAiSummaryTopicStat {
  topic: string;
  correct: number;
  total: number;
  wrongCount: number;
  accuracy: number;
}

export interface StudentAiSummaryPayload {
  studentName: string;
  className: string;
  subject: string;
  examName: string;
  rawScore: number;
  finalScore: number;
  passingScore: number;
  passedFinal: boolean;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  totalQuestions: number;
  classMeanFinal: number;
  classMeanRaw: number;
  classPassRate: number;
  katrolEnabled: boolean;
  hasPerQuestionData: boolean;
  topicBreakdown: StudentAiSummaryTopicStat[];
  wrongQuestionNumbers: string[];
}

export interface StudentAiSummaryResult {
  performanceNarrative: string;
  classComparison: string;
  remedialAdvice: string;
  priorityTopics: string[];
}

export interface SmartAnnotationWrongItemDetail {
  displayNumber: string;
  topic: string;
  questionType: string;
  status: 'wrong' | 'blank' | 'multiple';
  studentAnswer: string;
  correctKey: string;
}

export interface SmartAnnotationPayload {
  studentName: string;
  className: string;
  subject: string;
  examName: string;
  rawScore: number;
  finalScore: number;
  passingScore: number;
  passedFinal: boolean;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  multipleCount: number;
  totalQuestions: number;
  hasPerQuestionData: boolean;
  topicBreakdown: StudentAiSummaryTopicStat[];
  masteredTopics: string[];
  wrongItems: SmartAnnotationWrongItemDetail[];
}

export interface SmartAnnotationItem {
  label: string;
  detail: string;
}

export interface SmartAnnotationResult {
  strengths: SmartAnnotationItem[];
  weaknesses: SmartAnnotationItem[];
  errorPattern: string;
}

export type RelativePerformanceStatus = 'above' | 'equal' | 'below';

export interface ClassAverageStat {
  className: string;
  studentCount: number;
  rawMean: number;
  finalMean: number;
}

export interface ClassRelativeComparison {
  className: string;
  classMeanFinal: number;
  classMeanRaw: number;
  deltaFromClassMean: number;
  status: RelativePerformanceStatus;
  label: string;
}

export interface DifficultTopicClassStat {
  className: string;
  accuracy: number;
  studentCount: number;
}

export interface DifficultTopicEntry {
  topic: string;
  subject: string;
  questionCount: number;
  averageAccuracy: number;
  errorRate: number;
  averageDifficultyP: number;
  masteryStatus: TopicAnalysisResult['masteryStatus'];
  hardQuestionNumbers: string[];
  totalAttempts: number;
  totalWrongOrBlank: number;
  classBreakdown: DifficultTopicClassStat[];
}

export interface TopicRemedialResourceLink {
  title: string;
  url: string;
  domain: string;
}

export interface TopicRemedialResourceResult {
  topic: string;
  subject: string;
  remedialTips: string;
  links: TopicRemedialResourceLink[];
  searchQueries: string[];
}

export interface RemedialSessionStudent {
  id: string;
  studentName: string;
  studentId: string;
  attendanceNumber: string;
  finalScore: number;
  scoreGap: number;
  weakTopics: string[];
}

export interface RemedialCalendarSession {
  id: string;
  templateId: string;
  examName: string;
  subject: string;
  className: string;
  date: string;
  startTime: string;
  endTime: string;
  room: string;
  focusTopics: string[];
  students: RemedialSessionStudent[];
  status: 'terjadwal' | 'selesai';
  notes?: string;
}

export interface RemedialCalendarAutoConfig {
  startDate: string;
  defaultStartTime: string;
  durationMinutes: number;
  sessionsPerDay: 1 | 2;
  skipWeekends: boolean;
  defaultRoom: string;
}

export type KurmerFollowUpStatus = 'PENGAYAAN' | 'TUNTAS' | 'REMEDIAL';
export type KurmerItemCategory = 'Mudah' | 'Sedang' | 'Sukar';
export type KurmerItemRecommendation = 'Revisi (Mudah)' | 'Dipakai' | 'Revisi (Sukar)';

export interface KurmerResolvedMeta {
  schoolName: string;
  subject: string;
  classLabel: string;
  fase: string;
  classAndFase: string;
  semester: string;
  academicYear: string;
  semesterAndYear: string;
  assessmentType: string;
  examDateIso: string;
  examDateFormatted: string;
  teacherName: string;
  teacherNip: string;
  principalName: string;
  principalNip: string;
  city: string;
  kktp: number;
  enrichmentThreshold: number;
}

export interface KurmerItemSummary {
  questionNumber: number;
  displayNumber: string;
  keyDisplay: string;
  topic: string;
  correctCount: number;
  wrongCount: number;
  totalResponses: number;
  difficultyIndex: number; // P = B / JS
  category: KurmerItemCategory;
  percentCorrect: number; // 0..100 integer
  recommendation: KurmerItemRecommendation;
}

export interface KurmerMatrixRow {
  no: number;
  submissionId: string;
  studentName: string;
  studentId: string;
  attendanceNumber: string;
  className: string;
  answersDisplay: string[];
  correctFlags: boolean[];
  correctCount: number;
  wrongCount: number;
  score: number;
  statusKktp: 'TUNTAS' | 'BELUM TUNTAS';
  followUp: KurmerFollowUpStatus;
  remedialScore?: number;
  notes?: string;
}

export interface KurmerRemedialRow {
  no: number;
  submissionId: string;
  studentName: string;
  studentId: string;
  className: string;
  initialScore: number;
  remedialTopics: string;
  autoSuggestedTopics: string;
  remedialMethod: string;
  remedialScore?: number;
  finalScore: number; // MAX(initialScore, remedialScore)
  status: 'TUNTAS' | 'BELUM TUNTAS';
}

export interface KurmerEnrichmentRow {
  no: number;
  submissionId: string;
  studentName: string;
  studentId: string;
  className: string;
  assessmentScore: number;
  enrichmentActivity: string;
  enrichmentProduct: string;
  enrichmentNotes: string;
}

export interface KurmerClassSummary {
  activeQuestionCount: number;
  studentCount: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  tuntasCount: number;
  remedialCount: number;
  pengayaanCount: number;
  classicalMasteryRate: number; // 0..100 (1 decimal)
}

export interface KurmerReportBundle {
  meta: KurmerResolvedMeta;
  summary: KurmerClassSummary;
  itemSummaries: KurmerItemSummary[];
  matrixRows: KurmerMatrixRow[];
  remedialRows: KurmerRemedialRow[];
  enrichmentRows: KurmerEnrichmentRow[];
}

export type ActiveTab = 'scan' | 'template' | 'rekap' | 'analisis' | 'cadangkan';
