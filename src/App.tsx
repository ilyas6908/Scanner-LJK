import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  Camera,
  Cloud,
  CloudOff,
  CloudUpload,
  Database,
  Download,
  FileSpreadsheet,
  FolderArchive,
  HelpCircle,
  LayoutTemplate,
  Menu,
  RefreshCw,
  ScanSearch,
  Upload,
  X,
} from 'lucide-react';
import type {
  ActiveTab,
  KatrolConfig,
  LjkTemplate,
  RosterStudent,
  SchoolIdentity,
  StudentSubmission,
} from './types/ljk';
import {
  signInWithGoogle,
  signOutFirebase,
  subscribeAuthState,
} from './firebase';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  downloadWorkspaceFromCloud,
  loadRemedialSchedulesFromDevice,
  loadSyncMeta,
  saveRemedialSchedulesToDevice,
  saveSyncMeta,
  uploadWorkspaceToCloud,
  type SyncMetaState,
} from './utils/cloudSync';
import {
  DEFAULT_SCHOOL_IDENTITY,
  INITIAL_KATROL_BY_TEMPLATE,
  INITIAL_TEMPLATES,
  createAsasPhotoTemplatePreset,
  purgeLegacyDummyWorkspaceData,
} from './data/seedData';
import {
  createDefaultKatrolConfig,
  gradeAnswers,
  gradeSubmissionsWithKatrol,
} from './utils/scoring';
import { computeItemAnalysis, computeLearningSummary } from './utils/analytics';
import {
  buildBackupPayload,
  parseAndValidateBackup,
  serializeBackupJson,
} from './utils/backup';
import { ScannerView } from './components/ScannerView';
import { TemplateBuilderView } from './components/TemplateBuilderView';
import { RecapKatrolView } from './components/RecapKatrolView';
import { AnalysisChartsView } from './components/AnalysisChartsView';
import { BackupRoadmapView } from './components/BackupRoadmapView';
import { HelpModal } from './components/HelpModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PhotoTemplateWizardModal } from './components/PhotoTemplateWizardModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SchoolIdentityCard } from './components/SchoolIdentityCard';

const STORAGE_KEY = 'koreksiljk_workspace_v1';

interface PersistedWorkspace {
  templates: LjkTemplate[];
  submissions: StudentSubmission[];
  katrolByTemplate: Record<string, KatrolConfig>;
  activeTemplateId: string;
  markedTopScorersByTemplate?: Record<string, string[]>;
  schoolIdentity?: SchoolIdentity;
  rosterStudents?: RosterStudent[];
  dummyPurgedV1?: boolean;
}

function loadInitialWorkspace(): PersistedWorkspace {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
      if (
        Array.isArray(parsed.templates) &&
        parsed.templates.length > 0 &&
        Array.isArray(parsed.submissions)
      ) {
        const asasPreset = createAsasPhotoTemplatePreset();
        const migratedTemplates = parsed.templates.map((tpl) => {
          if (tpl.layoutPreset !== 'mojokerto_asas') return tpl;
          return {
            ...tpl,
            questions: tpl.questions.map((q, qIdx) => {
              if ((qIdx >= 30 || q.optionType === '1234') && q.allowMultipleAnswers === undefined) {
                const presetQ = asasPreset.questions[qIdx];
                return {
                  ...q,
                  allowMultipleAnswers: true,
                  correctOptions:
                    q.correctOptions && q.correctOptions.length > 0
                      ? q.correctOptions
                      : presetQ?.correctOptions ?? [q.correctOption],
                  correctOption:
                    q.correctOptions && q.correctOptions.length > 0
                      ? q.correctOptions[0]
                      : presetQ?.correctOption ?? q.correctOption,
                };
              }
              return q;
            }),
          };
        });

        const rawRoster = Array.isArray(parsed.rosterStudents) ? parsed.rosterStudents : [];
        const rawSubmissions = parsed.submissions;
        const purged = parsed.dummyPurgedV1
          ? { rosterStudents: rawRoster, submissions: rawSubmissions }
          : purgeLegacyDummyWorkspaceData({
              rosterStudents: rawRoster,
              submissions: rawSubmissions,
            });

        return {
          templates: migratedTemplates,
          submissions: purged.submissions,
          katrolByTemplate: parsed.katrolByTemplate ?? {},
          activeTemplateId:
            parsed.activeTemplateId &&
            migratedTemplates.some((t) => t.id === parsed.activeTemplateId)
              ? parsed.activeTemplateId
              : migratedTemplates[0].id,
          markedTopScorersByTemplate: parsed.markedTopScorersByTemplate ?? {},
          schoolIdentity: parsed.schoolIdentity
            ? { ...DEFAULT_SCHOOL_IDENTITY, ...parsed.schoolIdentity }
            : DEFAULT_SCHOOL_IDENTITY,
          rosterStudents: purged.rosterStudents,
          dummyPurgedV1: true,
        };
      }
    }
  } catch {
    // Fallback to clean empty workspace with starter templates
  }

  return {
    templates: INITIAL_TEMPLATES,
    submissions: [],
    katrolByTemplate: INITIAL_KATROL_BY_TEMPLATE,
    activeTemplateId: INITIAL_TEMPLATES[0].id,
    markedTopScorersByTemplate: {},
    schoolIdentity: DEFAULT_SCHOOL_IDENTITY,
    rosterStudents: [],
    dummyPurgedV1: true,
  };
}

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'scan', label: 'Scan Kamera', shortLabel: 'Scan', icon: Camera },
  { id: 'template', label: 'Template LJK', shortLabel: 'Template', icon: LayoutTemplate },
  { id: 'rekap', label: 'Rekap & Katrol', shortLabel: 'Rekap', icon: FileSpreadsheet },
  { id: 'analisis', label: 'Analisis & Grafik', shortLabel: 'Analisis', icon: BarChart3 },
  { id: 'cadangkan', label: 'Backup & Saran', shortLabel: 'Backup', icon: Database },
];

export default function App() {
  const initial = useMemo(() => loadInitialWorkspace(), []);

  const [templates, setTemplates] = useState<LjkTemplate[]>(initial.templates);
  const [submissions, setSubmissions] = useState<StudentSubmission[]>(initial.submissions);
  const [katrolByTemplate, setKatrolByTemplate] = useState<Record<string, KatrolConfig>>(
    initial.katrolByTemplate
  );
  const [markedTopScorersByTemplate, setMarkedTopScorersByTemplate] = useState<
    Record<string, string[]>
  >(initial.markedTopScorersByTemplate ?? {});
  const [schoolIdentity, setSchoolIdentity] = useState<SchoolIdentity>(
    initial.schoolIdentity ?? DEFAULT_SCHOOL_IDENTITY
  );
  const [rosterStudents, setRosterStudents] = useState<RosterStudent[]>(
    initial.rosterStudents ?? []
  );
  const [activeTemplateId, setActiveTemplateId] = useState<string>(initial.activeTemplateId);
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    try {
      const param = new URLSearchParams(window.location.search).get('tab');
      if (
        param === 'scan' ||
        param === 'template' ||
        param === 'rekap' ||
        param === 'analisis' ||
        param === 'cadangkan'
      ) {
        return param;
      }
    } catch {
      // Ignore query parsing errors
    }
    return 'scan';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [photoWizardOpen, setPhotoWizardOpen] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const isOnline = useOnlineStatus();
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [cloudBusy, setCloudBusy] = useState<'idle' | 'auth' | 'uploading' | 'downloading'>('idle');
  const [syncMeta, setSyncMeta] = useState<SyncMetaState>(() => loadSyncMeta());
  const hasMountedRef = useRef(false);
  const skipDirtyOnceRef = useRef(false);
  const autoUploadingRef = useRef(false);

  useEffect(() => {
    return subscribeAuthState((user) => {
      setAuthUser(user);
    });
  }, []);

  useEffect(() => {
    saveSyncMeta(syncMeta);
  }, [syncMeta]);

  useEffect(() => {
    try {
      const payload: PersistedWorkspace = {
        templates,
        submissions,
        katrolByTemplate,
        activeTemplateId,
        markedTopScorersByTemplate,
        schoolIdentity,
        rosterStudents,
        dummyPurgedV1: true,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }

    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    if (skipDirtyOnceRef.current) {
      skipDirtyOnceRef.current = false;
      return;
    }

    setSyncMeta((prev) => ({
      ...prev,
      hasPendingCloudUpload: true,
      lastLocalSavedAt: new Date().toISOString(),
    }));
  }, [templates, submissions, katrolByTemplate, activeTemplateId, markedTopScorersByTemplate, schoolIdentity, rosterStudents]);

  useEffect(() => {
    const handleRemedialChanged = () => {
      setSyncMeta((prev) => ({
        ...prev,
        hasPendingCloudUpload: true,
        lastLocalSavedAt: new Date().toISOString(),
      }));
    };
    window.addEventListener('koreksiljk-local-data-changed', handleRemedialChanged);
    return () => window.removeEventListener('koreksiljk-local-data-changed', handleRemedialChanged);
  }, []);

  const handleUploadToCloud = useCallback(
    async (isAuto = false) => {
      if (!authUser) {
        if (!isAuto) {
          setRestoreStatus({
            type: 'error',
            message: 'Silakan masuk dengan akun Google terlebih dahulu untuk mengunggah data ke cloud.',
          });
        }
        return;
      }
      if (!isOnline) {
        if (!isAuto) {
          setRestoreStatus({
            type: 'error',
            message: 'Perangkat sedang offline. Data tetap tersimpan di perangkat dan siap diunggah saat online.',
          });
        }
        return;
      }
      if (autoUploadingRef.current) return;

      autoUploadingRef.current = true;
      setCloudBusy('uploading');
      try {
        const result = await uploadWorkspaceToCloud(authUser, {
          templates,
          submissions,
          katrolByTemplate,
          markedTopScorersByTemplate,
          activeTemplateId,
          schoolIdentity,
          rosterStudents,
          remedialSchedules: loadRemedialSchedulesFromDevice(),
        });
        setSyncMeta((prev) => ({
          ...prev,
          hasPendingCloudUpload: false,
          lastCloudSyncedAt: result.syncedAtIso,
        }));
        setRestoreStatus({
          type: 'success',
          message: isAuto
            ? `Koneksi online kembali: ${result.submissionsCount} lembar jawaban & ${result.rosterCount} siswa otomatis diunggah ke cloud.`
            : `Upload ke cloud berhasil (${result.templatesCount} template, ${result.submissionsCount} hasil scan, ${result.rosterCount} siswa).`,
        });
      } catch (error) {
        if (!isAuto) {
          const msg = error instanceof Error ? error.message : String(error);
          setRestoreStatus({
            type: 'error',
            message: msg.includes('offline') || msg.includes('unavailable')
              ? 'Gagal terhubung ke cloud karena jaringan terputus. Data tetap aman di perangkat.'
              : `Gagal mengunggah ke cloud: ${msg}`,
          });
        }
      } finally {
        autoUploadingRef.current = false;
        setCloudBusy('idle');
      }
    },
    [
      authUser,
      isOnline,
      templates,
      submissions,
      katrolByTemplate,
      markedTopScorersByTemplate,
      activeTemplateId,
      schoolIdentity,
      rosterStudents,
    ]
  );

  useEffect(() => {
    if (
      isOnline &&
      authUser &&
      syncMeta.autoUploadWhenOnline &&
      syncMeta.hasPendingCloudUpload &&
      cloudBusy === 'idle'
    ) {
      void handleUploadToCloud(true);
    }
  }, [
    isOnline,
    authUser,
    syncMeta.autoUploadWhenOnline,
    syncMeta.hasPendingCloudUpload,
    cloudBusy,
    handleUploadToCloud,
  ]);

  const handleGoogleSignIn = async () => {
    if (!isOnline) {
      setRestoreStatus({
        type: 'error',
        message: 'Login Google memerlukan koneksi internet. Anda tetap dapat melakukan koreksi LJK secara offline.',
      });
      return;
    }
    setCloudBusy('auth');
    try {
      const user = await signInWithGoogle();
      setRestoreStatus({
        type: 'success',
        message: `Berhasil masuk sebagai ${user.displayName || user.email || 'Pengguna Google'}.`,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setRestoreStatus({
        type: 'error',
        message: `Login Google dibatalkan atau gagal: ${msg}`,
      });
    } finally {
      setCloudBusy('idle');
    }
  };

  const handleGoogleSignOut = async () => {
    setCloudBusy('auth');
    try {
      await signOutFirebase();
      setRestoreStatus({
        type: 'success',
        message: 'Berhasil keluar dari akun Google. Data lokal tetap tersimpan di perangkat.',
      });
    } catch {
      setRestoreStatus({
        type: 'error',
        message: 'Gagal keluar dari akun Google.',
      });
    } finally {
      setCloudBusy('idle');
    }
  };

  const handleDownloadFromCloud = async () => {
    if (!authUser) return;
    if (!isOnline) {
      setRestoreStatus({
        type: 'error',
        message: 'Tidak dapat memuat data dari cloud saat perangkat offline.',
      });
      return;
    }
    setCloudBusy('downloading');
    try {
      const cloudData = await downloadWorkspaceFromCloud(authUser);
      if (!cloudData) {
        setRestoreStatus({
          type: 'error',
          message: 'Belum ada cadangan cloud tersimpan untuk akun Google ini. Klik "Upload ke Cloud Sekarang" untuk membuat cadangan pertama.',
        });
        return;
      }

      skipDirtyOnceRef.current = true;
      setTemplates(cloudData.templates);
      setSubmissions(cloudData.submissions);
      setKatrolByTemplate(cloudData.katrolByTemplate);
      setMarkedTopScorersByTemplate(cloudData.markedTopScorersByTemplate);
      setSchoolIdentity(cloudData.schoolIdentity);
      setRosterStudents(cloudData.rosterStudents);
      setActiveTemplateId(cloudData.activeTemplateId);
      saveRemedialSchedulesToDevice(cloudData.remedialSchedules);

      setSyncMeta((prev) => ({
        ...prev,
        hasPendingCloudUpload: false,
        lastLocalSavedAt: new Date().toISOString(),
        lastCloudSyncedAt: cloudData.lastSyncedAtIso ?? new Date().toISOString(),
      }));
      setRestoreStatus({
        type: 'success',
        message: `Berhasil memuat dari cloud: ${cloudData.templates.length} template, ${cloudData.submissions.length} hasil scan, dan ${cloudData.rosterStudents.length} siswa.`,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setRestoreStatus({
        type: 'error',
        message: `Gagal memuat data dari cloud: ${msg}`,
      });
    } finally {
      setCloudBusy('idle');
    }
  };

  const activeTemplate = useMemo(() => {
    return templates.find((t) => t.id === activeTemplateId) ?? templates[0];
  }, [templates, activeTemplateId]);

  const activeKatrolConfig = useMemo(() => {
    return katrolByTemplate[activeTemplate.id] ?? createDefaultKatrolConfig();
  }, [katrolByTemplate, activeTemplate.id]);

  const templateSubmissions = useMemo(() => {
    return submissions.filter((s) => s.templateId === activeTemplate.id);
  }, [submissions, activeTemplate.id]);

  const gradedSubmissions = useMemo(() => {
    return gradeSubmissionsWithKatrol(templateSubmissions, activeTemplate, activeKatrolConfig);
  }, [templateSubmissions, activeTemplate, activeKatrolConfig]);

  const summary = useMemo(() => {
    return computeLearningSummary(templateSubmissions, activeTemplate, activeKatrolConfig);
  }, [templateSubmissions, activeTemplate, activeKatrolConfig]);

  const itemAnalysis = useMemo(() => {
    return computeItemAnalysis(templateSubmissions, activeTemplate);
  }, [templateSubmissions, activeTemplate]);

  const activeMarkedTopScorerIds = useMemo(() => {
    return markedTopScorersByTemplate[activeTemplate.id] ?? [];
  }, [markedTopScorersByTemplate, activeTemplate.id]);

  const handleSaveSubmission = (sub: StudentSubmission) => {
    setSubmissions((prev) => [sub, ...prev]);
  };

  const handleImportSubmissions = (newSubs: StudentSubmission[]) => {
    setSubmissions((prev) => [...newSubs, ...prev]);
    setRestoreStatus({
      type: 'success',
      message: `Berhasil mengimpor ${newSubs.length} data siswa baru ke rekap nilai.`,
    });
  };

  const handleDeleteSubmission = (id: string) => {
    setSubmissions((prev) => prev.filter((s) => s.id !== id));
    setMarkedTopScorersByTemplate((prev) => {
      const existing = prev[activeTemplate.id] ?? [];
      if (!existing.includes(id)) return prev;
      return {
        ...prev,
        [activeTemplate.id]: existing.filter((item) => item !== id),
      };
    });
  };

  const handleUpdateSubmissionNotes = (id: string, notes: string) => {
    setSubmissions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, notes } : s))
    );
  };

  const handleUpdateSubmissionRemedial = (
    id: string,
    remedialScore: number | undefined,
    notes?: string
  ) => {
    setSubmissions((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const next: StudentSubmission = { ...s };
        if (remedialScore === undefined || Number.isNaN(remedialScore)) {
          delete next.remedialScore;
        } else {
          next.remedialScore = Math.max(0, Math.min(100, Math.round(remedialScore * 100) / 100));
        }
        if (notes !== undefined) {
          next.notes = notes;
        }
        return next;
      })
    );
  };

  const handleUpdateSubmissionFollowUp = (
    id: string,
    patch: Partial<
      Pick<
        StudentSubmission,
        | 'remedialScore'
        | 'remedialTopics'
        | 'remedialMethod'
        | 'enrichmentActivity'
        | 'enrichmentProduct'
        | 'enrichmentNotes'
      >
    >
  ) => {
    setSubmissions((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const next: StudentSubmission = { ...s };
        if ('remedialScore' in patch) {
          if (patch.remedialScore === undefined || Number.isNaN(patch.remedialScore)) {
            delete next.remedialScore;
          } else {
            next.remedialScore = Math.max(
              0,
              Math.min(100, Math.round(patch.remedialScore * 100) / 100)
            );
          }
        }
        if (patch.remedialTopics !== undefined) next.remedialTopics = patch.remedialTopics;
        if (patch.remedialMethod !== undefined) next.remedialMethod = patch.remedialMethod;
        if (patch.enrichmentActivity !== undefined)
          next.enrichmentActivity = patch.enrichmentActivity;
        if (patch.enrichmentProduct !== undefined)
          next.enrichmentProduct = patch.enrichmentProduct;
        if (patch.enrichmentNotes !== undefined) next.enrichmentNotes = patch.enrichmentNotes;
        return next;
      })
    );
  };

  const handleUpdateTemplateKurmerMeta = (
    patch: Partial<NonNullable<LjkTemplate['kurmerMeta']>> & { passingScore?: number }
  ) => {
    const { passingScore, ...metaPatch } = patch;
    setTemplates((prev) =>
      prev.map((t) => {
        if (t.id !== activeTemplate.id) return t;
        return {
          ...t,
          passingScore:
            typeof passingScore === 'number'
              ? Math.max(0, Math.min(100, Math.round(passingScore)))
              : t.passingScore,
          kurmerMeta: {
            ...(t.kurmerMeta ?? {}),
            ...metaPatch,
          },
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const handleSaveTemplate = (updated: LjkTemplate) => {
    setTemplates((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    // Re-grade existing submissions linked to this template
    setSubmissions((prev) =>
      prev.map((sub) => {
        if (sub.templateId !== updated.id) return sub;
        const resizedAnswers = Array.from(
          { length: updated.questionCount },
          (_, i) => sub.answers[i] ?? null
        );
        const regraded = gradeAnswers(resizedAnswers, updated);
        return {
          ...sub,
          answers: resizedAnswers,
          ...regraded,
        };
      })
    );
  };

  const handleCreateTemplate = (created: LjkTemplate) => {
    setTemplates((prev) => [...prev, created]);
    setActiveTemplateId(created.id);
  };

  const handleDeleteTemplate = (id: string) => {
    if (templates.length <= 1) return;
    const remaining = templates.filter((t) => t.id !== id);
    setTemplates(remaining);
    setSubmissions((prev) => prev.filter((s) => s.templateId !== id));
    if (activeTemplateId === id) {
      setActiveTemplateId(remaining[0].id);
    }
  };

  const handleChangeKatrol = (nextConfig: KatrolConfig) => {
    setKatrolByTemplate((prev) => ({
      ...prev,
      [activeTemplate.id]: nextConfig,
    }));
  };

  const handleToggleMarkTopScorers = (topScorerIds: string[]) => {
    setMarkedTopScorersByTemplate((prev) => {
      const existing = new Set(prev[activeTemplate.id] ?? []);
      const allMarked = topScorerIds.length > 0 && topScorerIds.every((id) => existing.has(id));
      return {
        ...prev,
        [activeTemplate.id]: allMarked ? [] : topScorerIds,
      };
    });
  };

  const handleExportJson = () => {
    const payload = buildBackupPayload(
      templates,
      submissions,
      katrolByTemplate,
      activeTemplate.id,
      markedTopScorersByTemplate,
      schoolIdentity,
      rosterStudents
    );
    const json = serializeBackupJson(payload);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `koreksiljk-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setRestoreStatus({
      type: 'success',
      message: `File backup JSON berhasil diunduh (${templates.length} template, ${submissions.length} lembar jawaban).`,
    });
  };

  const handleImportJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      const result = parseAndValidateBackup(text);
      if (!result.ok) {
        setRestoreStatus({ type: 'error', message: result.error });
        setActiveTab('cadangkan');
        return;
      }
      setTemplates(result.data.templates);
      setSubmissions(result.data.submissions);
      setKatrolByTemplate(result.data.katrolByTemplate);
      setMarkedTopScorersByTemplate(result.data.markedTopScorersByTemplate ?? {});
      if (result.data.schoolIdentity) {
        setSchoolIdentity(result.data.schoolIdentity);
      }
      if (result.data.rosterStudents) {
        setRosterStudents(result.data.rosterStudents);
      }
      setActiveTemplateId(result.data.activeTemplateId);
      setRestoreStatus({
        type: 'success',
        message: `Restore JSON berhasil: ${result.data.templates.length} template dan ${result.data.submissions.length} lembar jawaban dimuat.`,
      });
    } catch {
      setRestoreStatus({
        type: 'error',
        message: 'Gagal membaca file JSON yang dipilih.',
      });
    }
  };

  const handleClearSubmissions = () => {
    setSubmissions([]);
    setMarkedTopScorersByTemplate({});
    setRestoreStatus({
      type: 'success',
      message: 'Seluruh data lembar jawaban siswa telah dikosongkan.',
    });
  };

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Scan Kamera';

  const renderSidebarNav = () => (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between px-2 pt-1">
          <span className="font-display text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
            KoreksiLJK
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Tutup menu navigasi"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Navigasi utama" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium whitespace-nowrap ${
                  active
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="pt-3 mt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setPhotoWizardOpen(true);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2.5 text-left text-xs font-semibold text-teal-900 hover:bg-teal-100 transition"
            >
              <ScanSearch className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
              <div className="min-w-0">
                <div className="truncate">Insert Template (Foto)</div>
                <div className="truncate text-[10px] font-normal text-teal-700">
                  Foto → Scan AI → Tulis Kunci
                </div>
              </div>
            </button>
          </div>
        </nav>
      </div>

      {/* Active Template Quick Summary */}
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
        <div className="text-[11px] font-medium text-slate-500">Template Aktif</div>
        <div className="font-display font-bold text-slate-900 truncate" title={activeTemplate.name}>
          {activeTemplate.name}
        </div>
        <div className="text-slate-600 tabular-nums">
          {activeTemplate.questionCount} soal · {templateSubmissions.length} lembar
        </div>
      </div>
    </div>
  );

  return (
    <div className="app-workspace-shell min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 bg-white sticky top-0 h-screen">
        {renderSidebarNav()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 bg-white h-full border-r border-slate-200">
            {renderSidebarNav()}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Top Bar */}
        <header className="sticky top-0 z-30 h-14 border-b border-slate-200 bg-white/95 backdrop-blur-xs px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden shrink-0"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-display font-bold text-slate-900 hidden sm:inline whitespace-nowrap">
                KoreksiLJK
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-700 truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Pilih template ujian aktif"
              value={activeTemplate.id}
              onChange={(e) => setActiveTemplateId(e.target.value)}
              className="max-w-[160px] sm:max-w-[240px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 truncate"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleExportJson}
              title="Cadangkan seluruh data ke file JSON"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              Backup JSON
            </button>

            <label
              title="Pulihkan data dari file cadangan JSON"
              className="hidden sm:inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              Restore JSON
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleImportJsonFile(f);
                  e.target.value = '';
                }}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              onClick={() => setPhotoWizardOpen(true)}
              title="Insert Template Kustom dari Foto LJK (Foto → Scan AI → Tulis Kunci)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-white px-2.5 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 whitespace-nowrap shrink-0"
            >
              <ScanSearch className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              <span className="hidden md:inline">Insert Template (Foto)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (isOnline && authUser && syncMeta.hasPendingCloudUpload && cloudBusy === 'idle') {
                  void handleUploadToCloud(false);
                } else {
                  setActiveTab('cadangkan');
                }
              }}
              title={
                !isOnline
                  ? 'Mode Offline — Data tersimpan otomatis di perangkat'
                  : authUser && syncMeta.hasPendingCloudUpload
                    ? 'Klik untuk upload perubahan lokal ke cloud'
                    : 'Kelola Penyimpanan Perangkat & Cloud Sync'
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                !isOnline
                  ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  : syncMeta.hasPendingCloudUpload
                    ? 'border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {cloudBusy === 'uploading' || cloudBusy === 'downloading' ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-teal-700" aria-hidden="true" />
              ) : !isOnline ? (
                <CloudOff className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
              ) : syncMeta.hasPendingCloudUpload ? (
                <CloudUpload className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              ) : (
                <Cloud className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              )}
              <span className="hidden md:inline">
                {cloudBusy === 'uploading'
                  ? 'Upload...'
                  : !isOnline
                    ? 'Offline'
                    : authUser
                      ? syncMeta.hasPendingCloudUpload
                        ? 'Upload Cloud'
                        : 'Cloud Aktif'
                      : 'Cloud Sync'}
              </span>
            </button>

            <a
              href="/koreksi-ljk-github.zip"
              download="koreksi-ljk-github.zip"
              title="Unduh file ZIP proyek lengkap siap upload ke GitHub"
              aria-label="Unduh file ZIP untuk upload ke GitHub"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 transition"
            >
              <FolderArchive className="h-3.5 w-3.5 text-[#1e3a5f]" aria-hidden="true" />
              <span className="hidden md:inline">ZIP GitHub</span>
            </a>

            <PWAInstallButton compact />

            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="Buka panduan penggunaan"
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 whitespace-nowrap shrink-0"
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden xs:inline sm:inline">Panduan</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1360px] w-full mx-auto">
          <SchoolIdentityCard
            identity={schoolIdentity}
            onSave={setSchoolIdentity}
          />

          {restoreStatus && activeTab !== 'cadangkan' && (
            <div
              role={restoreStatus.type === 'error' ? 'alert' : 'status'}
              className={`mb-5 flex items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs font-medium ${
                restoreStatus.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              <span>{restoreStatus.message}</span>
              <button
                type="button"
                onClick={() => setRestoreStatus(null)}
                aria-label="Tutup pemberitahuan"
                className="text-current opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {activeTab === 'scan' && (
            <ScannerView
              template={activeTemplate}
              submissions={templateSubmissions}
              rosterStudents={rosterStudents}
              onUpdateRosterStudents={(next) => {
                setRosterStudents(next);
                setRestoreStatus({
                  type: 'success',
                  message: `Daftar siswa tersinkron (${next.length} siswa aktif untuk koreksi LJK).`,
                });
              }}
              onSaveSubmission={handleSaveSubmission}
              onGoToRecap={() => setActiveTab('rekap')}
              onGoToBackup={() => setActiveTab('cadangkan')}
            />
          )}

          {activeTab === 'template' && (
            <TemplateBuilderView
              templates={templates}
              activeTemplate={activeTemplate}
              onSelectTemplate={setActiveTemplateId}
              onSaveTemplate={handleSaveTemplate}
              onCreateTemplate={handleCreateTemplate}
              onDeleteTemplate={handleDeleteTemplate}
              onOpenPhotoTemplateWizard={() => setPhotoWizardOpen(true)}
            />
          )}

          {activeTab === 'rekap' && (
            <RecapKatrolView
              template={activeTemplate}
              templates={templates}
              submissions={templateSubmissions}
              allSubmissions={submissions}
              gradedSubmissions={gradedSubmissions}
              katrolByTemplate={katrolByTemplate}
              summary={summary}
              itemAnalysis={itemAnalysis}
              katrolConfig={activeKatrolConfig}
              markedTopScorerIds={activeMarkedTopScorerIds}
              schoolIdentity={schoolIdentity}
              onChangeKatrol={handleChangeKatrol}
              onToggleMarkTopScorers={handleToggleMarkTopScorers}
              onDeleteSubmission={handleDeleteSubmission}
              onImportSubmissions={handleImportSubmissions}
              onUpdateSubmissionNotes={handleUpdateSubmissionNotes}
              onUpdateSubmissionRemedial={handleUpdateSubmissionRemedial}
              onGoToScanner={() => setActiveTab('scan')}
            />
          )}

          {activeTab === 'analisis' && (
            <AnalysisChartsView
              template={activeTemplate}
              templates={templates}
              allSubmissions={submissions}
              gradedSubmissions={gradedSubmissions}
              katrolByTemplate={katrolByTemplate}
              summary={summary}
              itemAnalysis={itemAnalysis}
              katrolConfig={activeKatrolConfig}
              schoolIdentity={schoolIdentity}
              onUpdateTemplateKurmerMeta={handleUpdateTemplateKurmerMeta}
              onUpdateSubmissionFollowUp={handleUpdateSubmissionFollowUp}
            />
          )}

          {activeTab === 'cadangkan' && (
            <BackupRoadmapView
              templates={templates}
              submissions={submissions}
              rosterCount={rosterStudents.length}
              authUser={authUser}
              cloudBusy={cloudBusy}
              syncMeta={syncMeta}
              onGoogleSignIn={() => void handleGoogleSignIn()}
              onGoogleSignOut={() => void handleGoogleSignOut()}
              onUploadToCloud={() => void handleUploadToCloud(false)}
              onDownloadFromCloud={() => void handleDownloadFromCloud()}
              onToggleAutoUpload={(enabled) =>
                setSyncMeta((prev) => ({ ...prev, autoUploadWhenOnline: enabled }))
              }
              onExportJson={handleExportJson}
              onImportJsonFile={handleImportJsonFile}
              onClearSubmissions={handleClearSubmissions}
              restoreStatus={restoreStatus}
            />
          )}
        </main>

        <footer className="py-6 px-4 pb-24 lg:pb-6 text-center text-xs text-slate-500 border-t border-slate-200 bg-white mt-auto">
          <p className="font-medium">
            KoreksiLJK &mdash; Powered by <span className="font-bold text-teal-700">Ilyas Auliya Alqarany Spensago @2026</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Sistem Otomatisasi Penilaian & Analisis Lembar Jawaban Komprehensif Berbasis Standar Kemendikdasmen
          </p>
        </footer>
      </div>

      {/* Android Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi bawah seluler"
        className="no-print fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-1 py-2 min-h-[56px] text-[11px] font-medium transition ${
                  active ? 'text-teal-700 font-semibold' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-3 h-0.5 rounded-b-full bg-teal-700"
                  />
                )}
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="truncate max-w-full px-1">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator
        hasPendingCloudUpload={syncMeta.hasPendingCloudUpload}
        isSyncing={cloudBusy === 'uploading'}
        onOpenCloudSync={() => setActiveTab('cadangkan')}
      />

      <PhotoTemplateWizardModal
        open={photoWizardOpen}
        existingTemplateCount={templates.length}
        onClose={() => setPhotoWizardOpen(false)}
        onSaveNewTemplate={(created, goToScannerAfter) => {
          handleCreateTemplate(created);
          setRestoreStatus({
            type: 'success',
            message: `Template kustom "${created.name}" (${created.questionCount} soal) berhasil dibuat dari foto LJK.`,
          });
          setActiveTab(goToScannerAfter ? 'scan' : 'template');
        }}
      />

      <HelpModal
        open={helpOpen}
        activeTab={activeTab}
        onClose={() => setHelpOpen(false)}
        onNavigateTab={setActiveTab}
      />
    </div>
  );
}
