// 進球特效：在籃框上畫火焰或閃電。只看「進球後幾秒」和編號，同一格重畫會一模一樣
const Fx = (() => {
  const LIFE = 1.25, rnd = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }, clamp = v => Math.max(0, Math.min(1, v));
  let dots = {}; const dot = rgb => dots[rgb] ||= (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(.35, `rgba(${rgb},.55)`); g.addColorStop(1, `rgba(${rgb},0)`); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return c; })();
  const puff = (c, rgb, x, y, w, h, a) => { if (a <= .01 || w <= 0) return; c.globalAlpha = Math.min(1, a); c.drawImage(dot(rgb), x - w, y - h, w * 2, h * 2); };

  // r 是籃框寬度（像素）
  function fire(c, x, y, r, a, seed) {
    const flash = clamp(1 - a / .22); puff(c, '255,120,20', x, y, r * 3.4, r * 2.6, clamp(1 - a / 1.1) * .5);
    for (let pass = 0; pass < 2; pass++) { // 先鋪一層底色，亮的場地也看得到；再疊亮的火心
      c.globalCompositeOperation = pass ? 'lighter' : 'source-over';
      for (let i = 0; i < 110; i++) {
        const k = seed * 131 + i, b = rnd(k) * .62 - .02, p = (a - b) / (.3 + .38 * rnd(k + .3)); if (p <= 0 || p >= 1) continue;
        const u = rnd(k + .1) * 2 - 1, core = 1 - Math.abs(u), up = r * (.5 + (1.1 + 1.9 * rnd(k + .2)) * (.45 + .55 * core)) * p ** .8, px = x + u * r * .56 * (1 - .45 * p) + Math.sin(p * 7 + k) * r * .1 * p, w = r * (.16 + .2 * rnd(k + .4)) * (1 - p) ** .6;
        const col = pass ? p < .28 ? '255,226,140' : p < .55 ? '255,150,40' : '225,60,12' : p < .5 ? '255,110,16' : '200,38,8'; puff(c, col, px, y + r * .08 - up, w * (pass ? .8 : 1.25), w * (pass ? 1.5 : 2), (1 - p) * (pass ? .75 : .5));
      }
    }
    puff(c, '255,240,200', x, y, r * 1.9, r * 1.5, flash * .9);
    for (let i = 0; i < 34; i++) { const k = seed * 57 + i * 3.7, L = .5 + .6 * rnd(k), p = a / L; if (p >= 1) continue; const an = -Math.PI * rnd(k + 1), v = r * (1.6 + 3 * rnd(k + 2)), w = r * .035 * (1.3 - p); puff(c, '255,190,90', x + Math.cos(an) * v * a, y + Math.sin(an) * v * a + r * 2.1 * a * a, w * 2, w * 2, 1 - p); }
    c.globalCompositeOperation = 'source-over';
  }

  // 中點位移做出來的折線
  function jag(ax, ay, bx, by, amp, seed) { let p = [[ax, ay], [bx, by]]; for (let l = 0; l < 6; l++, amp *= .54) { const o = [p[0]]; for (let i = 1; i < p.length; i++) { const [q, s] = [p[i - 1], p[i]], n = (rnd(seed + l * 17 + i * 1.3) - .5) * 2 * amp, d = Math.hypot(s[0] - q[0], s[1] - q[1]) || 1; o.push([(q[0] + s[0]) / 2 - (s[1] - q[1]) / d * n, (q[1] + s[1]) / 2 + (s[0] - q[0]) / d * n], s); } p = o; } return p; }
  function zap(c, p, w, a) { c.lineCap = c.lineJoin = 'round'; for (const [col, k, o] of [['70,120,255', 7, .16], ['110,170,255', 3.4, .38], ['235,245,255', 1, 1]]) { c.globalAlpha = a * o; c.strokeStyle = `rgb(${col})`; c.lineWidth = Math.max(1, w * k); c.beginPath(); p.forEach((q, i) => i ? c.lineTo(...q) : c.moveTo(...q)); c.stroke(); } }
  function bolt(c, x, y, r, a, seed, [x0, y0, W, H]) {
    const on = a < .2 ? 1 : a > .26 && a < .36 ? .75 : a > .44 && a < .5 ? .5 : 0, k = seed * 91 + Math.floor(a / .067) * 13; c.globalCompositeOperation = 'lighter';
    if (a < .3) { c.globalAlpha = .34 * (1 - a / .3) ** 2; c.fillStyle = '#9fc0ff'; c.fillRect(x0, y0, W, H); }
    if (on) {
      const top = Math.min(y0, y - r * 2), m = jag(x + (rnd(seed) - .5) * r * 3, top, x, y, (y - top) * .13, k); zap(c, m, r * .045, on);
      for (let i = 0; i < 4; i++) { const s = m[Math.floor(m.length * (.2 + .6 * rnd(k + i)))], d = rnd(k + i * 2.1) > .5 ? 1 : -1, l = (y - top) * (.14 + .16 * rnd(k + i * 3.3)); zap(c, jag(...s, s[0] + d * l * .8, s[1] + l, l * .16, k + i * 7), r * .02, on * .75); }
    }
    if (a < .75) for (let i = 0; i < 6; i++) { const q = k * 1.7 + i * 5, an = rnd(q) * 6.283, l = r * (.6 + .9 * rnd(q + 1)), f = clamp(1 - a / .75); if (rnd(q + 2) < f) zap(c, jag(x + Math.cos(an) * r * .5, y + Math.sin(an) * r * .12, x + Math.cos(an) * (r * .5 + l), y + Math.sin(an) * l * .8, l * .2, q), r * .018, f); }
    const g = clamp(1 - a / .7); puff(c, '90,150,255', x, y, r * 2.6, r * 2, g * .6); puff(c, '235,245,255', x, y, r * 1.1, r * .8, g * g);
    for (let i = 0; i < 40; i++) { const q = seed * 37 + i * 2.9, L = .45 + .6 * rnd(q), p = a / L; if (p >= 1) continue; const an = rnd(q + 1) * 6.283, v = r * (1.2 + 3.2 * rnd(q + 2)), w = r * .03 * (1.3 - p); puff(c, '170,205,255', x + Math.cos(an) * v * a, y + Math.sin(an) * v * a * .8 + r * 2.4 * a * a, w * 2, w * 2, 1 - p); }
    c.globalCompositeOperation = 'source-over';
  }
  // box：畫面範圍 [x, y, 寬, 高]
  return { LIFE, draw(kind, c, x, y, r, a, seed, box) { if (a < 0 || a > LIFE) return; c.save(); c.beginPath(); c.rect(...box); c.clip(); (kind === 'bolt' ? bolt : fire)(c, x, y, r, a, seed + 1, box); c.restore(); } };
})();
