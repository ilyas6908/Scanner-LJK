import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileDown,
  MapPin,
  RefreshCw,
  Users,
} from 'lucide-react';
import type {
  GradedSubmission,
  ItemAnalysisResult,
  LearningSummary,
  LjkTemplate,
  RemedialCalendarAutoConfig,
  RemedialCalendarSession,
  SchoolIdentity,
} from '../types/ljk';
import { DEFAULT_SCHOOL_IDENTITY } from '../data/seedData';
import {
  buildRemedialPlan,
  createDefaultRemedialCalendarConfig,
  generateAutoRemedialSchedule,
} from '../utils/analytics';
import {
  exportRemedialScheduleIcs,
  exportRemedialScheduleToPdf,
} from '../utils/exporters';
import { HelpTooltip } from './HelpTooltip';

interface RemedialCalendarPanelProps {
  template: LjkTemplate;
  gradedSubmissions: GradedSubmission[];
  summary: LearningSummary;
  itemAnalysis: ItemAnalysisResult[];
  schoolIdentity?: SchoolIdentity;
}

const STORAGE_KEY = 'koreksiljk_remedial_schedule_v1';

interface StoredTemplateSchedule {
  config: RemedialCalendarAutoConfig;
  sessions: RemedialCalendarSession[];
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const WEEKDAY_HEADERS_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function loadStoredSchedule(templateId: string): StoredTemplateSchedule | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, StoredTemplateSchedule>;
    return parsed?.[templateId] ?? null;
  } catch {
    return null;
  }
}

function saveStoredSchedule(templateId: string, data: StoredTemplateSchedule): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: Record<string, StoredTemplateSchedule> = raw ? JSON.parse(raw) : {};
    parsed[templateId] = data;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    window.dispatchEvent(new CustomEvent('koreksiljk-local-data-changed'));
  } catch {
    // ignore storage quota failures
  }
}

function parseMonthStart(ymd: string): { year: number; month: number } {
  const m = ymd.match(/^(\d{4})-(\d{2})/);
  if (m) {
    return { year: Number(m[1]), month: Number(m[2]) - 1 };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function formatYmd(year: number, monthZeroIdx: number, day: number): string {
  const y = String(year);
  const m = String(monthZeroIdx + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const RemedialCalendarPanel: React.FC<RemedialCalendarPanelProps> = ({
  template,
  gradedSubmissions,
  summary,
  itemAnalysis,
  schoolIdentity = DEFAULT_SCHOOL_IDENTITY,
}) => {
  const plan = useMemo(
    () => buildRemedialPlan(gradedSubmissions, template, summary, itemAnalysis),
    [gradedSubmissions, template, summary, itemAnalysis]
  );

  const [config, setConfig] = useState<RemedialCalendarAutoConfig>(() => {
    const stored = loadStoredSchedule(template.id);
    return stored?.config ?? createDefaultRemedialCalendarConfig(template.examDate);
  });

  const [sessions, setSessions] = useState<RemedialCalendarSession[]>(() => {
    const stored = loadStoredSchedule(template.id);
    if (stored?.sessions && stored.sessions.length > 0) {
      return stored.sessions;
    }
    return generateAutoRemedialSchedule({
      plan,
      template,
      config: stored?.config ?? createDefaultRemedialCalendarConfig(template.examDate),
    });
  });

  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(() => {
    const firstDate = sessions[0]?.date || config.startDate;
    return parseMonthStart(firstDate);
  });

  const [selectedDate, setSelectedDate] = useState<string>(() => {
    return sessions[0]?.date || config.startDate;
  });

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(() => {
    return sessions[0]?.id ?? null;
  });

  const [notice, setNotice] = useState<string | null>(null);

  // Sync when active template changes
  useEffect(() => {
    const stored = loadStoredSchedule(template.id);
    const nextConfig =
      stored?.config ?? createDefaultRemedialCalendarConfig(template.examDate);
    setConfig(nextConfig);

    const freshGenerated = generateAutoRemedialSchedule({
      plan,
      template,
      config: nextConfig,
      existingSessions: stored?.sessions ?? [],
    });

    // If stored sessions existed, preserve teacher's manually chosen date/time/room/status per class
    const merged: RemedialCalendarSession[] = freshGenerated.map((gen) => {
      const prev = stored?.sessions?.find((s) => s.className === gen.className);
      if (!prev) return gen;
      return {
        ...gen,
        date: prev.date || gen.date,
        startTime: prev.startTime || gen.startTime,
        endTime: prev.endTime || gen.endTime,
        room: prev.room || gen.room,
        status: prev.status,
        notes: prev.notes,
      };
    });

    setSessions(merged);
    if (merged.length > 0) {
      setCalendarMonth(parseMonthStart(merged[0].date));
      setSelectedDate(merged[0].date);
      setSelectedSessionId(merged[0].id);
    } else {
      setCalendarMonth(parseMonthStart(nextConfig.startDate));
      setSelectedDate(nextConfig.startDate);
      setSelectedSessionId(null);
    }
  }, [template.id]);

  useEffect(() => {
    const handleReloaded = () => {
      const stored = loadStoredSchedule(template.id);
      if (stored?.config) {
        setConfig(stored.config);
      }
      if (stored?.sessions) {
        setSessions(stored.sessions);
        if (stored.sessions.length > 0) {
          setCalendarMonth(parseMonthStart(stored.sessions[0].date));
          setSelectedDate(stored.sessions[0].date);
          setSelectedSessionId(stored.sessions[0].id);
        }
      }
    };
    window.addEventListener('koreksiljk-remedial-reloaded', handleReloaded);
    return () => window.removeEventListener('koreksiljk-remedial-reloaded', handleReloaded);
  }, [template.id]);

  // Keep remedial students synced when Katrol/submissions change under the same template
  useEffect(() => {
    setSessions((prevSessions) => {
      const fresh = generateAutoRemedialSchedule({
        plan,
        template,
        config,
        existingSessions: prevSessions,
      });

      const merged = fresh.map((gen) => {
        const existing = prevSessions.find((s) => s.className === gen.className);
        if (!existing) return gen;
        return {
          ...gen,
          date: existing.date,
          startTime: existing.startTime,
          endTime: existing.endTime,
          room: existing.room,
          status: existing.status,
          notes: existing.notes,
        };
      });

      saveStoredSchedule(template.id, { config, sessions: merged });
      return merged;
    });
  }, [plan, template.id, template.passingScore]);

  const persistUpdate = (
    nextSessions: RemedialCalendarSession[],
    nextConfig: RemedialCalendarAutoConfig = config
  ) => {
    setSessions(nextSessions);
    saveStoredSchedule(template.id, { config: nextConfig, sessions: nextSessions });
  };

  const handleAutoSchedule = () => {
    const regenerated = generateAutoRemedialSchedule({
      plan,
      template,
      config,
      existingSessions: sessions,
    });
    persistUpdate(regenerated, config);
    if (regenerated.length > 0) {
      setCalendarMonth(parseMonthStart(regenerated[0].date));
      setSelectedDate(regenerated[0].date);
      setSelectedSessionId(regenerated[0].id);
      setNotice(
        `Jadwal remedial otomatis dibuat untuk ${regenerated.length} kelas (${plan.remedialCount} siswa di bawah KKM ${template.passingScore}).`
      );
    } else {
      setNotice('Tidak ada siswa di bawah KKM pada sesi ujian ini.');
    }
    setTimeout(() => setNotice(null), 3600);
  };

  const updateSessionField = (
    sessionId: string,
    patch: Partial<RemedialCalendarSession>
  ) => {
    const next = sessions.map((s) => (s.id === sessionId ? { ...s, ...patch } : s));
    persistUpdate(next);
    if (patch.date) {
      setSelectedDate(patch.date);
      setCalendarMonth(parseMonthStart(patch.date));
    }
  };

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, RemedialCalendarSession[]>();
    for (const s of sessions) {
      const list = map.get(s.date) ?? [];
      list.push(s);
      map.set(s.date, list);
    }
    return map;
  }, [sessions]);

  const calendarCells = useMemo(() => {
    const { year, month } = calendarMonth;
    const firstOfMonth = new Date(Date.UTC(year, month, 1));
    // Monday=0 .. Sunday=6
    const startOffset = (firstOfMonth.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

    const cells: Array<{
      ymd: string;
      day: number;
      inCurrentMonth: boolean;
    }> = [];

    for (let i = 0; i < totalCells; i++) {
      const dt = new Date(Date.UTC(year, month, 1 - startOffset + i));
      const y = dt.getUTCFullYear();
      const m = dt.getUTCMonth();
      const d = dt.getUTCDate();
      cells.push({
        ymd: formatYmd(y, m, d),
        day: d,
        inCurrentMonth: y === year && m === month,
      });
    }
    return cells;
  }, [calendarMonth]);

  const todayYmd = useMemo(() => {
    const now = new Date();
    return formatYmd(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const activeSession = useMemo(() => {
    if (selectedSessionId) {
      const found = sessions.find((s) => s.id === selectedSessionId);
      if (found) return found;
    }
    const daySessions = sessionsByDate.get(selectedDate);
    if (daySessions && daySessions.length > 0) return daySessions[0];
    return sessions[0] ?? null;
  }, [sessions, selectedSessionId, sessionsByDate, selectedDate]);

  const completedCount = sessions.filter((s) => s.status === 'selesai').length;

  const shiftMonth = (delta: number) => {
    setCalendarMonth((prev) => {
      const nextDate = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: nextDate.getUTCFullYear(), month: nextDate.getUTCMonth() };
    });
  };

  return (
    <section
      aria-label="Kalender Penjadwalan Sesi Remedial Kelas"
      className="rounded-xl border border-slate-200 bg-white p-5 space-y-5"
    >
      {/* Header & Export Actions */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-slate-100 pb-4">
        <div className="flex items-start gap-2.5">
          <CalendarIcon className="h-5 w-5 text-teal-700 mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-slate-900">
                Kalender Penjadwalan Sesi Remedial Kelas
              </h2>
              <HelpTooltip
                title="Penjadwalan Remedial Otomatis"
                content="Sistem mengelompokkan siswa yang belum mencapai KKM per kelas, menentukan topik prioritas dari butir soal tersulit, lalu mendistribusikan sesi ke hari aktif sekolah secara otomatis. Anda dapat mengubah tanggal/jam/ruang kapan saja."
              />
            </div>
            <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
              {plan.remedialCount > 0 ? (
                <>
                  <strong className="font-semibold text-rose-700">{plan.remedialCount} siswa</strong> belum mencapai KKM ({template.passingScore}) tersebar di{' '}
                  <strong className="font-semibold text-slate-900">{sessions.length} kelas</strong> ·{' '}
                  <span className="text-emerald-700 font-medium">{completedCount}/{sessions.length} sesi selesai</span>
                </>
              ) : (
                `Seluruh ${plan.totalStudents} siswa telah mencapai KKM (${template.passingScore}).`
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
          <button
            type="button"
            disabled={plan.remedialCount === 0}
            onClick={handleAutoSchedule}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45 transition-colors"
          >
            <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Jadwalkan Otomatis</span>
          </button>

          <button
            type="button"
            disabled={sessions.length === 0}
            onClick={() => {
              exportRemedialScheduleIcs(sessions, template, schoolIdentity);
              setNotice('File kalender (.ics) jadwal remedial berhasil diunduh.');
              setTimeout(() => setNotice(null), 3200);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-45 transition-colors"
          >
            <Download className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            <span>Ekspor Kalender (.ics)</span>
          </button>

          <button
            type="button"
            disabled={sessions.length === 0}
            onClick={() => {
              exportRemedialScheduleToPdf({ sessions, template, schoolIdentity });
              setNotice('Dokumen PDF jadwal remedial kelas berhasil diunduh.');
              setTimeout(() => setNotice(null), 3200);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-45 transition-colors"
          >
            <FileDown className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
            <span>Unduh Jadwal PDF</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="no-print flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* Auto-Scheduling Parameters Bar */}
      {plan.remedialCount > 0 && (
        <div className="no-print grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 sm:grid-cols-3 lg:grid-cols-6 items-end">
          <div>
            <label htmlFor="rem-start-date" className="block text-[11px] font-semibold text-slate-700 mb-1">
              Tanggal Mulai
            </label>
            <input
              id="rem-start-date"
              type="date"
              value={config.startDate}
              onChange={(e) => {
                const nextCfg = { ...config, startDate: e.target.value };
                setConfig(nextCfg);
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-800"
            />
          </div>

          <div>
            <label htmlFor="rem-start-time" className="block text-[11px] font-semibold text-slate-700 mb-1">
              Jam Mulai Default
            </label>
            <input
              id="rem-start-time"
              type="time"
              value={config.defaultStartTime}
              onChange={(e) => setConfig({ ...config, defaultStartTime: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-800"
            />
          </div>

          <div>
            <label htmlFor="rem-duration" className="block text-[11px] font-semibold text-slate-700 mb-1">
              Durasi Sesi
            </label>
            <select
              id="rem-duration"
              value={config.durationMinutes}
              onChange={(e) => setConfig({ ...config, durationMinutes: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
            >
              <option value={45}>45 menit</option>
              <option value={60}>60 menit</option>
              <option value={90}>90 menit</option>
            </select>
          </div>

          <div>
            <label htmlFor="rem-per-day" className="block text-[11px] font-semibold text-slate-700 mb-1">
              Kapasitas per Hari
            </label>
            <select
              id="rem-per-day"
              value={config.sessionsPerDay}
              onChange={(e) =>
                setConfig({ ...config, sessionsPerDay: Number(e.target.value) === 2 ? 2 : 1 })
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
            >
              <option value={1}>1 kelas / hari</option>
              <option value={2}>2 kelas / hari</option>
            </select>
          </div>

          <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 cursor-pointer h-[32px]">
            <input
              type="checkbox"
              checked={config.skipWeekends}
              onChange={(e) => setConfig({ ...config, skipWeekends: e.target.checked })}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span className="truncate">Lewati Sab–Min</span>
          </label>

          <button
            type="button"
            onClick={handleAutoSchedule}
            className="inline-flex h-[32px] items-center justify-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-3 text-xs font-semibold text-teal-900 hover:bg-teal-100 transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            <span>Terapkan Pola</span>
          </button>
        </div>
      )}

      {plan.remedialCount === 0 ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-6 text-center space-y-1.5">
          <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-700" aria-hidden="true" />
          <h3 className="font-display text-sm font-bold text-emerald-950">
            Tidak Ada Siswa yang Memerlukan Remedial
          </h3>
          <p className="text-xs text-emerald-800">
            Semua peserta ujian pada template aktif telah mencapai batas KKM ({template.passingScore}).
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Monthly Interactive Calendar Grid */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                {MONTH_NAMES_ID[calendarMonth.month]} {calendarMonth.year}
              </h3>
              <div className="flex items-center gap-1.5 no-print">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Bulan sebelumnya"
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = sessions[0]?.date || todayYmd;
                    setCalendarMonth(parseMonthStart(target));
                    setSelectedDate(target);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Sesi Pertama
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Bulan berikutnya"
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-[11px] font-semibold text-slate-600">
                {WEEKDAY_HEADERS_ID.map((dayName, i) => (
                  <div
                    key={dayName}
                    className={`py-2 ${i >= 5 ? 'text-rose-600' : ''}`}
                  >
                    {dayName}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 bg-white">
                {calendarCells.map((cell) => {
                  const daySessions = sessionsByDate.get(cell.ymd) ?? [];
                  const isSelected = selectedDate === cell.ymd;
                  const isToday = todayYmd === cell.ymd;
                  return (
                    <div
                      key={cell.ymd}
                      onClick={() => {
                        setSelectedDate(cell.ymd);
                        if (daySessions.length > 0) {
                          setSelectedSessionId(daySessions[0].id);
                        }
                      }}
                      className={`min-h-[82px] p-1.5 text-left transition-colors cursor-pointer ${
                        !cell.inCurrentMonth
                          ? 'bg-slate-50/70 text-slate-400'
                          : isSelected
                            ? 'bg-teal-50/60 ring-1 ring-inset ring-teal-500'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span
                          className={`inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[11px] font-semibold tabular-nums ${
                            isToday
                              ? 'bg-teal-700 text-white'
                              : isSelected
                                ? 'text-teal-900 font-bold'
                                : ''
                          }`}
                        >
                          {cell.day}
                        </span>
                        {daySessions.length > 0 && (
                          <span className="font-mono text-[10px] font-bold text-teal-700">
                            {daySessions.length} sesi
                          </span>
                        )}
                      </div>

                      <div className="space-y-1">
                        {daySessions.map((sess) => {
                          const isSessionActive = activeSession?.id === sess.id;
                          return (
                            <button
                              key={sess.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDate(cell.ymd);
                                setSelectedSessionId(sess.id);
                              }}
                              className={`w-full rounded px-1.5 py-0.5 text-left text-[10px] font-semibold leading-tight truncate border transition-colors ${
                                sess.status === 'selesai'
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                  : isSessionActive
                                    ? 'border-teal-600 bg-teal-700 text-white'
                                    : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                              }`}
                              title={`Remedial ${sess.className} (${sess.startTime}–${sess.endTime}) · ${sess.students.length} siswa`}
                            >
                              {sess.className} · {sess.students.length} sw ({sess.startTime})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Quick Summary Strip of All Class Sessions */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-600">
                Daftar Semua Sesi Kelas Terjadwal ({sessions.length}):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sessions.map((sess) => {
                  const isActive = activeSession?.id === sess.id;
                  return (
                    <button
                      key={sess.id}
                      type="button"
                      onClick={() => {
                        setSelectedSessionId(sess.id);
                        setSelectedDate(sess.date);
                        setCalendarMonth(parseMonthStart(sess.date));
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        isActive
                          ? 'border-teal-600 bg-teal-50 text-teal-900 font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          sess.status === 'selesai' ? 'bg-emerald-600' : 'bg-amber-500'
                        }`}
                      />
                      <span>{sess.className}</span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {sess.date.slice(5)} · {sess.students.length} siswa
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Selected Session Inspector & Remedial Roster */}
          <div className="lg:col-span-5">
            {activeSession ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
                <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-teal-700 px-2 py-0.5 text-xs font-bold text-white">
                        Kelas {activeSession.className}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          activeSession.status === 'selesai'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-amber-200 bg-amber-50 text-amber-900'
                        }`}
                      >
                        {activeSession.status === 'selesai' ? 'Selesai' : 'Terjadwal'}
                      </span>
                    </div>
                    <h3 className="mt-1.5 font-display text-sm font-bold text-slate-900">
                      Sesi Remedial {activeSession.subject}
                    </h3>
                    <p className="text-[11px] text-slate-500">{activeSession.examName}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      updateSessionField(activeSession.id, {
                        status: activeSession.status === 'selesai' ? 'terjadwal' : 'selesai',
                      })
                    }
                    className={`no-print shrink-0 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                      activeSession.status === 'selesai'
                        ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                        : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    }`}
                  >
                    {activeSession.status === 'selesai' ? 'Tandai Terjadwal' : 'Tandai Selesai'}
                  </button>
                </div>

                {/* Editable Session Slot Details */}
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label
                      htmlFor="sess-date"
                      className="block text-[11px] font-semibold text-slate-600 mb-1"
                    >
                      Tanggal Sesi
                    </label>
                    <input
                      id="sess-date"
                      type="date"
                      value={activeSession.date}
                      onChange={(e) =>
                        updateSessionField(activeSession.id, { date: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="sess-room"
                      className="block text-[11px] font-semibold text-slate-600 mb-1"
                    >
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-slate-500" aria-hidden="true" />
                        Ruang / Lokasi
                      </span>
                    </label>
                    <input
                      id="sess-room"
                      type="text"
                      value={activeSession.room}
                      onChange={(e) =>
                        updateSessionField(activeSession.id, { room: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="sess-start"
                      className="block text-[11px] font-semibold text-slate-600 mb-1"
                    >
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-slate-500" aria-hidden="true" />
                        Jam Mulai
                      </span>
                    </label>
                    <input
                      id="sess-start"
                      type="time"
                      value={activeSession.startTime}
                      onChange={(e) =>
                        updateSessionField(activeSession.id, { startTime: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="sess-end"
                      className="block text-[11px] font-semibold text-slate-600 mb-1"
                    >
                      Jam Selesai
                    </label>
                    <input
                      id="sess-end"
                      type="time"
                      value={activeSession.endTime}
                      onChange={(e) =>
                        updateSessionField(activeSession.id, { endTime: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                    />
                  </div>
                </div>

                {/* Focus Topics */}
                {activeSession.focusTopics.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-slate-700">
                      Fokus Topik Penguatan:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeSession.focusTopics.map((tp) => (
                        <span
                          key={tp}
                          className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-800"
                        >
                          {tp}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Notes */}
                <div>
                  <label
                    htmlFor="sess-notes"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    Catatan Agenda Sesi
                  </label>
                  <input
                    id="sess-notes"
                    type="text"
                    value={activeSession.notes ?? ''}
                    onChange={(e) =>
                      updateSessionField(activeSession.id, { notes: e.target.value })
                    }
                    placeholder="Contoh: Bawa LKPD remedial dan pembahasan soal tersulit..."
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  />
                </div>

                {/* Student List Below KKM in this Class */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                      Peserta Remedial ({activeSession.students.length} siswa)
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      KKM {template.passingScore}
                    </span>
                  </div>

                  <div className="max-h-[230px] overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                    {activeSession.students.map((st) => (
                      <div
                        key={st.id}
                        className="flex items-start justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">
                            {st.studentName}
                          </div>
                          <div className="font-mono text-[10px] text-slate-500">
                            NIS {st.studentId}
                            {st.attendanceNumber ? ` · Absen ${st.attendanceNumber}` : ''}
                          </div>
                          {st.weakTopics.length > 0 && (
                            <div className="mt-0.5 text-[10px] text-rose-700 truncate">
                              Perlu penguatan: {st.weakTopics.join(', ')}
                            </div>
                          )}
                        </div>
                        <div className="text-right shrink-0 font-mono tabular-nums">
                          <div className="font-bold text-rose-700">{st.finalScore}</div>
                          <div className="text-[10px] text-slate-500">-{st.scoreGap} poin</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                Pilih tanggal atau sesi kelas pada kalender untuk melihat rincian jadwal remedial.
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
