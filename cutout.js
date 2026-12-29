// 去背：U²-Net 小模型（xuebinqin/U-2-Net，Apache 2.0），整個在使用者的裝置上算，照片不會傳出去。
// 背景和頁面共用這個檔案：先在背景算，不行才在頁面上算。
const Cutout = (() => {
  const page = !!self.document, N = 320; let net = null, loading = null, far = null, seq = 0; const asks = new Map();
  const script = src => page ? new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); }) : importScripts(src);
  async function here() {
    if (!self.tf) await script(self.claude ? 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js' : 'tf.min.js');
    await tf.ready(); if (!page && tf.getBackend() !== 'webgl') throw Error('no webgl');
    const r = await fetch('cutout.bin'); if (!r.ok) throw Error('cutout.bin'); const b = await r.arrayBuffer(), n = new DataView(b).getUint32(0, true), ops = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), h = new Uint16Array(b, 4 + n), f = new Float32Array(h.length);
    for (let i = 0; i < h.length; i++) { const v = h[i], e = v >> 10 & 31, m = v & 1023; f[i] = (v & 32768 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); }
    let at = 0; const take = s => { const k = s.reduce((a, c) => a * c, 1), t = tf.tensor(f.subarray(at, at + k), s); at += k; return t; };
    for (const o of ops) if (o[0] === 'c') o.push(take(o[2]), take([o[2][3]]));
    net = ops;
  }
  async function run(im) {
    const out = tf.tidy(() => {
      const p = tf.browser.fromPixels(im).toFloat(), x = p.div(p.max().maximum(1)).sub([.485, .456, .406]).div([.229, .224, .225]).expandDims(0), T = [x], last = new Map();
      net.forEach((o, i) => { for (const k of o[0] === 'j' ? o[1] : o[0] === 'a' ? [o[1], o[2]] : [o[1]]) last.set(k, i); });
      net.forEach((o, i) => {
        const a = T[o[1]]; let r;
        if (o[0] === 'c') r = tf.conv2d(a, o[4], 1, 'same', 'NHWC', o[3]).add(o[5]); else if (o[0] === 'r') r = a.relu(); else if (o[0] === 'm') r = tf.maxPool(a, 2, 2, 'same');
        else if (o[0] === 'z') r = tf.image.resizeBilinear(a, [o[2], o[2]], false, true); else if (o[0] === 'j') r = tf.concat(o[1].map(k => T[k]), 3); else if (o[0] === 'a') r = a.add(T[o[2]]); else r = a.sigmoid();
        T.push(r); for (const [k, j] of last) if (j === i && k !== i + 1) { T[k].dispose(); last.delete(k); } // 用完就放掉，手機記憶體不多
      });
      const y = T.at(-1), lo = y.min(), hi = y.max(); return y.sub(lo).div(hi.sub(lo).maximum(1e-6)).squeeze();
    });
    const d = await out.data(); out.dispose(); return d;
  }
  const away = () => new Promise((ok, no) => {
    if (!self.Worker || !self.OffscreenCanvas || self.claude) return no(Error('no worker')); const w = new Worker(document.querySelector('script[src*="cutout.js"]').src, { name: 'cutout' });
    const bad = e => { e?.preventDefault?.(); w.terminate(); far = null; loading = null; for (const q of asks.values()) q[1](Error('cutout worker')); asks.clear(); no(e); };
    w.onerror = bad; w.onmessage = ({ data: d }) => { if (d.up) { far = w; return ok(); } if (d.bad) return bad(); const q = asks.get(d.id); asks.delete(d.id); d.p ? q?.[0](d.p) : q?.[1](Error(d.e)); };
  });
  const load = () => loading ||= away().catch(here).catch(e => { loading = null; throw e; });
  // im：320×320 的 ImageData，回傳每個點是不是主角（0 到 1）
  const once = im => far ? new Promise((ok, no) => { const id = ++seq; asks.set(id, [ok, no]); far.postMessage({ id, im }); }) : run(im);
  const ask = async im => { await load(); try { return await once(im); } catch (e) { console.warn('cutout', e); if (net) throw e; await (loading = here()); return run(im); } };
  const free = () => { if (far) { far.terminate(); far = null; loading = null; } else if (net) { for (const o of net) if (o[0] === 'c') { o[4].dispose(); o[5].dispose(); } net = loading = null; } };
  if (!page) { here().then(() => self.postMessage({ up: 1 }), () => self.postMessage({ bad: 1 })); self.onmessage = ({ data: d }) => run(d.im).then(p => self.postMessage({ id: d.id, p }), e => self.postMessage({ id: d.id, e: String(e) })); return {}; }

  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) }), ctx = c => c.getContext('2d', { willReadFrequently: true });
  const small = (src, x, y, w, h) => { const c = canvas(N, N), g = ctx(c); g.imageSmoothingQuality = 'high'; g.drawImage(src, x, y, w, h, 0, 0, N, N); return g.getImageData(0, 0, N, N); };
  // 連在一起的區塊；留最大的那塊，加上形狀圓圓的球
  function main(p, ax, ay) {
    const id = new Int32Array(N * N), B = [], q = new Int32Array(N * N);
    for (let s = 0; s < N * N; s++) {
      if (id[s] || p[s] < .5) continue; const b = { i: B.length + 1, n: 0, x0: N, x1: 0, y0: N, y1: 0 }; let h = 0, t = 0; q[t++] = s; id[s] = b.i;
      while (h < t) { const k = q[h++], x = k % N, y = k / N | 0; b.n++; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y; for (const [c, ok] of [[k - 1, x > 0], [k + 1, x < N - 1], [k - N, y > 0], [k + N, y < N - 1]]) if (ok && !id[c] && p[c] >= .5) { id[c] = b.i; q[t++] = c; } }
      B.push(b);
    }
    if (!B.length) return null; const top = B.reduce((a, b) => b.n > a.n ? b : a); if (top.n < N * N * .012) return null;
    const keep = B.filter(b => { if (b === top) return true; const w = (b.x1 - b.x0 + 1) * ax, h = (b.y1 - b.y0 + 1) * ay, f = b.n / ((b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1)); return b.n > top.n * .008 && b.n < top.n * .4 && w / h > .72 && w / h < 1.39 && f > .68 && f < .88; });
    const on = new Set(keep.map(b => b.i)), out = new Float32Array(N * N);
    // 邊緣半透明的點跟著最近的區塊走：往外多留 5 點
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = y * N + x; if (p[k] < .02) continue; if (id[k]) { if (on.has(id[k])) out[k] = p[k]; continue; } let hit = false; for (let d = 1; d < 6 && !hit; d++) for (const [u, v] of [[x - d, y], [x + d, y], [x, y - d], [x, y + d], [x - d, y - d], [x + d, y + d], [x + d, y - d], [x - d, y + d]]) if (u >= 0 && v >= 0 && u < N && v < N && on.has(id[v * N + u])) { hit = true; break; } if (hit) out[k] = p[k]; }
    return { p: out, x0: Math.min(...keep.map(b => b.x0)), x1: Math.max(...keep.map(b => b.x1)) + 1, y0: Math.min(...keep.map(b => b.y0)), y1: Math.max(...keep.map(b => b.y1)) + 1 };
  }
  const box = (a, w, h, r) => { // 平均模糊
    const t = new Float32Array(w * h), o = new Float32Array(w * h);
    for (let y = 0; y < h; y++) { let s = 0, n = 0; for (let x = -r; x < w; x++) { if (x + r < w) { s += a[y * w + x + r]; n++; } if (x - r > 0) { s -= a[y * w + x - r - 1]; n--; } if (x >= 0) t[y * w + x] = s / n; } }
    for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = -r; y < h; y++) { if (y + r < h) { s += t[(y + r) * w + x]; n++; } if (y - r > 0) { s -= t[(y - r - 1) * w + x]; n--; } if (y >= 0) o[y * w + x] = s / n; } }
    return o;
  };
  // 照著原圖的邊緣把遮罩修細（guided filter）
  function refine(px, m, w, h) {
    const r = Math.max(2, Math.round(Math.max(w, h) / 160)), I = new Float32Array(w * h), Ip = new Float32Array(w * h), II = new Float32Array(w * h);
    for (let i = 0; i < I.length; i++) { const g = (px[i * 4] * .3 + px[i * 4 + 1] * .59 + px[i * 4 + 2] * .11) / 255; I[i] = g; Ip[i] = g * m[i]; II[i] = g * g; }
    const mi = box(I, w, h, r), mp = box(m, w, h, r), ip = box(Ip, w, h, r), ii = box(II, w, h, r), a = new Float32Array(w * h), b = new Float32Array(w * h);
    for (let i = 0; i < a.length; i++) { a[i] = (ip[i] - mi[i] * mp[i]) / (ii[i] - mi[i] * mi[i] + 4e-4); b[i] = mp[i] - a[i] * mi[i]; }
    const ma = box(a, w, h, r), mb = box(b, w, h, r), o = new Uint8ClampedArray(w * h); for (let i = 0; i < o.length; i++) { const v = Math.max(0, Math.min(1, ((ma[i] * I[i] + mb[i]) * .6 + m[i] * .4 - .22) / .6)); o[i] = v * v * (3 - 2 * v) * 255; }
    return o;
  }
  // 回傳 { color, mask }：同大小的兩張 canvas，mask 用透明度存
  async function cut(img) {
    const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height, z = Math.min(1, 1800 / Math.max(W, H)), src = canvas(W * z, H * z), g = ctx(src); g.drawImage(img, 0, 0, src.width, src.height);
    const w = src.width, h = src.height, all = g.getImageData(0, 0, w, h).data; let clear = 0; for (let i = 3; i < all.length; i += 4) if (all[i] < 128) clear++;
    const done = (x, y, cw, ch, f) => {
      const k = Math.min(1, 1000 / ch, 900 / cw), color = canvas(cw * k, ch * k), c = ctx(color); c.imageSmoothingQuality = 'high'; c.drawImage(src, x, y, cw, ch, 0, 0, color.width, color.height);
      const mask = canvas(color.width, color.height), mc = ctx(mask), d = f(c.getImageData(0, 0, color.width, color.height).data, color.width, color.height), o = mc.createImageData(color.width, color.height); for (let i = 0; i < d.length; i++) o.data[i * 4 + 3] = d[i]; mc.putImageData(o, 0, 0);
      return { color, mask, foot: y + ch < h - h * .015 }; // foot：腳有拍到，下面不用淡出
    };
    if (clear > w * h * .05) { // 已經去好背的圖（例如 iPhone 長按拷貝的主體）直接用
      let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (all[(y * w + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 <= x0) return null; return done(x0, y0, x1 - x0 + 1, y1 - y0 + 1, px => { const o = new Uint8ClampedArray(px.length / 4); for (let i = 0; i < o.length; i++) o[i] = px[i * 4 + 3]; return o; });
    }
    const a = main(await ask(small(src, 0, 0, w, h)), w / N, h / N); if (!a) return null;
    // 第二次只看人的那一塊，細節會清楚很多
    const pad = .07 * Math.max((a.x1 - a.x0) * w, (a.y1 - a.y0) * h) / N, x = Math.max(0, a.x0 / N * w - pad), y = Math.max(0, a.y0 / N * h - pad), cw = Math.min(w, a.x1 / N * w + pad) - x, ch = Math.min(h, a.y1 / N * h + pad) - y;
    const fine = await ask(small(src, x, y, cw, ch)), mix = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = Math.min(N - 1, (x + (i + .5) / N * cw) / w * N | 0), v = Math.min(N - 1, (y + (j + .5) / N * ch) / h * N | 0); let c = 0; for (let q = Math.max(0, v - 3); q <= Math.min(N - 1, v + 3); q++) for (let r = Math.max(0, u - 3); r <= Math.min(N - 1, u + 3); r++) c = Math.max(c, a.p[q * N + r]); mix[j * N + i] = fine[j * N + i] * Math.min(1, c * 1.6); }
    const b = main(mix, cw / N, ch / N) || { ...a, p: mix }, q = 2, x2 = x + Math.max(0, b.x0 - q) / N * cw, y2 = y + Math.max(0, b.y0 - q) / N * ch, w2 = x + Math.min(N, b.x1 + q) / N * cw - x2, h2 = y + Math.min(N, b.y1 + q) / N * ch - y2;
    return done(x2, y2, w2, h2, (px, pw, ph) => {
      const m = new Float32Array(pw * ph); for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) { const u = Math.max(0, Math.min(N - 1.001, (x2 + (i + .5) / pw * w2 - x) / cw * N - .5)), v = Math.max(0, Math.min(N - 1.001, (y2 + (j + .5) / ph * h2 - y) / ch * N - .5)), p = u | 0, r = v | 0, s = u - p, t = v - r, k = r * N + p; m[j * pw + i] = (b.p[k] * (1 - s) + b.p[k + 1] * s) * (1 - t) + (b.p[k + N] * (1 - s) + b.p[k + N + 1] * s) * t; }
      return refine(px, m, pw, ph);
    });
  }
  return { cut, free, load, ask };
})();
