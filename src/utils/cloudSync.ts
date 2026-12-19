import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AnswerSelection,
  KatrolConfig,
  LjkTemplate,
  OptionLetter,
  RemedialCalendarAutoConfig,
  RemedialCalendarSession,
  RosterStudent,
  SchoolIdentity,
  StudentSubmission,
} from '../types/ljk';
import { createDefaultKatrolConfig } from './scoring';
import {
  ROSTER_CHUNK_SIZE,
  chunkRosterStudents,
  decodeAnswerItems,
  encodeAnswerItems,
  flattenRosterChunks,
  stripUndefinedDeep,
  toSafeFirestoreDocId,
  type FirestoreAnswerItem,
} from './cloudSyncHelpers';

export {
  ROSTER_CHUNK_SIZE,
  chunkRosterStudents,
  decodeAnswerItems,
  encodeAnswerItems,
  flattenRosterChunks,
  stripUndefinedDeep,
  toSafeFirestoreDocId,
  type FirestoreAnswerItem,
};

export const REMEDIAL_STORAGE_KEY = 'koreksiljk_remedial_schedule_v1';
export const SYNC_META_STORAGE_KEY = 'koreksiljk_sync_meta_v1';

export interface StoredTemplateSchedule {
  config: RemedialCalendarAutoConfig;
  sessions: RemedialCalendarSession[];
}

export interface SyncMetaState {
  hasPendingCloudUpload: boolean;
  lastLocalSavedAt: string;
  lastCloudSyncedAt: string | null;
  autoUploadWhenOnline: boolean;
}

export interface CloudWorkspacePayload {
  templates: LjkTemplate[];
  submissions: StudentSubmission[];
  katrolByTemplate: Record<string, KatrolConfig>;
  markedTopScorersByTemplate: Record<string, string[]>;
  activeTemplateId: string;
  schoolIdentity: SchoolIdentity;
  rosterStudents: RosterStudent[];
  remedialSchedules: Record<string, StoredTemplateSchedule>;
}

export function loadRemedialSchedulesFromDevice(): Record<string, StoredTemplateSchedule> {
  try {
    const raw = localStorage.getItem(REMEDIAL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, StoredTemplateSchedule>;
  } catch {
    return {};
  }
}

export function saveRemedialSchedulesToDevice(
  schedules: Record<string, StoredTemplateSchedule>
): void {
  try {
    localStorage.setItem(REMEDIAL_STORAGE_KEY, JSON.stringify(schedules));
    window.dispatchEvent(new CustomEvent('koreksiljk-remedial-reloaded'));
  } catch {
    // ignore storage quota errors
  }
}

export function loadSyncMeta(): SyncMetaState {
  try {
    const raw = localStorage.getItem(SYNC_META_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SyncMetaState>;
      return {
        hasPendingCloudUpload: Boolean(parsed.hasPendingCloudUpload),
        lastLocalSavedAt:
          typeof parsed.lastLocalSavedAt === 'string'
            ? parsed.lastLocalSavedAt
            : new Date().toISOString(),
        lastCloudSyncedAt:
          typeof parsed.lastCloudSyncedAt === 'string' ? parsed.lastCloudSyncedAt : null,
        autoUploadWhenOnline:
          typeof parsed.autoUploadWhenOnline === 'boolean' ? parsed.autoUploadWhenOnline : true,
      };
    }
  } catch {
    // ignore
  }
  return {
    hasPendingCloudUpload: false,
    lastLocalSavedAt: new Date().toISOString(),
    lastCloudSyncedAt: null,
    autoUploadWhenOnline: true,
  };
}

export function saveSyncMeta(meta: SyncMetaState): void {
  try {
    localStorage.setItem(SYNC_META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // ignore
  }
}

interface BatchRunner {
  add: (fn: (batch: WriteBatch) => void) => void;
  commitAll: () => Promise<void>;
}

function createBatchRunner(pathHint: string): BatchRunner {
  const MAX_OPS_PER_BATCH = 350;
  const operations: Array<(batch: WriteBatch) => void> = [];

  return {
    add(fn) {
      operations.push(fn);
    },
    async commitAll() {
      for (let i = 0; i < operations.length; i += MAX_OPS_PER_BATCH) {
        const slice = operations.slice(i, i + MAX_OPS_PER_BATCH);
        const batch = writeBatch(db);
        for (const op of slice) {
          op(batch);
        }
        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, pathHint);
        }
      }
    },
  };
}

export interface CloudUploadResult {
  syncedAtIso: string;
  templatesCount: number;
  submissionsCount: number;
  rosterCount: number;
  remedialSchedulesCount: number;
}

export async function uploadWorkspaceToCloud(
  user: User,
  payload: CloudWorkspacePayload
): Promise<CloudUploadResult> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userDocRef = doc(db, 'users', uid);

  let userExists = false;
  try {
    const existingUserSnap = await getDoc(userDocRef);
    userExists = existingUserSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const fetchExistingIds = async (subcollection: string): Promise<Set<string>> => {
    const colPath = `${userPath}/${subcollection}`;
    try {
      const snap = await getDocs(
        query(collection(db, 'users', uid, subcollection), where('ownerId', '==', uid))
      );
      return new Set(snap.docs.map((d) => d.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  };

  const [existingTemplateIds, existingSubmissionIds, existingChunkIds, existingScheduleIds] =
    await Promise.all([
      fetchExistingIds('templates'),
      fetchExistingIds('submissions'),
      fetchExistingIds('rosterChunks'),
      fetchExistingIds('remedialSchedules'),
    ]);

  const runner = createBatchRunner(userPath);

  const safeIdentity: SchoolIdentity = {
    schoolName: String(payload.schoolIdentity.schoolName ?? '').slice(0, 200),
    teacherName: String(payload.schoolIdentity.teacherName ?? '').slice(0, 160),
    teacherNip: String(payload.schoolIdentity.teacherNip ?? '').slice(0, 64),
    subject: String(payload.schoolIdentity.subject ?? '').slice(0, 120),
    principalName: String(payload.schoolIdentity.principalName ?? '').slice(0, 160),
    principalNip: String(payload.schoolIdentity.principalNip ?? '').slice(0, 64),
  };

  const baseUserFields = {
    email: String(user.email ?? '').slice(0, 200),
    displayName: String(user.displayName ?? 'Guru KoreksiLJK').slice(0, 120),
    activeTemplateId: String(payload.activeTemplateId || payload.templates[0]?.id || 'tpl-1').slice(
      0,
      128
    ),
    schoolIdentity: safeIdentity,
    totalTemplates: payload.templates.length,
    totalSubmissions: payload.submissions.length,
    totalRosterStudents: payload.rosterStudents.length,
    updatedAt: serverTimestamp(),
    lastSyncedAt: serverTimestamp(),
  };

  if (!userExists) {
    runner.add((batch) => {
      batch.set(userDocRef, {
        uid,
        ...baseUserFields,
        createdAt: serverTimestamp(),
      });
    });
  } else {
    runner.add((batch) => {
      batch.update(userDocRef, baseUserFields);
    });
  }

  // Templates (with embedded Katrol & MarkedTopScorers)
  const desiredTemplateDocIds = new Set<string>();
  for (const tpl of payload.templates) {
    const docId = toSafeFirestoreDocId(tpl.id);
    desiredTemplateDocIds.add(docId);
    const tplDoc = stripUndefinedDeep({
      ownerId: uid,
      id: String(tpl.id).slice(0, 128),
      name: String(tpl.name).slice(0, 180),
      subject: String(tpl.subject ?? '').slice(0, 120),
      className: String(tpl.className ?? '').slice(0, 80),
      examDate: String(tpl.examDate ?? '').slice(0, 32),
      packageCode: String(tpl.packageCode ?? 'A').slice(0, 32),
      questionCount: Math.max(1, Math.min(200, Math.round(tpl.questionCount))),
      optionCount: tpl.optionCount === 4 ? 4 : 5,
      columns: Math.max(1, Math.min(4, Math.round(tpl.columns || 2))),
      passingScore: Math.max(0, Math.min(100, Number(tpl.passingScore ?? 75))),
      wrongPenalty: Math.max(-5, Math.min(5, Number(tpl.wrongPenalty ?? 0))),
      layoutPreset: tpl.layoutPreset ? String(tpl.layoutPreset).slice(0, 40) : undefined,
      institutionHeader: tpl.institutionHeader
        ? String(tpl.institutionHeader).slice(0, 200)
        : undefined,
      examSubtitle: tpl.examSubtitle ? String(tpl.examSubtitle).slice(0, 200) : undefined,
      hasEssaySection: tpl.hasEssaySection,
      sections: Array.isArray(tpl.sections) ? tpl.sections.slice(0, 20) : undefined,
      scoringConfig: tpl.scoringConfig,
      kurmerMeta: tpl.kurmerMeta,
      sourcePhotoSummary: tpl.sourcePhotoSummary
        ? String(tpl.sourcePhotoSummary).slice(0, 2000)
        : undefined,
      questions: tpl.questions.slice(0, 200),
      katrolConfig: payload.katrolByTemplate[tpl.id] ?? createDefaultKatrolConfig(),
      markedTopScorerIds: (payload.markedTopScorersByTemplate[tpl.id] ?? []).slice(0, 50),
      createdAt: String(tpl.createdAt || new Date().toISOString()).slice(0, 64),
      updatedAt: String(tpl.updatedAt || new Date().toISOString()).slice(0, 64),
      syncedAt: serverTimestamp(),
    });
    const ref = doc(db, 'users', uid, 'templates', docId);
    runner.add((batch) => {
      batch.set(ref, tplDoc);
    });
  }
  for (const oldId of existingTemplateIds) {
    if (!desiredTemplateDocIds.has(oldId)) {
      const ref = doc(db, 'users', uid, 'templates', oldId);
      runner.add((batch) => {
        batch.delete(ref);
      });
    }
  }

  // Submissions
  const desiredSubmissionDocIds = new Set<string>();
  for (const sub of payload.submissions) {
    const docId = toSafeFirestoreDocId(sub.id);
    desiredSubmissionDocIds.add(docId);
    const subDoc = stripUndefinedDeep({
      ownerId: uid,
      id: String(sub.id).slice(0, 128),
      templateId: String(sub.templateId).slice(0, 128),
      studentName: String(sub.studentName || 'Siswa').slice(0, 160),
      studentId: String(sub.studentId ?? '-').slice(0, 64),
      attendanceNumber: sub.attendanceNumber
        ? String(sub.attendanceNumber).slice(0, 32)
        : undefined,
      className: String(sub.className ?? '-').slice(0, 64),
      scannedAt: String(sub.scannedAt || new Date().toISOString()).slice(0, 64),
      source: sub.source ?? 'manual',
      answerItems: encodeAnswerItems(sub.answers.slice(0, 200)),
      correctCount: Math.max(0, Math.min(200, Math.round(sub.correctCount ?? 0))),
      wrongCount: Math.max(0, Math.min(200, Math.round(sub.wrongCount ?? 0))),
      blankCount: Math.max(0, Math.min(200, Math.round(sub.blankCount ?? 0))),
      multipleCount: Math.max(0, Math.min(200, Math.round(sub.multipleCount ?? 0))),
      rawScore: Math.max(0, Math.min(100, Number(sub.rawScore ?? 0))),
      confidenceScore:
        typeof sub.confidenceScore === 'number'
          ? Math.max(0, Math.min(100, sub.confidenceScore))
          : undefined,
      remedialScore:
        typeof sub.remedialScore === 'number'
          ? Math.max(0, Math.min(100, sub.remedialScore))
          : undefined,
      remedialTopics:
        sub.remedialTopics !== undefined ? String(sub.remedialTopics).slice(0, 400) : undefined,
      remedialMethod:
        sub.remedialMethod !== undefined ? String(sub.remedialMethod).slice(0, 400) : undefined,
      enrichmentActivity:
        sub.enrichmentActivity !== undefined
          ? String(sub.enrichmentActivity).slice(0, 400)
          : undefined,
      enrichmentProduct:
        sub.enrichmentProduct !== undefined
          ? String(sub.enrichmentProduct).slice(0, 400)
          : undefined,
      enrichmentNotes:
        sub.enrichmentNotes !== undefined ? String(sub.enrichmentNotes).slice(0, 400) : undefined,
      notes: sub.notes !== undefined ? String(sub.notes).slice(0, 1000) : undefined,
      syncedAt: serverTimestamp(),
    });
    const ref = doc(db, 'users', uid, 'submissions', docId);
    runner.add((batch) => {
      batch.set(ref, subDoc);
    });
  }
  for (const oldId of existingSubmissionIds) {
    if (!desiredSubmissionDocIds.has(oldId)) {
      const ref = doc(db, 'users', uid, 'submissions', oldId);
      runner.add((batch) => {
        batch.delete(ref);
      });
    }
  }

  // Roster Chunks
  const rosterChunks = chunkRosterStudents(payload.rosterStudents, ROSTER_CHUNK_SIZE);
  const desiredChunkIds = new Set<string>();
  rosterChunks.forEach((studentsSlice, idx) => {
    const chunkId = `chunk_${String(idx).padStart(3, '0')}`;
    desiredChunkIds.add(chunkId);
    const chunkDoc = stripUndefinedDeep({
      ownerId: uid,
      chunkIndex: idx,
      students: studentsSlice.map((s) => ({
        id: String(s.id).slice(0, 128),
        studentName: String(s.studentName).slice(0, 160),
        studentId: String(s.studentId ?? '-').slice(0, 64),
        attendanceNumber: String(s.attendanceNumber ?? '').slice(0, 32),
        className: String(s.className ?? '-').slice(0, 64),
      })),
      syncedAt: serverTimestamp(),
    });
    const ref = doc(db, 'users', uid, 'rosterChunks', chunkId);
    runner.add((batch) => {
      batch.set(ref, chunkDoc);
    });
  });
  for (const oldId of existingChunkIds) {
    if (!desiredChunkIds.has(oldId)) {
      const ref = doc(db, 'users', uid, 'rosterChunks', oldId);
      runner.add((batch) => {
        batch.delete(ref);
      });
    }
  }

  // Remedial Schedules
  const desiredScheduleIds = new Set<string>();
  for (const [templateId, sched] of Object.entries(payload.remedialSchedules)) {
    if (!sched || !sched.config || !Array.isArray(sched.sessions)) continue;
    const docId = toSafeFirestoreDocId(templateId);
    desiredScheduleIds.add(docId);
    const schedDoc = stripUndefinedDeep({
      ownerId: uid,
      templateId: String(templateId).slice(0, 128),
      config: sched.config,
      sessions: sched.sessions.slice(0, 100),
      syncedAt: serverTimestamp(),
    });
    const ref = doc(db, 'users', uid, 'remedialSchedules', docId);
    runner.add((batch) => {
      batch.set(ref, schedDoc);
    });
  }
  for (const oldId of existingScheduleIds) {
    if (!desiredScheduleIds.has(oldId)) {
      const ref = doc(db, 'users', uid, 'remedialSchedules', oldId);
      runner.add((batch) => {
        batch.delete(ref);
      });
    }
  }

  await runner.commitAll();

  return {
    syncedAtIso: new Date().toISOString(),
    templatesCount: payload.templates.length,
    submissionsCount: payload.submissions.length,
    rosterCount: payload.rosterStudents.length,
    remedialSchedulesCount: desiredScheduleIds.size,
  };
}

export async function downloadWorkspaceFromCloud(
  user: User
): Promise<(CloudWorkspacePayload & { lastSyncedAtIso: string | null }) | null> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userDocRef = doc(db, 'users', uid);

  let userData: Record<string, unknown> | undefined;
  try {
    const snap = await getDoc(userDocRef);
    if (!snap.exists()) {
      return null;
    }
    userData = snap.data() as Record<string, unknown>;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const fetchCollection = async (subcollection: string) => {
    const colPath = `${userPath}/${subcollection}`;
    try {
      const snap = await getDocs(
        query(collection(db, 'users', uid, subcollection), where('ownerId', '==', uid))
      );
      return snap.docs.map((d) => d.data() as Record<string, unknown>);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  };

  const [templateDocs, submissionDocs, rosterChunkDocs, scheduleDocs] = await Promise.all([
    fetchCollection('templates'),
    fetchCollection('submissions'),
    fetchCollection('rosterChunks'),
    fetchCollection('remedialSchedules'),
  ]);

  const templates: LjkTemplate[] = [];
  const katrolByTemplate: Record<string, KatrolConfig> = {};
  const markedTopScorersByTemplate: Record<string, string[]> = {};

  for (const docData of templateDocs) {
    if (!docData.id || !docData.name || !Array.isArray(docData.questions)) continue;
    const tplId = String(docData.id);
    templates.push({
      id: tplId,
      name: String(docData.name),
      subject: String(docData.subject ?? ''),
      className: String(docData.className ?? ''),
      examDate: String(docData.examDate ?? ''),
      packageCode: String(docData.packageCode ?? 'A'),
      questionCount: Number(docData.questionCount ?? docData.questions.length),
      optionCount: docData.optionCount === 4 ? 4 : 5,
      columns: ([1, 2, 3, 4].includes(Number(docData.columns)) ? Number(docData.columns) : 2) as
        | 1
        | 2
        | 3
        | 4,
      passingScore: Number(docData.passingScore ?? 75),
      wrongPenalty: Number(docData.wrongPenalty ?? 0),
      layoutPreset: docData.layoutPreset as LjkTemplate['layoutPreset'],
      institutionHeader:
        typeof docData.institutionHeader === 'string' ? docData.institutionHeader : undefined,
      examSubtitle: typeof docData.examSubtitle === 'string' ? docData.examSubtitle : undefined,
      hasEssaySection:
        typeof docData.hasEssaySection === 'boolean' ? docData.hasEssaySection : undefined,
      sections: Array.isArray(docData.sections) ? docData.sections : undefined,
      scoringConfig:
        docData.scoringConfig && typeof docData.scoringConfig === 'object'
          ? (docData.scoringConfig as LjkTemplate['scoringConfig'])
          : undefined,
      kurmerMeta:
        docData.kurmerMeta && typeof docData.kurmerMeta === 'object'
          ? (docData.kurmerMeta as LjkTemplate['kurmerMeta'])
          : undefined,
      sourcePhotoSummary:
        typeof docData.sourcePhotoSummary === 'string' ? docData.sourcePhotoSummary : undefined,
      questions: docData.questions,
      createdAt: String(docData.createdAt ?? new Date().toISOString()),
      updatedAt: String(docData.updatedAt ?? new Date().toISOString()),
    });

    if (docData.katrolConfig && typeof docData.katrolConfig === 'object') {
      katrolByTemplate[tplId] = {
        ...createDefaultKatrolConfig(),
        ...(docData.katrolConfig as Partial<KatrolConfig>),
      };
    }

    if (Array.isArray(docData.markedTopScorerIds)) {
      markedTopScorersByTemplate[tplId] = docData.markedTopScorerIds.filter(
        (id): id is string => typeof id === 'string'
      );
    }
  }

  if (templates.length === 0) {
    return null;
  }

  const submissions: StudentSubmission[] = submissionDocs
    .filter((d) => d.id && d.templateId && d.studentName)
    .map((d) => ({
      id: String(d.id),
      templateId: String(d.templateId),
      studentName: String(d.studentName),
      studentId: String(d.studentId ?? '-'),
      attendanceNumber:
        typeof d.attendanceNumber === 'string' ? d.attendanceNumber : undefined,
      className: String(d.className ?? '-'),
      scannedAt: String(d.scannedAt ?? new Date().toISOString()),
      source: (d.source as StudentSubmission['source']) ?? 'manual',
      answers: decodeAnswerItems(d.answerItems as FirestoreAnswerItem[] | undefined),
      correctCount: Number(d.correctCount ?? 0),
      wrongCount: Number(d.wrongCount ?? 0),
      blankCount: Number(d.blankCount ?? 0),
      multipleCount: Number(d.multipleCount ?? 0),
      rawScore: Number(d.rawScore ?? 0),
      confidenceScore:
        typeof d.confidenceScore === 'number' ? d.confidenceScore : undefined,
      remedialScore: typeof d.remedialScore === 'number' ? d.remedialScore : undefined,
      remedialTopics: typeof d.remedialTopics === 'string' ? d.remedialTopics : undefined,
      remedialMethod: typeof d.remedialMethod === 'string' ? d.remedialMethod : undefined,
      enrichmentActivity:
        typeof d.enrichmentActivity === 'string' ? d.enrichmentActivity : undefined,
      enrichmentProduct: typeof d.enrichmentProduct === 'string' ? d.enrichmentProduct : undefined,
      enrichmentNotes: typeof d.enrichmentNotes === 'string' ? d.enrichmentNotes : undefined,
      notes: typeof d.notes === 'string' ? d.notes : undefined,
    }))
    .sort((a, b) => b.scannedAt.localeCompare(a.scannedAt));

  const rosterStudents = flattenRosterChunks(
    rosterChunkDocs.map((d) => ({
      chunkIndex: Number(d.chunkIndex ?? 0),
      students: Array.isArray(d.students) ? (d.students as RosterStudent[]) : [],
    }))
  );

  const remedialSchedules: Record<string, StoredTemplateSchedule> = {};
  for (const s of scheduleDocs) {
    if (typeof s.templateId === 'string' && s.config && Array.isArray(s.sessions)) {
      remedialSchedules[s.templateId] = {
        config: s.config as RemedialCalendarAutoConfig,
        sessions: s.sessions as RemedialCalendarSession[],
      };
    }
  }

  const rawSchool = (userData?.schoolIdentity ?? {}) as Partial<SchoolIdentity>;
  const schoolIdentity: SchoolIdentity = {
    schoolName: String(rawSchool.schoolName ?? ''),
    teacherName: String(rawSchool.teacherName ?? ''),
    teacherNip: String(rawSchool.teacherNip ?? ''),
    subject: String(rawSchool.subject ?? ''),
    principalName: String(rawSchool.principalName ?? ''),
    principalNip: String(rawSchool.principalNip ?? ''),
  };

  const activeIdRaw = String(userData?.activeTemplateId ?? '');
  const activeTemplateId = templates.some((t) => t.id === activeIdRaw)
    ? activeIdRaw
    : templates[0].id;

  const ts = userData?.lastSyncedAt as { toDate?: () => Date } | undefined;
  const lastSyncedAtIso = ts && typeof ts.toDate === 'function' ? ts.toDate().toISOString() : null;

  return {
    templates,
    submissions,
    katrolByTemplate,
    markedTopScorersByTemplate,
    activeTemplateId,
    schoolIdentity,
    rosterStudents,
    remedialSchedules,
    lastSyncedAtIso,
  };
}
