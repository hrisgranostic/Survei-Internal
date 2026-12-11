// Generator PDF "Executive 360 Leadership Report" (meniru tata letak laporan asli)
const PDFDocument = require('pdfkit');
const { fmt } = require('./interpret360');

const TEAL = '#1BB5C1';
const DARK = '#1F2937';
const HEAD_BG = '#D9F2F4';
const M = 50; // margin

function clean(s) {
  // Font standar PDF (WinAnsi) tidak punya beberapa simbol
  return String(s == null ? '' : s).replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
}

function build(rep, opts, stream) {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 60, bottom: 60, left: M, right: M }, bufferPages: true,
    info: { Title: `Executive 360 Leadership Report ${rep.target.name}`, Author: opts.company || '' } });
  doc.pipe(stream);
  const W = doc.page.width - M * 2;

  const ensure = (h) => { if (doc.y + h > doc.page.height - 60) doc.addPage(); };
  const h1 = (t) => {
    ensure(60);
    doc.moveDown(0.6).font('Helvetica-Bold').fontSize(17).fillColor(TEAL).text(clean(t), M, doc.y, { width: W });
    doc.moveDown(0.4).fillColor(DARK);
  };
  const para = (t, o = {}) => doc.font('Helvetica').fontSize(10).fillColor(DARK).text(clean(t), M, doc.y, { width: W, align: 'justify', lineGap: 2, ...o });
  const label = (k, v) => {
    ensure(30);
    doc.moveDown(0.5).font('Helvetica-Bold').fontSize(10).fillColor(DARK)
      .text(clean(k) + (v ? ' : ' + clean(v) : ''), M, doc.y, { width: W });
    doc.moveDown(0.2);
  };
  const bullets = (arr, boldTitle) => {
    for (const b of arr) {
      ensure(30);
      const y = doc.y;
      doc.font('Helvetica-Bold').fontSize(10).fillColor(DARK).text('•', M + 6, y);
      doc.y = y;
      if (boldTitle && b.title) {
        doc.font('Helvetica-Bold').text(clean(b.title) + ' ', M + 20, y, { width: W - 20, continued: true, lineGap: 2 })
          .font('Helvetica').text('– ' + clean(b.desc), { align: 'justify', lineGap: 2 });
      } else {
        doc.font('Helvetica').text(clean(typeof b === 'string' ? b : b.desc), M + 20, y, { width: W - 20, align: 'justify', lineGap: 2 });
      }
      doc.moveDown(0.15);
    }
  };
  const table = (cols, rows, o = {}) => {
    const pad = 4;
    const drawRow = (cells, isHead) => {
      doc.font(isHead ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);
      const hs = cells.map((c, i) => doc.heightOfString(clean(c), { width: cols[i].w - pad * 2 }));
      const h = Math.max(...hs) + pad * 2;
      if (doc.y + h > doc.page.height - 60) { doc.addPage(); if (!isHead) drawRow(cols.map((c) => c.t), true); }
      const y = doc.y;
      let x = M;
      cells.forEach((c, i) => {
        if (isHead) doc.rect(x, y, cols[i].w, h).fill(HEAD_BG);
        else if (o.colorCol === i && o.colorFn) { const col = o.colorFn(c); if (col) doc.rect(x, y, cols[i].w, h).fill(col); }
        doc.rect(x, y, cols[i].w, h).lineWidth(0.5).stroke('#9CA3AF');
        doc.fillColor(DARK).font(isHead ? 'Helvetica-Bold' : 'Helvetica').fontSize(9)
          .text(clean(c), x + pad, y + pad, { width: cols[i].w - pad * 2, align: isHead ? 'center' : (cols[i].a || 'left') });
        x += cols[i].w;
      });
      doc.y = y + h;
    };
    ensure(40);
    drawRow(cols.map((c) => c.t), true);
    rows.forEach((r) => drawRow(r, false));
    doc.x = M;
    doc.moveDown(0.5);
  };
  const statusColor = (s) => ({ 'Sangat Baik': '#D1FAE5', 'Baik': '#E0F2FE', 'Cukup': '#FEF9C3', 'Perlu Perhatian': '#FFEDD5', 'Prioritas': '#FEE2E2' }[s] || null);

  // ---------- COVER ----------
  doc.rect(M - 10, 50, W + 20, 190).fill(TEAL);
  doc.fillColor('white').font('Helvetica-Bold').fontSize(22).text('EXECUTIVE LEADERSHIP REPORT', M, 68, { width: W, align: 'center' });
  doc.fontSize(14).text('360° LEADERSHIP ASSESSMENT', { width: W, align: 'center' });
  doc.moveDown(1.2).fontSize(15).text(clean(rep.target.name).toUpperCase(), { width: W, align: 'center' });
  doc.fontSize(10).text(clean(rep.target.position || ''), { width: W, align: 'center' });
  doc.text(clean(opts.company || ''), { width: W, align: 'center' });
  doc.text(clean(rep.target.periodName || ''), { width: W, align: 'center' });
  doc.fontSize(8).text('CONFIDENTIAL', { width: W, align: 'center' });

  doc.fillColor(DARK).font('Helvetica').fontSize(10);
  doc.y = 280;
  table([{ t: 'Keterangan', w: 180 }, { t: 'Nilai', w: W - 180 }], [
    ['Jumlah evaluator', String(rep.n)],
    ['Komposisi evaluator', rep.relations.map((r) => `${r.relation}: ${r.n}`).join(', ') || '-'],
    ['Skor rata-rata keseluruhan', `${fmt(rep.overall)} dari 5 (${rep.overallStatus})`],
    ['Skala penilaian', '1 = Sangat Tidak Setuju/Tidak Pernah ... 5 = Sangat Setuju/Selalu'],
  ]);
  if (opts.minEvaluators && rep.n < opts.minEvaluators) {
    doc.moveDown(0.3).font('Helvetica-Oblique').fontSize(9).fillColor('#B91C1C')
      .text(`Catatan: jumlah evaluator (${rep.n}) kurang dari batas minimum ${opts.minEvaluators}. Interpretasi perlu dibaca dengan hati-hati.`, M, doc.y, { width: W });
  }

  // ---------- 1. Executive Summary ----------
  doc.addPage();
  h1('1. Executive Summary');
  para(rep.summary);

  // ---------- 2. Leadership Dashboard ----------
  h1('2. Leadership Dashboard');
  table([
    { t: 'Dimensi', w: 120 }, { t: 'Skor', w: 45, a: 'center' }, { t: 'Status', w: 90 },
    { t: 'Kekuatan', w: (W - 255) / 2 }, { t: 'Fokus Pengembangan', w: (W - 255) / 2 },
  ], rep.dims.map((d) => [d.name, fmt(d.avg), d.status, d.strength, d.focus]),
  { colorCol: 2, colorFn: statusColor });

  // grafik batang skor dimensi
  ensure(150);
  const cx = M + 130, cw = W - 170, top = doc.y + 4;
  doc.font('Helvetica').fontSize(8).fillColor('#6B7280');
  for (let s = 1; s <= 5; s++) {
    const x = cx + (cw * (s - 1)) / 4;
    doc.moveTo(x, top).lineTo(x, top + rep.dims.length * 20).lineWidth(0.3).stroke('#E5E7EB');
    doc.fillColor('#6B7280').text(String(s), x - 3, top + rep.dims.length * 20 + 2);
  }
  rep.dims.forEach((d, i) => {
    const y = top + i * 20 + 4;
    doc.fillColor(DARK).fontSize(8.5).text(d.name, M, y + 1, { width: 125 });
    if (d.avg != null) {
      const bw = (cw * (d.avg - 1)) / 4;
      doc.rect(cx, y, Math.max(bw, 1), 11).fill(TEAL);
      doc.fillColor(DARK).text(fmt(d.avg), cx + bw + 4, y + 1);
    }
  });
  doc.y = top + rep.dims.length * 20 + 18;
  doc.x = M;

  // ---------- 3. Executive Highlights ----------
  h1('3. Executive Highlights');
  bullets(rep.highlights);

  // ---------- 4. Leadership DNA ----------
  h1('4. Leadership DNA');
  label('Leadership Style', rep.dna.style);
  para(rep.dna.styleDesc);
  label('Leadership Strengths', rep.dna.strengthsTitle);
  bullets(rep.dna.strengths, true);
  label('Leadership Blind Spot', '');
  bullets(rep.dna.blindSpots, true);
  label('Leadership Risk', '');
  para('Apabila area pengembangan tersebut tidak diperkuat, organisasi berpotensi menghadapi beberapa risiko berikut:');
  doc.moveDown(0.2);
  bullets(rep.dna.risks, true);
  label('Potential', rep.dna.potential);
  para(rep.dna.potentialDesc);

  // ---------- 5. Voice of Evaluators ----------
  h1('5. Voice of Evaluators');
  const vr = Math.max(rep.voice.positive.length, rep.voice.development.length);
  const rows = [];
  for (let i = 0; i < vr; i++) rows.push([rep.voice.positive[i] || '', rep.voice.development[i] || '']);
  table([{ t: 'Tema Positif', w: W / 2 }, { t: 'Tema Pengembangan', w: W / 2 }], rows);

  // ---------- 6. Development Plan ----------
  h1('6. Leadership Development Plan (90 Hari)');
  table([{ t: 'Target', w: 110 }, { t: 'Aksi', w: (W - 180) / 2 }, { t: 'Indikator', w: (W - 180) / 2 }, { t: 'Waktu', w: 70, a: 'center' }],
    rep.plan.map((p) => [p.target, p.aksi, p.indikator, p.waktu]));

  // ---------- 7. Saran & Masukan ----------
  h1('7. Saran & Masukan Evaluator');
  para('Dikutip apa adanya (verbatim) dan anonim dari jawaban pertanyaan terbuka.', { align: 'left' });
  const sub = (t, arr) => {
    ensure(40);
    doc.moveDown(0.4).font('Helvetica-Bold').fontSize(10.5).fillColor(TEAL).text(t, M, doc.y);
    doc.moveDown(0.2);
    if (!arr.length) para('- Tidak ada komentar -');
    else bullets(arr);
  };
  sub('Kekuatan menurut evaluator', rep.comments.strengths);
  sub('Hal yang perlu ditingkatkan', rep.comments.improvements);
  sub('Saran & harapan', rep.comments.suggestions);

  // ---------- Lampiran skor per butir ----------
  h1('Lampiran: Skor per Butir Perilaku');
  const dn = Object.fromEntries(rep.dims.map((d) => [d.key, d.name]));
  table([{ t: 'Kode', w: 40, a: 'center' }, { t: 'Dimensi', w: 100 }, { t: 'Perilaku', w: W - 185 }, { t: 'Skor', w: 45, a: 'center' }],
    rep.items.map((i) => [i.id, dn[i.dim], i.text.replace(/^Atasan saya /, ''), fmt(i.avg)]));

  // footer
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const mb = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(7.5).fillColor('#9CA3AF')
      .text(`${clean(rep.target.name)} – 360° Leadership Assessment – CONFIDENTIAL`, M, doc.page.height - 40, { width: W / 1.5, lineBreak: false })
      .text(`Hal. ${i + 1}/${range.count}`, M, doc.page.height - 40, { width: W, align: 'right', lineBreak: false });
    doc.page.margins.bottom = mb;
  }
  doc.end();
}

module.exports = { build };
