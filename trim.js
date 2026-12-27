// 刪空白片段：把沒有人投籃的地方剪掉省空間。畫面不重新壓縮，畫質不變；紀錄上的數據和時間都不動
const Trim = (() => {
  const BEFORE = 4, AFTER = 6, LEAST = 6; // 每一球前後多留幾秒；比 LEAST 秒短的空檔不值得剪
  function gaps(shots, total) {
    const out = []; let e = 0; for (const q of [...shots].sort((a, b) => a.t - b.t)) { const s = q.t - BEFORE; if (s - e >= LEAST) out.push([e, s]); e = Math.max(e, q.t + AFTER); } if (total - e >= LEAST) out.push([e, total]); return out;
  }
  const open = async (M, blob) => { const input = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS }), vt = await input.getPrimaryVideoTrack(); if (!vt) throw new Error('decode'); return { input, vt, total: await vt.computeDuration() }; };

  // 看每段空白裡籃框附近有沒有東西動過：可能是漏判的投籃，先不要刪。回傳切好的片段 [開始, 結束, 有動靜的時間]，安靜的沒有第三個
  async function scan(blob, s, list, { on = () => {}, stop = () => false } = {}) {
    const M = await Film.load(), { input, vt } = await open(M, blob), sum = list.reduce((x, g) => x + g[1] - g[0], 0); let done = 0; const res = [];
    try {
      if (!await vt.canDecode()) throw new Error('decode'); const W = 320, H = Math.round(W * await vt.getDisplayHeight() / await vt.getDisplayWidth()), N = 40, sink = new M.VideoSampleSink(vt), c = Object.assign(document.createElement('canvas'), { width: N, height: N }).getContext('2d', { willReadFrequently: true }); c.imageSmoothingQuality = 'high';
      for (const [a, b] of list) {
        const near = s.shots.reduce((p, q) => !p || Math.abs(q.t - a) < Math.abs(p.t - a) ? q : p, null)?.o || [0, 0], r = s.view.r * W * 1.6, k = N / (2 * r), x = (s.view.cx + near[0]) * W - r, y = (s.view.cy + near[1]) * H - r; let old = null, last = -1, prev = -9; const hot = [];
        for await (const f of sink.samples(a, b)) {
          try {
            if (stop()) throw new Error('stop'); const t = f.timestamp; if (t - last < .06) continue; last = t; f.draw(c, -x * k, -y * k, W * k, H * k); const d = c.getImageData(0, 0, N, N).data, g = new Float32Array(N * N); for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] + 2 * d[i * 4 + 1] + d[i * 4 + 2]) / 4;
            if (old) { let n = 0; for (let i = 0; i < g.length; i++) if (Math.abs(g[i] - old[i]) > 20) n++; if (n >= 14) { if (t - prev < .5) hot.push(prev); prev = t; } } old = g; on((done + t - a) / sum);
          } finally { f.close(); }
        }
        // 有動靜的前後各留幾秒，其餘安靜的照樣可以刪；太短的就併進隔壁
        let e = a; const part = (s, z, at) => { if (z <= s) return; const l = res.at(-1); if (l && l[1] === s && l[2] != null && (at != null || z - s < LEAST)) l[1] = z; else res.push(at != null ? [s, z, at] : [s, z]); };
        for (const t of hot) { let s = Math.max(e, t - 5); const z = Math.min(b, t + 4); if (z <= e) continue; if (s - e < LEAST) s = e; part(e, s); part(s, z, t); e = z; } part(e, b);
        done += b - a; on(done / sum);
      }
      return res;
    } finally { input.dispose?.(); }
  }

  // 只留 keep 這幾段。影片只能從關鍵影格開始播，所以實際會多留一點。回傳新影片和實際留下的時間
  async function cut(blob, keep, { on = () => {}, stop = () => false } = {}) {
    const M = await Film.load(), { input, vt, total } = await open(M, blob); let out = null;
    try {
      const vs = new M.EncodedPacketSink(vt), codec = await vt.getCodec(), vc = await vt.getDecoderConfig(), first = await vs.getFirstKeyPacket(), segs = []; if (!vc || !first) throw new Error('decode');
      for (const [a, b] of keep) { const p = await vs.getKeyPacket(a) || first, q = await vs.getKeyPacket(b), n = q && (q.timestamp >= b ? q : await vs.getNextKeyPacket(q)), e = n ? n.timestamp : total, l = segs.at(-1); if (l && p.timestamp <= l[1]) l[1] = Math.max(l[1], e); else segs.push([p.timestamp, e]); }
      const sum = segs.reduce((x, q) => x + q[1] - q[0], 0), webm = /^vp/.test(codec), sinkOut = !webm && Film.sink(), target = webm ? new M.BufferTarget() : new M.StreamTarget(sinkOut.stream), fmt = webm ? new M.WebMOutputFormat() : new M.Mp4OutputFormat({ fastStart: false }), at = await input.getPrimaryAudioTrack(), ac = at && await at.getCodec(), acfg = at && await at.getDecoderConfig();
      if (at && (!ac || !acfg || !fmt.getSupportedCodecs().includes(ac))) throw new Error('audio'); // 寧可不剪，也不要把聲音弄丟
      out = new M.Output({ format: fmt, target }); const v = new M.EncodedVideoPacketSource(codec), au = at && new M.EncodedAudioPacketSource(ac), as = at && new M.EncodedPacketSink(at); out.addVideoTrack(v, { rotation: await vt.getRotation() }); if (au) out.addAudioTrack(au); await out.start();
      let base = 0, vm = { decoderConfig: vc }, am = { decoderConfig: acfg }, aEnd = 0;
      for (const [a, b] of segs) {
        let pk = as ? await as.getPacket(a) || await as.getFirstPacket() : null; const sound = async to => { while (pk && pk.timestamp < to) { const t = base + pk.timestamp - a; if (t >= aEnd - .001) { const u = Math.max(t, aEnd); await au.add(pk.clone({ timestamp: u }), am); am = undefined; aEnd = u + pk.duration; } pk = await as.getNextPacket(pk); } };
        for (let p = await vs.getKeyPacket(a) || first; p && !(p.type === 'key' && p.timestamp >= b - 1e-4); p = await vs.getNextPacket(p)) { if (stop()) throw new Error('stop'); if (p.timestamp < a - 1e-4) continue; await v.add(p.clone({ timestamp: base + p.timestamp - a }), vm); vm = undefined; await sound(Math.min(b, p.timestamp)); on(Math.min(1, (base + p.timestamp - a) / sum)); }
        await sound(b); base += b - a;
      }
      await out.finalize(); const type = webm ? 'video/webm' : 'video/mp4', made = webm ? new Blob([target.buffer], { type }) : sinkOut.blob(type);
      // 換掉原檔之前先確認新的真的能看：長度對、每一段的開頭都解得出來
      const q = await open(M, made); try { if (Math.abs(q.total - sum) > .5) throw new Error('check'); const k = new M.VideoSampleSink(q.vt); let u = 0; for (const [a, b] of segs) { const f = await k.getSample(u + Math.min(.05, (b - a) / 2)); if (!f) throw new Error('check'); f.close(); u += b - a; } } finally { q.input.dispose?.(); }
      return { blob: made, segs };
    } catch (e) { if (out && /pending|started/.test(out.state)) await out.cancel().catch(() => {}); throw e; }
    finally { input.dispose?.(); }
  }

  // 影片之前剪過一次：把「現在影片上的時間」換回「原本的時間」
  function back(old, segs) { if (!old) return segs; const out = []; let u = 0; for (const [a, b] of old) { const L = b - a; for (const [p, q] of segs) { const s = Math.max(p, u), e = Math.min(q, u + L); if (e - s > .001) out.push([a + s - u, a + e - u]); } u += L; } return out; }
  const flip = (list, total) => { const out = []; let e = 0; for (const [a, b] of list) { if (a > e) out.push([e, a]); e = b; } if (e < total) out.push([e, total]); return out; }; // 要刪的 → 要留的
  const length = async blob => { const { input, total } = await open(await Film.load(), blob); input.dispose?.(); return total; };
  return { gaps, scan, cut, back, flip, length };
})();
