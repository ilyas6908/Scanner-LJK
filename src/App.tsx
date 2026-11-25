import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Camera,
  Database,
  Download,
  FileSpreadsheet,
  HelpCircle,
  LayoutTemplate,
  Menu,
  Upload,
  X,
} from 'lucide-react';
import type {
  ActiveTab,
  KatrolConfig,
  LjkTemplate,
  StudentSubmission,
} from './types/ljk';
import {
  INITIAL_KATROL_BY_TEMPLATE,
  INITIAL_TEMPLATES,
  buildSeedSubmissions,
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

const STORAGE_KEY = 'koreksiljk_workspace_v1';

interface PersistedWorkspace {
  templates: LjkTemplate[];
  submissions: StudentSubmission[];
  katrolByTemplate: Record<string, KatrolConfig>;
  activeTemplateId: string;
  markedTopScorersByTemplate?: Record<string, string[]>;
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
        const seedAbsenById = new Map(
          buildSeedSubmissions().map((seed) => [seed.id, seed.attendanceNumber])
        );
        const migratedSubmissions = parsed.submissions.map((sub) =>
          sub.attendanceNumber === undefined && seedAbsenById.has(sub.id)
            ? { ...sub, attendanceNumber: seedAbsenById.get(sub.id) }
            : sub
        );
        return {
          templates: parsed.templates,
          submissions: migratedSubmissions,
          katrolByTemplate: parsed.katrolByTemplate ?? {},
          activeTemplateId:
            parsed.activeTemplateId &&
            parsed.templates.some((t) => t.id === parsed.activeTemplateId)
              ? parsed.activeTemplateId
              : parsed.templates[0].id,
          markedTopScorersByTemplate: parsed.markedTopScorersByTemplate ?? {},
        };
      }
    }
  } catch {
    // Fallback to seed data
  }

  return {
    templates: INITIAL_TEMPLATES,
    submissions: buildSeedSubmissions(),
    katrolByTemplate: INITIAL_KATROL_BY_TEMPLATE,
    activeTemplateId: INITIAL_TEMPLATES[0].id,
    markedTopScorersByTemplate: {},
  };
}

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'scan', label: 'Scan Kamera', icon: Camera },
  { id: 'template', label: 'Template LJK', icon: LayoutTemplate },
  { id: 'rekap', label: 'Rekap & Katrol', icon: FileSpreadsheet },
  { id: 'analisis', label: 'Analisis & Grafik', icon: BarChart3 },
  { id: 'cadangkan', label: 'Backup & Saran', icon: Database },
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
  const [activeTemplateId, setActiveTemplateId] = useState<string>(initial.activeTemplateId);
  const [activeTab, setActiveTab] = useState<ActiveTab>('scan');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    try {
      const payload: PersistedWorkspace = {
        templates,
        submissions,
        katrolByTemplate,
        activeTemplateId,
        markedTopScorersByTemplate,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [templates, submissions, katrolByTemplate, activeTemplateId, markedTopScorersByTemplate]);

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
      markedTopScorersByTemplate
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

  const handleRestoreDemoData = () => {
    setTemplates(INITIAL_TEMPLATES);
    setSubmissions(buildSeedSubmissions());
    setKatrolByTemplate(INITIAL_KATROL_BY_TEMPLATE);
    setMarkedTopScorersByTemplate({});
    setActiveTemplateId(INITIAL_TEMPLATES[0].id);
    setRestoreStatus({
      type: 'success',
      message: 'Data contoh awal (2 template dan 18 lembar jawaban) berhasil dimuat ulang.',
    });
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
              onClick={() => setHelpOpen(true)}
              aria-label="Buka panduan penggunaan"
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 whitespace-nowrap shrink-0"
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Panduan</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1360px] w-full mx-auto">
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
              onSaveSubmission={handleSaveSubmission}
              onGoToRecap={() => setActiveTab('rekap')}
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
            />
          )}

          {activeTab === 'rekap' && (
            <RecapKatrolView
              template={activeTemplate}
              submissions={templateSubmissions}
              gradedSubmissions={gradedSubmissions}
              summary={summary}
              itemAnalysis={itemAnalysis}
              katrolConfig={activeKatrolConfig}
              markedTopScorerIds={activeMarkedTopScorerIds}
              onChangeKatrol={handleChangeKatrol}
              onToggleMarkTopScorers={handleToggleMarkTopScorers}
              onDeleteSubmission={handleDeleteSubmission}
              onImportSubmissions={handleImportSubmissions}
              onGoToScanner={() => setActiveTab('scan')}
            />
          )}

          {activeTab === 'analisis' && (
            <AnalysisChartsView
              template={activeTemplate}
              summary={summary}
              itemAnalysis={itemAnalysis}
              katrolConfig={activeKatrolConfig}
            />
          )}

          {activeTab === 'cadangkan' && (
            <BackupRoadmapView
              templates={templates}
              submissions={submissions}
              onExportJson={handleExportJson}
              onImportJsonFile={handleImportJsonFile}
              onRestoreDemoData={handleRestoreDemoData}
              onClearSubmissions={handleClearSubmissions}
              restoreStatus={restoreStatus}
            />
          )}
        </main>

        <footer className="py-6 px-4 text-center text-xs text-slate-500 border-t border-slate-200 bg-white mt-auto">
          <p className="font-medium">
            KoreksiLJK &mdash; Powered by <span className="font-bold text-teal-700">Ilyas Auliya Alqarany Spensago @2026</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Sistem Otomatisasi Penilaian & Analisis Lembar Jawaban Komprehensif Berbasis Standar Kemendikdasmen
          </p>
        </footer>
      </div>

      <HelpModal
        open={helpOpen}
        activeTab={activeTab}
        onClose={() => setHelpOpen(false)}
        onNavigateTab={setActiveTab}
      />
    </div>
  );
}
