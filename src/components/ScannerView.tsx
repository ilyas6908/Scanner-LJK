import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  FileImage,
  RefreshCw,
  RotateCw,
  ScanLine,
  Sparkles,
  Upload,
  VideoOff,
} from 'lucide-react';
import type { AnswerSelection, LjkTemplate, OptionLetter, StudentSubmission } from '../types/ljk';
import { OPTION_LETTERS, gradeAnswers } from '../utils/scoring';
import {
  analyzeOmrBuffer,
  renderLjkSheetToCanvas,
  type OmrScanResult,
  type PixelBuffer,
} from '../utils/omrEngine';
import { HelpTooltip } from './HelpTooltip';

interface ScannerViewProps {
  template: LjkTemplate;
  onSaveSubmission: (submission: StudentSubmission) => void;
  onGoToRecap: () => void;
}

type ScanMode = 'camera' | 'upload' | 'simulation';

const DEMO_PROFILES: Array<{
  id: string;
  label: string;
  name: string;
  nis: string;
  absen: string;
  accuracy: number;
}> = [
  { id: 'high', label: 'Siswa Nilai Tinggi (~90%)', name: 'Raffi Ahmad Fauzan', nis: '241199', absen: '19', accuracy: 0.9 },
  { id: 'mid', label: 'Siswa Nilai Sedang (~70%)', name: 'Nadia Kusuma Putri', nis: '241200', absen: '20', accuracy: 0.7 },
  { id: 'low', label: 'Siswa Remedial (~45%)', name: 'Bima Pratama', nis: '241201', absen: '21', accuracy: 0.45 },
];

export const ScannerView: React.FC<ScannerViewProps> = ({
  template,
  onSaveSubmission,
  onGoToRecap,
}) => {
  const [mode, setMode] = useState<ScanMode>('simulation');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  const [sensitivity, setSensitivity] = useState<number>(28); // 15..50 (%)
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [simProfileId, setSimProfileId] = useState<string>('high');
  const [simTilt, setSimTilt] = useState<boolean>(false);

  const [scanResult, setScanResult] = useState<OmrScanResult | null>(null);
  const [editedAnswers, setEditedAnswers] = useState<AnswerSelection[]>([]);
  const [scanSource, setScanSource] = useState<StudentSubmission['source']>('simulation');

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
    setClassName(template.className);
  }, [template.id, template.className]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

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
        const keyOpt = template.questions[qRes.questionNumber - 1]?.correctOption;
        for (const b of qRes.bubbles) {
          if (b.isMarked) {
            const isCorrect = qRes.selected === keyOpt;
            ctx.strokeStyle =
              qRes.selected === 'MULTIPLE' ? '#d97706' : isCorrect ? '#16a34a' : '#dc2626';
            ctx.lineWidth = Math.max(2.5, preview.width * 0.0032);
            ctx.beginPath();
            ctx.arc(b.pixelX, b.pixelY, rMarker, 0, Math.PI * 2);
            ctx.stroke();
          } else if (b.option === keyOpt && qRes.selected !== keyOpt) {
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
        'Browser atau perangkat ini tidak menyediakan akses kamera langsung. Gunakan mode Upload Foto LJK atau Simulasi Uji Scan.'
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
        'Izin kamera ditolak atau kamera tidak ditemukan. Anda tetap dapat menguji koreksi melalui Upload Foto LJK atau Simulasi Uji Scan.'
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

  const generateAndScanSimulation = useCallback(
    (profileId: string, tilt: boolean) => {
      const profile = DEMO_PROFILES.find((p) => p.id === profileId) ?? DEMO_PROFILES[0];
      const opts = OPTION_LETTERS.slice(0, template.optionCount);

      const generatedAnswers: AnswerSelection[] = template.questions.map((q, idx) => {
        // Deterministic pseudo-random based on index and profile
        const hash = ((idx + 1) * 37 + profile.nis.charCodeAt(4) * 13) % 100;
        if (hash < profile.accuracy * 100) {
          return q.correctOption;
        }
        if (idx === template.questionCount - 1 && profileId === 'low') {
          return null; // blank example
        }
        const wrongOpts = opts.filter((o) => o !== q.correctOption);
        return wrongOpts[hash % wrongOpts.length];
      });

      const canvas = sourceCanvasRef.current ?? document.createElement('canvas');
      sourceCanvasRef.current = canvas;
      canvas.width = 900;
      canvas.height = 1272;

      renderLjkSheetToCanvas(canvas, template, {
        studentName: profile.name,
        studentId: profile.nis,
        filledAnswers: generatedAnswers,
        rotationDeg: tilt ? 1.8 : 0,
        addNoise: true,
      });

      setStudentName(profile.name);
      setStudentId(profile.nis);
      setAttendanceNumber(profile.absen);
      setClassName(template.className);
      runOmrOnSourceCanvas(canvas, 'simulation', sensitivity);
    },
    [template, sensitivity, runOmrOnSourceCanvas]
  );

  // Run initial simulation preview automatically on first mount so stage is populated & ready
  useEffect(() => {
    if (mode === 'simulation' && !scanResult) {
      generateAndScanSimulation(simProfileId, simTilt);
    }
  }, [mode, scanResult, simProfileId, simTilt, generateAndScanSimulation]);

  const handleDownloadSamplePng = () => {
    if (!sourceCanvasRef.current) return;
    sourceCanvasRef.current.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `contoh-ljk-${studentId || 'siswa'}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  };

  const handleOverrideAnswer = (qIndex: number, value: AnswerSelection) => {
    setEditedAnswers((prev) => {
      const next = [...prev];
      next[qIndex] = next[qIndex] === value ? null : value;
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Scan Kamera & Koreksi OMR
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Template aktif: <span className="font-medium text-slate-900">{template.name}</span> ·{' '}
            <span className="tabular-nums">{template.questionCount} soal</span> · Opsi A–
            {activeOptions[activeOptions.length - 1]} · KKM{' '}
            <span className="tabular-nums">{template.passingScore}</span>
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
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
          <button
            type="button"
            onClick={() => {
              stopCamera();
              setMode('simulation');
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              mode === 'simulation'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Simulasi Uji Scan
          </button>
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
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRotationDeg((r) => (r + 90) % 360)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Putar {rotationDeg}°
                </button>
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

          {mode === 'simulation' && (
            <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label
                    htmlFor="sim-profile"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Skenario Lembar Terisi
                  </label>
                  <select
                    id="sim-profile"
                    value={simProfileId}
                    onChange={(e) => setSimProfileId(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                  >
                    {DEMO_PROFILES.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 pb-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={simTilt}
                    onChange={(e) => setSimTilt(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700"
                  />
                  Simulasi Kertas Miring (1,8°)
                </label>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadSamplePng}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Unduh PNG LJK
                </button>
                <button
                  type="button"
                  onClick={() => generateAndScanSimulation(simProfileId, simTilt)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
                >
                  <ScanLine className="h-3.5 w-3.5" aria-hidden="true" />
                  Scan Simulasi LJK
                </button>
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
            <canvas
              ref={previewCanvasRef}
              data-testid="omr-preview-canvas"
              className="max-h-[540px] w-auto max-w-full rounded border border-slate-200 bg-white shadow-xs"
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
                placeholder="Contoh: XI IPA 1"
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
                const isCorrect = selected === q.correctOption;
                return (
                  <div
                    key={q.number}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-slate-50"
                  >
                    <span className="font-mono font-semibold text-slate-600 w-7 tabular-nums">
                      {String(q.number).padStart(2, '0')}
                    </span>
                    <div className="flex items-center gap-1">
                      {activeOptions.map((opt) => {
                        const active = selected === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => handleOverrideAnswer(idx, opt)}
                            aria-label={`Soal ${q.number} pilih ${opt}`}
                            className={`h-6 w-6 rounded font-mono text-[11px] font-semibold transition-colors ${
                              active
                                ? opt === q.correctOption
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-red-600 text-white'
                                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-2 font-mono tabular-nums">
                      <span className="text-[11px] text-slate-500">Kunci: {q.correctOption}</span>
                      <span
                        className={`w-12 text-right font-semibold ${
                          selected === null
                            ? 'text-slate-400'
                            : selected === 'MULTIPLE'
                              ? 'text-amber-700'
                              : isCorrect
                                ? 'text-emerald-700'
                                : 'text-red-700'
                        }`}
                      >
                        {selected === null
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
    </div>
  );
};
