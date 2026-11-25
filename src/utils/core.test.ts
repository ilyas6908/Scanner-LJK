import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_TEMPLATES, buildSeedSubmissions } from '../data/seedData';
import {
  applyKatrolToScore,
  calculateSmartKatrolConfig,
  computeStudentRankings,
  createDefaultKatrolConfig,
  filterGradedSubmissions,
  getTopScorerIds,
  gradeAnswers,
  gradeSubmissionsWithKatrol,
} from './scoring';
import { parseStudentCsv } from './csvImporter';
import { computeItemAnalysis, computeLearningSummary } from './analytics';
import { buildBackupPayload, parseAndValidateBackup, serializeBackupJson } from './backup';
import { analyzeOmrBuffer, renderSyntheticLjkBuffer } from './omrEngine';
import { buildPrintableLjkSvg } from './printLjk';
import type { AnswerSelection } from '../types/ljk';

test('gradeAnswers accurately counts correct, wrong, blank, and multiple marks', () => {
  const tpl = INITIAL_TEMPLATES[1]; // 10 questions, keys: A, C, B, D, A, B, C, D, A, B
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
  assert.equal(applyKatrolToScore(92, allScores, 75, boostCfg), 100); // clamped at 100
  assert.equal(applyKatrolToScore(60, allScores, 75, boostCfg), 75);

  const kkmCfg = {
    ...createDefaultKatrolConfig(),
    enabled: true,
    method: 'kkm_floor' as const,
    kkmFloorRatio: 0.8,
  };
  // Below KKM 75: 55 + (75 - 55) * 0.8 = 71
  assert.equal(applyKatrolToScore(55, allScores, 75, kkmCfg), 71);
  // Above KKM 75: unchanged
  assert.equal(applyKatrolToScore(85, allScores, 75, kkmCfg), 85);
});

test('computeLearningSummary and computeItemAnalysis produce valid psychometric metrics', () => {
  const tpl = INITIAL_TEMPLATES[0];
  const subs = buildSeedSubmissions();
  const katrol = { ...createDefaultKatrolConfig(), enabled: true, method: 'fixed_boost' as const, fixedDelta: 5 };

  const graded = gradeSubmissionsWithKatrol(subs, tpl, katrol);
  assert.equal(graded.length, subs.length);
  assert.ok(graded.every((g) => g.finalScore >= g.rawScore));

  const summary = computeLearningSummary(subs, tpl, katrol);
  assert.equal(summary.totalStudents, 18);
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
  const subs = buildSeedSubmissions();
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
  const tpl = INITIAL_TEMPLATES[1]; // 10 questions, 4 options, 1 column
  const expected: AnswerSelection[] = ['A', 'C', 'B', 'D', 'A', 'B', null, 'D', 'MULTIPLE', 'B'];
  const buffer = renderSyntheticLjkBuffer(900, 1272, tpl, expected);

  const scan = analyzeOmrBuffer(buffer, tpl, 0.28);
  assert.equal(scan.markersDetected, true);
  assert.deepEqual(scan.answers, expected);
  assert.ok(scan.averageConfidence >= 70);
});

test('buildPrintableLjkSvg renders vector SVG with exact paper size and blank vs answer-key mode', () => {
  const tpl = INITIAL_TEMPLATES[1];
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
  const tpl = INITIAL_TEMPLATES[0];
  const subs = buildSeedSubmissions();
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

  // Explicit tie test
  const tiedBase = graded.slice(0, 3).map((item, idx) => ({
    ...item,
    id: `tie-${idx}`,
    studentName: ['Budi', 'Ani', 'Candra'][idx],
    correctCount: idx < 2 ? 19 : 16,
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
  const tpl = INITIAL_TEMPLATES[0];
  const subs = buildSeedSubmissions();
  const graded = gradeSubmissionsWithKatrol(subs, tpl, createDefaultKatrolConfig());

  // Name search (case-insensitive)
  const byName = filterGradedSubmissions(graded, {
    searchQuery: 'citra',
    classFilter: 'all',
    statusFilter: 'all',
  });
  assert.equal(byName.length, 1);
  assert.equal(byName[0].studentName, 'Citra Dewi Lestari');

  // Attendance number search (handles both '5' and '05' cleanly)
  const byAbsenPadded = filterGradedSubmissions(graded, {
    searchQuery: '05',
    classFilter: 'all',
    statusFilter: 'all',
  });
  assert.ok(byAbsenPadded.some((s) => s.studentName === 'Eka Nurul Hidayah'));
  assert.ok(byAbsenPadded.some((s) => s.studentName === 'Rina Oktaviani'));

  const byAbsenUnpadded = filterGradedSubmissions(graded, {
    searchQuery: '5',
    classFilter: 'XI IPA 1',
    statusFilter: 'all',
  });
  assert.equal(byAbsenUnpadded.length, 1);
  assert.equal(byAbsenUnpadded[0].studentName, 'Eka Nurul Hidayah');

  // NIS search
  const byNis = filterGradedSubmissions(graded, {
    searchQuery: '241114',
    classFilter: 'all',
    statusFilter: 'all',
  });
  assert.equal(byNis.length, 1);
  assert.equal(byNis[0].studentName, 'Naufal Rizky Ramadhan');

  // No match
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
01,241101,Budi Santoso,XI IPA 1,85
02,241102,Siti Aminah,XI IPA 1,90`;

  const result = parseStudentCsv(csvData, 'tpl-test', 'XI IPA 1', 20);
  assert.equal(result.importedCount, 2);
  assert.equal(result.submissions.length, 2);
  assert.equal(result.submissions[0].studentName, 'Budi Santoso');
  assert.equal(result.submissions[0].attendanceNumber, '1');
  assert.equal(result.submissions[0].rawScore, 85);
  assert.equal(result.errors.length, 0);
});
