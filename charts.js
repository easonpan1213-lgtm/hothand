const h = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const COURTS = {
  fiba: { name: ['FIBA (6.75 m arc)', 'FIBA（三分線 6.75 公尺）'], lane: 2.45, base: 1.575, ft: 4.225, side: 6.6, r: 6.75, half: 7.5 },
  nba: { name: ['NBA (7.24 m arc)', 'NBA（三分線 7.24 公尺）'], lane: 2.44, base: 1.575, ft: 4.215, side: 6.706, r: 7.24, half: 7.62 },
  old: { name: ['Older FIBA (trapezoid paint, 6.25 m arc)', '舊式 FIBA（梯形禁區，三分線 6.25 公尺）'], lane: 1.8, foot: 3, base: 1.575, ft: 4.225, side: 6.25, r: 6.25, half: 7.5 },
  hs: { name: ['US high school (6.02 m arc)', '美國高中（三分線 6.02 公尺）'], lane: 1.83, base: 1.6, ft: 4.19, side: 6.02, r: 6.02, half: 7.62 },
};
const RA = 2.44;
const cornerY = c => Math.sqrt(c.r * c.r - c.side * c.side);
const isThree = (c, x, y) => y < cornerY(c) ? Math.abs(x) > c.side : Math.hypot(x, y) > c.r;
const inPaint = (c, x, y) => { const f = c.foot || c.lane; return y <= c.ft && Math.abs(x) <= f + (c.lane - f) * Math.max(0, y + c.base) / (c.ft + c.base); };
// 十個熱區，和參考圖相同的分法
const ZONES = { rim: ['At the rim', '籃下'], lm: ['Left mid-range', '左側中距離'], rm: ['Right mid-range', '右側中距離'], le: ['Left elbow', '左肘區'], re: ['Right elbow', '右肘區'], lc: ['Left corner 3', '左底角三分'], rc: ['Right corner 3', '右底角三分'], lw: ['Left wing 3', '左翼三分'], rw: ['Right wing 3', '右翼三分'], top: ['Top 3', '弧頂三分'] };
const zname = z => _(...ZONES[z]);
function zoneOf(c, x, y) {
  const s = x < 0 ? 'l' : 'r', a = Math.atan2(Math.abs(x), y) * 180 / Math.PI;
  if (isThree(c, x, y)) return y < cornerY(c) ? s + 'c' : a < 30 ? 'top' : s + 'w';
  if (Math.hypot(x, y) < RA || (y < 0 && Math.abs(x) < RA)) return 'rim';
  return s + (a > 45 ? 'm' : 'e');
}
const HOT = { rim: [.55, .4], mid: [.45, .36], three: [.4, .32] };
const heat = (z, m, n) => { if (!n) return 'none'; const [a, b] = HOT[z === 'rim' ? 'rim' : 'lm rm le re'.includes(z) ? 'mid' : 'three'], p = m / n; return p >= a ? 'hot' : p < b ? 'cold' : 'avg'; };
const pct = (m, n) => n ? Math.round(m / n * 100) + '%' : '–';

let clipN = 0;
function courtSVG(shots, { mode = 'zone', court = 'fiba', mark, label = _('Shot chart', '投籃圖') } = {}) {
  const c = COURTS[court] || COURTS.fiba, k = 40, W = 8.2, B = c.base, Y = 9.5, yc = cornerY(c), id = 'cp' + ++clipN;
  const X = v => +((v + W) * k).toFixed(1), V = v => +((v + B) * k).toFixed(1), P = a => a.map(p => X(p[0]) + ',' + V(p[1])).join(' ');
  const st = Object.fromEntries(Object.keys(ZONES).map(z => [z, [0, 0]]));
  for (const s of shots) if (s.x != null) { const z = st[zoneOf(c, s.x, s.y)]; z[1]++; z[0] += s.m; }
  const cls = z => mode === 'zone' ? 'z ' + heat(z, ...st[z]) : 'z flat', poly = (z, p) => `<polygon class="${cls(z)}" points="${P(p)}"/>`;
  const e = Y + 1, t30 = Math.tan(Math.PI / 6) * e, arc = `A${c.r * k} ${c.r * k} 0 0 0`;
  const three = `M${X(-c.side)} ${V(-B)}V${V(yc)}${arc} ${X(c.side)} ${V(yc)}V${V(-B)}`;
  const rim = `M${X(-RA)} ${V(-B)}V${V(0)}A${RA * k} ${RA * k} 0 0 0 ${X(RA)} ${V(0)}V${V(-B)}Z`;
  let o = `<svg class="court ${mode}" viewBox="0 0 ${2 * W * k} ${(Y + B) * k}" role="img" aria-label="${h(label)}"><defs><clipPath id="${id}"><path d="${three}Z"/></clipPath></defs>`;
  for (const s of [-1, 1]) { const q = s < 0 ? 'l' : 'r'; o += poly(q + 'w', [[s * W, yc], [0, yc], [0, 0], [s * t30, e], [s * W, e]]) + poly(q + 'c', [[s * W, -B], [s * c.side, -B], [s * c.side, yc], [s * W, yc]]); }
  o += poly('top', [[0, 0], [-t30, e], [t30, e]]) + `<g clip-path="url(#${id})">`;
  for (const s of [-1, 1]) { const q = s < 0 ? 'l' : 'r'; o += poly(q + 'm', [[0, -B], [s * W, -B], [s * W, W], [0, 0]]) + poly(q + 'e', [[0, 0], [s * W, W], [0, 2 * W]]); }
  o += `</g><path class="${cls('rim')}" d="${rim}"/><g class="ln"><polygon points="${P(Vision.paint(c))}"/><circle cx="${X(0)}" cy="${V(c.ft)}" r="${1.8 * k}"/><path d="M${X(-1.25)} ${V(0)}A${1.25 * k} ${1.25 * k} 0 0 0 ${X(1.25)} ${V(0)}"/><path class="tp" d="${three}"/><path d="M${X(-c.half)} 0V${V(Y)}M${X(c.half)} 0V${V(Y)}"/></g><path class="bd" d="M${X(-.9)} ${V(-.38)}H${X(.9)}"/><circle class="rm" cx="${X(0)}" cy="${V(0)}" r="9"/>`;
  if (mode === 'zone') {
    const m = (c.side + W) / 2 + .02, at = { rim: [0, 1.15], lm: [-4.6, .9], rm: [4.6, .9], le: [-2, 4.55], re: [2, 4.55], lc: [-m, -.2], rc: [m, -.2], lw: [-6.45, 5.2], rw: [6.45, 5.2], top: [0, 8.1] };
    for (const z in at) if (st[z][1]) { const s = z[1] === 'c' ? 17 : 23, [x, y] = at[z]; o += `<g class="zt"><title>${zname(z)}</title><text x="${X(x)}" y="${V(y)}" style="font-size:${s}px">${pct(...st[z])}</text><text x="${X(x)}" y="${V(y) + s * .98}" style="font-size:${s * .86}px">${st[z][0]}/${st[z][1]}</text></g>`; }
  } else shots.forEach((s, i) => {
    const r = shots.length > 250 ? 4.5 : shots.length > 80 ? 6.5 : 8.5, q = r * .72;
    if (s.x == null) return; const x = X(Math.max(-W + .2, Math.min(W - .2, s.x))), y = V(Math.max(-B + .2, Math.min(Y - .2, s.y)));
    o += s.m ? `<circle class="mk" data-i="${i}" cx="${x}" cy="${y}" r="${r}"/>` : `<path class="ms" data-i="${i}" d="M${x - q} ${y - q}l${2 * q} ${2 * q}m0-${2 * q}l-${2 * q} ${2 * q}"/>`;
  });
  if (mark) o += `<circle class="pick" cx="${X(mark[0])}" cy="${V(mark[1])}" r="14"/>`;
  return o + '</svg>';
}
// 點在球場圖上的位置 -> 公尺
function courtPoint(svg, ev) {
  const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(svg.getScreenCTM().inverse());
  return [+(p.x / 40 - 8.2).toFixed(2), +(p.y / 40 - 1.575).toFixed(2)];
}

// 畫在影片上的投籃軌跡：紅色平滑曲線，下面墊一層深色，背景再花也看得清楚
const TRAIL = '#ff2b2b';
function drawTrail(c, p, wide = 4) {
  if (p.length < 2) return; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(...p[0]);
  for (let i = 0; i < p.length - 1; i++) { const a = p[i - 1] || p[i], b = p[i], d = p[i + 1], e = p[i + 2] || d; c.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]); }
  c.strokeStyle = '#0007'; c.lineWidth = wide + 3; c.stroke(); c.strokeStyle = TRAIL; c.lineWidth = wide; c.stroke();
}

// 沒進的球輸在哪：每一球只算一次，算在偏最多的方向
const CAUSE = { 1: ['Short', '太短'], 2: ['Long', '太長'], 3: ['Left', '偏左'], 4: ['Right', '偏右'], 5: ['Just off', '只差一點'], 0: ['Can’t tell', '看不出來'] };
const causes = shots => { const n = [0, 0, 0, 0, 0, 0]; for (const q of shots) if (!q.m && (q.i != null || q.lr != null)) n[Aim.cause(q)]++; return n; };
function missSVG(shots) {
  const n = causes(shots), rows = [1, 2, 3, 4, 5].sort((a, b) => n[b] - n[a]).filter(k => k < 5 || n[k]).concat(n[0] ? [0] : []), top = Math.max(1, ...n), W = 480, L = 104, H = 46;
  return `<svg class="why" viewBox="0 0 ${W} ${rows.length * H + 6}" role="img" aria-label="${_('Why shots missed', '沒進的原因')}: ${rows.map(k => _(...CAUSE[k]) + ' ' + n[k]).join(', ')}">` + rows.map((k, i) => { const y = i * H + 6, w = n[k] ? Math.max(4, (W - L - 60) * n[k] / top) : 2; return `<text x="0" y="${y + 24}" class="${k ? '' : 'u'}">${_(...CAUSE[k])}</text><rect class="${!k ? 'q' : i || !n[k] ? 'br' : 'lo'}" x="${L}" y="${y + 4}" width="${w}" height="28" rx="3"/><text class="n" x="${L + w + 10}" y="${y + 27}">${n[k]}</text>`; }).join('') + '</svg>';
}

// 球落在框的哪裡：從正上方看，投籃的人在下方。量得到公分的畫在量到的位置；只知道方向的排在那個方向的框邊；看不出來的不畫
function aimSVG(shots) {
  const a = Aim.shown(shots), K = 4.6, X = 240, Y = 214, W = 480, r = a.length > 160 ? 4 : a.length > 80 ? 5 : 6.5, put = [], cl = (v, m) => Math.max(-m, Math.min(m, v)), P = 92, fair = Aim.fair(shots), B = 420;
  // 沒進的先放量得準的，再放只知道一個方向的；疊在一起就往量不到的那個方向挪開
  const place = q => {
    const d = Miss.depth(q.i || 0), s = Math.floor((q.i || 0) / 3), n = q.lr != null, f = q.fb != null, x0 = X + K * cl(n ? q.lr : q.m ? 0 : [0, -27, 27][s], 48), y0 = Y - K * cl(f ? q.fb : q.m ? 0 : [0, -27, 27][d], 37); let x = x0, y = y0;
    for (let i = 0; i < 90; i++) { const g = Math.ceil(i / 2) * r * .6 * (i % 2 ? -1 : 1); if (f && n) { if (i) break; } else if (f || !n && d && !s) x = x0 + g; else y = y0 + g; if (Math.abs(g) > 150) break; if (!put.some(o => Math.hypot(o[0] - x, o[1] - y) < 2 * r + .8)) break; }
    put.push([x, y]); return `<circle class="${q.m ? 'in' : 'out'}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${q.m ? r : r - .8}"/>`;
  };
  const rank = q => q.m ? 0 : q.lr != null && q.fb != null ? 1 : q.lr != null || q.fb != null ? 2 : 3, dots = [...a].sort((p, q) => rank(p) - rank(q) || Math.abs(p.lr ?? 0) - Math.abs(q.lr ?? 0)).map(place).join('');
  const b = Aim.bins(shots), low = Aim.weak(b), bw = W / 6, names = [_('Left 12+', '左 12+'), '12–6', '6–0', '0–6', '6–12', _('Right 12+', '右 12+')], bars = fair && b.some(q => q.n);
  let o = `<svg class="aim" viewBox="0 0 ${W} ${bars ? B + 176 : B}" role="img" aria-label="${_('Where the ball reached the rim', '球落在框的哪裡')}"><rect class="b" x="${X - 6 * K}" y="30" width="${12 * K}" height="368"/><path class="bk" d="M${X - 90} 34H${X + 90}"/><circle class="hp" cx="${X}" cy="${Y}" r="${22.9 * K}"/><text x="${W - 4}" y="40" text-anchor="end">${_('Long', '太長')}</text><text x="${W - 4}" y="402" text-anchor="end">${_('Short', '太短')}</text><text x="0" y="${Y + 6}">${_('Left', '偏左')}</text><text x="${W}" y="${Y + 6}" text-anchor="end">${_('Right', '偏右')}</text>` + dots;
  if (bars) { o += `<path class="ax" d="M0 ${B + 130}H${W}"/>`; b.forEach((q, i) => { const p = q.n ? q.m / q.n : 0, h1 = Math.max(q.n ? 3 : 0, p * P), x = i * bw; o += `${q.n ? `<rect class="${i === low ? 'lo' : 'br'}" x="${x + 3}" y="${B + 130 - h1}" width="${bw - 6}" height="${h1}"/><text class="n" x="${x + bw / 2}" y="${B + 122 - h1}" text-anchor="middle">${pct(q.m, q.n)}</text>` : ''}<text x="${x + bw / 2}" y="${B + 151}" text-anchor="middle">${names[i]}</text><text x="${x + bw / 2}" y="${B + 171}" text-anchor="middle">${q.n ? q.m + '/' + q.n : '–'}</text>`; }); }
  return o + '</svg>';
}
// 命中率走勢：每一點是最近 k 球
function rollSVG(R) {
  const w = 720, N = innerWidth < 560, H = N ? 330 : 260, L = N ? 66 : 46, E = N ? 66 : 52, v = R.p.map(p => p.v), lo = Math.max(0, Math.floor((Math.min(...v) - 5) / 20) * 20), hi = Math.min(100, Math.ceil((Math.max(...v) + 5) / 20) * 20), n = R.p.at(-1).i, i0 = R.p[0].i, x = i => L + 8 + (i - i0) * (w - L - E - 8) / Math.max(1, n - i0), y = v => 44 + (H - 84) * (1 - (v - lo) / (hi - lo));
  let o = `<svg class="ch roll" viewBox="0 0 ${w} ${H}" role="img" aria-label="${_('Accuracy trend', '命中率走勢')}">`; for (let g = lo; g <= hi; g += 20) o += `<path class="gd" d="M${L} ${y(g)}H${w - E + 8}"/><text x="${L - 6}" y="${y(g) + 5}" text-anchor="end">${g}%</text>`;
  if (R.at && R.at.i >= i0) { const X = x(R.at.i), s = R.at.b > R.at.a ? _(`Better after shot ${R.at.i}`, `第 ${R.at.i} 球之後變準`) : _(`Lower after shot ${R.at.i}`, `第 ${R.at.i} 球之後變低`), left = X > w / 2; o += `<path class="mk" d="M${X} 12V${H - 40}"/><text class="ml" x="${X + (left ? -9 : 9)}" y="26" text-anchor="${left ? 'end' : 'start'}">${s}</text>`; }
  o += `<path class="li" d="${R.p.map((p, i) => (i ? 'L' : 'M') + x(p.i).toFixed(1) + ' ' + y(p.v).toFixed(1)).join('')}"/>`; const l = R.p.at(-1); o += `<circle class="pt" cx="${x(l.i)}" cy="${y(l.v)}" r="6"/>`;
  const at = [0, .25, .5, .75, 1].map(f => Math.round(i0 + (n - i0) * f)); for (const i of new Set(at)) o += `<text x="${x(i)}" y="${H - 12}" text-anchor="middle">${i}</text>`;
  const bw = (w - L - E) / R.p.length; for (const p of R.p) o += `<rect class="hit" x="${x(p.i) - bw / 2}" y="0" width="${bw}" height="${H}" data-tip="${_(`Shots ${p.i - R.k + 1}–${p.i}`, `第 ${p.i - R.k + 1}–${p.i} 球`)}　${Math.round(p.v)}%"/>`;
  return o + `<text class="end" x="${x(l.i) + 11}" y="${y(l.v) + 6}">${Math.round(l.v)}%</text></svg>`;
}

// 從鏡頭看過去的飛行軌跡，籃框為中心，單位是籃框寬度的 1/100
function arcsSVG(shots) {
  const w = 720, H = 400, a = shots.filter(s => s.l && s.l.length > 11);
  if (!a.length) return '';
  let top = -500; for (const s of a) for (let i = 2; i < s.l.length; i += 3) top = Math.min(top, s.l[i]);
  const k = Math.min(.42, 270 / -top), y0 = 300, X = x => (w / 2 + x * k).toFixed(1), Y = y => (y0 + y * k).toFixed(1);
  const line = s => { let d = ''; for (let i = 0; i < s.l.length; i += 3) d += (i ? 'L' : 'M') + X(s.l[i + 1]) + ' ' + Y(s.l[i + 2]); return d; };
  return `<svg class="arcs" viewBox="0 0 ${w} ${H}" role="img" aria-label="${_('Ball paths', '投籃軌跡')}"><rect class="gl" x="${X(-200)}" y="${Y(-200)}" width="${400 * k}" height="${225 * k}"/><rect class="gl" x="${X(-67)}" y="${Y(-110)}" width="${134 * k}" height="${100 * k}"/>` +
    a.map(s => `<path class="${s.m ? 'in' : 'out'}" d="${line(s)}"/>`).join('') + `<path class="hp" d="M${X(-50)} ${Y(0)}H${X(50)}"/><path class="nt" d="M${X(-50)} ${Y(0)}L${X(-28)} ${Y(95)}H${X(28)}L${X(50)} ${Y(0)}M${X(-25)} ${Y(0)}L${X(-10)} ${Y(95)}M${X(25)} ${Y(0)}L${X(10)} ${Y(95)}"/></svg>`;
}

const nice = m => { const p = 10 ** Math.floor(Math.log10(m)); return [1, 2, 2.5, 5, 10].map(q => q * p).find(q => q >= m); };
// 每一球一條的長條圖
function barsSVG(vals, { unit = '', w = 720, fix = 1 } = {}) {
  const H = 220, L = innerWidth < 560 ? 58 : 40, max = nice(Math.max(...vals.map(v => v.v)) * 1.05), n = vals.length, bw = (w - L - 6) / n, y = v => 10 + (H - 40) * (1 - v / max);
  let o = `<svg class="ch" viewBox="0 0 ${w} ${H}" role="img" aria-label="${_('Bar chart', '長條圖')}">`;
  for (let i = 0; i <= 4; i++) { const v = max * i / 4; o += `<path class="gd" d="M${L} ${y(v)}H${w}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${+v.toFixed(2)}</text>`; }
  vals.forEach((d, i) => { const b = Math.min(24, Math.max(2, bw - 2)), x = L + 3 + i * bw + (bw - b) / 2; o += `<rect class="hit" x="${L + 3 + i * bw}" y="10" width="${bw}" height="${H - 40}" data-tip="${h(d.tip || `${_('Shot ' + d.n, `第 ${d.n} 球`)}　${d.v.toFixed(fix)}${unit}`)}"/><path class="br" d="M${x} ${y(0)}V${y(d.v) + Math.min(4, b / 2)}q0 -${Math.min(4, b / 2)} ${Math.min(4, b / 2)} -${Math.min(4, b / 2)}h${b - 2 * Math.min(4, b / 2)}q${Math.min(4, b / 2)} 0 ${Math.min(4, b / 2)} ${Math.min(4, b / 2)}V${y(0)}Z"/>`; });
  const st = Math.max(1, Math.ceil(n / 8)); vals.forEach((d, i) => { if ((i + 1) % st === 0 || n < 9) o += `<text x="${L + 3 + (i + .5) * bw}" y="${H - 10}" text-anchor="middle">${d.n}</text>`; });
  return o + '</svg>';
}
function lineSVG(pts, { unit = '', w = 720, max, min = 0, fix = 0 } = {}) {
  const H = 260, N = innerWidth < 560, L = N ? 66 : 46, R = N ? 60 : 50, hi = max ?? nice(Math.max(...pts.map(p => p.v)) * 1.05), n = pts.length;
  const x = i => n < 2 ? (L + w - R) / 2 : L + 10 + i * (w - L - R - 10) / (n - 1), y = v => 16 + (H - 50) * (1 - (v - min) / (hi - min));
  let o = `<svg class="ch" viewBox="0 0 ${w} ${H}" role="img" aria-label="${_('Trend chart', '趨勢圖')}">`;
  for (let i = 0; i <= 4; i++) { const v = min + (hi - min) * i / 4; o += `<path class="gd" d="M${L} ${y(v)}H${w - R + 8}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${+v.toFixed(2)}${unit}</text>`; }
  o += `<path class="li" d="${pts.map((p, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(p.v)).join('')}"/>`;
  const st = Math.max(1, Math.ceil(n / 6)), bw = (w - L - R) / n;
  pts.forEach((p, i) => { o += `<circle class="pt" cx="${x(i)}" cy="${y(p.v)}" r="4.5"/>`; if ((n - 1 - i) % st === 0) o += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${h(p.x)}</text>`; o += `<rect class="hit" x="${x(i) - bw / 2}" y="0" width="${bw}" height="${H}" data-tip="${h(p.tip)}"/>`; });
  const l = pts[n - 1]; return o + `<text class="end" x="${x(n - 1) + 9}" y="${y(l.v) + 5}">${l.v.toFixed(fix)}${unit}</text></svg>`;
}
function donutSVG(parts) {
  const sum = parts.reduce((a, p) => a + p.v, 0), R = 80, r = 48; let a = -Math.PI / 2, o = `<svg class="donut" viewBox="-86 -86 172 172" role="img" aria-label="${_('Attempts by drill', '各項目出手比例')}">`;
  for (const p of parts) {
    const b = a + Math.min(p.v / sum, .9999) * 2 * Math.PI, f = (q, g) => `${(q * Math.cos(g)).toFixed(2)} ${(q * Math.sin(g)).toFixed(2)}`, big = b - a > Math.PI ? 1 : 0;
    o += `<path style="fill:${p.c}" data-tip="${h(p.name)}　${p.v}" d="M${f(R, a)}A${R} ${R} 0 ${big} 1 ${f(R, b)}L${f(r, b)}A${r} ${r} 0 ${big} 0 ${f(r, a)}Z"/>`; a = b;
  }
  return o + `<text class="big" y="4">${sum}</text><text y="22">${_('attempts', '次出手')}</text></svg>`;
}

// 首頁主圖：從中線看出去的夜間球場，線條用真的鏡頭投影算
// 鏡頭位置對照：依模擬測試結果
const CAN = { make: ['Makes and misses', '命中和沒進'], path: ['Ball path and replay', '軌跡和回放'], spots: ['Shot map and heat zones', '投籃點和熱區'], arc: ['Arc angle and peak height', '入射角和最高點'], why: ['Why shots miss: short, long, left, right', '沒進的原因：短、長、左、右'], dribble: ['Dribble count', '運球次數'], moves: ['Shot type, layup hand', '動作種類、上籃左右手'], form: ['Release, jump, knee, elbow', '出手時間、起跳、屈膝、手肘'] };
const TIER = { full: 'make path spots arc why dribble moves form', wing: 'make path spots arc why dribble moves', spots: 'make path spots why dribble moves', est: 'make path spots dribble', basic: 'make path dribble' };
// 球場加上鏡頭圖示：p 是鏡頭位置 (公尺)
const camPin = ([x, y], n = '', main) => { const k = 40, W = 8.2 * k, X = W + x * k, Y = (y + 1.575) * k, a = Math.atan2(63 - Y, W - X), f = d => `${X + Math.cos(a + d) * 150} ${Y + Math.sin(a + d) * 150}`; return `<path d="M${X} ${Y}L${f(-.42)}L${f(.42)}Z" fill="${main ? '#ff6b30' : '#fff'}" opacity="${main ? .3 : .1}"/><circle cx="${X}" cy="${Y}" r="21" fill="${main ? '#ff6b30' : '#f5f6f7'}"/>${n ? `<text x="${X}" y="${Y + 8}" text-anchor="middle" font-size="23" font-weight="700" fill="#0b0c0e">${n}</text>` : ''}`; };
const camMap = (pins, box, label) => courtSVG([], { mode: 'dot', court: Store.cfg.court, label }).replace(/viewBox="[^"]+"/, `viewBox="${box}"`).replace('</svg>', pins + '</svg>');
function guideHTML() {
  const cols = [['A', ['Half court', '中線'], 'full'], ['B', ['Wing', '側翼'], 'wing'], ['C', ['Sideline', '邊線'], 'basic'], ['D', ['Too close', '太近'], 'basic']], at = { A: [0, 13.2], B: [-6.6, 9.6], C: [-7.6, 2.2], D: [1.6, 5.6] };
  const svg = camMap(cols.map(([n]) => camPin(at[n], n, n === 'A')).join(''), '0 0 656 640', _('Camera spots', '鏡頭位置'));
  const cell = (t, c) => t === 'basic' && c === 'spots' ? _('Estimate', '可推估') : TIER[t].includes(c) ? '<svg viewBox="0 0 20 20" role="img" aria-label="' + _('Yes', '可以') + '"><path d="M4 10.5l4 4 8-9"/></svg>' : '<span class="mut">–</span>';
  return `<div class="guide"><div>${svg}</div><div><table><thead><tr><th></th>${cols.map(c => `<th>${c[0]}<br><span>${_(...c[1])}</span></th>`).join('')}</tr></thead><tbody>${Object.entries(CAN).map(([c, n]) => `<tr><td>${_(...n)}</td>${cols.map(q => `<td>${cell(q[2], c)}</td>`).join('')}</tr>`).join('')}</tbody></table><p class="mut sm" style="margin-top:12px">${_('Too close also misses some shots, because high arcs leave the frame. The camera checks its spot before you start and shows what it can track. If it can’t measure where you shoot from, you can choose to have it estimated.', '太近時高弧度的球會飛出畫面，有些球會漏掉。開始前，鏡頭會先檢查位置並告訴你測得到什麼。測不到出手位置時，可以選擇用推估的。')}</p><p class="mut sm" style="margin-top:8px">${_('Dribbles are counted when the ball can be seen hitting the floor. Dribbles hidden behind your body are missed, so keep your dribbling hand on the camera’s side.', '要看得到球落地才算得到運球。被身體擋住的會漏數，所以運球的那隻手盡量在鏡頭看得到的一側。')}</p></div></div>`;
}
