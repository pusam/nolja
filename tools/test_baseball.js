// 별밤 야구 시뮬레이션 시험: 그림(WebGL) 없이 진짜 baseball.js를 가짜 화면에서 돌림. 그림 코드(선수·야구장·장면)는 따로 가짜 그래픽 장치에 그려 봄
// 공 · 수비와 주루 · 규칙 · 화면 흐름 · 키보드 · 패드 · 조이콘(방망이와 던지기를 흉내 낸 몸짓) · 소리 · 기록 · 난이도(사람 흉내) · 막 누르기.  실행: node tools/test_baseball.js
//  test_all.js는 넷으로 나눠 동시에: node tools/test_baseball.js a (공·규칙·화면·소리) · b (컨트롤러마다 한 판씩, 조이콘 몸짓) · c (난이도, 막 누르기) · d (그림)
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
  const btns = {}; for (const [row, key, vals] of [['modeRow', 'mode', ['2p', '1p']], ['playRow', 'play', ['match', 'derby']], ['lvRow', 'lv', ['0', '1', '2']], ['innRow', 'inn', ['1', '3', '5']], ['ballRow', 'balls', ['5', '10', '20']], ['qRow', 'q', ['auto', 'high', 'mid', 'low', 'lowest']]]) btns[row] = lists[`#${row} button`] = vals.map(v => { const b = P.mk(row); b.dataset[key] = v; return b; });   // 메뉴의 단추들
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
function hand(X, p, press, release, kinds, r, o = {}) {   // 누르고 떼는 것(키보드 · 패드)으로 하는 사람
  let last = null, at = 0, off = -1, held = null; const b = { swings: 0, pitches: 0, err: o.err === undefined ? 0.03 : o.err, tick() {
    const G = X.N.G; if (off >= 0 && CLOCK.now >= off) { release(held); off = -1; } if (X.N.game.state !== 'play' || X.N.game.demo) return;
    if (G.pitHuman === p && G.canPitch && G.pt > 0.7 && off < 0) { held = kinds[Math.floor(r() * kinds.length)]; press(held); off = CLOCK.now + 0.15 + r() * 0.7; b.pitches++; }
    if (G.batHuman === p && G.ph === 'fly') { if (G.pit !== last) { last = G.pit; at = r() < (G.pit.strike ? 0.9 : 0.3) ? G.pit.T + X.BB.ball.gauss(r) * b.err - 0.1 + X.N.lag() : 99; } if (G.ft >= at && off < 0) { at = 99; held = kinds[0]; press(held); off = CLOCK.now + 0.08; b.swings++; } }
  } }; return b;
}
const keyMan = (X, p, r, o) => hand(X, p, k => X.down(KEYS[p][k]), k => X.up(KEYS[p][k]), ['fast', 'slow', 'curve', 'drop'], r, o);
const padMan = (X, p, gp, buttons, r, o) => hand(X, p, i => gp.set(i, 1), i => gp.set(i, 0), buttons, r, o);
// 조이콘: 몸짓을 이어 붙여서 15ms마다 신호를 넣음. 쉬는 동안에도 손은 조금씩 흔들림
const newJc = (kind, player) => ({ player, seat: player, gyro: 0, armed: true, swinging: false, swingStart: 0, peak: 0, peakT: 0, cool: 0, prevBtn: 0, simple: 0, lastReport: 0, lastPow: 0, lastSwingT: -9, ok: true, device: { opened: false }, kind });
function joyMan(X, p, kind, r, o = {}) {
  const jc = newJc(kind, p), hd = o.hand || 1, sm = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }, mix = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u), unit = v => { const n = Math.hypot(...v) || 1; return v.map(q => q / n); }; X.JC.list.push(jc);
  const stand = { bat: SIM.bat(hd, 9)(0), pit: SIM.pitch(9)(0) }; let queue = [], t = 0, role = 'bat', last = null, pose = stand.bat;
  const put = (m, dur) => { queue.push(...SIM.reports(m, dur, { kind })); pose = m(dur); }, wait = dur => { const s = pose, a = r() * 6, b = r() * 6; put(q => { const w = 0.012 * Math.sin(q * 7 + a) * Math.sin(Math.PI * q / dur), y = 0.01 * Math.sin(q * 5 + b) * Math.sin(Math.PI * q / dur); return { top: unit([s.top[0] + w, s.top[1] + y, s.top[2]]), face: s.face, p: s.p }; }, dur); };
  const turnTo = (to, dur) => { const s = pose, up = [0, 0, 1]; put(q => { const u = sm(q / dur), top = unit(mix(s.top, to.top, u).map((v, i) => v + 0.25 * up[i] * Math.sin(Math.PI * u))), f = mix(s.face, to.face, u), d = f[0] * top[0] + f[1] * top[1] + f[2] * top[2]; return { top, face: unit(f.map((v, i) => v - d * top[i])), p: mix(s.p, to.p, u) }; }, dur); };
  const b = { jc, swings: 0, pitches: 0, err: o.err === undefined ? 0.03 : o.err, tick() {
    const G = X.N.G; if (X.N.game.state === 'play' && !X.N.game.demo) {
      const want = G.pitHuman === p ? 'pit' : 'bat'; if (want !== role) { role = want; queue.length = 0; turnTo(stand[want], 1.3); }
      if (role === 'pit' && want === 'pit' && G.canPitch && G.pt > 0.9 && queue.length < 8 && !X.N.arm.on) { queue.length = 0; const m = SIM.pitch(0.95, { v: 1000 + r() * 800 }); pose = stand.pit; put(m, m.end); b.pitches++; }
      if (role === 'bat' && want === 'bat' && G.ph === 'fly' && G.pit !== last) { last = G.pit; if (r() < (G.pit.strike ? 0.92 : 0.25)) { queue.length = 0; const m = SIM.bat(hd, G.pit.T - G.ft + X.BB.ball.gauss(r) * b.err + X.N.lag(), { v: 1000 + r() * 700, load: 20 + r() * 25, rise: 10 + r() * 30 }); if (m.from > 0) { put(m, m.end); pose = stand.bat; b.swings++; } } }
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
}

console.log(bad ? `\n${bad}개 실패` : `\n모두 통과 (${good})`);
