// 結束動畫：模型人投一球，鏡頭從頭帶到腳，把這次練習量到的數據標在身上和球路上。
// 每一格都由時間 t 算出來，播放和存成影片用的是同一套畫面。沒量到的數據不會出現
const Finale = (() => {
  const W = 1080, H = 1920, G = 9.81, RIM = 3.05, BALL = .121, ORG = '#ff6b30', rad = Math.PI / 180;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t, ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, pop = x => 1 - (1 - clamp(x)) ** 4;
  const SANS = '"Noto Sans TC",system-ui,"PingFang TC","Microsoft JhengHei",sans-serif', BIG = `"Barlow",${SANS}`;
  let T = null, lib = null, body = null;
  const load = () => lib ||= Promise.all([
    new Promise((ok, no) => { if (self.T3) return ok(); const s = document.createElement('script'); s.src = 'three.min.js'; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('lib')); }; document.head.append(s); }),
    fetch('player.bin').then(r => { if (!r.ok) throw new Error('model'); return r.arrayBuffer(); }).then(b => body = b),
  ]).then(() => T = T3).catch(e => { lib = null; throw e; });

  // 平滑曲線：keys 是 [時間, 值, 值…]，不會衝過頭
  function curve(keys, t) {
    const n = keys.length; if (t <= keys[0][0]) return keys[0].slice(1); if (t >= keys[n - 1][0]) return keys[n - 1].slice(1);
    let i = 0; while (keys[i + 1][0] < t) i++; const a = keys[i], b = keys[i + 1], h = b[0] - a[0], u = (t - a[0]) / h, p = keys[i - 1], q = keys[i + 2], out = [];
    for (let k = 1; k < a.length; k++) {
      const s = (b[k] - a[k]) / h, tan = (l, r) => l * r > 0 ? 2 * l * r / (l + r) : 0, m0 = p ? tan((a[k] - p[k]) / (a[0] - p[0]), s) : 0, m1 = q ? tan(s, (q[k] - b[k]) / (q[0] - b[0])) : 0, u2 = u * u, u3 = u2 * u;
      out.push((2 * u3 - 3 * u2 + 1) * a[k] + (u3 - 2 * u2 + u) * h * m0 + (3 * u2 - 2 * u3) * b[k] + (u3 - u2) * h * m1);
    }
    return out;
  }

  // ───────── 模型人和骨架 ─────────
  function makePlayer(mats) {
    const h = new DataView(body).getUint32(0, true), hd = JSON.parse(new TextDecoder().decode(new Uint8Array(body, 4, h))), n = hd.n, g = new T.BufferGeometry(); let o = 4 + h;
    const at = (name, A, size, bytes, norm) => { g.setAttribute(name, new T.BufferAttribute(new A(body, o, n * size), size, norm)); o += n * bytes; };
    const p = new Int16Array(body, o, n * 4), P = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) P[i * 3 + k] = p[i * 4 + k] / 32767 * hd.r; g.setAttribute('position', new T.BufferAttribute(P, 3)); o += n * 8;
    at('normal', Int8Array, 4, 4, true); at('skinIndex', Uint8Array, 4, 4, false); at('skinWeight', Uint8Array, 4, 4, true); at('uv', Uint16Array, 2, 4, true);
    g.setIndex(new T.BufferAttribute(new Uint16Array(body, o, hd.i), 1)); hd.g.forEach((q, i) => g.addGroup(q[1], q[2], i));
    const V = a => new T.Vector3(...a), rest = {}, par = {}, bone = {}, list = hd.b.map(([name, pi, ...j]) => { const b = new T.Bone(); rest[name] = V(j); par[name] = pi < 0 ? null : hd.b[pi][0]; bone[name] = b; if (pi >= 0) { bone[par[name]].add(b); b.position.copy(rest[name]).sub(rest[par[name]]); } else b.position.copy(rest[name]); return b; });
    const mesh = new T.SkinnedMesh(g, hd.g.map(q => mats[q[0]])), root = new T.Group(); mesh.castShadow = true; mesh.frustumCulled = false; root.add(list[0], mesh); root.updateMatrixWorld(true); mesh.bind(new T.Skeleton(list));
    const Q = {}, X = {}, names = hd.b.map(b => b[0]), base = (d, n) => { const x = d.clone().normalize(), z = new T.Vector3().crossVectors(x, n).normalize(), y = new T.Vector3().crossVectors(z, x); return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z)); };
    const aim = (d0, n0, d, n) => base(d, n).multiply(base(d0, n0).invert()), rx = a => new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), a * rad), ry = a => new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), a * rad), rz = a => new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), a * rad);
    const sub = (a, b) => a.clone().sub(b), R = sub, dist = (a, b) => rest[a].distanceTo(rest[b]);
    const place = (name, q) => { const p = par[name]; Q[name] = q; if (p) X[name] = sub(rest[name], rest[p]).applyQuaternion(Q[p]).add(X[p]); };
    const two = (A, B, l1, l2, pole) => { // 兩段骨頭的關節位置
      const v = sub(B, A), d = clamp(v.length(), Math.abs(l1 - l2) + .001, l1 + l2 - .0005), a = v.normalize(), x = (d * d + l1 * l1 - l2 * l2) / (2 * d), y = Math.sqrt(Math.max(0, l1 * l1 - x * x)), p = pole.clone().addScaledVector(a, -pole.dot(a)).normalize();
      return A.clone().addScaledVector(a, x).addScaledVector(p, y);
    };
    const HOLD = new T.Vector3(.2, 1.12, .3), hand = {}; for (const s of 'LR') { const f = R(rest['finger3-1.' + s], rest['wrist.' + s]).normalize(), ac = R(rest['finger2-1.' + s], rest['finger5-1.' + s]); hand[s] = { f, n: new T.Vector3().crossVectors(f, ac).multiplyScalar(s === 'R' ? -1 : 1).normalize() }; }
    function arm(s, el, wr, hq, curl) {
      const S = X['upperarm01.' + s], du = sub(el, S), df = sub(wr, el), n = new T.Vector3().crossVectors(du, df).normalize(), r = k => rest[k + '.' + s], n0 = new T.Vector3().crossVectors(R(r('lowerarm01'), r('upperarm01')), R(r('wrist'), r('lowerarm01'))).normalize();
      const qu = aim(R(r('lowerarm01'), r('upperarm01')), n0, du, n), qf = aim(R(r('wrist'), r('lowerarm01')), n0, df, n); place('upperarm01.' + s, qu); place('upperarm02.' + s, qu); place('lowerarm01.' + s, qf);
      const ax = R(r('wrist'), r('lowerarm01')).normalize(), rel = qf.clone().invert().multiply(hq), tw = new T.Quaternion(); const dt = rel.x * ax.x + rel.y * ax.y + rel.z * ax.z; tw.set(ax.x * dt, ax.y * dt, ax.z * dt, rel.w).normalize(); if (tw.w < 0) tw.set(-tw.x, -tw.y, -tw.z, -tw.w);
      place('lowerarm02.' + s, qf.clone().multiply(new T.Quaternion().slerp(tw, .6))); place('wrist.' + s, hq);
      const hx = new T.Vector3().crossVectors(hand[s].n, hand[s].f).normalize(); // 手指往掌心彎的軸
      for (let i = 1; i < 6; i++) for (let j = 1; j < 4; j++) { const q = new T.Quaternion().setFromAxisAngle(hx, -(i === 1 ? .35 : 1) * curl * (j === 1 ? .5 : .5 + .35 * (j - 1)) * rad), sp = i === 1 ? 0 : (i - 3) * 3.5 * rad; place(`finger${i}-${j}.${s}`, hq.clone().multiply(new T.Quaternion().setFromAxisAngle(hand[s].n, (s === 'R' ? 1 : -1) * sp)).multiply(q)); }
    }
    // c：膝蓋彎幾度、前傾、上臂抬高、手肘角度、手臂往內、手指方向、踮腳、抬頭、輔助手離球；up 離地、fwd 往前位移
    function pose([kn, lean, th, ph, yaw, fa, heel, look, open], up, fwd, air, ballAt) {
      const off = Math.min(1, open), low = open - off; // low：最後把輔助手放到腰前
      const thigh = dist('upperleg01.R', 'lowerleg01.R'), shin = dist('lowerleg01.R', 'foot.R'), L = Math.sqrt(thigh ** 2 + shin ** 2 + 2 * thigh * shin * Math.cos(kn * rad)), an = {}, hipMid = rest['upperleg01.L'].clone().add(rest['upperleg01.R']).multiplyScalar(.5);
      for (const s of 'LR') { const sd = s === 'R' ? -1 : 1, toe = rest['toe1-1.' + s], q = ry(sd * 5).multiply(rx(heel + (s === 'L' ? 4 : 0) * air)), piv = new T.Vector3(sd * .165, toe.y + up, toe.z - rest['foot.R'].z + (s === 'R' ? .05 : -.07) + fwd); an[s] = { q, p: sub(rest['foot.' + s], toe).applyQuaternion(q).add(piv) }; }
      const pq = rx(lean * .55), hr = sub(rest['upperleg01.R'], hipMid).applyQuaternion(pq), hz = -.13 * Math.sin(kn * rad), dx = an.R.p.x - hr.x, hy = an.R.p.y + Math.sqrt(Math.max(.01, L * L - hz * hz - dx * dx)), hip = new T.Vector3(0, hy - hr.y, an.R.p.z + hz - hr.z + .0);
      X.root = hip.sub(sub(hipMid, rest.root).applyQuaternion(pq)); bone.root.position.copy(X.root); Q.root = pq;
      ['spine05', 'spine04', 'spine03', 'spine02', 'spine01'].forEach((b, i) => place(b, rx(lean * mix(.62, 1.05, i / 4)).multiply(ry(3 * i / 4)))); ['neck01', 'neck02', 'neck03', 'head'].forEach((b, i) => place(b, rx(mix(lean, -look, (i + 1) / 4))));
      for (const s of 'LR') {
        const sd = s === 'R' ? -1 : 1, A = an[s], Hp = 'upperleg01.' + s, pole = new T.Vector3(sd * .16, 0, 1); place(Hp, pq); const K = two(X[Hp], A.p, thigh, shin, pole), ax = sub(A.p, X[Hp]).normalize(), n = new T.Vector3().crossVectors(pole, ax).normalize(), n0 = new T.Vector3(1, 0, 0);
        const qt = aim(R(rest['lowerleg01.' + s], rest[Hp]), n0, sub(K, X[Hp]), n), qs = aim(R(rest['foot.' + s], rest['lowerleg01.' + s]), n0, sub(A.p, K), n); place(Hp, qt); place('upperleg02.' + s, qt); place('lowerleg01.' + s, qs); place('lowerleg02.' + s, qs); place('foot.' + s, A.q); place('toe1-1.' + s, ry(sd * 5).multiply(rx(heel * air * .8)));
      }
      const chest = Q.spine01, lift = ease(50, 150, th) * 26, g = 1 - off;
      for (const s of 'LR') { const sd = s === 'R' ? 1 : -1, l = lift * (s === 'R' ? 1 : .8 * g + .45 * off - .45 * low); place('clavicle.' + s, rz(-sd * l * .7).multiply(chest)); place('shoulder01.' + s, rz(-sd * l * 1.1).multiply(chest)); place('upperarm01.' + s, chest); }
      // 投籃手：在自己的平面上抬起、伸直
      const dir = (a, y) => new T.Vector3(Math.sin(a * rad) * Math.sin(y * rad), -Math.cos(a * rad), Math.sin(a * rad) * Math.cos(y * rad)), S = X['upperarm01.R'], el = S.clone().addScaledVector(dir(th, yaw - 12 * (1 - ease(20, 90, th))), dist('upperarm01.R', 'lowerarm01.R')), wr = el.clone().addScaledVector(dir(th + 180 - ph, yaw), dist('lowerarm01.R', 'wrist.R'));
      const f = dir(fa, yaw * .6), nn = dir(fa - 90, yaw * .6), hq = aim(hand.R.f, hand.R.n, f, nn); arm('R', el, wr, hq, mix(16, 34, off));
      const ball = wr.clone().addScaledVector(f, .115).addScaledVector(nn, BALL + .018), hold = ballAt || ball;
      // 輔助手：貼在球的側面，出手後放開
      const gf = dir(mix(mix(120, 200, ease(20, 90, th)) - 25 * off, 88, low), -8).normalize(), gn = new T.Vector3(-1, -.12, .1 - .3 * off).normalize(), gb = hold.clone().add(new T.Vector3(BALL + .02 + .1 * off, -.02 - .16 * off, -.01 + .06 * off)).lerp(HOLD.clone().setZ(HOLD.z + fwd), low), gw = gb.addScaledVector(gf, -.1), ge = two(X['upperarm01.L'], gw, dist('upperarm01.L', 'lowerarm01.L'), dist('lowerarm01.L', 'wrist.L'), new T.Vector3(.75, -.8, .25));
      const reach = sub(gw, ge).setLength(dist('lowerarm01.L', 'wrist.L')).add(ge); arm('L', ge, reach, aim(hand.L.f, hand.L.n, gf, gn), 14 + 10 * off);
      for (const b of names) { const p = par[b]; bone[b].quaternion.copy(p ? Q[p].clone().invert().multiply(Q[b]) : Q[b]); }
      return { ball, X };
    }
    return { root, pose, X };
  }

  // ───────── 貼圖 ─────────
  const paint = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
  function tex(cv, color = true, wrap) { const t = new T.CanvasTexture(cv); if (color) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; if (wrap) t.wrapS = t.wrapT = T.RepeatWrapping; return t; }
  const shirt = (d, back) => paint(1024, 1024, (c, w, h) => { // 貼圖左右寬 0.55 公尺，下緣是褲頭
    c.fillStyle = '#e8501a'; c.fillRect(0, 0, w, h); c.globalAlpha = .1; c.fillStyle = '#000'; for (let y = 0; y < h; y += 7) for (let x = y / 7 % 2 * 3.5; x < w; x += 7) c.fillRect(x, y, 2.4, 2.4); c.globalAlpha = 1;
    if (d.hand === 'l') { c.translate(w, 0); c.scale(-1, 1); }
    c.fillStyle = '#fff'; c.textAlign = 'center'; const t = back ? d.jersey ?? d.name : 'hothand', font = z => `${back && /[^\x00-\x7f]/.test(t) ? '900' : 'italic 800'} ${z}px ${BIG}`; let z = back ? 110 : 142; c.font = font(z); const l = c.measureText(t).width, max = back ? 400 : 480; if (l > max) c.font = font(z *= max / l); c.fillText(t, w / 2, back ? 400 : 560);
  });
  const shoe = () => paint(1024, 1024, (c, w) => { // 照球鞋攤平的樣子上色：鞋頭在下、鞋跟在兩側上緣
    c.fillStyle = '#eef0f2'; c.fillRect(0, 0, w, w); c.fillStyle = '#c9ced4'; for (let y = 620; y < 930; y += 13) for (let x = 200 + y / 13 % 2 * 6; x < 760; x += 13) c.fillRect(x, y, 4, 4);
    c.fillStyle = '#e8501a'; for (const s of [0, 1]) { c.save(); if (s) { c.translate(1000, 0); c.scale(-1, 1); } c.beginPath(); c.moveTo(0, 230); c.lineTo(235, 230); c.quadraticCurveTo(255, 420, 150, 570); c.lineTo(60, 600); c.fill(); c.lineWidth = 26; c.strokeStyle = '#15171b'; c.beginPath(); c.moveTo(250, 330); c.quadraticCurveTo(300, 560, 170, 700); c.stroke(); c.restore(); }
    c.fillStyle = '#15171b'; c.fillRect(420, 500, 160, 270); c.strokeStyle = '#fff'; c.lineWidth = 15; c.lineCap = 'round'; for (let i = 0; i < 6; i++) { const y = 520 + i * 44; c.beginPath(); c.moveTo(405, y); c.lineTo(597, y + 24); c.moveTo(597, y); c.lineTo(405, y + 24); c.stroke(); }
    c.fillStyle = '#d6dade'; c.beginPath(); c.ellipse(500, 985, 190, 75, 0, 0, 7); c.fill(); c.fillStyle = '#f4f5f6'; c.fillRect(270, 230, 460, 265); c.fillRect(750, 840, 274, 184); c.strokeStyle = '#d3d7dc'; c.lineWidth = 3; for (let x = 756; x < 1024; x += 11) { c.beginPath(); c.moveTo(x, 840); c.lineTo(x, 1024); c.stroke(); }
  });
  const ballSkin = () => paint(512, 256, (c, w, h) => {
    const im = c.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = x / w * 6.2832, b = y / h * Math.PI, X = Math.sin(b) * Math.cos(a), Y = Math.cos(b), Z = Math.sin(b) * Math.sin(a), d = Math.min(Math.abs(X), Math.abs(Y), Math.abs(Math.abs(X) - .54 - .3 * Y * Y)), k = clamp((d - .012) / .012), n = 1 - .1 * ((x * 7 + y * 13 + (x * y) % 5) % 3), i = (y * w + x) * 4; im.data[i] = mix(22, 206 * n, k); im.data[i + 1] = mix(16, 92 * n, k); im.data[i + 2] = mix(14, 34 * n, k); im.data[i + 3] = 255; } c.putImageData(im, 0, 0);
  });
  // 地板：籃框在 (0, y=3)，一公尺 = 100 點
  const FW = 18, FH = 20, K = 100;
  const floorPic = (d, court) => paint(FW * K, FH * K, (c, w, h) => {
    let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647; c.fillStyle = '#7a4a26'; c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) for (let y = -rnd() * 120; y < h;) { const l = 80 + rnd() * 90, v = rnd(); c.fillStyle = `rgba(${v > .5 ? '255,190,120' : '20,8,0'},${Math.abs(v - .5) * .34})`; c.fillRect(x, y, 7.4, l - 1); y += l; }
    const q = COURTS[court] || COURTS.fiba, X = v => (v + FW / 2) * K, Y = v => (v + 3) * K, yc = Math.sqrt(q.r ** 2 - q.side ** 2), f = q.foot || q.lane; c.lineWidth = 6; c.strokeStyle = '#d2ccc3';
    const poly = a => { c.beginPath(); a.forEach((p, i) => i ? c.lineTo(X(p[0]), Y(p[1])) : c.moveTo(X(p[0]), Y(p[1]))); }; poly([[-f, -q.base], [-q.lane, q.ft], [q.lane, q.ft], [f, -q.base]]); c.closePath(); c.fillStyle = 'rgba(150,40,8,.75)'; c.fill(); c.stroke();
    poly([[-q.half, 15], [-q.half, -q.base], [q.half, -q.base], [q.half, 15]]); c.stroke(); c.beginPath(); c.arc(X(0), Y(q.ft), 180, 0, 7); c.stroke(); c.beginPath(); c.arc(X(0), Y(0), 125, 0, Math.PI); c.stroke();
    const a = Math.atan2(yc, q.side); c.beginPath(); c.moveTo(X(q.side), Y(-q.base)); c.lineTo(X(q.side), Y(yc)); c.arc(X(0), Y(0), q.r * K, a, Math.PI - a); c.lineTo(X(-q.side), Y(-q.base)); c.stroke();
  });
  const ribbon = d => paint(2048, 128, (c, w, h) => { c.fillStyle = '#0a0503'; c.fillRect(0, 0, w, h); c.font = `italic 800 92px ${BIG}`; c.textBaseline = 'middle'; if (d.hand === 'l') { c.translate(w, 0); c.scale(-1, 1); } for (let i = 0; i < 4; i++) { c.fillStyle = i % 2 ? '#fff' : ORG; c.fillText('HOTHAND', i * 512 + 40, h / 2 + 6); } });
  const glow = () => paint(64, 64, (c, w) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.25, '#ffffff99'); g.addColorStop(1, '#fff0'); c.fillStyle = g; c.fillRect(0, 0, w, w); });

  // ───────── 一次出手：姿勢、起跳、球路，時間單位是真實的秒，0 是蹲到最低的那一刻 ─────────
  function motion(d) {
    const f = d.form, r = clamp(f.r ?? .7, .35, 1.2), k = clamp(f.k ?? 62, 20, 112), e = clamp(f.e ?? 80, 55, 125), J = clamp((f.j ?? 20) / 100, 0, .9), dr = clamp((f.d ?? 0) / 100, 0, .8), tu = Math.sqrt(2 * J / G), off = r - tu * .8, land = off + 2 * tu, set = r * .5;
    const keys = [ // 時間, 膝, 前傾, 上臂, 手肘, 往內, 手指, 踮腳, 抬頭, 放開
      [-1.6, 10, 5, 22, 96, 30, 122, 0, 4, 0], [-.75, 16, 7, 24, 94, 30, 124, 0, 10, 0], [0, k, 24, 12, 84, 30, 128, 0, 14, 0], [set, k, 13, 92, e, 13, 258, 0, 14, 0],
      [Math.max(set + .06, Math.min(off, r - .04)), 9, 4, 128, 116, 9, 236, 24, 14, 0], [r, 5, 1, 148, 164, 6, 178, 32, 14, .12], [r + .11, 6, 1, 152, 177, 5, 92, 34, 14, .7], [r + .22, 8, 1, 152, 177, 5, 72, 30, 14, 1], [Math.max(land, r + .3), 14, 3, 151, 176, 5, 70, 6, 14, 1], [Math.max(land, r + .3) + .16, 30, 9, 150, 176, 5, 70, 0, 13, 1], [Math.max(land, r + .3) + .7, 8, 3, 150, 176, 5, 70, 0, 12, 2]];
    const lift = m => m > off && m < land ? J - G / 2 * (m - off - tu) ** 2 : 0, fwd = m => dr * clamp((m - off) / Math.max(.01, land - off));
    return { r, set, off, land, top: off + tu, J, dr, at: m => curve(keys, m), lift, fwd, air: m => ease(off - .03, off + .05, m) * (1 - ease(land - .05, land + .02, m)) };
  }
  // 球路完全照量到的入射角和最高點算；只有入射角時用平均的投籃距離
  function flight(d, B) {
    const f = d.form, t = Math.tan(clamp(f.a ?? 46, 30, 65) * rad), h = RIM - B.y; let D = clamp(d.dist || 5, 2.5, 8.5), c = (h + t * D) / D ** 2;
    if (f.a && f.p > RIM + .1) { const c2 = t * t / (4 * (f.p - RIM)), D2 = (t + Math.sqrt(t * t + 4 * c2 * h)) / (2 * c2); if (D2 > 2.2 && D2 < 9) { D = D2; c = c2; } }
    const v = Math.sqrt(G / (2 * c)), time = D / v, y = x => RIM + t * x - c * x * x; // x：離籃框的水平距離
    return { D, z: B.z + D, time, apex: { u: 1 - t / (2 * c) / D, y: RIM + t * t / (4 * c) }, at: u => new T.Vector3(B.x * (1 - u), y(D * (1 - u)), B.z + D * u), v, vy: v * t };
  }

  // ───────── 球衣、籃框、球場：3D 回放（replay.js）也用這一套 ─────────
  const M = (color, roughness, o) => new T.MeshStandardMaterial({ color, roughness, ...o });
  function kit(d) {
    const cloth = { side: T.DoubleSide };
    return { skin: new T.MeshPhysicalMaterial({ color: '#2b2f36', roughness: .42, metalness: .25, clearcoat: .35, clearcoatRoughness: .35 }), jersey: M('#fff', .72, { ...cloth, map: tex(shirt(d, false)) }), back: M('#fff', .72, { ...cloth, map: tex(shirt(d, true)) }), shorts: M('#111317', .68, cloth), trim: M('#f3f3f3', .7, cloth), shoe: M('#fff', .5, { ...cloth, map: tex(shoe()) }), sole: M('#e8501a', .5, cloth) };
  }
  function makeHoop(world, z) {
    // 籃框
    const hoop = new T.Group(); hoop.position.z = z; world.add(hoop); const add = (g, m, x, y, z) => { const q = new T.Mesh(g, m); q.position.set(x, y, z); hoop.add(q); return q; }, white = M('#f5f5f5', .5, { emissive: '#ffffff', emissiveIntensity: .12 }), steel = M('#24272c', .5, { metalness: .5 }), iron = M('#ff4d10', .4, { emissive: '#ff3a00', emissiveIntensity: .35 });
    add(new T.BoxGeometry(1.8, 1.05, .03), new T.MeshPhysicalMaterial({ color: '#9fb4c8', roughness: .08, transparent: true, opacity: .16, depthWrite: false }), 0, 3.43, .4);
    for (const [w, h, x, y] of [[1.84, .05, 0, 3.955], [1.84, .05, 0, 2.905], [.05, 1.1, -.9, 3.43], [.05, 1.1, .9, 3.43], [.59, .05, 0, 3.525], [.59, .05, 0, 3.095], [.05, .45, -.27, 3.31], [.05, .45, .27, 3.31]]) add(new T.BoxGeometry(w, h, .035), white, x, y, .4);
    const ring = add(new T.TorusGeometry(.232, .011, 10, 48), iron, 0, RIM, 0); ring.rotation.x = Math.PI / 2; add(new T.BoxGeometry(.12, .05, .17), iron, 0, RIM - .01, .31); add(new T.BoxGeometry(.22, .22, 1.5), steel, 0, 3.3, 1.2); add(new T.BoxGeometry(.28, 3.4, .28), steel, 0, 1.7, 1.95);
    const NS = 12, NR = 9, netG = new T.BufferGeometry(), np = new Float32Array(NS * 2 * NR * 6), ni = []; for (let s = 0; s < NS * 2; s++) for (let i = 0; i < NR - 1; i++) { const a = (s * NR + i) * 2; ni.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } netG.setAttribute('position', new T.BufferAttribute(np, 3)); netG.setIndex(ni);
    const net = new T.Mesh(netG, new T.MeshBasicMaterial({ color: '#cfd3d8', side: T.DoubleSide })); net.frustumCulled = false; hoop.add(net);
    const netAt = (k, by) => { let o = 0; for (let s = 0; s < NS * 2; s++) for (let i = 0; i < NR; i++) { const v = i / (NR - 1), a = (Math.floor(s / 2) + (s % 2 ? 1 : -1) * i * .5) / NS * 6.2832, y = -.43 * v * (1 - .22 * k * v), bulge = Math.exp(-(((y + RIM - by) / .13) ** 2)) * .03, r = mix(.228, .125, v ** .8) + bulge + k * .07 * v * Math.sin(v * 5), w = .0035; for (const q of [-w, w]) { np[o++] = Math.cos(a + q / r) * r; np[o++] = RIM + y; np[o++] = Math.sin(a + q / r) * r; } } netG.attributes.position.needsUpdate = true; };
    return { hoop, ring, net, netAt };
  }
  function makeGym(d, sc, world, z, cz = 0) { // z 籃框位置，cz 看台中心
    // 地板和倒影
    const refl = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType }), uni = { rT: { value: refl.texture }, rS: { value: new T.Vector2(1, 1) }, rK: { value: .5 } };
    const fm = M('#fff', .5, { map: tex(floorPic(d, d.court)) }); fm.onBeforeCompile = s => { Object.assign(s.uniforms, uni); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D rT;uniform vec2 rS;uniform float rK;').replace('#include <opaque_fragment>', `vec2 ru=gl_FragCoord.xy/rS;vec3 rc=vec3(0.);for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++)rc+=min(texture2D(rT,ru+vec2(float(i)*.0022,float(j)*.0032)).rgb,vec3(4.));
      float fr=.16+.84*pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),4.);outgoingLight+=rc/25.*fr*rK;\n#include <opaque_fragment>`); };
    const floor = new T.Mesh(new T.PlaneGeometry(FW, FH), fm); floor.rotation.set(-Math.PI / 2, 0, Math.PI); floor.position.set(0, 0, z + 3 - FH / 2); floor.receiveShadow = true; sc.add(floor);
    const out = new T.Mesh(new T.PlaneGeometry(90, 90), M('#0b0a0a', .9)); out.rotation.x = -Math.PI / 2; out.position.y = -.01; sc.add(out);

    // 看台：黑暗中一圈手機燈和跑馬燈
    const crowd = new T.Group(); crowd.position.z = cz; world.add(crowd); { let s = 11; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, n = 2600, p = [], c = []; for (let i = 0; i < n; i++) { const a = rnd() * 6.2832, l = rnd(), q = 15 + l * 12, w = rnd() ** 7 * 2 + .035, warm = rnd() > .75; p.push(Math.cos(a) * q, 2.3 + l * 4.2 + rnd() * .5, Math.sin(a) * q + 3); c.push(w, w * (warm ? .75 : .92), w * (warm ? .5 : 1)); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); crowd.add(new T.Points(g, new T.PointsMaterial({ size: .22, map: tex(glow()), vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }))); }
    const rt = tex(ribbon(d), true, true); rt.repeat.set(-5, 1); const led = new T.Mesh(new T.CylinderGeometry(14.4, 14.4, .75, 96, 1, true), new T.MeshBasicMaterial({ map: rt, side: T.BackSide, fog: false, color: '#8a8a8a' })); led.position.set(0, 1.75, 3); crowd.add(led);
    return { refl, uni, floor, out, crowd, rt };
  }

  // ───────── 場景 ─────────
  function stage(d) {
    const gl = document.createElement('canvas'), R = new T.WebGLRenderer({ canvas: gl, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true }); R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap; R.shadowMap.autoUpdate = false; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
    const sc = new T.Scene(), world = new T.Group(), cam = new T.PerspectiveCamera(30, W / H, .05, 90); sc.background = new T.Color('#050608'); sc.fog = new T.Fog('#050608', 14, 46); sc.add(world);
    const mats = kit(d);
    const man = makePlayer(mats), mo = motion(d); world.add(man.root);
    const rel = man.pose(mo.at(mo.r), mo.lift(mo.r), mo.fwd(mo.r), mo.air(mo.r)).ball.clone(), fl = flight(d, rel);
    const ball = new T.Mesh(new T.SphereGeometry(BALL, 40, 28), M('#fff', .62, { map: tex(ballSkin()) })); ball.castShadow = true; world.add(ball);

    const { netAt } = makeHoop(world, fl.z);

    const { refl, uni, floor, out, crowd, rt } = makeGym(d, sc, world, fl.z);

    // 光柱
    const beamM = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { k: { value: 1 } }, vertexShader: 'varying vec2 u;varying vec3 n,v;void main(){u=uv;vec4 p=modelViewMatrix*vec4(position,1.);v=-p.xyz;n=normalMatrix*normal;gl_Position=projectionMatrix*p;}', fragmentShader: 'uniform float k;varying vec2 u;varying vec3 n,v;void main(){float e=abs(dot(normalize(n),normalize(v)));gl_FragColor=vec4(vec3(.75,.85,1.)*pow(e,2.5)*pow(u.y,1.6)*.075*k,1.);}' });
    const beams = new T.Group(); world.add(beams); for (const [x, z] of [[-4.5, -5], [4.5, -5], [-3.2, -7.5], [3.2, -7.5]]) { const g = new T.CylinderGeometry(.12, 1.25, 11, 40, 1, true); g.translate(0, -5.5, 0); const b = new T.Mesh(g, beamM); b.position.set(x, 10, z); b.lookAt(x * .1, 20.2, z * .1); b.rotateX(Math.PI / 2); const q = new T.Vector3(x, 10, z).normalize(); b.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), q); beams.add(b); }

    // 燈光
    const spot = (c, i, x, y, z, a, tx = 0, ty = 1, tz = 0) => { const l = new T.SpotLight(c, i, 0, a, .7, 1.6); l.position.set(x, y, z); l.target.position.set(tx, ty, tz); sc.add(l, l.target); return l; };
    const key = spot('#fff1e2', 74, -2.6, 6.2, 4.4, .42), rimL = spot('#ff7a3a', 95, -3.4, 4.2, -4.6, .4), rimR = spot('#bcd6ff', 85, 3.6, 4.6, -4.2, .4), kick = spot('#8fb4ff', 13, -4.2, 1.1, 1.2, .5), hoopL = spot('#fff3e6', 60, 2.5, 8, fl.z - 5, .5, 0, 3, fl.z), hemi = new T.HemisphereLight('#9db4d8', '#3a2415', .32); sc.add(hemi);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .02; key.shadow.camera.near = 2; key.shadow.camera.far = 16;
    const wash = spot('#ffe9d2', 0, 0, 22, fl.z - 5, .62, 0, 0, fl.z - 4.9); wash.penumbra = .9;

    // 球路光帶
    const N = 160, path = Array.from({ length: N + 1 }, (_, i) => fl.at(i / N)), tg = new T.TubeGeometry(new T.CatmullRomCurve3(path), N, .026, 8, false), tm = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { h: { value: 0 }, k: { value: 1 } }, vertexShader: 'varying float u;void main(){u=uv.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float h,k;varying float u;void main(){if(u>h)discard;float f=.35+.65*smoothstep(h-.35,h,u);gl_FragColor=vec4(vec3(1.9,.52,.13)*f*k*1.5,1.);}' }), trail = new T.Mesh(tg, tm); trail.frustumCulled = false; world.add(trail);

    // 這次練習的投籃點，直接畫在地板上
    const dots = new T.Group(); sc.add(dots); { const dm = new T.MeshBasicMaterial({ color: new T.Color(1.5, .17, .01), toneMapped: true }), xm = new T.MeshBasicMaterial({ color: '#ffffff' }), dg = new T.CylinderGeometry(.21, .21, .02, 24), xg = new T.BoxGeometry(.5, .02, .1); d.shots.forEach((q, i) => { const g = new T.Group(); if (q.m) g.add(new T.Mesh(dg, dm)); else for (const s of [1, -1]) { const b = new T.Mesh(xg, xm); b.rotation.y = s * Math.PI / 4; g.add(b); } g.position.set((d.hand === 'l' ? 1 : -1) * q.x, .02, fl.z - q.y); g.userData.i = i; dots.add(g); }); }

    const comp = new T.EffectComposer(R, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 })), bloom = new T.UnrealBloomPass(new T.Vector2(4, 4), .3, .5, 1); comp.addPass(new T.RenderPass(sc, cam)); comp.addPass(bloom); comp.addPass(new T.OutputPass());
    let size = 0;
    const L = { key: key.intensity, rimL: rimL.intensity, rimR: rimR.intensity, kick: kick.intensity };
    return {
      gl, cam, man, mo, fl, rel, ball, dots, beams, crowd,
      resize(w) { if (w === size) return; size = w; const h = Math.round(w * H / W); R.setPixelRatio(1); R.setSize(w, h, false); comp.setPixelRatio(1); comp.setSize(w, h); refl.setSize(w >> 1, h >> 1); uni.rS.value.set(w, h); },
      // o：{ keyK, rimK, wash, map 地板投籃點 0–1, head 光帶, trailK, net, ballY, blink }
      draw(o) {
        key.intensity = L.key * o.keyK; rimL.intensity = L.rimL * o.rimK; rimR.intensity = L.rimR * o.rimK; kick.intensity = L.kick * o.rimK; hemi.intensity = .06 + .28 * o.keyK + .35 * o.wash; wash.intensity = 620 * o.wash; beamM.uniforms.k.value = o.rimK * (1 - o.wash); beams.visible = o.wash < .99; crowd.visible = o.wash < .6;
        tm.uniforms.h.value = o.head; tm.uniforms.k.value = o.trailK; trail.visible = o.head > 0 && o.trailK > .01; netAt(o.net, o.ballY); rt.offset.x = o.t * .02;
        dots.visible = o.map > 0; for (const g of dots.children) { const s = pop((o.map * 1.5 - .5 * g.userData.i / Math.max(1, dots.children.length)) * 2 - .1); g.scale.setScalar(Math.max(.001, s)); }
        const showMan = o.wash < .5; man.root.visible = showMan; if (!showMan) ball.visible = false;
        world.scale.y = -1; floor.visible = out.visible = false; const dv = dots.visible; dots.visible = false; world.updateMatrixWorld(true); R.setRenderTarget(refl); R.clear(); R.render(sc, cam); R.setRenderTarget(null);
        world.scale.y = 1; floor.visible = out.visible = true; dots.visible = dv; world.updateMatrixWorld(true); R.shadowMap.needsUpdate = true; comp.render();
      },
      free() { sc.traverse(q => { q.geometry?.dispose(); for (const m of [].concat(q.material || [])) { m.map?.dispose(); m.dispose(); } }); refl.dispose(); comp.dispose(); bloom.dispose(); R.dispose(); R.forceContextLoss(); },
    };
  }

  // ───────── 分鏡 ─────────
  function plan(d, st) {
    const f = d.form, { mo, fl, man } = st, P = (m, k) => { man.pose(mo.at(m), mo.lift(m), mo.fwd(m), mo.air(m)); return man.X[k].clone(); }, set = mo.set, ballSet = man.pose(mo.at(set), 0, 0, 0).ball.clone(), X = { hd: P(set, 'head'), el: P(set, 'lowerarm01.R'), sh: P(set, 'upperarm01.R'), wr: P(set, 'wrist.R'), hip: P(set, 'upperleg01.R'), kn: P(set, 'lowerleg01.R'), an: P(set, 'foot.R'), hd0: P(-1.2, 'head') };
    const cut = [[]], tm = [], tags = [], hits = []; let t = 0; const C = (at, v, az, el, dist, fov = 30, sx = 0, sy = 0) => cut.at(-1).push([at, v.x, v.y, v.z, az, el, dist, fov, sx, sy]), mt = (at, m) => tm.push([at, m]), v3 = (x, y, z) => new T.Vector3(x, y, z);
    // 開場：頭部特寫，名字
    mt(0, -1.6); C(0, X.hd0.clone().add(v3(0, .07, 0)), 22, -3, 1.3, 30, 0, .06); C(2.3, X.hd0.clone().add(v3(0, .06, 0)), 40, -5, 1.5, 30, 0, .06); hits.push([.55, 'boom']); mt(2.3, -.6); t = 2.3;
    mt(2.95, 0); mt(3.35, set); t = 3.35;
    // 停在出手前一刻，從頭往腳掃
    const scan = []; if (f.r != null) scan.push(['r', ballSet, 62, 4, 2.0]); if (f.e != null) scan.push(['e', X.el, 84, 2, 1.95]); if (f.k != null) scan.push(['k', X.kn.clone().lerp(X.hip, .12), 98, 1, 2.35]);
    const step = 1.55; if (!scan.length) C(3.2, X.hd.clone().add(v3(0, -.35, 0)), 70, 2, 3.4, 32);
    scan.forEach(([k, v, az, el, D], i) => { const a = t + i * step; C(a + (i ? .42 : .15), v, az, el, D, 30, k === 'k' ? .04 : .02, k === 'r' ? .16 : k === 'e' ? .03 : .1); C(a + step - .08, v.clone().add(v3(0, -.015, 0)), az + 6, el, D * .965, 30, k === 'k' ? .04 : .02, k === 'r' ? .16 : k === 'e' ? .03 : .1); tags.push({ k, a: a + (i ? .3 : .12), b: a + step + .06 }); hits.push([a + (i ? .34 : .16), 'hit']); });
    t += scan.length * step; if (scan.length) mt(t, set + .012); const slow = f.j != null;
    // 起跳：鏡頭貼近地面
    const t0 = t, toOff = .45, off = t0 + toOff; mt(off, mo.off); C(off - .02, X.an.clone().add(v3(.1, .22, .06)), 104, 4, slow ? 2.6 : 3.4, 32, .04, .1); let up = off + (slow ? 1.15 : .5); mt(off + (slow ? .75 : .32), Math.max(mo.off + .02, mo.r)); mt(up, Math.max(mo.r + .03, mo.top)); hits.push([t0 + .05, 'rise']);
    if (slow) { C(up, v3(.02, .36 + mo.J * .6, .05), 112, 3, 2.7, 32, .04, .1); tags.push({ k: 'j', a: off + .28, b: up + .42 }); hits.push([off + .3, 'hit']); }
    // 飛行：從背後跟著球升到最高點，再繞到籃框側面看它落下
    const rate = .5, f0 = up, m0 = Math.max(mo.r + .03, mo.top), u0 = (m0 - mo.r) / fl.time, tF = m => f0 + (m - m0) / rate, tA = tF(mo.r + fl.apex.u * fl.time), tR = tF(mo.r + fl.time) + .5; const ap = fl.at(clamp(fl.apex.u, .2, .8)), rimP = v3(0, RIM, fl.z);
    mt(tA - .15, mo.r + (fl.apex.u - .07) * fl.time); mt(tA + .55, mo.r + (fl.apex.u + .06) * fl.time); mt(tR + .05, mo.r + fl.time); mt(tR + .55, mo.r + fl.time + .5);
    const cz = v3(0, 1.75, .3); C(f0 + .45, cz.clone().lerp(ap, .45), 152, -3, 4.6, 40, 0, .08); C(tA + .15, ap.clone().add(v3(0, -.35, .3)), 146, -5, 4.1, 40, 0, .08); { const b = tA + .6 * (tR - tA), q = fl.at(clamp((curve(tm, b)[0] - mo.r) / fl.time)); C(b, q.lerp(rimP, .3).add(v3(0, -.05, 0)), 118, -2, 3.4, 37, 0, .1); }
    C(tR - .12, rimP.clone().add(v3(0, .3, -.4)), 102, 3, 2.95, 34, .02, .1); C(tR + .55, rimP.clone().add(v3(0, -.05, -.1)), 92, 0, 2.5, 34, .02, .13);
    if (f.p != null) { tags.push({ k: 'p', a: tA - .25, b: tA + .85 }); hits.push([tA - .2, 'hit']); } if (f.a != null) { tags.push({ k: 'a', a: tR - .62, b: tR + .55 }); hits.push([tR - .58, 'hit']); } hits.push([tR + .03, 'swish']); t = tR + .62;
    // 投籃點地圖
    let map = null; if (d.shots.length) { const mid = v3(0, 0, fl.z - 4.1); map = { a: t, b: t + 2.7 }; cut.push([]); C(t, mid, 180, 62, 19.5, 47, 0, -.115); C(t + 2.7, mid, 180, 74, 18.6, 47, 0, -.115); hits.push([t, 'boom']); t += 2.7; }
    // 最後的成績
    const end = { a: t, b: t + 4.2 }; cut.push([]); mt(end.a, mo.r + fl.time + 1.2); const hb = v3(-.03, 1.52, mo.dr); C(end.a, hb, 30, -5, 4.4, 32, 0, .14); C(end.b, hb, 10, -7, 3.95, 32, 0, .14); hits.push([end.a, 'boom'], [end.a + .5, 'hit']);
    // 時間表要一路往前
    tm.sort((a, b) => a[0] - b[0]); for (let i = 1; i < tm.length; i++) tm[i][1] = Math.max(tm[i][1], tm[i - 1][1]);
    return { dur: end.b, cut, tm, tags, hits, map, end, title: { a: .45, b: 2.45 }, tR, rimP, X, ballSet, freeze: [3.35, 3.35 + scan.length * step], apexT: tA };
  }

  // ───────── 一格畫面 ─────────
  function show(film, t, c) {
    const { d, st, pl } = film, { mo, fl, man, ball, cam } = st, m = curve(pl.tm, t)[0], fly = m > mo.r, u = (m - mo.r) / fl.time, V = (x, y, z) => new T.Vector3(x, y, z); let B = null, net = 0;
    if (fly) { if (u <= 1) B = fl.at(u); else { const w = m - mo.r - fl.time, y = RIM - 2.1 * w - G / 2 * w * w, fall = (Math.sqrt(2.1 ** 2 + 2 * G * (RIM - BALL)) - 2.1) / G; B = V(0, y, fl.z + .06 * Math.min(1, w * 3)); if (w > fall) { const q = w - fall, vb = 4.6; B.y = BALL + Math.abs(vb * (q % (2 * vb / G)) - G / 2 * (q % (2 * vb / G)) ** 2) * (q > 2 * vb / G ? .4 : 1); B.z -= q * .4; } net = w < .1 ? ease(0, .1, w) : Math.exp(-(w - .1) * 5) * Math.cos((w - .1) * 20); } }
    const po = man.pose(mo.at(m), mo.lift(m), mo.fwd(m), mo.air(m), fly ? po0(film) : null); if (!B) B = po.ball; ball.visible = !(t >= pl.end.a); ball.position.copy(B); ball.rotation.set(fly ? -(m - mo.r) * 11 : .3, .4, .2);
    let seg = pl.cut[0]; for (const s of pl.cut) if (t >= s[0][0]) seg = s; const [x, y, z, az, el, D, fov, sx, sy] = curve(seg, t), sh = Math.max(0, 1 - Math.abs(t - pl.tR - .08) * 9) * .012;
    const tgt = V(x, y, z), a = az * rad, e = el * rad; cam.position.set(x - D * Math.sin(a) * Math.cos(e), Math.max(.12, y + D * Math.sin(e)), z + D * Math.cos(a) * Math.cos(e)); cam.position.y += sh * Math.sin(t * 90); cam.up.set(0, 1, 0); cam.lookAt(tgt); cam.fov = fov; cam.setViewOffset(W, H, -sx * W, sy * H, W, H); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const inMap = pl.map && t >= pl.map.a && t < pl.map.b, on = ease(.25, .8, t);
    st.draw({ t, keyK: t < pl.end.a ? mix(.04, 1, ease(.9, 1.9, t)) : .8, rimK: on * (1 + .5 * Math.exp(-Math.abs(t - .7) * 6)), wash: inMap ? 1 : 0, map: inMap ? clamp((t - pl.map.a - .15) / 1.1) : 0, head: clamp(u), trailK: t < pl.end.a && !inMap ? 1 : 0, net, ballY: fly ? B.y : 9 });
    const flip = d.hand === 'l'; c.save(); c.setTransform(c.canvas.width / W, 0, 0, c.canvas.height / H, 0, 0); c.save(); if (flip) { c.translate(W, 0); c.scale(-1, 1); } c.drawImage(st.gl, 0, 0, W, H); c.restore();
    const at = p => { const q = p.clone().project(cam); return [(flip ? -q.x : q.x) * W / 2 + W / 2, H / 2 - q.y * H / 2]; };
    overlay(c, film, t, at, B); c.restore();
  }
  const po0 = film => film.rel0 ||= film.st.rel.clone();

  // ───────── 字和標線 ─────────
  function overlay(c, film, t, at, B) {
    const { d, st, pl } = film, X = st.man.X, f = d.form, cm = _('cm', '公分'), V = (x, y, z) => new T.Vector3(x, y, z);
    const text = (s, x, y, z, { w = 700, col = '#fff', al = 'left', it = false, num = false, a = 1, max = 960 } = {}) => { c.globalAlpha = a; c.textAlign = al; c.fillStyle = col; const F = q => `${it ? 'italic ' : ''}${w} ${q}px ${num ? BIG : SANS}`; c.font = F(z); const l = c.measureText(s).width; if (l > max) { z *= max / l; c.font = F(z); } c.fillText(s, x, y); const r = Math.min(l, max); c.globalAlpha = 1; return r; };
    const shade = (y0, y1, a0, a1) => { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, `rgba(5,6,8,${a0})`); g.addColorStop(1, `rgba(5,6,8,${a1})`); c.fillStyle = g; c.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0)); };
    const stroke = (p, k, w = 7, col = ORG) => { // 照長度比例畫出來的線
      if (p.length < 2 || k <= 0) return; const L = []; let s = 0; for (let i = 1; i < p.length; i++) s += L[i] = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); let r = s * clamp(k); c.beginPath(); c.moveTo(...p[0]); for (let i = 1; i < p.length && r > 0; i++) { const q = Math.min(1, r / (L[i] || 1)); c.lineTo(mix(p[i - 1][0], p[i][0], q), mix(p[i - 1][1], p[i][1], q)); r -= L[i]; }
      c.lineCap = c.lineJoin = 'round'; c.strokeStyle = col; c.globalAlpha *= .28; c.lineWidth = w * 3; c.stroke(); c.globalAlpha /= .28; c.lineWidth = w; c.stroke();
    };
    const dot = (p, r = 11) => { c.fillStyle = '#fff'; c.beginPath(); c.arc(p[0], p[1], r, 0, 7); c.fill(); c.lineWidth = 5; c.strokeStyle = ORG; c.stroke(); };
    const bend = (O, A, Z, r, n = 24) => { const a = A.clone().sub(O).normalize(), b = Z.clone().sub(O).normalize(), w = Math.acos(clamp(a.dot(b), -1, 1)); return Array.from({ length: n + 1 }, (_, i) => { const s = i / n; return at(a.clone().multiplyScalar(Math.sin((1 - s) * w)).addScaledVector(b, Math.sin(s * w)).multiplyScalar(r / Math.sin(w)).add(O)); }); };

    // 開場名字
    const T0 = pl.title; if (t < T0.b) {
      const k = pop((t - T0.a) / .6), o = 1 - ease(T0.b - .3, T0.b, t); shade(1050, H, 0, .85 * o); if (t > T0.a) { text(d.name, W / 2 - 60 * (1 - k), 1520, 210, { w: /[^\x00-\x7f]/.test(d.name) ? 900 : 800, it: !/[^\x00-\x7f]/.test(d.name), num: true, al: 'center', a: k * o }); c.globalAlpha = o; c.fillStyle = ORG; c.fillRect(W / 2 - 200 * k, 1572, 400 * k, 8); const k2 = pop((t - T0.a - .25) / .5); text(d.title, W / 2, 1660, 52, { al: 'center', a: k2 * o }); text(d.date, W / 2, 1728, 38, { w: 500, col: '#aeb5bf', al: 'center', a: k2 * o }); }
    }
    // 身上的數據
    const N = { r: [_('Release time', '出手時間'), f.r?.toFixed(2), _('s', '秒')], e: [_('Elbow', '手肘'), f.e, '°'], k: [_('Knee bend', '屈膝'), f.k, '°'], j: [_('Jump', '起跳'), f.j, cm], p: [_('Peak', '最高點'), f.p?.toFixed(1), _('m', '公尺')], a: [_('Entry angle', '入射角'), f.a, '°'] };
    for (const g of pl.tags) {
      if (t < g.a || t > g.b) continue; const k = pop((t - g.a) / .5), o = 1 - ease(g.b - .22, g.b, t), [name, val, unit] = N[g.k], x = 80, y = 1500; c.globalAlpha = o;
      if (g.k === 'e') { const E = X['lowerarm01.R'], S = X['upperarm01.R'], w = X['wrist.R']; stroke([at(S), at(E), at(w)], k, 8); c.globalAlpha = o; stroke(bend(E, S, w, .1), (t - g.a - .2) / .4, 7, '#fff'); [S, E, w].forEach(q => dot(at(q))); }
      if (g.k === 'k') { const Kn = X['lowerleg01.R'], Hp = X['upperleg01.R'], A = X['foot.R'], ext = Kn.clone().multiplyScalar(2).sub(Hp).sub(Kn).setLength(.3).add(Kn); c.setLineDash([4, 18]); stroke([at(Kn), at(ext)], k, 5, '#fff'); c.setLineDash([]); c.globalAlpha = o; stroke([at(Hp), at(Kn), at(A)], k, 8); c.globalAlpha = o; stroke(bend(Kn, ext, A, .17), (t - g.a - .2) / .4, 7, '#fff'); [Hp, Kn, A].forEach(q => dot(at(q))); }
      if (g.k === 'r') { const q = at(B), e = at(B.clone().add(V(0, BALL, 0))), r = Math.abs(q[1] - e[1]) + 22, n = 48, s = Array.from({ length: n + 1 }, (_, i) => { const w = -Math.PI / 2 + i / n * 2 * Math.PI; return [q[0] + r * Math.cos(w), q[1] + r * Math.sin(w)]; }); stroke(s, (t - g.a) / .6, 8); }
      if (g.k === 'j') { const h = st.mo.lift(curve(pl.tm, t)[0]), A = X['foot.R'], top = Math.max(.001, h), z0 = A.z + .34, a0 = at(V(A.x, 0, z0)), a1 = at(V(A.x, top, z0)); for (const [q, w] of [[0, .2], [top, .2]]) stroke([at(V(A.x, q, z0 - w)), at(V(A.x, q, z0 + .06))], k, 6, '#fff'); c.globalAlpha = o; stroke([a0, a1], 1, 8); }
      if (g.k === 'p') { const q = st.fl.at(st.fl.apex.u), P = at(q); c.setLineDash([4, 18]); stroke([P, at(V(q.x, 0, q.z))], k, 5, '#fff'); c.setLineDash([]); c.globalAlpha = o; dot(P, 13); }
      if (g.k === 'a') { const q = pl.rimP, w = f.a * rad, L = .75, A = q.clone().add(V(0, 0, -L)), Z = q.clone().add(V(0, Math.sin(w) * L, -Math.cos(w) * L)); stroke([at(A), at(q)], k, 5, '#fff'); c.globalAlpha = o; stroke([at(Z), at(q)], k, 8); c.globalAlpha = o; stroke(bend(q, A, Z, .34), (t - g.a - .2) / .4, 7, '#fff'); }
      c.globalAlpha = o; shade(1150, H, 0, .72 * o); 
      text(name, x + 26 * (1 - k), y - 178, 58, { a: k * o }); const num = String(val), dp = (num.split('.')[1] || '').length, v = (val * pop((t - g.a) / .55)).toFixed(dp), w = text(v, x, y + 80, 300, { w: 800, it: true, num: true, a: o }); text(unit, x + w + (unit === '°' ? 4 : 26), y + 80 - (unit === '°' ? 0 : 0), unit === '°' ? 300 : 72, { w: unit === '°' ? 800 : 700, it: unit === '°', num: unit === '°', col: ORG, a: o });
      if (g.k === 'j' && f.d != null) text(_(`Landed ${f.d} cm from takeoff`, `落地位移 ${f.d} 公分`), x, y + 165, 44, { w: 500, col: '#cfd4db', a: pop((t - g.a - .35) / .5) * o });
    }
    if (pl.map && t >= pl.map.a && t < pl.map.b) {
      const k = pop((t - pl.map.a) / .5), o = 1 - ease(pl.map.b - .2, pl.map.b, t); shade(620, 0, 0, .8); text(_('Where you shot', '投籃點'), 80, 210, 92, { w: 900, a: k * o }); const n = d.shots.length, mk = d.shots.reduce((x, q) => x + q.m, 0);
      c.globalAlpha = k * o; c.fillStyle = ORG; c.beginPath(); c.arc(98, 281, 17, 0, 7); c.fill(); const l = text(_(`${mk} makes`, `命中 ${mk}`), 132, 298, 46, { w: 500, a: k * o }); c.globalAlpha = k * o; c.strokeStyle = '#cdd5e0'; c.lineWidth = 7; c.beginPath(); const xx = 180 + l; c.moveTo(xx, 267); c.lineTo(xx + 28, 295); c.moveTo(xx + 28, 267); c.lineTo(xx, 295); c.stroke(); text(_(`${n - mk} misses`, `沒進 ${n - mk}`), xx + 48, 298, 46, { w: 500, a: k * o });
      if (d.best) { const q = pop((t - pl.map.a - .7) / .5); shade(1380, H, 0, .85); text(_('Best spot', '手感最好'), 80, 1600, 46, { w: 500, col: '#cfd4db', a: q * o }); text(d.best.name, 80, 1690, 84, { w: 900, a: q * o, max: 560 }); text(`${Math.round(d.best.m / d.best.n * 100)}%`, 1000, 1690, 190, { w: 800, it: true, num: true, al: 'right', col: ORG, a: q * o }); text(`${d.best.m}/${d.best.n}`, 1000, 1755, 46, { w: 500, num: true, al: 'right', col: '#cfd4db', a: q * o }); }
    }
    if (t >= pl.end.a) {
      const s = t - pl.end.a, k = pop(s / .5), q = pop((s - .35) / .7), pc = Math.round(d.m / d.n * 100); shade(900, 1330, 0, .92); c.fillStyle = 'rgba(5,6,8,.92)'; c.fillRect(0, 1330, W, H - 1330);
      const nw = text(String(Math.round(pc * q)), 70, 1530, 400, { w: 800, it: true, num: true, a: k }); text('%', 70 + nw + 8, 1530, 190, { w: 800, it: true, num: true, col: ORG, a: k }); text(_('Accuracy', '命中率'), 1000, 1420, 46, { w: 500, col: '#cfd4db', al: 'right', a: k }); text(`${d.m}/${d.n}`, 1000, 1530, 110, { w: 800, it: true, num: true, al: 'right', a: k });
      const cols = d.split.filter(r => r[2]), w = 940 / Math.max(1, cols.length); c.globalAlpha = q; c.fillStyle = '#343a43'; c.fillRect(70, 1590, 940, 3); cols.forEach(([n, mk, a], i) => { text(`${Math.round(mk / a * 100)}%`, 70 + i * w, 1690, 78, { w: 600, num: true, a: q }); text(`${n} ${mk}/${a}`, 70 + i * w, 1742, 34, { w: 500, col: '#aeb5bf', a: q, max: w - 20 }); });
      text(d.jersey === '' ? d.date : d.name, 70, 1845, 44, { w: 700, a: q, max: 520 }); text('hothand', 1008, 1848, 62, { w: 800, it: true, num: true, al: 'right', a: q });
    }
    // 開頭淡入、切換時閃一下
    const cuts = pl.cut.slice(1).map(s => s[0][0]); let fl = 0; for (const x of cuts) if (t >= x) fl = Math.max(fl, 1 - (t - x) / .22); if (fl > 0) { c.globalAlpha = fl * .8; c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); } const bk = 1 - ease(0, .5, t); if (bk > 0) { c.globalAlpha = bk; c.fillStyle = '#000'; c.fillRect(0, 0, W, H); } c.globalAlpha = 1;
  }

  // ───────── 聲音：全部用算的，不用音檔 ─────────
  async function score(pl) {
    const rate = 44100, A = new OfflineAudioContext(2, Math.ceil((pl.dur + .1) * rate), rate), out = A.createDynamicsCompressor(), nz = A.createBuffer(1, rate * 2, rate), nd = nz.getChannelData(0); out.connect(A.destination); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const env = (t, pk, at, dc) => { const g = A.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(pk, t + at); g.gain.exponentialRampToValueAtTime(.0001, t + at + dc); g.connect(out); return g; };
    const tone = (t, f0, f1, pk, dc, type = 'sine') => { const o = A.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dc * .5); o.connect(env(t, pk, .006, dc)); o.start(t); o.stop(t + dc + .1); };
    const air = (t, f0, f1, q, pk, at, dc, type = 'bandpass') => { const s = A.createBufferSource(), b = A.createBiquadFilter(); s.buffer = nz; s.loop = true; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + at + dc); s.connect(b).connect(env(t, pk, at, dc)); s.start(t, t % 1.3); s.stop(t + at + dc + .1); };
    for (const [t, k] of pl.hits) { if (k === 'boom') { tone(t, 95, 30, .95, 1.5); air(t, 900, 90, .6, .35, .01, .7, 'lowpass'); } if (k === 'hit') { tone(t, 150, 48, .55, .3); air(Math.max(0, t - .16), 500, 3800, 1, .16, .15, .16); } if (k === 'rise') air(t, 250, 3200, 1.2, .22, 1.1, .12); if (k === 'swish') { air(t, 5200, 1700, .8, .55, .035, .3); tone(t + .02, 120, 40, .6, .6); } }
    const beat = 60 / 92; for (let t = .55; t < pl.dur - .8; t += beat) { tone(t, 72, 36, .3, .24); if (t > 2.3) air(t + beat / 2, 7500, 7000, .8, .045, .004, .05, 'highpass'); }
    for (const f of [55, 82.4, 110.3]) { const o = A.createOscillator(), g = A.createGain(), b = A.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f; b.type = 'lowpass'; b.frequency.setValueAtTime(120, 0); b.frequency.linearRampToValueAtTime(420, pl.tR); b.frequency.linearRampToValueAtTime(180, pl.dur); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(.05, 1); g.gain.setValueAtTime(.05, pl.dur - 1.1); g.gain.linearRampToValueAtTime(0, pl.dur); o.connect(b).connect(g).connect(out); o.start(); }
    return A.startRendering();
  }

  async function open(d) {
    await load(); const words = d.name + d.title + d.date + (d.best?.name || '') + d.split.map(q => q[0]).join('') + '投籃點命中沒進手感最好率時間手肘屈膝起跳最高入射角落地位移公分尺秒出';
    if (document.fonts) await Promise.race([Promise.allSettled([...[500, 700, 900].map(w => `${w} 50px "Noto Sans TC"`), '600 50px "Barlow"', 'italic 800 50px "Barlow"'].map(f => document.fonts.load(f, words + 'HOTHANDhothand0123456789%/.°'))), new Promise(r => setTimeout(r, 3000))]);
    const st = stage(d), film = { d, st }; film.pl = plan(d, st); film.dur = film.pl.dur; return film;
  }

  const FPS = 30;
  async function make(film, { on = () => {}, stop = () => false } = {}) {
    const lib = await Film.load(), cv = document.createElement('canvas'), bitrate = 9e6; cv.width = W; cv.height = H; film.st.resize(W, H);
    const codec = await lib.getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width: W, height: H, bitrate }); if (!codec) throw new Error('encode'); const mp4 = codec === 'avc', target = new lib.BufferTarget(), out = new lib.Output({ format: mp4 ? new lib.Mp4OutputFormat({ fastStart: 'in-memory' }) : new lib.WebMOutputFormat(), target }), src = new lib.CanvasSource(cv, { codec, bitrate, keyFrameInterval: 2 }), c = cv.getContext('2d', { alpha: false });
    out.addVideoTrack(src, { frameRate: FPS }); let snd = null; try { const a = await lib.getFirstEncodableAudioCodec(mp4 ? ['aac'] : ['opus'], { numberOfChannels: 2, sampleRate: 44100, bitrate: 128000 }); if (a) { snd = new lib.AudioBufferSource({ codec: a, bitrate: 128000 }); out.addAudioTrack(snd); } } catch (e) { console.warn('audio', e); snd = null; }
    try {
      await out.start(); if (snd) { await snd.add(film.score ||= await score(film.pl)); snd.close(); } const n = Math.round(film.dur * FPS);
      for (let i = 0; i < n; i++) { if (stop()) throw new Error('stop'); (film.show || show)(film, i / FPS, c); await src.add(i / FPS, 1 / FPS); on((i + 1) / n); if (i % 3 === 0) await new Promise(r => setTimeout(r)); }
      src.close(); await out.finalize(); return new Blob([target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' });
    } catch (e) { if (/pending|started/.test(out.state)) await out.cancel().catch(() => {}); throw e; }
  }

  const ok = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };
  return { ok, load, open, show, score, make, W, H, parts: { curve, makePlayer, motion, kit, makeHoop, makeGym, ballSkin, tex, M, clamp, mix, ease, pop, G, RIM, BALL, ORG, rad, SANS, BIG } };
})();
