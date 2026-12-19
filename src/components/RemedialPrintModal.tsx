import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  Printer,
  X,
} from 'lucide-react';
import type {
  KatrolConfig,
  LjkTemplate,
  RemedialPlanReport,
  SchoolIdentity,
} from '../types/ljk';
import { DEFAULT_SCHOOL_IDENTITY } from '../data/seedData';
import { exportRemedialListToPdf } from '../utils/exporters';

interface RemedialPrintModalProps {
  open: boolean;
  onClose: () => void;
  plan: RemedialPlanReport;
  template: LjkTemplate;
  katrolConfig: KatrolConfig;
  schoolIdentity?: SchoolIdentity;
  activeClassFilter?: string;
}

export const RemedialPrintModal: React.FC<RemedialPrintModalProps> = ({
  open,
  onClose,
  plan,
  template,
  katrolConfig,
  schoolIdentity = DEFAULT_SCHOOL_IDENTITY,
  activeClassFilter = 'all',
}) => {
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    const cleanup = () => {
      document.body.classList.remove('printing-remedial-active');
      setPrinting(false);
    };
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      document.body.classList.remove('printing-remedial-active');
    };
  }, []);

  if (!open) return null;

  const formattedDate = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const handlePrintNow = () => {
    setPrinting(true);
    document.body.classList.add('printing-remedial-active');
    setTimeout(() => {
      window.print();
      setTimeout(() => {
        document.body.classList.remove('printing-remedial-active');
        setPrinting(false);
      }, 600);
    }, 80);
  };

  const handleDownloadPdf = () => {
    exportRemedialListToPdf({
      plan,
      template,
      katrolConfig,
      schoolIdentity,
    });
  };

  const renderOfficialDocument = (isPrintPortal: boolean) => (
    <div
      className={
        isPrintPortal
          ? 'bg-white text-slate-900 p-6 space-y-5 text-xs'
          : 'bg-white text-slate-900 space-y-5 text-xs'
      }
    >
      {/* Official Kop Sekolah */}
      <div className="border-b-2 border-slate-900 pb-3 text-center space-y-0.5">
        <div className="font-display text-sm font-extrabold tracking-wide uppercase text-slate-900">
          {schoolIdentity.schoolName}
        </div>
        <div className="font-display text-xs font-bold text-teal-800 uppercase">
          Daftar Siswa Perlu Remedial &amp; Materi Soal yang Harus Dipelajari
        </div>
        <div className="text-[11px] text-slate-600">
          {template.name} · Mapel: {template.subject || schoolIdentity.subject} · Kelas:{' '}
          {activeClassFilter !== 'all' ? activeClassFilter : template.className} · KKM:{' '}
          <strong className="text-slate-900">{plan.passingScore}</strong> · Tanggal: {template.examDate}
        </div>
      </div>

      {/* Summary Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="text-[10px] font-semibold uppercase text-slate-500">Peserta Dievaluasi</div>
          <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
            {plan.totalStudents} siswa
          </div>
        </div>
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2">
          <div className="text-[10px] font-semibold uppercase text-red-700">Siswa Perlu Remedial</div>
          <div className="font-mono text-base font-bold text-red-700 tabular-nums">
            {plan.remedialCount} siswa
          </div>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
          <div className="text-[10px] font-semibold uppercase text-amber-800">Topik Prioritas Diulang</div>
          <div className="font-mono text-base font-bold text-amber-900 tabular-nums">
            {plan.topicNeeds.length} materi
          </div>
        </div>
      </div>

      {/* Table A: Remedial Students & Specific Study Materials */}
      <div className="space-y-2">
        <h3 className="font-display text-xs font-bold uppercase tracking-wide text-slate-800 flex items-center gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5 text-red-600 shrink-0" aria-hidden="true" />
          A. Daftar Siswa Remedial &amp; Materi Wajib Dipelajari
        </h3>

        {plan.students.length === 0 ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-2 text-emerald-800 font-medium">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>
              Semua siswa pada tampilan ini telah mencapai atau melampaui batas KKM ({plan.passingScore}). Tidak ada siswa yang perlu mengikuti remedial.
            </span>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-300">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead>
                <tr className="bg-red-800 text-white font-semibold">
                  <th className="border-b border-red-900 px-2 py-2 text-center w-8">No</th>
                  <th className="border-b border-red-900 px-2 py-2 text-center w-12">Absen</th>
                  <th className="border-b border-red-900 px-2 py-2 w-20">NIS</th>
                  <th className="border-b border-red-900 px-2 py-2">Nama Siswa</th>
                  <th className="border-b border-red-900 px-2 py-2 text-center w-14">Kelas</th>
                  <th className="border-b border-red-900 px-2 py-2 text-right w-14">Nilai</th>
                  <th className="border-b border-red-900 px-2 py-2 text-right w-14">Kurang</th>
                  <th className="border-b border-red-900 px-2 py-2 w-32">No. Soal Salah/Kosong</th>
                  <th className="border-b border-red-900 px-2 py-2">Materi Soal yang Harus Dipelajari</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {plan.students.map((entry, idx) => {
                  const missed = [...entry.wrongNumbers, ...entry.blankNumbers];
                  return (
                    <tr key={entry.student.id} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                      <td className="px-2 py-2 text-center font-mono tabular-nums">{idx + 1}</td>
                      <td className="px-2 py-2 text-center font-mono tabular-nums">
                        {entry.student.attendanceNumber || '-'}
                      </td>
                      <td className="px-2 py-2 font-mono tabular-nums">{entry.student.studentId}</td>
                      <td className="px-2 py-2 font-semibold text-slate-900">
                        {entry.student.studentName}
                      </td>
                      <td className="px-2 py-2 text-center">{entry.student.className}</td>
                      <td className="px-2 py-2 text-right font-mono font-bold text-red-700 tabular-nums">
                        {entry.student.finalScore}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-red-600 tabular-nums">
                        -{entry.scoreGap}
                      </td>
                      <td className="px-2 py-2 font-mono text-[10px] text-slate-700">
                        {entry.hasPerQuestionData
                          ? missed.length > 0
                            ? missed.map((n) => `#${n}`).join(', ')
                            : '—'
                          : 'Skor impor CSV'}
                      </td>
                      <td className="px-2 py-2 text-slate-800">
                        <ul className="space-y-0.5 list-disc list-inside">
                          {entry.studyMaterials.map((mat, mIdx) => (
                            <li key={mIdx}>{mat}</li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Table B: Topic Needs from Item Analysis */}
      {plan.topicNeeds.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-display text-xs font-bold uppercase tracking-wide text-slate-800 flex items-center gap-1.5">
            <BookOpen className="h-3.5 w-3.5 text-teal-700 shrink-0" aria-hidden="true" />
            B. Ringkasan Materi Soal Prioritas Remedial (Berdasarkan Analisis Butir Soal)
          </h3>
          <div className="overflow-x-auto rounded-lg border border-slate-300">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead>
                <tr className="bg-teal-800 text-white font-semibold">
                  <th className="border-b border-teal-900 px-2 py-2 text-center w-8">No</th>
                  <th className="border-b border-teal-900 px-2 py-2">Topik / Materi Soal</th>
                  <th className="border-b border-teal-900 px-2 py-2 text-center w-20">Nomor Soal</th>
                  <th className="border-b border-teal-900 px-2 py-2 text-center w-28">Ketuntasan Kelas</th>
                  <th className="border-b border-teal-900 px-2 py-2 w-28">Butir Sukar / Revisi</th>
                  <th className="border-b border-teal-900 px-2 py-2">Fokus Pembelajaran Ulang</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {plan.topicNeeds.map((tp, idx) => (
                  <tr key={tp.topic} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                    <td className="px-2 py-2 text-center font-mono tabular-nums">{idx + 1}</td>
                    <td className="px-2 py-2 font-semibold text-slate-900">{tp.topic}</td>
                    <td className="px-2 py-2 text-center font-mono text-[10px]">
                      {tp.questionNumbers.map((n) => `#${n}`).join(', ')}
                    </td>
                    <td className="px-2 py-2 text-center font-mono tabular-nums">
                      <span
                        className={`font-semibold ${
                          tp.masteryStatus === 'Tuntas'
                            ? 'text-emerald-700'
                            : tp.masteryStatus === 'Perlu Penguatan'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }`}
                      >
                        {tp.classAccuracy}% · {tp.masteryStatus}
                      </span>
                    </td>
                    <td className="px-2 py-2 font-mono text-[10px] text-slate-700">
                      {tp.difficultItems.length > 0
                        ? tp.difficultItems.map((n) => `#${n}`).join(', ')
                        : '—'}
                    </td>
                    <td className="px-2 py-2 text-slate-700">{tp.recommendedFocus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Official Teacher & Principal Signatures */}
      <div className="grid grid-cols-2 gap-8 pt-6 text-center text-[11px] text-slate-900">
        <div>
          <div>Mengetahui,</div>
          <div className="font-bold">Kepala {schoolIdentity.schoolName}</div>
          <div className="h-14" />
          <div className="font-bold underline">{schoolIdentity.principalName}</div>
          <div>NIP. {schoolIdentity.principalNip}</div>
        </div>
        <div>
          <div>Dicetak tanggal {formattedDate}</div>
          <div className="font-bold">
            Guru Mata Pelajaran ({schoolIdentity.subject || template.subject})
          </div>
          <div className="h-14" />
          <div className="font-bold underline">{schoolIdentity.teacherName}</div>
          <div>NIP. {schoolIdentity.teacherNip}</div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
        <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs" onClick={onClose} />
        <div
          role="dialog"
          aria-labelledby="remedial-modal-title"
          className="relative z-10 flex max-h-[90vh] w-full max-w-5xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-100 text-red-700">
                <Printer className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 id="remedial-modal-title" className="font-display text-base font-bold text-slate-900">
                  Cetak Otomatis Daftar Siswa Remedial &amp; Materi Belajar
                </h2>
                <p className="text-xs text-slate-600">
                  Ditarik otomatis dari nilai di bawah KKM ({plan.passingScore}) dan analisis butir soal per topik.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Unduh PDF Remedial
              </button>
              <button
                type="button"
                disabled={printing}
                onClick={handlePrintNow}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                {printing ? 'Menyiapkan Cetak...' : 'Cetak Daftar Remedial'}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup pratinjau cetak remedial"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="overflow-y-auto p-6">{renderOfficialDocument(false)}</div>
        </div>
      </div>

      {/* Dedicated clean print portal rendered directly in body */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className="remedial-print-root">{renderOfficialDocument(true)}</div>,
          document.body
        )}
    </>
  );
};
