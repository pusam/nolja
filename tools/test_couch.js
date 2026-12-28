// 소파 조작 테스트: 가짜 조이콘·게임패드·키보드·화면 요소로 메뉴 고르기와 알림을 확인 (shared/joycon.js + pads.js + couch.js). TV는 tools/test_tv.js
//  실행: node tools/test_couch.js
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..');
let now = 1.0, ticks = null;
const docEvents = {}, winEvents = {};
const fire = (map, type, e) => { if (type === 'keydown' || type === 'pointerdown') touched = everTouched = true; for (const f of map[type] || []) f(e); };
function classes() { const c = new Set(); return { add: x => c.add(x), remove: x => c.delete(x), contains: x => c.has(x), toggle: (x, on) => (on ? c.add(x) : c.delete(x)) }; }
function mkEl(sel, rect, opt = {}) {
  const e = Object.assign({ sel, clicks: 0, disabled: false, tabIndex: 0, classList: classes(), kids: [], events: [],
    getBoundingClientRect: () => e.rect, focus() { doc.activeElement = e; fire(docEvents, 'focusin', { target: e }); }, scrollIntoView() {},
    click() { e.clicks++; if (e.onclick) e.onclick(); }, dispatchEvent(ev) { e.events.push(ev.type); },
    matches: s => s.split(',').some(p => { p = p.trim(); return p === e.sel || (p === 'input[type=range]' && e.range); }) }, opt);
  e.rect = rect;
  return e;
}
const box = (x, y, w = 100, h = 40) => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h });
function layerEl(kids) {
  const e = mkEl('.layer', box(0, 0, 1000, 800));
  e.kids = kids; e.closeCount = 0; e.close = () => { e.closeCount++; e.open = false; };
  e.querySelectorAll = () => e.kids; e.querySelector = s => e.kids.find(k => k.sel === s) || null; e.contains = x => e.kids.includes(x);
  e.scrollHeight = 2000; e.clientHeight = 800; e.scrolled = 0; e.scrollBy = o => { e.scrolled += o.top; }; e.parentElement = null;
  return e;
}
const rootClass = classes();
const doc = { activeElement: null, hidden: false, documentElement: { classList: rootClass }, body: { appendChild: n => { doc.kids.push(n); } }, kids: [],
  getElementById: id => doc.kids.find(k => k.id === id) || null,
  createElement: () => { const n = { kids: [], style: {}, classList: classes(), setAttribute() {}, appendChild(c) { n.kids.push(c); n.children = n.kids; c.remove = () => { n.kids.splice(n.kids.indexOf(c), 1); }; }, children: [] }; return n; },
  addEventListener: (t, f) => { (docEvents[t] = docEvents[t] || []).push(f); } };
// 가짜 방문 기록: 사람이 누른 적 없이(손 안 댄 채) 넣은 기록은 진짜 브라우저처럼 뒤로 가기가 건너뜀
let gamepads = [], wakes = [], hist = [{ state: null, touched: true }], at = 0, left = 0, touched = false, everTouched = false;
const history = { get state() { return hist[at].state; }, pushState: s => { hist.length = at + 1; hist.push({ state: s, touched }); at++; },
  back() { let i = at - 1; if (at > 0 && !hist[at].touched) i = -1; if (i < 0) { left++; return; } at = i; touched = false; fire(winEvents, 'popstate', {}); },
  go(n) { if (at + n < hist.length) { at += n; fire(winEvents, 'popstate', {}); } } };
const wakeLock = { request: async () => { const l = { released: false, on: {}, addEventListener: (t, f) => { l.on[t] = f; }, release: async () => { l.released = true; if (l.on.release) l.on.release(); } }; wakes.push(l); return l; } };
const sandbox = { console, Math, performance: { now: () => now * 1000 }, document: doc, Event: class { constructor(t) { this.type = t; } },
  history, navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130', wakeLock, userActivation: { get hasBeenActive() { return everTouched; } }, getGamepads: () => gamepads }, getComputedStyle: () => ({ overflowY: 'auto' }),
  setTimeout: () => 0, setInterval: f => { ticks = f; return 0; }, addEventListener: (t, f) => { (winEvents[t] = winEvents[t] || []).push(f); } };
sandbox.window = sandbox; sandbox.globalThis = sandbox;
const view = { gone: false, lost: () => view.gone, leave() {} }; sandbox.Nolja = { screen: view };   // shared/screen.js 대신: gone = 켜 둔 전체화면이 페이지를 옮기며 풀린 채
vm.createContext(sandbox);
for (const f of ['shared/joycon.js', 'shared/pads.js', 'shared/couch.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox);
const J = sandbox.Nolja.joycon, C = sandbox.Nolja.couch, B = J.BTN;
console.log('문법 OK');
let pass = 0, fail = 0;
function assert(ok, msg) { if (ok) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }

// 가짜 입력 리포트: 버튼 비트(앞면·방향키·+/−) · 스틱 · 가속도 · 배터리 (윗 4비트)
function report(jc, { m = 0, stick = [2048, 2048], acc = [0, 0, 1], bat = 8 } = {}) {
  const d = new DataView(new ArrayBuffer(48));
  d.setUint8(1, bat << 4);
  d.setUint8(2, m & 0x0f); d.setUint8(4, (m >> 4) & 0x0f); d.setUint8(3, (m >> 8) & 0x03);
  const so = jc.kind === 'R' ? 8 : 5;
  d.setUint8(so, stick[0] & 0xff); d.setUint8(so + 1, (stick[0] >> 8) | ((stick[1] & 0x0f) << 4)); d.setUint8(so + 2, stick[1] >> 4);
  for (let k = 0; k < 3; k++) for (let i = 0; i < 3; i++) d.setInt16(12 + k * 12 + 2 * i, Math.round(acc[i] * 4096), true);
  J.report(jc, { reportId: 0x30, data: d });
}
const newJc = (kind, player = 0) => ({ kind, player, name: kind === 'L' ? '조이콘 (L)' : '조이콘 (R)', ok: true, device: {}, prevBtn: 0, gyro: 0, armed: true, cool: 0, simple: 0, accel: { x: 0, y: 0, z: 1 } });
const SIDE = [0, -1, 0], UP = [1, 0, 0], FLAT = [0, 0, 1];   // 레일이 위 · 어깨가 위 · 눕힘

console.log('\n[1] 쥔 방향과 자리');
{
  const R = newJc('R'), L = newJc('L');
  J.wheel = false;
  report(R, { acc: UP }); report(L, { acc: UP });
  assert(!J.sideways(R) && !J.sideways(L), '세로로 쥐면 세로');
  let f = J.faceOf(R, B.A); assert(f.ok && !f.back, '세로 R: A = 누르기');
  f = J.faceOf(R, B.B); assert(f.back && !f.ok, '세로 R: B = 뒤로');
  f = J.faceOf(L, B.RIGHT); assert(f.ok && !f.back, '세로 L: 오른쪽 = 누르기');
  f = J.faceOf(L, B.DOWN); assert(f.back, '세로 L: 아래 = 뒤로');
  report(R, { stick: [3400, 2048], acc: UP }); let a = J.stickAxes(R); assert(a.x > 0.9 && Math.abs(a.y) < 0.05, '세로 R: 스틱 오른쪽 = 오른쪽');
  report(R, { acc: SIDE }); report(L, { acc: SIDE });
  assert(J.sideways(R) && J.sideways(L), '레일이 위를 보면 가로');
  f = J.faceOf(R, B.X); assert(f.ok && !f.back, '가로 R: 오른쪽 자리 X = 누르기');
  f = J.faceOf(R, B.A); assert(f.back && !f.ok, '가로 R: 아래 자리 A = 뒤로');
  f = J.faceOf(L, B.DOWN); assert(f.ok && !f.back, '가로 L: 오른쪽 자리 ↓ = 누르기');
  f = J.faceOf(L, B.LEFT); assert(f.back && !f.ok, '가로 L: 아래 자리 ← = 뒤로');
  report(R, { stick: [2048, 3400], acc: SIDE }); a = J.stickAxes(R); assert(a.x > 0.9, '가로 R: 스틱을 어깨 쪽으로 밀면 오른쪽');
  report(L, { stick: [2048, 3400], acc: SIDE }); a = J.stickAxes(L); assert(a.x < -0.9, '가로 L: 스틱을 어깨 쪽으로 밀면 왼쪽 (스틱이 왼쪽 끝)');
  report(L, { stick: [3400, 2048], acc: SIDE }); a = J.stickAxes(L); assert(a.y > 0.9, '가로 L: 스틱을 레일 쪽으로 밀면 위');
  report(R, { stick: [700, 2048], acc: SIDE }); a = J.stickAxes(R); assert(a.y > 0.9, '가로 R: 스틱을 레일 쪽으로 밀면 위');
  report(R, { acc: FLAT }); assert(!J.sideways(R), '눕혀 두면 세로와 같은 자리');
  J.wheel = true;
  assert(J.sideways(R), '카트(가로가 기본): 눕혀 쥐어도 가로');
  report(R, { acc: UP }); assert(!J.sideways(R), '카트: 세로로 세우면 세로');
  J.wheel = false;
}

console.log('\n[2] 다음 칸 고르기');
{
  const a = { el: 'a', rect: box(0, 0) }, b = { el: 'b', rect: box(120, 0) }, c = { el: 'c', rect: box(240, 0) }, d = { el: 'd', rect: box(0, 60) }, e = { el: 'e', rect: box(120, 60, 220) }, f = { el: 'f', rect: box(0, 120, 340) };
  const all = [a, b, c, d, e, f], go = (r, dir) => { const p = C.pick(r.rect, all.filter(x => x !== r), dir); return p && p.el; };
  assert(go(a, 'right') === 'b' && go(b, 'right') === 'c' && go(b, 'left') === 'a', '좌우: 바로 옆 칸');
  assert(go(a, 'down') === 'd' && go(d, 'up') === 'a', '위아래: 같은 줄');
  assert(go(c, 'down') === 'e', '아래 칸이 넓어도 겹치는 칸으로');
  assert(go(e, 'up') === 'b' && go(c, 'right') === null && go(a, 'up') === null, '가장자리면 없음');
  assert(go(f, 'up') === 'e', '넓은 칸에서 올라가면 가운데 가까운 칸');
}

console.log('\n[3] 스틱 → 한 칸씩');
{
  const s = { dir: '', next: Infinity };
  assert(C.tickDir(s, 0.3, 0, 1, true) === '', '살짝 밀면 안 움직임');
  assert(C.tickDir(s, 0.8, 0.1, 1, true) === 'right', '세게 밀면 한 칸');
  assert(C.tickDir(s, 0.8, 0, 1.2, true) === '', '밀고 있어도 바로는 안 되풀이');
  assert(C.tickDir(s, 0.8, 0, 1.45, true) === 'right' && C.tickDir(s, 0.8, 0, 1.5, true) === '' && C.tickDir(s, 0.8, 0, 1.62, true) === 'right', '오래 밀면 되풀이');
  assert(C.tickDir(s, 0.45, 0, 1.63, true) === '' && s.dir === 'right', '놓는 중간값은 그대로');
  { const w = { dir: '', next: Infinity }; let n = 0; for (let t = 1; t < 4; t += 0.02) if (C.tickDir(w, t < 1.1 ? 0.9 : 0.5, 0, t, true)) n++; assert(n === 1 && C.tickDir(w, 0.95, 0, 4.1, true) === 'right', '닳은 스틱: 놓아도 가운데까지 안 돌아와도 한 칸만 (예전엔 끝까지 주르륵), 다시 밀면 또 한 칸'); }
  C.tickDir(s, 0, 0, 1.7, true);
  assert(C.tickDir(s, 0, -0.9, 1.8, true) === 'down' && C.tickDir(s, 0, 0, 1.9, true) === '' && C.tickDir(s, -0.9, 0.2, 2, true) === 'left', '위아래·왼쪽');
  const g = { dir: '', next: Infinity };
  C.tickDir(g, 0.9, 0, 3, false);
  assert(C.tickDir(g, 0.9, 0, 3.1, true) === '' && C.tickDir(g, 0.9, 0, 9, true) === '', '메뉴가 아닐 때 밀고 있던 스틱은 메뉴가 떠도 안 움직임 (운전하다 일시정지)');
  C.tickDir(g, 0, 0, 9.1, true);
  assert(C.tickDir(g, 0.9, 0, 9.2, true) === 'right', '놓았다 다시 밀면 움직임');
}

console.log('\n[4] 메뉴 고르기 (조이콘)');
const start = mkEl('#btnStart', box(300, 300)), other = mkEl('#btnOther', box(300, 200)), full = mkEl('#btnFull', box(300, 100)), slider = mkEl('#vol', box(300, 400), { range: true, min: '0', max: '100', step: '1', value: '50' });
const off = mkEl('#off', box(300, 500), { disabled: true }), ghost = mkEl('#gone', box(300, 600, 0, 0));
const menu = layerEl([full, other, start, slider, off, ghost]), home = mkEl('#btnHome', box(300, 900)), inMenu = menu.querySelector; menu.querySelector = s => (s === '#btnHome' ? home : inMenu(s));
const pauseKids = [mkEl('#resume', box(100, 300)), mkEl('#quit', box(300, 300))], pause = layerEl(pauseKids);
const resultKids = [mkEl('#again', box(100, 300)), mkEl('#back', box(300, 300))], result = layerEl(resultKids);
const dlgClose = mkEl('#close', box(800, 10)), dlg = layerEl([dlgClose]);
const state = { menu: true, pause: false, result: false, wait: false }, seen = [], lost = [];
J.on('buttons', (pi, m) => seen.push(m));
C.attach({ skip: '#btnFull', playing: () => !!state.play, toastAt: () => state.at, leave: () => { if (!state.play) return false; state.left = (state.left || 0) + 1; return true; }, tick: () => { state.ticks = (state.ticks || 0) + 1; }, lost: jc => lost.push(jc),
  layers: [{ el: dlg, on: () => !!dlg.open, dialog: true, auto: true }, { el: pause, on: () => state.pause, first: '#resume', back: '#resume', auto: true }, { el: result, on: () => state.result, first: '#again', back: '#back', auto: true, wait: () => state.wait }, { el: menu, on: () => state.menu, first: '#btnStart', home: '#btnHome' }] });
const jc = newJc('R');
J.list.push(jc);
const tick = (n = 1) => { for (let i = 0; i < n; i++) { now += 0.04; ticks(); } };
const push = (stick, opt = {}) => { report(jc, Object.assign({ stick, acc: UP }, opt)); tick(); report(jc, { acc: UP }); tick(); };
const btn = m => { report(jc, { m, acc: UP }); report(jc, { acc: UP }); };
{
  btn(B.A);
  assert(seen.length === 1 && !C.current(), '고른 칸이 없으면 버튼은 게임으로 (아무 버튼이나 눌러도 시작)');
  seen.length = 0;
  tick();
  assert(!C.current(), '메뉴는 먼저 칸을 띄우지 않음');
  push([2048, 3400]);
  assert(C.current() === start && start.classList.contains('pad-focus'), '스틱을 밀면 처음 칸(시작 버튼)에 표시');
  push([2048, 3400]);
  assert(C.current() === other && !start.classList.contains('pad-focus'), '다시 밀면 위 칸으로');
  push([2048, 3400]);
  assert(C.current() === other && menu.scrolled < 0, '위쪽 칸이 건너뛸 칸(전체화면)뿐이면 화면만 굴림');
  btn(B.A);
  assert(other.clicks === 1 && !seen.length, '고른 칸이 있으면 버튼은 그 칸을 누름 (게임엔 안 감)');
  push([2048, 700]); push([2048, 700]);
  assert(C.current() === slider, '슬라이더 칸으로');
  const v0 = +slider.value;
  push([3400, 2048]);
  assert(+slider.value === v0 + 5 && slider.events.join() === 'input,change', '슬라이더: 오른쪽 = 값이 오름 · 게임에 알림');
  push([700, 2048]);
  assert(+slider.value === v0, '슬라이더: 왼쪽 = 값이 내림');
  btn(B.A);
  assert(!slider.clicks, '슬라이더는 눌리지 않음');
  push([2048, 700]);
  assert(C.current() === slider, '꺼진 칸·안 보이는 칸은 건너뜀');
  btn(B.B);
  assert(!C.current() && !seen.length, '뒤로: 고른 칸을 치움');
  btn(B.B);
  assert(seen.length === 1 && !home.clicks, '막 열었을 땐 조이콘의 뒤로 버튼도 게임으로 (아무 버튼이나 시작)');
  seen.length = 0;
  // 체크 칸은 왼쪽 끝의 작은 네모지만 글자까지가 한 줄: 오른쪽 단추에서 아래로만 내려도 안 지나침
  const check = y => { const line = { getBoundingClientRect: () => box(0, y, 800, 30) }; return mkEl('#check' + y, box(4, y + 6, 18, 18), { type: 'checkbox', closest: s => (s === 'label' ? line : null) }); };
  const keepKids = menu.kids, q = [500, 600, 700].map(x => mkEl('#q' + x, box(x, 0, 90, 30))), c1 = check(60), c2 = check(100), low = mkEl('#low', box(300, 150, 500, 20)); menu.kids = [...q, c1, c2, low];
  push([2048, 700]); push([3400, 2048]); push([3400, 2048]); const from = C.current(), way = [0, 0, 0].map(() => { push([2048, 700]); return C.current(); }); push([2048, 3400]);
  assert(from === q[2] && way[0] === c1 && way[1] === c2 && way[2] === low && C.current() === c2, '체크 칸도 아래·위로만 움직여서 고를 수 있음'); btn(B.B); menu.kids = keepKids; for (let i = 0; i < 5 && C.current() !== slider; i++) push([2048, 700]); btn(B.B); seen.length = 0;
}

console.log('\n[5] 일시정지 · 결과 · 창');
{
  state.menu = false; state.pause = true;
  tick();
  assert(C.current() === pauseKids[0], '조이콘이 있으면 일시정지 화면은 첫 칸이 바로 보임');
  push([3400, 2048]);
  assert(C.current() === pauseKids[1], '스틱으로 다음 칸');
  btn(B.B);
  assert(pauseKids[0].clicks === 1, '뒤로 = 계속하기 버튼');
  state.pause = false; state.result = true; state.wait = true;
  tick();
  btn(B.A); btn(B.B);
  assert(!resultKids[0].clicks && !resultKids[1].clicks && !seen.length, '결과가 뜬 직후엔 입력을 무시 (연타하던 아이가 바로 다시 출발하지 않게)');
  state.wait = false;
  btn(B.A);
  assert(resultKids[0].clicks === 1, '그 뒤엔 첫 칸(한 판 더)');
  btn(B.B);
  assert(resultKids[1].clicks === 1, '뒤로 = 설정으로');
  state.result = false; state.menu = true; dlg.open = true;
  tick();
  assert(C.current() === dlgClose, '창이 열리면 그 안의 칸으로');
  push([2048, 700]);
  assert(dlg.scrolled > 0, '더 갈 칸이 없으면 창 안을 굴림');
  btn(B.B);
  assert(dlg.closeCount === 1, '뒤로 = 창 닫기');
  tick();
  assert(!C.current(), '창을 닫으면 메뉴로 (표시는 지움)');
}

console.log('\n[6] 마우스 · 키보드로 돌아오면');
{
  push([2048, 3400]);
  const had = C.current();
  fire(winEvents, 'pointerdown', {});
  assert(had && !C.current(), '마우스를 누르면 표시를 치움');
  state.menu = false; state.pause = true;
  tick();
  assert(!C.current(), '마우스를 쓰는 중엔 일시정지에도 칸을 안 띄움');
  push([3400, 2048]);
  assert(!!C.current(), '스틱을 다시 밀면 표시');
  fire(docEvents, 'focusin', { target: {} });
  assert(!C.current(), '키보드로 다른 곳에 가면 표시를 치움');
  state.pause = false; state.menu = true;
  tick();
}

console.log('\n[7] 게임패드');
{
  J.list.length = 0;
  const P = { index: 0, id: 'Xbox', connected: true, mapping: 'standard', axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  const pad = () => C.pad(sandbox.Nolja.pads.live()[0]);
  const tap = i => { P.buttons[i].pressed = true; const r = pad(); P.buttons[i].pressed = false; pad(); return r; };
  gamepads = [P];
  assert(!tap(0), '고른 칸이 없으면 A는 게임으로');
  assert(tap(12) && C.current() === slider, '십자키: 칸이 보임 (이 화면에서 마지막에 고른 칸부터)');
  P.axes = [0, 1]; now += 0.05; pad(); P.axes = [0, 0]; pad();
  assert(C.current() === slider, '왼쪽 스틱 아래: 더 갈 칸이 없으면 그대로');
  P.axes = [0, -1]; now += 0.05;
  assert(pad() && C.current() === start, '왼쪽 스틱 위: 다음 칸');
  P.axes = [0, 0]; pad();
  const n0 = start.clicks;
  assert(tap(0) && start.clicks === n0 + 1, 'A = 누르기');
  assert(tap(1) && !C.current(), 'B = 뒤로');
  state.menu = false;
  tick();
  assert(!tap(0), '경기 중(메뉴 없음)엔 아무것도 안 건드림');
  state.menu = true;
  // 쓰던 패드가 빠지면 알리고 일시정지
  P.buttons[0].pressed = true; tick(); P.buttons[0].pressed = false; lost.length = 0;
  gamepads = []; tick();
  assert(lost.length === 1 && doc.getElementById('couchToasts').kids.some(x => x.textContent.includes('Xbox') || x.textContent.includes('엑스박스 패드 연결이 끊겼어요')), '쓰던 패드가 끊기면 게임에 알리고(일시정지) 화면에 알림');
  gamepads = [P]; tick();
  assert(doc.getElementById('couchToasts').kids.some(x => x.textContent.includes('엑스박스 패드 다시 연결됐어요')) && !doc.getElementById('couchToasts').kids.some(x => x.textContent.includes('끊겼어요')), '돌아오면 알림 (끊겼다는 알림은 바로 치움)');
  const said = () => doc.getElementById('couchToasts').kids.some(x => x.textContent.includes('끊겼어요')); doc.getElementById('couchToasts').kids.length = 0;
  gamepads = []; tick(); tick(); const alone = said(); gamepads = [, { ...P, index: 1, id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', buttons: P.buttons.map(() => ({ pressed: false, value: 0 })) }]; tick();
  assert(alone && !said(), '다른 패드를 대신 쥐어도 끊겼다는 알림을 치움'); gamepads = [P]; tick();
  doc.getElementById('couchToasts').kids.length = 0; J.list.push(jc);
}

console.log('\n[7-1] 키보드 · TV 리모컨');
{
  const key = (k, extra = {}) => { const e = { key: k, code: k, keyCode: 0, target: { matches: () => false }, stopped: false, prevented: false, preventDefault() { e.prevented = true; }, stopImmediatePropagation() { e.stopped = true; }, ...extra }; fire(winEvents, 'keydown', e); return e; };
  fire(winEvents, 'pointerdown', {}); now += 1; tick();
  let e = key('ArrowUp');
  assert(e.stopped && C.current(), '방향키로도 칸이 보임 (게임엔 안 감)');
  const was = C.current(); key('ArrowUp'); assert(C.current() !== was, '방향키로 옮김');
  const n1 = C.current().clicks; e = key('Enter'); assert(e.stopped && C.current().clicks === n1 + 1, 'Enter(리모컨 확인) = 고른 칸 누르기');
  key('Enter', { repeat: true }); assert(C.current().clicks === n1 + 1, '꾹 눌러도 한 번만');
  e = key('KeyA'); assert(!e.stopped, '다른 키는 게임으로');
  e = key('ArrowLeft', { target: { matches: s => s.includes('range') && !s.includes(':not') } }); assert(!e.stopped, '슬라이더 위의 좌우는 브라우저가 움직임');
  const n3 = C.current().clicks, field = { target: { matches: s => s.includes('textarea') } }; assert(!key('Enter', field).stopped && !key('ArrowDown', field).stopped && C.current().clicks === n3, '글자 칸에서는 확인과 방향키가 그 칸의 것 (골라 둔 단추가 안 눌림)');
  // PC에서는 패드와 키보드가 따로라서, 패드를 누르고 있어도 키가 그대로 먹힘 (TV는 test_tv.js)
  gamepads[0].buttons[5].pressed = true; tick(); const c2 = C.current(), n2 = c2.clicks; key('Enter'); assert(c2.clicks === n2 + 1, 'PC: 패드를 누르고 있어도 키보드는 그대로'); gamepads[0].buttons[5].pressed = false; tick();
  state.menu = false; tick();
  e = key('ArrowDown'); assert(!e.stopped, '경기 중엔 방향키가 게임으로');
}

console.log('\n[7-0] 접힌 칸 · 기다리는 동안');
{
  // 접힌 '설정' 칸 안의 슬라이더·버튼은 크기가 남아 있어도 안 고름 (제목은 고름)
  const det = {}, title = mkEl('summary', box(300, 520)), inside = mkEl('#hiddenOpt', box(300, 560)), old = menu.kids;
  title.parentElement = det; title.tagName = 'SUMMARY'; inside.parentElement = det; title.closest = inside.closest = s => (s.includes('details') && !det.open ? det : null);
  menu.kids = [start, title, inside]; state.menu = true; fire(winEvents, 'pointerdown', {}); tick();
  const key = k => fire(winEvents, 'keydown', { key: k, code: k, target: { matches: () => false }, preventDefault() {}, stopImmediatePropagation() {} });
  key('ArrowDown'); key('ArrowDown'); assert(C.current() === title, '접힌 칸은 제목까지');
  key('ArrowDown'); assert(C.current() === title, '접힌 칸 안은 안 고름 (안 보이는 설정이 바뀌지 않게)');
  det.open = true; key('ArrowDown'); assert(C.current() === inside, '펼치면 고름');
  menu.kids = old; fire(winEvents, 'pointerdown', {}); tick();
  state.menu = false; state.result = true; state.wait = true; tick();
  gamepads[0].buttons[9].pressed = true; assert(C.pad(sandbox.Nolja.pads.live()[0]) === true, '기다리는 동안엔 시작 버튼도 게임으로 안 넘김');
  gamepads[0].buttons[9].pressed = false; C.pad(sandbox.Nolja.pads.live()[0]);
  state.wait = false; state.result = false; state.menu = true; tick();
}

console.log('\n[7-3] 누르고 있던 키 · 막 뜬 화면');
{
  const key = (k, repeat = false) => { const e = { key: k, code: k, repeat, target: { matches: () => false }, preventDefault() {}, stopImmediatePropagation() { e.stopped = true; } }; fire(winEvents, 'keydown', e); return e; };
  fire(winEvents, 'pointerdown', {}); state.menu = false; tick();
  key('ArrowRight'); state.pause = true; tick();   // 오른쪽으로 핸들을 꺾은 채 같이 하던 사람이 일시정지
  let e = key('ArrowRight', true); key('ArrowRight', true);
  assert(e.stopped && C.current() !== pauseKids[1], '운전하느라 누르고 있던 방향키가 일시정지 칸을 옆(그만두기)으로 옮기지 않음');
  key('ArrowRight'); key('ArrowRight'); assert(C.current() === pauseKids[1], '떼었다 다시 누르면 옮김');
  key('ArrowLeft'); key('ArrowRight', true); assert(C.current() === pauseKids[1], '이 화면에서 누르기 시작한 키는 꾹 눌러 되풀이');
  state.pause = false; state.result = true; state.wait = true; tick(); const n = [resultKids[0].clicks, resultKids[1].clicks];
  for (const k of ['Space', 'Enter', 'NumpadEnter', 'ArrowRight']) assert(key(k).stopped && resultKids[0].clicks === n[0] && resultKids[1].clicks === n[1], `결과가 막 떴을 땐 키보드 ${k}도 안 받음`);
  assert(!key('KeyF').stopped, '전체화면 키는 그대로');
  state.wait = false; key('ArrowLeft'); const r = C.current(), m = r.clicks; key('Enter'); assert(r.clicks === m + 1, '1.5초가 지나면 키보드로도 누름');
  state.result = false; state.menu = true; fire(winEvents, 'pointerdown', {}); tick();
}

console.log('\n[7-2] 뒤로 가기');
{
  const back = () => { const e = { key: 'XF86Back', keyCode: 10009, target: { matches: () => false }, preventDefault() { e.p = true; }, stopImmediatePropagation() {} }; fire(winEvents, 'keydown', e); return e.p; };
  assert(hist.length === 2 && at === 1 && history.state.nolja === 1, '조작을 시작하면 뒤로 가기를 받을 자리를 만들어 둠');
  state.menu = false; state.play = true; tick(); state.left = 0;
  assert(back() && state.left === 1, '경기 중 리모컨 뒤로 = 일시정지 (페이지가 안 사라짐)');
  history.back(); assert(state.left === 2 && hist.length === 2 && !left, '브라우저 뒤로 가기도 일시정지');
  history.back(); assert(state.left === 3 && at === 1 && !left, '손 안 대고 또 뒤로 가도 (패드만 쓰면 브라우저는 손댄 줄 모름) 페이지에 남음');
  state.pause = true; tick(); const n = pauseKids[0].clicks;
  history.back(); assert(pauseKids[0].clicks === n + 1 && hist.length === 2, '일시정지 화면에서 뒤로 = 계속하기');
  // 놀자컵: '뒤로'가 다른 페이지(대회 화면)로 가는 것이면 뒤로 가기 자리를 되돌리지 않음 (되돌리면 가던 것이 취소됨)
  const click = pauseKids[0].click, went = []; pauseKids[0].click = () => C.away(() => went.push(at)); history.back(); assert(went.length === 1 && at === 0 && !left, '뒤로가 다른 페이지로 가는 단추면 취소되지 않고 감'); pauseKids[0].click = click;
  now += 3; everTouched = touched = true; fire(winEvents, 'pointerdown', {}); tick(); assert(at === 1 && hist.length === 2, '못 가고 남았으면 다음 조작부터 다시 지킴');
  state.pause = false; state.result = true; state.wait = true; tick();
  const m = resultKids[1].clicks; history.back();
  assert(resultKids[1].clicks === m && hist.length === 2 && !left, '결과가 막 떴을 때 뒤로를 연타해도 페이지에 남음');
  state.wait = false; state.result = false; tick(); state.left = 0;
  state.play = false; state.menu = true; tick();
  history.back(); assert(left === 1 && at === 0, '메뉴에서 뒤로 = 정말 나감 (홈으로)');
  // 패드만 쓰는 집: 키·클릭이 한 번도 없어도 (크롬은 패드 버튼도 사람이 누른 것으로 침)
  tick(); assert(hist.length === 2 && at === 0, '나가는 중엔 표시를 새로 안 넣음 (나가기가 취소되지 않게)');
  now += 3; hist.length = 1; everTouched = false; touched = false; tick(); assert(hist.length === 1, '아직 아무도 안 눌렀으면 안 넣음 (브라우저가 인정 안 함)');
  everTouched = touched = true; gamepads[0].buttons[5].pressed = true; C.pad(sandbox.Nolja.pads.live()[0]); gamepads[0].buttons[5].pressed = false; C.pad(sandbox.Nolja.pads.live()[0]); tick(); assert(hist.length === 2 && at === 1, '패드 버튼만 눌러도 뒤로 가기를 받을 자리를 만듦');
  state.menu = false; state.play = true; state.left = 0; tick(); history.back(); assert(state.left === 1 && at === 1 && left === 1, '패드만 쓰다가 리모컨 뒤로 = 일시정지');
  state.play = false; state.menu = true; tick(); history.back(); left = 1; now += 3;
  fire(winEvents, 'pointerdown', {});
}

console.log('\n[7-4] 맨 앞 메뉴에서 뒤로 두 번 = 놀자 라운지');
{
  const box = () => doc.getElementById('couchToasts').kids, says = () => box().map(x => x.textContent).filter(s => s.includes('놀자 라운지')).join();
  const pad = () => C.pad(sandbox.Nolja.pads.live()[0]), back = (wait = 1) => { now += wait; const b = gamepads[0].buttons[1]; b.pressed = true; const r = pad(); b.pressed = false; pad(); return r; }, fresh = () => { now += 9; box().length = 0; home.clicks = 0; tick(); };
  fresh(); assert(back() === true && !home.clicks && says() === 'B 버튼을 한 번 더 누르면 놀자 라운지로 가요', '처음엔 알려만 줌 (버튼은 쥔 패드에 적힌 글자로)');
  back(); assert(home.clicks === 1, '한 번 더 = 놀자 라운지로');
  fresh(); for (let i = 0; i < 20; i++) back(0.3); assert(!home.clicks, '연타해서는 안 나감');
  fresh(); back(); back(6); assert(!home.clicks && says(), '한참 뒤에 누르면 다시 알려만 줌');
  fresh(); state.menu = false; state.result = true; tick(); const m = resultKids[1].clicks; back(); state.result = false; state.menu = true; for (let i = 0; i < 6; i++) back(0.2);
  assert(resultKids[1].clicks === m + 1 && !home.clicks && !says(), '결과에서 뒤로를 연타해 메뉴로 와도 안 나감');
  fresh(); push([2048, 3400]); const had = C.current(); back(); assert(had && !C.current() && says() && !home.clicks, '고른 칸이 있었으면 표시도 치우고 알려 줌');
  fresh(); btn(B.B); const joy = says(); now += 1; btn(B.B); assert(joy.startsWith('아래 버튼을') && home.clicks === 1, '한 번 놀고 온 뒤엔 조이콘도 두 번이면 나감 (자리로 알려 줌)');
  fresh(); gamepads[0].mapping = ''; back(); assert(says().startsWith('같은 버튼을'), '배치를 모르는 패드는 글자 대신'); gamepads[0].mapping = 'standard';
  fresh(); seen.length = 0;
}

console.log('\n[8] 배터리 · 끊김 알림');
{
  const toasts = () => doc.getElementById('couchToasts') ? doc.getElementById('couchToasts').kids.map(x => x.textContent) : [];
  const j2 = newJc('L');
  report(j2, { acc: UP, bat: 8 });
  assert(j2.battery === 4 && !j2.charging && J.batteryText(j2) === '배터리 가득', '가득');
  report(j2, { acc: UP, bat: 6 });
  assert(j2.battery === 3 && J.batteryText(j2) === '배터리 넉넉', '넉넉');
  report(j2, { acc: UP, bat: 5 });
  assert(j2.charging && J.batteryText(j2) === '충전 중', '충전 중');
  assert(!toasts().length, '넉넉할 땐 알림 없음');
  report(j2, { acc: UP, bat: 2 });
  assert(toasts().some(t => t.includes('배터리가 거의 없어요')), '거의 없으면 알림');
  const n = toasts().length;
  report(j2, { acc: UP, bat: 2 }); report(j2, { acc: UP, bat: 0 });
  assert(toasts().length === n, '연결마다 한 번만');
  report(j2, { acc: UP, bat: 9 });
  assert(J.batteryText(j2) === '충전 중', '충전하면 다시 셈');
  const handlers = J.handlers;
  lost.length = 0; handlers.lost(jc);
  assert(lost[0] === jc && toasts().some(t => t.includes('연결이 끊겼어요')), '끊기면 게임에 알리고(일시정지) 화면에 알림');
  handlers.found(j2);
  assert(!toasts().some(t => t.includes('다시 연결')), '처음 연결은 조용히');
  handlers.found(jc);
  assert(toasts().some(t => t.includes('P1 조이콘 (R) 다시 연결됐어요')), '끊겼던 조이콘이 돌아오면 알림');
  J.single = true;
  handlers.lost(j2);
  assert(toasts().some(t => t.startsWith('조이콘 (L) 연결이')), '모두 P1인 게임(볼링)은 P 번호 없이');
  tick(); assert(toasts().some(t => t.startsWith('조이콘 (L) 연결이')), '둘 다 P1일 때 하나가 끊기면, 남은 하나가 있어도 알림은 그대로');
  J.single = false;
  const n2 = toasts().length;
  handlers.lost(jc); handlers.lost(jc);
  assert(toasts().length === n2 + 1 || toasts().filter(t => t.includes('P1 조이콘 (R) 연결이')).length === 1, '같은 글은 겹쳐 안 띄움');
  const at = () => { tick(); const s = doc.getElementById('couchToasts').style; return `${s.top || ''}/${s.bottom || ''}`; }, was = { ...state };
  Object.assign(state, { menu: false, play: true, pause: false, result: false });
  state.at = 'bottom'; assert(at() === 'auto/16px', '경기 중 알림은 게임이 정한 자리에: 맨 아래');
  state.at = 180.4; assert(at() === '180px/', '또는 점수판 바로 밑');
  const side = () => doc.getElementById('couchToasts').classList.contains('side'); state.at = 'right'; assert(at() === '/' && side(), '또는 오른쪽 위'); state.at = 180.4; assert(at() === '180px/' && !side(), '자리를 바꾸면 오른쪽 표시도 지움'); state.at = 'right';
  state.pause = true; assert(at() === '/' && !side(), '일시정지하면 도로 맨 위 가운데'); Object.assign(state, was); tick();
}

console.log('\n[9] 소식이 끊긴 조이콘 (브라우저가 끊김을 안 알려 줄 때)');
{
  const q = newJc('R'); q.key = 'R9'; q.name = '조이콘 (R)'; q.device = { opened: false }; J.list.length = 0; J.list.push(q); lost.length = 0;
  report(q, { acc: UP }); now += 5; J.checkQuiet();
  assert(!q.quiet && !lost.length, '한 번 늦은 건 넘어감 (화면이 잠깐 멈췄던 것일 수 있어서)');
  now += 2; J.checkQuiet();
  assert(q.quiet && lost[0] === q && J.stateText(q) === '조이콘 (R) (신호 없음)', '두 번 잇달아 늦으면 끊긴 것으로 보고 일시정지');
  report(q, { acc: UP }); assert(!q.quiet && J.stateText(q) === '조이콘 (R) ✓ 배터리 가득', '다시 소식이 오면 돌아옴');
}

console.log('\n[전체화면] 조이콘만 쓰면 브라우저가 다시 못 켜게 함');
{
  const said = () => doc.kids.filter(k => k.id === 'couchToasts').flatMap(k => k.kids).filter(k => /전체화면이 풀렸어요.*F11/.test(k.textContent)).length, hit = () => J.nav(0, B.B, jc);
  hit(); const quiet = said(); view.gone = true; hit(); const once = said(); hit(); hit();
  assert(quiet === 0 && once === 1 && said() === 1, '풀린 채로 조이콘을 누르면 F11을 한 번만 알려 줌'); view.gone = false;
}

async function awake() {
  console.log('\n[10] 화면 꺼짐 막기 · 커서');

  const settle = () => new Promise(r => setImmediate(r));
  const on = () => wakes.filter(w => !w.released).length;
  tick(); await settle();
  assert(on() === 1, '조작하는 동안 화면이 안 꺼지게 잡아 둠');
  fire(winEvents, 'pointermove', { movementX: 3 }); tick();
  assert(!rootClass.contains('couch-nocursor'), '마우스를 움직이면 커서가 보임');
  now += 4; C.used(); tick();
  assert(rootClass.contains('couch-nocursor'), '컨트롤러만 쓰면 커서를 숨김');
  now += 700; tick(); await settle();
  assert(on() === 0, '메뉴에서 10분 넘게 아무도 안 만지면 놓아 줌');
  state.menu = false; state.play = true; tick(); await settle();
  assert(on() === 1, '경기 중이면 조이콘만 휘둘러도 (버튼을 안 눌러도) 계속 켜 둠');
  now += 5000; tick(); await settle();
  assert(on() === 1, '오래 해도 계속');
  wakes[wakes.length - 1].release(); tick(); await settle(); tick(); await settle();
  assert(on() === 1, '다른 탭에 갔다 와서 풀려도 다시 잡음');
}

awake().then(() => {
  console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
  process.exitCode = fail ? 1 : 0;
});
