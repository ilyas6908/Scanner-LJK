import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, HelpCircle, Lightbulb, X } from 'lucide-react';
import type { ActiveTab } from '../types/ljk';
import { HELP_GUIDES, WORKFLOW_ORDER } from '../data/helpGuides';

interface HelpModalProps {
  open: boolean;
  activeTab: ActiveTab;
  onClose: () => void;
  onNavigateTab: (tab: ActiveTab) => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({
  open,
  activeTab,
  onClose,
  onNavigateTab,
}) => {
  const [selectedTab, setSelectedTab] = useState<ActiveTab>(activeTab);

  useEffect(() => {
    if (open) {
      setSelectedTab(activeTab);
    }
  }, [open, activeTab]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const guide = HELP_GUIDES[selectedTab];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 no-print"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-modal-title"
        className="w-full max-w-3xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
            <h2 id="help-modal-title" className="font-display text-base font-bold text-slate-900">
              Panduan Singkat Penggunaan KoreksiLJK
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* 5-Step Workflow Switcher */}
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 overflow-x-auto">
          <div className="flex flex-wrap items-center gap-1.5">
            {WORKFLOW_ORDER.map((tabId, idx) => {
              const g = HELP_GUIDES[tabId];
              const isSelected = selectedTab === tabId;
              const isCurrentWorkspace = activeTab === tabId;
              return (
                <React.Fragment key={tabId}>
                  <button
                    type="button"
                    onClick={() => setSelectedTab(tabId)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-teal-700 text-white'
                        : isCurrentWorkspace
                          ? 'border border-teal-300 bg-teal-50 text-teal-900'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {g.stepOrder}. {g.shortLabel}
                  </button>
                  {idx < WORKFLOW_ORDER.length - 1 && (
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Guide Body */}
        <div className="overflow-y-auto p-6 space-y-5">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900">{guide.title}</h3>
            <p className="mt-1 text-sm text-slate-600 leading-relaxed">{guide.summary}</p>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-800">Langkah Penggunaan</div>
            <ol className="space-y-2.5">
              {guide.steps.map((step, i) => (
                <li
                  key={i}
                  className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-700"
                >
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-700 font-mono text-[11px] font-bold text-white">
                    {i + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="rounded-lg border border-slate-200 bg-amber-50/50 p-4 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <Lightbulb className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
              Tips Lapangan untuk Guru
            </div>
            <ul className="space-y-1.5">
              {guide.tips.map((tip, i) => (
                <li key={i} className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          {selectedTab !== activeTab ? (
            <button
              type="button"
              onClick={() => {
                onNavigateTab(selectedTab);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              Buka Tab {guide.shortLabel}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : (
            <span className="text-xs text-slate-500">
              Anda sedang melihat panduan untuk tab yang aktif saat ini.
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Mengerti, Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
