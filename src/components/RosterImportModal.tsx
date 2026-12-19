import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { RosterStudent } from '../types/ljk';
import { JUNIOR_HIGH_CLASS_OPTIONS } from '../data/seedData';
import {
  downloadRosterExportXlsx,
  downloadRosterTemplateXlsx,
  generateRosterTemplateCsv,
  mergeRosterStudents,
  normalizeClassName,
  parseRosterSpreadsheet,
  type RosterImportResult,
} from '../utils/csvImporter';

interface RosterImportModalProps {
  open: boolean;
  onClose: () => void;
  rosterStudents: RosterStudent[];
  defaultClass?: string;
  onUpdateRosterStudents: (next: RosterStudent[]) => void;
  onSelectClassAfterImport?: (className: string) => void;
}

const PAGE_SIZE = 50;

export const RosterImportModal: React.FC<RosterImportModalProps> = ({
  open,
  onClose,
  rosterStudents,
  defaultClass = '7A',
  onUpdateRosterStudents,
  onSelectClassAfterImport,
}) => {
  const [activeTab, setActiveTab] = useState<'list' | 'import'>(
    rosterStudents.length > 0 ? 'list' : 'import'
  );
  const [fallbackClass, setFallbackClass] = useState<string>(
    JUNIOR_HIGH_CLASS_OPTIONS.includes(defaultClass) ? defaultClass : '7A'
  );
  const [mergeMode, setMergeMode] = useState<'merge' | 'replace_classes' | 'replace_all'>('merge');
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<RosterImportResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [downloadingXlsx, setDownloadingXlsx] = useState(false);
  const [exportingListXlsx, setExportingListXlsx] = useState(false);

  // Roster list filter & pagination
  const [listClassFilter, setListClassFilter] = useState<string>('all');
  const [listSearch, setListSearch] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Add student form
  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [manualName, setManualName] = useState('');
  const [manualNis, setManualNis] = useState('');
  const [manualAbsen, setManualAbsen] = useState('');
  const [manualClass, setManualClass] = useState(
    JUNIOR_HIGH_CLASS_OPTIONS.includes(defaultClass) ? defaultClass : '7A'
  );

  // Inline edit / delete state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAbsen, setEditAbsen] = useState('');
  const [editNis, setEditNis] = useState('');
  const [editName, setEditName] = useState('');
  const [editClass, setEditClass] = useState('7A');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearClass, setConfirmClearClass] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(rosterStudents.length > 0 ? 'list' : 'import');
      setCurrentPage(1);
    }
  }, [open, rosterStudents.length]);

  const classSummary = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of rosterStudents) {
      map.set(s.className, (map.get(s.className) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], 'id'));
  }, [rosterStudents]);

  const allAvailableClasses = useMemo(() => {
    const set = new Set(JUNIOR_HIGH_CLASS_OPTIONS);
    for (const s of rosterStudents) {
      if (s.className) set.add(s.className);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [rosterStudents]);

  const filteredStudents = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return rosterStudents
      .filter((s) => (listClassFilter === 'all' ? true : s.className === listClassFilter))
      .filter((s) => {
        if (!q) return true;
        return (
          s.studentName.toLowerCase().includes(q) ||
          s.studentId.toLowerCase().includes(q) ||
          s.attendanceNumber.toLowerCase().includes(q) ||
          s.className.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const clsCmp = a.className.localeCompare(b.className, 'id');
        if (clsCmp !== 0) return clsCmp;
        const na = Number(a.attendanceNumber);
        const nb = Number(b.attendanceNumber);
        if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
        return a.studentName.localeCompare(b.studentName, 'id');
      });
  }, [rosterStudents, listClassFilter, listSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedStudents = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredStudents.slice(start, start + PAGE_SIZE);
  }, [filteredStudents, safePage]);

  const previewClassCounts = useMemo(() => {
    if (!importResult) return [];
    const map = new Map<string, number>();
    for (const s of importResult.students) {
      map.set(s.className, (map.get(s.className) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], 'id'));
  }, [importResult]);

  if (!open) return null;

  const handleDownloadCsvTemplate = () => {
    const csv = generateRosterTemplateCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'template-daftar-siswa-7A-9H.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadXlsxTemplate = async () => {
    setDownloadingXlsx(true);
    try {
      await downloadRosterTemplateXlsx();
    } finally {
      setDownloadingXlsx(false);
    }
  };

  const handleExportCurrentRoster = async () => {
    if (filteredStudents.length === 0) return;
    setExportingListXlsx(true);
    try {
      await downloadRosterExportXlsx(filteredStudents);
    } finally {
      setExportingListXlsx(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFileName(file.name);
    setErrorMessage(null);
    setImportResult(null);

    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseRosterSpreadsheet(buffer, file.name, fallbackClass);
      setImportResult(parsed);
    } catch {
      setErrorMessage('Gagal membaca file. Pastikan format Excel (.xlsx/.xls) atau CSV (.csv) valid.');
    }
    e.target.value = '';
  };

  const handleConfirmImport = () => {
    if (!importResult || importResult.students.length === 0) return;
    const updated = mergeRosterStudents(rosterStudents, importResult.students, mergeMode);
    onUpdateRosterStudents(updated);
    const firstImportedClass = importResult.students[0]?.className;
    if (firstImportedClass && onSelectClassAfterImport) {
      onSelectClassAfterImport(firstImportedClass);
    }
    setImportResult(null);
    setSelectedFileName(null);
    setActiveTab('list');
  };

  const handleAddManualStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim()) return;
    const normClass = normalizeClassName(manualClass, '7A');
    const sameClassCount = rosterStudents.filter((s) => s.className === normClass).length;
    const newStudent: RosterStudent = {
      id: `ros-man-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      studentName: manualName.trim(),
      studentId: manualNis.trim() || `${normClass}-${String(sameClassCount + 1).padStart(3, '0')}`,
      attendanceNumber: manualAbsen.trim() || String(sameClassCount + 1).padStart(2, '0'),
      className: normClass,
    };
    onUpdateRosterStudents([...rosterStudents, newStudent]);
    onSelectClassAfterImport?.(normClass);
    setManualName('');
    setManualNis('');
    setManualAbsen('');
    setShowAddForm(false);
    setListClassFilter(normClass);
    setCurrentPage(1);
  };

  const startEditRow = (st: RosterStudent) => {
    setEditingId(st.id);
    setEditAbsen(st.attendanceNumber);
    setEditNis(st.studentId);
    setEditName(st.studentName);
    setEditClass(st.className);
    setConfirmDeleteId(null);
  };

  const saveEditRow = () => {
    if (!editingId || !editName.trim()) return;
    const normClass = normalizeClassName(editClass, '7A');
    onUpdateRosterStudents(
      rosterStudents.map((s) =>
        s.id === editingId
          ? {
              ...s,
              attendanceNumber: editAbsen.trim() || s.attendanceNumber,
              studentId: editNis.trim() || s.studentId,
              studentName: editName.trim(),
              className: normClass,
            }
          : s
      )
    );
    setEditingId(null);
  };

  const deleteStudentRow = (id: string) => {
    onUpdateRosterStudents(rosterStudents.filter((s) => s.id !== id));
    setConfirmDeleteId(null);
    if (editingId === id) setEditingId(null);
  };

  const handleClearClass = (cls: string) => {
    onUpdateRosterStudents(rosterStudents.filter((s) => s.className !== cls));
    setConfirmClearClass(null);
    if (listClassFilter === cls) setListClassFilter('all');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs" onClick={onClose} />
      <div
        role="dialog"
        aria-labelledby="roster-modal-title"
        className="relative z-10 flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="roster-modal-title" className="font-display text-base font-bold text-slate-900">
                Kelola Daftar Siswa Nyata ({rosterStudents.length} Siswa · 7A – 9H)
              </h2>
              <p className="text-xs text-slate-600">
                Tambah, ubah, hapus, atau impor data siswa dari Excel/CSV — tersinkron langsung ke koreksi LJK.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal daftar siswa"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/60 px-6">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('list')}
              className={`border-b-2 py-2.5 px-4 text-xs font-semibold transition-colors ${
                activeTab === 'list'
                  ? 'border-teal-700 text-teal-800 bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Daftar Siswa ({rosterStudents.length}) · Tambah / Ubah / Hapus
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('import')}
              className={`border-b-2 py-2.5 px-4 text-xs font-semibold transition-colors ${
                activeTab === 'import'
                  ? 'border-teal-700 text-teal-800 bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Impor Excel / CSV &amp; Template
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-6 space-y-5">
          {activeTab === 'list' ? (
            <>
              {/* Toolbar */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <select
                    aria-label="Filter kelas daftar siswa"
                    value={listClassFilter}
                    onChange={(e) => {
                      setListClassFilter(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                  >
                    <option value="all">Semua Kelas ({rosterStudents.length} siswa)</option>
                    {allAvailableClasses.map((cls) => {
                      const cnt = rosterStudents.filter((s) => s.className === cls).length;
                      if (cnt === 0 && !JUNIOR_HIGH_CLASS_OPTIONS.includes(cls)) return null;
                      return (
                        <option key={cls} value={cls}>
                          Kelas {cls} ({cnt} siswa)
                        </option>
                      );
                    })}
                  </select>

                  <div className="relative flex-1 min-w-[200px] max-w-xs">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={listSearch}
                      onChange={(e) => {
                        setListSearch(e.target.value);
                        setCurrentPage(1);
                      }}
                      placeholder="Cari nama, NIS, atau absen..."
                      aria-label="Cari siswa dalam daftar"
                      className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={filteredStudents.length === 0 || exportingListXlsx}
                    onClick={handleExportCurrentRoster}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-45"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    {exportingListXlsx ? 'Menyiapkan...' : 'Ekspor Excel (.xlsx)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddForm((v) => !v);
                      if (listClassFilter !== 'all') {
                        setManualClass(listClassFilter);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Tambah Siswa
                  </button>
                </div>
              </div>

              {/* Add Student Form */}
              {showAddForm && (
                <form
                  onSubmit={handleAddManualStudent}
                  className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-teal-950">
                      Tambah Siswa Baru ke Daftar Nyata
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAddForm(false)}
                      className="text-xs text-slate-500 hover:text-slate-800"
                    >
                      Tutup
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={manualAbsen}
                      onChange={(e) => setManualAbsen(e.target.value)}
                      placeholder="No. Absen"
                      aria-label="Nomor absen siswa baru"
                      className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono"
                    />
                    <input
                      type="text"
                      value={manualNis}
                      onChange={(e) => setManualNis(e.target.value)}
                      placeholder="NIS / NISN"
                      aria-label="NIS siswa baru"
                      className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono"
                    />
                    <input
                      type="text"
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      placeholder="Nama lengkap siswa..."
                      aria-label="Nama siswa baru"
                      className="col-span-2 sm:col-span-5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                    />
                    <select
                      aria-label="Kelas siswa baru"
                      value={manualClass}
                      onChange={(e) => setManualClass(e.target.value)}
                      className="sm:col-span-1 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-semibold"
                    >
                      {allAvailableClasses.map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={!manualName.trim()}
                      className="col-span-2 sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Simpan
                    </button>
                  </div>
                </form>
              )}

              {/* Student Table */}
              {filteredStudents.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center space-y-2">
                  <Users className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
                  <p className="text-xs font-semibold text-slate-700">
                    {rosterStudents.length === 0
                      ? 'Belum ada data siswa tersimpan.'
                      : 'Tidak ada siswa yang cocok dengan filter pencarian.'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setShowAddForm(true)}
                      className="font-semibold text-teal-700 underline"
                    >
                      + Tambah Siswa Manual
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('import')}
                      className="font-semibold text-slate-700 underline"
                    >
                      Impor dari Excel / CSV
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="sticky top-0 z-10 bg-slate-50 text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2.5 text-center w-12">No</th>
                            <th className="px-3 py-2.5 text-center w-16">Absen</th>
                            <th className="px-3 py-2.5 w-28">NIS</th>
                            <th className="px-3 py-2.5">Nama Siswa</th>
                            <th className="px-3 py-2.5 text-center w-20">Kelas</th>
                            <th className="px-3 py-2.5 text-right w-36">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {pagedStudents.map((st, idx) => {
                            const rowNum = (safePage - 1) * PAGE_SIZE + idx + 1;
                            const isEditing = editingId === st.id;
                            const isConfirmDelete = confirmDeleteId === st.id;

                            if (isEditing) {
                              return (
                                <tr key={st.id} className="bg-amber-50/70">
                                  <td className="px-3 py-2 text-center font-mono text-slate-500">
                                    {rowNum}
                                  </td>
                                  <td className="px-2 py-1.5">
                                    <input
                                      type="text"
                                      value={editAbsen}
                                      onChange={(e) => setEditAbsen(e.target.value)}
                                      aria-label="Edit absen"
                                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs"
                                    />
                                  </td>
                                  <td className="px-2 py-1.5">
                                    <input
                                      type="text"
                                      value={editNis}
                                      onChange={(e) => setEditNis(e.target.value)}
                                      aria-label="Edit NIS"
                                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                                    />
                                  </td>
                                  <td className="px-2 py-1.5">
                                    <input
                                      type="text"
                                      value={editName}
                                      onChange={(e) => setEditName(e.target.value)}
                                      aria-label="Edit nama siswa"
                                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                                    />
                                  </td>
                                  <td className="px-2 py-1.5">
                                    <select
                                      aria-label="Edit kelas"
                                      value={editClass}
                                      onChange={(e) => setEditClass(e.target.value)}
                                      className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-xs font-semibold"
                                    >
                                      {allAvailableClasses.map((cls) => (
                                        <option key={cls} value={cls}>
                                          {cls}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td className="px-3 py-1.5 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={!editName.trim()}
                                        onClick={saveEditRow}
                                        className="inline-flex items-center gap-1 rounded bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 disabled:opacity-45"
                                      >
                                        <Check className="h-3 w-3" aria-hidden="true" />
                                        Simpan
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingId(null)}
                                        className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                                      >
                                        Batal
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            }

                            return (
                              <tr key={st.id} className="hover:bg-slate-50">
                                <td className="px-3 py-2 text-center font-mono text-slate-500 tabular-nums">
                                  {rowNum}
                                </td>
                                <td className="px-3 py-2 text-center font-mono font-semibold text-slate-700 tabular-nums">
                                  {st.attendanceNumber || '—'}
                                </td>
                                <td className="px-3 py-2 font-mono text-slate-700 tabular-nums">
                                  {st.studentId}
                                </td>
                                <td className="px-3 py-2 font-medium text-slate-900">
                                  {st.studentName}
                                </td>
                                <td className="px-3 py-2 text-center font-semibold text-teal-800">
                                  {st.className}
                                </td>
                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                  {isConfirmDelete ? (
                                    <div className="inline-flex items-center gap-1.5 rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[11px]">
                                      <span className="font-medium text-red-800">Hapus?</span>
                                      <button
                                        type="button"
                                        onClick={() => deleteStudentRow(st.id)}
                                        className="font-bold text-red-700 underline"
                                      >
                                        Ya
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="text-slate-600 underline"
                                      >
                                        Batal
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => startEditRow(st)}
                                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-900"
                                      >
                                        <Pencil className="h-3 w-3" aria-hidden="true" />
                                        Ubah
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(st.id)}
                                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 hover:border-red-300"
                                      >
                                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                                        Hapus
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Pagination Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
                    <span>
                      Menampilkan{' '}
                      <strong className="text-slate-900">
                        {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredStudents.length)}
                      </strong>{' '}
                      dari <strong className="text-slate-900">{filteredStudents.length}</strong> siswa
                    </span>
                    {totalPages > 1 && (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                          Prev
                        </button>
                        <span className="font-mono text-xs px-1">
                          Hal {safePage} / {totalPages}
                        </span>
                        <button
                          type="button"
                          disabled={safePage >= totalPages}
                          onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45"
                        >
                          Next
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              {/* Step 1: Download Template Excel / CSV */}
              <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-teal-950">
                      1. Unduh Template Daftar Nama Siswa (7A – 9H)
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Berisi kolom <span className="font-mono font-semibold">No Absen, NIS, Nama Siswa, Kelas</span> beserta daftar kode kelas 7A–9H.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={downloadingXlsx}
                      onClick={handleDownloadXlsxTemplate}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                      {downloadingXlsx ? 'Menyiapkan...' : 'Template Excel (.xlsx)'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadCsvTemplate}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                    >
                      <Download className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                      Template CSV
                    </button>
                  </div>
                </div>
              </div>

              {/* Step 2: Upload Excel / CSV */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-bold text-slate-900">
                    2. Unggah Daftar Siswa Nyata dari Excel atau CSV
                  </div>
                  <div className="flex items-center gap-2">
                    <label htmlFor="roster-fallback-class" className="text-[11px] text-slate-600">
                      Kelas default (jika kolom Kelas kosong):
                    </label>
                    <select
                      id="roster-fallback-class"
                      value={fallbackClass}
                      onChange={(e) => setFallbackClass(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
                    >
                      {JUNIOR_HIGH_CLASS_OPTIONS.map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-5 text-center space-y-2.5">
                  <Upload className="mx-auto h-7 w-7 text-teal-700" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {selectedFileName
                        ? `File terpilih: ${selectedFileName}`
                        : 'Pilih file daftar siswa (.xlsx, .xls, atau .csv)'}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Kolom dikenali otomatis: No Absen, NIS/NISN, Nama Siswa, Kelas (7A–9H)
                    </p>
                  </div>
                  <label className="cursor-pointer inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Pilih File Excel / CSV
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv,.txt"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                </div>

                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                {importResult && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-semibold text-emerald-900">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                        <span>Berhasil membaca {importResult.importedCount} siswa siap disinkronkan.</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {previewClassCounts.map(([cls, cnt]) => (
                          <span
                            key={cls}
                            className="rounded-md border border-emerald-200 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800"
                          >
                            {cls}: {cnt}
                          </span>
                        ))}
                      </div>
                    </div>

                    {importResult.students.length > 0 && (
                      <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                        <table className="w-full text-left text-[11px]">
                          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                            <tr>
                              <th className="px-2.5 py-1.5">Absen</th>
                              <th className="px-2.5 py-1.5">NIS</th>
                              <th className="px-2.5 py-1.5">Nama Siswa</th>
                              <th className="px-2.5 py-1.5">Kelas</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {importResult.students.slice(0, 10).map((st) => (
                              <tr key={st.id}>
                                <td className="px-2.5 py-1 font-mono">{st.attendanceNumber}</td>
                                <td className="px-2.5 py-1 font-mono">{st.studentId}</td>
                                <td className="px-2.5 py-1 font-medium text-slate-900">{st.studentName}</td>
                                <td className="px-2.5 py-1 font-semibold text-teal-800">{st.className}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {importResult.students.length > 10 && (
                          <div className="px-2.5 py-1 text-[10px] text-slate-500 bg-slate-50 border-t border-slate-100">
                            Menampilkan 10 dari {importResult.students.length} siswa...
                          </div>
                        )}
                      </div>
                    )}

                    {importResult.errors.length > 0 && (
                      <div className="text-[11px] text-amber-800 max-h-20 overflow-y-auto">
                        {importResult.errors.map((err, i) => (
                          <div key={i}>• {err}</div>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
                      <select
                        aria-label="Mode penggabungan daftar siswa"
                        value={mergeMode}
                        onChange={(e) => setMergeMode(e.target.value as typeof mergeMode)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                      >
                        <option value="merge">Gabungkan &amp; Perbarui Daftar yang Ada</option>
                        <option value="replace_classes">Ganti Siswa pada Kelas yang Diunggah Saja</option>
                        <option value="replace_all">Ganti Seluruh Daftar Siswa</option>
                      </select>
                      <button
                        type="button"
                        disabled={importResult.importedCount === 0}
                        onClick={handleConfirmImport}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45"
                      >
                        Simpan {importResult.importedCount} Siswa ke Daftar Nyata
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Class Summary Chips */}
              {classSummary.length > 0 && (
                <div className="border-t border-slate-200 pt-4 space-y-2">
                  <div className="text-xs font-bold text-slate-900">
                    Ringkasan Kelas Tersimpan ({rosterStudents.length} siswa total)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {classSummary.map(([cls, count]) => (
                      <div
                        key={cls}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setListClassFilter(cls);
                            setCurrentPage(1);
                            setActiveTab('list');
                          }}
                          className="font-bold text-slate-800 hover:text-teal-700"
                          title={`Lihat siswa kelas ${cls}`}
                        >
                          {cls}
                        </button>
                        <span className="font-mono text-slate-500">({count} siswa)</span>
                        {confirmClearClass === cls ? (
                          <span className="inline-flex items-center gap-1 text-[10px] text-red-700">
                            <button
                              type="button"
                              onClick={() => handleClearClass(cls)}
                              className="font-bold underline"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmClearClass(null)}
                              className="text-slate-600 underline"
                            >
                              Batal
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmClearClass(cls)}
                            title={`Hapus semua siswa di kelas ${cls}`}
                            aria-label={`Hapus semua siswa di kelas ${cls}`}
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
