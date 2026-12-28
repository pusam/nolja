/* ============================================================
 * 하늘섬 골프 — 구름 위에 뜬 섬 아홉 개를 도는 골프 (1~2인, 한 화면에서 번갈아 침)
 *  - 둘이 겨루기 · 둘이 한 팀(같은 자리에서 둘 다 치고 더 좋은 공으로 이어 감) · 혼자(컴퓨터와 또는 혼자서) / 세 홀씩 · 아홉 홀 모두 · 가까이 붙이기
 *  - 조이콘은 골프채 그대로: 뒤로 빼면 화면 속 채도 뒤로 가고, 버튼을 누른 채 휘두르면 그 빠르기만큼 날아감 (안 누르면 연습)
 *  - 패드 · 키보드 · TV 리모컨은 버튼 세 번: 시작 → 깃발에서 세기 → 하얀 줄에서 '딱' (퍼팅과 아이 도움은 두 번)
 *  - 번갈아 치니까 컨트롤러가 하나뿐이면 건네 가며 둘이 할 수 있음 (actor)
 *  - 이 파일: 흐름(메뉴 → 친구 고르기 → 섬 소개 → 치기 → 점수표 → … → 결과) · 입력 · 글씨와 소리 · 기록 · 그림 단계 조절
 *    섬 holes.js · 규칙 rules.js · 조이콘 스윙 moves.js · 섬과 하늘 land.js · 소품 props.js · 장면 scene.js · 화면 글자 hud.js · 소리와 노래 sound.js · 로비 golf-ui.js · 동물 친구 games/baseball/cast.js · kids.js
 *  - 공용 모듈: shared/store.js · audio.js · joycon.js · pads.js · couch.js · 그림 도구 games/neon/gfx.js
 * ============================================================ */
(() => {
'use strict';
const N = window.Nolja, GF = window.GF, BB = window.BB, JC = N.joycon, PADS = N.pads, COUCH = N.couch, A = N.audio, STORE = N.store;
const { KIDS, nameOf } = BB, { Round, Brain, hole, CLUBS, LIE, PUTTER, SAND, GREEN, FAIR, EDGE, ROUGH, reachFor, clamp } = GF, HUD = GF.hud, M = GF.moves, HEADLESS = !!window.__GF_HEADLESS, SC = HEADLESS ? null : GF.scene || null;   // HEADLESS: 시험용 (그림 없이)
const $ = id => document.getElementById(id), mod = (a, n) => ((a % n) + n) % n, LEVEL = ['쉬움', '보통', '어려움'], signed = HUD.signed;

// ---------- 무엇을 할까 ----------
const PLAYS = {
  dawn: { name: '아침 3홀', list: [0, 1, 2], say: '첫걸음섬 · 바람개비섬 · 구름다리섬' }, noon: { name: '한낮 3홀', list: [3, 4, 5], say: '폭포섬 · 모래섬 · 초승달섬' }, night: { name: '별밤 3홀', list: [6, 7, 8], say: '계단섬 · 솔숲섬 · 무지개섬' },
  all: { name: '9홀 모두', list: [0, 1, 2, 3, 4, 5, 6, 7, 8], say: '새벽부터 별밤까지 섬 아홉을 모두 돌아요' }, near: { name: '가까이 붙이기', say: '세 번씩 쳐서 깃발에 가까이! 거리를 더해 짧은 쪽이 이겨요' },
}, IDS = Object.keys(PLAYS), parOf = id => PLAYS[id].list.reduce((s, n) => s + hole(n).par, 0);
const SAYS = ['귀를 접고 치면 더 멀리 날아간대요.', '꼬리로 바람이 부는 쪽을 알아맞혀요.', '세게 치기로는 섬에서 으뜸이에요.', '왼손으로 살금살금, 퍼팅은 자신 있대요.', '밤에도 깃발이 또렷이 보인대요.', '왼손잡이예요. 모래에서도 미끄러지듯.', '공이 뜰 때마다 같이 폴짝 뛰어요.', '공을 찾으러 가는 건 언제나 일등.'];   // 친구마다 한마디 (KIDS 차례대로)

// ---------- 설정 ----------
const P0 = N.prefs(), settings = {
  mode: STORE.get('golf.mode', '2p'),              // '2p' 둘이 겨루기 · 'coop' 둘이 한 팀 · '1p' 혼자
  play: STORE.get('golf.play', 'dawn'),            // PLAYS의 이름
  level: STORE.get('golf.level', 0),               // 혼자일 때: -1 상대 없이 · 컴퓨터 0 쉬움 · 1 보통 · 2 어려움
  kids: STORE.get('golf.kids', [0, 1]),            // P1·P2가 고른 친구
  help: STORE.get('golf.help', [false, false]),    // 아이 도움: 막대가 조금 어긋나도 필요한 세기로 · 안 휨 · 퍼팅 길을 보여 주고 겨눠 줌 · 조이콘은 버튼 없이
  sensitivity: P0.sensitivity, latencyMs: P0.latencyMs, quality: P0.quality,   // 공용 (다른 게임과 같이 씀)
};
const SHARED = ['sensitivity', 'latencyMs', 'quality'], whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b, pair = (v, ok, d) => (Array.isArray(v) && v.length === 2 && v.every(ok) ? v : d);
if (!['2p', 'coop', '1p'].includes(settings.mode)) settings.mode = '2p';
if (!IDS.includes(settings.play)) settings.play = 'dawn';
if (!whole(settings.level, -1, 2)) settings.level = 0;
settings.kids = pair(settings.kids, v => whole(v, 0, KIDS.length - 1), [0, 1]); settings.help = pair(settings.help, () => true, [false, false]).map(v => !!v);
const TOUR = N.cup && N.cup.enter('golf', settings, k => 'golf.' + k);   // 놀자컵으로 들어온 판이면 가까이 붙이기 (평소 설정은 그대로), 아니면 null (shared/cup.js)
const saveSettings = () => { for (const k in settings) STORE.set(SHARED.includes(k) ? k : 'golf.' + k, settings[k]); };

// ---------- 지금 상태 ----------
const game = { state: 'play', step: 'go', at: 0, demo: true, paused: false, told: false, miss: [0, 0] };   // state select 친구 고르기 · play · result / step 'go' 치는 중 → 'final' 끝 알림
let R = null, clock = 0, frameAt = 0, demoHeld = false, pausedAt = 0, pauseHold = 1, cast = [0, 1], later = [];   // R 지금 한 판 (rules.js Round) · frameAt 마지막으로 시간을 보낸 때 · later 조금 뒤에 할 일
let realNow = () => performance.now() / 1000;
const two = () => settings.mode !== '1p', coop = () => settings.mode === 'coop', lone = () => !two() && settings.level < 0, playing = () => !game.demo && game.state === 'play', live = () => playing() && !game.paused && !!R && game.step === 'go', human = p => !game.demo && (p === 0 || two());
const setDemoPaused = on => { demoHeld = !!on && game.demo && !game.paused; return demoHeld; };
const lag = () => settings.latencyMs / 1000 + clamp((1 / (gfx.dispFps || 60) - 1 / 60) * 1.5, 0, 0.15), lateOf = at => clamp(frameAt - at + lag(), -0.03, 0.4);   // 화면과 무선이 늦는 만큼 거슬러 올라가 셈
const pickKid = (...not) => { let k; do k = Math.floor(Math.random() * KIDS.length); while (not.includes(k)); return k; }, tagOf = p => (human(p) ? N.who(p) : 'CPU'), who = p => (human(p) ? N.who(p) : '컴퓨터'), after = (sec, f) => { later.push([clock + sec, f]); };

function makeDemo() {   // 메뉴 뒤: 컴퓨터끼리 섬을 하나씩
  const a = pickKid(); cast = [a, pickKid(a)]; R = new Round({ holes: [Math.floor(Math.random() * 9)], seats: [{ cpu: 2 }, { cpu: 1 }], kind: 'stroke' }); later = []; T.st = 'off'; phi[0] = phi[1] = 0; if (SC && SC.ready) SC.cast(cast); drain();
}

// ---------- 매 장면 ----------
function update(dt) {
  dt = clamp(dt, 0, 0.1); readInputs(dt); pollJoys(dt); syncSound();
  if (!game.paused && !demoHeld) {
    clock += dt; if (later.length) { const now = later.filter(l => l[0] <= clock); if (now.length) { later = later.filter(l => l[0] > clock); for (const l of now) l[1](); } }
    if (game.state === 'select') { if (selStartAt && clock >= selStartAt) startGame(); }
    else if (R && (game.demo || game.state === 'play')) {
      if (R.ph !== 'over') { drive(dt); R.step(dt); drain(); if (R.ph === 'intro' && R.t > (game.demo ? 3.6 : 4.8) || R.ph === 'card' && R.t > (game.demo ? 2.6 : 6)) { R.go(); drain(); } } else { R.t += dt; drain(); }
      if (game.demo && R.ph === 'over') makeDemo(); else if (playing() && game.step === 'final' && clock - game.at > 5.2) showResult();
    }
  }
  frameAt = realNow();
}
const drain = () => { for (const e of R.ev.splice(0)) react(e); };

// ============================================================
// 한 번 치기: 막대 · 조이콘 · 컴퓨터. 어느 쪽이든 골프채의 각도(phi)를 만들어 화면 속 친구가 그대로 따라 함
// ============================================================
//  막대: 세기는 처음엔 천천히 올라감(가까운 거리도 맞추기 쉽게), 내려올 때는 하얀 줄(0)까지 고르게
const UP = 1.35, BEND = 1.25, TOP = 1.1, TMAX = UP * Math.pow(TOP, 1 / BEND), NICE = 0.05, MISS = 0.2, rise = t => (t < TMAX ? Math.pow(Math.max(0, t) / UP, BEND) : t < TMAX * 2 ? Math.pow((TMAX * 2 - t) / UP, BEND) : -1), fallOf = pow => 0.45 + 0.75 * pow;   // NICE 이만큼(초) 안에 누르면 정통 · MISS 이만큼 더 벗어나면 가장 많이 휨
const T = { st: 'off', t: 0, pow: 0, err: 0, set: false, by: '', brain: null, plan: null, rush: 1, ghost: 0, ghostAt: -9, turns: [0, 0], idle: 0, note: '', no: 0, at: 0, same: false };   // no 몇째 차례 · at 차례가 시작된 때 · same 앞 차례도 이 사람 · st aim 겨누는 중 → up 막대가 오름 → down 내려옴(또는 swing 바로 침) → done · cpu
const phi = [0, 0], twist = [0, 0], putting = () => R.clubNo === PUTTER, helped = p => human(p) && !!settings.help[p], quick = p => putting() || helped(p), backOf = (pow, putt) => (putt ? 0.16 + 0.72 * Math.min(1, pow) : 2.9 * (1 - Math.pow(1 - Math.min(1, pow), 1.6)));
function newTurn(p) {
  Object.assign(T, { st: human(p) ? 'aim' : 'cpu', t: 0, pow: 0, err: 0, set: false, by: '', brain: human(p) ? null : new Brain(R, game.demo ? 2 - p : clamp(settings.level, 0, 2)), plan: null, rush: 1, ghostAt: -9, idle: 0, note: '', at: clock, same: T.p === p, p }); T.no++; if (human(p)) T.turns[p]++; phi[0] = phi[1] = twist[0] = twist[1] = 0; steer.hold = 0; steer.y = 9;
}
function drive(dt) {
  if (R.ph !== 'aim') { T.t += dt; if (T.st === 'done') { const p = R.who, j = T.by === 'joy' ? joyOf(p) : null, m = j && M.pose(j); if (m) { phi[p] = m.phi; twist[p] = m.twist; } else if (T.by !== 'joy') phi[p] = (T.putt ? 0.24 + T.pow * 0.5 : 3.3) * (1 - Math.exp(-T.t * 9)); } return; }
  const p = R.who; T.t += dt * T.rush; if (T.st === 'cpu') { cpu(p); return; }
  if (T.st === 'aim') { steer(dt, p); const j = joyOf(p), m = j && M.pose(j); phi[p] = m ? m.phi : 0; twist[p] = m ? m.twist : 0; return; } twist[p] = 0; const putt = putting();
  if (T.st === 'up') { const v = rise(T.t); if (v < 0) { T.st = 'aim'; T.t = 0; phi[p] = 0; return; } phi[p] = -backOf(v, putt); const k = Math.floor(v * 8); if (k > T.beep && T.t < TMAX) { T.beep = k; sfx('gfMeter', k); } }
  else if (T.st === 'down') { const F = fallOf(T.pow), k = Math.min(1, T.t / F); phi[p] = -backOf(T.pow, putt) * (1 - k * k); if (T.t >= F && (T.set || T.t > F + NICE + MISS + lag())) { if (!T.set) T.err = 1; hit(p); } }
  else if (T.st === 'swing') { const k = Math.min(1, T.t / (putt ? 0.24 : 0.18)); phi[p] = -backOf(T.pow, putt) * (1 - k * k); if (k >= 1) hit(p); }
}
function hit(p) { T.putt = putting(); phi[p] = 0; if (R.hit(T.pow, T.err)) { T.st = 'done'; T.t = 0; } else T.st = 'aim'; }
function strike(p, at) {   // 버튼을 누름: 시작 → 세기 → 딱
  const late = lateOf(at); if (T.st === 'aim') { if (T.t < 0.3 || tapGap < 0.7 && T.t < (T.same ? 1.2 : two() ? 4 : 2)) return; Object.assign(T, { st: 'up', t: 0, by: 'bar', beep: 0, ghostAt: -9 }); sfx('tick'); return; }
  if (T.st === 'up') { const t = T.t - late; if (t < 0.13) return; const v = rise(t); if (v < 0.03) return; T.pow = v; T.err = 0; T.set = false; sfx('gfSet'); if (quick(p)) { T.st = 'swing'; T.t = 0; } else { T.st = 'down'; T.t = Math.max(0, late); } return; }
  if (T.st === 'down' && !T.set) { const F = fallOf(T.pow), d = T.t - late - F; if (T.t - late < 0.1) return; T.set = true; T.err = Math.abs(d) <= NICE ? 0 : Math.sign(d) * clamp((Math.abs(d) - NICE) / MISS, 0, 1); if (T.t >= F) hit(p); }
}
function cpu(p) {   // 잠깐 살피고 → 뒤로 → 딱
  const q = T.t; if (!T.plan) { const d = T.brain.think(); if (!d) return; T.plan = d; T.t = 0; R.dir = d.dir; R.clubNo = d.club; R.line = null; R.aimed(); if (d.club === PUTTER) { const was = R.reach; R.reach = reachFor(d.d); T.pow = clamp(d.d / R.reach, 0.03, 1.1); R.mark = clamp(R.mark * was / R.reach, 0.04, 1.04); } else T.pow = d.pow; T.err = d.err; return; }
  const putt = putting(), top = backOf(T.pow, putt), s = q - 1; if (s < 0) phi[p] = 0; else if (s < 0.8) phi[p] = -top * (1 - Math.pow(1 - s / 0.8, 2)); else if (s < 0.9) phi[p] = -top; else { const k = Math.min(1, (s - 0.9) / (putt ? 0.3 : 0.22)); phi[p] = -top * (1 - k * k); if (k >= 1) hit(p); }
}
function steer(dt, p) {   // 겨누기와 채 고르기 (누르고 있을수록 빨리 돌아감)
  const h = hands[p], x = h.x, y = h.y, ax = Math.abs(x); if (ax > 0.14) { steer.hold += dt; T.idle = 0; const ramp = h.digital ? clamp(0.16 + steer.hold * 0.9, 0, 1) : 1, v = Math.sign(x) * (h.digital ? 1 : ax * ax) * (putting() ? 0.34 : 0.62) * ramp; R.turn(v * dt); } else { steer.hold = 0; T.idle += dt; }
  const d = y > 0.6 ? 1 : y < -0.6 ? -1 : 0; if (steer.y === 9) steer.y = d; else if (d !== steer.y && (d || Math.abs(y) < 0.4)) { steer.y = d; if (d) { T.idle = 0; if (R.club(-d)) sfx('gfClub'); else if (T.t > 0.3) T.note = putting() ? '그린에서는 퍼터로 굴려요' : ''; } }
}
steer.hold = 0; steer.y = 9;

// ---------- 일어난 일 → 글씨 · 소리 · 떨림 ----------
const stick = (id, p, team) => { if (p >= 0 && human(p) && N.stickers) N.stickers.give(id, two() && !team ? p : -1); };   // 스티커북 (shared/stickers.js) · team 둘이 같이 해낸 것 (한 번만 셈)
const rumble = (p, amp, ms) => { if (!human(p)) return; const q = own(p) ? p : 1 - p; JC.rumble(q, amp, ms); PADS.rumble(q, amp, ms); }, say = (p, s, c) => HUD.word(p, s, c, clock), big = (s, sub, c, sec) => HUD.big(s, sub, c, sec, clock);
let stat = [], shot = null, bestBy = -1;   // stat 사람마다 이번 판에 한 것 · shot 이번에 친 것 · bestBy 한 팀: 누구 공으로 이어 치나
function react(e) {
  if (SC) SC.event(e, R); const k = e.k, p = e.p; if (k === 'turn') newTurn(p); if (game.demo) { if (k === 'card' && SC) SC.best(-1); return; } const H = R.H, near = R.kind === 'near', b = R.ball, me = p !== undefined && human(p);
  if (k === 'open') {
    HUD.card(null); HUD.keys(null); HUD.hole(R, SC && SC.ready ? SC.map() : null); const D = Math.round(Math.hypot(H.pin[0] - R.start[0], H.pin[1] - R.start[1])); HUD.intro({ no: near ? `${R.i + 1}번째 공` : `${R.i + 1}번 홀`, name: H.name, par: near ? `깃발까지 ${D}m` : `파 ${H.par} · ${D}m`, say: near ? '여기서 한 번씩! 깃발에 가까이 붙여 봐요.' : H.say, skip: `${PADS.goText()} = 바로 치러 가기` }); sfx('gfRing');
  } else if (k === 'turn') { HUD.intro(null); HUD.card(null); shot = null; const pass = me && two() && !(own(0) && own(1)) && (handy(0) || handy(1) || PADS.tv) && holder !== p ? `${handy(0) || handy(1) ? '컨트롤러를' : '리모컨을'} 건네주세요` : '', again = R.kind === 'pair' && R.half !== undefined, from = bestBy; bestBy = -1; if (me) holder = p;
    if (R.seats.length > 1 && (R.kind !== 'pair' || two())) { const sub = [from >= 0 && !again ? `더 좋은 ${who(from)} 공에서 이어 쳐요` : again && !pass ? '같은 자리에서 한 번 더!' : '', pass].filter(Boolean).join(' · ') || (near || R.p[p].n ? '' : `${nameOf(cast[p], p)} 나가신다!`); big(`${who(p)} 차례`, sub, 'turn s' + p, pass || from >= 0 ? 2.2 : 1.3); sfx('gfTurn', p); } }
  else if (k === 'hit') {
    shot = { p, club: e.club, lie: e.lie, putt: e.putt, pow: e.pow, words: false }; const kind = e.putt ? 'putt' : e.lie === SAND ? 'sand' : e.club < 2 ? 'wood' : 'iron', nice = !e.putt && Math.abs(e.err) < 0.17 && e.raw <= 1.03 && e.raw > 0.2; sfx('gfHit', kind, clamp(e.pow, 0.1, 1), nice && me); if (!e.putt) sfx('gfWhoosh', clamp(e.pow, 0.2, 1)); rumble(p, e.putt ? 0.25 : 0.45 + e.pow * 0.45, e.putt ? 60 : 140); HUD.keys(null);
    if (!e.putt && me) { if (nice) say(p, e.far < 0.05 ? '나이스 샷!' : '정통으로!', e.far < 0.05 ? 'gold' : 'good'); else if (e.raw > 1.03) say(p, '너무 세게!', 'bad'); else if (Math.abs(e.err) > 0.4) { say(p, e.err > 0 ? '오른쪽으로 휘어요' : '왼쪽으로 휘어요', 'so'); missed(p); } }
  } else if (k === 'bounce') { const v = clamp(e.c / 12, 0.05, 1); if (v > 0.09) sfx('gfBounce', e.a === GREEN ? 'green' : 'grass', v); } else if (k === 'sand') sfx('gfBounce', 'sand', 0.8); else if (k === 'leaf') sfx('gfLeaf'); else if (k === 'trunk') { sfx('gfTrunk'); say(R.who, '딱! 나무에 맞았다', 'bad'); }
  else if (k === 'ring') { sfx('gfRing'); sfx('cheer', 1.4); say(R.who, '돌고리 통과!', 'gold'); rumble(R.who, 0.5, 200); stick('g-ring', R.who); } else if (k === 'rock') { sfx('gfTrunk'); say(R.who, '돌고리에 딱!', 'bad'); } else if (k === 'gem') { sfx('gfGem'); say(R.who, '수정에 챙!', 'good'); } else if (k === 'pin') { sfx('gfPin'); say(R.who, '깃대에 땡!', 'gold'); } else if (k === 'lip') { sfx('gfLip'); sfx('ooh'); if (shot) shot.lip = true; }
  else if (k === 'splash') { sfx('gfSplash'); say(R.who, '퐁당!', 'bad'); rumble(R.who, 0.6, 240); lost(); } else if (k === 'fall') { sfx('gfFall'); say(R.who, '앗, 구름 아래로!', 'bad'); rumble(R.who, 0.6, 240); lost(); } else if (k === 'wall') { sfx('gfTrunk'); say(R.who, '절벽에 딱!', 'bad'); }
  else if (k === 'in') { sfx('gfCup'); rumble(R.who, 0.8, 300); scored(R.who, false); } else if (k === 'ok') { sfx('gfCup'); scored(p, true); }
  else if (k === 'rest') { if (!e.ok && !e.pick) rested(e); } else if (k === 'drop') { const res = R.res; after(0.9, () => { if (!R || R.res !== res || R.ph !== 'rest' || res.pick) return; sfx('gfLoon'); big('풍선이 공을 찾아왔어요', near ? '이번 공은 40m로 셀게요' : '한 타를 더해요', 'small', 1.7); }); } else if (k === 'pick') { big('여기까지!', R.last ? '끝까지 잘했어요' : '다음 섬에서 더 잘할 수 있어요', 'small', 2); sfx('groan'); }
  else if (k === 'best') { if (!e.done && R.p.length > 1) { bestBy = e.p; sfx('point'); } } else if (k === 'card') { HUD.hush(); HUD.keys(null); holeDone(); HUD.card(cardView()); sfx('ready'); if (SC && SC.ready && !R.last) after(1.2, () => { if (R && R.list[R.i + 1]) SC.prep(R.list[R.i + 1][0]); }); }
  else if (k === 'over') ending();
}
function lost() { missed(R.who, 2); sfx('groan'); }
function rested(e) {   // 공이 멈춤: 어디에 놓였나 한마디
  const p = e.p, me = human(p), near = R.kind === 'near', putt = R.ball.putt, d = e.d, s = stat[p]; if (near) { const g = d < 1 ? 'gold' : d < 3.5 ? 'good' : 'so'; big(`${d.toFixed(2)}m`, d < 1 ? '깃발에 딱 붙었다!' : d < 3.5 ? '가까워요!' : d > 40 ? '너무 멀면 40m로 셀게요' : '', 'near ' + g, 1.7); if (d < 1) { sfx('gfScore', -1); sfx('cheer', 1.6); stick('g-near', p); } else sfx('applause', d < 3.5 ? 0.6 : 0.25); if (s) s.near = Math.min(s.near, d); return; }
  if (putt) { const past = (R.H.pin[0] - R.ball.x) * Math.sin(R.dir) + (R.H.pin[1] - R.ball.y) * Math.cos(R.dir) < 0; say(p, shot && shot.lip ? '아깝다!' : past ? '조금 지나갔어요' : '조금 모자라요', 'so'); if (me) missed(p); return; }
  if (e.lie === GREEN) { say(p, d < 1.6 ? '깃발 바로 옆!' : d < 5 ? '나이스 온!' : '그린에 올렸다!', d < 5 ? 'gold' : 'good'); sfx('applause', d < 5 ? 0.8 : 0.45); if (me) game.miss[p] = 0; if (shot && shot.lie === SAND) stick('g-bunker', p); if (d < 1) stick('g-near', p); } else if (e.lie === SAND) { say(p, '모래에 푹!', 'so'); if (me) missed(p); } else if (e.lie === ROUGH) say(p, '풀숲이에요', 'so'); else if (e.far > 185) { say(p, `${Math.round(e.far)}m! 멀리 갔다`, 'gold'); sfx('applause', 0.6); } else say(p, '좋아요!', 'good');
  if (s && e.lie !== SAND && e.lie !== ROUGH && shot && shot.club < 2) s.long = Math.max(s.long, e.far); if (e.far >= 200 && (e.lie === FAIR || e.lie === EDGE || e.lie === GREEN)) stick('g-long', p);
}
function scored(p, ok) {   // 홀에 들어감 (ok: 바로 옆이라 넣은 걸로)
  if (R.kind === 'near') { big('쏙!', '깃발까지 0m · 들어갔다!', 'ace', 2.6); sfx('cheer', 3); after(0.5, () => sfx('gfScore', -9)); stick('g-near', p); stick('g-ace', p); if (stat[p]) stat[p].near = 0; return; }
  const n = R.p[p].n, g = HUD.nameOf(n, R.par), d = g.d, s = stat[p]; if (shot && shot.lie === SAND) stick('g-bunker', p); if (shot && !shot.putt) stick('g-near', p); big(g.s, `${two() || R.seats.length > 1 ? who(p) + ' · ' : ''}${n}타${ok ? ' (바로 옆이라 넣은 걸로!)' : ''}`, g.c, ok ? 2 : 2.7); after(ok ? 0.45 : 0.55, () => sfx('gfScore', n === 1 ? -9 : d)); if (human(p)) game.miss[p] = 0;
  if (n === 1) { sfx('cheer', 3.4); after(0.9, () => sfx('jingle', true)); stick('g-ace', p); } else if (d < 0) { sfx('cheer', d < -1 ? 3 : 2.2); } else sfx('applause', d ? 0.4 : 0.7); if (R.kind !== 'pair') tallyHole(p, n, d); if (s && d < 0) s.birdie++;
}
function tallyHole(p, n, d, team) { if (n === 1 || d <= -2) stick('g-eagle', p, team); if (d === -1) stick('g-birdie', p, team); if (d <= 0) stick('g-par', p, team); }
function holeDone() {   // 한 홀이 끝남: 누가 잘했나 → 점수표에서 기뻐할 친구
  const c = R.card.map(l => l[l.length - 1]); let w = -1; if (R.kind !== 'pair' && c.length > 1) w = c[0] < c[1] - 1e-6 ? 0 : c[1] < c[0] - 1e-6 ? 1 : -1; if (SC) SC.best(w); if (R.kind === 'pair') tallyHole(0, c[0], c[0] - R.par, true);
}
function missed(p, n = 1) {   // 자꾸 어긋나면 '아이 도움'이 있다고 한 번 알려 줌
  if (!human(p)) return; game.miss[p] += n; if (game.miss[p] < 7 || game.told || settings.help[p]) return; game.told = true; (COUCH ? COUCH.toast : HUD.toast)(two() ? `${N.who(p)}${N.who.named(p) ? '님' : p ? '가' : '이'} 어려워하면 잠깐 멈추고 ‘아이 도움’을 켜 주세요` : '어려우면 잠깐 멈추고 ‘아이 도움’을 켜 보세요', 7000);
}
function cardView(end) {   // 점수표 (홀 사이와 결과 화면이 같이 씀)
  const near = R.kind === 'near', played = R.card[0].length, cols = R.list.map((l, i) => ({ s: near ? `${i + 1}번` : String(l[0] + 1), now: !end && i === R.i })), low = R.list.map((_, i) => Math.min(...R.card.map(c => (c[i] === undefined ? 99 : c[i]))));
  const rows = R.card.map((c, t) => { const sum = c.reduce((a, b) => a + b, 0), pairs = R.kind === 'pair'; return { cls: 's' + t + (pairs ? ' team' : ''), tag: pairs ? '한 팀' : tagOf(t), name: pairs ? [0, 1].map(p => nameOf(cast[p], p)).join(' · ') : nameOf(cast[t], t), cells: R.list.map((l, i) => ({ now: !end && i === R.i, v: c[i] === undefined ? '' : near ? c[i].toFixed(2) : String(c[i]), c: c[i] === undefined ? '' : near ? (R.card.length > 1 && c[i] <= low[i] ? 'gold' : c[i] < 3.5 ? 'good' : 'so') : HUD.nameOf(c[i], hole(l[0]).par).c })), sum: near ? `${sum.toFixed(2)}<i>m</i>` : `${sum}<i>${signed(sum - R.parSoFar())}</i>` }; });
  if (!near) rows.unshift({ cls: 'par', tag: '', name: '파', cells: R.list.map((l, i) => ({ now: !end && i === R.i, v: String(hole(l[0]).par), c: '' })), sum: String(R.list.slice(0, played).reduce((s, l) => s + hole(l[0]).par, 0)) });
  const nx = R.list[R.i + 1]; return { title: near ? `${R.i + 1}번째 공이 끝났어요` : `${R.H.name} 끝!`, sub: '', cols, rows, foot: nx ? `다음은 ${hole(nx[0]).name} · ${PADS.goText()} = 바로 가기` : '마지막까지 다 돌았어요!' };
}
function ending() {   // 끝: 깃발 옆에서 다 같이
  Object.assign(game, { step: 'final', at: clock }); HUD.card(null); HUD.keys(null); HUD.intro(null); const w = R.win, near = R.kind === 'near', d = near ? 0 : R.total(0) - R.parSoFar(); if (SC) SC.best(-1);
  const title = R.kind === 'pair' ? (d <= -2 ? '환상의 짝꿍!' : d <= 1 ? '멋진 한 팀!' : '끝까지 잘했어요!') : coop() ? '함께 해냈어요!' : R.seats.length < 2 ? (near || d <= 1 ? '멋져요!' : '끝까지 잘했어요!') : w < 0 ? '비겼어요!' : `${who(w)} 승리!`, sub = near ? (coop() ? `둘이 합쳐 ${(R.total(0) + R.total(1)).toFixed(2)}m` : R.card.map((_, i) => `${R.total(i).toFixed(2)}m`).join(' : ')) : R.card.map((_, i) => `${R.total(i)}타`).join(' : ');
  big(title, sub, 'end' + (w >= 0 && !coop() && R.seats.length > 1 ? ' s' + w : ''), 5); sfx('jingle', true); if (w < 0 || human(w)) sfx('cheer', 3); else sfx('applause', 0.7); if (!coop() && R.seats.length > 1 && w >= 0) stick('g-win', w); if (settings.play === 'all') stick('g-nine', 0, true); tally();   // 끝난 순간에 적어 둠: 이 장면에서 나가도 기록과 승패가 남게
}

// ---------- 소리 ----------
const sfxInit = () => A.init(), sfx = (name, ...a) => { if (A[name]) A[name](...a); }, snd = { music: undefined, nature: undefined }, VOL = [['volMusic', 'music'], ['volSfx', 'sfx'], ['volCrowd', 'crowd']], DARK = ['sunset', 'dusk', 'night'];
function syncSound() {
  if (!A.ctx) return; const on = playing() && !game.paused && !!R, dark = R && DARK.includes(R.H.sky), m = !on ? (menuOpen() || selectOpen() || resultOpen() ? 'golfMenu' : null) : game.step === 'final' ? 'golfMenu' : dark ? 'golfNight' : 'golfDay', n = on ? (dark ? 'night' : 'meadow') : null;
  if (m !== snd.music) { snd.music = m; if (m) A.music(true, m); else A.music(false); } if (n !== snd.nature) { snd.nature = n; if (A.nature) A.nature(n); }
}

// ============================================================
// 입력 — 키보드 · 게임패드 · 조이콘 · TV 리모컨
// ============================================================
//  스틱·방향키 ←→ 겨누기 · ↑↓ 골프채 · 아무 버튼이나 치기. 번갈아 치니까 지금 칠 사람 것만 받음
const keys = new Set(), hands = [0, 1].map(() => ({ x: 0, y: 0, digital: false })), typed = [0, 0];   // hands: 겨누는 스틱 · typed 자기 키를 마지막으로 쓴 때 (0 아직)
const KB = [{ left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'], go: ['Space'] }, { left: ['ArrowLeft', 'KeyJ'], right: ['ArrowRight', 'KeyL'], up: ['ArrowUp', 'KeyI'], down: ['ArrowDown', 'KeyK'], go: ['Slash', 'ShiftRight', 'Period', 'KeyU'] }];
const GAME_KEYS = new Set(KB.flatMap(m => Object.values(m).flat())), KEYOF = {}; KB.forEach((m, i) => Object.entries(m).forEach(([k, l]) => l.forEach(c => { KEYOF[c] = [i, k]; })));
const handy = p => JC.list.some(j => j.ok && !j.quiet && j.player === p) || !!PADS.mine(p), own = p => handy(p) || typed[p] > 0;   // handy 건네줄 수 있는 것(조이콘 · 패드)이 있나 · own 자기 것이 있나 (키보드로 치는 사람도. 없으면 짝의 것을 건네받아 씀)
const lent = p => two() && (!own(p) || !handy(p) && clock - Math.max(typed[p], T.at) > 10);   // 짝의 컨트롤러로도 치나. 키보드를 한 번 건드렸을 뿐인 사람도 막히지 않게, 자기 차례에 10초 넘게 안 누르면 받아 줌 (한 번 받아 쓰면 그다음부터는 바로)
const actor = p => (!two() || !R || R.who === undefined || p === R.who || !lent(R.who) ? p : R.who), padPrev = {}, padSel = {}, mineTurn = p => R && R.ph === 'aim' && human(R.who) && actor(p) === R.who;
let tapAt = -9, tapGap = 9, holder = 0, wrong = [], toldAt = -99;   // tapGap 바로 앞에 누른 것과의 사이 · holder 하나를 건네 쓸 때 지금 들고 있는 사람 · wrong 남의 차례에 누른 때들
function press(p, at) {   // 아무 버튼
  const now = realNow(); tapGap = now - tapAt; tapAt = now; if (!playing() || game.paused || !R) return; if (game.step === 'final') { if (clock - game.at > 1.8) showResult(); return; }
  if (R.ph === 'aim') { if (mineTurn(p)) { if (p !== R.who) typed[R.who] = 0; strike(R.who, at); } else notMine(); } else skip();
}
function notMine() {   // 제 차례가 아닌데 누름: 컴퓨터 차례면 서두르고, 짝의 차례면 자꾸 누를 때만 누구 차례인지 알려 줌
  if (!human(R.who)) { T.rush = 2.6; return; } if (T.t < 1.5) return; wrong = wrong.filter(t => clock - t < 10); wrong.push(clock); if (wrong.length < 2 || clock - toldAt < 12) return; wrong = []; toldAt = clock; const w = N.who(R.who); (COUCH ? COUCH.toast : HUD.toast)(`지금은 ${w} 차례예요 · ${{ joy: `${w}의 조이콘으로`, pad: `${w}의 패드로`, key: '아래 적힌 키로' }[PADS.holding(R.who)]} 쳐요`, 4500);
}
function skip() { if (R.ph === 'fly') { if (R.t > 0.8) R.fast = 3; } else if (R.ph === 'rest' ? R.t > 0.6 : R.ph === 'intro' ? R.t > 0.6 : R.ph === 'card' && R.t > 1) { R.go(); drain(); } }   // 기다리는 장면을 빨리 넘김
function readInputs() {
  const now = realNow(), any = l => l.some(c => keys.has(c)), tv = PADS.tv;
  for (const p of [0, 1]) { const h = hands[p]; let x = 0, y = 0; for (const m of two() && !tv ? [KB[p]] : p && !two() ? [] : KB) { if (any(m.left)) x--; if (any(m.right)) x++; if (any(m.up)) y++; if (any(m.down)) y--; } h.x = clamp(x, -1, 1); h.y = clamp(y, -1, 1); h.digital = true; }
  for (const gp of PADS.frame()) {
    const p = gp.player, on = gp.buttons.map(b => b.pressed), prev = padPrev[gp.index] || [], [ax, ay] = gp.axes, up = i => on[i] && !prev[i], ago = i => (gp.buttons[i] && gp.buttons[i].ago) || 0; padPrev[gp.index] = on; if (COUCH && COUCH.pad(gp)) continue;
    if (selectOpen()) { const s = padSel[gp.index] || {}, dir = { l: on[14] || ax < -0.6, r: on[15] || ax > 0.6 }, q = selActor(p); if (dir.l && !s.l) selMove(q, -1); if (dir.r && !s.r) selMove(q, 1); padSel[gp.index] = dir; if (up(0) || up(9) || up(5) || up(7)) selReady(q, true); if (up(1)) selBack(q); if (up(2) || up(3)) toggleHelp(q); continue; }
    if (up(9) && playing() && !game.paused) { if (R && (R.ph === 'intro' || R.ph === 'card')) skip(); else pause(); continue; } if ((up(0) || up(9)) && (menuOpen() || resultOpen() || game.paused)) { onConfirm(); continue; } if (!playing() || game.paused) continue;
    const h = hands[actor(p)], pad = on[14] ? -1 : on[15] ? 1 : 0, x = pad || (Math.abs(ax) > 0.15 ? ax : 0), y = on[12] ? 1 : on[13] ? -1 : Math.abs(ay) > 0.15 ? -ay : 0; if (Math.abs(x) > Math.abs(h.x)) { h.x = Math.abs(y) > Math.abs(x) * 1.3 && !pad ? 0 : x; h.digital = !!pad; } if (Math.abs(y) > Math.abs(h.y)) h.y = Math.abs(x) > Math.abs(y) * 1.1 ? 0 : y;   // 비스듬히 밀면 더 민 쪽만 (겨누다가 채가 바뀌지 않게)
    for (let i = 0; i < (gp.known === false ? 12 : 8); i++) if (up(i)) { press(p, now - ago(i)); break; }
  }
}

// ---------- 조이콘 (휘두르기는 moves.js가 알아들음) ----------
const B = JC.BTN, joys = p => JC.list.filter(j => j.ok && j.q && (j.player === p || (lent(p) && j.player === 1 - p)) && !JC.laid(j, PADS.usedAt(j.player))), held = l => { const h = l.filter(j => JC.inHand(j)); return h.length ? h : l; };   // held: 한 사람이 둘을 쓰면 손에 든 것만
const joyOf = p => held(joys(p)).sort((a, b) => (b.stir || 0) - (a.stir || 0))[0] || null;
function pollJoys(dt) {
  pollJoySelect(); const on = playing() && !game.paused && game.step === 'go' && !!R && R.who !== undefined && human(R.who), w = on ? R.who : -1, way = on ? (putting() ? 'putt' : 'full') : null;
  for (const jc of JC.list) {   // R · ZR(L · ZL)은 'buttons'로 안 오니까 여기서
    const grip = (jc.tap || 0) & (B.SHOULDER | B.TRIGGER); jc.tap = 0; JC.inHand(jc); jc.stir = (jc.stir || 0) + ((jc.w ? Math.min(6, Math.hypot(jc.w.x, jc.w.y, jc.w.z)) : 0) - (jc.stir || 0)) * (1 - Math.exp(-dt / 0.8)); if (grip && jc.ok) joyPress(jc); if (jc.wish && clock >= jc.wish) { jc.wish = 0; const g = jc.gf; if (playing() && R && R.ph !== 'aim' && !(jc.w && Math.hypot(jc.w.x, jc.w.y, jc.w.z) > 1.2) && !(g && g.way && (g.st === 'back' || g.st === 'down') && g.phi < -0.3)) press(jc.player, realNow()); }   // 장면 넘기기
    if (!jc.ok || !jc.q) continue; const mine = on && actor(jc.player) === w; M.watch(jc, mine && (R.ph === 'aim' || R.ph === 'fly' || R.ph === 'rest') ? (R.ph === 'aim' || !jc.gf || !jc.gf.way ? way : jc.gf.way) : null, w, T.no);
    if (mine && jc.stick) { const { x, y } = JC.stickAxes(jc), h = hands[w]; if (Math.abs(x) > Math.max(0.2, Math.abs(h.x))) { h.x = Math.abs(y) > Math.abs(x) * 1.3 ? 0 : x; h.digital = false; } if (Math.abs(y) > Math.max(0.2, Math.abs(h.y))) h.y = Math.abs(x) > Math.abs(y) * 1.1 ? 0 : y; }
  }
}
function joyPress(jc) {   // 겨누는 중의 버튼은 '진짜로 칠게요'라는 뜻이라 moves.js가 봄 (여기서는 장면 넘기기만)
  if (!playing() || game.paused || !R) return; if (R.ph === 'aim' && game.step === 'go') { if (mineTurn(jc.player)) { T.idle = 0; T.note = '그대로 누른 채 휘둘러요!'; T.noteAt = clock; } else notMine(); return; } jc.wish = clock + 0.28;   // 휘두르려고 누른 것이면 장면을 안 넘기게 (그 휘두르기가 다음 차례에 들어가지 않게) 잠깐 봄
}
M.tell = (jc, o) => {
  if (!live() || !mineTurn(jc.player) || T.st !== 'aim' || T.t < 0.6) return; const p = R.who; if (jc.player !== p) typed[p] = 0; T.idle = 0; if (o.big) { if (o.hit || settings.help[p]) { T.note = '퍼팅은 살짝만! 조금 뺐다가 밀어요'; T.noteAt = clock; } return; } const pow = R.near(o.pow); if (!o.hit && !settings.help[p]) { T.ghost = pow; T.ghostAt = clock; T.note = `연습 ${Math.round(pow * 100)}% · 진짜로 칠 땐 버튼을 누른 채!`; T.noteAt = clock; sfx('gfWhoosh', clamp(pow, 0.15, 1)); JC.rumble(jc.player, 0.15, 40); return; }
  Object.assign(T, { by: 'joy', pow, err: o.err, putt: putting() }); if (R.hit(pow, o.err)) { T.st = 'done'; T.t = 0; drain(); }
};
JC.on('sample', (jc, s, mag, t) => M.sample(jc, s, mag, t));
JC.on('buttons', (p, m, jc) => {
  if (selectOpen()) { const q = selActor(p); if (m & B.MINUS || (jc && JC.faceOf(jc, m).back)) selBack(q); else if (JC.isPrev(m)) selMove(q, -1); else if (JC.isNext(m)) selMove(q, 1); else selReady(q, true); return; }
  if (playing() && !game.paused) { if (m & (B.PLUS | B.MINUS)) { if (R && (R.ph === 'intro' || R.ph === 'card')) skip(); else pause(); return; } if (jc) joyPress(jc); else press(p, realNow()); return; } onConfirm();
});
JC.on('change', () => renderSlots());
function assignJoyCons() { JC.single = !two(); JC.sensitivity = settings.sensitivity; JC.assign(); }
const jcSel = new Map();   // 친구 고르기: 조이콘 스틱 좌우로 고르고, 위아래로 밀면 아이 도움
function pollJoySelect() {
  if (!selectOpen()) { jcSel.clear(); return; } for (const jc of JC.list) { if (!jc.ok || !jc.stick) continue; const { x, y } = JC.stickAxes(jc), sx = x > 0.6 ? 1 : x < -0.6 ? -1 : 0, sy = Math.abs(y) > 0.7 && Math.abs(x) < 0.4, was = jcSel.get(jc) || { sx, sy: true }, q = selActor(jc.player); if (sx && sx !== was.sx) selMove(q, sx); if (sy && !was.sy) toggleHelp(q); jcSel.set(jc, { sx, sy: sy || (!!was.sy && Math.abs(y) > 0.4) }); }
}

const SELKEYS = { KeyA: [0, -1], KeyD: [0, 1], KeyW: [0, 0], Space: [0, 0], ArrowLeft: [1, -1], ArrowRight: [1, 1], ArrowUp: [1, 0], Slash: [1, 0], KeyJ: [1, -1], KeyL: [1, 1], KeyI: [1, 0] }, HELPKEYS = { KeyE: 0, KeyO: 1 };
window.addEventListener('keydown', e => {
  sfxInit(); keys.add(e.code); if (e.repeat) { if (playing() && GAME_KEYS.has(e.code)) e.preventDefault(); return; } const mine = KEYOF[e.code]; if (mine && !PADS.tv) { PADS.keyed(two() ? mine[0] : 0); if (two() && (playing() ? mine[1] === 'go' || (R && R.ph === 'aim' && R.who === mine[0]) : selectOpen())) typed[mine[0]] = Math.max(0.001, clock); }   // 남의 차례에 화살표를 스친 것은 안 셈
  if (e.code === 'KeyF') { toggleFull(); return; } const enter = e.code === 'Enter' || e.code === 'NumpadEnter', stamp = () => (PADS.tv && e.isTrusted === false ? realNow() - (PADS.live().length ? 0.22 : 0.09) : e.timeStamp > 0 ? Math.min(realNow(), Math.max(realNow() - 0.2, e.timeStamp / 1000)) : realNow());   // TV 리모컨은 couch.js가 패드와 겹쳤는지 보느라 늦게 넘겨줌
  if (selectOpen()) {
    if (e.code === 'Escape') { toMenu(); return; } if (enter) { e.preventDefault(); if (PADS.tv) selReady(selNext(), true); else { selReady(0, true); selReady(1, true); } return; } if (e.code in HELPKEYS) { toggleHelp(two() ? HELPKEYS[e.code] : 0); return; }
    const m = SELKEYS[e.code]; if (m) { e.preventDefault(); const p = !two() ? 0 : PADS.tv ? selNext() : m[0]; if (m[1]) selMove(p, m[1]); else if (!PADS.tv) selReady(p, !sel[p].ready); } return;
  }
  if (e.code === 'Escape') { if (game.paused) resume(); else if (resultOpen()) { if (!resultWait()) toMenu(); } else if (!game.demo) pause(); return; }
  if (enter) { e.preventDefault(); if (playing() && !game.paused && R) press(R.ph === 'aim' ? R.who : 0, stamp()); else onConfirm(); return; } if (!playing()) return; if (GAME_KEYS.has(e.code) || e.ctrlKey) e.preventDefault();   // 치는 중엔 화면 스크롤·브라우저 단축키가 안 끼어들게
  if (mine && mine[1] === 'go' && !game.paused) { if (two() && R && R.ph === 'aim' && human(R.who) && mine[0] !== R.who) notMine(); else press(two() ? mine[0] : 0, stamp()); }   // 키보드는 저마다 자기 키로
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// ============================================================
// 메뉴 · 친구 고르기 · 일시정지 · 결과
// ============================================================
const hideOverlays = (...ids) => { for (const id of ids) $(id).classList.add('hidden'); }, openOf = id => !$(id).classList.contains('hidden'), menuOpen = () => openOf('menu'), resultOpen = () => openOf('result'), selectOpen = () => openOf('select');
const sel = [{ ready: false, at: -9 }, { ready: false, at: -9 }], selCPU = i => !two() && i === 1; let selStartAt = 0;
const selNext = () => (sel[0].ready && !sel[1].ready ? 1 : 0), selActor = p => (two() && sel[p].ready && !sel[1 - p].ready && !own(1 - p) ? 1 - p : p);   // selActor: 컨트롤러가 하나면 자기 것을 고른 뒤 짝의 카드로 넘어감
function openSelect() {
  setDemoPaused(false); sfxInit(); saveSettings(); Object.assign(game, { demo: false, paused: false, state: 'select', told: false }); typed[0] = typed[1] = 0; selStartAt = 0; later = []; hideOverlays('menu', 'result', 'pause'); $('select').classList.remove('hidden'); HUD.show(false); assignJoyCons(); for (const i of [0, 1]) Object.assign(sel[i], { ready: selCPU(i), at: SC ? SC.t : 0 }); renderSelect();
}
function selBack(i) { if (game.state !== 'select') return; if (sel[i].ready && !selCPU(i)) selReady(i, false); else if (!sel[1 - i].ready || selCPU(1 - i)) toMenu(); else if (!own(i)) selReady(1 - i, false); }
function selMove(i, d, force) { if (game.state !== 'select' || selCPU(i) || (sel[i].ready && !force)) return; settings.kids[i] = mod(settings.kids[i] + d, KIDS.length); sel[i].ready = false; sel[i].at = SC ? SC.t : 0; selStartAt = 0; saveSettings(); sfx('tick'); renderSelect(); }
function selReady(i, on) { if (game.state !== 'select' || selCPU(i) || sel[i].ready === on) return; sel[i].ready = on; if (on) sfx('ready'); else selStartAt = 0; if (sel[0].ready && sel[1].ready && !selStartAt) selStartAt = clock + 1.1; renderSelect(); }
function toggleHelp(i) { if ((game.state !== 'select' && !game.paused) || selCPU(i)) return; settings.help[i] = !settings.help[i]; if (settings.help[i] && game.paused) aidUsed[i] = true; if (R && game.paused && R.seats[i] && human(i)) { R.seats[i].help = settings.help[i]; if (R.ph === 'aim' && R.who === i) { R.ready(); T.st = 'aim'; } } saveSettings(); sfx('tick'); renderHelp(); }
function renderHelp() { for (const i of [0, 1]) for (const id of ['selu', 'pauh']) { const b = $(id + i), on = settings.help[i]; b.textContent = `${id === 'pauh' ? `${N.who(i)} ` : ''}아이 도움 ${on ? '켬' : '끔'}`; if (id === 'selu') b.dataset.key = PADS.helpKey(i, 'EO'[i]); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); b.classList.toggle('hidden', selCPU(i)); } }
function selHint(i) {
  if (two() && !own(i) && handy(1 - i)) return sel[i].ready ? '같은 컨트롤러를 건네 가며 쳐요' : sel[1 - i].ready ? '건네받은 컨트롤러로 골라요' : `${N.who(1 - i)} 다음에 같은 컨트롤러로 골라요`; const { hold, pad } = PADS.grip(i); if (sel[i].ready) return hold === 'joy' ? '채를 쥐듯 편하게 잡아요. 스트랩도 꼭!' : '차례가 오면 무엇을 누르는지 알려 줘요'; if (hold === 'joy') return '스틱으로 고르기 · 위 버튼 준비 · 아래 버튼 뒤로'; if (pad) return PADS.padHint(pad); return PADS.tv ? '리모컨 ← → 고르기 · 확인 준비' : i === 0 ? '키보드 A·D로 고르고 W 준비' : '키보드 ←·→로 고르고 ↑ 준비';
}
function renderSelect() {
  $('selc1').classList.toggle('hidden', !two()); for (const i of [0, 1]) {
    const n = settings.kids[i], K = KIDS[n]; $('seln' + i).textContent = nameOf(n, i); $('selk' + i).textContent = K.kind; $('seld' + i).textContent = SAYS[n]; $('sels' + i).textContent = sel[i].ready ? '준비 완료!' : `${n + 1} / ${KIDS.length}`; $('selc' + i).classList.toggle('rd', sel[i].ready); $('selr' + i).textContent = sel[i].ready ? '준비 취소' : '준비';
    $('selp' + i).innerHTML = KIDS.map((k, q) => `<i class="${q === n ? 'on' : ''}" style="--a:${k.fur[i][0]};--b:${k.fur[i][1]}">${k.kind}</i>`).join(''); $('selh' + i).textContent = selHint(i);
  }
  renderHelp(); $('selMsg').textContent = selStartAt ? '출발!' : two() ? '둘 다 준비되면 출발!' : '준비되면 출발!';
}
let hintT = 0;
function updateSelectHints() { if (!selectOpen() || realNow() - hintT < 0.2) return; hintT = realNow(); for (const i of [0, 1]) { const el = $('selh' + i), txt = selHint(i), b = $('selu' + i), key = PADS.helpKey(i, 'EO'[i]); if (el.textContent !== txt) el.textContent = txt; if (b.dataset.key !== key) b.dataset.key = key; } }

const aidUsed = [false, false];   // 이번 판에 아이 도움을 쓴 사람 (기록에는 안 셈)
function startGame() {
  setDemoPaused(false); sfxInit(); saveSettings(); Object.assign(game, { demo: false, paused: false, state: 'play', step: 'go', told: false, miss: [0, 0] }); selStartAt = 0; later = []; hideOverlays('menu', 'result', 'pause', 'select'); assignJoyCons(); for (const i of [0, 1]) aidUsed[i] = settings.help[i]; done = null; fresh.length = 0; shot = null; T.turns = [0, 0]; T.st = 'off'; T.p = -1; bestBy = -1; holder = handy(0) || !handy(1) ? 0 : 1; wrong = [];
  cast = [settings.kids[0], two() ? settings.kids[1] : pickKid(settings.kids[0])]; const near = settings.play === 'near', seats = [{ cpu: -1, help: settings.help[0] }]; if (two()) seats.push({ cpu: -1, help: settings.help[1] }); else if (!lone()) seats.push({ cpu: settings.level }); stat = seats.map(() => ({ long: 0, near: 99, birdie: 0 }));
  R = new Round({ holes: PLAYS[settings.play].list, seats, kind: near ? 'near' : coop() ? 'pair' : 'stroke', shots: 3 }); if (SC && SC.ready) SC.cast(cast); HUD.start({ kind: R.kind, sides: seats.map((s, p) => ({ tag: tagOf(p), name: nameOf(cast[p], p) })) }); HUD.show(true); drain();
}
const again = () => { if (TOUR) TOUR.next(); else startGame(); };   // 결과 화면 첫 단추 · Enter: 한 판 더 / 놀자컵의 다음 종목
function toMenu() { if (TOUR) { TOUR.leave(); return; } setDemoPaused(false); Object.assign(game, { demo: true, paused: false, state: 'play', step: 'go' }); selStartAt = 0; hideOverlays('pause', 'result', 'select'); $('menu').classList.remove('hidden'); HUD.show(false); makeDemo(); syncMenu(); }
function pause(why) {   // why 'lost': 컨트롤러가 끊겨서 멈춤
  if (game.paused || !playing()) return; pausedAt = realNow(); pauseHold = why === 'lost' ? 2 : 1; game.paused = true; $('pause').classList.remove('hidden'); renderPauseKeys(); $('pauseInfo').textContent = gfxInfoText(); renderHelp();
}
function resume() { if (!game.paused) return; game.paused = false; $('pause').classList.add('hidden'); keys.clear(); if (T.st === 'up' || T.st === 'down' || T.st === 'swing') { T.st = 'aim'; phi[R.who] = 0; } T.t = T.st === 'aim' ? 0 : T.t; }   // 막대가 오르던 중이었으면 겨누기부터 다시
const resultWait = () => realNow() - (game.resultReal || 0) <= 1.5, pauseWait = () => game.paused && realNow() - pausedAt < pauseHold;   // 뜬 직후엔 연타하던 버튼을 안 받음
function onConfirm() { if (resultOpen()) { if (!resultWait()) again(); return; } if (game.paused) { resume(); return; } if (menuOpen()) { openSelect(); return; } if (playing() && R) press(R.who === undefined ? 0 : R.who, realNow()); }

// ---------- 버튼 이름 (쥔 것에 맞게) ----------
const gripOf = p => PADS.grip(two() && !own(p) && handy(1 - p) ? 1 - p : p);   // 컨트롤러를 건네받아 치는 사람은 짝의 것
function rows(p) {
  const { kind, btn } = gripOf(p), help = helped(p), putt = !!R && R.ph === 'aim' && R.who === p && putting(), green = putt && R.cur.lie === GREEN, n = help || putt ? '두 번' : '세 번'; if (kind === 'joy') return [['조이콘', putt ? '살짝 뺐다가 밀기' : '뒤로 뺐다가 휘두르기'], ...(help ? [] : [['버튼', '누른 채 휘두르면 진짜로 쳐요']]), ['스틱', green ? '← → 겨누기' : '← → 겨누기 · ↑ ↓ 골프채']];   // green 그린에서는 퍼터뿐
  if (kind === 'key') { const b = two() && p === 0; return [[b ? 'A · D' : '← · →', '겨누기'], ...(green ? [] : [[b ? 'W · S' : '↑ · ↓', '골프채']]), [b ? 'Space' : two() ? '/' : 'Space', `${n} 눌러 치기`]]; }
  return [[kind ? '스틱' : '← →', kind && !green ? '← → 겨누기 · ↑ ↓ 골프채' : kind ? '← → 겨누기' : '겨누기'], ...(kind || green ? [] : [['↑ ↓', '골프채']]), [kind === 'side' ? '오른쪽 버튼' : kind ? btn(0) : '확인', `${n} 눌러 치기`]];
}
function renderPauseKeys() { $('pauseKeys').innerHTML = [0, 1].map(p => (selCPU(p) || !R ? '' : PADS.keyLine(p, rows(p)))).join(''); }
let keysT = 0;   // 처음 몇 번, 그리고 오래 머뭇거리면 버튼을 알려 줌
function showKeys() { if (realNow() - keysT < 0.25) return; keysT = realNow(); const p = R.who, on = R.ph === 'aim' && human(p) && T.st === 'aim' && (T.turns[p] < 4 || T.idle > 6); HUD.keys(on ? rows(p) : null, p); }
function renderSlots() {
  const el = $('slots'); if (!el) return; el.innerHTML = [0, 1].map(pi => { const cpu = !two() && pi === 1; if (cpu && lone()) return ''; const inputs = cpu ? [`컴퓨터 · 실력 ${LEVEL[settings.level]}`] : PADS.withKeys([...JC.list.filter(j => j.player === pi).map(j => JC.stateText(j)), ...PADS.labels(pi)], pi === 0 ? '키보드 WASD · Space' : '키보드 방향키 · /'); return `<div class="slot"><span class="badge b${pi + 1}">${cpu ? 'CPU' : N.who(pi)}</span><div style="flex:1;min-width:0"><div style="font-size:15px">${inputs.join(' · ')}</div><div class="row" style="margin-top:6px;flex-wrap:nowrap"><div class="meter" style="flex:1"><i id="m${pi}"></i></div><span id="s${pi}" class="small" style="min-width:150px"></span></div></div></div>`; }).join('');
}
function updateSlotMeters() {
  if (!menuOpen()) return; if (realNow() - gfx.infoT > 0.25) { gfx.infoT = realNow(); const t = gfxInfoText(), el = $('gfxInfo'); if (el.textContent !== t) el.textContent = t; }
  for (const pi of [0, 1]) { const m = $('m' + pi), s = $('s' + pi); if (!m || !s) continue; const jc = JC.list.filter(j => j.ok && j.player === pi)[0], v = jc ? clamp((jc.gyro || 0) / 900, 0, 1) : 0, w = Math.round(v * 100) + '%'; if (m.style.width !== w) m.style.width = w; const txt = jc ? (v > 0.2 ? '좋은 스윙이에요!' : '골프채처럼 휘둘러 보세요') : PADS.mine(pi) ? PADS.pressText(pi) || '버튼을 눌러 보세요' : ''; if (s.textContent !== txt) s.textContent = txt; }
}
function showWarn(t) { const w = $('hidWarn'); w.textContent = t; w.classList.toggle('hidden', !t); }

// ---------- 기록 (이 브라우저에): 코스마다 가장 적은 타수 · 둘이 한 팀 · 가장 멀리 · 이긴 컴퓨터. 아이 도움을 쓴 사람은 빼고 ----------
let REC = STORE.get('golf.records', {}); if (!REC || typeof REC !== 'object' || Array.isArray(REC)) REC = {};
const fresh = [], num = v => (Number.isFinite(v) && v >= 0 ? v : null), best = (id, team) => { const o = REC[team ? 'team' : 'best']; return o && typeof o === 'object' ? num(o[id]) : null; }, beaten = lv => Array.isArray(REC.beat) && !!REC.beat[lv], showBest = (id, v) => (id === 'near' ? `${v.toFixed(2)}m` : `${v}타 (${signed(v - parOf(id))})`), keep = (box, id, v) => { REC[box] = Object.assign({}, REC[box], { [id]: v }); STORE.set('golf.records', REC); };
let done = null;
const tally = () => {   // 한 판에 한 번만
  if (done) return done; const id = settings.play, near = id === 'near', w = R.win, team = coop(), clean = p => human(p) && !aidUsed[p];
  if (team) { if (clean(0) && clean(1)) { const v = near ? Math.round((R.total(0) + R.total(1)) * 100) / 100 : R.total(0), o = best(id, true); if (o === null || v < o - 1e-6) { keep('team', id, v); fresh.push(`한 팀 ${PLAYS[id].name} ${showBest(id, v)}`); } } }
  else { let top = -1, v = best(id); for (const p of [0, 1]) { if (!clean(p) || !R.card[p]) continue; const n = near ? Math.round(R.total(p) * 100) / 100 : R.total(p); if (v === null || n < v - 1e-6) { v = n; top = p; } } if (top >= 0) { keep('best', id, v); fresh.push(`${two() ? N.who(top) + ' ' : ''}${PLAYS[id].name} ${showBest(id, v)}`); } }
  let far = num(REC.long) || 0, by = -1; for (const p of [0, 1]) if (clean(p) && stat[p] && stat[p].long > far + 0.5) { far = stat[p].long; by = p; } if (by >= 0) { REC.long = Math.round(far); STORE.set('golf.records', REC); fresh.push(`${two() ? N.who(by) + ' ' : ''}가장 멀리 ${Math.round(far)}m`); }
  if (!two() && !lone() && w === 0 && !aidUsed[0] && !beaten(settings.level)) { const b = [0, 1, 2].map(beaten); b[settings.level] = true; REC.beat = b; STORE.set('golf.records', REC); fresh.push(`컴퓨터 ‘${LEVEL[settings.level]}’을 처음 이겼어요`); }
  return (done = { versus: two() && !team ? N.versus('golf', w) : '' });
};
function showResult() {
  if (game.state === 'result') return; const w = R.win, near = R.kind === 'near', { versus } = tally(), c = cardView(true), solo = R.seats.length < 2, team = coop(), d = near ? 0 : R.total(0) - R.parSoFar(); game.state = 'result'; game.resultReal = realNow(); HUD.hush();
  $('resEyebrow').textContent = team ? 'WHAT A TEAM!' : 'WELL PLAYED!'; $('resTitle').textContent = team ? (near ? `둘이 합쳐 ${(R.total(0) + R.total(1)).toFixed(2)}m!` : `둘이 함께 ${R.total(0)}타!`) : solo ? (near ? `모두 합쳐 ${R.total(0).toFixed(2)}m!` : `${R.total(0)}타 (${signed(d)})`) : w < 0 ? '사이좋게 비겼어요!' : two() ? `${who(w)} 승리!` : w === 0 ? '이겼어요!' : '아쉽게 졌어요';
  $('resBody').innerHTML = `<table class="golf-score n${c.cols.length}"><thead><tr><th></th>${c.cols.map(q => `<th>${q.s}</th>`).join('')}<th>합계</th></tr></thead><tbody>${c.rows.map(r => `<tr class="${r.cls}"><th>${r.tag ? `<em>${r.tag}</em> ` : ''}${r.name}</th>${r.cells.map(q => `<td><b class="${q.c || ''}">${q.v}</b></td>`).join('')}<td class="sum">${r.sum}</td></tr>`).join('')}</tbody></table>${versus}`;
  const id = settings.play, old = best(id, team), line = fresh.length ? `★ 새 기록! ${fresh.slice(-3).join(' · ')}` : old !== null ? `${team ? '한 팀 ' : ''}최고 기록 ${showBest(id, old)}` : ''; $('resRecord').textContent = line; $('resRecord').classList.toggle('hidden', !line); $('resRecord').classList.toggle('new', fresh.length > 0);
  $('resHint').textContent = `${PADS.goText()} = 한 판 더`; $('result').classList.remove('hidden'); if (TOUR) TOUR.dress(PADS.goText()); HUD.show(false); measureAside(); if (fresh.length) sfx('jingle', true); if (N.stickers) N.stickers.look(true);
}
function syncMenu() {
  const on = (id, f) => document.querySelectorAll(`#${id} button`).forEach(b => b.classList.toggle('on', f(b))), put = (id, v) => { const el = $(id); if (el && el.textContent !== v) el.textContent = v; };
  on('modeRow', b => b.dataset.mode === settings.mode); on('lvRow', b => +b.dataset.lv === settings.level); on('playRow', b => b.dataset.play === settings.play); on('qRow', b => b.dataset.q === settings.quality); document.querySelectorAll('#lvRow button').forEach(b => { const w = +b.dataset.lv >= 0 && beaten(+b.dataset.lv); b.dataset.won = w ? '1' : ''; b.title = w ? '이긴 적이 있어요' : ''; }); $('lvRow').classList.toggle('hidden', two());
  const p = settings.play, v = best(p, coop()); put('playHint', `${PLAYS[p].say}${p === 'near' ? '' : ` · 파 ${parOf(p)}`}${v !== null ? ` (최고 ${showBest(p, v)})` : ''}`); put('groundFact', num(REC.long) ? `가장 멀리 ${REC.long}m` : '새벽부터 별밤까지 · 파 34'); $('sens').value = settings.sensitivity; put('sensV', settings.sensitivity.toFixed(2)); $('lat').value = settings.latencyMs; put('latV', settings.latencyMs + 'ms');
  for (const [id, k] of VOL) { $(id).value = Math.round(A.vol[k] * 100); $(id + 'V').textContent = Math.round(A.vol[k] * 100) + '%'; } $('gfxInfo').textContent = gfxInfoText(); renderSlots();
}

// ============================================================
// 그래픽 단계 · 화면 크기 · 그리기
// ============================================================
const Q = { high: { label: '높음', maxW: 1920, aa: true }, mid: { label: '보통', maxW: 1600, aa: true }, low: { label: '낮음', maxW: 1280, lite: true }, lowest: { label: '최저', maxW: 960, lite: true } };   // lite 풀과 나무와 구름을 성기게
const gfx = { level: 'mid', autoLevel: PADS.tv ? 'low' : 'high', locked: false, pending: null, prevFps: 0, acc: 0, frames: 0, dispAcc: 0, dispFrames: 0, dispFps: 0, ignoreUntil: 0, note: '', infoT: 0, stall: 0 };
const GL = { ok: typeof THREE !== 'undefined' && !!SC, r: null, aa: null, lost: false, w: 1, h: 1, pr: 1 }, levelFor = q => (q === 'auto' ? gfx.autoLevel : Q[q] ? q : 'lowest'), NO3D = '3D를 켤 수 없어요 (크롬 설정 > 시스템 > 그래픽 가속 사용 켜기)';
function initRenderer(aa) {
  const canvas = document.createElement('canvas'); canvas.id = 'gl'; canvas.setAttribute('aria-label', '하늘섬 골프 화면'); let r;
  try { r = new THREE.WebGLRenderer({ canvas, antialias: aa, powerPreference: 'high-performance', stencil: true }); } catch (e) { console.warn('WebGL을 만들 수 없음', e); return false; }   // stencil: 그림자가 겹쳐도 두 번 어두워지지 않게
  if (GL.r) { try { GL.r.dispose(); GL.r.forceContextLoss(); } catch (e) { /* 무시 */ } } const prev = $('gl'); if (prev) prev.replaceWith(canvas); else $('golfStage').prepend(canvas); r.setClearColor(0xbfe3f7, 1); GL.r = SC.renderer = r; GL.aa = aa; GL.lost = false;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (GL.r === r) GL.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { if (GL.r === r) GL.lost = false; }); return true;
}
function resize(force) {
  const lv = Q[gfx.level] || Q.mid, stage = $('golfStage'), w = Math.max(1, (stage && stage.clientWidth) || window.innerWidth), h = Math.max(1, (stage && stage.clientHeight) || window.innerHeight), grown = stage && stage.getBoundingClientRect && stage.clientWidth && N.screen ? N.screen.rect(stage).width / stage.clientWidth : 1, dpr = (window.devicePixelRatio || 1) * clamp(grown || 1, 1, 2), pr = Math.max(0.25, Math.min(dpr, lv.maxW / w));
  HUD.resize(); measureAside(); if (force !== true && GL.w === w && GL.h === h && GL.pr === pr) return; GL.w = w; GL.h = h; GL.pr = pr; if (GL.r) { GL.r.setPixelRatio(pr); GL.r.setSize(w, h, false); }
}
function applyQuality(level) {
  if (!GL.ok) { gfx.note = NO3D; resize(); return; } const q = Q[level];
  if ((!GL.r || GL.aa !== !!q.aa) && !initRenderer(!!q.aa)) { GL.ok = false; gfx.note = NO3D; showWarn('이 컴퓨터에서 3D 그래픽을 켤 수 없어서 골프를 할 수 없어요. 크롬 설정 > 시스템 > "그래픽 가속 사용"을 켜 주세요.'); return; }
  SC.init(!!q.lite); gfx.level = level; gfx.ignoreUntil = realNow() + 2.5; gfx.acc = gfx.frames = 0; resize(true); if (R && !game.demo && SC.map()) HUD.hole(R, SC.map());
}
function gfxInfoText() { const lv = Q[gfx.level] || Q.mid; let s = `지금 ${lv.label}${settings.quality === 'auto' ? ' (자동)' : ''} · ${Math.round(GL.w * GL.pr)}×${Math.round(GL.h * GL.pr)} · ${Math.round(gfx.dispFps || 0)}fps`; if (gfx.note) s += ` — ${gfx.note}`; return s; }
// 자동: 치는 중 2.5초마다 재서 47 미만이면 한 단계씩 낮춤 (낮춰도 그대로면 그래픽 탓이 아니라서 되돌림)
const AUTO_ORDER = ['high', 'mid', 'low', 'lowest'];
function trackPerf(dt) {
  if (!(dt > 0 && dt < 1)) return; gfx.stall = dt >= 0.25 ? gfx.stall + 1 : 0; if (gfx.stall && gfx.stall < 4) return;
  gfx.dispAcc += dt; gfx.dispFrames++; if (gfx.dispAcc >= 0.5) { gfx.dispFps = gfx.dispFrames / gfx.dispAcc; gfx.dispAcc = gfx.dispFrames = 0; }
  if (settings.quality !== 'auto' || gfx.locked || !live() || realNow() < gfx.ignoreUntil || document.hidden) { gfx.acc = gfx.frames = 0; return; }
  gfx.acc += dt; gfx.frames++; if (gfx.acc < 2.5) return; const fps = gfx.frames / gfx.acc; gfx.acc = gfx.frames = 0; autoStep(fps);
}
function autoStep(fps) {
  if (gfx.pending) { const from = gfx.pending; gfx.pending = null; if (fps < gfx.prevFps * 1.12) { gfx.locked = true; gfx.autoLevel = from; applyQuality(from); gfx.note = '그래픽을 낮춰도 그대로라 원래대로 둠' + (PADS.tv ? '' : ' (TV 출력이 30Hz면 1920×1080 60Hz로)'); HUD.toast(PADS.tv ? '그래픽을 낮춰도 그대로라 원래대로 뒀어요' : '그래픽 문제는 아니라서 원래대로 — 화면 주사율을 확인해 보세요'); return; } }
  const i = AUTO_ORDER.indexOf(gfx.level); if (fps < 47 && i >= 0 && i < AUTO_ORDER.length - 1) { gfx.pending = gfx.level; gfx.prevFps = fps; gfx.autoLevel = AUTO_ORDER[i + 1]; applyQuality(gfx.autoLevel); HUD.toast(`느려서 그래픽을 '${Q[gfx.autoLevel].label}'(으)로 낮췄어요`); }
}
let aside = 0; function measureAside() {   // 결과 판이 가리지 않는 왼쪽 빈자리 한가운데로 장면을 옮길 만큼
  const el = $('result').querySelector && $('result').querySelector('.panel'), st = $('golfStage'); if (!el || !el.getBoundingClientRect || !N.screen || !resultOpen()) return; const a = N.screen.rect(el), b = N.screen.rect(st), left = (a.left - b.left) / Math.max(1, b.width); aside = left > 0.24 ? clamp(0.5 - left / 2, 0, 0.38) : 0;
}
const V = { mode: 'demo', phi, twist, lefty: [1, 1], guide: false, human: true, picks: settings.kids, pickAt: [-9, -9], ok: [false, false], two: true, win: -1, up: 0, panel: 0 };   // 장면에 알려 주는 것 (scene.js의 V)
function sceneView() {
  V.mode = game.demo ? 'demo' : game.state === 'select' ? 'select' : game.state === 'result' ? 'result' : 'play'; V.two = two(); V.picks = settings.kids; V.win = R && R.win !== undefined ? R.win : -1; V.panel = game.state === 'result' ? aside : 0; V.up = game.demo ? 0 : game.state === 'select' ? 0.1 : game.state !== 'play' || !R ? 0 : R.ph === 'card' ? 0.17 : R.ph === 'aim' ? (putting() ? clamp(0.02 + (R.dist(R.cur) - 3) * 0.014, 0.02, 0.11) : 0.075) : 0; for (const i of [0, 1]) { V.pickAt[i] = sel[i].at; V.ok[i] = sel[i].ready; }
  if (!R || R.who === undefined) return; const p = R.who; V.guide = !game.demo && R.ph === 'aim' && human(p); if (R.ph === 'aim' && T.t < 0.1) { const j = human(p) ? joyOf(p) : null; V.lefty[p] = j ? M.hand(j, p) || 1 : KIDS[cast[p]].hand || 1; }   // 조이콘은 휘두르는 손 그대로, 그 밖엔 친구가 쓰는 손
}
function renderFrame(dt) { if (!GL.r || GL.lost || !SC.ready) return; const d = game.paused || demoHeld ? 0 : dt; sceneView(); SC.step(d, game.state === 'select' ? null : R, V); SC.render(GL.w, GL.h); }
const gauge = { show: false, pow: 0, now: null, mark: null, reach: 0, zone: false, ghost: null, tip: '', cls: '' }, club = { no: 0, reach: '', lie: '', bad: false, can: false }, hudView = { tag: p => (SC && SC.ready ? SC.tag(p) : null), flag: null, gauge, club: null, quiet: false };
function gaugeView() {
  const p = R.who, me = human(p), aim = R.ph === 'aim', st = T.st, putt = aim ? putting() : T.putt, joy = me && (T.by === 'joy' || (st === 'aim' && gripOf(p).kind === 'joy')), F = fallOf(T.pow); gauge.show = aim || (R.ph === 'fly' && R.t < 1.1); gauge.mark = R.mark; gauge.reach = R.reach; gauge.cls = `s${p}${me ? '' : ' cpu'}${putt ? ' putt' : ''}`; gauge.zone = me && !joy && !quick(p); gauge.ghost = st === 'aim' && clock - T.ghostAt < 5 ? T.ghost : null;
  if (st === 'up') gauge.pow = gauge.now = Math.max(0, rise(T.t)); else if (st === 'down') { gauge.pow = T.pow; gauge.now = Math.max(-0.12, T.pow * (1 - T.t / F)); } else if (st === 'cpu') { const s = T.plan ? clamp((T.t - 1) / 0.8, 0, 1) : 0; gauge.pow = gauge.now = T.pow * s; if (!s) gauge.now = null; } else { gauge.pow = st === 'aim' ? 0 : T.pow; gauge.now = null; }
  const note = T.note && (clock - (T.noteAt || 0) < 4 || st !== 'aim') ? T.note : ''; gauge.tip = !aim ? '' : !me ? `${who(p)}가 겨누는 중…` : st === 'up' ? '깃발에 닿을 때 딱!' : st === 'down' ? '하얀 줄에서 한 번 더!' : st === 'swing' ? '' : note || (joy ? (helped(p) ? '뒤로 뺐다가 휘둘러요' : '버튼을 누른 채 휘둘러요') : '버튼을 누르면 시작!');
}
function hudFrame() {
  if (!playing() || !R) return; if (R.who !== undefined) { showKeys(); gaugeView(); const q = R.cur, putt = putting(); if (R.ph === 'aim') { club.no = R.clubNo; club.reach = putt ? `끝까지 ${HUD.metres(R.reach)}` : `최대 ${Math.round(R.reach)}m`; club.lie = LIE[q.lie]; club.bad = q.lie === SAND || q.lie === ROUGH; club.can = human(R.who) && T.st === 'aim' && q.lie !== GREEN; hudView.club = club; } else hudView.club = null; } else hudView.club = null;
  const H = R.H, z = SC && SC.ready && H ? H.h(H.pin[0], H.pin[1]) : 0; hudView.flag = SC && SC.ready ? SC.at(H.pin[0], H.pin[1], z + 2.75) : null; hudView.quiet = game.step === 'final' || R.ph === 'intro' || R.ph === 'card'; HUD.update(clock, R, hudView);
}

// ============================================================
// 시작
// ============================================================
if (N.screen) N.screen.keys = [...GAME_KEYS, 'Escape'];
const toggleFull = () => { if (N.screen) N.screen.full(); };
window.addEventListener('beforeunload', e => { if (playing() && R && game.step !== 'final' && !(TOUR && TOUR.gone)) { e.preventDefault(); e.returnValue = ''; } });
function bindMenu() {
  const each = (id, f) => document.querySelectorAll(`#${id} button`).forEach(b => { b.onclick = () => { f(b); syncMenu(); saveSettings(); }; });
  each('modeRow', b => { settings.mode = b.dataset.mode; assignJoyCons(); }); each('lvRow', b => { settings.level = +b.dataset.lv; }); each('playRow', b => { settings.play = b.dataset.play; });
  each('qRow', b => { settings.quality = b.dataset.q; gfx.locked = false; gfx.pending = null; gfx.note = ''; if (settings.quality === 'auto') gfx.autoLevel = PADS.tv ? 'low' : 'high'; applyQuality(levelFor(settings.quality)); });
  $('sens').oninput = e => { settings.sensitivity = +e.target.value; JC.sensitivity = settings.sensitivity; syncMenu(); saveSettings(); }; $('lat').oninput = e => { settings.latencyMs = +e.target.value; syncMenu(); saveSettings(); };
  for (const [id, k] of VOL) { $(id).oninput = e => { sfxInit(); A.setVolume(k, e.target.value / 100); $(id + 'V').textContent = e.target.value + '%'; }; $(id).onchange = () => { if (k === 'sfx') sfx('gfHit', 'wood', 0.8, true); else if (k === 'crowd') A.applause(0.35); }; }
  $('btnSwap').onclick = () => { JC.swapped = !JC.swapped; STORE.set('swapped', JC.swapped); assignJoyCons(); }; $('btnStart').onclick = openSelect; $('btnHome').onclick = () => { location.href = '../../index.html'; }; $('btnFull').onclick = toggleFull; $('btnResume').onclick = resume; $('btnQuit').onclick = toMenu; $('btnRestart').onclick = startGame; $('btnAgain').onclick = again; $('btnReselect').onclick = openSelect; $('btnMenu').onclick = toMenu; $('btnSelBack').onclick = toMenu;
  document.querySelectorAll('#select button[data-d]').forEach(b => { b.onclick = () => selMove(+b.dataset.p, +b.dataset.d, true); }); document.querySelectorAll('[data-help]').forEach(b => { b.onclick = () => toggleHelp(+b.dataset.p); }); for (const i of [0, 1]) $('selr' + i).onclick = () => selReady(i, !sel[i].ready); $('btnConnect').onclick = () => JC.connect(); $('golfStage').addEventListener('click', () => { if (playing() && !game.paused) onConfirm(); });   // 마우스로도 침
  document.addEventListener('click', e => { const a = document.activeElement; if (e.detail > 0 && a && a.matches && a.matches('button, summary, input[type=checkbox], input[type=range]')) a.blur(); });   // 마우스로 누른 단추에 초점이 남아 게임 키가 막히지 않게
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && !(COUCH && COUCH.byPad())) pause(); }); window.addEventListener('pointerdown', () => sfxInit()); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); }); window.addEventListener('resize', resize);
}
let lastTs = 0;
function frame(ts) {   // 화면이 바뀌는 때(ts)로 재야 움직임이 고름
  const dt = lastTs ? Math.max(0, (ts - lastTs) / 1000) : 0; lastTs = ts;
  try { update(dt); renderFrame(Math.min(dt, 0.1)); hudFrame(); updateSlotMeters(); updateSelectHints(); } catch (e) { console.error(e); }
  trackPerf(dt); requestAnimationFrame(frame);
}
bindMenu(); if (settings.quality !== 'auto' && !Q[settings.quality]) gfx.note = '테니스의 2D 설정이라 가장 가벼운 3D로 보여요';
if (!JC.supported) showWarn(PADS.noHidText()); else if (location.protocol === 'file:') showWarn('파일로 열면 조이콘 연결이 막혀요. 키보드 테스트는 OK — 조이콘은 인터넷 주소나 start-game.bat으로 열어주세요.');
assignJoyCons(); JC.start(); makeDemo(); syncMenu();
function build() { applyQuality(levelFor(settings.quality)); if (SC && SC.ready) makeDemo(); const load = $('stageLoading'); if (load) load.classList.remove('on'); syncMenu(); if (TOUR) { openSelect(); TOUR.hello(); } requestAnimationFrame(frame); }
if (HEADLESS) { applyQuality('mid'); if (TOUR) { openSelect(); TOUR.hello(); } requestAnimationFrame(frame); } else { const load = $('stageLoading'); if (load) load.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(build)); }   // '세우는 중'부터 보여 준 뒤에 (느린 TV는 1초쯤)

// 시험용
window.__GF = { game, settings, sel, keys, hands, gfx, GL, Q, V, T, SC, PLAYS, IDS, SAYS, LEVEL, UP, BEND, TMAX, NICE, rise, fallOf, phi, typed, update, render: renderFrame, hudFrame, startGame, toMenu, openSelect, pause, resume, selMove, selReady, selBack, toggleHelp, onConfirm, resultWait, pauseWait, setDemoPaused, showResult, readInputs, press, strike, skip, rows, joyOf, actor, own, handy, lent, renderPauseKeys, updateSelectHints, applyQuality, autoStep, levelFor, best, beaten, aidUsed, lag, syncMenu, makeDemo, cardView, gauge, club,
  get R() { return R; }, set R(v) { R = v; }, get cast() { return cast; }, get stat() { return stat; }, get REC() { return REC; }, get clock() { return clock; }, joycon: JC, setClock: f => { realNow = f; frameAt = f(); } };
})();
