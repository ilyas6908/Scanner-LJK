import type { AnswerSelection, OptionLetter, RosterStudent } from '../types/ljk';

export const ROSTER_CHUNK_SIZE = 200;

export interface FirestoreAnswerItem {
  v: string | null;
  multi?: string[];
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;

export function toSafeFirestoreDocId(rawId: string): string {
  const trimmed = String(rawId ?? '').trim();
  if (trimmed.length >= 1 && trimmed.length <= 120 && VALID_ID_RE.test(trimmed)) {
    return trimmed;
  }
  const normalized = trimmed
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 96);
  let hash = 0;
  for (let i = 0; i < trimmed.length; i += 1) {
    hash = (hash * 31 + trimmed.charCodeAt(i)) >>> 0;
  }
  const prefix = normalized || 'doc';
  return `${prefix}_${hash.toString(36)}`.slice(0, 128);
}

export function encodeAnswerItems(answers: AnswerSelection[]): FirestoreAnswerItem[] {
  return answers.map((ans) => {
    if (Array.isArray(ans)) {
      return {
        v: null,
        multi: ans.map((item) => String(item)),
      };
    }
    if (ans === null || ans === undefined) {
      return { v: null };
    }
    return { v: String(ans) };
  });
}

export function decodeAnswerItems(items: FirestoreAnswerItem[] | undefined): AnswerSelection[] {
  if (!Array.isArray(items)) return [];
  return items.map((item) => {
    if (!item || typeof item !== 'object') return null;
    if (Array.isArray(item.multi)) {
      return item.multi.filter((m): m is OptionLetter => typeof m === 'string');
    }
    if (item.v === null || item.v === undefined) {
      return null;
    }
    return String(item.v) as AnswerSelection;
  });
}

export function chunkRosterStudents(
  students: RosterStudent[],
  chunkSize: number = ROSTER_CHUNK_SIZE
): RosterStudent[][] {
  if (!Array.isArray(students) || students.length === 0) return [];
  const safeSize = Math.max(1, Math.min(250, Math.floor(chunkSize)));
  const chunks: RosterStudent[][] = [];
  for (let i = 0; i < students.length; i += safeSize) {
    chunks.push(students.slice(i, i + safeSize));
  }
  return chunks;
}

export function flattenRosterChunks(
  chunks: Array<{ chunkIndex: number; students: RosterStudent[] }>
): RosterStudent[] {
  return [...chunks]
    .sort((a, b) => a.chunkIndex - b.chunkIndex)
    .flatMap((chunk) => (Array.isArray(chunk.students) ? chunk.students : []));
}

export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}
