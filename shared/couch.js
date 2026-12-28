/* ============================================================
 * 놀자 소파 조작 — 거실 TV 앞에서 컨트롤러만으로 (키보드·마우스 없이)
 *
 *  메뉴 고르기: 스틱(게임패드·키보드·TV 리모컨은 방향키도)으로 칸을 옮김 · 오른쪽 자리 버튼(게임패드 A) = 누르기 · 아래 자리 버튼(게임패드 B) = 뒤로
 *    조이콘은 세로로 쥐든 가로로 쥐든 같은 자리면 같은 뜻 (joycon.js faceOf · stickAxes). 슬라이더 칸에선 좌우가 값을 바꿈
 *    고른 칸이 없을 땐 버튼을 게임에 그대로 넘김 (아무 버튼이나 눌러도 시작·계속)
 *  알림: 조이콘·패드 끊김(경기 중이면 일시정지) · 다시 연결 · 배터리 부족 · 브라우저가 소리를 막고 있을 때 · 조이콘이 버튼으로만 잡혔을 때
 *  거실용: 노는 동안 화면이 꺼지지 않게 · 안 쓰는 마우스 커서 숨김 · 뒤로 가기(TV 리모컨·브라우저)로 경기가 사라지지 않게
 *
 *  - attach({ layers, skip, lost, leave, playing, tick, audio, wheel, pads })  페이지마다 한 번
 *      layers  위에서부터 먼저 맞는 화면 하나: { el, on() 지금 열렸나, first 처음 고를 칸(선택자), back 뒤로 버튼(선택자, 함수면 그때그때),
 *                dialog <dialog>면 true, auto 컨트롤러가 있으면 칸을 바로 보여 줌, wait() true면 잠깐 입력을 안 받음,
 *                home 맨 앞 메뉴의 '놀자 라운지' 단추(선택자): 뒤로 버튼을 두 번 누르면 누름 }
 *      skip    고르지 않을 칸 (브라우저가 사람이 직접 누른 것만 허락하는 조이콘 연결 버튼 · 조이콘만 있을 때의 전체화면)
 *      lost    조이콘·패드가 끊겼을 때 부름 (경기 일시정지)
 *      leave   뒤로 가기를 눌렀는데 열린 화면(layers)이 없을 때: 경기 중이면 일시정지, 캐릭터 고르기면 메뉴로. true면 여기 남음
 *      playing 지금 경기 중인가 (화면 꺼짐 막기 · 커서 숨기기)
 *      toastAt 경기 중에 알림을 띄울 자리: 'bottom'(맨 아래) · 'right'(오른쪽 위) 또는 위에서 몇 px. 점수판과 큰 글씨를 가리지 않게. 메뉴·일시정지에선 늘 맨 위 가운데
 *      tick    칸을 옮길 때 부름 (소리) · audio Nolja.audio (소리가 막혔는지 살핌)
 *      wheel   조이콘을 가로로 쥐는 게임 · pads 게임패드를 여기서 읽음 (게임 루프가 없는 홈 화면)
 *  - pad(p)         shared/pads.js의 패드 하나 읽기. true면 메뉴가 받은 입력이라 게임은 넘어감 (게임이 자기 루프에서 부름)
 *  - toast(글, ms)  화면 위 짧은 알림
 *  - byPad()        TV에서 지금 온 '뒤로'나 전체화면 풀림이 패드 버튼과 겹친 것인가
 *  - away(할 일)     패드로 눌러 다른 페이지로 갈 때: TV에서는 버튼을 놓고 잠잠해진 뒤에 (누르고 있던 버튼이 다음 페이지로 새지 않게)
 *  - current()      지금 고른 칸 · poll() 한 번 살피기 (테스트에서도 직접 부름) · used() 누가 조작함 (화면 꺼짐 시계를 되돌림)
 *  - pick(지금 칸 사각형, [{ el, rect }], 방향)  다음 칸 고르기
 *  - tickDir(상태, x, y, 초, 켜짐)  스틱 → 방향 (밀면 한 번, 오래 밀면 되풀이)
 * ============================================================ */
(function () {
  'use strict';
  const N = window.Nolja = window.Nolja || {};
  const J = N.joycon, PADS = N.pads, VIEW = N.screen, TV = !!(PADS && PADS.tv);
  const FOCUSABLE = 'a[href], button, summary, input, select';
  const ON = 0.55, OFF = 0.43, FIRST_REPEAT = 0.42, REPEAT = 0.16;   // 스틱: 민 것으로 칠 값 · 놓은 것으로 칠 값 · 되풀이 간격(초)
  const AWAKE = 600, CURSOR = 3;   // 마지막 조작 뒤 화면을 켜 둘 시간 · 커서를 숨길 때까지 (초)
  let opts = {}, layers = [], cur = null, lastLayer = null, mouse = false, soundSince = 0, soundSaid = false, hidSaid = false;
  let inputAt = 0, mouseAt = 0, lock = null, asking = false, askAgain = 0;
  const memo = new WeakMap(), sticks = new WeakMap(), pads = {}, lostKeys = new Set();
  const clock = () => performance.now() / 1000;
  const active = () => layers.find(L => L.on()) || null;

  const C = N.couch = {};
  C.used = () => { inputAt = clock(); };

  // ---------- 다음 칸 고르기: 그 방향에 있는 칸 중 가깝고 줄이 맞는 칸 ----------
  C.pick = function (from, cands, dir) {
    const h = dir === 'left' || dir === 'right', sign = dir === 'right' || dir === 'down' ? 1 : -1;
    const fx = (from.left + from.right) / 2, fy = (from.top + from.bottom) / 2;
    let best = null, bestScore = Infinity;
    for (const c of cands) {
      const r = c.rect, cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
      if ((h ? cx - fx : cy - fy) * sign <= 1) continue;
      const gap = Math.max(0, h ? (sign > 0 ? r.left - from.right : from.left - r.right) : (sign > 0 ? r.top - from.bottom : from.top - r.bottom));
      const inLine = h ? r.top < from.bottom && r.bottom > from.top : r.left < from.right && r.right > from.left;
      const score = gap + (h ? Math.abs(cy - fy) : Math.abs(cx - fx)) * (inLine ? 0.3 : 1.6);
      if (score < bestScore) { bestScore = score; best = c; }
    }
    return best;
  };
  // 스틱 → 방향: 밀면 한 번, 계속 밀면 잠시 뒤 되풀이. 메뉴가 아닐 때 밀고 있던 스틱은 놓았다 다시 밀어야 함 (운전하다 일시정지했을 때 칸이 튀지 않게)
  C.tickDir = function (s, x, y, t, on) {
    const ax = Math.abs(x), ay = Math.abs(y), m = Math.max(ax, ay);
    const d = m < OFF ? '' : m > ON ? (ax >= ay ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'up' : 'down')) : s.dir || '';
    if (!on) { s.dir = d; s.next = Infinity; return ''; }
    if (d !== (s.dir || '')) { s.dir = d; s.next = t + FIRST_REPEAT; return d; }
    if (d && m > ON && t >= s.next) { s.next = t + REPEAT; return d; }   // 되풀이는 세게 밀고 있을 때만 (닳은 스틱은 놓아도 가운데까지 안 돌아와서 칸이 주르륵 넘어갔음)
    return '';
  };

  // ---------- 고른 칸 ----------
  function setCur(el) {
    if (el === cur) return;
    if (cur) cur.classList.remove('pad-focus');
    cur = el;
    if (!el) return;
    el.classList.add('pad-focus');
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const L = active();
    if (L) memo.set(L, el);
  }
  C.current = () => cur;
  C.open = () => !!active();   // 메뉴·일시정지·결과·창이 떠 있나
  function folded(el) {   // 접힌 '설정' 칸 안에 있나 (접혀 있어도 크기는 남아 있음)
    const d = el.closest && el.closest('details:not([open])');
    return !!d && !(el.tagName === 'SUMMARY' && el.parentElement === d);   // 칸 제목은 고를 수 있음
  }
  const spot = el => ((el.type === 'checkbox' && el.closest('label')) || el).getBoundingClientRect();   // 체크 칸은 글자까지 한 줄로 (왼쪽 끝 네모만 재면 위아래로 갈 때 멀다고 지나침)
  function candidates(L) {
    const out = [];
    for (const el of L.el.querySelectorAll(FOCUSABLE)) {
      if (el.disabled || el.tabIndex < 0 || (opts.skip && el.matches(opts.skip)) || folded(el)) continue;
      const rect = spot(el);
      if (rect.width < 2 || rect.height < 2) continue;
      out.push({ el, rect });
    }
    return out;
  }
  function alive(L, el) {
    if (!el || el.disabled || !L.el.contains(el) || folded(el)) return false;
    const r = el.getBoundingClientRect();
    return r.width >= 2 && r.height >= 2;
  }
  const usable = (L, el) => alive(L, el) && !(opts.skip && el.matches(opts.skip));
  function firstOf(L) {
    const had = L.auto ? null : memo.get(L);   // 일시정지·결과는 늘 첫 칸부터 (지난번에 고른 '처음부터'가 남아 있으면 A 한 번에 경기가 지워짐)
    if (usable(L, had)) return had;
    const named = L.first && L.el.querySelector(L.first);
    if (usable(L, named)) return named;
    const list = candidates(L), on = list.find(c => c.el.classList.contains('on'));
    return on ? on.el : list.length ? list[0].el : null;
  }
  function scrollLayer(L, dir) {
    const by = { top: dir === 'up' ? -180 : 180 };
    for (let e = L.el; e && e.getBoundingClientRect; e = e.parentElement) {
      if (e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) { e.scrollBy(by); return; }
    }
    const page = document.scrollingElement;   // 홈 화면은 페이지 전체가 굴러감
    if (page && page.scrollBy) page.scrollBy(by);
  }
  function nudgeRange(el, d) {   // 슬라이더: 스무 번쯤이면 끝까지
    const min = +el.min || 0, max = el.max === '' ? 100 : +el.max, step = +el.step || 1;
    const by = Math.max(step, Math.round((max - min) / 20 / step) * step);
    el.value = Math.min(max, Math.max(min, +el.value + d * by));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function go(L, dir) {
    mouse = false;
    if (!cur) { const f = firstOf(L); if (f) { setCur(f); if (opts.tick) opts.tick(); } else scrollLayer(L, dir); return; }
    if ((dir === 'left' || dir === 'right') && cur.matches('input[type=range]')) { nudgeRange(cur, dir === 'right' ? 1 : -1); return; }
    const next = C.pick(spot(cur), candidates(L).filter(c => c.el !== cur), dir);
    if (next) { setCur(next.el); if (opts.tick) opts.tick(); } else if (dir === 'up' || dir === 'down') scrollLayer(L, dir);
  }
  let opening = false;
  function press() {
    const el = cur;
    if (!el || el.matches('input[type=range]')) return;
    if (el.matches('a[href], #btnHome, #btnFull')) leaveBy(el); else el.click();
  }
  const leaveBy = el => away(() => el.click(), el.matches('a[href], #btnHome'));
  let goAt = -9;   // 다른 페이지로 가기 시작한 때
  function away(to, page = true) {   // page: 다른 페이지로 가나 (전체화면이면 false)
    const go = () => { if (page) goAt = clock(); to(); }; if (!TV) { go(); return; }
    if (opening) return;   // TV에서 다른 페이지로 가는 칸 · 전체화면: 패드의 '뒤로'가 겹쳐 오면 취소돼서, 버튼을 놓고 잠잠해진 뒤에 누름
    opening = true; if (VIEW) VIEW.leave(true);
    calm(() => { opening = false; if (VIEW) VIEW.leave(page); go(); });
  }
  C.away = go => away(go);
  let backT = -9, homeT = -9, been = false;   // been: 이 페이지에서 한 번이라도 메뉴를 떠나 봤나 (캐릭터 고르기 · 경기)
  const backName = p => (p.joy ? '아래' : p.known && !PADS.tuned(p) ? PADS.btn(p, 1) : '같은');   // 배치를 모르거나 직접 맞춘 패드는 글자를 모름
  function backBtn() { const t = clock(), fast = t - backT < 0.8; backT = t; return fast; }   // '뒤로' 버튼을 누를 때마다. true면 연타
  function back(L, name, fast) {   // name: 누른 '뒤로' 버튼의 이름 (컨트롤러일 때만)
    if (L.dialog) { L.el.close(); return true; }
    const sel = typeof L.back === 'function' ? L.back() : L.back, b = sel && L.el.querySelector(sel);
    if (b) { b.click(); return true; }
    const had = !!cur; if (had) setCur(null);
    return (!!name && askHome(L, name, fast)) || had;   // false = 고른 칸도 뒤로 갈 곳도 없으면 게임으로 (아무 버튼이나 눌러도 시작)
  }
  // 맨 앞 메뉴에서 '뒤로' 두 번 = 놀자 라운지로: 한 판 하고 다른 게임을 하러 갈 때, 스틱으로 맨 아래 단추까지 안 내려가도 되게
  //  연타한 것은 안 셈 (준비를 취소하던 아이가 홈까지 나가 버리지 않게)
  function askHome(L, name, fast) {
    const el = L.home && L.el.querySelector(L.home), t = clock();
    if (!el) return false;
    if (fast || opening) return true;
    if (t - homeT < 5) { homeT = -9; leaveBy(el); } else { homeT = t; C.toast(`${name} 버튼을 한 번 더 누르면 놀자 라운지로 가요`, 4500); }
    return true;
  }

  // ---------- 조이콘 ----------
  function joyButtons(pi, m, jc) {
    C.used(); sayFull();
    const L = active(), f = J.faceOf(jc, m), fast = f.back && backBtn();
    if (!L) return false;
    mouse = false;
    if (L.wait && L.wait()) return true;
    if (f.back) return back(L, been || opts.pads ? '아래' : '', fast);   // 게임을 막 열었을 땐 조이콘은 아무 버튼이나 시작 (홈 · 점검 화면은 시작할 게 없어서 늘 뒤로)
    if (!f.ok) return false;
    if (cur) { press(); return true; }
    if (L.dialog) { L.el.close(); return true; }
    return false;
  }
  function pollSticks(L, t) {
    for (const jc of J.list) {
      if (!jc.ok) continue;
      let s = sticks.get(jc);
      if (!s) sticks.set(jc, s = { dir: '', next: Infinity });
      const a = J.stickAxes(jc), d = C.tickDir(s, a.x, a.y, t, !!L);
      if (s.dir) C.used();
      if (d && !(L.wait && L.wait())) go(L, d);
    }
  }

  // ---------- 게임패드 (shared/pads.js가 같은 모양으로 바꿔 줌) ----------
  C.pad = function (gp) {
    const s = pads[gp.index] || (pads[gp.index] = { dir: '', next: Infinity, b: [] });
    const now = gp.buttons.map(b => b.pressed || b.value > 0.5), rise = i => !!now[i] && !s.b[i], t = clock();
    const x = now[15] ? 1 : now[14] ? -1 : gp.axes[0], y = now[12] ? 1 : now[13] ? -1 : -gp.axes[1];
    const L = active(), d = C.tickDir(s, x, y, t, !!L), a = rise(0), b = rise(1), fast = b && backBtn();
    s.b = now;
    if (s.dir || now.includes(true)) C.used();
    if (!L) return false;
    if (d || a || b) mouse = false;
    if (L.wait && L.wait()) return true;
    if (d) { go(L, d); return true; }
    if (b) return back(L, backName(gp), fast);
    if (a && cur) { press(); return true; }
    if (a && L.dialog) { L.el.close(); return true; }
    return false;
  };

  // ---------- TV: 패드가 리모컨 노릇도 할 때 ----------
  //  삼성 TV 설명서의 '컨트롤러 사용하기': 왼쪽 스틱·방향키 = 방향 · A 자리 = 확인 · B 자리 = 돌아가기 (길게 누르면 앱 종료: 이건 페이지가 못 막아서 안내 글로 알림)
  //  → 한 번 누른 것이 패드로도 오고, 키 · 커서 클릭 · 뒤로 가기로도 옴. 패드가 막 바뀌었으면 겹친 것으로 보고 버림
  //  - TV는 버튼을 적힌 글자가 아니라 자리로 봄 (프로콘 A는 엑스박스 B 자리라 '돌아가기') → 어느 버튼인지는 안 따짐
  //  - 둘 중 무엇이 먼저 올지 몰라서, TV 쪽 것은 late만큼 기다렸다가 정함 (리모컨만 쓸 때는 0.09초라 못 느낌 · 패드가 있으면 넉넉히)
  const ECHO = 0.5, late = () => (PADS.live().length ? 220 : 90), CROSS = { up: 12, down: 13, left: 14, right: 15 }, dirAt = {};
  let sign = '', btnAt = -9;
  function feel() {   // 패드 버튼이 마지막으로 바뀐 때 · 방향마다 마지막으로 민 때
    const t = clock(), s = PADS.rawSign(), list = PADS.live();
    if (s !== sign) { sign = s; btnAt = t; }
    PADS.edgeAt.forEach((at, i) => { btnAt = Math.max(btnAt, at); for (const d in CROSS) if (CROSS[d] === i) dirAt[d] = Math.max(dirAt[d] || -9, at); });   // 여기서 못 보고 게임이 본 짧은 누름도
    const push = (p, d) => p.buttons[CROSS[d]].pressed || (d === 'left' || d === 'right' ? p.axes[0] : p.axes[1]) * (d === 'left' || d === 'up' ? -1 : 1) > 0.5;
    for (const d in CROSS) if (PADS.rawDir(d) || list.some(p => push(p, d))) dirAt[d] = t;   // TV가 보는 자리 · '버튼 맞추기'로 맞춘 자리 둘 다
    return t;
  }
  function echo(what) {   // 'up' 'down' 'left' 'right' · 'ok' 확인 · 'back' 뒤로
    const t = feel(), held = sign.includes('#');
    if (what !== 'ok' && what !== 'back') return t - (dirAt[what] || -9) < ECHO;
    return t - btnAt < ECHO || (held && (t - btnAt < 10 || (what === 'ok' && !active())));   // 꾹 누르면 되풀이되어 옴. 10초 넘게 눌려 있으면 고장 난 버튼
  }
  C.byPad = () => TV && echo('back');
  function calm(fn) {   // 패드 버튼을 다 놓고 잠잠해지면 (길어야 2초)
    const t0 = clock(), look = () => { const t = feel(); if (t - t0 > 2 || (!sign.includes('#') && t - btnAt > 0.3)) fn(); else setTimeout(look, 50); };
    look();
  }
  const swallow = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (TV) for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']) {
    window.addEventListener(type, e => {
      if (!e.isTrusted || e.button > 0) return;   // 마우스의 뒤로 버튼 같은 것은 브라우저에 맡김
      const el = e.target;
      guard();
      if (opts.audio && opts.audio.ctx) opts.audio.init();   // 사람이 누른 것이라 소리를 여는 데는 씀
      if (el.matches && (el.matches('input[type=range]') || inText(e)) && !echo('ok')) return;   // 슬라이더는 브라우저가 끌어 줌 · 글자 칸은 브라우저가 글자판을 엶
      swallow(e);
      if (type !== 'click' || echo('ok')) return;
      setTimeout(() => {
        if (echo('ok')) return;
        mouse = true; mouseAt = clock(); C.used(); setCur(null);
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY }));
      }, late());
    }, true);
  }

  // ---------- 키보드 · TV 리모컨: 방향키로도 칸을 옮김 ----------
  const KEYDIR = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  const isBack = e => /^(XF86Back|GoBack|BrowserBack)$/.test(e.key) || e.keyCode === 10009 || e.keyCode === 461;   // 리모컨의 돌아가기: 삼성 10009 · LG 461
  const dirOf = e => KEYDIR[e.code] || KEYDIR[e.key] || '';
  const inText = e => !!(e.target && e.target.matches && e.target.matches('textarea, select, input:not([type=checkbox]):not([type=range])'));   // 글자 칸(이름 적기): 방향키 · 확인 · 누르기가 다 그 칸의 것 (TV에서는 그래야 글자판이 열림)
  // 패드 하나에 진짜 키보드로 둘이 할 때는 경기 중 방향키가 P2 것 (리모컨·패드는 글자 키나 Shift를 못 보내니까, 그런 키가 온 적 있으면 키보드가 있는 것)
  let typed = false;
  const downOn = {};   // 키 → 누르기 시작할 때 열려 있던 화면
  const typing = () => typed && !active() && !PADS.live().some(p => p.player === 1);
  function fromTv(e) {   // TV에서 온 방향 · 확인 · 뒤로: 조금 기다렸다가 패드와 겹친 게 아니면 그때 함. true면 여기서 맡음
    const dir = dirOf(e), what = dir || (e.key === 'Enter' ? 'ok' : isBack(e) ? 'back' : '');
    if (!TV || !e.isTrusted || !what || (dir && typing()) || (what !== 'back' && inText(e))) return false;
    swallow(e);
    if (e.type === 'keydown' && echo(what)) return true;
    setTimeout(() => {
      if (e.type === 'keydown' && echo(what)) return;   // 떼는 것은 늘 보냄 (볼링에서 모으던 힘이 안 풀리지 않게)
      if (what === 'back') { if (e.type === 'keydown' && !e.repeat && !twice('key') && !goBack()) askLeave(); return; }
      const at = e.target && e.target.isConnected ? e.target : document.body, k = new KeyboardEvent(e.type, { key: e.key, code: e.code || e.key, bubbles: true, cancelable: true, repeat: e.repeat });
      k.again = true; at.dispatchEvent(k);
      if (what === 'ok' && e.type === 'keydown' && !k.defaultPrevented && at.matches('a[href], button, summary')) at.click();   // 브라우저가 해 주던 것
    }, late());
    return true;
  }
  function onKey(e) {
    C.used();
    if (/^(Key[A-Z]|Shift|Control|Slash|Comma|Period)/.test(e.code)) typed = true;
    if (!layers.length || e.altKey || e.ctrlKey || e.metaKey) return;
    if (!isBack(e)) guard();
    if (fromTv(e)) return;
    if (isBack(e)) { if (goBack()) swallow(e); return; }
    const L = active(), dir = dirOf(e), at = e.target && e.target.matches ? e.target : null;
    if (!e.repeat) downOn[e.code] = L;
    if (!L || (inText(e) && (dir || e.key === 'Enter'))) return;
    // 운전하느라 누르고 있던 방향키가 방금 뜬 일시정지 칸을 옮기거나, 연타하던 스페이스가 방금 뜬 결과를 넘기지 않게 (스틱은 tickDir, 패드 버튼은 wait가 막음)
    if (!L.dialog && (dir || /^(Enter|NumpadEnter|Space)$/.test(e.code)) && ((e.repeat && downOn[e.code] !== L) || (L.wait && L.wait()))) { swallow(e); return; }
    if (dir) {
      if (at && at.matches('input[type=range]') && (dir === 'left' || dir === 'right')) { if (e.again) { nudgeRange(at, dir === 'right' ? 1 : -1); swallow(e); } return; }   // 슬라이더는 브라우저가 움직임
      if (!cur && at && at !== document.body && usable(L, at)) setCur(at);   // Tab으로 가 있던 칸에서 이어서
      go(L, dir); swallow(e);
    } else if (e.key === 'Enter' && cur && !cur.matches('input[type=range]')) { if (!e.repeat) press(); swallow(e); }   // 체크 칸도 됨 (리모컨에는 스페이스가 없음)
  }
  window.addEventListener('keydown', onKey, true);   // 게임보다 먼저 받음
  if (TV) window.addEventListener('keyup', e => { if (layers.length && !e.altKey && !e.ctrlKey && !e.metaKey) fromTv(e); }, true);

  // ---------- 뒤로 가기: 경기 중에 눌러도 페이지가 사라지지 않고 일시정지 ----------
  //  이 페이지 위에 표시를 TOP개 쌓아 두고, 뒤로 가서 표시가 줄면 그걸 '뒤로'로 받은 다음 맨 위로 돌아감
  //  새로 쌓지 않고 돌아가는 까닭: 손 안 대고 넣은 표시는 브라우저가 뒤로 가기에서 건너뛰어서, 두 번째 뒤로에 페이지가 사라짐 (그 뒤에 사람이 누르면 살아남)
  //  TV는 여러 겹: 닌텐도 패드 둘이 A를 같이 누르면 뒤로가 연달아 올 수 있음. 홈 화면도 지키고, 아무도 안 눌렀어도 미리 넣어 둠 (맨 처음 누른 것까지는 못 막음)
  const TOP = TV ? 4 : 1;
  function goBack() {   // true면 이 페이지에 남음
    const L = active();
    if (!L) return !!(opts.leave && opts.leave());
    if (!L.dialog && !L.back) return false;   // 맨 앞 메뉴
    if (!(L.wait && L.wait()) || L.dialog) back(L);
    return true;
  }
  C.goBack = goBack;
  const level = () => { try { return (history.state && history.state.nolja) || 0; } catch (e) { return TOP; } };
  let leftAt = -9;   // 나가려고 한 때. 앞 페이지가 없어서 그대로 남았으면, 누가 다시 조작할 때까지 표시를 또 넣지 않음 (뒤로를 한 번 더 누르면 브라우저가 알아서 닫게)
  function leave() {
    const n = level(); leftAt = clock();
    if (n) history.go(-n);   // 먼저 이 페이지의 맨 처음으로 (0을 넣으면 새로 고침이 됨)
    history.back();
  }
  const touched = () => (typeof navigator !== 'undefined' && navigator.userActivation ? navigator.userActivation.hasBeenActive : null);   // 브라우저가 '사람이 눌렀다'고 보나 (크롬은 패드 버튼도 침). 모르면 null
  const kept = () => !!(opts.leave || (TV && layers.length));
  let hush = 0, deciding = false, backAt = -9, backBy = '';   // hush: 뒤로·앞으로 오가는 동안엔 살피다가 새로 넣지 않음
  function twice(by) { const t = clock(), dup = by !== backBy && t - backAt < 0.3; backAt = t; backBy = by; return dup; }   // 리모컨의 돌아가기 한 번이 키와 뒤로 가기로 둘 다 옴 (멈췄다가 바로 풀리지 않게)
  function guard() {
    if (!kept() || deciding || inputAt <= leftAt || level() >= TOP || (!TV && touched() === false)) return;
    try { for (let k = level() + 1; k <= TOP; k++) history.pushState({ nolja: k }, ''); } catch (e) { /* 파일로 열면 안 될 수 있음 */ }
  }
  function decide() {
    deciding = false;
    if (level() >= TOP) return;
    if ((TV && (echo('back') || twice('page'))) || goBack()) { if (clock() - goAt > 1) history.go(TOP - level()); }   // echo: 패드 버튼이 TV에서 뒤로 가기로도 온 것 · goAt: 그 '뒤로'가 다른 페이지로 가는 것이면(놀자컵) 자리를 되돌리지 않음 (되돌리면 가던 것이 취소돼 그대로 남음)
    else askLeave();   // 메뉴에서 뒤로 = 정말 나감
  }
  function askLeave() {   // 나가면 되돌릴 수 없으니, TV에서는 패드와 겹친 게 아닌지 조금 더 기다려 봄
    if (!TV) { leave(); return; }
    deciding = true;
    setTimeout(() => { deciding = false; if (!echo('back')) leave(); else if (level() < TOP) history.go(TOP - level()); }, 180);
  }
  window.addEventListener('popstate', () => {
    if (!kept() || level() >= TOP || clock() - leftAt < 3) return;   // 나가는 중에 거치는 자리에서 또 나가지 않게
    hush = clock() + 2;
    if (!TV) decide(); else if (!deciding) { deciding = true; setTimeout(decide, late()); }
  });

  // ---------- 노는 동안 화면이 꺼지지 않게 · 안 쓰는 커서 숨기기 ----------
  //  조이콘·패드 입력은 윈도우가 '사용 중'으로 안 쳐서, 그냥 두면 몇 분 뒤 화면이 꺼짐
  function keepAwake(t) {
    if (typeof navigator === 'undefined' || !navigator.wakeLock) return;
    const want = !document.hidden && (t - inputAt < AWAKE || !!(opts.playing && opts.playing() && !active()));
    if (want && !lock && !asking && t > askAgain) {
      asking = true;
      navigator.wakeLock.request('screen').then(l => {
        asking = false; lock = l;
        l.addEventListener('release', () => { if (lock === l) lock = null; });   // 다른 탭에 갔다 오면 풀림 → 다음에 다시
      }).catch(() => { asking = false; askAgain = clock() + 15; });   // 배터리 절약 모드 등
    }
    if (!want && lock) { const l = lock; lock = null; l.release().catch(() => {}); }
  }
  function hideCursor(t) {
    const hide = t - mouseAt > CURSOR && (inputAt > mouseAt || !!(opts.playing && opts.playing() && !active()));
    document.documentElement.classList.toggle('couch-nocursor', hide);
  }

  // ---------- 알림 ----------
  function toastBox() {
    let box = document.getElementById('couchToasts');
    if (!box) {
      box = document.createElement('div');
      box.id = 'couchToasts'; box.className = 'couch-toasts';
      box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite');
      document.body.appendChild(box);
    }
    return box;
  }
  C.toast = function (text, ms = 5000) {
    const box = toastBox();
    for (const el of box.children) if (el.textContent === text) return;
    const el = document.createElement('div');
    el.className = 'couch-toast'; el.textContent = text;
    box.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, ms);
    return el;
  };
  function placeToasts() {
    const box = document.getElementById('couchToasts'); if (!box || !box.children.length) return;
    const at = opts.toastAt && opts.playing && opts.playing() && !active() ? opts.toastAt() : '', low = at === 'bottom', side = at === 'right', top = low ? 'auto' : at === '' || side ? '' : Math.round(at) + 'px'; box.classList.toggle('side', side);
    if (box.style.top !== top) { box.style.top = top; box.style.bottom = low ? '16px' : ''; }
  }
  // TV: 패드는 페이지가 바뀔 때마다 버튼을 한 번 눌러야 보임. L·R은 TV가 아무 데도 안 쓰는 버튼이라 먼저 누르기에 안전함 (닌텐도 A부터 누르면 TV의 '뒤로'가 먼저 와서 홈으로 돌아가 버릴 수 있음)
  let startAt = 0, wakeMsg = null, wakeSaid = false;
  function askWake(t, n) {
    if (n) { wakeSaid = true; if (wakeMsg) { wakeMsg.remove(); wakeMsg = null; } } else if (!wakeSaid && t - startAt > 1) { wakeSaid = true; wakeMsg = C.toast(PADS.wakeText, 15000); }
  }
  const who = c => (J && J.single ? '' : `${N.who ? N.who(c.player) : `P${c.player + 1}`} `) + c.name;
  // '끊겼어요' 알림은 그 컨트롤러가 돌아오거나, 그 자리 사람이 다른 걸 쥐면 바로 치움
  const lostSays = new Map(), holders = i => (J ? J.list.filter(j => j.ok && !j.quiet && j.player === i).length : 0) + (PADS ? PADS.live().filter(p => p.player === i).length : 0);
  const hushLost = key => { const m = lostSays.get(key); if (m) { m.el.remove(); lostSays.delete(key); } };
  function watchSound(t) {   // 조이콘만 눌렀을 땐 브라우저가 소리를 안 열어 줌 (사람이 직접 클릭·키 입력을 한 번 해야 함)
    const A = opts.audio;
    if (soundSaid || !A) return;
    if (!A.ctx || A.ctx.state !== 'suspended' || document.hidden) { soundSince = t; return; }
    if (t - soundSince > 2) { soundSaid = true; C.toast(PADS && PADS.tv ? '소리를 켜려면 리모컨으로 화면을 한 번 눌러 주세요' : '소리를 켜려면 화면을 한 번 클릭하거나 아무 키나 눌러 주세요', 9000); }
  }
  function watchHid(list) {   // PC 크롬인데 조이콘이 버튼으로만 잡힘 → 몸짓까지 쓰는 법을 한 번 알려 줌
    if (hidSaid || !J || !J.supported || !document.getElementById('btnConnect')) return;
    if (!list.some(p => p.joy || PADS.kindOf(p.id) === 'LR')) return;
    hidSaid = true; C.toast('조이콘이 보여요! 메뉴의 ‘조이콘 연결’을 누르면 휘두르고 기울여서 할 수 있어요', 10000);
  }

  let fullSaid = false;
  function sayFull() {   // 전체화면이 페이지를 옮기며 풀렸는데 조이콘만 쓰면 다시 켜 줄 수가 없음 (브라우저가 사람이 누른 것으로 안 침) → 한 저녁에 한 번 알려 줌
    if (fullSaid || !VIEW || !VIEW.lost()) return;
    fullSaid = true;
    try { if (sessionStorage.getItem('nolja.fullTip')) return; sessionStorage.setItem('nolja.fullTip', '1'); } catch (e) { /* 저장이 막힌 환경 */ }
    C.toast('전체화면이 풀렸어요 · 키보드 F11로 켜 두면 게임을 옮겨도 그대로예요', 9000);
  }

  // ---------- 살피기 ----------
  C.poll = function () {
    const L = active(), t = clock();
    if (cur && (!L || L !== lastLayer || !alive(L, cur))) setCur(null);
    lastLayer = L; if (!L) been = true;
    const list = PADS ? PADS.watch() : [];
    if (L && L.auto && !cur && !mouse && (J && J.list.some(j => j.ok && !j.quiet) || list.length)) setCur(firstOf(L));
    if (J) pollSticks(L, t);
    if (TV) { feel(); askWake(t, list.length); }
    if (t > hush && (TV || touched())) guard();   // 키보드·리모컨 없이 패드만 써도
    if (opts.pads) for (const p of list) C.pad(p);
    lostSays.forEach((m, key) => { if (holders(m.seat) > m.n) hushLost(key); });
    watchSound(t); watchHid(list); keepAwake(t); hideCursor(t); placeToasts();
  };
  C.attach = function (o) {
    opts = o; layers = (N.padtune ? [N.padtune.layer] : []).concat(o.layers || []);
    inputAt = mouseAt = startAt = clock();
    const lost = (c, key, how) => {
      lostKeys.add(key); if (opts.lost) opts.lost(c);
      const el = C.toast(`${who(c)} 연결이 끊겼어요 · ${how}`, 7000); if (el) lostSays.set(key, { el, seat: c.player, n: holders(c.player) });
    };
    const found = (c, key) => { hushLost(key); if (lostKeys.delete(key)) C.toast(`${who(c)} 다시 연결됐어요`); };
    if (J) {
      J.wheel = !!o.wheel; J.nav = joyButtons;
      J.on('lost', jc => lost(jc, 'joy' + (jc.key || jc.name), '버튼을 눌러 다시 깨워 주세요'));
      J.on('found', jc => found(jc, 'joy' + (jc.key || jc.name)));
      J.on('lowbattery', jc => C.toast(`${who(jc)} 배터리가 거의 없어요 · 곧 꺼질 수 있어요`, 7000));
    }
    if (PADS) {
      PADS.on('lost', p => lost(p, 'pad' + p.tag, '다시 켜고 버튼을 눌러 주세요'));
      PADS.on('found', p => found(p, 'pad' + p.tag));
    }
    window.addEventListener('pointerdown', () => { mouse = true; mouseAt = clock(); C.used(); setCur(null); guard(); }, true);
    window.addEventListener('pointermove', e => {
      const t = clock();
      if ((!e.movementX && !e.movementY) || Object.values(dirAt).some(at => t - at < ECHO)) return;   // TV: 패드 스틱이 커서도 움직임 (경기 중에 커서가 떠다니지 않게)
      mouseAt = t; C.used();
    }, { passive: true });
    document.addEventListener('focusin', e => { if (cur && e.target !== cur) setCur(null); });   // 키보드로 다른 칸에 가면 표시를 치움
    if (TV) {
      guard();
      // 화면에 적힌 말도 TV에 맞게: 키보드·마우스가 없고 리모컨이 있음
      for (const k of document.querySelectorAll('.start-hint kbd, .keyboard-hint kbd')) if (k.textContent === 'Enter') k.textContent = '확인';
      for (const k of document.querySelectorAll('button kbd')) k.remove();
      for (const h of document.querySelectorAll('.selection-hint .hint:not(.help-hint)')) h.textContent = '리모컨으로는 아래 화살표와 준비 버튼을 눌러요';
    }
    setInterval(C.poll, 40);
    // 게임 루프가 없는 홈 화면: 그릴 때마다도 읽음 (0.04초 사이에 톡 눌렀다 떼면 못 봐서 게임이 안 열렸음)
    if (opts.pads && PADS && typeof requestAnimationFrame === 'function') { const look = () => { for (const p of PADS.live()) if (pads[p.index]) C.pad(p); requestAnimationFrame(look); }; requestAnimationFrame(look); }
  };
})();
