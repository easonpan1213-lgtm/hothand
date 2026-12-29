// 帳號和雲端同步：登入用 Firebase 的 Email／Google，數據存 Firestore，每個帳號只讀寫得到自己的（規則在 cloud/firestore.rules）。影片不上傳
// 每筆紀錄一份文件：up 是最後修改時間（新的贏）、at 是雲端收到的時間、j 是內容、del 是已刪除的記號。刪除只留記號，別台裝置才分得出「被刪了」和「還沒下載」
const Cloud = (() => {
  // 這兩個值本來就是公開的，擋人的是規則；key 空著就整個關掉，網站照舊只存在瀏覽器
  const PROJECT = 'hothand-4482c', KEY = 'AIzaSyD9AwKIc64xiNyponfmi_70HP6OuReZFwg', GOOGLE = '364362584165-iccmtbe3rii4ruvhvgepcvb9tasi3d9k.apps.googleusercontent.com'; // 專案代號、網頁 API 金鑰、Google 登入的用戶端編號
  const cfg = self.HOTHAND_CLOUD || { project: PROJECT, key: KEY, google: GOOGLE }, on = !!cfg.key && !self.claude && /^http/.test(location.protocol);
  const AUTH = 'https://identitytoolkit.googleapis.com/v1/accounts:', BASE = `projects/${cfg.project}/databases/(default)/documents`, API = 'https://firestore.googleapis.com/v1/' + BASE;
  const get = k => { try { return JSON.parse(localStorage.getItem('hh:' + k)); } catch { return null; } }, put = (k, v) => { try { v == null ? localStorage.removeItem('hh:' + k) : localStorage.setItem('hh:' + k, JSON.stringify(v)); return true; } catch { return false; } };
  const E = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`), err = (code, status) => Object.assign(new Error(code), { code, status });
  const helper = location.hash.startsWith('#j='); // 掃碼來當第二支手機的，不用登入
  let user = on ? get('user') : null, tok = null, job = null, timer = 0, last = 0, fail = null, full = 0, cursor = user ? get('cursor') : null, note = '';

  // ================= 登入 =================
  async function call(url, body, head = {}) {
    const form = body instanceof URLSearchParams, ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 30000);
    try {
      const r = await fetch(url, { method: 'POST', signal: ctl.signal, headers: { ...(form ? {} : { 'content-type': 'application/json' }), ...head }, body: form ? body : JSON.stringify(body) }), d = await r.json().catch(() => null);
      if (!r.ok) { const e = (Array.isArray(d) ? d[0] : d)?.error; throw err(String(e?.message || r.status).split(' ')[0], r.status); } return d;
    } catch (e) { throw e.status ? e : err('offline', 0); } finally { clearTimeout(t); }
  }
  const auth = (m, body) => call(AUTH + m + '?key=' + cfg.key, body, m === 'sendOobCode' ? { 'x-firebase-locale': _('en', 'zh-TW') } : {});
  async function token() {
    if (tok && tok.end > Date.now() + 60000) return tok.id; const me = user; if (!me) throw err('out', 401);
    let d; try { d = await call('https://securetoken.googleapis.com/v1/token?key=' + cfg.key, new URLSearchParams({ grant_type: 'refresh_token', refresh_token: me.r })); }
    catch (e) { if (/TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_DISABLED|USER_NOT_FOUND/.test(e.code) && user === me) { me.old = 1; put('user', me); } throw e; }
    if (user !== me) throw err('out', 401); me.r = d.refresh_token; delete me.old; put('user', me); tok = { id: d.id_token, end: Date.now() + d.expires_in * 1000 }; return tok.id;
  }
  // 登入成功：這台裝置上還沒有主人的紀錄併進帳號；如果是別的帳號留下的，先確定都上傳了才換
  async function enter(d) {
    const own = get('owner');
    if (own && own !== d.localId) { if (Store.dirty.size || Store.dead.size) throw err('OTHER'); Drive.forget(); Store.wipe(); }
    user = { id: d.localId, mail: d.email || '', r: d.refreshToken }; tok = { id: d.idToken, end: Date.now() + (d.expiresIn || 3600) * 1000 }; cursor = null; full = 0; fail = null;
    if (!put('user', user)) { user = tok = null; throw err('FULL'); }
    if (own !== d.localId) { put('cursor', null); put('cfgseen', null); Store.adopt(); put('owner', d.localId); }
    put('guest', null); const n = Store.list().length; if (location.hash === '#login') history.replaceState(null, '', location.pathname); route(); toast(_('Signed in. Syncing your workouts…', '已登入，正在同步紀錄…'));
    await sync(true); if (user && !fail) toast(_(`Synced. ${Store.list().length} workouts in your account.`, `同步完成，帳號裡有 ${Store.list().length} 次練習。`)); return n;
  }
  async function leave() {
    await sync(true); if (Store.dirty.size || Store.dead.size) return toast(_('Some workouts haven’t been uploaded yet. Connect to the internet, then sign out.', '還有紀錄沒上傳完。請先連上網路，再登出。'));
    user = tok = cursor = null; for (const k of ['user', 'owner', 'cursor', 'cfgseen']) put(k, null); Drive.forget(); Store.wipe(); location.hash = 'home'; route();
  }
  // Google：整頁轉過去再轉回來，不開新視窗，iPhone 主畫面的圖示也能用
  const home = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const rnd = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  // 雲端硬碟的權限另外要，要用到影片備份時才問；then 是回來以後要接著做的事
  function consent(scope, then) {
    const g = { s: rnd(), t: Date.now(), then }; if (!put('google', g)) return;
    location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: cfg.google, redirect_uri: home(), response_type: 'token', scope, state: g.s, login_hint: user.mail });
  }
  function google() {
    const g = { s: rnd(), n: rnd(), t: Date.now() }; if (!put('google', g)) return;
    location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: cfg.google, redirect_uri: home(), response_type: 'id_token', scope: 'openid email', state: g.s, nonce: g.n, prompt: 'select_account' });
  }
  let back = null; // 從 Google 回來時網址後面帶著的登入結果，先收起來，免得留在網址上
  if (on && /^#(.*&)?(id_token|access_token|error)=/.test(location.hash) && /[#&]state=/.test(location.hash)) { back = new URLSearchParams(location.hash.slice(1)); history.replaceState(null, '', location.pathname); }
  async function returned() {
    const q = back, g = get('google'); back = null; put('google', null); if (!q) return; note = '';
    if (g?.then) { // 雲端硬碟的權限
      const t = q.get('access_token'); if (user && t && q.get('state') === g.s && Date.now() - g.t < 36e5 && (q.get('scope') || '').split(' ').includes(Drive.SCOPE)) return Drive.granted(t, +q.get('expires_in') || 3600, g.then);
      location.hash = g.then.startsWith('get:') ? g.then.slice(4) : 'me'; route(); return toast(_('Google Drive wasn’t connected. Allow access to back up videos.', '沒有連接到 Google 雲端硬碟。要允許存取，才能備份影片。'));
    }
    try {
      const id = q.get('id_token'); if (!id) { if (q.get('error') !== 'access_denied') throw err('GOOGLE'); return; }
      const claim = JSON.parse(atob(id.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); if (!g || q.get('state') !== g.s || claim.nonce !== g.n || Date.now() - g.t > 36e5) throw err('GOOGLE');
      const d = await auth('signInWithIdp', { postBody: new URLSearchParams({ id_token: id, providerId: 'google.com' }).toString(), requestUri: home(), returnSecureToken: true }); if (!d.idToken) throw err('GOOGLE'); await enter(d);
    } catch (e) { note = why(e); if (user) toast(note); else { history.replaceState(null, '', '#login'); route(); } }
  }
  const why = e => { const c = e.code || ''; console.warn('cloud', c || e);
    return /INVALID_LOGIN|INVALID_PASSWORD|EMAIL_NOT_FOUND/.test(c) ? _('Wrong email or password. If you signed up with Google, use the Google button.', 'Email 或密碼不對。如果之前是用 Google 登入，請按 Google 按鈕。')
      : /EMAIL_EXISTS/.test(c) ? _('This email already has an account. Sign in instead.', '這個 Email 已經有帳號了，請直接登入。') : /INVALID_EMAIL|MISSING_EMAIL/.test(c) ? _('Check the email address.', 'Email 格式不對，請再檢查。')
      : /WEAK_PASSWORD|PASSWORD_DOES|MISSING_PASSWORD/.test(c) ? _('Use a password with at least 8 characters.', '密碼至少要 8 個字。') : /TOO_MANY/.test(c) ? _('Too many tries. Wait a few minutes and try again.', '試太多次了，請過幾分鐘再試。') : /USER_DISABLED/.test(c) ? _('This account is turned off.', '這個帳號已停用。')
      : c === 'OTHER' ? _('This device still has workouts from another account that aren’t uploaded. Sign in with that account first.', '這台裝置還有另一個帳號沒上傳的紀錄，請先用那個帳號登入。') : c === 'FULL' ? _('This browser is out of space.', '這個瀏覽器的空間不夠。')
      : c === 'offline' ? _('No connection. Check the internet and try again.', '連不上網路，請檢查後再試。') : _('Couldn’t sign in. Try again.', '登入沒有成功，請再試一次。'); };

  // ================= 同步 =================
  // 先下載再上傳。拍攝中、開著視窗或正在打字時不做，免得卡畫面或把正在改的東西換掉
  const still = () => !Live.on && !Form.on && !document.querySelector('dialog[open]') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
  const b64 = async (s, S) => { const u = new Uint8Array(await new Response(new Blob([s]).stream().pipeThrough(new S('gzip'))).arrayBuffer()); let o = ''; for (let i = 0; i < u.length; i += 32768) o += String.fromCharCode(...u.subarray(i, i + 32768)); return [btoa(o), u.length]; };
  const unz = s => new Response(new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  const enc = k => k === 'cfg' ? 'c-cfg' : k.startsWith('form:') ? 'f-' + k.slice(5) : k.startsWith('pic:') ? 'p-' + k.slice(4) : 'w-' + k, dec = n => n === 'c-cfg' ? 'cfg' : n.startsWith('f-') ? 'form:' + n.slice(2) : n.startsWith('p-') ? 'pic:' + n.slice(2) : n.startsWith('w-') ? n.slice(2) : null;
  const query = async (from, at) => call(`${API}/users/${user.id}:runQuery`, { structuredQuery: { from: [{ collectionId: 'd' }], ...(from ? { where: { fieldFilter: { field: { fieldPath: 'at' }, op: 'GREATER_THAN_OR_EQUAL', value: { timestampValue: from } } } } : {}), orderBy: [{ field: { fieldPath: 'at' } }, { field: { fieldPath: '__name__' } }], ...(at ? { startAt: { values: at, before: false } } : {}), limit: 50 } }, { authorization: 'Bearer ' + await token() });
  async function pull(me) {
    if (Date.now() - full > 864e5) cursor = null; // 一天整套對一次，漏掉的會補回來
    const all = !cursor, from = cursor && new Date(Date.parse(cursor) - 120000).toISOString(), got = []; let at = null, end = cursor; // 往前多看兩分鐘，剛好同時上傳的才不會漏
    for (;;) {
      const a = (await query(from, at)).filter(q => q.document).map(q => q.document); if (user !== me) throw err('out', 401);
      for (const { name, fields: f } of a) {
        const k = dec(name.split('/').pop()), up = +f.up?.integerValue; end = f.at.timestampValue; if (!k || !up) continue; if (Store.upOf(k) >= up && k !== 'cfg') continue;
        if (f.del?.booleanValue) got.push([k, up, null]); else got.push([k, up, JSON.parse(f.z ? await unz(f.z.bytesValue) : f.j.stringValue)]);
      }
      if (a.length < 50) break; const z = a.at(-1); at = [z.fields.at, { referenceValue: z.name }];
    }
    if (user !== me) throw err('out', 401); if (!still()) throw err('busy');
    let ch = false; for (const [k, up, v] of got) if (k === 'cfg') { if (v && up !== get('cfgseen')) { Store.mergeCfg(v, up); put('cfgseen', up); ch = true; } } else if (Store.take(k, up, v)) ch = true;
    if (ch && !(Store.keep() && Form.keep())) { fail = 'FULL'; Store.on(); return; } // 這台存不下就不記進度，下次再整套下載
    cursor = end; put('cursor', end); if (all) full = Date.now(); if (ch) Store.on();
  }
  async function push(me) {
    const jobs = [...[...Store.dead].map(k => [k, 1]), ...[...Store.dirty].map(k => [k, 0])]; let stale = false, big = false;
    const one = async ([k, del]) => {
      const v = del ? null : Store.of(k); if (!del && !v) { Store.dirty.delete(k); return; }
      const up = del ? Date.now() : v.up || Date.now(), f = { up: { integerValue: String(up) } };
      if (del) f.del = { booleanValue: true }; else { const j = JSON.stringify(v); if (new Blob([j]).size < 9e5) f.j = { stringValue: j }; else { const [z, n] = self.CompressionStream ? await b64(j, CompressionStream) : ['', 9e9]; if (n > 1e6) { big = true; return; } f.z = { bytesValue: z }; } }
      try { await call(API + ':commit', { writes: [{ update: { name: `${BASE}/users/${me.id}/d/${enc(k)}`, fields: f }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }] }, { authorization: 'Bearer ' + await token() }); }
      catch (e) { if (e.status === 403) { stale = true; return; } throw e; } // 雲端那份比較新
      if (user !== me) throw err('out', 401);
      if (del) Store.dead.delete(k); else if ((Store.of(k)?.up || up) === up) Store.dirty.delete(k); if (k === 'cfg') put('cfgseen', up);
    };
    try { await Promise.all([0, 1, 2, 3].map(async () => { for (let j; j = jobs.shift();) await one(j); })); } finally { if (user === me) Store.marks(); }
    if (big) fail = 'BIG'; return stale;
  }
  function sync(force) {
    if (!user || user.old) return Promise.resolve(); if (job) return force ? job.then(() => sync()) : job; if (!still()) return Promise.resolve();
    return job = (async () => { const me = user; fail = null; try { await pull(me); if (await push(me)) { cursor = null; await pull(me); if (await push(me)) fail = 'denied'; } last = Date.now(); } catch (e) { if (e.code !== 'busy') { fail = e.code || 'error'; console.warn('cloud', e.code || e); } } })().finally(() => { job = null; say(); });
  }
  const kick = () => { if (user) { clearTimeout(timer); timer = setTimeout(sync, 1500); say(); } };
  const left = () => Store.dirty.size + Store.dead.size;
  const state = () => user?.old ? _('Please sign in again to keep syncing. Nothing on this device is lost.', '請重新登入才能繼續同步，這台裝置上的紀錄都還在。') : fail === 'FULL' ? _('This browser is out of space, so some workouts only show while you’re online.', '這個瀏覽器的空間不夠，有些紀錄要連上網才看得到。') : fail === 'BIG' ? _('One workout is too large to upload. It’s still on this device.', '有一筆紀錄太大，沒辦法上傳，還留在這台裝置。')
    : left() ? navigator.onLine === false || fail ? _(`${left()} changes waiting. They upload when you’re online.`, `還有 ${left()} 筆等著上傳，連上網就會自動傳。`) : _('Syncing…', '同步中…') : fail ? _('Can’t reach the cloud right now. It will retry.', '現在連不上雲端，等一下會自動再試。') : last ? _('Everything is synced.', '全部都同步好了。') : _('Checking for updates…', '正在檢查更新…');
  const say = () => { const e = E('#cloudS'); if (e) e.textContent = state(); };

  // ================= 畫面 =================
  const gate = () => on && !back && (location.hash === '#login' && (!user || user.old) || !user && !get('guest') && !helper);
  const G = '<svg viewBox="0 0 18 18" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/></svg>';
  let mode = 'in';
  function page(V, lang, onLang) {
    const n = get('owner') ? 0 : Store.list().length + Form.list().length, up = mode === 'up', keep = E('#cm1')?.value || user?.mail || '';
    V.innerHTML = `<div class="login"><div class="hd"><p class="logo">hothand</p>${lang}</div><h1>${up ? _('Create your account', '建立帳號') : _('Sign in', '登入')}</h1><p class="mut">${_('Your stats follow your account to every phone, tablet and computer.', '數據跟著帳號走，換手機、平板或電腦都看得到。')}</p>
    ${n ? `<p class="card sm">${_(`The ${n} workout${n > 1 ? 's' : ''} already on this device will be added to your account.`, `這台裝置上的 ${n} 筆紀錄會自動加進你的帳號，不會不見。`)}</p>` : ''}
    ${cfg.google ? `<button id="cg">${G}${_('Continue with Google', '用 Google 登入')}</button><p class="or"><span>${_('or', '或')}</span></p>` : ''}
    <form id="cf"><label>Email<input id="cm1" type="email" autocomplete="email" autocapitalize="none" required value="${esc(keep)}"></label><label>${_('Password', '密碼')}<input id="cp1" type="password" autocomplete="${up ? 'new' : 'current'}-password" ${up ? `minlength="8" placeholder="${_('At least 8 characters', '至少 8 個字')}"` : ''} required></label><p id="ce" role="alert" ${note ? '' : 'hidden'}>${esc(note)}</p><button class="pri">${up ? _('Create account', '建立帳號') : _('Sign in', '登入')}</button></form>
    <div class="lk"><button id="cs1">${up ? _('I already have an account', '我已經有帳號') : _('Create an account', '建立新帳號')}</button>${up ? '' : `<button id="cr1">${_('Forgot password', '忘記密碼')}</button>`}</div>
    <button id="cx1" class="skip">${_('Not now, use it without an account', '先不登入，直接使用')}</button></div>`; onLang(); note = '';
    const e = E('#ce'), tell = t => { e.hidden = !t; e.textContent = t || ''; }, b = E('#cf .pri');
    if (E('#cg')) E('#cg').onclick = google; E('#cs1').onclick = () => { mode = up ? 'in' : 'up'; page(V, lang, onLang); };
    if (E('#cr1')) E('#cr1').onclick = async () => { const m = E('#cm1').value.trim(); if (!m) return tell(_('Type your email first, then tap Forgot password.', '先填上面的 Email，再按忘記密碼。')); try { await auth('sendOobCode', { requestType: 'PASSWORD_RESET', email: m }); } catch (x) { if (!/EMAIL_NOT_FOUND/.test(x.code)) return tell(why(x)); } tell(_('If that email has an account, a reset link is on its way. Check spam too.', '如果這個 Email 有帳號，重設密碼的信已經寄出，垃圾信件匣也看一下。')); };
    E('#cx1').onclick = () => { if (user) { location.hash = 'me'; return; } put('guest', 1); location.hash = 'home'; route(); };
    E('#cf').onsubmit = async x => { x.preventDefault(); tell(); const email = E('#cm1').value.trim(), password = E('#cp1').value; if (up && password.length < 8) return tell(why(err('WEAK_PASSWORD'))); b.disabled = true; document.activeElement?.blur(); try { await enter(await auth(up ? 'signUp' : 'signInWithPassword', { email, password, returnSecureToken: true })); } catch (y) { tell(why(y)); } b.disabled = false; };
  }
  // 「我的」裡的帳號區塊
  const box = () => !on ? '' : user ? `<section class="sec"><h2>${_('Account', '帳號')}</h2><p style="overflow-wrap:anywhere"><b>${esc(user.mail)}</b></p><p class="mut" id="cloudS" role="status">${state()}</p><div class="acts">${user.old ? `<button class="pri" id="cl">${_('Sign in again', '重新登入')}</button>` : `<button id="cy">${_('Sync now', '立即同步')}</button>`}<button id="co1">${_('Sign out', '登出')}</button></div></section>`
    : `<section class="sec"><h2>${_('Account', '帳號')}</h2><p class="mut">${_('Not signed in. Your workouts are only in this browser.', '還沒登入，紀錄只存在這個瀏覽器裡。')}</p><div class="acts"><button class="pri" id="cl">${_('Sign in to sync', '登入並同步')}</button></div></section>`;
  const wire = sure => { if (E('#cl')) E('#cl').onclick = () => location.hash = 'login'; if (E('#cy')) E('#cy').onclick = () => { sync(true); say(); }; if (E('#co1')) sure(E('#co1'), _('Tap again to sign out', '再按一次登出'), leave); };
  function begin() {
    if (!on) return; if (back) returned(); sync();
    setInterval(() => { if (user && !document.hidden && (left() || Date.now() - last > 60000)) sync(); }, 20000);
    addEventListener('online', () => sync()); document.addEventListener('visibilitychange', () => sync());
  }
  return { on, consent, google: on && cfg.google, gate, page, box, wire, kick, begin, get user() { return user; }, get waiting() { return !!back; } };
})();
