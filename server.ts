import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface DetectedSectionPayload {
  id: string;
  sectionLabel: string;
  title: string;
  questionType: 'pg_single' | 'pg_complex' | 'true_false' | 'matching' | 'short_answer' | 'essay';
  startNumber: number;
  endNumber: number;
  optionFormat: 'ABCD' | 'ABCDE' | '1234' | '12345' | 'BS' | 'MATCH' | 'TEXT';
  allowMultipleAnswers: boolean;
  columnsEstimate: number;
}

interface AnalyzedTemplateResponse {
  templateName: string;
  institutionHeader: string;
  examSubtitle: string;
  subject: string;
  className: string;
  detectedLayoutHint: 'mojokerto_asas' | 'custom_sections' | 'standard';
  summaryNote: string;
  sections: DetectedSectionPayload[];
}

const ALLOWED_TYPES = new Set([
  'pg_single',
  'pg_complex',
  'true_false',
  'matching',
  'short_answer',
  'essay',
]);

const ALLOWED_FORMATS = new Set([
  'ABCD',
  'ABCDE',
  '1234',
  '12345',
  'BS',
  'MATCH',
  'TEXT',
]);

function normalizeAnalysis(raw: Partial<AnalyzedTemplateResponse>): AnalyzedTemplateResponse {
  const rawSections = Array.isArray(raw.sections) ? raw.sections : [];
  const normalizedSections: DetectedSectionPayload[] = rawSections
    .map((sec, idx) => {
      const qType = ALLOWED_TYPES.has(sec.questionType) ? sec.questionType : 'pg_single';
      let optFormat = ALLOWED_FORMATS.has(sec.optionFormat) ? sec.optionFormat : 'ABCD';

      if (qType === 'true_false') optFormat = 'BS';
      else if (qType === 'short_answer' || qType === 'essay') optFormat = 'TEXT';
      else if (qType === 'matching' && optFormat === 'TEXT') optFormat = 'MATCH';

      const startNumber = Math.max(1, Math.min(200, Math.round(Number(sec.startNumber) || 1)));
      const rawEnd = Math.round(Number(sec.endNumber) || startNumber);
      const endNumber = Math.max(startNumber, Math.min(startNumber + 99, rawEnd));

      return {
        id: sec.id?.trim() || `sec-${idx + 1}`,
        sectionLabel: (sec.sectionLabel || `${idx + 1}.`).trim(),
        title: (sec.title || defaultTitleForType(qType)).trim(),
        questionType: qType,
        startNumber,
        endNumber,
        optionFormat: optFormat,
        allowMultipleAnswers: qType === 'pg_complex' ? true : Boolean(sec.allowMultipleAnswers),
        columnsEstimate: Math.max(1, Math.min(4, Math.round(Number(sec.columnsEstimate) || 1))),
      };
    })
    .slice(0, 12);

  if (normalizedSections.length === 0) {
    normalizedSections.push({
      id: 'sec-1',
      sectionLabel: 'I.',
      title: 'Pilihan Ganda',
      questionType: 'pg_single',
      startNumber: 1,
      endNumber: 20,
      optionFormat: 'ABCD',
      allowMultipleAnswers: false,
      columnsEstimate: 2,
    });
  }

  return {
    templateName: (raw.templateName || 'Template LJK Hasil Foto').trim(),
    institutionHeader: (raw.institutionHeader || '').trim(),
    examSubtitle: (raw.examSubtitle || '').trim(),
    subject: (raw.subject || 'Mata Pelajaran').trim(),
    className: (raw.className || 'Kelas').trim(),
    detectedLayoutHint:
      raw.detectedLayoutHint === 'mojokerto_asas' || raw.detectedLayoutHint === 'standard'
        ? raw.detectedLayoutHint
        : 'custom_sections',
    summaryNote: (
      raw.summaryNote ||
      `Terdeteksi ${normalizedSections.length} bagian soal dari foto LJK.`
    ).trim(),
    sections: normalizedSections,
  };
}

function defaultTitleForType(t: DetectedSectionPayload['questionType']): string {
  switch (t) {
    case 'pg_single':
      return 'Pilihan Ganda';
    case 'pg_complex':
      return 'Pilihan Ganda Kompleks';
    case 'true_false':
      return 'Benar / Salah';
    case 'matching':
      return 'Menjodohkan';
    case 'short_answer':
      return 'Isian Singkat';
    case 'essay':
      return 'Uraian';
  }
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '16mb' }));

  app.post('/api/analyze-ljk-template', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(500).json({
        error:
          'API key Gemini belum dikonfigurasi pada server. Pastikan GEMINI_API_KEY sudah diatur di panel Settings > Secrets.',
      });
      return;
    }

    const body = req.body as { imageBase64?: string; mimeType?: string };
    const rawBase64 = typeof body?.imageBase64 === 'string' ? body.imageBase64 : '';
    const cleanedBase64 = rawBase64.replace(/^data:[^;]+;base64,/, '').trim();
    const mimeType =
      typeof body?.mimeType === 'string' && body.mimeType.startsWith('image/')
        ? body.mimeType
        : 'image/jpeg';

    if (!cleanedBase64 || cleanedBase64.length < 100) {
      res.status(400).json({
        error: 'Gambar blanko LJK tidak valid atau kosong. Silakan ambil foto atau pilih gambar LJK terlebih dahulu.',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const promptText = `Anda adalah sistem analisis struktur Lembar Jawaban Komputer (LJK) & lembar soal ujian sekolah Indonesia.
Analisis foto blanko LJK atau lembar jawaban ini secara teliti, lalu ekstrak struktur bagian soalnya ke dalam JSON agar guru bisa langsung menulis kunci jawaban menyesuaikan foto LJK tersebut.

Perhatikan hal-hal berikut:
1. Header/Kop surat: baca nama instansi/dinas/sekolah (institutionHeader), judul ujian/tahun pelajaran (examSubtitle), serta perkiraan nama template (templateName), mata pelajaran (subject), dan kelas (className) jika tertera.
2. Struktur bagian soal (sections): identifikasi setiap bagian yang terlihat pada lembar jawaban secara berurutan dari atas/kiri ke bawah/kanan, misalnya:
   - Bagian I / A / Pilihan Ganda biasa (opsi huruf A-D atau A-E): questionType = "pg_single", optionFormat = "ABCD" atau "ABCDE", allowMultipleAnswers = false.
   - Pilihan Ganda Kompleks (misalnya opsi angka 1-4 atau instruksi pilih lebih dari satu jawaban): questionType = "pg_complex", optionFormat = "1234" (atau "12345" / "ABCD" / "ABCDE"), allowMultipleAnswers = true.
   - Benar / Salah (opsi B/S, Benar/Salah, T/F): questionType = "true_false", optionFormat = "BS", allowMultipleAnswers = false.
   - Menjodohkan (pasangan pernyataan kiri dengan opsi kanan/kotak huruf): questionType = "matching", optionFormat = "MATCH", allowMultipleAnswers = false.
   - Isian Singkat (kolom garis/kotak jawaban singkat bernomor): questionType = "short_answer", optionFormat = "TEXT", allowMultipleAnswers = false.
   - Uraian / Esai (area bergaris kosong seperti "III." atau soal uraian): questionType = "essay", optionFormat = "TEXT", allowMultipleAnswers = false. Jika hanya tampak garis uraian tanpa nomor eksplisit, perkirakan jumlah soal uraian (misal startNumber 1, endNumber 5).
3. Rentang nomor: catat startNumber dan endNumber tepat seperti tertulis di LJK (misal Bagian I: 1 sampai 30, Bagian II: 26 sampai 35 — pertahankan nomor yang tertulis meskipun nomor antarbagian berulang atau melanjutkan).
4. Jika tata letak sangat mirip LJK ASAS Mojokerto (Bagian I 1-30 A-D, Bagian II 26-35 opsi 1-4, Bagian III garis uraian), set detectedLayoutHint = "mojokerto_asas". Jika hanya 1 blok PG standar, set "standard". Jika gabungan beberapa bagian kustom, set "custom_sections".
5. Berikan summaryNote singkat dalam Bahasa Indonesia yang menjelaskan bagian apa saja yang terbaca dari foto.`;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanedBase64,
              },
            },
            { text: promptText },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              templateName: { type: Type.STRING },
              institutionHeader: { type: Type.STRING },
              examSubtitle: { type: Type.STRING },
              subject: { type: Type.STRING },
              className: { type: Type.STRING },
              detectedLayoutHint: {
                type: Type.STRING,
                enum: ['mojokerto_asas', 'custom_sections', 'standard'],
              },
              summaryNote: { type: Type.STRING },
              sections: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    sectionLabel: { type: Type.STRING },
                    title: { type: Type.STRING },
                    questionType: {
                      type: Type.STRING,
                      enum: [
                        'pg_single',
                        'pg_complex',
                        'true_false',
                        'matching',
                        'short_answer',
                        'essay',
                      ],
                    },
                    startNumber: { type: Type.INTEGER },
                    endNumber: { type: Type.INTEGER },
                    optionFormat: {
                      type: Type.STRING,
                      enum: ['ABCD', 'ABCDE', '1234', '12345', 'BS', 'MATCH', 'TEXT'],
                    },
                    allowMultipleAnswers: { type: Type.BOOLEAN },
                    columnsEstimate: { type: Type.INTEGER },
                  },
                  required: [
                    'sectionLabel',
                    'title',
                    'questionType',
                    'startNumber',
                    'endNumber',
                    'optionFormat',
                    'allowMultipleAnswers',
                  ],
                },
              },
            },
            required: ['templateName', 'sections', 'summaryNote'],
          },
        },
      });

      const text = (response.text ?? '{}').trim();
      const parsed = JSON.parse(text) as Partial<AnalyzedTemplateResponse>;
      const analysis = normalizeAnalysis(parsed);
      res.json({ analysis });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      const status =
        message.includes('403') || message.includes('PERMISSION_DENIED')
          ? 403
          : message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : 500;
      res.status(status).json({
        error:
          status === 403
            ? 'Akses Gemini API ditolak (403). Periksa GEMINI_API_KEY di panel Settings > Secrets.'
            : status === 429
              ? 'Batas permintaan Gemini API tercapai sementara (429). Silakan tunggu sebentar lalu coba lagi.'
              : `Gagal menganalisis foto LJK: ${message}`,
      });
    }
  });

  app.post('/api/student-ai-summary', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(500).json({
        error:
          'API key Gemini belum dikonfigurasi pada server. Pastikan GEMINI_API_KEY sudah diatur di panel Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      studentName?: string;
      className?: string;
      subject?: string;
      examName?: string;
      rawScore?: number;
      finalScore?: number;
      passingScore?: number;
      passedFinal?: boolean;
      correctCount?: number;
      wrongCount?: number;
      blankCount?: number;
      totalQuestions?: number;
      classMeanFinal?: number;
      classMeanRaw?: number;
      classPassRate?: number;
      katrolEnabled?: boolean;
      hasPerQuestionData?: boolean;
      topicBreakdown?: Array<{
        topic: string;
        correct: number;
        total: number;
        wrongCount: number;
        accuracy: number;
      }>;
      wrongQuestionNumbers?: string[];
    };

    if (!body?.studentName || !body?.examName) {
      res.status(400).json({
        error: 'Data profil siswa tidak lengkap untuk menyusun ringkasan AI.',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const topicsSummary =
      Array.isArray(body.topicBreakdown) && body.topicBreakdown.length > 0
        ? body.topicBreakdown
            .map(
              (t) =>
                `- ${t.topic}: benar ${t.correct}/${t.total} (salah/kosong ${t.wrongCount} soal, ketuntasan ${t.accuracy}%)`
            )
            .join('\n')
        : 'Rincian per topik soal tidak tersedia (data diimpor hanya berupa nilai rekap total).';

    const wrongNums =
      Array.isArray(body.wrongQuestionNumbers) && body.wrongQuestionNumbers.length > 0
        ? body.wrongQuestionNumbers.join(', ')
        : 'Tidak ada nomor salah';

    const diffMean = Math.round(((body.finalScore ?? 0) - (body.classMeanFinal ?? 0)) * 10) / 10;

    const promptText = `Analisis hasil ujian siswa berikut dan susun ringkasan evaluasi pedagogis untuk guru & siswa dalam Bahasa Indonesia yang jelas, objektif, dan membangun:

Data Siswa & Ujian:
- Nama Siswa: ${body.studentName}
- Kelas: ${body.className ?? '-'}
- Mata Pelajaran: ${body.subject ?? '-'}
- Nama Ujian: ${body.examName}
- Nilai Asli: ${body.rawScore ?? 0} | Nilai Akhir${body.katrolEnabled ? ' (setelah katrol)' : ''}: ${body.finalScore ?? 0}
- Batas KKM: ${body.passingScore ?? 75} | Status: ${body.passedFinal ? 'Tuntas KKM' : 'Remedial'}
- Rincian Jawaban: Benar ${body.correctCount ?? 0}, Salah ${body.wrongCount ?? 0}, Kosong ${body.blankCount ?? 0} dari ${body.totalQuestions ?? 0} soal
- Rata-rata Kelas (Nilai Akhir): ${body.classMeanFinal ?? 0} (Asli: ${body.classMeanRaw ?? 0}, Ketuntasan Kelas: ${body.classPassRate ?? 0}%)
- Selisih Nilai Siswa vs Rata-rata Kelas: ${diffMean > 0 ? `+${diffMean}` : diffMean} poin
- Nomor Soal Salah: ${wrongNums}

Capaian per Topik / KD (diurutkan dari topik dengan kesalahan terbanyak):
${topicsSummary}

Instruksi output JSON:
1. performanceNarrative: 2–3 kalimat ringkas yang menggambarkan performa belajar siswa berdasarkan perolehan nilai dan ketepatannya menjawab soal.
2. classComparison: 1–2 kalimat yang membandingkan skor akhir siswa (${body.finalScore ?? 0}) dengan rata-rata kelas (${body.classMeanFinal ?? 0}) beserta selisih poinnya.
3. remedialAdvice: 2–3 kalimat saran remedial spesifik (atau pengayaan jika nilai sudah sangat baik dan tidak ada topik lemah) yang langsung menargetkan topik soal dengan jumlah salah terbanyak beserta langkah latihan konkret.
4. priorityTopics: array 1–3 nama topik paling prioritas untuk remedial (atau pengayaan jika tuntas semua).`;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: promptText,
        config: {
          systemInstruction:
            'Anda adalah asisten evaluasi pendidikan profesional untuk guru di Indonesia. Gunakan Bahasa Indonesia yang formal, ringkas, empatik, dan berbasis data skor serta topik soal.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              performanceNarrative: { type: Type.STRING },
              classComparison: { type: Type.STRING },
              remedialAdvice: { type: Type.STRING },
              priorityTopics: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              'performanceNarrative',
              'classComparison',
              'remedialAdvice',
              'priorityTopics',
            ],
          },
        },
      });

      const text = (response.text ?? '{}').trim();
      const parsed = JSON.parse(text) as {
        performanceNarrative?: string;
        classComparison?: string;
        remedialAdvice?: string;
        priorityTopics?: string[];
      };

      res.json({
        summary: {
          performanceNarrative: (parsed.performanceNarrative || '').trim(),
          classComparison: (parsed.classComparison || '').trim(),
          remedialAdvice: (parsed.remedialAdvice || '').trim(),
          priorityTopics: Array.isArray(parsed.priorityTopics)
            ? parsed.priorityTopics.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, 4)
            : [],
        },
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      const status =
        message.includes('403') || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')
          ? 403
          : message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : 500;
      res.status(status).json({
        error:
          status === 403
            ? 'Akses Gemini API ditolak. Periksa GEMINI_API_KEY di panel Settings > Secrets.'
            : status === 429
              ? 'Batas permintaan Gemini API tercapai sementara (429). Silakan tunggu sebentar lalu coba lagi.'
              : `Gagal menghasilkan ringkasan AI siswa: ${message}`,
      });
    }
  });

  app.post('/api/student-smart-annotations', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(500).json({
        error:
          'API key Gemini belum dikonfigurasi pada server. Pastikan GEMINI_API_KEY sudah diatur di panel Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      items?: Array<{
        id: string;
        payload: {
          studentName?: string;
          className?: string;
          subject?: string;
          examName?: string;
          rawScore?: number;
          finalScore?: number;
          passingScore?: number;
          passedFinal?: boolean;
          correctCount?: number;
          wrongCount?: number;
          blankCount?: number;
          multipleCount?: number;
          totalQuestions?: number;
          hasPerQuestionData?: boolean;
          topicBreakdown?: Array<{
            topic: string;
            correct: number;
            total: number;
            wrongCount: number;
            accuracy: number;
          }>;
          masteredTopics?: string[];
          wrongItems?: Array<{
            displayNumber: string;
            topic: string;
            questionType: string;
            status: 'wrong' | 'blank' | 'multiple';
            studentAnswer: string;
            correctKey: string;
          }>;
        };
      }>;
    };

    const items = Array.isArray(body?.items) ? body.items.slice(0, 10) : [];
    if (items.length === 0) {
      res.status(400).json({
        error: 'Daftar siswa untuk Smart Annotations tidak boleh kosong.',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const formattedStudents = items
      .map((entry, idx) => {
        const p = entry.payload;
        const topicsText =
          Array.isArray(p.topicBreakdown) && p.topicBreakdown.length > 0
            ? p.topicBreakdown
                .map((t) => `${t.topic} (${t.correct}/${t.total}, ${t.accuracy}%)`)
                .join('; ')
            : 'Tidak ada rincian topik (data impor nilai total)';

        const masteredText =
          Array.isArray(p.masteredTopics) && p.masteredTopics.length > 0
            ? p.masteredTopics.join('; ')
            : 'Belum ada topik mencapai KKM';

        const wrongText =
          Array.isArray(p.wrongItems) && p.wrongItems.length > 0
            ? p.wrongItems
                .map(
                  (w) =>
                    `#${w.displayNumber}[${w.topic}|${w.questionType}|${w.status}:jawab=${w.studentAnswer}->kunci=${w.correctKey}]`
                )
                .join(', ')
            : p.hasPerQuestionData
              ? 'Tidak ada soal salah atau kosong'
              : `Data per nomor tidak tersedia (Salah=${p.wrongCount ?? 0}, Kosong=${p.blankCount ?? 0}, Ganda=${p.multipleCount ?? 0})`;

        return `[Siswa ${idx + 1}] id="${entry.id}" | Nama=${p.studentName ?? '-'} | Kelas=${p.className ?? '-'} | Mapel=${p.subject ?? '-'} | NilaiAsli=${p.rawScore ?? 0} | NilaiAkhir=${p.finalScore ?? 0} | KKM=${p.passingScore ?? 75} | Benar=${p.correctCount ?? 0}/${p.totalQuestions ?? 0}, Salah=${p.wrongCount ?? 0}, Kosong=${p.blankCount ?? 0}, Ganda=${p.multipleCount ?? 0}
  Topik Dikuasai: ${masteredText}
  Capaian Semua Topik: ${topicsText}
  Pola Soal Salah/Kosong/Ganda: ${wrongText}`;
      })
      .join('\n\n');

    const promptText = `Tugas Anda adalah menghasilkan "Smart Annotations" ringkas berbasis pola jawaban untuk ditampilkan langsung pada baris/kartu tabel rekap nilai siswa.
PENTING: Ini BUKAN ringkasan narasi umum atau perbandingan kelas (fitur tersebut sudah ada terpisah). Fokus HANYA pada menyoroti area kekuatan spesifik dan kelemahan spesifik berdasarkan pola jawaban benar vs salah/kosong/ganda setiap siswa.

Data Siswa:
${formattedStudents}

Aturan output JSON untuk setiap siswa (pertahankan "id" persis sama):
1. strengths: array 1–2 item { label, detail }.
   - label: topik/kompetensi/tipe soal terkuat (maks 4 kata, mis. "Teks Deskripsi (100%)" atau "Ketuntasan PG Tunggal").
   - detail: bukti singkat maks 10 kata (mis. "Benar 4/4 soal tanpa kesalahan").
2. weaknesses: array 0–2 item { label, detail }.
   - Jika siswa tidak punya kesalahan & tidak ada soal kosong (Benar semua), kembalikan array kosong [].
   - Jika ada kesalahan, soroti klaster topik/tipe soal/pola salah-kosong paling menonjol.
   - label: maks 4 kata (mis. "PG Kompleks", "Struktur Teks", "Soal Kosong/Terlewat").
   - detail: bukti spesifik nomor soal atau pola (maks 10 kata, mis. "Salah #26, #28, #30 pada opsi majemuk").
3. errorPattern: 1 kalimat analitis sangat ringkas (maks 18 kata) yang menjelaskan POLA kesalahan (misal: terkonsentrasi di topik tertentu, lemah di soal PG Kompleks, banyak kosong di nomor akhir, atau kesalahan tanda ganda LJK). Jika sempurna, tulis "Tidak ditemukan pola kesalahan; seluruh jawaban tepat sesuai kunci."`;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: promptText,
        config: {
          systemInstruction:
            'Anda adalah analis psikometri & evaluasi pembelajaran. Hasilkan Smart Annotations mikro yang padat, spesifik pada pola jawaban salah, dan langsung terbaca di baris tabel nilai.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              annotations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    strengths: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          label: { type: Type.STRING },
                          detail: { type: Type.STRING },
                        },
                        required: ['label', 'detail'],
                      },
                    },
                    weaknesses: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          label: { type: Type.STRING },
                          detail: { type: Type.STRING },
                        },
                        required: ['label', 'detail'],
                      },
                    },
                    errorPattern: { type: Type.STRING },
                  },
                  required: ['id', 'strengths', 'weaknesses', 'errorPattern'],
                },
              },
            },
            required: ['annotations'],
          },
        },
      });

      const text = (response.text ?? '{}').trim();
      const parsed = JSON.parse(text) as {
        annotations?: Array<{
          id?: string;
          strengths?: Array<{ label?: string; detail?: string }>;
          weaknesses?: Array<{ label?: string; detail?: string }>;
          errorPattern?: string;
        }>;
      };

      const mapped: Record<
        string,
        {
          strengths: Array<{ label: string; detail: string }>;
          weaknesses: Array<{ label: string; detail: string }>;
          errorPattern: string;
        }
      > = {};

      for (const ann of parsed.annotations ?? []) {
        if (!ann?.id) continue;
        mapped[ann.id] = {
          strengths: Array.isArray(ann.strengths)
            ? ann.strengths
                .filter((s) => s?.label && s.label.trim())
                .slice(0, 2)
                .map((s) => ({
                  label: String(s.label).trim(),
                  detail: String(s.detail ?? '').trim(),
                }))
            : [],
          weaknesses: Array.isArray(ann.weaknesses)
            ? ann.weaknesses
                .filter((w) => w?.label && w.label.trim())
                .slice(0, 2)
                .map((w) => ({
                  label: String(w.label).trim(),
                  detail: String(w.detail ?? '').trim(),
                }))
            : [],
          errorPattern: String(ann.errorPattern ?? '').trim(),
        };
      }

      res.json({ annotations: mapped });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      const status =
        message.includes('403') || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')
          ? 403
          : message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : 500;
      res.status(status).json({
        error:
          status === 403
            ? 'Akses Gemini API ditolak (403). Periksa GEMINI_API_KEY di panel Settings > Secrets.'
            : status === 429
              ? 'Batas permintaan Gemini API tercapai sementara (429). Silakan tunggu sebentar lalu coba lagi.'
              : `Gagal menghasilkan Smart Annotations AI: ${message}`,
      });
    }
  });

  app.post('/api/topic-remedial-resources', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(500).json({
        error:
          'API key Gemini belum dikonfigurasi pada server. Pastikan GEMINI_API_KEY sudah diatur di panel Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      topic?: string;
      subject?: string;
      className?: string;
      averageAccuracy?: number;
      hardQuestionNumbers?: string[];
    };

    const topic = String(body?.topic ?? '').trim();
    const subject = String(body?.subject ?? '').trim();
    if (!topic) {
      res.status(400).json({
        error: 'Nama topik soal harus disertakan untuk mencari materi remedial.',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const hardNumsText =
      Array.isArray(body?.hardQuestionNumbers) && body.hardQuestionNumbers.length > 0
        ? body.hardQuestionNumbers.slice(0, 8).join(', ')
        : 'beberapa butir soal';

    const promptText = `Carikan referensi materi pembelajaran, modul ajar, rangkuman konsep, dan latihan soal yang kredibel dalam Bahasa Indonesia untuk membantu guru SMP menyusun rencana pengajaran remedial pada topik berikut:
- Mata Pelajaran: ${subject || 'Umum'}
- Topik / Kompetensi Dasar: ${topic}
- Tingkat Ketuntasan Kolektif Kelas: ${body?.averageAccuracy ?? 0}% (Butir soal paling sulit: ${hardNumsText})

Berikan ringkasan singkat (2–3 poin padat dalam Bahasa Indonesia tanpa markdown berlebihan) mengenai miskonsepsi yang sering terjadi pada topik "${topic}" (${subject || 'Umum'}) dan langkah pengajaran remedial yang efektif untuk guru di kelas, berbasis hasil pencarian Google Search.`;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: promptText,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'Anda adalah asisten kurikulum dan pedagogi pendidikan Indonesia. Gunakan Google Search untuk menemukan sumber belajar tepercaya (seperti Kemendikbud, Rumah Belajar, Guru Berbagi, Ruangguru, Zenius, atau modul pembelajaran resmi) lalu berikan saran remedial singkat bagi guru.',
        },
      });

      const remedialTips = (response.text ?? '').trim();
      const groundingMetadata = response.candidates?.[0]?.groundingMetadata as
        | {
            groundingChunks?: Array<{
              web?: { uri?: string; title?: string };
            }>;
            webSearchQueries?: string[];
          }
        | undefined;

      const rawChunks = groundingMetadata?.groundingChunks ?? [];
      const seenUrls = new Set<string>();
      const links: Array<{ title: string; url: string; domain: string }> = [];

      for (const chunk of rawChunks) {
        const uri = chunk?.web?.uri?.trim();
        if (!uri || seenUrls.has(uri)) continue;
        seenUrls.add(uri);
        let domain = '';
        try {
          domain = new URL(uri).hostname.replace(/^www\./, '');
        } catch {
          domain = 'web';
        }
        const title = chunk?.web?.title?.trim() || domain;
        links.push({ title, url: uri, domain });
        if (links.length >= 6) break;
      }

      const searchQueries = Array.isArray(groundingMetadata?.webSearchQueries)
        ? groundingMetadata.webSearchQueries
            .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
            .slice(0, 4)
        : [];

      res.json({
        resource: {
          topic,
          subject: subject || 'Umum',
          remedialTips,
          links,
          searchQueries,
        },
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      const status =
        message.includes('403') || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')
          ? 403
          : message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : 500;
      res.status(status).json({
        error:
          status === 403
            ? 'Akses Gemini API / Google Search Grounding ditolak (403). Periksa GEMINI_API_KEY di panel Settings > Secrets.'
            : status === 429
              ? 'Batas permintaan Gemini API tercapai sementara (429). Silakan tunggu sebentar lalu coba lagi.'
              : `Gagal mencari materi remedial melalui Google Search: ${message}`,
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const hmrEnabled = process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true';
    if (!hmrEnabled) {
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.type('application/javascript').send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + (hash || "");
}
export class ErrorOverlay {
  constructor() {}
}
`);
      });
    }
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrEnabled ? { server: httpServer } : false,
        ws: hmrEnabled ? undefined : false,
        watch: hmrEnabled ? {} : null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`KoreksiLJK server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
