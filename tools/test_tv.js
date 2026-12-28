// TV 테스트: 삼성 TV는 패드를 리모컨처럼도 받음 → 한 번 누른 것이 패드로도, 키 · 커서 클릭 · 뒤로 가기로도 올 때 (shared/screen.js + pads.js + couch.js)
//  실행: node tools/test_tv.js
//  가짜 TV의 뒤로 가기는 진짜 크로미엄에서 확인한 규칙 그대로: 아무도 안 누른 페이지의 표시는 통째로 건너뛰고, 누가 한 번 누르면 미리 넣어 둔 것까지 살아남
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const SRC = ['shared/screen.js', 'shared/joycon.js', 'shared/pads.js', 'shared/couch.js'].map(read);
let pass = 0, fail = 0;
function assert(ok, msg) { if (ok) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }
const XBOX = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)', PRO = 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', PAIR = 'Joy-Con L+R (STANDARD GAMEPAD Vendor: 057e Product: 200e)';

function TV({ home = false, exit = '', alone = false, step = 0.016, words = null, ua = 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 9.0) TV Safari/537.36' } = {}) {
  const win = {}, docL = {}, timers = [], frames = { poll: 0, game: 0 }, E = { now: 1, left: 0, pads: [], paused: 0, keys: [], state: { menu: !home, play: false, pause: false } };
  const fire = (map, type, e) => { for (const f of map[type] || []) { if (e.stopped) return; f(e); } };
  const act = () => { E.ever = E.fresh = true; H.skip = false; };   // 사람이 누름 (브라우저가 앎)
  // 방문 기록: 0번은 앞 페이지, 1번부터 이 페이지
  const H = { list: [null], at: 0, skip: false };
  const goTo = (i, ui) => { if (i >= H.list.length || i < -1 || (i < 0 && alone && !ui)) return; if (i < 0) { E.left++; return; } H.at = i; fire(win, 'popstate', {}); };
  const history = { get state() { return H.list[H.at]; }, pushState: s => { if (!E.fresh) H.skip = true; E.fresh = false; H.list.length = H.at + 1; H.list.push(s); H.at++; }, go: n => { E.goes = (E.goes || 0) + 1; timers.push({ at: E.now + 0.012, f: () => { if (!E.left) goTo(H.at + n); } }); }, back: () => history.go(-1) };
  E.uiBack = () => { if (E.left) return; if (H.skip) E.left++; else goTo(H.at - 1, true); };
  E.level = () => (H.list[H.at] || {}).nolja || 0;
  E.toasts = () => (E.box ? E.box.children.map(k => k.textContent) : []);
  // 화면 요소
  const classes = () => { const c = new Set(); return { add: x => c.add(x), remove: x => c.delete(x), contains: x => c.has(x), toggle: (x, on) => (on ? c.add(x) : c.delete(x)) }; };
  class Ev { constructor(type, o = {}) { Object.assign(this, { type, isTrusted: false, defaultPrevented: false }, o); } preventDefault() { this.defaultPrevented = true; } stopImmediatePropagation() { this.stopped = true; } }
  function el(sel, x, y, o = {}) {
    const e = Object.assign({ sel, clicks: 0, tabIndex: 0, isConnected: true, classList: classes(), textContent: sel, min: '0', max: '100', step: '1', value: '50', focus() { E.doc.activeElement = e; }, scrollIntoView() {},
      getBoundingClientRect: () => ({ left: x, top: y, right: x + 100, bottom: y + 40, width: 100, height: 40 }), closest: () => null,
      matches: s => s.split(',').some(p => { p = p.trim(); return p === sel || (p === 'a[href]' && o.link) || (p === 'button' && !o.link && !o.range) || (p === 'input[type=range]' && o.range); }),
      click() { e.dispatchEvent(new Ev('click')); }, dispatchEvent(ev) { ev.target = e; fire(win, ev.type, ev); if (ev.type === 'click') { if (!ev.stopped) { e.clicks++; if (e.onclick) e.onclick(); } } else if (/^key/.test(ev.type) && !ev.stopped) E.keys.push(ev); } }, o);
    return e;
  }
  const layer = kids => { const L = { kids, querySelectorAll: () => kids, querySelector: s => kids.find(k => k.sel === s) || null, contains: x => kids.includes(x), close() { L.open = false; } }; return L; };
  E.el = el;
  E.a = el(home ? '#tennis' : '#btnStart', 100, 100, { link: home }); E.b = el(home ? '#kart' : '#mode', 100, 200, { link: home }); E.c = el('#volume', 100, 300, { range: !home, link: home });
  E.resume = el('#resume', 100, 100); E.quit = el('#quit', 100, 200);
  E.a.onclick = () => { if (!home) { E.state.menu = false; E.state.play = true; } };
  E.resume.onclick = () => { E.state.pause = false; };
  E.doc = { activeElement: null, hidden: false, querySelectorAll: s => (words || {})[s] || [], documentElement: { classList: classes(), style: { setProperty() {}, removeProperty() {} } }, body: Object.assign(el('body', 0, 0), { matches: () => false, appendChild: n => { E.box = n; } }), getElementById: id => (E.box && E.box.id === id ? E.box : null),
    createElement: () => { const n = { style: {}, classList: classes(), setAttribute() {}, children: [], appendChild(k) { n.children.push(k); k.remove = () => { n.children = n.children.filter(q => q !== k); }; } }; return n; }, addEventListener: (t, f) => { (docL[t] = docL[t] || []).push(f); } };
  const box = { console, Math, performance: { now: () => E.now * 1000 }, document: E.doc, Event: Ev, KeyboardEvent: Ev, MouseEvent: Ev, history, getComputedStyle: () => ({ overflowY: 'visible' }),
    navigator: { userAgent: ua, userActivation: { get hasBeenActive() { return !!E.ever; } }, getGamepads: () => E.pads.filter(p => p && p.shown) },
    setTimeout: (f, ms = 0) => { timers.push({ at: E.now + ms / 1000, f }); return timers.length; }, setInterval: f => { E.poll = f; return 0; }, requestAnimationFrame: f => { E.draw = f; return 0; }, addEventListener: (t, f) => { (win[t] = win[t] || []).push(f); } };
  box.window = box; box.globalThis = box; vm.createContext(box);
  for (const s of SRC) vm.runInContext(s, box);
  E.P = box.Nolja.pads; E.C = box.Nolja.couch;
  E.C.attach(home ? { pads: true, layers: [{ el: layer([E.a, E.b, E.c]), on: () => true, first: '#tennis', auto: true }] }
    : { leave: () => { if (!E.state.play) return false; E.state.pause = true; E.paused++; return true; }, playing: () => E.state.play,
      layers: [{ el: layer([E.resume, E.quit]), on: () => E.state.pause, first: '#resume', back: '#resume', auto: true }, { el: layer([E.a, E.b, E.c]), on: () => E.state.menu, first: '#btnStart', home: exit }] });
  // 시간 흘리기: 4ms씩. 25Hz로 살피고, 게임 화면은 60Hz로 패드를 읽음
  E.wait = ms => {
    for (const end = E.now + ms / 1000; E.now < end - 1e-6;) {
      E.now += 0.004;
      for (const p of E.pads) if (p && p.buttons.some(b => b.pressed)) { p.shown = true; act(); } else if (p && p.axes.some(v => Math.abs(v) > 0.5)) p.shown = true;   // 버튼이나 스틱을 움직여야 페이지에 보임. 버튼은 '사람이 누름'으로도 침
      for (let i = 0; i < timers.length; i++) if (timers[i].at <= E.now) { const [t] = timers.splice(i--, 1); t.f(); }
      if (E.now >= frames.poll) { frames.poll = E.now + 0.04; E.poll(); }
      if (E.draw && E.now >= (frames.draw || 0)) { const f = E.draw; frames.draw = E.now + step; E.draw = null; f(E.now * 1000); }
      if (!home && E.now >= frames.game) { frames.game = E.now + step; const seen = E.P.frame(); for (const p of seen) if (!E.C.pad(p)) p.buttons.forEach((b, i) => { if (b.pressed && !(p.raw.was || [])[i] && E.state.play && !E.state.pause) E.hits = (E.hits || 0) + 1; }); for (const p of E.pads) if (p) p.was = seen.filter(q => q.raw === p).flatMap(q => q.buttons.map(b => b.pressed)); }
    }
  };
  // 리모컨: 진짜 키 · 커서 클릭 · 뒤로
  E.key = (type, key, o = {}) => { act(); const at = E.doc.activeElement || E.doc.body, e = new Ev(type, { isTrusted: true, key, code: key, target: at, ...o }); fire(win, type, e); if (!e.stopped) E.keys.push(e); return e; };
  E.remote = (key, hold = 60) => { E.key('keydown', key); E.wait(hold); E.key('keyup', key); E.wait(260); };
  E.click = target => { act(); for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) { const e = new Ev(type, { isTrusted: true, target }); fire(win, type, e); if (type === 'click' && !e.stopped) { target.clicks++; if (target.onclick) target.onclick(); } } };
  E.plug = (i, id, o = {}) => (E.pads[i] = { index: i, id, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), shown: false, ...o });
  E.wake = p => { p.buttons[5].pressed = true; E.wait(80); p.buttons[5].pressed = false; E.wait(700); };   // 안내대로 R을 한 번
  // 패드를 누르면 TV가 하는 일: 0번 자리 = 확인(키나 커서 클릭) · 1번 자리 = 뒤로 · 12~15 = 방향키. lead: TV 쪽이 패드보다 얼마나 늦게 오나 (음수면 먼저)
  const ARROW = { 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' };
  E.tvSide = (n, how) => { if (n === 1) { if (how.backKey) E.key('keydown', 'XF86Back', { keyCode: 10009 }); else E.uiBack(); } else if (n === 0) { if (how.cursor) E.click(how.cursor); else E.key('keydown', 'Enter'); } else if (ARROW[n]) E.key('keydown', ARROW[n]); };
  E.press = (p, n, { lead = 20, hold = 120, ...how } = {}) => {
    if (lead < 0) { E.tvSide(n, how); E.wait(-lead); }
    p.buttons[n].pressed = true; p.buttons[n].value = 1;
    if (lead >= 0) { E.wait(Math.max(4, lead)); E.tvSide(n, how); }
    E.wait(hold); p.buttons[n].pressed = false; p.buttons[n].value = 0; E.wait(8);
    if (n === 0 && !how.cursor) E.key('keyup', 'Enter'); if (ARROW[n]) E.key('keyup', ARROW[n]);
    E.wait(500);
  };
  return E;
}
const LEADS = [-200, -110, -70, -30, -4, 0, 12, 40, 120];   // 음수면 TV가 먼저 보냄
const each = (f, leads = LEADS) => leads.map((lead, i) => [lead, f(lead)]).filter(([, ok]) => !ok).map(([lead]) => lead + 'ms');   // 어긋난 시간차들
const ok = (bad, msg) => assert(!bad.length, msg + (bad.length ? ` — 어긋난 시간차 ${bad.join(' ')}` : ''));

console.log('\n[1] 메뉴: 한 번 누르면 한 번만 (TV가 먼저 보내든 나중에 보내든)');
{
  const ready = id => { const E = TV(), p = E.plug(0, id); E.wake(p); E.press(p, 13); return [E, p]; };   // 방향키를 한 번 누르면 첫 칸이 보임
  ok(each(lead => { const [E, p] = (() => { const E = TV(), p = E.plug(0, PRO); E.wake(p); return [E, p]; })(); E.press(p, 1, { lead }); return !E.a.clicks && !E.left && E.level() === 4; }), '칸이 안 보일 때 프로콘 A를 눌러도 (게임이 시작으로 받음) 홈으로 안 나가짐');
  ok(each(lead => { const [E, p] = ready(XBOX); const c = E.C.current(); E.press(p, 13, { lead }); return c === E.a && E.C.current() === E.b; }), '방향키 ↓ = 한 칸만');
  ok(each(lead => { const [E, p] = ready(XBOX); E.press(p, 13, { lead }); E.press(p, 0, { lead }); return E.b.clicks === 1 && E.a.clicks === 0; }), '엑스박스 A = 고른 칸 한 번 (확인 키로도 와도)');
  ok(each(lead => { const [E, p] = ready(XBOX); E.press(p, 13, { lead }); E.press(p, 0, { lead, cursor: E.a }); return E.b.clicks === 1 && E.a.clicks === 0 && !E.state.play; }), '엑스박스 A = 고른 칸만 (TV 커서가 다른 칸 위에 있어도 안 눌림)');
  for (const backKey of [false, true]) ok(each(lead => { const [E, p] = ready(PRO); E.press(p, 13, { lead }); E.press(p, 1, { lead, backKey }); return E.b.clicks === 1 && !E.left && E.level() === 4; }), `프로콘 A = 고른 칸 한 번, 홈으로 안 나가짐 (${backKey ? '돌아가기 키' : '뒤로 가기'}로도 와도)`);
  ok(each(lead => { const [E, p] = ready(PRO); E.press(p, 13, { lead }); E.press(p, 0, { lead }); return E.b.clicks === 0 && !E.left; }), '프로콘 B = 뒤로 (확인으로 안 눌림)');
}

console.log('\n[2] 경기: 버튼을 눌러도 안 멈추고 안 나가짐');
{
  const match = (...ids) => { const E = TV(), ps = ids.map((id, i) => E.plug(i, id)); ps.forEach(p => E.wake(p)); E.press(ps[0], 13); E.a.onclick(); E.wait(100); return [E, ...ps]; };   // 메뉴에서 이미 뭔가 눌렀음
  ok(each(lead => { const [E, p] = match(PRO); for (let i = 0; i < 5; i++) E.press(p, 1, { lead, hold: 90 }); return !E.paused && !E.left && E.level() === 4 && E.hits === 5; }), '프로콘 A를 다섯 번 (TV는 뒤로 다섯 번)');
  ok(each(lead => { const [E, p] = match(XBOX); for (let i = 0; i < 5; i++) E.press(p, 1, { lead, hold: 300 }); return !E.paused && !E.left && E.hits === 5; }), '엑스박스 B = 카트 브레이크 다섯 번');
  // 둘이 같이 누름: 뒤로가 연달아 옴
  const [E, a, b] = match(PRO, PRO); let worst = 4;
  for (const gap of [0, 4, 12, 30, 60]) { E.uiBack(); E.wait(gap); E.uiBack(); E.wait(4); worst = Math.min(worst, E.level()); a.buttons[1].pressed = b.buttons[1].pressed = true; E.wait(150); a.buttons[1].pressed = b.buttons[1].pressed = false; E.wait(700); }
  assert(!E.left && !E.paused && E.level() === 4 && worst < 4, '프로콘 둘이 A를 같이 눌러 뒤로가 두 번 연달아 와도 그대로');
  a.buttons[1].pressed = true; E.wait(30); for (let i = 0; i < 12; i++) { E.uiBack(); E.wait(110); } a.buttons[1].pressed = false; E.wait(500);
  assert(!E.left && !E.paused, 'A를 꾹 누르는 동안 뒤로가 되풀이되어 와도 그대로');
  a.axes[0] = -1; let got = 0; for (let i = 0; i < 20; i++) { if (!E.key('keydown', 'ArrowLeft', { repeat: i > 0 }).stopped) got++; E.wait(50); } a.axes[0] = 0; E.key('keyup', 'ArrowLeft'); E.wait(300);
  assert(!got && !E.keys.some(k => k.type === 'keydown'), '스틱을 왼쪽으로 밀고 있을 때 오는 방향키는 게임에 안 감 (P2 카트가 같이 안 꺾임)');
  // 나눠 쥔 조이콘
  const [F, q] = match(PAIR); F.P.people = () => 2; F.wait(50);
  assert(F.P.live().length === 2, '합쳐진 조이콘 = 두 사람 것'); for (const n of [13, 14, 3, 1]) F.press(q, n, { lead: -30 }); assert(!F.paused && !F.left && !F.keys.some(k => k.type === 'keydown'), '나눠 쥔 조이콘의 버튼이 방향키 · 뒤로로 와도 그대로');
}

console.log('\n[3] 진짜 리모컨은 그대로');
{
  const E = TV(); E.wait(200);
  E.remote('ArrowDown'); assert(E.C.current() === E.a, '방향키 = 칸이 보임'); E.remote('ArrowDown'); assert(E.C.current() === E.b, '한 칸씩'); E.remote('Enter'); assert(E.b.clicks === 1, '확인 = 누르기');
  E.remote('ArrowDown'); const v = +E.c.value; E.remote('ArrowRight'); assert(E.C.current() === E.c && +E.c.value > v, '슬라이더는 좌우로 값을 바꿈');
  E.click(E.b); E.wait(200); assert(E.b.clicks === 2 && !E.C.current(), '커서로 누르기 = 그 칸 한 번');
  const slide = E.key('keydown', 'KeyQ'); assert(!slide.stopped, '다른 키는 바로 게임으로'); E.keys.length = 0;
  E.click(E.a); E.wait(200); assert(E.state.play, '커서로 시작');
  E.key('keydown', 'Enter'); E.wait(700); E.key('keyup', 'Enter'); const mid = E.keys.map(k => k.type).join(); E.wait(200);
  assert(mid === 'keydown' && E.keys.map(k => k.type).join() === 'keydown,keyup' && E.keys.every(k => k.code === 'Enter'), '경기 중 확인은 누르고 떼는 순서 그대로 게임에 감 (볼링 힘 모으기)');
  E.uiBack(); E.wait(300); assert(E.paused === 1 && !E.left && E.level() === 4, '경기 중 뒤로 = 일시정지');
  E.uiBack(); E.wait(400); assert(!E.state.pause && !E.left, '일시정지에서 뒤로 = 계속하기 (빨리 두 번 눌러도 됨)');
  E.key('keydown', 'XF86Back', { keyCode: 10009 }); E.wait(300); assert(E.paused === 2, '돌아가기 키도 일시정지');
  const W = TV(); W.wait(200); W.remote('ArrowDown'); const at = W.C.current(), n = at.clicks, field = { matches: s => s.includes('textarea'), clicks: 0, isConnected: true }, typed = ['Enter', 'ArrowLeft', 'ArrowDown'].map(k => W.key('keydown', k, { target: field })); W.wait(300); const kept = W.C.current() === at; W.click(field); W.wait(300);
  assert(typed.every(e => !e.stopped) && field.clicks === 1 && kept && at.clicks === n && W.state.menu, '이름을 적는 칸에서는 확인 · 방향키 · 누르기가 다 그 칸의 것 (TV 글자판이 열리고, 골라 둔 단추는 안 눌림)'); assert(W.key('keydown', 'XF86Back', { keyCode: 10009, target: field }).stopped, '돌아가기는 거기서도 돌아가기');
  E.state.pause = false; E.wait(400); E.key('keydown', 'XF86Back', { keyCode: 10009 }); E.uiBack(); E.wait(400); assert(E.paused === 3 && E.state.pause && !E.left, '돌아가기 한 번이 키와 뒤로 가기로 둘 다 와도 한 번만 (멈췄다 바로 풀리지 않음)');
  E.state.pause = false; E.state.play = false; E.state.menu = true; E.wait(400);
  E.uiBack(); E.wait(400); assert(E.left === 1, '메뉴에서 뒤로 = 홈으로 나감');
  const G = TV(); G.wait(100); G.remote('ArrowDown'); G.key('keydown', 'GoBack'); G.wait(300); assert(G.left === 1, '돌아가기 키로도 나감');
  const U = TV(); U.wait(100); U.uiBack(); assert(U.left === 1, '아무것도 안 누르고 뒤로 = 바로 나감 (브라우저 규칙)');
  // 주소를 바로 열어서 앞 페이지가 없음: 메뉴에서 뒤로를 두 번 누르면 브라우저가 알아서 닫음 (뒤로가 영영 막히지 않게)
  const D = TV({ alone: true }); D.wait(100); D.remote('ArrowDown'); D.uiBack(); D.wait(4000); assert(!D.left && D.level() === 0, '앞 페이지가 없으면 이 페이지의 맨 처음에 남음');
  D.uiBack(); assert(D.left === 1, '한 번 더 누르면 브라우저가 닫음'); const D2 = TV({ alone: true }); D2.wait(100); D2.remote('ArrowDown'); D2.uiBack(); D2.wait(400); D2.remote('ArrowDown'); assert(D2.level() === 4 && !D2.left, '남아서 계속 놀면 다시 지킴');
}

console.log('\n[4] 홈 화면');
{
  const ready = id => { const E = TV({ home: true }), p = E.plug(0, id); E.wake(p); return [E, p]; };
  for (const [id, n, name] of [[PRO, 1, '프로콘 A'], [XBOX, 0, '엑스박스 A']]) ok(each(lead => {
    const [E, p] = ready(id); E.press(p, 13, { lead }); let openAt = 0, upAt = 0; E.b.onclick = () => { openAt = E.now; };
    E.press(p, n, { lead, hold: 200 }); upAt = E.now - 0.5; E.wait(600); return E.b.clicks === 1 && !E.left && E.level() === 4 && openAt >= upAt;
  }), `${name}로 게임 열기: 한 번만, 버튼을 놓은 뒤에 (넘어가기가 취소되지 않게)`);
  { let got = 0; for (let i = 0; i < 12; i++) { const [E, p] = ready(XBOX); E.wait(i * 7); p.buttons[0].pressed = true; E.wait(24); p.buttons[0].pressed = false; E.wait(700); got += E.a.clicks; } assert(got === 12, `홈에는 게임 루프가 없어도 아주 짧게(0.024초) 누른 것까지 먹음 (${got}/12)`); }
  ok(each(lead => { const E = TV({ home: true }), p = E.plug(0, XBOX); E.wait(320); E.press(p, 0, { lead }); const first = E.a.clicks, seen = E.C.current() === E.a; E.press(p, 0, { lead }); return !first && seen && E.a.clicks === 1 && !E.left; }), '패드를 깨운 첫 누름은 칸만 보여 주고, 그다음 누름에 열림');
  const E = TV({ home: true }); E.wait(100); E.remote('ArrowRight'); E.remote('Enter', 40); assert(E.a.clicks === 1, '리모컨 확인 = 바로 열림');
  E.uiBack(); E.wait(300); assert(E.left === 1, '홈에서 리모컨 뒤로 = 나감');
}

console.log('\n[5] 특별한 경우');
{
  // 상표 없는 패드의 방향키가 엉뚱한 번호(6번)에 있어도, '버튼 맞추기'로 맞췄으면 앎
  const E = TV(), one = E.plug(0, XBOX), odd = E.plug(1, 'Odd pad', { mapping: '', axes: [0, 0], buttons: Array.from({ length: 12 }, () => ({ pressed: false, value: 0 })) }), t = E.P.startTune();
  E.wake(one); E.wake(odd); const hit = i => { odd.buttons[i].pressed = true; E.P.stepTune(t); odd.buttons[i].pressed = false; E.P.stepTune(t); };
  E.P.stepTune(t); [0, 4, 5, 7, 6, 0, 1, 2, 3, 8, 9].forEach(hit); assert(t.done, '방향키를 4·5·7·6번에 맞춤'); E.wait(700); E.C.poll();
  if (!E.C.current()) E.remote('ArrowDown'); const from = E.C.current(); odd.buttons[6].pressed = true; E.wait(20); E.key('keydown', 'ArrowDown'); E.wait(100); odd.buttons[6].pressed = false; E.wait(300);
  assert(from === E.a && E.C.current() === E.b, '맞춘 패드의 방향키도 한 칸만');
  // 패드 하나(P1) + TV에 꽂은 진짜 키보드(P2)
  const F = TV(), p = F.plug(0, XBOX); F.wake(p); F.a.onclick(); F.wait(100); p.axes[0] = -1; F.wait(40);
  F.key('keydown', 'ShiftRight'); F.keys.length = 0; const e = F.key('keydown', 'ArrowLeft'); assert(!e.stopped && F.keys.length === 1, '패드 하나 + 키보드로 둘이 하면 P2의 방향키는 바로 게임으로 (같은 쪽으로 꺾어도)');
  const q = F.plug(1, XBOX); F.wake(q); p.axes[0] = -1; F.wait(40); assert(F.key('keydown', 'ArrowLeft').stopped, '패드가 둘이면 겹친 방향키를 버림');
  // 장면이 뜸한 TV(1초에 10장면)에서 톡 누름: 장면 사이에 지나가도 한 번은 먹고, TV가 키 · 뒤로로 또 보내도 두 번은 아님
  { const slow = id => { const E = TV({ step: 0.1 }), p = E.plug(0, id); E.wake(p); E.press(p, 13); return [E, p]; };
    for (const [id, n, name] of [[XBOX, 0, '엑스박스 A'], [PRO, 1, '프로콘 A']]) {
      ok(each(lead => { const [E, p] = slow(id); E.press(p, 13, { lead }); E.press(p, n, { lead, hold: 44 }); return E.b.clicks === 1 && !E.a.clicks && !E.left; }), `느린 TV의 메뉴: ${name}를 톡 누르면 한 번`);
      ok(each(lead => { const [E, p] = slow(id); E.a.onclick(); E.wait(200); for (let i = 0; i < 6; i++) { E.wait(i * 17); E.press(p, n, { lead, hold: 44 }); } return E.hits === 6 && !E.paused && !E.left; }), `느린 TV의 경기: ${name}를 톡톡 여섯 번이면 여섯 번`);
    } }
  // 고장 난 버튼 하나가 늘 눌려 있음
  const G = TV(), s = G.plug(0, XBOX); s.buttons[5].pressed = true; G.wait(3000); G.remote('ArrowDown'); const n = G.C.current().clicks; G.remote('Enter'); const early = G.C.current().clicks - n; G.state.pause = false; G.wait(9000); G.remote('Enter');
  assert(!early && G.a.clicks === 1, '버튼 하나가 눌린 채 고장 나도 10초 뒤엔 리모컨이 먹힘');
  // 아주 늦게 보이는 패드: 메뉴에서 나가는 것만은 0.25초까지 기다려 봄 (나가면 되돌릴 수 없으니까)
  for (const lead of [-120, -230]) { const L = TV({ home: true }), p = L.plug(0, PRO); L.wake(p); L.press(p, 13); L.press(p, 1, { lead }); assert(!L.left && L.level() === 4, `TV의 뒤로가 ${-lead}ms 먼저 와도 홈에서 안 나가짐`); }
  // 페이지가 바뀌면 패드를 한 번 눌러야 보임 → TV가 안 쓰는 L·R부터 누르라고 알려 주고, 패드가 보이면 치움
  { const I = TV(); I.wait(1500); assert(I.toasts().some(x => x.includes('L이나 R')), '패드가 안 보이면 L이나 R을 누르라고 알려 줌'); I.wake(I.plug(0, PRO)); assert(!I.toasts().length, '패드가 보이면 안내를 치움');
    const H = TV({ home: true }); H.wait(1500); assert(H.toasts().length === 1, '홈 화면에서도 알려 줌'); }
  // 메뉴의 '놀자 라운지' · '전체화면'도 버튼을 놓은 뒤에 (겹쳐 온 뒤로가 넘어가기나 전체화면을 취소하지 않게)
  for (const sel of ['#btnHome', '#btnFull']) ok(each(lead => {
    const E = TV(), p = E.plug(0, PRO); let at = 0; E.b.matches = (m => s => m(s) || s.split(',').some(x => x.trim() === sel))(E.b.matches); E.b.onclick = () => { at = E.now; };
    E.wake(p); E.press(p, 13); E.press(p, 13, { lead }); E.press(p, 1, { lead, hold: 200 }); const up = E.now - 0.5; E.wait(600); return E.b.clicks === 1 && at >= up && !E.left;
  }), `${sel === '#btnHome' ? '홈으로 가기' : '전체화면'}도 버튼을 놓은 뒤에 한 번`);
  for (const [id, n, name] of [[XBOX, 1, '엑스박스 B'], [PRO, 0, '프로콘 B']]) ok(each(lead => {
    const E = TV({ exit: '#mode' }), p = E.plug(0, id); let at = 0; E.b.onclick = () => { at = E.now; }; E.wake(p);
    E.press(p, n, { lead }); const said = E.toasts().some(x => x.includes('놀자 라운지')), early = E.b.clicks || E.a.clicks; E.wait(600); E.press(p, n, { lead, hold: 200 }); const up = E.now - 0.5; E.wait(600);
    return said && !early && E.b.clicks === 1 && !E.a.clicks && at >= up && !E.left;
  }), `메뉴에서 ${name} 두 번 = 놀자 라운지로 한 번 (TV가 뒤로·확인으로 또 보내도), 버튼을 놓은 뒤에`);
  // 패드를 깨운 첫 누름이 클릭으로도 옴 (홈에서 게임을 열고 막 넘어왔을 때)
  ok(each(lead => { const K = TV(), p = K.plug(0, XBOX); K.wait(300); K.press(p, 0, { lead, cursor: K.a }); return K.a.clicks === 0 && !K.state.play; }, LEADS.filter(v => v >= -70)), '패드를 깨운 첫 누름이 커서 클릭으로도 와도 메뉴가 안 눌림');
  // 화면에 적힌 말: TV에는 키보드·마우스가 없으니 리모컨 말로
  const page = () => { const k = t => { const e = { textContent: t, remove() { e.gone = true; } }; return e; }, w = { enter: k('Enter'), arrow: k('←'), f: k('F'), hint: k('클릭 = P1 · 우클릭 = P2'), help: k('아이 도움 = 공이 천천히') }; w.map = { '.start-hint kbd, .keyboard-hint kbd': [w.arrow, w.enter], 'button kbd': [w.f], '.selection-hint .hint': [w.hint, w.help], '.selection-hint .hint:not(.help-hint)': [w.hint] }; return w; };
  const wt = page(), wp = page(); TV({ words: wt.map }); TV({ words: wp.map, ua: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130' });
  assert(wt.enter.textContent === '확인' && wt.arrow.textContent === '←' && wt.f.gone && wt.hint.textContent.includes('리모컨'), '화면에 적힌 키보드·마우스 말을 리모컨 말로');
  assert(wt.help.textContent.startsWith('아이 도움') && ['kart', 'tennis'].every(g => { const h = fs.readFileSync(path.join(__dirname, '..', 'games', g, 'index.html'), 'utf8'), at = h.indexOf('selection-hint'); return at > 0 && /<(span|p|div) class="hint help-hint"/.test(h.slice(at, at + 900)); }), "그 아래 '아이 도움' 설명은 TV에서도 그대로 보임");
  assert(wp.enter.textContent === 'Enter' && !wp.f.gone && wp.hint.textContent.startsWith('클릭'), 'PC에서는 적힌 그대로');
  // 전체화면에서 패드 버튼이 TV의 '뒤로'로도 가서 전체화면만 풀린 것이면 경기를 멈추지 않음 (일곱 게임이 물어봄)
  { const E = TV(), p = E.plug(0, PRO); E.wake(p); E.wait(900); const calm = E.C.byPad(); p.buttons[1].pressed = true; E.wait(60); const hot = E.C.byPad(); p.buttons[1].pressed = false; E.wait(900); const after = E.C.byPad(), W = TV({ ua: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130' }), q = W.plug(0, PRO); W.wake(q); q.buttons[1].pressed = true; W.wait(60);
    const asks = ['tennis', 'kart', 'bowling', 'neon', 'baseball', 'field', 'golf'].every(g => /'fullscreenchange', \(\) => \{ if \(!document\.fullscreenElement && !\(COUCH && COUCH\.byPad\(\)\)\) pause\(\);/.test(fs.readFileSync(path.join(__dirname, '..', 'games', g, g + '.js'), 'utf8')));
    assert(!calm && hot && !after && !W.C.byPad() && asks, '패드 버튼과 겹쳐 전체화면이 풀리면 경기는 그대로 · 리모컨이나 PC에서 풀면 일시정지'); }
  // PC는 기다리지 않음
  const W = TV({ ua: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130' }); W.wait(100); W.key('keydown', 'ArrowDown'); assert(W.C.current() === W.a, 'PC에서는 바로'); assert(W.level() === 1, 'PC에서는 표시 하나만');
}

console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
