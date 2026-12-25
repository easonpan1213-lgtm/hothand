// 骨架分析：MoveNet Lightning (Google, Apache 2.0)，只在每次出手後分析出手前後的畫面。
const Pose = (() => {
  let net = null, loading = null, far = null, seq = 0; const asks = new Map(), page = !!self.document;
  const script = src => page ? new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); }) : importScripts(src);
  async function here() {
    if (!self.tf) await script(self.claude ? 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js' : 'tf.min.js'); // 獨立網站用自己的檔案，離線也能跑
    await tf.ready(); if (!page && tf.getBackend() !== 'webgl') throw Error('no webgl'); // 背景用不到顯示晶片就退回頁面上跑
    const { model, weights } = await (await fetch('movenet.json')).json();
    const bin = atob(weights), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    net = await tf.loadGraphModel({ load: async () => ({ modelTopology: model.modelTopology, weightSpecs: model.weightsManifest.flatMap(w => w.weights), weightData: buf.buffer }) });
    await run(new ImageData(192, 192)).catch(() => {}); // 暖機
  }
  // 骨架模型一次要算幾十毫秒，放在背景才不會讓拍攝畫面頓一下
  const away = () => new Promise((ok, no) => {
    if (!self.Worker || !self.OffscreenCanvas || self.claude) return no(); const w = new Worker(document.querySelector('script[src*="pose.js"]').src, { name: 'pose' });
    const bad = e => { e?.preventDefault?.(); w.terminate(); far = null; for (const q of asks.values()) q[1](Error('pose worker')); asks.clear(); no(e); if (loading && ok.done) loading = here().catch(() => { loading = null; }); };
    w.onerror = bad; w.onmessage = ({ data: d }) => { if (d.up) { far = w; ok.done = 1; return ok(); } if (d.bad) return bad(); const q = asks.get(d.id); asks.delete(d.id); d.p ? q?.[0](d.p) : q?.[1](Error(d.e)); };
  });
  const load = () => loading ||= away().catch(here).catch(e => { loading = null; throw e; });
  async function run(im) {
    const out = tf.tidy(() => net.execute(tf.cast(tf.expandDims(tf.browser.fromPixels(im)), 'int32')));
    const d = await out.data(); out.dispose();
    return Array.from({ length: 17 }, (_, i) => [d[i * 3 + 1], d[i * 3], d[i * 3 + 2]]); // x, y, 信心
  }
  // cv：192×192 的 ImageData 或 canvas
  function points(cv) {
    if (!far) return run(cv); const im = cv.getContext ? cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height) : cv;
    return new Promise((ok, no) => { const id = ++seq; asks.set(id, [ok, no]); far.postMessage({ id, im }); });
  }
  if (!page) { here().then(() => self.postMessage({ up: 1 }), () => self.postMessage({ bad: 1 })); self.onmessage = ({ data: d }) => run(d.im).then(p => self.postMessage({ id: d.id, p }), e => self.postMessage({ id: d.id, e: String(e) })); }
  const deg = a => a * 180 / Math.PI, clamp = x => Math.max(-1, Math.min(1, x));
  // frames: [{t, p}]，t0: 出手時間，right: 慣用手是右手，scale: 人像小圖邊長
  function measure(frames, t0, right, scale = 1) {
    const out = {}, f = frames.filter(q => q.t <= t0 + .12);
    if (f.length < 5) return out;
    const S = right ? 6 : 5, E = right ? 8 : 7, W = right ? 10 : 9;
    // 屈膝：鏡頭在背後看不到膝蓋角度，改用腿的垂直長度縮短多少來換算
    const leg = f.map(({ p }) => { const c = [11, 12, 15, 16].map(i => p[i][2]); return Math.min(...c) > .25 ? (p[15][1] + p[16][1] - p[11][1] - p[12][1]) / 2 : null; });
    const good = leg.filter(v => v != null);
    if (good.length >= 5) {
      const sm = leg.map((v, i) => { const a = [leg[i - 1], v, leg[i + 1]].filter(x => x != null).sort((a, b) => a - b); return a.length ? a[a.length >> 1] : null; }).filter(v => v != null);
      const full = [...good].sort((a, b) => a - b)[Math.floor(good.length * .9)], low = [...sm].sort((a, b) => a - b)[Math.floor(sm.length * .15)];
      const k = 180 - 2 * deg(Math.asin(clamp(low / full))); if (k > 8 && k < 140) out.knee = k;
    }
    const arm = f.filter(({ p }) => Math.min(p[S][2], p[E][2], p[W][2]) > .25);
    if (arm.length >= 5) {
      // 出手時間：手腕從最低點舉到球離手
      const before = arm.filter(q => q.t <= t0 + .02);
      let k = before.length - 1; // 往回找手腕最低的那一刻
      for (let i = k; i >= 0; i--) { const y = before[i].p[W][1]; if (y > before[k].p[W][1]) k = i; else if (y < before[k].p[W][1] - .045 * scale) break; }
      if (k >= 0) { const r = t0 - before[k].t; if (r > .15 && r < 1.7) out.release = r; }
      const len = (a, b) => Math.max(...arm.map(({ p }) => Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1])));
      const U = len(S, E), F = len(E, W); let far = .5, ang = null;
      for (const { t, p } of before) {
        if (t < t0 - .6 || p[W][1] > p[S][1]) continue; // 手腕高過肩膀才算舉球
        const a = [p[S][0] - p[E][0], p[S][1] - p[E][1]], b = [p[W][0] - p[E][0], p[W][1] - p[E][1]];
        const az = Math.sqrt(Math.max(0, U * U - a[0] ** 2 - a[1] ** 2)), bz = Math.sqrt(Math.max(0, F * F - b[0] ** 2 - b[1] ** 2));
        // 上臂最接近水平往前的那一格，前臂幾乎垂直，這時角度最可信
        if (az / U > far) { far = az / U; ang = deg(Math.acos(clamp((a[0] * b[0] + a[1] * b[1] + az * bz) / (U * F)))); }
      }
      if (ang != null) out.elbow = ang;
    }
    // 起跳：腳踝離開站立高度多少（像素）
    const foot = f.filter(({ p }) => Math.min(p[15][2], p[16][2]) > .3).map(({ t, p }) => [t, (p[15][1] + p[16][1]) / 2]);
    if (foot.length > 7) { const g = foot.map(q => q[1]).sort((a, b) => a - b), top = foot.filter(q => q[0] > t0 - .3).map(q => q[1]).sort((a, b) => a - b); if (top.length > 2) out.jumpPx = Math.max(0, g[Math.floor(g.length * .75)] - top[1]); }
    return out;
  }
  return { load, points, measure, get ready() { return !!(net || far); } };
})();
