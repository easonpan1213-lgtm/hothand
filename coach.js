// 投籃遊戲和語音課表：兩個分開的功能，共用同一個教練。教練看每一球的結果，用語音說現在該投哪裡、還差幾球。
// 每一球記下屬於第幾步（shot.z），成績由紀錄算出來，之後改判某一球，成績也會跟著對
const Coach = (() => {
  // ---- 站位（x、y 以籃框為原點，公尺；左右以面向籃框為準） ----
  const FIVE = ['lc', 'lw', 't', 'rw', 'rc'], NAME = { lc: ['left corner', '左底角'], lw: ['left wing', '左側 45 度'], t: ['top of the key', '弧頂'], rw: ['right wing', '右側 45 度'], rc: ['right corner', '右底角'], le: ['left elbow', '罰球線左角'], re: ['right elbow', '罰球線右角'], lb: ['left block', '籃下左側'], rb: ['right block', '籃下右側'], ft: ['free-throw line', '罰球線'], rim: ['at the rim', '籃下'], lane: ['in the lane', '禁區中間'] };
  const at = (c, sp, r) => {
    const s = sp[0] === 'l' ? -1 : 1, d = r === 'mid' ? 4.5 : c.r + (r === 'deep' ? .9 : .2);
    switch (sp) { case 'lc': case 'rc': return r === 'mid' ? [s * 4.5, .3] : [s * (c.side + .2), .2]; case 'lw': case 'rw': return [s * d * Math.SQRT1_2, d * Math.SQRT1_2]; case 't': return [0, r === 'mid' ? 4.8 : d]; case 'le': case 're': return [s * 2.2, c.ft]; case 'lb': case 'rb': return [s * 2.2, .5]; case 'ft': return [0, c.ft + .2]; case 'rim': return [0, .9]; case 'lane': return [0, 2.8]; }
  };
  const targets = (c, st) => (st.alt || (st.sp ? [st.sp] : [])).map(sp => at(c, sp, st.r));
  // 站位有誤差，所以抓得很寬，只擋掉明顯不在那裡的球，例如搶到籃板補進的
  const onSpot = (c, st, q) => {
    const T = targets(c, st); if (!T.length) return !st.r || isThree(c, q.x, q.y) === (st.r === 'three') || Math.abs(Math.hypot(q.x, q.y) - c.r) < .7;
    const far = Math.hypot(q.x, q.y); if ((st.r === 'three' || st.r === 'deep') && far < Math.min(c.r, c.side) - .7) return false;
    return T.some(p => Math.hypot(p[0] - q.x, p[1] - q.y) < (st.sp === 'rim' ? 3 : 2.3));
  };

  // ---- 每一步 ----
  // n 投進幾球 · row 連進幾球 · shots 投幾球 · secs 投多久 · rest 休息 · ready 準備
  const five = (r, x) => FIVE.map(sp => ({ sp, r, ...x })), form = (m, n, x) => ({ sp: 'rim', how: 'form', m, ...(x || { n }) }), ft = (n, x) => ({ sp: 'ft', how: 'ft', ...(x || { n }) }), side = (alt, r, n, x) => ({ alt, r, ...(x || { n }) });
  const HOW = {
    form: s => [`Close-range form shots, ${s.m} m out`, `近距離投籃，離籃框 ${s.m} 公尺`], ft: () => ['Free throws', '罰球'], mikan: () => ['Mikan layups, alternate hands', '籃下左右手輪流擦板'],
    r: s => [`${cap(NAME[s.from][0])}, right-hand layup`, `${NAME[s.from][1]}切入，右手上籃`], l: s => [`${cap(NAME[s.from][0])}, left-hand layup`, `${NAME[s.from][1]}切入，左手上籃`],
    pl: s => [`${cap(NAME[s.from][0])}, one dribble left, pull up`, `${NAME[s.from][1]}，往左運一下跳投`], pr: s => [`${cap(NAME[s.from][0])}, one dribble right, pull up`, `${NAME[s.from][1]}，往右運一下跳投`],
    p1: s => [`${cap(NAME[s.from][0])}, one-dribble pull-up`, `${NAME[s.from][1]}，運一下跳投`], p2: s => [`${cap(NAME[s.from][0])}, two-dribble pull-up`, `${NAME[s.from][1]}，運兩下跳投`],
    fake: s => [`${cap(NAME[s.sp][0])}, shot fake, one dribble, three`, `${NAME[s.sp][1]}，假動作運一下投三分`], run: s => [`Dribble up from half court, pull-up three from the ${NAME[s.sp][0]}`, `從中線運球上來，${NAME[s.sp][1]}急停三分`],
    w1: s => [`${cap(HAND[s.h][0])}-hand layup off one foot${near(s)[0]}`, `${near(s)[1]}${HAND[s.h][1]}單腳上籃`], w2: s => [`${cap(HAND[s.h][0])}-hand power layup off two feet${near(s)[0]}`, `${near(s)[1]}${HAND[s.h][1]}雙腳起跳上籃`],
    w3: s => [`${cap(HAND[s.h][0])}-hand reverse layup${near(s)[0]}`, `${near(s)[1]}${HAND[s.h][1]}反手上籃`], w4: s => [`${cap(HAND[s.h][0])}-hand layup${near(s)[0]}, inside hand`, `${near(s)[1]}用內側的${HAND[s.h][1]}上籃`],
    f2: () => ['Floaters in the lane, off two feet', '禁區中間，雙腳起跳拋投'], f1: s => [`${cap(HAND[s.h][0])}-hand floaters in the lane, off one foot`, `禁區中間，${HAND[s.h][1]}單腳起跳拋投`], fd: s => [`Drive${near(s)[0]}, floater`, `${NAME[s.from][1]}運球切入，拋投`],
    sb: s => [`${cap(NAME[s.sp][0])}, step back ${HAND[s.d][0]}, ${s.r === 'three' ? 'three' : 'jumper'}`, `${NAME[s.sp][1]}，往${s.d === 'l' ? '左' : '右'}後撤步${s.r === 'three' ? '投三分' : '跳投'}`], hop: s => [`${cap(NAME[s.sp][0])}, no dribble, hop back ${HAND[s.d][0]} and shoot`, `${NAME[s.sp][1]}，不運球，往${s.d === 'l' ? '左' : '右'}後跳一步投籃`],
    say: s => [s.tx, s.tx],
  };
  const HAND = { l: ['left', '左手'], r: ['right', '右手'] }, near = s => s.from ? [` from the ${NAME[s.from][0]}`, `${NAME[s.from][1]}切入，`] : [' under the hoop', '籃下，'];
  const cap = t => t[0].toUpperCase() + t.slice(1), RANGE = { three: ['three', '三分'], mid: ['mid-range', '中距離'], deep: ['deep three, one step behind the line', '三分線後一大步'] };
  const title = s => {
    if (s.rest) return _('Rest', '休息'); if (s.ready) return _('Get to your spot', '走到定位準備'); if (s.how) return _(...HOW[s.how](s));
    const r = s.r ? RANGE[s.r] : null; if (s.alt) return _(`${cap(NAME[s.alt[0]][0])} and ${NAME[s.alt[1]][0]}, take turns`, `${NAME[s.alt[0]][1]}和${NAME[s.alt[1]][1]}輪流`) + (r ? _(', ', '，') + _(...r) : '');
    if (s.sp) return _(cap(NAME[s.sp][0]), NAME[s.sp][1]) + (r ? _(', ', '，') + _(...r) : ''); return r ? _(`Any ${r[0]} spot`, `任何${r[1]}位置`) : _('Any spot you like', '任何位置都可以');
  };
  const balls = n => _(`${n}`, `${n} 球`), span = t => t < 60 || t % 60 ? _(`${t} seconds`, `${t} 秒`) : _(`${t / 60} minute${t > 60 ? 's' : ''}`, `${t / 60} 分鐘`);
  const goal = s => s.row ? _(`Make ${s.row} in a row`, `連進 ${balls(s.row)}`) : s.n ? _(`Make ${s.n}`, `投進 ${balls(s.n)}`) : s.shots ? _(`Take ${s.shots} shots`, `投 ${balls(s.shots)}`) : s.secs ? _(`Shoot for ${span(s.secs)}`, `投 ${span(s.secs)}`) : s.pro ? _('Make takes one off, miss adds one. Get to zero before ten', '進球減一分，沒進加一分，在到十分之前歸零') : s.lives ? _('Three misses and it’s over', '沒進三球就結束') : '';
  const full = s => `${title(s)}${_('. ', '，')}${goal(s)}${_('.', '。')}`;

  const took = t => t < 60 ? _(`${t} sec`, `${t} 秒`) : _(`${Math.floor(t / 60)} min ${t % 60} sec`, `${Math.floor(t / 60)} 分 ${t % 60} 秒`);

  // ---- 遊戲 ----
  const MK = [3, 5, 10], N = o => o.n || 5, R = o => o.r || 'three', low = 1;
  const GAMES = {
    five: { name: ['Five-spot challenge', '五點挑戰'], text: o => [`Make ${N(o)} at each of five spots, corner to corner. The fewer shots you need, the better.`, `從左底角到右底角共五個點，每點投進 ${N(o)} 球才能換下一點。用越少球完成越好。`], n: MK, r: 1, steps: o => five(R(o), { n: N(o) }), score: q => [q.a, _(`${q.a} shots`, `${q.a} 球完成`)], low },
    contest: { name: ['Three-point contest', '三分大賽'], text: () => ['Five shots at each of five spots. The last ball at each spot counts double. 30 points is perfect.', '五個點各投 5 球，每點最後一球算 2 分，滿分 30 分。'], steps: () => five('three', { shots: 5, money: 1 }), score: q => [q.pts, _(`${q.pts} points`, `${q.pts} 分`)] },
    world: { name: ['Around the world', '環遊世界'], text: () => ['Make one to move on. Go corner to corner and all the way back, against the clock.', '投進一球就前進，從左底角繞到右底角再繞回來，越快越好。'], r: 1, steps: o => [{ ready: 10 }, ...five(R(o), { n: 1 }), ...five(R(o), { n: 1 }).reverse().slice(1)], score: q => [q.t, took(q.t)], low },
    rush: { name: ['Beat the clock', '限時搶分'], text: o => [`As many makes as you can in ${o.t || 60} seconds, from anywhere.`, `${o.t || 60} 秒內投進越多越好，站哪裡都可以。`], t: [30, 60, 120], steps: o => [{ ready: 10 }, { secs: o.t || 60 }], score: q => [q.m, _(`${q.m} makes`, `投進 ${q.m} 球`)] },
    lives: { name: ['Three lives', '三條命'], text: () => ['Keep making shots. Your third miss ends the game.', '一直投，沒進三球就結束，看你能投進幾球。'], r: 1, steps: o => [{ lives: 3, r: R(o) }], score: q => [q.m, _(`${q.m} makes`, `投進 ${q.m} 球`)] },
    pro: { name: ['Beat the pro', '挑戰職業球員'], text: () => ['You start at 5. A make takes one off, a miss adds one. Reach 0 to win. At 10 the pro wins.', '從 5 分開始，進一球減 1 分，沒進加 1 分。先到 0 你贏，到 10 就輸。'], r: 1, steps: o => [{ pro: 5, r: R(o) }], score: q => [q.win ? q.a : 999, q.win ? _(`You won in ${q.a} shots`, `贏了，用了 ${q.a} 球`) : _('The pro won', '這次輸了')], low },
  };

  // ---- 課表：動作和球數參考公開的投籃課表，來源寫在每份課表裡 ----
  const PF = 'https://media.hometeamsonline.com/photos/basketball/PENFIELDBASKETBALL/', LEVEL = {
    1: { name: ['Easy', '輕鬆'], c: 'var(--c2)', effort: '3–4', feel: ['You can chat the whole time', '可以一邊投一邊聊天'], rest: 30, often: ['Any day, also the day after a hard one', '每天都可以，強度高的隔天也適合'], slow: 1.15 },
    2: { name: ['Medium', '中等'], c: 'var(--c3)', effort: '5–6', feel: ['You can say short sentences', '會喘，還能說短句'], rest: 45, often: ['3 to 4 times a week', '每週 3 到 4 次'], slow: 1 },
    3: { name: ['Hard', '高強度'], c: 'var(--c1)', effort: '7–8', feel: ['Game speed, only a few words at a time', '比賽速度，只說得出幾個字'], rest: 60, often: ['Up to 2 or 3 times a week, with a day between', '每週最多 2 到 3 次，中間隔一天'], slow: .85 },
  };
  const S = (en, zh, ...steps) => ({ name: [en, zh], steps: steps.flat() }), REST = { rest: 1 };
  const PLANS = {
    touch: { lv: 1, name: ['Quick touch', '快速找手感'], text: ['A short session for a busy day or before a game.', '時間不多或比賽前，快速找回手感。'], secs: () => [S('Close range', '近距離', form(1, 5), form(1.5, 5)), S('Free throws', '罰球', ft(5)), S('Mid-range', '中距離', five('mid', { n: 2 })), REST, S('Threes', '三分', five('three', { n: 1 })), S('Free throws', '罰球', ft(3))] },
    form: { lv: 1, name: ['Form and free throws', '基本動作和罰球'], src: PF + '10._200_Made_Shots_Shooting_Workout.pdf', adapt: 1, text: ['Slow, clean reps close to the hoop. Good for fixing your form.', '在籃框附近慢慢投，把動作做乾淨，適合調整姿勢。'], secs: () => [S('Close range', '近距離', form(1, 10), form(1.5, 5), form(2, 5)), S('Free throws', '罰球', ft(10)), REST, S('Block to block', '籃下左右輪流', side(['lb', 'rb'], '', 10)), S('Elbow to elbow', '罰球線兩角輪流', side(['le', 're'], '', 10)), REST, S('Free throws', '罰球', ft(10))] },
    m100: { lv: 2, name: ['100 makes', '投進 100 球'], src: PF + '9._100_Made_Shots_Shooting_Workout.pdf', text: ['Layups, pull-ups, mid-range and threes from all five spots.', '五個點都練到，上籃、急停、中距離、三分一次完成。'], secs: () => [S('Close range', '近距離', form(1, 4)), S('Block to block', '籃下左右輪流', side(['lb', 'rb'], '', 10)), S('Free throws', '罰球', ft(2)), REST, S('Six at every spot', '每點六球', FIVE.flatMap(from => [{ sp: 'rim', how: 'r', from, n: 1 }, { sp: 'rim', how: 'l', from, n: 1 }, { how: 'pl', from, n: 1 }, { how: 'pr', from, n: 1 }, { sp: from, r: 'three', n: 2 }])), S('Free throws', '罰球', ft(2)), REST, S('Mid-range', '中距離', five('mid', { n: 5 })), S('Free throws', '罰球', ft(2)), REST, S('Threes', '三分', five('three', { n: 5 }))] },
    row: { lv: 2, name: ['In a row', '連進訓練'], src: PF + '18._In-A-Row_Shooting_Workout.pdf', adapt: 1, text: ['Every step needs makes in a row. A miss starts that step over.', '每一關都要連續投進，沒進就從頭數，練穩定和抗壓。'], secs: () => [S('Close range', '近距離', form(1, 0, { row: 5 }), form(1.5, 0, { row: 4 }), form(2, 0, { row: 3 })), S('Free throws', '罰球', ft(0, { row: 3 })), REST, S('Elbow to elbow', '罰球線兩角輪流', side(['le', 're'], '', 0, { row: 3 })), S('Mid-range', '中距離', five('mid', { row: 2 })), S('Free throws', '罰球', ft(0, { row: 3 })), REST, S('Threes', '三分', five('three', { row: 2 })), S('Free throws', '罰球', ft(0, { row: 4 }))] },
    weak: { lv: 2, name: ['Fix my weak spots', '補強弱點'], text: ['Built from your last 60 days: the three areas where you shoot worst.', '看你最近 60 天的紀錄，專練命中率最低的三個位置。'], secs: o => { const w = o.w || [], st = (z, n) => ({ ...ZONE[z], n }); return [S('Close range', '近距離', form(1, 5), form(1.5, 5)), S('Free throws', '罰球', ft(5)), REST, S('Round one', '第一輪', w.map(z => st(z, 8))), S('Free throws', '罰球', ft(3)), REST, S('Round two', '第二輪', w.map(z => st(z, 5))), S('Free throws', '罰球', ft(5))]; } },
    three: { lv: 3, name: ['Three-point specialist', '三分射手'], src: PF + '20._Three-Point_Specialist_Shooting_Workout.pdf', text: ['163 makes: standing, moving, off the dribble and deep.', '投進 163 球，定點、移動、運球後和超遠三分都有。'], secs: () => [S('Close range', '近距離', form(1, 10), form(1.5, 10)), S('Free throws', '罰球', ft(5)), S('Mid-range, any spot', '中距離，位置不限', { r: 'mid', n: 20 }), REST, S('Threes', '三分', five('three', { n: 5 })), S('Free throws', '罰球', ft(2)), REST, S('Corner to corner', '兩個底角輪流', side(['lc', 'rc'], 'three', 10)), S('Wing to wing', '兩側 45 度輪流', side(['lw', 'rw'], 'three', 10)), S('Free throws', '罰球', ft(2)), REST, S('Shot fake, one dribble', '假動作運一下', five('three', { n: 5, how: 'fake' })), S('Free throws', '罰球', ft(2)), REST, S('Pull up on the run', '快攻急停', ['rw', 't', 'lw'].map(sp => ({ sp, r: 'three', how: 'run', n: 5 }))), S('Free throws', '罰球', ft(2)), REST, S('Deep threes', '超遠三分', ['lw', 't', 'rw'].map(sp => ({ sp, r: 'deep', n: 5 }))), S('Free throws', '罰球', ft(10))] },
    speed: { lv: 3, name: ['Game speed by the clock', '計時高強度'], src: PF + '7._1_Hour_Guard_Shooting_Workout.pdf', adapt: 1, text: ['30 seconds a spot, no stopping. Count what you make.', '每個點投 30 秒，中間不停，看你能投進幾球。'], secs: () => [S('Close range', '近距離', [1, 1.5, 2].map(m => form(m, 0, { secs: 60 }))), S('Free throws', '罰球', ft(0, { secs: 120 })), REST, S('Mid-range', '中距離', five('mid', { secs: 30 })), REST, S('One-dribble pull-ups', '運一下跳投', FIVE.map(from => ({ how: 'p1', from, secs: 30 }))), REST, S('Two-dribble pull-ups', '運兩下跳投', FIVE.map(from => ({ how: 'p2', from, secs: 30 }))), REST, S('Threes', '三分', five('three', { secs: 30 })), REST, S('Deep threes', '超遠三分', five('deep', { secs: 30 }))] },
  };
  // 專練：弱手由球員設定的慣用手決定，存在 o.h
  const BB = 'https://www.breakthroughbasketball.com/training/7-minute-weakhand-workout', CI = 'https://coachesinsider.com/mens-basketball/floaters-shooting-drills-article/', flip = h => h === 'l' ? 'r' : 'l';
  Object.assign(PLANS, {
    weakhand: { focus: 1, lv: 2, name: ['Weak-hand layups', '弱手上籃專練'], src: BB, by: ['Breakthrough Basketball’s weak-hand routine', 'Breakthrough Basketball 的弱手訓練'], adapt: 1, text: ['Every layup with your weak hand: one foot, two feet, reverse and inside hand.', '全部用弱手上籃：單腳、雙腳、反手、內側手，從籃下練到切入。'], secs: o => { const h = o.h || 'l', a = h === 'l' ? 'lw' : 'rw', b = h === 'l' ? 'rw' : 'lw', w = (how, n, from, x) => ({ sp: 'rim', how, h, ...(from ? { from } : {}), ...(x || { n }) }); return [S('Under the hoop', '籃下', w('w1', 10)), S('Off one foot', '單腳上籃', w('w1', 5, a), w('w1', 5, 't')), S('Off two feet', '雙腳上籃', w('w2', 5, a)), S('Free throws', '罰球', ft(5)), REST, S('Reverse', '反手上籃', w('w3', 5, a)), S('Inside hand', '內側手上籃', w('w4', 5, b)), REST, S('In a row', '連進', w('w1', 0, a, { row: 3 }), w('w1', 0, 't', { row: 3 })), S('Free throws', '罰球', ft(5))]; } },
    floater: { focus: 1, lv: 2, name: ['Floaters', '拋投專練'], src: CI, by: ['Coaches Insider’s floater drills', 'Coaches Insider 的拋投訓練'], adapt: 1, text: ['Start standing in the lane, then drive in. Aim high, about the top of the backboard.', '先在禁區裡站著拋，再運球切入。球要拋高，最高點大約到籃板上緣。'], secs: o => { const h = o.h || 'l'; return [S('Close range', '近距離', form(1, 5)), S('Off two feet', '雙腳拋投', { sp: 'lane', how: 'f2', n: 8 }), S('Strong hand', '慣用手拋投', { sp: 'lane', how: 'f1', h: flip(h), n: 8 }), S('Weak hand', '弱手拋投', { sp: 'lane', how: 'f1', h, n: 5 }), S('Free throws', '罰球', ft(5)), REST, S('Off the drive', '切入拋投', ['t', 'lw', 'rw'].map(from => ({ sp: 'lane', how: 'fd', from, n: 5 }))), S('Free throws', '罰球', ft(5)), REST, S('In a row', '連進', { sp: 'lane', how: 'fd', from: 't', row: 2 })]; } },
    stepback: { focus: 1, lv: 3, name: ['Step-backs', '後撤步專練'], text: ['Learn the footwork without a dribble first, then off the dribble, then from three.', '先不運球練腳步，再加運球，最後退到三分線外。'], secs: () => { const sb = (how, sp, r, n) => ['l', 'r'].map(d => ({ how, sp, r, d, n })); return [S('Close range', '近距離', form(1, 5), form(2, 5)), S('Footwork, no dribble', '腳步，不運球', sb('hop', 't', 'mid', 4)), S('Free throws', '罰球', ft(5)), REST, S('Mid-range step-backs', '中距離後撤步', ['lw', 't', 'rw'].flatMap(p => sb('sb', p, 'mid', 3))), S('Free throws', '罰球', ft(3)), REST, S('Step-back threes', '後撤步三分', ['lw', 't', 'rw'].flatMap(p => sb('sb', p, 'three', 2))), S('Free throws', '罰球', ft(5))]; } },
  });

  // ---- 自編課表 ----
  // 每一項 {a: 動作, sp: 位置, r: 距離, g: 目標種類, v: 數字, tx: 自己寫的字}。存在設定裡，練習時整份抄進紀錄，之後改課表不影響舊紀錄
  const SPOTS = ['five', ...FIVE], ACT = {
    shot: { name: ['Standing shot', '定點投籃'], sp: ['five', ...FIVE, 'le', 're', 'any'], r: ['three', 'mid', 'deep'], go: (sp, r) => sp === 'any' ? { r } : sp === 'le' || sp === 're' ? { sp } : { sp, r } },
    p1: { name: ['One-dribble pull-up', '運一下跳投'], sp: SPOTS, go: from => ({ how: 'p1', from }) }, p2: { name: ['Two-dribble pull-up', '運兩下跳投'], sp: SPOTS, go: from => ({ how: 'p2', from }) },
    sbl: { name: ['Step back left', '往左後撤步'], sp: SPOTS, r: ['three', 'mid'], go: (sp, r) => ({ how: 'sb', d: 'l', sp, r }) }, sbr: { name: ['Step back right', '往右後撤步'], sp: SPOTS, r: ['three', 'mid'], go: (sp, r) => ({ how: 'sb', d: 'r', sp, r }) },
    fake: { name: ['Shot fake, one dribble, three', '假動作運一下三分'], sp: SPOTS, go: sp => ({ how: 'fake', sp, r: 'three' }) },
    layl: { name: ['Left-hand layup', '左手上籃'], sp: SPOTS, go: from => ({ sp: 'rim', how: 'l', from, h: 'l' }) }, layr: { name: ['Right-hand layup', '右手上籃'], sp: SPOTS, go: from => ({ sp: 'rim', how: 'r', from, h: 'r' }) },
    flo: { name: ['Floater off the drive', '切入拋投'], sp: SPOTS, go: from => ({ sp: 'lane', how: 'fd', from }) },
    form: { name: ['Close-range form shots', '近距離投籃'], go: () => ({ sp: 'rim', how: 'form', m: 1 }) }, ft: { name: ['Free throws', '罰球'], go: () => ({ sp: 'ft', how: 'ft' }) },
    say: { name: ['Write my own', '自己寫'], go: (sp, r, tx) => ({ how: 'say', tx }) }, rest: { name: ['Rest', '休息'] },
  };
  const GOAL = { n: [['Makes', '投進幾球'], 5, 200], row: [['Makes in a row', '連進幾球'], 3, 30], shots: [['Shots, make or miss', '投幾球（不管進不進）'], 10, 300], secs: [['Seconds', '投幾秒'], 60, 1800] };
  const steps = q => q.a === 'rest' ? [{ rest: q.v }] : (q.sp === 'five' ? FIVE : [q.sp]).map(sp => ({ ...ACT[q.a].go(sp, q.r, q.tx), [q.g]: q.v }));
  const itemName = q => q.a === 'say' ? q.tx : q.sp === 'five' ? _(`${ACT[q.a].name[0]}, all five spots`, `${ACT[q.a].name[1]}，五個點`) + (q.r ? _(', ', '，') + _(...RANGE[q.r]) : '') : title(steps(q)[0]), itemGoal = q => q.a === 'rest' ? span(q.v) : (q.sp === 'five' ? _('Each: ', '每點') : '') + goal(steps(q)[0]);
  const whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  function cleanItem(q) {
    if (!q || typeof q !== 'object' || !Object.hasOwn(ACT, q.a)) return null; const A = ACT[q.a]; if (q.a === 'rest') return whole(q.v, 5, 600) ? { a: 'rest', v: q.v } : null;
    if (!Object.hasOwn(GOAL, q.g) || !whole(q.v, 1, GOAL[q.g][2])) return null; const o = { a: q.a, g: q.g, v: q.v };
    if (A.sp) { if (!A.sp.includes(q.sp)) return null; o.sp = q.sp; } if (A.r && q.sp !== 'le' && q.sp !== 're') { if (!A.r.includes(q.r)) return null; o.r = q.r; if (o.sp === 'any' && o.r === 'deep') o.r = 'three'; }
    if (q.a === 'say') { o.tx = typeof q.tx === 'string' ? q.tx.trim().slice(0, 60) : ''; if (!o.tx) return null; } return o;
  }
  const cleanPlan = q => { if (!q || typeof q !== 'object' || typeof q.id !== 'string' || !/^[\w-]{1,40}$/.test(q.id)) return null; const it = (Array.isArray(q.it) ? q.it : []).slice(0, 40).map(cleanItem).filter(Boolean), nm = typeof q.nm === 'string' ? q.nm.trim().slice(0, 30) : ''; return nm && it.some(i => i.a !== 'rest') ? { id: q.id, nm, lv: [1, 2, 3].includes(q.lv) ? q.lv : 2, it } : null; };
  const mine = () => Store.cfg.plans || [], playOf = q => ({ k: 'plan', id: 'own', o: { u: q.id, nm: q.nm, lv: q.lv, it: q.it.map(i => ({ ...i })) } });
  const own = o => ({ own: 1, lv: o.lv, name: [o.nm, o.nm], text: ['Your own workout.', '自己編的課表。'], secs: () => o.it.map(q => q.a === 'rest' ? { rest: q.v } : { name: [itemName(q), itemName(q)], steps: steps(q) }) });
  const ZONE = { rim: { sp: 'rim' }, lm: { sp: 'lc', r: 'mid' }, rm: { sp: 'rc', r: 'mid' }, le: { sp: 'le' }, re: { sp: 're' }, lc: { sp: 'lc', r: 'three' }, rc: { sp: 'rc', r: 'three' }, lw: { sp: 'lw', r: 'three' }, rw: { sp: 'rw', r: 'three' }, top: { sp: 't', r: 'three' } };
  const cat = p => p.id === 'own' ? own(p.o) : (p.k === 'game' ? GAMES : PLANS)[p.id], rests = p => p.o.rest ?? LEVEL[cat(p).lv].rest;
  function build(p) {
    if (p.k === 'game') return cat(p).steps(p.o); const out = []; let k = -1;
    for (const s of cat(p).secs(p.o)) if (s === REST) { if (rests(p)) out.push({ rest: rests(p), sec: k }); } else if (s.rest) out.push({ rest: s.rest, sec: k }); else { k++; for (const q of s.steps) out.push({ ...q, sec: k }); } return out;
  }

  // ---- 成績 ----
  function part(st, a) { // 某一步的球 -> 進度
    let m = 0, run = 0, pts = 0; a.forEach((q, i) => { if (q.m) { m++; run++; pts += st.money && i % 5 === 4 ? 2 : 1; } else run = 0; }); const x = a.length - m, foe = st.pro ? st.pro - m + x : 0;
    let ok = false; if (st.row) { let r = 0; for (const q of a) { r = q.m ? r + 1 : 0; if (r >= st.row) ok = true; } } else ok = st.n ? m >= st.n : st.shots ? a.length >= st.shots : st.pro ? foe <= 0 || foe >= 10 : st.lives ? x >= st.lives : false;
    return { m, a: a.length, x, run: ok && st.row ? st.row : run, pts, foe, ok, left: st.row ? st.row - run : st.n ? st.n - m : st.shots ? st.shots - a.length : 0 };
  }
  function tally(p, shots, steps = build(p)) { const by = steps.map((s, i) => part(s, shots.filter(q => q.z === i))), sum = k => by.reduce((x, b) => x + b[k], 0); return { by, steps, m: sum('m'), a: sum('a'), pts: sum('pts'), t: Math.round(p.t || 0), win: steps.some((s, i) => s.pro && by[i].ok && by[i].foe <= 0) }; }
  const same = (a, b) => a.k === b.k && a.id === b.id && ['n', 'r', 't'].every(k => (a.o[k] ?? 0) === (b.o[k] ?? 0));
  function best(p, player, not) { const g = GAMES[p.id]; let top = null; for (const s of Store.list()) if (s.play?.end && !s.play.part && s.id !== not && s.player === player && same(s.play, p)) { const v = g.score(tally(s.play, s.shots)); if (v[0] !== 999 && (!top || (g.low ? v[0] < top[0] : v[0] > top[0]))) top = v; } return top; }

  // ---- 建議時間：每種球大約幾秒、幾成會進。自己投過 20 球以上就用自己的命中率 ----
  function rates(player) {
    const z = { three: [0, 0], mid: [0, 0] }; let n = 0; for (const s of Who.all()) { if (s.player !== player || n > 600) continue; const c = COURTS[s.court] || COURTS.fiba; for (const q of s.shots) if (q.x != null && Math.hypot(q.x, q.y) > RA) { n++; const r = z[isThree(c, q.x, q.y) ? 'three' : 'mid']; r[0] += q.m; r[1]++; } }
    const get = (k, d) => z[k][1] >= 20 ? Math.max(.2, Math.min(.85, z[k][0] / z[k][1])) : d; return { three: get('three', .33), mid: get('mid', .42), own: z.three[1] >= 20 || z.mid[1] >= 20 };
  }
  function minutes(p, player = Store.cfg.player) {
    const r = rates(player), slow = LEVEL[cat(p).lv].slow; let t = 0;
    for (const s of build(p)) {
      if (s.rest || s.secs) { t += s.rest || s.secs; continue; }
      const [q, sec] = /^w/.test(s.how) ? [.6, 8] : /^f[12d]$/.test(s.how) ? [.42, 9] : s.how === 'say' ? [.5, 10] : s.how === 'form' ? [.85, 5] : s.how === 'ft' ? [.65, 9] : s.how === 'r' || s.how === 'l' || s.sp === 'rim' ? [.7, 8] : s.alt?.[0] === 'lb' ? [.6, 7] : s.r === 'deep' ? [Math.max(.15, r.three - .07), 13] : s.r === 'three' ? [s.how ? Math.max(.15, r.three - .04) : r.three, 11] : /^(p|sb|hop)/.test(s.how) ? [Math.max(.2, r.mid - .05), 11] : [r.mid, 9];
      t += 6 + sec * slow * (s.row ? Math.min(400, (q ** -s.row - 1) / (1 - q)) : s.shots || s.n / q); // 換位置約 6 秒
    }
    const m = t / 60, f = x => Math.max(5, Math.round(x / 5) * 5), a = f(m * .85), b = f(m * 1.15); return { m, own: r.own, text: a === b ? _(`about ${a} min`, `約 ${a} 分鐘`) : _(`${a}–${b} min`, `${a}–${b} 分鐘`) };
  }
  // 今天適合哪種強度：看最近兩天和這週練了多少
  function advise(player = Store.cfg.player) {
    const h48 = Date.now() - 48 * 36e5, wk = Date.now() - 7 * 864e5, a = Who.all().filter(s => s.player === player && s.start > wk), lv = s => s.play?.k === 'plan' && s.play.end ? cat(s.play).lv : 0, two = a.filter(s => s.start > h48), n = two.reduce((x, s) => x + s.shots.length, 0), wn = a.reduce((x, s) => x + s.shots.length, 0);
    if (two.some(s => lv(s) === 3)) return [1, _('You did a hard one in the last two days.', '你這兩天練過高強度，今天放鬆投就好。')]; if (n >= 250) return [1, _(`You took ${n} shots in the last two days.`, `你這兩天已經投了 ${n} 球，今天放鬆投就好。`)];
    if (wn < 60) return [n ? 2 : 1, n ? _('You’re warming back up this week.', '這週剛開始練，先從中等強度開始。') : _('It’s been a quiet week. Start light and build up.', '這週還沒怎麼投，先從輕鬆的開始。')];
    if (a.some(s => lv(s) === 2) && a.filter(s => lv(s) === 3).length < 2) return [3, _('You’ve been keeping up and had time to recover.', '這週有穩定在練，也有休息到，可以拚一次。')]; return [2, _('You’re shooting regularly this week.', '這週有在投，中等強度剛好。')];
  }
  function weak(player = Store.cfg.player) {
    const z = {}; for (const s of Who.all()) if (s.player === player && s.start > Date.now() - 60 * 864e5) { const c = COURTS[s.court] || COURTS.fiba; for (const q of s.shots) if (q.x != null) { const o = z[zoneOf(c, q.x, q.y)] ||= { m: 0, n: 0 }; o.n++; o.m += q.m; } }
    const gap = ([k, o]) => o.m / o.n - (HOT[k === 'rim' ? 'rim' : 'lm rm le re'.includes(k) ? 'mid' : 'three'][0]); return Object.entries(z).filter(e => e[1].n >= 5).sort((a, b) => gap(a) - gap(b)).slice(0, 3).map(([k, o]) => ({ k, ...o }));
  }

  // ---- 說話：用手機內建的語音，聲音從目前接的耳機或喇叭出來 ----
  const syn = self.speechSynthesis; let held = null, timer = 0;
  const on = () => Store.cfg.talk !== 0;
  function talk(t, force) {
    if (!t || !syn || !(force || on())) return; clearTimeout(timer); const u = held = new SpeechSynthesisUtterance(t), busy = syn.speaking || syn.pending; u.lang = _('en-US', 'zh-TW'); u.rate = 1.05; if (busy) syn.cancel(); // 只講最新的，不要排隊
    if (busy) timer = setTimeout(() => syn.speak(u), 80); else syn.speak(u);
  }
  const hush = () => { clearTimeout(timer); syn?.cancel(); };
  const noVoice = () => { const v = syn?.getVoices?.() || []; return !syn || v.length > 0 && !v.some(q => q.lang.slice(0, 2).toLowerCase() === _('en', 'zh')); };
  function tone(L, f, len = .16) { const a = L.audio; if (!a || !on()) return; const o = a.createOscillator(), g = a.createGain(), t = a.currentTime; o.frequency.value = f; g.gain.setValueAtTime(.4, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(g).connect(a.destination); o.start(t); o.stop(t + len); }

  // ---- 練習中 ----
  let next = null;
  function begin(L) { // 開始拍攝或手動計數時接上
    const p = next; next = null; if (!p) return; L.c = { p: { ...p, t: 0, end: 0 }, steps: build(p), i: -1, got: new Map(), ok: new Set(), now: 0, last: performance.now(), quiet: 0, off: 0 }; L.s.play = L.c.p;
    $('#live').classList.add('co'); $('#stage').insertAdjacentHTML('beforeend', `<div id="co"><div class="ct"><p id="coN" class="mut"></p><p id="coT"></p></div><b class="num" id="coP"></b><div id="coD" aria-hidden="true"></div><div class="cb"><button id="coR">${_('Say again', '再說一次')}</button><button id="coS">${_('Skip', '跳過')}</button><button id="coV" aria-pressed="${on()}">${on() ? _('Coach on', '教練語音開') : _('Coach off', '教練語音關')}</button></div></div>`);
    $('#co').onpointerdown = e => e.stopPropagation(); $('#coR').onclick = () => talk(now(L), true); $('#coS').onclick = () => { if (L.c.i >= 0 && !L.c.fin) go(L, _('Skipped. ', '跳過。')); };
    $('#coV').onclick = e => { Store.cfg.talk = on() ? 0 : 1; Store.saveCfg(); e.target.textContent = on() ? _('Coach on', '教練語音開') : _('Coach off', '教練語音關'); e.target.setAttribute('aria-pressed', on()); on() ? talk(now(L)) : hush(); }; paint(L);
  }
  const prog = (C, i = C.i) => part(C.steps[i], [...C.got].filter(e => e[1].i === i).map(e => e[0]));
  const turn = (st, q) => st.alt ? st.alt[q.a % 2] : null;
  const left = (st, q) => st.pro ? _(`Score ${q.foe}.`, `現在 ${q.foe} 分。`) : st.lives ? _(`${q.m} made, ${st.lives - q.x} ${st.lives - q.x === 1 ? 'life' : 'lives'} left.`, `進了 ${q.m} 球，還有 ${st.lives - q.x} 條命。`) : st.secs ? _(`${q.m} made.`, `進了 ${q.m} 球。`) : st.money ? (q.left === 1 ? _('Last ball, worth two.', '最後一球，算兩分。') : _(`${q.left} balls left.`, `還有 ${q.left} 球。`)) : st.row ? _(`${q.left} more in a row.`, `再連進 ${q.left} 球。`) : _(`${q.left} to go.`, `還差 ${q.left} 球。`);
  function now(L) { // 現在該做什麼，一句話
    const C = L.c, st = C.steps[C.i]; if (C.fin) return C.fin.text; if (!st) return ''; if (st.rest || st.ready) { const n = C.steps[C.i + 1], s = Math.max(1, Math.ceil(C.until - C.now)); return `${title(st)}${_(`, ${s} seconds left.`, `，還有 ${s} 秒。`)}${n ? _(' Next: ', '下一個，') + full(n) : ''}`; }
    const q = prog(C), t = turn(st, q); return q.a ? `${title(st)}${_('. ', '。')}${left(st, q)}${t ? _(` Now the ${NAME[t][0]}.`, `現在${NAME[t][1]}。`) : ''}` : full(st);
  }
  function enter(L, i, pre = '') {
    const C = L.c, st = C.steps[i]; C.i = i; C.quiet = 0; C.heard = C.now; C.beeped = 0; if (!st) return finish(L, pre); const len = st.rest || st.ready || st.secs; C.until = len ? C.now + len : 0; C.len = len;
    if (st.rest || st.ready) { const n = C.steps[i + 1]; talk(`${pre}${st.rest ? _(`Rest ${st.rest} seconds.`, `休息 ${st.rest} 秒。`) : _(`Starting in ${st.ready} seconds.`, `${st.ready} 秒後開始。`)}${n ? _(' Next: ', '下一個，') + full(n) : ''}`); }
    else { const q = prog(C), t = turn(st, q); talk(`${pre}${i && !pre ? _('Next: ', '下一個，') : ''}${q.a ? `${title(st)}${_('. ', '，')}${left(st, q)}` : full(st)}${t ? _(` Start at the ${NAME[t][0]}.`, `先投${NAME[t][1]}。`) : ''}`); }
    if (L.src === 'manual') { const q = C.steps[i], z = targets(COURTS[L.s.court], q)[0]; L.spot = z && !q.alt ? z.map(v => +v.toFixed(2)) : null; Live.court(); } paint(L);
  }
  // 換點時報剛才那個點的成績。同一個點連著好幾步（例如每點六球）就等離開那個點再一起報
  const spot = s => s.rest || s.ready ? null : [s.sec, s.from || s.sp || (s.alt || []).join(), s.r && !s.from && s.how == null && s.sec == null ? s.r : '', s.m || ''].join('|');
  const spotName = s => { const n = s.from || s.how !== 'form' && s.how !== 'ft' && s.sp; return n ? _(cap(NAME[n][0]), NAME[n][1]) : s.how === 'form' ? _(`${s.m} m`, `離籃框 ${s.m} 公尺`) : s.how === 'ft' ? _('Free throws', '罰球') : s.how === 'say' ? s.tx : s.alt ? _(`${cap(NAME[s.alt[0]][0])} and ${NAME[s.alt[1]][0]}`, `${NAME[s.alt[0]][1]}和${NAME[s.alt[1]][1]}`) : _('This part', '這一段'); };
  function report(C, i) {
    const k = C.steps[i] && spot(C.steps[i]); if (!k || new Set(C.steps.map(spot).filter(Boolean)).size < 2) return ''; let from = i; while (from && spot(C.steps[from - 1]) === k) from--;
    if (C.steps[i + 1] && spot(C.steps[i + 1]) === k) return ''; const a = [...C.got].filter(e => e[1].i >= from && e[1].i <= i).map(e => e[0].m), m = a.reduce((x, y) => x + y, 0);
    return a.length ? _(`${spotName(C.steps[i])}: ${m} of ${a.length}, ${pct(m, a.length)}. `, `${spotName(C.steps[i])} ${a.length} 投 ${m} 中，${pct(m, a.length)}。`) : '';
  }
  const go = (L, pre, done = '') => enter(L, L.c.i + 1, pre + (report(L.c, L.c.i) || done));
  // 每次紀錄有變（新的一球、改判、復原）都會來這裡對一次
  function sync(L) {
    const C = L.c; if (!C || L.ending) return; if (C.i < 0) { if (!L.s.shots.length) return; enter(L, C.steps[0].ready ? 1 : 0); }
    const court = COURTS[L.s.court], a = L.s.shots; let say = '', free = '', late = '', back = -1, touched = false;
    const check = i => { if (C.ok.has(i) && !prog(C, i).ok) { C.ok.delete(i); back = i; } };
    for (const [s, e] of C.got) { if (e.home !== L.s) continue; if (!a.includes(s)) { C.got.delete(s); if (e.i >= 0) { touched = true; check(e.i); say ||= _('Undone. ', '取消一球。'); } } else if (e.m !== s.m) { e.m = s.m; if (e.i >= 0) { touched = true; check(e.i); say = s.m ? _('Changed to a make. ', '改判進球。') : _('Changed to a miss. ', '改判沒進。'); } } }
    for (const s of a) {
      if (C.got.has(s)) continue; const e = { i: -1, m: s.m, home: L.s }; C.got.set(s, e); const age = L.src === 'camera' && !s.h ? Math.max(0, performance.now() / 1000 - (L.recT || 0) - s.t) : 0, rel = C.now - age;
      let i = C.i; if (C.timed && rel < C.timed.end && rel > C.timed.end - 8) i = C.timed.i; // 時間到之前就出手的球要算
      const st = C.steps[i]; if (!st || st.rest || st.ready || i === C.i && C.fin) continue;
      if (s.x != null && !s.h && !s.g && C.off < 3) { if (!onSpot(court, st, s)) { if (++C.off < 3) { C.heard = C.now; talk(st.sp || st.alt ? _(`That one doesn’t count. Go to: ${title(st)}.`, `這球不算，位置是${title(st)}。`) : _(`That one doesn’t count. Shoot a ${RANGE[st.r][0]}.`, `這球不算，要投${RANGE[st.r][1]}。`)); continue; } free = _('I’ll stop checking your spot. ', '接下來不檢查位置，每球都算。'); } else C.off = 0; }
      if (s.x == null && st.sp && !s.h) { [s.x, s.y] = at(court, st.sp, st.r).map(v => +v.toFixed(2)); s.g = 1; } // 鏡頭看不出站位時，用教練指定的位置
      e.i = s.z = i; touched = true; if (i !== C.i) late = report(C, i); else say = s.m ? _('Good. ', '進。') : st.row && prog(C, i).a > 1 ? _('Miss. Start over. ', '沒進，重新數。') : _('Miss. ', '沒進。'); C.heard = C.now; C.quiet = 0;
    }
    say = free + say; if (!touched) return; if (back >= 0) { C.fin = null; return enter(L, back, say); }
    if (late && !C.fin) { talk(_('One more counted. ', '最後一球也算。') + late + now(L)); return paint(L); }
    const st = C.steps[C.i]; if (!st || st.rest || st.ready || C.fin) return paint(L); const q = prog(C); if (q.ok) { C.ok.add(C.i); return go(L, say, st.pro || st.lives || C.i === C.steps.length - 1 ? '' : _('Done. ', '完成。')); }
    if (!st.secs) { const t = turn(st, q); talk(say + left(st, q) + (t ? _(` Now the ${NAME[t][0]}.`, `換${NAME[t][1]}。`) : '')); } else if (say) talk(say + left(st, q)); paint(L);
  }
  function finish(L, pre = '') {
    const C = L.c, p = C.p; p.t = Math.round(C.now); p.end = [...C.steps.keys()].every(i => C.ok.has(i) || C.steps[i].rest || C.steps[i].ready || C.steps[i].secs && C.ran?.has(i)) ? 1 : 0;
    C.fin = { at: C.now + (C.timed && C.now - C.timed.end < 1 ? 3 : 0), pre, text: '' }; paint(L); tick(L);
  }
  function wrap(L) {
    const C = L.c, p = C.p, T = tally(p, [...C.got.keys()], C.steps); let t = p.k === 'game' ? _('Game over. ', '遊戲結束。') : _('Workout complete. ', '課表完成。');
    if (p.k === 'game' && p.end) { const v = GAMES[p.id].score(T), b = best(p, L.s.player, L.s.id); t += v[1] + _('. ', '。') + (v[0] !== 999 && (!b || (GAMES[p.id].low ? v[0] < b[0] : v[0] > b[0])) ? b ? _('New record! ', '破紀錄了！') : '' : b ? _(`Your best is ${b[1]}. `, `最佳紀錄是${b[1]}。`) : ''); }
    t += _(`${T.m} of ${T.a} made, ${pct(T.m, T.a)}.`, `${T.a} 投 ${T.m} 中，命中率 ${pct(T.m, T.a)}。`); C.fin.text = t; C.fin.close = C.now + 11; talk(C.fin.pre + t); paint(L);
  }
  // 每 0.25 秒一次。暫停或重新找籃框時，倒數也停
  function tick(L) {
    const C = L.c; if (!C || L.ending) return; const n = performance.now(), dt = Math.min(1, (n - C.last) / 1000); C.last = n;
    if (!L.run) { if (L.src === 'camera' && L.began && C.i >= 0 && C.where !== L.step) { if (L.step === 'find') talk(_('Hold on, the camera moved. Looking for the hoop again.', '等一下，鏡頭動到了，正在重新找籃框。')); if (L.step === 'tap') talk(_('I can’t find the hoop. Please check the phone.', '找不到籃框，請去看一下手機。')); C.where = L.step; } return paint(L); }
    if (C.where && C.where !== 'run') { C.where = 'run'; C.heard = C.now; talk(_('OK, keep going. ', '好了，繼續。') + now(L)); } C.now += dt; C.p.t = Math.round(C.now);
    if (C.i < 0) return enter(L, 0, `${_(...cat(C.p).name)}${_('. ', '。')}`); if (C.fin) { if (!C.fin.text) { if (C.now >= C.fin.at) wrap(L); } else if (C.now > C.fin.close) return Live.finish(); return paint(L); }
    const st = C.steps[C.i];
    if (C.until) {
      const s = Math.ceil(C.until - C.now); if (s <= 3 && s > 0 && C.beeped !== s) { C.beeped = s; tone(L, 700); } if (s === 10 && C.len >= 25 && C.ten !== C.i) { C.ten = C.i; talk(st.rest && C.steps[C.i + 1] ? _('Ten seconds. Go to: ', '剩 10 秒，走到定位：') + title(C.steps[C.i + 1]) : _('Ten seconds left.', '剩 10 秒。')); }
      if (C.now >= C.until) { tone(L, 1050, .5); if (st.secs) { C.timed = { i: C.i, end: C.now }; (C.ran ||= new Set()).add(C.i); } go(L, st.secs ? _('Time. ', '時間到。') : _('Go! ', '開始！')); return; }
    } else if (C.now - C.heard > 25 + 15 * C.quiet && C.quiet < 4) { C.quiet++; C.heard = C.now; talk(now(L)); } // 一陣子沒動靜就再提醒一次
    paint(L);
  }
  function paint(L) {
    const C = L.c, e = $('#co'); if (!e) return; e.hidden = L.src !== 'manual' && L.step !== 'run' && !(L.began && L.step === 'find'); if (e.hidden) return; const st = C.steps[C.i], put = (id, t) => { const x = $(id); if (x.textContent !== t) x.textContent = t; }, F = C.fin;
    put('#coN', `${_(...cat(C.p).name)}${st && C.steps.length > 1 && !F ? _(` · step ${C.i + 1} of ${C.steps.length}`, ` · 第 ${C.i + 1} 步，共 ${C.steps.length} 步`) : ''}`); $('#coS').hidden = C.i < 0 || !!F;
    if (F) { put('#coT', F.text || _('Counting the last shot…', '正在算最後一球…')); put('#coP', F.close ? _(`Saving in ${Math.max(0, Math.ceil(F.close - C.now))}`, `${Math.max(0, Math.ceil(F.close - C.now))} 秒後儲存`) : ''); $('#coP').classList.add('sm'); $('#coD').innerHTML = ''; return; }
    $('#coP').classList.remove('sm'); if (!st) { put('#coT', full(C.steps[0].ready ? C.steps[1] : C.steps[0])); put('#coP', ''); return; }
    const q = prog(C), s = C.until ? Math.max(0, Math.ceil(C.until - C.now)) : 0, nx = C.steps[C.i + 1], t = turn(st, q);
    put('#coT', st.rest || st.ready ? `${title(st)}${nx ? _('. Next: ', '，下一個：') + title(nx) : ''}` : t ? `${title(st)}${_('. Now: ', '，現在：')}${_(...NAME[t])}` : title(st));
    put('#coP', st.rest || st.ready ? String(s) : st.secs ? `${s}″ · ${q.m}` : st.pro ? String(q.foe) : st.lives ? `${q.m} · ${'♥'.repeat(Math.max(0, st.lives - q.x))}` : st.shots ? `${q.a}/${st.shots}` : st.row ? `${q.run}/${st.row}` : `${q.m}/${st.n}`);
    const d = C.steps.length > 1 ? C.steps.map((x, i) => x.rest || x.ready ? '' : `<i class="${i === C.i ? 'c' : C.ok.has(i) || C.ran?.has(i) ? 'd' : i < C.i ? 'k' : ''}"></i>`).join('') : ''; if (C.dots !== d) $('#coD').innerHTML = C.dots = d;
  }
  // 換鏡頭時前面那段會先存成一次練習
  const moved = L => { if (L.c) { L.c.p.part = 1; L.s.play = L.c.p = { ...L.c.p }; } };

  // ---- 頁面 ----
  const pageOf = k => k === 'game' ? 'games' : 'plans', tagOf = l => `<span class="tag" style="background:${LEVEL[l].c};color:#fff">${_(...LEVEL[l].name)}</span>`;
  const home = () => `<div class="band" style="padding-bottom:0"><div class="in two gp">${[['games', _('Shooting games', '投籃遊戲'), _('Five spots, three-point contest, beat the clock and more', '五點挑戰、三分大賽、限時搶分等 6 種')], ['plans', _('Coached workouts', '語音課表'), _('Follow the voice in your earphones, from easy to hard', '戴上耳機跟著教練練，分輕鬆、中等、高強度')]].map(([k, n, t]) => `<a class="card" href="#${k}"><b>${n}</b><small class="mut">${t}</small></a>`).join('')}</div></div>`;
  const last = p => { const s = Store.list().find(s => s.play?.k === p.k && s.play.id === p.id && s.play.o.u === p.o.u && s.player === Store.cfg.player); return s ? s.start : 0; };
  function page(V, U, k) {
    const game = k === 'game', [lv, why] = game ? [] : advise(), row = (id, x, o = {}) => { const p = { k, id, o }, b = game && best(p, Store.cfg.player), t = !game && id !== 'weak' ? minutes(p).text : '', w = last(p); return `<button class="row" data-id="${id}" ${o.u ? `data-u="${h(o.u)}"` : ''}><div><p><b>${h(_(...x.name))}</b></p><small class="mut">${game ? _(...x.text(p.o)) : x.own ? h(o.it.filter(q => q.a !== 'rest').map(itemName).join(_('; ', '、'))) : _(...x.text)}</small>${w && !game ? `<small class="mut">${_('Last done ', '上次練：')}${U.when(w)}</small>` : ''}</div><div style="text-align:right">${game ? b ? `<small class="mut">${_('Best', '最佳')}</small><b>${b[1]}</b>` : '' : `<b style="white-space:nowrap">${t}</b>`}</div></button>`; };
    V.innerHTML = `<div class="band"><div class="in" style="max-width:820px"><h1>${game ? _('Shooting games', '投籃遊戲') : _('Coached workouts', '語音課表')}</h1><p class="mut" style="margin-top:8px;max-width:60ch">${game ? _('Pick a game and shoot. The phone counts makes and tells you out loud where to go next.', '選一個遊戲就能開始。手機會自己算進球，並用語音告訴你下一個位置。') : _('Wear earphones and follow the voice. It tells you where to stand, what to shoot, how many are left and when to rest.', '戴上耳機跟著做就好。教練會說站哪裡、投什麼、還差幾球、什麼時候休息。')}</p>
    ${game ? `<section class="sec">${Object.entries(GAMES).map(e => row(...e)).join('')}</section>` : `<div class="card" style="margin-top:22px"><p><b>${_('Today, go for: ', '今天建議：')}</b>${tagOf(lv)}</p><p class="mut" style="margin-top:6px">${why}</p></div>
    <section class="sec"><h2>${_('My workouts', '我的課表')}</h2><p class="mut sm">${_('Build your own and the voice coaches you through it, just like the others.', '自己編的課表，耳機也會一步一步帶你練。')}</p>${mine().map(q => row('own', cat(playOf(q)), playOf(q).o)).join('')}<div class="acts" style="margin-top:14px"><button id="mk">${_('Build a workout', '新增課表')}</button></div></section>
    <section class="sec"><h2>${_('Work on one skill', '專練一項')}</h2>${Object.entries(PLANS).filter(e => e[1].focus).map(e => row(...e)).join('')}</section>${[1, 2, 3].map(l => { const q = LEVEL[l]; return `<section class="sec"><h2 style="margin-bottom:6px">${tagOf(l)}</h2><p>${_(`Effort ${q.effort} out of 10. ${q.feel[0]}.`, `用力程度 ${q.effort} 分（滿分 10 分），${q.feel[1]}。`)}</p><p class="mut sm">${_(`Rest ${q.rest} seconds between parts. ${q.often[0]}.`, `每段之間休息 ${q.rest} 秒。${q.often[1]}。`)}</p>${Object.entries(PLANS).filter(e => e[1].lv === l && !e[1].focus).map(e => row(...e)).join('')}</section>`; }).join('')}<p class="mut sm" style="margin-top:20px">${_('Times are estimates for shooting alone and getting your own rebounds', '時間是一個人投、自己撿球的估計')}${rates(Store.cfg.player).own ? _(', based on your own shooting percentage.', '，依你自己的命中率計算。') : _('. They switch to your own shooting percentage once you have 20 located shots.', '。有 20 球以上的站位紀錄後，會改用你自己的命中率計算。')} ${_('Effort levels are general guidance. Stop if something hurts.', '強度是一般建議，身體不舒服就先停。')}</p>`}</div></div>`;
    V.querySelectorAll('[data-id]').forEach(b => b.onclick = () => { const q = b.dataset.u && mine().find(q => q.id === b.dataset.u); setup(U, q ? playOf(q) : { k, id: b.dataset.id, o: {} }); }); if ($('#mk')) $('#mk').onclick = () => edit();
  }
  function setup(U, p) {
    const d = $('#dlg'), x = cat(p), game = p.k === 'game'; if (p.id === 'weak') { const w = weak(); if (!w.length) return toast(_('Take at least 5 shots from one area first, so there’s something to work on.', '先在同一區投 5 球以上，才看得出哪裡要補強。')); p.o.w = w.map(z => z.k); }
    if (x.focus) p.o.h = Store.cfg.players.find(q => q.id === Store.cfg.player)?.hand === 'l' ? 'r' : 'l';
    const opt = (id, name, a, v) => `<h3 class="oh">${name}</h3>${U.seg(id, a, String(v))}`;
    const draw = () => {
      const l = game ? null : LEVEL[x.lv], top = game && best(p, Store.cfg.player), t = game ? null : minutes(p), step = s => { const q = s.steps, sum = k => q.reduce((v, z) => v + (z[k] || 0), 0); return q.some(z => z.row) ? _(`${q.length > 1 ? 'every step ' : ''}in a row: ${[...new Set(q.map(z => z.row))].join(', ')}`, `${q.length > 1 ? '每步' : ''}連進 ${[...new Set(q.map(z => z.row))].join('、')} 球`) : sum('secs') ? U.dur(sum('secs')) : sum('shots') ? _(`${sum('shots')} shots`, `投 ${sum('shots')} 球`) : _(`${sum('n')} makes`, `投進 ${sum('n')} 球`); };
      d.innerHTML = `<div class="hd"><h2>${h(_(...x.name))}</h2>${l ? tagOf(x.lv) : ''}</div><p style="margin-top:8px">${_(...(game ? x.text(p.o) : x.text))}</p>${top ? `<p class="mut" style="margin-top:6px">${_('Your best: ', '最佳紀錄：')}${top[1]}</p>` : ''}
      ${l ? `<div class="stats s pl"><div><b class="num">${t.text.replace(/^(about|約) |( min| 分鐘)$/g, '')}</b>${_('minutes, suggested', '建議分鐘數')}</div><div><b class="num">${l.effort}</b>${_('effort out of 10', '用力程度（滿分 10）')}</div><div><b class="num">${(x.own ? p.o.it.reduce((v, q) => v + (q.a === 'rest' ? q.v : 0), 0) : rests(p)) || '–'}</b>${x.own ? _('seconds of rest in all', '休息總秒數') : _('seconds of rest', '休息秒數')}</div></div><p class="mut sm">${_(l.feel[0], l.feel[1])}${_('. ', '。')}${_(l.often[0], l.often[1])}${_('.', '。')}</p><ol class="ps">${x.secs(p.o).filter(s => !s.rest).map(s => `<li><span>${h(_(...s.name))}${p.id === 'weak' && s.steps.length === p.o.w.length && s.steps[0].how == null ? _(': ', '：') + p.o.w.map(z => zname(z)).join(_(', ', '、')) : ''}</span><span class="mut">${step(s)}</span></li>`).join('')}</ol>` : ''}
      ${x.n ? opt('on', _('Makes at each spot', '每點投進幾球'), x.n.map(n => [String(n), String(n)]), N(p.o)) : ''}${x.t ? opt('ot', _('Time', '時間'), x.t.map(n => [String(n), span(n)]), p.o.t || 60) : ''}${x.r ? opt('or', _('Distance', '距離'), [['three', _('Threes', '三分')], ['mid', _('Mid-range', '中距離')]], R(p.o)) : ''}${l && !x.own ? opt('os', _('Rest between parts', '每段休息'), [0, 30, 45, 60].map(n => [String(n), n ? _(`${n} s`, `${n} 秒`) : _('None', '不休息')]), rests(p)) : ''}
      <div class="est" style="margin:18px 0 0"><p>${noVoice() ? _('This device has no English voice installed, so the coach may be silent. Instructions still show on screen.', '這台裝置沒有中文語音，教練可能沒有聲音，畫面上還是會顯示指示。') : _('Put on your earphones and test the voice. If it’s silent, turn off silent mode and turn up the volume. Your music gets quieter while the coach talks.', '先戴上耳機試聽。沒聲音的話，請關掉手機的靜音模式並調大音量。教練說話時，音樂會變小聲。')}</p><div class="ctl"><button id="oT">${_('Test the voice', '試聽語音')}</button></div></div>
      ${x.src ? `<p class="mut sm" style="margin-top:12px">${x.adapt ? _('Adapted from ', '改編自 ') : _('From ', '出自 ')}<a href="${x.src}" target="_blank" rel="noopener">${x.by ? _(...x.by) : _('Penfield Basketball’s shooting workout', 'Penfield Basketball 的投籃課表')}</a>${_('. Rest and effort are our suggestions.', '。休息和強度是 hothand 的建議。')}</p>` : ''}
      <div class="acts st"><button class="pri" id="oC">${_('Start with camera', '用鏡頭開始')}</button><button id="oM">${_('Count by hand', '手動計數')}</button>${x.own && mine().some(q => q.id === p.o.u) ? `<button id="oE">${_('Edit', '編輯')}</button>` : ''}<button id="oX">${_('Close', '關閉')}</button></div>`;
      U.onSeg('on', v => { p.o.n = +v; draw(); }); U.onSeg('ot', v => { p.o.t = +v; draw(); }); U.onSeg('or', v => { p.o.r = v; draw(); }); U.onSeg('os', v => { p.o.rest = +v; draw(); });
      const sample = () => talk(_('Coach here. ', '我是你的教練。') + full(build(p).find(s => !s.ready)), true); $('#oT').onclick = sample; $('#oX').onclick = () => d.close(); if ($('#oE')) $('#oE').onclick = () => { d.close(); edit(p.o.u); };
      // 在點擊當下先說一句，iPhone 之後才准網頁自己出聲
      $('#oC').onclick = () => { d.close(); talk(_('OK. Point the camera at the hoop, then tap Start.', '好，把鏡頭對準籃框，再按開始。'), !0); U.start(p); }; $('#oM').onclick = () => { d.close(); talk(_('OK.', '好。'), !0); next = p; Live.manual(); };
    };
    draw(); if (!d.open) d.showModal(); d.scrollTop = 0;
  }
  // 練習頁上的成績
  function result(s) {
    const p = s.play; if (!p || !cat(p)) return ''; const T = tally(p, s.shots), game = p.k === 'game', x = cat(p), st = T.steps, v = game && x.score(T), b = game && best(p, s.player, s.id), rec = v && p.end && !p.part && v[0] !== 999 && b && (x.low ? v[0] < b[0] : v[0] > b[0]);
    const row = (n, q, g) => `<div class="bar"><div><b>${n}</b><span>${q.m}/${q.a}${g ? ` · ${g}` : ''}</span></div><u><i style="width:${q.a ? q.m / q.a * 100 : 0}%;background:var(--c1)"></i></u></div>`;
    let rows = ''; if (game) rows = st.length > 2 ? st.map((q, i) => q.ready ? '' : row(title(q), T.by[i], q.money ? _(`${T.by[i].pts} pts`, `${T.by[i].pts} 分`) : '')).join('') : ''; else { const secs = x.secs(p.o).filter(q => !q.rest); rows = secs.map((q, k) => { const a = st.map((z, i) => z.sec === k && !z.rest ? T.by[i] : null).filter(Boolean); return row(h(_(...q.name)), { m: a.reduce((y, z) => y + z.m, 0), a: a.reduce((y, z) => y + z.a, 0) }); }).join(''); }
    return `<section class="card" style="margin-bottom:28px"><div class="hd"><h2>${h(_(...x.name))}</h2>${game ? '' : tagOf(x.lv)}</div>${v ? `<p class="num" style="font-size:44px;margin:12px 0 8px">${p.end ? v[1] : _('Not finished', '沒有完成')}</p>` : ''}<p class="mut" style="margin-bottom:${rows ? 16 : 0}px">${[!game && (p.end ? _('Completed', '全部完成') : _('Not finished', '沒有全部完成')), rec && _('New record', '破紀錄'), b && _(`Best: ${b[1]}`, `${rec ? '之前最佳' : '最佳紀錄'}：${b[1]}`), _(`Time ${clock(p.t)}`, `用時 ${clock(p.t)}`)].filter(Boolean).join(' · ')}</p>${rows}${kept(st, s.shots)}<div class="acts" style="margin-top:4px"><button id="cA">${_('Go again', '再來一次')}</button><a class="btn" style="background:var(--up);text-decoration:none;display:grid;place-items:center" href="#${pageOf(p.k)}">${game ? _('All games', '其他遊戲') : _('All workouts', '其他課表')}</a></div></section>`;
  }
  // 專練有沒有照著做：鏡頭看得出左右手或動作的球裡，幾球是對的
  function kept(st, shots) {
    const a = shots.filter(q => st[q.z]?.h && (q.f === 0 || q.f === 1)), ok = a.filter(q => q.f === (st[q.z].h === 'r' ? 1 : 0)).length, f = shots.filter(q => /^f[12d]$/.test(st[q.z]?.how) && q.w), up = f.filter(q => q.w === 5).length;
    return [a.length && _(`The hand could be seen on ${a.length} shots. ${ok} used the hand the coach asked for.`, `看得出左右手的 ${a.length} 球裡，${ok} 球用對手。`), f.length && _(`The move could be seen on ${f.length} floater attempts. ${up} were floaters.`, `拋投練習看得出動作的 ${f.length} 球裡，${up} 球是拋投。`)].filter(Boolean).map(t => `<p class="mut sm" style="margin:10px 0">${t}</p>`).join('');
  }

  // ---- 編課表 ----
  let draft = null;
  function edit(id) { const q = id && mine().find(q => q.id === id); if (q) draft = JSON.parse(JSON.stringify(q)); else if (!draft || mine().some(q => q.id === draft.id)) draft = { id: uid('w'), nm: '', lv: 2, it: [] }; location.hash === '#myplan' ? self.route() : location.hash = 'myplan'; }
  function editor(V, U) {
    draft ||= { id: uid('w'), nm: '', lv: 2, it: [] }; const q = draft, old = mine().some(p => p.id === q.id), work = q.it.some(i => i.a !== 'rest'), icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
    V.innerHTML = `<div class="band"><div class="in" style="max-width:820px"><h1>${old ? _('Edit workout', '編輯課表') : _('Build a workout', '新增課表')}</h1><p class="mut" style="margin-top:8px">${_('Add what you want to do, in order. The coach reads every step in your earphones.', '照順序加上要練的項目，練的時候教練會在耳機裡一步一步說。')}</p>
    <label style="margin-top:22px">${_('Name', '名稱')}<input id="yn" maxlength="30" value="${h(q.nm)}" placeholder="${_('Tuesday threes', '週二三分日')}"></label><h3 class="oh">${_('Intensity', '強度')}</h3>${U.seg('yl', [1, 2, 3].map(l => [String(l), _(...LEVEL[l].name)]), String(q.lv))}<p class="mut sm" style="margin-top:8px">${_(`Effort ${LEVEL[q.lv].effort} out of 10. ${LEVEL[q.lv].feel[0]}. ${LEVEL[q.lv].often[0]}.`, `用力程度 ${LEVEL[q.lv].effort} 分（滿分 10 分），${LEVEL[q.lv].feel[1]}。${LEVEL[q.lv].often[1]}。`)}</p>
    <section class="sec"><h2>${_('Steps', '項目')}${work ? `<small class="mut" style="font-weight:400;margin-left:10px">${minutes(playOf(q)).text}</small>` : ''}</h2>${q.it.length ? `<ol class="yi">${q.it.map((i, k) => `<li><button class="row" data-e="${k}"><div><p><b>${h(itemName(i))}</b></p><small class="mut">${itemGoal(i)}</small></div></button><button data-up="${k}" aria-label="${_('Move up', '往上移')}" ${k ? '' : 'disabled'}>${icon('M12 19V6M6 11l6-6 6 6')}</button><button data-dn="${k}" aria-label="${_('Move down', '往下移')}" ${k < q.it.length - 1 ? '' : 'disabled'}>${icon('M12 5v13M6 13l6 6 6-6')}</button></li>`).join('')}</ol>` : `<p class="mut">${_('Nothing yet. Add your first step.', '還沒有項目，先加第一項。')}</p>`}
    <div class="acts"><button id="ya" ${q.it.length > 39 ? 'disabled' : ''}>${_('Add a step', '加一項')}</button><button id="yr" ${work && q.it.length < 40 ? '' : 'disabled'}>${_('Add a rest', '加休息')}</button></div></section>
    <div class="acts" style="margin-top:32px"><button class="pri" id="ys">${_('Save workout', '儲存課表')}</button><button id="yx">${_('Cancel', '取消')}</button>${old ? `<button id="yd">${_('Delete', '刪除')}</button>` : ''}</div></div></div>`;
    const again = () => editor(V, U), move = (k, d) => { const [i] = q.it.splice(k, 1); q.it.splice(k + d, 0, i); again(); $(`[data-${d < 0 ? 'up' : 'dn'}="${k + d}"]`)?.focus(); }, leave = () => { draft = null; location.hash = 'plans'; };
    $('#yn').oninput = e => { q.nm = e.target.value; }; U.onSeg('yl', v => { q.lv = +v; again(); }); $('#ya').onclick = () => item(U, null, i => { q.it.push(i); again(); }); $('#yr').onclick = () => { q.it.push({ a: 'rest', v: LEVEL[q.lv].rest }); again(); };
    V.querySelectorAll('[data-e]').forEach(b => b.onclick = () => item(U, q.it[b.dataset.e], i => { i ? q.it[b.dataset.e] = i : q.it.splice(b.dataset.e, 1); again(); })); V.querySelectorAll('[data-up]').forEach(b => b.onclick = () => move(+b.dataset.up, -1)); V.querySelectorAll('[data-dn]').forEach(b => b.onclick = () => move(+b.dataset.dn, 1));
    $('#ys').onclick = () => {
      if (!q.nm.trim()) { $('#yn').focus(); return toast(_('Give your workout a name.', '先幫課表取個名字。')); } const c = cleanPlan(q); if (!c) return toast(_('Add at least one step first.', '至少要加一個練習項目。'));
      const a = Store.cfg.plans = [...mine()], k = a.findIndex(p => p.id === c.id); k < 0 ? a.unshift(c) : a[k] = c; Store.saveCfg(); leave(); toast(_('Saved. Tap it to start.', '存好了，點一下就能開始練。'));
    };
    $('#yx').onclick = leave; if (old) U.sure($('#yd'), U.again(), () => { Store.cfg.plans = mine().filter(p => p.id !== q.id); Store.saveCfg(); leave(); });
  }
  function item(U, was, done) {
    const d = $('#dlg'), q = was ? { ...was } : { a: 'shot', sp: 'five', r: 'three', g: 'n', v: 5 }, op = (a, v) => a.map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${n}</option>`).join('');
    const draw = () => {
      const A = ACT[q.a], rest = q.a === 'rest'; if (A.sp && !A.sp.includes(q.sp)) q.sp = A.sp[0]; if (!A.sp) delete q.sp; const R = A.r && q.sp !== 'le' && q.sp !== 're' ? A.r.filter(r => r !== 'deep' || q.sp !== 'any') : null; if (R && !R.includes(q.r)) q.r = R[0]; if (!R) delete q.r; if (!rest) q.g ||= 'n';
      d.innerHTML = `<h2>${was ? _('Edit step', '編輯項目') : _('Add a step', '加一項')}</h2><form id="yf" style="display:grid;gap:14px;margin-top:14px"><label>${_('What to do', '練什麼')}<select id="ia">${op(Object.entries(ACT).map(([k, v]) => [k, _(...v.name)]), q.a)}</select></label>${q.a === 'say' ? `<label>${_('The coach will say', '教練要說的話')}<input id="it" maxlength="60" value="${h(q.tx || '')}" placeholder="${_('Spin move from the left, layup', '左側轉身過人，上籃')}"></label>` : ''}
      ${A.sp ? `<label>${/^(p|lay|flo)/.test(q.a) ? _('Start from', '從哪裡開始') : _('Where', '位置')}<select id="is">${op(A.sp.map(s => [s, s === 'five' ? _('All five spots', '五個點都練') : s === 'any' ? _('Anywhere', '不限位置') : _(cap(NAME[s][0]), NAME[s][1])]), q.sp)}</select></label>` : ''}${R ? `<label>${_('Distance', '距離')}<select id="ir">${op(R.map(r => [r, _(cap(RANGE[r][0]), RANGE[r][1])]), q.r)}</select></label>` : ''}
      ${rest ? '' : `<label>${q.sp === 'five' ? _('Goal at each spot', '每個點的目標') : _('Goal', '目標')}<select id="ig">${op(Object.entries(GOAL).map(([k, v]) => [k, _(...v[0])]), q.g)}</select></label>`}<label>${rest ? _('Seconds', '休息幾秒') : _('How many', '數字')}<input id="iv" type="number" inputmode="numeric" min="${rest ? 5 : 1}" max="${rest ? 600 : GOAL[q.g][2]}" step="1" required value="${q.v}"></label>
      <div class="acts" style="margin:0"><button class="pri">${was ? _('Save', '儲存') : _('Add', '加入')}</button><button type="button" id="ih">${_('Hear it', '試聽')}</button>${was ? `<button type="button" id="id">${_('Remove', '移除')}</button>` : ''}<button type="button" id="ix">${_('Cancel', '取消')}</button></div></form>`;
      const on = (id, k) => { if ($(id)) $(id).onchange = e => { q[k] = e.target.value; if (k === 'a') q.v = q.a === 'rest' ? 45 : was?.a === 'rest' || !q.g ? 5 : q.v; if (k === 'g') q.v = GOAL[q.g][1]; draw(); }; }; on('#ia', 'a'); on('#is', 'sp'); on('#ir', 'r'); on('#ig', 'g');
      $('#iv').oninput = e => { q.v = +e.target.value; }; if ($('#it')) $('#it').oninput = e => { q.tx = e.target.value; }; $('#ix').onclick = () => d.close(); if ($('#id')) $('#id').onclick = () => { d.close(); done(null); };
      const bad = () => q.a === 'say' && !(q.tx || '').trim() ? _('Write what the coach should say.', '先寫教練要說的話。') : _('Check the number.', '數字不對，請再看一下。');
      $('#ih').onclick = () => { const c = cleanItem(q); if (!c) return toast(bad()); talk(c.a === 'rest' ? _(`Rest ${c.v} seconds.`, `休息 ${c.v} 秒。`) : full(steps(c)[0]), true); };
      $('#yf').onsubmit = e => { e.preventDefault(); const c = cleanItem(q); if (!c) return toast(bad()); d.close(); done(c); };
    };
    draw(); if (!d.open) d.showModal(); d.scrollTop = 0;
  }
  const wire = (s, U) => { const b = $('#cA'); if (b) b.onclick = () => setup(U, { k: s.play.k, id: s.play.id, o: { ...s.play.o } }); };
  const name = s => s.play && cat(s.play) ? _(...cat(s.play).name) : '';
  // 備份檔不可信，只收認得的欄位
  function clean(p) {
    if (!p || !(p.k === 'game' && Object.hasOwn(GAMES, p.id) || p.k === 'plan' && (p.id === 'own' || Object.hasOwn(PLANS, p.id)))) return null; const o = {}, q = p.o || {}, int = (v, hi) => Number.isInteger(v) && v >= 0 && v <= hi;
    if (int(q.n, 50) && q.n) o.n = q.n; if (int(q.t, 600) && q.t) o.t = q.t; if (int(q.rest, 600)) o.rest = q.rest; if (q.h === 'l' || q.h === 'r') o.h = q.h; if (p.id === 'own') { const c = cleanPlan({ ...q, id: q.u }); if (!c) return null; Object.assign(o, { u: c.id, nm: c.nm, lv: c.lv, it: c.it }); } if (q.r === 'mid' || q.r === 'three') o.r = q.r; if (p.id === 'weak') { o.w = Array.isArray(q.w) ? q.w.filter(z => typeof z === 'string' && Object.hasOwn(ZONE, z)).slice(0, 3) : []; if (!o.w.length) return null; }
    return { k: p.k, id: p.id, o, t: typeof p.t === 'number' && isFinite(p.t) ? Math.max(0, p.t) : 0, end: p.end ? 1 : 0, ...(p.part ? { part: 1 } : {}) };
  }
  return { begin, sync, tick, moved, hush, home, page, result, wire, name, clean, cleanPlan, edit, editor, build, tally, minutes, advise, set next(p) { next = p; }, get next() { return next; } };
})();
