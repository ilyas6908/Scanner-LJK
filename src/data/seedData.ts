import type {
  KatrolConfig,
  LjkTemplate,
  OptionLetter,
  RosterStudent,
  SchoolIdentity,
  StudentSubmission,
} from '../types/ljk';
import { createDefaultKatrolConfig } from '../utils/scoring';

export const JUNIOR_HIGH_CLASS_OPTIONS: string[] = ['7', '8', '9'].flatMap((grade) =>
  ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((section) => `${grade}${section}`)
);

export const DEFAULT_ROSTER_STUDENTS: RosterStudent[] = [];

// Signatures of legacy sample roster rows previously bundled before real data mode,
// used only to purge unedited dummy entries without touching real imported students (e.g. 753 students).
export const LEGACY_DUMMY_ROSTER_SIGNATURES: Array<{
  id: string;
  studentId: string;
  studentName: string;
}> = [
  { id: 'ros-7a-01', studentId: '267101', studentName: 'Ahmad Fauzi Pratama' },
  { id: 'ros-7a-02', studentId: '267102', studentName: 'Alya Putri Ramadhani' },
  { id: 'ros-7a-03', studentId: '267103', studentName: 'Bagas Aditya Saputra' },
  { id: 'ros-7a-04', studentId: '267104', studentName: 'Citra Dewi Lestari' },
  { id: 'ros-7a-05', studentId: '267105', studentName: 'Dimas Maulana Hakim' },
  { id: 'ros-7a-06', studentId: '267106', studentName: 'Eka Nurul Hidayah' },
  { id: 'ros-7b-01', studentId: '267201', studentName: 'Fajar Rizky Nugroho' },
  { id: 'ros-7b-02', studentId: '267202', studentName: 'Gita Maharani Kusuma' },
  { id: 'ros-7b-03', studentId: '267203', studentName: 'Hendra Gunawan' },
  { id: 'ros-7b-04', studentId: '267204', studentName: 'Intan Permata Sari' },
  { id: 'ros-8a-01', studentId: '258101', studentName: 'Joko Susanto' },
  { id: 'ros-8a-02', studentId: '258102', studentName: 'Kartika Sari Putri' },
  { id: 'ros-8a-03', studentId: '258103', studentName: 'Lukman Ardiansyah' },
  { id: 'ros-8a-04', studentId: '258104', studentName: 'Maya Puspitasari' },
  { id: 'ros-9a-01', studentId: '249101', studentName: 'Naufal Rizky Ramadhan' },
  { id: 'ros-9a-02', studentId: '249102', studentName: 'Olivia Anggraini' },
  { id: 'ros-9a-03', studentId: '249103', studentName: 'Putra Mahendra' },
  { id: 'ros-9a-04', studentId: '249104', studentName: 'Rina Oktaviani' },
];

export function isLegacyDummyRosterStudent(student: RosterStudent): boolean {
  return LEGACY_DUMMY_ROSTER_SIGNATURES.some(
    (sig) =>
      sig.id === student.id &&
      sig.studentId === student.studentId &&
      sig.studentName.toLowerCase() === student.studentName.trim().toLowerCase()
  );
}

export function isLegacyDummySubmission(sub: StudentSubmission): boolean {
  return (
    sub.id.startsWith('sub-seed-') ||
    sub.id.startsWith('sub-ipa-seed-') ||
    sub.id.startsWith('sub-asas-seed-') ||
    sub.id.startsWith('dummy-')
  );
}

export function purgeLegacyDummyWorkspaceData(params: {
  rosterStudents: RosterStudent[];
  submissions: StudentSubmission[];
}): {
  rosterStudents: RosterStudent[];
  submissions: StudentSubmission[];
  removedRosterCount: number;
  removedSubmissionCount: number;
} {
  const nextRoster = params.rosterStudents.filter((s) => !isLegacyDummyRosterStudent(s));
  const nextSubs = params.submissions.filter((s) => !isLegacyDummySubmission(s));
  return {
    rosterStudents: nextRoster,
    submissions: nextSubs,
    removedRosterCount: params.rosterStudents.length - nextRoster.length,
    removedSubmissionCount: params.submissions.length - nextSubs.length,
  };
}

export const DEFAULT_SCHOOL_IDENTITY: SchoolIdentity = {
  schoolName: 'SMPN 1 GONDANG',
  teacherName: 'ILYAS, S.Pd.',
  teacherNip: '196908052007011026',
  subject: 'BAHASA INDONESIA',
  principalName: 'SUBAI, S.Pd.',
  principalNip: '196812071997031003',
};

const SEED_KEYS_20: Array<{ opt: OptionLetter; topic: string }> = [
  { opt: 'B', topic: 'Pemahaman Bacaan' },
  { opt: 'D', topic: 'Pemahaman Bacaan' },
  { opt: 'A', topic: 'Pemahaman Bacaan' },
  { opt: 'C', topic: 'Pemahaman Bacaan' },
  { opt: 'E', topic: 'Struktur Teks' },
  { opt: 'B', topic: 'Struktur Teks' },
  { opt: 'A', topic: 'Struktur Teks' },
  { opt: 'D', topic: 'Struktur Teks' },
  { opt: 'C', topic: 'Kaidah Kebahasaan' },
  { opt: 'B', topic: 'Kaidah Kebahasaan' },
  { opt: 'E', topic: 'Kaidah Kebahasaan' },
  { opt: 'A', topic: 'Kaidah Kebahasaan' },
  { opt: 'D', topic: 'Menyimpulkan Informasi' },
  { opt: 'C', topic: 'Menyimpulkan Informasi' },
  { opt: 'B', topic: 'Menyimpulkan Informasi' },
  { opt: 'E', topic: 'Menyimpulkan Informasi' },
  { opt: 'A', topic: 'Apresiasi Sastra' },
  { opt: 'C', topic: 'Apresiasi Sastra' },
  { opt: 'D', topic: 'Apresiasi Sastra' },
  { opt: 'B', topic: 'Apresiasi Sastra' },
];

export function createAsasPhotoTemplatePreset(
  overrides: Partial<LjkTemplate> = {}
): LjkTemplate {
  const now = new Date().toISOString();
  const part1Keys: OptionLetter[] = [
    'A', 'C', 'B', 'D', 'A', 'B', 'D', 'C', 'A', 'B',
    'C', 'D', 'A', 'B', 'C', 'D', 'B', 'A', 'C', 'D',
    'B', 'A', 'D', 'C', 'B', 'A', 'C', 'D', 'A', 'B',
  ];
  const part2Keys: OptionLetter[][] = [
    ['A', 'C'],
    ['B', 'D'],
    ['A', 'B', 'D'],
    ['B', 'C'],
    ['A', 'D'],
    ['A', 'B', 'C'],
    ['C', 'D'],
    ['A', 'C', 'D'],
    ['B', 'C', 'D'],
    ['A', 'B'],
  ];

  const part1Questions = part1Keys.map((opt, idx) => ({
    number: idx + 1,
    displayNumber: idx + 1,
    sectionLabel: 'I.',
    optionType: 'ABCD' as const,
    allowMultipleAnswers: false,
    correctOption: opt,
    correctOptions: [opt],
    topic: idx < 10 ? 'Pemahaman Teks' : idx < 20 ? 'Struktur & Kebahasaan' : 'Analisis Bacaan',
    weight: 1,
  }));

  const part2Questions = part2Keys.map((opts, idx) => ({
    number: 31 + idx,
    displayNumber: 26 + idx,
    sectionLabel: 'II.',
    optionType: '1234' as const,
    allowMultipleAnswers: true,
    correctOption: opts[0],
    correctOptions: opts,
    topic: 'Penalaran Kompleks (1–4, >1 Jawaban)',
    weight: 1,
  }));

  return {
    id: overrides.id ?? `tpl-asas-${Date.now()}`,
    name: overrides.name ?? 'ASAS I SMP Negeri Kab. Mojokerto (Model Foto)',
    subject: overrides.subject ?? 'Bahasa Indonesia',
    className: overrides.className ?? '7A',
    examDate: overrides.examDate ?? '2026-11-26',
    packageCode: overrides.packageCode ?? 'A',
    questionCount: 40,
    optionCount: 4,
    columns: 4,
    passingScore: overrides.passingScore ?? 75,
    wrongPenalty: 0,
    layoutPreset: 'mojokerto_asas',
    institutionHeader:
      overrides.institutionHeader ??
      'PEMERINTAH KABUPATEN MOJOKERTO\nDINAS PENDIDIKAN\nSMP NEGERI 1 GONDANG',
    examSubtitle:
      overrides.examSubtitle ??
      'ASESMEN SUMATIF AKHIR SEMESTER I\nTAHUN PELAJARAN 2026/2027',
    hasEssaySection: true,
    questions: overrides.questions ?? [...part1Questions, ...part2Questions],
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
  };
}

export const INITIAL_TEMPLATES: LjkTemplate[] = [
  createAsasPhotoTemplatePreset({
    id: 'tpl-asas-mojokerto-1',
    name: 'ASAS Bahasa Indonesia — SMPN 1 Gondang',
    subject: 'Bahasa Indonesia',
    className: '7A',
    examDate: '2026-11-26',
    createdAt: '2026-11-22T08:00:00.000Z',
    updatedAt: '2026-11-26T08:00:00.000Z',
  }),
  {
    id: 'tpl-uh-standar-20',
    name: 'Ulangan Harian Standar (20 Soal PG)',
    subject: 'Bahasa Indonesia',
    className: '7A',
    examDate: '2026-11-24',
    packageCode: 'A',
    questionCount: 20,
    optionCount: 5,
    columns: 2,
    passingScore: 75,
    wrongPenalty: 0,
    questions: SEED_KEYS_20.map((k, idx) => ({
      number: idx + 1,
      correctOption: k.opt,
      topic: k.topic,
      weight: 1,
    })),
    createdAt: '2026-11-20T08:00:00.000Z',
    updatedAt: '2026-11-24T09:00:00.000Z',
  },
];

export const INITIAL_KATROL_BY_TEMPLATE: Record<string, KatrolConfig> = {
  'tpl-asas-mojokerto-1': createDefaultKatrolConfig(),
  'tpl-uh-standar-20': createDefaultKatrolConfig(),
};
