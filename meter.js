// 投籃條：投籃者旁邊的一條，跟著出手動作往上填，出手那刻停住。投進就變綠、發光、出聲音
const Meter = (() => {
  const RATE = 48000, KEY = 'tcard-:meter', ZONE = .8, AFTER = 1.15, clamp = v => Math.max(0, Math.min(1, v)); // tcard- 開頭的不會被「刪除所有錄影」清掉
  const lead = q => q.r ? Math.max(.45, Math.min(1.1, q.r)) : .7; // 量得到出手時間就用真的
  const stop = q => q.m ? 1 : q.i && Miss.depth(q.i) === 1 ? .6 : .72; // 投進填滿到綠色區；沒進停在綠色區下面，偏短的停得更低

  // 影片裡有沒有得畫：要記到出手時球在哪裡
  const can = (s, q) => !!s.view && !!q.l?.length && q.t > .4; // 影片一開頭球就在空中的，不知道是在哪裡出手
  // 這一球是不是左手：上籃和拋投看得出是哪隻手，其他的看這個人設定的慣用手
  const lefty = (s, q) => q.f != null ? !q.f : Store.cfg.players.find(p => p.id === (s.who ? s.who[q.u]?.p : s.player))?.hand === 'l';
  // 軌跡常常在球離手一小段之後才開始，照剛出手的速度往回推 0.12 秒，才會貼著人而不是貼著球
  const hands = l => { const i = Math.min(9, l.length - 3), d = l[i] - l[0]; return [1, 2].map(k => l[k] - (d > 0 ? (l[i + k] - l[k]) / d * 12 : 0)); };
  // 每一球軌跡開始的早晚不同，單看一球會忽高忽低。同一個地方投的球（一公尺內，沒有投籃點就看畫面上的位置）取中間值
  const kept = new WeakMap(), mid = a => a.sort((x, y) => x - y)[a.length >> 1];
  function hold(s, q) {
    const old = kept.get(q); if (old) return old; const me = hands(q.l), near = s.shots.filter(o => o.l?.length && (q.x != null && o.x != null ? Math.hypot(o.x - q.x, o.y - q.y) < 1 : q.x == null && Math.abs(hands(o.l)[0] - me[0]) < 250)).map(o => hands(o.l));
    const x = mid(near.map(n => n[0])), p = near.length < 3 ? me : [Math.abs(x) > Math.abs(me[0]) ? x : me[0], mid(near.map(n => n[1]))]; // 晚開始的軌跡一定比較靠近籃框，左右取離籃框遠的那個
    kept.set(q, p); return p;
  }
  // 外形：往右上彎的弧，下面細、上面粗，頂端是圓的。中心線是一條曲線，高度當成 1，中間是 (0, 0)
  const LINE = [[-.132, .5], [-.233, .239], [-.204, -.111], [.14, -.425]], N = 32;
  const spot = u => { const w = 1 - u, k = [w * w * w, 3 * w * w * u, 3 * w * u * u, u * u * u], d = [-3 * w * w, 3 * w * w - 6 * w * u, 6 * w * u - 3 * u * u, 3 * u * u], S = (a, n) => a.reduce((x, v, i) => x + v * LINE[i][n], 0), tx = S(d, 0), ty = S(d, 1), L = Math.hypot(tx, ty) || 1; return { x: S(k, 0), y: S(k, 1), nx: -ty / L, ny: tx / L, r: .009 + .066 * u ** 1.15 }; };
  const PTS = Array.from({ length: N + 1 }, (_, i) => spot(i / N));
  // 從底部到 a～b 這一段的外框。g 是往外加寬多少；填到一半時，上緣是微微凹下去的弧線
  function shape(c, a, b, g = 0) {
    const P = [spot(a), ...PTS.filter((_, i) => i / N > a && i / N < b), spot(b)], e = P.at(-1), s = P[0], an = p => Math.atan2(p.ny, p.nx); c.beginPath();
    P.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p.x + p.nx * (p.r + g), p.y + p.ny * (p.r + g)));
    if (b >= 1) c.arc(e.x, e.y, e.r + g, an(e), an(e) + Math.PI, true); else c.quadraticCurveTo(e.x + e.ny * e.r * -.5, e.y + e.nx * e.r * .5, e.x - e.nx * (e.r + g), e.y - e.ny * (e.r + g));
    for (let i = P.length - 1; i >= 0; i--) c.lineTo(P[i].x - P[i].nx * (P[i].r + g), P[i].y - P[i].ny * (P[i].r + g));
    if (a <= 0) c.arc(s.x, s.y, s.r + g, an(s) + Math.PI, an(s), true); c.closePath();
  }
  // now：影片時間。x0, y0, W, H：影片在畫布上的位置。box：看得到的範圍 [x, y, 寬, 高]
  function draw(c, s, q, now, x0, y0, W, H, box) {
    const t = now - q.t, L = lead(q); if (!can(s, q) || t < -L - .15 || t > AFTER) return;
    const r = s.view.r * W / 100, [hx, hy] = hold(s, q), bx = x0 + (s.view.cx + (q.o?.[0] || 0)) * W + hx * r, by = y0 + (s.view.cy + (q.o?.[1] || 0)) * H + hy * r, h = H * .2, half = h * .3;
    const side = lefty(s, q) ? 1 : -1; // 右手投籃放人的左邊，左手放右邊（Rick 指定），不看籃框在哪
    const x = Math.max(box[0] + half, Math.min(box[0] + box[2] - half, bx + side * h * .65)), y = Math.max(box[1] + h * .6, Math.min(box[1] + box[3] - h * .6, by + h * .9));
    const end = stop(q), v = t < 0 ? end * clamp(1 + t / L) ** 1.25 : end, won = q.m && t >= 0, pop = won ? Math.exp(-t * 6) : 0, a = clamp((t + L + .15) / .12) * clamp((AFTER - t) / .3);
    c.save(); c.beginPath(); c.rect(...box); c.clip(); c.globalAlpha = a; c.translate(x, y); const z = h * (1 + pop * .14); c.scale(-side * z, z); // 放右邊時左右相反，弧線才會一樣包著人
    if (won) for (const [X, Y, R, k] of [[-.02, 0, .8, .22 + .3 * pop], [.13, -.4, .42, .4 + .6 * pop]]) { const g = c.createRadialGradient(X, Y, 0, X, Y, R); g.addColorStop(0, `rgba(60,255,90,${k})`); g.addColorStop(1, 'rgba(60,255,90,0)'); c.fillStyle = g; c.fillRect(X - R, Y - R, R * 2, R * 2); }
    shape(c, 0, 1, .03); c.fillStyle = 'rgba(0,0,0,.55)'; c.fill(); shape(c, 0, 1); c.fillStyle = 'rgba(12,16,14,.8)'; c.fill();
    const top = spot(1), low = spot(ZONE), g = c.createLinearGradient(low.x, low.y, top.x, top.y); g.addColorStop(0, won ? '#25c43a' : '#06240a'); g.addColorStop(won ? .5 : .75, won ? '#3dff5c' : '#1fa01c'); g.addColorStop(1, won ? '#8dff9b' : '#27c322'); shape(c, ZONE, 1); c.fillStyle = g; c.fill();
    if (v > .01) { shape(c, 0, won ? ZONE + .02 : Math.min(v, ZONE)); if (won) { const f = c.createLinearGradient(0, .5, 0, -.3); f.addColorStop(0, '#f4fff5'); f.addColorStop(1, '#25c43a'); c.fillStyle = f; } else c.fillStyle = '#fff'; c.fill(); }
    shape(c, 0, 1, .006); c.lineWidth = .016; c.lineJoin = 'round'; c.strokeStyle = won ? '#d5ffd9' : '#fff'; c.stroke();
    if (won && t < .55) { const p = t / .55; c.globalAlpha = a * (1 - p); shape(c, 0, 1, .02 + .13 * p); c.lineWidth = .035 * (1 - p); c.strokeStyle = '#7dff8c'; c.stroke(); }
    c.restore();
  }

  // 內建音效，自己合成的：地面一震，低沉的巨人喊一聲「呼——哈」，最後一點亮音
  let made = null; const giant = () => made ||= (async () => {
    const A = new OfflineAudioContext(2, RATE * 1.9, RATE), out = A.createDynamicsCompressor(), amp = A.createGain(); amp.gain.value = .9; out.connect(amp).connect(A.destination);
    const nz = A.createBuffer(1, RATE * 2, RATE), d = nz.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const gain = (to, ...k) => { const g = A.createGain(); g.gain.setValueAtTime(0, 0); for (const [t, v] of k) g.gain.linearRampToValueAtTime(v, t); g.connect(to); return g; };
    const room = A.createConvolver(), ir = A.createBuffer(2, RATE * 1.1, RATE); for (let n = 0; n < 2; n++) { const b = ir.getChannelData(n); for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 - 1) * Math.exp(-i / RATE * 5.5); } room.buffer = ir; const wet = A.createGain(); wet.gain.value = .3; room.connect(wet).connect(out);
    const o = A.createOscillator(); o.frequency.setValueAtTime(110, 0); o.frequency.exponentialRampToValueAtTime(38, .35); o.connect(gain(out, [.005, .95], [.5, 0])); o.start(); o.stop(.6);
    // 兩個音：[開始, 長度, 音高從, 到, 三個共振峰]
    for (const [t0, len, f0, f1, F] of [[.1, .42, 88, 80, [330, 760, 2300]], [.55, .85, 104, 66, [640, 1080, 2450]]]) {
      const bus = gain(out, [t0, 0], [t0 + .06, .95], [t0 + len * .6, .8], [t0 + len, 0]); bus.connect(room);
      const fs = F.map((f, i) => { const b = A.createBiquadFilter(), g = A.createGain(); b.type = 'bandpass'; b.frequency.setValueAtTime(f * .85, t0); b.frequency.linearRampToValueAtTime(f, t0 + .12); b.Q.value = [5, 8, 10][i]; g.gain.value = [2.6, 1.5, .5][i]; b.connect(g).connect(bus); return b; }), low = A.createBiquadFilter(), lg = A.createGain(); low.type = 'lowpass'; low.frequency.value = 230; lg.gain.value = .5; low.connect(lg).connect(bus); fs.push(low);
      for (const k of [1, 1.007, .992, .5]) { const v = A.createOscillator(), g = A.createGain(); v.type = 'sawtooth'; v.frequency.setValueAtTime(f0 * k, t0); v.frequency.linearRampToValueAtTime(f1 * k, t0 + len); g.gain.value = .3; v.connect(g); fs.forEach(b => g.connect(b)); v.start(t0); v.stop(t0 + len + .05); }
      const n = A.createBufferSource(), g = gain(fs[0], [t0 - .04, 0], [t0 + .02, .5], [t0 + .16, .05], [t0 + len, 0]); n.buffer = nz; n.connect(g); g.connect(fs[1]); n.start(Math.max(0, t0 - .05)); n.stop(t0 + len);
    }
    [784, 1175, 1568].forEach((f, i) => { const v = A.createOscillator(), t = .62 + i * .07; v.type = 'triangle'; v.frequency.value = f; const g = gain(out, [t, 0], [t + .01, .13], [t + .7, 0]); v.connect(g); g.connect(room); v.start(t); v.stop(t + .75); });
    return A.startRendering();
  })().catch(e => { made = null; throw e; });

  // 自己的音效：只存在這台裝置。可以選聲音檔，也可以選有聲音的影片（例如螢幕錄影）
  let mine; const MAX = 4;
  const own = async () => { if (mine === undefined) { const v = await Clips.getThumb(KEY.slice(1)); mine = v?.pcm ? { name: v.name, buf: buffer(v.pcm) } : null; } return mine; };
  const buffer = pcm => { const b = new OfflineAudioContext(1, 1, RATE).createBuffer(1, pcm.length, RATE); b.getChannelData(0).set(pcm); return b; };
  async function use(file) {
    if (file.size > 8e7) throw new Error('size'); const a = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer()), N = a.numberOfChannels, x = new Float32Array(a.length);
    for (let n = 0; n < N; n++) { const d = a.getChannelData(n); for (let i = 0; i < d.length; i++) x[i] += d[i] / N; }
    let top = 0; for (const v of x) top = Math.max(top, Math.abs(v)); if (top < .004) throw new Error('silent'); let i = 0; while (Math.abs(x[i]) < top * .04) i++; // 前面的空白去掉，才會準時
    const pcm = x.slice(Math.max(0, i - 480), i + RATE * MAX), n = Math.min(pcm.length, RATE * .15); for (let j = 0; j < pcm.length; j++) pcm[j] *= .85 / top * Math.min(1, (pcm.length - j) / n);
    const name = file.name.slice(0, 60); await Clips.thumb(KEY.slice(1), { name, pcm }); mine = { name, buf: buffer(pcm) }; Store.cfg.tone = 'mine'; Store.saveCfg();
  }
  const sound = async () => Store.cfg.tone === 'mine' && (await own().catch(() => null))?.buf || giant();
  const mode = () => ['snd', 'on', 'off'].includes(Store.cfg.meter) ? Store.cfg.meter : 'snd';

  // 換音效的視窗
  async function choose(done) {
    const d = $('#dlg'), ac = new (self.AudioContext || self.webkitAudioContext)(); let src = null; ac.resume().catch(() => {});
    const hear = async () => { const b = await sound(); if (ac.state === 'closed') return; try { src?.stop(); } catch {} src = ac.createBufferSource(); src.buffer = b; src.connect(ac.destination); src.start(); };
    const ui = async () => {
      const m = await own().catch(() => null), on = Store.cfg.tone === 'mine' && m ? 'mine' : 'giant';
      d.innerHTML = `<h2>${_('Meter sound', '投籃條音效')}</h2><div class="kinds" id="mk" role="group" aria-label="${_('Sound', '音效')}"><button data-v="giant" aria-pressed="${on === 'giant'}"><b>${_('Giant', '巨人')}</b><small>${_('Built in', '內建')}</small></button><button data-v="mine" aria-pressed="${on === 'mine'}"><b>${_('My sound', '自己的音效')}</b><small style="overflow-wrap:anywhere">${m ? h(m.name) : _('Choose a file', '選一個檔案')}</small></button></div>
      <p class="mut sm" style="margin-top:12px">${_(`Choose a sound file, or a video with sound such as a screen recording. The first ${MAX} seconds are used. It stays on this device.`, `可以選聲音檔，或有聲音的影片，例如螢幕錄影。會用前 ${MAX} 秒，檔案只留在這台裝置。`)}</p><input type="file" id="mf" accept="audio/*,video/*" hidden><div class="acts"><button class="pri" id="mx">${_('Done', '完成')}</button><button id="mh">${_('Listen', '試聽')}</button>${m ? `<button id="mc">${_('Change file', '換檔案')}</button>` : ''}</div>`;
      const ask = () => $('#mf').click(); $('#mk').onclick = e => { const v = e.target.closest('[data-v]')?.dataset.v; if (!v) return; if (v === 'mine' && !m) return ask(); Store.cfg.tone = v; Store.saveCfg(); ui(); hear(); }; $('#mx').onclick = () => d.close(); $('#mh').onclick = hear; if (m) $('#mc').onclick = ask;
      $('#mf').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { await use(f); if (!d.open) return; await ui(); hear(); } catch (x) { console.warn('tone', x); toast(x.message === 'silent' ? _('There’s no sound in this file.', '這個檔案沒有聲音。') : x.message === 'size' ? _('This file is too big. Choose a shorter one.', '這個檔案太大，請選短一點的。') : _('This file can’t be used. Try an MP3, M4A or WAV.', '這個檔案不能用，請試 MP3、M4A 或 WAV。')); } };
    };
    d.onclose = () => { d.onclose = null; ac.close(); d.innerHTML = ''; done?.(); }; await ui(); d.showModal();
  }
  return { RATE, can, lefty, draw, sound, use, own, mode, choose };
})();
