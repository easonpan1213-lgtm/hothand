// 剪影片：挑出要的球接成一支，需要的話把彈道線畫進去。全部在這台裝置上做，影片不會上傳
const Film = (() => {
  const BEFORE = 1.3, AFTER = 2.6; // 每一球留出手前、出手後幾秒，和回放一樣
  let lib = null; const load = () => lib ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'mediabunny.js'; s.onload = () => ok(MB); s.onerror = () => { lib = null; s.remove(); no(new Error('lib')); }; document.head.append(s); });
  const landed = q => q.t + (q.l?.length ? q.l.at(-3) / 100 : 1.2);

  // 要留下哪幾段：前後重疊的接在一起；隔壁不要的那一球盡量不要入鏡
  function cuts(shots, want, total = Infinity) {
    const a = [...shots].sort((x, y) => x.t - y.t), out = [];
    a.forEach((q, i) => {
      if (!want(q)) return; let s = q.t - BEFORE, e = q.t + AFTER; const p = a[i - 1], n = a[i + 1];
      if (p && !want(p)) s = Math.max(s, Math.min(landed(p) + .2, q.t - .4)); if (n && !want(n)) e = Math.min(e, Math.max(n.t - .5, landed(q) + .3));
      s = Math.max(0, s); e = Math.min(total, e); if (e - s < .2) return;
      const l = out.at(-1); if (l && s <= l[1]) l[1] = Math.max(l[1], e); else out.push([s, e]);
    });
    return out;
  }

  // 球飛出畫面上緣再掉回來，中間沒有資料：照前後的速度補成弧線，不要拉成一條平的直線
  function arc(l) {
    const out = []; for (let i = 0; i < l.length; i += 3) {
      const d = l[i] - l[i - 3], v = (a, b, k) => (l[b + k] - l[a + k]) / (l[b] - l[a]) * d;
      if (d > 15 && i >= 9 && i + 6 < l.length) {
        const a = i - 3, s = [1, 2].map(k => v(a - 6, a, k)), e = [1, 2].map(k => v(i, i + 6, k));
        if (s[1] < 0 && e[1] > 0) for (let u = 4 / d; u < 1; u += 4 / d) out.push(l[a] + u * d, ...[1, 2].map(k => (2 * u ** 3 - 3 * u * u + 1) * l[a + k] + (u ** 3 - 2 * u * u + u) * s[k - 1] + (3 * u * u - 2 * u ** 3) * l[i + k] + (u ** 3 - u * u) * e[k - 1]));
      }
      out.push(l[i], l[i + 1], l[i + 2]);
    }
    return out;
  }

  // 某一球的彈道線在這個時間畫到哪裡（畫面座標）。線頭補到球現在的位置
  function trail(view, q, time, x0, y0, W, H) {
    const p = [], t = (time - q.t) * 100; if (!q.l || !view) return p; const l = arc(q.l), r = view.r * W / 100, at = i => [x0 + (view.cx + (q.o?.[0] || 0)) * W + l[i + 1] * r, y0 + (view.cy + (q.o?.[1] || 0)) * H + l[i + 2] * r];
    for (let i = 0; i < l.length; i += 3) { if (l[i] <= t) { p.push(at(i)); continue; } if (i) { const a = at(i - 3), b = at(i), f = (t - l[i - 3]) / (l[i] - l[i - 3]); p.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); } break; }
    return p;
  }

  // 邊做邊交給瀏覽器保管，長影片才不會把手機記憶體用完。只有檔案開頭的長度欄位最後要回頭補
  function sink() {
    const parts = []; let head = null, buf = [], n = 0, end = 0; const flush = () => { if (n) parts.push(new Blob(buf)); buf = []; n = 0; };
    return {
      stream: new WritableStream({ write({ data, position }) {
        if (position < end) { if (!head || position + data.length > head.length) throw new Error('patch'); head.set(data, position); return; }
        if (position > end) throw new Error('gap'); end += data.length; const d = data.slice();
        if (!head || head.length < 64) { const h = new Uint8Array((head?.length || 0) + d.length); if (head) h.set(head); h.set(d, h.length - d.length); head = h; return; }
        buf.push(d); n += d.length; if (n > 8e6) flush();
      } }),
      blob: type => { flush(); return new Blob([head, ...parts], { type }); },
    };
  }

  // o：{ want 要哪些球（不給就是整段）, line 要不要彈道線, on 進度 0–1, stop() 使用者取消了沒 }
  async function make(blob, s, { want, line, on = () => {}, stop = () => false }) {
    const M = await load(), input = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS }); let out = null;
    try {
      const vt = await input.getPrimaryVideoTrack(); if (!vt || !await vt.canDecode()) throw new Error('decode');
      const total = await vt.computeDuration(), segs = want ? cuts(s.shots, want, total) : [[0, total]], sum = segs.reduce((x, q) => x + q[1] - q[0], 0); if (!segs.length) throw new Error('empty');
      const w0 = await vt.getDisplayWidth(), h0 = await vt.getDisplayHeight(), k = Math.min(1, 1920 / Math.max(w0, h0)), W = Math.round(w0 * k / 2) * 2, H = Math.round(h0 * k / 2) * 2;
      const bitrate = Math.round(Math.max(3e6, Math.min(1e7, blob.size * 8 / total * 1.6))), codec = await M.getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width: W, height: H, bitrate }); if (!codec) throw new Error('encode');
      const mp4 = codec === 'avc', keep = mp4 && sink(), target = mp4 ? new M.StreamTarget(keep.stream) : new M.BufferTarget();
      out = new M.Output({ format: mp4 ? new M.Mp4OutputFormat({ fastStart: false }) : new M.WebMOutputFormat(), target });
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d', { alpha: false }), src = new M.CanvasSource(cv, { codec, bitrate, keyFrameInterval: 2 }); out.addVideoTrack(src);
      // 聲音原封不動搬過去；格式搬不過去就只留畫面
      const at = await input.getPrimaryAudioTrack(), ac = mp4 && at && await at.getCodec() === 'aac' && await at.getDecoderConfig(), au = ac && new M.EncodedAudioPacketSource('aac'), as = ac && new M.EncodedPacketSink(at); if (au) out.addAudioTrack(au);
      await out.start(); const frames = new M.VideoSampleSink(vt), draw = line && s.view ? s.shots.filter(q => q.l && (!want || want(q))).sort((x, y) => x.t - y.t) : [], z = W / 800;
      let base = 0, last = -1, aEnd = 0, meta = ac && { decoderConfig: ac };
      for (const [a, b] of segs) {
        let pk = as ? await as.getPacket(a) || await as.getFirstPacket() : null;
        const sound = async to => { while (pk && pk.timestamp < to) { const t = base + pk.timestamp - a; if (t >= aEnd - .001) { const u = Math.max(t, aEnd); await au.add(pk.clone({ timestamp: u }), meta); meta = undefined; aEnd = u + pk.duration; } pk = await as.getNextPacket(pk); } };
        for await (const f of frames.samples(a, b)) {
          try {
            if (stop()) throw new Error('stop'); const t = f.timestamp, u = base + Math.max(0, t - a); if (u <= last) continue;
            f.draw(c, 0, 0, W, H);
            const i = draw.findLastIndex(q => q.t <= t); if (i >= 0 && t < draw[i].t + AFTER) { c.save(); c.scale(z, z); drawTrail(c, trail(s.view, draw[i], t, 0, 0, W / z, H / z)); c.restore(); }
            await src.add(u, Math.min(f.duration || 1 / 30, Math.max(.001, b - t))); last = u; await sound(Math.min(t, b)); on(Math.min(1, u / sum));
          } finally { f.close(); }
        }
        await sound(b); base += b - a;
      }
      await out.finalize(); on(1); const type = mp4 ? 'video/mp4' : 'video/webm';
      return mp4 ? keep.blob(type) : new Blob([target.buffer], { type });
    } catch (e) { if (out && /pending|started/.test(out.state)) await out.cancel().catch(() => {}); throw e; }
    finally { input.dispose?.(); }
  }
  return { ok: () => !!(self.VideoEncoder && self.VideoDecoder && self.VideoFrame), load, cuts, trail, make, AFTER };
})();
