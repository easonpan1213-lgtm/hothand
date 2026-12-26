// 雙裝置：第二台手機掃 QR code 直接連到第一台（不經過任何伺服器），兩台各自分析，再把結果合併。
// 時間一律換算成第一台的時鐘；數據只在兩台裝置之間傳，影像不傳。
const Duo = (() => {
  const now = () => performance.now() / 1000, num = v => typeof v === 'number' && isFinite(v), mid = a => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };

  // ---- 配對碼：只留連線需要的幾個欄位，QR code 才夠小夠好掃 ----
  const HOST = /^[\w.:-]{3,60}$/, ICE = /^[\w+/-]{4,64}$/;
  function pack(sdp) {
    const g = r => (sdp.match(r) || [])[1] || '', fp = g(/a=fingerprint:sha-256 ([\dA-F:]+)/i).split(':').map(x => parseInt(x, 16));
    const c = [...sdp.matchAll(/a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gi)].map(m => [m[1], m[2]]).filter(m => !/^(fe80|127\.|::1$)/i.test(m[0])).sort((a, b) => a[0].includes(':') - b[0].includes(':')).slice(0, 5);
    return [g(/a=ice-ufrag:(\S+)/), g(/a=ice-pwd:(\S+)/), btoa(String.fromCharCode(...fp)).replace(/=+$/, ''), ...c.map(m => m.join('~'))].join('!');
  }
  // 掃到的內容不可信：每一欄都檢查過格式才用
  function unpack(code, answer) {
    const [u, p, f, ...c] = String(code).split('!'); let fp; try { fp = [...atob(f)].map(x => x.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase()); } catch { return null; }
    const hosts = c.map(x => x.split('~')).filter(([a, b]) => HOST.test(a) && /^\d{1,5}$/.test(b)).slice(0, 5); if (!ICE.test(u) || !ICE.test(p) || p.length < 22 || fp.length !== 32 || !hosts.length) return null;
    return ['v=0', 'o=- 1 1 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0', 'a=mid:0', 'a=ice-ufrag:' + u, 'a=ice-pwd:' + p, 'a=fingerprint:sha-256 ' + fp.join(':'), 'a=setup:' + (answer ? 'active' : 'actpass'), 'a=sctp-port:5000', 'a=max-message-size:262144',
      ...hosts.map(([a, b], i) => `a=candidate:${i + 1} 1 udp ${2122260223 - i * 256} ${a} ${b} typ host`), 'a=end-of-candidates', ''].join('\r\n');
  }
  const gather = pc => new Promise(ok => { const t = setTimeout(ok, 2500); if (pc.iceGatheringState === 'complete') return clearTimeout(t), ok(); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } }); });
  let lib = null; const qrLib = () => lib ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'qr.js'; s.onload = ok; s.onerror = () => { lib = null; no(new Error('qr')); }; document.head.append(s); });
  const qr = text => { const q = qrcode(0, 'L'); q.addData(text, 'Byte'); q.make(); return q.createSvgTag({ cellSize: 4, margin: 12, scalable: true }); };

  // ---- 連線 ----
  let N = null; // { pc, dc, side, on, off, peer }
  function drop(tell) { const n = N; N = null; if (!n) return; clearInterval(n.beat); n.dc?.close(); n.pc.close(); if (tell) changed(); }
  function make(side) { drop(); const n = N = { pc: new RTCPeerConnection(), side, on: false, off: 0, lag: 0, lags: [], sync: [], peer: {} }; n.pc.onconnectionstatechange = () => { if (N === n && n.on && /failed|closed/.test(n.pc.connectionState)) gone(n); }; return n; }
  function gone(n) { if (N !== n) return; drop(); if (n.side) sideUI(_('Connection lost', '連線中斷了')); else { toast(_('The second phone disconnected. This phone keeps recording on its own.', '第二台裝置斷線了，這台會自己繼續記錄。')); changed(); } }
  function wire(n, dc) {
    n.dc = dc; dc.onclose = () => gone(n);
    dc.onopen = () => {
      if (N !== n) return; n.on = true; n.seen = now(); let k = 0;
      n.beat = setInterval(() => { k++; if (now() - n.seen > 12) return gone(n); if (n.side) status(n); else if (k < 16 || k % 8 === 0) send({ k: 'ping', a: now() }); }, 250);
      if (n.side) Live.find(); else paired(n);
    };
    dc.onmessage = e => { if (N !== n || typeof e.data !== 'string' || e.data.length > 60000) return; let m; try { m = JSON.parse(e.data); } catch { return; } n.seen = now(); if (m && typeof m === 'object') (n.side ? sideGot : mainGot)(n, m); };
  }
  const send = m => { if (N?.on && N.dc.readyState === 'open') try { N.dc.send(JSON.stringify(m)); } catch (e) { console.warn('duo', e); } };

  // ================= 第一台 =================
  async function pair() {
    const L = Live.state; if (!L) return; L.run = false; L.step = 'pair'; clearTimeout(L.ft);
    const quit = () => { if (N && !N.on) drop(); Live.find(); };
    Live.panel(_('Add a second phone', '加入第二台裝置'), _('Making a code…', '產生配對碼中…'), [[_('Cancel', '取消'), quit]]);
    try {
      await qrLib(); const n = make(false); wire(n, n.pc.createDataChannel('hothand')); await n.pc.setLocalDescription(await n.pc.createOffer()); await gather(n.pc); if (N !== n || Live.state !== L || L.step !== 'pair') return;
      const code = pack(n.pc.localDescription.sdp); n.id = code.split('!')[0]; if (!unpack(code)) throw new Error('no address');
      Live.panel(_('Add a second phone', '加入第二台裝置'), `<span class="pairing" style="display:block">${_('1. Put both phones on the same Wi-Fi, or connect one to the other’s hotspot.', '1. 兩台連同一個 Wi-Fi，或其中一台連另一台的熱點。')}<br>${_('2. Scan this code with the second phone’s camera app.', '2. 用第二台的相機掃這個碼。')}<span class="qr">${qr(location.href.split('#')[0] + '#j=' + code)}</span>${_('3. The second phone then shows its own code. Hold it up to this phone’s camera.', '3. 第二台會顯示另一個碼，把它拿到這台的鏡頭前面。')}</span>`, [[_('Cancel', '取消'), quit]]);
      scan(L, n);
    } catch (e) { console.warn('pair', e); drop(); if (Live.state === L && L.step === 'pair') Live.panel(_('Couldn’t make a code', '無法產生配對碼'), _('Join a Wi-Fi network or turn on a hotspot, then try again.', '請先連上 Wi-Fi 或開熱點，再試一次。'), [[_('Try again', '再試一次'), pair], [_('Cancel', '取消'), () => Live.find()]]); }
  }
  function scan(L, n) {
    const cv = document.createElement('canvas'), x = cv.getContext('2d', { willReadFrequently: true }); let k = 0;
    const go = async () => {
      if (N !== n || n.on || Live.state !== L || L.step !== 'pair') return;
      const v = L.el, w = v.videoWidth, hh = v.videoHeight, s = Math.min(w, hh) * (k++ % 2 ? 1 : .6); cv.width = cv.height = 640;
      if (w && !n.wait) {
        x.drawImage(v, (w - s) / 2, (hh - s) / 2, s, s, 0, 0, 640, 640); const r = jsQR(x.getImageData(0, 0, 640, 640).data, 640, 640, { inversionAttempts: 'dontInvert' })?.data;
        if (r?.startsWith('HH1!')) {
          const [, id, ...rest] = r.split('!'), sdp = unpack(rest.join('!'), true);
          if (id !== n.id) Live.say(_('That code is from an earlier try. Scan the code on this phone again.', '那是舊的配對碼，請用第二台重新掃這台的碼。'));
          else if (sdp) { n.wait = true; Live.say(_('Got it. Connecting…', '收到，連線中…')); try { await n.pc.setRemoteDescription({ type: 'answer', sdp }); setTimeout(() => { if (N === n && !n.on) failed(L); }, 15000); } catch (e) { console.warn('answer', e); failed(L); } return; }
        }
      }
      setTimeout(go, 160);
    }; go();
  }
  function failed(L) { drop(); if (Live.state !== L || L.step !== 'pair') return; Live.panel(_('The phones can’t reach each other', '兩台裝置連不到對方'), _('Some gym and school Wi-Fi blocks this. Turn on the hotspot on one phone, connect the other to it, then try again.', '有些球館或學校的 Wi-Fi 會擋。請開其中一台的熱點，讓另一台連上，再試一次。'), [[_('Try again', '再試一次'), pair], [_('Use one phone', '只用這台'), () => Live.find()]]); }
  function paired(n) { const L = Live.state; send({ k: 'hi', court: Store.cfg.court, net: !!Store.cfg.net, lang: Store.cfg.lang }); if (L?.step === 'pair') { toast(_('Second phone connected.', '第二台已連線。')); Live.find(); } changed(); run(false, true); }
  const run = (on, first) => { if (N?.on && !N.side) send({ k: 'run', on: !!on, first: !!first }); };
  function changed() { const b = $('#bDuo'), L = Live.state; if (!L || L.side) return; if (b) { b.hidden = !(N?.on || L.duo); b.textContent = N?.on ? _('2 phones', '雙裝置') : _('Reconnect', '重新配對'); } if (N?.on) L.duo = true; if (L.step === 'ready' && L.sure) Live.ready(); }
  const can = k => !!N?.on && !N.side && (k === 'form' ? !!N.peer.body : /spots|arc/.test(k) ? /full|wing/.test(N.peer.tier) : false);
  function card() {
    if (N?.on) { const p = N.peer; return `<div class="est"><p>${_('Second phone connected.', '第二台已連線。')} ${p.hoop ? _('It sees the hoop and double-checks every shot.', '它看得到籃框，每一球都會再判斷一次。') : _('It can’t see the hoop, so it won’t check makes.', '它看不到籃框，所以不會幫忙判斷進球。')} ${p.body ? _('It can see you, so it measures your form.', '它看得到你，會測投籃姿勢。') : _('It can’t see a player yet.', '它還沒看到人。')}</p></div>`; }
    return `<div class="est" style="margin-top:12px"><p id="rDuoP">${_('Have another phone? Put it at the side to double-check makes and measure your form. It also keeps a replay of every shot’s motion.', '有第二台手機嗎？放在側面，可以再確認一次進球，也能測姿勢，還會存下每一球的動作回放。')}</p><button id="rDuo">${_('Add a second phone', '加入第二台裝置')}</button></div>`;
  }

  // 球落到籃框高度的時間：兩台用這個時間點來對球，比出手時間準
  const hoopT = (path, cy, R) => { let top = 0; path.forEach((p, i) => { if (p.y < path[top].y) top = i; }); return (path.slice(top).find(p => p.y > cy - .45 * R) || path.at(-1)).t; };
  const packShot = (e, d, tier) => ({ t0: e.t0, h: hoopT(e.path.slice(0, e.pre + 12), d.cy, d.R), made: e.made ? 1 : 0, conf: e.conf, pos: e.pos && !e.guess ? [e.pos[0], e.pos[1]] : null, tier, arc: e.arc || 0, peak: e.peak || 0, cam: /full|wing/.test(tier) && d.cam ? [...d.cam] : null, w: d.w, hh: d.h, cx: d.cx, cy: d.cy, R: d.R, path: e.path.slice(0, e.pre + 3).map(p => [p.t, p.x, p.y]) });
  const okShot = m => ['t0', 'h', 'conf', 'arc', 'peak', 'w', 'hh', 'cx', 'cy', 'R'].every(k => num(m[k])) && m.R > 0 && Array.isArray(m.path) && m.path.length < 600 && m.path.every(p => Array.isArray(p) && p.length === 3 && p.every(num)) && (!m.pos || m.pos.length === 2 && m.pos.every(num)) && (!m.cam || m.cam.length === 7 && m.cam.every(num));

  const logit = (m, c) => { c = Math.max(.5, Math.min(.95, c)); return (m ? 1 : -1) * Math.log(c / (1 - c)); };
  // 兩台的判斷合併：正面看得準，側面打折；兩個角度算得出球過框的位置 (off，離框心幾公尺) 就一起算進去。意見不同又都沒把握時，標成「不確定」
  const TRUST = { full: 1, wing: .7 };
  function vote(a, b, off) {
    const s = logit(a.made, a.conf) * (TRUST[a.tier] || .6) + logit(b.made, b.conf) * (TRUST[b.tier] || .6) + (off == null ? 0 : .6 * Math.max(-3, Math.min(3, (.17 - off) / .045)));
    const c = 1 / (1 + Math.exp(-Math.abs(s))); return { made: s === 0 ? a.made : s > 0 ? 1 : 0, conf: a.made !== b.made && Math.abs(s) < 1.2 ? Math.min(c, .55) : Math.max(.6, Math.min(c, .99)) };
  }

  // 兩個角度一起解同一條 3D 拋物線：單一鏡頭看不出遠近，兩個角度交叉就能定位
  function arc3(A, B) {
    const G = 9.81, cut = s => { let top = 0, e = s.path.length - 1; s.path.forEach((p, i) => { if (p[2] < s.path[top][2]) top = i; }); for (let i = top; i < s.path.length; i++) if (s.path[i][2] > s.cy - .45 * s.R) { e = i; break; } const a = s.path.slice(0, e + 1), st = Math.max(1, Math.floor(a.length / 14)); return a.filter((_, i) => i % st === 0 || i === a.length - 1); };
    const a = cut(A), b = cut(B); if (a.length < 6 || b.length < 6) return null; const t1 = a.at(-1)[0], t0 = a[0][0], T = t1 - t0; if (T < .25) return null;
    const at = (q, t) => { const d = t - t1; return [q[0] + q[3] * d, q[1] + q[4] * d, q[2] + q[5] * d - G * d * d / 2]; };
    const res = q => { const o = []; for (const [s, u, dt] of [[A, a, 0], [B, b, q[6]]]) for (const p of u) { const v = Vision.view(s.cam, s.w, s.hh, ...at(q, p[0] + dt)), k = 960 / s.w; o.push((v[0] - p[1]) * k, (v[1] - p[2]) * k); } o.push(q[0] / .6, q[1] / .6, q[6] / .04); return o; };
    let best = null; for (const s of [[0, 6], [5, 4], [-5, 4], [4, 1], [-4, 1]]) { const r = Vision.solve(res, [0, 0, 3.3, -s[0] / T, -s[1] / T, .9 / T - G * T / 2, 0], 30); if (!best || r.cost < best.cost) best = r; }
    const q = best.p, L = Math.hypot(q[3], q[4]), peak = q[2] + q[5] ** 2 / (2 * G), err = Math.sqrt(best.cost / (a.length + b.length)); if (!(peak > 3.05 && peak < 9) || L > 14 || err > 6) return null;
    const tr = t1 + q[5] / G - Math.sqrt(2 * G * Math.max(0, peak - 2.4)) / G, rel = at(q, tr), hit = at(q, t1 + (q[5] + Math.sqrt(q[5] ** 2 + 2 * G * (q[2] - 3.05))) / G); return { off: Math.hypot(hit[0], hit[1]), arc: Math.atan2(Math.sqrt(2 * G * (peak - 3.05)), L) * 180 / Math.PI, peak, rel: [rel[0], rel[1]], err };
  }

  // 第一台判斷完一球：請第二台量姿勢，並和第二台的判斷配對
  let mine = [], wait = [], formed = new WeakSet();
  function shot(L, e, s) {
    if (!N?.on || N.side || L.src !== 'camera') return; const m = { L, s, ...packShot(e, L.det, L.tier) }; mine.push(m); if (mine.length > 12) mine.shift();
    send({ k: 'ask', id: e.t0, t0: e.t0 + N.off + N.lag, hand: Store.cfg.players.find(p => p.id === L.s.player)?.hand === 'l' ? 'l' : 'r', m: s.m }); m.told = s.m;
    const i = wait.findIndex(w => Math.abs(w.h - m.h) < .6); if (i >= 0) merge(m, wait.splice(i, 1)[0]);
  }
  const note = (L, k) => { const d = L.s.duo ||= { n: 0, f: 0, a: 0 }; d[k]++; };
  function merge(a, b) {
    const { L, s } = a; if (a.done || !L.s.shots.includes(s)) return; a.done = true; note(L, 'n');
    if (N && Math.abs(b.h - a.h + N.lag) < .2) { N.lags.push(b.h - a.h + N.lag); if (N.lags.length > 9) N.lags.shift(); if (N.lags.length > 4) N.lag = mid(N.lags); } // 兩台鏡頭本身的延遲差
    const f = a.cam && b.cam && arc3(a, b), set = p => { s.x = +p[0].toFixed(2); s.y = +p[1].toFixed(2); delete s.g; };
    if (s.c !== 1 && !s.h) { const v = vote(a, b, f && f.err < 3 ? f.off : null); if (v.made !== s.m) { s.m = v.made; note(L, 'f'); L.trailM = s.m; Live.beep(s.m); } s.c = +v.conf.toFixed(2); }
    if (f && f.arc > 20 && f.arc < 75) { s.a = Math.round(f.arc); s.p = +f.peak.toFixed(2); } else if (s.a == null && b.arc) { s.a = Math.round(b.arc); s.p = +b.peak.toFixed(2); }
    if (s.x == null || s.g) { if (b.pos) set(b.pos); else if (f && Math.abs(f.rel[0]) < 8 && f.rel[1] > -1.4 && f.rel[1] < 11) set(f.rel); }
    store(L);
  }
  const store = L => { if (Live.state === L) Live.keep(); else if (Store.all[L.s.id]) { Store.save(L.s); self.route?.(); } };
  // 只有第二台看到的球：等第一台確定沒有判斷，才補上並標成「不確定」
  function late(L) {
    if (!wait.length || !L.run) return; const t = now();
    wait = wait.filter(b => {
      if (t < b.h + 2.8 || L.det?.busy) return t < b.h + 8; const r = L.recT != null ? b.t0 - L.recT : L.secs - (t - b.t0);
      if (b.conf >= .8 && r > 0 && !mine.some(m => Math.abs(m.h - b.h) < 1.2) && !L.s.shots.some(s => s.h && Math.abs(s.t - r) < 4)) { const s = { t: +r.toFixed(2), m: b.made, c: .55 }; if (b.pos) { s.x = +b.pos[0].toFixed(2); s.y = +b.pos[1].toFixed(2); } if (b.arc) { s.a = Math.round(b.arc); s.p = +b.peak.toFixed(2); } note(L, 'a'); Live.add(s); }
      return false;
    });
  }
  // 側面量到的姿勢優先，第一台從背後推估的不再覆蓋
  const form = (s, m) => { if (formed.has(s)) delete m.release, delete m.knee, delete m.elbow; return m; };
  function mainGot(n, m) {
    const L = Live.state;
    if (m.k === 'pong' && num(m.a) && num(m.b)) { // 對時：取來回最快的那次，誤差最小
      const r = now() - m.a; n.sync.push([r, m.b - (m.a + r / 2)]); if (n.sync.length > 30) n.sync.shift(); n.off = n.sync.reduce((x, y) => y[0] < x[0] ? y : x)[1];
    } else if (m.k === 'st') { const p = { hoop: !!m.hoop, body: !!m.body, tier: ['full', 'wing', 'spots', 'basic'].includes(m.tier) ? m.tier : '' }, d = JSON.stringify(p) !== JSON.stringify(n.peer); n.peer = p; if (d) changed(); }
    else if (m.k === 'shot' && okShot(m) && n.sync.length) {
      if (!L?.run || L.step !== 'run') return; const o = n.off + n.lag, b = { ...m, t0: m.t0 - o, h: m.h - o, made: m.made ? 1 : 0, conf: Math.max(0, Math.min(1, m.conf)), path: m.path.map(p => [p[0] - o, p[1], p[2]]) };
      const a = mine.find(a => a.L === L && !a.done && Math.abs(a.h - b.h) < .6); a ? merge(a, b) : wait.push(b);
    } else if (m.k === 'form') {
      const a = mine.find(a => a.t0 === m.id); if (!a || !a.L.s.shots.includes(a.s) || a.s.w > 3) return; const s = a.s, put = (k, v, lo, hi, r) => { if (num(v) && v > lo && v < hi && (m.side || s[k] == null)) s[k] = r(v); };
      if (m.side) formed.add(s); put('r', m.r, .15, 1.7, v => +v.toFixed(2)); put('k', m.knee, 0, 150, Math.round); put('e', m.elbow, 10, 180, Math.round); store(a.L);
    }
  }

  // ================= 第二台 =================
  let code = null, S = null;
  function invite(c) {
    history.replaceState(null, '', location.pathname + location.search); if (Live.on) return; const d = $('#dlg'), ok = unpack(c), b = (id, t, p) => `<button ${p ? 'class="pri"' : ''} id="${id}">${t}</button>`;
    d.innerHTML = ok ? `<h2>${_('Use this as the second phone', '把這台當成第二台')}</h2><p style="margin:10px 0">${_('Set it at the side of where you shoot, 5 to 8 m away, with your whole body in frame. If the hoop fits too, it also double-checks your makes.', '放在投籃位置的側面，距離 5 到 8 公尺，拍到全身。如果籃框也拍得進來，還會幫忙再確認進球。')}</p><p class="mut sm">${_('It sends only numbers to the first phone, never video. Your workout is saved on the first phone.', '它只傳數據給第一台，不傳影像。練習紀錄存在第一台。')}</p><div class="acts">${b('j1', _('Open camera', '開啟鏡頭'), 1)}${b('j2', _('Cancel', '取消'))}</div>` : `<h2>${_('This code didn’t scan properly', '這個配對碼讀取不完整')}</h2><p style="margin:10px 0">${_('Scan the code on the first phone again.', '請再掃一次第一台上的碼。')}</p><div class="acts">${b('j2', _('Close', '關閉'))}</div>`;
    if (ok) $('#j1').onclick = () => { d.close(); code = c; Live.camera(); }; $('#j2').onclick = () => d.close(); if (d.open) d.close(); d.showModal();
  }
  const joining = () => { const c = code; code = null; return c; };
  async function join(L) {
    L.step = 'join'; L.run = false; S = { ring: [], pool: [], box: null, last: 0, k: 0, idle: false }; sideUI(_('Connecting', '連線中'), _('Making a code…', '產生配對碼中…'));
    try {
      await qrLib(); const n = make(true); n.pc.ondatachannel = e => wire(n, e.channel); await n.pc.setRemoteDescription({ type: 'offer', sdp: unpack(L.side) }); await n.pc.setLocalDescription(await n.pc.createAnswer()); await gather(n.pc); if (N !== n || Live.state !== L) return;
      const c = pack(n.pc.localDescription.sdp); if (!unpack(c, true)) throw new Error('no address');
      sideUI(_('Show this to the first phone', '把這個碼給第一台看'), _('Hold this screen about 20 cm in front of the first phone’s camera.', '把螢幕拿到第一台的鏡頭前面，距離約 20 公分。')); $('#duoQR')?.remove(); $('#stage').insertAdjacentHTML('beforeend', `<div id="duoQR">${qr('HH1!' + L.side.split('!')[0] + '!' + c)}</div>`);
    } catch (e) { console.warn('join', e); drop(); if (Live.state === L) sideUI(_('Couldn’t connect', '無法連線'), _('Join the same Wi-Fi or hotspot as the first phone, then scan its code again.', '請連上和第一台相同的 Wi-Fi 或熱點，再掃一次它的碼。')); }
  }
  function sideUI(title, text) { const b = $('#readyBox'); if (!b) return; $('#duoQR')?.remove(); b.hidden = false; b.innerHTML = `<h2>${title}</h2><p style="margin:10px 0">${text || _('Scan the code on the first phone again to reconnect.', '請重新掃第一台的碼來連線。')}</p>`; if (!text) Live.stop(); }
  function status(n) {
    const L = Live.state; if (!L?.side || !S) return; const hoop = L.step === 'run' && !!L.det, st = { k: 'st', hoop, body: !!S.box && now() - S.seen < 2, tier: hoop ? L.tier : '' }, key = JSON.stringify([st, L.step === 'find', S.idle, S.score, Store.cfg.lang]);
    if (key === S.key && now() - S.sent < 3) return; S.sent = now(); send(st); if (key === S.key) return; S.key = key; $('#duoQR')?.remove(); const li = (y, a, b) => `<li class="${y ? 'y' : 'n'}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="${y ? 'M4 10.5l4 4 8-9' : 'M5 5l10 10M15 5L5 15'}"/></svg>${y ? a : b}</li>`, b = $('#readyBox'); b.hidden = false;
    b.innerHTML = `<h2>${S.idle ? _('Waiting for the first phone', '等第一台開始') : _('Second phone is on', '第二台運作中')}</h2>${S.score ? `<p class="num" style="font-size:52px;margin:10px 0">${S.score[0]}/${S.score[1]}</p>` : ''}<ul class="can">${li(hoop, _('Hoop in view. Checking makes and misses', '看得到籃框，會確認命中和沒進'), L.step === 'find' ? _('Looking for the hoop…', '正在找籃框…') : _('Hoop not in view. It can’t check makes', '看不到籃框，不會確認進球'))}${li(st.body, _('Player in view. Measuring form', '看得到人，會測姿勢'), _('No player in view yet', '還沒看到人'))}</ul><p class="mut sm">${_('Keep this page open and don’t move the phone. You control the workout from the first phone.', '不要關掉這一頁，也不要移動手機。練習由第一台控制。')}</p>`;
  }
  function sideGot(n, m) {
    const L = Live.state; if (!L?.side || !S) return;
    if (m.k === 'ping' && num(m.a)) send({ k: 'pong', a: m.a, b: now() });
    else if (m.k === 'hi') { if (COURTS[m.court]) L.s.court = m.court; L.net = m.net !== false; L.eng?.set({ net: L.net }); }
    else if (m.k === 'res' && num(m.id)) Form.side.made(m.id, m.m);
    else if (m.k === 'run') { if (m.on) Form.side.begin(L); S.idle = !m.on && !m.first; if (S.idle) L.run = false; else if (L.step === 'run') L.run = true; }
    else if (m.k === 'sc' && num(m.m) && num(m.n)) S.score = [m.m | 0, m.n | 0];
    else if (m.k === 'ask' && num(m.t0) && num(m.id)) measure(m);
  }
  const sideShot = (L, e) => send({ k: 'shot', ...packShot(e, L.det, L.tier) });

  // 跟著人裁出小圖，留最近 5 秒；第一台說有一球，才回頭分析那一段
  function follow(L, t) {
    if (!S || S.idle || !N?.on || !Pose.ready || L.step === 'join') return; const v = L.el, w = v.videoWidth, hh = v.videoHeight; if (!w) return;
    const cut = (r, b) => { const c = r.cv.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#000'; c.fillRect(0, 0, 192, 192); c.drawImage(v, b.x, b.y, b.s, b.s, 0, 0, 192, 192); return r; }, blank = () => ({ cv: Object.assign(document.createElement('canvas'), { width: 192, height: 192 }) });
    while (S.ring.length && (S.ring[0].t < t - 5 || S.ring[0].t > t)) S.pool.push(S.ring.shift());
    const see = S.box || S.old; if (see && (!S.ring.length || t - S.ring.at(-1).t >= .028)) S.ring.push(Object.assign(cut(S.pool.pop() || blank(), see), see, { t })); // 出手那一下常看不清楚：重新找人的時候先照原來的範圍繼續存
    if (S.busy || t - S.last < .2) return; S.busy = true; S.last = t;
    const m = Math.min(w, hh), n = Math.max(1, Math.ceil((Math.max(w, hh) / m - 1) / .4) + 1), i = S.k++ % n, o = n > 1 ? (Math.max(w, hh) - m) * i / (n - 1) : 0, b = S.box || { x: w > hh ? o : 0, y: w > hh ? 0 : o, s: m };
    Pose.points(cut(S.probe ||= blank(), b).cv).then(p => { let q = around(p, b); if (!S.box) { // 畫面有好幾個人時，每一塊都看過再挑最大的那個
        if (q && !(S.best?.s > q.s)) S.best = q; q = null; if ((S.k - 1) % n === n - 1) { q = S.best; S.best = null; }
      } if (q) { S.box = q; S.miss = 0; S.seen = now(); } else if (S.box && ++S.miss > 4) { S.old = S.box; S.box = null; } }).catch(e => console.warn('follow', e)).finally(() => S.busy = false);
  }
  // 第二台點一下畫面，改跟那個人
  function aim(L, p) { const w = L.el.videoWidth, hh = L.el.videoHeight, s = Math.min(w, hh) * .7; if (S && w) { S.box = { x: p[0] * w - s / 2, y: p[1] * hh - s / 2, s }; S.miss = 0; } }
  // 骨架可信才跟；框要留空間給舉高的手和移動
  function around(p, b) {
    if ([5, 6, 11, 12].reduce((s, i) => s + p[i][2], 0) / 4 < .3) return null; const a = p.filter(q => q[2] > .25), X = a.map(q => q[0]), Y = a.map(q => q[1]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), tall = Math.max(y1 - y0, x1 - x0); if (a.length < 9 || tall < .12) return null;
    const s = tall * b.s * 1.6; return { x: b.x + (x0 + x1) / 2 * b.s - s / 2, y: b.y + (y0 + y1) / 2 * b.s - s * .52, s };
  }
  async function measure(m) {
    if (!S || !Pose.ready || S.lock) return; S.lock = true; const own = S, use = S.ring.filter(r => r.t > m.t0 - 1.3 && r.t < m.t0 + 1); S.ring = S.ring.filter(r => !use.includes(r)); const st = Math.max(1, Math.round(use.length / 40)), out = [];
    try { for (let i = 0; i < use.length; i += st) { const r = use[i], p = await Pose.points(r.cv); out.push({ t: r.t, p: p.map(q => [r.x + q[0] * r.s, r.y + q[1] * r.s, q[2]]) }); } const f = angles(out, m.t0, m.hand !== 'l', use.at(-1)?.s || 1); if (f) send({ k: 'form', id: m.id, ...f }); if (Live.state?.side) Form.side.shot(Live.state, m, out); } catch (e) { console.warn('form', e); }
    own.pool.push(...use); own.lock = false;
  }
  // 真的從側面看時，膝蓋和手肘的角度可以直接量；不是側面就退回從背後推估的算法
  function angles(fr, t0, right, scale) {
    const base = Pose.measure(fr, t0, right, scale), out = { r: base.release ?? null, knee: base.knee ?? null, elbow: base.elbow ?? null, side: 0 };
    const ok = (p, ...i) => Math.min(...i.map(k => p[k][2])) > .25, d = (p, a, b) => Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]), body = fr.filter(q => ok(q.p, 5, 6, 11, 12)); if (body.length < 5) return base.release ? out : null;
    if (mid(body.map(({ p }) => Math.abs(p[5][0] - p[6][0]) / Math.max(1, (d(p, 5, 11) + d(p, 6, 12)) / 2))) > .5) return out;
    const ang = (p, a, b, c) => { const u = [p[a][0] - p[b][0], p[a][1] - p[b][1]], v = [p[c][0] - p[b][0], p[c][1] - p[b][1]]; return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1)))) * 180 / Math.PI; };
    const low = a => { if (a.length < 4) return null; const s = a.map((v, i) => mid([a[i - 1] ?? v, v, a[i + 1] ?? v])); return Math.min(...s); };
    const conf = (...i) => fr.reduce((s, q) => s + Math.min(...i.map(k => q.p[k][2])), 0), leg = conf(11, 13, 15) > conf(12, 14, 16) ? [11, 13, 15] : [12, 14, 16]; let arm = right ? [6, 8, 10] : [5, 7, 9]; const alt = right ? [5, 7, 9] : [6, 8, 10]; if (conf(...alt) > conf(...arm) * 1.5) arm = alt;
    const k = low(fr.filter(q => q.t <= t0 + .05 && ok(q.p, ...leg)).map(q => ang(q.p, ...leg))), e = low(fr.filter(q => q.t > t0 - .6 && q.t <= t0 + .02 && ok(q.p, ...arm) && q.p[arm[2]][1] < q.p[arm[0]][1]).map(q => ang(q.p, ...arm)));
    out.knee = k == null ? null : 180 - k; out.elbow = e; out.side = 1; return out;
  }

  // 第一台後來改判的球，也讓第二台知道
  const score = L => { if (N?.on && !N.side) for (const a of mine) if (a.L === L && a.told !== a.s.m) { a.told = a.s.m; send({ k: 'res', id: a.t0, m: a.s.m }); } if (L.src === 'camera' && !L.side) send({ k: 'sc', m: L.s.shots.reduce((x, s) => x + s.m, 0), n: L.s.shots.length }); };
  // 每一格都會進來一次
  function tick(L, t) { if (L.side) follow(L, t); else if (N?.on) late(L); }
  function end(L) { if (L.side) { drop(); S = null; Form.side.end(); } else { run(false); if (N && !N.on) drop(); wait = []; } }
  const line = s => s.duo ? `<p class="mut sm" style="margin-top:10px">${_(`Two phones. The second one checked ${s.duo.n} shot${s.duo.n === 1 ? '' : 's'}, corrected ${s.duo.f} and added ${s.duo.a} the first one missed.`, `雙裝置拍攝：第二台確認了 ${s.duo.n} 球，修正 ${s.duo.f} 球，補上第一台漏掉的 ${s.duo.a} 球。`)}</p>` : '';
  return { aim, pair, invite, joining, join, card, can, changed, run, shot, sideShot, form, tick, score, end, line, pack, unpack, vote, arc3, packShot, angles, get on() { return !!N?.on; }, get net() { return N; }, get view() { return S; } };
})();
