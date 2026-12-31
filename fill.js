// 舊紀錄自動補上新的動作指標：打開網站後在背景一球一球補，只加動作數字和投籃者的衣服顏色，進沒進、站位都不碰
// 檢查動作的紀錄用存下來的骨架重算；一般練習的紀錄從影片重看出手前後。沒有影片、看不清楚的就留白
const Fill = (() => {
  const NUM = ['r', 'k', 'e', 'x', 'l', 's', 'h', 'j', 'u', 'w', 'df', 'ds'], KEY = 'hh:fill', skip = new Set(); let on = false, now = null, timer = 0;
  const nap = ms => new Promise(r => setTimeout(r, ms)), num = v => typeof v === 'number' && isFinite(v);
  const clean = f => { const o = {}; if (!f || typeof f !== 'object') return o; for (const k of NUM) if (num(f[k])) o[k] = f[k]; if (f.side) o.side = 1; if (f.face) o.face = 1; return o; };
  const still = () => !document.hidden && !Live.on && !Form.on && !document.querySelector('dialog[open]');
  const idle = async () => { while (!still()) await nap(1500); };

  // ---- 影片 ----
  async function open(blob) {
    const v = document.createElement('video'), url = URL.createObjectURL(blob); v.muted = v.playsInline = true; v.preload = 'auto'; v.src = url; const off = () => { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); };
    const ok = await new Promise(r => { v.onloadeddata = () => r(1); v.onerror = () => r(0); setTimeout(() => r(v.readyState > 1), 8000); v.load(); }); if (!ok) { off(); return null; }
    await new Promise(r => { v.onseeked = r; setTimeout(r, 1500); v.currentTime = .01; }); const reel = await Reel.open(blob, v), W = v.videoWidth, H = v.videoHeight; off(); return reel && { reel, W, H, close: () => reel.close() };
  }
  const pane = (w, h) => { const cv = Object.assign(document.createElement('canvas'), { width: w, height: h }); return [cv, cv.getContext('2d', { willReadFrequently: true })]; };
  const crop = (c, b, n, src, W, H) => { c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#000'; c.fillRect(0, 0, n, n); c.setTransform(n / b.s, 0, 0, n / b.s, -b.x * n / b.s, -b.y * n / b.s); Engine.paint(c, src.f, src.r, W, H); c.setTransform(1, 0, 0, 1, 0, 0); };
  const put = (p, b) => p.map(q => [b.x + q[0] * b.s, b.y + q[1] * b.s, q[2]]);

  // 球一開始在哪裡：軌跡有時晚一點才抓到，就沿著拋物線往回推一點點；差太久就不猜
  function ballAt(l, dt) {
    if (l[0] / 100 <= dt + .05) { let i = 0; while (i + 3 < l.length && Math.abs(l[i + 3] / 100 - dt) < Math.abs(l[i] / 100 - dt)) i += 3; return [l[i + 1], l[i + 2]]; }
    const P = []; for (let i = 0; i < l.length && l[i] - l[0] < 45; i += 3) P.push([l[i] / 100, l[i + 1], l[i + 2]]); if (P.length < 5 || P[0][0] - dt > .35) return null;
    const fit = (k, n) => { const A = Array.from({ length: n }, (_, r) => Array.from({ length: n + 1 }, (_, c) => P.reduce((s, p) => s + (p[0] - dt) ** r * (c < n ? (p[0] - dt) ** c : p[k]), 0))); for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (b !== a) { const m = A[b][a] / (A[a][a] || 1e-9); for (let c = a; c <= n; c++) A[b][c] -= m * A[a][c]; } return A[0][n] / (A[0][0] || 1e-9); };
    return [fit(1, 2), fit(2, 3)];
  }
  // 找投籃的人：在剛出手的那一格把畫面分塊看一遍，手舉過頭的才算；知道球在哪裡就先看離球近的
  async function people(F, t, ball) {
    const { reel, W, H } = F, M = Math.min(W, H), [cv, c] = pane(192, 192), got = [];
    for await (const q of reel.from(t)) try {
      const wins = []; if (ball) for (const k of [.3, .42, .6, .85]) for (const o of [-.12, .12]) { const s = M * k; wins.push({ x: ball[0] - s * (.5 + o), y: ball[1] - s * .12, s }); }
      else for (const k of [.36, .6, 1]) { const s = M * k, nx = Math.max(1, Math.ceil((W - s) / (s * .5)) + 1), ny = Math.max(1, Math.ceil((H - s) / (s * .5)) + 1); for (let a = 0; a < nx; a++) for (let e = 0; e < ny; e++) {
        wins.push({ x: nx > 1 ? (W - s) * a / (nx - 1) : 0, y: ny > 1 ? (H - s) * e / (ny - 1) : 0, s }); } }
      for (const b of wins) {
        crop(c, b, 192, q, W, H); const p = await Pose.points(cv), n = Form.around(p, b); if (!n) continue; const z = put(p, b), T = Math.hypot((z[5][0] + z[6][0] - z[11][0] - z[12][0]) / 2, (z[5][1] + z[6][1] - z[11][1] - z[12][1]) / 2), hand = Math.min(...[9, 10].filter(i => z[i][2] > .1).map(i => z[i][1]), 1e9);
        if (T < 18 || hand > (z[5][1] + z[6][1]) / 2 - T * .25) continue; const g = { t: q.t, b: n, x: n.x + n.s / 2, y: n.y + n.s / 2, c: p.reduce((v, i) => v + i[2], 0) / 17, d: ball ? Math.min(...[9, 10].map(i => Math.hypot(z[i][0] - ball[0], z[i][1] - ball[1]))) / T : 0 };
        const o = got.find(v => Math.hypot(v.x - g.x, v.y - g.y) < Math.min(v.b.s, g.b.s) * .25); if (!o) got.push(g); else if (g.c > o.c) Object.assign(o, g);
      }
      break;
    } finally { q.f.close(); }
    return got.filter(g => g.d < 2.5).sort((a, b) => ball ? a.d - b.d : b.c - a.c).slice(0, 3);
  }
  // 出手前後約三秒：先把人的周圍存成小圖，再從出手那一格往前、往後一格一格跟
  async function around(F, t, me) {
    const { reel, W, H } = F, L = Math.min(Math.max(W, H), me.b.s * 2.6), box = { x: me.b.x + me.b.s / 2 - L / 2, y: me.b.y + me.b.s / 2 - L / 2, s: L }, n = Math.round(Math.min(500, L)), fr = [], cams = []; let last = -9;
    for await (const q of reel.from(t - 1.5)) { try { if (q.t > t + 1.55) break; const d = q.t - t; if (q.t - last < (d > -.75 && d < .75 ? .02 : .055)) continue; last = q.t; const [cv, c] = pane(n, n); crop(c, box, n, q, W, H); fr.push({ t: q.t, cv }); if (!(cams.length && q.t - cams.at(-1).t < .075)) cams.push(Form.tiny(c2 => Engine.paint(c2, q.f, q.r, W, H), W, H, q.t)); } finally { q.f.close(); } }
    if (fr.length < 20) return null; const [cv, c] = pane(192, 192), at = fr.reduce((a, f, i) => Math.abs(f.t - me.t) < Math.abs(fr[a].t - me.t) ? i : a, 0), tr = [];
    for (const dir of [1, -1]) { let b = me.b, miss = 0; for (let i = dir > 0 ? at : at - 1; fr[i]; i += dir) {
      const k = n / L; c.fillStyle = '#000'; c.fillRect(0, 0, 192, 192); c.drawImage(fr[i].cv, (b.x - box.x) * k, (b.y - box.y) * k, b.s * k, b.s * k, 0, 0, 192, 192); const p = await Pose.points(cv), nb = Form.around(p, b);
      if (nb && Math.hypot(nb.x + nb.s / 2 - b.x - b.s / 2, nb.y + nb.s / 2 - b.y - b.s / 2) < b.s * .45 && Math.abs(Math.log(nb.s / b.s)) < .5) { tr.push({ t: fr[i].t, p: put(p, b), b: { ...b } }); b = nb; miss = 0; } else if (++miss > 5) break;
    } }
    tr.sort((a, b) => a.t - b.t); return { tr, cams };
  }

  // 影片刪過空白片段就換算時間；那幾秒已經不在就是 null
  const local = (t, cut) => { if (!cut) return t; let u = 0; for (const [a, b] of cut) { if (t >= a && t <= b) return u + t - a; u += b - a; } return null; };
  async function shot(F, s, q, t) {
    if (q.w > 3) return {}; const v = s.view, L = .1, l = q.l && v && ballAt(q.l, 0), ball = l && [(v.cx + (q.o?.[0] || 0) + l[0] / 100 * v.r) * F.W, (v.cy + (q.o?.[1] || 0)) * F.H + l[1] / 100 * v.r * F.W]; // 上籃和拋投不看跳投姿勢
    const right = (Store.cfg.players.find(p => p.id === (s.who ? s.who[q.u]?.p : s.player)) || {}).hand !== 'l', ok = [];
    let who = ball ? await people(F, t + L, ball) : [], sure = !!who.length; if (!sure && !(ball && q.l[0] < 6)) who = await people(F, t + L, null); // 球的位置是往回推的就可能推錯，改成整個畫面找
    for (const me of who) {
      const a = await around(F, t, me); if (!a || a.tr.length < 20) continue; const hit = Form.detect(a.tr, right).map(z => z.t).sort((x, y) => Math.abs(x - t) - Math.abs(y - t))[0]; if (hit == null || Math.abs(hit - t) > .4) continue; // 骨架看起來也真的在投籃才算
      const m = Form.analyse(a.tr, hit, right, Form.mask(a.cams, a.tr)); if (!m) continue; const at = a.tr.reduce((x, z) => Math.abs(z.t - hit) < Math.abs(x.t - hit) ? z : x).p, x = (at[11][0] + at[12][0]) / 2, y = (at[11][1] + at[12][1]) / 2; if (!ok.some(o => Math.hypot(o.x - x, o.y - y) < me.b.s * .2)) ok.push({ m: clean(m), x, y }); if (sure) break; // 找到同一個人兩次只算一個
    }
    return ok.length === 1 ? ok[0].m : {}; // 同時有兩個人像在投籃又不知道球在哪，就不猜
  }
  const want = s => s.src !== 'manual' && s.src !== 'demo' && !skip.has(s.id) && s.shots.some(q => !q.fm && !q.h);
  async function workout(s) {
    if (!await Clips.has(s.id)) return skip.add(s.id); const blob = await Clips.get(s.id), cut = await Clips.cut?.(s.id) || null; if (!blob) return skip.add(s.id); await Pose.load(); const F = await open(blob); if (!F) return skip.add(s.id); let did = false;
    try {
      const all = s.shots.filter(q => !q.h);
      for (const q of all) {
        if (q.fm) continue; if (!still() || urgent(null)) return; if (Store.all[s.id] !== s) return; now = { id: s.id, n: all.filter(z => z.fm).length, of: all.length }; say(); // 紀錄被刪掉或換新就停
        localStorage.setItem(KEY, JSON.stringify([s.id, q.t])); let m = {}; const t = local(q.t, cut); if (t != null) try { m = await shot(F, s, q, t); } catch (e) { console.warn('fill', e); }
        localStorage.removeItem(KEY); if (Store.all[s.id] !== s) return; q.fm = m; did = true; Store.keep(); await nap(30);
      }
    } finally { F.close(); now = null; if (did && Store.all[s.id] === s) Store.save(s); say(); if (location.hash.slice(1).split('~')[0] === s.id) Store.on(); }
  }

  // ---- 是誰投的 ----
  // 還沒有「多人一起投」時的練習沒記下球衣顏色：把影片在背景重看一遍，照時間對上原本的每一球，補上顏色。只加顏色，進沒進和站位都不碰
  // s.ct：看到影片的第幾秒，關掉網頁再打開會接著看；看完是 END
  const at = id => location.hash.slice(1).split('~')[0] === id;
  const END = 1e6, TRY = 'hh:crew'; let crewed = null; const why = {}; // why：這次為什麼沒辦法看影片
  const wantCrew = s => s.src !== 'manual' && s.src !== 'demo' && s.view && !s.who && !s.solo && !s.play && s.ct !== END && !skip.has('c' + s.id) && s.shots.filter(q => !q.h).length > 5 && !s.shots.some(q => q.s && s.ct == null);
  // 使用者正打開著、還沒看過影片的那次：其他的先停下來讓它
  const urgent = id => { const k = location.hash.slice(1).split('~')[0], s = k !== id && Store.all[k]; return !!s && wantCrew(s); };
  // 還沒看影片就按了「不只一個人在投」的，會變成全部算同一個人、也沒有照片：還原，讓影片重新看過
  function mend() { for (const s of Object.values(Store.all)) if (s.who && s.ct !== END && s.src !== 'manual' && s.shots.length && s.who.filter(Boolean).length === 1 && s.who.every(w => !w?.c?.length) && !s.shots.some(q => q.s || q.uh)) { const p = s.who.find(Boolean).p; if (p) s.player = p; delete s.who; for (const q of s.shots) delete q.u; Store.save(s); } }
  async function crew(s) {
    const id = s.id, no = (r = 'bad') => { why[id] = r; skip.add('c' + id); if (at(id)) Store.on(); }; if (!await Clips.has(id)) return no('none'); crewed = { id, at: 0, of: 0 }; say(); let lock = null;
    try { if (at(id)) lock = await navigator.wakeLock?.request('screen').catch(() => null); await watch(s, id, no); } finally { crewed = null; lock?.release().catch(() => {}); say(); } // 看影片時別讓螢幕自己關掉
  }
  // 沒進的球輸在哪、出手前怎麼跑：把影片每一格重看一遍，比存下來的軌跡仔細。只補落點、原因和跑動路線，進沒進、站位都不碰
  // s.rn：1 是跑動路線量過了，0 是正在補
  const wantHoop = s => (s.rn !== 1 || s.hp !== 2 && s.shots.some(q => !q.h && !q.m)) && s.src !== 'manual' && s.src !== 'demo' && s.view && /^(full|wing|spots)$/.test(s.tier) && !skip.has('h' + s.id) && s.shots.some(q => !q.h); let hooped = null;
  async function hoop(s) {
    const id = s.id, no = () => { skip.add('h' + id); }; if (!await Clips.has(id)) return no(); hooped = { id, at: 0, of: 0 }; say(); let lock = null;
    try { if (at(id)) lock = await navigator.wakeLock?.request('screen').catch(() => null); await watch(s, id, no, true); } finally { hooped = null; lock?.release().catch(() => {}); say(); }
  }
  const hoopNote = id => hooped?.id === id ? _(`Checking the video for your movement and why shots missed: ${pctOf(hooped)}%. You can keep using the app.`, `正在從影片補跑動路線和沒進的原因：${pctOf(hooped)}%。可以繼續用，讓網站開著就好。`) : '';
  async function watch(s, id, no, rim) { const CT = rim ? 'ht' : 'ct', TRY = rim ? 'hh:hoop' : 'hh:crew', now = () => rim ? hooped : crewed; const cut = await Clips.cut(id), blob = await Clips.get(id); if (!blob) return no('none'); await Pose.load(); const miss = s.hp !== 2; if (rim && s.rn == null) { s.rn = 0; delete s.ht; } // 之前只看到一半的從頭看，前面的球才有路線
    const was = JSON.parse(localStorage.getItem(TRY) || 'null'), n = was?.id === id && was.t === (s[CT] || 0) ? was.n + 1 : 1; localStorage.setItem(TRY, JSON.stringify({ id, t: s[CT] || 0, n })); // 每次都在同一個地方被關掉，就不再試
    const finish = () => { if (rim) { s.hp = 2; s.rn = 1; delete s.ht; } else s.ct = END; localStorage.removeItem(TRY); Store.save(s); }; if (n > 3) return finish();
    const F = await open(blob); if (!F) return no(); const { reel, W, H } = F, w = W < H ? Math.min(W, 720) : Math.min(W, 960), h = Math.round(w * H / W), v = { ...s.view }, court = s.court;
    const T = s.shots.filter(q => !q.h).map(q => ({ t: q.t, u: local(q.t, cut), o: q.o || [0, 0] })).filter(q => q.u != null).sort((a, b) => a.u - b.u), last = T.at(-1)?.u ?? 0, done = new Set(), jobs = new Set(); let eng = null, dead = false, moved = null, run = 0, seen = 0, alive = true;
    const ok = () => alive && !dead && !Live.on && !Form.on && Store.all[id] === s && (rim ? !urgent(null) : !s.who && !s.solo && !urgent(id));
    const near = t => T.find(q => q.u > t - 1) || T.at(-1), rimAt = t => { const { o } = near(t), x = (v.cx + o[0]) * w, y = (v.cy + o[1]) * h, r = v.r * w; return [[x - r, y], [x + r, y]]; };
    const wait = new Map(), drop = (o, e) => {
      if (e) { const k = T.filter(q => !done.has(q) && Math.abs(q.u - e.t0) < .8).sort((a, b) => Math.abs(a.u - e.t0) - Math.abs(b.u - e.t0))[0], q = k && Store.all[id]?.shots.find(q => q.t === k.t); if (k) done.add(k); if (q && e.run) q.mp = e.run; if (q && miss && o.cam && !!q.m === !!e.made) { const p = { m: q.m, i: q.i, x: q.x ?? e.pos?.[0], y: q.y ?? e.pos?.[1], l: Aim.track(e, o) }; set(q, p, o.cam); wait.set(e.t0, [k.t, p, o.cam]); } }
      for (const [t, i, a] of o.why || []) { const w = wait.get(t), q = w && Store.all[id]?.shots.find(q => q.t === w[0]); if (!q) continue; wait.delete(t); if (i) w[1].i = i; set(q, w[1], w[2], a); }
    }, set = (q, p, cam, a) => { Aim.put(p, cam, a); if (p.lr == null && p.fb == null && !p.i) return; delete q.lr; delete q.fb; for (const k of ['lr', 'fb', 'i']) if (p[k] != null) q[k] = p[k]; };
    const got = o => {
      if (o.id !== run) return; seen = o.t; if (o.moved) moved ??= o.t; const e = o.shot; if (rim) return drop(o, e); if (!e?.look) return;
      const k = T.filter(q => !done.has(q) && Math.abs(q.u - e.t0) < .8).sort((a, b) => Math.abs(a.u - e.t0) - Math.abs(b.u - e.t0))[0]; if (!k) return; done.add(k);
      const j = Who.read(e.look).then(r => { const q = r && Store.all[id]?.shots.find(q => q.t === k.t); if (!q || q.s) return; q.s = r.s; return Clips.thumb(`${id}~q${q.t}`, Who.photo(r)); }).catch(x => console.warn('crew', x)).finally(() => jobs.delete(j)); jobs.add(j); // 紀錄可能剛從雲端換過內容，所以用時間找回那一球
    };
    // 對準：用存下來的籃框位置；看得到球場線就一起用，才推得出人站在哪裡
    async function aim(t, tries) {
      const rim = rimAt(t), r = v.r * w, m = [(rim[0][0] + rim[1][0]) / 2, rim[0][1]]; let hit = null;
      for (let i = 0; i < tries && !hit && ok(); i++) for await (const q of reel.from(i ? near(t).u + i * 2.6 : t)) { try { const [cv, c] = pane(w, h); Engine.paint(c, q.f, q.r); const z = await Engine.line(c.getImageData(0, 0, w, h).data, w, h, { courts: COURTS, own: court, all: [court], one: true }), g = z?.f.rim; if (g && z.a?.good && Math.hypot((g[0][0] + g[1][0]) / 2 - m[0], (g[0][1] + g[1][1]) / 2 - m[1]) < 2 * r) hit = z.a; } catch (e) { console.warn('crew', e); i = tries; } finally { q.f.close(); } break; }
      if (!ok()) return; const R = hit ? hit.rim : rim; eng.init({ id: ++run, fresh: run === 1, W: w, H: h, tier: hit ? 'full' : 'basic', rim: R, lane: hit ? hit.lane : null, est: null, cam: null, acam: hit ? hit.cam : null, court: COURTS[court], web: false, side: 0, net: Store.cfg.net, place: !!hit, men: false, all: 1 }); moved = null;
    }
    try {
      eng = Engine.start(got, () => { dead = true; }); Object.assign(now(), { at: s[CT] || 0, of: last }); let t = Math.max(0, (s[CT] || 0) - 8, (T[0]?.u || 0) - 8); if (s[CT]) T.filter(q => q.u < s[CT]).forEach(q => done.add(q)); await aim(t, 5); let mark = 0;
      for (let again = true; again && ok();) {
        again = false;
        for await (const q of reel.from(t)) {
          let sent = false; try {
            if (q.t > last + 6) break; while (ok() && !(sent = still() && eng.wait < 10 && jobs.size < 6 && eng.frame(q.f, q.t, q.r))) await nap(still() ? 6 : 400);
          } finally { if (!sent) q.f.close(); }
          if (!sent) break; if (moved != null) { t = q.t + .3; again = true; break; }
          if (performance.now() - mark > 1500) { mark = performance.now(); now().at = seen; say(); if (seen > (s[CT] || 0) + 12) { s[CT] = Math.floor(seen) - 5; Store.keep(); } }
        }
        if (again) await aim(t, 1);
      }
      if (ok()) got((await eng.end()) || {}); await Promise.allSettled([...jobs]); if (!ok()) { if (dead) no(); return; } finish(); if (rim) return; const g = Who.guess(s);
      if (g && !at(id)) toast(_(`${when(s.start)}: it looks like ${g.who.filter(Boolean).length} people were shooting. Open it to separate them.`, `${when(s.start)} 的練習看起來有 ${g.who.filter(Boolean).length} 個人在投，打開那次練習就能分開記。`));
    } finally { alive = false; localStorage.removeItem(TRY); eng?.stop(); F.close(); if (!rim) crewed = null; if (at(id) && still()) Store.on(); }
  }

  // 檢查動作的舊紀錄：骨架都存著，重算很快；有影片才看得出鏡頭有沒有動，落地偏移才算得準
  const oldForm = s => !s.six && s.shots.length && !skip.has(s.id);
  async function form(s) {
    const T = await Form.tracks(s.id), blob = T.size ? await Clips.get(s.id) : null; let F = null; try { F = blob && await open(blob); } catch {}
    try {
      for (const q of [...s.shots]) {
        if (Form.get(s.id) !== s) return; if (!still()) return; const tr = T.get(q.n); if (!tr || tr.length < 8) continue; let cams = null; const H = F?.H / 1000, t = q.t - (s.dt || 0);
        if (F) { cams = []; for await (const z of F.reel.from(t - .8)) try { if (z.t > t + .8) break; if (cams.length && z.t - t - cams.at(-1).t < .075) continue; cams.push(Form.tiny(c => Engine.paint(c, z.f, z.r, F.W, F.H), F.W, F.H, z.t - t)); } finally { z.f.close(); } for (const c of cams) c.k /= H; }
        const f = tr.map(z => { const n = Form.around(z.p.map(p => [p[0] / 1000, p[1] / 1000, p[2]]), { x: 0, y: 0, s: 1 }); return { ...z, b: n ? { x: n.x * 1000, y: n.y * 1000, s: n.s * 1000 } : null }; }), ok = f.filter(z => z.b); if (ok.length < 8) continue;
        const m = Form.analyse(ok, Form.leave(ok, 0), !!s.right, cams?.length ? Form.mask(cams, ok) : null); if (m) { if (m.h == null && q.h < 1.4) delete q.h; Object.assign(q, clean(m)); } // 舊版會把錄到的長度當成停留時間，量不到就留白
      }
      s.six = 1; if (T.size) Form.save(s); else Form.keep(); // 真的重算過才算改過，才會同步到別台
      if (location.hash === '#' + s.id) Store.on();
    } finally { F?.close(); }
  }

  const pctOf = c => c.of ? Math.min(99, Math.round(c.at / c.of * 100)) : 0;
  // 這次練習分人的進度或結果。wait 是還在等，這時候先不要讓人手動分
  const crewWait = id => { const s = Store.all[id]; return !!s && (crewed?.id === id || wantCrew(s)); };
  function crewNote(id) {
    const s = Store.all[id]; if (!s || s.who) return ''; if (crewed?.id === id) return _(`Checking the video to see who took each shot: ${pctOf(crewed)}%. Keep this page open.`, `正在從影片看每一球是誰投的：${pctOf(crewed)}%。請先讓這一頁開著。`);
    if (why[id] === 'none') return s.shots.some(q => q.s) ? '' : _('The video of this workout isn’t in this browser, so hothand can’t tell who took each shot. Open it where it was filmed.', '這個瀏覽器裡沒有這次的影片，所以看不出每一球是誰投的。請從當初錄影的地方打開（Safari 和主畫面圖示是分開存的）。');
    if (why[id] === 'bad') return _('The video couldn’t be read in the background. To separate shooters, tap Analyse again below and turn on Group.', '這支影片沒辦法在背景看。想分人的話，請按下面的「重新分析」，再打開「多人一起投」。');
    if (wantCrew(s)) return _('Getting ready to check the video to see who took each shot…', '準備從影片看每一球是誰投的…');
    if (s.ct === END && !s.solo) { const n = s.shots.filter(q => q.s).length; return _(`Video checked. Clothing was clear on ${n} of ${s.shots.length} shots, and it looks like one shooter.`, `影片看過了，${s.shots.length} 球裡有 ${n} 球看得清楚衣服，看起來是同一個人在投。`); } return '';
  }
  const say = () => { const f = document.querySelector('#wF'); if (f) f.hidden = crewWait(f.dataset.id); const c = document.querySelector('#crewN'); if (c) { c.textContent = crewNote(c.dataset.id); c.hidden = !c.textContent; } const r = document.querySelector('#hoopN'); if (r) { r.textContent = hoopNote(r.dataset.id); r.hidden = !r.textContent; } const e = document.querySelector('#fill'); if (e) e.textContent = note(e.dataset.id); };
  const note = id => now?.id === id ? _(`Measuring your form from the video: ${now.n} of ${now.of} shots. You can keep using the app.`, `正在從影片補算投籃動作：${now.n}／${now.of} 球。可以繼續用，不用等。`) : '';
  async function run() {
    if (on) return; on = true;
    try {
      const bad = JSON.parse(localStorage.getItem(KEY) || 'null'); if (bad) { localStorage.removeItem(KEY); const q = Store.all[bad[0]]?.shots.find(z => z.t === bad[1]); if (q && !q.fm) { q.fm = {}; Store.keep(); } } // 上次補到這球時網頁被關掉：跳過它，免得一直卡在同一球
      for (;;) {
        await idle(); mend(); const u = Object.values(Store.all).find(s => Aim.want(s) && !skip.has('a' + s.id)); if (u) { try { if (!await Aim.old(u, () => still() && Store.all[u.id] === u)) { await nap(500); continue; } Store.save(u); if (location.hash.slice(1).split('~')[0] === u.id) Store.on(); } catch (e) { console.warn('aim', e); skip.add('a' + u.id); } continue; } const f = Form.list().find(oldForm); if (f) { try { await form(f); } catch (e) { console.warn('fill', e); skip.add(f.id); } if (!f.six) await nap(1500); continue; }
        for (const id in why) if (why[id] === 'none' && await Clips.has(id)) { delete why[id]; skip.delete('c' + id); } const here = location.hash.slice(1).split('~')[0], c = Object.values(Store.all).filter(wantCrew).sort((a, b) => (b.id === here) - (a.id === here) || b.start - a.start)[0]; if (c) { try { await crew(c); } catch (e) { console.warn('crew', e); skip.add('c' + c.id); } await nap(300); continue; } // 正在看的那次先補
        const v = Object.values(Store.all).filter(wantHoop).sort((a, b) => (b.id === here) - (a.id === here) || b.start - a.start)[0]; if (v) { try { await hoop(v); } catch (e) { console.warn('hoop', e); skip.add('h' + v.id); } await nap(300); continue; }
        const s = Object.values(Store.all).filter(want).sort((a, b) => b.start - a.start)[0]; if (!s) break; try { await workout(s); } catch (e) { console.warn('fill', e); skip.add(s.id); }
      }
    } catch (e) { console.warn('fill', e); } on = false;
  }
  const kick = () => { clearTimeout(timer); timer = setTimeout(run, 2500); };
  return { kick, clean, note, hoopNote, crewNote, crewWait, mend, shot, open, get busy() { return on; } };
})();
