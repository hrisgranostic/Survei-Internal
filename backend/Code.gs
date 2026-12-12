/**
 * BACKEND Survei Kepuasan Karyawan – Google Apps Script + Google Sheets
 * --------------------------------------------------------------------
 * 1. Tempel file ini di Extensions > Apps Script pada Google Sheet kosong.
 * 2. Jalankan fungsi `setup` sekali (Run > setup) untuk membuat semua sheet.
 * 3. Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).
 * 4. Salin URL web app ke file config.js di frontend (GitHub).
 */

const LEVELS = ['Staff', 'Supervisor', 'Manager', 'Direktur'];
const RELATIONS = ['Bawahan Langsung', 'Rekan Kerja', 'Atasan', 'Diri Sendiri'];
const ITEM_IDS = ['LD', 'COM', 'TM', 'PS', 'INO', 'PD'].reduce((a, d) => a.concat([1, 2, 3, 4, 5].map((i) => d + i)), []);
const OPEN_IDS = ['O1', 'O2', 'O3'];
const SESSION_SEC = 21600; // 6 jam

const SCHEMA = {
  Users: ['id', 'nik', 'name', 'nickname', 'email', 'department', 'position', 'level', 'managerId', 'role', 'active', 'mustChange', 'salt', 'passwordHash'],
  Modules: ['id', 'name', 'description', 'active'],
  Questions: ['moduleId', 'id', 'category', 'text', 'type', 'required'],
  Periods: ['id', 'name', 'start', 'end', 'status', 'modules', 'enable360', 'createdAt'],
  Responses: ['id', 'periodId', 'moduleId', 'userId', 'department', 'level', 'submittedAt', 'answers'],
  Assignments: ['id', 'periodId', 'evaluatorId', 'targetId', 'relation', 'status', 'auto', 'submittedAt'],
  Responses360: ['id', 'periodId', 'targetId', 'relation', 'submittedAt', 'answers'],
  Settings: ['key', 'value'],
};
const JSON_COLS = { modules: 1, answers: 1, value: 1 };
const BOOL_COLS = { active: 1, mustChange: 1, enable360: 1, auto: 1, required: 1 };

const HR_QUESTIONS = [
  ['Rekrutmen & Onboarding', 'Proses rekrutmen dan seleksi berjalan transparan dan profesional.'],
  ['Rekrutmen & Onboarding', 'Program orientasi/onboarding membantu saya memahami pekerjaan dan budaya perusahaan.'],
  ['Rekrutmen & Onboarding', 'Kebutuhan tenaga kerja di unit saya dipenuhi HR tepat waktu.'],
  ['Administrasi Kepegawaian', 'Pengurusan administrasi kepegawaian (surat keterangan, kontrak, data karyawan) cepat dan akurat.'],
  ['Administrasi Kepegawaian', 'Pengelolaan absensi, cuti, dan izin mudah dan jelas.'],
  ['Administrasi Kepegawaian', 'Data kepegawaian saya dikelola dengan aman dan terjaga kerahasiaannya.'],
  ['Payroll & Benefit', 'Gaji dibayarkan tepat waktu dan perhitungannya akurat.'],
  ['Payroll & Benefit', 'Rincian slip gaji (tunjangan, lembur, potongan) jelas dan mudah dipahami.'],
  ['Payroll & Benefit', 'Pengurusan BPJS Kesehatan/Ketenagakerjaan dan benefit lain dibantu dengan baik.'],
  ['Payroll & Benefit', 'Sistem remunerasi dan benefit yang diberikan sudah adil.'],
  ['Pelatihan & Pengembangan', 'Saya mendapat pelatihan yang sesuai dengan kebutuhan pekerjaan saya.'],
  ['Pelatihan & Pengembangan', 'Perusahaan memberikan kesempatan pengembangan karir yang jelas.'],
  ['Pelatihan & Pengembangan', 'Program pelatihan yang diadakan HR bermanfaat dan berkualitas.'],
  ['Penilaian Kinerja', 'Sistem penilaian kinerja dijalankan secara objektif dan transparan.'],
  ['Penilaian Kinerja', 'Hasil penilaian kinerja disampaikan dan ditindaklanjuti dengan baik.'],
  ['Kebijakan & Peraturan', 'Kebijakan dan peraturan perusahaan disosialisasikan dengan jelas.'],
  ['Kebijakan & Peraturan', 'Kebijakan perusahaan diterapkan secara adil dan konsisten kepada semua karyawan.'],
  ['Kebijakan & Peraturan', 'HR menangani keluhan dan permasalahan hubungan industrial secara adil.'],
  ['Lingkungan & Hubungan Kerja', 'Lingkungan kerja saya nyaman dan mendukung produktivitas.'],
  ['Lingkungan & Hubungan Kerja', 'Hubungan saya dengan rekan kerja terjalin dengan baik.'],
  ['Lingkungan & Hubungan Kerja', 'Hubungan saya dengan atasan terjalin dengan baik.'],
  ['Lingkungan & Hubungan Kerja', 'Program engagement (gathering, apresiasi, kegiatan karyawan) dijalankan dengan baik.'],
  ['Layanan Tim HR', 'Tim HR mudah dihubungi saat saya membutuhkan bantuan.'],
  ['Layanan Tim HR', 'Tim HR merespons pertanyaan/permintaan saya dengan cepat.'],
  ['Layanan Tim HR', 'Tim HR melayani dengan ramah, sopan, dan profesional.'],
  ['Layanan Tim HR', 'Informasi yang diberikan tim HR jelas dan akurat.'],
  ['Kepuasan Umum', 'Secara keseluruhan, saya puas dengan layanan HR.'],
  ['Kepuasan Umum', 'Hal apa yang paling Anda hargai dari layanan HR?', 'text'],
  ['Kepuasan Umum', 'Saran dan masukan Anda untuk perbaikan layanan HR ke depan:', 'text'],
];

// ====================== SETUP ======================
function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(SCHEMA).forEach((name) => {
    let s = ss.getSheetByName(name);
    if (!s) s = ss.insertSheet(name);
    s.getRange(1, 1, s.getMaxRows(), SCHEMA[name].length).setNumberFormat('@');
    s.getRange(1, 1, 1, SCHEMA[name].length).setValues([SCHEMA[name]]).setFontWeight('bold').setBackground('#d9f2f4');
    s.setFrozenRows(1);
  });
  const def = ss.getSheetByName('Sheet1') || ss.getSheetByName('Sheet 1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
  DB.reset();
  if (!DB.all('Settings').length) {
    setSetting('company', 'PT. Persada Medika Utama (Granostic Center)');
    setSetting('minEvaluators', 3);
    setSetting('minLevel360', 'Supervisor');
    setSetting('thresholds', [{ min: 4.2, label: 'Sangat Baik' }, { min: 3.6, label: 'Baik' }, { min: 3.0, label: 'Cukup' }, { min: 2.5, label: 'Perlu Perhatian' }, { min: 0, label: 'Prioritas' }]);
  }
  if (!DB.all('Modules').length) {
    DB.insert('Modules', { id: 'HR', name: 'Survei Kepuasan Layanan HR', description: 'Penilaian kepuasan karyawan terhadap layanan Human Resources.', active: true });
    DB.insert('Modules', { id: 'GA', name: 'Survei Kepuasan Layanan GA', description: 'Penilaian kepuasan karyawan terhadap layanan General Affairs (fasilitas, kebersihan, kendaraan, ATK, dll).', active: false });
    DB.insert('Modules', { id: 'IT', name: 'Survei Kepuasan Layanan IT', description: 'Penilaian kepuasan karyawan terhadap layanan Information Technology (perangkat, jaringan, aplikasi, helpdesk).', active: false });
    DB.insertMany('Questions', HR_QUESTIONS.map((q, i) => ({ moduleId: 'HR', id: 'HR' + ('0' + (i + 1)).slice(-2), category: q[0], text: q[1], type: q[2] || 'likert', required: !q[2] })));
  }
  if (!DB.all('Users').some((u) => u.role === 'admin')) {
    const salt = uid();
    DB.insert('Users', { id: uid(), nik: 'admin', name: 'Administrator HR', nickname: 'Admin', email: '', department: 'HRGA-IT', position: 'Admin Sistem', level: 'Staff',
      managerId: '', role: 'admin', active: true, mustChange: true, salt: salt, passwordHash: hashPw('admin123', salt) });
  }
  return 'Setup selesai. Login admin: admin / admin123';
}

// ====================== DB HELPER ======================
const DB = (() => {
  let cache = {};
  const sheet = (n) => {
    const s = SpreadsheetApp.getActive().getSheetByName(n);
    if (!s) throw new Error('Sheet "' + n + '" belum ada. Jalankan fungsi setup dulu.');
    return s;
  };
  const dec = (k, v) => {
    if (JSON_COLS[k]) { if (v === '' || v == null) return null; try { return JSON.parse(v); } catch (e) { return v; } }
    if (BOOL_COLS[k]) return String(v).toUpperCase() === 'TRUE';
    return v == null ? '' : String(v);
  };
  const enc = (k, v) => {
    if (JSON_COLS[k]) return v == null ? '' : JSON.stringify(v);
    if (BOOL_COLS[k]) return v ? 'TRUE' : 'FALSE';
    return v == null ? '' : String(v);
  };
  const row = (n, o) => SCHEMA[n].map((k) => enc(k, o[k]));
  return {
    reset() { cache = {}; },
    all(n) {
      if (cache[n]) return cache[n];
      const s = sheet(n);
      const last = s.getLastRow();
      const h = SCHEMA[n];
      const vals = last > 1 ? s.getRange(2, 1, last - 1, h.length).getValues() : [];
      cache[n] = vals.map((r, i) => { const o = { _row: i + 2 }; h.forEach((k, j) => { o[k] = dec(k, r[j]); }); return o; })
        .filter((o) => String(o[h[0]]) !== '');
      return cache[n];
    },
    insert(n, o) { sheet(n).appendRow(row(n, o)); delete cache[n]; return o; },
    insertMany(n, list) {
      if (!list.length) return;
      const s = sheet(n);
      s.getRange(s.getLastRow() + 1, 1, list.length, SCHEMA[n].length).setValues(list.map((o) => row(n, o)));
      delete cache[n];
    },
    update(n, o) { sheet(n).getRange(o._row, 1, 1, SCHEMA[n].length).setValues([row(n, o)]); },
    removeWhere(n, pred) {
      const s = sheet(n);
      const rows = this.all(n).filter(pred).map((o) => o._row).sort((a, b) => b - a);
      rows.forEach((r) => s.deleteRow(r));
      delete cache[n];
      return rows.length;
    },
  };
})();

// ====================== UTIL ======================
function uid() { return Utilities.getUuid(); }
function nowIso() { return new Date().toISOString(); }
function hex(bytes) { return bytes.map((b) => ('0' + (b & 0xff).toString(16)).slice(-2)).join(''); }
function hashPw(pw, salt) {
  let h = salt + '|' + pw;
  for (let i = 0; i < 50; i++) h = hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h, Utilities.Charset.UTF_8));
  return h;
}
function r2(n) { return n == null ? null : Math.round(n * 100) / 100; }
function avg(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; }
function LV(l) { return Math.max(0, LEVELS.indexOf(l)); }
function fail(msg) { const e = new Error(msg); e.userMsg = true; throw e; }
function settings() {
  const o = {};
  DB.all('Settings').forEach((r) => { o[r.key] = r.value; });
  return o;
}
function setSetting(key, value) {
  const r = DB.all('Settings').find((x) => x.key === key);
  if (r) { r.value = value; DB.update('Settings', r); } else DB.insert('Settings', { key: key, value: value });
}
function users() { return DB.all('Users'); }
function findUser(id) { return users().find((u) => u.id === id); }
function respondents() { return users().filter((u) => u.active && u.role === 'user'); }
function pub(u) {
  return u && { id: u.id, nik: u.nik, name: u.name, nickname: u.nickname, email: u.email, department: u.department, position: u.position,
    level: u.level, managerId: u.managerId || null, role: u.role, active: u.active, mustChange: u.mustChange };
}
function modulesFull() {
  const qs = DB.all('Questions');
  return DB.all('Modules').map((m) => ({ id: m.id, name: m.name, description: m.description, active: m.active,
    questions: qs.filter((q) => q.moduleId === m.id).map((q) => ({ id: q.id, category: q.category, text: q.text, type: q.type, required: q.required })) }));
}
function period(id) { return DB.all('Periods').find((p) => p.id === id); }

// ====================== HTTP ======================
function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, app: 'Survei Kepuasan Karyawan API' })).setMimeType(ContentService.MimeType.JSON);
}
function doPost(e) {
  let out;
  let lock = null;
  try {
    DB.reset();
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const fn = ACTIONS[req.action];
    if (!fn) fail('Aksi tidak dikenal: ' + req.action);
    let user = null;
    if (!PUBLIC[req.action]) {
      const userId = req.token && CacheService.getScriptCache().get('s_' + req.token);
      user = userId && findUser(userId);
      if (!user || !user.active) { out = { error: 'Sesi berakhir, silakan login kembali', authError: true }; return json(out); }
      CacheService.getScriptCache().put('s_' + req.token, user.id, SESSION_SEC);
      if (ADMIN[req.action] && user.role !== 'admin') fail('Khusus admin');
    }
    if (WRITE[req.action]) { lock = LockService.getScriptLock(); lock.waitLock(30000); DB.reset(); }
    out = fn(req, user) || { ok: true };
  } catch (err) {
    out = { error: err.userMsg ? err.message : 'Terjadi kesalahan server: ' + err.message };
  } finally {
    if (lock) lock.releaseLock();
  }
  return json(out);
}
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

const PUBLIC = { login: 1 };
const ADMIN = {};
const WRITE = {};
['getSettings', 'saveSettings', 'listUsers', 'saveUser', 'deleteUser', 'resetPassword', 'importUsers', 'listModules', 'saveModule', 'listPeriods', 'savePeriod',
  'deletePeriod', 'listAssignments', 'generateAssignments', 'addAssignment', 'deleteAssignment', 'dashboard', 'status', 'list360', 'report360', 'all360', 'moduleResponses']
  .forEach((a) => { ADMIN[a] = 1; });
['changePassword', 'submitSurvey', 'submit360', 'saveSettings', 'saveUser', 'deleteUser', 'resetPassword', 'importUsers', 'saveModule', 'savePeriod', 'deletePeriod',
  'generateAssignments', 'addAssignment', 'deleteAssignment'].forEach((a) => { WRITE[a] = 1; });

const ACTIONS = {
  // ---------- auth ----------
  login(req) {
    const nik = String(req.nik || '').trim().toLowerCase();
    const u = users().find((x) => x.nik.toLowerCase() === nik);
    if (!u || !u.active || hashPw(String(req.password || ''), u.salt) !== u.passwordHash) fail('NIK/username atau password salah');
    const token = uid() + uid();
    CacheService.getScriptCache().put('s_' + token, u.id, SESSION_SEC);
    return { token: token, user: pub(u), company: settings().company };
  },
  logout(req) { CacheService.getScriptCache().remove('s_' + req.token); },
  me(req, u) { return { user: pub(u), company: settings().company }; },
  changePassword(req, u) {
    if (hashPw(String(req.oldPassword || ''), u.salt) !== u.passwordHash) fail('Password lama salah');
    if (!req.newPassword || String(req.newPassword).length < 6) fail('Password baru minimal 6 karakter');
    u.salt = uid();
    u.passwordHash = hashPw(String(req.newPassword), u.salt);
    u.mustChange = false;
    DB.update('Users', u);
  },

  // ---------- pengisi survei ----------
  myTasks(req, u) {
    const mods = modulesFull();
    const resp = DB.all('Responses');
    const as = DB.all('Assignments');
    return { periods: DB.all('Periods').filter((p) => p.status === 'open').map((p) => ({
      period: { id: p.id, name: p.name, end: p.end },
      surveys: (p.modules || []).map((mid) => mods.find((m) => m.id === mid)).filter((m) => m && m.active && m.questions.length)
        .map((m) => ({ id: m.id, name: m.name, description: m.description, done: resp.some((r) => r.periodId === p.id && r.moduleId === m.id && r.userId === u.id) })),
      evaluations: p.enable360 ? as.filter((a) => a.periodId === p.id && a.evaluatorId === u.id).map((a) => {
        const t = findUser(a.targetId);
        return { id: a.id, relation: a.relation, done: a.status === 'done', target: t ? { name: t.name, position: t.position, department: t.department } : null };
      }) : [],
    })) };
  },
  getSurvey(req, u) {
    const p = period(req.periodId);
    const m = modulesFull().find((x) => x.id === req.moduleId);
    if (!p || !m || p.status !== 'open' || (p.modules || []).indexOf(m.id) < 0 || !m.active) fail('Survei tidak tersedia');
    const done = DB.all('Responses').some((r) => r.periodId === p.id && r.moduleId === m.id && r.userId === u.id);
    return { period: { id: p.id, name: p.name }, module: m, done: done };
  },
  submitSurvey(req, u) {
    const p = period(req.periodId);
    const m = modulesFull().find((x) => x.id === req.moduleId);
    if (!p || !m || p.status !== 'open' || (p.modules || []).indexOf(m.id) < 0 || !m.active) fail('Survei tidak tersedia');
    if (DB.all('Responses').some((r) => r.periodId === p.id && r.moduleId === m.id && r.userId === u.id)) fail('Anda sudah mengisi survei ini');
    const ans = req.answers || {};
    const clean = {};
    m.questions.forEach((q) => {
      const v = ans[q.id];
      if (q.type === 'likert') {
        const n = Number(v);
        if (!(n >= 1 && n <= 5 && n === Math.floor(n))) fail('Pertanyaan belum dijawab: ' + q.text);
        clean[q.id] = n;
      } else {
        const s = String(v || '').trim().slice(0, 3000);
        if (!s && q.required) fail('Pertanyaan belum dijawab: ' + q.text);
        clean[q.id] = s;
      }
    });
    DB.insert('Responses', { id: uid(), periodId: p.id, moduleId: m.id, userId: u.id, department: u.department, level: u.level, submittedAt: nowIso(), answers: clean });
  },
  getAssignment(req, u) {
    const a = DB.all('Assignments').find((x) => x.id === req.id && x.evaluatorId === u.id);
    if (!a) fail('Penugasan tidak ditemukan');
    const t = findUser(a.targetId);
    const p = period(a.periodId);
    return { id: a.id, relation: a.relation, done: a.status === 'done', period: p ? p.name : '', target: t && { name: t.name, position: t.position, department: t.department } };
  },
  submit360(req, u) {
    const a = DB.all('Assignments').find((x) => x.id === req.id && x.evaluatorId === u.id);
    if (!a) fail('Penugasan tidak ditemukan');
    const p = period(a.periodId);
    if (!p || p.status !== 'open') fail('Periode sudah ditutup');
    if (a.status === 'done') fail('Penilaian ini sudah dikirim');
    const ans = req.answers || {};
    const clean = {};
    ITEM_IDS.forEach((id) => {
      const n = Number(ans[id]);
      if (!(n >= 1 && n <= 5 && n === Math.floor(n))) fail('Butir ' + id + ' belum dijawab');
      clean[id] = n;
    });
    OPEN_IDS.forEach((id) => { clean[id] = String(ans[id] || '').trim().slice(0, 3000); });
    // identitas penilai TIDAK disimpan di Responses360 (anonim)
    DB.insert('Responses360', { id: uid(), periodId: a.periodId, targetId: a.targetId, relation: a.relation, submittedAt: nowIso(), answers: clean });
    a.status = 'done';
    a.submittedAt = nowIso();
    DB.update('Assignments', a);
  },

  // ---------- admin: settings ----------
  getSettings() { return { settings: settings(), levels: LEVELS }; },
  saveSettings(req) {
    const s = req.settings || {};
    if (s.company !== undefined) setSetting('company', String(s.company));
    if (s.minEvaluators !== undefined) setSetting('minEvaluators', Math.max(1, parseInt(s.minEvaluators, 10) || 1));
    if (s.minLevel360 && LEVELS.indexOf(s.minLevel360) >= 0) setSetting('minLevel360', s.minLevel360);
    if (Array.isArray(s.thresholds)) setSetting('thresholds', s.thresholds.map((t) => ({ min: Number(t.min), label: String(t.label) })).filter((t) => t.label && !isNaN(t.min)));
    return { settings: settings() };
  },

  // ---------- admin: users ----------
  listUsers() { return { users: users().map(pub), levels: LEVELS }; },
  saveUser(req, me) {
    const b = req.user || {};
    if (!b.nik || !b.name) fail('NIK dan nama wajib diisi');
    const nik = String(b.nik).trim().toLowerCase();
    if (b.id) {
      const u = findUser(b.id);
      if (!u) fail('User tidak ditemukan');
      if (users().some((x) => x.id !== u.id && x.nik.toLowerCase() === nik)) fail('NIK sudah dipakai');
      if (u.id === me.id && (b.role === 'user' || b.active === false)) fail('Tidak bisa menonaktifkan/menurunkan akun sendiri');
      applyUser(u, b);
      DB.update('Users', u);
      return { user: pub(u) };
    }
    if (users().some((x) => x.nik.toLowerCase() === nik)) fail('NIK sudah terdaftar');
    const u = { id: uid(), level: 'Staff', role: 'user', active: true, managerId: '', mustChange: true, salt: uid() };
    applyUser(u, b);
    u.passwordHash = hashPw(u.nik, u.salt);
    DB.insert('Users', u);
    return { user: pub(u) };
  },
  deleteUser(req, me) {
    const u = findUser(req.id);
    if (!u) fail('User tidak ditemukan');
    if (u.id === me.id) fail('Tidak bisa menghapus akun sendiri');
    if (DB.all('Responses').some((r) => r.userId === u.id) || DB.all('Assignments').some((a) => a.status === 'done' && (a.evaluatorId === u.id || a.targetId === u.id)))
      fail('User sudah punya data survei/penilaian. Nonaktifkan saja (jangan dihapus) agar data tetap utuh.');
    users().forEach((x) => { if (x.managerId === u.id) { x.managerId = ''; DB.update('Users', x); } });
    DB.removeWhere('Assignments', (a) => a.evaluatorId === u.id || a.targetId === u.id);
    DB.removeWhere('Users', (x) => x.id === u.id);
  },
  resetPassword(req) {
    const u = findUser(req.id);
    if (!u) fail('User tidak ditemukan');
    u.salt = uid();
    u.passwordHash = hashPw(u.nik, u.salt);
    u.mustChange = true;
    DB.update('Users', u);
    return { message: 'Password direset menjadi NIK (' + u.nik + ')' };
  },
  importUsers(req) {
    const rows = Array.isArray(req.rows) ? req.rows : [];
    let created = 0, updated = 0;
    const errors = [];
    const links = [];
    const newOnes = [];
    rows.forEach((r) => {
      const nik = String(r.nik || '').trim();
      if (!nik) return;
      if (!String(r.name || '').trim()) { errors.push('NIK ' + nik + ': nama kosong'); return; }
      const lvl = LEVELS.find((l) => l.toLowerCase() === String(r.level || '').trim().toLowerCase());
      if (r.level && !lvl) errors.push('NIK ' + nik + ': level "' + r.level + '" tidak dikenal, diisi Staff');
      const b = { nik: nik, name: r.name, nickname: r.nickname, email: r.email, department: r.department, position: r.position, level: lvl || 'Staff',
        role: String(r.role || '').trim().toLowerCase() === 'admin' ? 'admin' : 'user' };
      let u = users().find((x) => x.nik.toLowerCase() === nik.toLowerCase()) || newOnes.find((x) => x.nik.toLowerCase() === nik.toLowerCase());
      if (u) { applyUser(u, b); if (u._row) u._dirty = true; updated++; } else {
        u = { id: uid(), active: true, managerId: '', mustChange: true, salt: uid() };
        applyUser(u, b);
        u.passwordHash = hashPw(nik, u.salt);
        newOnes.push(u);
        created++;
      }
      links.push([u, String(r.managerNik || '').trim()]);
    });
    const pool = users().concat(newOnes);
    links.forEach((x) => {
      const u = x[0], mnik = x[1];
      if (!mnik) { u.managerId = ''; } else {
        const m = pool.find((y) => y.nik.toLowerCase() === mnik.toLowerCase());
        if (!m) errors.push('NIK ' + u.nik + ': NIK atasan ' + mnik + ' tidak ditemukan');
        else if (m.id !== u.id) u.managerId = m.id;
      }
      if (u._row) DB.update('Users', u);
    });
    DB.insertMany('Users', newOnes);
    return { created: created, updated: updated, errors: errors };
  },

  // ---------- admin: modules ----------
  listModules() { return { modules: modulesFull() }; },
  saveModule(req) {
    const b = req.module || {};
    const m = DB.all('Modules').find((x) => x.id === b.id);
    if (!m) fail('Modul tidak ditemukan');
    const old = DB.all('Questions').filter((q) => q.moduleId === m.id);
    let qs = null;
    if (Array.isArray(b.questions)) {
      const used = {};
      let max = 0;
      const numOf = (x) => { const k = String(x || '').match(/(\d+)$/); return k ? parseInt(k[1], 10) : 0; };
      old.forEach((x) => { max = Math.max(max, numOf(x.id)); });
      b.questions.forEach((x) => { max = Math.max(max, numOf(x && x.id)); });
      qs = b.questions.filter((q) => q && String(q.text || '').trim()).map((q) => {
        let id = q.id && !used[q.id] ? String(q.id) : null;
        if (!id) id = m.id + ('0' + (++max)).slice(-2);
        used[id] = 1;
        const type = q.type === 'text' ? 'text' : 'likert';
        return { moduleId: m.id, id: id, category: String(q.category || 'Umum').trim(), text: String(q.text).trim(), type: type, required: type === 'likert' ? true : !!q.required };
      });
    }
    if (b.active && !(qs || old).length) fail('Modul belum punya pertanyaan, belum bisa diaktifkan');
    if (b.name !== undefined) m.name = String(b.name);
    if (b.description !== undefined) m.description = String(b.description);
    if (b.active !== undefined) m.active = !!b.active;
    DB.update('Modules', m);
    if (qs) {
      DB.removeWhere('Questions', (q) => q.moduleId === m.id);
      DB.insertMany('Questions', qs);
    }
    return { module: modulesFull().find((x) => x.id === m.id) };
  },

  // ---------- admin: periods ----------
  listPeriods() { return { periods: DB.all('Periods').slice().reverse().map(cleanP), modules: DB.all('Modules').map((m) => ({ id: m.id, name: m.name, active: m.active })) }; },
  savePeriod(req) {
    const b = req.period || {};
    if (b.id) {
      const p = period(b.id);
      if (!p) fail('Periode tidak ditemukan');
      ['name', 'start', 'end'].forEach((k) => { if (b[k] !== undefined) p[k] = String(b[k]); });
      if (b.status) p.status = b.status === 'closed' ? 'closed' : 'open';
      if (Array.isArray(b.modules)) p.modules = b.modules;
      if (b.enable360 !== undefined) p.enable360 = !!b.enable360;
      DB.update('Periods', p);
      return { period: cleanP(p) };
    }
    if (!b.name) fail('Nama periode wajib diisi');
    const p = { id: uid(), name: String(b.name), start: b.start || '', end: b.end || '', status: 'open', modules: Array.isArray(b.modules) ? b.modules : ['HR'],
      enable360: b.enable360 !== false, createdAt: nowIso() };
    DB.insert('Periods', p);
    if (p.enable360) generateAssignments(p);
    return { period: p };
  },
  deletePeriod(req) {
    const p = period(req.id);
    if (!p) fail('Periode tidak ditemukan');
    if (DB.all('Responses').some((r) => r.periodId === p.id) || DB.all('Responses360').some((r) => r.periodId === p.id)) fail('Periode sudah berisi jawaban, tidak bisa dihapus. Tutup saja periodenya.');
    DB.removeWhere('Assignments', (a) => a.periodId === p.id);
    DB.removeWhere('Periods', (x) => x.id === p.id);
  },

  // ---------- admin: penugasan 360 ----------
  listAssignments(req) {
    if (!period(req.periodId)) fail('Periode tidak ditemukan');
    return { relations: RELATIONS, assignments: DB.all('Assignments').filter((a) => a.periodId === req.periodId).map((a) => {
      const e = findUser(a.evaluatorId), t = findUser(a.targetId);
      return { id: a.id, relation: a.relation, status: a.status, auto: a.auto, evaluator: e && { name: e.name, nik: e.nik, department: e.department }, target: t && { name: t.name, nik: t.nik, position: t.position } };
    }) };
  },
  generateAssignments(req) {
    const p = period(req.periodId);
    if (!p) fail('Periode tidak ditemukan');
    return { added: generateAssignments(p) };
  },
  addAssignment(req) {
    const p = period(req.periodId);
    if (!p || !findUser(req.evaluatorId) || !findUser(req.targetId)) fail('Data tidak lengkap');
    if (req.evaluatorId === req.targetId && req.relation !== 'Diri Sendiri') fail('Penilai dan yang dinilai sama');
    if (DB.all('Assignments').some((a) => a.periodId === p.id && a.evaluatorId === req.evaluatorId && a.targetId === req.targetId)) fail('Penugasan sudah ada');
    DB.insert('Assignments', { id: uid(), periodId: p.id, evaluatorId: req.evaluatorId, targetId: req.targetId, relation: RELATIONS.indexOf(req.relation) >= 0 ? req.relation : 'Bawahan Langsung', status: 'pending', auto: false, submittedAt: '' });
  },
  deleteAssignment(req) {
    const a = DB.all('Assignments').find((x) => x.id === req.id);
    if (!a) fail('Tidak ditemukan');
    if (a.status === 'done') fail('Penilaian sudah diisi, tidak bisa dihapus');
    DB.removeWhere('Assignments', (x) => x.id === a.id);
  },

  // ---------- admin: monitoring ----------
  dashboard(req) {
    const p = period(req.periodId);
    if (!p) fail('Periode tidak ditemukan');
    const mods = modulesFull();
    const pm = (p.modules || []).map((id) => mods.find((m) => m.id === id)).filter(Boolean);
    const as = DB.all('Assignments').filter((a) => a.periodId === p.id);
    return { period: cleanP(p), modules: pm.map((m) => moduleStats(p, m)),
      pending: mods.filter((m) => (p.modules || []).indexOf(m.id) < 0 || !m.active).map((m) => ({ id: m.id, name: m.name, active: m.active, questionCount: m.questions.length })),
      e360: { enabled: p.enable360, assigned: as.length, done: as.filter((a) => a.status === 'done').length, targets: list360(p) } };
  },
  status(req) {
    const p = period(req.periodId);
    if (!p) fail('Periode tidak ditemukan');
    const mods = modulesFull().filter((m) => (p.modules || []).indexOf(m.id) >= 0 && m.active && m.questions.length);
    const resp = DB.all('Responses').filter((r) => r.periodId === p.id);
    const as = DB.all('Assignments').filter((a) => a.periodId === p.id);
    return { modules: mods.map((m) => ({ id: m.id, name: m.name })), rows: respondents().map((u) => {
      const ua = as.filter((a) => a.evaluatorId === u.id);
      const mgr = u.managerId && findUser(u.managerId);
      const sv = {};
      mods.forEach((m) => { sv[m.id] = resp.some((r) => r.moduleId === m.id && r.userId === u.id); });
      return { id: u.id, nik: u.nik, name: u.name, department: u.department, position: u.position, level: u.level, manager: mgr ? mgr.name : '', surveys: sv,
        e360: { assigned: ua.length, done: ua.filter((a) => a.status === 'done').length,
          pendingTargets: ua.filter((a) => a.status !== 'done').map((a) => { const t = findUser(a.targetId); return t ? t.name : ''; }).filter(String) } };
    }).sort((a, b) => a.name.localeCompare(b.name)) };
  },
  moduleResponses(req) {
    // jawaban anonim (tanpa nama) untuk export Excel
    return { responses: DB.all('Responses').filter((r) => r.periodId === req.periodId && r.moduleId === req.moduleId)
      .map((r) => ({ department: r.department, level: r.level, submittedAt: r.submittedAt, answers: r.answers })) };
  },
  list360(req) {
    const p = period(req.periodId);
    if (!p) fail('Periode tidak ditemukan');
    return { targets: list360(p), minEvaluators: Number(settings().minEvaluators) || 3 };
  },
  report360(req) {
    const p = period(req.periodId), t = findUser(req.targetId);
    if (!p || !t) fail('Data tidak ditemukan');
    const s = settings();
    return { target: { id: t.id, name: t.name, nickname: t.nickname, position: t.position, level: t.level, department: t.department, periodName: 'Periode ' + p.name },
      responses: DB.all('Responses360').filter((r) => r.periodId === p.id && r.targetId === t.id).map((r) => ({ relation: r.relation, answers: r.answers })),
      thresholds: s.thresholds, minEvaluators: Number(s.minEvaluators) || 3, company: s.company, periodName: p.name };
  },
  all360(req) {
    const p = period(req.periodId);
    if (!p) fail('Periode tidak ditemukan');
    const s = settings();
    const rs = DB.all('Responses360').filter((r) => r.periodId === p.id);
    return { thresholds: s.thresholds, periodName: p.name, targets: list360(p).map((t) => {
      const u = findUser(t.id);
      return Object.assign({}, t, { nickname: u.nickname, responses: rs.filter((r) => r.targetId === t.id).map((r) => ({ relation: r.relation, answers: r.answers })) });
    }) };
  },
};

function cleanP(p) { return { id: p.id, name: p.name, start: p.start, end: p.end, status: p.status, modules: p.modules || [], enable360: p.enable360, createdAt: p.createdAt }; }
function applyUser(u, b) {
  ['nik', 'name', 'nickname', 'email', 'department', 'position'].forEach((k) => { if (b[k] !== undefined) u[k] = String(b[k] == null ? '' : b[k]).trim(); });
  if (b.level !== undefined) u.level = LEVELS.indexOf(b.level) >= 0 ? b.level : 'Staff';
  if (b.role !== undefined) u.role = b.role === 'admin' ? 'admin' : 'user';
  if (b.managerId !== undefined) u.managerId = b.managerId && b.managerId !== u.id ? b.managerId : '';
  if (b.active !== undefined) u.active = !!b.active;
}
function generateAssignments(p) {
  const minLv = LV(settings().minLevel360 || 'Supervisor');
  const as = DB.all('Assignments');
  const add = [];
  respondents().forEach((u) => {
    const m = u.managerId && findUser(u.managerId);
    if (!m || !m.active || LV(m.level) < minLv) return;
    if (as.some((a) => a.periodId === p.id && a.evaluatorId === u.id && a.targetId === m.id)) return;
    add.push({ id: uid(), periodId: p.id, evaluatorId: u.id, targetId: m.id, relation: 'Bawahan Langsung', status: 'pending', auto: true, submittedAt: '' });
  });
  DB.insertMany('Assignments', add);
  return add.length;
}
function moduleStats(p, m) {
  const rs = DB.all('Responses').filter((r) => r.periodId === p.id && r.moduleId === m.id);
  const likert = m.questions.filter((q) => q.type === 'likert');
  const val = (r, q) => { const v = Number((r.answers || {})[q.id]); return v >= 1 && v <= 5 ? v : null; };
  const qStats = likert.map((q) => {
    const vals = rs.map((r) => val(r, q)).filter((v) => v != null);
    const dist = [1, 2, 3, 4, 5].map((s) => vals.filter((v) => v === s).length);
    return { id: q.id, category: q.category, text: q.text, avg: r2(avg(vals)), n: vals.length, dist: dist, satisfied: vals.length ? r2((dist[3] + dist[4]) / vals.length * 100) : null };
  });
  const cats = [];
  likert.forEach((q) => { if (cats.indexOf(q.category) < 0) cats.push(q.category); });
  const allVals = [];
  rs.forEach((r) => likert.forEach((q) => { const v = val(r, q); if (v != null) allVals.push(v); }));
  const eligible = respondents();
  const deptNames = [];
  eligible.forEach((u) => { const d = u.department || '(Tanpa Departemen)'; if (deptNames.indexOf(d) < 0) deptNames.push(d); });
  deptNames.sort();
  return {
    id: m.id, name: m.name, eligible: eligible.length, filled: rs.length,
    participation: eligible.length ? r2(rs.filter((r) => eligible.some((u) => u.id === r.userId)).length / eligible.length * 100) : 0,
    index: r2(avg(allVals)), satisfied: allVals.length ? r2(allVals.filter((v) => v >= 4).length / allVals.length * 100) : null,
    categories: cats.map((c) => ({ category: c, avg: r2(avg(qStats.filter((q) => q.category === c && q.avg != null).map((q) => q.avg))) })),
    questions: qStats,
    departments: deptNames.map((dep) => {
      const us = eligible.filter((u) => (u.department || '(Tanpa Departemen)') === dep);
      const drs = rs.filter((r) => us.some((u) => u.id === r.userId));
      const v = [];
      drs.forEach((r) => likert.forEach((q) => { const x = val(r, q); if (x != null) v.push(x); }));
      return { department: dep, eligible: us.length, filled: drs.length, avg: r2(avg(v)) };
    }),
    texts: m.questions.filter((q) => q.type === 'text').map((q) => ({ id: q.id, text: q.text, answers: rs.map((r) => (r.answers || {})[q.id]).filter((s) => s && String(s).trim()) })),
  };
}
function list360(p) {
  const as = DB.all('Assignments').filter((a) => a.periodId === p.id);
  const rs = DB.all('Responses360').filter((r) => r.periodId === p.id);
  const ids = [];
  as.forEach((a) => { if (ids.indexOf(a.targetId) < 0) ids.push(a.targetId); });
  return ids.map(findUser).filter(Boolean).map((t) => {
    const ta = as.filter((a) => a.targetId === t.id);
    const vals = [];
    rs.filter((r) => r.targetId === t.id).forEach((r) => ITEM_IDS.forEach((i) => { const v = Number((r.answers || {})[i]); if (v >= 1 && v <= 5) vals.push(v); }));
    return { id: t.id, name: t.name, nik: t.nik, position: t.position, department: t.department, level: t.level,
      assigned: ta.length, done: ta.filter((a) => a.status === 'done').length, overall: r2(avg(vals)) };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
