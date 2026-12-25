// 運球計數與動作辨識：看投籃偵測每一格找到的球和人，數出球落地幾次，再判斷每次出手是哪一種動作。
const Moves = (() => {
  const G = 9.81, TALL = 1.78, BALL = .24;
  // 存檔用的動作代碼；數字不能改，舊紀錄會用到
  const KIND = { 1: ['Spot-up shot', '定點投籃'], 2: ['Shot on the move', '行進間投籃'], 3: ['Pull-up jumper', '急停跳投'], 4: ['Layup', '上籃'], 5: ['Floater', '拋投'] };
  const med = a => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };

  class Tracker {
    constructor(det) { this.bind(det); this.hits = []; }
    // 重新對準後會換一個偵測器，已經數到的運球要留著
    bind(det) { this.det = det; this.F = []; this.k = 0; this.color = null; this.seen = []; det.onshift = (a, b) => { for (const f of this.F) { for (const q of f.c) q.x += a, q.y += b; for (const q of f.men) q.x += a, q.x0 += a, q.x1 += a, q.y0 += b, q.y1 += b; } for (const q of this.hits) q.x += a; }; }

    // 每一格呼叫一次，在 det.process 之後。回傳這一格有沒有新的落地
    see(px, t) {
      const { det, F } = this, now = det.people.at(-1); if (now?.t !== t) return false;
      if (F.length && (t - F.at(-1).t > .6 || t <= F.at(-1).t)) { F.length = 0; this.k = 0; }
      const men = now.p.filter(p => p.y1 < det.h - 2).map(p => ({ x: p.fx, x0: p.x0, x1: p.x1, y0: p.y0, y1: p.y1, m: this.scale(p, t) })), c = [];
      const fly = det.shot?.path.at(-1); if (fly?.t === t) this.learn(this.tint(px, fly));
      for (const p of men) {
        const e = BALL * p.m, near = (b, w) => Math.abs(b.x - p.x) < w * p.m && b.y < p.y1 + .4 * p.m && b.y > p.y1 - 1.9 * p.m;
        for (const b of det.balls) if (b.d > .5 * e && b.d < 1.9 * e && near(b, 1.6) && !c.some(q => q.x === b.x && q.y === b.y)) c.push({ x: b.x, y: b.y, d: b.d });
        for (const b of this.paint(px, p, e)) if (!c.some(q => Math.hypot(q.x - b.x, q.y - b.y) < .6 * e)) c.push(b);
      }
      F.push({ t, c, men }); while (F.length > 2 && F[0].t < t - .8) { F.shift(); this.k--; }
      let hit = false; this.k = Math.max(0, this.k);
      for (; this.k < F.length && F[this.k].t <= t - .16; this.k++) hit = this.pivot(this.k) || hit;
      return hit;
    }
    // 這個人每公尺幾像素：用最近 1.5 秒站直的高度，蹲低運球時才不會算錯
    scale(p, t) {
      const h = p.y1 - p.y0, a = [h]; for (const f of this.det.people) if (f.t > t - 1.5) for (const q of f.p) if (Math.abs(q.fx - p.fx) < h * .6 && Math.abs(q.y1 - p.y1) < h * .3) a.push(q.y1 - q.y0);
      a.sort((x, y) => x - y); return a[Math.floor(a.length * .75)] / TALL;
    }
    // 球的顏色：先用一般籃球的橘紅色找，之後從投籃學這顆球的顏色。球和身體黏在一起時要靠顏色分開
    tint(px, p) {
      const { w, h, lock } = this.det, x = Math.round(p.x + (lock?.dx || 0)), y = Math.round(p.y + (lock?.dy || 0)); if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) return null;
      let r = 0, g = 0, u = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = ((y + j) * w + x + i) * 4; r += px[q]; g += px[q + 1]; u += px[q + 2]; }
      const s = r + g + u; return s < 300 ? null : [r / s, g / s, s / 9];
    }
    learn(c) {
      if (!c || c[0] < .42 || c[1] > .31) return; this.seen.push(c); // 太不像球的顏色多半是手或背景 if (this.seen.length > 60) this.seen.shift();
      if (this.seen.length > 5) { const m = [0, 1, 2].map(i => med(this.seen.map(v => v[i]))); this.color = m; }
    }
    // 在人的周圍找和球同色、大小也對的圓塊
    paint(px, p, e) {
      const { w, h, mask, lock } = this.det, dx = lock?.dx || 0, dy = lock?.dy || 0, [R, Gr, S] = this.color || [.53, .262, 0], m = p.m; // 橘紅色：比皮膚和木地板更紅、更不綠
      const x0 = Math.max(1, p.x - m | 0, 1 - dx), x1 = Math.min(w - 1, p.x + m | 0, w - 1 - dx), y0 = Math.max(1, p.y1 - 1.4 * m | 0, 1 - dy), y1 = Math.min(h - 1, p.y1 + .3 * m | 0, h - 1 - dy), W = x1 - x0, H = y1 - y0; if (W < 4 || H < 4) return [];
      const on = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y + y0) * w + x + x0; if (!mask[i]) continue; const j = ((y + y0 + dy) * w + x + x0 + dx) * 4, r = px[j], g = px[j + 1], s = r + g + px[j + 2];
        if (s > 60 && s > .35 * S && r > Math.max(.45, R - .07) * s && g < Math.min(.305, Gr + .035) * s) on[y * W + x] = 1;
      }
      const out = [], q = [], disc = Math.PI / 4 * e * e;
      for (let s = 0; s < on.length; s++) {
        if (!on[s]) continue; let a = 0, sx = 0, sy = 0, ax = W, bx = 0, ay = H, by = 0; q.length = 0; q.push(s); on[s] = 0;
        while (q.length) { const i = q.pop(), x = i % W, y = (i - x) / W; a++; sx += x; sy += y; if (x < ax) ax = x; if (x > bx) bx = x; if (y < ay) ay = y; if (y > by) by = y; for (let v = Math.max(0, y - 1); v <= Math.min(H - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(W - 1, x + 1); u++) { const z = v * W + u; if (on[z]) { on[z] = 0; q.push(z); } } }
        const bw = bx - ax + 1, bh = by - ay + 1; if (a > .3 * disc && a < 1.7 * disc && Math.max(bw, bh) < 2.3 * Math.min(bw, bh) && a > .45 * bw * bh) out.push({ x: x0 + sx / a, y: y0 + sy / a, d: Math.sqrt(4 * a / Math.PI) });
      }
      return out;
    }

    // 從落地那一格往前 (dir -1) 或往後 (1) 沿著球走，看它是不是一路從高處下來、再彈上去
    leg(k, c, m, dir) {
      const { F } = this, t0 = F[k].t; let best = null;
      const first = []; for (let i = k + dir, n = 0; F[i] && n < 2 && Math.abs(F[i].t - t0) < .12; i += dir, n++) for (const b of F[i].c) { const v = (c.y - b.y) / m / Math.abs(F[i].t - t0); if (v > .4 && v < 11 && Math.abs(b.x - c.x) / m / Math.abs(F[i].t - t0) < 5) first.push([i, b, v]); }
      for (const [i0, b0, v0] of first) {
        let a = b0, i = i0, v = v0, u = (b0.x - c.x) / m / Math.abs(F[i0].t - t0), n = 1, top = v0, skip = 0;
        for (let j = i + dir; F[j] && Math.abs(F[j].t - t0) < .34 && skip < 2; j += dir) {
          const dt = Math.abs(F[j].t - F[i].t), g = v0 && n === 1 ? .75 : .5; let q = null, e = 1e9;
          for (const b of F[j].c) { const vy = (a.y - b.y) / m, vx = (b.x - a.x) / m, r = Math.hypot(vy - v * dt, vx - u * dt); if (vy > 0 && r < g * v * dt + .07 && r < e && b.d / a.d > .5 && b.d / a.d < 2) { e = r; q = b; } }
          if (!q) { skip++; continue; }
          v = (a.y - q.y) / m / dt; u = (q.x - a.x) / m / dt; top = Math.max(top, v); a = q; i = j; n++; skip = 0;
        }
        const T = Math.abs(F[i].t - t0), r = { rise: (c.y - a.y) / m, n, v: top, vx: (a.x - c.x) / m / T * dir, T }; if (!best || r.rise > best.rise) best = r;
      }
      return best;
    }
    pivot(k) {
      const f = this.F[k]; let best = null;
      const stay = c => this.F.some(q => { const d = Math.abs(q.t - f.t); return d > .1 && d < .3 && q.c.some(b => Math.hypot(b.x - c.x, b.y - c.y) < .3 * c.d); }); // 落地點不會停留：停著的是鞋子或殘影
      for (const c of f.c) for (const p of f.men) {
        const up = (p.y1 - c.y) / p.m, off = Math.abs(c.x - p.x) / p.m; if (up < -.3 || up > .5 || off > 1 || stay(c)) continue;
        const a = this.leg(k, c, p.m, -1), b = this.leg(k, c, p.m, 1), go = Math.max(-9, Math.min(9, this.speed(p, f.t)));
        const ok = (q, r, n, v) => q && q.rise > r && q.n >= n && q.v > v && Math.abs(q.vx - go) < 2.6, two = ok(a, .2, 2, 1.5) && ok(b, .2, 2, 1.5), one = !two && (ok(a, .34, 3, 2.5) && !(b?.rise > .1) || ok(b, .34, 3, 2.5) && !(a?.rise > .1));
        if (!two && !one || a?.v > 8.2) continue;
        const s = (two ? 10 : 0) + (a?.rise || 0) + (b?.rise || 0) - off * .3 - Math.abs(up - .12); if (!best || s > best.s) best = { t: f.t, up: Math.max(a?.rise || 0, b?.rise || 0), x: c.x, m: p.m, s, two, vd: a?.v || 0, vu: b?.v || 0 };
      }
      if (!best) return false; const l = this.hits.at(-1);
      if (l && best.t - l.t < .2) { if (best.s > l.s) this.hits[this.hits.length - 1] = best; return best.s > l.s; }
      this.hits.push(best); return true;
    }
    // 人橫向移動的速度 (公尺/秒)
    speed(p, t) {
      let o = null; for (const f of this.F) if (f.t >= t - .35 && f.t < t - .15) for (const q of f.men) if (Math.abs(q.x - p.x) < 2 * p.m && (!o || Math.abs(q.x - p.x) < Math.abs(o[1] - p.x))) o = [f.t, q.x];
      return o ? (p.x - o[1]) / p.m / (t - o[0]) : 0;
    }

    // 一次運球：前後有另一次落地，而且間隔比自由彈跳短（代表有手把球壓下去）
    pair(a, b) {
      const dt = b.t - a.t; if (dt < .2 || dt > 1.2 || Math.abs(a.x - b.x) / a.m > 1.2 + 6 * dt || !a.two && !b.two) return false;
      return !a.vu || dt < .92 * 2 * (a.vu + .25) / G;
    }
    // 目前為止的運球時間（秒）
    get times() { const h = this.hits; return h.filter((q, i) => q.own || h[i - 1] && this.pair(h[i - 1], q) || h[i + 1] && this.pair(q, h[i + 1])).map(q => q.t); }
    // 出手前同一個人運了幾次
    before(t0, x) {
      const h = this.hits, run = []; let at = t0, px = x;
      for (let i = h.length - 1; i >= 0; i--) {
        const q = h[i]; if (q.t > t0 - .15) continue; const gap = at - q.t; if (gap > (run.length ? 1.3 : 2.5)) break;
        if (Math.abs(q.x - px) / q.m > 1.3 + 6 * gap) continue;
        if (!q.two && !(q.up > .45 && t0 - q.t < 1.7) && !run.some(r => r.t - q.t < 1.2) && !(h[i - 1] && this.pair(h[i - 1], q))) continue;
        if (run.length && !this.pair(q, run[0])) break; // 這次之前是自由彈跳（例如撿籃板），不是運球
        run.unshift(q); at = q.t; px = q.x;
      }
      if (run.length === 1 && (run[0].vd > 7.2 || t0 - run[0].t > 2)) return [];
      run.forEach(q => q.own = true); return run;
    }

    // 判斷這次出手的動作。place：這個鏡頭位置測得到站位
    shot(e, place) {
      const { det } = this, out = { n: null, w: null, run: [] }; if (!e.box) return out;
      const h0 = e.box.y1 - e.box.y0, tr = []; let x = e.box.fx, y = e.box.y1;
      for (const f of [...det.people].reverse()) {
        if (f.t > e.t0 + .05) continue; if (f.t < e.t0 - 2.4) break; let b = null, d = h0 * .35;
        for (const p of f.p) { const q = Math.hypot(p.fx - x, (p.y1 - y) * 1.5); if (q < d) { d = q; b = p; } }
        if (b) { x = b.fx; y = b.y1; tr.push([f.t, x, y]); }
      }
      const run = this.before(e.t0, e.box.fx); out.n = run.length; out.run = run.map(q => q.t);
      if (!place || !det.H || tr.length < 8) return out;
      const at = (a, b) => { const v = tr.filter(q => q[0] >= e.t0 + a && q[0] <= e.t0 + b); return v.length > 1 ? Vision.project(det.H, med(v.map(q => q[1])), med(v.map(q => q[2]))) : null; };
      const far = (p, q) => p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : null, Z = at(-2.3, -1.9), A = at(-1.5, -1.2), B = at(-1.15, -.85), C = at(-.8, -.6), D = at(-.42, -.25);
      const late = far(C, D) == null ? 0 : far(C, D) / .365, moved = Math.max(far(A, D) || 0, far(B, D) || 0), last = run.length ? e.t0 - run.at(-1).t : 9;
      // 起跳後還會往前飄，出手點用最後踩地的位置加上慣性
      const s = D || e.pos; if (!s) return out; const v = C && D ? [(D[0] - C[0]) / .365, (D[1] - C[1]) / .365] : [0, 0], rim = Math.min(Math.hypot(...s), Math.hypot(s[0] + v[0] * .15, s[1] + v[1] * .15));
      const top = (det.cy - Math.min(...e.path.map(p => p.y))) / det.R * .45; Object.assign(out, { rim, top, late, moved, last });
      if (moved > 1 && (rim < 2.1 ? late > 1 : rim < 3.9 && late > 1.35)) out.w = rim < 2.1 && top < 1.15 ? 4 : 5;
      else if (late > 1.5) out.w = 2; else out.w = run.length && last < 1.7 && Math.max(moved, far(Z, D) || 0) > .7 ? 3 : 1;
      return out;
    }
  }

  // 上籃或拋投用哪隻手：出手那一刻離球最近的手腕。frames 是骨架，ball 是球剛離手的位置
  function hand(frames, t0, ball, size) {
    let l = 0, r = 0;
    for (const { t, p } of frames) { if (t < t0 - .14 || t > t0 + .04 || Math.max(p[9][2], p[10][2]) < .25) continue; const d = i => p[i][2] < .15 ? 9e9 : Math.hypot(p[i][0] - ball.x, p[i][1] - ball.y), a = d(9), b = d(10); if (Math.abs(a - b) < size * .04) continue; a < b ? l++ : r++; }
    return l + r && Math.abs(l - r) >= Math.max(1, (l + r) * .5) ? (r > l ? 1 : 0) : null;
  }

  // ---- 顯示 ----
  const kind = s => KIND[s.w] ? _(...KIND[s.w]) : '', side = s => s.f == null ? '' : s.f ? _('Right hand', '右手') : _('Left hand', '左手'), drib = n => _(`${n} dribble${n === 1 ? '' : 's'}`, `運球 ${n} 次`);
  // 動作名稱：跳投加上距離，例如「中距離急停跳投」
  const range = (c, s) => s.x == null || s.w > 3 ? '' : isThree(c, s.x, s.y) ? _('3PT', '三分') : inPaint(c, s.x, s.y) ? _('Paint', '禁區') : _('Mid-range', '中距離');
  const title = (c, s) => s.w ? (range(c, s) + _(' ', '') + (s.w > 3 ? side(s) + _(' ', '') : '') + _(kind(s).toLowerCase(), kind(s))).trim().replace(/^./, x => x.toUpperCase()) : '';
  const facts = s => [s.n != null && (s.n || s.w > 1) && drib(s.n), s.r && _(`Release ${s.r}s`, `出手 ${s.r} 秒`)].filter(Boolean);
  // 沒有出手的運球：連續的落地併成一段
  function runs(s) {
    const b = s.b || [], out = []; for (const t of b) { const l = out.at(-1); l && t - l.to < 1.6 ? (l.to = t, l.n++) : out.push({ t, to: t, n: 1 }); }
    return out.filter(r => !s.shots.some(q => q.n && q.t > r.to && q.t - r.to < 2.6));
  }
  return { Tracker, KIND, hand, kind, side, drib, title, facts, runs };
})();
