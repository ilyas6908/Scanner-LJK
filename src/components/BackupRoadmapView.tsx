import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudOff,
  CloudUpload,
  Download,
  HardDrive,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { LjkTemplate, StudentSubmission } from '../types/ljk';
import type { SyncMetaState } from '../utils/cloudSync';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { HelpTooltip } from './HelpTooltip';
import { PWAInstallButton } from './PWAInstallButton';

interface BackupRoadmapViewProps {
  templates: LjkTemplate[];
  submissions: StudentSubmission[];
  rosterCount: number;
  authUser: User | null;
  cloudBusy: 'idle' | 'auth' | 'uploading' | 'downloading';
  syncMeta: SyncMetaState;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onUploadToCloud: () => void;
  onDownloadFromCloud: () => void;
  onToggleAutoUpload: (enabled: boolean) => void;
  onExportJson: () => void;
  onImportJsonFile: (file: File) => void;
  onClearSubmissions: () => void;
  restoreStatus: { type: 'success' | 'error'; message: string } | null;
}

const ROADMAP_RECOMMENDATIONS = [
  {
    index: '01. Pengenalan Identitas Siswa via OCR / QR Code',
    priority: 'Prioritas Tinggi',
    detail:
      'Tambahkan blok QR Code atau bulatan angka NIS otomatis pada template LJK agar saat kamera memindai selembar kertas, nama dan NIS siswa langsung terisi tanpa mengetik manual.',
  },
  {
    index: '02. Pemindaian Beruntun (Batch Scan Mode)',
    priority: 'Prioritas Tinggi',
    detail:
      'Tambahkan deteksi stabilitas frame otomatis (auto-shutter) di kamera sehingga guru cukup mengarahkan kertas satu per satu ke depan kamera dan sistem otomatis menyimpan dalam 1 detik.',
  },
  {
    index: '03. Pemrosesan OpenCV WebAssembly & Koreksi Perspektif Penuh',
    priority: 'Teknis Lanjutan',
    detail:
      'Untuk kondisi foto sangat miring (>15°) atau kertas agak terlipat, integrasikan transformasi homografi perspektif penuh (4-point perspective warp) serta deteksi pencahayaan adaptif.',
  },
  {
    index: '04. Sinkronisasi Cloud & Integrasi Dapodik / e-Rapor',
    priority: 'Ekosistem Sekolah',
    detail:
      'Hubungkan penyimpanan lokal ke database sekolah atau Google Sheets/Drive dengan akun guru agar rekap nilai langsung sinkron dengan format impor e-Rapor Kurikulum Merdeka.',
  },
  {
    index: '05. Bank Soal Remedial & Umpan Balik Siswa Otomatis',
    priority: 'Pedagogis',
    detail:
      'Manfaatkan hasil analisis per Topik/KD di aplikasi untuk menghasilkan lembar latihan remedial terpersonalisasi bagi siswa yang belum tuntas pada kompetensi tertentu.',
  },
  {
    index: '06. Mode Ujian Multi-Paket (Paket A, B, C, D) dalam Satu Kelas',
    priority: 'Keamanan Ujian',
    detail:
      'Tambahkan pembacaan bulatan Kode Paket pada header LJK sehingga guru dapat memindai lembar acak siswa dengan paket soal berbeda dalam satu sesi pemindaian.',
  },
];

function formatDateTimeId(iso: string | null): string {
  if (!iso) return 'Belum pernah';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const BackupRoadmapView: React.FC<BackupRoadmapViewProps> = ({
  templates,
  submissions,
  rosterCount,
  authUser,
  cloudBusy,
  syncMeta,
  onGoogleSignIn,
  onGoogleSignOut,
  onUploadToCloud,
  onDownloadFromCloud,
  onToggleAutoUpload,
  onExportJson,
  onImportJsonFile,
  onClearSubmissions,
  restoreStatus,
}) => {
  const [confirmClearSubs, setConfirmClearSubs] = useState(false);
  const [confirmRestoreCloud, setConfirmRestoreCloud] = useState(false);
  const { isInstalled, isInstallable } = usePWAInstall();
  const isOnline = useOnlineStatus();

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportJsonFile(file);
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Penyimpanan Offline, Cloud Sync &amp; Backup Data
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Koreksi LJK berjalan 100% offline dengan penyimpanan di perangkat, serta siap diunggah ke cloud saat Anda online.
        </p>
      </div>

      {/* Offline Device Storage & Cloud Sync Section */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <Cloud className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Penyimpanan Perangkat &amp; Upload ke Cloud
              </h2>
              <p className="text-xs text-slate-500">
                Simpan hasil scan dan data siswa secara lokal saat offline, lalu unggah ke penyimpanan cloud pribadi Anda saat terhubung internet.
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 self-start rounded-md px-2.5 py-1 text-xs font-semibold ${
              isOnline ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            {isOnline ? (
              <Wifi className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
            )}
            {isOnline ? 'Online · Siap Upload Cloud' : 'Offline · Penyimpanan Perangkat Aktif'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Local Device Storage Card */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-teal-700" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Memori Perangkat (Offline)
                </h3>
              </div>
              <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                Tersimpan Otomatis
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                  {templates.length}
                </div>
                <div className="text-[11px] text-slate-500">Template</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                  {submissions.length}
                </div>
                <div className="text-[11px] text-slate-500">Hasil Scan</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                  {rosterCount}
                </div>
                <div className="text-[11px] text-slate-500">Daftar Siswa</div>
              </div>
            </div>

            <div className="text-xs text-slate-600 space-y-1">
              <div>
                Terakhir disimpan di perangkat:{' '}
                <strong className="text-slate-900">{formatDateTimeId(syncMeta.lastLocalSavedAt)}</strong>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Kamera/foto OMR, daftar siswa, katrol nilai, dan jadwal remedial tetap berfungsi penuh meskipun internet mati.
              </p>
            </div>
          </div>

          {/* Cloud Upload / Restore Card */}
          <div className="rounded-xl border border-teal-200 bg-teal-50/30 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {isOnline ? (
                  <Cloud className="h-4 w-4 text-teal-700" aria-hidden="true" />
                ) : (
                  <CloudOff className="h-4 w-4 text-amber-700" aria-hidden="true" />
                )}
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Penyimpanan Cloud (Akun Google)
                </h3>
              </div>

              {authUser && (
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                    syncMeta.hasPendingCloudUpload
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {syncMeta.hasPendingCloudUpload ? 'Ada Perubahan Lokal' : 'Tersinkron'}
                </span>
              )}
            </div>

            {!authUser ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Masuk dengan akun Google Anda untuk mengunggah cadangan data LJK ke cloud sehingga aman tersimpan dan bisa dibuka kembali dari perangkat lain.
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onGoogleSignIn}
                    disabled={!isOnline || cloudBusy !== 'idle'}
                    className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {cloudBusy === 'auth' ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {cloudBusy === 'auth' ? 'Menghubungkan...' : 'Masuk dengan Google'}
                  </button>
                  {!isOnline && (
                    <span className="text-[11px] font-medium text-amber-800">
                      Login Google membutuhkan koneksi internet.
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {authUser.photoURL ? (
                      <img
                        src={authUser.photoURL}
                        alt={authUser.displayName || 'Foto akun Google'}
                        className="h-8 w-8 rounded-full border border-slate-200 shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-700 text-xs font-bold text-white shrink-0">
                        {(authUser.displayName || authUser.email || 'G').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-slate-900">
                        {authUser.displayName || 'Pengguna Google'}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">{authUser.email}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onGoogleSignOut}
                    disabled={cloudBusy !== 'idle'}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 shrink-0"
                  >
                    <LogOut className="h-3 w-3" aria-hidden="true" />
                    Keluar
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onUploadToCloud}
                    disabled={!isOnline || cloudBusy !== 'idle'}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {cloudBusy === 'uploading' ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {cloudBusy === 'uploading' ? 'Mengunggah...' : 'Upload ke Cloud Sekarang'}
                  </button>

                  {!confirmRestoreCloud ? (
                    <button
                      type="button"
                      onClick={() => setConfirmRestoreCloud(true)}
                      disabled={!isOnline || cloudBusy !== 'idle'}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {cloudBusy === 'downloading' ? (
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <CloudDownload className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                      )}
                      {cloudBusy === 'downloading' ? 'Memuat...' : 'Muat Data dari Cloud'}
                    </button>
                  ) : (
                    <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs">
                      <span className="font-medium text-amber-950">
                        Ganti data lokal dengan data dari cloud?
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmRestoreCloud(false);
                          onDownloadFromCloud();
                        }}
                        className="font-semibold text-teal-800 underline"
                      >
                        Ya, Muat
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRestoreCloud(false)}
                        className="text-slate-600 underline"
                      >
                        Batal
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1.5 pt-1 text-[11px] text-slate-600 sm:flex-row sm:items-center sm:justify-between">
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={syncMeta.autoUploadWhenOnline}
                      onChange={(e) => onToggleAutoUpload(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    <span>Upload otomatis ke cloud saat kembali online</span>
                  </label>
                  <span>
                    Upload terakhir:{' '}
                    <strong className="text-slate-800">
                      {formatDateTimeId(syncMeta.lastCloudSyncedAt)}
                    </strong>
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {restoreStatus && (
          <div
            role={restoreStatus.type === 'error' ? 'alert' : 'status'}
            className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-xs font-medium ${
              restoreStatus.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{restoreStatus.message}</span>
          </div>
        )}
      </section>

      {/* Android App & Offline Readiness */}
      <section className="rounded-xl border border-teal-200 bg-teal-50/40 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <img
              src="/pwa-192x192.png"
              alt="Ikon Aplikasi KoreksiLJK"
              className="h-12 w-12 rounded-xl border border-teal-200 shadow-xs shrink-0"
            />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Aplikasi Android (HP &amp; Tablet) &amp; Desktop
                </h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                    isInstalled
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-teal-100 text-teal-800'
                  }`}
                >
                  <Smartphone className="h-3 w-3" aria-hidden="true" />
                  {isInstalled ? 'Terpasang (Mode Aplikasi)' : 'Siap Dipasang di HP & Tablet'}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isInstalled
                  ? 'Anda sedang menjalankan KoreksiLJK dalam mode aplikasi penuh tanpa bilah browser (mendukung mode potret HP & lanskap Tablet). Semua hasil scan dan template tetap berjalan offline.'
                  : isInstallable
                    ? 'Perangkat Anda mendukung pemasangan instan. Klik tombol Instal App untuk menambahkan KoreksiLJK ke layar utama HP atau Tablet agar dapat dibuka saat offline.'
                    : 'Buka tautan aplikasi di Chrome HP atau Tablet Android lalu ketuk "Instal Android" atau menu Chrome (⋮) → Instal aplikasi untuk menjadikannya aplikasi layar penuh yang berjalan offline.'}
              </p>
            </div>
          </div>

          <div className="shrink-0">
            <PWAInstallButton />
          </div>
        </div>
      </section>

      {/* Backup & Restore Panel */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between border-b border-slate-100 pb-5">
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="font-display text-base font-bold text-slate-900">
                Cadangan &amp; Pemulihan File Lokal (JSON)
              </h2>
              <HelpTooltip
                title="Fungsi File Backup JSON"
                content="File JSON menyimpan salinan lengkap seluruh template ujian, kunci jawaban, skor siswa, dan setelan katrol sehingga aman dipindahkan ke komputer atau browser lain tanpa internet."
              />
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Ekspor atau impor seluruh data secara offline:{' '}
              <strong className="font-mono tabular-nums text-slate-900">{templates.length} template</strong> ·{' '}
              <strong className="font-mono tabular-nums text-slate-900">{submissions.length} lembar jawaban</strong> ·{' '}
              <strong className="font-mono tabular-nums text-slate-900">{rosterCount} siswa</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onExportJson}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Backup Data (.json)
            </button>

            <label className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0">
              <Upload className="h-4 w-4 text-slate-700" aria-hidden="true" />
              Restore File (.json)
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {/* Maintenance & Reset Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-slate-500">
            Gunakan file backup JSON untuk memindahkan data antar perangkat secara offline atau mengarsipkan hasil ujian semester.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {!confirmClearSubs ? (
              <button
                type="button"
                onClick={() => setConfirmClearSubs(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Kosongkan Hasil Scan
              </button>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs">
                <span className="text-red-900 font-medium">Hapus semua hasil scan?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearSubmissions();
                    setConfirmClearSubs(false);
                  }}
                  className="font-semibold text-red-700 underline"
                >
                  Ya, Kosongkan
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearSubs(false)}
                  className="text-slate-600 underline"
                >
                  Batal
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Suggestions for App Development */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Saran Pengembangan Aplikasi Selanjutnya
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            Rekomendasi teknis dan fungsional untuk meningkatkan keandalan koreksi LJK di lingkungan sekolah maupun perguruan tinggi.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {ROADMAP_RECOMMENDATIONS.map((item) => (
            <article
              key={item.index}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-2"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-slate-900">{item.index}</h3>
                <span className="text-[11px] font-medium text-teal-700 whitespace-nowrap shrink-0">
                  {item.priority}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600">{item.detail}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
};
