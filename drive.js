// 影片備份：存到使用者自己的 Google 雲端硬碟（drive.file 權限，只碰得到 hothand 自己放的檔案），別台裝置要看時再下載
// Google 給網頁的通行證一次只有一小時，過期就再轉過去拿一次。上傳一定要使用者按了才開始，免得偷用行動網路
const Drive = (() => {
  const API = 'https://www.googleapis.com/drive/v3/files', UP = 'https://www.googleapis.com/upload/drive/v3/files', STEP = 8 * 1048576, SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem('hh:' + k)) ?? d; } catch { return d; } }, put = (k, v) => { try { v == null ? localStorage.removeItem('hh:' + k) : localStorage.setItem('hh:' + k, JSON.stringify(v)); return true; } catch { return false; } };
  const E = s => document.querySelector(s), can = () => !!Cloud.google && !!Cloud.user, fail = (code, status) => Object.assign(new Error(code), { code, status }), mb = n => n < 1e9 ? `${Math.max(1, Math.round(n / 1e6))} MB` : `${(n / 1e9).toFixed(1)} GB`;
  let list = null, job = null, msg = '', stop = false;
  const token = () => { const g = get('gdrive'); return g && g.end > Date.now() + 60000 ? g.t : null; };
  const ask = then => Cloud.consent(SCOPE, then);
  async function call(url, o = {}) {
    const t = token(); if (!t) throw fail('token', 401); let r; try { r = await fetch(url, { ...o, headers: { authorization: 'Bearer ' + t, ...o.headers } }); } catch { throw fail('offline', 0); }
    if (r.ok) return r; const e = await r.json().catch(() => null); if (r.status === 401) put('gdrive', null); throw fail(e?.error?.errors?.[0]?.reason || String(r.status), r.status);
  }
  const json = (method, b) => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  // 雲端硬碟裡有哪些：代號 → 檔案。done 是這台已經確認過備份好的
  async function files() {
    if (list) return list; const m = new Map(); let p = '';
    do { const d = await (await call(`${API}?${new URLSearchParams({ q: "appProperties has { key='hh' and value='1' } and trashed=false", fields: 'nextPageToken,files(id,size,mimeType,description,appProperties)', pageSize: 1000, orderBy: 'createdTime', ...(p ? { pageToken: p } : {}) })}`)).json(); for (const f of d.files || []) if (f.appProperties?.id) m.set(f.appProperties.id, f); p = d.nextPageToken; } while (p);
    return list = m;
  }
  async function folder() { const f = (await files()).get('folder'); if (f) return f.id; const d = await (await call(API + '?fields=id', json('POST', { name: 'hothand', mimeType: 'application/vnd.google-apps.folder', appProperties: { hh: '1', id: 'folder' } }))).json(); list.set('folder', d); return d.id; }
  const trash = f => call(`${API}/${f.id}`, json('PATCH', { trashed: true })).catch(e => { if (e.status !== 404) throw e; });
  const owners = () => [...Object.values(Store.all).filter(s => s.src !== 'manual' && s.src !== 'demo').map(s => [s.id, s.start]), ...Object.values(Form.all).flatMap(s => [[s.id, s.start], [s.id + 'p', s.start]])];
  async function todo() { const done = get('vdone', {}), a = []; for (const [id, start] of owners()) if (!done[id]) { const b = await Clips.get(id); if (b) a.push([id, start, b]); } return a; }

  async function send(id, start, blob) {
    const cut = await Clips.cut(id), old = (await files()).get(id), desc = cut ? JSON.stringify(cut) : ''; if (old && +old.size === blob.size && (old.description || '') === desc) return; // 已經有一模一樣的
    const type = (blob.type || (id.endsWith('p') ? 'text/plain' : 'video/mp4')).split(';')[0], d = new Date(start), n = v => String(v).padStart(2, '0'), name = `hothand ${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())} ${n(d.getHours())}${n(d.getMinutes())}${id.endsWith('p') ? ' (form data).txt' : /webm/.test(type) ? '.webm' : /quicktime/.test(type) ? '.mov' : '.mp4'}`;
    let up = get('vup'), at = 0, f = null; if (up && (up.id !== id || up.size !== blob.size || up.desc !== desc)) up = null;
    const part = async (body, range) => { let r; try { r = await fetch(up.url, { method: 'PUT', headers: { 'content-range': range }, body }); } catch { throw fail('offline', 0); } if (r.ok) return f = await r.json(); if (r.status === 308) { const m = /-(\d+)$/.exec(r.headers.get('range') || ''); return at = m ? +m[1] + 1 : 0; } if (r.status === 404 || r.status === 410) { put('vup', null); throw fail('again', r.status); } throw fail((await r.json().catch(() => null))?.error?.errors?.[0]?.reason || String(r.status), r.status); };
    if (up) try { await part(null, `bytes */${blob.size}`); } catch (e) { if (e.code !== 'again') throw e; up = null; } // 上次傳到一半的接著傳
    if (!up) {
      const r = await call(`${UP}?uploadType=resumable&fields=id,size,mimeType,description,appProperties`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-upload-content-type': type, 'x-upload-content-length': String(blob.size) }, body: JSON.stringify({ name, mimeType: type, description: desc, parents: [await folder()], appProperties: { hh: '1', id } }) });
      up = { id, size: blob.size, desc, url: r.headers.get('location') }; if (!up.url) throw fail('location', 0); put('vup', up);
    }
    let bad = 0; while (!f) {
      if (stop || Live.on || Form.on) throw fail('stop'); const end = Math.min(blob.size, at + STEP), was = at;
      try { await part(blob.slice(at, end), `bytes ${at}-${end - 1}/${blob.size}`); if (!f && at === was) throw fail('stuck'); bad = 0; } catch (e) { if (e.code === 'again' || e.status && e.status < 500 || ++bad > 4) throw e; await new Promise(r => setTimeout(r, 1000 * 2 ** bad)); await part(null, `bytes */${blob.size}`).catch(x => { if (x.code === 'again') throw x; }); }
      prog(f ? blob.size : at);
    }
    put('vup', null); list.set(id, f); if (old) await trash(old); // 新的傳完了才丟舊的
  }
  let sum = 0, base = 0; const prog = n => { msg = _(`Backing up, ${Math.floor((base + n) / sum * 100)}% of ${mb(sum)}. Keep this page open.`, `正在備份，${mb(sum)} 已完成 ${Math.floor((base + n) / sum * 100)}%。請讓這一頁開著。`); say(); };
  const why = e => { console.warn('drive', e.code || e); return e.code === 'stop' ? _('Backup paused. Tap Back up to continue from where it stopped.', '備份暫停了，再按一次備份會接著傳。') : /quota/i.test(e.code) ? _('Your Google Drive is full.', '你的 Google 雲端硬碟滿了。') : e.code === 'token' || e.status === 401 ? _('Google needs you to connect again. Tap Back up to continue.', '需要重新連接 Google，再按一次備份就會接著傳。') : e.status === 0 ? _('No connection. Tap Back up to continue later.', '網路斷了，之後再按一次備份會接著傳。') : _('The backup didn’t finish. Your videos are still on this device. Try again.', '備份沒有完成，影片都還在這台裝置上，請再試一次。'); };
  async function clean() { const gone = get('vdel', []); if (!gone.length) return; const m = await files(); for (const id of gone) if (m.has(id)) { await trash(m.get(id)); m.delete(id); } put('vdel', null); }
  function backup() {
    if (job) { stop = true; return job; } if (!token()) { ask('backup'); return; } stop = false; let lock = null;
    return job = (async () => {
      msg = _('Checking your videos…', '正在檢查影片…'); say(); navigator.wakeLock?.request('screen').then(w => { if (job) lock = w; else w.release(); }).catch(() => {});
      try { list = null; await clean(); const a = await todo(); sum = a.reduce((n, q) => n + q[2].size, 0) || 1; base = 0; for (const [id, start, b] of a) { prog(0); for (let i = 0; ; i++) try { await send(id, start, b); break; } catch (e) { if (e.code !== 'again' || i) throw e; } const done = get('vdone', {}); done[id] = b.size; put('vdone', done); base += b.size; } msg = _('All videos are in your Google Drive.', '影片都已經存到你的 Google 雲端硬碟。'); } catch (e) { msg = why(e); }
    })().finally(() => { job = null; lock?.release().catch(() => {}); say(); });
  }
  // 從雲端硬碟拿回一支影片，分段下載，全部到齊才存進這台裝置
  async function fetchTo(id, tell) {
    const f = (await files()).get(id); if (!f) return false; const size = +f.size, parts = [];
    for (let at = 0; at < size;) { const b = await (await call(`${API}/${f.id}?alt=media`, { headers: { range: `bytes=${at}-${Math.min(size, at + STEP * 2) - 1}` } })).blob(); if (!b.size) throw fail('empty', 0); parts.push(b); at += b.size; tell?.(Math.min(1, at / size)); }
    const b = new Blob(parts, { type: f.mimeType }); if (b.size !== size) throw fail('size', 0); let cut = null; try { cut = f.description ? JSON.parse(f.description) : null; } catch {}
    await raw.swap(id, b, cut); const done = get('vdone', {}); done[id] = size; put('vdone', done); return true;
  }
  const own = id => String(id).split('~')[0];
  // 沒有影片的紀錄頁：放一顆下載按鈕
  function offer(box, s) {
    if (!can() || !box) return; const id = own(s.id), b = document.createElement('button'), p = document.createElement('p'); b.id = 'gd'; b.textContent = _('Get the video from Google Drive', '從 Google 雲端硬碟下載影片'); p.className = 'mut sm'; p.style.marginTop = '10px'; b.style.marginTop = '14px'; box.append(document.createElement('br'), b, p);
    b.onclick = async () => {
      if (!token()) return ask('get:' + id); b.disabled = true; p.textContent = _('Looking for it…', '正在找影片…');
      try {
        list = null; const ok = await fetchTo(id, q => p.textContent = _(`Downloading, ${Math.round(q * 100)}%`, `下載中，${Math.round(q * 100)}%`)); if (Form.all[id]) await fetchTo(id + 'p').catch(() => {});
        if (ok) { if (own(location.hash.slice(1)) === id) route(); return; } p.textContent = _('It isn’t in your Google Drive yet. On the device that filmed it, open Me > Settings and tap Back up videos.', '雲端硬碟裡還沒有這支影片。請在拍攝的那台裝置打開「我的 > 設定」，按「備份影片」。');
      } catch (e) { console.warn('drive', e.code || e); p.textContent = e.name === 'QuotaExceededError' ? _('This device doesn’t have enough space.', '這台裝置的空間不夠。') : e.status === 401 ? _('Tap again to reconnect Google.', '再按一次，重新連接 Google。') : _('The download didn’t finish. Try again.', '下載沒有完成，請再試一次。'); }
      b.disabled = false;
    };
  }
  const say = () => { const e = E('#gvS'); if (e) e.textContent = msg; const b = E('#gvB'); if (b) b.textContent = job ? _('Pause', '暫停') : _('Back up videos', '備份影片'); };
  const box = () => !can() ? '' : `<section class="sec"><h2>${_('Videos in Google Drive', '影片存到 Google 雲端硬碟')}</h2><p class="mut">${_('Saves your workout videos to your own Google Drive, so you can watch them on your other devices. Use Wi-Fi. They take up your Google storage.', '把練習影片存到你自己的 Google 雲端硬碟，換裝置也能看。建議用 Wi-Fi，會用到你的 Google 空間。')}</p><p id="gvS" role="status" style="margin-top:8px">${msg}</p><div class="acts"><button id="gvB">${job ? _('Pause', '暫停') : _('Back up videos', '備份影片')}</button></div></section>`;
  function wire() {
    if (!E('#gvB')) return; E('#gvB').onclick = backup;
    if (!job) todo().then(a => { if (job || !E('#gvS')) return; const v = a.filter(q => !/^f.*p$/.test(q[0])); if (v.length) msg = _(`${v.length} video${v.length > 1 ? 's' : ''} not backed up (${mb(v.reduce((n, q) => n + q[2].size, 0))}).`, `還有 ${v.length} 支影片沒備份（${mb(v.reduce((n, q) => n + q[2].size, 0))}）。`); else if (Object.keys(get('vdone', {})).length) msg = _('All videos on this device are backed up.', '這台裝置上的影片都備份好了。'); else msg = _('No videos on this device yet.', '這台裝置上還沒有影片。'); say(); }).catch(() => {});
  }
  // 影片換過（刪空白片段、重新匯入）就要重傳；刪掉練習，雲端硬碟那份移到垃圾桶
  const raw = { add: Clips.add, swap: Clips.swap }, touch = id => { const d = get('vdone', {}); id = own(id); if (d[id]) { delete d[id]; put('vdone', d); } };
  Clips.add = (id, ...a) => { touch(id); return raw.add(id, ...a); }; Clips.swap = (id, ...a) => { touch(id); return raw.swap(id, ...a); };
  const drop = id => { if (!can()) return; touch(id); touch(id + 'p'); const d = new Set(get('vdel', [])); d.add(id); if (Form.all[id] || /^f/.test(id)) d.add(id + 'p'); put('vdel', [...d]); if (token() && !job) { list = null; clean().catch(e => console.warn('drive', e.code || e)); } };
  // 從 Google 拿到通行證回來，接著做剛才要做的事
  function granted(t, secs, then) { put('gdrive', { t, end: Date.now() + secs * 1000 }); list = null; if (then === 'backup') { location.hash = 'settings'; route(); backup(); E('#gvS')?.scrollIntoView({ block: 'center' }); } else if (then?.startsWith('get:')) { location.hash = then.slice(4); route(); let n = 0; const go = () => { const b = E('#gd'); if (b) b.click(); else if (n++ < 30) setTimeout(go, 100); }; go(); } }
  const forget = () => { stop = true; list = null; msg = ''; for (const k of ['gdrive', 'vdone', 'vdel', 'vup']) put(k, null); };
  return { SCOPE, box, wire, offer, drop, granted, forget, backup, get busy() { return !!job; } };
})();
