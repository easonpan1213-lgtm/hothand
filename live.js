// 拍攝／匯入／手動／示範，共用同一個記錄畫面
const $ = (q, e = document) => e.querySelector(q);
const clock = s => { s = Math.floor(s); const m = Math.floor(s / 60) % 60, a = String(s % 60).padStart(2, '0'); return s >= 3600 ? `${Math.floor(s / 3600)}:${String(m).padStart(2, '0')}:${a}` : `${m}:${a}`; };
const areaName = (c, s) => s.x == null ? _('No location', '沒有位置') : zname(zoneOf(c, s.x, s.y));
// 依照實際站位自動分類這次練習
function autoDrill(s) {
  const c = COURTS[s.court] || COURTS.fiba, a = s.shots.filter(q => q.x != null), r = f => a.filter(f).length / a.length; if (!s.shots.length) return s.b?.length > 4 ? 'dr' : 'mix'; if (a.length < 3) return 'mix';
  if (r(q => Math.abs(q.x) < .8 && q.y > c.ft - .7 && q.y < c.ft + .9) >= .7) return 'ft'; if (r(q => isThree(c, q.x, q.y)) >= .7) return '3pt';
  if (r(q => zoneOf(c, q.x, q.y) === 'rim') >= .7) return 'rim'; if (r(q => !isThree(c, q.x, q.y) && zoneOf(c, q.x, q.y) !== 'rim') >= .7) return 'mid'; return 'mix';
}
const mm = m => m ? _('Make', '命中') : _('Miss', '沒進');
const Live = (() => {
  const LANE = () => _('Baseline left|Baseline right|Free throw right|Free throw left', '底線左|底線右|罰球線右|罰球線左').split('|');
  let L = null; const CANVOICE = !!(self.SpeechRecognition || self.webkitSpeechRecognition);
  const snd = () => Store.cfg.sound ? _('Sound on', '音效開') : _('Sound off', '音效關');
  const say = t => { const m = $('#msg'); if (m) { m.hidden = !t; m.textContent = t || ''; } };

  function beep(ok) {
    if (!Store.cfg.sound || !L?.audio) return; const a = L.audio, t = a.currentTime;
    (ok ? [660, 990] : [240]).forEach((f, i) => { const o = a.createOscillator(), g = a.createGain(); o.type = ok ? 'triangle' : 'square'; o.frequency.value = f; g.gain.setValueAtTime(ok ? .5 : .18, t + i * .12); g.gain.exponentialRampToValueAtTime(.001, t + i * .12 + .25); o.connect(g).connect(a.destination); o.start(t + i * .12); o.stop(t + i * .12 + .26); });
  }

  const blank = src => ({ id: uid('s'), start: Date.now(), secs: 0, drill: 'mix', auto: 1, player: Store.cfg.player, place: '', tags: [], note: '', src, court: Store.cfg.court, shots: [] });
  function open(src, extra = {}) {
    const c = Store.cfg;
    L = { src, step: 'run', secs: 0, run: false, spot: null, undo: [], trail: [], ring: [], side: src === 'camera' && Duo.joining(), s: blank(src), ...extra };
    try { L.audio = new (self.AudioContext || self.webkitAudioContext)(); L.audio.resume(); } catch {}
    const el = $('#live'); el.hidden = false; el.className = src === 'manual' ? 'manual' : L.side ? 'side' : ''; L.tries = 0; document.body.style.overflow = 'hidden';
    el.innerHTML = `<div class="bar1"><span id="clock" class="num">0:00</span><select id="camSel" aria-label="${_('Choose camera', '選擇鏡頭')}" hidden></select><button id="bVoice" aria-pressed="false" hidden>${_('Voice', '語音')}</button><button id="bDuo" hidden></button><button id="bCal" hidden>${_('Re-align', '重新對準')}</button><button id="bSnd">${snd()}</button><button id="bPick" ${src === 'file' ? '' : 'hidden'}>${_('Change video', '換影片')}</button><button id="bX" ${src === 'manual' ? 'hidden' : ''} aria-label="${_('Close', '關閉')}">✕</button></div>
    <div id="stage"><video id="vid" playsinline muted hidden></video><canvas id="ov"></canvas><canvas id="loupe" width="150" height="150" hidden></canvas><p id="msg" hidden></p></div>
    <div id="side"><div id="readyBox" hidden></div><div id="calBox" hidden><p id="calTxt"></p><div class="ctl"><button id="calBack"></button><button id="calOk"></button></div></div>
    <div id="runBox"><div id="score"><b class="num" id="sN">0/0</b><b class="num p" id="sP">–</b><span class="mut" id="sD"></span></div><div id="crew"></div><div id="last"></div><div class="mm"><button id="bOut">${_('Miss', '沒進')}</button><button id="bIn">${_('Make', '進')}</button></div><div class="ctl"><button id="bUndo" disabled>${_('Undo', '復原')}</button><button id="bPause">${_('Pause', '暫停')}</button><button id="bEnd">${_('Finish', '結束')}</button></div></div></div>`;
    $('#bIn').onclick = () => manual(1); $('#bOut').onclick = () => manual(0); $('#bUndo').onclick = undo;
    $('#bPause').onclick = () => pause(L.run); $('#bEnd').onclick = finish; $('#calOk').onclick = calNext;
    $('#calBack').onclick = () => { if (L.step === 'lane') { L.step = 'rim'; calUI(); } else if (L.began) startRun(); else find(); };
    $('#bDuo').onclick = () => { if (!Duo.on) Duo.pair(); }; Duo.changed();
    $('#bCal').onclick = () => find(_('Re-aligning…', '重新對準中…'));
    $('#bPick').onclick = () => $('#pick').click(); $('#bX').onclick = close; if (src === 'manual') $('#bVoice').hidden = !CANVOICE || !!Coach.next;
    $('#bVoice').onclick = voice; $('#bSnd').onclick = e => { c.sound = !c.sound; Store.saveCfg(); e.target.textContent = snd(); };
    const st = $('#stage'); st.onpointerdown = down; st.onpointermove = move; st.onpointerup = st.onpointercancel = () => { if (L) { L.drag = -1; $('#loupe').hidden = true; } };
    if (src !== 'file' && !L.side) Coach.begin(L); L.last = performance.now(); L.tick = setInterval(tick, 250);
    awake();
  }
  const awake = () => navigator.wakeLock?.request('screen').then(w => { if (L) L.wake = w; else w.release(); }).catch(() => {});
  // 切到別的 App 或鎖定螢幕再回來：螢幕恆亮要重新要求；鏡頭被系統關掉就重開
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !L || L.src !== 'camera' || !L.ms) return; awake();
    if (L.ms.getVideoTracks()[0]?.readyState === 'ended') camera(); else $('#vid')?.play().catch(() => {});
  });
  function tick() {
    const n = performance.now(); const film = L.src === 'camera' && L.step === 'find' && L.rec?.state === 'recording'; if ((L.run || film) && L.src !== 'file') L.secs += (n - L.last) / 1000; L.last = n; $('#clock').textContent = clock(L.secs); $('#live').classList.toggle('rec', L.run || film);
    if (L.s.rec && n - (L.kept || 0) > 15000) { L.kept = n; keep(true); } // 網頁突然被關掉也留得住這次練習
    if (L.reel) keepUp(); if (L.src !== 'manual') draw(); if (L.src === 'camera') retry(); Coach.tick(L);
  }
  function pause(on) {
    L.run = !on; if (L.src === 'camera' && !L.side) Duo.run(!on); $('#bPause').textContent = on ? _('Resume', '繼續') : _('Pause', '暫停');
    if (L.src === 'file') $('#vid').playbackRate = L.rate ||= 1; if (L.src === 'file') on ? $('#vid').pause() : $('#vid').play().catch(() => {});
    if (on && L.step === 'run') say(_('Paused', '已暫停')); else say('');
  }

  // ---- 來源 ----
  async function camera(id) {
    if (!navigator.mediaDevices?.getUserMedia) return noCam(_('This browser can’t use the camera. Open this page in Safari or Chrome on your phone.', '這個瀏覽器不能使用鏡頭。請用手機的 Safari 或 Chrome 開啟這個網頁。'));
    let ms; const size = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, min: 24 } };
    try { ms = await navigator.mediaDevices.getUserMedia({ video: id ? { deviceId: { exact: id }, ...size } : { facingMode: { ideal: 'environment' }, ...size } }); }
    catch (e) {
      if (e.name === 'OverconstrainedError') ms = await navigator.mediaDevices.getUserMedia({ video: true }).catch(() => null);
      if (!ms) return noCam(e.name === 'NotFoundError' ? _('No camera found. Check that your external camera is plugged in.', '找不到鏡頭，請確認外接鏡頭已接上。') : e.name === 'NotReadableError' ? _('Another app is using the camera. Close it, then try again.', '鏡頭正被其他程式使用，請先關掉它。') : _('If you just allowed the camera, try again. The camera doesn’t work inside the Claude app, so open this page in Safari or Chrome on your phone.', '剛按過允許的話請再按一次。在 Claude App 裡不能用鏡頭，請改用手機的 Safari 或 Chrome 開啟這個網頁。'));
    }
    if (!L) open('camera');
    L.ms?.getTracks().forEach(t => t.stop()); L.ms = ms;
    const v = $('#vid'); v.srcObject = ms; await v.play().catch(() => {});
    const cur = ms.getVideoTracks()[0].getSettings().deviceId, list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'), sel = $('#camSel');
    if (!L) return; sel.hidden = list.length < 2; sel.innerHTML = list.map((d, i) => `<option value="${h(d.deviceId)}" ${d.deviceId === cur ? 'selected' : ''}>${h(d.label || _('Camera ', '鏡頭 ') + (i + 1))}</option>`).join('');
    sel.onchange = () => { stopRec(); camera(sel.value); };
    ms.getVideoTracks()[0].onended = () => { if (L) { pause(true); say(_('The camera disconnected. Choose a camera again.', '鏡頭中斷了，請重新選擇鏡頭。')); } };
    if (L.saves) part(); begin(v);
  }
  // 錄到一半換了鏡頭：前面那段先存成一次練習，影片和時間才對得上，接著開始新的一次
  function part() { const s = L.s; s.secs = Math.max(1, Math.round(L.secs)); s.drill = autoDrill(s); if (L.tier) s.tier = L.tier; if (worth(s)) { Store.save(s); toast(_('Saved the first part. This is a new workout.', '前面那段已經存好，這是新的一次練習。')); } const crew = s.who && { who: Who.recent(L.s) }; if (crew) { Who.settle(s); Who.keepPics(s, L.pics || new Map()); Store.save(s); } Object.assign(L, { s: Object.assign(blank('camera'), crew), pics: null, secs: 0, saves: null, rec: null, recT: null, undo: [], trail: [], q: null, spots: null, fresh: true }); Coach.moved(L); }
  function noCam(t) {
    if (L) { say(t); return; } const d = $('#dlg');
    d.innerHTML = `<h2>${_('The camera is off', '鏡頭沒有開啟')}</h2><p style="margin-top:10px">${h(t)}</p><div class="acts"><button class="pri" id="n1">${_('Try again', '再試一次')}</button><button id="n2">${_('Import a video', '匯入影片')}</button><button id="n3">${_('Count by hand', '手動計數')}</button><button id="n4">${_('Close', '關閉')}</button></div>`;
    $('#n1').onclick = () => { d.close(); camera(); }; $('#n2').onclick = () => { d.close(); $('#pick').click(); }; $('#n3').onclick = () => { d.close(); manualMode(); }; $('#n4').onclick = () => { Coach.next = null; d.close(); }; d.showModal();
  }
  // old：重新分析之前錄的那次練習
  async function file(f, old) {
    if (L) close(); $('#dlg').open && $('#dlg').close(); // 換影片：先關掉原本那支
    open('file', { file: f, old }); if (old) Object.assign(L.s, { start: old.start, player: old.player, place: old.place, tags: old.tags, note: old.note, court: old.court }, old.who && { who: old.who.filter(w => w?.c?.length).map(w => ({ p: w.p, c: w.c.slice() })) }); const v = $('#vid'); v.src = L.url = URL.createObjectURL(f); v.hidden = false; say(_('Loading video…', '讀取影片中…')); const l = L;
    const ok = await new Promise(r => { v.onloadeddata = () => r(true); v.onerror = () => r(false); v.load(); });
    if (L !== l) return; if (!ok) { close(); return toast(_('This video format can’t be played. Use MP4 or MOV.', '這個影片格式無法播放，請改用 MP4 或 MOV。')); }
    await new Promise(r => { v.onseeked = r; setTimeout(r, 1500); v.currentTime = .01; }); const reel = await Reel.open(f, v); if (L !== l) return reel?.close(); L.reel = reel; v.onended = finish; say(''); begin(v);
  }
  // 示範：每種動作各來一次
  const DEMO = [{ k: 'set', to: [-.6, 4.9] }, { k: 'pull', from: [2.6, 6.8], to: [1.4, 5], n: 2 }, { k: 'layup', from: [-3, 6], to: [-.75, .75], n: 4, hand: -1 }, { k: 'set', to: [-3.6, 6.2] }, { k: 'float', from: [1.5, 7], to: [.9, 3], n: 3 }, { k: 'move', from: [-4, 4], to: [2, 4.6], n: 3 }, { k: 'layup', from: [3.4, 6.4], to: [.75, .75], n: 4 }, { k: 'set', to: [4.4, 2.6] }];
  function demo() {
    open('demo', { gym: new DemoGym(960, 540, { seed: 17586, spread: .5, noise: 3, plays: DEMO }) });
    const cv = L.gym.cv; $('#stage').prepend(cv); L.el = cv; L.rec = null;
    L.gym.step(1 / 60); begin(cv); 
  }
  function manualMode() { open('manual'); $('#ov').remove(); $('#vid').remove(); L.run = true; court(); if (!L.c) say(_('Tap where you shot from, then Make or Miss. The spot is optional.', '先點你站的位置，再按進或沒進。可以不點位置。')); }
  function court() { const st = $('#stage'); $('.court', st)?.remove(); st.insertAdjacentHTML('afterbegin', courtSVG(L.s.shots, { mode: 'dot', court: L.s.court, mark: L.spot })); }

  const size = () => L.el.videoWidth ? [L.el.videoWidth, L.el.videoHeight] : [L.el.width, L.el.height];
  function begin(el) {
    Pose.load().catch(e => console.warn('pose', e)); // 對準籃框的時候先載入骨架模型
    L.el = el; el.hidden = false; const [w, hh] = size(); L.asp = w / hh;
    L.pw = 960; if (w < 960 || L.asp < 1) L.pw = Math.min(w, L.asp < 1 ? 720 : 960);
    const l = L; L.eng ||= Engine.start(o => L === l && got(o), () => { if (L !== l) return; L.eng = Engine.start(o => L === l && got(o), null, false); if (L.step === 'run' && !L.ending) { drift(); startRun(); } }, L.src !== 'demo'); // 先開好，按開始才不用等
    if (L.side && !Duo.on) Duo.join(L); else find(); if (!L.loop) { L.loop = 1; loop(); }
  }

  // ---- 自動對準：找籃框，再讓球場線貼合地上的白線 ----
  function find(t, at) { // at：匯入的影片從哪個時間開始重找，沒給就是看到的地方
    L.step = 'find'; L.run = false; L.tries = 0; L.seen = []; L.spotted = L.maybe = null; L.asks = L.askAt = 0; L.rim = L.lane = null; L.det = null; $('#calBox').hidden = true; if (!L.side) $('#readyBox').hidden = true; $('#runBox').hidden = !L.began; $('#bCal').hidden = true;
    if (L.src === 'file' && L.began) { $('#vid').pause(); L.at = at ?? L.secs; }
    say(t || _('Looking for the hoop…', '正在找籃框…')); clearTimeout(L.ft); L.ft = setTimeout(seek, L.src === 'camera' ? 700 : L.began ? 250 : 60);
  }
  function grab() {
    const W = 960, H = Math.round(960 / L.asp), c = L.fc ||= document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(L.el, 0, 0, W, H); return [x.getImageData(0, 0, W, H).data, W, H];
  }
  // 依對準結果判斷這個位置測得到什麼。禁區幾乎沒入鏡或太近時，只相信命中判斷
  function tierOf(a, W, H) {
    if (!a?.good) return 'basic'; const c = a.cam, vis = a.lane.filter(p => p[0] > 0 && p[0] < W && p[1] > 0 && p[1] < H).length, yaw = Math.abs(c[4]);
    const far = Math.hypot(c[0], c[1]);
    if (far < 6 || vis < 2) return 'basic'; return yaw < .5 && far > 9 && vis > 2 ? 'full' : yaw < 1.1 ? 'wing' : 'spots';
  }
  // 匯入的影片要從頭開始看，但對準時用的是後面的畫面：手持只差一點就平移，轉動或剪接過就重找，開頭還沒拍到籃框就跳到看得到的地方
  async function rewind(f, a, W, H) {
    const v = $('#vid'), end = v.currentTime, go = async t => { v.currentTime = t; await new Promise(r => { v.onseeked = r; setTimeout(r, 1500); }); }, c = [(f.rim[0][0] + f.rim[1][0]) / 2, (f.rim[0][1] + f.rim[1][1]) / 2], wide = f.rim[1][0] - f.rim[0][0]; let weak = 0, n = 0;
    if (end < .03) return [f, a];
    for (let t = 0; t < end && t < 20; t += .4, n++) {
      await go(t); if (L?.step !== 'find') return null; const [px] = grab(), g = Vision.findHoop(px, W, H, c, wide); if (g) weak++;
      if (g?.hoop) { const d = [(g.rim[0][0] + g.rim[1][0]) / 2 - c[0], (g.rim[0][1] + g.rim[1][1]) / 2 - c[1]]; if (Math.hypot(...d) > 2.5) for (const p of new Set([...f.rim, ...(a?.rim || []), ...(a?.lane || [])])) { p[0] += d[0]; p[1] += d[1]; } return [f, a]; }
      const q = Vision.findHoop(px, W, H); if (q?.sure && q.hoop) return [q, realign(px, W, H, q.rim, a)]; if (f.tap) break;
    }
    await go(f.tap || weak > n / 2 ? 0 : end); return [f, a];
  }
  // 鏡頭轉了方向或剪接過，但人多半還站在原地：從上次對準的鏡頭位置再對一次，算出同一個地方就相信，除非重新找的明顯比較貼合
  function realign(px, W, H, rim, was) {
    const a = align(px, W, H, rim); if (!was?.good) return a; const c = was.cam, b = Vision.alignCourt(px, W, H, rim, COURTS[was.court], c);
    return b && (b.good || b.rate > .5) && Math.hypot(b.cam[0] - c[0], b.cam[1] - c[1]) < .5 && Math.abs(b.cam[2] - c[2]) < .4 && b.rate > (a?.good ? a.rate : 0) - .05 ? { ...b, good: true, court: was.court } : a;
  }
  async function lock(f, a, W, H) {
    const l = L; if (L.began && !f.tap && L.seen.length > 1 && !a?.good) { const wide = q => q.rim[1][0] - q.rim[0][0], k = Math.max(...L.seen.slice(-3).map(wide)) / wide(f); if (k > 1 && k < 1.5) { const m = (f.rim[0][0] + f.rim[1][0]) / 2; f = { ...f, rim: f.rim.map(p => [m + (p[0] - m) * k, p[1]]) }; } } // 影格模糊時籃框會量得偏窄
    if (L.src === 'file' && !L.began) { L.step = 'find'; clearTimeout(L.ft); const r = await rewind(f, a, W, H); if (L !== l || !r || L.step !== 'find') return; [, a] = r; f = { ...r[0], tap: f.tap }; }
    if (a?.good && !L.s.shots.length) L.s.court = a.court;
    const n = p => [p[0] / W, p[1] / H]; L.tier = tierOf(a, W, H); L.rim = (L.tier === 'basic' ? f.rim : a.rim).map(n); L.lane = L.tier === 'basic' ? null : a.lane.map(n); L.calibrated = true; L.lockT = performance.now(); L.step = 'ready'; L.acam = a?.good ? a.cam : null; if (a?.good) L.home = a; L.web = !!f.web; if (a?.good || f.tap || f.hoop && f.rim[1][0] - f.rim[0][0] > W * .017) L.sure = true;
    if (L.tier === 'basic' && L.est) guess(L.est);
    if (L.src === 'file' && !L.began) {
      if (!Pose.ready) { say(_('Preparing form analysis…', '準備姿勢分析中…')); await Promise.race([Pose.load().catch(() => {}), new Promise(r => setTimeout(r, 15000))]); } }
    if (L !== l || l.step !== 'ready') return; if (L.began) return startRun(); ready();
  }
  // 開始時對不到球場線，常常只是有人擋住：在背景每隔幾秒再看一次，連續兩次算出同一個位置就升級，之後的球就有投籃點
  function retry() {
    const l = L, n = performance.now(), fit = () => L === l && l.tier === 'basic' && !l.est && !l.ending && !l.side && !Duo.on && (l.step === 'ready' && $('#dlg')?.open !== true || l.step === 'run' && l.run && !l.det.busy);
    if (!fit() || l.asking || n < (l.askAt || 0)) return; l.asks = (l.asks || 0) + 1; l.askAt = n + (l.asks < 15 ? 2000 : 15000); if (l.asks > 60) return;
    const [px, W, H] = grab(), id = l.step + (l.run_ || 0); l.asking = true;
    Engine.line(px, W, H, plan()).then(r => {
      l.asking = false; if (!r?.a?.good || !fit() || id !== l.step + (l.run_ || 0)) return; const c = r.a.cam, p = l.spotted, [ox, oy] = l.step === 'run' ? off() : [0, 0], at = q => [(q[0][0] + q[1][0]) / 2 / W, (q[0][1] + q[1][1]) / 2 / H], [x, y] = at(r.f.rim), [u, v] = at(l.rim.map(z => [z[0] * W, z[1] * H]));
      l.spotted = c; if (Math.hypot(x - u - ox, (y - v - oy) / l.asp) > .02 || !p || Math.hypot(p[0] - c[0], p[1] - c[1]) > .8) return;
      const run = l.step === 'run'; lock(r.f, r.a, W, H); if (run) say(_('Court lines found. Shot spots are on from here.', '對到球場線了，接下來的球都有投籃點。'));
    }, e => { l.asking = false; l.askAt = n + 1e9; console.warn('line', e); });
  }
  // 測不到站位時，使用者可以選擇推估：先告訴我們鏡頭大概在哪裡
  function guess(spot) {
    const [px, W, H] = grab(), a = align(px, W, H, L.rim.map(p => [p[0] * W, p[1] * H]), spot);
    L.est = spot; L.tier = 'est'; L.lane = null; L.cam = a?.good ? a.cam : null; if (L.cam) L.rim = a.rim.map(p => [p[0] / W, p[1] / H]);
  }
  function askSpot() {
    const d = $('#dlg'), R = L.rim[1][0] - L.rim[0][0], far = .45 * .75 * Math.max(1, 1 / L.asp) / R; let p = L.est || [0, Math.round(Math.max(4, Math.min(13, far)) * 10) / 10];
    d.innerHTML = `<h2>${_('Where is your camera?', '你的鏡頭在哪裡？')}</h2><p style="margin:8px 0 14px">${_('Tap its spot on the court. Close is fine, within a step or two.', '在球場上點出鏡頭的位置，差一兩步沒關係。')}</p><div id="cm"></div><p class="mut sm" id="cmT" aria-live="polite" style="margin-top:10px"></p><div class="acts"><button class="pri" id="cmY">${_('Use this spot', '用這個位置')}</button><button id="cmN">${_('Cancel', '取消')}</button></div>`;
    const show = () => { const m = Math.hypot(...p).toFixed(1); $('#cm').innerHTML = camMap(camPin(p, '', true), '-84 0 824 616', _('Camera spot', '鏡頭位置')); $('#cmT').textContent = _(`About ${m} m from the hoop`, `離籃框約 ${m} 公尺`); };
    $('#cm').onclick = e => { const q = courtPoint($('#cm svg'), e), r = Math.hypot(...q); if (r < 3) return toast(_('That’s too close to the hoop to track shots.', '離籃框太近，沒辦法追蹤投籃。')); p = q; show(); };
    $('#cmY').onclick = () => { d.close(); if (L?.step !== 'ready') return; guess(p); ready(); }; $('#cmN').onclick = () => d.close(); show(); d.showModal(); d.scrollTop = 0;
  }
  // 沒有球場線可以佐證時，請使用者確認找到的真的是籃框；找不到就直說
  function panel(title, text, btns) {
    const b = $('#readyBox'); $('#runBox').hidden = $('#calBox').hidden = true; b.hidden = false; say('');
    b.innerHTML = `<h2>${title}</h2><p style="margin:10px 0 14px">${text}</p>${btns.map(([n], i) => i ? '' : `<button class="pri">${n}</button>`).join('')}<div class="ctl">${btns.slice(1).map(([n]) => `<button>${n}</button>`).join('')}</div>`;
    b.querySelectorAll('button').forEach((e, i) => e.onclick = btns[i][1]); draw();
  }
  const other = () => [_('Change video', '換影片'), () => $('#pick').click()];
  function confirmHoop() {
    panel(_('Is your hoop inside the circle?', '圈起來的是籃框嗎？'), _('hothand found something that looks like a hoop, but no court lines to confirm it.', '找到一個像籃框的東西，但沒有球場線可以確認。'),
      [[_('Yes, that’s the hoop', '對，是籃框'), () => { L.sure = true; ready(); }], [_('No', '不是'), lost]]);
  }
  function lost() {
    if (L.side) { L.step = 'form'; L.run = false; L.rim = L.lane = null; L.tries = 0; say(''); clearTimeout(L.ft); L.ft = setTimeout(() => L?.step === 'form' && find(), 6000); return; } // 看不到籃框也沒關係，照樣量姿勢
    L.step = 'tap'; L.run = false; L.rim = L.lane = null; clearTimeout(L.ft); const f = L.src === 'file';
    panel(_('No hoop found', '找不到籃框'), f ? _('Nothing can be tracked without a hoop in the video. If there is one, tap it on the picture.', '影片裡沒有籃框就沒辦法記錄。如果有拍到，請直接點畫面上的籃框。') : _('Point the camera at the hoop and look again, or tap the hoop on the picture.', '請把鏡頭對準籃框再找一次，或直接點畫面上的籃框。'),
      f ? [other(), [_('Look again', '再找一次'), () => find()]] : [[_('Record anyway', '先錄下來'), film], [_('Look again', '再找一次'), () => find()]]);
  }
  // 找不到籃框也照樣錄影，一邊繼續找；找到就開始記錄，找不到也能之後再分析
  function film() { L.began = true; $('#bX').hidden = true; L.run = false; record(); thumb(); scoreUI(); find(_('Recording. Still looking for the hoop…', '錄影中，同時繼續找籃框…')); }
  const crewOK = () => !L.c && !L.side && L.src !== 'demo'; // 遊戲和課表是一個人照順序練的
  // 開始前：告訴使用者這個位置測得到哪些數據
  function ready() {
    if (L.side) return L.sure ? startRun() : lost();
    L.step = 'ready'; L.run = false; say(''); $('#runBox').hidden = $('#calBox').hidden = true; if (!L.sure) return confirmHoop(); const b = $('#readyBox'), t = L.tier, W = 960, R = (L.rim[1][0] - L.rim[0][0]) * W, top = (L.rim[0][1] + L.rim[1][1]) / 2 * W / L.asp / R; b.hidden = false;
    const has = k => TIER[t].includes(k) || Duo.can(k);
    const head = { full: ['Great spot. It tracks everything.', '位置很好，全部都測得到'], wing: ['Good spot. Everything but form.', '位置不錯，除了姿勢都測得到'], spots: ['Tracks makes, shot spots, moves and dribbles', '測得到命中、站位、動作和運球'], est: ['Makes are tracked. Shot spots are estimated.', '命中會實測，投籃點用推估'], basic: ['This spot tracks makes, misses and dribbles', '這個位置測得到命中、沒進和運球'] }[t];
    const warn = R < 14 ? _('The hoop is very small in frame, so some shots may be missed. Move closer or use the 1x lens.', '籃框在畫面裡太小，有些球可能追不到。請靠近一點，或用 1 倍鏡頭。') : top < 5 ? _('There’s little room above the hoop, so high shots may be missed. Tilt up or move back.', '籃框上方空間太少，高弧度的球可能會漏掉。請往上仰或往後退。') : '';
    b.innerHTML = `<h2>${Duo.on ? _('Two phones are ready', '兩台都準備好了') : _(...head)}</h2><ul class="can">${Object.entries(CAN).map(([k, n]) => `<li class="${has(k) ? 'y' : 'n'}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="${has(k) ? 'M4 10.5l4 4 8-9' : 'M5 5l10 10M15 5L5 15'}"/></svg>${_(...n)}${t === 'est' && k === 'spots' ? _(' (estimated)', '（推估）') : ''}<span class="vh">${has(k) ? _(': yes', '：可以') : _(': no', '：不行')}</span></li>`).join('')}</ul>${warn ? `<p class="warn">${warn}</p>` : ''}${t === 'basic' ? `<div class="est"><p>${_('Want shot spots and heat zones? If you can see the whole paint, tap Adjust and drag the dots to its corners. Otherwise they can be estimated.', '想要投籃點和熱區嗎？看得到整個禁區的話，按「手動調整」把點拖到四個角最準。看不到的話，可以用推估的。')}</p><button id="rEst">${_('Estimate my spots', '推估投籃點')}</button></div>` : t === 'est' ? `<div class="est"><p>${_('Expect spots to be off by about half a metre to a metre. They get better after your first few shots.', '投籃點大約會差半公尺到一公尺，投幾球之後會更準。')}</p><div class="ctl"><button id="rEst">${_('Move camera spot', '改鏡頭位置')}</button><button id="rNo">${_('Don’t estimate', '不要推估')}</button></div></div>` : ''}${t === 'full' ? '' : `<p class="mut sm">${_('To track everything, set the camera at half court facing the hoop, with the whole paint and its lines in frame.', '想測到全部，請把鏡頭放在中線正對籃框，並拍到整個禁區和地上的線。')}</p>`}${L.src === 'camera' && Duo.on ? Duo.card() : ''}${L.src === 'demo' ? `<p class="mut sm">${_('This is a simulated gym. Tap Finish after a few shots.', '這是模擬畫面。看幾球後按「結束」。')}</p>` : ''}
    <button class="pri" id="rGo">${_('Start', '開始')}</button><div class="ctl"><button id="rRe">${_('Check again', '重新檢查')}</button><button id="rFix">${_('Adjust', '手動調整')}</button>${crewOK() ? `<button id="rWho" aria-pressed="${!!L.s.who}">${L.s.who ? _('Group: on', '多人：開') : _('Group', '多人一起投')}</button>` : ''}</div>${L.src === 'camera' && !Duo.on ? Duo.card() : ''}`;
    if ($('#rWho')) $('#rWho').onclick = () => Who.setup(L.s, () => L?.step === 'ready' && ready());
    $('#rGo').onclick = startRun; if ($('#rDuo')) $('#rDuo').onclick = Duo.pair; if ($('#rEst')) $('#rEst').onclick = askSpot; if ($('#rNo')) $('#rNo').onclick = () => { L.est = L.cam = null; L.tier = 'basic'; ready(); };
    $('#rRe').onclick = () => find(); $('#rFix').onclick = () => { L.step = 'rim'; calUI(); }; draw();
  }
  const plan = near => ({ courts: COURTS, own: L.s.court, all: L.src === 'file' ? ['fiba', 'old', 'nba', 'hs'] : ['fiba', 'old', 'nba'], near, one: L.began && L.s.shots.length > 0 }); // 記到球之後就不再換球場尺寸
  const align = (px, W, H, rim, near) => Vision.pickCourt(px, W, H, rim, plan(near));
  async function seek() {
    if (!L || L.step !== 'find') return; const l = L, again = ms => { l.ft = setTimeout(seek, ms); }; L.tries++;
    if (L.src === 'demo') L.gym.step(.2); // 示範的人先走動一下
    if (L.src === 'file' && (L.tries > 1 || L.began)) { const v = $('#vid'); L.at = L.began ? Math.min(v.duration - .05, L.at + (L.tries > 1 ? .1 : 0)) : Math.min(v.duration - .1, L.tries < 5 ? L.tries * .6 : L.tries * .618 % 1 * v.duration); await new Promise(r => { v.onseeked = r; setTimeout(r, 1500); v.currentTime = L.at; }); // 等畫面真的跳到那一格再看
      if (L !== l || l.step !== 'find') return; }
    const [px, W, H] = grab(), f = Vision.findHoop(px, W, H);
    if (f?.sure) {
      const p = L.seen.at(-1); if (p && Math.hypot(p.rim[0][0] - f.rim[0][0], p.rim[0][1] - f.rim[0][1]) > 14 && !(L.src === 'file' && f.web)) L.seen = []; L.seen.push(f); const n = L.seen.length;
      if (n > 1 || L.src === 'file') {
        let a = realign(px, W, H, f.rim, L.home);
        if (a?.good && L.src === 'camera') { const p = L.spotted; L.spotted = a.cam; if (!p || Math.hypot(p[0] - a.cam[0], p[1] - a.cam[1]) > .8) a = null; } // 連續兩次算出同一個鏡頭位置才相信
        if (!a?.good && n > 6 && !f.hoop && f.score < 1 && !L.began) return lost(); // 不太像籃框，又沒有球場線可以佐證
        if (a?.good || n > (L.began && L.tier === 'basic' ? 1 : L.src === 'file' && !L.began ? 12 : 6) || L.src === 'file' && L.tries > 20) return lock(f, a, W, H); // 本來就測不到站位的影片，跟丟後找到籃框就馬上接著看
        say(_('Found the hoop. Lining up the court…', '找到籃框了，正在對準地上的線…'));
      }
    } else if (f?.hoop && L.src === 'camera' && !L.side && near(f) && L.maybe.n > 4) { return lock({ ...f, hoop: false }, align(px, W, H, f.rim), W, H); // 像籃框，但畫面裡還有別的也像：一直在同一個地方就先圈起來，請使用者確認
    } else if (L.src === 'file' && L.began && $('#vid').currentTime > $('#vid').duration - .12) { return finish(); // 後面都沒有籃框了
    } else if (L.tries > 6) {
      say(L.rec?.state === 'recording' ? _('Recording, but the hoop isn’t found. Tap the hoop on screen to start counting.', '錄影中，但還沒找到籃框。點一下畫面上的籃框就會開始計算。') : _('Get the hoop and the paint in frame. Still not found? Tap the hoop on screen.', '把籃框和禁區拍進畫面。還是找不到的話，點一下畫面上的籃框。'));
      if (L.tries > 14 && !L.began) return lost();
    }
    again(L.src === 'camera' ? L.tries > 20 ? 1500 : 450 : 80);
  }
  function tapHoop(ev) {
    if (!L.el) return;
    const p = toImg(ev), [px, W, H] = grab(), q = [p[0] * W, p[1] * H], f = Vision.findHoop(px, W, H, q), r = W * .015;
    clearTimeout(L.ft); const rim = f && f.score > .05 ? f.rim : [[q[0] - r, q[1]], [q[0] + r, q[1]]]; const a = align(px, W, H, rim);
    lock({ rim, tap: 1 }, a, W, H);
  }

  // ---- 校正 ----
  function calUI() {
    $('#calBox').hidden = false; $('#readyBox').hidden = $('#runBox').hidden = true; L.run = false; say('');
    if (L.step === 'rim') { $('#calTxt').textContent = _('Drag the two dots to the left and right edges of the rim.', '把兩個圓點拖到籃框的左緣和右緣。'); $('#calOk').textContent = _('Next', '下一步'); $('#calBack').textContent = L.calibrated ? _('Cancel', '不改了') : _('Auto-align', '自動對準'); }
    else {
      const c = COURTS[L.s.court], [W, H] = [1000, 1000 / L.asp], rim = L.rim.map(p => [p[0] * W, p[1] * H]);
      if (!L.lane || L.rimMoved || L.lane.some(p => p[0] < 0 || p[0] > 1 || p[1] > 1)) L.lane = Vision.guessLane(rim, W, H, c).map(p => [Math.max(.02, Math.min(.98, p[0] / W)), Math.max(.02, Math.min(.98, p[1] / H))]);
      L.rimMoved = false; $('#calTxt').textContent = _('Drag the four dots to the corners of the paint. The white curve should sit on the three-point line.', '把四個圓點拖到禁區（油漆區）的四個角。白線要和地上的三分線重疊。'); $('#calOk').textContent = _('Done', '完成'); $('#calBack').textContent = _('Back', '上一步');
    }
    draw();
  }
  function calNext() {
    if (L.step === 'rim') { if (Math.hypot(L.rim[1][0] - L.rim[0][0], L.rim[1][1] - L.rim[0][1]) < .008) return say(_('The dots are too close together. Put one on each edge of the rim.', '兩個點太近了，請分別放在籃框左右緣。')); if (L.rim[0][0] > L.rim[1][0]) L.rim.reverse(); L.step = 'lane'; say(''); return calUI(); }
    const W = 960, H = W / L.asp, u = p => [p[0] * W, p[1] * H], k = Vision.solveCamera(L.rim.map(u), L.lane.map(u), W, H, COURTS[L.s.court]);
    L.est = L.cam = L.acam = null; L.tier = k && k.err < 9 && Math.hypot(k.c[0], k.c[1]) > 8 ? Math.abs(k.c[4]) < .5 ? 'full' : 'wing' : 'spots'; L.calibrated = true; L.lockT = performance.now(); L.sure = true; L.began ? startRun() : ready();
  }
  function startRun() {
    const W = L.pw, H = Math.round(W / L.asp), px = p => [p[0] * W, p[1] * H], rim = L.rim.map(px), basic = L.tier === 'basic' || L.tier === 'est';
    // 偵測器在背景，這裡只留畫面和紀錄要用的狀態，每分析完一格更新一次
    const R = Math.hypot(rim[1][0] - rim[0][0], rim[1][1] - rim[0][1]); L.det = { w: W, h: H, R, cx: (rim[0][0] + rim[1][0]) / 2, cy: (rim[0][1] + rim[1][1]) / 2, cam: null, lock: { dx: 0, dy: 0 }, base: [0, 0], path: null, busy: false };
    L.run_ = (L.run_ || 0) + 1; L.eng.init({ id: L.run_, fresh: L.run_ === 1 || !!L.fresh, W, H, tier: L.tier, rim, lane: L.lane && L.tier !== 'est' ? L.lane.map(px) : null, est: L.est, cam: L.cam || null, acam: L.acam || null, court: COURTS[L.s.court], web: L.web, side: L.side ? 1 : 0, net: L.side && L.net != null ? L.net : Store.cfg.net, place: SPOT.test(L.tier), men: !basic, all: L.src === 'file' ? 1 : 0 });
    L.fresh = false; L.eng.set({ pose: Pose.ready }); L.posed = Pose.ready; if (!L.s.shots.length) L.s.view = { cx: +((L.rim[0][0] + L.rim[1][0]) / 2).toFixed(4), cy: +((L.rim[0][1] + L.rim[1][1]) / 2).toFixed(4), r: +(R / W).toFixed(5), a: +L.asp.toFixed(4) };
    L.step = 'run'; L.began = true; $('#calBox').hidden = $('#readyBox').hidden = true; $('#runBox').hidden = false; $('#bCal').hidden = false; $('#bX').hidden = true; $('#bVoice').hidden = !CANVOICE || !!L.c; scoreUI();
    L.run = true; L.pc_ = null; L.sent = null; pause(false); L.ms_ = 0; L.n = 0; if (L.reel) L.fed = feed();
    if (L.side) { $('#readyBox').hidden = $('#bX').hidden = false; return; }
    Duo.score(L);
    if (L.src === 'camera' && !(L.rec?.state === 'recording' && L.rec.stream === L.ms)) record(); if (L.src !== 'demo') thumb();
    say(_('Recording. Just shoot.', '記錄中，直接投就好。')); clearTimeout(L.ht); const l = L; L.ht = setTimeout(() => L === l && L.step === 'run' && L.run && say(''), 5000);
  }
  function toImg(ev) { const r = $('#ov').getBoundingClientRect(), b = fit(r.width, r.height); return [(ev.clientX - r.left - b[0]) / b[2], (ev.clientY - r.top - b[1]) / b[3]]; }
  const fit = (w, hh) => { const a = L.asp || 16 / 9; return w / hh > a ? [(w - hh * a) / 2, 0, hh * a, hh] : [0, (hh - w / a) / 2, w, w / a]; };
  function down(ev) {
    if (L.src === 'manual') { const s = $('#stage .court'); if (s) { L.spot = courtPoint(s, ev); court(); say(zname(zoneOf(COURTS[L.s.court], ...L.spot))); } return; }
    if (L.side && (L.step === 'run' || L.step === 'form' && Duo.view?.box)) return Duo.aim(L, toImg(ev));
    if (L.step === 'find' || L.step === 'tap' || L.step === 'form') return tapHoop(ev); if (L.step === 'pair' || L.step === 'join') return;
    if (L.step === 'run') return; const p = toImg(ev), a = L.step === 'rim' ? L.rim : L.lane; let b = -1, d = .12;
    a.forEach((q, i) => { const e = Math.hypot(q[0] - p[0], (q[1] - p[1]) / L.asp); if (e < d) { d = e; b = i; } });
    if (b >= 0) { L.drag = b; L.off = [a[b][0] - p[0], a[b][1] - p[1]]; $('#stage').setPointerCapture(ev.pointerId); move(ev); }
  }
  function move(ev) {
    if (!(L?.drag >= 0) || L.step !== 'rim' && L.step !== 'lane') return; const p = toImg(ev), a = L.step === 'rim' ? L.rim : L.lane, cl = v => Math.max(0, Math.min(1, v));
    a[L.drag] = [cl(p[0] + L.off[0]), cl(p[1] + L.off[1])]; if (L.step === 'rim') L.rimMoved = true;
    const lo = $('#loupe'), c = lo.getContext('2d'), [w, hh] = size(), q = a[L.drag], z = w * .06; lo.hidden = false;
    lo.style.cssText = q[0] < .4 && q[1] < .5 ? 'left:auto!important;right:10px!important' : '';
    c.fillStyle = '#000'; c.fillRect(0, 0, 150, 150); c.drawImage(L.el, q[0] * w - z / 2, q[1] * hh - z / 2, z, z, 0, 0, 150, 150);
    c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(75, 55); c.lineTo(75, 95); c.moveTo(55, 75); c.lineTo(95, 75); c.stroke(); draw();
  }

  // ---- 逐格處理 ----
  function loop() {
    if (!L) return; const l = L, v = L.el, next = () => { if (L !== l) return; v.requestVideoFrameCallback ? v.requestVideoFrameCallback(on) : requestAnimationFrame(t => { if (L !== l) return; v.currentTime !== L.ct ? (L.ct = v.currentTime, on(t, { mediaTime: v.currentTime })) : next(); }); };
    const on = (now, m) => { if (L !== l) return; if (L.el === v) { Duo.tick(L, now / 1000); if (L !== l) return; frame(L.src === 'file' ? m.mediaTime : shotAt(now, m), m); } next(); };
    if (L.src !== 'demo') return next();
    const g = L.gym; let prev = 0, acc = 0;
    const run = t => { if (!L || L.gym !== g) return; requestAnimationFrame(run); if (!L.run) { prev = t; return; } acc += Math.min(.1, (t - (prev || t)) / 1000); prev = t; if (acc > 1 / 30) { acc = Math.min(acc - 1 / 30, .05); g.step(1 / 30); frame(g.t); } };
    requestAnimationFrame(run);
  }
  // 鏡頭拍到這一格的時間。頁面忙的時候回呼會晚到，用回呼的時間算球速會不準
  function shotAt(now, m) {
    if (m.captureTime > now - 500 && m.captureTime <= now + 50) return m.captureTime / 1000;
    const n = now / 1000, q = L.mt; L.mt = m.mediaTime; if (!(q != null && m.mediaTime > q && m.mediaTime - q < .5)) { L.mb = null; return n; }
    L.mb = L.mb == null || Math.abs(n - m.mediaTime - L.mb) > .15 ? n - m.mediaTime : Math.min(L.mb + .0002, n - m.mediaTime); return m.mediaTime + L.mb;
  }
  // 送一格去分析。畫面本身由瀏覽器直接播放，不等這裡
  function frame(t, m) {
    if (!L.run || L.step !== 'run' || L.reel) return;
    const [w, hh] = size(); if (Math.abs(w / hh - L.asp) > .05) { L.trail = []; return begin(L.el); }
    if (!L.posed && Pose.ready) L.eng.set({ pose: L.posed = true });
    if (L.src === 'file') { if (!pace(t, m)) return; const p = L.pc_; if (L.eng.frame(L.el, t)) { p.t = t; L.secs = t; } return; }
    if (L.sent != null && t <= L.sent) return; // 同一格
    const d = L.cam_ ? t - L.cam_ : 0; L.cam_ = t; if (d > 0 && d < .2) L.gap_ = L.gap_ ? L.gap_ + (d - L.gap_) * .05 : d;
    if (L.gap_ < .024 && L.sent != null && t - L.sent < .025) return; // 60 fps 的鏡頭隔一格分析一次：偵測是照 30 fps 調的，也比較不會發燙
    if (!L.eng.frame(L.el, t)) return; if (L.sent != null && L.src === 'camera') { const q = L.q ||= { n: 0, miss: 0 }, g = t - L.sent; if (g < 1) { q.n++; if (g > .05) q.miss += Math.round(g * 30) - 1; } } L.sent = t;
  }
  // 匯入的影片能自己解碼時：從現在的位置起照順序一格一格送去分析，畫面播到哪裡就看到哪裡，一格都不漏
  async function feed() {
    const l = L, id = L.run_, v = $('#vid'), on = () => L === l && l.run_ === id && l.step === 'run' && l.reel, to = () => l.ending ? l.until : v.ended ? 1e9 : v.currentTime + .05; let last = v.currentTime;
    l.hold = false; l.fedT = performance.now();
    try {
      for await (const q of l.reel.from(last)) {
        let sent = false; try {
          while (on() && !(sent = (l.run || l.ending) && l.eng.wait < 12 && q.t <= to() && l.eng.frame(q.f, q.t, q.r))) { if (l.ending && q.t > to()) return; await new Promise(r => setTimeout(r, 6)); }
        } finally { if (!sent) q.f.close(); }
        if (!sent) return; last = l.secs = q.t; l.fedT = performance.now(); if (!l.posed && Pose.ready) l.eng.set({ pose: l.posed = true });
      }
    } catch (e) { if (on()) unreel(e, last); }
  }
  // 解碼到一半壞掉：改看播放中的畫面，從看到的地方接下去
  function unreel(e, t) { console.warn('reel', e); const v = $('#vid'); L.reel?.close(); L.reel = L.fed = null; if (L.ending) return; L.hold = false; L.pc_ = null; v.currentTime = t; if (L.run) v.play().catch(() => {}); }
  function keepUp() {
    if (L.step !== 'run' || !L.run || L.ending) return; const v = $('#vid'), lag = v.currentTime - L.secs;
    if (performance.now() - L.fedT > 8000 && lag > .3) unreel('stuck', L.secs); else Reel.pace(v, L, lag);
  }
  // 一格分析完了
  function got(o) {
    if (o.id !== L.run_ || L.step !== 'run') return; const t = o.t; L.n++; if (o.ms) L.ms_ += (o.ms - L.ms_) * .05; upd(o);
    for (const r of o.men || []) L.ring.push(r); while (L.ring.length && (L.ring[0].t < t - 3.2 || L.ring[0].t > t)) L.ring.shift();
    if (o.beats) dribble(o.beats); if (o.shot) auto(o.shot, t); if (o.spots) spots(o.spots); if (o.why) why(o.why); if (L.ending) return;
    if (o.moved && L.n > 30) { L.trail = []; return find(_('The camera moved. Re-aligning…', '鏡頭動到了，重新對準中…'), t); }
    L.late = L.eng.wait > 6 ? (L.late || 0) + 1 : 0; // 一直追不上才算慢，偶爾忙一下排隊就好
    if (L.n > 90 && (L.eng.bg && L.src !== 'file' ? L.late > 45 : L.ms_ > (L.eng.bg ? L.reel ? 150 : 70 : 26)) && L.pw > 640 && L.src !== 'demo' && !o.busy) { L.pw = 640; drift(); return startRun(); } // 手機跑不動就降解析度
    draw();
  }
  function upd(o) { for (const k of ['R', 'cx', 'cy', 'cam', 'lock', 'base', 'busy']) L.det[k] = o[k]; L.det.path = o.path; }
  // 匯入的影片：分析跟得上就用正常速度播，跟不上才放慢。連續漏掉的格會倒回去補看，偶爾漏一格不影響判斷，不倒帶才不會頓。回傳 false 表示這格先不要處理
  function pace(t, m) {
    const v = $('#vid'), p = L.pc_ ||= { t, raw: t, ds: [], n: 0, miss: 0, back: 0, real: 0 }, d = t - p.t, r0 = t - p.raw; if (p.back && d <= 0) return false; p.raw = t;
    const pf = m?.presentedFrames, df = v.getVideoPlaybackQuality?.().droppedVideoFrames ?? 0, gone = pf == null || p.pf == null ? 1 : pf - p.pf - 1 + df - p.df; p.pf = pf; p.df = df; // 瀏覽器自己說漏了幾格
    if (!p.back && r0 > .003 && r0 < 1) { p.ds.push(r0); if (p.ds.length > 15) p.ds.shift(); }
    const one = p.ds.length ? [...p.ds].sort((a, b) => a - b)[p.ds.length >> 2] : 1 / 30, step = one * Math.max(1, Math.ceil(.024 / one)); // 影片一格多久；60 fps 以上的影片隔幾格看一次就夠
    if (d > 0 && d < step * .75 && !p.back) return false; const lost = d > .03 && d < 1 && p.real < (gone > 0 ? 12 : 3) ? Math.round(d / step) - 1 : 0; // 手機錄的影片格距本來就不固定：倒回去看過幾次都沒有，就不再當成漏格
    if (L.eng.wait > 18 && !p.hold) { p.hold = 1; v.pause(); const l = L, w = setInterval(() => { if (L === l && !L.ending && L.eng.wait > 4) return; clearInterval(w); p.hold = 0; if (L === l && L.run && L.step === 'run') v.play().catch(() => {}); }, 30); }
    if ((lost > 1 || lost > 0 && p.miss > 1) && !p.back) { p.back = t; p.miss += lost; v.currentTime = p.t + step * 1.3; return false; }
    if (p.back) { p.real = t > p.back - .004 ? p.real + 1 : 0; p.back = 0; } // 倒回去還是同一格，表示影片本來就沒有那幾格
    if (d <= 0 || d > 1) { p.t = t; return true; } p.n++; if (lost > 0) p.miss += lost;
    if (p.n >= 20) { const fit = L.ms_ ? step * 900 / L.ms_ : 1, r = Math.max(.2, Math.min(1, fit, p.miss > 2 ? L.rate * .75 : p.miss ? L.rate : L.rate * 1.25)); p.n = p.miss = 0; if (Math.abs(r - L.rate) > .04 || r === 1 && L.rate !== 1) v.playbackRate = L.rate = r; }
    return true;
  }
  // 鏡頭晃動的量（佔畫面比例）；重新開始偵測前先把籃框和球場線移到現在的位置
  const off = () => { const d = L.det, o = d?.lock; return d ? [((o?.dx || 0) + d.base[0]) / d.w, ((o?.dy || 0) + d.base[1]) / d.h] : [0, 0]; };
  function drift() { const [x, y] = off(); for (const a of [L.rim, L.lane]) a?.forEach(p => { p[0] += x; p[1] += y; }); }
  async function pose(e, shot) {
    const rim = shot.w > 3; if (!Pose.ready || !e.box || !(L.tier === 'full' || rim && SPOT.test(L.tier))) return; const live = L, det = { ...L.det }, tall = e.box.y1 - e.box.y0, by = new Map(), [bx, bY] = e.base, body = e.box.fx - bx, ball = { x: e.path[0].x - bx, y: e.path[0].y - bY };
    for (const r of L.ring) { const d = Math.abs(r.fx - body); if (r.t > e.t0 - 1.3 && r.t < e.t0 + .3 && d < tall * .4 && !(by.has(r.t) && by.get(r.t)[0] < d)) by.set(r.t, [d, r]); }
    const use = [...by.values()].map(q => q[1]); L.ring = L.ring.filter(r => !use.includes(r));
    const st = Math.max(1, Math.round(use.length / 22)), out = [], S = use.at(-1)?.s;
    try {
      for (let i = 0; i < use.length; i += st) { const p = await Pose.points(use[i].cv); out.push({ t: use[i].t, p: p.map(q => [use[i].x + q[0] * use[i].s, use[i].y + q[1] * use[i].s, q[2]]) }); }
      const who = Store.cfg.players.find(p => p.id === (live.s.who ? live.s.who[shot.u]?.p : live.s.player)), m = Duo.form(shot, Pose.measure(out, e.t0, who?.hand !== 'l', S));
      const ppm = det.cam && e.pos && !e.guess && Vision.view(det.cam, det.w, det.h, e.pos[0], e.pos[1], 0)[2]; if (ppm && m.jumpPx != null && m.jumpPx / ppm < .8) shot.j = Math.round(m.jumpPx / ppm * 100);
      if (rim) { const f = Moves.hand(out, e.t0, ball, S); if (f != null) shot.f = f; } // 上籃和拋投看左右手，不看跳投姿勢
      else if (m.release) shot.r = +m.release.toFixed(2); if (!rim && m.knee) shot.k = Math.round(m.knee); if (!rim && m.elbow) shot.e = Math.round(m.elbow);
      if (live.src !== 'demo' && Store.all[live.s.id]) Store.save(live.s);
      if (L === live && live.s.shots.at(-1) === shot) lastUI();
    } catch (x) { console.warn('pose', x); }
  }

  // ---- 推估站位：投了幾球之後修正鏡頭位置，前面的球一起更新 ----
  function spots(v) { for (const [t, p] of v) { const s = L.spots?.get(t); if (s && p) [s.x, s.y] = p.map(v => +v.toFixed(2)); } if (!L.ending) keep(); }

  // 沒進的原因晚一點才算好，補到那一球上
  function why(v) { for (const [t, k, a] of v) { const s = L.misses?.get(t); if (s) { s.i = k; if (a && s.x != null && L.det?.cam) try { Aim.put(s, L.det.cam, a); } catch (x) { console.warn('aim', x); } L.misses.delete(t); if (!L.ending && L.s.shots.at(-1) === s) lastUI(); } } if (!L.ending) keep(); }

  // ---- 運球 ----
  const at = t => +(L.src === 'file' || L.recT == null ? t : t - L.recT).toFixed(2), SPOT = /^(full|wing|spots)$/; // 這些鏡頭位置測得到站位，才分得出動作
  function dribble(times) { const b = times.map(at); if (b.join() === (L.s.b || []).join()) return; L.s.b = b; $('#sD').textContent = Moves.drib(b.length); }
  const worth = s => s.shots.length || s.b?.length > 4 || s.rec && s.secs > 4; // 只運球沒投籃也留著；有錄影的一律留著，可以之後再分析

  // ---- 這一球是誰投的：骨架算好才知道，晚一點補上 ----
  function who(e, shot) {
    if (!e.look || !Pose.ready || L.src === 'demo' || L.s.play) return; const live = L, s = L.s;
    const job = Who.read(e.look).then(r => { if (!r) return; shot.s = r.s; (live.pics ||= new Map()).set(shot, Who.photo(r)); if (s.who && s.shots.includes(shot) && !shot.uh) { Who.add(s, shot); Who.keepPics(s, live.pics); if (L === live && L.s === s && !L.ending) scoreUI(); } }).catch(x => console.warn('who', x)).finally(() => live.looks.delete(job));
    (live.looks ||= new Set()).add(job);
  }
  // 每個人現在幾投幾中。點一下可以選名字
  function crewUI() {
    const e = $('#crew'), s = L.s; if (!e) return; const on = (s.who || []).map((w, j) => w && Who.mine(s, j).length ? j : -1).filter(j => j >= 0), now = s.shots.at(-1)?.u;
    e.innerHTML = on.map(j => { const a = Who.mine(s, j); return `<button data-j="${j}" class="${j === now ? 'on' : ''}">${Who.face(s, j)}<span>${h(Who.name(s, j))}<b class="num">${a.reduce((x, q) => x + q.m, 0)}/${a.length}</b></span></button>`; }).join('');
    e.onclick = ev => { const b = ev.target.closest('[data-j]'); if (b) Who.ask(s, +b.dataset.j, () => { if (L?.s === s) keep(); }); }; Who.faces(s, e);
  }

  // ---- 記一球 ----
  function auto(e, t) {
    if (L.side) { L.trail = e.path; L.trailM = e.made ? 1 : 0; L.trailT = performance.now(); return Duo.sideShot(L, e); }
    const R = L.det.R, cx = L.det.cx, cy = L.det.cy, st = Math.max(1, Math.ceil(e.path.length / 45)), l = [];
    e.path.forEach((p, i) => { if (i % st === 0 || i === e.path.length - 1) l.push(Math.round((p.t - e.t0) * 100), Math.round((p.x - cx) / R * 100), Math.round((p.y - cy) / R * 100)); });
    const mv = e.mv || {};
    const s = { t: at(e.t0), m: e.made ? 1 : 0, c: +e.conf.toFixed(2), l };
    const v = L.s.view, o = L.det.lock || { dx: 0, dy: 0 }, d = [(cx + o.dx) / L.det.w - v.cx, (cy + o.dy) / L.det.h - v.cy]; if (Math.hypot(...d) > .002) s.o = d.map(n => +n.toFixed(4));
    if (e.pos) { s.x = +e.pos[0].toFixed(2); s.y = +e.pos[1].toFixed(2); if (e.guess) s.g = 1; }
    if (e.arc && /full|wing/.test(L.tier)) { s.a = Math.round(e.arc); s.p = +e.peak.toFixed(2); } if (e.jump != null) s.j = Math.round(e.jump * 100); if (e.drift != null) s.d = Math.round(e.drift * 100); if (mv.w) s.w = mv.w; else if (e.move != null) s.v = e.move ? 1 : 0; if (mv.n != null) s.n = mv.n;
    L.trail = e.path; L.trailB = e.base; L.trailM = s.m; L.trailT = performance.now(); add(s); who(e, s); pose(e, s); Duo.shot(L, e, s);
    if (L.det.cam && e.pos && SPOT.test(L.tier)) { L.s.hp = 1; try { Aim.put(s, L.det.cam); } catch (x) { console.warn('aim', x); } }
    if (!s.m) (L.misses ||= new Map()).set(e.t0, s);
    if (L.tier === 'est' && !L.cam) { (L.spots ||= new Map()).set(e.t0, s); }
  }
  function manual(m) {
    const s = { t: +(L.src === 'file' ? $('#vid').currentTime : L.recT != null ? performance.now() / 1000 - L.recT : L.secs).toFixed(2), m, c: 1, h: 1 };
    if (L.spot) [s.x, s.y] = L.spot; add(s);
  }
  function add(s) { L.s.shots.push(s); L.undo.push(() => L.s.shots.splice(L.s.shots.indexOf(s), 1)); beep(s.m); keep(); }
  function flip() { const s = L.s.shots.at(-1); if (!s) return; const old = Flag.snap(s); s.m ^= 1; s.c = 1; Flag.note(s, old); L.trailM = s.m; L.undo.push(() => { const o = Flag.snap(s); s.m ^= 1; s.c = old.c; Flag.note(s, o); }); beep(s.m); keep(); }
  function undo() { L.undo.pop()?.(); keep(); }
  function keep(quiet) { Coach.sync(L); L.s.secs = Math.round(L.secs); if (L.src !== 'demo' && worth(L.s)) Store.save(L.s); else if (L.src !== 'demo' && !L.s.rec && Store.all[L.s.id]) Store.remove(L.s.id); if (quiet !== true) scoreUI(); }
  function scoreUI() {
    Duo.score(L);
    const a = L.s.shots, m = a.reduce((x, s) => x + s.m, 0); $('#sN').textContent = `${m}/${a.length}`; $('#sP').textContent = pct(m, a.length); $('#bUndo').disabled = !L.undo.length; crewUI(); $('#bPick').hidden = L.src !== 'file' || a.length > 0; lastUI(); if (L.src === 'manual') court();
  }
  function lastUI() {
    const s = L.s.shots.at(-1), e = $('#last'); if (!s) { e.innerHTML = `<span class="mut">${_('Waiting for your first shot', '等你的第一球')}</span>`; return; }
    const c = COURTS[L.s.court], d = [Moves.title(c, s) || areaName(c, s), !s.m && Miss.title(s.i), s.n > 0 && Moves.drib(s.n), s.a && _(`Arc ${s.a}°`, `入射角 ${s.a}°`), s.r && _(`Release ${s.r}s`, `出手 ${s.r} 秒`)].filter(Boolean);
    e.innerHTML = `<span class="tag ${s.m ? 'i' : 'o'}">${mm(s.m)}</span>${s.c < .6 ? `<span class="tag q">${_('Not sure', '不確定')}</span>` : ''}<span>${h(d.join('　'))}</span><button id="bFlip">${_('Change to ' + (s.m ? 'miss' : 'make'), '改成' + (s.m ? '沒進' : '命中'))}</button>`; $('#bFlip').onclick = flip;
  }

  // ---- 疊圖 ----
  function draw() {
    const cv = $('#ov'); if (!cv || !L) return; const dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, hh = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hh * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr); }
    const c = cv.getContext('2d'), [bx, by, bw, bh] = fit(w, hh); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, hh); if (!L.asp) return;
    const P = p => [bx + p[0] * bw, by + p[1] * bh]; c.lineCap = c.lineJoin = 'round';
    if ((L.step === 'rim' || L.step === 'lane') && L.rim) {
      const pts = L.step === 'rim' ? L.rim : L.lane;
      if (L.step === 'lane') {
        const k = COURTS[L.s.court], H = Vision.homography(Vision.paint(k), L.lane);
        if (H) { const a = Math.asin(k.side / k.r), q = [[-k.side, -k.base]]; for (let i = -30; i <= 30; i++) q.push([k.r * Math.sin(a * i / 30), k.r * Math.cos(a * i / 30)]); q.push([k.side, -k.base]); c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); q.forEach((p, i) => { const z = P(Vision.project(H, ...p)); i ? c.lineTo(...z) : c.moveTo(...z); }); c.stroke(); }
      }
      c.strokeStyle = '#ff6b30'; c.lineWidth = 3; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(...P(p)) : c.moveTo(...P(p))); if (L.step === 'lane') c.closePath(); c.stroke();
      c.font = '700 14px "Noto Sans TC",sans-serif'; c.textAlign = 'center';
      pts.forEach((p, i) => { const q = P(p); c.beginPath(); c.arc(...q, 11, 0, 7); c.fillStyle = '#ff6b3055'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#fff'; c.stroke(); c.beginPath(); c.arc(...q, 2, 0, 7); c.fillStyle = '#fff'; c.fill(); const n = L.step === 'rim' ? _('Left|Right', '左緣|右緣').split('|')[i] : LANE()[i], y = q[1] + (L.step === 'lane' && i > 1 ? 30 : -18), x = q[0] + (L.step === 'rim' ? (i ? 22 : -22) : 0); c.lineWidth = 4; c.strokeStyle = '#000b'; c.strokeText(n, x, y); c.fillText(n, x, y); });
      return;
    }
    const who = L.side && Duo.view?.box; if (who) { const z = L.el.videoHeight, a = P([(who.x + who.s * .22) / L.el.videoWidth, (who.y + who.s * .1) / z]), b = P([(who.x + who.s * .78) / L.el.videoWidth, (who.y + who.s * .94) / z]); c.strokeStyle = '#fffb'; c.lineWidth = 2; c.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); } // 第二台正在看誰
    if (/find|tap|pair|join|form/.test(L.step) || L.step === 'run' && !L.det) return; const W = L.pw, H = W / L.asp, o = L.step === 'run' ? off() : [0, 0], M_ = p => P([p[0] + o[0], p[1] + o[1]]);
    const age = L.step === 'ready' ? 0 : (performance.now() - (L.lockT || 0)) / 1000;
    if (age < 5 && L.lane) { // 剛對準時閃一下球場線，讓人確認有沒有貼合
      const k = COURTS[L.s.court], M = Vision.homography(Vision.paint(k), L.lane), am = Math.asin(k.side / k.r), z = [[-k.side, -k.base]];
      for (let i = -30; i <= 30; i++) z.push([k.r * Math.sin(am * i / 30), k.r * Math.cos(am * i / 30)]); z.push([k.side, -k.base]);
      if (M) { c.globalAlpha = Math.min(1, 5 - age); c.strokeStyle = '#ff6b30'; c.lineWidth = 3; for (const g of [z, [...Vision.paint(k), Vision.paint(k)[0]]]) { c.beginPath(); g.forEach((p, i) => { const v = M_(Vision.project(M, ...p)); i ? c.lineTo(...v) : c.moveTo(...v); }); c.stroke(); } c.globalAlpha = 1; }
    }
    if (L.rim) { c.strokeStyle = '#ff6b30'; c.lineWidth = 3; c.beginPath(); c.moveTo(...M_(L.rim[0])); c.lineTo(...M_(L.rim[1])); c.stroke(); }
    if (L.step === 'ready' && !L.sure) { const a = P(L.rim[0]), b = P(L.rim[1]); c.strokeStyle = '#fff'; c.beginPath(); c.arc((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(26, (b[0] - a[0]) * 1.3), 0, 7); c.stroke(); }
    if (L.step !== 'run') return; const now = L.run && L.det.path, old = now ? 0 : (performance.now() - (L.trailT || 0)) / 1000, path = now || (old < 4 ? L.trail : []);
    const [bx0, by0] = now ? L.det.base : L.trailB || [0, 0], q = p => M_([(p.x - bx0) / W, (p.y - by0) / H]); c.globalAlpha = Math.min(1, 4 - old); drawTrail(c, path.map(q), 5); c.globalAlpha = 1;
  }

  // ---- 錄影（只存在這台裝置） ----
  function record() {
    stopRec(); if (!self.MediaRecorder || L.s.shots.length || L.saves) return; // 已經錄過就不重錄，才不會蓋掉前面的影片
    const type = [...(self.GestureEvent ? ['video/mp4'] : ['video/mp4;codecs=avc1.640028']), 'video/webm;codecs=vp8', 'video/mp4', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    try {
      const r = L.rec = new MediaRecorder(L.ms, { mimeType: type, videoBitsPerSecond: 2500000 }), id = L.s.id; let n = 0; L.saves = [];
      const saves = L.saves; r.ondataavailable = e => { if (e.data.size) saves.push(Clips.add(id, n++, e.data).catch(x => console.warn('clip', x))); };
      r.onerror = e => { console.warn('rec', e.error); toast(_('Recording stopped. Shots are still being counted.', '錄影中斷了，投籃還是會繼續記錄。')); };
      r.start(4000); L.recT = performance.now() / 1000; L.s.rec = 1; navigator.storage?.persist?.().catch(() => {});
    } catch (e) { console.warn('rec', e); L.rec = null; }
  }
  function stopRec() { const r = L?.rec; if (!r || r.state === 'inactive') return Promise.resolve(); return new Promise(ok => { r.onstop = ok; r.stop(); }); }
  function thumb() { const [w, hh] = size(), c = document.createElement('canvas'); c.width = 344; c.height = Math.round(344 * hh / w); c.getContext('2d').drawImage(L.el, 0, 0, c.width, c.height); Clips.thumb(L.s.id, c.toDataURL('image/jpeg', .7)).catch(() => {}); }

  // ---- 語音 ----
  function voice() {
    const b = $('#bVoice'); if (L.sr) { const r = L.sr; L.sr = null; r.stop(); b.textContent = _('Voice', '語音'); b.setAttribute('aria-pressed', false); return; }
    const r = new (self.SpeechRecognition || self.webkitSpeechRecognition)(); r.lang = _('en-US', 'zh-TW'); r.continuous = true; r.interimResults = false; L.sr = r;
    r.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) heard(e.results[i][0].transcript.toLowerCase()); };
    r.onerror = e => { if (/not-allowed|audio-capture|service/.test(e.error)) { if (L) L.sr = null; b.textContent = _('Voice', '語音'); toast(_('The microphone is off. If you just allowed it, try again, or use the buttons.', '麥克風沒有開啟。剛按過允許的話請再按一次；不行的話請用按鈕記錄。')); } };
    r.onend = () => { if (L?.sr === r) setTimeout(() => { try { L?.sr === r && r.start(); } catch {} }, 300); };
    r.start(); b.textContent = _('Listening', '聆聽中'); b.setAttribute('aria-pressed', true); say(_('Say “make”, “miss”, “undo”, “pause” or “resume”.', '說「進」「沒進」「復原」「暫停」「繼續」。'));
  }
  function heard(t) {
    if (/復原|取消|undo/.test(t)) return undo(); if (/暫停|pause/.test(t)) return pause(true); if (/繼續|resume/.test(t)) return pause(false);
    for (const w of t.match(/沒進|没进|沒有進|不進|沒中|miss|進|进|made|make|中/g) || []) {
      const m = /沒|没|不|miss/.test(w) ? 0 : 1, s = L.s.shots.at(-1);
      if (L.src !== 'manual' && s && !s.h && !s.sp && performance.now() - (L.trailT || 0) < 5000) { s.sp = 1; if (s.m !== m) flip(); else { s.c = 1; keep(); } } else manual(m);
    }
  }

  async function finish() {
    if (!L || L.ending) return; L.ending = true; L.run = false; const l = L, s = l.s; l.until = l.src === 'file' ? $('#vid').ended ? 1e9 : $('#vid').currentTime : 0; s.secs = Math.max(1, Math.round(l.secs));
if (l.eng && l.step === 'run') { say(_('Finishing up…', '正在看完最後幾格…')); if (l.fed) await Promise.race([l.fed, new Promise(r => setTimeout(r, 20000))]); const o = await l.eng.end(); if (L !== l) return; if (o) { if (o.id === l.run_) upd(o); if (o.beats) dribble(o.beats); if (o.shot) auto(o.shot, o.t); if (o.spots) spots(o.spots); if (o.why) why(o.why); } } // 等排隊的影格看完；最後一球剛投完影片就結束也會判斷
    if (l.looks?.size) await Promise.race([Promise.allSettled([...l.looks]), new Promise(r => setTimeout(r, 15000))]);
    if (!worth(s)) { await stopRec(); Clips.remove(s.id); close(); return toast(l.old ? _('Still no shots found. Your video is still saved.', '還是沒有找到投籃。影片還在，沒有被刪掉。') : _('No shots were recorded, so nothing was saved.', '這次沒有記到投籃，所以沒有儲存。')); }
    say(_('Saving…', '儲存中…')); await stopRec(); await Promise.all(l.saves || []);
    if (l.src === 'file') await Clips.add(s.id, 0, l.file).catch(() => toast(_('The video is too big for this device to keep. Your stats are saved.', '影片太大，這台裝置存不下。數據已經存好了。')));
    if (s.who) { Who.settle(s); if (!s.who.length) delete s.who; else Who.keepPics(s, l.pics || new Map()); } else if (l.pics) { const t = Who.guess(s); if (t) Live.maybe = { id: s.id, pics: l.pics }; }
    s.shots.forEach(q => delete q.sp); s.drill = autoDrill(s); if (l.tier) s.tier = l.tier; if (l.q?.n > 60) s.q = +(l.q.miss / (l.q.n + l.q.miss)).toFixed(3); // 現場漏掉的影格比例
    if (l.src === 'demo') Live.demoSession = s; else Store.save(s);
    if (l.old && !l.old.shots.length) Store.remove(l.old.id); // 原本那次是空的，用新的結果取代
    if (Clips.lost(s.id)) toast(_('This phone is out of space. Save the video now, before you close this page.', '手機空間不夠，影片還沒存好。請先按「儲存或傳送影片」，再關掉這一頁。'));
    if (s.shots.length && !l.old && !s.who && !Clips.lost(s.id)) Live.fresh = s.id; // 剛練完就播結束動畫
    close(); location.hash = l.src === 'demo' ? 'demo' : s.id; self.route?.();
  }
  function close() {
    if (!L) return; if (L.src === 'camera') Duo.end(L); L.eng?.stop(); clearInterval(L.tick); clearTimeout(L.ft); clearTimeout(L.ht); if (L.c) Coach.hush(); L.ms?.getTracks().forEach(t => t.stop()); const r = L.sr; L.sr = null; r?.stop(); L.wake?.release?.(); L.audio?.close?.(); L.reel?.close(); if (L.url) URL.revokeObjectURL(L.url);
    L = null; $('#live').hidden = true; $('#live').innerHTML = ''; document.body.style.overflow = '';
  }
  return { camera: () => camera(), file, demo, manual: manualMode, get on() { return !!L; }, get state() { return L; }, demoSession: null, fresh: null, maybe: null,
    find, ready, panel, keep, court, finish, add, beep, say, stop: () => { if (L) { clearTimeout(L.ft); L.run = false; L.step = 'join'; } } };
})();
