// 동물 운동회 시뮬레이션 시험: 그림(WebGL) 없이 진짜 field.js를 가짜 화면에서 돌림. 그림 코드(운동장 · 소품 · 장면)는 따로 가짜 그래픽 장치에 그려 봄
// 종목마다의 규칙과 난이도 · 조이콘 몸짓 · 화면 흐름 · 키보드 · 패드 · 조이콘으로 한 판씩 · 소리 · 기록 · 막 누르기.  실행: node tools/test_field.js
//  test_all.js는 넷으로 나눠 동시에: node tools/test_field.js a (규칙 · 난이도 · 조이콘 몸짓) · b (화면 흐름과 컨트롤러마다 한 판씩) · c (그림) · d (막 누르기 · 소리)
const fs = require('fs'), vm = require('vm'), path = require('path');
const { CLOCK, sound, rng, page, pad } = require('./fake.js'), SIM = require('./joysim.js'), root = path.join(__dirname, '..'), R = Math.PI / 180;
const files = ['shared/store.js', 'shared/audio.js', 'shared/joycon.js', 'shared/pads.js', 'games/baseball/cast.js', ...['rules', 'moves', 'sound', 'hud', 'field'].map(n => `games/field/${n}.js`)], drawn = ['games/neon/gfx.js', 'games/baseball/kids.js', ...['ground', 'props', 'scene'].map(n => `games/field/${n}.js`)];
const read = f => new vm.Script(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f }), scripts = files.map(read), drawScripts = () => ['shared/vendor/three.min.js', ...files.slice(0, 6), ...drawn, ...files.slice(6)].map(read);
console.log('문법 OK');
const part = process.argv[2] || '', on = p => !part || part === p;
let bad = 0, good = 0; const assert = (c, msg) => { if (!c) { bad++; process.exitCode = 1; console.log('❌ ' + msg); } else { good++; console.log('✅ ' + msg); } };
const pct = v => Math.round(v * 100) + '%', IDS = ['dash', 'tug', 'gourd', 'rope', 'spoon', 'relay'], sum = a => a.reduce((x, y) => x + y, 0);

// ---------- 게임 한 벌 켜기 (난수·시계를 고정) ----------
function boot(o = {}) {
  const two = () => 2, lists = {}, P = page({ flag: '__FD_HEADLESS', seed: o.seed || 0x2b57ace1, store: o.store || {}, audio: !!o.audio, draw: !!o.draw, lists, many: { fieldHud: { '.fh-side .pt': two, '.fh-strip .m': two, '.hp': two, '.hp i': two, '.hp b': two, '.hearts.s0 svg': () => 3, '.hearts.s1 svg': () => 3, '.fh-ring': two, '.fh-ring i': two, '.fh-tag': two, '.fh-tag b': two, '.fh-word': two, '.fh-word b': two, '.fh-keys': two, '.lane u': () => 8 } } }), { sb, el, fire } = P;
  const btns = {}; for (const [row, key, vals] of [['modeRow', 'mode', ['2p', '1p']], ['playRow', 'play', ['day', ...IDS]], ['lvRow', 'lv', ['0', '1', '2']], ['qRow', 'q', ['auto', 'high', 'mid', 'low', 'lowest']]]) { lists[`#${row} button`] = btns[row] = vals.map(v => { const b = P.mk(''); b.dataset[key] = v; return b; }); }
  const given = []; sb.addEventListener = ((f) => f)(sb.addEventListener); const gpu = P.load(o.draw ? drawScripts() : scripts), N = sb.__FD; sb.Nolja.stickers = { give: (id, p) => given.push([id, p]), look: () => {} };
  const X = Object.assign(P, { N, gpu, btns, given, FD: sb.FD, JC: N.joycon, A: sb.Nolja.audio, PADS: sb.Nolja.pads, down: c => fire('keydown', c), up: c => fire('keyup', c), tap: c => { fire('keydown', c); fire('keyup', c); }, open: id => !el(id).classList.contains('hidden'), text: id => el(id).innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || el(id).textContent, hud: s => el('fieldHud').querySelector(s),
    step(dt = 1 / 60) { CLOCK.now += dt; N.update(dt); if (o.draw) N.render(dt); N.hudFrame(); }, run(sec, each) { for (let k = Math.round(sec * 60); k > 0; k--) { X.step(); if (each && each() === false) return true; } return false; }, until: (f, sec) => X.run(sec, () => !f()),
    paint(n = 1) { while (n--) for (const f of P.raf.splice(0)) f(CLOCK.now * 1000); },   // 다음 그림 차례를 기다리던 일
    begin(more = {}) { Object.assign(N.settings, { mode: '2p', play: 'day', level: 1, kids: [0, 1], help: [false, false] }, more); N.startGame(); return N.G; } });
  N.setClock(() => CLOCK.now); return X;
}

// ---------- 사람 흉내: 종목마다 언제 무엇을 할지 정하고(brain), 손은 컨트롤러마다 다름 ----------
//  hand { step(쪽) 한 걸음 · go() 뛰기·당기기·던지기·바통 · tilt(x, y) 기울기 · hurry(누름) · ok() 준비 }
class Man {
  constructor(X, p, hand, o = {}) { this.X = X; this.p = p; this.hand = hand; this.r = rng(o.seed || 77 + p); this.err = o.err === undefined ? 0.04 : o.err; this.hz = o.hz || 7; this.o = {}; this.G = null; this.did = 0; }
  g() { let a, b, q; do { a = this.r() * 2 - 1; b = this.r() * 2 - 1; q = a * a + b * b; } while (q >= 1 || !q); return a * Math.sqrt(-2 * Math.log(q) / q); }
  tick() {
    const { N } = this.X, G = N.G, p = this.p, h = this.hand; if (N.game.demo || N.game.paused || N.game.state !== 'play') return; if (N.game.step === 'intro') { if (!N.ok[p] && N.clock - N.game.at > 0.8 + p * 0.3) h.ok(); return; } if (N.game.step !== 'go' || !G || G.over) return; if (G !== this.G) { this.G = G; this.o = {}; }
    const o = this.o, t = G.t - N.lag(), id = G.id, lead = (h.lead && h.lead[id]) || 0;   // 화면은 늦게 보이고 게임이 그만큼 거슬러 올라가 셈
    if (id === 'dash' || id === 'relay') { if (G.ph !== 'play') return; o.n = (o.n === undefined ? this.r() / this.hz : o.n) - 1 / 60; if (o.n <= 0) { o.side = -(o.side || 1); h.step(o.side); this.did++; o.n = 1 / this.hz * (0.8 + 0.4 * this.r()); } const r = G.r[p]; if (id === 'dash') { const hd = N.FD_DASH.hurdles[r.next]; if (hd !== undefined && o.at !== r.next && hd - r.x <= r.v * (0.29 + this.err * this.g() * 0.5)) { o.at = r.next; h.go(); } } else if (r.leg < 3 && r.gave < 0 && (r.leg + 1) * 40 - r.x <= 1.2 && o.leg !== r.leg) { o.leg = r.leg; h.go(); } }
    else if (id === 'tug') { for (const b of [...G.beats, ...G.next]) { if (!b.my) b.my = {}; if (b.my[p] === undefined) b.my[p] = b.at + this.err * this.g(); if (b.my[p] !== null && t >= b.my[p] - lead) { b.my[p] = null; h.go(); this.did++; } } }
    else if (id === 'gourd') { const g = G.g[p]; if (G.ph !== 'play' || g.cool > 0) { o.w = undefined; return; } if (o.w === undefined) o.w = this.err * this.g(); const x = G.where(g, 0.56 + o.w + lead - N.lag()); if (Math.abs(x) < 0.12) { o.w = undefined; if (!o.t || G.t - o.t > 0.7) { o.t = G.t; h.go(); this.did++; } } }
    else if (id === 'rope') { if (G.ph !== 'play' || G.stop > 0) return; if (o.at !== G.at) { o.at = G.at; o.when = G.at - 0.19 + this.err * this.g(); } if (o.when !== null && t >= o.when - lead) { o.when = null; h.go(); this.did++; } }
    else if (id === 'spoon') { if (G.ph !== 'play') { h.tilt(0, 0); return; } const s = G.s[p]; h.tilt(...[0, 1].map(i => Math.max(-1, Math.min(1, -0.5 * (s.b[i] * 0.8 + s.w[i] * 0.34) + 0.04 * this.g())))); h.hurry(Math.hypot(...s.b) < 0.3); this.did++; }
  }
}
const KEY = [{ l: 'KeyA', r: 'KeyD', u: 'KeyW', d: 'KeyS', go: 'Space' }, { l: 'ArrowLeft', r: 'ArrowRight', u: 'ArrowUp', d: 'ArrowDown', go: 'Slash' }];
const keyHand = (X, p) => { const K = KEY[p], held = {}, put = (c, want) => { if (!!held[c] !== !!want) { held[c] = want; X[want ? 'down' : 'up'](c); } }; return { step: s => X.tap(s < 0 ? K.l : K.r), go: () => X.tap(K.u), ok: () => X.tap(K.u), hurry: v => put(K.go, v), tilt(x, y) { put(K.l, x < -0.25); put(K.r, x > 0.25); put(K.u, y > 0.25); put(K.d, y < -0.25); }, free() { for (const c in held) put(c, false); } }; };
const padHand = (X, p, gp, b = {}) => { const off = []; const tap = i => { gp.set(i, 1); off.push([i, CLOCK.now + 0.05]); }; return { step: s => tap(s < 0 ? (b.l === undefined ? 4 : b.l) : (b.r === undefined ? 5 : b.r)), go: () => tap(b.go === undefined ? 0 : b.go), ok: () => tap(b.go === undefined ? 0 : b.go), hurry: v => { gp.set(b.hold === undefined ? 1 : b.hold, v); }, tilt(x, y) { gp.axes[0] = x; gp.axes[1] = -y; }, tick() { for (let i = off.length - 1; i >= 0; i--) if (CLOCK.now >= off[i][1]) { gp.set(off[i][0], 0); off.splice(i, 1); } }, free() { gp.axes[0] = gp.axes[1] = 0; for (let i = 0; i < 17; i++) gp.set(i, 0); } }; };
// 조이콘: 지금 손의 모양을 15ms마다 신호로 바꿔 넣음 (팔 흔들기 · 당기기 · 던지기 · 까딱 · 기울이기)
const newJc = (kind, player) => ({ player, seat: player, gyro: 0, armed: true, swinging: false, swingStart: 0, peak: 0, peakT: 0, cool: 0, prevBtn: 0, simple: 0, lastReport: 0, lastPow: 0, lastSwingT: -9, ok: true, device: { opened: false }, kind, name: '조이콘', accel: { x: 0, y: 0, z: 0 }, gyroDps: { x: 0, y: 0, z: 0 } });
const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * x * (10 - 15 * x + 6 * x * x); };
function joyHand(X, p, kind) {
  const jc = newJc(kind, p), acts = []; X.JC.list.push(jc); let T = 0, run = 0, amp = 0, ang = 0, tx = 0, ty = 0, cx = 0, cy = 0, hold = 0;
  const pose = t => {   // 앞을 가리키고 버튼 쪽이 위. 팔꿈치 각도 a, 손의 자리 p
    let a = 0.25 + amp * Math.sin(ang), back = 0, up = 0; for (const q of acts) { const s = t - q.t; if (q.k === 'pull') { const k = s < 0.18 ? ease(s / 0.18) : 1 - ease((s - 0.18) / 0.35); back += 0.22 * k; a += 0.4 * k; } else if (q.k === 'flick') { const k = s < 0.12 ? ease(s / 0.12) : 1 - ease((s - 0.12) / 0.2); a += 0.8 * k; up += 0.03 * k; } else if (q.k === 'throw') { const k = s < 0.34 ? -ease(s / 0.34) * 0 + ease(s / 0.34) * 1.9 : 1.9 - ease((s - 0.34) / 0.16) * 2.5 + ease((s - 0.55) / 0.5) * 0.6; a += k; } }
    const rx = cx * 30 * R, ry = cy * 30 * R, sp = X.N.G && X.N.G.id === 'spoon'; if (sp) { const F = [Math.cos(ry), 0, -Math.sin(ry)], U0 = [Math.sin(ry), 0, Math.cos(ry)], U = [U0[0] * Math.cos(rx), -Math.sin(rx), U0[2] * Math.cos(rx)]; return { top: F, face: U, p: [0.35, 0, 1] }; }
    return { top: [Math.cos(a), 0, Math.sin(a)], face: [-Math.sin(a), 0, Math.cos(a)], p: [0.3 * Math.cos(a) - back, 0, 1 + 0.3 * Math.sin(a) + up] };
  };
  return { jc, lead: { tug: 0.03, gourd: 0.42, rope: 0.03 },   // 움직이기 시작해서 '그 순간'까지 걸리는 시간
     step(s) { run = CLOCK.now + 0.4; }, go() { const id = X.N.G.id; if (id === 'dash' || id === 'relay') hold = 3; else acts.push({ k: id === 'tug' ? 'pull' : id === 'gourd' ? 'throw' : 'flick', t: T }); }, ok() { hold = 3; }, hurry(v) { if (v) hold = Math.max(hold, 2); }, tilt(x, y) { tx = x; ty = y; }, hz: 2.4,
    feed(t0, t1) {
      if (!T) T = t0 - 0.015; while (T + 0.015 <= t1) { const s = T; T += 0.015; amp += ((run > T ? 0.55 : 0) - amp) * 0.12; const a0 = ang, da = 2 * Math.PI * this.hz * 0.015; cx += (tx - cx) * 0.25; cy += (ty - cy) * 0.25; const m2 = u => { ang = a0 + da * u / 0.015; return pose(s + u); }; CLOCK.now = T; const rep = SIM.reports(m2, 0.015, { kind })[0]; ang = a0 + da; if (hold > 0) { hold--; rep.setUint8(kind === 'R' ? 2 : 4, kind === 'R' ? 8 : 4); } X.JC.report(jc, { reportId: 0x30, data: rep }); while (acts.length && T - acts[0].t > 1.2) acts.shift(); }
    }, free() { run = 0; tx = ty = 0; } };
}
function play(X, men, min = 12, each) {   // 결과가 나올 때까지
  const t0 = CLOCK.now, seen = {}; for (let i = 0; i < min * 3600 && X.N.game.state === 'play'; i++) { const a = CLOCK.now; for (const m of men) { m.tick(); if (m.hand.tick) m.hand.tick(); } for (const m of men) if (m.hand.feed) m.hand.feed(a, a + 1 / 60); CLOCK.now = a; X.step(); if (X.N.G) seen[X.N.G.id] = 1; if (each) each(); }
  for (const m of men) if (m.hand.free) m.hand.free(); return { min: (CLOCK.now - t0) / 60, seen: Object.keys(seen) };
}
module.exports = { boot, Man, keyHand, padHand, joyHand, play, IDS, CLOCK, sound, pad, rng };
if (require.main !== module) return;

if (on('b')) {
  // ============================================================
  console.log('\n[화면 흐름]');
  const X = boot(), { N, el } = X; assert(N.game.demo && X.open('menu') && N.G && IDS.includes(N.G.id) && !X.errors.length, `켜면 메뉴와 시범 종목 (${N.G && N.G.id})`);
  { const ids = new Set(); X.run(100, () => { ids.add(N.G.id); }); assert(ids.size === 6 && !X.errors.length, `시범은 여섯 종목을 돌아가며 (${[...ids].join(' ')})`); }
}
console.log(bad ? `\n❌ ${bad}개 실패 (${good}개 통과)` : `\n✅ ${good}개 모두 통과`);
