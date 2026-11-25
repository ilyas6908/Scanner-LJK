import type { AnswerSelection, LjkTemplate, OptionLetter } from '../types/ljk';
import { OPTION_LETTERS } from './scoring';

export interface Point2D {
  x: number;
  y: number;
}

export interface CornerQuad {
  tl: Point2D;
  tr: Point2D;
  bl: Point2D;
  br: Point2D;
}

export interface BubbleSlot {
  questionIndex: number;
  questionNumber: number;
  optionIndex: number;
  option: OptionLetter;
  u: number; // normalized [0..1] inside fiducial quad
  v: number; // normalized [0..1] inside fiducial quad
  radiusNorm: number;
}

export interface BubbleReading {
  questionIndex: number;
  option: OptionLetter;
  fillRatio: number; // 0..1
  pixelX: number;
  pixelY: number;
  isMarked: boolean;
}

export interface QuestionOmrResult {
  questionNumber: number;
  selected: AnswerSelection;
  confidence: number; // 0..100
  bubbles: BubbleReading[];
}

export interface OmrScanResult {
  markersDetected: boolean;
  corners: CornerQuad;
  answers: AnswerSelection[];
  questions: QuestionOmrResult[];
  averageConfidence: number;
  processingMs: number;
}

export interface PixelBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export const FIDUCIAL_NORM = {
  tl: { x: 0.06, y: 0.06 },
  tr: { x: 0.94, y: 0.06 },
  bl: { x: 0.06, y: 0.94 },
  br: { x: 0.94, y: 0.94 },
  markerSize: 0.034,
};

/**
 * Computes exact normalized coordinates (u, v) in [0..1] relative to the 4 fiducial centers.
 * (0,0) = TL marker center, (1,0) = TR marker center, (0,1) = BL marker center, (1,1) = BR marker center.
 */
export function computeBubbleLayout(template: LjkTemplate): BubbleSlot[] {
  const slots: BubbleSlot[] = [];
  const cols = template.columns;
  const qCount = template.questionCount;
  const optCount = template.optionCount;
  const rowsPerCol = Math.ceil(qCount / cols);

  const gridLeft = 0.04;
  const gridWidth = 0.92;
  const gridTop = 0.245;
  const gridHeight = 0.705;

  const colWidth = gridWidth / cols;
  const rowStep = gridHeight / Math.max(1, rowsPerCol);
  const bubbleRadius = Math.min(colWidth * 0.052, rowStep * 0.33, 0.0155);

  for (let qIdx = 0; qIdx < qCount; qIdx++) {
    const colIdx = Math.floor(qIdx / rowsPerCol);
    const rowIdx = qIdx % rowsPerCol;
    const colStart = gridLeft + colIdx * colWidth;

    const optionsStart = colStart + colWidth * 0.26;
    const optionsSpan = colWidth * 0.66;
    const optionStep = optCount > 1 ? optionsSpan / (optCount - 1) : 0;

    const v = gridTop + (rowIdx + 0.5) * rowStep;

    for (let oIdx = 0; oIdx < optCount; oIdx++) {
      const u = optionsStart + oIdx * optionStep;
      slots.push({
        questionIndex: qIdx,
        questionNumber: qIdx + 1,
        optionIndex: oIdx,
        option: OPTION_LETTERS[oIdx],
        u,
        v,
        radiusNorm: bubbleRadius,
      });
    }
  }

  return slots;
}

export function bilinearMap(quad: CornerQuad, u: number, v: number): Point2D {
  const topX = quad.tl.x + (quad.tr.x - quad.tl.x) * u;
  const topY = quad.tl.y + (quad.tr.y - quad.tl.y) * u;
  const botX = quad.bl.x + (quad.br.x - quad.bl.x) * u;
  const botY = quad.bl.y + (quad.br.y - quad.bl.y) * u;
  return {
    x: topX + (botX - topX) * v,
    y: topY + (botY - topY) * v,
  };
}

function getLuminanceAt(buf: PixelBuffer, x: number, y: number): number {
  const ix = Math.max(0, Math.min(buf.width - 1, Math.round(x)));
  const iy = Math.max(0, Math.min(buf.height - 1, Math.round(y)));
  const idx = (iy * buf.width + ix) * 4;
  return 0.299 * buf.data[idx] + 0.587 * buf.data[idx + 1] + 0.114 * buf.data[idx + 2];
}

/**
 * Finds the best dark square fiducial marker inside a quadrant search box.
 */
function findMarkerInRegion(
  buf: PixelBuffer,
  x0Frac: number,
  y0Frac: number,
  x1Frac: number,
  y1Frac: number
): Point2D | null {
  const { width, height } = buf;
  const xStart = Math.max(0, Math.floor(width * x0Frac));
  const yStart = Math.max(0, Math.floor(height * y0Frac));
  const xEnd = Math.min(width - 1, Math.floor(width * x1Frac));
  const yEnd = Math.min(height - 1, Math.floor(height * y1Frac));

  const regW = xEnd - xStart + 1;
  const regH = yEnd - yStart + 1;
  if (regW < 12 || regH < 12) return null;

  // Compute local luminance threshold (mean - 28% range, bounded)
  let sumLum = 0;
  let minLum = 255;
  let maxLum = 0;
  let sampleCount = 0;
  const step = Math.max(1, Math.floor(Math.min(regW, regH) / 60));

  for (let y = yStart; y <= yEnd; y += step) {
    for (let x = xStart; x <= xEnd; x += step) {
      const lum = getLuminanceAt(buf, x, y);
      sumLum += lum;
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
      sampleCount++;
    }
  }

  if (maxLum - minLum < 45) return null; // Too flat/blank to hold a marker
  const avgLum = sumLum / Math.max(1, sampleCount);
  const threshold = Math.min(avgLum * 0.68, minLum + (maxLum - minLum) * 0.38);

  // Downsampled grid BFS to locate solid square dark clusters
  const ds = Math.max(1, Math.floor(Math.min(width, height) / 360));
  const gw = Math.ceil(regW / ds);
  const gh = Math.ceil(regH / ds);
  const binary = new Uint8Array(gw * gh);
  const visited = new Uint8Array(gw * gh);

  for (let gy = 0; gy < gh; gy++) {
    const py = Math.min(yEnd, yStart + gy * ds);
    for (let gx = 0; gx < gw; gx++) {
      const px = Math.min(xEnd, xStart + gx * ds);
      if (getLuminanceAt(buf, px, py) <= threshold) {
        binary[gy * gw + gx] = 1;
      }
    }
  }

  let bestScore = -1;
  let bestCentroid: Point2D | null = null;
  const expectedSide = Math.min(width, height) * FIDUCIAL_NORM.markerSize / ds;
  const minPixels = Math.max(6, expectedSide * expectedSide * 0.25);

  const queueX = new Int32Array(gw * gh);
  const queueY = new Int32Array(gw * gh);

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const startIdx = gy * gw + gx;
      if (binary[startIdx] === 0 || visited[startIdx] === 1) continue;

      let head = 0;
      let tail = 0;
      queueX[tail] = gx;
      queueY[tail] = gy;
      tail++;
      visited[startIdx] = 1;

      let count = 0;
      let sumX = 0;
      let sumY = 0;
      let minGx = gx;
      let maxGx = gx;
      let minGy = gy;
      let maxGy = gy;

      while (head < tail) {
        const cx = queueX[head];
        const cy = queueY[head];
        head++;

        count++;
        sumX += cx;
        sumY += cy;
        if (cx < minGx) minGx = cx;
        if (cx > maxGx) maxGx = cx;
        if (cy < minGy) minGy = cy;
        if (cy > maxGy) maxGy = cy;

        const neighbors = [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ];
        for (let k = 0; k < 4; k++) {
          const nx = neighbors[k][0];
          const ny = neighbors[k][1];
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
          const nIdx = ny * gw + nx;
          if (binary[nIdx] === 1 && visited[nIdx] === 0) {
            visited[nIdx] = 1;
            queueX[tail] = nx;
            queueY[tail] = ny;
            tail++;
          }
        }
      }

      if (count < minPixels) continue;

      const bw = maxGx - minGx + 1;
      const bh = maxGy - minGy + 1;
      const aspect = Math.min(bw, bh) / Math.max(bw, bh);
      const solidity = count / (bw * bh);

      // Fiducial markers are solid squares (high solidity, ~1:1 aspect, reasonable size)
      if (aspect < 0.55 || solidity < 0.55) continue;
      if (bw > gw * 0.5 || bh > gh * 0.5) continue;

      const sizeMatch = 1 - Math.min(0.8, Math.abs(Math.sqrt(count) - expectedSide) / Math.max(4, expectedSide));
      const score = aspect * 0.35 + solidity * 0.4 + sizeMatch * 0.25;

      if (score > bestScore) {
        bestScore = score;
        bestCentroid = {
          x: xStart + (sumX / count + 0.5) * ds,
          y: yStart + (sumY / count + 0.5) * ds,
        };
      }
    }
  }

  return bestCentroid;
}

export function detectCornerMarkers(buf: PixelBuffer): {
  detected: boolean;
  corners: CornerQuad;
} {
  const tl = findMarkerInRegion(buf, 0.0, 0.0, 0.25, 0.25);
  const tr = findMarkerInRegion(buf, 0.75, 0.0, 1.0, 0.25);
  const bl = findMarkerInRegion(buf, 0.0, 0.75, 0.25, 1.0);
  const br = findMarkerInRegion(buf, 0.75, 0.75, 1.0, 1.0);

  const fallback: CornerQuad = {
    tl: { x: buf.width * FIDUCIAL_NORM.tl.x, y: buf.height * FIDUCIAL_NORM.tl.y },
    tr: { x: buf.width * FIDUCIAL_NORM.tr.x, y: buf.height * FIDUCIAL_NORM.tr.y },
    bl: { x: buf.width * FIDUCIAL_NORM.bl.x, y: buf.height * FIDUCIAL_NORM.bl.y },
    br: { x: buf.width * FIDUCIAL_NORM.br.x, y: buf.height * FIDUCIAL_NORM.br.y },
  };

  if (tl && tr && bl && br) {
    return {
      detected: true,
      corners: { tl, tr, bl, br },
    };
  }

  return {
    detected: false,
    corners: fallback,
  };
}

/**
 * Analyzes an LJK image buffer and returns detected answers + confidence + pixel coordinates.
 * @param sensitivity 0.15..0.55 (default 0.30). Lower = detects lighter pencil marks; higher = stricter.
 */
export function analyzeOmrBuffer(
  buf: PixelBuffer,
  template: LjkTemplate,
  sensitivity = 0.28
): OmrScanResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { detected, corners } = detectCornerMarkers(buf);
  const slots = computeBubbleLayout(template);

  const quadWidth = Math.hypot(corners.tr.x - corners.tl.x, corners.tr.y - corners.tl.y);
  const quadHeight = Math.hypot(corners.bl.x - corners.tl.x, corners.bl.y - corners.tl.y);
  const refScale = Math.min(quadWidth, quadHeight);

  const byQuestion: BubbleReading[][] = Array.from({ length: template.questionCount }, () => []);

  for (const slot of slots) {
    const center = bilinearMap(corners, slot.u, slot.v);
    const rPx = Math.max(3, slot.radiusNorm * refScale);
    const innerR = rPx * 0.72;
    const outerRMin = rPx * 1.3;
    const outerRMax = rPx * 1.85;

    let innerSum = 0;
    let innerCount = 0;
    let ringSum = 0;
    let ringCount = 0;

    const scanR = Math.ceil(outerRMax);
    const step = scanR > 14 ? 2 : 1;

    for (let dy = -scanR; dy <= scanR; dy += step) {
      for (let dx = -scanR; dx <= scanR; dx += step) {
        const dist = Math.hypot(dx, dy);
        if (dist <= innerR) {
          innerSum += getLuminanceAt(buf, center.x + dx, center.y + dy);
          innerCount++;
        } else if (dist >= outerRMin && dist <= outerRMax) {
          ringSum += getLuminanceAt(buf, center.x + dx, center.y + dy);
          ringCount++;
        }
      }
    }

    const innerMean = innerCount > 0 ? innerSum / innerCount : 255;
    const ringMean = ringCount > 0 ? ringSum / ringCount : 240;
    const contrast = Math.max(0, (ringMean - innerMean) / Math.max(60, ringMean));
    const fillRatio = Math.max(0, Math.min(1, contrast));

    byQuestion[slot.questionIndex].push({
      questionIndex: slot.questionIndex,
      option: slot.option,
      fillRatio,
      pixelX: center.x,
      pixelY: center.y,
      isMarked: fillRatio >= sensitivity,
    });
  }

  const questions: QuestionOmrResult[] = [];
  const answers: AnswerSelection[] = [];
  let confSum = 0;

  for (let i = 0; i < template.questionCount; i++) {
    const bubbles = byQuestion[i];
    const sorted = [...bubbles].sort((a, b) => b.fillRatio - a.fillRatio);
    const marked = bubbles.filter((b) => b.isMarked);

    let selected: AnswerSelection = null;
    let confidence = 90;

    if (marked.length === 1) {
      selected = marked[0].option;
      const top = sorted[0]?.fillRatio ?? 0;
      const second = sorted[1]?.fillRatio ?? 0;
      const margin = Math.max(0, top - second);
      confidence = Math.round(Math.min(99, 65 + margin * 120));
    } else if (marked.length > 1) {
      // Check if top bubble clearly dominates (light smudge on another)
      const top = sorted[0].fillRatio;
      const second = sorted[1].fillRatio;
      if (top - second > 0.25) {
        selected = sorted[0].option;
        confidence = Math.round(Math.min(92, 60 + (top - second) * 80));
      } else {
        selected = 'MULTIPLE';
        confidence = 58;
      }
    } else {
      selected = null;
      const maxFill = sorted[0]?.fillRatio ?? 0;
      confidence = Math.round(Math.max(55, 95 - maxFill * 120));
    }

    confSum += confidence;
    answers.push(selected);
    questions.push({
      questionNumber: i + 1,
      selected,
      confidence,
      bubbles,
    });
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    markersDetected: detected,
    corners,
    answers,
    questions,
    averageConfidence: template.questionCount > 0 ? Math.round(confSum / template.questionCount) : 100,
    processingMs: Math.max(1, Math.round(t1 - t0)),
  };
}

/**
 * Renders a synthetic or printable LJK sheet directly onto a PixelBuffer (for unit tests)
 * or HTMLCanvasElement (for UI simulator, camera-free test scan, and printing).
 */
export function renderLjkSheetToCanvas(
  canvas: HTMLCanvasElement,
  template: LjkTemplate,
  options?: {
    studentName?: string;
    studentId?: string;
    filledAnswers?: AnswerSelection[];
    rotationDeg?: number;
    addNoise?: boolean;
  }
): void {
  const width = canvas.width;
  const height = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  // Clean off-white paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  if (options?.rotationDeg) {
    ctx.translate(width / 2, height / 2);
    ctx.rotate((options.rotationDeg * Math.PI) / 180);
    ctx.translate(-width / 2, -height / 2);
  }

  // Subtle paper frame
  const tl = { x: width * FIDUCIAL_NORM.tl.x, y: height * FIDUCIAL_NORM.tl.y };
  const tr = { x: width * FIDUCIAL_NORM.tr.x, y: height * FIDUCIAL_NORM.tr.y };
  const bl = { x: width * FIDUCIAL_NORM.bl.x, y: height * FIDUCIAL_NORM.bl.y };
  const br = { x: width * FIDUCIAL_NORM.br.x, y: height * FIDUCIAL_NORM.br.y };
  const quad: CornerQuad = { tl, tr, bl, br };

  const markerHalf = Math.min(width, height) * (FIDUCIAL_NORM.markerSize / 2);
  ctx.fillStyle = '#0f172a';
  for (const pt of [tl, tr, bl, br]) {
    ctx.fillRect(pt.x - markerHalf, pt.y - markerHalf, markerHalf * 2, markerHalf * 2);
  }

  // Header box inside top zone
  const hdrTL = bilinearMap(quad, 0.04, 0.02);
  const hdrBR = bilinearMap(quad, 0.96, 0.19);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = Math.max(1.5, width * 0.002);
  ctx.strokeRect(hdrTL.x, hdrTL.y, hdrBR.x - hdrTL.x, hdrBR.y - hdrTL.y);

  // Header text
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 ${Math.round(height * 0.021)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText('LEMBAR JAWABAN KOMPUTER (LJK)', hdrTL.x + width * 0.02, hdrTL.y + height * 0.036);

  ctx.font = `500 ${Math.round(height * 0.015)}px "DM Sans", sans-serif`;
  ctx.fillStyle = '#334155';
  ctx.fillText(
    `${template.name}  |  ${template.subject}  |  Paket ${template.packageCode}`,
    hdrTL.x + width * 0.02,
    hdrTL.y + height * 0.068
  );

  ctx.fillText(
    `Nama: ${options?.studentName || '_________________________'}   NIS: ${options?.studentId || '____________'}`,
    hdrTL.x + width * 0.02,
    hdrTL.y + height * 0.105
  );

  ctx.font = `400 ${Math.round(height * 0.0125)}px "DM Sans", sans-serif`;
  ctx.fillStyle = '#64748b';
  ctx.fillText(
    `Kelas: ${template.className}  •  Tanggal: ${template.examDate}  •  Hitamkan bulatan secara penuh`,
    hdrTL.x + width * 0.02,
    hdrTL.y + height * 0.138
  );

  // Draw bubble grid
  const slots = computeBubbleLayout(template);
  const quadW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const quadH = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  const refScale = Math.min(quadW, quadH);

  // Draw question numbers first
  const seenQ = new Set<number>();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  for (const slot of slots) {
    if (!seenQ.has(slot.questionIndex)) {
      seenQ.add(slot.questionIndex);
      const qNumU = slot.u - (template.columns === 1 ? 0.13 : 0.15 / template.columns);
      const qPos = bilinearMap(quad, Math.max(0.03, qNumU), slot.v);
      ctx.fillStyle = '#0f172a';
      ctx.font = `600 ${Math.max(10, Math.round(slot.radiusNorm * refScale * 1.15))}px "JetBrains Mono", monospace`;
      ctx.fillText(`${String(slot.questionNumber).padStart(2, '0')}.`, qPos.x, qPos.y);
    }

    const pt = bilinearMap(quad, slot.u, slot.v);
    const rPx = Math.max(5, slot.radiusNorm * refScale);

    const ans = options?.filledAnswers?.[slot.questionIndex];
    const shouldFill =
      ans === slot.option || (ans === 'MULTIPLE' && (slot.optionIndex === 0 || slot.optionIndex === 1));

    ctx.beginPath();
    ctx.arc(pt.x, pt.y, rPx, 0, Math.PI * 2);

    if (shouldFill) {
      ctx.fillStyle = '#111827';
      ctx.fill();
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = Math.max(1, rPx * 0.14);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = Math.max(1, rPx * 0.15);
      ctx.stroke();

      ctx.fillStyle = '#475569';
      ctx.font = `600 ${Math.max(8, Math.round(rPx * 0.95))}px "DM Sans", sans-serif`;
      ctx.fillText(slot.option, pt.x, pt.y + 0.5);
    }
  }

  // Optional mild realistic camera vignette/noise
  if (options?.addNoise) {
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      width * 0.2,
      width * 0.5,
      height * 0.5,
      width * 0.78
    );
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(15,23,42,0.10)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
}

/**
 * Pure software PixelBuffer renderer for deterministic unit testing in Node without DOM Canvas.
 */
export function renderSyntheticLjkBuffer(
  width: number,
  height: number,
  template: LjkTemplate,
  filledAnswers: AnswerSelection[]
): PixelBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  // Fill pure white
  data.fill(255);

  const drawFilledRect = (cx: number, cy: number, half: number, shade: number) => {
    const x0 = Math.max(0, Math.floor(cx - half));
    const x1 = Math.min(width - 1, Math.ceil(cx + half));
    const y0 = Math.max(0, Math.floor(cy - half));
    const y1 = Math.min(height - 1, Math.ceil(cy + half));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const idx = (y * width + x) * 4;
        data[idx] = shade;
        data[idx + 1] = shade;
        data[idx + 2] = shade;
        data[idx + 3] = 255;
      }
    }
  };

  const drawCircle = (cx: number, cy: number, r: number, filled: boolean) => {
    const x0 = Math.max(0, Math.floor(cx - r - 1));
    const x1 = Math.min(width - 1, Math.ceil(cx + r + 1));
    const y0 = Math.max(0, Math.floor(cy - r - 1));
    const y1 = Math.min(height - 1, Math.ceil(cy + r + 1));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dist = Math.hypot(x - cx, y - cy);
        const idx = (y * width + x) * 4;
        if (filled && dist <= r) {
          data[idx] = 24;
          data[idx + 1] = 24;
          data[idx + 2] = 28;
        } else if (!filled && Math.abs(dist - r) <= 1.2) {
          data[idx] = 90;
          data[idx + 1] = 95;
          data[idx + 2] = 105;
        }
      }
    }
  };

  const tl = { x: width * FIDUCIAL_NORM.tl.x, y: height * FIDUCIAL_NORM.tl.y };
  const tr = { x: width * FIDUCIAL_NORM.tr.x, y: height * FIDUCIAL_NORM.tr.y };
  const bl = { x: width * FIDUCIAL_NORM.bl.x, y: height * FIDUCIAL_NORM.bl.y };
  const br = { x: width * FIDUCIAL_NORM.br.x, y: height * FIDUCIAL_NORM.br.y };
  const quad: CornerQuad = { tl, tr, bl, br };
  const half = Math.min(width, height) * (FIDUCIAL_NORM.markerSize / 2);

  drawFilledRect(tl.x, tl.y, half, 15);
  drawFilledRect(tr.x, tr.y, half, 15);
  drawFilledRect(bl.x, bl.y, half, 15);
  drawFilledRect(br.x, br.y, half, 15);

  const slots = computeBubbleLayout(template);
  const refScale = Math.min(tr.x - tl.x, bl.y - tl.y);

  for (const slot of slots) {
    const pt = bilinearMap(quad, slot.u, slot.v);
    const r = Math.max(4, slot.radiusNorm * refScale);
    const ans = filledAnswers[slot.questionIndex];
    const isFilled =
      ans === slot.option || (ans === 'MULTIPLE' && (slot.optionIndex === 0 || slot.optionIndex === 1));
    drawCircle(pt.x, pt.y, r, isFilled);
  }

  return { width, height, data };
}
