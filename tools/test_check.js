// 10초 점검 화면 테스트 (games/check): 되는 것과 안 되는 것을 제대로 말하나
//  실행: node tools/test_check.js
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const PAGE = read('games/check/index.html'), CHECK = read('games/check/check.js'), INLINE = /<script>([\s\S]*?)<\/script>/.exec(PAGE)[1];   // 페이지 안의 '키 적어 두기'도 그대로 씀
const SRC = ['shared/screen.js', 'shared/store.js', 'shared/joycon.js', 'shared/pads.js', 'shared/couch.js'].map(read);
let pass = 0, fail = 0;
function assert(ok, msg, got) { if (ok) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg + (got === undefined ? '' : ' — ' + JSON.stringify(got))); } }
const XBOX = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)', PRO = 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', PAIR = 'Joy-Con L+R (STANDARD GAMEPAD Vendor: 057e Product: 200e)';

function open({ tv = true, fps = 60, gl = true, save = true, audio = 'running' } = {}) {
  const win = {}, ids = {}, timers = [], E = { now: 1, pads: [], rings: 0, draws: 0, home: 0, polls: [], frames: [], nextFrame: 0 };
  const node = (o = {}) => {
    const set = new Set(), e = { kids: [], style: {}, className: '', txt: '', tabIndex: 0, isConnected: true, classList: { add: x => set.add(x), remove: x => set.delete(x), contains: x => set.has(x), toggle: (x, on) => (on ? set.add(x) : set.delete(x)) },
      setAttribute() {}, addEventListener() {}, focus() {}, dispatchEvent(ev) { ev.target = e; for (const f of win[ev.type] || []) f(ev); }, scrollIntoView() {}, matches: () => false, closest: () => null, contains: () => false, querySelectorAll: () => [], querySelector: () => null,
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 40, width: 100, height: 40 }), appendChild(k) { e.kids.push(k); k.remove = () => { e.kids = e.kids.filter(q => q !== k); }; return k; },
      get children() { return e.kids; }, get textContent() { return e.txt + e.kids.map(k => k.textContent).join(' '); }, set textContent(v) { e.txt = v; e.kids = []; } };
    return Object.defineProperties(e, Object.getOwnPropertyDescriptors(o));
  };
  for (const id of ['verdict', 'advice', 'code', 'stage', 'pad0', 'pad1']) ids[id] = node();
  for (const id of ['rowGfx', 'rowPad', 'rowSound', 'rowKeys', 'rowSave']) { const b = node(), p = node(); ids[id] = node({ b, p, querySelector: s => (s === 'b' ? b : p) }); }
  const btnHome = node({ click() { E.home++; } }), body = node(), box = node({ querySelector: s => (s === '#btnHome' ? btnHome : null) });
  const store = {}, history = { list: [null], at: 0, get state() { return history.list[history.at]; }, pushState(s) { history.list.length = ++history.at; history.list.push(s); }, go(n) { history.at = Math.max(0, history.at + n); }, back() { history.go(-1); } };
  class Any { constructor() { this.position = { set() {} }; this.rotation = {}; } add() {} lookAt() {} }
  class Gl extends Any { constructor() { super(); if (!gl) throw new Error('WebGL 없음'); } getContext() { return { getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }), getParameter: () => 'ANGLE (Samsung, Mali-G57 MC2, OpenGL ES 3.2)' }; } setSize() {} render() { E.draws++; } }
  const param = () => ({ setValueAtTime() {}, exponentialRampToValueAtTime() {}, value: 0 });
  class Audio { constructor() { this.state = 'suspended'; this.currentTime = 0; this.destination = {}; E.audio = this; if (audio === 'running') this.state = 'running'; } resume() { if (E.unlock) this.state = 'running'; return Promise.resolve(); } createOscillator() { return { frequency: param(), connect() {}, start() { E.rings++; }, stop() {} }; } createGain() { return { gain: param(), connect() {} }; } }
  const sandbox = { console: { log() {}, warn() {}, error: (...a) => { (E.errors = E.errors || []).push(a.join(' ')); } }, Math, history, performance: { now: () => E.now * 1000 }, innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1, AudioContext: audio ? Audio : undefined,
    THREE: { WebGLRenderer: Gl, Scene: Any, PerspectiveCamera: Any, DirectionalLight: Any, HemisphereLight: Any, Color: Any, Mesh: Any, PlaneGeometry: Any, SphereGeometry: Any, MeshLambertMaterial: Any },
    document: { currentScript: { src: 'https://a/games/check/check.js?v=20990101z' }, body, hidden: false, activeElement: null, documentElement: node({ style: { setProperty() {}, removeProperty() {} } }), addEventListener() {}, createElement: () => node(), querySelectorAll: () => [], querySelector: s => (s === '.check' ? box : null),
      getElementById: id => ids[id] || body.kids.find(k => k.id === id) || null },
    navigator: { userAgent: tv ? 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 9.0) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/8.0 Chrome/120.0.6099.5 TV Safari/537.36' : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0 Safari/537.36', userActivation: { hasBeenActive: true }, getGamepads: () => E.pads },
    setTimeout: (f, ms = 0) => { timers.push({ at: E.now + ms / 1000, f }); return timers.length; }, clearTimeout() {}, setInterval: f => { E.polls.push(f); return 0; }, requestAnimationFrame: f => { E.frames.push(f); return 0; }, addEventListener: (t, f) => { (win[t] = win[t] || []).push(f); }, dispatchEvent() {},
    getComputedStyle: () => ({ overflowY: 'visible' }), Event: class { constructor(type) { this.type = type; } }, KeyboardEvent: class { constructor(type, o) { Object.assign(this, { type, isTrusted: false, preventDefault() {}, stopImmediatePropagation() {} }, o); } }, MouseEvent: class {} };
  Object.defineProperty(sandbox, 'localStorage', { get() { if (!save) throw new Error('막힘'); return { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } }; } });
  sandbox.window = sandbox.globalThis = sandbox; vm.createContext(sandbox);
  for (const s of [INLINE, ...SRC, CHECK]) vm.runInContext(s, sandbox);
  E.N = sandbox.Nolja; let poll = 0;
  E.wait = ms => {
    for (const end = E.now + ms / 1000; E.now < end - 1e-6;) {
      E.now += 0.004;
      for (let i = 0; i < timers.length; i++) if (timers[i].at <= E.now) { const [t] = timers.splice(i--, 1); t.f(); }
      if (E.now >= poll) { poll = E.now + 0.04; for (const f of E.polls) f(); }
      if (E.now >= E.nextFrame) { E.nextFrame = Math.max(E.now, E.nextFrame + 1 / fps); const q = E.frames; E.frames = []; for (const f of q) f(E.now * 1000); }
    }
  };
  E.key = (key, keyCode = 0) => { const e = { type: 'keydown', key, code: key, keyCode, isTrusted: true, target: body, preventDefault() {}, stopImmediatePropagation() { e.stopped = true; } }; for (const f of win.keydown || []) if (!e.stopped) f(e); };
  E.plug = (i, id, o = {}) => (E.pads[i] = { index: i, id, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), ...o });
  E.hold = (p, n, on) => { p.buttons[n] = { pressed: on, value: on ? 1 : 0 }; };
  E.press = (p, n, during) => { E.hold(p, n, true); E.wait(90); if (during) during(); E.hold(p, n, false); E.wait(90); };
  E.row = id => [ids[id].className, ids[id].p.txt]; E.text = id => ids[id].textContent; E.ids = ids;
  E.keys = seat => { const w = ids['pad' + seat].kids.find(k => k.className === 'pad-body'); return w ? w.kids[1].kids.map(k => [k.textContent, k.className]) : []; };
  E.lit = (seat, cls) => E.keys(seat).filter(k => k[1] === cls).map(k => k[0]).join(' ');
  E.toasts = () => body.kids.map(k => k.textContent).join('|');
  return E;
}

console.log('\n[1] TV를 켜고 아무것도 안 누름');
{
  const E = open(); assert(E.N.ready, '끝까지 켜짐'); E.wait(300);
  assert(/컨트롤러 버튼/.test(E.text('verdict')) && /L이나 R/.test(E.text('pad0')), '먼저 무엇을 누를지 알려 줌 (패드의 L이나 R)', E.text('pad0'));
  assert(E.row('rowPad')[0] === '' && E.row('rowSound')[0] === '' && E.row('rowKeys')[0] === '', '모르는 것은 아직 모른다고 함 (된다고도 안 된다고도 안 함)');
  assert(E.ids.rowKeys.b.txt === '리모컨' && E.row('rowSave')[0] === 'good', 'TV에서는 키보드 대신 리모컨 · 저장은 바로 앎');
  E.wait(4500); assert(E.row('rowGfx')[0] === 'good' && /1초에 (59|60|61|62|63)장/.test(E.row('rowGfx')[1]), '그림은 저절로 잼', E.row('rowGfx'));
}

console.log('\n[2] 패드 둘 (엑스박스 + 프로콘)');
{
  const E = open(), a = E.plug(0, XBOX), b = E.plug(1, PRO); E.wait(200); E.press(a, 4); E.press(b, 5); E.wait(4500);
  assert(/엑스박스/.test(E.text('pad0')) && /프로콘/.test(E.text('pad1')) && /둘 다/.test(E.row('rowPad')[1]), '자리마다 이름', [E.text('pad0'), E.text('pad1')]);
  E.hold(b, 1, true); E.wait(90); assert(E.lit(1, 'now') === 'A' && !E.lit(0, 'now'), '프로콘 A(오른쪽 자리)를 누르면 P2의 A 칸이 켜짐', E.lit(1, 'now')); E.hold(b, 1, false); E.wait(90);
  assert(!E.lit(1, 'now') && /A/.test(E.lit(1, 'did')), '떼면 눌러 본 칸으로 남음'); E.press(a, 0); assert(/A/.test(E.lit(0, 'did')), '엑스박스 A(아래 자리)는 P1의 A 칸');
  assert(E.rings >= 6 && E.row('rowSound')[0] === 'good', '누를 때마다 소리', E.rings); assert(/둘이 놀 준비 끝/.test(E.text('verdict')), '다 되면 그렇게 말함', E.text('verdict')); assert(!E.home, '확인 버튼으로는 화면이 안 넘어감');
  a.axes[0] = 1; E.wait(90); assert(/translate\(24px/.test(E.ids.pad0.kids.find(k => k.className === 'pad-body').kids[0].kids[0].style.transform), '스틱을 밀면 점이 움직임'); a.axes[0] = 0; E.wait(300);
  assert(/20990101z/.test(E.text('code')) && /045e:02fd/.test(E.text('code')) && /057e:2009/.test(E.text('code')) && /Mali-G57 MC2/.test(E.text('code')) && /누름 0,4/.test(E.text('code')) && /누름 1,5/.test(E.text('code')), '사진 줄: 판 · 패드 이름과 원래 버튼 번호 · 그래픽 장치', E.text('code'));
  E.wait(1000); E.press(b, 0); E.wait(1200); const said = E.toasts(); assert(!E.home && /B 버튼을 한 번 더/.test(said), '뒤로 한 번 = 물어봄', said); E.press(b, 0); E.wait(600); assert(E.home === 1, '뒤로 두 번 = 놀자 라운지', E.home);
  E.pads[1] = null; E.wait(6000); assert(/하나 더/.test(E.text('pad1')) && /하나 잡혔/.test(E.row('rowPad')[1]), '빠지면 그 자리가 다시 빔', E.text('pad1'));
}

console.log('\n[3] 리모컨');
{
  const E = open(), a = E.plug(0, PRO); E.wait(200); E.press(a, 5); E.wait(1500);
  E.press(a, 0, () => E.key('Enter', 13)); E.wait(900); assert(/패드 버튼이 리모컨으로도/.test(E.row('rowKeys')[1]) && /확인\(겹침\)/.test(E.text('code')), '패드를 누를 때 리모컨으로도 오면 그렇다고 알려 줌', E.row('rowKeys'));
  const F = open(); F.wait(300); F.key('ArrowUp', 38); F.key('XF86Back', 10009); F.wait(900); assert(/잘 돼요: ↑ 돌아가기/.test(F.row('rowKeys')[1]) && !/겹침/.test(F.text('code')), '리모컨만 누르면 누른 것의 이름', F.row('rowKeys')); assert(F.rings > 0, '리모컨으로도 소리가 남');
}

console.log('\n[4] 잘 안 되는 기기');
{
  let E = open({ fps: 12 }); E.wait(5500); const n = E.draws; E.wait(1000); assert(E.row('rowGfx')[0] === 'bad' && /느려요/.test(E.row('rowGfx')[1]) && E.draws === n, '3D가 많이 느리면 그렇다고 하고 그림을 멈춤 (버튼 확인이 안 밀리게)', E.row('rowGfx'));
  E = open({ fps: 30 }); E.wait(5000); assert(E.row('rowGfx')[0] === 'fine', '1초에 30장이면 △ (게임이 맞춰 줌)', E.row('rowGfx'));
  E = open({ gl: false }); E.wait(500); assert(E.row('rowGfx')[0] === 'bad' && /테니스만/.test(E.text('verdict')) && /HDMI/.test(E.text('advice')) && /3D 없음/.test(E.text('code')), '3D가 없으면 테니스만 된다고 함', E.text('verdict'));
  E = open({ save: false }); E.wait(300); assert(E.row('rowSave')[0] === 'fine' && E.N.ready, '저장이 막혀도 화면은 뜨고 △');
  E = open({ audio: 'locked' }); let a = E.plug(0, XBOX); E.wait(200); E.press(a, 4); E.wait(4500); E.press(a, 2); assert(E.row('rowSound')[0] === 'fine' && /리모컨의 확인/.test(E.row('rowSound')[1]) && /소리만/.test(E.text('verdict')), '소리가 잠겨 있으면 푸는 법', E.row('rowSound')); assert(E.rings <= 2, '잠긴 동안 쌓였다가 한꺼번에 안 울림', E.rings);
  E.unlock = true; E.key('Enter', 13); E.wait(700); assert(E.row('rowSound')[0] === 'good', '풀리면 바로 ✓', E.row('rowSound'));
  E = open({ audio: '' }); a = E.plug(0, XBOX); E.wait(200); E.press(a, 4); E.wait(400); assert(E.row('rowSound')[0] === 'bad' && !E.errors, '소리 기능이 없는 브라우저도 멈추지 않음', E.row('rowSound'));
  E = open(); a = E.plug(0, 'Weird pad 1234', { mapping: '', axes: [0, 0] }); E.wait(200); E.press(a, 4); E.wait(400); assert(E.row('rowPad')[0] === 'fine' && /모르는 패드/.test(E.text('pad0')) && !/[AB] 버튼을 두 번/.test(E.text('advice')), '버튼 자리를 모르는 패드: 맞추기를 권하고, 틀릴 글자는 안 말함', E.text('advice'));
}

console.log('\n[5] 조이콘');
{
  let E = open(); const q = E.plug(0, PAIR); E.wait(200); E.press(q, 4); E.wait(300); assert(/가로로 쥐고/.test(E.text('pad0')) && E.keys(0).map(k => k[0]).join(' ') === '오른쪽 아래 위 왼쪽 SL SR + −', 'TV에 붙은 조이콘은 글자 대신 자리로', E.keys(0));
  E = open({ tv: false }); const J = E.N.joycon, jc = { ok: true, kind: 'R', name: '조이콘 (R)', player: 0, hold: 0, gyro: 0, stick: { x: 2048, y: 2048 }, accel: { x: 0, y: 0, z: 1 } }; J.list.push(jc); E.wait(300);
  assert(/조이콘 \(R\)/.test(E.text('pad0')) && /흔들어/.test(E.text('pad0')), 'PC에 연결한 조이콘은 몸짓까지'); jc.hold = J.BTN.TRIGGER; jc.gyro = 250; E.wait(60);
  assert(E.lit(0, 'now') === 'ZR' && /scaleX\(0\.500\)/.test(E.ids.pad0.kids[3].kids[0].style.transform), '누른 칸과 흔든 만큼의 막대', E.lit(0, 'now')); assert(E.ids.rowKeys.b.txt === '키보드', 'PC에서는 키보드');
  // 한 자리에 둘 (셋째 조이콘은 P1이 함께 씀): 내려놓은 것만 보이면 쥔 것이 고장 난 것 같음
  const jl = { ...jc, kind: 'L', name: '조이콘 (L)', hold: 0, gyro: 0 }; J.list.push(jl); jc.hold = 0; jc.gyro = 0; E.wait(60); assert(/조이콘 \(R\)/.test(E.text('pad0')), '한 자리에 둘이면 보던 것 그대로');
  jl.hold = J.BTN.LEFT; E.wait(60); assert(/조이콘 \(L\)/.test(E.text('pad0')) && !!E.lit(0, 'now'), '다른 쪽을 누르면 그쪽이 보임', E.text('pad0')); jl.hold = 0; E.wait(60); assert(/조이콘 \(L\)/.test(E.text('pad0')), '떼도 방금 누른 쪽 그대로');
  // 조이콘만 있어도 나갈 수 있음: 아래 버튼 두 번
  J.nav(0, J.BTN.B, jc); E.wait(1200); const said = E.toasts(); assert(!E.home && /아래 버튼을 한 번 더/.test(said), '조이콘 아래 버튼 한 번 = 물어봄', said);
  J.nav(0, J.BTN.B, jc); E.wait(600); assert(E.home === 1, '한 번 더 = 홈으로', E.home);
}

console.log('\n[5-2] 닳아서 쏠린 스틱');
{
  const E = open(), a = E.plug(0, PRO, { axes: [0.38, 0, 0, 0] }), dot = () => E.ids.pad0.kids.find(k => k.className === 'pad-body').kids[0].kids[0].style.transform; E.wait(200); E.press(a, 5); assert(/하나씩 눌러/.test(E.text('pad0')), '처음엔 버튼을 눌러 보라고');
  E.wait(1600); assert(/밀려 있어요/.test(E.text('pad0')) && /translate\(0px/.test(dot()) && /R/.test(E.lit(0, 'did')), '쏠린 스틱은 그렇다고 알려 주고 점은 가운데로 (눌러 본 칸은 그대로 남음)', [E.text('pad0'), dot()]);
  a.axes[0] = -1; E.wait(60); assert(/translate\(-24px/.test(dot()), '밀면 끝까지'); assert(/스틱 -1\.00,0\.00/.test((E.wait(400), E.text('code'))), '사진 줄에는 고치기 전 값', E.text('code'));
}

console.log('\n[6] 사진 줄');
assert(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|new Image/.test(CHECK + INLINE), '화면에만 보여 주고 아무 데도 안 보냄');
console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exitCode = fail ? 1 : 0;
