// 運球計數與動作辨識：看投籃偵測每一格找到的球和人，數出球落地幾次，再判斷每次出手是哪一種動作。
const Moves = (() => {
  const G = 9.81, TALL = 1.78, BALL = .24;
  // 存檔用的動作代碼；數字不能改，舊紀錄會用到
  const KIND = { 1: ['Spot-up shot', '定點投籃'], 2: ['Shot on the move', '行進間投籃'], 3: ['Pull-up jumper', '急停跳投'], 4: ['Layup', '上籃'], 5: ['Floater', '拋投'] };
  const med = a => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };

  const PIC = 128; // 認人用的小圖邊長

  class Tracker {
    constructor(det) { this.hits = []; this.way = []; this.shots = 0; this.ends = []; this.album = []; this.snap = -9; this.bind(det); }
    // 重新對準後會換一個偵測器，已經數到的運球要留著
    bind(det) { this.det = det; this.F = []; this.at = null; this.color = null; this.seen = []; this.odd = 0; det.onshift = (a, b) => { for (const f of this.F) { for (const q of f.c) q.x += a, q.bx += a, q.y += b, q.f += b; for (const q of f.men) q.x += a, q.x0 += a, q.x1 += a, q.y0 += b, q.y1 += b; } for (const q of this.hits) q.x += a, q.f += b; for (const f of this.way) for (const q of f.men) q.x += a, q.y += b; for (const f of this.album) for (const q of f.p) q.x += a, q.y += b; }; }

    // 每一格呼叫一次，在 det.process 之後。回傳這一格有沒有新的落地
    see(px, t) {
      const { det, F } = this, now = det.people.at(-1); if (now?.t !== t) return false;
      if (F.length && (t - F.at(-1).t > .6 || t <= F.at(-1).t)) { F.length = 0; this.at = null; }
      const men = now.p.filter(p => p.y1 < det.h - 2).map(p => ({ x: p.fx, x0: p.x0, x1: p.x1, y0: p.y0, y1: p.y1, m: this.scale(p, t) })), c = [];
      this.way.push({ t, men: men.map(p => ({ x: p.x, y: p.y1, m: p.m, s: this.shirt(px, p), g: det.H ? Vision.project(det.H, p.x, p.y1) : null, cut: p.y1 + (det.lock?.dy || 0) > det.h - 6 })) }); // s：衣服顏色，g：站在球場的哪裡，cut：腳在畫面外，站的位置不準
      while (this.way[0].t < t - 32) this.way.shift();
      this.shoot(px, now, t);
      const fly = det.shot?.path.at(-1); if (fly?.t === t) this.learn(this.tint(px, fly));
      // 每顆候選球記下是誰腳邊的 (bx)、腳底多高 (f)、那裡每公尺幾像素 (m)、旁邊有沒有認出人 (p)
      const add = b => {
        let o = null; for (const p of men) { const e = b.d / BALL / p.m, gap = Math.max(0, p.x0 - b.x, b.x - p.x1) / p.m; if (e > .35 && e < 1.5 && gap < .8 && b.y < p.y1 + .4 * p.m && b.y > p.y1 - 1.9 * p.m && (!o || Math.abs(Math.log(e / .8)) < o.e)) o = { e: Math.abs(Math.log(e / .8)), m: p.m }; }
        if (!o && (b.d < .9 * det.D || b.d > 6 * det.D)) return; const near = o; o = o ? o.m : b.d / BALL / .9; if (o < .85 * det.D / BALL) return; const own = near ? 1 : 0; o = this.stand(b, o); // 比籃框還遠的人不是在練習的人
        if (o && !c.some(q => Math.hypot(q.x - b.x, q.y - b.y) < .6 * BALL * o.m)) c.push({ x: b.x, y: b.y, d: b.d, l: b.l || 0, w: (b.l ? [0, .6, .9, 1][b.l] : .35) * (b.round === false ? .8 : 1), r: b.round === false ? 0 : 1, o: b.l === 3 && this.color?.[0] - this.color?.[1] > .3 ? 1 : 0, p: own, m: o.m, f: o.f, bx: o.bx });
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
    // 上半身的顏色 (0 到 1)：兩個人擦身而過時，靠衣服分得出誰是誰。取中間值，手臂擋住一部分也不受影響
    shirt(px, p) {
      const { w, h, mask, lock } = this.det, dx = lock?.dx || 0, dy = lock?.dy || 0, c = [[], [], []];
      for (let j = 0; j < 6; j++) for (let i = -2; i < 3; i++) {
        const x = Math.round(p.x + i * .06 * p.m), y = Math.round(p.y1 - (1.02 + j * .08) * p.m), X = x + dx, Y = y + dy; if (x < 0 || x >= w || y < 0 || y >= h || X < 0 || X >= w || Y < 0 || Y >= h || !mask[y * w + x]) continue;
        for (let q = 0; q < 3; q++) c[q].push(px[(Y * w + X) * 4 + q]);
      }
      return c[0].length > 7 ? c.map(v => med(v) / 255) : null;
    }
    // 相簿：最近幾秒每個人在哪裡，每隔一下留一張小圖，出手後用來認出是誰投的。腳在畫面外的人也算
    shoot(px, now, t) {
      const { det, album } = this, f = { t, p: now.p.map(p => ({ x: p.fx, y: p.y1, h: p.y1 - p.y0, cut: p.y1 > det.h - 6 })) }; if (album.length && t <= album.at(-1).t) album.length = 0;
      album.push(f); while (album[0].t < t - 7) album.shift(); if (t - this.snap < .28 && t > this.snap) return; this.snap = t;
      now.p.map((p, i) => [p, i]).sort((a, b) => b[0].y1 - a[0].y1).slice(0, 6).forEach(([p, i]) => { f.p[i].pic = this.photo(px, p, now.p); });
    }
    // 一個人的正方形小圖。near：旁邊有人靠得很近，可能會看成別人
    photo(px, p, men) {
      const { w, h, lock } = this.det, tall = p.y1 - p.y0, s = tall * 1.35, x0 = p.fx + (lock?.dx || 0) - s / 2, y0 = p.y1 + (lock?.dy || 0) - s * .92, d = new Uint8ClampedArray(PIC * PIC * 4);
      for (let j = 0, o = 0; j < PIC; j++) for (let i = 0, y = Math.round(y0 + (j + .5) * s / PIC); i < PIC; i++, o += 4) {
        d[o + 3] = 255; const x = Math.round(x0 + (i + .5) * s / PIC); if (x < 0 || y < 0 || x >= w || y >= h) continue; const q = (y * w + x) * 4; d[o] = px[q]; d[o + 1] = px[q + 1]; d[o + 2] = px[q + 2];
      }
      return { d, near: men.some(q => q !== p && Math.min(q.x1, p.x1) - Math.max(q.x0, p.x0) > -.1 * tall && Math.abs(q.y1 - p.y1) < .7 * tall) || p.x1 - p.x0 > .75 * tall };
    }
    // 投這一球的人出手前後的幾張小圖，頁面再用骨架找出球衣和球褲的位置。不確定是誰投的就回傳 null，不猜
    look(e) {
      const { det, album } = this, F = album.filter(f => f.t > e.t0 - 2 && f.t < e.t0 + .4); let i = F.findLastIndex(f => f.t <= e.t0 + .04), at = null; if (i < 0) return null;
      if (e.box) at = { x: e.box.fx, y: e.box.y1, h: e.box.y1 - e.box.y0 };
      else if (e.pos && det.cam) { // 沒看到出手，位置是從球的軌跡推回去的：那裡剛好只站一個人才算
        const [x, y, m] = Vision.view(det.cam, det.w, det.h, e.pos[0], e.pos[1], 0), c = F[i].p.filter(q => Math.abs(q.x - x) < .9 * m && (q.cut ? y > det.h - .5 * m : Math.abs(q.y - y) < .45 * m)); if (c.length !== 1 || F[i].p.some(q => q !== c[0] && Math.abs(q.x - x) < 1.6 * m && Math.abs(q.y - y) < m)) return null; at = c[0];
      }
      if (!at) return null; const all = [];
      // 往前、往後一格一格跟同一個人；有別人靠到分不清楚就停
      for (const dir of [-1, 1]) for (let j = dir < 0 ? i : i + 1, p = at, t = e.t0; F[j]; j += dir) {
        const dt = Math.max(.03, Math.abs(F[j].t - t)); if (dt > .5) break; const c = F[j].p.map(q => [Math.hypot(q.x - p.x, (q.y - p.y) * .6) / p.h, q]).filter(([d, q]) => d < .2 + 2.2 * dt && q.h / p.h < 1.7 && p.h / q.h < 1.7).sort((a, b) => a[0] - b[0]);
        if (!c.length) continue; if (c[1] && c[1][0] - c[0][0] < .12) break; p = c[0][1]; t = F[j].t; if (p.pic) all.push({ t: Math.abs(t - e.t0 + .5), ...p.pic });
      }
      return all.length ? all.sort((x, y) => x.near - y.near || x.t - y.t).slice(0, 4).map(o => o.d) : null;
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
      const { w, h, mask, lock, cy, D } = this.det, n = w * h, dx = lock?.dx || 0, dy = lock?.dy || 0, [R, Gr, S] = this.color || [.53, .262, 0], U = Math.min(.32, R - Gr), tag = this.tag?.length === n ? this.tag : this.tag = new Uint8Array(n), all = [], out = [], q = [];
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
      const { F } = this, dt = Math.abs(F[i1].t - F[i0].t), m = a.m; const wide = (p, q) => p.r && q.r ? 0 : .15 * m; // 被腿擋住一部分時，露出來的那塊會偏一邊
      let v = (a.y - b.y) / m / dt, u = Math.sign(b.x - a.x) * Math.max(0, Math.abs(b.x - a.x) - wide(a, b)) / m / dt; if (v < 1.8 || v > 11 || Math.abs(u) > 5 || b.m / m > 1.5 || m / b.m > 1.5 || b.d / a.d > 1.7 || a.d / b.d > 1.7) return null;
      const h = (a.f - .11 * m - a.y) / m; if (h > .5 || h < -.35) return null; // 離地面還多高
      const tc = F[i0].t - dir * Math.max(0, h) / v, xc = a.x + u * m * (tc - F[i0].t) * dir, pts = [[i0, a], [i1, b]], v0 = v, u0 = u; if (Math.abs(tc - F[i0].t) > .11) return null;
      for (let j = i1 + dir, i = i1, q = b, skip = 0; F[j] && Math.abs(F[j].t - tc) < .36 && skip < 3; j += dir) {
        const dt = Math.abs(F[j].t - F[i].t); let z = null, e = 1e9;
        for (const c of F[j].c) { const vy = (q.y - c.y) / m, vx = (c.x - q.x) / m, r = Math.hypot(vy - v * dt, Math.max(0, Math.abs(vx - u * dt) - wide(c, q) / m)); if (vy > 0 && r < .5 * v * dt + .1 && r - c.w * .04 < e && c.d / q.d > .5 && c.d / q.d < 2) { e = r - c.w * .04; z = c; } }
        if (!z) { skip++; continue; } v = (q.y - z.y) / m / dt; u = (z.x - q.x) / m / dt; q = z; i = j; skip = 0; pts.push([j, z]);
      }
      const z = pts.at(-1)[1], clear = pts.length > 3 && pts.every(p => p[1].p && (p[1].r || p[1].o)) && (a.f - a.y) / m < .4 && (z.f - z.y) / m > .65 && (z.f - z.y) / m < 1.3 && med(pts.map(p => p[1].d / p[1].m)) > .6 * BALL; return { clear, tc, xc, m, h, v: v0, u: u0 * dir, pts, w: pts.reduce((s, p) => s + p[1].w, 0), rise: (a.y - z.y) / m + Math.max(0, h), bx: a.bx, f: a.f, far: Math.abs(z.x - z.bx) / m };
    }
    // 找 (from, to] 這段時間裡的落地：一段往下、一段往上，在地面的同一點接起來；另一段被身體擋住時，剩下那段要夠清楚
    pivot(from, to) {
      const { F } = this, down = [], up = [], found = []; let hit = false;
      // 運球中的球一格就移動一大段；前後幾格都在原地附近的是膝蓋、手臂或停著的球
      for (let i = 1; i < F.length - 1; i++) for (const c of F[i].c) { if (c.slow != null) continue; const at = d => { let n = 0; for (let j = i + d; F[j] && Math.abs(F[j].t - F[i].t) < .11; j += d) if (F[j].c.some(q => Math.hypot(q.x - c.x, q.y - c.y) < .1 * c.m)) n++; return n; }; c.slow = at(-1) + at(1); if (c.slow > 1) c.w *= .4; }
      for (let i = 0; i < F.length; i++) for (const a of F[i].c) for (const dir of [-1, 1]) for (let j = i + dir, n = 0; F[j] && n < 2 && Math.abs(F[j].t - F[i].t) < .12; j += dir, n++) for (const b of F[j].c) {
        const g = this.leg(i, j, a, b, dir); if (g && g.tc > from - .07 && g.tc <= to + .07) (dir < 0 ? down : up).push(g);
      }
      const near = g => Math.abs(g.xc - g.bx) < 1.1 * g.m, go = (g, k, near = k) => Math.abs(g.u) < k || Math.abs(g.u - Math.max(-6, Math.min(6, this.speed({ x: g.bx, m: g.m }, g.tc)))) < near, take = (t, w, a, b) => {
        const g = a || b, up = Math.max(a?.rise || 0, b?.rise || 0); if (!(t > from && t <= to) || (up < .47 || !this.ball(a, b)) && !this.vee(a, b)) return;
        found.push({ t, up, x: g.xc, f: g.f, m: g.m, s: a && b ? w + 2 - Math.abs(a.xc - b.xc) / a.m * 2 : w, w, two: !!(a && b), vd: a?.v || 0, vu: b?.v || 0 });
      };
      for (const a of down) if (near(a) && go(a, 3)) for (const b of up) {
        if (Math.abs(a.tc - b.tc) > .06 || Math.abs(a.xc - b.xc) > .3 * a.m || Math.min(a.rise, b.rise) < .25) continue; let w = a.w + b.w; if (a.pts[0][1] === b.pts[0][1]) w -= a.pts[0][1].w; else if (a.pts[0][0] >= b.pts[0][0]) continue;
        if (w > 2.5 && Math.max(a.v, b.v) > 2.4) take((a.tc + b.tc) / 2, w, a, b);
      }
      // 只看到一段時要更小心；彈起來越離越遠的是傳球
      for (const g of [...down, ...up]) if (g.w > 2.35 && g.pts.length > 2 && g.rise > .45 && g.v > 3 && g.h < .42 && near(g) && g.far < .75 && (g.clear ? go(g, 4) : go(g, 2.4, 1.5))) take(g.tc, g.w, down.includes(g) ? g : null, down.includes(g) ? null : g);
      // 不同的人可能同時有動作，所以每個地方各自留最清楚的一次
      for (const q of found.sort((a, b) => b.s - a.s)) {
        const l = this.hits.findLastIndex(p => Math.abs(p.t - q.t) < .2 && Math.abs(p.x - q.x) < 1.2 * q.m); if (l >= 0) { if (q.s > this.hits[l].s && q.s > 0) { this.hits[l] = q; hit = true; } continue; }
        this.hits.push(q); hit = true;
      }
      if (hit) this.hits.sort((a, b) => a.t - b.t); return hit;
    }
    // 真的是球：腰部以下至少兩格看得出是球，其中一格靠近地面，而且看得到圓形，大小也要夠。手、膝蓋、鞋子晃動時也會上下跑，但不是圓的。
    // 學到這顆球的顏色以後，被腿擋住一部分、不圓但顏色很像的也算看得出來；一路從腳踝高度到大腿高度都是球的顏色 (clear)，就不必是圓的
    ball(a, b) {
      if (a?.clear || b?.clear) return true; const s = new Set(), all = new Set(); let low = 0, round = 0, big = 0;
      for (const g of [a, b]) for (const [i, c] of g?.pts || []) { const z = (c.f - c.y) / c.m; if (z > .95) continue; all.add(i); if (c.r) round = 1; if (z < .9 && c.d > .5 * BALL * c.m) big = 1; if (c.r || c.o) { s.add(i); if (z < .62) low = 1; } }
      return low && round && big && (s.size > 1 || a && b && all.size > 3 && Math.min(a.rise, b.rise) > .4);
    }
    // 球在身體另一側，只在膝蓋以下露出來：至少五格都是球的顏色，很快落下又很快彈起，中間看得到圓形
    vee(a, b) {
      if (!a || !b || Math.min(a.v, b.v) < 3 || Math.min(a.rise, b.rise) < .3) return false; const c = [...new Set([...a.pts, ...b.pts].map(p => p[1]))];
      return c.length > 4 && c.every(q => q.p && q.l === 3) && c.some(q => q.r) && c.some(q => (q.f - q.y) / q.m < .32) && med(c.map(q => q.d / q.m)) > .6 * BALL;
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
    // 要記下來的運球時間（秒）：只有出手前那段動作的運球。整段都沒有投籃時，當作在練運球，記連續八次以上的
    get times() {
      const h = this.hits; if (this.shots) return h.filter(q => q.own).map(q => q.t);
      const ok = new Set(); for (const q of h) { const run = [q]; for (const p of h) if (p.t > run.at(-1).t && this.pair(run.at(-1), p)) run.push(p); if (run.length > 7) run.forEach(p => ok.add(p)); }
      return h.filter(q => ok.has(q)).map(q => q.t);
    }
    // 出手的人之前在哪裡：從出手往回一格一格跟，最多 max 秒。跟丟就停
    trail(t0, x, y, m, max = 14) {
      const out = []; let t = t0, v = 0, s = null;
      for (let i = this.way.length - 1; i >= 0; i--) {
        const f = this.way[i]; if (f.t > t0 + .05) continue; const dt = Math.max(.03, t - f.t); if (dt > (s ? 3 : .8) || t0 - f.t > max) break; let b = null, d = .3 + Math.max(Math.min(1.2, 3.5 * dt), 1.4 * dt); // 被別人擋住幾秒也接得回來
        for (const q of f.men) {
          const far = s && q.s ? Math.hypot(...s.map((c, i) => c - q.s[i])) : 0; if (far > .3 || dt > .8 && (far > .15 || !q.s)) continue; // far：衣服顏色差多少
          const e = Math.hypot(q.x - x + v * dt * .7, (q.y - y) * .6) / m + Math.max(0, far - .1) * 3, k = q.m / m;
          if (e < d && (out.length && !(s && q.s && far < .1) ? k < 1.5 && k > .67 : k < 2.1 && k > .48)) { d = e; b = q; } // 衣服一樣時，框突然變大變小沒關係
        }
        if (!b) continue; if (out.length) v = .8 * v + .2 * (x - b.x) / dt; ({ x, y } = b); m = !out.length ? b.m : b.m / m < 1.5 && m / b.m < 1.5 ? .85 * m + .15 * b.m : m; t = f.t; if (b.s) s = s ? s.map((c, i) => .95 * c + .05 * b.s[i]) : b.s; out.push({ t, x, y, m, g: b.g, cut: b.cut });
      }
      return out.reverse();
    }
    // 投籃的人起跳前在哪一格的哪裡。出手那一刻手舉高、腳離地，身高和衣服顏色都看不準，所以從起跳前開始跟
    stood(e) {
      const F = this.way.filter(f => f.t <= e.t0 + .04 && f.t > e.t0 - 1.1); let p = null;
      if (e.box) { p = { x: e.box.fx, y: e.box.y1, m: this.scale(e.box, e.t0), t: e.t0 }; for (const f of [...F].reverse()) { if (f.t < e.t0 - .6 && p.s) break; let b = null, d = .3 + 5 * (p.t - f.t); for (const q of f.men) { const r = Math.hypot(q.x - p.x, q.y - p.y) / p.m; if (r < d) { d = r; b = q; } } if (b) p = { x: b.x, y: b.y, m: b.m, s: b.s, t: f.t }; } return p.t < e.t0 - .3 ? p : null; }
      // 只從球的軌跡知道在哪裡投的：那裡剛好只站一個人才算
      for (const f of F.reverse()) { if (f.t > e.t0 - .45) continue; const far = q => q.g ? Math.hypot(q.g[0] - e.pos[0], q.g[1] - e.pos[1]) : 9, c = f.men.filter(q => !q.cut && far(q) < 2.2); if (c.length > 1) return null; if (c.length && far(c[0]) < 1.4) return { ...c[0], t: f.t }; } return null;
    }
    // 跑動圖：這一球出手前跑過的路線，最多往回 30 秒。格式見 run.js。跟丟、腳在畫面外、位置忽然跳很遠的都不畫，不猜
    run(e) {
      if (!e.pos || !this.det.H) return null; const at = this.stood(e); if (!at) return null; const way = this.trail(at.t, at.x, at.y, at.m, 30), P = [[0, ...e.pos]], S = .25; let skip = 0;
      for (let i = 2; i * S <= 30; i++) { // 每 .25 秒一個點。最後半秒已經起跳，用出手的位置代替
        const u = i * S, a = way.filter(q => !q.cut && q.g && Math.abs(e.t0 - q.t - u) < .2).map(q => q.g); if (a.length < 2) continue;
        const x = med(a.map(q => q[0])), y = med(a.map(q => q[1])), [t, X, Y] = P.at(-1), d = Math.hypot(x - X, y - Y); if (u - t > 1.3 && d > 1.5) break; // 不見了一陣子又在別的地方出現：可能是別人，更早的都不畫
        if (Math.abs(x) > 9 || y < -2.5 || y > 14 || d > .8 + 7 * (u - t)) { if (++skip > 5) break; continue; } skip = 0; P.push([u, x, y]); // 人跑不了這麼快：看錯人或抖動
      }
      return P.length > 3 ? Run.pack(P) : null;
    }
    // 腳踩在球場的哪裡（公尺，以籃框為原點）。沒對準球場線時用人和籃框的大小估遠近
    floor(q) {
      const d = this.det; if (d.H) { const p = Vision.project(d.H, q.x, q.y); if (Math.abs(p[0]) < 15 && p[1] > -4 && p[1] < 16) return p; }
      const f = .8 * Math.max(d.w, d.h), u = d.R / .45; return [(q.x - d.w / 2) / q.m - (d.cx - d.w / 2) / u, f / u - f / q.m];
    }
    // 動作真正開始的時間：撿到球走回（或運回）投籃的位置不算，從走到定位、準備要做動作開始。
    // 走路是一路穩定往同一個方向移動；後撤步、切入只有一小段很快的移動
    start(way, t0) {
      // 每 .1 秒站在哪裡，由近到遠。null：腳在畫面外，undefined：被別人擋住
      const P = Array.from({ length: Math.ceil((t0 - way[0].t) / .1) + 1 }, (_, i) => {
        const a = way.filter(q => Math.abs(q.t - t0 + i * .1) < .21), g = a.filter(q => !q.cut).map(q => this.floor(q));
        return g.length > 1 ? [0, 1].map(k => med(g.map(q => q[k]))) : a.length > 1 ? null : undefined;
      });
      for (let i = 1; i < P.length; i++) { // 被擋住的那一小段，用前後的位置補起來
        if (P[i] !== undefined || !P[i - 1]) continue; let j = i; while (j < P.length && P[j] === undefined) j++; if (!P[j] || j - i > 24) continue;
        for (let k = i, a = P[i - 1], b = P[j]; k < j; k++) P[k] = [0, 1].map(q => a[q] + (b[q] - a[q]) * (k - i + 1) / (j - i + 1));
      }
      const walk = (i, k, each) => { // 從 i 往回分三段，每段 k 格
        const p = [0, 1, 2, 3].map(j => P[i + j * k]); if (p.some(q => !q)) return false; const dx = p[0][0] - p[3][0], dy = p[0][1] - p[3][1], L = Math.hypot(dx, dy) || 1, out = Math.hypot(...p[0]) - Math.hypot(...p[3]), v = L / k / .3;
        if ([0, 1, 2].some(j => ((p[j][0] - p[j + 1][0]) * dx + (p[j][1] - p[j + 1][1]) * dy) / L < each * k * .1) || [0, 1, 2].reduce((s, j) => s + Math.hypot(p[j][0] - p[j + 1][0], p[j][1] - p[j + 1][1]), 0) > 1.25 * L) return false; // 要走得直：走過去再轉身切入的，切入那段不是走路
        return out > .55 * L && v > (k < 6 ? 1.2 : .65) || k > 5 && out > -.5 * L && v > .7 && v < 1.6;
      };
      for (let i = 7; i < P.length; i++) { // 一路移動到出手的是切入，不是走回定位
        const k = [4, 7].find((k, j) => walk(i, k, j ? .4 : .6)); if (!k) continue; const a = P[i + 3 * k], b = P[i], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
        for (let n = 0; n < 5 && i > 1 && P[i - 2] && ((P[i - 2][0] - P[i][0]) * dx + (P[i - 2][1] - P[i][1]) * dy) / L > .1; n++) i--; // 最後慢下來的那幾步也算走路
        for (let n = 0; i > 1 && !P[i - 1] && n < 6; n++) i--; // 走到一半被別人擋住：再多走一點
        return t0 - i * .1;
      }
      return way[0].t - 2.5; // 更早的畫面跟丟了
    }
    // 這一下是在他腳邊拍的，不是旁邊的人：落地的地方要跟他站的地方差不多遠近，旁邊也沒有別人近得多。dt 是和這個位置差多久
    mine(q, p, dt) {
      const far = o => Math.hypot(q.x - o.x, 1.5 * (q.f - o.y)) / o.m, d = far(p); if (dt < .3 && Math.abs(q.f - p.y) > .6 * p.m) return false; if (d < .5) return true;
      const f = this.way.reduce((o, f) => Math.abs(f.t - q.t) < Math.abs(o.t - q.t) ? f : o); if (Math.abs(f.t - q.t) > .1) return true;
      return !f.men.some(o => Math.hypot(o.x - p.x, o.y - p.y) > .5 * p.m && far(o) < d - .4);
    }
    // 出手前這個人從開始做動作到出手運了幾次。中間停太久，前面的就不是同一個動作
    // seen 是最後看到這個人的時間（出手時可能已經退到畫面邊緣外）
    before(t0, box, m, seen = t0, sure = false) {
      const way = box && this.trail(seen, box.fx, box.y1, m), last = Math.max(-9, ...this.ends.filter(t => t < t0 - .5)), from = Math.max(last + .4, way?.length > 4 ? this.start(way, t0) : t0 - 8), run = [];
      const at = t => way.reduce((o, q) => Math.abs(q.t - t) < Math.abs(o.t - t) ? q : o), h = this.hits.filter(q => q.t > from && q.t < t0 - .35).reverse(); // 最後一次落地到出手，球要先回到手上再舉起來
      for (const q of h) {
        const gap = (run[0]?.t ?? t0) - q.t; if (gap > (run.length ? 1.7 : 2.3)) break; let near;
        if (way?.length > 4) { const p = at(q.t), k = q.m / p.m, dt = Math.abs(p.t - q.t); near = dt < 2.5 && Math.abs(q.x - p.x) < (1 + (dt > .5 ? dt : 0)) * p.m && k < 1.9 && k > .55 && this.mine(q, p, dt); }
        else { const k = m ? q.m / m : 1; near = k < 1.5 && k > .65 && (!box || Math.abs(q.x - box.fx) / q.m < 1.3 + 3 * (t0 - q.t)); }
        if (sure && !(way?.length > 4 && Math.abs(at(q.t).t - q.t) < .3)) near = false; // 不知道是誰投的時候更要小心：運球那一刻要真的看到這個人在旁邊
        if (!near) continue;
        if (run[0]?.t - q.t < .26) { if (q.s > run[0].s) run[0] = q; } else run.unshift(q); // 同一個人不可能運這麼快，是同一次落地
      }
      return { run, from, lost: !(way?.length > 4) && this.way.some(f => f.t > t0 - 2.5 && f.t < t0 && f.men.length > 1) }; // lost：跟不到這個人，旁邊又有別人，分不出是誰在運球
    }

    // 判斷這次出手的動作。place：這個鏡頭位置測得到站位
    shot(e, place) {
      const { det } = this, out = { n: null, w: null, run: [] }; this.shots++; this.ends.push(Math.min(e.t, e.t0 + 1.6)); // 球還在飛的時候手上沒有球，上一球到框之後才可能運下一球
      const done = o => { if (!o) return; o.run.forEach(q => q.own = true); out.n = o.run.length; out.run = o.run.map(q => q.t); out.from = o.from; };
      if (!e.box) { // 不確定是誰投的：那時場上的人裡，剛運完球的那一個。都沒有運球就不說
        const all = [0, .4, .8, 1.2, 1.6].flatMap(d => { const f = this.way.findLast(q => q.t <= e.t0 - d); return f && f.t > e.t0 - d - .2 ? f.men.map(p => this.before(e.t0, { fx: p.x, y1: p.y }, p.m, f.t, true)) : []; }).filter(o => o.run.length);
        done(all.sort((a, b) => b.run.at(-1).t - a.run.at(-1).t || b.run.length - a.run.length)[0]); return out;
      }
      const h0 = e.box.y1 - e.box.y0, tr = []; let x = e.box.fx, y = e.box.y1;
      for (const f of [...det.people].reverse()) {
        if (f.t > e.t0 + .05) continue; if (f.t < e.t0 - 2.4) break; let b = null, d = h0 * .35;
        for (const p of f.p) { const q = Math.hypot(p.fx - x, (p.y1 - y) * 1.5); if (q < d) { d = q; b = p; } }
        if (b) { x = b.fx; y = b.y1; tr.push([f.t, x, y]); }
      }
      const o = this.before(e.t0, e.box, this.scale({ fx: e.box.fx, y0: e.box.y0, y1: e.box.y1 }, e.t0)); if (!o.lost) done(o); const { run } = out;
      if (!place || !det.H || tr.length < 8) return out;
      const at = (a, b) => { const v = tr.filter(q => q[0] >= e.t0 + a && q[0] <= e.t0 + b); return v.length > 1 ? Vision.project(det.H, med(v.map(q => q[1])), med(v.map(q => q[2]))) : null; };
      const far = (p, q) => p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : null, Z = at(-2.3, -1.9), A = at(-1.5, -1.2), B = at(-1.25, -1.05), C = at(-1, -.8), D = at(-.6, -.42) || at(-.42, -.25); // 出手前 .35 秒左右就起跳，腳離地後看起來會變遠，所以只看起跳前
      const late = far(C, D) == null ? 0 : far(C, D) / .39, moved = Math.max(far(A, D) || 0, far(B, D) || 0), last = run.length ? e.t0 - run.at(-1) : 9;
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
