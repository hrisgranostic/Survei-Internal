// Pembuat PDF "Executive 360 Leadership Report" di browser (jsPDF + autoTable)
(function () {
  const TEAL = [27, 181, 193];
  const DARK = [31, 41, 55];
  const HEAD = [217, 242, 244];
  const STATUS_BG = { 'Sangat Baik': [209, 250, 229], 'Baik': [224, 242, 254], 'Cukup': [254, 249, 195], 'Perlu Perhatian': [255, 237, 213], 'Prioritas': [254, 226, 226] };
  const fmt = (n) => (n == null ? '-' : Number(n).toFixed(2).replace('.', ','));
  const clean = (s) => String(s == null ? '' : s).replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x00-\xFF–—•°…]/g, '');

  function build(rep, opts) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight();
    const M = 50, W = PW - M * 2, TOP = 60, BOTTOM = PH - 60;
    let y = TOP;
    const lh = (fs) => fs * 1.35;
    const font = (style, size, color) => { doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(...(color || DARK)); };
    const ensure = (h) => { if (y + h > BOTTOM) { doc.addPage(); y = TOP; } };

    const h1 = (t) => {
      ensure(110);
      y += 22;
      font('bold', 16, TEAL);
      doc.text(clean(t), M, y);
      y += 14;
    };
    const para = (t, size = 10, style = 'normal', indent = 0) => {
      font(style, size);
      const lines = doc.splitTextToSize(clean(t), W - indent);
      lines.forEach((ln) => { ensure(lh(size)); doc.text(ln, M + indent, y + size); y += lh(size); });
    };
    const label = (k, v) => {
      ensure(30);
      y += 8;
      para(k + (v ? ' : ' + v : ''), 10, 'bold');
      y += 2;
    };
    // bullet dengan judul tebal + deskripsi
    const bullet = (title, desc) => {
      const size = 10, x0 = M + 20, w = W - 20;
      const words = clean(desc).split(/\s+/).filter(Boolean);
      font('bold', size);
      const tTxt = title ? clean(title) + ' – ' : '';
      const tw = title ? doc.getTextWidth(tTxt) : 0;
      font('normal', size);
      const lines = [];
      let cur = '', avail = w - tw - 2;
      words.forEach((wd) => {
        const test = cur ? cur + ' ' + wd : wd;
        if (doc.getTextWidth(test) > avail && cur) { lines.push(cur); cur = wd; avail = w; } else cur = test;
      });
      if (cur || !lines.length) lines.push(cur);
      ensure(lh(size) * Math.min(lines.length, 2));
      font('bold', size);
      doc.text('•', M + 6, y + size);
      lines.forEach((ln, i) => {
        ensure(lh(size));
        if (i === 0 && title) {
          font('bold', size); doc.text(tTxt, x0, y + size);
          font('normal', size); doc.text(ln, x0 + tw + 2, y + size);
        } else { font('normal', size); doc.text(ln, x0, y + size); }
        y += lh(size);
      });
      y += 2;
    };
    const table = (head, body, o = {}) => {
      ensure(40);
      doc.autoTable(Object.assign({
        startY: y, head: [head.map(clean)], body: body.map((r) => r.map(clean)), margin: { left: M, right: M, top: TOP, bottom: 60 }, theme: 'grid',
        styles: { font: 'helvetica', fontSize: 9, textColor: DARK, lineColor: [156, 163, 175], lineWidth: 0.5, cellPadding: 4, overflow: 'linebreak' },
        headStyles: { fillColor: HEAD, textColor: DARK, fontStyle: 'bold', halign: 'center' },
      }, o));
      y = doc.lastAutoTable.finalY + 10;
    };

    // ---------- SAMPUL ----------
    doc.setFillColor(...TEAL);
    doc.rect(M - 10, 50, W + 20, 190, 'F');
    font('bold', 22, [255, 255, 255]);
    doc.text('EXECUTIVE LEADERSHIP REPORT', PW / 2, 88, { align: 'center' });
    font('bold', 14, [255, 255, 255]);
    doc.text('360° LEADERSHIP ASSESSMENT', PW / 2, 110, { align: 'center' });
    font('bold', 15, [255, 255, 255]);
    doc.text(clean(rep.target.name).toUpperCase(), PW / 2, 145, { align: 'center' });
    font('bold', 10, [255, 255, 255]);
    doc.text(clean(rep.target.position || ''), PW / 2, 163, { align: 'center' });
    doc.text(clean(opts.company || ''), PW / 2, 177, { align: 'center' });
    doc.text(clean(rep.target.periodName || ''), PW / 2, 191, { align: 'center' });
    font('bold', 8, [255, 255, 255]);
    doc.text('CONFIDENTIAL', PW / 2, 205, { align: 'center' });
    y = 280;
    table(['Keterangan', 'Nilai'], [
      ['Jumlah evaluator', String(rep.n)],
      ['Komposisi evaluator', rep.relations.map((r) => `${r.relation}: ${r.n}`).join(', ') || '-'],
      ['Skor rata-rata keseluruhan', `${fmt(rep.overall)} dari 5 (${rep.overallStatus})`],
      ['Skala penilaian', '1 = Sangat Tidak Setuju/Tidak Pernah ... 5 = Sangat Setuju/Selalu'],
    ], { columnStyles: { 0: { cellWidth: 180 } } });
    if (opts.minEvaluators && rep.n < opts.minEvaluators) {
      font('italic', 9, [185, 28, 28]);
      const ls = doc.splitTextToSize(`Catatan: jumlah evaluator (${rep.n}) kurang dari batas minimum ${opts.minEvaluators}. Interpretasi perlu dibaca dengan hati-hati.`, W);
      doc.text(ls, M, y + 6);
    }

    // ---------- 1. Executive Summary ----------
    doc.addPage(); y = TOP - 14;
    h1('1. Executive Summary');
    para(rep.summary);

    // ---------- 2. Leadership Dashboard ----------
    h1('2. Leadership Dashboard');
    table(['Dimensi', 'Skor', 'Status', 'Kekuatan', 'Fokus Pengembangan'], rep.dims.map((d) => [d.name, fmt(d.avg), d.status, d.strength, d.focus]), {
      columnStyles: { 0: { cellWidth: 120 }, 1: { cellWidth: 45, halign: 'center' }, 2: { cellWidth: 90 } },
      didParseCell: (c) => { if (c.section === 'body' && c.column.index === 2 && STATUS_BG[c.cell.raw]) c.cell.styles.fillColor = STATUS_BG[c.cell.raw]; },
    });
    // grafik batang
    const rows = rep.dims.length, chartH = rows * 20 + 18;
    ensure(chartH + 10);
    const cx = M + 130, cw = W - 170, top = y + 4;
    font('normal', 8, [107, 114, 128]);
    doc.setDrawColor(229, 231, 235); doc.setLineWidth(0.3);
    for (let s = 1; s <= 5; s++) {
      const x = cx + (cw * (s - 1)) / 4;
      doc.line(x, top, x, top + rows * 20);
      doc.text(String(s), x - 2, top + rows * 20 + 10);
    }
    rep.dims.forEach((d, i) => {
      const yy = top + i * 20 + 4;
      font('normal', 8.5);
      doc.text(clean(d.name), M, yy + 8.5);
      if (d.avg != null) {
        const bw = Math.max((cw * (d.avg - 1)) / 4, 1);
        doc.setFillColor(...TEAL); doc.rect(cx, yy, bw, 11, 'F');
        doc.text(fmt(d.avg), cx + bw + 4, yy + 8.5);
      }
    });
    y = top + chartH;

    // ---------- 3. Executive Highlights ----------
    h1('3. Executive Highlights');
    rep.highlights.forEach((h) => bullet('', h));

    // ---------- 4. Leadership DNA ----------
    h1('4. Leadership DNA');
    label('Leadership Style', rep.dna.style);
    para(rep.dna.styleDesc);
    label('Leadership Strengths', rep.dna.strengthsTitle);
    rep.dna.strengths.forEach((b) => bullet(b.title, b.desc));
    label('Leadership Blind Spot', '');
    rep.dna.blindSpots.forEach((b) => bullet(b.title, b.desc));
    label('Leadership Risk', '');
    para('Apabila area pengembangan tersebut tidak diperkuat, organisasi berpotensi menghadapi beberapa risiko berikut:');
    y += 3;
    rep.dna.risks.forEach((b) => bullet(b.title, b.desc));
    label('Potential', rep.dna.potential);
    para(rep.dna.potentialDesc);

    // ---------- 5. Voice of Evaluators ----------
    h1('5. Voice of Evaluators');
    const vr = Math.max(rep.voice.positive.length, rep.voice.development.length);
    const vrows = [];
    for (let i = 0; i < vr; i++) vrows.push([rep.voice.positive[i] || '', rep.voice.development[i] || '']);
    table(['Tema Positif', 'Tema Pengembangan'], vrows, { columnStyles: { 0: { cellWidth: W / 2 }, 1: { cellWidth: W / 2 } } });

    // ---------- 6. Development Plan ----------
    h1('6. Leadership Development Plan (90 Hari)');
    table(['Target', 'Aksi', 'Indikator', 'Waktu'], rep.plan.map((p) => [p.target, p.aksi, p.indikator, p.waktu]),
      { columnStyles: { 0: { cellWidth: 110 }, 3: { cellWidth: 70, halign: 'center' } } });

    // ---------- 7. Saran ----------
    h1('7. Saran & Masukan Evaluator');
    para('Dikutip apa adanya (verbatim) dan anonim dari jawaban pertanyaan terbuka.', 9, 'italic');
    const sub = (t, arr) => {
      ensure(40);
      y += 8;
      font('bold', 10.5, TEAL);
      doc.text(t, M, y + 10.5);
      y += 16;
      if (!arr.length) para('- Tidak ada komentar -'); else arr.forEach((a) => bullet('', a));
    };
    sub('Kekuatan menurut evaluator', rep.comments.strengths);
    sub('Hal yang perlu ditingkatkan', rep.comments.improvements);
    sub('Saran & harapan', rep.comments.suggestions);

    // ---------- Lampiran ----------
    h1('Lampiran: Skor per Butir Perilaku');
    const dn = {};
    rep.dims.forEach((d) => { dn[d.key] = d.name; });
    table(['Kode', 'Dimensi', 'Perilaku', 'Skor'], rep.items.map((i) => [i.id, dn[i.dim], i.text.replace(/^Atasan saya /, ''), fmt(i.avg)]),
      { columnStyles: { 0: { cellWidth: 40, halign: 'center' }, 1: { cellWidth: 100 }, 3: { cellWidth: 45, halign: 'center' } } });

    // footer
    const total = doc.getNumberOfPages();
    for (let i = 1; i <= total; i++) {
      doc.setPage(i);
      font('normal', 7.5, [156, 163, 175]);
      doc.text(`${clean(rep.target.name)} – 360° Leadership Assessment – CONFIDENTIAL`, M, PH - 34);
      doc.text(`Hal. ${i}/${total}`, PW - M, PH - 34, { align: 'right' });
    }
    return doc;
  }

  window.Pdf360 = { build };
})();
