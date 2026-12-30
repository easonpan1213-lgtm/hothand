// 球落在框的哪裡：以投籃的人面向籃框為準，離框心左右幾公分、前後幾公分。
// 單一鏡頭只量得準「和視線垂直」的方向：鏡頭在投籃的人後面，左右就量得準，前後看不出來。
// 沒進的球可以從怎麼彈出去推回前後（miss.js），把握不夠的留白。進的球不猜前後。
// 每一球的欄位：lr 左右（公分，右邊是正的）、fb 前後（公分，長的是正的）。沒有就是量不出來。看得出方向但量不出公分的，只有 i（miss.js）
const Aim = (() => {
  const G = 9.81, RIM = .45, HOOP = 3.05, BIN = [-12, -6, 0, 6, 12], num = v => typeof v === 'number' && isFinite(v);
  const line = (S, j, f) => { const n = S.length; let a = 0, b = 0, c = 0, d = 0; for (const s of S) { const y = s[j] + f * s[0] ** 2; a += s[0]; b += y; c += s[0] ** 2; d += s[0] * y; } const m = (n * d - a * b) / (n * c - a * a || 1e-9); return [(b - m * a) / n, m]; };

  // 用還沒碰到籃框、籃板的那一段軌跡，算球心通過籃框高度時偏了多少。x 是和視線垂直的公尺數，tc 是通過的時間
  function cross(q, cam) {
    const l = q.l, L = Math.hypot(q.x, q.y); if (!l || !num(L) || L < 1.5) return null; const far = Math.hypot(cam[0], cam[1]) || 1, look = [-cam[0] / far, -cam[1] / far], u = [-q.x / L, -q.y / L], cs = u[0] * look[0] + u[1] * look[1], sn = u[1] * look[0] - u[0] * look[1];
    const P = []; for (let i = 0; i + 2 < l.length; i += 3) P.push([l[i] / 100, l[i + 1] / 100 * RIM, l[i + 2] / 100 * RIM]);
    let top = 0, end = P.findIndex((p, i) => i > 2 && p[2] > -.16 && p[2] > P[i - 1][2] && p[0] - P[0][0] > .3); if (end < 0) return null; for (let i = 0; i < end; i++) if (P[i][2] < P[top][2]) top = i;
    for (let i = top + 1, low = P[top][2]; i < end; i++) { if (P[i][2] < low - .03) { end = i; break; } low = Math.max(low, P[i][2]); } // 往下掉到一半又往上：已經彈過一次，後面的不算
    for (; end - top > 3; end--) { // 最後幾格如果已經碰到東西，就往前退到還在自由飛行的地方
      const A = P.slice(top, end).filter(p => p[0] > P[end - 1][0] - .5); if (A.length < 4) return null; let tc = A.at(-1)[0] + Math.max(.01, -A.at(-1)[2] / 5), v = 5.5, x, z, S;
      for (let k = 0; k < 4; k++) { S = A.map(p => { const w = 1 + v * cs * (p[0] - tc) / far; return [p[0] - tc, p[1] * w, -p[2] * w]; }); x = line(S, 1, 0); z = line(S, 2, G / 2); const vz = Math.max(2, -z[1]); tc += z[0] / vz; v = L / (vz / G + Math.sqrt(2 * (vz * vz / 2 / G + .7) / G)); }
      const bad = Math.max(...S.map(s => Math.max(Math.abs(s[1] - x[0] - x[1] * s[0]), Math.abs(s[2] - z[0] - z[1] * s[0] + G / 2 * s[0] ** 2) * .3)));
      if (bad < .035) return tc - A.at(-1)[0] < .45 && -z[1] > 2 && -z[1] < 9 ? { x: x[0], cs, sn, tc, v, vz: -z[1] } : null;
    }
    return null;
  }

  // 存軌跡：到籃框前後每一格都留，彈的方向才看得清楚；飛行的前段隔幾格留一格
  function track(e, d) {
    const P = e.path, near = P.findIndex((p, i) => i > 2 && p.y > d.cy - 1.2 * d.R && p.y > P[i - 1].y && p.t > e.t0 + .3), a = near < 0 ? 0 : Math.max(0, near - 3), b = near < 0 ? 0 : a + 40, st = Math.max(1, Math.ceil((P.length - (b - a)) / 30)), l = [];
    P.forEach((p, i) => { if (i >= a && i < b || i % st === 0 || i === P.length - 1) l.push(Math.round((p.t - e.t0) * 100), Math.round((p.x - d.cx) / d.R * 100), Math.round((p.y - d.cy) / d.R * 100)); }); return l.slice(0, 396);
  }

  // at 是 Miss.scan 推回的落點 [前後, 誤差, 左右, 誤差]，沒進的球才有。鏡頭斜著看時，量到的是左右和前後混在一起，要用推回的前後扣掉。
  // 進和沒進用同一個角度限制（45 度內），各段命中率才不會偏向好量的那一種
  function put(q, cam, at) {
    delete q.lr; delete q.fb; const c = cam && num(q.x) ? cross(q, cam) : null; if (q.m) at = null; const i = q.i || 0, d = Miss.depth(i), s = Math.floor(i / 3);
    if (at && d && at[1] < .15 && (at[0] < 0 ? 1 : 2) === d) q.fb = Math.round(at[0] * 100);
    if (c && c.cs >= .7) {
      const tan = Math.abs(c.sn / c.cs); let x = null; if (at && at[3] < .1) x = at[2]; else if (tan * (q.m ? .07 : at ? at[1] : .17) < .14) x = (c.x + (at ? at[0] : 0) * c.sn) / c.cs;
      if (x != null && Math.abs(x) < (q.m ? .3 : 1.2) && !(s && Math.abs(x) > .05 && (x < 0 ? 1 : 2) !== s)) q.lr = Math.round(x * 100);
    }
    if (!q.m && !s && Math.abs(q.lr) >= 12) q.i = i + (q.lr < 0 ? 3 : 6); return q.lr != null; // 直接量到偏了一個球半徑以上，不用看怎麼彈也知道
  }

  // 一球沒進主要輸在哪：0 看不出來、1 短、2 長、3 左、4 右、5 前後左右都差不到 12 公分
  function cause(q) {
    const d = Miss.depth(q.i || 0), s = Math.floor((q.i || 0) / 3), a = q.fb ?? [0, -18, 18][d], l = q.lr ?? [0, -18, 18][s]; if (!d && !s) return 0;
    if (q.fb != null && q.lr != null && Math.max(Math.abs(a), Math.abs(l)) < 12) return 5; return d && (Math.abs(a) >= Math.abs(l) || !s && Math.abs(l) < 12) ? d : s ? 2 + s : d;
  }

  // 舊紀錄沒存鏡頭在哪裡：從每一球的站位和飛的樣子推回來。至少四球、而且兜得攏才相信。sure：看得到整段弧線的球夠多，鏡頭高度才準，才拿來推前後
  function camera(s) {
    const v = s.view, W = 960, H = W / v.a, use = s.shots.filter(q => q.l && num(q.x) && !q.g && !q.h && Math.hypot(q.x, q.y) > 2.5); if (use.length < 4) return null;
    const step = Math.max(1, use.length / 24), pick = []; for (let i = 0; i < use.length; i += step) pick.push(use[Math.floor(i)]);
    const make = p => { const f = v.r * Math.hypot(p[0], p[1], p[2] - HOOP) / RIM, c = [p[0], p[1], p[2], .05, -Math.atan2(p[0], p[1]), 0, f]; for (let i = 0; i < 8; i++) { const z = Vision.view(c, W, H, 0, 0, HOOP); c[4] += (z[0] - v.cx * W) / (f * W); c[3] += (v.cy * H - z[1]) / (f * W); } return c; };
    let best = null;
    for (const [x, y] of [[0, 12.4], [-5, 11], [5, 11], [-7, 6], [7, 6]]) {
      let p = [x, y, 1.5], T = null;
      for (let k = 0; k < 2; k++) {
        T = pick.map(q => { const c = cross(q, p); if (!c) return null; const L = Math.hypot(q.x, q.y), full = q.p && q.a, vz = full ? Math.sqrt(2 * G * Math.max(.1, q.p - HOOP)) : c.vz, vh = full ? vz / Math.tan(q.a * Math.PI / 180) : c.v, o = []; for (let i = 0; i < q.l.length; i += 3) { const t = q.l[i] / 100 - c.tc; if (t < -.05 && t > -1.6) o.push([-q.x / L * vh * t, -q.y / L * vh * t, HOOP - vz * t - G * t * t / 2, q.l[i + 1] / 100 * v.r * W, q.l[i + 2] / 100 * v.r * W]); } const n = Math.max(1, Math.floor(o.length / 6)); return o.filter((_, i) => i % n === 0); }).filter(Boolean); if (T.length < 4) break;
        const res = p => { const c = make(p), o = []; for (const a of T) for (const m of a) { const z = Vision.view(c, W, H, m[0], m[1], m[2]), e = Math.hypot(z[0] - v.cx * W - m[3], z[1] - v.cy * H - m[4]), w = 1 / Math.sqrt(1 + (e / 12) ** 2); o.push((z[0] - v.cx * W - m[3]) * w, (z[1] - v.cy * H - m[4]) * w); } o.push((p[2] - 1.5) * 6); return o; };
        const r = Vision.solve(res, p, 25); p = r.p; const err = Math.sqrt(r.cost / T.flat().length); if (k && p[1] > 1 && Math.hypot(p[0], p[1]) > 6 && Math.hypot(p[0], p[1]) < 22 && p[2] > .1 && p[2] < 6 && (!best || err < best.err)) best = { err, cam: make(p), sure: use.filter(q => q.p && q.a).length > 3 };
      }
    }
    return best && best.err < 9 ? best : null;
  }

  // 沒進而且看得出短或長的球，用同一套物理再推一次落點
  function depth(s, q, cam) {
    if (q.m) return null; const W = 960, H = W / s.view.a, R = s.view.r * W, path = []; for (let i = 0; i < q.l.length; i += 3) path.push({ t: q.l[i] / 100, x: s.view.cx * W + q.l[i + 1] / 100 * R, y: s.view.cy * H + q.l[i + 2] / 100 * R });
    const e = { made: false, pos: [q.x, q.y], path, pre: path.length }, r = Miss.read(e, { cam, w: W, h: H, R, cx: s.view.cx * W, cy: s.view.cy * H }); return r?.at || null;
  }

  // 舊紀錄補算：s.hp 是 3 表示用存下的軌跡算過，2 表示從影片或現場量的（最完整）。先算在旁邊，全部好了才一起放進去；中途被打斷回傳 false，下次重來
  const want = s => s.hp !== 2 && s.hp !== 3 && s.src !== 'manual' && s.src !== 'demo' && s.view && /^(full|wing|spots)$/.test(s.tier) && s.shots.some(q => q.l && !q.h);
  async function old(s, go) {
    const c = camera(s), got = new Map(); await new Promise(r => setTimeout(r)); if (!go()) return false;
    if (c) for (const q of s.shots) { if (!q.l || q.h || !num(q.x)) continue; const p = { ...q }; put(p, c.cam, c.sure ? depth(s, q, c.cam) : null); got.set(q.t, p); await new Promise(r => setTimeout(r, 15)); if (!go()) return false; }
    for (const q of s.shots) { const p = got.get(q.t); if (!p) continue; delete q.lr; delete q.fb; for (const k of ['lr', 'fb', 'i']) if (p[k] != null) q[k] = p[k]; } s.hp = 3; return true;
  }

  // ---- 整理給圖用 ----
  const seen = a => a.filter(q => num(q.lr) && !(q.m && Math.abs(q.lr) > 30)); // 手動改成進的球，落點可能不合理
  const shown = a => a.filter(q => q.m ? num(q.lr) && Math.abs(q.lr) <= 30 : cause(q)); // 圖上畫得出來的
  // 依左右偏幾公分分六段
  const bins = a => { const o = Array.from({ length: BIN.length + 1 }, () => ({ m: 0, n: 0 })); for (const q of seen(a)) { let i = BIN.findIndex(b => q.lr < b); if (i < 0) i = BIN.length; o[i].n++; o[i].m += q.m; } return o; };
  // 沒進的球如果大多量不出來，各段命中率會虛高，就不要畫
  const fair = a => { const n = [0, 0], k = [0, 0]; for (const q of a) { n[q.m]++; if (num(q.lr)) k[q.m]++; } return !n[0] || !n[1] || k[0] / n[0] >= .7 * k[1] / n[1]; };
  // 最吃虧的一段：至少五球，而且比整體低 20 個百分點以上
  function weak(b) { const n = b.reduce((x, q) => x + q.n, 0), p = b.reduce((x, q) => x + q.m, 0) / n; let w = -1; b.forEach((q, i) => { if (q.n > 4 && q.m / q.n < p - .2 && (w < 0 || q.n - q.m > b[w].n - b[w].m)) w = i; }); return w; }
  // 每點是最近幾球的命中率；at 是命中率明顯改變的那一球（隨便投也會有起伏，所以門檻設得高，亂數測試裡不到 2% 會誤判）
  function roll(a) {
    const n = a.length, k = n >= 40 ? 20 : 10; if (n < k + 5) return null; const p = []; let c = 0; a.forEach((q, i) => { c += q.m; if (i >= k) c -= a[i - k].m; if (i >= k - 1) p.push({ i: i + 1, v: c / k * 100 }); });
    const f = (x, y) => x && x < y ? x * Math.log(x / y) + (y - x) * Math.log(1 - x / y) : 0, T = a.reduce((x, q) => x + q.m, 0); let best = 12, at = null; c = 0;
    for (let i = 1; i < n; i++) { c += a[i - 1].m; if (i < 15 || n - i < 15) continue; const z = 2 * (f(c, i) + f(T - c, n - i) - f(T, n)); if (z > best) { best = z; at = { i, a: c / i, b: (T - c) / (n - i) }; } }
    return { k, p, at };
  }
  return { track, cause, shown, fair, cross, put, camera, depth, want, old, seen, bins, weak, roll, BIN };
})();
self.Aim = Aim;
