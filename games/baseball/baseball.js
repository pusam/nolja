/* ============================================================
 * 별밤 야구 — 조이콘을 방망이처럼 휘두르고 공을 던지듯 뿌리는 야구 (1~2인, 한 화면을 같이 봄)
 *  - 한 판 승부: 한 사람이 치면 다른 사람이 던짐 (혼자면 컴퓨터 팀과) · 둘이 한 팀: 타자가 바뀔 때마다 번갈아 치고 던져서 컴퓨터 팀과 · 홈런 더비: 번갈아 치며 점수 겨루기
 *  - 수비와 주루는 저절로. 사람은 치기와 던지기만
 *  - 이 파일: 경기 흐름(메뉴 → 주장 고르기 → 경기 → 결과) · 입력(조이콘 1:1 · 패드 · 키보드) · 소리와 글씨 · 기록 · 그림 단계 조절
 *    규칙 rules.js(공 하나하나) · play.js(수비와 주루) · ball.js(공) · 선수 cast.js · kids.js · 야구장 park.js · 장면 scene.js · 화면 글자 hud.js · 로비 baseball-ui.js
 *  - 공용 모듈: shared/store.js · audio.js · joycon.js · pads.js · couch.js · 그림 도구 games/neon/gfx.js
 * ============================================================ */
(() => {
'use strict';
const N = window.Nolja, BB = window.BB, JC = N.joycon, PADS = N.pads, COUCH = N.couch, A = N.audio, STORE = N.store;
const { KIDS, TEAMS, lineup, nameOf, handOf, Game, ball: BL } = BB, HUD = BB.hud, HEADLESS = !!window.__BB_HEADLESS, SC = HEADLESS ? null : BB.scene || null;   // HEADLESS: 시험용 (그림 없이)
const $ = id => document.getElementById(id), { clamp, lerp, gauss, show: metres } = BL, mod = (a, n) => ((a % n) + n) % n, wrap = a => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

// ---------- 설정 ----------
const P0 = N.prefs(), settings = {
  mode: STORE.get('baseball.mode', '2p'),          // '2p' 둘이 · '1p' 혼자
  play: STORE.get('baseball.play', 'match'),       // 'match' 한 판 승부 · 'derby' 홈런 더비 · 'team' 둘이 한 팀 (둘이 할 때만. 혼자면 한 판 승부)
  level: STORE.get('baseball.level', 1),           // 컴퓨터 실력: 0 쉬움 · 1 보통 · 2 어려움
  innings: STORE.get('baseball.innings', 3),
  balls: STORE.get('baseball.balls', 10),          // 더비에서 한 사람이 치는 공
  kids: STORE.get('baseball.kids', [0, 1]),        // P1·P2가 고른 주장
  help: STORE.get('baseball.help', [false, false]),// 아이 도움: 때를 넉넉하게 봐 주고, 여러 번 휘둘러도 되고, 던지면 늘 존 안으로
  ring: STORE.get('baseball.ring', true),          // 휘두를 때를 알려 주는 고리
  sensitivity: P0.sensitivity, latencyMs: P0.latencyMs, quality: P0.quality,   // 공용 (다른 게임과 같이 씀)
};
const SHARED = ['sensitivity', 'latencyMs', 'quality'], whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b, pair = (v, ok, d) => (Array.isArray(v) && v.length === 2 && v.every(ok) ? v : d);
if (!['2p', '1p'].includes(settings.mode)) settings.mode = '2p';
if (!['match', 'derby', 'team'].includes(settings.play)) settings.play = 'match';
if (!whole(settings.level, 0, 2)) settings.level = 1;
if (![1, 3, 5].includes(settings.innings)) settings.innings = 3;
if (![5, 10, 20].includes(settings.balls)) settings.balls = 10;
settings.kids = pair(settings.kids, v => whole(v, 0, KIDS.length - 1), [0, 1]); settings.help = pair(settings.help, () => true, [false, false]).map(v => !!v); settings.ring = settings.ring !== false;
const saveSettings = () => { for (const k in settings) STORE.set(SHARED.includes(k) ? k : 'baseball.' + k, settings[k]); };
const TOUR = N.cup && N.cup.enter('baseball', settings, k => 'baseball.' + k);   // 놀자컵으로 들어온 판이면 짧은 규칙으로 (평소 설정은 그대로), 아니면 null (shared/cup.js)

// ---------- 경기 상태 ----------
const game = { state: 'play', demo: true, paused: false, told: false, flow: 1, slow: 0, miss: [0, 0] };   // state play(경기 · 시범) · select · result · flow 시간이 흐르는 빠르기 (맞는 순간 잠깐 느리게)
let G = null, clock = 0, frameAt = 0, demoHeld = false, pausedAt = 0, pauseHold = 1;   // G rules.js의 경기 · frameAt 마지막으로 시간을 보낸 때 (그 뒤에 온 입력은 그만큼 더 늦은 것)
let realNow = () => performance.now() / 1000;
const two = () => settings.mode === '2p', team = () => two() && settings.play === 'team', duel = () => two() && !team(), playing = () => !game.demo && game.state === 'play', live = () => playing() && !game.paused && !!G && G.ph !== 'over', lone = () => !duel() && !!G && !game.demo && G.pitHuman >= 0;   // team 둘이 한 팀 · duel 둘이 겨룸 · lone 컴퓨터 타자에게 던지는 중 (투수 뒤에서 봄)
const setDemoPaused = on => { demoHeld = !!on && game.demo && !game.paused; return demoHeld; };
const lag = () => settings.latencyMs / 1000 + clamp((1 / (gfx.dispFps || 60) - 1 / 60) * 1.5, 0, 0.15);   // 화면과 무선이 늦는 만큼

function makeGame() {
  const demo = game.demo, solo = !two(), us = !demo && team(), derby = !demo && settings.play === 'derby', pick = not => { let k; do k = Math.floor(Math.random() * KIDS.length); while (k === not); return k; };
  const a = demo ? pick(-1) : settings.kids[0], b = demo || solo ? pick(a) : settings.kids[1];
  G = new Game({ mode: derby ? 'derby' : 'match', innings: demo ? 9 : settings.innings, balls: settings.balls, level: settings.level, help: settings.help, demo, sides: us ? [{ both: true, order: [a, b, ...lineup(a).filter(k => k !== a && k !== b)] }, { human: -1, order: lineup(pick(a)) }] : [{ human: demo ? -1 : 0, order: lineup(a) }, { human: demo || solo ? -1 : 1, order: lineup(b), off: derby && solo }] });
  G.beforeCall = () => settleSwing(true); done = null; if (demo) G.introT = 0.1; game.flow = 1; game.slow = 0; game.miss = [0, 0]; game.seen = null; game.behind = [false, false]; if (SC && SC.ready) { SC.cast(G.sides.map(s => s.order)); drawBoard(); }
}
const teamOf = s => TEAMS[s].name, tagOf = s => (G.sides[s].both ? `${N.who(0)} · ${N.who(1)}` : G.sides[s].human >= 0 ? N.who(G.sides[s].human) : 'CPU');
function drawBoard() {   // 외야의 전광판
  if (!SC || !SC.ready) return; if (game.demo) { SC.board({ big: '별밤 야구', sub: 'STARLIGHT BASEBALL' }); return; }
  const rows = G.sides.map((s, i) => ({ name: teamOf(i), color: TEAMS[i].color, line: G.derby ? [] : G.line[i].slice(), text: G.derby ? `남은 공 ${G.each - G.used[i]}개` : '', sum: G.score[i], on: i === G.bat, off: s.off })).filter(r => !r.off);
  SC.board({ title: G.derby ? '홈런 더비' : `별밤 야구 · ${G.inn}회 ${G.half ? '말' : '초'}`, cols: G.derby ? 0 : Math.max(G.innings, G.inn), inn: G.inn, rows, note: G.derby && G.golden ? '마지막은 황금 공! 점수 두 배' : '' });
}

// ---------- 매 장면 ----------
function update(dt) {
  dt = clamp(dt, 0, 0.1); readInputs(); pollJoys(dt); syncSound();
  if (!game.paused && !demoHeld) {
    clock += dt;
    if (game.state === 'select') { if (selStartAt && clock >= selStartAt) startGame(); }
    else if (game.state === 'play' && G) {
      if (game.slow > 0) { game.slow -= dt; if (game.slow <= 0) game.flow = 1; }
      G.lag = lag(); if (live()) { runArm(); settleSwing(); } G.update(dt * game.flow); for (const e of G.ev.splice(0)) react(e);
      if (G.ph === 'over' && G.pt > (game.demo ? 3 : 3.6)) { if (game.demo) makeGame(); else showResult(); }
    }
  }
  frameAt = realNow();
}

// ---------- 일어난 일 → 글씨 · 소리 · 떨림 ----------
const stick = (id, p, both) => { if (p >= 0 && !game.demo && N.stickers) N.stickers.give(id, two() && !both ? p : -1); };   // 스티커북 (shared/stickers.js): 처음 해낸 것만 한 번 알림
function stickCall(e, bp, pp) {   // 판정이 날 때: 안타 · 홈런 · 삼진 · 병살
  const r = G.last !== game.seen ? G.last : null; game.seen = G.last;
  if (r) { if (r.hit) stick('s-hit', bp); if (r.kind === 'hr') { stick('s-homer', bp); if (r.runs.length === 4) stick('s-slam', bp); } if (r.outs >= 2) stick('s-double', pp); } else if (e.cls === 'out' && e.text.startsWith('삼진')) stick('s-out', pp);
  if (G.derby && e.cls === 'hr') { stick('s-homer', bp); if (G.stat[G.bat].hr >= 5) stick('s-derby', bp); }
}
let shouted = false;   // 이번 공에서 심판이 벌써 "아웃!"을 외쳤나 (수비가 잡은 순간 외쳤으면 판정 글씨 때 또 외치지 않게)
const rumble = (p, amp, ms) => { if (!game.demo && (p === 0 || p === 1)) { JC.rumble(from(p), amp, ms); PADS.rumble(from(p), amp, ms); } };
function react(e) {
  if (SC) SC.event(e, G); if (game.demo) return; const bp = G.batHuman, pp = G.pitHuman, k = e.k;
  if (k === 'pitch') { shouted = false; sfx('pitchOut', clamp((e.kph - 70) / 90, 0, 1)); HUD.pitch(e.name, e.kph, e.kind, clock); if (pp >= 0) { known.pit[pp]++; rumble(pp, 0.3, 70); } }
  else if (k === 'mitt') { sfx('mitt', clamp((e.kph - 70) / 90, 0.15, 1)); if (e.swung && bp >= 0) { rumble(bp, 0.18, 60); missed(bp); } }
  else if (k === 'swing') { sfx('swish', e.pow); if (!e.free && bp >= 0) HUD.timing(G.sw.dt / G.win, clock); }
  else if (k === 'hit') {
    const over = !e.foul && G.fly && G.fly.hr >= 0; sfx('bat', e.q, { sweet: e.sweet, foul: e.foul }); if (bp >= 0) { rumble(bp, e.sweet ? 0.95 : e.foul ? 0.3 : 0.6, e.sweet ? 220 : 110); game.miss[bp] = 0; if (!e.foul) known.bat[bp]++; }
    game.flow = 0.08; game.slow = over ? 0.17 : e.sweet ? 0.12 : e.foul ? 0.03 : 0.06; if (over || G.fly && !e.foul && G.fly.top > 12) sfx('ooh');   // 맞는 순간을 잠깐 붙잡음
  } else if (k === 'p:land') sfx('bounce', Math.hypot(e.x, e.y) < 40 ? 7 : 4); else if (k === 'p:wall') { sfx('wallHit'); if (bp >= 0) rumble(bp, 0.3, 90); }
  else if (k === 'p:hr') { sfx('jingle', true); sfx('cheer', 3.4); if (bp >= 0) rumble(bp, 0.8, 420); }
  else if (k === 'p:catch') { sfx('mitt', 0.5); if (bp >= 0 && pp < 0) sfx('groan'); else sfx('applause', 0.4); } else if (k === 'p:pick') sfx('mitt', 0.25); else if (k === 'p:throw') sfx('throw'); else if (k === 'p:drop') sfx('plop');
  else if (k === 'p:safe') { sfx('slide'); sfx('umpire', 'safe'); sfx('applause', 0.5); } else if (k === 'p:out') { if (e.how !== 'fly') sfx('mitt', 0.45); sfx('umpire', 'out'); shouted = true; } else if (k === 'lamp') sfx('itemBox');
  else if (k === 'score') { for (const i of [0, 1]) if (G.score[i] < G.score[1 - i]) game.behind[i] = true; sfx('point'); if (!G.derby) sfx('cheer', 1.6); drawBoard(); } else if (k === 'batter') { drawBoard(); if (G.duo) myTurn(); }
  else if (k === 'call') {
    stickCall(e, bp, pp);
    if (G.derby) drawBoard();
    HUD.call(e.text, e.sub, e.cls, Math.max(0.7, e.sec - 0.15), clock); if (e.cls === 'strike' || e.cls === 'ball' || e.cls === 'out' && !shouted) sfx('umpire', e.cls); if (e.cls === 'out') { if (bp >= 0 && pp < 0) sfx('groan'); } else if (e.cls === 'good') sfx('applause', 0.45);
  } else if (k === 'swap') {
    drawBoard(); sfx('organ'); const s = e.side, now = `${G.inn}회 ${G.half ? '말' : '초'}`, sub = G.derby ? `${lend >= 0 ? '컨트롤러를 건네주세요 · ' : ''}남은 공 ${G.each - G.used[s]}개` : e.extra ? `연장 ${now} · 2루에 주자를 두고 시작해요` : e.mercy ? `${now} · 5점을 내서 공수 교대!` : `${now} · ${teamOf(s)} 공격`;
    HUD.big(duel() ? `${N.who(s, '이', '가')} 칠 차례!` : s === 0 ? '우리가 칠 차례!' : '우리가 던질 차례!', sub, 's' + s, 2.1, clock);
  } else if (k === 'over') {
    tally(); if (N.stickers) N.stickers.look(true); if (!G.derby && e.win >= 0 && game.behind[e.win]) stick('s-back', G.sides[e.win].human, G.duo); if (!G.derby && e.win >= 0) { const w = G.sides[e.win].human; if (G.duo) stick('s-duo', w, true); if (!G.score[1 - e.win]) stick('s-zero', w, G.duo); } drawBoard(); const lost = !duel() && G.over.win === 1; HUD.big(e.how === '끝내기' && !lost ? '끝내기 승리!' : '경기 끝!', G.sides[1].off ? `${G.score[0]}점` : `${G.score[0]} : ${G.score[1]}`, 'end', 3.6, clock);
    if (lost) { sfx('groan'); sfx('applause', 0.5); } else { sfx('jingle', e.win >= 0); sfx('cheer', 3); }
  }
}
let upAt = -1;   // 둘이 한 팀: 바로 앞에 하던 사람
function myTurn() {   // 타자가 바뀔 때마다 이번엔 누구 차례인지. 컨트롤러가 하나뿐이면 건네받을 틈도
  const p = G.sides[0].human, name = nameOf(G.bat ? G.hurler : G.who, 0), end = (name.charCodeAt(name.length - 1) - 0xac00) % 28 ? '이' : '가', give = lend >= 0 && p !== (upAt < 0 ? lend : upAt); upAt = p;
  if (give && !G.bat) G.waitP = 3.2; HUD.big(`${N.who(p)} 차례!`, `${name}${end} ${G.bat ? '던져요' : '쳐요'}${give ? ' · 컨트롤러를 건네주세요' : ''}`, 's' + p, give ? 2.2 : 1.4, clock); sfx('ready'); rumble(p, 0.3, 90);
}
function missed(p) {   // 헛스윙이 여섯 번 이어지면 '아이 도움'이 있다고 한 번 알려 줌
  if (++game.miss[p] < 6 || game.told || settings.help[p]) return; game.told = true; const say = COUCH ? COUCH.toast : HUD.toast; say(two() ? `${N.who(p, '이', '가')} 어려워하면 잠깐 멈추고 ‘아이 도움’을 켜 주세요` : '어려우면 잠깐 멈추고 ‘아이 도움’을 켜 보세요', 7000);
}

// ---------- 소리 ----------
const sfxInit = () => A.init(), sfx = (name, ...a) => { if (A[name]) A[name](...a); }, snd = { music: undefined, crowd: false }, VOL = [['volMusic', 'music'], ['volSfx', 'sfx'], ['volCrowd', 'crowd']];
function syncSound() {
  if (!A.ctx) return; const on = playing() && !game.paused, m = on ? 'baseball' : menuOpen() || selectOpen() || resultOpen() ? 'starlight' : null;
  if (m !== snd.music) { snd.music = m; if (m) A.music(true, m); else A.music(false); } if (on !== snd.crowd) { snd.crowd = on; if (A.ambience) A.ambience(on); if (A.nature) A.nature(on ? 'night' : null); }
}

// ============================================================
// 입력 — 키보드 · 게임패드 · 조이콘(방망이와 공을 든 손을 1:1로)
// ============================================================
//  치기: 아무 단추나 휘두르기 (위로 밀면 높이, 아래로 밀면 낮게) · 던지기: 단추마다 다른 공, 누르고 있을수록 빠르게, 떼면 던짐 (스틱 = 노리는 자리)
const keys = new Set(), hands = [0, 1].map(() => ({ x: 0, y: 0, hold: new Set() }));   // hands: 사람마다 지금 스틱 방향과 누르고 있는 공 종류
const KB = [
  { left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'], fast: ['Space'], slow: ['KeyE'], curve: ['KeyQ'], drop: ['KeyR'] },
  { left: ['ArrowLeft', 'KeyJ'], right: ['ArrowRight', 'KeyL'], up: ['ArrowUp', 'KeyI'], down: ['ArrowDown', 'KeyK'], fast: ['Slash', 'ShiftRight', 'KeyU'], slow: ['Period', 'KeyO'], curve: ['Comma', 'KeyY'], drop: ['KeyM', 'KeyP'] },
], KINDS = ['fast', 'slow', 'curve', 'drop'];
const GAME_KEYS = new Set(KB.flatMap(m => Object.values(m).flat())), KEYOF = {}; KB.forEach((m, i) => Object.entries(m).forEach(([k, l]) => l.forEach(c => { KEYOF[c] = [i, k]; })));
const PADKIND = ['fast', 'slow', 'curve', 'drop', 'slow', 'fast', 'drop', 'curve'];   // 0 A 빠른 공 · 1 B 느린 공 · 2 X 휘는 공 · 3 Y 떨어지는 공 · 4 L · 5 R · 6 ZL · 7 ZR
const padPrev = {}, padSel = {}, known = { bat: [0, 0], pit: [0, 0] };
// 둘이 번갈아 하는 판(더비 · 한 팀)인데 컨트롤러가 하나뿐이면 건네며 함께 씀: 주장을 고를 때는 먼저 고른 사람이 준비한 다음부터, 경기에서는 지금 치거나 던지는 사람 것. 키보드를 쓰는 사람은 제 것이 있는 셈
let lend = -1; const typed = [false, false], gear = p => !!PADS.mine(p) || JC.list.some(j => j.ok && !j.quiet && j.player === p);   // lend: 그 하나뿐인 컨트롤러의 자리 (아니면 -1)
const findLend = () => { lend = -1; if (two() && settings.play !== 'match' && (selectOpen() || playing())) for (const p of [0, 1]) if (!typed[1 - p] && gear(p) && !gear(1 - p)) lend = p; };
const from = p => (lend >= 0 ? lend : p), turn = p => (p === lend && (selectOpen() ? sel[p].ready && !sel[1 - p].ready : live() && (G.batHuman === 1 - p || G.pitHuman === 1 - p)) ? 1 - p : p);   // from: p가 지금 쓰는 컨트롤러의 자리 · turn: 자리 p의 컨트롤러가 지금 누구 것인가
const backTo = (seat, p) => selBack(p !== seat && !sel[p].ready ? seat : p);   // 뒤로: 아직 안 고른 사람 차례면 먼저 고른 사람의 준비를 풂
function readInputs() {
  const any = l => l.some(c => keys.has(c)), now = realNow(); findLend();
  for (const p of [0, 1]) { const h = hands[p]; h.x = h.y = 0; h.hold.clear(); for (const m of two() ? [KB[p]] : p ? [] : KB) { if (any(m.left)) h.x -= 0.66; if (any(m.right)) h.x += 0.66; if (any(m.up)) h.y += 0.66; if (any(m.down)) h.y -= 0.66; for (const k of KINDS) if (any(m[k])) h.hold.add(k); } }
  for (const gp of PADS.frame()) {
    const pi = turn(gp.player), on = gp.buttons.map(b => b.pressed), prev = padPrev[gp.index] || [], [ax, ay] = gp.axes, rise = i => on[i] && !prev[i]; padPrev[gp.index] = on; if (COUCH && COUCH.pad(gp)) continue;
    if (selectOpen()) {
      const st = padSel[gp.index] || {}, dir = { l: on[14] || ax < -0.6, r: on[15] || ax > 0.6 }; if (dir.l && !st.l) selMove(pi, -1); if (dir.r && !st.r) selMove(pi, 1); padSel[gp.index] = dir;
      if (rise(0) || rise(9) || rise(5) || rise(7)) selReady(pi, true); if (rise(1)) backTo(gp.player, pi); if (rise(2) || rise(3)) toggleHelp(pi); continue;
    }
    if (rise(9) && playing() && !game.paused) { pause(); continue; } if ((rise(0) || rise(9)) && (menuOpen() || resultOpen() || game.paused)) { onConfirm(); continue; } if (!playing() || game.paused) continue;
    const h = hands[pi], x = on[14] ? -1 : on[15] ? 1 : Math.abs(ax) > 0.2 ? ax : 0, y = on[12] ? 1 : on[13] ? -1 : Math.abs(ay) > 0.2 ? -ay : 0; if (Math.abs(x) > Math.abs(h.x)) h.x = x; if (Math.abs(y) > Math.abs(h.y)) h.y = y;
    const ago = i => (gp.buttons[i] && gp.buttons[i].ago) || 0; if (gp.known === false) { const i = on.findIndex((b, i) => b && !prev[i] && i < 12); if (i >= 0) act(pi, 'fast', now - ago(i)); if (on.some((b, i) => b && i < 12)) h.hold.add('fast'); continue; }
    for (let i = 0; i < 8; i++) { if (on[i]) h.hold.add(PADKIND[i]); if (rise(i)) act(pi, PADKIND[i], now - ago(i)); }
  }
}
// 단추 하나 누름: 치는 사람이면 휘두르기, 던지는 사람이면 던질 준비, 기다리는 장면이면 넘기기
function act(p, kind, at) {
  if (!live()) { if (playing() && !game.paused) onConfirm(); return; } const skipped = ['call', 'swap', 'intro', 'play'].includes(G.ph) && G.skip(); if (skipped && G.pitHuman !== p) return;
  if (G.batHuman === p) swing(p, { at, pow: 0.86, loft: hands[p].y }); else if (G.pitHuman === p) Object.assign(arm, { want: kind, wantAt: at, by: p, keep: skipped });   // keep: 글씨를 넘긴 누름. 톡 눌렀으면 넘기기만, 계속 누르고 있으면 다음 공
}
const REACH = 0.1;   // 단추를 누르고 방망이가 공에 닿을 때까지
let pend = null;   // 조이콘: 방망이를 내리기만 한 것 같아서 잠깐 두고 보는 스윙. 이어서 휘두르면 그걸로 바꾸고, 공이 올 때까지 아무것도 없으면 이걸로 셈
function swing(p, o) {
  if (!live() || G.batHuman !== p) return; const joy = !!o.live, lead = o.at - frameAt + (joy ? 0 : REACH) - lag(), loft = joy ? o.loft : clamp((G.derby ? 0.45 : 0.12) + o.loft * 0.62, -0.7, 1);
  if (G.ph !== 'fly' || G.sw) { if (joy) { if (o.pow > 0.6) sfx('swish', o.pow); } else G.swing({ pow: o.pow, loft }); return; }   // 연습 스윙. 조이콘은 방망이가 벌써 손을 따라가고 있어서 소리만
  const dt = G.ft + lead - G.pit.T, early = -G.win * BL.MISS;   // dt 공이 닿는 때보다 얼마나 늦었나 (초) · early 이보다 이르면 맞을 수 없음
  if (joy) {   // 치려고 뒤로 뺀 것 · 방망이를 까딱인 것은 안 셈. 어깨에서 내리기만 한 것은 두고 봄
    const again = () => { o.jc.cool = 0; }; if (dt < -0.34 || dt < -0.12 && (o.what === 'back' || o.what === 'new') || dt < early && o.soft) { again(); if (o.pow > 0.7 && o.what !== 'back') G.tried = true; return; } if (dt < -0.05 && o.what === 'drop') { again(); pend = { pit: G.pit, dt, pow: o.pow, loft, jc: o.jc }; return; } pend = null;
  }
  if (G.aided && dt < early) { G.tried = true; if (joy) o.jc.cool = 0; else G.say('swing', { free: true, pow: o.pow }); return; }   // 아이 도움: 너무 이른 건 안 세서 여러 번 휘둘러도 됨
  G.swing({ lead, pow: o.pow, loft, live: joy });
}
function settleSwing(now) {   // now: 곧 판정이라 더는 못 기다림. 그 전에라도 손이 멈췄으면(이어지는 스윙이 없으면) 내려친 그것이 스윙
  if (!pend) return; if (G.ph !== 'fly' || G.sw || G.pit !== pend.pit) { pend = null; return; } const j = pend.jc, still = j && !j.swinging && j.motion && !j.motion.active; if (!now && !still) return;
  const q = pend; pend = null; if (q.pow > 0.62 && (!G.aided || q.dt > -G.win * BL.MISS)) G.swing({ lead: q.dt + G.pit.T - G.ft, pow: q.pow, loft: q.loft, live: true });
}

// ---------- 던지기 ----------
const arm = { on: false, kind: 'fast', want: null, wantAt: -9, by: -1, keep: false, t0: 0, joy: null, back: null };   // joy: 조이콘으로 던지는 중 · back: 팔을 뒤로 뺀 때와 세기
const holdPow = s => 0.45 + 0.55 * clamp((s - 0.08) / 0.8, 0, 1);
function target(p) {   // 스틱 → 노리는 자리. 투수 뒤에서 보면 좌우가 뒤집힘. 아무 데도 안 노리면 가운데 언저리로
  const h = hands[p], side = lone() ? -1 : 1, far = Math.hypot(h.x, h.y) > 0.15; return { x: far ? h.x * 0.4 * side : gauss(Math.random) * 0.12, h: 0.77 + (far ? h.y * 0.46 : gauss(Math.random) * 0.13), far };
}
const flavor = (kind, x) => (kind !== 'curve' ? kind : (Math.abs(x) > 0.08 ? x > 0 : Math.random() < 0.5) ? 'right' : 'left');
function letGo(p, kind, pow, delay) { const t = target(p); G.release({ kind: flavor(kind, t.x), pow, x: t.x, h: t.h, delay }); arm.on = false; arm.joy = arm.back = null; HUD.gauge(null); }
function runArm() {
  const p = G.pitHuman, now = realNow(); if (p < 0) { arm.on = false; arm.want = arm.joy = null; return; } const h = hands[p];
  if (!arm.on) {
    if (arm.want && (arm.by !== p || !h.hold.has(arm.want) && (arm.keep || now - arm.wantAt > 0.5))) arm.want = null; if (!arm.want || !G.canPitch) return;
    Object.assign(arm, { on: true, kind: arm.want, want: null, t0: now, joy: null, back: null }); G.windup(arm.kind === 'curve' ? 'right' : arm.kind); return;
  }
  if (G.ph !== 'wind' || G.wind.out) { arm.on = false; arm.joy = arm.back = null; HUD.gauge(null); return; } const held = now - arm.t0;
  if (arm.joy) { if (arm.back && now - arm.back.at > 0.7) letGo(p, joyKind(arm.joy), 0.4 + 0.6 * arm.back.pow, 0.08); else if (held > 8) letGo(p, 'fast', 0.4, 0.3); return; }   // 뒤로 뺀 줄 알았는데 이어지는 동작이 없으면 그게 던진 것 (아래로 던지는 아이)
  HUD.gauge(holdPow(held)); if (!h.hold.has(arm.kind) || held > 1.6) letGo(p, arm.kind, holdPow(held), 0.3);
}

// ---------- 조이콘: 화면 속 방망이와 팔이 손을 그대로 따라감 ----------
//  jc.bbYaw: TV 쪽(투수 쪽)이 세상 어느 방향인가. 메뉴와 던질 때는 가만히 가리키는 쪽, 칠 때는 휘두른 순간 방망이가 뻗은 쪽(= 몸이 보는 쪽)에서 직각으로 알아냄
const LV = { A: { x: 0, y: 0, z: 0 }, W: { x: 0, y: 0, z: 0 } }, B = JC.BTN, FACE = B.Y | B.X | B.B | B.A | B.DOWN | B.UP | B.RIGHT | B.LEFT, TURN = Math.PI / 2;
const grip = [0, 1].map(() => ({ side: 0, sum: 0 }));   // 사람마다 치는 쪽: 1 오른손 · -1 왼손 (조이콘을 휘두른 방향으로 앎. 0은 아직 모름) · sum 요즘 휘두른 쪽 (세게 휘두른 것일수록 많이 침: 뒤로 뺄 때보다 칠 때가 세니까)
const joyOf = p => { const mine = JC.list.filter(j => j.ok && j.q && turn(j.player) === p && !JC.laid(j, PADS.usedAt(j.player))); return mine.sort((a, b) => (b.lastSwingT || 0) - (a.lastSwingT || 0))[0] || null; };
const joyKind = jc => { const h = jc.hold || 0; return h & B.TRIGGER ? 'curve' : h & B.SHOULDER ? 'slow' : h & FACE ? 'drop' : 'fast'; };
const sideOf = s => G.sides[s].human, batting = p => live() && G.batHuman === p;
function body(v, yaw) { const c = Math.cos(yaw), s = Math.sin(yaw); return [-(v.x * s - v.y * c), v.z, v.x * c + v.y * s]; }   // 세상 → 몸 기준 (왼쪽, 위, 앞)
function pollJoys(dt) {
  pollJoySelect(); for (const jc of JC.list) {
    if (!jc.ok) continue; const p = turn(jc.player), bat = batting(p); jc.soft = bat && ['wind', 'fly'].includes(G.ph) ? 0.6 : live() && G.pitHuman === p ? 0.75 : 1; if (!jc.q) continue;
    if (live() && G.pitHuman === p && jc.stick) { const { x, y } = JC.stickAxes(jc), h = hands[p]; if (Math.abs(x) > Math.max(0.25, Math.abs(h.x))) h.x = x; if (Math.abs(y) > Math.max(0.25, Math.abs(h.y))) h.y = y; }
    const tip = JC.tipWorld(jc, LV.A), flat = Math.hypot(tip.x, tip.y), yaw = Math.atan2(tip.y, tip.x), w = JC.rateWorld(jc, LV.W); if (jc.bbYaw === undefined) jc.bbYaw = flat > 0.2 ? yaw : 0; if (bat || live() && G.pitHuman !== p) { jc.bbQuiet = 0; continue; }   // 방망이를 메고 있으면 뒤를 가리키니까
    if (flat <= 0.35 || Math.hypot(w.x, w.y, w.z) >= 1.5) { jc.bbQuiet = 0; continue; } if (!jc.bbOk) { if ((jc.bbQuiet = (jc.bbQuiet || 0) + dt) > 0.4) { jc.bbOk = true; jc.bbYaw = yaw; } continue; }
    const d = wrap(yaw - jc.bbYaw); jc.bbYaw += d * Math.min(1, dt / (Math.abs(d) < 0.9 ? 0.8 : 3));
  }
  for (const s of [0, 1]) { const p = G ? sideOf(s) : -1; if (p >= 0 && !game.demo && (grip[p].side || G.duo) && G.hands[s] !== grip[p].side && ['intro', 'set', 'call', 'swap'].includes(G.ph)) G.hands[s] = grip[p].side; }   // 치는 쪽은 공이 날아오지 않을 때만 바꿈
}
function readSwing(p, jc, t, pow) {   // 방금 휘두른 것이 무엇인가: 'swing' 친 것 · 'back' 반대로 간 것(뒤로 뺌) · 'drop' 내려온 것 · 'new' 처음 휘두른 것이라 아직 모름. 휘두른 쪽으로 오른손·왼손을, 가장 빨랐던 순간의 방망이로 TV 쪽을 알아냄. rise 그때 방망이 끝이 올라가던 기울기
  const side = jc.lastSide === 'fh' ? 1 : jc.lastSide === 'bh' ? -1 : 0, path = jc.lastPath || 0, g = grip[p], was = g.side; if (!jc.q) return { what: Math.abs(path) > 0.6 ? 'drop' : 'swing', rise: path };
  const T = JC.tipWorld(jc, LV.A), W = JC.rateWorld(jc, LV.W), vx = W.y * T.z - W.z * T.y, vy = W.z * T.x - W.x * T.z, vz = W.x * T.y - W.y * T.x, rise = vz / (Math.hypot(vx, vy, vz) || 1); if (!side || Math.abs(path) > 0.6) return { what: 'drop', rise };
  g.sum = clamp(g.sum * 0.7 + side * pow, -1.2, 1.2); if (Math.abs(g.sum) > 0.15) g.side = g.sum > 0 ? 1 : -1; const now = realNow();
  if (side === g.side && pow > 0.1 && Math.hypot(T.x, T.y) > 0.5) { const d = wrap(Math.atan2(T.y, T.x) - W.z * clamp(now - t, 0, 0.05) + side * TURN - (jc.bbYaw || 0)), n = jc.bbHits = (jc.bbHits || 0) + 1; jc.bbYaw = wrap((jc.bbYaw || 0) + d * (n === 1 ? 1 : n === 2 ? 0.5 : 0.3)); jc.bbOk = true; }
  return { what: !was ? 'new' : side === was || side === g.side ? 'swing' : 'back', rise };
}
const ahead = jc => { const v = body(JC.tipWorld(jc, LV.A), jc.bbYaw || 0); return v[2]; };
function joyStart(p, jc) {
  jc.bbF = jc.q ? ahead(jc) : 0; if (!live() || G.pitHuman !== p) return; if (G.canPitch) { G.windup(joyKind(jc) === 'curve' ? 'right' : joyKind(jc)); Object.assign(arm, { on: true, joy: jc, back: null, want: null, t0: realNow() }); }
}
function joySwing(p, pow, t, jc) {
  if (!live()) return; if (G.batHuman === p) { const s = readSwing(p, jc, t, pow); swing(p, { at: t, pow: 0.5 + 0.5 * pow, loft: clamp((G.derby ? 0.35 : 0.15) + s.rise * 2 + (jc.lastPath || 0) * 0.4, -0.7, 1), live: true, what: s.what, soft: pow < 0.15, jc }); return; }
  if (G.pitHuman !== p || !arm.on || arm.joy !== jc || G.ph !== 'wind' || G.wind.out) return; const back = jc.bbOk && jc.q ? ahead(jc) - jc.bbF < -0.12 : jc.lastPath > 0.35;
  if (back && !arm.back) { jc.cool = 0; arm.back = { at: realNow(), pow }; return; } letGo(p, joyKind(jc), 0.4 + 0.6 * pow, 0.08);   // 팔을 뒤로 뺀 건 넘기고 앞으로 뿌린 것만 던지기로
}
function assignJoyCons() { JC.single = !two(); JC.sensitivity = settings.sensitivity; JC.assign(); }
function onJoyButtons(seat, m, jc) {
  const pi = turn(seat); if (selectOpen()) { if (m & B.MINUS || (jc && JC.faceOf(jc, m).back)) backTo(seat, pi); else if (JC.isPrev(m)) selMove(pi, -1); else if (JC.isNext(m)) selMove(pi, 1); else selReady(pi, true); return; }
  if (playing() && !game.paused && m & (B.PLUS | B.MINUS)) { pause(); return; } onConfirm();
}
const jcSel = new Map();   // 주장 고르기: 조이콘 스틱 좌우로 고르고, 위아래로 밀면 아이 도움
function pollJoySelect() {
  if (!selectOpen()) { jcSel.clear(); return; } for (const jc of JC.list) {
    if (!jc.ok || !jc.stick) continue; const { x, y } = JC.stickAxes(jc), sx = x > 0.6 ? 1 : x < -0.6 ? -1 : 0, sy = Math.abs(y) > 0.7 && Math.abs(x) < 0.4, was = jcSel.get(jc) || { sx, sy: true };
    if (sx && sx !== was.sx) selMove(turn(jc.player), sx); if (sy && !was.sy) toggleHelp(turn(jc.player)); jcSel.set(jc, { sx, sy: sy || (!!was.sy && Math.abs(y) > 0.4) });
  }
}
JC.on('swingstart', (pi, t, jc) => joyStart(turn(pi), jc)); JC.on('swing', (pi, pow, t, jc) => joySwing(turn(pi), pow, t, jc)); JC.on('buttons', (pi, m, jc) => onJoyButtons(pi, m, jc)); JC.on('change', () => renderSlots());

const SELKEYS = { KeyA: [0, -1], KeyD: [0, 1], KeyW: [0, 0], Space: [0, 0], ArrowLeft: [1, -1], ArrowRight: [1, 1], ArrowUp: [1, 0], Slash: [1, 0], KeyJ: [1, -1], KeyL: [1, 1], KeyI: [1, 0] }, HELPKEYS = { KeyE: 0, KeyO: 1 };
window.addEventListener('keydown', e => {
  sfxInit(); keys.add(e.code); if (e.repeat) return; const mine = KEYOF[e.code]; if (mine) { const p = two() ? mine[0] : 0; PADS.keyed(p); typed[p] = true; }
  if (e.code === 'KeyF') { toggleFull(); return; } const enter = e.code === 'Enter' || e.code === 'NumpadEnter';
  if (selectOpen()) {
    if (e.code === 'Escape') { toMenu(); return; } if (enter) { e.preventDefault(); selReady(0, true); selReady(1, true); return; } if (e.code in HELPKEYS) { toggleHelp(two() ? HELPKEYS[e.code] : 0); return; }
    const m = SELKEYS[e.code]; if (m) { e.preventDefault(); const p = two() ? m[0] : 0; if (m[1]) selMove(p, m[1]); else selReady(p, !sel[p].ready); } return;
  }
  if (e.code === 'Escape') { if (game.paused) resume(); else if (resultOpen()) { if (!resultWait()) toMenu(); } else if (!game.demo) pause(); return; }
  if (enter) { e.preventDefault(); onConfirm(); return; } if (!playing()) return; if (GAME_KEYS.has(e.code) || e.ctrlKey) e.preventDefault();   // 경기 중엔 화면 스크롤·브라우저 단축키가 안 끼어들게
  if (mine && KINDS.includes(mine[1]) && !game.paused) act(two() ? mine[0] : 0, mine[1], e.timeStamp > 0 ? Math.min(realNow(), Math.max(realNow() - 0.2, e.timeStamp / 1000)) : realNow());
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// ============================================================
// 메뉴 · 주장 고르기 · 일시정지 · 결과
// ============================================================
const hideOverlays = (...ids) => { for (const id of ids) $(id).classList.add('hidden'); }, openOf = id => !$(id).classList.contains('hidden'), menuOpen = () => openOf('menu'), resultOpen = () => openOf('result'), selectOpen = () => openOf('select');
const sel = [{ ready: false, at: -9 }, { ready: false, at: -9 }], selCPU = i => !two() && i === 1; let selStartAt = 0;
function openSelect() {
  typed[0] = typed[1] = false; setDemoPaused(false); sfxInit(); apart(); saveSettings(); Object.assign(game, { demo: false, paused: false, state: 'select', told: false }); selStartAt = 0; hideOverlays('menu', 'result', 'pause'); $('select').classList.remove('hidden'); HUD.show(false); assignJoyCons();
  for (const i of [0, 1]) Object.assign(sel[i], { ready: selCPU(i), at: SC ? SC.t : 0 }); if (SC && SC.ready) SC.board({ big: '주장을 골라요', sub: settings.play === 'derby' ? '홈런 더비' : `${team() ? '둘이 한 팀 · ' : ''}${settings.innings}회 승부` }); renderSelect();
}
const mateSide = i => (team() ? 0 : i), apart = () => { if (team() && settings.kids[0] === settings.kids[1]) settings.kids[1] = mod(settings.kids[1] + 1, KIDS.length); };   // 둘이 한 팀이면 둘 다 달님 팀 옷 · 서로 다른 친구로
function selBack(i) { if (game.state !== 'select') return; if (sel[i].ready && !selCPU(i)) selReady(i, false); else if (!sel[1 - i].ready || selCPU(1 - i)) toMenu(); }
function selMove(i, d, force) { if (game.state !== 'select' || selCPU(i) || (sel[i].ready && !force)) return; do settings.kids[i] = mod(settings.kids[i] + d, KIDS.length); while (team() && settings.kids[i] === settings.kids[1 - i]); sel[i].ready = false; sel[i].at = SC ? SC.t : 0; selStartAt = 0; saveSettings(); sfx('tick'); renderSelect(); }
function selReady(i, on) { if (game.state !== 'select' || selCPU(i) || sel[i].ready === on) return; sel[i].ready = on; if (on) sfx('ready'); else selStartAt = 0; if (sel[0].ready && sel[1].ready && !selStartAt) selStartAt = clock + 1.1; renderSelect(); }
function toggleHelp(i) { if ((game.state !== 'select' && !game.paused) || selCPU(i)) return; settings.help[i] = !settings.help[i]; if (settings.help[i] && game.paused) aidUsed[i] = true; saveSettings(); sfx('tick'); renderHelp(); }
function renderHelp() { for (const i of [0, 1]) for (const id of ['selu', 'pauh']) { const b = $(id + i), on = settings.help[i]; b.textContent = `${id === 'pauh' ? `${N.who(i)} ` : ''}아이 도움 ${on ? '켬' : '끔'}`; if (id === 'selu') b.dataset.key = PADS.helpKey(i, 'EO'[i]); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); b.classList.toggle('hidden', selCPU(i)); } }
function selHint(i) {
  if (lend === 1 - i && !sel[lend].ready) return `${N.who(lend, '이', '가')} 준비하면 컨트롤러를 건네받아 골라요`; const { hold, pad } = PADS.grip(from(i)), derby = settings.play === 'derby'; if (hold === 'joy') return sel[i].ready ? (derby ? '조이콘을 방망이처럼 두 손으로 잡아요' : '칠 때는 방망이처럼, 던질 때는 공처럼 휘둘러요') : '스틱으로 고르기 · 위 버튼 준비 · 아래 버튼 뒤로';
  if (sel[i].ready) { const b = batRows(i), t = pitRows(i); return `치기 ${b[0][0]}${derby ? '' : ` · 던지기 ${t.slice(0, 2).map(r => `${r[0]} ${r[1]}`).join(' · ')}`}`; } if (pad) return PADS.padHint(pad); return PADS.keyHint(i === 0 ? '키보드 A·D로 고르고 W 준비' : '키보드 ←·→로 고르고 ↑ 준비');
}
function renderSelect() {
  $('selc1').classList.toggle('hidden', !two());
  for (const i of [0, 1]) {
    const n = settings.kids[i], K = KIDS[n]; $('seln' + i).textContent = nameOf(n, mateSide(i)); $('selk' + i).textContent = K.kind; $('seld' + i).textContent = K.desc; $('sels' + i).textContent = sel[i].ready ? '준비 완료!' : `${n + 1} / ${KIDS.length}`; $('selc' + i).classList.toggle('rd', sel[i].ready); $('selr' + i).textContent = sel[i].ready ? '준비 취소' : '준비';
    $('selp' + i).innerHTML = KIDS.map((k, q) => `<i class="${q === n ? 'on' : ''}" style="--a:${k.fur[mateSide(i)][0]};--b:${k.fur[mateSide(i)][1]}">${k.kind}</i>`).join(''); $('selh' + i).textContent = selHint(i);
  }
  renderHelp(); $('selMsg').textContent = selStartAt ? '플레이 볼!' : two() ? (team() ? '둘 다 준비되면 한\u00a0팀으로 시작!' : '둘 다 준비되면 시작!') : '준비되면 시작!'; $('selSub').textContent = `${team() ? `${N.who(0, '과', '와')} ${N.who(1, '이', '가')} 한 타자씩 번갈아 치고 던져요.` : '주장은 첫 타자이자 투수예요.'} 고르고 버튼을 누르면 준비 완료!`;
}
let hintT = 0;
function updateSelectHints() { if (!selectOpen() || realNow() - hintT < 0.2) return; hintT = realNow(); for (const i of [0, 1]) { const el = $('selh' + i), txt = selHint(i), b = $('selu' + i), key = PADS.helpKey(i, 'EO'[i]); if (el.textContent !== txt) el.textContent = txt; if (b.dataset.key !== key) b.dataset.key = key; } }

const aidUsed = [false, false];   // 이번 판에 아이 도움을 쓴 사람 (기록에는 안 셈)
function startGame() {
  setDemoPaused(false); sfxInit(); saveSettings(); Object.assign(game, { demo: false, paused: false, state: 'play', told: false }); selStartAt = 0; hideOverlays('menu', 'result', 'pause', 'select'); assignJoyCons(); Object.assign(arm, { on: false, want: null, joy: null, back: null }); pend = null; upAt = -1; for (const i of [0, 1]) aidUsed[i] = settings.help[i]; makeGame();
  HUD.start({ derby: G.derby, two: two(), innings: G.innings, each: G.each, sides: G.sides.map((s, i) => ({ name: teamOf(i), tag: tagOf(i), human: s.human, off: s.off })) }); HUD.show(true);
  HUD.big(G.derby ? '홈런 더비' : '플레이 볼!', G.derby ? `공 ${G.each}개 · ${two() ? '다섯 개씩 번갈아 쳐요' : '담장을 넘겨요'}` : `${G.innings}회 승부 · ${G.duo ? '우리가' : `${teamOf(0)}이`} 먼저 쳐요`, 'start', 2.4, clock); sfx('organ');
}
const again = () => { if (TOUR) TOUR.next(); else startGame(); };   // 결과 화면 첫 단추 · Enter: 한 판 더 / 놀자컵의 다음 종목
function toMenu() { if (TOUR) { TOUR.leave(); return; } setDemoPaused(false); Object.assign(game, { demo: true, paused: false, state: 'play' }); selStartAt = 0; hideOverlays('pause', 'result', 'select'); $('menu').classList.remove('hidden'); HUD.show(false); makeGame(); syncMenu(); }
function pause(why) {   // why 'lost': 컨트롤러가 끊겨서 멈춤
  if (game.paused || !playing()) return; pausedAt = realNow(); pauseHold = why === 'lost' ? 2 : 1; game.paused = true; $('pause').classList.remove('hidden'); renderPauseKeys(); $('pauseInfo').textContent = gfxInfoText(); renderHelp();
}
function resume() { if (!game.paused) return; game.paused = false; $('pause').classList.add('hidden'); keys.clear(); Object.assign(arm, { on: false, want: null, joy: null, back: null }); HUD.gauge(null); if (G) G.redo(); }   // 누르고 있던 시간은 멈춘 동안 뜻이 없어졌고, 날아오던 공은 칠 채비를 못 하니까 다시
const resultWait = () => realNow() - (game.resultReal || 0) <= 1.5, pauseWait = () => game.paused && realNow() - pausedAt < pauseHold;   // 뜬 직후엔 연타하던 버튼을 안 받음
function onConfirm() {
  if (resultOpen()) { if (!resultWait()) again(); return; } if (game.paused) { resume(); return; } if (menuOpen()) { openSelect(); return; }
  if (playing() && G) { if (G.ph === 'over') { if (G.pt > 1.2) showResult(); } else G.skip(); }
}

// 기록 (이 브라우저에): 더비 최고 점수(공 개수마다) · 가장 멀리 친 공 · 컴퓨터를 이긴 실력. 아이 도움을 쓴 사람은 빼고
let REC = STORE.get('baseball.records', {}); if (!REC || typeof REC !== 'object' || Array.isArray(REC)) REC = {};
const recNum = (o, k) => { const v = o && typeof o === 'object' ? o[k] : 0; return Number.isFinite(v) && v > 0 ? v : 0; }, derbyBest = n => recNum(REC.derby, n), farBest = () => recNum(REC, 'far'), beaten = lv => Array.isArray(REC.beat) && !!REC.beat[lv], together = lv => (Array.isArray(REC.team) && whole(REC.team[lv], 0, 1e6) ? REC.team[lv] : 0);   // together 둘이 한 팀으로 이긴 횟수
function keepRecords() {
  const out = [], S = [0, 1].filter(s => G.sides[s].human >= 0 && !(G.duo ? aidUsed[0] || aidUsed[1] : aidUsed[G.sides[s].human])), tag = s => (duel() ? `${N.who(s)} ` : ''); let far = -1; for (const s of S) if (G.stat[s].far > farBest() && (far < 0 || G.stat[s].far > G.stat[far].far)) far = s;
  if (G.derby) { let top = -1; for (const s of S) if (G.score[s] > derbyBest(G.each) && (top < 0 || G.score[s] > G.score[top])) top = s; if (top >= 0) { REC.derby = Object.assign({}, REC.derby, { [G.each]: G.score[top] }); out.push(`${tag(top)}더비 공 ${G.each}개 ${G.score[top]}점`); } }
  else if (G.duo) { if (G.over.win === 0) { const n = [0, 1, 2].map(together); n[settings.level]++; REC.team = n; STORE.set('baseball.records', REC); } } else if (!two() && G.over.win === 0 && !aidUsed[0] && !beaten(settings.level)) { const b = [0, 1, 2].map(beaten); b[settings.level] = true; REC.beat = b; out.push(`컴퓨터 ‘${LEVEL[settings.level]}’을 처음 이겼어요`); }
  if (far >= 0) { REC.far = G.stat[far].far; out.push(`${tag(far)}가장 멀리 ${REC.far}m`); } if (out.length) STORE.set('baseball.records', REC); return out;
}
let done = null; const tally = () => done || (done = { recs: keepRecords(), versus: duel() ? N.versus('baseball', G.over.win) : G.duo ? duoTable() : '' });   // 끝난 판의 셈: 끝난 순간에 해 두니까 '경기 끝!'이 떠 있는 동안 그만하거나 처음부터 해도 남음
const LEVEL = ['쉬움', '보통', '어려움'], BALLWORD = { hr: '홈런', wall: '담장', fair: '안타', foul: '파울', miss: '헛스윙', look: '안 침' };
function showResult() {
  if (game.state === 'result') return; game.state = 'result'; game.resultReal = realNow(); const w = G.over.win, [a, b] = G.score, solo = !duel(), { recs, versus } = tally();
  $('resEyebrow').textContent = G.derby ? 'HOME RUN DERBY' : `FINAL · ${G.inn} INNING${G.inn > 1 ? 'S' : ''}`;
  $('resTitle').textContent = G.derby && solo ? `${a}점!` : w < 0 ? '비겼어요!' : solo ? (w === 0 ? (G.over.how === '끝내기' ? '끝내기 승리!' : '이겼어요!') : '아쉽게 졌어요') : `${N.who(w)} ${G.over.how === '끝내기' ? '끝내기 승리!' : '승리!'}`;
  $('resBody').innerHTML = (G.derby ? derbyTable() : lineTable()) + versus;
  const st = G.derby ? null : G.star, best = G.derby ? [derbyBest(G.each) ? `더비 공 ${G.each}개 최고 ${derbyBest(G.each)}점` : ''] : [], old = [...best, farBest() ? `가장 멀리 ${farBest()}m` : ''].filter(Boolean), line = recs.length ? `★ 새 기록! ${recs.join(' · ')}` : old.join(' · ');
  $('resRecord').textContent = line; $('resRecord').classList.toggle('hidden', !line); $('resRecord').classList.toggle('new', recs.length > 0);
  $('resStar').innerHTML = st ? `<span><svg aria-hidden="true" class="icon"><use href="#i-star"/></svg>오늘의 별 <b>${nameOf(st.id, st.side)}</b> ${[st.hr ? `홈런 ${st.hr}` : '', st.hit ? `안타 ${st.hit}` : '', st.rbi ? `타점 ${st.rbi}` : ''].filter(Boolean).join(' · ')}</span>` : ''; $('resStar').classList.toggle('hidden', !st);
  $('resHint').textContent = `${PADS.goText()} = 한 판 더`; $('result').classList.remove('hidden'); if (TOUR) TOUR.dress(PADS.goText()); HUD.show(false); Object.assign(V, { win: w < 0 ? -1 : G.derby && solo ? 0 : w, star: st ? st.id : null, since: SC ? SC.t : 0 }); if (recs.length) sfx('jingle', true);
}
// 둘이 한 팀: 저마다 해낸 것과 함께 이긴 횟수
const duoTable = () => { const n = together(settings.level), did = d => [d.hit ? `안타 ${d.hit}` : '', d.hr ? `홈런 ${d.hr}` : '', d.rbi ? `타점 ${d.rbi}` : '', d.k ? `삼진 잡기 ${d.k}` : ''].filter(Boolean).join(' · ') || '다음엔 꼭!'; return `<div class="duo-score">${G.duo.map((d, p) => `<p class="s${p}"><em>${N.who(p)}</em> ${did(d)}</p>`).join('')}</div>${n ? `<p class="versus">둘이 힘을 합쳐 컴퓨터 ‘${LEVEL[settings.level]}’을 <b>${n}번</b> 이겼어요</p>` : ''}`; };
// 회마다 점수 · 합계 · 안타 · 홈런
const lineTable = () => { const n = Math.max(G.innings, G.inn), cells = f => Array.from({ length: n }, (_, i) => f(i)).join(''); return `<table class="line-score"><thead><tr><th></th>${cells(i => `<th>${i + 1}</th>`)}<th class="sum">점수</th><th>안타</th><th>홈런</th></tr></thead><tbody>${[0, 1].map(s => `<tr class="s${s}${G.over.win === s ? ' won' : ''}"><th><i></i>${teamOf(s)} <em>${tagOf(s)}</em></th>${cells(i => `<td>${G.line[s][i] === undefined ? '–' : G.line[s][i]}</td>`)}<td class="sum">${G.score[s]}</td><td>${G.stat[s].hits}</td><td>${G.stat[s].hr}</td></tr>`).join('')}</tbody></table>`; };
const derbyTable = () => `<div class="derby-score">${G.sides.map((s, i) => (s.off ? '' : `<div class="s${i}${two() && G.over.win === i ? ' won' : ''}"><p><i></i>${teamOf(i)} <em>${tagOf(i)}</em><b>${G.score[i]}점</b></p><ol>${G.stat[i].list.map((d, q) => `<li class="${d.k}${q === G.each - 1 ? ' gold' : ''}" title="${BALLWORD[d.k] || ''}">${d.pts || '·'}</li>`).join('')}</ol><small>홈런 ${G.stat[i].hr}개${G.stat[i].far ? ` · 가장 멀리 ${G.stat[i].far}m` : ''}</small></div>`)).join('')}</div>`;

// ---------- 버튼 이름 (쥔 것에 맞게) ----------
const KEYTEXT = [{ fast: 'Space', slow: 'E', curve: 'Q', drop: 'R', aim: 'W A S D', lift: 'W · S' }, { fast: '/', slow: '. >', curve: ', <', drop: 'M', aim: '← ↑ ↓ →', lift: '↑ · ↓' }];
const joyLetters = p => { const j = joyOf(p) || JC.list.find(j => j.ok && j.player === from(p)); return j && j.kind === 'L' ? ['L', 'ZL'] : ['R', 'ZR']; };
function batRows(p) {
  const { kind, btn } = PADS.grip(from(p)); if (kind === 'joy') return [['조이콘', '방망이처럼 휘두르기']]; if (kind === 'side') return [['아무 버튼', '휘두르기'], ['스틱 ↑ ↓', '높이 · 낮게']]; if (kind === 'pad') return [[btn(5), '휘두르기'], ['스틱 ↑ ↓', '높이 · 낮게']]; if (kind === 'key') return [[KEYTEXT[p].fast, '휘두르기'], [KEYTEXT[p].lift, '높이 · 낮게']]; return [['아무 버튼', '휘두르기']];
}
function pitRows(p) {
  const { kind, btn } = PADS.grip(from(p)), names = ['빠른 공', '느린 공', '휘는 공', '떨어지는 공']; if (kind === 'joy') { const [s, z] = joyLetters(p); return [['조이콘', '공을 던지듯 휘두르기'], [`${s} 누른 채`, '느린 공'], [`${z} 누른 채`, '휘는 공']]; }
  const b = kind === 'side' ? ['오른쪽 버튼', '아래', '위', '왼쪽'] : kind === 'pad' ? [btn(5), btn(4), btn(7), btn(6)] : kind === 'key' ? [KEYTEXT[p].fast, KEYTEXT[p].slow, KEYTEXT[p].curve, KEYTEXT[p].drop] : null; if (!b) return [['아무 버튼', '던지기']]; return [...b.map((k, i) => [k, names[i]]), [kind === 'key' ? KEYTEXT[p].aim : '스틱', '노리는 자리']];
}
function renderPauseKeys() { $('pauseKeys').innerHTML = [0, 1].map(p => (selCPU(p) || !G ? '' : PADS.keyLine(p, G.derby ? batRows(p) : [batRows(p)[0], ...pitRows(p)]))).join(''); }
let keysT = 0;
function showKeys() {   // 처음 몇 공 동안, 그리고 오래 머뭇거리면 버튼을 알려 줌
  if (realNow() - keysT < 0.2) return; keysT = realNow(); const bp = G.batHuman, pp = G.pitHuman, at = ['set', 'wind', 'fly'].includes(G.ph);
  HUD.keys(0, at && bp >= 0 && known.bat[bp] < 3 ? batRows(bp) : null); HUD.keys(1, pp >= 0 && G.ph === 'set' && (known.pit[pp] < 5 || G.pt > 5) ? pitRows(pp) : null);
}
function renderSlots() {
  const el = $('slots'); if (!el) return; el.innerHTML = [0, 1].map(pi => { const solo = !two() && pi === 1, inputs = solo ? [settings.play === 'derby' ? '혼자 더비에 도전' : `컴퓨터 팀 · 실력 ${LEVEL[settings.level]}`] : PADS.withKeys([...JC.list.filter(j => j.player === pi).map(j => JC.stateText(j)), ...PADS.labels(pi)], pi === 0 ? '키보드 WASD · Space' : '키보드 방향키 · /'); return `<div class="slot"><span class="badge b${pi + 1}">${solo ? 'CPU' : N.who(pi)}</span><div style="flex:1;min-width:0"><div style="font-size:15px">${inputs.join(' · ')}</div><div class="row" style="margin-top:6px;flex-wrap:nowrap"><div class="meter" style="flex:1"><i id="m${pi}"></i></div><span id="s${pi}" class="small" style="min-width:150px"></span></div></div></div>`; }).join('');
}
function updateSlotMeters() {
  if (!menuOpen()) return; if (realNow() - gfx.infoT > 0.25) { gfx.infoT = realNow(); const t = gfxInfoText(), el = $('gfxInfo'); if (el.textContent !== t) el.textContent = t; }
  for (const pi of [0, 1]) { const m = $('m' + pi), s = $('s' + pi); if (!m || !s) continue; const jc = JC.list.filter(j => j.ok && j.player === pi).sort((a, b) => (b.lastSwingT || 0) - (a.lastSwingT || 0))[0], fresh = jc && realNow() - (jc.lastSwingT || -9) < 1.5, v = fresh ? 0.12 + 0.88 * jc.lastPow : 0, w = Math.round(v * 100) + '%'; if (m.style.width !== w) m.style.width = w; const txt = jc ? (fresh ? `스윙 세기 ${Math.round(v * 100)}` : '한번 휘둘러 보세요') : PADS.mine(pi) ? PADS.pressText(pi) || '버튼을 눌러 보세요' : ''; if (s.textContent !== txt) s.textContent = txt; }
}
function showWarn(t) { const w = $('hidWarn'); w.textContent = t; w.classList.toggle('hidden', !t); }
function syncMenu() {
  const on = (id, f) => document.querySelectorAll(`#${id} button`).forEach(b => b.classList.toggle('on', f(b))), put = (id, v) => { const el = $(id); if (el && el.textContent !== v) el.textContent = v; }, derby = settings.play === 'derby';
  on('modeRow', b => b.dataset.mode === settings.mode); on('lvRow', b => +b.dataset.lv === settings.level); on('playRow', b => b.dataset.play === (settings.play === 'team' && !two() ? 'match' : settings.play)); document.querySelectorAll('#playRow button').forEach(b => { if (b.dataset.play === 'team') b.classList.toggle('hidden', !two()); }); $('playRow').classList.toggle('three', two()); on('innRow', b => +b.dataset.inn === settings.innings); on('ballRow', b => +b.dataset.balls === settings.balls); on('qRow', b => b.dataset.q === settings.quality);
  document.querySelectorAll('#lvRow button').forEach(b => { b.dataset.won = beaten(+b.dataset.lv) ? '1' : ''; b.title = beaten(+b.dataset.lv) ? '한 판 승부에서 이긴 적이 있어요' : ''; });
  $('innRow').classList.toggle('hidden', derby); $('ballRow').classList.toggle('hidden', !derby); put('lenTitle', derby ? '공을 몇 개 칠까요?' : '몇 회까지 할까요?'); put('lvName', derby ? '공 빠르기' : 'CPU 실력'); $('lvRow').classList.toggle('hidden', duel() && !derby);
  const best = derbyBest(settings.balls), mins = settings.innings === 1 ? '약 2분' : settings.innings === 3 ? '약 6분' : '약 10분'; put('lenHint', derby ? `한 사람에 공 ${settings.balls}개 · 마지막은 두 배짜리 황금 공${best ? ` · 최고 ${best}점` : ''}` : `${settings.innings}회에 ${mins} · 비기면 연장까지`);
  put('parkFact', farBest() ? `가장 멀리 친 공 ${farBest()}m` : `담장까지 ${metres(BB.PARK.line)}~${metres(BB.PARK.center)}m`); $('sens').value = settings.sensitivity; put('sensV', settings.sensitivity.toFixed(2)); $('lat').value = settings.latencyMs; put('latV', settings.latencyMs + 'ms'); $('ring').checked = settings.ring;
  for (const [id, k] of VOL) { $(id).value = Math.round(A.vol[k] * 100); $(id + 'V').textContent = Math.round(A.vol[k] * 100) + '%'; } $('gfxInfo').textContent = gfxInfoText(); renderSlots();
}

// ============================================================
// 그래픽 단계 · 화면 크기 · 그리기
// ============================================================
const Q = { high: { label: '높음', maxW: 1920, bloom: true }, mid: { label: '보통', maxW: 1600, aa: true }, low: { label: '낮음', maxW: 1280, lite: true }, lowest: { label: '최저', maxW: 960, lite: true } };   // bloom 번지는 빛 · lite 관중과 잔디를 성기게
const gfx = { level: 'mid', autoLevel: PADS.tv ? 'low' : 'high', locked: false, pending: null, prevFps: 0, acc: 0, frames: 0, dispAcc: 0, dispFrames: 0, dispFps: 0, ignoreUntil: 0, note: '', infoT: 0, stall: 0 };
const GL = { ok: typeof THREE !== 'undefined' && !!SC, r: null, aa: null, lost: false, w: 1, h: 1, pr: 1 }, levelFor = q => (q === 'auto' ? gfx.autoLevel : Q[q] ? q : 'lowest'), NO3D = '3D를 켤 수 없어요 (크롬 설정 > 시스템 > 그래픽 가속 사용 켜기)';
function initRenderer(aa) {
  const canvas = document.createElement('canvas'); canvas.id = 'gl'; canvas.setAttribute('aria-label', '별밤 야구 경기 화면'); let r;
  try { r = new THREE.WebGLRenderer({ canvas, antialias: aa, powerPreference: 'high-performance', stencil: false }); } catch (e) { console.warn('WebGL을 만들 수 없음', e); return false; }
  SC.dropPost(); if (GL.r) { try { GL.r.dispose(); GL.r.forceContextLoss(); } catch (e) { /* 무시 */ } } const prev = $('gl'); if (prev) prev.replaceWith(canvas); else $('ballStage').prepend(canvas); r.setClearColor(0x060a26, 1); GL.r = SC.renderer = r; GL.aa = aa; GL.lost = false;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (GL.r === r) GL.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { if (GL.r === r) { GL.lost = false; SC.dropPost(); } }); return true;
}
const canBloom = () => { const r = GL.r; return !!r && r.capabilities.isWebGL2 && !!(r.extensions.has('EXT_color_buffer_half_float') || r.extensions.has('EXT_color_buffer_float')); };
function resize(force) {
  const lv = Q[gfx.level] || Q.mid, stage = $('ballStage'), w = Math.max(1, (stage && stage.clientWidth) || window.innerWidth), h = Math.max(1, (stage && stage.clientHeight) || window.innerHeight), grown = stage && stage.getBoundingClientRect && stage.clientWidth && N.screen ? N.screen.rect(stage).width / stage.clientWidth : 1, dpr = (window.devicePixelRatio || 1) * clamp(grown || 1, 1, 2), pr = Math.max(0.25, Math.min(dpr, lv.maxW / w));
  HUD.resize(); if (force !== true && GL.w === w && GL.h === h && GL.pr === pr) return; GL.w = w; GL.h = h; GL.pr = pr; if (GL.r) { GL.r.setPixelRatio(pr); GL.r.setSize(w, h, false); }
}
function applyQuality(level) {
  if (!GL.ok) { gfx.note = NO3D; resize(); return; } const q = Q[level];
  if ((!GL.r || GL.aa !== !!q.aa) && !initRenderer(!!q.aa)) { GL.ok = false; gfx.note = NO3D; showWarn('이 컴퓨터에서 3D 그래픽을 켤 수 없어서 야구를 할 수 없어요. 크롬 설정 > 시스템 > "그래픽 가속 사용"을 켜 주세요.'); return; }
  SC.bloom = !!q.bloom && canBloom(); if (!SC.bloom) SC.dropPost(); SC.init(!!q.lite); gfx.level = level; gfx.ignoreUntil = realNow() + 2.5; gfx.acc = gfx.frames = 0; resize(true);
}
function gfxInfoText() { const lv = Q[gfx.level] || Q.mid; let s = `지금 ${lv.label}${settings.quality === 'auto' ? ' (자동)' : ''} · ${Math.round(GL.w * GL.pr)}×${Math.round(GL.h * GL.pr)} · ${Math.round(gfx.dispFps || 0)}fps`; if (gfx.note) s += ` — ${gfx.note}`; return s; }
// 자동: 경기 중 2.5초마다 재서 47 미만이면 한 단계씩 낮춤 (낮춰도 그대로면 그래픽 탓이 아니라서 되돌림)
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
const V = { mode: 'demo', lone: false, ring: null, zone: 0, aim: null, bat: null, arm: null, dusk: 0.5, two: true, picks: settings.kids, pickAt: [-9, -9], ok: [false, false], win: 0, star: null, wide: false, since: 0 };   // 장면에 알려 주는 것 (scene.js의 V)
function sceneView(dt) {
  V.mode = game.demo ? 'demo' : game.state; V.two = two(); V.team = team(); V.picks = settings.kids; for (const i of [0, 1]) { V.pickAt[i] = sel[i].at; V.ok[i] = sel[i].ready; } V.wide = GL.w >= 1000 && GL.w > GL.h * 1.2; V.lone = lone(); V.bat = V.arm = V.aim = V.ring = null; V.zone = 0;
  if (V.mode !== 'play') { V.dusk = V.mode === 'result' ? 0.9 : 0.5; return; } const bp = G.batHuman, pp = G.pitHuman; V.dusk = G.derby ? 0.35 + 0.65 * (G.used[0] + G.used[1]) / (G.each * (G.sides[1].off ? 1 : 2)) : 0.2 + 0.8 * clamp((G.inn - 1 + G.half * 0.5) / Math.max(1, G.innings - 0.5), 0, 1);
  if (bp >= 0) { const jc = joyOf(bp); V.zone = 1; if (settings.ring || G.aided) V.ring = jc ? 0.14 : REACH; if (jc && jc.bbYaw !== undefined) { const h = G.side, d = body(JC.tipWorld(jc, LV.A), jc.bbYaw - h * TURN); V.bat = [h < 0 ? -d[0] : d[0], d[1], d[2]]; } }
  if (pp >= 0) { const jc = joyOf(pp); if (jc && jc.bbYaw !== undefined) V.arm = body(JC.armWorld(jc, LV.A), jc.bbYaw); if (V.lone) { V.zone = 1; const h = hands[pp], k = 1 - Math.exp(-dt * 14); view.ax += (-h.x * 0.4 - view.ax) * k; view.ah += (0.77 + h.y * 0.46 - view.ah) * k; V.aim = [view.ax, view.ah]; } }
}
const view = { ax: 0, ah: 0.77 };
function renderFrame(dt) { if (!GL.r || GL.lost || !SC.ready) return; const d = game.paused || demoHeld ? 0 : dt * (game.state === 'play' ? game.flow : 1); sceneView(d); SC.step(d, G, V); SC.render(GL.w, GL.h); }
function hudFrame() { if (!playing() || !G) return; showKeys(); HUD.update(clock, G); }

// ============================================================
// 시작
// ============================================================
if (N.screen) N.screen.keys = [...GAME_KEYS, 'Escape'];
const toggleFull = () => { if (N.screen) N.screen.full(); };
window.addEventListener('beforeunload', e => { if (playing() && G && G.ph !== 'over' && !(TOUR && TOUR.gone)) { e.preventDefault(); e.returnValue = ''; } });
function bindMenu() {
  const each = (id, f) => document.querySelectorAll(`#${id} button`).forEach(b => { b.onclick = () => { f(b); syncMenu(); saveSettings(); }; });
  each('modeRow', b => { settings.mode = b.dataset.mode; assignJoyCons(); }); each('lvRow', b => { settings.level = +b.dataset.lv; }); each('playRow', b => { settings.play = b.dataset.play; }); each('innRow', b => { settings.innings = +b.dataset.inn; }); each('ballRow', b => { settings.balls = +b.dataset.balls; });
  each('qRow', b => { settings.quality = b.dataset.q; gfx.locked = false; gfx.pending = null; gfx.note = ''; if (settings.quality === 'auto') gfx.autoLevel = PADS.tv ? 'low' : 'high'; applyQuality(levelFor(settings.quality)); });
  $('sens').oninput = e => { settings.sensitivity = +e.target.value; JC.sensitivity = settings.sensitivity; syncMenu(); saveSettings(); }; $('lat').oninput = e => { settings.latencyMs = +e.target.value; syncMenu(); saveSettings(); }; $('ring').onchange = e => { settings.ring = e.target.checked; saveSettings(); };
  for (const [id, k] of VOL) { $(id).oninput = e => { sfxInit(); A.setVolume(k, e.target.value / 100); $(id + 'V').textContent = e.target.value + '%'; }; $(id).onchange = () => { if (k === 'sfx') sfx('bat', 0.9, { sweet: true }); else if (k === 'crowd') A.applause(0.35); }; }
  $('btnSwap').onclick = () => { JC.swapped = !JC.swapped; STORE.set('swapped', JC.swapped); assignJoyCons(); }; $('btnStart').onclick = openSelect; $('btnHome').onclick = () => { location.href = '../../index.html'; }; $('btnFull').onclick = toggleFull; $('btnResume').onclick = resume; $('btnQuit').onclick = toMenu; $('btnRestart').onclick = () => { resume(); startGame(); }; $('btnAgain').onclick = again; $('btnReselect').onclick = openSelect; $('btnMenu').onclick = toMenu; $('btnSelBack').onclick = toMenu;
  document.querySelectorAll('#select [data-p], #pause [data-p]').forEach(b => { b.onclick = () => { const i = +b.dataset.p; if (b.dataset.help) toggleHelp(i); else if (b.dataset.d) selMove(i, +b.dataset.d, true); else selReady(i, !sel[i].ready); }; });
  $('btnConnect').onclick = async () => { sfxInit(); const r = await JC.connect(); showWarn(r.error || ''); };
  document.addEventListener('click', e => { const a = document.activeElement; if (e.detail > 0 && a && a.matches && a.matches('button, summary, input[type=checkbox], input[type=range]')) a.blur(); });   // 마우스로 누른 단추에 초점이 남아 게임 키가 막히지 않게
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && !(COUCH && COUCH.byPad())) pause(); }); window.addEventListener('pointerdown', () => sfxInit()); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); }); window.addEventListener('resize', resize);
}
let lastTs = 0;
function frame(ts) {   // 화면이 바뀌는 때(ts)로 재야 움직임이 고름
  const dt = lastTs ? Math.max(0, (ts - lastTs) / 1000) : 0; lastTs = ts;
  try { update(dt); renderFrame(Math.min(dt, 0.1)); hudFrame(); updateSlotMeters(); updateSelectHints(); } catch (e) { console.error(e); }
  trackPerf(dt); requestAnimationFrame(frame);
}
if (SC) SC.onFire = f => { if (!game.paused && !(game.demo && !menuOpen())) sfx('firework', clamp((f.s - 0.8) / 1.2, 0, 1) * (game.demo ? 0.3 : 1)); };
bindMenu(); if (settings.quality !== 'auto' && !Q[settings.quality]) gfx.note = '테니스의 2D 설정이라 가장 가벼운 3D로 보여요';
if (!JC.supported) showWarn(PADS.noHidText()); else if (location.protocol === 'file:') showWarn('파일로 열면 조이콘 연결이 막혀요. 키보드 테스트는 OK — 조이콘은 인터넷 주소나 start-game.bat으로 열어주세요.');
assignJoyCons(); JC.start(); makeGame(); syncMenu();
function build() { applyQuality(levelFor(settings.quality)); if (SC && SC.ready) { SC.cast(G.sides.map(s => s.order)); drawBoard(); } const load = $('stageLoading'); if (load) load.classList.remove('on'); syncMenu(); if (TOUR) { openSelect(); TOUR.hello(); } requestAnimationFrame(frame); }
if (HEADLESS) { applyQuality('mid'); if (TOUR) { openSelect(); TOUR.hello(); } requestAnimationFrame(frame); } else { const load = $('stageLoading'); if (load) load.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(build)); }   // '세우는 중'부터 보여 준 뒤에 (느린 TV는 1초쯤)

// 시험용
window.__BB = { game, settings, sel, keys, hands, arm, grip, known, gfx, GL, Q, V, view, SC, update, render: renderFrame, hudFrame, startGame, toMenu, openSelect, pause, resume, selMove, selReady, selBack, toggleHelp, onConfirm, resultWait, pauseWait, setDemoPaused, showResult, readInputs, act, swing, letGo, joyStart, joySwing, joyOf, body, batRows, pitRows, renderPauseKeys, updateSelectHints, applyQuality, autoStep, levelFor, derbyBest, farBest, beaten, together, aidUsed, lag, syncMenu, drawBoard,
  get G() { return G; }, get REC() { return REC; }, get clock() { return clock; }, joycon: JC, setClock: f => { realNow = f; frameAt = f(); } };
})();
