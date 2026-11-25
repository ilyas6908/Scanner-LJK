import type { AnswerSelection, LjkTemplate } from '../types/ljk';
import { computeBubbleLayout, FIDUCIAL_NORM } from './omrEngine';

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

  const filledAnswers: AnswerSelection[] = isKeyMode
    ? template.questions.map((q) => q.correctOption)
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

  const hdrTL = mapPt(0.04, 0.02);
  const hdrBR = mapPt(0.96, 0.19);
  const hdrW = hdrBR.x - hdrTL.x;
  const hdrH = hdrBR.y - hdrTL.y;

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

  // Bubbles
  const slots = computeBubbleLayout(template);
  const refScale = Math.min(quadW, quadH);
  const seenQ = new Set<number>();

  for (const slot of slots) {
    if (!seenQ.has(slot.questionIndex)) {
      seenQ.add(slot.questionIndex);
      const qNumU = Math.max(
        0.03,
        slot.u - (template.columns === 1 ? 0.13 : 0.15 / template.columns)
      );
      const qPos = mapPt(qNumU, slot.v);
      const fontSize = Math.max(2.8, slot.radiusNorm * refScale * 1.12);
      parts.push(
        `<text x="${qPos.x.toFixed(2)}" y="${qPos.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="${fontSize.toFixed(2)}" font-weight="700" font-family="'JetBrains Mono',monospace" fill="#0f172a">${String(slot.questionNumber).padStart(2, '0')}.</text>`
      );
    }

    const pt = mapPt(slot.u, slot.v);
    const r = Math.max(1.8, slot.radiusNorm * refScale);
    const isFilled = filledAnswers[slot.questionIndex] === slot.option;

    if (isFilled) {
      parts.push(
        `<circle cx="${pt.x.toFixed(2)}" cy="${pt.y.toFixed(2)}" r="${r.toFixed(2)}" fill="#0f172a" stroke="#0f172a" stroke-width="0.35" />`
      );
    } else {
      parts.push(
        `<circle cx="${pt.x.toFixed(2)}" cy="${pt.y.toFixed(2)}" r="${r.toFixed(2)}" fill="#ffffff" stroke="#475569" stroke-width="0.35" />`
      );
      parts.push(
        `<text x="${pt.x.toFixed(2)}" y="${(pt.y + 0.15).toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="${Math.max(2.3, r * 0.92).toFixed(2)}" font-weight="600" fill="#475569">${slot.option}</text>`
      );
    }
  }

  parts.push('</svg>');
  return parts.join('');
}
