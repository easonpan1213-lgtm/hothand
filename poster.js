// 首頁的球員登場畫面：使用者放自己的照片，自動去背（cutout.js）後加上球館的燈光。
// 照片存成兩張小圖（顏色、遮罩），放這台裝置，登入後跟著帳號走（同步代號 pic:球員）。
const Poster = (() => {
  const W = 400, H = 640, K = 'hh:pics', E = s => document.querySelector(s);
  const all = (() => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch { return {}; } })();
  const keep = () => { try { localStorage.setItem(K, JSON.stringify(all)); return true; } catch { return false; } };
  const LOOK = { arena: ['Arena', '球館'], mono: ['Black & white', '黑白'], raw: ['Natural', '原色'] };
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) }), load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const num = v => typeof v === 'number' && isFinite(v), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), pos = o => ({ x: num(o?.x) ? clamp(o.x, -300, 300) : 0, y: num(o?.y) ? clamp(o.y, -400, 400) : 0, z: num(o?.z) ? clamp(o.z, .5, 2.5) : 1 });
  // 雲端來的資料逐欄檢查
  const clean = (id, v) => { const pic = s => typeof s === 'string' && /^data:image\/jpeg;base64,[\w+/=]+$/.test(s); return v && v.id === id && pic(v.c) && pic(v.a) ? { id, up: v.up, c: v.c, a: v.a, foot: v.foot ? 1 : 0, look: Object.hasOwn(LOOK, v.look) ? v.look : 'arena', ...pos(v) } : null; };

  // ---- 樣式 ----
  function grade(src, look) {
    const w = src.width, h = src.height, c = canvas(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0); if (look === 'raw') return c;
    const im = g.getImageData(0, 0, w, h), d = im.data, sat = look === 'mono' ? 0 : .62, S = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) { const v = i / 255, s = v * v * (3 - 2 * v); S[i] = 255 * (.42 * v + .58 * s); }
    for (let y = 0, i = 0; y < h; y++) { const lit = 1.1 - .34 * (y / h); for (let x = 0; x < w; x++, i += 4) { // 上亮下暗，像頭頂的燈；暗部帶一點紅
      const l = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11, dark = 1 - l / 255; d[i] = S[clamp(l + (d[i] - l) * sat, 0, 255) | 0] * lit + 20 * dark; d[i + 1] = S[clamp(l + (d[i + 1] - l) * sat, 0, 255) | 0] * lit + 5 * dark; d[i + 2] = S[clamp(l + (d[i + 2] - l) * sat, 0, 255) | 0] * lit + 9 * dark;
    } }
    g.putImageData(im, 0, 0); return c;
  }
  const soft = (m, k) => { const a = canvas(Math.max(2, m.width / k), Math.max(2, m.height / k)), g = a.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(m, 0, 0, a.width, a.height); return a; };
  // 人像邊緣的紅色輪廓光：遮罩減掉模糊過的遮罩
  function compose(tone, mask, look) {
    const w = mask.width, h = mask.height, c = canvas(w, h), g = c.getContext('2d'); g.drawImage(tone, 0, 0); g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0);
    const r = canvas(w, h), q = r.getContext('2d'); q.fillStyle = '#ff5426'; q.fillRect(0, 0, w, h); q.globalCompositeOperation = 'destination-in'; q.drawImage(mask, 0, 0); q.globalCompositeOperation = 'destination-out'; q.imageSmoothingQuality = 'high'; const b = soft(mask, h / 45); q.drawImage(b, 0, -h * .004, w, h); q.globalAlpha = .55; q.drawImage(b, 0, 0, w, h);
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = look === 'raw' ? .5 : 1; g.drawImage(r, 0, 0); if (look !== 'raw') { g.globalAlpha = .6; g.drawImage(r, 0, 0); } return c;
  }
  const place = (w, h, foot, p) => { const s = Math.min(376 / w, (foot ? 410 : 432) / h) * p.z, b = foot ? 546 : 566; return { s, x: W / 2 + p.x - w * s / 2, y: b + p.y - h * s }; };
  function draw(cv, fig, foot, p) {
    const k = cv.width / W, g = cv.getContext('2d'), a = place(fig.width, fig.height, foot, p); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(k, 0, 0, k, 0, 0); g.imageSmoothingQuality = 'high';
    g.save(); g.shadowColor = '#ff4a20b0'; g.shadowBlur = 26 * k; g.drawImage(fig, a.x, a.y, fig.width * a.s, fig.height * a.s); g.restore();
    const f = g.createLinearGradient(0, foot ? 540 : 440, 0, foot ? 600 : 560); f.addColorStop(0, '#0000'); f.addColorStop(1, '#000'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = f; g.fillRect(0, 430, W, H); g.globalCompositeOperation = 'source-over';
  }

  // ---- 讀和存 ----
  const cache = new Map();
  async function open(v) { // 存著的兩張圖 -> { color, mask }
    const [c, a] = await Promise.all([load(v.c), load(v.a)]), color = canvas(c.width, c.height), mask = canvas(c.width, c.height); color.getContext('2d').drawImage(c, 0, 0);
    const g = mask.getContext('2d', { willReadFrequently: true }); g.drawImage(a, 0, 0, mask.width, mask.height); const im = g.getImageData(0, 0, mask.width, mask.height), d = im.data; for (let i = 0; i < d.length; i += 4) d[i + 3] = (d[i] - 12) * 1.105; g.putImageData(im, 0, 0); return { color, mask };
  }
  function pack({ color, mask }) { // 背景塗成一片灰：檔案小，也不會把照片背景留下來
    const w = color.width, h = color.height, t = canvas(w, h), g = t.getContext('2d'), n = Math.max(3, h / 160); for (let i = 0; i < 12; i++) g.drawImage(mask, Math.cos(i * Math.PI / 6) * n, Math.sin(i * Math.PI / 6) * n); g.globalCompositeOperation = 'source-in'; g.drawImage(color, 0, 0); g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#444'; g.fillRect(0, 0, w, h);
    const m = canvas(w, h), q = m.getContext('2d'); q.drawImage(mask, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#fff'; q.fillRect(0, 0, w, h); q.globalCompositeOperation = 'destination-over'; q.fillStyle = '#000'; q.fillRect(0, 0, w, h); return { c: t.toDataURL('image/jpeg', .84), a: m.toDataURL('image/jpeg', .8) };
  }
  async function figure(id) {
    const v = all[id], hand = Store.cfg.players.find(p => p.id === id)?.hand === 'l' ? 'l' : 'r', key = v ? [id, v.up, v.look].join() : hand; if (cache.has(key)) return cache.get(key);
    let f = null; if (v) try { const o = await open(v); f = { fig: compose(grade(o.color, v.look), o.mask, v.look), foot: v.foot, p: pos(v) }; } catch (e) { console.warn('poster', e); }
    if (!f) { const i = await load(`card-${hand}.webp`), c = canvas(i.width, i.height * .74); c.getContext('2d').drawImage(i, 0, 0); f = { fig: compose(c, c, 'raw'), foot: 0, p: { x: hand === 'r' ? 4 : -4, y: 0, z: 1 } }; }
    if (cache.size > 3) cache.clear(); cache.set(key, f); return f;
  }

  // ---- 畫面 ----
  const LIGHT = '<svg class="pl" viewBox="0 0 400 640" preserveAspectRatio="none" aria-hidden="true"><path d="M62 0L-70 640H196zM338 0L204 640H470z" fill="#ffb59a" opacity=".07"/></svg>';
  const stage = (big, id) => `<div class="ps" id="${id}"><span class="pn num${String(big).length > 2 ? ' w' : ''}" aria-hidden="true">${big}</span><canvas width="${W * 2}" height="${H * 2}" aria-hidden="true"></canvas></div>`;
  let big = 'GO', ui = null;
  const hero = d => { big = d.n ? Math.round(d.m / d.n * 100) : 'GO'; return `<div class="hero ph">${LIGHT}<div class="ph1"><span class="logo">hothand</span><button id="pB"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/></svg>${all[Store.cfg.player] ? _('Edit', '編輯') : _('My photo', '放我的照片')}</button>${d.lang}</div>${stage(big, 'pS')}
    <div class="x"><h1>${d.title}</h1>${d.n ? `<div class="p3"><p>${_('Makes', '投進')}<b>${d.m}</b></p><p class="on">${_('Accuracy %', '命中率 %')}<b>${big}</b></p><p>${_('Attempts', '出手')}<b>${d.n}</b></p></div>` : `<p class="pp">${d.text}</p>`}<div class="acts"><button class="pri big" id="go">${_('Start practice', '開始練習')}</button><button class="big sub" id="gf">${_('Check my form', '檢查動作')}</button></div></div></div>`; };
  async function wire(u) {
    ui = u; E('#pB').onclick = edit; const cv = E('#pS canvas'), f = await figure(Store.cfg.player).catch(e => { console.warn('poster', e); }); if (f && cv?.isConnected) draw(cv, f.fig, f.foot, f.p);
  }

  // ---- 放照片 ----
  function edit() {
    const { seg, onSeg } = ui, d = E('#dlg'), id = Store.cfg.player, had = all[id]; let D = null, tone = null, fig = null, mode = 'move', raf = 0, turn = 0;
    d.innerHTML = `<div class="hd"><h2>${_('Your photo on the home screen', '首頁放你的照片')}</h2></div><div id="pE"><div class="pw"><div class="hero ph">${LIGHT}${stage(big, 'pV')}</div><p id="pM" role="status"></p></div><div id="pT" hidden>${seg('pK', Object.entries(LOOK).map(([k, n]) => [k, _(...n)]), 'arena')}<label class="pz"><span>${_('Size', '大小')}</span><input id="pZ" type="range" min="0.5" max="2.5" step="0.01"></label>${seg('pO', [['move', _('Move', '移動')], ['out', _('Erase', '擦掉')], ['in', _('Restore', '補回')]], 'move')}<p class="mut sm" id="pH"></p></div>
      <p class="mut sm">${_('The background is removed on this device. If you’re signed in, only the cut-out follows your account.', '照片在這台裝置上去背。有登入的話，只有去背後的人像會跟著帳號同步。')}</p><div class="acts"><button class="pri" id="pY" hidden>${_('Save', '儲存')}</button><button id="pF">${_('Choose photo', '選照片')}</button><button id="pR" ${had ? '' : 'hidden'}>${_('Remove', '移除照片')}</button><button id="pX">${_('Cancel', '取消')}</button></div><input id="pI" type="file" accept="image/*" hidden></div>`;
    const cv = E('#pV canvas'), msg = t => { const m = E('#pM'); if (m) { m.textContent = t; m.hidden = !t; } }, mine = n => d.open && cv.isConnected && n === turn;
    const paint = () => { raf = 0; if (D) draw(cv, fig, D.foot, D); }, again = () => { fig = compose(tone, D.mask, D.look); raf ||= requestAnimationFrame(paint); }, look = () => { tone = grade(D.color, D.look); again(); };
    const press = (box, v) => document.querySelectorAll(`#${box} button`).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));
    const tool = m => { mode = m; press('pO', m); E('#pH').textContent = m === 'move' ? _('Drag the photo to move it.', '在照片上拖曳可以移動位置。') : m === 'out' ? _('Rub over anything that shouldn’t be there.', '把多出來的地方塗掉。') : _('Rub over parts that went missing.', '把少掉的地方塗回來。'); };
    const show = o => { D = o; E('#pT').hidden = E('#pY').hidden = false; E('#pO [data-v=in]').hidden = !o.fresh; E('#pF').textContent = _('Choose another', '換一張'); press('pK', D.look); E('#pZ').value = D.z; tool('move'); msg(''); look(); };
    const idle = async () => { const n = turn, f = await figure(id).catch(() => null); if (f && mine(n) && !D) draw(cv, f.fig, f.foot, f.p); };
    onSeg('pK', v => { D.look = v; press('pK', v); look(); }); onSeg('pO', tool); E('#pZ').oninput = e => { D.z = +e.target.value; raf ||= requestAnimationFrame(paint); };
    // 拖曳、兩指縮放、塗抹
    const pt = new Map(); let gap = 0; const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
    const rub = (a, b) => { D.rub = 1; const q = place(D.mask.width, D.mask.height, D.foot, D), g = D.mask.getContext('2d'), P = ([x, y]) => [(x - q.x) / q.s, (y - q.y) / q.s]; g.save(); g.globalCompositeOperation = 'source-over'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = 26 / q.s; g.strokeStyle = '#000'; if (mode === 'out') g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.moveTo(...P(a)); g.lineTo(...P(b)); g.stroke(); g.restore(); again(); };
    cv.onpointerdown = e => { if (!D) return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch { /* 沒關係 */ } const p = at(e); pt.set(e.pointerId, p); gap = 0; if (mode !== 'move' && pt.size === 1) rub(p, [p[0] + .1, p[1]]); };
    cv.onpointermove = e => { const o = pt.get(e.pointerId); if (!o || !D) return; const p = at(e); pt.set(e.pointerId, p);
      if (pt.size > 1) { const [a, b] = [...pt.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) { D.z = clamp(D.z * g / gap, .5, 2.5); E('#pZ').value = D.z; } gap = g; } else if (mode === 'move') { D.x = clamp(D.x + p[0] - o[0], -300, 300); D.y = clamp(D.y + p[1] - o[1], -400, 400); } else return rub(o, p); raf ||= requestAnimationFrame(paint); };
    cv.onpointerup = cv.onpointercancel = e => { pt.delete(e.pointerId); gap = 0; };
    E('#pF').onclick = () => E('#pI').click();
    E('#pI').onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return; const n = ++turn, u = URL.createObjectURL(f), b = E('#pF'); b.disabled = true; E('#pY').disabled = true; msg(_('Cutting you out of the photo…', '正在把你從照片裡摳出來…'));
      try {
        const i = await load(u).catch(() => { throw Object.assign(Error('image'), { bad: 1 }); }), o = await Cutout.cut(i); if (!mine(n)) return;
        if (!o) { msg(_('Couldn’t find a person in this photo. Try one where you stand out from the background.', '這張找不到人，請換一張人比較大、和背景分得開的照片。')); return; }
        show({ ...o, foot: o.foot ? 1 : 0, look: D?.look || 'arena', x: 0, y: 0, z: 1, fresh: 1 });
      } catch (x) { console.warn('poster', x); if (mine(n)) msg(x.bad ? _('This photo can’t be opened. Try another one.', '這張照片打不開，請換一張。') : _('Couldn’t remove the background. Check the internet and try again.', '去背沒有成功，請確認有連上網路再試一次。')); }
      finally { URL.revokeObjectURL(u); if (b.isConnected) b.disabled = E('#pY').disabled = false; }
    };
    E('#pY').onclick = () => {
      const o = D.fresh || D.rub ? pack(D) : { c: had.c, a: had.a }, v = { id, up: Math.max(Date.now(), (all[id]?.up || 0) + 1), ...o, foot: D.foot, look: D.look, ...pos(D) }, was = all[id]; all[id] = v;
      if (!keep()) { if (was) all[id] = was; else delete all[id]; return toast(_('This browser is out of space.', '這個瀏覽器的空間不夠。')); } Store.mark('pic:' + id); d.close(); route();
    };
    E('#pR').onclick = () => { delete all[id]; keep(); Store.mark('pic:' + id, true); d.close(); route(); };
    E('#pX').onclick = () => d.close(); d.addEventListener('close', () => { turn++; Cutout.free(); }, { once: true });
    msg(''); d.showModal(); d.scrollTop = 0;
    if (had) { const n = turn; open(had).then(o => { if (mine(n) && !D) show({ ...o, foot: had.foot, look: had.look, ...pos(had) }); }).catch(idle); } else idle();
  }
  return { all, keep, clean, hero, wire, edit };
})();
