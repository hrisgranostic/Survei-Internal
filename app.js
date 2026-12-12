/* Aplikasi Survei Kepuasan Karyawan – Frontend (vanilla JS, tanpa build) */
const $app = document.getElementById('app');
const S = { me: null, token: localStorage.getItem('token') || '', company: '', periodId: localStorage.getItem('periodId') || '', periods: [], charts: [] };

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n, d = 2) => (n == null ? '-' : Number(n).toFixed(d).replace('.', ','));
function toast(msg, err) {
  const el = document.createElement('div');
  el.textContent = msg;
  if (err) el.className = 'err';
  document.getElementById('toast').appendChild(el);
  setTimeout(() => el.remove(), 3500);
}
// Semua komunikasi ke backend Google Apps Script (lihat config.js)
async function api(action, data) {
  if (!window.CONFIG || !CONFIG.API_URL || CONFIG.API_URL.includes('PASTE')) throw new Error('URL backend belum diisi di config.js');
  let r;
  try {
    // Content-Type text/plain supaya tidak kena blokir CORS Apps Script
    r = await fetch(CONFIG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action, token: S.token }, data || {})) });
  } catch (e) { throw new Error('Tidak bisa terhubung ke server. Cek koneksi internet / URL backend.'); }
  const j = await r.json().catch(() => ({ error: 'Respon server tidak valid' }));
  if (j.authError) { S.me = null; S.token = ''; localStorage.removeItem('token'); if (action !== 'me') location.hash = '#/login'; throw new Error(j.error); }
  if (j.error) throw new Error(j.error);
  return j;
}
function busy(on, text) {
  let el = document.getElementById('busy');
  if (!on) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'busy'; el.className = 'modal-bg'; document.body.appendChild(el); }
  el.innerHTML = `<div class="modal center" style="max-width:320px"><div class="spinner" style="margin:0 auto 10px"></div>${esc(text || 'Memproses...')}</div>`;
}
const go = (h) => { location.hash = h; };
function statusBadge(s) {
  const c = { 'Sangat Baik': 'b-ok', 'Baik': 'b-info', 'Cukup': 'b-warn', 'Perlu Perhatian': 'b-bad', 'Prioritas': 'b-bad' }[s] || 'b-mut';
  return `<span class="badge ${c}">${esc(s)}</span>`;
}
const stClass = (s) => 'st-' + String(s || '').split(' ')[0];
function killCharts() { S.charts.forEach((c) => c.destroy()); S.charts = []; }
function modal(html) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal">${html}</div>`;
  bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
  document.body.appendChild(bg);
  return bg;
}

// ================= LAYOUT =================
function topbar() {
  return `<div class="top"><div class="brand">Survei Kepuasan Karyawan<small>${esc(S.company)}</small></div><div class="grow"></div>
    <span class="muted small">${esc(S.me.name)} · ${S.me.role === 'admin' ? 'Admin' : 'Karyawan'}</span>
    <a class="btn ghost sm" href="#/password">Ganti Password</a><button class="btn ghost sm" id="logout">Keluar</button></div>`;
}
function bindTop() {
  const b = document.getElementById('logout');
  if (b) b.onclick = async () => { try { await api('logout'); } catch (e) { /* abaikan */ } S.me = null; S.token = ''; localStorage.removeItem('token'); go('#/login'); };
}
const ADMIN_MENU = [
  ['sec', 'Monitoring'], ['dashboard', 'Dashboard'], ['status', 'Status Pengisian'], ['360', 'Laporan 360°'],
  ['sec', 'Pengaturan Survei'], ['periods', 'Periode Survei'], ['modules', 'Modul & Pertanyaan'], ['assignments', 'Penugasan 360°'],
  ['sec', 'Data'], ['users', 'Data Karyawan'], ['settings', 'Pengaturan'],
];
async function adminShell(active, needPeriod = true) {
  if (!S.periods.length || needPeriod) {
    const j = await api('listPeriods');
    S.periods = j.periods;
    S.modules = j.modules;
  }
  if (!S.periods.find((p) => p.id === S.periodId)) S.periodId = S.periods[0] ? S.periods[0].id : '';
  localStorage.setItem('periodId', S.periodId);
  const per = S.periods.length ? `<div class="sec">Periode aktif</div><div style="padding:0 6px"><select id="perSel">${S.periods.map((p) => `<option value="${p.id}" ${p.id === S.periodId ? 'selected' : ''}>${esc(p.name)} ${p.status === 'closed' ? '(ditutup)' : ''}</option>`).join('')}</select></div>` : '';
  $app.innerHTML = topbar() + `<div class="layout"><nav class="side">${per}${ADMIN_MENU.map(([k, l]) => (k === 'sec' ? `<div class="sec">${l}</div>` : `<a href="#/admin/${k}" class="${k === active ? 'on' : ''}">${l}</a>`)).join('')}
    <div class="sec">Akun</div><a href="#/home">Isi Survei (mode karyawan)</a></nav><main class="main" id="main"><div class="spinner"></div></main></div>`;
  bindTop();
  const ps = document.getElementById('perSel');
  if (ps) ps.onchange = () => { S.periodId = ps.value; localStorage.setItem('periodId', S.periodId); route(); };
  return document.getElementById('main');
}
const noPeriod = (m) => { m.innerHTML = `<div class="card center"><h2>Belum ada periode survei</h2><p class="muted">Buat periode dulu (misal "Semester 1 2027") supaya karyawan bisa mulai mengisi.</p><a class="btn" href="#/admin/periods">Buat Periode</a></div>`; };

// ================= LOGIN =================
function viewLogin() {
  $app.innerHTML = `<div class="center-page"><div class="login"><div class="hero"><h1>Survei Kepuasan Karyawan</h1><div class="small">HR · GA · IT · Penilaian 360°</div></div>
  <form class="card" id="f"><label class="f">NIK / Username</label><input name="nik" autocomplete="username" required autofocus>
  <label class="f">Password</label><input name="password" type="password" autocomplete="current-password" required>
  <p class="muted small">Login pertama: password = NIK Anda.</p><button class="btn" style="width:100%;justify-content:center">Masuk</button></form></div></div>`;
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    try {
      const lj = await api('login', fd); S.token = lj.token; localStorage.setItem('token', lj.token);
      await loadMe();
      go(S.me.mustChange ? '#/password' : S.me.role === 'admin' ? '#/admin/dashboard' : '#/home');
    } catch (er) { toast(er.message, 1); }
  };
}
function viewPassword() {
  $app.innerHTML = topbar() + `<div class="wrap" style="max-width:460px"><form class="card" id="f"><h2>Ganti Password</h2>
  ${S.me.mustChange ? '<p class="badge b-warn">Demi keamanan, ganti password awal Anda dulu.</p>' : ''}
  <label class="f">Password lama</label><input type="password" name="oldPassword" required>
  <label class="f">Password baru (min. 6 karakter)</label><input type="password" name="newPassword" minlength="6" required>
  <label class="f">Ulangi password baru</label><input type="password" name="again" minlength="6" required>
  <div class="row" style="margin-top:14px"><button class="btn">Simpan</button>${S.me.mustChange ? '' : '<a class="btn ghost" href="#/">Batal</a>'}</div></form></div>`;
  bindTop();
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    if (fd.newPassword !== fd.again) return toast('Ulangi password tidak sama', 1);
    try { await api('changePassword', fd); S.me.mustChange = false; toast('Password berhasil diganti'); go('#/'); } catch (er) { toast(er.message, 1); }
  };
}

// ================= PENGISI SURVEI =================
async function viewHome() {
  $app.innerHTML = topbar() + `<div class="wrap" id="main"><div class="spinner"></div></div>`;
  bindTop();
  const j = await api('myTasks');
  const m = document.getElementById('main');
  if (!j.periods.length) { m.innerHTML = `<div class="card center"><h2>Belum ada survei yang dibuka</h2><p class="muted">Silakan cek kembali nanti.</p></div>`; return; }
  m.innerHTML = `<h1>Halo, ${esc(S.me.nickname || S.me.name)} 👋</h1><p class="muted">Jawaban Anda bersifat <b>rahasia & anonim</b>. Hasil hanya ditampilkan dalam bentuk rekap.</p>` +
    j.periods.map((p) => {
      const all = p.surveys.length + p.evaluations.length;
      const done = p.surveys.filter((s) => s.done).length + p.evaluations.filter((e) => e.done).length;
      return `<div class="card" style="margin-top:16px"><div class="row"><h2 class="grow" style="margin:0">Periode ${esc(p.period.name)}</h2><span class="badge ${done === all ? 'b-ok' : 'b-warn'}">${done}/${all} selesai</span></div>
      ${p.period.end ? `<p class="muted small">Batas pengisian: ${esc(p.period.end)}</p>` : ''}
      <h3>Survei Kepuasan Layanan</h3>${p.surveys.length ? p.surveys.map((s) => `<div class="task"><div class="ic">${esc(s.id)}</div><div class="grow"><b>${esc(s.name)}</b><div class="muted small">${esc(s.description)}</div></div>
        ${s.done ? '<span class="badge b-ok">✓ Sudah diisi</span>' : `<a class="btn" href="#/survey/${p.period.id}/${s.id}">Isi Survei</a>`}</div>`).join('') : '<p class="muted">Tidak ada.</p>'}
      ${p.evaluations.length ? `<h3>Penilaian 360° Atasan</h3>` + p.evaluations.map((e) => `<div class="task"><div class="ic">360</div><div class="grow"><b>${esc(e.target ? e.target.name : '-')}</b><div class="muted small">${esc(e.target ? e.target.position : '')} · Anda sebagai ${esc(e.relation)}</div></div>
        ${e.done ? '<span class="badge b-ok">✓ Sudah dinilai</span>' : `<a class="btn" href="#/360/${e.id}">Beri Penilaian</a>`}</div>`).join('') : ''}</div>`;
    }).join('');
}
function scaleHtml(name, labels, val) {
  return `<div class="scale">${[1, 2, 3, 4, 5].map((v) => `<input type="radio" id="${name}_${v}" name="${name}" value="${v}" ${val == v ? 'checked' : ''}><label for="${name}_${v}"><b>${v}</b>${esc(labels[v - 1])}</label>`).join('')}</div>`;
}
const SAT_LABELS = ['Sangat Tidak Setuju', 'Tidak Setuju', 'Cukup', 'Setuju', 'Sangat Setuju'];
function draftKey(k) { return 'draft:' + S.me.id + ':' + k; }
function bindForm(form, key, total) {
  const saved = JSON.parse(localStorage.getItem(draftKey(key)) || '{}');
  for (const [k, v] of Object.entries(saved)) {
    const r = form.querySelector(`input[name="${k}"][value="${v}"]`);
    if (r) r.checked = true;
    const t = form.querySelector(`textarea[name="${k}"]`);
    if (t) t.value = v;
  }
  const upd = () => {
    const fd = Object.fromEntries(new FormData(form));
    localStorage.setItem(draftKey(key), JSON.stringify(fd));
    const n = form.querySelectorAll('.scale').length;
    const filled = [...form.querySelectorAll('.scale')].filter((s) => s.querySelector('input:checked')).length;
    const pct = n ? Math.round((filled / n) * 100) : 100;
    document.getElementById('pbar').style.width = pct + '%';
    document.getElementById('ptxt').textContent = `${filled}/${n} pertanyaan pilihan terjawab`;
  };
  form.addEventListener('change', upd);
  form.addEventListener('input', upd);
  upd();
}
function checkMissing(form) {
  let first = null;
  form.querySelectorAll('.qcard').forEach((c) => {
    const sc = c.querySelector('.scale');
    const ta = c.querySelector('textarea[required]');
    const miss = (sc && !sc.querySelector('input:checked')) || (ta && !ta.value.trim());
    c.classList.toggle('miss', !!miss);
    if (miss && !first) first = c;
  });
  if (first) { first.scrollIntoView({ behavior: 'smooth', block: 'center' }); toast('Masih ada pertanyaan yang belum dijawab', 1); return true; }
  return false;
}
async function viewSurvey(pid, mid) {
  $app.innerHTML = topbar() + `<div class="wrap" id="main"><div class="spinner"></div></div>`;
  bindTop();
  const j = await api('getSurvey', { periodId: pid, moduleId: mid });
  const m = document.getElementById('main');
  if (j.done) { m.innerHTML = `<div class="card center"><h2>Terima kasih 🙏</h2><p>Anda sudah mengisi ${esc(j.module.name)}.</p><a class="btn" href="#/home">Kembali</a></div>`; return; }
  let cat = null, no = 0;
  const qs = j.module.questions.map((q) => {
    let h = '';
    if (q.category !== cat) { cat = q.category; h += `<div class="cathead">${esc(cat)}</div>`; }
    no++;
    h += `<div class="qcard"><div class="qtext"><span class="qno">${no}.</span>${esc(q.text)}${q.type === 'text' && !q.required ? ' <span class="muted small">(opsional)</span>' : ''}</div>
      ${q.type === 'likert' ? scaleHtml(q.id, SAT_LABELS) : `<textarea name="${q.id}" ${q.required ? 'required' : ''} placeholder="Tulis jawaban Anda..."></textarea>`}</div>`;
    return h;
  }).join('');
  m.innerHTML = `<a href="#/home" class="small">← Kembali</a><h1>${esc(j.module.name)}</h1><p class="muted">Periode ${esc(j.period.name)} · ${esc(j.module.description)}</p>
    <div class="card small"><b>Petunjuk:</b> Pilih skor 1–5 sesuai pengalaman Anda: 1 = Sangat Tidak Setuju (sangat tidak puas), 5 = Sangat Setuju (sangat puas). Jawaban bersifat anonim. Jawaban tersimpan otomatis di perangkat ini sampai Anda menekan Kirim.</div>
    <div class="progress"><div class="bar"><i id="pbar" style="width:0"></i></div><div class="muted small" id="ptxt"></div></div>
    <form id="f">${qs}<div class="row" style="margin:20px 0"><button class="btn">Kirim Jawaban</button><span class="muted small">Jawaban tidak bisa diubah setelah dikirim.</span></div></form>`;
  const f = document.getElementById('f');
  bindForm(f, `${pid}:${mid}`);
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (checkMissing(f)) return;
    try {
      await api('submitSurvey', { periodId: pid, moduleId: mid, answers: Object.fromEntries(new FormData(f)) });
      localStorage.removeItem(draftKey(`${pid}:${mid}`));
      m.innerHTML = `<div class="card center"><h2>Terima kasih 🙏</h2><p>Jawaban Anda sudah terkirim.</p><a class="btn" href="#/home">Kembali ke Beranda</a></div>`;
      window.scrollTo(0, 0);
    } catch (er) { toast(er.message, 1); }
  };
}
async function view360(aid) {
  $app.innerHTML = topbar() + `<div class="wrap" id="main"><div class="spinner"></div></div>`;
  bindTop();
  const [a, ins] = await [await api('getAssignment', { id: aid }), instrumentForForm()];
  const m = document.getElementById('main');
  if (a.done) { m.innerHTML = `<div class="card center"><h2>Terima kasih 🙏</h2><p>Penilaian untuk ${esc(a.target.name)} sudah terkirim.</p><a class="btn" href="#/home">Kembali</a></div>`; return; }
  const labels = ins.scale.map((s) => s.label);
  let no = 0;
  const body = ins.dimensions.map((d) => `<div class="cathead">${esc(d.name)} – ${esc(d.nameId)}</div>` + ins.items.filter((i) => i.dim === d.key).map((i) =>
    `<div class="qcard"><div class="qtext"><span class="qno">${++no}.</span>${esc(i.text)}</div>${scaleHtml(i.id, labels)}</div>`).join('')).join('') +
    `<div class="cathead">Pertanyaan Terbuka</div>` + ins.open.map((o) => `<div class="qcard"><div class="qtext"><span class="qno">${++no}.</span>${esc(o.text)}</div><textarea name="${o.id}" placeholder="Tuliskan secara spesifik & membangun..."></textarea></div>`).join('');
  m.innerHTML = `<a href="#/home" class="small">← Kembali</a><h1>Penilaian 360° Kepemimpinan</h1>
    <div class="card"><div class="row"><div class="ic task" style="border:0;padding:0;margin:0"><div class="ic">360</div></div><div><b>${esc(a.target.name)}</b><div class="muted small">${esc(a.target.position)} · ${esc(a.target.department)} · Periode ${esc(a.period)}</div></div></div>
    <p class="small" style="margin-bottom:0"><b>Petunjuk:</b> Nilailah perilaku kepemimpinan atasan Anda selama periode ini secara jujur dan objektif. Skala 1 = Sangat Tidak Setuju / Tidak Pernah sampai 5 = Sangat Setuju / Selalu. <b>Identitas penilai dirahasiakan</b>; laporan hanya menampilkan rekap & kutipan anonim.</p></div>
    <div class="progress"><div class="bar"><i id="pbar" style="width:0"></i></div><div class="muted small" id="ptxt"></div></div>
    <form id="f">${body}<div class="row" style="margin:20px 0"><button class="btn">Kirim Penilaian</button><span class="muted small">Penilaian tidak bisa diubah setelah dikirim.</span></div></form>`;
  const f = document.getElementById('f');
  bindForm(f, '360:' + aid);
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (checkMissing(f)) return;
    try {
      await api('submit360', { id: aid, answers: Object.fromEntries(new FormData(f)) });
      localStorage.removeItem(draftKey('360:' + aid));
      m.innerHTML = `<div class="card center"><h2>Terima kasih 🙏</h2><p>Penilaian Anda sudah terkirim secara anonim.</p><a class="btn" href="#/home">Kembali ke Beranda</a></div>`;
      window.scrollTo(0, 0);
    } catch (er) { toast(er.message, 1); }
  };
}

// ================= ADMIN: DASHBOARD =================
async function adDashboard() {
  const m = await adminShell('dashboard');
  if (!S.periodId) return noPeriod(m);
  const j = await api('dashboard', { periodId: S.periodId });
  killCharts();
  const e = j.e360;
  m.innerHTML = `<div class="row"><div class="grow"><h1>Dashboard</h1><p class="muted">Periode ${esc(j.period.name)} · ${j.period.status === 'open' ? '<span class="badge b-ok">Dibuka</span>' : '<span class="badge b-mut">Ditutup</span>'}</p></div>
    <button class="btn ghost" data-dl="status">⬇ Status Pengisian (Excel)</button></div>
    <div class="grid g4">
      ${j.modules.map((x) => `<div class="kpi"><div class="l">Partisipasi Survei ${esc(x.id)}</div><div class="v">${num(x.participation, 0)}%</div><div class="bar"><i style="width:${x.participation}%"></i></div><div class="muted small">${x.filled} dari ${x.eligible} karyawan</div></div>
        <div class="kpi"><div class="l">Indeks Kepuasan ${esc(x.id)} (1–5)</div><div class="v">${num(x.index)}</div><div class="muted small">${x.satisfied == null ? '-' : num(x.satisfied, 0) + '% jawaban puas (skor 4–5)'}</div></div>`).join('')}
      ${e.enabled ? `<div class="kpi"><div class="l">Penilaian 360° Masuk</div><div class="v">${e.done}/${e.assigned}</div><div class="bar"><i style="width:${e.assigned ? (e.done / e.assigned) * 100 : 0}%"></i></div><div class="muted small">${e.targets.length} atasan dinilai</div></div>` : ''}
    </div>
    ${j.pending.length ? `<div class="card" style="margin-top:14px"><b>Wadah modul berikutnya:</b> ${j.pending.map((p) => `<span class="badge b-mut">${esc(p.name)} – ${p.active ? 'aktif, belum dipasang di periode ini' : p.questionCount ? 'siap, belum diaktifkan' : 'segera hadir (belum ada pertanyaan)'}</span>`).join(' ')} <a href="#/admin/modules" class="small">Kelola modul →</a></div>` : ''}
    ${j.modules.map((x) => `<div class="card" style="margin-top:14px"><div class="row"><h2 class="grow" style="margin:0">${esc(x.name)}</h2><button class="btn ghost sm" data-dl="module" data-mid="${x.id}">⬇ Download Hasil (Excel)</button></div>
      <div class="grid g2" style="margin-top:12px"><div><h3>Rata-rata per Kategori</h3><canvas id="cat_${x.id}" height="230"></canvas></div><div><h3>Partisipasi per Departemen</h3><canvas id="dep_${x.id}" height="230"></canvas></div></div>
      <h3>Detail per Pertanyaan</h3><div class="tw" style="max-height:420px"><table class="t"><tr><th>Kode</th><th>Pertanyaan</th><th>Rata-rata</th><th>% Puas</th><th>n</th></tr>
      ${x.questions.map((q) => `<tr><td>${q.id}</td><td>${esc(q.text)}<div class="muted small">${esc(q.category)}</div></td><td><b>${num(q.avg)}</b></td><td>${q.satisfied == null ? '-' : num(q.satisfied, 0) + '%'}</td><td>${q.n}</td></tr>`).join('')}</table></div>
      ${x.texts.map((t) => `<h3>${esc(t.text)} <span class="muted small">(${t.answers.length} jawaban)</span></h3>${t.answers.length ? `<div class="tw" style="max-height:260px"><table class="t">${t.answers.map((a) => `<tr><td>${esc(a)}</td></tr>`).join('')}</table></div>` : '<p class="muted">Belum ada jawaban.</p>'}`).join('')}
    </div>`).join('')}`;
  for (const x of j.modules) {
    S.charts.push(new Chart(document.getElementById('cat_' + x.id), { type: 'bar', data: { labels: x.categories.map((c) => c.category), datasets: [{ label: 'Rata-rata', data: x.categories.map((c) => c.avg), backgroundColor: '#1bb5c1', borderRadius: 4 }] },
      options: { indexAxis: 'y', scales: { x: { min: 0, max: 5 } }, plugins: { legend: { display: false } } } }));
    S.charts.push(new Chart(document.getElementById('dep_' + x.id), { type: 'bar', data: { labels: x.departments.map((d) => d.department), datasets: [
      { label: 'Sudah mengisi', data: x.departments.map((d) => d.filled), backgroundColor: '#1bb5c1' }, { label: 'Belum', data: x.departments.map((d) => d.eligible - d.filled), backgroundColor: '#e5e7eb' }] },
      options: { indexAxis: 'y', scales: { x: { stacked: true, ticks: { precision: 0 } }, y: { stacked: true } } } }));
  }
}

// ================= ADMIN: STATUS =================
async function adStatus() {
  const m = await adminShell('status');
  if (!S.periodId) return noPeriod(m);
  const j = await api('status', { periodId: S.periodId });
  m.innerHTML = `<div class="row"><h1 class="grow">Status Pengisian</h1><button class="btn ghost" data-dl="status">⬇ Download Excel</button></div>
    <div class="row" style="margin:10px 0"><input id="q" placeholder="Cari nama / NIK / departemen..." style="max-width:320px">
    <select id="flt" style="max-width:240px"><option value="">Semua</option><option value="belum">Belum lengkap</option><option value="sudah">Sudah lengkap</option></select><span class="muted small" id="cnt"></span></div>
    <div class="tw"><table class="t" id="tb"></table></div>`;
  const draw = () => {
    const q = document.getElementById('q').value.toLowerCase(), f = document.getElementById('flt').value;
    const rows = j.rows.filter((r) => {
      const complete = j.modules.every((mm) => r.surveys[mm.id]) && r.e360.done === r.e360.assigned;
      if (f === 'belum' && complete) return false;
      if (f === 'sudah' && !complete) return false;
      return !q || [r.name, r.nik, r.department, r.position].join(' ').toLowerCase().includes(q);
    });
    document.getElementById('cnt').textContent = `${rows.length} karyawan`;
    document.getElementById('tb').innerHTML = `<tr><th>NIK</th><th>Nama</th><th>Departemen</th><th>Jabatan</th>${j.modules.map((mm) => `<th>Survei ${esc(mm.id)}</th>`).join('')}<th>Penilaian 360°</th></tr>` +
      rows.map((r) => `<tr><td>${esc(r.nik)}</td><td><b>${esc(r.name)}</b></td><td>${esc(r.department)}</td><td>${esc(r.position)}</td>
      ${j.modules.map((mm) => `<td>${r.surveys[mm.id] ? '<span class="badge b-ok">Sudah</span>' : '<span class="badge b-bad">Belum</span>'}</td>`).join('')}
      <td>${r.e360.assigned ? `<span class="badge ${r.e360.done === r.e360.assigned ? 'b-ok' : 'b-warn'}">${r.e360.done}/${r.e360.assigned}</span>${r.e360.pendingTargets.length ? `<div class="muted small">Belum menilai: ${esc(r.e360.pendingTargets.join(', '))}</div>` : ''}` : '<span class="muted">-</span>'}</td></tr>`).join('');
  };
  document.getElementById('q').oninput = draw;
  document.getElementById('flt').onchange = draw;
  draw();
}

// ================= ADMIN: LAPORAN 360 =================
async function ad360() {
  const m = await adminShell('360');
  if (!S.periodId) return noPeriod(m);
  const j = await api('list360', { periodId: S.periodId });
  m.innerHTML = `<div class="row"><div class="grow"><h1>Laporan 360° (Supervisor ke atas)</h1><p class="muted">Laporan & interpretasi dibuat otomatis dari jawaban bawahan. Minimal evaluator disarankan: ${j.minEvaluators}.</p></div>
    <button class="btn ghost" data-dl="r360">⬇ Rekap 360 (Excel)</button></div>
    ${j.targets.length ? `<div class="tw"><table class="t"><tr><th>Nama</th><th>Jabatan</th><th>Departemen</th><th>Evaluator</th><th>Skor</th><th>Aksi</th></tr>
    ${j.targets.map((t) => `<tr><td><b>${esc(t.name)}</b><div class="muted small">${esc(t.level)}</div></td><td>${esc(t.position)}</td><td>${esc(t.department)}</td>
      <td><span class="badge ${t.done >= j.minEvaluators ? 'b-ok' : t.done ? 'b-warn' : 'b-mut'}">${t.done}/${t.assigned}</span></td><td>${num(t.overall)}</td>
      <td class="row gap8">${t.done ? `<a class="btn sm ghost" href="#/admin/360/${t.id}">Lihat</a><button class="btn sm" data-dl="pdf" data-tid="${t.id}">⬇ PDF</button>` : '<span class="muted small">Belum ada penilaian</span>'}</td></tr>`).join('')}</table></div>`
    : `<div class="card center"><p class="muted">Belum ada atasan yang dinilai di periode ini. Atur di <a href="#/admin/assignments">Penugasan 360°</a>.</p></div>`}`;
}
async function ad360Detail(tid) {
  const m = await adminShell('360', false);
  const raw = await api('report360', { periodId: S.periodId, targetId: tid });
  const j = { minEvaluators: raw.minEvaluators };
  const r = buildReport(raw);
  const li = (arr) => `<ul>${arr.map((x) => `<li>${x.title ? `<b>${esc(x.title)}</b> – ` : ''}${esc(x.desc || x)}</li>`).join('')}</ul>`;
  m.innerHTML = `<a href="#/admin/360" class="small">← Daftar laporan</a>
  <div class="row"><div class="grow"><h1>${esc(r.target.name)}</h1><p class="muted">${esc(r.target.position)} · ${esc(r.target.periodName)} · ${r.n} evaluator (${r.relations.map((x) => `${esc(x.relation)}: ${x.n}`).join(', ')})</p></div>
  <button class="btn" data-dl="pdf" data-tid="${tid}">⬇ Download PDF</button></div>
  ${r.n < j.minEvaluators ? `<div class="card" style="background:var(--warn-l);border-color:#fcd34d;margin-bottom:12px">⚠ Evaluator baru ${r.n} (minimal disarankan ${j.minEvaluators}). Interpretasi masih bisa berubah dan anonimitas penilai kurang terjaga.</div>` : ''}
  <div class="card rep">
    <div class="row"><div class="kpi grow"><div class="l">Skor keseluruhan</div><div class="v">${num(r.overall)}</div>${statusBadge(r.overallStatus)}</div>
    <div class="kpi grow"><div class="l">Leadership Style</div><div style="font-weight:700;font-size:16px;margin-top:6px">${esc(r.dna.style)}</div></div>
    <div class="kpi grow"><div class="l">Potential</div><div style="font-weight:700;font-size:16px;margin-top:6px">${esc(r.dna.potential)}</div></div></div>
    <h3>1. Executive Summary</h3><p>${esc(r.summary)}</p>
    <h3>2. Leadership Dashboard</h3><div class="grid g2"><div class="tw"><table class="t"><tr><th>Dimensi</th><th>Skor</th><th>Status</th><th>Kekuatan</th><th>Fokus Pengembangan</th></tr>
      ${r.dims.map((d) => `<tr><td><b>${esc(d.name)}</b></td><td>${num(d.avg)}</td><td class="${stClass(d.status)}">${esc(d.status)}</td><td>${esc(d.strength)}</td><td>${esc(d.focus)}</td></tr>`).join('')}</table></div>
      <div><canvas id="radar" height="260"></canvas></div></div>
    <h3>3. Executive Highlights</h3>${li(r.highlights)}
    <h3>4. Leadership DNA</h3><p><b>Leadership Style: ${esc(r.dna.style)}</b><br>${esc(r.dna.styleDesc)}</p>
      <p><b>Leadership Strengths: ${esc(r.dna.strengthsTitle)}</b></p>${li(r.dna.strengths)}
      <p><b>Leadership Blind Spot</b></p>${li(r.dna.blindSpots)}
      <p><b>Leadership Risk</b> – apabila area pengembangan tidak diperkuat:</p>${li(r.dna.risks)}
      <p><b>Potential: ${esc(r.dna.potential)}</b><br>${esc(r.dna.potentialDesc)}</p>
    <h3>5. Voice of Evaluators</h3><div class="tw"><table class="t"><tr><th>Tema Positif</th><th>Tema Pengembangan</th></tr>
      ${Array.from({ length: Math.max(r.voice.positive.length, r.voice.development.length) }, (_, i) => `<tr><td>${esc(r.voice.positive[i] || '')}</td><td>${esc(r.voice.development[i] || '')}</td></tr>`).join('')}</table></div>
    <h3>6. Leadership Development Plan (90 Hari)</h3><div class="tw"><table class="t"><tr><th>Target</th><th>Aksi</th><th>Indikator</th><th>Waktu</th></tr>
      ${r.plan.map((p) => `<tr><td><b>${esc(p.target)}</b><div class="muted small">${esc(p.dimension)}</div></td><td>${esc(p.aksi)}</td><td>${esc(p.indikator)}</td><td>${esc(p.waktu)}</td></tr>`).join('')}</table></div>
    <h3>7. Saran & Masukan Evaluator (anonim)</h3>
      <p><b>Kekuatan:</b></p>${r.comments.strengths.length ? li(r.comments.strengths) : '<p class="muted">-</p>'}
      <p><b>Perlu ditingkatkan:</b></p>${r.comments.improvements.length ? li(r.comments.improvements) : '<p class="muted">-</p>'}
      <p><b>Saran & harapan:</b></p>${r.comments.suggestions.length ? li(r.comments.suggestions) : '<p class="muted">-</p>'}
  </div>`;
  killCharts();
  S.charts.push(new Chart(document.getElementById('radar'), { type: 'radar', data: { labels: r.dims.map((d) => d.name), datasets: [{ label: 'Skor', data: r.dims.map((d) => d.avg), backgroundColor: 'rgba(27,181,193,.2)', borderColor: '#1bb5c1' }] },
    options: { scales: { r: { min: 1, max: 5, ticks: { stepSize: 1 } } }, plugins: { legend: { display: false } } } }));
}

// ================= ADMIN: PERIODE =================
async function adPeriods() {
  const m = await adminShell('periods');
  const mods = S.modules;
  m.innerHTML = `<div class="row"><h1 class="grow">Periode Survei</h1><button class="btn" id="add">+ Periode Baru</button></div>
  <p class="muted">Satu periode = satu putaran survei (misal per semester). Saat periode dibuat, penugasan 360° (bawahan → atasan level ${'Supervisor'} ke atas) dibuat otomatis dari data atasan karyawan.</p>
  ${S.periods.length ? `<div class="tw"><table class="t"><tr><th>Nama</th><th>Tanggal</th><th>Modul</th><th>360°</th><th>Status</th><th>Aksi</th></tr>
  ${S.periods.map((p) => `<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.start || '-')} s/d ${esc(p.end || '-')}</td><td>${p.modules.map((x) => `<span class="badge b-info">${esc(x)}</span>`).join(' ')}</td>
    <td>${p.enable360 ? 'Ya' : 'Tidak'}</td><td>${p.status === 'open' ? '<span class="badge b-ok">Dibuka</span>' : '<span class="badge b-mut">Ditutup</span>'}</td>
    <td class="row gap8"><button class="btn sm ghost" data-edit="${p.id}">Ubah</button><button class="btn sm ghost" data-tog="${p.id}">${p.status === 'open' ? 'Tutup' : 'Buka lagi'}</button><button class="btn sm danger" data-del="${p.id}">Hapus</button></td></tr>`).join('')}</table></div>` : '<div class="card muted">Belum ada periode.</div>'}`;
  const form = (p = {}) => {
    const md = modal(`<h2>${p.id ? 'Ubah' : 'Buat'} Periode</h2><form id="pf"><label class="f">Nama periode</label><input name="name" value="${esc(p.name || '')}" placeholder="contoh: Semester 1 2027" required>
      <div class="row"><div class="grow"><label class="f">Mulai</label><input type="date" name="start" value="${esc(p.start || '')}"></div><div class="grow"><label class="f">Batas pengisian</label><input type="date" name="end" value="${esc(p.end || '')}"></div></div>
      <label class="f">Modul survei yang dipakai</label>${mods.map((x) => `<label class="row gap8" style="margin:4px 0"><input type="checkbox" name="mod" value="${x.id}" ${(p.modules || (x.active ? [x.id] : [])).includes(x.id) ? 'checked' : ''}> ${esc(x.name)} ${x.active ? '' : '<span class="badge b-mut">belum aktif</span>'}</label>`).join('')}
      <label class="row gap8" style="margin-top:10px"><input type="checkbox" name="e360" ${p.enable360 !== false ? 'checked' : ''}> Aktifkan Penilaian 360° (bawahan menilai atasan)</label>
      <div class="row" style="margin-top:16px"><button class="btn">Simpan</button><button type="button" class="btn ghost" id="cx">Batal</button></div></form>`);
    md.querySelector('#cx').onclick = () => md.remove();
    md.querySelector('#pf').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const body = { name: fd.get('name'), start: fd.get('start'), end: fd.get('end'), modules: fd.getAll('mod'), enable360: !!fd.get('e360') };
      try {
        const r = await api('savePeriod', { period: Object.assign({ id: p.id }, body) });
        S.periodId = r.period.id;
        md.remove(); toast('Periode tersimpan'); adPeriods();
      } catch (er) { toast(er.message, 1); }
    };
  };
  document.getElementById('add').onclick = () => form();
  m.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => form(S.periods.find((p) => p.id === b.dataset.edit))));
  m.querySelectorAll('[data-tog]').forEach((b) => (b.onclick = async () => {
    const p = S.periods.find((x) => x.id === b.dataset.tog);
    await api('savePeriod', { period: { id: p.id, status: p.status === 'open' ? 'closed' : 'open' } }); adPeriods();
  }));
  m.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    if (!confirm('Hapus periode ini?')) return;
    try { await api('deletePeriod', { id: b.dataset.del }); toast('Periode dihapus'); adPeriods(); } catch (er) { toast(er.message, 1); }
  }));
}

// ================= ADMIN: MODUL =================
async function adModules(mid) {
  const m = await adminShell('modules', false);
  const j = await api('listModules');
  const cur = j.modules.find((x) => x.id === mid) || j.modules[0];
  m.innerHTML = `<h1>Modul & Pertanyaan</h1><p class="muted">HR sudah berisi draft pertanyaan. GA & IT sudah disiapkan "wadahnya" – tinggal isi pertanyaan lalu aktifkan.</p>
  <div class="tabs">${j.modules.map((x) => `<a href="#/admin/modules/${x.id}" class="${x.id === cur.id ? 'on' : ''}">${esc(x.name)} ${x.active ? '✅' : '⏳'}</a>`).join('')}</div>
  <div class="card"><div class="grid g2"><div><label class="f">Nama modul</label><input id="mn" value="${esc(cur.name)}"></div><div><label class="f">Status</label>
  <label class="row gap8" style="margin-top:8px"><input type="checkbox" id="ma" ${cur.active ? 'checked' : ''}> Aktif (bisa dipakai di periode survei)</label></div></div>
  <label class="f">Deskripsi</label><input id="md" value="${esc(cur.description)}">
  <h3>Pertanyaan (${cur.questions.length})</h3><p class="muted small">Tipe "Skala 1–5" untuk penilaian kepuasan; "Isian" untuk saran/komentar. Pertanyaan yang sudah dijawab sebaiknya jangan diubah maknanya agar rekap tetap konsisten.</p>
  <div class="qedit muted small"><div>Kategori</div><div>Pertanyaan</div><div>Tipe</div><div></div></div><div id="ql"></div>
  <div class="row" style="margin-top:10px"><button class="btn ghost" id="addq">+ Tambah Pertanyaan</button><div class="grow"></div><button class="btn" id="saveq">Simpan Modul</button></div></div>`;
  let qs = cur.questions.map((q) => ({ ...q }));
  const draw = () => {
    document.getElementById('ql').innerHTML = qs.map((q, i) => `<div class="qedit"><input data-i="${i}" data-k="category" value="${esc(q.category)}" list="cats"><input data-i="${i}" data-k="text" value="${esc(q.text)}">
      <select data-i="${i}" data-k="type"><option value="likert" ${q.type === 'likert' ? 'selected' : ''}>Skala 1–5</option><option value="text" ${q.type === 'text' ? 'selected' : ''}>Isian</option></select>
      <button class="btn sm danger" data-rm="${i}" title="Hapus">✕</button></div>`).join('') + `<datalist id="cats">${[...new Set(qs.map((q) => q.category))].map((c) => `<option value="${esc(c)}">`).join('')}</datalist>`;
    document.querySelectorAll('#ql [data-k]').forEach((el) => (el.oninput = el.onchange = () => { qs[el.dataset.i][el.dataset.k] = el.value; }));
    document.querySelectorAll('#ql [data-rm]').forEach((b) => (b.onclick = () => { qs.splice(+b.dataset.rm, 1); draw(); }));
  };
  draw();
  document.getElementById('addq').onclick = () => { qs.push({ category: qs.length ? qs[qs.length - 1].category : 'Umum', text: '', type: 'likert' }); draw(); };
  document.getElementById('saveq').onclick = async () => {
    try {
      await api('saveModule', { module: { id: cur.id, name: document.getElementById('mn').value, description: document.getElementById('md').value, questions: qs, active: document.getElementById('ma').checked } });
      toast('Modul tersimpan'); adModules(cur.id);
    } catch (er) { toast(er.message, 1); }
  };
}

// ================= ADMIN: PENUGASAN 360 =================
async function adAssignments() {
  const m = await adminShell('assignments');
  if (!S.periodId) return noPeriod(m);
  const [j, u] = await Promise.all([api('listAssignments', { periodId: S.periodId }), api('listUsers')]);
  const users = u.users.filter((x) => x.active && x.role === 'user').sort((a, b) => a.name.localeCompare(b.name));
  const leaders = users.filter((x) => u.levels.indexOf(x.level) >= 1);
  m.innerHTML = `<div class="row"><div class="grow"><h1>Penugasan 360°</h1><p class="muted">Siapa menilai siapa. Otomatis: setiap karyawan menilai atasan langsungnya (level Supervisor ke atas). Bisa ditambah manual (misal rekan kerja).</p></div>
    <button class="btn ghost" id="gen">↻ Generate Otomatis</button><button class="btn" id="add">+ Tambah Manual</button></div>
    <input id="q" placeholder="Cari..." style="max-width:300px;margin-bottom:10px">
    <div class="tw"><table class="t" id="tb"></table></div>`;
  const draw = () => {
    const q = document.getElementById('q').value.toLowerCase();
    const rows = j.assignments.filter((a) => !q || [a.evaluator?.name, a.target?.name, a.relation].join(' ').toLowerCase().includes(q))
      .sort((a, b) => (a.target?.name || '').localeCompare(b.target?.name || ''));
    document.getElementById('tb').innerHTML = `<tr><th>Atasan yang dinilai</th><th>Penilai</th><th>Hubungan</th><th>Status</th><th></th></tr>` + rows.map((a) =>
      `<tr><td><b>${esc(a.target?.name)}</b><div class="muted small">${esc(a.target?.position)}</div></td><td>${esc(a.evaluator?.name)}<div class="muted small">${esc(a.evaluator?.department)}</div></td><td>${esc(a.relation)}${a.auto ? ' <span class="badge b-mut">auto</span>' : ''}</td>
      <td>${a.status === 'done' ? '<span class="badge b-ok">Sudah</span>' : '<span class="badge b-warn">Belum</span>'}</td><td>${a.status === 'done' ? '' : `<button class="btn sm danger" data-del="${a.id}">Hapus</button>`}</td></tr>`).join('');
    document.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => { await api('deleteAssignment', { id: b.dataset.del }); adAssignments(); }));
  };
  document.getElementById('q').oninput = draw;
  draw();
  document.getElementById('gen').onclick = async () => { const r = await api('generateAssignments', { periodId: S.periodId }); toast(`${r.added} penugasan baru ditambahkan`); adAssignments(); };
  document.getElementById('add').onclick = () => {
    const md = modal(`<h2>Tambah Penugasan</h2><form id="af"><label class="f">Atasan yang dinilai</label><select name="targetId" required>${leaders.map((x) => `<option value="${x.id}">${esc(x.name)} – ${esc(x.position)}</option>`).join('')}</select>
      <label class="f">Penilai</label><select name="evaluatorId" required>${users.map((x) => `<option value="${x.id}">${esc(x.name)} – ${esc(x.department)}</option>`).join('')}</select>
      <label class="f">Hubungan</label><select name="relation">${j.relations.map((r) => `<option>${esc(r)}</option>`).join('')}</select>
      <div class="row" style="margin-top:16px"><button class="btn">Simpan</button><button type="button" class="btn ghost" id="cx">Batal</button></div></form>`);
    md.querySelector('#cx').onclick = () => md.remove();
    md.querySelector('#af').onsubmit = async (e) => {
      e.preventDefault();
      try { await api('addAssignment', Object.assign({ periodId: S.periodId }, Object.fromEntries(new FormData(e.target)))); md.remove(); toast('Ditambahkan'); adAssignments(); } catch (er) { toast(er.message, 1); }
    };
  };
}

// ================= ADMIN: KARYAWAN =================
async function adUsers() {
  const m = await adminShell('users', false);
  const j = await api('listUsers');
  const byId = Object.fromEntries(j.users.map((x) => [x.id, x]));
  m.innerHTML = `<div class="row"><div class="grow"><h1>Data Karyawan</h1><p class="muted">Login karyawan pakai NIK, password awal = NIK.</p></div>
    <button class="btn ghost" data-dl="template">⬇ Template Excel</button><label class="btn ghost" style="cursor:pointer">⬆ Import Excel<input type="file" id="imp" accept=".xlsx" hidden></label><button class="btn" id="add">+ Tambah</button></div>
    <input id="q" placeholder="Cari nama / NIK / departemen..." style="max-width:320px;margin-bottom:10px"> <span class="muted small" id="cnt"></span>
    <div class="tw"><table class="t" id="tb"></table></div>`;
  const draw = () => {
    const q = document.getElementById('q').value.toLowerCase();
    const rows = j.users.filter((x) => !q || [x.name, x.nik, x.department, x.position].join(' ').toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
    document.getElementById('cnt').textContent = `${rows.length} akun`;
    document.getElementById('tb').innerHTML = `<tr><th>NIK</th><th>Nama</th><th>Departemen</th><th>Jabatan</th><th>Level</th><th>Atasan</th><th>Role</th><th>Status</th><th></th></tr>` +
      rows.map((x) => `<tr><td>${esc(x.nik)}</td><td><b>${esc(x.name)}</b></td><td>${esc(x.department)}</td><td>${esc(x.position)}</td><td>${esc(x.level)}</td><td>${esc(byId[x.managerId]?.name || '-')}</td>
      <td>${x.role === 'admin' ? '<span class="badge b-info">Admin</span>' : 'Karyawan'}</td><td>${x.active ? '<span class="badge b-ok">Aktif</span>' : '<span class="badge b-mut">Nonaktif</span>'}</td>
      <td class="row gap8"><button class="btn sm ghost" data-e="${x.id}">Ubah</button><button class="btn sm ghost" data-r="${x.id}">Reset PW</button><button class="btn sm danger" data-d="${x.id}">Hapus</button></td></tr>`).join('');
    m.querySelectorAll('[data-e]').forEach((b) => (b.onclick = () => form(byId[b.dataset.e])));
    m.querySelectorAll('[data-r]').forEach((b) => (b.onclick = async () => { if (!confirm('Reset password ke NIK?')) return; const r = await api('resetPassword', { id: b.dataset.r }); toast(r.message); }));
    m.querySelectorAll('[data-d]').forEach((b) => (b.onclick = async () => { if (!confirm('Hapus karyawan ini?')) return; try { await api('deleteUser', { id: b.dataset.d }); toast('Dihapus'); adUsers(); } catch (er) { toast(er.message, 1); } }));
  };
  const form = (x = {}) => {
    const md = modal(`<h2>${x.id ? 'Ubah' : 'Tambah'} Karyawan</h2><form id="uf"><div class="grid g2" style="gap:0 12px">
      <div><label class="f">NIK / Username</label><input name="nik" value="${esc(x.nik || '')}" required></div><div><label class="f">Nama lengkap</label><input name="name" value="${esc(x.name || '')}" required></div>
      <div><label class="f">Nama panggilan (untuk laporan)</label><input name="nickname" value="${esc(x.nickname || '')}"></div><div><label class="f">Email</label><input name="email" value="${esc(x.email || '')}"></div>
      <div><label class="f">Departemen</label><input name="department" value="${esc(x.department || '')}"></div><div><label class="f">Jabatan</label><input name="position" value="${esc(x.position || '')}"></div>
      <div><label class="f">Level</label><select name="level">${j.levels.map((l) => `<option ${x.level === l ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div><label class="f">Atasan langsung</label><select name="managerId"><option value="">- Tidak ada -</option>${j.users.filter((y) => y.id !== x.id && y.role === 'user').sort((a, b) => a.name.localeCompare(b.name)).map((y) => `<option value="${y.id}" ${x.managerId === y.id ? 'selected' : ''}>${esc(y.name)}</option>`).join('')}</select></div>
      <div><label class="f">Role</label><select name="role"><option value="user">Karyawan (pengisi survei)</option><option value="admin" ${x.role === 'admin' ? 'selected' : ''}>Admin</option></select></div>
      <div><label class="f">Status</label><select name="active"><option value="1">Aktif</option><option value="0" ${x.active === false ? 'selected' : ''}>Nonaktif</option></select></div></div>
      ${x.id ? '' : '<p class="muted small">Password awal = NIK.</p>'}
      <div class="row" style="margin-top:16px"><button class="btn">Simpan</button><button type="button" class="btn ghost" id="cx">Batal</button></div></form>`);
    md.querySelector('#cx').onclick = () => md.remove();
    md.querySelector('#uf').onsubmit = async (e) => {
      e.preventDefault();
      const b = Object.fromEntries(new FormData(e.target));
      b.active = b.active === '1';
      try { await api('saveUser', { user: Object.assign({ id: x.id }, b) }); md.remove(); toast('Tersimpan'); adUsers(); } catch (er) { toast(er.message, 1); }
    };
  };
  document.getElementById('add').onclick = () => form();
  document.getElementById('q').oninput = draw;
  document.getElementById('imp').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const rows = await readUserExcel(f);
      if (!rows.length) throw new Error('Tidak ada baris data. Gunakan template Excel.');
      busy(true, `Mengimpor ${rows.length} karyawan...`);
      const r = await api('importUsers', { rows });
      busy(false);
      modal(`<h2>Hasil Import</h2><p>✅ Baru: <b>${r.created}</b> · Diperbarui: <b>${r.updated}</b></p>${r.errors.length ? `<p><b>Catatan (${r.errors.length}):</b></p><ul class="small">${r.errors.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}<button class="btn" onclick="this.closest('.modal-bg').remove()">OK</button>`);
      adUsers();
    } catch (er) { busy(false); toast(er.message, 1); }
    e.target.value = '';
  };
  draw();
}

// ================= ADMIN: PENGATURAN =================
async function adSettings() {
  const m = await adminShell('settings', false);
  const j = await api('getSettings');
  const s = j.settings;
  m.innerHTML = `<h1>Pengaturan</h1><form class="card" id="sf" style="max-width:640px">
    <label class="f">Nama perusahaan (tampil di laporan)</label><input name="company" value="${esc(s.company)}">
    <div class="grid g2"><div><label class="f">Minimal evaluator per laporan 360°</label><input type="number" min="1" name="minEvaluators" value="${s.minEvaluators}"></div>
    <div><label class="f">Level minimal yang dinilai 360°</label><select name="minLevel360">${j.levels.slice(1).map((l) => `<option ${s.minLevel360 === l ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
    <h3>Batas Status Dimensi (skor rata-rata 1–5)</h3><p class="muted small">Skor ≥ batas → status tersebut. Dicek dari atas ke bawah.</p>
    ${s.thresholds.map((t, i) => `<div class="row" style="margin-bottom:6px"><input name="tl${i}" value="${esc(t.label)}" style="max-width:220px"><span>skor ≥</span><input name="tm${i}" type="number" step="0.01" value="${t.min}" style="max-width:110px"></div>`).join('')}
    <div style="margin-top:14px"><button class="btn">Simpan</button></div></form>`;
  document.getElementById('sf').onsubmit = async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    const thresholds = s.thresholds.map((_, i) => ({ label: fd['tl' + i], min: Number(fd['tm' + i]) }));
    try { await api('saveSettings', { settings: { company: fd.company, minEvaluators: fd.minEvaluators, minLevel360: fd.minLevel360, thresholds } }); toast('Pengaturan tersimpan'); S.company = fd.company; } catch (er) { toast(er.message, 1); }
  };
}

// ================= ROUTER =================
async function loadMe() {
  if (!S.token) { S.me = null; return; }
  try { const j = await api('me'); S.me = j.user; S.company = j.company; } catch { S.me = null; }
}
async function route() {
  killCharts();
  const h = location.hash.replace(/^#\/?/, '').split('/');
  if (!S.me) { $app.innerHTML = '<div class="center-page"><div class="spinner"></div></div>'; await loadMe(); }
  if (!S.me) return viewLogin();
  if (h[0] === 'login') return go(S.me.role === 'admin' ? '#/admin/dashboard' : '#/home');
  if (S.me.mustChange && h[0] !== 'password') return go('#/password');
  try {
    if (h[0] === 'password') return viewPassword();
    if (h[0] === 'survey') return await viewSurvey(h[1], h[2]);
    if (h[0] === '360') return await view360(h[1]);
    if (h[0] === 'admin' && S.me.role === 'admin') {
      const v = h[1] || 'dashboard';
      if (v === 'dashboard') return await adDashboard();
      if (v === 'status') return await adStatus();
      if (v === '360') return h[2] ? await ad360Detail(h[2]) : await ad360();
      if (v === 'periods') return await adPeriods();
      if (v === 'modules') return await adModules(h[2]);
      if (v === 'assignments') return await adAssignments();
      if (v === 'users') return await adUsers();
      if (v === 'settings') return await adSettings();
    }
    if (h[0] === 'home' || S.me.role !== 'admin') return await viewHome();
    return go('#/admin/dashboard');
  } catch (e) { toast(e.message, 1); }
}
window.addEventListener('hashchange', route);
route();

// ================= HELPER 360, EXCEL & PDF (diproses di browser) =================
function instrumentForForm() {
  const I = window.Instrument360;
  return { scale: I.SCALE, dimensions: I.DIMENSIONS.map(({ key, name, nameId }) => ({ key, name, nameId })), items: I.ITEMS.map(({ id, dim, text }) => ({ id, dim, text })), open: I.OPEN_QUESTIONS };
}
function buildReport(raw) {
  return Interpret360.interpret(raw.target, raw.responses || [], { thresholds: raw.thresholds });
}
const safeName = (s) => String(s).replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
function saveWb(sheets, filename) {
  const wb = XLSX.utils.book_new();
  sheets.forEach(([name, rows, widths]) => {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    if (widths) ws['!cols'] = widths.map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  });
  XLSX.writeFile(wb, safeName(filename));
}
async function readUserExcel(file) {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
  const key = (o, name) => { const k = Object.keys(o).find((x) => x.trim().toLowerCase() === name.toLowerCase()); return k ? String(o[k]).trim() : ''; };
  if (rows.length && (!Object.keys(rows[0]).some((k) => k.trim().toLowerCase() === 'nik') || !Object.keys(rows[0]).some((k) => k.trim().toLowerCase() === 'nama lengkap')))
    throw new Error('Kolom wajib "NIK" dan "Nama Lengkap" tidak ditemukan. Gunakan template.');
  return rows.map((o) => ({ nik: key(o, 'NIK'), name: key(o, 'Nama Lengkap'), nickname: key(o, 'Nama Panggilan'), email: key(o, 'Email'), department: key(o, 'Departemen'),
    position: key(o, 'Jabatan'), level: key(o, 'Level'), managerNik: key(o, 'NIK Atasan'), role: key(o, 'Role') })).filter((r) => r.nik);
}
const periodName = () => (S.periods.find((p) => p.id === S.periodId) || {}).name || '';
const DL = {
  async template() {
    saveWb([
      ['Karyawan', [['NIK', 'Nama Lengkap', 'Nama Panggilan', 'Email', 'Departemen', 'Jabatan', 'Level', 'NIK Atasan', 'Role'],
        ['1001', 'Contoh Nama Atasan', 'Contoh', '', 'Laboratorium', 'Supervisor Laboratorium', 'Supervisor', '', 'user'],
        ['1002', 'Contoh Nama Staf', 'Staf', '', 'Laboratorium', 'Analis', 'Staff', '1001', 'user']], [12, 28, 16, 24, 20, 26, 12, 12, 8]],
      ['Petunjuk', [['Level diisi salah satu: Staff, Supervisor, Manager, Direktur'], ['NIK Atasan = NIK atasan langsung (dipakai untuk penugasan 360° otomatis)'],
        ['Role: user (pengisi survei) atau admin'], ['Password awal = NIK, karyawan wajib ganti saat login pertama'], ['Jika NIK sudah ada, data karyawan akan diperbarui'],
        ['Format kolom NIK sebaiknya Text agar angka 0 di depan tidak hilang']], [90]],
    ], 'Template Import Karyawan.xlsx');
  },
  async status() {
    const j = await api('status', { periodId: S.periodId });
    saveWb([['Status Pengisian', [['NIK', 'Nama', 'Departemen', 'Jabatan', 'Level', 'Atasan', ...j.modules.map((m) => 'Survei ' + m.id), 'Penilaian 360 (selesai/total)', 'Belum menilai'],
      ...j.rows.map((r) => [r.nik, r.name, r.department, r.position, r.level, r.manager, ...j.modules.map((m) => (r.surveys[m.id] ? 'Sudah' : 'Belum')),
        r.e360.assigned ? `${r.e360.done}/${r.e360.assigned}` : '-', r.e360.pendingTargets.join(', ')])], [12, 26, 18, 22, 12, 22, 12, 14, 40]]],
    `Status Pengisian ${periodName()}.xlsx`);
  },
  async module(el) {
    const mid = el.dataset.mid;
    const [d, rs, mods] = await Promise.all([api('dashboard', { periodId: S.periodId }), api('moduleResponses', { periodId: S.periodId, moduleId: mid }), api('listModules')]);
    const st = d.modules.find((x) => x.id === mid);
    const m = mods.modules.find((x) => x.id === mid);
    saveWb([
      ['Ringkasan', [['Indikator', 'Nilai'], ['Periode', d.period.name], ['Modul', m.name], ['Jumlah karyawan (target)', st.eligible], ['Jumlah responden', st.filled],
        ['Partisipasi (%)', st.participation], ['Indeks kepuasan (1-5)', st.index], ['% jawaban puas (skor 4-5)', st.satisfied], [], ['Kategori', 'Rata-rata'],
        ...st.categories.map((c) => [c.category, c.avg])], [40, 22]],
      ['Per Pertanyaan', [['Kode', 'Kategori', 'Pertanyaan', 'Rata-rata', 'Jumlah Jawaban', 'Skor 1', 'Skor 2', 'Skor 3', 'Skor 4', 'Skor 5', '% Puas'],
        ...st.questions.map((q) => [q.id, q.category, q.text, q.avg, q.n, ...q.dist, q.satisfied])], [6, 26, 70, 10, 10, 7, 7, 7, 7, 7, 8]],
      ['Per Departemen', [['Departemen', 'Jumlah Karyawan', 'Sudah Mengisi', 'Rata-rata'], ...st.departments.map((x) => [x.department, x.eligible, x.filled, x.avg])], [30, 16, 14, 10]],
      ['Jawaban (Anonim)', [['No', 'Departemen', 'Level', 'Waktu Kirim', ...m.questions.map((q) => `${q.id}. ${q.text}`)],
        ...rs.responses.map((r, i) => [i + 1, r.department, r.level, new Date(r.submittedAt).toLocaleString('id-ID'), ...m.questions.map((q) => (r.answers || {})[q.id] ?? '')])]],
    ], `Hasil ${m.name} ${d.period.name}.xlsx`);
  },
  async r360() {
    const j = await api('all360', { periodId: S.periodId });
    const I = window.Instrument360;
    const rows = j.targets.map((t) => {
      const rep = Interpret360.interpret({ name: t.name, nickname: t.nickname, position: t.position, level: t.level }, t.responses, { thresholds: j.thresholds });
      return [t.nik, t.name, t.position, t.department, t.done, t.assigned, rep.overall, rep.n ? rep.overallStatus : '-', ...rep.dims.map((d) => d.avg), rep.n ? rep.dna.style : '-', rep.n ? rep.dna.potential : '-'];
    });
    saveWb([
      ['Rekap 360', [['NIK', 'Nama', 'Jabatan', 'Departemen', 'Evaluator Selesai', 'Total Evaluator', 'Skor Keseluruhan', 'Status', ...I.DIMENSIONS.map((d) => d.name), 'Leadership Style', 'Potential'], ...rows]],
      ['Instrumen', [['Kode', 'Dimensi', 'Pernyataan'], ...I.ITEMS.map((i) => [i.id, I.DIMENSIONS.find((d) => d.key === i.dim).name, i.text]), ...I.OPEN_QUESTIONS.map((o) => [o.id, 'Pertanyaan Terbuka', o.text])], [6, 24, 90]],
    ], `Rekap Penilaian 360 ${j.periodName}.xlsx`);
  },
  async pdf(el) {
    const raw = await api('report360', { periodId: S.periodId, targetId: el.dataset.tid });
    if (!raw.responses.length) throw new Error('Belum ada penilaian untuk karyawan ini');
    const rep = buildReport(raw);
    const doc = Pdf360.build(rep, { company: raw.company, minEvaluators: raw.minEvaluators });
    doc.save(safeName(`Executive 360 Leadership Report ${raw.target.name} ${raw.periodName}.pdf`));
  },
};
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-dl]');
  if (!el) return;
  e.preventDefault();
  busy(true, 'Menyiapkan file...');
  try { await DL[el.dataset.dl](el); toast('File berhasil dibuat'); } catch (er) { toast(er.message, 1); } finally { busy(false); }
});
