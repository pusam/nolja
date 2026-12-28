/* ============================================================
 * 놀자 게임패드 — 어떤 패드든 같은 모양으로 (엑스박스 · 플레이스테이션 · 프로콘 · 상표 없는 패드 · TV에 붙은 조이콘)
 *
 *  live()          지금 쓸 수 있는 패드들. 하나 = { index 열쇠, id, name, player 지금 선수(0·1), seat 2인일 때 자리,
 *                  mapping 'standard', axes [x, y] (아래가 +), buttons[17] { pressed, value }, known 버튼 자리를 아는 패드인가,
 *                  drift 스틱이 쏠린 만큼 (0~0.6, axes에서는 이미 뺐음), joy 가로로 쥔 조이콘 하나인가, half 나눈 조이콘이면 'L'·'R', tag 끊겼다 다시 붙어도 같은 이름표, raw 원래 Gamepad }
 *  frame()         게임이 장면마다 한 번 부르는 live(): 지난 장면 뒤로 눌렀다 뗀 버튼도 이번 한 장면은 누른 것으로 · buttons[i].ago 누른 지 몇 초 됐나 (새로 누른 것만)
 *    buttons 순서는 모든 패드에서 같음: 0 A(확인) · 1 B(뒤로) · 2 X · 3 Y · 4 LB · 5 RB · 6 LT · 7 RT · 8 선택 · 9 시작 · 10·11 스틱 누르기 · 12~15 방향키 ↑↓←→ · 16 홈
 *    - 닌텐도 패드는 A·B, X·Y 자리가 엑스박스와 반대라서 버튼에 적힌 글자대로 바꿈
 *    - 조이콘 둘이 한 패드로 합쳐져 보이면("Joy-Con L+R"), 사람 수보다 컨트롤러가 적을 때 가로로 쥔 L · R 두 개로 나눔 (경기 중엔 안 바뀜)
 *    - WebHID로 연결한 조이콘은 여기서 뺌 (shared/joycon.js가 몸짓까지 받음)
 *    - 표준 배치가 아닌 패드는 짐작해서 맞춤. 사람이 '버튼 맞추기'로 맞춘 패드는 그대로 (저장: padmap)
 *  people · busy   게임이 정해 주는 함수: 지금 하는 사람 수 · 경기 중인가 (합쳐진 조이콘을 나눌지 정함)
 *  rumble(선수, 세기, ms) · rumbleKey(열쇠, 세기, ms)   진동
 *  mine(선수) 쥔 패드 (둘 이상이면 마지막에 쓴 것) · usedAt(선수) 패드·키보드를 마지막에 쓴 때 · keyed(선수) 게임이 알려 줌: 키보드를 씀
 *  holding(선수) 쥔 것 · grip(선수) 버튼 이름으로 안내할 때 { kind, hold, pad, btn(번호) } · btn(패드, 번호) · okText(패드) · okWord() · goText() · padHint(패드) · helpKey(선수, 글자) · keyHint(글) · withKeys(목록, 키보드) · pickText(평소 글)   쥔 것에 맞는 안내 글 · tvHelp(게임 조작) TV에 패드 붙이는 법
 *  labels(선수)    화면에 보일 이름들 · pressText(선수) 지금 누르는 버튼 ('A' '→' 등) · status(조이콘 글, 없을 때 글) 연결 카드 글
 *  watch()         패드가 붙고 빠지는 것 살피기 (couch.js가 부름) → on('change') · on('lost', pad) · on('found', pad)
 *  tv              TV 브라우저인가 (삼성 · LG 등: shared/screen.js가 정함)
 *  startTune() · stepTune()   버튼 맞추기 (화면은 shared/padtune.js)
 * ============================================================ */
(function () {
  'use strict';
  const N = window.Nolja = window.Nolja || {}, who = p => (N.who ? N.who(p) : `P${p + 1}`);   // 가족 이름표 (shared/store.js)
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const S = N.store || { get: (k, d) => d, set() {} };
  const J = () => N.joycon || { list: [], supported: false, swapped: false, single: false };
  const num = v => (Number.isFinite(v) ? v : 0);
  const off = () => ({ pressed: false, value: 0 });

  const P = N.pads = {
    tv: !!(N.screen && N.screen.tv),
    people: () => (J().single ? 1 : 2),
    handlers: { change: null, lost: null, found: null },
  };
  P.on = (name, fn) => { P.handlers[name] = fn; };
  const emit = (name, ...a) => { const f = P.handlers[name]; if (f) { try { f(...a); } catch (e) { console.error(e); } } };

  // ---------- 어떤 패드인가 ----------
  const productOf = id => { const m = /product:\s*([0-9a-f]{4})/i.exec(id) || /057e-([0-9a-f]{4})/i.exec(id); return m ? m[1].toLowerCase() : ''; };
  const isNintendo = id => /057e|nintendo|joy-?con|pro controller/i.test(id);
  function kindOf(id) {   // 'L' · 'R' 조이콘 하나, 'LR' 합쳐진 조이콘, 'pro', 그 밖의 닌텐도 'nin', 나머지 ''
    if (!isNintendo(id)) return '';
    const p = productOf(id);
    if (p === '200e' || /L\s*\+\s*R/i.test(id)) return 'LR';
    if (p === '2006' || /joy-?con\s*\(?L\b/i.test(id) || /left joy-?con/i.test(id)) return 'L';
    if (p === '2007' || /joy-?con\s*\(?R\b/i.test(id) || /right joy-?con/i.test(id)) return 'R';
    return p === '2009' || /pro controller/i.test(id) ? 'pro' : 'nin';
  }
  P.kindOf = kindOf;
  P.nameOf = function (id) {
    const k = kindOf(id);
    if (k) return { L: '조이콘 (L)', R: '조이콘 (R)', LR: '조이콘 (L+R)', pro: '프로콘', nin: '닌텐도 패드' }[k];
    if (/045e|x-?box|xinput|x-?360/i.test(id)) return '엑스박스 패드';
    if (/054c|dual\s?sense|dual\s?shock|playstation|\bps[345]\b|wireless controller/i.test(id)) return '플스 패드';
    return /8bitdo/i.test(id) ? '8BitDo 패드' : '게임패드';
  };

  // ---------- 버튼 맞추기로 저장한 배치 ----------
  let maps = S.get('padmap', {});
  if (!maps || typeof maps !== 'object' || Array.isArray(maps)) maps = {};
  const mapOf = gp => maps[gp.id + '#' + gp.index] || maps[gp.id] || null;
  // 맞춰 둔 칸 하나 읽기: { b: 버튼 } · { h: 방향키 'x'|'y', s: 방향 } · { a: 축, s: 방향, r: 가만히 있을 때 값 } → 0~1
  function readSpot(gp, m) {
    if (!m) return 0;
    if (m.h) return hat(gp.axes || [])[m.h] === m.s ? 1 : 0;
    if (m.b !== undefined) { const b = (gp.buttons || [])[m.b]; return b ? Math.max(num(b.value), b.pressed ? 1 : 0) : 0; }
    const v = (num((gp.axes || [])[m.a]) - num(m.r)) * num(m.s);
    return Math.max(0, Math.min(1, v));
  }

  // ---------- 생김새를 하나로 ----------
  // 방향키가 축으로 들어오는 패드: 윈도우 다이렉트인풋은 9번 축 하나에 여덟 방향(-1 위 … 시계 방향으로 2/7씩), 리눅스는 6·7번 축에 -1·0·1
  function hat(axes) {
    if (axes.length >= 10) {
      const k = (num(axes[9]) + 1) * 3.5, n = Math.round(k);
      if (n >= 0 && n <= 7 && Math.abs(k - n) < 0.12) return { x: [0, 1, 1, 1, 0, -1, -1, -1][n], y: [-1, -1, 0, 1, 1, 1, 0, -1][n] };
    } else if (axes.length === 8) {
      const x = num(axes[6]), y = num(axes[7]), full = v => Math.abs(v) > 0.9 || Math.abs(v) < 0.1;
      if (full(x) && full(y)) return { x: Math.round(x), y: Math.round(y) };
    }
    return { x: 0, y: 0 };
  }
  function shape(gp) {
    const raw = gp.buttons || [], axes = gp.axes || [], at = i => { const b = raw[i]; return b ? { pressed: !!b.pressed || num(b.value) > 0.5, value: Math.max(num(b.value), b.pressed ? 1 : 0) } : off(); };
    const map = mapOf(gp), std = gp.mapping === 'standard';
    let b = Array.from({ length: 17 }, (_, i) => at(i)), x = num(axes[0]), y = num(axes[1]);
    if (map) {
      x = readSpot(gp, map.right) - readSpot(gp, map.left); y = readSpot(gp, map.down) - readSpot(gp, map.up);
      b = b.map(off);
      [['A', 0], ['B', 1], ['X', 2], ['Y', 3], ['W', 8], ['S', 9]].forEach(([k, i]) => { const v = readSpot(gp, map[k]); b[i] = { pressed: v > 0.5, value: v }; });
      // 스틱으로 맞췄으면 방향키도, 방향키로 맞췄으면 스틱도 그대로 쓸 수 있게
      const byCross = !!map.right && map.right.a === undefined, on = i => at(i).pressed && !Object.keys(map).some(k => map[k] && map[k].b === i);
      const h = byCross ? { x: Math.sign(x), y: Math.sign(y) } : std ? { x: on(15) - on(14), y: on(13) - on(12) } : hat(axes);
      [h.y < 0, h.y > 0, h.x < 0, h.x > 0].forEach((v, k) => { b[12 + k] = { pressed: v, value: v ? 1 : 0 }; });
      for (const i of !std && axes.length === 8 && raw.length <= 11 ? [4, 5] : [4, 5, 6, 7]) if (on(i)) b[i] = at(i);   // L·R·ZL·ZR은 안 물어보니까 원래대로 (다른 데 쓴 것은 빼고 · 리눅스 순서에선 6·7이 선택·시작)
      if (byCross && map.stick && !x && !y) { x = num(axes[0]); y = num(axes[1]); }
      return { x, y, b, known: true };
    }
    if (std) {   // 오른쪽 스틱으로도 (더 많이 민 쪽). 쏠림은 스틱마다 따로 뺌: 안 만지는 오른쪽 스틱이 쏠려 있어도 카트가 옆으로 안 가게
      [x, y] = unbend(String(gp.index), x, y); const [rx, ry] = unbend(String(gp.index), num(axes[2]), num(axes[3]), 'r');
      if (Math.hypot(rx, ry) > Math.hypot(x, y) + 0.1) { x = rx; y = ry; }
    } else {
      const h = hat(axes);
      if (axes.length === 8 && raw.length <= 11) { b[9] = at(7); b[8] = at(6); b[10] = at(9); b[11] = at(10); b[6] = off(); b[7] = off(); }   // 리눅스 xpad 순서: 6 선택 · 7 시작
      if (raw.length < 16) for (const [i, on] of [[12, h.y < 0], [13, h.y > 0], [14, h.x < 0], [15, h.x > 0]]) b[i] = { pressed: on, value: on ? 1 : 0 };
    }
    if (isNintendo(gp.id)) b = [b[1], b[0], b[3], b[2], ...b.slice(4)];
    return { x, y, b, known: std };
  }
  // 닳아서 쏠린 스틱 바로잡기 (joycon.js settle). 열쇠 → 스틱마다의 기억
  const rests = {};
  function unbend(key, x, y, which = 'l') { const m = rests[key] || (rests[key] = {}), f = J().settle; return f ? f(m[which] || (m[which] = {}), x, y, clock()) : [x, y]; }
  const bentBy = key => { const m = rests[key] || {}; return Math.max((m.l && m.l.off) || 0, (m.r && m.r.off) || 0); };
  // 합쳐진 조이콘("Joy-Con L+R")을 가로로 쥔 하나로: 스틱이 왼쪽, 레일이 위 → 스틱·버튼 자리도 90° 돎 (joycon.js의 가로 쥐기와 같은 자리)
  function halfOf(gp, side) {
    const raw = gp.buttons || [], a = gp.axes || [], at = i => { const b = raw[i]; return b ? { pressed: !!b.pressed || num(b.value) > 0.5, value: Math.max(num(b.value), b.pressed ? 1 : 0) } : off(); };
    const b = Array.from({ length: 17 }, off);
    //          오른쪽 자리(A) · 아래(B) · 위(X) · 왼쪽(Y) · SL · SR · +/− · 스틱 누르기
    const from = side === 'L' ? [13, 14, 15, 12, 18, 19, 8, 10] : [3, 1, 2, 0, 20, 21, 9, 11];
    [0, 1, 2, 3, 4, 5, 9, 10].forEach((to, k) => { b[to] = at(from[k]); });
    return side === 'L' ? { x: num(a[1]), y: -num(a[0]), b, known: true } : { x: -num(a[3]), y: num(a[2]), b, known: true };
  }

  // ---------- 지금 쓸 수 있는 패드 ----------
  P.raw = function () {
    if (!nav.getGamepads) return [];
    let list;
    try { list = nav.getGamepads() || []; } catch (e) { return []; }
    return Array.from(list).filter(gp => gp && gp.connected !== false);
  };
  const overHid = kind => {   // 같은 조이콘을 WebHID로 받고 있나
    const j = J(), has = k => j.list.some(x => x.kind === k);
    return !!kind && j.supported && (kind === 'LR' ? has('L') || has('R') : has(kind));
  };
  P.busy = () => false;   // 지금 경기 중인가 (게임 화면이 정해 줌): 경기 중엔 나누기를 바꾸지 않음
  let split;   // 합쳐진 조이콘을 나눠 쓰는 중인가
  function splitNow(gp, count) {
    if (kindOf(gp.id) !== 'LR') return false;
    if (split === undefined || !P.busy()) split = P.people() >= 2 && count < P.people();   // 다른 컨트롤러로 사람 수가 차면 한 사람이 L·R을 다 쥔 것
    return split;
  }
  const seats = {}, [seatMemo, keepSeats] = N.store && N.store.seats ? N.store.seats('pad') : [{}, () => {}];   // 열쇠 → 2인일 때 자리 (다른 패드가 빠져도 안 바뀜) · 이름표 → 마지막 자리 (잠들었다 깨도, 다음 페이지로 넘어가도 제자리로)
  const tags = {}, woke = {};        // 열쇠 → 이름표 · 붙을 때부터 눌려 있던 버튼
  let touches = 0;
  const clock = () => performance.now() / 1000, seen = {}, taps = {};   // 열쇠 → 마지막으로 읽은 모습 · 그 뒤로 새로 눌린 버튼마다 누른 때 (frame이 가져감)
  let readAt = 0;
  P.edgeAt = [];   // 버튼 번호 → 어느 패드든 마지막으로 새로 누른 때 (couch.js: TV가 같은 버튼을 키로도 보냈는지)
  const ids = {}, touched = {};      // 열쇠 → 패드 id (같은 번호에 다른 패드가 들어왔는지) · 사람이 만진 차례 (켜져만 있는 패드는 없음)
  const usedAt = {}, pushed = {}, keyAt = [-9, -9];   // 열쇠 → 마지막으로 새로 누르거나 민 때 (처음엔 나타난 때) · 스틱을 밀고 있나 · 사람마다 키보드를 마지막에 쓴 때
  P.seatsInUse = () => Object.keys(seats).filter(k => (known.get(tags[k]) || {}).used).map(k => seats[k]);   // 한 번이라도 누른 패드만
  // 이름표: 끊겼다 다른 번호로 돌아와도 알아보게 패드 이름으로. 똑같은 패드가 또 있으면 #2, #3 … (붙어 있는 동안은 안 바뀜)
  //  조이콘은 L·R로: 합쳐진 것을 나눠 쓰다가 하나가 꺼져 남은 하나만 따로 보여도 같은 조이콘
  function tagOf(p) {
    if (tags[p.index]) return tags[p.index];
    const k = p.half || kindOf(p.raw.id), used = Object.keys(tags).map(i => tags[i]), base = k === 'L' || k === 'R' ? '조이콘 ' + k : p.raw.id;
    let n = 1; while (used.includes(n > 1 ? `${base}#${n}` : base)) n++;
    return (tags[p.index] = n > 1 ? `${base}#${n}` : base);
  }
  let swapped = null;
  // 앉는 자리: 앉아 있던 자리 → 마지막에 앉았던 자리 → 빈자리. 셋째부터는, 켜져만 있고 아무도 안 만진 패드의 자리를 비켜 앉음 (둘이 쓰는데 가운데 패드가 놀고 있으면 둘 다 P1이 되던 것)
  //  둘이 같은 자리면 먼저 만진 사람이 그대로 앉고 나중 사람이 옮김 (경기 중에는 안 옮김)
  function seatFor(key, n, tag) {
    const keys = Object.keys(seats).filter(k => k !== key), others = keys.map(k => seats[k]), used = keys.filter(k => touched[k]).map(k => seats[k]);
    const joy = J().list.filter(x => x.ok && !x.quiet).map(x => (x.seat === 0 || x.seat === 1 ? x.seat : x.player)), cur = seats[key];
    const order = J().swapped ? [1, 0] : [0, 1], open2 = s => !others.includes(s) && !joy.includes(s), idle = s => !!touched[key] && !used.includes(s) && !joy.includes(s);
    if (cur !== undefined && !joy.includes(cur)) return !P.busy() && keys.some(k => touched[k] < touched[key] && seats[k] === cur) && idle(1 - cur) ? 1 - cur : cur;
    if (cur === undefined && seatMemo[tag] !== undefined && open2(seatMemo[tag])) return seatMemo[tag];
    const free = [order.find(open2), order.find(idle)].find(s => s !== undefined);
    if (free !== undefined) return free;
    if (cur !== undefined) return cur;
    const open = order.find(s => !others.includes(s));
    return open !== undefined ? open : order[n % 2];
  }
  P.live = function () {
    const j = J(), raw = P.raw().filter(gp => !overHid(kindOf(gp.id))), out = [];
    const count = raw.length + j.list.filter(x => x.ok).length;
    for (const gp of raw) {
      if (splitNow(gp, count)) {
        for (const side of ['L', 'R']) out.push(Object.assign(halfOf(gp, side), { index: gp.index + side, name: `조이콘 (${side})`, half: side, joy: true, raw: gp }));
      } else out.push(Object.assign(shape(gp), { index: String(gp.index), name: P.nameOf(gp.id), half: '', joy: /^[LR]$/.test(kindOf(gp.id)), raw: gp }));
    }
    for (const p of out) { if (p.half || p.raw.mapping !== 'standard' || mapOf(p.raw)) [p.x, p.y] = unbend(p.index, p.x, p.y); p.drift = bentBy(p.index); }
    for (const m of [seats, tags, woke, touched, seen, taps, ids, usedAt, pushed, rests]) for (const k in m) if (!out.some(p => p.index === k && ids[k] === p.raw.id)) delete m[k];
    for (const p of out) { ids[p.index] = p.raw.id; if (!(p.index in usedAt)) usedAt[p.index] = clock() - 0.001; if (!touched[p.index] && (p.b.some(b => b.pressed) || Math.hypot(p.x, p.y) > 0.5)) { touched[p.index] = ++touches; usedAt[p.index] = clock(); } }
    if (swapped === null) swapped = !!j.swapped;
    if (swapped !== !!j.swapped) { swapped = !!j.swapped; for (const m of [seats, seatMemo]) for (const k in m) m[k] = 1 - m[k]; }   // 'P1 ↔ P2 바꾸기'
    const t = clock(), late = Math.max(0, t - readAt - 1 / 60) / 2; readAt = t;   // 누른 때 = 지난번에 읽은 때와 지금의 가운데쯤
    out.forEach((p, n) => {
      p.tag = tagOf(p);
      seats[p.index] = seatMemo[p.tag] = seatFor(p.index, n, p.tag);
      // 패드는 버튼을 처음 누를 때 브라우저에 나타남 → 깨우려고 누른 그 버튼은 놓을 때까지 안 누른 것으로 (메뉴가 저절로 눌리지 않게)
      const w = woke[p.index] || (woke[p.index] = p.b.map(b => b.pressed));
      p.b = p.b.map((b, i) => { if (!w[i]) return b; if (!b.pressed) w[i] = false; return off(); });
      p.seat = seats[p.index]; p.player = j.single ? 0 : p.seat;
      p.id = p.raw.id; p.mapping = 'standard'; p.connected = true;
      p.axes = [p.x, p.y]; p.buttons = p.b;
      const was = seen[p.index], tap = taps[p.index] || (taps[p.index] = []);
      seen[p.index] = p.b.map((b, i) => { if (b.pressed && was && !was[i]) tap[i] = P.edgeAt[i] = usedAt[p.index] = t - late; return b.pressed; });
      const push = Math.hypot(p.x, p.y) > 0.5; if (push && !pushed[p.index]) usedAt[p.index] = t; pushed[p.index] = push;
    });
    keepSeats(); return out;
  };
  // 패드는 읽는 순간의 모습만 알려 줌 → 장면이 뜸하면(느린 TV) 그 사이에 눌렀다 뗀 것이 없던 일이 됨. 장면 사이에 다른 데서(couch.js가 0.04초마다) 읽다가 본 것을 다음 장면에 한 번 돌려줌
  P.frame = function () {
    const list = P.live(), t = clock();
    for (const p of list) {
      const tap = taps[p.index]; taps[p.index] = [];
      tap.forEach((at, i) => { if (t - at < 0.5) Object.assign(p.b[i], { ago: t - at, pressed: true, value: p.b[i].value || 1 }); });   // 오래된 것(다른 탭에 갔다 옴)은 버림
    }
    return list;
  };

  // ---------- 진동 ----------
  function buzz(p, amp, ms) {
    const a = p.raw.vibrationActuator;
    if (p.half || !a || !a.playEffect) return;   // 나눠 쓰는 조이콘은 둘 다 울려서 안 함
    try { const r = a.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, amp), weakMagnitude: Math.min(1, amp * 0.8) }); if (r && r.catch) r.catch(() => {}); } catch (e) { /* 진동이 없는 패드 */ }
  }
  P.rumble = (player, amp, ms) => { for (const p of P.live()) if (p.player === player) buzz(p, amp, ms); };
  P.rumbleKey = (key, amp, ms) => { for (const p of P.live()) if (p.index === key) buzz(p, amp, ms); };

  // ---------- 화면에 보일 글 ----------
  P.labels = player => P.live().filter(p => p.player === player).map(p => p.name + ' ✓');
  // 버튼에 적힌 글자 (표준 번호 순서). 플스에는 A·B가 없어서 × ○ 로 알려 줘야 함
  const BTN = ['A', 'B', 'X', 'Y', 'L', 'R', 'ZL', 'ZR', '−', '+', '스틱', '스틱', '↑', '↓', '←', '→', '홈'];
  const BRAND = { '플스 패드': ['×', '○', '□', '△', 'L1', 'R1', 'L2', 'R2'], '엑스박스 패드': ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT'] };
  P.btn = (p, i) => ((p && BRAND[p.name]) || BTN)[i] || BTN[i];
  const letters = i => [...new Set(P.live().filter(p => !p.joy).map(p => P.btn(p, i)))].join('나 ');   // 붙어 있는 패드들의 글자: 'A' · '×' · 'A나 ×'
  P.pressText = function (player) {
    const out = [];
    for (const p of P.live()) {
      if (p.player !== player) continue;
      p.buttons.forEach((b, i) => { if (b.pressed) out.push(P.btn(p, i)); });
      const [x, y] = p.axes;
      if (Math.max(Math.abs(x), Math.abs(y)) > 0.5) out.push(Math.abs(x) > Math.abs(y) ? (x > 0 ? '→' : '←') : (y > 0 ? '↓' : '↑'));
    }
    return [...new Set(out)].join(' ');
  };
  P.status = function (joyText, noneText) {
    const j = J().list.length, pads = P.live(), names = pads.map(p => (J().single ? '' : `${who(p.player)} `) + p.name).join(' · ');
    if (!pads.length) return j ? joyText : P.tv ? `TV에 연결한 ${P.wakeText}.` : noneText;
    return (j ? `조이콘 ${j}개 · ` : '') + `${names} 연결됨 · 메뉴는 스틱이나 방향키로 골라요.`;
  };
  // 그 사람이 쥔 패드. 둘 이상이면(혼자 하는데 둘 다 켜져 있음) 마지막에 쓴 것: 안내에 손에 쥔 패드의 글자가 나오게
  const used = p => usedAt[p.index] || -9;
  P.mine = player => P.live().filter(p => p.player === player).sort((a, b) => used(b) - used(a))[0] || null;
  // 그 사람이 패드나 키보드를 마지막에 쓴 때 (조이콘은 내려놓고 그걸로 하는지: joycon.js laid). 키보드는 게임이 keyed로 알려 줌
  P.usedAt = player => Object.keys(usedAt).reduce((m, k) => ((J().single ? 0 : seats[k]) === player ? Math.max(m, usedAt[k]) : m), keyAt[player]);
  P.keyed = player => { if (!P.tv) keyAt[player] = clock(); };
  // 그 사람이 쥔 것에 맞는 말: 'joy' 몸짓 되는 조이콘 · 'pad' 패드 · 'key' 키보드
  P.holding = function (player) {
    const j = J(), t = P.usedAt(player), pad = P.mine(player);
    if (j.list.some(x => x.ok && x.player === player && !(j.laid && j.laid(x, t)))) return 'joy';
    return pad && used(pad) >= keyAt[player] ? 'pad' : 'key';
  };
  // 버튼 이름으로 안내할 때: kind = 'joy' 몸짓 조이콘 · 'side' 가로로 쥔 조이콘이 패드로 보임 · 'pad' (btn(번호) = 적힌 글자) · 'key' 키보드 · '' 이름을 모름 (자리를 모르는 패드 · 직접 맞춘 패드 · TV에서 아무것도 안 쥠)
  const grips = [];   // 장면마다 물어봐도 되게 0.3초씩 기억
  P.grip = function (player, fresh) {
    const t = clock(), was = grips[player]; if (!fresh && was && t >= was.t && t - was.t < 0.3) return was;
    const hold = P.holding(player), p = hold === 'pad' ? P.mine(player) : null;
    const kind = !p ? (hold === 'key' && P.tv ? '' : hold) : p.joy ? 'side' : p.known && !P.tuned(p) ? 'pad' : '';
    return (grips[player] = { t, kind, hold, pad: p, btn: i => P.btn(p, i) });
  };
  // 일시정지 화면의 버튼 안내 한 줄: rows = [[버튼, 하는 일] …] (글이면 그대로, 없으면 빈 줄도 안 만듦)
  P.keyLine = (player, rows) => (rows && rows.length ? `<p><b>${who(player)}</b> ${typeof rows === 'string' ? rows : rows.map(([b, what]) => `<span><kbd>${b}</kbd> ${what}</span>`).join(' ')}</p>` : '');
  P.okText = p => (p && p.joy ? '오른쪽 버튼' : P.btn(p, 0) + ' 버튼');   // 가로로 쥔 조이콘 하나면 글자 대신 자리로
  P.okWord = () => { const w = letters(0); return w ? w + '를' : '오른쪽 버튼을'; };   // … 누르면
  // 결과 화면의 '무엇을 누르면', 지금 쥔 것에 맞게 ('조이콘 버튼 / Enter' · 'A 버튼 / 리모컨 확인')
  P.goText = () => [...new Set([...(J().list.some(j => j.ok) ? ['조이콘 버튼'] : []), ...P.live().map(P.okText), P.tv ? '리모컨 확인' : 'Enter'])].join(' / ');
  P.padHint = p => `${p.name}: 스틱으로 고르기 · ${P.okText(p)} 준비 · ${p.joy ? '아래' : P.btn(p, 1)} 뒤로`;   // 카드 한 줄에 들어가게 짧게
  // '아이 도움' 단추에 적는, 그 사람이 쥔 것으로 켜는 법 (key: 키보드 글자)
  P.helpKey = function (player, key) {
    const hold = P.holding(player), p = P.mine(player);
    return hold === 'joy' ? '스틱 ▲▼' : hold === 'pad' ? (p.joy ? '위 버튼' : P.btn(p, 2)) : P.tv ? '' : key;
  };
  // 캐릭터 고르기 화면 안내 (조이콘이 하나도 없고 패드만 있으면 패드 방법으로)
  P.pickText = function (usual) {
    const pads = P.live();
    if (!pads.length || J().list.some(j => j.ok)) return usual;
    const b = letters(1);
    return `${b ? '스틱이나 방향키로' : '스틱으로'} 고르고, ${P.okWord()} 누르면 준비 · ${b ? b + '는' : '아래 버튼은'} 뒤로`;
  };
  P.wakeText = '패드의 L이나 R 버튼을 한 번 누르면 바로 잡혀요';   // TV에서 (couch.js askWake)
  P.keyHint = usual => (P.tv ? P.wakeText : usual);   // 아직 아무것도 안 쥔 사람에게: TV에는 키보드가 없으니까
  P.withKeys = (list, keys) => (!P.tv ? [...list, keys] : list.length ? list : ['패드 없음']);   // 쥔 것 목록 끝에 키보드 (TV는 빼고)
  // TV는 패드를 리모컨처럼도 받아서 A·B 자리를 길게 누르면 앱을 닫을 수 있음 (페이지가 못 막음) → 게임마다 L·R 쪽 버튼만으로도 할 수 있게 했고, 그걸 알려 줌
  P.tvHelp = tip => `TV에서 바로 하기: 리모컨으로 게임(게이밍 허브) 화면을 열고 컨트롤러 아이콘을 눌러 패드를 블루투스로 연결해요. 패드의 페어링 버튼을 길게 누르면 목록에 떠요. 연결한 뒤 이 화면에서 ${P.wakeText}. 두 사람이면 패드도 두 개! ${tip} TV에 따라 A나 B를 길게 누르면 앱이 닫힐 수 있으니 짧게 눌러요.`;
  // 조이콘 몸짓을 못 받는 브라우저에서 보여 줄 글
  P.noHidText = () => (P.tv
    ? 'TV 브라우저에서는 버튼과 스틱으로 해요. 휘두르고 기울이는 조이콘 몸짓은 노트북(크롬)을 TV에 HDMI로 연결했을 때 돼요.'
    : '이 브라우저는 조이콘 몸짓을 지원하지 않아요. PC의 크롬이나 엣지로 열어주세요. (키보드·게임패드는 사용 가능)');

  // ---------- 붙고 빠지는 것 살피기 ----------
  let sign = '', known = new Map();   // 이름표 → { name, used, … }
  const gone = new Set();
  P.watch = function () {
    const pads = P.live(), now = new Map();
    for (const p of pads) {
      const old = known.get(p.tag), busy = p.buttons.some(b => b.pressed) || Math.hypot(p.axes[0], p.axes[1]) > 0.5;
      now.set(p.tag, { name: p.name, id: p.id, tag: p.tag, at: p.raw.index, player: p.player, used: !!(old && old.used) || gone.has(p.tag) || busy });   // 끊겼다 돌아온 패드는 아직 안 눌렀어도 쓰던 것
      if (!old && gone.delete(p.tag)) emit('found', p);
    }
    const raw = P.raw();
    for (const [tag, o] of known) if (!now.has(tag) && o.used && !raw.some(gp => gp.index === o.at && gp.id === o.id)) { gone.add(tag); emit('lost', o); }   // 나누기·합치기로 이름표만 바뀐 건 빼고
    known = now;
    const s = pads.map(p => `${p.index}:${p.player}:${p.name}:${p.known}`).join('|');
    if (s !== sign) { sign = s; emit('change'); }
    return pads;
  };

  // ---------- 버튼 맞추기: 화면이 시키는 대로 하나씩 눌러서 배치를 알아냄 ----------
  const STEPS = [
    { k: 'right', say: '오른쪽으로 밀어 주세요', sub: '스틱이나 방향키, 편한 걸로' }, { k: 'left', say: '왼쪽으로 밀어 주세요', sub: '같은 스틱이나 방향키로' },
    { k: 'up', say: '위로 밀어 주세요', sub: '화면 위쪽으로' }, { k: 'down', say: '아래로 밀어 주세요', sub: '화면 아래쪽으로' },
    { k: 'A', say: '확인 버튼을 눌러 주세요', sub: '카트 가속 · 테니스 치기 · 볼링 굴리기' }, { k: 'B', say: '뒤로 버튼을 눌러 주세요', sub: '카트 브레이크' },
    { k: 'X', say: '드리프트 버튼을 눌러 주세요', sub: '카트 드리프트 · 테니스 살살', skip: true }, { k: 'Y', say: '아이템 버튼을 눌러 주세요', sub: '카트 아이템 · 테니스 세게', skip: true },
    { k: 'W', say: '아이템 바꾸기 버튼을 눌러 주세요', sub: '카트에서 아이템 두 칸의 순서 바꾸기', skip: true },
    { k: 'S', say: '일시정지 버튼을 눌러 주세요', sub: '보통 + 나 START', skip: true },
  ];
  P.TUNE_STEPS = STEPS;
  P.startTune = () => ({ i: -1, map: {}, gp: null, rest: null, clear: false, note: '', done: false });
  const snap = gp => ({ a: Array.from(gp.axes || []).map(num), b: Array.from(gp.buttons || []).map(b => !!b && (!!b.pressed || num(b.value) > 0.5)), h: hat(gp.axes || []) });
  const hatAxes = n => (n >= 10 ? [9] : n === 8 ? [6, 7] : []);   // 방향키로 읽는 축 (스틱처럼 재면 안 됨)
  function moved(gp, rest) {   // 가만히 있을 때와 가장 많이 달라진 버튼이나 축
    const s = snap(gp), i = s.b.findIndex((on, k) => on && !rest.b[k]);
    if (i >= 0) return { b: i };
    if (gp.mapping !== 'standard') for (const k of ['x', 'y']) if (s.h[k] && s.h[k] !== rest.h[k]) return { h: k, s: s.h[k] };
    const skip = gp.mapping !== 'standard' ? hatAxes(s.a.length) : [];
    let best = null, most = 0.55;
    s.a.forEach((v, k) => { if (skip.includes(k)) return; const d = v - num(rest.a[k]); if (Math.abs(d) > most) { most = Math.abs(d); best = { a: k, s: Math.sign(d), r: num(rest.a[k]) }; } });
    return best;
  }
  const same = (p, q) => !!p && !!q && p.b === q.b && p.a === q.a && p.h === q.h && p.s === q.s;
  // 한 번 살피기: 상태 t를 바꾸고, 단계가 넘어갔으면 true
  P.stepTune = function (t, skip = false) {
    const pads = P.raw().filter(gp => !overHid(kindOf(gp.id)));
    if (t.done) return false;
    if (t.i < 0) {   // 맞출 패드 고르기: 창이 열린 뒤에 버튼을 새로 누른 패드 (창을 연 버튼에 잡히지 않게)
      const opening = !t.idle, idle = t.idle || (t.idle = {});   // 패드 번호 → 누르기 직전 모습 = '가만히'
      let hit = null;
      for (const g of pads) {
        const s = snap(g), r = idle[g.index] || (idle[g.index] = { ...s, b: s.b.map(on => on && opening) });   // 창이 열린 다음에 나타난 패드는 방금 누른 것
        r.b = r.b.map((on, k) => on && s.b[k]);
        if (s.b.some((on, k) => on && !r.b[k])) hit = hit || g; else { r.a = s.a; r.h = s.h; }
      }
      if (!hit) return false;
      if (split && kindOf(hit.id) === 'LR') { if (t.note) return false; t.note = '둘이 나눠 쓰는 조이콘은 안 맞춰도 돼요. 다른 패드를 눌러 주세요'; return true; }
      t.gp = { id: hit.id, index: hit.index }; t.name = P.nameOf(hit.id); t.i = 0; t.note = ''; t.clear = false; t.rest = idle[hit.index]; return true;
    }
    const gp = pads.find(g => g.index === t.gp.index);
    if (!gp) { t.lost = true; return false; }
    t.lost = false;
    const m = moved(gp, t.rest);
    if (!m) { t.clear = true; if (!skip || !STEPS[t.i].skip) return false; }
    if (m && !t.clear) return false;   // 앞 단계에서 누른 걸 아직 안 놓음
    if (m) {
      const taken = Object.keys(t.map).find(k => same(t.map[k], m));
      if (taken && !(taken === 'A' && STEPS[t.i].skip)) { t.clear = false; t.note = '방금 쓴 버튼이에요. 다른 걸 눌러 주세요'; return true; }
      if (!taken) t.map[STEPS[t.i].k] = m;   // 확인 버튼을 다시 누르면 없는 버튼으로 보고 건너뜀 (패드만 들고도 끝낼 수 있게)
      t.clear = false;
    }
    t.note = ''; t.i++;
    if (t.i < STEPS.length) return true;
    t.done = true;
    if (t.map.right.a === undefined && Math.abs(num(t.rest.a[0])) < 0.3 && Math.abs(num(t.rest.a[1])) < 0.3) t.map.stick = true;   // 방향키로 맞춤: 가운데로 돌아오는 스틱이 있으면 같이 씀
    maps[pads.some(g => g !== gp && g.id === gp.id) ? gp.id + '#' + gp.index : gp.id] = t.map;   // 똑같은 패드가 둘이면 따로
    S.set('padmap', maps); sign = '';
    return true;
  };
  P.resetTune = function (gp) { delete maps[gp.id]; delete maps[gp.id + '#' + gp.index]; S.set('padmap', maps); sign = ''; };
  P.tuned = p => mapOf(p.raw || p);   // 맞춘 배치 (안 맞췄으면 null)
  // 고치기 전 모습 그대로 (TV가 패드 입력을 리모컨 키로도 보내는지 couch.js가 견줘 봄)
  const CROSS = { up: [12, 1, -1], down: [13, 1, 1], left: [14, 0, -1], right: [15, 0, 1] };   // 방향 → 표준 버튼 번호 · 축 · 부호
  P.rawDir = function (dir) {   // 어느 패드든 그쪽으로 밀고 있나
    const [i, a, s] = CROSS[dir];
    return P.raw().some(gp => { const q = snap(gp), std = gp.mapping === 'standard'; return (std && q.b[i]) || q.h[a ? 'y' : 'x'] === s || num(q.a[a]) * s > 0.5 || (std && num(q.a[a + 2]) * s > 0.5); });
  };
  P.rawSign = () => P.raw().map(gp => gp.index + snap(gp).b.map(on => (on ? '#' : '.')).join('')).join(' ');   // 모든 패드의 눌린 모양 (#이 있으면 누르는 중)
})();
