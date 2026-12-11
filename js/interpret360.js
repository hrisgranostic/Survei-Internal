(function () {
// Mesin interpretasi otomatis Laporan 360°
const { DIMENSIONS, ITEMS, THEMES, STYLES } = (typeof module !== 'undefined') ? require('./instrument360') : window.Instrument360;

const DEFAULT_THRESHOLDS = [
  { min: 4.2, label: 'Sangat Baik' },
  { min: 3.6, label: 'Baik' },
  { min: 3.0, label: 'Cukup' },
  { min: 2.5, label: 'Perlu Perhatian' },
  { min: 0, label: 'Prioritas' },
];

// Frasa kata benda untuk kalimat naratif
const NOUN = {
  LD1: 'integritas', LD2: 'pemberian arah organisasi', LD3: 'keteladanan', LD4: 'ketegasan', LD5: 'akuntabilitas',
  COM1: 'kejelasan komunikasi', COM2: 'hubungan kerja yang positif', COM3: 'kolaborasi lintas fungsi', COM4: 'keterbukaan terhadap masukan', COM5: 'konsistensi meeting dan tindak lanjut',
  TM1: 'penetapan prioritas', TM2: 'delegasi', TM3: 'monitoring pekerjaan', TM4: 'komitmen terhadap target', TM5: 'fokus pada fungsi manajerial',
  PS1: 'kemampuan analitis', PS2: 'kecepatan mengambil keputusan', PS3: 'ketenangan di bawah tekanan', PS4: 'analisis akar masalah (RCA)', PS5: 'orientasi solusi dan mitigasi risiko',
  INO1: 'adaptasi terhadap perubahan', INO2: 'dorongan terhadap ide tim', INO3: 'perbaikan berkelanjutan (PDCA)', INO4: 'pemanfaatan digitalisasi', INO5: 'kemauan belajar',
  PD1: 'coaching dan mentoring', PD2: 'transfer knowledge', PD3: 'pemberian feedback dan apresiasi', PD4: 'kaderisasi', PD5: 'kepedulian terhadap tim',
};
const nn = (i) => NOUN[i.id] || lc(i.strength);
const r2 = (n) => Math.round(n * 100) / 100;
const fmt = (n) => (n == null ? '-' : n.toFixed(2).replace('.', ','));
const lc = (s) => s.charAt(0).toLowerCase() + s.slice(1);

function statusOf(score, thresholds) {
  if (score == null) return '-';
  const t = (thresholds && thresholds.length ? thresholds : DEFAULT_THRESHOLDS).slice().sort((a, b) => b.min - a.min);
  for (const x of t) if (score >= x.min) return x.label;
  return t[t.length - 1].label;
}

function joinId(arr) {
  const a = arr.filter(Boolean);
  if (a.length <= 1) return a.join('');
  return a.slice(0, -1).join(', ') + ', dan ' + a[a.length - 1];
}

function roleNoun(level) {
  const l = (level || '').toLowerCase();
  if (/direk|director|gm|general|manajer|manager|kepala/.test(l)) return 'Manager';
  if (/supervisor|spv|koordinator|leader/.test(l)) return 'Supervisor';
  return 'Leader';
}

function countThemes(texts, list) {
  const counts = [];
  for (const [label, re] of list) {
    const n = texts.filter((t) => re.test(t)).length;
    if (n > 0) counts.push({ label, n });
  }
  return counts.sort((a, b) => b.n - a.n);
}

function cleanTexts(arr) {
  const seen = new Set();
  const out = [];
  for (const t of arr) {
    const s = (t || '').toString().trim().replace(/\s+/g, ' ');
    if (s.length < 3 || /^[-.\s]*$|^(tidak ada|tdk ada|nihil|none|ga ada|gak ada|belum ada|-)$/i.test(s)) continue;
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

/**
 * @param {object} target {name, nickname, position, level, company, periodName}
 * @param {Array} responses [{relation, answers:{LD1:5,..., O1:'..', O2:'..', O3:'..'}}]
 */
function interpret(target, responses, opts = {}) {
  const thresholds = opts.thresholds || DEFAULT_THRESHOLDS;
  const nick = (target.nickname || (target.name || '').split(' ')[0] || 'Yang bersangkutan').trim();
  const n = responses.length;

  // ---- skor per butir
  const itemScores = ITEMS.map((it, idx) => {
    const vals = responses.map((r) => Number(r.answers[it.id])).filter((v) => v >= 1 && v <= 5);
    const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    return { ...it, idx, n: vals.length, avg: avg == null ? null : r2(avg) };
  });
  const scored = itemScores.filter((i) => i.avg != null);

  // ---- skor per dimensi
  const dims = DIMENSIONS.map((d, idx) => {
    const its = scored.filter((i) => i.dim === d.key);
    const avg = its.length ? r2(its.reduce((a, b) => a + b.avg, 0) / its.length) : null;
    const desc = its.slice().sort((a, b) => b.avg - a.avg || a.idx - b.idx);
    const asc = its.slice().sort((a, b) => a.avg - b.avg || a.idx - b.idx);
    const strengths = desc.length ? [desc[0]] : [];
    if (desc[1] && desc[0].avg - desc[1].avg <= 0.1) strengths.push(desc[1]);
    const focuses = asc.length ? [asc[0]] : [];
    if (asc[1] && asc[1].avg - asc[0].avg <= 0.15) focuses.push(asc[1]);
    return {
      ...d, idx, avg,
      status: statusOf(avg, thresholds),
      strength: strengths.map((s) => s.strength).join(', ') || '-',
      focus: focuses.map((s) => s.focus).join(' & ') || '-',
      items: its,
    };
  });
  const dimsScored = dims.filter((d) => d.avg != null);
  const overall = dimsScored.length ? r2(dimsScored.reduce((a, b) => a + b.avg, 0) / dimsScored.length) : null;
  const dimsDesc = dimsScored.slice().sort((a, b) => b.avg - a.avg || a.idx - b.idx);
  const topDim = dimsDesc[0];
  const lowDim = dimsDesc[dimsDesc.length - 1];

  const itemsDesc = scored.slice().sort((a, b) => b.avg - a.avg || a.idx - b.idx);
  const itemsAsc = scored.slice().sort((a, b) => a.avg - b.avg || a.idx - b.idx);
  const topItems = itemsDesc.slice(0, 5);
  const lowItems = itemsAsc.filter((i) => !topItems.includes(i)).slice(0, 5);

  // ---- Executive Summary
  const summary = n === 0 ? 'Belum ada data penilaian.' :
    `Hasil penilaian 360° dari ${n} evaluator menunjukkan kekuatan utama ${nick} terletak pada ${joinId(topItems.slice(0, 3).map(nn))}, dengan skor rata-rata keseluruhan ${fmt(overall)} dari 5 (${statusOf(overall, thresholds)}). ` +
    `Dimensi terkuat adalah ${topDim.name} (${fmt(topDim.avg)}), sedangkan ${lowDim.name} (${fmt(lowDim.avg)}) menjadi area yang paling membutuhkan perhatian. ` +
    `Tahap pengembangan berikutnya adalah memperkuat ${joinId(lowItems.slice(0, 4).map(nn))} agar peran kepemimpinan dapat dijalankan secara lebih efektif dan strategis.`;

  // ---- Executive Highlights
  const highlights = [
    ...topItems.slice(0, 3).map((i) => i.hPos),
    ...lowItems.slice(0, 2).map((i) => i.hNeg),
  ];

  // ---- Leadership DNA
  const styleKey = dimsDesc.length >= 2 ? [dimsDesc[0].key, dimsDesc[1].key].sort().join('+') : null;
  const style = (styleKey && STYLES[styleKey]) || 'Developing Leader';
  const styleDesc = n === 0 ? '' :
    `${nick} cenderung memimpin dengan pendekatan yang ${dimsDesc[0].adj} serta ${dimsDesc[1] ? dimsDesc[1].adj : ''}. ` +
    `Evaluator menilai ${nick} kuat dalam hal ${joinId(topItems.slice(0, 3).map(nn))}. ` +
    `Tahap pengembangan berikutnya adalah memperkuat ${lowDim.need} agar mampu membangun tim yang semakin mandiri dan berkinerja tinggi.`;

  const strengthsTitle = topItems.slice(0, 3).map((i) => i.strength).join(', ');
  const strengths = topItems.map((i) => ({ title: i.sEN, desc: i.sDesc, score: i.avg }));
  const blindSpots = lowItems.map((i) => ({ title: i.bEN, desc: i.bDesc, score: i.avg }));
  const risks = lowItems.map((i) => ({ title: i.bEN, desc: i.risk }));

  // ---- Potential
  const noun = roleNoun(target.level || target.position);
  let potential;
  if (overall == null) potential = '-';
  else if (overall >= 4.2) potential = `Top Talent – Ready for Bigger Role`;
  else if (overall >= 3.6) potential = `High Potential ${noun}`;
  else if (overall >= 3.0) potential = `High Growth Potential ${noun}`;
  else if (overall >= 2.5) potential = `Developing ${noun}`;
  else potential = `${noun} – Needs Intensive Development`;
  const la = itemScores.find((i) => i.id === 'INO5');
  const laText = la && la.avg != null && la.avg >= 3.6 ? ' Kemauan belajar (learning agility) yang baik menjadi modal penting untuk akselerasi pengembangan.' : '';
  const potentialDesc = n === 0 ? '' :
    `${nick} memiliki fondasi kepemimpinan berupa ${joinId(topItems.slice(0, 3).map(nn))}.${laText} ` +
    `Prioritas pengembangan berikutnya adalah memperkuat ${joinId(lowItems.slice(0, 4).map(nn))}. ` +
    (overall >= 3.6
      ? `Dengan pengembangan yang konsisten, ${nick} memiliki potensi tinggi untuk mengemban tanggung jawab kepemimpinan yang lebih besar.`
      : overall >= 3.0
        ? `Dengan pendampingan dan pengembangan yang terstruktur, ${nick} berpotensi berkembang menjadi pemimpin yang efektif.`
        : `Diperlukan program pendampingan intensif dan evaluasi berkala agar efektivitas kepemimpinan ${nick} meningkat.`);

  // ---- Voice of Evaluators
  const o1 = cleanTexts(responses.map((r) => r.answers.O1));
  const o2 = cleanTexts(responses.map((r) => r.answers.O2));
  const o3 = cleanTexts(responses.map((r) => r.answers.O3));
  const pos = countThemes(o1, THEMES.positive).map((x) => x.label);
  const dev = countThemes([...o2, ...o3], THEMES.development).map((x) => x.label);
  // isi kekurangan tema dari butir skor tertinggi/terendah, hindari tema yang mirip
  const key2 = (t) => t.toLowerCase().split(/\s+/)[0];
  const similar = (arr, t) => arr.some((x) => key2(x) === key2(t) || x.toLowerCase().includes(t.toLowerCase()) || t.toLowerCase().includes(x.toLowerCase()));
  for (const i of itemsDesc) { if (pos.length >= 5) break; if (!similar(pos, i.pos)) pos.push(i.pos); }
  for (const i of itemsAsc) { if (dev.length >= 5) break; if (!similar(dev, i.neg)) dev.push(i.neg); }
  const voice = { positive: pos.slice(0, 5), development: dev.slice(0, 5) };

  // ---- Development Plan 90 hari
  const plan = [];
  const seenT = new Set();
  for (const i of itemsAsc) {
    if (plan.length >= 4) break;
    if (seenT.has(i.plan.target)) continue;
    seenT.add(i.plan.target);
    plan.push({ ...i.plan, dimension: DIMENSIONS.find((d) => d.key === i.dim).name });
  }

  // ---- Komposisi evaluator
  const relMap = {};
  for (const r of responses) {
    const k = r.relation || 'Bawahan Langsung';
    relMap[k] = relMap[k] || { relation: k, n: 0, sum: 0, cnt: 0 };
    relMap[k].n++;
    for (const it of ITEMS) { const v = Number(r.answers[it.id]); if (v >= 1 && v <= 5) { relMap[k].sum += v; relMap[k].cnt++; } }
  }
  const relations = Object.values(relMap).map((x) => ({ relation: x.relation, n: x.n, avg: x.cnt ? r2(x.sum / x.cnt) : null }));

  return {
    target: { ...target, nickname: nick },
    n, overall, overallStatus: statusOf(overall, thresholds), relations,
    summary, dims, highlights,
    dna: { style, styleDesc, strengthsTitle, strengths, blindSpots, risks, potential, potentialDesc },
    voice, plan,
    comments: { strengths: o1, improvements: o2, suggestions: o3 },
    items: itemScores.map(({ id, dim, text, avg, n: cnt }) => ({ id, dim, text, avg, n: cnt })),
  };
}

const Interpret360 = { interpret, statusOf, DEFAULT_THRESHOLDS, fmt };
if (typeof module !== 'undefined') module.exports = Interpret360; else window.Interpret360 = Interpret360;
})();
