// 示範畫面：用簡單的 3D 物理畫出「從中線看籃框」的投籃，餵給同一套偵測。
class DemoGym {
  constructor(w, h, { seed = 7, spots, cam = {}, noise = 0, spread = 1, wall = '#59646f', ballColor = '#d9682a', shirt = '#f4f4f0', lines = true, plays } = {}) {
    Object.assign(this, { w, h, noise, spread, wall, ballColor, shirt, lines, plays });
    this.cv = document.createElement('canvas'); this.cv.width = w; this.cv.height = h;
    this.c = this.cv.getContext('2d', { willReadFrequently: true });
    this.cam = { x: 0, y: 12.425, z: 1.5, pitch: .045, yaw: 0, f: w * .78, ...cam };
    this.s = seed; this.t = 0; this.i = -1; this.log = [];
    this.spots = spots || [[0, 4.3], [-3.2, 3.6], [2.6, 1.2], [0, 7.3], [5.2, 5.1], [-4.6, .8], [-5.4, 5.0], [1.8, 4.0], [-1, 1.7], [4.4, 1.4]];
    this.pos = plays ? [8.5, 9] : this.spots[0].slice(); // 各種動作的示範從畫面外走進來
    this.bg = this.scene(); this.next();
  }
  rnd() { this.s = (this.s * 16807) % 2147483647; return this.s / 2147483647; }
  gau() { return Math.sqrt(-2 * Math.log(this.rnd() + 1e-9)) * Math.cos(6.283 * this.rnd()); }
  // x 右、y 離籃框往中線、z 高
  P(x, y, z) {
    const k = this.cam, X0 = x - k.x, Z0 = k.y - y, X = X0 * Math.cos(k.yaw) - Z0 * Math.sin(k.yaw), Z = X0 * Math.sin(k.yaw) + Z0 * Math.cos(k.yaw), E = z - k.z, c = Math.cos(k.pitch), s = Math.sin(k.pitch);
    const d = Math.max(.05, Z * c + E * s);
    return [this.w / 2 + k.f * X / d, this.h / 2 - k.f * (E * c - Z * s) / d, k.f / d];
  }
  line(c, pts, close) { // 長線切小段，跳過鏡頭後面的點
    const a = [], n = pts.length; for (let i = 0; i < n - (close ? 0 : 1); i++) { const p = pts[i], q = pts[(i + 1) % n], m = Math.max(1, Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / .4)); for (let j = 0; j < m; j++) a.push(p.map((v, k) => v + (q[k] - v) * j / m)); } if (!close) a.push(pts[n - 1]);
    c.beginPath(); let on = false; for (const p of a) { const q = this.P(...p); if (q[2] > this.cam.f / .4) { on = false; continue; } on ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); on = true; } close && c.closePath();
  }
  scene() {
    const cv = document.createElement('canvas'); cv.width = this.w; cv.height = this.h; const c = cv.getContext('2d');
    c.fillStyle = this.wall; c.fillRect(0, 0, this.w, this.h);
    if (!this.cam.yaw) for (let x = -14; x < 14; x += 2) { this.line(c, [[x, -4, 1.9], [x + 1.94, -4, 1.9], [x + 1.94, -4, 0], [x, -4, 0]], 1); c.fillStyle = '#35506e'; c.fill(); }
    const k = this.cam, hz = this.P(k.x + 16.4 * Math.sin(k.yaw), k.y - 16.4 * Math.cos(k.yaw), 0)[1]; c.fillStyle = '#c99a62'; c.fillRect(0, hz, this.w, this.h - hz);
    c.lineWidth = Math.max(1.5, this.w / 420); c.strokeStyle = this.lines ? '#fff' : '#c99a62';
    this.line(c, [[-2.45, -1.575, 0], [2.45, -1.575, 0], [2.45, 4.225, 0], [-2.45, 4.225, 0]], 1); if (this.lines) { c.fillStyle = '#a8512f'; c.fill(); } c.stroke();
    this.line(c, [[-7.5, 10.5, 0], [-7.5, -1.575, 0], [7.5, -1.575, 0], [7.5, 10.5, 0]]); c.stroke();
    const arc = [[-6.6, -1.575, 0]]; for (let a = -77.9; a <= 78; a += 3) arc.push([6.75 * Math.sin(a * Math.PI / 180), 6.75 * Math.cos(a * Math.PI / 180), 0]); arc.push([6.6, -1.575, 0]);
    this.line(c, arc); c.stroke();
    this.line(c, [[-.08, -2.6, 0], [.08, -2.6, 0], [.08, -2.6, 3.3], [-.08, -2.6, 3.3]], 1); c.fillStyle = '#23272d'; c.fill();
    this.line(c, [[-.9, -.38, 2.9], [.9, -.38, 2.9], [.9, -.38, 3.95], [-.9, -.38, 3.95]], 1); c.fillStyle = '#eef1f3'; c.fill(); c.strokeStyle = '#23272d'; c.stroke();
    this.line(c, [[-.3, -.38, 3.1], [.3, -.38, 3.1], [.3, -.38, 3.55], [-.3, -.38, 3.55]], 1); c.strokeStyle = '#c8331d'; c.stroke();
    return cv;
  }
  next() {
    if (this.plays) return this.play();
    this.i++; this.from = this.pos.slice(); this.to = this.spots[this.i % this.spots.length]; this.t0 = this.t; this.phase = 'walk'; this.ball = null; this.made = null;
    this.walk = Math.max(.8, Math.hypot(this.to[0] - this.from[0], this.to[1] - this.from[1]) / 4.2);
  }
  // 各種動作：k 是 set 定點、pull 急停、move 行進間、layup 上籃、float 拋投；n 是運球次數，hand 1 右手、-1 左手
  play() {
    this.i++; const q = this.q = { n: 0, hand: 1, k: 'set', ...this.plays[this.i % this.plays.length] }; this.from = this.pos.slice(); this.to = q.from || q.to; this.t0 = this.t; this.phase = 'walk'; this.ball = null; this.made = null; this.one = 0; this.hold = null;
    this.walk = Math.max(.8, Math.hypot(this.to[0] - this.from[0], this.to[1] - this.from[1]) / 4.2);
  }
  go(phase) { this.phase = phase; this.t0 = this.t; }
  // 運球和收球；時間到了就出手
  act(u) {
    const q = this.q, P = .5, A = q.from || q.to, D = Math.hypot(q.to[0] - A[0], q.to[1] - A[1]), T = q.n * P + .25, late = { set: 1.1, pull: .75, move: .55, layup: .5, float: .5 }[q.k], run = q.k === 'set' || q.k === 'pull' ? T : T + late;
    const k = Math.min(1, u / run), e = q.k === 'pull' || q.k === 'set' ? 1 - (1 - k) ** 1.4 : k; this.pos = [0, 1].map(j => A[j] + (q.to[j] - A[j]) * (D ? e : 1)); this.legs = k < 1 && D > .3;
    if (u < q.n * P) { // 手把球壓下去，落地後彈回手上
      const f = (u % P) / P, z = f < .45 ? .95 - .83 * (f / .45) ** 1.35 : .95 - .83 * (1 - (f - .45) / .55) ** 1.7; this.hold = [this.pos[0] + q.hand * .42, this.pos[1] - .12, z]; return;
    }
    const v = Math.max(0, u - T), w = Math.min(1, v / late); this.arm = q.k === 'set' || q.k === 'pull' ? Math.min(1, Math.max(0, w * late - (late - .75)) / .45) : Math.max(0, w * 1.4 - .4); this.one = q.k === 'layup' || q.k === 'float' ? q.hand : 0;
    this.jump = Math.sin(Math.min(1, Math.max(0, v - late + .3) / .3) * 1.57) * (q.k === 'layup' ? .42 : .28); this.hold = [this.pos[0] + this.one * .2, this.pos[1] - .15, 1.05 + this.arm * 1.2 + this.jump];
    if (v < late) return;
    this.release(); if (this.one) { const b = this.ball, p = b.p = [this.pos[0] + this.one * .2, this.pos[1] - .25, q.k === 'layup' ? 2.65 : 2.5], top = q.k === 'layup' ? 3.5 : 4.4, vz = Math.sqrt(19.62 * (top - p[2])), S = vz / 9.81 + Math.sqrt((top - 3.05) / 4.905), g = this.spread * .06; b.v = [(this.gau() * g - p[0]) / S, (this.gau() * g - p[1]) / S, vz]; }
    this.log.push({ t: this.t, spot: this.pos.slice(), k: q.k, n: q.n, hand: q.hand }); this.cur = this.log.at(-1); this.hold = null;
  }
  release() {
    const p = [this.pos[0], this.pos[1] - .25, 2.35], d = Math.hypot(p[0], p[1]);
    const u = [-p[0] / d, -p[1] / d], len = this.gau() * .13 * this.spread * (1 + d / 9), side = this.gau() * .1 * this.spread * (1 + d / 9);
    const T = [u[0] * len - u[1] * side, u[1] * len + u[0] * side, 3.05], dx = T[0] - p[0], dy = T[1] - p[1], L = Math.hypot(dx, dy);
    const a = (50 + this.rnd() * 6 + Math.max(0, 4 - d) * 3) * Math.PI / 180;
    const v = Math.sqrt(9.81 * L * L / (2 * Math.cos(a) ** 2 * (L * Math.tan(a) - .7)));
    this.ball = { p, v: [v * Math.cos(a) * dx / L, v * Math.cos(a) * dy / L, v * Math.sin(a)] };
    this.phase = 'fly'; this.t0 = this.t; this.made = false; this.shake = 0;
  }
  physics(dt) {
    const b = this.ball, r = .12, N = 12;
    for (let i = 0; i < N; i++) {
      const h = dt / N, z0 = b.p[2]; b.v[2] -= 9.81 * h;
      for (let k = 0; k < 3; k++) b.p[k] += b.v[k] * h;
      const hit = (n, e) => { const vn = b.v[0] * n[0] + b.v[1] * n[1] + b.v[2] * n[2]; if (vn < 0) for (let k = 0; k < 3; k++) b.v[k] -= (1 + e) * vn * n[k]; };
      if (b.p[1] < -.38 + r && b.p[1] > -.6 && Math.abs(b.p[0]) < .9 && b.p[2] > 2.9 && b.p[2] < 3.95) { b.p[1] = -.38 + r; hit([0, 1, 0], .6); }
      const q = Math.hypot(b.p[0], b.p[1]) || 1e-6, c = [b.p[0] / q * .225, b.p[1] / q * .225, 3.05], e = [b.p[0] - c[0], b.p[1] - c[1], b.p[2] - 3.05], m = Math.hypot(...e);
      if (m < r) { const n = e.map(x => x / m); for (let k = 0; k < 3; k++) b.p[k] = c[k] + n[k] * r; hit(n, .5); }
      if (z0 >= 3.05 && b.p[2] < 3.05 && q < .225) { this.made = true; this.shake = 1; }
      if (this.made && b.p[2] < 3.05 && b.p[2] > 2.6 && q < .26) { b.v[0] *= 1 - 9 * h; b.v[1] *= 1 - 9 * h; b.v[2] += (-2.6 - b.v[2]) * 9 * h; }
      if (b.p[2] < r) { b.p[2] = r; hit([0, 0, 1], .65); b.v[0] *= .9; b.v[1] *= .9; }
      if (b.p[1] < -3.8) hit([0, 1, 0], .4);
    }
  }
  step(dt) {
    this.t += dt; const u = this.t - this.t0;
    this.jump = 0; this.arm = 0;
    if (this.phase === 'walk') {
      const k = Math.min(1, u / this.walk); this.pos = [0, 1].map(j => this.from[j] + (this.to[j] - this.from[j]) * k);
      if (k === 1) this.go(this.plays ? 'act' : 'aim');
    } else if (this.phase === 'act') {
      this.act(u);
    } else if (this.phase === 'aim') {
      this.arm = Math.min(1, u / .6); this.jump = u > .6 ? Math.sin(Math.min(1, (u - .6) / .3) * 1.57) * .28 : 0;
      if (u > .9) { this.release(); this.log.push({ t: this.t, spot: this.to.slice(), gym: this }); this.cur = this.log[this.log.length - 1]; const v = this.ball.v, pk = 2.35 + v[2] ** 2 / 19.62; this.cur.peak = pk; this.cur.arc = Math.atan2(Math.sqrt(19.62 * (pk - 3.05)), Math.hypot(v[0], v[1])) * 180 / Math.PI; }
    } else {
      this.arm = Math.max(0, 1 - Math.max(0, u - .4) * 2); this.jump = Math.max(0, .28 * (1 - (u / .28) ** 2)) * (u < .28);
      this.physics(dt); this.shake *= .93; this.cur.made = this.made;
      if (u > 3) this.next();
    }
    this.draw();
  }
  player(c) {
    const [x, y] = this.pos, j = this.jump, w = this.phase === 'walk' || this.phase === 'act' && this.legs ? Math.sin(this.t * 11) * .22 : 0;
    const [gx, gy, k] = this.P(x, y, 0); c.fillStyle = 'rgba(60,35,15,.18)'; c.beginPath(); c.ellipse(gx, gy, .34 * k, .07 * k, 0, 0, 7); c.fill();
    c.lineCap = 'round'; c.lineJoin = 'round';
    const L = (a, b, wd, col) => { const cs = Math.cos(this.cam.yaw), sn = Math.sin(this.cam.yaw), p = this.P(x + a[0] * cs, y + a[0] * sn, a[1] + j), q = this.P(x + b[0] * cs, y + b[0] * sn, b[1] + j); c.strokeStyle = col; c.lineWidth = wd * k; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke(); };
    L([-.1, .85], [-.14 - w, .08], .15, '#6b4630'); L([.1, .85], [.14 + w, .08], .15, '#6b4630');
    L([-.14 - w, .05], [-.16 - w, .05], .13, '#fff'); L([.14 + w, .05], [.16 + w, .05], .13, '#fff');
    L([-.1, .9], [-.13, .62], .22, '#2c2c34'); L([.1, .9], [.13, .62], .22, '#2c2c34');
    L([0, 1.35], [0, 1.0], .42, this.shirt);
    const a = this.one > 0 ? 0 : this.arm, b = this.one < 0 ? 0 : this.arm; L([-.22, 1.42], [-.3 + a * .18, .95 + a * 1.1], .1, '#6b4630'); L([.22, 1.42], [.3 - b * .16, .95 + b * 1.15], .1, '#6b4630');
    const h = this.P(x, y, 1.68 + j); c.fillStyle = '#5b3a27'; c.beginPath(); c.arc(h[0], h[1], .13 * k, 0, 7); c.fill();
  }
  drawBall(c, p) {
    const [x, y, k] = this.P(...p), r = .12 * k; c.fillStyle = this.ballColor; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    c.strokeStyle = '#5a2a12'; c.lineWidth = r * .12; c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y + r); c.stroke();
  }
  hoop(c, front) {
    const k = this.P(0, 0, 3.05)[2]; c.strokeStyle = '#e2521d'; c.lineWidth = .035 * k + .6; c.beginPath();
    for (let a = 0; a <= 180; a += 12) { const r = a * Math.PI / 180, v = r * (front ? 1 : -1) + this.cam.yaw, q = this.P(.225 * Math.cos(v), .225 * Math.sin(v), 3.05); a ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); } c.stroke();
    if (!front) return;
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = Math.max(.7, .012 * k); const s = Math.sin(this.t * 25) * .07 * (this.shake || 0);
    for (let i = -3; i <= 3; i++) for (const d of [-1, 1]) { const cs = Math.cos(this.cam.yaw), sn = Math.sin(this.cam.yaw), n = (v, z) => this.P(v * cs - .1 * sn, v * sn + .1 * cs, z), p = n(i * .072, 3.05), q = n((i + d * .8) * .045 + s, 2.6 + Math.abs(s)); c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke(); }
  }
  draw() {
    const c = this.c; c.drawImage(this.bg, 0, 0); this.hoop(c, false);
    const b = this.ball, held = !b && (this.phase === 'act' && this.hold || [this.pos[0], this.pos[1] - .15, 1.05 + (this.arm || 0) * 1.2 + (this.jump || 0)]);
    const inFront = b && -b.p[0] * Math.sin(this.cam.yaw) + b.p[1] * Math.cos(this.cam.yaw) > .16; // 球在籃框前面
    if (b && !inFront) this.drawBall(c, b.p);
    this.hoop(c, true);
    if (inFront && b.p[1] < this.pos[1]) this.drawBall(c, b.p);
    if (held) this.drawBall(c, held);
    this.player(c);
    if (b && b.p[1] >= this.pos[1]) this.drawBall(c, b.p);
    if (this.noise) {
      this.grain ||= Float32Array.from({ length: 65536 }, () => (Math.random() - .5) * 2 * this.noise);
      const im = c.getImageData(0, 0, this.w, this.h), d = im.data; let q = Math.random() * 65536 | 0;
      for (let i = 0; i < d.length; i += 4) { const n = this.grain[q = (q + 1) & 65535]; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
      c.putImageData(im, 0, 0);
    }
  }
  // 示範不需要使用者校正
  calib() {
    const cs = .225 * Math.cos(this.cam.yaw), sn = .225 * Math.sin(this.cam.yaw), r = [this.P(-cs, -sn, 3.05), this.P(cs, sn, 3.05)], l = [[-2.45, -1.575], [2.45, -1.575], [2.45, 4.225], [-2.45, 4.225]].map(p => this.P(...p, 0));
    const n = p => [p[0] / this.w, p[1] / this.h]; return { rim: r.map(n), lane: l.map(n) };
  }
}
