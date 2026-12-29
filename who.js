// 多人同框：靠球衣和球褲的顏色認出每一球是誰投的，各記各的。
// 只比顏色，不認臉；小圖只留在這台裝置
const Who = (() => {
  const MAX = 8, med = a => [...a].sort((x, y) => x - y)[a.length >> 1];
  const lin = v => (v /= 255) > .04045 ? ((v + .055) / 1.055) ** 2.4 : v / 12.92, cube = v => v > .008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116;
  const lab = (r, g, b) => { r = lin(r); g = lin(g); b = lin(b); const x = cube((.4124 * r + .3576 * g + .1805 * b) / .9505), y = cube(.2126 * r + .7152 * g + .0722 * b), z = cube((.0193 * r + .1192 * g + .9505 * b) / 1.089); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
  // 顏色差多少。同一件衣服在暗處和亮處會差很多，所以亮度只算一部分
  const off = (a, b, i = 0) => Math.hypot((a[i] - b[i]) * .55, a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]);
  const dist = (a, b) => Math.hypot(off(a, b), a.length > 3 && b.length > 3 ? off(a, b, 3) * .8 : 0);

  // 衣服的顏色取中間值。手臂常常擋在身體前面，先把和前臂同色的點拿掉；拿掉後剩太少，表示衣服本來就是這種顏色
  function cloth(c, skin) {
    if (skin) { const keep = c[0].map((_, i) => i).filter(i => off(lab(c[0][i], c[1][i], c[2][i]), skin) > 13); if (keep.length > .2 * c[0].length) c = c.map(v => keep.map(i => v[i])); }
    return lab(...c.map(med));
  }

  // 一張小圖裡球衣和球褲的顏色：先用骨架找到肩膀、髖部、膝蓋。p 是 0 到 1 的骨架座標
  function colors(d, N, p) {
    if (Math.min(p[5][2], p[6][2], p[11][2], p[12][2]) < .25) return null; const mid = (a, b) => [(p[a][0] + p[b][0]) / 2, (p[a][1] + p[b][1]) / 2], S = mid(5, 6), H = mid(11, 12), L = Math.hypot(H[0] - S[0], H[1] - S[1]);
    if (L < .1 || Math.abs((S[0] + H[0]) / 2 - .5) > .2 || H[1] < S[1]) return null; // 骨架抓到旁邊的人
    const strip = (a, b, lo, hi, r, c) => { for (let u = lo; u <= hi; u += .04) for (let v = -1; v <= 1; v += .2) { const x = Math.floor((a[0] + (b[0] - a[0]) * u + v * r) * N), y = Math.floor((a[1] + (b[1] - a[1]) * u) * N); if (x < 0 || y < 0 || x >= N || y >= N) continue; const o = (y * N + x) * 4; for (let k = 0; k < 3; k++) c[k].push(d[o + k]); } return c; };
    const top = strip(S, H, .2, .8, Math.max(.12 * L, .3 * Math.abs(p[5][0] - p[6][0])), [[], [], []]), low = [[], [], []]; for (const [h, k] of [[11, 13], [12, 14]]) strip(p[h], p[k][2] > .25 ? p[k] : [p[h][0], p[h][1] + .8 * L], .38, .72, .06 * L, low); // 上衣常蓋到大腿，所以看靠近膝蓋的那一半；膝蓋看不到時當作腿是直的
    if (top[0].length < 20) return null; const arm = [[], [], []]; for (const [e, w] of [[7, 9], [8, 10]]) if (Math.min(p[e][2], p[w][2]) > .25) strip(p[e], p[w], .1, .8, .02 * L, arm); const skin = arm[0].length > 20 && lab(...arm.map(med));
    return [cloth(top, skin), low[0].length > 20 ? cloth(low, skin) : null];
  }
  // 幾張小圖合起來看。回傳顏色和最清楚的那張
  async function read(look) {
    const N = Math.sqrt(look[0].length / 4), all = [];
    for (const d of look) { const c = colors(d, N, await Pose.points(big(d, N))); if (c) all.push([c, d]); }
    const mid = k => { const a = all.map(o => o[0][k]).filter(Boolean); return a.length ? [0, 1, 2].map(i => Math.round(med(a.map(v => v[i])))) : []; }, top = mid(0); if (!top.length) return null;
    return { s: [...top, ...mid(1)], d: all.reduce((a, o) => off(o[0][0], top) < off(a[0][0], top) ? o : a)[1], N };
  }
  // 骨架模型要 192×192
  function big(d, N) { const o = new Uint8ClampedArray(192 * 192 * 4), k = N / 192; for (let j = 0, q = 0; j < 192; j++) for (let i = 0; i < 192; i++, q += 4) { const z = ((j * k | 0) * N + (i * k | 0)) * 4; o[q] = d[z]; o[q + 1] = d[z + 1]; o[q + 2] = d[z + 2]; o[q + 3] = 255; } return new ImageData(o, 192, 192); }

  // ---- 分組 ----
  // s.who：這次練習裡的每一個人 {p: 球員 id 或 null, c: 顏色}，位置固定不變；合併掉的留 null。
  // 每一球 q.u 是第幾個人，沒有 u 表示不確定；q.uh 表示使用者自己指定的
  const SAME = 15, NEW = 21, GAP = 5;
  const mine = (s, j) => s.shots.filter(q => q.u === j);
  function centre(s, j) { const a = mine(s, j).filter(q => q.s).map(q => q.s), w = s.who[j]; if (!a.length) return; const six = a.filter(v => v.length > 3), m = (v, i) => med(v.map(q => q[i])); w.c = [0, 1, 2].map(i => m(a, i)).concat(six.length ? [3, 4, 5].map(i => m(six, i)) : []); }
  const rank = (s, c) => s.who.map((w, j) => [w?.c?.length ? dist(w.c, c) : 1e9, j]).filter(q => q[0] < 1e9).sort((a, b) => a[0] - b[0]);
  // 最像誰就是誰。和兩個人都差不多像就不猜，留給使用者
  function put(s, q) {
    delete q.u; if (!q.s) return; const r = rank(s, q.s), [a, b] = r;
    if (a && a[0] < SAME) { if (!b || b[0] - a[0] > GAP) q.u = a[1]; return; }
    // 有點像又不夠像：同樣的顏色出現三次以上，就是另一個穿得接近的人
    const like = a && a[0] < NEW ? s.shots.filter(o => o !== q && o.u == null && !o.uh && o.s && dist(o.s, q.s) < 8) : []; if (a && a[0] < NEW && like.length < 2) return;
    let j = s.who.length; if (j >= MAX) { j = s.who.findIndex((w, i) => w && !w.p && !mine(s, i).length); if (j < 0) return; } s.who[j] = { p: null, c: q.s.slice() }; q.u = j; for (const o of like) o.u = j;
  }
  function join(s, from, to) { for (const q of s.shots) if (q.u === from) q.u = to; s.who[from] = null; centre(s, to); }
  // 新的一球分給最像的人，再看有沒有哪兩組其實是同一個人
  function add(s, q) { put(s, q); if (q.u != null) { centre(s, q.u); tidy(s); } }
  function tidy(s) {
    for (let again = true; again;) {
      again = false; const on = s.who.map((w, j) => w?.c?.length && mine(s, j).length ? j : -1).filter(j => j >= 0);
      for (const a of on) for (const b of on) if (!again && a < b && !(s.who[a].p && s.who[b].p) && dist(s.who[a].c, s.who[b].c) < SAME * .7) { s.who[b].p ? join(s, a, b) : join(s, b, a); again = true; }
    }
  }
  // 結束時全部重看一次：前面幾球分的時候還不知道後面有誰。只出現一次、又很像別人的，歸給那個人或標成不確定
  function settle(s) {
    const free = q => q.s && !q.uh;
    for (let n = 0; n < 3; n++) {
      for (const q of s.shots) if (free(q)) { const r = rank(s, q.s).filter(v => mine(s, v[1]).length), [a, b] = r; if (a && a[0] < SAME && (!b || b[0] - a[0] > GAP)) q.u = a[1]; else if (a && a[0] < NEW) put(s, q); else if (!a) put(s, q); }
      s.who.forEach((w, j) => w && centre(s, j)); tidy(s);
    }
    s.who = s.who.map((w, j) => w && mine(s, j).length ? w : null); while (s.who.length && !s.who.at(-1)) s.who.pop();
  }
  // 沒有先選多人的練習：看起來真的有兩個人以上在投，才問要不要分開記
  function guess(s) {
    if (s.who || s.solo || s.play || s.src === 'manual') return null; const t = { who: [], shots: s.shots.filter(q => q.s).map(q => ({ s: q.s, q })) }; if (t.shots.length < 6) return null;
    for (const q of t.shots) add(t, q); settle(t); const big = t.who.map((w, j) => w && mine(t, j).length >= Math.max(3, t.shots.length * .1) ? j : -1).filter(j => j >= 0);
    return big.length > 1 && big.some(a => big.some(b => dist(t.who[a].c, t.who[b].c) > 28)) ? t : null;
  }
  // 使用者說不只一個人：不管像不像都分。真的只看到一種衣服，就先放在同一個人，再一球一球改
  function force(s) { delete s.solo; const t = { who: [], shots: s.shots.filter(q => q.s).map(q => ({ s: q.s, q })) }; for (const q of t.shots) add(t, q); if (t.shots.length) settle(t); if (!t.who.some(Boolean)) { t.who = [{ p: null, c: [] }]; t.shots = s.shots.map(q => ({ q, u: 0 })); s.who = t.who; s.ct = 1e6; for (const q of s.shots) q.u = 0; return; } split(s, t); }
  function split(s, t) { s.who = t.who; for (const q of t.shots) if (q.u != null) q.q.u = q.u; settle(s); }
  // 同一天剛一起投過：先記得那些人的衣服和名字
  function recent(s) { const o = Store.list().find(o => o.who && o.id !== s.id && Math.abs(s.start - o.start) < 4 * 36e5); return o ? o.who.filter(w => w?.p && w.c?.length).map(w => ({ p: w.p, c: w.c.slice() })) : []; }

  // ---- 每個人自己的紀錄 ----
  // 把多人練習裡某個人的部分變成一次練習，統計、熱區、球員卡都直接沿用；投籃是同一份資料，改了兩邊都會變
  function part(s, j) {
    const shots = mine(s, j), b = []; for (const q of shots) if (q.n) b.push(...(s.b || []).filter(t => t < q.t).slice(-q.n));
    const o = { ...s, id: `${s.id}~${j}`, base: s, at: j, player: s.who[j].p, shots, b: [...new Set(b)].sort((x, y) => x - y) }; delete o.who; if (s.auto) o.drill = autoDrill(o); return o;
  }
  const parts = s => s.who ? s.who.map((w, j) => w && mine(s, j).length ? part(s, j) : null).filter(Boolean) : [s];
  // 統計用：多人練習拆成每個人的，還沒說是誰的不算進任何人
  const all = () => Store.list().flatMap(parts).filter(s => !s.base || s.player);
  const find = k => { const [id, j] = String(k).split('~'), s = Store.all[id]; return !s || j == null ? s : s.who?.[j] && mine(s, +j).length ? part(s, +j) : s; };

  // ---- 畫面 ----
  const name = (s, j) => { const w = s.who?.[j], p = w?.p && Store.cfg.players.find(p => p.id === w.p); return j == null ? _('Not sure who', '不確定是誰') : p ? p.name === '我' || p.name === 'Me' ? _('Me', '我') : p.name : _(`Shooter ${s.who.slice(0, j + 1).filter(Boolean).length}`, `投籃者 ${s.who.slice(0, j + 1).filter(Boolean).length}`); };
  const css = c => { const y = (c[0] + 16) / 116, f = v => v ** 3 > .008856 ? v ** 3 : (v - 16 / 116) / 7.787, X = .9505 * f(y + c[1] / 500), Y = f(y), Z = 1.089 * f(y - c[2] / 200); return `rgb(${[3.2406 * X - 1.5372 * Y - .4986 * Z, -.9689 * X + 1.8758 * Y + .0415 * Z, .0557 * X - .204 * Y + 1.057 * Z].map(v => Math.round(255 * Math.max(0, Math.min(1, v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055))))})`; };
  const pics = {}; // 這次開著網頁時看過的照片
  const key = (s, j) => `${s.id}~${j}`;
  const face = (s, j) => { const c = s.who[j]?.c || [], u = pics[key(s, j)]; return `<i class="wf" data-w="${h(key(s, j))}" style="${u ? `background-image:url(${u})` : `background:linear-gradient(${c.length ? css(c) : '#3a414c'} 55%,${c.length > 3 ? css(c.slice(3)) : c.length ? css(c) : '#3a414c'} 55%)`}"></i>`; };
  async function faces(s, box) { for (const e of box.querySelectorAll('[data-w]')) { const k = e.dataset.w; pics[k] ||= await Clips.getThumb(k) || undefined; if (pics[k] && e.isConnected) e.style.background = `url(${pics[k]}) center/cover`; } }
  // 小圖存成照片：裁中間那一塊，看得出是誰就好
  function photo({ d, N }) { const a = document.createElement('canvas'), b = document.createElement('canvas'); a.width = a.height = N; a.getContext('2d').putImageData(new ImageData(d, N, N), 0, 0); b.width = 160; b.height = 200; b.getContext('2d').drawImage(a, N * .16, N * .06, N * .68, N * .85, 0, 0, 160, 200); return b.toDataURL('image/jpeg', .8); }
  // got：每一球的小圖。每個人用最像他平均顏色的那一張
  function keepPics(s, got) { s.who?.forEach((w, j) => { if (!w) return; const a = mine(s, j).filter(q => got.has(q)).sort((x, y) => dist(x.s, w.c) - dist(y.s, w.c))[0]; if (a && w.c.length) { const u = pics[key(s, j)] = got.get(a); if (u) Clips.thumb(key(s, j), u).catch(() => {}); } }); }

  // 照片是之前從影片補的：每個人挑最像的那一球，找回那張
  async function recall(s) { for (let j = 0; j < (s.who?.length || 0); j++) { const w = s.who[j]; if (!w?.c?.length || pics[key(s, j)]) continue; for (const q of mine(s, j).filter(q => q.s).sort((x, y) => dist(x.s, w.c) - dist(y.s, w.c)).slice(0, 5)) { const u = await Clips.getThumb(`${s.id}~q${q.t}`); if (u) { pics[key(s, j)] = u; await Clips.thumb(key(s, j), u).catch(() => {}); break; } } } }

  // 這是誰：選已有的球員或加新的。同一個人選兩次就合併
  function ask(s, j, done) {
    const d = $('#dlg'), c = Store.cfg, w = s.who[j], n = mine(s, j), set = id => { const o = s.who.findIndex((q, i) => q?.p === id && i !== j); if (o >= 0) join(s, j, o); else w.p = id; d.close(); done(); };
    d.innerHTML = `<h2>${_('Who is this?', '這是誰？')}</h2><div class="wa">${face(s, j)}<div><p>${n.reduce((x, q) => x + q.m, 0)}/${n.length}</p><p class="mut sm">${_('Pick a name and these shots go to that player’s stats. Pick the same name twice to merge.', '選好名字後，這些球會算進那個人的紀錄。如果同一個人被分成兩個，選一樣的名字就會合併。')}</p></div></div>
    <div class="acts">${c.players.map((p, i) => `<button data-p="${i}" aria-pressed="${p.id === w.p}">${h(p.name === '我' || p.name === 'Me' ? _('Me', '我') : p.name)}</button>`).join('')}</div><form id="wn" class="form" style="grid-template-columns:minmax(0,1fr) auto;align-items:end;margin-top:16px"><label>${_('Someone new', '新的人')}<input id="wi" maxlength="20" placeholder="${_('Name', '名字')}"></label><button>${_('Add', '新增')}</button></form><div class="acts"><button id="wx">${_('Close', '關閉')}</button></div>`;
    d.querySelectorAll('[data-p]').forEach(b => b.onclick = () => set(c.players[b.dataset.p].id)); $('#wx').onclick = () => d.close();
    $('#wn').onsubmit = e => { e.preventDefault(); const v = $('#wi').value.trim(); if (!v) return; const old = c.players.find(p => p.name === v), p = old || { id: uid('p'), name: v, hand: 'r' }; if (!old) { c.players.push(p); Store.saveCfg(); } set(p.id); };
    d.showModal(); faces(s, d);
  }
  // 這一球換人投
  function give(s, q, j) { const o = q.u; if (j == null) delete q.u; else q.u = j; q.uh = 1; if (o != null && s.who[o]) centre(s, o); }
  // 開始前：要不要分人。不問有幾個人：先說人數反而容易分錯（一次看錯就佔掉一個名額）
  function setup(s, done) {
    const d = $('#dlg'); let on = !!s.who;
    const draw = () => { d.innerHTML = `<h2>${_('Shooting with friends?', '有人一起投？')}</h2><p style="margin:10px 0 16px">${_('Take turns at the same hoop. hothand tells you apart by the colour of your shirt and shorts, and keeps separate stats for each of you.', '大家輪流投同一個籃框，hothand 會用球衣和球褲的顏色分出是誰投的，各記各的。')}</p>
      <div class="kinds" role="group"><button data-k="0" aria-pressed="${!on}"><b>${_('Just me', '只有我')}</b><small>${_('One set of stats', '全部算同一個人')}</small></button><button data-k="1" aria-pressed="${on}"><b>${_('Several of us', '好幾個人')}</b><small>${_('Separate stats for each', '自動分人，各記各的')}</small></button></div>
      <p class="mut sm" style="margin-top:14px">${_('Wear clearly different colours. Two people in the same outfit can’t be told apart. Names come later, from a photo of each shooter.', '衣服顏色要明顯不同，穿一樣的兩個人分不出來。名字不用先填，投完再看照片選。')}</p><div class="acts"><button class="pri" id="wy">${_('Done', '完成')}</button></div>`;
      d.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { on = b.dataset.k === '1'; draw(); }); $('#wy').onclick = () => { if (on) s.who ||= recent(s); else delete s.who; d.close(); done(); }; };
    draw(); d.showModal();
  }
  return { read, dist, add, settle, guess, split, force, recall, recent, part, parts, all, find, name, face, faces, photo, keepPics, ask, give, setup, mine, colors };
})();
