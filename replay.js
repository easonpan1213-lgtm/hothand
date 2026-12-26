// 3D 回放：把整場的球路放進一座 3D 球場，可以轉視角、暫停、從籃框往外看，也可以挑一球看子彈時間。
// 位置、最高點、入射角都用量到的數據；出手高度照模型人，球離開籃框後怎麼彈是用物理算的示意。沒量到位置的球不畫
const Replay = (() => {
  const { curve, clamp, mix, ease, pop, G, RIM, BALL, ORG, rad, SANS, BIG } = Finale.parts, P = Finale.parts, SEG = 56, DROP = .16, EYE = [0, 4.1, 1.5]; // EYE：從籃框看出去的鏡頭，在籃框後上方；籃板會擋住，這個視角先拿掉
  let T = null; const V = (x, y, z) => new T.Vector3(x, y, z);

  // ───────── 一球的球路。場上座標 x 右、y 離籃框；3D 裡籃框在原點，球場往 -z ─────────
  function setup(q, k, d, man, left) {
    let { x, y } = q; if (Math.abs(x) < 1 && y < .5) y = .5; const D0 = Math.hypot(x, y) || 1, s = Math.max(1, 1.2 / D0); x *= s; y *= s; // 模型人不能站在籃框正下方
    const th = Math.atan2(x, y), form = { ...d.form }; for (const n of 'rekjd') if (q[n] != null) form[n] = q[n]; const mo = P.motion({ form }), base = V(-x, 0, -y), up = V(0, 1, 0), o = { q, k, th, mo, base, m: q.m };
    const world = v => V(left ? -v.x : v.x, v.y, v.z).applyAxisAngle(up, th).add(base); o.world = world; o.chest = world(V(0, 1.35, 0));
    const B = o.B = world(man.pose(mo.at(mo.r), mo.lift(mo.r), mo.fwd(mo.r), mo.air(mo.r)).ball), ux = -B.x / Math.hypot(B.x, B.z), uz = -B.z / Math.hypot(B.x, B.z);
    const fly = off => { // 有最高點就照最高點，沒有就照入射角
      const E = V(ux * off[0] - uz * off[1], RIM + .02, uz * off[0] + ux * off[1]), L = Math.hypot(E.x - B.x, E.z - B.z), h = E.y - B.y, H = (q.p ?? 0) - E.y; let t = H > .12 && q.p > B.y + .1 ? (2 * H + 2 * Math.sqrt(H * H + H * h)) / L : Math.tan(clamp(q.a ?? d.form.a ?? 47, 32, 68) * rad); t = Math.max(t, (B.y - E.y) / L + .15);
      const c = (h + t * L) / L ** 2, v = Math.sqrt(G / (2 * c)); return { E, L, t, c, v, time: L / v, apex: clamp(1 - t / (2 * c) / L, .05, .9), at: a => { const r = L * (1 - a); return V(mix(B.x, E.x, a), E.y + t * r - c * r * r, mix(B.z, E.z, a)); } };
    };
    let f = fly([0, 0]), hit = null;
    if (!q.m && q.i) { // 知道偏哪邊：往那個方向找一個真的會彈出來的落點
      const a = [0, -1, 1][q.i % 3], b = [0, -1, 1][Math.floor(q.i / 3)], n = Math.hypot(a, b) || 1;
      for (let r = .2; r < .4 && !hit; r += .02) { const g = fly([a / n * r, b / n * r]), u = Math.max(.5, 1 - .16 / g.time), p = g.at(u), h = g.L / g.time, dx = (g.E.x - B.x) / g.L, dz = (g.E.z - B.z) / g.L, vy = G * g.time * (1 - u) - g.t * g.v, z = Miss.bounce([-p.x, -p.z, p.y], [-dx * h, -dz * h, vy], [0, 0, 0], .52, 400); if (z && z.first < 90) hit = { g, u, z, t: u * g.time + z.first / 240 }; }
      if (hit) f = hit.g;
    }
    Object.assign(o, { f, time: hit ? hit.t : f.time, apexT: f.apex * f.time, far: Math.hypot(q.x, q.y) });
    o.end = q.m ? f.time + 1.1 : hit ? hit.t + 1.05 : f.time - .02; // 看不出偏哪邊的，球到籃框就淡掉
    o.at = s => { // 出手後 s 秒的位置
      if (hit && s > hit.u * f.time) { const i = Math.min(399, (s - hit.u * f.time) * 240), a = Math.floor(i), b = Math.min(399, a + 1), w = i - a, z = hit.z.out, g = n => mix(z[a * 3 + n], z[b * 3 + n], w); return V(-g(0), Math.max(BALL, g(2)), -g(1)); }
      if (s <= f.time || !q.m) return f.at(clamp(s / f.time, 0, 1)); const w = s - f.time; return V(0, Math.max(BALL, RIM - 2.1 * w - G / 2 * w * w), 0);
    };
    o.size = s => q.m || hit ? 1 - ease(o.end - .25, o.end, s) : 1 - ease(o.end - .12, o.end, s);
    o.tail = q.m ? f.time + DROP : hit ? hit.t + .42 : f.time - .03; return o;
  }

  // ───────── 全部球路做成一個模型，亮多少由每一球的時間決定 ─────────
  const LIT = 'uniform float now,fin,sel,hk,ghost,wm,wx;'; // now 整場時間、fin 最後全亮了幾秒、sel 正在看哪一球、hk 那球的進度
  function paths(shots) {
    const R = 5, n = shots.length, vn = n * (SEG + 1) * R, pos = new Float32Array(vn * 3), a = new Float32Array(vn * 4), b = new Float32Array(vn), ix = new Uint32Array(n * SEG * R * 6); let v = 0, w = 0;
    shots.forEach((o, id) => {
      const p = Array.from({ length: SEG + 1 }, (_, i) => o.at(o.tail * i / SEG)), v0 = v;
      p.forEach((c, i) => { const t = p[Math.min(SEG, i + 1)].clone().sub(p[Math.max(0, i - 1)]).normalize(), s = V(-t.z, 0, t.x); s.lengthSq() < 1e-4 ? s.set(1, 0, 0) : s.normalize(); const u = s.clone().cross(t); for (let j = 0; j < R; j++, v++) { const g = j / R * 6.2832, r = .021; pos.set([0, 1, 2].map(k => c.getComponent(k) + r * (Math.cos(g) * s.getComponent(k) + Math.sin(g) * u.getComponent(k))), v * 3); a.set([i / SEG, id, o.m, o.start], v * 4); b[v] = o.tail; } });
      for (let i = 0; i < SEG; i++) for (let j = 0; j < R; j++) { const A = v0 + i * R + j, B = v0 + i * R + (j + 1) % R; ix.set([A, A + R, B, B, A + R, B + R], w); w += 6; }
    });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('a', new T.BufferAttribute(a, 4)); g.setAttribute('b', new T.BufferAttribute(b, 1)); g.setIndex(new T.BufferAttribute(ix, 1)); return g;
  }
  const pathMat = uni => new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: uni, vertexShader: 'attribute vec4 a;attribute float b;varying vec4 q;varying float d,z;void main(){q=a;d=b;vec4 p=modelViewMatrix*vec4(position,1.);z=-p.z;gl_Position=projectionMatrix*p;}', fragmentShader: `${LIT}varying vec4 q;varying float d,z;void main(){float u=q.x,m=step(.5,q.z),l=0.,nr=mix(.12,1.,smoothstep(1.6,6.5,z));
    if(abs(q.y-sel)<.5){if(u<hk)l=(.4+.6*smoothstep(hk-.35,hk,u))*1.5;}
    else{float h=(now-q.w)/d;if(h>u)l=mix(.12,.3,m)*mix(wx,wm,m)+(h<1.?smoothstep(h-.35,h,u):.9*exp(-(h-1.)*4.))*mix(.5,1.2,m);l=max(l,ghost*mix(.45,1.,m)*mix(wx,wm,m))*nr;}
    float f=fin/1.3;if(fin>0.&&u<f)l=max(l,mix(.24,.62,m)*mix(wx,wm,m)+(f-u<.5?1.:0.)*(.5-(f-u))*mix(.5,3.,m)*mix(wx,wm,m)+mix(.0,.35,m)*wm*exp(-max(0.,fin-1.3)*2.))*nr;
    if(l<=.002)discard;gl_FragColor=vec4(mix(vec3(.3,.45,.72),vec3(1.9,.52,.13),m)*l,1.);}` });
  // 地板上的投籃點：進是圓點，沒進是叉
  function marks(shots) {
    const p = [], a = [], ix = [], y = .015; const poly = (o, id, pts) => { const v = p.length / 3; for (const [x, z] of pts) { p.push(-o.q.x + x, y, -o.q.y + z); a.push(id, o.m, o.start + o.time); } for (let i = 1; i < pts.length - 1; i++) ix.push(v, v + i + 1, v + i, v, v + i, v + i + 1); };
    shots.forEach((o, id) => { if (o.m) poly(o, id, Array.from({ length: 22 }, (_, i) => [Math.cos(i / 22 * 6.2832) * .17, Math.sin(i / 22 * 6.2832) * .17])); else for (const s of [1, -1]) poly(o, id, [[-.2, -.035], [.2, -.035], [.2, .035], [-.2, .035]].map(([x, z]) => [(x - s * z) * .707, (s * x + z) * .707])); });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('a', new T.Float32BufferAttribute(a, 3)); g.setIndex(new T.BufferAttribute(new Uint32Array(ix), 1)); return g;
  }
  const markMat = uni => new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: uni, vertexShader: 'attribute vec3 a;varying vec3 q;void main(){q=a;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `${LIT}varying vec3 q;void main(){float s=now-q.z,l=step(0.,s)*(1.+2.5*exp(-max(s,0.)*3.));if(fin>0.)l=max(l,1.);l=max(l,ghost*1.2);if(abs(q.x-sel)<.5)l=hk>=.97?1.4:0.;if(l<=.01)discard;gl_FragColor=vec4(mix(vec3(.55,.62,.72),vec3(1.25,.17,.02),q.y)*max(l,.0),min(1.,l));}` });

  // ───────── 場景 ─────────
  function stage(d) {
    const gl = document.createElement('canvas'), R = new T.WebGLRenderer({ canvas: gl, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true }); R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap; R.shadowMap.autoUpdate = false; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
    const sc = new T.Scene(), world = new T.Group(), cam = new T.PerspectiveCamera(30, 1, .05, 90), left = d.hand === 'l'; sc.background = new T.Color('#050608'); sc.fog = new T.Fog('#050608', 18, 50); sc.add(world);
    const man = P.makePlayer(P.kit(d)); world.add(man.root); if (left) man.root.scale.x = -1;
    const gap = clamp(15 / d.all.length, .02, 1), shots = d.shots.map((q, k) => Object.assign(setup(q, k, d, man, left), { start: q.no * gap }));
    const ballG = new T.SphereGeometry(BALL, 32, 22), ballM = P.M('#fff', .62, { map: P.tex(P.ballSkin()) }), balls = Array.from({ length: Math.min(28, shots.length) }, () => { const b = new T.Mesh(ballG, ballM); b.castShadow = true; world.add(b); return b; });
    const { hoop, ring, net, netAt } = P.makeHoop(world, 0), { refl, uni, floor, out, crowd, rt } = P.makeGym({ ...d, hand: 'r' }, sc, world, 0, -5);
    const nm = shots.filter(o => o.m).length, u = { now: { value: -1 }, fin: { value: -1 }, sel: { value: -1 }, hk: { value: 0 }, ghost: { value: 0 }, wm: { value: Math.min(1, Math.sqrt(9 / Math.max(1, nm))) }, wx: { value: Math.min(1, Math.sqrt(14 / Math.max(1, shots.length - nm))) } };
    const lines = new T.Mesh(paths(shots), pathMat(u)), dots = new T.Mesh(marks(shots), markMat(u)); lines.frustumCulled = dots.frustumCulled = false; world.add(lines); sc.add(dots);
    // 子彈時間的空氣波紋：球後面一圈一圈往外散
    const ringG = new T.TorusGeometry(1, .02, 6, 40), rings = Array.from({ length: 12 }, () => { const m = new T.Mesh(ringG, new T.MeshBasicMaterial({ color: '#cfe0ff', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false })); world.add(m); return m; });

    // 燈光：一組跟著投籃的人，一盞照籃框，一盞照全場
    const rig = new T.Group(); sc.add(rig); const spot = (g, c, i, x, y, z, a, tx, ty, tz) => { const l = new T.SpotLight(c, i, 0, a, .7, 1.6); l.position.set(x, y, z); l.target.position.set(tx, ty, tz); g.add(l, l.target); return l; }, h = left ? -1 : 1;
    const key = spot(rig, '#fff1e2', 74, -2.6 * h, 6.2, 4.4, .42, 0, 1, 0), team = [key, spot(rig, '#ff7a3a', 95, -3.4 * h, 4.2, -4.6, .4, 0, 1, 0), spot(rig, '#bcd6ff', 85, 3.6 * h, 4.6, -4.2, .4, 0, 1, 0), spot(rig, '#8fb4ff', 13, -4.2 * h, 1.1, 1.2, .5, 0, 1, 0)], pow = team.map(l => l.intensity);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0004; key.shadow.normalBias = .02; key.shadow.camera.near = 2; key.shadow.camera.far = 16;
    spot(sc, '#fff3e6', 60, 2.5, 8, -5, .5, 0, 3, 0); const wash = spot(sc, '#ffe9d2', 0, 0, 22, -5, .62, 0, 0, -4.9), hemi = new T.HemisphereLight('#9db4d8', '#3a2415', .3); wash.penumbra = .9; sc.add(hemi);

    const comp = new T.EffectComposer(R, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 })), bloom = new T.UnrealBloomPass(new T.Vector2(4, 4), .34, .5, 1); comp.addPass(new T.RenderPass(sc, cam)); comp.addPass(bloom); comp.addPass(new T.OutputPass()); let size = '';
    return {
      gl, cam, man, shots, balls, rings, netAt, u, gap, left,
      resize(w, h) { if (size === w + 'x' + h) return; size = w + 'x' + h; R.setPixelRatio(1); R.setSize(w, h, false); comp.setPixelRatio(1); comp.setSize(w, h); refl.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)); uni.rS.value.set(w, h); },
      draw({ who, lit, t, bare }) { // who：正在投的那一球，沒有就不放模型人；lit：全場燈
        for (const q of hoop.children) if (q !== ring && q !== net) q.visible = !bare; man.root.visible = !!who; if (who) { man.root.position.copy(who.base); man.root.rotation.y = who.th; rig.position.copy(who.base); rig.rotation.y = who.th; }
        team.forEach((l, i) => { l.intensity = who ? pow[i] : 0; }); wash.intensity = 620 * lit; hemi.intensity = .16 + .2 * lit; rt.offset.x = t * .02; const wide = Math.hypot(cam.position.x, cam.position.z + 2) < 14 && cam.position.y < 11; crowd.visible = wide;
        world.scale.y = -1; floor.visible = out.visible = dots.visible = false; world.updateMatrixWorld(true); R.setRenderTarget(refl); R.clear(); R.render(sc, cam); R.setRenderTarget(null);
        world.scale.y = 1; floor.visible = out.visible = dots.visible = true; world.updateMatrixWorld(true); R.shadowMap.needsUpdate = !!who; comp.render();
      },
      free() { sc.traverse(q => { q.geometry?.dispose(); for (const m of [].concat(q.material || [])) { m.map?.dispose(); m.dispose(); } }); refl.dispose(); comp.dispose(); bloom.dispose(); R.dispose(); R.forceContextLoss(); },
    };
  }

  // ───────── 分鏡。鏡頭的格子：時間、看哪裡 xyz、方位、仰角、距離、視角 ─────────
  // 一球的子彈時間：出手瞬間停住繞一圈，最高點再停一次，然後看它落下
  function single(o, t0, left) {
    const { mo, f } = o, h = left ? -1 : 1, s = (o.th < 0 ? -1 : 1), deg = o.th / rad, W = a => a - deg, r = mo.r, A = 4.35, B = A + Math.max(.35, (o.apexT - .05) / .5), C = B + 1.5, D = C + Math.max(.3, (o.time - o.apexT) / .55), E = D + 1.15, near = Math.min(3.9, o.far + 1.1);
    const tm = [[0, -.95], [1.2, 0], [1.55, mo.set], [1.95, r + .012], [A, r + .035], [B, r + o.apexT - .02], [C, r + o.apexT + .03], [D, r + o.time], [E, r + o.end]].map(([a, m]) => [a + t0, m]); for (let i = 1; i < tm.length; i++) tm[i][1] = Math.max(tm[i][1], tm[i - 1][1] + .001);
    const cam = []; const K = (t, v, az, el, dist, fov) => cam.push([t + t0, v.x, v.y, v.z, W(az), el, dist, fov]), hold = o.chest.clone().setY(1.95), top = o.at(o.apexT), rim = V(0, RIM, 0), side = -180 * h + 75 * s; // 籃框側面一定在場內，不會跑到籃板後面
    K(0, o.chest, 52 * h, -3, Math.min(3.6, near), 36); K(1.75, hold, 34 * h, -6, near, 36); K(A - .1, hold.clone().lerp(o.B, .4), -172 * h, 3, near + .25, 38);
    K(mix(A, B, .6), o.at(o.apexT * .6).lerp(o.chest, .35), -180 * h + 12 * s, -3, 4.6, 44); K(B, top.clone().setY(top.y - .1), -180 * h + 28 * s, -5, 2.5, 40); K(C, top.clone().setY(top.y - .1), side - 8 * s, 4, 2.4, 40); { const M = mix(C, D, .5), p = o.at(curve(tm, M + t0)[0] - r); K(M, p.lerp(rim, .25), side - 4 * s, 4, 3.3, 42); } K(D - .1, rim.clone().setY(RIM + .25), side, 7, 2.9, 40); K(E, rim.clone().setY(RIM - .1), side + 6 * s, 12, 3.1, 40);
    return { a: t0, b: t0 + E, kind: 'one', o, tm, cam, freeze: [[t0 + 1.95, t0 + A], [t0 + B - .1, t0 + C]], res: t0 + D, hits: [[t0 + .1, 'rise'], [t0 + 1.95, 'boom'], [t0 + A, 'hit'], [t0 + B, 'hit'], ...(o.m ? [[t0 + D, 'swish']] : [[t0 + D, 'hit']])] };
  }
  function plan(d, st, only) {
    const { shots, gap, left } = st, seg = []; let t = 0; const C = V(0, 2, -4.1);
    if (only != null) { seg.push(single(shots[only], 0, left)); t = seg[0].b + .5; seg[0].b = t; }
    else {
      seg.push(single(shots[d.hero], 0, left)); t = seg[0].b;
      if (shots.length > 1) {
        const last = Math.max(...shots.map(o => o.start + o.time)), a = t, b = a + last + .35, in1 = a + (b - a) * .42, in2 = a + (b - a) * .86, orb = [C.x, C.y, C.z, 180, 30, 13, 66], fly = { kind: 'all', from: a, orb };
        seg.push({ ...fly, a, b: in1, cam: [[a, C.x, C.y, C.z, 142, 17, 11.6, 66], [in1, C.x, C.y, C.z, 176, 27, 12.6, 66]], hits: [[a, 'boom']] });
        // 從籃框往外看：鏡頭在籃框後上方，慢慢轉向正在出手的那一邊
        const keys = [], n = Math.max(2, Math.ceil((in2 - in1) / .7)); for (let i = 0; i <= n; i++) { const tt = mix(in1, in2, i / n), nearBy = shots.filter(o => Math.abs(a + o.start - tt) < 1); let x = 0, z = -1.5, w = 1; for (const o of nearBy) { x += o.base.x / o.far; z += Math.min(-.3, o.base.z / o.far); w++; } const g = clamp(Math.atan2(x, -z), -1, 1); keys.push([tt, 6 * Math.sin(g), 2.1, 1.5 - 6 * Math.cos(g), 76]); }
        seg.push({ ...fly, a: in1, b: in2, eye: EYE, cam: keys, hits: [[in1, 'hit']] }); seg.push({ ...fly, a: in2, b, cam: [[in2, C.x, C.y, C.z, 212, 14, 11, 66], [b, C.x, C.y, C.z, 200, 20, 11.6, 66]], hits: [[in2, 'hit']] }); t = b;
      }
      seg.push({ kind: 'end', from: t, a: t, b: t + 6, orb: [C.x, C.y, C.z, 180, 30, 13, 66], cam: [[t, 0, 2.3, -3.6, shots.length > 1 ? 200 : 215, 20, 11.6, 66], [t + 6, 0, 2, -3.9, 156, 31, 12.8, 66]], hits: [[t, 'boom'], [t + 1.3, 'hit']] }); t += 6;
    }
    // 聲音：整場飛行時，進一球響一次，太密就跳過
    const hits = seg.flatMap(s => s.hits), f = seg.find(s => s.kind === 'all'); if (f) { let l = -1; for (const o of [...shots].sort((a, b) => a.start + a.time - b.start - b.time)) { const at = f.from + o.start + o.time; if (o.m && at - l > .16) { hits.push([at, 'swish']); l = at; } } }
    return { seg, hits: hits.filter(q => q[0] < t - .1).sort((a, b) => a[0] - b[0]), dur: t, tR: t * .7 };
  }

  // ───────── 一格畫面 ─────────
  const from = (tx, ty, tz, az, el, D, fov) => { const a = az * rad, e = el * rad; return { p: V(tx - D * Math.sin(a) * Math.cos(e), Math.max(.14, ty + D * Math.sin(e)), tz + D * Math.cos(a) * Math.cos(e)), l: V(tx, ty, tz), fov, az, el, D }; };
  function director(s, t) { const k = curve(s.cam, t); if (!s.eye) return from(...k); const p = V(...s.eye), l = V(k[0], k[1], k[2]), v = p.clone().sub(l), D = v.length(); return { p, l, fov: k[3], az: Math.atan2(-v.x, v.z) / rad, el: Math.asin(v.y / D) / rad, D }; }
  function camera(film, s, t, ball) {
    const { view, free } = film, base = director(s, t); if (view === 'auto') return base;
    if (view === 'hoop') { const p = V(...EYE), o = s.o, l = o ? ball && ball.clone().sub(p).length() > 1.6 && ball.z < -.6 ? ball.clone().lerp(o.chest, .4) : o.chest.clone() : V(0, 2.1, -4.5); if (o) { l.sub(p).setLength(6).add(p); if (l.z > -2) l.z = -2; } return { p, l, fov: o ? 62 : 80, az: 0, el: 15, D: 6 }; }
    if (view === 'top') { const c = from(0, 0, -5.4, 180, 76, 20.5, 58); return c; }
    const q = s.kind === 'one' ? [base.l.x, base.l.y, base.l.z, 0, 0, Math.max(2.4, base.D), base.fov] : s.orb; return from(q[0], q[1], q[2], free.az, free.el, clamp(q[5] * free.z, 1.2, 24), q[6]);
  }
  const at = (film, t) => film.pl.seg.find(s => t < s.b) || film.pl.seg.at(-1);
  function show(film, t, c) {
    const { d, st, pl } = film, { cam, man, balls, rings, u } = st, s = at(film, t), w = c.canvas.width, h = c.canvas.height; st.resize(w, h);
    for (const b of balls) b.visible = false; for (const r of rings) r.visible = false; let who = null, lit = 0, ball = null, net = 0, by = 9; u.sel.value = -1; u.now.value = -1; u.fin.value = -1; u.ghost.value = 0;
    if (s.kind === 'one') {
      const { o } = s, m = curve(s.tm, t)[0], x = m - o.mo.r, on = x > 0; who = o; const held = man.pose(o.mo.at(m), o.mo.lift(m), o.mo.fwd(m), o.mo.air(m), on ? film.rel[o.k] ||= man.pose(o.mo.at(o.mo.r), o.mo.lift(o.mo.r), o.mo.fwd(o.mo.r), o.mo.air(o.mo.r)).ball.clone() : null); if (on) man.pose(o.mo.at(m), o.mo.lift(m), o.mo.fwd(m), o.mo.air(m), film.rel[o.k]);
      ball = on ? o.at(x) : o.world(held.ball); const b = balls[0], z = on ? o.size(x) : 1; b.visible = z > .01; b.scale.setScalar(Math.max(.01, z)); b.position.copy(ball); b.rotation.set(-(on ? x : 0) * 11, o.th, 0, 'YXZ'); u.sel.value = o.k; u.hk.value = on ? x / o.tail : 0; u.ghost.value = film.only != null ? .11 : 0;
      const w0 = x - o.time; if (o.m && w0 > 0) { net = w0 < .1 ? ease(0, .1, w0) : Math.exp(-(w0 - .1) * 5) * Math.cos((w0 - .1) * 20); by = ball.y; }
      const slow = Math.max(...s.freeze.map(([a, e]) => ease(a - .15, a + .25, t) * (1 - ease(e, e + .5, t)))); if (on && slow > .01) { const past = Math.min(1, x / .25); rings.forEach((r, i) => { const age = i * .035 + (t * .03) % .035, y = x - age - .02; if (y < 0) { // 剛出手，波紋從球往外擴
        if (i > 3) return; const g = ((t * .45 + i / 4) % 1); r.visible = true; r.position.copy(ball); r.scale.setScalar(BALL * 1.1 + g * .5); r.userData.face = true; r.material.opacity = .22 * (1 - g) * slow * (1 - past); return; } r.visible = true; r.position.copy(o.at(y)); r.scale.setScalar(BALL * 1.05 + age * .5); r.userData.face = false; r.lookAt(o.at(y + .02)); r.material.opacity = .3 * slow * (1 - i / rings.length); }); }
    } else {
      const x = t - s.from; lit = s.kind === 'end' ? mix(.5, .36, ease(0, 1, x)) : .5; if (s.kind === 'end') { u.fin.value = Math.max(.001, x); u.now.value = 1e4; } else u.now.value = x;
      if (s.kind === 'all') { let i = 0, l = null; for (const o of st.shots) { const y = x - o.start; if (y < 0 || y > o.end) { if (o.m && y > o.time && (!l || y - o.time < l.y - l.o.time)) l = { o, y }; continue; } if (o.m && y > o.time && (!l || y - o.time < l.y - l.o.time)) l = { o, y }; if (i >= balls.length) continue; const b = balls[i++], z = o.size(y); if (z < .02) continue; b.visible = true; b.scale.setScalar(z); b.position.copy(o.at(y)); b.rotation.set(-y * 11, o.th, 0, 'YXZ'); } if (l) { const w0 = l.y - l.o.time; net = w0 < .1 ? ease(0, .1, w0) : Math.exp(-(w0 - .1) * 5) * Math.cos((w0 - .1) * 20); by = l.o.at(l.y).y; } }
    }
    st.netAt(net, by); const q = camera(film, s, t, ball); let { p, l, fov } = q; if (film.blend) { const k = ease(0, 1, film.blend.k), a = film.blend; p = a.p.clone().lerp(p, k); l = a.l.clone().lerp(l, k); fov = mix(a.fov, fov, k); } film.look = { ...q, p, l, fov };
    // 視角是照 9:16 定的；更瘦的畫面要拉寬，橫的畫面收一點
    const as = w / h, half = Math.tan(fov * rad / 2); cam.aspect = as; cam.fov = 2 * Math.atan(as < .5625 ? half * .5625 / as : half * mix(1, .78, clamp((as - .5625) / 1.2))) / rad; cam.position.copy(p); cam.lookAt(l); for (const r of rings) if (r.visible && r.userData.face) r.lookAt(p); cam.setViewOffset(w, h, 0, film.view === 'auto' || film.view === 'free' ? h * .055 : 0, w, h); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); st.draw({ who, lit, t, bare: film.view === 'hoop' || film.view === 'auto' && !!s.eye });
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.drawImage(st.gl, 0, 0, w, h); overlay(c, film, s, t, w, h);
  }

  // ───────── 字 ─────────
  function overlay(c, film, s, t, w, h) {
    const { d, st, pl } = film, S = Math.min(w / 1080, h / 1250), W = w / S, H = h / S; c.save(); c.scale(S, S);
    const text = (v, x, y, z, { w = 700, col = '#fff', al = 'left', num = false, a = 1, max = 940 } = {}) => { c.globalAlpha = clamp(a); c.textAlign = al; c.fillStyle = col; const F = q => `${num ? 'italic 800' : w} ${q}px ${num ? BIG : SANS}`; c.font = F(z); const l = c.measureText(v).width; if (l > max) c.font = F(z * max / l); c.fillText(v, x, y); c.globalAlpha = 1; return Math.min(l, max); };
    const shade = (y, a) => { const g = c.createLinearGradient(0, y, 0, H); g.addColorStop(0, 'rgba(5,6,8,0)'); g.addColorStop(1, `rgba(5,6,8,${a})`); c.fillStyle = g; c.fillRect(0, y, W, H - y); };
    if (s.kind === 'one') {
      const { o } = s, q = o.q, k = pop((t - s.a - .3) / .5), e = film.only != null ? 1 : 1 - ease(s.b - .2, s.b, t); shade(H - 430, .8 * e); text([_(`Shot ${q.no + 1}`, `第 ${q.no + 1} 球`), q.name].filter(Boolean).join(' · '), 70, H - 262, 46, { w: 500, col: '#d5dae1', a: k * e });
      const done = pop((t - s.res) / .4), first = s.freeze.some(([a, b]) => t > a && t < b + .4) ? 1 : 0; if (done > 0) text(q.m ? _('Make', '命中') : [_('Miss', '沒進'), q.why].filter(Boolean).join(' · '), 70, H - 160, 104, { w: 900, col: q.m ? ORG : '#fff', a: done * e, max: 900 }); else text(_('Bullet time', '子彈時間'), 70, H - 160, 104, { w: 900, a: first * k * e });
      const L = [[o.far.toFixed(1), _('m', '公尺'), q.g ? _('Distance (est.)', '距離（推估）') : _('Distance', '距離')], q.r != null && [q.r.toFixed(2), _('s', '秒'), _('Release', '出手時間')], q.p != null && [q.p.toFixed(1), _('m', '公尺'), _('Peak', '最高點')], q.a != null && [String(Math.round(q.a)), '°', _('Entry angle', '入射角')]].filter(Boolean), when = [s.a + .5, s.a + 2.2, s.freeze[1][0], s.res - .5], key = [_('Distance', '距離'), _('Release', '出手時間'), _('Peak', '最高點'), _('Entry angle', '入射角')];
      L.forEach(([v, un, n], i) => { const a = pop((t - when[Math.max(0, key.indexOf(n))]) / .5) * e, x = 70 + i * Math.min(240, (W - 100) / L.length), r = text(v, x, H - 76, 66, { num: true, a, max: 160 }); un === '°' ? text(un, x + r + 2, H - 76, 66, { num: true, col: ORG, a }) : text(un, x + r + 8, H - 76, 28, { w: 500, col: ORG, a }); text(n, x, H - 34, 28, { w: 500, col: '#aeb5bf', a, max: 225 }); });
    } else {
      const x = t - s.from, end = s.kind === 'end', n = end ? d.all.length : d.all.filter((_, i) => i * st.gap <= x - .9).length, m = d.all.slice(0, n).reduce((a, b) => a + b, 0), pc = n ? Math.round(m / n * 100) : 0, k = end ? pop((x - 1.1) / .5) : 1; shade(H - (end ? 520 : 400), .85);
      if (end) { const r = text(String(pc), 66, H - 170, 250, { num: true, a: k }); text('%', 66 + r + 10, H - 170, 120, { num: true, col: ORG, a: k }); text(_('Accuracy', '命中率'), W - 70, H - 290, 42, { w: 500, col: '#cfd4db', al: 'right', a: k }); text(`${m}/${n}`, W - 70, H - 176, 110, { num: true, al: 'right', a: k }); text([d.name, d.date].filter(Boolean).join(' · '), 70, H - 96, 38, { w: 500, col: '#d5dae1', a: k, max: W - 420 }); text('hothand', W - 70, H - 92, 58, { num: true, al: 'right', a: k }); const rest = d.all.length - d.shots.length; if (rest > 0) text(_(`${rest} shot${rest > 1 ? 's' : ''} without a location not drawn`, `有 ${rest} 球沒有位置，沒畫出來`), 70, H - 40, 28, { w: 500, col: '#8d959f', a: k }); }
      else { const r = text(String(m), 66, H - 90, 210, { num: true }); text(`/${n}`, 66 + r + 12, H - 90, 100, { num: true, col: '#aeb5bf' }); if (n) text(pc + '%', W - 70, H - 90, 120, { num: true, al: 'right', col: ORG }); text(film.view === 'hoop' || film.view === 'auto' && s.eye ? _('From the hoop', '從籃框看出去') : _('Every shot', '整場每一球'), 70, H - 290, 42, { w: 500, col: '#d5dae1' }); }
    }
    c.restore(); let f = 0; for (const q of pl.seg.slice(1)) if (t >= q.a) f = Math.max(f, 1 - (t - q.a) / .2); if (film.view === 'free' && s.kind !== 'end') f = 0; if (f > 0) { c.globalAlpha = f * .5; c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); } const b = 1 - ease(0, .45, t); if (b > 0) { c.globalAlpha = b; c.fillStyle = '#000'; c.fillRect(0, 0, w, h); } c.globalAlpha = 1;
  }

  async function open(d) {
    await Finale.load(); T = self.T3; if (document.fonts) await Promise.race([Promise.allSettled([500, 700, 900].map(w => document.fonts.load(`${w} 50px "Noto Sans TC"`, d.name + d.date + d.shots.map(q => (q.name || '') + (q.why || '')).join('') + '第球命中沒進子彈時間距離推估出手最高點入射角公尺秒率整場每一從籃框看出去有位置畫來')).concat(document.fonts.load('italic 800 50px "Barlow"', 'hothand0123456789%/.')) ), new Promise(r => setTimeout(r, 3000))]);
    const st = stage(d), film = { d, st, show, view: 'auto', free: { az: 180, el: 20, z: 1 }, rel: {}, only: null }; pick(film, null); return film;
  }
  function pick(film, k) { film.only = k; film.pl = plan(film.d, film.st, k); film.dur = film.pl.dur; film.score = null; }

  // ───────── 全螢幕播放器 ─────────
  const icon = p => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`, PLAY = icon('M7 4l13 8-13 8z'), PAUSE = icon('M6 4h4v16H6zM14 4h4v16h-4z'), PREV = icon('M15.5 4l2 2-6 6 6 6-2 2-8-8z'), NEXT = icon('M8.5 4l-2 2 6 6-6 6 2 2 8-8z');
  async function play(d) {
    if ($('#rep')) return; const E = document.createElement('div'), F = (q) => $(q, E); E.id = 'rep'; E.setAttribute('role', 'dialog'); E.setAttribute('aria-modal', 'true'); E.setAttribute('aria-label', _('3D replay', '3D 回放'));
    E.innerHTML = `<div class="rs"><canvas></canvas><p>${_('Building your court…', '正在搭建 3D 球場…')}</p><div class="rt"><button data-a="mute" hidden></button><button data-a="close">${_('Close', '關閉')}</button></div></div><div class="rc" hidden>
      <div class="rv" role="group" aria-label="${_('Camera', '視角')}">${[['auto', _('Auto', '自動運鏡')], ['hoop', _('From the hoop', '從籃框看')], ['top', _('Above', '從上面看')]].map(([k, n]) => `<button data-v="${k}" aria-pressed="${k === 'auto'}">${n}</button>`).join('')}</div>
      <div class="rl"><button data-a="play"></button><input type="range" min="0" max="1000" value="0" aria-label="${_('Position', '播放位置')}"></div>
      <div class="rn"><button data-a="prev" aria-label="${_('Previous shot', '上一球')}">${PREV}</button><button data-a="all"></button><button data-a="next" aria-label="${_('Next shot', '下一球')}">${NEXT}</button>${Film.ok() ? `<button data-a="save" class="pri">${_('Save video', '存成影片')}</button>` : ''}</div></div>`;
    document.body.append(E); document.body.style.overflow = 'hidden'; F('[data-a=close]').focus();
    const cv = F('canvas'), bar = F('input'), box = F('.rs'), c = cv.getContext('2d', { alpha: false }), here = location.hash; let film = null, t = 0, on = false, raf = 0, last = 0, dirty = true, q = 1, slow = 0, gone = false, job = null, file = null, ac = null, src = null, quiet = !Store.cfg.sound, held = false;
    const B = a => F(`[data-a=${a}]`), mute = () => { try { src?.stop(); } catch {} src = null; };
    const sound = async () => { mute(); if (quiet || !ac || !on || job || held) return; const f = film; if (!f.score) { const pl = f.pl, z = await Finale.score(pl).catch(() => null); if (f.pl !== pl) return; f.score = z; if (gone || !on || !z || quiet || job || held) return; mute(); } if (ac.state !== 'running') return; src = ac.createBufferSource(); src.buffer = f.score; src.connect(ac.destination); src.start(0, Math.min(t, f.dur)); };
    const fit = () => { const r = box.getBoundingClientRect(), k = Math.min(devicePixelRatio, Math.sqrt(1.7e6 / (r.width * r.height))) * q; cv.width = Math.max(2, Math.round(r.width * k)); cv.height = Math.max(2, Math.round(r.height * k)); dirty = true; };
    const label = () => { const b = B('play'); b.innerHTML = on ? PAUSE : PLAY; b.setAttribute('aria-label', on ? _('Pause', '暫停') : _('Play', '播放')); B('mute').hidden = false; B('mute').textContent = quiet ? _('Sound off', '聲音關') : _('Sound on', '聲音開'); E.querySelectorAll('[data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === film.view)); const o = film.only == null ? null : film.st.shots[film.only]; B('all').textContent = o ? _(`Shot ${o.q.no + 1} · ${o.m ? 'make' : 'miss'}`, `第 ${o.q.no + 1} 球 · ${o.m ? '命中' : '沒進'}`) : _('Whole workout', '整場'); if (B('save') && !job) B('save').textContent = file ? _('Save or send', '儲存或傳送') : _('Save video', '存成影片'); };
    const run = v => { on = v; if (on && t >= film.dur - .01) t = 0; last = performance.now(); dirty = true; label(); sound(); };
    const tick = now => {
      raf = requestAnimationFrame(tick); if (job || document.hidden) { last = now; return; } const dt = clamp((now - last) / 1000, 0, .3); last = now;
      if (on && !held) { t = Math.min(film.dur, t + dt); dirty = true; if (dt > .045 && q > .45) { if (++slow > 12) { slow = 0; q *= .74; fit(); } } else slow = Math.max(0, slow - .25); if (t >= film.dur) { on = false; mute(); label(); } }
      if (film.blend) { film.blend.k += dt / .55; dirty = true; if (film.blend.k >= 1) film.blend = null; } if (!dirty) return; dirty = false; show(film, t, c); if (!held) bar.value = t / film.dur * 1000; bar.style.setProperty('--p', t / film.dur * 100 + '%');
    };
    const change = () => { file = null; if (!job) label(); };
    const view = v => { if (film.look) film.blend = { p: film.look.p.clone(), l: film.look.l.clone(), fov: film.look.fov, k: 0 }; film.view = v; dirty = true; change(); };
    const go = k => { pick(film, k); t = 0; film.blend = null; change(); run(true); };
    const close = () => { gone = true; if (job) job.stop = true; cancelAnimationFrame(raf); mute(); ac?.close().catch(() => {}); if (film && !job) film.st.free(); removeEventListener('keydown', esc); removeEventListener('hashchange', left); removeEventListener('resize', fit); document.removeEventListener('visibilitychange', vis); E.remove(); document.body.style.overflow = ''; $('#r3')?.focus(); };
    const esc = e => { if (e.key === 'Escape') close(); }, left = () => { if (location.hash !== here) close(); }, vis = () => { if (document.hidden && film && on) run(false); };
    // 拖曳轉視角，兩指或滾輪拉近拉遠，點一下暫停
    const pts = new Map(); let moved = 0, pinch = 0; const grab = () => { if (film.view === 'free') return; const l = film.look, D = at(film, t); film.free = { az: l.az, el: clamp(l.el, -8, 80), z: 1 }; const base = D.kind === 'one' ? Math.max(2.4, director(D, t).D) : D.orb[5]; if (film.view === 'auto' && !D.eye) film.free.z = clamp(l.D / base, .3, 1.8); if (film.view !== 'auto' || D.eye) { film.free.az = film.view === 'top' ? 180 : 180; film.free.el = 22; view('free'); } else { film.view = 'free'; film.blend = null; change(); } };
    const gap = () => { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }, zoom = k => { grab(); film.free.z = clamp(film.free.z * k, .3, 1.8); dirty = true; file && change(); };
    cv.onpointerdown = e => { if (!film || job) return; cv.setPointerCapture(e.pointerId); if (!pts.size) moved = 0; pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { pinch = gap(); moved = 99; } };
    cv.onpointermove = e => { const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; if (pts.size === 1 && moved < 6) { moved = Math.max(moved, Math.hypot(dx, dy)); if (moved < 6) return; grab(); p[0] = e.clientX; p[1] = e.clientY; return; } p[0] = e.clientX; p[1] = e.clientY; if (pts.size > 1) { const n = gap(); if (pinch > 0 && n > 0) zoom(pinch / n); pinch = n; return; } const f = film.free; f.az += dx * .35; f.el = clamp(f.el + dy * .25, -8, 86); dirty = true; if (file) change(); };
    cv.onpointerup = cv.onpointercancel = e => { if (!pts.delete(e.pointerId)) return; if (e.type === 'pointerup' && moved < 6 && !pts.size) run(!on); };
    cv.addEventListener('wheel', e => { if (!film || job) return; e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -80, 80) * .002)); }, { passive: false });
    bar.oninput = () => { held = true; mute(); t = bar.value / 1000 * film.dur; dirty = true; bar.style.setProperty('--p', bar.value / 10 + '%'); }; bar.onchange = () => { held = false; last = performance.now(); if (on) sound(); };
    const save = async () => {
      if (file) return sendFile(file); const me = job = { stop: false }, f = film, was = t; on = false; mute(); f.blend = null; label(); const panel = F('.rc'), old = document.createElement('div'); old.className = 'rc rp'; let wake = null, pc = -1; panel.hidden = true;
      old.innerHTML = `<div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="${_('Progress', '進度')}"><i></i></div><p>${_('Making your video. Keep this page open.', '影片製作中，請先不要離開這個畫面。')}</p><button>${_('Cancel', '取消')}</button>`; E.append(old); old.querySelector('button').onclick = () => { me.stop = true; };
      navigator.wakeLock?.request('screen').then(w => { if (job === me) wake = w; else w.release(); }).catch(() => {});
      try { const b = await Finale.make(f, { stop: () => me.stop, on: p => { const n = Math.floor(p * 100); if (gone || n === pc) return; pc = n; $('.prog i', old).style.width = n + '%'; $('.prog', old).setAttribute('aria-valuenow', n); } }), p = n => String(n).padStart(2, '0'), w = new Date(d.start), no = f.only == null ? '' : '-' + (f.st.shots[f.only].q.no + 1); file = new File([b], `hothand-3d-${w.getFullYear()}${p(w.getMonth() + 1)}${p(w.getDate())}-${p(w.getHours())}${p(w.getMinutes())}${no}.${/webm/.test(b.type) ? 'webm' : 'mp4'}`, { type: b.type }); }
      catch (e) { if (e.message !== 'stop') { console.warn('replay', e); if (!gone) toast(_('The video couldn’t be made. Try again.', '影片沒有做成功，請再試一次。')); } }
      finally { job = null; wake?.release?.(); if (gone) f.st.free(); else { old.remove(); panel.hidden = false; t = was; fit(); label(); } }
    };
    E.onclick = e => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a, n = d.shots.length; if (a === 'close') return close(); if (!film || job) return; if (b.dataset.v) view(b.dataset.v); if (a === 'play') run(!on); if (a === 'mute') { quiet = !quiet; label(); sound(); } if (a === 'prev') go(film.only == null ? n - 1 : film.only ? film.only - 1 : null); if (a === 'next') go(film.only == null ? 0 : film.only < n - 1 ? film.only + 1 : null); if (a === 'all' && film.only != null) go(null); if (a === 'save') save(); };
    addEventListener('keydown', esc); addEventListener('hashchange', left); document.addEventListener('visibilitychange', vis);
    try { ac = new (self.AudioContext || self.webkitAudioContext)(); ac.resume?.().catch(() => {}); ac.onstatechange = () => { if (!gone && film && on) sound(); }; } catch {} E.addEventListener('pointerup', () => { if (ac?.state !== 'running') ac?.resume().catch(() => {}); });
    try { const f = await open(d); if (gone) return f.st.free(); film = f; F('.rs>p').remove(); F('.rc').hidden = false; addEventListener('resize', fit); fit(); run(true); raf = requestAnimationFrame(tick); }
    catch (e) { console.warn('replay', e); if (!gone) { close(); toast(_('The 3D replay couldn’t be loaded. Check your connection and try again.', '3D 回放載入失敗，請確認網路後再試一次。')); } }
  }
  return { open, pick, show, play };
})();
