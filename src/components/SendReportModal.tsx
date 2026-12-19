import React, { useState } from 'react';
import { Mail, MessageSquare, Send, CheckCircle2, Copy, X, Users, AlertCircle } from 'lucide-react';
import type {
  GradedSubmission,
  KatrolConfig,
  LearningSummary,
  LjkTemplate,
  SchoolIdentity,
} from '../types/ljk';
import { DEFAULT_SCHOOL_IDENTITY } from '../data/seedData';

interface SendReportModalProps {
  open: boolean;
  onClose: () => void;
  graded: GradedSubmission[];
  template: LjkTemplate;
  katrolConfig: KatrolConfig;
  summary: LearningSummary;
  schoolIdentity?: SchoolIdentity;
}

export const SendReportModal: React.FC<SendReportModalProps> = ({
  open,
  onClose,
  graded,
  template,
  katrolConfig,
  summary,
  schoolIdentity = DEFAULT_SCHOOL_IDENTITY,
}) => {
  const [selectedStudentId, setSelectedStudentId] = useState<string>(graded[0]?.id || '');
  const [channel, setChannel] = useState<'whatsapp' | 'email'>('whatsapp');
  const [copiedStatus, setCopiedStatus] = useState<string | null>(null);

  if (!open) return null;

  const currentStudent = graded.find((s) => s.id === selectedStudentId) || graded[0];

  const generateStudentMessage = (s: GradedSubmission) => {
    return `*LAPORAN HASIL PENILAIAN SISWA*
Sekolah: ${schoolIdentity.schoolName}
Mata Pelajaran: ${template.subject || schoolIdentity.subject}
Guru: ${schoolIdentity.teacherName} (NIP. ${schoolIdentity.teacherNip})
Ujian: ${template.name}
Kelas: ${template.className}
Tanggal: ${template.examDate}

----------------------------------------
Nama: *${s.studentName}*
NIS: ${s.studentId} ${s.attendanceNumber ? `| No. Absen: ${s.attendanceNumber}` : ''}
----------------------------------------
• Jawaban Benar: ${s.correctCount} dari ${template.questionCount} soal
• Skor Mentah (Asli): ${s.rawScore}
• Nilai Akhir (Katrol): *${s.finalScore}*
• Predikat: *${s.predicate}*
• Status Kelulusan: *${s.passedFinal ? 'TUNTAS (Lulus KKM)' : 'REMEDIAL (Perlu Penguatan)'}*
----------------------------------------
Ketuntasan Kelas: ${summary.finalPassRate}% (${summary.finalPassCount} tuntas dari ${summary.totalStudents} siswa). Rata-rata kelas: ${summary.finalMean}.

*${schoolIdentity.schoolName} — KoreksiLJK*`;
  };

  const generateClassBroadcastMessage = () => {
    return `*REKAPITULASI NILAI KELAS - ${template.name.toUpperCase()}*
Sekolah: ${schoolIdentity.schoolName}
Mata Pelajaran: ${template.subject || schoolIdentity.subject}
Guru: ${schoolIdentity.teacherName} (NIP. ${schoolIdentity.teacherNip})
Kelas: ${template.className}
KKM: ${template.passingScore} | Total Peserta: ${summary.totalStudents} siswa
Rata-rata Akhir Kelas: ${summary.finalMean} (Tuntas: ${summary.finalPassRate}%)

RINGKASAN NILAI SISWA:
${graded
  .map(
    (s, idx) =>
      `${idx + 1}. ${s.studentName} (Absen ${s.attendanceNumber || '-'}) - Nilai Akhir: *${s.finalScore}* (${s.passedFinal ? 'Tuntas' : 'Remedial'})`
  )
  .join('\n')}

*${schoolIdentity.schoolName} — KoreksiLJK*`;
  };

  const handleCopyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedStatus(label);
    setTimeout(() => setCopiedStatus(null), 2500);
  };

  const handleSendWhatsApp = (text: string) => {
    const encoded = encodeURIComponent(text);
    window.open(`https://wa.me/?text=${encoded}`, '_blank');
  };

  const handleSendEmail = (s: GradedSubmission, text: string) => {
    const subject = encodeURIComponent(`Laporan Hasil Penilaian ${template.subject} - ${s.studentName}`);
    const body = encodeURIComponent(text);
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div className="relative w-full max-w-3xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-teal-700 p-2 text-white">
              <Send className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900">
                Kirim Laporan Hasil Nilai (WhatsApp & Email)
              </h3>
              <p className="text-xs text-slate-600">
                Kirimkan ringkasan penilaian siswa ke orang tua atau siswa secara instan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {graded.length === 0 ? (
            <div className="py-12 text-center">
              <AlertCircle className="mx-auto h-10 w-10 text-amber-500 mb-2" />
              <p className="text-sm font-medium text-slate-700">Belum ada data nilai siswa untuk dikirim.</p>
            </div>
          ) : (
            <>
              {/* Channel Selector */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setChannel('whatsapp')}
                  className={`flex items-center justify-center gap-2.5 rounded-xl border p-3.5 text-xs font-semibold transition-all ${
                    channel === 'whatsapp'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/20'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <MessageSquare className="h-4 w-4 text-emerald-600" />
                  <span>Kirim via WhatsApp</span>
                </button>

                <button
                  type="button"
                  onClick={() => setChannel('email')}
                  className={`flex items-center justify-center gap-2.5 rounded-xl border p-3.5 text-xs font-semibold transition-all ${
                    channel === 'email'
                      ? 'border-sky-600 bg-sky-50 text-sky-900 ring-2 ring-sky-500/20'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Mail className="h-4 w-4 text-sky-600" />
                  <span>Kirim via Email</span>
                </button>
              </div>

              {/* Recipient / Student Selector */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  Pilih Siswa / Penerima Laporan:
                </label>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 bg-white focus:border-teal-600 focus:outline-none"
                >
                  {graded.map((s) => (
                    <option key={s.id} value={s.id}>
                      Absen {s.attendanceNumber || '-'}: {s.studentName} (NIS: {s.studentId}) — Nilai Akhir: {s.finalScore} [{s.passedFinal ? 'Tuntas' : 'Remedial'}]
                    </option>
                  ))}
                </select>
              </div>

              {/* Message Preview Box */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">
                    Pratinjau Pesan Terformat:
                  </label>
                  {copiedStatus && (
                    <span className="flex items-center gap-1 text-xs text-emerald-600 font-medium animate-pulse">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {copiedStatus}
                    </span>
                  )}
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-800 whitespace-pre-wrap max-h-56 overflow-y-auto leading-relaxed">
                  {currentStudent ? generateStudentMessage(currentStudent) : ''}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => handleCopyText(generateClassBroadcastMessage(), 'Rekap Kelas Disalin!')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Users className="h-4 w-4 text-slate-600" />
                  <span>Salin Rekap Seluruh Kelas</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(
                        currentStudent ? generateStudentMessage(currentStudent) : '',
                        'Pesan Siswa Disalin!'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-4 w-4 text-slate-600" />
                    <span>Salin Pesan</span>
                  </button>

                  {channel === 'whatsapp' ? (
                    <button
                      type="button"
                      onClick={() =>
                        handleSendWhatsApp(currentStudent ? generateStudentMessage(currentStudent) : '')
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 shadow-sm"
                    >
                      <MessageSquare className="h-4 w-4" />
                      <span>Kirim WhatsApp</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        handleSendEmail(
                          currentStudent,
                          currentStudent ? generateStudentMessage(currentStudent) : ''
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-sky-700 shadow-sm"
                    >
                      <Mail className="h-4 w-4" />
                      <span>Kirim Email</span>
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
