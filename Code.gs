/**
 * 25. Koreksi LJK by Ilyas - SMPN 1 GONDANG (versi banyak guru)
 * Powered by Ilyas Auliya Alqarany Spensago @2026
 *
 * Tiap guru masuk dengan nama + PIN. Data tiap guru disimpan terpisah di Spreadsheet:
 *   Guru           : daftar akun (PIN disimpan sebagai hash), tersembunyi
 *   _DB_<id>       : data aplikasi guru, tersembunyi
 *   Rekap <nama>   : rekap nilai guru
 *   Semua Rekap    : gabungan rekap semua guru (untuk kepala sekolah/admin)
 */
const SS_ID = '';        // ID Spreadsheet; kosongkan jika skrip dibuat dari Spreadsheet (Ekstensi > Apps Script)
const KODE_AWAL = '';    // WAJIB diisi (bebas, mis. 'gondang2026') sebelum membuat akun admin pertama
const SEKOLAH = { sekolah: 'SMPN 1 GONDANG', tp: '2026/2027', sem: 'Ganjil', kepsek: 'SUBA’I, S.Pd.', nipK: '196812071997031003' };
const CHUNK = 40000;

function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('25. Koreksi LJK by Ilyas')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ---------- API untuk aplikasi PWA (POST, teks JSON) ---------- */
function doPost(e) {
  let r;
  try {
    const q = JSON.parse(e.postData.contents);
    if (q.aksi === 'daftar') r = { ok: 1, data: status() };
    else if (q.aksi === 'masuk') r = { ok: 1, data: masuk(q.id, q.pin) };
    else if (q.aksi === 'simpan') r = { ok: 1, data: simpanState(q.token, q.json, q.rows, q.meta) };
    else if (q.aksi === 'muat') r = { ok: 1, data: muatState(q.token) };
    else if (q.aksi === 'foto_simpan') r = { ok: 1, data: simpanFoto(q.token, q.p[0], q.p[1], q.p[2]) };
    else if (q.aksi === 'foto_ambil') r = { ok: 1, data: ambilFoto(q.token, q.p[0]) };
    else if (q.aksi === 'foto_hapus') r = { ok: 1, data: hapusFoto(q.token, q.p[0]) };
    else throw new Error('Aksi tidak dikenal.');
  } catch (err) { r = { ok: 0, err: String(err && err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- util ---------- */
function ss_() {
  const id = SS_ID || PropertiesService.getScriptProperties().getProperty('SS_ID');
  const s = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!s) throw new Error('Spreadsheet belum diatur. Isi SS_ID di Code.gs.');
  return s;
}
function sheet_(name) { const s = ss_(); return s.getSheetByName(name) || s.insertSheet(name); }
function san_(v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; }
function hash_(salt, pin) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + pin)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}
function cekPin_(pin) { if (!/^\d{6,8}$/.test(String(pin))) throw new Error('PIN harus 6 sampai 8 angka.'); }

/* ---------- akun guru ---------- */
function guruSheet_() {
  const sh = sheet_('Guru');
  if (sh.getLastRow() < 1) {
    sh.getRange(1, 1, 1, 7).setValues([['id', 'nama', 'nip', 'salt', 'hash', 'role', 'aktif']]);
    try { sh.hideSheet(); } catch (e) {}
  }
  return sh;
}
function semua_() {
  const sh = guruSheet_();
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, 7).getValues().map(function (r, i) {
    return { row: i + 2, id: String(r[0]), nama: String(r[1]), nip: String(r[2]), salt: String(r[3]), hash: String(r[4]), role: String(r[5]), aktif: String(r[6]) !== 'tidak' };
  });
}
function tambah_(nama, nip, pin, role) {
  nama = String(nama || '').trim();
  if (!nama) throw new Error('Nama guru wajib diisi.');
  cekPin_(pin);
  const sh = guruSheet_(), g = semua_();
  const id = 'g' + (g.reduce(function (m, x) { return Math.max(m, +x.id.slice(1) || 0); }, 0) + 1);
  const salt = Utilities.getUuid();
  sh.getRange(sh.getLastRow() + 1, 1, 1, 7).setNumberFormat('@')
    .setValues([[id, nama, String(nip || '').trim(), salt, hash_(salt, String(pin)), role, 'ya']]);
  return id;
}
function auth_(token) {
  const id = CacheService.getScriptCache().get('t_' + token);
  const g = id && semua_().filter(function (x) { return x.id === id && x.aktif; })[0];
  if (!g) throw new Error('SESI habis. Masuk lagi.');
  return g;
}
function admin_(token) { const g = auth_(token); if (g.role !== 'admin') throw new Error('Hanya admin yang boleh.'); return g; }

function status() {
  const g = semua_();
  return { setup: g.length === 0, guru: g.filter(function (x) { return x.aktif; }).map(function (x) { return { id: x.id, nama: x.nama }; }) };
}
function daftarAwal(kode, nama, nip, pin) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (semua_().length) throw new Error('Akun sudah pernah dibuat.');
    if (!KODE_AWAL) throw new Error('Isi KODE_AWAL di Code.gs terlebih dahulu.');
    if (String(kode) !== KODE_AWAL) throw new Error('Kode awal salah.');
    return tambah_(nama, nip, pin, 'admin');
  } finally { lock.releaseLock(); }
}
function masuk(id, pin) {
  const c = CacheService.getScriptCache(), k = 'f_' + id, n = +c.get(k) || 0;
  if (n >= 5) throw new Error('Terlalu banyak percobaan. Coba lagi 30 menit lagi.');
  const g = semua_().filter(function (x) { return x.id === String(id) && x.aktif; })[0];
  if (!g || hash_(g.salt, String(pin)) !== g.hash) { c.put(k, String(n + 1), 1800); throw new Error('Guru atau PIN salah.'); }
  c.remove(k);
  const token = Utilities.getUuid();
  c.put('t_' + token, g.id, 21600);
  return { token: token, id: g.id, nama: g.nama, nip: g.nip, role: g.role, sek: SEKOLAH };
}
function gantiPin(token, lama, baru) {
  const g = auth_(token);
  if (hash_(g.salt, String(lama)) !== g.hash) throw new Error('PIN lama salah.');
  cekPin_(baru);
  const salt = Utilities.getUuid();
  guruSheet_().getRange(g.row, 4, 1, 2).setNumberFormat('@').setValues([[salt, hash_(salt, String(baru))]]);
  return true;
}
function daftarGuru(token) { admin_(token); return semua_().map(function (x) { return { id: x.id, nama: x.nama, nip: x.nip, role: x.role, aktif: x.aktif }; }); }
function tambahGuru(token, nama, nip, pin) { admin_(token); const l = LockService.getScriptLock(); l.waitLock(20000); try { return tambah_(nama, nip, pin, 'guru'); } finally { l.releaseLock(); } }
function resetPin(token, id, pin) {
  admin_(token); cekPin_(pin);
  const g = semua_().filter(function (x) { return x.id === String(id); })[0];
  if (!g) throw new Error('Guru tidak ditemukan.');
  const salt = Utilities.getUuid();
  guruSheet_().getRange(g.row, 4, 1, 2).setNumberFormat('@').setValues([[salt, hash_(salt, String(pin))]]);
  return true;
}
function toggleAktif(token, id) {
  const a = admin_(token);
  if (String(id) === a.id) throw new Error('Akun sendiri tidak bisa dinonaktifkan.');
  const g = semua_().filter(function (x) { return x.id === String(id); })[0];
  if (!g) throw new Error('Guru tidak ditemukan.');
  guruSheet_().getRange(g.row, 7).setNumberFormat('@').setValue(g.aktif ? 'tidak' : 'ya');
  return !g.aktif;
}

/* ---------- data guru ---------- */
function simpanState(token, json, rows, meta) {
  const g = auth_(token);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    meta = meta || {};
    const nm = 'Rekap ' + g.nama.replace(/[\[\]:*?\/\\]/g, '').slice(0, 40) + ' ' + g.id;
    const r = sheet_(nm); r.clear();
    const head = ['No', 'Nama', 'Kelas', 'Mapel', 'Paket', 'Tanggal', 'PG benar', 'Kompleks benar', 'B/S-R/TR benar', 'Isian', 'Nilai akhir', 'Ket.'];
    const data = (rows || []).map(function (x, i) { return [i + 1].concat(x.map(san_)); });
    r.getRange(1, 1).setValue(String(meta.sekolah || '').toUpperCase()).setFontWeight('bold');
    r.getRange(2, 1).setValue('Rekap Hasil Koreksi LJK - ASAS ' + (meta.sem || '') + ' ' + (meta.tp || '') + ' - ' + g.nama);
    r.getRange(4, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#0b8fd6').setFontColor('#ffffff');
    if (data.length) r.getRange(5, 1, data.length, head.length).setValues(data);
    const t = 5 + data.length + 2;
    r.getRange(t, 2).setValue('Mengetahui, Kepala Sekolah'); r.getRange(t, 8).setValue('Guru Mata Pelajaran');
    r.getRange(t + 4, 2).setValue(meta.kepsek || ''); r.getRange(t + 4, 8).setValue(meta.guru || g.nama);
    r.getRange(t + 5, 2).setValue('NIP. ' + (meta.nipK || '')); r.getRange(t + 5, 8).setValue('NIP. ' + (meta.nipG || g.nip));
    r.getRange(t + 7, 1).setValue('Powered by Ilyas Auliya Alqarany Spensago @2026');
    r.setFrozenRows(4);

    const m = sheet_('Semua Rekap');
    const H = ['Guru', 'No', 'Nama', 'Kelas', 'Mapel', 'Paket', 'Tanggal', 'PG benar', 'Kompleks benar', 'B/S-R/TR benar', 'Isian', 'Nilai akhir', 'Ket.', 'ID Guru'];
    const lama = m.getLastRow() > 1 ? m.getRange(2, 1, m.getLastRow() - 1, 14).getValues().filter(function (x) { return String(x[13]) !== g.id; }) : [];
    const milik = (rows || []).map(function (x, i) { return [g.nama, i + 1].concat(x.map(san_), [g.id]); });
    const all = lama.concat(milik);
    m.clear();
    m.getRange(1, 1, 1, 14).setValues([H]).setFontWeight('bold').setBackground('#0b8fd6').setFontColor('#ffffff');
    if (all.length) m.getRange(2, 1, all.length, 14).setValues(all);
    m.setFrozenRows(1);

    const db = sheet_('_DB_' + g.id); db.clear();
    const parts = [];
    for (let i = 0; i < json.length; i += CHUNK) parts.push([json.substr(i, CHUNK)]);
    db.getRange(1, 1, parts.length, 1).setNumberFormat('@').setValues(parts);
    try { db.hideSheet(); } catch (e) {}
  } finally { lock.releaseLock(); }
  return true;
}
function muatState(token) {
  const g = auth_(token);
  const db = ss_().getSheetByName('_DB_' + g.id);
  if (!db || db.getLastRow() < 1) return '';
  return db.getRange(1, 1, db.getLastRow(), 1).getValues().map(function (r) { return r[0]; }).join('');
}

/* ---------- foto bukti LJK (Google Drive) ---------- */
function folderFoto_(g) {
  const nmRoot = 'Foto LJK ' + SEKOLAH.sekolah;
  const it = DriveApp.getFoldersByName(nmRoot);
  const root = it.hasNext() ? it.next() : DriveApp.createFolder(nmRoot);
  const nm = g.nama.replace(/[\/\\]/g, '') + ' ' + g.id;
  const sub = root.getFoldersByName(nm);
  return sub.hasNext() ? sub.next() : root.createFolder(nm);
}
function simpanFoto(token, nama, mapel, dataUrl) {
  const g = auth_(token);
  const m = String(dataUrl).match(/^data:image\/jpeg;base64,(.+)$/);
  if (!m) throw new Error('Format foto tidak dikenal.');
  const bytes = Utilities.base64Decode(m[1]);
  if (bytes.length > 3 * 1024 * 1024) throw new Error('Foto terlalu besar.');
  const stamp = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd-HHmmss');
  const nmFile = (String(mapel) + ' - ' + String(nama) + ' - ' + stamp + '.jpg').replace(/[\/\\]/g, '-');
  const f = folderFoto_(g).createFile(Utilities.newBlob(bytes, 'image/jpeg', nmFile));
  f.setDescription('guru:' + g.id);
  return f.getId();
}
function ambilFoto(token, id) {
  const g = auth_(token);
  const f = DriveApp.getFileById(id);
  if (f.getDescription() !== 'guru:' + g.id) throw new Error('Foto tidak ditemukan.');
  return 'data:image/jpeg;base64,' + Utilities.base64Encode(f.getBlob().getBytes());
}
function hapusFoto(token, id) {
  const g = auth_(token);
  const f = DriveApp.getFileById(id);
  if (f.getDescription() === 'guru:' + g.id) f.setTrashed(true);
  return true;
}
