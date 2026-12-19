import React, { useEffect } from 'react';
import {
  Camera,
  CheckCircle2,
  Compass,
  SlidersHorizontal,
  Sun,
  X,
  XCircle,
} from 'lucide-react';

interface ScanTipsModalProps {
  open: boolean;
  onClose: () => void;
  onStartCamera?: () => void;
}

export const ScanTipsModal: React.FC<ScanTipsModalProps> = ({
  open,
  onClose,
  onStartCamera,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs no-print"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="scan-tips-modal-title"
        className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 border border-teal-200 text-teal-700 shrink-0">
              <Camera className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="scan-tips-modal-title"
                className="font-display text-base font-bold text-slate-900"
              >
                Tips Scan Optimal (Akurasi OMR Tinggi)
              </h2>
              <p className="text-xs text-slate-500">
                Panduan posisi kamera HP/Tablet, sudut pengambilan, dan pencahayaan lembar LJK.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan tips scan"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Visual Angle & Framing Diagram */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                Posisi Benar: Tegak Lurus 90°
              </div>
              <svg
                viewBox="0 0 240 120"
                className="w-full h-24 rounded-lg border border-emerald-200/80 bg-white"
                aria-hidden="true"
              >
                {/* Table surface */}
                <line x1="20" y1="98" x2="220" y2="98" stroke="#94a3b8" strokeWidth="2" />
                {/* Flat LJK paper */}
                <rect x="65" y="92" width="110" height="6" rx="1.5" fill="#0f766e" />
                {/* Phone flat parallel above */}
                <rect x="86" y="18" width="68" height="10" rx="3" fill="#0f172a" />
                <circle cx="120" cy="23" r="2.2" fill="#38bdf8" />
                {/* Projection cone */}
                <line
                  x1="120"
                  y1="28"
                  x2="68"
                  y2="91"
                  stroke="#10b981"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
                <line
                  x1="120"
                  y1="28"
                  x2="172"
                  y2="91"
                  stroke="#10b981"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
                {/* 90 deg angle marker */}
                <line x1="120" y1="28" x2="120" y2="92" stroke="#0f766e" strokeWidth="1.2" />
                <rect x="120" y="82" width="10" height="10" fill="none" stroke="#0f766e" strokeWidth="1.2" />
                <text x="135" y="80" fontSize="10" fontWeight="700" fill="#0f766e">
                  90°
                </text>
                <text x="16" y="58" fontSize="9.5" fontWeight="600" fill="#334155">
                  25–35 cm
                </text>
              </svg>
              <p className="text-[11px] text-emerald-900 leading-relaxed">
                Kamera sejajar rata di atas kertas. Keempat kotak hitam sudut tampak penuh dan simetris.
              </p>
            </div>

            <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-rose-900">
                <XCircle className="h-4 w-4 text-rose-600 shrink-0" aria-hidden="true" />
                Hindari: Miring &amp; Sudut Terpotong
              </div>
              <svg
                viewBox="0 0 240 120"
                className="w-full h-24 rounded-lg border border-rose-200/80 bg-white"
                aria-hidden="true"
              >
                {/* Table surface */}
                <line x1="20" y1="98" x2="220" y2="98" stroke="#94a3b8" strokeWidth="2" />
                {/* Flat LJK paper */}
                <rect x="65" y="92" width="110" height="6" rx="1.5" fill="#64748b" />
                {/* Tilted phone from side */}
                <g transform="translate(46, 36) rotate(-32)">
                  <rect x="-26" y="-5" width="52" height="10" rx="3" fill="#0f172a" />
                  <circle cx="0" cy="0" r="2.2" fill="#f43f5e" />
                </g>
                {/* Skewed cone */}
                <line
                  x1="48"
                  y1="40"
                  x2="72"
                  y2="91"
                  stroke="#e11d48"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
                <line
                  x1="48"
                  y1="40"
                  x2="174"
                  y2="91"
                  stroke="#e11d48"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
                {/* Shadow / glare */}
                <ellipse cx="148" cy="91" rx="18" ry="3.5" fill="#cbd5e1" />
                <text x="132" y="84" fontSize="9" fontWeight="600" fill="#be123c">
                  Bayangan / Silau
                </text>
              </svg>
              <p className="text-[11px] text-rose-900 leading-relaxed">
                Memotret dari samping, terlalu dekat hingga kotak sudut terpotong, atau tertutup bayangan tangan.
              </p>
            </div>
          </div>

          {/* Detailed Guidelines */}
          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {/* Section 1: Sudut & Posisi HP */}
            <div className="p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Compass className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
                1. Posisi &amp; Sudut Kamera HP / Tablet
              </div>
              <ul className="space-y-1.5 pl-6 text-xs text-slate-600 list-disc leading-relaxed">
                <li>
                  Pegang HP/Tablet <strong>sejajar permukaan meja (sudut 90° tegak lurus)</strong> tepat di tengah atas lembar LJK.
                </li>
                <li>
                  Pastikan <strong>4 kotak hitam penanda sudut</strong> terlihat lengkap di dalam bingkai dengan jarak tepi sekitar 1–2 cm (jangan menempel ke tepi layar).
                </li>
                <li>
                  Jaga jarak ideal <strong>25–35 cm</strong> sehingga lembar LJK memenuhi sekitar 75–85% layar dan tetap fokus tajam (tidak blur).
                </li>
                <li>
                  Untuk pemindaian massal yang cepat, taruh LJK di meja yang sama dan gunakan penyangga HP agar sudut kamera selalu konsisten.
                </li>
              </ul>
            </div>

            {/* Section 2: Pencahayaan */}
            <div className="p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Sun className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                2. Pencahayaan Merata &amp; Anti-Silau
              </div>
              <ul className="space-y-1.5 pl-6 text-xs text-slate-600 list-disc leading-relaxed">
                <li>
                  Pindai di ruangan terang dengan cahaya <strong>merata dari atas atau samping</strong> (hindari cahaya matahari terik langsung pada satu sisi kertas).
                </li>
                <li>
                  Pastikan <strong>bayangan tangan atau bodi HP tidak menutupi</strong> area bulatan jawaban maupun keempat kotak penanda hitam.
                </li>
                <li>
                  <strong>Matikan flash kamera</strong> bila kertas agak mengilap; pantulan lampu flash dapat membuat arsiran pensil 2B tampak pudar.
                </li>
                <li>
                  Letakkan LJK di atas <strong>alas meja polos agak gelap</strong> agar tepi kertas putih dan penanda sudut lebih kontras.
                </li>
              </ul>
            </div>

            {/* Section 3: Kalibrasi & Kertas */}
            <div className="p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <SlidersHorizontal className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
                3. Kondisi Kertas &amp; Kalibrasi Sensitivitas
              </div>
              <ul className="space-y-1.5 pl-6 text-xs text-slate-600 list-disc leading-relaxed">
                <li>
                  Ratakan kertas LJK sebelum difoto (hindari lipatan tajam melintasi kotak hitam sudut atau kolom bulatan).
                </li>
                <li>
                  Jika hasil scan banyak terbaca <strong>Ganda</strong> padahal bulatan bersih, geser naik slider <strong>Sensitivitas Deteksi Hitam</strong> (misal 32%–36%). Jika arsiran tipis terlewat (<strong>Kosong</strong>), turunkan ke kisaran <strong>22%–26%</strong>.
                </li>
                <li>
                  Untuk foto dari galeri yang posisinya miring 90°/180°, gunakan tombol <strong>Putar 90°</strong> lalu klik ulang pemindaian.
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5 sm:px-6">
          {onStartCamera && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartCamera();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-white px-4 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              Buka Kamera Live
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            Mengerti, Mulai Scan
          </button>
        </div>
      </div>
    </div>
  );
};
