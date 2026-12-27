// 投籃偵測：固定鏡頭 + 背景相減 -> 找球 -> 追蹤 -> 判斷出手、命中、站位。
// 所有座標都是「處理畫面」的像素；時間單位是秒。
const Vision = (() => {
  const RIM = 0.45, BALL = 0.24, G = 9.81;

  // 四點求單應矩陣 (src -> dst)
  function homography(src, dst) {
    const A = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return null;
      [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < 8; r++) if (r !== c) {
        const f = A[r][c] / A[c][c];
        for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
      }
    }
    return A.map((r, i) => r[8] / r[i]).concat(1);
  }
  function project(H, x, y) {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
  }

  // 禁區四角，順序：底線左、底線右、罰球線右、罰球線左。舊式球場的禁區是梯形，底線那邊比較寬 (foot)
  const paint = c => { const f = c.foot || c.lane; return [[-f, -c.base], [f, -c.base], [c.lane, c.ft], [-c.lane, c.ft]]; };

  // 只知道籃框位置時，假設鏡頭在中線、高 camH 公尺，推估禁區四角在畫面哪裡
  // 回傳順序：底線左、底線右、罰球線右、罰球線左
  function guessLane(rim, W, H, court, dist = 12.425, camH = 1.5) {
    const rw = Math.hypot(rim[1][0] - rim[0][0], rim[1][1] - rim[0][1]);
    const f = rw * dist / RIM, rx = (rim[0][0] + rim[1][0]) / 2, ry = (rim[0][1] + rim[1][1]) / 2;
    const pitch = Math.atan((3.05 - camH) / dist) - Math.atan((H / 2 - ry) / f);
    const yaw = -Math.atan((rx - W / 2) / f);
    return paint(court).map(([x, y]) => {
      let X = x, Z = dist - y;
      const x1 = X * Math.cos(yaw) - Z * Math.sin(yaw), z1 = X * Math.sin(yaw) + Z * Math.cos(yaw);
      const e = -camH, z2 = z1 * Math.cos(pitch) + e * Math.sin(pitch), y2 = e * Math.cos(pitch) - z1 * Math.sin(pitch);
      return [W / 2 + f * x1 / z2, H / 2 - f * y2 / z2];
    });
  }

  // 最小平方 (Levenberg-Marquardt，數值微分)
  function solve(res, p, iters = 40) {
    p = p.slice(); const n = p.length; let r = res(p), cost = r.reduce((a, b) => a + b * b, 0), lam = 1e-2;
    for (let it = 0; it < iters; it++) {
      const J = p.map((v, i) => { const q = p.slice(), h = 1e-4 * Math.max(1, Math.abs(v)); q[i] += h; return res(q).map((x, k) => (x - r[k]) / h); });
      const A = J.map(a => J.map(b => a.reduce((s, x, k) => s + x * b[k], 0))), g = J.map(a => a.reduce((s, x, k) => s + x * r[k], 0));
      let ok = false;
      for (let tr = 0; tr < 8 && !ok; tr++) {
        const M = A.map((row, i) => row.map((v, j) => i === j ? v * (1 + lam) + 1e-9 : v).concat(-g[i]));
        for (let c = 0; c < n; c++) {
          let q = c; for (let k = c + 1; k < n; k++) if (Math.abs(M[k][c]) > Math.abs(M[q][c])) q = k;
          [M[c], M[q]] = [M[q], M[c]];
          for (let k = 0; k < n; k++) if (k !== c) { const f = M[k][c] / M[c][c]; for (let j = c; j <= n; j++) M[k][j] -= f * M[c][j]; }
        }
        const np = p.map((v, i) => v + M[i][n] / M[i][i]), nr = res(np), nc = nr.reduce((a, b) => a + b * b, 0);
        if (nc < cost) { const small = cost - nc < 1e-7 * cost; p = np; r = nr; cost = nc; lam = Math.max(lam / 5, 1e-7); ok = true; if (small) return { p, cost }; }
        else lam *= 5;
      }
      if (!ok) break;
    }
    return { p, cost };
  }

  // 由籃框兩側 + 禁區四角反推鏡頭在球場的位置、角度與焦距。世界座標：x 右、y 離籃框往中線、z 高
  function view(c, W, H, x, y, z) {
    const [cx, cy, cz, pitch, yaw, roll, f] = c, X0 = x - cx, Z0 = cy - y;
    const X = X0 * Math.cos(yaw) - Z0 * Math.sin(yaw), Z = X0 * Math.sin(yaw) + Z0 * Math.cos(yaw), E = z - cz;
    const d = Z * Math.cos(pitch) + E * Math.sin(pitch), u = X, v = E * Math.cos(pitch) - Z * Math.sin(pitch), s = f * W / d;
    return [W / 2 + s * (u * Math.cos(roll) - v * Math.sin(roll)), H / 2 - s * (u * Math.sin(roll) + v * Math.cos(roll)), s];
  }
  function solveCamera(rim, lane, W, H, court) {
    const rw = Math.hypot(rim[1][0] - rim[0][0], rim[1][1] - rim[0][1]);
    const world = [[-RIM / 2, 0, 3.05], [RIM / 2, 0, 3.05], ...paint(court).map(p => [...p, 0])];
    const img = rim.concat(lane), res = c => {
      const o = []; world.forEach((w, i) => { const q = view(c, W, H, ...w); o.push(q[0] - img[i][0], q[1] - img[i][1]); });
      o.push((c[2] - 1.5) * 2, (c[5]) * 40, (c[1] - 12.4) * .5); return o;
    };
    let best = null;
    for (const h of [1, 1.8, 3]) for (const D of [10, 13, 16]) {
      const s = solve(res, [0, D, h, .05, 0, 0, rw * D / RIM / W]);
      if (s.p[1] > 5 && s.p[6] > 0 && (!best || s.cost < best.cost)) best = s;
    }
    return best && { c: best.p, err: Math.sqrt(best.cost / 6) };
  }

  // 用重力把 2D 軌跡還原成 3D 拋物線
  function fitArc(path, cam, W, H, hoopY, R, feet) {
    let e = path.length - 1, top = 0;
    path.forEach((p, i) => { if (p.y < path[top].y) top = i; });
    for (let i = top; i < path.length; i++) if (path[i].y > hoopY - .45 * R) { e = i; break; }
    const pts = path.slice(0, e + 1); if (pts.length < 6) return null;
    const t1 = pts[pts.length - 1].t, t0 = pts[0].t, T = t1 - t0; if (T < .25) return null;
    const step = Math.max(1, Math.floor(pts.length / 14)), use = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
    const at = (q, t) => { const d = t - t1; return [q[0] + q[3] * d, q[1] + q[4] * d, q[2] + q[5] * d - G * d * d / 2]; };
    const res = q => {
      const o = [];
      for (const p of use) { const v = view(cam, W, H, ...at(q, p.t)); o.push(v[0] - p.x, v[1] - p.y); }
      const a = at(q, t0); o.push(q[0] / .2, q[1] / .2, (a[2] - 2.5) / .5);
      if (feet) o.push((a[0] - feet[0]) / .3, (a[1] - feet[1] + .25) / .4);
      return o;
    };
    let best = null;
    for (const s of feet ? [feet] : [[0, 6], [5, 4], [-5, 4], [4, 1], [-4, 1]]) {
      const r = solve(res, [0, 0, 3.3, -s[0] / T, -s[1] / T, (3.3 - 2.4) / T - G * T / 2], 30);
      if (!best || r.cost < best.cost) best = r;
    }
    const q = best.p, L = Math.hypot(q[3], q[4]), peak = q[2] + q[5] ** 2 / (2 * G);
    if (!(peak > 3.05 && peak < 9) || L > 14) return null;
    const vz = Math.sqrt(2 * G * (peak - 3.05)), tr = t1 + q[5] / G - Math.sqrt(2 * G * Math.max(0, peak - 2.4)) / G, rel = at(q, tr);
    return { arc: Math.atan2(vz, L) * 180 / Math.PI, peak, rel: [rel[0], rel[1]], gap: t0 - tr, span: T, err: Math.sqrt(best.cost / use.length) };
  }

  const floor = (cam, w, h) => { const g = [[-2, -1], [2, -1], [2, 2], [-2, 2]]; return homography(g.map(p => view(cam, w, h, p[0], p[1], 0).slice(0, 2)), g); };

  class Detector {
    constructor(w, h) {
      this.w = w; this.h = h;
      const n = w * h;
      this.by = new Float32Array(n); this.br = new Float32Array(n); this.bb = new Float32Array(n);
      this.prev = new Uint8Array(n); this.still = new Uint16Array(n); this.mask = new Uint8Array(n); this.known = new Uint8Array(n); this.base = [0, 0];
      this.reset();
    }
    reset() {
      this.frames = 0; this.tracks = []; this.gone = []; this.people = []; this.shot = null;
      this.quiet = 0; this.lock = this.home = null; this.balls = []; this.lastT = null; this.netLog = []; this.swings = []; this.way = []; this.sizes = []; this.slip = 0; this.fixed = [];
    }
    setRim(a, b) {
      this.R = Math.hypot(b[0] - a[0], b[1] - a[1]);
      this.cx = (a[0] + b[0]) / 2; this.cy = (a[1] + b[1]) / 2;
      this.D = this.R * BALL / RIM; this.g = G * this.R / RIM;
    }

    // 手持時畫面會飄：比對籃框和籃板那一塊，算出這一格移動了幾個像素，讓後面的計算都以籃框為準
    steady(px) {
      const { w, h, R, cx, cy } = this, st = Math.max(1, Math.round(R / 14)), S = this.lock;
      const lum = (x, y) => { const j = (y * w + x) * 4; return (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8; };
      const X0 = Math.round(cx - 2.6 * R), Y0 = Math.round(cy - 2.4 * R), nx = Math.floor(5.2 * R / st), ny = Math.floor(2.7 * R / st); // 不含籃網，它會晃
      if (!S?.p) { const { dx, dy } = S || { dx: 0, dy: 0 }, X = X0 + dx, Y = Y0 + dy;
        const p = new Int16Array(nx * ny).fill(-1); for (let i = 0, y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) { const u = X + x * st, v = Y + y * st; if (u >= 0 && v >= 0 && u < w && v < h) p[i] = lum(u, v); }
        this.lock = { p, dx, dy, bad: 0 }; this.home ||= { p: p.slice(), x: cx + dx, y: cy + dy, marks: this.marks(px) }; return;
      }
      const cost = (dx, dy, P = S.p) => { let c = 0, n = 0; for (let i = 0, y = 0; y < ny; y++) { const v = Y0 + y * st + dy; for (let x = 0; x < nx; x++, i++) { const u = X0 + x * st + dx, q = P[i]; if (q < 0 || u < 0 || v < 0 || u >= w || v >= h) continue; const d = Math.abs(lum(u, v) - q); c += d < 40 ? d : 40; n++; } } return n > P.length * .3 ? c / n : 99; };
      const was = [S.dx, S.dy]; let a = S.dx, b = S.dy, best = cost(a, b); const still = best;
      const walk = k => { for (let go = true, n = 0; go && n < 12; n++) { go = false; for (const [i, j] of [[k, 0], [-k, 0], [0, k], [0, -k], [k, k], [-k, -k], [k, -k], [-k, k]]) { const c = cost(a + i, b + j); if (c < best - .02) { best = c; a += i; b += j; go = true; break; } } } };
      walk(1); if (best > 9) { walk(4); walk(1); }
      if (best < still * .93 || still > 9 || S.held) { S.dx = a; S.dy = b; }
      // 有人從鏡頭前面走過、擋住籃框時，比對會跟著人跑掉。這時改看背景的線條移動了多少，籃框也會移動一樣多
      const H = this.home, hx = Math.round(H.x - cx), hy = Math.round(H.y - cy), jump = Math.hypot(S.dx - was[0], S.dy - was[1]);
      if (best > 9 || jump > .12 * R) {
        const g = this.shift(px, H.marks, was[0] - hx, was[1] - hy);
        if (g) { const X = hx + g[0], Y = hy + g[1]; if (best > 17 || Math.hypot(S.dx - X, S.dy - Y) > .4 * R) { S.dx = X; S.dy = Y; S.bad = 0; S.held = true; return; } }
      } else if (this.frames % 15 === 0 && cost(S.dx, S.dy, H.p) < 12) { H.p = S.p.slice(); H.x = cx + S.dx; H.y = cy + S.dy; H.marks = this.marks(px); } // 光線和手持的位置會慢慢變
      S.held = false; S.bad = best > 17 ? S.bad + 1 : 0; // 對不上了：鏡頭大幅移動或換畫面
      if (best < 12 && this.frames % 15 === 0) for (let i = 0, y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) { const u = X0 + x * st + S.dx, v = Y0 + y * st + S.dy; if (u >= 0 && v >= 0 && u < w && v < h) { const l = lum(u, v); S.p[i] = S.p[i] < 0 ? l : Math.abs(l - S.p[i]) > 40 ? S.p[i] : Math.round(S.p[i] * .8 + l * .2); } }
    }

    // 在畫面各處挑一些明顯的線條邊緣，記下兩側的亮度。直的邊緣看得出左右移動，橫的看得出上下移動
    marks(px) {
      const { w, h } = this, S = 6, C = Math.max(24, Math.round(w / 32)), out = [[], []], lum = (x, y) => { const j = (y * w + x) * 4; return (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8; };
      for (let Y = 0; Y + C <= h - S; Y += C) for (let X = 0; X + C <= w - S; X += C) for (const k of [0, 1]) {
        let top = 30, m = null; for (let y = Y; y < Y + C; y += 3) for (let x = X; x < X + C; x += 3) { const a = lum(x, y), b = k ? lum(x, y + S) : lum(x + S, y), d = Math.abs(a - b); if (d > top) { top = d; m = [x, y, a, b]; } }
        if (m) out[k].push(m);
      }
      return out;
    }
    // 背景的邊緣整片移動了幾個像素，從 (gx, gy) 附近找。被擋住的部分對不上沒關係，但對得上的要比隨便移一下多很多，不然就不確定（null）
    shift(px, marks, gx, gy) {
      const { w, h } = this, all = marks[0].length + marks[1].length; if (marks[0].length < 8 || marks[1].length < 8) return null;
      const lum = (x, y) => { const j = (y * w + x) * 4; return (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8; };
      const hits = (dx, dy) => [0, 1].map(k => { let n = 0; for (const [x, y, a, b] of marks[k]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w - 6 || Y >= h - 6) continue; if (Math.abs(lum(X, Y) - a) < 20 && Math.abs((k ? lum(X, Y + 6) : lum(X + 6, Y)) - b) < 20) n++; } return n; });
      let best = -1, at = null, two = null; const seen = [], test = (x, y) => { const q = hits(x, y), n = q[0] + q[1]; seen.push([x, y, n]); if (n > best) { best = n; at = [x, y]; two = q; } };
      for (let j = -8; j < 9; j += 2) for (let i = -8; i < 9; i += 2) test(gx + i, gy + j);
      const [x, y] = at; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (i || j) test(x + i, y + j);
      const far = seen.filter(q => Math.hypot(q[0] - at[0], q[1] - at[1]) > 5).map(q => q[2]).sort((p, q) => p - q), base = far[far.length >> 1];
      return best > .25 * all && best > 1.6 * base && two[0] > .15 * marks[0].length && two[1] > .15 * marks[1].length ? at : null;
    }

    // 鏡頭轉動很多時，整個座標跟著籃框搬家：背景、軌跡、人都一起平移，球員才不會跑到範圍外
    rebase() {
      const { w, h, lock } = this, a = lock.dx, b = lock.dy; if (Math.abs(a) < w * .05 && Math.abs(b) < h * .06) return;
      for (const k of ['by', 'br', 'bb', 'prev', 'still', 'known']) {
        const s = this[k], d = this.spare?.[k] || new s.constructor(s.length); d.fill(0);
        for (let y = Math.max(0, b), y1 = Math.min(h, h + b), x0 = Math.max(0, a), x1 = Math.min(w, w + a); y < y1 && x1 > x0; y++) d.set(s.subarray((y - b) * w + x0 - a, (y - b) * w + x1 - a), y * w + x0);
        this[k] = d; (this.spare ||= {})[k] = s;
      }
      this.cx += a; this.cy += b; this.base[0] += a; this.base[1] += b; lock.dx = lock.dy = 0;
      const all = new Set(), pt = p => p && all.add(p); for (const k of [...this.tracks, ...this.gone]) { k.pts.forEach(pt); k.before?.forEach(pt); } if (this.shot) { const s = this.shot; s.path.forEach(pt); s.hoop.forEach(pt); pt(s.feet); } this.balls.forEach(pt); this.fixed.forEach(pt); this.fixed.forEach(pt);
      for (const p of all) { p.x += a; p.y += b; }
      const men = new Set(this.shot?.who.map(q => q.box)); for (const f of this.people) f.p.forEach(p => men.add(p)); for (const p of men) { p.x0 += a; p.x1 += a; p.fx += a; p.y0 += b; p.y1 += b; }
      if (this.cam) { // 鏡頭還在原地，只是轉了方向
        const c = this.cam.slice(), v0 = view(c, w, h, 0, 0, 3.05), tx = v0[0] + a, ty = v0[1] + b;
        for (let i = 0; i < 8; i++) { const v = view(c, w, h, 0, 0, 3.05); c[4] += (v[0] - tx) / (c[6] * w); c[3] += (ty - v[1]) / (c[6] * w); }
        this.cam = c; this.H = floor(c, w, h);
      } else if (this.H) { const H = this.H; this.H = [H[0], H[1], H[2] - H[0] * a - H[1] * b, H[3], H[4], H[5] - H[3] * a - H[4] * b, H[6], H[7], H[8] - H[6] * a - H[7] * b]; }
      this.onshift?.(a, b);
    }

    // 螢幕錄影常有幾個像素的白邊或黑邊：它不會跟著鏡頭轉，會被當成一直在動的東西，還會把人連成一片，所以當作畫面外。
    // 寬的單色區塊可能是夜空或白牆，球會飛過去，不能排除
    frame(px) {
      const { w, h } = this, lum = (x, y) => { const j = (y * w + x) * 4; return (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8; };
      const side = (len, across, at) => { // 從邊緣往內數，有幾條線是整條同一個顏色
        const line = i => { let lo = 255, hi = 0; for (let k = Math.round(across * .06); k < across * .94; k += 3) { const v = at(i, k); if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; };
        const [a, b] = line(0), max = len * .035; let n = 1; if (b - a > 10) return 0;
        for (; n < max; n++) { const [lo, hi] = line(n); if (hi - lo > 10 || Math.abs(lo - a) > 10) return n + 2; }
        return 0;
      };
      return [side(w, h, (i, k) => lum(i, k)), side(h, w, (i, k) => lum(k, i)), side(w, h, (i, k) => lum(w - 1 - i, k)), side(h, w, (i, k) => lum(k, h - 1 - i))];
    }

    segment(px, dt) {
      const { w, h, by, br, bb, prev, still, mask, known } = this, n = w * h;
      const first = this.frames === 0, warm = this.frames < 12, rate = warm ? 0.25 : 0.04;
      const absorb = Math.max(60, Math.round(8 / Math.max(dt, 0.01)));
      let count = 0;
      const { dx: mx, dy: my } = this.lock, [el, et, er, eb] = first || !this.edge ? this.edge = this.frame(px) : this.edge, xa = Math.max(0, el - mx), xb = Math.min(w, w - er - mx);
      for (let v = 0; v < h; v++) {
        const o = v * w, on = v + my >= et && v + my < h - eb, a = on ? xa : w, z = on ? xb : w;
        for (let x = 0; x < w; x++) if (x < a || x >= z) { mask[o + x] = 0; known[o + x] = 0; } else x = z - 1; // 移出畫面的邊緣
        for (let i = o + a, e = o + z, j = ((v + my) * w + a + mx) * 4; i < e; i++, j += 4) {
          const r = px[j], g = px[j + 1], b = px[j + 2], y = (r * 77 + g * 150 + b * 29) >> 8;
          const cr = r - y, cb = b - y;
          if (first || !known[i]) { by[i] = y; br[i] = cr; bb[i] = cb; prev[i] = y; mask[i] = 0; still[i] = 0; known[i] = 1; continue; } // 鏡頭轉過來才第一次看到的地方，直接當背景
          const dy = y - by[i], e1 = cr - br[i], e2 = cb - bb[i], dc = (e1 < 0 ? -e1 : e1) + (e2 < 0 ? -e2 : e2);
          let fg = dc > 26 || dy > 24 || dy < -24;
          if (fg && dy < 0 && dc < 14 && y > by[i] * 0.55) fg = false; // 影子
          const d = y - prev[i]; prev[i] = y;
          if (fg && i > w && i < n - w) for (const k of [i - 1, i + 1, i - w, i + w]) { // 鏡頭晃了不到一格時，邊緣會露出一條線：和隔壁的背景一樣就不算
            const q = y - by[k], u = cr - br[k], v = cb - bb[k]; if (q < 16 && q > -16 && u < 11 && u > -11 && v < 11 && v > -11 && known[k]) { fg = false; break; }
          }
          if (fg) {
            count++; mask[i] = 1;
            if (d < 7 && d > -7) { if (++still[i] > absorb) { by[i] = y; br[i] = cr; bb[i] = cb; still[i] = 0; } }
            else still[i] = 0;
          } else {
            mask[i] = 0; still[i] = 0;
            by[i] += dy * rate; br[i] += e1 * rate; bb[i] += e2 * rate;
          }
        }
      }
      this.frames++;
      if (count > n * 0.45) { this.frames = 0; this.tracks = []; this.shot = null; this.moved = true; return false; }
      if (this.frames % 4 === 0) this.haunt(px);
      return this.frames > 3;
    }

    // 殘影：開始時站在畫面裡的人會被當成背景，走開後原地留下一個人形，會和真的人黏在一起。
    // 把前景切成顏色相近的小塊，看它的外緣：現在的畫面和旁邊連得起來、背景卻接不上，就是殘影，馬上改成現在的樣子
    haunt(px) {
      const { w, h, mask, known, prev, by, br, bb, R, cx, cy, lock } = this, n = w * h, tag = this.tag ||= new Uint8Array(n), Q = this.pile ||= new Int32Array(n), off = lock.dy * w + lock.dx;
      const hx0 = cx - 1.3 * R, hx1 = cx + 1.3 * R, hy0 = cy - 1.6 * R, hy1 = cy + 1.6 * R, red = i => px[(i + off) * 4] - prev[i], side = [1, -1, w, -w]; tag.fill(0);
      for (let s = 3 * w; s < n - 3 * w; s++) {
        if (!mask[s] || tag[s]) continue; let a = 0, z = 1, now = 0, was = 0, near = 0; Q[0] = s; tag[s] = 1;
        while (a < z) {
          const i = Q[a++], y = prev[i], c = red(i), x = i % w; if (x < 3 || x > w - 4 || i < 3 * w || i >= n - 3 * w) continue;
          for (const d of side) {
            const k = i + d; if (mask[k]) { const e = prev[k] - y, f = red(k) - c; if (e < 7 && e > -7 && f < 8 && f > -8) { if (!tag[k]) { tag[k] = 1; Q[z++] = k; } } else if (Math.abs(e) + Math.abs(f) > 18) near++; continue; }
            const q = i + 3 * d; if (!known[q] || mask[q]) continue; const e = Math.abs(y - prev[q]) + Math.abs(c - red(q)) > 18, f = Math.abs(by[i] - by[q]) + Math.abs(br[i] - br[q]) > 18; if (e && !f) now++; else if (f && !e) was++;
          }
        }
        if (z < 12 || was < 4 || was < 1.5 * (now + near)) continue; // 人只移動一點點時，前緣和後緣都會各有一半不像，留著不動
        const u = s % w, v = (s - u) / w; if (u > hx0 && u < hx1 && v > hy0 && v < hy1) continue; // 籃框和籃網另外處理
        for (let q = 0; q < z; q++) { const i = Q[q], j = (i + off) * 4, y = prev[i]; mask[i] = 0; by[i] = y; br[i] = px[j] - y; bb[i] = px[j + 2] - y; this.still[i] = 0; }
      }
    }

    // 校正：籃框兩點、禁區四點、球場尺寸
    calibrate(rim, lane, court) {
      this.setRim(rim[0], rim[1]); this.half = court.half;
      this.H = homography(lane, paint(court));
      const k = solveCamera(rim, lane, this.w, this.h, court);
      this.cam = k && k.err < 12 ? k.c : null;
      return k;
    }

    // 推估站位：spot 是使用者說的鏡頭位置 (公尺)。cam 是靠地上的線算出的鏡頭；沒有的話先用一般鏡頭的焦距，投幾球後再自己修正
    estimate(rim, spot, cam) {
      this.setRim(rim[0], rim[1]); this.est = spot; this.seen = [];
      if (cam) { this.cam = cam; this.H = floor(cam, this.w, this.h); return; }
      const long = Math.max(1, this.h / this.w), f = this.R * Math.hypot(spot[0], spot[1], 1.55) / RIM / this.w / long;
      const off = a => Math.abs(Math.log(a / f)), all = [.38, .75, 1.5].sort((a, b) => off(a) - off(b)); // 超廣角、一般、望遠
      this.lens = all.filter((a, i) => !i || off(a) < .53).map(a => a * long); this.aim([spot[0], spot[1], 1.5, this.lens[0]]);
    }
    aim(q) { this.q = q; this.cam = placeCamera(this.cx, this.cy, this.w, this.h, q); this.H = floor(this.cam, this.w, this.h); }

    // 推估一球的站位：先看軌跡和重力，再看出手時球的大小（遠近），最後看腳相對籃框的位置
    locate(s, cam = this.cam, H = this.H) {
      const f = fitArc(s.path, cam, this.w, this.h, this.cy, this.R, null), on = (x, y) => Math.abs(x) < 8.5 && y > -1.5 && y < 13;
      if (f && f.err < 6 && on(...f.rel)) return f.rel;
      const q = s.path.slice(0, 4).sort((a, b) => a.d - b.d)[Math.min(2, s.path.length >> 1)], k = BALL * cam[6] * this.w / q.d, X = (q.x - this.w / 2) / (cam[6] * this.w) * k;
      const x = cam[0] + X * Math.cos(cam[4]) + k * Math.sin(cam[4]), y = cam[1] + X * Math.sin(cam[4]) - k * Math.cos(cam[4]); if (on(x, y)) return [x, y];
      const p = s.feet && !s.feet.cut && project(H, s.feet.x, s.feet.y); return p && on(...p) ? p : null;
    }

    // 用已經投的球修正鏡頭位置、高度和焦距：軌跡推算的站位要和腳的位置一致。分段執行，才不會卡住畫面
    *tune() {
      const { w, h, est } = this, all = this.seen.slice(), set = all.slice(-12), mw = this.R / w, sq = v => v * v;
      const cost = function* (q, f0) {
        const cam = placeCamera(this.cx, this.cy, w, h, q), H = floor(cam, w, h), rw = RIM * q[3] / Math.hypot(q[0], q[1], 3.05 - q[2]);
        let c = .3 * (sq((q[2] - 1.5) / .5) + sq(q[0] - est[0]) + sq(q[1] - est[1]) + sq(Math.log(q[3] / f0) / .1) + sq(Math.log(rw / mw) / .2));
        for (const s of set) {
          yield; const r = fitArc(s.path, cam, w, h, this.cy, this.R, null); if (!r || r.err > 8) { c += 1.5; continue; }
          c += sq(r.err) / (sq(r.err) + 4); if (!s.feet || s.feet.cut) continue;
          const p = project(H, s.feet.x, s.feet.y), d = sq(p[0] - r.rel[0]) + sq(p[1] - r.rel[1]); c += d / (d + 1);
        }
        return c;
      }.bind(this);
      let win = null;
      for (const f0 of this.lens) {
        let q = [est[0], est[1], 1.5, f0], best = yield* cost(q, f0);
        for (const st of [.6, .3, .15]) for (let n = 0, go = true; go && n < 4; n++) {
          go = false;
          for (const i of [3, 2, 1, 0]) for (const sg of [-1, 1]) {
            const u = q.slice(); u[i] += sg * st * [1, 1, .6, .13 * f0][i]; if (u[2] < .4 || u[2] > 3.6) continue;
            const k = yield* cost(u, f0); if (k < best - 1e-4) { best = k; q = u; go = true; break; }
          }
        }
        if (!win || best < win[0]) win = [best, q];
      }
      this.aim(win[1]); const out = []; for (const s of all) { yield; out.push([s.t, this.locate(s)]); } return out;
    }

    // 以水平線段做連通元件
    blobs(mask = this.mask, X0 = 0, Y0 = 0, X1 = this.w, Y1 = this.h) {
      const { w } = this, par = [], st = [];
      const find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
      let last = [];
      for (let y = Y0; y < Y1; y++) {
        const row = []; let x = X0, k = 0; const o = y * w;
        while (x < X1) {
          if (!mask[o + x]) { x++; continue; }
          const s = x; let e = x, area = 0;
          while (x < X1 && (mask[o + x] || (x + 1 < X1 && mask[o + x + 1]))) { if (mask[o + x]) { e = x; area++; } x++; }
          let id = -1;
          while (k < last.length && last[k][1] < s - 1) k++;
          for (let m = k; m < last.length && last[m][0] <= e + 1; m++) {
            const q = find(last[m][2]);
            if (id < 0) id = q;
            else if (q !== id) {
              const A = st[id], B = st[q]; par[q] = id;
              A.a += B.a; A.sx += B.sx; A.sy += B.sy;
              A.x0 = Math.min(A.x0, B.x0); A.x1 = Math.max(A.x1, B.x1); A.y0 = Math.min(A.y0, B.y0); A.y1 = Math.max(A.y1, B.y1);
            }
          }
          if (id < 0) { id = par.length; par.push(id); st.push({ a: 0, sx: 0, sy: 0, x0: s, x1: e, y0: y, y1: y }); }
          const S = st[id];
          S.a += area; S.sx += (s + e) / 2 * area; S.sy += y * area;
          if (s < S.x0) S.x0 = s; if (e > S.x1) S.x1 = e; if (y > S.y1) S.y1 = y;
          row.push([s, e, id]);
        }
        last = row;
      }
      return st.filter((s, i) => par[i] === i && s.a >= 5);
    }

    // 籃框附近的球常和旁邊的細線（籃板邊、支架、籃網）黏成一塊：把前景削掉一圈再找，細線會消失，球還在
    peel() {
      const { w, h, mask, R, cx, cy } = this, X0 = Math.max(1, cx - 4 * R | 0), X1 = Math.min(w - 1, cx + 4 * R | 0), Y0 = Math.max(1, cy - 6 * R | 0), Y1 = Math.min(h - 1, cy + 2.2 * R | 0); if (this.D < 9 || X1 <= X0 || Y1 <= Y0) return [];
      const m = this.thin ||= new Uint8Array(w * h);
      for (let y = Y0; y < Y1; y++) for (let i = y * w + X0, e = y * w + X1; i < e; i++) m[i] = mask[i] & mask[i - 1] & mask[i + 1] & mask[i - w] & mask[i + w];
      return this.blobs(m, X0, Y0, X1, Y1).map(b => ({ a: b.a, x: b.sx / b.a, y: b.sy / b.a, bw: b.x1 - b.x0 + 3, bh: b.y1 - b.y0 + 3, d: Math.sqrt(4 * b.a / Math.PI) + 2 }));
    }

    findPeople(bl) {
      const min = this.D * this.D * 1.2;
      const big = bl.filter(b => b.a > min).map(b => ({ x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, a: b.a }));
      for (let i = 0; i < big.length; i++) for (let j = big.length - 1; j > i; j--) {
        const A = big[i], B = big[j], gap = Math.max(A.y0, B.y0) - Math.min(A.y1, B.y1);
        if (Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0) > -this.D * .5 && gap < this.D) {
          A.x0 = Math.min(A.x0, B.x0); A.x1 = Math.max(A.x1, B.x1); A.y0 = Math.min(A.y0, B.y0); A.y1 = Math.max(A.y1, B.y1); A.a += B.a;
          big.splice(j, 1); j = big.length;
        }
      }
      for (const s of bl) if (s.a <= min && s.a > this.D * this.D * .08 && Math.min(s.x1 - s.x0, s.y1 - s.y0) > this.D * .15) for (const A of big) // 補回小碎塊（腳、手），但不要地上的細線
        if (s.sx / s.a > A.x0 - this.D * .3 && s.sx / s.a < A.x1 + this.D * .3 && s.y0 > A.y1 && s.y0 - A.y1 < (A.y1 - A.y0) * .25) A.y1 = s.y1;
      return big.filter(b => b.y1 - b.y0 > this.R * 1.9 && b.y1 > this.cy + this.R * 2.5);
    }
    feetX(p) { // 最下方 8% 的前景中心
      const { w, mask } = this; let s = 0, n = 0;
      for (let y = Math.floor(p.y1 - (p.y1 - p.y0) * .08); y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++) if (mask[y * w + x]) { s += x; n++; }
      return n ? s / n : (p.x0 + p.x1) / 2;
    }

    // 和上一格是不是同一張畫面：隔幾個像素抽樣，連一點明顯的變化都沒有才算
    same(px) {
      const { w, h } = this, q = this.thumb ||= new Uint8Array(Math.ceil(w / 3) * Math.ceil(h / 3)), old = this.frames > 0; let i = 0, sum = 0, big = 0;
      for (let y = 0; y < h; y += 3) for (let x = 0, j = (y * w) * 4 + 1; x < w; x += 3, j += 12, i++) { const d = px[j] - q[i]; sum += d < 0 ? -d : d; if (d > 12 || d < -12) big++; q[i] = px[j]; }
      sum /= i; const usual = this.usual ?? 99; if (old && big) this.usual = usual > 90 ? sum : usual * .8 + sum * .2; this.cut = old && sum > 22 && sum > 2.5 * usual; // 整個畫面突然全變：剪接換了鏡頭
      return old && !big && sum < .8;
    }
    // 鏡頭轉動或拉近拉遠時，比對用的樣板會過期：直接再看一次籃框在哪，把位置和大小對回來
    anchor(px) {
      const { w, h, cx, cy, R, lock: S0 } = this, lost = S0.bad > 1; if (lost ? S0.bad % 2 : this.shot || this.frames % (this.sizes.length < 5 ? 6 : 20) !== 5) return;
      const q = findHoop(px, w, h, [cx + S0.dx, cy + S0.dy], R); if (!q?.hoop) return; let S = S0; const k = (q.rim[1][0] - q.rim[0][0]) / R; if (k < .7 || k > 1.4) return;
      const ox = Math.round((q.rim[0][0] + q.rim[1][0]) / 2 - cx - S.dx), oy = Math.round((q.rim[0][1] + q.rim[1][1]) / 2 - cy - S.dy), off = Math.hypot(ox, oy) / R;
      if (!lost && !this.H) { // 一開始那一格量到的寬度可能偏窄，看五次取中間值
        this.sizes.push(k); if (this.sizes.length > 5) this.sizes.shift(); const m = this.sizes.length > 4 ? this.sizes.slice().sort((a, b) => a - b)[2] : 1; if (m < .92 || m > 1.08) { this.R *= m; this.D *= m; this.g *= m; this.sizes = []; S.p = this.home = null; this.steady(px); S = this.lock; }
      }
      this.slip = off > .3 ? this.slip + 1 : 0; if (!lost && this.slip < 2) { if (off < .15 && S.p && this.home && Math.hypot(this.home.x - cx - S.dx, this.home.y - cy - S.dy) > .3 * R) this.home = { p: S.p.slice(), x: cx + S.dx, y: cy + S.dy, marks: this.marks(px) }; return; } // 鏡頭慢慢轉到新的地方，也確定看到籃框
      this.slip = 0; if (!lost || off > .15) { S.dx += ox; S.dy += oy; } S.p = this.home = null; S.bad = 0; this.steady(px);
    }
    // 球心附近的顏色（彩度、亮度），用來分辨球和籃板反光、籃網、手
    tone(px, c) {
      const { w, h, lock } = this, X = Math.round(c.x + lock.dx), Y = Math.round(c.y + lock.dy), k = Math.max(1, Math.round(c.d / 6)); let r = 0, g = 0, b = 0, n = 0;
      for (let y = Math.max(0, Y - k); y <= Math.min(h - 1, Y + k); y++) for (let x = Math.max(0, X - k); x <= Math.min(w - 1, X + k); x++) { const j = (y * w + x) * 4; r += px[j]; g += px[j + 1]; b += px[j + 2]; n++; }
      n ||= 1; const l = (r * .3 + g * .59 + b * .11) / n; return [r / n - l, b / n - l, l * .4];
    }

    process(px, t) {
      const dt = this.lastT == null ? 1 / 30 : t - this.lastT;
      if (dt <= 0) return null;
      if (dt > 0.6) { this.tracks = []; this.shot = null; }
      if (this.same(px)) return null; // 重複的畫面（螢幕錄影、掉格）沒有新資訊，還會讓球看起來停住
      this.lastT = t; this.moved = false;
      this.steady(px); if (this.cut && this.lock.bad) this.lock.bad = 99; else this.anchor(px); if (this.lock?.bad > 12) { const e = this.flush(); this.lock = this.home = null; this.frames = 0; this.tracks = []; this.shot = null; this.moved = true; return e; }
      this.rebase();
      const X = this.base[0] + this.lock.dx, Y = this.base[1] + this.lock.dy, way = this.way; if (this.frames < 2) way.length = 0;
      way.push([t, X, Y]); while (way[0][0] < t - 1.2) way.shift();
      if (!this.shot && Math.hypot(X - way[0][1], Y - way[0][2]) > this.w * .035) { this.known.fill(0); way.length = 0; } // 鏡頭轉了一段：遠近景錯開了，背景重新學
      if (!this.segment(px, dt)) { this.balls = []; return null; }
      const { R, D, cx, cy } = this, bl = this.blobs();
      const people = this.findPeople(bl);
      for (const p of people) p.fx = this.feetX(p);
      this.people.push({ t, p: people });
      while (this.people.length && this.people[0].t < t - 5) this.people.shift();

      const near = []; this.px = px;
      this.balls = [];
      for (const b of bl) {
        const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1, d = Math.sqrt(4 * b.a / Math.PI);
        const c = { x: b.sx / b.a, y: b.sy / b.a, d, t }, asp = Math.max(bw, bh) / Math.min(bw, bh), fill = b.a / (bw * bh);
        if (d > .45 * D && d < 2.4 * D && fill > .25 && asp < 3 && Math.abs(c.x - cx) < 3 * R && c.y > cy - 3 * R && c.y < cy + 3.2 * R) near.push(c);
        if (d < Math.max(3, .45 * D) || d > 4.6 * D || asp > 2.2 || fill < .45) continue;
        this.balls.push(c);
      }
      for (const b of this.peel()) {
        const asp = Math.max(b.bw, b.bh) / Math.min(b.bw, b.bh); if (b.d < .6 * D || b.d > 1.9 * D || asp > 1.7 || b.a < .5 * (b.bw - 2) * (b.bh - 2)) continue; const c = { x: b.x, y: b.y, d: b.d, t }, dup = q => Math.hypot(q.x - c.x, q.y - c.y) < .5 * D;
        if (!this.balls.some(dup)) this.balls.push(c); if (Math.abs(c.x - cx) < 3 * R && c.y > cy - 3 * R && c.y < cy + 3.2 * R && !near.some(dup)) near.push(c);
      }
      this.track(t); this.settle(px, t);
      // 一直在同一個地方出現的東西不是球：鏡頭轉過後，籃框邊緣常會留下忽隱忽現的殘影
      this.fixed = this.fixed.filter(f => f.t > t - .6);
      for (const c of near) { const f = this.fixed.find(f => Math.hypot(f.x - c.x, f.y - c.y) < .12 * R); if (!f) this.fixed.push({ x: c.x, y: c.y, t0: t, t, n: 1 }); else if (f.t !== t) { f.t = t; f.n++; } }
      const ghost = c => this.fixed.some(f => f.n > 2 && t - f.t0 > .25 && Math.hypot(f.x - c.x, f.y - c.y) < .15 * R);
      let n = 0, k = 0; const x1 = Math.min(this.w, cx + .42 * R), y1 = Math.min(this.h, cy + R); // 籃網這一塊有多少像素在動
      for (let y = Math.max(0, cy + .12 * R | 0); y < y1; y++) for (let x = Math.max(0, cx - .42 * R | 0); x < x1; x++) { n++; k += this.mask[y * this.w + x]; }
      this.netLog.push([t, n ? k / n : 0]); while (this.netLog[0][0] < t - 2.5) this.netLog.shift();
      return this.judge(near.filter(c => !ghost(c)), t);
    }

    track(t) {
      const { D } = this, free = new Set(this.balls), pairs = [];
      for (const k of this.tracks) {
        const p = k.pts, a = p[p.length - 1], dt = t - a.t;
        let x = a.x, y = a.y, gate = 2.6 * a.d + 6 * dt * this.R;
        if (p.length > 1) {
          const b = p[Math.max(0, p.length - 4)], s = a.t - b.t, gr = this.g * a.d / D;
          k.vx = (a.x - b.x) / s; k.vy = (a.y - b.y) / s + gr * s / 2;
          x += k.vx * dt; y += k.vy * dt + gr * dt * dt / 2;
          gate = Math.max(.9 * a.d, 4) + .3 * Math.hypot(k.vx, k.vy) * dt;
        }
        for (const c of this.balls) {
          const e = Math.hypot(c.x - x, c.y - y), r = c.d / a.d;
          if (e < gate && r > .5 && r < 2) pairs.push([e + Math.abs(Math.log(r)) * a.d, k, c]);
        }
      }
      pairs.sort((a, b) => a[0] - b[0]);
      const used = new Set();
      for (const [, k, c] of pairs) if (!used.has(k) && free.has(c)) { used.add(k); free.delete(c); k.pts.push(c); if (k.pts.length > 2) c.tone = this.tone(this.px, c); }
      this.tracks = this.tracks.filter(k => {
        const a = k.pts[k.pts.length - 1];
        if (t - a.t < .22) return true;
        if ((k.pts.length > 4 || k.pts.length > 2 && a.d > .8 * D && a.y + k.vy * .2 < 0) && k.vy < -2 * this.R) this.gone.push(k); // 往上飛的時候不見了：飛出畫面上緣（人離鏡頭近時只看得到三、四格），或背景太雜看不到
        return false;
      });
      this.gone = this.gone.filter(k => t - k.pts[k.pts.length - 1].t < 2);
      for (const c of free) {
        const k = { pts: [c], vx: 0, vy: 0 };
        if (c.y < 3.5 * c.d) { // 從上緣回來，接回原本那條
          const i = this.gone.findIndex(q => { const a = q.pts[q.pts.length - 1]; return Math.abs(c.x - (a.x + q.vx * (t - a.t) * .8)) < 3 * this.R + .3 * Math.abs(q.vx) * (t - a.t) && this.airtime(q, c) < .6; }); // 飛的時間也要合理：進球後在地上彈起來的球，也會往上飛到看不見
          if (i >= 0) k.before = this.gone.splice(i, 1)[0].pts;
        }
        this.tracks.push(k);
      }
      if (this.tracks.length > 60) this.tracks = this.tracks.map((k, i) => [k.before ? 1e3 : k.pts.length - (t - k.pts.at(-1).t) * 60, i, k]).sort((a, b) => b[0] - a[0] || b[1] - a[1]).slice(0, 60).map(q => q[2]); // 觀眾多時雜點也多：留住追得久的
    }

    // 停在原地不動的小塊不是球（一開始就在畫面裡的東西離開後留下的殘影、閃爍的觀眾）：併入背景
    settle(px, t) {
      const { w, h } = this, { dx, dy } = this.lock;
      this.tracks = this.tracks.filter(k => {
        const p = k.pts, a = p[p.length - 1]; if (a.t !== t || t - p[0].t < 1.2) return true;
        for (let i = p.length - 1; i >= 0 && t - p[i].t < 1.2; i--) if (Math.abs(p[i].x - a.x) > 3 || Math.abs(p[i].y - a.y) > 3) return true;
        const r = Math.ceil(a.d * .8);
        for (let y = Math.max(0, a.y - r | 0); y < Math.min(h, a.y + r); y++) for (let x = Math.max(0, a.x - r | 0); x < Math.min(w, a.x + r); x++) {
          const u = x + dx, v = y + dy, i = y * w + x; if (!this.mask[i] || u < 0 || v < 0 || u >= w || v >= h) continue;
          const j = (v * w + u) * 4, l = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8; this.by[i] = l; this.br[i] = px[j] - l; this.bb[i] = px[j + 2] - l;
        }
        return false;
      });
    }

    // 球到籃框之後，籃網比平常多動了多少。真的進球時整個網會被拉開、翻起來，而且持續好幾格；打框彈出只有一瞬間
    netRise(t0) {
      const f = (a, b) => this.netLog.filter(q => q[0] >= t0 + a && q[0] <= t0 + b).map(q => q[1]).sort((x, y) => x - y), a = f(-.6, -.05), b = f(.02, .52);
      this.busy = a.length > 2 && a[a.length >> 1] > .06; // 球到之前籃網那邊就有東西在動，通常是籃下的人舉手：這時籃網「沒動」不能當作沒進
      return a.length < 3 || b.length < 4 ? null : b[Math.floor(b.length * .55)] - a[a.length >> 1];
    }
    // 籃網說了什麼：1 進球、-1 沒進、0 看不出來。每個球場的籃網和背景不同，用這次練習裡確定的進球校準門檻
    netSays(t0) {
      const r = this.rise = this.net === false ? null : this.netRise(t0); if (r == null) return 0;
      const typ = this.swings.length ? [...this.swings].sort((x, y) => x - y)[this.swings.length >> 1] : 0, hi = typ > .1 ? Math.max(.09, Math.min(.2, typ * .5)) : .2;
      return r > hi ? 1 : !this.busy && typ > .14 && r < typ * .28 ? -1 : 0;
    }

    // 去掉出手前拿在手上的部分：從最高點往回走到球不再快速上升
    trim(all) {
      let top = 0; all.forEach((p, i) => { if (p.y < all[top].y) top = i; });
      let fast = 0;
      for (let i = top; i > 0; i--) fast = Math.max(fast, (all[i - 1].y - all[i].y) / (all[i].t - all[i - 1].t));
      let i = top, gone = false;
      while (i > 0) {
        const v = (all[i - 1].y - all[i].y) / (all[i].t - all[i - 1].t);
        if (v > .6 * fast) gone = true;
        if (gone && v < .45 * fast) break;
        i--;
      }
      return all.slice(i);
    }

    // 正在飛向籃框的球（畫面用）：出手後幾格就能認出來，不用等到球快進籃框
    flight(t) {
      const { R, D, cx, cy } = this; let best = null;
      for (const k of this.tracks) {
        const p = k.pts, n = p.length, a = p[n - 1]; if (n < 4 || t - a.t > .1) continue;
        if (!k.fly && k.vy < 0) {
          const g = this.g * a.d / D, up = k.vy * k.vy / 2 / g, land = Math.sqrt(2 * Math.max(0, up + cy - a.y) / g) - k.vy / g, b = p[Math.max(0, n - 6)];
          k.fly = a.y - up < cy - .2 * R && b.y - a.y > .9 * a.d && a.d < 2.2 * D && a.d > .55 * D && Math.abs(a.x + k.vx * land - cx) < 3 * R + .2 * Math.abs(a.x - cx);
        }
        if ((k.fly || k.before) && (!best || n > best.pts.length)) best = k;
      }
      best ||= this.gone.findLast?.(k => k.fly); // 飛出畫面上緣時先留著，等它回來
      return best && this.trim(best.before ? best.before.concat(best.pts) : best.pts);
    }

    // 一出現就在籃框上方快速往下掉：前半段飛在畫面外，或被雜亂的背景蓋住
    plunge(k) { const p = k.pts, a = p[0], b = p[Math.min(p.length - 1, 3)]; return a.y < this.cy - this.R && (b.y - a.y) / (b.t - a.t) > 4 * this.R; }
    // 往上飛出去的 q 如果就是現在掉下來的 c，照重力該飛多久？回傳和實際時間差幾倍（取對數，0 是剛好）
    airtime(q, c) {
      const a = q.pts[q.pts.length - 1], g = this.g * (a.d + c.d) / 2 / this.D, top = Math.min(c.y - .2 * this.R, a.y - q.vy * q.vy / 2 / g);
      return Math.abs(Math.log((c.t - a.t) / (-q.vy / g + Math.sqrt(2 * Math.max(0, c.y - top) / g))));
    }
    // 找出這顆球出手時的那段軌跡：照重力推算，飛這麼久應該剛好落到這裡
    rejoin(k) {
      const c = k.pts[0]; let best = -1, be = .55;
      this.gone.forEach((q, i) => {
        const a = q.pts[q.pts.length - 1], dt = c.t - a.t; if (dt < .05 || q === k) return;
        const e = this.airtime(q, c) + Math.max(0, Math.abs(c.x - a.x - q.vx * .85 * dt) - 1.5 * this.R) / (2 * this.R + Math.abs(q.vx) * dt); if (e < be) { be = e; best = i; }
      });
      return best < 0 ? undefined : this.gone.splice(best, 1)[0].pts;
    }

    // 這條軌跡是不是正往籃框落下的投籃
    isShot(k) {
      if (!k.before && k.pts.length > 2 && this.plunge(k)) k.before = this.rejoin(k);
      const { R, D, cx, cy } = this, own = k.pts, all = this.trim(k.before ? k.before.concat(own) : own), drop0 = !k.before && this.plunge(k);
      if (own.length < 3 || all[all.length - 1].t - all[0].t < (drop0 ? .09 : .155) || all.length < (drop0 ? 3 : 4)) return false; // 用時間算，格率低時才不會漏
      const a = own[own.length - 1], b = own[own.length - 3], s = all[0];
      if (a.y <= b.y || Math.abs(a.x - cx) > 2.6 * R || a.y < cy - 2.2 * R || a.y > cy + .4 * R) return false;
      let top = 1e9; for (const p of all) if (p.y < top) top = p.y;
      const drop = !k.before && (own[0].y < 3.5 * own[0].d || this.plunge(k)); // 高弧度的球從畫面上緣落下來
      const back = own[0].y < cy - R && (k.before ? own[0].y < 3.5 * own[0].d : Math.min(own[0].x, this.w - own[0].x) < 3 * own[0].d); // 飛出上緣又回來，或投籃的人在畫面外、球從旁邊飛進來
      if (top > cy - .35 * R || !back && (drop ? own[0].y > cy - R : s.y - top < .4 * R && !(s.y - top > .15 * R && this.tipIn(k, s)))) return false;
      const size = own.slice(-4).reduce((m, p) => m + p.d, 0) / Math.min(4, own.length);
      if (size > 1.75 * D) return false;
      const far = Math.hypot(s.x - cx, s.y - cy);
      if (far < 1.3 * R && s.y < cy + .3 * R && s.d < 1.3 * D && !this.tipIn(k, s)) return false; // 從籃框彈起來的球
      if (!k.before && !(drop0 && a.t - s.t < .3)) { // 加速度要像重力；只看到最後一小段時量不準，前面已經檢查過速度
        const m = all[all.length >> 1], h1 = m.t - s.t, h2 = a.t - m.t;
        const acc = 2 * ((a.y - m.y) / h2 - (m.y - s.y) / h1) / (h1 + h2);
        if (acc < .4 * this.g && !(acc > .12 * this.g && this.tipIn(k, s)) || acc > 4.5 * this.g) return false; // 籃下的球常在框上滾一下才進
      }
      return true;
    }

    // 在籃下投的球，離開手的時候已經在籃框旁邊，看起來很像從籃框彈起來的。差別是：之前沒有別的球落到這裡，而且正下方有人舉手
    tipIn(k, s) {
      const { R } = this; if (k.before || s.t < this.quiet + .1 || s.t - k.pts[0].t > .1) return false;
      const fell = [...this.tracks, ...this.gone].some(q => q !== k && q.pts.some((p, i) => { const a = q.pts[i - 2]; return a && p.t < s.t + .04 && p.t > s.t - .35 && p.y > a.y + .1 * R && p.d > .55 * s.d && Math.hypot(p.x - s.x, p.y - s.y) < 1.2 * R; }));
      return !fell && this.shooters(s).some(q => s.y < q.box.y0 + q.h * .15);
    }

    // 出手的人：球剛離手時在球附近的每個人都是候選，按 2D 距離排序。同一個人在幾格裡的框合在一起
    shooters(p0) {
      const t0 = p0.t, all = [];
      for (const f of this.people) {
        if (f.t < t0 - .25 || f.t > t0 + .1) continue;
        for (const p of f.p) {
          const h = p.y1 - p.y0, mx = (p.x0 + p.x1) / 2, dx = Math.abs(p0.x - mx);
          if (dx > h * .7 || p0.y > p.y0 + h * .55 || p0.y < p.y0 - h * .9 || p0.d > h * .29) continue; // 球比這個人該拿的球大一倍以上：出手的人在畫面外，這是後面的別人
          const e = dx + Math.abs(p0.y - p.y0) * .5 + Math.abs(f.t - t0) * h * .5, o = all.find(o => Math.abs(o.box.fx - p.fx) < h * .3 && Math.abs(o.box.y1 - p.y1) < h * .35);
          if (!o) all.push({ e, box: p }); else if (e < o.e) { o.e = e; o.box = p; }
        }
      }
      return all.sort((a, b) => a.e - b.e).slice(0, 4).map(({ e, box }) => {
        const h = box.y1 - box.y0, feet = [];
        for (const f of this.people) {
          if (f.t < t0 - .7 || f.t > t0 + .05) continue;
          for (const p of f.p) if (Math.abs(p.fx - box.fx) < h * .3 && Math.abs(p.y1 - box.y1) < h * .35) feet.push([p.fx, p.y1]);
        }
        feet.sort((a, b) => b[1] - a[1]); // 起跳前腳踩在地上：取最低的位置
        const q = feet.slice(Math.floor(feet.length * .1), Math.max(1, Math.ceil(feet.length * .5)));
        const m = i => q.map(v => v[i]).sort((a, b) => a - b)[q.length >> 1];
        return q.length ? { e, x: m(0), y: m(1), h, box, cut: m(1) >= this.h - 2 } : null;
      }).filter(Boolean);
    }

    // 開始跟一球
    open(k, t) {
      const path = this.trim(k.before ? k.before.concat(k.pts) : k.pts);
      const own = k.pts.slice(-6), md = a => a.sort((x, y) => x - y)[a.length >> 1], tones = own.map(p => p.tone).filter(Boolean);
      this.shot = { tone: tones.length ? [0, 1, 2].map(i => md(tones.map(q => q[i]))) : null, d: md(own.map(p => p.d)), t, k, path, pre: path.length, who: this.shooters(path[0]), hoop: path.slice(-3), n: k.pts.length }; this.shot.feet = this.shot.who[0] || null;
      return { type: 'start', path };
    }

    judge(near, t) {
      const { R, cx, cy } = this;
      if (!this.shot) {
        if (t < this.quiet) return null;
        const k = this.tracks.find(k => k.pts[k.pts.length - 1].t === t && this.isShot(k));
        if (!k) return null;
        return this.open(k, t);
      }
      const s = this.shot, last = s.hoop[s.hoop.length - 1];
      if (!s.at && !s.cross && !s.pend && t - s.t > .1) { // 跟著的東西一直沒到籃框，卻有另一顆球正飛過來：剛才跟錯了，換成這顆
        const k = this.tracks.find(k => k !== s.k && k.pts[k.pts.length - 1].t === t && !k.pts.some(p => s.path.includes(p)) && this.isShot(k));
        if (k) { const a = k.pts[0], d = a.t - last.t; if (!(d > 0 && d < .5 && Math.hypot(a.x - last.x, a.y - last.y) < (1 + 8 * d) * R)) return this.open(k, t); }
      }
      // 籃框附近：優先接最像同一顆球的
      let best = null, be = 1e9; const old = s.old || [];
      const dt = t - last.t, prev = s.hoop[Math.max(0, s.hoop.length - 3)], span = Math.max(last.t - prev.t, 1e-3);
      const vx = (last.x - prev.x) / span, vy = (last.y - prev.y) / span;
      for (const c of near) {
        let e = Math.min(Math.hypot(c.x - last.x - vx * dt, c.y - last.y - vy * dt), Math.hypot(c.x - last.x, c.y - last.y) * 1.2); const far = Math.hypot(c.x - last.x, c.y - last.y); if (e >= R * (1 + 4 * dt) || far > R * (.6 + 18 * dt)) continue; // 球不會飛超過每秒 8 公尺
        const idle = old.some(o => Math.hypot(o.x - c.x, o.y - c.y) < .3 * R) && far > .5 * R; if (idle) continue; // 上一格就在那裡、而且離球很遠：是別的東西（人頭、看板）
        const net = Math.abs(c.x - cx) < .55 * R && c.y > cy && c.y < cy + R; if (c.d < .55 * s.d && !net) continue; // 太小：雜點或反光。在籃網後面時球會被網子切碎，可以小一點
        if (s.tone) { const q = this.tone(this.px, c), off = Math.hypot(q[0] - s.tone[0], q[1] - s.tone[1], q[2] - s.tone[2]); e += R * (Math.min(.6, Math.max(0, off - 12) / 60) + .5 * Math.min(1, Math.abs(Math.log(c.d / s.d)))); } // 大小或顏色不像這顆球：可能是籃板上的反光
        if (e < be) { be = e; best = c; }
      }
      s.old = near.filter(c => c !== best); (s.log ||= []).push([t, best]);
      if (best && !s.pend) { s.hoop.push(best); s.path.push(best); }

      const H = s.hoop, i = H.length - 1;
      if (best && i > 0) {
        const a = H[i - 1], b = H[i];
        if (b.y < a.y - .06 * R && a.y > cy - .7 * R) s.bounce = true;
        if (a.y < cy && b.y >= cy) {
          const x = a.x + (b.x - a.x) * (cy - a.y) / (b.y - a.y);
          s.cross = { x: Math.abs(x - cx) / R, t: a.t + (b.t - a.t) * (cy - a.y) / (b.y - a.y), v: (b.y - a.y) / (b.t - a.t) };
          s.outT = 0;
        } else if (b.y < cy - .1 * R) s.cross = null;
        const c = s.cross;
        if (c && !s.outT && b.y > cy + .85 * R && b.d > .6 * s.d) {
          s.off = Math.abs(b.x - cx) / R; s.outT = b.t;
          const free = c.v * (b.t - c.t) + this.g * (b.t - c.t) ** 2 / 2;
          s.slow = (b.y - cy) / Math.max(free, 1);
        }
      }
      if (best && !s.at && Math.hypot(best.x - cx, best.y - cy) < .9 * R) s.at = t;
      const late = t - s.t, at = s.cross ? s.cross.t : s.at, end = (made, conf) => { // 先等籃網的反應，再下結論
        if (!at || t >= at + .5) return this.verdict(made, conf, at, t);
        s.pend = [made, conf, at]; return null;
      };
      if (s.pend) { const [m, c, a] = s.pend; return t < a + .5 ? null : this.verdict(m, c, a, t); }
      if (at && t > at + .5 && !s.outT && this.netSays(at) > 0 && !this.hands(at)) return this.finish(true, .9, t);
      if (s.outT) {
        // 有籃網時，進球會被網子拖慢；沒被拖慢多半是從籃框前面掉下去
        const c = s.cross, slowed = s.slow < .88;
        // 真的進網的球會被網子收在中間；掉在框前面的球會一路往外偏
        const wide = s.wide = Math.max(0, ...s.path.slice(s.pre).filter(p => p.t > c?.t && p.y > cy + .35 * R && p.y < cy + 1.05 * R && p.d > .6 * s.d).map(p => Math.abs(p.x - cx) / R + .22 * (p.y - cy) / R - .5));
        // 球在網子後面會被遮掉一部分；從框前面掉下去的球則一直是完整的
        const thru = s.log.filter(q => c && q[0] > c.t && q[0] < s.outT && !(q[1] && q[1].y < cy + .1 * R)); s.veil = thru.length ? thru.filter(q => !q[1] || q[1].d < .82 * s.d).length / thru.length : null;
        const inside = c && c.x < .4 && (s.off < .5 || (s.off < .9 && s.slow < .8 && wide < .15) || c.x < .32 && s.off < .9 && s.slow < .5); // 從中間穿過又被拖得很慢，只有籃網做得到
        if (!inside) return end(false, c && c.x < .5 && s.off < .75 ? .5 : .9);
        if (s.veil >= .5 && c.x < .32) return end(true, .85);
        if (this.net !== false && !slowed && !(s.veil == null && c.x < .3 && s.off < .4)) return end(false, .5); // 中間那幾格剛好沒拍到時，看進出的位置
        return end(true, this.net === false ? .7 : s.bounce || s.off >= .5 ? .65 : .95);
      }
      if (best && best.y > cy + .5 * R && Math.abs(best.x - cx) > .95 * R) return end(false, .92);
      if (late > 2.2 || (t - last.t > .7 && late > .7)) {
        // 從框中央落下後就看不到：通常是進球後被站在籃下方向的人擋住
        const hid = s.cross && s.cross.x < .36; return this.verdict(!!hid, hid ? .5 : .8, at, t);
      }
      return null;
    }

    // 影片播完了但最後一球還沒下結論：用已經看到的部分判斷
    flush() {
      const s = this.shot, t = this.lastT; if (!s) return null; if (s.pend) return this.verdict(...s.pend, t); const at = s.cross ? s.cross.t : s.at; if (!at) return null;
      const hid = !!s.cross && s.cross.x < .36 && !s.bounce; return this.verdict(hid, .5, at, t);
    }
    // 球沒有從框中間穿過，而且那時有人的手在籃網旁邊
    hands(at) {
      const { cx, cy, R } = this; if (this.shot.cross?.x < .5) return false;
      return this.people.filter(f => f.t > at - .1 && f.t < at + .5 && f.p.some(p => p.y0 < cy + R && p.y1 > cy + 2 * R && p.x0 < cx + .7 * R && p.x1 > cx - .7 * R)).length > 2;
    }
    // 球飛出上緣、只看到落下來時，出手是什麼時候：從落到籃框的速度算出最高點，再算出整段飛了多久
    released(shot, t0) {
      const p = shot.path.slice(Math.max(0, shot.pre - 4), shot.pre), a = p[0], b = p.at(-1), u = this.R / .45, dt = b.t - a.t; if (p.length < 3 || dt < .06) return t0;
      const g = 9.81 * u, v = (b.y - a.y) / dt + g * dt / 2, k = v * v + 2 * g * (this.cy - b.y); if (v <= 0 || k <= 0) return t0; const w = Math.sqrt(k), s = w / u, z = Math.min(6.5, s); // 到籃框時每秒落下幾公尺。球比籃框靠近鏡頭時看起來會更快，超過 6.5 的（最高點超過 5.2 公尺）都是這樣
      const at = b.t + (w - v) / g - z / 9.81 - Math.sqrt(z * z / 96.2 + .13); return s > 3 && s < 12 && t0 - at > .1 && t0 - at < 1.5 ? Math.max(at, this.people[0]?.t ?? at) : t0; // 不會早於開始看的時間
    }
    // 軌跡和籃網一起下結論
    verdict(made, conf, at, t) {
      const n = at ? this.netSays(at) : 0, s = this.shot;
      // 球明顯從外面掉下去，那時又有人的手在籃網旁邊：網子會動是因為人，不是進球
      if (n > 0 && !made && conf >= .9 && this.hands(at)) return this.finish(false, .7, t);
      if (n > 0) return this.finish(true, made ? Math.max(conf, .95) : .8, t);
      if (!made && s.cross?.x < .32 && this.rise > .11) return this.finish(true, .7, t); // 從中間穿過、籃網也跟著動，只是球離開時沒看清楚
      if (n < 0 && made) return this.finish(conf > .9 && this.rise > .03 || s.veil >= .5, .6, t);
      if (made && !(this.busy && s.slow < .75) && s.veil != null && s.veil < .1 && this.rise != null && this.rise < .03) return this.finish(false, .7, t); // 球從頭到尾都完整、籃網也沒動：是從籃框前面掉下去的空氣球
      if (made && conf < .7 && this.web && !this.busy && this.rise != null && this.rise < .06) return this.finish(false, .6, t);
      return this.finish(made, conf, t);
    }

    finish(made, conf, t) {
      const s = this.shot, t0 = s.path[0].t; this.shot = null; if (made && conf >= .9 && this.rise > .06) { this.swings.push(this.rise); if (this.swings.length > 9) this.swings.shift(); }
      this.why = { x: s.cross?.x, off: s.off, slow: s.slow, veil: s.veil, wide: s.wide, busy: !!this.busy, bounce: !!s.bounce, rise: this.rise, at: s.cross?.t ?? s.at }; this.rise = null; this.quiet = t + .7; this.tracks = [];
      const o = { type: 'shot', base: this.base.slice(), made, conf, path: s.path, pre: s.pre, t, t0, box: s.feet && s.feet.box, pos: null };
      // 候選的人腳下在球場的哪裡；換算身高合理才相信
      const spot = q => {
        if (q.cut || !this.H) return null; const c = project(this.H, q.x, q.y); if (!(c[1] > -1.7 && c[1] < 13 && Math.abs(c[0]) < 9)) return null;
        if (this.cam) { const tall = q.h / view(this.cam, this.w, this.h, c[0], c[1], 1)[2]; if (!(tall > 1.1 && tall < 3)) return null; } return c;
      };
      let near = null; for (const q of s.who) if (near = spot(q)) { s.feet = q; o.box = q.box; break; }
      if (this.est) {
        const q = { t: t0, path: s.path.slice(0, s.pre + 3), feet: s.feet }; this.seen.push(q);
        o.pos = this.locate(q); o.guess = true; return o;
      }
      if (this.cam) {
        const all = s.path.slice(0, s.pre + 3), off = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), run = n => fitArc(pre, this.cam, this.w, this.h, this.cy, this.R, n); let pre = all, g = run(null);
        // 去掉開頭那幾格後明顯更像拋物線就去掉：球可能還在手上，或飛出畫面再回來時接錯成出手前舉球的動作
        const skip = (from, k) => { const was = pre; pre = all.filter(p => p.t >= from); const c = pre.length > 5 && run(null); if (c && c.span > .3 && (!g || c.err < k * g.err)) g = c; else pre = was; return pre !== was; };
        const hop = all.findIndex((p, i) => i && p.t - all[i - 1].t > .3), late = hop > 0 && all.length - hop > 5 && fitArc(all.slice(hop), this.cam, this.w, this.h, this.cy, this.R, null); for (const d of [.1, .2]) skip(t0 + d, .6);
        // 只看後半段推回去，出手比前面那幾格還晚，地方也不一樣：前面那幾格是出手前舉球
        const lift = late && g && late.err < Math.min(3, g.err) && all[hop].t - late.gap > all[hop - 1].t + .1 && off(late.rel, g.rel) > 1.2;
        if (hop > 0 && skip(all[hop].t, lift ? 1 : .55)) near = o.box = null;
        let f = near ? run(near) : g;
        // 整段都看得到、又很像拋物線時，推回去的出手位置比認人還準：人站的地方差太多就是認錯人
        if (near && g && g.err < 3 && g.gap < .35 && g.span > .4 && Math.abs(g.rel[0]) < this.half + 1.5 && g.rel[1] > -1.4 && g.rel[1] < 11) {
          const lim = 1 + g.err / 4, ok = s.who.map(q => ({ q, c: spot(q) })).filter(v => v.c && off(v.c, g.rel) < lim).sort((a, b) => off(a.c, g.rel) - off(b.c, g.rel))[0];
          if (off(near, g.rel) > lim) { if (ok) { near = ok.c; s.feet = ok.q; o.box = ok.q.box; f = run(near); } else { near = null; f = g; if (off(s.who.map(spot).find(Boolean), g.rel) > 2.5) o.box = null; } }
        }
        if (near && g && g.gap < .4 && g.span > .8) { // 從出手就看得到整段軌跡：用球飛的樣子檢查是不是這個人投的。腳被擋住或旁邊有隊友時會認錯人
          for (const q of s.who) { const c = q !== s.feet && spot(q), e = c && run(c); if (e && (!f || e.err < f.err)) { f = e; near = c; s.feet = q; o.box = q.box; } }
          // 遠近本來就比較難從軌跡算準，所以從鏡頭看去在同一個方向時放寬
          const gap = Math.hypot(g.rel[0] - near[0], g.rel[1] - near[1]), way = p => Math.atan2(p[0] - this.cam[0], this.cam[1] - p[1]), side = Math.abs(way(g.rel) - way(near)) * Math.hypot(near[0] - this.cam[0], near[1] - this.cam[1]), worse = f ? f.err ** 2 - g.err ** 2 : 1e9, e2 = Math.max(3, g.err ** 2);
          if (gap > 1.2 && (worse > .6 * e2 || worse > .25 * e2 && (side > .6 || gap > 4.5))) { if (gap > 2.5) o.box = null; f = g; near = null; }
        }
        // 第一眼看到球時，球已經在這個人頭上 3 公尺以上，表示沒看到出手：球飛的樣子也要指向這個人，不然可能只是球從隊友頭上飛過
        if (near && s.path[0].y < view(this.cam, this.w, this.h, near[0], near[1], 3)[1] && !(f && Math.hypot(f.rel[0] - near[0], f.rel[1] - near[1]) < 2.5)) { near = o.box = null; f = g; }
        let edge = null; // 腳在畫面下緣以外：這個人一定比下緣那條線更靠近鏡頭
        // 沒看到出手：用後面的軌跡往回推出手的時間和地方，那時站在那裡的人就是投籃的人。有兩個人都說得通就不猜
        if (!near && g && g.err < 6 && g.gap > .25 && g.gap < 1.4) {
          const p = view(this.cam, this.w, this.h, g.rel[0], g.rel[1], 2.4), fit = [];
          for (const q of this.shooters({ t: pre[0].t - g.gap, x: p[0], y: p[1], d: BALL * p[2] })) {
            if (q.cut && this.H) { const c = project(this.H, q.x, this.h - 1), to = v => off(v, this.cam); if (off(c, g.rel) < 2.5 && to(c) < to(g.rel)) edge = c; continue; }
            const c = spot(q), e = c && Math.abs(c[0]) < this.half + .3 && run(c); if (e && e.err < g.err * 1.15 + .5 && Math.hypot(e.rel[0] - c[0], e.rel[1] - c[1]) < 1.2) fit.push({ q, c, e });
          }
          fit.sort((a, b) => a.e.err - b.e.err); if (fit.length && fit.every(v => Math.hypot(v.c[0] - fit[0].c[0], v.c[1] - fit[0].c[1]) < 1)) { near = fit[0].c; f = fit[0].e; s.feet = fit[0].q; o.box = s.feet.box; o.guess = true; o.t0 = pre[0].t - f.gap; }
        }
        if (f && f.err < 6) {
          if (f.arc > 20 && f.arc < 75) { o.arc = f.arc; o.peak = f.peak; } // 只看到飛行的後半段時，站位推不準，寧可不標
          const rel = edge || f.rel, side = Math.abs(rel[0]); if (!near && (f.gap < .6 || f.gap < 1.05 && f.err < 3 && f.span > .35) && side < this.half + 1.5 && rel[1] > -1.4 && rel[1] < 11) { o.pos = [Math.sign(rel[0]) * Math.min(side, this.half - .1), rel[1]]; o.guess = true; if (f.gap > .25) o.t0 = pre[0].t - f.gap; } // 不會在場外投，超出邊線一點就算在邊線上
        }
      }
      if (o.t0 === t0 && s.path[0].y < 3.5 * s.path[0].d) o.t0 = this.released(s, t0); // 第一次看到球時已經在畫面上緣，出手比那更早
      if (near) {
        o.pos = near;
        const at = (a, b) => this.people.filter(f => f.t >= o.t0 + a && f.t <= o.t0 + b).map(f => f.p.reduce((m, p) => { const e = Math.abs(p.fx - s.feet.x); return e < s.feet.h * .5 && (!m || e < Math.abs(m.fx - s.feet.x)) ? p : m; }, null)).filter(Boolean);
        const mid = (a, k) => a.map(k).sort((x, y) => x - y)[a.length >> 1];
        const up = at(-.35, .4), k = this.cam ? view(this.cam, this.w, this.h, near[0], near[1], 0)[2] : 0;
        if (up.length > 3 && k) {
          const ys = up.map(p => p.y1).sort((a, b) => a - b), j = (s.feet.y - ys[Math.min(1, ys.length - 1)]) / k;
          if (j > -.05 && j < 1.1) o.jump = Math.max(0, j);
        }
        const land = at(.4, .55);
        if (land.length > 1) { const c = project(this.H, mid(land, p => p.fx), mid(land, p => p.y1)), d = Math.hypot(c[0] - near[0], c[1] - near[1]); if (d < 2) o.drift = d; }
        const w = at(-1, -.35);
        if (w.length > 7) {
          const A = w.slice(0, 4), B = w.slice(-4), p = project(this.H, mid(A, p => p.fx), mid(A, p => p.y1)), q = project(this.H, mid(B, p => p.fx), mid(B, p => p.y1));
          o.move = Math.hypot(p[0] - q[0], p[1] - q[1]) / .5 > 1;
        }
      }
      return o;
    }
  }
  // 已知鏡頭大概站在哪裡 (x, y, 高 z) 和焦距 f：算出鏡頭該轉到哪個角度，籃框才會落在畫面上的 (tx, ty)
  function placeCamera(tx, ty, w, h, [x, y, z, f]) {
    const c = [x, y, z, .05, -Math.atan2(x, y), 0, f];
    for (let i = 0; i < 8; i++) { const v = view(c, w, h, 0, 0, 3.05); c[4] += (v[0] - tx) / (f * w); c[3] += (ty - v[1]) / (f * w); }
    return c;
  }

  // ---- 自動校正 ----
  // 找籃框：橘紅色、又細又寬的橫條，上面是籃板、下面是籃網。near: 使用者點的位置
  function findHoop(px, w, h, near, wide) { // wide：已經知道籃框多寬，只看差不多寬的，才不會把籃板邊的一小段當成籃框
    const red = new Uint8Array(w * h), H1 = Math.min(h, Math.round(h * .72));
    for (let i = 0, j = 0, n = w * H1; i < n; i++, j += 4) { const r = px[j], g = px[j + 1], b = px[j + 2]; red[i] = r > 90 && r - g > 38 && r - b > 45 && r * 10 > g * 14 && b < g + 28 ? 1 : 0; } // 偏粉紅的是籃架，不是籃框
    const lo = Math.max(7, w * .011), hi = w * .1, cand = [];
    for (let y = Math.round(h * .03); y < H1; y++) for (let x = 0; x < w; x++) {
      if (!red[y * w + x]) continue;
      const a = x; let e = x, n = 0, gap = 0;
      while (x < w && gap < 3) { if (red[y * w + x]) { e = x; n++; gap = 0; } else gap++; x++; }
      const L = e - a + 1; if (L < lo || L > hi || n / L < .7) continue;
      if (near && (Math.hypot((a + e) / 2 - near[0], y - near[1]) > w * .05 || L < .5 * wide || L > 2 * wide)) continue;
      cand.push([a, e, y, L]);
    }
    // 相鄰的橫條併成一條
    const gr = [];
    for (const c of cand) {
      const g = gr.find(g => c[2] - g.y1 <= 2 && c[3] > .84 * g.L && c[3] < 1.19 * g.L && Math.min(c[1], g.x1) - Math.max(c[0], g.x0) > .7 * c[3]);
      if (g) { g.y1 = c[2]; g.rows.push(c); if (c[3] > g.L) { g.L = c[3]; g.x0 = c[0]; g.x1 = c[1]; } } else gr.push({ x0: c[0], x1: c[1], y0: c[2], y1: c[2], L: c[3], rows: [c] });
    }
    let step = 1; // 大塊的區域隔幾點取樣就夠
    const flat = (x0, x1, y0, y1) => { let n = 0, k = 0, tex = 0; for (let y = Math.max(0, y0 | 0); y < Math.min(h, y1); y += step) for (let x = Math.max(1, x0 | 0); x < Math.min(w, x1); x += step) { const j = (y * w + x) * 4, r = px[j], g = px[j + 1], b = px[j + 2]; n++; if (Math.max(r, g, b) - Math.min(r, g, b) < 48) k++; tex += Math.abs(g - px[j - 3]); } return n ? [k / n, tex / n] : [0, 0]; };
    // 框下方最亮的那些低彩度像素（網線）有多亮
    const pale = (x0, x1, y0, y1) => { const v = []; for (let y = Math.max(0, y0 | 0); y < Math.min(h, y1); y += step) for (let x = Math.max(0, x0 | 0); x < Math.min(w, x1); x += step) { const j = (y * w + x) * 4, r = px[j], g = px[j + 1], b = px[j + 2]; v.push(Math.max(r, g, b) - Math.min(r, g, b) < 70 ? Math.min(r, g, b) : 0); } v.sort((a, b) => a - b); return v.length ? v[Math.floor(v.length * .8)] : 0; };
    const reds = (x0, x1, y0, y1) => { let n = 0, k = 0; for (let y = Math.max(0, y0 | 0); y < Math.min(h, y1); y += step) for (let x = Math.max(0, x0 | 0); x < Math.min(w, x1); x += step) { n++; const j = (y * w + x) * 4; k += px[j] - Math.max(px[j + 1], px[j + 2]) > 34 ? 1 : 0; } return n ? k / n : 0; };
    const out = [];
    for (const g of gr) {
      const L = g.L, tall = g.y1 - g.y0 + 1, cx = (g.x0 + g.x1) / 2; if (tall > L * .75) continue; step = L > 72 ? 3 : L > 40 ? 2 : 1;
      const good = g.rows.filter(r => r[3] > .85 * L), y = good[good.length >> 1][2];
      // 籃框是孤立的一小條紅色；油漆區、布條、看板的上下左右還會有紅色。允許一邊有（支架或籃板方框）
      const ra = [reds(cx - .7 * L, cx + .7 * L, y - 1.3 * L, y - .35 * L), reds(cx - .7 * L, cx + .7 * L, g.y1 + .9 * L, g.y1 + 1.7 * L), reds(g.x0 - 1.1 * L, g.x0 - .3 * L, y - .3 * L, y + .5 * L), reds(g.x1 + .3 * L, g.x1 + 1.1 * L, y - .3 * L, y + .5 * L)].sort((a, b) => a - b);
      const alone = Math.max(.12, 1 - 4 * (ra[0] + ra[1] + ra[2])) * (y < .52 * h ? 1 : Math.max(.3, 1 - 4 * (y / h - .52))); // 籃框高過鏡頭，不會在畫面下方
      // 計時器的紅框、紅色上衣：橫條兩端往下還有紅色，或正下方、正上方整片都是紅的。兩端往上不能算，籃板方框的兩邊就在那裡；籃網上半部偶爾也是紅的，所以中間放寬一點
      const ends = (y0, y1) => Math.min(reds(g.x0 - .1 * L, g.x0 + .15 * L, y0, y1), reds(g.x1 - .15 * L, g.x1 + .1 * L, y0, y1)), cut = (v, lo, k) => Math.max(.15, 1 - k * Math.max(0, v - lo));
      const solid = cut(ends(y + .3 * L, y + .8 * L), .15, 2.5) * cut(reds(cx - .35 * L, cx + .35 * L, y + .25 * L, y + .65 * L), .45, 4) * cut(reds(cx - .35 * L, cx + .35 * L, y - .65 * L, y - .25 * L), .35, 3);
      if (alone * solid < .2 && !near) continue;
      const up = flat(cx - .7 * L, cx + .7 * L, y - 1.5 * L, y - .5 * L), dn = flat(cx - .35 * L, cx + .35 * L, g.y1 + 2, y + .75 * L);
      // 籃網：框的正下方有偏白的網線，比兩旁亮；籃框本身是很飽和的橘紅色
      const net = pale(cx - .32 * L, cx + .32 * L, g.y1 + 2, y + .75 * L) - Math.max(pale(cx - 1.25 * L, cx - .7 * L, g.y1 + 2, y + .75 * L), pale(cx + .7 * L, cx + 1.25 * L, g.y1 + 2, y + .75 * L));
      let sat = 0; for (let x = g.x0; x <= g.x1; x++) { const q = (y * w + x) * 4; sat += px[q] - px[q + 1]; } sat /= L * 120;
      const hue = Math.min(1, sat) ** 1.5;
      // 白牆或透明籃板前的白網不會比兩旁亮，改看網線的紋理
      const side = Math.min(flat(g.x0 - 1.1 * L, g.x0 - .4 * L, g.y1 + 2, y + .75 * L)[1], flat(g.x1 + .4 * L, g.x1 + 1.1 * L, g.y1 + 2, y + .75 * L)[1]), web = .25 + Math.max(0, Math.min(1, net / 45), .8 * Math.min(1, (dn[1] - side) / 9));
      let s = 1.7 * alone * solid * (net < -45 ? .4 : 1) * Math.exp(-(((cx / w - .5) / .45) ** 2)) * Math.exp(-((Math.log(L / w / .03) / .75) ** 2)) * (.4 + .6 * up[0]) * hue * web;
      if (near) s = (.4 + up[0]) * (.2 + hue) * web * Math.exp(-((Math.hypot(cx - near[0], y - near[1]) / (w * .025)) ** 2));
      out.push({ rim: [[g.x0, y], [g.x1, y]], L, s, f: [up[0], dn[1], net, sat, alone, side] });
    }
    out.sort((a, b) => b.s - a.s);
    if (!out.length) return null;
    // 籃板上的方框也是橘紅色：同一直線上取最下面、下方有籃網的那條
    let b = out[0];
    for (const q of out) { const c0 = (b.rim[0][0] + b.rim[1][0]) / 2, c1 = (q.rim[0][0] + q.rim[1][0]) / 2, dy = q.rim[0][1] - b.rim[0][1]; if (dy > 0 && q.L > .64 * b.L && q.s > .25 * b.s && (Math.abs(c0 - c1) < .4 * b.L && dy < 1.4 * b.L || Math.abs(c0 - c1) < .7 * b.L && dy < 2.3 * b.L && q.f[2] > b.f[2] + 20 && q.s > .5 * b.s)) b = { ...q, s: Math.max(q.s, b.s) }; }
    // 細籃框每一列的長度差很多：同一個籃框取最寬的那條，寬度才準
    for (const q of out) if (q.L > b.L && q.L < 1.8 * b.L && q.s > .3 * b.s && Math.abs(q.rim[0][1] - b.rim[0][1]) < .35 * q.L && q.rim[0][0] < b.rim[0][0] + .25 * b.L && q.rim[1][0] > b.rim[1][0] - .25 * b.L) b = { ...q, s: b.s };
    const o = out.find(q => Math.abs(q.rim[0][0] - b.rim[0][0]) > b.L * 1.5 || Math.abs(q.rim[0][1] - b.rim[0][1]) > b.L * 1.3);
    const net = ring(px, w, h, b.rim, red);
    return { rim: net || b.rim, web: !!net && b.f[3] > .5, hoop: !!net && b.f[3] > .5 || b.s > .45 && b.f[4] > .85, score: b.s, sure: b.s > .35 && (!o || b.s > o.s * 1.5) };
  }

  // 橘紅色橫條可能含到後面的支架，左右緣改用籃網最上面那一圈的寬度
  function ring(px, w, h, rim, red) {
    const [[a, y], [e]] = rim, L = e - a + 1, x0 = Math.max(0, Math.round(a - .6 * L)), x1 = Math.min(w - 1, Math.round(e + .6 * L)), y0 = y + Math.max(2, Math.round(.08 * L)), y1 = Math.min(h, Math.round(y + .42 * L));
    const lum = (x, yy) => { const j = (yy * w + x) * 4, r = px[j], g = px[j + 1], b = px[j + 2]; return Math.max(r, g, b) - Math.min(r, g, b) < 80 ? Math.min(r, g, b) : 0; };
    const v = []; for (let yy = y0; yy < y1; yy++) for (let x = x0; x <= x1; x++) v.push(lum(x, yy)); if (v.length < 20) return null;
    v.sort((p, q) => p - q); const bg = v[v.length * .35 | 0], hi = v[v.length * .97 | 0]; if (hi - bg < 45) return null; const cut = bg + (hi - bg) * .5;
    let best = null, s = -1, last = -1; const gap = Math.max(2, Math.round(.1 * L)), end = () => { if (s >= 0 && (!best || last - s > best[1] - best[0])) best = [s, last]; };
    for (let x = x0; x <= x1; x++) { let n = 0; for (let yy = y0; yy < y1; yy++) if (lum(x, yy) > cut) n++; if (n >= Math.max(1, (y1 - y0) * .16)) { if (s < 0 || x - last > gap + 1) { end(); s = x; } last = x; } } end();
    if (!best || best[0] <= x0 || best[1] >= x1) return null;
    let l = Math.max(best[0], Math.round(a - .3 * L)), m = Math.min(best[1], Math.round(e + .3 * L)); if (m - l < .55 * L || m - l > 1.5 * L) return null;
    const ys = []; for (let x = l; x <= m; x++) { let t = 0, n = 0; for (let yy = Math.max(0, Math.round(y - .35 * L)); yy < y + .2 * L; yy++) if (red[yy * w + x]) { t += yy; n++; } if (n) ys.push(t / n); }
    const yy = ys.length > (m - l) * .4 ? Math.round(ys.sort((p, q) => p - q)[ys.length >> 1]) : y; return [[l, yy], [m, yy]];
  }

  // ---- 對準球場線 ----
  // 把球場線取樣成點，分成 14 段：0 左線 1 右線 2 罰球線 3-5 底線 6-9 三分弧 10-11 底角 12-13 罰球圈。每點是 [x, y, 線的方向 x, y, 第幾段, 在這段裡的位置 -1..1]
  const PARTS = 14, WEIGH = [1, 1, 1, .5, .5, .5, 1.2, 1.2, 1.2, 1.2, .7, .7, .7, .7]; // 底線常被字和牆邊干擾，少算一點
  function courtLines(c) {
    const P = [], B = -c.base, F = c.ft, [bl, br, fr, fl] = paint(c);
    const seg = (a, b, n, g) => { for (let i = 0; i < n; i++) { const t = (i + .5) / n; P.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, b[0] - a[0], b[1] - a[1], g, t * 2 - 1]); } };
    const arc = (r, cy, a0, a1, n, g) => { for (let i = 0; i < n; i++) { const t = (i + .5) / n, a = a0 + (a1 - a0) * t; P.push([r * Math.sin(a), cy + r * Math.cos(a), Math.cos(a), -Math.sin(a), g, t * 2 - 1]); } };
    seg(bl, fl, 22, 0); seg(br, fr, 22, 1); seg(fl, fr, 18, 2);
    seg([-c.half + .1, B], bl, 12, 3); seg(bl, br, 12, 4); seg(br, [c.half - .1, B], 12, 5);
    const am = Math.asin(c.side / c.r), yc = Math.sqrt(c.r * c.r - c.side * c.side); for (let j = 0; j < 4; j++) arc(c.r, 0, am * (j / 2 - 1), am * (j / 2 - .5), 14, 6 + j);
    if (yc - B > .5) { seg([-c.side, B], [-c.side, yc], 9, 10); seg([c.side, B], [c.side, yc], 9, 11); }
    arc(1.8, F, -Math.PI / 2, 0, 9, 12); arc(1.8, F, 0, Math.PI / 2, 9, 13); return P;
  }

  // 籃框中心固定在畫面上，找出鏡頭站的位置 (x, D)、高度 z、歪斜 roll 和籃框寬度修正 k，讓球場線壓在地上的線。
  // 先粗略搜尋，再拿每段線旁邊最近的線修正；線可以比地板亮，也可以比地板暗。near 是使用者說的鏡頭位置
  function alignCourt(px, w, h, rim, court, near) {
    if (Math.max(w, h) > 1200) { // 直拿的畫面很大，縮小一半就夠準
      const W = w >> 1, H = h >> 1, p = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0, i = (y * W + x) * 4, j = (y * w + x) * 8; c < 3; c++) p[i + c] = (px[j + c] + px[j + 4 + c] + px[j + w * 4 + c] + px[j + w * 4 + 4 + c]) >> 2;
      const a = alignCourt(p, W, H, rim.map(q => q.map(v => v / 2)), court, near), up = v => v.map(q => q.map(z => z * 2)); return a && { ...a, rim: up(a.rim), lane: up(a.lane) };
    }
    const n = w * h, long = Math.max(w, h), u = long / 960, k = Math.max(2, Math.round(long / 240)), tall = Math.max(1, h / w), CAP = 30, P = courtLines(court);
    const Y = new Float32Array(n); for (let i = 0, j = 0; i < n; i++, j += 4) Y[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) / 256;
    const rw = Math.hypot(rim[1][0] - rim[0][0], rim[1][1] - rim[0][1]), tx = (rim[0][0] + rim[1][0]) / 2, ty = (rim[0][1] + rim[1][1]) / 2;
    // a = [x, D, z, roll, k, 籃框中心修正 x, y]，回傳 view() 用的鏡頭參數
    const pose = ([x, D, z, roll, kk, ex, ey]) => {
      const f = rw * kk * Math.hypot(D, x, 3.05 - z) / RIM, a0 = (tx + ex * rw - w / 2) / f, b0 = (h / 2 - ty - ey * rw) / f, cr = Math.cos(roll), sr = Math.sin(roll), a = a0 * cr + b0 * sr, b = b0 * cr - a0 * sr, E = 3.05 - z;
      const X = a * Math.sqrt((x * x + D * D + E * E) / (1 + a * a + b * b)), Z = Math.sqrt(Math.max(1e-6, x * x + D * D - X * X));
      return [x, D, z, Math.atan2(E, Z) - Math.atan2(b, 1), Math.atan2(Z, X) - Math.atan2(D, -x), roll, f / w];
    };
    // 和 view() 一樣，但三角函數只算一次，而且只算地面上的點；第三個值是 0 表示在鏡頭後面
    const out = new Float64Array(3), ground = c => {
      const cy = Math.cos(c[4]), sy = Math.sin(c[4]), cp = Math.cos(c[3]), sp = Math.sin(c[3]), cr = Math.cos(c[5]), sr = Math.sin(c[5]), F = c[6] * w, E = -c[2];
      return (x, y) => { const X0 = x - c[0], Z0 = c[1] - y, X = X0 * cy - Z0 * sy, Z = X0 * sy + Z0 * cy, d = Z * cp + E * sp, v = E * cp - Z * sp; if (d < .3) { out[2] = 0; return out; } const s = F / d; out[0] = w / 2 + s * (X * cr - v * sr); out[1] = h / 2 - s * (X * sr + v * cr); out[2] = s; return out; };
    };
    const odd = (a, f) => ((a[1] - 12) / 6) ** 2 * .5 + ((a[2] - 1.5) / 1) ** 2 * .3 + (Math.log(a[4]) / .3) ** 2 * .5 + (a[3] / .06) ** 2 + (Math.log(f / tall / .78) / .7) ** 2 * .5; // 離一般手機的拍法多遠

    // 粗搜尋用的圖：線附近越近越亮
    const glow = sg => {
      const S = new Float32Array(n), d = CAP / Math.round(long / 70), e = d * 1.4;
      for (let y = k; y < h - k; y++) for (let x = k; x < w - k; x++) { const i = y * w + x, v = Y[i], m = Math.max(Math.min(sg * (v - Y[i - k * w]), sg * (v - Y[i + k * w])), Math.min(sg * (v - Y[i - k]), sg * (v - Y[i + k]))); if (m > 4) S[i] = Math.min(CAP, m); }
      for (let y = 1; y < h; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; S[i] = Math.max(S[i], S[i - 1] - d, S[i - w] - d, S[i - w - 1] - e, S[i - w + 1] - e); }
      for (let y = h - 2; y >= 0; y--) for (let x = w - 2; x > 0; x--) { const i = y * w + x; S[i] = Math.max(S[i], S[i + 1] - d, S[i + w] - d, S[i + w + 1] - e, S[i + w - 1] - e); }
      return S;
    };
    const rough = (S, a) => {
      const c = pose(a); if (!(c[6] > .3) || Math.abs(c[3]) > .6) return -1; const p = ground(c); let s = 0, m = 0, t = 0;
      for (let i = 2; i < P.length; i += 5) { const q = P[i]; if (q[4] > 9) continue; t++; const r = p(q[0], q[1]); if (r[2] && r[0] >= 0 && r[0] < w && r[1] >= 0 && r[1] < h) { s += S[(r[1] | 0) * w + (r[0] | 0)]; m++; } }
      return m < t * .35 ? -1 : s / m / CAP * (.75 + .25 * m / t) * Math.exp(-.25 * odd(a, c[6]));
    };

    // 從 (x, y) 沿著垂直方向 (nx, ny) 找最近的線，最遠 r 像素
    const line = (sg, x, y, nx, ny, r) => {
      let best = 0, at = null;
      for (let d = -r; d <= r; d++) {
        const X = x + nx * d, V = y + ny * d; if (X < k + 1 || V < k + 1 || X > w - k - 2 || V > h - k - 2) continue;
        const v = Y[Math.round(V) * w + Math.round(X)], c = Math.min(sg * (v - Y[Math.round(V + ny * k) * w + Math.round(X + nx * k)]), sg * (v - Y[Math.round(V - ny * k) * w + Math.round(X - nx * k)]));
        if (c >= 5) { const e = Math.min(CAP, c) * (1 - .5 * Math.abs(d) / (r + 1)); if (e > best) { best = e; at = d; } }
      }
      return at;
    };
    // 每一段線：看得到的點有幾個 (N)、其中幾個壓在同一條線上 (I)。偏移量要排成一直線才算，零星的雜點不會被當成球場線
    const match = (sg, a, r) => {
      const c = pose(a), p = ground(c), G = Array.from({ length: PARTS }, () => []), tol = 1.3 * u + r * .05;
      for (const q of P) {
        const s = p(q[0], q[1]), x = s[0], y = s[1]; if (!s[2] || x < k + 2 || y < k + 2 || x > w - k - 3 || y > h - k - 3) continue;
        const l = .15 / Math.hypot(q[2], q[3]), v = p(q[0] + q[2] * l, q[1] + q[3] * l), dx = v[0] - x, dy = v[1] - y, e = Math.hypot(dx, dy) || 1, nx = -dy / e, ny = dx / e;
        G[q[4]].push({ q, x, y, nx, ny, t: q[5], d: line(sg, x, y, nx, ny, r), on: false });
      }
      const I = G.map(g => {
        const f = g.filter(v => v.d != null); if (g.length < 4 || f.length < 3) return 0; let top = 0, fit = null;
        for (let i = 0; i < f.length; i++) for (let j = i + 1; j < f.length; j++) {
          const A = f[i], B = f[j], m = (B.d - A.d) / (B.t - A.t); if (B.t - A.t < .25 || Math.abs(m) > r * 1.2) continue;
          let c = 0; for (const v of f) if (Math.abs(v.d - A.d - m * (v.t - A.t)) <= tol) c++; if (c > top) { top = c; fit = [A, m]; }
        }
        if (fit) for (const v of f) v.on = Math.abs(v.d - fit[0].d - fit[1] * (v.t - fit[0].t)) <= tol; return top;
      });
      return { c, G, N: G.map(g => g.length), I };
    };
    const fine = (sg, a, steps) => {
      for (const s of steps) {
        const r = Math.round(s * u), { G, N, I } = match(sg, a, r), T = []; G.forEach((g, i) => { const f = I[i] / Math.max(1, N[i]); if (f >= .4) for (const v of g) if (v.on) T.push([v.q[0], v.q[1], v.x + v.nx * v.d, v.y + v.ny * v.d, v.nx, v.ny, f]); });
        if (T.length < 16) return a; const g = Math.sqrt(T.length) * .5, lim = Math.max(2, r * .6);
        const q = solve(b => {
          const c = pose(b), p = ground(c), R = T.map(t => { const v = p(t[0], t[1]), e = v[2] ? (v[0] - t[2]) * t[4] + (v[1] - t[3]) * t[5] : 30; return t[6] * e / Math.sqrt(1 + (e / lim) ** 2); });
          R.push(b[2] < .7 ? g * 40 * (.7 - b[2]) : 0, g * b[5] / .1, g * b[6] / .1, g * (b[2] - 1.5) / 1.2, g * b[3] / .03, g * Math.log(Math.max(.05, b[4])) / .25, g * .4 * (b[1] - 12) / 6, g * .4 * Math.log(Math.max(.05, c[6]) / tall / .78) / .5); return R;
        }, a, 5).p;
        if (!q.every(Number.isFinite) || q[1] < 2 || q[4] < .3 || q[2] < .6 || q[2] > 4.5) return a; a = q;
      }
      return a;
    };
    const grade = (sg, a) => {
      const { c, N, I } = match(sg, a, Math.round(4 * u)); let s = 0, t = 0, seen = 0; I.forEach((v, i) => { if (v >= .4 * N[i]) s += WEIGH[i] * v; t += WEIGH[i] * N[i]; seen += N[i]; });
      const hit = s / Math.max(1, t); return { sg, a, c, N, I, hit, rate: Math.hypot(c[0], c[1]) > 28 ? 0 : hit * Math.exp(-.12 * odd(a, c[6])) * Math.min(1, seen / 70) }; // 手機不會放在 28 公尺外
    };

    const all = [], best = (a, b) => b.rate - a.rate, span = (c, r, st) => { const v = []; for (let q = c - r; q <= c + r + 1e-6; q += st) v.push(q); return v; };
    const xs = near ? span(near[0], 1.5, .6) : span(0, 9, .6), Ds = near ? span(near[1], 1.5, .6) : span(11, 5, .6), zs = span(1.8, 1, .4), ks = [.74, .82, .9, 1, 1.11, 1.23, 1.36];
    for (const sg of [1, -1]) {
      const S = glow(sg), top = [], pick = []; for (const D of Ds) for (const x of xs) for (const z of zs) for (const kk of ks) { const a = [x, D, z, 0, kk, 0, 0], s = rough(S, a); if (s > .15) top.push([s, a]); }
      top.sort((a, b) => b[0] - a[0]);
      for (const [, a] of top.slice(0, 3000)) { if (pick.length > 39) break; if (!pick.some(p => Math.abs(p[0] - a[0]) < 1.3 && Math.abs(p[1] - a[1]) < 1.3 && Math.abs(p[2] - a[2]) < .7 && Math.abs(Math.log(p[4] / a[4])) < .15)) pick.push(a); }
      for (const a of pick) all.push(grade(sg, fine(sg, a, [14, 11, 9, 7, 6])));
    }
    if (!all.length) return null; all.sort(best); all.unshift(...all.slice(0, 4).map(q => grade(q.sg, fine(q.sg, q.a, [6, 5, 4]))).sort(best));

    // 要夠清楚才算對準：禁區兩側的線都壓到，而且有罰球線或三分弧可以定出遠近；看得到三分弧就要壓到；也不能有另一種差不多好的對法
    const { c, N, I, hit, rate } = all[0], on = i => N[i] ? I[i] / N[i] : 0, sum = (v, a) => a.reduce((s, i) => s + v[i], 0), bow = [6, 7, 8, 9], arc = sum(N, bow);
    const Q = [[-2.4, 1], [2.4, 1], [0, 4.2], [0, 7], [4, 4], [-4, 4]], p0 = ground(c), at = Q.map(q => [...p0(...q)]); let rival = 0;
    for (const q of all) { if (q.rate <= rival) continue; const p = ground(q.c); if (Q.some((s, i) => { const v = p(...s), [x, y, m] = at[i]; return m && x > 0 && x < w && y < h && Math.hypot(v[0] - x, (v[1] - y) * 3) / m > .6; })) rival = q.rate; }
    const firm = hit > .62 && rate - rival > .08 && [0, 1].every(i => N[i] > 7 && on(i) > .55) && (N[2] > 9 && on(2) > .6 || sum(I, bow.filter(i => N[i] > 7 && on(i) >= .6)) > 19) && (arc < 14 || sum(I, bow) > .62 * arc);
    // 從場邊拍，罰球線和弧線常被人擋住或只露出一段：很多段線都壓得準、其他對法又差很多，一樣可信。至少要有一條禁區邊線、一條橫線，還有三分線的一段
    const fit = i => N[i] > 4 && on(i) >= .6, some = (v, n, m = .6) => v.some(i => N[i] > n && on(i) >= m);
    const good = firm || hit > .74 && rate - rival > .15 && N.filter((_, i) => i < 12 && fit(i)).length > 4 && some([0, 1], 7, .55) && some([2, 3, 4, 5], 6) && some([6, 7, 8, 9, 10, 11], 4);
    const r = good ? [-1, 1].map(s => view(c, w, h, s * RIM / 2 * Math.cos(c[4]), s * RIM / 2 * Math.sin(c[4]), 3.05).slice(0, 2)) : rim;
    return { good, hit, rate, rival, cam: c, rim: r, lane: paint(court).map(p => view(c, w, h, p[0], p[1], 0).slice(0, 2)) };
  }
  // 先用設定的球場尺寸 (own) 對準地上的線，對不上再試別種 (all)。one：只用設定的那種。
  // 梯形和長方形的禁區、不同大小的三分線，從低角度看很像，所以對上了也要在同一個鏡頭位置拿另一種來比，留下比較貼合的
  function pickCourt(px, W, H, rim, { courts, own, all, near, one }) {
    const go = (k, at) => { const a = alignCourt(px, W, H, rim, courts[k], at); return a && { ...a, court: k }; }, a = go(own, near); if (near || one) return a; all = all.filter(k => k !== own);
    if (a?.good) { // 看不到三分弧時分不出三分線大小，要明顯比較貼合才換；禁區形狀不同就容易分辨
      const less = k => !courts[k].foot === !courts[own].foot ? .07 : .03; let p = a, top = a.rate;
      for (const k of all) { const b = go(k, a.cam); if (b && b.rate - less(k) > top) { p = b; top = b.rate - less(k); } } return p;
    }
    for (const k of all) {
      const b = go(k); if (!b?.good || b.rate < Math.max(.6, (a?.rate || 0) + .05)) continue;
      const c = go(own, b.cam); return c && c.rate > b.rate - .05 ? { ...c, good: true } : b;
    }
    return a;
  }
  return { Detector, pickCourt, homography, project, paint, guessLane, solveCamera, view, fitArc, findHoop, alignCourt, solve };
})();
