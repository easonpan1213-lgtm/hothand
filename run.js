// 跑動圖：每一球出手前，投籃的人在球場上怎麼跑。路線由 moves.js 的 run() 從影片量，這裡負責存、算距離和畫圖。
// 每一球的 mp 是一串數字，三個一組：[出手前幾秒 ×10, x ×10, y ×10]（公尺，以籃框為原點），從出手點往回排。
// 時間是負數（-1 減掉原本的值）表示這一點和前一點中間沒看到人，不連線
const Run = (() => {
  const GAP = 1.3, dist = (a, b) => Math.hypot(a[1] - b[1], a[2] - b[2]);
  // 站著不動時量到的位置也會抖，離直線不到 tol 公尺的彎都拉直，不然距離會虛高
  function thin(P, tol) {
    if (P.length < 3) return P; const a = P[0], b = P.at(-1), L = dist(a, b); let k = 0, far = tol;
    for (let i = 1; i < P.length - 1; i++) { const u = L ? Math.max(0, Math.min(1, ((P[i][1] - a[1]) * (b[1] - a[1]) + (P[i][2] - a[2]) * (b[2] - a[2])) / L / L)) : 0, d = Math.hypot(P[i][1] - a[1] - u * (b[1] - a[1]), P[i][2] - a[2] - u * (b[2] - a[2])); if (d > far) { far = d; k = i; } }
    return k ? [...thin(P.slice(0, k + 1), tol), ...thin(P.slice(k), tol).slice(1)] : [a, b];
  }
  // 很快跑過去又馬上折返：多半是中間看成別人，從那裡開始更早的都不要
  function sane(P) {
    const T = thin(P, .35); for (let i = 1; i < T.length - 1; i++) { const [a, b, c] = [T[i - 1], T[i], T[i + 1]], p = dist(a, b), q = dist(b, c); if (p > 2 && q > 2 && (p + q) / (c[0] - a[0]) > 2.8 && ((b[1] - a[1]) * (c[1] - b[1]) + (b[2] - a[2]) * (c[2] - b[2])) / p / q < -.5) return P.filter(o => o[0] <= a[0]); } return P;
  }
  function pack(P) {
    P = sane(P); if (P.length < 3) return null;
    const soft = P.map((p, i) => { const a = P[i - 1], b = P[i + 1]; return i && b && p[0] - a[0] < .6 && b[0] - p[0] < .6 ? [p[0], (a[1] + 2 * p[1] + b[1]) / 4, (a[2] + 2 * p[2] + b[2]) / 4] : p; }), seg = []; for (const p of soft) seg.length && p[0] - seg.at(-1).at(-1)[0] <= GAP ? seg.at(-1).push(p) : seg.push([p]);
    return seg.flatMap((s, j) => thin(s, .35).map((p, i) => { const t = Math.round(p[0] * 10); return [j && !i ? -1 - t : t, Math.round(p[1] * 10), Math.round(p[2] * 10)]; })).slice(0, 130).flat();
  }
  // 這一球的路線，由遠到近，分成幾段連續的。同一個人上一球出手之前的不算，免得重複；最後接到圖上的投籃點
  function legs(q, prev) {
    if (!q.mp || q.x == null) return []; const l = q.mp, max = prev ? q.t - prev.t - .3 : 1e9, out = []; let s = null;
    for (let i = 0; i + 2 < l.length; i += 3) {
      const cut = l[i] < 0, t = (cut ? -1 - l[i] : l[i]) / 10, p = [t, l[i + 1] / 10, l[i + 2] / 10]; if (!i) { if (Math.hypot(p[1] - q.x, p[2] - q.y) > 1.5) return []; p[1] = q.x; p[2] = q.y; } // 使用者改過投籃點就不畫
      if (t > max) { const a = s?.at(-1); if (a && !cut && t > a[0] && max > a[0]) { const u = (max - a[0]) / (t - a[0]); s.push([max, a[1] + (p[1] - a[1]) * u, a[2] + (p[2] - a[2]) * u]); } break; }
      if (!s || cut) out.push(s = []); s.push(p);
    }
    return out.filter(s => s.length > 1).map(s => s.reverse()).reverse();
  }
  const length = L => L.reduce((n, s) => n + s.reduce((m, p, i) => i ? m + dist(p, s[i - 1]) : 0, 0), 0);
  // 一次練習裡每一球的路線、距離。i 是第幾球
  const list = shots => { const by = [...shots].sort((a, b) => a.t - b.t); return by.map((q, k) => { const L = legs(q, by.slice(0, k).reverse().find(p => p.u === q.u)); return L.length ? { q, i: shots.indexOf(q), L, d: length(L), t: L[0][0][0] } : null; }).filter(Boolean); };

  // ---- 畫圖 ----
  const K = 40, X = x => +((x + 8.2) * K).toFixed(1), Y = y => +((y + 1.575) * K).toFixed(1), clip = p => [X(Math.max(-8.1, Math.min(8.1, p[1]))), Y(Math.max(-1.5, p[2]))];
  const tall = R => Math.min(14, Math.max(9.5, ...R.flatMap(r => r.L.flat().map(p => p[2] + .5)))), box = R => `0 0 656 ${Math.round((tall(R) + 1.575) * K)}`;
  const curve = s => { const p = s.map(clip); let d = `M${p[0]}`; for (let i = 0; i < p.length - 1; i++) { const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c, k = 9, f = v => +v.toFixed(1); d += `C${f(b[0] + (c[0] - a[0]) / k)} ${f(b[1] + (c[1] - a[1]) / k)} ${f(c[0] - (e[0] - b[0]) / k)} ${f(c[1] - (e[1] - b[1]) / k)} ${c}`; } return d; };
  const arrow = s => { const p = s.map(clip), b = p.at(-1), a = p.findLast(q => Math.hypot(q[0] - b[0], q[1] - b[1]) > 14); if (!a) return ''; const h = Math.atan2(b[1] - a[1], b[0] - a[0]), f = (r, o) => `${(b[0] - r * Math.cos(h) + o * Math.sin(h)).toFixed(1)} ${(b[1] - r * Math.sin(h) - o * Math.cos(h)).toFixed(1)}`; return `M${f(24, 8)}L${f(12, 0)}L${f(24, -8)}`; };
  const end = (q, r, one) => { const x = X(Math.max(-8, Math.min(8, q.x))), y = Y(q.y), k = r * .72; return q.m ? `<circle class="mk" cx="${x}" cy="${y}" r="${r}"/>` : `${one ? `<circle cx="${x}" cy="${y}" r="${r + 3}" fill="#0b0c0e" opacity=".75"/>` : ''}<path class="ms" d="M${x - k} ${y - k}l${2 * k} ${2 * k}m0-${2 * k}l-${2 * k} ${2 * k}"/>`; };
  // 球場的底：和其他圖同一張，只是往中線多畫一點
  const floor = (R, court) => { const c = COURTS[court] || COURTS.fiba, b = box(R), H = b.split(' ')[3], o = courtSVG([], { mode: 'dot', court, label: '' }).replace(/viewBox="[^"]+"/, `viewBox="${b}"`).replace(/ role="img" aria-label=""/, ' aria-hidden="true"'); return o.replace(/<defs>/, `<rect class="z flat" width="656" height="${H}"/><defs>`).replace('</svg>', `<g class="ln"><path d="M${X(-c.half)} ${Y(9.5)}V${H}M${X(c.half)} ${Y(9.5)}V${H}"/></g></svg>`); };
  // 路線。at 是要單獨看的那一球（R 裡的第幾個），沒有就全部一起畫
  function lines(R, at) {
    const one = R[at], many = R.length > 60; let o = '';
    if (one) {
      const L = one.L; o += L.map(s => `<path class="bg" d="${curve(s)}"/>`).join('') + L.map((s, i) => (i ? `<path class="o far" d="M${clip(L[i - 1].at(-1))}L${clip(s[0])}"/>` : '') + `<path class="one ${one.q.m ? 'i' : 'o'}" d="${curve(s)}"/>`).join('') + `<path class="one ${one.q.m ? 'i' : 'o'}" d="${arrow(L.at(-1))}"/>`;
      const [x, y] = clip(L[0][0]); o += `<circle class="st" cx="${x}" cy="${y}" r="7"/>` + end(one.q, 10, 1);
      if (L.length === 1 && !matchMedia('(prefers-reduced-motion:reduce)').matches) o += `<circle class="me" r="7"><animateMotion dur="${Math.max(1.2, Math.min(8, one.t)).toFixed(1)}s" repeatCount="indefinite" path="${curve(L[0])}"/></circle>`;
    } else {
      for (const r of [...R].sort((a, b) => a.q.m - b.q.m)) o += `<g class="all">${r.L.map(s => `<path class="bg" d="${curve(s)}"/>`).join('')}${r.L.map(s => `<path class="${r.q.m ? 'i' : 'o'}" d="${curve(s)}"/>`).join('')}${many ? '' : `<path class="${r.q.m ? 'i' : 'o'}" d="${arrow(r.L.at(-1))}"/>`}</g>`;
      R.forEach(r => { o += end(r.q, many ? 5.5 : 7.5); }); R.forEach((r, i) => { o += `<circle class="tap" data-r="${i}" cx="${X(r.q.x)}" cy="${Y(r.q.y)}" r="20"/>`; });
    }
    return o;
  }
  const name = () => _('Movement map', '跑動圖');
  const svg = (R, at) => `<svg class="court rl" viewBox="${box(R)}" role="img" aria-label="${name()}">${lines(R, at)}</svg>`;
  // 報告用：球場和路線合成一張
  const flat = (R, court) => floor(R, court).replace('</svg>', `<g class="rl">${lines(R)}</g></svg>`);
  const m1 = v => v.toFixed(v < 10 ? 1 : 0), metres = v => _(`${m1(v)} m`, `${m1(v)} 公尺`), total = R => R.reduce((n, r) => n + r.d, 0);
  const notes = (R, shots) => _(`Lines cover up to 30 seconds before each shot, starting after your previous one. ${R.length} of ${shots.length} shots have a path. Parts where you were hidden or out of frame aren’t drawn or counted. Measured from video, so positions can be a few tens of centimetres off.`, `每條線是從上一球出手後到這一球出手，最多往回 30 秒。${shots.length} 球裡有 ${R.length} 球畫得出路線。被擋住或跑出畫面的部分不畫、也不算距離。位置是從影片量的，可能差幾十公分。`);
  const html = shots => { const R = list(shots); return R.length ? `<section class="sec" id="run"><h2>${name()}</h2><div class="two"><div class="card" id="runM"></div><div id="runS"></div></div></section>` : ''; };

  // 疊合拉桿：最左邊只看跑動，往右拉熱區慢慢浮出來。位置記在這台裝置
  function wire(shots, court, label) {
    const map = document.querySelector('#runM'), side = document.querySelector('#runS'); if (!map) return; const R = list(shots); let at = -1, v = 0; try { v = Math.max(0, Math.min(100, +localStorage.getItem('hh:lay') || 0)); } catch {}
    map.innerHTML = `<div class="runs" style="--o:${v / 100}">${floor(R, court)}${courtSVG(shots, { mode: 'zone', court, label: _('Heat zones', '熱區') }).replace('class="court', 'class="ht court')}<svg></svg></div><label class="lay"><span>${_('Overlay heat zones', '疊上熱區')}</span><input type="range" id="lay" min="0" max="100" step="5" value="${v}"><output>${v}%</output></label>`;
    const box = map.firstElementChild, heat = box.querySelector('.ht'), hide = () => { heat.style.visibility = v ? '' : 'hidden'; }; hide();
    map.querySelector('#lay').oninput = e => { v = +e.target.value; box.style.setProperty('--o', v / 100); map.querySelector('output').textContent = v + '%'; hide(); try { localStorage.setItem('hh:lay', v); } catch {} };
    const long = R.reduce((a, r) => r.d > a.d ? r : a), arrowI = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
    side.innerHTML = `<div class="tiles"><div>${_('Total movement', '總跑動距離')}<b class="num">${m1(total(R))}<small> ${_('m', '公尺')}</small></b>${_('Only what the camera saw', '只算鏡頭看得到的')}</div><div>${_('Before each shot', '平均每球出手前')}<b class="num">${m1(total(R) / R.length)}<small> ${_('m', '公尺')}</small></b>${_(`Longest ${metres(long.d)}, shot ${long.i + 1}`, `最長 ${metres(long.d)}，第 ${long.i + 1} 球`)}</div></div>
    <div class="step"><button data-d="-1" aria-label="${_('Previous shot', '上一球')}">${arrowI('M15 5l-7 7 7 7')}</button><p id="runN" role="status"></p><button data-d="1" aria-label="${_('Next shot', '下一球')}">${arrowI('M9 5l7 7-7 7')}</button></div><p style="text-align:center"><button id="runA" style="margin-top:10px">${_('Show all shots', '看全部的球')}</button></p>
    <div class="key"><span><i style="background:#ff6b30"></i>${_('Make', '命中')}</span><span><i style="background:#cdd5e0"></i>${_('Miss', '沒進')}</span><span><i style="border:2px solid #f5f6f7;border-radius:50%"></i>${_('Start', '起點')}</span></div><p class="mut sm" style="margin-top:12px">${notes(R, shots)}</p>`;
    const draw = () => {
      box.lastElementChild.outerHTML = svg(R, at); const r = R[at]; side.querySelector('#runA').style.visibility = r ? '' : 'hidden';
      side.querySelector('#runN').innerHTML = r ? `<b>${_(`Shot ${r.i + 1}`, `第 ${r.i + 1} 球`)} · ${r.q.m ? _('Make', '命中') : _('Miss', '沒進')}</b><small class="mut" style="display:block">${[label(r.q), metres(r.d), _(`${m1(r.t)} s before release`, `出手前 ${m1(r.t)} 秒`)].filter(Boolean).join(' · ')}</small>` : `<b>${_('All shots', '全部的球')}</b><small class="mut" style="display:block">${_('Tap a spot or use the arrows', '點圖上的球，或按左右一球一球看')}</small>`;
    };
    draw(); box.onclick = e => { const t = e.target.closest('[data-r]'); if (t) { at = +t.dataset.r; draw(); } };
    side.onclick = e => { const b = e.target.closest('[data-d]'); if (b) at = at < 0 ? (b.dataset.d > 0 ? 0 : R.length - 1) : (at + +b.dataset.d + R.length) % R.length; else if (e.target.closest('#runA')) at = -1; else return; draw(); };
  }
  return { pack, legs, length, list, html, wire, flat, notes, total, metres };
})();
