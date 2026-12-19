import type {
  AppBackupData,
  KatrolConfig,
  LjkTemplate,
  RosterStudent,
  SchoolIdentity,
  StudentSubmission,
} from '../types/ljk';
import { createDefaultKatrolConfig } from './scoring';

export const BACKUP_SCHEMA_VERSION = 'koreksiljk-v1';

export function buildBackupPayload(
  templates: LjkTemplate[],
  submissions: StudentSubmission[],
  katrolByTemplate: Record<string, KatrolConfig>,
  activeTemplateId: string,
  markedTopScorersByTemplate: Record<string, string[]> = {},
  schoolIdentity?: SchoolIdentity,
  rosterStudents?: RosterStudent[]
): AppBackupData {
  return {
    version: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    templates,
    submissions,
    katrolByTemplate,
    activeTemplateId,
    markedTopScorersByTemplate,
    schoolIdentity,
    rosterStudents,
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
      questionCount: Math.max(1, Math.min(150, Math.round(tpl.questionCount))),
      optionCount: tpl.optionCount === 4 ? 4 : 5,
      columns: ([1, 2, 3, 4].includes(Number(tpl.columns)) ? Number(tpl.columns) : 2) as 1 | 2 | 3 | 4,
      passingScore: typeof tpl.passingScore === 'number' ? tpl.passingScore : 75,
      wrongPenalty: typeof tpl.wrongPenalty === 'number' ? tpl.wrongPenalty : 0,
      layoutPreset: tpl.layoutPreset,
      institutionHeader: tpl.institutionHeader,
      examSubtitle: tpl.examSubtitle,
      hasEssaySection: tpl.hasEssaySection,
      sections: Array.isArray(tpl.sections) ? tpl.sections : undefined,
      scoringConfig:
        tpl.scoringConfig && typeof tpl.scoringConfig === 'object' ? tpl.scoringConfig : undefined,
      kurmerMeta:
        tpl.kurmerMeta && typeof tpl.kurmerMeta === 'object' ? tpl.kurmerMeta : undefined,
      sourcePhotoSummary: tpl.sourcePhotoSummary,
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
      remedialScore: typeof sub.remedialScore === 'number' ? sub.remedialScore : undefined,
      remedialTopics: sub.remedialTopics ? String(sub.remedialTopics) : undefined,
      remedialMethod: sub.remedialMethod ? String(sub.remedialMethod) : undefined,
      enrichmentActivity: sub.enrichmentActivity ? String(sub.enrichmentActivity) : undefined,
      enrichmentProduct: sub.enrichmentProduct ? String(sub.enrichmentProduct) : undefined,
      enrichmentNotes: sub.enrichmentNotes ? String(sub.enrichmentNotes) : undefined,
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

  let parsedSchoolIdentity: SchoolIdentity | undefined;
  if (obj.schoolIdentity && typeof obj.schoolIdentity === 'object') {
    const rawId = obj.schoolIdentity as Partial<SchoolIdentity>;
    if (
      typeof rawId.schoolName === 'string' &&
      typeof rawId.teacherName === 'string' &&
      typeof rawId.principalName === 'string'
    ) {
      parsedSchoolIdentity = {
        schoolName: rawId.schoolName,
        teacherName: rawId.teacherName,
        teacherNip: String(rawId.teacherNip ?? ''),
        subject: String(rawId.subject ?? ''),
        principalName: rawId.principalName,
        principalNip: String(rawId.principalNip ?? ''),
      };
    }
  }

  let parsedRosterStudents: RosterStudent[] | undefined;
  if (Array.isArray(obj.rosterStudents)) {
    parsedRosterStudents = [];
    for (const r of obj.rosterStudents) {
      if (!r || typeof r !== 'object') continue;
      const rs = r as Partial<RosterStudent>;
      if (!rs.studentName || !rs.className) continue;
      parsedRosterStudents.push({
        id: String(rs.id ?? `ros-${Date.now()}-${parsedRosterStudents.length}`),
        studentName: String(rs.studentName),
        studentId: String(rs.studentId ?? '-'),
        attendanceNumber: String(rs.attendanceNumber ?? ''),
        className: String(rs.className),
      });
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
      schoolIdentity: parsedSchoolIdentity,
      rosterStudents: parsedRosterStudents,
    },
  };
}
