// 逐格分析放到背景執行，畫面由瀏覽器直接播放鏡頭，兩邊互不等待。
// 分兩個 Worker：grab 把影格轉成像素、馬上歸還鏡頭；scan 排隊分析，忙一下只會晚一點，不會漏掉影格。
// 不支援 Worker 的瀏覽器用同一套 Core 在頁面上跑。
const Engine = (() => {
  class Core {
    init(m) {
      const d = this.det = new Vision.Detector(m.W, m.H); d.net = m.net; this.m = m; this.tune = null; this.cut = -9; this.whys ||= []; // 重新對準時，還沒算完的繼續算
      if (m.tier === 'est') d.estimate(m.rim, m.est, m.cam); else m.lane ? d.calibrate(m.rim, m.lane, m.court) : d.setRim(...m.rim);
      if (m.lane && !d.cam && m.acam) d.cam = m.acam; d.web = m.web;
      this.mv && !m.fresh ? this.mv.bind(d) : this.mv = new Moves.Tracker(d); this.beats = null;
    }
    set(m) { if ('net' in m && this.det) this.det.net = m.net; if ('pose' in m) this.pose = m.pose; }
    // 分析一格，回傳畫面和紀錄需要的東西
    frame(px, t) {
      const a = performance.now(), d = this.det, m = this.m, e = d.process(px, t), hit = !m.side && this.mv.see(px, t), o = { t, id: m.id, moved: d.moved };
      if (e?.type === 'shot') o.shot = this.pack(e); if (hit || o.shot) o.beats = this.mv.times;
      if (this.pose && m.men) o.men = this.people(px, t);
      if (this.tune) o.spots = this.step(m.all ? 1e9 : 4); if (this.whys.length) o.why = this.reason(6);
      const p = d.shot?.path || d.flight(d.lastT); if (p) o.path = p.map(q => ({ x: q.x, y: q.y }));
      return Object.assign(o, this.state(), { ms: performance.now() - a });
    }
    state() { const d = this.det, { dx, dy } = d.lock || { dx: 0, dy: 0 }; return { R: d.R, cx: d.cx, cy: d.cy, cam: d.cam || null, lock: { dx, dy }, base: d.base.slice(), busy: !!d.shot }; }
    pack(e) {
      let run = null; if (this.m.place && !this.m.side) try { run = this.mv.run(e); } catch (x) { console.warn('run', x); } // 跑動路線算不出來不能影響記錄
      const { det, m } = this, mv = m.side ? null : this.mv.shot(e, m.place); if (m.tier === 'est' && !m.cam && [4, 8, 14, 24, 40].includes(det.seen.length)) this.tune = det.tune();
      if (!e.made && det.cam && !m.side && m.tier !== 'est' && self.Miss) this.whys.push({ t0: e.t0, g: Miss.scan(e, { cam: det.cam, w: det.w, h: det.h, R: det.R, cx: det.cx, cy: det.cy }) });
      let look = null; if (!m.side) try { look = this.mv.look(e); } catch (x) { console.warn('look', x); } // 認不出人不能影響記錄
      return { ...e, look, run, path: e.path.map(({ x, y, t, d }) => ({ x, y, t, d })), mv: mv && { n: mv.n, w: mv.w } };
    }
    // 推估站位的修正分段做，不擋住後面的影格
    step(ms) { const a = performance.now(); let r; do r = this.tune.next(); while (!r.done && performance.now() - a < ms); if (r.done) { this.tune = null; return r.value; } }
    // 沒進的原因也分段算。算不出來或出錯都不能影響記錄
    reason(ms) {
      const a = performance.now(), out = []; let q;
      while ((q = this.whys[0]) && performance.now() - a < ms) try { const r = q.g.next(); if (r.done) { this.whys.shift(); if (r.value) out.push([q.t0, r.value.k, r.value.at]); } } catch (e) { console.warn('miss', e); this.whys.shift(); }
      return out.length ? out : undefined;
    }
    // 出手附近的人像小圖（最多兩個人），從正在分析的這一格裁，位置才對得上
    people(px, t) {
      if (t - this.cut < .025 && t > this.cut) return; this.cut = t; const { det: d } = this, { dx, dy } = d.lock || { dx: 0, dy: 0 }, [bx, by] = d.base;
      return [...(d.people.at(-1)?.p || [])].sort((a, b) => b.y1 - b.y0 - a.y1 + a.y0).slice(0, 2).map(p => { const s = (p.y1 - p.y0) * 1.5, x = p.fx - s / 2, y = p.y1 - s * .9; return { t, fx: p.fx - bx, s, x: x - bx, y: y - by, cv: crop(px, d.w, d.h, x + dx, y + dy, s) }; });
    }
    // 結束：最後一球還在空中就用已經看到的下結論
    end() { const { det: d, m } = this, e = m.side ? null : d.flush(), o = { t: d.lastT, id: m.id, shot: e && this.pack(e), ...this.state() }; o.beats = this.mv.times; if (m.tier === 'est' && !m.cam && d.seen.length > 2) { this.tune = d.tune(); o.spots = this.step(1e9); } o.why = this.reason(3000); return o; }
  }
  // 把一格畫滿畫布。自己解碼的影格還沒轉正，r 是要順時針轉幾度
  function paint(x, f, r, W = x.canvas.width, H = x.canvas.height) {
    if (!r) return x.drawImage(f, 0, 0, W, H);
    x.save(); x.translate(W / 2, H / 2); x.rotate(r * Math.PI / 180); r % 180 ? x.drawImage(f, -H / 2, -W / 2, H, W) : x.drawImage(f, -W / 2, -H / 2, W, H); x.restore();
  }
  const N = 192;
  // 雙線性縮放成 192×192，超出畫面的地方留黑
  function crop(px, w, h, x0, y0, s) {
    const out = new Uint8ClampedArray(N * N * 4), k = s / N;
    for (let j = 0, o = 0; j < N; j++) {
      const v = y0 + (j + .5) * k - .5, y = Math.floor(v), fy = v - y;
      for (let i = 0; i < N; i++, o += 4) {
        out[o + 3] = 255; const u = x0 + (i + .5) * k - .5, x = Math.floor(u), fx = u - x; if (x < 0 || y < 0 || x > w - 2 || y > h - 2) continue;
        const a = (y * w + x) * 4, b = a + w * 4, p = (1 - fx) * (1 - fy), q = fx * (1 - fy), r = (1 - fx) * fy, z = fx * fy;
        for (let c = 0; c < 3; c++) out[o + c] = px[a + c] * p + px[a + 4 + c] * q + px[b + c] * r + px[b + 4 + c] * z;
      }
    }
    return new ImageData(out, N, N);
  }
  const bufs = o => (o.men || []).map(p => p.cv.data.buffer);

  // ---- 頁面這邊 ----
  // got：每分析完一格呼叫一次；dead：背景分析壞了，改在頁面上跑
  const HELD = 3; // 還沒轉成像素的影格最多留幾格：鏡頭的緩衝很小，留太多會讓鏡頭停下來
  function local(got) {
    const core = new Core(), cv = document.createElement('canvas'); let x = null;
    return { bg: false, wait: 0,
      init(m) { cv.width = m.W; cv.height = m.H; x = cv.getContext('2d', { willReadFrequently: true }); core.init(m); }, set: m => core.set(m),
      frame(el, t, r) { const a = performance.now(); paint(x, el, r); if (r != null) el.close(); const o = core.frame(x.getImageData(0, 0, cv.width, cv.height).data, t); o.ms = performance.now() - a; got(o); return true; },
      end: async () => core.det ? core.end() : null, stop() {} };
  }
  function remote(got, dead) {
    const url = document.querySelector('script[src*="engine.js"]')?.src || 'engine.js', scan = new Worker(url, { name: 'scan' }), grab = new Worker(url, { name: 'grab' }), ch = new MessageChannel();
    let held = 0, over = false, done = null, first = 0, last = 0, old = false; const E = { bg: true, wait: 0 };
    const fail = e => { if (over) return; E.stop(); console.warn('engine', e?.message || e); done?.(null); dead(); };
    scan.onerror = grab.onerror = e => { e.preventDefault?.(); fail(e); };
    grab.onmessage = ({ data: d }) => { if (d.k === 'fail') return fail(d.e); held--; };
    scan.onmessage = ({ data: d }) => { if (over) return; if (d.k === 'end') { done?.(d.o); done = null; return; } first = 0; E.wait--; got(d.o); };
    grab.postMessage({ k: 'port', port: ch.port1 }, [ch.port1]); scan.postMessage({ k: 'port', port: ch.port2 }, [ch.port2]);
    const send = (f, t, r) => { if (over) return f.close(); grab.postMessage({ k: 'frame', f, t, r }, [f]); };
    return Object.assign(E, {
      init: m => grab.postMessage({ k: 'init', m }), set: m => grab.postMessage({ k: 'set', m }),
      // 回傳 false 表示太忙，這一格沒有收。有給 r 表示 el 是自己解碼的影格，收了就由這裡關掉
      frame(el, t, r) {
        const n = performance.now(); if (n - last > 1000) first = 0; last = n; // 剛從別的 App 切回來，重新計時
        if (first && n - first > 6000) { fail('no reply'); return false; } if (held >= HELD || E.wait >= 24) return false; let f = r == null ? null : el;
        if (!f && !old && self.VideoFrame) try { f = new VideoFrame(el, { timestamp: Math.round(t * 1e6) }); } catch { old = true; }
        held++; E.wait++; first ||= n;
        if (f) send(f, t, r); else createImageBitmap(el).then(b => send(b, t), () => { held--; E.wait--; });
        return true;
      },
      // 前面排隊的影格都看完才會回覆
      end: () => over ? Promise.resolve(null) : new Promise(r => { done = r; grab.postMessage({ k: 'end' }); setTimeout(() => { if (done === r) { done = null; r(null); } }, 20000); }),
      stop() { over = true; scan.terminate(); grab.terminate(); }
    });
  }
  // 找籃框、對準球場線要算好幾百毫秒，拍攝中另外開一個 Worker 算，不擋住分析
  let liner = null; const asks = new Map(); let seq = 0;
  function line(px, W, H, o) {
    if (!self.Worker || self.claude) return Promise.reject(Error('no worker'));
    if (!liner) { liner = new Worker(document.querySelector('script[src*="engine.js"]')?.src || 'engine.js', { name: 'line' }); liner.onmessage = ({ data: d }) => { asks.get(d.id)?.[0](d.o); asks.delete(d.id); }; liner.onerror = e => { e.preventDefault?.(); for (const q of asks.values()) q[1](e.message || e); asks.clear(); liner = null; }; }
    return new Promise((ok, no) => { asks.set(++seq, [ok, no]); liner.postMessage({ id: seq, px, W, H, o }); });
  }
  function start(got, dead, bg = true) { if (bg && self.Worker && self.OffscreenCanvas && !self.claude) try { return remote(got, dead); } catch (e) { console.warn('engine', e); } return local(got); }

  // ---- Worker 這邊 ----
  function serve() {
    if (self.name === 'line') {
      importScripts('vision.js'); self.onmessage = ({ data: { id, px, W, H, o } }) => { let r = null; try { const f = Vision.findHoop(px, W, H); r = f?.sure ? { f, a: Vision.pickCourt(px, W, H, f.rim, o) } : null; } catch (e) { console.warn('line', e); } self.postMessage({ id, o: r }); };
    } else if (self.name === 'scan') {
      importScripts('vision.js', 'run.js', 'moves.js'); try { importScripts('miss.js'); } catch (e) { console.warn('miss', e); } const core = new Core();
      const on = ({ data: d }) => {
        if (d.k === 'init') core.init(d.m); else if (d.k === 'set') core.set(d.m); else if (d.k === 'end') self.postMessage({ k: 'end', o: core.det ? core.end() : null });
        else { const o = core.frame(new Uint8ClampedArray(d.b), d.t); o.ms = Math.max(o.ms, d.ms); self.postMessage({ k: 'got', o }, bufs(o)); }
      };
      self.onmessage = ({ data: d }) => { d.port.onmessage = on; };
    } else {
      let port, cv, x;
      self.onmessage = ({ data: d }) => {
        if (d.k === 'port') { port = d.port; return; }
        if (d.k === 'init') { cv = new OffscreenCanvas(d.m.W, d.m.H); x = cv.getContext('2d', { willReadFrequently: true }); }
        if (d.k !== 'frame') return port.postMessage(d);
        try { const a = performance.now(); paint(x, d.f, d.r); d.f.close(); const b = x.getImageData(0, 0, cv.width, cv.height).data.buffer; port.postMessage({ k: 'frame', b, t: d.t, ms: performance.now() - a }, [b]); self.postMessage({ k: 'ok' }); }
        catch (e) { self.postMessage({ k: 'fail', e: String(e) }); }
      };
    }
  }
  if (!self.document && /^(scan|grab|line)$/.test(self.name)) serve();
  return { start, line, Core, paint };
})();
