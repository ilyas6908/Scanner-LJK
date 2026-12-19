import type { AnswerSelection, LjkTemplate } from '../types/ljk';
import { ASAS_SUBJECT_LIST, computeBubbleLayout, FIDUCIAL_NORM } from './omrEngine';
import { getQuestionCorrectOptions, isAnswerOptionSelected } from './scoring';

export type PaperSize = 'A4' | 'F4' | 'Letter';
export type PrintMode = 'blank' | 'answer_key';

export interface PaperDimensionsMm {
  widthMm: number;
  heightMm: number;
  label: string;
}

export const PAPER_SIZES: Record<PaperSize, PaperDimensionsMm> = {
  A4: { widthMm: 210, heightMm: 297, label: 'A4 (210×297 mm)' },
  F4: { widthMm: 215, heightMm: 330, label: 'F4 (215×330 mm)' },
  Letter: { widthMm: 215.9, heightMm: 279.4, label: 'Letter (216×279)' },
};

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates a vector-sharp SVG string for printing an LJK sheet directly to a physical printer at full DPI.
 */
export function buildPrintableLjkSvg(
  template: LjkTemplate,
  options: {
    paperSize?: PaperSize;
    mode?: PrintMode;
  } = {}
): string {
  const paper = PAPER_SIZES[options.paperSize ?? 'A4'];
  const w = paper.widthMm;
  const h = paper.heightMm;
  const isKeyMode = options.mode === 'answer_key';
  const isAsas = template.layoutPreset === 'mojokerto_asas';

  const filledAnswers: AnswerSelection[] = isKeyMode
    ? template.questions.map((q) =>
        q.allowMultipleAnswers ? getQuestionCorrectOptions(q) : q.correctOption
      )
    : [];

  const tl = { x: w * FIDUCIAL_NORM.tl.x, y: h * FIDUCIAL_NORM.tl.y };
  const tr = { x: w * FIDUCIAL_NORM.tr.x, y: h * FIDUCIAL_NORM.tr.y };
  const bl = { x: w * FIDUCIAL_NORM.bl.x, y: h * FIDUCIAL_NORM.bl.y };
  const br = { x: w * FIDUCIAL_NORM.br.x, y: h * FIDUCIAL_NORM.br.y };
  const mSize = Math.min(w, h) * FIDUCIAL_NORM.markerSize;

  const quadW = tr.x - tl.x;
  const quadH = bl.y - tl.y;
  const mapPt = (u: number, v: number) => ({
    x: tl.x + quadW * u,
    y: tl.y + quadH * v,
  });

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}mm" height="${h}mm" style="display:block;background:#ffffff;font-family:'Plus Jakarta Sans','DM Sans',Arial,sans-serif;">`
  );

  // 4 solid black corner fiducial markers
  for (const pt of [tl, tr, bl, br]) {
    parts.push(
      `<rect x="${(pt.x - mSize / 2).toFixed(2)}" y="${(pt.y - mSize / 2).toFixed(2)}" width="${mSize.toFixed(2)}" height="${mSize.toFixed(2)}" fill="#0f172a" />`
    );
  }

  if (isAsas) {
    const blue = '#1d4ed8';
    const rectUV = (u0: number, v0: number, u1: number, v1: number, fill = 'none') => {
      const p0 = mapPt(u0, v0);
      const p1 = mapPt(u1, v1);
      return `<rect x="${p0.x.toFixed(2)}" y="${p0.y.toFixed(2)}" width="${(p1.x - p0.x).toFixed(2)}" height="${(p1.y - p0.y).toFixed(2)}" fill="${fill}" stroke="${blue}" stroke-width="0.38" />`;
    };

    // Header boxes
    parts.push(rectUV(0.02, 0.01, 0.53, 0.19));
    parts.push(rectUV(0.03, 0.022, 0.11, 0.095, '#eff6ff'));
    const embCenter = mapPt(0.07, 0.058);
    parts.push(
      `<circle cx="${embCenter.x.toFixed(2)}" cy="${embCenter.y.toFixed(2)}" r="${(w * 0.024).toFixed(2)}" fill="none" stroke="${blue}" stroke-width="0.35" />`
    );

    const instLines = (
      template.institutionHeader ||
      'PEMERINTAH KABUPATEN MOJOKERTO\nDINAS PENDIDIKAN\nSMP NEGERI KABUPATEN MOJOKERTO'
    ).split('\n');
    const subLines = (
      template.examSubtitle ||
      'ASESMEN SUMATIF AKHIR SEMESTER I\nTAHUN PELAJARAN 2025/2026'
    ).split('\n');

    instLines.slice(0, 3).forEach((line, i) => {
      const pt = mapPt(0.32, 0.024 + i * 0.014);
      parts.push(
        `<text x="${pt.x.toFixed(2)}" y="${pt.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="2.8" font-weight="700" fill="${blue}">${escapeXml(line)}</text>`
      );
    });
    subLines.slice(0, 2).forEach((line, i) => {
      const pt = mapPt(0.32, 0.068 + i * 0.015);
      parts.push(
        `<text x="${pt.x.toFixed(2)}" y="${pt.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="3.1" font-weight="800" fill="${blue}">${escapeXml(line)}</text>`
      );
    });

    parts.push(rectUV(0.02, 0.098, 0.53, 0.118, blue));
    const ljPt = mapPt(0.275, 0.108);
    parts.push(
      `<text x="${ljPt.x.toFixed(2)}" y="${ljPt.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="3.3" font-weight="700" fill="#ffffff">${escapeXml(isKeyMode ? 'KUNCI JAWABAN GURU (MASTER)' : 'LEMBAR JAWABAN')}</text>`
    );

    const ccmPt = mapPt(0.275, 0.13);
    parts.push(
      `<text x="${ccmPt.x.toFixed(2)}" y="${ccmPt.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="2.4" font-weight="600" fill="${blue}">CONTOH CARA MENGHITAMKAN</text>`
    );

    const sampleR = w * 0.006;
    const miniBubble = (u: number, v: number, label: string, filled: boolean, cross = false) => {
      const p = mapPt(u, v);
      parts.push(
        `<circle cx="${p.x.toFixed(2)}" cy="${p.y.toFixed(2)}" r="${sampleR.toFixed(2)}" fill="${filled ? '#111827' : '#ffffff'}" stroke="${blue}" stroke-width="0.25" />`
      );
      if (!filled && label) {
        parts.push(
          `<text x="${p.x.toFixed(2)}" y="${(p.y + 0.1).toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="1.9" font-weight="600" fill="${blue}">${escapeXml(label)}</text>`
        );
      }
      if (cross) {
        parts.push(
          `<line x1="${(p.x - sampleR).toFixed(2)}" y1="${(p.y - sampleR).toFixed(2)}" x2="${(p.x + sampleR).toFixed(2)}" y2="${(p.y + sampleR).toFixed(2)}" stroke="#111827" stroke-width="0.3" />`
        );
      }
    };
    ['A', 'B', 'C', 'D'].forEach((l, i) => miniBubble(0.05 + i * 0.024, 0.155, l, l === 'B'));
    const benarPt = mapPt(0.155, 0.155);
    parts.push(
      `<text x="${benarPt.x.toFixed(2)}" y="${benarPt.y.toFixed(2)}" dominant-baseline="central" font-size="2.3" font-weight="600" fill="${blue}">BENAR</text>`
    );
    ['A', 'B', 'C', 'D'].forEach((l, i) => miniBubble(0.32 + i * 0.024, 0.155, l, false, l === 'C'));
    const salahPt = mapPt(0.425, 0.155);
    parts.push(
      `<text x="${salahPt.x.toFixed(2)}" y="${salahPt.y.toFixed(2)}" dominant-baseline="central" font-size="2.3" font-weight="600" fill="${blue}">Salah</text>`
    );

    // Top-right Petunjuk Pengisian
    parts.push(rectUV(0.545, 0.01, 0.98, 0.19));
    const petPt = mapPt(0.76, 0.025);
    parts.push(
      `<text x="${petPt.x.toFixed(2)}" y="${petPt.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="2.7" font-weight="700" fill="${blue}">PETUNJUK PENGISIAN</text>`
    );
    const hints = [
      '1. Isilah hanya dengan Pensil 2B',
      '2. Hitamkan jawaban yang Anda anggap benar',
      '3. Tulislah Nama Peserta, Kelas &amp; Sekolah di kolom',
      '4. Tulislah Nomor Peserta &amp; Tanggal Ujian di kotak',
      '5. Hitamkan bulatan Mata Pelajaran yang sesuai',
      '6. Bubuhkan Tanda Tangan pada kotak tersedia',
      '7. Jika salah hapus sebersih mungkin dg karet penghapus',
      '8. Lembar Jawaban ini tidak boleh kotor/sobek',
    ];
    hints.forEach((hLine, i) => {
      const pt = mapPt(0.558, 0.048 + i * 0.017);
      parts.push(
        `<text x="${pt.x.toFixed(2)}" y="${pt.y.toFixed(2)}" dominant-baseline="central" font-size="2.2" fill="${blue}">${hLine}</text>`
      );
    });

    // Middle boxes: NOMOR PESERTA
    parts.push(rectUV(0.02, 0.2, 0.33, 0.42));
    const npPt = mapPt(0.175, 0.214);
    parts.push(
      `<text x="${npPt.x.toFixed(2)}" y="${npPt.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="2.4" font-weight="700" fill="${blue}">NOMOR PESERTA</text>`
    );
    [0.04, 0.065, 0.105, 0.13, 0.155, 0.195, 0.22, 0.245, 0.285].forEach((uCol) => {
      parts.push(rectUV(uCol - 0.011, 0.224, uCol + 0.011, 0.244));
      for (let d = 0; d <= 9; d++) {
        miniBubble(uCol, 0.258 + d * 0.016, String(d), false);
      }
    });

    // NAMA / KELAS / TANDA TANGAN / SEKOLAH
    parts.push(rectUV(0.34, 0.2, 0.58, 0.28));
    const nmPt = mapPt(0.46, 0.214);
    parts.push(
      `<text x="${nmPt.x.toFixed(2)}" y="${nmPt.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="2.4" font-weight="700" fill="${blue}">NAMA PESERTA</text>`
    );
    parts.push(rectUV(0.34, 0.29, 0.455, 0.35));
    parts.push(rectUV(0.465, 0.29, 0.58, 0.35));
    const klsPt = mapPt(0.397, 0.303);
    const ttdPt = mapPt(0.522, 0.303);
    parts.push(
      `<text x="${klsPt.x.toFixed(2)}" y="${klsPt.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="2.2" font-weight="700" fill="${blue}">KELAS</text>`
    );
    parts.push(
      `<text x="${ttdPt.x.toFixed(2)}" y="${ttdPt.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="2.2" font-weight="700" fill="${blue}">TANDA TANGAN</text>`
    );
    const klsValPt = mapPt(0.397, 0.33);
    parts.push(
      `<text x="${klsValPt.x.toFixed(2)}" y="${klsValPt.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="2.6" font-weight="600" fill="#0f172a">${escapeXml(template.className)}</text>`
    );
    parts.push(rectUV(0.34, 0.36, 0.58, 0.42));
    const sklPt = mapPt(0.46, 0.373);
    parts.push(
      `<text x="${sklPt.x.toFixed(2)}" y="${sklPt.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="2.3" font-weight="700" fill="${blue}">NAMA SEKOLAH</text>`
    );

    // TANGGAL UJIAN
    parts.push(rectUV(0.59, 0.2, 0.74, 0.42));
    const tglPt = mapPt(0.665, 0.214);
    parts.push(
      `<text x="${tglPt.x.toFixed(2)}" y="${tglPt.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="2.3" font-weight="700" fill="${blue}">TANGGAL UJIAN</text>`
    );
    [0.61, 0.632, 0.656, 0.678, 0.702, 0.724].forEach((uCol) => {
      parts.push(rectUV(uCol - 0.009, 0.224, uCol + 0.009, 0.244));
      for (let d = 0; d <= 9; d++) {
        miniBubble(uCol, 0.258 + d * 0.016, String(d), false);
      }
    });

    // MATA PELAJARAN
    parts.push(rectUV(0.75, 0.2, 0.98, 0.42));
    const mpPt = mapPt(0.865, 0.214);
    parts.push(
      `<text x="${mpPt.x.toFixed(2)}" y="${mpPt.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="2.3" font-weight="700" fill="${blue}">MATA PELAJARAN</text>`
    );
    const subjUpper = template.subject.toUpperCase();
    ASAS_SUBJECT_LIST.forEach((subj, i) => {
      const vSubj = 0.236 + i * 0.0155;
      const isMatch =
        subjUpper.includes(subj) ||
        (subj === 'PABP' && subjUpper.includes('AGAMA')) ||
        (subj === 'PEND. PANCASILA' && subjUpper.includes('PANCASILA'));
      miniBubble(0.77, vSubj, '', isMatch);
      const lblPt = mapPt(0.785, vSubj);
      parts.push(
        `<text x="${lblPt.x.toFixed(2)}" y="${lblPt.y.toFixed(2)}" dominant-baseline="central" font-size="2.1" font-weight="${isMatch ? '700' : '500'}" fill="${blue}">${escapeXml(subj)}</text>`
      );
    });

    // JAWABAN Frame
    parts.push(rectUV(0.02, 0.43, 0.98, 0.72));
    const jwbPt = mapPt(0.5, 0.445);
    parts.push(
      `<text x="${jwbPt.x.toFixed(2)}" y="${jwbPt.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="2.9" font-weight="700" fill="${blue}">JAWABAN   (Bagian I: 1 jawaban · Bagian II: bisa lebih dari 1 jawaban)</text>`
    );

    const pI = mapPt(0.032, 0.487);
    const pII = mapPt(0.735, 0.487);
    parts.push(
      `<text x="${pI.x.toFixed(2)}" y="${pI.y.toFixed(2)}" dominant-baseline="central" font-size="3.4" font-weight="700" fill="${blue}">I.</text>`
    );
    parts.push(
      `<text x="${pII.x.toFixed(2)}" y="${pII.y.toFixed(2)}" dominant-baseline="central" font-size="3.4" font-weight="700" fill="${blue}">II.</text>`
    );

    // Section III Essay lines
    const pIII = mapPt(0.025, 0.742);
    parts.push(
      `<text x="${pIII.x.toFixed(2)}" y="${pIII.y.toFixed(2)}" dominant-baseline="central" font-size="3.4" font-weight="700" fill="${blue}">III.</text>`
    );
    for (let lineIdx = 0; lineIdx < 9; lineIdx++) {
      const vLine = 0.76 + lineIdx * 0.023;
      const pL = mapPt(0.025, vLine);
      const pR = mapPt(0.975, vLine);
      parts.push(
        `<line x1="${pL.x.toFixed(2)}" y1="${pL.y.toFixed(2)}" x2="${pR.x.toFixed(2)}" y2="${pR.y.toFixed(2)}" stroke="#60a5fa" stroke-width="0.28" />`
      );
    }
  } else {
    const hdrTL = mapPt(0.04, 0.02);
    const hdrBR = mapPt(0.96, 0.19);
    const hdrW = hdrBR.x - hdrTL.x;
    const hdrH = hdrBR.y - hdrTL.y;

    // Header frame
    parts.push(
      `<rect x="${hdrTL.x.toFixed(2)}" y="${hdrTL.y.toFixed(2)}" width="${hdrW.toFixed(2)}" height="${hdrH.toFixed(2)}" fill="none" stroke="#334155" stroke-width="0.45" />`
    );

    const titleText = isKeyMode
      ? 'KUNCI JAWABAN GURU (MASTER LJK)'
      : 'LEMBAR JAWABAN KOMPUTER (LJK)';

    parts.push(
      `<text x="${(hdrTL.x + 4).toFixed(2)}" y="${(hdrTL.y + 8.5).toFixed(2)}" font-size="5.2" font-weight="700" fill="#0f172a">${escapeXml(titleText)}</text>`
    );
    parts.push(
      `<text x="${(hdrTL.x + 4).toFixed(2)}" y="${(hdrTL.y + 15.5).toFixed(2)}" font-size="3.6" font-weight="600" fill="#334155">${escapeXml(`${template.name}  |  ${template.subject}  |  Paket ${template.packageCode}`)}</text>`
    );

    const studentLine = isKeyMode
      ? `Kunci Resmi — Jumlah Soal: ${template.questionCount}   |   KKM: ${template.passingScore}`
      : 'Nama Siswa: _____________________________    NIS: _______________';

    parts.push(
      `<text x="${(hdrTL.x + 4).toFixed(2)}" y="${(hdrTL.y + 24.5).toFixed(2)}" font-size="3.6" font-weight="500" fill="#1e293b">${escapeXml(studentLine)}</text>`
    );
    parts.push(
      `<text x="${(hdrTL.x + 4).toFixed(2)}" y="${(hdrTL.y + 32.5).toFixed(2)}" font-size="3.0" fill="#64748b">${escapeXml(`Kelas: ${template.className}  •  Tanggal: ${template.examDate}  •  Hitamkan bulatan penuh dengan pensil 2B/pulpen hitam`)}</text>`
    );
  }

  // Bubbles
  const slots = computeBubbleLayout(template);
  const refScale = Math.min(quadW, quadH);
  const seenQ = new Set<number>();

  for (const slot of slots) {
    if (!seenQ.has(slot.questionIndex)) {
      seenQ.add(slot.questionIndex);
      const offsetU = isAsas ? 0.042 : template.columns === 1 ? 0.13 : 0.15 / template.columns;
      const qNumU = Math.max(0.03, slot.u - offsetU);
      const qPos = mapPt(qNumU, slot.v);
      const fontSize = Math.max(2.3, slot.radiusNorm * refScale * 1.12);
      parts.push(
        `<text x="${qPos.x.toFixed(2)}" y="${qPos.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="${fontSize.toFixed(2)}" font-weight="700" font-family="'JetBrains Mono',monospace" fill="${isAsas ? '#1d4ed8' : '#0f172a'}">${isAsas ? String(slot.displayNumber) : `${String(slot.displayNumber).padStart(2, '0')}.`}</text>`
      );
    }

    const pt = mapPt(slot.u, slot.v);
    const r = Math.max(isAsas ? 1.4 : 1.8, slot.radiusNorm * refScale);
    const isFilled = isAnswerOptionSelected(filledAnswers[slot.questionIndex] ?? null, slot.option);

    if (isFilled) {
      parts.push(
        `<circle cx="${pt.x.toFixed(2)}" cy="${pt.y.toFixed(2)}" r="${r.toFixed(2)}" fill="#0f172a" stroke="#0f172a" stroke-width="0.35" />`
      );
    } else {
      const strokeColor = isAsas ? '#1d4ed8' : '#475569';
      parts.push(
        `<circle cx="${pt.x.toFixed(2)}" cy="${pt.y.toFixed(2)}" r="${r.toFixed(2)}" fill="#ffffff" stroke="${strokeColor}" stroke-width="0.32" />`
      );
      parts.push(
        `<text x="${pt.x.toFixed(2)}" y="${(pt.y + 0.12).toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="${Math.max(2.0, r * 0.92).toFixed(2)}" font-weight="600" fill="${strokeColor}">${escapeXml(slot.displayOption)}</text>`
      );
    }
  }

  parts.push('</svg>');
  return parts.join('');
}
