import type { AppBackupData, KatrolConfig, LjkTemplate, StudentSubmission } from '../types/ljk';
import { createDefaultKatrolConfig } from './scoring';

export const BACKUP_SCHEMA_VERSION = 'koreksiljk-v1';

export function buildBackupPayload(
  templates: LjkTemplate[],
  submissions: StudentSubmission[],
  katrolByTemplate: Record<string, KatrolConfig>,
  activeTemplateId: string,
  markedTopScorersByTemplate: Record<string, string[]> = {}
): AppBackupData {
  return {
    version: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    templates,
    submissions,
    katrolByTemplate,
    activeTemplateId,
    markedTopScorersByTemplate,
  };
}

export function serializeBackupJson(data: AppBackupData): string {
  return JSON.stringify(data, null, 2);
}

export function parseAndValidateBackup(rawJson: string): {
  ok: true;
  data: AppBackupData;
} | {
  ok: false;
  error: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'File JSON tidak valid atau rusak saat dibaca.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Struktur root JSON harus berupa objek.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.templates) || obj.templates.length === 0) {
    return { ok: false, error: 'File cadangan tidak memiliki daftar template LJK yang valid.' };
  }

  if (!Array.isArray(obj.submissions)) {
    return { ok: false, error: 'File cadangan tidak memiliki array data hasil scan siswa.' };
  }

  const validatedTemplates: LjkTemplate[] = [];
  for (const t of obj.templates) {
    if (!t || typeof t !== 'object') {
      return { ok: false, error: 'Terdapat entri template yang tidak valid.' };
    }
    const tpl = t as Partial<LjkTemplate>;
    if (!tpl.id || !tpl.name || typeof tpl.questionCount !== 'number' || !Array.isArray(tpl.questions)) {
      return { ok: false, error: `Template "${tpl.name || 'tanpa nama'}" kekurangan kolom wajib.` };
    }
    validatedTemplates.push({
      id: String(tpl.id),
      name: String(tpl.name),
      subject: String(tpl.subject ?? 'Mata Pelajaran'),
      className: String(tpl.className ?? 'Umum'),
      examDate: String(tpl.examDate ?? new Date().toISOString().slice(0, 10)),
      packageCode: String(tpl.packageCode ?? 'A'),
      questionCount: Math.max(5, Math.min(100, Math.round(tpl.questionCount))),
      optionCount: tpl.optionCount === 4 ? 4 : 5,
      columns: ([1, 2, 3, 4].includes(Number(tpl.columns)) ? Number(tpl.columns) : 2) as 1 | 2 | 3 | 4,
      passingScore: typeof tpl.passingScore === 'number' ? tpl.passingScore : 75,
      wrongPenalty: typeof tpl.wrongPenalty === 'number' ? tpl.wrongPenalty : 0,
      questions: tpl.questions,
      createdAt: String(tpl.createdAt ?? new Date().toISOString()),
      updatedAt: String(tpl.updatedAt ?? new Date().toISOString()),
    });
  }

  const validatedSubmissions: StudentSubmission[] = [];
  for (const s of obj.submissions) {
    if (!s || typeof s !== 'object') continue;
    const sub = s as Partial<StudentSubmission>;
    if (!sub.id || !sub.templateId || !sub.studentName || !Array.isArray(sub.answers)) continue;
    validatedSubmissions.push({
      id: String(sub.id),
      templateId: String(sub.templateId),
      studentName: String(sub.studentName),
      studentId: String(sub.studentId ?? '-'),
      attendanceNumber: sub.attendanceNumber ? String(sub.attendanceNumber) : undefined,
      className: String(sub.className ?? '-'),
      scannedAt: String(sub.scannedAt ?? new Date().toISOString()),
      source: sub.source ?? 'manual',
      answers: sub.answers,
      correctCount: Number(sub.correctCount ?? 0),
      wrongCount: Number(sub.wrongCount ?? 0),
      blankCount: Number(sub.blankCount ?? 0),
      multipleCount: Number(sub.multipleCount ?? 0),
      rawScore: Number(sub.rawScore ?? 0),
      confidenceScore: typeof sub.confidenceScore === 'number' ? sub.confidenceScore : undefined,
      notes: sub.notes ? String(sub.notes) : undefined,
    });
  }

  const katrolMap: Record<string, KatrolConfig> = {};
  if (obj.katrolByTemplate && typeof obj.katrolByTemplate === 'object') {
    for (const [key, val] of Object.entries(obj.katrolByTemplate as Record<string, unknown>)) {
      if (val && typeof val === 'object') {
        katrolMap[key] = { ...createDefaultKatrolConfig(), ...(val as Partial<KatrolConfig>) };
      }
    }
  }

  const activeId =
    typeof obj.activeTemplateId === 'string' &&
    validatedTemplates.some((t) => t.id === obj.activeTemplateId)
      ? obj.activeTemplateId
      : validatedTemplates[0].id;

  const markedMap: Record<string, string[]> = {};
  if (obj.markedTopScorersByTemplate && typeof obj.markedTopScorersByTemplate === 'object') {
    for (const [key, val] of Object.entries(
      obj.markedTopScorersByTemplate as Record<string, unknown>
    )) {
      if (Array.isArray(val)) {
        markedMap[key] = val.filter((id): id is string => typeof id === 'string');
      }
    }
  }

  return {
    ok: true,
    data: {
      version: String(obj.version ?? BACKUP_SCHEMA_VERSION),
      exportedAt: String(obj.exportedAt ?? new Date().toISOString()),
      templates: validatedTemplates,
      submissions: validatedSubmissions,
      katrolByTemplate: katrolMap,
      activeTemplateId: activeId,
      markedTopScorersByTemplate: markedMap,
    },
  };
}
