import type { ActiveTab } from '../types/ljk';

export interface TabHelpGuide {
  tabId: ActiveTab;
  stepOrder: number;
  shortLabel: string;
  title: string;
  summary: string;
  steps: string[];
  tips: string[];
}

export const WORKFLOW_ORDER: ActiveTab[] = [
  'template',
  'scan',
  'rekap',
  'analisis',
  'cadangkan',
];

export const HELP_GUIDES: Record<ActiveTab, TabHelpGuide> = {
  template: {
    tabId: 'template',
    stepOrder: 1,
    shortLabel: 'Template & Cetak',
    title: 'Langkah 1: Buat Template LJK, Kunci Jawaban & Cetak',
    summary:
      'Siapkan format lembar jawaban sesuai jumlah soal ujian, isi kunci jawaban beserta topik/KD, lalu cetak langsung ke printer.',
    steps: [
      'Pilih template yang ada atau klik "Template Baru" untuk membuat lembar ujian baru.',
      'Atur jumlah soal (5–100), jumlah pilihan (A–D atau A–E), tata letak kolom, serta batas KKM kelas.',
      'Isi kunci jawaban, nama Topik/KD (penting untuk grafik ketuntasan materi), dan bobot tiap soal, lalu klik "Simpan Template & Kunci".',
      'Pilih ukuran kertas (A4/F4/Letter), pilih "Lembar Siswa" atau "Kunci Guru", lalu klik "Cetak ke Printer" atau "Unduh PDF".',
    ],
    tips: [
      'Pastikan 4 kotak hitam di sudut kertas tidak terpotong saat mencetak atau memfotokopi LJK.',
      'Mengubah kunci jawaban pada template yang sudah memiliki data scan akan otomatis menghitung ulang skor siswa.',
    ],
  },
  scan: {
    tabId: 'scan',
    stepOrder: 2,
    shortLabel: 'Scan Kamera',
    title: 'Langkah 2: Pindai Lembar Jawaban Siswa via Kamera / Foto',
    summary:
      'Gunakan kamera perangkat, unggah foto hasil jepretan HP, atau coba mode simulasi untuk membaca bulatan jawaban otomatis.',
    steps: [
      'Pastikan "Template Aktif" di bar atas sesuai dengan lembar ujian yang sedang dikoreksi.',
      'Pada mode "Kamera Live", arahkan 4 kotak hitam sudut LJK ke dalam bingkai lalu klik "Ambil Foto & Koreksi OMR".',
      'Atau gunakan "Upload Foto LJK" untuk mengoreksi foto lembar jawaban dari galeri, dan atur penggeser "Ambang Kepekatan Arsiran" bila arsiran pensil siswa tipis.',
      'Periksa hasil pembacaan pada daftar nomor di sebelah kanan (klik huruf jika perlu koreksi manual), isi Nama & NIS siswa, lalu klik "Simpan Hasil ke Rekap Nilai".',
    ],
    tips: [
      'Gunakan pencahayaan ruang yang merata agar tidak ada bayangan gelap di atas kertas LJK.',
      'Indikator "4/4 Terkalibrasi" menandakan sudut kertas terdeteksi sempurna sehingga kemiringan foto tetap akurat.',
    ],
  },
  rekap: {
    tabId: 'rekap',
    stepOrder: 3,
    shortLabel: 'Rekap & Katrol',
    title: 'Langkah 3: Rekap Nilai, Katrol Nilai & Ekspor Dokumen',
    summary:
      'Tinjau nilai seluruh siswa, terapkan konversi katrol nilai bila diperlukan, lalu unduh laporan ke Excel, Word, atau PDF.',
    steps: [
      'Periksa ringkasan rata-rata kelas, ketuntasan klasikal, dan rentang nilai pada kartu atas.',
      'Klik "Aktifkan Katrol Nilai" jika ingin menyesuaikan skala nilai (misalnya Linear Min–Max, Tambah Poin Tetap, Kurva Pangkat, atau Angkat Menuju KKM).',
      'Tinjau daftar "Peringkat Siswa" dari skor tertinggi ke terendah dan klik "Tandai Peraih Skor Tertinggi" untuk memberi penanda khusus bagi juara kelas.',
      'Gunakan kotak pencarian, filter kelas, atau filter status lalu klik "Unduh Excel (.xlsx)", "Unduh Word (.docx)", "Unduh PDF", atau "Cetak Rekap".',
    ],
    tips: [
      'Mengaktifkan katrol nilai tidak menghapus nilai mentah asli siswa; Anda dapat menekan "Reset ke Nilai Asli" kapan saja.',
      'Nilai akhir sesudah katrol otomatis tercermin pada grafik distribusi nilai di tab Analisis & Grafik.',
    ],
  },
  analisis: {
    tabId: 'analisis',
    stepOrder: 4,
    shortLabel: 'Analisis & Grafik',
    title: 'Langkah 4: Evaluasi Hasil Belajar & Kualitas Butir Soal',
    summary:
      'Identifikasi materi yang belum dikuasai kelas serta kualitas setiap butir soal berdasarkan indeks kesukaran (P), daya pembeda (D), dan pengecoh.',
    steps: [
      'Amati "Grafik Distribusi Nilai Siswa" untuk melihat pergeseran sebaran nilai asli dibandingkan nilai akhir.',
      'Periksa "Grafik Capaian per Topik / KD" untuk mengetahui materi mana yang tuntas atau membutuhkan pengayaan/remedial.',
      'Arahkan kursor ke titik nomor soal pada "Peta Kuadran Butir Soal" untuk melihat soal mana yang masuk zona ideal.',
      'Gunakan tabel analisis butir soal di bagian bawah untuk menyaring soal berstatus "Diterima", "Revisi Pengecoh", "Perlu Perbaikan", atau "Dibuang".',
    ],
    tips: [
      'Tingkat Kesukaran (P) ideal berada di 0.30–0.70 (Sedang), sedangkan Daya Pembeda (D) minimal ≥ 0.30.',
      'Opsi pengecoh yang dipilih kurang dari 5% siswa ditandai pudar karena kurang efektif mengecoh pemahaman.',
    ],
  },
  cadangkan: {
    tabId: 'cadangkan',
    stepOrder: 5,
    shortLabel: 'Backup & Saran',
    title: 'Langkah 5: Cadangkan Data ke JSON & Pemulihan Antar Perangkat',
    summary:
      'Simpan seluruh template, kunci jawaban, dan data hasil scan ke dalam satu file JSON sebagai cadangan atau untuk dipindahkan ke perangkat lain.',
    steps: [
      'Klik "Backup Data (.json)" (atau tombol "Backup JSON" di bar atas) secara berkala setelah selesai mengoreksi satu kelas.',
      'Simpan file `.json` tersebut di Google Drive, flashdisk, atau folder arsip ujian sekolah.',
      'Untuk membuka kembali data di komputer/browser lain, klik "Restore File (.json)" dan pilih file cadangan Anda.',
    ],
    tips: [
      'Data tersimpan otomatis di penyimpanan lokal browser; melakukan backup JSON melindungi data saat cache browser dibersihkan.',
      'Baca bagian "Saran Pengembangan Aplikasi" untuk ide fitur lanjutan seperti QR Code NIS dan integrasi e-Rapor.',
    ],
  },
};
