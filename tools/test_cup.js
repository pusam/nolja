// 놀자컵 시험 (shared/cup.js · games/cup): 점수 규칙 · 저장 · 평소 설정은 그대로 · 진짜 다섯 게임을 이어서 한 바퀴 · 대회 화면
//  게임은 그림(WebGL) 없이 그 페이지(index.html)가 부르는 스크립트를 그대로 켜고, 한 판의 끝만 앞당김.  실행: node tools/test_cup.js
const fs = require('fs'), path = require('path'), vm = require('vm'), { CLOCK, page, paper } = require('./fake.js'), root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function assert(ok, msg) { if (ok) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }
const KEYS = ['tennis', 'kart', 'bowling', 'neon', 'baseball'], noop = () => {};

console.log('\n점수 규칙과 저장');
{
  const open = (kept = {}, hash = '') => {
    const Nolja = {}, box = { window: { Nolja }, console, Math, JSON, Object, Array, Set, Number, String, Date, location: { hash, href: '' }, document: { getElementById: () => null }, localStorage: { getItem: k => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = String(v); } } };
    vm.createContext(box); for (const f of ['store', 'cup']) vm.runInContext(read(`shared/${f}.js`), box); return { C: Nolja.cup, N: Nolja, kept, box };
  };
  const { C, kept } = open(), play = (list, wins) => { C.start(); list.forEach((k, i) => C.record(k, wins[i])); return C.points(C.read()).join(':') + ' ' + C.champ(C.read()); };
  assert(C.EVENTS.map(e => e.key).join() === KEYS.join() && C.EVENTS.every(e => fs.existsSync(path.join(root, 'games', e.key, 'index.html')) && e.name && e.rule.length <= 16), '다섯 종목, 저마다 규칙 한 줄');
  assert(C.read() === null && C.points(null).join() === '0,0' && C.order(null).join() === KEYS.join() && !C.over(null), '아직 시작 안 함');
  const got = [play(KEYS, [0, 0, 1, 1, 0]), play(KEYS, [0, 0, 1, 1, 1]), play(KEYS, [0, 0, 0, 1, 1]), play(KEYS, [-1, -1, -1, -1, -1]), play(['baseball', 'neon', 'tennis', 'kart', 'bowling'], [0, 0, 0, -1, 1])];
  assert(got.join(' | ') === '4:2 0 | 2:4 1 | 3:3 -1 | 6:6 -1 | 4:3 0', `이기면 1점 · 비기면 둘 다 · 마지막은 2점 · 같으면 함께 우승 (${got.join(' | ')})`);
  assert(C.cups().join() === '2,1,2', `우승 횟수를 셈 (${C.cups()})`);
  C.start(); C.record('kart', 1); C.record('kart', 0); C.record('없는것', 0); C.record('neon', 7); const half = C.read();
  assert(half.list.join() === 'kart,neon' && half.won.kart === 1 && half.won.neon === -1 && C.order(half).join() === 'tennis,bowling,baseball' && C.points(half).join() === '1,2' && C.cups().join() === '2,1,2', '같은 종목은 한 번만 적고, 남은 종목은 원래 차례대로');
  const junk = ['글', 3, [1], {}, { list: 1, won: {} }, { list: ['tennis'] }, { list: ['tennis', 'tennis', 'archery', 'kart'], won: { tennis: 0, archery: 1, kart: 'x' } }].map(v => { const r = open({ 'nolja.cup': JSON.stringify(v), 'nolja.cups': '"글"' }), c = r.C.read(); return `${c ? c.list.join('+') : '-'}/${r.C.cups().join('')}`; });
  assert(junk.join() === '-/000,-/000,-/000,-/000,-/000,-/000,tennis/000', `저장된 것이 망가졌으면 버림 (${junk.join(' ')})`);
  // 짧은 규칙은 이 판에만: 저장하지 않음
  const go = (h, cup) => { const store = { 'nolja.tennis.mode': '"cpu"', 'nolja.tennis.gamesToWin': '3' }; if (cup) store['nolja.cup'] = JSON.stringify(cup); const p = open(store, h), s = { mode: 'cpu', gamesToWin: 3, cpuLevel: 2 }, T = p.C.enter('tennis', s, k => 'tennis.' + k); for (const k in s) p.N.store.set('tennis.' + k, k === 'cpuLevel' ? 0 : s[k]); return `${T ? '대회' : '보통'} ${s.mode} ${s.gamesToWin} | ${store['nolja.tennis.mode']} ${store['nolja.tennis.gamesToWin']} ${store['nolja.tennis.cpuLevel']}`; };
  const ways = [go('', { list: [], won: {} }), go('#cup', null), go('#cup', { list: ['tennis'], won: { tennis: 1 } }), go('#cup', { list: [], won: {} })];
  assert(ways.slice(0, 3).every(w => w === '보통 cpu 3 | "cpu" 3 0') && ways[3] === '대회 2p 1 | "cpu" 3 0', `#cup이고 아직 안 치른 종목일 때만 대회로, 평소 설정은 그대로 (${ways[3]})`);
  const sets = Array.from({ length: 200 }, () => C.EVENTS[1].set()), neon = Array.from({ length: 60 }, () => C.EVENTS[3].set().course); assert(new Set(sets.map(s => s.course)).size === 8 && sets.every(s => s.laps === (s.course < 4 ? 3 : 2) && !s.random && !s.gp) && new Set(neon).size === 6 && Math.max(...neon) === 5, '카트와 네온은 대회마다 다른 코스');
  void kept;
}

// ---------- 진짜 다섯 게임 ----------
//  end(X, w): 지금 판을 w가 이기는 것으로 끝냄 (-1 비김. 없으면 못 비기는 게임)
const GAMES = {
  tennis: { flag: '__ST_HEADLESS', hook: '__ST', off: ['cpu', 3], keys: ['tennis.mode', 'tennis.gamesToWin'], rule: s => `${s.mode} ${s.gamesToWin}`, want: '2p 1', ready: N => { N.selReady(0, true); N.selReady(1, true); }, end(X, w) { const G = X.N.game; X.run(0.3); G.games = w ? [0, 1] : [1, 0]; G.gameWon = w; G.state = 'pointEnd'; G.stateT = X.N.T() - 9; } },
  kart: { flag: '__KT_HEADLESS', hook: '__KT', off: ['1p', 5], keys: ['kart.mode', 'kart.laps'], rule: s => `${s.mode} ${s.laps === (s.course < 4 ? 3 : 2)} ${s.gp}`, want: '2p true 0', ready: N => { N.selReady(0, true); N.selReady(1, true); }, end(X, w) { const G = X.N.game; X.until(() => G.state === 'race', 6); X.run(0.5); for (const p of [w, 1 - w]) X.N.finishKart(X.N.karts.find(k => k.human === p)); } },
  bowling: { flag: '__BW_HEADLESS', hook: '__BW', off: ['solo', 10], keys: ['bowling.mode', 'bowling.frames'], rule: s => `${s.mode} ${s.count} ${s.frames}`, want: 'family 2 3', ready: N => { N.selReady(0); N.selReady(1); }, end(X, w) { const G = X.N.game; X.run(0.3); G.players.forEach((p, i) => { p.frames = [[3, 4], [2, 5], w === i ? [5, 4] : [3, 1]]; }); G.frame = 2; G.cur = 1; G.frameOver = G.newRack = true; G.state = 'sweep'; G.stateT = X.N.T() - 9; G.sweep = { t0: X.N.T() - 9, keep: [] }; } },
  neon: { flag: '__ND_HEADLESS', hook: '__ND', off: ['1p', 5], keys: ['neon.mode', 'neon.laps'], rule: s => `${s.mode} ${s.laps} ${s.cup} ${s.random}`, want: '2p 2 0 false', ready: N => { N.selReady(0, true); N.selReady(1, true); }, end(X, w) { const { N } = X, G = N.game; X.until(() => G.state === 'race', 8); X.run(1); for (const c of N.cars) if (c.human >= 0) { c.auto = true; c.lap = 2; c.s = N.tr.len * 2 - (c.human === w ? 8 : 90); } } },
  baseball: { flag: '__BB_HEADLESS', hook: '__BB', off: ['1p', 5], keys: ['baseball.mode', 'baseball.innings'], rule: s => `${s.mode} ${s.play} ${s.innings}`, want: '2p match 1', ready: N => { N.selReady(0, true); N.selReady(1, true); }, end(X, w) { const { G } = X.N; X.run(0.3); Object.assign(G, { score: w < 0 ? [1, 1] : w ? [0, 2] : [2, 0], line: [[w ? 0 : 2], [w ? 2 : 0]], half: 1, inn: 1 }); G.finish(''); } },
};
const HUD = { neonHud: { '.nh': e => (e.innerHTML.match(/class="nh p/g) || []).length, '.nh-nitro u': () => 3, s: () => 6 }, ballHud: { '.bh-count .s i': () => 2, '.bh-count .b i': () => 3, '.bh-count .o i': () => 2, '.bh-row.s0 .balls i': () => 20, '.bh-row.s1 .balls i': () => 20 } }, scripts = {};
//  그 페이지가 부르는 스크립트 그대로 (메뉴 붙이는 *-ui.js와 화면 장치는 빼고, 소파 조작은 흉내로)
const scriptsOf = key => scripts[key] || (scripts[key] = [...read(`games/${key}/index.html`).matchAll(/<script src="([^"?]+)/g)].map(m => path.posix.normalize(`games/${key}/${m[1]}`)).filter(f => !/(load|screen|couch|padtune|-ui)\.js$/.test(f)).map(f => new vm.Script(read(f), { filename: f })));
function visit(key, store, hash) {
  const g = GAMES[key], P = page({ flag: g.flag, seed: 4242, many: HUD }), toasts = [], { sb } = P; sb[g.flag] = '3d'; Object.assign(P.st, store); sb.location.hash = hash; sb.location.href = '';
  sb.document.getElementById = id => { const e = P.el(id); if (!e.getContext) Object.assign(e, { width: 300, height: 150, getContext: paper().getContext }); return e; };   // 어느 칸이든 그림 종이로도 쓸 수 있게
  sb.Nolja = { couch: { toast: t => { toasts.push(t); return null; }, away: f => f(), pad: () => false, byPad: () => false, used: noop } }; P.load(scriptsOf(key)); const N = sb[g.hook];
  const X = { ...P, N, toasts, step() { CLOCK.now += 1 / 60; N.update(1 / 60); }, run(sec, each) { for (let k = Math.round(sec * 60); k > 0; k--) { X.step(); if (each && each() === false) return true; } return false; }, until: (f, sec) => X.run(sec, () => !f()), open: id => !P.el(id).classList.contains('hidden'), url: () => sb.location.href,
    asks() { let asked = false; for (const f of P.events.beforeunload || []) f({ preventDefault() { asked = true; } }); return asked; } };
  return X;
}
const saved = () => Object.fromEntries(KEYS.flatMap(k => GAMES[k].keys.map((n, i) => ['nolja.' + n, JSON.stringify(GAMES[k].off[i])]))), t0 = Date.now();

console.log('\n다섯 게임을 이어서');
{
  const store = { ...saved(), 'nolja.cup': JSON.stringify({ list: [], won: {}, at: 1 }) }, winners = { tennis: 1, kart: 0, bowling: -1, neon: 0, baseball: 1 }, before = JSON.stringify(saved()), sum = [[0, 1], [1, 1], [2, 2], [3, 2], [3, 4]]; let at = 'tennis', trip = [], short = [];
  KEYS.forEach((key, i) => {
    const g = GAMES[key], X = visit(key, store, '#cup'), { N, el } = X, w = winners[key], last = i === 4, note = [];
    if (at !== key) note.push(`앞 게임이 ${at}(으)로 보냄`); if (!X.open('select') || X.open('menu')) note.push('고르기가 바로 안 열림'); if (g.rule(N.settings) !== g.want) note.push(`규칙 ${g.rule(N.settings)}`); if (!X.toasts.some(t => t.startsWith(`놀자컵 ${i + 1}번째 종목 · `) && /마지막은 2점/.test(t) === last)) note.push(`알림 ${X.toasts}`);
    g.ready(N); if (!X.until(() => !X.open('select'), 4)) note.push('시작 안 됨'); X.run(0.2); g.end(X, w); if (!X.until(() => X.open('result'), 14)) note.push('결과가 안 뜸');
    const c = JSON.parse(X.st['nolja.cup']), line = el('resBody').innerHTML; if (c.list.join() !== KEYS.slice(0, i + 1).join() || c.won[key] !== w) note.push(`적힌 것 ${JSON.stringify(c)}`); if (!new RegExp(`놀자컵 <span class="badge b1">P1</span> <b>${sum[i].join(' : ')}</b>`).test(line) || /오늘 둘의 대결/.test(line)) note.push('결과에 놀자컵 점수가 없음');
    const b = el('btnAgain').innerHTML, shown = [X.open('btnReselect'), X.open('btnNext') && !!X.el('btnNext').textContent, X.open('btnMenu')].map(Number).join(''); if (last ? !/^시상식 보러 가기/.test(b) : !b.startsWith(`다음 종목 · ${{ kart: '몬스터 카트', bowling: '몬스터 볼링', neon: '네온 드리프트', baseball: '별밤 야구' }[KEYS[i + 1]]}`)) note.push(`단추 ${b}`); if (shown !== (i < 3 ? '001' : '000')) note.push(`남은 단추 ${shown}`); if (!/ = (다음 종목|마지막 종목 \(2점!\)|시상식)$/.test(el('resHint').textContent)) note.push(el('resHint').textContent);
    X.fire('keydown', 'Enter'); if (X.url()) note.push('뜨자마자 넘어감'); X.run(1.8); if (X.asks()) note.push('결과에서 나갈까요를 물음'); X.fire('keydown', 'Enter'); const m = /^\.\.\/(\w+)\/index\.html(#cup)?$/.exec(X.url()); at = m && (last ? !m[2] : m[2]) ? m[1] : X.url(); if (X.errors.length) note.push('오류 ' + X.errors[0].slice(0, 300));
    for (const k of Object.keys(X.st)) store[k] = X.st[k]; trip.push(at); for (const n of Object.keys(X.sb.Nolja.cup.of(key).set())) short.push(`nolja.${key}.${n}`); assert(!note.length, `${c.list.length}번째 ${key}: 바로 고르기 → 짧은 규칙 → ${w < 0 ? '비김' : `P${w + 1} 승`} → ${sum[i].join(' : ')} → ${at}${note.length ? ' — ' + note.join(' / ') : ''}`);
  });
  const now = JSON.stringify(Object.fromEntries(Object.keys(saved()).map(k => [k, store[k]]))), odd = short.filter(k => store[k] !== saved()[k]), win = JSON.parse(store['nolja.versus']).wins;
  assert(at === 'cup' && trip.join() === 'kart,bowling,neon,baseball,cup' && store['nolja.cups'] === '[0,1,0]', `다섯 판 뒤 시상식으로, P2가 우승 (${store['nolja.cups']})`); assert(now === before && short.length === 18 && !odd.length, `평소 설정은 하나도 안 바뀜 (대회 규칙 ${short.length}가지는 저장 안 함)${now === before ? '' : ' — ' + now}${odd.length ? ' — ' + odd : ''}`); assert(KEYS.every(k => win[k].join() === [+(winners[k] === 0), +(winners[k] === 1)].join()), '오늘 둘의 대결에도 그대로 셈');
}

console.log('\n그만두기 · 다시 들어오기');
for (const key of KEYS) {
  const g = GAMES[key], cup = { list: key === 'tennis' ? ['kart'] : ['tennis'], won: key === 'tennis' ? { kart: 0 } : { tennis: 0 }, at: 1 }, store = { ...saved(), 'nolja.cup': JSON.stringify(cup) }, note = [];
  const A = visit(key, store, '#cup'); A.run(0.3); A.fire('keydown', 'Escape'); if (A.url() !== '../cup/index.html') note.push(`고르기에서 뒤로 = ${A.url()}`);
  const B = visit(key, store, '#cup'); g.ready(B.N); B.until(() => !B.open('select'), 4); B.run(key === 'kart' ? 4.5 : key === 'neon' ? 6 : 1); const asked = B.asks(); B.fire('keydown', 'Escape'); B.run(0.1); const quit = B.el('btnQuit').textContent, paused = B.open('pause'); B.el('btnQuit').onclick(); if (!paused || quit !== '놀자컵으로 나가기' || B.url() !== '../cup/index.html' || B.asks()) note.push(`멈춤 ${paused} · ${quit} · ${B.url()} · 물어봄 ${B.asks()}`); if (['kart', 'neon', 'baseball'].includes(key) && !asked) note.push('경기 중에 창을 닫으면 물어봐야 함');
  if (B.st['nolja.cup'] !== store['nolja.cup']) note.push('중간에 나갔는데 적힘');
  const C = visit(key, { ...store, 'nolja.cup': JSON.stringify({ list: [key], won: { [key]: 1 }, at: 1 }) }, '#cup'); if (!C.open('menu') || C.open('select') || g.rule(C.N.settings) === g.want) note.push('이미 치른 종목은 보통 메뉴로'); if (A.errors.length + B.errors.length + C.errors.length) note.push('오류 ' + [...A.errors, ...B.errors, ...C.errors][0].slice(0, 300));
  assert(!note.length, `${key}: 고르기에서 뒤로 · 일시정지에서 나가기 = 대회 화면, 안 적힘. 이미 치른 종목이면 보통 메뉴${note.length ? ' — ' + note.join(' / ') : ''}`);
}

// ---------- 대회 화면 ----------
console.log('\n대회 화면');
{
  const html = read('games/cup/index.html'), ids = [...html.matchAll(/ id="([\w-]+)"/g)].map(m => m[1]);
  const board = (cup, more = {}) => {
    const kept = { 'nolja.chars': '[3,8]', ...(more.kept || {}) }; if (cup) kept['nolja.cup'] = JSON.stringify(cup); const handlers = {}, log = { drawn: [], jingle: 0 }, timers = [], ticks = []; let ms = 1e12;
    const mk = id => { const cls = new Set(), e = { id, innerHTML: '', textContent: '', href: '', attrs: {}, kids: {}, get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); for (const c of v.split(/\s+/)) if (c) cls.add(c); }, classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, f) => { (f === undefined ? !cls.has(c) : f) ? cls.add(c) : cls.delete(c); } }, setAttribute(k, v) { e.attrs[k] = v; }, toggleAttribute(k, on) { if (on) e.attrs[k] = ''; else delete e.attrs[k]; }, insertAdjacentHTML(w, h) { e.innerHTML += h; }, remove() { e.gone = true; }, click() { e.clicked = true; }, querySelector: s => (s === '.trophy' ? null : e.kids[s] || (e.kids[s] = mk(s))) }; return e; };
    const els = Object.fromEntries(ids.map(i => [i, mk(i)])), hall = mk('hall'), sides = [mk('p1'), mk('p2')], on = (t, f) => { (handlers[t] || (handlers[t] = [])).push(f); }, used = [-9, -9], pads = { on: noop, live: () => more.pads || [], usedAt: i => used[i], tv: !!more.tv }, joy = { on: noop, start: noop, list: more.joy || [], swapped: false, assigned: 0, assign() { joy.assigned++; for (const l of [joy.list, more.pads || []]) for (const x of l) x.player = 1 - x.player; } };
    const Nolja = { joycon: joy, pads, couch: { attach(o) { log.opts = o; } }, audio: { init: noop, live: () => true, jingle: () => { log.jingle++; }, cheer: noop, tick: noop }, characters: { CHARS: Array.from({ length: 16 }, (_, i) => ({ i })), portrait: (c, ch) => log.drawn.push(ch.i) } };
    const box = { window: { Nolja, addEventListener: on }, console, Math, JSON, Object, Array, Set, Number, String, Date: Object.assign(function () {}, { now: () => (more.clock ? ms : Date.now()) }), Infinity, location: { hash: '', href: '' }, document: { getElementById: i => els[i] || null, querySelector: s => (s === '.cup-hall' ? hall : mk(s)), querySelectorAll: s => (s === '.cup-side' ? sides : []), addEventListener: on }, setTimeout: f => timers.push(f), clearTimeout: noop, setInterval: f => { f(); ticks.push(f); return ticks.length; }, clearInterval: noop, localStorage: { getItem: k => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = String(v); } } };
    vm.createContext(box); for (const f of ['shared/store.js', 'shared/stickers.js', 'shared/cup.js', 'games/cup/board.js']) vm.runInContext(read(f), box, { filename: f });
    const plain = t => t.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<br>/g, ' ').replace(/<[^>]+>/g, '').trim(), cards = () => [...els.cupEvents.innerHTML.matchAll(/<(a|div) class="ev (\w+)([^"]*)"[^>]*>[\s\S]*?<em>([^<]*)<\/em>/g)].map(m => ({ link: m[1] === 'a', key: m[2], cls: m[3].trim(), text: m[4], first: / data-first/.test(m[0]), href: (/href="([^"]+)"/.exec(m[0]) || [])[1] }));
    return { els, hall, sides, kept, log, timers, Nolja, cards, used, joy, tick: (dt = 0.1) => { ms += dt * 1000; for (const f of ticks) f(); }, names: () => sides.map(s => s.kids.small.textContent).join(' / '), say: () => plain(els.cupSay.innerHTML), title: () => els.cupTitle.textContent, score: () => plain(els.cupScore.innerHTML), go: () => plain(els.btnGo.innerHTML), press: sel => { for (const f of handlers.click) f({ target: { closest: s => (s.split(', ').includes(sel) ? {} : null) } }); }, fire: (t, e) => { for (const f of handlers[t] || []) f(e); }, cup: () => JSON.parse(kept['nolja.cup'] || 'null') };
  };
  const now = Date.now(), c = (list, wins, at = now) => ({ list, won: Object.fromEntries(list.map((k, i) => [k, wins[i]])), at });
  const a = board(null), A = a.cards(); assert(a.Nolja.ready === true && a.log.drawn.join() === '3,8' && a.title() === '놀자컵' && !a.score() && /마지막 종목은 2점/.test(a.say()) && a.go() === '시작하기 · 몬스터 테니스부터 →' && 'data-first' in a.els.btnGo.attrs, `시작 전: 규칙과 시작하기, 테니스·카트에서 고른 얼굴 (${a.say()})`);
  assert(A.length === 5 && A.every((e, i) => e.link && e.key === KEYS[i] && e.href === `../${e.key}/index.html#cup` && e.text === `${i + 1}번째`) && a.els.btnReset.classList.contains('gone') && !a.els.cupConfetti.innerHTML, '종목 다섯을 골라서 시작할 수도 있음'); a.press('a.ev'); assert(a.cup() && a.cup().list.length === 0, '누르면 새 대회를 적어 두고 넘어감');
  const b = board(c(['kart', 'tennis'], [0, 1])), B = b.cards(); assert(b.score() === '1:1' && b.say() === 'P1이 다음 종목을 골라요' && b.go() === '다음 종목 · 몬스터 볼링 →' && B.map(e => e.text).join() === 'P2 승!,P1 승!,고르기,고르기,고르기' && B.map(e => +e.link).join('') === '00111' && B.filter(e => e.first).map(e => e.key).join() === 'bowling', `도중: 진 사람이 고르고, 치른 종목엔 이긴 사람 (${b.say()})`); b.press('#btnGo'); assert(b.cup().list.length === 2, '이어서 하면 점수가 그대로');
  const say = (list, wins, at) => board(c(list, wins, at)).say(), four = KEYS.slice(0, 4), S = [say(['neon'], [-1]), say(['neon'], [0], now - 9 * 3600000), say(four, [0, 0, 1, 1]), say(four, [0, 0, 0, 1]), say(four, [1, 1, 1, 0]), say(four, [0, -1, 0, 1]), say(four, [1, 1, 1, 1])];
  assert(S[0] === '다음 종목은 같이 골라요' && S[1] === '지난번에 하던 대회예요. P2가 다음 종목을 골라요' && S[2] === '마지막 종목은 2점! 여기서 이기는 사람이 우승이에요' && S[3] === '마지막 종목은 2점! P2가 이기면 함께 우승이에요' && S[4] === '마지막 종목은 2점! P1이 이기면 함께 우승이에요' && S[5] === S[2] && S[6] === '마지막 종목은 2점! 끝까지 신나게 놀아요', `마지막 종목 앞에서 무엇이 걸렸는지 (${S.slice(2, 5).join(' / ')})`);
  assert(board(c(four, [0, 1, 0, 1])).cards().find(e => e.link).text === '2점 종목!' && board(c(four, [0, 1, 0, 1])).go() === '마지막 종목 · 별밤 야구 →', '마지막 종목은 2점이라고 적힘');
  const d = board(c(KEYS, [0, 1, 1, 0, 1]), { kept: { 'nolja.cups': '[2,3,1]' } }), e = board(c(KEYS, [0, 0, 0, 1, 1]), { kept: { 'nolja.cups': '[0,0,1]' } }); assert(d.title() === 'P2 우승!' && d.score() === '2:4' && d.hall.className === 'cup-hall on over won1' && d.sides[1].classList.contains('win') && !d.sides[0].classList.contains('win') && /class="trophy"/.test(d.sides[1].kids['.cup-pic'].innerHTML) && !d.sides[0].kids['.cup-pic'] && /지금까지 우승 P1 2번 · P2 3번 · 함께 1번/.test(d.say()) && d.log.jingle === 1 && (d.els.cupConfetti.innerHTML.match(/<i /g) || []).length > 30, `시상식: 이긴 친구에게 우승컵, 색종이와 축하 음악 (${d.title()} · ${d.say()})`);
  assert(e.title() === '함께 우승!' && e.score() === '3:3' && e.sides.every(s => s.classList.contains('win')) && !/지금까지/.test(e.say()) && e.cards().every(x => !x.link), '점수가 같으면 함께 우승'); assert(d.go() === '한 번 더 겨루기 →' && d.els.btnGo.href === '../tennis/index.html#cup' && 'data-first' in d.els.btnGo.attrs, '시상식 다음에는 한 번 더'); d.press('#btnGo'); assert(d.cup().list.length === 0, '한 번 더 = 새 대회');
  const r = board(c(['kart'], [0])); r.els.btnReset.onclick(); const sure = r.els.btnReset.textContent, still = r.cup().list.length; r.els.btnReset.onclick(); assert(/한 번 더 누르면/.test(sure) && still === 1 && r.cup() === null && r.go() === '시작하기 · 몬스터 테니스부터 →', '처음부터 다시는 한 번 더 물어봄'); const q = board(c(['kart'], [0])); q.els.btnReset.onclick(); q.timers[q.timers.length - 1](); q.els.btnReset.onclick(); assert(q.cup().list.length === 1, '한참 뒤에 누르면 다시 물어봄'); const f = board(c(KEYS, [0, 0, 0, 0, 0])); f.els.btnReset.onclick(); assert(f.cup() === null && f.cards().every(x => x.link) && !f.els.cupConfetti.innerHTML, '시상식에서 첫 종목 고르기');
  b.kept['nolja.cup'] = JSON.stringify(c(['kart', 'tennis', 'bowling'], [0, 1, 1])); b.fire('pageshow', { persisted: true }); assert(b.score() === '1:2', '뒤로 가기로 되살아난 화면도 새 점수'); const o = a.log.opts; assert(o && o.layers[0].home === '#btnHome' && o.layers[0].first === '[data-first]' && o.pads === true, '컨트롤러로 고르고, 뒤로 두 번이면 놀자 라운지');
  // 누가 어느 자리인가
  const pad = (name, player) => ({ name, player }), jc = (name, player) => ({ name, player, ok: true, hold: 0 }), none = board(null), one = board(null, { pads: [pad('프로콘', 0)] }), tv = board(null, { pads: [pad('프로콘', 0)], tv: true }), two = board(null, { pads: [pad('엑스박스 패드', 1)], joy: [jc('조이콘 (R)', 0)], clock: true });
  assert(none.names() === ' / ' && none.els.btnSwap.classList.contains('gone') && one.names() === '프로콘 / 키보드' && tv.names() === '프로콘 / 버튼을 한 번 눌러요' && two.names() === '조이콘 (R) / 엑스박스 패드' && !two.els.btnSwap.classList.contains('gone'), `얼굴 밑에 그 자리의 컨트롤러 이름 (${two.names()}), 없으면 안 보임`);
  const hi = () => two.sides.map(s => { const on = s.classList.contains('hi'); s.classList.remove('hi'); return +on; }).join(''), seen = [hi()]; two.tick(); seen.push(hi()); two.used[1] = 5; two.tick(); seen.push(hi()); two.tick(1); seen.push(hi()); two.joy.list[0].hold = 8; two.tick(); seen.push(hi()); two.tick(1); seen.push(hi()); two.joy.list[0].hold = 0; two.tick(); two.joy.list[0].hold = 8; two.tick(); seen.push(hi());
  assert(seen.join() === '00,00,01,00,10,00,10', `버튼을 누른 사람의 얼굴만 한 번 튐 (${seen})`); two.els.btnSwap.onclick(); assert(two.joy.swapped && two.kept['nolja.swapped'] === 'true' && two.joy.assigned === 1 && two.names() === '엑스박스 패드 / 조이콘 (R)' && hi() === '11', '자리를 바꾸면 이름도 바뀌고, 다른 게임에도 그대로');
}
console.log(`\n${fail ? '❌' : '✅'} 통과 ${pass} · 실패 ${fail} · ${((Date.now() - t0) / 1000).toFixed(0)}초`);
process.exitCode = fail ? 1 : 0;
