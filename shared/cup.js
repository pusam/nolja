/* ============================================================
 * 놀자컵 — 둘이서 일곱 게임을 짧게 한 판씩 이어서 겨루는 대회 (대회 화면은 games/cup/)
 *  - 이기면 1점, 비기면 둘 다 1점, 마지막 종목은 2점. 일곱 종목을 마치면 점수가 높은 사람이 우승 (같으면 공동 우승)
 *  - 종목은 그 게임을 #cup을 달고 엶 → 메뉴를 건너뛰고 바로 캐릭터 고르기로. 짧은 규칙은 이 판에만 쓰고 저장하지 않음 (평소 설정은 그대로)
 *  - 진행 상황은 이 기기에: store 'cup' { won: { 게임: 0 P1 · 1 P2 · -1 비김 }, list: [치른 차례], at, seven } · 'cups' [P1 우승, P2 우승, 공동 우승] · 'cupsBy' { 이름표: 우승 }
 *
 *  대회 화면:  EVENTS · read() · start() · drop() · points(c) · champ(c) · order(c) · href(게임)
 *  게임:       const TOUR = N.cup && N.cup.enter('tennis', settings, k => KEYS[k]);   놀자컵으로 들어온 판이 아니면 null
 *              TOUR.hello() 켜진 뒤 한 번 (어느 종목인지 알림) · TOUR.dress(버튼 이름) 결과 화면의 단추를 놀자컵 것으로 · TOUR.next() 다음 종목으로 · TOUR.leave() 대회 화면으로
 *              TOUR.quit 일시정지의 나가기 단추에 쓸 글 · TOUR.gone 나가는 중 (경기 중이라도 '나갈까요?'를 묻지 않게)
 *              이긴 사람은 N.versus(게임, 이긴 사람)이 부를 때 저절로 적힘 (shared/store.js)
 * ============================================================ */
(function () {
  'use strict';
  const N = window.Nolja = window.Nolja || {}, S = N.store, LAST = 2;   // LAST: 마지막 종목의 점수
  // set: 이 판에만 쓰는 짧은 규칙. 여기 적힌 설정은 저장되지 않음 · icon: 카드에 그릴 스티커 (shared/stickers.js)
  const EVENTS = [
    { key: 'tennis', name: '몬스터 테니스', rule: '한 게임 먼저 이기기', icon: 't-smash', set: () => ({ mode: '2p', gamesToWin: 1 }) },
    { key: 'kart', name: '몬스터 카트', rule: '둘 중 먼저 들어오기', icon: 'k-gold', set: () => { const course = Math.floor(Math.random() * 8); return { mode: '2p', laps: course < 4 ? 3 : 2, gp: 0, random: false, course }; } },   // 짧은 코스 넷은 세 바퀴 · 도전 코스 넷은 두 바퀴 (2분 안팎)
    { key: 'bowling', name: '몬스터 볼링', rule: '세 프레임 점수 겨루기', icon: 'b-clean', set: () => ({ mode: 'family', count: 2, frames: 3 }) },
    { key: 'neon', name: '네온 드리프트', rule: '밤길 두 바퀴 먼저 달리기', icon: 'n-nitro', set: () => ({ mode: '2p', laps: 2, cup: 0, random: false, ghost: false, course: Math.floor(Math.random() * 6) }) },
    { key: 'baseball', name: '별밤 야구', rule: '한 회씩 던지고 치기', icon: 's-homer', set: () => ({ mode: '2p', play: 'match', innings: 1 }) },
    { key: 'field', name: '동물 운동회', rule: '뽑힌 세 종목 겨루기', icon: 'f-win', set: () => ({ mode: '2p', play: 'day' }) },   // 세 종목만 치르는 짧은 운동회 (games/field/rules.js의 Day short)
    { key: 'golf', name: '하늘섬 골프', rule: '깃발에 가까이 붙이기', icon: 'g-near', set: () => ({ mode: '2p', play: 'near' }) },
  ];
  const of = key => EVENTS.find(e => e.key === key), known = v => v === 0 || v === 1 || v === -1;

  function read() {   // 진행 중이거나 방금 끝난 대회. 없거나 이상하면 null
    const c = S.get('cup', null); if (!c || typeof c !== 'object' || !Array.isArray(c.list) || !c.won || typeof c.won !== 'object') return null;
    const list = c.list.filter((k, i) => of(k) && known(c.won[k]) && c.list.indexOf(k) === i), won = {}; for (const k of list) won[k] = c.won[k]; if ((list.length === 5 && !c.six && !c.seven) || (list.length === 6 && !c.seven)) return null;   // 다섯 게임 · 여섯 게임이던 때에 이미 끝난 대회
    return { list, won, at: +c.at || 0 };
  }
  const save = c => { c.at = Date.now(); c.seven = true; S.set('cup', c); return c; };
  const over = c => !!c && c.list.length === EVENTS.length;
  const points = c => { const p = [0, 0]; if (c) c.list.forEach((k, i) => { const n = i === EVENTS.length - 1 ? LAST : 1; for (const w of [0, 1]) if (c.won[k] !== 1 - w) p[w] += n; }); return p; };
  const champ = c => { const [a, b] = points(c); return a > b ? 0 : b > a ? 1 : -1; };
  const order = c => EVENTS.filter(e => !c || !c.list.includes(e.key)).map(e => e.key);   // 남은 종목 (차례대로)
  const href = key => `../${key}/index.html#cup`;
  const go = to => { const f = () => { location.href = to; }; if (N.couch && N.couch.away) N.couch.away(f); else f(); };

  function record(key, winner) {   // 한 종목이 끝남. 마지막이었으면 우승 횟수도
    const c = read(); if (!c || c.list.includes(key)) return c;
    c.list.push(key); c.won[key] = known(winner) ? winner : -1; save(c);
    if (over(c)) { const w = champ(c), n = cups(); n[w < 0 ? 2 : w]++; S.set('cups', n); if (named()) { const by = S.get('cupsBy', null) || {}, k = w < 0 ? together() : N.who(w); by[k] = (+by[k] || 0) + 1; S.set('cupsBy', by); } }
    return c;
  }
  const named = () => N.who.named(0) && N.who.named(1), together = () => [N.who(0), N.who(1)].sort().join('|');   // 둘 다 이름표를 붙였으면 우승 횟수도 사람을 따라감
  const cups = by => { const v = S.get('cups', null), q = S.get('cupsBy', null) || {}, l = by && named() ? [q[N.who(0)], q[N.who(1)], q[together()]] : [0, 1, 2].map(i => (Array.isArray(v) ? v[i] : 0)); return l.map(n => Math.max(0, Math.floor(n) || 0)); };

  let here = '';   // 지금 이 페이지가 치르는 종목
  const $ = id => document.getElementById(id), show = (id, on) => { const e = $(id); if (e) e.classList.toggle('hidden', !on); };
  const TOUR = {
    quit: '놀자컵으로 나가기', gone: false,
    hello() {
      const c = read(), n = c ? c.list.length + 1 : 1, last = n === EVENTS.length, put = (id, t) => { const e = $(id); if (e) e.textContent = t; }; put('btnQuit', TOUR.quit); put('btnSelBack', '← 놀자컵');
      if (N.couch) N.couch.toast(`놀자컵 ${n}번째 종목 · ${of(here).rule}${last ? ' · 마지막은 2점!' : ''}`, 6000);
    },
    dress(name) {
      const c = read(), left = order(c), done = over(c), btn = $('btnAgain'), hint = $('resHint'), menu = $('btnMenu');
      if (btn) btn.innerHTML = done ? '시상식 보러 가기 <span aria-hidden="true">→</span>' : `다음 종목 · ${of(left[0]).name} <span aria-hidden="true">→</span>`;
      for (const id of ['btnReselect', 'btnNext']) show(id, false); show('btnMenu', left.length > 1); if (menu) menu.textContent = '다른 종목 고르기';
      if (hint) hint.textContent = `${name} = ${done ? '시상식' : left.length > 1 ? '다음 종목' : '마지막 종목 (2점!)'}`;
    },
    next() { const left = order(read()); TOUR.gone = true; go(left.length ? href(left[0]) : '../cup/index.html'); },
    leave() { TOUR.gone = true; go('../cup/index.html'); },
  };

  N.cup = {
    EVENTS, LAST, of, read, over, points, champ, order, href, cups, record,
    start() { return save({ list: [], won: {} }); }, drop() { S.set('cup', null); },
    enter(key, settings, keyOf) {
      const c = read(); if (!/^#cup/.test(location.hash) || !of(key) || !c || c.list.includes(key)) return null;
      const set = of(key).set(); for (const k of Object.keys(set)) { S.hold(keyOf(k)); settings[k] = set[k]; } here = key; return TOUR;
    },
    // 둘의 대결을 적을 때 (N.versus) 같이: 놀자컵으로 치르는 판이면 점수를 적고 결과 화면에 넣을 한 줄을 돌려줌
    line(key, winner) {
      if (here !== key) return ''; const [a, b] = points(record(key, winner));
      return `<p class="versus cup">놀자컵 ${N.who.tag(0)} <b>${a} : ${b}</b> ${N.who.tag(1)}</p>`;
    },
  };
})();
