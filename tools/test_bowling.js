// 볼링 로직 시뮬레이션 테스트: 가짜 DOM으로 스크립트를 돌려 (3D 장면은 WebGL 없이 갱신만)
// 점수 계산·핀 물리·경기 흐름·마지막 프레임·CPU 실력·조이콘·게임패드·범퍼·소리, 메뉴·입력 막 누르기를 확인.  실행: node tools/test_bowling.js
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..');
const files = ['shared/vendor/three.min.js', 'shared/store.js', 'shared/audio.js', 'shared/joycon.js', 'shared/pads.js', 'shared/characters.js', 'games/bowling/bowling.js'];
const scripts = files.map(f => fs.readFileSync(path.join(root, f), 'utf8'));
for (const s of scripts) new vm.Script(s);
console.log('문법 OK');

let now = 1.0;
const noop = () => {};
const draw = { calls: 0, nan: 0, nanAt: '' };
function fakeCtx() {
  const t = {};
  return new Proxy(t, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'measureText') return () => ({ width: 60 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop: noop });
      return (...args) => {
        draw.calls++; if (k === 'fillText' && draw.texts) draw.texts.push(String(args[0]));
        for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) { draw.nan++; draw.nanAt = String(k); }
      };
    },
    set(o, k, v) { o[k] = v; return true; },
  });
}
const els = {};
function mkEl(id) {
  const cls = new Set(['pause', 'result', 'hidWarn', 'select', 'cpuRow'].includes(id) ? ['hidden'] : []);
  return {
    id, style: {}, dataset: {}, value: '', checked: false, textContent: '', innerHTML: '', tagName: 'DIV', hidden: false,
    classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : !!f; on ? cls.add(c) : cls.delete(c); } },
    addEventListener: noop, blur: noop, getContext: () => fakeCtx(), width: 0, height: 0, replaceWith: noop, prepend: noop, setAttribute: noop,
  };
}
const el = id => els[id] || (els[id] = mkEl(id));
const errors = [];
const windowEvents = {};
let randomSeed = 0x2468ace1;   // 핀 물리·CPU가 실행마다 달라지지 않게 고정
const testMath = Object.create(Math);
testMath.random = () => { randomSeed = (1664525 * randomSeed + 1013904223) >>> 0; return randomSeed / 4294967296; };
let pilotSeed = 0x13579bdf;   // 테스트 코드가 쓰는 난수도 따로 고정
const prand = () => { pilotSeed = (1103515245 * pilotSeed + 12345) >>> 0; return pilotSeed / 4294967296; };
let pads = [];
// 가짜 WebAudio: 소리 코드가 예외 없이 도는지 확인. 값이 NaN이거나 시간이 음수, 지수 변화가 0 이하면 기록
const audioLog = { nodes: 0, starts: 0, bad: [] };
function fakeParam(name) {
  const p = { value: 0, cancelScheduledValues: () => p };
  const check = kind => (v, t) => { if (!Number.isFinite(v) || !Number.isFinite(t) || t < 0 || (kind === 'exp' && v <= 0)) audioLog.bad.push(`${name}.${kind}(${v}, ${t})`); return p; };
  p.setValueAtTime = check('set'); p.linearRampToValueAtTime = check('lin'); p.exponentialRampToValueAtTime = check('exp'); p.setTargetAtTime = check('target');
  return p;
}
function fakeNode(params = []) {
  audioLog.nodes++;
  const n = { connect: x => x, disconnect: noop,
    start: (t = 0) => { audioLog.starts++; if (!Number.isFinite(t) || t < 0) audioLog.bad.push('start ' + t); },
    stop: (t = 0) => { if (!Number.isFinite(t) || t < 0) audioLog.bad.push('stop ' + t); } };
  for (const k of params) n[k] = fakeParam(k);
  return n;
}
class FakeAudioContext {
  constructor() { this.sampleRate = 8000; this.state = 'running'; this.destination = fakeNode(); this.t0 = now; }
  get currentTime() { return Math.max(0, now - this.t0); }
  createGain() { return fakeNode(['gain']); }
  createOscillator() { return fakeNode(['frequency', 'detune']); }
  createBiquadFilter() { return fakeNode(['frequency', 'Q', 'gain']); }
  createBufferSource() { return fakeNode(['playbackRate']); }
  createDynamicsCompressor() { return fakeNode(['threshold', 'ratio', 'attack', 'release', 'knee']); }
  createBuffer(ch, len, rate) { const d = new Float32Array(len); return { length: len, sampleRate: rate, duration: len / rate, getChannelData: () => d }; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
}
const storage = {};
const sandbox = {
  __BW_HEADLESS: '3d',
  Math: testMath,
  AudioContext: FakeAudioContext,
  document: { getElementById: el, createElement: () => mkEl(''), querySelectorAll: () => [], body: mkEl('body'),
    addEventListener: noop, documentElement: { requestFullscreen: noop }, fullscreenElement: null, hidden: false, exitFullscreen: noop },
  navigator: { getGamepads: () => pads },
  performance: { now: () => now * 1000 },
  requestAnimationFrame: noop, localStorage: { getItem: k => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); } },
  innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1,
  console: { log: (...a) => console.log(...a), warn: noop, error: (...a) => errors.push(a.map(String).join(' ')) },
  setTimeout: noop, setInterval: noop, clearTimeout: noop, clearInterval: noop, location: { protocol: 'https:' },
  addEventListener: (name, fn) => { (windowEvents[name] || (windowEvents[name] = [])).push(fn); },
};
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const s of scripts) vm.runInContext(s, sandbox);
const BW = sandbox.__BW, G = BW.game, pins = BW.pins, ball = BW.ball, JC = BW.joycon, B = JC.BTN, AU = sandbox.Nolja.audio;
const assert = (c, msg) => { if (!c) { console.log('❌ ' + msg); process.exitCode = 1; } else console.log('✅ ' + msg); };
const keyEv = (type, code) => { for (const f of windowEvents[type] || []) f({ code, key: code, repeat: false, preventDefault: noop, target: null }); };
const press = code => keyEv('keydown', code), release = code => keyEv('keyup', code), tap = code => { press(code); release(code); };
// 60fps로 sec초 동안 돌림. each(i)가 false를 돌려주면 멈춤. render: 3프레임마다 3D·HUD도 그림
function run(sec, each, render = true) {
  const n = Math.round(sec * 60);
  for (let i = 0; i < n; i++) { now += 1 / 60; BW.update(); if (render && i % 3 === 0) BW.render(); if (each && each(i) === false) return i; }
  return n;
}
const runUntil = (f, sec, render = true) => run(sec, () => !f(), render);
const finite = o => Object.values(o).every(v => typeof v !== 'number' || Number.isFinite(v));
// 핀 물리만 따로: 열 개 세우고 공 하나를 굴려 서 있는 핀 번호(1~10)를 돌려줌
function rollAlone(x0, angDeg, spin, pow, bumper = false) {
  BW.resetRack();
  const v = BW.speedOf(pow), a = angDeg * Math.PI / 180;
  Object.assign(ball, { x: x0, z: 0.05, y: 0, vx: v * Math.sin(a), vz: v * Math.cos(a), spin, st: 'lane', bumper, hitT: -1, gutT: -1, pitT: -1, bumps: 0 });
  for (const q of pins) q.res = 0.75 + prand() * 0.5;   // 테스트 쪽 난수도 고정
  BW.sim.t = 0; BW.sim.acc = 0;
  let settle = 0, steps = 0, bad = false;
  while (steps++ < 240 * 15) {
    BW.physicsStep(1 / 240);
    if (!finite(ball) || !pins.every(finite)) bad = true;
    if (ball.st === 'pit' && BW.pinsSettled()) { if ((settle += 1 / 240) > 0.45) break; } else settle = 0;
  }
  return { left: pins.filter(q => q.st === 'up').map(q => q.i + 1), t: steps / 240, bad };
}
const hookTo = (tx, spin, pow) => { const x0 = spin ? -Math.sign(spin) * 0.18 : tx; return rollAlone(x0, BW.solveAngle(x0, spin, BW.speedOf(pow), tx), spin, pow); };
function startGame(cards, frames) {   // 카드(선수)를 정해서 바로 시작
  BW.settings.frames = frames;
  BW.sel.cards = cards.map((c, i) => Object.assign({ slot: i, ch: i, bumper: false, ready: true, cpu: -1 }, c));
  el('menu').classList.add('hidden');
  BW.startMatch();
}

// ---------- 1. 점수 계산 ----------
console.log('\n[1] 점수 계산');
const score = fr => BW.totalOf({ frames: fr }, 10);
const T10 = fr => BW.frameTotals(fr, 10);
assert(score(Array(9).fill([10]).concat([[10, 10, 10]])) === 300, '퍼펙트 게임 300점');
assert(score(Array(9).fill([5, 5]).concat([[5, 5, 5]])) === 150, '모두 5·5 스페어 150점');
assert(score(Array(10).fill([9, 0])) === 90, '모두 9·0 90점');
assert(score(Array(10).fill([0, 0])) === 0, '모두 도랑 0점');
const ex = [[10], [7, 3], [9, 0], [10], [0, 8], [8, 2], [0, 6], [10], [10], [10, 8, 1]];
assert(T10(ex).join(',') === '20,39,48,66,74,84,90,120,148,167', `흔한 예시 점수판 ${T10(ex).join(',')} (167점)`);
assert(T10([[10], [10]]).join(',') === ',' && BW.totalOf({ frames: [[10], [10]] }, 10) === 20, '보너스를 기다리는 스트라이크는 칸이 비고, 합계는 지금까지 쓰러뜨린 만큼');
assert(T10([[7, 3]]).join(',') === '' && T10([[7, 3], [4]]).join(',') === '14,', '스페어 칸은 다음 공 하나를 보고 채움');
assert(BW.frameTotals([[10], [10], [10, 9, 1]], 3).join(',') === '30,59,79', '3프레임 게임: 마지막 프레임 보너스까지 (79점)');
assert(BW.frameMarks([10], false).join('') === 'X' && BW.frameMarks([7, 3], false).join(' ') === '7 /' && BW.frameMarks([0, 0], false).join(' ') === '- -', '칸 표시: X · 7 / · - -');
assert(BW.frameMarks([10, 10, 10], true).join(' ') === 'X X X' && BW.frameMarks([9, 1, 10], true).join(' ') === '9 / X' && BW.frameMarks([10, 7, 3], true).join(' ') === 'X 7 /' && BW.frameMarks([0, 10, 5], true).join(' ') === '- / 5', '마지막 프레임 칸 표시 (X X X · 9 / X · X 7 / · - / 5)');
assert(BW.frameDone([10], false) && BW.frameDone([3, 4], false) && !BW.frameDone([3], false), '보통 프레임: 스트라이크면 한 공, 아니면 두 공');
assert(!BW.frameDone([10, 3], true) && BW.frameDone([10, 3, 4], true) && BW.frameDone([3, 4], true) && !BW.frameDone([3, 7], true), '마지막 프레임: 스트라이크·스페어면 세 번째 공');
assert(BW.needRack([10], true) && !BW.needRack([10, 7], true) && BW.needRack([10, 10], true) && BW.needRack([3, 7], true) && !BW.needRack([3], true), '마지막 프레임 핀 다시 세우기 (스트라이크·스페어 뒤에만)');
assert(BW.isSplit([7 - 1, 10 - 1]) && BW.isSplit([4 - 1, 6 - 1]) && BW.isSplit([3 - 1, 10 - 1]) && !BW.isSplit([4 - 1, 5 - 1]) && !BW.isSplit([1 - 1, 7 - 1, 10 - 1]) && !BW.isSplit([10 - 1]), '스플릿 판정 (7-10 · 4-6 · 3-10은 스플릿, 4-5·1번이 서 있으면 아님)');

// ---------- 2. 핀 물리 ----------
console.log('\n[2] 핀 물리 (공 하나씩 따로 굴림)');
assert(BW.SPOTS.length === 10 && Math.abs(BW.SPOTS[0].z - 18.29) < 1e-6 && Math.abs(BW.SPOTS[6].x + 0.4572) < 1e-6 && Math.abs(BW.SPOTS[9].x - 0.4572) < 1e-6, '핀 자리: 1번 18.29m · 7번 왼쪽 · 10번 오른쪽 (30.48cm 정삼각형)');
const stat = (n, f) => { let strikes = 0, sum = 0, bad = 0, maxT = 0; for (let k = 0; k < n; k++) { const r = f(k); if (!r.left.length) strikes++; sum += 10 - r.left.length; if (r.bad) bad++; maxT = Math.max(maxT, r.t); } return { strikes, avg: sum / n, bad, maxT }; };
const pocket = stat(40, () => hookTo(0.065, -0.55, 0.65));
assert(pocket.strikes >= 24 && pocket.avg >= 9.3, `휘어 들어간 포켓(1·3번 사이): 40번 중 스트라이크 ${pocket.strikes}번 · 평균 ${pocket.avg.toFixed(1)}개`);
const nose = stat(40, () => hookTo(0, 0, 0.65));
assert(nose.strikes <= 8 && nose.avg >= 6.5, `1번 핀 정면: 스트라이크 ${nose.strikes}번 (드묾) · 평균 ${nose.avg.toFixed(1)}개 (스플릿·남는 핀)`);
const brush = stat(30, () => hookTo(0.17, 0, 0.65));
assert(brush.strikes <= 2 && brush.avg < 8, `1번 핀을 스치고 지나감: 30번 중 스트라이크 ${brush.strikes}번 (튕긴 핀이 1번을 넘어뜨릴 때만) · 평균 ${brush.avg.toFixed(1)}개`);
const corner = stat(20, () => rollAlone(-0.3, BW.solveAngle(-0.3, 0, BW.speedOf(0.6), 0.46), 0, 0.6));
assert(corner.avg >= 0.9 && corner.avg <= 2.5, `10번 핀만 노림: 평균 ${corner.avg.toFixed(1)}개 (10번 핀과 그 근처만)`);
assert(pocket.bad + nose.bad + brush.bad + corner.bad === 0, '굴리는 동안 공·핀 위치·속도가 모두 유한함');
assert(Math.max(pocket.maxT, nose.maxT, brush.maxT) < 9, `공을 놓고 핀이 멈출 때까지 ${Math.max(pocket.maxT, nose.maxT).toFixed(1)}초 (9초 안)`);
const gut = rollAlone(0.3, 2.5, 0, 0.6);
assert(gut.left.length === 10 && ball.gutT >= 0 && ball.hitT < 0, '범퍼 없이 옆으로 굴리면 도랑에 빠져 핀을 못 맞힘');
const bump = rollAlone(0.3, 2.5, 0, 0.6, true);
assert(ball.gutT < 0 && ball.bumps >= 1 && bump.left.length < 10, `범퍼가 있으면 튕겨서 핀을 맞힘 (튕김 ${ball.bumps}번, 쓰러진 핀 ${10 - bump.left.length}개)`);
let maxBumpX = 0;
for (let k = 0; k < 20; k++) { BW.resetRack(); Object.assign(ball, { x: (prand() - 0.5) * 0.8, z: 0.05, y: 0, vx: (prand() - 0.5) * 1.2, vz: 6, spin: (prand() - 0.5) * 2, st: 'lane', bumper: true, hitT: -1, gutT: -1, pitT: -1, bumps: 0 }); for (let s = 0; s < 240 * 3.5 && ball.z < 17; s++) { BW.physicsStep(1 / 240); maxBumpX = Math.max(maxBumpX, Math.abs(ball.x)); } }
assert(maxBumpX <= 0.527 - 0.08 && ball.gutT < 0, `범퍼: 아무렇게나 굴려도 공 가운데가 레인 안 (가장 바깥 ${maxBumpX.toFixed(3)}m)`);
const slow = BW.predictPath(0, 0, 0, BW.speedOf(0), {}), fastHook = BW.predictPath(0.2, 0, -1, BW.speedOf(1), { free: true }), slowHook = BW.predictPath(0.2, 0, -1, BW.speedOf(0), { free: true });
assert(slow.z >= 18.29 && !slow.gutter, '가장 느린 공도 핀까지 감 (시속 15km)');
assert(slowHook.x < fastHook.x && fastHook.x < 0.2, `휘기: 느린 공이 더 많이 휨 (느림 ${(0.2 - slowHook.x).toFixed(2)}m · 빠름 ${(0.2 - fastHook.x).toFixed(2)}m)`);
assert(Math.abs(BW.predictPath(0.1, 0, 0, 7, { free: true }).x - 0.1) < 1e-6, '휘기 0이면 똑바로 감');
let solveErr = 0;
for (const [x0, spin, tx] of [[0.2, -0.6, 0.065], [-0.25, 0.5, -0.065], [-0.3, 0, 0.46], [0.3, 0, -0.46]]) solveErr = Math.max(solveErr, Math.abs(BW.predictPath(x0, BW.solveAngle(x0, spin, 6.5, tx), spin, 6.5, { free: true }).x - tx));
assert(solveErr < 0.005, `CPU 조준 계산: 노린 곳과 ${(solveErr * 100).toFixed(2)}cm 차이`);

// ---------- 3. 시범 경기 ----------
console.log('\n[3] 시범 경기 (메뉴 뒤 CPU 둘)');
BW.toMenu();
assert(G.demo && G.players.length === 2 && G.players.every(p => p.cpu >= 0), '메뉴 뒤 시범 경기: CPU 둘');
const t0 = G.stats.throws;
let nanAt = -1;
run(150, i => { if (nanAt < 0 && (!finite(ball) || !pins.every(finite))) nanAt = i; });
assert(nanAt < 0, '150초 동안 공·핀이 모두 유한함');
assert(G.stats.throws - t0 >= 12, `150초에 ${G.stats.throws - t0}번 굴림`);
assert(G.players.every(p => p.frames.length >= 3), `두 CPU 모두 3프레임 넘게 (${G.players.map(p => p.frames.length).join('·')})`);
assert(audioLog.bad.length === 0 && !AU.rl, '시범 경기는 굴러가는 소리 없음');
assert(errors.length === 0, `오류 없음 ${errors.slice(0, 2).join(' / ')}`);

// ---------- 4. 2인 경기 (키보드) ----------
console.log('\n[4] 2인 경기: 메뉴 → 캐릭터 고르기 → 키보드로 굴리기');
AU.init();
BW.settings.mode = 'family'; BW.settings.count = 2; BW.settings.frames = 3;
tap('Enter');
assert(G.state === 'select' && BW.sel.cards.length === 2 && BW.sel.cards.every(c => c.cpu < 0 && !c.ready), 'Enter → 캐릭터 고르기 (사람 카드 둘)');
const ch0 = BW.sel.cards[0].ch;
tap('ArrowRight');
assert(BW.sel.cards[0].ch === (ch0 + 1) % BW.CHARS.length, '→ 로 P1 캐릭터 바꿈');
tap('KeyB');
assert(BW.sel.cards[0].bumper === true && BW.settings.bumpers[0] === true, 'B 로 P1 범퍼 켬 (저장)');
tap('Enter');
assert(BW.sel.cards[0].ready && !BW.sel.cards[1].ready && el('selMsg').textContent.includes('P2'), 'Enter → P1 준비, 이제 P2 차례');
tap('Backspace');
assert(!BW.sel.cards[0].ready, 'Backspace → P1 다시 고르는 중');
tap('Enter'); tap('Enter');
assert(BW.sel.cards.every(c => c.ready) && BW.sel.startAt > 0, '둘 다 준비 → 곧 시작');
run(1.3);
assert(G.state === 'turn' && !G.demo && G.F === 3 && G.players.length === 2 && G.players[0].bumper && !G.players[1].bumper, '경기 시작: 3프레임, P1만 범퍼');
assert(el('menu').classList.contains('hidden') && el('select').classList.contains('hidden'), '메뉴·고르기 창 닫힘');
runUntil(() => G.state === 'aim', 3);
assert(G.state === 'aim' && G.cur === 0, '차례 알림 뒤 P1 조준');
const p0 = G.players[0], x0 = p0.x;
tap('ArrowRight'); tap('ArrowRight');
assert(Math.abs(p0.x - (x0 + 0.054)) < 0.03, `→ 두 번 = 자리 두 칸 (${x0.toFixed(3)} → ${p0.x.toFixed(3)})`);
press('ArrowLeft'); run(0.7); release('ArrowLeft');
assert(p0.x < x0 - 0.05, `← 꾹 누르면 계속 움직임 (${p0.x.toFixed(3)})`);
tap('ArrowDown');
assert(G.step === 1, '↓ → 방향 고르기');
tap('ArrowRight');
assert(p0.ang > -0.3, `→ 로 방향 바꿈 (${p0.ang.toFixed(2)}°)`);
tap('ArrowDown'); tap('ArrowLeft'); tap('ArrowLeft');
assert(G.step === 2 && p0.spin < -0.15, `휘기 고르기 → 왼쪽으로 휨 ${p0.spin.toFixed(2)}`);
tap('ArrowDown');
assert(G.step === 0, '↓ 한 번 더 → 다시 자리');
p0.x = 0.12; p0.ang = -0.3; p0.spin = 0;
press('Space'); run(0.45);
assert(G.charge && BW.chargePow() > 0.4, `Space 꾹 → 힘 막대 ${BW.chargePow().toFixed(2)}`);
const want = BW.chargePow();
release('Space');
assert(G.state === 'throw' && Math.abs(G.pow - want) < 0.03, `Space 떼면 그 힘으로 휘두름 (${G.pow.toFixed(2)})`);
run(0.5);
assert(G.state === 'roll' && ball.st === 'lane' && ball.bumper && G.speedKmh > 14, `공을 놓음: 범퍼 켬 · 시속 ${G.speedKmh}km`);
assert(AU.rl, '굴러가는 소리');
runUntil(() => G.state === 'result', 12);
assert(G.state === 'result' && p0.frames[0].length === 1 && G.msg, `결과: ${p0.frames[0][0]}개 쓰러뜨림 — "${G.msg.text}"`);
run(0.2);
assert(!AU.rl || ball.st === 'pit', '공이 구덩이에 빠지면 굴러가는 소리 끔');
runUntil(() => G.state === 'sweep', 3);
const keepUp = pins.filter(q => q.st === 'up').length;
runUntil(() => G.state === 'turn' || G.state === 'aim', 3);
const strike1 = p0.frames[0][0] === 10;
if (strike1) assert(G.cur === 1 && pins.every(q => q.st === 'up'), '스트라이크 → 다음 사람, 핀 열 개 새로');
else assert(G.cur === 0 && G.same && pins.filter(q => q.st === 'up').length === keepUp && pins.filter(q => q.st === 'off').length === 10 - keepUp, `같은 사람 두 번째 공: 남은 핀 ${keepUp}개 그대로, 쓰러진 핀은 치움`);
// 나머지는 A·S·D 바로 굴리기로 끝까지
let guard = 0;
while (G.state !== 'end' && guard++ < 80) {
  runUntil(() => G.state === 'aim' || G.state === 'end', 6, false);
  if (G.state !== 'aim') break;
  tap(['KeyA', 'KeyS', 'KeyD'][guard % 3]);
  runUntil(() => G.state !== 'throw' && G.state !== 'roll' && G.state !== 'result' && G.state !== 'sweep', 20, false);
}
assert(G.state === 'end', `3프레임 끝 (공 ${G.stats.throws}번)`);
assert(G.players.every(p => p.frames.length === 3 && BW.frameDone(p.frames[2], true)), `둘 다 3프레임 다 침 (${G.players.map(p => JSON.stringify(p.frames)).join(' / ')})`);
const tots = G.players.map(p => BW.totalOf(p)), ft = G.players.map(p => BW.frameTotals(p.frames, 3)[2]);
assert(tots.join() === ft.join() && tots.every(v => v >= 0 && v <= 90), `합계 = 마지막 칸 점수 (${tots.join(' · ')})`);
runUntil(() => !el('result').classList.contains('hidden'), 3);
assert(!el('result').classList.contains('hidden') && el('resTitle').textContent.length > 0 && (el('resBody').innerHTML.match(/<li/g) || []).length === 2, `결과 창: "${el('resTitle').textContent}" + 순위 둘`);
const rec = JSON.parse(storage['nolja.bowling.best'] || '{}');
assert(rec[3] && rec[3].score === Math.max(...tots), `3프레임 최고 기록 저장 ${rec[3] && rec[3].score}점`);
tap('Enter');
assert(!el('result').classList.contains('hidden') && BW.resultWait(), '결과가 뜬 직후의 Enter는 무시 (연타하던 아이가 점수를 보기도 전에 다음 판이 시작되지 않게)');
tap('Escape');
assert(!el('result').classList.contains('hidden') && G.state === 'end' && !G.demo, 'Esc도 마찬가지');
run(1.6);
tap('Enter');
assert(G.state === 'turn' && G.players.length === 2 && G.players.every(p => p.frames.length === 0) && el('result').classList.contains('hidden'), '결과에서 Enter → 같은 사람들로 한 판 더');
tap('Escape');
assert(G.paused && !el('pause').classList.contains('hidden'), 'Esc → 일시정지');
const st = G.state, stT = G.stateT; run(3);
assert(G.state === st && G.stateT === stT, '일시정지 동안은 그대로');
tap('Escape');
assert(!G.paused, 'Esc 한 번 더 → 계속');
{ const hold = why => { BW.pause(why); let n = 0; for (let i = 0; i < 25; i++) { if (BW.pauseWait()) n++; run(0.1, null, false); } BW.resume(); return n / 10; }, plain = hold(), lost = hold('lost');
  assert(Math.abs(plain - 1) < 0.15 && Math.abs(lost - 2) < 0.15 && !BW.pauseWait(), `일시정지 직후 ${plain}초 · 컨트롤러가 끊겨서 멈췄으면 ${lost}초 동안은 버튼에 안 풀림`); }
BW.toMenu();
assert(G.demo && !el('menu').classList.contains('hidden'), '메뉴로 돌아가면 다시 시범 경기');

// ---------- 5. 마지막 프레임 ----------
console.log('\n[5] 마지막 프레임 (스트라이크·스페어면 보너스 공)');
function knockAll(except = []) { for (const q of pins) if (q.st === 'up' && !except.includes(q.i + 1)) { q.st = 'down'; q.th = Math.PI / 2; } }
function playBall(except) {   // 굴리자마자 핀을 원하는 대로 쓰러뜨리고 결과까지
  runUntil(() => G.state === 'aim', 8, false);
  BW.startThrow(0.5); run(0.4, null, false);
  if (G.state !== 'roll') return false;
  knockAll(except); ball.st = 'pit'; ball.hitT = 0;
  runUntil(() => G.state === 'result', 3, false);
  const r = G.msg && G.msg.text;
  runUntil(() => G.state === 'turn' || G.state === 'end', 6, false);
  return r;
}
startGame([{ cpu: -1 }], 3);
G.forceCPU = false;
playBall([]); playBall([]);
assert(G.frame === 2 && G.cur === 0, '두 프레임 스트라이크 뒤 마지막 프레임');
const m1 = playBall([]);
assert(G.state === 'turn' && G.same && pins.every(q => q.st === 'up'), `마지막 프레임 스트라이크 (${m1}) → 핀 새로 세우고 두 번째 공`);
const m2 = playBall([7, 10]);
assert(G.state === 'turn' && G.same && pins.filter(q => q.st === 'up').map(q => q.i + 1).join() === '7,10', `두 번째 공 8개 → 남은 7·10번으로 세 번째 공 ("${m2}")`);
playBall([]);
assert(G.state === 'end' && G.players[0].frames[2].join() === '10,8,2' && BW.totalOf(G.players[0]) === 30 + 28 + 20, `X X [X 8 /] = ${BW.totalOf(G.players[0])}점`);
startGame([{ cpu: -1 }], 3);
playBall([]);                      // 1프레임 X
playBall([1, 2, 3]); playBall([]); // 2프레임 7 /
playBall([5]); playBall([5]);      // 마지막 9 · 0
assert(G.state === 'end' && G.players[0].frames.map(f => f.length).join() === '1,2,2' && G.players[0].frames[2].join() === '9,0', '마지막 프레임 9·0이면 공 두 개로 끝');
startGame([{ cpu: -1 }], 3);
playBall([]); playBall([]);
playBall([4]); const sp = playBall([]);
assert(sp === '스페어!' && G.state === 'turn' && pins.every(q => q.st === 'up'), '마지막 프레임 스페어 → 핀 새로 세우고 보너스 공');
playBall([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
assert(G.state === 'end' && G.players[0].frames[2].join() === '9,1,0', '보너스 공까지 치고 끝');
{   // 첫 공 0개 → 둘째 공 열 개는 스트라이크가 아니라 스페어 (점수판도 '/')
  const none = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], said = [];
  startGame([{ cpu: -1 }], 3);
  playBall(none); said.push(playBall([])); said.push(playBall([])); playBall(none); said.push(playBall([])); said.push(playBall([]));
  const p = G.players[0];
  assert(said.join() === '스페어!,스트라이크!,스페어!,스트라이크!' && p.strikes === 2 && p.spares === 2, `0개 뒤 열 개는 스페어 (${said.join(' → ')} · 스트라이크 ${p.strikes} · 스페어 ${p.spares})`);
}
const strikesMsg = [];
startGame([{ cpu: -1 }], 5);
for (let k = 0; k < 4; k++) strikesMsg.push(playBall([]));
assert(strikesMsg.join(',') === '스트라이크!,더블!,터키!,4연속 스트라이크!', `연속 스트라이크 문구: ${strikesMsg.join(' → ')}`);

// ---------- 6. CPU 실력 ----------
console.log('\n[6] CPU 실력 (10프레임, 쉬움·보통·어려움이 한 레인에서)');
const sums = [0, 0, 0], gutters = [0, 0, 0];
const GAMES = 8;
for (let g = 0; g < GAMES; g++) {
  startGame([{ cpu: 0 }, { cpu: 1 }, { cpu: 2 }], 10);
  runUntil(() => G.state === 'end', 1500, false);
  G.players.forEach((p, i) => { sums[i] += BW.totalOf(p); });
  assert(G.state === 'end', `게임 ${g + 1}: ${G.players.map(p => BW.totalOf(p)).join(' · ')}점`);
}
const avg = sums.map(s => s / GAMES);
assert(avg[0] < avg[1] && avg[1] < avg[2], `평균: 쉬움 ${avg[0].toFixed(0)} < 보통 ${avg[1].toFixed(0)} < 어려움 ${avg[2].toFixed(0)}`);
assert(avg[0] >= 50 && avg[0] <= 110 && avg[2] >= 150, '쉬움은 아이가 이길 만하게(50~110), 어려움은 150점 넘게');
{ // 쉬움 CPU는 사람보다 앞서면 더 빗나가서 기다려 줌 (보통·어려움은 그대로)
  const miss = (level, cpuF, meF) => {
    startGame([{ cpu: -1 }, { cpu: level }], 10); G.players[0].frames = meF; G.players[1].frames = cpuF;
    const a = []; for (let i = 0; i < 300; i++) a.push(BW.planCPU(G.players[1], 0).ang);
    const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length);
  };
  const good = [[9, 0], [9, 0], [9, 0]], poor = [[3, 0], [2, 0], [4, 0]], r = [0, 1, 2].map(l => [miss(l, poor, good), miss(l, good, poor)]);
  assert(r[0][1] > r[0][0] * 1.4 && [1, 2].every(l => Math.abs(r[l][1] / r[l][0] - 1) < 0.25), `쉬움 CPU는 앞서면 더 빗나가서 기다려 줌 (${r.map(x => x.map(v => v.toFixed(2)).join('→')).join(' · ')}°)`);
}
assert(G.stats.timeouts === 0, '공이 안 멈춰서 넘어간 적 없음');

// ---------- 7. 조이콘 ----------
console.log('\n[7] 조이콘 (휘두르기 · 스틱 · 버튼 · R·ZR)');
const jc = { ok: true, name: '조이콘 (R)', kind: 'R', player: 0, stick: { x: 2048, y: 2048 }, hold: 0, gyro: 0, lastSwingT: -9, lastPow: 0, device: { opened: false } };
JC.list.push(jc);
startGame([{ cpu: -1 }, { cpu: -1 }], 3);
runUntil(() => G.state === 'aim', 4);
JC.handlers.swingstart(0, now, jc);
assert(G.state === 'throw' && !G.powKnown, '휘두르기 시작하자마자 팔을 뒤로 뺌');
JC.handlers.swing(0, 0.9, now, jc);
assert(G.powKnown && Math.abs(G.pow - 0.9) < 1e-9, '0.09초 뒤 세기가 오면 그 세기로');
run(0.5);
assert(G.state === 'roll' && Math.abs(G.speedKmh - BW.speedOf(0.9) * 3.6) < 2, `세게 휘두름 → 시속 ${G.speedKmh}km`);
runUntil(() => G.state === 'aim', 14, false);
const px = BW.cur().x;
jc.stick.x = 4000; run(0.5); jc.stick.x = 2048; run(0.05);
assert(BW.cur().x > px + 0.08, `스틱 → 자리 오른쪽으로 (${px.toFixed(2)} → ${BW.cur().x.toFixed(2)})`);
jc.stick.y = 600; run(0.05); jc.stick.y = 2048; run(0.05);
assert(G.step === 1, '스틱 아래 → 다음 칸(방향)');
JC.handlers.buttons(0, B.X, jc);
assert(G.step === 0, 'X 버튼 → 앞 칸');
const px2 = BW.cur().x;
JC.handlers.buttons(0, B.Y, jc);
assert(BW.cur().x < px2, 'Y 버튼 → 왼쪽으로 한 칸');
jc.hold = B.TRIGGER; run(0.3);
assert(G.charge, 'ZR 꾹 → 힘 모으기');
jc.hold = 0; run(0.05);
assert(G.state === 'throw' || G.state === 'roll', 'ZR 떼면 굴러감 (휘두르기 어려울 때)');
runUntil(() => G.state === 'aim', 14, false);
JC.handlers.buttons(0, B.PLUS, jc);
assert(G.paused, '+ 버튼 → 일시정지');
JC.handlers.buttons(0, B.A, jc);
assert(!G.paused, '아무 버튼 → 계속');
BW.toMenu(); JC.handlers.buttons(0, B.A, jc);
assert(G.state === 'select', '메뉴에서 조이콘 버튼 → 캐릭터 고르기');
const c0 = BW.sel.cards[0].ch;
JC.handlers.buttons(0, B.A, jc);
assert(BW.sel.cards[0].ch === (c0 + 1) % BW.CHARS.length, '고르기: A → 다음 친구');
const bump0 = BW.sel.cards[0].bumper;
jc.stick.y = 4000; run(0.05, null, false); jc.stick.y = 2048; run(0.05, null, false);
assert(BW.sel.cards[0].bumper !== bump0, '고르기: 스틱 위 → 범퍼'); assert(/휘두르면 준비! · 범퍼는 스틱 ▲▼$/.test(el('selMsg').textContent), '아래 줄에 조이콘으로 범퍼 켜는 법');
pads = [{ index: 0, connected: true, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)', mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }];
jc.stick.y = 4000; run(0.05, null, false); jc.stick.y = 2048; run(0.05, null, false);
assert(/휘두르거나 A를 누르면 준비! · 범퍼는 스틱 ▲▼ \(패드는 X\)$/.test(el('selMsg').textContent), `조이콘을 든 사람과 패드를 든 사람이 함께면 둘 다 알려 줌 (${el('selMsg').textContent})`);
pads = []; run(0.05, null, false);
JC.handlers.buttons(0, B.X, jc);
assert(BW.sel.cards[0].ready, '고르기: 위 버튼(X) → 준비 (테니스 · 카트와 같은 버튼)');
JC.handlers.buttons(0, B.B, jc);
JC.handlers.swing(0, 0.5, now, jc);
assert(BW.sel.cards[0].ready, '고르기: 휘두르면 준비');
JC.handlers.buttons(0, B.B, jc);
assert(!BW.sel.cards[0].ready && G.state === 'select', '고르기: B → 준비 취소 (− 가 없는 오른쪽 조이콘도)');
JC.handlers.buttons(0, B.B, jc);
assert(!el('menu').classList.contains('hidden') && el('select').classList.contains('hidden'), '아무도 준비 안 했으면 B → 메뉴로 (컨트롤러만으로 돌아갈 수 있음)');
BW.settings.mode = 'family'; BW.settings.count = 2; BW.openSelect();
run(1.1, null, false);
JC.handlers.swing(0, 0.5, now, jc); now += 0.35; JC.handlers.swing(0, 0.5, now, jc);
assert(BW.sel.cards[0].ready && !BW.sel.cards[1].ready, '함께 치기: 한 번 휘두르며 스윙이 둘로 잡혀도 한 사람만 준비');
JC.list.splice(JC.list.indexOf(jc), 1);
BW.toMenu();

// ---------- 7b. 조이콘 몸짓 (닌텐도 위처럼): 가짜 조이콘이 보낸 가속도·자이로로 팔이 따라가고 굴러감 ----------
console.log('\n[7b] 조이콘 몸짓 (가짜 IMU)');
{
  const SIM = require('./joysim.js');
  const smoothT = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
  const mk = kind => ({ ok: true, name: `조이콘 (${kind})`, kind, player: 0, stick: { x: 2048, y: 2048 }, hold: 0, gyro: 0, armed: true, swinging: false, swingStart: 0,
    peak: 0, peakT: 0, cool: 0, prevBtn: 0, simple: 0, lastReport: 0, lastPow: 0, lastSwingT: -9, device: { opened: false } });
  // 몸짓 하나: 110°(팔로스루)에서 가슴 앞 80°로 → 0.6초 가만히(앞 방향 잡힘) → 뒤로 → 앞으로 fwd초 → 110°. 끝과 시작이 같아 끊김 없이 이어짐
  function swingPlan(o = {}) {
    const fd = o.fwd || 0.6, bk = o.back == null ? -75 : o.back, tB = 1.1, tF = tB + 0.6, tE = tF + fd;
    const th = t => t < 0.5 ? 110 - 30 * smoothT(t / 0.5) : t < tB ? 80 : t < tF ? 80 + (bk - 80) * smoothT((t - tB) / 0.6) : t < tE ? bk + (110 - bk) * smoothT((t - tF) / fd) : 110;
    const at = deg => { let lo = tF, hi = tE; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (th(m) < deg) lo = m; else hi = m; } return (lo + hi) / 2; };   // 앞으로 휘두르며 deg를 지나는 때
    return { th, tB, tF, tE, dur: tE + 0.6, at };
  }
  // 리포트(0.015초마다)와 게임 프레임(1/60초)을 실제 시간 순서대로 섞어서 넣음
  function drive(jc, motion, dur, each) {
    const reps = SIM.reports(motion, dur, { kind: jc.kind });
    let ri = 0, tRep = 0.015, tFrame = 1 / 60, t = 0, frame = 0;
    while (t < dur - 1e-9) {
      if (tRep <= tFrame) { now += tRep - t; t = tRep; if (ri < reps.length) JC.report(jc, { reportId: 0x30, data: reps[ri++] }); tRep += 0.015; }
      else { now += tFrame - t; t = tFrame; BW.update(); if (frame++ % 3 === 0) BW.render(); if (each) each(t); tFrame += 1 / 60; }
    }
  }
  const waitAim = () => runUntil(() => G.state === 'aim', 16, false);
  const jcR = mk('R');
  JC.list.push(jcR);
  startGame([{ cpu: -1 }], 10);
  waitAim();
  const throwOne = (jc, o = {}) => {   // 한 번 굴려 보고 결과를 돌려줌
    const P = swingPlan(o), relT = o.relAt != null ? o.relAt(P) : P.at(10);
    const zr = o.auto ? () => false : t => t >= 0.8 && t < relT;
    let minArm = 9, sawThrow = false, maxBack = 0, sawOops = false;
    drive(jc, SIM.bowl(P.th, { zr, twist: o.twist, yaw: o.yaw }), P.dur, () => {
      if (G.state === 'throw') { sawThrow = true; const d = BW.bowlerPose(BW.T()).dR; maxBack = Math.max(maxBack, d.z); minArm = Math.min(minArm, BW.MO.th); }
      if (G.state === 'oops') sawOops = true;
    });
    return { state: G.state, sawThrow, sawOops, maxBack, minArm: minArm * 180 / Math.PI, last: BW.MO.last, spin: ball.spin, v0: ball.v0, kmh: G.speedKmh, ang: Math.atan2(ball.vx, ball.vz) * 180 / Math.PI, P };
  };
  const r1 = throwOne(jcR);
  assert(r1.sawThrow && r1.minArm < -65 && r1.minArm > -85, `R을 누르면 공을 쥐고, 화면 속 팔이 뒤로 ${r1.minArm.toFixed(0)}°까지 따라감 (실제 -75°)`);
  assert(r1.maxBack > 0.9, '뒤로 뺄 때 몬스터 팔이 몸 뒤쪽을 가리킴');
  assert(r1.state === 'roll' || r1.state === 'result', `앞으로 휘두르며 R을 놓으면 그때 굴러감 (지금 ${r1.state})`);
  assert(r1.last && Math.abs(r1.kmh - BW.speedOf(r1.last.pow) * 3.6) < 2.5, `팔이 도는 빠르기 초당 ${r1.last ? r1.last.dps.toFixed(0) : '-'}° → 세기 ${r1.last ? Math.round(r1.last.pow * 100) : '-'}% · 시속 ${r1.kmh}km`);
  assert(r1.last && Math.abs(r1.last.spin) < 0.05 && Math.abs(r1.last.dAng) < 0.05, '손목을 안 비틀고 똑바로 휘두르면 휘기·방향 그대로');
  waitAim();
  const slow = throwOne(jcR, { fwd: 1.0 }); waitAim();
  const fast = throwOne(jcR, { fwd: 0.35 }); waitAim();
  assert(slow.last && fast.last && slow.last.pow < r1.last.pow && r1.last.pow < fast.last.pow && fast.kmh > slow.kmh + 4, `천천히 휘두르면 느리게(시속 ${slow.kmh}km), 빠르게 휘두르면 빠르게(시속 ${fast.kmh}km)`);
  const back = t => 1 - smoothT((t - 2.2) / 0.4);   // 놓은 뒤엔 천천히 되돌림 (다음 몸짓과 끊김 없이)
  const ccw = throwOne(jcR, { twist: t => 85 * smoothT((t - swingPlan().at(-30)) / 0.18) * back(t) }); waitAim();
  const cw = throwOne(jcR, { twist: t => -85 * smoothT((t - swingPlan().at(-30)) / 0.18) * back(t) }); waitAim();
  assert(ccw.last && ccw.last.spin < -0.3 && ccw.spin < -0.3, `놓을 때 손목을 위에서 볼 때 반시계로 비틀면 왼쪽으로 휨 (휘기 ${ccw.last ? ccw.last.spin.toFixed(2) : '-'})`);
  assert(cw.last && cw.last.spin > 0.3 && cw.spin > 0.3, `시계 방향으로 비틀면 오른쪽으로 휨 (휘기 ${cw.last ? cw.last.spin.toFixed(2) : '-'})`);
  const right = throwOne(jcR, { yaw: t => -16 * smoothT((t - 1.4) / 0.4) * back(t) }); waitAim();
  const left = throwOne(jcR, { yaw: t => 16 * smoothT((t - 1.4) / 0.4) * back(t) }); waitAim();
  assert(right.last && left.last && right.last.dAng > 0.4 && left.last.dAng < -0.4, `오른쪽으로 비껴 휘두르면 오른쪽(${right.last ? right.last.dAng.toFixed(2) : '-'}°), 왼쪽이면 왼쪽(${left.last ? left.last.dAng.toFixed(2) : '-'}°)으로`);
  // 조준할 때 조이콘을 오른쪽으로 40° 비스듬히 들고 있다가 R을 누르고, 휘두르기는 똑바로 → 휘두르는 면을 기준으로 봐서 똑바로 감
  const skew = throwOne(jcR, { yaw: t => -40 * (1 - smoothT((t - 0.85) / 0.3)) }); waitAim();
  assert(skew.last && Math.abs(skew.last.dAng) < 0.3 && skew.minArm < -60, `조이콘을 비스듬히 들고 R을 눌러도 똑바로 휘두르면 똑바로 (방향 ${skew.last ? skew.last.dAng.toFixed(2) : '-'}° · 팔 ${skew.minArm.toFixed(0)}°)`);
  const auto = throwOne(jcR, { auto: true }); waitAim();
  assert(auto.sawThrow && (auto.state === 'roll' || auto.state === 'result') && auto.last && Math.abs(auto.last.th * 180 / Math.PI - 10) < 15, `버튼 없이 휘둘러도 앞으로 맨 아래를 지날 때 저절로 굴러감 (놓은 팔 각도 ${auto.last ? (auto.last.th * 180 / Math.PI).toFixed(0) : '-'}°)`);
  const before = G.players[0].frames.flat().length;
  const oops = throwOne(jcR, { relAt: P => P.tB + 0.5 });   // 뒤로 빼는 중(-63°)에 놓음
  assert(oops.state === 'oops' && ball.st === 'drop', '뒤로 빼는 중에 R을 놓으면 공이 뒤로 툭 떨어짐');
  run(1.5);
  assert(G.state === 'aim' && ball.st === 'hold' && G.players[0].frames.flat().length === before, '잠시 뒤 다시 조준 (점수엔 안 들어감)');
  const still = { th: t => (t < 0.5 ? 110 - 30 * smoothT(t / 0.5) : t < 1.6 ? 80 : 80 + 30 * smoothT((t - 1.6) / 0.4)), zr: t => t > 0.7 && t < 1.4 };
  drive(jcR, SIM.bowl(still.th, { zr: still.zr }), 2.2);
  assert(G.state === 'aim' && G.players[0].frames.flat().length === before && BW.gfx.toast, 'R을 눌렀다가 휘두르지 않고 놓으면 그냥 다시 조준 (안내 문구)');
  // 늦게 놓아도: 앞으로 다 휘두르고 잠깐 뒤 놓으면 휘두른 만큼 · 방향이 뒤집히지 않음. 너무 늦으면 손에서 툭
  const late = throwOne(jcR, { relAt: P => P.tE + 0.2 });
  assert((late.state === 'roll' || late.state === 'result') && late.last && late.last.pow > 0.2 && Math.abs(late.last.dAng) < 0.01, `앞으로 다 휘두르고 0.2초 늦게 놓아도 휘두른 만큼 나감 (세기 ${late.last ? Math.round(late.last.pow * 100) : '-'}% · 방향 ${late.last ? late.last.dAng.toFixed(2) : '-'}°)`);
  waitAim();
  const n0 = G.players[0].frames.flat().length;
  const tooLate = throwOne(jcR, { relAt: P => P.tE + 0.55 });
  assert(tooLate.state === 'oops' && ball.st === 'drop', '멈추고 한참 뒤에 놓으면 손에서 툭 (점수엔 안 들어감)');
  run(1.5);
  const pullBack = throwOne(jcR, { relAt: P => P.tB + 0.24 });   // 앞에서 뒤로 빼는 중 (팔이 아직 앞에 있음)
  assert(pullBack.sawOops, '앞으로 든 팔을 뒤로 빼는 중에 놓아도 공이 나가지 않고 손에서 툭');
  run(1.5);
  assert(G.players[0].frames.flat().length === n0, '둘 다 점수엔 안 들어감');
  // 어디가 앞인지 잘못 알고 있어도: 팔을 늘어뜨린 채 R을 누르고 뒤로 → 앞으로 휘두르면 제대로 굴러감
  const hangPlan = (rest = 0, o = {}) => {   // o.at: 놓는 각도 (기본 +10°)
    const t0 = 0.7, tB = 1.1, bk = o.back === undefined ? -75 : o.back, tF = o.noBack ? tB : tB + 0.55, tE = tF + 0.6, from = o.noBack ? rest : bk;
    const th = t => t < t0 ? 110 + (rest - 110) * smoothT(t / t0) : t < tB ? rest : t < tF ? rest + (bk - rest) * smoothT((t - tB) / 0.55) : t < tE ? from + (110 - from) * smoothT((t - tF) / 0.6) : 110;
    let lo = tF, hi = tE;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (th(m) < (o.at || 10)) lo = m; else hi = m; }
    return { th, rel: (lo + hi) / 2, dur: tE + 0.6 };
  };
  const turnHead = deg => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), h = jcR.bwH; jcR.bwH = { x: h.x * c - h.y * s, y: h.x * s + h.y * c }; };
  for (const off of [100, 180, -130]) {
    const P = hangPlan();
    let done = false;
    drive(jcR, SIM.bowl(P.th, { zr: t => t >= 0.9 && t < P.rel }), P.dur, t => { if (!done && t > 0.85) { done = true; turnHead(off); jcR.bwAt = -99; } });
    assert((G.state === 'roll' || G.state === 'result') && BW.MO.last && BW.MO.last.pow > 0.1 && Math.abs(BW.MO.last.dAng) < 0.8, `앞을 ${off}° 틀리게 알아도 늘어뜨린 팔로 쥐고 휘두르면 굴러감 (${G.state} · 세기 ${BW.MO.last ? Math.round(BW.MO.last.pow * 100) : '-'}% · 방향 ${BW.MO.last ? BW.MO.last.dAng.toFixed(2) : '-'}°)`);
    waitAim();
  }
  {
    const P = hangPlan();
    let done = false;
    drive(jcR, SIM.bowl(P.th, { zr: () => false }), P.dur, t => { if (!done && t > 0.85) { done = true; turnHead(150); jcR.bwAt = -99; } });
    assert((G.state === 'roll' || G.state === 'result') && BW.MO.last && BW.MO.last.pow > 0.1, `앞을 모를 때 버튼 없이 휘둘러도 처음 움직인 쪽을 뒤로 보고 굴러감 (${G.state})`);
    waitAim();
  }
  {   // 뒤로 뺀 채 R을 누르고 곧장 앞으로
    const P = hangPlan(-50, { noBack: true, back: -50 });
    drive(jcR, SIM.bowl(P.th, { zr: t => t >= 0.9 && t < P.rel }), P.dur, t => { if (t < 0.85) jcR.bwAt = BW.T(); });
    assert(G.state === 'roll' || G.state === 'result', `팔을 뒤로 뺀 채 R을 눌러도 앞을 뒤로 착각하지 않음 (${G.state})`);
    waitAim();
  }
  // 뒤로 빼지 않고 앞으로만 휘두르기: 앞을 확인해 뒀으면 팔이 그대로 따라가고, 몰랐으면 놓는 순간 바로잡음 (예전엔 둘 다 '앗, 공이 뒤로!')
  for (const known of [true, false]) {
    const P = hangPlan(0, { noBack: true, at: 60 });
    let off = 0;
    drive(jcR, SIM.bowl(P.th, { zr: t => t >= 0.9 && t < P.rel }), P.dur, t => { if (t < 0.95) jcR.bwAt = known ? BW.T() : -99; if (G.state === 'throw') off = Math.max(off, Math.abs(P.th(t) - BW.MO.th * 180 / Math.PI)); });
    assert((G.state === 'roll' || G.state === 'result') && BW.MO.last.pow > 0.2 && (!known || off < 15), `앞으로만 휘둘러도 굴러감: 앞을 ${known ? `알 때 (화면 속 팔 오차 ${off.toFixed(0)}°)` : '모를 때'}`);
    waitAim();
  }
  {   // 앞을 확인해 둔 뒤: 앞으로 살짝 밀었다가 뒤로 빼도 (진짜 볼링처럼) 팔이 뒤집히지 않음
    const kf = K => t => { let i = 1; while (i < K.length - 1 && t > K[i][0]) i++; const [a, b] = [K[i - 1], K[i]]; return a[1] + (b[1] - a[1]) * smoothT((t - a[0]) / (b[0] - a[0])); };
    const th = kf([[0, 110], [0.7, 0], [1.1, 0], [1.4, 45], [2.0, -70], [2.6, 110], [3.2, 110]]);
    let off = 0;
    drive(jcR, SIM.bowl(th, { zr: t => t >= 0.9 && t < 2.32 }), 3.2, t => { if (t < 0.95) jcR.bwAt = BW.T(); if (G.state === 'throw') off = Math.max(off, Math.abs(th(t) - BW.MO.th * 180 / Math.PI)); });
    assert((G.state === 'roll' || G.state === 'result') && off < 15, `앞으로 밀었다가 뒤로 → 앞으로 휘둘러도 팔이 그대로 따라감 (오차 ${off.toFixed(0)}°)`);
    waitAim();
  }
  // 처음 쥔 조이콘(앞을 모름)·쥔 모양을 바꿔 가며: 팔을 늘어뜨리고 있다가 바로 / 들어서 스틱으로 조준하고 내린 뒤에
  {
    const kf = K => t => { let i = 1; while (i < K.length - 1 && t > K[i][0]) i++; const [a, b] = [K[i - 1], K[i]]; return a[1] + (b[1] - a[1]) * smoothT((t - a[0]) / (b[0] - a[0])); };
    const old = JC.list.splice(0, JC.list.length), up = [[0, 0], [0.7, 0], [1.2, 75], [2.2, 75], [2.7, 0]];
    const moves = {   // 앞으로만 · 뒤로 뺐다가 앞으로 (R) · 버튼 없이 · 뒤에서 0.6초 쉬었다가 버튼 없이 · 들었다가 도로 내리기만
      forward: s => [[s, 0], [s + 0.45, 105], [s + 1.4, 0]], normal: s => [[s, 0], [s + 0.45, -70], [s + 0.9, 100], [s + 1.8, 0]],
      auto: s => [[s, 0], [s + 0.45, -70], [s + 0.9, 100], [s + 1.8, 0]], pause: s => [[s, 0], [s + 0.45, -70], [s + 1.05, -70], [s + 1.5, 100], [s + 2.4, 0]],
      raise: s => [[s, 0], [s + 0.4, 65], [s + 1.4, 65], [s + 1.75, -20], [s + 2.2, 0]],
      high: s => [[s, 0], [s + 0.5, -80], [s + 1.1, -80], [s + 1.55, 100], [s + 2.4, 0]],   // R을 쥔 채 뒤로 높이 들고 0.6초 쉼
      highAuto: s => moves.high(s),   // 버튼 없이
      soft: s => [[s, 0], [s + 0.55, -45], [s + 1.25, 60], [s + 2.1, 0]],   // R을 쥐고 살살
      nudge: s => [[s, 0], [s + 0.45, 50], [s + 1.05, -45], [s + 1.75, 60], [s + 2.6, 0]],   // 버튼 없이, 앞으로 살짝 밀었다가 살살
      low: s => [[s, 0], [s + 0.4, 45], [s + 1.3, 45], [s + 1.7, 0], [s + 2.3, 0], [s + 2.85, -45], [s + 3.55, 60], [s + 4.4, 0]],   // 45°쯤만 들어 조준하고, 내렸다가 살살
      peek: s => [[s, 0], [s + 0.4, 48], [s + 1.1, 48], [s + 1.5, 0], [s + 1.9, 0], [s + 2.3, 52], [s + 3, 52], [s + 3.4, 0]],   // 45°쯤 들었다 내리기만 두 번
      softAuto: s => moves.soft(s),
      point: s => [[s - 0.7, 0], [s - 0.3, 88], [s, 88], [s + 0.7, -65], [s + 1.15, 100], [s + 2, 0]],   // 화면을 가리키며 R을 쥐고 → 뒤로 → 앞으로
    };
    const go = (kind, move, aim, twist = 0, thumb = false, keep = false, bend = 0, o = {}) => {
      const jc = keep ? JC.list[0] : mk(kind); JC.list.length = 0; JC.list.push(jc); waitAim();
      const s = aim ? 3.3 : 1.1, K = [...(aim ? up : [[0, 0]]), ...moves[move](s)], th = kf(K), n0 = G.stats.throws, zr = move === 'forward' ? s + 0.26 : move === 'normal' ? s + 0.69 : move === 'high' ? s + 1.34 : move === 'soft' ? s + 0.92 : move === 'point' ? s + 0.94 : 0, e = []; let dead = 0;
      drive(jc, SIM.bowl(th, { bend, twist: () => twist, zr: t => t > s - 0.3 && t < zr, ...o }), K[K.length - 1][0] + 0.2, t => {
        if (thumb || (o.stick && t < s - 0.15) || (aim && t > 1.4 && t < 2) || (move === 'raise' && t > s + 0.5 && t < s + 1.35)) jc.bwStickT = BW.T();   // 스틱을 만지는 중
        if (G.state === 'throw' && t > s) e.push(Math.abs(th(t) - BW.MO.th * 180 / Math.PI)); if (move === 'raise' && t > s + 0.4 && t < s + 1.4 && G.state !== 'aim') dead += 1 / 60; });
      return { thrown: G.stats.throws > n0, off: e.sort((a, b) => a - b)[Math.floor(e.length * 0.8)] || 0, dead, last: BW.MO.last };
    };
    for (const kind of ['R', 'L']) for (const aim of [false, true]) {
      startGame([{ cpu: -1 }], 10);
      const r = ['forward', 'normal', 'auto', 'pause'].map(m => go(kind, m, aim)), what = `${kind === 'R' ? '오른쪽' : '왼쪽'} · ${aim ? '스틱으로 조준한 뒤' : '처음 쥐고 바로'}`;
      assert(r.every(x => x.thrown && x.off < 15), `${what}: 앞으로만·뒤→앞·버튼 없이·뒤에서 쉬었다가 — 다 굴러가고 화면 속 팔이 그대로 따라감 (오차 ${r.map(x => x.off.toFixed(0) + '°').join(' ')})`);
      const up2 = go(kind, 'raise', aim); assert(!up2.thrown && up2.dead < 0.7, `${what}: 조준하려고 들었다가 도로 내리는 건 굴러가지 않음 (스틱이 안 먹은 시간 ${up2.dead.toFixed(1)}초)`);
    }
    const odd = [-90, 40, 180].map(tw => { startGame([{ cpu: -1 }], 10); return ['forward', 'normal', 'auto', 'pause'].map(m => go('R', m, true, tw)); });
    assert(odd.every(r => r.every(x => x.thrown && x.off < 15)), '손목을 돌려 쥐거나 조이콘을 뒤집어 쥐어도 한 번 조준하면 똑같이 따라감');
    // 예전엔 뒤로 높이 든 채 쉬면 '앞으로 든 것'으로 알고, 제대로 굴려도 "공을 떨어뜨렸어요" (엄지가 스틱에 얹혀 있으면 덜 들어도)
    const high = ['R', 'L'].flatMap(k => [false, true].map(thumb => { startGame([{ cpu: -1 }], 10); return go(k, 'high', false, 0, thumb).thrown; }));
    assert(high.every(Boolean), 'R을 쥔 채 뒤로 높이 들고 쉬었다가 굴려도 굴러감 (왼쪽·오른쪽 · 엄지를 스틱에 얹어도)');
    // 버튼이 없으면 높이 든 쪽을 앞으로 잘못 짐작할 수 있음: 그래도 그 자리에서 굴러가고, 다음부터도 됨 (예전엔 그 뒤로 휘두르는 게 계속 안 먹었음)
    const loose = ['R', 'L'].flatMap(k => { startGame([{ cpu: -1 }], 10); return ['highAuto', 'auto', 'auto'].map((m, i) => go(k, m, false, 0, false, i > 0).thrown); });
    assert(loose.every(Boolean), `버튼 없이 뒤로 높이 들고 쉬었다가 굴려도, 그다음에도 굴러감 (${loose.map(v => (v ? 'O' : 'X')).join('')})`);
    // 리모컨처럼 손목을 꺾어 쥔 사람: 처음 한 번으로 팔이 뻗은 쪽을 알아냄 (예전엔 버튼 없이 휘두르면 열에 여섯은 계속 안 먹고, 화면 속 팔도 그만큼 앞으로 나가 있었음)
    //  첫 공도 안 버림: 다 휘두르고 나서 되짚어 보고 굴림 (예전엔 35°만 꺾어도 절반, 망치 쥐듯 쥐면 늘 첫 공이 안 나갔음)
    const bent = [['R', 35], ['L', 35], ['R', 50], ['L', -20]].map(([k, bend]) => { startGame([{ cpu: -1 }], 10); return [0, 1, 2].map(i => go(k, 'auto', false, 0, false, i > 0, bend)); });
    assert(bent.every(r => r[0].thrown && r[1].thrown && r[2].thrown && r[2].off < 12), `손목을 꺾어 쥐어도(35·50·-20°) 버튼 없이 첫 공부터 굴러가고, 둘째부터는 화면 속 팔이 그대로 따라감 (오차 ${bent.map(r => r[2].off.toFixed(0) + '°').join(' ')})`);
    const first = [['R', 0, { grip: 'hammer', heading: 90 }], ['L', 0, { grip: 'hammer', heading: 200 }], ['R', 30, { heading: 180 }], ['L', 50, { heading: 90 }, 30], ['R', 40, { heading: -120 }, -50], ['R', 60, { heading: 90 }, 30]];
    const f1 = first.map(([k, bend, o, tw = 0]) => { startGame([{ cpu: -1 }], 10); return go(k, 'auto', false, tw, false, false, bend, o); });
    assert(f1.every(r => r.thrown && r.last.pow > 0.5 && Math.abs(r.last.dAng) < 0.1 && Math.abs(r.last.spin) < 0.1), `처음 쥔 조이콘을 망치 쥐듯·리모컨 쥐듯 쥐고 아무 쪽이나 보고 서서 버튼 없이 휘둘러도 첫 공이 똑바로 나감 (${f1.map(r => (r.thrown ? `${Math.round(r.last.pow * 100)}%` : 'X')).join(' ')})`);
    const f2 = first.map(([k, bend, o, tw = 0]) => { startGame([{ cpu: -1 }], 10); return go(k, 'raise', false, tw, false, false, bend, o).thrown; });
    assert(!f2.some(Boolean), `그래도 조준하려고 들었다가 내리는 건 안 굴러감 (${f2.map(v => (v ? '굴러감' : '-')).join(' ')})`);
    // 손목을 꺾은 채 화면을 가리키면 조이콘은 비스듬히 위를 봄: 내리는 동안 손이 앞으로 나가는 걸 뒤로 빼는 줄 알고 '앞'을 옆으로 돌려 버렸음 (앗, 공을 떨어뜨렸어요)
    const pointed = [['R', 35, 12], ['L', 35, -12], ['R', 50, 8], ['L', 50, -8]].map(([k, bend, tw]) => { startGame([{ cpu: -1 }], 10); return go(k, 'point', false, tw, false, false, bend).thrown; });
    assert(pointed.every(Boolean), `손목을 꺾어 쥐고 화면을 가리키다가 R로 휘둘러도 처음부터 굴러감 (${pointed.map(v => (v ? 'O' : 'X')).join('')})`);
    // 손바닥을 앞이나 뒤로 돌려 쥐면(손목은 35~45° 꺾임) 늘어뜨린 조이콘이 옆을 가리켜서 옆을 앞으로 알았음: 첫 공이 안 나가고, 살살 굴리면 끝까지 안 나갔음
    const palm = [['R', 40, -90], ['R', 40, 90], ['L', 45, -70], ['R', 35, 70]].map(([k, bend, tw]) => { startGame([{ cpu: -1 }], 10); return [false, true].map(keep => { const r = go(k, 'soft', false, tw, false, keep, bend); return r.thrown && r.last.pow > 0.2 && r.last.spin === 0; }); });
    assert(palm.flat().every(Boolean), `손바닥을 돌려 쥐고 R로 살살 굴려도 첫 공부터 똑바로 나감 (${palm.flat().map(v => (v ? 'O' : 'X')).join('')})`);
    // 버튼 없이 살살(뒤로 45°쯤): 쥔 방법을 배울 만큼 빠르지 않아서 끝까지 안 나가곤 했음 (앞으로 살짝 밀었다가 빼거나, 45°쯤만 들어 조준하는 사람도)
    const hold = [['R', 35, 0], ['L', 50, 70], ['R', 20, -90], ['L', 0, 0, { grip: 'hammer' }], ['R', 0, 60, { grip: 'hammer' }]], OX = a => a.map(r => r.map(v => (v ? 'O' : 'X')).join('')).join(' ');
    const twice = (move, o) => hold.map(([k, bend, tw, g]) => { startGame([{ cpu: -1 }], 10); return [false, true].map(keep => { const r = go(k, move, false, tw, false, keep, bend, { ...g, ...o }); return r.thrown && r.last.pow > 0.15 && r.last.pow < 0.5 && Math.abs(r.last.dAng) < 0.3; }); });
    const gentle = twice('softAuto'), nudged = twice('nudge'), lowAim = twice('low'), thumbed = twice('softAuto', { stick: true });
    assert(gentle.flat().every(Boolean), `버튼 없이 살살 굴려도 어떻게 쥐었든 첫 공부터 똑바로 나감 (${OX(gentle)})`);
    assert(nudged.flat().every(Boolean) && lowAim.flat().every(Boolean), `앞으로 살짝 밀었다가 빼도(${OX(nudged)}), 45°쯤만 들어 조준하고 내렸다가 굴려도(${OX(lowAim)})`);
    assert(thumbed.flat().every(Boolean), `팔을 내린 채 스틱으로 조준하다가 바로 굴려도 (${OX(thumbed)})`);
    const peeked = hold.map(([k, bend, tw, g]) => { startGame([{ cpu: -1 }], 10); return [false, true].map(keep => go(k, 'peek', false, tw, false, keep, bend, g).thrown); });
    assert(!peeked.flat().some(Boolean), `45°쯤 들었다 내렸다 하는 것만으로는 안 나감 (${peeked.map(r => r.map(v => (v ? '굴러감' : '-')).join('')).join(' ')})`);
    // 손목이 조금 흔들려도 똑바로: 놓는 한순간만 보면 흔들린 만큼 옆으로 갔음 (1.5°면 도랑)
    startGame([{ cpu: -1 }], 10);
    const wob = [0, 1, 2, 3].map(i => go('R', i % 2 ? 'softAuto' : 'soft', false, 0, false, i > 0, 35, { twist: t => 9 * Math.sin(8 * t + i) })).slice(1);
    assert(wob.every(r => r.thrown && Math.abs(r.last.dAng) < 0.15), `손목이 ±9° 흔들려도 똑바로 감 (방향 ${wob.map(r => r.last.dAng.toFixed(2) + '°').join(' ')})`);
    // 조이콘 하나를 둘이 돌려 쥐기: 한 사람은 리모컨처럼, 한 사람은 망치 쥐듯. 사람마다 배운 걸 따로 기억
    startGame([{ cpu: -1 }, { cpu: -1 }], 10);
    const turns = Array.from({ length: 8 }, (_, i) => { waitAim(); const p = BW.cur().slot; return [p, go('R', 'softAuto', false, 0, false, i > 0, p ? 0 : 40, p ? { grip: 'hammer' } : {}).thrown]; });
    assert(turns.every(r => r[1]) && new Set(turns.map(r => r[0])).size === 2, `조이콘 하나를 둘이 서로 다르게 쥐고 돌려 써도 다 굴러감 (${turns.map(r => `P${r[0] + 1}${r[1] ? 'O' : 'X'}`).join(' ')})`);
    // 건네받다가 R이 눌려도 떨어뜨렸다고 하지 않고 하는 법만 알려 줌 (예전엔 건네줄 때마다 거의 "앗, 공을 떨어뜨렸어요!"). 이어서 굴리면 굴러감
    const dir = (az, el) => [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)], given = [120, -60, 0].map(turn => {
      startGame([{ cpu: -1 }, { cpu: -1 }], 10); for (let i = 0; i < 3 && BW.cur().slot === 0; i++) { go('R', 'normal', false, 0, false, i > 0); waitAim(); }
      const jc = JC.list[0], el = kf([[0, -72], [0.6, -72], [1.2, 5], [1.9, 5], [2.3, 0], [3.1, -78]]), az = kf([[0, 0], [1.2, turn * 0.4], [1.9, turn], [3.1, turn * 0.7]]), n0 = G.stats.throws; let oops = BW.cur().slot !== 1; BW.gfx.toast = null;
      drive(jc, t => { const a = (az(t) + 0.6 * Math.sin(9 * t)) * Math.PI / 180, e = (el(t) + 0.4 * Math.sin(11 * t)) * Math.PI / 180, top = dir(a, e); return { top, face: dir(a, e + Math.PI / 2), p: [top[0] * 0.6, top[1] * 0.6, 1.35 + top[2] * 0.6], zr: t > 2.1 && t < 2.7 }; }, 3.6, () => { if (G.state === 'oops') oops = true; });
      return !oops && G.state === 'aim' && G.stats.throws === n0 && /놓아요/.test((BW.gfx.toast || {}).text) && go('R', 'normal', false, 0, false, true).thrown;
    });
    assert(given.every(Boolean), `R이 눌린 채 조이콘을 건네받아도 떨어뜨렸다고 안 하고, 이어서 굴리면 굴러감 (${given.map(v => (v ? 'O' : 'X')).join('')})`);
    JC.list.length = 0; JC.list.push(...old); startGame([{ cpu: -1 }], 10); waitAim();
  }
  {   // R을 누른 채 조이콘이 끊기면 바로 다시 조준 (예전엔 10초 동안 아무것도 안 됨)
    drive(jcR, SIM.bowl(() => 80, { zr: () => true }), 0.4);
    const was = G.state + BW.MO.mode; JC.list.splice(JC.list.indexOf(jcR), 1); run(0.05, null, false);
    assert(was === 'throwgrip' && G.state === 'aim', '공을 쥔 채 조이콘이 끊기면 바로 다시 조준');
    JC.list.push(jcR); jcR.hold = 0; run(0.05, null, false);
  }
  // 차례가 오기 전부터 R을 누르고 있었어도 쥠 (팔을 조금만 빼도 돼서 '아무 일도 안 일어남'이 없음)
  G.state = 'turn'; G.stateT = BW.T(); G.same = true;
  jcR.hold = B.TRIGGER;
  run(0.05, null, false);
  runUntil(() => G.state !== 'turn', 3, false);
  run(0.05, null, false);
  assert(G.state === 'throw' && BW.MO.mode === 'grip', '차례가 오기 전부터 R을 누르고 있으면 조준이 되자마자 쥠');
  jcR.hold = 0; run(0.1, null, false);
  assert(G.state === 'aim', '그대로 놓으면 다시 조준');
  JC.list.splice(JC.list.indexOf(jcR), 1);
  const jcL = mk('L');
  JC.list.push(jcL);
  const rl = throwOne(jcL);
  assert(rl.sawThrow && rl.minArm < -65 && (rl.state === 'roll' || rl.state === 'result') && rl.last && rl.last.pow > 0.2, `왼쪽 조이콘(ZL)도 똑같이: 팔 ${rl.minArm.toFixed(0)}°까지 · 시속 ${rl.kmh}km`);
  // 고르기 화면: ZL을 누른 채 휘둘러도 한 사람만 준비
  BW.toMenu(); BW.settings.mode = 'family'; BW.settings.count = 2; BW.openSelect(); run(0.1, null, false);
  drive(jcL, SIM.bowl(t => (t < 0.6 ? 60 : t < 1.05 ? 60 - 130 * smoothT((t - 0.6) / 0.45) : t < 1.5 ? -70 + 170 * smoothT((t - 1.05) / 0.45) : 100), { zr: t => t > 0.3 && t < 1.4 }), 2.2);
  assert(G.state === 'select' && BW.sel.cards.filter(c => c.ready).length === 1, '고르기 화면에서 ZL을 누른 채 한 번 휘두르면 한 사람만 준비됨');
  JC.list.splice(JC.list.indexOf(jcL), 1);
  BW.toMenu();
}

// ---------- 8. 게임패드 ----------
console.log('\n[8] 게임패드');
const pad = { index: 0, connected: true, id: 'Xbox Wireless Controller', mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
pads = [pad];
const padTap = (i, sec = 0.05) => { pad.buttons[i].pressed = true; run(sec); pad.buttons[i].pressed = false; run(0.05); };
startGame([{ cpu: -1 }], 3);
runUntil(() => G.state === 'aim', 4);
const gx = BW.cur().x;
padTap(15);
assert(BW.cur().x > gx, '패드 → 버튼으로 자리 한 칸');
pad.buttons[0].pressed = true; run(0.5);
assert(G.charge, 'A 꾹 → 힘 모으기');
pad.buttons[0].pressed = false; run(0.05);
assert(G.state === 'throw' || G.state === 'roll', 'A 떼면 굴러감');
runUntil(() => G.state === 'aim', 14, false);
padTap(5);
assert(G.state === 'throw' && G.pow > 0.9, 'RB → 세게 바로 굴리기');
{   // 차례 알림이 떠 있을 때 미리 눌러도 조준이 되면 힘이 모임 (예전엔 아무 일도 없었음)
  const early = (down, up, what) => {
    startGame([{ cpu: -1 }], 3); run(0.7, null, false); down(); runUntil(() => G.state === 'aim', 3, false); run(0.3, null, false);
    const on = !!G.charge; up(); run(0.05, null, false); assert(on && G.state === 'throw', `차례 알림 때부터 ${what} 누르고 있으면 조준이 되자마자 힘이 모이고, 떼면 굴러감`);
  };
  early(() => { pad.buttons[0].pressed = true; }, () => { pad.buttons[0].pressed = false; }, 'A를');
  early(() => press('Space'), () => release('Space'), 'Space를');
  startGame([{ cpu: -1 }], 3); G.stateT -= 1.45; pad.buttons[0].pressed = true; run(0.02, null, false); pad.buttons[0].pressed = false; run(0.3, null, false);
  assert(G.state === 'aim' && !G.charge, '알림 때 톡 눌렀다 뗀 것은 그냥 지나감');
}
{   // 공이 구르고 핀을 치우는 동안 톡톡 이어 누르던 손이 다음 공을(하나를 돌려 쓰면 다음 사람 공까지) 조준도 하기 전에 굴려 버리지 않음 (예전엔 조준이 되고 0.1~0.4초 만에, A면 힘 0.2로 도랑)
  const joy = { ok: true, kind: 'R', key: 'R', name: '조이콘 (R)', player: 0, hold: 0, stick: { x: 2048, y: 2048 }, device: { opened: false } }, btn = i => v => { pad.buttons[i].pressed = v; }, key = k => v => (v ? press : release)(k);
  for (const [what, down, quick] of [['패드 A', btn(0)], ['패드 R', btn(5), 1], ['Space', key('Space')], ['S 키', key('KeyS'), 1], ['자세를 모르는 조이콘 R', v => { joy.hold = v ? B.TRIGGER : 0; }]]) {
    JC.list.length = 0; if (what.startsWith('자세')) JC.list.push(joy);
    startGame([{ cpu: -1 }, { cpu: -1 }], 10); for (const p of G.players) p.x = 0.44; runUntil(() => G.state === 'aim', 5, false); down(true); run(0.6, null, false); down(false); run(0.05, null, false);   // 첫 공은 제대로
    let on = false, next = now, aimAt = now, last = G.state; const soon = { true: 99, false: 99 };
    const mash = (sec, stop) => run(sec, () => {
      const st = G.state; if (st === 'aim' && last !== 'aim') aimAt = now; if (st === 'throw' && last === 'aim') soon[G.same] = Math.min(soon[G.same], now - aimAt);
      last = st; if (stop && stop()) return false; if (now >= next) { on = !on; down(on); next = now + (on ? 0.1 : 0.3); }
    }, false);
    mash(70, () => soon.true < 99 && soon.false < 99 && G.state === 'roll');
    assert(soon.true >= 1.2 && soon.true < 2 && soon.false >= 3.5 && soon.false < 4.5, `${what}를 톡톡 이어 눌러도 자기 다음 공은 ${soon.true.toFixed(1)}초, 다음 사람 공은 ${soon.false.toFixed(1)}초 조준한 뒤에야 굴러감`);
    mash(20, () => G.state === 'aim'); down(false); on = false; run(0.8, null, false); down(true); run(0.05, null, false);
    assert(quick ? G.state === 'throw' : G.charge, `${what}: 한 번 쉬었다 누르면 바로 됨`); run(0.5, null, false); down(false); run(0.1, null, false);
    if (quick) continue;
    last = G.state; next = now; mash(20, () => G.state === 'aim'); down(false); run(0.1, null, false); down(true); run(0.2, null, false); const early = !!G.charge; run(0.25, null, false);
    assert(!early && G.charge, `${what}: 이어 누르다가도 꾹 누르고 있으면 힘이 모임`); down(false); run(0.1, null, false);
  }
  JC.list.length = 0;
}
pads = [];

// ---------- 8-1. 각자 자기 컨트롤러 ----------
console.log('\n[8-1] 각자 자기 컨트롤러로');
{
  const two = [0, 1].map(i => ({ ...pad, index: i, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }));
  const press = (i, b, sec = 0.05) => { two[i].buttons[b].pressed = true; run(sec, null, false); two[i].buttons[b].pressed = false; run(0.05, null, false); };
  pads = two;
  BW.settings.mode = 'family'; BW.settings.count = 2; BW.settings.frames = 3; BW.toMenu(); BW.openSelect(); run(0.05, null, false);
  press(0, 0); press(1, 0);
  const [d0, d1] = BW.sel.cards.map(c => c.dev);
  assert(d0 && d1 && d0 !== d1 && d0.startsWith('pad'), '준비를 누른 패드가 그 사람 것');
  runUntil(() => G.state === 'aim', 5, false);
  assert(BW.cur().dev === d0, 'P1 차례');
  const x0 = BW.cur().x;
  press(1, 0, 0.3); press(1, 15); two[1].axes[0] = 1; run(0.3, null, false); two[1].axes[0] = 0; press(1, 5);
  assert(G.state === 'aim' && BW.cur().x === x0, 'P1 차례에 P2 패드로 누르고 밀어도 그대로 (남의 공이 안 굴러감)');
  press(1, 9); assert(G.paused, '일시정지는 누구나'); press(1, 9);
  press(0, 5); assert(G.state === 'throw', 'P1 패드로 굴림');
  for (let i = 0; i < 3 && BW.cur().slot === 0; i++) { runUntil(() => G.state === 'aim', 20, false); if (BW.cur().slot === 0) press(0, 5); }   // 핀이 남으면 한 번 더
  assert(G.state === 'aim' && BW.cur().dev === d1, 'P2 차례');
  press(0, 5); assert(G.state === 'aim', 'P2 차례엔 P1 패드가 안 먹힘');
  pads = [two[0]]; run(0.8, null, false);
  press(0, 5); assert(G.state === 'throw', 'P2 패드가 빠지면 남은 패드로 이어서');
  // 하나로 다 준비했으면 (부모가 한꺼번에) 아무 컨트롤러나
  pads = two; BW.toMenu(); BW.openSelect(); run(0.05, null, false); press(0, 0); press(0, 0);
  runUntil(() => G.state === 'aim', 5, false);
  press(1, 5); assert(G.state === 'throw', '하나로 다 준비했으면 다른 패드도 됨 (돌려 쓰기)');
  // 힘 모으기는 시작한 컨트롤러를 뗄 때만 (기다리는 사람이 키나 버튼을 떼도 안 굴러감)
  BW.toMenu(); BW.openSelect(); run(0.05, null, false); press(0, 0); press(1, 0);
  runUntil(() => G.state === 'aim', 5, false);
  two[0].buttons[0].pressed = true; run(0.2, null, false); assert(G.charge, 'P1이 힘을 모으는 중');
  for (const f of windowEvents.keyup || []) f({ code: 'Enter' });
  press(1, 0, 0.1); assert(G.charge && G.state === 'aim', '다른 사람이 키·버튼을 떼도 그대로');
  two[0].buttons[0].pressed = false; run(0.05, null, false); assert(G.state === 'throw', 'P1이 떼면 굴러감');
  // P1은 패드, P2는 키보드: P2가 키보드로 굴려 본 뒤에는 P1 패드가 P2 공을 못 굴림
  BW.toMenu(); BW.openSelect(); run(0.05, null, false); press(0, 0); tap('Enter');
  for (let i = 0; i < 6 && !(BW.cur().slot === 1 && BW.cur().last); i++) { runUntil(() => G.state === 'aim', 20, false); if (BW.cur().slot === 0) press(0, 5); else tap('KeyA'); run(0.1, null, false); }
  assert(BW.cur().slot === 1 && BW.cur().last === 'key', '키보드로 굴리면 키보드가 그 사람 것');
  for (let i = 0; i < 6; i++) { runUntil(() => G.state === 'aim', 20, false); if (BW.cur().slot === 1) break; press(0, 5); run(0.1, null, false); }
  press(0, 5); press(0, 0, 0.2); assert(G.state === 'aim' && BW.cur().slot === 1, '키보드 쓰는 사람 차례엔 남의 패드가 안 먹힘');
  tap('KeyS'); assert(G.state === 'throw', '키보드는 됨');
  BW.toMenu(); BW.openSelect(); run(0.05, null, false); press(0, 0); press(1, 0); runUntil(() => G.state === 'aim', 5, false);
  // 혼자 키보드로 한 번 굴리고 패드로 바꾸면 설명도 패드로 (예전엔 끝까지 키보드 설명)
  pads = [two[0]]; startGame([{ cpu: -1 }], 5); runUntil(() => G.state === 'aim', 5, false);
  const say = [BW.hintText()]; for (const f of [() => tap('KeyS'), () => press(0, 5)]) { f(); run(0.1, null, false); runUntil(() => G.state === 'aim', 20, false); say.push(BW.hintText()); }
  assert(say[0] === say[2] && /A 버튼/.test(say[0]) && /Space/.test(say[1]), '굴린 것에 맞는 설명: 패드 → 키보드로 굴리면 키보드 → 패드로 굴리면 다시 패드');
  pads = two; BW.toMenu(); BW.openSelect(); run(0.05, null, false); press(0, 0); press(1, 0); runUntil(() => G.state === 'aim', 5, false);
  // 준비를 키보드로 누른 P1: 키보드로 굴리다가 주인 없는 패드로 바꿔도, 기다리는 P2 패드는 P1 공을 못 굴림
  const until = (who, how) => { for (let i = 0; i < 6; i++) { runUntil(() => G.state === 'aim', 20, false); if (BW.cur().slot === who) return; how[BW.cur().slot](); run(0.1, null, false); } };
  const rolls = i => { press(i, 5); if (G.state === 'aim') press(i, 0, 0.2); return G.state !== 'aim'; }, key = () => tap('KeyS'), own = [() => press(0, 5), () => press(1, 5)];
  BW.toMenu(); BW.openSelect(); run(0.05, null, false); tap('Enter'); press(1, 0); until(0, own); until(1, [key, own[1]]); until(0, own); const w1 = rolls(1); until(1, own); until(0, own); const w2 = rolls(1);
  assert(G.players[0].last === d0 && !w1 && !w2, `키보드로 굴리던 사람이 패드로 바꿔도, 기다리는 사람 패드가 그 공을 못 굴림 (${w1 ? '굴러감' : '그대로'} · ${w2 ? '굴러감' : '그대로'})`);
  // 패드로 준비한 P1이 키보드로 한 번 굴려도 그 패드는 여전히 P1 것 (P2 공을 못 굴림). 설명은 마지막으로 굴린 것에 맞춤
  BW.toMenu(); BW.openSelect(); run(0.05, null, false); press(0, 0); press(1, 0); until(0, own); until(1, [key, own[1]]); const w3 = rolls(0); until(0, own); const h1 = BW.hintText(); own[0](); run(0.1, null, false); until(1, own); until(0, own); const h2 = BW.hintText();
  assert(!w3 && /Space/.test(h1) && /A 버튼/.test(h2), `키보드로 한 번 굴려도 쥐던 패드는 그대로 그 사람 것, 설명만 바뀜 ('${h1.slice(-22)}' → '${h2.slice(-22)}')`);
  BW.toMenu(); BW.openSelect(); run(0.05, null, false); press(0, 0); press(1, 0); runUntil(() => G.state === 'aim', 5, false);
  // 똑같은 패드 둘이 모두 꺼지면 돌아왔을 때 누구 것인지 모름 → 아무거나 되게. 하나만 꺼지면 이름표로 알아봄
  const same = G.players.map(p => p.dev), keep = same.slice(); G.players[0].dev = 'padSame'; G.players[1].dev = 'padSame#2';
  BW.devLost(); assert(G.players.every(p => !p.dev), '똑같은 패드가 모두 꺼지면 주인을 잊음 (자기 차례에 못 치는 일이 없게)');
  G.players.forEach((p, i) => { p.dev = keep[i]; }); BW.devLost(); assert(G.players.every((p, i) => p.dev === keep[i]), '서로 다른 패드는 꺼졌다 켜져도 주인 그대로');
  // 조이콘 둘
  pads = []; BW.toMenu();
  const jj = ['L', 'R'].map(k => ({ ok: true, kind: k, key: k, name: '조이콘 (' + k + ')', player: 0, hold: 0, stick: { x: 2048, y: 2048 }, device: { opened: false } }));
  JC.list.push(...jj); BW.openSelect(); run(0.05, null, false);
  JC.handlers.buttons(0, B.PLUS, jj[0]); JC.handlers.buttons(0, B.PLUS, jj[1]);
  runUntil(() => G.state === 'aim', 5, false);
  const y0 = BW.cur().x; JC.handlers.buttons(0, B.A, jj[1]);
  assert(BW.cur().x === y0, '조이콘도: P1 차례에 P2 조이콘 버튼은 안 먹힘');
  jj[1].hold = B.TRIGGER; run(0.3, null, false); jj[1].hold = 0; run(0.05, null, false);
  assert(G.state === 'aim', 'P2 조이콘으로 R을 눌렀다 떼도 그대로');
  JC.handlers.buttons(0, B.A, jj[0]); assert(BW.cur().x > y0, 'P1 조이콘은 됨');
  JC.list.length = 0; BW.toMenu();
}

// ---------- 9. 혼자 치기 + CPU 친구 ----------
console.log('\n[9] 혼자 치기 (CPU 친구)');
BW.toMenu();
BW.settings.mode = 'solo'; BW.settings.cpu = 0;
BW.openSelect();
assert(BW.sel.cards.length === 2 && BW.sel.cards[1].cpu === 0 && BW.sel.cards[1].ready && BW.sel.cards[1].ch !== BW.sel.cards[0].ch, 'CPU 카드는 처음부터 준비, 다른 친구로');
tap('Enter'); run(1.3);
assert(G.state === 'turn' && G.players[1].cpu === 0 && BW.isCPU(G.players[1]) && !BW.isCPU(G.players[0]), '사람 P1 + CPU');
for (let k = 0; k < 4 && G.cur === 0; k++) { runUntil(() => G.state === 'aim', 14, false); if (G.cur === 0) { tap('KeyS'); run(0.5, null, false); runUntil(() => G.state === 'turn' || G.state === 'aim', 14, false); } }
runUntil(() => G.cur === 1 && G.state === 'aim', 30, false);
const before = G.stats.throws;
tap('KeyD');
assert(G.state === 'aim', 'CPU 차례엔 키보드로 못 굴림');
runUntil(() => G.stats.throws > before, 4);
assert(G.stats.throws === before + 1, 'CPU가 생각하다가 알아서 굴림');
BW.settings.cpu = -1; BW.toMenu(); BW.openSelect();
assert(BW.sel.cards.length === 1, 'CPU 친구 없이 = 혼자 연습');
BW.settings.mode = 'family'; BW.settings.count = 4; BW.toMenu(); BW.openSelect();
assert(BW.sel.cards.length === 4 && new Set(BW.sel.cards.map(c => c.ch)).size === 4, '4명이면 카드 넷 (기본 친구가 서로 다름)');
BW.toMenu();

// ---------- 10. 소리 ----------
console.log('\n[10] 소리');
assert(AU.SONGS.bowling && AU.SONGS.bowling.melody.length === 8 && AU.SONGS.bowling.chords.length === 8, '볼링 곡: 8마디');
for (const [k, n] of [['pin', 0.6], ['pinCrash', 10], ['bumper', 0.5], ['gutter'], ['ballDrop'], ['sweep']]) AU[k](n);
AU.roll(7, false); AU.roll(3, true); AU.roll(null);
AU.nature('alley'); for (let k = 0; k < 40; k++) { now += 0.5; AU.naturePump(); } AU.nature(null);
AU.music(true, 'bowling'); for (let k = 0; k < 60; k++) { now += 0.1; AU.pump(); } AU.music(false);
assert(audioLog.bad.length === 0, `볼링 효과음·곡·볼링장 소리에 이상한 값 없음 ${audioLog.bad.slice(0, 3).join(' ')}`);

// ---------- 11. 3D 장면 ----------
console.log('\n[11] 3D 장면 (WebGL 없이 갱신만)');
const G3 = BW.G3;
assert(G3.built && G3.pins.instanceMatrix.count === 10 && G3.mons.length === G.players.length, '레인·핀 10개·몬스터 준비');
startGame([{ cpu: -1 }, { cpu: 2 }], 3);
runUntil(() => G.state === 'aim', 4);
BW.render();
assert(G3.guide.visible && G3.marker.visible, '조준할 때 굴러갈 길 띠');
assert(G3.ball.visible && G3.holdPos && G3.ball.position.distanceTo(G3.mons[0].root.position) < 0.8, '공은 선수 손에');
tap('KeyS'); run(0.2);
assert(!G3.guide.visible, '휘두르면 길 띠는 사라짐');
let worst = 0, camBad = false;
run(6, () => { const c = G3.camera.position; if (![c.x, c.y, c.z].every(Number.isFinite)) camBad = true; for (let i = 0; i < 10; i++) worst = Math.max(worst, Math.abs(G3.pins.instanceMatrix.array[i * 16 + 13])); });
assert(!camBad && worst < 1.5, `카메라·핀 위치 유한함 (핀 높이 최대 ${worst.toFixed(2)}m)`);
assert(G3.mons.every((m, i) => !m.root.visible || i === G.cur), '경기 중엔 치는 사람 몬스터만 보임 (공을 따라가는 카메라가 지나가면 그 사람도 숨김)');
{   // 범퍼: 켠 사람 차례에만 레인 양옆에 막이가 보임
  const see = [];
  for (const bumper of [true, false]) { startGame([{ cpu: -1, bumper }], 3); runUntil(() => G.state === 'aim', 4, false); BW.render(); see.push(G3.rails.visible); }
  assert(see[0] === true && see[1] === false, '범퍼를 켠 사람 차례에만 양옆 막이가 보임');
}
BW.openSelect(); BW.render();
assert(G3.mons.every(m => m.root.visible) && !G3.ball.visible, '고르기 화면: 몬스터들이 줄 서고 공은 숨김');
assert(!G3.rails.visible, '고르기 화면엔 범퍼 막이가 없음');
const xs = G3.mons.map(m => m.root.position.x);
assert(xs[0] < xs[1] - 0.5 || G3.mons.length < 2 || xs[0] > xs[1], '몬스터가 서로 떨어져 섬');
assert(draw.nan === 0, `HUD에 NaN 없음 ${draw.nanAt}`);

// ---------- 12. 막 누르기 ----------
console.log('\n[12] 메뉴·입력 막 누르기 (1500번)');
BW.toMenu();
const KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Enter', 'KeyA', 'KeyS', 'KeyD', 'KeyB', 'Escape', 'Backspace', 'KeyF'];
const jc2 = { ok: true, name: '조이콘 (L)', kind: 'L', player: 0, stick: { x: 2048, y: 2048 }, hold: 0, gyro: 0, lastSwingT: -9, lastPow: 0, device: { opened: false } };
JC.list.push(jc2);
const errs0 = errors.length, states = new Set();
let stuck = 0, last = '', lastChange = now;
for (let k = 0; k < 1500; k++) {
  const r = prand();
  if (r < 0.55) { const code = KEYS[Math.floor(prand() * KEYS.length)]; if (prand() < 0.5) tap(code); else press(code); }
  else if (r < 0.65) KEYS.forEach(c => release(c));
  else if (r < 0.75) JC.handlers.buttons(0, [B.UP, B.DOWN, B.LEFT, B.RIGHT, B.PLUS, B.MINUS][Math.floor(prand() * 6)], jc2);
  else if (r < 0.82) { JC.handlers.swingstart(0, now, jc2); JC.handlers.swing(0, prand(), now, jc2); }
  else if (r < 0.88) { jc2.stick.x = 2048 + (prand() - 0.5) * 4000; jc2.stick.y = 2048 + (prand() - 0.5) * 4000; }
  else if (r < 0.92) jc2.hold = prand() < 0.5 ? B.TRIGGER : 0;
  else if (r < 0.94) { if (!el('menu').classList.contains('hidden')) BW.openSelect(); }
  run(prand() * 0.6, null, prand() < 0.3);
  states.add(G.state);
  const sig = G.state + G.cur + G.frame + (G.paused ? 'p' : '');
  if (sig !== last) { last = sig; lastChange = now; }
  if (!G.paused && el('menu').classList.contains('hidden') && el('select').classList.contains('hidden') && el('result').classList.contains('hidden') && G.state !== 'aim' && now - lastChange > 20) stuck++;
}
KEYS.forEach(c => release(c)); jc2.hold = 0; jc2.stick.x = jc2.stick.y = 2048;
JC.list.splice(JC.list.indexOf(jc2), 1);
assert(errors.length === errs0, `막 눌러도 오류 없음 ${errors.slice(errs0, errs0 + 2).join(' / ')}`);
assert(stuck === 0, '경기가 멈춰 버린 적 없음 (조준 말고는 20초 안에 다음으로)');
assert(finite(ball) && pins.every(finite), '공·핀 값 유한함');
assert(states.size >= 6, `여러 화면을 다 지나감 (${[...states].join(', ')})`);

// ---------- 13. 그래픽 단계 ----------
console.log('\n[13] 그래픽 단계');
BW.gfx.level = 'mid'; BW.settings.quality = 'auto'; BW.gfx.locked = false; BW.gfx.pending = null;
BW.autoStep(30);
assert(BW.gfx.level === 'low', '느리면 한 단계 낮춤');
BW.autoStep(31);
assert(BW.gfx.locked && BW.gfx.level === 'mid', '낮춰도 그대로면 원래대로 되돌리고 고정');
BW.settings.quality = 'mid';

// ---------- 14. 오늘 둘의 대결 ----------
console.log('\n[14] 오늘 둘의 대결');
{
  const S = BW.settings, count = () => (/P1<\/span> <b>(\d+) : (\d+)<\/b>/.exec(el('resBody').innerHTML) || []).slice(1).map(Number);
  const play = (mode, n, frames) => { Object.assign(S, { mode, count: n, frames: 3 }); BW.toMenu(); BW.openSelect(); run(0.1, null, false); for (let i = 0; i < n; i++) BW.selReady(); for (let i = 0; i < 40 && G.state === 'select'; i++) run(0.1, null, false); G.players.forEach((p, i) => { p.frames = frames[i].map(f => f.slice()); }); G.state = 'end'; G.stateT = BW.T() - 9; G.resultShown = false; G.winner = 0; G.tie = false; run(0.3, null, false); return count(); };
  const good = [[10], [9, 1], [9, 0]], poor = [[3, 4], [8, 1], [6, 2]], a = play('family', 2, [good, poor]), b = play('family', 2, [poor, good]), c = play('family', 2, [good, good]);
  assert(a.length === 2 && b[0] === a[0] && b[1] === a[1] + 1 && c.join() === b.join(), `점수가 높은 사람에게 한 판, 똑같으면 그대로 (${a.join(':')} → ${b.join(':')} → ${c.join(':')})`);
  assert(!play('family', 3, [good, poor, poor]).length && !play('family', 1, [good]).length, '셋이 하거나 혼자 하면 안 나옴'); BW.toMenu();
}

// ---------- 15. 닳아서 쏠린 스틱 ----------
console.log('\n[15] 손을 떼도 한쪽으로 밀려 있는 스틱');
{
  const P = sandbox.Nolja.pads, was = P.busy; P.busy = () => !G.demo && G.state !== 'select'; JC.list.length = 0; Object.assign(BW.settings, { mode: 'family', count: 1 });
  const bent = { index: 0, connected: true, id: 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', mapping: 'standard', axes: [0.45, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  BW.toMenu(); pads = [bent]; run(2, null, false); startGame([{}], 3); runUntil(() => G.state === 'aim', 10, false); const me = G.players[G.cur], x0 = me.x, a0 = me.ang; run(3, null, false); const still = [me.x - x0, me.ang - a0];
  assert(still.every(v => Math.abs(v) < 1e-6), `스틱이 0.45 쏠린 패드도 조준이 저절로 안 흘러감 (3초에 자리 ${still[0].toFixed(3)} · 방향 ${still[1].toFixed(3)})`);
  bent.axes[0] = -1; run(0.5, null, false); assert(me.x < x0 - 0.05, `밀면 움직임 (${(me.x - x0).toFixed(3)}m)`); bent.axes[0] = 0.45; pads = []; P.busy = was; BW.toMenu();
}

// ---------- 16. 스티커북 ----------
console.log('\n[16] 스티커북');
{
  const N = sandbox.Nolja, was = N.stickers, got = [], seen = () => [...new Set(got.splice(0))].sort().join(' · '), none = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; pads = []; JC.list.length = 0;
  N.stickers = { give(id, who) { got.push(`${id} ${who}`); return true; }, look(loud, who = -1) { got.push(`기록 ${who}`); return 0; } };
  const gutter = () => { runUntil(() => G.state === 'aim', 8, false); BW.startThrow(0.5); run(0.4, null, false); ball.st = 'pit'; ball.gutT = 0.5; ball.hitT = -1; runUntil(() => G.state === 'result', 3, false); runUntil(() => G.state === 'turn' || G.state === 'end', 6, false); };
  const finish = () => { runUntil(() => G.resultShown, 12, false); return seen(); }, solo = [{ cpu: -1 }];
  BW.toMenu(); got.length = 0; run(60, null, false); const demo = seen(); assert(G.demo && !demo, `시범 경기에서는 안 붙음 (${demo || '없음'})`);
  startGame(solo, 3); playBall([5]); playBall([]); const sp = seen(); playBall([7, 10]); playBall([]); const split = seen(); assert(sp === 'b-spare -1' && split === 'b-spare -1 · b-split -1', `스페어 · 멀리 떨어진 핀까지 (${sp} → ${split})`);
  startGame(solo, 5); playBall([]); const x1 = seen(); playBall([]); const x2 = seen(); playBall([]); const x3 = seen(); assert(x1 === 'b-strike -1' && x2 === x1 && x3 === 'b-strike -1 · b-turkey -1', `스트라이크 · 세 번 이어지면 터키 (${x3})`);
  startGame([{ cpu: -1 }, { cpu: -1 }, { cpu: 2 }], 3); G.forceCPU = false; playBall([5]); playBall([5]); playBall([]); const two = seen(); assert(two === 'b-strike 1', `여럿이면 친 사람 것으로 (${two})`); runUntil(() => G.cur === 2 && G.state === 'aim', 8, false); runUntil(() => G.cur !== 2, 20, false); const cpu = seen(); assert(!cpu, `CPU 친구가 친 것은 안 셈 (${cpu || '없음'})`);
  // 열 프레임을 다 친 점수
  const game = (open, more = {}, frames = 10, first) => { startGame([Object.assign({ cpu: -1 }, more)], frames); if (first) first(); for (let i = 0; i < 30 && G.state !== 'end'; i++) { playBall(open); } finish(); const s = BW.totalOf(G.players[0]); return `${s} `; };
  const run10 = (...a) => { got.length = 0; const all = [], push = got.push; const s = (() => { startGame([Object.assign({ cpu: -1 }, a[1] || {})], a[2] || 10); if (a[3]) a[3](); for (let i = 0; i < 30 && G.state !== 'end'; i++) playBall(a[0]); runUntil(() => G.resultShown, 12, false); return BW.totalOf(G.players[0]); })(); all.push(...new Set(got.splice(0))); return `${s}: ${all.filter(q => /b-(\d|h|c)/.test(q)).map(q => q.slice(2)).join(' ')}`; };
  const best = run10([]), nine = run10([5]), short = run10([], {}, 3), wall = run10([], { bumper: true }), slip = run10([], {}, 10, () => gutter());
  assert(best === '300: hundred -1 150 -1 200 -1 clean -1' && nine === '90: clean -1' && short === '90: ' && wall === '300: hundred -1 150 -1 200 -1' && !/clean/.test(slip) && /hundred/.test(slip), `백 점 · 백오십 점 · 이백 점 · 도랑 없는 한 판은 열 프레임을 다 쳤을 때 (${[best, nine, short].join(' / ')} · 범퍼 ${wall} · 한 번 빠지면 ${slip})`);
  N.stickers = undefined; startGame(solo, 3); playBall([]); N.stickers = was; BW.toMenu(); run(0.2, null, false);
}

// ---------- 17. 핀 잔치 ----------
console.log('\n[17] 핀 잔치 (한 판에 한 번 · 핀 15 → 91개)');
{
  const N = sandbox.Nolja, was = N.stickers, got = [], ROWS = BW.ROWS, inRack = r => ROWS[r] * (ROWS[r] + 1) / 2, avg = a => a.reduce((x, y) => x + y, 0) / a.length; pads = []; JC.list.length = 0;
  // 세우는 자리
  const racks = ROWS.map(BW.rackOf), back = Math.max(...BW.SPOTS.map(s => s.z)), gap = racks.every(k => { let m = 9; k.forEach((a, i) => k.forEach((b, j) => { if (i < j) m = Math.min(m, Math.hypot(a.x - b.x, a.z - b.z)); })); return Math.abs(m - 0.3047) < 0.001; });
  assert(racks.map(k => k.length).join() === '15,28,45,66,91' && racks.every(k => Math.abs(Math.max(...k.map(s => s.z)) - back) < 1e-9) && gap, '핀 15·28·45·66·91개, 뒷줄은 늘 같은 자리, 핀 사이는 보통 볼링과 같음');
  // 공 하나씩: side는 금핀이 선 쪽, x에서 똑바로
  G.party = true; G.gold = ROWS.map((n, i) => ({ x: 0.35 + 0.1 * i, z: racks[i][0].z - 3.5 }));
  let hop = 0, away = 0;
  const roll = (r, x, spin = 0, ang = 0, pow = 0.85) => {
    BW.setLane(r); BW.resetRack(); G.frame = r; const v = BW.speedOf(pow), a = ang * Math.PI / 180, n = inRack(r);
    Object.assign(ball, { x: x + (prand() - 0.5) * 0.08, z: 0.05, y: 0, r: 0.108, m: 6.4, vx: v * Math.sin(a), vz: v * Math.cos(a), spin, st: 'lane', bumper: false, hitT: -1, gutT: -1, pitT: -1, bumps: 0 });
    for (const q of pins) q.res = 0.75 + prand() * 0.5; BW.sim.t = 0; BW.sim.acc = 0; let st = 0, bad = false, R = 0;
    const px = pins.map(q => q.x);
    while (st++ < 240 * 16) { BW.physicsStep(1 / 240); R = Math.max(R, ball.r); for (const q of pins) { if (q.st !== 'off' && Math.abs(q.x - px[q.i]) > 0.1) hop++; px[q.i] = q.x; } if (st % 12 === 0 && (!finite(ball) || !pins.every(finite))) bad = true; if (ball.st === 'pit' && BW.pinsSettled()) break; }
    if (pins[n].out) away++;
    return { n: pins.filter(q => q.i < n && q.st !== 'up').length, gold: pins[n].st !== 'up', t: st / 240 - (ball.hitT < 0 ? 3 : ball.hitT), bad, R, lane: pins.every(q => q.st === 'gone' || (q.out ? Math.abs(q.x) > BW.LANE.kick : Math.abs(q.x) < BW.LANE.kick + 0.05)) };   // 금핀은 벽이 없는 앞쪽이라 카펫으로 조금 나갈 수 있음
  };
  const mid = [], side = [], far = [], all = [0, 0, 0, 0, 0]; let long = 0, wrong = 0, goldMid = 0, goldSide = 0, out = 0; const big = []; hop = away = 0;
  for (let r = 0; r < 5; r++) {
    const k = [16, 12, 8, 6, 5][r], A = [], B1 = [], C = [], see = (list, q) => { list.push(q.n / inRack(r)); long = Math.max(long, q.t); if (q.bad) wrong++; if (!q.lane) out++; if (q.n === inRack(r)) all[r]++; big[r] = q.R; return q; };
    for (let i = 0; i < k; i++) { if (see(A, roll(r, 0.02)).gold) goldMid++; if (see(B1, roll(r, G.gold[r].x - BW.GROW[r] * 0.6)).gold) goldSide++; see(C, roll(r, BW.LANE.half - 0.22)); }
    mid.push(avg(A)); side.push(avg(B1)); far.push(avg(C));
  }
  const pc = a => a.map(v => Math.round(v * 100)).join('·');
  assert(!wrong && !out, '핀 91개까지 튕겨도 위치·속도가 모두 유한하고 옆 벽을 안 뚫음');
  assert(!hop && away > 5, `튀어 나간 금핀은 벽 바깥 카펫에 그대로 멈춤 (${away}번 · 예전엔 레인 안으로 순간이동하거나 도랑으로 빨려 들어옴)`);
  assert(mid.every(v => v > 0.85) && far.every((v, i) => v < mid[i] - 0.15), `가운데로 굴리면 와르르(${pc(mid)}%), 옆으로 빗나가면 훨씬 덜(${pc(far)}%)`);
  assert(all[0] >= 2 && all.reduce((a, b) => a + b) >= 6 && all.reduce((a, b) => a + b) < 60, `가끔 몽땅 (판마다 ${all.join('·')}번 / 48·36·24·18·15번)`);
  assert(goldMid === 0 && goldSide === 47, `금핀은 가운데로 똑바로 굴리면 안 맞고 그쪽으로 굴리면 맞음 (${goldMid} · ${goldSide}/47)`);
  assert(long < 7, `공이 닿고 가장 오래 걸려도 ${long.toFixed(1)}초`);
  assert(big.every((v, i) => Math.abs(v - BW.GROW[i]) < 0.002) && BW.GROW.every((v, i, a) => !i || v > a[i - 1]), `공이 굴러가며 판마다 더 크게 커짐 (${big.map(v => (v * 200).toFixed(0)).join('·')}cm)`);
  assert(BW.partyScore(0, [15, 0]) === 30 && BW.partyScore(0, [14, 1]) === 24 && BW.partyScore(4, [91, 1]) === 212 && BW.partyScore(2, [0, 0]) === 0, '점수: 쓰러뜨린 만큼, 몽땅이면 두 배, 금핀은 판마다 10·15·20·25·30점 더');
  // 한 경기: 둘이 키보드로
  N.stickers = { give(id) { got.push(id); return true; }, look() { return 0; } }; N.store.set('bowling.best', { 3: { score: 90, ch: 0 } });
  startGame([{ cpu: -1 }, { cpu: -1 }], 0); assert(G.party && G.F === 5, '핀 잔치는 다섯 판');
  runUntil(() => G.state === 'aim', 8); const says = () => { draw.texts = []; BW.render(); const a = draw.texts; draw.texts = null; return a; }, up = says().includes('+10'); pins[15].st = 'down'; const off = says().includes('+10'); pins[15].st = 'up'; assert(up && !off, '서 있는 금핀 옆에는 받을 점수(+10)');
  // 핀을 쓸 때: 막대에 닿는 핀은 뒷벽까지 다 밀려가고, 막대보다 한참 앞에 혼자 있던 핀(맞히지 못한 금핀, 굴러 나온 핀)만 스르르 사라짐
  { const sweepLook = (set, lone) => { let wrong = 0, seen = 0, front = 0; for (let k = 0; k < 90 && G.state === 'sweep' && !G.sweep.fresh; k++) { BW.render(); const u = BW.T() - G.sweep.t0, bar = -G3.bar.position.z, m = set.instanceMatrix.array, big = i => Math.hypot(m[i * 16], m[i * 16 + 1], m[i * 16 + 2]); if (u > 0.5 && u < 1.02) pins.forEach((q, i) => { if (q.st === 'off' || (q.st === 'up' && !G.newRack)) return; if (q.z < BW.LANE.len - 0.85) { front++; if (big(i) > 0.01) wrong++; } else { seen++; const z = Math.max(q.z, bar + 0.07 + (q.st === 'up' ? 0 : Math.max(0, -q.dz) * BW.PIN.body)); if (Math.abs(z - BW.LANE.deck - 0.05) > 0.01 && (big(i) > 0.5) !== (z <= BW.LANE.deck + 0.05)) wrong++; } }); run(1 / 60); } return { wrong, seen, front, ok: !wrong && seen > 60 && (!lone || front > 10) }; };
    const throwAt = x => { const p = G.players[0]; p.x = x; p.ang = p.spin = 0; press('Space'); run(0.6); release('Space'); runUntil(() => G.state === 'sweep', 16); };
    throwAt(0.03); const lone = pins[15].st === 'up', wideLook = sweepLook(G3.many, true); startGame([{ cpu: -1 }], 3); runUntil(() => G.state === 'aim', 8); throwAt(0.05); const plain = sweepLook(G3.pins, false);
    assert(lone && wideLook.ok && plain.ok, `핀을 쓸 때 닿는 핀은 끝까지 밀려가고, 앞에 혼자 남은 금핀만 사라짐 (핀 잔치 ${JSON.stringify(wideLook)} · 보통 ${JSON.stringify(plain)})`); startGame([{ cpu: -1 }, { cpu: -1 }], 0); got.length = 0; }
  const turns = [], racksSeen = [], shown = [], golds = [], wides = []; let paper = false, nan = false; const count = () => { let n = 0; for (let i = 0; i < G3.many.count; i++) if (Math.abs(G3.many.instanceMatrix.array[i * 16]) + Math.abs(G3.many.instanceMatrix.array[i * 16 + 1]) + Math.abs(G3.many.instanceMatrix.array[i * 16 + 2]) > 0.5) n++; return n; };
  for (let k = 0; k < 10; k++) {
    runUntil(() => G.state === 'aim', 8); BW.render(); turns.push(`${G.frame + 1}${G.cur ? 'b' : 'a'}`); racksSeen.push(pins.filter(q => q.st === 'up').length - 1); shown.push(count() - 1); golds.push(G.gold[G.frame] && BW.spots[BW.spots.length - 1].x.toFixed(3)); wides.push(+BW.LANE.half.toFixed(2));
    const p = G.players[G.cur]; p.x = 0.03; p.ang = 0; p.spin = 0; press('Space'); run(0.6); release('Space');
    if (k === 3) { runUntil(() => ball.st === 'lane' && ball.z > 12, 6); for (const q of pins) if (q.i < 28 && q.st === 'up') { q.st = 'gone'; q.y = -0.7; q.idle = true; } }   // 2판의 P2: 몽땅
    runUntil(() => G.state === 'result', 14); run(0.1); if (G3.paper.visible) paper = true; runUntil(() => G.state === 'turn' || G.state === 'end', 6, true); if (draw.nan) nan = true;
  }
  assert(turns.join() === '1a,1b,2a,2b,3a,3b,4a,4b,5a,5b' && G.state === 'end', `한 판에 한 사람이 한 번씩 (${turns.join(' ')})`);
  assert(racksSeen.join() === '15,15,28,28,45,45,66,66,91,91' && shown.join() === racksSeen.join(), `사람마다 새 핀, 판마다 더 많이, 화면에도 그만큼 (${shown.join('·')})`);
  assert(golds.every((g, i) => g === golds[i - i % 2]) && wides[0] < wides[2] && wides[6] < wides[8], '금핀은 두 사람 다 같은 자리 · 레인은 판마다 넓어짐');
  assert(G.players.every(p => p.frames.length === 5 && p.frames.every(f => f.length === 2) && BW.totalOf(p) === p.frames.reduce((a, f, i) => a + BW.partyScore(i, f), 0)), `합계가 맞음 (${G.players.map(p => BW.totalOf(p)).join(' : ')})`);
  assert(G.players[1].frames[1][0] === 28 && G.players[1].strikes >= 1 && paper, '몽땅이면 두 배와 꽃가루');
  runUntil(() => G.resultShown, 12); const best = N.store.get('bowling.best', {}); assert(/핀 잔치/.test(el('resEyebrow').textContent) && /몽땅 \d번/.test(el('resBody').innerHTML) && best[0] && best[0].score === Math.max(...G.players.map(p => BW.totalOf(p))) && best[3].score === 90 && !best[5], `결과표와 핀 잔치 기록은 따로 (${best[0] && best[0].score}점)`);
  assert(got.length > 0 && got.every(id => id === 'b-all' || id === 'b-gold') && got.filter(id => id === 'b-all').length === G.players.reduce((n, p) => n + p.strikes, 0) && got.filter(id => id === 'b-gold').length === G.players.reduce((n, p) => n + p.frames.filter(f => f[1]).length, 0), `몽땅과 금핀 스티커만, 해낼 때마다 (보통 볼링의 것은 안 붙음: ${got.join(' ')})`); assert(!nan && !draw.nan && audioLog.bad.length === 0, 'HUD와 소리에 이상한 값 없음');
  // 막는 막대 · 도랑
  startGame([{ cpu: -1, bumper: true }], 0); runUntil(() => G.state === 'aim', 8, false); G.players[0].x = 0.4; G.players[0].ang = 3; BW.startThrow(0.6); runUntil(() => ball.st === 'pit' || ball.st === 'gutter', 8, false); assert(ball.st === 'pit' && ball.bumps > 0, '넓은 레인에서도 범퍼가 막아 줌');
  startGame([{ cpu: -1 }], 0); runUntil(() => G.state === 'aim', 8, false); G.players[0].x = 0.5; G.players[0].ang = 3; BW.startThrow(0.6); runUntil(() => G.state === 'result', 12, false); assert(G.players[0].frames[0][0] === 0 && Math.abs(ball.r - 0.108) < 0.03, '도랑에 빠지면 0점이고 커지던 공은 도로 작아짐');
  // 컴퓨터 친구: 쉬움 < 어려움
  const sum = [0, 0, 0]; let stuck = 0; for (let k = 0; k < 6; k++) { startGame([{ cpu: k % 3 }, { cpu: (k + 1) % 3 }, { cpu: (k + 2) % 3 }], 0); if (runUntil(() => G.state === 'end', 400, false) > 23990) stuck++; for (const p of G.players) sum[p.cpu] += BW.totalOf(p) / 6; }
  assert(!stuck && sum[0] < sum[2] - 20 && sum[0] > 150 && sum[2] < 430, `컴퓨터 친구 평균: 쉬움 ${sum[0].toFixed(0)} · 보통 ${sum[1].toFixed(0)} · 어려움 ${sum[2].toFixed(0)}점`);
  // 보통 볼링으로 돌아오면 그대로
  startGame([{ cpu: -1 }], 3); runUntil(() => G.state === 'aim', 8); BW.render(); assert(!G.party && pins.length === 10 && Math.abs(BW.LANE.half - 0.527) < 1e-9 && Math.abs(BW.LANE.len - 18.29) < 1e-9 && BW.AIM[0].hi === 0.4 && G3.pins.visible && !G3.wide.visible && !G3.many.visible, '보통 볼링으로 돌아오면 레인·핀·조준이 원래대로');
  BW.settings.frames = 0; BW.startDemo(); run(40, null, false); assert(G.demo && G.party && pins.length > 15 && errors.length === 0, '메뉴에서 핀 잔치를 고르면 시범 경기도 핀 잔치'); BW.settings.frames = 5; BW.toMenu(); assert(!G.party, '다른 것을 고르면 보통 시범 경기'); N.stickers = was; run(0.2, null, false);
}

console.log('\n' + (process.exitCode ? '실패한 검사가 있어요' : '모두 통과'));
