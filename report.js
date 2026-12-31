// 投籃報告：把一次練習畫成一張長圖，按一下就能存到照片或傳出去。
// 不用截圖也不連網路；球場圖沿用 charts.js 的 SVG，直接照網頁算好的樣式畫到畫布上
const Report = (() => {
  const W = 1080, PAD = 56, IN = W - 2 * PAD, SANS = '"Noto Sans TC",system-ui,"PingFang TC","Microsoft JhengHei",sans-serif', NUM = `"Barlow",${SANS}`;
  const css = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
  const box = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); };

  function paintSVG(c, svg, x, y, w) {
    const k = w / svg.viewBox.baseVal.width, V = svg.viewBox.baseVal, n = (e, a) => +e.getAttribute(a) || 0;
    c.save(); box(c, x, y, w, V.height * k, 18); c.clip(); c.translate(x, y); c.scale(k, k);
    const bg = getComputedStyle(svg).backgroundColor; c.fillStyle = bg; c.fillRect(0, 0, V.width, V.height);
    const walk = e => {
      const t = e.tagName; if (t === 'defs' || t === 'title') return;
      if (t === 'g') { const id = /#([\w-]+)/.exec(e.getAttribute('clip-path') || '')?.[1]; c.save(); if (id) c.clip(new Path2D(svg.querySelector(`#${id} path`).getAttribute('d'))); [...e.children].forEach(walk); c.restore(); return; }
      const s = getComputedStyle(e), o = +s.opacity;
      if (t === 'text') { c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; c.textAlign = { middle: 'center', end: 'right' }[s.textAnchor] || 'left'; c.fillStyle = s.fill; c.globalAlpha = o; c.fillText(e.textContent, n(e, 'x'), n(e, 'y')); return; }
      let p; if (t === 'path') p = new Path2D(e.getAttribute('d')); else if (t === 'polygon') p = new Path2D(`M${e.getAttribute('points')}Z`); else { p = new Path2D(); if (t === 'circle') p.arc(n(e, 'cx'), n(e, 'cy'), n(e, 'r'), 0, 7); else if (t === 'rect') p.rect(n(e, 'x'), n(e, 'y'), n(e, 'width'), n(e, 'height')); }
      if (s.fill !== 'none') { c.globalAlpha = o * s.fillOpacity; c.fillStyle = s.fill; c.fill(p); }
      if (s.stroke !== 'none') { c.globalAlpha = o * s.strokeOpacity; c.strokeStyle = s.stroke; c.lineWidth = parseFloat(s.strokeWidth); c.lineCap = s.strokeLinecap; c.lineJoin = s.strokeLinejoin; c.setLineDash(s.strokeDasharray === 'none' ? [] : s.strokeDasharray.split(/[ ,]+/).map(parseFloat)); c.stroke(p); c.setLineDash([]); }
    };
    [...svg.children].forEach(walk); c.restore();
  }

  // 先排版（記下每一筆要畫什麼、總高度），再一次畫出來
  function layout(d, host) {
    const ink = css('--ink'), mut = css('--mut'), card = css('--card'), line = css('--line'), ops = [], words = [], m = document.createElement('canvas').getContext('2d'); let y = PAD;
    const sans = (z, w = 400) => `${w} ${z}px ${SANS}`, num = (z, w = 300) => `${w} ${z}px ${NUM}`;
    const text = (t, x, by, font, col = ink, al = 'left') => { words.push([font, String(t)]); ops.push(c => { c.font = font; c.fillStyle = col; c.textAlign = al; c.fillText(t, x, by); }); };
    const wide = (t, font) => { m.font = font; return m.measureText(t).width; };
    // 中文逐字換行、英文逐詞換行，標點不放行首
    const wrap = (t, font, w) => {
      const out = []; let l = ''; for (let q of String(t).match(/[\u3000-\u9fff\uff00-\uffef][，。、；：！？）」]*|[^\s\u3000-\u9fff\uff00-\uffef]+[，。、；：！？）」]*\s*|\s+/g) || []) {
        if (l && wide((l + q).trimEnd(), font) > w) { out.push(l.trimEnd()); l = ''; }
        while (wide(q.trimEnd(), font) > w) { let i = q.length - 1; while (i > 1 && wide(q.slice(0, i), font) > w) i--; out.push(q.slice(0, i)); q = q.slice(i); }
        l += q;
      } if (l.trim()) out.push(l.trimEnd()); return out;
    };
    const para = (t, x, w, z, { weight = 400, col = ink, lead = 1.45 } = {}) => { const f = sans(z, weight); for (const l of wrap(t, f, w)) { text(l, x, y + z * 1.05, f, col); y += z * lead; } };
    const head = t => { y += 56; para(t, PAD, IN, 38, { weight: 700 }); y += 14; };
    const cols = (a, z) => { const w = IN / a.length; a.forEach(([v, t], i) => { const x = PAD + w * (i + .5); text(v, x, y + z * .78, num(z), ink, 'center'); text(t, x, y + z * .78 + 50, sans(30), mut, 'center'); if (i) { const yy = y; ops.push(c => { c.fillStyle = line; c.fillRect(PAD + w * i, yy, 2, z * .78 + 56); }); } }); y += z * .78 + 62; };
    const svg = (html, x, w, z) => { const e = document.createElement('div'); e.innerHTML = html; host.append(e); if (z) e.querySelectorAll('text:not(.n)').forEach(t => t.style.fontSize = z + 'px'); const q = e.firstElementChild, V = q.viewBox.baseVal, yy = y; ops.push(c => paintSVG(c, q, x, yy, w)); q.querySelectorAll('text').forEach(t => { const s = getComputedStyle(t); words.push([`${s.fontWeight} ${s.fontSize} ${s.fontFamily}`, t.textContent]); }); y += V.height * w / V.width; };
    const rows = (t, a) => { head(t); for (const r of a) { const y0 = y; y += 16; para(r.name, PAD, IN - 230, 34, { weight: 700 }); if (r.fact) para(r.fact, PAD, IN - 230, 28, { col: mut }); y = Math.max(y, y0 + 108); text(pct(r.m, r.n), W - PAD, y0 + 62, num(60), ink, 'right'); text(`${r.m}/${r.n}`, W - PAD, y0 + 100, sans(28), mut, 'right'); y += 16; const yy = y; ops.push(c => { c.fillStyle = line; c.fillRect(PAD, yy, IN, 2); }); } };
    // 卡片的底要先畫，高度等內容排完才知道
    const inCard = f => { const y0 = y, at = ops.length; y += 32; f(); y += 32; const h = y - y0; ops.splice(at, 0, c => { c.fillStyle = card; box(c, PAD, y0, IN, h, 32); c.fill(); }); };
    const key = a => { let x = PAD + 32; y += 20; for (const [t, col, kind] of a) { const yy = y, xx = x; ops.push(c => { c.fillStyle = c.strokeStyle = col; if (kind === 'x') { c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(xx + 3, yy + 10); c.lineTo(xx + 21, yy + 28); c.moveTo(xx + 21, yy + 10); c.lineTo(xx + 3, yy + 28); c.stroke(); } else { box(c, xx, yy + 7, 24, 24, kind === 'o' ? 12 : 6); c.fill(); } }); text(t, x + 36, y + 30, sans(28), mut); x += 36 + wide(t, sans(28)) + 40; } y += 38; };
    const chart = (t, html, k) => { y += 28; inCard(() => { para(t, PAD + 32, IN - 64, 36, { weight: 700 }); y += 14; svg(html, PAD + 32, IN - 64); key(k); }); };

    text('hothand', PAD, y + 50, 'italic 800 64px "Barlow",sans-serif'); text(d.date, W - PAD, y + 46, sans(30), mut, 'right'); y += 104;
    para(d.title, PAD, IN, 64, { weight: 700, lead: 1.25 }); y += 6; para(d.sub, PAD, IN, 32, { col: mut }); y += 40;
    if (d.stats) cols(d.stats, 150);
    if (d.crew) rows(_('Everyone', '每個人的成績'), d.crew);
    if (d.maps) {
      y += 12;
      chart(_('Shot map', '投籃點'), d.maps[0], [[_('Make', '命中'), '#ff6b30', 'o'], [_('Miss', '沒進'), '#cdd5e0', 'x']]);
      chart(_('Heat zones', '熱區'), d.maps[1], [[_('Hot', '手感熱'), css('--hot')], [_('Average', '普通'), css('--avg')], [_('Cold', '待加強'), css('--cold')]]);
      y += 44; cols(d.split, 88);
    }
    if (d.run) { head(_('Movement map', '跑動圖')); inCard(() => { svg(d.run.svg, PAD + 32, IN - 64); key([[_('Make', '命中'), '#ff6b30'], [_('Miss', '沒進'), '#cdd5e0']]); y += 16; para(d.run.line, PAD + 32, IN - 64, 34, { weight: 700 }); y += 8; para(d.run.note, PAD + 32, IN - 64, 26, { col: mut }); }); }
    if (d.aim) { head(_('Where the ball reached the rim', '球落在框的哪裡')); inCard(() => { svg(d.aim.svg, PAD + 132, IN - 264); key([[_('Make', '命中'), '#ff6b30', 'o'], [_('Miss, hollow', '沒進（空心）'), '#e6ebf1', 'o']]); y += 16; if (d.aim.line) { para(d.aim.line, PAD + 32, IN - 64, 34, { weight: 700 }); y += 8; } for (const t of d.aim.notes) para(t, PAD + 32, IN - 64, 26, { col: mut }); }); }
    if (d.roll) { head(_('Accuracy trend', '命中率走勢')); inCard(() => { svg(d.roll.svg, PAD + 32, IN - 64); y += 10; para(_(`Each point is the last ${d.roll.k} shots.`, `每點為最近 ${d.roll.k} 球。`), PAD + 32, IN - 64, 28, { col: mut }); }); }
    if (d.why) { head(_('Why shots missed', '沒進的原因')); inCard(() => { const y0 = y, x = PAD + 32, w = 430; svg(d.why.svg, x, w, 24); const y1 = y; y = y0 + 16; para(d.why.line, x + w + 40, IN - 64 - w - 40, 34, { weight: 700 }); y += 12; for (const t of d.why.tips) para(t, x + w + 40, IN - 64 - w - 40, 30); y += 12; para(d.why.known, x + w + 40, IN - 64 - w - 40, 28, { col: mut }); y = Math.max(y, y1); }); }
    if (d.drib) { head(_('Dribbles', '運球')); cols(d.drib, 88); }
    if (d.moves.length) rows(_('Moves', '動作'), d.moves);
    if (d.form.length) {
      head(_('Shooting form, average', '投籃姿勢（平均）')); const g = 20, w = (IN - 2 * g) / 3, H = 168;
      d.form.forEach(([t, v, u], i) => { const x = PAD + i % 3 * (w + g), yy = y + Math.floor(i / 3) * (H + g); ops.push(c => { c.fillStyle = card; box(c, x, yy, w, H, 26); c.fill(); }); text(t, x + 26, yy + 50, sans(28), mut); text(v, x + 26, yy + 132, num(76)); text(u, x + (u === '°' ? 28 : 34) + wide(v, num(76)), yy + 132, u === '°' ? num(76) : sans(30)); });
      const r = Math.ceil(d.form.length / 3); y += r * H + (r - 1) * g;
    }
    if (d.arcs) { y += 28; chart(_('Ball paths', '投籃軌跡'), d.arcs, [[_('Make, solid', '命中（實線）'), '#ff2b2b'], [_('Miss, dashed', '沒進（虛線）'), '#ff9a9a']]); }
    if (d.notes.length) { y += 40; for (const t of d.notes) { para(t, PAD, IN, 28, { col: mut }); y += 8; } }
    return { ops, words, H: Math.ceil(y + PAD) };
  }

  async function make(d) {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-9999px;top:0;width:656px;visibility:hidden'; host.setAttribute('aria-hidden', 'true'); document.body.append(host);
    try {
      // 字型沒載好就畫，會變成系統字；離線時等 3 秒就用系統字
      const by = {}; for (const [f, t] of layout(d, host).words) by[f] = (by[f] || '') + t;
      if (document.fonts) await Promise.race([Promise.allSettled(Object.entries(by).map(([f, t]) => document.fonts.load(f, [...new Set(t)].join('')))), new Promise(r => setTimeout(r, 3000))]);
      host.textContent = ''; const { ops, H } = layout(d, host), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const c = cv.getContext('2d'); c.fillStyle = css('--bg'); c.fillRect(0, 0, W, H); for (const f of ops) { c.save(); f(c); c.restore(); }
      const b = await new Promise(r => cv.toBlob(r, 'image/png')); cv.width = cv.height = 0; if (!b) throw new Error('canvas');
      const p = n => String(n).padStart(2, '0'), t = new Date(d.start); return new File([b], `hothand-report-${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}-${p(t.getHours())}${p(t.getMinutes())}.png`, { type: 'image/png' });
    } finally { host.remove(); }
  }

  async function send(f) {
    if (self.claude?.use) { const q = await claude.use('downloads'); if (!q) return toast(_('Saving files isn’t available here. Open the page in a browser and try again.', '這裡不能儲存檔案，請用瀏覽器開啟後再試。')); return q.save({ filename: f.name, data: f }).catch(e => console.warn('save', e?.code || e)); }
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) {
      try { return await navigator.share({ files: [f] }); }
      catch (e) { if (e.name === 'AbortError' || e.name === 'InvalidStateError') return; if (e.name === 'NotAllowedError') return toast(_('Your report is ready. Tap the button again.', '報告做好了，請再按一次。')); }
    }
    const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); toast(_('Report saved to your downloads.', '報告已存到下載項目。'));
  }

  // 頁面一打開就先把圖做好：iPhone 的分享選單一定要緊接著點擊才叫得出來
  function button(b, d) {
    let job; const go = () => job ||= make(d).catch(e => { job = null; throw e; });
    setTimeout(() => b.isConnected && go().catch(e => console.warn('report', e)), 400);
    b.onclick = async () => { b.disabled = true; try { const f = await go(); b.disabled = false; await send(f); } catch (e) { console.warn('report', e); toast(_('The report couldn’t be made. Try again.', '報告沒有做成功，請再試一次。')); } finally { b.disabled = false; } };
  }
  return { button, make };
})();
