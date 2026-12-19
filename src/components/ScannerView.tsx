import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  FileImage,
  FileSpreadsheet,
  HardDrive,
  Lightbulb,
  Pencil,
  Plus,
  RefreshCw,
  RotateCw,
  ScanLine,
  Search,
  Trash2,
  Upload,
  UserCheck,
  Users,
  VideoOff,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type {
  AnswerSelection,
  LjkTemplate,
  OptionLetter,
  RosterStudent,
  StudentSubmission,
} from '../types/ljk';
import { JUNIOR_HIGH_CLASS_OPTIONS } from '../data/seedData';
import { normalizeClassName } from '../utils/csvImporter';
import {
  OPTION_LETTERS,
  formatQuestionKeyDisplay,
  getOptionDisplayLabel,
  getQuestionCorrectOptions,
  getQuestionDisplayLabel,
  gradeAnswers,
  isAnswerOptionSelected,
  isSelectionCorrect,
} from '../utils/scoring';
import {
  analyzeOmrBuffer,
  type OmrScanResult,
  type PixelBuffer,
} from '../utils/omrEngine';
import { HelpTooltip } from './HelpTooltip';
import { PWAInstallButton } from './PWAInstallButton';
import { RosterImportModal } from './RosterImportModal';
import { ScanTipsModal } from './ScanTipsModal';

interface ScannerViewProps {
  template: LjkTemplate;
  submissions: StudentSubmission[];
  rosterStudents: RosterStudent[];
  onUpdateRosterStudents: (next: RosterStudent[]) => void;
  onSaveSubmission: (submission: StudentSubmission) => void;
  onGoToRecap: () => void;
  onGoToBackup?: () => void;
}

type ScanMode = 'camera' | 'upload';

const OFFLINE_NOTIF_DISMISSED_KEY = 'koreksiljk_dismiss_home_offline_notif';

export const ScannerView: React.FC<ScannerViewProps> = ({
  template,
  submissions,
  rosterStudents,
  onUpdateRosterStudents,
  onSaveSubmission,
  onGoToRecap,
  onGoToBackup,
}) => {
  const isOnline = useOnlineStatus();
  const [showOfflineNotice, setShowOfflineNotice] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(OFFLINE_NOTIF_DISMISSED_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [mode, setMode] = useState<ScanMode>('upload');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  const [sensitivity, setSensitivity] = useState<number>(28); // 15..50 (%)
  const [rotationDeg, setRotationDeg] = useState<number>(0);

  const [scanResult, setScanResult] = useState<OmrScanResult | null>(null);
  const [editedAnswers, setEditedAnswers] = useState<AnswerSelection[]>([]);
  const [scanSource, setScanSource] = useState<StudentSubmission['source']>('upload');

  const initialClass = useMemo(() => {
    const norm = normalizeClassName(template.className, '');
    return JUNIOR_HIGH_CLASS_OPTIONS.includes(norm) ? norm : '7A';
  }, [template.className]);

  const [selectedRosterClass, setSelectedRosterClass] = useState<string>(initialClass);
  const [rosterSearch, setRosterSearch] = useState<string>('');
  const [selectedRosterStudentId, setSelectedRosterStudentId] = useState<string | null>(null);
  const [rosterModalOpen, setRosterModalOpen] = useState(false);
  const [scanTipsOpen, setScanTipsOpen] = useState(false);

  // Inline CRUD state for roster students
  const [addingRosterStudent, setAddingRosterStudent] = useState(false);
  const [newRosterAbsen, setNewRosterAbsen] = useState('');
  const [newRosterNis, setNewRosterNis] = useState('');
  const [newRosterName, setNewRosterName] = useState('');
  const [newRosterClass, setNewRosterClass] = useState(initialClass);

  const [editingRosterId, setEditingRosterId] = useState<string | null>(null);
  const [editRosterAbsen, setEditRosterAbsen] = useState('');
  const [editRosterNis, setEditRosterNis] = useState('');
  const [editRosterName, setEditRosterName] = useState('');
  const [editRosterClass, setEditRosterClass] = useState('');
  const [confirmDeleteRosterId, setConfirmDeleteRosterId] = useState<string | null>(null);

  const [studentName, setStudentName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [attendanceNumber, setAttendanceNumber] = useState('');
  const [className, setClassName] = useState(template.className);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastBufferRef = useRef<PixelBuffer | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    const norm = normalizeClassName(template.className, '');
    if (JUNIOR_HIGH_CLASS_OPTIONS.includes(norm)) {
      setSelectedRosterClass(norm);
      setClassName(norm);
    } else {
      setClassName(template.className);
    }
  }, [template.id, template.className]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const extraRosterClasses = useMemo(() => {
    const standard = new Set(JUNIOR_HIGH_CLASS_OPTIONS);
    const extras = new Set<string>();
    for (const s of rosterStudents) {
      if (s.className && !standard.has(s.className)) {
        extras.add(s.className);
      }
    }
    return Array.from(extras).sort((a, b) => a.localeCompare(b, 'id'));
  }, [rosterStudents]);

  const classStudentCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of rosterStudents) {
      counts.set(s.className, (counts.get(s.className) ?? 0) + 1);
    }
    return counts;
  }, [rosterStudents]);

  const studentsInSelectedClass = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return rosterStudents
      .filter((s) => s.className === selectedRosterClass)
      .filter((s) => {
        if (!q) return true;
        return (
          s.studentName.toLowerCase().includes(q) ||
          s.studentId.toLowerCase().includes(q) ||
          s.attendanceNumber.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const na = Number(a.attendanceNumber);
        const nb = Number(b.attendanceNumber);
        if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
        return a.studentName.localeCompare(b.studentName, 'id');
      });
  }, [rosterStudents, selectedRosterClass, rosterSearch]);

  const correctedKeysForTemplate = useMemo(() => {
    const keys = new Set<string>();
    for (const sub of submissions) {
      if (sub.studentId) keys.add(`${sub.className}::id::${sub.studentId.trim()}`);
      if (sub.studentName) keys.add(`${sub.className}::name::${sub.studentName.trim().toLowerCase()}`);
    }
    return keys;
  }, [submissions]);

  const isRosterStudentCorrected = useCallback(
    (st: RosterStudent) =>
      correctedKeysForTemplate.has(`${st.className}::id::${st.studentId.trim()}`) ||
      correctedKeysForTemplate.has(`${st.className}::name::${st.studentName.trim().toLowerCase()}`),
    [correctedKeysForTemplate]
  );

  const handleSelectRosterClass = (cls: string) => {
    setSelectedRosterClass(cls);
    setClassName(cls);
    setNewRosterClass(cls);
    setSelectedRosterStudentId(null);
    setRosterSearch('');
    setEditingRosterId(null);
    setConfirmDeleteRosterId(null);
    setFormError(null);
  };

  const handlePickRosterStudent = (st: RosterStudent) => {
    setSelectedRosterStudentId(st.id);
    setStudentName(st.studentName);
    setStudentId(st.studentId);
    setAttendanceNumber(st.attendanceNumber);
    setClassName(st.className);
    setFormError(null);
    setSavedNotice(null);
  };

  const handleAddRosterStudent = () => {
    const nameTrim = newRosterName.trim();
    if (!nameTrim) return;
    const targetCls = normalizeClassName(newRosterClass || selectedRosterClass, selectedRosterClass);
    const sameClassCount = rosterStudents.filter((s) => s.className === targetCls).length;
    const nextAbsen = newRosterAbsen.trim() || String(sameClassCount + 1).padStart(2, '0');
    const nextNis = newRosterNis.trim() || `${targetCls}-${String(sameClassCount + 1).padStart(3, '0')}`;
    const created: RosterStudent = {
      id: `ros-${targetCls.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      studentName: nameTrim,
      studentId: nextNis,
      attendanceNumber: nextAbsen,
      className: targetCls,
    };
    onUpdateRosterStudents([...rosterStudents, created]);
    setSelectedRosterClass(targetCls);
    handlePickRosterStudent(created);
    setNewRosterAbsen('');
    setNewRosterNis('');
    setNewRosterName('');
    setAddingRosterStudent(false);
  };

  const startEditRosterStudent = (st: RosterStudent) => {
    setEditingRosterId(st.id);
    setEditRosterAbsen(st.attendanceNumber);
    setEditRosterNis(st.studentId);
    setEditRosterName(st.studentName);
    setEditRosterClass(st.className);
    setConfirmDeleteRosterId(null);
  };

  const handleSaveEditRosterStudent = () => {
    if (!editingRosterId || !editRosterName.trim()) return;
    const targetCls = normalizeClassName(editRosterClass || selectedRosterClass, selectedRosterClass);
    const updatedList = rosterStudents.map((st) =>
      st.id === editingRosterId
        ? {
            ...st,
            studentName: editRosterName.trim(),
            studentId: editRosterNis.trim() || st.studentId,
            attendanceNumber: editRosterAbsen.trim() || st.attendanceNumber,
            className: targetCls,
          }
        : st
    );
    onUpdateRosterStudents(updatedList);
    if (selectedRosterStudentId === editingRosterId) {
      setStudentName(editRosterName.trim());
      setStudentId(editRosterNis.trim() || studentId);
      setAttendanceNumber(editRosterAbsen.trim() || attendanceNumber);
      setClassName(targetCls);
    }
    setEditingRosterId(null);
  };

  const handleDeleteRosterStudent = (id: string) => {
    onUpdateRosterStudents(rosterStudents.filter((st) => st.id !== id));
    if (selectedRosterStudentId === id) {
      setSelectedRosterStudentId(null);
    }
    if (editingRosterId === id) {
      setEditingRosterId(null);
    }
    setConfirmDeleteRosterId(null);
  };

  const drawScanOverlay = useCallback(
    (sourceCanvas: HTMLCanvasElement, result: OmrScanResult) => {
      const preview = previewCanvasRef.current;
      if (!preview) return;
      preview.width = sourceCanvas.width;
      preview.height = sourceCanvas.height;
      const ctx = preview.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(sourceCanvas, 0, 0);

      // Draw detected fiducial corner crosshairs
      const { tl, tr, bl, br } = result.corners;
      ctx.save();
      ctx.strokeStyle = result.markersDetected ? '#0d9488' : '#d97706';
      ctx.lineWidth = Math.max(2, preview.width * 0.003);

      // Bounding quad
      ctx.beginPath();
      ctx.moveTo(tl.x, tl.y);
      ctx.lineTo(tr.x, tr.y);
      ctx.lineTo(br.x, br.y);
      ctx.lineTo(bl.x, bl.y);
      ctx.closePath();
      ctx.stroke();

      for (const pt of [tl, tr, bl, br]) {
        ctx.fillStyle = result.markersDetected ? '#0d9488' : '#d97706';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(6, preview.width * 0.008), 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw bubble detection indicators
      const rMarker = Math.max(8, preview.width * 0.012);
      for (const qRes of result.questions) {
        const qItem = template.questions[qRes.questionNumber - 1];
        const keyOpts = getQuestionCorrectOptions(qItem);
        const isCorrect = isSelectionCorrect(qRes.selected, qItem);
        for (const b of qRes.bubbles) {
          if (b.isMarked) {
            const optIsExpected = keyOpts.includes(b.option);
            ctx.strokeStyle =
              qRes.selected === 'MULTIPLE'
                ? '#d97706'
                : qItem?.allowMultipleAnswers
                  ? optIsExpected
                    ? '#16a34a'
                    : '#dc2626'
                  : isCorrect
                    ? '#16a34a'
                    : '#dc2626';
            ctx.lineWidth = Math.max(2.5, preview.width * 0.0032);
            ctx.beginPath();
            ctx.arc(b.pixelX, b.pixelY, rMarker, 0, Math.PI * 2);
            ctx.stroke();
          } else if (keyOpts.includes(b.option) && !isSelectionCorrect(qRes.selected, qItem)) {
            // Dashed ring showing correct answer key when student missed it
            ctx.setLineDash([4, 3]);
            ctx.strokeStyle = '#0284c7';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(b.pixelX, b.pixelY, rMarker * 0.95, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      }
      ctx.restore();
    },
    [template]
  );

  const runOmrOnSourceCanvas = useCallback(
    (source: HTMLCanvasElement, srcType: StudentSubmission['source'], sensPercent: number) => {
      const ctx = source.getContext('2d');
      if (!ctx) return;
      const imgData = ctx.getImageData(0, 0, source.width, source.height);
      const buf: PixelBuffer = {
        width: imgData.width,
        height: imgData.height,
        data: imgData.data,
      };
      lastBufferRef.current = buf;
      const res = analyzeOmrBuffer(buf, template, sensPercent / 100);
      setScanResult(res);
      setEditedAnswers([...res.answers]);
      setScanSource(srcType);
      setSavedNotice(null);
      setFormError(null);
      drawScanOverlay(source, res);
    },
    [template, drawScanOverlay]
  );

  // Re-run OMR when sensitivity slider adjusts if we already have a captured buffer
  useEffect(() => {
    if (!lastBufferRef.current || !sourceCanvasRef.current) return;
    const res = analyzeOmrBuffer(lastBufferRef.current, template, sensitivity / 100);
    setScanResult(res);
    setEditedAnswers([...res.answers]);
    drawScanOverlay(sourceCanvasRef.current, res);
  }, [sensitivity, template, drawScanOverlay]);

  const startCamera = async (facing: 'environment' | 'user' = facingMode) => {
    setCameraError(null);
    stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Browser atau perangkat ini tidak menyediakan akses kamera langsung. Gunakan mode Upload Foto LJK.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 1600 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setCameraError(
        'Izin kamera ditolak atau kamera tidak ditemukan. Gunakan mode Upload Foto LJK untuk memilih file gambar lembar jawaban.'
      );
    }
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = sourceCanvasRef.current ?? document.createElement('canvas');
    sourceCanvasRef.current = canvas;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    runOmrOnSourceCanvas(canvas, 'camera', sensitivity);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      const canvas = sourceCanvasRef.current ?? document.createElement('canvas');
      sourceCanvasRef.current = canvas;
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);

      if (rotationDeg % 180 !== 0) {
        canvas.width = h;
        canvas.height = w;
      } else {
        canvas.width = w;
        canvas.height = h;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotationDeg * Math.PI) / 180);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();

      runOmrOnSourceCanvas(canvas, 'upload', sensitivity);
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
    e.target.value = '';
  };

  const handleOverrideAnswer = (qIndex: number, value: OptionLetter) => {
    const q = template.questions[qIndex];
    setEditedAnswers((prev) => {
      const next = [...prev];
      const current = next[qIndex] ?? null;
      if (q?.allowMultipleAnswers) {
        const arr: OptionLetter[] = Array.isArray(current)
          ? current
          : typeof current === 'string' && OPTION_LETTERS.includes(current as OptionLetter)
            ? [current as OptionLetter]
            : [];
        const updated: OptionLetter[] = arr.includes(value)
          ? arr.filter((o) => o !== value)
          : OPTION_LETTERS.filter((o) => arr.includes(o) || o === value);
        next[qIndex] = updated.length > 0 ? updated : null;
      } else {
        next[qIndex] = current === value ? null : value;
      }
      return next;
    });
    setSavedNotice(null);
  };

  const activeAnswers = editedAnswers.length === template.questionCount ? editedAnswers : [];
  const liveGrade = gradeAnswers(activeAnswers, template);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentName.trim()) {
      setFormError('Nama siswa wajib diisi sebelum menyimpan hasil koreksi.');
      return;
    }
    if (!studentId.trim()) {
      setFormError('NIS atau nomor peserta wajib diisi.');
      return;
    }
    if (activeAnswers.length !== template.questionCount) {
      setFormError('Jalankan scan atau unggah lembar jawaban terlebih dahulu.');
      return;
    }

    const newSub: StudentSubmission = {
      id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      templateId: template.id,
      studentName: studentName.trim(),
      studentId: studentId.trim(),
      attendanceNumber: attendanceNumber.trim() || undefined,
      className: className.trim() || template.className,
      scannedAt: new Date().toISOString(),
      source: scanSource,
      answers: activeAnswers,
      correctCount: liveGrade.correctCount,
      wrongCount: liveGrade.wrongCount,
      blankCount: liveGrade.blankCount,
      multipleCount: liveGrade.multipleCount,
      rawScore: liveGrade.rawScore,
      confidenceScore: scanResult?.averageConfidence ?? 95,
    };

    onSaveSubmission(newSub);
    setFormError(null);
    setSavedNotice(`Hasil koreksi untuk ${newSub.studentName} (Skor ${newSub.rawScore}) berhasil disimpan ke Rekap.`);
  };

  const activeOptions: OptionLetter[] = OPTION_LETTERS.slice(0, template.optionCount);

  const dismissOfflineNotice = () => {
    setShowOfflineNotice(false);
    try {
      sessionStorage.setItem(OFFLINE_NOTIF_DISMISSED_KEY, '1');
    } catch {
      // ignore sessionStorage failures
    }
  };

  return (
    <div className="space-y-6">
      {(showOfflineNotice || !isOnline) && (
        <div
          role="status"
          className={`flex flex-col gap-3 rounded-xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${
            isOnline
              ? 'border-teal-200 bg-teal-50/70 text-teal-950'
              : 'border-amber-300 bg-amber-50 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {isOnline ? (
              <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
            ) : (
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            )}
            <div className="text-xs leading-relaxed">
              <div className="font-semibold">
                {isOnline
                  ? 'Bisa Koreksi Offline — Scan & Simpan Nilai Tanpa Internet'
                  : 'Sedang Offline — Koreksi LJK Tetap Berjalan Normal'}
              </div>
              <p className={isOnline ? 'text-teal-900/80' : 'text-amber-900/90'}>
                {isOnline
                  ? 'Pemindaian kamera/foto OMR, perhitungan nilai sesuai bentuk soal, dan penyimpanan hasil scan bekerja langsung di perangkat tanpa koneksi internet, serta siap diunggah ke cloud kapan saja.'
                  : 'Anda dapat terus memindai LJK dan menyimpan nilai siswa ke memori perangkat. Perubahan otomatis siap diunggah ke cloud saat perangkat kembali online.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
            <PWAInstallButton compact label="Instal di HP / Tablet" />
            {onGoToBackup && (
              <button
                type="button"
                onClick={onGoToBackup}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  isOnline
                    ? 'border-teal-300 bg-white text-teal-800 hover:bg-teal-100'
                    : 'border-amber-300 bg-white text-amber-900 hover:bg-amber-100'
                }`}
              >
                Kelola Offline &amp; Cloud
              </button>
            )}
            {isOnline && (
              <button
                type="button"
                onClick={dismissOfflineNotice}
                aria-label="Tutup notifikasi mode koreksi offline"
                className="rounded-lg p-1.5 text-teal-700 hover:bg-teal-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Scan Kamera & Koreksi OMR
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Template aktif: <span className="font-medium text-slate-900">{template.name}</span> ·{' '}
            <span className="tabular-nums">{template.questionCount} soal</span> ·{' '}
            {template.layoutPreset === 'mojokerto_asas'
              ? 'Bag. I (A–D) & II (1–4)'
              : `Opsi A–${activeOptions[activeOptions.length - 1]}`}{' '}
            · KKM <span className="tabular-nums">{template.passingScore}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setScanTipsOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 whitespace-nowrap shrink-0 transition-colors"
          >
            <Lightbulb className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            Tips Scan Optimal
          </button>

          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('camera');
                startCamera(facingMode);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                mode === 'camera'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              Kamera Live
            </button>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setMode('upload');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                mode === 'upload'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Upload Foto LJK
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-Zone Scanner Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left Zone: Camera / Upload / OMR Vision Stage */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          {mode === 'camera' && (
            <div className="space-y-3">
              <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-900 aspect-[3/4] max-h-[520px] flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className={`h-full w-full object-contain ${cameraActive ? 'block' : 'hidden'}`}
                />
                {cameraActive && (
                  <div className="pointer-events-none absolute inset-6 border-2 border-dashed border-teal-400/80 rounded-md">
                    <span className="absolute -top-6 left-0 text-xs font-medium text-white bg-slate-900/75 px-2 py-0.5 rounded">
                      Posisikan 4 kotak hitam sudut LJK di dalam bingkai
                    </span>
                  </div>
                )}
                {!cameraActive && (
                  <div className="p-6 text-center max-w-md space-y-3">
                    <VideoOff className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
                    <p className="text-sm font-medium text-white">
                      {cameraError || 'Menghubungkan ke kamera perangkat...'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => startCamera(facingMode)}
                        className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 whitespace-nowrap shrink-0"
                      >
                        Coba Aktifkan Kamera
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          stopCamera();
                          setMode('upload');
                        }}
                        className="rounded-lg bg-slate-700 px-4 py-2 text-xs font-medium text-white hover:bg-slate-600 whitespace-nowrap shrink-0"
                      >
                        Upload Foto LJK
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const next = facingMode === 'environment' ? 'user' : 'environment';
                    setFacingMode(next);
                    startCamera(next);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Putar Kamera ({facingMode === 'environment' ? 'Belakang' : 'Depan'})
                </button>
                <button
                  type="button"
                  disabled={!cameraActive}
                  onClick={captureFromCamera}
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <ScanLine className="h-4 w-4" aria-hidden="true" />
                  Ambil Foto & Koreksi OMR
                </button>
              </div>
            </div>
          )}

          {mode === 'upload' && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4">
              <div className="flex items-center gap-3">
                <FileImage className="h-6 w-6 text-teal-700 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    Pilih foto atau hasil scan LJK (JPG, PNG, WEBP)
                  </p>
                  <p className="text-xs text-slate-500">
                    Pastikan keempat kotak penanda hitam di sudut lembar jawaban terlihat jelas.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRotationDeg((r) => (r + 90) % 360)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Putar {rotationDeg}°
                </button>
                <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-white px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50 whitespace-nowrap shrink-0">
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  Kamera HP
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleImageUpload}
                    className="sr-only"
                  />
                </label>
                <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Pilih Gambar LJK
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Sensitivity calibration slider */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-t border-slate-100 pt-3">
            <div className="flex items-center gap-2 flex-1">
              <label
                htmlFor="omr-sensitivity"
                className="text-xs font-medium text-slate-700 whitespace-nowrap"
              >
                Ambang Kepekatan Arsiran: <span className="font-mono tabular-nums font-semibold">{sensitivity}%</span>
              </label>
              <HelpTooltip
                title="Ambang Kepekatan Arsiran"
                content="Turunkan persentase (18–24%) bila siswa mengarsir tipis dengan pensil, atau naikkan (30–40%) bila coretan tipis tidak sengaja terbaca."
              />
              <input
                id="omr-sensitivity"
                type="range"
                min={15}
                max={48}
                step={1}
                value={sensitivity}
                onChange={(e) => setSensitivity(Number(e.target.value))}
                className="w-full max-w-xs accent-teal-700"
              />
            </div>
            {scanResult && (
              <div className="flex items-center gap-3 text-xs text-slate-600 tabular-nums">
                <span>
                  Penanda Sudut:{' '}
                  <strong className={scanResult.markersDetected ? 'text-emerald-700' : 'text-amber-700'}>
                    {scanResult.markersDetected ? '4/4 Terkalibrasi' : 'Estimasi Margin'}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>Keyakinan {scanResult.averageConfidence}%</span>
                <span aria-hidden="true">·</span>
                <span>{scanResult.processingMs} ms</span>
              </div>
            )}
          </div>

          {/* Visual OMR Detection Overlay Canvas */}
          <div className="rounded-lg border border-slate-200 bg-slate-100 p-3 flex flex-col items-center justify-center">
            {!scanResult && (
              <div className="w-full py-12 px-4 text-center space-y-2">
                <FileImage className="mx-auto h-9 w-9 text-slate-400" aria-hidden="true" />
                <p className="text-xs font-semibold text-slate-700">
                  Belum ada lembar LJK yang dipindai
                </p>
                <p className="text-[11px] text-slate-500 max-w-sm mx-auto">
                  Pilih gambar/foto LJK di atas atau beralih ke Kamera Live, lalu pilih nama siswa pada daftar kelas untuk menyimpan nilai nyata.
                </p>
              </div>
            )}
            <canvas
              ref={previewCanvasRef}
              data-testid="omr-preview-canvas"
              className={`max-h-[540px] w-auto max-w-full rounded border border-slate-200 bg-white shadow-xs ${
                scanResult ? 'block' : 'hidden'
              }`}
            />
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-emerald-600" />
                Jawaban Benar
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-red-600" />
                Jawaban Salah
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-sky-600" />
                Kunci Seharusnya
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-amber-600" />
                Isian Ganda
              </span>
            </div>
          </div>
        </div>

        {/* Right Zone: Student Identity, Live Score & Manual Verification Grid */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-5"
        >
          <div className="flex items-baseline justify-between border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Hasil Koreksi & Verifikasi
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Klik butir jawaban di bawah jika ingin mengoreksi pembacaan secara manual.
              </p>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500">Skor Mentah</div>
              <div
                data-testid="scanner-live-score"
                className="font-mono text-3xl font-bold tabular-nums text-teal-700"
              >
                {liveGrade.rawScore}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 text-center rounded-lg bg-slate-50 border border-slate-200 p-2.5 tabular-nums">
            <div>
              <div className="text-[11px] text-slate-500">Benar</div>
              <div className="font-mono text-sm font-bold text-emerald-700">
                {liveGrade.correctCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Salah</div>
              <div className="font-mono text-sm font-bold text-red-700">
                {liveGrade.wrongCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Kosong</div>
              <div className="font-mono text-sm font-bold text-slate-700">
                {liveGrade.blankCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Ganda</div>
              <div className="font-mono text-sm font-bold text-amber-700">
                {liveGrade.multipleCount}
              </div>
            </div>
          </div>

          {/* Synced Class (7A-9H) & Student Roster Picker + CRUD for LJK Correction */}
          <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-teal-950">
                <Users className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
                <span>Daftar Siswa LJK (7A – 9H)</span>
                <span className="rounded bg-teal-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-900 tabular-nums">
                  {rosterStudents.length} Siswa Nyata
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAddingRosterStudent((v) => !v);
                    setNewRosterClass(selectedRosterClass);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Tambah Siswa
                </button>
                <button
                  type="button"
                  onClick={() => setRosterModalOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                  Kelola / Excel ({rosterStudents.length})
                </button>
              </div>
            </div>

            {addingRosterStudent && (
              <div className="rounded-lg border border-teal-300 bg-white p-2.5 space-y-2">
                <div className="text-[11px] font-bold text-teal-900">
                  Tambah Siswa Baru ke Daftar Nyata
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-12 gap-1.5">
                  <input
                    type="text"
                    value={newRosterAbsen}
                    onChange={(e) => setNewRosterAbsen(e.target.value)}
                    placeholder="Absen"
                    aria-label="Absen siswa baru"
                    className="sm:col-span-2 rounded border border-slate-200 px-2 py-1 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={newRosterNis}
                    onChange={(e) => setNewRosterNis(e.target.value)}
                    placeholder="NIS"
                    aria-label="NIS siswa baru"
                    className="sm:col-span-3 rounded border border-slate-200 px-2 py-1 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={newRosterName}
                    onChange={(e) => setNewRosterName(e.target.value)}
                    placeholder="Nama lengkap siswa..."
                    aria-label="Nama lengkap siswa baru"
                    className="col-span-2 sm:col-span-5 rounded border border-slate-200 px-2 py-1 text-xs"
                  />
                  <select
                    aria-label="Kelas siswa baru"
                    value={newRosterClass}
                    onChange={(e) => setNewRosterClass(e.target.value)}
                    className="sm:col-span-2 rounded border border-slate-200 bg-white px-1.5 py-1 text-xs font-semibold"
                  >
                    {JUNIOR_HIGH_CLASS_OPTIONS.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAddingRosterStudent(false)}
                    className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={!newRosterName.trim()}
                    onClick={handleAddRosterStudent}
                    className="inline-flex items-center gap-1 rounded bg-teal-700 px-3 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 disabled:opacity-45"
                  >
                    <Check className="h-3 w-3" aria-hidden="true" />
                    Simpan Siswa
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <div className="sm:col-span-5">
                <label htmlFor="scanner-class-dropdown" className="sr-only">
                  Pilih Kelas 7A sampai 9H
                </label>
                <select
                  id="scanner-class-dropdown"
                  value={selectedRosterClass}
                  onChange={(e) => handleSelectRosterClass(e.target.value)}
                  className="w-full rounded-lg border border-teal-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                >
                  <optgroup label="Kelas VII (7A – 7H)">
                    {JUNIOR_HIGH_CLASS_OPTIONS.filter((c) => c.startsWith('7')).map((cls) => {
                      const cnt = classStudentCounts.get(cls) ?? 0;
                      return (
                        <option key={cls} value={cls}>
                          Kelas {cls}{cnt > 0 ? ` (${cnt} siswa)` : ''}
                        </option>
                      );
                    })}
                  </optgroup>
                  <optgroup label="Kelas VIII (8A – 8H)">
                    {JUNIOR_HIGH_CLASS_OPTIONS.filter((c) => c.startsWith('8')).map((cls) => {
                      const cnt = classStudentCounts.get(cls) ?? 0;
                      return (
                        <option key={cls} value={cls}>
                          Kelas {cls}{cnt > 0 ? ` (${cnt} siswa)` : ''}
                        </option>
                      );
                    })}
                  </optgroup>
                  <optgroup label="Kelas IX (9A – 9H)">
                    {JUNIOR_HIGH_CLASS_OPTIONS.filter((c) => c.startsWith('9')).map((cls) => {
                      const cnt = classStudentCounts.get(cls) ?? 0;
                      return (
                        <option key={cls} value={cls}>
                          Kelas {cls}{cnt > 0 ? ` (${cnt} siswa)` : ''}
                        </option>
                      );
                    })}
                  </optgroup>
                  {extraRosterClasses.length > 0 && (
                    <optgroup label="Kelas Lainnya">
                      {extraRosterClasses.map((cls) => (
                        <option key={cls} value={cls}>
                          Kelas {cls} ({classStudentCounts.get(cls) ?? 0} siswa)
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div className="sm:col-span-7 relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  placeholder={`Cari nama / absen di kelas ${selectedRosterClass}...`}
                  aria-label={`Cari siswa di kelas ${selectedRosterClass}`}
                  className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            {/* Students list for selected class with Pilih / Ubah / Hapus */}
            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div className="flex items-center justify-between bg-slate-50 px-3 py-1.5 border-b border-slate-200 text-[11px] text-slate-600">
                <span>
                  Daftar Siswa Kelas <strong className="text-slate-900">{selectedRosterClass}</strong>
                </span>
                <span className="font-mono tabular-nums">
                  {studentsInSelectedClass.length} siswa · Klik nama, Ubah, atau Hapus
                </span>
              </div>

              {studentsInSelectedClass.length === 0 ? (
                <div className="p-3 text-center text-xs text-slate-500 space-y-1.5">
                  <p>Belum ada daftar nama siswa untuk kelas {selectedRosterClass}.</p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setAddingRosterStudent(true);
                        setNewRosterClass(selectedRosterClass);
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:text-teal-800 underline"
                    >
                      + Tambah siswa manual
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterModalOpen(true)}
                      className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-slate-900 underline"
                    >
                      Impor dari Excel/CSV
                    </button>
                  </div>
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                  {studentsInSelectedClass.map((st) => {
                    const isSelected = selectedRosterStudentId === st.id;
                    const alreadyDone = isRosterStudentCorrected(st);
                    const isEditing = editingRosterId === st.id;
                    const isConfirmDelete = confirmDeleteRosterId === st.id;

                    if (isEditing) {
                      return (
                        <div key={st.id} className="bg-amber-50/60 p-2 space-y-1.5">
                          <div className="grid grid-cols-2 sm:grid-cols-12 gap-1.5">
                            <input
                              type="text"
                              value={editRosterAbsen}
                              onChange={(e) => setEditRosterAbsen(e.target.value)}
                              placeholder="Absen"
                              aria-label="Edit absen siswa"
                              className="sm:col-span-2 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
                            />
                            <input
                              type="text"
                              value={editRosterNis}
                              onChange={(e) => setEditRosterNis(e.target.value)}
                              placeholder="NIS"
                              aria-label="Edit NIS siswa"
                              className="sm:col-span-3 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono"
                            />
                            <input
                              type="text"
                              value={editRosterName}
                              onChange={(e) => setEditRosterName(e.target.value)}
                              placeholder="Nama siswa"
                              aria-label="Edit nama siswa"
                              className="col-span-2 sm:col-span-5 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            />
                            <select
                              aria-label="Edit kelas siswa"
                              value={editRosterClass}
                              onChange={(e) => setEditRosterClass(e.target.value)}
                              className="sm:col-span-2 rounded border border-slate-300 bg-white px-1.5 py-1 text-xs font-semibold"
                            >
                              {JUNIOR_HIGH_CLASS_OPTIONS.map((cls) => (
                                <option key={cls} value={cls}>
                                  {cls}
                                </option>
                              ))}
                              {extraRosterClasses.map((cls) => (
                                <option key={cls} value={cls}>
                                  {cls}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingRosterId(null)}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                              Batal
                            </button>
                            <button
                              type="button"
                              disabled={!editRosterName.trim()}
                              onClick={handleSaveEditRosterStudent}
                              className="inline-flex items-center gap-1 rounded bg-teal-700 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-teal-800 disabled:opacity-45"
                            >
                              <Check className="h-3 w-3" aria-hidden="true" />
                              Simpan
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={st.id}
                        className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 text-xs transition-colors ${
                          isSelected ? 'bg-teal-50 text-teal-950' : 'hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handlePickRosterStudent(st)}
                          className="flex flex-1 items-center gap-2 min-w-0 text-left py-0.5"
                        >
                          <span className="inline-flex h-5 min-w-6 items-center justify-center rounded bg-slate-100 px-1 font-mono text-[10px] font-bold text-slate-700 tabular-nums shrink-0">
                            {st.attendanceNumber || '—'}
                          </span>
                          <span className={`truncate ${isSelected ? 'font-semibold' : 'font-medium'}`}>
                            {st.studentName}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400 shrink-0">
                            ({st.studentId})
                          </span>
                          {alreadyDone && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 shrink-0">
                              <UserCheck className="h-2.5 w-2.5" aria-hidden="true" />
                              Terkoreksi
                            </span>
                          )}
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          {isConfirmDelete ? (
                            <div className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px]">
                              <span className="font-medium text-red-800">Hapus?</span>
                              <button
                                type="button"
                                onClick={() => handleDeleteRosterStudent(st.id)}
                                className="font-bold text-red-700 underline"
                              >
                                Ya
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteRosterId(null)}
                                className="text-slate-600 underline"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => startEditRosterStudent(st)}
                                title={`Ubah ${st.studentName}`}
                                aria-label={`Ubah ${st.studentName}`}
                                className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-900"
                              >
                                <Pencil className="h-2.5 w-2.5" aria-hidden="true" />
                                Ubah
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteRosterId(st.id)}
                                title={`Hapus ${st.studentName}`}
                                aria-label={`Hapus ${st.studentName}`}
                                className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-red-700 hover:bg-red-50 hover:border-red-300"
                              >
                                <Trash2 className="h-2.5 w-2.5" aria-hidden="true" />
                                Hapus
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Student fields */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-3">
              <label htmlFor="scan-student-name" className="block text-xs font-medium text-slate-700 mb-1">
                Nama Lengkap Siswa
              </label>
              <input
                id="scan-student-name"
                type="text"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="Contoh: Alya Putri Ramadhani"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="scan-student-absen" className="block text-xs font-medium text-slate-700 mb-1">
                No. Absen
              </label>
              <input
                id="scan-student-absen"
                type="text"
                value={attendanceNumber}
                onChange={(e) => setAttendanceNumber(e.target.value)}
                placeholder="Contoh: 01"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="scan-student-id" className="block text-xs font-medium text-slate-700 mb-1">
                NIS / Nomor Peserta
              </label>
              <input
                id="scan-student-id"
                type="text"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                placeholder="Contoh: 241101"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="scan-student-class" className="block text-xs font-medium text-slate-700 mb-1">
                Kelas
              </label>
              <input
                id="scan-student-class"
                type="text"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="Contoh: 7A"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Manual override / verification answer list */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-700">
                Rincian Jawaban Terbaca ({template.questionCount} Nomor)
              </span>
              <span className="text-[11px] text-slate-500">Kunci ditampilkan di kanan</span>
            </div>
            <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {template.questions.map((q, idx) => {
                const selected = activeAnswers[idx] ?? null;
                const isBlank = selected === null || (Array.isArray(selected) && selected.length === 0);
                const isCorrect = isSelectionCorrect(selected, q);
                const keyOpts = getQuestionCorrectOptions(q);
                const dispKey = formatQuestionKeyDisplay(q);
                const isTextOnly = q.questionType === 'short_answer' || q.questionType === 'essay';
                const rowOpts = q.optionType === 'BS' ? (['A', 'B'] as OptionLetter[]) : activeOptions;
                return (
                  <div
                    key={q.number}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-slate-50"
                  >
                    <span className="font-mono font-semibold text-slate-600 w-10 tabular-nums">
                      {getQuestionDisplayLabel(q, idx)}
                    </span>
                    {isTextOnly ? (
                      <span className="text-[11px] italic text-slate-500 flex-1 truncate">
                        {q.questionType === 'essay' ? 'Uraian (koreksi manual)' : 'Isian Singkat'}
                      </span>
                    ) : (
                      <div className="flex items-center gap-1">
                        {rowOpts.map((opt) => {
                          const active = isAnswerOptionSelected(selected, opt);
                          const dispOpt = getOptionDisplayLabel(opt, q.optionType);
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => handleOverrideAnswer(idx, opt)}
                              aria-label={`Soal ${q.displayNumber ?? q.number} pilih ${dispOpt}`}
                              className={`h-6 w-6 rounded font-mono text-[11px] font-semibold transition-colors ${
                                active
                                  ? keyOpts.includes(opt)
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-red-600 text-white'
                                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {dispOpt}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <div className="flex items-center gap-2 font-mono tabular-nums">
                      <span className="text-[11px] text-slate-500 max-w-[110px] truncate" title={dispKey}>
                        Kunci: {dispKey}
                      </span>
                      <span
                        className={`w-12 text-right font-semibold ${
                          isBlank
                            ? 'text-slate-400'
                            : selected === 'MULTIPLE'
                              ? 'text-amber-700'
                              : isCorrect
                                ? 'text-emerald-700'
                                : 'text-red-700'
                        }`}
                      >
                        {isBlank
                          ? 'Kosong'
                          : selected === 'MULTIPLE'
                            ? 'Ganda'
                            : isCorrect
                              ? 'Benar'
                              : 'Salah'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              {formError}
            </div>
          )}

          {savedNotice && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                {savedNotice}
              </span>
              <button
                type="button"
                onClick={onGoToRecap}
                className="font-semibold underline whitespace-nowrap shrink-0 hover:text-emerald-950"
              >
                Lihat Rekap
              </button>
            </div>
          )}

          <button
            type="submit"
            className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 transition-colors"
          >
            Simpan Hasil ke Rekap Nilai
          </button>
        </form>
      </div>

      <RosterImportModal
        open={rosterModalOpen}
        onClose={() => setRosterModalOpen(false)}
        rosterStudents={rosterStudents}
        defaultClass={selectedRosterClass}
        onUpdateRosterStudents={onUpdateRosterStudents}
        onSelectClassAfterImport={(cls) => handleSelectRosterClass(cls)}
      />

      <ScanTipsModal
        open={scanTipsOpen}
        onClose={() => setScanTipsOpen(false)}
        onStartCamera={() => {
          setMode('camera');
          startCamera(facingMode);
        }}
      />
    </div>
  );
};
