// 資料：先存這台裝置 (localStorage)，登入後由 cloud.js 同步到帳號；影片只留在這台裝置 (IndexedDB)
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const Store = (() => {
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem('hh:' + k)) ?? d; } catch { return d; } };
  const put = (k, v) => { try { localStorage.setItem('hh:' + k, JSON.stringify(v)); return true; } catch { return false; } };
  const cfg0 = { up: 0, players: [{ id: 'me', name: '我', hand: 'r' }], custom: [], lang: 'en', guided: false, court: 'fiba', net: true, sound: true, player: 'me' };
  const old = { 綜合投籃: 'mix', 自由投籃: 'mix', 環繞投籃: 'mix', 罰球: 'ft', 三分球: '3pt', 中距離: 'mid', 上籃: 'rim', 籃下: 'rim' };
  const norm = s => { if (old[s.drill]) s.drill = old[s.drill]; return s; };
  const S = { cfg: { ...cfg0, ...get('cfg', {}) }, all: get('sessions', {}), on: () => {}, cloud: false };
  Object.values(S.all).forEach(norm);
  let col = null, timers = {}, busy = {};
  const dirty = new Set(get('dirty', [])), dead = new Set(get('dead', []));
  const local = () => { const ok = put('sessions', S.all); put('dirty', [...dirty]); put('dead', [...dead]); return ok; };
  const next = v => Math.max(Date.now(), (v?.up || 0) + 1); // 就算這台的時鐘比較慢，改過的也要比舊的新
  async function push(id) {
    if (!col) return; if (busy[id]) { clearTimeout(timers[id]); timers[id] = setTimeout(push, 800, id); return; }
    busy[id] = 1;
    try {
      if (dead.has(id)) { await col.doc(id).delete(); dead.delete(id); }
      else if (dirty.has(id)) { const v = id === 'cfg' ? S.cfg : S.all[id]; if (v) { const up = v.up; await col.doc(id).set(JSON.parse(JSON.stringify(v))); if (v.up === up) dirty.delete(id); } else dirty.delete(id); }
      put('dirty', [...dirty]); put('dead', [...dead]);
    } catch (e) { console.warn('sync', e?.code || e); }
    busy[id] = 0;
  }
  const later = id => { if (Cloud.on) return Cloud.kick(); clearTimeout(timers[id]); timers[id] = setTimeout(push, 1200, id); };
  S.save = s => { if (s.base) s = s.base; s.up = next(s); S.all[s.id] = s; dirty.add(s.id); dead.delete(s.id); local(); later(s.id); };
  S.keep = local; // 只存在這台裝置，不算改過紀錄
  S.saveCfg = () => { S.cfg.up = next(S.cfg); put('cfg', S.cfg); dirty.add('cfg'); put('dirty', [...dirty]); later('cfg'); };
  S.remove = id => { delete S.all[id]; dirty.delete(id); dead.add(id); local(); later(id); Clips.remove(id); Drive.drop(id); };
  // ---- 給 cloud.js 用。代號：練習用自己的 id，動作檢查是 form:id，設定是 cfg ----
  Object.assign(S, { dirty, dead });
  S.mark = (k, gone) => { if (gone) { dirty.delete(k); dead.add(k); if (!k.startsWith('pic:')) Drive.drop(k.split(':').pop()); } else { dead.delete(k); dirty.add(k); } S.marks(); later(k); };
  S.marks = () => { put('dirty', [...dirty]); put('dead', [...dead]); };
  S.of = k => k === 'cfg' ? S.cfg : k.startsWith('pic:') ? Poster.all[k.slice(4)] : k.startsWith('form:') ? Form.all[k.slice(5)] : S.all[k];
  S.upOf = k => S.of(k)?.up || 0;
  // 雲端那份比較新就換上；換內容不換物件，開著的畫面才不會拿著舊的那份
  const fill = (o, v) => { for (const q in o) delete o[q]; return Object.assign(o, v); };
  S.take = (k, up, v) => {
    if (k.startsWith('pic:')) { const id = k.slice(4), o = Poster.all[id]; if (dead.has(k) || !/^[\w-]{1,40}$/.test(id) || id in {} || o && o.up >= up) return false; if (v && !(v = Poster.clean(id, { ...v, up }))) return false; dirty.delete(k); if (v) Poster.all[id] = v; else if (o) delete Poster.all[id]; else return false; Poster.keep(); return true; } // 首頁的照片
    const f = k.startsWith('form:'), box = f ? Form.all : S.all, id = f ? k.slice(5) : k, o = box[id]; if (dead.has(k) || !/^[\w-]{1,40}$/.test(id) || id in {} || o && o.up >= up) return false;
    if (!v) { dirty.delete(k); if (!o) return false; delete box[id]; Clips.remove(id); if (f) Clips.remove(id + 'p'); return true; }
    if (v.id !== id || !Array.isArray(v.shots)) return false; if (o) fill(o, v); else box[id] = v; if (!f) norm(box[id]); dirty.delete(k); return true;
  };
  // 設定：只有一邊改過就用新的；兩邊都改過就合起來，球員、項目、課表都留著
  S.mergeCfg = (v, up) => {
    const mine = S.cfg, both = dirty.has('cfg'); if (!both) { if (up > (mine.up || 0)) { fill(mine, { ...cfg0, ...v }); put('cfg', mine); } return; }
    const [a, b] = up >= (mine.up || 0) ? [v, { ...mine }] : [{ ...mine }, v], c = { ...cfg0, ...a }, plain = p => p.name === '我' || p.name === 'Me';
    c.players = [...(a.players || [])].map(p => { const q = b.players?.find(z => z.id === p.id); return q && plain(p) && !plain(q) ? q : p; }); for (const p of b.players || []) if (!c.players.some(q => q.id === p.id)) c.players.push(p); if (!c.players.length) c.players = cfg0.players;
    c.custom = [...new Set([...(a.custom || []), ...(b.custom || [])])]; const plans = [...(a.plans || [])]; for (const p of b.plans || []) if (!plans.some(q => q.id === p.id)) plans.push(p); if (plans.length) c.plans = plans;
    c.up = Math.max(Date.now(), up + 1, (mine.up || 0) + 1); fill(mine, c); put('cfg', mine); dirty.add('cfg');
  };
  S.adopt = () => { dead.clear(); for (const k in S.all) dirty.add(k); for (const k in Form.all) dirty.add('form:' + k); for (const k in Poster.all) dirty.add('pic:' + k); if (S.cfg.up) dirty.add('cfg'); local(); }; // 第一次登入：這台有的全部上傳，以前刪過什麼不算
  S.wipe = () => { const { lang, guided } = S.cfg; for (const k in S.all) delete S.all[k]; for (const k in Form.all) delete Form.all[k]; for (const k in Poster.all) delete Poster.all[k]; Poster.keep(); dirty.clear(); dead.clear(); fill(S.cfg, { ...JSON.parse(JSON.stringify(cfg0)), lang, guided }); put('cfg', S.cfg); local(); Form.keep(); }; // 登出：清掉這台的數據，影片留著，重新登入就對得回來
  addEventListener('storage', e => { if (e.key !== 'hh:sessions' || !Cloud.on || !Cloud.user) return; const a = get('sessions', {}); for (const k in a) if (!S.all[k] || a[k].up > S.all[k].up) S.take(k, a[k].up, a[k]); }); // 同時開兩個分頁
  const kept = s => s.shots.length || s.b?.length > 4 || s.rec;
  S.list = () => Object.values(S.all).filter(kept).sort((a, b) => b.start - a.start);
  // 備份：匯出成一個檔案，在另一台裝置或新網站匯入。匯入的檔案不可信，逐欄檢查後才收
  S.dump = () => JSON.stringify({ app: 'hothand', v: 1, at: Date.now(), cfg: S.cfg, sessions: Object.values(S.all).filter(kept), forms: Form.list() });
  const num = v => typeof v === 'number' && isFinite(v), str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '', okId = v => typeof v === 'string' && /^[\w-]{1,40}$/.test(v) && !(v in {}), list = v => Array.isArray(v) ? v : [];
  const clean = s => {
    if (!s || !okId(s.id) || !num(s.start)) return null;
    const shots = list(s.shots).slice(0, 5000).filter(q => q && num(q.t)).map(q => {
      const o = { m: q.m ? 1 : 0, c: num(q.c) ? q.c : 1 }; for (const k of 'txygapjdvrkehnz') if (num(q[k])) o[k] = q[k];
      if (o.x == null || o.y == null) delete o.x, delete o.y; if (Moves.KIND[q.w]) o.w = +q.w; if (q.f === 0 || q.f === 1) o.f = q.f; if (Number.isInteger(q.i) && q.i >= 0 && q.i < 9) o.i = q.i; if (Number.isInteger(q.u) && q.u >= 0 && q.u < 8) o.u = q.u; if (q.uh) o.uh = 1; for (const k of ['lr', 'fb']) if (num(q[k]) && Math.abs(q[k]) <= 200) o[k] = q[k]; if (q.fm) o.fm = Fill.clean(q.fm); for (const k of ['l', 'o', 's', 'mp']) if (list(q[k]).length && q[k].every(num)) o[k] = q[k].slice(0, 400); return o;
    });
    const b = list(s.b).filter(num).slice(0, 20000); if (!kept({ shots, b })) return null;
    const v = s.view, o = { id: s.id, start: s.start, secs: num(s.secs) ? s.secs : 0, up: num(s.up) ? s.up : s.start, drill: str(s.drill, 24) || 'mix', auto: s.auto ? 1 : 0, player: okId(s.player) ? s.player : 'me', place: str(s.place, 60), tags: list(s.tags).filter(t => typeof t === 'string').slice(0, 20).map(t => t.slice(0, 30)), note: str(s.note, 500), src: str(s.src, 10), court: Object.hasOwn(COURTS, s.court) ? s.court : 'fiba', shots }; if (b.length) o.b = b;
    if (['full', 'wing', 'spots', 'est', 'basic'].includes(s.tier)) o.tier = s.tier; if (v && ['cx', 'cy', 'r', 'a'].every(k => num(v[k]))) o.view = { cx: v.cx, cy: v.cy, r: v.r, a: v.a }; 
    if (s.duo && ['n', 'f', 'a'].every(k => num(s.duo[k]))) o.duo = { n: s.duo.n, f: s.duo.f, a: s.duo.a }; if (s.solo) o.solo = 1; if ([1, 2, 3].includes(s.hp)) o.hp = s.hp; if (s.rn === 0 || s.rn === 1) o.rn = s.rn; if (num(s.ht)) o.ht = s.ht; if (num(s.ct)) o.ct = s.ct; if (Array.isArray(s.who)) { o.who = s.who.slice(0, 8).map(w => w && typeof w === 'object' ? { p: okId(w.p) ? w.p : null, c: list(w.c).filter(num).slice(0, 6) } : null); } for (const q of shots) if (!o.who?.[q.u]) delete q.u; const play = Coach.clean(s.play); if (play) o.play = play; return norm(o);
  };
  S.restore = text => {
    const d = JSON.parse(text); if (d?.app !== 'hothand' || !Array.isArray(d.sessions)) throw new Error('format');
    let n = 0; for (const s of d.sessions.map(clean)) if (s && (!S.all[s.id] || s.up > S.all[s.id].up)) { S.all[s.id] = s; dead.delete(s.id); dirty.add(s.id); later(s.id); n++; }
    const have = new Set(S.cfg.players.map(p => p.id)), first = !S.list().some(s => !d.sessions.some(q => q?.id === s.id));
    for (const p of list(d.cfg?.players)) if (p && okId(p.id)) {
      const q = { id: p.id, name: str(p.name, 20) || '?', hand: p.hand === 'l' ? 'l' : 'r' };
      if (!have.has(q.id)) S.cfg.players.push(q); else if (first) Object.assign(S.cfg.players.find(z => z.id === q.id), q);
    }
    for (const c of list(d.cfg?.custom)) if (typeof c === 'string' && c.trim() && !S.cfg.custom.includes(c.slice(0, 24))) S.cfg.custom.push(c.slice(0, 24));
    for (const p of list(d.cfg?.plans).slice(0, 50).map(Coach.cleanPlan)) if (p && !S.cfg.plans?.some(q => q.id === p.id)) (S.cfg.plans ||= []).push(p); // 自編課表
    if (first && d.cfg) { if (COURTS[d.cfg.court]) S.cfg.court = d.cfg.court; if (d.cfg.lang === 'zh' || d.cfg.lang === 'en') S.cfg.lang = d.cfg.lang; S.cfg.net = d.cfg.net !== false; }
    if (!put('sessions', S.all)) throw new Error('full'); n += Form.restore(d.forms); local(); S.saveCfg(); return n;
  };
  S.sync = async () => {
    try {
      const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]); if (!db || !user) return;
      const id = await user.id(); if (!id) return;
      col = db.collection('data/users/' + id);
      col.onSnapshot(q => {
        const seen = new Set(); let ch = false;
        for (const d of q.docs) {
          const v = d.data(); seen.add(d.id);
          if (d.id === 'cfg') { if (v.up > S.cfg.up) { S.cfg = { ...cfg0, ...JSON.parse(JSON.stringify(v)) }; put('cfg', S.cfg); ch = true; } continue; }
          if (dead.has(d.id) || !Array.isArray(v.shots)) continue;
          if (!S.all[d.id] || v.up > S.all[d.id].up) { S.all[d.id] = norm(JSON.parse(JSON.stringify(v))); ch = true; }
        }
        if (!q.metadata?.fromCache) for (const k in S.all) if (!seen.has(k) && !dirty.has(k)) { delete S.all[k]; ch = true; } // 其他裝置刪掉的
        if (!S.cloud) { S.cloud = true; for (const k of [...dirty, ...dead]) later(k); ch = true; }
        if (ch) { local(); S.on(); }
      }, e => console.warn('db', e?.code || e));
    } catch (e) { console.warn('db', e); }
  };
  return S;
})();

const Clips = (() => {
  let db = null; const mem = new Map();
  const open = () => db ||= new Promise((ok, no) => { const r = indexedDB.open('hothand', 1); r.onupgradeneeded = () => r.result.createObjectStore('v'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const tx = async (m, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('v', m), r = f(t.objectStore('v')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); };
  const own = id => String(id).split('~')[0]; // 多人練習裡某個人的那一份，影片是同一支
  const range = id => IDBKeyRange.bound(id + ':', id + ':\uffff');
  return {
    // 存不進去（多半是空間不夠）就先放在記憶體，關掉網頁前還能傳出來
    add: (id, n, blob) => { const k = id + ':' + String(n).padStart(5, '0'); return tx('readwrite', s => s.put(blob, k)).catch(e => { mem.set(k, blob); throw e; }); },
    lost: id => (id = own(id), [...mem.keys()].some(k => k.startsWith(id + ':'))),
    thumb: (id, url) => tx('readwrite', s => s.put(url, 't' + id)),
    getThumb: id => tx('readonly', s => s.get('t' + id)).catch(() => null),
    get: async id => {
      id = own(id); let a = await tx('readonly', s => s.getAll(range(id))).catch(() => []) || [];
      if (Clips.lost(id)) { const k = await tx('readonly', s => s.getAllKeys(range(id))).catch(() => []) || [], all = a.map((b, i) => [k[i], b]); for (const q of mem) if (q[0].startsWith(id + ':')) all.push(q); a = all.sort((x, y) => x[0] < y[0] ? -1 : 1).map(q => q[1]); }
      return a.length ? new Blob(a, { type: a[0].type })  : null;
    },
    // 刪過空白片段的影片：留下來的是原本的哪幾段。和影片一起換，才不會對不上
    cut: id => tx('readonly', s => s.get('c' + own(id))).then(v => v || null).catch(() => null),
    swap: (id, blob, segs) => tx('readwrite', s => { id = own(id); s.delete(range(id)); s.put(segs, 'c' + id); return s.put(blob, id + ':00000'); }),
    has: async id => Clips.lost(id) || (await tx('readonly', s => s.count(range(own(id)))).catch(() => 0)) > 0,
    remove: id => { for (const k of mem.keys()) if (k.startsWith(id + ':')) mem.delete(k); return tx('readwrite', s => { s.delete('t' + id); s.delete('c' + id); s.delete(IDBKeyRange.bound('t' + id + '~', 't' + id + '~\uffff')); return s.delete(range(id)); }).catch(() => {}); },
    clear: () => tx('readwrite', s => { s.delete(IDBKeyRange.upperBound('tcard-', true)); return s.delete(IDBKeyRange.lowerBound('tcard-\uffff', true)); }), // 球員卡的照片（tcard-…）留著
  };
})();

// 介面語言：英文為主，可切換中文
const _ = (en, zh) => Store.cfg.lang === 'zh' ? zh : en;
const DRILLS = { mix: ['Mixed shooting', '綜合投籃'], ft: ['Free throws', '罰球'], '3pt': ['Three-pointers', '三分球'], mid: ['Mid-range', '中距離'], rim: ['At the rim', '籃下'], dr: ['Ball handling', '運球練習'] };
const dname = d => DRILLS[d] ? _(...DRILLS[d]) : d;
