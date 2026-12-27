// 球員卡：把累積的練習換成六項評分和總評，每練完一次重新算，所以會升會降。
// 評分不另外存，每次都由紀錄算出來；改了紀錄或換裝置匯入備份，卡片也會跟著對
const Card = (() => {
  const AREA = ['three', 'mid', 'paint'], KEYS = [...AREA, 'steady', 'stamina', 'volume'], NEED = 10, NEEDS = 12, LONG = 20, WEEK2 = 14 * 864e5;
  const NAME = { three: ['Three', '三分'], mid: ['Mid-range', '中距離'], paint: ['Paint', '禁區'], steady: ['Consistency', '穩定度'], stamina: ['Stamina', '體力'], volume: ['Volume', '練習量'] };
  const WT = { three: .25, mid: .25, paint: .15, steady: .15, stamina: .1, volume: .1 };
  // 命中率換評分：沒人防守的練習投籃，所以比正式比賽的標準高
  const SCALE = { three: [[0, 40], [.1, 50], [.33, 70], [.45, 80], [.6, 90], [.8, 99]], mid: [[0, 40], [.15, 50], [.4, 70], [.52, 80], [.68, 90], [.86, 99]], paint: [[0, 40], [.3, 50], [.55, 70], [.68, 80], [.82, 90], [.96, 99]], arc: [[1.2, 99], [2, 92], [3, 82], [4.5, 70], [7, 55], [11, 40]], rel: [[.02, 99], [.04, 92], [.07, 82], [.11, 70], [.18, 55], [.3, 40]], len: [[20, 68], [50, 78], [100, 86], [200, 94], [300, 99]], volume: [[0, 40], [30, 50], [100, 62], [300, 78], [700, 90], [1200, 99]] };
  const PRIOR = { three: .25, mid: .33, paint: .45 }, PN = 20, HALF = 120; // 球數少時先當成新手，投多了才由實際命中率決定
  const STEP = [['bronze', 40], ['silver', 70], ['gold', 80], ['diamond', 88]], rank = t => STEP.findIndex(q => q[0] === t); // 等級和需要的總評
  const lerp = (s, x) => { if (x <= s[0][0]) return s[0][1]; for (let i = 1; i < s.length; i++) if (x <= s[i][0]) { const [a, b] = s[i - 1], [c, d] = s[i]; return b + (d - b) * (x - a) / (c - a); } return s.at(-1)[1]; };
  const cap = v => Math.round(Math.max(40, Math.min(99, v))), avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  const BYDRILL = { '3pt': 'three', mid: 'mid', ft: 'mid', rim: 'paint' };
  const areaOf = (s, q) => { const c = COURTS[s.court] || COURTS.fiba; if (q.x == null) return s.auto ? null : BYDRILL[s.drill] || null; return isThree(c, q.x, q.y) ? 'three' : s.drill === 'ft' ? 'mid' : inPaint(c, q.x, q.y) ? 'paint' : 'mid'; };
  const prep = s => ({ start: s.start, shots: s.shots.slice().sort((a, b) => a.t - b.t).map(q => ({ m: q.m, z: areaOf(s, q), a: q.a, r: q.r, w: q.w })) });
  // 每一球離自己平常差多少：同一次練習、同一區互相比，去掉最離譜的一成再換算成標準差
  function spread(L, k) {
    const res = []; for (let i = L.length - 1; i >= 0 && res.length < 200; i--) for (const z of AREA) { const v = L[i].shots.filter(q => q.z === z && q[k] != null && !(q.w > 3)).map(q => q[k]).sort((a, b) => a - b); if (v.length > 3) { const mid = (v[v.length - 1 >> 1] + v[v.length >> 1]) / 2; for (const x of v) res.push(Math.abs(x - mid)); } }
    if (res.length < NEEDS) return { n: res.length }; res.sort((a, b) => a - b); return { n: res.length, sd: avg(res.slice(0, Math.ceil(res.length * .9))) / .657 };
  }
  // L：由舊到新、整理過的練習
  function rate(L) {
    const r = {}, p = {}, last = L.at(-1);
    for (const z of AREA) {
      let i = 0, wm = 0, wn = 0, m = 0, n = 0; for (let k = L.length - 1; k >= 0 && i < 700; k--) for (let j = L[k].shots.length - 1; j >= 0; j--) { const q = L[k].shots[j]; if (q.z !== z) continue; const w = .5 ** (i++ / HALF); wm += w * q.m; wn += w; if (n < 200) { n++; m += q.m; } }
      p[z] = (wm + PN * PRIOR[z]) / (wn + PN); r[z] = { m, n, v: n < NEED ? null : cap(lerp(SCALE[z], p[z])) };
    }
    const a = spread(L, 'a'), t = spread(L, 'r'), g = [a.sd != null && lerp(SCALE.arc, a.sd), t.sd != null && lerp(SCALE.rel, t.sd)].filter(Boolean); r.steady = { n: Math.max(a.n, t.n), arc: a.sd, rel: t.sd, v: g.length ? cap(avg(g)) : null };
    // 體力：後半場比前半場多進或少進多少，先扣掉投籃位置的差別；一次投得越多，起跳分越高
    const big = L.filter(s => s.shots.length >= LONG).slice(-8); let e = 0, l = 0, ne = 0, nl = 0; for (const s of big) { const h = s.shots.length >> 1, all = avg(s.shots.map(q => q.m)); s.shots.forEach((q, i) => { const x = q.m - (q.z ? p[q.z] : all); if (i < h) { e += x; ne++; } else { l += x; nl++; } }); }
    const N = ne + nl, d = N ? l / nl - e / ne : 0; r.stamina = { n: big.length, d, v: N ? cap(lerp(SCALE.len, avg(big.map(s => s.shots.length))) + 80 * d * N / (N + 60)) : null };
    const vol = L.reduce((x, s) => x + (last.start - s.start < WEEK2 ? s.shots.length : 0), 0); r.volume = { n: vol, v: cap(lerp(SCALE.volume, vol)) };
    const on = AREA.some(z => r[z].v != null) ? KEYS.filter(k => r[k].v != null) : []; const ovr = on.length ? cap(on.reduce((x, k) => x + WT[k] * r[k].v, 0) / on.reduce((x, k) => x + WT[k], 0)) : null;
    return { r, ovr, tier: ovr == null ? 'none' : STEP.filter(q => ovr >= q[1]).at(-1)[0] };
  }
  const mine = id => Who.all().filter(s => s.player === id && s.shots.length).sort((a, b) => a.start - b.start);
  // 到某次練習為止的卡片，和前一次相比
  function at(id, sid) {
    let S = mine(id); if (sid) { const i = S.findIndex(s => s.id === sid); if (i < 0) return null; S = S.slice(0, i + 1); } if (!S.length) return null;
    const L = S.map(prep); return { S, L, now: rate(L), was: L.length > 1 ? rate(L.slice(0, -1)) : null };
  }

  const TIER = { none: [['New card', '新卡'], '#8b929c', '#2a2f37'], bronze: [['Bronze', '銅卡'], '#e08a4e', '#4a2412'], silver: [['Silver', '銀卡'], '#c3cede', '#323c4a'], gold: [['Gold', '金卡'], '#f2bd3a', '#4d360a'], diamond: [['Diamond', '鑽石卡'], '#6fdcf5', '#0c4256'] };
  // 離下一級還差多少，換成命中率要提高幾個百分點：一個位置提高 12 點以內就夠時只說那一個，不然就每個位置一起算
  function next(R) {
    const up = STEP[rank(R.tier) + 1]; if (R.ovr == null || !up) return null; const on = KEYS.filter(k => R.r[k].v != null), W = on.reduce((x, k) => x + WT[k], 0), A = AREA.filter(z => R.r[z].v != null), full = 1 / (1 - .5 ** (1 / HALF));
    const then = (Z, g) => on.reduce((x, k) => { const q = R.r[k]; return x + WT[k] * (Z.includes(k) ? Math.max(q.v, cap(lerp(SCALE[k], (full * (q.m / q.n + g / 100) + PN * PRIOR[k]) / (full + PN)))) : q.v); }, 0) / W >= up[1] - .5;
    const need = (Z, top) => { for (let g = 1; g <= top; g++) if (Z.every(z => R.r[z].m / R.r[z].n + g / 100 <= .95) && then(Z, g)) return { z: Z, g }; return null; };
    return { tier: up[0], gap: up[1] - R.ovr, best: A.map(z => need([z], 12)).filter(Boolean).sort((a, b) => a.g - b.g)[0] || need(A, 40) };
  }
  const TYPE = { three: ['Sharpshooter', '三分射手'], mid: ['Mid-range threat', '中距離好手'], paint: ['Paint finisher', '禁區終結者'], steady: ['Metronome', '穩定型射手'], stamina: ['Iron lungs', '鐵肺'], volume: ['Gym rat', '練習狂'] };
  const type = R => { if (R.ovr == null) return _('Rookie', '新秀'); const a = KEYS.filter(k => R.r[k].v != null).sort((x, y) => R.r[y].v - R.r[x].v); return a.length > 3 && R.r[a[0]].v - R.r[a.at(-1)].v < 7 ? _('All-around', '全能型') : _(...TYPE[a[0]]); };

  // ───────── 畫卡片 ─────────
  const W = 1080, H = 1440, SANS = '"Noto Sans TC",system-ui,"PingFang TC","Microsoft JhengHei",sans-serif', BIG = `"Barlow",${SANS}`, UP = '#4fe08a', DN = '#ff8f8f';
  const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const man = {}, figure = h => man[h] ||= img(`card-${h}.webp`).catch(() => { delete man[h]; return null; });
  const heavy = t => /[^\x00-\x7f]/.test(t) ? '900' : 'italic 800';
  // 等級的質感：銅是斜紋、銀是髮絲紋、金是光芒、鑽石是切面
  function finish(c, t, col, X, Y, w) {
    let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, h = 930; c.save(); c.fillStyle = c.strokeStyle = col;
    if (t === 'bronze') { c.globalAlpha = .07; c.lineWidth = 9; c.beginPath(); for (let x = -h; x < w; x += 34) { c.moveTo(X + x, Y + h); c.lineTo(X + x + h, Y); } c.stroke(); }
    if (t === 'silver') for (let x = 0; x < w; x += 4) { c.globalAlpha = rnd() ** 3 * .2; c.fillRect(X + x, Y, 3, h); }
    if (t === 'gold') for (let i = 0; i < 28; i++) { const a = (i + .3) / 28 * 6.2832, b = a + .11; c.globalAlpha = i % 2 ? .1 : .2; c.beginPath(); c.moveTo(760, 440); c.lineTo(760 + 1300 * Math.cos(a), 440 + 1300 * Math.sin(a)); c.lineTo(760 + 1300 * Math.cos(b), 440 + 1300 * Math.sin(b)); c.fill(); }
    if (t === 'diamond') { const G = 6, H = 6, p = Array.from({ length: (G + 1) * (H + 1) }, (_, i) => { const x = i % (G + 1), y = i / (G + 1) | 0; return [X + (x + (x % G ? (rnd() - .5) * .75 : 0)) * w / G, Y + (y + (y % H ? (rnd() - .5) * .75 : 0)) * h / H]; }); for (let y = 0; y < H; y++) for (let x = 0; x < G; x++) { const i = y * (G + 1) + x, q = [p[i], p[i + 1], p[i + G + 1], p[i + G + 2]]; for (const f of [[0, 1, 2], [1, 3, 2]]) { const v = rnd(); c.fillStyle = v > .8 ? '#fff' : v > .65 ? '#b79bff' : col; c.globalAlpha = .04 + rnd() * .2; c.beginPath(); f.forEach((j, n) => n ? c.lineTo(...q[j]) : c.moveTo(...q[j])); c.fill(); } } }
    c.restore();
  }
  const EDGE = { bronze: ['#f0b287', '#a8592a', '#e08a4e'], silver: ['#fff', '#8593a6', '#dfe7f2'], gold: ['#fff0b8', '#c98a12', '#ffd766'], diamond: ['#c9f6ff', '#6fdcf5', '#b79bff', '#ffffff', '#6fdcf5'] };
  // k：分數從上次數到這次；f：升級時的閃光，1 是播完
  function draw(c, d, k = 1, f = 1) {
    const { now, was } = d, rise = !!was && rank(now.tier) > rank(was.tier), T = k < 1 && was ? was.tier : now.tier, [tier, col, deep] = TIER[T], X = 60, Y = 48, w = 960, hh = 1344, R = 52, box = (x, y, a, b, r) => { c.beginPath(); c.roundRect ? c.roundRect(x, y, a, b, r) : c.rect(x, y, a, b); };
    const text = (t, x, y, font, fill, al = 'left', max) => { c.font = font; c.fillStyle = fill; c.textAlign = al; if (max && c.measureText(t).width > max) { let z = +/(\d+)px/.exec(font)[1]; z = Math.floor(z * max / c.measureText(t).width); c.font = font.replace(/\d+px/, z + 'px'); } c.fillText(t, x, y); };
    c.clearRect(0, 0, W, H); c.fillStyle = '#0b0c0e'; c.fillRect(0, 0, W, H); c.save(); box(X, Y, w, hh, R); c.clip();
    let g = c.createLinearGradient(0, Y, 0, Y + hh); g.addColorStop(0, deep); g.addColorStop(.62, '#101216'); g.addColorStop(1, '#0b0c0e'); c.fillStyle = g; c.fillRect(X, Y, w, hh);
    g = c.createRadialGradient(690, 430, 0, 690, 430, 620); g.addColorStop(0, col + '66'); g.addColorStop(1, col + '00'); c.fillStyle = g; c.fillRect(X, Y, w, hh); if (!d.photo) finish(c, T, col, X, Y, w);
    if (d.photo) { const p = d.photo, z = Math.max(w / p.width, 900 / p.height), a = p.width * z, b = p.height * z; c.drawImage(p, X + (w - a) / 2, Y + (900 - b) * .3, a, b); g = c.createLinearGradient(X, 0, X + 560, 0); g.addColorStop(0, '#0b0c0ecc'); g.addColorStop(1, '#0b0c0e00'); c.fillStyle = g; c.fillRect(X, Y, 560, 900); }
    else {
      // 底紋：球場和自己投進的位置，每個人的卡都不一樣
      const q = COURTS[d.court] || COURTS.fiba, K = 60, x = v => 540 + v * K, y = v => 150 + v * K; c.save(); c.strokeStyle = col; c.globalAlpha = .3; c.lineWidth = 3; const a = Math.atan2(cornerY(q), q.side), f = q.foot || q.lane;
      c.beginPath(); c.moveTo(x(q.side), Y); c.lineTo(x(q.side), y(cornerY(q))); c.arc(x(0), y(0), q.r * K, a, Math.PI - a); c.lineTo(x(-q.side), Y); c.moveTo(x(-f), y(-q.base)); c.lineTo(x(-q.lane), y(q.ft)); c.lineTo(x(q.lane), y(q.ft)); c.lineTo(x(f), y(-q.base)); c.moveTo(x(1.8), y(q.ft)); c.arc(x(0), y(q.ft), 1.8 * K, 0, 6.2832); c.stroke();
      c.fillStyle = col; c.globalAlpha = d.dots.length > 150 ? .4 : .6; for (const s of d.dots) { if (x(s.x) < 300 && y(s.y) < 460) continue; c.beginPath(); c.arc(x(s.x), y(s.y), 8, 0, 6.2832); c.fill(); } c.restore();
      if (d.man) { const b = 806, m = d.man.width * b / d.man.height; c.drawImage(d.man, 990 - m, 160, m, b); }
    }
    g = c.createLinearGradient(0, 640, 0, 960); g.addColorStop(0, '#0b0c0e00'); g.addColorStop(1, '#0b0c0ef2'); c.fillStyle = g; c.fillRect(X, 640, w, 320); c.fillStyle = '#0b0c0ef2'; c.fillRect(X, 960, w, hh);
    // 總評
    const mv = (a, b) => a == null || b == null ? b : Math.round(a + (b - a) * k), delta = (a, b, x, y, z, al = 'left') => { if (!was || b == null || a === b) return; c.save(); c.globalAlpha = Math.max(0, k * 3 - 2); const t = a == null ? _('NEW', '解鎖') : `${b > a ? '▲' : '▼'}${Math.abs(b - a)}`; text(t, x, y, `600 ${z}px ${BIG}`, a == null ? col : b > a ? UP : DN, al); c.restore(); };
    text(now.ovr == null ? '–' : mv(was?.ovr, now.ovr), 112, 292, `italic 800 236px "Barlow",sans-serif`, '#fff'); const ow = c.measureText(now.ovr ?? '–').width; text(_('OVERALL', '總評'), 120, 350, `700 34px ${SANS}`, col);
    if (now.ovr != null && was?.ovr != null) delta(was.ovr, now.ovr, 112 + ow + 22, 160, 50);
    c.fillStyle = col; const tl = rise && k === 1 && rank(was.tier) >= 0 ? _(`Up to ${tier[0]}`, `升上${tier[1]}`) : _(...tier), tf = `700 32px ${SANS}`; c.font = tf; const tw = c.measureText(tl).width + 44; box(118, 380, tw, 56, 28); c.fill(); text(tl, 140, 420, tf, '#0b0c0e'); text('hothand', 968, 128, 'italic 800 46px "Barlow",sans-serif', '#fff', 'right');
    text(d.name, 112, 912, `${heavy(d.name)} 116px ${BIG}`, '#fff', 'left', 856); text(type(now), 114, 972, `700 38px ${SANS}`, col);
    KEYS.forEach((key, i) => {
      const x = 112 + i % 3 * 292, y = 1010 + Math.floor(i / 3) * 142, v = now.r[key].v, o = was?.r[key].v, s = mv(o, v), bw = 256; text(v == null ? '–' : s, x, y + 72, `600 80px ${BIG}`, v == null ? '#77808c' : '#fff'); const nw = c.measureText(v ?? '–').width; text(_(...NAME[key]), x + bw, y + 72, `500 30px ${SANS}`, '#c9ced6', 'right', bw - nw - 14); delta(o, v, x + bw, y + 34, 32, 'right');
      c.fillStyle = '#ffffff24'; box(x, y + 92, bw, 10, 5); c.fill(); if (v != null) { c.fillStyle = col; box(x, y + 92, Math.max(10, bw * (s - 30) / 69), 10, 5); c.fill(); }
    });
    text(d.foot, 112, 1346, `400 28px ${SANS}`, '#aab1bc', 'left', 700); text(d.date, 968, 1346, `400 28px ${SANS}`, '#aab1bc', 'right');
    if (rise && k === 1 && f < 1) { c.globalAlpha = .85 * (1 - f) ** 2; c.fillStyle = '#fff'; c.fillRect(X, Y, w, hh); c.globalAlpha = 1; const m = X - 700 + f * (w + 1400); g = c.createLinearGradient(m - 260, 0, m + 260, 200); g.addColorStop(0, '#fff0'); g.addColorStop(.5, '#ffffffb0'); g.addColorStop(1, '#fff0'); c.fillStyle = g; c.fillRect(X, Y, w, hh); }
    c.restore(); if (EDGE[T]) { g = c.createLinearGradient(X, Y, X + w, Y + hh); EDGE[T].forEach((q, i, a) => g.addColorStop(i / (a.length - 1), q)); } c.strokeStyle = EDGE[T] ? g : col; c.lineWidth = { gold: 9, diamond: 12 }[T] || 6; box(X, Y, w, hh, R); c.stroke();
  }
  async function data(p, A, name) {
    const last = A.S.at(-1), hand = p.hand === 'l' ? 'l' : 'r', T = A.S.reduce((o, s) => { o.n += s.shots.length; for (const q of s.shots) o.m += q.m; return o; }, { m: 0, n: 0 }), url = await Clips.getThumb('card-' + p.id), [photo, m] = await Promise.all([url ? img(url).catch(() => null) : null, figure(hand)]);
    const d = { name, court: last.court, now: A.now, was: A.was, photo, man: m, dots: A.S.slice().reverse().flatMap(s => s.shots.filter(q => q.m && q.x != null && q.y < 11)).slice(0, 400), foot: _(`${T.m} makes · ${T.n} shots · ${A.S.length} workout${A.S.length > 1 ? 's' : ''}`, `命中 ${T.m} · 出手 ${T.n} · 練習 ${A.S.length} 次`), date: new Date(last.start).toLocaleDateString(_('en-US', 'zh-TW'), { year: 'numeric', month: _('short', 'numeric'), day: 'numeric' }) };
    // 字型沒載好就畫會變成系統字；離線時等 3 秒就用系統字
    const t = name + type(A.now) + d.foot + d.date + KEYS.map(k => _(...NAME[k])).join('') + _('OVERALL', '總評') + _(...TIER[A.now.tier][0]) + _('NEW', '解鎖') + _('Up to', '升上');
    if (document.fonts) await Promise.race([Promise.allSettled(['italic 800 99px "Barlow"', '600 80px "Barlow"', `${heavy(name)} 99px ${BIG}`, `700 34px ${SANS}`, `500 30px ${SANS}`, `600 32px ${SANS}`, `400 28px ${SANS}`].map(f => document.fonts.load(f, t + '0123456789–▲▼'))), new Promise(r => setTimeout(r, 3000))]);
    return d;
  }
  async function file(d) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; draw(cv.getContext('2d'), d); const b = await new Promise(r => cv.toBlob(r, 'image/png')); cv.width = cv.height = 0; if (!b) throw new Error('canvas');
    return new File([b], `hothand-card-${new Date().toLocaleDateString('sv')}.png`, { type: 'image/png' });
  }

  // ───────── 網頁 ─────────
  const E = s => document.querySelector(s), move = (a, b) => a == null || a === b ? '' : `<span class="${b > a ? 'up' : 'dn'}">${b > a ? '▲' : '▼'}${Math.abs(b - a)}</span>`;
  const fact = (k, q) => {
    if (AREA.includes(k)) return q.v == null ? _(`${q.n} of ${NEED} shots to unlock`, `投滿 ${NEED} 球解鎖，目前 ${q.n} 球`) : _(`${q.m} of your last ${q.n}, ${pct(q.m, q.n)}`, `最近 ${q.n} 球進 ${q.m} 球，${pct(q.m, q.n)}`);
    if (k === 'steady') return q.v == null ? _('Unlocks when the camera can read your arc or release time on enough shots', '鏡頭量得到夠多球的入射角或出手時間後解鎖') : [q.arc != null && _(`Arc varies by ${q.arc.toFixed(1)}°`, `入射角每球差 ${q.arc.toFixed(1)}°`), q.rel != null && _(`release by ${q.rel.toFixed(2)} s`, `出手時間差 ${q.rel.toFixed(2)} 秒`)].filter(Boolean).join(_(', ', '，')).replace(/^r/, 'R');
    if (k === 'stamina') { const n = Math.round(Math.abs(q.d) * 100); return q.v == null ? _(`Unlocks with a workout of ${LONG} shots or more`, `單次練習投滿 ${LONG} 球後解鎖`) : n < 1 ? _('Second half as accurate as the first', '後半場和前半場一樣準') : q.d > 0 ? _(`${n} points more accurate in the second half`, `後半場命中率比前半場高 ${n} 個百分點`) : _(`${n} points less accurate in the second half`, `後半場命中率比前半場低 ${n} 個百分點`); }
    return _(`${q.n} shots in the 14 days up to your last workout`, `到最近一次練習為止，14 天投了 ${q.n} 球`);
  };
  // 等級階梯：每一級第一次達到的日期、離下一級差多少
  function ladder(R, past, day) {
    const N = next(R), me = rank(R.tier), nm = t => _(...TIER[t][0]);
    const say = R.ovr == null ? _(`Shoot ${NEED} threes, mid-range or paint shots to get your first level.`, `三分、中距離或禁區任一種投滿 ${NEED} 球，就會有第一個等級。`) : !N ? _('You’re at the top level. Keep your overall at 88 or above to stay there.', '已經是最高等級。總評保持在 88 以上就不會掉下來。') : `<b>${_(`${N.gap} more to ${nm(N.tier)}.`, `再 ${N.gap} 分升上${nm(N.tier)}。`)}</b>${_(' ', '')}${N.best ? N.best.z.length > 1 ? _(`Making ${N.best.g} more of every 100 shots from ${N.best.z.length === 3 ? 'three, mid-range and the paint' : 'each spot you’ve unlocked'} would get you there.`, `${N.best.z.map(z => _(...NAME[z])).join('、')}都做到每 100 球多進 ${N.best.g} 球，就能升級。`) : _(`Making ${N.best.g} more of every 100 shots from ${{ three: 'three', mid: 'mid-range', paint: 'the paint' }[N.best.z[0]]} would get you there.`, `${_(...NAME[N.best.z[0]])}做到每 100 球多進 ${N.best.g} 球，就能升級。`) : _('It takes gains in more than one rating.', '需要好幾項一起進步。')}`;
    return `<section class="lv"><h2>${_('Level', '等級')}</h2><ol>${STEP.map(([t, v], i) => { const to = STEP[i + 1]?.[1] ?? 99, f = me > i ? 1 : me < i ? 0 : i === 3 ? 1 : Math.max(.06, (R.ovr - v) / (to - v)), got = past.find(q => rank(q.t) >= i); return `<li style="--t:${TIER[t][1]}" ${me === i ? 'aria-current="step"' : ''}><u><i style="width:${f * 100}%"></i></u><b>${nm(t)}</b><small>${got ? _(`Reached ${day(got.x)}`, `${day(got.x)} 達成`) : _(`From ${v}`, `總評 ${v}`)}</small></li>`; }).join('')}</ol><p>${say}</p></section>`;
  }
  let who = null, seen = '';
  function page(V, U) {
    const C = Store.cfg, P = C.players, p = P.find(q => q.id === who) || P.find(q => q.id === C.player) || P[0], name = p.name === '我' || p.name === 'Me' ? _('Me', '我') : p.name, A = at(p.id);
    const pick = P.length > 1 ? `<label class="cw">${_('Player', '球員')}<select id="cP">${P.map(q => `<option value="${h(q.id)}" ${q === p ? 'selected' : ''}>${h(q.name === '我' || q.name === 'Me' ? _('Me', '我') : q.name)}</option>`).join('')}</select></label>` : '';
    const head = `<div class="hd"><h1>${_('Player card', '球員卡')}</h1>${pick}</div>`, who_ = () => { if (E('#cP')) E('#cP').onchange = e => { who = e.target.value; page(V, U); }; };
    if (!A) { V.innerHTML = `<div class="band"><div class="in">${head}<p class="mut" style="padding:24px 0">${_(`Your card appears after your first workout. Shoot ${NEED} threes, mid-range or paint shots to get an overall rating.`, `練完第一次就會有卡片。三分、中距離或禁區任一種投滿 ${NEED} 球，就會有總評。`)}</p><div class="acts"><button class="pri" id="cg">${_('Start practice', '開始練習')}</button></div></div></div>`; who_(); E('#cg').onclick = U.start; return; }
    const R = A.now, past = A.L.map((s, i) => { const q = rate(A.L.slice(0, i + 1)); return { x: s.start, v: q.ovr, t: q.tier }; }).filter(q => q.v != null), hist = past.slice(-40), day = t => { const d = new Date(t); return _(d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), `${d.getMonth() + 1}/${d.getDate()}`); };
    const say = R.ovr == null ? _('No overall rating yet', '還沒有總評') : _(`Overall ${R.ovr}`, `總評 ${R.ovr}`);
    V.innerHTML = `<div class="band"><div class="in">${head}<div class="pc"><div><div class="tilt"><canvas width="${W}" height="${H}" role="img" aria-label="${h([name, say, _(...TIER[R.tier][0]), ...KEYS.map(k => `${_(...NAME[k])} ${R.r[k].v ?? '–'}`)].join(_(', ', '，')))}"></canvas></div><div class="acts" style="justify-content:center"><button class="pri" id="cs">${_('Send card', '傳送卡片')}</button><button id="ce">${_('Edit card', '編輯卡片')}</button></div></div>
    <div>${ladder(R, past, day)}<h2>${_('Ratings after your last workout', '最近一次練習後的評分')}</h2>${KEYS.map(k => `<div class="row run"><div><p><b>${_(...NAME[k])}</b></p><small class="mut">${fact(k, R.r[k])}</small></div><div class="cv">${A.was ? move(A.was.r[k].v, R.r[k].v ?? A.was.r[k].v) : ''}<span class="num">${R.r[k].v ?? '–'}</span></div></div>`).join('')}
    <p class="mut sm" style="margin-top:14px">${_(`Ratings go from 40 to 99 and are recalculated after every workout. Recent shots count more, and a few lucky shots won’t move them much. The scale is hothand’s own, for open practice shots.`, `評分從 40 到 99，每次練完重新計算。越近期的球影響越大，只有幾球手感好，不會讓分數暴衝。標準是 hothand 自己訂的，用來看沒人防守的練習投籃。`)}</p><p class="mut sm" style="margin-top:8px">${_('Imported videos count too. If someone else is shooting, open that workout and change the player.', '匯入的影片也會算進來。如果投籃的不是你，請打開那次練習改成別的球員。')}</p></div></div>
    ${hist.length > 1 ? `<section class="sec"><h2>${_('Overall over time', '總評變化')}</h2>${lineSVG(hist.map(q => ({ v: q.v, x: day(q.x), tip: `${day(q.x)} · ${q.v}` })), { min: 40, max: 100 })}</section>` : ''}</div></div>`;
    who_(); const cv = E('.tilt canvas'), c = cv.getContext('2d'), calm = matchMedia('(prefers-reduced-motion:reduce)').matches, btn = E('#cs'); let job = null;
    const go = () => job ||= data(p, A, name).then(async d => { if (cv.isConnected) { const id = A.S.at(-1).id + A.S.at(-1).up; if (seen === id || calm || !A.was) draw(c, d); else { const t0 = performance.now(), step = t => { if (!cv.isConnected) return; const k = Math.min(1, Math.max(0, (t - t0 - 250) / 1100)); const f = Math.min(1, Math.max(0, (t - t0 - 1350) / 1300)), up = rank(d.now.tier) > rank(d.was.tier); draw(c, d, 1 - (1 - k) ** 3, f); if (k < 1 || up && f < 1) requestAnimationFrame(step); }; draw(c, d, 0); requestAnimationFrame(step); } seen = id; } return file(d); }).catch(e => { job = null; throw e; }); // 圖先做好，iPhone 的分享選單要緊接著點擊才叫得出來
    go().catch(e => console.warn('card', e)); btn.onclick = async () => { btn.disabled = true; try { const f = await go(); btn.disabled = false; await U.sendFile(f); } catch (e) { console.warn('card', e); toast(_('The card couldn’t be made. Try again.', '卡片沒有做成功，請再試一次。')); } finally { btn.disabled = false; } };
    E('#ce').onclick = () => edit(p, name, () => page(V, U));
    if (!calm) { const b = E('.tilt'); b.onpointermove = e => { const r = b.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; cv.style.transform = `rotateX(${(-y * 14).toFixed(2)}deg) rotateY(${(x * 16).toFixed(2)}deg)`; b.style.setProperty('--gx', (x * 100 + 50).toFixed(0) + '%'); b.style.setProperty('--gy', (y * 100 + 50).toFixed(0) + '%'); b.classList.add('on'); }; b.onpointerleave = b.onpointercancel = () => { cv.style.transform = ''; b.classList.remove('on'); }; }
  }
  function edit(p, name, done) {
    const d = E('#dlg'); d.innerHTML = `<h2>${_('Edit card', '編輯卡片')}</h2><form id="cf" style="display:grid;gap:14px;margin-top:14px"><label>${_('Name', '名字')}<input id="cn" maxlength="20" value="${h(name)}"></label><label>${_('Shooting hand', '慣用手')}<select id="ch"><option value="r">${_('Right', '右手')}</option><option value="l" ${p.hand === 'l' ? 'selected' : ''}>${_('Left', '左手')}</option></select></label><label>${_('Your photo (optional)', '你的照片（可不放）')}<input id="ci" type="file" accept="image/*"></label><p class="mut sm">${_('The photo stays on this device. It isn’t part of the backup.', '照片只存在這台裝置，不會包含在備份裡。')}</p><div class="acts" style="margin:0"><button class="pri">${_('Save', '儲存')}</button><button type="button" id="cr" hidden>${_('Remove photo', '移除照片')}</button><button type="button" id="cx">${_('Cancel', '取消')}</button></div></form>`;
    const id = 'card-' + p.id; Clips.getThumb(id).then(u => { if (u && E('#cr')) E('#cr').hidden = false; }); E('#cx').onclick = () => d.close(); E('#cr').onclick = async () => { await Clips.remove(id); d.close(); done(); };
    E('#cf').onsubmit = async e => {
      e.preventDefault(); const f = E('#ci').files[0], n = E('#cn').value.trim(), hand = E('#ch').value;
      if (f) { const u = URL.createObjectURL(f); try { const i = await img(u), z = Math.min(1, 1400 / Math.max(i.width, i.height)), cv = document.createElement('canvas'); cv.width = Math.round(i.width * z); cv.height = Math.round(i.height * z); cv.getContext('2d').drawImage(i, 0, 0, cv.width, cv.height); await Clips.thumb(id, cv.toDataURL('image/jpeg', .86)); } catch (x) { console.warn('photo', x); return toast(_('This photo can’t be used. Try another one.', '這張照片不能用，請換一張。')); } finally { URL.revokeObjectURL(u); } }
      if (n && n !== name) p.name = n; p.hand = hand; Store.saveCfg(); d.close(); done();
    }; d.showModal();
  }
  // 首頁的入口，和練習結束後這次升降了什麼
  const link = (p, sid) => {
    const A = at(p, sid); if (!A) return ''; const R = A.now, W_ = A.was, name = _(...TIER[R.tier][0]), ch = W_ ? KEYS.filter(k => R.r[k].v != null && R.r[k].v !== W_.r[k].v).map(k => W_.r[k].v == null ? `${_(...NAME[k])} ${R.r[k].v} <span class="up">${_('new', '解鎖')}</span>` : `${_(...NAME[k])} ${move(W_.r[k].v, R.r[k].v)}`) : [];
    return `<a class="pcl" href="#card" data-p="${h(p)}" style="--t:${TIER[R.tier][1]}"><b class="num">${R.ovr ?? '–'}</b><span><b>${W_ && rank(W_.tier) >= 0 && rank(R.tier) > rank(W_.tier) ? _(`Level up: ${name}`, `升級！升上${name}`) : W_ && rank(R.tier) < rank(W_.tier) ? _(`Player card · down to ${name}`, `球員卡 · 降到${name}`) : _('Player card', '球員卡') + ' · ' + name} ${W_ && R.ovr != null ? move(W_.ovr, R.ovr) : ''}</b><small>${ch.length ? ch.join(' · ') : R.ovr == null ? _(`Shoot ${NEED} threes, mid-range or paint shots to unlock your overall`, `三分、中距離或禁區任一種投滿 ${NEED} 球，解鎖總評`) : W_ ? _('No change this time', '這次沒有變化') : type(R)}</small></span></a>`;
  };
  document.addEventListener('click', e => { const a = e.target.closest?.('.pcl'); if (a) who = a.dataset.p; });
  return { rate, prep, at, next, page, link, draw };
})();
