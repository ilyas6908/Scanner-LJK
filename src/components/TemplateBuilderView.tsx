import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Copy, FileDown, Grid, List, Plus, Printer, SlidersHorizontal, Sparkles, Trash2 } from 'lucide-react';
import type {
  LjkLayoutPreset,
  LjkTemplate,
  OptionLetter,
  PgComplexScoringMode,
  QuestionKeyItem,
  QuestionType,
  QuestionTypeScoringRule,
  ScoringScaleMode,
} from '../types/ljk';
import {
  ALL_QUESTION_TYPES,
  OPTION_LETTERS,
  computeTemplateMaxPointsSummary,
  createDefaultScoringConfig,
  getEffectiveQuestionScoringRule,
  getOptionDisplayLabel,
  getQuestionCorrectOptions,
  getQuestionDisplayLabel,
  getQuestionTypeLabel,
  resolveQuestionType,
  suggestRecommendedColumns,
} from '../utils/scoring';
import { createAsasPhotoTemplatePreset } from '../data/seedData';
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
  onOpenPhotoTemplateWizard: () => void;
}

export const TemplateBuilderView: React.FC<TemplateBuilderViewProps> = ({
  templates,
  activeTemplate,
  onSelectTemplate,
  onSaveTemplate,
  onCreateTemplate,
  onDeleteTemplate,
  onOpenPhotoTemplateWizard,
}) => {
  const [draft, setDraft] = useState<LjkTemplate>(activeTemplate);
  const [bulkTopic, setBulkTopic] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [paperSize, setPaperSize] = useState<PaperSize>('A4');
  const [printMode, setPrintMode] = useState<PrintMode>('blank');
  const [printCopies, setPrintCopies] = useState<number>(1);
  const [printNotice, setPrintNotice] = useState<string | null>(null);
  const [showAllScoringTypes, setShowAllScoringTypes] = useState<boolean>(false);
  const [keyEditorMode, setKeyEditorMode] = useState<'ljk' | 'list'>(
    activeTemplate.layoutPreset === 'mojokerto_asas' ||
      activeTemplate.layoutPreset === 'custom_photo'
      ? 'ljk'
      : 'list'
  );
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setDraft(activeTemplate);
    setDeleteConfirm(false);
    setSavedToast(null);
    setKeyEditorMode(
      activeTemplate.layoutPreset === 'mojokerto_asas' ||
        activeTemplate.layoutPreset === 'custom_photo'
        ? 'ljk'
        : 'list'
    );
  }, [activeTemplate]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    canvas.width = 760;
    canvas.height = 1075;
    renderLjkSheetToCanvas(canvas, draft, {
      filledAnswers:
        printMode === 'answer_key'
          ? draft.questions.map((q) =>
              q.allowMultipleAnswers ? getQuestionCorrectOptions(q) : q.correctOption
            )
          : undefined,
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
      questions: prev.questions.map((q) => {
        const filtered = getQuestionCorrectOptions(q).filter((o) => allowed.includes(o));
        const nextOpts = filtered.length > 0 ? filtered : (['A'] as OptionLetter[]);
        return {
          ...q,
          correctOption: nextOpts[0],
          correctOptions: nextOpts,
        };
      }),
    }));
  };

  const updateQuestionItem = (index: number, patch: Partial<QuestionKeyItem>) => {
    setDraft((prev) => {
      const next = [...prev.questions];
      next[index] = { ...next[index], ...patch };
      return { ...prev, questions: next };
    });
  };

  const toggleQuestionCorrectOption = (index: number, opt: OptionLetter) => {
    setDraft((prev) => {
      const next = [...prev.questions];
      const q = next[index];
      if (!q) return prev;
      if (q.allowMultipleAnswers) {
        const current = getQuestionCorrectOptions(q);
        let updated: OptionLetter[];
        if (current.includes(opt)) {
          updated = current.length > 1 ? current.filter((o) => o !== opt) : current;
        } else {
          updated = OPTION_LETTERS.filter((o) => current.includes(o) || o === opt);
        }
        next[index] = {
          ...q,
          correctOptions: updated,
          correctOption: updated[0],
        };
      } else {
        next[index] = {
          ...q,
          correctOption: opt,
          correctOptions: [opt],
        };
      }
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
      questions: prev.questions.map((q, idx) => {
        if (q.allowMultipleAnswers) {
          const o1 = opts[idx % opts.length];
          const o2 = opts[(idx + 2) % opts.length];
          const sorted = OPTION_LETTERS.filter((o) => o === o1 || o === o2);
          return {
            ...q,
            correctOption: sorted[0],
            correctOptions: sorted,
          };
        }
        const single = opts[(idx * 3 + 1) % opts.length];
        return {
          ...q,
          correctOption: single,
          correctOptions: [single],
        };
      }),
    }));
  };

  const resolvedScoringConfig = useMemo(
    () => createDefaultScoringConfig(draft),
    [draft]
  );

  const pointsSummary = useMemo(
    () =>
      computeTemplateMaxPointsSummary({
        ...draft,
        scoringConfig: resolvedScoringConfig,
      }),
    [draft, resolvedScoringConfig]
  );

  const handleUpdateScaleMode = (scaleMode: ScoringScaleMode) => {
    setDraft((prev) => {
      const baseCfg = createDefaultScoringConfig(prev);
      return {
        ...prev,
        scoringConfig: {
          ...baseCfg,
          scaleMode,
        },
      };
    });
  };

  const handleUpdateTypeRule = (
    qType: QuestionType,
    patch: Partial<QuestionTypeScoringRule>
  ) => {
    setDraft((prev) => {
      const baseCfg = createDefaultScoringConfig(prev);
      const currentRule = baseCfg.rulesByType[qType] ?? {
        pointsPerQuestion: 1,
        wrongPenalty: 0,
      };
      const nextRule: QuestionTypeScoringRule = {
        ...currentRule,
        ...patch,
      };
      const nextQuestions =
        patch.pointsPerQuestion !== undefined && patch.pointsPerQuestion > 0
          ? prev.questions.map((q) =>
              resolveQuestionType(q) === qType
                ? { ...q, weight: patch.pointsPerQuestion! }
                : q
            )
          : prev.questions;

      return {
        ...prev,
        questions: nextQuestions,
        scoringConfig: {
          ...baseCfg,
          rulesByType: {
            ...baseCfg.rulesByType,
            [qType]: nextRule,
          },
        },
      };
    });
  };

  const handleResetScoringDefaults = () => {
    setDraft((prev) => {
      const cleanRules: Partial<Record<QuestionType, QuestionTypeScoringRule>> = {};
      for (const qt of ALL_QUESTION_TYPES) {
        cleanRules[qt] =
          qt === 'pg_complex'
            ? { pointsPerQuestion: 2, wrongPenalty: 0, pgComplexMode: 'exact' }
            : qt === 'matching' || qt === 'short_answer'
              ? { pointsPerQuestion: 2, wrongPenalty: 0 }
              : qt === 'essay'
                ? { pointsPerQuestion: 5, wrongPenalty: 0 }
                : { pointsPerQuestion: 1, wrongPenalty: 0 };
      }
      const nextConfig = {
        scaleMode: 'normalized_100' as const,
        rulesByType: cleanRules,
      };
      return {
        ...prev,
        wrongPenalty: 0,
        scoringConfig: nextConfig,
        questions: prev.questions.map((q) => {
          const qt = resolveQuestionType(q);
          return {
            ...q,
            weight: nextConfig.rulesByType[qt]?.pointsPerQuestion ?? 1,
          };
        }),
      };
    });
  };

  const handleChangeQuestionType = (index: number, nextType: QuestionType) => {
    setDraft((prev) => {
      const next = [...prev.questions];
      const q = next[index];
      if (!q) return prev;
      const baseCfg = createDefaultScoringConfig(prev);
      const nextPoints = baseCfg.rulesByType[nextType]?.pointsPerQuestion ?? q.weight ?? 1;
      const currentSelected = getQuestionCorrectOptions(q);

      if (nextType === 'true_false') {
        const bsKey: OptionLetter = currentSelected[0] === 'B' ? 'B' : 'A';
        next[index] = {
          ...q,
          questionType: nextType,
          optionType: 'BS',
          allowMultipleAnswers: false,
          correctOption: bsKey,
          correctOptions: [bsKey],
          weight: nextPoints,
        };
      } else if (nextType === 'pg_complex') {
        next[index] = {
          ...q,
          questionType: nextType,
          optionType: q.optionType === 'BS' ? 'ABCD' : q.optionType,
          allowMultipleAnswers: true,
          correctOptions: currentSelected.length > 0 ? currentSelected : [q.correctOption],
          weight: nextPoints,
        };
      } else {
        const singleKey = currentSelected[0] ?? q.correctOption ?? 'A';
        next[index] = {
          ...q,
          questionType: nextType,
          optionType: q.optionType === 'BS' ? 'ABCD' : q.optionType,
          allowMultipleAnswers: false,
          correctOption: singleKey,
          correctOptions: [singleKey],
          weight: nextPoints,
        };
      }
      return { ...prev, questions: next };
    });
  };

  const handleSaveChanges = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) return;
    onSaveTemplate({
      ...draft,
      name: draft.name.trim(),
      subject: draft.subject.trim() || 'Mata Pelajaran',
      scoringConfig: resolvedScoringConfig,
      updatedAt: new Date().toISOString(),
    });
    setSavedToast('Perubahan template, aturan skor, & kunci jawaban tersimpan.');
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

  const handleCreateAsasPreset = () => {
    const preset = createAsasPhotoTemplatePreset({
      name: `LJK ASAS Kustom ${templates.length + 1}`,
      examDate: new Date().toISOString().slice(0, 10),
    });
    onCreateTemplate(preset);
  };

  const handleChangeLayoutPreset = (preset: LjkLayoutPreset) => {
    if (preset === 'mojokerto_asas') {
      const basePreset = createAsasPhotoTemplatePreset();
      const mergedQuestions = basePreset.questions.map((pq, idx) => {
        if (pq.allowMultipleAnswers) return pq;
        const existingOpt = draft.questions[idx]?.correctOption;
        const validOpt =
          existingOpt && ['A', 'B', 'C', 'D'].includes(existingOpt)
            ? existingOpt
            : pq.correctOption;
        return {
          ...pq,
          correctOption: validOpt,
          correctOptions: [validOpt],
        };
      });
      setDraft((prev) => ({
        ...prev,
        layoutPreset: 'mojokerto_asas',
        questionCount: 40,
        optionCount: 4,
        columns: 4,
        hasEssaySection: true,
        institutionHeader: prev.institutionHeader || basePreset.institutionHeader,
        examSubtitle: prev.examSubtitle || basePreset.examSubtitle,
        questions: mergedQuestions,
      }));
      setKeyEditorMode('ljk');
    } else {
      setDraft((prev) => ({
        ...prev,
        layoutPreset: 'standard',
        hasEssaySection: false,
        questions: prev.questions.map((q, idx) => ({
          ...q,
          displayNumber: idx + 1,
          sectionLabel: undefined,
          optionType: 'ABCD',
          allowMultipleAnswers: false,
          correctOptions: [q.correctOption],
        })),
      }));
    }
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
            onClick={onOpenPhotoTemplateWizard}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0 shadow-xs"
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            Insert Template (Foto LJK)
          </button>
          <button
            type="button"
            onClick={handleCreateAsasPreset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
            Preset LJK Seperti Foto (ASAS)
          </button>
          <button
            type="button"
            onClick={handleCreateNew}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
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

      {/* 3-Step Photo Template Banner */}
      <div className="flex flex-col gap-3 rounded-xl border border-teal-200 bg-teal-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display text-sm font-bold text-teal-950">
              Buat Template Kustom Otomatis dari Foto LJK
            </span>
            <span className="rounded bg-teal-100 px-2 py-0.5 text-[11px] font-semibold text-teal-900">
              1. Foto LJK → 2. Scan Otomatis AI → 3. Tulis Kunci
            </span>
          </div>
          <p className="text-xs text-teal-900/90">
            Foto blanko LJK lewat kamera HP atau galeri, AI langsung membaca bagian soal, rentang nomor, serta jenis opsi (PG A–D/A–E, PG Kompleks 1–4, Benar/Salah, Menjodohkan, Isian Singkat, hingga Uraian).
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenPhotoTemplateWizard}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
        >
          <Camera className="h-4 w-4" aria-hidden="true" />
          Mulai Foto Blanko LJK
        </button>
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

          {/* Layout Preset & Institution Header Options */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <span className="block text-xs font-semibold text-slate-800">
                  Model Tata Letak LJK
                </span>
                <span className="text-[11px] text-slate-500">
                  Pilih Standar fleksibel atau Model ASAS biru (Bag. I 1–30 A–D, Bag. II 26–35 1–4, Bag. III Uraian).
                </span>
              </div>
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleChangeLayoutPreset('standard')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    (draft.layoutPreset ?? 'standard') === 'standard'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Standar
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeLayoutPreset('mojokerto_asas')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    draft.layoutPreset === 'mojokerto_asas'
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Model ASAS Seperti Foto
                </button>
              </div>
            </div>

            {draft.layoutPreset === 'mojokerto_asas' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-2 border-t border-slate-200">
                <div>
                  <label htmlFor="tpl-inst-header" className="block text-xs font-medium text-slate-700 mb-1">
                    Header Instansi (3 baris)
                  </label>
                  <textarea
                    id="tpl-inst-header"
                    rows={3}
                    value={draft.institutionHeader || ''}
                    onChange={(e) => setDraft({ ...draft, institutionHeader: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="tpl-exam-subtitle" className="block text-xs font-medium text-slate-700 mb-1">
                    Subjudul Ujian (2 baris)
                  </label>
                  <textarea
                    id="tpl-exam-subtitle"
                    rows={3}
                    value={draft.examSubtitle || ''}
                    onChange={(e) => setDraft({ ...draft, examSubtitle: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Bubble grid geometry settings */}
          {draft.layoutPreset !== 'mojokerto_asas' && (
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
          )}

          {/* Scoring Rules by Question Type */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex items-center gap-1.5">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                  <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-800">
                    Penentuan Skor & Nilai Sesuai Bentuk Soal
                  </h2>
                  <HelpTooltip
                    title="Penentuan Skor per Bentuk Soal"
                    content="Atur bobot poin benar dan potongan salah untuk setiap bentuk soal (PG Tunggal, PG Kompleks, Benar/Salah, Menjodohkan, Isian Singkat, Uraian). Pilih Konversi 0–100 untuk menormalisasi total poin ke skala 100, atau Akumulasi Poin Langsung jika total bobot soal memang dirancang berjumlah 100."
                  />
                </div>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  Skor dihitung otomatis berdasarkan bentuk soal & langsung memperbarui rekap nilai saat disimpan.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowAllScoringTypes((v) => !v)}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  {showAllScoringTypes ? 'Hanya Bentuk Soal Aktif' : 'Tampilkan Semua 6 Bentuk'}
                </button>
                <button
                  type="button"
                  onClick={handleResetScoringDefaults}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                >
                  Reset Standar
                </button>
              </div>
            </div>

            {/* Scale Mode + Total Points Preview */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 items-center rounded-lg border border-slate-200 bg-white p-3">
              <div className="sm:col-span-7 space-y-1">
                <span className="block text-[11px] font-semibold text-slate-700">
                  Mode Perhitungan Nilai Akhir
                </span>
                <div className="inline-flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => handleUpdateScaleMode('normalized_100')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      resolvedScoringConfig.scaleMode === 'normalized_100'
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Konversi Skala 0–100
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateScaleMode('sum_points')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      resolvedScoringConfig.scaleMode === 'sum_points'
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Akumulasi Poin Langsung
                  </button>
                </div>
              </div>
              <div className="sm:col-span-5 sm:text-right border-t sm:border-t-0 sm:border-l border-slate-200 pt-2 sm:pt-0 sm:pl-3">
                <div className="text-[11px] font-medium text-slate-500">Total Skor Maksimal</div>
                <div className="font-mono text-lg font-bold tabular-nums text-slate-900">
                  {pointsSummary.totalMaxPoints} <span className="text-xs font-medium text-slate-500">poin</span>
                </div>
                <div className="text-[11px] text-slate-500">
                  {resolvedScoringConfig.scaleMode === 'normalized_100'
                    ? 'Otomatis dikonversi ke 0–100'
                    : pointsSummary.totalMaxPoints === 100
                      ? 'Pas total 100 poin'
                      : 'Nilai mentah = jumlah poin (maks 100)'}
                </div>
              </div>
            </div>

            {/* Per-Question-Type Rules Table */}
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Bentuk Soal</th>
                    <th className="px-2 py-2 text-center">Jml</th>
                    <th className="px-2 py-2">Poin Benar</th>
                    <th className="px-2 py-2">Potongan Salah</th>
                    <th className="px-3 py-2 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pointsSummary.breakdown
                    .filter((row) => showAllScoringTypes || row.count > 0)
                    .map((row) => {
                      const rule =
                        resolvedScoringConfig.rulesByType[row.questionType] ?? {
                          pointsPerQuestion: row.pointsPerQuestion,
                          wrongPenalty: row.wrongPenalty,
                          pgComplexMode: row.pgComplexMode,
                        };
                      return (
                        <tr key={row.questionType} className={row.count === 0 ? 'bg-slate-50/50 text-slate-400' : ''}>
                          <td className="px-3 py-2 align-middle">
                            <div className="font-semibold text-slate-800">{row.label}</div>
                            {row.questionType === 'pg_complex' && (
                              <div className="mt-1 flex items-center gap-1.5">
                                <label
                                  htmlFor="pg-complex-mode"
                                  className="text-[10px] text-slate-500 whitespace-nowrap"
                                >
                                  Aturan PGK:
                                </label>
                                <select
                                  id="pg-complex-mode"
                                  value={rule.pgComplexMode ?? 'exact'}
                                  onChange={(e) =>
                                    handleUpdateTypeRule('pg_complex', {
                                      pgComplexMode: e.target.value as PgComplexScoringMode,
                                    })
                                  }
                                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
                                >
                                  <option value="exact">Tepat Semua (Full)</option>
                                  <option value="partial">Parsial Proporsional</option>
                                </select>
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2 text-center font-mono tabular-nums text-slate-700">
                            {row.count}
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              min={0.5}
                              max={100}
                              step={0.5}
                              aria-label={`Poin benar ${row.label}`}
                              value={rule.pointsPerQuestion}
                              onChange={(e) =>
                                handleUpdateTypeRule(row.questionType, {
                                  pointsPerQuestion: Math.max(0.5, Number(e.target.value) || 0.5),
                                })
                              }
                              className="w-16 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-xs tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              min={0}
                              max={50}
                              step={0.25}
                              aria-label={`Potongan salah ${row.label}`}
                              value={rule.wrongPenalty}
                              onChange={(e) =>
                                handleUpdateTypeRule(row.questionType, {
                                  wrongPenalty: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-16 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-xs tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                            />
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-800">
                            {row.subtotalPoints} pt
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Answer key & Topic editor */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Kunci Jawaban & Pilih Jawaban LJK
                </h2>
                <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setKeyEditorMode('ljk')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                      keyEditorMode === 'ljk'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Grid className="h-3 w-3" aria-hidden="true" />
                    Tampilan LJK (Pilih Jawaban)
                  </button>
                  <button
                    type="button"
                    onClick={() => setKeyEditorMode('list')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                      keyEditorMode === 'list'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <List className="h-3 w-3" aria-hidden="true" />
                    Daftar Soal & Topik
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {keyEditorMode === 'list' && (
                  <>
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
                  </>
                )}
                <button
                  type="button"
                  onClick={handleRandomizeDemoKeys}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  Pola Kunci Cepat
                </button>
              </div>
            </div>

            {keyEditorMode === 'ljk' ? (
              draft.layoutPreset === 'mojokerto_asas' ? (
                <div className="rounded-xl border-2 border-blue-700 bg-white p-4 space-y-3">
                  <div className="text-center border-b border-blue-200 pb-2">
                    <span className="font-display text-xs font-bold tracking-wide text-blue-800">
                      JAWABAN &nbsp; (Bagian I: 1 jawaban · Bagian II: bisa pilih lebih dari 1 jawaban)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {[
                      { title: 'I.', start: 0, end: 10 },
                      { title: '\u00A0', start: 10, end: 20 },
                      { title: '\u00A0', start: 20, end: 30 },
                      { title: 'II. (>1 Jawaban)', start: 30, end: 40 },
                    ].map((col, colIdx) => (
                      <div key={colIdx} className="space-y-1.5">
                        <div className="text-xs font-bold text-blue-800 pl-1 whitespace-nowrap">{col.title}</div>
                        <div className="space-y-1">
                          {draft.questions.slice(col.start, col.end).map((q, localIdx) => {
                            const absIdx = col.start + localIdx;
                            const dispNum = q.displayNumber ?? q.number;
                            const selectedKeys = getQuestionCorrectOptions(q);
                            return (
                              <div key={q.number} className="flex items-center gap-1.5">
                                <span className="w-6 text-right font-mono text-xs font-bold tabular-nums text-blue-800">
                                  {dispNum}
                                </span>
                                <div className="flex items-center gap-1">
                                  {activeOptions.map((opt) => {
                                    const dispOpt = getOptionDisplayLabel(opt, q.optionType);
                                    const isSelected = selectedKeys.includes(opt);
                                    return (
                                      <button
                                        key={opt}
                                        type="button"
                                        onClick={() => toggleQuestionCorrectOption(absIdx, opt)}
                                        aria-pressed={isSelected}
                                        aria-label={`Pilih jawaban soal ${dispNum} opsi ${dispOpt}`}
                                        className={`h-6 w-6 rounded-full border text-[11px] font-bold transition-colors flex items-center justify-center ${
                                          isSelected
                                            ? 'border-slate-900 bg-slate-900 text-white'
                                            : 'border-blue-600 bg-white text-blue-700 hover:bg-blue-50'
                                        }`}
                                      >
                                        {dispOpt}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-blue-200 pt-2 text-[11px] text-blue-800 font-medium">
                    III. Bagian Uraian / Esai tersedia otomatis pada lembar cetak di bagian bawah.
                  </div>
                </div>
              ) : draft.sections && draft.sections.length > 0 ? (
                <div className="space-y-3">
                  {draft.sections.map((sec) => {
                    const secItems = draft.questions
                      .map((q, absIdx) => ({ q, absIdx }))
                      .filter(({ q }) => q.sectionId === sec.id);
                    const secOpts: OptionLetter[] =
                      sec.optionFormat === 'BS'
                        ? ['A', 'B']
                        : sec.optionFormat === 'ABCDE' || sec.optionFormat === '12345' || sec.optionFormat === 'MATCH'
                          ? ['A', 'B', 'C', 'D', 'E']
                          : ['A', 'B', 'C', 'D'];
                    const isTextOnly =
                      sec.questionType === 'short_answer' || sec.questionType === 'essay';

                    return (
                      <div key={sec.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-teal-700 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">
                              {sec.sectionLabel}
                            </span>
                            <span className="font-display text-xs font-bold text-slate-900">
                              {sec.title}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              (No. {sec.startNumber}–{sec.endNumber})
                            </span>
                          </div>
                          <span className="rounded bg-slate-200/70 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                            {getQuestionTypeLabel(sec.questionType)}
                            {sec.allowMultipleAnswers ? ' · >1 Jawaban' : ''}
                          </span>
                        </div>
                        <div className="p-3">
                          {isTextOnly ? (
                            <div className="space-y-2">
                              {secItems.map(({ q, absIdx }) => (
                                <div key={q.number} className="flex items-center gap-2">
                                  <span className="w-10 font-mono text-xs font-bold text-slate-600">
                                    No.{q.displayNumber ?? q.number}
                                  </span>
                                  <input
                                    type="text"
                                    value={q.correctTextAnswer ?? ''}
                                    placeholder={
                                      sec.questionType === 'essay'
                                        ? 'Poin kunci / rubrik uraian...'
                                        : 'Kunci isian singkat...'
                                    }
                                    onChange={(e) =>
                                      updateQuestionItem(absIdx, { correctTextAnswer: e.target.value })
                                    }
                                    className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900"
                                  />
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {secItems.map(({ q, absIdx }) => {
                                const selectedKeys = getQuestionCorrectOptions(q);
                                return (
                                  <div
                                    key={q.number}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/50 px-2.5 py-1.5"
                                  >
                                    <span className="font-mono text-xs font-bold text-slate-700">
                                      No.{String(q.displayNumber ?? q.number).padStart(2, '0')}
                                    </span>
                                    {sec.questionType === 'true_false' ? (
                                      <div className="flex items-center gap-1">
                                        {(['A', 'B'] as OptionLetter[]).map((opt) => {
                                          const active = selectedKeys.includes(opt);
                                          return (
                                            <button
                                              key={opt}
                                              type="button"
                                              onClick={() => toggleQuestionCorrectOption(absIdx, opt)}
                                              className={`rounded px-2.5 py-1 text-[11px] font-bold ${
                                                active
                                                  ? opt === 'A'
                                                    ? 'bg-emerald-700 text-white'
                                                    : 'bg-rose-700 text-white'
                                                  : 'border border-slate-300 bg-white text-slate-700'
                                              }`}
                                            >
                                              {opt === 'A' ? 'Benar' : 'Salah'}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    ) : (
                                      <div className="flex items-center gap-1 flex-wrap">
                                        {secOpts.map((opt) => {
                                          const dispOpt = getOptionDisplayLabel(opt, q.optionType);
                                          const isSelected = selectedKeys.includes(opt);
                                          return (
                                            <button
                                              key={opt}
                                              type="button"
                                              onClick={() => toggleQuestionCorrectOption(absIdx, opt)}
                                              className={`h-6 w-6 rounded-full border text-[11px] font-bold flex items-center justify-center ${
                                                isSelected
                                                  ? 'border-teal-700 bg-teal-700 text-white'
                                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                                              }`}
                                            >
                                              {dispOpt}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div
                    className={`grid gap-4 grid-cols-1 sm:grid-cols-2 ${
                      draft.columns >= 3 ? 'xl:grid-cols-3' : ''
                    } ${draft.columns === 4 ? '2xl:grid-cols-4' : ''}`}
                  >
                    {Array.from({ length: draft.columns }, (_, colIdx) => {
                      const perCol = Math.ceil(draft.questionCount / draft.columns);
                      const slice = draft.questions.slice(colIdx * perCol, (colIdx + 1) * perCol);
                      return (
                        <div key={colIdx} className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-2.5">
                          {slice.map((q, localIdx) => {
                            const absIdx = colIdx * perCol + localIdx;
                            const selectedKeys = getQuestionCorrectOptions(q);
                            return (
                              <div key={q.number} className="flex items-center justify-between gap-2">
                                <span className="w-7 text-right font-mono text-xs font-bold tabular-nums text-slate-700">
                                  {String(q.displayNumber ?? q.number).padStart(2, '0')}.
                                </span>
                                <div className="flex items-center gap-1">
                                  {activeOptions.map((opt) => {
                                    const dispOpt = getOptionDisplayLabel(opt, q.optionType);
                                    const isSelected = selectedKeys.includes(opt);
                                    return (
                                      <button
                                        key={opt}
                                        type="button"
                                        onClick={() => toggleQuestionCorrectOption(absIdx, opt)}
                                        aria-pressed={isSelected}
                                        aria-label={`Pilih jawaban soal ${q.number} opsi ${dispOpt}`}
                                        className={`h-6 w-6 rounded-full border text-[11px] font-bold transition-colors flex items-center justify-center ${
                                          isSelected
                                            ? 'border-teal-700 bg-teal-700 text-white'
                                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                                        }`}
                                      >
                                        {dispOpt}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )
            ) : (
              <div className="max-h-96 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                {draft.questions.map((q, idx) => {
                  const selectedKeys = getQuestionCorrectOptions(q);
                  const resolvedType = resolveQuestionType(q);
                  const effectiveRule = getEffectiveQuestionScoringRule(q, {
                    wrongPenalty: draft.wrongPenalty,
                    scoringConfig: resolvedScoringConfig,
                  });
                  const isTextOnly = resolvedType === 'short_answer' || resolvedType === 'essay';
                  const rowOpts = q.optionType === 'BS' ? (['A', 'B'] as OptionLetter[]) : activeOptions;
                  return (
                    <div
                      key={q.number}
                      className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs hover:bg-slate-50"
                    >
                      <span className="font-mono font-bold text-slate-600 w-12 tabular-nums">
                        {getQuestionDisplayLabel(q, idx)}
                      </span>
                      <select
                        value={resolvedType}
                        onChange={(e) => handleChangeQuestionType(idx, e.target.value as QuestionType)}
                        aria-label={`Bentuk soal ${q.displayNumber ?? q.number}`}
                        className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
                      >
                        {ALL_QUESTION_TYPES.map((qt) => (
                          <option key={qt} value={qt}>
                            {getQuestionTypeLabel(qt)}
                          </option>
                        ))}
                      </select>
                      {isTextOnly ? (
                        <input
                          type="text"
                          value={q.correctTextAnswer ?? ''}
                          placeholder={resolvedType === 'essay' ? 'Poin kunci uraian...' : 'Kunci isian singkat...'}
                          onChange={(e) => updateQuestionItem(idx, { correctTextAnswer: e.target.value })}
                          className="min-w-[140px] flex-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900"
                        />
                      ) : (
                        <>
                          <div className="flex items-center gap-1">
                            {rowOpts.map((opt) => {
                              const dispOpt =
                                q.optionType === 'BS'
                                  ? opt === 'A'
                                    ? 'B'
                                    : 'S'
                                  : getOptionDisplayLabel(opt, q.optionType);
                              const isSelected = selectedKeys.includes(opt);
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => toggleQuestionCorrectOption(idx, opt)}
                                  aria-pressed={isSelected}
                                  aria-label={`Kunci soal ${q.displayNumber ?? q.number} opsi ${dispOpt}`}
                                  className={`h-6 w-6 rounded font-mono text-[11px] font-semibold transition-colors ${
                                    isSelected
                                      ? 'bg-teal-700 text-white'
                                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                  }`}
                                >
                                  {dispOpt}
                                </button>
                              );
                            })}
                          </div>
                          {q.optionType !== 'BS' && (
                            <button
                              type="button"
                              onClick={() => {
                                const nextMulti = !q.allowMultipleAnswers;
                                updateQuestionItem(idx, {
                                  questionType: nextMulti ? 'pg_complex' : resolvedType === 'pg_complex' ? 'pg_single' : resolvedType,
                                  allowMultipleAnswers: nextMulti,
                                  correctOptions: nextMulti ? selectedKeys : [selectedKeys[0]],
                                  correctOption: selectedKeys[0],
                                });
                              }}
                              title="Klik untuk mengaktifkan/menonaktifkan jawaban lebih dari satu"
                              className={`rounded border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                                q.allowMultipleAnswers
                                  ? 'border-blue-300 bg-blue-50 text-blue-800'
                                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100'
                              }`}
                            >
                              {q.allowMultipleAnswers ? '>1 Jwb' : '1 Jwb'}
                            </button>
                          )}
                        </>
                      )}
                      <input
                        type="text"
                        value={q.topic}
                        onChange={(e) => updateQuestionItem(idx, { topic: e.target.value })}
                        aria-label={`Topik soal ${q.number}`}
                        placeholder="Topik / KD"
                        className="flex-1 min-w-[120px] rounded border border-slate-200 px-2 py-1 text-xs text-slate-800 focus:border-teal-600 focus:outline-none"
                      />
                      <span
                        title={`Poin benar berdasarkan bentuk soal ${getQuestionTypeLabel(resolvedType)}`}
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] font-semibold tabular-nums text-slate-700 whitespace-nowrap"
                      >
                        {effectiveRule.points} pt
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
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
