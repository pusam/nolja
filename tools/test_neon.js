// 네온 드리프트 로직 시뮬레이션 테스트: 그림(WebGL) 없이 진짜 neon.js를 가짜 화면에서 돌림. 그림 코드(장면·차·불꽃)는 따로 가짜 그래픽 장치에 그려 봄
// 길 모양·달리기 규칙·컴퓨터 차·경기 흐름·기록·키보드·게임패드·조이콘·계기판·난이도(사람 흉내)·아이 도움·소리, 막 누르기를 확인.  실행: node tools/test_neon.js
//  test_all.js는 넷으로 나눠 동시에: node tools/test_neon.js a (규칙·흐름·입력·소리) · b (난이도: 처음인 사람·보통·아이 도움) · c (난이도: 잘하는 사람) · d (그림)
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..'), noop = () => {};
const files = ['shared/store.js', 'shared/audio.js', 'shared/joycon.js', 'shared/pads.js', 'games/neon/track.js', 'games/neon/drive.js', 'games/neon/hud.js', 'games/neon/neon.js'];
const drawn = ['gfx', 'land', 'cars', 'road', 'city', 'coast', 'aurora', 'scene', 'fx'].map(n => `games/neon/${n}.js`), read = f => new vm.Script(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });   // 그림 코드
const scripts = files.map(read), drawScripts = () => ['shared/vendor/three.min.js', ...files.slice(0, -2), ...drawn, ...files.slice(-2)].map(read);
console.log('문법 OK');
const part = process.argv[2] || '', on = p => !part || part === p;
let bad = 0, good = 0; const assert = (c, msg) => { if (!c) { bad++; process.exitCode = 1; console.log('❌ ' + msg); } else { good++; console.log('✅ ' + msg); } };
const near = (a, b, e) => Math.abs(a - b) <= e, deg = a => Math.sin(a * Math.PI / 180), rng = s => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };

// ---------- 가짜 소리 장치: 값이 NaN이거나 시간이 음수, 지수 변화가 0 이하면 기록 ----------
const sound = { nodes: 0, live: 0, bad: [] };
let clockNow = 1;
function param(name) { const p = { value: 0, cancelScheduledValues: () => p }, check = kind => (v, t) => { if (!Number.isFinite(v) || !Number.isFinite(t) || t < 0 || (kind === 'exp' && v <= 0)) sound.bad.push(`${name}.${kind}(${v}, ${t})`); return p; }; p.setValueAtTime = check('set'); p.linearRampToValueAtTime = check('lin'); p.exponentialRampToValueAtTime = check('exp'); p.setTargetAtTime = check('target'); return p; }
function node(params = []) { sound.nodes++; const n = { connect: x => x, disconnect: noop, start: (t = 0) => { sound.live++; if (!Number.isFinite(t) || t < 0) sound.bad.push('start ' + t); }, stop: (t = 0) => { sound.live--; if (!Number.isFinite(t) || t < 0) sound.bad.push('stop ' + t); } }; for (const k of params) n[k] = param(k); return n; }
class FakeAudio {
  constructor() { this.sampleRate = 8000; this.state = 'running'; this.destination = node(); this.t0 = clockNow; }
  get currentTime() { return Math.max(0, clockNow - this.t0); }
  createGain() { return node(['gain']); } createOscillator() { return node(['frequency', 'detune']); } createBiquadFilter() { return node(['frequency', 'Q', 'gain']); } createBufferSource() { return node(['playbackRate']); } createDynamicsCompressor() { return node(['threshold', 'ratio', 'attack', 'release', 'knee']); }
  createBuffer(ch, len, rate) { const d = new Float32Array(len); return { length: len, sampleRate: rate, duration: len / rate, getChannelData: () => d }; }
  resume() { this.state = 'running'; return Promise.resolve(); } suspend() { this.state = 'suspended'; return Promise.resolve(); }
}

// ---------- 가짜 그래픽 장치 ----------
//  그리라고 받은 것을 하나씩 살펴서 이상하면 bad에 적음: 망가진 숫자 · 셰이더에 적혔는데 안 준 값 · 없는 점 자료 · 배열 밖을 가리키는 번호. live는 아직 안 치운 모양·칠·그림 · list는 방금 그린 것들 (진짜처럼 화면 밖은 뺌)
function fakeGPU(THREE) {
  const eye = new THREE.Frustum(), PV = new THREE.Matrix4(), g = { bad: [], list: [], live: { geo: new Set(), mat: new Set(), tex: new Set() }, calls: 0, tris: 0, draws: 0 }, said = new Set(), shaders = new WeakMap(), looked = new WeakMap(), bad = m => { if (!said.has(m)) { said.add(m); g.bad.push(m); } }, hold = (k, o) => { if (!g.live[k].has(o)) { g.live[k].add(o); o.addEventListener('dispose', () => g.live[k].delete(o)); } };
  const fine = v => (v === null || v === undefined || typeof v === 'boolean' ? true : typeof v === 'number' ? Number.isFinite(v) : v.isTexture ? (v.onTarget || hold('tex', v), true) : v.elements ? v.elements.every(Number.isFinite) : Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v).every(fine) : ['x', 'y', 'z', 'w', 'r', 'g', 'b'].every(k => v[k] === undefined || Number.isFinite(v[k])));
  // 셰이더 글: 적어 둔 이름과 쓰는 이름이 맞나 · 괄호 짝 · smoothstep의 두 끝이 거꾸로가 아닌가 (거꾸로면 기기마다 다르게 나옴)
  const clean = (s, defs = {}) => { const on = [], out = []; for (const l of s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '').split('\n')) { const [, what, name] = /^\s*#(ifdef|ifndef|else|endif)\b\s*(\w*)/.exec(l) || []; if (what === 'else') on.push(!on.pop()); else if (what === 'endif') on.pop(); else if (what) on.push(name in defs === (what === 'ifdef')); else if (on.every(Boolean)) out.push(l); } return out.join('\n'); }, decl = (s, kind) => { const m = new Map(); for (const [, type, names] of s.matchAll(new RegExp(`\\b${kind}\\s+(?:(?:low|medium|high)p\\s+)?(\\w+)\\s+([^;]+);`, 'g'))) for (const n of names.split(',')) m.set(n.trim().replace(/\[.*/, ''), type); return m; };
  function shader(mat) {
    const V = clean(mat.vertexShader, mat.defines), F = clean(mat.fragmentShader, mat.defines), vu = decl(V, 'uniform'), fu = decl(F, 'uniform'), vv = decl(V, 'varying'), fv = decl(F, 'varying'), at = decl(V, 'attribute'); for (const [n, t] of fv) if (vv.get(n) !== t) bad(`셰이더: varying ${t} ${n}이 앞뒤가 다름`);
    for (const [s, u, v] of [[V, vu, vv], [F, fu, fv]]) {
      for (const [n] of s.matchAll(/\b[uv][A-Z]\w*\b/g)) if (!u.has(n) && !v.has(n) && !new RegExp(`\\b(?:float|int|bool|vec[234]|mat[234])\\b[^;(){}]*\\b${n}\\b`).test(s)) bad(`셰이더: ${n}을 적어 두지 않고 씀`);
      for (const [all, a, b] of s.matchAll(/smoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g)) if (+a >= +b) bad(`셰이더: ${all} 두 끝이 거꾸로`); for (const p of ['()', '{}', '[]']) if (s.split(p[0]).length !== s.split(p[1]).length) bad(`셰이더: ${p} 짝이 안 맞음 (${s.trim().slice(0, 60)})`);
    }
    return { uni: new Map([...vu, ...fu]), at: [...at.keys(), 'position', ...(/\bnormal\b/.test(V) ? ['normal'] : []), ...(/\buv\b/.test(V) ? ['uv'] : [])] };
  }
  g.Renderer = class {
    constructor({ canvas }) { Object.assign(this, { domElement: canvas, capabilities: { isWebGL2: true, getMaxAnisotropy: () => 16 }, extensions: { has: () => true }, info: { render: { calls: 0, triangles: 0 }, memory: {}, programs: [] }, autoClear: true, pr: 1 }); for (const k of ['setSize', 'setViewport', 'setScissor', 'setScissorTest', 'setClearColor', 'clear', 'dispose', 'forceContextLoss']) this[k] = noop; }
    getPixelRatio() { return this.pr; } setPixelRatio(v) { this.pr = v; } setRenderTarget(t) { if (t) { t.texture.onTarget = true; hold('tex', t); } }
    render(scene, cam) {
      const R = this.info.render; R.calls = R.triangles = 0; g.draws++; if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld(); if (!cam.parent && cam.matrixWorldAutoUpdate) cam.updateMatrixWorld(); if (!fine(cam.matrixWorld) || !fine(cam.projectionMatrix)) bad('카메라 자리가 망가짐'); eye.setFromProjectionMatrix(PV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); g.list = [];
      scene.traverseVisible(o => {
        if (!o.isMesh && !o.isLine && !o.isPoints || o.frustumCulled && !eye.intersectsObject(o)) return; const m = o.material, q = o.geometry; if (m.visible === false) return; hold('geo', q); hold('mat', m); const cut = Object.keys(m.defines || {}).join(); let sh = shaders.get(m); if (!sh || sh.cut !== cut) shaders.set(m, sh = Object.assign(m.isShaderMaterial ? shader(m) : { uni: new Map(), at: ['position'] }, { cut })); const label = `${o.name || m.type} [${[...sh.uni.keys()].slice(0, 5).join(' ')}]`;
        for (const k of sh.at) if (!q.attributes[k]) bad(`${label}: 점 자료 ${k}이 없음`); for (const [n, t] of sh.uni) { const v = m.uniforms[n]; if (!v) bad(`${label}: ${n} 값을 안 줌`); else if (/^sampler/.test(t) && !v.value) bad(`${label}: ${n}에 그림이 없음`); else if (!fine(v.value)) bad(`${label}: ${n} 값이 망가짐`); } if (!fine(o.matrixWorld)) bad(`${label}: 자리가 망가짐`);
        const P = q.attributes.position; if (!P) return; for (const k in q.attributes) { const a = q.attributes[k]; if (looked.get(a) === a.version) continue; looked.set(a, a.version); const l = a.array; if (l && l.BYTES_PER_ELEMENT === 4) for (let i = 0; i < l.length; i++) if (!Number.isFinite(l[i])) { bad(`${label}: 점 자료 ${k}에 망가진 숫자`); break; } }
        const I = q.index; if (I && looked.get(I) !== I.version) { looked.set(I, I.version); let top = 0; for (let i = 0; i < I.count; i++) if (I.array[i] > top) top = I.array[i]; if (top >= P.count) bad(`${label}: 없는 점 ${top}번을 가리킴`); } const n = Math.min(I ? I.count : P.count, q.drawRange.count) * (o.isInstancedMesh ? o.count : 1); if (n > 0) { R.calls++; R.triangles += n / 3; g.list.push(o); }
      }); g.calls = Math.max(g.calls, R.calls); g.tris = Math.max(g.tris, R.triangles);
    }
  };
  return g;
}
// 그림을 그리는 종이: 무엇을 그리라고 해도 받아 주기만 함
const paper = (w = 300, h = 150) => { const c = { width: w, height: h, style: {}, addEventListener: noop, setAttribute: noop }, img = (a, b, x, y) => ({ data: new Uint8ClampedArray((y === undefined ? a * b : x * y) * 4), width: y === undefined ? a : x, height: y === undefined ? b : y }), own = { canvas: c }, g = new Proxy(own, { get: (t, k) => (k in t ? t[k] : /ImageData$/.test(k) && !/^put/.test(k) ? img : k === 'measureText' ? s => ({ width: String(s).length * 20 }) : /Gradient$/.test(k) ? () => ({ addColorStop: noop }) : noop), set: (t, k, v) => { t[k] = v; return true; } }); c.getContext = () => g; return c; };

// ---------- 게임 한 벌 켜기 (난수·시계를 고정) ----------
function boot({ seed = 0x2468ace1, store = {}, audio = false, draw = false } = {}) {
  const els = {}, errors = [], events = {}, st = {}, M = Object.create(Math); M.random = rng(seed); for (const k in store) st['nolja.' + k] = JSON.stringify(store[k]);
  const mk = (id, many = {}) => {
    const cls = new Set(['pause', 'result', 'hidWarn', 'select'].includes(id) ? ['hidden'] : []), kids = {}, e = { id, style: { setProperty: noop }, dataset: {}, value: '', checked: false, textContent: '', innerHTML: '', tagName: 'DIV', hidden: false, addEventListener: noop, blur: noop, replaceWith: noop, prepend: noop, setAttribute: noop,
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); for (const c of v.split(/\s+/)) if (c) cls.add(c); }, classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : !!f; on ? cls.add(c) : cls.delete(c); return on; } },
      querySelector: s => kids[s] || (kids[s] = mk(s, many)), querySelectorAll: s => { const n = many[s] ? many[s](e) : 0; kids[s] = kids[s] || []; while (kids[s].length < n) { const k = mk(s, many); k.parentNode = mk('부모'); kids[s].push(k); } return kids[s].slice(0, n); } };
    return e;
  };
  // 계기판이 찾는 칸: 사람 수만큼의 화면(.nh) · 니트로 세 칸 · 지도의 차 점 여섯
  const hud = { '.nh': e => (e.innerHTML.match(/class="nh p/g) || []).length, '.nh-nitro u': () => 3, s: () => 6 }, el = id => els[id] || (els[id] = mk(id, id === 'neonHud' ? hud : {}));
  const courseBtns = ['0', '1', '2', 'cup'].map(c => { const b = mk('코스 단추'); b.dataset.course = c; return b; });   // 메뉴의 코스 단추 넷
  let pads = []; const raf = [], sb = { __ND_HEADLESS: !draw, Math: M, ...(audio ? { AudioContext: FakeAudio } : {}), document: { getElementById: el, createElement: t => (t === 'canvas' ? paper() : mk('')), querySelectorAll: s => (s === '#courseRow button' ? courseBtns : []), body: mk('body'), addEventListener: noop, documentElement: {}, fullscreenElement: null, hidden: false }, navigator: { getGamepads: () => pads }, performance: { now: () => clockNow * 1000 }, requestAnimationFrame: f => { if (f.name !== 'frame') raf.push(f); }, localStorage: { getItem: k => (k in st ? st[k] : null), setItem: (k, v) => { st[k] = String(v); } }, innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1, console: { log: noop, warn: noop, error: (...a) => errors.push(a.map(x => x && x.stack || String(x)).join(' ')) }, setTimeout: noop, setInterval: noop, clearTimeout: noop, clearInterval: noop, location: { protocol: 'https:' }, addEventListener: (n, f) => { (events[n] || (events[n] = [])).push(f); } };
  sb.window = sb; vm.createContext(sb); let gpu = null; for (const s of draw ? drawScripts() : scripts) { s.runInContext(sb); if (draw && !gpu) sb.THREE.WebGLRenderer = (gpu = fakeGPU(sb.THREE)).Renderer; }
  sb.Nolja.joycon.wheel = true;   // 페이지(neon-ui.js)처럼 조이콘을 가로로 쥐는 게임
  const N = sb.__ND, fire = (type, code, more) => { for (const f of events[type] || []) f({ code, key: code, repeat: false, preventDefault: noop, target: null, ...more }); };
  const X = { N, courseBtns, gpu, ND: sb.ND, TK: sb.ND.track, D: sb.ND.drive, JC: N.joycon, A: sb.Nolja.audio, sb, el, errors, st, events, setPads: p => { pads = p; }, down: c => fire('keydown', c), up: c => fire('keyup', c), tap: c => { fire('keydown', c); fire('keyup', c); }, open: id => !el(id).classList.contains('hidden'),
    step(dt = 1 / 60) { clockNow += dt; N.update(dt); N.hudFrame(); }, run(sec, each) { for (let k = Math.round(sec * 60); k > 0; k--) { X.step(1 / 60); if (each && each() === false) return true; } return false; }, until: (f, sec) => X.run(sec, () => !f()),
    paint(n = 1) { while (n--) for (const f of raf.splice(0)) f(clockNow * 1000); },   // 다음 그림 차례를 기다리던 일
    race(mode = '1p', more = {}) { Object.assign(N.settings, { mode, laps: 2, level: 1, help: [false, false], autoGas: true }, more); N.startRace(); X.until(() => N.game.state === 'race', 8); return N.cars; } };
  return X;
}
const joy = (kind = 'R', player = 0) => { const jc = { ok: true, kind, player, seat: player, accel: { x: 0, y: 0, z: 1 }, hold: 0, stick: { x: 2048, y: 2048 }, tilt: a => { jc.accel = { x: (kind === 'L' ? 1 : -1) * deg(a), y: 0, z: Math.cos(a * Math.PI / 180) }; } }; return jc; };
const pad = (index = 0, id = 'Xbox Wireless Controller (STANDARD GAMEPAD)') => { const p = { index, id, mapping: 'standard', connected: true, timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), set: (i, on) => { p.buttons[i].pressed = !!on; p.buttons[i].value = on ? 1 : 0; } }; return p; };

const Z = boot(), { ND, TK, D } = Z;

// ---------- 1. 길 ----------
if (on('a')) console.log('\n[1] 길 셋');
if (on('a')) ND.TRACKS.forEach((def, i) => {
  const t = TK.make(i), P = t.P, n = t.n, dist = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); let lo = 1e9, hi = 0, bend = 0, slope = 0, turn = 0, tight = 1e9;
  for (let j = 0; j < n; j++) { const q = (j + 1) % n, r = (j + 2) % n, d = dist(j, q); lo = Math.min(lo, d); hi = Math.max(hi, d); bend = Math.max(bend, Math.abs(t.k[j])); slope = Math.max(slope, Math.abs(P[q * 3 + 1] - P[j * 3 + 1]) / d); const a = Math.atan2(P[q * 3] - P[j * 3], P[q * 3 + 2] - P[j * 3 + 2]), b = Math.atan2(P[r * 3] - P[q * 3], P[r * 3 + 2] - P[q * 3 + 2]); turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)))); }
  // 멀리 떨어진 길끼리: 옆으로 벌어져 있거나 위아래로 지나감 (다리)
  for (let j = 0; j < n; j += 2) for (let q = j + 30; q < n; q += 2) { if (n - q + j < 30) continue; const flat = Math.hypot(P[j * 3] - P[q * 3], P[j * 3 + 2] - P[q * 3 + 2]), up = Math.abs(P[j * 3 + 1] - P[q * 3 + 1]); if (up < 5.5) tight = Math.min(tight, flat); }
  assert(near(t.len, 2650, 400) && lo > t.ds * 0.9 && hi < t.ds * 1.1 && turn < 0.16, `${def.name}: ${Math.round(t.len)}m, 끊긴 데 없이 이어짐 (칸 ${lo.toFixed(2)}~${hi.toFixed(2)}m, 한 칸에 많아야 ${(turn * 57.3).toFixed(1)}° 꺾임)`);
  assert(tight > t.W * 2 + 3 && bend * (t.W + 1) < 0.6 && slope < 0.14, `  길끼리 안 겹침 (같은 높이에서 가장 가까운 곳 ${Math.round(tight)}m) · 가장 급한 굽이 반지름 ${Math.round(1 / bend)}m · 비탈 ${Math.round(slope * 100)}%`);
  D.profile(t); const pace = Array.from(t.pace); assert(pace.every(v => v > 15 && v <= 90) && Math.min(...pace) < 63 && Math.max(...pace) > 80, `  굽이마다 줄이고 직선에서 밟을 만함 (낼 만한 빠르기 ${Math.round(Math.min(...pace) * 3.6)}~${Math.round(Math.max(...pace) * 3.6)}km/h)`);
  assert(def.song in { neon: 1, sunset: 1, frost: 1 } && t.pads.length >= 2 && t.pads.every(p => p.s >= 0 && p.s < t.len && Math.abs(p.d) < t.W - 2) && t.gates.length >= 2, `  부스트 발판 ${t.pads.length}개 · 네온 문 ${t.gates.length}개가 길 위에`);
});

// ---------- 2. 달리기 규칙 ----------
if (on('a')) console.log('\n[2] 달리기 규칙');
const flat = (k = 0) => { const n = 400, f = v => new Float32Array(n).fill(v), t = { n, ds: 3, len: n * 3, W: 9, k: f(k), bend: f(k), slope: f(0), line: f(0), bank: f(0), ramps: [], pads: [], gates: [], tunnels: [] }; D.profile(t); return t; };   // 곧은 길(또는 한결같은 굽이)
const solo = (m = 0, more = {}) => Object.assign(D.makeCar(0, m, 0), more), drive = (c, t, sec, ctl = {}, each) => { let now = c.now || 10; const ev = []; for (let i = 0; i < sec * 120; i++) { Object.assign(c.ctl, typeof ctl === 'function' ? ctl(c, i / 120) : ctl); now += 1 / 120; D.step([c], t, 1 / 120, now, ev); if (each) each(c, i / 120); } c.now = now; return ev; };
if (on('a')) {
  const line = flat(), tops = ND.CARS.map((_, m) => { const c = solo(m); drive(c, line, 25, { gas: true }); return c.v * 3.6; }), up = ND.CARS.map((_, m) => { const c = solo(m); let at = 0; drive(c, line, 12, { gas: true }, (q, t) => { if (!at && q.v > 50) at = t; }); return at; }), by = (k, l, s) => ND.CARS.every((a, i) => ND.CARS.every((b, j) => a.stat[k] <= b.stat[k] || (l[i] - l[j]) * s > 0));
  assert(Math.min(...tops) > 215 && Math.max(...tops) < 262 && by(0, tops, 1), `최고 속도 ${tops.map(v => Math.round(v)).join(' · ')}km/h: 표의 '최고 속도' 차례대로`);
  assert(up.every(t => t > 1.5 && t < 5) && by(1, up, -1), `시속 180까지 ${up.map(t => t.toFixed(1)).join(' · ')}초: '가속' 차례대로`);
  const c = solo(0, { v: 66, nitro: 3 }), ev = drive(c, line, 1.4, { gas: true, nitro: true }); assert(c.v * 3.6 > 285 && ev.filter(e => e.k === 'nitro').length === 1 && near(c.nitro, 2, 0.01), `니트로 한 칸으로 시속 ${Math.round(c.v * 3.6)}km`);
  const chain = solo(0, { v: 66, nitro: 3 }), ev2 = drive(chain, line, 8, { gas: true, nitro: true }); assert(ev2.filter(e => e.k === 'nitro').length === 3 && chain.nitro < 0.1, '꾹 누르고 있으면 세 칸이 이어서 나감'); const one = solo(0, { nitro: 0.9, v: 60 }); assert(!drive(one, line, 1, { nitro: true }).length, '한 칸이 다 안 찼으면 안 나감');
  const held = solo(0, { nitro: 2, v: 60 }); held.prev.held = true; const h1 = drive(held, line, 0.5, { nitro: true }), h2 = drive(held, line, 0.1, { nitro: false }), h3 = drive(held, line, 0.1, { nitro: true }); assert(!h1.length && !h2.length && h3.length === 1, '일시정지에서 누르던 버튼은 한 번 뗄 때까지 니트로가 안 나감');
  const turnOf = (v, st, sec = 0.6) => { const q = solo(0, { v }); q.steer = st; drive(q, line, sec, { steer: st, gas: true }); return q; }, slow = turnOf(30, 1), fast = turnOf(65, 1); assert(slow.d > 0.5 && turnOf(30, -1).d < -0.5 && slow.dir > fast.dir * 1.5, `오른쪽으로 꺾으면 오른쪽 · 빠를수록 크게 돔 (0.6초에 ${Math.round(slow.dir * 57)}° · ${Math.round(fast.dir * 57)}°)`);
  const drift = solo(0, { v: 60, nitro: 0 }), grip = solo(0, { v: 60, nitro: 0 }), bend = flat(1 / 90), keep = (c, t) => ({ steer: t < 0.05 ? 1 : Math.max(-0.85, Math.min(1, -0.05 * c.d - 2.5 * c.dir)), drift: true, gas: true });   // keep: 굽은 길 가운데를 지키며 미끄러짐
  drive(drift, line, 0.4, { steer: 1, drift: true, gas: true }); drive(grip, line, 0.4, { steer: 1, gas: true }); const nose = drift.slip; assert(drift.drift === 1 && drift.dir > grip.dir * 1.4 && nose > 0.3, `드리프트: 같은 빠르기에서 더 많이 돎 (0.4초에 ${Math.round(drift.dir * 57)}° · 안 하면 ${Math.round(grip.dir * 57)}°), 차 앞은 ${Math.round(nose * 57)}° 더 돌아 있음`);
  const fill = solo(0, { v: 60, nitro: 0 }); drive(fill, bend, 2, keep); assert(fill.drift === 1 && Math.abs(fill.d) < 5 && fill.nitro > 0.4 && fill.nitro < 0.9 && grip.nitro === 0 && fill.v * 3.6 > 170, `미끄러지는 동안 니트로가 참 (2초에 ${fill.nitro.toFixed(2)}칸, 길 가운데에서 ${Math.abs(fill.d).toFixed(1)}m, 시속 ${Math.round(fill.v * 3.6)}km)`);
  const mini = sec => { const q = solo(0, { v: 55 }); let e = drive(q, bend, sec, keep); e = e.concat(drive(q, bend, 0.05, { steer: 0, drift: false })); return (e.find(x => x.k === 'mini') || { p: 0 }).p; }; assert(mini(0.5) === 0 && mini(1.4) === 1 && mini(2.7) === 2, '드리프트를 오래 끌다 놓으면 부스트 (0.5초 없음 · 1.4초 작게 · 2.7초 크게)');
  const wall = help => { const q = solo(0, { v: 60, d: 6, dir: 0.5, help }); const e = drive(q, line, 0.5, { gas: true }); return { q, hit: e.filter(x => x.k === 'wall').length, v: q.v }; }, w = wall(false), wh = wall(true); assert(w.hit === 1 && Math.abs(w.q.d) <= 9 - D.K.EDGE + 0.01 && w.v > 60 * 0.68 && wh.v > w.v, `벽에 28°로 쿵: 튕겨 나와 계속 달림 (시속 216 → ${Math.round(w.v * 3.6)}km, 아이 도움이면 ${Math.round(wh.v * 3.6)}km)`);
  const same = [30, 60, 144].map(fps => { const X = boot({ seed: 5, store: { 'neon.mode': '1p' } }); X.race('1p'); const m = X.N.human(0); for (let i = 0; i < fps * 6; i++) { const q = i / fps; X.N.keys.clear(); if (q > 1 && q < 1.4) X.N.keys.add('KeyD'); if (q > 1.9 && q < 2.3) X.N.keys.add('KeyA'); X.step(1 / fps); } return m.s; }); assert(Math.max(...same) - Math.min(...same) < 3, `초당 30·60·144장이 같은 거리 (6초에 ${same.map(v => v.toFixed(1)).join(' · ')}m)`);
  // 자동 가속: 급한 굽이 앞에서 발을 뗌
  const tight = flat(1 / 48), lazy = solo(0, { v: 66 }), full = solo(0, { v: 66 }); drive(lazy, tight, 1.2, { gas: true, ease: true, steer: 1 }); drive(full, tight, 1.2, { gas: true, steer: 1 }); assert(lazy.v < full.v - 8, `자동 가속은 급한 굽이에서 저절로 살짝 늦춤 (시속 ${Math.round(lazy.v * 3.6)}km · 가속 버튼을 누르면 ${Math.round(full.v * 3.6)}km)`);
  // 앞차 꽁무니 · 스치기 · 부딪힘
  const pair = (a, b, sec = 1.2) => { const cs = [Object.assign(D.makeCar(0, 0, 0), a), Object.assign(D.makeCar(1, 0, 1), b)], ev = []; for (let i = 0, now = 10; i < sec * 120; i++) { now += 1 / 120; for (const q of cs) q.ctl.gas = true; D.step(cs, line, 1 / 120, now, ev); } return { cs, ev }; };
  const wake = pair({ s: 0, v: 62, nitro: 0 }, { s: 14, v: 62, nitro: 0 }, 2); assert(wake.ev.some(e => e.k === 'draft' && e.i === 0) && wake.cs[0].nitro > 0.12 && wake.cs[1].nitro === 0, `앞차 바로 뒤에 붙으면 니트로가 참 (2초에 ${wake.cs[0].nitro.toFixed(2)}칸)`);
  { const cs = [Object.assign(D.makeCar(0, 0, 0), { v: 62 }), Object.assign(D.makeCar(1, 0, 1), { s: 14, v: 62 })], ev = []; let off = 0, was = false; for (let i = 0, now = 10; i < 4.5 * 120; i++) { now += 1 / 120; Object.assign(cs[1], { s: cs[0].s + 14, v: cs[0].v, d: cs[0].d + (now % 1.2 < 0.1 ? 2 : 0) }); for (const q of cs) q.ctl.gas = true; D.step(cs, line, 1 / 120, now, ev); if (was && !cs[0].draftOn) off++; was = cs[0].draftOn; }
    const n = ev.filter(e => e.k === 'draft' && e.i === 0).length; assert(off >= 2 && n === 1, `앞차가 흔들려 바람이 잠깐 끊겨도 한 번만 알림 (끊긴 것 ${off}번 · 알림 ${n}번)`); }
  const pass = pair({ s: 0, d: 0, v: 68, nitro: 0 }, { s: 6, d: 2.4, v: 52, nitro: 0 }); assert(pass.ev.filter(e => e.k === 'near').length === 1, '아슬아슬하게 스쳐 지나가면 한 번만 "아슬아슬!"');
  const rear = pair({ s: 0, v: 68 }, { s: 6, v: 45 }, 0.8), side = pair({ s: 0, d: -1.6, dir: 0.12, v: 60 }, { s: 0.5, d: 1, v: 60 }, 0.6), fin = r => r.cs.every(c => [c.s, c.d, c.v, c.dir].every(Number.isFinite)); assert(fin(rear) && fin(side) && rear.ev.some(e => e.k === 'bump') && rear.cs[1].v > 45 && rear.cs[1].s - rear.cs[0].s > 3.5 && side.cs[1].d - side.cs[0].d > 1.8, '뒤에서 받으면 앞차가 밀려 나가고, 옆으로 부딪히면 서로 떨어짐 (겹치지 않음)');
}

// ---------- 3. 컴퓨터 차 ----------
if (on('a')) console.log('\n[3] 컴퓨터 차 여섯 대');
if (on('a')) for (const course of [0, 1, 2]) {
  const X = boot({ seed: 11 + course, store: { 'neon.course': course } }), { N } = X; X.race('1p', { course, level: 1 }); const me = N.human(0); me.auto = true; let walls = 0, slow = 0, out = 0; const w0 = new Map(); X.run(150, () => { for (const c of N.cars) { if (c.wallT !== w0.get(c)) { w0.set(c, c.wallT); if (c.wallT > 0) walls++; } if (N.game.state === 'race' && N.T() - N.game.goT > 5 && c.v < 12) slow++; if (Math.abs(c.d) > N.tr.W - 1) out++; } return N.game.state !== 'result'; });
  const t = N.cars.map(c => (c.done ? c.finishT / 2 : c.laps[0])); assert(N.game.state === 'result' && t.every(Number.isFinite) && Math.min(...t) > 33 && Math.max(...t) < 52, `${ND.TRACKS[course].name}: 한 바퀴 ${Math.min(...t).toFixed(1)}~${Math.max(...t).toFixed(1)}초`); assert(walls <= 14 && !slow && !out && !X.errors.length, `  멈춰 서거나 길을 벗어나지 않음 (여섯 대가 두 바퀴에 벽 ${walls}번)`);
}

// ---------- 4. 경기 흐름 ----------
if (on('a')) console.log('\n[4] 메뉴 → 차 고르기 → 출발 → 결승 → 결과');
if (on('a')) {
  const X = boot({ store: { 'neon.mode': '2p', 'neon.laps': 2 } }), { N } = X, G = N.game, both = () => N.cars.filter(c => c.human >= 0);
  assert(X.open('menu') && G.demo && N.cars.length === 6 && N.cars.every(c => c.human < 0), '메뉴 뒤에서는 컴퓨터 차 여섯 대가 시범 경주'); const s0 = N.cars[0].s; X.run(1); assert(N.cars[0].s > s0 + 20 && !Object.keys(X.st).includes('nolja.neon.records'), '시범 경주는 기록에 안 남음');
  X.tap('Enter'); assert(G.state === 'select' && X.open('select') && !X.open('menu') && N.cars.length === 2, 'Enter = 차 고르기'); X.tap('Enter'); assert(N.sel[0].ready && N.sel[1].ready, 'Enter 한 번 더 = 둘 다 준비'); X.run(1.3); assert(G.state === 'countdown' && !X.open('select') && N.cars.length === 6 && both().length === 2, '1초 뒤 출발선으로: 사람 둘 + 컴퓨터 차 넷');
  const front = Math.max(...both().map(c => c.s)), cpu = N.cars.filter(c => c.human < 0).map(c => c.s); assert(cpu.every(s => s > front) && N.cars.every(c => c.s < 0) && new Set(N.cars.map(c => c.color)).size === 6, '사람은 맨 뒷줄에 나란히 · 여섯 대 색이 다 다름'); const start = N.cars.map(c => c.s); X.run(2); assert(N.cars.every((c, i) => c.s === start[i]), '출발 신호 전에는 안 움직임');
  X.until(() => G.state === 'race', 6); assert(near(G.stateT - G.goT, 0, 0.03), '3 · 2 · 1 · 출발!'); X.run(3); X.tap('Escape'); const t = N.T(), at = N.cars.map(c => c.s); X.run(1); assert(G.paused && X.open('pause') && N.T() === t && N.cars.every((c, i) => c.s === at[i]), 'Esc = 일시정지 (차도 시간도 멈춤)'); X.tap('Escape'); X.run(0.5); assert(!G.paused && !X.open('pause') && N.T() > t + 0.4, '다시 Esc = 이어서');
  for (const c of both()) c.auto = true; const done = X.until(() => G.state === 'result', 130), l = N.cars.filter(c => c.done), places = N.cars.map(c => c.place).sort().join(''); assert(done && places === '123456' && l.every(c => c.laps.length === 2 && near(c.laps[0] + c.laps[1], c.finishT, 1e-6)), '끝까지 달려 결과 화면: 1~6등이 하나씩, 두 바퀴 시간의 합 = 완주 시간');
  const list = X.el('resBody').innerHTML, wins = JSON.parse(X.st['nolja.versus']).wins.neon, ahead = both().sort((a, b) => a.place - b.place)[0].human; assert((list.match(/<li/g) || []).length === 6 && wins[ahead] === 1 && wins[1 - ahead] === 0 && /P[12] (우승|승리)/.test(X.el('resTitle').textContent), `성적판 여섯 줄 · 둘의 대결 1승 (${X.el('resTitle').textContent})`);
  X.tap('Enter'); assert(G.state === 'result', '결과가 막 떴을 땐 연타하던 버튼을 안 받음'); X.run(1.7); X.tap('Enter'); assert(G.state === 'countdown' && !X.open('result'), 'Enter = 한 판 더'); X.run(6); X.tap('Escape'); N.toMenu(); assert(X.open('menu') && G.demo && !X.open('pause'), '경주 설정으로'); assert(!X.errors.length, '오류 없음' + X.errors.slice(0, 1));
}
if (on('a')) {   // 결과에서 같은 차로 바로 다음 코스에
  const X = boot({ store: { 'neon.mode': '1p', 'neon.cars': [4, 1] } }), { N } = X, G = N.game, end = course => { X.race('1p', { course }); const c = N.human(0); for (const o of N.cars) if (o !== c) o.s = -300; Object.assign(c, { s: N.tr.len * 2 - 1, v: 60, d: 0, dir: 0, lapN: 1, lapAt: 40, laps: [40] }); X.until(() => G.state === 'result', 8); return X.el('btnNext'); };
  const b = end(2), name = b.textContent; b.onclick(); b.onclick(); const mid = [b.textContent, G.state]; X.paint(2); const got = [G.state, N.course, N.tr.index, N.settings.course, N.human(0).model, X.open('result')]; X.run(6); assert(name === '다음 코스 · 네온 시티' && mid.join() === '코스를 세우는 중…,result' && got.join() === 'countdown,0,0,0,4,false' && G.state === 'race' && !X.errors.length, `다음 코스: 오로라 고개 다음은 네온 시티, 차는 그대로 (${name})`);
  end(0).onclick(); N.toMenu(); X.paint(2); assert(X.open('menu') && G.demo && N.settings.course === 1 && N.course === 1, '다음 코스를 누르자마자 메뉴로 나가면 메뉴에 그대로');
}
if (on('a')) {   // 네온 컵: 코스 셋을 같은 여섯 대로 이어 달려 점수로 겨룸
  const X = boot({ seed: 5, store: { 'neon.mode': '2p', 'neon.laps': 2, 'neon.cars': [1, 3], 'neon.course': 2, 'neon.level': 1 } }), { N } = X, G = N.game, C = N.cup, el = X.el, hid = id => el(id).classList.contains('hidden'), wins = () => { const v = JSON.parse(X.st['nolja.versus'] || '{}').wins; return v && v.neon ? v.neon.join() : '없음'; }, rec = () => JSON.parse(X.st['nolja.neon.records'] || '{}'), big = () => { const b = el('neonHud').querySelector('.nh-big'); return `${b.querySelector('b').textContent}/${b.querySelector('i').textContent}`; }, looks = () => N.cars.map(c => c.model + c.color).join(' ');
  // 여섯 대를 정한 순서로 결승선에 들여보냄 (slots: 앞에서부터 차 번호. 0 = P1, 1 = P2)
  const end = slots => { X.until(() => G.state === 'race', 8); slots.forEach((i, k) => Object.assign(N.cars[i], { s: N.tr.len * 2 - 3 - k * 12, d: k % 2 ? 3 : -3, dir: 0, v: 50, slip: 0, steer: 0, drift: 0, boostT: 0, lapN: 1, lapAt: 40, laps: [40], best: 40 })); X.until(() => G.state === 'result', 12); return N.cars.map(c => c.place).join(''); }, next = () => { X.run(1.7); X.tap('Enter'); const t = el('btnAgain').textContent; X.paint(2); return t; };
  X.courseBtns[3].onclick(); X.paint(2); assert(N.settings.cup && N.course === 0 && G.demo && el('courseName').textContent === '네온 컵' && /세 코스를 2바퀴씩/.test(el('lapHint').textContent) && X.courseBtns.map(b => b.classList.contains('on')).join() === 'false,false,false,true', `메뉴에서 네온 컵을 고르면 첫 코스가 뒤에 보임 (${el('lapHint').textContent})`);
  X.tap('Enter'); X.tap('Enter'); X.run(1.3); const cast = looks(); assert(C.on && C.race === 0 && G.state === 'countdown' && N.course === 0 && big() === '네온 시티/네온 컵 1 / 3', `첫 코스부터 · 출발 전에 코스 이름 (${big()})`); X.run(2.1); assert(big() === '/', '코스 이름은 숫자를 세기 전에 사라짐');
  const p1 = end([2, 0, 3, 1, 4, 5]); assert(p1 === '241356' && C.pts.join() === '8,4,10,6,2,1' && el('resTitle').textContent === 'P1 2등 골인! +8점' && el('resEyebrow').textContent === 'NEON CUP · RACE 1 / 3' && wins() === '없음' && !/대결/.test(el('resBody').innerHTML), `등수 점수 10·8·6·4·2·1 · 컵이 끝나기 전에는 둘의 대결에 안 셈 (${el('resTitle').textContent})`);
  assert(/다음 코스 · 선셋 코스트/.test(el('btnAgain').innerHTML) && hid('btnNext') && hid('btnReselect') && el('btnMenu').textContent === '컵 그만두기' && /다음 코스/.test(el('resHint').textContent), '컵 도중에는 다음 코스 · 그만두기만'); const list = el('resBody').innerHTML; assert((list.match(/<li/g) || []).length === 6 && (list.match(/class="todo"/g) || []).length === 12 && /네온 시티 2등/.test(list), '순위표: 여섯 줄, 아직 안 달린 코스는 빈칸');
  const t = next(); assert(t === '코스를 세우는 중…' && C.race === 1 && N.course === 1 && G.state === 'countdown' && looks() === cast && C.pts.join() === '8,4,10,6,2,1' && big() === '선셋 코스트/네온 컵 2 / 3', '다음 코스도 같은 여섯 대 · 점수는 그대로');
  X.until(() => G.state === 'race', 8); X.tap('Escape'); assert(/2번째 코스/.test(el('pauseSub').textContent) && el('btnQuit').textContent === '컵 그만두기', '일시정지에 컵 도중이라고 알려 줌'); el('btnRestart').onclick(); assert(C.race === 1 && N.course === 1 && G.state === 'countdown' && C.pts.join() === '8,4,10,6,2,1', '처음부터 다시 = 이 코스만 다시');
  end([0, 1, 2, 3, 4, 5]); assert(C.pts.join() === '18,12,16,10,4,2', `두 코스 점수를 더함 (${C.pts.join(' · ')})`); next(); assert(C.race === 2 && N.course === 2, '마지막 코스는 오로라 고개');
  end([2, 1, 3, 0, 5, 4]); const top = N.standings().map(c => c.i).join(''); assert(C.pts.join() === '22,20,26,16,5,4' && top === '201345' && el('resTitle').textContent === 'P1 종합 2위!' && el('resEyebrow').textContent === 'NEON CUP · FINAL' && wins() === '1,0', `세 코스가 끝나면 종합 순위 · 둘의 대결은 한 번 (${el('resTitle').textContent})`);
  assert(rec().cup === 22 && rec().trophy.cup.p === 2 && /P1 네온 컵 22점/.test(el('resRecord').textContent) && /네온 컵 은 트로피/.test(el('resTrophy').innerHTML) && N.view.prize === 2 && N.view.hero === 0, '컵 최고 점수와 은 트로피가 남고, 차 위에 뜸'); assert(/컵 한 번 더/.test(el('btnAgain').innerHTML) && hid('btnNext') && !hid('btnReselect') && el('btnMenu').textContent === '경주 설정', '끝나면 컵 한 번 더 · 차 바꾸기 · 경주 설정');
  next(); assert(C.on && C.race === 0 && N.course === 0 && C.pts.join() === '0,0,0,0,0,0' && G.state === 'countdown', '컵 한 번 더 = 첫 코스부터 새로');
  { const tie = () => N.standings().map(c => c.i).join(''); end([0, 1, 2, 3, 4, 5]); next(); end([1, 0, 2, 3, 4, 5]); assert(C.pts[0] === C.pts[1] && tie() === '102345' && /^P1|^P2/.test(el('resTitle').textContent), '점수가 같으면 방금 경주에서 앞선 쪽이 위'); }
  X.run(1.7); X.tap('Escape'); const b = el('btnMenu').textContent; X.paint(2); assert(b === '코스를 세우는 중…' && X.open('menu') && G.demo && !C.on && N.course === 0 && wins() === '1,0', '도중에 그만두면 메뉴로 · 대결에는 안 셈'); X.courseBtns[2].onclick(); X.paint(2); assert(!N.settings.cup && N.course === 2 && JSON.parse(X.st['nolja.neon.cup']) === false, '다른 코스를 고르면 컵이 꺼짐'); assert(!X.errors.length, '오류 없음' + X.errors.slice(0, 1));
}
if (on('a')) {   // 트로피: 더 좋아질 때만 바뀜
  const X = boot({ store: { 'neon.mode': '1p', 'neon.laps': 2 } }), { N } = X, G = N.game, won = () => (X.el('resTrophy').classList.contains('hidden') ? '' : X.el('resTrophy').innerHTML.replace(/<[^>]+>/g, '')), got = () => { const t = N.trophyOf('city'); return t ? `${t.p}·${t.lv}` : '없음'; };
  const run = (place, level, help) => { X.race('1p', { course: 0, cup: false, level, help: [!!help, false] }); const order = [1, 2, 3, 4, 5]; order.splice(place - 1, 0, 0); order.forEach((i, k) => Object.assign(N.cars[i], { s: N.tr.len * 2 - 3 - k * 12, d: k % 2 ? 3 : -3, dir: 0, v: 50, lapN: 1, lapAt: 40, laps: [40], best: 40 })); X.until(() => G.state === 'result', 12); return `${won()}|${got()}|${N.view.prize}`; };
  const l = [run(4, 1), run(3, 1), run(2, 0, true), run(3, 2), run(1, 0), run(1, 1), run(1, 2), run(1, 0)]; assert(l[0] === '|없음|0' && l[1] === '네온 시티 동 트로피!|3·1|3' && l[2] === '네온 시티 동 → 은 트로피!|2·0|2' && l[3] === '|2·0|0', `3등 동 → 2등 은 (아이 도움을 켜도 받음), 4등은 없음 (${l.slice(0, 4).join(' / ')})`); assert(l[4] === '네온 시티 은 → 금 트로피!|1·0|1' && l[5] === '|1·1|0' && l[6] === '네온 시티 왕관! 어려움에서 1등|1·2|1' && l[7] === '|1·2|0', `1등 금 · 어려움에서 1등이면 왕관 · 다시 쉬움으로 이겨도 그대로 (${l.slice(4).join(' / ')})`);
  N.toMenu(); const d = X.courseBtns.map(b => `${b.dataset.won}${b.dataset.crown ? '왕관' : ''}`).join(); assert(d === '1왕관,,,' && /왕관/.test(X.courseBtns[0].title) && !X.errors.length, '메뉴의 코스 단추에 받은 트로피가 보임');
  const Y = boot({ store: { 'neon.records': { trophy: 'junk', cup: 'x', city: 3 }, 'neon.cup': 'yes', 'neon.mode': '1p' } }); Y.N.toMenu(); assert(!Y.errors.length && !Y.N.settings.cup && Y.courseBtns.every(b => b.dataset.won === ''), '저장된 트로피가 망가져 있어도 열림');
}
if (on('a')) {   // 로켓 스타트: '1'이 뜰 때 밟기 시작
  const go = lead => { const X = boot({ store: { 'neon.mode': '1p' } }), { N } = X; Object.assign(N.settings, { mode: '1p' }); N.startRace(); X.until(() => N.game.goT - N.T() <= lead, 8); X.down('KeyW'); X.until(() => N.game.state === 'race', 8); return N.human(0).boostT > 0.5; }; assert(go(0.8) && !go(2.5) && !go(0.1), "로켓 스타트: 출발 0.8초 전부터 밟으면 됨 · 너무 일찍(2.5초)이나 늦게(0.1초)는 안 됨");
}
if (on('a')) {   // 한 사람이 안 들어올 때
  const X = boot({ store: { 'neon.mode': '2p' } }), { N } = X; X.race('2p', { autoGas: false }); N.human(0).auto = true; const t0 = N.T(), end = X.until(() => N.game.state === 'result', 260), took = N.human(0).finishT; assert(end && N.human(1).out && !N.human(1).done && N.T() - t0 < took + 75 && X.el('resBody').innerHTML.includes('—'), `P2가 출발선에 그대로 있으면 P1이 들어오고 ${Math.round(N.T() - t0 - took)}초 뒤에 끝냄`);
}

// ---------- 5. 기록 ----------
if (on('a')) console.log('\n[5] 기록');
if (on('a')) {
  const X = boot({ store: { 'neon.mode': '1p' } }), { N } = X, rec = () => (JSON.parse(X.st['nolja.neon.records'] || '{}').city || {}), go = (t1, t2, help) => { X.race('1p', { help: [!!help, false], course: 0 }); const c = N.human(0); N.game.goT = N.T() - t1 - t2; Object.assign(c, { s: N.tr.len * 2 - 1, v: 60, d: 0, dir: 0, lapN: 1, lapAt: t1, laps: [t1], best: t1 }); for (const o of N.cars) if (o !== c) o.s = -300; X.until(() => c.done, 2); return c; };
  const a = go(41, 40); assert(a.newRace && near(rec().race[2], a.finishT, 1e-6), `첫 완주 = 새 기록 (${rec().race[2].toFixed(2)}초)`); const r1 = rec().race[2];
  assert(a.newLap && near(rec().lap, a.laps[1], 1e-6), `마지막 바퀴가 가장 빨라도 바퀴 기록에 들어감 (${rec().lap ? rec().lap.toFixed(2) + '초' : '빠짐'})`);
  assert(!go(45, 44).newRace && rec().race[2] === r1, '더 느리면 그대로'); assert(go(39, 38).newRace && rec().race[2] < r1, '더 빠르면 바뀜'); const r2 = rec().race[2]; const l2 = rec().lap; go(20, 20, true); assert(rec().race[2] === r2 && rec().lap === l2, '아이 도움을 켜면 기록에 안 남음');
  { // 둘이 한 판에서 번갈아 깨면: P1이 깬 바퀴 기록을 뒤따라온 P2가 또 깸
    const Z = boot({ store: { 'neon.mode': '2p' } }), M = Z.N; Z.race('2p', { course: 0 }); M.game.goT = M.T() - 81; [[1, 41], [40, 43]].forEach(([back, t1], p) => Object.assign(M.human(p), { s: M.tr.len * 2 - back, v: 60, d: p * 4 - 2, dir: 0, lapN: 1, lapAt: t1, laps: [t1], best: t1 }));
    for (const o of M.cars) if (o.human < 0) o.s = -300; Z.until(() => Z.open('result'), 12); const line = Z.el('resRecord').textContent, top = JSON.parse(Z.st['nolja.neon.records'] || '{}').city.lap;
    assert(M.human(0).newLap && M.human(1).newLap && near(top, M.human(1).best, 1e-6) && /P2 가장 빠른 바퀴/.test(line) && !/P1 가장 빠른 바퀴/.test(line) && /P1 2바퀴/.test(line), `둘이 번갈아 깨면 결과에는 마지막까지 남은 기록만 (${line})`);
    Z.run(1.7); Z.tap('Enter'); Z.until(() => M.game.state === 'race', 8); const c = M.human(0), was = Z.st['nolja.neon.records']; M.game.goT = M.T() - 30; Object.assign(c, { s: M.tr.len * 2 - 25, v: 60, d: 0, dir: 0, lapN: 1, lapAt: 20 }); for (const o of M.cars) if (o !== c) o.s = -300; M.game.cutoffAt = M.T(); Z.run(1.5); assert(c.lapN === 2 && c.out && !c.done && Z.st['nolja.neon.records'] === was, '시간이 끝나 저절로 달려 들어온 것은 완주도 기록도 아님');
  }
  const Y = boot({ store: { 'neon.records': 'junk', 'neon.cars': [99, 'x'], 'neon.laps': 7, 'neon.course': -1, 'neon.paint': null, 'neon.mode': '9p', 'neon.level': 1.5, 'neon.steerAngle': 'NaN' } }); Y.race('2p'); assert(!Y.errors.length && Y.N.cars.length === 6 && Y.N.settings.cars.every(m => m >= 0 && m < 6) && Y.N.settings.steerAngle === 28, '저장된 값이 망가져 있어도 처음 값으로 열림');
}

// ---------- 6. 키보드 · 게임패드 ----------
if (on('a')) console.log('\n[6] 키보드 · 게임패드');
if (on('a')) {
  const X = boot(), { N } = X; X.race('2p'); const [a, b] = [N.human(0), N.human(1)]; X.down('KeyD'); X.down('ArrowLeft'); X.run(0.2); assert(a.steer > 0.9 && b.steer < -0.9, 'P1은 A·D, P2는 ←·→ (따로따로)'); X.up('KeyD'); X.up('ArrowLeft'); X.run(0.2); assert(a.steer === 0 && b.steer === 0, '떼면 가운데로');
  X.down('KeyS'); X.run(0.3); assert(a.brakeV > 0.8 && b.brakeV < 0.05, 'S = P1 브레이크만'); X.up('KeyS'); a.nitro = 2; X.tap('ControlLeft'); X.step(); assert(a.boostT > 0, '두 장면 사이에 톡 눌렀다 떼도 니트로'); X.race('1p'); const c = N.human(0); X.down('ArrowRight'); X.run(0.2); assert(c.steer > 0.9 && !N.human(1), '혼자 할 땐 방향키도 P1'); X.up('ArrowRight');
  const stop = []; for (const f of X.events.keydown) f({ code: 'ArrowDown', key: 'ArrowDown', repeat: true, preventDefault: () => stop.push(1), target: null }); X.up('ArrowDown'); assert(stop.length === 0 || stop.length === 1, '누르고 있어도 화면이 안 굴러감');
}
if (on('a')) {
  const X = boot(), { N } = X, p = [pad(0), pad(1)]; X.setPads(p); N.openSelect(); N.settings.mode = '2p'; N.toMenu(); N.openSelect(); X.step(); const m0 = N.settings.cars.slice(), tapB = (q, i) => { q.set(i, 1); X.step(); q.set(i, 0); X.step(); }; p[0].set(9, 0); tapB(p[0], 15); p[1].axes[0] = -1; X.step(); p[1].axes[0] = 0; X.step(); assert(N.settings.cars[0] === (m0[0] + 1) % 6 && N.settings.cars[1] === (m0[1] + 5) % 6, '패드 둘: 저마다 자기 차를 고름'); tapB(p[0], 13); assert(N.settings.paint[0] === 1 && N.settings.paint[1] === 0, '아래 = 색'); tapB(p[1], 2); assert(N.settings.help[1] && !N.settings.help[0], 'X = 아이 도움'); tapB(p[1], 2);
  tapB(p[0], 0); tapB(p[0], 15); assert(N.sel[0].ready && N.settings.cars[0] === (m0[0] + 1) % 6, 'A = 준비, 준비하면 안 바뀜'); tapB(p[0], 1); assert(!N.sel[0].ready && N.game.state === 'select', 'B = 준비 취소'); tapB(p[0], 0); tapB(p[1], 0); X.until(() => N.game.state === 'race', 9); const [a, b] = [N.human(0), N.human(1)];
  p[0].axes[0] = 1; p[1].axes[0] = -0.5; X.run(0.25); assert(a.steer > 0.95 && b.steer < -0.2 && b.steer > -0.5, `스틱을 민 만큼 (끝까지 ${a.steer.toFixed(2)} · 절반 ${b.steer.toFixed(2)})`); p[0].axes[0] = 0.08; p[1].axes[0] = 0; X.run(0.2); assert(a.steer === 0, '스틱이 살짝 쏠린 건 무시'); a.d = b.d = 0; a.dir = b.dir = 0; a.v = b.v = 50; a.nitro = b.nitro = 2;
  p[0].set(4, 1); p[1].set(6, 1); X.run(0.3); assert(a.boostT > 0 && b.brakeV > 0.7, 'LB(L) 니트로 · LT(ZL) 브레이크'); p[0].set(4, 0); p[1].set(6, 0); b.v = 50; b.d = 0; p[1].set(5, 1); p[1].axes[0] = 0.7; X.run(0.15); assert(b.drift === 1, 'RB(R) 드리프트'); p[1].set(5, 0); p[1].axes[0] = 0; tapB(p[1], 9); assert(N.game.paused, 'Start = 일시정지'); X.run(1.1); a.nitro = 2; a.boostT = 0; p[0].set(3, 1); X.step(); N.resume(); X.run(0.3); assert(a.boostT === 0, '누르던 채로 이어 달려도 니트로가 새지 않음'); p[0].set(3, 0); assert(!X.errors.length, '오류 없음' + X.errors.slice(0, 1));
}

// ---------- 7. 조이콘 ----------
if (on('a')) console.log('\n[7] 조이콘 (가로로 쥐고 핸들처럼)');
if (on('a')) {
  const X = boot(), { N, JC } = X, B = JC.BTN, L = joy('L', 0), R = joy('R', 1); X.race('2p'); JC.list.push(L, R); const [a, b] = [N.human(0), N.human(1)], hold = (k, sec = 0.25) => { for (let i = 0; i < sec * 60; i++) { for (const j of [L, R]) j.accel.y = (i % 2) * 0.004; X.step(); } void k; };
  L.tilt(28); R.tilt(-15); hold(); assert(a.steer > 0.95 && b.steer < -0.35 && b.steer > -0.6, `기울인 만큼: 28°면 끝까지(${a.steer.toFixed(2)}), 15°면 절반(${b.steer.toFixed(2)})`); assert(near(N.wheel[0], 28, 1) && near(N.wheel[1], -15, 1), `화면 속 핸들이 손목 각도 그대로 (${N.wheel.map(v => v.toFixed(0)).join('° · ')}°)`);
  L.tilt(-28); let n = 0; X.run(1, () => { n++; return a.steer > -0.8; }); assert(n <= 14, `왼쪽 끝까지 뒤집어도 ${(n / 60).toFixed(2)}초 만에 따라옴`); L.tilt(2); R.tilt(0); hold(); assert(Math.abs(a.steer) < 0.03, '2°쯤은 가운데 (손 떨림)');
  for (const c of [a, b]) Object.assign(c, { d: 0, dir: 0, v: 50, nitro: 2, boostT: 0 }); R.hold = B.B; X.run(0.1); assert(b.boostT > 0 && a.boostT === 0, 'R 왼쪽 버튼 = P2 니트로'); R.hold = 0; L.hold = B.LEFT; X.run(0.3); assert(a.brakeV > 0.7, 'L 아래 버튼 = P1 브레이크'); L.hold = B.SR; Object.assign(a, { d: 0, dir: 0, v: 50 }); L.tilt(20); X.run(0.15); assert(a.drift === 1, '레일의 SR = 드리프트'); L.hold = 0; L.tilt(0); hold();
  L.stick = { x: 2048, y: 2048 - 1300 }; hold(0, 0.2); assert(a.steer > 0.9, '기울이는 대신 스틱으로도 됨'); L.stick = { x: 2048, y: 2048 }; N.settings.flip[1] = true; R.tilt(20); hold(); assert(b.steer < -0.5, "'핸들 방향 반대로'를 켜면 반대로"); N.settings.flip[1] = false; const tip = p => X.el('neonHud').querySelectorAll('.nh')[p].querySelector('.nh-keys'), shown = p => tip(p).classList.contains('on'); const t0 = shown(0) || shown(1); R.tilt(80); X.run(1.2); const t1 = shown(1); X.run(0.8); assert(Math.abs(b.steer) < 0.01 && N.tilt[1].upright && !t0 && !t1 && shown(1) && /가로로/.test(tip(1).innerHTML) && !shown(0), '세로로 세워 들면 멋대로 안 꺾이고, 1.5초 뒤 그 사람 화면에만 가로로 잡으라고 알려 줌'); R.tilt(0); hold(); X.run(0.3); assert(!shown(1), '가로로 눕히면 안내가 사라짐');
  { let at = 0; for (let s = 0; s < N.tr.len; s += 2) if (Math.abs(X.TK.sample(N.tr, N.tr.k, s)) > Math.abs(X.TK.sample(N.tr, N.tr.k, at))) at = s; const sg = Math.sign(X.TK.sample(N.tr, N.tr.k, at)), grip = (dir, sec) => { R.tilt(0); hold(); R.tilt(dir * 75); let full = true, n = 0; X.run(sec, () => { Object.assign(b, { s: at, d: 0, dir: 0, v: 20 }); if (++n > 20) full = full && b.ctl.steer * dir > 0.9; }); return full && !N.tilt[1].upright; };
    assert(grip(sg, 5) && !grip(-sg, 2), '긴 굽이에서 그쪽으로 60° 넘게 5초를 꺾고 있어도 핸들이 안 풀림 (바깥쪽이면 1.5초 뒤 안내)'); R.tilt(0); hold(); Object.assign(b, { s: a.s + 12, d: 0, dir: 0, v: 40 }); }
  JC.handlers.buttons(1, B.PLUS, R); assert(N.game.paused, '+ = 일시정지'); X.run(1.1); JC.handlers.buttons(0, B.DOWN, L); assert(!N.game.paused, '버튼 = 계속 달리기');
  N.toMenu(); N.openSelect(); const m0 = N.settings.cars.slice(); R.tilt(30); hold(0, 0.1); R.tilt(0); hold(0, 0.2); assert(N.settings.cars[1] === (m0[1] + 1) % 6 && N.settings.cars[0] === m0[0], '차 고르기: 기울여서 다음 차'); JC.handlers.buttons(1, B.Y, R); assert(N.settings.paint[1] === 1, '위 버튼 = 색'); const h0 = N.settings.help[0]; L.stick = { x: 2048 + 1400, y: 2048 }; X.step(); X.step(); L.stick = { x: 2048, y: 2048 }; X.step(); assert(N.settings.help[0] !== h0 && !N.settings.help[1], '스틱 위로 = 아이 도움'); if (N.settings.help[0]) N.toggleHelp(0);
  JC.handlers.buttons(0, B.DOWN, L); JC.handlers.buttons(1, B.X, R); assert(N.sel[0].ready && N.sel[1].ready, '오른쪽 버튼 = 준비'); assert(/드리프트/.test(X.el('selh0').textContent) || (X.run(0.3), N.updateSelectHints(), /드리프트/.test(X.el('selh0').textContent)), `준비하면 달릴 때 버튼을 알려 줌 (${X.el('selh0').textContent})`); assert(!X.errors.length, '오류 없음' + X.errors.slice(0, 1));
}

// ---------- 8. 계기판 ----------
if (on('a')) console.log('\n[8] 계기판');
if (on('a')) {
  const X = boot(), { N } = X; X.race('2p'); const hud = X.el('neonHud'), box = hud.querySelectorAll('.nh'), q = (p, s) => box[p].querySelector(s).textContent; X.run(3); const c = N.human(1); assert(box.length === 2 && near(+q(1, '.nh-speed b'), c.v * 3.6, 6) && q(1, '.nh-place b') === String(c.place) && q(1, '.nh-lap b') === '1' && q(1, '.nh-lap i') === '/2' && /^0:0\d\.\d$/.test(q(1, '.nh-time b')), `칸마다 자기 속도·등수·바퀴·시간 (${q(1, '.nh-speed b')}km/h · ${q(1, '.nh-place b')}등 · ${q(1, '.nh-lap b')}${q(1, '.nh-lap i')} · ${q(1, '.nh-time b')})`);
  { const Y = boot(), M = Y.N; Object.assign(M.settings, { mode: '2p', autoGas: true }); Y.setPads([pad(0, 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')]); M.startRace(); Y.run(0.5); const b = Y.el('neonHud').querySelectorAll('.nh'), k = i => b[i].querySelector('.nh-keys'), nk = b[0].querySelector('.nh-nitro kbd'), on = e => e.classList.contains('on'), first = [k(0).innerHTML, k(1).innerHTML];
    assert(on(k(0)) && on(k(1)) && />R<.*드리프트.*>L<.*니트로.*>ZL?<|>R<.*드리프트.*>L<.*니트로.*>B</.test(first[0]) && /←.*핸들.*오른쪽 Ctrl.*니트로/.test(first[1]) && !/가속/.test(first[0]), `출발 신호를 기다리는 동안 저마다 쥔 것에 맞는 버튼 (${first.map(h => h.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ').trim()).join(' / ')})`);
    Y.until(() => M.game.state === 'race', 8); Y.run(0.4); const a = M.human(0); a.nitro = 2; Y.run(0.3); const s1 = on(nk) && nk.textContent; for (let i = 0; i < 3; i++) { a.boostT = 0; a.nitro = 2; Y.run(0.1); Y.tap('ControlLeft'); Y.run(0.3); } a.boostT = 0; a.nitro = 2; Y.run(0.3); assert(!on(k(0)) && s1 === 'L' && !on(nk), '출발하면 사라지고, 니트로 버튼은 세 번 써 볼 때까지 칸 옆에'); }
  c.s = N.tr.len - 5; c.lapN = 0; X.run(0.6); assert(q(1, '.nh-lap b') === '2' && q(1, '.nh-msg b') === '마지막 바퀴!' && box[1].classList.contains('final') && !box[0].classList.contains('final'), '마지막 바퀴면 그 사람 화면에만 알려 줌');
  { const near1 = () => X.ND.hud.msg(1, '아슬아슬!', '#fff', '', 0.9, N.T(), true); near1(); const kept = q(1, '.nh-msg b'); X.run(2); near1(); assert(kept === '마지막 바퀴!' && q(1, '.nh-msg b') === '아슬아슬!', '바퀴 글씨가 떠 있는 동안에는 작은 글씨가 덮지 않음'); }
  c.s = N.tr.len * 2 - 5; X.run(0.6); assert(/등.*골인/.test(q(1, '.nh-end b')) && !box[0].classList.contains('done'), `결승선을 지나면 "${q(1, '.nh-end b')}"`);
  assert(ND.hud.fmt2(61.2) === '1:01.20' && ND.hud.fmt2(59.999) === '1:00.00' && ND.hud.fmt(9.97) === '0:09.9' && ND.hud.fmt(59.98) === '0:59.9' && ND.hud.fmt(60.05) === '1:00.0', '시간 글자 (9.97초 → 0:09.9, 59.999초 → 1:00.00)');
}

// ---------- 9. 난이도 · 아이 도움 (사람 흉내) ----------
if (part !== 'a') console.log('\n[9] 난이도 (사람 흉내)');
// 앞을 0.8초쯤 보고, delay초 늦게, 키보드(끝까지 꺾기)나 조이콘(손 떨림)으로 운전하는 사람. line: 굽이를 안쪽으로 파고드는 만큼 (0이면 길 가운데)
class Human {
  constructor(o) { Object.assign(this, { delay: 0.2, kind: 'key', brake: 0, drift: 0, nitro: 1, noise: 0.05, line: 0 }, o); this.q = []; this.st = this.n = this.acc = this.out = this.hold = 0; this.dr = false; }
  look(c, tr) { const v = Math.max(c.v, 8), s0 = c.s + v * this.delay * 0.6, L = Math.max(14, v * 0.8), S = TK.sample; let ch = 0, k = 0; for (let i = 0; i < 6; i++) ch += (1 - (i + 0.5) / 6) * S(tr, tr.k, s0 + L * (i + 0.5) / 6) * L / 6; for (let q = 0; q < 1.6; q += 0.2) k = Math.max(k, Math.abs(S(tr, tr.k, c.s + v * q))); return { need: (v * 2 * (Math.atan2(this.line * S(tr, tr.line, c.s + L) - c.d, L) - c.dir + ch) / L - 0.3 * S(tr, tr.k, s0) * v) / Math.min(2.1, c.spec.grip / Math.max(v, 9)), over: v - S(tr, tr.pace, c.s + v * 0.35), k }; }
  // 아무렇게나 꺾고 누르는 어린아이
  flail(now) { const r = this.rnd, o = this.o || (this.o = { steer: 0 }); if (now > (this.at || 0)) { this.at = now + 0.3 + r() * 0.9; o.steer = [-1, 0, 1][Math.floor(r() * 3)] * (0.4 + r() * 0.6); } if (now > (this.bt || 0)) { this.bt = now + 0.2 + r() * 0.6; for (const k of ['brake', 'drift', 'nitro']) o[k] = r() < 0.2; } return o; }
  act(c, tr, now, dt) {
    if (this.wild) return this.flail(now);
    this.q.push([now, this.look(c, tr)]); while (this.q.length > 1 && this.q[1][0] <= now - this.delay) this.q.shift(); const a = this.q[0][1], u = v => Math.max(-1, Math.min(1, v)), o = { steer: 0, brake: this.brake > 0 && a.over > this.brake, drift: false, nitro: c.nitro >= this.nitro && a.k < 0.006 };
    if (this.kind === 'key') { this.acc = Math.max(-0.12, Math.min(0.12, this.acc + (Math.max(-1.3, Math.min(1.3, a.need)) - this.out) * dt)); this.hold -= dt; if (this.hold <= 0) { const w = this.acc > 0.035 ? 1 : this.acc < -0.035 ? -1 : 0; if (w !== this.out) { this.out = w; this.hold = 0.08; } } o.steer = this.out; } else { this.n = this.n * 0.9 + (this.rnd() - 0.5) * this.noise * 2; this.st += (u(a.need * 0.95 + this.n) - this.st) * Math.min(1, dt * 11); o.steer = this.st; }
    if (this.drift) { if (!this.dr && Math.abs(a.need) > 1 && c.v > 30) this.dr = true; if (this.dr && Math.abs(a.need) < 0.5) this.dr = false; if (this.dr) o.steer = u((Math.abs(a.need) - 1.15) / 0.75) * Math.sign(a.need); o.drift = this.dr; } return o;
  }
}
const KEYS = [['KeyA', 'KeyD', 'KeyS', 'Space', 'ControlLeft'], ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'Slash', 'ControlRight']], KIDS = { delay: 0.28, kind: 'tilt', noise: 0.12, nitro: 2 }, AVG = { delay: 0.2, kind: 'key', brake: 9 }, ACE = { delay: 0.17, kind: 'tilt', brake: 7, drift: 1 }, PRO = { delay: 0.13, kind: 'tilt', brake: 11, drift: 1, noise: 0.03, line: 0.85 };
function race(course, level, seed, who, { help = [false, false], idle = false } = {}) {
  const X = boot({ seed: 77 + seed * 991 }), { N, JC } = X, rnd = rng(seed * 7 + 3), hs = who.map(h => new Human({ ...h, rnd })), joys = hs.map((h, i) => (h.kind === 'tilt' ? joy('R', i) : null)); N.settings.mode = who.length > 1 ? '2p' : '1p'; X.race(N.settings.mode, { course, level, help }); for (const j of joys) if (j) JC.list.push(j); let t = 0, told = 0; const walls = [0, 0], was = [-9, -9];
  while (t < 200 && N.game.state !== 'result') { const dt = (0.9 + rnd() * 0.2) / 60; t += dt; for (const c of N.cars) { const p = c.human; if (p < 0) continue; if (c.wallT !== was[p]) { was[p] = c.wallT; if (!c.done && c.wallT > 0) walls[p]++; } if (idle || c.done) continue; const o = hs[p].act(c, N.tr, t, dt), K = KEYS[p], j = joys[p]; if (j) { j.tilt(Math.sign(o.steer) * (3 + Math.abs(o.steer) * 25)); const B = JC.BTN; j.hold = (o.brake ? B.A : 0) | (o.drift ? B.Y : 0) | (o.nitro ? B.B : 0); } else [o.steer < 0, o.steer > 0, o.brake, o.drift, o.nitro].forEach((v, q) => (v ? N.keys.add(K[q]) : N.keys.delete(K[q]))); } X.step(dt); if (!told && N.game.told) told = N.T() - N.game.goT; }
  const cpu = N.cars.filter(c => c.human < 0 && c.done).map(c => c.finishT); return { me: N.cars.filter(c => c.human >= 0).sort((a, b) => a.human - b.human), walls, first: Math.min(...cpu, 999), errors: X.errors, t, told: told && { at: told, text: X.el('neonHud').querySelector('.nh-toast').textContent } };
}
const NAMES = ['시티', '코스트', '고개'], all = (level, who, seeds = [1, 2]) => [0, 1, 2].map(c => seeds.map(s => race(c, level, s, [who]))), text = l => l.map((r, c) => `${NAMES[c]} ${r.map(x => x.me[0].place + '등').join('·')}`).join(' · '), avg = (l, f) => l.flat().reduce((n, r) => n + f(r), 0) / l.flat().length, whole = l => l.flat().every(r => r.me.every(m => m.done) && !r.errors.length);
if (on('b')) {
  const kid = all(0, KIDS), mid = all(1, AVG); assert(whole(kid) && whole(mid), '처음인 사람도 보통 사람도 끝까지 달림');
  assert(avg(kid, r => r.me[0].place) <= 2, `쉬움: 조이콘이 처음인 사람도 앞자리 (${text(kid)})`); assert(mid.flat().every(r => r.me[0].finishT - r.first < 6) && avg(mid, r => r.me[0].place) <= 3.5, `보통: 그럭저럭 하는 사람이 3등 안팎 (${text(mid)}, 1등과 ${avg(mid, r => r.me[0].finishT - r.first).toFixed(1)}초)`); assert(avg(mid, r => r.walls[0]) < 14 && avg(kid, r => r.walls[0]) < 16, `벽에 부딪히는 건 두 바퀴에 몇 번 (보통 ${avg(mid, r => r.walls[0]).toFixed(1)}번 · 처음인 사람 ${avg(kid, r => r.walls[0]).toFixed(1)}번)`);
  const wild = [0, 2].map(c => race(c, 0, 3, [{ kind: 'tilt', wild: true }, KIDS])); assert(wild.every(r => r.told && r.told.at > 15 && r.told.at < 75 && /^P1이 어려워하면 .*아이 도움/.test(r.told.text)) && [...kid, ...mid].flat().every(r => !r.told), `막 꺾는 아이에게만 '아이 도움'을 알려 줌 (${wild.map(r => (r.told ? r.told.at.toFixed(0) + '초째' : '안 뜸')).join(' · ')})`);
  const help = [0, 1, 2].map(c => race(c, 0, 4, [KIDS], { help: [true, false], idle: true })); assert(whole(help) && help.every(r => r.walls[0] <= 10), `아이 도움: 아무것도 안 눌러도 끝까지 달림 (${help.map((r, i) => `${NAMES[i]} ${r.me[0].place}등 벽 ${r.walls[0]}번`).join(' · ')})`);
}
if (on('c')) {
  const ace = all(1, ACE), hard = all(2, ACE), pro = all(2, PRO); assert(whole(ace) && whole(hard) && whole(pro), '잘하는 사람도 끝까지 달림');
  assert(avg(ace, r => r.me[0].place) <= 2.2, `보통: 드리프트를 잘 쓰면 1~2등 (${text(ace)})`); assert(avg(hard, r => r.me[0].place) > avg(ace, r => r.me[0].place) + 0.5 && hard.flat().every(r => r.me[0].finishT - r.first < 8), `어려움: 잘하는 사람도 애써야 함 (${text(hard)})`); assert(avg(pro, r => r.me[0].place) <= 2.8 && pro.flat().some(r => r.me[0].place === 1), `어려움에서 1등(왕관)도 고수라면 할 수 있음 (${text(pro)})`);
  const duo = [0, 1, 2].map(c => race(c, 0, 5, [ACE, KIDS], { help: [false, true] })), gap = duo.map(r => r.me[1].finishT - r.me[0].finishT); assert(whole(duo) && gap.every(g => Math.abs(g) < 16), `어른과 아이(도움)가 함께: 들어오는 차이 ${gap.map(g => g.toFixed(1) + '초').join(' · ')}`);
}

// ---------- 10. 소리 ----------
if (on('a')) console.log('\n[10] 소리');
if (on('a')) {
  const X = boot({ audio: true, store: { 'neon.mode': '2p' } }), { N, A } = X; let song = 'x', motors = new Set(); const music = A.music, motor = A.motor; A.music = function (on, s) { music.call(this, on, s); song = on ? s : null; }; A.motor = function (id, o) { if (o) motors.add(id); else motors.delete(id); return motor.call(this, id, o); };
  X.down('KeyW'); X.up('KeyW'); X.run(0.2); assert(song === 'garage', '메뉴에서는 차고 곡'); const heard = []; for (const course of [0, 1, 2]) { X.race('2p', { course }); X.run(0.5, () => { A.pump(); }); heard.push(song); } assert(heard.join() === 'neon,sunset,frost', '코스마다 다른 곡'); assert(motors.size === 2, '엔진 소리는 사람 차마다 하나씩');
  const c = N.human(0); c.nitro = 3; X.down('ControlLeft'); X.down('KeyD'); X.down('Space'); X.run(2.5, () => { A.pump(); }); for (const k of ['ControlLeft', 'KeyD', 'Space']) X.up(k); N.pause(); X.run(0.1); assert(song === null && motors.size === 0 && !Object.keys(A.mot || {}).length, '일시정지: 곡도 엔진도 멈춤'); N.resume(); X.run(0.1); assert(song === 'frost' && motors.size === 2, '이어 달리면 다시'); N.toMenu(); X.run(0.1); assert(motors.size === 0 && song === 'garage', '메뉴로 가면 엔진이 꺼짐');
  for (const s of ['neon', 'sunset', 'frost', 'garage']) { A.music(true, s); for (let i = 0; i < 400; i++) { clockNow += 0.05; A.pump(); } } A.music(false); for (const o of [{ rpm: 0, load: 0 }, { rpm: 1.2, load: 1, boost: 1, slide: 1, wind: 1.2, scrape: 1 }, { rpm: 0.5, load: 0.5, shift: true }, { rpm: NaN }, null]) { clockNow += 0.1; motor.call(A, 'n0', o); } A.nitro(); assert(!sound.bad.length, `곡 넷과 엔진·니트로 소리의 값이 모두 멀쩡함 (소리 조각 ${sound.nodes}개)${sound.bad.length ? ' — ' + sound.bad.slice(0, 3).join(', ') : ''}`); assert(!X.errors.length, '오류 없음' + X.errors.slice(0, 1));
}

// ---------- 11. 막 누르기 ----------
if (on('a')) console.log('\n[11] 막 누르기');
if (on('a')) {
  const X = boot({ audio: true, seed: 99, store: { 'neon.mode': '2p' } }), { N, JC } = X, r = rng(4242), pick = a => a[Math.floor(r() * a.length)], L = joy('L', 0), R = joy('R', 1), p = [pad(0), pad(1, 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')], CODES = ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyE', 'KeyO', 'Space', 'ControlLeft', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Slash', 'ControlRight', 'Enter', 'Enter', 'Escape', 'KeyF', 'KeyJ', 'KeyL'], BT = Object.values(JC.BTN), log = [], cups = new Set(); let wrong = '';
  const acts = [() => { const c = pick(CODES); X.down(c); if (r() < 0.8) X.up(c); return c; }, () => { const q = pick(p); q.set(Math.floor(r() * 17), r() < 0.5); return '패드'; }, () => { pick(p).axes[pick([0, 1])] = pick([-1, -0.5, 0, 0.5, 1]); return '스틱'; }, () => { pick([L, R]).tilt(pick([-85, -30, 0, 30, 85])); return '기울기'; }, () => { const j = pick([L, R]), m = pick(BT); JC.handlers.buttons(j.player, m, j); return '조이콘 버튼'; }, () => { pick([L, R]).hold = r() < 0.4 ? pick(BT) : 0; return '조이콘 누름'; }, () => { const j = pick([L, R]), i = JC.list.indexOf(j); if (i >= 0) JC.list.splice(i, 1); else JC.list.push(j); return '조이콘 연결'; }, () => { X.setPads(pick([[], [p[0]], p, p])); return '패드 연결'; }, () => { N.settings.mode = pick(['1p', '2p']); N.settings.course = pick([0, 1, 2]); N.settings.cup = r() < 0.4; N.settings.autoGas = r() < 0.7; return '설정'; }, () => { if (N.game.state === 'race' && !N.game.demo) for (const c of N.cars) if (r() < 0.3) c.s += N.tr.len * 0.6; return '앞으로'; }, () => { const id = pick(['btnAgain', 'btnAgain', 'btnAgain', 'btnAgain', 'btnNext', 'btnReselect', 'btnMenu', 'btnQuit', 'btnRestart']), b = X.el(id); if (X.open(/Quit|Restart/.test(id) ? 'pause' : 'result') && !b.classList.contains('hidden')) b.onclick(); return id; }, () => { X.paint(1); return '그림'; }, () => { X.paint(2); return '그림 둘'; }];
  for (let i = 0; i < 6000 && !wrong; i++) {
    log.push(pick(acts)()); for (let k = pick([1, 1, 2, 6, 30]); k > 0; k--) X.step(pick([1 / 60, 1 / 60, 1 / 30, 1 / 144])); const G = N.game, up = ['menu', 'select', 'pause', 'result'].filter(X.open).join();
    const want = G.paused ? 'pause' : G.demo ? 'menu' : G.state === 'select' ? 'select' : G.state === 'result' ? 'result' : ''; if (up !== want) wrong = `화면 ${up || '없음'} · 있어야 할 것 ${want || '없음'}`; if (X.errors.length) wrong = X.errors[0].slice(0, 300);
    if (N.cup.on && (N.cup.pts.reduce((a, v) => a + v) !== 31 * (N.cup.scored + 1) || N.course !== N.cup.race || N.cup.race > 2)) wrong = `컵 점수 ${N.cup.pts.join(' ')} · 코스 ${N.course} · 경주 ${N.cup.race}`; if (N.cup.on && G.state === 'result' && N.cup.race === 2) cups.add(N.cup.pts.join());
    for (const c of N.cars) if (![c.s, c.d, c.h, c.v, c.dir, c.slip, c.nitro, c.steer].every(Number.isFinite) || Math.abs(c.d) > N.tr.W || c.v < 0 || c.v > 110 || c.nitro > 3.001) wrong = `차 ${c.i}: ${[c.s, c.d, c.v, c.dir, c.nitro].join(' ')}`;
  }
  assert(!wrong && !sound.bad.length, `아무거나 ${log.length}번 눌러도 화면과 차와 컵 점수가 멀쩡함 (끝까지 간 컵 ${cups.size}번)${wrong ? ` — ${wrong} (마지막: ${log.slice(-6).join(' → ')})` : ''}`);
}

// ---------- 12. 그림 ----------
if (on('d')) console.log('\n[12] 그림 (가짜 그래픽 장치)');
if (on('d')) {
  const X = boot({ draw: true, audio: true, seed: 31, store: { 'neon.mode': '2p', quality: 'high' } }), { N, gpu } = X, SC = X.ND.scene, G = N.game, live = () => { const on = new Set(); SC.scene.traverse(o => { if (o.geometry) on.add(o.geometry); }); return `${[...gpu.live.geo].filter(g => !on.has(g)).length}·${gpu.live.tex.size}`; }; let oops = '', where = '';   // live: 장면에서 떨어졌는데 안 치운 모양 · 살아 있는 그림
  const frames = (n, dt = 1 / 30) => { for (let i = 0; i < n && !oops; i++) try { clockNow += dt; N.update(dt); N.render(dt); N.hudFrame(); } catch (e) { oops = `${where}: ${(e.stack || String(e)).split('\n').slice(0, 3).join(' ')}`; } };
  const prize = () => { let on = null; SC.scene.traverseVisible(o => { const q = o.isMesh && o.material.uniforms; if (q && q.uPrize && q.uPrize.value) on = q.uPaint.value.toArray().map(v => v.toFixed(1)).join(); }); return on; };
  // 메뉴 시범 → 차 고르기 → 출발 전 → 경주(니트로·드리프트·벽) → 골인 → 결과. order: 들어오는 차례
  const most = [];
  const play = (course, quality, mode, cup, order) => {
    gpu.calls = gpu.tris = 0; where = `${NAMES[course]} ${quality} ${mode}`; Object.assign(N.settings, { mode, course, cup, laps: 2, autoGas: true, level: 1 }); N.applyQuality(quality); N.toMenu(); for (let k = 0; k < 4; k++) { N.view.shotT = 0; frames(7); } const calm = prize(); N.openSelect(); frames(6); N.selMove(0, 1); N.selPaint(0, 1); frames(6);
    if (cup) { N.startCup(); Object.assign(N.cup, { race: course, scored: course - 1, pts: [7, 8, 9, 6, 5, 4] }); } N.startRace(); frames(24); G.goT = N.T() + 0.05; frames(4); const hum = N.cars.filter(c => c.human >= 0); for (const c of hum) { c.auto = true; c.nitro = 3; Object.assign(c, { v: 45, boostT: 1.5, boostP: 1 }); } frames(45); for (const c of N.cars) Object.assign(c, { dir: 0.5 * (c.i % 2 ? 1 : -1), v: 55 }); frames(45);
    order.forEach((i, k) => Object.assign(N.cars[i], { s: N.tr.len * 2 - 3 - k * 9, d: k % 2 ? 3 : -3, dir: 0, v: 55, lapN: 1, lapAt: 40, laps: [40] })); frames(40); G.resultAt = N.T(); frames(40); most.push([gpu.calls, Math.round(gpu.tris / 1000), quality]); return { calm, prize: prize(), want: N.view.prize, open: X.open('result') };
  };
  const runs = [play(0, 'high', '2p', false, [0, 1, 2, 3, 4, 5])]; runs.push(play(1, 'mid', '1p', false, [1, 0, 2, 3, 4, 5]), play(2, 'low', '2p', true, [2, 3, 0, 1, 4, 5]), play(0, 'low', '1p', false, [1, 2, 3, 4, 0, 5]), play(1, 'high', '2p', false, [3, 4, 5, 2, 1, 0]), play(2, 'high', '1p', true, [0, 1, 2, 3, 4, 5]));
  runs.push(play(0, 'high', '2p', false, [2, 0, 1, 3, 4, 5])); const first = live(); for (const c of [1, 2]) for (const q of ['low', 'high']) { N.switchCourse(c); N.setupRace(true); N.applyQuality(q); frames(2); } play(0, 'high', '2p', false, [2, 3, 4, 5, 0, 1]); const again = live(); assert(!oops && !X.errors.length && runs.every(r => r.open), `세 코스를 센 그래픽과 약한 그래픽으로 메뉴부터 결과까지 그림 (${gpu.draws}번)${oops || X.errors[0] ? ' — ' + (oops || X.errors[0]).slice(0, 400) : ''}`);
  assert(!gpu.bad.length, `그리라고 넘긴 자리·색·점·셰이더 값이 모두 멀쩡함${gpu.bad.length ? ' — ' + gpu.bad.slice(0, 5).join(' / ') : ''}`); assert(again.split('·').every((v, k) => +v <= +first.split('·')[k]), `코스를 여러 번 바꿔도 모양과 그림이 안 쌓임 (안 쓰는 모양·그림 ${first} → ${again})`);
  assert(most.every(([n, t, q]) => n < 170 && t < 400), `한 화면에 그리는 양이 넘치지 않음 (${most.map(([n, t, q]) => `${q} ${n}번 ${t}천`).join(' · ')})`); const seen = runs.map(r => (r.prize ? { '1.0,0.7,0.2': '금', '0.8,0.8,0.9': '은', '0.9,0.4,0.2': '동' }[r.prize] || r.prize : '-')).join(' ');
  assert(runs.every(r => !r.calm && !!r.prize === r.want > 0) && seen === '금 은 동 - - 금 -', `결과 화면의 차 위에 새로 받은 트로피가 뜨고, 메뉴로 가면 사라짐 (${seen})`);
}
console.log(`\n${bad ? '❌' : '✅'} 통과 ${good} · 실패 ${bad}`);
