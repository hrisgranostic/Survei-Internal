const express = require('express');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const ExcelJS = require('exceljs');
const db = require('./lib/db');
const { ITEMS, DIMENSIONS, OPEN_QUESTIONS, SCALE, RELATIONS } = require('./lib/instrument360');
const { interpret } = require('./lib/interpret360');
const pdf360 = require('./lib/pdf360');

db.load();
const D = () => db.data;
const app = express();
app.use(express.json({ limit: '15mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/vendor/chart.js', express.static(path.join(__dirname, 'node_modules/chart.js/dist')));

// ---------------- util ----------------
const sessions = new Map(); // token -> {userId, exp}
const SESSION_MS = 12 * 60 * 60 * 1000;
const LV = (l) => Math.max(0, db.LEVELS.indexOf(l));
const pub = (u) => u && ({ id: u.id, nik: u.nik, name: u.name, nickname: u.nickname, email: u.email || '', department: u.department, position: u.position,
  level: u.level, managerId: u.managerId, role: u.role, active: u.active, mustChange: !!u.mustChange });
const r2 = (n) => (n == null ? null : Math.round(n * 100) / 100);
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const findUser = (id) => D().users.find((u) => u.id === id);
const respondents = () => D().users.filter((u) => u.active && u.role === 'user');
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

function cookie(req, name) {
  const m = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(name + '='));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : null;
}
function auth(req, res, next) {
  const t = cookie(req, 'sid');
  const s = t && sessions.get(t);
  if (!s || s.exp < Date.now()) return bad(res, 'Sesi berakhir, silakan login kembali', 401);
  const u = findUser(s.userId);
  if (!u || !u.active) return bad(res, 'Akun tidak aktif', 401);
  s.exp = Date.now() + SESSION_MS;
  req.user = u;
  next();
}
const admin = (req, res, next) => (req.user.role === 'admin' ? next() : bad(res, 'Khusus admin', 403));
function sendFile(res, buf, name, type) {
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/[^\w .()-]/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.send(buf);
}
const period = (id) => D().periods.find((p) => p.id === id);

// ---------------- auth ----------------
app.post('/api/login', (req, res) => {
  const { nik, password } = req.body || {};
  const u = D().users.find((x) => x.nik.toLowerCase() === String(nik || '').trim().toLowerCase());
  if (!u || !u.active || !bcrypt.compareSync(String(password || ''), u.passwordHash)) return bad(res, 'NIK/username atau password salah', 401);
  const t = crypto.randomBytes(32).toString('hex');
  sessions.set(t, { userId: u.id, exp: Date.now() + SESSION_MS });
  res.setHeader('Set-Cookie', `sid=${t}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_MS / 1000}`);
  res.json({ user: pub(u) });
});
app.post('/api/logout', (req, res) => {
  const t = cookie(req, 'sid');
  if (t) sessions.delete(t);
  res.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0');
  res.json({ ok: true });
});
app.get('/api/me', auth, (req, res) => res.json({ user: pub(req.user), company: D().settings.company }));
app.post('/api/change-password', auth, (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (!bcrypt.compareSync(String(oldPassword || ''), req.user.passwordHash)) return bad(res, 'Password lama salah');
  if (!newPassword || String(newPassword).length < 6) return bad(res, 'Password baru minimal 6 karakter');
  req.user.passwordHash = bcrypt.hashSync(String(newPassword), 10);
  req.user.mustChange = false;
  db.save();
  res.json({ ok: true });
});

// ---------------- pengisi survei ----------------
app.get('/api/my/tasks', auth, (req, res) => {
  const d = D();
  const open = d.periods.filter((p) => p.status === 'open');
  const out = open.map((p) => ({
    period: { id: p.id, name: p.name, end: p.end },
    surveys: p.modules.map((mid) => d.modules.find((m) => m.id === mid)).filter((m) => m && m.active && m.questions.length)
      .map((m) => ({ id: m.id, name: m.name, description: m.description, done: d.responses.some((r) => r.periodId === p.id && r.moduleId === m.id && r.userId === req.user.id) })),
    evaluations: p.enable360 ? d.assignments.filter((a) => a.periodId === p.id && a.evaluatorId === req.user.id).map((a) => {
      const t = findUser(a.targetId);
      return { id: a.id, relation: a.relation, done: a.status === 'done', target: t ? { name: t.name, position: t.position, department: t.department } : null };
    }) : [],
  }));
  res.json({ periods: out });
});

app.get('/api/survey/:pid/:mid', auth, (req, res) => {
  const p = period(req.params.pid);
  const m = D().modules.find((x) => x.id === req.params.mid);
  if (!p || !m || p.status !== 'open' || !p.modules.includes(m.id) || !m.active) return bad(res, 'Survei tidak tersedia', 404);
  const done = D().responses.some((r) => r.periodId === p.id && r.moduleId === m.id && r.userId === req.user.id);
  res.json({ period: { id: p.id, name: p.name }, module: m, done });
});
app.post('/api/survey/:pid/:mid', auth, (req, res) => {
  const p = period(req.params.pid);
  const m = D().modules.find((x) => x.id === req.params.mid);
  if (!p || !m || p.status !== 'open' || !p.modules.includes(m.id) || !m.active) return bad(res, 'Survei tidak tersedia', 404);
  if (D().responses.some((r) => r.periodId === p.id && r.moduleId === m.id && r.userId === req.user.id)) return bad(res, 'Anda sudah mengisi survei ini');
  const ans = (req.body && req.body.answers) || {};
  const clean = {};
  for (const q of m.questions) {
    const v = ans[q.id];
    if (q.type === 'likert') {
      const n = Number(v);
      if (!(n >= 1 && n <= 5 && Number.isInteger(n))) { if (q.required !== false) return bad(res, `Pertanyaan belum dijawab: ${q.text}`); continue; }
      clean[q.id] = n;
    } else {
      const s = String(v || '').trim().slice(0, 3000);
      if (!s && q.required) return bad(res, `Pertanyaan belum dijawab: ${q.text}`);
      clean[q.id] = s;
    }
  }
  const u = req.user;
  D().responses.push({ id: db.id(), periodId: p.id, moduleId: m.id, userId: u.id, department: u.department, level: u.level, answers: clean, submittedAt: new Date().toISOString() });
  db.save();
  res.json({ ok: true });
});

app.get('/api/360/instrument', auth, (req, res) => res.json({ scale: SCALE, dimensions: DIMENSIONS.map(({ key, name, nameId }) => ({ key, name, nameId })),
  items: ITEMS.map(({ id, dim, text }) => ({ id, dim, text })), open: OPEN_QUESTIONS, relations: RELATIONS }));
app.get('/api/360/assignment/:id', auth, (req, res) => {
  const a = D().assignments.find((x) => x.id === req.params.id && x.evaluatorId === req.user.id);
  if (!a) return bad(res, 'Penugasan tidak ditemukan', 404);
  const t = findUser(a.targetId);
  res.json({ id: a.id, relation: a.relation, done: a.status === 'done', period: period(a.periodId)?.name, target: t && { name: t.name, position: t.position, department: t.department } });
});
app.post('/api/360/assignment/:id', auth, (req, res) => {
  const a = D().assignments.find((x) => x.id === req.params.id && x.evaluatorId === req.user.id);
  if (!a) return bad(res, 'Penugasan tidak ditemukan', 404);
  const p = period(a.periodId);
  if (!p || p.status !== 'open') return bad(res, 'Periode sudah ditutup');
  if (a.status === 'done') return bad(res, 'Penilaian ini sudah dikirim');
  const ans = (req.body && req.body.answers) || {};
  const clean = {};
  for (const it of ITEMS) {
    const n = Number(ans[it.id]);
    if (!(n >= 1 && n <= 5 && Number.isInteger(n))) return bad(res, `Butir ${it.id} belum dijawab`);
    clean[it.id] = n;
  }
  for (const o of OPEN_QUESTIONS) clean[o.id] = String(ans[o.id] || '').trim().slice(0, 3000);
  D().responses360.push({ id: db.id(), assignmentId: a.id, periodId: a.periodId, targetId: a.targetId, relation: a.relation, answers: clean, submittedAt: new Date().toISOString() });
  a.status = 'done';
  a.submittedAt = new Date().toISOString();
  db.save();
  res.json({ ok: true });
});

// ---------------- admin: settings ----------------
app.get('/api/admin/settings', auth, admin, (req, res) => res.json({ settings: D().settings, levels: db.LEVELS }));
app.put('/api/admin/settings', auth, admin, (req, res) => {
  const s = req.body || {};
  const st = D().settings;
  if (s.company !== undefined) st.company = String(s.company);
  if (s.minEvaluators !== undefined) st.minEvaluators = Math.max(1, parseInt(s.minEvaluators, 10) || 1);
  if (s.minLevel360 && db.LEVELS.includes(s.minLevel360)) st.minLevel360 = s.minLevel360;
  if (Array.isArray(s.thresholds)) st.thresholds = s.thresholds.map((t) => ({ min: Number(t.min), label: String(t.label) })).filter((t) => t.label && !isNaN(t.min));
  db.save();
  res.json({ settings: st });
});

// ---------------- admin: users ----------------
app.get('/api/admin/users', auth, admin, (req, res) => res.json({ users: D().users.map(pub), levels: db.LEVELS }));
function applyUser(u, b) {
  for (const k of ['nik', 'name', 'nickname', 'email', 'department', 'position']) if (b[k] !== undefined) u[k] = String(b[k] || '').trim();
  if (b.level !== undefined) u.level = db.LEVELS.includes(b.level) ? b.level : 'Staff';
  if (b.role !== undefined) u.role = b.role === 'admin' ? 'admin' : 'user';
  if (b.managerId !== undefined) u.managerId = b.managerId && b.managerId !== u.id ? b.managerId : null;
  if (b.active !== undefined) u.active = !!b.active;
}
app.post('/api/admin/users', auth, admin, (req, res) => {
  const b = req.body || {};
  if (!b.nik || !b.name) return bad(res, 'NIK dan nama wajib diisi');
  if (D().users.some((u) => u.nik.toLowerCase() === String(b.nik).trim().toLowerCase())) return bad(res, 'NIK sudah terdaftar');
  const u = { id: db.id(), level: 'Staff', role: 'user', active: true, managerId: null, mustChange: true };
  applyUser(u, b);
  u.passwordHash = bcrypt.hashSync(String(b.password || u.nik), 10);
  D().users.push(u);
  db.save();
  res.json({ user: pub(u) });
});
app.put('/api/admin/users/:id', auth, admin, (req, res) => {
  const u = findUser(req.params.id);
  if (!u) return bad(res, 'User tidak ditemukan', 404);
  const b = req.body || {};
  if (b.nik && D().users.some((x) => x.id !== u.id && x.nik.toLowerCase() === String(b.nik).trim().toLowerCase())) return bad(res, 'NIK sudah dipakai');
  if (u.id === req.user.id && (b.role === 'user' || b.active === false)) return bad(res, 'Tidak bisa menonaktifkan/menurunkan akun sendiri');
  applyUser(u, b);
  db.save();
  res.json({ user: pub(u) });
});
app.delete('/api/admin/users/:id', auth, admin, (req, res) => {
  const d = D();
  const u = findUser(req.params.id);
  if (!u) return bad(res, 'User tidak ditemukan', 404);
  if (u.id === req.user.id) return bad(res, 'Tidak bisa menghapus akun sendiri');
  if (d.responses.some((r) => r.userId === u.id) || d.assignments.some((a) => a.status === 'done' && (a.evaluatorId === u.id || a.targetId === u.id)))
    return bad(res, 'User sudah punya data survei/penilaian. Nonaktifkan saja (jangan dihapus) agar data tetap utuh.');
  d.users = d.users.filter((x) => x.id !== u.id);
  d.users.forEach((x) => { if (x.managerId === u.id) x.managerId = null; });
  d.assignments = d.assignments.filter((a) => a.evaluatorId !== u.id && a.targetId !== u.id);
  db.save();
  res.json({ ok: true });
});
app.post('/api/admin/users/:id/reset-password', auth, admin, (req, res) => {
  const u = findUser(req.params.id);
  if (!u) return bad(res, 'User tidak ditemukan', 404);
  u.passwordHash = bcrypt.hashSync(u.nik, 10);
  u.mustChange = true;
  db.save();
  res.json({ ok: true, message: `Password direset menjadi NIK (${u.nik})` });
});

const USER_COLS = ['NIK', 'Nama Lengkap', 'Nama Panggilan', 'Email', 'Departemen', 'Jabatan', 'Level', 'NIK Atasan', 'Role'];
app.get('/api/admin/users/template', auth, admin, async (req, res) => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Karyawan');
  ws.addRow(USER_COLS).font = { bold: true };
  ws.addRow(['1001', 'Contoh Nama Atasan', 'Contoh', '', 'Laboratorium', 'Supervisor Laboratorium', 'Supervisor', '', 'user']);
  ws.addRow(['1002', 'Contoh Nama Staf', 'Staf', '', 'Laboratorium', 'Analis', 'Staff', '1001', 'user']);
  ws.columns.forEach((c) => { c.width = 22; });
  const info = wb.addWorksheet('Petunjuk');
  [['Level diisi salah satu: ' + db.LEVELS.join(', ')], ['NIK Atasan = NIK atasan langsung (dipakai untuk penugasan 360° otomatis)'],
    ['Role: user (pengisi survei) atau admin'], ['Password awal = NIK, karyawan wajib ganti saat login pertama'],
    ['Jika NIK sudah ada, data karyawan akan diperbarui']].forEach((r) => info.addRow(r));
  info.getColumn(1).width = 90;
  sendFile(res, await wb.xlsx.writeBuffer(), 'Template Import Karyawan.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
});
app.post('/api/admin/users/import', auth, admin, async (req, res) => {
  try {
    const buf = Buffer.from(String(req.body.fileBase64 || ''), 'base64');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.worksheets[0];
    const head = ws.getRow(1).values.slice(1).map((v) => String(v || '').trim().toLowerCase());
    const col = (name) => head.indexOf(name.toLowerCase()) + 1;
    const cell = (row, name) => { const i = col(name); if (!i) return ''; const v = row.getCell(i).value; return v == null ? '' : String(typeof v === 'object' && v.text ? v.text : v).trim(); };
    if (!col('NIK') || !col('Nama Lengkap')) return bad(res, 'Kolom wajib "NIK" dan "Nama Lengkap" tidak ditemukan. Gunakan template.');
    const rows = [];
    ws.eachRow((row, i) => { if (i > 1 && cell(row, 'NIK')) rows.push(row); });
    let created = 0, updated = 0;
    const errors = [];
    const mgrLinks = [];
    for (const row of rows) {
      const nik = cell(row, 'NIK');
      const name = cell(row, 'Nama Lengkap');
      if (!name) { errors.push(`NIK ${nik}: nama kosong`); continue; }
      let lvl = cell(row, 'Level');
      const lvlMatch = db.LEVELS.find((l) => l.toLowerCase() === lvl.toLowerCase());
      if (lvl && !lvlMatch) errors.push(`NIK ${nik}: level "${lvl}" tidak dikenal, diisi Staff`);
      lvl = lvlMatch || 'Staff';
      const b = { nik, name, nickname: cell(row, 'Nama Panggilan'), email: cell(row, 'Email'), department: cell(row, 'Departemen'),
        position: cell(row, 'Jabatan'), level: lvl, role: cell(row, 'Role').toLowerCase() === 'admin' ? 'admin' : 'user' };
      let u = D().users.find((x) => x.nik.toLowerCase() === nik.toLowerCase());
      if (u) { applyUser(u, b); updated++; } else {
        u = { id: db.id(), active: true, managerId: null, mustChange: true };
        applyUser(u, b);
        u.passwordHash = bcrypt.hashSync(nik, 8);
        D().users.push(u);
        created++;
      }
      mgrLinks.push([u, cell(row, 'NIK Atasan')]);
    }
    for (const [u, mnik] of mgrLinks) {
      if (!mnik) { u.managerId = null; continue; }
      const m = D().users.find((x) => x.nik.toLowerCase() === mnik.toLowerCase());
      if (!m) errors.push(`NIK ${u.nik}: NIK atasan ${mnik} tidak ditemukan`);
      else if (m.id !== u.id) u.managerId = m.id;
    }
    db.save();
    res.json({ created, updated, errors });
  } catch (e) {
    bad(res, 'Gagal membaca file Excel: ' + e.message);
  }
});

// ---------------- admin: modules ----------------
app.get('/api/admin/modules', auth, admin, (req, res) => res.json({ modules: D().modules }));
app.put('/api/admin/modules/:id', auth, admin, (req, res) => {
  const m = D().modules.find((x) => x.id === req.params.id);
  if (!m) return bad(res, 'Modul tidak ditemukan', 404);
  const b = req.body || {};
  if (b.name !== undefined) m.name = String(b.name);
  if (b.description !== undefined) m.description = String(b.description);
  if (b.active !== undefined) {
    if (b.active && !(b.questions || m.questions).length) return bad(res, 'Modul belum punya pertanyaan, belum bisa diaktifkan');
    m.active = !!b.active;
  }
  if (Array.isArray(b.questions)) {
    // ID lama dipertahankan (agar jawaban lama tetap nyambung), ID baru = nomor terbesar + 1
    const used = new Set();
    let max = 0;
    const numOf = (x) => { const k = String(x || '').match(/(\d+)$/); return k ? parseInt(k[1], 10) : 0; };
    m.questions.forEach((x) => { max = Math.max(max, numOf(x.id)); });
    b.questions.forEach((x) => { max = Math.max(max, numOf(x && x.id)); });
    m.questions = b.questions.filter((q) => q && String(q.text || '').trim()).map((q) => {
      let qid = q.id && !used.has(String(q.id)) ? String(q.id) : null;
      if (!qid) qid = m.id + String(++max).padStart(2, '0');
      used.add(qid);
      const type = q.type === 'text' ? 'text' : 'likert';
      return { id: qid, category: String(q.category || 'Umum').trim(), text: String(q.text).trim(), type, required: type === 'likert' ? true : !!q.required };
    });
  }
  db.save();
  res.json({ module: m });
});

// ---------------- admin: periods ----------------
app.get('/api/admin/periods', auth, admin, (req, res) => res.json({ periods: D().periods.slice().reverse(), modules: D().modules.map(({ id, name, active }) => ({ id, name, active })) }));
app.post('/api/admin/periods', auth, admin, (req, res) => {
  const b = req.body || {};
  if (!b.name) return bad(res, 'Nama periode wajib diisi');
  const p = { id: db.id(), name: String(b.name), start: b.start || '', end: b.end || '', status: 'open', modules: Array.isArray(b.modules) ? b.modules : ['HR'],
    enable360: b.enable360 !== false, createdAt: new Date().toISOString() };
  D().periods.push(p);
  if (p.enable360) generateAssignments(p);
  db.save();
  res.json({ period: p });
});
app.put('/api/admin/periods/:id', auth, admin, (req, res) => {
  const p = period(req.params.id);
  if (!p) return bad(res, 'Periode tidak ditemukan', 404);
  const b = req.body || {};
  for (const k of ['name', 'start', 'end']) if (b[k] !== undefined) p[k] = String(b[k]);
  if (b.status) p.status = b.status === 'closed' ? 'closed' : 'open';
  if (Array.isArray(b.modules)) p.modules = b.modules;
  if (b.enable360 !== undefined) p.enable360 = !!b.enable360;
  db.save();
  res.json({ period: p });
});
app.delete('/api/admin/periods/:id', auth, admin, (req, res) => {
  const d = D();
  const p = period(req.params.id);
  if (!p) return bad(res, 'Periode tidak ditemukan', 404);
  if (d.responses.some((r) => r.periodId === p.id) || d.responses360.some((r) => r.periodId === p.id)) return bad(res, 'Periode sudah berisi jawaban, tidak bisa dihapus. Tutup saja periodenya.');
  d.periods = d.periods.filter((x) => x.id !== p.id);
  d.assignments = d.assignments.filter((a) => a.periodId !== p.id);
  db.save();
  res.json({ ok: true });
});

// ---------------- admin: penugasan 360 ----------------
function generateAssignments(p) {
  const d = D();
  const minLv = LV(d.settings.minLevel360);
  let added = 0;
  for (const u of respondents()) {
    const m = u.managerId && findUser(u.managerId);
    if (!m || !m.active || LV(m.level) < minLv) continue;
    if (d.assignments.some((a) => a.periodId === p.id && a.evaluatorId === u.id && a.targetId === m.id)) continue;
    d.assignments.push({ id: db.id(), periodId: p.id, evaluatorId: u.id, targetId: m.id, relation: 'Bawahan Langsung', status: 'pending', auto: true });
    added++;
  }
  return added;
}
app.get('/api/admin/periods/:id/assignments', auth, admin, (req, res) => {
  const p = period(req.params.id);
  if (!p) return bad(res, 'Periode tidak ditemukan', 404);
  const list = D().assignments.filter((a) => a.periodId === p.id).map((a) => {
    const e = findUser(a.evaluatorId), t = findUser(a.targetId);
    return { ...a, evaluator: e && { name: e.name, nik: e.nik, department: e.department }, target: t && { name: t.name, nik: t.nik, position: t.position } };
  });
  res.json({ assignments: list, relations: RELATIONS });
});
app.post('/api/admin/periods/:id/assignments/generate', auth, admin, (req, res) => {
  const p = period(req.params.id);
  if (!p) return bad(res, 'Periode tidak ditemukan', 404);
  const added = generateAssignments(p);
  db.save();
  res.json({ added });
});
app.post('/api/admin/periods/:id/assignments', auth, admin, (req, res) => {
  const p = period(req.params.id);
  const { evaluatorId, targetId, relation } = req.body || {};
  if (!p || !findUser(evaluatorId) || !findUser(targetId)) return bad(res, 'Data tidak lengkap');
  if (D().assignments.some((a) => a.periodId === p.id && a.evaluatorId === evaluatorId && a.targetId === targetId)) return bad(res, 'Penugasan sudah ada');
  const a = { id: db.id(), periodId: p.id, evaluatorId, targetId, relation: RELATIONS.includes(relation) ? relation : 'Bawahan Langsung', status: 'pending', auto: false };
  D().assignments.push(a);
  db.save();
  res.json({ assignment: a });
});
app.delete('/api/admin/assignments/:id', auth, admin, (req, res) => {
  const a = D().assignments.find((x) => x.id === req.params.id);
  if (!a) return bad(res, 'Tidak ditemukan', 404);
  if (a.status === 'done') return bad(res, 'Penilaian sudah diisi, tidak bisa dihapus');
  D().assignments = D().assignments.filter((x) => x.id !== a.id);
  db.save();
  res.json({ ok: true });
});

// ---------------- admin: dashboard & status ----------------
function moduleStats(p, m) {
  const rs = D().responses.filter((r) => r.periodId === p.id && r.moduleId === m.id);
  const likert = m.questions.filter((q) => q.type === 'likert');
  const qStats = likert.map((q) => {
    const vals = rs.map((r) => r.answers[q.id]).filter((v) => v >= 1 && v <= 5);
    const dist = [1, 2, 3, 4, 5].map((s) => vals.filter((v) => v === s).length);
    return { id: q.id, category: q.category, text: q.text, avg: r2(avg(vals)), n: vals.length, dist, satisfied: vals.length ? r2((dist[3] + dist[4]) / vals.length * 100) : null };
  });
  const cats = [...new Set(likert.map((q) => q.category))].map((c) => {
    const qs = qStats.filter((q) => q.category === c && q.avg != null);
    return { category: c, avg: r2(avg(qs.map((q) => q.avg))) };
  });
  const allVals = rs.flatMap((r) => likert.map((q) => r.answers[q.id]).filter((v) => v >= 1 && v <= 5));
  const index = r2(avg(allVals));
  const satisfied = allVals.length ? r2(allVals.filter((v) => v >= 4).length / allVals.length * 100) : null;
  const eligible = respondents();
  const depts = [...new Set(eligible.map((u) => u.department || '(Tanpa Departemen)'))].sort().map((dep) => {
    const us = eligible.filter((u) => (u.department || '(Tanpa Departemen)') === dep);
    const drs = rs.filter((r) => us.some((u) => u.id === r.userId));
    const v = drs.flatMap((r) => likert.map((q) => r.answers[q.id]).filter((x) => x >= 1 && x <= 5));
    return { department: dep, eligible: us.length, filled: drs.length, avg: r2(avg(v)) };
  });
  const texts = m.questions.filter((q) => q.type === 'text').map((q) => ({ id: q.id, text: q.text, answers: rs.map((r) => r.answers[q.id]).filter((s) => s && String(s).trim()) }));
  const filledEligible = rs.filter((r) => eligible.some((u) => u.id === r.userId)).length;
  return { id: m.id, name: m.name, eligible: eligible.length, filled: rs.length, participation: eligible.length ? r2(filledEligible / eligible.length * 100) : 0,
    index, satisfied, categories: cats, questions: qStats, departments: depts, texts };
}
function list360(p) {
  const d = D();
  const as = d.assignments.filter((a) => a.periodId === p.id);
  const targets = [...new Set(as.map((a) => a.targetId))].map(findUser).filter(Boolean);
  return targets.map((t) => {
    const ta = as.filter((a) => a.targetId === t.id);
    const rs = d.responses360.filter((r) => r.periodId === p.id && r.targetId === t.id);
    const vals = rs.flatMap((r) => ITEMS.map((i) => r.answers[i.id]));
    return { id: t.id, name: t.name, nik: t.nik, position: t.position, department: t.department, level: t.level,
      assigned: ta.length, done: ta.filter((a) => a.status === 'done').length, responses: rs.length, overall: r2(avg(vals)) };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
app.get('/api/admin/periods/:id/dashboard', auth, admin, (req, res) => {
  const p = period(req.params.id);
  if (!p) return bad(res, 'Periode tidak ditemukan', 404);
  const mods = p.modules.map((id) => D().modules.find((m) => m.id === id)).filter(Boolean);
  const as = D().assignments.filter((a) => a.periodId === p.id);
  res.json({ period: p, modules: mods.map((m) => moduleStats(p, m)),
    pending: D().modules.filter((m) => !p.modules.includes(m.id) || !m.active).map(({ id, name, active, questions }) => ({ id, name, active, questionCount: questions.length })),
    e360: { enabled: p.enable360, assigned: as.length, done: as.filter((a) => a.status === 'done').length, targets: list360(p) } });
});
function statusRows(p) {
  const d = D();
  const mods = p.modules.map((id) => d.modules.find((m) => m.id === id)).filter((m) => m && m.active && m.questions.length);
  return { mods, rows: respondents().map((u) => {
    const as = d.assignments.filter((a) => a.periodId === p.id && a.evaluatorId === u.id);
    const mgr = u.managerId && findUser(u.managerId);
    return { id: u.id, nik: u.nik, name: u.name, department: u.department, position: u.position, level: u.level, manager: mgr ? mgr.name : '',
      surveys: Object.fromEntries(mods.map((m) => [m.id, d.responses.some((r) => r.periodId === p.id && r.moduleId === m.id && r.userId === u.id)])),
      e360: { assigned: as.length, done: as.filter((a) => a.status === 'done').length,
        pendingTargets: as.filter((a) => a.status !== 'done').map((a) => findUser(a.targetId)?.name).filter(Boolean) } };
  }).sort((a, b) => a.name.localeCompare(b.name)) };
}
app.get('/api/admin/periods/:id/status', auth, admin, (req, res) => {
  const p = period(req.params.id);
  if (!p) return bad(res, 'Periode tidak ditemukan', 404);
  const { mods, rows } = statusRows(p);
  res.json({ modules: mods.map(({ id, name }) => ({ id, name })), rows });
});

// ---------------- admin: export ----------------
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const bold = (ws) => { ws.getRow(1).font = { bold: true }; ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9F2F4' } }; };
app.get('/api/admin/periods/:id/export/status', auth, admin, async (req, res) => {
  const p = period(req.params.id);
  if (!p) return bad(res, 'Periode tidak ditemukan', 404);
  const { mods, rows } = statusRows(p);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Status Pengisian');
  ws.addRow(['NIK', 'Nama', 'Departemen', 'Jabatan', 'Level', 'Atasan', ...mods.map((m) => 'Survei ' + m.id), 'Penilaian 360 (selesai/total)', 'Belum menilai']);
  bold(ws);
  rows.forEach((r) => ws.addRow([r.nik, r.name, r.department, r.position, r.level, r.manager, ...mods.map((m) => (r.surveys[m.id] ? 'Sudah' : 'Belum')),
    r.e360.assigned ? `${r.e360.done}/${r.e360.assigned}` : '-', r.e360.pendingTargets.join(', ')]));
  ws.columns.forEach((c) => { c.width = 20; });
  sendFile(res, await wb.xlsx.writeBuffer(), `Status Pengisian ${p.name}.xlsx`, XLSX);
});
app.get('/api/admin/periods/:id/export/module/:mid', auth, admin, async (req, res) => {
  const p = period(req.params.id);
  const m = D().modules.find((x) => x.id === req.params.mid);
  if (!p || !m) return bad(res, 'Data tidak ditemukan', 404);
  const st = moduleStats(p, m);
  const rs = D().responses.filter((r) => r.periodId === p.id && r.moduleId === m.id);
  const wb = new ExcelJS.Workbook();
  const s1 = wb.addWorksheet('Ringkasan');
  s1.addRow(['Indikator', 'Nilai']); bold(s1);
  [['Periode', p.name], ['Modul', m.name], ['Jumlah karyawan (target)', st.eligible], ['Jumlah responden', st.filled], ['Partisipasi (%)', st.participation],
    ['Indeks kepuasan (1-5)', st.index], ['% jawaban Puas (skor 4-5)', st.satisfied]].forEach((r) => s1.addRow(r));
  s1.addRow([]);
  s1.addRow(['Kategori', 'Rata-rata']).font = { bold: true };
  st.categories.forEach((c) => s1.addRow([c.category, c.avg]));
  s1.getColumn(1).width = 40; s1.getColumn(2).width = 20;
  const s2 = wb.addWorksheet('Per Pertanyaan');
  s2.addRow(['Kode', 'Kategori', 'Pertanyaan', 'Rata-rata', 'Jumlah Jawaban', 'Skor 1', 'Skor 2', 'Skor 3', 'Skor 4', 'Skor 5', '% Puas']); bold(s2);
  st.questions.forEach((q) => s2.addRow([q.id, q.category, q.text, q.avg, q.n, ...q.dist, q.satisfied]));
  s2.getColumn(3).width = 70; s2.getColumn(2).width = 28;
  const s3 = wb.addWorksheet('Per Departemen');
  s3.addRow(['Departemen', 'Jumlah Karyawan', 'Sudah Mengisi', 'Rata-rata']); bold(s3);
  st.departments.forEach((d) => s3.addRow([d.department, d.eligible, d.filled, d.avg]));
  s3.getColumn(1).width = 30;
  const s4 = wb.addWorksheet('Jawaban (Anonim)');
  s4.addRow(['No', 'Departemen', 'Level', 'Waktu Kirim', ...m.questions.map((q) => `${q.id}. ${q.text}`)]); bold(s4);
  rs.forEach((r, i) => s4.addRow([i + 1, r.department, r.level, new Date(r.submittedAt).toLocaleString('id-ID'), ...m.questions.map((q) => r.answers[q.id] ?? '')]));
  sendFile(res, await wb.xlsx.writeBuffer(), `Hasil ${m.name} ${p.name}.xlsx`, XLSX);
});

// ---------------- admin: laporan 360 ----------------
function report360(p, t) {
  const rs = D().responses360.filter((r) => r.periodId === p.id && r.targetId === t.id);
  return interpret({ name: t.name, nickname: t.nickname, position: t.position, level: t.level, periodName: 'Periode ' + p.name }, rs,
    { thresholds: D().settings.thresholds });
}
app.get('/api/admin/periods/:id/360', auth, admin, (req, res) => {
  const p = period(req.params.id);
  if (!p) return bad(res, 'Periode tidak ditemukan', 404);
  res.json({ targets: list360(p), minEvaluators: D().settings.minEvaluators });
});
app.get('/api/admin/periods/:id/360/:tid', auth, admin, (req, res) => {
  const p = period(req.params.id), t = findUser(req.params.tid);
  if (!p || !t) return bad(res, 'Data tidak ditemukan', 404);
  res.json({ report: report360(p, t), minEvaluators: D().settings.minEvaluators });
});
app.get('/api/admin/periods/:id/360/:tid/pdf', auth, admin, (req, res) => {
  const p = period(req.params.id), t = findUser(req.params.tid);
  if (!p || !t) return bad(res, 'Data tidak ditemukan', 404);
  const rep = report360(p, t);
  if (!rep.n) return bad(res, 'Belum ada penilaian untuk karyawan ini');
  const name = `Executive 360 Leadership Report ${t.name} ${p.name}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/[^\w .()-]/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`);
  pdf360.build(rep, { company: D().settings.company, minEvaluators: D().settings.minEvaluators }, res);
});
app.get('/api/admin/periods/:id/export/360', auth, admin, async (req, res) => {
  const p = period(req.params.id);
  if (!p) return bad(res, 'Periode tidak ditemukan', 404);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Rekap 360');
  ws.addRow(['NIK', 'Nama', 'Jabatan', 'Departemen', 'Evaluator Selesai', 'Total Evaluator', 'Skor Keseluruhan', 'Status', ...DIMENSIONS.map((d) => d.name), 'Leadership Style', 'Potential']); bold(ws);
  for (const t of list360(p)) {
    const u = findUser(t.id);
    const rep = report360(p, u);
    ws.addRow([t.nik, t.name, t.position, t.department, t.done, t.assigned, rep.overall, rep.n ? rep.overallStatus : '-', ...rep.dims.map((d) => d.avg),
      rep.n ? rep.dna.style : '-', rep.n ? rep.dna.potential : '-']);
  }
  ws.columns.forEach((c) => { c.width = 18; });
  const ws2 = wb.addWorksheet('Instrumen');
  ws2.addRow(['Kode', 'Dimensi', 'Pernyataan']); bold(ws2);
  ITEMS.forEach((i) => ws2.addRow([i.id, DIMENSIONS.find((d) => d.key === i.dim).name, i.text]));
  OPEN_QUESTIONS.forEach((o) => ws2.addRow([o.id, 'Pertanyaan Terbuka', o.text]));
  ws2.getColumn(3).width = 90; ws2.getColumn(2).width = 24;
  sendFile(res, await wb.xlsx.writeBuffer(), `Rekap Penilaian 360 ${p.name}.xlsx`, XLSX);
});

app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.use('/api', (req, res) => bad(res, 'Endpoint tidak ditemukan', 404));
  app.listen(PORT, () => console.log(`Aplikasi Survei berjalan di http://localhost:${PORT}  (data: ${db.FILE})`));
}
module.exports = app;
