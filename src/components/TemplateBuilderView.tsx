import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, FileDown, Plus, Printer, Trash2 } from 'lucide-react';
import type { LjkTemplate, OptionLetter, QuestionKeyItem } from '../types/ljk';
import { OPTION_LETTERS, suggestRecommendedColumns } from '../utils/scoring';
import { renderLjkSheetToCanvas } from '../utils/omrEngine';
import { exportTemplateToPdf } from '../utils/exporters';
import {
  PAPER_SIZES,
  buildPrintableLjkSvg,
  type PaperSize,
  type PrintMode,
} from '../utils/printLjk';
import { HelpTooltip } from './HelpTooltip';

export const KEMENDIKDASMEN_SUBJECTS = [
  'Pendidikan Agama dan Budi Pekerti',
  'Pendidikan Pancasila dan Kewarganegaraan (PPKn)',
  'Bahasa Indonesia',
  'Matematika (Umum / Wajib)',
  'Matematika Tingkat Lanjut',
  'Bahasa Inggris',
  'Ilmu Pengetahuan Alam dan Sosial (IPAS)',
  'Ilmu Pengetahuan Alam (IPA)',
  'Ilmu Pengetahuan Sosial (IPS)',
  'Fisika',
  'Kimia',
  'Biologi',
  'Sejarah',
  'Geografi',
  'Ekonomi',
  'Sosiologi',
  'Seni Budaya',
  'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)',
  'Informatika',
  'Prakarya dan Kewirausahaan',
  'Mulok / Bahasa Daerah',
];

interface TemplateBuilderViewProps {
  templates: LjkTemplate[];
  activeTemplate: LjkTemplate;
  onSelectTemplate: (id: string) => void;
  onSaveTemplate: (template: LjkTemplate) => void;
  onCreateTemplate: (template: LjkTemplate) => void;
  onDeleteTemplate: (id: string) => void;
}

export const TemplateBuilderView: React.FC<TemplateBuilderViewProps> = ({
  templates,
  activeTemplate,
  onSelectTemplate,
  onSaveTemplate,
  onCreateTemplate,
  onDeleteTemplate,
}) => {
  const [draft, setDraft] = useState<LjkTemplate>(activeTemplate);
  const [bulkTopic, setBulkTopic] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [paperSize, setPaperSize] = useState<PaperSize>('A4');
  const [printMode, setPrintMode] = useState<PrintMode>('blank');
  const [printCopies, setPrintCopies] = useState<number>(1);
  const [printNotice, setPrintNotice] = useState<string | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setDraft(activeTemplate);
    setDeleteConfirm(false);
    setSavedToast(null);
  }, [activeTemplate]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    canvas.width = 760;
    canvas.height = 1075;
    renderLjkSheetToCanvas(canvas, draft, {
      filledAnswers:
        printMode === 'answer_key' ? draft.questions.map((q) => q.correctOption) : undefined,
      studentName: printMode === 'answer_key' ? 'KUNCI JAWABAN GURU' : undefined,
      studentId: printMode === 'answer_key' ? 'MASTER' : undefined,
    });
  }, [draft, printMode]);

  const updateQuestionCount = (nextCount: number) => {
    const clamped = Math.max(5, Math.min(100, nextCount));
    const current = draft.questions;
    const nextQuestions: QuestionKeyItem[] = Array.from({ length: clamped }, (_, i) => {
      if (current[i]) return { ...current[i], number: i + 1 };
      return {
        number: i + 1,
        correctOption: 'A',
        topic: current[current.length - 1]?.topic || 'Materi Umum',
        weight: 1,
      };
    });
    setDraft((prev) => ({
      ...prev,
      questionCount: clamped,
      columns: suggestRecommendedColumns(clamped),
      questions: nextQuestions,
    }));
  };

  const updateOptionCount = (optCount: 4 | 5) => {
    const allowed = OPTION_LETTERS.slice(0, optCount);
    setDraft((prev) => ({
      ...prev,
      optionCount: optCount,
      questions: prev.questions.map((q) => ({
        ...q,
        correctOption: allowed.includes(q.correctOption) ? q.correctOption : 'A',
      })),
    }));
  };

  const updateQuestionItem = (index: number, patch: Partial<QuestionKeyItem>) => {
    setDraft((prev) => {
      const next = [...prev.questions];
      next[index] = { ...next[index], ...patch };
      return { ...prev, questions: next };
    });
  };

  const handleApplyBulkTopic = () => {
    if (!bulkTopic.trim()) return;
    setDraft((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => ({ ...q, topic: bulkTopic.trim() })),
    }));
  };

  const handleRandomizeDemoKeys = () => {
    const opts = OPTION_LETTERS.slice(0, draft.optionCount);
    setDraft((prev) => ({
      ...prev,
      questions: prev.questions.map((q, idx) => ({
        ...q,
        correctOption: opts[(idx * 3 + 1) % opts.length],
      })),
    }));
  };

  const handleSaveChanges = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) return;
    onSaveTemplate({
      ...draft,
      name: draft.name.trim(),
      subject: draft.subject.trim() || 'Mata Pelajaran',
      updatedAt: new Date().toISOString(),
    });
    setSavedToast('Perubahan template & kunci jawaban tersimpan.');
    setTimeout(() => setSavedToast(null), 3000);
  };

  const handleCreateNew = () => {
    const now = new Date().toISOString();
    const count = 20;
    const newTpl: LjkTemplate = {
      id: `tpl-${Date.now()}`,
      name: `Ujian Kustom Baru ${templates.length + 1}`,
      subject: 'Mata Pelajaran',
      className: 'Kelas X',
      examDate: now.slice(0, 10),
      packageCode: 'A',
      questionCount: count,
      optionCount: 4,
      columns: 2,
      passingScore: 75,
      wrongPenalty: 0,
      questions: Array.from({ length: count }, (_, i) => ({
        number: i + 1,
        correctOption: OPTION_LETTERS[i % 4],
        topic: `Kompetensi Dasar ${Math.floor(i / 5) + 1}`,
        weight: 1,
      })),
      createdAt: now,
      updatedAt: now,
    };
    onCreateTemplate(newTpl);
  };

  const handleDuplicate = () => {
    const now = new Date().toISOString();
    const copy: LjkTemplate = {
      ...draft,
      id: `tpl-${Date.now()}`,
      name: `${draft.name} (Salinan)`,
      packageCode: draft.packageCode === 'A' ? 'B' : 'A',
      createdAt: now,
      updatedAt: now,
    };
    onCreateTemplate(copy);
  };

  const printableSvg = useMemo(
    () => buildPrintableLjkSvg(draft, { paperSize, mode: printMode }),
    [draft, paperSize, printMode]
  );

  const handlePrintSheet = () => {
    const dims = PAPER_SIZES[paperSize];
    const styleId = 'ljk-dynamic-page-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@page { size: ${dims.widthMm}mm ${dims.heightMm}mm; margin: 0; }`;

    document.body.classList.add('printing-ljk-active');
    setPrintNotice(
      `Menyiapkan cetak ${printCopies} lembar (${PAPER_SIZES[paperSize].label}, ${
        printMode === 'answer_key' ? 'Kunci Jawaban' : 'Lembar Siswa'
      })...`
    );

    const cleanup = () => {
      document.body.classList.remove('printing-ljk-active');
      window.removeEventListener('afterprint', cleanup);
      setTimeout(() => setPrintNotice(null), 3500);
    };
    window.addEventListener('afterprint', cleanup);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.print();
        // Fallback cleanup in case browser does not fire afterprint (e.g. headless/canceled)
        setTimeout(cleanup, 1200);
      });
    });
  };

  const activeOptions: OptionLetter[] = OPTION_LETTERS.slice(0, draft.optionCount);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Template Lembar Jawaban Kustom
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Atur jumlah soal (5–100), opsi jawaban, tata letak kolom, KKM, topik KD, dan kunci jawaban.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCreateNew}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Template Baru
          </button>
          <button
            type="button"
            onClick={handleDuplicate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            Duplikat
          </button>
          {templates.length > 1 && !deleteConfirm && (
            <button
              type="button"
              onClick={() => setDeleteConfirm(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Hapus
            </button>
          )}
          {deleteConfirm && (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-2.5 py-1.5 text-xs">
              <span className="text-red-800 font-medium">Yakin hapus?</span>
              <button
                type="button"
                onClick={() => {
                  onDeleteTemplate(draft.id);
                  setDeleteConfirm(false);
                }}
                className="font-semibold text-red-700 underline"
              >
                Ya, Hapus
              </button>
              <button
                type="button"
                onClick={() => setDeleteConfirm(false)}
                className="text-slate-600 underline"
              >
                Batal
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Template Switcher Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-4">
        <span className="text-xs font-medium text-slate-500 mr-1">Pilih Template:</span>
        {templates.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onSelectTemplate(t.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              t.id === activeTemplate.id
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.name} ({t.questionCount} soal)
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Form & Answer Key Editor */}
        <form
          onSubmit={handleSaveChanges}
          className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 space-y-5"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="tpl-name" className="block text-xs font-medium text-slate-700 mb-1">
                Nama Ujian / Template LJK
              </label>
              <input
                id="tpl-name"
                type="text"
                required
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>



            <div>
              <label htmlFor="tpl-subject" className="block text-xs font-medium text-slate-700 mb-1">
                Mata Pelajaran (Kemendikdasmen)
              </label>
              <select
                id="tpl-subject"
                value={KEMENDIKDASMEN_SUBJECTS.includes(draft.subject) ? draft.subject : 'CUSTOM'}
                onChange={(e) => {
                  if (e.target.value !== 'CUSTOM') {
                    setDraft({ ...draft, subject: e.target.value });
                  }
                }}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none mb-1.5 bg-white"
              >
                {KEMENDIKDASMEN_SUBJECTS.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
                <option value="CUSTOM">Lainnya (Ketik Manual)...</option>
              </select>
              {!KEMENDIKDASMEN_SUBJECTS.includes(draft.subject) && (
                <input
                  type="text"
                  placeholder="Ketik mata pelajaran kustom..."
                  value={draft.subject}
                  onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              )}
            </div>

            <div>
              <label htmlFor="tpl-class" className="block text-xs font-medium text-slate-700 mb-1">
                Kelas / Rombel
              </label>
              <input
                id="tpl-class"
                type="text"
                value={draft.className}
                onChange={(e) => setDraft({ ...draft, className: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="tpl-date" className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Pelaksanaan
              </label>
              <input
                id="tpl-date"
                type="date"
                value={draft.examDate}
                onChange={(e) => setDraft({ ...draft, examDate: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="tpl-pkg" className="block text-xs font-medium text-slate-700 mb-1">
                  Kode Paket
                </label>
                <input
                  id="tpl-pkg"
                  type="text"
                  maxLength={6}
                  value={draft.packageCode}
                  onChange={(e) => setDraft({ ...draft, packageCode: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="tpl-kkm" className="block text-xs font-medium text-slate-700 mb-1">
                  KKM (0–100)
                </label>
                <input
                  id="tpl-kkm"
                  type="number"
                  min={0}
                  max={100}
                  value={draft.passingScore}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      passingScore: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Bubble grid geometry settings */}
          <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
            <div>
              <label htmlFor="tpl-qcount" className="block text-xs font-medium text-slate-700 mb-1">
                Jumlah Soal: <span className="font-mono font-bold">{draft.questionCount}</span>
              </label>
              <input
                id="tpl-qcount"
                type="range"
                min={5}
                max={100}
                step={5}
                value={draft.questionCount}
                onChange={(e) => updateQuestionCount(Number(e.target.value))}
                className="w-full accent-teal-700"
              />
              <div className="flex justify-between text-[11px] text-slate-500 font-mono mt-0.5">
                <span>5</span>
                <span>50</span>
                <span>100</span>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                Jumlah Pilihan
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => updateOptionCount(4)}
                  className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                    draft.optionCount === 4
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  4 Opsi (A–D)
                </button>
                <button
                  type="button"
                  onClick={() => updateOptionCount(5)}
                  className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                    draft.optionCount === 5
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  5 Opsi (A–E)
                </button>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                Kolom Lembar LJK
              </span>
              <div className="grid grid-cols-4 gap-1">
                {([1, 2, 3, 4] as const).map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setDraft({ ...draft, columns: col })}
                    className={`rounded-lg py-1.5 text-xs font-mono font-semibold transition-colors ${
                      draft.columns === col
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {col}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Answer key & Topic editor */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-slate-900">
                Kunci Jawaban & Topik / KD per Soal
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={bulkTopic}
                  onChange={(e) => setBulkTopic(e.target.value)}
                  placeholder="Isi topik semua soal..."
                  aria-label="Isi topik massal"
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-900"
                />
                <button
                  type="button"
                  onClick={handleApplyBulkTopic}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  Terapkan Topik
                </button>
                <button
                  type="button"
                  onClick={handleRandomizeDemoKeys}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  Pola Kunci Cepat
                </button>
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {draft.questions.map((q, idx) => (
                <div
                  key={q.number}
                  className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs hover:bg-slate-50"
                >
                  <span className="font-mono font-bold text-slate-600 w-7 tabular-nums">
                    {String(q.number).padStart(2, '0')}
                  </span>
                  <div className="flex items-center gap-1">
                    {activeOptions.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => updateQuestionItem(idx, { correctOption: opt })}
                        aria-label={`Kunci soal ${q.number} huruf ${opt}`}
                        className={`h-6 w-6 rounded font-mono text-[11px] font-semibold transition-colors ${
                          q.correctOption === opt
                            ? 'bg-teal-700 text-white'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={q.topic}
                    onChange={(e) => updateQuestionItem(idx, { topic: e.target.value })}
                    aria-label={`Topik soal ${q.number}`}
                    placeholder="Topik / KD"
                    className="flex-1 min-w-[140px] rounded border border-slate-200 px-2 py-1 text-xs text-slate-800 focus:border-teal-600 focus:outline-none"
                  />
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] text-slate-500">Bobot</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={q.weight}
                      onChange={(e) =>
                        updateQuestionItem(idx, {
                          weight: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      aria-label={`Bobot soal ${q.number}`}
                      className="w-12 rounded border border-slate-200 px-1.5 py-1 text-xs font-mono tabular-nums text-center text-slate-900"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {savedToast ? (
              <span className="text-xs font-medium text-emerald-700">{savedToast}</span>
            ) : (
              <span className="text-xs text-slate-500">
                Simpan perubahan agar kunci jawaban & layout aktif di scanner.
              </span>
            )}
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              Simpan Template & Kunci
            </button>
          </div>
        </form>

        {/* Right: Live Printable Sheet Preview & Direct Physical Print Controls */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Pratinjau & Cetak LJK ke Printer
                </h2>
                <HelpTooltip
                  title="Penanda Sudut & Pencetakan LJK"
                  content="Pastikan saat mencetak ke printer fisik (A4/F4/Letter), opsi skala kertas disetel ke 100% (Actual Size) agar 4 kotak hitam sudut tidak terpotong."
                  align="right"
                />
              </div>
              <p className="text-xs text-slate-500">
                Format vektor tajam dengan 4 penanda sudut untuk kalibrasi kamera otomatis.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrintSheet}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Cetak ke Printer
              </button>
              <button
                type="button"
                onClick={() => exportTemplateToPdf(draft)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                Unduh PDF
              </button>
            </div>
          </div>

          {/* Direct Printer Settings Deck */}
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-3">
            <div>
              <label htmlFor="print-paper-size" className="block text-[11px] font-medium text-slate-600 mb-1">
                Ukuran Kertas
              </label>
              <select
                id="print-paper-size"
                value={paperSize}
                onChange={(e) => setPaperSize(e.target.value as PaperSize)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
              >
                {(Object.keys(PAPER_SIZES) as PaperSize[]).map((sz) => (
                  <option key={sz} value={sz}>
                    {PAPER_SIZES[sz].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="print-mode" className="block text-[11px] font-medium text-slate-600 mb-1">
                Jenis Cetakan
              </label>
              <select
                id="print-mode"
                value={printMode}
                onChange={(e) => setPrintMode(e.target.value as PrintMode)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
              >
                <option value="blank">Lembar Siswa</option>
                <option value="answer_key">Kunci Guru</option>
              </select>
            </div>

            <div>
              <label htmlFor="print-copies" className="block text-[11px] font-medium text-slate-600 mb-1">
                Jumlah Salinan
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="print-copies"
                  type="number"
                  min={1}
                  max={50}
                  value={printCopies}
                  onChange={(e) =>
                    setPrintCopies(Math.max(1, Math.min(50, Number(e.target.value) || 1)))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900"
                />
                <span className="text-[11px] text-slate-500 whitespace-nowrap">lbr</span>
              </div>
            </div>
          </div>

          {printNotice && (
            <div
              role="status"
              className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-800"
            >
              {printNotice}
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-slate-100 p-3 flex justify-center">
            <canvas
              ref={previewCanvasRef}
              data-testid="template-preview-canvas"
              className="w-full max-w-[440px] h-auto rounded border border-slate-200 bg-white shadow-xs"
            />
          </div>
        </div>
      </div>

      {/* Hidden Vector Print Portal rendered directly into document.body for crisp physical printer output */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className="ljk-print-root" data-testid="ljk-print-root" aria-hidden="true">
            {Array.from({ length: printCopies }, (_, copyIdx) => (
              <div
                key={copyIdx}
                className="ljk-print-page"
                dangerouslySetInnerHTML={{ __html: printableSvg }}
              />
            ))}
          </div>,
          document.body
        )}
    </div>
  );
};
