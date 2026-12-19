import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Loader2,
  Plus,
  RotateCw,
  ScanSearch,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  LjkSectionConfig,
  LjkTemplate,
  OptionLetter,
  QuestionKeyItem,
  QuestionType,
} from '../types/ljk';
import {
  OPTION_LETTERS,
  getOptionDisplayLabel,
  getQuestionCorrectOptions,
  getQuestionTypeLabel,
  suggestRecommendedColumns,
} from '../utils/scoring';
import { createAsasPhotoTemplatePreset } from '../data/seedData';
import { KEMENDIKDASMEN_SUBJECTS } from './TemplateBuilderView';

interface AnalyzedSectionDTO {
  id: string;
  sectionLabel: string;
  title: string;
  questionType: QuestionType;
  startNumber: number;
  endNumber: number;
  optionFormat: LjkSectionConfig['optionFormat'];
  allowMultipleAnswers: boolean;
  columnsEstimate?: number;
}

interface AnalyzedTemplateDTO {
  templateName: string;
  institutionHeader: string;
  examSubtitle: string;
  subject: string;
  className: string;
  detectedLayoutHint: 'mojokerto_asas' | 'custom_sections' | 'standard';
  summaryNote: string;
  sections: AnalyzedSectionDTO[];
}

interface PhotoTemplateWizardModalProps {
  open: boolean;
  existingTemplateCount: number;
  onClose: () => void;
  onSaveNewTemplate: (template: LjkTemplate, goToScannerAfter?: boolean) => void;
}

type WizardStep = 1 | 2 | 3;

function getOptionLettersForFormat(format: LjkSectionConfig['optionFormat']): OptionLetter[] {
  if (format === 'BS') return ['A', 'B'];
  if (format === 'ABCDE' || format === '12345' || format === 'MATCH') {
    return ['A', 'B', 'C', 'D', 'E'];
  }
  return ['A', 'B', 'C', 'D'];
}

function getQuestionOptionType(
  format: LjkSectionConfig['optionFormat'],
  qType: QuestionType
): QuestionKeyItem['optionType'] {
  if (qType === 'true_false' || format === 'BS') return 'BS';
  if (format === '1234' || format === '12345') return '1234';
  return 'ABCD';
}

function buildQuestionsFromSections(
  sections: LjkSectionConfig[],
  previousQuestions: QuestionKeyItem[] = []
): QuestionKeyItem[] {
  const prevBySectionAndNum = new Map<string, QuestionKeyItem>();
  for (const pq of previousQuestions) {
    prevBySectionAndNum.set(`${pq.sectionId || ''}:${pq.displayNumber ?? pq.number}`, pq);
  }

  const items: QuestionKeyItem[] = [];
  let seq = 1;

  for (const sec of sections) {
    const start = Math.max(1, Math.round(sec.startNumber) || 1);
    const end = Math.max(start, Math.min(start + 99, Math.round(sec.endNumber) || start));
    const optType = getQuestionOptionType(sec.optionFormat, sec.questionType);
    const allowed = getOptionLettersForFormat(sec.optionFormat);
    const isMulti = sec.questionType === 'pg_complex' || sec.allowMultipleAnswers;

    for (let disp = start; disp <= end; disp++) {
      const existing = prevBySectionAndNum.get(`${sec.id}:${disp}`);
      const defaultOpt = allowed[0];
      const existingOpts = existing
        ? getQuestionCorrectOptions(existing).filter((o) => allowed.includes(o))
        : [];
      const finalOpts: OptionLetter[] =
        existingOpts.length > 0
          ? existingOpts
          : isMulti
            ? ([allowed[0], allowed[Math.min(2, allowed.length - 1)]] as OptionLetter[])
            : [defaultOpt];

      items.push({
        number: seq++,
        displayNumber: disp,
        sectionId: sec.id,
        sectionLabel: sec.sectionLabel,
        questionType: sec.questionType,
        optionType: optType,
        allowMultipleAnswers: isMulti,
        correctOption: finalOpts[0],
        correctOptions: finalOpts,
        correctTextAnswer: existing?.correctTextAnswer ?? '',
        topic: existing?.topic || sec.title || 'Materi Ujian',
        weight: existing?.weight || (sec.questionType === 'essay' ? 5 : 1),
      });
    }
  }

  return items;
}

export const PhotoTemplateWizardModal: React.FC<PhotoTemplateWizardModalProps> = ({
  open,
  existingTemplateCount,
  onClose,
  onSaveNewTemplate,
}) => {
  const [step, setStep] = useState<WizardStep>(1);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoMimeType, setPhotoMimeType] = useState<string>('image/jpeg');
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [scanning, setScanning] = useState<boolean>(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [summaryNote, setSummaryNote] = useState<string>('');
  const [detectedLayoutHint, setDetectedLayoutHint] = useState<
    'mojokerto_asas' | 'custom_sections' | 'standard'
  >('custom_sections');

  // Editable detected template metadata & sections
  const [templateName, setTemplateName] = useState<string>('');
  const [subject, setSubject] = useState<string>('Matematika (Umum / Wajib)');
  const [className, setClassName] = useState<string>('Kelas VIII');
  const [examDate, setExamDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [passingScore, setPassingScore] = useState<number>(75);
  const [institutionHeader, setInstitutionHeader] = useState<string>('');
  const [examSubtitle, setExamSubtitle] = useState<string>('');
  const [sections, setSections] = useState<LjkSectionConfig[]>([]);
  const [questions, setQuestions] = useState<QuestionKeyItem[]>([]);
  const [showStructureEditor, setShowStructureEditor] = useState<boolean>(false);
  const [photoZoomOpen, setPhotoZoomOpen] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const resetWizard = useCallback(() => {
    stopCamera();
    setStep(1);
    setPhotoDataUrl(null);
    setRotationDeg(0);
    setCameraError(null);
    setScanning(false);
    setScanError(null);
    setSummaryNote('');
    setDetectedLayoutHint('custom_sections');
    setTemplateName(`Template LJK Foto ${existingTemplateCount + 1}`);
    setSubject('Matematika (Umum / Wajib)');
    setClassName('Kelas VIII');
    setExamDate(new Date().toISOString().slice(0, 10));
    setPassingScore(75);
    setInstitutionHeader('');
    setExamSubtitle('');
    setSections([]);
    setQuestions([]);
    setShowStructureEditor(false);
    setPhotoZoomOpen(false);
  }, [existingTemplateCount, stopCamera]);

  useEffect(() => {
    if (open) {
      resetWizard();
    } else {
      stopCamera();
    }
  }, [open, resetWizard, stopCamera]);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const runAiStructureScan = useCallback(
    async (dataUrl: string, mimeType: string) => {
      setStep(2);
      setScanning(true);
      setScanError(null);

      try {
        const res = await fetch('/api/analyze-ljk-template', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: dataUrl,
            mimeType,
          }),
        });

        const payload = (await res.json()) as {
          analysis?: AnalyzedTemplateDTO;
          error?: string;
        };

        if (!res.ok || !payload.analysis) {
          throw new Error(
            payload.error || 'Gagal membaca struktur LJK dari foto. Silakan coba ulangi.'
          );
        }

        const a = payload.analysis;
        const mappedSections: LjkSectionConfig[] = a.sections.map((s, idx) => ({
          id: s.id || `sec-${idx + 1}`,
          sectionLabel: s.sectionLabel || `${idx + 1}.`,
          title: s.title || getQuestionTypeLabel(s.questionType),
          questionType: s.questionType,
          startNumber: s.startNumber,
          endNumber: s.endNumber,
          optionFormat: s.optionFormat,
          allowMultipleAnswers: s.allowMultipleAnswers,
          columnsEstimate: s.columnsEstimate,
        }));

        setTemplateName(a.templateName || `Template LJK Foto ${existingTemplateCount + 1}`);
        if (a.subject && a.subject !== 'Mata Pelajaran') {
          setSubject(a.subject);
        }
        if (a.className && a.className !== 'Kelas') {
          setClassName(a.className);
        }
        setInstitutionHeader(a.institutionHeader || '');
        setExamSubtitle(a.examSubtitle || '');
        setDetectedLayoutHint(a.detectedLayoutHint || 'custom_sections');
        setSummaryNote(a.summaryNote || '');
        setSections(mappedSections);
        setQuestions(buildQuestionsFromSections(mappedSections));
        setScanning(false);
        setStep(3);
      } catch (err: unknown) {
        setScanning(false);
        setScanError(
          err instanceof Error
            ? err.message
            : 'Terjadi kesalahan saat memindai struktur LJK.'
        );
      }
    },
    [existingTemplateCount]
  );

  const compressImageElement = (
    img: HTMLImageElement,
    rotateDegrees: number
  ): { dataUrl: string; mimeType: string } => {
    const canvas = document.createElement('canvas');
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));

    if (rotateDegrees % 180 !== 0) {
      canvas.width = h;
      canvas.height = w;
    } else {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotateDegrees * Math.PI) / 180);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
    return {
      dataUrl: canvas.toDataURL('image/jpeg', 0.88),
      mimeType: 'image/jpeg',
    };
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopCamera();
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const { dataUrl, mimeType } = compressImageElement(img, rotationDeg);
      URL.revokeObjectURL(objectUrl);
      setPhotoDataUrl(dataUrl);
      setPhotoMimeType(mimeType);
      void runAiStructureScan(dataUrl, mimeType);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setCameraError('File gambar tidak dapat dibaca. Pilih gambar JPG/PNG yang valid.');
    };
    img.src = objectUrl;
    e.target.value = '';
  };

  const handleLoadSampleAsasPhoto = () => {
    stopCamera();
    const img = new Image();
    img.onload = () => {
      const { dataUrl, mimeType } = compressImageElement(img, 0);
      setPhotoDataUrl(dataUrl);
      setPhotoMimeType(mimeType);
      void runAiStructureScan(dataUrl, mimeType);
    };
    img.onerror = () => {
      setCameraError('Contoh gambar blanko LJK tidak ditemukan.');
    };
    img.src = '/assets/aistudio/IMG-20261126-WA0000_05f5d99f.jpg';
  };

  const startLiveCamera = async () => {
    setCameraError(null);
    stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Browser tidak mendukung kamera langsung. Gunakan tombol Kamera HP atau Galeri.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 1600 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setCameraError('Izin kamera ditolak atau kamera tidak tersedia. Gunakan Galeri / Kamera HP.');
    }
  };

  const captureLivePhoto = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    stopCamera();
    setPhotoDataUrl(dataUrl);
    setPhotoMimeType('image/jpeg');
    void runAiStructureScan(dataUrl, 'image/jpeg');
  };

  const handleFallbackManualStructure = () => {
    const defaultSec: LjkSectionConfig[] = [
      {
        id: 'sec-1',
        sectionLabel: 'I.',
        title: 'Pilihan Ganda',
        questionType: 'pg_single',
        startNumber: 1,
        endNumber: 25,
        optionFormat: 'ABCD',
        allowMultipleAnswers: false,
        columnsEstimate: 3,
      },
      {
        id: 'sec-2',
        sectionLabel: 'II.',
        title: 'Pilihan Ganda Kompleks',
        questionType: 'pg_complex',
        startNumber: 26,
        endNumber: 30,
        optionFormat: '1234',
        allowMultipleAnswers: true,
        columnsEstimate: 1,
      },
      {
        id: 'sec-3',
        sectionLabel: 'III.',
        title: 'Uraian',
        questionType: 'essay',
        startNumber: 1,
        endNumber: 5,
        optionFormat: 'TEXT',
        allowMultipleAnswers: false,
        columnsEstimate: 1,
      },
    ];
    setSections(defaultSec);
    setQuestions(buildQuestionsFromSections(defaultSec));
    setSummaryNote('Struktur disiapkan secara manual — silakan sesuaikan bagian soal dan tulis kunci jawaban.');
    setShowStructureEditor(true);
    setScanError(null);
    setStep(3);
  };

  const updateSectionField = (secIdx: number, patch: Partial<LjkSectionConfig>) => {
    setSections((prev) => {
      const next = [...prev];
      const updated = { ...next[secIdx], ...patch };
      if (patch.questionType) {
        if (patch.questionType === 'pg_complex') {
          updated.allowMultipleAnswers = true;
          if (updated.optionFormat === 'BS' || updated.optionFormat === 'TEXT') {
            updated.optionFormat = '1234';
          }
        } else if (patch.questionType === 'true_false') {
          updated.allowMultipleAnswers = false;
          updated.optionFormat = 'BS';
        } else if (patch.questionType === 'short_answer' || patch.questionType === 'essay') {
          updated.allowMultipleAnswers = false;
          updated.optionFormat = 'TEXT';
        } else if (patch.questionType === 'matching') {
          updated.allowMultipleAnswers = false;
          updated.optionFormat = 'MATCH';
        } else {
          updated.allowMultipleAnswers = false;
          if (updated.optionFormat === 'BS' || updated.optionFormat === 'TEXT') {
            updated.optionFormat = 'ABCD';
          }
        }
      }
      next[secIdx] = updated;
      setQuestions((prevQ) => buildQuestionsFromSections(next, prevQ));
      return next;
    });
  };

  const handleAddSection = () => {
    const lastSec = sections[sections.length - 1];
    const nextStart = lastSec ? lastSec.endNumber + 1 : 1;
    const romanLabels = ['I.', 'II.', 'III.', 'IV.', 'V.', 'VI.'];
    const newSec: LjkSectionConfig = {
      id: `sec-${Date.now()}`,
      sectionLabel: romanLabels[sections.length] ?? `${sections.length + 1}.`,
      title: 'Bagian Baru',
      questionType: 'pg_single',
      startNumber: nextStart,
      endNumber: nextStart + 4,
      optionFormat: 'ABCD',
      allowMultipleAnswers: false,
      columnsEstimate: 1,
    };
    const next = [...sections, newSec];
    setSections(next);
    setQuestions((prevQ) => buildQuestionsFromSections(next, prevQ));
  };

  const handleRemoveSection = (secIdx: number) => {
    if (sections.length <= 1) return;
    const next = sections.filter((_, i) => i !== secIdx);
    setSections(next);
    setQuestions((prevQ) => buildQuestionsFromSections(next, prevQ));
  };

  const toggleBubbleAnswer = (qIndex: number, opt: OptionLetter) => {
    setQuestions((prev) => {
      const next = [...prev];
      const q = next[qIndex];
      if (!q) return prev;
      if (q.allowMultipleAnswers) {
        const current = getQuestionCorrectOptions(q);
        const updated = current.includes(opt)
          ? current.length > 1
            ? current.filter((o) => o !== opt)
            : current
          : OPTION_LETTERS.filter((o) => current.includes(o) || o === opt);
        next[qIndex] = {
          ...q,
          correctOptions: updated,
          correctOption: updated[0],
        };
      } else {
        next[qIndex] = {
          ...q,
          correctOption: opt,
          correctOptions: [opt],
        };
      }
      return next;
    });
  };

  const updateQuestionTextOrWeight = (qIndex: number, patch: Partial<QuestionKeyItem>) => {
    setQuestions((prev) => {
      const next = [...prev];
      if (!next[qIndex]) return prev;
      next[qIndex] = { ...next[qIndex], ...patch };
      return next;
    });
  };

  const handleSaveFinalTemplate = (goToScannerAfter: boolean) => {
    const now = new Date().toISOString();
    const hasFiveOpts = sections.some(
      (s) => s.optionFormat === 'ABCDE' || s.optionFormat === '12345' || s.optionFormat === 'MATCH'
    );
    const hasEssay = sections.some(
      (s) => s.questionType === 'essay' || s.questionType === 'short_answer'
    );
    const isAsasExact =
      detectedLayoutHint === 'mojokerto_asas' &&
      questions.filter((q) => q.questionType !== 'essay' && q.questionType !== 'short_answer')
        .length === 40;

    let finalQuestions = questions;
    let layoutPreset: LjkTemplate['layoutPreset'] = 'custom_photo';
    let columns: 1 | 2 | 3 | 4 = suggestRecommendedColumns(questions.length);

    if (isAsasExact) {
      const baseAsas = createAsasPhotoTemplatePreset();
      const nonEssay = questions.filter(
        (q) => q.questionType !== 'essay' && q.questionType !== 'short_answer'
      );
      finalQuestions = baseAsas.questions.map((pq, idx) => {
        const edited = nonEssay[idx];
        if (!edited) return pq;
        return {
          ...pq,
          correctOption: edited.correctOption,
          correctOptions: edited.correctOptions,
          allowMultipleAnswers: edited.allowMultipleAnswers ?? pq.allowMultipleAnswers,
          topic: edited.topic || pq.topic,
          weight: edited.weight || pq.weight,
        };
      });
      layoutPreset = 'mojokerto_asas';
      columns = 4;
    }

    const created: LjkTemplate = {
      id: `tpl-${Date.now()}`,
      name: templateName.trim() || `LJK Foto Kustom ${existingTemplateCount + 1}`,
      subject: subject.trim() || 'Mata Pelajaran',
      className: className.trim() || 'Kelas',
      examDate,
      packageCode: 'A',
      questionCount: finalQuestions.length,
      optionCount: hasFiveOpts ? 5 : 4,
      columns,
      passingScore,
      wrongPenalty: 0,
      layoutPreset,
      institutionHeader: institutionHeader.trim() || undefined,
      examSubtitle: examSubtitle.trim() || undefined,
      hasEssaySection: hasEssay,
      sections,
      sourcePhotoSummary: summaryNote || undefined,
      questions: finalQuestions,
      createdAt: now,
      updatedAt: now,
    };

    onSaveNewTemplate(created, goToScannerAfter);
    onClose();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2 sm:p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wizard-ljk-title"
        className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        {/* Header + 3-Step Indicator */}
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-3.5 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-teal-700 text-white">
                  <ScanSearch className="h-4 w-4" aria-hidden="true" />
                </span>
                <h2 id="wizard-ljk-title" className="font-display text-base sm:text-lg font-bold text-slate-900">
                  Insert Template Kustom dari Foto LJK
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                Alur otomatis 3 langkah: Foto blanko LJK → AI baca struktur soal &amp; opsi → Tulis kunci jawaban.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              aria-label="Tutup wizard insert template"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* 3-Step Stepper */}
          <div className="mt-3 grid grid-cols-3 gap-2">
            {[
              { num: 1 as WizardStep, title: '1. Foto LJK', desc: 'Kamera / Galeri' },
              { num: 2 as WizardStep, title: '2. Scan Otomatis', desc: 'AI Baca Struktur' },
              { num: 3 as WizardStep, title: '3. Tulis Kunci', desc: 'Sesuai Hasil Foto' },
            ].map((s) => {
              const isCurrent = step === s.num;
              const isDone = step > s.num;
              const canClick = s.num === 1 || (s.num === 3 && sections.length > 0);
              return (
                <button
                  key={s.num}
                  type="button"
                  disabled={!canClick}
                  onClick={() => {
                    if (s.num === 1) {
                      setStep(1);
                    } else if (s.num === 3 && sections.length > 0) {
                      setStep(3);
                    }
                  }}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition ${
                    isCurrent
                      ? 'border-teal-600 bg-teal-50 text-teal-900'
                      : isDone
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                        : 'border-slate-200 bg-white text-slate-400'
                  }`}
                >
                  <span
                    className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                      isCurrent
                        ? 'bg-teal-700 text-white'
                        : isDone
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {isDone ? '✓' : s.num}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold">{s.title}</div>
                    <div className="hidden sm:block truncate text-[10px] opacity-80">{s.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {/* STEP 1: FOTO LJK */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border-2 border-dashed border-teal-300 bg-teal-50/40 p-5 flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <div className="inline-flex items-center gap-1.5 rounded-md bg-teal-100 px-2.5 py-1 text-[11px] font-semibold text-teal-900">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Otomatis Baca Semua Jenis Soal
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      Foto atau Pilih Blanko LJK
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-600">
                      Begitu foto diunggah, AI langsung mengenali bagian soal, rentang nomor, serta jenis opsi (PG A–D/A–E, PG Kompleks 1–4, Benar/Salah, Menjodohkan, Isian Singkat, &amp; Uraian).
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="cursor-pointer inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-3 text-xs font-semibold text-white hover:bg-teal-800 shadow-xs">
                        <Camera className="h-4 w-4" aria-hidden="true" />
                        Foto Pakai Kamera HP
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={handleFilePicked}
                          className="sr-only"
                        />
                      </label>

                      <label className="cursor-pointer inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-3 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                        <Upload className="h-4 w-4 text-teal-700" aria-hidden="true" />
                        Pilih dari Galeri
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleFilePicked}
                          className="sr-only"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setRotationDeg((r) => (r + 90) % 360)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Putar Foto ({rotationDeg}°)
                      </button>

                      <button
                        type="button"
                        onClick={handleLoadSampleAsasPhoto}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
                      >
                        <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                        Uji dengan Contoh Foto Blanko ASAS
                      </button>
                    </div>
                  </div>
                </div>

                {/* Live Camera Capture Box */}
                <div className="rounded-xl border border-slate-200 bg-slate-900 p-4 flex flex-col justify-between space-y-3 min-h-[260px]">
                  <div className="relative flex-1 overflow-hidden rounded-lg bg-slate-950 flex items-center justify-center min-h-[190px]">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className={`h-full w-full object-contain ${cameraActive ? 'block' : 'hidden'}`}
                    />
                    {!cameraActive && (
                      <div className="p-4 text-center space-y-2">
                        <Camera className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
                        <p className="text-xs text-slate-300">
                          {cameraError || 'Kamera Live (opsional untuk laptop/desktop atau langsung jepret dari browser).'}
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    {!cameraActive ? (
                      <button
                        type="button"
                        onClick={startLiveCamera}
                        className="w-full rounded-lg bg-slate-700 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-600"
                      >
                        Aktifkan Kamera Live Browser
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={stopCamera}
                          className="rounded-lg bg-slate-700 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-600"
                        >
                          Matikan
                        </button>
                        <button
                          type="button"
                          onClick={captureLivePhoto}
                          className="flex-1 rounded-lg bg-teal-600 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-500"
                        >
                          Jepret &amp; Scan Struktur Otomatis
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: SCAN OTOMATIS AI */}
          {step === 2 && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-12 items-center">
              <div className="md:col-span-5 rounded-xl border border-slate-200 bg-slate-100 p-2">
                {photoDataUrl && (
                  <img
                    src={photoDataUrl}
                    alt="Pratinjau blanko LJK yang dipindai"
                    className="w-full max-h-[360px] object-contain rounded-lg bg-white"
                  />
                )}
              </div>

              <div className="md:col-span-7 space-y-4">
                {scanning && (
                  <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-6 space-y-3">
                    <div className="flex items-center gap-3">
                      <Loader2 className="h-6 w-6 animate-spin text-teal-700 shrink-0" aria-hidden="true" />
                      <div>
                        <h3 className="font-display text-base font-bold text-teal-950">
                          AI Sedang Membaca Struktur Blanko LJK...
                        </h3>
                        <p className="text-xs text-teal-800 mt-0.5">
                          Mendeteksi kop ujian, bagian soal (I/II/III), rentang nomor, serta jenis opsi jawaban.
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-2 text-[11px] text-teal-900">
                      <div className="rounded-lg bg-white/80 px-3 py-2 border border-teal-100">
                        • Identifikasi Kop &amp; Mapel
                      </div>
                      <div className="rounded-lg bg-white/80 px-3 py-2 border border-teal-100">
                        • Deteksi Rentang Nomor
                      </div>
                      <div className="rounded-lg bg-white/80 px-3 py-2 border border-teal-100">
                        • Klasifikasi PG / Kompleks / B-S
                      </div>
                      <div className="rounded-lg bg-white/80 px-3 py-2 border border-teal-100">
                        • Deteksi Menjodohkan / Isian / Uraian
                      </div>
                    </div>
                  </div>
                )}

                {!scanning && scanError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3">
                    <div className="flex items-start gap-2.5 text-red-800">
                      <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
                      <div className="space-y-1">
                        <h3 className="font-display text-sm font-bold">
                          Pemindaian AI Belum Berhasil
                        </h3>
                        <p className="text-xs leading-relaxed">{scanError}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        Foto Ulang LJK
                      </button>
                      {photoDataUrl && (
                        <button
                          type="button"
                          onClick={() => void runAiStructureScan(photoDataUrl, photoMimeType)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                        >
                          <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />
                          Coba Scan Ulang AI
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleFallbackManualStructure}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-white px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50"
                      >
                        Atur Struktur Manual → Tulis Kunci
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 3: TULIS KUNCI MENYESUAIKAN HASIL FOTO */}
          {step === 3 && (
            <div className="space-y-5">
              {/* Summary Banner */}
              <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h3 className="font-display text-sm font-bold text-emerald-950">
                      Struktur LJK Berhasil Dibaca ({sections.length} Bagian · {questions.length} Nomor Soal)
                    </h3>
                    <p className="text-xs text-emerald-900 mt-0.5">{summaryNote}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowStructureEditor((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
                  >
                    {showStructureEditor ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        Tutup Editor Struktur
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        Sesuaikan Struktur Soal
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Ganti Foto
                  </button>
                </div>
              </div>

              {/* Optional Collapsible Section Structure Editor */}
              {showStructureEditor && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-display text-xs font-bold uppercase tracking-wide text-slate-700">
                      Sesuaikan Bagian Soal &amp; Rentang Nomor
                    </h4>
                    <button
                      type="button"
                      onClick={handleAddSection}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                      Tambah Bagian
                    </button>
                  </div>

                  <div className="space-y-2">
                    {sections.map((sec, sIdx) => (
                      <div
                        key={sec.id}
                        className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-12 items-end"
                      >
                        <div className="sm:col-span-1">
                          <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                            Label
                          </label>
                          <input
                            type="text"
                            value={sec.sectionLabel}
                            onChange={(e) =>
                              updateSectionField(sIdx, { sectionLabel: e.target.value })
                            }
                            className="w-full rounded border border-slate-200 px-2 py-1.5 text-xs font-bold text-slate-800"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                            Judul Bagian
                          </label>
                          <input
                            type="text"
                            value={sec.title}
                            onChange={(e) => updateSectionField(sIdx, { title: e.target.value })}
                            className="w-full rounded border border-slate-200 px-2 py-1.5 text-xs text-slate-800"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                            Jenis Soal
                          </label>
                          <select
                            value={sec.questionType}
                            onChange={(e) =>
                              updateSectionField(sIdx, {
                                questionType: e.target.value as QuestionType,
                              })
                            }
                            className="w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                          >
                            <option value="pg_single">Pilihan Ganda (1 Jawaban)</option>
                            <option value="pg_complex">PG Kompleks (&gt;1 Jawaban)</option>
                            <option value="true_false">Benar / Salah</option>
                            <option value="matching">Menjodohkan</option>
                            <option value="short_answer">Isian Singkat</option>
                            <option value="essay">Uraian / Esai</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                            Format Opsi
                          </label>
                          <select
                            value={sec.optionFormat}
                            onChange={(e) =>
                              updateSectionField(sIdx, {
                                optionFormat: e.target.value as LjkSectionConfig['optionFormat'],
                              })
                            }
                            className="w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                          >
                            <option value="ABCD">A – D</option>
                            <option value="ABCDE">A – E</option>
                            <option value="1234">1 – 4</option>
                            <option value="12345">1 – 5</option>
                            <option value="BS">Benar / Salah</option>
                            <option value="MATCH">Pasangan (A–E/Teks)</option>
                            <option value="TEXT">Teks / Uraian</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2 grid grid-cols-2 gap-1.5">
                          <div>
                            <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                              Dari No
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={200}
                              value={sec.startNumber}
                              onChange={(e) =>
                                updateSectionField(sIdx, {
                                  startNumber: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className="w-full rounded border border-slate-200 px-2 py-1.5 text-xs font-mono text-slate-800"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                              Sampai
                            </label>
                            <input
                              type="number"
                              min={sec.startNumber}
                              max={250}
                              value={sec.endNumber}
                              onChange={(e) =>
                                updateSectionField(sIdx, {
                                  endNumber: Math.max(sec.startNumber, Number(e.target.value) || sec.startNumber),
                                })
                              }
                              className="w-full rounded border border-slate-200 px-2 py-1.5 text-xs font-mono text-slate-800"
                            />
                          </div>
                        </div>
                        <div className="sm:col-span-1 flex justify-end">
                          {sections.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveSection(sIdx)}
                              aria-label="Hapus bagian"
                              className="rounded border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Template Identity + Photo Reference */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
                <div className="lg:col-span-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  {photoDataUrl && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-600">
                          Referensi Foto LJK
                        </span>
                        <button
                          type="button"
                          onClick={() => setPhotoZoomOpen((z) => !z)}
                          className="text-[11px] font-semibold text-teal-700 hover:underline"
                        >
                          {photoZoomOpen ? 'Perkecil' : 'Perbesar Foto'}
                        </button>
                      </div>
                      <img
                        src={photoDataUrl}
                        alt="Foto LJK referensi tulis kunci"
                        onClick={() => setPhotoZoomOpen((z) => !z)}
                        className={`w-full cursor-pointer rounded-lg border border-slate-200 bg-white object-contain transition-all ${
                          photoZoomOpen ? 'max-h-[460px]' : 'max-h-[180px]'
                        }`}
                      />
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Nama Template LJK
                      </label>
                      <input
                        type="text"
                        value={templateName}
                        onChange={(e) => setTemplateName(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Mata Pelajaran
                      </label>
                      <select
                        value={KEMENDIKDASMEN_SUBJECTS.includes(subject) ? subject : 'CUSTOM'}
                        onChange={(e) => {
                          if (e.target.value !== 'CUSTOM') setSubject(e.target.value);
                        }}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 mb-1"
                      >
                        {KEMENDIKDASMEN_SUBJECTS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                        <option value="CUSTOM">Kustom ({subject})</option>
                      </select>
                      {!KEMENDIKDASMEN_SUBJECTS.includes(subject) && (
                        <input
                          type="text"
                          value={subject}
                          onChange={(e) => setSubject(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                        />
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Kelas
                        </label>
                        <input
                          type="text"
                          value={className}
                          onChange={(e) => setClassName(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          KKM
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={passingScore}
                          onChange={(e) =>
                            setPassingScore(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                          }
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Adaptive Answer Key Writing Form */}
                <div className="lg:col-span-8 space-y-4">
                  {sections.map((sec) => {
                    const secQuestions = questions
                      .map((q, globalIdx) => ({ q, globalIdx }))
                      .filter(({ q }) => q.sectionId === sec.id);

                    const optLetters = getOptionLettersForFormat(sec.optionFormat);
                    const isTextOnly =
                      sec.questionType === 'short_answer' || sec.questionType === 'essay';

                    return (
                      <div
                        key={sec.id}
                        className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex rounded bg-teal-700 px-2 py-0.5 font-mono text-xs font-bold text-white">
                              {sec.sectionLabel}
                            </span>
                            <span className="font-display text-sm font-bold text-slate-900">
                              {sec.title}
                            </span>
                            <span className="text-xs text-slate-500">
                              (No. {sec.startNumber}–{sec.endNumber})
                            </span>
                          </div>
                          <span className="rounded bg-slate-200/70 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            {getQuestionTypeLabel(sec.questionType)}
                            {sec.allowMultipleAnswers ? ' · >1 Jawaban' : ''}
                          </span>
                        </div>

                        <div className="p-3 sm:p-4">
                          {isTextOnly ? (
                            <div className="space-y-2.5">
                              {secQuestions.map(({ q, globalIdx }) => (
                                <div
                                  key={`${sec.id}-${q.number}`}
                                  className="flex flex-col gap-2 sm:flex-row sm:items-center rounded-lg border border-slate-200 bg-slate-50/50 p-2.5"
                                >
                                  <span className="w-10 shrink-0 font-mono text-xs font-bold text-slate-700">
                                    No. {q.displayNumber ?? q.number}
                                  </span>
                                  <input
                                    type="text"
                                    placeholder={
                                      sec.questionType === 'essay'
                                        ? 'Tulis poin kunci / rubrik uraian...'
                                        : 'Tulis kunci jawaban singkat...'
                                    }
                                    value={q.correctTextAnswer ?? ''}
                                    onChange={(e) =>
                                      updateQuestionTextOrWeight(globalIdx, {
                                        correctTextAnswer: e.target.value,
                                      })
                                    }
                                    className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                                  />
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span className="text-[11px] text-slate-500">Bobot:</span>
                                    <input
                                      type="number"
                                      min={1}
                                      max={50}
                                      value={q.weight}
                                      onChange={(e) =>
                                        updateQuestionTextOrWeight(globalIdx, {
                                          weight: Math.max(1, Number(e.target.value) || 1),
                                        })
                                      }
                                      className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1 text-center font-mono text-xs text-slate-900"
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {secQuestions.map(({ q, globalIdx }) => {
                                const selectedList = getQuestionCorrectOptions(q);
                                return (
                                  <div
                                    key={`${sec.id}-${q.number}`}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2"
                                  >
                                    <span className="font-mono text-xs font-bold text-slate-700 w-9">
                                      No.{String(q.displayNumber ?? q.number).padStart(2, '0')}
                                    </span>

                                    {sec.questionType === 'true_false' ? (
                                      <div className="flex items-center gap-1.5">
                                        {(['A', 'B'] as OptionLetter[]).map((opt) => {
                                          const active = selectedList.includes(opt);
                                          return (
                                            <button
                                              key={opt}
                                              type="button"
                                              onClick={() => toggleBubbleAnswer(globalIdx, opt)}
                                              className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                                                active
                                                  ? opt === 'A'
                                                    ? 'bg-emerald-700 text-white'
                                                    : 'bg-rose-700 text-white'
                                                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                                              }`}
                                            >
                                              {opt === 'A' ? 'Benar' : 'Salah'}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    ) : (
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        {optLetters.map((opt) => {
                                          const active = selectedList.includes(opt);
                                          const label = getOptionDisplayLabel(opt, q.optionType);
                                          return (
                                            <button
                                              key={opt}
                                              type="button"
                                              onClick={() => toggleBubbleAnswer(globalIdx, opt)}
                                              className={`h-7 w-7 rounded-full font-mono text-xs font-bold transition ${
                                                active
                                                  ? 'bg-teal-700 text-white shadow-xs'
                                                  : 'border border-slate-300 bg-white text-slate-700 hover:border-teal-500'
                                              }`}
                                            >
                                              {label}
                                            </button>
                                          );
                                        })}
                                        {sec.questionType === 'matching' && (
                                          <input
                                            type="text"
                                            placeholder="Atau ketik pasangan"
                                            value={q.correctTextAnswer ?? ''}
                                            onChange={(e) =>
                                              updateQuestionTextOrWeight(globalIdx, {
                                                correctTextAnswer: e.target.value,
                                              })
                                            }
                                            className="w-28 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800"
                                          />
                                        )}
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
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3.5 sm:px-6">
          <div className="text-xs text-slate-500">
            {step === 1 && 'Langkah 1 dari 3 — Ambil atau unggah foto blanko LJK.'}
            {step === 2 && 'Langkah 2 dari 3 — Memindai struktur LJK dengan AI.'}
            {step === 3 &&
              `Langkah 3 dari 3 — Tulis kunci untuk ${questions.length} soal (${sections.length} bagian).`}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Batal
            </button>

            {step === 3 && (
              <>
                <button
                  type="button"
                  onClick={() => handleSaveFinalTemplate(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-white px-4 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50"
                >
                  Simpan &amp; Kelola Template
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveFinalTemplate(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  Simpan &amp; Mulai Scan LJK Siswa
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
