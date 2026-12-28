// 시험에서 같이 쓰는 가짜 장치들: 시계 · 소리 · 그래픽 · 그림 종이 · 화면(document)과 저장소 · 게임패드. 네온 드리프트와 별밤 야구 시험이 씀
//  page({ flag 그림 없이 돌리는 표시 이름, seed 난수, store 저장된 설정, audio, draw, many { 요소 id: { 찾는 말: 개수 함수 } }, lists { 찾는 말: 요소들 } })
//    → { sb 가짜 window, el(id), els 지금까지 찾은 것 모두, mk(이름), errors, events, st 저장소, raf 다음 그림 차례를 기다리는 일, setPads(패드들), fire(일, 키, 더), load(스크립트들), gpu }
'use strict';
const vm = require('vm'), noop = () => {}, CLOCK = { now: 1 };   // CLOCK.now 가짜 시계 (초)
const rng = s => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };

// ---------- 가짜 소리 장치: 값이 NaN이거나 시간이 음수, 지수 변화가 0 이하면 기록 ----------
const sound = { nodes: 0, live: 0, bad: [] };
function param(name) { const p = { value: 0, cancelScheduledValues: () => p }, check = kind => (v, t) => { if (!Number.isFinite(v) || !Number.isFinite(t) || t < 0 || (kind === 'exp' && v <= 0)) sound.bad.push(`${name}.${kind}(${v}, ${t})`); return p; }; p.setValueAtTime = check('set'); p.linearRampToValueAtTime = check('lin'); p.exponentialRampToValueAtTime = check('exp'); p.setTargetAtTime = check('target'); return p; }
function node(params = []) { sound.nodes++; const n = { connect: x => x, disconnect: noop, start: (t = 0) => { sound.live++; if (!Number.isFinite(t) || t < 0) sound.bad.push('start ' + t); }, stop: (t = 0) => { sound.live--; if (!Number.isFinite(t) || t < 0) sound.bad.push('stop ' + t); } }; for (const k of params) n[k] = param(k); return n; }
class FakeAudio {
  constructor() { this.sampleRate = 8000; this.state = 'running'; this.destination = node(); this.t0 = CLOCK.now; }
  get currentTime() { return Math.max(0, CLOCK.now - this.t0); }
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
    constructor({ canvas }) { Object.assign(this, { domElement: canvas, shadowMap: { enabled: false, type: 0 }, capabilities: { isWebGL2: true, getMaxAnisotropy: () => 16 }, extensions: { has: () => true }, info: { render: { calls: 0, triangles: 0 }, memory: {}, programs: [] }, autoClear: true, pr: 1 }); for (const k of ['setSize', 'setViewport', 'setScissor', 'setScissorTest', 'setClearColor', 'clear', 'clearDepth', 'dispose', 'forceContextLoss', 'compile']) this[k] = noop; }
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

// ---------- 화면 한 벌 (난수·시계를 고정) ----------
function page({ flag, seed = 0x2468ace1, store = {}, audio = false, draw = false, many = {}, lists = {} } = {}) {
  const els = {}, errors = [], events = {}, st = {}, M = Object.create(Math); M.random = rng(seed); for (const k in store) st['nolja.' + k] = JSON.stringify(store[k]);
  const mk = (id, many = {}) => {
    const cls = new Set(['pause', 'result', 'hidWarn', 'select'].includes(id) ? ['hidden'] : []), kids = {}, e = { id, style: { setProperty: noop }, dataset: {}, value: '', checked: false, textContent: '', innerHTML: '', tagName: 'DIV', hidden: false, addEventListener: noop, blur: noop, replaceWith: noop, prepend: noop, appendChild: noop, setAttribute: noop,
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); for (const c of v.split(/\s+/)) if (c) cls.add(c); }, classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : !!f; on ? cls.add(c) : cls.delete(c); return on; } },
      querySelector: s => kids[s] || (kids[s] = mk(s, many)), querySelectorAll: s => { const n = many[s] ? many[s](e) : 0; kids[s] = kids[s] || []; while (kids[s].length < n) { const k = mk(s, many); k.parentNode = mk('부모'); kids[s].push(k); } return kids[s].slice(0, n); } };
    e.kids = kids; return e;
  };
  const el = id => els[id] || (els[id] = mk(id, many[id] || {})); let pads = [];
  const raf = [], sb = { [flag]: !draw, Math: M, ...(audio ? { AudioContext: FakeAudio } : {}), document: { getElementById: el, createElement: t => (t === 'canvas' ? paper() : mk('')), querySelectorAll: s => lists[s] || [], body: mk('body'), addEventListener: noop, documentElement: {}, fullscreenElement: null, hidden: false }, navigator: { getGamepads: () => pads }, performance: { now: () => CLOCK.now * 1000 }, requestAnimationFrame: f => { if (f.name !== 'frame') raf.push(f); }, localStorage: { getItem: k => (k in st ? st[k] : null), setItem: (k, v) => { st[k] = String(v); } }, innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1, console: { log: noop, warn: noop, error: (...a) => errors.push(a.map(x => x && x.stack || String(x)).join(' ')) }, setTimeout: noop, setInterval: noop, clearTimeout: noop, clearInterval: noop, location: { protocol: 'https:' }, addEventListener: (n, f) => { (events[n] || (events[n] = [])).push(f); } };
  sb.window = sb; vm.createContext(sb);
  const P = { sb, el, els, mk, errors, events, st, raf, gpu: null, setPads: p => { pads = p; }, fire: (type, code, more) => { for (const f of events[type] || []) f({ code, key: code, repeat: false, preventDefault: noop, target: null, ...more }); }, load(scripts) { for (const s of scripts) { s.runInContext(sb); if (draw && !P.gpu && sb.THREE) sb.THREE.WebGLRenderer = (P.gpu = fakeGPU(sb.THREE)).Renderer; } return P.gpu; } };
  return P;
}
const pad = (index = 0, id = 'Xbox Wireless Controller (STANDARD GAMEPAD)') => { const p = { index, id, mapping: 'standard', connected: true, timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), set: (i, on) => { p.buttons[i].pressed = !!on; p.buttons[i].value = on ? 1 : 0; } }; return p; };

module.exports = { CLOCK, sound, FakeAudio, fakeGPU, paper, rng, page, pad };
