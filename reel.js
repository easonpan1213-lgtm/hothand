// 匯入的影片自己一格一格解碼：每一格都看到、只看一次，同一支影片重跑才會得到同樣的結果，也不用倒帶補看。
// 畫面照樣用 <video> 播。這台裝置解不開，或解出來和 <video> 顯示的不一樣，就回傳 null，照舊看播放中的畫面
const Reel = (() => {
  const S = [64, 36], limit = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Error('slow')), ms))]);
  const gray = draw => { const c = Object.assign(document.createElement('canvas'), { width: S[0], height: S[1] }).getContext('2d', { willReadFrequently: true }); draw(c); const d = c.getImageData(0, 0, ...S).data; return Array.from({ length: S[0] * S[1] }, (_, i) => (d[i * 4] + 2 * d[i * 4 + 1] + d[i * 4 + 2]) / 4); };
  // 兩張小圖像不像：看明暗分布，不看整體亮度（HDR 影片兩邊的亮度可能不同）
  function same(a, b) {
    const n = a.length, m = v => v.reduce((x, y) => x + y, 0) / n, p = m(a), q = m(b); let ab = 0, aa = 0, bb = 0; for (let i = 0; i < n; i++) { ab += (a[i] - p) * (b[i] - q); aa += (a[i] - p) ** 2; bb += (b[i] - q) ** 2; }
    return Math.abs(p - q) < 40 && (aa < 9 * n && bb < 9 * n || ab / Math.sqrt(aa * bb || 1) > .9);
  }
  async function open(file, v) {
    if (!self.VideoDecoder || !self.VideoFrame) return null; let input = null; const shut = () => { try { input?.dispose?.(); } catch {} };
    try {
      return await limit((async () => {
        const M = await Film.load(); input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS }); const vt = await input.getPrimaryVideoTrack(); if (!vt || !await vt.canDecode()) throw Error('decode');
        const sink = new M.VideoSampleSink(vt), one = 1 / ((await vt.computePacketStats(90)).averagePacketRate || 30), step = one * Math.max(1, Math.ceil(.024 / one)); // 60 fps 以上的影片隔幾格看一次就夠
        const s = await sink.getSample(v.currentTime) || await sink.getSample(await vt.getFirstTimestamp()); if (!s) throw Error('empty');
        let ok; try { const a = gray(c => s.draw(c, 0, 0, ...S)); for (let i = 0; i < 4 && !ok; i++) { if (i) await new Promise(r => setTimeout(r, 200)); ok = same(a, gray(c => c.drawImage(v, 0, 0, ...S))); } } finally { s.close(); } if (!ok) throw Error('differs'); // <video> 剛跳過去時畫面可能還沒出來，多等一下
        return {
          step, close: shut,
          // 從 t 開始照順序給：{ t, f 影格, r 要轉幾度 }。f 用完要關掉
          async *from(t) { let last = -1e9; for await (const s of sink.samples(Math.max(0, t))) try { if (s.timestamp - last < step * .75) continue; last = s.timestamp; yield { t: s.timestamp, f: s.toVideoFrame(), r: s.rotation }; } finally { s.close(); } },
        };
      })(), 8000);
    } catch (e) { console.warn('reel', e); shut(); return null; }
  }
  // 分析追不上播放就先放慢，差太多才停下來等。o 要記住 rate 和 hold，lag 是落後幾秒
  function pace(v, o, lag) {
    const r = o.rate || 1, q = lag > .3 ? Math.max(.2, r * .8) : lag < .15 ? Math.min(1, r * 1.06) : r; if (Math.abs(q - r) > .001) v.playbackRate = o.rate = q;
    if (o.hold) { if (lag < .12) { o.hold = false; v.play().catch(() => {}); } } else if (lag > .7) { o.hold = true; v.pause(); }
  }
  return { open, pace };
})();
