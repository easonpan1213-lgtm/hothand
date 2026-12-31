let toastT; function toast(t) { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => e.hidden = true, 6000); }
{
const V = $('#view'), day = 864e5, ui = { range: 30, player: 'all', drill: 'all', metric: 'p', sort: 'n', q: '', logQ: '' };
const splits = c => [[_('Paint', '禁區'), q => !isThree(c, q.x, q.y) && inPaint(c, q.x, q.y)], [_('Mid-range', '中距離'), q => !isThree(c, q.x, q.y) && !inPaint(c, q.x, q.y)], [_('Three', '三分'), q => isThree(c, q.x, q.y)]];
const count = a => a.reduce((o, s) => { o.n += s.shots.length; o.m += s.shots.reduce((x, q) => x + q.m, 0); o.t += s.secs; return o; }, { m: 0, n: 0, t: 0 });
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null, vals = (a, k) => a.map(s => s[k]).filter(v => v != null);
const dkey = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const loc = () => _('en-US', 'zh-TW'), md = d => _(d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), `${d.getMonth() + 1}/${d.getDate()}`);
const when = t => { const n = Math.round((dkey(Date.now()) - dkey(t)) / day), d = new Date(t); return (n === 0 ? _('Today', '今天') : n === 1 ? _('Yesterday', '昨天') : md(d)) + ' ' + d.toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit', hour12: false }); };
const dur = s => s < 60 ? _(`${Math.round(s)} sec`, `${Math.round(s)} 秒`) : s < 3600 ? _(`${Math.round(s / 60)} min`, `${Math.round(s / 60)} 分鐘`) : _(`${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min`, `${Math.floor(s / 3600)} 小時 ${Math.round(s % 3600 / 60)} 分`);
const shotsN = n => _(`${n} shot${n === 1 ? '' : 's'}`, `${n} 球`), plab = p => p.name === '我' || p.name === 'Me' ? _('Me', '我') : p.name;
const whoIn = s => s.who ? s.who.map((w, j) => w && Who.name(s, j)).filter(Boolean).join(_(', ', '、')) : pname(s.player);
const pname = id => { const p = Store.cfg.players.find(p => p.id === id); return p ? plab(p) : _('Removed player', '已移除的球員'); };
const DC = { mix: 1, ft: 2, '3pt': 3, mid: 4, rim: 5 }, dcol = d => `var(--c${DC[d] || 6})`, drills = () => [...Object.keys(DRILLS), ...Store.cfg.custom];
const opt = (a, v) => a.map(([k, n]) => `<option value="${h(k)}" ${k === v ? 'selected' : ''}>${h(n)}</option>`).join('');
const seg = (id, a, v) => `<div class="seg" id="${id}" role="group">${a.map(([k, n]) => `<button data-v="${k}" aria-pressed="${k === v}">${n}</button>`).join('')}</div>`;
const onSeg = (id, f) => $('#' + id)?.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) f(b.dataset.v); });
const langSeg = () => `<div class="lang" id="lang" role="group" aria-label="Language"><button data-v="en" aria-pressed="${_(true, false)}">EN</button><button data-v="zh" aria-pressed="${_(false, true)}" lang="zh-Hant">中文</button></div>`;
// 設定裡可以關掉的按鈕，沒設過就是顯示
const shows = k => Store.cfg[k] !== false, CANSAY = !!(self.SpeechRecognition || self.webkitSpeechRecognition);
const GEAR = '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>';
const onLang = () => onSeg('lang', v => { Store.cfg.lang = v; Store.saveCfg(); route(); });
const S3 = (m, n) => `<div><b class="num">${m}</b>${_('Makes', '命中')}</div><div><b class="num">${n}</b>${_('Attempts', '出手')}</div><div><b class="num">${pct(m, n)}</b>${_('Accuracy', '命中率')}</div>`;
// 同一段練習同時產生兩張圖
const courts = (shots, court) => `<div class="two"><figure class="card"><h2>${_('Shot map', '投籃點')}</h2>${courtSVG(shots, { mode: 'dot', court, label: _('Shot map', '投籃點') })}<div class="key"><span><i style="background:#ff6b30;border-radius:50%"></i>${_('Make', '命中')}</span><span>✕ ${_('Miss', '沒進')}</span></div></figure><figure class="card"><h2>${_('Heat zones', '熱區')}</h2>${courtSVG(shots, { mode: 'zone', court, label: _('Heat zones', '熱區') })}<div class="key"><span><i style="background:var(--hot)"></i>${_('Hot', '手感熱')}</span><span><i style="background:var(--avg)"></i>${_('Average', '普通')}</span><span><i style="background:var(--cold)"></i>${_('Cold', '待加強')}</span></div></figure></div>`;
const sessRow = s => { const c = count([s]); return `<a class="row" href="#${h(s.id)}"><div><p><b>${h(Coach.name(s) || dname(s.drill))}</b></p><small class="mut">${h([when(s.start), whoIn(s), dur(s.secs), s.place, ...(s.tags || [])].filter(Boolean).join(' · '))}</small></div><div><span class="num">${pct(c.m, c.n)}</span><small class="mut" style="text-align:right">${c.n ? `${c.m}/${c.n}` : Moves.drib(s.b.length)}</small></div></a>`; };
// 按兩下才刪除
const sure = (b, t, f) => b.onclick = () => { if (b.dataset.s) return f(); b.dataset.s = 1; const o = b.textContent; b.textContent = t; setTimeout(() => { delete b.dataset.s; b.textContent = o; }, 3500); };
const again = () => _('Tap again to confirm', '再按一次確認');
// 運球總數和每種動作的成績
const dribs = (s, B, runs) => { const n = s.shots.filter(q => q.n); return [[B, _('Total', '總次數')], [Math.max(0, ...runs.map(r => r.n), ...n.map(q => q.n)), _('Longest run', '最長連續')], [n.length ? mean(n.map(q => q.n)).toFixed(1) : '–', _('Before a shot', '出手前平均')]]; };
const moveRows = s => {
  const fact = (k, a) => { const r = vals(a, 'r'), d = vals(a, 'n'), l = a.filter(q => q.f === 0), R = a.filter(q => q.f === 1), mk = q => `${q.reduce((x, y) => x + y.m, 0)}/${q.length}`; return [k < 4 && r.length && _(`Release ${mean(r).toFixed(2)} s`, `出手 ${mean(r).toFixed(2)} 秒`), k > 1 && d.length && _(`${mean(d).toFixed(1)} dribbles before`, `出手前運球 ${mean(d).toFixed(1)} 次`), R.length && _('Right ', '右手 ') + mk(R), l.length && _('Left ', '左手 ') + mk(l)].filter(Boolean).join(' · '); };
  return Object.keys(Moves.KIND).map(k => [k, s.shots.filter(q => q.w === +k)]).filter(r => r[1].length).map(([k, a]) => ({ name: _(...Moves.KIND[k]), fact: fact(+k, a), m: a.reduce((x, q) => x + q.m, 0), n: a.length }));
};
const movesHTML = (s, B, runs) => {
  const by = moveRows(s);
  return `${B ? `<section class="sec"><h2>${_('Dribbles', '運球')}</h2><div class="stats s">${dribs(s, B, runs).map(([v, t]) => `<div><b class="num">${v}</b>${t}</div>`).join('')}</div>${B === s.shots.reduce((x, q) => x + (q.n || 0), 0) ? `<p class="mut sm" style="margin-top:12px">${_('Counted from when you start your move until you shoot. Dribbling back to your spot isn’t counted.', '從你開始做動作算到出手，運球走回定位的不算。')}</p>` : ''}</section>` : ''}
    ${by.length ? `<section class="sec"><h2>${_('Moves', '動作')}</h2>${by.map(r => `<div class="row"><div><p><b>${r.name}</b></p><small class="mut">${r.fact}</small></div><div><span class="num">${pct(r.m, r.n)}</span><small class="mut" style="text-align:right">${r.m}/${r.n}</small></div></div>`).join('')}<p class="mut sm" style="margin-top:12px">${_('Judged automatically from how you moved. Dribbles hidden behind your body aren’t counted. Tap a shot in the timeline to fix one.', '依照移動方式自動判斷。被身體擋住的運球數不到。判錯的話，點時間軸上的那一球就能修改。')}</p></section>` : ''}`;
};
// 沒進的原因：方向圖、一句結論，再依距離分開看
const WHY = { 1: [['Most misses are short.', '沒進的球大多偏短。'], ['Bend your knees more and finish the push from your legs.', '試著多屈膝，用腿的力量把球送出去。']], 2: [['Most misses are long.', '沒進的球大多偏長。'], ['Keep the same arc and use a little less force.', '弧度不變，力量收一點。']], 3: [['Most misses go left.', '沒進的球大多偏左。'], ['Check that your elbow and follow-through point at the rim.', '檢查手肘和出手後的手指有沒有對準籃框。']], 4: [['Most misses go right.', '沒進的球大多偏右。'], ['Check that your elbow and follow-through point at the rim.', '檢查手肘和出手後的手指有沒有對準籃框。']] };
const whySay = T => { const hb = Miss.habit(T); return { line: hb.length ? hb.map(k => _(...WHY[k][0])).join(_(' ', '')) : T.known < 4 ? _('Not enough clear misses to see a habit yet.', '看得清楚的球還不夠多，看不出習慣。') : _('No clear habit. Your misses go in different directions.', '沒有明顯的習慣，沒進的方向很分散。'), tips: [...new Set(hb.map(k => _(...WHY[k][1])))] }; };
const whyFacts = c => [1, 2, 3, 4].filter(k => c.n[k]).map(k => `${_(...Miss.DIR[k])} ${c.n[k]}`).join(' · ');
// 每次練習一列，看得出偏的方向有沒有在變
const whyDays = a => { const r = a.map(s => [s, Miss.count(s.shots)]).filter(q => q[1].known).slice(0, 6); return r.length > 1 ? r.map(([s, q]) => `<a class="row" href="#${h(s.id)}"><div><p>${when(s.start)}</p><small class="mut">${whyFacts(q)}</small></div><small class="mut">${_(`${q.known} judged`, `${q.known} 球看得出`)}</small></a>`).join('') : ''; };
const whyHTML = (shots, c, rows = '') => {
  const T = Miss.count(shots); if (!T.all) return ''; const { line, tips } = whySay(T), unk = T.all - T.known;
  const zone = rows || splits(c).map(([n, f]) => [n, Miss.count(shots.filter(q => q.x != null && f(q)))]).filter(r => r[1].known).map(([n, q]) => `<div class="row run"><div><p>${n}</p><small class="mut">${whyFacts(q)}</small></div><small class="mut">${_(`${q.known} judged`, `${q.known} 球看得出`)}</small></div>`).join('');
  return `<section class="sec"><h2>${_('Why shots missed', '沒進的原因')}</h2>${T.known ? `<div class="two"><div class="card">${missSVG(shots)}</div><div><p><b>${line}</b></p>${tips.map(t => `<p style="margin-top:6px">${t}</p>`).join('')}<div style="margin-top:12px">${zone}</div></div></div>` : ''}<p class="mut sm" style="margin-top:12px">${_(`${T.known} of ${T.all} misses could be judged${unk ? '. The rest are marked not sure' : ''}. Each miss counts once in the bars, on the side it was off the most. Directions are from where you shoot, facing the hoop.`, `沒進的 ${T.all} 球裡，${T.known} 球看得出方向${unk ? '，其餘標為不確定' : ''}。長條裡每一球只算一次，算在偏最多的方向。方向以你面向籃框為準。`)}</p></section>`;
};
// 球落在框的哪裡，和命中率走勢
const aimSay = shots => { const b = Aim.bins(shots), i = Aim.fair(shots) ? Aim.weak(b) : -1; if (i < 0) return ''; const at = [_('More than 12 cm left', '偏左超過 12 公分'), _('6 to 12 cm left', '偏左 6 到 12 公分'), _('Up to 6 cm left', '偏左 6 公分內'), _('Up to 6 cm right', '偏右 6 公分內'), _('6 to 12 cm right', '偏右 6 到 12 公分'), _('More than 12 cm right', '偏右超過 12 公分')][i]; return _(`${at}: ${b[i].m} of ${b[i].n} went in.`, `${at}：${b[i].n} 球只進 ${b[i].m} 球。`); };
const aimNotes = shots => { const M = shots.filter(q => q.m), O = shots.filter(q => !q.m), a = Aim.shown(shots), m = a.filter(q => q.m).length; return [_(`Drawn: ${m} of ${M.length} makes, ${a.length - m} of ${O.length} misses. The rest couldn’t be measured from this camera angle.`, `進的 ${M.length} 球畫出 ${m} 球，沒進的 ${O.length} 球畫出 ${a.length - m} 球，其他的從這個鏡頭角度量不出來。`), !Aim.fair(shots) && _('Accuracy by offset is hidden, because too few misses have a measured distance and it would look too high.', '沒進的球量得出公分的太少，各段命中率會虛高，所以先不畫。'), _('Depth can’t be measured on makes, so they sit on the centre line. Misses are placed from the ball’s path and bounce; those with only a direction sit at the rim’s edge on that side.', '進球的前後量不到，都排在中線上。沒進的球從飛行和彈出的方向推回，只看得出方向的排在那一側的框邊。')].filter(Boolean); };
const aimHTML = shots => { const a = Aim.shown(shots); if (a.length < 5) return ''; const s = aimSay(shots); return `<section class="sec" id="aim"><h2>${_('Where the ball reached the rim', '球落在框的哪裡')}</h2><div class="two"><div class="card">${aimSVG(shots)}</div><div>${s ? `<p><b>${s}</b></p>` : ''}<div class="key"><span><i style="background:#ff6b30;border-radius:50%"></i>${_('Make', '命中')}</span><span><i style="border:2px solid #e6ebf1;border-radius:50%"></i>${_('Miss', '沒進')}</span><span><i style="background:#ffffff2e"></i>${_('Target: within 6 cm', '建議範圍：左右 6 公分內')}</span></div><p class="mut sm" style="margin-top:12px">${Aim.fair(shots) ? _('The bars show accuracy by how many centimetres left or right of the centre.', '下面的長條是命中率，依球偏離框心左右幾公分來分。') : ''}${_(' ', '')}${aimNotes(shots).join(_(' ', ''))}</p></div></div></section>`; };
const rollHTML = shots => { const R = Aim.roll(shots); return R ? `<section class="sec" id="roll"><h2>${_('Accuracy trend', '命中率走勢')}</h2>${rollSVG(R)}<p class="mut sm" style="margin-top:8px">${_(`Each point is your last ${R.k} shots. The numbers below are shot numbers.`, `每點為最近 ${R.k} 球，橫軸是第幾球。`)}</p></section>` : ''; };
// 多人一起投：每個人一列，點進去看自己的投籃點、熱區和姿勢
const whoHTML = s => {
  if (!s.who) { const t = Who.guess(s); return t ? `<section class="card" style="margin-bottom:28px"><h2>${_(`It looks like ${t.who.filter(Boolean).length} people were shooting`, `看起來有 ${t.who.filter(Boolean).length} 個人在投`)}</h2><p>${_('Judged by shirt and shorts colour. Keep separate stats for each?', '從球衣和球褲的顏色判斷的。要分開記嗎？')}</p><div class="acts"><button class="pri" id="wY">${_('Separate them', '分開記')}</button><button id="wN">${_('It was one person', '只有一個人')}</button></div></section>` : s.id && s.src !== 'demo' ? `<p class="mut" id="crewN" role="status" data-id="${h(s.id)}" style="margin-bottom:28px" ${Fill.crewNote(s.id) ? '' : 'hidden'}>${Fill.crewNote(s.id)}</p>` : ''; }
  const row = (j, a) => { const m = a.reduce((x, q) => x + q.m, 0); return j == null ? `<div class="wr"><span class="no">?</span><div><b>${Who.name(s)}</b><small class="mut">${_('Tap the shot in the timeline to say who', '點時間軸上的那一球，選是誰投的')}</small></div><span class="num">${a.length}</span></div>` : `<div class="wr"><a href="#${h(s.id)}~${j}">${Who.face(s, j)}<div><b>${h(Who.name(s, j))}</b><small class="mut">${m}/${a.length}</small></div><span class="num">${pct(m, a.length)}</span></a><button data-who="${j}">${s.who[j].p ? _('Rename', '改名字') : _('Who is this?', '這是誰？')}</button></div>`; };
  const none = s.shots.filter(q => q.u == null), un = s.who.some(w => w && !w.p);
  return `<section style="margin-bottom:28px"><h2>${_('Everyone', '每個人的成績')}</h2><p class="mut sm" style="margin:4px 0 8px">${un ? _('Pick a name for each photo so the shots count toward that player.', '看照片選名字，這些球才會算進那個人的紀錄。') : _('Tap a person for their own shot map, heat zones and form.', '點一個人，看那個人的投籃點、熱區和姿勢。')}</p>${s.who.map((w, j) => { const a = w && Who.mine(s, j); return a?.length ? [j, a] : null; }).filter(Boolean).sort((x, y) => y[1].length - x[1].length).map(([j, a]) => row(j, a)).join('')}${none.length ? row(null, none) : ''}</section>`;
};
const whoWire = (s, sv) => {
  Who.faces(s.base || s, V); V.querySelectorAll('[data-who]').forEach(b => b.onclick = () => Who.ask(s, +b.dataset.who, sv)); if ($('#wn1')) $('#wn1').onclick = () => Who.ask(s.base, s.at, () => { Store.save(s); s.base.who[s.at] ? route() : location.hash = s.base.id; });
  const apart = f => async () => { f(); if (Live.maybe?.id === s.id) Who.keepPics(s, Live.maybe.pics); await Who.recall(s); if (location.hash.slice(1) !== s.id) { Store.save(s); location.hash = s.id; } else sv(); }; if ($('#wF')) $('#wF').onclick = apart(() => Who.force(s));
  if ($('#wY')) { $('#wY').onclick = apart(() => Who.split(s, Who.guess(s))); $('#wN').onclick = () => { s.solo = 1; sv(); }; }
};
const guideCard = () => `<h2>${_('Where you put the camera decides what it can track', '鏡頭放哪裡，決定測得到什麼')}</h2>${guideHTML()}`;

// 第一次開始前先看鏡頭位置說明；之後直接開鏡頭，由鏡頭自己檢查
function start(p) {
  Coach.next = p?.k ? p : null;
  if (Store.cfg.guided) return Live.camera();
  const d = $('#dlg'); d.innerHTML = `${guideCard()}<div class="acts"><button class="pri" id="g1">${_('Open camera', '開啟鏡頭')}</button><button id="g2">${_('Close', '關閉')}</button></div>`;
  $('#g1').onclick = () => { Store.cfg.guided = true; Store.saveCfg(); d.close(); Live.camera(); }; $('#g2').onclick = () => d.close(); d.showModal(); d.scrollTop = 0;
}

async function backup() {
  const n = Store.list().length + Form.list().length; if (!n) return toast(_('No workouts to export yet.', '還沒有練習可以匯出。'));
  const data = new Blob([Store.dump()], { type: 'application/json' }), filename = `hothand-${new Date().toLocaleDateString("sv")}.json`;
  if (self.claude?.use) {
    const d = await claude.use('downloads'); if (!d) return toast(_('Saving files isn’t available here. Open the page in a browser and try again.', '這裡不能儲存檔案，請用瀏覽器開啟後再試。'));
    try { await d.save({ filename, data }); } catch (e) { console.warn('save', e?.code || e); return toast(_('The backup wasn’t saved.', '備份沒有儲存。')); }
  } else { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  toast(_(`${n} workout${n > 1 ? 's' : ''} exported. Videos aren’t included.`, `已匯出 ${n} 次練習，不包含錄影。`));
}
async function restore(f) {
  try { if (f.size > 5e7) throw new Error('size'); const n = Store.restore(await f.text()); route(); toast(n ? _(`${n} workout${n > 1 ? 's' : ''} imported.`, `已匯入 ${n} 次練習。`) : _('Nothing new in this backup.', '這份備份裡沒有新的練習。')); }
  catch (e) { console.warn('import', e); toast(e.message === 'full' ? _('This browser is out of space.', '這個瀏覽器的空間不夠。') : _('This isn’t a hothand backup file.', '這不是 hothand 的備份檔。')); }
}

const U = { seg, onSeg, when, dur, sure, again, start: p => start(p), sendFile: f => sendFile(f) };
const views = {
  home() {
    const list = Store.list(), all = list.flatMap(s => s.who ? Who.parts(s).filter(p => p.player === Store.cfg.player) : [s]), today = all.filter(s => dkey(s.start) === dkey(Date.now())), T = count(today), use = today.length ? today : all.filter(s => s.start > Date.now() - 30 * day), U = count(use);
    const by = {}; for (const s of all) if (s.start > Date.now() - 30 * day) by[s.drill] = (by[s.drill] || 0) + s.secs;
    const D = {}; for (const s of today) D[s.drill] = (D[s.drill] || 0) + s.shots.length;
    const bars = Object.entries(by).sort((a, b) => b[1] - a[1]), mx = Math.max(...bars.map(b => b[1]), 1);
    const label = today.length ? _('Today', '今天') : U.n ? _('Last 30 days', '最近 30 天') : _('Set up your phone and shoot', '架好手機，開始投就好');
    V.innerHTML = `${Poster.hero({ m: U.m, n: U.n, title: label, text: _('hothand finds the hoop, follows the ball and counts your makes.', 'hothand 會自己找到籃框、追蹤球，並記下每一球有沒有進。') })}
    ${U.n ? `<div class="band"><div class="in">${courts(use.flatMap(s => s.shots), use[0].court)}</div></div>${Coach.home()}<div class="band"><div class="in">${Card.link(Store.cfg.player)}
    <div class="two"><section class="sec"><h2>${_('Recent practice', '最近練習')}</h2>${list.slice(0, 5).map(sessRow).join('')}<div class="acts"><button id="gl">${_('All workouts', '全部紀錄')}</button></div></section>
    <div><section class="sec"><h2>${_('Time per drill, last 30 days', '各項目練習時間（30 天）')}</h2>${bars.map(([d, v]) => `<div class="bar"><div><b>${h(dname(d))}</b><span>${dur(v)}</span></div><u><i style="width:${v / mx * 100}%;background:${dcol(d)}"></i></u></div>`).join('')}</section>
    ${Object.keys(D).length > 1 ? `<section class="sec"><h2>${_('Today’s attempts by drill', '今天的出手分配')}</h2><div class="hd card" style="gap:22px"><div style="flex:0 0 190px">${donutSVG(Object.entries(D).map(([d, v]) => ({ name: dname(d), v, c: dcol(d) })))}</div><div style="flex:1 1 150px">${Object.entries(D).map(([d, v]) => `<p><i style="display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:8px;background:${dcol(d)}"></i>${h(dname(d))} · ${v} (${pct(v, T.n)})</p>`).join('')}</div></div></section>` : ''}</div></div></div></div>`
      : `${Coach.home()}<div class="band"><div class="in"><section class="card">${guideCard()}</section></div></div>`}`;
    Poster.wire({ seg, onSeg }); $('#go').onclick = start; $('#gf').onclick = () => location.hash = 'form'; if ($('#gl')) $('#gl').onclick = () => location.hash = 'log';
  },

  form() { Form.views.page(V, U); },

  games() { Coach.page(V, U, 'game'); },

  plans() { Coach.page(V, U, 'plan'); },

  myplan() { Coach.editor(V, U); },

  card() { Card.page(V, U); },

  log() {
    const f = () => { const q = ui.logQ.trim().toLowerCase(), a = Store.list().filter(s => !q || [dname(s.drill), Coach.name(s), whoIn(s), s.place, s.note, ...(s.tags || [])].join(' ').toLowerCase().includes(q)); let m = ''; return a.slice(0, 200).map(s => { const k = new Date(s.start).toLocaleDateString(loc(), { year: 'numeric', month: 'long' }), t = k !== m ? `<h2 style="margin:26px 0 4px">${m = k}</h2>` : ''; return t + sessRow(s); }).join('') || `<p class="mut" style="padding:24px 0">${q ? _('Nothing matches that search.', '找不到符合的紀錄。') : _('No workouts yet. Your first one will show up here.', '還沒有紀錄。投完第一次後會出現在這裡。')}</p>`; };
    V.innerHTML = `<div class="band"><div class="in"><div class="hd"><h1>${_('Workouts', '紀錄')}</h1><button id="lf">${_('Form checks', '動作檢查')}</button></div><label style="margin-top:18px">${_('Search drill, player, place or tag', '搜尋項目、球員、場地或標籤')}<input id="lq" type="search" value="${h(ui.logQ)}"></label><div id="ll">${f()}</div></div></div>`;
    $('#lf').onclick = () => location.hash = 'form'; $('#lq').oninput = e => { ui.logQ = e.target.value; $('#ll').innerHTML = f(); };
  },

  progress() {
    const c = Store.cfg, since = ui.range === 'all' ? 0 : dkey(Date.now()) - (ui.range - 1) * day;
    const base = (ui.player === 'all' ? Store.list() : Who.all().filter(s => s.player === ui.player)).filter(s => s.start >= since), a = base.filter(s => ui.drill === 'all' || s.drill === ui.drill), T = count(a), shots = a.flatMap(s => s.shots);
    const days = {}; for (const s of a) (days[dkey(s.start)] ||= []).push(...s.shots);
    const M = { p: [_('Accuracy', '命中率'), '%', q => mean(q.map(s => s.m)) * 100, 0], a: [_('Arc', '入射角'), '°', q => mean(vals(q, 'a')), 0], r: [_('Release', '出手時間'), _(' s', ' 秒'), q => mean(vals(q, 'r')), 2], j: [_('Jump', '起跳'), _(' cm', ' 公分'), q => mean(vals(q, 'j')), 0] }, [, un, fn, fx] = M[ui.metric];
    const pts = Object.keys(days).map(Number).sort((x, y) => x - y).map(d => { const v = fn(days[d]), x = md(new Date(d)); return { v, x, tip: v == null ? '' : `${x} · ${v.toFixed(fx)}${un} · ${shotsN(days[d].length)}` }; }).filter(p => p.v != null);
    const grp = {}; for (const s of base) { const g = grp[s.drill] ||= { d: s.drill, n: 0, m: 0, t: 0, k: 0, last: 0 }, q = count([s]); g.n += q.n; g.m += q.m; g.t += s.secs; g.k++; g.last = Math.max(g.last, s.start); }
    const list = () => Object.values(grp).filter(g => g.n && dname(g.d).toLowerCase().includes(ui.q.trim().toLowerCase())).sort((x, y) => ({ n: y.n - x.n, p: y.m / y.n - x.m / x.n, t: y.t - x.t, l: y.last - x.last })[ui.sort]).map(g => `<button class="row" data-d="${h(g.d)}"><div><p><b>${h(dname(g.d))}</b></p><small class="mut">${_(`${g.m} makes · ${g.n - g.m} misses · ${g.k} workout${g.k > 1 ? 's' : ''} · ${dur(g.t)}`, `命中 ${g.m} · 沒進 ${g.n - g.m} · ${g.k} 次練習 · ${dur(g.t)}`)}</small></div><span class="num">${pct(g.m, g.n)}</span></button>`).join('') || `<p class="mut">${_('No drills match.', '沒有符合的項目。')}</p>`;
    const rank = c.players.map(p => ({ p, ...count(Who.all().filter(s => s.start >= since && s.player === p.id)) })).filter(r => r.n).sort((x, y) => y.m / y.n - x.m / x.n);
    V.innerHTML = `<div class="band"><div class="in"><h1>${_('Progress', '進步')}</h1><div class="form" style="margin-top:18px"><label>${_('Period', '期間')}<select id="pR">${opt([['7', _('Last 7 days', '最近 7 天')], ['30', _('Last 30 days', '最近 30 天')], ['90', _('Last 90 days', '最近 90 天')], ['all', _('All time', '全部')]], String(ui.range))}</select></label><label>${_('Player', '球員')}<select id="pP">${opt([['all', _('All players', '所有球員')], ...c.players.map(p => [p.id, plab(p)])], ui.player)}</select></label><label>${_('Drill', '項目')}<select id="pD">${opt([['all', _('All drills', '所有項目')], ...[...new Set([...drills(), ...Object.keys(grp)])].map(d => [d, dname(d)])], ui.drill)}</select></label></div>
    ${T.n ? `<div class="stats" style="margin:28px 0">${S3(T.m, T.n)}</div>
    ${seg('met', Object.entries(M).map(([k, v]) => [k, v[0]]), ui.metric)}<div style="margin-top:16px">${pts.length ? lineSVG(pts, { unit: un.length > 1 ? '' : un, max: ui.metric === 'p' ? 100 : undefined, fix: fx }) : `<p class="mut">${_('No data for this yet. It’s recorded when the camera is at half court.', '這段期間沒有這項數據。鏡頭放在中線時才會記錄。')}</p>`}</div>
    <div style="margin-top:34px">${courts(shots, a[0].court)}</div>
    ${aimHTML(shots)}${whyHTML(shots, COURTS[a[0].court] || COURTS.fiba, whyDays(a))}
    <div class="two"><section class="sec"><h2>${_('Stats by drill', '各項目統計')}</h2><div class="form"><label>${_('Search', '搜尋')}<input id="pq" type="search" value="${h(ui.q)}"></label><label>${_('Sort by', '排序')}<select id="ps">${opt([['n', _('Most attempts', '出手最多')], ['p', _('Best accuracy', '命中率最高')], ['t', _('Most time', '練最久')], ['l', _('Most recent', '最近練習')]], ui.sort)}</select></label></div><div id="pl">${list()}</div></section>
    ${rank.length > 1 ? `<section class="sec"><h2>${_('Accuracy by player', '球員命中率')}</h2>${rank.map(r => `<div class="bar"><div><b>${h(plab(r.p))}</b><span>${pct(r.m, r.n)} (${r.m}/${r.n})</span></div><u><i style="width:${r.m / r.n * 100}%;background:var(--c1)"></i></u></div>`).join('')}</section>` : ''}</div>` : `<p class="mut" style="padding:32px 0">${_('No shots in this range yet. Try another period, or go shoot a few.', '這個範圍還沒有投籃。換一個期間，或先去投幾球。')}</p>`}</div></div>`;
    $('#pR').onchange = e => { ui.range = e.target.value === 'all' ? 'all' : +e.target.value; route(); }; $('#pP').onchange = e => { ui.player = e.target.value; route(); }; $('#pD').onchange = e => { ui.drill = e.target.value; route(); };
    onSeg('met', v => { ui.metric = v; route(); });
    if ($('#pq')) { $('#pq').oninput = e => { ui.q = e.target.value; $('#pl').innerHTML = list(); }; $('#ps').onchange = e => { ui.sort = e.target.value; $('#pl').innerHTML = list(); }; $('#pl').onclick = e => { const b = e.target.closest('[data-d]'); if (b) { ui.drill = b.dataset.d; route(); scrollTo(0, 0); } }; }
  },

  me() {
    const c = Store.cfg, sv = () => Store.saveCfg();
    V.innerHTML = `<div class="band"><div class="in"><div class="hd"><h1>${_('Me', '我的')}</h1>${self.claude ? '<claude-share></claude-share>' : ''}</div>
    <a class="card setl" href="#settings"><svg viewBox="0 0 24 24" aria-hidden="true">${GEAR}</svg><span><b>${_('Settings', '設定')}</b><small class="mut">${_('Language, sounds, court, buttons, backup', '語言、音效、球場、按鈕、備份')}</small></span><i aria-hidden="true">›</i></a>
    <section class="sec"><h2>${_('Other ways to record', '其他記錄方式')}</h2><div class="acts" style="margin-top:0"><button id="mf">${_('Import a video', '匯入影片')}</button><button id="mm">${_('Count by hand', '手動計數')}</button></div></section>
    <div class="two"><section class="sec"><h2>${_('Players', '球員')}</h2>${c.players.length > 1 ? `<label style="margin-bottom:8px">${_('Practicing now', '目前練習的人')}<select id="cp">${opt(c.players.map(p => [p.id, plab(p)]), c.player)}</select></label>` : ''}${c.players.map((p, i) => { const q = count(Who.all().filter(s => s.player === p.id)); return `<div style="padding:12px 0;border-bottom:1px solid var(--line)"><div class="form" style="grid-template-columns:minmax(0,1fr) 130px"><label>${_('Name', '名字')}<input id="pn${i}" data-n="${i}" value="${h(plab(p))}" maxlength="20"></label><label>${_('Shooting hand', '慣用手')}<select id="ph${i}" data-h="${i}">${opt([['r', _('Right', '右手')], ['l', _('Left', '左手')]], p.hand)}</select></label></div><div class="hd" style="margin-top:8px"><small class="mut">${q.m}/${q.n} · ${pct(q.m, q.n)} · ${dur(q.t)}</small>${c.players.length > 1 ? `<button data-x="${i}">${_('Remove', '移除')}</button>` : ''}</div></div>`; }).join('')}<div class="acts"><button id="pa">${_('Add player', '新增球員')}</button></div></section>
    <div>${Cloud.box()}</div></div></div></div>`;
    $('#mf').onclick = () => $('#pick').click(); $('#mm').onclick = () => { Coach.next = null; Live.manual(); }; if ($('#cp')) $('#cp').onchange = e => { c.player = e.target.value; sv(); };
    V.querySelectorAll('[data-n]').forEach(e => e.onchange = () => { c.players[e.dataset.n].name = e.value.trim() || _('Player', '球員'); sv(); }); V.querySelectorAll('[data-h]').forEach(e => e.onchange = () => { c.players[e.dataset.h].hand = e.value; sv(); });
    V.querySelectorAll('[data-x]').forEach(e => sure(e, again(), () => { const [p] = c.players.splice(e.dataset.x, 1); Clips.remove('card-' + p.id); if (c.player === p.id) c.player = c.players[0].id; sv(); route(); }));
    $('#pa').onclick = () => { c.players.push({ id: uid('p'), name: _('Player ', '球員 ') + (c.players.length + 1), hand: 'r' }); sv(); route(); };
    Cloud.wire(sure);
  },

  // 平常不會動的選項和工具都放這裡
  settings() {
    const c = Store.cfg, sv = () => Store.saveCfg(), sw = (k, t, d, on) => `<label class="sw"><span>${t}<small class="mut">${d}</small></span><input type="checkbox" role="switch" data-sw="${k}" ${on ? 'checked' : ''}></label>`, row = (t, d, x) => `<div class="sw"><span>${t}${d ? `<small class="mut">${d}</small>` : ''}</span>${x}</div>`;
    V.innerHTML = `<div class="band"><div class="in" style="max-width:720px"><a href="#me" class="mut bk1">${_('‹ Me', '‹ 我的')}</a><h1>${_('Settings', '設定')}</h1>
    <section class="sec"><h2>${_('General', '一般')}</h2>${row(_('Language', '語言'), '', langSeg())}</section>
    <section class="sec"><h2>${_('Filming', '拍攝')}</h2>${sw('sound', _('Beep on every shot', '投籃提示音'), _('One sound for makes, another for misses.', '進球和沒進的聲音不一樣。'), c.sound)}${CANSAY ? sw('voice', _('Voice button while filming', '拍攝畫面的語音按鈕'), _('Say “make” or “miss” to correct the count. Always there when you count by hand.', '用說的補記進或沒進。手動計數時一直都有。'), c.voice) : ''}
    <div class="form" style="margin-top:16px"><label>${_('Court', '球場尺寸')}<select id="cs">${opt(Object.entries(COURTS).map(([k, v]) => [k, _(...v.name)]), c.court)}</select></label><label>${_('Net', '籃網')}<select id="cn">${opt([['1', _('Hoop has a net', '有籃網')], ['0', _('No net', '沒有籃網')]], c.net ? '1' : '0')}</select></label></div></section>
    <section class="sec"><h2>${_('Replays', '回放')}</h2><div class="form"><label>${_('Make effect', '進球特效')}<select id="sFx">${opt([['fire', _('Fire', '火焰')], ['bolt', _('Lightning', '閃電')], ['off', _('Off', '關閉')]], replayFx())}</select></label><label>${_('Shot meter', '投籃條')}<select id="sMt">${opt([['snd', _('With sound', '有音效')], ['on', _('Silent', '沒聲音')], ['off', _('Off', '關閉')]], Meter.mode())}</select></label></div>
    ${row(_('Shot meter sound', '投籃條音效'), _('Plays on makes in replays and saved videos.', '看回放和存影片時，投進會播這個音效。'), `<button id="mt">${_('Choose', '換音效')}</button>`)}</section>
    <section class="sec"><h2>${_('Buttons on a workout', '練習結果頁的按鈕')}</h2><p class="mut sm">${_('Turn off what you don’t use. Nothing is deleted, and you can turn it back on any time.', '用不到的可以關掉，不會刪除任何東西，隨時能再打開。')}</p>${sw('finale', _('Finale', '結束動畫'), _('Also plays by itself after a workout.', '開著時，練完也會自動播放。'), shows('finale'))}${sw('r3d', _('3D replay', '3D 回放'), _('Watch your shots again on a 3D court.', '在 3D 球場重看每一球。'), shows('r3d'))}${sw('fix', _('Video tools', '影片工具'), _('Delete empty parts, and analyse again.', '刪空白片段、重新分析。'), shows('fix'))}</section>
    <section class="sec"><h2>${_('My drills', '自訂項目')}</h2><p class="mut sm" style="margin-bottom:12px">${_('Workouts are sorted by where you shoot from. Add your own names here and pick them when you edit a workout.', '練習會依站位自動分類。可以在這裡加自己的項目，編輯紀錄時就能選。')}</p>${c.custom.length ? `<div class="acts" style="margin:0 0 14px">${c.custom.map((d, i) => `<button data-dx="${i}" aria-label="${_('Remove', '移除')} ${h(d)}">${h(d)} ✕</button>`).join('')}</div>` : ''}<form id="df" class="form" style="grid-template-columns:minmax(0,1fr) auto;align-items:end"><label>${_('New drill', '新增項目')}<input id="dn" maxlength="24" placeholder="${_('Left-hand pull-ups', '左側急停跳投')}"></label><button>${_('Add', '新增')}</button></form></section>
    ${Drive.box()}<section class="sec"><h2>${_('Data', '資料')}</h2><p class="mut">${Store.cloud ? _('Your stats sync to your account.', '數據已同步到你的帳號。') : self.claude ? _('Your stats are on this device. They sync to your account when you’re signed in.', '數據目前存在這台裝置，登入後會同步到你的帳號。') : Cloud.user ? _('Your stats are in your account and on this device, so you can film without a connection.', '數據存在你的帳號，這台裝置也有一份，沒網路也能拍。') : Cloud.on ? _('Sign in to see your stats on every device, or move them with a backup file.', '登入後每台裝置都看得到數據，也可以用備份檔搬。') : _('Your stats are saved in this browser only, with no account. Export a backup now and then, and use it to move to another device.', '數據只存在這個瀏覽器裡，不需要帳號。記得偶爾匯出備份，換裝置時也用它搬資料。')} ${Drive.box() ? _('Videos stay on the device that recorded them unless you back them up to your Google Drive.', '錄影會留在拍攝的那台裝置，除非你把它備份到 Google 雲端硬碟。') : _('Videos stay on the device that recorded them and are never uploaded.', '錄影只留在拍攝的那台裝置，不會上傳。')}</p><p class="mut" id="use"></p><div class="acts"><button id="bx">${_('Export backup', '匯出備份')}</button><button id="bi">${_('Import backup', '匯入備份')}</button><button id="cv">${_('Delete all videos', '刪除所有錄影')}</button></div></section>
    <section class="sec"><h2>${_('Help', '說明')}</h2><div class="acts" style="margin:0"><button id="gh">${_('Where to put the camera', '鏡頭要放哪裡')}</button><button id="md">${_('Watch the demo', '看示範')}</button></div></section></div></div>`;
    onLang(); $('#md').onclick = Live.demo; $('#gh').onclick = () => { const d = $('#dlg'); d.innerHTML = `${guideCard()}<div class="acts"><button class="pri" id="g2">${_('Close', '關閉')}</button></div>`; $('#g2').onclick = () => d.close(); d.showModal(); d.scrollTop = 0; };
    V.querySelectorAll('[data-sw]').forEach(e => e.onchange = () => { c[e.dataset.sw] = e.checked; sv(); }); $('#sFx').onchange = e => { c.fx = e.target.value; sv(); }; $('#sMt').onchange = e => { c.meter = e.target.value; sv(); };
    V.querySelectorAll('[data-dx]').forEach(e => sure(e, again(), () => { c.custom.splice(e.dataset.dx, 1); sv(); route(); }));
    $('#df').onsubmit = e => { e.preventDefault(); const v = $('#dn').value.trim(); if (v && !c.custom.includes(v)) { c.custom.push(v); sv(); route(); } };
    $('#cs').onchange = e => { c.court = e.target.value; sv(); }; $('#cn').onchange = e => { c.net = e.target.value === '1'; sv(); };
    sure($('#cv'), again(), () => Clips.clear().then(() => { toast(_('Videos deleted. Your stats are still here.', '錄影已刪除，數據都還在。')); route(); }));
    Drive.wire(); $('#mt').onclick = () => Meter.choose(); $('#bx').onclick = backup; $('#bi').onclick = () => $('#bak').click();
    navigator.storage?.estimate?.().then(q => { const n = (q.usage / 1e6).toFixed(0); if ($('#use')) $('#use').textContent = _(`Using ${n} MB on this device.`, `這台裝置已用 ${n} MB。`); }).catch(() => {});
  },

  async sess(s, demo) {
    const c = COURTS[s.court] || COURTS.fiba, T = count([s]), sh = s.shots, sv = () => { if (!demo) Store.save(s); route(); }, G = !!s.who, fin = T.n && !G && Finale.ok() && shows('finale'), nm = G ? whoIn(s) : s.base ? Who.name(s.base, s.at) : pname(s.player);
    const at = sh.filter(q => q.x != null), split = splits(c).map(([n, f]) => { const a = at.filter(f); return [n, a.reduce((x, q) => x + q.m, 0), a.length]; });
    const A = vals(sh, 'a'), P = vals(sh, 'p'), J = vals(sh, 'j').sort((x, y) => x - y), K = vals(sh, 'k'), E = vals(sh, 'e'), D = vals(sh, 'd').sort((x, y) => x - y), R = sh.map((q, i) => ({ n: i + 1, v: q.r })).filter(q => q.v), mv = sh.some(q => q.w) ? [] : vals(sh, 'v'), runs = Moves.runs(s), B = (s.b || []).length, unk = sh.length - at.length, ub = sh.filter(q => q.c < .6).length;
    const cm = _('cm', '公分'), tiles = [A.length && [_('Arc', '入射角'), Math.round(mean(A)), '°', _('Entry angle. Aim for about 45°', '一般建議約 45°')], P.length && [_('Peak', '最高點'), mean(P).toFixed(1), _('m', '公尺'), _('Ball’s highest point', '球離地最高的位置')], J.length && [_('Jump', '起跳'), J[J.length >> 1], cm, _(`Feet off the floor. Best ${Math.max(...J)} cm`, `最高 ${Math.max(...J)} 公分`)], K.length && [_('Knee bend', '屈膝'), Math.round(mean(K)), '°', _('At the bottom of your dip', '蹲到最低時彎了多少')], E.length && [_('Elbow', '手肘'), Math.round(mean(E)), '°', _('Bend as you raise the ball', '舉球時的彎曲角度')], D.length && [_('Drift', '落地位移'), D[D.length >> 1], cm, _('Takeoff to landing, median', '起跳點到落地點（中位數）')], mv.length && [_('Shot type', '出手方式'), pct(mv.filter(v => !v).length, mv.length), '', _('Set shots. The rest were on the move', '定點出手，其餘是移動中')]].filter(Boolean);
    if (G) tiles.length = R.length = 0; // 好幾個人混在一起的平均沒有意義，看每個人自己的
    V.innerHTML = `<div class="band"><div class="in">${s.base ? `<p style="margin-bottom:16px"><a href="#${h(s.base.id)}">${_('Back to everyone', '回到全部的人')}</a></p>` : ''}<div class="hd"><div class="hd" style="flex-wrap:nowrap">${s.base ? Who.face(s.base, s.at) : `<span class="av">${G ? s.who.filter(Boolean).length : h([...nm][0] || '')}</span>`}<div><p><b>${h(nm)}</b></p><small class="mut">${demo ? _('Demo result, not saved', '示範結果，不會儲存') : h([when(s.start), dur(s.secs), s.place].filter(Boolean).join(' · '))}</small></div></div>${demo ? '' : s.base ? `<button id="wn1">${s.player ? _('Change name', '改名字') : _('Who is this?', '這是誰？')}</button>` : `<button id="ed">${_('Edit', '編輯')}</button>`}</div>
    <h1 style="margin:22px 0 4px">${h(dname(s.drill))}</h1>${(s.tags || []).length ? `<p class="mut">${s.tags.map(t => '#' + h(t)).join('  ')}</p>` : ''}${s.note ? `<p style="margin-top:6px">${h(s.note)}</p>` : ''}
    <div class="stats" style="margin:22px 0 28px">${S3(T.m, T.n)}</div>
    ${demo ? '' : whoHTML(s)}
    ${T.n || B ? `<div class="outs">${fin ? `<button class="pri" id="fi">${_('Play finale', '播放結束動畫')}</button>` : ''}${at.length && Finale.ok() && shows('r3d') ? `<button id="r3">${_('3D replay', '3D 回放')}</button>` : ''}<button ${fin ? '' : 'class="pri" '}id="rp">${_('Export report', '輸出投籃報告')}</button></div>` : ''}
    ${demo || G ? '' : Coach.result(s) + (s.player ? Card.link(s.player, s.id) : '')}
    ${!T.n ? s.rec ? `<p class="card">${_('No shots were counted, but the whole video is saved. You can analyse it again below, or send it out.', '這次沒有算到投籃，但整段影片都有留下來。可以在下面重新分析，或把影片傳出去。')}</p>` : '' : at.length ? `${courts(sh, s.court)}${unk ? `<p class="mut sm" style="margin-top:10px">${_(`${shotsN(unk)} without a location. Tap a shot below to add one.`, `有 ${unk} 球沒有位置，不在圖上。點下面的投籃可以補。`)}</p>` : ''}
    ${s.tier === 'est' ? `<p class="mut sm" style="margin-top:10px">${_('Spots are estimated from this camera angle and can be off by about half a metre to a metre. Shots near a line may count in the wrong zone. Tap a shot below to fix its spot.', '這次的投籃點是推估的，大約會差半公尺到一公尺，靠近線的球可能會算到隔壁區。點下面的投籃可以修正位置。')}</p>` : ''}
    <div class="stats s" style="margin-top:28px">${split.map(([n, m, k]) => `<div><b class="num">${pct(m, k)}</b>${n} ${m}/${k}</div>`).join('')}</div>` : `<p class="card">${_('This camera spot only tracked makes and misses. For a shot map and heat zones, set the camera at half court with the paint in frame, or choose Estimate my spots before you start.', '這次的鏡頭位置只測得到命中和沒進。想要投籃點和熱區，請把鏡頭放在中線並拍到整個禁區，或在開始前選「推估投籃點」。')}</p>`}
    ${G ? '' : `<p class="card" id="hoopN" role="status" data-id="${h((s.base || s).id)}" style="margin-top:28px" ${Fill.hoopNote((s.base || s).id) ? '' : 'hidden'}>${Fill.hoopNote((s.base || s).id)}</p>` + Run.html(sh) + whyHTML(sh, c) + aimHTML(sh) + rollHTML(sh)}
    ${G ? '' : movesHTML(s, B, runs)}
    ${Duo.line(s)}
    <section id="cl" class="sec" hidden><h2>${_('Replays', '回放')}</h2><div class="clips"></div></section>
    <section id="vd" class="sec" hidden><h2>${_('Video', '影片')}</h2><p class="mut" id="vT" style="margin-bottom:12px"></p><div class="acts" style="margin:0"><button class="pri" id="vS">${_('Save or send video', '儲存或傳送影片')}</button><button id="vC" hidden>${_('Delete empty parts', '刪空白片段')}</button><button id="vA">${_('Analyse again', '重新分析')}</button></div></section>
    ${tiles.length ? `<section class="sec"><h2>${_('Shooting form, average', '投籃姿勢（平均）')}</h2><div class="tiles">${tiles.map(t => `<div>${t[0]}<b class="num">${t[1]}<small> ${t[2]}</small></b>${t[3]}</div>`).join('')}</div><p class="mut sm" style="margin-top:14px">${s.duo ? _('Estimated from video, so compare against yourself.', '從影片推估，適合跟自己比較。') : _('Estimated from one camera, so compare against yourself. Knee and elbow are the least exact.', '從單一鏡頭推估，適合跟自己比較。屈膝和手肘的誤差最大。')}</p></section>` : ''}
    ${demo || G ? '' : Form.brief(sh, (s.base || s).id)}
    <div class="two">${R.length ? `<section class="sec"><h2>${_('Release time, average ', '出手時間，平均 ')}${mean(R.map(r => r.v)).toFixed(2)}${_(' s', ' 秒')}</h2>${barsSVG(R, { unit: _(' s', ' 秒'), fix: 2 })}<p class="mut sm">${_('Seconds from the ball’s lowest point to release, by shot number.', '從球在最低點舉起到離手的秒數。橫軸是第幾球。')}</p></section>` : ''}
    ${arcsSVG(sh) ? `<section class="sec"><h2>${_('Ball paths', '投籃軌跡')}</h2>${arcsSVG(sh)}<div class="key"><span><i style="background:#ff2b2b"></i>${_('Make, solid', '命中（實線）')}</span><span><i style="background:#ff9a9a"></i>${_('Miss, dashed', '沒進（虛線）')}</span></div></section>` : ''}</div>
    <section id="flg" class="sec" hidden></section>
    <section class="sec" ${sh.length || runs.length ? '' : 'hidden'}><h2>${_('Timeline', '時間軸')}</h2>${ub ? `<p class="mut" style="margin-bottom:8px">${_(`${shotsN(ub)} marked not sure. Tap to confirm or fix.`, `有 ${ub} 球判斷不確定，點進去可以確認或修改。`)}</p>` : ''}<div class="shots">${[...sh.map((q, i) => ({ t: q.t, h: `<button class="row" data-i="${i}"><div><p><b>${i + 1}</b>  ${Moves.title(c, q) || areaName(c, q)}${q.g && !q.w ? _(' (estimated)', '（推估）') : ''}</p><small class="mut">${[clock(q.t), G && h(Who.name(s, q.u)), q.w && areaName(c, q) + (q.g ? _(' (estimated)', '（推估）') : ''), q.n != null && (q.n || q.w > 1) && Moves.drib(q.n), !q.m && Miss.title(q.i), q.a && _(`Arc ${q.a}°`, `入射 ${q.a}°`), q.r && _(`Release ${q.r}s`, `出手 ${q.r} 秒`)].filter(Boolean).join(' · ')}</small></div><div>${q.c < .6 ? `<span class="tag q">${_('Not sure', '不確定')}</span> ` : ''}<span class="tag ${q.m ? 'i' : 'o'}">${mm(q.m)}</span></div></button>` })), ...runs.map(r => ({ t: r.t, h: `<div class="row run"><div><p>${Moves.drib(r.n)}</p><small class="mut">${[clock(r.t), r.n > 1 && dur(Math.max(1, r.to - r.t)), _('No shot', '沒有出手')].filter(Boolean).join(' · ')}</small></div></div>` }))].sort((x, y) => x.t - y.t).map(r => r.h).join('')}</div></section>
    <div class="acts" style="margin-top:28px">${demo ? `<button class="pri" id="go">${_('Start practice', '開始練習')}</button>` : s.base ? '' : `${!s.who && !s.play && s.src !== 'manual' && sh.length > 1 && !Who.guess(s) ? `<button id="wF" data-id="${h(s.id)}" ${Fill.crewWait(s.id) ? 'hidden' : ''}>${_('More than one shooter', '不只一個人在投')}</button>` : ''}<button id="del">${_('Delete workout', '刪除這次練習')}</button>`}</div></div></div>`;
    Coach.wire(s, U); if (!G) Run.wire(sh, s.court, q => Moves.title(c, q) || areaName(c, q));
    if ($('#rp')) {
      const M = Miss.count(sh);
      Report.button($('#rp'), {
        start: s.start, title: dname(s.drill), date: new Date(s.start).toLocaleString(loc(), { year: 'numeric', month: _('short', 'numeric'), day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }), sub: [demo && _('Demo result', '示範結果'), nm, dur(s.secs), s.place, ...(s.tags || []).map(t => '#' + t)].filter(Boolean).join(' · '),
        stats: T.n && [[T.m, _('Makes', '命中')], [T.n, _('Attempts', '出手')], [pct(T.m, T.n), _('Accuracy', '命中率')]], maps: at.length && ['dot', 'zone'].map(mode => courtSVG(sh, { mode, court: s.court })), split: split.map(([n, m, k]) => [pct(m, k), `${n} ${m}/${k}`]), crew: G && s.who.map((w, j) => w && Who.mine(s, j)).map((a, j) => a && { name: Who.name(s, j), fact: '', m: a.reduce((x, q) => x + q.m, 0), n: a.length }).filter(Boolean),
        run: !G && Run.list(sh).length > 0 && (R => ({ svg: Run.flat(R, s.court), line: _(`Moved ${Run.metres(Run.total(R))} in all, ${Run.metres(Run.total(R) / R.length)} before each shot on average.`, `總共跑了 ${Run.metres(Run.total(R))}，平均每球出手前跑 ${Run.metres(Run.total(R) / R.length)}。`), note: Run.notes(R, sh) }))(Run.list(sh)),
        aim: !G && Aim.shown(sh).length > 4 && { svg: aimSVG(sh), line: aimSay(sh), notes: aimNotes(sh) }, roll: !G && Aim.roll(sh) && { svg: rollSVG(Aim.roll(sh)), k: Aim.roll(sh).k },
        why: !G && M.known && { svg: missSVG(sh), ...whySay(M), known: _(`${M.known} of ${M.all} misses could be judged`, `沒進的 ${M.all} 球裡，${M.known} 球看得出方向`) }, drib: !G && B && dribs(s, B, runs), moves: G ? [] : moveRows(s), form: [...tiles, ...(R.length ? [[_('Release time', '出手時間'), mean(R.map(r => r.v)).toFixed(2), _('s', '秒')]] : [])].map(t => t.slice(0, 3)), arcs: arcsSVG(sh),
        notes: [at.length && unk && _(`${shotsN(unk)} without a location, not shown on the maps.`, `有 ${unk} 球沒有位置，不在圖上。`), at.length && s.tier === 'est' && _('Spots are estimated and can be off by about half a metre to a metre.', '投籃點是推估的，大約會差半公尺到一公尺。'), ub && _(`${shotsN(ub)} marked not sure.`, `有 ${ub} 球判斷不確定。`), tiles.length && _('Form is estimated from video.', '投籃姿勢是從影片推估的。')].filter(Boolean),
      });
    }
    if (Live.fresh === s.id && !shows('finale')) Live.fresh = null;
    if ($('#fi') || $('#r3')) {
      const med = a => a.length ? Math.round(a[a.length >> 1]) : null, z = {}; for (const q of at) { const o = z[zoneOf(c, q.x, q.y)] ||= { m: 0, n: 0 }; o.n++; o.m += q.m; } const top = Object.entries(z).filter(e => e[1].n > 2 && e[1].m).sort((a, b) => b[1].m / b[1].n - a[1].m / a[1].n || b[1].n - a[1].n)[0], own = !G && nm !== _('Me', '我'), rnd = (a, k = 1) => a.length ? Math.round(mean(a) * k) / k : null;
      const data = { name: own ? nm : dname(s.drill), title: own ? dname(s.drill) : dur(s.secs), jersey: own ? nm : '', date: new Date(s.start).toLocaleString(loc(), { year: 'numeric', month: _('short', 'numeric'), day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }), hand: Store.cfg.players.find(p => p.id === s.player)?.hand || 'r', court: s.court, m: T.m, n: T.n, start: s.start,
        form: { r: rnd(R.map(q => q.v), 100), e: rnd(E), k: rnd(K), j: med(J), d: med(D), a: rnd(A), p: rnd(P, 10) }, dist: mean(at.map(q => Math.hypot(q.x, q.y))), shots: at.slice(-400).map(q => ({ x: q.x, y: q.y, m: q.m })), best: top && { name: zname(top[0]), ...top[1] }, split: at.length ? split : [] };
      const far = sh.map((q, i) => ({ q, i })).filter(o => o.q.x != null).slice(-400), shots = far.map(({ q, i }) => { const o = { no: i, name: Moves.title(c, q) || areaName(c, q), why: !q.m && Miss.title(q.i) }; for (const k of 'xymiaprekjdg') if (q[k] != null) o[k] = q[k]; return o; }), top3 = f => shots.map((q, k) => [k, Math.hypot(q.x, q.y)]).filter(o => f(shots[o[0]])).sort((a, b) => b[1] - a[1])[0]?.[0];
      data.replay = shots.length ? { name: data.name, jersey: data.jersey, date: data.date, start: s.start, hand: data.hand, court: s.court, form: data.form, all: sh.map(q => q.m), shots, hero: top3(q => q.m) ?? top3(() => 1) } : null; // 開場放最遠的那顆進球
      if ($('#r3')) $('#r3').onclick = () => Replay.play(data.replay);
      if ($('#fi')) $('#fi').onclick = () => playFinale(data); if ($('#fi') && Live.fresh === s.id) { Live.fresh = null; if (!matchMedia('(prefers-reduced-motion:reduce)').matches) playFinale(data); }
    }
    if ($('#go')) $('#go').onclick = start; $('.shots').onclick = e => { const b = e.target.closest('[data-i]'); if (b) editShot(s, +b.dataset.i, sv, demo); };
    if (demo) return; if ($('#del')) sure($('#del'), again(), () => { Store.remove(s.id); location.hash = 'log'; }); if ($('#ed')) $('#ed').onclick = () => editSess(s, sv); whoWire(s, sv);
    const box = $('#cl'); if (s.src === 'manual') return;
    if (!await Clips.has(s.id)) { if (box.isConnected) { $('.clips', box).outerHTML = `<p class="card" id="noV">${_('There’s no video of this workout here. Videos stay where they were filmed: Safari and a Home Screen icon keep separate storage, and backups only carry the stats. If you filmed it another way, open hothand that way to see it.', '這裡沒有這次的錄影。影片只會留在當初拍攝的地方：Safari 和主畫面圖示是分開存的，備份也只帶數據。如果當初是用另一邊拍的，請從那邊打開 hothand 來看。')}</p>`; box.hidden = false; if (!demo) Drive.offer($('#noV'), s); } return; }
    videoBox(s); Flag.panel($('#flg'), s.base || s, sv); const th = await Clips.getThumb(s.id), idx = f => sh.map((q, i) => f(q) ? i : -1).filter(i => i >= 0), L = [[_('All shots', '每一球'), idx(() => 1)], [_('All makes', '全部進球'), idx(q => q.m)], [_('All misses', '全部沒進'), idx(q => !q.m)]];
    L.unshift(...streaks(s));
    if (!box.isConnected || !sh.length) return; const LL = L.filter(l => l[1].length); box.hidden = false;
    $('.clips', box).innerHTML = LL.map((l, i) => `<button data-c="${i}"><span ${th ? `style="background-image:url(${h(th)})"` : ''}><svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg></span><b>${l[0]}</b><small class="mut" style="display:block">${shotsN(l[1].length)}</small></button>`).join('');
    $('.clips', box).onclick = e => { const b = e.target.closest('[data-c]'); if (b) play(s, LL[b.dataset.c][1], sv); };
  },
};

// 整段影片：存到手機、傳給別人，或重新分析。影片先準備好，按下去才能馬上叫出分享選單（iPhone 規定要緊接著點擊）
function videoFile(s, blob) {
  const type = (blob.type || 'video/mp4').split(';')[0], p = n => String(n).padStart(2, '0'), d = new Date(s.start);
  return new File([blob], `hothand-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${/webm/.test(type) ? 'webm' : /quicktime/.test(type) ? 'mov' : 'mp4'}`, { type });
}
async function videoBox(s) {
  const box = $('#vd'), blob = await Clips.get(s.id); if (!blob || !box?.isConnected) return; const mb = blob.size / 1e6, f = videoFile(s, blob);
  $('#vT').textContent = [dur(s.secs), `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`, s.q != null && _(`Live analysis missed ${(s.q * 100).toFixed(1)}% of frames`, `現場分析漏掉 ${(s.q * 100).toFixed(1)}% 的畫面`)].filter(Boolean).join(' · '); box.hidden = false;
  const cut = await Clips.cut(s.id), S = Film.local(s, cut); if (!box.isConnected) return; $('#vS').onclick = () => saveVideo(S, f);
  if (cut) $('#vT').textContent += _(` · Empty parts deleted, ${clock(S.secs)} left`, ` · 已刪空白片段，剩 ${clock(S.secs)}`);
  const cutter = $('#vC'); cutter.hidden = !shows('fix') || !!s.base || !Film.ok() || !s.shots.length || !s.view || Clips.lost(s.id) || !Trim.gaps(S.shots, S.secs).length; cutter.onclick = () => trimVideo(s, S, f, cut);
  if (s.base || !shows('fix') && s.shots.length) $('#vA').hidden = true; else $('#vA').onclick = () => Live.file(f, s);
}

// 分享選單要緊接著點擊才叫得出來，所以檔案一定要先準備好；不能分享的瀏覽器就直接下載
self.sendFile = async function sendFile(f) {
  const down = () => { const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
  if (!navigator.canShare?.({ files: [f] })) return down(); try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== 'AbortError') down(); }
};
// 結束動畫：全螢幕播放，播完可以重看或存成影片
async function playFinale(d) {
  if ($('#fin')) return; const E = document.createElement('div'); E.id = 'fin'; E.setAttribute('role', 'dialog'); E.setAttribute('aria-modal', 'true'); E.setAttribute('aria-label', _('Finale', '結束動畫'));
  E.innerHTML = `<canvas></canvas><p id="fw">${_('Getting your finale ready…', '正在準備結束動畫…')}</p><div class="ft"><button id="fm" hidden></button><button id="fx">${_('Skip', '略過')}</button></div><div class="fb" hidden></div>`; document.body.append(E); document.body.style.overflow = 'hidden'; $('#fx').focus();
  const cv = $('canvas', E), box = $('.fb', E); let film = null, raf = 0, t = 0, last = 0, slow = 0, busy = 0, w = 0, src = null, ac = null, job = null, file = null, gone = false, quiet = !Store.cfg.sound;
  const mute = () => { try { src?.stop(); } catch {} src = null; };
  const sound = () => { mute(); if (quiet || !ac || !film?.score || ac.state !== 'running' || t >= film.dur || !raf) return; src = ac.createBufferSource(); src.buffer = film.score; src.connect(ac.destination); src.start(0, t); };
  const label = () => { const b = $('#fm'); b.hidden = false; b.textContent = quiet ? _('Sound off', '聲音關') : _('Sound on', '聲音開'); b.setAttribute('aria-pressed', !quiet); };
  const close = () => { gone = true; if (job) job.stop = true; cancelAnimationFrame(raf); mute(); ac?.close().catch(() => {}); if (film && !busy) film.st.free(); film = null; document.removeEventListener('visibilitychange', vis); removeEventListener('keydown', esc); removeEventListener('hashchange', left); E.remove(); document.body.style.overflow = ''; $('#fi')?.focus(); };
  const here = location.hash, left = () => { if (location.hash !== here) close(); }; // 剛練完換頁的通知會晚一步到，不能把動畫關掉
  const esc = e => { if (e.key === 'Escape') close(); }, vis = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; mute(); } else if (film && !job && t < film.dur) run(); };
  const fit = q => { const k = Math.min(innerWidth / Finale.W, innerHeight / Finale.H); w = Math.round(Math.min(Finale.W, Finale.W * k * devicePixelRatio) * q / 4) * 4; cv.width = w; cv.height = Math.round(w * 16 / 9); film.st.resize(w); };
  const tick = now => { // 手機跟不上就把畫質降一級，不要卡
    const dt = (now - last) / 1000; last = now; t = Math.min(film.dur, t + Math.min(dt, .5)); if (dt > .045 && w > 420) { if (++slow > 12) { slow = 0; fit(w / Finale.W > .7 ? .72 : .5); } } else slow = Math.max(0, slow - .25);
    Finale.show(film, t, cv.getContext('2d', { alpha: false })); if (t < film.dur) raf = requestAnimationFrame(tick); else { raf = 0; menu(); }
  };
  const run = () => { box.hidden = true; E.classList.remove('end'); $('#fx').textContent = _('Skip', '略過'); cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(tick); sound(); };
  const menu = () => { box.hidden = false; E.classList.add('end'); $('#fx').textContent = _('Close', '關閉'); box.innerHTML = `${Film.ok() ? `<button class="pri" id="fs">${file ? _('Save or send', '儲存或傳送') : _('Save as video', '存成影片')}</button>` : ''}${d.replay ? `<button id="f3">${_('3D replay', '3D 回放')}</button>` : ''}<button id="fr">${_('Replay', '重播')}</button>`; if ($('#f3')) $('#f3').onclick = () => { close(); Replay.play(d.replay); }; $('#fr').onclick = () => { t = 0; run(); }; if ($('#fs')) $('#fs').onclick = () => file ? sendFile(file) : save(); };
  const save = async () => {
    const me = job = { stop: false }; let wake = null, pc = -1; busy = 1; box.innerHTML = `<div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="${_('Progress', '進度')}"><i></i></div><p>${_('Making your video. Keep this page open.', '影片製作中，請先不要離開這個畫面。')}</p><button id="fc">${_('Cancel', '取消')}</button>`; $('#fc').onclick = () => { me.stop = true; };
    navigator.wakeLock?.request('screen').then(q => { if (job === me) wake = q; else q.release(); }).catch(() => {}); const f = film;
    try {
      const b = await Finale.make(f, { stop: () => me.stop, on: p => { const n = Math.floor(p * 100); if (gone || n === pc) return; pc = n; $('.prog i', E).style.width = n + '%'; $('.prog', E).setAttribute('aria-valuenow', n); } }), p = n => String(n).padStart(2, '0'), q = new Date(d.start);
      file = new File([b], `hothand-finale-${q.getFullYear()}${p(q.getMonth() + 1)}${p(q.getDate())}-${p(q.getHours())}${p(q.getMinutes())}.${/webm/.test(b.type) ? 'webm' : 'mp4'}`, { type: b.type });
    } catch (e) { if (e.message !== 'stop') { console.warn('finale', e); if (!gone) toast(_('The video couldn’t be made. Try again.', '影片沒有做成功，請再試一次。')); } }
    finally { busy = 0; job = null; wake?.release?.(); if (gone) f.st.free(); else { fit(1); Finale.show(film, film.dur, cv.getContext('2d', { alpha: false })); menu(); } }
  };
  $('#fx').onclick = close; addEventListener('keydown', esc); addEventListener('hashchange', left); document.addEventListener('visibilitychange', vis);
  try { ac = new (self.AudioContext || self.webkitAudioContext)(); ac.onstatechange = () => { if (!gone && raf) sound(); }; } catch {}
  E.addEventListener('pointerup', () => { if (ac?.state !== 'running') ac?.resume().catch(() => {}); }); $('#fm').onclick = () => { quiet = !quiet; label(); sound(); };
  try { const f = await Finale.open(d); if (gone) return f.st.free(); film = f; if (ac) film.score = await Finale.score(f.pl).catch(() => null); if (gone) return; fit(1); Finale.show(film, 0, cv.getContext('2d', { alpha: false })); $('#fw').remove(); if (film.score) label(); if (!document.hidden) run(); }
  catch (e) { console.warn('finale', e); if (!gone) { close(); toast(_('The finale couldn’t be loaded. Check your connection and try again.', '結束動畫載入失敗，請確認網路後再試一次。')); } }
}
// 儲存影片：先選要哪些球，再選彈道線、慢動作、特效和尺寸
function saveVideo(s, f) {
  const d = $('#dlg'), sh = s.shots, can = Film.ok(), path = q => !!s.view && !!q.l, len = w => Film.pieces(s, w, s.secs || Infinity).reduce((x, q) => x + q[1] - q[0], 0), piled = can ? Stack.pick(s).length : 0;
  const K = { full: [_('Full video', '整段影片'), null], all: [_('Every shot', '每一球'), () => true], in: [_('Makes only', '只有進的'), q => q.m], out: [_('Misses only', '只有沒進的'), q => !q.m], pile: [_('Makes in one picture', '進球疊在一起'), q => q.m] };
  streaks(s).forEach(([n, l], i) => { const S = new Set(l.map(j => sh[j])); K['set' + i] = [n, q => S.has(q)]; }); const pile = K.pile; delete K.pile; K.pile = pile; // 疊在一起那格最寬，放最後
  // 回放裡看得到的合集都能存
  const N = k => k === 'pile' ? piled : sh.filter(K[k][1]).length, off = k => k !== 'full' && (!can || N(k) < (k === 'pile' ? 2 : 1));
  const was = Store.cfg.save || {}, o = { line: was.line ? 1 : 0, slow: was.slow ? 1 : 0, fx: ['fire', 'bolt'].includes(was.fx) ? was.fx : '', tall: was.tall ? 1 : 0, meter: ['on', 'snd'].includes(was.meter) ? was.meter : '' };
  let k = K[was.k] && !off(was.k) ? was.k : 'full', url = null, job = null;
  const free = () => { if (url) URL.revokeObjectURL(url); url = null; }; d.onclose = () => { d.onclose = null; if (job) job.stop = true; job = null; free(); d.innerHTML = ''; };
  // 這次用得上的選項：沒有軌跡就不能畫線；沒有進球就沒有慢動作和特效
  const has = () => { const a = sh.filter(K[k][1] || (() => true)), l = can && a.some(path), m = can && a.some(q => q.m && path(q)); return { line: l, slow: m, fx: m, meter: can && k !== 'pile' && a.some(q => Meter.can(s, q)), tall: can }; };
  const real = () => { const c = has(), r = {}; for (const i in o) r[i] = c[i] ? o[i] : /fx|meter/.test(i) ? '' : 0; return r; };
  const pick = () => {
    const c = has(), r = real(), now = k === 'full' && !r.line && !r.slow && !r.fx && !r.meter && !r.tall, row = (i, name, list) => c[i] ? `<span>${name}</span>${seg('k-' + i, list, String(r[i]))}` : '', yes = [['0', _('Off', '沒有')], ['1', _('On', '有')]]; free();
    d.innerHTML = `<h2>${_('Save video', '儲存影片')}</h2><div class="kinds" id="kk" role="group" aria-label="${_('Which shots', '要存哪些球')}">${Object.keys(K).map(i => `<button data-v="${i}" aria-pressed="${i === k}" ${off(i) ? 'disabled' : ''} ${i === 'pile' ? 'style="grid-column:1/-1"' : ''}><b>${K[i][0]}</b><small>${i === 'full' ? dur(s.secs) : i === 'pile' ? off(i) ? _('Needs 2 or more makes with a ball path', '要有 2 顆以上記到軌跡的進球') : _(`${shotsN(N(i))} fly to the hoop at the same time`, `${N(i)} 球同時飛向籃框`) : N(i) ? `${shotsN(N(i))} · ${dur(len(K[i][1]))}` : shotsN(0)}</small></button>`).join('')}</div>
    ${can ? `<div class="opts">${row('line', _('Ball path', '彈道線'), yes)}${row('slow', _('Slow motion on makes', '進球慢動作'), yes)}${row('fx', _('Make effect', '進球特效'), [['', _('Off', '沒有')], ['fire', _('Fire', '火焰')], ['bolt', _('Lightning', '閃電')]])}${row('meter', _('Shot meter', '投籃條'), [['', _('Off', '沒有')], ['on', _('Silent', '沒聲音')], ['snd', _('With sound', '有音效')]])}${row('tall', _('Size', '尺寸'), [['0', _('Original', '原本')], ['1', _('Stories 9:16', '限時動態')]])}</div>${r.slow && k !== 'pile' ? `<p class="mut sm" style="margin-top:10px">${r.meter === 'snd' ? _('Slow motion videos only have the meter sound, not the court sound.', '有慢動作的影片只有投籃條的音效，沒有現場的聲音。') : _('Slow motion videos have no sound.', '有慢動作的影片不會有聲音。')}</p>` : ''}` : `<p class="mut sm" style="margin-top:16px">${_('This browser can only save the full video. Update iOS or your browser to cut clips and add effects.', '這個瀏覽器只能存整段影片。更新 iOS 或瀏覽器後，就能剪片和加效果。')}</p>`}
    <div class="acts"><button class="pri" id="kg">${now ? _('Save or send', '儲存或傳送') : _('Make video', '製作影片')}</button><button id="kx">${_('Cancel', '取消')}</button></div>`;
    onSeg('kk', v => { if (off(v)) return; k = v; pick(); }); for (const i of ['line', 'slow', 'tall']) onSeg('k-' + i, v => { o[i] = +v; pick(); }); for (const i of ['fx', 'meter']) onSeg('k-' + i, v => { o[i] = v; pick(); }); $('#kx').onclick = () => d.close();
    $('#kg').onclick = () => { Store.cfg.save = { k, ...o }; Store.saveCfg(); now ? sendFile(f) : build(r); };
  };
  const build = async r => {
    const me = job = { stop: false }, bar = working(d, _('Making your video…', '影片製作中…'), () => { me.stop = true; job = null; pick(); }), wake = awake(() => job === me);
    try {
      const b = await (k === 'pile' ? Stack : Film).make(f, s, { want: K[k][1], ...r, stop: () => me.stop, on: p => { if (job === me) bar(p); } });
      if (job !== me) return; job = null; const tag = [{ full: '', all: 'shots', in: 'makes', out: 'misses', pile: 'stack' }[k] ?? 'streak', r.line && 'line', r.slow && 'slow', r.fx, r.meter && 'meter', r.tall && 'story'].filter(Boolean).map(x => '-' + x).join(''), g = new File([b], f.name.replace(/\.\w+$/, '') + tag + (/webm/.test(b.type) ? '.webm' : /quicktime/.test(b.type) ? '.mov' : '.mp4'), { type: b.type }), mb = b.size / 1e6; url = URL.createObjectURL(g);
      d.innerHTML = `<h2>${_('Your video is ready', '影片做好了')}</h2><video class="done" src="${url}" controls playsinline muted loop></video><p class="mut sm" style="margin-top:10px">${[K[k][0], r.line && _('Ball path', '彈道線'), r.slow && _('Slow motion', '慢動作'), r.fx && (r.fx === 'fire' ? _('Fire', '火焰') : _('Lightning', '閃電')), r.meter && _('Shot meter', '投籃條'), r.tall && _('Stories 9:16', '限時動態'), `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`].filter(Boolean).join(' · ')}</p><div class="acts"><button class="pri" id="kg">${_('Save or send', '儲存或傳送')}</button><button id="kb">${_('Make another', '再做一支')}</button><button id="kx">${_('Close', '關閉')}</button></div>`;
      $('#kg').onclick = () => sendFile(g); $('#kb').onclick = pick; $('#kx').onclick = () => d.close();
    } catch (e) {
      if (job !== me) return; job = null; console.warn('film', e); pick(); toast(_('The video couldn’t be made. Keep the page open and try again, or save the full video without effects.', '影片沒有做成。請停在這個畫面再試一次，或先存沒有效果的整段影片。'));
    } finally { wake(); }
  };
  pick(); d.showModal(); d.focus(); d.scrollTop = 0; if (can) Film.load().catch(() => {});
}
// 製作中的畫面，回傳更新進度的函數
function working(d, title, cancel) {
  let pc = -1; d.innerHTML = `<h2>${title}</h2><div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="${_('Progress', '進度')}"><i></i></div><p class="mut" id="kp">0%</p><p class="mut sm" style="margin-top:8px">${_('Keep this page open until it’s done.', '完成前請不要離開這個畫面。')}</p><div class="acts"><button id="kx">${_('Cancel', '取消')}</button></div>`; $('#kx').onclick = cancel;
  return p => { const n = Math.floor(p * 100); if (n === pc || !$('#kp')) return; pc = n; $('.prog i', d).style.width = n + '%'; $('.prog', d).setAttribute('aria-valuenow', n); $('#kp').textContent = n + '%'; };
}
// 螢幕保持亮著，回傳關掉的函數
function awake(still) { let w = null; navigator.wakeLock?.request('screen').then(q => { if (still()) w = q; else q.release(); }).catch(() => {}); return () => w?.release?.(); }
// 刪空白片段：先檢查有沒有漏掉的球，讓使用者看過、選好才刪。s 是原本的紀錄，S 的時間對得上現在的影片
async function trimVideo(s, S, f, was) {
  const d = $('#dlg'); let job = { stop: false }, url = null; const me = job, wake = awake(() => job === me), size = n => `${n < 1e7 ? (n / 1e6).toFixed(1) : Math.round(n / 1e6)} MB`;
  d.onclose = () => { d.onclose = null; if (job) job.stop = true; job = null; if (url) URL.revokeObjectURL(url); d.innerHTML = ''; }; const fail = e => { if (!job) return; console.warn('trim', e); d.close(); toast(e.message === 'none' ? _('No empty parts long enough to delete.', '沒有夠長的空白片段可以刪。') : e.message === 'keys' ? _('This video can’t be cut in those places, so nothing was deleted.', '這支影片在那些地方剪不開，所以沒有刪掉任何東西。') : _('The empty parts couldn’t be deleted. Your video is unchanged.', '空白片段沒有刪成，影片維持原樣。')); };
  const bar = working(d, _('Looking for empty parts…', '正在找空白片段…'), () => d.close()); d.showModal();
  try {
    const total = await Trim.length(f), all = Trim.gaps(S.shots, total); if (!all.length) throw new Error('none'); const list = await Trim.scan(f, S, all, { on: bar, stop: () => me.stop }), hot = list.map(g => g[2]); if (job !== me) return; const del = list.map((g, i) => hot[i] == null); url = URL.createObjectURL(f);
    d.innerHTML = `<h2>${_('Delete empty parts', '刪空白片段')}</h2><p style="margin-top:8px">${_('Ticked parts will be deleted from the video. Your stats don’t change.', '打勾的片段會從影片刪掉，數據不會變。')}</p>${hot.some(t => t != null) ? `<p class="warn" style="margin:12px 0 0">${_('Something moved near the hoop in some parts. It may be a shot that wasn’t counted, so they’re kept unless you tick them.', '有些片段的籃框附近有動靜，可能是沒算到的球，所以先幫你留著。確定不要再打勾。')}</p>` : ''}<video class="done" id="tv" playsinline muted controls preload="metadata" src="${url}#t=${list[0][0]}" style="max-height:30dvh"></video>
    <ul class="gaps">${list.map(([a, b], i) => `<li><input type="checkbox" id="g${i}" data-i="${i}" ${del[i] ? 'checked' : ''}><label for="g${i}" style="display:block"><b>${clock(a)}–${clock(b)}</b><small class="mut">${dur(b - a)}${hot[i] != null ? _(' · Movement near the hoop', ' · 籃框附近有動靜') : ''}</small></label><button data-p="${i}">${_('Watch', '看一下')}</button></li>`).join('')}</ul><p class="mut sm" id="tn" style="margin-top:12px" aria-live="polite"></p><div class="acts"><button class="pri" id="tg"></button><button id="kx">${_('Cancel', '取消')}</button></div>`;
    const v = $('#tv'); let end = 0; v.ontimeupdate = () => { if (end && v.currentTime >= end) { v.pause(); end = 0; } }; const go = $('#tg');
    const sum = () => { const n = del.filter(Boolean).length, t = list.reduce((x, g, i) => x + (del[i] ? g[1] - g[0] : 0), 0); delete go.dataset.s; go.disabled = !n; go.textContent = _(`Delete ${n} part${n === 1 ? '' : 's'}`, `刪掉 ${n} 段`); $('#tn').textContent = n ? _(`About ${size(f.size * t / total)} of ${size(f.size)} freed. Deleted parts can’t be brought back.`, `${size(f.size)} 大約可以省下 ${size(f.size * t / total)}。刪掉的片段救不回來。`) : _('Nothing is ticked.', '還沒有打勾的片段。'); };
    $('.gaps', d).onclick = e => { const b = e.target.closest('[data-p]'); if (!b) return; const i = +b.dataset.p; v.currentTime = hot[i] != null ? Math.max(list[i][0], hot[i] - 1.5) : list[i][0]; end = list[i][1]; v.play().catch(() => {}); }; $('.gaps', d).onchange = e => { del[+e.target.dataset.i] = e.target.checked; sum(); };
    $('#kx').onclick = () => d.close(); sum();
    go.onclick = async () => {
      if (!go.dataset.s) { go.dataset.s = 1; go.textContent = _('Tap again. This can’t be undone', '再按一次就刪掉，不能復原'); return; }
      v.pause(); const bar = working(d, _('Deleting empty parts…', '正在刪空白片段…'), () => d.close());
      try {
        const o = await Trim.cut(f, Trim.flip(list.filter((g, i) => del[i]), total), { on: bar, stop: () => me.stop }); if (job !== me) return;
        if (o.blob.size > f.size * .97) throw new Error('keys'); $('#kx').disabled = true; await Clips.swap(s.id, o.blob, Trim.back(was, o.segs)); d.close(); toast(_(`Done. The video went from ${size(f.size)} to ${size(o.blob.size)}.`, `刪好了，影片從 ${size(f.size)} 變成 ${size(o.blob.size)}。`)); route();
      } catch (e) { fail(e); }
    };
  } catch (e) { fail(e); } finally { wake(); }
}

// rep：從「這球判錯」進來的，存好後接著做回報
function editShot(s, i, done, demo, rep) {
  const q = s.shots[i], d = $('#dlg'), S = s.base || s; let u = q.u ?? -1, pos = q.x == null ? null : [q.x, q.y], m = q.m, w = q.w || 0, y = q.i, n = q.n ?? '', f = q.f ?? ''; const re = () => { if (S.auto) S.drill = autoDrill(S); d.close(); done(); };
  const draw = () => {
    d.innerHTML = `<h2>${_('Shot ' + (i + 1), `第 ${i + 1} 球`)}</h2><div style="margin:14px 0">${seg('em', [['1', mm(1)], ['0', mm(0)]], String(m))}</div><div class="form" style="margin-bottom:14px">${S.who ? `<label>${_('Who shot it', '誰投的')}<select id="eu">${opt([['-1', _('Not sure', '不確定')], ...S.who.map((w, j) => w && [String(j), Who.name(S, j)]).filter(Boolean), ...(S.who.length < 8 ? [['9', _('Someone else', '另一個人')]] : [])], String(u))}</select></label>` : ''}<label>${_('Move', '動作')}<select id="ew">${opt([['0', _('Not set', '未設定')], ...Object.entries(Moves.KIND).map(([k, v]) => [k, _(...v)])], String(w))}</select></label><label>${_('Dribbles before it', '出手前運球')}<input id="en" type="number" inputmode="numeric" min="0" max="99" value="${n}"></label>${m ? '' : `<label>${_('Why it missed', '沒進的原因')}<select id="ei">${opt([['', _('Not sure', '不確定')], ...[1, 2, 3, 6, 4, 7, 5, 8].map(k => [String(k), Miss.title(k)])], y ? String(y) : '')}</select></label>`}${w > 3 ? `<label>${_('Hand', '左右手')}<select id="eh">${opt([['', _('Not set', '未設定')], ['1', _('Right', '右手')], ['0', _('Left', '左手')]], String(f))}</select></label>` : ''}</div><p class="sm mut" style="margin-bottom:8px">${_('Tap the court to move the spot', '點球場可以修改站位')}</p><div id="ec">${courtSVG([], { mode: 'dot', court: s.court, mark: pos })}</div><div class="acts"><button class="pri" id="es">${rep ? _('Save and report', '儲存並回報') : _('Save', '儲存')}</button><button id="ep" hidden>${_('Watch replay', '看回放')}</button><button id="er" hidden>${_('Report wrong call', '回報判錯')}</button><button id="ex">${_('Delete shot', '刪除這球')}</button><button id="eq">${_('Cancel', '取消')}</button></div>`;
    onSeg('em', v => { m = +v; draw(); }); if ($('#eu')) $('#eu').onchange = e => { u = +e.target.value; }; $('#ew').onchange = e => { w = +e.target.value; draw(); }; $('#en').onchange = e => { n = e.target.value === '' ? '' : Math.max(0, Math.min(99, Math.round(+e.target.value) || 0)); }; if ($('#ei')) $('#ei').onchange = e => { y = +e.target.value; }; if ($('#eh')) $('#eh').onchange = e => { f = e.target.value === '' ? '' : +e.target.value; }; $('#ec').onclick = e => { pos = courtPoint($('#ec svg'), e); draw(); };
    const save = () => { const old = Flag.snap(q); q.m = m; q.c = 1; w ? q.w = w : delete q.w; n === '' ? delete q.n : q.n = n; if (y != null) q.i = y; w > 3 && f !== '' ? q.f = f : delete q.f; if (pos && (pos[0] !== q.x || pos[1] !== q.y)) { [q.x, q.y] = pos; delete q.g; } if (S.who && u !== (q.u ?? -1)) { if (u === 9) u = S.who.push({ p: null, c: q.s?.slice() || [] }) - 1; Who.give(S, q, u < 0 ? null : u); } const hit = Flag.note(q, old); re(); return hit; };
    $('#es').onclick = () => { const hit = save(); if (!rep) return; if (hit || q.was) Flag.build(S, [q], done); else toast(_('Nothing was changed, so there is nothing to report.', '沒有改到任何地方，所以沒有做回報。')); };
    $('#eq').onclick = () => d.close(); sure($('#ex'), again(), () => { if (S.shots.length < 2) return toast(_('This is the only shot. Delete the workout instead.', '只剩一球。要全部刪掉的話，請刪除這次練習。')); S.shots.splice(S.shots.indexOf(q), 1); re(); });
    if (!demo) Clips.has(s.id).then(y => { const b = $('#ep'); if (y && b) { b.hidden = false; b.onclick = () => { d.close(); play(s, [i], done); }; } if (y && !rep && !q.h && Flag.can(S)) { const r = $('#er'); if (r) { r.hidden = false; r.onclick = () => { const was = q.rp; if (save() || q.was && !was) Flag.build(S, [q], done); else Flag.ask(S, q, done, () => editShot(s, i, done, demo, true)); }; } } });
  }; draw(); d.showModal();
}
function editSess(s, done) {
  const d = $('#dlg'), c = Store.cfg;
  d.innerHTML = `<h2>${_('Edit workout', '編輯練習')}</h2><form id="ef" style="display:grid;gap:14px;margin-top:14px"><label>${_('Drill', '項目')}<select id="e1">${opt([...new Set([...drills(), s.drill])].map(x => [x, dname(x)]), s.drill)}</select></label>${s.who ? '' : `<label>${_('Player', '球員')}<select id="e2">${opt(c.players.map(p => [p.id, plab(p)]), s.player)}</select></label>`}<label>${_('Place', '場地')}<input id="e3" value="${h(s.place)}" maxlength="40"></label><label>${_('Tags, separated by commas', '標籤（用逗號分開）')}<input id="e4" value="${h((s.tags || []).join(', '))}"></label><label>${_('Notes', '筆記')}<textarea id="e5" rows="3">${h(s.note)}</textarea></label><div class="acts" style="margin:0"><button class="pri">${_('Save', '儲存')}</button><button type="button" id="e9">${_('Cancel', '取消')}</button></div></form>`;
  $('#e9').onclick = () => d.close(); $('#ef').onsubmit = e => { e.preventDefault(); if (s.drill !== $('#e1').value) { s.drill = $('#e1').value; delete s.auto; } if ($('#e2')) s.player = $('#e2').value; s.place = $('#e3').value.trim(); s.tags = $('#e4').value.split(/[,，、]/).map(x => x.trim().replace(/^#/, '')).filter(Boolean).slice(0, 8); s.note = $('#e5').value.trim(); d.close(); done(); };
  d.showModal();
}

// 逐球回放：影片上疊軌跡
// 連進合集：每一球最長連進幾球、三分最長連進幾球
function streaks(s) {
  const c = COURTS[s.court] || COURTS.fiba, run = f => { let b = [], a = []; s.shots.forEach((q, i) => { if (f(q)) { if (q.m) a.push(i); else { if (a.length > b.length) b = a; a = []; } } }); return a.length > b.length ? a : b; };
  const s3 = run(q => q.x != null && isThree(c, q.x, q.y)), sa = run(() => 1), L = []; if (sa.length > 2) L.push([_('Best streak', '最長連進'), sa]); if (s3.length > 1) L.push([_('3PT streak', '三分連進'), s3]); return L;
}

const replayFx = () => ['fire', 'bolt', 'off'].includes(Store.cfg.fx) ? Store.cfg.fx : 'fire';
async function play(s, list, done) {
  let ac = null, tune = null; try { ac = new (self.AudioContext || self.webkitAudioContext)(); ac.resume().catch(() => {}); } catch {} // 要趁剛點下去的時候開，iPhone 才給聲音
  const from = s, blob = await Clips.get(s.id); if (!blob) { ac?.close(); return toast(_('This video isn’t on this device.', '這台裝置上沒有這次的錄影。')); }
  s = Film.local(s, await Clips.cut(s.id)); const d = $('#player'), url = URL.createObjectURL(blob); let k = 0, slow = false, live = true;
  d.innerHTML = `<div class="pv"><video playsinline muted></video><canvas></canvas></div><p id="v5" style="padding:12px 16px 6px"></p><div class="ctl"><button id="v1">${_('Previous', '上一球')}</button><button id="v2">${_('Next', '下一球')}</button><button id="v3">${_('Slow motion', '慢動作')}</button>${done && Flag.can(s) ? `<button id="v6">${_('Wrong call', '這球判錯')}</button>` : ''}<button id="v4">${_('Close', '關閉')}</button></div>`;
  const v = $('video', d), cv = $('canvas', d); v.src = url; d.showModal();
  await new Promise(r => { v.onloadedmetadata = r; v.onerror = r; });
  if (v.error) { ac?.close(); d.close(); return toast(_('This video can’t be played.', '這段錄影無法播放。')); }
  if (!isFinite(v.duration)) { v.currentTime = 1e7; await new Promise(r => { v.ondurationchange = r; setTimeout(r, 2500); }); } // 瀏覽器錄的 webm 沒有長度
  // 進球特效直接疊在回放上，影片檔不動，所以以前的紀錄也有。特效和投籃條在「設定」裡選
  const hits = new Map(s.view ? list.map(i => s.shots[i]).filter(q => q.m && q.l?.length).map(q => [q, Film.hit(q)]) : []), fx = replayFx();
  const mt = Meter.mode(); let heard = -1; Meter.sound().then(b => { tune = b; }).catch(e => console.warn('tone', e)); d.onpointerup = () => { if (ac?.state !== 'running') ac?.resume().catch(() => {}); };
  const beep = () => { if (!tune || ac?.state !== 'running') return; const b = ac.createBufferSource(); b.buffer = tune; b.connect(ac.destination); b.start(); };
  // 連續進球直接播下去，不跳；慢動作時，兩球中間照正常速度
  const flow = list.every(i => s.shots[i].m) ? Film.flow(s) : null, on = i => !!flow && i < list.length - 1 && flow(s.shots[list[i]], s.shots[list[i + 1]]), speed = r => { if (v.playbackRate !== r) v.playbackRate = r; };
  const go = (i, keep) => { if (i < 0 || i >= list.length) return; k = i; const q = s.shots[list[k]]; if (!keep) v.currentTime = Math.max(0, q.t - 1.3); speed(slow ? .35 : 1); v.play().catch(() => {}); $('#v5').textContent = [_('Shot ' + (list[k] + 1), `第 ${list[k] + 1} 球`), s.who && Who.name(s, q.u), mm(q.m), Moves.title(COURTS[s.court], q) || areaName(COURTS[s.court], q), !q.m && Miss.title(q.i), q.n > 0 && Moves.drib(q.n), q.a && _(`Arc ${q.a}°`, `入射角 ${q.a}°`)].filter(Boolean).join(' · '); $('#v1').disabled = !k; $('#v2').disabled = k === list.length - 1; };
  let shownT = null; const seen = (n, m) => { shownT = m.mediaTime; if (live) v.requestVideoFrameCallback(seen); }; v.requestVideoFrameCallback?.(seen); // 以畫面上實際那一格的時間為準
  const paint = () => {
    if (!live) return; requestAnimationFrame(paint); const q = s.shots[list[k]], w = cv.clientWidth, hh = cv.clientHeight, z = Math.min(2, devicePixelRatio || 1), cw = Math.round(w * z), ch = Math.round(hh * z); if (cv.width !== cw) cv.width = cw; if (cv.height !== ch) cv.height = ch;
    const c = cv.getContext('2d'); c.setTransform(z, 0, 0, z, 0, 0); c.clearRect(0, 0, w, hh); const now = shownT ?? v.currentTime, t = (now - q.t) * 100, hot = fx !== 'off' && hits.has(q) ? now - hits.get(q) : -1;
    if (q.l && s.view) { const a = s.view.a, W = w / hh > a ? hh * a : w, H = W / a, x = (w - W) / 2, y = (hh - H) / 2; if (hot >= 0) Fx.draw(fx, c, x + (s.view.cx + (q.o?.[0] || 0)) * W, y + (s.view.cy + (q.o?.[1] || 0)) * H, s.view.r * W, hot, Math.round(q.t * 10), [x, y, W, H]); drawTrail(c, Film.trail(s.view, q, now, x, y, W, H)); if (mt !== 'off') { Meter.draw(c, s, q, now, x, y, W, H, [x, y, W, H]); if (mt === 'snd' && q.m && !v.seeking && !v.paused && heard < q.t && now >= q.t && now - q.t < .25) beep(); } heard = v.seeking ? Infinity : now; }
    if (v.seeking) return; const next = on(k) && s.shots[list[k + 1]].t;
    if (next) { if (now >= next - .3 || t > 260 && now >= next - 1.3) go(k + 1, true); else speed(slow && t <= 260 ? .35 : 1); }
    else if (t > 260 && (hot < 0 || hot > Fx.LIFE)) k < list.length - 1 ? go(k + 1) : v.pause();
  };
  $('#v1').onclick = () => go(k - 1); $('#v2').onclick = () => go(k + 1); $('#v3').onclick = e => { slow = !slow; e.target.textContent = slow ? _('Normal speed', '正常速度') : _('Slow motion', '慢動作'); go(k); }; $('#v4').onclick = () => d.close(); if ($('#v6')) $('#v6').onclick = () => { const i = list[k]; d.close(); Flag.ask(from.base || from, from.shots[i], done, () => editShot(from, i, done, false, true)); };
  d.onclose = () => { live = false; d.onpointerup = null; ac?.close(); v.pause(); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); d.innerHTML = ''; }; go(0); paint();
}

const I = { home: '<path d="M3 11l9-8 9 8v10H3z"/>', log: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>', progress: '<path d="M3 3v18h18M7 15l4-5 4 3 6-8"/>', me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 4-7 8-7s8 2 8 7"/>' };
let shown = '';
self.route = function route() {
  if (location.hash.startsWith('#j=')) Duo.invite(location.hash.slice(3));
  const out = Cloud.gate(); document.body.classList.toggle('out', out); if (out) { document.body.classList.remove('hm'); document.documentElement.lang = _('en', 'zh-Hant'); V.scrollTop = 0; shown = 'login'; return Cloud.page(V, langSeg(), onLang); }
  Fill.mend(); const k = location.hash.slice(1) || 'home', y = V.scrollTop, v = views[k] && k !== 'sess' ? k : null; document.documentElement.lang = _('en', 'zh-Hant');
  $('#nav').innerHTML = [['home', _('Home', '首頁')], ['log', _('Workouts', '紀錄')], 0, ['progress', _('Progress', '進步')], ['me', _('Me', '我的')]].map(q => q ? `<a href="#${q[0]}" ${(v === 'settings' ? 'me' : v || (Who.find(k) || Form.get(k) ? 'log' : '')) === q[0] ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24">${I[q[0]]}</svg><span>${q[1]}</span></a>` : `<button id="nb"><i></i><span>${_('Start', '開始')}</span></button>`).join(''); $('#nb').onclick = start;
  document.body.classList.toggle('hm', !(k === 'demo' && Live.demoSession) && !Who.find(k) && !Form.get(k) && (v || 'home') === 'home');
  if (k === 'demo' && Live.demoSession) views.sess(Live.demoSession, true); else if (Who.find(k)) views.sess(Who.find(k)); else if (Form.get(k)) Form.views.one(V, U, Form.get(k)); else views[v || 'home']();
  V.scrollTop = shown === k ? y : 0; shown = k; Fill.kick();
};
const route = self.route;
addEventListener('hashchange', route);
Store.on = () => { if (!Live.on && !Form.on && !document.querySelector('dialog[open]') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) route(); };
$('#bak').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) restore(f); };
$('#pick').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) Live.file(f); };
const tip = $('#tip'), showTip = e => { const t = e.target.closest?.('[data-tip]'); tip.hidden = !t; if (t) { tip.textContent = t.dataset.tip; const w = tip.offsetWidth / 2 + 6; tip.style.left = Math.max(w, Math.min(innerWidth - w, e.clientX)) + 'px'; tip.style.top = e.clientY + 'px'; } };
addEventListener('pointermove', showTip); addEventListener('pointerdown', showTip); addEventListener('scroll', () => tip.hidden = true, { passive: true, capture: true });
route(); Cloud.begin(); if (self.claude?.use) Store.sync();
else { navigator.storage?.persist?.().catch(() => {}); if (location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('sw.js').catch(e => console.warn('sw', e)); }
}

// 網頁一直開著的話，更新後還是舊的。回到畫面時看一下有沒有新版，有就請使用者點一下更新；拍攝中不打擾
if (!self.claude && /^http/.test(location.protocol)) {
  // 網址用隨機寫法，才不會問到節點上存的舊檔案（原因寫在 sw.js）。document.lastModified 是這一頁發佈的時間
  let last = 0; const mine = Date.parse(document.lastModified), born = Date.now(), ask = () => fetch('index.html'.replace(/[a-z]/g, c => Math.random() < .5 ? c : '%' + c.charCodeAt(0).toString(16)), { method: 'HEAD', cache: 'no-store' }).then(r => r.ok ? r.headers.get('last-modified') : null).catch(() => null);
  const look = async () => {
    if (document.hidden || Date.now() - last < 60000) return; last = Date.now(); const now = await ask(); if (!now || !(Date.parse(now) > mine + 10000) || Math.abs(mine - born) < 3000 || sessionStorage.fresh === now || $('#fresh') || !$('#live').hidden) return;
    const b = document.createElement('button'); b.id = 'fresh'; b.textContent = _('New version. Tap to update', '有新版本，點這裡更新'); b.onclick = () => { if (!$('#live').hidden) return b.remove(); sessionStorage.fresh = now; location.reload(); }; document.body.append(b);
  };
  look(); document.addEventListener('visibilitychange', look); setInterval(look, 180000);
}
