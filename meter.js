// 投籃條：投籃者旁邊的一條，跟著出手動作往上填，出手那刻停住。投進就變綠、發光、出聲音
const Meter = (() => {
  const RATE = 48000, KEY = 'tcard-:meter', LO = .8, HI = .94, AFTER = 1.15, clamp = v => Math.max(0, Math.min(1, v)); // tcard- 開頭的不會被「刪除所有錄影」清掉
  const lead = q => q.r ? Math.max(.45, Math.min(1.1, q.r)) : .7; // 量得到出手時間就用真的
  const stop = q => q.m ? (LO + HI) / 2 : [.68, .6, .985][q.i ? Miss.depth(q.i) : 0]; // 短了停在下面，長了衝過頭

  // 影片裡有沒有得畫：要記到出手時球在哪裡
  const can = (s, q) => !!s.view && !!q.l?.length;
  // now：影片時間。x0, y0, W, H：影片在畫布上的位置。box：看得到的範圍 [x, y, 寬, 高]
  function draw(c, s, q, now, x0, y0, W, H, box) {
    const t = now - q.t, L = lead(q); if (!can(s, q) || t < -L - .15 || t > AFTER) return;
    const r = s.view.r * W / 100, bx = x0 + (s.view.cx + (q.o?.[0] || 0)) * W + q.l[1] * r, by = y0 + (s.view.cy + (q.o?.[1] || 0)) * H + q.l[2] * r, h = H * .25, w = h * .15, side = q.l[1] > 0 ? 1 : -1;
    let x = bx + side * h * .5; if (x < box[0] + w * 1.5 || x > box[0] + box[2] - w * 1.5) x = bx - side * h * .5; x = Math.max(box[0] + w * 1.5, Math.min(box[0] + box[2] - w * 1.5, x));
    const y = Math.max(box[1] + h * .56, Math.min(box[1] + box[3] - h * .56, by + h * .42)), top = y - h / 2, end = stop(q), v = t < 0 ? end * clamp(1 + t / L) ** 1.35 : end, won = q.m && t >= 0, pop = won ? Math.exp(-t * 7) : 0, a = clamp((t + L + .15) / .12) * clamp((AFTER - t) / .3);
    const pill = (g, X = x, Y = top) => { const hw = w / 2 + g, H2 = h + g * 2; c.beginPath(); c.roundRect ? c.roundRect(X - hw, Y - g, hw * 2, H2, hw) : c.rect(X - hw, Y - g, hw * 2, H2); };
    c.save(); c.beginPath(); c.rect(...box); c.clip(); c.globalAlpha = a; c.translate(x, y); c.scale(1 + pop * .16, 1 + pop * .16); c.translate(-x, -y);
    if (won) { const g = c.createRadialGradient(x, y, 0, x, y, h * .95), k = .28 + .5 * pop; g.addColorStop(0, `rgba(40,255,110,${k})`); g.addColorStop(1, 'rgba(40,255,110,0)'); c.fillStyle = g; c.fillRect(x - h, y - h, h * 2, h * 2); }
    pill(w * .2); c.fillStyle = 'rgba(8,10,12,.78)'; c.fill(); c.lineWidth = Math.max(1, w * .13); c.strokeStyle = won ? '#8dffb4' : 'rgba(255,255,255,.85)'; c.stroke();
    c.save(); pill(0); c.clip(); const f = c.createLinearGradient(0, top + h, 0, top);
    if (won) { f.addColorStop(0, '#0fae4b'); f.addColorStop(1, '#4dff8e'); } else if (t >= 0) { f.addColorStop(0, '#8b8f98'); f.addColorStop(1, '#d5d8de'); } else { f.addColorStop(0, '#ff8a2b'); f.addColorStop(1, '#ffe08a'); }
    if (!won) { c.fillStyle = 'rgba(45,230,110,.55)'; c.fillRect(x - w, top + h * (1 - HI), w * 2, h * (HI - LO)); }
    c.fillStyle = f; const V = won ? 1 : v; c.fillRect(x - w, top + h * (1 - V), w * 2, h * V); c.restore();
    if (!won) { c.fillStyle = '#fff'; c.fillRect(x - w * .75, top + h * (1 - v) - Math.max(1, w * .1), w * 1.5, Math.max(2, w * .2)); }
    if (won && t < .6) { const p = t / .6; pill(h * .22 * p); c.globalAlpha = a * (1 - p); c.lineWidth = w * .3 * (1 - p); c.strokeStyle = '#5dff9a'; c.stroke(); for (let i = 0; i < 12; i++) { const n = i / 12 * 6.283 + .4, d = h * (.3 + .55 * (1 - (1 - p) ** 2)), z = w * .16 * (1 - p); c.beginPath(); c.arc(x + Math.cos(n) * d * .75, y + Math.sin(n) * d, z, 0, 7); c.fillStyle = '#b6ffd0'; c.fill(); } }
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
  return { RATE, can, draw, sound, use, own, mode, choose };
})();
