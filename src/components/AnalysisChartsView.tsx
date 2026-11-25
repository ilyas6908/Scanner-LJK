import React, { useMemo, useState } from 'react';
import type {
  ItemAnalysisResult,
  ItemStatusLabel,
  KatrolConfig,
  LearningSummary,
  LjkTemplate,
} from '../types/ljk';
import { HelpTooltip } from './HelpTooltip';

interface AnalysisChartsViewProps {
  template: LjkTemplate;
  summary: LearningSummary;
  itemAnalysis: ItemAnalysisResult[];
  katrolConfig: KatrolConfig;
}

export const AnalysisChartsView: React.FC<AnalysisChartsViewProps> = ({
  template,
  summary,
  itemAnalysis,
  katrolConfig,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | ItemStatusLabel>('all');
  const [hoveredBucket, setHoveredBucket] = useState<number | null>(null);
  const [hoveredItem, setHoveredItem] = useState<ItemAnalysisResult | null>(null);

  const statusCounts = useMemo(() => {
    const counts: Record<ItemStatusLabel, number> = {
      Diterima: 0,
      'Revisi Pengecoh': 0,
      'Perlu Perbaikan': 0,
      Dibuang: 0,
    };
    for (const it of itemAnalysis) {
      counts[it.status]++;
    }
    return counts;
  }, [itemAnalysis]);

  const filteredItems = useMemo(() => {
    if (statusFilter === 'all') return itemAnalysis;
    return itemAnalysis.filter((it) => it.status === statusFilter);
  }, [itemAnalysis, statusFilter]);

  const maxBucketCount = useMemo(() => {
    const rawMax = Math.max(
      4,
      ...summary.distribution.map((b) => Math.max(b.rawCount, b.finalCount))
    );
    return Math.ceil(rawMax / 4) * 4;
  }, [summary.distribution]);

  const totalItems = Math.max(1, itemAnalysis.length);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Analisis Hasil Belajar & Butir Soal
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Statistik capaian kelas, ketuntasan per topik/KD, tingkat kesukaran (P), daya pembeda (D), dan analisis pengecoh pada {template.name}.
        </p>
      </div>

      {/* Top Row: Distribution Chart & Topic Mastery Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Chart 1: Score Distribution (Raw vs Final/Katrol) */}
        <section className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Grafik Distribusi Nilai Siswa
              </h2>
              <p className="text-xs text-slate-500">
                Perbandingan sebaran nilai asli vs nilai akhir {katrolConfig.enabled ? '(sesudah katrol)' : '(katrol nonaktif)'}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-slate-400" />
                Nilai Asli
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-teal-600" />
                Nilai Akhir
              </span>
            </div>
          </div>

          <div className="relative">
            <svg
              viewBox="0 0 540 240"
              role="img"
              aria-label="Grafik batang distribusi nilai siswa"
              className="w-full h-auto overflow-visible"
            >
              {/* Horizontal grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((frac, i) => {
                const y = 195 - frac * 165;
                const tickVal = Math.round(frac * maxBucketCount);
                return (
                  <g key={i}>
                    <line x1={40} y1={y} x2={520} y2={y} stroke="#e2e8f0" strokeWidth={1} />
                    <text
                      x={32}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-mono"
                    >
                      {tickVal}
                    </text>
                  </g>
                );
              })}

              {/* Bars */}
              {summary.distribution.map((b, idx) => {
                const groupX = 55 + idx * 78;
                const barW = 24;
                const rawH = (b.rawCount / maxBucketCount) * 165;
                const finalH = (b.finalCount / maxBucketCount) * 165;
                const isHovered = hoveredBucket === idx;

                return (
                  <g
                    key={b.label}
                    onMouseEnter={() => setHoveredBucket(idx)}
                    onMouseLeave={() => setHoveredBucket(null)}
                    className="cursor-pointer"
                  >
                    {isHovered && (
                      <rect
                        x={groupX - 6}
                        y={22}
                        width={62}
                        height={175}
                        rx={4}
                        fill="#f1f5f9"
                      />
                    )}
                    <rect
                      x={groupX}
                      y={195 - rawH}
                      width={barW}
                      height={Math.max(2, rawH)}
                      rx={3}
                      fill="#94a3b8"
                    />
                    <rect
                      x={groupX + barW + 4}
                      y={195 - finalH}
                      width={barW}
                      height={Math.max(2, finalH)}
                      rx={3}
                      fill="#0d9488"
                    />
                    <text
                      x={groupX + barW / 2}
                      y={190 - rawH}
                      textAnchor="middle"
                      className="fill-slate-600 text-[10px] font-mono font-semibold"
                    >
                      {b.rawCount}
                    </text>
                    <text
                      x={groupX + barW + 4 + barW / 2}
                      y={190 - finalH}
                      textAnchor="middle"
                      className="fill-teal-800 text-[10px] font-mono font-semibold"
                    >
                      {b.finalCount}
                    </text>
                    <text
                      x={groupX + barW + 2}
                      y={215}
                      textAnchor="middle"
                      className="fill-slate-600 text-[11px] font-mono"
                    >
                      {b.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        {/* Chart 2: Topic / KD Mastery Horizontal Bars */}
        <section className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Grafik Capaian per Topik / Kompetensi Dasar
              </h2>
              <p className="text-xs text-slate-500">
                Persentase ketuntasan jawaban benar siswa dibandingkan batas KKM ({template.passingScore}%)
              </p>
            </div>
          </div>

          <div className="space-y-3.5 pt-1">
            {summary.topicAnalysis.map((tp) => {
              const barColor =
                tp.masteryStatus === 'Tuntas'
                  ? 'bg-emerald-600'
                  : tp.masteryStatus === 'Perlu Penguatan'
                    ? 'bg-amber-500'
                    : 'bg-red-600';
              const textColor =
                tp.masteryStatus === 'Tuntas'
                  ? 'text-emerald-700'
                  : tp.masteryStatus === 'Perlu Penguatan'
                    ? 'text-amber-700'
                    : 'text-red-700';
              return (
                <div key={tp.topic} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-900 truncate pr-2">
                      {tp.topic}{' '}
                      <span className="text-slate-400 font-normal">({tp.questionCount} soal)</span>
                    </span>
                    <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                      <strong className="text-slate-900">{tp.averageAccuracy}%</strong>{' '}
                      <span className={`font-semibold ${textColor}`}>· {tp.masteryStatus}</span>
                    </span>
                  </div>
                  <div className="relative h-3 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
                      style={{ width: `${Math.min(100, tp.averageAccuracy)}%` }}
                    />
                    {/* KKM Marker */}
                    <div
                      title={`Batas KKM ${template.passingScore}%`}
                      className="absolute top-0 bottom-0 w-0.5 bg-slate-900/70"
                      style={{ left: `${Math.min(100, template.passingScore)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Second Row: Item Difficulty (P) vs Discrimination (D) Scatter Plot + Quality Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-8 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Peta Kuadran Butir Soal: Kesukaran (P) vs Daya Pembeda (D)
                </h2>
                <HelpTooltip
                  title="Membaca Indeks P dan D"
                  content="P (0–1) menunjukkan proporsi siswa yang menjawab benar (0.30–0.70 = sedang). D (-1 s.d. +1) mengukur kemampuan soal membedakan siswa kelompok atas dan bawah (≥ 0.30 = baik)."
                />
              </div>
              <p className="text-xs text-slate-500">
                Arahkan kursor pada titik nomor soal untuk melihat detail kualitas butir soal. Zona ideal: P 0.30–0.70 dan D ≥ 0.30.
              </p>
            </div>
            {hoveredItem && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-mono tabular-nums">
                Soal #{hoveredItem.questionNumber}: P={hoveredItem.difficultyIndex.toFixed(2)} · D=
                {hoveredItem.discriminationIndex.toFixed(2)} ({hoveredItem.status})
              </div>
            )}
          </div>

          <svg
            viewBox="0 0 640 260"
            role="img"
            aria-label="Grafik kuadran kesukaran dan daya pembeda butir soal"
            className="w-full h-auto overflow-visible"
          >
            {/* Ideal zone rectangle: P in [0.30, 0.70], D >= 0.30 */}
            {/* x = 55 + P * 550; y = 210 - ((D + 0.4) / 1.4) * 185 */}
            <rect
              x={55 + 0.3 * 550}
              y={210 - ((1.0 + 0.4) / 1.4) * 185}
              width={0.4 * 550}
              height={((1.0 - 0.3) / 1.4) * 185}
              fill="#f0fdfa"
              stroke="#99f6e4"
              strokeDasharray="4 3"
            />
            <text
              x={55 + 0.5 * 550}
              y={17}
              textAnchor="middle"
              className="fill-teal-700 text-[10px] font-semibold"
            >
              Zona Soal Ideal (P 0.30–0.70, D ≥ 0.30)
            </text>

            {/* Y-axis grid lines for D */}
            {[-0.2, 0.0, 0.2, 0.3, 0.5, 0.8, 1.0].map((dVal) => {
              const y = 210 - ((dVal + 0.4) / 1.4) * 185;
              return (
                <g key={dVal}>
                  <line
                    x1={55}
                    y1={y}
                    x2={605}
                    y2={y}
                    stroke={dVal === 0.2 || dVal === 0 ? '#cbd5e1' : '#f1f5f9'}
                    strokeDasharray={dVal === 0.2 ? '3 3' : undefined}
                  />
                  <text
                    x={47}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-500 text-[10px] font-mono"
                  >
                    {dVal.toFixed(1)}
                  </text>
                </g>
              );
            })}

            {/* X-axis ticks for P */}
            {[0, 0.2, 0.3, 0.5, 0.7, 0.8, 1.0].map((pVal) => {
              const x = 55 + pVal * 550;
              return (
                <g key={pVal}>
                  <line x1={x} y1={25} x2={x} y2={210} stroke="#f1f5f9" />
                  <text
                    x={x}
                    y={228}
                    textAnchor="middle"
                    className="fill-slate-500 text-[10px] font-mono"
                  >
                    {pVal.toFixed(1)}
                  </text>
                </g>
              );
            })}

            <text x={330} y={248} textAnchor="middle" className="fill-slate-600 text-[11px] font-medium">
              Tingkat Kesukaran (P): Sukar (&lt;0.30) · Sedang (0.30–0.70) · Mudah (&gt;0.70)
            </text>

            {/* Plot item nodes */}
            {itemAnalysis.map((it) => {
              const cx = 55 + Math.max(0, Math.min(1, it.difficultyIndex)) * 550;
              const clampedD = Math.max(-0.35, Math.min(1, it.discriminationIndex));
              const cy = 210 - ((clampedD + 0.4) / 1.4) * 185;
              const fill =
                it.status === 'Diterima'
                  ? '#059669'
                  : it.status === 'Revisi Pengecoh'
                    ? '#0284c7'
                    : it.status === 'Perlu Perbaikan'
                      ? '#d97706'
                      : '#dc2626';
              return (
                <g
                  key={it.questionNumber}
                  onMouseEnter={() => setHoveredItem(it)}
                  onMouseLeave={() => setHoveredItem(null)}
                  className="cursor-pointer"
                >
                  <circle cx={cx} cy={cy} r={10} fill={fill} fillOpacity={0.88} stroke="#ffffff" strokeWidth={1.5} />
                  <text
                    x={cx}
                    y={cy + 3.5}
                    textAnchor="middle"
                    className="fill-white text-[9px] font-mono font-bold pointer-events-none"
                  >
                    {it.questionNumber}
                  </text>
                </g>
              );
            })}
          </svg>
        </section>

        {/* Item Bank Quality Summary */}
        <section className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Kelayakan Butir Soal
            </h2>
            <p className="text-xs text-slate-500">
              Klasifikasi otomatis berdasarkan indeks P, D, dan efektivitas pengecoh.
            </p>
          </div>

          <div className="h-3.5 w-full rounded-full overflow-hidden flex bg-slate-100">
            <div
              className="bg-emerald-600"
              style={{ width: `${(statusCounts['Diterima'] / totalItems) * 100}%` }}
            />
            <div
              className="bg-sky-600"
              style={{ width: `${(statusCounts['Revisi Pengecoh'] / totalItems) * 100}%` }}
            />
            <div
              className="bg-amber-500"
              style={{ width: `${(statusCounts['Perlu Perbaikan'] / totalItems) * 100}%` }}
            />
            <div
              className="bg-red-600"
              style={{ width: `${(statusCounts['Dibuang'] / totalItems) * 100}%` }}
            />
          </div>

          <div className="divide-y divide-slate-100 text-xs">
            {(
              [
                {
                  label: 'Diterima' as const,
                  color: 'text-emerald-700',
                  desc: 'Layak masuk bank soal',
                },
                {
                  label: 'Revisi Pengecoh' as const,
                  color: 'text-sky-700',
                  desc: 'Opsi pengecoh kurang berfungsi (<5%)',
                },
                {
                  label: 'Perlu Perbaikan' as const,
                  color: 'text-amber-700',
                  desc: 'Terlalu mudah/sukar atau D < 0.20',
                },
                {
                  label: 'Dibuang' as const,
                  color: 'text-red-700',
                  desc: 'Daya pembeda negatif/sangat rendah',
                },
              ]
            ).map((row) => (
              <div key={row.label} className="flex items-center justify-between py-2.5">
                <div>
                  <div className={`font-semibold ${row.color}`}>{row.label}</div>
                  <div className="text-[11px] text-slate-500">{row.desc}</div>
                </div>
                <div className="font-mono text-base font-bold tabular-nums text-slate-900">
                  {statusCounts[row.label]}{' '}
                  <span className="text-[11px] font-normal text-slate-500">soal</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Detailed Item Analysis Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 p-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Tabel Analisis Butir Soal & Sebaran Pengecoh
            </h2>
            <p className="text-xs text-slate-500">
              Menampilkan proporsi jawaban per pilihan (A–E) dan saran tindak lanjut tiap nomor.
            </p>
          </div>
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
            {(['all', 'Diterima', 'Revisi Pengecoh', 'Perlu Perbaikan', 'Dibuang'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    statusFilter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all' ? 'Semua' : st}
                </button>
              )
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <th className="py-2.5 px-3 text-center">No</th>
                <th className="py-2.5 px-3 text-center">Kunci</th>
                <th className="py-2.5 px-3">Topik / KD</th>
                <th className="py-2.5 px-3 text-right">Benar</th>
                <th className="py-2.5 px-3 text-right">Kesukaran (P)</th>
                <th className="py-2.5 px-3 text-right">Daya Pembeda (D)</th>
                <th className="py-2.5 px-3">Sebaran Opsi (Pengecoh)</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Rekomendasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.map((it) => {
                const statusColor =
                  it.status === 'Diterima'
                    ? 'text-emerald-700'
                    : it.status === 'Revisi Pengecoh'
                      ? 'text-sky-700'
                      : it.status === 'Perlu Perbaikan'
                        ? 'text-amber-700'
                        : 'text-red-700';

                return (
                  <tr key={it.questionNumber} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 text-center font-mono font-bold tabular-nums text-slate-800">
                      {it.questionNumber}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold text-teal-700">
                      {it.correctOption}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{it.topic}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {it.correctCount}/{it.totalResponses}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <span className="font-semibold text-slate-900">
                        {it.difficultyIndex.toFixed(2)}
                      </span>{' '}
                      <span className="text-slate-500">({it.difficultyLabel})</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <span
                        className={`font-semibold ${
                          it.discriminationIndex >= 0.3
                            ? 'text-emerald-700'
                            : it.discriminationIndex >= 0.2
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }`}
                      >
                        {it.discriminationIndex.toFixed(2)}
                      </span>{' '}
                      <span className="text-slate-500">({it.discriminationLabel})</span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
                        {it.distractors.map((d) => (
                          <span
                            key={d.option}
                            className={`px-1 rounded ${
                              d.isCorrect
                                ? 'bg-emerald-50 text-emerald-800 font-bold'
                                : d.isEffective
                                  ? 'text-slate-600'
                                  : 'text-slate-400'
                            }`}
                          >
                            {d.option}:{Math.round(d.percentage)}%
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className={`py-2.5 px-3 font-semibold whitespace-nowrap ${statusColor}`}>
                      {it.status}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 max-w-xs">{it.recommendation}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
