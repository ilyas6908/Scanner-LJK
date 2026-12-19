import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SCHOOL_IDENTITY,
  INITIAL_KATROL_BY_TEMPLATE,
  INITIAL_TEMPLATES,
  JUNIOR_HIGH_CLASS_OPTIONS,
  LEGACY_DUMMY_ROSTER_SIGNATURES,
  createAsasPhotoTemplatePreset,
  purgeLegacyDummyWorkspaceData,
} from '../data/seedData';
import {
  applyKatrolToScore,
  buildRankLookupBySubmissionId,
  buildStudentAnswerDetails,
  calculateSmartKatrolConfig,
  compareStudentToClassAverage,
  computeClassScoreAverages,
  computeStudentRankings,
  computeTemplateMaxPointsSummary,
  createDefaultKatrolConfig,
  filterGradedSubmissions,
  formatQuestionKeyDisplay,
  getOptionDisplayLabel,
  getQuestionCorrectOptions,
  getTopRankedEntries,
  getTopScorerIds,
  gradeAnswers,
  gradeSubmissionsWithKatrol,
} from './scoring';
import {
  buildRosterExportWorkbook,
  buildRosterTemplateWorkbook,
  generateRosterTemplateCsv,
  mergeRosterStudents,
  normalizeClassName,
  parseRosterSpreadsheet,
  parseStudentCsv,
} from './csvImporter';
import {
  chunkRosterStudents,
  decodeAnswerItems,
  encodeAnswerItems,
  flattenRosterChunks,
  stripUndefinedDeep,
  toSafeFirestoreDocId,
} from './cloudSyncHelpers';
import {
  buildKurmerReportBundle,
  buildRemedialPlan,
  buildRemedialScheduleIcs,
  classifyKurmerFollowUp,
  classifyKurmerItemP,
  computeCollectiveDifficultTopics,
  computeExecutiveSummary,
  computeItemAnalysis,
  computeLearningSummary,
  computeNextSchoolWeekday,
  computeTrendAnalysis,
  formatIndonesianDate,
  generateAutoRemedialSchedule,
} from './analytics';
import { buildBackupPayload, parseAndValidateBackup, serializeBackupJson } from './backup';
import { analyzeOmrBuffer, computeBubbleLayout, renderSyntheticLjkBuffer } from './omrEngine';
import { buildPrintableLjkSvg } from './printLjk';
import { Packer } from 'docx';
import {
  buildAnalysisChartsPdfDocument,
  buildAnalysisDocxDocument,
  buildAnalysisExcelWorkbook,
  buildKurmerExcelWorkbook,
  buildKurmerPdfDocument,
  buildRekapCsvContent,
  buildRekapExcelWorkbook,
  buildRemedialListPdfDocument,
  buildRemedialSchedulePdfDocument,
  buildReportDocxDocument,
  buildTop10CertificatesPdfDocument,
  buildUnifiedAutoPdfDocument,
} from './exporters';
import {
  buildStudentAiSummaryPayload,
  getStudentAiSummarySignature,
} from './aiSummary';
import {
  buildSmartAnnotationPayload,
  getSmartAnnotationSignature,
} from './smartAnnotations';
import type { AnswerSelection, LjkTemplate, OptionLetter, RosterStudent, StudentSubmission } from '../types/ljk';

function createFixtureTemplate10(): LjkTemplate {
  const keys: Array<{ opt: OptionLetter; topic: string }> = [
    { opt: 'A', topic: 'Membaca Teks' },
    { opt: 'C', topic: 'Membaca Teks' },
    { opt: 'B', topic: 'Struktur Teks' },
    { opt: 'D', topic: 'Struktur Teks' },
    { opt: 'A', topic: 'Kebahasaan' },
    { opt: 'B', topic: 'Kebahasaan' },
    { opt: 'C', topic: 'Simpulan' },
    { opt: 'D', topic: 'Simpulan' },
    { opt: 'A', topic: 'Sastra' },
    { opt: 'B', topic: 'Sastra' },
  ];
  return {
    id: 'tpl-fixture-10',
    name: 'Ulangan Harian Bahasa Indonesia',
    subject: 'Bahasa Indonesia',
    className: '7A',
    examDate: '2026-10-15',
    packageCode: 'A',
    questionCount: 10,
    optionCount: 4,
    columns: 1,
    passingScore: 75,
    wrongPenalty: 0,
    questions: keys.map((k, idx) => ({
      number: idx + 1,
      correctOption: k.opt,
      topic: k.topic,
      weight: 1,
    })),
    createdAt: '2026-10-15T08:00:00.000Z',
    updatedAt: '2026-10-15T08:00:00.000Z',
  };
}

function createFixtureSubmissions(tpl: LjkTemplate, count = 12): StudentSubmission[] {
  const names = [
    'Andini Puspita', 'Budi Santoso', 'Citra Dewi Lestari', 'Damar Wijaya',
    'Eka Nurul Hidayah', 'Fajar Pratama', 'Gita Maharani', 'Hendra Gunawan',
    'Intan Permata', 'Joko Susanto', 'Kartika Putri', 'Lukman Hakim',
  ];
  const opts: OptionLetter[] = ['A', 'B', 'C', 'D', 'E'].slice(0, tpl.optionCount) as OptionLetter[];
  return Array.from({ length: count }, (_, idx) => {
    const accuracy = idx < 4 ? 0.9 : idx < 8 ? 0.75 : 0.45;
    const answers: AnswerSelection[] = tpl.questions.map((q, qIdx) => {
      const correct = ((qIdx * 17 + idx * 13) % 100) < accuracy * 100;
      if (q.allowMultipleAnswers) {
        const keyOpts = getQuestionCorrectOptions(q);
        return correct ? keyOpts : [opts[0]];
      }
      if (correct) return q.correctOption;
      const wrong = opts.filter((o) => o !== q.correctOption);
      return wrong[qIdx % wrong.length];
    });
    const graded = gradeAnswers(answers, tpl);
    return {
      id: `sub-real-${tpl.id}-${idx + 1}`,
      templateId: tpl.id,
      studentName: names[idx % names.length],
      studentId: `2671${String(idx + 1).padStart(2, '0')}`,
      attendanceNumber: String(idx + 1).padStart(2, '0'),
      className: idx % 2 === 0 ? '7A' : '7B',
      scannedAt: `${tpl.examDate}T09:00:00.000Z`,
      source: 'upload',
      answers,
      ...graded,
      confidenceScore: 98,
    };
  });
}

test('gradeAnswers accurately counts correct, wrong, blank, and multiple marks', () => {
  const tpl = createFixtureTemplate10();
  const answers: AnswerSelection[] = ['A', 'C', 'B', 'A', null, 'MULTIPLE', 'C', 'D', 'A', 'B'];
  const result = gradeAnswers(answers, tpl);

  assert.equal(result.correctCount, 7);
  assert.equal(result.blankCount, 1);
  assert.equal(result.multipleCount, 1);
  assert.equal(result.wrongCount, 2); // 'A' on #4 + 'MULTIPLE' on #6
  assert.equal(result.rawScore, 70);
});

test('applyKatrolToScore supports linear_minmax, fixed_boost, sqrt_curve, and kkm_floor', () => {
  const allScores = [40, 60, 80, 90];

  const linearCfg = {
    ...createDefaultKatrolConfig(),
    enabled: true,
    method: 'linear_minmax' as const,
    targetMin: 70,
    targetMax: 95,
    rounding: 'round' as const,
  };
  assert.equal(applyKatrolToScore(40, allScores, 75, linearCfg), 70);
  assert.equal(applyKatrolToScore(90, allScores, 75, linearCfg), 95);
  assert.equal(applyKatrolToScore(65, allScores, 75, linearCfg), 83);

  const boostCfg = {
    ...createDefaultKatrolConfig(),
    enabled: true,
    method: 'fixed_boost' as const,
    fixedDelta: 15,
  };
  assert.equal(applyKatrolToScore(92, allScores, 75, boostCfg), 100);
  assert.equal(applyKatrolToScore(60, allScores, 75, boostCfg), 75);

  const kkmCfg = {
    ...createDefaultKatrolConfig(),
    enabled: true,
    method: 'kkm_floor' as const,
    kkmFloorRatio: 0.8,
  };
  assert.equal(applyKatrolToScore(55, allScores, 75, kkmCfg), 71);
  assert.equal(applyKatrolToScore(85, allScores, 75, kkmCfg), 85);
});

test('computeLearningSummary and computeItemAnalysis produce valid psychometric metrics', () => {
  const tpl = createFixtureTemplate10();
  const subs = createFixtureSubmissions(tpl, 12);
  const katrol = { ...createDefaultKatrolConfig(), enabled: true, method: 'fixed_boost' as const, fixedDelta: 5 };

  const graded = gradeSubmissionsWithKatrol(subs, tpl, katrol);
  assert.equal(graded.length, subs.length);
  assert.ok(graded.every((g) => g.finalScore >= g.rawScore));

  const summary = computeLearningSummary(subs, tpl, katrol);
  assert.equal(summary.totalStudents, 12);
  assert.ok(summary.finalMean >= summary.rawMean);
  assert.ok(summary.topicAnalysis.length >= 4);

  const items = computeItemAnalysis(subs, tpl);
  assert.equal(items.length, tpl.questionCount);
  for (const item of items) {
    assert.ok(item.difficultyIndex >= 0 && item.difficultyIndex <= 1);
    assert.ok(item.discriminationIndex >= -1 && item.discriminationIndex <= 1);
    assert.equal(item.distractors.length, tpl.optionCount);
  }
});

test('backup serialization and validation round-trips cleanly and rejects invalid JSON', () => {
  const tpl = createFixtureTemplate10();
  const subs = createFixtureSubmissions(tpl, 6);
  const payload = buildBackupPayload(INITIAL_TEMPLATES, subs, {}, INITIAL_TEMPLATES[0].id);
  const raw = serializeBackupJson(payload);

  const parsed = parseAndValidateBackup(raw);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.templates.length, INITIAL_TEMPLATES.length);
    assert.equal(parsed.data.submissions.length, subs.length);
  }

  const bad = parseAndValidateBackup('{"invalid": true}');
  assert.equal(bad.ok, false);
});

test('OMR engine detects fiducial corner markers and reads synthetic filled bubbles accurately', () => {
  const tpl = createFixtureTemplate10();
  const expected: AnswerSelection[] = ['A', 'C', 'B', 'D', 'A', 'B', null, 'D', 'MULTIPLE', 'B'];
  const buffer = renderSyntheticLjkBuffer(900, 1272, tpl, expected);

  const scan = analyzeOmrBuffer(buffer, tpl, 0.28);
  assert.equal(scan.markersDetected, true);
  assert.deepEqual(scan.answers, expected);
  assert.ok(scan.averageConfidence >= 70);
});

test('buildPrintableLjkSvg renders vector SVG with exact paper size and blank vs answer-key mode', () => {
  const tpl = createFixtureTemplate10();
  const blankSvg = buildPrintableLjkSvg(tpl, { paperSize: 'F4', mode: 'blank' });
  assert.ok(blankSvg.includes('width="215mm" height="330mm"'));
  assert.ok(blankSvg.includes('LEMBAR JAWABAN KOMPUTER (LJK)'));
  assert.ok(!blankSvg.includes('fill="#0f172a" stroke="#0f172a"'));

  const keySvg = buildPrintableLjkSvg(tpl, { paperSize: 'A4', mode: 'answer_key' });
  assert.ok(keySvg.includes('width="210mm" height="297mm"'));
  assert.ok(keySvg.includes('KUNCI JAWABAN GURU (MASTER LJK)'));
  assert.ok(keySvg.includes('fill="#0f172a" stroke="#0f172a"'));
});

test('computeStudentRankings sorts highest to lowest, preserves competition ties, and identifies top scorers', () => {
  const tpl = createFixtureTemplate10();
  const subs = createFixtureSubmissions(tpl, 12);
  const graded = gradeSubmissionsWithKatrol(subs, tpl, createDefaultKatrolConfig());

  const ranked = computeStudentRankings(graded);
  assert.equal(ranked.length, graded.length);
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[0].isHighestScore, true);

  for (let i = 1; i < ranked.length; i++) {
    assert.ok(
      ranked[i - 1].submission.finalScore >= ranked[i].submission.finalScore,
      'Rankings must be sorted descending by finalScore'
    );
    if (ranked[i].submission.finalScore === ranked[i - 1].submission.finalScore) {
      assert.equal(ranked[i].rank, ranked[i - 1].rank);
    } else {
      assert.equal(ranked[i].rank, i + 1);
    }
  }

  const topIds = getTopScorerIds(ranked);
  assert.ok(topIds.length >= 1);
  assert.ok(topIds.includes(ranked[0].submission.id));

  const tiedBase = graded.slice(0, 3).map((item, idx) => ({
    ...item,
    id: `tie-${idx}`,
    studentName: ['Budi', 'Ani', 'Candra'][idx],
    correctCount: idx < 2 ? 9 : 8,
    finalScore: idx < 2 ? 95 : 80,
    rawScore: idx < 2 ? 95 : 80,
  }));
  const tiedRanked = computeStudentRankings(tiedBase);
  assert.deepEqual(
    tiedRanked.map((r) => ({ name: r.submission.studentName, rank: r.rank, top: r.isHighestScore })),
    [
      { name: 'Ani', rank: 1, top: true },
      { name: 'Budi', rank: 1, top: true },
      { name: 'Candra', rank: 3, top: false },
    ]
  );
  assert.deepEqual(getTopScorerIds(tiedRanked), ['tie-1', 'tie-0']);
  assert.deepEqual(computeStudentRankings([]), []);
});

test('filterGradedSubmissions filters accurately by student name, attendance number, NIS, class, and status', () => {
  const tpl = createFixtureTemplate10();
  const subs = createFixtureSubmissions(tpl, 12);
  const graded = gradeSubmissionsWithKatrol(subs, tpl, createDefaultKatrolConfig());

  const byName = filterGradedSubmissions(graded, {
    searchQuery: 'citra',
    classFilter: 'all',
    statusFilter: 'all',
  });
  assert.equal(byName.length, 1);
  assert.equal(byName[0].studentName, 'Citra Dewi Lestari');

  const byAbsenPadded = filterGradedSubmissions(graded, {
    searchQuery: '05',
    classFilter: 'all',
    statusFilter: 'all',
  });
  assert.ok(byAbsenPadded.some((s) => s.studentName === 'Eka Nurul Hidayah'));

  const byAbsenUnpadded = filterGradedSubmissions(graded, {
    searchQuery: '5',
    classFilter: '7A',
    statusFilter: 'all',
  });
  assert.equal(byAbsenUnpadded.length, 1);
  assert.equal(byAbsenUnpadded[0].studentName, 'Eka Nurul Hidayah');

  const byNis = filterGradedSubmissions(graded, {
    searchQuery: '267110',
    classFilter: 'all',
    statusFilter: 'all',
  });
  assert.equal(byNis.length, 1);
  assert.equal(byNis[0].studentName, 'Joko Susanto');

  const none = filterGradedSubmissions(graded, {
    searchQuery: 'tidak-ada-999',
    classFilter: 'all',
    statusFilter: 'all',
  });
  assert.equal(none.length, 0);
});

test('calculateSmartKatrolConfig generates optimal linear_minmax configuration based on target mean', () => {
  const rawScores = [40, 55, 65, 70, 85];
  const cfg = calculateSmartKatrolConfig(rawScores, 78, 75);

  assert.equal(cfg.enabled, true);
  assert.equal(cfg.method, 'linear_minmax');
  assert.ok(cfg.targetMin >= 45 && cfg.targetMin <= 75);
  assert.equal(cfg.targetMax, 90);

  const applied = applyKatrolToScore(40, rawScores, 75, cfg);
  assert.equal(applied, cfg.targetMin);
});

test('parseStudentCsv parses student CSV roster and scores robustly', () => {
  const csvData = `absen,nis,nama,kelas,nilai
01,241101,Budi Santoso,7A,85
02,241102,Siti Aminah,7A,90`;

  const result = parseStudentCsv(csvData, 'tpl-test', '7A', 20);
  assert.equal(result.importedCount, 2);
  assert.equal(result.submissions.length, 2);
  assert.equal(result.submissions[0].studentName, 'Budi Santoso');
  assert.equal(result.submissions[0].attendanceNumber, '1');
  assert.equal(result.submissions[0].rawScore, 85);
  assert.equal(result.errors.length, 0);
});

test('mojokerto_asas preset builds 40-question I (ABCD) + II (26-35 as 1234) + III essay SVG and scans cleanly', () => {
  const asas = createAsasPhotoTemplatePreset({ id: 'tpl-asas-test' });
  assert.equal(asas.layoutPreset, 'mojokerto_asas');
  assert.equal(asas.questionCount, 40);
  assert.equal(asas.columns, 4);
  assert.equal(asas.hasEssaySection, true);
  assert.equal(asas.questions[30].displayNumber, 26);
  assert.equal(asas.questions[30].optionType, '1234');
  assert.equal(asas.questions[30].allowMultipleAnswers, true);
  assert.ok(getQuestionCorrectOptions(asas.questions[30]).length > 1);
  assert.equal(asas.questions[0].allowMultipleAnswers, false);
  assert.equal(getOptionDisplayLabel('A', asas.questions[30].optionType), '1');
  assert.equal(getOptionDisplayLabel('D', asas.questions[39].optionType), '4');

  const slots = computeBubbleLayout(asas);
  assert.equal(slots.length, 160);
  assert.equal(slots.find((s) => s.questionIndex === 30 && s.option === 'B')?.displayOption, '2');

  const expected: AnswerSelection[] = asas.questions.map((q) =>
    q.allowMultipleAnswers ? getQuestionCorrectOptions(q) : q.correctOption
  );
  const buffer = renderSyntheticLjkBuffer(960, 1358, asas, expected);
  const scan = analyzeOmrBuffer(buffer, asas, 0.28);
  assert.equal(scan.markersDetected, true);
  assert.deepEqual(scan.answers, expected);
  assert.equal(gradeAnswers(scan.answers, asas).rawScore, 100);

  const svg = buildPrintableLjkSvg(asas, { paperSize: 'A4', mode: 'blank' });
  assert.ok(svg.includes('PEMERINTAH KABUPATEN MOJOKERTO'));
  assert.ok(svg.includes('>I.<'));
  assert.ok(svg.includes('>II.<'));
  assert.ok(svg.includes('>III.<'));
  assert.ok(svg.includes('>35<'));

  const keySvg = buildPrintableLjkSvg(asas, { paperSize: 'A4', mode: 'answer_key' });
  assert.ok(keySvg.includes('KUNCI JAWABAN GURU (MASTER)'));
  const filledBubbleMatches = keySvg.match(/fill="#0f172a" stroke="#0f172a"/g) ?? [];
  const totalExpectedFilled = asas.questions.reduce(
    (sum, q) => sum + (q.allowMultipleAnswers ? getQuestionCorrectOptions(q).length : 1),
    0
  );
  assert.equal(filledBubbleMatches.length, totalExpectedFilled);
});

test('multi-answer grading requires exact option set regardless of order and rejects partial matches', () => {
  const asas = createAsasPhotoTemplatePreset({ id: 'tpl-asas-multi' });
  const answers: AnswerSelection[] = asas.questions.map((q, idx) => {
    const keys = getQuestionCorrectOptions(q);
    if (idx === 30) return [...keys].reverse();
    if (idx === 31) return [keys[0]];
    if (idx === 32) return keys[0];
    if (idx === 33) return ['A', 'B', 'C', 'D'];
    return q.allowMultipleAnswers ? keys : q.correctOption;
  });

  const graded = gradeAnswers(answers, asas);
  assert.equal(graded.correctCount, 37);
  assert.equal(graded.wrongCount, 3);
  assert.ok(formatQuestionKeyDisplay(asas.questions[30]).includes(', '));
});

test('computeTrendAnalysis aggregates per_exam, per_date, per_month, and per_semester trends with classFilter', () => {
  const tplFeb: LjkTemplate = {
    ...createFixtureTemplate10(),
    id: 'tpl-feb',
    name: 'UH Februari',
    examDate: '2026-02-12',
  };
  const tplAug: LjkTemplate = {
    ...createFixtureTemplate10(),
    id: 'tpl-aug',
    name: 'UH Agustus',
    examDate: '2026-08-18',
  };
  const tplNov: LjkTemplate = {
    ...createFixtureTemplate10(),
    id: 'tpl-nov',
    name: 'ASAS November',
    examDate: '2026-11-26',
  };

  const tpls = [tplFeb, tplAug, tplNov];
  const subs = [
    ...createFixtureSubmissions(tplFeb, 6),
    ...createFixtureSubmissions(tplAug, 6),
    ...createFixtureSubmissions(tplNov, 6),
  ];
  const katrolMap = {
    'tpl-feb': createDefaultKatrolConfig(),
    'tpl-aug': createDefaultKatrolConfig(),
    'tpl-nov': createDefaultKatrolConfig(),
  };

  const perExam = computeTrendAnalysis(tpls, subs, katrolMap, 'per_exam');
  assert.equal(perExam.length, 3);
  assert.ok(perExam[0].date <= perExam[1].date);
  assert.ok(perExam[1].date <= perExam[2].date);

  const perMonth = computeTrendAnalysis(tpls, subs, katrolMap, 'per_month');
  assert.equal(perMonth.length, 3);
  assert.equal(perMonth[0].date, '2026-02');
  assert.equal(perMonth[1].date, '2026-08');
  assert.equal(perMonth[2].date, '2026-11');

  const perSemester = computeTrendAnalysis(tpls, subs, katrolMap, 'per_semester');
  assert.equal(perSemester.length, 2);
  assert.ok(perSemester[0].label.includes('Genap'));
  assert.ok(perSemester[1].label.includes('Ganjil'));
  assert.equal(perSemester[1].examCount, 2);

  const class7AOnly = computeTrendAnalysis(tpls, subs, katrolMap, 'per_month', '7A');
  assert.equal(class7AOnly.length, 3);
  assert.ok(class7AOnly.every((p) => p.studentCount === 3));
});

test('custom photo template supports Benar/Salah, Isian Singkat, and Uraian scoring and bubble layout', () => {
  const customTpl = {
    ...createFixtureTemplate10(),
    id: 'tpl-photo-custom',
    layoutPreset: 'custom_photo' as const,
    questionCount: 4,
    hasEssaySection: true,
    questions: [
      {
        number: 1,
        displayNumber: 1,
        questionType: 'true_false' as const,
        optionType: 'BS' as const,
        correctOption: 'A' as const,
        correctOptions: ['A' as const],
        topic: 'B-S',
        weight: 1,
      },
      {
        number: 2,
        displayNumber: 2,
        questionType: 'pg_complex' as const,
        optionType: '1234' as const,
        allowMultipleAnswers: true,
        correctOption: 'A' as const,
        correctOptions: ['A' as const, 'C' as const],
        topic: 'PGK',
        weight: 1,
      },
      {
        number: 3,
        displayNumber: 3,
        questionType: 'short_answer' as const,
        correctOption: 'A' as const,
        correctTextAnswer: 'Fotosintesis',
        topic: 'Isian',
        weight: 1,
      },
      {
        number: 4,
        displayNumber: 4,
        questionType: 'essay' as const,
        correctOption: 'A' as const,
        correctTextAnswer: 'Jelaskan siklus air',
        topic: 'Uraian',
        weight: 1,
      },
    ],
  };

  assert.equal(formatQuestionKeyDisplay(customTpl.questions[0]), 'Benar');
  assert.equal(formatQuestionKeyDisplay(customTpl.questions[1]), '1, 3');
  assert.equal(formatQuestionKeyDisplay(customTpl.questions[2]), 'Fotosintesis');

  const slots = computeBubbleLayout(customTpl);
  assert.equal(slots.length, 6);
  assert.deepEqual(
    slots.filter((s) => s.questionIndex === 0).map((s) => s.displayOption),
    ['B', 'S']
  );

  const graded = gradeAnswers(['A', ['C', 'A'], 'fotosintesis', null], customTpl);
  assert.equal(graded.correctCount, 3);
  assert.equal(graded.blankCount, 1);
});

test('buildReportDocxDocument generates a valid non-empty DOCX archive with formal layout and SchoolIdentity', async () => {
  const tpl = INITIAL_TEMPLATES[0];
  const subs = createFixtureSubmissions(tpl, 8);
  const katrol = createDefaultKatrolConfig();
  const graded = gradeSubmissionsWithKatrol(subs, tpl, katrol);
  const summary = computeLearningSummary(subs, tpl, katrol);
  const items = computeItemAnalysis(subs, tpl);

  const doc = buildReportDocxDocument(graded, tpl, katrol, summary, items, DEFAULT_SCHOOL_IDENTITY);
  const buf = await Packer.toBuffer(doc);
  assert.ok(buf.byteLength > 2000);
  assert.equal(buf[0], 0x50);
  assert.equal(buf[1], 0x4b);

  assert.equal(DEFAULT_SCHOOL_IDENTITY.schoolName, 'SMPN 1 GONDANG');
  assert.equal(DEFAULT_SCHOOL_IDENTITY.teacherName, 'ILYAS, S.Pd.');
  assert.equal(DEFAULT_SCHOOL_IDENTITY.teacherNip, '196908052007011026');
  assert.equal(DEFAULT_SCHOOL_IDENTITY.subject, 'BAHASA INDONESIA');
  assert.equal(DEFAULT_SCHOOL_IDENTITY.principalName, 'SUBAI, S.Pd.');
  assert.equal(DEFAULT_SCHOOL_IDENTITY.principalNip, '196812071997031003');

  const customIdentity = {
    ...DEFAULT_SCHOOL_IDENTITY,
    schoolName: 'SMPN 2 GONDANG',
    teacherName: 'BUDI, M.Pd.',
  };
  const backupJson = serializeBackupJson(
    buildBackupPayload(INITIAL_TEMPLATES, subs, {}, INITIAL_TEMPLATES[0].id, {}, customIdentity)
  );
  const parsedBackup = parseAndValidateBackup(backupJson);
  assert.equal(parsedBackup.ok, true);
  if (parsedBackup.ok) {
    assert.deepEqual(parsedBackup.data.schoolIdentity, customIdentity);
  }
});

test('buildAnalysisChartsPdfDocument generates a valid multi-page PDF with item analysis charts', () => {
  const tpl = INITIAL_TEMPLATES[0];
  const subs = createFixtureSubmissions(tpl, 10);
  const katrol = INITIAL_KATROL_BY_TEMPLATE[tpl.id] ?? createDefaultKatrolConfig();
  const summary = computeLearningSummary(subs, tpl, katrol);
  const items = computeItemAnalysis(subs, tpl);
  const trendPoints = computeTrendAnalysis(INITIAL_TEMPLATES, subs, INITIAL_KATROL_BY_TEMPLATE, 'per_month');

  const pdfDoc = buildAnalysisChartsPdfDocument({
    template: tpl,
    summary,
    itemAnalysis: items,
    filteredItems: items,
    statusFilter: 'all',
    trendPoints,
    trendMode: 'per_month',
    katrolConfig: katrol,
    schoolIdentity: DEFAULT_SCHOOL_IDENTITY,
  });

  assert.ok(pdfDoc.getNumberOfPages() >= 2);
  const arrayBuf = pdfDoc.output('arraybuffer');
  const bytes = new Uint8Array(arrayBuf);
  assert.ok(bytes.byteLength > 3000);
  assert.equal(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]), '%PDF-');
});

test('buildStudentAnswerDetails compares student answers to keys, identifies wrong items, and computes topic breakdown', () => {
  const tpl = createFixtureTemplate10();
  const answers: AnswerSelection[] = ['A', 'A', 'B', 'D', null, 'MULTIPLE', 'C', 'D', 'A', 'D'];
  const details = buildStudentAnswerDetails(answers, tpl);

  assert.equal(details.items.length, 10);
  assert.equal(details.items[0].status, 'correct');
  assert.equal(details.items[1].status, 'wrong');
  assert.equal(details.items[1].studentAnswerDisplay, 'A');
  assert.equal(details.items[1].correctKeyDisplay, 'C');
  assert.equal(details.items[4].status, 'blank');
  assert.equal(details.items[5].status, 'multiple');
  assert.deepEqual(details.wrongNumbers, ['02', '06', '10']);
  assert.ok(details.topicBreakdown.length >= 3);
});

test('buildAnalysisDocxDocument and buildAnalysisExcelWorkbook generate valid files with teacher and principal signatures', async () => {
  const tpl = INITIAL_TEMPLATES[0];
  const subs = createFixtureSubmissions(tpl, 10);
  const katrol = INITIAL_KATROL_BY_TEMPLATE[tpl.id] ?? createDefaultKatrolConfig();
  const summary = computeLearningSummary(subs, tpl, katrol);
  const items = computeItemAnalysis(subs, tpl);
  const trendPoints = computeTrendAnalysis(INITIAL_TEMPLATES, subs, INITIAL_KATROL_BY_TEMPLATE, 'per_semester');

  const input = {
    template: tpl,
    summary,
    itemAnalysis: items,
    filteredItems: items,
    statusFilter: 'all' as const,
    trendPoints,
    trendMode: 'per_semester' as const,
    katrolConfig: katrol,
    schoolIdentity: DEFAULT_SCHOOL_IDENTITY,
  };

  const docxDoc = buildAnalysisDocxDocument(input);
  const docxBuf = await Packer.toBuffer(docxDoc);
  assert.ok(docxBuf.byteLength > 2000);
  assert.equal(docxBuf[0], 0x50);
  assert.equal(docxBuf[1], 0x4b);

  const wb = await buildAnalysisExcelWorkbook({
    ...input,
    gradedSubmissions: gradeSubmissionsWithKatrol(subs, tpl, katrol),
  });
  assert.deepEqual(
    wb.worksheets.map((ws) => ws.name),
    ['1_IDENTITAS', '2_ANALISIS_PG', '3_PROGRAM_REMEDIAL', '4_PROGRAM_PENGAYAAN']
  );

  for (const ws of wb.worksheets) {
    const sheetTexts: string[] = [];
    ws.eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.value !== null && cell.value !== undefined) {
          sheetTexts.push(String(cell.value));
        }
      });
    });
    const joined = sheetTexts.join(' ');
    assert.ok(joined.includes(DEFAULT_SCHOOL_IDENTITY.principalName));
    assert.ok(joined.includes(DEFAULT_SCHOOL_IDENTITY.teacherName));
    assert.ok(joined.includes(DEFAULT_SCHOOL_IDENTITY.principalNip));
    assert.ok(joined.includes(DEFAULT_SCHOOL_IDENTITY.teacherNip));
  }

  const xlsxBuf = new Uint8Array(await wb.xlsx.writeBuffer());
  assert.ok(xlsxBuf.byteLength > 2000);
  assert.equal(xlsxBuf[0], 0x50);
  assert.equal(xlsxBuf[1], 0x4b);
});

test('buildUnifiedAutoPdfDocument combines school header, student recap, analysis charts, item table, and signatures into one PDF', () => {
  const tpl = INITIAL_TEMPLATES[0];
  const subs = createFixtureSubmissions(tpl, 10);
  const katrol = INITIAL_KATROL_BY_TEMPLATE[tpl.id] ?? createDefaultKatrolConfig();
  const graded = gradeSubmissionsWithKatrol(subs, tpl, katrol);
  const summary = computeLearningSummary(subs, tpl, katrol);
  const items = computeItemAnalysis(subs, tpl);
  const trendPoints = computeTrendAnalysis(INITIAL_TEMPLATES, subs, INITIAL_KATROL_BY_TEMPLATE, 'per_exam');

  const pdfDoc = buildUnifiedAutoPdfDocument({
    graded,
    template: tpl,
    katrolConfig: katrol,
    summary,
    itemAnalysis: items,
    trendPoints,
    trendMode: 'per_exam',
    schoolIdentity: DEFAULT_SCHOOL_IDENTITY,
  });

  assert.ok(pdfDoc.getNumberOfPages() >= 3);
  const bytes = new Uint8Array(pdfDoc.output('arraybuffer'));
  assert.ok(bytes.byteLength > 5000);
  assert.equal(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]), '%PDF-');
});

test('buildStudentAiSummaryPayload prepares student score, class mean comparison, and weakest topics sorted by wrong count', () => {
  const tpl = createFixtureTemplate10();
  const subs = [
    {
      id: 'sub-ai-1',
      templateId: tpl.id,
      studentName: 'Budi Santoso',
      studentId: '2401',
      attendanceNumber: '1',
      className: tpl.className,
      scannedAt: '2026-03-01T08:00:00Z',
      source: 'camera' as const,
      answers: ['A', 'A', 'B', 'A', null, 'B', 'C', 'D', 'A', 'B'] as AnswerSelection[],
      correctCount: 7,
      wrongCount: 2,
      blankCount: 1,
      multipleCount: 0,
      rawScore: 70,
    },
  ];
  const katrol = createDefaultKatrolConfig();
  const graded = gradeSubmissionsWithKatrol(subs, tpl, katrol);
  const summary = computeLearningSummary(subs, tpl, katrol);

  const payload = buildStudentAiSummaryPayload(graded[0], tpl, summary, katrol);
  assert.equal(payload.studentName, 'Budi Santoso');
  assert.equal(payload.finalScore, 70);
  assert.equal(payload.classMeanFinal, summary.finalMean);
  assert.equal(payload.hasPerQuestionData, true);
  assert.deepEqual(payload.wrongQuestionNumbers, ['02', '04']);
  assert.ok(payload.topicBreakdown.length >= 1);
  if (payload.topicBreakdown.length >= 2) {
    assert.ok(payload.topicBreakdown[0].wrongCount >= payload.topicBreakdown[1].wrongCount);
  }

  const sig1 = getStudentAiSummarySignature(graded[0], tpl, summary, katrol);
  const sig2 = getStudentAiSummarySignature(
    { ...graded[0], finalScore: 82 },
    tpl,
    summary,
    katrol
  );
  assert.notEqual(sig1, sig2);
});

test('buildRemedialPlan and buildRemedialListPdfDocument identify remedial students, study topics, and render valid PDF', () => {
  const tpl = createFixtureTemplate10();
  const subs = createFixtureSubmissions(tpl, 12);
  const katrol = createDefaultKatrolConfig();
  const graded = gradeSubmissionsWithKatrol(subs, tpl, katrol);
  const summary = computeLearningSummary(subs, tpl, katrol);
  const items = computeItemAnalysis(subs, tpl);

  const plan = buildRemedialPlan(graded, tpl, summary, items);
  assert.equal(plan.passingScore, tpl.passingScore);
  assert.equal(plan.totalStudents, graded.length);
  assert.ok(plan.remedialCount > 0);
  assert.equal(plan.students.length, plan.remedialCount);
  assert.ok(plan.topicNeeds.length > 0);

  for (const entry of plan.students) {
    assert.equal(entry.student.passedFinal, false);
    assert.ok(entry.scoreGap > 0);
    assert.ok(entry.studyMaterials.length > 0);
  }

  const pdfDoc = buildRemedialListPdfDocument({
    plan,
    template: tpl,
    katrolConfig: katrol,
    schoolIdentity: DEFAULT_SCHOOL_IDENTITY,
  });
  const bytes = new Uint8Array(pdfDoc.output('arraybuffer'));
  assert.ok(bytes.byteLength > 2000);
  assert.equal(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]), '%PDF-');
});

test('JUNIOR_HIGH_CLASS_OPTIONS covers 7A-9H and parseRosterSpreadsheet + buildRosterExportWorkbook support round-trip', async () => {
  assert.equal(JUNIOR_HIGH_CLASS_OPTIONS.length, 24);
  assert.equal(JUNIOR_HIGH_CLASS_OPTIONS[0], '7A');
  assert.equal(JUNIOR_HIGH_CLASS_OPTIONS[7], '7H');
  assert.equal(JUNIOR_HIGH_CLASS_OPTIONS[8], '8A');
  assert.equal(JUNIOR_HIGH_CLASS_OPTIONS[23], '9H');

  assert.equal(normalizeClassName('7 a'), '7A');
  assert.equal(normalizeClassName('Kelas 8-c'), '8C');
  assert.equal(normalizeClassName('9h'), '9H');

  const csvTemplate = generateRosterTemplateCsv();
  const csvParsed = parseRosterSpreadsheet(csvTemplate, 'template.csv', '7A');
  assert.equal(csvParsed.errors.length, 0);
  assert.ok(csvParsed.importedCount >= 8);
  assert.ok(csvParsed.students.some((s) => s.className === '7A'));
  assert.ok(csvParsed.students.some((s) => s.className === '9H'));

  const wb = await buildRosterTemplateWorkbook();
  const xlsxBuf = await wb.xlsx.writeBuffer();
  const arrayBuf = xlsxBuf instanceof ArrayBuffer ? xlsxBuf : new Uint8Array(xlsxBuf).buffer;
  const xlsxParsed = parseRosterSpreadsheet(arrayBuf, 'template-daftar-siswa-7A-9H.xlsx', '7A');
  assert.equal(xlsxParsed.errors.length, 0);
  assert.ok(xlsxParsed.importedCount >= 8);

  const exportWb = await buildRosterExportWorkbook(xlsxParsed.students);
  const exportBuf = new Uint8Array(await exportWb.xlsx.writeBuffer());
  assert.ok(exportBuf.byteLength > 2000);
  assert.equal(exportBuf[0], 0x50);
  assert.equal(exportBuf[1], 0x4b);

  const merged = mergeRosterStudents([], xlsxParsed.students, 'merge');
  assert.equal(merged.length, xlsxParsed.students.length);
  const replaced = mergeRosterStudents(merged, xlsxParsed.students.slice(0, 3), 'replace_all');
  assert.equal(replaced.length, 3);
});

test('purgeLegacyDummyWorkspaceData strips legacy dummy items while preserving all 753 real students and real submissions', () => {
  const real753Students: RosterStudent[] = Array.from({ length: 753 }, (_, i) => ({
    id: `ros-real-${i + 1}`,
    studentName: `Siswa Nyata ${i + 1}`,
    studentId: `900${String(i + 1).padStart(4, '0')}`,
    attendanceNumber: String((i % 32) + 1).padStart(2, '0'),
    className: JUNIOR_HIGH_CLASS_OPTIONS[i % JUNIOR_HIGH_CLASS_OPTIONS.length],
  }));

  const legacyDummyStudents: RosterStudent[] = LEGACY_DUMMY_ROSTER_SIGNATURES.map((sig) => ({
    id: sig.id,
    studentId: sig.studentId,
    studentName: sig.studentName,
    attendanceNumber: '01',
    className: '7A',
  }));

  // Also test edge case: a real student who inherited a legacy ros- ID during merge
  const mergedRealOverLegacyId: RosterStudent = {
    id: LEGACY_DUMMY_ROSTER_SIGNATURES[0].id,
    studentId: '999901',
    studentName: 'Siti Real Merged',
    attendanceNumber: '01',
    className: '7A',
  };

  const tpl = createFixtureTemplate10();
  const realSubs = createFixtureSubmissions(tpl, 3);
  const dummySubs: StudentSubmission[] = [
    { ...realSubs[0], id: 'sub-seed-0' },
    { ...realSubs[0], id: 'sub-asas-seed-1' },
    { ...realSubs[0], id: 'dummy-123' },
  ];

  const purged = purgeLegacyDummyWorkspaceData({
    rosterStudents: [...legacyDummyStudents, mergedRealOverLegacyId, ...real753Students],
    submissions: [...dummySubs, ...realSubs],
  });

  assert.equal(purged.removedRosterCount, legacyDummyStudents.length);
  assert.equal(purged.rosterStudents.length, 754);
  assert.ok(purged.rosterStudents.some((s) => s.studentName === 'Siti Real Merged'));
  assert.equal(purged.removedSubmissionCount, 3);
  assert.equal(purged.submissions.length, 3);
});

test('buildRekapCsvContent and buildRekapExcelWorkbook export rekap nilai cleanly to CSV and XLSX', async () => {
  const tpl = createFixtureTemplate10();
  const subs = createFixtureSubmissions(tpl, 4);
  subs[0] = {
    ...subs[0],
    studentName: 'Andini, S. "Puspita"',
    notes: 'Bagus, pertahankan prestasi!',
  };
  const katrol = { ...createDefaultKatrolConfig(), enabled: true, method: 'fixed_boost' as const, fixedDelta: 5 };
  const graded = gradeSubmissionsWithKatrol(subs, tpl, katrol);
  const summary = computeLearningSummary(subs, tpl, katrol);
  const items = computeItemAnalysis(subs, tpl);

  const csv = buildRekapCsvContent(graded, tpl, katrol);
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 5); // header + 4 students
  assert.ok(lines[0].includes('Nama Siswa'));
  assert.ok(lines[0].includes('Nilai Akhir'));
  assert.ok(lines[0].includes('Status'));
  assert.ok(lines[1].includes('"Andini, S. ""Puspita"""'));
  assert.ok(lines[1].includes('"Bagus, pertahankan prestasi!"'));

  const wb = await buildRekapExcelWorkbook(graded, tpl, katrol, summary, items, DEFAULT_SCHOOL_IDENTITY);
  assert.deepEqual(
    wb.worksheets.map((ws) => ws.name),
    ['Rekap Nilai', 'Ringkasan Kelas', 'Analisis Butir Soal']
  );
  const xlsxBuf = new Uint8Array(await wb.xlsx.writeBuffer());
  assert.ok(xlsxBuf.byteLength > 2000);
  assert.equal(xlsxBuf[0], 0x50);
  assert.equal(xlsxBuf[1], 0x4b);
});

test('buildSmartAnnotationPayload extracts wrong-answer patterns, mastered topics, and signature changes on answer edits', () => {
  const tpl = createFixtureTemplate10();
  const subs: StudentSubmission[] = [
    {
      id: 'sub-ann-1',
      templateId: tpl.id,
      studentName: 'Citra Dewi',
      studentId: '2409',
      attendanceNumber: '09',
      className: '7A',
      scannedAt: '2026-10-15T09:00:00Z',
      source: 'camera',
      // Correct on Membaca Teks (#1,#2), Kebahasaan (#5,#6), Sastra (#9,#10)
      // Wrong on #3 (Struktur Teks), Blank on #4 (Struktur Teks), Multiple on #7 (Simpulan)
      answers: ['A', 'C', 'A', null, 'A', 'B', 'MULTIPLE', 'D', 'A', 'B'],
      ...gradeAnswers(['A', 'C', 'A', null, 'A', 'B', 'MULTIPLE', 'D', 'A', 'B'], tpl),
    },
  ];

  const graded = gradeSubmissionsWithKatrol(subs, tpl, createDefaultKatrolConfig());
  const payload = buildSmartAnnotationPayload(graded[0], tpl);

  assert.equal(payload.hasPerQuestionData, true);
  assert.equal(payload.wrongItems.length, 3);
  assert.deepEqual(
    payload.wrongItems.map((w) => ({ num: w.displayNumber, status: w.status, topic: w.topic })),
    [
      { num: '03', status: 'wrong', topic: 'Struktur Teks' },
      { num: '04', status: 'blank', topic: 'Struktur Teks' },
      { num: '07', status: 'multiple', topic: 'Simpulan' },
    ]
  );
  assert.ok(payload.masteredTopics.some((m) => m.includes('Membaca Teks')));
  assert.ok(payload.masteredTopics.some((m) => m.includes('Kebahasaan')));

  const sig1 = getSmartAnnotationSignature(graded[0], tpl);
  const editedSub = {
    ...graded[0],
    answers: ['A', 'C', 'B', 'D', 'A', 'B', 'C', 'D', 'A', 'B'] as AnswerSelection[],
  };
  const sig2 = getSmartAnnotationSignature(editedSub, tpl);
  assert.notEqual(sig1, sig2);
});

test('computeClassScoreAverages and compareStudentToClassAverage identify above, equal, and below class mean and filter cleanly', () => {
  const tpl = createFixtureTemplate10();
  const baseSubs = createFixtureSubmissions(tpl, 4);
  // Set explicit class & score patterns:
  // Class 7A: scores 90, 70 -> mean 80 -> 90 is Di Atas (+10), 70 is Di Bawah (-10)
  // Class 7B: scores 60, 60 -> mean 60 -> both Sesuai Rata-rata (0)
  const subs: StudentSubmission[] = [
    { ...baseSubs[0], id: 'c1', className: '7A', rawScore: 90 },
    { ...baseSubs[1], id: 'c2', className: '7A', rawScore: 70 },
    { ...baseSubs[2], id: 'c3', className: '7B', rawScore: 60 },
    { ...baseSubs[3], id: 'c4', className: '7B', rawScore: 60 },
  ];

  const katrol = createDefaultKatrolConfig();
  const graded = gradeSubmissionsWithKatrol(subs, tpl, katrol);
  const averages = computeClassScoreAverages(graded, tpl.className);

  assert.equal(averages['7A'].finalMean, 80);
  assert.equal(averages['7A'].studentCount, 2);
  assert.equal(averages['7B'].finalMean, 60);
  assert.equal(averages['7B'].studentCount, 2);

  const cmpAbove = compareStudentToClassAverage(graded[0], averages, tpl.className);
  assert.equal(cmpAbove.status, 'above');
  assert.equal(cmpAbove.label, 'Di Atas Rata-rata');
  assert.equal(cmpAbove.deltaFromClassMean, 10);

  const cmpBelow = compareStudentToClassAverage(graded[1], averages, tpl.className);
  assert.equal(cmpBelow.status, 'below');
  assert.equal(cmpBelow.label, 'Di Bawah Rata-rata');
  assert.equal(cmpBelow.deltaFromClassMean, -10);

  const cmpEqual = compareStudentToClassAverage(graded[2], averages, tpl.className);
  assert.equal(cmpEqual.status, 'equal');
  assert.equal(cmpEqual.label, 'Sesuai Rata-rata');
  assert.equal(cmpEqual.deltaFromClassMean, 0);

  const onlyAbove = filterGradedSubmissions(graded, {
    searchQuery: '',
    classFilter: 'all',
    statusFilter: 'all',
    relativeFilter: 'above',
    classAverages: averages,
  });
  assert.deepEqual(onlyAbove.map((s) => s.id), ['c1']);

  const onlyBelow = filterGradedSubmissions(graded, {
    searchQuery: '',
    classFilter: 'all',
    statusFilter: 'all',
    relativeFilter: 'below',
    classAverages: averages,
  });
  assert.deepEqual(onlyBelow.map((s) => s.id), ['c2']);

  const csv = buildRekapCsvContent(graded, tpl, katrol, averages);
  assert.ok(csv.includes('Rata-rata Kelas'));
  assert.ok(csv.includes('Perbandingan Kelas'));
  assert.ok(csv.includes('Di Atas Rata-rata'));
  assert.ok(csv.includes('Di Bawah Rata-rata'));
  assert.ok(csv.includes('Sesuai Rata-rata'));
});

test('computeCollectiveDifficultTopics ranks hardest topics across classes and tracks hard items and class breakdown', () => {
  const tpl = createFixtureTemplate10();
  // Make Membaca Teks (#1,#2) 100% wrong across 7A and 7B, Sastra (#9,#10) 100% right
  const baseSubs = createFixtureSubmissions(tpl, 4);
  const subs: StudentSubmission[] = baseSubs.map((s, idx) => {
    const answers: AnswerSelection[] = tpl.questions.map((q, qIdx) => {
      if (qIdx === 0 || qIdx === 1) return 'D'; // always wrong (keys are A, C)
      if (qIdx === 8 || qIdx === 9) return q.correctOption; // always right
      return idx % 2 === 0 ? q.correctOption : 'D';
    });
    return {
      ...s,
      className: idx < 2 ? '7A' : '7B',
      answers,
      ...gradeAnswers(answers, tpl),
    };
  });

  // Also include a total-only CSV row that should not distort per-question topic stats
  const csvOnlySub: StudentSubmission = {
    ...subs[0],
    id: 'csv-total-only',
    answers: Array(10).fill(null),
    correctCount: 8,
    wrongCount: 2,
    blankCount: 0,
    multipleCount: 0,
    rawScore: 80,
  };

  const ranked = computeCollectiveDifficultTopics({
    templates: [tpl],
    submissions: [...subs, csvOnlySub],
    scope: 'active_template',
    activeTemplateId: tpl.id,
  });

  assert.ok(ranked.length >= 4);
  assert.equal(ranked[0].topic, 'Membaca Teks');
  assert.equal(ranked[0].averageAccuracy, 0);
  assert.equal(ranked[0].errorRate, 100);
  assert.equal(ranked[0].masteryStatus, 'Remedial');
  assert.deepEqual(ranked[0].hardQuestionNumbers, ['#01', '#02']);
  assert.equal(ranked[0].classBreakdown.length, 2);

  const sastra = ranked.find((r) => r.topic === 'Sastra');
  assert.ok(sastra);
  assert.equal(sastra.averageAccuracy, 100);
  assert.equal(sastra.errorRate, 0);
  assert.equal(sastra.masteryStatus, 'Tuntas');
});

test('getTopRankedEntries, buildRankLookupBySubmissionId, and buildTop10CertificatesPdfDocument compute Top 1-10 dynamically and render multi-page PDF certificates', () => {
  const tpl = createFixtureTemplate10();
  const baseSubs = createFixtureSubmissions(tpl, 12);
  // Assign 12 distinct scores (99 down to 66) in unsorted order so rank order differs from array order
  const scores = [72, 99, 85, 66, 94, 88, 79, 91, 75, 96, 82, 70];
  const subs: StudentSubmission[] = baseSubs.map((s, idx) => ({
    ...s,
    id: `rank-sub-${idx + 1}`,
    studentName: `Siswa Peringkat ${idx + 1}`,
    rawScore: scores[idx],
    correctCount: Math.round(scores[idx] / 10),
  }));

  const katrol = { ...createDefaultKatrolConfig(), enabled: true, method: 'fixed_boost' as const, fixedDelta: 1 };
  const graded = gradeSubmissionsWithKatrol(subs, tpl, katrol);
  const ranked = computeStudentRankings(graded);
  const top10 = getTopRankedEntries(ranked, 10);
  const lookup = buildRankLookupBySubmissionId(ranked);

  assert.equal(top10.length, 10);
  assert.equal(top10[0].rank, 1);
  assert.equal(top10[0].submission.id, 'rank-sub-2'); // 99 + 1 = 100
  assert.equal(top10[0].submission.finalScore, 100);
  assert.equal(top10[9].rank, 10);
  assert.equal(top10[9].submission.id, 'rank-sub-1'); // 72 + 1 = 73
  assert.equal(lookup.get('rank-sub-12')?.rank, 11);
  assert.equal(lookup.get('rank-sub-4')?.rank, 12);

  const certPdf = buildTop10CertificatesPdfDocument({
    topEntries: top10,
    template: tpl,
    katrolConfig: katrol,
    schoolIdentity: DEFAULT_SCHOOL_IDENTITY,
    classFilterLabel: '7A',
  });

  assert.equal(certPdf.getNumberOfPages(), 10);
  const bytes = new Uint8Array(certPdf.output('arraybuffer'));
  assert.ok(bytes.byteLength > 5000);
  assert.equal(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]), '%PDF-');
});

test('generateAutoRemedialSchedule groups students below KKM by class, skips weekends, and exports valid ICS and PDF schedules', () => {
  const tpl = createFixtureTemplate10();
  const baseSubs = createFixtureSubmissions(tpl, 6);
  // 2 remedial students in 7A, 1 remedial in 7B, 1 passed in 7A, 2 passed in 7C
  const subs: StudentSubmission[] = [
    { ...baseSubs[0], id: 'rem-1', className: '7A', studentName: 'Ani Remedial', rawScore: 50, correctCount: 5, wrongCount: 5 },
    { ...baseSubs[1], id: 'rem-2', className: '7A', studentName: 'Budi Remedial', rawScore: 60, correctCount: 6, wrongCount: 4 },
    { ...baseSubs[2], id: 'pass-1', className: '7A', studentName: 'Citra Tuntas', rawScore: 90, correctCount: 9, wrongCount: 1 },
    { ...baseSubs[3], id: 'rem-3', className: '7B', studentName: 'Deni Remedial', rawScore: 40, correctCount: 4, wrongCount: 6 },
    { ...baseSubs[4], id: 'pass-2', className: '7C', studentName: 'Eka Tuntas', rawScore: 80, correctCount: 8, wrongCount: 2 },
    { ...baseSubs[5], id: 'pass-3', className: '7C', studentName: 'Fajar Tuntas', rawScore: 85, correctCount: 8, wrongCount: 2 },
  ];

  // 2026-11-27 is Friday -> next school weekday should be Monday 2026-11-30
  assert.equal(computeNextSchoolWeekday('2026-11-27'), '2026-11-30');

  const katrol = createDefaultKatrolConfig();
  const graded = gradeSubmissionsWithKatrol(subs, tpl, katrol);
  const summary = computeLearningSummary(subs, tpl, katrol);
  const items = computeItemAnalysis(subs, tpl);
  const plan = buildRemedialPlan(graded, tpl, summary, items);

  const sessions = generateAutoRemedialSchedule({
    plan,
    template: tpl,
    config: {
      startDate: '2026-11-27', // Friday
      defaultStartTime: '13:30',
      durationMinutes: 60,
      sessionsPerDay: 1,
      skipWeekends: true,
      defaultRoom: 'Ruang Kelas',
    },
  });

  // Only 7A (2 students) and 7B (1 student) need remedial; 7C passed 100%
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].className, '7A');
  assert.equal(sessions[0].date, '2026-11-27');
  assert.equal(sessions[0].students.length, 2);
  assert.equal(sessions[0].startTime, '13:30');
  assert.equal(sessions[0].endTime, '14:30');

  // Next session skips Sat (28) & Sun (29), landing on Monday 2026-11-30
  assert.equal(sessions[1].className, '7B');
  assert.equal(sessions[1].date, '2026-11-30');
  assert.equal(sessions[1].students.length, 1);

  const ics = buildRemedialScheduleIcs(sessions, DEFAULT_SCHOOL_IDENTITY.schoolName, DEFAULT_SCHOOL_IDENTITY.teacherName);
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('BEGIN:VEVENT'));
  assert.ok(ics.includes('Remedial 7A'));
  assert.ok(ics.includes('Ani Remedial'));

  const schedPdf = buildRemedialSchedulePdfDocument({
    sessions,
    template: tpl,
    schoolIdentity: DEFAULT_SCHOOL_IDENTITY,
  });
  const pdfBytes = new Uint8Array(schedPdf.output('arraybuffer'));
  assert.ok(pdfBytes.byteLength > 2000);
  assert.equal(String.fromCharCode(pdfBytes[0], pdfBytes[1], pdfBytes[2], pdfBytes[3], pdfBytes[4]), '%PDF-');
});

test('filterGradedSubmissions with statusFilter remedial isolates students below KKM and preserves remedialScore', () => {
  const tpl = createFixtureTemplate10(); // passingScore = 75
  const baseSubs = createFixtureSubmissions(tpl, 4);
  const subs: StudentSubmission[] = [
    { ...baseSubs[0], id: 'b1', rawScore: 60, remedialScore: 78 },
    { ...baseSubs[1], id: 'b2', rawScore: 74 },
    { ...baseSubs[2], id: 'p1', rawScore: 75 },
    { ...baseSubs[3], id: 'p2', rawScore: 92 },
  ];

  const graded = gradeSubmissionsWithKatrol(subs, tpl, createDefaultKatrolConfig());
  const belowKkm = filterGradedSubmissions(graded, {
    searchQuery: '',
    classFilter: 'all',
    statusFilter: 'remedial',
  });

  assert.deepEqual(belowKkm.map((s) => s.id), ['b1', 'b2']);
  assert.equal(belowKkm[0].remedialScore, 78);
  assert.equal(belowKkm[0].passedFinal, false);
});

test('cloudSyncHelpers safely encodes PGK answers without nested arrays, chunks 753 roster students, and sanitizes Firestore IDs', () => {
  assert.equal(toSafeFirestoreDocId('tpl-asas-mojokerto'), 'tpl-asas-mojokerto');
  const unsafe = toSafeFirestoreDocId('tpl.2026/uji coba:1');
  assert.match(unsafe, /^[a-zA-Z0-9_-]+$/);
  assert.ok(unsafe.length >= 1 && unsafe.length <= 128);

  const originalAnswers: AnswerSelection[] = ['A', ['A', 'C'], null, 'MULTIPLE', 'Fotosintesis'];
  const encoded = encodeAnswerItems(originalAnswers);
  assert.equal(encoded.length, 5);
  assert.ok(encoded.every((item) => !Array.isArray(item)));
  assert.deepEqual(encoded[1], { v: null, multi: ['A', 'C'] });
  const decoded = decodeAnswerItems(encoded);
  assert.deepEqual(decoded, originalAnswers);

  const students = Array.from({ length: 753 }, (_, i) => ({
    id: `ros-${i + 1}`,
    studentName: `Siswa ${i + 1}`,
    studentId: String(10000 + i),
    attendanceNumber: String((i % 34) + 1),
    className: '7A',
  }));
  const chunks = chunkRosterStudents(students, 200);
  assert.equal(chunks.length, 4);
  assert.equal(chunks[0].length, 200);
  assert.equal(chunks[3].length, 153);

  const flattened = flattenRosterChunks(
    chunks.map((c, idx) => ({ chunkIndex: idx, students: c })).reverse()
  );
  assert.equal(flattened.length, 753);
  assert.equal(flattened[0].id, 'ros-1');
  assert.equal(flattened[752].id, 'ros-753');

  const cleaned = stripUndefinedDeep({
    a: 1,
    b: undefined,
    nested: { c: 'ok', d: undefined },
    arr: [{ x: 1, y: undefined }],
  });
  assert.deepEqual(cleaned, {
    a: 1,
    nested: { c: 'ok' },
    arr: [{ x: 1 }],
  });
});

test('scoringConfig computes points per QuestionType, supports PG Kompleks exact vs partial, and normalized_100 vs sum_points', () => {
  const mixedTpl: LjkTemplate = {
    ...createFixtureTemplate10(),
    id: 'tpl-mixed-scoring',
    questionCount: 4,
    questions: [
      {
        number: 1,
        questionType: 'pg_single',
        correctOption: 'A',
        topic: 'PG',
        weight: 1,
      },
      {
        number: 2,
        questionType: 'pg_complex',
        allowMultipleAnswers: true,
        correctOption: 'A',
        correctOptions: ['A', 'C'],
        topic: 'PGK',
        weight: 2,
      },
      {
        number: 3,
        questionType: 'true_false',
        optionType: 'BS',
        correctOption: 'A',
        topic: 'BS',
        weight: 1,
      },
      {
        number: 4,
        questionType: 'essay',
        correctOption: 'A',
        correctTextAnswer: 'siklus air',
        topic: 'Uraian',
        weight: 5,
      },
    ],
    scoringConfig: {
      scaleMode: 'sum_points',
      rulesByType: {
        pg_single: { pointsPerQuestion: 10, wrongPenalty: 0 },
        pg_complex: { pointsPerQuestion: 20, wrongPenalty: 5, pgComplexMode: 'partial' },
        true_false: { pointsPerQuestion: 10, wrongPenalty: 2 },
        essay: { pointsPerQuestion: 60, wrongPenalty: 0 },
      },
    },
  };

  const ptsSummary = computeTemplateMaxPointsSummary(mixedTpl);
  assert.equal(ptsSummary.totalMaxPoints, 100);
  assert.equal(ptsSummary.scaleMode, 'sum_points');

  // Q1 right (+10), Q2 partial 1 of 2 right (+10), Q3 wrong (-2), Q4 right (+60) => total 78
  const partialRes = gradeAnswers(['A', ['A'], 'B', 'Siklus Air'], mixedTpl);
  assert.equal(partialRes.correctCount, 2);
  assert.equal(partialRes.wrongCount, 2);
  assert.equal(partialRes.rawScore, 78);

  // Switch PGK to exact mode -> Q2 earns 0 and deducts wrongPenalty (-5): 10 - 5 - 2 + 60 = 63
  const exactSumTpl: LjkTemplate = {
    ...mixedTpl,
    scoringConfig: {
      ...mixedTpl.scoringConfig!,
      rulesByType: {
        ...mixedTpl.scoringConfig!.rulesByType,
        pg_complex: { pointsPerQuestion: 20, wrongPenalty: 5, pgComplexMode: 'exact' },
      },
    },
  };
  const exactRes = gradeAnswers(['A', ['A'], 'B', 'Siklus Air'], exactSumTpl);
  assert.equal(exactRes.rawScore, 63);

  // Switch to normalized_100 with smaller weights (total 10 pts)
  const normTpl: LjkTemplate = {
    ...mixedTpl,
    scoringConfig: {
      scaleMode: 'normalized_100',
      rulesByType: {
        pg_single: { pointsPerQuestion: 1, wrongPenalty: 0 },
        pg_complex: { pointsPerQuestion: 2, wrongPenalty: 0, pgComplexMode: 'partial' },
        true_false: { pointsPerQuestion: 2, wrongPenalty: 0 },
        essay: { pointsPerQuestion: 5, wrongPenalty: 0 },
      },
    },
  };
  // Q1 right (1), Q2 partial 1/2 (1), Q3 right (2), Q4 blank (0) => 4 / 10 = 40
  const normRes = gradeAnswers(['A', ['A'], 'A', null], normTpl);
  assert.equal(normRes.rawScore, 40);
});

test('computeExecutiveSummary computes class average, pass rate, and sorts very-low-score students needing attention', () => {
  const tpl = createFixtureTemplate10(); // passingScore = 75 -> criticalThreshold = round(75*0.7) = 53
  const baseSubs = createFixtureSubmissions(tpl, 5);
  const subs: StudentSubmission[] = [
    { ...baseSubs[0], id: 'ex-1', studentName: 'Dina', className: '7A', rawScore: 90, correctCount: 9 },
    { ...baseSubs[1], id: 'ex-2', studentName: 'Eko', className: '7A', rawScore: 80, correctCount: 8 },
    { ...baseSubs[2], id: 'ex-3', studentName: 'Fani', className: '7A', rawScore: 65, correctCount: 6 },
    { ...baseSubs[3], id: 'ex-4', studentName: 'Gani', className: '7B', rawScore: 45, correctCount: 4 },
    { ...baseSubs[4], id: 'ex-5', studentName: 'Hana', className: '7B', rawScore: 30, correctCount: 3 },
  ];

  const katrol = createDefaultKatrolConfig();
  const graded = gradeSubmissionsWithKatrol(subs, tpl, katrol);
  const summary = computeLearningSummary(subs, tpl, katrol);
  const exec = computeExecutiveSummary(graded, tpl, summary, katrol);

  assert.equal(exec.totalStudents, 5);
  assert.equal(exec.finalMean, 62);
  assert.equal(exec.passCount, 2);
  assert.equal(exec.passRate, 40);
  assert.equal(exec.remedialCount, 3);
  assert.equal(exec.criticalThreshold, 53);
  assert.equal(exec.criticalAttentionCount, 2);
  assert.deepEqual(
    exec.criticalStudents.map((s) => ({ name: s.studentName, score: s.finalScore })),
    [
      { name: 'Hana', score: 30 },
      { name: 'Gani', score: 45 },
    ]
  );
  assert.equal(exec.katrolApplied, false);
});

test('Kurikulum Merdeka 2026 helpers, 4-sheet report bundle, Excel, and PDF export match official format', async () => {
  assert.equal(formatIndonesianDate('2026-11-30'), '30 November 2026');
  assert.deepEqual(classifyKurmerItemP(0.8), {
    category: 'Mudah',
    recommendation: 'Revisi (Mudah)',
  });
  assert.deepEqual(classifyKurmerItemP(0.7), {
    category: 'Sedang',
    recommendation: 'Dipakai',
  });
  assert.deepEqual(classifyKurmerItemP(0.3), {
    category: 'Sedang',
    recommendation: 'Dipakai',
  });
  assert.deepEqual(classifyKurmerItemP(0.2), {
    category: 'Sukar',
    recommendation: 'Revisi (Sukar)',
  });

  assert.equal(classifyKurmerFollowUp(95, 75, 90), 'PENGAYAAN');
  assert.equal(classifyKurmerFollowUp(90, 75, 90), 'PENGAYAAN');
  assert.equal(classifyKurmerFollowUp(80, 75, 90), 'TUNTAS');
  assert.equal(classifyKurmerFollowUp(75, 75, 90), 'TUNTAS');
  assert.equal(classifyKurmerFollowUp(60, 75, 90), 'REMEDIAL');

  const tpl: LjkTemplate = {
    ...createFixtureTemplate10(),
    className: 'VIII-A',
    examDate: '2026-11-30',
    passingScore: 75,
    kurmerMeta: {
      fase: 'Fase D',
      semester: 'Ganjil',
      academicYear: '2026-2027',
      assessmentType: 'Sumatif Akhir Semester (SAS) Ganjil',
      enrichmentThreshold: 90,
      city: 'Mojokerto',
    },
  };
  const baseSubs = createFixtureSubmissions(tpl, 4);
  const subs: StudentSubmission[] = [
    {
      ...baseSubs[0],
      id: 'km-1',
      studentName: 'Ahmad Fauzan',
      rawScore: 95,
      correctCount: 9,
      enrichmentActivity: 'Proyek Mini',
      enrichmentProduct: 'Poster IPA',
      enrichmentNotes: 'Sangat aktif',
    },
    {
      ...baseSubs[1],
      id: 'km-2',
      studentName: 'Bagas Pratama',
      rawScore: 80,
      correctCount: 8,
    },
    {
      ...baseSubs[2],
      id: 'km-3',
      studentName: 'Citra Lestari',
      rawScore: 60,
      correctCount: 6,
      remedialTopics: 'Struktur Teks',
      remedialMethod: 'Tutor Sebaya',
      remedialScore: 82,
    },
    {
      ...baseSubs[3],
      id: 'km-4',
      studentName: 'Dimas Saputra',
      rawScore: 65,
      correctCount: 6,
      remedialScore: 55, // lower than initial => MAX keeps 65
    },
  ];
  const graded = gradeSubmissionsWithKatrol(subs, tpl, createDefaultKatrolConfig());
  const bundle = buildKurmerReportBundle({
    gradedSubmissions: graded,
    template: tpl,
    schoolIdentity: DEFAULT_SCHOOL_IDENTITY,
  });

  assert.equal(bundle.meta.classAndFase, 'VIII-A / Fase D');
  assert.equal(bundle.meta.semesterAndYear, 'Ganjil / 2026-2027');
  assert.equal(bundle.meta.examDateFormatted, '30 November 2026');
  assert.equal(bundle.summary.studentCount, 4);
  assert.equal(bundle.summary.tuntasCount, 2);
  assert.equal(bundle.summary.remedialCount, 2);
  assert.equal(bundle.summary.pengayaanCount, 1);
  assert.equal(bundle.summary.classicalMasteryRate, 50);

  const citra = bundle.remedialRows.find((r) => r.studentName === 'Citra Lestari');
  const dimas = bundle.remedialRows.find((r) => r.studentName === 'Dimas Saputra');
  assert.ok(citra && dimas);
  assert.equal(citra.finalScore, 82);
  assert.equal(citra.status, 'TUNTAS');
  assert.equal(dimas.finalScore, 65);
  assert.equal(dimas.status, 'BELUM TUNTAS');

  assert.equal(bundle.enrichmentRows[0].studentName, 'Ahmad Fauzan');
  assert.equal(bundle.enrichmentRows[0].enrichmentProduct, 'Poster IPA');

  const wb = await buildKurmerExcelWorkbook(bundle);
  assert.deepEqual(
    wb.worksheets.map((ws) => ws.name),
    ['1_IDENTITAS', '2_ANALISIS_PG', '3_PROGRAM_REMEDIAL', '4_PROGRAM_PENGAYAAN']
  );
  const xlsxBytes = new Uint8Array(await wb.xlsx.writeBuffer());
  assert.ok(xlsxBytes.byteLength > 2000);

  const pdfDoc = buildKurmerPdfDocument(bundle);
  assert.ok(pdfDoc.getNumberOfPages() >= 4);
  const pdfBytes = new Uint8Array(pdfDoc.output('arraybuffer'));
  assert.equal(String.fromCharCode(pdfBytes[0], pdfBytes[1], pdfBytes[2], pdfBytes[3], pdfBytes[4]), '%PDF-');

  // Verify backup round-trip retains kurmerMeta and follow-up fields
  const backupJson = serializeBackupJson(buildBackupPayload([tpl], subs, {}, tpl.id));
  const parsed = parseAndValidateBackup(backupJson);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.templates[0].kurmerMeta?.enrichmentThreshold, 90);
    const savedCitra = parsed.data.submissions.find((s) => s.id === 'km-3');
    const savedAhmad = parsed.data.submissions.find((s) => s.id === 'km-1');
    assert.equal(savedCitra?.remedialMethod, 'Tutor Sebaya');
    assert.equal(savedCitra?.remedialScore, 82);
    assert.equal(savedAhmad?.enrichmentProduct, 'Poster IPA');
  }
});



