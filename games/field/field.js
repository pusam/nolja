/* ============================================================
 * 동물 운동회 — 청군 대 백군, 여섯 종목으로 겨루는 운동회 (1~2인, 한 화면을 같이 봄)
 *  - 운동회 한 판: 종목 다섯(차례는 할 때마다 다름) 1점씩 + 이어달리기 2점 · 한 종목만 골라서 할 수도 있음. 혼자면 컴퓨터가 백군
 *  - 조이콘은 몸짓 그대로: 팔을 흔들면 달리고, 당기면 줄을 당기고, 던지면 콩주머니가 날아가고, 까딱하면 뛰고, 기울이면 숟가락이 기울어짐
 *  - 이 파일: 흐름(메뉴 → 친구 고르기 → 종목 소개 → 겨루기 → 폐회식 → 결과) · 입력(조이콘 · 패드 · 키보드) · 글씨와 소리 · 기록 · 그림 단계 조절
 *    규칙 rules.js · 조이콘 몸짓 moves.js · 운동장 ground.js · 소품 props.js · 장면 scene.js · 화면 글자 hud.js · 소리와 노래 sound.js · 로비 field-ui.js · 동물 친구 games/baseball/cast.js · kids.js
 *  - 공용 모듈: shared/store.js · audio.js · joycon.js · pads.js · couch.js · 그림 도구 games/neon/gfx.js
 * ============================================================ */
(() => {
'use strict';
const N = window.Nolja, FD = window.FD, BB = window.BB, JC = N.joycon, PADS = N.pads, COUCH = N.couch, A = N.audio, STORE = N.store;
const { KIDS, nameOf } = BB, { Day, PLAYS, DASH, SPOON, clamp } = FD, HUD = FD.hud, M = FD.moves, HEADLESS = !!window.__FD_HEADLESS, SC = HEADLESS ? null : FD.scene || null;   // HEADLESS: 시험용 (그림 없이)
const $ = id => document.getElementById(id), mod = (a, n) => ((a % n) + n) % n, TEAM = ['청군', '백군'], LEVEL = ['쉬움', '보통', '어려움'], sec = v => v.toFixed(1) + '초';

// ---------- 종목 ----------
//  how 몸짓 그림 · rule 한 줄 설명 · go 버튼 하나가 하는 일
const INFO = {
  dash: { name: '장애물 달리기', how: 'run', rule: '80미터를 달려요. 허들이 다가오면 폴짝 뛰어넘어요!', go: '뛰어넘기' },
  tug: { name: '줄다리기', how: 'pull', rule: '“영~차!” 북소리에 딱 맞춰 당기면 줄이 쭉 끌려와요.', go: '박자에 맞춰 당기기' },
  gourd: { name: '박 터뜨리기', how: 'throw', rule: '박이 끝에서 돌아설 때 콩주머니를 휙! 한가운데에 딱!', go: '던지기' },
  rope: { name: '긴 줄넘기', how: 'flick', rule: '줄이 발밑에 올 때 폴짝! 점점 빨라져요.', go: '폴짝' },
  spoon: { name: '숟가락 달리기', how: 'tilt', rule: '공을 떨어뜨리지 않게 살살. 서두르면 더 흔들려요!', go: '꾹 누르면 빨리' },
  relay: { name: '이어달리기', how: 'run', rule: '넷이서 한 바퀴! 고리가 딱 겹칠 때 바통을 건네요.', go: '바통 건네기' },
}, IDS = Object.keys(INFO);
const SAYS = ['귀를 뒤로 젖히고 달려요. 뛰어넘기는 자신 있대요.', '꼬리로 중심을 잡아서 숟가락 위 공도 살살.', '줄다리기 줄을 잡으면 땅이 쿵 울려요.', '살금살금 다가가서 박 한가운데를 톡.', '큰 눈으로 줄이 오는 때를 꼭 봐요.', '뒤뚱뒤뚱해도 바통은 절대 안 놓쳐요.', '운동회 전날엔 설레서 한숨도 못 잤대요.', '출발 소리만 나면 벌써 저만치 가 있어요.'];   // 친구마다 한마디 (KIDS 차례대로)

// ---------- 설정 ----------
const P0 = N.prefs(), settings = {
  mode: STORE.get('field.mode', '2p'),              // '2p' 둘이 · '1p' 혼자
  play: STORE.get('field.play', 'day'),             // 'day' 운동회 한 판 · 아니면 종목 이름 하나
  level: STORE.get('field.level', 1),               // 컴퓨터 실력: 0 쉬움 · 1 보통 · 2 어려움
  kids: STORE.get('field.kids', [0, 1]),            // P1·P2가 고른 친구
  help: STORE.get('field.help', [false, false]),    // 아이 도움: 때를 넉넉하게 · 허들은 저절로 · 숟가락 공이 덜 굴러감
  sensitivity: P0.sensitivity, latencyMs: P0.latencyMs, quality: P0.quality,   // 공용 (다른 게임과 같이 씀)
};
const SHARED = ['sensitivity', 'latencyMs', 'quality'], whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b, pair = (v, ok, d) => (Array.isArray(v) && v.length === 2 && v.every(ok) ? v : d);
if (!['2p', '1p'].includes(settings.mode)) settings.mode = '2p';
if (settings.play !== 'day' && !IDS.includes(settings.play)) settings.play = 'day';
if (!whole(settings.level, 0, 2)) settings.level = 1;
settings.kids = pair(settings.kids, v => whole(v, 0, KIDS.length - 1), [0, 1]); settings.help = pair(settings.help, () => true, [false, false]).map(v => !!v);
const TOUR = N.cup && N.cup.enter('field', settings, k => 'field.' + k);   // 놀자컵으로 들어온 판이면 세 종목만 (평소 설정은 그대로), 아니면 null (shared/cup.js)
const saveSettings = () => { for (const k in settings) STORE.set(SHARED.includes(k) ? k : 'field.' + k, settings[k]); };

// ---------- 지금 상태 ----------
const game = { state: 'play', step: 'go', at: 0, demo: true, paused: false, told: false, thaw: 0, overAt: 0, goAt: 0, miss: [0, 0], quiet: 0 };   // state select 친구 고르기 · play · result / step 'intro' 종목 소개 → 'go' 겨루기 → 'won' 이긴 쪽 알림 → (다음 종목 …) → 'final' 폐회식 · thaw 다시 시작하기 전에 세는 초
let day = null, G = null, order = [[0, 1, 2, 3], [4, 5, 6, 7]], shown = [0, 0], ok = [false, false], clock = 0, frameAt = 0, demoHeld = false, pausedAt = 0, pauseHold = 1, demoN = 0;   // shown 점수판에 보이는 점수 · frameAt 마지막으로 시간을 보낸 때
let realNow = () => performance.now() / 1000;
const two = () => settings.mode === '2p', playing = () => !game.demo && game.state === 'play', live = () => playing() && !game.paused && game.step === 'go' && !!G && !G.over && game.thaw <= 0, human = p => !game.demo && (p === 0 || two()), solo = () => !!day && day.list.length < 2;
const setDemoPaused = on => { demoHeld = !!on && game.demo && !game.paused; return demoHeld; };
const lag = () => settings.latencyMs / 1000 + clamp((1 / (gfx.dispFps || 60) - 1 / 60) * 1.5, 0, 0.15), lateOf = at => clamp(frameAt - at + lag(), -0.03, 0.4);   // 화면과 무선이 늦는 만큼 거슬러 올라가 셈
const pickKid = (...not) => { let k; do k = Math.floor(Math.random() * KIDS.length); while (not.includes(k)); return k; };
function teams(a, b) { const o = [[a], [b]]; KIDS.forEach((k, i) => { if (i === a || i === b) return; const s = o[0].length <= o[1].length ? 0 : 1; if (o[s].length < 4) o[s].push(i); }); return o; }   // 주장 + 친구 셋. 될 수 있으면 여덟이 다 다르게
const tagOf = p => (human(p) ? N.who(p) : 'CPU'), callOf = p => TEAM[p] + (human(p) && N.who.named(p) ? ' ' + N.who(p) : ''),   // 이겼을 때 부르는 말: 백군 지우
  runnerOf = p => (day && day.id === 'relay' && SC && SC.RUNNER ? order[p][SC.RUNNER[G.r[p].leg]] : order[p][0]);

function makeDemo() {   // 메뉴 뒤: 컴퓨터끼리 종목을 돌아가며
  const id = IDS[demoN % IDS.length]; day = null; G = new PLAYS[id]({ human: [false, false], level: [1 + (Math.random() < 0.5), 1 + (Math.random() < 0.5)], ready: 0.8 }); game.at = clock; game.overAt = 0; G.id = id;
  if (SC && SC.ready) { if (demoN % 3 === 0) { const a = pickKid(); order = teams(a, pickKid(a)); SC.cast(order); } SC.stage(id); SC.board({ big: '동물 운동회', sub: 'ANIMAL SPORTS DAY' }); } demoN++;
}
function drawBoard(big, sub) { if (!SC || !SC.ready) return; if (big) SC.board({ big, sub }); else SC.board({ title: day ? INFO[day.id].name : '동물 운동회', score: shown.slice(), sub: solo() ? '한 종목 승부' : `${day.i + 1}번째 종목 · 이기면 ${day.worth()}점` }); }
function open() {   // 다음 종목 소개
  const id = day.id; G = new PLAYS[id]({ human: [0, 1].map(human), level: [1, settings.level], help: settings.help.map((h, p) => h && human(p)), ready: 3 }); G.id = id; Object.assign(game, { step: 'intro', at: clock, goAt: 0, overAt: 0, thaw: 0, quiet: 0 }); ok = [0, 1].map(p => !human(p)); if (SC && SC.ready) SC.stage(id); drawBoard();
  HUD.start({ id, title: INFO[id].name, no: solo() ? '한 종목 승부' : day.last ? `마지막 종목${day.worth() > 1 ? ' · 2점!' : ''}` : `${day.i + 1}번째 종목`, sides: [0, 1].map(p => ({ name: TEAM[p], tag: tagOf(p) })), score: shown }); HUD.show(true); renderCard(); sfx('whistle', true); taps[0] = taps[1] = 0;
}
function setOk(p) { if (game.step !== 'intro' || clock - game.at < 0.45 || !human(p) || ok[p]) return; ok[p] = true; sfx('ready'); rumble(p, 0.25, 70); if (ok[0] && ok[1]) game.goAt = clock + 0.6; renderCard(); }
const readyOrPause = p => { if (game.step === 'intro' && !ok[p]) setOk(p); else pause(); };   // Start · + · −: 소개 카드에서는 준비, 이미 준비했으면 일시정지
function begin() { Object.assign(game, { step: 'go', at: clock, goAt: 0 }); HUD.card(null); keysT = -9; }
function won() {   // 이긴 쪽 알림
  const w = G.over.win; Object.assign(game, { step: 'won', at: clock }); shown = day.score.slice(); drawBoard(); HUD.big(`${callOf(w)} 승리!`, solo() ? '' : `+${day.worth()}점`, 'win s' + w, 2.7, clock); if (human(w)) { sfx('fanfare'); sfx('cheer', 2.6); rumble(w, 0.5, 260); } else { sfx('groan'); sfx('applause', 0.5); } for (const p of [0, 1]) HUD.keys(p, null);
}
function next() { if (day.next()) open(); else if (solo()) showResult(); else ending(); }
function ending() { Object.assign(game, { step: 'final', at: clock }); tally(); if (SC && SC.ready) SC.stage('final'); drawBoard(`${TEAM[day.win]} 우승!`, `${day.score[0]} : ${day.score[1]}`); HUD.final(`${callOf(day.win)} 우승!`, `${day.score[0]} : ${day.score[1]}`, 's' + day.win, clock); sfx('jingle', true); sfx('cheer', 3.4); }   // tally: 이 장면에서 나가도 승패와 기록이 남게

// ---------- 매 장면 ----------
function update(dt) {
  dt = clamp(dt, 0, 0.1); readInputs(dt); pollJoys(dt); syncSound();
  if (!game.paused && !demoHeld) {
    clock += dt; if (game.state === 'select') { if (selStartAt && clock >= selStartAt) startGame(); }
    else if (game.demo) { if (G) { G.step(dt); drain(); if (G.over && !game.overAt) game.overAt = clock; if (clock - game.at > 15 && !G.over || G.over && clock - game.overAt > 2.4) makeDemo(); } }
    else if (game.state === 'play' && G) {
      if (game.step === 'intro') { if (game.goAt && clock >= game.goAt) begin(); } else if (game.step === 'go') { if (game.thaw > 0) { const n = Math.ceil(game.thaw / 0.5); game.thaw -= dt; const m = Math.ceil(game.thaw / 0.5); if (m !== n && m > 0) { HUD.count(String(m), clock); sfx('tick'); } } else { hold(dt); G.step(dt); drain(); if (G.over && clock - game.overAt > 1) won(); } }
      else if (game.step === 'won') { G.step(dt); drain(); if (clock - game.at > (solo() ? 2.7 : 3.4)) next(); } else if (game.step === 'final' && clock - game.at > 4.6) showResult();
    }
  }
  frameAt = realNow();
}
const drain = () => { for (const e of G.ev.splice(0)) react(e); };

// ---------- 일어난 일 → 글씨 · 소리 · 떨림 ----------
const stick = (id, p) => { if (p >= 0 && human(p) && N.stickers) N.stickers.give(id, two() ? p : -1); };   // 스티커북 (shared/stickers.js)
const rumble = (p, amp, ms) => { if (human(p)) { JC.rumble(p, amp, ms); PADS.rumble(p, amp, ms); } }, say = (p, s, c) => HUD.word(p, s, c, clock), PULL = [['딱!', 'gold'], ['좋아요!', 'good']], HAND = [['딱 맞았다!', 'gold'], ['좋아요!', 'good'], ['조금 어긋났어요', 'so'], ['놓칠 뻔!', 'bad']];
let feetT = [0, 0];
function react(e) {
  if (SC) SC.event(e, G); if (game.demo) return; const k = e.k, p = e.p, me = p !== undefined && human(p), id = G.id, v = me ? 1 : 0.45;
  if (k === 'count') { HUD.count(String(e.n), clock); sfx('drum', false); } else if (k === 'go') { const race = id === 'dash' || id === 'relay' || id === 'spoon'; HUD.count(race ? '땅!' : '시작!', clock, 'go'); if (race) sfx('gun'); else sfx('whistle', true); if (id === 'tug') sfx('heave', G.beats[0].at - G.t, false); }
  else if (k === 'foot') { if (clock - feetT[p] > 0.07) { feetT[p] = clock; sfx('foot', e.foot > 0, v); } } else if (k === 'rocket') { say(p, '번개 출발!', 'gold'); if (me) sfx('rocketStart'); }
  else if (k === 'hop') { if (me) sfx('hopUp'); } else if (k === 'land') { if (me) sfx('touchDown'); } else if (k === 'clear') { if (me) game.miss[p] = 0; if (e.neat) { say(p, '멋진 점프!', 'gold'); if (me) sfx('neat', G.r[p].clean); } }
  else if (k === 'trip') { say(p, '우당탕!', 'bad'); if (me) { sfx('trip'); rumble(p, 0.8, 220); missed(p); } } else if (k === 'finish') { say(p, sec(e.time), 'good'); if (G.first < 0 || G.first === p) { sfx('cheer', 1.6); sfx('point'); } rumble(p, 0.5, 160); }
  else if (k === 'beat') { HUD.beat(); sfx('drum', e.big); sfx('heave', e.T, e.next); } else if (k === 'pull') { const [s, c] = PULL[e.g] || [e.e < 0 ? '조금 일찍' : '조금 늦게', 'so']; say(p, s, c); if (me) { sfx('tugPull', e.g); rumble(p, e.g ? 0.35 : 0.7, 110); if (e.g < 2) game.miss[p] = 0; } }
  else if (k === 'slip') { say(p, e.late ? '늦었어요' : '너무 일찍', 'bad'); if (me) { sfx('slip'); missed(p); } } else if (k === 'heave') { if (e.big && Math.abs(e.f[0] - e.f[1]) > 0.3) sfx('cheer', 0.8); }
  else if (k === 'throw') { if (me) sfx('bagThrow'); } else if (k === 'hit') { say(p, e.crack ? '쩍! 금이 갔다' : e.core ? '한가운데!' : '맞았다!', e.core || e.crack ? 'gold' : 'good'); if (me) { sfx('bagHit', e.core, e.combo); rumble(p, e.core ? 0.5 : 0.3, 90); game.miss[p] = 0; } if (e.crack) sfx('crack'); }
  else if (k === 'miss') { say(p, e.near ? '아깝다!' : '빗나갔어요', 'so'); if (me) { sfx('bagMiss'); missed(p); } } else if (k === 'burst') { say(p, '펑!', 'gold'); sfx('burst'); sfx('cheer', 3); rumble(p, 1, 420); } else if (k === 'golden') { HUD.big('막상막하!', '먼저 맞히면 이겨요', 'small', 1.6, clock); sfx('whistle', false); }
  else if (k === 'swish') sfx('ropeSwish', e.T); else if (k === 'over1') { sfx('ropeOver', e.n); if (e.n % 10 === 0) { HUD.big(`${e.n}번!`, '', 'small', 1.1, clock); sfx('applause', 0.5); } for (const q of [0, 1]) game.miss[q] = 0; }
  else if (k === 'trick') HUD.big(e.slow ? '천천히~' : '빨리빨리!', '', 'small', 0.8, clock); else if (k === 'caught') { for (const q of e.who) { say(q, '걸렸다!', 'bad'); rumble(q, 0.8, 260); if (human(q)) missed(q, 2); } sfx('ropeCaught'); sfx('ooh'); } else if (k === 'turn') sfx('whistle', false); else if (k === 'again') HUD.big('다시 한 번!', '하트 하나씩 받고 마지막 승부', 'small', 1.7, clock); else if (k === 'last') { HUD.big('마지막 승부!', '하트 하나씩, 줄이 점점 빨라져요', 'small', 1.7, clock); sfx('whistle', false); }
  else if (k === 'drop') { say(p, '앗, 데구루루!', 'bad'); if (me) { sfx('ballDrop'); rumble(p, 0.7, 200); missed(p, 2); } } else if (k === 'picked') { if (me) sfx('ballPick'); } else if (k === 'save') { say(p, '휴~ 살렸다!', 'good'); if (me) sfx('ballSave'); }
  else if (k === 'hand') { say(p, ...HAND[e.g]); if (me) { sfx('baton', e.g); rumble(p, e.g ? 0.3 : 0.6, 110); if (e.g > 1) missed(p); else game.miss[p] = 0; } } else if (k === 'pass1') { say(p, '앞질렀다!', 'gold'); sfx('ooh'); }
  else if (k === 'over') finish(e.win);
}
function finish(w) {   // 종목이 끝난 순간: 점수와 스티커 (글씨는 조금 뒤에 won에서)
  game.overAt = clock; const id = day.id, note = [0, 1].map(p => noteOf(id, p)); day.add(w, { note, best: [0, 1].map(p => valueOf(id, p)) }); keepBest(id); sfx('whistle', true); stick('f-win', w);
  for (const p of [0, 1]) { if (!human(p)) continue; if (id === 'dash' && G.r[p].done && !G.r[p].hits) stick('f-hurdle', p); if (id === 'tug' && w === p) stick('f-tug', p); if (id === 'gourd' && w === p && G.over.why === 'burst') stick('f-gourd', p); if (id === 'rope') { if (G.best >= 10) stick('f-rope', p); if (G.best >= 25) stick('f-long', p); } if (id === 'spoon' && G.s[p].done && !G.s[p].drops) stick('f-spoon', p); if (id === 'relay' && G.r[p].neat >= 2) stick('f-baton', p); }
  if (day.last && day.list.length > 3) { stick('f-day', day.win); if (!day.score[1 - day.win]) stick('f-sweep', day.win); }
}
function missed(p, n = 1) {   // 자꾸 어긋나면 '아이 도움'이 있다고 한 번 알려 줌
  game.miss[p] += n; if (game.miss[p] < 7 || game.told || settings.help[p]) return; game.told = true; (COUCH ? COUCH.toast : HUD.toast)(two() ? `${N.who(p, '이', '가')} 어려워하면 잠깐 멈추고 ‘아이 도움’을 켜 주세요` : '어려우면 잠깐 멈추고 ‘아이 도움’을 켜 보세요', 7000);
}

// ---------- 소리 ----------
const sfxInit = () => A.init(), sfx = (name, ...a) => { if (A[name]) A[name](...a); }, snd = { music: undefined, crowd: false }, VOL = [['volMusic', 'music'], ['volSfx', 'sfx'], ['volCrowd', 'crowd']];
function syncSound() {   // 줄다리기와 줄넘기는 박자를 들어야 하니까 노래 없이
  if (!A.ctx) return; const on = playing() && !game.paused, id = G && G.id, fast = on && (game.step === 'go' || game.step === 'won'), m = !on ? (menuOpen() || selectOpen() ? 'fieldMarch' : resultOpen() ? 'fieldEnd' : null) : game.step === 'intro' ? 'fieldMarch' : game.step === 'final' ? 'fieldEnd' : fast && id !== 'tug' && id !== 'rope' && !(G.ph === 'ready' && G.wait > 0.4) ? 'fieldRace' : null;
  if (m !== snd.music) { snd.music = m; if (m) A.music(true, m); else A.music(false); } if (on !== snd.crowd) { snd.crowd = on; if (A.ambience) A.ambience(on); if (A.nature) A.nature(on ? 'meadow' : null); }
}

// ============================================================
// 입력 — 키보드 · 게임패드 · 조이콘
// ============================================================
//  달리기 왼쪽·오른쪽을 번갈아 (어깨 버튼 L·R, 방향키 ←→, 스틱 좌우) · 나머지 버튼과 위쪽 = 뛰기 · 당기기 · 던지기 · 바통 (한 가지뿐이라 아무 버튼이나)
const keys = new Set(), hands = [0, 1].map(() => ({ x: 0, y: 0, go: false, tx: 0, ty: 0 })), taps = [0, 0], hit = [-9, -9];   // hands: 스틱 방향과 누르고 있는지 · tx·ty 숟가락 기울기 (키보드는 천천히 기울어짐) · hit 마지막으로 누른 때
const KB = [{ left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'], go: ['Space'] }, { left: ['ArrowLeft', 'KeyJ'], right: ['ArrowRight', 'KeyL'], up: ['ArrowUp', 'KeyI'], down: ['ArrowDown', 'KeyK'], go: ['Slash', 'ShiftRight', 'Period', 'KeyU'] }];
const GAME_KEYS = new Set(KB.flatMap(m => Object.values(m).flat())), KEYOF = {}; KB.forEach((m, i) => Object.entries(m).forEach(([k, l]) => l.forEach(c => { KEYOF[c] = [i, k]; })));
const padPrev = {}, padDir = {}, padSel = {};
function press(p, what, at) {   // what: left · right · up · down · go(버튼)
  if (!human(p)) return; const now = realNow(), calm = now - hit[p] > 0.35; hit[p] = now;   // 앞 종목에서 두드리던 손이 이긴 쪽 알림과 다음 소개를 넘겨 버리지 않게: 잠깐 쉬었다 누른 것만 받음 (계속 두드려도 2초 넘게 봤으면 받음)
  if (game.step === 'intro' && playing() && !game.paused) { if (calm || clock - game.at > 2.2) setOk(p); return; } if (!live()) { if (playing() && !game.paused && what === 'go' && calm) onConfirm(); return; }
  const id = G.id, late = lateOf(at), side = what === 'left' || what === 'right'; if (id === 'dash' || id === 'relay') { if (side) G.input(p, 'step', { side: what === 'left' ? -1 : 1 }, late); else if (what !== 'down') { taps[p]++; G.input(p, 'jump', 1, late); } } else if (id === 'tug') G.input(p, 'pull', 1, late); else if (id === 'rope') G.input(p, 'jump', 1, late); else if (id === 'gourd' && (what === 'go' || what === 'up')) throwBag(p, 0.6, at);
}
const throwBag = (p, pow, at) => G.input(p, 'throw', { pow, aim: Math.abs(hands[p].x) > 0.35 ? hands[p].x * 0.8 : 0 }, lateOf(at));   // 스틱을 안 밀면 가운데로 (박이 가운데 올 때 던지면 됨)
function readInputs(dt) {
  const now = realNow(), any = l => l.some(c => keys.has(c));
  for (const p of [0, 1]) { const h = hands[p]; let x = 0, y = 0; h.x = h.y = 0; h.go = false; for (const m of two() ? [KB[p]] : p ? [] : KB) { if (any(m.left)) x--; if (any(m.right)) x++; if (any(m.up)) y++; if (any(m.down)) y--; if (any(m.go)) h.go = true; } h.x = clamp(x, -1, 1); h.y = clamp(y, -1, 1); const k = dt * 4.6; h.tx += clamp(h.x * 0.95 - h.tx, -k, k); h.ty += clamp(h.y * 0.95 - h.ty, -k, k); }
  for (const gp of PADS.frame()) {
    const p = gp.player, on = gp.buttons.map(b => b.pressed), prev = padPrev[gp.index] || [], [ax, ay] = gp.axes, rise = i => on[i] && !prev[i], ago = i => (gp.buttons[i] && gp.buttons[i].ago) || 0; padPrev[gp.index] = on; if (COUCH && COUCH.pad(gp)) continue;
    if (selectOpen()) { const st = padSel[gp.index] || {}, dir = { l: on[14] || ax < -0.6, r: on[15] || ax > 0.6 }; if (dir.l && !st.l) selMove(p, -1); if (dir.r && !st.r) selMove(p, 1); padSel[gp.index] = dir; if (rise(0) || rise(9) || rise(5) || rise(7)) selReady(p, true); if (rise(1)) selBack(p); if (rise(2) || rise(3)) toggleHelp(p); continue; }
    if (rise(9) && playing() && !game.paused) { readyOrPause(p); continue; } if ((rise(0) || rise(9)) && (menuOpen() || resultOpen() || game.paused)) { onConfirm(); continue; } if (!playing() || game.paused) continue;
    const h = hands[p], x = on[14] ? -1 : on[15] ? 1 : Math.abs(ax) > 0.15 ? ax : 0, y = on[12] ? 1 : on[13] ? -1 : Math.abs(ay) > 0.15 ? -ay : 0, odd = gp.known === false; if (Math.abs(x) > Math.abs(h.x)) h.x = x; if (Math.abs(y) > Math.abs(h.y)) h.y = y; if (x || y) { h.tx = x * 1.1; h.ty = y * 1.1; } if (on.some((b, i) => b && i < (odd ? 12 : 8))) h.go = true;
    const d = ax < -0.6 || on[14] ? 'left' : ax > 0.6 || on[15] ? 'right' : ay < -0.6 || on[12] ? 'up' : Math.abs(ax) < 0.4 && Math.abs(ay) < 0.4 ? '' : padDir[gp.index]; if (d !== padDir[gp.index]) { padDir[gp.index] = d; if (d && G && (G.id === 'dash' || G.id === 'relay') && live()) press(p, d, now - Math.max(ago(12), ago(14), ago(15))); }
    for (let i = 0; i < (odd ? 12 : 8); i++) if (rise(i)) { const race = G && (G.id === 'dash' || G.id === 'relay'); press(p, race && odd ? (i % 2 ? 'right' : 'left') : race && (i === 4 || i === 6) ? 'left' : race && (i === 5 || i === 7) ? 'right' : 'go', now - ago(i)); }   // 자리를 모르는 패드는 번호가 짝수면 왼발, 홀수면 오른발 (뛰기는 스틱 위로)
  }
}
function hold(dt) {   // 누르고 있거나 기울이고 있는 것
  if (G.id !== 'spoon') return; for (const p of [0, 1]) { if (!human(p)) continue; const jc = spoonOf(p), u = jc ? M.tilt(jc) : null, h = hands[p], go = h.go || joys(p).some(j => (j.hold || 0) & ~(B.PLUS | B.MINUS | B.SL | B.SR)); G.input(p, 'tilt', u ? [clamp(u[0], -1.5, 1.5), clamp(u[1], -1.5, 1.5)] : [h.tx, h.ty]); G.input(p, 'hurry', go); }
}

// ---------- 조이콘 (몸짓은 moves.js가 알아들음) ----------
const B = JC.BTN, swung = [null, null], LV = { x: 0, y: 0, z: 0 };   // swung: 팔을 뒤로 뺀 때와 세기
const joys = p => JC.list.filter(j => j.ok && j.q && j.player === p && !JC.laid(j, PADS.usedAt(p))), held = l => { const h = l.filter(j => JC.inHand(j)); return h.length ? h : l; };   // held: 한 사람이 둘을 쓰면 손에 든 것만 (옆에 내려놓은 것 말고)
const joyOf = p => held(joys(p)).sort((a, b) => (b.fd ? b.fd.last : 0) - (a.fd ? a.fd.last : 0))[0] || null, bowl = [null, null];
function spoonOf(p) {   // 한 사람이 둘을 쓰면 더 움직이고 더 평평한 쪽이 숟가락 (늘어뜨린 손이나 소파에 놓인 것 말고). 겨루는 동안엔 훨씬 더해야 바뀜
  let best = null, top = 0; for (const j of held(joys(p))) { const s = Math.max(0.02, j.stir || 0) * (1.15 - Math.abs(JC.tipWorld(j, LV).z)) * (j === bowl[p] && G.ph !== 'ready' ? 2.2 : 1); if (s > top) { top = s; best = j; } } return (bowl[p] = best);
}
function pollJoys(dt) {
  pollJoySelect(); const id = G && !game.demo && G.id, on = playing() && !game.paused && game.step === 'go';
  for (const jc of JC.list) {   // R · ZR(L · ZL)은 'buttons'로 안 오니까 여기서. 당기기 · 던지기 · 까딱은 꽉 쥐다가 눌리기 쉬워서 안 받음
    const grip = (jc.tap || 0) & (B.SHOULDER | B.TRIGGER); jc.tap = 0; JC.inHand(jc); jc.stir = (jc.stir || 0) + ((jc.w ? Math.min(1, Math.hypot(jc.w.x, jc.w.y, jc.w.z)) : 0) - (jc.stir || 0)) * (1 - Math.exp(-dt / 0.8)); if (grip && jc.ok && playing() && !game.paused && (game.step === 'intro' || on && (id === 'dash' || id === 'relay'))) press(jc.player, 'go', realNow());
  }
  for (const jc of JC.list) { if (!jc.ok || !jc.q) continue; const p = jc.player, mine = on && human(p) && !G.over; jc.soft = mine && id === 'gourd' ? (settings.help[p] ? 0.55 : 0.72) : 1; M.look(jc, mine ? (id === 'dash' || id === 'relay' ? 'step' : id === 'tug' || id === 'rope' ? 'flick' : null) : null, settings.help[p]); if (!jc.swinging) M.face(jc, dt); if (mine && id === 'gourd' && jc.stick) { const { x } = JC.stickAxes(jc); if (Math.abs(x) > Math.max(0.35, Math.abs(hands[p].x))) hands[p].x = x; } if (id === 'spoon' && !game.demo) M.level(jc, !on || G.ph === 'ready' || game.thaw > 0 ? dt : dt * 0.009); }   // 겨루는 동안에도 아주 천천히 다시 맞춤 (손목이 편한 쪽으로 돌아가니까)
  for (const p of [0, 1]) { const s = swung[p]; if (s && realNow() - s.at > 0.5) { swung[p] = null; if (live() && G.id === 'gourd') throwBag(p, 0.4 + 0.5 * s.pow, s.t); } }   // 뒤로 뺀 줄 알았는데 이어지는 동작이 없으면 그게 던진 것 (아래로 던지는 아이)
}
M.tell = (jc, what, t) => { const p = jc.player; if (!live() || !human(p)) return; const late = lateOf(t); if (what === 'step') G.input(p, 'step', { joy: true, side: 0 }, late); else if (G.id === 'tug') G.input(p, 'pull', 1, late); else if (G.id === 'rope') G.input(p, 'jump', 1, late); };
const ahead = jc => M.body(jc, JC.tipWorld(jc, LV))[2];
JC.on('sample', (jc, s, mag, t) => M.sample(jc, s, mag, t));
JC.on('swingstart', (p, t, jc) => { jc.fdF = jc.q ? ahead(jc) : 0; });
JC.on('swing', (p, pow, t, jc) => {   // 박 터뜨리기: 팔을 뒤로 뺀 건 넘기고 앞으로 던진 것만
  if (!live() || G.id !== 'gourd' || !human(p)) return; const back = jc.q && jc.fd && jc.fd.sure ? ahead(jc) - jc.fdF < -0.12 : jc.lastPath > 0.35; if (back && !swung[p]) { jc.cool = 0; swung[p] = { at: realNow(), t, pow }; return; } swung[p] = null; throwBag(p, 0.4 + 0.6 * pow, t);
});
JC.on('buttons', (p, m, jc) => {
  if (selectOpen()) { if (m & B.MINUS || (jc && JC.faceOf(jc, m).back)) selBack(p); else if (JC.isPrev(m)) selMove(p, -1); else if (JC.isNext(m)) selMove(p, 1); else selReady(p, true); return; }
  if (playing() && !game.paused) { if (m & (B.PLUS | B.MINUS)) { readyOrPause(p); return; } press(p, 'go', realNow()); return; } onConfirm();
});
JC.on('change', () => renderSlots());
function assignJoyCons() { JC.single = !two(); JC.sensitivity = settings.sensitivity; JC.assign(); }
const jcSel = new Map();   // 친구 고르기: 조이콘 스틱 좌우로 고르고, 위아래로 밀면 아이 도움
function pollJoySelect() {
  if (!selectOpen()) { jcSel.clear(); return; } for (const jc of JC.list) { if (!jc.ok || !jc.stick) continue; const { x, y } = JC.stickAxes(jc), sx = x > 0.6 ? 1 : x < -0.6 ? -1 : 0, sy = Math.abs(y) > 0.7 && Math.abs(x) < 0.4, was = jcSel.get(jc) || { sx, sy: true }; if (sx && sx !== was.sx) selMove(jc.player, sx); if (sy && !was.sy) toggleHelp(jc.player); jcSel.set(jc, { sx, sy: sy || (!!was.sy && Math.abs(y) > 0.4) }); }
}

const SELKEYS = { KeyA: [0, -1], KeyD: [0, 1], KeyW: [0, 0], Space: [0, 0], ArrowLeft: [1, -1], ArrowRight: [1, 1], ArrowUp: [1, 0], Slash: [1, 0], KeyJ: [1, -1], KeyL: [1, 1], KeyI: [1, 0] }, HELPKEYS = { KeyE: 0, KeyO: 1 };
window.addEventListener('keydown', e => {
  sfxInit(); keys.add(e.code); if (e.repeat) { if (playing() && GAME_KEYS.has(e.code)) e.preventDefault(); return; } const mine = KEYOF[e.code]; if (mine) PADS.keyed(two() ? mine[0] : 0);
  if (e.code === 'KeyF') { toggleFull(); return; } const enter = e.code === 'Enter' || e.code === 'NumpadEnter';
  if (selectOpen()) {
    if (e.code === 'Escape') { toMenu(); return; } if (enter) { e.preventDefault(); selReady(0, true); selReady(1, true); return; } if (e.code in HELPKEYS) { toggleHelp(two() ? HELPKEYS[e.code] : 0); return; }
    const m = SELKEYS[e.code]; if (m) { e.preventDefault(); const p = two() ? m[0] : 0; if (m[1]) selMove(p, m[1]); else selReady(p, !sel[p].ready); } return;
  }
  if (e.code === 'Escape') { if (game.paused) resume(); else if (resultOpen()) { if (!resultWait()) toMenu(); } else if (!game.demo) pause(); return; }
  if (enter) { e.preventDefault(); onConfirm(); return; } if (!playing()) return; if (GAME_KEYS.has(e.code) || e.ctrlKey) e.preventDefault();   // 겨루는 중엔 화면 스크롤·브라우저 단축키가 안 끼어들게
  if (mine && !game.paused) press(two() ? mine[0] : 0, mine[1], e.timeStamp > 0 ? Math.min(realNow(), Math.max(realNow() - 0.2, e.timeStamp / 1000)) : realNow());
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// ============================================================
// 메뉴 · 친구 고르기 · 일시정지 · 결과
// ============================================================
const hideOverlays = (...ids) => { for (const id of ids) $(id).classList.add('hidden'); }, openOf = id => !$(id).classList.contains('hidden'), menuOpen = () => openOf('menu'), resultOpen = () => openOf('result'), selectOpen = () => openOf('select');
const sel = [{ ready: false, at: -9 }, { ready: false, at: -9 }], selCPU = i => !two() && i === 1; let selStartAt = 0;
function openSelect() {
  setDemoPaused(false); sfxInit(); saveSettings(); Object.assign(game, { demo: false, paused: false, state: 'select', told: false }); selStartAt = 0; hideOverlays('menu', 'result', 'pause'); $('select').classList.remove('hidden'); HUD.show(false); assignJoyCons();
  for (const i of [0, 1]) Object.assign(sel[i], { ready: selCPU(i), at: SC ? SC.t : 0 }); if (SC && SC.ready) { SC.stage(null); SC.board({ big: '누가 나갈까요?', sub: TOUR ? '놀자컵 · 세 종목' : settings.play === 'day' ? '운동회 한 판' : INFO[settings.play].name }); } renderSelect();
}
function selBack(i) { if (game.state !== 'select') return; if (sel[i].ready && !selCPU(i)) selReady(i, false); else if (!sel[1 - i].ready || selCPU(1 - i)) toMenu(); }
function selMove(i, d, force) { if (game.state !== 'select' || selCPU(i) || (sel[i].ready && !force)) return; settings.kids[i] = mod(settings.kids[i] + d, KIDS.length); sel[i].ready = false; sel[i].at = SC ? SC.t : 0; selStartAt = 0; saveSettings(); sfx('tick'); renderSelect(); }
function selReady(i, on) { if (game.state !== 'select' || selCPU(i) || sel[i].ready === on) return; sel[i].ready = on; if (on) sfx('ready'); else selStartAt = 0; if (sel[0].ready && sel[1].ready && !selStartAt) selStartAt = clock + 1.1; renderSelect(); }
function toggleHelp(i) { if ((game.state !== 'select' && !game.paused) || selCPU(i)) return; settings.help[i] = !settings.help[i]; if (settings.help[i] && game.paused) aidUsed[i] = true; if (G && game.paused && human(i)) G.help[i] = settings.help[i]; saveSettings(); sfx('tick'); renderHelp(); }
function renderHelp() { for (const i of [0, 1]) for (const id of ['selu', 'pauh']) { const b = $(id + i), on = settings.help[i]; b.textContent = `${id === 'pauh' ? `${N.who(i)} ` : ''}아이 도움 ${on ? '켬' : '끔'}`; if (id === 'selu') b.dataset.key = PADS.helpKey(i, 'EO'[i]); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); b.classList.toggle('hidden', selCPU(i)); } }
function selHint(i) { const { hold, pad } = PADS.grip(i); if (sel[i].ready) return hold === 'joy' ? '조이콘을 세로로 편하게 쥐어요. 스트랩도 꼭!' : '종목마다 무엇을 누르는지 알려 줘요'; if (hold === 'joy') return '스틱으로 고르기 · 위 버튼 준비 · 아래 버튼 뒤로'; if (pad) return PADS.padHint(pad); return PADS.keyHint(i === 0 ? '키보드 A·D로 고르고 W 준비' : '키보드 ←·→로 고르고 ↑ 준비'); }
function renderSelect() {
  $('selc1').classList.toggle('hidden', !two()); for (const i of [0, 1]) {
    const n = settings.kids[i], K = KIDS[n]; $('seln' + i).textContent = nameOf(n, i); $('selk' + i).textContent = K.kind; $('seld' + i).textContent = SAYS[n]; $('sels' + i).textContent = sel[i].ready ? '준비 완료!' : `${n + 1} / ${KIDS.length}`; $('selc' + i).classList.toggle('rd', sel[i].ready); $('selr' + i).textContent = sel[i].ready ? '준비 취소' : '준비';
    $('selp' + i).innerHTML = KIDS.map((k, q) => `<i class="${q === n ? 'on' : ''}" style="--a:${k.fur[i][0]};--b:${k.fur[i][1]}">${k.kind}</i>`).join(''); $('selh' + i).textContent = selHint(i);
  }
  renderHelp(); $('selMsg').textContent = selStartAt ? '입장!' : two() ? '둘 다 준비되면 시작!' : '준비되면 시작!';
}
let hintT = 0;
function updateSelectHints() { if (!selectOpen() || realNow() - hintT < 0.2) return; hintT = realNow(); for (const i of [0, 1]) { const el = $('selh' + i), txt = selHint(i), b = $('selu' + i), key = PADS.helpKey(i, 'EO'[i]); if (el.textContent !== txt) el.textContent = txt; if (b.dataset.key !== key) b.dataset.key = key; } }

const aidUsed = [false, false];   // 이번 판에 아이 도움을 쓴 사람 (기록에는 안 셈)
function startGame() {
  setDemoPaused(false); sfxInit(); saveSettings(); Object.assign(game, { demo: false, paused: false, state: 'play', told: false, miss: [0, 0] }); selStartAt = 0; hideOverlays('menu', 'result', 'pause', 'select'); assignJoyCons(); swung[0] = swung[1] = null; for (const i of [0, 1]) aidUsed[i] = settings.help[i];
  order = teams(settings.kids[0], two() ? settings.kids[1] : pickKid(settings.kids[0])); day = new Day({ only: settings.play === 'day' ? null : settings.play, short: !!TOUR }); shown = [0, 0]; done = null; fresh.length = 0; if (SC && SC.ready) SC.cast(order); open();
}
const again = () => { if (TOUR) TOUR.next(); else startGame(); };   // 결과 화면 첫 단추 · Enter: 한 판 더 / 놀자컵의 다음 종목
function toMenu() { if (TOUR) { TOUR.leave(); return; } setDemoPaused(false); Object.assign(game, { demo: true, paused: false, state: 'play', step: 'go' }); selStartAt = 0; hideOverlays('pause', 'result', 'select'); $('menu').classList.remove('hidden'); HUD.show(false); makeDemo(); syncMenu(); }
function pause(why) {   // why 'lost': 컨트롤러가 끊겨서 멈춤
  if (game.paused || !playing()) return; pausedAt = realNow(); pauseHold = why === 'lost' ? 2 : 1; game.paused = true; $('pause').classList.remove('hidden'); renderPauseKeys(); $('pauseInfo').textContent = gfxInfoText(); renderHelp();
}
function resume() { if (!game.paused) return; game.paused = false; $('pause').classList.add('hidden'); keys.clear(); swung[0] = swung[1] = null; if (game.step === 'go' && G && !G.over) { game.thaw = G.ph === 'play' ? 1.5 : 0; if (game.thaw) HUD.count('3', clock); } }   // 바로 이어지면 놀라니까 짧게 셋을 셈
const resultWait = () => realNow() - (game.resultReal || 0) <= 1.5, pauseWait = () => game.paused && realNow() - pausedAt < pauseHold;   // 뜬 직후엔 연타하던 버튼을 안 받음
function onConfirm() {
  if (resultOpen()) { if (!resultWait()) again(); return; } if (game.paused) { resume(); return; } if (menuOpen()) { openSelect(); return; } if (!playing() || !G) return;
  if (game.step === 'intro') { setOk(0); setOk(1); } else if (game.step === 'won' && clock - game.at > 1.3) next(); else if (game.step === 'final' && clock - game.at > 2) showResult();
}

// ---------- 버튼 이름 (쥔 것에 맞게) ----------
function rows(p, id) {
  const { kind, btn } = PADS.grip(p), I = INFO[id], race = id === 'dash' || id === 'relay';
  if (kind === 'joy') return race ? [['조이콘', '팔 흔들어 달리기'], ['아무 버튼', I.go]] : id === 'tug' ? [['조이콘', '박자에 맞춰 몸 쪽으로 당기기']] : id === 'gourd' ? [['조이콘', '공을 던지듯 휘두르기']] : id === 'rope' ? [['조이콘', '위로 까딱 (정말 뛰어도 돼요)']] : [['조이콘', '평평하게 들기'], ['아무 버튼', I.go]];
  const side = kind === 'side', any = kind === 'key' ? (p || !two() ? '↑' : 'W') : '아무 버튼'; if (race) { const lr = kind === 'key' ? (two() ? (p ? '← · →' : 'A · D') : '← · →') : side ? 'SL · SR' : kind ? `${btn(4)} · ${btn(5)}` : 'L · R'; return [[lr, '번갈아 누르기'], [kind === 'key' ? any : side ? '오른쪽 버튼' : kind ? btn(0) : '스틱 위로', I.go]]; }
  if (id === 'gourd') return [[any, I.go]]; if (id === 'spoon') return [[kind === 'key' ? (two() && !p ? 'W A S D' : '← ↑ ↓ →') : '스틱', '기울이기'], [kind === 'key' ? (two() && !p ? 'Space' : '/') : !PADS.tv ? any : side ? 'SR' : kind ? btn(5) : 'R', I.go]]; return [[any, I.go]];   // TV는 A·B를 길게 누르면 앱이 닫힐 수 있어서, 누르고 있을 것은 R로
}
function renderCard() {
  if (!playing() || game.step !== 'intro') return; const id = day.id, I = INFO[id]; HUD.card({ no: day.i + 1, of: day.list.length, title: I.name, rule: I.rule, worth: solo() ? 0 : day.worth(), note: [0, 1].some(p => human(p) && PADS.grip(p).kind === 'joy') ? (id === 'spoon' ? '시작할 때 쥔 자세가 ‘평평한’ 자세예요. 편하게 들고 기다려요.' : id === 'gourd' ? '스트랩을 꼭 끼고, 옆 사람과 떨어져서 던져요.' : '뛰지 않아도 돼요. 손목만 까딱해도 알아들어요.') : '',
    sides: [0, 1].map(p => (human(p) ? { tag: tagOf(p), name: nameOf(order[p][0], p), art: HUD.art(I.how, PADS.grip(p).kind, rows(p, id)[0][0]), rows: rows(p, id), ok: ok[p], wait: '버튼을 누르면 준비!' } : { tag: 'CPU', name: `${nameOf(order[p][0], p)} · ${LEVEL[settings.level]}`, ok: true })) });
}
function renderPauseKeys() { $('pauseKeys').innerHTML = [0, 1].map(p => (selCPU(p) || !day ? '' : PADS.keyLine(p, rows(p, day.id)))).join(''); }
let keysT = 0; const known = {};   // 처음 몇 번은 겨루는 동안에도 버튼을 알려 줌
function showKeys() { if (realNow() - keysT < 0.25) return; keysT = realNow(); if (game.step === 'intro') { renderCard(); return; } const id = day.id, on = game.step === 'go' && !G.over && (G.ph === 'ready' || G.t < 5 && !(known[id] > 1)); for (const p of [0, 1]) HUD.keys(p, on && human(p) ? rows(p, id) : null); if (G.over && G.id !== known.at) { known[id] = (known[id] || 0) + 1; known.at = G.id; } else if (!G.over) known.at = ''; }
function renderSlots() {
  const el = $('slots'); if (!el) return; el.innerHTML = [0, 1].map(pi => { const cpu = !two() && pi === 1, inputs = cpu ? [`컴퓨터 백군 · 실력 ${LEVEL[settings.level]}`] : PADS.withKeys([...JC.list.filter(j => j.player === pi).map(j => JC.stateText(j)), ...PADS.labels(pi)], pi === 0 ? '키보드 WASD · Space' : '키보드 방향키 · /'); return `<div class="slot"><span class="badge b${pi + 1}">${cpu ? 'CPU' : N.who(pi)}</span><div style="flex:1;min-width:0"><div style="font-size:15px">${inputs.join(' · ')}</div><div class="row" style="margin-top:6px;flex-wrap:nowrap"><div class="meter" style="flex:1"><i id="m${pi}"></i></div><span id="s${pi}" class="small" style="min-width:150px"></span></div></div></div>`; }).join('');
}
function updateSlotMeters() {
  if (!menuOpen()) return; if (realNow() - gfx.infoT > 0.25) { gfx.infoT = realNow(); const t = gfxInfoText(), el = $('gfxInfo'); if (el.textContent !== t) el.textContent = t; }
  for (const pi of [0, 1]) { const m = $('m' + pi), s = $('s' + pi); if (!m || !s) continue; const jc = JC.list.filter(j => j.ok && j.player === pi)[0], v = jc ? clamp((jc.gyro || 0) / 700, 0, 1) : 0, w = Math.round(v * 100) + '%'; if (m.style.width !== w) m.style.width = w; const txt = jc ? (v > 0.2 ? '잘 움직여요!' : '팔을 흔들어 보세요') : PADS.mine(pi) ? PADS.pressText(pi) || '버튼을 눌러 보세요' : ''; if (s.textContent !== txt) s.textContent = txt; }
}
function showWarn(t) { const w = $('hidWarn'); w.textContent = t; w.classList.toggle('hidden', !t); }

// ---------- 기록 (이 브라우저에): 종목마다 가장 좋은 것 · 컴퓨터를 이긴 실력. 아이 도움을 쓴 사람은 빼고 ----------
let REC = STORE.get('field.records', {}); if (!REC || typeof REC !== 'object' || Array.isArray(REC)) REC = {};
const fresh = [], best = id => { const v = REC.best && typeof REC.best === 'object' ? REC.best[id] : 0; return Number.isFinite(v) && v > 0 ? v : 0; }, beaten = lv => Array.isArray(REC.beat) && !!REC.beat[lv], showBest = (id, v) => (id === 'rope' ? `이어서 ${v}번` : sec(v));
const valueOf = (id, p) => (id === 'rope' ? G.best : G.result(p));   // 줄넘기만 클수록 좋고 나머지는 짧을수록
function noteOf(id, p) {   // 결과표에 적을 한 줄
  if (id === 'dash') { const r = G.r[p]; return r.done ? `${sec(r.done)}${r.hits ? '' : ' · 허들 모두 통과'}` : '달리는 중'; } if (id === 'relay') { const r = G.r[p]; return r.done ? `${sec(r.done)}${r.neat ? ` · 바통 딱 ${r.neat}번` : ''}` : '달리는 중'; } if (id === 'spoon') { const s = G.s[p]; return `${s.done ? sec(s.done) : '걷는 중'} · ${s.drops ? `${s.drops}번 떨어뜨림` : '안 떨어뜨림'}`; }
  if (id === 'tug') return `이어서 딱 ${G.best[p]}번`; if (id === 'gourd') { const g = G.g[p]; return g.hp <= 0 ? `${sec(G.t)}에 펑!` : `${g.hits}번 맞힘`; } return `${G.j[p].ok}번 넘음`;
}
function keepBest(id) {   // 종목이 끝날 때마다
  let who = -1, v = best(id); for (const p of [0, 1]) { if (!human(p) || aidUsed[p]) continue; const n = valueOf(id, p); if (n > 0 && (!v || (id === 'rope' ? n > v : n < v - 0.049))) { v = n; who = p; } } if (id === 'rope' && (aidUsed[0] || (two() && aidUsed[1]))) return; if (who < 0) return;
  REC.best = Object.assign({}, REC.best, { [id]: id === 'rope' ? v : Math.round(v * 100) / 100 }); STORE.set('field.records', REC); fresh.push(`${two() && id !== 'rope' ? `${N.who(who)} ` : ''}${INFO[id].name} ${showBest(id, v)}`);
}
let done = null; const tally = () => { if (done) return done; const w = day.win; if (!two() && !solo() && w === 0 && !aidUsed[0] && !beaten(settings.level)) { const b = [0, 1, 2].map(beaten); b[settings.level] = true; REC.beat = b; STORE.set('field.records', REC); fresh.push(`컴퓨터 ‘${LEVEL[settings.level]}’을 처음 이겼어요`); } return (done = { versus: two() ? N.versus('field', w) : '' }); };
function showResult() {
  if (game.state === 'result') return; const w = day.win, { versus } = tally(), one = solo(), [a, b] = day.score; game.state = 'result'; game.resultReal = realNow();
  $('resEyebrow').textContent = one ? 'WELL PLAYED!' : 'CLOSING CEREMONY'; $('resTitle').textContent = two() ? `${callOf(w)} ${one ? '승리!' : '우승!'}` : w === 0 ? (one ? '이겼어요!' : '청군 우승!') : '아쉽게 졌어요';
  $('resBody').innerHTML = `<table class="day-score"><thead><tr><th></th>${[0, 1].map(p => `<th class="s${p}"><i></i>${TEAM[p]} <em>${tagOf(p)}</em></th>`).join('')}</tr></thead><tbody>${day.log.map(l => `<tr><th>${INFO[l.id].name}</th>${[0, 1].map(p => `<td class="s${p}${l.win === p ? ' won' : ''}">${l.win === p && !one ? `<b>+${l.worth}</b>` : ''}<span>${l.note[p]}</span></td>`).join('')}</tr>`).join('')}</tbody>${one ? '' : `<tfoot><tr><th>모두</th><td class="${w ? '' : 'won'}">${a}점</td><td class="${w ? 'won' : ''}">${b}점</td></tr></tfoot>`}</table>${versus}`;
  const old = one ? (best(settings.play) ? `최고 기록 ${showBest(settings.play, best(settings.play))}` : '') : '', line = fresh.length ? `★ 새 기록! ${fresh.slice(-3).join(' · ')}` : old; $('resRecord').textContent = line; $('resRecord').classList.toggle('hidden', !line); $('resRecord').classList.toggle('new', fresh.length > 0);
  $('resHint').textContent = `${PADS.goText()} = 한 판 더`; $('result').classList.remove('hidden'); if (TOUR) TOUR.dress(PADS.goText()); HUD.show(false); if (fresh.length) sfx('jingle', true); if (N.stickers) N.stickers.look(true);
}
function syncMenu() {
  const on = (id, f) => document.querySelectorAll(`#${id} button`).forEach(b => b.classList.toggle('on', f(b))), put = (id, v) => { const el = $(id); if (el && el.textContent !== v) el.textContent = v; };
  on('modeRow', b => b.dataset.mode === settings.mode); on('lvRow', b => +b.dataset.lv === settings.level); on('playRow', b => b.dataset.play === settings.play); on('qRow', b => b.dataset.q === settings.quality); document.querySelectorAll('#lvRow button').forEach(b => { b.dataset.won = beaten(+b.dataset.lv) ? '1' : ''; b.title = beaten(+b.dataset.lv) ? '운동회에서 이긴 적이 있어요' : ''; }); $('lvRow').classList.toggle('hidden', two());
  const p = settings.play; put('playHint', p === 'day' ? '다섯 종목은 1점씩, 마지막 이어달리기는 2점 · 약 5분' : `${INFO[p].rule}${best(p) ? ` (최고 ${showBest(p, best(p))})` : ''}`); const list = ['dash', 'relay', 'rope'].filter(best); put('groundFact', list.length ? list.slice(0, 2).map(k => `${INFO[k].name} ${showBest(k, best(k))}`).join(' · ') : '청군 · 백군 · 여섯 종목'); $('sens').value = settings.sensitivity; put('sensV', settings.sensitivity.toFixed(2)); $('lat').value = settings.latencyMs; put('latV', settings.latencyMs + 'ms');
  for (const [id, k] of VOL) { $(id).value = Math.round(A.vol[k] * 100); $(id + 'V').textContent = Math.round(A.vol[k] * 100) + '%'; } $('gfxInfo').textContent = gfxInfoText(); renderSlots();
}

// ============================================================
// 그래픽 단계 · 화면 크기 · 그리기
// ============================================================
const Q = { high: { label: '높음', maxW: 1920, aa: true }, mid: { label: '보통', maxW: 1600, aa: true }, low: { label: '낮음', maxW: 1280, lite: true }, lowest: { label: '최저', maxW: 960, lite: true } };   // lite 풀과 구경꾼을 성기게
const gfx = { level: 'mid', autoLevel: PADS.tv ? 'low' : 'high', locked: false, pending: null, prevFps: 0, acc: 0, frames: 0, dispAcc: 0, dispFrames: 0, dispFps: 0, ignoreUntil: 0, note: '', infoT: 0, stall: 0 };
const GL = { ok: typeof THREE !== 'undefined' && !!SC, r: null, aa: null, lost: false, w: 1, h: 1, pr: 1 }, levelFor = q => (q === 'auto' ? gfx.autoLevel : Q[q] ? q : 'lowest'), NO3D = '3D를 켤 수 없어요 (크롬 설정 > 시스템 > 그래픽 가속 사용 켜기)';
function initRenderer(aa) {
  const canvas = document.createElement('canvas'); canvas.id = 'gl'; canvas.setAttribute('aria-label', '동물 운동회 화면'); let r;
  try { r = new THREE.WebGLRenderer({ canvas, antialias: aa, powerPreference: 'high-performance', stencil: true }); } catch (e) { console.warn('WebGL을 만들 수 없음', e); return false; }   // stencil: 그림자가 겹쳐도 두 번 어두워지지 않게
  if (GL.r) { try { GL.r.dispose(); GL.r.forceContextLoss(); } catch (e) { /* 무시 */ } } const prev = $('gl'); if (prev) prev.replaceWith(canvas); else $('fieldStage').prepend(canvas); r.setClearColor(0x9fd8f6, 1); GL.r = SC.renderer = r; GL.aa = aa; GL.lost = false;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (GL.r === r) GL.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { if (GL.r === r) GL.lost = false; }); return true;
}
function resize(force) {
  const lv = Q[gfx.level] || Q.mid, stage = $('fieldStage'), w = Math.max(1, (stage && stage.clientWidth) || window.innerWidth), h = Math.max(1, (stage && stage.clientHeight) || window.innerHeight), grown = stage && stage.getBoundingClientRect && stage.clientWidth && N.screen ? N.screen.rect(stage).width / stage.clientWidth : 1, dpr = (window.devicePixelRatio || 1) * clamp(grown || 1, 1, 2), pr = Math.max(0.25, Math.min(dpr, lv.maxW / w));
  HUD.resize(); if (force !== true && GL.w === w && GL.h === h && GL.pr === pr) return; GL.w = w; GL.h = h; GL.pr = pr; if (GL.r) { GL.r.setPixelRatio(pr); GL.r.setSize(w, h, false); }
}
function applyQuality(level) {
  if (!GL.ok) { gfx.note = NO3D; resize(); return; } const q = Q[level];
  if ((!GL.r || GL.aa !== !!q.aa) && !initRenderer(!!q.aa)) { GL.ok = false; gfx.note = NO3D; showWarn('이 컴퓨터에서 3D 그래픽을 켤 수 없어서 운동회를 할 수 없어요. 크롬 설정 > 시스템 > "그래픽 가속 사용"을 켜 주세요.'); return; }
  SC.init(!!q.lite); gfx.level = level; gfx.ignoreUntil = realNow() + 2.5; gfx.acc = gfx.frames = 0; resize(true);
}
function gfxInfoText() { const lv = Q[gfx.level] || Q.mid; let s = `지금 ${lv.label}${settings.quality === 'auto' ? ' (자동)' : ''} · ${Math.round(GL.w * GL.pr)}×${Math.round(GL.h * GL.pr)} · ${Math.round(gfx.dispFps || 0)}fps`; if (gfx.note) s += ` — ${gfx.note}`; return s; }
// 자동: 겨루는 중 2.5초마다 재서 47 미만이면 한 단계씩 낮춤 (낮춰도 그대로면 그래픽 탓이 아니라서 되돌림)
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
const V = { mode: 'demo', arm: [null, null], tilt: [null, null], human: [false, false], picks: settings.kids, pickAt: [-9, -9], ok: [false, false], two: true, win: 0, panel: false };   // 장면에 알려 주는 것 (scene.js의 V)
function sceneView() {
  V.mode = game.demo ? 'demo' : game.state === 'select' ? 'select' : game.step === 'final' ? 'final' : game.step === 'intro' ? 'intro' : 'play'; V.two = two(); V.picks = settings.kids; V.win = day ? day.win : 0; V.panel = game.state === 'result'; V.human = game.demo || !G ? [false, false] : G.human; for (const i of [0, 1]) { V.pickAt[i] = sel[i].at; V.ok[i] = sel[i].ready; V.arm[i] = null; }
  if (V.mode !== 'play' || !G || G.over) return; for (const p of [0, 1]) { if (!human(p)) continue; const jc = joyOf(p); if (!jc) continue; if (G.id === 'dash' || G.id === 'relay') V.arm[p] = M.arm(jc, realNow()); else if (G.id === 'gourd') V.arm[p] = M.throwArm(jc); }
}
function renderFrame(dt) { if (!GL.r || GL.lost || !SC.ready) return; const d = game.paused || demoHeld || (game.step === 'go' && game.thaw > 0 && !game.demo) ? 0 : dt; sceneView(); SC.step(d, G, V); SC.render(GL.w, GL.h); }
const tagAt = p => (SC && SC.ready ? SC.tag(p) : null), hudView = { score: shown, tag: tagAt, name: p => nameOf(runnerOf(p), p), human: [true, true], quiet: false };
function hudFrame() { if (!playing() || !G || !day || game.step === 'final') return; showKeys(); hudView.score = shown; hudView.human = G.human; hudView.quiet = game.step === 'intro' || game.step === 'won'; HUD.update(clock, G, hudView); }

// ============================================================
// 시작
// ============================================================
if (N.screen) N.screen.keys = [...GAME_KEYS, 'Escape'];
const toggleFull = () => { if (N.screen) N.screen.full(); };
window.addEventListener('beforeunload', e => { if (playing() && day && game.step !== 'final' && !(TOUR && TOUR.gone)) { e.preventDefault(); e.returnValue = ''; } });
function bindMenu() {
  const each = (id, f) => document.querySelectorAll(`#${id} button`).forEach(b => { b.onclick = () => { f(b); syncMenu(); saveSettings(); }; });
  each('modeRow', b => { settings.mode = b.dataset.mode; assignJoyCons(); }); each('lvRow', b => { settings.level = +b.dataset.lv; }); each('playRow', b => { settings.play = b.dataset.play; });
  each('qRow', b => { settings.quality = b.dataset.q; gfx.locked = false; gfx.pending = null; gfx.note = ''; if (settings.quality === 'auto') gfx.autoLevel = PADS.tv ? 'low' : 'high'; applyQuality(levelFor(settings.quality)); });
  $('sens').oninput = e => { settings.sensitivity = +e.target.value; JC.sensitivity = settings.sensitivity; syncMenu(); saveSettings(); }; $('lat').oninput = e => { settings.latencyMs = +e.target.value; syncMenu(); saveSettings(); };
  for (const [id, k] of VOL) { $(id).oninput = e => { sfxInit(); A.setVolume(k, e.target.value / 100); $(id + 'V').textContent = e.target.value + '%'; }; $(id).onchange = () => { if (k === 'sfx') sfx('bagHit', true, 2); else if (k === 'crowd') A.applause(0.35); }; }
  $('btnSwap').onclick = () => { JC.swapped = !JC.swapped; STORE.set('swapped', JC.swapped); assignJoyCons(); }; $('btnStart').onclick = openSelect; $('btnHome').onclick = () => { location.href = '../../index.html'; }; $('btnFull').onclick = toggleFull; $('btnResume').onclick = resume; $('btnQuit').onclick = toMenu; $('btnRestart').onclick = startGame; $('btnAgain').onclick = again; $('btnReselect').onclick = openSelect; $('btnMenu').onclick = toMenu; $('btnSelBack').onclick = toMenu;
  document.querySelectorAll('#select button[data-d]').forEach(b => { b.onclick = () => selMove(+b.dataset.p, +b.dataset.d, true); }); document.querySelectorAll('[data-help]').forEach(b => { b.onclick = () => toggleHelp(+b.dataset.p); }); for (const i of [0, 1]) $('selr' + i).onclick = () => selReady(i, !sel[i].ready); $('btnConnect').onclick = () => JC.connect(); $('fieldStage').addEventListener('click', () => { if (playing() && !game.paused && game.step !== 'go') onConfirm(); });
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
function build() { applyQuality(levelFor(settings.quality)); if (SC && SC.ready) { demoN = 0; makeDemo(); } const load = $('stageLoading'); if (load) load.classList.remove('on'); syncMenu(); if (TOUR) { openSelect(); TOUR.hello(); } requestAnimationFrame(frame); }
if (HEADLESS) { applyQuality('mid'); if (TOUR) { openSelect(); TOUR.hello(); } requestAnimationFrame(frame); } else { const load = $('stageLoading'); if (load) load.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(build)); }   // '세우는 중'부터 보여 준 뒤에 (느린 TV는 1초쯤)

// 시험용
window.__FD = { game, settings, sel, keys, hands, gfx, GL, Q, V, SC, INFO, IDS, SAYS, LEVEL, update, render: renderFrame, hudFrame, startGame, toMenu, openSelect, pause, resume, selMove, selReady, selBack, toggleHelp, onConfirm, resultWait, pauseWait, setDemoPaused, showResult, readInputs, press, setOk, rows, joyOf, renderPauseKeys, renderCard, updateSelectHints, applyQuality, autoStep, levelFor, best, beaten, aidUsed, lag, syncMenu, teams, makeDemo,
  get G() { return G; }, set G(v) { G = v; }, get day() { return day; }, get order() { return order; }, get shown() { return shown; }, get ok() { return ok; }, get REC() { return REC; }, get clock() { return clock; }, joycon: JC, setClock: f => { realNow = f; frameAt = f(); } };
})();
