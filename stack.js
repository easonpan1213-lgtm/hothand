// 全部進球疊在同一個畫面：每一球都從出手那一刻對齊，同時飛向籃框
const Stack = (() => {
  const MOST = 40, CELL = 112, COLS = 8, LEAD = .7, HOLD = 1.6, canvas = (w, h) => { const v = document.createElement('canvas'); v.width = Math.max(1, Math.round(w)); v.height = Math.max(1, Math.round(h)); return v.getContext('2d', { willReadFrequently: true }); };
  // 能疊的球：有進、有軌跡、鏡頭沒有轉走。太多球就平均挑
  function pick(s, want = q => q.m) { if (!s.view) return []; const a = s.shots.filter(q => q.m && want(q) && q.l?.length >= 18 && Math.hypot(...(q.o || [0, 0])) < .25); return a.length <= MOST ? a : Array.from({ length: MOST }, (_, i) => a[Math.floor(i * a.length / MOST)]); }
  const rest = () => new Promise(r => setTimeout(r));

  // 兩格畫面差幾個像素：先用小圖粗找，再用原尺寸細找。手持或被碰到的鏡頭也疊得準
  const gray = (g, w, h) => { const c = canvas(w, h); c.drawImage(g.canvas, 0, 0, w, h); const d = c.getImageData(0, 0, w, h).data, o = new Uint8Array(w * h); for (let i = 0; i < o.length; i++) o[i] = (d[i * 4] + 2 * d[i * 4 + 1] + d[i * 4 + 2]) >> 2; c.canvas.width = 0; return o; };
  const view = (g, W, H) => { const w = Math.floor(W / 4), h = Math.floor(H / 4); return { w, h, s: gray(g, w, h), f: gray(g, W, H) }; };
  function align(a, b, W, x0, y0) {
    const best = (p, q, w, cx, cy, r, st) => { const h = p.length / w; let B = [1e18, cx, cy]; for (let dy = cy - r; dy <= cy + r; dy++) for (let dx = cx - r; dx <= cx + r; dx++) { let e = 0, n = 0; for (let y = Math.max(0, -dy) + 1; y < Math.min(h, h - dy); y += st) for (let x = Math.max(0, -dx) + 1; x < Math.min(w, w - dx); x += st) { e += Math.min(40, Math.abs(p[(y + dy) * w + x + dx] - q[y * w + x])); n++; } e /= n || 1; if (e < B[0]) B = [e, dx, dy]; } return B; };
    const [, u, v] = best(a.s, b.s, a.w, Math.round(x0 / 4), Math.round(y0 / 4), 6, 2), [, x, y] = best(a.f, b.f, W, u * 4, v * 4, 4, 5); return [x, y];
  }

  // 沒有人出手時的底圖：不同時間的幾格對齊後取中間值，走動的人和球就會消失。沒東西動過的地方用其中一格的原圖，比較清楚
  async function plate(sink, a, total, W, H, stop) {
    const n = 7, P = [], G = []; let ref = null;
    for (let i = 0; i < n; i++) {
      if (stop()) throw new Error('stop'); const q = a[Math.floor(i * a.length / n)], j = i - Math.ceil(a.indexOf(q) * n / a.length), o = q.o || [0, 0], f = await sink.getSample(Math.max(0, Math.min(total - .1, q.t + [-1, 2.4, -1.8, 3.2, -2.6, 4, -3.4][Math.max(0, j) % 7]))); if (!f) continue;
      const c = canvas(W, H); try { f.draw(c, 0, 0, W, H); const v = view(c, W, H); let dx = o[0] * W, dy = o[1] * H; if (ref) [dx, dy] = align(v, ref.v, W, dx - ref.x, dy - ref.y).map((k, z) => k + [ref.x, ref.y][z]); else ref = { v, x: Math.round(dx), y: Math.round(dy) }; if (P.length === 0) { dx = ref.x; dy = ref.y; } f.draw(c, -dx, -dy, W, H); } finally { f.close(); } P.push(c.getImageData(0, 0, W, H).data); G.push(c); await rest();
    }
    if (!P.length) throw new Error('decode'); const g = canvas(W, H), out = g.createImageData(W, H), d = out.data, v = new Uint8Array(P.length), m = P.length >> 1;
    for (let i = 0; i < d.length; i++) { if ((i & 3) === 3) { d[i] = 255; continue; } for (let j = 0; j < P.length; j++) { const x = P[j][i]; let k = j; while (k && v[k - 1] > x) { v[k] = v[k - 1]; k--; } v[k] = x; } d[i] = v[m]; if (i % 2e6 < 1) await rest(); }
    g.putImageData(out, 0, 0); const w = Math.ceil(W / 12), h = Math.ceil(H / 12), small = c => { const o = canvas(W / 4, H / 4), z = canvas(w, h); o.imageSmoothingQuality = z.imageSmoothingQuality = 'high'; o.drawImage(c.canvas, 0, 0, o.canvas.width, o.canvas.height); z.drawImage(o.canvas, 0, 0, w, h); return z.getImageData(0, 0, w, h).data; }, mid = small(g), L = G.map(small);
    const off = L.map(l => { let e = 0; for (let i = 0; i < l.length; i++) e += Math.min(30, Math.abs(l[i] - mid[i])); return e; }), pick = off.indexOf(Math.min(...off)), l = L[pick], mk = canvas(w, h), md = mk.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let e = 0; for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const p = (Math.max(0, Math.min(h - 1, y + b)) * w + Math.max(0, Math.min(w - 1, x + c))) * 4; e = Math.max(e, Math.abs(l[p] - mid[p]) + Math.abs(l[p + 1] - mid[p + 1]) + Math.abs(l[p + 2] - mid[p + 2])); } md.data[(y * w + x) * 4 + 3] = 255 * Math.max(0, Math.min(1, (75 - e) / 30)); }
    mk.putImageData(md, 0, 0); const t = canvas(W, H); t.imageSmoothingQuality = 'high'; t.drawImage(mk.canvas, 0, 0, W, H); t.globalCompositeOperation = 'source-in'; t.drawImage(G[pick].canvas, 0, 0); g.drawImage(t.canvas, 0, 0); for (const c of [...G, t]) c.canvas.width = 0; return { g, v: view(g, W, H) };
  }

  // 出手的人：和底圖不一樣、又在球下面的那一塊。找不到像人的就不放
  function person(img, back, x, y, R, W, H) {
    const k = 4, w = Math.floor(W / k), h = Math.floor(H / k), A = canvas(w, h), B = canvas(w, h); A.drawImage(img, 0, 0, w, h); B.drawImage(back, 0, 0, w, h); const a = A.getImageData(0, 0, w, h).data, b = B.getImageData(0, 0, w, h).data; let m = new Uint8Array(w * h);
    for (let i = 0; i < m.length; i++) m[i] = Math.abs(a[i * 4] - b[i * 4]) + Math.abs(a[i * 4 + 1] - b[i * 4 + 1]) + Math.abs(a[i * 4 + 2] - b[i * 4 + 2]) > 66;
    const morph = (s, on) => { const o = new Uint8Array(s.length); for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const p = j * w + i, n = s[p] + s[p - 1] + s[p + 1] + s[p - w] + s[p + w]; o[p] = on ? n > 0 : n === 5; } return o; };
    { const o = new Uint8Array(m.length); for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const p = j * w + i; let n = 0; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) n += m[p + v * w + u]; o[p] = n > 4; } m = morph(morph(morph(o, 1), 1), 0); } // 先去雜點再補洞
    const seen = new Uint8Array(m.length), r = R / k, bx = x / k, by = y / k; let best = null;
    for (let s = 0; s < m.length; s++) { if (!m[s] || seen[s]) continue; const q = [s]; seen[s] = 1; let x0 = w, x1 = 0, y0 = h, y1 = 0, near = 1e9; for (let i = 0; i < q.length; i++) { const p = q[i], px = p % w, py = (p - px) / w; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); near = Math.min(near, Math.hypot(px - bx, py - by)); for (const z of [p - 1, p + 1, p - w, p + w]) if (z >= 0 && z < m.length && m[z] && !seen[z]) { seen[z] = 1; q.push(z); } }
      const T = y1 - y0, L = x1 - x0; if (T > 2.2 * r && T < 16 * r && L < T * 1.1 && y1 > by + 2 * r && near < 5 * r && Math.abs((x0 + x1) / 2 - bx) < 5 * r && (!best || near < best.near)) best = { q, x0, x1, y0, y1, near }; }
    if (!best) return null; const e = 2, X0 = Math.max(0, best.x0 - e), Y0 = Math.max(0, best.y0 - e), bw = Math.min(w, best.x1 + e + 1) - X0, bh = Math.min(h, best.y1 + e + 1) - Y0, M = canvas(bw, bh), md = M.createImageData(bw, bh); for (const p of best.q) md.data[((Math.floor(p / w) - Y0) * bw + p % w - X0) * 4 + 3] = 255; M.putImageData(md, 0, 0);
    const o = canvas(bw * k, bh * k); o.imageSmoothingQuality = 'high'; o.drawImage(M.canvas, 0, 0, bw * k, bh * k); o.globalCompositeOperation = 'source-in'; o.drawImage(img, -X0 * k, -Y0 * k, W, H); o.globalCompositeOperation = 'destination-out'; o.beginPath(); o.arc(x - X0 * k, y - Y0 * k, R * .8, 0, 7); o.fill(); // 手上的球拿掉，球只有飛出去的那一顆
    return { v: o.canvas, x: X0 * k, y: Y0 * k, w: bw * k, h: bh * k };
  }

  // o：{ want, line, slow, fx, tall, on, stop }
  async function make(blob, s, { want, line, slow, fx, tall, on = () => {}, stop = () => false }) {
    const M = await Film.load(), input = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS }); let out = null;
    try {
      const vt = await input.getPrimaryVideoTrack(); if (!vt || !await vt.canDecode()) throw new Error('decode'); const total = await vt.computeDuration(), list = pick(s, want); if (list.length < 2) throw new Error('empty');
      const w0 = await vt.getDisplayWidth(), h0 = await vt.getDisplayHeight(), asp = w0 / h0, k = Math.min(1, 1280 / Math.max(w0, h0)), W = Math.round(w0 * k / 2) * 2, H = Math.round(h0 * k / 2) * 2, R = s.view.r * W, rx = s.view.cx * W, ry = s.view.cy * H, sink = new M.VideoSampleSink(vt);
      const { g: back, v: bv } = await plate(sink, list, total, W, H, stop); on(.12); const cur = canvas(W, H), S = [];
      for (const [n, q] of list.entries()) {
        const l = Film.arc(q.l), ox = (q.o?.[0] || 0) * W, oy = (q.o?.[1] || 0) * H; let sx = ox, sy = oy; const t0 = l[0] / 100, t1 = l.at(-3) / 100, th = Film.hit(q) - q.t, box = canvas(CELL * COLS, CELL * Math.ceil((t1 - t0) * 31 / COLS + 1)), F = []; let who = null, last = -1;
        const pos = t => { let i = 3; while (i < l.length - 3 && l[i] < t * 100) i += 3; const f = Math.max(0, Math.min(1, (t * 100 - l[i - 3]) / (l[i] - l[i - 3] || 1))); return [1, 2].map(j => l[i - 3 + j] + (l[i + j] - l[i - 3 + j]) * f); }, size = t => R * (.42 + .5 * Math.max(0, 1 - (t - t0) / Math.max(.3, th - t0)));
        for await (const f of sink.samples(Math.max(0, q.t + t0), Math.min(total, q.t + t1 + .04))) {
          try {
            if (stop()) throw new Error('stop'); const t = f.timestamp - q.t; if (t - last < .028 && last >= 0 || F.length >= box.canvas.height / CELL * COLS) continue; last = t; const [px, py] = pos(t), z = size(t); if (!who) { f.draw(cur, 0, 0, W, H); [sx, sy] = align(view(cur, W, H), bv, W, ox, oy); } const x = rx + ox - sx + px * R / 100, y = ry + oy - sy + py * R / 100; f.draw(cur, -sx, -sy, W, H); // 每一球都對齊到同一張底圖
            if (!who) who = person(cur.canvas, back.canvas, x, y, R, W, H) || {};
            const c = canvas(CELL, CELL), b = canvas(CELL, CELL); for (const [g, v] of [[c, cur], [b, back]]) g.drawImage(v.canvas, x - z, y - z, 2 * z, 2 * z, 0, 0, CELL, CELL); const d = c.getImageData(0, 0, CELL, CELL), e = b.getImageData(0, 0, CELL, CELL).data;
            for (let i = 0, p = 0; i < e.length; i += 4, p++) { const gx = x - z + (p % CELL) * 2 * z / CELL + sx, gy = y - z + Math.floor(p / CELL) * 2 * z / CELL + sy, far = gx < 4 || gy < 4 || gx > W - 4 || gy > H - 4 ? 1 : Math.hypot(p % CELL - CELL / 2 + .5, Math.floor(p / CELL) - CELL / 2 + .5) / (CELL / 2), v = Math.max(Math.abs(d.data[i] - e[i]), Math.abs(d.data[i + 1] - e[i + 1]), Math.abs(d.data[i + 2] - e[i + 2])); d.data[i + 3] = 255 * Math.max(0, Math.min(1, (v - 16) / 26)) * Math.max(0, Math.min(1, (1 - far) / .2)); }
            box.putImageData(d, F.length % COLS * CELL, Math.floor(F.length / COLS) * CELL); F.push([t, z]);
          } finally { f.close(); }
        }
        S.push({ q, l, F, pos, box: box.canvas, who: who?.v ? who : null, t0, t1, th, dx: ox - sx, dy: oy - sy, flat: { ...q, t: 0, o: [(ox - sx) / W, (oy - sy) / H], l } }); on(.12 + .6 * (n + 1) / list.length); await rest();
      }
      S.sort((a, b) => (a.who ? a.who.y + a.who.h : 0) - (b.who ? b.who.y + b.who.h : 0)); // 遠的先畫，近的蓋在上面
      const xs = S.flatMap(o => [o.pos(o.t0)[0] * R / 100 + rx, ...(o.who ? [o.who.x, o.who.x + o.who.w] : [])]).concat(rx - R, rx + R).map(v => v / W), v = tall ? Film.tallView(asp, Math.min(...xs) - .02, Math.max(...xs) + .02) : { w: 1, FW: W, FH: H, y: 0 }, OW = tall ? Film.TALL[0] : W, OH = tall ? Film.TALL[1] : H;
      const mid = Math.max(v.w / 2, Math.min(1 - v.w / 2, (Math.min(...xs) + Math.max(...xs)) / 2)), x0 = tall ? OW / 2 - mid * v.FW : 0, y0 = v.y, z = v.FW / W, seen = [Math.max(0, x0), Math.max(0, y0), Math.min(OW, v.FW), Math.min(OH, v.FH)];
      out = await Film.writer(M, OW, OH, 8e6, null); const { c } = out, rate = slow ? .5 : 1, stopAt = Math.max(...S.map(o => Math.max(o.t1, fx ? o.th + Fx.LIFE * rate : 0))), dur = LEAD + stopAt / rate + HOLD, N = Math.round(dur * 30), bg = canvas(OW, OH); if (v.band) Film.blur(bg, back.canvas, W, H); bg.drawImage(back.canvas, x0, y0, v.FW, v.FH);
      for (let i = 0; i < N; i++) {
        if (stop()) throw new Error('stop'); const u = i / 30, t = (u - LEAD) * rate, show = Math.min(1, u / (LEAD * .8)); c.globalAlpha = 1; c.drawImage(bg.canvas, 0, 0); c.fillStyle = `rgba(0,0,0,${.22 * show})`; c.fillRect(...seen);
        c.save(); c.beginPath(); c.rect(...seen); c.clip();
        for (const o of S) if (o.who) { c.globalAlpha = .92 * show; c.drawImage(o.who.v, x0 + o.who.x * z, y0 + o.who.y * z, o.who.w * z, o.who.h * z); }
        if (line) { const e = tall ? 1.5 : W / 900; for (const o of S) if (t >= o.t0) { c.globalAlpha = .85; c.save(); c.scale(e, e); drawTrail(c, Film.trail({ ...s.view }, o.flat, t, x0 / e, y0 / e, v.FW / e, v.FH / e), 2.6); c.restore(); } }
        for (const o of S) { const e = t < o.t0 ? t > -.02 ? 0 : -1 : t <= o.t1 + .12 ? o.F.findLastIndex(f => f[0] <= t + .017) : -1; if (e < 0 || !o.F[e]) continue; const [px, py] = o.pos(t), r = o.F[e][1] * z; c.globalAlpha = Math.max(0, Math.min(1, (o.t1 + .12 - t) / .12)); c.drawImage(o.box, e % COLS * CELL, Math.floor(e / COLS) * CELL, CELL, CELL, x0 + (rx + o.dx + px * R / 100) * z - r, y0 + (ry + o.dy + py * R / 100) * z - r, 2 * r, 2 * r); }
        c.restore(); c.globalAlpha = 1; if (fx) { let n = 0; for (const o of [...S].sort((a, b) => b.th - a.th)) { const a = (t - o.th) / rate; if (a >= 0 && a <= Fx.LIFE && n++ < 3) Fx.draw(fx, c, x0 + rx * z, y0 + ry * z, R * z, a, Math.round(o.q.t * 10), seen); } }
        await out.add(u, 1 / 30); on(.72 + .28 * i / N);
      }
      const o = await out.done(); on(1); return o;
    } catch (e) { await out?.cancel(); throw e; }
    finally { input.dispose?.(); }
  }
  return { pick, make, MOST };
})();
