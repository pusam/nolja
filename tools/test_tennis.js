// 테니스 로직 시뮬레이션 테스트: 가짜 DOM으로 스크립트를 돌려 (3D 장면은 WebGL 없이 갱신만)
// 데모·대전·캐릭터 선택·조이콘 입력·그래픽 자동 조절을 확인.  실행: node tools/test_tennis.js
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..');
const files = ['shared/vendor/three.min.js', 'shared/store.js', 'shared/audio.js', 'shared/joycon.js', 'shared/pads.js', 'shared/characters.js', 'shared/fans.js', 'games/tennis/stadium.js', 'games/tennis/tennis.js'];
const scripts = files.map(f => fs.readFileSync(path.join(root, f), 'utf8'));
for (const s of scripts) new vm.Script(s);
console.log('문법 OK');

let now = 1.0, raf = null;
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
        draw.calls++;
        if (draw.log && k === 'fillText') draw.log.push({ text: String(args[0]), x: args[1], y: args[2] });
        for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) { draw.nan++; draw.nanAt = String(k); }
      };
    },
    set(o, k, v) { o[k] = v; return true; },
  });
}
const els = {};
function mkEl(id) {
  const cls = new Set(['pause', 'result', 'hidWarn', 'select'].includes(id) ? ['hidden'] : []), attrs = {};
  return {
    id, style: {}, dataset: {}, value: '', checked: false, textContent: '', innerHTML: '', tagName: 'DIV',
    classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : !!f; on ? cls.add(c) : cls.delete(c); } },
    addEventListener: noop, blur: noop, getContext: () => fakeCtx(), width: 0, height: 0, replaceWith: noop, prepend: noop,
    setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: k => (k in attrs ? attrs[k] : null),
  };
}
const el = id => els[id] || (els[id] = mkEl(id));
const errors = [];
const windowEvents = {};
// CPU 랠리 길이 때문에 테스트 결과가 실행마다 달라지지 않도록 고정한다.
let randomSeed = 0x12345678;
const testMath = Object.create(Math);
testMath.random = () => { randomSeed = (1664525 * randomSeed + 1013904223) >>> 0; return randomSeed / 4294967296; };
let pads = [];
// 가짜 WebAudio: 소리 코드가 예외 없이 도는지 확인. 브라우저처럼 값이 NaN이거나 시간이 음수, 지수 변화가 0 이하면 기록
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
const spoken = [];   // 심판 목소리로 말한 문장
const sandbox = {
  __ST_HEADLESS: '3d',
  Math: testMath,
  AudioContext: FakeAudioContext,
  speechSynthesis: { cancel: noop, speak: u => spoken.push(u.text) },
  SpeechSynthesisUtterance: function (text) { this.text = text; },
  document: { getElementById: el, createElement: () => mkEl(''), querySelectorAll: () => [], body: mkEl('body'),
    addEventListener: noop, documentElement: { requestFullscreen: noop }, fullscreenElement: null, hidden: false, exitFullscreen: noop },
  navigator: { getGamepads: () => pads },
  performance: { now: () => now * 1000 },
  requestAnimationFrame: f => { raf = f; }, localStorage: { getItem: () => null, setItem: noop },
  innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1,
  console: { log: (...a) => console.log(...a), warn: noop, error: (...a) => errors.push(a.map(String).join(' ')) },
  setTimeout: noop, setInterval: noop, clearTimeout: noop, clearInterval: noop, location: { protocol: 'https:' },
  addEventListener: (name, fn) => { (windowEvents[name] || (windowEvents[name] = [])).push(fn); },
};
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const s of scripts) vm.runInContext(s, sandbox);
const ST = sandbox.__ST, G = ST.game, G3 = ST.G3;
const lat = () => ST.settings.latencyMs / 1000;
const assert = (c, msg) => { if (!c) { console.log('❌ ' + msg); process.exitCode = 1; } else console.log('✅ ' + msg); };
const charCount = ST.CHARS.length;
assert(charCount === 16, '캐릭터 16명 제공');
assert(new Set(ST.CHARS.map(ch => ch.kind)).size === charCount && new Set(ST.CHARS.map(ch => ch.name)).size === charCount && ST.CHARS.every(ch => ch.kind && ch.name), '캐릭터 종류·이름이 모두 고유함');
assert(ST.CHARS.every(ch => Number.isFinite(ch.h) && ch.h > 0 && Number.isFinite(ch.w) && ch.w > 0), '모든 캐릭터의 모델 크기가 유효함');
const savedKinds = ['pikachu', 'eevee', 'charmander', 'squirtle', 'jigglypuff', 'agumon', 'patamon', 'gatomon', 'bulbasaur', 'snorlax', 'togepi', 'terriermon'];
assert(savedKinds.every((kind, i) => ST.CHARS[i] && ST.CHARS[i].kind === kind), '기존 12명 순서를 유지해 저장된 캐릭터 선택과 호환됨');
const addedDigimon = [['gabumon', '파피몬'], ['tentomon', '텐타몬'], ['palmon', '팔몬'], ['gomamon', '쉬라몬']];
assert(addedDigimon.every(([kind, name], i) => ST.CHARS[savedKinds.length + i] && ST.CHARS[savedKinds.length + i].kind === kind && ST.CHARS[savedKinds.length + i].name === name), '추가 디지몬 4종을 마지막 순서에 제공');

// 3D 장면의 모든 물체 위치·회전·크기가 유한한지
function sceneFinite() {
  let bad = 0, n = 0, where = '';
  G3.scene.traverse(o => {
    n++;
    for (const v of [o.position.x, o.position.y, o.position.z, o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w, o.scale.x, o.scale.y, o.scale.z]) {
      if (!Number.isFinite(v)) { bad++; where = o.type + ' ' + (o.name || ''); }
    }
    const pos = o.geometry && o.geometry.attributes && o.geometry.attributes.position;
    if (pos && o.geometry.drawRange && o.geometry.drawRange.count !== Infinity) {
      const cnt = Math.min(pos.count, o.geometry.drawRange.count * (o.isPoints ? 1 : 1));
      for (let i = 0; i < Math.min(cnt * 3, pos.array.length); i++) if (!Number.isFinite(pos.array[i])) { bad++; where = 'buffer ' + o.type; break; }
    }
  });
  return { bad, n, where };
}
function step(sec, { render = true, each } = {}) {
  const n = Math.round(sec * 60);
  for (let i = 0; i < n; i++) { now += 1 / 60; if (each) each(); ST.update(); if (render) ST.render(); }
}
// 서브: 휘둘러 토스 → 공이 꼭대기에 올 때 다시 휘두르기 (offset초만큼 늦게(+)·일찍(-))
function serveBall(pi, offset = 0, pow = 0.6) {
  ST.emitSwing(pi, pow, now);
  if (G.serveStage !== 'toss') return false;
  while (ST.T() < G.toss.t0 + ST.TOSS.top + lat() + offset) { now += 1 / 60; ST.update(); }
  ST.emitSwing(pi, pow, now);
  return G.state === 'rally';
}
function summarize(log, label) {
  const by = {}; let sum = 0, max = 0;
  for (const e of log) { by[e.text] = (by[e.text] || 0) + 1; sum += e.rally; max = Math.max(max, e.rally); }
  console.log(`[${label}] 포인트 ${log.length}개 · 평균 랠리 ${(sum / Math.max(1, log.length)).toFixed(1)} · 최장 ${max}`);
  console.log('   결과:', JSON.stringify(by));
}

assert(ST.gfx.mode3d && G3.built, `3D 장면 생성 (단계 ${ST.gfx.level})`);
let meshCount = 0; G3.scene.traverse(o => { if (o.isMesh || o.isPoints || o.isSprite) meshCount++; });
console.log('   그릴 물체 수(메시·점·스프라이트):', meshCount);

// 처음부터 모션을 끈 경우에도 첫 프레임과 그래픽 전환은 정지 장면을 그린다.
ST.setDemoPaused(true); ST.render();
assert(G3.camera.position.z > 10 && G3.ball.visible, '첫 프레임 전에 데모를 정지해도 카메라와 공을 초기화해 표시함');
const initialPauseT = ST.T();
ST.applyQuality('2d'); ST.render(); ST.applyQuality('mid'); ST.render();
assert(G3.camera.position.z > 10 && G3.ball.visible && ST.T() === initialPauseT, '정지 중 2D에서 3D로 바꿔도 시간이 흐르지 않고 장면이 표시됨');
ST.setDemoPaused(false);

// 메뉴 미리보기 정지: 경기 일시정지와 분리하고 시계·장면을 함께 멈춘다.
step(0.5);
const demoPauseT = ST.T(), demoPauseState = G.state;
const demoPausePositions = JSON.stringify(G3.players.map(p => p.root.position.toArray()));
assert(ST.setDemoPaused(true) && !G.paused, '데모 정지는 경기 일시정지 상태를 바꾸지 않음');
step(1); ST.setDemoPaused(true); step(2);
assert(ST.T() === demoPauseT && G.state === demoPauseState, '데모 정지 중 시간이 흐르거나 CPU가 서브하지 않음');
assert(JSON.stringify(G3.players.map(p => p.root.position.toArray())) === demoPausePositions, '정지된 데모를 다시 그려도 선수 위치가 움직이지 않음');
assert(!ST.setDemoPaused(false) && Math.abs(ST.T() - demoPauseT) < 1e-8, '중복 정지 호출 후 재생해도 게임 시간이 뛰지 않음');
step(0.5);
assert(Math.abs(ST.T() - demoPauseT - 0.5) < 1e-8, '데모 재생 시 멈춘 시점부터 시간이 다시 흐름');
ST.setDemoPaused(true); step(2);
ST.toMenu(); const menuResumeT = ST.T(); step(0.25);
assert(Math.abs(ST.T() - menuResumeT - 0.25) < 1e-8, '메뉴로 돌아가면 데모 정지가 자동 해제됨');

// 1) 메뉴 뒤 데모 (CPU vs CPU) 10분, 3D 갱신 포함
step(120);
step(8 * 60, { each: null });
summarize(G.log, '데모 10분');
assert(G.log.length > 20, '데모에서 포인트가 계속 진행됨');
assert(G.log.some(e => e.text === '네트!') && G.log.some(e => e.text === '아웃!'), '데모에서 네트·아웃 실수도 나옴');
assert(errors.length === 0, '데모 중 예외 없음' + (errors[0] ? ' — ' + errors[0] : ''));
let fin = sceneFinite();
assert(fin.bad === 0, `3D 물체 ${fin.n}개 좌표 모두 정상` + (fin.bad ? ' — ' + fin.where : ''));
assert(draw.nan === 0, `HUD 그리기 좌표에 NaN 없음 (${draw.calls}회 호출)`);

// 2) 캐릭터 선택 → 2인 대결
ST.settings.mode = '2p';
ST.setDemoPaused(true); step(2);
const selectResumeT = ST.T();
for (const fn of windowEvents.keydown || []) fn({ code: 'Enter', preventDefault: noop });
assert(G.state === 'select' && !el('select').classList.contains('hidden'), '캐릭터 선택 화면 열림');
assert(!G.paused, '정지된 데모에서도 Enter로 캐릭터 선택 화면을 열 수 있음');
let rosterEnterPrevented = false;
for (const fn of windowEvents.keydown || []) fn({ code: 'Enter', target: { closest: s => s === '#roster .tile' }, preventDefault: () => { rosterEnterPrevented = true; } });
assert(!rosterEnterPrevented && !ST.sel[0].ready && !ST.sel[1].ready, '캐릭터 버튼의 Enter는 전체 준비 단축키와 충돌하지 않음');
const before = ST.settings.chars.slice();
ST.selMove(0, 1); ST.selMove(1, -1); ST.selMove(1, -1);
assert(ST.settings.chars[0] === (before[0] + 1) % charCount && ST.settings.chars[1] === (before[1] + charCount - 2) % charCount, `캐릭터 바꾸기 → P1 ${ST.CHARS[ST.settings.chars[0]].name}, P2 ${ST.CHARS[ST.settings.chars[1]].name}`);
step(0.5);
assert(Math.abs(ST.T() - selectResumeT - 0.5) < 1e-8, '정지된 데모에서 선택 화면을 열면 시간이 정상 진행됨');
assert(G3.players[0].ch === ST.CHARS[ST.settings.chars[0]] && G3.players[1].ch === ST.CHARS[ST.settings.chars[1]], '3D 캐릭터 모델도 교체됨');
const desktopAspect = G3.camera.aspect;
G3.camera.aspect = 375 / 812; G3.camera.updateProjectionMatrix(); step(2);
const portraitEdges = [-1.5, 1.5].map(x => new sandbox.THREE.Vector3(x, 1, -2.2).project(G3.camera).x);
assert(portraitEdges.every(x => Math.abs(x) < 1), '세로 화면에서도 선택 화면의 두 캐릭터가 좌우로 잘리지 않음');
G3.camera.aspect = desktopAspect; G3.camera.updateProjectionMatrix(); step(1.5);
// 두 플레이어 모두 마지막 캐릭터 선택 및 양쪽 끝 순환을 확인한다.
for (const pi of [0, 1]) {
  const previous = ST.sel[pi].idx, last = charCount - 1;
  if (ST.sel[pi].idx !== last) ST.selSet(pi, last);
  assert(ST.settings.chars[pi] === last && G3.players[pi].ch === ST.CHARS[last], `P${pi + 1} 마지막 캐릭터 선택·모델 표시`);
  ST.selMove(pi, 1);
  assert(ST.settings.chars[pi] === 0 && G3.players[pi].ch === ST.CHARS[0], `P${pi + 1} 마지막 → 첫 캐릭터 순환`);
  ST.selMove(pi, -1);
  assert(ST.settings.chars[pi] === last && G3.players[pi].ch === ST.CHARS[last], `P${pi + 1} 첫 → 마지막 캐릭터 순환`);
  if (ST.sel[pi].idx !== previous) ST.selSet(pi, previous);
}
// 모든 캐릭터 모델을 차례로 생성·교체해 본다.
const keep = ST.settings.chars[1];
for (let k = 0; k < charCount; k++) { if (k !== ST.sel[1].idx) ST.selSet(1, k); step(0.2); const f = sceneFinite(); if (f.bad) { assert(false, ST.CHARS[k].name + ' 모델 좌표 이상'); } }
assert(true, `캐릭터 ${charCount}명 모델 모두 생성·표시 정상`);
const monsterCtx = fakeCtx(), monsterNaNBefore = draw.nan;
for (const ch of ST.CHARS) for (const front of [true, false]) sandbox.Nolja.characters.drawMonster2D(monsterCtx, ch, 76, 0, 152, front);
assert(draw.nan === monsterNaNBefore, `캐릭터 ${charCount}명 앞·뒷모습 2D 그리기 좌표 모두 정상`);
if (ST.sel[1].idx !== keep) ST.selSet(1, keep);
if (ST.sel[1].ready) ST.selReady(1, false);
ST.emitSwing(0, 0.8, now);          // P1 휘둘러서 준비
assert(ST.sel[0].ready && !ST.sel[1].ready && G.state === 'select', 'P1 휘두르기 → 준비, 아직 시작 안 함');
ST.selMove(1, 1); ST.selReady(1, true);
step(0.3);
assert(G.state === 'select', '둘 다 준비 후 잠깐 대기 (카운트다운)');
step(1.5);
assert(G.state === 'serve' && !G.demo && el('select').classList.contains('hidden'), '카운트다운 끝나면 경기 시작');
fin = sceneFinite();
assert(fin.bad === 0, '선택 후 3D 좌표 정상');

// 3) 2인 대결: 둘 다 (약간 흔들리는) 사람 봇으로 끝까지
G.log.length = 0;
let guard = 0;
let tossAim = 0;
const bot = () => {
  const s = G.shot;
  if (G.state === 'serve') {   // 토스하고, 꼭대기 근처(±0.15초)에서 치기
    if (G.serveStage === 'ready' && ST.T() - G.stateT > 0.6) { tossAim = (testMath.random() - 0.5) * 0.3; ST.emitSwing(G.server, 0.6, now); }
    else if (G.serveStage === 'toss' && ST.T() >= G.toss.t0 + ST.TOSS.top + lat() + tossAim) ST.emitSwing(G.server, 0.6, now);
  } else if (G.state === 'rally' && s && !s.resolved && s.reachable && !s.out) {
    if (s._aim === undefined) s._aim = (testMath.random() - 0.5) * 2.6 * s.W;   // 가끔 판정 창 밖 → 실수
    if (ST.T() >= s.hit.t + lat() + s._aim) ST.emitSwing(s.receiver, 0.3 + testMath.random() * 0.7, now);
  }
};
while (G.state !== 'matchEnd' && guard++ < 60 * 60 * 30) { now += 1 / 60; bot(); ST.update(); if (guard % 2 === 0) ST.render(); }
summarize(G.log, '2인 대결 (사람 봇 둘)');
assert(G.state === 'matchEnd' && G.winner >= 0, `경기 종료 — 승자 ${G.winner >= 0 ? ST.CHARS[ST.settings.chars[G.winner]].name : '-'} (${G.games[0]}:${G.games[1]})`);
assert(!el('result').classList.contains('hidden'), `결과 화면: "${el('resTitle').textContent}"`);
step(2);
fin = sceneFinite();
assert(fin.bad === 0, '세리머니 중 3D 좌표 정상');
assert(Math.abs(G3.players[G.winner].root.position.z + 2.3) < 0.01, '이긴 캐릭터가 앞으로 나와 있음');

// 4) 다시 하기 (같은 캐릭터) → CPU 모드 선택
ST.startMatch();
assert(G.state === 'serve' && G.games[0] === 0, '다시 하기 → 새 경기');
ST.settings.mode = 'cpu'; ST.toMenu(); ST.openSelect();
assert(ST.sel[1].ready && ST.settings.chars[1] !== ST.settings.chars[0], `CPU는 자동 준비 + 다른 캐릭터 (${ST.CHARS[ST.settings.chars[1]].name})`);
ST.selMove(1, 1);
assert(ST.sel[1].ready, '키보드로 CPU 캐릭터는 안 바뀜 (마우스만)');
ST.selReady(0, true); step(1.7);
assert(G.state === 'serve', 'CPU 모드 경기 시작');

// 5) 조이콘 리포트: 버튼으로 캐릭터 고르기, 스윙으로 서브
ST.toMenu(); ST.settings.mode = '2p'; ST.openSelect();
const jc = { player: 1, gyro: 0, armed: true, swinging: false, swingStart: 0, peak: 0, peakT: 0, cool: 0, prevBtn: 0, simple: 0, lastReport: 0, lastPow: 0, lastSwingT: -9, ok: true, device: {} };
function report(dps, b2 = 0, b4 = 0) {
  const dv = new DataView(new ArrayBuffer(48));
  dv.setUint8(1, 0x80); dv.setUint8(2, b2); dv.setUint8(4, b4);
  for (let k = 0; k < 3; k++) { const o = 12 + k * 12; dv.setInt16(o + 2, 4096, true); dv.setInt16(o + 6, Math.round(dps * 0.6 / 0.061), true); dv.setInt16(o + 10, Math.round(dps * 0.8 / 0.061), true); }
  ST.joycon.report(jc, { reportId: 0x30, data: dv });
}
const c1 = ST.settings.chars[1];
now += 0.015; report(5, 0x08); now += 0.015; report(5, 0x00);      // A 버튼 → 다음 캐릭터
assert(ST.settings.chars[1] === (c1 + 1) % charCount, '조이콘 A 버튼 → P2 다음 캐릭터');
now += 0.015; report(5, 0, 0x08); now += 0.015; report(5, 0, 0);    // ← 버튼(왼쪽 조이콘 byte4 0x08) → 이전
assert(ST.settings.chars[1] === c1, '조이콘 ← 버튼 → P2 이전 캐릭터');
for (let i = 0; i < 8; i++) { now += 0.015; report(1100); }
for (let i = 0; i < 5; i++) { now += 0.015; report(5); }
assert(ST.sel[1].ready, '조이콘 스윙 → P2 준비');
ST.selReady(0, true); step(1.7);
assert(G.state === 'serve' && G.server === 0, '경기 시작, P1 서브');
jc.player = 0; jc.cool = 0;
step(0.6, { render: false });
for (let i = 0; i < 8; i++) { now += 0.015; report(1100); }
for (let i = 0; i < 5; i++) { now += 0.015; report(5); }
assert(G.state === 'serve' && G.serveStage === 'toss' && ST.players[0].anim === 'toss', '조이콘 스윙 → 토스 (공이 떠오름)');
while (ST.T() < G.toss.t0 + ST.TOSS.top + lat() - 0.01) { now += 1 / 60; ST.update(); }
for (let i = 0; i < 8; i++) { now += 0.015; report(1100); }
for (let i = 0; i < 5; i++) { now += 0.015; report(5); }
assert(G.state === 'rally' && G.shot.kind === 'serve' && !G.shot.out && G.shot.netT == null, `조이콘으로 꼭대기에서 쳐서 서브 성공 (세기 ${Math.round(ST.players[0].lastPow * 100)}%)`);
const b = ST.players[0].swingT;
for (let i = 0; i < 6; i++) { now += 0.015; report(300); }
for (let i = 0; i < 6; i++) { now += 0.015; report(5); }
assert(ST.players[0].swingT === b, '약한 흔들림(300도/초)은 스윙 아님');

// 6) 그래픽 자동 조절: 느리면 한 단계씩, 낮춰도 그대로면 원래대로 + 고정
ST.settings.quality = 'auto'; ST.gfx.locked = false; ST.gfx.pending = null; ST.applyQuality('mid');
ST.autoStep(30);
assert(ST.gfx.level === 'low', `30fps → '낮음'으로 (${ST.gfx.level})`);
ST.autoStep(31);
assert(ST.gfx.level === 'mid' && ST.gfx.locked, `낮춰도 그대로 → 원래대로 '보통' + 고정 (${ST.gfx.level})`);
ST.gfx.locked = false; ST.applyQuality('mid');
ST.autoStep(35); ST.autoStep(44);
assert(ST.gfx.level === 'lowest', `개선됐지만 여전히 느림 → 한 단계 더 (${ST.gfx.level})`);
ST.gfx.pending = null; ST.applyQuality('2d');
step(1);
assert(!ST.gfx.mode3d && errors.length === 0, '2D 모드로 전환해도 정상');
ST.applyQuality('high'); step(1);
fin = sceneFinite();
assert(ST.gfx.mode3d && fin.bad === 0, '다시 3D(높음)로 전환해도 정상');

// 7) 게임패드: 선택 화면에서 → 방향키, 경기에서 A 버튼
ST.toMenu(); ST.openSelect();
const btn = p => ({ pressed: p, value: p ? 1 : 0 });
const pad = on => ({ connected: true, index: 0, id: 'Xbox Wireless Controller', mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => btn(on.includes(i))) });
const c0 = ST.settings.chars[0];
pads = [pad([15])]; step(1 / 60, { render: false });
assert(ST.settings.chars[0] === c0, '패드를 깨운 첫 누름은 아무것도 안 함 (브라우저는 버튼을 눌러야 패드를 보여 줌)');
pads = [pad([])]; step(1 / 60, { render: false });
pads = [pad([15])]; step(1 / 60, { render: false }); pads = [pad([])]; step(1 / 60, { render: false });
assert(ST.settings.chars[0] === (c0 + 1) % charCount, '게임패드 → 방향키로 캐릭터 바꾸기');
pads = [pad([0])]; step(1 / 60, { render: false }); pads = [];
assert(ST.sel[0].ready, '게임패드 A → 준비');

// 7-1) 소파에서 컨트롤러만으로: 경기 일시정지 · 선택 화면 스틱과 뒤로 · 결과 직후 연타 무시
{
  const JC = ST.joycon, B = JC.BTN, press = m => JC.handlers.buttons(0, m), hidden = id => el(id).classList.contains('hidden');
  ST.settings.mode = '2p'; ST.toMenu(); ST.openSelect();
  const fake = { ok: true, player: 0, kind: 'R', stick: { x: 3400, y: 2048 }, accel: { x: 1, y: 0, z: 0 }, hold: 0 }, c1 = ST.settings.chars[0];
  JC.list.push(fake);
  step(1 / 60, { render: false }); step(1 / 60, { render: false });
  assert(ST.settings.chars[0] === (c1 + 1) % charCount, '캐릭터 선택: 조이콘 스틱으로 한 칸 (밀고 있어도 한 칸만)');
  fake.stick = { x: 2048, y: 2048 }; step(1 / 60, { render: false });
  fake.stick = { x: 700, y: 2048 }; step(1 / 60, { render: false });
  assert(ST.settings.chars[0] === c1, '스틱을 놓았다 반대로 밀면 되돌아감');
  JC.list.length = 0;
  ST.selReady(1, true); press(B.MINUS);
  assert(G.state === 'select', '다른 사람이 준비했으면 − 로 메뉴까지 안 나감');
  ST.selReady(1, false); press(B.X); press(B.MINUS);
  assert(G.state === 'select' && !ST.sel[0].ready, '− = 준비 취소');
  press(B.MINUS);
  assert(!hidden('menu') && hidden('select'), '준비 안 했으면 − = 메뉴로 (컨트롤러만으로 돌아갈 수 있음)');
  ST.startMatch(); step(0.2);
  press(B.PLUS);
  assert(G.paused && !hidden('pause'), '경기 중 조이콘 + = 일시정지');
  press(B.PLUS);
  assert(!G.paused && hidden('pause'), '+ 를 또 누르면 계속');
  press(B.MINUS);
  assert(G.paused, '조이콘 − 도 일시정지');
  ST.resume();
  // 어깨 버튼: 왼쪽(LB·LT) 살살 · 오른쪽(RB·RT) 세게 (TV에서는 A·B 대신 이것만으로도 칠 수 있게)
  for (const [i, want, name] of [[4, 0.12, 'LB 살살'], [6, 0.12, 'LT 살살'], [5, 0.92, 'RB 세게'], [7, 0.92, 'RT 세게']]) {
    pads = [pad([])]; step(1 / 60, { render: false }); ST.players[0].lastPow = -1; pads = [pad([i])]; step(1 / 60, { render: false });
    assert(ST.players[0].lastPow === want, '게임패드 ' + name);
  }
  pads = [pad([])]; step(1 / 60, { render: false }); pads = [pad([9])]; step(1 / 60, { render: false }); pads = [];
  assert(G.paused, '게임패드 Start = 일시정지');
  ST.resume();
  el('result').classList.remove('hidden'); G.state = 'matchEnd'; G.stateT = ST.T();
  press(B.A);
  assert(!hidden('result') && ST.resultWait(), '결과가 뜬 직후의 버튼은 무시 (연타하던 아이가 점수를 보기도 전에 다음 판이 시작되지 않게)');
  for (const fn of windowEvents.keydown || []) fn({ code: 'Escape', preventDefault: noop });
  assert(!hidden('result') && !G.demo, 'Esc도 마찬가지 (점수를 보기도 전에 메뉴로 안 나감)');
  G.stateT -= 2; press(B.A);
  assert(hidden('result') && G.state !== 'matchEnd', '조금 지나면 버튼 = 한 판 더');
  { const hold = why => { ST.pause(why); let n = 0; for (let i = 0; i < 25; i++) { if (ST.pauseWait()) n++; step(0.1, { render: false }); } ST.resume(); return n / 10; }, plain = hold(), lost = hold('lost');
    assert(Math.abs(plain - 1) < 0.15 && Math.abs(lost - 2) < 0.15 && !ST.pauseWait(), `일시정지 직후 ${plain}초 · 컨트롤러가 끊겨서 멈췄으면 ${lost}초 동안은 버튼에 안 풀림`); }
  // 일시정지하면 화면 흔들림도 멈춤
  G.shake = 0.8; G.paused = false; ST.pause();
  assert(G.shake === 0, '일시정지하면 화면이 흔들리다 멈춤');
  ST.resume();
  // 빠르게 뒤로 빼는 동작을 스윙으로 알아듣지 않음 (뒤로 뺀 뒤 진짜 스윙이 '빠름!'이 되지 않게)
  ST.toMenu(); ST.settings.mode = '2p'; ST.startMatch();
  const joy = { cool: 9, lastPath: 0.6 };
  step(0.7, { render: false });
  const server = G.server;
  ST.emitSwing(server, 0.6, now);
  while (ST.T() < G.toss.t0 + 0.3) step(1 / 60, { render: false });
  ST.emitSwing(server, 0.6, now, null, null, joy);
  assert(G.serveStage === 'toss' && joy.cool === 0, '서브: 공이 꼭대기에 닿기 전에 팔을 들어 올리는 빠른 동작은 서브가 아님');
  while (ST.T() < G.toss.t0 + ST.TOSS.top + lat()) step(1 / 60, { render: false });
  joy.lastPath = -0.5;
  ST.emitSwing(server, 0.6, now, null, null, joy);
  assert(G.state === 'rally', '내려치는 스윙이 서브');
  let shot = null;
  for (let i = 0; i < 30 && !shot; i++) {
    const s = G.shot;
    if (G.state === 'rally' && s && s.reachable && !s.out && !s.resolved && s.hit.z <= 1.8 && ST.T() < s.hit.t + lat() - s.W - 0.1) shot = s;
    else { step(4, { render: false }); step(0.7, { render: false }); if (G.state === 'serve') serveBall(G.server); }
  }
  while (ST.T() < shot.hit.t + lat() - shot.W - 0.1) step(1 / 60, { render: false });
  joy.cool = 9;
  ST.emitSwing(shot.receiver, 0.6, now, 0.2, shot.side === 'fh' ? 'bh' : 'fh', joy);
  assert(!shot.miss && !shot.resolved && joy.cool === 0, '공 쪽과 반대로 도는 이른 스윙은 뒤로 빼는 동작: 곧이어 오는 진짜 스윙을 받음');
  ST.emitSwing(shot.receiver, 0.6, now, 0.2, shot.side, joy);
  assert(shot.miss === '빠름!', '공 쪽으로 도는 이른 스윙은 그대로 빠름!');
  ST.toMenu();
}

ST.toMenu(); ST.setDemoPaused(true); step(2);
const matchResumeT = ST.T(); ST.startMatch(); step(0.25);
assert(!G.demo && !G.paused && Math.abs(ST.T() - matchResumeT - 0.25) < 1e-8, '정지된 데모에서 바로 경기 시작 시 정지가 자동 해제됨');
assert(!ST.setDemoPaused(true), '실제 경기 중에는 데모 정지를 적용하지 않음');

// 8) 공 물리: 착지 정확도 · 네트 통과 · 공기저항 · 스핀별 궤적과 바운드
{
  const C = ST.C, from = { x: 0.3, y: -0.9, z: 1.0 }, to = { x: -1.5, y: C.net + 0.75 * C.net };
  const shots = { top: ST.planShot(from, to, 1.05, 0.8), flat: ST.planShot(from, to, 1.05, 0.15), slice: ST.planShot(from, to, 1.05, -0.8) };
  const info = s => {
    const P = s.path, z = i => P[3 * i + 2], dt = 1 / 240, i1 = Math.ceil(s.T1 / dt), i2 = s.bounces[1] ? Math.floor(s.bounces[1].t / dt) : s.n;
    let netZ = 0, apex1 = 0, apex2 = 0;
    for (let i = 1; i < i1; i++) { apex1 = Math.max(apex1, z(i)); if ((P[3 * i - 2] - C.net) * (P[3 * i + 1] - C.net) <= 0) netZ = z(i); }
    for (let i = i1; i < i2; i++) apex2 = Math.max(apex2, z(i));
    const hv = i => Math.hypot(P[3 * i + 3] - P[3 * i], P[3 * i + 4] - P[3 * i + 1]) / dt;
    return { netZ, apex1, apex2, v0: hv(0), vLand: hv(i1 - 2), vOut: hv(i1 + 1) };
  };
  const I = {}; for (const k in shots) I[k] = info(shots[k]);
  for (const k in shots) console.log(`   ${k.padEnd(5)} ${shots[k].speed.toFixed(0)}km/h · 네트 위 ${(I[k].netZ - C.netH).toFixed(2)}m · 최고 ${I[k].apex1.toFixed(2)}m · 바운드 후 최고 ${I[k].apex2.toFixed(2)}m · 수평 ${(I[k].v0 * 3.6).toFixed(0)}→${(I[k].vLand * 3.6).toFixed(0)}→${(I[k].vOut * 3.6).toFixed(0)}km/h`);
  assert(Object.values(shots).every(s => Math.hypot(s.xb - to.x, s.yb - to.y) < 0.05), '공이 노린 자리에 떨어짐 (스핀과 공기저항을 넣어도 조준 정확)');
  assert(Object.values(I).every(o => o.netZ > C.netH + 0.2), '모든 스핀에서 네트를 넘음');
  assert(Object.values(I).every(o => o.vLand < o.v0 * 0.85), '공기저항으로 날아가며 느려짐');
  assert(I.top.apex1 > I.flat.apex1 && I.flat.apex1 > I.slice.apex1, '탑스핀은 높게 떠서 뚝 떨어지고, 슬라이스는 낮게 깔림');
  assert(I.top.apex2 > I.flat.apex2 && I.flat.apex2 > I.slice.apex2, '바운드 뒤 탑스핀은 높게 튀고(킥) 슬라이스는 낮게 미끄러짐');
  assert(I.top.vOut > I.flat.vOut, '탑스핀은 바운드 뒤에도 속도가 덜 줄어듦');
  assert(Object.values(shots).every(s => s.speed > 60 && s.speed < 200), '친 순간 속도가 실제 테니스 범위 (60~200km/h)');
}

// 9) 조이콘 휘두른 방향 → 스핀. 어깨를 중심으로 기울어진 평면에서 라켓을 휘두를 때 조이콘이 보낼 IMU 리포트를 만들어 넣음
//    (포핸드·백핸드 × 조이콘을 어느 쪽으로 쥐었나 × 손목 돌림, 가속도 ±8g · 자이로 ±2000도/초에서 잘림)
function swingReports({ beta, side, head, roll, peakDps = 1400 }) {
  const R = Math.PI / 180, V = (x, y, z) => ({ x, y, z });
  const add = (a, b) => V(a.x + b.x, a.y + b.y, a.z + b.z), mul = (a, k) => V(a.x * k, a.y * k, a.z * k);
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z, cross = (a, b) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  const rot = (v, k, a) => add(add(mul(v, Math.cos(a)), mul(cross(k, v), Math.sin(a))), mul(k, dot(k, v) * (1 - Math.cos(a))));
  const n = mul(V(0, -Math.sin(beta * R), Math.cos(beta * R)), side), e = V(side, 0, 0);   // 회전축 · 타점에서 팔 방향 (x 오른쪽, y 앞, z 위)
  const X0 = mul(e, head), Z0 = add(mul(n, Math.cos(roll * R)), mul(cross(X0, n), Math.sin(roll * R))), Y0 = cross(Z0, X0);
  const phi0 = -100 * R, span = 170 * R, D = 2 * span / (peakDps * R), out = [];
  const sample = (phi, w, wd) => {
    const X = rot(X0, n, phi), Y = rot(Y0, n, phi), Z = rot(Z0, n, phi), r = mul(rot(e, n, phi), 0.6), Om = mul(n, w);
    const f = add(mul(add(cross(mul(n, wd), r), cross(Om, cross(Om, r))), 1 / 9.8), V(0, 0, 1));   // 가속도계 = 운동 가속도 + 중력 반대
    out.push([dot(f, X), dot(f, Y), dot(f, Z), dot(Om, X) / R, dot(Om, Y) / R, dot(Om, Z) / R]);
  };
  for (let t = 0; t < 0.6; t += 0.005) sample(phi0, 0, 0);
  for (let t = 0; t < D; t += 0.005) { const u = t / D, c = 2 * Math.PI * u; sample(phi0 + span * (u - Math.sin(c) / (2 * Math.PI)), span / D * (1 - Math.cos(c)), span / D / D * 2 * Math.PI * Math.sin(c)); }
  for (let t = 0; t < 0.4; t += 0.005) sample(phi0 + span, 0, 0);
  const i16 = v => Math.max(-32768, Math.min(32767, Math.round(v))), reps = [];
  for (let i = 0; i + 3 <= out.length; i += 3) {
    const dv = new DataView(new ArrayBuffer(48)); dv.setUint8(1, 0x80);
    for (let k = 0; k < 3; k++) { const s = out[i + k], o = 12 + k * 12; for (let a = 0; a < 6; a++) dv.setInt16(o + 2 * a, i16(s[a] / (a < 3 ? 0.000244 : 0.061)), true); }
    reps.push(dv);
  }
  return reps;
}
{
  G.paused = true;   // 판정만 보고 경기에는 안 넘김
  const cases = { top: [30, s => s >= 0.6], flat: [0, s => ST.spinLabel(s) === '플랫'], slice: [-25, s => s <= -0.5] };
  const bad = [], badSide = [];
  let motionOk = true;
  for (const side of [1, -1]) for (const head of [1, -1]) for (const roll of [0, 140]) for (const k in cases) {
    const j = { player: 0, gyro: 0, armed: true, swinging: false, swingStart: 0, peak: 0, peakT: 0, cool: 0, prevBtn: 0, simple: 0, lastReport: 0, lastPow: 0, lastSwingT: -9, ok: true, device: {} };
    for (const dv of swingReports({ beta: cases[k][0], side, head, roll })) { now += 0.015; ST.joycon.report(j, { reportId: 0x30, data: dv }); }
    const label = `${k} ${side > 0 ? '포핸드' : '백핸드'} 머리${head > 0 ? '+' : '-'}X 롤${roll}`;
    if (j.lastSpin == null || !cases[k][1](j.lastSpin)) bad.push(`${label}: ${j.lastSpin}`);
    if (j.lastSide !== (side > 0 ? 'fh' : 'bh')) badSide.push(`${label}: ${j.lastSide}`);
    if (!j.motion || j.motion.active || j.motion.angle < 120) motionOk = false;   // 실제로는 170° 휘두름 (420도/초 밑은 빼고 셈)
  }
  G.paused = false;
  assert(bad.length === 0, '조이콘 올려 치기 → 탑스핀, 수평 → 플랫, 깎아 치기 → 슬라이스 (포핸드·백핸드, 쥔 방향·손목 돌림 상관없이 24가지)' + (bad.length ? ' — ' + bad.join(', ') : ''));
  assert(badSide.length === 0, '조이콘 포핸드·백핸드를 휘두른 방향으로 구분 (24가지)' + (badSide.length ? ' — ' + badSide.join(', ') : ''));
  assert(motionOk, '휘두른 각도를 팔로스루 끝까지 따라가고, 멈추면 끝남');
}

// 11) 포핸드·백핸드 자리 잡기 · 조이콘 스윙대로 화면 스윙 · 반대쪽으로 치면 약하게
{
  const RS = [1, -1], seen = { fh: 0, bh: 0 };
  let placedOk = true;
  // 3D 도형 UUID 생성이 난수를 쓰므로 앞선 모델 생성 수와 독립된 데모 시나리오로 확인한다.
  randomSeed = 0x12345678;
  ST.toMenu(); step(0.1, { render: false });
  for (let i = 0, last = null; i < 120 * 60; i++) {
    now += 1 / 60; ST.update();
    const s = G.shot;
    if (s && s !== last && s.kind !== 'serve' && s.hit.z <= 1.8) {
      last = s; seen[s.side]++;
      if (((s.hit.x - s.stand.x) * RS[s.receiver] > 0) !== (s.side === 'fh')) placedOk = false;   // 포핸드면 공이 라켓 쪽에
    }
  }
  assert(placedOk && seen.fh > 10 && seen.bh > 10, `공이 오는 쪽에 따라 포핸드·백핸드로 자리 잡음 (2분 데모: 포핸드 ${seen.fh} · 백핸드 ${seen.bh})`);

  // 2인 경기에서 P2가 조이콘으로 받기: 공이 오는 쪽대로 휘두름 → 휘두르기 시작하자마자 화면 스윙 시작, 타점에서 맞음
  const j = { player: 1, gyro: 0, armed: true, swinging: false, swingStart: 0, peak: 0, peakT: 0, cool: 0, prevBtn: 0, simple: 0, lastReport: 0, lastPow: 0, lastSwingT: -9, ok: true, device: {} };
  const p2 = ST.players[1];
  const receive = (wrongSide, want) => {
    for (let tries = 0; tries < 30; tries++) {
      if (G.state !== 'serve') step(3, { render: false });
      step(0.6, { render: false });
      serveBall(G.server);
      const s = G.shot;
      if (!s || s.receiver !== 1 || !s.reachable || s.hit.z > 1.8 || (want && s.side !== want)) { step(4, { render: false }); continue; }
      const side = (s.side === 'fh') !== wrongSide ? 1 : -1;   // 오른손 기준 포핸드 = 위에서 볼 때 반시계
      const reps = swingReports({ beta: 15, side, head: 1, roll: 0 });
      // 리포트를 넣기 시작해서 가장 빠른 순간(타점)까지 약 0.72초 → 그때가 이상적인 타이밍이 되게 시작
      while (ST.T() < s.hit.t + lat() - 0.72) { now += 1 / 60; ST.update(); }
      let liveBeforeHit = false, animAtHit = '';
      for (const dv of reps) {
        now += 0.015; ST.joycon.report(j, { reportId: 0x30, data: dv }); ST.update(); ST.render();
        if (G.shot === s && !s.resolved && p2.swingLive && ST.T() - p2.swingT < 0.2) liveBeforeHit = true;
        if (G.shot !== s && !animAtHit) animAtHit = p2.anim;
      }
      return { s, ns: G.shot !== s ? G.shot : null, liveBeforeHit, animAtHit, flash: p2.flash };
    }
    return null;
  };
  ST.toMenu(); ST.settings.mode = '2p'; ST.startMatch();
  for (const want of ['fh', 'bh']) {
    const r = receive(false, want);
    const name = want === 'fh' ? '포핸드' : '백핸드';
    assert(r && r.ns && r.ns.hitter === 1, `조이콘 ${name} 스윙(가짜 IMU)으로 P2가 받아 넘김`);
    assert(r && r.liveBeforeHit, `${name}: 휘두르기 시작하자마자 화면 속 스윙이 움직임 (판정 전에)`);
    assert(r && r.animAtHit === (want === 'bh' ? 'backhand' : 'drive') && r.flash !== '반대쪽!', `${name}: 휘두른 쪽대로 화면 스윙 (${r ? r.animAtHit : '-'})`);
    step(4, { render: false });
  }
  const ok = receive(false);
  step(4, { render: false });
  const bad = receive(true);
  assert(bad && bad.ns && bad.flash === '반대쪽!' && bad.ns.speed < ok.ns.speed, `반대쪽으로 휘두르면 맞긴 하지만 약하게 (${bad && bad.ns ? Math.round(bad.ns.speed) : '-'} < ${ok && ok.ns ? Math.round(ok.ns.speed) : '-'}km/h)`);
  ST.settings.lefty[1] = true;
  assert(ST.handSide(1, 'fh') === 'bh' && ST.handSide(0, 'fh') === 'fh', '왼손잡이 설정이면 그 선수만 포핸드·백핸드를 반대로 봄');
  ST.settings.lefty[1] = false;
}

// 10) 키보드 쉼표(P2) = 슬라이스로 받아 침
{
  ST.toMenu(); ST.settings.mode = '2p'; ST.startMatch();
  let got = null;
  for (let tries = 0; tries < 6 && !got; tries++) {
    step(0.6, { render: false });
    serveBall(G.server);
    const s = G.shot;
    if (!s || s.receiver !== 1 || !s.reachable) { step(4, { render: false }); continue; }
    while (ST.T() < s.hit.t + lat()) step(1 / 60, { render: false });
    for (const fn of windowEvents.keydown || []) fn({ code: 'Comma', preventDefault: noop });
    if (G.shot !== s) got = G.shot;
    step(4, { render: false });
  }
  assert(got && got.hitter === 1 && got.spin < -0.5 && got.kind === 'drive', `키보드 쉼표로 슬라이스 리턴 (스핀 ${got ? got.spin : '-'})`);
}

// 12) 서브 토스·폴트, 네트·롱 실수, 심판 콜, 포핸드·백핸드 판정 끄기
{
  ST.toMenu(); ST.settings.mode = '2p'; ST.startMatch(); step(0.6, { render: false });
  // 토스만 하고 안 치면 공이 떨어지고 다시 토스 (폴트 아님)
  ST.emitSwing(0, 0.6, now);
  assert(G.serveStage === 'toss', '서브: 휘두르면 토스부터');
  step(1.7, { render: false });
  assert(G.state === 'serve' && G.serveStage === 'ready' && G.faults === 0, '토스한 공을 안 치면 떨어지고 다시 토스 (폴트 아님)');
  // 많이 늦게(떨어지는 공) 치면 네트 폴트 → 두 번째 서브도 늦으면 더블 폴트
  const before = G.points.slice();
  serveBall(0, 0.33);
  step(1.2, { render: false });
  assert(G.state === 'fault' && G.faults === 1 && G.msg && G.msg.text === '네트 폴트!', `늦게 친 서브는 네트 폴트 (${G.msg && G.msg.text})`);
  step(1.6, { render: false });
  assert(G.state === 'serve' && G.faults === 1 && G.points.join() === before.join(), '폴트 뒤 점수 그대로 두 번째 서브');
  step(0.6, { render: false });
  serveBall(0, 0.33);
  step(1.2, { render: false });
  const lastLog = G.log[G.log.length - 1];
  assert(lastLog && lastLog.text === '더블 폴트!' && G.points[1] === before[1] + 1, '두 번째도 폴트면 더블 폴트로 상대 점수');
  // 꼭대기에서 치면 서비스 박스 안으로
  step(2, { render: false }); step(0.6, { render: false });
  let inCount = 0;
  for (let k = 0; k < 6; k++) {
    if (G.state !== 'serve') step(4, { render: false });
    step(0.6, { render: false });
    if (G.server !== 0) { ST.startServe(); step(0.6, { render: false }); }
    serveBall(G.server, 0, 0.6);
    if (G.shot && G.shot.kind === 'serve' && !G.shot.out && G.shot.netT == null) inCount++;
    step(4, { render: false });
  }
  assert(inCount === 6, `꼭대기에서 친 서브는 다 들어감 (${inCount}/6)`);

  // 네트에 걸리는 공: 친 사람 쪽으로 떨어짐
  const C = ST.C, low = ST.planShot({ x: 0, y: 2, z: 0.6 }, { x: 0, y: C.net + 0.7 }, 0.45, 0.2, true);
  const endY = low.path[3 * low.n + 1];
  assert(low.netT != null && endY < C.net, `낮게 친 공은 네트에 걸려 친 사람 쪽에 떨어짐 (${low.netT != null ? low.netT.toFixed(2) + '초' : '-'})`);

  // 심판 콜: 서버 점수부터
  const keep = { server: G.server, points: G.points.slice() };
  const call = (sv, pts) => { G.server = sv; G.points = pts; return ST.scoreCall(); };
  assert(call(0, [1, 0]) === '피프틴 러브' && call(0, [2, 2]) === '서티 올' && call(1, [0, 2]) === '서티 러브' && call(0, [3, 3]) === '듀스'
    && call(0, [3, 4]) === `어드밴티지 ${ST.CHARS[ST.settings.chars[1]].name}`, '점수 부르기: 피프틴 러브 · 서티 올 · 듀스 · 어드밴티지');
  G.server = keep.server; G.points = keep.points;
}
{
  // 포핸드·백핸드 판정을 끄면 반대쪽으로 휘둘러도 제대로 맞음
  ST.settings.sideCheck = false;
  ST.toMenu(); ST.settings.mode = '2p'; ST.startMatch();
  const j = { player: 1, gyro: 0, armed: true, swinging: false, swingStart: 0, peak: 0, peakT: 0, cool: 0, prevBtn: 0, simple: 0, lastReport: 0, lastPow: 0, lastSwingT: -9, ok: true, device: {} };
  let got = null;
  for (let tries = 0; tries < 30 && !got; tries++) {
    if (G.state !== 'serve') step(3, { render: false });
    step(0.6, { render: false });
    if (G.server !== 0) { step(4, { render: false }); continue; }
    serveBall(0);
    const s = G.shot;
    if (!s || s.receiver !== 1 || !s.reachable || s.hit.z > 1.8) { step(4, { render: false }); continue; }
    const reps = swingReports({ beta: 15, side: s.side === 'fh' ? -1 : 1, head: 1, roll: 0 });   // 일부러 반대쪽
    while (ST.T() < s.hit.t + lat() - 0.72) { now += 1 / 60; ST.update(); }
    for (const dv of reps) { now += 0.015; ST.joycon.report(j, { reportId: 0x30, data: dv }); ST.update(); }
    if (G.shot !== s) got = { ns: G.shot, flash: ST.players[1].flash };
  }
  assert(got && got.ns.hitter === 1 && got.flash !== '반대쪽!', '포핸드·백핸드 판정을 끄면 반대쪽으로 휘둘러도 제대로 맞음');
  ST.settings.sideCheck = true;
}

// 13) 소리: 화면에 따라 음악·관중 소리 바꾸기, 음악 악보 전체 예약, 볼륨, 심판 목소리
{
  const AU = sandbox.Nolja.audio;
  assert(!!AU.ctx && audioLog.starts > 100, `경기하면서 효과음이 실제로 만들어짐 (소리 ${audioLog.starts}개)`);
  ST.toMenu(); step(0.1, { render: false });
  assert(!!AU.mus && !AU.amb, '메뉴에선 배경 음악 (관중 소리 없음)');
  for (let i = 0; i < 160; i++) { now += 0.05; AU.pump(); }   // 8마디 반복을 두 바퀴 넘게 예약
  ST.settings.mode = '2p'; ST.startMatch(); step(0.1, { render: false });
  assert(!AU.mus && !!AU.amb, '경기 중엔 음악 없이 관중 웅성거림');
  for (const fn of windowEvents.keydown || []) fn({ code: 'Escape', preventDefault: noop });
  step(0.1, { render: false });
  assert(G.paused && !AU.amb, '일시정지하면 관중 소리도 멈춤');
  for (const fn of windowEvents.keydown || []) fn({ code: 'Escape', preventDefault: noop });
  step(0.1, { render: false });
  assert(!G.paused && !!AU.amb, '다시 하면 관중 소리 다시');
  AU.setVolume('music', 0.3);
  assert(AU.vol.music === 0.3 && AU.bus.music.gain.value !== undefined, '음악 볼륨 조절');
  for (const k of ['applause', 'ooh', 'groan', 'net', 'toss', 'squeak']) AU[k](0.7);
  AU.hit(1, { spin: 0.9, perfect: true, kind: 'smash' }); AU.hit(0.4, { spin: -0.8, wrong: true }); AU.jingle(true); AU.cheer(2);
  assert(audioLog.bad.length === 0, '모든 소리의 값·시간이 정상 (NaN·음수 시간 없음)' + (audioLog.bad[0] ? ' — ' + audioLog.bad.slice(0, 3).join(', ') : ''));
  const said = spoken.join(' / ');
  assert(/(피프틴|서티|포티|러브|올|듀스|어드밴티지|게임)/.test(said), `심판이 점수를 불러줌 ("${spoken.slice(-2).join('", "')}")`);
}

// 14) 센 탑스핀이 튀고 뒤 펜스에서 돌아와 네트를 지나가도 '네트 실수'가 아님 (예전엔 받을 수 없는 공이 됨)
{
  const C = ST.C;
  let late = 0;
  for (let k = 0; k < 40; k++) {
    const s = ST.planShot({ x: (k % 5 - 2) * 0.6, y: -0.9, z: 1 }, { x: (k % 7 - 3) * 0.6, y: 21.4 + (k % 5) * 0.5 }, 0.5 + (k % 3) * 0.06, 0.85 + (k % 2) * 0.15);
    if (s.netT != null) late++;
  }
  assert(late === 0, `센 탑스핀 40개 모두 바운드 뒤 네트로 잡히지 않음 (${late}개)`);
}

// 15) 타이밍 보정이 커도 판정 창 끝 스윙이 받아지고, 받아친 공은 맞힌 자리에서 출발
{
  ST.toMenu(); ST.settings.mode = '2p'; ST.startMatch();
  const keepLat = ST.settings.latencyMs; ST.settings.latencyMs = 150;
  let res = null;
  for (let tries = 0; tries < 15 && !res; tries++) {
    if (G.state !== 'serve') step(3, { render: false });
    step(0.6, { render: false });
    if (G.server !== 0) { step(4, { render: false }); continue; }
    serveBall(0);
    const s = G.shot;
    if (!s || s.receiver !== 1 || !s.reachable || s.hit.z > 1.8) { step(4, { render: false }); continue; }
    const late = 0.9 * s.W;
    while (G.state === 'rally' && ST.T() < s.hit.t + lat() + late) { now += 1 / 60; ST.update(); }
    ST.emitSwing(1, 0.6, now);
    if (G.shot !== s && G.shot) { const c = ST.ballPos(s, ST.T() - lat()), P = G.shot.path; res = { d: Math.hypot(P[0] - c.x, P[1] - c.y) }; }
    else res = { lost: G.state };
  }
  ST.settings.latencyMs = keepLat;
  assert(res && res.d != null && res.d < 0.05, `타이밍 보정 150ms에서도 판정 창 끝(0.9W) 스윙을 받아치고, 맞힌 자리에서 다시 날아감 (${res && res.d != null ? res.d.toFixed(3) + 'm' : JSON.stringify(res)})`);
}

// 15-2) 느린 기기: 장면이 뜸하면 공이 그만큼 늦게 보임 → 보이는 대로 맞춰 누른 것이 '늦음'이 되지 않게 판정도 같이 늦춤
{
  const F = ST.gfx, keepFps = F.dispFps, at = fps => { F.dispFps = fps; return Math.round((ST.lag() - lat()) * 1000); };
  assert([0, 144, 60, 30, 15, 4].map(at).join() === '0,0,0,25,75,150', `60장면보다 뜸할 때만, 한 장면 반만큼 더 (${[60, 30, 15, 4].map(f => f + '장면 +' + at(f) + 'ms').join(' · ')})`);
  // 1초에 15장면: 화면에 보이는 공에 딱 맞춰 누름 = 진짜로는 0.075초 늦게
  const tryAt = fps => {
    ST.toMenu(); ST.settings.mode = '2p'; ST.startMatch(); F.dispFps = fps;
    for (let tries = 0; tries < 20; tries++) {
      if (G.state !== 'serve') step(3, { render: false });
      step(0.6, { render: false }); if (G.server !== 0) { step(4, { render: false }); continue; }
      F.dispFps = 60; serveBall(0); F.dispFps = fps;
      const s = G.shot; if (!s || s.receiver !== 1 || !s.reachable || s.hit.z > 1.8) { step(4, { render: false }); continue; }
      while (G.state === 'rally' && ST.T() < s.hit.t + lat() + 0.075) { now += 1 / 240; ST.update(); }
      const nice = G.nice[1]; ST.emitSwing(1, 0.6, now); return G.shot !== s ? (G.nice[1] > nice ? '나이스' : '맞음') : '못 맞힘';
    }
    return '공 없음';
  };
  const slow = tryAt(15), fast = tryAt(60);
  assert(slow === '나이스' && fast !== '나이스', `15장면에서 보이는 대로 치면 나이스 (${slow}), 60장면에서 그만큼 늦으면 그냥 늦은 것 (${fast})`);
  F.dispFps = keepFps;
}

// 17) 조이콘 자세 (닌텐도 위처럼): P1 조이콘이 가리키는 쪽으로 화면 속 라켓·팔이 그대로 가고, 빠르게 휘두르면 궤적이 남음
{
  const SIM = require('./joysim.js'), R = Math.PI / 180, J = ST.joycon;
  const sm = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
  const jc = { ok: true, name: '조이콘 (R)', kind: 'R', player: 0, gyro: 0, armed: true, swinging: false, swingStart: 0, peak: 0, peakT: 0, cool: 0, prevBtn: 0, simple: 0,
    lastReport: 0, lastPow: 0, lastSwingT: -9, device: { opened: false } };
  let yaw = 0, pitch = 10;   // 지금 가리키는 쪽 (왼쪽 +, 위 +). 몸짓마다 여기서 이어서 움직임
  const toward = (y1, p1, dur) => { const y0 = yaw, p0 = pitch; yaw = y1; pitch = p1;
    return t => { const u = sm(t / dur), y = (y0 + (y1 - y0) * u) * R, p = (p0 + (p1 - p0) * u) * R, top = [Math.cos(p) * Math.cos(y), Math.cos(p) * Math.sin(y), Math.sin(p)];
      return { top, face: [-Math.sin(p) * Math.cos(y), -Math.sin(p) * Math.sin(y), Math.cos(p)], p: [0.6 * top[0], 0.6 * top[1], 1.4 + 0.6 * top[2]] }; }; };
  const drive = (motion, dur, each) => {
    const reps = SIM.reports(motion, dur, { kind: 'R' });
    let ri = 0, tRep = 0.015, tFrame = 1 / 60, t = 0;
    while (t < dur - 1e-9) {
      if (tRep <= tFrame) { now += tRep - t; t = tRep; if (ri < reps.length) J.report(jc, { reportId: 0x30, data: reps[ri++] }); tRep += 0.015; }
      else { now += tFrame - t; t = tFrame; ST.update(); ST.render(); if (each) each(); tFrame += 1 / 60; }
    }
  };
  ST.toMenu(); ST.settings.mode = '2p'; J.single = false; ST.startMatch();
  J.list.push(jc);
  const p1 = ST.players[0], live = () => p1.live && p1.live.root;
  drive(toward(0, 10, 0.3), 1.2);
  assert(live() && live().r.z < -0.9, `조이콘을 앞으로 들면 라켓도 앞으로 (몸 기준 ${live() ? live().r.z.toFixed(2) : '-'})`);
  drive(toward(-90, 10, 0.25), 0.5);
  const pl = G3.players[0], wp = pl.prop.getWorldPosition(new sandbox.THREE.Vector3());
  assert(live() && live().r.x > 0.85 && wp.x > p1.x + 0.3, `오른쪽으로 돌리면 라켓이 몸 오른쪽으로 (몸 기준 ${live() ? live().r.x.toFixed(2) : '-'} · 3D 라켓 x ${(wp.x - p1.x).toFixed(2)}m)`);
  drive(toward(0, 10, 0.25), 0.6); drive(toward(0, 70, 0.3), 0.6);
  assert(live() && live().r.y > 0.8 && ST.armPose(p1, ST.T(), {}) === p1.live.pose, `위로 들면 라켓도 위로 (${live() ? live().r.y.toFixed(2) : '-'}), 화면 자세는 조이콘 자세 그대로`);
  drive(toward(-130, 0, 0.4), 0.6);
  let trail = false;
  drive(toward(70, 15, 0.22), 0.5, () => { if (pl.swoosh.visible && pl.swoosh.material.opacity > 0.1) trail = true; });
  assert(trail, '빠르게 휘두르면 라켓 끝 궤적이 남음');
  ST.settings.lefty[0] = true;
  drive(toward(-90, 10, 0.4), 0.6);
  const lw = pl.prop.localToWorld(new sandbox.THREE.Vector3(0, 0.55, 0));   // 라켓 머리 (왼손은 몸을 가로질러 뻗어서 손은 몸 가운데쯤)
  assert(live() && live().r.x < -0.85 && lw.x > p1.x + 0.3 && pl.root.scale.x < 0, `왼손잡이도 오른쪽으로 돌리면 화면 속 라켓도 오른쪽으로 (캐릭터가 왼손에 쥐고, 몸 기준으로는 백핸드 쪽 · 3D 라켓 x ${(lw.x - p1.x).toFixed(2)}m)`);
  ST.settings.lefty[0] = false;
  ST.applyQuality('2d'); drive(toward(0, 10, 0.4), 0.5); ST.applyQuality('mid'); ST.render();
  assert(draw.nan === 0 && !ST.players[1].live, '2D 그래픽에서도 조이콘 라켓을 그림 · 조이콘 없는 P2는 원래 스윙 그대로');
  {   // 둘(L·R)을 연결해 두고 나중에 이은 쪽으로 쳐도, 처음 휘두른 뒤부터 바로 그 손을 따라감 (예전엔 휘두르는 도중의 방향을 앞으로 알아 10초쯤 옆으로 돌아가 있었음)
    const idle = { ...jc, name: '조이콘 (L)', kind: 'L', q: null, arm: undefined, tnYaw: undefined, motion: null }, still = SIM.reports(() => ({ top: [0.6, 0.8, 0], face: [0, 0, 1], p: [0, 0, 0] }), 0.015, { kind: 'L' })[0];
    J.list.unshift(idle); p1.motionJc = null;
    const both = () => J.report(idle, { reportId: 0x30, data: still }), off = [];
    drive(toward(0, 20, 0.3), 1.5, both);
    const was = p1.live.jc === idle;
    for (let i = 0; i < 3; i++) {
      drive(toward(-100, 5, 0.35), 0.45, both); drive(toward(60, 30, 0.22), 0.4, both); drive(toward(0, 20, 0.5), 1.3, both);
      off.push(Math.abs(Math.atan2(live().r.x, -live().r.z)) / R);
    }
    assert(was && p1.live.jc === jc && off.every(d => d < 12), `조이콘 둘 중 나중에 이은 것으로 쳐도 라켓이 옆으로 안 돌아가 있음 (앞을 가리킬 때 어긋난 각도 ${off.map(d => d.toFixed(0) + '°').join(' ')})`);
    J.list.splice(J.list.indexOf(idle), 1); p1.motionJc = null;
  }
  {   // 진짜 라켓처럼 세워 쥐고(팔뚝과 45~90°) 여러 번 휘둘러도 라켓은 조이콘이 가리키는 쪽 (예전엔 두어 번 치고 나면 팔뚝 쪽으로 넘어가 버렸음)
    const err = [45, 60, 90].map(up => {
      Object.assign(jc, { q: null, arm: undefined, grip: undefined, tnYaw: undefined, tnOk: undefined, tnQuiet: 0 }); yaw = 0;
      const hold = (y1, dur, lay = 0) => { const y0 = yaw; yaw = y1;   // 팔뚝은 수평으로 돌고, 조이콘은 팔뚝에서 위로 up°만큼 (lay: 앞으로 더 눕힘)
        return t => { const u = sm(t / dur), y = (y0 + (y1 - y0) * u) * R, p = (up - lay * Math.sin(Math.PI * u)) * R, c = Math.cos(y), s = Math.sin(y);
          return { top: [Math.cos(p) * c, Math.cos(p) * s, Math.sin(p)], face: [-Math.sin(p) * c, -Math.sin(p) * s, Math.cos(p)], p: [0.6 * c, 0.6 * s, 1.2] }; }; };
      let worst = 0;
      const look = () => { if (!live()) return; const T = J.toWorld(jc, { x: 1, y: 0, z: 0 }), r = live().r, c = Math.cos(jc.tnYaw), s = Math.sin(jc.tnYaw); worst = Math.max(worst, Math.acos(Math.max(-1, Math.min(1, r.x * (T.x * s - T.y * c) + r.y * T.z - r.z * (T.x * c + T.y * s)))) / R); };
      drive(hold(0, 0.3, 60), 0.6);
      for (let i = 0; i < 4; i++) { drive(hold(-100, 0.35, 20), 0.45, look); drive(hold(70, 0.22, 20), 0.4, look); drive(hold(0, 0.5, 20), 0.7, look); }
      drive(hold(0, 0.3), 1, look);   // 공을 기다리며 잠깐 가만히
      const A = J.armWorld(jc, {}); let d = Math.atan2(A.y, A.x) - jc.tnYaw; d -= Math.round(d / 2 / Math.PI) * 2 * Math.PI;   // 팔뚝이 앞을 볼 때 '앞'과 어긋난 각도
      return { worst, front: Math.abs(d) / R };
    });
    assert(err.every(e => e.worst < 5), `라켓처럼 세워 쥐고 여러 번 휘둘러도 화면 속 라켓은 조이콘이 가리키는 쪽 그대로 (어긋난 각도 ${err.map(e => e.worst.toFixed(0) + '°').join(' ')})`);
    assert(err.every(e => e.front < 15), `라켓을 곧게 세우고 있어도 어디가 앞인지 앎 (어긋난 각도 ${err.map(e => e.front.toFixed(0) + '°').join(' ')})`);
  }
  {   // 어떻게 뒤로 빼고 어떻게 쥐고 쳐도 진짜로 친 순간에 맞음. 예전엔 멈추지 않고 둥글게 돌려 치면 '늦음!', 급히 뺐다 치면 '반대쪽!', 서브·스매시로 라켓을 머리 뒤로 넘기면 너무 일찍 친 것이 됐음
    const S = ST.settings, keep = S.latencyMs, log = [], was = J.handlers.swing; S.latencyMs = 50; J.on('swing', (pi, pow, t, j) => { log.push(t - now + ST.T()); was(pi, pow, t, j); });   // 일시정지했던 만큼 뺀 시각
    const fresh = () => Object.assign(jc, { q: null, up: null, arm: undefined, grip: undefined, tnYaw: undefined, tnOk: undefined, tnQuiet: 0, tnDown: undefined, sw: null, motion: null, cool: 0, armed: true, swinging: false });
    const ball = (side, high) => { for (let k = 0; k < 60; k++) {   // P1에게 포핸드·백핸드 쪽 공, 또는 머리 위 공
      Object.assign(G, { state: 'rally', rally: 1, stateT: ST.T(), points: [0, 0], cpuSwing: null, serveStage: 'hit' }); p1.x = p1.tx = 0; p1.y = p1.ty = high ? 1 : -0.6;
      const q = G.shot = high ? ST.makeShot(1, { x: 0.2, y: 21, z: 1 }, { x: k % 5 * 0.2 - 0.4, y: 3 + k % 4 * 0.6 }, 1.7, 'lob', false, 0.1) : ST.makeShot(1, { x: 0, y: 22, z: 1 }, { x: (side === 'fh' ? 1 : -1) * (1.2 + k % 5 * 0.2), y: 4 + k % 6 * 0.4 }, 1.2, 'drive', false, 0.2);
      if (q.reachable && !q.out && q.netT == null && (high ? q.hit.z > 1.9 : q.side === side && q.hit.z < 1.7)) return q; } };
    let gone = 0;
    const play = (motion, dur, s) => {   // 그 공을 어떻게 받았나: 친 순간이 맞는 순간과 몇 초 차이인지 · 빠름 · 늦음 · 반대쪽 (gone: 공이 나간 때 중 가장 늦은 것)
      let out = ''; p1.flash = ''; log.length = 0;
      drive(motion, dur, () => { if (out) return; if (G.shot !== s && G.shot && G.shot.hitter === 0) { gone = Math.max(gone, ST.T() - s.hit.t); out = p1.flash === '반대쪽!' ? '반대쪽' : log[log.length - 1] - lat() - s.hit.t; G.state = 'x'; } else if (G.state === 'pointEnd') out = G.log[G.log.length - 1].text.replace('!', ''); });
      return out;
    };
    const ok = v => typeof v === 'number' && Math.abs(v) < 0.045, tell = l => { const bad = l.filter(v => !ok(v)); return `${l.length - bad.length}/${l.length}` + (bad.length ? ' ' + bad.map(v => (typeof v === 'number' ? v.toFixed(2) : v)).join(' ') : ''); };
    const WAYS = { '미리 뺐다가': { hold: 0.35 }, '급히 뺐다가': { v: 1200, past: 50, back: 70, backV: 800 }, '둥글게 돌려': { lift: 45 }, '머리 옆까지 들었다가': { lift: 85, backV: 600 }, '조금만 빼고': { back: 40, hold: 0.2 } };
    const hits = (opt, off = 0, flip = false) => { const l = []; for (const up of [0, 70]) for (const side of ['fh', 'bh']) { fresh(); drive(SIM.tennis(1, 99, { up }), 0.8); const s = ball(side), m = SIM.tennis((side === 'fh') === !flip ? 1 : -1, s.hit.t + lat() + off - ST.T(), { up, ...opt }); l.push(play(m, m.end, s)); } return l; };
    for (const [name, opt] of Object.entries(WAYS)) { const l = hits(opt); assert(l.every(ok), `${name} 쳐도 친 순간에 맞음 (리모컨처럼 · 라켓처럼 쥐고 포핸드 · 백핸드 ${tell(l)})`); }
    fresh(); drive(SIM.tennis(1, 99), 0.8); { const s = ball('fh'), m = SIM.tennis(1, s.hit.t + lat() - ST.T(), { lift: 45 }); p1.tries = 0; play(m, m.end, s); }
    assert(log.length > 1 && p1.tries === 1, `뒤로 뺐다가 이어서 친 것은 한 번 휘두른 것으로 셈 (조이콘이 알린 스윙 ${log.length}번 → ${p1.tries}번. '처음 몇 번' 안내가 일찍 사라지지 않게)`);
    const soft = [...hits({ v: 330, backV: 260, hold: 0.2 }), ...hits({ v: 400, backV: 300 })]; assert(soft.every(ok), `살살 휘둘러도 제때면 맞음 (${tell(soft)})`);
    const early = hits({ hold: 0.3 }, -0.35), late = hits({ backV: 700, back: 90 }, 0.24), wrong = [...hits({ hold: 0.3 }, 0, true), ...hits({ backV: 600, back: 80 }, 0, true)];
    assert(early.every(v => v === '빠름') && late.every(v => v === '늦음') && wrong.every(v => v === '반대쪽'), `틀린 이유를 바르게 알려 줌: 일찍 치면 '빠름!' · 뒤로 뺐다가 늦게 치면 '늦음!' · 반대쪽으로 치면 '반대쪽!' (${early.join(' ')} · ${late.join(' ')} · ${wrong.join(' ')})`);
    S.sideCheck = false; gone = 0; const any = hits({ hold: 0.3 }, 0, true); S.sideCheck = true; assert(any.every(ok) && gone < 0.16, `판정을 끄면 반대쪽으로 쳐도 제때 맞고 공도 바로 나감 (${tell(any)} · 늦어도 ${gone.toFixed(2)}초 뒤)`);
    const sways = help => { S.help = [help, false]; let lucky = 0; for (let i = 0; i < 12; i++) { fresh(); const w = 0.65 + i % 4 * 0.1, sway = t => { const a = 70 * R * Math.sin(2 * Math.PI * w * t + i * 1.7), c = Math.cos(a), n = Math.sin(a); return { top: [c, n, 0.2], face: [0, 0, 1], p: [0.5 * c, 0.5 * n, 1.3] }; };   // 가장 빠를 때 초당 290~420° (스윙으로 치는 건 482°부터)
      drive(sway, 0.8); const s = ball(i % 2 ? 'fh' : 'bh'), T0 = 0.8; if (typeof play(t => sway(t + T0), 2.2, s) === 'number') lucky++; } S.help = [false, false]; return lucky; };
    const idle12 = sways(false), kid12 = sways(true); assert(idle12 <= 3 && kid12 >= 10, `천천히 흔들고만 있으면 안 맞음 · 아이 도움을 켰으면 그래도 맞음 (12번 중 ${idle12}번 · ${kid12}번)`);
    // 서브: 휘둘러 토스 → 라켓을 뒤로 → 꼭대기에서 내려침. 스매시도 같은 몸짓
    const serves = [], smashes = [], TOP = ST.TOSS.top;
    for (const up of [0, 70]) for (const [back, v] of [[110, 800], [200, 1100], [120, 380]]) {
      fresh(); ST.toMenu(); ST.startMatch(); const o = { up, tilt: 15 }; drive(SIM.overhead([[0, 20]], o), 0.8);
      for (let k = 0; k < 2; k++) {
        Object.assign(G, { server: 0, points: [0, 0], faults: 0 }); ST.startServe(); drive(SIM.overhead([[0, 20], [0.3, -20], [0.5, -20], [0.7, 65]], o), 0.75); if (G.serveStage !== 'toss') { serves.push('토스 안 됨'); continue; }
        const t0 = G.toss.t0, tc = t0 + TOP + lat() - ST.T(), D = 1.5 * (back - 10) / v, t1 = Math.max(0.05, tc - D / 2); let at = null; log.length = 0;
        drive(SIM.overhead([[0, 65], [Math.max(0, t1 - 0.33), 65], [t1, back], [tc + D / 2, 10], [tc + D / 2 + 0.6, 20]], o), tc + D / 2 + 0.7, () => { if (at === null && G.serveStage === 'hit') at = log[log.length - 1] - lat() - t0 - TOP; }); serves.push(at === null ? '헛침' : at);
        const s = ball('fh', true), th = s.hit.t + lat() - ST.T(); smashes.push(play(SIM.overhead([[0, 20], [th - D / 2 - 0.33, 20], [th - D / 2, back], [th + D / 2, 10], [th + D / 2 + 0.6, 20]], o), th + D / 2 + 0.7, s));
      }
    }
    const toss = v => { fresh(); Object.assign(G, { server: 0, points: [0, 0], faults: 0 }); ST.startServe(); const t0 = ST.T(), d = 1.5 * 85 / v; let at = null; drive(SIM.overhead(Array.from({ length: 7 }, (_, i) => [[i * 1.2, 20], [i * 1.2 + 0.5, 20], [i * 1.2 + 0.5 + d / 2, 62], [i * 1.2 + 0.5 + d, 20]]).flat(), { tilt: 15 }), 7.5, () => { if (at === null && G.serveStage === 'toss') at = ST.T() - t0; }); return at; };
    const firm = toss(900), mild = toss(400), still = toss(240); assert(firm < 1.2 && mild > 4 && mild < 6 && still === null, `토스: 휘두르면 바로 · 살살만 휘두르는 사람도 4초 지나면 던져짐 · 손만 움직이면 안 던짐 (${[firm, mild, still].map(v => v === null ? '안 던짐' : v.toFixed(1) + '초').join(' · ')})`);
    assert(serves.every(ok), `서브: 라켓을 머리 뒤로 넘겼다가 쳐도 · 짧게 쳐도 · 살살 쳐도 내려친 순간에 맞음 (${tell(serves)})`);
    assert(smashes.every(ok), `머리 위 공도 라켓을 넘겼다가 내려친 순간에 맞음 (${tell(smashes)})`);
    J.on('swing', was); S.latencyMs = keep; ST.toMenu(); ST.settings.mode = '2p'; ST.startMatch();
  }
  J.list.splice(J.list.indexOf(jc), 1); step(0.1);
  assert(!p1.live, '조이콘이 빠지면 원래 스윙 동작으로');
  ST.toMenu();
}

// 18) 두 번째 점검에서 찾은 것들: 글자가 공·캐릭터를 가리던 것, 같은 캐릭터일 때 이름, 첫 서브 번갈아, 손에 든 조이콘
{
  const frame = () => { draw.log = []; ST.render(); const l = draw.log; draw.log = null; return l; }, at = (l, re) => l.find(x => re.test(x.text));
  const keep = ST.settings.chars.slice();
  ST.toMenu(); ST.settings.mode = '2p'; ST.settings.chars = [0, 2]; ST.joycon.list.length = 0; ST.startMatch(); step(0.7);
  const h1 = at(frame(), /서브 · .*토스/);
  G.server = 1; ST.startServe(); step(0.7);
  const h2 = at(frame(), /서브 · .*토스/);
  ST.emitSwing(1, 0.6, now); step(0.35);
  const h3 = at(frame(), /제일 높을 때|지금!/);
  assert(h1 && h1.y < 200 && h2 && h2.y > 300 && h3 && h3.y > 300, `P2가 서브할 땐 안내 글이 발 아래에 (던진 공이 159~281 높이를 지나감 · 지금 ${h3 ? Math.round(h3.y) : '-'})`);
  // 공이 올 때 '← 포핸드' 안내가 공 떨어질 자리 옆에 (예전엔 P2의 공과 캐릭터를 덮음)
  const cue = [Infinity, Infinity]; let rallyAt = null, seen = 0;
  for (let n = 0; n < 24 && (seen < 160 || !rallyAt); n++) {
    if (G.state !== 'rally') { step(3, { render: false }); G.server = n % 2; ST.startServe(); step(0.6, { render: false }); serveBall(G.server); }
    for (let i = 0; i < 90 && G.state === 'rally'; i++) {
      const s = G.shot; now += 1 / 60; ST.update();
      const l = frame(), c = at(l, /^(← )?(포핸드|백핸드)( →)?$/), rl = at(l, /^랠리 \d/);
      if (rl) rallyAt = rl;
      if (c && s && s === G.shot && s.hit) { const who = at(l, new RegExp('^' + ST.CHARS[ST.settings.chars[s.receiver]].name + '$')); seen++; const tags = l.filter(x => x.text === ST.CHARS[ST.settings.chars[s.receiver]].name && x.y > 140 && x.y < 950); if (tags.length) cue[s.receiver] = Math.min(cue[s.receiver], Math.abs(c.x - tags[tags.length - 1].x)); }
      if (s && s === G.shot && s.reachable && ST.T() >= s.hit.t + lat()) ST.emitSwing(s.receiver, 0.6, now);
    }
  }
  assert(seen > 100 && cue[0] > 45 && cue[1] > 45, `포핸드·백핸드 안내가 캐릭터를 덮지 않고 옆에 (${seen}장면 · 캐릭터와의 가로 거리 P1 ${cue[0].toFixed(0)} P2 ${cue[1].toFixed(0)})`);
  assert(rallyAt && rallyAt.y < 80, `랠리 횟수는 점수판 안에 (P2의 '나이스!'를 가리지 않게, 높이 ${rallyAt ? Math.round(rallyAt.y) : '-'})`);
  // 둘이 같은 캐릭터: 누구 이야기인지 P1·P2로
  ST.settings.chars = [0, 0]; ST.toMenu(); ST.startMatch(); G.points = [3, 4]; step(0.6);
  const adv = at(frame(), /어드밴티지/);
  assert(adv && adv.text === '어드밴티지 P2' && ST.scoreCall() === '어드밴티지 P2', `둘 다 같은 캐릭터면 이름 대신 P1·P2 (${adv && adv.text})`);
  ST.settings.chars = [0, 2]; assert(ST.scoreCall() === `어드밴티지 ${ST.CHARS[2].name}`, '캐릭터가 다르면 이름 그대로');
  // 한 판 더: 첫 서브를 번갈아. 새로 시작하면 P1부터
  const first = []; ST.toMenu(); ST.startMatch(); first.push(G.server);
  for (let i = 0; i < 3; i++) { G.state = 'matchEnd'; els.btnAgain.onclick(); first.push(G.server); }
  ST.toMenu(); ST.startMatch(); first.push(G.server);
  assert(first.join() === '0,1,0,1,0', `한 판 더를 누르면 첫 서브가 번갈아 (${first.map(i => 'P' + (i + 1)).join(' ')})`);
  // 혼자 CPU와: 조이콘 둘이 저절로 붙어 있어도 손에 든 쪽을 따라감
  ST.toMenu(); ST.settings.mode = 'cpu'; ST.startMatch(); step(0.2);
  const card = at(frame(), /실력/); assert(card && !/CPU/.test(card.text), `CPU 카드 글이 공 속도와 겹치지 않게 짧음 (${card && card.text})`);
  const mk = name => ({ ok: true, q: [1, 0, 0, 0], player: 0, name, kind: 'R', stick: { x: 2048, y: 2048 }, hold: 0 }), table = mk('책상'), hand = mk('손');
  ST.joycon.list.push(table, hand); ST.players[0].motionJc = hand;
  assert(ST.liveJoy(ST.players[0]) === hand, '라켓은 책상에 놓인 조이콘 말고 방금 휘두른 조이콘을 따라감');
  ST.players[0].motionJc = null; assert(ST.liveJoy(ST.players[0]) === table, '아직 아무것도 안 휘둘렀으면 첫 조이콘');
  ST.joycon.list.length = 0; ST.settings.chars = keep; ST.settings.mode = '2p'; ST.toMenu();
}

// 19) CPU 쉬움은 아이가 이길 만하게: 박자가 흔들리는 아이처럼 휘두르는 가상 선수로 여러 판
{
  const S = ST.settings, keep = { ...S };
  let sd = 1; const R = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; }, N = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const widths = {};   // 받는 사람마다 판정 창 (가장 넓은 것)
  function match(level, seed) {
    sd = seed; randomSeed = seed * 31 + 7;   // 게임 쪽 난수도 판마다 고정 (앞에 시험을 더 넣어도 결과가 안 흔들리게)
    Object.assign(S, { mode: 'cpu', cpuLevel: level, gamesToWin: 1, latencyMs: 0, sideCheck: true }); ST.startMatch();
    let seen = null, plan = null, at = 0, stage = ''; const t0 = now;
    while (G.winner < 0 && now - t0 < 600) {
      now += 1 / 60; const t = ST.T(), s = G.shot;
      if (G.state === 'serve' && G.server === 0) {
        if (stage !== G.serveStage) { stage = G.serveStage; at = stage === 'toss' ? G.toss.t0 + ST.TOSS.top + 0.03 + N() * 0.16 : t + 0.7 + R() * 0.5; }
        if (t >= at) { ST.doSwing(0, 0.35 + R() * 0.55, t, null); at = t + 0.5; }
      } else stage = '';
      if (G.state === 'rally' && s && s !== seen) {
        seen = s; const k = level + (s.receiver ? 'C' : 'P'); widths[k] = Math.max(widths[k] || 0, s.W);
        plan = s.receiver || R() < 0.06 ? null : { at: s.hit.t + 0.03 + N() * 0.12, pow: 0.3 + R() * 0.6, spin: R() - 0.2, side: R() < 0.1 ? (s.side === 'bh' ? 'fh' : 'bh') : s.side };
        if (s.W > 0.231 && s.bounces.length > 1 && s.hit.t + s.W > s.t0 + s.bounces[1].t) widths.late = true;
      }
      if (plan && G.shot === seen && t >= plan.at) { ST.doSwing(0, plan.pow, t, plan.spin, plan.side); plan = null; }
      ST.update();
    }
    return G.winner === 0;
  }
  const wins = lv => { let n = 0; for (let i = 0; i < 10; i++) n += match(lv, 4000 + i * 77); return n; };
  const easy = wins(0), normal = wins(1);
  assert(easy >= 6 && normal <= 4 && easy - normal >= 3, `쉬움은 박자가 흔들리는 아이도 대부분 이김, 보통은 만만치 않음 (10판 중 쉬움 ${easy} · 보통 ${normal})`);
  assert(widths['0P'] > 0.24 && widths['0C'] <= 0.23 && widths['1P'] <= 0.23 && !widths.late, `쉬움에서만, 사람만 맞히는 박자가 넉넉함 · 공이 두 번 튀기 전까지만 (${['0P', '0C', '1P'].map(k => widths[k].toFixed(3)).join(' · ')})`);
  Object.assign(S, keep); ST.toMenu();
}

// 19-1) 늦게 치면 공을 따라가며 침: 이미 지나간 공을 멀리서 친 것처럼 보이지 않게
{
  const S = ST.settings, keep = { ...S }; Object.assign(S, { mode: '2p', latencyMs: 0 }); S.help = [false, false];
  const gap = late => {   // 맞는 순간 선수와 공 사이 거리
    const a = []; for (let i = 0; i < 30 && a.length < 10; i++) {
      ST.startMatch(); G.server = 0; ST.startServe(); step(0.6, { render: false }); ST.doSwing(0, 0.5, ST.T(), null); while (ST.T() < G.toss.t0 + ST.TOSS.top) step(1 / 60, { render: false }); ST.doSwing(0, 0.5, ST.T(), null);
      const s = G.shot; if (s.out || s.netT != null || !s.reachable || s.W < late + 0.02) continue;
      while (ST.T() < s.hit.t + late) step(1 / 60, { render: false }); const p = ST.players[1], at = [p.x, p.y]; ST.doSwing(1, 0.5, ST.T(), 0.3, s.side); if (G.shot !== s) a.push(Math.hypot(G.shot.path[0] - at[0], G.shot.path[1] - at[1]));
    } return a.reduce((x, y) => x + y, 0) / a.length; };
  const onTime = gap(0), late = gap(0.15);
  assert(onTime < 0.95 && late < 1.5, `제때 치면 공이 ${onTime.toFixed(2)}m 옆, 0.15초 늦으면 따라가서 ${late.toFixed(2)}m`);
  Object.assign(S, keep); ST.toMenu();
}

// 20) 아이 도움 (볼링의 범퍼처럼 사람마다): 켜고 끄는 법 · 켠 사람에게만 듣는지 · 어른과 해도 할 만한지
{
  const S = ST.settings, keep = { ...S, help: S.help.slice() }, JC = ST.joycon, on = () => S.help.map(v => (v ? '켬' : '끔')).join('·');
  const tap = code => { for (const f of windowEvents.keydown || []) f({ code, key: code, repeat: false, preventDefault: noop, target: null }); };
  assert(on() === '끔·끔', '아이 도움은 처음엔 꺼져 있음');
  S.mode = '2p'; ST.toMenu(); ST.openSelect();
  tap('KeyW'); const k1 = on(); tap('KeyI'); const k2 = on(); tap('KeyW'); tap('KeyI');
  assert(k1 === '켬·끔' && k2 === '켬·켬' && on() === '끔·끔', `키보드 W = P1, I = P2 (${k1} → ${k2} → ${on()})`);
  pads = [pad([])]; step(1 / 60, { render: false }); pads = [pad([4])]; step(1 / 60, { render: false }); pads = [pad([])]; step(1 / 60, { render: false }); ST.renderSelect();   // 패드를 깨우면 tennis-ui.js가 화면을 새로 그림
  const label = el('selu0').textContent + ' · ' + el('selu0').dataset.key; pads = [pad([2])]; step(1 / 20, { render: false }); const x = on(), pressed = el('selu0').textContent, aria = el('selu0').getAttribute('aria-pressed'); pads = [pad([])]; step(1 / 60, { render: false }); pads = [pad([3])]; step(1 / 20, { render: false }); pads = []; step(1 / 60, { render: false });
  assert(x === '켬·끔' && on() === '끔·끔' && /끔 · X$/.test(label) && /켬/.test(pressed) && aria === 'true' && !ST.sel[0].ready, `패드 X·Y = 켜고 끔 (볼링의 범퍼와 같은 버튼 · 단추 글 '${label}')`);
  const jc = { ok: true, player: 1, kind: 'R', stick: { x: 2048, y: 2048 }, accel: { x: 1, y: 0, z: 0 }, hold: 0 }, c1 = S.chars[1];
  const push = (sx, sy, n = 3) => { jc.stick = { x: 2048 + 1400 * sx, y: 2048 + 1400 * sy }; step(n / 60, { render: false }); }, seq = [];
  JC.list.push(jc); push(0, -1); assert(on() === '끔·끔', '메뉴에서 스틱을 밀던 채로 들어와도 저절로 켜지지 않음'); push(0, 0);
  push(0, 1); seq.push(on()); push(0, 0.5); push(0, 0.9); seq.push(on()); push(0, 0); push(0.7, 0.75); seq.push(on()); push(0, 0); push(0, -1); seq.push(on()); push(0, 0); JC.list.length = 0;
  assert(seq.join(' ') === '끔·켬 끔·켬 끔·켬 끔·끔' && S.chars[1] === (c1 + 1) % charCount, `조이콘 스틱 위·아래 = 켜고 끔 (밀고 있거나 흔들려도 한 번만, 비스듬히 밀면 캐릭터만 바뀜 · ${seq.join(' → ')})`);
  S.mode = 'cpu'; ST.toMenu(); ST.openSelect(); ST.toggleHelp(1); const cpuOff = on() === '끔·끔' && el('selu1').classList.contains('hidden'); ST.toggleHelp(0);
  assert(cpuOff && on() === '켬·끔', 'CPU는 도움을 못 받고, 혼자 할 때도 내 도움은 켤 수 있음'); ST.toggleHelp(0); S.mode = '2p';

  // 켠 사람에게 가는 공만 천천히 · 박자는 넉넉하게 · 반대쪽으로 휘둘러도 제대로 맞음 · 서브 박자가 어긋나도 들어감
  ST.toMenu(); S.latencyMs = 0; S.sideCheck = true;
  const rallyTo = (r, help, side) => {   // r에게 똑같은 공을 보내고, r이 받아치게 함
    S.help = help; ST.startMatch(); G.server = 1 - r; ST.startServe(); step(0.6, { render: false }); ST.doSwing(1 - r, 0.5, ST.T(), null); while (ST.T() < G.toss.t0 + ST.TOSS.top) step(1 / 60, { render: false }); ST.doSwing(1 - r, 0.5, ST.T(), null);
    const s = G.shot, out = { fly: s.hit.t - s.t0, W: s.W, ok: !s.out && s.netT == null }; if (!out.ok) return out;
    while (ST.T() < s.hit.t) step(1 / 60, { render: false }); ST.doSwing(r, 0.5, ST.T(), 0.5, side === 'other' ? (s.side === 'fh' ? 'bh' : 'fh') : s.side); out.flash = ST.players[r].flash; out.back = G.shot.hit.t - G.shot.t0; return out;
  };
  const many = (r, help, side) => { const a = []; for (let i = 0; i < 40 && a.length < 12; i++) { const o = rallyTo(r, help, side); if (o.ok) a.push(o); } const av = k => a.reduce((p, o) => p + o[k], 0) / a.length; return { fly: av('fly'), W: av('W'), back: av('back'), wrong: a.filter(o => o.flash === '반대쪽!').length }; };
  const plain = many(1, [false, false]), kid = many(1, [false, true]), other = many(1, [true, false]), wrongPlain = many(1, [false, false], 'other').wrong, wrongKid = many(1, [false, true], 'other').wrong;
  assert(kid.fly > plain.fly * 1.15 && kid.W > plain.W * 1.4 && Math.abs(other.fly / plain.fly - 1) < 0.1 && Math.abs(other.W / plain.W - 1) < 0.1, `켠 사람만 공이 천천히(${plain.fly.toFixed(2)} → ${kid.fly.toFixed(2)}초), 박자는 넉넉하게(±${plain.W.toFixed(2)} → ±${kid.W.toFixed(2)}초)`);
  assert(kid.back < plain.back * 1.1 && wrongPlain > 0 && wrongKid === 0, `도움을 켠 사람이 친 공은 상대에게 평소 빠르기 · 반대쪽으로 휘둘러도 제대로 맞음 (반대쪽 ${wrongPlain} → ${wrongKid}번)`);
  const faults = help => { let n = 0; for (let i = 0; i < 30; i++) { S.help = help; ST.startMatch(); step(0.6, { render: false }); ST.doSwing(0, 0.6, ST.T(), null); while (ST.T() < G.toss.t0 + ST.TOSS.top + 0.3) step(1 / 60, { render: false }); ST.doSwing(0, 0.6, ST.T(), null); if (G.shot.out || G.shot.netT != null) n++; } return n; };
  const f0 = faults([false, false]), f1 = faults([true, false]);
  assert(f1 <= 3 && f0 > f1 + 5, `서브를 0.3초 늦게 쳐도 도움을 켜면 들어감 (30번 중 실수 ${f0} → ${f1}번)`);
  // 조이콘: 뒤로 빼는 동작이 스윙으로 잡혀도 그걸로 치지 않고 진짜 스윙으로 침 · 한쪽으로만 휘둘러도 맞음 · 일찍 휘두른 건 공이 오면 맞음 · 너무 일찍 휘두르기만 했으면 '빠름!'
  const swings = (help, plan, joy = true, mode = '2p') => {   // P2가 보낸 공에 P1이 plan([맞는 순간부터 몇 초, 공과 반대쪽인지])대로 휘두름
    const r = { hit: 0, wait: 0, far: 0, wide: 0, text: [] };
    for (let i = 0; i < 40 && r.hit + r.text.length < 10; i++) {
      S.mode = mode; S.cpuLevel = 0; S.help = [help, false]; ST.startMatch(); G.server = 1; ST.startServe();
      if (mode === 'cpu') { for (let k = 0; k < 400 && G.state !== 'rally'; k++) step(1 / 60, { render: false }); }
      else { step(0.6, { render: false }); ST.doSwing(1, 0.5, ST.T(), null); while (ST.T() < G.toss.t0 + ST.TOSS.top) step(1 / 60, { render: false }); ST.doSwing(1, 0.5, ST.T(), null); }
      const s = G.shot, n = G.log.length, jc = joy ? { cool: 9, swinging: false, lastPath: 0 } : null; if (!s || G.state !== 'rally' || s.out || s.netT != null || !s.reachable) continue;
      for (const [d, other] of plan) { while (G.shot === s && !s.resolved && ST.T() < s.hit.t + d) step(1 / 120, { render: false }); if (G.shot !== s || s.resolved) break; ST.doSwing(0, 0.5, ST.T(), 0.5, joy ? (other ? (s.side === 'fh' ? 'bh' : 'fh') : s.side) : null, jc); }
      while (G.shot === s && G.log.length === n) step(1 / 120, { render: false });
      if (G.shot === s) { r.text.push(G.log[n].text); continue; }
      const p = ST.players[0], f = G.shot.path; r.hit++; r.wait += ST.T() - s.hit.t; r.far = Math.max(r.far, Math.hypot(f[0] - p.x, f[1] - p.y)); if (G.shot.out) r.wide++;
    }
    r.wait /= r.hit || 1; return r;
  };
  const real = swings(true, [[-0.26, true], [0.02, false]]), easyReal = swings(false, [[-0.21, true], [0.02, false]], true, 'cpu'), oneWay = swings(true, [[-0.1, true]]), soon = swings(true, [[-0.26, false]]), key = swings(true, [[-0.26, false]], false), much = swings(true, [[-0.6, false]]), none = swings(true, []);
  assert([real, easyReal].every(r => r.hit === 10 && r.wait > 0 && r.wait < 0.05 && !r.wide), `뒤로 빠르게 빼도 그걸로 치지 않고 이어지는 진짜 스윙으로 침 (맞는 순간에서 ${real.wait.toFixed(2)}초 · 쉬움 ${easyReal.wait.toFixed(2)}초)`);
  assert(oneWay.hit === 10 && oneWay.wait > 0.05 && oneWay.wait < 0.13, `늘 한쪽으로만 휘두르는 아이도 맞음 (${oneWay.hit}/10번, ${oneWay.wait.toFixed(2)}초 뒤)`);
  assert([soon, key].every(r => r.hit === 10 && r.wait < 0 && r.far < 1.4), `조금 일찍 휘두르면 공이 라켓에 닿을 만큼 와서 맞음 (공까지 ${soon.far.toFixed(1)}m · 버튼 ${key.far.toFixed(1)}m)`);
  assert(much.text.length === 10 && much.text.every(x => x === '빠름!') && none.text.every(x => x === '늦음!'), `너무 일찍 휘두르기만 했으면 '늦음!'이 아니라 '빠름!' (안 휘두르면 '늦음!')`);
  S.mode = '2p'; S.help = [false, true]; ST.startMatch(); step(0.2); draw.log = []; ST.render(); const words = draw.log.map(o => o.text); draw.log = null;
  assert(words.filter(w => /아이 도움/.test(w)).length === 1 && words.some(w => /^P2 .*아이 도움/.test(w)), '점수판에 켠 사람만 \'아이 도움\'이 보임');

  // 꾸준히 잘 치는 어른(P1)과 박자가 흔들리는 아이(P2)
  let sd = 1; const R = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; }, N = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const adult = { late: 0.01, shake: 0.065, skip: 0.01, wrong: 0.02, serve: 0.07 }, child = { late: 0.03, shake: 0.12, skip: 0.06, wrong: 0.1, serve: 0.16 };
  const share = (help, mash = false, matches = 8) => {   // 아이가 딴 점수의 비율. mash: 버튼을 0.3초마다 마구 누르는 어린아이
    const pts = [0, 0];
    for (let m = 0; m < matches; m++) {
      sd = 700 + m * 91; randomSeed = 0x3000 + m * 7919; Object.assign(S, { mode: '2p', gamesToWin: 2, help }); G.log.length = 0; ST.startMatch(); let seen = null, plan = null, stage = '', at = 0, next = 0; const t0 = now;
      while (G.winner < 0 && now - t0 < 600) {
        now += 1 / 60; const t = ST.T(), s = G.shot;
        if (mash && t >= next && (G.state === 'serve' ? G.server === 1 : G.state === 'rally' && s && s.receiver === 1)) { ST.doSwing(1, 0.3 + R() * 0.6, t, null); next = t + 0.22 + R() * 0.15; }
        if (mash && (G.state === 'serve' ? G.server === 1 : s && s.receiver === 1)) { stage = ''; ST.update(); continue; }
        if (G.state === 'serve') { const w = G.server ? child : adult, k = G.server + G.serveStage; if (stage !== k) { stage = k; at = G.serveStage === 'toss' ? G.toss.t0 + ST.TOSS.top + 0.03 + N() * w.serve : t + 0.7 + R() * 0.5; } if (t >= at) { ST.doSwing(G.server, 0.35 + R() * 0.5, t, null); at = t + 0.5; } } else stage = '';
        if (G.state === 'rally' && s && s !== seen) { seen = s; const w = s.receiver ? child : adult; plan = R() < w.skip ? null : { p: s.receiver, at: s.hit.t + w.late + N() * w.shake, pow: 0.3 + R() * 0.55, spin: R() - 0.2, side: R() < w.wrong ? (s.side === 'bh' ? 'fh' : 'bh') : s.side }; }
        if (plan && G.shot === seen && t >= plan.at) { ST.doSwing(plan.p, plan.pow, t, plan.spin, plan.side); plan = null; }
        ST.update();
      }
      for (const l of G.log) pts[l.winner]++;
    }
    return pts[1] / (pts[0] + pts[1]);
  };
  const without = share([false, false]), withHelp = share([false, true]);
  assert(without < 0.27 && withHelp > 0.35 && withHelp < 0.58, `어른과 할 때 아이가 따는 점수: 도움 없이 ${(without * 100).toFixed(0)}% → 켜면 ${(withHelp * 100).toFixed(0)}%`);
  // 일시정지에서도 켜고 끔 · 박자를 못 맞춰 한 점도 못 따고 네 번 잃으면 한 경기에 한 번 알려 줌
  S.mode = '2p'; S.help = [false, false]; ST.startMatch(); step(0.2); ST.toggleHelp(1); const inPlay = on(); ST.pause(); const shownOff = el('pauh1').textContent; ST.toggleHelp(1); const paused = on(), shownOn = el('pauh1').textContent; ST.resume();
  assert(inPlay === '끔·끔' && paused === '끔·켬' && shownOff === 'P2 아이 도움 끔' && shownOn === 'P2 아이 도움 켬' && !el('pauh0').classList.contains('hidden'), `일시정지에서도 켜고 끔 ('${shownOff}' → '${shownOn}')`);
  S.mode = 'cpu'; S.help = [false, false]; ST.startMatch(); step(0.2); ST.pause(); const cpuHid = el('pauh1').classList.contains('hidden') && !el('pauh0').classList.contains('hidden'); ST.resume(); S.mode = '2p';
  const told = (help, whiffs, games = 3) => {   // P2가 박자를 내리 놓칠 때 나오는 알림들
    S.help = help; S.gamesToWin = games; ST.startMatch(); ST.gfx.toast = null; const out = [];
    for (let i = 0; i < whiffs; i++) { while (G.state !== 'serve' && G.winner < 0) step(1 / 30, { render: false }); G.server = 0; ST.startServe(); step(0.6, { render: false }); ST.doSwing(0, 0.4, ST.T(), null); while (ST.T() < G.toss.t0 + ST.TOSS.top) step(1 / 60, { render: false }); ST.doSwing(0, 0.4, ST.T(), null); const n = G.log.length; for (let k = 0; k < 600 && G.log.length === n && G.state !== 'serve'; k++) step(1 / 60, { render: false }); if (G.log.length === n) { i--; continue; } if (ST.gfx.toast) { out.push((i + 1) + ':' + ST.gfx.toast.text); ST.gfx.toast = null; } }
    return out; };
  const t1 = told([false, false], 10), t2 = told([false, true], 6), t3 = told([false, false], 3, 1);
  assert(cpuHid && t1.length === 1 && /P2가 어려워하면 .*아이 도움/.test(t1[0]) && +t1[0].split(':')[0] >= 4 && !t2.length, `박자를 내리 놓치면 한 경기에 한 번만 알려 줌, 이미 켰으면 안 알림 (${t1.join(' / ')})`);
  assert(t3.length === 1 && t3[0].startsWith('3:'), `한 게임짜리 경기는 금방 끝나니까 세 번 만에 알려 줌 (${t3.join(' / ')})`);

  const mashOff = share([false, false], true, 4), mashOn = share([false, true], true, 4);
  assert(mashOff < 0.1 && mashOn > 0.35 && mashOn < 0.75, `버튼을 마구 누르는 어린아이: 도움 없이 ${(mashOff * 100).toFixed(0)}% → 켜면 ${(mashOn * 100).toFixed(0)}% (너무 일찍 휘둘러도 다시 휘두르면 됨)`);
  Object.assign(S, keep); ST.toMenu();
}

// 15-3) 느린 화면(1초에 10장면)에서 패드를 톡 누름: 장면 사이에 눌렀다 떼도 치고, 친 때도 누른 그때로
{
  const P = sandbox.Nolja.pads, F = ST.gfx, keepFps = F.dispFps, keepMode = ST.settings.mode;
  const tap = (fps, hold) => {   // 토스가 꼭대기에 올 때(화면에 보이는 대로) A를 톡 → 친 때와 누른 때의 차이
    ST.toMenu(); ST.settings.mode = '2p'; ST.startMatch(); pads = [pad([])]; for (let i = 0; i < 20 && !(G.state === 'serve' && G.server === 0); i++) step(0.5, { render: false });
    step(0.6, { render: false }); ST.emitSwing(0, 0.55, now); F.dispFps = fps;
    const want = G.toss.t0 + ST.TOSS.top + ST.lag(), every = Math.round(250 / fps); let at = 0;
    for (let i = 1; G.serveStage === 'toss' && i < 400; i++) {
      now += 0.004; const t = ST.T(); if (!at && t >= want) at = t;
      pads = [pad(at && t < at + hold ? [0] : [])];
      if (i % 10 === 3) P.live();          // 메뉴 쪽(couch.js)이 0.04초마다 살피는 것
      if (i % every === 0) ST.update();    // 장면
    }
    return G.state === 'rally' && G.shot ? Math.round((G.shot.t0 + ST.lag() - at) * 1000) : '못 침';
  };
  const slow = tap(10, 0.044), fast = tap(60, 0.044);
  assert(Math.abs(slow) <= 25 && Math.abs(fast) <= 20, `10장면에서 A를 톡 눌러도 누른 그때 침 (누른 때와 ${slow}ms 차이 · 60장면이면 ${fast}ms)`);
  F.dispFps = keepFps; ST.settings.mode = keepMode; pads = []; ST.toMenu();
}

// 15-4) 버튼 안내: 그 사람이 쥔 것에 맞게 (준비한 카드 · 경기 화면 아래 카드 · 일시정지)
{
  const P = sandbox.Nolja.pads, S = ST.settings, keepMode = S.mode, padOf = (index, id, o = {}) => ({ index, id, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), ...o });
  const XB = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)', PRO = 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)';
  const see = () => { draw.log = []; ST.render(); const w = draw.log.map(o => o.text); draw.log = null; return w; }, pause = () => { ST.pause(); const h = el('pauseKeys').innerHTML; ST.resume(); return h; };
  ST.toMenu(); S.mode = '2p'; S.help = [false, false]; pads = [padOf(0, XB), padOf(1, PRO)]; step(0.4, { render: false });
  ST.openSelect(); step(0.4, { render: false }); ST.renderSelect(); const before = el('selh0').textContent; ST.selReady(0, true); step(0.4, { render: false }); ST.renderSelect(); const after = el('selh0').textContent;
  assert(before.includes('준비') && after === '칠 때 버튼: A 보통 · RB 세게 · LB 살살 · B 슬라이스', `준비하고 기다리는 동안 치는 버튼을 알려 줌 (${after})`);
  ST.startMatch(); step(0.5, { render: false }); const wait = see();
  assert(wait.includes('A 보통 · RB 세게 · LB 살살 · B 슬라이스') && wait.includes('A 보통 · R 세게 · L 살살 · B 슬라이스'), '경기 화면 아래 카드: 엑스박스 패드는 RB·LB, 프로콘은 R·L');
  P.tv = true; step(0.4, { render: false }); const tv = see(); P.tv = false; assert(tv.includes('A 보통 · RB 세게 · LB 살살'), 'TV에서는 B를 뺌 (B는 TV가 뒤로 가기로도 받아서)');
  step(0.4, { render: false }); for (let i = 0; i < 4; i++) { ST.players[0].tries++; } const later = see();
  assert(!later.includes('A 보통 · RB 세게 · LB 살살 · B 슬라이스') && later.includes('A 보통 · R 세게 · L 살살 · B 슬라이스'), '몇 번 쳐 본 사람 것은 치우고, 아직인 사람 것은 그대로');
  const html = pause(); assert(/P1<\/b> <span><kbd>A<\/kbd> 보통<\/span> <span><kbd>RB<\/kbd> 세게/.test(html) && /P2<\/b>.*<kbd>R<\/kbd> 세게/.test(html), '일시정지에서도 두 사람 버튼을 볼 수 있음');
  pads = [padOf(1, PRO)]; const J = ST.joycon; J.list.push({ ok: true, quiet: false, player: 0, seat: 0, kind: 'R', key: 'R', accel: { x: 0, y: 0, z: 1 }, w: { x: 0, y: 0, z: 0 }, hold: 0, tap: 0, lastReport: now }); step(0.4, { render: false });
  const joy = pause(); J.list.length = 0; assert(/P1<\/b> 공이 오면 휘둘러요/.test(joy), '조이콘은 휘두르라고');
  pads = []; step(0.4, { render: false }); const key = pause(); assert(/P1<\/b> <span><kbd>S<\/kbd> 보통/.test(key) && /P2<\/b> <span><kbd>K<\/kbd> 보통/.test(key), '아무것도 안 쥐면 키보드로');
  pads = [padOf(0, 'USB Gamepad (Vendor: 0079 Product: 0011)', { mapping: '' }), padOf(1, PRO)]; step(0.4, { render: false }); const odd = pause(); assert(!odd.includes('P1') && odd.includes('P2'), '버튼 자리를 모르는 패드는 틀린 이름을 적지 않음');
  pads = []; S.mode = 'cpu'; ST.toMenu(); ST.startMatch(); step(0.4, { render: false }); assert(!pause().includes('P2'), 'CPU 쪽에는 안내가 없음');
  S.mode = keepMode; ST.toMenu(); step(0.4, { render: false });
}

// 15-5) 느린 기기를 진짜 장면 흐름(frame)으로: 패드를 화면에 보이는 공에 맞춰 누름. 장면 수를 재서 판정·CPU·기다리는 시간·뛸 시간을 다 같이 늦추는 것까지 이어져 있어야 함
{
  const P = sandbox.Nolja.pads, S = ST.settings, keep = { mode: S.mode, quality: S.quality, cpuLevel: S.cpuLevel, help: S.help.slice() };
  const padAt = (index, on) => ({ index, id: 'Xbox Wireless Controller ' + index, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, b) => ({ pressed: on && b === 0, value: on && b === 0 ? 1 : 0 })) });
  const tick = () => { const f = raf; raf = null; f(now * 1000); };
  // fps 장면으로 want번 주고받음. late = 판정 창의 몇 배만큼 늦게 누르나
  const play = (fps, mode, want, late = 0) => {
    const F = 1 / fps, parts = Math.ceil(F / 0.04), age = 1.5 * F + 0.02, R = { shots: 0, nice: 0, hit: 0, serves: 0, niceServe: 0 }, down = [0, 0];   // age: 보이는 그림이 이만큼 옛날 것
    Object.assign(S, { mode, cpuLevel: 1, quality: 'low', help: [false, false] }); ST.applyQuality('low'); ST.toMenu(); randomSeed = 0x5151; ST.startMatch();
    let last = null, toss = null, next = 0, wait = null; const t0 = now;
    while (R.shots < want && now - t0 < 90) {
      for (let i = 0; i < parts; i++) { now += F / parts; pads = [0, 1].map(p => padAt(p, now >= down[p] && now < down[p] + 0.06)); if (i < parts - 1) P.live(); }   // 장면 사이에는 메뉴 쪽(couch.js)이 0.04초마다 살핌
      tick(); const real = now - ST.T(), sv = G.server, s = G.shot;
      if (wait && (G.shot !== wait || G.state !== 'rally')) { R.shots++; if (G.shot !== wait && G.state === 'rally') { R.hit++; R.nice += /나이스|필살/.test(ST.players[wait.receiver].flash) ? 1 : 0; } wait = null; }
      if (G.state === 'matchEnd') { ST.toMenu(); ST.startMatch(); last = toss = null; continue; }
      if (G.state === 'serve' && !ST.isCPU(sv)) {
        if (G.serveStage === 'ready' && ST.T() - G.stateT > 0.5 && now > next) { down[sv] = now + 0.02; next = now + 0.8; }
        else if (G.serveStage === 'toss' && toss !== G.toss) { toss = G.toss; down[sv] = toss.t0 + ST.TOSS.top + real + age; next = now + 1.2; }
      }
      if (G.state !== 'rally' || !s || s === last) continue;
      if (s.kind === 'serve' && !ST.isCPU(s.hitter)) { R.serves++; R.niceServe += ST.players[s.hitter].flash === '나이스 서브!' ? 1 : 0; }
      last = s; if (s.out || s.netT != null || !s.reachable) continue;
      if (ST.isCPU(s.receiver)) { G.cpuSwing.at = s.hit.t; wait = s; }   // CPU가 딱 맞춰 치려고 함
      else { down[s.receiver] = s.hit.t + real + age + late * s.W; if (mode === '2p') wait = s; }
    }
    return R;
  };
  const slow = play(12, '2p', 14), fpsSeen = ST.gfx.dispFps, late = play(8, '2p', 12, 0.55), cpu = play(12, 'cpu', 8), pct = (a, b) => `${a}/${b}`;
  assert(Math.abs(fpsSeen - 12) < 1.5, `1초에 몇 장면인지 스스로 잼 (${fpsSeen.toFixed(1)})`);
  assert(slow.serves >= 1 && slow.niceServe === slow.serves && slow.nice >= slow.shots - 1, `12장면: 보이는 대로 누르면 서브도 (${pct(slow.niceServe, slow.serves)}) 받아치기도 (${pct(slow.nice, slow.shots)}) 나이스`);
  assert(late.hit >= late.shots - 1, `8장면: 조금 늦게 눌러도 (아직 판정 창 안) '못 침'이 먼저 나오지 않음 (${pct(late.hit, late.shots)})`);
  assert(cpu.nice >= cpu.shots - 1, `12장면: CPU도 노린 때에 그대로 침 (${pct(cpu.nice, cpu.shots)})`);
  // 받는 사람이 뛸 시간: 같은 공이면 장면이 뜸해도 어디서 받는지 · 닿을 수 있는지가 똑같음
  const reach = fps => { ST.gfx.dispFps = fps; const p = ST.players[1], o = []; for (const x of [-4, -3, 0, 2.5, 4]) for (const flight of [0.62, 0.8, 1.05]) { p.x = 0; p.y = 24.5; const s = ST.makeShot(0, { x: 0, y: 0.5, z: 1 }, { x, y: 21.5 }, flight, 'drive', false, 0.4, false, ST.T() - ST.lag()); o.push(s.reachable ? (s.hit.t - s.t0).toFixed(3) + '@' + s.hit.y.toFixed(2) : '못 받음'); } return o; };
  const fast = reach(60), few = reach(12), missed = fast.filter(x => x === '못 받음').length;
  assert(fast.join() === few.join() && missed > 0 && missed < fast.length, `같은 공은 12장면에서도 똑같이 받음 (15개 가운데 못 받는 공 ${missed}개로 같음)`);
  ST.gfx.dispFps = 60; pads = []; Object.assign(S, keep); ST.applyQuality(S.quality === 'auto' ? 'mid' : S.quality); ST.toMenu(); step(0.4, { render: false });
}

// 15-6) 막 누르기: 키보드·패드 둘·조이콘 둘(버튼·스틱·휘두르기·끊김)·메뉴·설정·점수를 아무렇게나 섞어 1500번 → 예외·NaN·소리 값·화면 겹침·멈춘 상태가 없나
{
  const JC = ST.joycon, S = ST.settings, keep = JSON.parse(JSON.stringify(S)), BTNS = Object.values(JC.BTN).filter(v => typeof v === 'number'), vis = id => !el(id).classList.contains('hidden');
  let fz = 0x51ed270b; const fr = () => { fz = (1103515245 * fz + 12345) >>> 0; return fz / 4294967296; }, pick = a => a[Math.floor(fr() * a.length)];
  const KEYS = ['KeyA', 'KeyS', 'KeyD', 'KeyX', 'KeyJ', 'KeyK', 'KeyL', 'Comma', 'KeyW', 'KeyI', 'Escape', 'Enter', 'NumpadEnter', 'KeyF', 'Space', 'Tab', 'ArrowLeft', 'ArrowRight'];
  const key = code => { for (const ev of ['keydown', 'keyup']) for (const f of windowEvents[ev] || []) f({ code, key: code, repeat: false, preventDefault: noop, target: null }); };
  const jcs = ['R', 'L'].map((kind, player) => ({ ok: true, name: `조이콘 (${kind})`, player, kind, accel: { x: 0, y: 0, z: 1 }, hold: 0, gyro: 0, lastSwingT: -9, lastPow: 0, stick: { x: 2048, y: 2048 }, device: { opened: false } }));
  const newPad = i => ({ ...pad([]), index: i, id: i ? 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)' : 'Xbox Wireless Controller' });
  const wake = jc => { if (!JC.list.includes(jc)) JC.list.push(jc); return jc; }, playing = () => !G.demo && !G.paused && ['serve', 'rally'].includes(G.state), log = [], bad = [], seen = {};
  const acts = [
    [6, () => { const k = pick(KEYS); key(k); return '톡 ' + k; }],
    [6, () => { const pi = fr() < 0.5 ? 0 : 1; if (fr() < 0.4) { ST.emitSwing(pi, fr(), now); return '휘두름 P' + (pi + 1); }
      const jc = Object.assign(wake(jcs[pi]), { lastSpin: fr() * 2 - 1, lastSide: fr() < 0.5 ? -1 : 1, lastPow: fr(), lastSwingT: now, lastPath: fr() * 2 - 1 }); JC.handlers.swingstart(pi, now, jc); JC.handlers.swing(pi, fr(), now - fr() * 0.05, jc); return '조이콘 휘두름 P' + (pi + 1); }],
    [5, () => { if (!playing()) return '-'; ST.emitSwing(G.state === 'serve' ? G.server : fr() < 0.5 ? 0 : 1, 0.3 + fr() * 0.6, now); return '치기'; }],
    [3, () => { const jc = wake(pick(jcs)), m = pick(BTNS); JC.handlers.buttons(jc.player, m, jc); return `조이콘${jc.kind} ${m}`; }],
    [2, () => { const jc = pick(jcs), a = fr() * 6.28; jc.stick = { x: 2048 + (fr() - 0.5) * 4000, y: 2048 + (fr() - 0.5) * 4000 }; jc.accel = { x: Math.sin(a), y: fr() - 0.5, z: Math.cos(a) }; return `조이콘${jc.kind} 스틱`; }],
    [1, () => { const jc = pick(jcs), i = JC.list.indexOf(jc); if (i >= 0) JC.list.splice(i, 1); else JC.list.push(jc); return `조이콘${jc.kind} ${i >= 0 ? '끊김' : '연결'}`; }],
    [4, () => { if (!pads.length || fr() < 0.08) { pads = pads.length ? pads.slice(1) : [newPad(0), newPad(1)]; return '패드 ' + pads.length; }
      const p = pick(pads), b = Math.floor(fr() * 17); p.buttons[b] = btn(!p.buttons[b].pressed); p.axes[0] = fr() < 0.5 ? 0 : (fr() - 0.5) * 2; return `패드${p.index} ${b}`; }],
    [2, () => { if (!vis('menu')) return '-'; ST.openSelect(); return '메뉴 → 고르기'; }],
    [1, () => { if (!vis('pause') && !vis('result') && !vis('select')) return '-'; ST.toMenu(); return '→ 메뉴'; }],
    [1, () => { ST.selSet(fr() < 0.5 ? 0 : 1, Math.floor(fr() * charCount)); return '캐릭터 누름'; }],
    [6, () => { if (!vis('menu')) return '-'; Object.assign(S, pick([{ mode: '2p' }, { mode: 'cpu' }, { gamesToWin: 1 }, { gamesToWin: 3 }, { gamesToWin: 0 }, { gamesToWin: 0 }, { cpuLevel: Math.floor(fr() * 3) }, { sideCheck: fr() < 0.5 }, { lefty: [fr() < 0.5, fr() < 0.5] }, { help: [fr() < 0.5, fr() < 0.5] }, { latencyMs: Math.floor(fr() * 200) }])); return '설정'; }],
    [2, () => { if (!playing()) return '-'; const i = fr() < 0.5 ? 0 : 1; G.points[i] = Math.min(3, G.points[i] + 1); return '점수 올림'; }],
  ], total = acts.reduce((a, b) => a + b[0], 0);
  let errN = errors.length, nanN = draw.nan, sndN = audioLog.bad.length, readyT = 0, simT = 0;
  ST.toMenu();
  for (let i = 0; i < 1500; i++) {
    let w = fr() * total, act = acts[0][1]; for (const [n, f] of acts) if ((w -= n) < 0) { act = f; break; }
    const dt = fr() < 0.9 ? 0.05 + fr() * 0.5 : 1 + fr() * 5, pr = []; simT += dt;
    try { log.push(act()); step(dt, { render: fr() < 0.3 }); } catch (e) { errors.push('막 누르기: ' + e.message); }
    const st = G.state, [m, s, r, p] = ['menu', 'select', 'result', 'pause'].map(vis), ov = `메뉴${+m} 고르기${+s} 결과${+r} 일시${+p}`, age = ST.T() - G.stateT;
    if (errors.length > errN) pr.push('예외 ' + errors[errors.length - 1].slice(0, 120)); if (draw.nan > nanN) pr.push('HUD NaN ' + draw.nanAt); if (audioLog.bad.length > sndN) pr.push('소리 ' + audioLog.bad[audioLog.bad.length - 1]);
    errN = errors.length; nanN = draw.nan; sndN = audioLog.bad.length;
    if (!ST.players.every(q => [q.x, q.y, q.tx, q.ty].every(Number.isFinite)) || (G.shot && !Object.values(ST.ballPos(G.shot, ST.T())).every(v => typeof v !== 'number' || Number.isFinite(v)))) pr.push('위치 NaN');
    if (+m + s + r + p > 1 || (st === 'select') !== s || (G.demo && !m) || (!G.demo && m) || G.paused !== p) pr.push(`화면 겹침 ${st} ${ov}`);
    if (!G.demo && !G.paused && age > ({ pointEnd: 2.2, fault: 2.2, rally: 120 }[st] || Infinity)) pr.push(`${st} ${age.toFixed(1)}초째`);
    if (st === 'select' && ST.sel[0].ready && ST.sel[1].ready) { readyT += dt; if (readyT > 8) pr.push('둘 다 준비인데 시작 안 함'); } else readyT = 0;
    const k = (G.demo ? '시범 ' : G.coop ? '함께 ' : '') + (r ? '결과' : st); if (G.coop && (G.demo || st === 'fault' || G.runs.length > 3)) pr.push(`함께 랠리에서 ${st} · 공 ${G.runs.length}개째`); seen[k] = (seen[k] || 0) + 1;
    if (pr.length) bad.push(`${i}번째: ${pr.join(' · ')} ← ${log.slice(-5).join(' > ')}`);
  }
  pads = []; JC.list.length = 0; Object.assign(S, keep); ST.toMenu(); step(0.2, { render: false });
  assert(!bad.length, `막 누르기 1500번 (게임 시간 ${(simT / 60).toFixed(0)}분): 예외·NaN·소리·화면 겹침·멈춤 없음${bad.length ? ` — ${bad.length}번: ${bad.slice(0, 2).join(' / ')}` : ''}`);
  assert(['select', 'serve', 'rally', 'pointEnd', 'fault', '결과', '시범 rally', '함께 serve', '함께 rally', '함께 결과'].every(k => seen[k] > 0) && sceneFinite().bad === 0, `막 누르기가 모든 화면을 거침 (${Object.entries(seen).map(([k, v]) => `${k} ${v}`).join(' · ')})`);
}

// 21) 오늘 둘의 대결 (shared/store.js): 둘이 붙은 판만 세고, 새벽 5시에 새로 셈
{
  const N = sandbox.Nolja, S = ST.settings, keep = { ...S }, get = N.store.get, count = t => (/P1<\/span> <b>(\d+) : (\d+)<\/b>/.exec(t) || []).slice(1).join(':');
  let clock = new Date(2026, 11, 24, 20, 0).getTime();
  sandbox.Date = class extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } };
  N.store.get = () => null; N.versus.wins('tennis'); N.store.get = get;   // 앞에서 시험하며 이긴 판은 비움 (진짜 오늘이 12월 24일이면 같은 날로 세서 틀렸음)
  const finish = w => { ST.startMatch(); step(0.2, { render: false }); G.games = w ? [0, 1] : [1, 0]; G.gameWon = w; G.state = 'pointEnd'; G.stateT = ST.T() - 9; for (let i = 0; i < 40 && G.state !== 'matchEnd'; i++) step(0.1, { render: false }); return el('resBody').innerHTML; };
  Object.assign(S, { mode: '2p', gamesToWin: 1 }); const a = finish(0), b = finish(1), c = finish(1);
  assert(count(a) === '1:0' && count(b) === '1:1' && count(c) === '1:2' && /최장 랠리/.test(c), `둘이 하면 결과에 오늘 몇 판씩 이겼나 (${count(a)} → ${count(b)} → ${count(c)})`);
  S.mode = 'cpu'; assert(!/versus/.test(finish(0)), 'CPU와 하면 안 나옴'); S.mode = '2p';
  assert(count(N.versus('kart', 1)) === '0:1' && count(N.versus('tennis', -1)) === '1:2', '게임마다 따로 세고, 비기면 그대로');
  clock = new Date(2026, 11, 25, 1, 30).getTime(); const late = count(N.versus('tennis', 0)); clock = new Date(2026, 11, 25, 5, 10).getTime(); const morning = count(N.versus('tennis', 0));
  assert(late === '2:2' && morning === '1:0', `자정을 넘겨도 이어지고 아침이면 새로 (밤 1시 반 ${late} · 새벽 5시 10분 ${morning})`);
  const day = new Date(clock - 5 * 3600000).toDateString(), odd = ['글', 3, {}, { day }, { day, wins: '글' }, { day, wins: { tennis: '글' } }, { day, wins: { tennis: [-3, null] } }, { day, wins: { tennis: { 0: 'x' } } }].map(v => { N.store.get = () => v; return count(N.versus('tennis', 1)); }); N.store.get = get;
  assert(odd.every(v => v === '0:1'), `저장된 값이 이상하면 처음부터 (${[...new Set(odd)].join(' ')})`);
  delete sandbox.Date; Object.assign(S, keep); ST.toMenu(); step(0.2, { render: false });
}

// 22) 조이콘을 내려놓고 키보드로 치면 팔이 조이콘을 따라 굳어 있지 않고 평소처럼 휘두름
{
  const S = ST.settings, keep = { ...S }, list = ST.joycon.list, tap = code => { for (const f of windowEvents.keydown || []) f({ code, key: code, repeat: false, preventDefault: noop, target: null }); };
  Object.assign(S, { mode: '2p', gamesToWin: 1 }); list.length = 0; ST.startMatch(); step(0.3, { render: false });
  const jc = { ok: true, q: [1, 0, 0, 0], player: 0, name: '조이콘 (R)', kind: 'R', stick: { x: 2048, y: 2048 }, hold: 0, w: { x: 0.4, y: 0, z: 0 } }, live = () => ST.liveJoy(ST.players[0]); list.push(jc);
  assert(live() === jc, '손에 든 조이콘을 따라감'); jc.w.x = 0; step(3.5, { render: false }); assert(live() === jc, '가만히 들고 기다려도 그대로');
  tap('KeyS'); step(0.1, { render: false }); assert(live() === null, '내려놓고 키보드로 치면 평소 몸짓으로'); jc.w.x = 0.4; assert(live() === jc, '다시 집어 들면 바로 따라감');
  list.length = 0; Object.assign(S, keep); ST.toMenu(); step(0.2, { render: false });
}

// 23) 빈 쪽을 노릴 수 있고, 노리면 이득: 조금만 어긋나게 쳐도 벌어지되 옆줄 안에 떨어지고, 잘 친 공은 못 따라가는 '위너!'가 됨
{
  const S = ST.settings, keep = { ...S }; let sd = 5; const R = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; }, N = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  Object.assign(S, { mode: '2p', gamesToWin: 2, help: [false, false], sideCheck: true, latencyMs: 0 });
  const dir = (p, s) => (s.side === 'bh' && s.hit.z <= 1.85 ? -1 : 1);   // 일찍 치면 화면 왼쪽(-)인가 오른쪽인가 (둘 다 라켓이 화면 오른쪽)
  // who: 사람마다 받은 공을 얼마나 어긋나게(판정 창의 몇 배) 칠지 정함. 서브는 꼭대기에서
  const rally = (who, sec, onHit) => {
    let seen = null, plan = null, stage = '', at = 0; const t0 = now;
    while (G.winner < 0 && now - t0 < sec) {
      now += 1 / 60; const t = ST.T(), s = G.shot;
      if (G.state === 'serve') { const k = G.server + G.serveStage; if (stage !== k) { stage = k; at = G.serveStage === 'toss' ? G.toss.t0 + ST.TOSS.top + 0.02 : t + 0.7; } if (t >= at) { ST.doSwing(G.server, 0.6, t, null); at = t + 0.5; } } else stage = '';
      if (G.state === 'rally' && s && s !== seen) { seen = s; plan = { u: who(s.receiver, s), pow: 0.6 + R() * 0.3 }; plan.at = s.hit.t + plan.u * s.W; }
      if (plan && G.shot === seen && t >= plan.at) { const p = seen.receiver, k = dir(p, seen); ST.doSwing(p, plan.pow, plan.at, null); if (onHit && G.shot !== seen && G.shot.netT == null) onHit(plan.u * k, ST.ballPos(G.shot, G.shot.t0 + G.shot.T1).x, G.shot); plan = null; }
      ST.update();
    }
  };
  const land = {}; for (const u of [-0.8, -0.5, -0.2, 0, 0.2, 0.5, 0.8]) { randomSeed = 77; ST.startMatch(); rally(() => u, 25, (k, x, s) => { if (!s.out) (land[k.toFixed(1)] = land[k.toFixed(1)] || []).push(x); }); }
  const mid = k => { const a = (land[k] || [NaN]).slice().sort((x, y) => x - y); return a[a.length >> 1]; }, far = Math.max(...Object.values(land).flat().map(Math.abs));
  assert(mid('0.2') > 1.3 && mid('0.2') < 2.4 && mid('-0.2') < -1.3 && mid('0.5') > 2.9 && mid('-0.5') < -2.9 && Math.abs(mid('0.0')) < 0.3 && far < ST.C.halfW, `조금 어긋나면 ${mid('0.2').toFixed(1)}m, 더 어긋나면 ${mid('0.5').toFixed(1)}m 옆으로, 그래도 옆줄(${ST.C.halfW}m) 안 (가장 먼 것 ${far.toFixed(1)}m)`);
  // 박자는 똑같이 정확한 둘: P1은 상대가 한쪽으로 끌려 나가 있으면 빈 쪽으로, P2는 늘 가운데로
  const pts = [0, 0], how = {}; let hits = 0;
  for (let m = 0; m < 4; m++) {
    sd = 300 + m * 91; randomSeed = 0x4000 + m * 7919; G.log.length = 0; ST.startMatch(m % 2 === 1);
    rally((p, s) => { const x = ST.players[1 - p].x; return (p === 0 && Math.abs(x) > 0.8 ? -Math.sign(x) * dir(p, s) * 0.32 : 0) + N() * 0.055 / s.W; }, 900);
    for (const l of G.log) { pts[l.winner]++; how[l.text] = (how[l.text] || 0) + 1; hits += l.rally; }
  }
  const all = pts[0] + pts[1], best = ((how['위너!'] || 0) + (how['필살 샷!'] || 0)) / all;
  assert(best > 0.15 && pts[0] / all > 0.33 && hits / all < 19, `잘 치는 둘은 못 따라가는 공으로 점수가 남 (${(best * 100).toFixed(0)}% · 랠리 평균 ${(hits / all).toFixed(0)}번 · 빈 쪽을 노린 사람 점수 ${(pts[0] / all * 100).toFixed(0)}%)`);
  Object.assign(S, keep); ST.toMenu(); step(0.2, { render: false });
}

// 24) 누구든 화면에 보이는 대로: 공이 화면 오른쪽에 오면 오른쪽에서, 왼쪽에 오면 왼쪽에서 휘두르면 맞음 (예전엔 건너편 P2와 '왼손으로 쳐요'를 켠 사람은 좌우를 뒤집어 생각해야 했음)
{
  const S = ST.settings, keep = { ...S }, J = ST.joycon; Object.assign(S, { mode: '2p', help: [false, false], sideCheck: true, guide: true, latencyMs: 0 });
  const ball = (who, x) => {   // who에게 화면 x쪽으로 공을 보내고, 몸보다 어느 쪽에 오나
    Object.assign(G, { state: 'rally', rally: 1, stateT: ST.T(), points: [0, 0], cpuSwing: null }); const p = ST.players[who]; p.x = p.tx = 0; p.flash = '';
    return G.shot = ST.makeShot(1 - who, { x: 0, y: who ? 1.8 : 22, z: 1 }, { x, y: who ? 18.6 : 5 }, 1.15, 'drive', false, 0.2);
  };
  const said = (who, x, from) => {   // 오른쪽에서(+1)·왼쪽에서(-1) 휘두름. 오른쪽에서 치면 위에서 볼 때 반시계 = 조이콘이 'fh'라고 알려 줌
    const s = ball(who, x), cues = []; draw.log = [];
    while (ST.T() < s.hit.t) { now += 1 / 60; ST.update(); if (s.hit.t - ST.T() < 0.5) ST.render(); }
    for (const o of draw.log) if (/포핸드|백핸드/.test(o.text)) cues.push(o.text); draw.log = null;
    ST.doSwing(who, 0.6, ST.T(), 0.5, ST.handSide(who, from > 0 ? 'fh' : 'bh')); return { ok: G.shot !== s && G.shot.hitter === who && ST.players[who].flash !== '반대쪽!', close: s.close, cue: cues[0] || '' };
  };
  const line = [], bad = [], cues = [];
  for (const who of [0, 1]) for (const left of [false, true]) {
    S.lefty = [false, false]; S.lefty[who] = left; ST.startMatch(); step(0.2, { render: false });
    const r = said(who, 1.7, 1), l = said(who, -1.7, -1), wrong = said(who, 1.7, -1), near = [said(who, 0.2, 1), said(who, 0.2, -1)];
    line.push(`P${who + 1} ${left ? '왼손' : '오른손'} ${r.ok ? '○' : '✕'}${l.ok ? '○' : '✕'}`); cues.push(r.cue, l.cue);
    if (!(r.ok && l.ok && !wrong.ok && !r.close && !l.close)) bad.push('쪽'); if (!(near.every(n => n.ok && n.close))) bad.push('몸 쪽'); if (r.cue !== (left ? '백핸드 →' : '포핸드 →') || l.cue !== (left ? '← 포핸드' : '← 백핸드')) bad.push('안내');
  }
  assert(!bad.length, `공이 보이는 쪽에서 휘두르면 맞고, 몸으로 바로 오는 공은 어느 쪽이든 됨 (${line.join(' · ')}${bad.length ? ' · 틀린 것 ' + bad.join() : ''} · 안내 ${cues.slice(4, 6).join(' ')})`);
  // 조이콘을 화면 오른쪽·왼쪽으로 뻗으면 라켓도 그쪽으로 (건너편에서 이쪽을 보고 선 P2도, 고르기 화면에서도)
  const RAD = Math.PI / 180, SIM = require(path.join(__dirname, 'joysim.js')), jc = J.list.find(j => j.player === 1) || { ok: true, name: '조이콘 (R)', kind: 'R', player: 1, gyro: 0, armed: true, swinging: false, swingStart: 0, peak: 0, peakT: 0, cool: 0, prevBtn: 0, simple: 0, lastReport: 0, lastPow: 0, lastSwingT: -9, device: { opened: false } };
  const had = J.list.slice(), single = J.single; J.single = false; J.list.length = 0; J.list.push(jc); const tip = [];
  const turn = (a, b, dur) => { const reps = SIM.reports(t => { const u = Math.min(1, t / 0.3), y = (a + (b - a) * u * u * (3 - 2 * u)) * RAD, top = [Math.cos(y), Math.sin(y), 0]; return { top, face: [0, 0, 1], p: [0.6 * top[0], 0.6 * top[1], 1.4] }; }, dur, { kind: 'R' }); let k = 0; for (const r of reps) { now += 0.015; J.report(jc, { reportId: 0x30, data: r }); if (++k % 2) { ST.update(); ST.render(); } } };
  for (const at of ['경기', '고르기']) for (const left of [false, true]) {
    S.lefty = [false, left]; if (at === '경기') ST.startMatch(); else { ST.toMenu(); ST.openSelect(); }
    jc.player = 1; delete jc.tnYaw; delete jc.tnOk; turn(0, 0, 1.0); const got = [];   // (하나뿐인 조이콘은 P1 자리로 가므로 P2로)
    for (const y of [-80, 80]) { turn(0, y, 0.45); const w = G3.players[1].prop.localToWorld(new sandbox.THREE.Vector3(0, 0.55, 0)); got.push(w.x - G3.players[1].root.position.x); turn(y, 0, 0.45); }
    tip.push([at, left, got]);
  }
  assert(tip.every(([, , g]) => g[0] > 0.3 && g[1] < -0.3), `P2도 손을 뻗은 쪽으로 화면 속 라켓이 감 (${tip.map(([a, l, g]) => `${a} ${l ? '왼손' : '오른손'} ${g.map(v => v.toFixed(1)).join('/')}`).join(' · ')})`);
  J.list.length = 0; J.list.push(...had); J.single = single; S.lefty = [false, false]; S.mode = 'cpu'; ST.startMatch(); step(0.1); const cpu = ball(1, -1.7).side, cs = G3.players[1].root.scale.x; S.mode = '2p';
  assert(cpu === 'fh' && cs > 0, '컴퓨터는 예전처럼 오른손으로');
  Object.assign(S, keep); ST.toMenu(); step(0.2, { render: false });
}

// 20) 함께 랠리: 이기고 지는 것 없이 공 세 개로 오래 주고받기. 박자만 맞으면 끊기지 않고, 점점 빨라지고, 공마다 센 것을 더해 기록으로
{
  const S = ST.settings, N = sandbox.Nolja, keep = JSON.parse(JSON.stringify(S)), get = N.store.get, set = N.store.set, mem = {};
  N.store.get = (k, d) => (k in mem ? JSON.parse(mem[k]) : d); N.store.set = (k, v) => { mem[k] = JSON.stringify(v); };
  const tick = () => { now += 1 / 60; ST.update(); }, flush = () => { for (let i = 0; i < 40; i++) tick(); };
  // off(친 횟수): 몇 번째 공을 얼마나 어긋나게 칠지 (판정 창의 몇 배. null이면 안 침)
  function ball(off, { serveOff = 0, pow = () => 0.55, max = 60 * 400, spy } = {}) {
    let i = 0; while (G.state === 'serve' && i++ < 900) { if (!ST.isCPU(G.server) && ST.T() - G.stateT > 0.6) { if (G.serveStage === 'ready') ST.emitSwing(G.server, 0.5, now); else if (ST.T() >= G.toss.t0 + ST.TOSS.top + lat() + serveOff) ST.emitSwing(G.server, 0.9, now); } tick(); }
    let seen = null; while (G.state === 'rally' && i++ < max) { const s = G.shot; if (s !== seen) { seen = s; if (spy) spy(s); } if (!s.resolved && !ST.isCPU(s.receiver) && !s.hitAsk) { const o = off(G.rally); if (o !== null && ST.T() >= s.hit.t + lat() + o * s.W) { s.hitAsk = true; ST.emitSwing(s.receiver, pow(G.rally), now); } } tick(); }
    return G.runs[G.runs.length - 1];
  }
  const next = () => { let i = 0; while (G.state === 'pointEnd' && i++ < 200) tick(); return G.state; };
  S.mode = '2p'; S.gamesToWin = 0; S.help = [false, false]; S.voice = true; spoken.length = 0; ST.startMatch();
  assert(G.coop && G.msg.text === '함께 랠리!' && /공 3개/.test(G.msg.sub) && G.server === 0, `함께 랠리로 시작 (${G.msg.text} ${G.msg.sub})`);
  // 많이 어긋나도 판정 창 안이면 이어짐: 네트·아웃·못 따라가는 공이 없음
  const shots = [], wob = [0.84, -0.95, 0.6, -0.6, 0, 0.8, -0.9]; const n1 = ball(k => (k < 44 ? wob[k % 7] : null), { pow: k => [0.1, 0.55, 0.95][k % 3], spy: s => shots.push({ k: s.kind, out: s.out, net: s.netT != null, ok: s.reachable, t: s.hit.t - s.t0, W: s.W, far: Math.hypot(s.stand.x - ST.players[s.receiver].x, s.stand.y - ST.players[s.receiver].y) }) });
  assert(n1 === 44 && shots.length === 45 && shots.every(s => !s.out && !s.net && s.ok), `박자가 많이 흔들려도 창 안이면 마흔네 번 이어짐 (네트 ${shots.filter(s => s.net).length} · 아웃 ${shots.filter(s => s.out).length} · 못 따라감 ${shots.filter(s => !s.ok).length})`);
  assert(shots.every(s => s.far < 7.5 * Math.max(0.2, s.t)), `공까지 늘 뛰어갈 수 있음 (가장 먼 공 ${Math.max(...shots.map(s => s.far)).toFixed(1)}m)`);
  const mean = (a, b) => shots.slice(a, b).reduce((q, s) => q + s.t, 0) / (b - a);
  assert(mean(1, 10) > mean(35, 44) * 1.35 && mean(1, 10) > 1.1, `처음엔 느긋하고 갈수록 빨라짐 (한 번에 ${mean(1, 10).toFixed(2)}초 → ${mean(35, 44).toFixed(2)}초)`);
  assert(spoken.includes('열 번!') && spoken.includes('마흔 번!') && spoken.includes('마흔네 번'), `열 번마다 심판이 세고, 끝나면 몇 번인지 (${spoken.join(' · ')})`);
  assert(G.msg.text === '44번!' && /늦음 · 공 2개 남았어요/.test(G.msg.sub), `공이 끝나면 몇 번이었나와 남은 공 (${G.msg.text} ${G.msg.sub})`);
  // 서브는 공마다 번갈아, 일찍 쳐도 늦게 쳐도 들어감
  assert(next() === 'serve' && G.server === 1 && G.faults === 0, '다음 공은 다른 사람이 서브');
  draw.log = []; ST.render(); const hud = draw.log.map(l => l.text); draw.log = null;
  assert(hud.includes('공 2 / 3  ·  모두 44번') && hud.includes('0번') && hud.some(t => /^P1  ·  나이스 \d+$/.test(t)) && !hud.some(t => /게임/.test(t)), `점수판에 몇 번째 공·모두 몇 번 (${hud.filter(t => /번|나이스/.test(t)).join(' / ')})`);
  const n2 = ball(k => (k < 3 ? 0 : null), { serveOff: 0.5 });
  assert(n2 === 3 && next() === 'serve' && G.server === 0, `늦은 서브도 폴트 없이 들어감 (${n2}번 이어짐)`);
  const n3 = ball(k => (k < 5 ? 0 : k === 5 ? -2.2 : null), { serveOff: -0.3 }); next();
  assert(n3 === 5 && G.state === 'matchEnd' && ST.coopSum() === 52, `세 번째 공이 끝나면 더해서 결과 (${G.runs.join('+')} = ${ST.coopSum()})`);
  assert(/둘이서 52번! 🏆/.test(el('resTitle').textContent) && /새 기록/.test(el('resBody').innerHTML) && /44 · 3 · 5번/.test(el('resBody').innerHTML) && /가장 길게 44번/.test(el('resBody').innerHTML) && !/대결/.test(el('resBody').innerHTML), `결과 글 (${el('resTitle').textContent} ${el('resBody').innerHTML.replace(/<[^>]+>/g, ' ')})`);
  step(1); const jump = [0, 1].map(i => { let hi = 0; for (let k = 0; k < 60; k++) { step(1 / 60); hi = Math.max(hi, G3.players[i].root.position.y); } return hi; });
  assert(jump.every(h => h > 0.2) && G3.players[0].root.position.x < -0.5 && G3.players[1].root.position.x > 0.5, `결과에서 둘이 나란히 기뻐함 (폴짝 ${jump.map(h => h.toFixed(2)).join(' · ')}m)`);
  assert(ST.coopBest(false) === 52 && ST.coopBest(true) === 0, '기록이 남음 (아이 도움 기록은 따로)');
  // 한 번 더: 지난 기록에 도전 → 넘는 순간 알림. 아이 도움을 쓰면 따로 셈
  ST.startMatch(true); assert(/최고 기록 52번에 도전/.test(G.msg.sub) && G.server === 1 && G.runs.length === 0, `다시 하면 지난 기록에 도전 (${G.msg.sub}) · 첫 서브는 번갈아`);
  spoken.length = 0; let tops = 0, was = null; ball(k => (k < 60 ? 0 : null), { spy: () => { if (G.yay && G.yay !== was) { was = G.yay; if (G.yay.text === '새 기록!') tops = tops || G.rally; } } });
  assert(tops >= 53 && tops <= 54 && spoken.filter(t => t === '새 기록!').length === 1, `기록을 넘는 순간 한 번만 알림 (${tops}번째)`);
  next(); S.help = [true, false]; ball(k => (k < 2 ? 0 : null)); next(); ball(() => null); next();
  assert(G.state === 'matchEnd' && G.aid && ST.coopBest(true) === 62 && ST.coopBest(false) === 60 && /아이 도움/.test(el('resBody').innerHTML), `도중에 아이 도움을 켜면 그때부터는 도움 기록으로 (${ST.coopBest(true)} · ${ST.coopBest(false)})`);
  // 도중에 그만둬도 넘은 기록은 남음 · 한 번도 못 이으면 달래 줌
  S.help = [false, false]; ST.startMatch(); ball(k => (k < 65 ? 0 : null)); ST.pause(); ST.toMenu(); assert(ST.coopBest(false) === 65, `공 하나 치고 그만둬도 새 기록이 남음 (${ST.coopBest(false)})`);
  ST.startMatch(); for (let k = 0; k < 3; k++) { ball(() => null); next(); } assert(/괜찮아요/.test(el('resTitle').textContent) && /최고 기록 65번/.test(el('resBody').innerHTML) && !/새 기록/.test(el('resBody').innerHTML), `한 번도 못 이으면 (${el('resTitle').textContent})`);
  // 만점: 공 하나로 백 번이면 그 공은 끝
  S.help = [false, false]; ST.startMatch(); const full = ball(() => 0);
  assert(full === 100 && G.msg.text === '100번!' && /만점/.test(G.msg.sub) && next() === 'serve', `백 번이면 만점, 다음 공으로 (${G.msg.text} ${G.msg.sub})`);
  // 혼자: CPU가 안 놓치고 받아 줌
  S.mode = 'cpu'; S.cpuLevel = 0; ST.startMatch(); const solo = [ball(() => 0)]; next(); solo.push(ball(() => 0)); next(); solo.push(ball(k => (k > 30 ? null : 0)));
  assert(solo[0] === 100 && solo[1] === 100 && solo[2] >= 31 && solo[2] <= 32, `혼자면 CPU 짝꿍이 끝까지 받아 줌 (${solo.join(' · ')})`);
  next(); assert(/^모두 \d+번!/.test(el('resTitle').textContent) && ST.coopBest(false) === solo.reduce((a, b) => a + b, 0), `혼자 기록도 따로 (${el('resTitle').textContent})`);
  // 두 번 이어서 일찍 놓치면 아이 도움이 있다고
  S.mode = '2p'; ST.startMatch(); ST.gfx.toast = null; for (let k = 0; k < 2; k++) { ball(q => (q % 2 === (k ? 0 : 1) ? null : 0)); next(); } const told = ST.gfx.toast && ST.gfx.toast.text; ball(() => null); next();
  assert(/P1이 어려워하면/.test(told || ''), `한 사람이 두 번 일찍 놓치면 아이 도움을 알려 줌 (${told})`);
  // 끝나면 보통 경기로: 규칙이 남지 않음
  S.gamesToWin = 1; ST.toMenu(); assert(!G.coop && ST.players.every(p => p.speed === 4.4), '메뉴로 가면 시범 경기는 보통 규칙');
  ST.startMatch(); assert(!G.coop && G.msg.text === '경기 시작!', '다음 경기는 보통 경기'); assert(ST.countKo(20) === '스무' && ST.countKo(7) === '일곱' && ST.countKo(123) === '백스물세', '세는 말 (스무 · 일곱 · 백스물세)');
  el('gwHint'); S.gamesToWin = 0; ST.toMenu(); assert(/함께 세요\. 최고 100번!/.test(el('gwHint').textContent), `메뉴에도 최고 기록 (${el('gwHint').textContent})`);
  N.store.get = get; N.store.set = set; Object.assign(S, keep); ST.toMenu(); flush();
}

// 25) 스티커북 (shared/stickers.js): 사람이 해낸 순간에만, 해낸 사람 것으로. 시범 경기나 CPU가 한 일로는 안 붙음
{
  const S = ST.settings, N = sandbox.Nolja, keep = JSON.parse(JSON.stringify(S)), was = N.stickers, got = [], get = N.store.get, set = N.store.set; N.store.get = (k, d) => d; N.store.set = noop;
  let mute = true; N.stickers = { give(id, who) { if (!mute || id !== 't-winner') got.push(`${id} ${who}`); return true; }, look(loud, who = -1) { got.push(`기록 ${who}`); return 0; } };   // 위너는 공이 끝날 때마다 나올 수 있어서 따로 봄
  const tick = () => { now += 1 / 60; ST.update(); }, seen = () => [...new Set(got.splice(0))].sort().join(' · ');
  // 공 하나. off(누가, 몇 번째): 박자를 얼마나 어긋나게 칠지 (판정 창의 몇 배 · null이면 안 침)
  const point = (off, on) => { let i = 0; const st = G.state; while (G.state === 'pointEnd' && i++ < 300) tick(); while (G.state === 'serve' && i++ < 1200) { if (!ST.isCPU(G.server) && ST.T() - G.stateT > 0.6) { if (G.serveStage === 'ready') ST.emitSwing(G.server, 0.5, now); else if (ST.T() >= G.toss.t0 + ST.TOSS.top + lat()) ST.emitSwing(G.server, 0.6, now); } tick(); }
    while (G.state === 'rally' && i++ < 60 * 400) { const s = G.shot; if (on) on(s); if (!s.resolved && !ST.isCPU(s.receiver) && !s.asked) { const o = off(s.receiver, G.rally); if (o !== null && ST.T() >= s.hit.t + lat() + o * s.W) { s.asked = true; ST.emitSwing(s.receiver, 0.6, now); } } tick(); } return seen(); };
  const start = more => { Object.assign(S, { mode: '2p', gamesToWin: 2, cpuLevel: 1, help: [false, false] }, more); ST.startMatch(); got.length = 0; return G.server; }, none = () => null, flat = n => (p, k) => (k < n ? 0.3 : null);
  ST.toMenu(); got.length = 0; step(300, { render: false }); const demo = seen(); assert(G.demo && demo === '', `시범 경기 5분 동안 아무것도 안 붙음 (${demo || '없음'})`);
  let a = start(); const ace = point(none); assert(ace === `t-ace ${a}`, `상대가 못 받은 서브 = 번개 서브 (${ace})`);
  a = start(); const rough = point(flat(3)), nice = point((p, k) => (k < 3 ? 0 : null)); assert(rough === '' && nice === 't-nice 0 · t-nice 1', `박자가 맞아야 나이스 샷, 친 사람 것으로 (${nice})`);
  start(); let by = -1; const smash = point(flat(2), s => { if (G.rally === 2) { s.kind = 'smash'; by = s.hitter; } }); assert(by >= 0 && smash === `t-smash ${by}`, `스매시로 점수를 내면 (${smash})`);
  start(); const back = point(flat(4), s => { if (G.rally === 2) s.kind = 'smash'; }); assert(back === '', '스매시를 상대가 받아 내면 아직');
  start(); const long = point(flat(18)); assert(long === 't-rally -1', `열다섯 번 넘게 이어지면 둘이 함께 받음 (${long})`); start(); assert(point(flat(14)) === '', '열네 번은 아직');
  start(); const sp = point((p, k) => (k < 10 ? 0 : null)); assert(/t-special [01]/.test(sp) && !/t-rally/.test(sp), `랠리 뒤의 필살 샷 (${sp})`);
  start({ gamesToWin: 0 }); const few = point(flat(59)), sixty = point(flat(3)); assert(few === 't-rally -1' && sixty === 't-team -1', `함께 랠리는 모두 더해 예순 번째에 (${few} → ${sixty})`); start({ gamesToWin: 0 }); const full = point(flat(999)); assert(full === 't-hundred -1 · t-rally -1 · t-team -1', `공 하나로 백 번 (${full})`);
  // 어려움을 이기기: 게임 포인트에서 CPU가 안 치게 해서
  const last = (level, mine, lost1 = 0) => { start({ mode: 'cpu', gamesToWin: 1, cpuLevel: level }); G.points = mine ? [3, lost1] : [0, 3]; const more = []; for (let k = 0; k < 5 && G.points[0] + G.points[1] && G.state !== 'matchEnd'; k++) { more.push(...point(mine ? flat(9) : none, () => { if (mine) G.cpuSwing = null; }).split(' · ')); got.push('.'); for (let j = 0; G.state === 'pointEnd' && j < 300; j++) tick(); } const s = seen(); let i = 0; while (G.state === 'pointEnd' && i++ < 300) tick(); return `${G.state} ${G.winner} ${[...new Set([...more, ...s.split(' · '), ...got.splice(0)])].filter(q => /champ|love/.test(q)).join()}`; };
  const hard = last(2, true, 1), mid = last(1, true, 1), lost = last(2, false), love = last(1, true); assert(love === 'matchEnd 0 t-love -1', `한 점도 안 주고 따면 러브 게임 (${love})`); assert(hard === 'matchEnd 0 t-champ -1' && mid === 'matchEnd 0 ' && lost === 'matchEnd 1 ', `CPU '어려움'을 이겼을 때만 코트의 왕 (${[hard, mid, lost].join(' / ')})`);
  start({ mode: 'cpu', cpuLevel: 2 }); let cpu = '', bad = 0; for (let k = 0; k < 6 && G.state !== 'matchEnd'; k++) { const r = point(flat(12)); if (/t-(nice|special)/.test(r) || /t-smash/.test(r) && G.shot.hitter !== 0) bad++; cpu += r + ' '; } assert(!bad, `CPU가 잘 친 것은 안 셈 (${cpu.trim() || '없음'})`);
  mute = false; const far = who => { start(); let by = -1; const got1 = point(flat(4), s => { if (G.rally === 4) { by = s.hitter; s.reachable = who; } }); return [got1, by, G.log[G.log.length - 1].text]; }, win = far(false), miss = far(true); assert(win[2] === '위너!' && win[0] === `t-winner ${win[1]}` && miss[2] === '늦음!' && !miss[0], `상대가 못 따라갈 곳으로 치면 위너, 상대가 안 친 것은 아님 (${win[0]} · ${miss[2]})`);
  N.stickers = undefined; start(); point((p, k) => (k < 3 ? 0 : null)); assert(errors.length === 0, '스티커북 파일을 못 받았어도 경기는 그대로');
  N.stickers = was; N.store.get = get; N.store.set = set; Object.assign(S, keep); ST.toMenu(); for (let i = 0; i < 40; i++) tick();
}

// 26) 스매시 찬스: 살살 띄운 로브는 받는 사람이 앞으로 뛰어들어 튀기 전에 머리 위에서 받음 → 세게 내리치면 스매시. 예전엔 로브까지 1m쯤 못 미치고 튄 공도 3cm가 모자라서, 넣어 놓고도 한 번도 안 나왔음
{
  const S = ST.settings, N = sandbox.Nolja, keep = JSON.parse(JSON.stringify(S)), was = N.stickers, got = []; N.stickers = { give: (id, who) => got.push(`${id} ${who}`), look: () => 0 };
  const tick = () => { now += 1 / 60; ST.update(); }, start = more => { Object.assign(S, { mode: '2p', gamesToWin: 3, cpuLevel: 1, help: [false, false] }, more); ST.startMatch(); got.length = 0; };
  // 공 하나. how(누가, 몇 번째 친 공 다음인지) → [세기, 박자] 또는 null. seen(공): 새 공이 날아갈 때마다 · each(): 장면마다
  const point = (how, seen = noop, each = noop) => { let i = 0, last = null; while (G.state === 'pointEnd' && i++ < 300) tick(); while (G.state === 'serve' && i++ < 1200) { if (!ST.isCPU(G.server) && ST.T() - G.stateT > 0.6) { if (G.serveStage === 'ready') ST.emitSwing(G.server, 0.5, now); else if (ST.T() >= G.toss.t0 + ST.TOSS.top + lat()) ST.emitSwing(G.server, 0.6, now); } tick(); }
    while (G.state === 'rally' && i++ < 9000) { const s = G.shot; if (s !== last) { last = s; seen(s); } if (!s.resolved && !ST.isCPU(s.receiver) && !s.asked) { const h = how(s.receiver, G.rally); if (h && ST.T() >= s.hit.t + lat() + h[1] * s.W) { s.asked = true; ST.emitSwing(s.receiver, h[0], now); } } tick(); each(); if (ST.T() < s.hit.t) s.near = Math.hypot(ST.players[s.receiver].x - s.stand.x, ST.players[s.receiver].y - s.stand.y); } return G.log[G.log.length - 1]; };
  const lobs = [], smashes = []; let told = 0, won = 0;
  for (let k = 0; k < 12; k++) { start(); let lob = null; const off = [-0.6, -0.3, 0, 0.3, 0.6][k % 5], end = point((p, n) => (n < 1 + k % 3 ? [0.6, 0] : n === 1 + k % 3 ? [0.1, off] : n === 2 + k % 3 ? [0.9, k % 2 ? 0.5 : -0.5] : null), s => { if (s.kind === 'lob') { lob = s; lobs.push(s); if (ST.players[s.receiver].flash === '스매시 찬스!') told++; } if (s.kind === 'smash') smashes.push(s); }); if (lob && end.winner === lob.receiver && got.includes(`t-smash ${lob.receiver}`)) won++; }
  assert(lobs.length === 12 && lobs.every(s => s.reachable && s.hit.z >= 1.9 && s.hit.z <= 2.31 && s.hit.t < s.t0 + s.T1), `로브가 뜨면 뛰어들어 튀기 전에 머리 위에서 (12번 중 ${lobs.filter(s => s.hit.t < s.t0 + s.T1).length}번 · 높이 ${lobs.map(s => s.hit.z.toFixed(1)).join(' ')}m)`);
  assert(lobs.every(s => s.near < 0.15), `칠 순간에는 그 자리에 가 있음 (가장 먼 ${Math.max(...lobs.map(s => s.near)).toFixed(2)}m)`);
  { start(); let lob = null, top = 0, when = 9, run = 0; point((p, n) => (n < 3 ? [[0.6, 0.1, 0.9][n], 0] : null), s => { if (s.kind === 'lob') lob = s; }, () => { if (!lob || ST.T() > lob.hit.t + 0.5) return; ST.render(); const y = G3.players[lob.receiver].root.position.y, d = ST.T() - lob.hit.t; if (Math.abs(d) > 0.28) run = Math.max(run, y); if (y > top) { top = y; when = d; } }); assert(top > 0.4 && top < 0.5 && Math.abs(when) < 0.04 && run < 0.06, `공이 오는 순간에 맞춰 폴짝 (발 높이 ${top.toFixed(2)}m, ${when.toFixed(2)}초 · 뛰어가는 동안은 ${run.toFixed(2)}m)`); }
  assert(smashes.length === 12 && smashes.every(s => s.speed > 112 && !s.out && s.netT == null), `세게 치면 스매시: 안 나가고 안 걸리고 빠르게 (${smashes.length}번 · 시속 ${Math.min(...smashes.map(s => s.speed)).toFixed(0)}~${Math.max(...smashes.map(s => s.speed)).toFixed(0)}km)`); assert(won === 12, `스매시로 점수를 내면 스티커 (${won}번)`);
  start(); let soft = []; point((p, n) => (n < 5 ? [[0.6, 0.1, 0.35][n] || 0.6, 0] : null), s => soft.push(s.kind)); assert(soft[2] === 'lob' && soft[3] === 'drive' && !soft.includes('smash'), `살살 치면 스매시가 아니라 그냥 넘김 (${soft.join(' → ')})`);
  // CPU: 쉬움은 아이에게 스매시를 안 함, 보통부터는 함. 함께 랠리는 예전 그대로 (알림도 없음)
  const cpu = level => { let n = 0, hard = 0; for (let k = 0; k < 24; k++) { start({ mode: 'cpu', cpuLevel: level }); point((p, n) => [n < 4 ? 0.12 : 0.6, 0], s => { if (s.hitter === 0 && s.kind === 'lob' && s.hit.z > 1.9 && G.cpuSwing) { n++; if (G.cpuSwing.pow >= 0.5) hard++; G.cpuSwing = null; } }); } return [n, hard]; };
  const e = cpu(0), m = cpu(1); assert(e[0] >= 15 && e[1] === 0 && m[0] >= 15 && m[1] > m[0] * 0.5, `CPU 쉬움은 스매시를 안 하고 보통부터 함 (머리 위 공 ${e[0]}번 중 ${e[1]}번 · ${m[0]}번 중 ${m[1]}번)`);
  start({ gamesToWin: 0 }); let co = 0, coLob = 0; point((p, n) => (n > 30 ? null : [n % 3 ? 0.6 : 0.1, 0]), s => { if (s.kind === 'lob') coLob++; if (/찬스/.test(ST.players[0].flash + ST.players[1].flash)) co++; }); assert(coLob > 5 && co === 0, `함께 랠리에서는 '스매시 찬스!'라고 부추기지 않음 (로브 ${coLob}번)`);
  // 아무 세기로나 치는 둘: 놀다 보면 자연스럽게 나옴
  let n = 0, hi = 0, sm = 0; start(); for (let k = 0; k < 40; k++) { if (G.state === 'matchEnd') start(); point(() => [0.1 + testMath.random() * 0.9, (testMath.random() - 0.5) * 1.4], s => { if (s.kind === 'lob') { n++; if (s.hit.z > 1.9) hi++; } if (s.kind === 'smash') sm++; }); } assert(hi > n * 0.5 && sm >= 4, `아무 세기로나 주고받는 40점 동안 로브 ${n}번 → 찬스 ${hi}번 → 스매시 ${sm}번`);
  assert(errors.length === 0, '스매시를 주고받는 동안 오류 없음'); N.stickers = was; Object.assign(S, keep); ST.toMenu(); for (let i = 0; i < 40; i++) tick();
}

// 16) 조이콘 자리 (가짜 WebHID): 하나가 끊겨도 남은 조이콘 자리는 그대로 · 못 열면 오류를 알려주고 목록에서 빠짐
// ---------- 경기장: 구경꾼 · 심판 · 볼키즈 · 꽃가루 (stadium.js) ----------
{
  const D = G3.stadium, F = D.fans, seats = F.mesh.geometry.attributes.aP, C = ST.C, U = D.uni; let inside = 0, low = 0; for (let i = 0; i < seats.count; i++) { const x = seats.getX(i), z = seats.getZ(i); if (Math.abs(x) < 10 && z > -(C.len + 6.2)) inside++; if (seats.getY(i) < 1) low++; }
  assert(F.full > 1000 && !inside && !low, `구경꾼 ${F.full}명이 모두 공이 튕기는 울타리 밖 관중석에 앉음`);
  const q0 = ST.gfx.level, at = {}; for (const lv of ['high', 'mid', 'low', 'lowest']) { ST.applyQuality(lv); at[lv] = [F.mesh.geometry.instanceCount, !!F.mesh.material.defines.SOFT, F.mesh.material.alphaToCoverage]; }
  assert(at.high[0] === F.full && at.mid[0] === F.full && at.low[0] < F.full * 0.7 && at.lowest[0] < at.low[0] && at.mid[1] && at.mid[2] && !at.low[1] && !at.low[2], `그래픽을 낮추면 구경꾼을 줄임 (${Object.values(at).map(a => a[0]).join(' → ')})`); ST.applyQuality(q0);

  // 점수가 난 편이 더 신나 하고, 심판은 그쪽 날개를 듦. 볼키즈는 공을 주우러 갔다가 다음 랠리 전에 돌아옴 (네트는 안 뚫음)
  const S = ST.settings; S.mode = '2p'; S.gamesToWin = 3; ST.startMatch(); G.forceCPU = [true, true]; ST.startServe();
  const wins = [0, 0], loud = [0, 0], wing = [0, 0]; let was = '', seen = false, trips = 0, reached = 0, away = 0, crossed = 0, near = 99, went = false, party = 0;
  step(200, { each: () => {
    const s = G.state, w = G.log.length ? G.log[G.log.length - 1].winner : -1, since = ST.T() - G.stateT, c = U.uCheer.value;
    if (s === 'pointEnd' && was !== s) { wins[w]++; near = 99; went = seen = false; }
    if (s === 'pointEnd' && since > 0.6 && !seen) { seen = true; if ((w ? c.y : c.x) > 0.35 && (w ? c.x : c.y) < 0.2) loud[w]++; const up = D.judge.wings.map(m => Math.abs(m.rotation.x)); if (up[w ? 0 : 1] > 1 && up[w ? 1 : 0] < 0.3) wing[w]++; }
    if (s === 'pointEnd') { const k = D.kids.find(v => v.go); if (k) { went = true; const b = ST.ballPos(G.shot, ST.T()); near = Math.min(near, Math.hypot(k.x - b.x, k.z + b.y)); } }
    if (s === 'serve' && was === 'pointEnd' && went) { trips++; if (near < 0.6) reached++; }
    if (s === 'rally' && was !== s && D.kids.some(k => Math.hypot(k.x - k.home[0], k.z - k.home[1]) > 0.5)) away++;
    if (D.kids.some(k => Math.abs(k.z + C.net) < 0.2 && Math.abs(k.x) < 6.4)) crossed++; if (D.rain.visible && s !== 'matchEnd') party++; was = s;
  } });
  assert(wins[0] > 1 && wins[1] > 1 && loud.join() === wins.join() && wing.join() === wins.join(), `점수가 난 쪽 구경꾼이 신나고 심판이 그쪽을 가리킴 (P1 ${wins[0]}점 · P2 ${wins[1]}점)`);
  assert(trips > 2 && reached >= trips * 0.8 && !away && !crossed, `볼키즈가 공을 주우러 ${trips}번 나가 ${reached}번 닿고, 다음 랠리 전에 제자리로`);
  // 모두가 공을 봄: 공이 오가면 심판의 고개도 따라 돎
  let lo = 9, hi = -9; ST.startMatch(); G.forceCPU = [true, true]; ST.startServe(); step(40, { each: () => { if (G.state === 'rally') { lo = Math.min(lo, D.judge.head.rotation.y); hi = Math.max(hi, D.judge.head.rotation.y); } } });
  assert(lo < -0.4 && hi > 0.4 && Math.abs(U.uBall.value.x) < 11, `심판이 공을 따라 고개를 돌림 (${lo.toFixed(1)} ~ ${hi.toFixed(1)})`);
  // 꽃가루는 경기가 끝났을 때만
  G.games = [S.gamesToWin, 0]; G.gameWon = 0; G.state = 'pointEnd'; G.stateT = ST.T() - 9; step(0.5); const rain = D.rain.visible && G.state === 'matchEnd'; step(8); const still = D.rain.visible; ST.startMatch(); step(0.2);
  assert(rain && still && !D.rain.visible && !party, '이기면 꽃가루가 내리고, 새 판을 시작하면 그침'); G.forceCPU = null; ST.toMenu(); step(0.5); const f = sceneFinite(); assert(!f.bad, `경기장까지 모두 멀쩡한 자리 ${f.where}`);
}

// ---------- 그림: 가짜 그래픽 장치로 네 단계 모두 그려 봄 (셰이더에 안 준 값 · 없는 점 · 쌓이는 것) ----------
{
  const FAKE = require('./fake.js'), X = FAKE.page({ flag: '__ST_HEADLESS', draw: true, seed: 7 }); X.sb.speechSynthesis = { cancel: noop, speak: noop }; X.sb.SpeechSynthesisUtterance = function () {}; X.els.hud = Object.assign(X.mk('hud'), FAKE.paper(1920, 1080)); X.load(files.map(f => new vm.Script(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f })));
  const N = X.sb.__ST, gpu = X.gpu, run = sec => { for (let i = 0; i < Math.round(sec * 20); i++) { FAKE.CLOCK.now += 1 / 20; N.update(); N.render(); } }, odd = () => gpu.bad.slice(0, 4).join(' / ') || X.errors.slice(0, 2).join(' / '), size = () => ['geo', 'mat', 'tex'].map(k => gpu.live[k].size).join('/'), many = [];
  run(2); const menu = odd(); N.openSelect(); run(0.6); N.selMove(0, 1); N.selMove(1, 1); run(0.4); N.settings.mode = '2p'; N.startMatch(); N.game.forceCPU = [true, true]; N.startServe();
  for (const lv of ['high', 'mid', 'low', 'lowest', 'high', 'low', 'high']) { N.applyQuality(lv); gpu.calls = gpu.tris = 0; run(4); many.push(gpu.calls + '·' + Math.round(gpu.tris / 1000)); }
  N.game.games = [N.settings.gamesToWin, 0]; N.game.gameWon = 0; N.game.state = 'pointEnd'; N.game.stateT = N.T() - 9; run(3); const a = size(); for (let i = 0; i < 4; i++) { N.startMatch(); run(0.3); N.toMenu(); run(0.3); N.applyQuality(i % 2 ? 'high' : 'low'); run(0.3); } const b = size();
  assert(!menu && !odd() && N.game.demo && a === b, `메뉴 · 고르기 · 네 단계 경기 · 시상을 모두 그림 (그리기·세모 천 개 ${many.join(' ')} · 쌓임 ${a} → ${b}) ${odd()}`);
}

const finishChecks = () => {
  assert(errors.length === 0, '전체 예외 없음' + (errors[0] ? ' — ' + errors[0] : ''));
  assert(draw.nan === 0, '전체 HUD NaN 없음');
};
(async () => {
  const J = ST.joycon, hid = {};
  const dev = (name, failOpen) => ({ vendorId: 0x057e, productId: 0x2007, productName: name, opened: false,
    open() { if (failOpen) return Promise.reject(new Error('busy')); this.opened = true; return Promise.resolve(); },
    addEventListener: noop, sendReport: () => Promise.resolve() });
  sandbox.navigator.hid = { addEventListener: (n, f) => { hid[n] = f; }, getDevices: () => Promise.resolve([]), requestDevice: () => Promise.resolve(hid.pick || []) };
  const keep = J.supported;
  J.supported = true; J.single = false; J.swapped = false; J.list.length = 0;
  J.start();
  const slots = () => J.list.map(j => `${j.device.productName}:P${j.player + 1}`).join(' ');
  hid.connect({ device: dev('A') }); hid.connect({ device: dev('B') });
  const s1 = slots();
  hid.disconnect({ device: J.list[0].device });
  const s2 = slots();
  hid.connect({ device: dev('A2') });
  const s3 = slots();
  assert(s1 === 'A:P1 B:P2' && s2 === 'B:P2' && s3 === 'B:P2 A2:P1', `조이콘 하나가 끊겨도 다른 조이콘 자리는 그대로, 다시 붙으면 빈자리로 (${s1} → ${s2} → ${s3})`);
  J.assign();
  assert(slots() === 'B:P2 A2:P1', `끊겼다 돌아온 뒤 경기를 새로 시작해도 P1·P2가 안 뒤바뀜 (${slots()})`);
  J.single = true; J.assign();
  assert(J.list.every(j => j.player === 0), '혼자 하는 모드: 모두 P1');
  J.single = false; J.assign();
  assert(slots() === 'B:P2 A2:P1', '둘이 하는 모드로 돌아오면 원래 자리');
  J.swapped = true; J.assign();
  assert(slots() === 'B:P1 A2:P2', 'P1 ↔ P2 바꾸기');
  J.swapped = false; J.assign();
  assert(slots() === 'B:P2 A2:P1', '다시 바꾸면 원래대로');
  // 둘 다 잠들었다가 P2 것이 먼저 깨도 P1·P2가 안 뒤바뀜 (조이콘은 L·R로 알아봄)
  J.list.length = 0; const kind = (name, pid) => Object.assign(dev(name), { productId: pid });
  const a1 = kind('왼', 0x2006), b1 = kind('오', 0x2007); hid.connect({ device: a1 }); hid.connect({ device: b1 });
  hid.disconnect({ device: a1 }); hid.disconnect({ device: b1 }); hid.connect({ device: kind('오', 0x2007) }); hid.connect({ device: kind('왼', 0x2006) });
  assert(slots() === '오:P2 왼:P1', `둘 다 끊겼다 P2 것이 먼저 돌아와도 원래 자리 (${slots()})`);
  // 조이콘 넷(두 벌): 셋째·넷째도 P1과 P2로 하나씩 (둘 다 P2로 몰리면 P1은 준비를 못 함)
  J.list.length = 0; J.single = true; for (const [n, pid] of [['왼1', 0x2006], ['오1', 0x2007], ['왼2', 0x2006], ['오2', 0x2007]]) hid.connect({ device: kind(n, pid) });
  const four = slots(); J.single = false; J.assign(); const two = slots(); J.assign(); J.swapped = true; J.assign(); const sw = slots(); J.swapped = false; J.assign();
  assert(J.list.length === 4 && [two, slots()].every(t => (t.match(/P1/g) || []).length === 2) && (sw.match(/P1/g) || []).length === 2 && two === slots(), `조이콘 넷이면 자리마다 둘씩, 경기를 새로 시작해도 그대로 (${four} → ${two})`);
  J.list.length = 0; hid.pick = [dev('X', true)];
  const r = await J.connect();
  assert(!r.ok && /열기 실패/.test(r.error) && J.list.length === 0, '조이콘을 못 열면 오류를 알려주고 목록에서 빠져 다시 연결할 수 있음');
  J.list.length = 0; J.supported = keep; delete sandbox.navigator.hid;
})().catch(e => assert(false, '조이콘 자리 테스트 예외 — ' + e)).then(finishChecks);
