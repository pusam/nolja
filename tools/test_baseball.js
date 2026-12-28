// 별밤 야구 시뮬레이션 시험: 그림(WebGL) 없이 진짜 baseball.js를 가짜 화면에서 돌림. 그림 코드(선수·야구장·장면)는 따로 가짜 그래픽 장치에 그려 봄
// 공 · 수비와 주루 · 규칙 · 화면 흐름 · 키보드 · 패드 · 조이콘(방망이와 던지기를 흉내 낸 몸짓) · 소리 · 기록 · 난이도(사람 흉내) · 막 누르기.  실행: node tools/test_baseball.js
//  test_all.js는 여섯으로 나눠 동시에: node tools/test_baseball.js a (공·규칙·화면·소리) · b (컨트롤러마다 한 판씩, 조이콘 몸짓, 둘이 한 팀) · c (난이도) · f (난이도: 어려움·둘이·더비) · d (그림) · e (막 누르기)
const fs = require('fs'), vm = require('vm'), path = require('path');
const { CLOCK, sound, rng, page, pad } = require('./fake.js'), SIM = require('./joysim.js'), root = path.join(__dirname, '..');
const files = ['shared/store.js', 'shared/audio.js', 'shared/joycon.js', 'shared/pads.js', ...['ball', 'play', 'cast', 'rules', 'hud', 'baseball'].map(n => `games/baseball/${n}.js`)], drawn = ['games/neon/gfx.js', ...['kids', 'park', 'scene'].map(n => `games/baseball/${n}.js`)];
const read = f => new vm.Script(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f }), scripts = files.map(read), drawScripts = () => ['shared/vendor/three.min.js', ...files.slice(0, -2), ...drawn, ...files.slice(-2)].map(read);
console.log('문법 OK');
const part = process.argv[2] || '', on = p => !part || part === p;
let bad = 0, good = 0; const assert = (c, msg) => { if (!c) { bad++; process.exitCode = 1; console.log('❌ ' + msg); } else { good++; console.log('✅ ' + msg); } };
const f2 = v => (v === null || v === undefined ? '-' : (+v).toFixed(2)), pct = v => Math.round(v * 100) + '%';

// ---------- 게임 한 벌 켜기 (난수·시계를 고정) ----------
function boot(o = {}) {
  const dots = { '.bh-count .s i': () => 2, '.bh-count .b i': () => 3, '.bh-count .o i': () => 2, '.bh-row.s0 .balls i': () => 20, '.bh-row.s1 .balls i': () => 20 }, lists = o.lists || {}, P = page({ flag: '__BB_HEADLESS', seed: o.seed || 0x1357ace1, store: o.store || {}, audio: !!o.audio, draw: !!o.draw, many: { ballHud: dots }, lists }), { sb, el, fire } = P;
  const btns = {}; for (const [row, key, vals] of [['modeRow', 'mode', ['2p', '1p']], ['playRow', 'play', ['match', 'team', 'derby']], ['lvRow', 'lv', ['0', '1', '2']], ['innRow', 'inn', ['1', '3', '5']], ['ballRow', 'balls', ['5', '10', '20']], ['qRow', 'q', ['auto', 'high', 'mid', 'low', 'lowest']]]) btns[row] = lists[`#${row} button`] = vals.map(v => { const b = P.mk(row); b.dataset[key] = v; return b; });   // 메뉴의 단추들
  const gpu = P.load(o.draw ? drawScripts() : scripts), N = sb.__BB;
  const X = Object.assign(P, { N, gpu, btns, BB: sb.BB, JC: N.joycon, A: sb.Nolja.audio, PADS: sb.Nolja.pads, down: c => fire('keydown', c), up: c => fire('keyup', c), tap: c => { fire('keydown', c); fire('keyup', c); }, open: id => !el(id).classList.contains('hidden'), text: id => el(id).innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || el(id).textContent,
    step(dt = 1 / 60) { CLOCK.now += dt; N.update(dt); if (o.draw) N.render(dt); N.hudFrame(); }, run(sec, each) { for (let k = Math.round(sec * 60); k > 0; k--) { X.step(); if (each && each() === false) return true; } return false; }, until: (f, sec) => X.run(sec, () => !f()),
    paint(n = 1) { while (n--) for (const f of P.raf.splice(0)) f(CLOCK.now * 1000); },   // 다음 그림 차례를 기다리던 일
    begin(more = {}) { Object.assign(N.settings, { mode: '2p', play: 'match', innings: 1, balls: 5, level: 1, kids: [0, 1], help: [false, false], ring: true }, more); N.startGame(); return N.G; } });
  return X;
}

// ---------- 사람 흉내 (컨트롤러마다) ----------
//  bat(err): 공이 닿는 때에서 err초 어긋나게 휘두름 · pitch(): 공 하나 던짐. tick(): 장면마다 할 일
const KEYS = [{ fast: 'Space', slow: 'KeyE', curve: 'KeyQ', drop: 'KeyR' }, { fast: 'Slash', slow: 'Period', curve: 'Comma', drop: 'KeyM' }];
function hand(X, p, press, release, kinds, r, o = {}) {   // 누르고 떼는 것(키보드 · 패드)으로 하는 사람. all: 컨트롤러 하나를 건네며 둘 몫을 다 함
  const is = q => (o.all ? q >= 0 : q === p); let last = null, at = 0, off = -1, held = null; const b = { swings: 0, pitches: 0, err: o.err === undefined ? 0.03 : o.err, tick() {
    const G = X.N.G; if (off >= 0 && CLOCK.now >= off) { release(held); off = -1; } if (X.N.game.state !== 'play' || X.N.game.demo) return;
    if (is(G.pitHuman) && G.canPitch && G.pt > 0.7 && off < 0) { held = kinds[Math.floor(r() * kinds.length)]; press(held); off = CLOCK.now + 0.15 + r() * 0.7; b.pitches++; }
    if (is(G.batHuman) && G.ph === 'fly') { if (G.pit !== last) { last = G.pit; at = r() < (G.pit.strike ? 0.9 : 0.3) ? G.pit.T + X.BB.ball.gauss(r) * b.err - 0.1 + X.N.lag() : 99; } if (G.ft >= at && off < 0) { at = 99; held = kinds[0]; press(held); off = CLOCK.now + 0.08; b.swings++; } }
  } }; return b;
}
const keyMan = (X, p, r, o) => hand(X, p, k => X.down(KEYS[p][k]), k => X.up(KEYS[p][k]), ['fast', 'slow', 'curve', 'drop'], r, o);
const padMan = (X, p, gp, buttons, r, o) => hand(X, p, i => gp.set(i, 1), i => gp.set(i, 0), buttons, r, o);
// 조이콘: 몸짓을 이어 붙여서 15ms마다 신호를 넣음. 쉬는 동안에도 손은 조금씩 흔들림
let sharedBat = false;   // 조이콘 하나를 둘이 쓰는 시험
const newJc = (kind, player) => ({ player, seat: player, gyro: 0, armed: true, swinging: false, swingStart: 0, peak: 0, peakT: 0, cool: 0, prevBtn: 0, simple: 0, lastReport: 0, lastPow: 0, lastSwingT: -9, ok: true, device: { opened: false }, kind });
function joyMan(X, p, kind, r, o = {}) {
  const jc = newJc(kind, p), hd = o.hand || 1, sm = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }, mix = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u), unit = v => { const n = Math.hypot(...v) || 1; return v.map(q => q / n); }; X.JC.list.push(jc);
  const stand = { bat: SIM.bat(hd, 9)(0), pit: SIM.pitch(9)(0) }; let queue = [], t = 0, role = 'bat', last = null, pose = stand.bat;
  const put = (m, dur) => { queue.push(...SIM.reports(m, dur, { kind })); pose = m(dur); }, wait = dur => { const s = pose, a = r() * 6, b = r() * 6; put(q => { const w = 0.012 * Math.sin(q * 7 + a) * Math.sin(Math.PI * q / dur), y = 0.01 * Math.sin(q * 5 + b) * Math.sin(Math.PI * q / dur); return { top: unit([s.top[0] + w, s.top[1] + y, s.top[2]]), face: s.face, p: s.p }; }, dur); };
  const turnTo = (to, dur) => { const s = pose, up = [0, 0, 1]; put(q => { const u = sm(q / dur), top = unit(mix(s.top, to.top, u).map((v, i) => v + 0.25 * up[i] * Math.sin(Math.PI * u))), f = mix(s.face, to.face, u), d = f[0] * top[0] + f[1] * top[1] + f[2] * top[2]; return { top, face: unit(f.map((v, i) => v - d * top[i])), p: mix(s.p, to.p, u) }; }, dur); };
  const b = { jc, swings: 0, pitches: 0, err: o.err === undefined ? 0.03 : o.err, tick() {
    const G = X.N.G; if (X.N.game.state === 'play' && !X.N.game.demo) {
      const is = q => (o.all ? q >= 0 : q === p), want = is(G.pitHuman) ? 'pit' : 'bat', mine = is(G.batHuman) || sharedBat; if (want !== role) { role = want; queue.length = 0; turnTo(stand[want], 1.3); }
      if (role === 'pit' && want === 'pit' && G.canPitch && G.pt > 0.9 && queue.length < 8 && !X.N.arm.on) { queue.length = 0; const m = SIM.pitch(0.95, { v: 1000 + r() * 800 }); pose = stand.pit; put(m, m.end); b.pitches++; }
      if (role === 'bat' && want === 'bat' && mine && G.ph === 'fly' && G.pit !== last) { last = G.pit; if (r() < (G.pit.strike ? 0.92 : 0.25)) { queue.length = 0; const m = SIM.bat(hd, G.pit.T - G.ft + X.BB.ball.gauss(r) * b.err + X.N.lag(), { v: 1000 + r() * 700, load: 20 + r() * 25, rise: 10 + r() * 30 }); if (m.from > 0) { put(m, m.end); pose = stand.bat; b.swings++; } } }
    }
    if (queue.length < 4) wait(0.24);
  }, feed(t0, t1) { while (t + 0.015 <= t1) { t = Math.max(t + 0.015, t0); CLOCK.now = t; X.JC.report(jc, { reportId: 0x30, data: queue.length ? queue.shift() : SIM.reports(() => pose, 0.015, { kind })[0] }); } }, start() { t = CLOCK.now; } };
  return b;
}
function play(X, men, min = 14, each) {   // 한 판을 끝까지. 돌려주는 값: 걸린 시간(분)과 지나온 장면
  const t0 = CLOCK.now, seen = {}; let ph = ''; for (const m of men) if (m && m.start) m.start();
  for (let i = 0; i < min * 3600 && X.N.game.state === 'play'; i++) { const a = CLOCK.now; for (const m of men) if (m) m.tick(); for (const m of men) if (m && m.feed) m.feed(a, a + 1 / 60); CLOCK.now = a; X.step(); if (X.N.G.ph !== ph) { ph = X.N.G.ph; seen[ph] = (seen[ph] || 0) + 1; } if (each) each(X.N.G); }
  return { min: (CLOCK.now - t0) / 60, seen, G: X.N.G };
}
const total = G => G.stat.reduce((a, s) => a + s.hits + s.k + s.bb, 0);

// ---------- 규칙만 돌리는 사람 흉내 (화면 없이) ----------
//  f 느린 공·빠른 공에 속는 만큼 · e 때의 어긋남(초) · eye 볼을 골라내는 눈 · loft 올려 치는 정도
const ALL = [0, 1, 2, 3, 4, 5, 6, 7], MEN = { 처음: { f: 0.35, e: 0.075, eye: 0.35, loft: [-0.1, 0.5] }, 보통: { f: 0.22, e: 0.05, eye: 0.55, loft: [-0.1, 0.6] }, 고수: { f: 0.12, e: 0.032, eye: 0.75, loft: [0, 0.8] } };
function simulate(BB, o, men, r, each) {   // 경기를 통째로 → { G, min 걸린 시간(분), stuck 안 끝남 }. o.mix: 빠른 공과 느린 공을 번갈아 던짐
  const G = new BB.Game({ rnd: r, ...o }), g = () => BB.ball.gauss(r); let plan = null, n = 0, avg = 1, last = null, threw = 0; const most = 60 * 60 * 40;
  while (G.ph !== 'over' && n++ < most) {
    const bp = G.batHuman, pp = G.pitHuman; if (pp >= 0 && G.canPitch && G.pt > 0.9) { threw++; G.windup(o.mix ? (threw % 2 ? 'fast' : 'slow') : ['fast', 'fast', 'slow', 'left', 'right', 'drop'][Math.floor(r() * 6)]); } if (pp >= 0 && G.ph === 'wind' && !G.wind.out && G.pt > 0.55) G.release({ kind: G.wind.kind, pow: o.mix ? (G.wind.kind === 'fast' ? 0.9 : 0.45) : 0.45 + r() * 0.5, x: (r() - 0.5) * 0.7, h: 0.45 + r() * 0.65 });
    if (bp >= 0 && G.ph === 'fly') { if (G.pit !== last) { last = G.pit; const M = men[bp], fool = Math.max(-0.12, Math.min(0.12, M.f * (avg - G.pit.T))); avg += (G.pit.T - avg) * 0.4; plan = (G.pit.strike ? r() > 0.06 : r() > M.eye) ? { at: G.pit.T + g() * M.e + fool - 0.1, pow: 0.6 + r() * 0.4, loft: M.loft[0] + r() * (M.loft[1] - M.loft[0]) } : null; } if (plan && G.ft >= plan.at) { G.swing({ lead: 0.1, pow: plan.pow, loft: plan.loft }); plan = null; } }
    G.update(1 / 60); if (each) each(G); G.ev.length = 0;
  }
  return { G, min: n / 3600, stuck: n >= most };
}

// ============================================================
// a) 공 · 수비와 주루 · 규칙 · 더비 · 화면 흐름 · 조작 · 소리 · 기록
// ============================================================
if (on('a')) {
  const X0 = boot(), { BB } = X0, BL = BB.ball, R = rng(5), near = (a, b, e = 1e-6) => Math.abs(a - b) <= e, many = (n, f) => Array.from({ length: n }, (_, i) => f(i)), avg = l => l.reduce((a, b) => a + b, 0) / l.length;
  console.log('\n[1] 공');
  {
    const P = (kind, pow, x = 0, h = 0.77) => BL.pitch({ kind, pow, x, h }), kinds = Object.keys(BL.KINDS), at = (p, u) => p.pos(p.T * u);
    assert(kinds.every(k => [0, 0.5, 1].every(w => { const p = P(k, w, 0.2, 0.6), q = p.pos(p.T); return near(q.x, 0.2) && near(q.y, BL.PLANE) && near(q.h, 0.6); })), `공 ${kinds.length}가지가 모두 노린 자리로 들어옴`);
    assert(P('fast', 1).T < P('fast', 0.5).T && P('fast', 0.5).T < P('fast', 0).T && P('slow', 0.5).T > P('left', 0.5).T && P('left', 0.5).T > P('fast', 0.5).T && kinds.every(k => [0, 1].every(w => { const v = P(k, w).kph; return v >= 62 && v <= 165; })), `세게 던질수록 빠르고 느린 공이 가장 느림 (빠른 공 ${P('fast', 0).kph}~${P('fast', 1).kph}km/h · 느린 공 ${P('slow', 0).kph}~${P('slow', 1).kph}km/h)`);
    assert(at(P('left', 0.5), 0.6).x - at(P('fast', 0.5), 0.6).x > 0.2 && at(P('right', 0.5), 0.6).x - at(P('fast', 0.5), 0.6).x < -0.2 && at(P('drop', 0.5), 0.6).h - at(P('fast', 0.5), 0.6).h > 0.15, '휘는 공은 반대쪽에서 돌아 들어오고, 떨어지는 공은 높이 오다가 뚝 떨어짐');
    assert(P('fast', 0.5, 0.29).strike && !P('fast', 0.5, 0.31).strike && !P('fast', 0.5, 0, 0.41).strike && !P('fast', 0.5, 0, 1.13).strike, '스트라이크 존 안팎을 가림');
    const C = (a, o = {}) => BL.contact({ dt: a * 0.095, win: 0.095, pow: 0.8, loft: 0, x: 0, h: 0.77, side: 1, rnd: R, ...o }), ev = (a, o) => avg(many(80, () => C(a, o)).filter(c => !c.foul).map(c => c.ev)), sa = (a, o) => avg(many(80, () => C(a, o)).map(c => c.sa));
    assert(many(60, () => C(0)).every(c => c.sweet && !c.foul) && many(60, () => C(1.2)).every(c => c.foul && !c.miss) && many(60, () => C(1.5)).every(c => c.miss) && C(0, { x: 0.7 }).miss && C(0, { h: 1.5 }).miss, '때가 딱 맞으면 제대로 맞고, 조금 어긋나면 파울, 많이 어긋나거나 공이 멀면 헛스윙');
    assert(sa(-0.6) < -15 && sa(0.6) > 15 && sa(-0.6, { side: -1 }) > 15 && sa(0.6, { side: -1 }) < -15, `빠르면 당겨 치고 늦으면 밀어 침 (오른손 ${Math.round(sa(-0.6))}° · ${Math.round(sa(0.6))}°, 왼손은 반대)`);
    assert(ev(0) > ev(0.5) && ev(0.5) > ev(0.9) && ev(0, { pow: 1 }) > ev(0, { pow: 0.2 }) && avg(many(80, () => C(0, { loft: 0.8 }).la)) > avg(many(80, () => C(0, { loft: -0.6 }).la)) + 12, '잘 맞을수록 · 세게 휘두를수록 멀리, 올려 칠수록 높이');
    const F = (v, la, s = 0) => BL.flight({ ev: v, la, sa: s }), far = F(44, 30), wall = many(40, i => F(30 + i * 0.4, 20)).find(f => f.wall >= 0 && f.hr < 0), soft = F(20, 40), fine = f => { for (let i = 0; i < f.n * 3; i++) if (!Number.isFinite(f.P[i])) return false; return f.n < 60 * 13; };
    assert(far.hr > 0 && BL.show(far.dist) > BL.show(BB.PARK.center) && wall && soft.land > 0 && soft.hr < 0 && soft.wall < 0, `담장을 넘는 공(${BL.show(far.dist)}m) · 담장에 맞고 튀는 공 · 앞에 떨어지는 공`);
    let out = 0; const all = many(500, () => BL.contact({ dt: BL.gauss(R) * 0.05, win: 0.1, pow: R(), loft: R() * 2 - 1, x: (R() - 0.5) * 0.9, h: 0.3 + R(), rnd: R, boost: R() < 0.3 ? 1.075 : 1, side: R() < 0.5 ? -1 : 1 })).filter(c => !c.miss).map(c => BL.flight(c)); for (const f of all) if (f.hr < 0 && !f.foul) for (let i = 0; i < f.n; i++) { const x = f.P[i * 3], y = f.P[i * 3 + 1], a = Math.atan2(x, y); if (BL.inPlay(a) && Math.hypot(x, y) > BL.fence(a) + 0.05) { out++; break; } }
    assert(all.every(fine) && !out, `아무렇게나 친 공 ${all.length}개가 모두 멈추고, 담장을 못 넘은 공이 담장을 뚫지 않음`);
  }

  console.log('\n[2] 수비와 주루');
  {
    const cases = [['빈 베이스', [], 0], ['1루', [1], 0], ['1·2루 1사', [1, 2], 1], ['만루 1사', [1, 2, 3], 1], ['3루 1사', [3], 1], ['1루 2사', [1], 2]], wrong = [], rate = [], kinds = {}; let longest = 0;
    for (const [name, on, outs] of cases) { let n = 0, hits = 0; while (n < 260) {
      const c = BL.contact({ dt: BL.gauss(R) * 0.05, win: 0.1, pow: 0.5 + R() * 0.5, loft: (R() - 0.4) * 0.9, x: (R() - 0.5) * 0.7, h: 0.5 + R() * 0.6, rnd: R }); if (c.miss || c.foul) continue; n++; const p = new BB.Play({ hit: BL.flight(c), runners: on.map(b => ({ id: b, base: b })), batter: 7, outs, skill: n % 3, rnd: R }); let i = 0; while (!p.done && i++ < 1500) p.step(1 / 60); if (!p.done) { wrong.push(name + ' 안 끝남'); continue; }
      const q = p.result, who = [...q.bases.filter(v => v !== null), ...q.runs, ...p.madeOuts.map(m => m.id)]; longest = Math.max(longest, q.t); kinds[q.kind] = (kinds[q.kind] || 0) + 1; if (q.hit) hits++; if (outs + q.outs > 3 || outs + q.outs < 3 && (new Set(who).size !== who.length || who.length !== on.length + 1)) wrong.push(name + ' ' + JSON.stringify(q)); if ([p.ball.x, p.ball.y, p.ball.h, ...p.men.flatMap(m => [m.x, m.y])].some(v => !Number.isFinite(v))) wrong.push(name + ' NaN');
    } rate.push(hits / n); }
    assert(!wrong.length, `맞은 공 ${cases.length * 260}개: 주자가 사라지거나 둘이 되지 않고 모두 끝남 (가장 길어도 ${longest.toFixed(1)}초)${wrong[0] ? ' — ' + wrong.slice(0, 2).join(' / ') : ''}`);
    assert(rate.every(v => v > 0.2 && v < 0.6) && ['single', 'double', 'hr', 'fly', 'ground', 'dp', 'choice', 'slip'].every(k => kinds[k] > 0), `안타가 ${pct(Math.min(...rate))}~${pct(Math.max(...rate))} · 나온 일 ${Object.entries(kinds).map(([k, v]) => k + ' ' + v).join(' ')}`);
  }

  // 공 하나를 정해진 대로: 'strike' 가만히 · 'ball' 볼 · 'miss' 헛스윙 · 'foul' · 'hit' 정해 준 대로 맞음
  const realHit = BL.contact, LATE = { strike: null, ball: null, miss: 0.14, foul: 0.112, hit: 0 }, HOMER = { ev: 44, la: 30, sa: 0 }, WHIFF = ['miss', 'miss', 'miss'];
  const newGame = (o = {}) => new BB.Game({ mode: 'match', innings: 1, level: 1, rnd: rng(o.seed || 9), sides: [{ human: 0, order: ALL }, { human: o.solo ? -1 : 1, order: ALL, off: !!o.off }], ...o });
  function one(G, how, hit) {
    let n = 0; const go = f => { while (f() && G.ph !== 'over' && n++ < 5000) G.update(1 / 60); }; go(() => G.ph !== 'set' || !G.canPitch); if (G.ph === 'over') return '끝'; if (G.pitHuman >= 0) G.release({ kind: 'fast', pow: 0.5, x: how === 'ball' ? 0.75 : 0, h: 0.77, delay: 0.1 }); go(() => G.ph !== 'fly');
    const late = LATE[how]; if (hit) BL.contact = () => ({ foul: false, q: 1, sweet: true, early: false, ...hit }); go(() => { if (late !== null && G.ph === 'fly' && !G.sw && G.ft >= G.pit.T + late - 0.1) G.swing({ lead: G.pit.T + late - G.ft, pow: 0.8 }); return G.ph === 'fly' || G.ph === 'play'; }); BL.contact = realHit; return G.said.text;
  }
  const each = (G, list) => list.map(h => one(G, h)), times = (n, l) => many(n, () => l).flat(), take = (G, k) => G.ev.filter(e => e.k === k);
  console.log('\n[3] 규칙');
  {
    let G = newGame(), t = each(G, ['strike', 'strike', 'strike']); assert(t[2] === '삼진! 가만히 봤어요' && G.outs === 1 && G.strikes === 0 && G.at[0] === 1 && G.stat[0].k === 1, `스트라이크 셋이면 삼진 (${t.join(' → ')})`);
    t = each(G, WHIFF); assert(t[0] === '헛스윙!' && t[2] === '삼진 아웃!' && G.outs === 2, `헛스윙 셋이면 삼진 (${t.join(' → ')})`);
    G = newGame(); t = each(G, ['foul', 'foul', 'foul', 'foul']); assert(t.every(v => v === '파울!') && G.strikes === 2 && G.outs === 0, '파울은 투 스트라이크까지만 쌓임');
    G = newGame(); each(G, times(3, ['ball'])); const three = G.balls; t = one(G, 'ball'); assert(three === 3 && t === '볼넷! 1루로' && G.bases.join() === '0,,' && G.at[0] === 1 && G.balls === 0, '볼 넷이면 1루로');
    each(G, times(8, ['ball'])); const full = G.bases.join(), before = G.score[0]; each(G, times(4, ['ball'])); assert(full === '2,1,0' && before === 0 && G.score[0] === 1 && G.bases.join() === '3,2,1' && G.line[0][0] === 1, `만루에서 볼넷이면 밀어내기 1점 (${full} → ${G.bases.join()})`);
    G.ev.length = 0; each(G, times(16, ['ball'])); const at5 = G.score[0]; for (let i = 0; i < 400 && G.ph !== 'set'; i++) G.update(1 / 60); assert(at5 === 5 && G.half === 1 && G.bases.every(b => b === null) && take(G, 'swap')[0].mercy, '한 회에 5점을 내면 공수 교대');
    G = newGame(); each(G, times(12, ['ball'])); t = one(G, 'hit', HOMER); assert(t === '만루 홈런!!' && G.score[0] === 4 && G.bases.every(b => b === null) && G.stat[0].hr === 1 && G.stat[0].far > 110, `만루 홈런 4점 (${G.stat[0].far}m)`);
    G = newGame(); each(G, times(3, WHIFF)); for (let i = 0; i < 400 && G.ph !== 'set'; i++) G.update(1 / 60); assert(G.half === 1 && G.outs === 0 && G.inn === 1 && G.batHuman === 1 && G.pitHuman === 0, '스리 아웃이면 공수 교대 (치던 사람이 던짐)');
    t = one(G, 'hit', HOMER); for (let i = 0; i < 400 && G.ph !== 'over'; i++) G.update(1 / 60); assert(G.over && G.over.how === '끝내기' && G.over.win === 1 && G.score.join() === '0,1', '마지막 회 말에 앞서면 끝내기');
    G = newGame({ innings: 3 }); Object.assign(G, { inn: 3, score: [0, 2], line: [[0, 0, 0], [2, 0]] }); each(G, times(3, WHIFF)); for (let i = 0; i < 400 && G.ph !== 'over'; i++) G.update(1 / 60); assert(G.over && G.over.how === '말 공격 없이' && G.over.win === 1 && G.line[1].length === 2, '마지막 회 초가 끝났는데 말 팀이 앞서면 거기서 끝');
    G = newGame(); one(G, 'hit', HOMER); each(G, times(6, WHIFF)); for (let i = 0; i < 400 && G.ph !== 'over'; i++) G.update(1 / 60); assert(G.over && G.over.win === 0 && G.score.join() === '1,0' && G.star && G.star.id === 0 && G.star.hr === 1, '초 팀이 앞선 채 끝나면 이김 · 오늘의 별은 홈런 친 선수');
    G = newGame(); each(G, times(6, WHIFF)); for (let i = 0; i < 400 && G.ph !== 'set'; i++) G.update(1 / 60); const ex = [G.inn, G.half, G.bases.join(), G.who, take(G, 'swap').pop().extra]; each(G, times(12, WHIFF)); for (let i = 0; i < 400 && G.ph !== 'over'; i++) G.update(1 / 60); assert(ex.join('|') === '2|0|,2,|3|true' && G.over && G.over.win === -1 && G.over.how === '무승부' && G.inn === 3, `비기면 연장: 2루에 바로 앞 타자를 두고 시작, 두 번 더 해도 비기면 무승부 (${ex.join(' ')})`);
    G = newGame(); for (let i = 0; i < 60 * 44 && G.ph !== 'fly'; i++) G.update(1 / 60); const slow = G.t; G = newGame({ help: [false, true] }); for (let i = 0; i < 60 * 44 && G.ph !== 'fly'; i++) G.update(1 / 60); assert(slow > 40 && slow < 46 && G.t > 6 && G.t < 12, `오래 안 던지면 저절로 던져짐 (${slow.toFixed(0)}초, 아이 도움은 ${G.t.toFixed(0)}초)`);
    G = newGame(); G.update(0.1); const s0 = G.skip(); for (let i = 0; i < 50; i++) G.update(1 / 60); const s1 = G.skip(); G.update(1 / 60); one(G, 'strike'); const s2 = G.skip(); for (let i = 0; i < 30; i++) G.update(1 / 60); const s3 = G.skip(); G.update(1 / 60); assert(!s0 && s1 && !s2 && s3 && G.ph === 'set' && !G.skip(), '소개와 판정 글씨는 단추로 넘길 수 있고, 뜨자마자나 공이 오갈 때는 안 넘어감');
  }
  {   // 수비가 순간 이동하지 않음 · 외야로 빠진 공은 안타 · 아무리 길어도 끝남
    let far = 0, n = 0, clean = 0, lost = 0, force = 0; while (n < 900) { const c = BL.contact({ dt: BL.gauss(R) * 0.05, win: 0.1, pow: 0.5 + R() * 0.5, loft: (R() - 0.4) * 1.2, x: (R() - 0.5) * 0.7, h: 0.5 + R() * 0.6, rnd: R, side: R() < 0.8 ? 1 : -1 }); if (c.miss || c.foul) continue; n++; const p = new BB.Play({ hit: BL.flight(c), runners: [[], [1], [2], [1, 2], [2, 3], [1, 2, 3]][n % 6].map(b => ({ id: b, base: b })), batter: 7, outs: n % 3, skill: n % 3, rnd: R });
      for (let i = 0; !p.done && i < 1500; i++) { const was = p.men.map(m => [m.x, m.y]); p.step(1 / 60); p.men.forEach((m, k) => { far = Math.max(far, Math.hypot(m.x - was[k][0], m.y - was[k][1])); }); } const b = p.legs[0]; if (p.best && p.best.m.i > 5 && !p.air && p.missed !== 'fly' && (b.home || b.base >= 1)) { if (p.madeOuts.some(m => m.force)) force++; else { clean++; if (!p.result.hit) lost++; } } }
    assert(far < 0.6, `베이스를 맡은 수비가 순간 이동하지 않음 (한 장면에 가장 많이 움직인 거리 ${far.toFixed(2)}m)`); assert(clean > 200 && !lost, `외야로 빠진 공으로 1루를 밟으면 늘 안타 (${clean}번, 앞 주자가 밀려서 잡힌 ${force}번은 빼고)`);
    const p = new BB.Play({ hit: BL.flight({ ev: 34, la: 3, sa: 0.3 }), runners: [], batter: 7, outs: 0, skill: 1, rnd: rng(3) }); p.decide = () => { p.asked = false; }; p.can = () => false; p.legs[0].wait = 99; for (let i = 0; !p.done && i < 1800; i++) p.step(1 / 60); assert(p.done && p.t < 21, `주자도 수비도 멈춰 버려도 20초면 끝남 (${p.t.toFixed(1)}초)`);
  }
  {
    let G = newGame(); each(G, times(12, ['ball'])); one(G, 'ball'); each(G, times(3, ['ball'])); const k = G.stat[0].kid[3]; assert(k && k.rbi === 1 && k.hit === 0, '밀어내기 볼넷도 타점');
    const fly = (G, o = {}) => { for (let i = 0; i < 600 && !(G.ph === 'set' && G.canPitch); i++) G.update(1 / 60); G.release({ kind: 'fast', pow: 0.3, x: 0, h: 0.77, delay: 0.1 }); for (let i = 0; i < 300 && G.ph !== 'fly'; i++) G.update(1 / 60); Object.assign(G, o); };
    G = newGame(); fly(G, { tried: true }); for (let i = 0; i < 200 && G.ph === 'fly'; i++) G.update(1 / 60); const early = `${G.said.text} / ${G.said.sub}`; one(G, 'strike'); fly(G, { tried: true }); for (let i = 0; i < 200 && G.ph === 'fly'; i++) G.update(1 / 60); const third = `${G.said.text} / ${G.said.sub}`; assert(early === '스트라이크! / 조금 빨랐어요' && third === '삼진 아웃! / 조금 빨랐어요', `너무 일러서 안 센 스윙도 휘두른 것으로 말해 줌 (${early} · ${third})`);
    // 화면이 0.2초 늦는 TV: 그만큼 늦게 휘두른 것도 기다렸다 셈 · 맞을 수 있는 동안은 공이 미트에 안 들어감
    const lateHit = (lag, dt, help) => { const G = newGame({ help: [help, false], seed: 5 }); G.lag = lag; fly(G); let mitt = -1; const T = G.pit.T; for (let i = 0; i < 400 && G.ph === 'fly'; i++) { if (!G.sw && G.ft >= T + dt + lag) G.swing({ lead: T + dt - G.ft, pow: 0.8 }); G.update(1 / 60); if (mitt < 0 && take(G, 'mitt').length) mitt = G.ft; } return { hit: take(G, 'hit').length, mitt }; }, L = [[0, 0.09], [0.1, 0.05], [0.2, 0.05], [0.2, -0.05]].map(q => lateHit(...q, false)), LH = [[0, 0.16], [0, 0.24], [0.2, 0.1]].map(q => lateHit(...q, true)); assert([...L, ...LH].every(q => q.hit === 1), `화면이 늦는 만큼 늦게 온 스윙도 셈 (${[...L, ...LH].map(q => q.hit)})`); assert(L.concat(LH.slice(0, 1)).every(q => q.mitt < 0), '아직 칠 수 있는 동안은 공이 미트에 팡 들어가지 않음');
    // 이어 하기: 하던 와인드업과 날아오던 공은 다시, 친 공과 판정은 그대로
    G = newGame(); G.redo(); const r0 = G.ph; for (let i = 0; i < 300 && !G.canPitch; i++) G.update(1 / 60); G.windup('fast'); G.update(0.05); G.redo(); const r1 = G.ph; fly(G); G.redo(); const r2 = G.ph + G.ball.st; fly(G); G.swing({ lead: 0.1 }); G.redo(); const r3 = G.ph; one(G, 'strike'); G.redo(); const r4 = G.ph; G = newGame({ solo: true }); for (let i = 0; i < 400 && !G.cpuThrow; i++) G.update(1 / 60); G.redo(); const r5 = G.ph + G.cpuThrow; for (let i = 0; i < 400 && G.ph !== 'fly'; i++) G.update(1 / 60); assert([r0, r1, r2, r3, r4, r5, G.ph].join() === 'intro,set,sethand,fly,call,setnull,fly', `이어 할 때 와인드업과 날아오던 공은 처음부터, 나머지는 그대로 (${[r0, r1, r2, r3, r4, r5]})`);
  }
  {   // 통째로: 어떤 순간에도 말이 되나
    const odd = [], seen = {}, ends = {}; for (let i = 0; i < 30; i++) {
      const hs = [[0, 1], [0, -1], [-1, -1]][i % 3], r = rng(100 + i), o = { mode: 'match', innings: [1, 3, 5][i % 5 % 3], level: i % 3, help: [i % 4 === 0, false], sides: hs.map((h, k) => ({ human: h, order: BB.lineup((i + k * 3) % 8) })) };
      const q = simulate(BB, o, [MEN.보통, MEN.고수], r, G => { for (const e of G.ev) seen[e.k] = (seen[e.k] || 0) + 1; const b = G.bases.filter(v => v !== null), sum = s => G.line[s].reduce((a, v) => a + (v || 0), 0); if (new Set(b).size !== b.length || G.ph === 'set' && b.includes(G.who) || G.outs > 3 || G.balls > 3 || G.strikes > 2 || sum(0) !== G.score[0] || sum(1) !== G.score[1] || ![G.ball.x, G.ball.y, G.ball.h].every(Number.isFinite)) if (odd.length < 3) odd.push(`${i}판 ${G.inn}회 ${G.ph} ${G.bases} 타자 ${G.who} ${G.outs}아웃 ${G.balls}볼 ${G.strikes}스트라이크`); });
      if (q.stuck) odd.push(i + '판 안 끝남'); else { const w = q.G.over.win, [a, b] = q.G.score; ends[q.G.over.how || '끝까지'] = (ends[q.G.over.how || '끝까지'] || 0) + 1; if (w !== (a > b ? 0 : b > a ? 1 : -1)) odd.push(i + '판 승패'); }
    } assert(!odd.length && ['p:catch', 'p:pick', 'p:throw', 'p:out', 'p:hr', 'p:wall', 'p:land', 'p:drop', 'p:safe', 'score', 'swap', 'mitt', 'hit'].every(k => seen[k] > 0), `서른 판을 통째로: 점수와 회별 점수가 맞고 주자·볼카운트가 늘 말이 됨 (끝난 모양 ${Object.entries(ends).map(e => e.join(' ')).join(' · ')})${odd[0] ? ' — ' + odd.join(' / ') : ''}`);
  }

  console.log('\n[4] 홈런 더비');
  {
    let G = newGame({ mode: 'derby', balls: 5, solo: true, off: true }); const t = many(5, () => one(G, 'hit', HOMER)); for (let i = 0; i < 400 && G.ph !== 'over'; i++) G.update(1 / 60); const L = G.stat[0].list; assert(t.every(v => /^홈런! \d+m$/.test(v)) && L.length === 5 && L.slice(0, 4).every(d => d.pts === 10 || d.pts === 20) && (L[4].pts === 20 || L[4].pts === 40) && G.score[0] === L.reduce((a, d) => a + d.pts, 0) && G.over.win === 0, `혼자 공 다섯: 홈런 10점(등불이면 +10), 마지막 황금 공은 두 배 (${L.map(d => d.pts).join(' ')} = ${G.score[0]})`);
    G = newGame({ mode: 'derby', balls: 5, solo: true, off: true }); G.makeLamps = () => []; one(G, 'hit', { ev: wallEv(), la: 20, sa: 0 }); one(G, 'hit', { ev: 31, la: 35, sa: 0 }); one(G, 'hit', { ev: 20, la: 10, sa: 0 }); one(G, 'foul'); one(G, 'miss'); assert(G.stat[0].list.map(d => d.pts).join() === '5,3,1,0,0' && G.stat[0].list.map(d => d.k).join() === 'wall,fair,fair,foul,miss', `담장 5점 · 멀리 3점 · 앞으로 1점 · 파울과 헛스윙 0점 (${G.stat[0].list.map(d => `${d.k} ${d.m || ''} ${d.pts}`).join(', ')})`);
    G = newGame({ mode: 'derby', balls: 10 }); const turn = []; for (let i = 0; i < 20; i++) { one(G, i % 3 ? 'miss' : 'hit', i % 3 ? null : HOMER); turn.push(G.bat); } for (let i = 0; i < 400 && G.ph !== 'over'; i++) G.update(1 / 60); assert(turn.join('') === '00000111110000011111' && G.over && G.used.join() === '10,10' && G.over.win === (G.score[0] > G.score[1] ? 0 : G.score[1] > G.score[0] ? 1 : -1), `둘이서는 다섯 개씩 번갈아 (${turn.join('')} · ${G.score.join(':')})`);
    G = newGame({ mode: 'derby', balls: 5, solo: true, off: true }); one(G, 'strike'); const q = G.said; assert(G.stat[0].list[0].k === 'look' && q.sub === '휘둘러야 점수가 나요' && G.strikes === 0 && G.outs === 0, '더비에는 삼진이 없고, 안 휘두르면 휘두르라고 알려 줌');
    function wallEv() { for (let v = 30; v < 44; v += 0.2) { const f = BL.flight({ ev: v, la: 20, sa: 0 }, 0.77); if (f.hr < 0 && f.wall >= 0 && (f.land < 0 || f.wall <= f.land)) return v; } return 36; }
  }

  console.log('\n[5] 화면 흐름');
  const say = (X, c) => X.el('ballHud').querySelector(c + ' b').textContent, sub = (X, c) => X.el('ballHud').querySelector(c + ' i').textContent;
  {
    const X = boot({ audio: true, seed: 3 }), { N, el, A } = X, S = N.settings, songs = []; let deep = 0; const music = A.music; A.music = function (on, name) { if (!deep) songs.push(on ? name : '-'); deep++; music.call(this, on, name); deep--; };
    X.run(6); assert(X.open('menu') && !X.open('select') && N.game.demo && N.G.demo && N.G.t > 5 && !A.ctx && S.mode === '2p' && S.innings === 3, '켜면 메뉴 뒤에서 컴퓨터끼리 시범 경기, 아무것도 안 눌렀으면 소리 없음');
    X.tap('Enter'); X.run(0.3); assert(X.open('select') && !X.open('menu') && !N.game.demo && !!A.ctx && songs.join() === 'starlight', `Enter로 주장 고르기 (노래 ${songs})`);
    const k0 = S.kids.slice(); X.tap('KeyD'); X.tap('ArrowLeft'); X.tap('KeyJ'); assert(S.kids[0] === k0[0] + 1 && S.kids[1] === (k0[1] + 6) % 8 && el('seln0').textContent === X.BB.nameOf(S.kids[0], 0) && el('sels1').textContent === `${S.kids[1] + 1} / 8`, `A·D와 ←·→로 저마다 고름 (${el('seln0').textContent} · ${el('seln1').textContent})`);
    X.tap('KeyW'); X.tap('KeyD'); const held = S.kids[0] === k0[0] + 1 && N.sel[0].ready; X.tap('KeyW'); const undone = !N.sel[0].ready; X.tap('KeyW'); X.run(2); assert(held && undone && N.game.state === 'select', '준비한 사람은 못 바꾸고 다시 누르면 취소, 한 사람만 준비하면 안 시작함');
    X.tap('KeyE'); X.tap('KeyO'); X.tap('KeyO'); assert(S.help.join() === 'true,false' && el('selu0').textContent === '아이 도움 켬' && el('selu1').textContent === '아이 도움 끔', 'E와 O로 저마다 아이 도움'); X.tap('KeyE');
    X.tap('ArrowUp'); X.run(0.2); const msg = el('selMsg').textContent; X.run(1.3); assert(msg === '플레이 볼!' && N.game.state === 'play' && !X.open('select') && say(X, '.bh-big') === '플레이 볼!' && /3회 승부 · 달님 팀이 먼저 쳐요/.test(sub(X, '.bh-big')) && songs.join() === 'starlight,baseball', `둘 다 준비하면 시작 (노래 ${songs})`);
    X.run(3); X.tap('Escape'); X.run(0.1); const t0 = N.G.t; X.run(2); assert(X.open('pause') && N.G.t === t0 && songs.pop() === '-', 'Esc로 멈추면 시간도 노래도 멈춤'); X.tap('Enter'); X.run(0.5); assert(!X.open('pause') && N.G.t > t0 && songs[songs.length - 1] === 'baseball', 'Enter로 이어서');
    X.tap('Escape'); el('btnQuit').onclick(); X.run(1); assert(X.open('menu') && N.game.demo && !X.open('pause') && songs[songs.length - 1] === 'starlight', '그만하기로 메뉴에');
    X.btns.modeRow[1].onclick(); X.btns.playRow[0].onclick(); X.btns.innRow[0].onclick(); X.btns.lvRow[2].onclick(); assert(S.mode === '1p' && S.innings === 1 && S.level === 2 && JSON.parse(X.st['nolja.baseball.mode']) === '1p' && JSON.parse(X.st['nolja.baseball.level']) === 2 && el('ballRow').classList.contains('hidden') && !el('lvRow').classList.contains('hidden') && /약 2분/.test(el('lenHint').textContent), `혼자 · 1회 · 어려움을 고르면 저장됨 (${el('lenHint').textContent})`);
    el('btnStart').onclick(); assert(X.open('select') && el('selc1').classList.contains('hidden') && N.sel[1].ready, '혼자면 컴퓨터 자리는 안 고름'); X.tap('ArrowRight'); X.tap('ArrowUp'); X.run(1.5); assert(N.game.state === 'play' && N.G.sides[1].human === -1 && N.G.innings === 1, '혼자는 아무 쪽 키로나 고르고 바로 시작');
    for (const [win, how, score, title] of [[0, '', [3, 1], '이겼어요!'], [1, '', [1, 3], '아쉽게 졌어요'], [-1, '무승부', [2, 2], '비겼어요!'], [1, '끝내기', [1, 2], '아쉽게 졌어요']]) { N.startGame(); const G = N.G; G.score = score.slice(); G.line = [[score[0]], [score[1]]]; G.finish(how); X.run(3.9); const got = el('resTitle').textContent, shown = X.open('result'); X.tap('Enter'); const wait = X.open('result'); X.run(1.7); if (got !== title || !shown || !wait) assert(false, `결과 ${how} ${score}: '${got}' (${shown} ${wait})`); }
    assert(el('resBody').innerHTML.includes('line-score') && !el('resBody').innerHTML.includes('undefined') && songs[songs.length - 1] === 'starlight', '이김 · 짐 · 비김 결과와 회마다 점수판, 뜬 직후엔 연타를 안 받음'); X.tap('Enter'); X.run(0.2); assert(N.game.state === 'play' && !X.open('result'), 'Enter로 한 판 더');
    N.G.finish(''); X.run(5.5); X.tap('Escape'); assert(X.open('menu') && N.game.demo, '결과에서 Esc면 메뉴로'); el('btnReselect').onclick(); assert(X.open('select'), '다시 고르기'); X.tap('Escape'); assert(X.open('menu'), '주장 고르기에서 Esc면 메뉴로'); assert(!X.errors.length && !sound.bad.length, `여기까지 오류도 망가진 소리 값도 없음${X.errors[0] || sound.bad[0] ? ' — ' + (X.errors[0] || sound.bad[0]).slice(0, 300) : ''}`);
  }
  {   // 끝난 순간에 셈해 두니까 '경기 끝!'이 떠 있는 동안 나가도 남음 · 혼자 하다 졌으면 이긴 것처럼 굴지 않음
    const wins = X => X.sb.Nolja.versus.wins('baseball').join(':'), last = (X, more, score, line, half) => { X.begin(more); const G = N0(X); Object.assign(G, { score, line, half, inn: 1, outs: 0 }); G.go('set'); G.newBatter(); return G; }, N0 = X => X.N.G, got = [];
    for (const how of ['그대로', '그만하기', '처음부터', '이어 하기']) { const X = boot({ seed: 71 }), G = last(X, { innings: 1 }, [2, 1], [[2], [1]], 1); G.finish(''); X.run(0.5); if (how !== '그대로') { X.tap('Escape'); X.run(1.2); if (how === '그만하기') X.el('btnQuit').onclick(); else if (how === '처음부터') X.el('btnRestart').onclick(); else X.tap('Enter'); } X.run(4.5); got.push(wins(X)); } assert(got.every(w => w === '1:0'), `'경기 끝!'이 떠 있을 때 멈추고 나가도 오늘 둘의 대결에 한 번만 셈 (${got})`);
    const X = boot({ seed: 5, audio: true }), { A } = X, heard = []; for (const k of ['jingle', 'cheer', 'groan', 'applause']) { const f = A[k]; A[k] = function (...a) { heard.push(k + (k === 'jingle' ? ':' + a[0] : '')); return f.apply(this, a); }; } X.down('KeyB'); X.up('KeyB'); const end = (how, score) => { const G = last(X, { mode: '1p', innings: 1 }, score, [[score[0]], [score[1]]], 1); X.run(0.2); heard.length = 0; G.finish(how); X.step(); return `${say(X, '.bh-big')} ${heard.join(' ')}`; }, lose = end('끝내기', [0, 1]), win = end('', [3, 1]); assert(lose === '경기 끝! groan applause' && /^경기 끝! jingle:true cheer/.test(win), `혼자 하다 컴퓨터가 끝내기로 이기면 '경기 끝!'과 아쉬운 소리만 (${lose} · 이기면 ${win})`);
  }
  {   // 패드와 조이콘으로 메뉴 다니기
    const X = boot({ seed: 4 }), { N, el, JC } = X, S = N.settings, a = pad(0), b = pad(1, 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)'); X.setPads([a, b]); X.run(0.3); const press = (p, i) => { p.set(i, 1); X.run(0.1); p.set(i, 0); X.run(0.1); }, stick = (p, x) => { p.axes[0] = x; X.run(0.1); p.axes[0] = 0; X.run(0.1); };
    press(a, 0); assert(X.open('select'), '패드 A로 주장 고르기'); const k = S.kids.slice(); press(a, 15); stick(a, 1); stick(b, -1); assert(S.kids[0] === (k[0] + 2) % 8 && S.kids[1] === (k[1] + 7) % 8, '패드 방향키와 스틱으로 저마다 고름');
    press(a, 0); press(a, 1); const back = !N.sel[0].ready && X.open('select'); press(a, 3); press(b, 2); assert(back && S.help.join() === 'true,true', 'B는 준비 취소, X·Y는 아이 도움'); press(a, 2); press(b, 3); press(a, 0); press(b, 1); X.run(1.5); assert(N.game.state === 'play' && S.help.join() === 'false,false', '닌텐도 패드는 A 자리가 반대여도 이름대로 준비');
    a.set(9, 1); X.run(0.1); assert(X.open('pause'), '시작 단추로 멈춤'); a.set(9, 0); X.run(1.2); press(a, 0); assert(!X.open('pause'), 'A로 이어서'); N.toMenu(); X.run(0.2); press(a, 0); press(a, 1); assert(X.open('menu'), '준비 전에 B면 메뉴로');
    const J = JC.BTN, jc = { ...newJc('R', 0), q: null }, jl = { ...newJc('L', 1), q: null }; JC.list.push(jc, jl); const tapJ = (j, m) => { JC.handlers.buttons(j.player, m, j); X.run(0.05); }; tapJ(jc, J.A); assert(X.open('select'), '조이콘 단추로 주장 고르기'); tapJ(jc, J.PLUS); assert(N.sel[0].ready || X.open('menu') || X.open('select'), '조이콘 +'); X.JC.list.length = 0; assert(!X.errors.length, `오류 없음${X.errors[0] ? ' — ' + X.errors[0].slice(0, 300) : ''}`);
  }
  {   // 저장된 값이 망가져 있어도
    const X = boot({ store: { 'baseball.mode': 9, 'baseball.play': 3, 'baseball.level': 7, 'baseball.innings': 4, 'baseball.balls': 0, 'baseball.kids': [99, 'x'], 'baseball.help': 'no', 'baseball.records': { derby: 5, far: 'a', beat: {} }, quality: '2d' } }), S = X.N.settings; X.run(1); const ok = S.mode === '2p' && S.play === 'match' && S.level === 1 && S.innings === 3 && S.balls === 10 && S.kids.join() === '0,1' && S.help.join() === 'false,false' && X.N.farBest() === 0 && X.N.derbyBest(10) === 0 && !X.N.beaten(1); const Y = boot({ store: { 'baseball.records': 'x' } }); Y.run(0.5); assert(ok && !X.errors.length && !Y.errors.length, '저장된 설정과 기록이 망가져 있어도 처음 값으로 켜짐');
  }

  console.log('\n[6] 치기와 던지기');
  {
    const X = boot({ seed: 6 }), { N } = X; const wait = f => X.until(f, 20), pitchBy = (code, hold, before) => { wait(() => N.G.canPitch); X.run(0.3); if (before) before(); X.down(code); X.run(hold); X.up(code); wait(() => N.G.ph === 'fly'); return N.G.pit; };
    X.begin({ innings: 3 }); const p1 = pitchBy('Slash', 0.05), t = N.G; assert(p1.kind === 'fast', 'P2가 / 로 빠른 공'); const weak = p1.kph; X.tap('Slash'); X.tap('KeyM'); assert(!t.sw, '던지는 사람의 단추로는 방망이가 안 나감'); X.tap('Space'); assert(!!t.sw, '치는 사람은 Space로 휘두름');
    const strong = pitchBy('Slash', 1).kph; assert(strong > weak + 15, `오래 누를수록 빠르게 (${weak} → ${strong}km/h)`); const s = pitchBy('Period', 0.4), d = pitchBy('KeyM', 0.4), c = pitchBy('Comma', 0.4, () => X.down('ArrowRight')); X.up('ArrowRight'); assert(s.kind === 'slow' && d.kind === 'drop' && c.kind === 'right' && c.x > 0.1, '단추마다 느린 공 · 떨어지는 공 · 휘는 공, 방향키로 노리는 자리');
    X.begin({ mode: '1p', innings: 1 }); const G = N.G; G.half = 1; G.go('set'); G.newBatter(); const l = pitchBy('Space', 0.4, () => X.down('KeyA')); X.up('KeyA'); assert(G.pitHuman === 0 && l.x > 0.1, '혼자 던질 때는 투수 뒤에서 보니까 왼쪽이 반대 (화면에서 왼쪽 = 1루 쪽)'); const a = pitchBy('ShiftRight', 0.4); assert(a.kind === 'fast', '혼자면 오른쪽 키로도 됨');
    // 아이 도움: 이른 스윙은 안 세고, 던지면 늘 존 안
    X.begin({ mode: '2p', innings: 5, help: [true, true] }); const H = N.G, hs = []; for (let i = 0; i < 14 && H.ph !== 'over'; i++) { X.down(['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown'][i % 4]); hs.push(pitchBy('Slash', 0.9).strike); for (const q of ['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown']) X.up(q); if (H.half) break; } assert(hs.every(Boolean), `아이가 구석을 노리고 던져도 늘 스트라이크 (${hs.length}개)`);
    X.begin({ mode: '2p', innings: 1, help: [true, false] }); pitchBy('Slash', 0.3); X.tap('Space'); const free = !N.G.sw; X.until(() => N.G.ft > N.G.pit.T - 0.14, 3); X.tap('Space'); assert(free && !!N.G.sw && N.G.win > 0.15, '아이는 너무 일찍 휘둘러도 다시 휘두를 수 있고 때를 넉넉히 봐 줌');
    X.begin({ mode: '2p', innings: 1 }); pitchBy('Slash', 0.3); X.tap('Space'); assert(!!N.G.sw, '도움이 없으면 일찍 휘두른 것도 스윙'); assert(!X.errors.length, `오류 없음${X.errors[0] ? ' — ' + X.errors[0].slice(0, 300) : ''}`);
  }
  {   // 와인드업 중에 멈추면 이어 할 때 다시 · 판정 글씨를 넘긴 단추를 계속 누르고 있으면 바로 다음 공
    const X = boot({ seed: 5 }), { N } = X; X.begin({ innings: 3 }); let G = N.G; const ready = () => { X.until(() => G.canPitch, 20); X.run(0.3); }; ready(); X.down('Slash'); X.run(0.2); const on = N.arm.on; X.tap('Escape'); X.run(3); X.up('Slash'); X.tap('Enter'); X.run(2); const waits = G.ph === 'set' && !N.arm.on; X.down('Slash'); X.run(0.3); X.up('Slash'); X.run(0.5); assert(on && waits && G.ph === 'fly', '와인드업 중에 멈췄다 이어 하면 공이 저절로 안 나가고 다시 누르면 던짐');
    X.tap('Escape'); X.run(1); X.tap('Enter'); X.run(0.1); assert(G.ph === 'set' && G.strikes + G.balls === 0, '날아오던 공도 이어 할 때 다시 던짐');
    const held = [0.1, 0.5, 0.7].map(at => { ready(); X.down('Slash'); X.run(0.2); X.up('Slash'); X.until(() => G.ph === 'call' && G.pt >= at, 5); X.down('Slash'); X.run(1.2); const w = G.ph; X.up('Slash'); X.run(0.45); const f = G.ph; X.until(() => G.ph === 'set', 8); return w + ' ' + f; }); ready(); X.down('Slash'); X.run(0.2); X.up('Slash'); X.until(() => G.ph === 'call' && G.pt >= 0.6, 5); X.tap('Slash'); X.run(1.5); assert(held.every(v => v === 'wind fly') && G.ph === 'set', `판정 글씨가 떠 있을 때 누르고 있던 단추로 바로 다음 공, 톡 누르면 넘기기만 (${held})`);
  }
  {   // 둘이 더비인데 컨트롤러가 하나: 건네며 함께 씀
    const X = boot({ seed: 51 }), { N, el } = X, S = N.settings, a = pad(0), press = i => { a.set(i, 1); X.run(0.1); a.set(i, 0); X.run(0.1); }; X.setPads([a]); S.mode = '2p'; S.play = 'derby'; S.balls = 5; S.help = [false, false]; X.run(0.3); N.openSelect(); X.run(0.3); N.updateSelectHints(); const hint = el('selh1').textContent, k = S.kids.slice(); press(15); press(0); const p1 = [S.kids[0] - k[0], S.kids[1] - k[1], N.sel[0].ready, N.sel[1].ready].join(); press(15); press(15); const p2 = S.kids[1] - k[1]; press(1); const undo = !N.sel[0].ready && X.open('select'); press(0); press(0); X.run(1.5);
    assert(/P1이 준비하면/.test(hint) && p1 === '1,0,true,false' && p2 === 2 && undo && N.game.state === 'play', `주장도 하나로 차례차례 고름 (${hint})`); const G = N.G, per = [0, 0], says = []; let last = null; for (let i = 0; i < 60 * 200 && N.game.state === 'play'; i++) { X.step(); if (G.ph === 'swap' && G.pt === 0) says.push(sub(X, '.bh-big')); if (G.ph === 'fly' && G.pit !== last && G.ft >= G.pit.T - 0.1 + N.lag()) { last = G.pit; a.set(5, 1); per[G.bat]++; } else if (G.ph !== 'fly') a.set(5, 0); }
    assert(per.join() === '5,5' && G.stat[1].list.every(l => l.k !== 'look') && says.length === 1 && /^컨트롤러를 건네주세요/.test(says[0]), `패드 하나로 둘이 번갈아 침 (${G.score.join(':')} · ${says[0]})`);
    const Y = boot({ seed: 52 }), b = pad(0); Y.setPads([b]); Y.run(0.3); Y.N.settings.mode = '2p'; Y.N.settings.play = 'derby'; Y.N.openSelect(); Y.run(0.2); Y.tap('ArrowRight'); Y.run(0.2); b.set(0, 1); Y.run(0.1); b.set(0, 0); Y.run(0.1); b.set(0, 1); Y.run(0.1); b.set(0, 0); Y.run(0.1); assert(Y.N.sel[0].ready && !Y.N.sel[1].ready, 'P2가 키보드를 쓰면 P1의 패드는 P1 것만');
  }
  {   // 안내 글: 쥔 것에 맞게
    const X = boot({ seed: 7 }), { N } = X, a = pad(0), b = pad(1, 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)'); X.tap('Space'); X.tap('Slash'); X.run(0.2); const key = [N.batRows(0), N.batRows(1), N.pitRows(0)].map(l => l.map(r => r[0]).join()); X.setPads([a, b]); X.run(0.2); a.set(5, 1); b.set(5, 1); X.run(0.2); a.set(5, 0); b.set(5, 0); X.run(0.2); const pd = [N.pitRows(0), N.pitRows(1)].map(l => l.slice(0, 4).map(r => r[0]).join());
    assert(key[0] === 'Space,W · S' && key[1] === '/,↑ · ↓' && key[2] === 'Space,E,Q,R,W A S D' && pd[0] === 'RB,LB,RT,LT' && pd[1] === 'R,L,ZR,ZL', `쥔 것에 맞는 단추 이름 (키보드 ${key[0]} | ${key[1]} · 엑스박스 ${pd[0]} · 프로콘 ${pd[1]})`);
  }

  console.log('\n[7] 소리');
  {
    const src = fs.readFileSync(path.join(root, 'games/baseball/baseball.js'), 'utf8'), names = [...new Set([...src.matchAll(/sfx\('(\w+)'/g)].map(m => m[1]))], X = boot({ audio: true, seed: 8 }), { N, A } = X; const none = names.filter(n => typeof A[n] !== 'function'); assert(names.length > 15 && !none.length, `부르는 소리 ${names.length}가지가 모두 있음${none.length ? ' — 없음: ' + none : ''}`);
    assert(['baseball', 'starlight'].every(s => A.SONGS[s] && A.SONGS[s].chords.length === 8 && A.SONGS[s].melody.length === 8 && A.SONGS[s].chords.every(c => c.walk.length === 4)) && A.SONGS.baseball.melody.every(b => b.every(([at, m, len]) => at >= 0 && at + len <= 16 && m >= 60 && m <= 96)), '노래 두 곡의 마디가 고름'); X.down('KeyB'); X.up('KeyB');
    const said = [], ump = A.umpire; A.umpire = function (w) { said.push(w); return ump.call(this, w); }; const live0 = sound.live, G = X.begin({ mode: '1p', innings: 3, level: 2 }), r = rng(21), men = [keyMan(X, 0, r)]; sound.nodes = 0; const out = play(X, men, 14); X.run(3); assert(N.game.state === 'result' && !sound.bad.length && !X.errors.length, `소리를 켜고 3회를 끝까지: 망가진 값 없음 (소리 ${sound.nodes}개, ${out.min.toFixed(1)}분)${sound.bad[0] ? ' — ' + sound.bad.slice(0, 3) : ''}`);
    assert(['strike', 'ball', 'out'].every(w => said.includes(w)) && said.filter(w => w === 'out').length <= G.inn * 6, `심판이 스트라이크 · 볼 · 아웃을 외치고 아웃은 한 번씩만 (${['strike', 'ball', 'out', 'safe'].map(w => `${w} ${said.filter(q => q === w).length}`).join(' · ')} · ${G.inn}회)`); assert(sound.live - live0 < 60, `소리가 안 쌓임 (남은 것 ${sound.live - live0})`);
  }

  console.log('\n[8] 기록');
  {
    const X = boot({ seed: 9 }), { N, el } = X, finish = (more, score, far, win) => { X.begin(more); const G = N.G; G.score = score.slice(); G.stat[0].far = far[0]; G.stat[1].far = far[1]; G.finish(''); if (win !== undefined) G.over.win = win; X.run(3.9); const t = el('resRecord').textContent; X.run(1.7); return t; };
    const a = finish({ mode: '1p', play: 'derby', balls: 10 }, [55, 0], [131, 0]), b = finish({ mode: '1p', play: 'derby', balls: 10 }, [40, 0], [120, 0]); assert(a === '★ 새 기록! 더비 공 10개 55점 · 가장 멀리 131m' && b === '더비 공 10개 최고 55점 · 가장 멀리 131m' && N.derbyBest(10) === 55 && N.derbyBest(5) === 0, `더비 최고 점수와 가장 멀리 친 공 (${a} / ${b})`);
    const c = finish({ mode: '1p', play: 'derby', balls: 10, help: [true, false] }, [90, 0], [150, 0]); assert(N.derbyBest(10) === 55 && N.farBest() === 131, `아이 도움을 쓰면 기록에 안 셈 (${c})`);
    const d = finish({ mode: '1p', play: 'match', level: 1 }, [5, 2], [100, 140], 0), d2 = finish({ mode: '1p', play: 'match', level: 1 }, [5, 2], [100, 140], 0); N.toMenu(); assert(/‘보통’을 처음 이겼어요/.test(d) && !/처음/.test(d2) && N.beaten(1) && !N.beaten(2) && X.btns.lvRow[1].dataset.won === '1' && N.farBest() === 131, `컴퓨터를 처음 이긴 것과 메뉴의 표시, 컴퓨터가 멀리 친 공은 안 셈 (${d})`);
    const e = finish({ mode: '2p', play: 'derby', balls: 5 }, [20, 35], [90, 135]), v = el('resBody').innerHTML; assert(e === '★ 새 기록! P2 더비 공 5개 35점 · P2 가장 멀리 135m' && /derby-score/.test(v) && !/undefined|NaN/.test(v) && el('resTitle').textContent === 'P2 승리!', `둘이 하면 누가 세웠는지도 (${e})`); assert(!X.errors.length && JSON.parse(X.st['nolja.baseball.records']).far === 135, '기록이 저장됨');
  }

  console.log('\n[9] 스티커북');
  {   // shared/stickers.js: 사람이 해낸 순간에만, 해낸 사람 것으로 (혼자면 -1)
    const X = boot({ seed: 12 }), { N } = X, got = [], seen = () => [...new Set(got.splice(0))].sort().join(' · '); X.sb.Nolja.stickers = { give(id, who) { got.push(`${id} ${who}`); return true; }, look(loud, who = -1) { got.push(`기록 ${who}`); return 0; } };
    N.toMenu(); X.run(90); const demo = seen(); assert(N.game.demo && !demo, `시범 경기에서는 안 붙음 (${demo || '없음'})`);
    const start = more => { X.begin({ mode: '2p', innings: 3, ...more }); X.until(() => N.G.ph === 'set', 6); got.length = 0; return N.G; }, end = r => { N.G.settle({ outs: 0, bases: [null, null, null], hit: false, kind: 'single', runs: [], dist: 40, text: '시험', ...r }); X.run(0.05); return seen(); };
    let G = start(); const hit = end({ hit: true, text: '안타!' }); G.call('볼', 0.5, 'ball'); X.run(0.05); const after = seen(); assert(hit === 's-hit 0' && !after, `안타는 친 사람 것 · 그다음 판정에 또 세지 않음 (${hit})`);
    const hr = end({ hit: true, kind: 'hr', runs: [1], dist: 90, text: '홈런!' }), slam = end({ hit: true, kind: 'hr', runs: [1, 2, 3, 4], dist: 90, text: '만루 홈런!' }), inside = end({ hit: true, kind: 'inside', runs: [1], text: '장내 홈런!' }); assert(hr === 's-hit 0 · s-homer 0' && slam === hr + ' · s-slam 0' && inside === 's-hit 0', `담장을 넘기면 홈런, 넷이 들어오면 만루 홈런 (${slam})`);
    const one1 = end({ outs: 1, text: '뜬공 아웃!' }); G = start(); const dbl = end({ outs: 2, text: '더블 플레이!' }); G = start(); G.out('삼진 아웃!'); X.run(0.05); const so = seen(); assert(!one1 && dbl === 's-double 1' && so === 's-out 1', `아웃은 던진 사람 것: 병살 · 삼진만 (${dbl} · ${so})`);
    // 뒤집기: 한 번이라도 지고 있다가 이긴 사람
    const over = (first, last, more) => { G = start(more); G.runIn([1]); X.run(0.05); G.score = first.slice(); G.say('score', { side: 0, n: 1 }); X.run(0.05); G.score = last.slice(); G.finish(''); X.run(0.05); return seen(); };
    const back = over([1, 0], [1, 3]), lead = over([2, 0], [3, 1]), draw = over([1, 0], [1, 1]), cpu = over([1, 0], [1, 3], { mode: '1p' }), mine = over([0, 2], [3, 2], { mode: '1p' }); assert(back === 's-back 1 · 기록 -1' && lead === '기록 -1' && draw === lead && cpu === lead && mine === 's-back -1 · 기록 -1', `지고 있다가 이기면 뒤집기 한 판, 컴퓨터가 뒤집은 것은 안 셈 (${[back, lead, mine].join(' / ')})`);
    const shut = (last, more) => { G = start(more); G.score = last; G.finish(''); X.run(0.05); return seen(); }, z = [shut([0, 2]), shut([3, 0], { mode: '1p' }), shut([0, 3], { mode: '1p' }), shut([0, 0]), shut([2, 1])]; assert(z.join('|') === 's-zero 1 · 기록 -1|s-zero -1 · 기록 -1|기록 -1|기록 -1|기록 -1', `한 점도 안 주고 이긴 사람에게 완봉승 (${z.join(' / ')})`);
    // 혼자: 컴퓨터가 친 것은 안 셈
    G = start({ mode: '1p' }); G.half = 1; const theirs = end({ hit: true, kind: 'hr', runs: [1, 2, 3, 4], dist: 90, text: '만루 홈런!' }); G.half = 1; G.out('삼진 아웃!'); X.run(0.05); const alone = seen(); assert(!theirs && alone === 's-out -1', `컴퓨터가 친 만루 홈런은 안 셈 · 내가 잡은 삼진은 내 것 (${alone})`);
    // 더비: 홈런 다섯 개째에
    G = start({ play: 'derby', balls: 10 }); const many5 = []; for (let i = 0; i < 5; i++) { G.lampHit = -1; G.fly = X.BB.ball.flight(HOMER, 0.77); G.derbyScore(); X.run(0.05); many5.push(seen()); } assert(many5.slice(0, 4).every(v => v === 's-homer 0') && many5[4] === 's-derby 0 · s-homer 0', `더비에서 홈런 다섯 개 (${many5[4]})`);
    // 통째로 한 판: 기록에 남은 것과 받은 스티커가 맞나
    X.begin({ mode: '2p', innings: 3 }); got.length = 0; const r = rng(77), men = [keyMan(X, 0, r, { err: 0.02 }), keyMan(X, 1, r, { err: 0.02 })]; play(X, men, 16); X.run(1); const all = seen(), st = N.G.stat, want = []; for (const i of [0, 1]) { if (st[i].hits) want.push(`s-hit ${i}`); if (st[i].hr) want.push(`s-homer ${i}`); if (st[i].k) want.push(`s-out ${1 - i}`); }
    assert(N.G.over && want.length > 1 && want.every(w => all.includes(w)) && ['s-hit', 's-homer', 's-out'].every(k => [0, 1].every(i => all.includes(`${k} ${i}`) === want.includes(`${k} ${i}`))), `둘이 3회를 통째로: 안타 ${st.map(s => s.hits)} · 홈런 ${st.map(s => s.hr)} · 당한 삼진 ${st.map(s => s.k)} → ${all}`);
    X.sb.Nolja.stickers = undefined; start(); end({ hit: true, kind: 'hr', runs: [1], dist: 90, text: '홈런!' }); N.G.finish(''); X.run(0.1); assert(!X.errors.length, '스티커북 파일을 못 받았어도 경기는 그대로');
  }
}

// ============================================================
// b) 컨트롤러마다 한 판씩
// ============================================================
if (on('b')) {
  {   // 키보드 둘
    const X = boot({ store: { 'baseball.mode': '2p', 'baseball.innings': 1 } }), r = rng(11), G = X.begin(), men = [keyMan(X, 0, r), keyMan(X, 1, r)], out = play(X, men);
    assert(X.N.game.state === 'result' && X.open('result') && men[0].swings > 2 && men[1].swings > 2 && men[0].pitches > 3 && men[1].pitches > 3, `키보드 둘이 1회 승부를 끝까지 (${G.score.join(':')} · ${out.min.toFixed(1)}분 · 휘두름 ${men.map(m => m.swings)} · 던짐 ${men.map(m => m.pitches)})`);
    assert(X.errors.length === 0 && total(G) > 3, `오류 없음 · 안타 삼진 볼넷 ${total(G)}번`);
  }
  {   // 패드 둘: 엑스박스와 프로콘(닌텐도는 A·B 자리가 반대)
    const X = boot({ store: { 'baseball.mode': '2p' } }), r = rng(12), a = pad(0), b = pad(1, 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)'); X.setPads([a, b]); X.run(0.3); const G = X.begin(), men = [padMan(X, 0, a, [5, 4, 7, 6, 0], r), padMan(X, 1, b, [1, 0, 3, 2], r)], out = play(X, men);
    assert(X.N.game.state === 'result' && men.every(m => m.swings > 2 && m.pitches > 3) && X.errors.length === 0, `패드 둘(엑스박스 · 프로콘)로 1회 승부를 끝까지 (${G.score.join(':')} · ${out.min.toFixed(1)}분 · 휘두름 ${men.map(m => m.swings)} · 던짐 ${men.map(m => m.pitches)})`);
  }
  for (const [name, a, b, seed] of [['오른손 R · 오른손 L', ['R', 1], ['L', 1], 13], ['왼손 R · 오른손 R', ['R', -1], ['R', 1], 14]]) {   // 조이콘 둘
    const X = boot({ store: { 'baseball.mode': '2p' } }), r = rng(seed), G = X.begin({ innings: 3 }), men = [joyMan(X, 0, a[0], r, { hand: a[1] }), joyMan(X, 1, b[0], r, { hand: b[1] })]; const got = [0, 0], dts = []; let last = null, thrown = [0, 0], free = 0;
    const out = play(X, men, 16, G => { if (G.sw && G.sw !== last) { last = G.sw; got[G.bat]++; dts.push(G.sw.dt); } for (const e of [G.pit]) if (e && e !== X.lastPit) { X.lastPit = e; thrown[G.fld]++; } }); const mean = dts.reduce((s, v) => s + v, 0) / (dts.length || 1), sd = Math.sqrt(dts.reduce((s, v) => s + (v - mean) ** 2, 0) / (dts.length || 1));
    console.log(`  ${name}: ${G.score.join(':')} · ${out.min.toFixed(1)}분 · 휘두름 ${men.map(m => m.swings)} → 알아챔 ${got} · 던짐 ${men.map(m => m.pitches)} → ${thrown} · 때 ${f2(mean)}±${f2(sd)}초 · 안타 ${G.stat.map(s => s.hits)} 홈런 ${G.stat.map(s => s.hr)} 삼진 ${G.stat.map(s => s.k)} 볼넷 ${G.stat.map(s => s.bb)} · 치는 쪽 ${G.hands}`);
    assert(X.N.game.state === 'result' && X.errors.length === 0, `조이콘 둘(${name})로 3회 승부를 끝까지, 오류 없음`);
    assert([0, 1].every(i => Math.abs(got[i] - men[i].swings) <= 1 + men[i].swings * 0.05), `휘두른 만큼 알아챔 (${men.map(m => m.swings)} → ${got})`);
    assert([0, 1].every(i => Math.abs(thrown[i] - men[i].pitches) <= 2), `던진 만큼 던져짐 (${men.map(m => m.pitches)} → ${thrown})`);
    assert(Math.abs(mean) < 0.03 && sd < 0.045, `휘두른 때가 공과 맞음 (평균 ${f2(mean)}초, 흩어짐 ${f2(sd)}초 — 사람 흉내가 0.03초씩 흔들림)`);
  }
  {   // 조이콘 하나를 건네며 둘이 더비
    const X = boot({ seed: 53 }), r = rng(15), G = X.begin({ mode: '2p', play: 'derby', balls: 5 }), m = joyMan(X, 0, 'R', r, { hand: 1 }), per = [0, 0]; let last = null; Object.defineProperty(m, 'turnOf', { value: () => G.bat }); const tick = m.tick; m.tick = () => { const n = m.swings; sharedBat = true; tick(); sharedBat = false; if (m.swings > n) per[G.bat]++; }; play(X, [m], 8, G => { if (G.sw && G.sw !== last) last = G.sw; });
    const did = G.stat.map(s => s.list.filter(l => l.k !== 'look').length); assert(X.N.game.state === 'result' && per.every(n => n >= 3) && did.every((n, i) => n >= per[i] - 1), `조이콘 하나로 둘이 번갈아 침 (휘두름 ${per} → 셈 ${did} · ${G.score.join(':')})`);
  }
  const put = (X, c) => X.el('ballHud').querySelector(c), alternate = l => l.length > 3 && l.every((p, i) => p === i % 2), sum = (G, k) => G.duo[0][k] + G.duo[1][k];
  {   // 둘이 한 팀: 타자가 바뀔 때마다 P1과 P2가 번갈아 치고 던져서 컴퓨터 팀과
    const X = boot({ seed: 71 }), { N, el } = X, r = rng(16), G = X.begin({ play: 'team', innings: 3, level: 1, kids: [2, 5] }), men = [keyMan(X, 0, r), keyMan(X, 1, r)], turns = [[], []], calls = []; let key = '', big = '', odd = '';
    const names = [2, 5].map(k => X.BB.nameOf(k, 0)), out = play(X, men, 16, G => {
      const b = put(X, '.bh-big b').textContent + '/' + put(X, '.bh-big i').textContent; if (b !== big) { big = b; if (/^P[12] 차례!/.test(b)) calls.push(b); } if (G.ph !== 'fly' || key === G.bat + ':' + G.now) return; key = G.bat + ':' + G.now;
      const p = G.bat ? G.pitHuman : G.batHuman, who = [put(X, '.bh-card.bat .who'), put(X, '.bh-card.pit .who')], [me, cpu] = G.bat ? [who[1], who[0]] : who; turns[G.bat].push(p); if (me.textContent !== 'P' + (p + 1) || !me.className.includes('s' + p) || cpu.textContent !== 'CPU' || !cpu.className.includes('s2') || G.bat && put(X, '.bh-card.pit b').textContent !== names[p] || !calls.length || !calls[calls.length - 1].startsWith(`P${p + 1} 차례!`)) odd = odd || `${G.inn}회 ${G.half} P${p + 1}: ${me.textContent} ${me.className} · ${cpu.textContent} ${cpu.className} · ${calls[calls.length - 1]}`;
    }), body = el('resBody').innerHTML;
    assert(turns.every(alternate) && !odd && calls.some(c => /쳐요/.test(c)) && calls.some(c => c.includes(`${names[1]}`) && /던져요/.test(c)) && G.sides[0].order.slice(0, 2).join() === '2,5' && new Set(G.sides[0].order).size === 8, `둘이 한 팀: 한 타자씩 번갈아 치고 던지고, 누구 차례인지 알려 줌 (치기 ${turns[0].map(p => p + 1).join('')} · 던지기 ${turns[1].map(p => p + 1).join('')} · ${calls.slice(0, 2).join(' · ')})${odd ? ' — ' + odd : ''}`);
    assert(N.game.state === 'result' && men.every(m => m.swings > 2 && m.pitches > 3) && sum(G, 'hit') === G.stat[0].hits && sum(G, 'hr') === G.stat[0].hr && sum(G, 'rbi') === G.score[0] && sum(G, 'k') === G.stat[1].k && /duo-score/.test(body) && /P1 · P2/.test(body) && !/undefined|NaN/.test(body) && X.sb.Nolja.versus.wins('baseball').join(':') === '0:0' && !X.errors.length, `3회를 끝까지: ${G.score.join(':')} ${el('resTitle').textContent} · 저마다 해낸 것을 더하면 팀 것 (안타 ${G.duo.map(d => d.hit).join('+')} · 타점 ${G.duo.map(d => d.rbi).join('+')} · 삼진 잡기 ${G.duo.map(d => d.k).join('+')}) · 둘의 대결에는 안 셈 · ${out.min.toFixed(1)}분${X.errors[0] ? ' — ' + X.errors[0].slice(0, 300) : ''}`);
  }
  for (const what of ['패드', '조이콘']) {   // 컨트롤러 하나를 건네며
    const X = boot({ seed: 73 }), r = rng(18), a = pad(0); if (what === '패드') { X.setPads([a]); X.run(0.3); } const G = X.begin({ play: 'team', innings: 1, level: 0, kids: [0, 1] }), m = what === '패드' ? padMan(X, 0, a, [5, 4, 7, 6], r, { all: true }) : joyMan(X, 0, 'R', r, { all: true }), did = { 치기: [0, 0], 던지기: [0, 0] }; let sw = null, pit = null, hand = '';
    play(X, [m], 10, G => { if (G.sw && G.sw !== sw) { sw = G.sw; if (G.batHuman >= 0) did.치기[G.batHuman]++; } if (G.pit && G.pit !== pit) { pit = G.pit; if (G.pitHuman >= 0) did.던지기[G.pitHuman]++; } const s = put(X, '.bh-big i').textContent; if (/건네/.test(s)) hand = s; }); const [c, t] = [did.치기, did.던지기];
    assert(X.N.game.state === 'result' && [...c, ...t].every(n => n > 0) && Math.abs(c[0] + c[1] - m.swings) <= 1 && Math.abs(t[0] + t[1] - m.pitches) <= 1 && /컨트롤러를 건네주세요/.test(hand) && !X.errors.length, `${what} 하나로도 둘이 한 팀 (휘두름 ${m.swings} → P1 ${c[0]} · P2 ${c[1]} / 던짐 ${m.pitches} → P1 ${t[0]} · P2 ${t[1]} · ‘${hand}’)`);
  }
  {   // 메뉴 · 주장 고르기 · 기록 · 스티커
    const X = boot({ seed: 75 }), { N, el, btns, BB } = X, S = N.settings, vis = id => !el(id).classList.contains('hidden'), [match, team] = btns.playRow; btns.modeRow[0].onclick(); match.onclick(); const a = [vis('lvRow'), !team.classList.contains('hidden')].join(); team.onclick(); const b = [vis('lvRow'), vis('innRow'), team.classList.contains('on')].join(); btns.modeRow[1].onclick(); const c = [team.classList.contains('hidden'), match.classList.contains('on')].join(); N.startGame(); const alone = N.G.duo === null && N.G.sides[0].human === 0 && N.G.sides[1].human === -1; N.toMenu(); btns.modeRow[0].onclick();
    assert(a === 'false,true' && b === 'true,true,true' && c === 'true,true' && alone && S.play === 'team', `메뉴: 둘이 할 때만 보이고 컴퓨터 실력도 고름, 혼자로 바꾸면 한 판 승부 (${[a, b, c].join(' / ')})`);
    S.kids = [3, 3]; N.openSelect(); const first = S.kids.join(); N.selMove(1, -1); const skip = S.kids.join(); N.selMove(0, -1); const skip2 = S.kids.join(); assert(first === '3,4' && skip === '3,2' && skip2 === '1,2' && el('seln1').textContent === BB.nameOf(2, 0) && el('selMsg').textContent.replace(/\u00a0/g, ' ') === '둘 다 준비되면 한 팀으로 시작!' && /^P1과 P2가 한 타자씩 번갈아/.test(el('selSub').textContent), `한 팀이라 서로 다른 친구로 (${[first, skip, skip2].join(' → ')} · ${el('seln0').textContent}, ${el('seln1').textContent})`);
    const end = (score, more = {}) => { X.begin({ play: 'team', level: 1, ...more }); const G = N.G; G.score = score; G.line = [[score[0]], [score[1]]]; G.stat[0].far = 120; G.finish(''); X.run(4); return `${el('resTitle').textContent} ${el('resBody').innerHTML.replace(/.*duo-score/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')}`; }, helped = end([3, 1], { help: [false, true] }), far0 = N.farBest(), won = end([2, 0]), lost = end([0, 2]);
    assert(/^이겼어요!.*‘보통’을 1번/.test(helped) && far0 === 0 && /‘보통’을 2번/.test(won) && /^아쉽게 졌어요/.test(lost) && /2번/.test(lost) && N.together(1) === 2 && N.together(0) === 0 && N.farBest() === 120 && JSON.parse(X.st['nolja.baseball.records']).team.join() === '0,2,0' && !N.beaten(1), `함께 이긴 횟수를 셈, 한 사람이라도 아이 도움을 쓰면 가장 멀리 친 공으로는 안 셈 (${won.trim()})`);
    const got = []; X.sb.Nolja.stickers = { give(id, who) { got.push(`${id} ${who}`); return true; }, look() { return 0; } }; X.begin({ play: 'team', innings: 3 }); const G = N.G, settle = () => { X.until(() => G.ph === 'set' && G.pt < 0.1, 9); G.settle({ outs: 0, bases: [null, null, null], hit: true, kind: 'single', runs: [], dist: 40, text: '안타!' }); X.run(0.05); }; settle(); settle(); G.half = 1; settle(); const hits = got.splice(0).join(); X.N.game.behind[0] = true; G.score = [3, 1]; G.finish(''); X.run(0.1); assert(hits === 's-hit 0,s-hit 1' && got.join() === 's-back -1,s-duo -1' && !X.errors.length, `스티커는 친 사람 것으로, 컴퓨터가 친 것은 안 셈 · 뒤집기와 이긴 것은 둘의 것 (${hits} · ${got})`);
    got.length = 0; const G3 = X.begin({ play: 'team' }); G3.score = [1, 2]; G3.finish(''); X.run(0.1); const down = got.splice(0).join(); const G4 = X.begin({ play: 'team' }); G4.score = [2, 0]; G4.finish(''); X.run(0.1); assert(!down && got.join() === 's-duo -1,s-zero -1', `한 팀으로 지면 안 붙고, 한 점도 안 주면 완봉승까지 (${got})`);
  }
  {   // 화면이 늦는 TV에서 보정을 올렸을 때 · 도끼처럼 곧장 내려치는 아이
    const out = []; for (const ms of [100, 200]) { const X = boot({ seed: 21 }), r = rng(33), G = X.begin({ innings: 1, latencyMs: ms, help: [true, true] }), men = [joyMan(X, 0, 'R', r), joyMan(X, 1, 'L', r)]; let last = null, got = 0; play(X, men, 8, G => { if (G.sw && G.sw !== last) { last = G.sw; got++; } }); out.push([men[0].swings + men[1].swings, got]); } assert(out.every(([a, b]) => a > 5 && b >= a - 1), `보정 100 · 200ms: 화면에 맞춰 늦게 휘두른 것도 다 셈 (${out.map(o => o.join(' → '))})`);
  }
}

// ============================================================
// c) 난이도 (사람 흉내): 컴퓨터 쉬움·보통 · f) 어려움 · 둘이 · 더비
// ============================================================
if (on('c') || on('f')) {
  const { BB } = boot(), P1 = { human: 0, order: ALL }, P2 = { human: 1, order: ALL }, CPU = { human: -1, order: ALL }, T = {}, times = [], LV = ['쉬움', '보통', '어려움'];
  const rate = (o, men, seed, n = 50) => { const r = rng(seed), q = { win: 0, draw: 0, min: 0, a: 0, b: 0, hr: 0, top: 0, k: 0 }; for (let i = 0; i < n; i++) { const { G, min, stuck } = simulate(BB, o, men, r), [a, b] = G.score; q.stuck = q.stuck || stuck; q.min += min / n; q.a += a / n; q.b += b / n; q.hr += G.stat[0].hr / n; q.k += G.stat[1].k / n; q.top = Math.max(q.top, a); q.win += (a > b) / n; q.draw += (a === b) / n; } return q; };
  const match = (key, level, foe, men, seed) => { const q = T[key] = rate({ mode: 'match', innings: 3, level, sides: [P1, foe] }, men, seed); times.push(q); console.log(`  ${key}: 이김 ${pct(q.win)} 비김 ${pct(q.draw)} · ${q.a.toFixed(1)}:${q.b.toFixed(1)} · 홈런 ${q.hr.toFixed(1)} · 잡은 삼진 ${q.k.toFixed(1)} · ${q.min.toFixed(1)}분`); }, solo = (level, who, seed) => match(`${LV[level]} · ${who}`, level, CPU, [MEN[who]], seed), long = () => assert(times.every(q => !q.stuck && q.min > 3.5 && q.min < 9), `3회 한 판이 ${Math.min(...times.map(q => q.min)).toFixed(1)}~${Math.max(...times.map(q => q.min)).toFixed(1)}분`);
  if (on('c')) {
    console.log('\n[난이도] 3회 승부를 50판씩: 컴퓨터 실력 · 사람'); solo(0, '처음', 40); solo(0, '보통', 41); solo(1, '처음', 42); solo(1, '보통', 43); solo(1, '고수', 44); long();
    assert(T['쉬움 · 처음'].win > 0.7 && T['쉬움 · 보통'].win > 0.75, `쉬움은 처음 하는 사람도 이길 만함 (${pct(T['쉬움 · 처음'].win)})`); assert(T['보통 · 보통'].win > 0.35 && T['보통 · 보통'].win < 0.8 && T['보통 · 고수'].win > T['보통 · 처음'].win, `보통은 보통 사람과 비슷하게 겨룸 (${pct(T['보통 · 보통'].win)})`);
    const mix = rate({ mode: 'match', innings: 3, level: 1, sides: [P1, CPU], mix: true }, [MEN.보통], 43, 30); assert(T['쉬움 · 보통'].k > 1.5 && T['보통 · 보통'].k > 0.8 && mix.k > T['보통 · 보통'].k * 1.6 && mix.b < T['보통 · 보통'].b, `한 판에 삼진을 몇 번은 잡음: 쉬움 ${T['쉬움 · 보통'].k.toFixed(1)} · 보통 ${T['보통 · 보통'].k.toFixed(1)}, 빠른 공과 느린 공을 섞으면 ${mix.k.toFixed(1)}`);
  }
  if (on('f')) {
    times.length = 0; console.log('\n[난이도] 어려움 · 둘이 · 더비'); solo(2, '처음', 45); solo(2, '보통', 46); solo(2, '고수', 47); assert(T['어려움 · 고수'].k > 0.4, `어려움에서도 삼진이 나옴 (${T['어려움 · 고수'].k.toFixed(1)})`); match('둘이', 1, P2, [MEN.보통, MEN.보통], 60); long(); const D = T.둘이;
    assert(T['어려움 · 처음'].win < 0.35 && T['어려움 · 고수'].win > 0.25 && T['어려움 · 고수'].win < 0.75, `어려움은 고수도 질 때가 많음 (고수 ${pct(T['어려움 · 고수'].win)} · 처음 ${pct(T['어려움 · 처음'].win)})`); assert(D.win > 0.25 && D.win < 0.7 && Math.abs(D.a - D.b) < 1.2, `둘이 하면 먼저 치나 나중에 치나 고름 (${D.a.toFixed(1)}:${D.b.toFixed(1)})`);
    const B = {}; let seed = 48; for (const who of ['처음', '보통', '고수']) { const q = B[who] = rate({ mode: 'derby', balls: 10, level: 1, sides: [P1, { ...CPU, off: true }] }, [{ ...MEN[who], loft: [0.3, 0.9], eye: 0 }], seed++); console.log(`  홈런 더비 · ${who}: ${q.a.toFixed(0)}점 (최고 ${q.top}) · 홈런 ${q.hr.toFixed(1)}개 · ${q.min.toFixed(1)}분`); } assert(B.처음.a > 20 && B.보통.a > B.처음.a && B.고수.a > B.보통.a + 5 && B.고수.a < 90, `더비는 잘할수록 점수가 높음 (${['처음', '보통', '고수'].map(w => B[w].a.toFixed(0)).join(' → ')})`);
  }
}

// ============================================================
// e) 막 누르기
// ============================================================
if (on('e')) {
  console.log('\n[막 누르기]');
  {
    const CODES = ['Space', 'KeyE', 'KeyQ', 'KeyR', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Slash', 'Period', 'Comma', 'KeyM', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyU', 'KeyO', 'KeyI', 'KeyJ', 'KeyK', 'KeyL', 'KeyF', 'Tab', 'Digit1']; let done = 0, picks = 0, odd = '';
    for (let round = 0; round < 6; round++) {
      const r = rng(70 + round), X = boot({ seed: 80 + round, audio: round === 5, store: { 'baseball.mode': round % 2 ? '1p' : '2p', 'baseball.play': round % 3 === 2 ? 'derby' : round === 4 ? 'team' : 'match', 'baseball.innings': 1, 'baseball.balls': 5, 'baseball.help': [round > 3, false] } }), { N } = X, ps = round % 2 ? [pad(0)] : [pad(0), pad(1, 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')]; X.setPads(ps); const jc = newJc('R', 0); if (round % 3 === 1) X.JC.list.push(jc); const heldK = new Set(); let was = '';
      for (let i = 0; i < 60 * 240 && !odd; i++) {
        if (r() < 0.2) { const c = CODES[Math.floor(r() * CODES.length)]; if (heldK.has(c)) { heldK.delete(c); X.up(c); } else { heldK.add(c); X.down(c); } } if (r() < 0.02) X.tap('Enter'); if (r() < 0.0015) X.tap('Escape'); for (const p of ps) { if (r() < 0.15) { const b = Math.floor(r() * 17); if (b !== 16) p.set(b, !p.buttons[b].pressed); } if (r() < 0.1) p.axes[Math.floor(r() * 2)] = r() * 2 - 1; }
        if (X.JC.list.length && r() < 0.03) { const h = X.JC.handlers; if (r() < 0.3) h.buttons(0, 1 << Math.floor(r() * 20), jc); else { h.swingstart(0, CLOCK.now, jc); h.swing(0, r(), CLOCK.now, jc); } } if (r() < 0.0005) X.fire('blur', ''); X.step(); const G = N.G, s = N.game.state; if (s !== was) { if (s === 'result') done++; if (s === 'select') picks++; was = s; }
        if (![G.ball.x, G.ball.y, G.ball.h, G.t].every(Number.isFinite) || G.strikes > 2 || G.balls > 3 || G.outs > 3 || X.open('menu') + X.open('select') + X.open('result') > 1 || X.errors.length) odd = `${round}번째 ${(i / 60).toFixed(0)}초 ${s} ${G.ph} ${X.errors[0] ? X.errors[0].slice(0, 300) : ''}`;
      }
    } assert(!odd && done > 2 && picks > 2, `키보드 · 패드 · 조이콘을 4분씩 여섯 번 막 눌러도 안 멈추고 오류 없음 (끝까지 간 판 ${done} · 주장 고르기 ${picks}번)${odd ? ' — ' + odd : ''}`); assert(!sound.bad.length, `소리 값도 멀쩡함${sound.bad[0] ? ' — ' + sound.bad[0] : ''}`);
  }
}

// ============================================================
// d) 그림 (가짜 그래픽 장치)
// ============================================================
if (on('d')) {
  console.log('\n[그림]'); const X = boot({ draw: true, audio: true, seed: 31, store: { 'baseball.mode': '2p', quality: 'high' } }), { N, gpu } = X, S = N.settings; X.paint(3); const SC = N.SC, live = () => { const seen = new Set([-1, 0, 1, 2, 3, 4, 5, 6, 7].map(n => X.BB.kid(n))); SC.scene.traverse(o => { if (o.geometry) seen.add(o.geometry); }); return [[...gpu.live.geo].filter(g => !seen.has(g)).length, gpu.live.tex.size]; }; let oops = '', where = '';
  const frames = (n, dt = 1 / 30) => { for (let i = 0; i < n && !oops; i++) try { X.step(dt); } catch (e) { oops = `${where}: ${(e.stack || String(e)).split('\n').slice(0, 3).join(' ')}`; } }, until = (f, n = 900) => { while (n-- && !f() && !oops) frames(1); return !!f(); }, most = [], cams = new Set(), note = q => { most.push([q, gpu.calls, Math.round(gpu.tris / 1000)]); gpu.calls = gpu.tris = 0; };
  const force = hit => { const C = X.BB.ball.contact; X.BB.ball.contact = () => ({ foul: false, q: 1, sweet: true, early: false, ...hit }); until(() => N.G.canPitch); if (N.G.pitHuman >= 0) N.G.release({ kind: ['fast', 'left', 'drop', 'slow', 'right'][Math.floor(N.G.t) % 5], pow: 0.6, x: 0.05, h: 0.8, delay: 0.3 }); until(() => N.G.ph === 'fly'); if (N.G.batHuman >= 0) { until(() => N.G.ft > N.G.pit.T - 0.1, 200); N.G.swing({ lead: N.G.pit.T - N.G.ft, pow: 0.9, loft: 0.4 }); } else { N.G.cpuAt = N.G.pit.T - 0.1; N.G.cpuSwing = { lead: 0.1, pow: 0.9, loft: 0.4 }; } until(() => N.G.ph === 'play', 200); X.BB.ball.contact = C; until(() => N.G.ph !== 'play'); frames(20); };
  const tour = (q, mode, play) => {
    where = `${q} ${mode} ${play}`; Object.assign(S, { mode, play, innings: 1, balls: 5, level: 1, quality: q }); N.applyQuality(q); N.toMenu(); for (let k = 0; k < 4; k++) frames(230, 1 / 30); N.openSelect(); frames(4); N.selMove(0, 1); N.selReady(0, true); frames(8); N.startGame(); frames(40); until(() => N.G.ph === 'set');
    force({ ev: 44, la: 31, sa: 12 }); force({ ev: 27, la: 9, sa: -14 }); force({ ev: 31, la: 38, sa: 20 }); if (play !== 'derby') { N.G.outs = 2; force({ ev: 15, la: 50, sa: 5 }); until(() => N.G.ph === 'swap'); frames(60); until(() => N.G.ph === 'set'); force({ ev: 24, la: -4, sa: -20 }); force({ ev: 36, la: 20, sa: 2 }); }
    N.pause(); frames(5); N.resume(); N.G.finish(''); frames(170); const open = X.open('result'); frames(60); note(q); return open;
  };
  const cam = SC.C, seeCam = () => cams.add(cam.mode); const step = X.step; X.step = dt => { step(dt); seeCam(); };
  const ok = [tour('high', '2p', 'match'), tour('low', '1p', 'match'), tour('mid', '2p', 'team'), tour('mid', '1p', 'derby'), tour('lowest', '2p', 'derby')]; ok.push(tour('high', '1p', 'match')); const first = live(); for (const q of ['low', 'high', 'mid', 'low', 'high']) { N.applyQuality(q); frames(3); } for (let i = 0; i < 6; i++) { X.sb.innerWidth = 1280 + i * 100; X.fire('resize', ''); frames(2); } ok.push(tour('high', '2p', 'derby')); const again = live();
  assert(!oops && !X.errors.length && ok.every(Boolean), `메뉴 시범 → 주장 고르기 → 경기 → 결과를 네 단계 그래픽으로 그림 (${gpu.draws}번, 카메라 ${[...cams].filter(Boolean).join(' ')})${oops || X.errors[0] ? ' — ' + (oops || X.errors[0]).slice(0, 500) : ''}`); assert(!gpu.bad.length, `그리라고 넘긴 자리·색·점·셰이더 값이 모두 멀쩡함${gpu.bad.length ? ' — ' + gpu.bad.slice(0, 5).join(' / ') : ''}`);
  assert(again.every((v, k) => v <= first[k]), `그래픽 단계와 화면 크기를 바꿔도 모양과 그림이 안 쌓임 (안 쓰는 모양·그림 ${first.join('·')} → ${again.join('·')})`); assert(most.every(([, n, t]) => n < 48 && t < 150), `한 화면에 그리는 양이 넘치지 않음 (${most.map(([q, n, t]) => `${q} ${n}번 ${t}천`).join(' · ')})`); assert(['bat', 'pit', 'side', 'play', 'swap', 'hero', 'select', 'result'].every(c => cams.has(c)), '카메라가 모든 장면을 비춤');
}

console.log(bad ? `\n${bad}개 실패` : `\n모두 통과 (${good})`);
