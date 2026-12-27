// 回報判錯的球：把那幾秒的影片和正確答案做成一支短片，由使用者自己傳出去。全部在這台裝置上做，網站不會收到任何東西
// 答案寫成 QR code 放在每一球前面：影片存到相簿或用通訊軟體傳過，檔案裡的附加資料常會被拿掉，畫面上的不會
const Flag = (() => {
  const KEYS = ['m', 'x', 'y', 'w', 'n', 'i', 'f', 'u'], BEFORE = 6, AFTER = 3.5, CARD = 1, MAX = 8, SIZE = 22e6; // 背景要先看幾秒才學得起來，所以出手前留長一點
  let lib = null; const qrLib = () => lib ||= typeof qrcode === 'function' ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'qr.js'; s.onload = ok; s.onerror = () => { lib = null; s.remove(); no(new Error('qr')); }; document.head.append(s); });
  const val = (q, k) => q[k] ?? null, snap = q => ({ c: q.c, ...Object.fromEntries(KEYS.map(k => [k, val(q, k)])) });

  // 改過一球之後呼叫：was 留下程式原本的判斷。改回原樣就當作沒改過。手動加的球沒有判斷可以對
  function note(q, old) {
    if (q.h) return false; const was = q.was || {}; let hit = false;
    for (const k of KEYS) { if (val(q, k) !== old[k]) { hit = true; if (!(k in was)) was[k] = old[k]; } if (k in was && was[k] === val(q, k)) delete was[k]; }
    if (KEYS.some(k => k in was)) { was.c ??= old.c; q.was = was; } else delete q.was; if (hit) delete q.rp; return hit;
  }
  const items = s => [...s.shots.filter(q => q.was), ...(s.not || [])].sort((a, b) => a.t - b.t);
  const can = s => s.src !== 'manual' && Film.ok();
  // 刪過空白片段的影片比較短，紀錄上的時間還是原本的。cut 是留下來的那幾段 [原本開始, 原本結束]。回傳這一球在影片上的時間，和那一段在影片上的頭尾；那幾秒已經刪掉就是 null
  const cutOf = async s => await Clips.cut?.(s.id) || null;
  function place(q, cut) { if (!cut) return [q.t, 0, Infinity]; let u = 0; for (const [a, b] of cut) { if (q.t >= a && q.t <= b) return [u + q.t - a, u, u + b - a]; u += b - a; } return null; }

  // ---- 畫面上的說明 ----
  const no = (s, q) => q.no ?? s.shots.indexOf(q) + 1, name = (s, q) => _('Shot ' + no(s, q), `第 ${no(s, q)} 球`);
  function diff(s, q) {
    if (q.no) return _('Not a shot', '這不是投籃'); const w = q.was || {}, out = [], ch = (t, f) => out.push(`${t}${f(w)} → ${f(q)}`);
    if ('m' in w) ch('', o => mm(o.m)); if ('x' in w || 'y' in w) out.push(_('Spot moved', '投籃點改過')); if ('w' in w) ch('', o => o.w ? _(...Moves.KIND[o.w]) : _('No move', '沒有動作'));
    if ('n' in w) ch(_('Dribbles ', '運球 '), o => o.n ?? '–'); if ('i' in w && !q.m && !w.m) ch('', o => o.i ? Miss.title(o.i) : _('Reason not sure', '原因不確定')); if ('f' in w) out.push(_('Hand changed', '左右手改過')); if ('u' in w) out.push(_('Shooter changed', '投籃的人改過'));
    return out.join(_(', ', '，'));
  }

  // 寫進 QR code 的內容：程式的判斷、正確答案、籃框在畫面的哪裡。沒有名字、日期和場地
  function facts(s, q, a, d) {
    const r = v => typeof v === 'number' ? +v.toFixed(3) : v, was = q.was || {}, o = { hh: 1, n: no(s, q), t: r(q.t), a: r(a), d: r(d), was: { c: r(was.c ?? q.c) }, src: s.src, court: s.court };
    for (const k of KEYS) { const v = k in was ? was[k] : val(q, k); if (v != null) o.was[k] = r(v); } if (q.no) o.not = 1; else o.fix = Object.fromEntries(KEYS.filter(k => k in was).map(k => [k, r(val(q, k))]));
    if (s.tier) o.tier = s.tier; if (s.view) o.view = ['cx', 'cy', 'r', 'a'].map(k => r(s.view[k])); if (q.o) o.o = q.o.map(r); if (s.q != null) o.q = r(s.q); return o;
  }
  function card(c, W, H, text, title, line) {
    const q = qrcode(0, 'L'); q.addData(text, 'Byte'); q.make(); const n = q.getModuleCount(), k = Math.floor(Math.min(H * .72, W * .72) / (n + 8)), S = k * (n + 8), tall = H > W, x = Math.round(tall ? (W - S) / 2 : W * .96 - S), y = Math.round((H - S) * (tall ? .7 : .5)), f = Math.round(Math.min(W, H) / 13);
    c.fillStyle = '#0b0c0e'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.fillRect(x, y, S, S); c.fillStyle = '#000'; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) c.fillRect(x + (j + 4) * k, y + (i + 4) * k, k, k);
    const w = tall ? W * .92 : x - W * .08, tx = W * .04, put = (t, yy, size, col) => { c.fillStyle = col; let z = size; do c.font = `600 ${z}px system-ui,sans-serif`; while (c.measureText(t).width > w && --z > 10); c.fillText(t, tx, yy); }; c.textBaseline = 'alphabetic';
    const y0 = tall ? y - f * 2.2 : H / 2 - f; put('hothand', y0 - f * 1.5, f * .7, '#ff6b2c'); put(title, y0, f * 1.2, '#fff'); line.forEach((t, i) => put(t, y0 + f * (1.3 + i * 1.1), f * .8, '#cfd4db'));
  }

  // 做短片：每一球先放一張寫著答案的卡片，再放那幾秒的原始畫面。不放聲音，旁邊的人講話不會被傳出去
  async function make(blob, s, list, { cut, on = () => {}, stop = () => false } = {}) {
    const [M] = await Promise.all([Film.load(), qrLib()]), input = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS }); let out = null;
    try {
      const vt = await input.getPrimaryVideoTrack(); if (!vt || !await vt.canDecode()) throw new Error('decode'); const total = await vt.computeDuration();
      const segs = list.map(q => { const p = place(q, cut); return p && [q, Math.max(p[1], p[0] - BEFORE), Math.min(total, p[2], p[0] + AFTER), p[0]]; }).filter(g => g && g[2] - g[1] > 1); // 不跨過剪掉的地方，畫面才是連續的
      if (!segs.length) throw new Error('empty'); const sum = segs.reduce((x, g) => x + g[2] - g[1] + CARD, 0);
      const w0 = await vt.getDisplayWidth(), h0 = await vt.getDisplayHeight(), k = Math.min(1, 1280 / Math.max(w0, h0)), W = Math.round(w0 * k / 2) * 2, H = Math.round(h0 * k / 2) * 2, bitrate = Math.round(Math.min(5e6, SIZE * 8 / sum));
      const codec = await M.getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width: W, height: H, bitrate }); if (!codec) throw new Error('encode'); const mp4 = codec === 'avc', target = new M.BufferTarget();
      out = new M.Output({ format: mp4 ? new M.Mp4OutputFormat({ fastStart: 'in-memory' }) : new M.WebMOutputFormat(), target }); const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d', { alpha: false }), src = new M.CanvasSource(cv, { codec, bitrate, keyFrameInterval: 2 }); out.addVideoTrack(src); await out.start();
      const frames = new M.VideoSampleSink(vt); let base = 0;
      for (const [q, a, b, t] of segs) {
        card(c, W, H, JSON.stringify(facts(s, q, t - a, b - a)), name(s, q), [diff(s, q)]); for (let i = 0; i < 10; i++) await src.add(base + i * CARD / 10, CARD / 10, { keyFrame: !i }); base += CARD; let last = -1;
        for await (const f of frames.samples(a, b)) try {
          if (stop()) throw new Error('stop'); const u = Math.max(0, f.timestamp - a); if (u <= last) continue; f.draw(c, 0, 0, W, H); await src.add(base + u, Math.max(.001, Math.min(f.duration || 1 / 30, b - a - u)), { keyFrame: last < 0 }); last = u; on(Math.min(1, (base + u) / sum));
        } finally { f.close(); }
        base += b - a;
      }
      await out.finalize(); on(1); return new Blob([target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' });
    } catch (e) { if (out && /pending|started/.test(out.state)) await out.cancel().catch(() => {}); throw e; }
    finally { input.dispose?.(); }
  }

  // 傳出去了沒：取消分享是空字串，不能分享的瀏覽器改成下載
  async function send(f) {
    if (navigator.canShare?.({ files: [f] })) try { await navigator.share({ files: [f] }); return 'sent'; } catch (e) { if (e.name === 'AbortError') return ''; }
    const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); return 'down';
  }

  // ---- 對話框 ----
  const box = () => document.querySelector('#dlg'), acts = b => `<div class="acts">${b}</div>`;
  // 哪裡判錯了：點一下就改好，接著做短片
  function ask(S, q, done, edit) {
    const d = box(), i = S.shots.indexOf(q); d.innerHTML = `<h2>${_('What was wrong with this shot?', '這一球哪裡判錯了？')}</h2><p class="mut" style="margin-top:6px">${_('It was called a ' + (q.m ? 'make' : 'miss') + '.', `現在記成${mm(q.m)}。`)}</p><div class="kinds"><button data-k="m"><b>${q.m ? _('It missed', '其實沒進') : _('It went in', '其實有進')}</b></button><button data-k="not"><b>${_('Not a shot', '這不是投籃')}</b></button><button data-k="more" style="grid-column:1/-1"><b>${_('Something else', '其他地方')}</b><small>${_('Spot, dribbles or move', '投籃點、運球或動作')}</small></button></div>${acts(`<button id="gx">${_('Cancel', '取消')}</button>`)}`;
    d.querySelector('#gx').onclick = () => d.close(); d.querySelector('.kinds').onclick = e => {
      const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return; if (k === 'more') return edit(); d.querySelector('.kinds').onclick = null; const old = snap(q);
      if (k === 'm') { q.m ^= 1; q.c = 1; if (q.m) delete q.i; note(q, old); done(); return build(S, [q], done); }
      const o = { ...q, no: i + 1 }; delete o.l; (S.not ||= []).push(o); if (S.shots.length > 1 || S.rec) S.shots.splice(i, 1); done(); build(S, [o], done);
    };
    if (!d.open) d.showModal();
  }

  let job = null;
  async function build(S, list, done) {
    const cut = await cutOf(S), left = list.filter(q => place(q, cut)); if (!left.length) { if (box().open) box().close(); return toast(_('Your fix is saved. The video of this shot was already deleted, so it can’t be reported.', '正確答案已經記好。這一球的影片已經刪掉了，所以不能回報。')); }
    const d = box(), me = job = { stop: false }, more = left.length - MAX, use = left.slice(0, MAX); let url = null, pc = -1; const $ = q => d.querySelector(q);
    const off = () => { me.stop = true; if (job === me) job = null; if (url) URL.revokeObjectURL(url); url = null; }; d.onclose = () => { if (d.open) return; d.onclose = null; off(); d.innerHTML = ''; }; // 剛關掉又打開時，上一次的 close 會晚一點才到
    const rows = `<ul class="mut" style="margin:12px 0 0;padding-left:20px">${use.map(q => `<li>${h(name(S, q))}${_(` (${clock(q.t)}): `, `（${clock(q.t)}）：`)}${h(diff(S, q))}</li>`).join('')}</ul>`;
    d.innerHTML = `<h2>${_('Making the report…', '回報製作中…')}</h2>${rows}<div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="${_('Progress', '進度')}"><i></i></div><p class="mut" id="gp">0%</p>${acts(`<button id="gx">${_('Cancel', '取消')}</button>`)}`; $('#gx').onclick = () => d.close(); if (!d.open) d.showModal();
    try {
      const v = await Clips.get(S.id); if (job !== me) return; if (!v) throw new Error('none');
      const b = await make(v, S, use, { cut, stop: () => me.stop, on: p => { const n = Math.floor(p * 100); if (job !== me || n === pc) return; pc = n; $('.prog i').style.width = n + '%'; $('.prog').setAttribute('aria-valuenow', n); $('#gp').textContent = n + '%'; } }); if (job !== me) return;
      const p = n => String(n).padStart(2, '0'), t = new Date(), f = new File([b], `hothand-fix-${p(t.getMonth() + 1)}${p(t.getDate())}-${use.map(q => no(S, q)).join('-')}.${/webm/.test(b.type) ? 'webm' : 'mp4'}`, { type: b.type }), mb = b.size / 1e6; url = URL.createObjectURL(b);
      d.innerHTML = `<h2>${_('The report is ready', '回報做好了')}</h2><video class="done" src="${url}#t=1.1" controls playsinline muted></video>${rows}<p class="mut sm" style="margin-top:10px">${_(`${mb.toFixed(1)} MB. It holds only these seconds of video, what the app decided and your answer. No sound and no name.`, `${mb.toFixed(1)} MB。裡面只有這幾秒的影片、程式的判斷和你的答案，沒有聲音，也沒有名字。`)}${more > 0 ? _(` ${more} more can go in the next report.`, `還有 ${more} 球，下一次再傳。`) : ''}</p>${acts(`<button class="pri" id="gs">${_('Send', '傳出去')}</button><button id="gx">${_('Close', '關閉')}</button>`)}`;
      $('#gx').onclick = () => d.close(); $('#gs').onclick = async () => { const how = await send(f); if (!how) return; for (const q of use) q.rp = 1; done(); d.close(); toast(how === 'down' ? _('The clip was downloaded. Please send it to the person who makes this site.', '短片已經下載，請再把它傳給做這個網站的人。') : _('Thanks for the report.', '謝謝你的回報。')); };
    } catch (e) {
      if (job !== me) return; console.warn('flag', e); d.close(); toast(_('Your fix is saved, but the report couldn’t be made. Try again from the workout page.', '正確答案已經記好，但短片沒有做成。可以在這次練習的頁面再試一次。'));
    }
  }

  // 練習頁上的一塊：改過、還沒回報的球一次傳
  async function panel(el, S, done) {
    if (!el || !items(S).length || !can(S)) return; const cut = await cutOf(S), all = items(S).filter(q => place(q, cut)), a = all.filter(q => !q.rp); if (!all.length) return; el.hidden = false; const n = a.length, u = k => _(`${k} shot${k === 1 ? '' : 's'}`, `${k} 球`);
    el.innerHTML = `<h2>${_('Wrong calls', '判錯的球')}</h2><p class="mut" style="margin-bottom:12px">${n ? _(`You fixed ${u(n)}. Send those few seconds with the right answer to the person who makes this site, so the calls can be improved.`, `你改過 ${u(n)}。把那幾秒的影片和正確答案傳給做這個網站的人，用來把判斷調準。`) : _(`${u(all.length)} reported. Thanks.`, `已經回報 ${u(all.length)}，謝謝。`)}</p><div class="acts" style="margin:0"><button ${n ? 'class="pri" ' : ''}id="gb">${n ? _(`Report ${u(n)}`, `回報這 ${u(n)}`) : _('Send again', '再傳一次')}</button></div>`;
    el.querySelector('#gb').onclick = () => build(S, n ? a : all, done);
  }
  return { note, snap, can, ask, build, panel, items, make, facts };
})();
