import type {
  AnswerSelection,
  KatrolConfig,
  LjkTemplate,
  OptionLetter,
  StudentSubmission,
} from '../types/ljk';
import { createDefaultKatrolConfig, gradeAnswers } from '../utils/scoring';

const SEED_KEYS_20: Array<{ opt: OptionLetter; topic: string }> = [
  { opt: 'B', topic: 'Aljabar Linear' },
  { opt: 'D', topic: 'Aljabar Linear' },
  { opt: 'A', topic: 'Aljabar Linear' },
  { opt: 'C', topic: 'Aljabar Linear' },
  { opt: 'E', topic: 'Trigonometri' },
  { opt: 'B', topic: 'Trigonometri' },
  { opt: 'A', topic: 'Trigonometri' },
  { opt: 'D', topic: 'Trigonometri' },
  { opt: 'C', topic: 'Kalkulus Dasar' },
  { opt: 'B', topic: 'Kalkulus Dasar' },
  { opt: 'E', topic: 'Kalkulus Dasar' },
  { opt: 'A', topic: 'Kalkulus Dasar' },
  { opt: 'D', topic: 'Peluang & Kombinatorik' },
  { opt: 'C', topic: 'Peluang & Kombinatorik' },
  { opt: 'B', topic: 'Peluang & Kombinatorik' },
  { opt: 'E', topic: 'Peluang & Kombinatorik' },
  { opt: 'A', topic: 'Statistika' },
  { opt: 'C', topic: 'Statistika' },
  { opt: 'D', topic: 'Statistika' },
  { opt: 'B', topic: 'Statistika' },
];

export const INITIAL_TEMPLATES: LjkTemplate[] = [
  {
    id: 'tpl-math-xi-a',
    name: 'PAS Matematika Wajib Kelas XI',
    subject: 'Matematika (Umum / Wajib)',
    className: 'XI IPA 1',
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
  {
    id: 'tpl-ipa-ix-b',
    name: 'Ulangan Harian IPA Terpadu',
    subject: 'Ilmu Pengetahuan Alam (IPA)',
    className: 'IX A',
    examDate: '2026-11-25',
    packageCode: 'B',
    questionCount: 10,
    optionCount: 4,
    columns: 1,
    passingScore: 75,
    wrongPenalty: 0,
    questions: [
      { number: 1, correctOption: 'A', topic: 'Listrik Dinamis', weight: 1 },
      { number: 2, correctOption: 'C', topic: 'Listrik Dinamis', weight: 1 },
      { number: 3, correctOption: 'B', topic: 'Listrik Dinamis', weight: 1 },
      { number: 4, correctOption: 'D', topic: 'Sistem Reproduksi', weight: 1 },
      { number: 5, correctOption: 'A', topic: 'Sistem Reproduksi', weight: 1 },
      { number: 6, correctOption: 'B', topic: 'Pewarisan Sifat', weight: 1 },
      { number: 7, correctOption: 'C', topic: 'Pewarisan Sifat', weight: 1 },
      { number: 8, correctOption: 'D', topic: 'Pewarisan Sifat', weight: 1 },
      { number: 9, correctOption: 'A', topic: 'Bioteknologi', weight: 1 },
      { number: 10, correctOption: 'B', topic: 'Bioteknologi', weight: 1 },
    ],
    createdAt: '2026-11-21T08:00:00.000Z',
    updatedAt: '2026-11-25T08:00:00.000Z',
  },
];

// Deterministic realistic student patterns for meaningful psychometric Item Analysis (P, D, Distractors)
const STUDENT_PROFILES: Array<{
  name: string;
  nis: string;
  absen: string;
  cls: string;
  answers: AnswerSelection[];
  source: StudentSubmission['source'];
}> = [
  {
    name: 'Alya Putri Ramadhani',
    nis: '241101',
    absen: '01',
    cls: 'XI IPA 1',
    source: 'camera',
    answers: ['B', 'D', 'A', 'C', 'E', 'B', 'A', 'D', 'C', 'B', 'E', 'A', 'D', 'C', 'B', 'E', 'A', 'C', 'D', 'B'],
  },
  {
    name: 'Bagas Pratama Wijaya',
    nis: '241102',
    absen: '02',
    cls: 'XI IPA 1',
    source: 'camera',
    answers: ['B', 'D', 'A', 'C', 'E', 'B', 'A', 'D', 'C', 'B', 'D', 'A', 'D', 'C', 'B', 'E', 'A', 'C', 'D', 'B'],
  },
  {
    name: 'Citra Dewi Lestari',
    nis: '241103',
    absen: '03',
    cls: 'XI IPA 1',
    source: 'camera',
    answers: ['B', 'D', 'A', 'C', 'E', 'B', 'A', 'C', 'C', 'B', 'E', 'A', 'D', 'C', 'A', 'E', 'A', 'C', 'D', 'B'],
  },
  {
    name: 'Dimas Aditya Saputra',
    nis: '241104',
    absen: '04',
    cls: 'XI IPA 1',
    source: 'upload',
    answers: ['B', 'D', 'A', 'C', 'E', 'B', 'A', 'D', 'C', 'B', 'A', 'A', 'D', 'B', 'B', 'D', 'A', 'C', 'D', 'B'],
  },
  {
    name: 'Eka Nurul Hidayah',
    nis: '241105',
    absen: '05',
    cls: 'XI IPA 1',
    source: 'camera',
    answers: ['B', 'D', 'A', 'C', 'E', 'C', 'A', 'D', 'C', 'B', 'E', 'A', 'B', 'C', 'B', 'E', 'A', 'C', 'A', 'B'],
  },
  {
    name: 'Fajar Maulana Hakim',
    nis: '241106',
    absen: '06',
    cls: 'XI IPA 1',
    source: 'camera',
    answers: ['B', 'D', 'A', 'C', 'E', 'B', 'C', 'D', 'A', 'B', 'D', 'A', 'D', 'C', 'B', 'A', 'A', 'C', 'D', 'C'],
  },
  {
    name: 'Gita Maharani Kusuma',
    nis: '241107',
    absen: '07',
    cls: 'XI IPA 1',
    source: 'camera',
    answers: ['B', 'D', 'A', 'B', 'E', 'B', 'A', 'A', 'C', 'B', 'C', 'A', 'D', 'C', 'D', 'E', 'A', 'B', 'D', 'B'],
  },
  {
    name: 'Hendra Gunawan',
    nis: '241108',
    absen: '08',
    cls: 'XI IPA 1',
    source: 'upload',
    answers: ['B', 'D', 'A', 'C', 'D', 'B', 'A', 'D', 'B', 'B', 'C', 'C', 'D', 'C', 'B', 'D', 'A', 'C', 'C', 'B'],
  },
  {
    name: 'Intan Permata Sari',
    nis: '241109',
    absen: '09',
    cls: 'XI IPA 1',
    source: 'camera',
    answers: ['B', 'C', 'A', 'C', 'E', 'A', 'A', 'D', 'C', 'D', 'B', 'A', 'D', 'A', 'B', 'E', 'B', 'C', 'D', 'B'],
  },
  {
    name: 'Joko Susanto',
    nis: '241110',
    absen: '10',
    cls: 'XI IPA 1',
    source: 'camera',
    answers: ['B', 'D', 'B', 'C', 'A', 'B', 'D', 'D', 'C', 'B', 'A', 'B', 'D', 'C', 'C', 'C', 'A', 'D', 'D', 'B'],
  },
  {
    name: 'Kartika Sari Putri',
    nis: '241111',
    absen: '11',
    cls: 'XI IPA 1',
    source: 'camera',
    answers: ['B', 'D', 'A', 'A', 'E', 'E', 'A', 'B', 'C', 'E', 'D', 'A', 'C', 'C', 'B', 'B', 'A', 'C', 'B', 'A'],
  },
  {
    name: 'Lukman Ardiansyah',
    nis: '241112',
    absen: '12',
    cls: 'XI IPA 1',
    source: 'upload',
    answers: ['A', 'D', 'A', 'C', 'B', 'B', 'B', 'D', 'D', 'B', 'C', 'D', 'D', 'C', 'E', 'D', 'A', 'A', 'D', 'B'],
  },
  {
    name: 'Maya Puspitasari',
    nis: '241113',
    absen: '01',
    cls: 'XI IPA 2',
    source: 'camera',
    answers: ['B', 'A', 'A', 'C', 'C', 'D', 'A', 'D', 'C', 'A', 'B', 'A', 'A', 'C', 'B', 'C', 'D', 'C', 'A', 'B'],
  },
  {
    name: 'Naufal Rizky Ramadhan',
    nis: '241114',
    absen: '02',
    cls: 'XI IPA 2',
    source: 'camera',
    answers: ['B', 'D', 'C', 'C', 'E', 'C', 'E', 'B', 'A', 'B', 'D', 'E', 'D', 'D', 'A', 'B', 'A', 'C', 'D', 'E'],
  },
  {
    name: 'Olivia Anggraini',
    nis: '241115',
    absen: '03',
    cls: 'XI IPA 2',
    source: 'camera',
    answers: ['C', 'D', 'A', 'E', 'D', 'B', 'C', 'A', 'C', 'C', 'A', 'B', 'D', 'B', 'B', 'A', 'E', 'C', 'C', 'B'],
  },
  {
    name: 'Putra Mahendra',
    nis: '241116',
    absen: '04',
    cls: 'XI IPA 2',
    source: 'camera',
    answers: ['B', 'B', 'D', 'C', 'A', 'E', 'B', 'D', 'B', 'D', 'C', 'A', 'E', 'C', 'D', 'B', 'A', 'E', 'B', 'D'],
  },
  {
    name: 'Rina Oktaviani',
    nis: '241117',
    absen: '05',
    cls: 'XI IPA 2',
    source: 'upload',
    answers: ['D', 'D', 'A', 'B', 'C', 'A', 'D', 'C', 'C', 'B', 'B', 'E', 'D', 'A', 'C', 'D', 'C', 'C', 'D', 'A'],
  },
  {
    name: 'Satria Wibowo',
    nis: '241118',
    absen: '06',
    cls: 'XI IPA 2',
    source: 'camera',
    answers: ['B', 'C', 'E', 'A', 'B', 'D', 'C', 'D', 'D', 'A', 'E', 'C', 'B', 'D', 'B', 'A', 'A', 'B', 'E', null],
  },
];

export function buildSeedSubmissions(): StudentSubmission[] {
  const mathTpl = INITIAL_TEMPLATES[0];
  return STUDENT_PROFILES.map((p, idx) => {
    const graded = gradeAnswers(p.answers, mathTpl);
    return {
      id: `sub-seed-${idx + 1}`,
      templateId: mathTpl.id,
      studentName: p.name,
      studentId: p.nis,
      attendanceNumber: p.absen,
      className: p.cls,
      scannedAt: new Date(Date.UTC(2026, 10, 24, 9, 10 + idx * 2)).toISOString(),
      source: p.source,
      answers: p.answers,
      correctCount: graded.correctCount,
      wrongCount: graded.wrongCount,
      blankCount: graded.blankCount,
      multipleCount: graded.multipleCount,
      rawScore: graded.rawScore,
      confidenceScore: 93 + (idx % 6),
    };
  });
}

export const INITIAL_KATROL_BY_TEMPLATE: Record<string, KatrolConfig> = {
  'tpl-math-xi-a': {
    ...createDefaultKatrolConfig(),
    enabled: false,
    method: 'linear_minmax',
    targetMin: 68,
    targetMax: 100,
  },
  'tpl-ipa-ix-b': createDefaultKatrolConfig(),
};
