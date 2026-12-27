// 剪影片：挑出要的球接成一支，需要的話把彈道線畫進去。全部在這台裝置上做，影片不會上傳
const Film = (() => {
  const BEFORE = 1.3, AFTER = 2.6; // 每一球留出手前、出手後幾秒，和回放一樣
  let lib = null; const load = () => lib ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'mediabunny.js'; s.onload = () => ok(MB); s.onerror = () => { lib = null; s.remove(); no(new Error('lib')); }; document.head.append(s); });
  const landed = q => q.t + (q.l?.length ? q.l.at(-3) / 100 : 1.2);

  // 要留下哪幾段：前後重疊的接在一起；隔壁不要的那一球盡量不要入鏡
  function cuts(shots, want, total = Infinity, flow = null) {
    const a = [...shots].sort((x, y) => x.t - y.t), out = [];
    a.forEach((q, i) => {
      if (!want(q)) return; let s = q.t - BEFORE, e = q.t + AFTER; const p = a[i - 1], n = a[i + 1];
      if (p && !want(p)) s = Math.max(s, Math.min(landed(p) + .2, q.t - .4)); if (n && !want(n)) e = Math.min(e, Math.max(n.t - .5, landed(q) + .3));
      s = Math.max(0, s); e = Math.min(total, e); if (e - s < .2) return;
      const l = out.at(-1); if (l && (s <= l[1] || p && want(p) && flow?.(p, q))) l[1] = Math.max(l[1], e); else out.push([s, e]);
    });
    return out;
  }

  // 連續進球：中間沒有別的球（多人練習要連別人的球一起看），就保留原本的畫面不剪開。隔超過一分鐘當成休息，還是剪
  const REST = 60;
  function flow(s) { const T = s.every || (s.base || s).shots.map(q => q.t); return (p, q) => !!(p.m && q.m) && q.t - p.t <= REST && !T.some(t => t > p.t + .01 && t < q.t - .01); }
  const pieces = (s, want, total) => cuts(s.shots, want, total, s.shots.some(q => !q.m && want(q)) ? null : flow(s)); // 有選到沒進的球就照舊一球一段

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

  // 進球的時間：軌跡從上往下穿過籃框高度的那一刻。沒有軌跡就不知道
  function hit(q) { const l = q.l; if (!l?.length) return null; let t = l.at(-3); for (let i = 3; i < l.length; i += 3) if (l[i - 1] < 0 && l[i + 2] >= 0 && Math.abs(l[i + 1]) < 80) t = l[i - 3] + (l[i] - l[i - 3]) * -l[i - 1] / (l[i + 2] - l[i - 1]); return q.t + t / 100; }

  // 刪過空白片段的影片：紀錄上的時間還是原本的，拿去對影片前先換算。cut 是留下來的那幾段 [原本開始, 原本結束]
  function at(cut, t) { let u = 0; for (const [a, b] of cut) { if (t <= b) return u + Math.max(0, t - a); u += b - a; } return u; }
  const local = (s, cut) => cut ? { ...s, secs: cut.reduce((x, q) => x + q[1] - q[0], 0), shots: s.shots.map(q => ({ ...q, t: at(cut, q.t) })), every: (s.base || s).shots.map(q => at(cut, q.t)) } : s;

  // 慢動作：進球前後放慢，頭尾慢慢變速。影片每秒格數越多就能放越慢，不然會一格一格的。回傳「片段裡第幾秒」對到「成品第幾秒」的函數
  const ramp = (t, h) => Math.max(0, Math.min(1, (t - h + .5) / .15, (h + .65 - t) / .15));
  function warp(a, b, hits, speed) {
    const near = hits.filter(h => h > a && h < b); if (!near.length) return Object.assign(t => t, { total: b - a }); const D = .01, U = [0];
    for (let t = a; t < b; t += D) U.push(U.at(-1) + D / (1 - (1 - speed) * Math.max(...near.map(h => ramp(t + D / 2, h))))); const f = t => { const i = Math.max(0, Math.min(U.length - 1.001, t / D)), j = Math.floor(i); return U[j] + (U[j + 1] - U[j]) * (i - j); };
    f.total = f(b - a); return f;
  }

  // 直式畫面：能放滿就放滿，球橫飛太遠時才放寬，上下用模糊的畫面補。鏡頭從出手的人慢慢帶到籃框
  const X = (s, q, i) => s.view.cx + (q.o?.[0] || 0) + q.l[i + 1] * s.view.r / 100, TW = 1080, TH = 1920, ease = u => (u = Math.max(0, Math.min(1, u)), u * u * (3 - 2 * u));
  function tallView(asp, lo, hi) { const full = Math.min(1, TW / TH / asp), w = Math.min(1, Math.max(full, (hi - lo) * .95)), FW = TW / w, FH = FW / asp, big = Math.max(1, FH / TH); return { w, FW, FH, y: (TH - FH) / 2, band: FH < TH - 2, big }; }
  function camera(s, shots, a, b, asp) {
    const k = [], use = s.view ? shots.filter(q => q.l && q.t > a - 1 && q.t < b).sort((x, y) => x.t - y.t) : []; let lo = 1, hi = 0;
    for (const q of use) { const r = X(s, q, 0), e = s.view.cx + (q.o?.[0] || 0), p = k.at(-1); lo = Math.min(lo, r, e); hi = Math.max(hi, r, e); if (p) { const go = q.t - 1.2; if (go > p[0]) k.push([go, p[1]]); } k.push([q.t, r], [Math.max(q.t + .3, q.m ? hit(q) : q.t + q.l.at(-3) / 100), e]); }
    if (!k.length) { k.push([0, s.view?.cx ?? .5]); lo = hi = k[0][1]; } const v = tallView(asp, lo, hi);
    return t => { let i = k.findIndex(q => q[0] > t), x = i < 0 ? k.at(-1)[1] : i ? k[i - 1][1] + (k[i][1] - k[i - 1][1]) * ease((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0])) : k[0][1]; x = Math.max(v.w / 2, Math.min(1 - v.w / 2, x)); return { x: TW / 2 - x * v.FW, y: v.y, W: v.FW, H: v.FH, band: v.band }; };
  }
  // 模糊的底：先縮到很小再放大
  let tiny = null; function blur(c, img, iw, ih) { tiny ||= Object.assign(document.createElement('canvas'), { width: 18, height: 32 }); const x = tiny.getContext('2d'), k = Math.max(18 / iw, 32 / ih); x.imageSmoothingQuality = 'medium'; x.globalAlpha = 1; x.drawImage(img, (18 - iw * k) / 2, (32 - ih * k) / 2, iw * k, ih * k); x.globalAlpha = .67; x.fillStyle = '#000'; x.fillRect(0, 0, 18, 32); x.globalAlpha = 1; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'low'; c.drawImage(tiny, 0, 0, TW, TH); }

  // 開一支新影片：回傳畫布和收尾的方法
  // mix：要重新混音。瀏覽器做不出 AAC 時（舊一點的 iOS）改用不壓縮的聲音，存成 .mov
  async function writer(M, W, H, bitrate, ac, mix) {
    const codec = await M.getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width: W, height: H, bitrate }); if (!codec) throw new Error('encode');
    const mp4 = codec === 'avc', want = mix && { numberOfChannels: 2, sampleRate: Meter.RATE, bitrate: 160000 }, voice = want && await M.getFirstEncodableAudioCodec(mp4 ? ['aac', 'pcm-s16'] : ['opus'], want), mov = mp4 && voice === 'pcm-s16', keep = mp4 && sink(), target = mp4 ? new M.StreamTarget(keep.stream) : new M.BufferTarget(), out = new M.Output({ format: mp4 ? new (mov ? M.MovOutputFormat : M.Mp4OutputFormat)({ fastStart: false }) : new M.WebMOutputFormat(), target });
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d', { alpha: false }), src = new M.CanvasSource(cv, { codec, bitrate, keyFrameInterval: 2 }); out.addVideoTrack(src);
    const au = voice ? new M.AudioBufferSource(mov ? { codec: voice } : { codec: voice, bitrate: want.bitrate }) : !mix && mp4 && ac ? new M.EncodedAudioPacketSource('aac') : null; if (au) out.addAudioTrack(au); await out.start(); const type = mov ? 'video/quicktime' : mp4 ? 'video/mp4' : 'video/webm';
    return { c, au, add: (u, d) => src.add(u, d), async done() { await out.finalize(); return mp4 ? keep.blob(type) : new Blob([target.buffer], { type }); }, async cancel() { if (/pending|started/.test(out.state)) await out.cancel().catch(() => {}); } };
  }

  // 混音：原本的聲音（慢動作沒有）加上音效 tune，at 是音效在成品的第幾秒。照成品的時間一段一段往後做
  function mixer(track, ac, tune, at) {
    const R = Meter.RATE, A = new OfflineAudioContext(2, 1, R), D = ac?.description && new Uint8Array(ac.description.buffer || ac.description, ac.description.byteOffset || 0), rate = D && (D[0] & 7) << 1 | D[1] >> 7, chan = D && D[1] >> 3 & 15; let n = 0;
    // 一小段 AAC 包成 ADTS，用瀏覽器內建的解碼，每一版 iOS 都能用。多解前面三包再丟掉，接縫才不會有雜音
    async function raw(sink, a, b) {
      let p = await sink.getPacket(Math.max(0, a - .07)) || await sink.getFirstPacket(); const t0 = p?.timestamp, parts = []; let end = t0;
      for (; p && p.timestamp < b; p = await sink.getNextPacket(p)) { const l = p.data.length + 7; parts.push(new Uint8Array([255, 241, 64 | rate << 2 | chan >> 2, (chan & 3) << 6 | l >> 11, l >> 3 & 255, (l & 7) << 5 | 31, 252]), p.data); end = p.timestamp + p.duration; }
      if (!parts.length) return null; const u = await A.decodeAudioData(await new Blob(parts).arrayBuffer()); return { u, t0: t0 + Math.max(0, end - t0 - u.duration) };
    }
    // 做到成品的第 u 秒；src 是這一段在原影片從第幾秒開始
    return async (au, sink, u, src) => {
      const N = Math.round(u * R) - n; if (N < 1) return; const o = A.createBuffer(2, N, R), s = sink && rate < 13 && await raw(sink, src, src + N / R).catch(e => (console.warn('sound', e), null));
      for (let ch = 0; ch < 2; ch++) {
        const d = o.getChannelData(ch); if (s) { const x = s.u.getChannelData(Math.min(ch, s.u.numberOfChannels - 1)), k = Math.round((src - s.t0) * R); for (let i = Math.max(0, -k); i < N && i + k < x.length; i++) d[i] = x[i + k] * .8; }
        const e = tune.getChannelData(Math.min(ch, tune.numberOfChannels - 1)); for (const t of at) { const k = n - Math.round(t * R); if (k > -N && k < e.length) for (let i = Math.max(0, -k); i < N && i + k < e.length; i++) d[i] += e[i + k] * .8; }
        for (let i = 0; i < N; i++) d[i] = Math.max(-.98, Math.min(.98, d[i]));
      }
      n += N; await au.add(o);
    };
  }

  // o：{ want 要哪些球（不給就是整段）, line 彈道線, slow 進球慢動作, fx 'fire'|'bolt', meter 投籃條 'on'|'snd'（有聲音）, tall 直式, on 進度 0–1, stop() 使用者取消了沒 }
  async function make(blob, s, { want, line, slow, fx, meter, tall, on = () => {}, stop = () => false }) {
    const M = await load(), input = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS }); let out = null;
    try {
      const vt = await input.getPrimaryVideoTrack(); if (!vt || !await vt.canDecode()) throw new Error('decode');
      const total = await vt.computeDuration(), segs = want ? pieces(s, want, total) : [[0, total]]; if (!segs.length) throw new Error('empty');
      const w0 = await vt.getDisplayWidth(), h0 = await vt.getDisplayHeight(), asp = w0 / h0, k = Math.min(1, 1920 / Math.max(w0, h0)), SW = Math.round(w0 * k / 2) * 2, SH = Math.round(h0 * k / 2) * 2, W = tall ? TW : SW, H = tall ? TH : SH;
      const bitrate = Math.round(Math.max(tall ? 6e6 : 3e6, Math.min(1e7, blob.size * 8 / total * 1.6)));
      // 聲音原封不動搬過去；格式搬不過去就只留畫面。慢動作的聲音對不上，所以不放聲音
      const track = slow ? null : await input.getPrimaryAudioTrack(), ac = track && await track.getCodec() === 'aac' && await track.getDecoderConfig(), tune = meter === 'snd' && s.shots.some(q => q.m && (!want || want(q)) && Meter.can(s, q)) ? await Meter.sound() : null; out = await writer(M, W, H, bitrate, ac, !!tune); const { c, au } = out, as = au && ac && new M.EncodedPacketSink(track);
      const mine = s.shots.filter(q => q.l && s.view && (!want || want(q))).sort((x, y) => x.t - y.t), makes = mine.filter(q => q.m).map(q => ({ q, h: hit(q) })), draw = line ? mine : [], frames = new M.VideoSampleSink(vt), at0 = slow ? makes.map(o => o.h) : [], fps = slow ? (await vt.computePacketStats(90)).averagePacketRate : 30, speed = fps > 100 ? .25 : fps > 45 ? .4 : .5;
      const pair = [0, 1].map(() => { const v = document.createElement('canvas'); v.width = SW; v.height = SH; return v.getContext('2d', { alpha: false }); }), T = segs.map(([a, b]) => warp(a, b, at0, speed)), sum = T.reduce((x, f) => x + f.total, 0), starts = T.map((f, i) => T.slice(0, i).reduce((x, g) => x + g.total, 0)), bars = meter ? mine.filter(q => Meter.can(s, q)) : [];
      const mix = tune && au && mixer(track, ac, tune, bars.filter(q => q.m).flatMap(q => segs.map(([a, b], i) => q.t >= a && q.t < b ? starts[i] + T[i](q.t - a) : null).filter(t => t != null))); let done = 0; // done：聲音做到成品的第幾秒
      let base = 0, last = -1, aEnd = 0, meta = ac && { decoderConfig: ac };
      for (const [n, [a, b]] of segs.entries()) {
        const U = T[n], cam = tall && camera(s, mine, a, b, asp), hot = fx ? makes.filter(o => o.h > a && o.h < b).map(o => ({ ...o, u: base + U(o.h - a) })) : []; let pk = as && !mix ? await as.getPacket(a) || await as.getFirstPacket() : null, held = null;
        const sound = async (to, last) => { if (mix) { const u = base + U(to - a); while (u - done > 8 || last && u > done) { const e = Math.min(u, done + 8); await mix(au, as, e, a + done - base); done = e; } return; } while (pk && pk.timestamp < to) { const t = base + pk.timestamp - a; if (t >= aEnd - .001) { const u = Math.max(t, aEnd); await au.add(pk.clone({ timestamp: u }), meta); meta = undefined; aEnd = u + pk.duration; } pk = await as.getNextPacket(pk); } };
        const emit = async (A, t, u, d) => {
          if (stop()) throw new Error('stop'); if (u <= last) return; const v = cam ? cam(t) : { x: 0, y: 0, W, H }, box = [Math.max(0, v.x), Math.max(0, v.y), Math.min(W, v.W), Math.min(H, v.H)], i = draw.findLastIndex(q => q.t <= t), z = tall ? 1.8 : W / 800;
          if (v.band) blur(c, A.canvas, SW, SH); c.drawImage(A.canvas, v.x, v.y, v.W, v.H);
          for (const o of hot) if (u >= o.u && u < o.u + Fx.LIFE) Fx.draw(fx, c, v.x + (s.view.cx + (o.q.o?.[0] || 0)) * v.W, v.y + (s.view.cy + (o.q.o?.[1] || 0)) * v.H, s.view.r * v.W, u - o.u, Math.round(o.q.t * 10), box);
          if (i >= 0 && t < draw[i].t + AFTER) { c.save(); c.beginPath(); c.rect(...box); c.clip(); c.scale(z, z); drawTrail(c, trail(s.view, draw[i], t, v.x / z, v.y / z, v.W / z, v.H / z)); c.restore(); }
          for (const q of bars) Meter.draw(c, s, q, t, v.x, v.y, v.W, v.H, box);
          await out.add(u, d); last = u; on(Math.min(1, u / sum));
        };
        // 這一格停留到下一格為止。放慢時同一格多畫幾次，彈道線和特效才會照樣順
        const step = async (t, u) => { const m = held.d * 1.6 < u - held.u ? Math.max(1, Math.round((u - held.u) * 30)) : 1, d = (u - held.u) / m; for (let j = 0; j < m; j++) await emit(held.g, held.t + (t - held.t) * j / m, held.u + d * j, d); };
        for await (const f of frames.samples(a, b)) {
          try { const g = pair[held?.g === pair[0] ? 1 : 0], t = Math.max(a, f.timestamp), u = base + U(t - a); if (held && u <= held.u) continue; f.draw(g, 0, 0, SW, SH); if (held) await step(t, u); held = { g, t, u, d: f.duration || 1 / 30 }; await sound(Math.min(t, b)); } finally { f.close(); }
        }
        if (held) await emit(held.g, held.t, held.u, Math.max(.001, Math.min(held.d, base + U.total - held.u)));
        await sound(b, true); base += U.total;
      }
      const o = await out.done(); on(1); return o;
    } catch (e) { await out?.cancel(); throw e; }
    finally { input.dispose?.(); }
  }
  return { ok: () => !!(self.VideoEncoder && self.VideoDecoder && self.VideoFrame), load, pieces, flow, trail, arc, hit, at, local, make, writer, sink, blur, tallView, AFTER, TALL: [TW, TH] };
})();
