import React, { useState } from 'react';
import { Sparkles, X, Check, SlidersHorizontal } from 'lucide-react';
import type { KatrolConfig, LjkTemplate, StudentSubmission } from '../types/ljk';
import { calculateSmartKatrolConfig } from '../utils/scoring';

interface SmartAdjustmentModalProps {
  open: boolean;
  template: LjkTemplate;
  submissions: StudentSubmission[];
  katrolConfig: KatrolConfig;
  onApplySmartKatrol: (config: KatrolConfig) => void;
  onClose: () => void;
}

export const SmartAdjustmentModal: React.FC<SmartAdjustmentModalProps> = ({
  open,
  template,
  submissions,
  katrolConfig,
  onApplySmartKatrol,
  onClose,
}) => {
  const [targetMean, setTargetMean] = useState<number>(78);
  const [appliedNotice, setAppliedNotice] = useState(false);

  if (!open) return null;

  const rawScores = submissions.map((s) => s.rawScore);
  const validScores = rawScores.filter((s) => Number.isFinite(s));
  const currentMean =
    validScores.length > 0
      ? Math.round((validScores.reduce((a, b) => a + b, 0) / validScores.length) * 100) / 100
      : 0;

  const previewConfig = calculateSmartKatrolConfig(rawScores, targetMean, template.passingScore);

  const handleApply = () => {
    onApplySmartKatrol(previewConfig);
    setAppliedNotice(true);
    setTimeout(() => {
      setAppliedNotice(false);
      onClose();
    }, 800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs" onClick={onClose} />
      <div
        role="dialog"
        aria-labelledby="smart-modal-title"
        className="relative z-10 w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-100 text-teal-800">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="smart-modal-title" className="font-display text-base font-bold text-slate-900">
                Smart Adjustment (Optimasi Regresi Linear)
              </h2>
              <p className="text-xs text-slate-600">
                Kalkulasi otomatis skala katrol berdasarkan performa kelas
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

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 gap-4 rounded-lg bg-slate-50 p-4 border border-slate-200 text-center">
            <div>
              <div className="text-xs text-slate-500">Rata-rata Mentah Saat Ini</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {currentMean}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">KKM Kelas</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-teal-700">
                {template.passingScore}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="target-mean-slider" className="block text-xs font-semibold text-slate-700">
              Target Rata-rata Kelas Setelah Katrol:{' '}
              <span className="font-mono text-teal-700 text-sm font-bold">{targetMean}</span>
            </label>
            <input
              id="target-mean-slider"
              type="range"
              min={Math.max(65, template.passingScore)}
              max={90}
              step={1}
              value={targetMean}
              onChange={(e) => setTargetMean(Number(e.target.value))}
              className="w-full accent-teal-700"
            />
            <p className="text-[11px] text-slate-500">
              Algoritma regresi linear akan menyesuaikan titik minimum dan maksimum agar rata-rata kelas mencapai target secara proporsional.
            </p>
          </div>

          <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-4 space-y-2 text-xs">
            <div className="font-semibold text-teal-900 flex items-center gap-1.5">
              <SlidersHorizontal className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              <span>Parameter Konfigurasi Rekomendasi:</span>
            </div>
            <div className="grid grid-cols-2 gap-2 font-mono text-slate-700 tabular-nums">
              <div>Metode: <strong className="text-slate-900">Linear Min–Max</strong></div>
              <div>Target Minimum: <strong className="text-slate-900">{previewConfig.targetMin}</strong></div>
              <div>Target Maksimum: <strong className="text-slate-900">{previewConfig.targetMax}</strong></div>
              <div>Jumlah Sampel: <strong className="text-slate-900">{validScores.length} siswa</strong></div>
            </div>
          </div>

          {appliedNotice && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Konfigurasi Smart Adjustment berhasil diterapkan!</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Terapkan Konfigurasi Optimal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
