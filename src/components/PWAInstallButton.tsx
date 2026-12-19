import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Smartphone, Tablet, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  label?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  label,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isTablet, isInIframe, install } =
    usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuideModal(true);
      }
      return;
    }
    setShowGuideModal(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
  };

  const buttonText =
    label ??
    (isInstallable
      ? 'Instal App'
      : isAndroid
        ? isTablet
          ? 'Instal di Tablet'
          : 'Instal di HP'
        : 'Instal Android');

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <>
      <button
        type="button"
        onClick={handleAction}
        title="Pasang KoreksiLJK di HP atau Tablet Android"
        className={`inline-flex items-center gap-1.5 rounded-lg bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0 shadow-xs transition ${
          compact ? 'px-2.5 py-1.5' : 'px-3.5 py-2'
        }`}
      >
        {isInstallable ? (
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : isTablet ? (
          <Tablet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>{buttonText}</span>
      </button>

      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="android-install-title"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Ikon KoreksiLJK"
                  className="h-11 w-11 rounded-xl border border-slate-200 shrink-0"
                />
                <div>
                  <h3 id="android-install-title" className="font-display text-base font-bold text-slate-900">
                    Pasang di HP &amp; Tablet Android
                  </h3>
                  <p className="text-xs text-slate-500">
                    Mode Layar Penuh · Kamera · Jalan Offline
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Tutup panduan instalasi"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {isInstallable && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await install();
                  if (ok) setShowGuideModal(false);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 transition"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Instal Sekarang ke Layar Utama
              </button>
            )}

            {isInIframe && appUrl && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-2">
                <p className="font-semibold">
                  Sedang dibuka di dalam bingkai pratinjau
                </p>
                <p className="text-amber-900/90 leading-relaxed">
                  Agar tombol instalasi otomatis Android muncul di HP atau Tablet, buka aplikasi di tab penuh Google Chrome.
                </p>
                <a
                  href={appUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 transition"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Buka di Tab Chrome Penuh
                </a>
              </div>
            )}

            {isIOS ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-2">
                <p className="font-semibold text-slate-900">Cara Pasang di iPad / iPhone (Safari):</p>
                <ol className="list-decimal pl-4 space-y-1.5 leading-relaxed">
                  <li>
                    Ketuk tombol <strong>Bagikan (Share)</strong> di bilah Safari.
                  </li>
                  <li>
                    Gulir ke bawah lalu pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.
                  </li>
                  <li>
                    Ketuk <strong>Tambah</strong> untuk membuka KoreksiLJK layar penuh (potret maupun lanskap di iPad).
                  </li>
                </ol>
              </div>
            ) : (
              <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-xs text-slate-700 space-y-2.5">
                <p className="font-semibold text-teal-950">
                  {isAndroid
                    ? `Cara Pasang di ${isTablet ? 'Tablet' : 'HP'} Android (Google Chrome / Samsung Internet):`
                    : 'Cara Pasang di HP atau Tablet Android:'}
                </p>
                <ol className="list-decimal pl-4 space-y-1.5 leading-relaxed">
                  <li>
                    Buka tautan aplikasi di bawah ini menggunakan <strong>Google Chrome</strong> atau <strong>Samsung Internet</strong> di HP/Tablet Android Anda.
                  </li>
                  <li>
                    Ketuk menu titik tiga <strong>(⋮)</strong> di pojok kanan atas Chrome (atau ikon menu <strong>≡</strong> di Samsung Internet).
                  </li>
                  <li>
                    Pilih <strong>Instal aplikasi</strong> (atau <strong>Tambahkan ke layar utama</strong>), lalu ketuk <strong>Instal</strong>.
                  </li>
                  <li>
                    Aplikasi <strong>KoreksiLJK</strong> otomatis terpasang di laci aplikasi HP/Tablet Anda, mendukung tampilan potret &amp; lanskap tablet, serta dapat mengoreksi LJK secara <strong>offline</strong>.
                  </li>
                </ol>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-500">
                Salin Tautan untuk Dibuka di HP / Tablet Android:
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={appUrl}
                  aria-label="URL Aplikasi Android"
                  className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700"
                />
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Salin URL
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

