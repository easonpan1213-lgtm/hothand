// 檢查動作：不用拍到籃框。從側面拍全身，靠骨架自己找出每一次出手，量姿勢，慢動作回放，兩球並排比較
const Form = (() => {
  const mid = a => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; }, avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  const seen = (p, ...i) => Math.min(...i.map(k => p[k][2])), dist = (p, a, b) => Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]);
  const angle = (p, a, b, c) => { const u = [p[a][0] - p[b][0], p[a][1] - p[b][1]], v = [p[c][0] - p[b][0], p[c][1] - p[b][1]]; return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1)))) * 180 / Math.PI; };
  const ARM = right => right ? [6, 8, 10] : [5, 7, 9], torso = p => (dist(p, 5, 11) + dist(p, 6, 12)) / 2;

  // 側面拍時有一隻手會被身體擋住：看得清楚的那隻為準，差不多就用投籃手
  const pickArm = (f, right) => { const R = ARM(right), Q = ARM(!right), sum = i => f.reduce((s, q) => s + seen(q.p, ...i), 0); return sum(Q) > sum(R) * 1.3 ? Q : R; };

  // ================= 找出手 =================
  // tr：[{t, p}]，照時間排好。手從胸口舉過頭、手肘從彎到打直，就是一次出手
  function detect(tr, right) {
    if (tr.length < 8) return []; const tall = tr.map(f => torso(f.p)), T = tall.map((v, i) => mid(tall.slice(Math.max(0, i - 15), i + 16)) || 1), out = []; // 人會走近走遠，身長只跟前後半秒比
    const S = [ARM(right), ARM(!right)].map(a => { const raw = tr.map((f, i) => (f.p[a[0]][1] - f.p[a[2]][1]) / T[i]); return { u: raw.map((v, i) => i && i < raw.length - 1 && tr[i + 1].t - tr[i - 1].t < .12 ? mid([raw[i - 1], v, raw[i + 1]]) : v), x: tr.map(f => angle(f.p, ...a)), c: tr.map(f => seen(f.p, ...a)) }; });
    S.forEach(({ u, x, c }, n) => {
      const other = S[1 - n].u; let low = null, bent = -9;
      for (let i = 0; i < tr.length; i++) {
        const t = tr[i].t; if (i && t - tr[i - 1].t > .4) low = null;
        if (u[i] < 0) low = t; if (u[i] > -.7 && u[i] < .6 && x[i] < 112 && Math.abs(other[i] - u[i]) < .6) bent = t; // 兩手一起把球舉起來
        const st = Math.max(x[i], c[i - 1] > .12 && u[i - 1] > .4 ? x[i - 1] : 0, other[i] > .35 ? S[1 - n].x[i] : 0); // 骨架會抖：前一格或另一隻手打直了也算
        if (!(u[i] > .42 && st > 128 && c[i] > .1) || low == null) continue;
        if (t - low < .9 && t - bent < .5) {
          let e = i, z = i; while (e + 1 < tr.length && tr[e + 1].t < t + .25) e++; while (z + 1 < tr.length && tr[z + 1].t < t + .3) z++;
          const X = Math.max(...x.slice(i, e + 1)), U = Math.max(...u.slice(i, e + 1)); let k = i; while (k < e && (x[k] < X - 12 || u[k] < U * .85)) k++;
          if (mid(u.slice(i, z + 1)) > .3 && !out.some(q => Math.abs(q.t - tr[k].t) < .9)) out.push({ t: tr[k].t - .035 }); // 球比手肘打直早一格左右離手；出手後手會停在上面一下
        }
        low = null; // 手放下來之前不算第二次
      }
    });
    return out.map(q => ({ t: leave(tr, q.t) })).sort((p, q) => p.t - q.t);
  }

  // 離手的時間：手腕往上越過肩膀半個身長之後約 0.05 秒（拿 14 球逐格看過，差在 0.04 秒內）
  function leave(tr, t0) {
    const f = smooth(tr.filter(q => Math.abs(q.t - t0) < .5)); if (f.length < 8) return t0; const T = mid(f.map(q => torso(q.p))) || 1, u = f.map(({ p }) => ((p[5][1] + p[6][1]) / 2 - Math.min(p[9][1], p[10][1])) / T); let best = null;
    for (let i = 1; i < f.length; i++) if (u[i - 1] < .5 && u[i] >= .5 && f[i].t - f[i - 1].t < .15 && u.some((v, j) => v < .1 && j < i && f[i].t - f[j].t < .24)) { const t = f[i - 1].t + (f[i].t - f[i - 1].t) * (.5 - u[i - 1]) / (u[i] - u[i - 1]) + .06; if (Math.abs(t - t0) < .3 && (best == null || Math.abs(t - t0) < Math.abs(best - t0))) best = t; }
    return best ?? t0;
  }

  // ================= 量動作 =================
  // 骨架每一格都會抖：先丟掉跟前後對不上的，再用前後幾格加權平均。動作的快慢不會被抹平，因為是照直線斜率去補
  function smooth(tr) {
    return tr.map((f, i) => {
      let a = i, b = i; while (a > 0 && f.t - tr[a - 1].t < .09) a--; while (b + 1 < tr.length && tr[b + 1].t - f.t < .09) b++; if (b - a < 3) return f;
      return { ...f, p: f.p.map((q, k) => {
        const w = []; for (let j = a; j <= b; j++) w.push([tr[j].t - f.t, ...tr[j].p[k]]); const mx = mid(w.map(z => z[1])), my = mid(w.map(z => z[2])), dv = mid(w.map(z => Math.hypot(z[1] - mx, z[2] - my))) * 3.5 + 2;
        let s = 0, st = 0, tt = 0, x = 0, y = 0, xt = 0, yt = 0; for (const [d, X, Y, c] of w) { const g = (.02 + c * c) * Math.exp(-d * d / .0032) * (Math.hypot(X - mx, Y - my) > dv ? .05 : 1); s += g; st += g * d; tt += g * d * d; x += g * X; y += g * Y; xt += g * X * d; yt += g * Y * d; }
        const D = s * tt - st * st; return D > 1e-9 * s ? [(x * tt - xt * st) / D, (y * tt - yt * st) / D, q[2]] : q;
      }) };
    });
  }
  // 鏡頭有沒有動：拿兩個時間的背景小圖（挖掉人）比對，回傳畫面移了多少像素。對不起來就回傳 null
  function shift(A, B) {
    if (A === B) return [0, 0]; const { w, h } = A, R = 14, out = (m, x, y) => !m || x < m[0] || x > m[2] || y < m[1] || y > m[3], pts = []; for (let y = R; y < h - R; y += 2) for (let x = R; x < w - R; x += 2) if (out(A.m, x, y) && out(B.m, x, y)) pts.push([x, y]); if (pts.length < 250) return null;
    const memo = new Map(), at = (dx, dy, thin = 1) => { const key = dx * 100 + dy + thin * 1e5; if (memo.has(key)) return memo.get(key); let n = 0, s = 0, g = 0; for (let i = 0; i < pts.length; i += thin) { const [x, y] = pts[i]; g += B.d[(y + dy) * w + x + dx] - A.d[y * w + x]; n++; } g /= n; for (let i = 0; i < pts.length; i += thin) { const [x, y] = pts[i]; s += Math.min(40, Math.abs(B.d[(y + dy) * w + x + dx] - A.d[y * w + x] - g)); } memo.set(key, s / n); return s / n; };
    let b = [0, 0], v = at(0, 0, 4); for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) { const s = at(dx, dy, 4); if (s < v) { v = s; b = [dx, dy]; } }
    v = at(...b); for (let go = true; go;) { go = false; for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const q = [b[0] + x, b[1] + y]; if (Math.max(Math.abs(q[0]), Math.abs(q[1])) > R) continue; const s = at(...q); if (s < v) { v = s; b = q; go = true; } } }
    if (Math.max(Math.abs(b[0]), Math.abs(b[1])) >= R) return null; const sub = (l, r) => l + r - 2 * v > .02 ? Math.max(-.5, Math.min(.5, (l - r) / (2 * (l + r - 2 * v)))) : 0, l = at(b[0] - 1, b[1]), r = at(b[0] + 1, b[1]), u = at(b[0], b[1] - 1), d = at(b[0], b[1] + 1);
    if (v > 9 || Math.min(l + r, u + d) / 2 - v < .25) return null; return [(b[0] + sub(l, r)) * A.k, (b[1] + sub(u, d)) * A.k]; // 背景沒有紋路也分不出來
  }
  // 做一張背景小圖：長邊 160 格的灰階
  let small = null; function tiny(draw, W, H, t) {
    const k = Math.max(W, H) / 160, w = Math.max(1, Math.round(W / k)), h = Math.max(1, Math.round(H / k)); if (!small || small.canvas.width !== w || small.canvas.height !== h) small = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
    small.save(); small.scale(1 / k, 1 / k); draw(small); small.restore(); const p = small.getImageData(0, 0, w, h).data, d = new Uint8Array(w * h); for (let i = 0; i < d.length; i++) d[i] = (p[i * 4] * 77 + p[i * 4 + 1] * 150 + p[i * 4 + 2] * 29) >> 8; return { t, w, h, d, k };
  }
  // 把人的範圍標出來，比對背景時跳過
  const mask = (cams, tr) => cams.filter(c => c.t > tr[0].t - .1 && c.t < tr.at(-1).t + .1).map(c => { const { b } = tr.reduce((a, f) => Math.abs(f.t - c.t) < Math.abs(a.t - c.t) ? f : a), z = c.k; return { ...c, m: [(b.x + b.s * .15) / z, b.y / z, (b.x + b.s * .85) / z, (b.y + b.s) / z] }; });
  // 起跳、落地和落點。cams：背景小圖 { t, w, h, d, m 人的範圍, k 一小格是幾個像素 }
  function feet(f, t0, cams, view) {
    const ok = f.filter(q => seen(q.p, 15, 16) > .2 && q.p[0][2] > .15); if (ok.length < 12) return {}; const tall = ok.map(({ p }) => (p[15][1] + p[16][1]) / 2 - p[0][1]).sort((a, b) => a - b), cm = tall[Math.floor(tall.length * .9)] / 150, o = { cm }; // 站直時鼻子到腳踝約 150 公分（以身高 175 估）
    const near = t => cams?.length ? cams.reduce((b, c) => Math.abs(c.t - t) < Math.abs(b.t - t) ? c : b) : null, ref = near(t0), memo = new Map(), cam = t => { if (!ref) return [0, 0]; const c = near(t); if (Math.abs(c.t - t) > .12) return null; if (!memo.has(c)) memo.set(c, shift(ref, c)); return memo.get(c); };
    const G = []; for (const q of ok) if (Math.abs(q.t - t0) < .75) { const c = cam(q.t); if (c) G.push({ t: q.t, y: (q.p[15][1] + q.p[16][1]) / 2 - c[1], x: (q.p[15][0] + q.p[16][0]) / 2 - c[0], w: q.p[16][0] - q.p[15][0], sh: q.p[6][0] - q.p[5][0] }); } if (G.length < 12) return o;
    // 腳踝離地的高度。起跳前腳跟先抬、落地時腳尖先著地，所以門檻抓在腳跟抬起的高度
    const peak = G.filter(q => q.t > t0 - .25 && q.t < t0 + .4).reduce((a, b) => b.y < a.y ? b : a, G[0]), base = (a, b) => { const y = G.filter(q => q.t > a && q.t < b).map(q => q.y).sort((x, z) => x - z); return y.length > 2 ? y[Math.floor(y.length * .6)] : null; }, g0 = base(peak.t - .55, peak.t - .22), g1 = base(peak.t + .22, peak.t + .55); if (g0 == null || g1 == null) return o;
    const H0 = (g0 - peak.y) / cm, H1 = (g1 - peak.y) / cm; o.hop = [H0, H1]; if (Math.min(H0, H1) < LIFT * 1.6) return o; const pi = G.indexOf(peak); let i = pi, j = pi;
    while (i > 0 && (g0 - G[i].y) / cm > LIFT) i--; while (j < G.length - 1 && (g1 - G[j].y) / cm > LIFT) j++; const cross = (a, b, g) => { const u = (g - a.y) / cm, v = (g - b.y) / cm; return Math.abs(v - u) < 1e-6 ? b.t : a.t + (b.t - a.t) * Math.max(0, Math.min(1, (LIFT - u) / (v - u))); };
    if (i === pi || j === pi || G[i + 1].t - G[i].t > .1 || G[j].t - G[j - 1].t > .1) return o; o.up = cross(G[i], G[i + 1], g0) + .04; o.down = cross(G[j], G[j - 1], g1) + .04; if (o.down - o.up < .12 || o.down - o.up > .8) { delete o.up; delete o.down; return o; }
    const still = (a, b) => { const s = G.filter(q => q.t > a && q.t < b); if (s.length < 3) return null; const x = s.map(q => q.x), m = mid(x); return mid(x.map(v => Math.abs(v - m))) < 3 * cm ? { x: m, w: mid(s.map(q => q.w)), sh: mid(s.map(q => q.sh)) } : null; }; // 腳還在踏步就不算
    const A = still(o.up - .32, o.up - .12), B = still(o.down + .02, o.down + .18); if (A) o.stand = A; if (A && B && ref) o.drift = (B.x - A.x) / cm; return o;
  }
  const LIFT = 7;
  // 籃框在畫面的哪一邊：投籃時手一直在身體前面。出手那一刻手在頭頂正上方，只看一格會看反，所以看前後半秒；看不出來就是 0
  function facing(f, t0) {
    const a = f.filter(q => Math.abs(q.t - t0) < .5 && seen(q.p, 5, 6) > .2).flatMap(({ p }) => [9, 10].filter(i => p[i][2] > .2).map(i => (p[i][0] - (p[5][0] + p[6][0]) / 2) / (torso(p) || 1))); if (a.length < 6) return 0; const m = mid(a); return Math.abs(m) > .15 ? Math.sign(m) : 0;
  }
  // 屈膝、出手前手肘、出手時間和雙裝置用同一套算法。看得出前後還是左右，要看鏡頭在側面還是正前、正後方
  function analyse(raw, t0, right, cams) {
    const f = smooth(raw.filter(q => q.t > t0 - 1.5 && q.t < t0 + 1.6)); if (f.filter(q => q.t <= t0 + .05).length < 5) return null;
    const body = f.filter(q => seen(q.p, 5, 6, 11, 12) > .25), T = mid(body.map(q => torso(q.p))) || 1, m = Duo.angles(f, t0, right, T * 3.4); if (!m) return null; const o = {}, arm = pickArm(f.filter(q => Math.abs(q.t - t0) < .35), right);
    // 轉身不夠側的時候，畫面上的角度不是真的角度，就不報手肘和身體傾斜
    const turn = body.length > 4 ? mid(body.filter(q => q.t > t0 - 1.1 && q.t < t0 + .2).map(({ p }) => Math.abs(p[5][0] - p[6][0]) / torso(p))) : .5, side = turn < .38, face = turn > .58;
    if (m.r) o.r = +m.r.toFixed(2); if (m.knee > 0 && m.knee < (m.side ? 130 : 100)) o.k = Math.round(m.knee); if (side) o.side = 1; if (face) o.face = 1;
    const W = f.map(q => [5, 6].map(i => q.p[i + 4]).sort((a, b) => a[1] - b[1])[0]), at = f.reduce((b, q, i) => Math.abs(q.t - t0) < Math.abs(f[b].t - t0) ? i : b, 0);
    // 手舉著多久：手腕掉到臉和肩膀中間以下就算放下
    const low = f.map((q, i) => W[i][1] > q.p[0][1] * .5 + (q.p[5][1] + q.p[6][1]) * .25), end = f.findIndex((q, i) => { if (q.t <= t0 + .05 || !low[i]) return false; const n = low.filter((_, j) => j >= i && f[j].t < q.t + .2); return n.filter(Boolean).length > n.length * .75; }); if (end > 0) o.h = +(f[end].t - t0).toFixed(2); else if (f.at(-1).t - t0 > 1.4) o.h = +Math.min(1.5, f.at(-1).t - t0).toFixed(2);
    // 出手比跳到最高點早或晚：看髖部，不會被小腿往後勾影響
    const J = f.filter(q => Math.abs(q.t - t0) < .5 && seen(q.p, 11, 12) > .3).map(q => [q.t, (q.p[11][1] + q.p[12][1]) / 2]), foot = f.filter(q => seen(q.p, 15, 16) > .3).map(q => (q.p[15][1] + q.p[16][1]) / 2).sort((a, b) => a - b);
    if (J.length > 8 && foot.length > 8 && foot[Math.floor(foot.length * .8)] - foot[1] > .14 * T) { const y = J.map((q, i) => avg(J.slice(Math.max(0, i - 1), i + 2).map(z => z[1]))), i = y.indexOf(Math.min(...y)); if (i > 0 && i < y.length - 1) o.j = +(t0 - J[i][0]).toFixed(2); }
    const near = f.filter(q => Math.abs(q.t - t0) < .07), F = feet(f, t0, cams, turn), dir = facing(f, t0), rt = Math.sign(mid(body.map(({ p }) => p[6][0] - p[5][0]))) || 1; // dir：籃框在畫面哪一邊；rt：投籃者的右手邊在畫面哪一邊
    const tilt = near.filter(q => seen(q.p, 5, 6, 11, 12) > .25).map(({ p }) => Math.atan2((p[5][0] + p[6][0] - p[11][0] - p[12][0]) / 2, (p[11][1] + p[12][1] - p[5][1] - p[6][1]) / 2) * 180 / Math.PI), way = side ? dir : face ? rt : 0;
    if (tilt.length && way) o[side ? 'l' : 's'] = Math.round(way * mid(tilt)); if (F.up != null) o.u = +(t0 - F.up).toFixed(2); if (F.drift != null && way) o[side ? 'df' : 'ds'] = Math.round(way * F.drift); if (F.stand && face) o.w = +(Math.abs(F.stand.w) / Math.abs(F.stand.sh)).toFixed(2);
    if (side) {
      const up = f.filter(q => q.t > t0 - .6 && q.t < t0 && q.p[arm[2]][1] < q.p[arm[0]][1] + .15 * T && seen(q.p, ...arm) > .15).map(q => angle(q.p, ...arm)), bend = Math.min(...up.map((v, i) => mid([up[i - 1] ?? v, v, up[i + 1] ?? v]))); if (up.length > 2 && bend > 45) o.e = Math.round(bend);
      const ext = f.filter(q => q.t > t0 - .04 && q.t < t0 + .22 && seen(q.p, ...arm) > .2).map(q => angle(q.p, ...arm)); if (ext.length > 1) o.x = Math.round(ext.sort((p, q) => q - p)[1]);
    }
    // 幾個關鍵時刻，回放時可以直接跳過去
    const pre = f.slice(0, at + 1), legs = pre.filter(q => q.t > t0 - 1.1 && seen(q.p, 13, 14) > .2); if (legs.length) { const hip = legs.map(q => (q.p[11][1] + q.p[12][1]) / 2); o.dip = +(legs[hip.indexOf(Math.max(...hip))].t - t0).toFixed(2); }
    const set = pre.filter(q => q.t > t0 - .6 && [5, 6].some(i => q.p[i + 4][1] < q.p[i][1])); if (set.length) { const v = set.map(q => angle(q.p, ...arm)); o.set = +(set[v.indexOf(Math.min(...v))].t - t0).toFixed(2); }
    return o;
  }

  // ================= 跟人 =================
  const SZ = 192;
  function around(p, b) { // p 是 0–1 的小圖座標
    if ([5, 6, 11, 12].reduce((s, i) => s + p[i][2], 0) / 4 < .3) return null; const a = p.filter(q => q[2] > .25); if (a.length < 9) return null;
    const X = a.map(q => q[0]), Y = a.map(q => q[1]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), tall = Math.max(y1 - y0, x1 - x0); if (tall < .2) return null;
    const s = tall * b.s * 1.6; return { x: b.x + (x0 + x1) / 2 * b.s - s / 2, y: b.y + (y0 + y1) / 2 * b.s - s * .52, s };
  }
  // file：每一格都要看，跟不上就讓影片等；現場則先看最新的一格，投完再把漏掉的補看
  function tracker({ el, file, right, shot, hold = () => {} }) {
    const K = { box: null, last: null, frames: [], done: -9, size: 0, right, cams: [] }, pool = []; let busy = 0, probe = null, miss = 0, dead = false, scan = -9;
    const dim = () => [el.videoWidth, el.videoHeight];
    // src：自己解碼的影格 { f, r }，沒有就從正在播的畫面裁
    const cut = (b, src) => {
      const cv = pool.pop() || Object.assign(document.createElement('canvas'), { width: SZ, height: SZ }), c = cv.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#000'; c.fillRect(0, 0, SZ, SZ);
      if (src) { c.save(); c.scale(SZ / b.s, SZ / b.s); c.translate(-b.x, -b.y); Engine.paint(c, src.f, src.r, ...dim()); c.restore(); } else c.drawImage(el, b.x, b.y, b.s, b.s, 0, 0, SZ, SZ); return cv;
    };
    // 背景小圖：一秒約 12 張，用來看鏡頭有沒有動
    const snap = (t, src) => { const C = K.cams; if (C.length && t - C.at(-1).t < .075 && t >= C.at(-1).t) return; const [W, H] = dim(); if (!W) return; C.push(tiny(c => src ? Engine.paint(c, src.f, src.r, W, H) : c.drawImage(el, 0, 0, W, H), W, H, t)); while (C[0].t < t - 6) C.shift(); };
    // 還沒找到人：整個畫面分幾塊各看一次，挑最大的那個
    async function look(pt, src) {
      if (probe || !Pose.ready) return; probe = 1; const [w, h] = dim(), m = Math.min(w, h), n = Math.max(1, Math.ceil((Math.max(w, h) / m - 1) / .4) + 1), wins = [];
      if (pt) for (const k of [.45, .75]) wins.push({ x: pt[0] - m * k / 2, y: pt[1] - m * k / 2, s: m * k }); else for (let i = 0; i < n; i++) { const o = n > 1 ? (Math.max(w, h) - m) * i / (n - 1) : 0; wins.push({ x: w > h ? o : 0, y: w > h ? 0 : o, s: m }); }
      const all = wins.map(b => [b, cut(b, src)]); let best = null;
      for (const [b, cv] of all) { try { const q = around(await Pose.points(cv), b); if (q) { const score = pt ? -Math.hypot(q.x + q.s / 2 - pt[0], q.y + q.s / 2 - pt[1]) : q.s; if (!best || score > best[0]) best = [score, q]; } } catch (e) { console.warn('look', e); } pool.push(cv); }
      if (best && !dead) { K.box = best[1]; miss = 0; } probe = null; return !!best;
    }
    function frame(t) {
      if (dead || !Pose.ready || !el.videoWidth) return; const F = K.frames;
      if (!K.box) { if (file) { hold(true); look().then(() => hold(false)); } else if (t - scan > .3) { scan = t; look(); } return; }
      if (F.length && t - F.at(-1).t < .026) return; F.push({ t, b: { ...K.box }, cv: cut(K.box) }); snap(t);
      while (F.length && F[0].t < t - 6) { const f = F.shift(); if (f.cv && !f.go) pool.push(f.cv); }
      if (file && K.wait > 10) hold(true); pump();
    }
    const todo = f => f.cv && !f.go;
    function pick() {
      const F = K.frames; if (file) return F.find(todo); const n = F.at(-1); if (n && todo(n)) return n;
      return K.fill && F.find(f => todo(f) && f.t > K.fill[0] && f.t < K.fill[1]);
    }
    // 一格的骨架算好了：記下來，把框移到人現在的位置
    function take(f, p) {
      const q = around(p, f.b), old = K.box; pool.push(f.cv); f.cv = null; f.go = 0;
      if (q) f.p = p.map(z => [f.b.x + z[0] * f.b.s, f.b.y + z[1] * f.b.s, z[2]]);
      if (!K.last || f.t >= K.last.t) {
        if (q && !(old && Math.hypot(q.x + q.s / 2 - old.x - old.s / 2, q.y + q.s / 2 - old.y - old.s / 2) > old.s * .45)) { K.box = q; K.last = f; miss = 0; } else { f.p = null; if (++miss > 8) { K.box = null; miss = 0; } }
      }
      check();
    }
    // 自己解碼的影片照順序看：這一格的框固定用前兩格算出來的，不管電腦快或慢，每次結果都一樣
    let one = null, two = null; async function step(t, src) { // one、two：前一格、前兩格算完時的框
      let b = await (two || one); if (dead) return; const F = K.frames;
      if (!b) { await one; one = two = null; while (probe) await new Promise(r => setTimeout(r, 10)); if (!K.box && !(t - scan < .15)) { scan = t; await look(null, src); } b = K.box; if (!b || dead) return; }
      const f = { t, b: { ...b }, cv: cut(b, src), go: 1 }, was = one; F.push(f); snap(t, src); while (F[0].t < t - 6) F.shift(); two = one;
      one = Promise.all([Pose.points(f.cv).catch(e => { console.warn('form', e); return null; }), was]).then(([p]) => { if (p) take(f, p); else f.cv = null; return K.box; });
    }
    async function pump() {
      if (busy > (file ? 1 : 0) || dead) return; const f = pick(); if (!f) return; busy++; f.go = 1;
      try {
        take(f, await Pose.points(f.cv));
      } catch (e) { console.warn('form', e); f.cv = null; } busy--; if (file && K.wait < 4) hold(false); pump();
    }
    function check(end) {
      const F = K.frames, now = F.at(-1)?.t; if (now == null) return; const tr = F.filter(f => f.p), last = tr.at(-1)?.t ?? 0;
      if (!K.hit) { const s = detect(tr.filter(f => f.t > K.done - .3), K.right).find(s => s.t > K.done + 1 && (end || last > s.t + .35)); if (s) { K.hit = s; K.fill = [s.t - 1.5, s.t + 1.55]; } }
      if (!K.hit) return; const t = K.hit.t, [a, b] = K.fill, f = tr.filter(q => q.t > t), fell = q => Math.min(q.p[9][1], q.p[10][1]) > (q.p[0][1] * .5 + (q.p[5][1] + q.p[6][1]) * .25), down = f.find((q, i) => q.t > t + .3 && fell(q) && f.slice(i, i + 5).length > 4 && f.slice(i, i + 5).every(fell)); // 要連續幾格都放下，一格看錯不算
      if (!end && !(last > t + 1.55 || down && last > t + .8)) return; if (!end && !file && now < t + 5 && F.some(q => q.cv && q.t > a && q.t < (down && !file ? Math.min(b, down.t + .3) : b))) return; // 漏掉的還沒補完
      // 補完後的格子比較密，再看一次出手在哪一格
      const fine = detect(tr.filter(q => q.t > t - 1.6 && q.t < t + .8), K.right).reduce((z, q) => Math.abs(q.t - t) < Math.abs(z - t) ? q.t : z, t + .35), t0 = Math.abs(fine - t) < .3 ? fine : t;
      K.done = t0; K.hit = K.fill = null; const use = tr.filter(q => q.t > t0 - 1.5 && q.t < t0 + 1.6), m = analyse(use, t0, K.right, mask(K.cams, use)); if (m) shot(t0, use, m);
      if (end) check(true);
    }
    Object.defineProperty(K, 'wait', { get: () => K.frames.filter(f => f.cv).length });
    Object.assign(K, { frame, look, step, async end() { await one; for (let i = 0; i < 400 && K.frames.some(f => f.cv && (file || K.fill && f.t > K.fill[0])); i++) { pump(); await new Promise(r => setTimeout(r, 25)); } check(true); dead = true; }, stop() { dead = true; } }); return K;
  }

  // ================= 存檔 =================
  // 數字存 localStorage；每一球的骨架和影片存 IndexedDB。骨架每球一行：n 是第幾行，x、y 是畫面高度的千分之幾
  const all = (() => { try { return JSON.parse(localStorage.getItem('hh:forms')) || {}; } catch { return {}; } })();
  const put = () => { try { localStorage.setItem('hh:forms', JSON.stringify(all)); return true; } catch { return false; } };
  const save = s => { s.up = Math.max(Date.now(), (s.up || 0) + 1); all[s.id] = s; Store.mark('form:' + s.id); if (!put()) toast(_('This browser is out of space.', '這個瀏覽器的空間不夠。')); };
  const list = () => Object.values(all).sort((a, b) => b.start - a.start);
  const remove = id => { delete all[id]; put(); Store.mark('form:' + id, true); Clips.remove(id); Clips.remove(id + 'p'); };
  const pack = (n, tr, t0, H) => new Blob([JSON.stringify([n, ...tr.filter(f => f.t < t0 + 1.2).map(f => [Math.round((f.t - t0) * 1000), ...f.p.flatMap(q => [Math.round(q[0] / H * 1000), Math.round(q[1] / H * 1000), Math.round(q[2] * 9)])])]) + '\n']);
  const tracks = async id => { const b = await Clips.get(id + 'p'), m = new Map(); if (b) for (const l of (await b.text()).split('\n')) try { const [n, ...a] = JSON.parse(l); m.set(n, a.map(q => ({ t: q[0] / 1000, p: Array.from({ length: 17 }, (_, i) => [q[1 + i * 3], q[2 + i * 3], q[3 + i * 3] / 9]) }))); } catch {} return m; };
  // 匯入的備份不可信，逐欄檢查
  const NUM = ['t', 'n', 'r', 'k', 'e', 'x', 'l', 's', 'h', 'j', 'u', 'w', 'df', 'ds', 'dip', 'set'], num = v => typeof v === 'number' && isFinite(v);
  const clean = s => {
    if (!s || typeof s.id !== 'string' || !/^f[\w-]{1,40}$/.test(s.id) || !num(s.start) || !Array.isArray(s.shots)) return null;
    return { id: s.id, start: s.start, up: num(s.up) ? s.up : s.start, secs: num(s.secs) ? s.secs : 0, right: s.right ? 1 : 0, name: typeof s.name === 'string' ? s.name.slice(0, 30) : '', asp: num(s.asp) && s.asp > .2 && s.asp < 5 ? s.asp : 16 / 9, src: s.src === 'file' ? 'file' : 'camera', ...(num(s.dt) ? { dt: s.dt } : {}), ...(s.duo ? { duo: 1 } : {}), ...(s.six ? { six: 1 } : {}),
      shots: s.shots.slice(0, 2000).filter(q => q && num(q.t)).map(q => { const o = {}; for (const k of NUM) if (num(q[k])) o[k] = q[k]; if (q.side) o.side = 1; if (q.face) o.face = 1; if (q.m === 0 || q.m === 1) o.m = q.m; return o; }) };
  };
  const restore = a => { let n = 0; for (const s of (Array.isArray(a) ? a : []).map(clean)) if (s && (!all[s.id] || s.up > all[s.id].up)) { all[s.id] = s; Store.mark('form:' + s.id); n++; } if (n && !put()) throw new Error('full'); return n; };

  // 錄影：和一般練習同樣的格式和流量
  function record(ms, id) {
    if (!self.MediaRecorder) return null; const type = [...(self.GestureEvent ? ['video/mp4'] : ['video/mp4;codecs=avc1.640028']), 'video/webm;codecs=vp8', 'video/mp4', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    try {
      const r = new MediaRecorder(ms, { mimeType: type, videoBitsPerSecond: 2500000 }), saves = []; let n = 0; r.ondataavailable = e => { if (e.data.size) saves.push(Clips.add(id, n++, e.data).catch(x => console.warn('clip', x))); };
      r.onerror = e => { console.warn('rec', e.error); toast(_('Recording stopped.', '錄影中斷了。')); }; r.start(4000);
      return { t: performance.now() / 1000, stop: () => new Promise(ok => { if (r.state === 'inactive') return ok(); r.onstop = ok; r.stop(); }).then(() => Promise.all(saves)) };
    } catch (e) { console.warn('rec', e); return null; }
  }

  // ================= 每一項怎麼顯示 =================
  // noise：從影片推估本來就會有的誤差，差得比這個多才說不穩定
  const ITEMS = () => [
    { k: 'k', name: _('Knee bend', '膝蓋彎曲'), un: '°', noise: 7, tip: _('At the lowest point. 0° is a straight leg', '蹲到最低時彎多少，腿打直是 0°') },
    { k: 'e', name: _('Elbow before release', '出手前手肘'), un: '°', noise: 9, tip: _('Tightest elbow angle while the ball is up', '舉球時手肘彎得最多的角度') },
    { k: 'x', name: _('Elbow after release', '出手後手肘'), un: '°', noise: 14, tip: _('180° is a fully straight arm', '手臂完全打直是 180°') },
    { k: 'l', name: _('Body lean', '身體傾斜'), un: '°', noise: 4, tip: _('At release. Plus is forward, minus is back', '出手瞬間，正數往前、負數往後') },
    { k: 's', name: _('Sideways tilt', '身體歪斜'), un: '°', noise: 3, tip: _('Filmed from the front or back. Plus is to your right, minus is to your left', '正面或背面拍才有。正數往右歪、負數往左歪') },
    { k: 'r', name: _('Release time', '出手時間'), un: _(' s', ' 秒'), fix: 2, noise: .12, tip: _('From the lowest hand position to release', '手在最低點到球離手') },
    { k: 'h', name: _('Follow-through', '出手後停留'), un: _(' s', ' 秒'), fix: 1, noise: .15, tip: _('How long your hand stays up at head height, up to 1.5 s', '手停在頭的高度多久，最多算到 1.5 秒') },
    { k: 'u', name: _('Take-off to release', '起跳到出手'), un: _(' s', ' 秒'), fix: 2, noise: .06, tip: _('From your feet leaving the floor to the ball leaving your hand', '腳離地到球離手隔多久') },
    { k: 'j', name: _('Release vs. jump peak', '出手和跳躍最高點'), un: _(' s', ' 秒'), fix: 2, noise: .07, tip: _('Minus is before the peak, plus is after', '負數是到最高點前就出手，正數是之後') },
    { k: 'df', name: _('Landing, front to back', '落地前後偏移'), un: _(' cm', ' 公分'), noise: 8, tip: _('Take-off spot to landing spot. Plus is toward the hoop. About right for a height near 175 cm', '從起跳到落地移了多少，正數往籃框。以身高約 175 公分估算') },
    { k: 'ds', name: _('Landing, side to side', '落地左右偏移'), un: _(' cm', ' 公分'), noise: 6, tip: _('Filmed from the front or back. Plus is to your right', '正面或背面拍才有，正數往你的右邊。以身高約 175 公分估算') },
    { k: 'w', name: _('Stance width', '雙腳站寬'), un: _('× shoulders', ' 倍肩寬'), fix: 1, noise: .2, tip: _('Filmed from the front or back. Distance between your ankles just before take-off', '正面或背面拍才有。起跳前兩腳腳踝的距離') },
  ];
  // 動作一致度：每一球跟自己這次的中位數比。差在量測誤差以內不扣分，超過才扣；少於 5 球或能比的項目不到 3 個就不給分
  function steady(s) {
    const its = ITEMS().filter(i => /^(k|e|l|s|h|j|w|df|ds)$/.test(i.k)).map(i => { const v = s.shots.map(q => q[i.k]).filter(z => z != null); return v.length > 4 && { i, m: mid(v) }; }).filter(Boolean), out = new Map(); if (its.length < 3) return out;
    for (const q of s.shots) { const d = its.filter(({ i }) => q[i.k] != null).map(({ i, m }) => ({ i, d: (q[i.k] - m) / i.noise, v: q[i.k] - m })); if (d.length < 3) continue; const w = d.reduce((a, b) => Math.abs(b.d) > Math.abs(a.d) ? b : a); out.set(q, { v: Math.round(avg(d.map(z => 100 * Math.exp(-Math.max(0, Math.abs(z.d) - 1) * .5)))), off: Math.abs(w.d) > 1.5 ? w : null }); }
    return out.size > 4 ? out : new Map();
  }
  const show = (it, v) => (v > 0 && /^(l|j|s|df|ds)$/.test(it.k) ? '+' : '') + v.toFixed(it.fix || 0), sd = a => { const m = avg(a); return Math.sqrt(avg(a.map(v => (v - m) ** 2))); };
  const offBy = z => { const n = Math.abs(z.v).toFixed(z.i.fix || 0) + z.i.un; return _(`${z.i.name}: ${n} ${z.v > 0 ? 'more' : 'less'} than usual`, `${z.i.name}比平常${z.v > 0 ? '多' : '少'} ${n}`); };
  const line = q => ITEMS().filter(i => /^(k|e|r|u|h)$/.test(i.k) && q[i.k] != null).map(i => `${i.name} ${show(i, q[i.k])}${i.un}`).join(' · ');

  // ================= 骨架 =================
  const BONES = [[5, 6], [11, 12], [5, 11], [6, 12], [5, 7], [7, 9], [6, 8], [8, 10], [11, 13], [13, 15], [12, 14], [14, 16]];
  function bones(c, p, at, w, right, deg, S = ARM(right)) {
    c.lineCap = c.lineJoin = 'round';
    for (const pass of [0, 1]) for (const [a, b] of BONES) { if (seen(p, a, b) < .15 || deg && Math.max(a, b) < 11 && Math.min(a, b) > 4 && b > 6 && !S.includes(b) && seen(p, a, b) < .3) continue; c.strokeStyle = pass ? S.includes(a) && S.includes(b) ? '#ff6b30' : '#fff' : '#000a'; c.lineWidth = pass ? w : w + 3; c.beginPath(); c.moveTo(...at(p[a])); c.lineTo(...at(p[b])); c.stroke(); }
    const neck = [(p[5][0] + p[6][0]) / 2, (p[5][1] + p[6][1]) / 2]; if (p[0][2] > .15) { c.strokeStyle = '#fff'; c.lineWidth = w; c.beginPath(); c.moveTo(...at(neck)); c.lineTo(...at(p[0])); c.stroke(); }
    if (!deg) return; const leg = seen(p, 11, 13, 15) > seen(p, 12, 14, 16) ? [11, 13, 15] : [12, 14, 16]; c.font = `700 ${Math.max(14, w * 5.5)}px "Barlow","Noto Sans TC",sans-serif`; c.textAlign = 'left';
    for (const j of [S, leg]) if (seen(p, ...j) > .2) { const [x, y] = at(p[j[1]]), t = Math.round(angle(p, ...j)) + '°'; c.lineWidth = 5; c.strokeStyle = '#000c'; c.strokeText(t, x + w * 3, y + 5); c.fillStyle = '#fff'; c.fillText(t, x + w * 3, y + 5); }
  }
  // 時間 t 的骨架，前後兩格內插
  function poseAt(tr, t) {
    if (!tr?.length || t < tr[0].t - .06 || t > tr.at(-1).t + .06) return null; let i = tr.findIndex(f => f.t >= t); if (i < 0) i = tr.length - 1; const b = tr[i], a = tr[Math.max(0, i - 1)]; if (b.t - a.t > .25) return null; const u = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 1;
    return b.p.map((q, k) => [a.p[k][0] + (q[0] - a.p[k][0]) * u, a.p[k][1] + (q[1] - a.p[k][1]) * u, Math.min(a.p[k][2], q[2])]);
  }
  // 每一球出手瞬間疊在一起：線越集中，動作越一致
  function overlay(s, T) {
    const R = ARM(!!s.right), P = s.shots.map(q => [q, poseAt(T.get(q.n), 0)]).filter(q => q[1] && q[0].side === (s.shots.filter(z => z.side).length > 2 ? 1 : q[0].side)); if (P.length < 2) return '';
    const N = P.map(([q, p]) => { const hx = (p[11][0] + p[12][0]) / 2, hy = (p[11][1] + p[12][1]) / 2, k = 70 / torso(p), d = facing(T.get(q.n), 0) || Math.sign(p[R[2]][0] - (p[5][0] + p[6][0]) / 2) || 1; return { m: q.m, p: p.map(z => [150 + d * (z[0] - hx) * k, 190 + (z[1] - hy) * k, z[2]]) }; });
    const mean = N[0].p.map((_, i) => [0, 1].map(k => mid(N.map(n => n.p[i][k])))), path = p => [...BONES, 0].map(b => b ? `M${p[b[0]].slice(0, 2).map(v => v.toFixed(1))}L${p[b[1]].slice(0, 2).map(v => v.toFixed(1))}` : `M${((p[5][0] + p[6][0]) / 2).toFixed(1)},${((p[5][1] + p[6][1]) / 2).toFixed(1)}L${p[0].slice(0, 2).map(v => v.toFixed(1))}`).join('');
    return `<svg class="ov" viewBox="0 0 300 340" role="img" aria-label="${_('Release poses of every shot, overlaid', '每一球出手姿勢疊圖')}">${N.map(n => `<path d="${path(n.p)}" stroke="${n.m === 0 ? '#3a9bc0' : '#ff7a45'}" stroke-width="2.5" opacity="${Math.max(.15, Math.min(.5, 3 / N.length)).toFixed(2)}"/>`).join('')}<path d="${path(mean)}" stroke="#fff" stroke-width="4"/></svg>`;
  }

  // ================= 拍攝／匯入 =================
  let A = null; const E = q => document.querySelector(q);
  const say = t => { const m = E('#msg'); if (m) { m.hidden = !t; m.textContent = t || ''; } };
  async function open(src, file, old) {
    if (A || Live.on) return; const right = old ? !!old.right : handOf(); let ms = null;
    const a = A = { src, s: old ? { ...old, six: 1, shots: [] } : { id: uid('f'), start: Date.now(), secs: 0, right: right ? 1 : 0, name: Store.cfg.fname || '', src, six: 1, shots: [] }, old, face: 'environment', n: 0, ok: 0, puts: [] };
    const el = E('#live'); el.hidden = false; el.className = 'fm'; document.body.style.overflow = 'hidden';
    el.innerHTML = `<div class="bar1"><span id="clock" class="num">0:00</span><button id="fFlip" ${src === 'file' ? 'hidden' : ''}>${_('Flip camera', '切換前後鏡頭')}</button><button id="fX">${_('Close', '關閉')}</button></div><div id="stage"><video id="vid" playsinline muted></video><canvas id="ov"></canvas><p id="msg" hidden></p></div>
    <div id="side"><div id="fReady"><h2>${src === 'file' ? _('Checking your video', '分析影片中') : _('Set the phone at your side', '把手機放在你的側面')}</h2><ul class="can" id="fCan"></ul>${src === 'file' ? '' : `<button class="pri" id="fGo">${_('Start', '開始')}</button>`}</div><div id="fRun" hidden><div id="score"><b class="num" id="fN">0</b><span class="mut">${_('shots', '球')}</span></div><div id="fLast" class="mut">${_('Just shoot. Each shot is found automatically.', '直接投就好，每一球會自動抓出來。')}</div></div><div class="ctl"><button id="bEnd" hidden>${_('Finish', '結束')}</button></div></div>`;
    try { a.audio = new (self.AudioContext || self.webkitAudioContext)(); a.audio.resume(); } catch {}
    E('#fX').onclick = close; E('#bEnd').onclick = finish; if (E('#fGo')) E('#fGo').onclick = begin; E('#fFlip').onclick = () => { a.face = a.face === 'user' ? 'environment' : 'user'; cam(a); };
    E('#stage').onpointerdown = ev => { if (!a.K || !a.asp) return; const r = E('#ov').getBoundingClientRect(), [x, y, w] = fit(r.width, r.height, a.asp), k = E('#vid').videoWidth / w; let px = (ev.clientX - r.left - x) * k; if (a.flip) px = E('#vid').videoWidth - px; a.K.look([px, (ev.clientY - r.top - y) * k]); };
    navigator.wakeLock?.request('screen').then(w => { if (A === a) a.wake = w; else w.release(); }).catch(() => {});
    say(_('Loading…', '載入中…')); const pose = Pose.load().then(() => 1, () => 0), v = E('#vid');
    if (src === 'camera') { if (!await cam(a)) return; }
    else {
      a.file = file; v.src = a.url = URL.createObjectURL(file); const ok = await new Promise(r => { v.onloadeddata = () => r(1); v.onerror = () => r(0); v.load(); }); if (A !== a) return;
      if (!ok) { close(); return toast(_('This video format can’t be played. Use MP4 or MOV.', '這個影片格式無法播放，請改用 MP4 或 MOV。')); }
      await new Promise(r => { v.onseeked = r; setTimeout(r, 1500); v.currentTime = .01; }); const reel = await Reel.open(file, v); if (A !== a) return reel?.close(); a.reel = reel;
    }
    const up = await pose; if (A !== a) return; if (!up) { close(); return toast(_('Form analysis couldn’t load. Check your connection and try again.', '姿勢分析載入失敗，請檢查網路再試一次。')); }
    say(''); if (src === 'file') { a.asp = v.videoWidth / v.videoHeight; a.K = track(a, v); begin(); } loop(a, v);
  }
  const track = (a, v) => Object.assign(tracker({ el: v, file: a.src === 'file', right: !!a.s.right, shot: (t, tr, m) => got(a, t, tr, m), hold: on => { if (a.held === on || a.ending) return; a.held = on; on ? v.pause() : v.play().catch(() => {}); } }), {});
  async function cam(a) {
    a.ms?.getTracks().forEach(t => t.stop()); let ms; const size = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, min: 24 } };
    try { ms = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: a.face }, ...size } }); } catch (e) { ms = e.name === 'OverconstrainedError' ? await navigator.mediaDevices.getUserMedia({ video: true }).catch(() => null) : null; }
    if (A !== a) { ms?.getTracks().forEach(t => t.stop()); return false; }
    if (!ms) { close(); toast(_('The camera is off. Allow it in your browser, or import a video.', '鏡頭沒有開啟。請在瀏覽器允許使用鏡頭，或改用匯入影片。')); return false; }
    a.ms = ms; const v = E('#vid'); v.srcObject = ms; await v.play().catch(() => {}); if (A !== a) return false; a.flip = a.face === 'user'; E('#stage').classList.toggle('mir', a.flip); a.K?.stop(); a.K = track(a, v); return true;
  }
  const fit = (w, h, asp) => w / h > asp ? [(w - h * asp) / 2, 0, h * asp, h] : [0, (h - w / asp) / 2, w, w / asp];
  function begin() {
    const a = A; if (!a) return; if (a.src === 'camera') { a.rec = record(a.ms, a.s.id); a.t0 = a.rec?.t ?? performance.now() / 1000; a.K.done = a.t0; E('#fFlip').hidden = true; navigator.storage?.persist?.().catch(() => {}); thumb(a); }
    else { const v = E('#vid'); a.t0 = 0; v.onended = finish; if (a.reel) a.fed = feed(a, v); v.play().catch(() => {}); }
    a.run = true; E('#live').classList.add('rec'); E('#fReady').hidden = true; E('#fRun').hidden = E('#bEnd').hidden = false; E('#fX').hidden = a.src === 'camera';
  }
  function thumb(a) { const v = E('#vid'), c = document.createElement('canvas'); c.width = 344; c.height = Math.round(344 * v.videoHeight / v.videoWidth) || 194; c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); Clips.thumb(a.s.id, c.toDataURL('image/jpeg', .7)).catch(() => {}); }
  // 匯入的影片自己一格一格解碼，畫面播到哪裡就看到哪裡
  async function feed(a, v) {
    let at = 0; const on = () => A === a && a.reel, to = () => a.ending ? a.until : v.ended ? 1e9 : v.currentTime + .05;
    try {
      for await (const q of a.reel.from(0)) try { while (on() && q.t > to()) { if (a.ending) return; await new Promise(r => setTimeout(r, 6)); } if (!on()) return; await a.K.step(q.t, q); a.at = at = q.t; a.fedT = performance.now(); } finally { q.f.close(); }
    } catch (e) { if (on()) unreel(a, v, e, at); }
  }
  function unreel(a, v, e, t) { console.warn('reel', e); a.reel?.close(); a.reel = a.fed = null; if (a.ending) return; a.pt = null; v.currentTime = t; v.play().catch(() => {}); }
  function loop(a, v) {
    const on = (now, m) => {
      if (A !== a || a.ending) return; const t = a.src === 'file' ? m.mediaTime : (m.captureTime > now - 500 && m.captureTime <= now + 50 ? m.captureTime : now) / 1000; a.now = t; a.asp = v.videoWidth / v.videoHeight; if (a.reel) { draw(a, v); return next(); }
      if (a.src === 'file' && a.pt != null && t > a.pt) { // 畫面播得比看得快就會漏格：漏了就放慢，一陣子沒漏再加快
        const d = t - a.pt; a.gap = Math.min(a.gap || 1, Math.max(.008, d)); if (d > Math.max(.026, a.gap) * 1.7 && d < .5) { v.playbackRate = Math.max(.2, v.playbackRate * .8); a.ok = 0; } else if (++a.ok > 60 && v.playbackRate < 1) { v.playbackRate = Math.min(1, v.playbackRate * 1.2); a.ok = 0; }
      } a.pt = t;
      if (a.src === 'camera' && !a.run) a.K.done = t; a.K.frame(t); draw(a, v); next();
    }, next = () => v.requestVideoFrameCallback ? v.requestVideoFrameCallback(on) : requestAnimationFrame(n => { if (A !== a) return; if (v.currentTime === a.ct) return next(); a.ct = v.currentTime; on(n, { mediaTime: v.currentTime }); });
    next(); a.tick = setInterval(() => { if (A !== a) return; if (a.reel && a.run && !a.ending) { const lag = v.currentTime - (a.at || 0); if (lag > .3 && performance.now() - (a.fedT ||= performance.now()) > 8000) unreel(a, v, 'stuck', a.at || 0); else Reel.pace(v, a, lag); } if (a.beat = !a.beat) check(a, v); }, 250);
  }
  function draw(a, v) {
    const cv = E('#ov'); if (!cv) return; const d = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    const c = cv.getContext('2d'), [x, y, bw] = fit(w, h, a.asp), k = bw / v.videoWidth; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); const f = a.K.last; if (f?.p && a.now - f.t < .5) bones(c, f.p, q => [x + q[0] * k, y + q[1] * k], 4, !!a.s.right);
  }
  // 站的位置對不對：全身有沒有入鏡、是不是側面
  function check(a, v) {
    const secs = a.run ? Math.max(0, (a.now || 0) - a.t0) : 0; a.s.secs = Math.round(secs); E('#clock').textContent = clock(secs); if (a.ending) return;
    if (a.src === 'file') { const p = v.duration && isFinite(v.duration) ? Math.min(99, Math.round(v.currentTime / v.duration * 100)) : null; say(!a.K.box && !a.K.last ? _('Looking for the player. Tap the person to follow.', '正在找人。可以點一下要看的那個人。') : _(`Checking… ${p == null ? '' : p + '%'}`, `分析中… ${p == null ? '' : p + '%'}`)); return; }
    const f = a.K.last, on = f?.p && a.now - f.t < 1, H = v.videoHeight, W = v.videoWidth, p = f?.p, full = on && seen(p, 0, 15, 16) > .25 && Math.max(p[15][1], p[16][1]) < H * .985 && p[0][1] > H * .1 && Math.min(...p.map(q => q[0])) > W * .02 && Math.max(...p.map(q => q[0])) < W * .98;
    const room = on && Math.max(p[15][1], p[16][1]) - p[0][1] > H * .3; if (on) (a.sides ||= []).push(Math.abs(p[5][0] - p[6][0]) / torso(p)); if (a.sides?.length > 5) a.sides.shift(); const sd = on && mid(a.sides) < .42;
    const bad = !on ? _('Can’t see you yet. Step into the picture.', '還沒看到人，請走進畫面。') : !full ? _('Move back so your whole body fits, with room above your head.', '請退後一點，讓全身入鏡，頭上也留一點空間。') : !room ? _('You’re far away. Move the phone closer for better numbers.', '離鏡頭有點遠，手機靠近一點會更準。') : '';
    if (a.run) { a.bad = bad ? (a.bad || 0) + 1 : 0; return say(a.bad > 3 ? bad : ''); }
    E('#fCan').innerHTML = [[on, _('Sees you', '看得到你')], [full, _('Whole body in frame', '全身入鏡')], [sd, _('Side view, phone level with your waist', '側面拍，手機約在腰的高度')]].map(([y, t]) => `<li class="${y ? 'y' : 'n'}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="${y ? 'M4 10.5l4 4 8-9' : 'M5 5l10 10M15 5L5 15'}"/></svg>${t}</li>`).join(''); say(bad);
  }
  function got(a, t, tr, m) {
    if (A !== a || !a.run) return; const v = E('#vid'), n = a.n++, q = { t: +(t - a.t0).toFixed(3), n, ...m }; if (q.t < 0) return; const was = a.old?.shots.find(o => Math.abs(o.t - q.t) < .5); if (was?.m != null) q.m = was.m;
    a.s.asp = +(v.videoWidth / v.videoHeight).toFixed(4); a.s.shots.push(q); a.puts.push([n, pack(n, tr, t, v.videoHeight)]); if (a.src === 'camera') { Clips.add(a.s.id + 'p', ...a.puts.pop()).catch(() => {}); save(a.s); }
    E('#fN').textContent = a.s.shots.length; E('#fLast').textContent = line(q) || _('Stand side-on for elbow and lean.', '側面站才量得到手肘和身體傾斜。');
    if (Store.cfg.sound && a.audio && a.src === 'camera') { const o = a.audio.createOscillator(), g = a.audio.createGain(), T = a.audio.currentTime; o.type = 'triangle'; o.frequency.value = 880; g.gain.setValueAtTime(.4, T); g.gain.exponentialRampToValueAtTime(.001, T + .2); o.connect(g).connect(a.audio.destination); o.start(T); o.stop(T + .21); }
  }
  async function finish() {
    const a = A; if (!a || a.ending) return; a.ending = true; const v = E('#vid'), s = a.s; say(_('Finishing up…', '正在看完最後幾格…')); E('#bEnd').disabled = true; if (a.src === 'file') { a.until = v.ended ? 1e9 : v.currentTime; v.pause(); } if (a.fed) await Promise.race([a.fed, new Promise(r => setTimeout(r, 30000))]);
    if (a.K) await a.K.end(); await a.rec?.stop(); s.secs = Math.max(1, Math.round(a.src === 'file' ? v.currentTime : performance.now() / 1000 - a.t0)); s.asp = +(v.videoWidth / v.videoHeight).toFixed(4) || 16 / 9;
    if (!s.shots.length && a.src === 'file') { close(); return toast(a.old ? _('Still no shots found. Your video is still saved.', '還是沒有找到投籃動作。影片還在，沒有被刪掉。') : _('No shooting motion found. Use a video filmed from the side with the whole body in frame.', '沒有找到投籃動作。請用從側面拍、全身入鏡的影片。')); }
    if (a.src === 'file') { delete s.dt; if (a.old) await Clips.remove(s.id + 'p'); await Promise.all(a.puts.map(p => Clips.add(s.id + 'p', ...p).catch(() => {}))); if (!a.old) { await Clips.add(s.id, 0, a.file).catch(() => toast(_('The video is too big for this device to keep. Your numbers are saved.', '影片太大，這台裝置存不下。數據已經存好了。'))); v.currentTime = Math.max(0, s.shots[0].t); await new Promise(r => { v.onseeked = r; setTimeout(r, 1500); }); thumb(a); } }
    else if (!s.shots.length && s.secs < 5) { Clips.remove(s.id); close(); return; }
    s.shots.sort((x, y) => x.t - y.t); save(s); close(); if (location.hash === '#' + s.id) route(); else location.hash = s.id;
  }
  function close() { const a = A; if (!a) return; A = null; a.K?.stop(); clearInterval(a.tick); a.reel?.close(); a.ms?.getTracks().forEach(t => t.stop()); a.wake?.release?.(); a.audio?.close?.(); a.rec?.stop(); if (a.run && !a.ending && !a.s.shots.length && a.src === 'camera') Clips.remove(a.s.id); if (a.url) URL.revokeObjectURL(a.url); const el = E('#live'); el.hidden = true; el.innerHTML = ''; el.className = ''; document.body.style.overflow = ''; }

  // ================= 雙裝置：第二台把每一球的動作存下來，進沒進由第一台告訴它 =================
  const side = (() => {
    let S = null; // { s, rec, ids }
    return {
      begin(L) { if (S || !L.ms) return; const s = { id: uid('f'), start: Date.now(), secs: 0, right: 1, name: '', src: 'camera', duo: 1, six: 1, shots: [] }; S = { s, rec: record(L.ms, s.id), ids: new Map(), n: 0 }; S.t0 = S.rec?.t ?? performance.now() / 1000; const v = L.el, c = document.createElement('canvas'); c.width = 344; c.height = Math.round(344 * v.videoHeight / v.videoWidth) || 194; c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); Clips.thumb(s.id, c.toDataURL('image/jpeg', .7)).catch(() => {}); },
      shot(L, m, tr) {
        if (!S || tr.length < 8) return; const right = m.hand !== 'l', v = L.el, d = detect(tr, right).find(q => Math.abs(q.t - m.t0) < .35), t = d?.t ?? m.t0, o = analyse(tr, t, right); if (!o || t < S.t0) return;
        const n = S.n++, q = { t: +(t - S.t0).toFixed(3), n, ...o }; if (S.ids.has(m.id)) q.m = S.ids.get(m.id); else if (m.m === 0 || m.m === 1) q.m = m.m; S.ids.set(m.id, q); Object.assign(S.s, { right: right ? 1 : 0, asp: +(v.videoWidth / v.videoHeight).toFixed(4) }); S.s.shots.push(q); S.s.secs = Math.round(performance.now() / 1000 - S.t0);
        Clips.add(S.s.id + 'p', n, pack(n, tr, t, v.videoHeight)).catch(() => {}); save(S.s);
      },
      made(id, m) { if (!S || m !== 0 && m !== 1) return; const q = S.ids.get(id); if (q && typeof q === 'object') { q.m = m; save(S.s); } else S.ids.set(id, m); },
      get n() { return S ? S.s.shots.length : 0; },
      async end() { const o = S; S = null; if (!o) return; await o.rec?.stop(); if (!o.s.shots.length) return Clips.remove(o.s.id); save(o.s); location.hash = o.s.id; },
    };
  })();

  // ================= 頁面 =================
  const handOf = () => Store.cfg.fhand ? Store.cfg.fhand === 'r' : Store.cfg.players.find(p => p.id === Store.cfg.player)?.hand !== 'l';
  // 俯視圖：手機放在側面
  const spotSVG = () => `<svg viewBox="0 0 340 190" role="img" aria-label="${_('Phone at the player’s side, 3 to 5 metres away', '手機放在投籃者側面，距離 3 到 5 公尺')}" style="width:100%;max-width:440px;display:block"><rect width="340" height="190" rx="14" fill="#1c1f24"/><g fill="none" stroke="#6a727e" stroke-width="2"><path d="M300 25v140M300 62h-62v66h62"/><path d="M300 32h-30a63 63 0 0 0 0 126h30" opacity=".55"/></g><circle cx="286" cy="95" r="7" fill="none" stroke="#ff7a45" stroke-width="3"/><path d="M140 60L104 170h72z" transform="rotate(180 140 115)" fill="#ff7a45" opacity=".16"/><circle cx="140" cy="62" r="11" fill="#fff"/><path d="M156 62h108" stroke="#fff" stroke-width="2" stroke-dasharray="4 6"/><rect x="129" y="152" width="22" height="13" rx="3" fill="#ff7a45"/><path d="M118 78v68" stroke="#9aa2ad" stroke-width="1.5"/><g fill="#c9ced6" font-size="13" font-family="Barlow,Noto Sans TC,sans-serif"><text x="112" y="116" text-anchor="end">${_('3–5 m', '3–5 公尺')}</text><text x="160" y="163">${_('Phone', '手機')}</text><text x="122" y="45">${_('You', '你')}</text></g></svg>`;
  const views = {
    page(V, U) {
      const a = list(), right = handOf();
      V.innerHTML = `<div class="band"><div class="in"><h1>${_('Check my form', '檢查動作')}</h1><p class="mut" style="margin-top:8px;max-width:40em">${_('Only looks at your shooting motion. No hoop needed. It finds each shot by itself, measures it, and lets you replay it slowly with a skeleton or put two shots side by side.', '只看投籃動作，不用拍到籃框。每一球自動抓出來、量數據，可以看骨架慢動作，也可以把兩球放在一起比。')}</p>
      <div class="two" style="margin-top:22px;align-items:center"><div>${spotSVG()}</div><div><ul class="tips"><li>${_('Put the phone at your side, about waist high, 3 to 5 m away. Your shooting hand side is best.', '手機放在你的側面、約腰的高度，距離 3 到 5 公尺。放在投籃手那一側最好。')}</li><li>${_('Fit your whole body in frame, with room above your head for your arms.', '全身都要入鏡，頭上留空間給舉起來的手。')}</li><li>${_('From the side you get elbow, lean and landing forward or back. From straight in front or behind you get sideways tilt, stance width and landing left or right.', '側面量得到手肘、前後傾斜、落地前後偏移；正面或正後方量得到身體歪斜、雙腳站寬、落地左右偏移。')}</li><li>${_('Keep the phone still. If the picture moves, landing is left blank.', '手機要固定不動。畫面有晃動時，落地偏移會留白。')}</li><li>${_('It follows one person. If others are around, tap the one to follow.', '一次只看一個人。旁邊有別人時，點一下畫面上要看的人。')}</li></ul>
      <div class="hd" style="margin-top:18px"><span class="mut">${_('Shooting hand', '投籃手')}</span>${U.seg('fh', [['r', _('Right', '右手')], ['l', _('Left', '左手')]], right ? 'r' : 'l')}</div></div></div>
      <div class="acts"><button class="pri" id="fo">${_('Open camera', '開啟鏡頭')}</button><button id="fi">${_('Import a video', '匯入影片')}</button></div>
      <section class="card" style="margin-top:28px"><h2>${_('Two phones: form plus makes', '雙裝置：動作和進球一起看')}</h2><p style="max-width:46em">${_('One phone faces the hoop and counts makes. The second stands at your side and keeps the replay of every shot, already marked make or miss, so you can see what changes when you miss.', '一台對著籃框記進球，另一台放在側面，把每一球的動作存下來，並標好進或沒進，看得出沒進的時候動作差在哪裡。')}</p><p class="mut sm" style="margin-top:8px">${_('Start practice on the first phone, then tap Add a second phone. Your form check is saved on the second phone when you close it.', '用第一台按「開始練習」，再按「加入第二台裝置」。結束時在第二台按關閉，動作檢查就會存在第二台。')}</p><div class="acts"><button id="f2">${_('Start with this phone at the hoop', '這台對籃框，開始練習')}</button></div></section>
      ${a.length ? `<section class="sec"><h2>${_('Past checks', '之前的檢查')}</h2>${a.map(s => row(s, U)).join('')}</section>` : ''}</div></div>`;
      U.onSeg('fh', v => { Store.cfg.fhand = v; Store.saveCfg(); route(); }); E('#fo').onclick = () => navigator.mediaDevices?.getUserMedia ? open('camera') : toast(_('This browser can’t use the camera. Open this page in Safari or Chrome.', '這個瀏覽器不能使用鏡頭，請用 Safari 或 Chrome 開啟。')); E('#f2').onclick = U.start;
      E('#fi').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'video/*'; i.onchange = () => i.files[0] && open('file', i.files[0]); i.click(); };
    },
    async one(V, U, s) {
      const n = s.shots.length, C = steady(s), cs = [...C.values()].map(z => z.v), mk = s.shots.filter(q => q.m === 1), ms = s.shots.filter(q => q.m === 0), I = ITEMS(), val = (k, a = s.shots) => a.map(q => q[k]).filter(v => v != null), flat = n && s.shots.filter(q => q.side).length < n / 2;
      const rows = I.map(i => ({ i, v: val(i.k) })).filter(r => r.v.length > Math.min(1, n - 1)), worst = n > 3 && rows.filter(r => r.v.length > 3).map(r => [sd(r.v) / r.i.noise, r]).sort((a, b) => b[0] - a[0])[0], put2 = () => { save(s); route(); };
      const cmp = mk.length > 2 && ms.length > 2 ? rows.map(({ i }) => ({ i, a: val(i.k, mk), b: val(i.k, ms) })).filter(r => r.a.length > 2 && r.b.length > 2) : [];
      V.innerHTML = `<div class="band"><div class="in"><div class="hd"><a href="#form" class="mut">${_('‹ Check my form', '‹ 檢查動作')}</a><button id="fr">${s.name ? h(s.name) : _('Add a name', '加上名字')}</button></div><h1 style="margin:18px 0 4px">${_(`${n} shot${n === 1 ? '' : 's'} checked`, `檢查了 ${n} 球的動作`)}</h1><p class="mut">${h([U.when(s.start), U.dur(s.secs), mk.length + ms.length ? _(`${mk.length} makes, ${ms.length} misses`, `進 ${mk.length}，沒進 ${ms.length}`) : ''].filter(Boolean).join(' · '))}</p>
      ${!n ? `<p class="card" style="margin-top:20px">${_('No shooting motion was found, but the video is saved. Film from the side with the whole body in frame, or analyse it again.', '沒有找到投籃動作，但影片有留下來。請從側面拍、全身入鏡，或重新分析一次。')}</p><video id="fv0" class="done" controls playsinline muted></video>` : ''}
      ${cs.length ? `<div class="same"><b class="num">${Math.round(avg(cs))}</b><div><h2>${_('Consistency', '動作一致度')}</h2><p class="mut">${_('Out of 100. How closely each shot matches your own usual motion this session. It says nothing about whether the motion is right.', '滿分 100。每一球和你這次平常的動作有多像，不是在評動作好不好。')}</p></div></div>` : n ? `<p class="mut" style="margin-top:18px">${_('A consistency score needs at least 5 clearly measured shots.', '要有 5 球以上量得清楚，才會給動作一致度分數。')}</p>` : ''}
      ${flat ? `<p class="warn" style="margin-top:18px">${_('Most shots weren’t filmed from the side, so elbow, forward lean and front-to-back landing aren’t measured. From straight in front or behind you get sideways tilt, side landing and stance width instead.', '大部分的球不是從側面拍的，所以沒有手肘、前後傾斜和落地前後偏移。從正面或正後方拍，會改量身體歪斜、落地左右偏移和雙腳站寬。')}</p>` : ''}
      ${n ? `<section class="sec"><h2>${_('Shot by shot', '每一球')}</h2><p class="mut" style="margin-bottom:6px">${_('Tap a shot for the slow-motion skeleton replay and to compare it.', '點一球看骨架慢動作，也可以選另一球來比。')}</p><div class="shots">${s.shots.map((q, i) => `<button class="row" data-i="${i}"><div><p><b>${_('Shot ' + (i + 1), `第 ${i + 1} 球`)}</b> <span class="mut">${clock(q.t)}</span></p><small class="mut">${C.has(q) ? `<b>${_('Consistency', '一致度')} ${C.get(q).v}</b> · ` : ''}${line(q)}</small>${C.get(q)?.off ? `<small class="off">${offBy(C.get(q).off)}</small>` : ''}</div>${q.m == null ? '<span></span>' : `<span class="tag ${q.m ? 'i' : 'o'}">${mm(q.m)}</span>`}</button>`).join('')}</div></section>` : ''}
      ${rows.length ? `<section class="sec"><h2>${_('Average', '平均')}</h2>${worst ? `<p style="margin-bottom:14px"><b>${worst[0] > 1.3 ? _(`${worst[1].i.name} changes most from shot to shot (±${sd(worst[1].v).toFixed(worst[1].i.fix || 0)}${worst[1].i.un}).`, `每球差最多的是「${worst[1].i.name}」，大約差 ±${sd(worst[1].v).toFixed(worst[1].i.fix || 0)}${worst[1].i.un}。`) : _('Your motion is steady from shot to shot.', '每一球的動作都很穩定。')}</b></p>` : ''}<div class="two"><div id="fOv" class="card" hidden><h2>${_('Release, every shot overlaid', '出手瞬間，每一球疊在一起')}</h2><div></div><p class="mut sm" style="margin-top:10px">${_('The tighter the lines, the more repeatable your shot. White is the middle one.', '線越集中，動作越一致。白線是中間值。')}</p></div><div class="tiles">${rows.map(({ i, v }) => `<div>${i.name}<b class="num">${show(i, avg(v))}<small> ${i.un.trim()}${v.length > 1 ? ` ±${sd(v).toFixed(i.fix || 0)}` : ''}</small></b>${i.tip}</div>`).join('')}</div></div></section>` : ''}
      ${cmp.length ? `<section class="sec"><h2>${_('Makes vs. misses', '進和沒進差在哪')}</h2><table><tr><td></td><th>${mm(1)}</th><th>${mm(0)}</th></tr>${cmp.map(({ i, a, b }) => { const far = Math.abs(avg(a) - avg(b)) > i.noise; return `<tr><td>${far ? `<b>${i.name}</b>` : i.name}</td><td>${show(i, avg(a))}${i.un}</td><td>${far ? '<b>' : ''}${show(i, avg(b))}${i.un}${far ? '</b>' : ''}</td></tr>`; }).join('')}</table><p class="mut sm" style="margin-top:10px">${_('Bold means the gap is bigger than the usual measuring error. With few shots it can still be chance.', '粗體是差距比量測誤差大的項目。球數少的時候也可能只是剛好。')}</p></section>` : ''}
      <p class="mut sm" style="margin-top:22px;max-width:60em">${_('Estimated from video, so expect a few degrees of error. Best for comparing with yourself, filmed from the same spot.', '數字是從影片推估的，會有幾度誤差。適合手機放同一個位置、跟自己比。')}</p>
      <div class="acts" style="margin-top:24px"><button id="fs" hidden>${_('Save or send video', '儲存或傳送影片')}</button><button id="fa" hidden>${_('Analyse again', '重新分析')}</button><button id="fd">${_('Delete', '刪除')}</button></div></div></div>`;
      E('#fr').onclick = () => { const d = E('#dlg'); d.innerHTML = `<h2>${_('Whose form is this?', '這是誰的動作？')}</h2><form id="nf" style="margin-top:14px"><input id="ni" maxlength="30" aria-label="${_('Name', '名字')}" value="${h(s.name)}"><div class="acts"><button class="pri">${_('Save', '儲存')}</button><button type="button" id="nx">${_('Cancel', '取消')}</button></div></form>`; E('#nx').onclick = () => d.close(); E('#nf').onsubmit = e => { e.preventDefault(); s.name = E('#ni').value.trim(); d.close(); put2(); }; d.showModal(); };
      U.sure(E('#fd'), U.again(), () => { remove(s.id); location.hash = 'form'; }); if (E('.shots')) E('.shots').onclick = e => { const b = e.target.closest('[data-i]'); if (b) view(s, +b.dataset.i); };
      const box = E('#fOv'), T = await tracks(s.id), svg = overlay(s, T); if (box?.isConnected && svg) { box.hidden = false; box.children[1].innerHTML = svg; }
      const b = await Clips.get(s.id); if (!E('#fs')) return; if (!b) return Drive.offer(E('#fs').parentElement.parentElement, s); const type = (b.type || 'video/mp4').split(';')[0], f = new File([b], `hothand-form-${new Date(s.start).toLocaleDateString('sv')}.${/webm/.test(type) ? 'webm' : /quicktime/.test(type) ? 'mov' : 'mp4'}`, { type });
      E('#fs').hidden = E('#fa').hidden = false; E('#fs').onclick = () => U.sendFile(f); E('#fa').onclick = () => open('file', f, s); if (E('#fv0')) E('#fv0').src = URL.createObjectURL(b);
    },
  };
  // 一般練習頁用的：從影片補算出來的動作
  function brief(shots, id) {
    const a = shots.map(q => q.fm).filter(f => f && Object.keys(f).length), run = Fill.note(id); if (a.length < 2) return run ? `<section class="sec"><h2>${_('Shooting motion', '投籃動作')}</h2><p class="mut" id="fill" data-id="${h(id)}">${run}</p></section>` : '';
    const C = steady({ shots: a }), cs = [...C.values()].map(z => z.v), rows = ITEMS().filter(i => /^(h|l|s|u|df|ds|w)$/.test(i.k)).map(i => ({ i, v: a.map(f => f[i.k]).filter(v => v != null) })).filter(r => r.v.length > 1);
    return `<section class="sec"><h2>${_('Shooting motion', '投籃動作')}</h2><p class="mut" id="fill" data-id="${h(id)}">${run}</p>${cs.length ? `<div class="same"><b class="num">${Math.round(avg(cs))}</b><div><h2>${_('Consistency', '動作一致度')}</h2><p class="mut">${_('Out of 100. How closely each shot matches your own usual motion this session. It says nothing about whether the motion is right.', '滿分 100。每一球和你這次平常的動作有多像，不是在評動作好不好。')}</p></div></div>` : ''}<div class="tiles" style="margin-top:14px">${rows.map(({ i, v }) => `<div>${i.name}<b class="num">${show(i, avg(v))}<small> ${i.un.trim()} ±${sd(v).toFixed(i.fix || 0)}</small></b>${i.tip}</div>`).join('')}</div><p class="mut sm" style="margin-top:14px">${_(`Measured from the video on ${a.length} of ${shots.length} shots. The rest weren’t clear enough. A dedicated form check, filmed closer, is more exact.`, `從影片量到 ${shots.length} 球中的 ${a.length} 球，其他的看不清楚就留白。用「檢查動作」近一點拍會更準。`)}</p></section>`;
  }
  const row = (s, U) => `<a class="row" href="#${h(s.id)}"><div><p><b>${s.name ? h(s.name) : _('Form check', '動作檢查')}</b></p><small class="mut">${h([U.when(s.start), U.dur(s.secs), s.duo && _('Two phones', '雙裝置')].filter(Boolean).join(' · '))}</small></div><div><span class="num">${s.shots.length}</span><small class="mut" style="text-align:right">${_('shots', '球')}</small></div></a>`;

  // ================= 回放和比較 =================
  // 錄影檔的時間和現場分析的時間會差幾格：拿影片裡的幾格重新看一次骨架，對出差多少，之後都用同一個值
  async function sync(s, q, tr, v, seek) {
    if (s.src === 'file' || s.dt != null || !tr?.length) return; const H = v.videoHeight, got = [];
    try {
      await Pose.load(); const cv = Object.assign(document.createElement('canvas'), { width: SZ, height: SZ }), c = cv.getContext('2d', { willReadFrequently: true });
      for (const u of [-.4, -.3, -.2, -.12, -.05, .05]) { const p = poseAt(tr, u); if (!p) continue; await seek(q.t + u); const k = H / 1000, X = p.map(z => z[0] * k), Y = p.map(z => z[1] * k), S = Math.max(Math.max(...Y) - Math.min(...Y), Math.max(...X) - Math.min(...X)) * 1.7, x = (Math.max(...X) + Math.min(...X)) / 2 - S / 2, y = (Math.max(...Y) + Math.min(...Y)) / 2 - S * .55; c.fillStyle = '#000'; c.fillRect(0, 0, SZ, SZ); c.drawImage(v, x, y, S, S, 0, 0, SZ, SZ); got.push([u, (await Pose.points(cv)).map(z => [(x + z[0] * S) / k, (y + z[1] * S) / k, z[2]])]); }
    } catch (e) { return console.warn('sync', e); }
    if (got.length < 4) return; let best = null; for (let d = -.3; d <= .3; d += .01) { let e = 0, n = 0; for (const [u, p] of got) { const z = poseAt(tr, u + d); if (z) for (const i of [5, 6, 7, 8, 9, 10, 13, 14]) if (p[i][2] > .2 && z[i][2] > .2) { e += Math.min(80, Math.hypot(p[i][0] - z[i][0], p[i][1] - z[i][1])); n++; } } if (n > 12 && (!best || e / n < best[0])) best = [e / n, d]; }
    if (best) { s.dt = +best[1].toFixed(2); save(s); }
  }
  async function view(s, i) {
    const blob = await Clips.get(s.id), T = await tracks(s.id); if (!blob) return toast(_('This video isn’t on this device.', '這台裝置上沒有這次的錄影。'));
    const d = E('#dlg'), url = URL.createObjectURL(blob), A0 = -1.2, A1 = 1; let tau = 0, playing = false, speed = .25, skel = true, live = true, cur = null; const nm = k => _('Shot ' + (k + 1), `第 ${k + 1} 球`);
    d.innerHTML = `<div class="fv"><div class="hd"><h2 id="vh"></h2><button id="vx">${_('Close', '關閉')}</button></div><div id="vp"></div><input id="vr" type="range" min="${A0}" max="${A1}" step="0.01" value="0" aria-label="${_('Time', '時間')}"><div class="ctl"><button id="vb" aria-label="${_('Back one frame', '上一格')}">◀</button><button id="vg" class="pri"></button><button id="vf" aria-label="${_('Forward one frame', '下一格')}">▶</button><button id="vq"></button><button id="vk" aria-pressed="true">${_('Skeleton', '骨架')}</button></div>
    <div class="ctl" id="vm"><button data-u="dip">${_('Lowest', '蹲最低')}</button><button data-u="set">${_('Set', '舉球')}</button><button data-u="0">${_('Release', '出手')}</button><button data-u=".3">${_('After', '出手後')}</button></div>
    <label style="margin-top:14px">${_('Compare with', '跟哪一球比')}<select id="vc"><option value="">${_('No comparison', '不比較')}</option>${s.shots.map((q, k) => `<option value="${k}">${nm(k)}${q.m == null ? '' : ' · ' + mm(q.m)}</option>`).join('')}</select></label><div id="vt"></div>
    <div class="ctl"><button id="v1">${_('Previous shot', '上一球')}</button><button id="v2">${_('Next shot', '下一球')}</button></div><div class="ctl"><button id="m1">${mm(1)}</button><button id="m0">${mm(0)}</button><button id="vd">${_('Not a shot', '這不是投籃')}</button></div></div>`;
    const pane = k => {
      const q = s.shots[k], tr = T.get(q.n), el = document.createElement('div'), v = document.createElement('video'), cv = document.createElement('canvas'); el.append(cv); v.muted = v.playsInline = true; v.preload = 'auto'; v.src = url; const arm = pickArm((tr || []).filter(f => Math.abs(f.t) < .35), !!s.right); let want = null, moving = false, shown = q.t, seeks = [];
      const P = { k, q, el, v, dead: false, off: () => { P.dead = true; v.pause(); v.removeAttribute('src'); v.load(); } };
      // 只播這個人：照骨架的範圍裁切，頭上多留一點看球
      const X = [], Y = []; for (const f of tr || []) for (const z of f.p) if (z[2] > .25) { X.push(z[0]); Y.push(z[1]); } X.sort((a, b) => a - b); Y.sort((a, b) => a - b); const at = (a, u) => a[Math.floor((a.length - 1) * u)];
      const W0 = s.asp * 1000; let b = [0, 0, W0, 1000]; if (X.length > 50) { const x0 = at(X, .01), x1 = at(X, .99), y0 = at(Y, .005), y1 = at(Y, .995), m = (y1 - y0) * .1, hh = Math.min(1000, (y1 - y0) + m * 4), w = Math.min(W0, Math.max(x1 - x0 + m * 3, hh * .72)); b = [Math.max(0, Math.min(W0 - w, (x0 + x1) / 2 - w / 2)), Math.max(0, Math.min(1000 - hh, y0 - m * 3)), w, hh]; }
      P.paint = t => {
        if (P.dead || !v.videoWidth) return; if (t != null) shown = t; const k = v.videoHeight / 1000, cw = Math.min(900, Math.round(b[2] * k * 1.5)), ch = Math.round(cw * b[3] / b[2]); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
        const c = cv.getContext('2d'), z = cw / b[2]; c.drawImage(v, b[0] * k, b[1] * k, b[2] * k, b[3] * k, 0, 0, cw, ch); const big = cur?.length > 1 ? 1.9 : 1, p = skel && poseAt(tr, shown - q.t + (s.dt || 0)); if (p) bones(c, p, r => [(r[0] - b[0]) * z, (r[1] - b[1]) * z], cw / 130 * big, !!s.right, true, arm); const fs = cw * .045 * big; c.font = `700 ${fs}px "Barlow","Noto Sans TC",sans-serif`; c.textAlign = 'left'; c.lineWidth = 5; c.strokeStyle = '#000c'; c.fillStyle = '#fff'; c.strokeText(nm(P.k), fs * .6, fs * 1.3); c.fillText(nm(P.k), fs * .6, fs * 1.3);
      };
      P.time = u => Math.max(0, q.t + u - (s.dt || 0)); P.now = () => shown - q.t + (s.dt || 0);
      const run = () => { if (moving || want == null || P.dead) return; moving = true; const t = want; want = null; const done = () => { clearTimeout(w); v.removeEventListener('seeked', done); moving = false; P.paint(t); if (want == null) { seeks.splice(0).forEach(f => f()); } else run(); }, w = setTimeout(done, 1500); v.addEventListener('seeked', done); v.currentTime = t + .001; };
      P.seek = t => new Promise(ok => { seeks.push(ok); want = t; run(); });
      const seen = (n, m) => { if (P.dead) return; if (playing) { P.paint(m.mediaTime); if (P === cur[0]) moved(P.now()); } v.requestVideoFrameCallback(seen); }; if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(seen); else (function f() { if (P.dead) return; if (playing) { P.paint(v.currentTime); if (P === cur[0]) moved(P.now()); } requestAnimationFrame(f); })();
      P.ready = new Promise(r => { v.onloadeddata = () => r(true); v.onerror = () => r(false); setTimeout(() => r(v.readyState > 1), 6000); }); return P;
    };
    const moved = u => { tau = u; E('#vr').value = u; if (u >= A1 || cur[0].v.ended) { stop(); go(A0).then(play); } }; // 播完從頭再播
    const go = u => { tau = Math.max(A0, Math.min(A1, u)); E('#vr').value = tau; return Promise.all(cur.map(p => p.seek(p.time(tau)))); };
    const ui = () => { E('#vg').textContent = playing ? _('Pause', '暫停') : _('Play', '播放'); E('#vq').textContent = { .25: _('1/4 speed', '1/4 速'), .5: _('1/2 speed', '1/2 速'), 1: _('Full speed', '原速') }[speed]; };
    const stop = () => { playing = false; cur.forEach(p => p.v.pause()); ui(); }, play = () => { if (!live) return; playing = true; cur.forEach(p => { p.v.playbackRate = speed; p.v.play().catch(() => {}); }); ui(); };
    async function load(k, c) {
      const mine = {}; load.job = mine; if (cur) { playing = false; cur.forEach(p => p.off()); } i = k; const q = s.shots[i]; cur = [pane(k), ...(c == null ? [] : [pane(c)])]; const box = E('#vp'); box.className = c == null ? '' : 'pair'; box.replaceChildren(...cur.map(p => p.el)); ui();
      E('#vh').textContent = nm(i); E('#vc').value = c ?? ''; for (const o of E('#vc').options) o.disabled = o.value === String(i); E('#v1').disabled = !i; E('#v2').disabled = i === s.shots.length - 1; E('#m1').setAttribute('aria-pressed', q.m === 1); E('#m0').setAttribute('aria-pressed', q.m === 0);
      const two = c == null ? null : s.shots[c], G = steady(s), sc = z => G.get(z)?.v ?? '–'; E('#vt').innerHTML = `<table style="margin-top:10px">${two ? `<tr><td></td><th>${nm(i)}</th><th>${nm(c)}</th></tr>` : ''}${G.has(q) || G.has(two) ? `<tr><td>${_('Consistency', '動作一致度')}</td><td>${sc(q)}</td>${two ? `<td>${sc(two)}</td>` : ''}</tr>` : ''}${ITEMS().filter(t => q[t.k] != null || two?.[t.k] != null).map(t => { const f = z => z[t.k] == null ? '–' : show(t, z[t.k]) + t.un, far = two && q[t.k] != null && two[t.k] != null && Math.abs(q[t.k] - two[t.k]) > t.noise; return `<tr><td>${far ? `<b>${t.name}</b>` : t.name}</td><td>${f(q)}</td>${two ? `<td>${far ? `<b>${f(two)}</b>` : f(two)}</td>` : ''}</tr>`; }).join('')}</table>`;
      const ok = await Promise.all(cur.map(p => p.ready)); if (load.job !== mine || !live) return; if (ok.includes(false)) return toast(_('This video can’t be played.', '這段錄影無法播放。'));
      await sync(s, q, T.get(q.n), cur[0].v, t => cur[0].seek(t)); if (load.job !== mine || !live) return; await go(0);
    }
    const other = () => E('#vc').value === '' ? null : +E('#vc').value;
    E('#vx').onclick = () => d.close(); E('#vr').oninput = e => { if (playing) stop(); go(+e.target.value); }; E('#vb').onclick = () => { stop(); go(tau - 1 / 30); }; E('#vf').onclick = () => { stop(); go(tau + 1 / 30); };
    E('#vg').onclick = () => { if (playing) return stop(); if (tau > A1 - .1 || Math.abs(tau) < .02) { go(A0).then(play); } else play(); }; E('#vq').onclick = () => { speed = { .25: .5, .5: 1, 1: .25 }[speed]; if (playing) cur.forEach(p => p.v.playbackRate = speed); ui(); };
    E('#vk').onclick = e => { skel = !skel; e.target.setAttribute('aria-pressed', skel); cur.forEach(p => p.paint()); }; E('#vm').onclick = e => { const u = e.target.dataset?.u; if (u == null) return; stop(); go(/dip|set/.test(u) ? s.shots[i][u] ?? { dip: -.4, set: -.15 }[u] : +u); };
    E('#vc').onchange = () => load(i, other()); const step = k => load(k, other() === k ? null : other()); E('#v1').onclick = () => step(i - 1); E('#v2').onclick = () => step(i + 1);
    const mark = m => { const q = s.shots[i]; if (q.m === m) delete q.m; else q.m = m; save(s); E('#m1').setAttribute('aria-pressed', q.m === 1); E('#m0').setAttribute('aria-pressed', q.m === 0); }; E('#m1').onclick = () => mark(1); E('#m0').onclick = () => mark(0);
    E('#vd').onclick = e => { if (!e.target.dataset.s) { e.target.dataset.s = 1; e.target.textContent = _('Tap again to remove', '再按一次移除'); return; } s.shots.splice(i, 1); save(s); d.close(); };
    d.onclose = () => { d.onclose = null; live = false; cur?.forEach(p => p.off()); URL.revokeObjectURL(url); d.innerHTML = ''; route(); }; d.showModal(); d.scrollTop = 0; load(i, null);
  }

  return { detect, analyse, steady, leave, tiny, mask, tracks, brief, keep: put, tracker, around, side, views, list, save, get: id => all[id], all, clean, restore, get on() { return !!A; } };
})();
