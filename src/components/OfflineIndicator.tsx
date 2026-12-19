import React from 'react';
import { CloudUpload, HardDrive, RefreshCw, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  hasPendingCloudUpload?: boolean;
  isSyncing?: boolean;
  onOpenCloudSync?: () => void;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  hasPendingCloudUpload = false,
  isSyncing = false,
  onOpenCloudSync,
}) => {
  const isOnline = useOnlineStatus();

  if (!isOnline) {
    return (
      <div
        role="status"
        className="no-print fixed bottom-20 left-4 z-40 lg:bottom-4 flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-lg border border-amber-300 bg-amber-500 px-3 py-2 text-xs font-semibold text-white shadow-lg"
      >
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">
          Mode Offline · Koreksi LJK aktif &amp; data tersimpan di perangkat
          {hasPendingCloudUpload ? ' (siap upload saat online)' : ''}
        </span>
      </div>
    );
  }

  if (isSyncing) {
    return (
      <div
        role="status"
        className="no-print fixed bottom-20 left-4 z-40 lg:bottom-4 flex items-center gap-2 rounded-lg border border-teal-300 bg-teal-700 px-3 py-2 text-xs font-semibold text-white shadow-lg"
      >
        <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
        <span>Mengunggah data offline ke cloud...</span>
      </div>
    );
  }

  if (hasPendingCloudUpload && onOpenCloudSync) {
    return (
      <button
        type="button"
        onClick={onOpenCloudSync}
        className="no-print fixed bottom-20 left-4 z-40 lg:bottom-4 flex items-center gap-2 rounded-lg border border-teal-200 bg-white px-3 py-2 text-xs font-semibold text-teal-800 shadow-lg hover:bg-teal-50 transition"
      >
        <HardDrive className="h-3.5 w-3.5 text-amber-600 shrink-0" aria-hidden="true" />
        <span>Tersimpan di perangkat ·</span>
        <span className="inline-flex items-center gap-1 text-teal-700 underline">
          <CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />
          Upload ke Cloud
        </span>
      </button>
    );
  }

  return null;
};
