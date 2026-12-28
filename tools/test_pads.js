// 게임패드 테스트: 상표마다 다른 버튼 자리·합쳐진 조이콘·표준이 아닌 패드·P1/P2 자리·끊김·버튼 맞추기 (shared/screen.js + joycon.js + pads.js)
//  실행: node tools/test_pads.js
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..');
const code = f => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function assert(ok, msg) { if (ok) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }

const XB = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)', PRO = 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)';
const PAIR = 'Joy-Con L+R (STANDARD GAMEPAD Vendor: 057e Product: 200e)', JR = 'Joy-Con (R) (STANDARD GAMEPAD Vendor: 057e Product: 2007)', GEN = 'USB Gamepad (Vendor: 0079 Product: 0011)';
const mk = (index, id, { mapping = 'standard', nb = 17, na = 4 } = {}) => ({ index, id, mapping, connected: true, axes: Array(na).fill(0), buttons: Array.from({ length: nb }, () => ({ pressed: false, value: 0 })), rum: [],
  vibrationActuator: { playEffect(t, o) { this.owner.rum.push(o); return Promise.resolve(); } } });
// 브라우저 하나 흉내: hid = WebHID가 있나, ua = 브라우저 이름표
function env({ hid = false, ua = 'Chrome', saved = {} } = {}) {
  const E = { slots: [null, null, null, null], store: { ...saved }, events: [], ms: 1000 };
  const sb = { console, Math, performance: { now: () => E.ms }, setTimeout: () => 0, setInterval: () => 0, addEventListener() {},
    document: { documentElement: { classList: { toggle() {} }, style: { removeProperty() {} } }, addEventListener() {} },
    navigator: { userAgent: ua, getGamepads: () => E.slots.slice(), ...(hid ? { hid: {} } : {}) } };
  sb.window = sb; sb.globalThis = sb;
  sb.Nolja = { store: { get: (k, d) => (k in E.store ? JSON.parse(JSON.stringify(E.store[k])) : d), set: (k, v) => { E.store[k] = JSON.parse(JSON.stringify(v)); } } };
  vm.createContext(sb);
  for (const f of ['shared/screen.js', 'shared/joycon.js', 'shared/pads.js']) vm.runInContext(code(f), sb);
  E.P = sb.Nolja.pads; E.P.people = () => E.people || (sb.Nolja.joycon.single ? 1 : 2); E.J = sb.Nolja.joycon;
  E.plug = (i, id, o) => { const g = mk(i, id, o); g.vibrationActuator.owner = g; E.slots[i] = g; E.P.live(); return g; };   // 붙자마자 한 번 읽힘 (손을 뗀 채)
  E.unplug = i => { E.slots[i] = null; };
  for (const n of ['change', 'lost', 'found']) E.P.on(n, p => E.events.push(n + (p ? ':' + p.name : '')));
  return E;
}
const down = (g, ...list) => { g.buttons.forEach((b, i) => { b.pressed = list.includes(i); b.value = b.pressed ? 1 : 0; }); };
const pressed = p => p.buttons.map((b, i) => (b.pressed ? i : -1)).filter(i => i >= 0).join();

console.log('\n[1] 버튼에 적힌 글자대로');
{
  const E = env(), x = E.plug(0, XB), p = E.plug(1, PRO);
  down(x, 0); down(p, 1);
  let [a, b] = E.P.live();
  assert(pressed(a) === '0' && pressed(b) === '0', '엑스박스 A(아래 자리)와 프로콘 A(오른쪽 자리)가 같은 뜻');
  down(x, 1); down(p, 0); [a, b] = E.P.live();
  assert(pressed(a) === '1' && pressed(b) === '1', 'B도');
  down(x, 2); down(p, 3); [a, b] = E.P.live();
  assert(pressed(a) === '2' && pressed(b) === '2', 'X도 (프로콘 X는 위 자리)');
  down(x, 3); down(p, 2); [a, b] = E.P.live();
  assert(pressed(a) === '3' && pressed(b) === '3', 'Y도');
  down(p, 4, 7, 9, 14); [a, b] = E.P.live();
  assert(pressed(b) === '4,7,9,14', '어깨·시작·방향키는 그대로');
  assert(a.name === '엑스박스 패드' && b.name === '프로콘', '이름');
  down(p); p.axes[2] = -0.9; [a, b] = E.P.live();
  assert(b.axes[0] === -0.9, '오른쪽 스틱으로도 됨');
  const wake = mk(2, XB); down(wake, 0, 9); E.slots[2] = wake;   // 브라우저는 버튼을 처음 누를 때 패드를 보여 줌
  assert(pressed(E.P.live()[2]) === '', '깨우려고 누른 버튼은 아무것도 안 누른 것으로 (메뉴가 저절로 안 눌리게)');
  down(wake); E.P.live(); down(wake, 0); assert(pressed(E.P.live()[2]) === '0', '한 번 뗐다 누르면 됨'); E.unplug(2);
  assert(['DualSense Wireless Controller', 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)'].every(id => E.P.nameOf(id) === '플스 패드') && E.P.nameOf('Microsoft X-Box One pad') === '엑스박스 패드' && E.P.nameOf(GEN) === '게임패드', '상표 알아보기');
}

console.log('\n[1-2] 장면이 뜸할 때 (느린 TV): 장면 사이에 눌렀다 뗀 버튼도 한 번');
{
  const E = env(), x = E.plug(0, XB), read = (ms, f = 'live') => { E.ms = ms; return E.P[f](); };   // frame = 게임이 장면마다 · live = 그 사이에 메뉴 쪽(couch.js)이 살핌
  read(2000, 'frame'); down(x, 0); read(2040); down(x);
  assert(pressed(read(2080)[0]) === '', '지금 모습(live)은 뗀 그대로');
  let [p] = read(2100, 'frame');
  assert(pressed(p) === '0' && p.buttons[0].ago > 0.05 && p.buttons[0].ago < 0.09 && p.buttons[0].value === 1, `다음 장면에 누른 것으로 (${Math.round(p.buttons[0].ago * 1000)}ms 전에 누름)`);
  assert(pressed(read(2200, 'frame')[0]) === '', '그 한 장면만');
  down(x, 1); read(2240); [p] = read(2300, 'frame'); const [q] = read(2400, 'frame');
  assert(pressed(p) === '1' && p.buttons[1].ago > 0.05 && pressed(q) === '1' && q.buttons[1].ago === undefined, '계속 누르고 있으면 누른 때는 처음 한 번만 알려 줌');
  down(x); read(2500, 'frame'); down(x, 2); read(2516, 'frame'); [p] = read(2532, 'frame'); down(x); read(2548, 'frame'); down(x, 2); const [f] = read(2564, 'frame');
  assert(f.buttons[2].ago < 0.001, '빠른 화면에서는 누른 때 = 지금'); down(x); read(2600, 'frame');
  down(x, 0); read(2640); down(x); assert(pressed(read(4000, 'frame')[0]) === '', '한참 전에 누른 것(다른 탭에 갔다 옴)은 버림');
  down(x, 0); read(4040); E.unplug(0); read(4060); const y = E.plug(0, GEN, { mapping: '', nb: 12 }); assert(pressed(read(4100, 'frame')[0]) === '' && y.index === 0, '빠진 패드가 누른 것은 같은 번호로 새로 꽂은 패드에 안 넘어감');
  const T = env({ ua: 'SMART-TV Tizen 9.0' }), g = T.plug(0, PAIR, { nb: 22 }); T.J.single = false; T.ms = 5000; T.P.frame(); down(g, 3); T.ms = 5040; T.P.live(); down(g); T.ms = 5100; const [l, r] = T.P.frame();
  assert(pressed(l) === '' && pressed(r) !== '', '나눠 쥔 조이콘은 누른 사람 것만');
}

console.log('\n[1-3] 버튼 이름으로 안내할 때 (grip): 그 사람이 쥔 것');
{
  const E = env(), at = (ms, i) => { E.ms = ms; const g = E.P.grip(i); return `${g.kind} ${g.kind === 'pad' ? [0, 4, 5].map(g.btn).join() : ''}`.trim(); };
  assert(at(1000, 0) === 'key' && at(1000, 1) === 'key', '아무것도 없으면 키보드');
  E.plug(0, XB); assert(at(1400, 0) === 'pad A,LB,RB' && at(1400, 1) === 'key', '엑스박스 패드는 적힌 글자로');
  const o = E.plug(1, GEN, { mapping: '', nb: 12 }); assert(at(1800, 1) === '', '버튼 자리를 모르는 패드는 이름을 말하지 않음'); E.unplug(1);
  const T = env({ ua: 'SMART-TV Tizen 9.0' }); T.ms = 1000; assert(T.P.grip(0).kind === '', 'TV에서 아무것도 안 쥐었으면 키보드 이름을 말하지 않음');
  T.J.single = false; T.plug(0, PAIR, { nb: 22 }); T.ms = 1400; assert(T.P.grip(0).kind === 'side' && T.P.grip(1).kind === 'side', '나눠 쥔 조이콘은 자리로');
}

console.log('\n[2] 합쳐진 조이콘 (브라우저가 L·R을 한 패드로 보여 줄 때)');
{
  const E = env({ ua: 'SMART-TV Tizen 9.0' }), g = E.plug(0, PAIR, { nb: 22 });
  E.J.single = false;
  let L = E.P.live();
  assert(L.length === 2 && L[0].name === '조이콘 (L)' && L[1].name === '조이콘 (R)' && L[0].player === 0 && L[1].player === 1, '둘이 할 때: L은 P1, R은 P2로 나눔');
  down(g, 13); L = E.P.live(); assert(pressed(L[0]) === '0' && pressed(L[1]) === '', '가로로 쥔 L: ↓ 버튼(오른쪽 자리) = A');
  down(g, 14); L = E.P.live(); assert(pressed(L[0]) === '1', 'L: ← 버튼(아래 자리) = B');
  down(g, 15); L = E.P.live(); assert(pressed(L[0]) === '2', 'L: → 버튼(위 자리) = X (카트 드리프트)');
  down(g, 12); L = E.P.live(); assert(pressed(L[0]) === '3', 'L: ↑ 버튼(왼쪽 자리) = Y (카트 아이템)');
  down(g, 3); L = E.P.live(); assert(pressed(L[1]) === '0' && pressed(L[0]) === '', '가로로 쥔 R: X 버튼(오른쪽 자리) = A');
  down(g, 1); L = E.P.live(); assert(pressed(L[1]) === '1', 'R: A 버튼(아래 자리) = B');
  down(g, 2, 21); L = E.P.live(); assert(pressed(L[1]) === '2,5', 'R: Y(위 자리) = X · SR = R');
  down(g, 8, 9); L = E.P.live(); assert(pressed(L[0]) === '9' && pressed(L[1]) === '9', '− 와 + 가 각자의 일시정지');
  down(g); g.axes = [0, -1, 0, 0]; L = E.P.live(); assert(L[0].axes[0] === -1 && L[1].axes[0] === 0, 'L 스틱을 어깨 쪽으로 밀면 왼쪽');
  g.axes = [1, 0, 0, 0]; L = E.P.live(); assert(L[0].axes[1] === -1, 'L 스틱을 레일 쪽으로 밀면 위');
  g.axes = [0, 0, 0, -1]; L = E.P.live(); assert(L[1].axes[0] === 1, 'R 스틱을 어깨 쪽으로 밀면 오른쪽');
  g.axes = [0, 0, -1, 0]; L = E.P.live(); assert(L[1].axes[1] === -1, 'R 스틱을 레일 쪽으로 밀면 위');
  g.axes = [0, 0, 0, 0]; E.J.single = true; L = E.P.live();
  assert(L.length === 1 && L[0].name === '조이콘 (L+R)', '혼자 할 때는 한 패드로');
  E.J.single = false; E.plug(1, XB); L = E.P.live();
  assert(L.length === 2 && L[0].name === '조이콘 (L+R)' && L[1].name === '엑스박스 패드', '둘이 하는데 다른 패드가 있으면 안 나눔 (한 사람이 L·R을 다 쥔 것)');
  E.people = 3; L = E.P.live();
  assert(L.length === 3 && L.map(p => p.name).join() === '조이콘 (L),조이콘 (R),엑스박스 패드', '셋이 하면(볼링) L · R · 패드 하나씩');
  E.people = 0; E.unplug(1); E.P.live(); E.P.busy = () => true; E.plug(1, XB); L = E.P.live();
  assert(L.length === 3 && L[0].half === 'L' && L[1].player === 1, '경기 중에 다른 패드가 켜져도 나눠 쓰던 조이콘은 그대로 (갑자기 안 먹히지 않게)');
  E.unplug(0); E.P.live(); E.slots[2] = g; g.index = 2; assert(E.P.live().length === 3, '경기 중에 조이콘이 꺼졌다 다른 번호로 켜져도 나눠 쓰던 그대로');
  g.index = 0; E.unplug(2); E.slots[0] = g; E.P.busy = () => false; E.unplug(1); E.P.live();
  const tt = E.P.startTune(); E.P.stepTune(tt); down(g, 3); E.P.stepTune(tt);
  assert(tt.i === -1 && tt.note, '나눠 쓰는 조이콘은 맞추기를 안 받음 (맞추면 한 사람 것이 되어 버림)'); down(g);
  assert(!E.events.some(e => e.startsWith('lost')), '나누고 합치는 건 끊김이 아님');
}

console.log('\n[3] PC 크롬: WebHID로 연결한 조이콘과 겹치지 않게');
{
  const E = env({ hid: true }), r = E.plug(0, JR);
  assert(E.P.live().length === 1 && E.P.live()[0].joy, '조이콘 연결을 아직 안 눌렀으면 패드로라도 됨');
  E.J.list.push({ kind: 'R', ok: true, seat: 0, player: 0, name: '조이콘 (R)' });
  assert(E.P.live().length === 0, '연결하면 패드 쪽은 뺌 (한 번 누른 게 두 번 먹지 않게)');
  E.plug(1, PRO);
  let L = E.P.live();
  assert(L.length === 1 && L[0].name === '프로콘' && L[0].player === 1, '조이콘이 P1이면 프로콘은 P2 (조이콘 연결을 안 눌러도 바로 잡힘)');
  E.unplug(0); r.connected = false; E.plug(0, PAIR, { nb: 22 }); L = E.P.live();
  assert(L.length === 1 && L[0].name === '프로콘', '합쳐진 조이콘도 WebHID로 받고 있으면 뺌');
}

console.log('\n[4] P1 · P2 자리');
{
  const E = env(); E.plug(0, XB); E.plug(1, PRO);
  const seat = () => E.P.live().map(p => p.name[0] + (p.player + 1)).join(' ');
  assert(seat() === '엑1 프2', '먼저 붙은 패드가 P1');
  E.J.swapped = true; assert(seat() === '엑2 프1', 'P1 ↔ P2 바꾸기가 패드에도 됨');
  E.unplug(0); assert(seat() === '프1', '하나가 빠져도 남은 패드 자리는 그대로');
  E.plug(0, XB); assert(seat() === '엑2 프1', '다시 붙으면 빈자리로');
  E.J.single = true; assert(E.P.live().every(p => p.player === 0), '혼자 하는 모드면 모두 P1');
  E.J.single = false; assert(seat() === '엑2 프1', '둘이 하는 모드로 돌아오면 원래 자리');
  E.unplug(0); E.unplug(1); E.P.live(); E.plug(0, PRO); E.plug(1, XB);
  assert(seat() === '프1 엑2', '둘 다 꺼졌다가 순서가 바뀌어 돌아와도 원래 자리 (패드 번호가 바뀌어도 알아봄)');
  // 똑같은 패드 둘: 붙어 있는 동안 이름표가 안 바뀌고, 하나만 꺼졌다 켜지면 제 이름표로
  const T = env(), tag = () => T.P.live().map(p => p.tag.slice(XB.length) || '첫째').join(); T.plug(0, XB); const one = tag(); T.plug(1, XB); const two = tag();
  T.unplug(0); const left = tag(); T.plug(0, XB);
  assert(one === '첫째' && two === '첫째,#2' && left === '#2' && tag() === '첫째,#2', `똑같은 패드 둘을 구분 (${one} → ${two} → ${left} → ${tag()})`);
  // TV: 나눠 쓰던 조이콘 중 L만 꺼지면 브라우저는 'Joy-Con (R)' 하나로 바꿔 보여 줌 → R은 P2 그대로, L만 끊긴 것으로
  const V = env({ ua: 'SMART-TV Tizen 9.0' }), vg = V.plug(0, PAIR, { nb: 22 }); down(vg, 13, 3); V.P.watch(); down(vg); V.P.watch(); down(vg, 13, 3); V.P.watch(); V.P.busy = () => true; V.events.length = 0;
  V.unplug(0); V.plug(0, JR, { nb: 17 }); let now2 = V.P.live(); V.P.watch();
  assert(now2.length === 1 && now2[0].player === 1 && V.events.filter(e => e.startsWith('lost')).join() === 'lost:조이콘 (L)', `나눠 쓰다 L만 꺼지면 R은 P2 그대로 · L만 끊김 (P${now2[0].player + 1} · ${V.events.join(' ')})`);
  V.events.length = 0; V.plug(0, PAIR, { nb: 22 }); V.P.watch(); now2 = V.P.live();
  assert(now2.map(p => p.name + (p.player + 1)).join() === '조이콘 (L)1,조이콘 (R)2' && V.events.filter(e => e.startsWith('found')).join() === 'found:조이콘 (L)', 'L이 돌아오면 다시 L은 P1 · R은 P2');
  V.J.single = true; V.P.busy = () => false; V.P.watch(); down(V.slots[0], 0); V.P.watch(); down(V.slots[0]); V.P.watch(); V.events.length = 0; V.unplug(0); V.plug(0, JR); V.P.watch();
  assert(V.events.some(e => e === 'lost:조이콘 (L+R)'), '혼자 둘 다 쥐고 하다 하나가 꺼지면 끊김으로 알림 (같은 번호에 다른 패드가 들어온 것도 알아챔)');
  // 혼자 패드로 하던 중에 예전에 연결해 둔 조이콘이 깨어나도 패드가 P1 그대로. 한 번도 안 누른 패드 자리는 비켜 주지 않음
  const W = env({ hid: true }), wx = W.plug(0, XB); W.P.watch(); const idleSeats = W.P.seatsInUse().length; down(wx, 0); W.P.watch();
  assert(idleSeats === 0 && W.P.seatsInUse().join() === '0', '쓰고 있는 패드 자리만 차지한 것으로');
  const F = env(); F.J.list.push({ kind: 'L', ok: true, seat: 1, player: 1 }); F.plug(0, XB);
  assert(F.P.live()[0].player === 0, '조이콘이 P2면 패드는 P1');
  // 패드 셋이 켜져 있고 둘만 쓸 때: 켜져만 있는 패드가 자리를 차지해서 두 사람이 같은 P가 되지 않게
  const three = (use, busy) => { const X = env(), g = [X.plug(0, XB), X.plug(1, GEN), X.plug(2, PRO)]; X.P.busy = () => !!busy; for (const i of use) { down(g[i], 0); X.P.live(); down(g[i]); X.P.live(); } return X.P.live().map(q => q.player + 1); };
  const pairs = [[0, 1], [1, 0], [0, 2], [2, 0], [1, 2], [2, 1]].map(u => { const s = three(u), one = three([u[0]]); return [u.join('→'), s[u[0]] !== s[u[1]], s.join(''), s[u[0]] === one[u[0]]]; });
  assert(pairs.every(q => q[1]), `패드 셋 중 어느 둘을 써도 P1과 P2로 (${pairs.map(q => q[0] + ':' + q[2]).join(' ')})`);
  assert(pairs.every(q => q[3]), '먼저 만진 사람 자리는 나중 사람이 만져도 그대로 (고르던 캐릭터가 남의 것이 되지 않게)');
  assert(three([]).join('') === '121' && three([0]).join('') === '121', '아무도 안 만졌거나 하나만 쓰면 먼저 붙은 차례대로');
  { const X = env(), g = [X.plug(0, XB), X.plug(1, GEN), X.plug(2, PRO)]; down(g[0], 0); X.P.live(); down(g[0]); X.P.busy = () => true; down(g[2], 0); const during = X.P.live()[2].player; down(g[2]); X.P.live(); X.P.busy = () => false; const after = X.P.live()[2].player;
    assert(during === 0 && after === 1, '경기 중에는 자리를 안 바꾸고, 끝나면 바꿈'); }
}

console.log('\n[5] 표준 배치가 아닌 패드');
{
  const E = env(), g = E.plug(0, GEN, { mapping: '', nb: 12, na: 10 });
  g.axes[9] = 3.2857;
  let p = E.P.live()[0];
  assert(!p.known && pressed(p) === '', '가만히 있으면 아무것도 안 눌림');
  const hat = { 12: -1, 15: -0.4286, 13: 0.1429, 14: 0.7143 };
  assert(Object.entries(hat).every(([b, v]) => { g.axes[9] = v; return pressed(E.P.live()[0]) === b; }), '윈도우: 9번 축으로 오는 방향키 ↑→↓←');
  g.axes[9] = -0.7143; assert(pressed(E.P.live()[0]) === '12,15', '대각선 (↑→)');
  g.axes[9] = 3.2857; down(g, 9); assert(pressed(E.P.live()[0]) === '9', '시작 버튼 (9번)');
  const Q = env(), q = Q.plug(0, GEN, { mapping: '', nb: 10, na: 10 }); q.axes[9] = 3.2857; down(q, 9);
  assert(pressed(Q.P.live()[0]) === '9', '버튼 열 개짜리도 시작은 9번');
  const F = env(), x = F.plug(0, 'Generic X-Box pad (Vendor: 1234 Product: 5678)', { mapping: '', nb: 11, na: 8 });
  x.axes[2] = x.axes[5] = -1; down(x, 7); x.axes[7] = -1; p = F.P.live()[0];
  assert(pressed(p) === '9,12' && p.axes[0] === 0, '리눅스 xpad 순서: 시작 7번 · 방향키 6·7번 축 (가만히 -1인 트리거 축에 안 속음)');
}

console.log('\n[6] 끊김 · 진동 · 글');
{
  const E = env(), a = E.plug(0, XB), b = E.plug(1, XB);
  E.P.watch(); assert(E.events.join() === 'change', '새로 붙으면 화면을 다시 그림');
  E.unplug(1); E.P.watch(); assert(!E.events.some(e => e.startsWith('lost')), '한 번도 안 누른 패드가 빠지면 조용히');
  E.plug(1, XB); down(E.slots[1], 0); E.P.watch(); E.events.length = 0;
  E.unplug(1); E.P.watch(); assert(E.events.includes('lost:엑스박스 패드'), '쓰던 패드가 빠지면 알림 (똑같은 패드가 하나 더 있어도)');
  E.plug(1, XB); E.P.watch(); assert(E.events.includes('found:엑스박스 패드'), '돌아오면 알림');
  { E.P.watch(); E.events.length = 0; const g1 = E.slots[1]; E.unplug(1); E.P.watch(); assert(E.events.includes('lost:엑스박스 패드'), '돌아와서 아직 안 눌렀는데 또 빠져도 알림 (배터리가 간당간당한 패드)'); E.slots[1] = g1; E.P.watch(); }
  E.P.rumble(0, 0.5, 80); assert(a.rum.length === 1 && a.rum[0].duration === 80 && !E.slots[1].rum.length, '진동은 그 사람 패드만');
  assert(E.P.status('조', '없') === 'P1 엑스박스 패드 · P2 엑스박스 패드 연결됨 · 메뉴는 스틱이나 방향키로 골라요.', '연결 카드 글');
  { const tv = env({ ua: 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 9.0) TV Safari/537.36' }).P, pc = env().P; assert(tv.withKeys(['프로콘 ✓'], '키보드').join() === '프로콘 ✓' && tv.withKeys([], '키보드').join() === '패드 없음' && pc.withKeys(['프로콘 ✓'], '키보드').join() === '프로콘 ✓,키보드', '컨트롤러 칸: TV에는 키보드를 안 적음'); }
  {   // 버튼에 적힌 글자: 플스에는 A·B가 없음
    const PS = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', one = env(), mix = env(), nin = env(), half = env(); one.plug(0, PS); mix.plug(0, PRO); mix.plug(1, PS); nin.plug(0, PRO); half.plug(0, JR);
    const q = one.P.live()[0]; assert(one.P.okText(q) === '× 버튼' && one.P.padHint(q) === '플스 패드: 스틱으로 고르기 · × 버튼 준비 · ○ 뒤로' && one.P.goText().startsWith('× 버튼') && one.P.btn(q, 5) === 'R1' && one.P.btn(q, 14) === '←', '플스 패드는 × ○ 로 알려 줌');
    assert(one.P.pickText('') === '스틱이나 방향키로 고르고, ×를 누르면 준비 · ○는 뒤로' && mix.P.pickText('') === '스틱이나 방향키로 고르고, A나 ×를 누르면 준비 · B나 ○는 뒤로', '섞어 쥐면 둘 다 적음');
    assert(nin.P.pickText('') === '스틱이나 방향키로 고르고, A를 누르면 준비 · B는 뒤로' && half.P.pickText('') === '스틱으로 고르고, 오른쪽 버튼을 누르면 준비 · 아래 버튼은 뒤로', '닌텐도 패드 · 조이콘 하나는 그대로');
  }
  assert(E.P.goText() === 'A 버튼 / Enter' && env().P.goText() === 'Enter', '결과 화면 안내: 쥔 것에 맞게'); E.J.list.push({ kind: 'L', ok: true, seat: 1, player: 1 }); assert(E.P.goText() === '조이콘 버튼 / A 버튼 / Enter', '섞어 쥐면 둘 다'); E.J.list.length = 0; E.P.live();
  down(a, 0, 14); assert(E.P.pressText(0) === 'A ←' && E.P.labels(0).join() === '엑스박스 패드 ✓', '지금 누르는 버튼 보여 주기');
  const T = env({ ua: 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 9.0) TV Safari' });
  assert(T.P.tv && T.P.status('조', '없').includes('TV에 연결한 패드') && T.P.noHidText().includes('HDMI') && !E.P.tv, 'TV 브라우저를 알아보고 맞는 안내');
}

console.log('\n[7] 버튼 맞추기');
{
  const E = env(), g = E.plug(0, GEN, { mapping: '', nb: 12, na: 6 });
  g.axes[2] = -1;   // 가만히 있어도 -1인 축
  const t = E.P.startTune(), idle = (n = 9) => { for (let i = 0; i < n; i++) E.P.stepTune(t); };
  idle(); assert(t.i === -1, '버튼을 누를 때까지 기다림');
  down(g, 5); E.P.stepTune(t); assert(t.i === 0 && t.gp.id === GEN, '누른 패드를 고름');
  idle(); assert(t.i === 0, '누른 채로는 안 넘어감');
  down(g); idle();
  const axis = (a, v) => { g.axes[a] = v; E.P.stepTune(t); g.axes[a] = a === 2 ? -1 : 0; idle(2); };
  axis(1, 1); axis(1, -1); axis(0, 1); axis(0, -1);   // 90° 돌아간 스틱: 오른쪽 = 1번 축 +, 위 = 0번 축 +
  assert(t.i === 4, `방향 넷을 알아냄 (${t.i}단계)`);
  const btn = i => { down(g, i); E.P.stepTune(t); down(g); idle(2); };   // 확인 · 뒤로 · 드리프트 · 아이템 · 바꾸기 · 일시정지
  btn(7); btn(7); assert(t.i === 5 && t.note, '같은 버튼을 또 누르면 다른 걸 눌러 달라고 함');
  btn(3); btn(7); assert(t.i === 7 && !t.map.X, '없는 버튼은 확인을 한 번 더 눌러 건너뜀');
  btn(2); btn(6); g.axes[2] = 1; E.P.stepTune(t); g.axes[2] = -1;
  assert(t.done && E.store.padmap[GEN], '끝나면 이 기기에 저장 (트리거 축도 버튼으로)');
  down(g, 7, 6); g.axes[1] = 0.8; let p = E.P.live()[0];
  assert(p.known && pressed(p) === '0,8' && Math.abs(p.axes[0] - 0.8) < 1e-9 && p.axes[1] === 0, '그대로 읽음: 7번 = A, 6번 = 아이템 바꾸기, 1번 축 = 좌우');
  down(g); g.axes = [0.9, 0, 1, 0, 0, 0]; p = E.P.live()[0];
  assert(pressed(p) === '9' && Math.abs(p.axes[1] + 0.9) < 1e-9, '0번 축 + = 위 · 트리거 = 일시정지');
  // 창에서 안 물어보는 L·R·ZL·ZR은 맞춘 뒤에도 원래대로 (다른 데 쓴 버튼은 그것만)
  { const X = env(), x = X.plug(0, XB), q = X.P.startTune(), st = () => X.P.stepTune(q), rest = () => { x.axes[0] = x.axes[1] = 0; down(x); st(); st(); }; st(); down(x, 0); st(); rest();
    for (const [i, v] of [[0, 1], [0, -1], [1, -1], [1, 1]]) { x.axes[i] = v; st(); rest(); } for (const i of [0, 1, 2, 3, 8, 9]) { down(x, i); st(); rest(); }
    const each = [4, 5, 6, 7].map(i => { down(x, i); const r = pressed(X.P.live()[0]); down(x); return r; }); assert(q.done && each.join() === '4,5,6,7', `맞춘 뒤에도 L·R·ZL·ZR이 그대로 (${each.map(r => r || '없음').join()})`);
    down(x, 3); assert(pressed(X.P.live()[0]) === '3', '맞춘 버튼은 맞춘 대로 하나만'); down(x); }
  down(g); g.axes = [0, 0, -1, 0, 0, 0]; { const each = [4, 5, 6, 7].map(i => { down(g, i); const r = pressed(E.P.live()[0]); down(g); return r; }); assert(each.join('|') === '4|5|8|0', `6·7번을 다른 데 쓴 패드에선 그 뜻만 (${each.join('|')})`); }
  // 방향키가 9번 축으로 오는 패드 (가만히 = 3.29라서 축으로 재면 어느 쪽이든 '-'로 보임)
  const H = env(), h9 = H.plug(0, GEN, { mapping: '', nb: 12, na: 10 }); h9.axes[9] = 3.2857;
  const u = H.P.startTune(), still = () => { h9.axes[0] = 0; for (let i = 0; i < 3; i++) H.P.stepTune(u); }, stick = v => { h9.axes[0] = v; H.P.stepTune(u); still(); };
  still(); down(h9, 0); H.P.stepTune(u); h9.axes[0] = 1; down(h9); H.P.stepTune(u); still(); if (u.i === 0) stick(1); stick(-1);
  assert(u.i === 2 && u.map.right.s === 1 && u.map.left.s === -1 && u.map.left.a === 0, '고르자마자 스틱을 밀어도 그다음 왼쪽을 알아냄 (민 자리를 가만히로 착각하지 않게)');
  const w = H.P.startTune(), go = v => { h9.axes[9] = v; H.P.stepTune(w); h9.axes[9] = 3.2857; for (let i = 0; i < 3; i++) H.P.stepTune(w); };
  H.P.stepTune(w); down(h9, 0); H.P.stepTune(w); down(h9); H.P.stepTune(w); go(-0.4286); go(0.7143); go(-1); go(0.1429);
  assert(w.i === 4, '방향키 네 방향을 모두 받음');
  for (const i of [0, 1, 2, 3, 8, 9]) { down(h9, i); H.P.stepTune(w); down(h9); H.P.stepTune(w); H.P.stepTune(w); }
  h9.axes[9] = 0.7143; let q9 = H.P.live()[0]; const leftOk = q9.axes[0] === -1 && q9.axes[1] === 0; h9.axes[9] = -1; q9 = H.P.live()[0];
  assert(w.done && leftOk && q9.axes[1] === -1 && q9.axes[0] === 0 && pressed(q9) === '12', '맞춘 뒤 방향키가 방향대로');
  h9.axes[9] = 3.2857; h9.axes[0] = 0.7; q9 = H.P.live()[0]; assert(q9.axes[0] === 0.7 && pressed(q9) === '', '방향키로 맞춰도 스틱은 그대로 씀 (카트 핸들)'); h9.axes[0] = 0;
  const K = env(), k9 = K.plug(0, GEN, { mapping: '', nb: 12, na: 10 }); k9.axes[9] = 3.2857; const z = K.P.startTune(), sp = () => { K.P.stepTune(z); };
  sp(); down(k9, 0); sp(); down(k9); sp(); for (const [a, v2] of [[0, 1], [0, -1], [1, -1], [1, 1]]) { k9.axes[a] = v2; sp(); k9.axes[a] = 0; sp(); } for (const i of [0, 1, 0, 0, 0, 0]) { down(k9, i); sp(); down(k9); sp(); }
  k9.axes[9] = -1; assert(z.done && !z.map.W && pressed(K.P.live()[0]) === '12', '스틱으로 맞추고 나머지를 건너뛰어도 방향키는 그대로 씀 (카트 아이템 바꾸기)');
  // 창을 연 그 버튼에 잡히지 않음
  const O = env(), o1 = O.plug(0, XB), o2 = O.plug(1, GEN, { mapping: '', nb: 12, na: 6 }); down(o1, 0);
  const v = O.P.startTune(); O.P.stepTune(v); assert(v.i === -1, '창을 연 패드의 A가 눌린 채면 아직 안 고름');
  down(o1); O.P.stepTune(v); down(o2, 4); O.P.stepTune(v); assert(v.gp.index === 1, '손을 뗀 다음 누른 패드를 고름');
  const v2 = O.P.startTune(); down(o1); down(o2, 7); O.P.stepTune(v2); O.P.stepTune(v2); const stuck = v2.i; down(o2, 7, 1); O.P.stepTune(v2); down(o2, 7); O.P.stepTune(v2);
  o2.axes[0] = 1; O.P.stepTune(v2); assert(stuck === -1 && v2.i === 1 && v2.map.right.a === 0, '늘 눌려 있는(고장 난) 버튼이 있는 패드도 맞출 수 있음'); down(o2); o2.axes[0] = 0;
  const v3 = O.P.startTune(); O.P.stepTune(v3); const o3 = mk(2, PRO); down(o3, 5); O.slots[2] = o3; O.P.stepTune(v3); assert(v3.gp && v3.gp.index === 2, '창이 열린 뒤에 버튼을 눌러 나타난 패드는 한 번에 고름'); O.unplug(2);
  const F = env({ saved: { padmap: E.store.padmap } }), h = F.plug(2, GEN, { mapping: '', nb: 12, na: 6 }); h.axes[2] = -1; F.P.live(); down(h, 7);
  assert(pressed(F.P.live()[0]) === '0', '다음에 켜도 그대로');
  F.P.resetTune({ id: GEN, index: 2 }); assert(!F.P.live()[0].known, '되돌리기');
  assert(env({ saved: { padmap: 'x' } }).P.live().length === 0 && [{ right: null, A: null }, 7, 'x', { right: { a: 9 }, A: { b: 99 } }].every(m => { const X = env({ saved: { padmap: { [XB]: m } } }); X.plug(0, XB); return X.P.live()[0].axes.every(Number.isFinite); }), '저장된 값이 이상해도 안 깨짐');
}

console.log('\n[8] 여러 개를 켜 두었을 때: 안내는 손에 쥔 것으로');
{
  const PS = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', kd = g => `${g.kind} ${g.kind === 'pad' ? g.btn(0) + g.btn(5) : ''}`.trim();
  const E = env(), tap = (g, i) => { E.ms += 40; down(g, i); E.P.live(); E.ms += 40; down(g); E.P.live(); }, now = p => { E.ms += 400; return kd(E.P.grip(p)); };
  E.J.single = true; const x = E.plug(0, XB), d = E.plug(1, PS); assert(now(0) === 'pad ARB', '아직 아무것도 안 눌렀으면 첫 패드');
  tap(d, 5); assert(now(0) === 'pad ×R1' && E.P.mine(0).name === '플스 패드', '혼자 하는데 엑스박스 패드도 켜져 있음: 손에 쥔 플스 패드의 글자로');
  tap(x, 0); assert(now(0) === 'pad ARB', '바꿔 쥐면 그 글자로'); d.axes[0] = 1; E.ms += 40; E.P.live(); assert(now(0) === 'pad ×R1', '스틱만 밀어도'); d.axes[0] = 0; E.P.live();
  const g = E.plug(2, GEN, { mapping: '', nb: 12 }); assert(now(0) === '', '새 패드를 켜면 그걸 쥔 것으로 (이름을 모르는 패드는 이름을 말하지 않음)'); tap(d, 0); assert(now(0) === 'pad ×R1', '켜져만 있고 다른 걸 계속 쓰면 그대로'); tap(g, 3); assert(now(0) === '', '그걸 쥐면 이름을 말하지 않음'); E.unplug(2); assert(now(0) === 'pad ×R1', '빼면 전에 쓰던 것');
  E.J.single = false; E.ms += 400; assert(now(0) === 'pad ARB' && now(1) === 'pad ×R1', '둘이 하면 자리마다 제 패드');
  // 몸짓 조이콘 (WebHID): 내려놓고 다른 것으로 하면 그쪽으로, 다시 집어 들면 도로
  const H = env({ hid: true }), on = p => { H.ms += 400; return H.P.grip(p).hold; }, jc = { kind: 'R', ok: true, seat: 0, player: 0, name: '조이콘 (R)', hold: 0, stick: { x: 2048, y: 2048 }, w: { x: 0.3, y: 0, z: 0 }, lastReport: 1 };
  H.J.single = true; H.J.list.push(jc); const y = H.plug(0, XB), hit = i => { H.ms += 40; down(y, i); H.P.live(); H.ms += 40; down(y); H.P.live(); }; assert(on(0) === 'joy', '조이콘을 들고 있으면 조이콘');
  hit(0); assert(on(0) === 'joy', '들고 있는 동안은 옆 사람이 패드를 만져도 그대로'); jc.w.x = 0; H.ms += 3500; assert(on(0) === 'joy', '가만히 들고만 있어도 그대로'); hit(0); assert(on(0) === 'pad', '내려놓고 패드를 쓰면 패드');
  H.P.keyed(0); assert(on(0) === 'key', '키보드를 쓰면 키보드'); jc.w.x = 0.3; assert(on(0) === 'joy', '다시 집어 들면 조이콘');
  jc.quiet = true; jc.lastReport = H.ms / 1000; H.ms += 100; assert(on(0) === 'joy', '신호가 끊겨도 다른 걸 쓰기 전에는 그대로 (곧 돌아올 수 있음)'); hit(0); assert(on(0) === 'pad', '배터리가 다 돼서 패드로 바꿔 쥐면 패드 (흔들리던 채로 끊겼어도)');
  const Q = env({ hid: true }); Q.J.single = false; for (const [k, s] of [['L', 0], ['R', 1]]) Q.J.list.push({ kind: k, ok: true, seat: s, player: s, name: k, quiet: k === 'R', lastReport: 1 }); Q.plug(0, XB); assert(Q.P.live()[0].player === 1, 'P2 조이콘이 끊긴 뒤 새로 켠 패드는 P2 자리로');
  const T = env({ ua: 'SMART-TV Tizen 9.0' }), z = T.plug(0, XB); down(z, 0); T.P.live(); down(z); T.P.live(); T.ms += 400; T.P.keyed(0); assert(kd(T.P.grip(0)) === 'pad ARB', 'TV에서는 리모컨 키가 와도 패드 그대로');
}

console.log('\n[9] 닳아서 쏠린 스틱');
{
  let seed = 5; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296 - 0.5;
  const E = env(), x = E.plug(0, XB), at = (sec, v, noise = 0.02, k = 0) => { let most = 0, p; for (let i = 0; i < sec * 60; i++) { E.ms += 1000 / 60; x.axes[k] = v + rnd() * noise; x.axes[k + 1] = rnd() * noise; [p] = E.P.live(); most = i > 2 ? Math.max(most, Math.abs(p.axes[0])) : 0; } return { p, x: p.axes[0], most }; };
  let play = true; E.P.busy = () => play;
  assert(Math.abs(at(6, 0.45).x - 0.45) < 0.03 && Math.abs(at(6, -0.3, 0.06).x + 0.3) < 0.05, '경기 중에 멀쩡한 스틱을 살짝만 오래 밀고 있는 건 그대로 (쏠린 게 아님)'); at(1, 0); play = false;
  assert(Math.abs(at(0.8, 0.35).x) > 0.3 && Math.abs(at(1, 0.35).x) < 0.02 && E.P.live()[0].drift > 0.3, '메뉴에서 한자리에 1.2초 넘게 멈춰 있으면 쏠린 것으로 보고 뺌'); play = true;
  assert(at(0.1, 1, 0).x === 1 && at(0.1, -1, 0).x === -1 && Math.abs(at(0.1, -0.5, 0).x + 0.5) < 0.01, '끝까지 밀면 끝까지 · 안 쏠린 쪽은 그대로');
  assert(at(0.5, 0.2).most < 0.02 && at(0.1, -1).p && at(0.5, 0.33, 0.1).most < 0.06, '뗄 때마다 조금 다른 자리에 멈추고 떨려도 가운데');
  at(0.1, 1); const more = at(1, 0.46); assert(Math.abs(more.x) < 0.02 && more.most < 0.2, '경기 중에 조금 더 밀린 자리에 멈춰도 곧 가운데');
  at(0.1, 1); assert(at(0.1, 0.9, 0).x > 0.75, '쏠린 쪽으로도 세게 밀면 세게');
  for (let i = 0; i < 7; i++) { at(0.1, i % 2 ? 1 : -1); at(0.4, 0); } assert(Math.abs(at(0.1, 0.3, 0).x - 0.3) < 0.01 && !E.P.live()[0].drift, '여러 번 내리 가운데로 잘 돌아오면 잊음 (잠깐 기대고 있던 걸 쏠림으로 알았어도 풀림)');
  play = false; assert(Math.abs(at(4, 0.8).x - 0.8) < 0.03, '메뉴에서 세게 밀고 있는 건 그대로 (긴 목록을 넘기는 중)'); at(1, 0);
  at(2, 0.4, 0.02, 2); play = true; assert(at(0.5, 0.4, 0.02, 2).most < 0.02, '안 만지는 오른쪽 스틱이 쏠려 있어도 가운데'); x.axes[0] = -0.6; E.ms += 16; assert(Math.abs(E.P.live()[0].axes[0] + 0.6) < 0.01, '그때도 왼쪽 스틱은 그대로');
  // 둘이 나눠 쥔 조이콘(한 패드로 보임): 쏠린 쪽만
  const F = env(), q = F.plug(0, PAIR); for (let i = 0; i < 120; i++) { F.ms += 1000 / 60; q.axes = [0, -0.4, 0.5, 0]; F.P.live(); } q.axes = [0, -0.4, 0.5, -1]; F.ms += 16; const [L, R] = F.P.live();
  assert(L.half === 'L' && Math.abs(L.axes[0]) < 0.01 && L.drift > 0.3 && Math.abs(R.axes[1]) < 0.01 && R.axes[0] === 1, 'TV에 붙은 조이콘 둘도 하나씩 따로 바로잡음', [L.axes, R.axes]);
  // 끊겼다 다른 패드가 그 번호로 오면 잊음
  F.unplug(0); F.P.live(); const n = F.plug(0, XB); n.axes[0] = 0.3; F.ms += 16; assert(F.P.live()[0].axes[0] === 0.3, '다른 패드로 바뀌면 새로 봄');
}

// 놀자컵은 종목마다 페이지가 바뀜 → 컨트롤러가 깨어나는 차례가 달라도 P1과 P2가 안 뒤바뀌게 (진짜 shared/store.js로)
(async () => {
  console.log('\n[10] 다음 페이지로 넘어가도 제자리로');
  const tab = { session: {}, local: {}, now: 1.8e12, shut: false }, dev = pid => ({ vendorId: 0x057e, productId: pid, opened: false, async open() { this.opened = true; }, async sendReport() {}, addEventListener() {} }), R = dev(0x2007), L = dev(0x2006), rest = async () => { for (let i = 0; i < 60; i++) await null; };
  const box = m => ({ getItem: k => { if (tab.shut) throw new Error('막힘'); return k in m ? m[k] : null; }, setItem: (k, v) => { if (tab.shut) throw new Error('막힘'); m[k] = String(v); } });
  async function page(joys = []) {   // 한 탭에서 페이지 하나 열기. joys: 예전에 허락해서 저절로 붙는 조이콘
    const E = { slots: [null, null, null, null], ms: 1000, off: [], on: [] }, hid = {}, sb = { console, Math, Date: { now: () => tab.now }, performance: { now: () => E.ms }, setTimeout: f => { Promise.resolve().then(f); return 0; }, setInterval: () => 0, sessionStorage: box(tab.session), localStorage: box(tab.local),
      addEventListener: (t, f) => { if (t === 'pagehide') E.off.push(f); if (t === 'pageshow') E.on.push(f); }, document: { documentElement: { classList: { toggle() {} }, style: { removeProperty() {} } }, addEventListener() {} },
      navigator: { userAgent: 'Chrome', getGamepads: () => E.slots.slice(), hid: { getDevices: async () => joys, addEventListener: (t, f) => { hid[t] = f; } } } };
    sb.window = sb; sb.globalThis = sb; vm.createContext(sb); for (const f of ['shared/store.js', 'shared/screen.js', 'shared/joycon.js', 'shared/pads.js']) vm.runInContext(code(f), sb);
    E.P = sb.Nolja.pads; E.J = sb.Nolja.joycon; E.S = sb.Nolja.store; E.P.people = () => 2; E.J.single = false; E.J.start(); await rest();
    E.wake = async d => { hid.connect({ device: d }); await rest(); }; E.touch = (i, id) => { const g = mk(i, id); g.vibrationActuator.owner = g; E.slots[i] = g; for (const b of [[], [5], []]) { down(g, ...b); E.ms += 16; E.P.live(); E.P.watch(); } };
    E.who = () => { E.J.assign(); return [...E.J.list, ...E.P.live()].map(p => `${p.name} P${p.player + 1}`).sort().join(' · '); }; E.close = () => E.off.forEach(f => f()); E.again = () => { E.on.forEach(f => f({ persisted: true })); E.P.live(); }; return E;
  }
  const A = await page(); A.touch(0, XB); await A.wake(R); const a = A.who(); A.close(); const B = await page([R]); B.touch(0, XB); const b = B.who(); B.close();
  assert(a === '엑스박스 패드 P1 · 조이콘 (R) P2' && b === a, `패드를 먼저 쥔 사람이 P1: 다음 종목에서 조이콘이 저절로 먼저 붙어도 그대로 (${b})`);
  tab.session = {}; const C = await page([R]); await C.wake(L); const c = C.who(); C.close(); const D = await page([L, R]), d = D.who(); D.close(); assert(c === '조이콘 (L) P2 · 조이콘 (R) P1' && d === c, `조이콘 둘: 브라우저가 거꾸로 알려 줘도 그대로 (${d})`);
  tab.session = {}; const F = await page(); F.touch(0, XB); F.touch(1, PRO); const f = F.who(); F.close(); const G = await page(); G.touch(0, PRO); G.touch(1, XB); const g = G.who(); G.close(); assert(f === '엑스박스 패드 P1 · 프로콘 P2' && g === f, `패드 둘이 잠들었다 거꾸로 깨도 그대로 (${g})`);
  // 'P1 ↔ P2 바꾸기'는 저장되어 다음 페이지도 바뀐 채로 시작함 → 기억한 자리까지 또 뒤집히면 안 됨
  tab.session = {}; const H = await page([R]); H.touch(0, XB); const before = H.who(); H.J.swapped = true; H.S.set('swapped', true); H.J.assign(); H.P.live(); const h = H.who(); H.close(); const I = await page([R]); I.touch(0, XB); const i = I.who(); I.close();
  assert(before === '엑스박스 패드 P2 · 조이콘 (R) P1' && h === '엑스박스 패드 P1 · 조이콘 (R) P2' && I.J.swapped === true && i === h, `자리를 바꾸면 다음 페이지에서도 바뀐 그대로 (${before} → ${h} → ${i})`);
  // 뒤로 가기로 되살아난 홈 화면: 그 사이 게임에서 바꾼 자리를 따라가고, 떠날 때 옛 자리를 도로 적지 않음
  tab.session = {}; tab.local = {}; const O = await page(); O.touch(0, XB); const o = O.who(); O.close(); const V = await page(); V.touch(0, XB); V.touch(1, PRO); V.J.swapped = true; V.S.set('swapped', true); V.J.assign(); V.P.live(); const v = V.who(); V.close();
  O.again(); const o2 = O.who(); O.close(); const Z = await page(); Z.touch(0, PRO); Z.touch(1, XB); const z = Z.who(); Z.close(); assert(o === '엑스박스 패드 P1' && v === '엑스박스 패드 P2 · 프로콘 P1' && o2 === '엑스박스 패드 P2' && z === v, `뒤로 가기로 되살아난 페이지를 거쳐도 바꾼 자리 그대로 (${o2} → ${z})`);
  tab.session = {}; tab.local = {}; const F2 = await page(); F2.touch(0, XB); F2.touch(1, PRO); F2.close(); tab.now += 29 * 60000; const K = await page(); K.touch(0, PRO); const k = K.who(); K.close(); tab.now += 31 * 60000; const M = await page(); M.touch(0, PRO); const m = M.who(); M.close();
  assert(k === '프로콘 P2' && m === '프로콘 P1', `30분 안에는 기억하고(${k}), 더 쉬었으면 처음부터: 먼저 쥔 사람이 P1 (${m})`);
  tab.session = {}; const W = await page(); W.touch(0, XB); W.touch(1, PRO); W.J.single = true; W.close(); const Y = await page(); Y.J.single = true; Y.touch(0, PRO); assert(Y.P.live()[0].player === 0, 'P2이던 패드도 혼자 하는 판에서는 P1');
  tab.session = {}; tab.shut = true; const Q = await page([R]); Q.touch(0, XB); const q = Q.who(); Q.close(); tab.shut = false; tab.session = { 'nolja.seats.pad': '{"at":1,"map":5}', 'nolja.seats.joy': 'x' }; const U = await page([R]); U.touch(0, XB); assert(q === '엑스박스 패드 P2 · 조이콘 (R) P1' && U.who() === q, '저장이 막혔거나 깨져 있으면 예전처럼 온 차례대로');

  console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail}`);
  process.exitCode = fail ? 1 : 0;
})().catch(e => { console.log('  ✗ ' + (e && e.stack)); process.exitCode = 1; });
