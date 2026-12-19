import React, { useState, useEffect } from 'react';
import { MessageSquareText, X, CheckCircle2, Save } from 'lucide-react';
import type { GradedSubmission } from '../types/ljk';

interface TeacherNotesModalProps {
  open: boolean;
  onClose: () => void;
  submission: GradedSubmission | null;
  onSaveNotes: (id: string, notes: string) => void;
}

export const TeacherNotesModal: React.FC<TeacherNotesModalProps> = ({
  open,
  onClose,
  submission,
  onSaveNotes,
}) => {
  const [notes, setNotes] = useState('');
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    if (submission) {
      setNotes(submission.notes || '');
      setSavedToast(false);
    }
  }, [submission]);

  if (!open || !submission) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveNotes(submission.id, notes.trim());
    setSavedToast(true);
    setTimeout(() => {
      setSavedToast(false);
      onClose();
    }, 1000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs" onClick={onClose} />
      <div
        role="dialog"
        aria-labelledby="notes-modal-title"
        className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
              <MessageSquareText className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="notes-modal-title" className="font-display text-base font-bold text-slate-900">
                Catatan Guru & Umpan Balik Kualitatif
              </h2>
              <p className="text-xs text-slate-600">
                Siswa: <span className="font-semibold text-slate-800">{submission.studentName}</span> (Absen {submission.attendanceNumber || '—'})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1 text-slate-600">
            <div>Nilai Akhir: <strong className="text-slate-900">{submission.finalScore}</strong> (Predikat {submission.predicate})</div>
            <div>Status: <strong className={submission.passedFinal ? 'text-emerald-700' : 'text-red-700'}>{submission.passedFinal ? 'Tuntas KKM' : 'Remedial'}</strong></div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="student-notes" className="block text-xs font-medium text-slate-700">
              Catatan Khusus / Umpan Balik Performa Ujian:
            </label>
            <textarea
              id="student-notes"
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Tuliskan catatan kemajuan belajar, kelemahan topik, atau rekomendasi pengayaan/remedial..."
              className="w-full rounded-xl border border-slate-200 p-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </div>

          {savedToast && (
            <div className="flex items-center gap-2 rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-800 font-medium">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>Catatan guru berhasil disimpan!</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800 shadow-sm"
            >
              <Save className="h-4 w-4" />
              Simpan Catatan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
