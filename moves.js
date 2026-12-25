// 運球計數與動作辨識：看投籃偵測每一格找到的球和人，數出球落地幾次，再判斷每次出手是哪一種動作。
const Moves = (() => {
  const G = 9.81, TALL = 1.78, BALL = .24;
  // 存檔用的動作代碼；數字不能改，舊紀錄會用到
  const KIND = { 1: ['Spot-up shot', '定點投籃'], 2: ['Shot on the move', '行進間投籃'], 3: ['Pull-up jumper', '急停跳投'], 4: ['Layup', '上籃'], 5: ['Floater', '拋投'] };
  const med = a => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };

  class Tracker {
    constructor(det) { this.bind(det); this.hits = []; }
    // 重新對準後會換一個偵測器，已經數到的運球要留著
    bind(det) { this.det = det; this.F = []; this.at = null; this.color = null; this.seen = []; this.odd = 0; det.onshift = (a, b) => { for (const f of this.F) { for (const q of f.c) q.x += a, q.bx += a, q.y += b, q.f += b; for (const q of f.men) q.x += a, q.x0 += a, q.x1 += a, q.y0 += b, q.y1 += b; } for (const q of this.hits) q.x += a; }; }

    // 每一格呼叫一次，在 det.process 之後。回傳這一格有沒有新的落地
    see(px, t) {
      const { det, F } = this, now = det.people.at(-1); if (now?.t !== t) return false;
      if (F.length && (t - F.at(-1).t > .6 || t <= F.at(-1).t)) { F.length = 0; this.at = null; }
      const men = now.p.filter(p => p.y1 < det.h - 2).map(p => ({ x: p.fx, x0: p.x0, x1: p.x1, y0: p.y0, y1: p.y1, m: this.scale(p, t) })), c = [];
      const fly = det.shot?.path.at(-1); if (fly?.t === t) this.learn(this.tint(px, fly));
      // 每顆候選球記下是誰腳邊的 (bx)、腳底多高 (f)、那裡每公尺幾像素 (m)
      const add = b => {
        let o = null; for (const p of men) { const e = b.d / BALL / p.m, gap = Math.max(0, p.x0 - b.x, b.x - p.x1) / p.m; if (e > .35 && e < 1.5 && gap < .8 && b.y < p.y1 + .4 * p.m && b.y > p.y1 - 1.9 * p.m && (!o || Math.abs(Math.log(e / .8)) < o.e)) o = { e: Math.abs(Math.log(e / .8)), m: p.m }; }
        if (!o && (b.d < .9 * det.D || b.d > 6 * det.D)) return; o = o ? o.m : b.d / BALL / .9; if (o < .85 * det.D / BALL) return; o = this.stand(b, o); // 比籃框還遠的人不是在練習的人
        if (o && !c.some(q => Math.hypot(q.x - b.x, q.y - b.y) < .6 * BALL * o.m)) c.push({ x: b.x, y: b.y, d: b.d, l: b.l || 0, w: (b.l ? [0, .6, .9, 1][b.l] : .35) * (b.round === false ? .8 : 1), m: o.m, f: o.f, bx: o.bx });
      };
      this.paint(px).forEach(add); if (this.odd > this.seen.length) det.balls.forEach(add); // 不是橘色的球只能靠形狀
      F.push({ t, c, men }); while (F.length > 2 && F[0].t < t - .8) F.shift();
      const to = t - .2, from = this.at ?? to - .04; if (to <= from) return false; this.at = to; return this.pivot(from, to);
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
      if (!c) return; if (c[0] < .42 || c[1] > .31) { this.odd++; return; } this.seen.push(c); if (this.seen.length > 60) this.seen.shift(); // 太不像球的顏色多半是手或背景
      if (this.seen.length > 5) { const m = [0, 1, 2].map(i => med(this.seen.map(v => v[i]))); this.color = m; }
    }
    // 球附近有沒有人站著、腳底在哪、身體在哪。不看人框，因為好幾個人常會連成一片
    stand(b, m) {
      const { w, h, mask } = this.det, x0 = Math.max(0, b.x - .8 * m | 0), x1 = Math.min(w, b.x + .8 * m | 0), y1 = Math.min(h - 2, b.y + 1.9 * m | 0); let f = 0, n = 0, sx = 0, all = 0;
      for (let y = b.y | 0; y < y1; y += 2) { let k = 0; for (let x = x0; x < x1; x += 2) k += mask[y * w + x]; if (k > .03 * m) f = y; else if (f && y - f > .25 * m) break; }
      if (!f || f >= h - 5) return null;
      for (let y = Math.max(0, f - 1.3 * m | 0), e = f - .5 * m; y < e; y += 3) for (let x = x0; x < x1; x += 3) { all++; if (mask[y * w + x]) { n++; sx += x; } }
      return n > .04 * all ? { m, f, bx: sx / n } : null;
    }
    // 在前景裡找和球同色的圓塊。球比皮膚更紅、更不綠；晃動模糊時顏色會變淡，所以試三種門檻，挑最圓的那個
    paint(px) {
      const { w, h, mask, lock, cy, D } = this.det, n = w * h, dx = lock?.dx || 0, dy = lock?.dy || 0, [R, Gr, S] = this.color || [.53, .262, 0], U = R - Gr, tag = this.tag?.length === n ? this.tag : this.tag = new Uint8Array(n), all = [], out = [], q = [];
      const x0 = Math.max(1, 1 - dx), x1 = Math.min(w - 1, w - 1 - dx), y1 = Math.min(h - 1, h - 1 - dy), cut = [Math.max(.13, U - .13), Math.max(.17, U - .085), Math.max(.2, U - .045)];
      for (let y = Math.max(1, 1 - dy, cy | 0); y < y1; y++) for (let x = x0, i = y * w + x; x < x1; x++, i++) {
        if (!mask[i]) continue; const j = ((y + dy) * w + x + dx) * 4, r = px[j], g = px[j + 1], s = r + g + px[j + 2]; if (s < 60 || s < .35 * S || r < .43 * s) continue;
        const u = (r - g) / s, l = u > cut[2] ? 3 : u > cut[1] ? 2 : u > cut[0] ? 1 : 0; if (l) { tag[i] = l; all.push(i); }
      }
      for (let l = 1; l < 4; l++) {
        for (const s of all) {
          if ((tag[s] & 3) < l || tag[s] >> 2 === l) continue; let a = 0, sx = 0, sy = 0, ax = w, bx = 0, ay = h, by = 0; q.length = 0; q.push(s); tag[s] = tag[s] & 3 | 4 * l; // 高位元記錄這一輪看過了
          while (q.length) { const i = q.pop(), x = i % w, y = (i - x) / w; a++; sx += x; sy += y; if (x < ax) ax = x; if (x > bx) bx = x; if (y < ay) ay = y; if (y > by) by = y; for (const k of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) if ((tag[k] & 3) >= l && tag[k] >> 2 !== l) { tag[k] = tag[k] & 3 | 4 * l; q.push(k); } }
          const bw = bx - ax + 1, bh = by - ay + 1, long = Math.max(bw, bh), asp = long / Math.min(bw, bh), fill = a / (bw * bh); if (long < .5 * D || asp > 3 || fill < .4) continue;
          const round = asp < 1.45 && fill > .62; if (!round && l < 3) continue; // 只露出一部分（被腿擋住）的球，用露出來的長邊當大小
          const o = { x: sx / a, y: sy / a, d: round ? Math.sqrt(4 * a / Math.PI) : long, r: Math.sqrt(4 * a / Math.PI), l, round }; let c = out.find(c => Math.hypot(c.x - o.x, c.y - o.y) < .5 * Math.max(c.d, o.d));
          if (c) c.l = l; else out.push(o);
        }
      }
      for (const i of all) tag[i] = 0; return out;
    }

    // 從兩格的球推出一段往下掉 (dir -1) 或彈上來 (1) 的路，再沿著時間往外接。low 是比較靠近地面的那一格
    leg(i0, i1, a, b, dir) {
      const { F } = this, dt = Math.abs(F[i1].t - F[i0].t), m = a.m; let v = (a.y - b.y) / m / dt, u = (b.x - a.x) / m / dt; if (v < 1.8 || v > 9 || Math.abs(u) > 5 || b.m / m > 1.5 || m / b.m > 1.5 || b.d / a.d > 1.7 || a.d / b.d > 1.7) return null;
      const h = (a.f - .11 * m - a.y) / m; if (h > .5 || h < -.35) return null; // 離地面還多高
      const tc = F[i0].t - dir * Math.max(0, h) / v, xc = a.x + u * m * (tc - F[i0].t) * dir, pts = [[i0, a], [i1, b]], v0 = v, u0 = u; if (Math.abs(tc - F[i0].t) > .11) return null;
      for (let j = i1 + dir, i = i1, q = b, skip = 0; F[j] && Math.abs(F[j].t - tc) < .36 && skip < 2; j += dir) {
        const dt = Math.abs(F[j].t - F[i].t); let z = null, e = 1e9;
        for (const c of F[j].c) { const vy = (q.y - c.y) / m, vx = (c.x - q.x) / m, r = Math.hypot(vy - v * dt, vx - u * dt); if (vy > 0 && r < .45 * v * dt + .06 && r - c.w * .04 < e && c.d / q.d > .5 && c.d / q.d < 2) { e = r - c.w * .04; z = c; } }
        if (!z) { skip++; continue; } v = (q.y - z.y) / m / dt; u = (z.x - q.x) / m / dt; q = z; i = j; skip = 0; pts.push([j, z]);
      }
      const z = pts.at(-1)[1]; return { tc, xc, m, h, v: v0, u: u0 * dir, pts, w: pts.reduce((s, p) => s + p[1].w, 0), rise: (a.y - z.y) / m + Math.max(0, h), bx: a.bx, f: a.f, far: Math.abs(z.x - z.bx) / m };
    }
    // 找 (from, to] 這段時間裡的落地：一段往下、一段往上，在地面的同一點接起來；另一段被身體擋住時，剩下那段要夠清楚
    pivot(from, to) {
      const { F } = this, down = [], up = []; let best = null;
      // 運球中的球一格就移動一大段；前後幾格都在原地附近的是膝蓋、手臂或停著的球
      for (let i = 1; i < F.length - 1; i++) for (const c of F[i].c) { if (c.slow != null) continue; const at = d => { let n = 0; for (let j = i + d; F[j] && Math.abs(F[j].t - F[i].t) < .11; j += d) if (F[j].c.some(q => Math.hypot(q.x - c.x, q.y - c.y) < .1 * c.m)) n++; return n; }; c.slow = at(-1) + at(1); if (c.slow > 1) c.w *= .4; }
      for (let i = 0; i < F.length; i++) for (const a of F[i].c) for (const dir of [-1, 1]) for (let j = i + dir, n = 0; F[j] && n < 2 && Math.abs(F[j].t - F[i].t) < .12; j += dir, n++) for (const b of F[j].c) {
        const g = this.leg(i, j, a, b, dir); if (g && g.tc > from - .07 && g.tc <= to + .07) (dir < 0 ? down : up).push(g);
      }
      const near = g => Math.abs(g.xc - g.bx) < 1.1 * g.m, go = (g, k, near = k) => Math.abs(g.u) < k || Math.abs(g.u - Math.max(-6, Math.min(6, this.speed({ x: g.bx, m: g.m }, g.tc)))) < near, take = (t, w, a, b) => { const g = a || b, s = a && b ? w + 2 - Math.abs(a.xc - b.xc) / a.m * 2 : w; if (t > from && t <= to && (!best || s > best.s)) best = { t, up: Math.max(a?.rise || 0, b?.rise || 0), x: g.xc, m: g.m, s, w, two: !!(a && b), vd: a?.v || 0, vu: b?.v || 0, a, b }; };
      for (const a of down) if (near(a) && go(a, 3)) for (const b of up) {
        if (Math.abs(a.tc - b.tc) > .06 || Math.abs(a.xc - b.xc) > .3 * a.m || Math.min(a.rise, b.rise) < .25) continue; let w = a.w + b.w; if (a.pts[0][1] === b.pts[0][1]) w -= a.pts[0][1].w; else if (a.pts[0][0] >= b.pts[0][0]) continue;
        if (w > 2.5 && Math.max(a.v, b.v) > 2.4) take((a.tc + b.tc) / 2, w, a, b);
      }
      // 只看到一段時要更小心；彈起來越離越遠的是傳球
      for (const g of [...down, ...up]) if (g.w > 2.35 && g.pts.length > 2 && g.rise > .45 && g.v > 3 && g.h < .42 && near(g) && g.far < .75 && go(g, 2.4, 1.5)) take(g.tc, g.w, down.includes(g) ? g : null, down.includes(g) ? null : g);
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
      const dt = b.t - a.t; if (dt < .2 || dt > 1.2 || a.m / b.m > 1.35 || b.m / a.m > 1.35 || Math.abs(a.x - b.x) / a.m > 1.2 + 6 * dt || !a.two && !b.two && Math.max(a.w, b.w) < 4.5) return false;
      return !a.vu || dt < .95 * 2 * (a.vu + .25) / G;
    }
    // 目前為止的運球時間（秒）：出手前的運球，加上沒有出手但連續運了三次以上的。單獨一兩次可能是別人的球或手在動
    get times() {
      const h = this.hits, ok = new Set(h.filter(q => q.own));
      for (const q of h) { const run = [q]; for (const p of h) if (p.t > run.at(-1).t && this.pair(run.at(-1), p)) run.push(p); if (run.length > 2 && run.reduce((s, p) => s + p.w, 0) > 3.2 * run.length) run.forEach(p => ok.add(p)); }
      return h.filter(q => ok.has(q)).map(q => q.t);
    }
    // 出手前同一個人運了幾次：把接得起來的落地串成一串，挑整體最清楚的那一串，中間不可靠的就跳過
    before(t0, x, m) {
      const h = this.hits.filter(q => q.t > t0 - 14 && q.t < t0 - .15), best = []; let top = null;
      h.forEach((q, i) => {
        const o = best[i] = { q, s: q.w, back: null }; for (let j = 0; j < i; j++) if (this.pair(h[j], q) && best[j].s + q.w > o.s) { o.s = best[j].s + q.w; o.back = best[j]; }
        const gap = t0 - q.t, k = m ? q.m / m : 1; if (gap > 2.5 || k > 1.25 + .25 * gap || 1 / k > 1.6 + .2 * gap || // 遠近差太多的是別人；人框常和旁邊的人連在一起變大，所以往大的方向放寬
          x != null && Math.abs(q.x - x) / q.m > 1.3 + 6 * gap) return;
        if (!o.back && (gap > (q.two && q.w > 4.5 ? 2.3 : 2) || q.vd > 8.2 || !q.two && q.up < .45)) return; // 只有一次時要更小心：太快的是別處彈過來的球
        const s = o.s - gap; if (!top || s > top.s) top = { o, s };
      });
      const run = []; for (let o = top?.o; o; o = o.back) run.unshift(o.q);
      run.forEach(q => q.own = true); return run;
    }

    // 判斷這次出手的動作。place：這個鏡頭位置測得到站位
    shot(e, place) {
      const { det } = this, out = { n: null, w: null, run: [] };
      if (!e.box) { // 出手時人在畫面外（鏡頭轉開了）：用剛才最近的那個人的運球
        const last = this.hits.filter(q => q.t > e.t0 - 2.6 && q.t < e.t0 - .15).sort((a, b) => b.m - a.m)[0]; if (!last) return out;
        const run = this.before(e.t0, null, last.m); out.n = run.length || null; out.run = run.map(q => q.t); return out;
      }
      const h0 = e.box.y1 - e.box.y0, tr = []; let x = e.box.fx, y = e.box.y1;
      for (const f of [...det.people].reverse()) {
        if (f.t > e.t0 + .05) continue; if (f.t < e.t0 - 2.4) break; let b = null, d = h0 * .35;
        for (const p of f.p) { const q = Math.hypot(p.fx - x, (p.y1 - y) * 1.5); if (q < d) { d = q; b = p; } }
        if (b) { x = b.fx; y = b.y1; tr.push([f.t, x, y]); }
      }
      const run = this.before(e.t0, e.box.fx, this.scale({ fx: e.box.fx, y0: e.box.y0, y1: e.box.y1 }, e.t0)); out.n = run.length; out.run = run.map(q => q.t);
      if (!place || !det.H || tr.length < 8) return out;
      const at = (a, b) => { const v = tr.filter(q => q[0] >= e.t0 + a && q[0] <= e.t0 + b); return v.length > 1 ? Vision.project(det.H, med(v.map(q => q[1])), med(v.map(q => q[2]))) : null; };
      const far = (p, q) => p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : null, Z = at(-2.3, -1.9), A = at(-1.5, -1.2), B = at(-1.25, -1.05), C = at(-1, -.8), D = at(-.6, -.42) || at(-.42, -.25); // 出手前 .35 秒左右就起跳，腳離地後看起來會變遠，所以只看起跳前
      const late = far(C, D) == null ? 0 : far(C, D) / .39, moved = Math.max(far(A, D) || 0, far(B, D) || 0), last = run.length ? e.t0 - run.at(-1).t : 9;
      // 起跳後還會往前飄，出手點用最後踩地的位置加上慣性
      const s = D || e.pos; if (!s) return out; const v = C && D ? [(D[0] - C[0]) / .39, (D[1] - C[1]) / .39] : [0, 0], rim = Math.min(Math.hypot(...s), Math.hypot(s[0] + v[0] * .33, s[1] + v[1] * .33));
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
