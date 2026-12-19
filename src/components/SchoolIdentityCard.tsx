import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Building2,
  Check,
  Pencil,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type { SchoolIdentity } from '../types/ljk';
import { DEFAULT_SCHOOL_IDENTITY } from '../data/seedData';

interface SchoolIdentityCardProps {
  identity: SchoolIdentity;
  onSave: (next: SchoolIdentity) => void;
}

export const SchoolIdentityCard: React.FC<SchoolIdentityCardProps> = ({
  identity,
  onSave,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<SchoolIdentity>(identity);
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    setDraft(identity);
  }, [identity]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: SchoolIdentity = {
      schoolName: draft.schoolName.trim() || DEFAULT_SCHOOL_IDENTITY.schoolName,
      teacherName: draft.teacherName.trim() || DEFAULT_SCHOOL_IDENTITY.teacherName,
      teacherNip: draft.teacherNip.trim() || DEFAULT_SCHOOL_IDENTITY.teacherNip,
      subject: draft.subject.trim() || DEFAULT_SCHOOL_IDENTITY.subject,
      principalName: draft.principalName.trim() || DEFAULT_SCHOOL_IDENTITY.principalName,
      principalNip: draft.principalNip.trim() || DEFAULT_SCHOOL_IDENTITY.principalNip,
    };
    onSave(cleaned);
    setEditing(false);
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2500);
  };

  const handleResetDefault = () => {
    setDraft(DEFAULT_SCHOOL_IDENTITY);
    onSave(DEFAULT_SCHOOL_IDENTITY);
    setEditing(false);
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2500);
  };

  return (
    <section
      aria-label="Identitas Sekolah dan Pengesahan"
      className="no-print mb-5 rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden"
    >
      <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-white">
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-sm font-bold tracking-tight text-slate-900 truncate">
                Identitas Sekolah — {identity.schoolName}
              </h2>
              {savedFeedback && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Tersimpan
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              Data sekolah, guru, mata pelajaran, dan kepala sekolah otomatis tercantum pada laporan resmi.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!editing ? (
            <button
              type="button"
              onClick={() => {
                setDraft(identity);
                setEditing(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-teal-800 whitespace-nowrap"
            >
              <Pencil className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              Edit Identitas
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraft(identity);
                setEditing(false);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Batal
            </button>
          )}
        </div>
      </div>

      {!editing ? (
        <div className="grid grid-cols-1 gap-3 px-4 py-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-start gap-2.5">
            <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">Sekolah</div>
              <div className="text-xs font-bold text-slate-900 truncate" title={identity.schoolName}>
                {identity.schoolName}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">Mata Pelajaran</div>
              <div className="text-xs font-bold text-slate-900 truncate" title={identity.subject}>
                {identity.subject}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">Guru Mata Pelajaran</div>
              <div className="text-xs font-bold text-slate-900 truncate" title={identity.teacherName}>
                {identity.teacherName}
              </div>
              <div className="font-mono text-[11px] text-slate-600 tabular-nums truncate">
                NIP. {identity.teacherNip}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">Kepala Sekolah</div>
              <div className="text-xs font-bold text-slate-900 truncate" title={identity.principalName}>
                {identity.principalName}
              </div>
              <div className="font-mono text-[11px] text-slate-600 tabular-nums truncate">
                NIP. {identity.principalNip}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label
                htmlFor="identity-school-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Nama Sekolah
              </label>
              <input
                id="identity-school-name"
                type="text"
                required
                value={draft.schoolName}
                onChange={(e) => setDraft({ ...draft, schoolName: e.target.value })}
                placeholder="Contoh: SMPN 1 GONDANG"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="identity-subject"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Mata Pelajaran (Mapel)
              </label>
              <input
                id="identity-subject"
                type="text"
                required
                value={draft.subject}
                onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                placeholder="Contoh: BAHASA INDONESIA"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="identity-teacher-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Nama Guru
              </label>
              <input
                id="identity-teacher-name"
                type="text"
                required
                value={draft.teacherName}
                onChange={(e) => setDraft({ ...draft, teacherName: e.target.value })}
                placeholder="Contoh: ILYAS, S.Pd."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="identity-teacher-nip"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                NIP Guru
              </label>
              <input
                id="identity-teacher-nip"
                type="text"
                value={draft.teacherNip}
                onChange={(e) => setDraft({ ...draft, teacherNip: e.target.value })}
                placeholder="Contoh: 196908052007011026"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="identity-principal-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Nama Kepala Sekolah
              </label>
              <input
                id="identity-principal-name"
                type="text"
                required
                value={draft.principalName}
                onChange={(e) => setDraft({ ...draft, principalName: e.target.value })}
                placeholder="Contoh: SUBAI, S.Pd."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="identity-principal-nip"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                NIP Kepala Sekolah
              </label>
              <input
                id="identity-principal-nip"
                type="text"
                value={draft.principalNip}
                onChange={(e) => setDraft({ ...draft, principalNip: e.target.value })}
                placeholder="Contoh: 196812071997031003"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={handleResetDefault}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset Default SMPN 1 Gondang
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraft(identity);
                  setEditing(false);
                }}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Simpan Identitas
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
};
