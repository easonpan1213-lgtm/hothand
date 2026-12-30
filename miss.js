// 沒進的原因：偏短、偏長、偏左、偏右（以投籃的人面向籃框為準）。
// 做法：在籃框附近假設很多種落點，用物理算出每一種打到籃框或籃板後會怎麼彈，再和影片裡球真正走的路比對。
// 只有一種方向說得通才下結論，否則就是「不確定」。只在知道鏡頭位置時能用，不碰畫面、不用 DOM，可以在 Worker 裡跑。
const Miss = (() => {
  const G = 9.81, HOOP = 3.05, RING = .233, TUBE = .009, r = .12, BOARD = -.38, STEP = 1 / 240;
  const DIR = { 1: ['Short', '偏短'], 2: ['Long', '偏長'], 3: ['Left', '偏左'], 4: ['Right', '偏右'] };

  // 模擬一顆球：p 位置、v 速度、w 自轉。回傳每一步的位置；進了就回傳 null
  function bounce(p, v, w, e, n, mu = .45, board = e + .12) {
    const out = new Float32Array(n * 3); let first = n, wall = false;
    const hit = (nx, ny, nz, e) => {
      const vn = v[0] * nx + v[1] * ny + v[2] * nz; if (vn >= 0) return;
      // 接觸點的滑動速度 = 球速 + 自轉 × (-r n)，摩擦力和它相反
      let sx = v[0] - vn * nx - r * (w[1] * nz - w[2] * ny), sy = v[1] - vn * ny - r * (w[2] * nx - w[0] * nz), sz = v[2] - vn * nz - r * (w[0] * ny - w[1] * nx);
      const s = Math.hypot(sx, sy, sz) || 1e-6, J = -(1 + e) * vn, f = Math.min(mu * J, s * .4) / s; sx *= f; sy *= f; sz *= f; // 空心球最多抵消 2/5 的滑動
      v[0] += J * nx - sx; v[1] += J * ny - sy; v[2] += J * nz - sz;
      const k = 1.5 / r; w[0] += k * (ny * sz - nz * sy); w[1] += k * (nz * sx - nx * sz); w[2] += k * (nx * sy - ny * sx);
    };
    for (let i = 0; i < n; i++) {
      const z0 = p[2], y0 = p[1]; v[2] -= G * STEP; p[0] += v[0] * STEP; p[1] += v[1] * STEP; p[2] += v[2] * STEP;
      if (p[1] < BOARD + r && y0 >= BOARD + r - .06 && Math.abs(p[0]) < .9 + r * .5 && p[2] > 2.9 && p[2] < 3.95 + r * .5) { p[1] = BOARD + r; if (v[1] < 0) { if (first === n) { first = i; wall = true; } hit(0, 1, 0, board); } }
      const q = Math.hypot(p[0], p[1]) || 1e-6, cx = p[0] / q * RING, cy = p[1] / q * RING, ex = p[0] - cx, ey = p[1] - cy, ez = p[2] - HOOP, m = Math.hypot(ex, ey, ez);
      if (m < r + TUBE) { const k = (r + TUBE) / m; if (first === n) first = i; p[0] = cx + ex * k; p[1] = cy + ey * k; p[2] = HOOP + ez * k; hit(ex / m, ey / m, ez / m, e); }
      if (z0 >= HOOP - .06 && p[2] < HOOP - .06 && q < RING) return null;
      out[i * 3] = p[0]; out[i * 3 + 1] = p[1]; out[i * 3 + 2] = p[2];
    }
    return { out, first, wall };
  }

  // 代碼 k = 前後 (0 不確定、1 短、2 長) + 3 × 左右 (0 不確定、1 左、2 右)，存在每一球的 i 欄位，不可改號
  const depth = k => k % 3, side = k => Math.floor(k / 3);
  const title = k => k ? [['', DIR[1], DIR[2]][depth(k)], ['', DIR[3], DIR[4]][side(k)]].filter(Boolean).map(n => _(...n)).join(_(', ', '、')) : '';

  // 整理一批投籃：n 每個方向幾球，all 沒進的總數，known 至少看得出一個方向的
  function count(shots) {
    const a = shots.filter(q => !q.m && q.i != null), n = { 1: 0, 2: 0, 3: 0, 4: 0 }; for (const q of a) { if (depth(q.i)) n[depth(q.i)]++; if (side(q.i)) n[2 + side(q.i)]++; }
    return { n, all: a.length, known: a.filter(q => q.i).length };
  }
  // 有沒有習慣偏向哪一邊：至少四球、而且七成以上同一邊才算。模擬測試裡短的球比長的難認（大約 2 比 3），所以短的加權
  function habit({ n }) {
    const pick = (a, b, w) => { const s = n[a] + n[b], x = n[a] * w, y = n[b]; return s < 4 ? 0 : x >= .7 * (x + y) ? a : y >= .7 * (x + y) ? b : 0; };
    return [pick(1, 2, 1.5), pick(3, 4, 1)].filter(Boolean);
  }

  // e 是 Vision 判斷完的一球，d 是當時的鏡頭：{ cam, w, h, R, cx, cy }。計算量不小，所以分段做，每次 yield 都可以先去處理下一格影片
  function* scan(e, d) {
    const { cam, w: W, h: H, R, cx, cy } = d; if (e.made || !cam || !Vision.view) return null;
    const none = why => ({ k: 0, why }), px = R / .45;
    let P = e.path.filter((p, i, a) => !i || Math.hypot(p.x - a[i - 1].x, p.y - a[i - 1].y) > .02 * R), top = 0; // 影片重複的格不算
    P.forEach((p, i) => { if (p.t <= e.path[Math.max(0, e.pre - 1)].t && p.y < P[top].y) top = i; });
    P = P.slice(top); const by = k => P.findIndex(p => p.y > cy - k * R), close = by(.35); if (close < 2) return none('far');
    const seen = close; P = P.slice(Math.max(0, by(2.6), Math.min(by(1.7), close - 4))); const t0 = P[0].t; P = P.filter(p => p.t < t0 + .75); if (P.length < 5 || P[1].t - t0 > .12) return none('few');
    const gaps = P.slice(1).map((p, i) => p.t - P[i].t).sort((a, b) => a - b), jit = gaps[gaps.length >> 1] < .06 && gaps.at(-1) > gaps[0] * 1.6 ? .016 : .003; // 影片有重複或漏掉的格，每一格的時間就不準
    // 還沒碰到東西的那幾格：照重力往下掉的速度
    let n = 2; const g = G * px, at = i => { const a = P.slice(0, i), m = a.reduce((s, p) => s + p.t, 0) / i, mx = a.reduce((s, p) => s + p.x, 0) / i, my = a.reduce((s, p) => s + p.y - g * (p.t - t0) ** 2 / 2, 0) / i; let q = 0, x = 0, y = 0; for (const p of a) { q += (p.t - m) ** 2; x += (p.t - m) * (p.x - mx); y += (p.t - m) * (p.y - g * (p.t - t0) ** 2 / 2 - my); } return { x: mx, y: my, m, vx: x / q, vy: y / q }; };
    const say = (f, t) => [f.x + f.vx * (t - f.m), f.y + f.vy * (t - f.m) + g * (t - t0) ** 2 / 2];
    let f = at(n); while (n < P.length) { const q = say(f, P[n].t), s = Math.hypot(f.vx, f.vy), ex = P[n].x - q[0], ey = P[n].y - q[1], go = Math.abs(ex * f.vx + ey * f.vy) / s, off = Math.abs(ex * f.vy - ey * f.vx) / s; if (off > .16 * R || go > .16 * R + jit * s || P[n].y > cy + .5 * R) break; f = at(++n); }
    const fall = (f.vy + g * Math.max(0, P[n - 1].t - t0)) / px; if (fall < 2 || fall > 9) return none('fall');
    // 球從哪個方向來、多快：有站位就用站位，沒有就用球橫移的速度推
    const hoop = Vision.view(cam, W, H, 0, 0, HOOP), far = Math.hypot(cam[0], cam[1]) || 1, look = [-cam[0] / far, -cam[1] / far], wide = [-look[1], look[0]], drift = f.vx / px;
    // 球一邊往下掉一邊離鏡頭越來越遠，看起來會掉得比較快，要扣掉
    const ways = [], drop = v => fall - (HOOP - cam[2]) * v / far, add = (x, y, v) => { const z = drop(v * (x * look[0] + y * look[1])); if (z > 2) ways.push([x, y, v, z]); };
    if (e.pos && Math.hypot(...e.pos) > 1.2) {
      const L = Math.hypot(...e.pos), x = -e.pos[0] / L, y = -e.pos[1] / L; let v = 5; for (let i = 0; i < 6; i++) { const z = Math.max(2.5, drop(v * (x * look[0] + y * look[1]))); v = Math.min(9, L / (z / G + Math.sqrt(2 * (z * z / 2 / G + .7) / G)) * .93); }
      for (const k of [.88, 1, 1.12]) add(x, y, v * k);
    } else for (const v of [fall * .7, fall * .85, fall]) { const s = drift / v; if (Math.abs(s) < .97) { const c = Math.sqrt(1 - s * s); add(wide[0] * s + look[0] * c, wide[1] * s + look[1] * c, v); } }
    if (!ways.length || !e.pos && seen < 6) return none('way'); // 不知道人在哪、又只看到最後幾格：方向猜不準
    // 球掉到籃框以下、又在籃網的位置：整顆都看得到就是在網子前面，被遮掉一塊就是在後面
    const ds = P.slice(0, n).map(p => p.d).sort((a, b) => a - b), full = ds[ds.length >> 1], net = p => p.y > cy + .13 * R && p.y < cy + .95 * R && Math.abs(p.x - cx) < .5 * R ? p.d > .9 * full ? 1 : p.d < .72 * full ? -1 : 0 : 0;
    const obs = P.map(p => [p.t - t0, (p.x - cx) / px, (p.y - cy) / px, net(p)]), end = obs.at(-1)[0], N = Math.ceil((end + .2) / STEP), lead = .13, tilt = p => Vision.view(cam, W, H, ...p);
    // 每一種落點走的路投影到畫面上（換成公尺、以籃框為中心）。在籃框附近用線性近似就夠準
    const D = .05, o = [0, 0, HOOP], J = [0, 1, 2].map(i => { const q = o.slice(); q[i] += D; const a = tilt(q); return [(a[0] - hoop[0]) / px / D, (a[1] - hoop[1]) / px / D]; });
    let tc = P[n - 1].t; for (let i = 0; i < 8; i++) tc -= (say(f, tc)[1] - cy) / (f.vy + g * (tc - t0)); // 沒打到東西的話，球心什麼時候落到籃框高度、在畫面哪裡
    const over = (say(f, tc)[0] - cx) / px;
    // 落點 (a, l) 的球走的路和影片差多少。grow：碰到籃框以後，每秒容許多差幾公尺（彈的方向對落點很敏感）
    const test = ([ux, uy, v, vz], a, l, e1, spin, grow) => {
      const X = ux * a - uy * l, Y = uy * a + ux * l; if (Math.abs(over - X * J[0][0] - Y * J[1][0]) > .13) return null; // 左右差太多，不用模擬就知道不可能
      const s = bounce([X - ux * v * lead, Y - uy * v * lead, HOOP + vz * lead - G * lead * lead / 2], [ux * v, uy * v, G * lead - vz], [uy * spin, -ux * spin, 0], e1, N); if (!s) return null; // 後旋
      const A = s.out, hitT = s.first * STEP, see = t => {
        let x, y, z; const i = t / STEP - 1; if (i < 0) { const d = t - lead; x = X + ux * v * d; y = Y + uy * v * d; z = -vz * d - G * d * d / 2; }
        else { const k = Math.min(N - 2, Math.floor(i)) * 3, f = i - k / 3; x = A[k] + (A[k + 3] - A[k]) * f; y = A[k + 1] + (A[k + 4] - A[k + 1]) * f; z = A[k + 2] + (A[k + 5] - A[k + 2]) * f - HOOP; }
        const w = 1 + (x * look[0] + y * look[1]) / far; return [(x * J[0][0] + y * J[1][0] + z * J[2][0]) / w, (x * J[0][1] + y * J[1][1] + z * J[2][1]) / w, w];
      };
      let sh = lead - (tc - t0); // 用還沒碰到的那幾格對齊時間
      for (let k = 0; k < 2; k++) { let z = 0, c = 0; for (let i = 0; i < n; i++) { const t = obs[i][0] + sh; if (t > hitT + .01) break; z += (obs[i][2] - see(t)[1]) / fall; c++; } if (c) sh += z / c; }
      let cost = (a * a + l * l) / .09; for (const q of obs) { const t = q[0] + sh, p = see(t), sg = .03 + .5 / px + grow * Math.max(0, t - hitT) + jit * Math.abs(drift), sy = sg + (.006 + jit) * fall; cost += Math.min(9, ((q[1] - p[0]) / sg) ** 2) + Math.min(9, ((q[2] - p[1]) / sy) ** 2) + (q[3] * (p[2] - 1) * far > .06 ? 2 : 0); }
      return cost;
    };
    // 先粗略掃一遍，再把說得通的落點細細比對
    const mid = ways[1] || ways[0], rough = [];
    for (let a = -.8; a <= .81; a += .05) for (let l = -.8; l <= .81; l += .05) { if (Math.abs(l) < .01) yield; let c = 1e9; for (const e1 of [.45, .62]) c = Math.min(c, test(mid, a, l, e1, 11, 2) ?? 1e9); if (c < 1e9) rough.push([c, a, l]); }
    if (!rough.length) return none('none'); rough.sort((x, y) => x[0] - y[0]);
    const all = []; for (const [, a0, l0] of rough.slice(0, 45)) for (const w of ways) { yield; for (const da of [-.0167, 0, .0167]) for (const dl of [-.0167, 0, .0167]) for (const e1 of [.45, .6, .75]) for (const spin of [7, 17]) { const c = test(w, a0 + da, l0 + dl, e1, spin, .8); if (c != null) all.push([c, a0 + da, l0 + dl]); } }
    if (!all.length) return none('none');
    // 前後和左右分開看：各自有八成以上的把握，而且偏得夠多，才說出來
    const best = all.reduce((m, q) => Math.min(m, q[0]), 1e9), S = [0, 0, 0, 0]; let sum = 0, ma = 0, ml = 0, va = 0, vl = 0; if (best > 1.2 * obs.length) return none('odd');
    for (const [c, a, l] of all) { const w = Math.exp(-Math.max(0, c - Math.max(best, .3 * obs.length)) / 3); sum += w; ma += w * a; ml += w * l; va += w * a * a; vl += w * l * l; if (a < -.07) S[0] += w; if (a > .07) S[1] += w; if (l < -.07) S[2] += w; if (l > .07) S[3] += w; }
    const p = S.map(v => v / sum), pick = i => p[i] > .8 ? 1 : p[i + 1] > .8 ? 2 : 0; ma /= sum; ml /= sum; return { k: pick(0) + 3 * pick(2), p, at: [ma, Math.sqrt(Math.max(0, va / sum - ma * ma)), ml, Math.sqrt(Math.max(0, vl / sum - ml * ml))] };
  }
  const read = (e, d) => { const g = scan(e, d); let r; do r = g.next(); while (!r.done); return r.value; };
  return { DIR, depth, scan, read, bounce, count, habit, title };
})();
self.Miss = Miss;
