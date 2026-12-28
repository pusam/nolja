/* ============================================================
 * 스윙 테니스 — 조이콘(WebHID) 스윙으로 치는 2인 테니스
 *  - 몬스터 캐릭터 16종 중 골라서 2인 대결 (또는 CPU)
 *  - 그래픽: three.js 3D(높음·보통·낮음) + 2D(가장 가벼움), 자동 조절
 *    2018년형 노트북 내장그래픽(인텔 UHD 620)에서 돌아가도록 가볍게 구성
 *  - 공용 모듈: shared/store.js · audio.js · joycon.js · characters.js
 * ============================================================ */
(() => {
'use strict';

const N = window.Nolja;
const NC = N.characters, JC = N.joycon, PADS = N.pads, COUCH = N.couch, A = N.audio, S = N.store;

// ---------- 유틸 ----------
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const smooth = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const FONT = '"Pretendard","Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif';
const HEADLESS = window.__ST_HEADLESS || '';   // 테스트용: '3d'면 WebGL 없이 3D 장면만 갱신
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function rr(g, x, y, w, h, r) {
  g.beginPath();
  r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function circ(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }

const CHARS = NC.CHARS;
const COLORS = NC.PLAYER_COLORS;   // P1 파랑 · P2 빨강 (라켓·이름표)

// ---------- 설정 (공용 설정 + 테니스 전용) ----------
const P0 = N.prefs();
const settings = {
  mode: S.get('tennis.mode', '2p'),          // '2p' 2인 대전 | 'cpu' 1인
  cpuLevel: S.get('tennis.cpuLevel', 1),     // 0 쉬움 · 1 보통 · 2 어려움
  gamesToWin: S.get('tennis.gamesToWin', 2), // 먼저 이기는 게임 수 · 0이면 함께 랠리 (이기고 지는 것 없이 오래 주고받기)
  guide: S.get('tennis.guide', true),
  sensitivity: P0.sensitivity,               // 이하 공용 (홈 화면과 같이 씀)
  latencyMs: P0.latencyMs,
  quality: P0.quality,
  chars: P0.chars,
  lefty: S.get('tennis.lefty', [false, false]),   // P1·P2 왼손잡이: 캐릭터도 왼손으로 치고, 포핸드·백핸드가 거울처럼 바뀜
  sideCheck: S.get('tennis.sideCheck', true),    // 끄면 반대쪽으로 휘둘러도 제대로 맞음 (아이들과 할 때)
  voice: S.get('tennis.voice', true),            // 심판 목소리 (점수·아웃·폴트 부르기)
  help: S.get('tennis.help', [false, false]),    // P1·P2 아이 도움 (볼링의 범퍼처럼 사람마다 켬)
};
const KEYS = { mode: 'tennis.mode', cpuLevel: 'tennis.cpuLevel', gamesToWin: 'tennis.gamesToWin', guide: 'tennis.guide',
  sensitivity: 'sensitivity', latencyMs: 'latencyMs', quality: 'quality', chars: 'chars', lefty: 'tennis.lefty',
  sideCheck: 'tennis.sideCheck', voice: 'tennis.voice', help: 'tennis.help' };
if (!Array.isArray(settings.chars) || settings.chars.length !== 2 || settings.chars.some(k => !Number.isInteger(k) || k < 0 || k >= CHARS.length)) settings.chars = [0, 1];
for (const k of ['lefty', 'help']) settings[k] = Array.isArray(settings[k]) && settings[k].length === 2 ? settings[k].map(v => !!v) : [false, false];
if (settings.mode !== '2p' && settings.mode !== 'cpu') settings.mode = '2p';
if (![0, 1, 2].includes(settings.cpuLevel)) settings.cpuLevel = 1;
if (![0, 1, 2, 3].includes(settings.gamesToWin)) settings.gamesToWin = 2;
const saveSettings = () => { for (const k in settings) S.set(KEYS[k], settings[k]); JC.sensitivity = settings.sensitivity; };
const charOf = i => CHARS[settings.chars[i]] || CHARS[0];
JC.sensitivity = settings.sensitivity;
const TOUR = N.cup && N.cup.enter('tennis', settings, k => KEYS[k]);   // 놀자컵으로 들어온 판이면 짧은 규칙으로 (평소 설정은 그대로), 아니면 null (shared/cup.js)

// ---------- 게임 상태 ----------
const game = {
  state: 'serve',      // serve · rally · pointEnd · matchEnd · select
  demo: true,          // 메뉴 뒤에서 도는 CPU 데모
  paused: false,
  server: 0, serveSide: 1, points: [0, 0], games: [0, 0],
  rally: 0, longest: 0, nice: [0, 0], slip: [0, 0], told: false,   // slip: 한 점도 못 따고 박자를 놓쳐 잃은 점수 (아이 도움 알림)
  stateT: 0, shot: null, cpuSwing: null, cpuServeAt: 0,
  serveStage: 'ready', toss: null, faults: 0, cpuServePow: 0.6,   // 서브: ready → toss(공이 떠 있음) → hit, faults = 이번 포인트 폴트 수
  msg: null, shake: 0, gameWon: -1, winner: -1, crowdT: -9,
  coop: false, runs: [], aid: false, prior: {}, topped: false, yay: null,   // 함께 랠리: 공마다 몇 번 이어졌나 · 아이 도움을 쓴 판인가 · 이 판 전의 기록 · 그 기록을 넘었나 · 응원 글
  forceCPU: null,      // 테스트용: [true, true]면 둘 다 CPU
  log: [],
};

// 효과음 (데모 중엔 조용히)
const sfx = {
  init: () => A.init(),
  hit: (p, o) => { if (!game.demo) A.hit(p, o); },
  bounce: v => { if (!game.demo) A.bounce(v); },
  net: () => { if (!game.demo) A.net(); },
  whoosh: p => { if (!game.demo) A.whoosh(p); },
  toss: () => { if (!game.demo) A.toss(); },
  squeak: () => { if (!game.demo) A.squeak(); },
  point: () => { if (!game.demo) A.point(); },
  applause: x => { if (!game.demo) A.applause(x); },
  ooh: () => { if (!game.demo) A.ooh(); },
  groan: () => { if (!game.demo) A.groan(); },
  tick: () => A.tick(), ready: () => A.ready(), cheer: len => A.cheer(len),
};
// 화면에 맞춰 배경 소리 바꾸기: 메뉴·캐릭터 선택·결과에선 음악, 경기 중엔 음악 없이 관중 웅성거림 (실제 중계처럼)
const snd = { music: null, amb: null, holdUntil: 0 };
const VOL = [['volMusic', 'music'], ['volSfx', 'sfx'], ['volCrowd', 'crowd']];   // 설정 화면 슬라이더 → 소리 줄기
function syncSound() {
  if (!A.ctx) return;   // 아직 클릭·키 입력 전이라 소리를 못 냄
  const m = menuOpen() || selectOpen() || (resultOpen() && T() > snd.holdUntil);
  const a = !m && !game.demo && !game.paused && game.state !== 'select';
  if (m !== snd.music) { snd.music = m; A.music(m); }
  if (a !== snd.amb) { snd.amb = a; A.ambience(a); }
}

// ---------- 시계 (일시정지 시간을 뺀 게임 시간, 초) ----------
let realNow = () => performance.now() / 1000;
let pauseOffset = 0, pausedAt = 0, pauseHold = 1, demoPauseAt = null;
const T = () => (game.paused ? pausedAt : demoPauseAt !== null ? demoPauseAt : realNow()) - pauseOffset;
function setDemoPaused(on) {
  if (on) {
    if (!game.demo || game.paused) return false;
    if (demoPauseAt === null) demoPauseAt = realNow();
  } else if (demoPauseAt !== null) {
    pauseOffset += realNow() - demoPauseAt;
    demoPauseAt = null;
  }
  return demoPauseAt !== null;
}

// ---------- 코트 (단위: m, x=좌우, y=깊이 0이 P1쪽 베이스라인, z=높이) ----------
const C = { halfW: 4.115, dblHalfW: 5.485, len: 23.77, net: 11.885, netH: 0.914, svc: 6.40, g: 9.8 };
const BASE = [-0.9, C.len + 0.9];              // 기본 서는 깊이
const BACK_LIMIT = [-2.2, C.len + 2.2];        // 최대로 물러나는 깊이
const DASH = 1.4;                              // 로브를 내려치러 앞으로 뛰어드는 빠르기 (평소의 몇 배)
// 라켓을 쥔 쪽 (화면·월드의 x, 오른쪽이 +): 화면에서 그 사람 손과 같은 쪽. 이쪽을 보고 선 캐릭터(건너편 P2 · 고르기 · 결과)는 거울에 비친 것처럼 반대 손에 쥠
//  → 누구든 공이 화면 오른쪽에 오면 오른쪽에서, 왼쪽에 오면 왼쪽에서 휘두르면 됨. 컴퓨터는 오른손
const racketX = i => (isCPU(i) ? i === 0 : !settings.lefty[i]) ? 1 : -1;

// ---------- 선수 ----------
function makePlayer(i) {
  return { i, x: 0, y: BASE[i], tx: 0, ty: BASE[i], speed: 4.4, swingT: -9, anim: 'drive', lastPow: 0, lastPowT: -9, tries: 9, flash: '', flashT: -9,
    lastSpin: 0.5, swingSpin: 0.5, lastSpeed: 0, lastSpeedT: -9, motion: null, motionJc: null, motionT: -9, swingLive: false, run: 0, leapT: -9 };
}
const players = [makePlayer(0), makePlayer(1)];
const isCPU = i => game.demo || (game.forceCPU ? !!game.forceCPU[i] : (settings.mode === 'cpu' && i === 1));
// 아이 도움을 켠 사람: 공이 천천히 오고, 맞히는 박자를 넉넉하게 보고, 여러 번 휘두르거나 반대쪽으로 휘둘러도 맞고, 서브 박자도 봐줌. CPU 쉬움과 할 땐 박자만 조금 넉넉하게
const HELP = { wide: 1.7, slow: 1.5, high: 1.4 }, EASY_WIDE = 1.3, helped = i => settings.help[i] && !isCPU(i);
const stick = (id, i = -1) => { if (!game.demo && N.stickers) N.stickers.give(id, settings.mode === '2p' ? i : -1); };   // 스티커북 (shared/stickers.js): 처음 해낸 것만 한 번 알림. i 해낸 사람 (둘이 함께면 -1)
const flightTo = (i, sec) => helped(i) ? Math.max(sec, Math.min(sec * HELP.slow, 1.7)) : sec;   // 도움을 켠 사람에게 가는 공 (로브보다 높이 뜨지는 않게)
const wideFor = i => helped(i) ? HELP.wide : settings.mode === 'cpu' && settings.cpuLevel === 0 && !game.coop && !isCPU(i) ? EASY_WIDE : 1;
const nameOf = i => charOf(i).name;
const whoOf = i => (settings.chars[0] === settings.chars[1] || (!game.demo && !(settings.mode === 'cpu' && i === 1) && N.who.named(i)) ? slotLabel(i) : nameOf(i));   // 가족 이름표를 붙였으면 그 이름, 아니면 캐릭터 이름. 둘이 같은 캐릭터면 누군지 몰라서 P1·P2로
const slotLabel = i => (!game.demo && settings.mode === 'cpu' && i === 1) ? 'CPU' : N.who(i);
const powLabel = p => p < 0.25 ? '살살' : p > 0.7 ? '세게' : '보통';

// ============================================================
// 공 물리 — 공기저항 · 마그누스(스핀 양력) · 스핀에 따라 달라지는 바운드
//  - 친 순간 궤적 전체를 1/240초 간격으로 미리 계산해 두고, 그리는 동안엔 보간만 함
//  - spin: +1 강한 탑스핀(약 3000rpm) · 0 플랫 · -1 강한 슬라이스(약 2200rpm 백스핀)
//  - 테니스공 57g · 반지름 3.35cm, 하드코트 (세로 반발 0.75 안팎, 마찰 0.62)
// ============================================================
const BALL = { R: 0.0335, K: 1.2 * Math.PI * 0.0335 * 0.0335 / (2 * 0.057), INERT: 0.55, MU: 0.62, DT: 1 / 240, WALL_X: 10, WALL_Y: 6.2 };
const spinRate = sp => (sp >= 0 ? 314 : 230) * sp;                                // rad/s
const spinLabel = sp => sp >= 0.3 ? '탑스핀' : sp <= -0.25 ? '슬라이스' : '플랫';
const autoSpin = pow => pow < 0.25 ? 0.35 : pow > 0.7 ? 0.15 : 0.5;   // 방향을 모를 때(키보드 등): 로브·보통은 탑스핀, 세게는 플랫

// 공기 힘(항력 + 마그누스)까지 더한 가속도 → ACC. w: 탑스핀(+)·백스핀(-) 회전 속도 rad/s
const ACC = { x: 0, y: 0, z: 0 };
function ballAcc(vx, vy, vz, w) {
  const v = Math.hypot(vx, vy, vz), vh = Math.hypot(vx, vy), vs = Math.abs(w) * BALL.R;
  let cd = 0.508, cl = 0;   // 회전할수록 항력·양력 계수가 커짐 (테니스공 풍동 실험식)
  if (vs > 1e-3 && v > 1e-3) { const q = v / vs; cd += 1 / Math.pow(22.503 + 4.196 * Math.pow(q, 2.5), 0.4); cl = 1 / (2.022 + 0.981 * q); }
  const kd = BALL.K * cd * v;
  ACC.x = -kd * vx; ACC.y = -kd * vy; ACC.z = -C.g - kd * vz;
  if (cl > 0 && vh > 1e-3) {   // 진행 방향에 수직: 탑스핀은 아래로 눌러 뚝 떨어지고, 백스핀은 떠오름
    const kl = BALL.K * cl * v * Math.sign(w);
    ACC.x += kl * vx / vh * vz; ACC.y += kl * vy / vh * vz; ACC.z -= kl * vh;
  }
}
function stepBall(b, dt) {   // 중점법 한 걸음
  ballAcc(b.vx, b.vy, b.vz, b.w);
  const mx = b.vx + ACC.x * dt / 2, my = b.vy + ACC.y * dt / 2, mz = b.vz + ACC.z * dt / 2;
  ballAcc(mx, my, mz, b.w);
  b.x += mx * dt; b.y += my * dt; b.z += mz * dt;
  b.vx += ACC.x * dt; b.vy += ACC.y * dt; b.vz += ACC.z * dt;
  b.w *= 1 - 0.02 * dt;      // 공중에선 회전이 아주 조금씩 줄어듦
}
// 바운드: 세로는 반발계수, 가로는 바닥 마찰. 닿는 면이 미끄러지는 동안 마찰로 느려지며 탑스핀이 붙고,
// 구르기 시작하면 마찰이 멈춤 → 탑스핀은 덜 느려지고 높게 튀며(킥), 슬라이스는 낮게 미끄러짐
function bounceBall(b) {
  const vin = -b.vz, e = clamp(0.81 - 0.0085 * vin, 0.62, 0.8), vh = Math.hypot(b.vx, b.vy);
  if (vh > 1e-3) {
    const vc = vh - BALL.R * b.w;   // 바닥에 닿는 점의 미끄럼 속도
    const dv = Math.sign(vc) * Math.min(BALL.MU * (1 + e) * vin, BALL.INERT * Math.abs(vc) / (1 + BALL.INERT));
    const k = (vh - dv) / vh;
    b.vx *= k; b.vy *= k; b.w += dv / (BALL.INERT * BALL.R);
  }
  b.vz = e * vin;
}

// from → to(바닥)에 T초 뒤 떨어지는 초속도. 중력만 있을 때 값에서 출발해 빗나간 만큼 고치기를 반복
function aimBall(from, to, T, w, guess) {
  const n = Math.max(1, Math.ceil(T / BALL.DT)), dt = T / n, b = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 };
  let vx, vy, vz, netZ = 99;
  if (guess) { vx = guess.x; vy = guess.y; vz = guess.z; }
  else { vx = (to.x - from.x) / T; vy = (to.y - from.y) / T; vz = (0.5 * C.g * T * T - from.z) / T; }
  for (let it = 0; it < 30; it++) {
    b.x = from.x; b.y = from.y; b.z = from.z; b.vx = vx; b.vy = vy; b.vz = vz; b.w = w; netZ = 99;
    for (let i = 0; i < n; i++) {
      const py = b.y, pz = b.z;
      stepBall(b, dt);
      if ((py - C.net) * (b.y - C.net) < 0) netZ = pz + (b.z - pz) * (C.net - py) / (b.y - py);
    }
    const ex = to.x - b.x, ey = to.y - b.y, ez = -b.z;
    vx += ex / T; vy += ey / T; vz += ez / T;
    if (ex * ex + ey * ey + ez * ez < 1e-4) break;
  }
  return { x: vx, y: vy, z: vz, netZ };
}

// 궤적 전체 기록 (바운드 · 구르기 · 코트 둘레 펜스)
function traceBall(s, from, v, w, dur) {
  const dt = BALL.DT, n = Math.ceil(dur / dt), P = new Float32Array(3 * (n + 1)), bounces = [];
  const b = { x: from.x, y: from.y, z: from.z, vx: v.x, vy: v.y, vz: v.z, w };
  const WY0 = -BALL.WALL_Y, WY1 = C.len + BALL.WALL_Y;
  let rolling = false;
  P[0] = b.x; P[1] = b.y; P[2] = b.z;
  for (let i = 1; i <= n; i++) {
    if (rolling) {
      const vh = Math.hypot(b.vx, b.vy), k = vh > 1e-3 ? Math.max(0, vh - 1.2 * dt) / vh : 0;
      b.vx *= k; b.vy *= k; b.x += b.vx * dt; b.y += b.vy * dt;
    } else {
      const px = b.x, py = b.y, pz = b.z, pvx = b.vx, pvy = b.vy, pvz = b.vz;
      stepBall(b, dt);
      // 첫 바운드 전에 네트보다 낮게 지나가면 걸려서 친 사람 쪽으로 툭 떨어짐 (튀고 굴러 되돌아오는 공은 네트 실수가 아님)
      if (s.netT == null && !bounces.length && (py - C.net) * (b.y - C.net) < 0) {
        const f = (C.net - py) / (b.y - py), zx = pz + (b.z - pz) * f, xx = px + (b.x - px) * f;
        if (zx < netTop(xx)) {
          s.netT = (i - 1 + f) * dt;
          b.x = xx; b.y = C.net - Math.sign(b.y - py) * 0.06; b.z = Math.max(0.02, zx);
          b.vx *= 0.3; b.vy *= -0.12; b.vz = Math.min(0, b.vz) * 0.3; b.w = 0;
        }
      }
      if (b.z <= 0 && b.vz < 0) {   // 바닥에 닿은 순간으로 되돌려 바운드
        const f = pz / (pz - b.z);
        b.x = px + (b.x - px) * f; b.y = py + (b.y - py) * f; b.z = 0;
        b.vx = pvx + (b.vx - pvx) * f; b.vy = pvy + (b.vy - pvy) * f; b.vz = pvz + (b.vz - pvz) * f;
        bounces.push({ t: (i - 1 + f) * dt, x: b.x, y: b.y, v: Math.hypot(b.vx, b.vy, b.vz) });   // v: 바닥에 닿는 속도 (소리 크기)
        bounceBall(b);
        if (b.vz < 0.5) { b.vz = 0; rolling = true; }
        const rest = (1 - f) * dt;
        b.x += b.vx * rest; b.y += b.vy * rest; b.z += b.vz * rest;
      }
    }
    if (b.y < WY0 || b.y > WY1) { b.y = clamp(b.y, WY0, WY1); b.vy *= -0.3; b.vx *= 0.6; b.w *= -0.3; }   // 되돌아가면 회전도 진행 방향 기준으로 반대
    if (Math.abs(b.x) > BALL.WALL_X) { b.x = clamp(b.x, -BALL.WALL_X, BALL.WALL_X); b.vx *= -0.3; b.vy *= 0.6; }
    P[3 * i] = b.x; P[3 * i + 1] = b.y; P[3 * i + 2] = b.z;
  }
  const b0 = bounces[0] || { t: dur, x: b.x, y: b.y };
  s.path = P; s.n = n; s.bounces = bounces; s.T1 = b0.t; s.xb = b0.x; s.yb = b0.y;
}

function ballPos(s, t) {
  const f = clamp((t - s.t0) / BALL.DT, 0, s.n), i = Math.min(s.n - 1, Math.floor(f)), u = f - i, P = s.path, o = 3 * i;
  return { x: P[o] + (P[o + 3] - P[o]) * u, y: P[o + 1] + (P[o + 4] - P[o + 1]) * u, z: P[o + 2] + (P[o + 5] - P[o + 2]) * u };
}

// 네트 윗줄 높이: 가운데 0.914m, 기둥 쪽 1.07m
const netTop = x => C.netH + (1.07 - C.netH) * clamp(Math.abs(x) / (C.dblHalfW + 0.914), 0, 1);

// 출발점 → 착지점을 flight초에 날아가는 궤적 (선수 상태는 안 건드림). 네트에 걸리면 조금 느리게(높게) 띄움
// intoNet: 실수로 네트에 걸리는 공이라 높이를 고치지 않음
function planShot(from, to, flight, spin, intoNet = false) {
  const w = spinRate(spin);
  let Tf = flight, v = null;
  for (let k = 0; k < 40; k++) {
    v = aimBall(from, to, Tf, w, v);
    if (intoNet || v.netZ >= C.netH + 0.22) break;
    Tf += 0.035;
  }
  const s = { spin, speed: Math.hypot(v.x, v.y, v.z) * 3.6 };   // 친 순간 속도 km/h
  traceBall(s, from, v, w, Tf + 3.5);
  return s;
}

function makeShot(hitter, from, to, flight, kind, special = false, spin = 0, intoNet = false, t0 = T()) {
  // 아웃: 옆줄 밖, 또는 너무 길게 (서브는 서비스 박스 밖)
  const outY = kind === 'serve' ? Math.abs(to.y - C.net) > C.svc + 0.03 : to.y < -0.03 || to.y > C.len + 0.03;
  const s = Object.assign(planShot(from, to, flight, spin, intoNet), {
    hitter, receiver: 1 - hitter, kind, special, t0,
    out: Math.abs(to.x) > C.halfW + 0.03 || outY,
    resolved: false, miss: '', bounced: false, nb: 0, trail: [],
  });
  computeIntercept(s);
  return s;
}

// 받는 선수가 칠 지점·시각(이상적인 타이밍)과 도달 가능 여부 계산
function computeIntercept(s) {
  const r = players[s.receiver], now = T() - slowLag(), P = s.path, dt = BALL.DT, REACT = 0.26;   // REACT: 공을 보고 움직이기 시작하는 데 걸리는 시간 (스플릿 스텝 포함) · 장면이 뜸한 기기는 공이 그만큼 먼저 떠난 것으로 치니까, 받는 사람이 뛸 시간도 그때부터 셈
  const at = i => ({ t: s.t0 + i * dt, x: P[3 * i], y: P[3 * i + 1], z: P[3 * i + 2] });
  const hSpeed = i => { const a = Math.max(0, i - 1), b = Math.min(s.n, i + 1); return Math.hypot(P[3 * b] - P[3 * a], P[3 * b + 1] - P[3 * a + 1]) / ((b - a) * dt); };
  const i1 = Math.min(s.n, Math.ceil(s.T1 / dt));                                              // 첫 바운드 직후
  const i2 = s.bounces.length > 1 ? Math.min(s.n, Math.floor(s.bounces[1].t / dt)) : s.n;       // 두 번째 바운드 전
  let hit = null, speed = 0;
  // 로브는 튀기 전에 머리 위에서 받기 (스매시 찬스): 높이 뜬 걸 보고 앞으로 뛰어들어(DASH) 2.3m로 내려올 때, 늦으면 1.95m까지 내려왔을 때. 그래도 못 따라가는 낮은 로브는 튄 뒤에
  s.dash = 1;
  if (s.kind === 'lob') {
    const run = game.coop ? 1 : DASH;
    for (let i = 1; i < i1; i++) {
      const z = P[3 * i + 2]; if (z > 2.3 || z >= P[3 * i - 1]) continue;
      if (z < 1.95) break;
      const cand = at(i), okY = s.receiver === 1 ? (cand.y > C.net + 4 && cand.y < BACK_LIMIT[1]) : (cand.y < C.net - 4 && cand.y > BACK_LIMIT[0]);
      if (okY && Math.hypot(cand.x - racketX(s.receiver) * 0.35 - r.x, cand.y - r.y) <= r.speed * run * Math.max(0, cand.t - now - REACT)) { hit = cand; speed = hSpeed(i); s.dash = run; break; }
      if (game.coop) break;   // 함께 랠리는 느긋하게: 못 따라가면 튄 뒤에
    }
  }
  if (!hit) {
    // 바운드 뒤 1m 높이로 내려올 때(낮게 튀면 최고점)에 치기, 너무 깊으면 물러날 수 있는 곳까지
    let ia = i1;
    for (let i = i1 + 1; i < i2; i++) if (P[3 * i + 2] > P[3 * ia + 2]) ia = i;
    let ih = ia;
    const low = helped(s.receiver) ? HELP.high : 1;   // 아이 도움: 높이 튀는 공을 조금 일찍 (두 번 튀기까지 남는 박자가 길어짐)
    if (P[3 * ia + 2] > low + 0.05) while (ih < i2 - 1 && P[3 * ih + 2] > low) ih++;
    const lim = BACK_LIMIT[s.receiver], deep = i => (s.receiver === 0 ? P[3 * i + 1] < lim : P[3 * i + 1] > lim);
    if (deep(ih)) { let i = i1; while (i < ih && !deep(i)) i++; ih = i; }
    ih = Math.min(s.n, Math.max(ih, i1 + Math.round(0.08 / dt)));
    hit = at(ih); hit.z = Math.max(0.2, hit.z); speed = hSpeed(ih);
  }
  s.hit = hit;
  // 포핸드·백핸드: 지금 선 자리에서 공이 라켓 쪽으로 오면 포핸드, 반대쪽이면 백핸드. 높은 공은 머리 위로. 몸 쪽으로 바로 오는 공(close)은 어느 쪽으로 쳐도 됨
  const rx = racketX(s.receiver);
  s.side = hit.z > 1.8 || (hit.x - r.x) * rx > -0.3 ? 'fh' : 'bh'; s.close = Math.abs(hit.x - r.x) < 0.5;
  const off = hit.z > 1.8 ? 0.35 : 0.7;
  s.stand = { x: hit.x - rx * off * (s.side === 'fh' ? 1 : -1), y: hit.y };
  const dist = Math.hypot(s.stand.x - r.x, s.stand.y - r.y);
  s.reachable = !s.out && s.netT == null && (game.coop || dist <= r.speed * s.dash * Math.max(0, hit.t - now - REACT) + 0.35);
  s.W = clamp(0.26 - speed * 0.0076, 0.13, 0.23);   // 판정 창(±초): 빠른 공일수록 좁음 (speed = 타점에서 공의 수평 속도 m/s)
  if (game.coop) s.W *= COOP.tight(game.rally);
  s.W0 = s.W;
  s.W = Math.max(s.W, Math.min(s.W * wideFor(s.receiver), s.bounces.length > 1 ? s.t0 + s.bounces[1].t - hit.t - 0.03 : 1));   // 쉬움·아이 도움은 넉넉하게 (두 번 튀기 전까지만)
  if (!s.out && s.netT == null) { r.tx = s.stand.x; r.ty = s.stand.y; }
}

// ============================================================
// 함께 랠리: 둘이 힘을 합쳐, 공 세 개로 몇 번이나 주고받나
//  - 이기고 지는 사람이 없음. 서브는 늘 들어가고, 친 공은 네트나 줄에 안 걸리고, 못 따라가는 공도 없음 → 박자만 맞추면 이어짐
//  - 오래 이어질수록 공이 빨라지고, 서른 번부터는 맞히는 박자도 조금씩 좁아짐. 공 하나로 백 번이면 만점 (다음 공으로)
//  - 혼자면 CPU가 받아 줌 (안 놓침). 기록은 둘이·혼자, 아이 도움을 썼는지에 따라 따로
// ============================================================
const COOP = { balls: 3, full: 100, speed: 7.5, pace: n => Math.max(0.56, 1.14 - 0.012 * n), tight: n => clamp(1 - 0.011 * (n - 30), 0.5, 1) };
const TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'], ONES = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'];
const countKo = n => n >= 200 ? `${n}` : (n >= 100 ? '백' : '') + (n % 100 === 20 ? '스무' : TENS[Math.floor(n % 100 / 10)] + ONES[n % 10]);   // 심판이 세는 말: 23 → 스물세
const coopSum = () => game.runs.reduce((a, b) => a + b, 0) + (game.state === 'rally' ? game.rally : 0);
const coopKey = aid => settings.mode + (aid ? '+' : '');
const coopBest = (aid = game.aid) => { const b = S.get('tennis.coopBest', null), v = b && b[coopKey(aid)]; return Number.isFinite(v) && v > 0 ? v : 0; };
const coopPrior = () => { const k = coopKey(game.aid); if (!(k in game.prior)) game.prior[k] = coopBest(); return game.prior[k]; };   // 이 판을 하기 전의 기록 (공이 끝날 때마다 새 기록을 남겨서, 도중에 그만둬도 안 사라짐)
const yay = (text, color = '#fde68a') => { game.yay = { text, color, t: T() }; };
const cheers = i => game.state === 'matchEnd' && (game.coop || i === game.winner);   // 결과 장면에서 기뻐하는 사람 (함께 랠리는 둘 다)

function coopHit() {   // 이어질 때마다: 고비마다 응원하고, 지난 기록을 넘는 순간 알림
  game.aid = game.aid || helped(0) || helped(1); const n = game.rally, best = coopPrior();
  if (coopSum() >= 60) stick('t-team'); if (n >= COOP.full) stick('t-hundred');
  if (n >= COOP.full) { game.shot.resolved = true; endBall(-1, '만점!', '#facc15'); return; }
  if (best && !game.topped && coopSum() > best) { game.topped = true; yay('새 기록!', '#facc15'); sfx.applause(0.9); umpire('새 기록!'); return; }
  if (n % 10 === 0) { yay(`${n}번!`); spawnSparks(ballPos(game.shot, T()), '#facc15', 26); sfx.applause(clamp(0.3 + n * 0.008, 0.3, 0.9)); umpire(`${countKo(n)} 번!`); }
}
function endBall(lost, text, color) {   // 공 하나가 끝남. lost: 놓친 사람 (만점이면 -1)
  const n = game.rally, left = COOP.balls - game.runs.length - 1, p = players[lost];
  game.state = 'pointEnd'; game.stateT = T(); game.cpuSwing = null; game.crowdT = T(); game.yay = null;
  game.longest = Math.max(game.longest, n); game.runs.push(n); coopPrior();
  if (coopSum() > coopBest()) { const all = S.get('tennis.coopBest', null); S.set('tennis.coopBest', Object.assign({}, all && typeof all === 'object' ? all : {}, { [coopKey(game.aid)]: coopSum() })); }
  game.log.push({ winner: 1 - lost, text, rally: n, kind: game.shot ? game.shot.kind : '' });
  if (p) { p.flash = text; p.flashT = T(); }
  if (p && n < 8 && (text === '빠름!' || text === '늦음!') && !isCPU(lost) && !helped(lost) && ++game.slip[lost] >= 2 && !game.told) {
    game.told = true; showToast(settings.mode === 'cpu' ? '어려우면 잠깐 멈추고 ‘아이 도움’을 켜 보세요' : `${N.who(lost ? 1 : 0, '이', '가')} 어려워하면 잠깐 멈추고 ‘아이 도움’을 켜 주세요`);
  }
  showMsg(n ? `${n}번!` : text, lost < 0 ? '#facc15' : n ? '#fde68a' : color, [lost < 0 ? '만점이에요!' : n ? text.replace('!', '') : '', left ? `공 ${left}개 남았어요` : ''].filter(Boolean).join(' · '));
  sfx.point(); if (n >= 10 && lost >= 0) sfx.groan(); else sfx.applause(clamp(0.25 + n * 0.02, 0.25, 1));
  for (const i of [0, 1]) rumblePlayer(i, 0.3, 120);
  if (n) umpire(`${countKo(n)} 번`);
}
function finishCoop() {
  game.state = 'matchEnd'; game.stateT = T(); game.winner = -1; game.cpuSwing = null; game.crowdT = T();
  const sum = coopSum(), best = coopPrior(), fresh = sum > best;
  players.forEach((p, i) => { p.x = p.tx = i ? 0.95 : -0.95; p.y = p.ty = 2.3; p.swingT = -9; p.flash = ''; });   // 나란히 앞으로 나와서 둘 다 폴짝
  $('resTitle').textContent = sum ? `${settings.mode === '2p' ? '둘이서' : '모두'} ${sum}번!${fresh ? ' 🏆' : ''}` : '괜찮아요, 다시 해 봐요!';
  $('resHint').textContent = `${PADS.goText()} = 다시 하기`;
  $('resTitle').style.color = '#c8602f';
  $('resBody').innerHTML = `<b class="coop-best">${fresh ? `★ 새 기록!${best ? ` 지난 기록은 ${best}번` : ''}` : best ? `최고 기록 ${best}번` : '한 번 더 해 볼까요?'}${game.aid && (fresh || best) ? ' (아이 도움)' : ''}</b><br>공마다 ${game.runs.join(' · ')}번 · 가장 길게 ${game.longest}번 · 나이스 샷 ${game.nice[0]} / ${game.nice[1]}`;
  $('result').classList.remove('hidden');
  sfx.cheer(fresh ? 2.6 : 1.6); A.jingle(true); snd.holdUntil = T() + 3.2;
  if (sum) umpire(`모두 ${countKo(sum)} 번!${fresh && best ? ' 새 기록입니다' : ''}`);
}

// ============================================================
// 경기 진행
// ============================================================
function showMsg(text, color = '#fff', sub = '') { game.msg = { text, color, sub, t: T() }; }

// ---------- 서브: 한 번 휘둘러 토스 → 공이 제일 높을 때 다시 휘둘러 치기. 실수하면 폴트, 두 번 연속이면 더블 폴트 ----------
const TOSS = { z0: 1.3, vz: 5.94, top: 0.606, fall: 1.45 };   // 손 높이 1.3m에서 3.1m까지 올라갔다가 떨어짐 (초)
const tossZ = dt => TOSS.z0 + TOSS.vz * dt - 0.5 * C.g * dt * dt;

function startServe(again = false) {
  if (!again) game.faults = 0;                 // again: 폴트 뒤 두 번째 서브 (점수·자리 그대로)
  game.state = 'serve'; game.stateT = T(); game.shot = null; game.cpuSwing = null; game.rally = 0;
  game.serveStage = 'ready'; game.toss = null;
  game.serveSide = (game.points[0] + game.points[1] + (game.coop ? game.runs.length >> 1 : 0)) % 2 === 0 ? 1 : -1;   // 1=듀스 코트(서버 기준 오른쪽)
  const sv = game.server, rc = 1 - sv;
  const right = i => (i === 0 ? 1 : -1);      // 각 선수 기준 오른쪽의 월드 x 방향
  const a = players[sv], b = players[rc];
  a.x = a.tx = game.serveSide * right(sv) * 0.9; a.y = a.ty = BASE[sv];
  b.x = b.tx = game.serveSide * right(rc) * 2.0; b.y = b.ty = BASE[rc];
  if (isCPU(sv)) game.cpuServeAt = T() + rand(0.9, 1.4);
}

function tossBall(pi) {
  const p = players[pi], t = T();
  game.serveStage = 'toss';
  game.toss = { t0: t, x: p.x + racketX(pi) * 0.25, y: p.y + (pi === 0 ? 0.3 : -0.3) };
  sfx.toss();
  if (isCPU(pi)) {   // CPU는 꼭대기 근처에서 침 (실력별 오차)
    const lv = game.demo ? 2 : settings.cpuLevel;
    game.cpuServeAt = t + TOSS.top + gauss() * (game.coop ? 0.03 : [0.11, 0.08, 0.05][lv]);
    game.cpuServePow = rand(0.45, game.demo ? 1 : [0.7, 0.85, 1][lv]);
  }
}

// 스윙 시각에서 빼는 시간: '타이밍 보정' + 느린 기기에서 화면이 더 늦게 보이는 만큼
//  장면이 뜸하면(TV에서 1초에 20장면) 지금 보이는 공은 한 장면 반쯤 전의 공이라, 보이는 대로 딱 맞춰 눌러도 '늦음'이 됨. 60장면이면 0
const slowLag = () => clamp((1 / (gfx.dispFps || 60) - 1 / 60) * 1.5, 0, 0.15), lag = () => settings.latencyMs / 1000 + slowLag();

function serve(pi, pow, tSwing) {
  const p = players[pi], second = game.faults > 0;
  const dt = tSwing - lag() - game.toss.t0;
  const e = clamp((dt - TOSS.top) / 0.3, -1.5, 1.5) * (helped(pi) || game.coop ? 0.35 : 1);   // 0 = 꼭대기, - 올라가는 중(일찍), + 떨어지는 중(늦게)
  if (second) pow = Math.min(pow, 0.75);              // 두 번째 서브는 안전하게
  if (game.coop) pow = Math.min(pow, 0.55);           // 함께 랠리: 받기 좋게 (그리고 늘 들어가게)
  const right = pi === 0 ? 1 : -1, sign = -game.serveSide * right;   // 대각선 반대편 서비스 박스
  // 일찍 치면 길게, 늦으면 짧게(많이 늦으면 네트). 세게 칠수록 라인에 가까워져 폴트 위험
  const deep = (second ? rand(3.2, 4.8) : rand(3.6, 5.8)) + Math.max(0, pow - 0.6) - e * 2.2, depth = game.coop ? clamp(deep, 3.4, 5.8) : deep;
  const intoNet = !game.coop && (e > 0.8 || (e > 0.4 && Math.random() < (e - 0.4) * 1.2));
  const fromZ = clamp(tossZ(clamp(dt, 0.15, TOSS.fall)), 1.4, 3.1);
  const from = { x: game.toss.x, y: game.toss.y, z: fromZ };
  let to = { x: sign * (rand(0.7, 3.5) + Math.max(0, Math.abs(e) - 0.5) * 1.6), y: pi === 0 ? C.net + depth : C.net - depth };
  let flight = flightTo(1 - pi, lerp(1.15, 0.66, pow) * (second ? 1.12 : 1));
  if (intoNet) {
    const ny = pi === 0 ? C.net + 0.6 : C.net - 0.6;
    flight *= Math.abs(ny - from.y) / Math.abs(to.y - from.y);
    to = { x: to.x * 0.6, y: ny };
  }
  const tc = clamp(game.toss.t0 + dt, game.toss.t0, T());   // 맞힌 순간 (보정한 스윙 시각)
  const s = makeShot(pi, from, to, Math.max(0.3, flight), 'serve', false, second ? 0.6 : lerp(0.5, 0.1, pow), intoNet, tc);   // 두 번째는 킥(탑스핀)
  game.shot = s; game.state = 'rally'; game.stateT = T(); game.rally = 0; game.serveStage = 'hit';
  p.tx = 0; p.ty = BASE[pi]; p.anim = 'serve';
  p.lastSpin = s.spin; p.lastSpeed = s.speed; p.lastSpeedT = T();
  if (Math.abs(e) < 0.3 && !intoNet && !s.out) { p.flash = '나이스 서브!'; p.flashT = T(); }
  sfx.hit(pow, { spin: s.spin, perfect: Math.abs(e) < 0.3, kind: 'serve' }); spawnSparks(from, '#fde68a', 8); rumblePlayer(pi, 0.5, 60);
  scheduleCPU(s);
}

// 서브 실수: 첫 번째면 폴트 후 두 번째 서브, 두 번째도 실수면 더블 폴트로 상대 점수
function serveFault(s, net) {
  s.resolved = true;
  if (game.faults > 0) { endPoint(s.receiver, '더블 폴트!', '#fbbf24', '더블 폴트'); return; }
  game.faults = 1; game.state = 'fault'; game.stateT = T(); game.cpuSwing = null;
  showMsg(net ? '네트 폴트!' : '폴트!', '#fbbf24', '두 번째 서브');
  umpire('폴트');
}

// CPU가 받을 차례면 스윙 시각을 미리 정해둠 (실력별 오차)
function scheduleCPU(s) {
  game.cpuSwing = null;
  const r = s.receiver;
  if (!isCPU(r) || s.out || !s.reachable) return;
  if (game.coop) { game.cpuSwing = { player: r, at: s.hit.t + clamp(gauss() * 0.015, -0.03, 0.03), pow: rand(0.4, 0.62), spin: rand(0.3, 0.6) }; return; }   // 함께 랠리의 짝꿍: 안 놓치고 치기 좋게 받아 줌
  const lv = game.demo ? 2 : settings.cpuLevel;
  // 쉬움은 이기고 있으면 실수가 늘어서 아이를 기다려 줌
  const lead = (game.games[r] - game.games[1 - r]) * 2 + game.points[r] - game.points[1 - r];
  const sigma = [0.13 + clamp(lead, 0, 3) * 0.04, 0.075, 0.05][lv];
  let aim = 0;
  if (Math.random() < [0.25, 0.4, 0.55][lv]) aim = (Math.random() < 0.5 ? -1 : 1) * rand(0.35, 0.75) * s.W;   // 각도 노리기
  const at = s.hit.t + aim + gauss() * sigma;
  let pow = rand(0.32, [0.7, 0.85, 1.0][lv]);
  if (s.hit.z > 1.9 && lv === 0) pow = rand(0.32, 0.48);   // 쉬움은 스매시를 안 함
  else if (s.hit.z > 1.9 && Math.random() < 0.8) pow = rand(0.6, 1);
  else if (Math.random() < 0.08) pow = rand(0.05, 0.22);   // 가끔 로브
  // 스핀: 대부분 탑스핀, 낮게 깔린 공이나 가끔은 슬라이스, 세게 칠 땐 플랫도
  let spin = rand(0.3, 0.85);
  if ((s.hit.z < 0.35 && Math.random() < 0.5) || Math.random() < [0.1, 0.14, 0.18][lv]) spin = -rand(0.35, 0.9);
  else if (pow > 0.8 && Math.random() < 0.5) spin = rand(0, 0.25);
  game.cpuSwing = { player: r, at, pow, spin };
}

// 스윙 동작 종류: 서브·스매시는 머리 위, 그 밖엔 휘두른 쪽(모르면 공이 오는 쪽) 포핸드·백핸드
function swingAnim(pi, side) {
  if (game.state === 'serve' && game.server === pi) return game.serveStage === 'toss' ? 'serve' : 'toss';
  const s = game.shot, incoming = game.state === 'rally' && s && s.receiver === pi && !s.resolved;
  if (incoming && s.hit.z > 1.85) return 'smash';
  return (side || (incoming ? s.side : 'fh')) === 'bh' ? 'backhand' : 'drive';
}
const handSide = (pi, side) => side && settings.lefty[pi] ? (side === 'fh' ? 'bh' : 'fh') : side;   // 왼손잡이는 반대로

// '휘둘러'요 · 휘둘러서 / 'A 버튼을 눌러'요 …: 그 사람이 쥔 것에 맞는 말
function swingWord(pi) {
  const { hold, pad } = PADS.grip(pi);
  return hold === 'joy' ? '휘둘러' : pad ? PADS.okText(pad) + '을 눌러' : (pi === 0 ? 'S' : 'K') + ' 키를 눌러';
}
// 그 사람이 쥔 것으로 치는 법 [[버튼, 세기] …]. 조이콘은 휘두르니까 글로, 이름을 모르는 패드는 없음 (빈 목록)
function howKeys(pi, fresh) {
  const { kind, btn } = PADS.grip(pi, fresh);
  if (kind === 'side') return [['오른쪽 버튼', '보통'], ['왼쪽 버튼', '세게'], ['위 버튼', '살살']];
  if (kind === 'pad') return [[btn(0), '보통'], [btn(5), '세게'], [btn(4), '살살'], ...(PADS.tv ? [] : [[btn(1), '슬라이스']])];   // TV는 B 자리를 길게 누르면 앱이 꺼져서 뺌
  return kind === 'key' ? [['S', 'D', 'A', 'X'], ['K', 'L', 'J', ',']][pi].map((k, i) => [k, ['보통', '세게', '살살', '슬라이스'][i]]) : [];
}
const howLine = pi => PADS.grip(pi).hold === 'joy' ? '공이 오면 휘둘러요 · 세게 칠수록 빨라요' : howKeys(pi).map(k => k.join(' ')).join(' · ').replace(/ 버튼 /g, ' ');
// 조이콘 스윙은 휘두르기 시작한 순간 화면 속 라켓도 바로 움직이고, 실제로 돈 각도만큼 따라감
const SWING_ARC = 150;   // 이만큼(도) 돌리면 화면 스윙이 끝까지 감
function motionStart(pi, jc) {
  if (pi == null || pi < 0 || game.paused || isCPU(pi) || !jc.motion) return;
  const p = players[pi], t = T();
  p.motion = jc.motion; p.motionJc = jc; p.motionT = t;
  p.swingT = t; p.swingLive = true; p.anim = swingAnim(pi, null);
}
function followMotion(t) {
  for (const p of players) {
    const m = p.motion;
    if (!m) continue;
    const d = JC.swingDir(p.motionJc), side = handSide(p.i, d.side);
    if (side && (p.anim === 'drive' || p.anim === 'backhand')) p.anim = side === 'bh' ? 'backhand' : 'drive';
    if (d.spin != null) p.swingSpin = d.spin;
    p.swingT = t - Math.min(1, m.angle / SWING_ARC) * SWING_DUR;   // 끝나면 그 자리부터 원래 속도로 마저 휘두름
    if (!m.active || t - p.motionT > 1.5) p.motion = null;
  }
}

// 서브·스매시로 내려친 쪽(세상 기준 회전축)을 조이콘마다 기억해 두고, 그와 견줌: + 내려침 · - 들어 올리거나 머리 뒤로 넘김 · 0 아직 모르거나 옆으로
//  (들고 있을 때 가리키는 쪽을 앞으로 보고 가리면, 라켓을 세워 쥔 사람은 앞뒤가 바뀜)
const spinAxis = jc => { const a = jc.sw, n = a ? Math.hypot(a.x, a.y, a.z) : 0; return n ? { x: a.x / n, y: a.y / n, z: a.z / n, peak: jc.peak } : null; };
function overOf(jc) { const a = spinAxis(jc), b = jc.tnDown; return a && b ? a.x * b.x + a.y * b.y + a.z * b.z : 0; }
function learnDown(jc, a = spinAxis(jc)) {   // a: 친 것으로 정해진 스윙. 배운 것과 반대쪽이면 더 센 쪽이 내려친 것 (돌아서서 치기 시작해도 다시 배움)
  const b = jc.tnDown; if (!a) return;
  if (!b || a.x * b.x + a.y * b.y + a.z * b.z < 0) { if (!b || a.peak > 0.9 * b.peak) jc.tnDown = a; return; }
  const x = b.x + 0.4 * (a.x - b.x), y = b.y + 0.4 * (a.y - b.y), z = b.z + 0.4 * (a.z - b.z), n = Math.hypot(x, y, z) || 1; jc.tnDown = { x: x / n, y: y / n, z: z / n, peak: Math.max(b.peak * 0.8, a.peak) };
}
const slowToss = () => game.serveStage === 'ready' && T() - game.stateT > 4;   // 토스를 4초 넘게 못 던지고 있음 → 살살 휘둘러도 던짐 (늘 그러면 손만 움직여도 던져 버림)
const anySide = pi => helped(pi) || !settings.sideCheck || !!(game.shot && game.shot.close);   // 포핸드·백핸드를 안 가릴 때 (아이 도움 · 판정 끄기 · 몸 쪽으로 오는 공)
// 살살 휘두른 것도 제때면 맞음 (아이·어르신). 천천히 흔들고만 있어도 맞지는 않게, 공이 온 뒤 처음으로 그쪽으로 휘두른 것만. 뒤로 빼거나 들어 올리는 중이면 아직 아님. 아이 도움을 켰으면 흔들고만 있어도 맞음
function faintOk(pi, side, at, jc) {
  const s = game.shot;
  if (game.state === 'serve') return game.server === pi && (game.serveStage === 'toss' ? overOf(jc) > -0.2 && Math.abs(at - game.toss.t0 - TOSS.top) < (helped(pi) ? 0.45 : 0.25) : slowToss());
  if (game.state !== 'rally' || !s || s.receiver !== pi || at < s.t0 + 0.1) return false;
  if (helped(pi) && at >= s.hit.t - s.W) return true;
  if (s.hit.z > 1.8 ? overOf(jc) < -0.2 : !anySide(pi) && side && side !== s.side) return false;
  if (at < s.hit.t - s.W) { s.nudge = (s.nudge || 0) + (side && s.hit.z <= 1.8 ? 2 : 1); s.early = true; return false; }
  return !(s.nudge > 1);
}
// 모든 스윙 입력(조이콘·키보드·패드·CPU)이 모이는 곳. tSwing은 게임 시간
// spin·side는 휘두른 방향으로 정한 스핀과 포핸드('fh')·백핸드('bh') (모르면 null)
function doSwing(pi, pow, tSwing, spin, side = null, jc = null) {
  const p = players[pi], t = T();
  if (jc && jc.peak * JC.sensitivity < 482 && !faintOk(pi, side, tSwing - lag(), jc)) { jc.cool = 0; return; }   // 문턱을 낮춰서 알아챈 살살 스윙 (easeJoy)
  if (spin == null) spin = autoSpin(pow);
  if (t - p.motionT >= 0.4) { p.swingT = t; p.swingLive = false; p.anim = swingAnim(pi, side); }   // 조이콘이면 이미 휘두르는 중
  else if (side && (p.anim === 'drive' || p.anim === 'backhand')) p.anim = side === 'bh' ? 'backhand' : 'drive';
  const more = !!jc && t - p.lastPowT < 0.6;   // 뒤로 뺐다가 이어서 친 것: 한 번 휘두른 것으로 세고, 소리는 더 세질 때만
  if (!isCPU(pi) && !(more && pow <= p.lastPow)) sfx.whoosh(pow);
  if (!more) p.tries++;
  p.lastPow = pow; p.lastPowT = t; p.lastSpin = p.swingSpin = spin;
  if (game.state === 'select') { selReady(pi, true); return; }   // 캐릭터 선택 화면: 휘두르면 준비
  if (game.state === 'serve') {
    if (game.server !== pi) return;
    if (game.serveStage === 'ready') { if (t - game.stateT > 0.45) tossBall(pi); }
    else if (game.serveStage === 'toss' && t - game.toss.t0 > 0.18) {
      // 조이콘: 공이 꼭대기에 닿기 전에 팔을 들어 올리거나 라켓을 머리 뒤로 넘기는 동작은 치는 게 아님 → 곧이어 내려치는 스윙을 기다림. 어느 쪽인지 아직 모르면 붙잡아 뒀다가 안 이어지면 그걸로 침 (update)
      const at = tSwing - lag() - game.toss.t0 - TOSS.top, over = jc ? overOf(jc) : 1;
      if (over < 0.2 && at < (over < -0.2 ? 0.05 : -0.12)) { jc.cool = 0; if (at > -0.12 || (over > -0.2 && !(jc.lastPath > 0))) game.toss.held = { pow, tSwing, jc, axis: spinAxis(jc) }; return; }
      if (jc && Math.abs(at) < 0.2) learnDown(jc);
      serve(pi, pow, tSwing);
    }
    return;
  }
  if (game.state !== 'rally') return;
  const s = game.shot;
  if (!s || s.resolved || s.receiver !== pi || s.out) return;
  const d = tSwing - lag() - s.hit.t;
  if (s.miss) {   // 이미 너무 일찍 휘둘렀음. 그런데 조이콘으로 제때 더 세게 이어서 쳤으면 앞의 것은 치기 전 동작이었음: 곧바로 같은 쪽 = 라켓을 떨어뜨리며 치는 한 동작 · 반대쪽 = 뒤로 뺀 것 → '빠름!'이 아니라 '반대쪽!' (치고 나서 되돌아오는 팔은 더 약함)
    if (jc) jc.cool = 0;
    if (!(jc && side && s.hit.z <= 1.8 && Math.abs(d) <= s.W && (side === s.side ? jc.peak > s.missPeak && tSwing - s.missAt < 0.25 : jc.peak > 1.1 * s.missPeak))) return;
    s.miss = ''; s.missShow = 0;
  }
  if (d < -0.75) return;            // 공이 아직 멀리 있음 → 무시
  if (!s.reachable) return;         // 못 따라가는 공
  // 조이콘: 공이 오기 전에 공 쪽과 반대로 도는 스윙(머리 위 공이면 들어 올리는 스윙)은 뒤로 빼는 동작일 수 있고(back), 위아래로 도는 것(vague)도 진짜로 치기 바로 전 동작일 수 있음
  //  → 붙잡아 두고 이어지는 스윙을 기다림. 안 오면 그걸로 침 (updateRally)
  // 박자를 넉넉하게 봐 주는 사람(아이 도움·쉬움): 넉넉해진 만큼 일찍 휘두른 것도 붙잡아 뒀다가 공이 오면 침. 그 사이에 다시 휘두르면 그걸로
  const high = s.hit.z > 1.8, over = high && jc ? overOf(jc) : 0, back = !!jc && (high ? over < -0.2 : !!side && side !== s.side), vague = !!jc && !back && (high ? over < 0.2 : !side);
  if (d >= -s.W && (back ? d < s.W - 0.15 : vague ? d < 0 : wideFor(pi) > 1 && d < -s.W0)) {
    s.held = { pow, spin, side, jc, back, u: d / s.W, kept: d < -s.W0, axis: high ? spinAxis(jc) : null, till: back ? s.hit.t + (anySide(pi) ? 0.08 : Math.max(0.08, Math.min(s.W, d + 0.22))) : vague ? s.hit.t : s.hit.t - s.W0 / 2 }; if (jc) jc.cool = 0; return;
  }
  // 맞힌 순간 = 보정한 스윙 시각. 조이콘은 감지에 0.09초+보정만큼 늦게 알려 주므로 지금 공 위치가 아니라 그때 위치에서 쳐 보냄
  if (Math.abs(d) <= s.W) { if (high && jc && over > -0.2) learnDown(jc); hitBall(pi, d / s.W, pow, spin, side, clamp(tSwing - lag(), s.t0, t)); return; }
  if (d > s.W && s.held && s.held.back && !back && !anySide(pi) && pow > s.held.pow) s.held = null;   // 뒤로 뺐다가 늦게 친 것: '반대쪽!'이 아니라 '늦음!'
  if (d < -s.W) {
    if (back) { jc.cool = 0; return; }   // 뒤로 빼는 동작: 곧이어 오는 진짜 스윙을 받음
    if (vague && !s.early) { s.early = true; jc.cool = 0; return; }   // 라켓을 들어 올리며 빼는 동작일 수도 있음: 한 번은 봐줌 (이어서 안 치면 '빠름!')
    s.early = true; s.missShow = jc ? t + 0.25 : t;   // 조이콘은 이어지는 스윙을 보고 나서 '빠름!'을 띄움 (updateRally)
    if (!helped(pi)) { s.miss = '빠름!'; s.missPeak = jc ? jc.peak : Infinity; s.missAt = tSwing; if (jc) jc.cool = 0; }   // 아이 도움: 너무 일찍 휘둘러도 다시 휘두르면 됨 (버튼을 마구 눌러도 맞음)
  }
}

function hitBall(pi, u, pow, spin, side, tc = T(), kept = false) {   // kept: 너무 일찍 휘둘러서 붙잡아 뒀던 스윙
  const s = game.shot, p = players[pi], t = T();
  s.resolved = true;
  game.rally++;
  const bp = ballPos(s, tc);
  const from = { x: bp.x, y: bp.y, z: clamp(bp.z, 0.4, 3.2) }, high = (game.coop ? from.z : s.hit.z) > 1.85;   // high: 머리 위로 치는 공 (조금 늦어서 그새 내려왔어도)
  // 공은 백핸드 쪽인데 포핸드로 휘두르는 등 반대로 치면: 맞기는 하지만 힘없고 방향이 흔들림
  const wrong = !!(!anySide(pi) && side && side !== s.side && !high);
  if (wrong) pow = Math.min(pow, 0.3);
  const perfect = !wrong && Math.abs(u) < 0.22;
  let kind = 'drive';
  if (high && pow >= 0.5) kind = 'smash';
  else if (pow < 0.25) kind = 'lob';
  const sp = kind === 'smash' ? 0.1 : spin;
  if (kind === 'smash') p.anim = 'smash';
  const special = !game.coop && game.rally >= 8 && perfect && kind !== 'lob';
  // 방향: 라켓이 화면 오른쪽이면 포핸드는 일찍(u<0) 치면 화면 왼쪽, 늦으면 오른쪽. 백핸드는 반대 (일찍 맞히면 오른쪽 대각선)
  const dirSign = racketX(pi) * (s.side === 'bh' && !high ? -1 : 1);
  //  조금만 어긋나게 쳐도 꽤 벌어지고('나이스' 안에서 2m까지) 많이 어긋나도 옆줄 안에 떨어짐: 상대가 끌려 나간 빈 쪽을 노릴 수 있게.
  //  반대쪽으로 휘두른 공과 너무 일찍 휘둘러 붙잡아 둔 공은 어긋난 만큼 흔들려서 옆으로 나가기도 함 (버튼만 마구 눌러서 구석을 찌르지는 못하게)
  const spread = kind === 'smash' ? 3.2 : kind === 'lob' ? 2.7 : 3.7;
  let tx = (wrong ? u * 1.55 : kept ? u * 1.19 : Math.tanh(u / 0.35) * (helped(pi) ? 0.8 : 1)) * spread * dirSign * (game.coop ? 0.55 : 1);
  const depth = kind === 'lob' ? 0.88 : kind === 'smash' ? 0.6 : lerp(0.62, 0.88, pow);
  let ty = pi === 0 ? C.net + depth * C.net : C.net - depth * C.net;
  let flight = kind === 'lob' ? (game.coop ? 1.4 : 1.7) : kind === 'smash' ? (game.coop ? 0.85 : 0.48) : lerp(1.3, 0.8, pow);   // 스매시는 그물 가까이서 내리꽂아 시속 120km를 넘음
  if (perfect && kind === 'drive') flight *= 0.9;
  // 랠리가 길수록 빨라짐: 잘 치는 둘이 끝없이 주고받지 않게. 아이 도움을 켠 사람이 있으면 덜 (안 놓치는 아이와 주고받는 어른만 힘들지 않게)
  flight *= game.coop ? COOP.pace(game.rally) : helped(0) || helped(1) ? Math.max(0.8, 1 - 0.012 * game.rally) : Math.max(0.62, 1 - 0.014 * game.rally);
  if (special) flight *= 0.78;
  if (sp < 0) flight *= 1 - 0.12 * sp;               // 슬라이스는 떠서 느리게 감
  flight = flightTo(1 - pi, flight);
  // 실수: 판정 창 끝으로 너무 늦으면 네트, 너무 이르면 길게. 세고 평평한 공도 길어지기 쉬움 (탑스핀은 아래로 떨어져서 안전)
  let err = '';
  if (!perfect && (kind === 'drive' || kind === 'lob')) {
    const late = Math.max(0, u - 0.55) / 0.45, early = Math.max(0, -u - 0.55) / 0.45;
    const flatHard = Math.max(0, pow - 0.7) / 0.3 * (1 - clamp(sp, 0, 1));
    const pNet = kind === 'drive' ? 0.18 * late + (wrong ? 0.2 : 0) + (sp < -0.2 && from.z < 0.45 ? 0.05 : 0) : 0;
    const pLong = 0.14 * early + 0.07 * flatHard, r = Math.random();
    if (!helped(pi) && !game.coop) err = r < pNet ? 'net' : r < pNet + pLong ? 'long' : '';
  }
  if (err === 'long') { const over = rand(0.3, 1.8); ty = pi === 0 ? C.len + over : -over; }
  if (err === 'net') {   // 네트 바로 너머를 낮게 노린 꼴 → 네트에 걸림
    const ny = pi === 0 ? C.net + 0.7 : C.net - 0.7;
    flight = Math.max(0.3, flight * Math.abs(ny - from.y) / Math.max(1, Math.abs(ty - from.y)));
    tx *= 0.5; ty = ny;
  }
  const ns = makeShot(pi, from, { x: tx, y: ty }, Math.max(err === 'net' ? 0.3 : kind === 'smash' ? 0.42 : 0.55, flight), kind, special, sp, err === 'net', tc);
  game.shot = ns;
  if (ns.hit.z > 1.9 && ns.reachable && !game.coop && !game.demo) { sfx.ooh(); if (!isCPU(1 - pi)) { players[1 - pi].flash = '스매시 찬스!'; players[1 - pi].flashT = t; } }   // 높이 뜬 공: 관중이 "오~"
  p.tx = 0; p.ty = BASE[pi];                          // 친 사람은 가운데로 복귀
  p.lastSpin = sp; p.lastSpeed = ns.speed; p.lastSpeedT = t;
  let text = '', color = '#fff';
  if (wrong) { text = '반대쪽!'; }
  else if (special) { text = '필살 샷!'; color = '#fb923c'; game.shake = 1; }
  else if (kind === 'smash') { text = '스매시!'; game.shake = 0.8; }
  else if (perfect) { text = '나이스!'; game.nice[pi]++; if (!isCPU(pi)) stick('t-nice', pi); }
  else if (kind === 'lob') { text = '로브'; }
  else if (Math.abs(sp) >= 0.6) { text = spinLabel(sp); }
  if (text) { p.flash = text; p.flashT = t; }
  if (special) { showMsg('필살 샷!', color); if (!isCPU(pi)) stick('t-special', pi); }
  if (game.rally >= 15) stick('t-rally');
  sfx.hit(kind === 'smash' || special ? 1 : pow, { spin: sp, perfect, wrong, kind });
  if (!game.coop && [10, 15, 20, 30].includes(game.rally)) sfx.ooh();   // 랠리가 길어지면 관중이 "오~"
  spawnSparks(from, special ? '#fb923c' : '#fde68a', special ? 24 : 10);
  rumblePlayer(pi, special || kind === 'smash' ? 0.9 : 0.5, 70);
  scheduleCPU(ns);
  if (game.coop) coopHit();
}

function endPoint(winner, text, color, line = '') {
  if (game.coop) { endBall(1 - winner, text, color); return; }
  game.state = 'pointEnd'; game.stateT = T(); game.cpuSwing = null; game.crowdT = T();
  game.longest = Math.max(game.longest, game.rally);
  game.log.push({ winner, text, rally: game.rally, kind: game.shot ? game.shot.kind : '' });
  if (game.log.length > 2000) game.log.shift();
  if (!isCPU(winner) && game.shot && game.shot.hitter === winner) { if (game.shot.kind === 'serve') stick('t-ace', winner); else if (game.shot.kind === 'smash') stick('t-smash', winner); if (text === '위너!') stick('t-winner', winner); }
  // 박자를 못 맞춰 한 점도 못 따고 네 번(한 게임짜리 경기는 세 번) 잃으면 '아이 도움'이 있다고 알려 줌 (한 경기에 한 번)
  const lost = 1 - winner; game.slip[winner] = 0;
  if ((text === '빠름!' || text === '늦음!') && !isCPU(lost) && !helped(lost) && ++game.slip[lost] >= (settings.gamesToWin === 1 ? 3 : 4) && !game.told) {
    game.told = true; showToast(settings.mode === 'cpu' ? '어려우면 잠깐 멈추고 ‘아이 도움’을 켜 보세요' : `${N.who(lost ? 1 : 0, '이', '가')} 어려워하면 잠깐 멈추고 ‘아이 도움’을 켜 주세요`);
  }
  const pts = game.points; pts[winner]++;
  game.gameWon = -1;
  if (pts[winner] >= 4 && pts[winner] - pts[1 - winner] >= 2) {
    if (!pts[1 - winner] && !isCPU(winner)) stick('t-love', winner);
    game.games[winner]++; game.points = [0, 0]; game.gameWon = winner;
    game.server = 1 - game.server;
  }
  showMsg(text, color || '#fff', game.gameWon >= 0 ? `${whoOf(winner)} 게임!` : '');
  sfx.point(); rumblePlayer(winner, 0.35, 120);
  // 관중: 멋진 공·긴 랠리엔 큰 박수, 긴 랠리를 실수로 끝내거나 더블 폴트면 아쉬워함
  const great = ['위너!', '에이스!', '필살 샷!'].includes(text) || !!(game.shot && game.shot.kind === 'smash' && winner === game.shot.hitter);
  if (text === '더블 폴트!' || ((text === '네트!' || text === '아웃!') && game.rally >= 6)) sfx.groan();
  else sfx.applause(clamp((great ? 0.55 : 0.25) + game.rally * 0.04 + (game.gameWon >= 0 ? 0.25 : 0), 0.2, 1));
  umpire((line ? line + ', ' : '') + (game.gameWon >= 0 ? `게임, ${whoOf(winner)}` : scoreCall()));
}

// 심판 목소리 (브라우저 음성 합성). 데모 중이거나 설정에서 끄면 조용히
function umpire(text) {
  if (game.demo || !settings.voice || typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ko-KR'; u.rate = 1.05; u.volume = A.vol.sfx;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch (e) { /* 음성 합성이 안 되는 환경은 무시 */ }
}
// 일시정지·메뉴로 가면 하던 말을 멈춤
function hush() { try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch (e) { /* 무시 */ } }
// 점수 부르기: 서버 점수부터 ("피프틴 러브"), 같으면 "~ 올", 40-40부터는 듀스·어드밴티지
const CALL = ['러브', '피프틴', '서티', '포티'];
function scoreCall() {
  const sv = game.server, a = game.points[sv], b = game.points[1 - sv];
  if (a >= 3 && b >= 3) return a === b ? '듀스' : `어드밴티지 ${whoOf(a > b ? sv : 1 - sv)}`;
  return a === b ? `${CALL[a]} 올` : `${CALL[a]} ${CALL[b]}`;
}

function afterPoint() {
  if (game.coop) { if (game.runs.length >= COOP.balls) { finishCoop(); return; } game.server = 1 - game.server; startServe(); return; }   // 서브는 공마다 번갈아
  if (game.gameWon >= 0) {
    if (!game.demo && game.games[game.gameWon] >= settings.gamesToWin) { finishMatch(game.gameWon); return; }
    if (game.demo && game.games[game.gameWon] >= 3) game.games = [0, 0];
  }
  startServe();
}

function finishMatch(w) {
  game.state = 'matchEnd'; game.stateT = T(); game.winner = w; game.cpuSwing = null; game.crowdT = T();
  if (settings.mode === 'cpu' && settings.cpuLevel === 2 && !isCPU(w)) stick('t-champ');
  // 이긴 사람은 앞으로 나와서 세리머니, 진 사람은 뒤에서 풀 죽음
  const W = players[w], L = players[1 - w];
  W.x = W.tx = 0; W.y = W.ty = 2.3; L.x = L.tx = 1.75; L.y = L.ty = 4.4;
  W.swingT = L.swingT = -9; W.flash = L.flash = '';
  $('resTitle').textContent = `${whoOf(w)} 승리! 🏆`;
  $('resHint').textContent = `${PADS.goText()} = 다시 하기`;
  $('resTitle').style.color = COLORS[w];
  $('resBody').innerHTML = `${slotLabel(0)} ${nameOf(0)} ${game.games[0]} : ${game.games[1]} ${nameOf(1)} ${slotLabel(1)}<br>최장 랠리 ${game.longest}회 · 나이스 샷 ${game.nice[0]} / ${game.nice[1]}${settings.mode === '2p' ? N.versus('tennis', w) : ''}`;
  $('result').classList.remove('hidden'); if (TOUR) TOUR.dress(PADS.goText());
  sfx.cheer(2.2); A.jingle(true); snd.holdUntil = T() + 3.2;   // 축하 음악이 끝나면 다시 배경 음악
  umpire(`게임 셋, ${whoOf(w)} 승리`);
}

function hideOverlays(...ids) { for (const id of ids) $(id).classList.add('hidden'); }

function startMatch(again) {
  setDemoPaused(false);
  sfx.init(); saveSettings();
  game.demo = false; game.paused = false;
  game.points = [0, 0]; game.games = [0, 0]; game.rally = 0; game.longest = 0; game.nice = [0, 0]; game.slip = [0, 0]; game.told = false;
  game.first = again === true ? 1 - (game.first || 0) : 0;   // 한 판 더: 첫 서브를 번갈아
  game.server = game.first; game.msg = null; game.winner = -1; selStartAt = 0;
  setCoop(settings.gamesToWin === 0);
  hideOverlays('menu', 'result', 'pause', 'select');
  assignJoyCons();
  for (const p of players) { p.swingT = p.lastPowT = p.lastSpeedT = -9; p.flash = ''; p.tries = 0; }   // 지난 판의 힘·속도가 새 판 카드에 남지 않게
  startServe();
  if (game.coop) { const best = coopBest(helped(0) || helped(1)); showMsg('함께 랠리!', '#facc15', best ? `최고 기록 ${best}번에 도전!` : `공 ${COOP.balls}개로 몇 번이나 주고받을까요?`); }
  else showMsg('경기 시작!', '#facc15');
}
function setCoop(on) { game.coop = on; game.runs = []; game.prior = {}; game.aid = game.topped = false; game.yay = null; for (const p of players) p.speed = on ? COOP.speed : 4.4; }

const again = () => { if (TOUR) TOUR.next(); else startMatch(true); };   // 결과 화면 첫 단추 · Enter: 한 판 더 / 놀자컵의 다음 종목
function toMenu() {
  if (TOUR) { TOUR.leave(); return; }
  setDemoPaused(false);
  game.demo = true; game.paused = false; game.winner = -1; selStartAt = 0; setCoop(false);
  hideOverlays('pause', 'result', 'select');
  $('menu').classList.remove('hidden');
  game.points = [0, 0]; game.games = [0, 0]; game.msg = null;
  syncMenu(); startServe(); hush();
}

function pause(why) {   // why 'lost': 컨트롤러가 끊겨서 멈춤
  if (game.paused || game.demo || game.state === 'matchEnd' || game.state === 'select') return;
  pausedAt = realNow(); pauseHold = why === 'lost' ? 2 : 1; game.paused = true; game.shake = 0; $('pause').classList.remove('hidden'); hush();
  renderPauseKeys();
  $('pauseInfo').textContent = gfxInfoText(); renderHelp();
}
function renderPauseKeys() {   // 일시정지: 사람마다 버튼 안내 (멈춘 사이에 패드를 바꿔 쥐어도 맞게 tennis-ui.js가 다시 부름)
  $('pauseKeys').innerHTML = [0, 1].map(i => { const keys = !isCPU(i) && howKeys(i, true); return PADS.keyLine(i, keys && keys.length ? keys : keys && howLine(i)); }).join('');
}
function resume() {
  if (!game.paused) return;
  pauseOffset += realNow() - pausedAt; game.paused = false; $('pause').classList.add('hidden');
}

const menuOpen = () => !$('menu').classList.contains('hidden');
const resultOpen = () => !$('result').classList.contains('hidden');
const selectOpen = () => !$('select').classList.contains('hidden');
// 결과가 뜬 직후 1.5초는 입력을 무시: 버튼을 연타하던 아이가 점수를 보기도 전에 다음 판이 시작되지 않게
const resultWait = () => T() - game.stateT <= 1.5;
// 멈춘 직후도: 같이 하던 사람이 누르고 있던 버튼에 바로 풀리지 않게 (끊겨서 멈췄으면 더 길게. 안 그러면 한 사람 없이 경기가 이어짐)
const pauseWait = () => game.paused && realNow() - pausedAt < pauseHold;
function onConfirm() {
  if (resultOpen()) { if (!resultWait()) again(); return; }
  if (game.paused) { resume(); return; }
  if (menuOpen()) openSelect();
}

// ============================================================
// 캐릭터 선택
// ============================================================
const sel = [{ idx: 0, ready: false }, { idx: 1, ready: false }];
let selStartAt = 0, rosterBuilt = false;

function openSelect() {
  setDemoPaused(false);
  sfx.init(); saveSettings(); buildRoster();
  game.demo = false; game.paused = false; game.state = 'select'; game.stateT = T();
  game.shot = null; game.cpuSwing = null; game.msg = null; game.winner = -1; selStartAt = 0;
  hideOverlays('menu', 'result', 'pause');
  $('select').classList.remove('hidden');
  assignJoyCons();
  for (const i of [0, 1]) { sel[i].idx = settings.chars[i]; sel[i].ready = false; }
  if (settings.mode === 'cpu') {
    if (sel[1].idx === sel[0].idx) { sel[1].idx = (sel[0].idx + 1 + Math.floor(Math.random() * (CHARS.length - 1))) % CHARS.length; settings.chars[1] = sel[1].idx; }
    sel[1].ready = true;
  }
  const P = [[-0.95, 2.2], [0.95, 2.2]];
  players.forEach((p, i) => { p.x = p.tx = P[i][0]; p.y = p.ty = P[i][1]; p.swingT = -9; p.flash = ''; });
  rebuildPlayer3D(0); rebuildPlayer3D(1);
  renderSelect();
  revealRosterCharacter(sel[0].idx);
}
const selCPU = i => settings.mode === 'cpu' && i === 1;
function selSet(i, k, force) {
  if (game.state !== 'select') return;
  if (selCPU(i) && !force) return;
  if (sel[i].idx === k && !selCPU(i)) { selReady(i, !sel[i].ready); return; }   // 같은 캐릭터를 또 고르면 준비 토글
  sel[i].idx = k; sel[i].ready = selCPU(i);
  settings.chars[i] = k; saveSettings();
  selStartAt = 0;
  rebuildPlayer3D(i);
  sfx.tick(); renderSelect(); revealRosterCharacter(k); checkSelectStart();
}
function selBack(i) {   // 뒤로: 준비했으면 취소, 아무도 준비 안 했으면 메뉴로 (컨트롤러만으로도 돌아갈 수 있게)
  if (game.state !== 'select') return;
  if (sel[i].ready) selReady(i, false); else if (!sel[1 - i].ready || selCPU(1 - i)) toMenu();
}
function selMove(i, d, force) {
  if (game.state !== 'select') return;
  selSet(i, (sel[i].idx + d + CHARS.length) % CHARS.length, force);
}
// Move only the roster's scroll area, preserving the player controls below it.
function revealRosterCharacter(k) {
  const roster = $('roster');
  if (!roster || !roster.querySelector || !roster.getBoundingClientRect) return;
  const tile = roster.querySelector(`.tile[data-k="${k}"]`);
  if (!tile || !tile.getBoundingClientRect) return;
  const viewport = roster.getBoundingClientRect(), card = tile.getBoundingClientRect();
  if (card.top < viewport.top + 8) roster.scrollTop -= viewport.top + 8 - card.top;
  else if (card.bottom > viewport.bottom - 8) roster.scrollTop += card.bottom - viewport.bottom + 8;
}
function selReady(i, on) {
  if (game.state !== 'select' || selCPU(i) || sel[i].ready === on) return;
  sel[i].ready = on;
  if (on) sfx.ready(); else selStartAt = 0;
  renderSelect(); checkSelectStart();
}
function toggleHelp(i) {   // 아이 도움 켜고 끄기 (캐릭터 고르는 화면 · 일시정지)
  if ((game.state !== 'select' && !game.paused) || selCPU(i)) return;
  settings.help[i] = !settings.help[i]; saveSettings(); sfx.tick(); renderHelp();
}
function renderHelp() {
  for (const i of [0, 1]) for (const id of ['selu', 'pauh']) {
    const b = $(id + i), on = settings.help[i];
    b.textContent = `${id === 'pauh' ? `${N.who(i)} ` : ''}아이 도움 ${on ? '켬' : '끔'}`; if (id === 'selu') b.dataset.key = PADS.helpKey(i, 'WI'[i]);
    b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); b.classList.toggle('hidden', selCPU(i));
  }
}
function checkSelectStart() {
  if (sel[0].ready && sel[1].ready && !selStartAt) { selStartAt = T() + 1.5; renderSelect(); }
}
function buildRoster() {
  if (rosterBuilt) return;
  rosterBuilt = true;
  const el = $('roster');
  el.innerHTML = CHARS.map((ch, k) => `<button type="button" class="tile" data-k="${k}" aria-label="${ch.name} 캐릭터 선택"><span class="tg t1" aria-hidden="true">1P</span><span class="tg t2" aria-hidden="true">2P</span><canvas width="200" height="200" aria-hidden="true"></canvas><span class="tn">${ch.name}</span><span class="character-type">${ch.tag || '테니스 메이트'}</span></button>`).join('');
  if (el.querySelectorAll) el.querySelectorAll('canvas').forEach((c, k) => NC.portrait(c, CHARS[k]));
  const tileOf = e => (e.target && e.target.closest) ? e.target.closest('.tile') : null;
  el.onclick = e => { const tl = tileOf(e); if (tl) selSet(0, +tl.dataset.k); };
  el.oncontextmenu = e => { e.preventDefault(); const tl = tileOf(e); if (tl) { tl.blur(); selSet(1, +tl.dataset.k, true); } };   // 포커스가 남으면 Enter가 P1 선택으로 눌림
}
function renderSelect() {
  document.querySelectorAll('#roster .tile').forEach(tl => {
    const k = +tl.dataset.k;
    tl.classList.toggle('p1', sel[0].idx === k); tl.classList.toggle('p2', sel[1].idx === k);
  });
  for (const i of [0, 1]) {
    const cpu = selCPU(i);
    $('selb' + i).textContent = i && cpu ? 'CPU' : N.who(i);
    $('seln' + i).textContent = CHARS[sel[i].idx].name;
    $('sels' + i).textContent = sel[i].ready ? '준비 완료!' : '고르는 중…';
    $('selc' + i).classList.toggle('rd', sel[i].ready);
    const { hold, pad } = PADS.grip(i, true), how = sel[i].ready && !cpu && howLine(i);   // 준비하고 기다리는 동안 치는 법을 익히게
    $('selh' + i).textContent = how ? (hold === 'joy' ? how : '칠 때 버튼: ' + how) : cpu ? (PADS.tv ? 'CPU · ◀ ▶로 바꾸기' : 'CPU · 우클릭이나 ◀ ▶로 바꾸기') : hold === 'joy' ? '휘두르면 준비 · 스틱이나 Y·A(◀▶)로 고르기'
      : pad ? PADS.padHint(pad) : PADS.keyHint(`키보드 ${i === 0 ? 'A·D로 고르고 S' : 'J·L로 고르고 K'} = 준비`);
  }
  renderHelp();
  $('selMsg').textContent = selStartAt ? '둘 다 준비 완료! 곧 시작…' : (settings.mode === 'cpu' ? '준비되면 시작!' : '둘 다 준비되면 시작!');
}

// 칠 차례인 사람의 조이콘은 스윙 문턱을 낮춤: 살살 휘둘러도 알아채게 (제때 휘두른 것만 받음: faintOk)
function easeJoy() {
  const s = game.shot, slow = game.state === 'serve' && slowToss();
  const who = game.state === 'rally' && s && !s.resolved && !s.out && s.reachable ? s.receiver : slow || (game.state === 'serve' && game.serveStage === 'toss') ? game.server : -1;
  for (const jc of JC.list) jc.soft = jc.player === who ? (slow ? 0.65 : 0.55) : 1;
}

// ---------- 매 프레임 갱신 ----------
let lastT = 0;
function update() {
  const t = T();
  const dt = clamp(t - lastT, 0, 0.1); lastT = t;   // 느린 컴퓨터(10fps)에서도 이동 속도가 실제 시간과 같게
  pollGamepads(); pollJoySelect();
  syncSound();
  for (const jc of JC.list) if (jc.ok && jc.q) trackFront(jc, dt);
  for (const p of players) updateLive(p, dt, t);   // 일시정지 중에도 라켓은 손을 따라감
  if (game.paused || demoPauseAt !== null) return;
  easeJoy(); followMotion(t);
  for (const p of players) {
    const s = game.state === 'rally' ? game.shot : null, dash = s && s.receiver === p.i && !s.resolved ? s.dash : 1;
    const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy), step = p.speed * dash * dt;
    if (d > step) { p.x += dx / d * step; p.y += dy / d * step; p.run += step; continue; }
    p.x = p.tx; p.y = p.ty;
    if (p.run > 1.5) sfx.squeak();   // 크게 뛰다 멈추면 운동화 "끽"
    p.run = 0;
  }
  if (game.state === 'serve') {
    const sv = game.server;
    if (game.serveStage === 'toss' && t - game.toss.t0 > TOSS.fall) {   // 못 치고 떨어뜨림 → 다시 토스
      game.serveStage = 'ready'; game.toss = null; game.stateT = t - 0.45;
      if (isCPU(sv)) game.cpuServeAt = t + rand(0.5, 0.9);
    }
    const h = game.toss && game.toss.held; if (h && t - lag() >= game.toss.t0 + TOSS.top + 0.15 && !h.jc.swinging) { learnDown(h.jc, h.axis); serve(sv, h.pow, h.tSwing); }   // 붙잡아 둔 스윙 (doSwing)
    if (isCPU(sv) && t >= game.cpuServeAt) doSwing(sv, game.serveStage === 'toss' ? game.cpuServePow : 0.3, t + lag());   // 토스, 그다음 치기
  } else if (game.state === 'rally') {
    updateRally(t);
  } else if (game.state === 'pointEnd' || game.state === 'fault') {
    if (game.shot) { const bp = ballPos(game.shot, t); game.shot.trail.push(bp); if (game.shot.trail.length > 14) game.shot.trail.shift(); ballEvents(game.shot, t); }
    if (game.state === 'fault' && t - game.stateT > 1.5) startServe(true);
    else if (game.state === 'pointEnd' && t - game.stateT > 1.9) afterPoint();
  } else if (game.state === 'select') {
    if (selStartAt && t >= selStartAt) startMatch();
  }
  game.shake = Math.max(0, game.shake - dt * 2.5);
  updateParticles(dt);
}

// 바운드 소리·먼지 (아무도 못 친 공은 두세 번 더 튀다가 굴러감)
function ballEvents(s, t) {
  while (s.nb < s.bounces.length && t - s.t0 >= s.bounces[s.nb].t) {
    const b = s.bounces[s.nb++];
    if (s.nb > 1 && b.t - s.bounces[s.nb - 2].t < 0.15) continue;   // 굴러가기 직전 자잘한 바운드는 조용히
    sfx.bounce(b.v); spawnDust(b.x, b.y);
  }
}

function updateRally(t) {
  const s = game.shot; if (!s) return;
  const bp = ballPos(s, t);
  s.trail.push(bp); if (s.trail.length > 14) s.trail.shift();
  ballEvents(s, t);
  if (s.netT != null && !s.resolved && t - s.t0 >= s.netT) {   // 네트에 걸림
    sfx.net();
    if (s.kind === 'serve') { serveFault(s, true); return; }
    s.resolved = true; endPoint(s.receiver, '네트!', '#fbbf24', '네트'); return;
  }
  if (!s.bounced && t - s.t0 >= s.T1) {
    s.bounced = true;
    if (s.out && !s.resolved) {
      if (s.kind === 'serve') { serveFault(s, false); return; }
      s.resolved = true; endPoint(s.receiver, '아웃!', '#fbbf24', '아웃'); return;
    }
  }
  if (game.cpuSwing && t >= game.cpuSwing.at) {
    const cs = game.cpuSwing; game.cpuSwing = null;
    doSwing(cs.player, cs.pow, cs.at + lag(), cs.spin, s.side);
    if (game.state !== 'rally') return;
  }
  if (s.resolved || game.shot !== s) return;
  if (s.missShow && t >= s.missShow) { const r = players[s.receiver]; r.flash = '빠름!'; r.flashT = t; s.missShow = 0; }
  const h = s.held;   // 붙잡아 둔 스윙: 공이 라켓에 닿을 만큼 오면. 뒤로 뺀 것 같으면 진짜 스윙을 조금 더 기다려 봄
  if (h && t - (h.jc ? lag() : 0) >= h.till && !(h.jc && h.jc.swinging)) { if (h.axis) learnDown(h.jc, h.axis); hitBall(s.receiver, h.back ? 0.3 : h.u, h.pow, h.spin, h.side, t, h.back || h.kept); return; }
  if (t > s.hit.t && s.reachable && !s.miss) {   // 조금 늦으면 공을 따라가며 침 (이미 지나간 공을 멀리서 친 것처럼 보이지 않게)
    const r = players[s.receiver]; r.tx = bp.x - s.hit.x + s.stand.x; r.ty = clamp(bp.y, BACK_LIMIT[0] - 0.6, BACK_LIMIT[1] + 0.6);
  }
  // 판정 창이 지났는데 못 침. 판정은 타이밍 보정을 뺀 시각으로 하니 기다리는 것도 보정만큼 + 스윙 감지 여유(조이콘 0.09초)
  if (t > s.hit.t + s.W + lag() + 0.15) {
    s.resolved = true;
    let text, color = '#fca5a5';
    if (s.miss) text = s.miss;
    else if (!s.reachable) { text = s.kind === 'serve' ? '에이스!' : s.special ? '필살 샷!' : '위너!'; color = '#facc15'; }
    else text = s.early ? '빠름!' : '늦음!';
    endPoint(s.hitter, text, color);
  }
}

// ---------- 파티클 (월드 좌표, 2D·3D 공용) ----------
const parts = [];
function spawnSparks(w, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = rand(1.2, 3.6);
    parts.push({ kind: 'spark', x: w.x, y: w.y, z: w.z, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6, vz: rand(0.8, 3.2), life: 0, max: rand(0.25, 0.5), color, r: rand(0.025, 0.05) });
  }
  while (parts.length > 120) parts.shift();
}
function spawnDust(x, y) { parts.push({ kind: 'dust', x, y, z: 0, life: 0, max: 0.4 }); }
function updateParticles(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const q = parts[i]; q.life += dt;
    if (q.life >= q.max) { parts.splice(i, 1); continue; }
    if (q.kind === 'spark') { q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vz -= 9.8 * dt; }
  }
}

// ============================================================
// 입력: 키보드 · 게임패드 · 조이콘
// ============================================================
const inputFlash = [{ pow: 0, t: -9, spin: null }, { pow: 0, t: -9, spin: null }];
function flashInput(pi, pow, spin = null) { inputFlash[pi] = { pow, t: realNow(), spin }; }

// 사람 입력 → 게임. rawT는 performance 기준 초, spin·side는 휘두른 방향으로 정한 스핀과 포핸드·백핸드(모르면 null)
function emitSwing(pi, pow, rawT, spin = null, side = null, jc = null) {
  if (pi == null || pi < 0 || game.paused || isCPU(pi)) return;
  doSwing(pi, pow, rawT - pauseOffset, spin, side, jc);
}

// [선수, 세기, 스핀] — S·K 바로 아래 X·쉼표는 깎아 치기(슬라이스)
const KEYMAP = { KeyA: [0, 0.12], KeyS: [0, 0.55], KeyD: [0, 0.92], KeyX: [0, 0.55, -0.7], KeyJ: [1, 0.12], KeyK: [1, 0.55], KeyL: [1, 0.92], Comma: [1, 0.55, -0.7] };
const SELKEYS = { KeyA: [0, -1], KeyD: [0, 1], KeyS: [0, 0], KeyJ: [1, -1], KeyL: [1, 1], KeyK: [1, 0] }, HELPKEYS = { KeyW: 0, KeyI: 1 };
window.addEventListener('keydown', e => {
  sfx.init();
  if (e.repeat) return;
  if (e.code === 'KeyF') { toggleFull(); return; }
  // 선택 버튼에 초점이 있으면 Enter·Space의 기본 클릭 동작을 사용한다.
  if (e.target && e.target.closest && e.target.closest('#roster .tile') && ['Enter', 'NumpadEnter', 'Space'].includes(e.code)) return;
  if (selectOpen()) {
    if (e.code === 'Escape') { toMenu(); return; }
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); selReady(0, true); selReady(1, true); return; }
    if (e.code in HELPKEYS) { toggleHelp(HELPKEYS[e.code]); return; }
    const m = SELKEYS[e.code];
    if (m) { PADS.keyed(m[0]); if (m[1]) selMove(m[0], m[1]); else selReady(m[0], !sel[m[0]].ready); }
    return;
  }
  if (e.code === 'Escape') {
    if (game.paused) resume(); else if (resultOpen()) { if (!resultWait()) toMenu(); } else if (!game.demo) pause();
    return;
  }
  if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); onConfirm(); return; }
  const m = KEYMAP[e.code];
  if (!m) return;
  const [pi, pow, spin = null] = m;
  if (settings.mode === 'cpu' && pi === 1) return;
  PADS.keyed(pi);
  flashInput(pi, pow, spin);
  emitSwing(pi, pow, realNow(), spin);
});

// 게임패드: 어떤 패드든 shared/pads.js가 같은 모양(0 A · 1 B · 2 X · 3 Y …)으로 바꿔 주고 P1·P2 자리도 정함
const padPrev = {}, padSel = {};
function pollGamepads() {
  const live = PADS.frame();
  for (const gp of live) {
    const pi = gp.player, now = gp.buttons.map(b => b.pressed), prev = padPrev[gp.index] || [];
    const rise = i => now[i] && !prev[i];
    padPrev[gp.index] = now;
    if (COUCH && COUCH.pad(gp)) continue;   // 메뉴에서 칸을 고르는 중 (shared/couch.js)
    if (selectOpen()) {
      const left = now[14] || gp.axes[0] < -0.6, right = now[15] || gp.axes[0] > 0.6;
      const st = padSel[gp.index] || (padSel[gp.index] = { l: false, r: false });
      if (left && !st.l) selMove(pi, -1);
      if (right && !st.r) selMove(pi, 1);
      st.l = left; st.r = right;
      if (rise(0) || rise(9)) selReady(pi, true);
      if (rise(1)) selBack(pi);
      if (rise(2) || rise(3)) toggleHelp(pi);   // 볼링의 범퍼와 같은 버튼
      continue;
    }
    if (rise(9) && !game.paused && !menuOpen() && !resultOpen()) { pause(); continue; }   // Start = 일시정지
    let swing = -1, spin = null;
    if (rise(0)) swing = 0.55;
    if (rise(1)) { swing = 0.55; spin = -0.7; }   // B = 슬라이스
    if (rise(2) || rise(4) || rise(6)) swing = 0.12;   // 볼링처럼 왼쪽 어깨 버튼 = 살살, 오른쪽 = 세게
    if (rise(3) || rise(5) || rise(7)) swing = 0.92;
    if (swing < 0 && !gp.known && now.some((on, i) => on && !prev[i] && i < 12)) swing = 0.55;   // 배치를 모르는 패드는 아무 버튼이나 보통 스윙
    if ((rise(0) || rise(9)) && (menuOpen() || resultOpen() || game.paused)) { onConfirm(); continue; }
    if (swing >= 0) { flashInput(pi, swing, spin); emitSwing(pi, swing, realNow() - Math.max(...gp.buttons.map((b, i) => (rise(i) && b.ago) || 0)), spin); }   // ago: 누른 지 몇 초 됐나 (장면이 뜸하면 조금 전에 누른 것)
  }
}

// ---------- 조이콘 (공용 모듈 shared/joycon.js) ----------
function assignJoyCons() { JC.single = settings.mode === 'cpu'; JC.assign(); }
function rumblePlayer(pi, amp, ms) { if (!game.demo) { JC.rumble(pi, amp, ms); PADS.rumble(pi, amp, ms); } }
function onJoyButtons(pi, m, jc) {
  const plusMinus = m & (JC.BTN.PLUS | JC.BTN.MINUS);
  if (selectOpen()) {
    if ((m & JC.BTN.MINUS) || (jc && JC.faceOf(jc, m).back)) selBack(pi);   // − 또는 아래 자리 버튼 = 준비 취소·메뉴로 (오른쪽 조이콘엔 − 가 없음)
    else if (JC.isPrev(m)) selMove(pi, -1);     // Y · ←
    else if (JC.isNext(m)) selMove(pi, 1);      // A · →
    else selReady(pi, true);                    // 그 밖의 버튼 = 준비
    return;
  }
  if (plusMinus && !game.paused && !menuOpen() && !resultOpen()) { pause(); return; }   // 경기 중 +/− = 일시정지
  onConfirm();
}
// 캐릭터 선택: 조이콘 스틱으로도 고르기 (세로로 쥐든 가로로 쥐든 쥔 방향대로). 위아래로 밀면 아이 도움
const jcSel = new Map();
function pollJoySelect() {
  if (!selectOpen()) { jcSel.clear(); return; }
  for (const jc of JC.list) {
    if (!jc.ok || !jc.stick) continue;
    const { x, y } = JC.stickAxes(jc), sx = x > 0.6 ? 1 : x < -0.6 ? -1 : 0, sy = Math.abs(y) > 0.7 && Math.abs(x) < 0.4, was = jcSel.get(jc) || { sy: true };   // 메뉴에서 밀던 채로 들어왔으면 놓았다 밀 때부터
    if (sx && sx !== was.sx) selMove(jc.player, sx);
    if (sy && !was.sy) toggleHelp(jc.player);
    jcSel.set(jc, { sx, sy: sy || (!!was.sy && Math.abs(y) > 0.4) });   // 살짝 흔들려도 한 번만
  }
}
JC.on('swingstart', (pi, t, jc) => motionStart(pi, jc));
JC.on('swing', (pi, pow, t, jc) => emitSwing(pi, pow, t, jc ? jc.lastSpin : null, jc ? handSide(pi, jc.lastSide) : null, jc));
JC.on('buttons', (pi, m, jc) => onJoyButtons(pi, m, jc));
JC.on('change', () => renderSlots());

// ============================================================
// 메뉴 UI
// ============================================================
function inputLabel(pi) {
  if (isCPU(pi)) return game.coop ? '함께 치는 짝꿍' : `실력 ${['쉬움', '보통', '어려움'][settings.cpuLevel]}`;
  const { hold, pad } = PADS.grip(pi), j = hold === 'joy' && JC.list.find(j => j.ok && j.player === pi);
  if (j) return j.name;
  if (pad) return pad.name;
  return PADS.withKeys([], pi === 0 ? '키보드 A·S·D' : '키보드 J·K·L')[0];
}
function renderSlots() {
  const el = $('slots'); if (!el) return;
  el.innerHTML = [0, 1].map(pi => {
    const cpu = settings.mode === 'cpu' && pi === 1;
    const jcs = JC.list.filter(j => j.player === pi);
    const inputs = cpu ? ['CPU'] : PADS.withKeys([...jcs.map(j => JC.stateText(j)), ...PADS.labels(pi)], pi === 0 ? '키보드 A·S·D' : '키보드 J·K·L');
    return `<div class="slot"><span class="badge b${pi + 1}">${pi && cpu ? 'CPU' : N.who(pi)}</span>
      <div style="flex:1;min-width:0"><div style="font-size:15px">${inputs.join(' · ')}</div>
      <div class="row" style="margin-top:6px;flex-wrap:nowrap"><div class="meter"><i id="m${pi}"></i></div><span id="s${pi}" class="small" style="min-width:118px"></span></div></div></div>`;
  }).join('');
}
function updateSlotMeters() {
  if (!menuOpen()) return;
  if (realNow() - gfx.infoT > 0.25) { gfx.infoT = realNow(); $('gfxInfo').textContent = gfxInfoText(); }
  for (const pi of [0, 1]) {
    const m = $('m' + pi), s = $('s' + pi); if (!m || !s) continue;
    const jcs = JC.list.filter(j => j.player === pi);
    const g = jcs.reduce((a, j) => Math.max(a, j.gyro), 0);
    let last = inputFlash[pi];
    for (const j of jcs) if (j.lastSwingT > last.t) last = { pow: j.lastPow, t: j.lastSwingT, spin: j.lastSpin, path: j.lastPath };
    const age = realNow() - last.t;
    const w = jcs.length ? Math.min(100, g / 18) : (age < 0.4 ? last.pow * 100 : 0);
    m.style.width = w + '%';
    // 조이콘이면 라켓 머리가 지나간 각도도 보여줌 (↗ 올려 치기 · ↘ 깎아 치기)
    const ang = last.path == null ? '' : ` ${last.path >= 0 ? '↗' : '↘'}${Math.round(Math.abs(Math.asin(last.path)) * 180 / Math.PI)}°`;
    const spinTxt = spinLabel(last.spin == null ? autoSpin(last.pow) : last.spin) + ang;
    s.textContent = age < 1.6 ? `스윙! ${powLabel(last.pow)} ${Math.round(last.pow * 100)}% · ${spinTxt}` : (jcs.length ? '휘둘러 보세요' : PADS.pressText(pi));
  }
}
function showWarn(text) { const w = $('hidWarn'); w.textContent = text; w.classList.toggle('hidden', !text); }
function syncMenu() {
  document.querySelectorAll('#modeRow button').forEach(b => b.classList.toggle('on', b.dataset.mode === settings.mode));
  document.querySelectorAll('#lvRow button').forEach(b => b.classList.toggle('on', +b.dataset.lv === settings.cpuLevel));
  document.querySelectorAll('#gwRow button').forEach(b => b.classList.toggle('on', +b.dataset.gw === settings.gamesToWin));
  document.querySelectorAll('#qRow button').forEach(b => b.classList.toggle('on', b.dataset.q === settings.quality));
  const rally = settings.gamesToWin === 0, best = coopBest(settings.help[0] || (settings.mode === '2p' && settings.help[1]));
  $('lvRow').style.opacity = settings.mode === 'cpu' && !rally ? 1 : 0.45;
  const says = rally ? ['둘이 함께', '친구와 힘을 합쳐서', '혼자 연습', 'CPU가 받아 줘요'] : ['함께 대결', '친구와 나란히, 2인 대전', '혼자 연습', '나만의 페이스로, vs CPU'];
  document.querySelectorAll('#modeRow button > strong, #modeRow button > span').forEach((e, i) => { e.textContent = says[i]; });
  $('gwHint').textContent = rally ? `공 ${COOP.balls}개로 몇 번이나 주고받는지 함께 세요.${best ? ` 최고 ${best}번!` : ''}` : '선택한 게임 수를 먼저 이기면 승리해요.';
  $('sens').value = settings.sensitivity; $('sensV').textContent = (+settings.sensitivity).toFixed(2) + '×';
  $('lat').value = settings.latencyMs; $('latV').textContent = settings.latencyMs + 'ms';
  $('guide').checked = !!settings.guide;
  for (const i of [0, 1]) $('lefty' + i).checked = settings.lefty[i];
  $('sideCheck').checked = !!settings.sideCheck; $('voice').checked = !!settings.voice;
  for (const [id, k] of VOL) { $(id).value = Math.round(A.vol[k] * 100); $(id + 'V').textContent = Math.round(A.vol[k] * 100) + '%'; }
  $('gfxInfo').textContent = gfxInfoText();
  renderSlots();
}
if (N.screen) N.screen.keys = ['Escape'];   // 전체화면에서도 Esc는 일시정지 (길게 누르면 전체화면이 풀림)
const toggleFull = () => { if (N.screen) N.screen.full(); };

// ============================================================
// 그래픽 단계 · 화면 크기
// ============================================================
const Q = {
  high:   { label: '높음', maxW: 1920, aa: true,  shadows: true },
  mid:    { label: '보통', maxW: 1920, aa: true,  shadows: false },
  low:    { label: '낮음', maxW: 1280, aa: false, shadows: false },
  lowest: { label: '최저', maxW: 960,  aa: false, shadows: false },
  '2d':   { label: '2D',   maxW: 1920, aa: false, shadows: false },
};
const gfx = { level: '2d', mode3d: false, autoLevel: PADS.tv ? 'low' : 'mid', locked: false, pending: null, prevFps: 0,
  acc: 0, frames: 0, dispAcc: 0, dispFrames: 0, dispFps: 0, ignoreUntil: 0, note: '', toast: null, lastReal: 0, infoT: 0 };
const VW = 1920, VH = 1080;                    // HUD 가상 화면
const hud = $('hud'), hctx = hud.getContext('2d');
const view = { k: 1, ox: 0, oy: 0 };

const boxOf = el => N.screen ? N.screen.rect(el) : el.getBoundingClientRect();   // 화면에서의 진짜 자리 (큰 글자로 키운 칸도)
function resize() {
  const lv = Q[gfx.level] || Q.mid;
  const stage = $('courtStage');
  const cssW = Math.max(1, stage && stage.clientWidth || window.innerWidth), cssH = Math.max(1, stage && stage.clientHeight || window.innerHeight);
  // Frame the partners inside the gap between the roster and player controls.
  // Reading only on resize keeps layout work out of the animation loop.
  G3.selectFraming = null; G3.resultFraming = null;
  const selectScreen = $('select'), resultScreen = $('result');
  if (selectScreen && !selectScreen.classList.contains('hidden') && selectScreen.querySelector) {
    const top = selectScreen.querySelector('.selection-top'), bottom = selectScreen.querySelector('.selbottom');
    if (top && bottom && top.getBoundingClientRect && bottom.getBoundingClientRect) {
      const a = boxOf(top).bottom + 12, b = boxOf(bottom).top - 14;
      if (b - a > 60) G3.selectFraming = { height: (b - a) / cssH, center: (a + b) / (2 * cssH) };
    }
  }
  const panel = resultScreen && !resultScreen.classList.contains('hidden') && resultScreen.querySelector && resultScreen.querySelector('.result-panel');
  if (panel && panel.getBoundingClientRect) {   // 결과: 결과 창 위 빈 곳에
    const top = boxOf(panel).top - 10;
    if (top > 100) G3.resultFraming = { height: top / cssH, center: top / (2 * cssH) };
  }
  G3.cssW = cssW; G3.cssH = cssH;
  const grown = stage && stage.getBoundingClientRect && stage.clientWidth ? boxOf(stage).width / stage.clientWidth : 1;   // TV에서 메뉴를 키웠으면 미리 보기도 그만큼 또렷하게
  const dpr = (window.devicePixelRatio || 1) * clamp(grown || 1, 1, 2);
  const pr = Math.max(0.25, Math.min(dpr, lv.maxW / cssW));   // 4K 화면이어도 렌더 해상도는 상한까지만
  hud.width = Math.max(1, Math.round(cssW * pr)); hud.height = Math.max(1, Math.round(cssH * pr));
  view.k = Math.min(hud.width / VW, hud.height / VH);
  view.ox = (hud.width - VW * view.k) / 2; view.oy = (hud.height - VH * view.k) / 2;
  if (G3.camera) { G3.camera.aspect = cssW / cssH; G3.camera.updateProjectionMatrix(); G3.camSnap = true; }
  if (G3.renderer && gfx.mode3d) { G3.renderer.setPixelRatio(pr); G3.renderer.setSize(cssW, cssH, false); }
  const bufH = gfx.mode3d && G3.renderer ? G3.renderer.domElement.height : hud.height;
  G3.focal = bufH / (2 * Math.tan(42 * Math.PI / 360));
}

function applyQuality(level) {
  if (level !== '2d') {
    if (!G3.available) level = '2d';
    else {
      ensureScene3D();
      const pr = Q[level];
      if (HEADLESS !== '3d' && (!G3.renderer || G3.aa !== pr.aa) && !initRenderer(pr.aa)) {
        level = '2d';
        gfx.note = '3D를 켤 수 없어서 2D로 실행 중 (크롬 설정 > 시스템 > 그래픽 가속 사용 켜기)';
      }
    }
  }
  gfx.level = level;
  gfx.mode3d = level !== '2d';
  if (gfx.mode3d) applyShadows(!!Q[level].shadows);
  if (gfx.mode3d && G3.renderer && !G3.lost) G3.renderer.compile(G3.scene, G3.camera);   // 셰이더 미리 만들기 (랠리 중에 처음 나오는 효과에서 멈칫하지 않게)
  const glc = $('gl'); if (glc) glc.style.display = gfx.mode3d ? 'block' : 'none';
  gfx.ignoreUntil = realNow() + 2.5; gfx.acc = 0; gfx.frames = 0;
  resize();
}

function gfxInfoText() {
  const lv = Q[gfx.level] || Q.mid;
  let s = `지금 ${lv.label}${settings.quality === 'auto' ? ' (자동)' : ''} · ${hud.width}×${hud.height} · ${Math.round(gfx.dispFps || 0)}fps`;
  if (gfx.note) s += ` — ${gfx.note}`;
  return s;
}
function showToast(text) { gfx.toast = { text, t: realNow() }; }

// 자동 모드: 경기 중 2.5초마다 fps를 재서 47 미만이면 한 단계씩 낮춤
const AUTO_ORDER = ['mid', 'low', 'lowest', '2d'];
function trackPerf(dt) {
  if (!(dt > 0 && dt < 1)) return;   // 1초 넘게 비면 다른 탭에 갔다 온 것
  gfx.stall = dt >= 0.25 ? (gfx.stall || 0) + 1 : 0;
  if (gfx.stall && gfx.stall < 4) return;   // 불러오다 한두 번 멈칫한 건 빼고, 줄곧 4fps 아래면 재서 낮춤
  gfx.dispAcc += dt; gfx.dispFrames++;
  if (gfx.dispAcc >= 0.5) { gfx.dispFps = gfx.dispFrames / gfx.dispAcc; gfx.dispAcc = 0; gfx.dispFrames = 0; }
  const playing = !game.demo && !game.paused && game.state !== 'select' && game.state !== 'matchEnd' && !menuOpen() && !resultOpen();
  if (settings.quality !== 'auto' || gfx.locked || !playing || realNow() < gfx.ignoreUntil || document.hidden) { gfx.acc = 0; gfx.frames = 0; return; }
  gfx.acc += dt; gfx.frames++;
  if (gfx.acc < 2.5) return;
  const fps = gfx.frames / gfx.acc; gfx.acc = 0; gfx.frames = 0;
  autoStep(fps);
}
function autoStep(fps) {
  if (gfx.pending) {
    const from = gfx.pending; gfx.pending = null;
    if (fps < gfx.prevFps * 1.12) {   // 낮췄는데도 그대로면 그래픽 탓이 아님 (화면 주사율 등) → 원래대로
      gfx.locked = true; gfx.autoLevel = from; applyQuality(from);
      gfx.note = '그래픽을 낮춰도 그대로라 원래대로 둠' + (PADS.tv ? '' : ' (TV 출력이 30Hz면 1920×1080 60Hz로)');
      showToast(PADS.tv ? '그래픽을 낮춰도 그대로라 원래대로 뒀어요' : '그래픽 문제는 아니라서 원래대로 — 화면 주사율을 확인해 보세요');
      return;
    }
  }
  if (fps < 47) {
    const i = AUTO_ORDER.indexOf(gfx.level);
    if (i >= 0 && i < AUTO_ORDER.length - 1) {
      gfx.pending = gfx.level; gfx.prevFps = fps;
      gfx.autoLevel = AUTO_ORDER[i + 1];
      applyQuality(gfx.autoLevel);
      showToast(`느려서 그래픽을 '${Q[gfx.autoLevel].label}'(으)로 낮췄어요`);
    }
  }
}

// ============================================================
// HUD (점수판·문구) — 2D·3D 공용, 가상 1920x1080 좌표
// ============================================================
function pointText() {
  if (game.coop) return { mid: `${game.rally}번`, big: true };
  const [a, b] = game.points, NN = ['0', '15', '30', '40'];
  if (a >= 3 && b >= 3) return a === b ? { mid: '듀스' } : { mid: `어드밴티지 ${whoOf(a > b ? 0 : 1)}` };
  return { l: NN[Math.min(a, 3)], r: NN[Math.min(b, 3)] };
}
function outlined(g, text, x, y, fill, lw = 7) { g.lineWidth = lw; g.strokeStyle = 'rgba(18,53,43,0.8)'; g.strokeText(text, x, y); g.fillStyle = fill; g.fillText(text, x, y); }
function pill(g, text, x, y, color, alpha) {
  const w = g.measureText(text).width + 48, h = 50;
  g.globalAlpha = alpha;
  g.fillStyle = 'rgba(23,65,51,0.94)'; rr(g, x - w / 2, y - h / 2, w, h, h / 2); g.fill();
  g.strokeStyle = 'rgba(255,248,224,0.24)'; g.lineWidth = 1; g.stroke();
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y + 1);
  g.globalAlpha = 1;
}
function drawScoreboard(g) {
  const W = 1010, H = 108, X = (VW - W) / 2, Y = 22;   // 3m 떨어진 TV에서도 읽히게 글은 22px부터 (영어 장식 글만 작게)
  g.fillStyle = 'rgba(22,54,43,0.12)'; rr(g, X, Y + 6, W, H, 24); g.fill();
  g.fillStyle = 'rgba(255,251,237,0.97)'; rr(g, X, Y, W, H, 24); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2; g.stroke();
  g.strokeStyle = 'rgba(32,76,59,0.14)'; g.lineWidth = 1;
  for (const sx of [X + 346, X + W - 346]) { g.beginPath(); g.moveTo(sx, Y + 22); g.lineTo(sx, Y + H - 22); g.stroke(); }
  g.textBaseline = 'middle';
  for (const pi of [0, 1]) {
    const left = pi === 0, ex = left ? X + 30 : X + W - 30, tx = ex + (left ? 24 : -24);
    g.fillStyle = COLORS[pi]; circ(g, ex, Y + 40, 7);
    g.font = `800 34px ${FONT}`; g.textAlign = left ? 'left' : 'right'; g.fillStyle = '#173e30';
    g.fillText(nameOf(pi), tx, Y + 39);
    g.font = `700 23px ${FONT}`; g.fillStyle = '#5f7163';
    g.fillText(`${slotLabel(pi)}  ·  ${game.coop ? `나이스 ${game.nice[pi]}` : `${game.games[pi]} 게임`}${helped(pi) ? '  ·  아이 도움' : ''}`, tx, Y + 79, 282);
    if (game.server === pi) {
      const bx = left ? X + 312 : X + W - 312;
      g.fillStyle = '#d2df62'; circ(g, bx, Y + 40, 9);
      g.strokeStyle = '#8e9a35'; g.lineWidth = 1.5; g.beginPath(); g.arc(bx - 3, Y + 40, 7, -1.1, 1.1); g.stroke();
    }
  }
  const pt = pointText();
  const rl = !game.coop && game.state === 'rally' && game.rally >= 3, no = Math.min(COOP.balls, game.runs.length + (game.state === 'pointEnd' ? 0 : 1));
  g.textAlign = 'center'; g.fillStyle = game.coop ? '#2f6b50' : !rl ? '#7e8b77' : game.rally >= 8 ? '#c8602f' : '#2f6b50'; g.font = `800 ${rl || game.coop ? 26 : 17}px ${FONT}`;
  g.fillText(game.coop ? `공 ${no} / ${COOP.balls}  ·  모두 ${coopSum()}번` : rl ? `랠리 ${game.rally}` : 'NOLJA MONSTER RALLY', VW / 2, Y + 26, 304);
  g.fillStyle = '#173e30';
  if (pt.mid) { g.font = `900 ${pt.big ? 54 : 34}px ${FONT}`; if (pt.big && game.state === 'rally' && game.rally >= 10) g.fillStyle = '#c8602f'; g.fillText(pt.mid, VW / 2, Y + 71, 300); }
  else { g.font = `900 56px ${FONT}`; g.fillText(`${pt.l}   ${pt.r}`, VW / 2, Y + 73); }
}
function drawCards(g) {
  for (const pi of [0, 1]) {
    const W = 460, H = 92, X = pi === 0 ? 28 : VW - 28 - W, Y = VH - H - 22, p = players[pi], sAge = T() - p.lastSpeedT;
    g.fillStyle = 'rgba(255,251,237,0.95)'; rr(g, X, Y, W, H, 18); g.fill();
    g.strokeStyle = 'rgba(24,66,48,0.1)'; g.lineWidth = 1; g.stroke();
    g.font = `800 23px ${FONT}`; const tagW = Math.max(62, Math.ceil(g.measureText(slotLabel(pi)).width) + 24), tagR = 14 + tagW + 11;   // 이름표가 길면 그만큼 넓게
    g.fillStyle = COLORS[pi]; rr(g, X + 14, Y + 13, tagW, 34, 9); g.fill();
    g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillStyle = '#fff';
    g.fillText(slotLabel(pi), X + 14 + tagW / 2, Y + 31);
    g.textAlign = 'left'; g.font = `700 22px ${FONT}`; g.fillStyle = '#315542';
    g.fillText(`${nameOf(pi)} · ${inputLabel(pi)}`, X + tagR, Y + 31, W - tagR - (sAge < 2.5 ? 130 : 14));   // 속도가 나오는 동안은 그 왼쪽까지만
    const bx = X + 14, by = Y + 62, bw = W - 200, age = T() - p.lastPowT, how = age >= 2.5 && p.tries < 4 && !isCPU(pi) && !game.demo ? howLine(pi) : '';
    if (how) { g.fillStyle = '#5f7163'; g.fillText(how, bx, by + 6, W - 28); }   // 처음 몇 번 칠 때까지: 힘 막대 자리에 어느 버튼으로 치는지
    else { g.fillStyle = '#e5e8d7'; rr(g, bx, by, bw, 12, 6); g.fill(); }
    if (age < 2.5) {
      g.globalAlpha = age < 1.5 ? 1 : clamp(2.5 - age, 0, 1);
      g.fillStyle = p.lastPow < 0.25 ? '#9880b5' : p.lastPow > 0.7 ? '#da8257' : '#6c9770';
      rr(g, bx, by, Math.max(12, bw * p.lastPow), 12, 6); g.fill();
      g.fillStyle = '#315542'; g.font = `700 22px ${FONT}`; g.fillText(`${powLabel(p.lastPow)} · ${spinLabel(p.lastSpin)}`, bx + bw + 14, by + 6, 162);
      g.globalAlpha = 1;
    }
    if (sAge < 2.5) {   // 방금 친 공의 속도 (중계 화면처럼)
      g.globalAlpha = sAge < 1.5 ? 1 : clamp(2.5 - sAge, 0, 1);
      g.textAlign = 'right'; g.font = `800 23px ${FONT}`; g.fillStyle = '#5f7163';
      g.fillText(`${Math.round(p.lastSpeed)} km/h`, X + W - 16, Y + 31);
      g.globalAlpha = 1;
    }
  }
}
function drawMsg(g) {
  const m = game.msg; if (!m) return;
  const age = T() - m.t; if (age > 1.7) return;
  const sc = age < 0.15 ? lerp(1.4, 1, age / 0.15) : 1, alpha = age > 1.25 ? 1 - (age - 1.25) / 0.45 : 1;
  g.save(); g.globalAlpha = clamp(alpha, 0, 1); g.translate(VW / 2, VH * 0.43); g.scale(sc, sc);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 110px ${FONT}`; outlined(g, m.text, 0, 0, m.color, 14);
  if (m.sub) { g.font = `800 50px ${FONT}`; outlined(g, m.sub, 0, 96, '#fff', 9); }
  g.restore();
}
function drawToast(g) {
  const tt = gfx.toast; if (!tt) return;
  const age = realNow() - tt.t; if (age > 4) { gfx.toast = null; return; }
  g.font = `700 28px ${FONT}`;
  pill(g, tt.text, VW / 2, VH - 160, '#fde68a', age > 3.4 ? clamp((4 - age) / 0.6, 0, 1) : 1);
}
function drawHUD(g) {
  if (game.demo || game.state === 'select') return;
  const t = T();
  if (game.state !== 'matchEnd') { drawScoreboard(g); drawCards(g); }
  if (game.state === 'serve' && !isCPU(game.server) && t - game.stateT > 0.45) {
    g.font = `800 30px ${FONT}`; const hy = game.server === 1 ? 330 : 169;   // P2가 던진 공은 169 높이까지 올라가서 안내 글에 가림 → 발 아래로
    if (game.serveStage === 'toss') {   // 꼭대기 근처면 초록색으로 "지금!"
      const top = Math.abs(t - game.toss.t0 - TOSS.top) < 0.1;
      pill(g, (top ? '지금! ' : '공이 제일 높을 때 ') + swingWord(game.server) + '요', VW / 2, hy, top ? '#c8f56b' : '#fff9e8', 1);
    } else pill(g, `${whoOf(game.server)} ${game.faults ? '두 번째 서브' : '서브'} · ${swingWord(game.server)}서 토스`, VW / 2, hy, '#fff9e8', 0.9 + 0.1 * Math.sin(t * 4));
  }
  const y = game.yay, ya = y ? t - y.t : 9;   // 함께 랠리의 응원: 공을 안 가리게 점수판 바로 아래
  if (ya < 1.6) { g.font = `900 40px ${FONT}`; pill(g, y.text, VW / 2, 160 - 10 * Math.max(0, 1 - ya / 0.18), y.color, ya > 1.2 ? (1.6 - ya) / 0.4 : 1); }   // 건너편 사람의 이름표 위까지만
  drawMsg(g);
  drawToast(g);
}
// 머리 위 이름표 · 판정 문구 (tag: 가상 좌표 + 1m당 픽셀 s)
function drawTag(g, p, tag, t) {
  if (game.demo) return;
  const label = game.state === 'select' ? slotLabel(p.i) : whoOf(p.i);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `800 ${Math.round(clamp(0.2 * tag.s, 22, 30))}px ${FONT}`;
  const tw = g.measureText(label).width + 26, th = clamp(0.28 * tag.s, 33, 40);
  g.fillStyle = 'rgba(255,251,237,0.94)'; rr(g, tag.x - tw / 2, tag.y - th / 2, tw, th, th / 2); g.fill();
  g.fillStyle = '#214c38'; g.fillText(label, tag.x, tag.y + 1);
  g.lineWidth = 4; g.strokeStyle = 'rgba(22,54,43,0.75)';
  const fa = t - p.flashT;
  if (p.flash && fa < 0.9) {
    const fy = tag.y - 22 - fa * 18;
    g.globalAlpha = Math.min(1, (0.9 - fa) / 0.45);   // 반은 또렷하게 있다가 사라짐 (소파에서도 읽게)
    g.font = `900 ${Math.round(clamp(0.32 * tag.s, 24, 42))}px ${FONT}`;
    g.lineWidth = 6; g.strokeText(p.flash, tag.x, fy); g.fillStyle = '#fff'; g.fillText(p.flash, tag.x, fy);
    g.globalAlpha = 1;
  }
}
const isMoving = p => Math.hypot(p.tx - p.x, p.ty - p.y) > 0.08;
// 스매시: 높은 공이 내려오는 순간에 맞춰 폴짝 (땅에서 발까지 m)
function leapOf(p, t) {
  const s = game.shot; if (game.state === 'rally' && s && s.receiver === p.i && !s.resolved && s.reachable && s.hit.z > 1.9) p.leapT = s.hit.t;
  const u = (t - p.leapT) / 0.26; return Math.abs(u) < 1 ? 0.45 * (1 - u * u) : 0;
}

function currentBall(t) {
  if (game.state === 'select' || game.state === 'matchEnd') return null;
  if (game.state === 'serve') {   // 토스한 공, 아니면 서브 전 공 튀기기
    if (game.serveStage === 'toss') return { x: game.toss.x, y: game.toss.y, z: Math.max(0, tossZ(t - game.toss.t0)) };
    const p = players[game.server];
    return { x: p.x + racketX(game.server) * 0.45, y: p.y + (game.server === 0 ? -0.15 : -0.25), z: Math.abs(Math.sin(t * 3.2)) * 1.0 };
  }
  return game.shot ? ballPos(game.shot, t) : null;
}

// 타이밍 가이드 표시 조건 (2D·3D 공용)
function guideInfo(t) {
  if (!settings.guide || game.demo || game.state !== 'rally') return null;
  const s = game.shot;
  if (!s || s.resolved || s.out || !s.reachable || s.miss || isCPU(s.receiver)) return null;
  const dtv = s.hit.t - t;
  if (dtv > 1.1 || dtv < -s.W) return null;
  return { x: s.hit.x, y: s.hit.y, r: 0.3 + Math.max(0, dtv) * 1.7, inWin: Math.abs(dtv) <= s.W, side: s.side, high: s.hit.z > 1.85, pi: s.receiver };
}
// 가이드 원 위에 어느 쪽으로 칠지 알려줌 (pt = 원 중심의 화면 좌표)
function drawSideCue(g, gi, pt) {
  if (!pt) return;
  const name = gi.high ? '스매시' : gi.side === 'bh' ? '백핸드' : '포핸드';
  const dir = racketX(gi.pi) * (!gi.high && gi.side === 'bh' ? -1 : 1), left = dir < 0;
  g.font = `800 26px ${FONT}`;
  const tx = gi.high ? name : left ? `← ${name}` : `${name} →`;
  pill(g, tx, pt.x + dir * (g.measureText(tx).width / 2 + 24 + clamp(0.45 * pt.s, 26, 60)), pt.y - clamp(0.2 * pt.s, 0, 20), '#fff9e8', gi.inWin ? 1 : 0.85);
}

// ============================================================
// 2D 그리기 (가장 가벼운 모드 · WebGL이 안 될 때)
// ============================================================
const CAM = (() => {
  const p = { x: 0, y: -12, z: 8 }, t = { x: 0, y: 14, z: 0 };
  let fy = t.y - p.y, fz = t.z - p.z; const fl = Math.hypot(fy, fz); fy /= fl; fz /= fl;
  return { p, fy, fz, uy: -fz, uz: fy, F: 1405, CY: 402 };
})();
function proj(x, y, z) {
  const dx = x - CAM.p.x, dy = y - CAM.p.y, dz = z - CAM.p.z;
  const Y = dy * CAM.uy + dz * CAM.uz;
  const Z = Math.max(0.5, dy * CAM.fy + dz * CAM.fz);
  const s = CAM.F / Z;
  return { x: VW / 2 + dx * s, y: CAM.CY - Y * s, s };
}
const makeLayer = () => { const c = document.createElement('canvas'); c.width = VW; c.height = VH; return c; };
function poly(g, pts, fill) {
  g.beginPath();
  pts.forEach(([x, y, z = 0], i) => { const p = proj(x, y, z); i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); });
  g.closePath(); g.fillStyle = fill; g.fill();
}
function groundLine(g, x1, y1, x2, y2, w = 0.06) {
  const n = 14; g.strokeStyle = '#fff7df'; g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const a = proj(lerp(x1, x2, i / n), lerp(y1, y2, i / n), 0), b = proj(lerp(x1, x2, (i + 1) / n), lerp(y1, y2, (i + 1) / n), 0);
    g.lineWidth = Math.max(1.3, w * (a.s + b.s) / 2);
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
  }
}
function buildCourt2D() {
  const c = makeLayer(), g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, VH);
  sky.addColorStop(0, '#cbdaf5'); sky.addColorStop(0.38, '#eee5f1'); sky.addColorStop(1, '#fff0d9');
  g.fillStyle = sky; g.fillRect(0, 0, VW, VH);
  g.fillStyle = '#fff4c9'; circ(g, 1490, 62, 40);
  g.fillStyle = 'rgba(255,255,242,0.55)';
  for (const [x, y, rx] of [[320, 60, 150], [1150, 29, 95], [1640, 102, 120]]) { g.beginPath(); g.ellipse(x, y, rx, 14, 0, 0, Math.PI * 2); g.fill(); }
  const rng = mulberry32(7), cols = ['#d7b274', '#f1e7d2', '#76988c', '#c88870', '#8d9a66', '#e3bd9c'];
  // 수목과 테라스는 한 번만 그려 두어 2D 모드도 가볍게 유지한다.
  for (let x = -80; x < VW + 100; x += 75) {
    const y = 155 + rng() * 20;
    g.fillStyle = '#65816a'; circ(g, x, y, 70 + rng() * 30);
    g.fillStyle = '#7f9979'; circ(g, x + 25, y - 26, 49 + rng() * 20);
  }
  for (let row = 0; row < 4; row++) {
    const y = 151 + row * 21;
    g.fillStyle = row % 2 ? '#d2c6e2' : '#e7dff1'; g.fillRect(0, y, VW, 22);
    g.fillStyle = 'rgba(92,92,59,0.17)'; g.fillRect(0, y + 19, VW, 3);
    for (let x = 22; x < VW; x += 22 + rng() * 20) {
      if (rng() < 0.25) continue;
      g.fillStyle = cols[(rng() * cols.length) | 0]; rr(g, x - 5, y + 6, 10, 12, 4); g.fill();
      g.fillStyle = ['#e8bb91', '#d09a74', '#8d614b'][(rng() * 3) | 0]; circ(g, x, y + 4, 4);
    }
  }
  poly(g, [[-40, C.len + 7, 0], [40, C.len + 7, 0], [40, C.len + 7, 2.6], [-40, C.len + 7, 2.6]], '#605788');
  const club = proj(0, C.len + 6.95, 1.4);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 25px ${FONT}`; g.fillStyle = '#f6edd2';
  g.fillText('NOLJA  /  MONSTER RALLY', club.x, club.y);
  poly(g, [[-40, -9], [40, -9], [40, C.len + 7], [-40, C.len + 7]], '#91a27b');
  poly(g, [[-9, -6.1], [9, -6.1], [9, C.len + 6.1], [-9, C.len + 6.1]], '#b8a0cf');
  poly(g, [[-C.dblHalfW - 0.12, -0.12], [C.dblHalfW + 0.12, -0.12], [C.dblHalfW + 0.12, C.len + 0.12], [-C.dblHalfW - 0.12, C.len + 0.12]], '#e7d8b2');
  poly(g, [[-C.dblHalfW, 0], [C.dblHalfW, 0], [C.dblHalfW, C.len], [-C.dblHalfW, C.len]], '#427c75');
  for (let d = 0; d < C.len; d += C.len / 8) {
    if (Math.round(d / (C.len / 8)) % 2 === 0) poly(g, [[-C.dblHalfW, d], [C.dblHalfW, d], [C.dblHalfW, d + C.len / 8], [-C.dblHalfW, d + C.len / 8]], '#4c887d');
  }
  const L = (x1, y1, x2, y2) => groundLine(g, x1, y1, x2, y2);
  L(-C.dblHalfW, 0, C.dblHalfW, 0); L(-C.dblHalfW, C.len, C.dblHalfW, C.len);
  L(-C.dblHalfW, 0, -C.dblHalfW, C.len); L(C.dblHalfW, 0, C.dblHalfW, C.len);
  L(-C.halfW, 0, -C.halfW, C.len); L(C.halfW, 0, C.halfW, C.len);
  L(-C.halfW, C.net - C.svc, C.halfW, C.net - C.svc); L(-C.halfW, C.net + C.svc, C.halfW, C.net + C.svc);
  L(0, C.net - C.svc, 0, C.net + C.svc);
  L(0, 0, 0, 0.3); L(0, C.len, 0, C.len - 0.3);
  return c;
}
function buildNet2D() {
  const c = makeLayer(), g = c.getContext('2d');
  const px = C.dblHalfW + 0.914, ph = 1.07, ch = C.netH;
  const topZ = x => lerp(ch, ph, Math.abs(x) / px);
  poly(g, [[-px, C.net + 0.05], [px, C.net + 0.05], [px, C.net + 0.7], [-px, C.net + 0.7]], 'rgba(0,0,0,0.16)');
  g.beginPath();
  [[-px, 0], [px, 0], [px, ph], [0, ch], [-px, ph]].forEach(([x, z], i) => { const p = proj(x, C.net, z); i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); });
  g.closePath(); g.fillStyle = 'rgba(21,47,33,0.38)'; g.fill();
  g.strokeStyle = 'rgba(255,247,223,0.34)'; g.lineWidth = 1;
  for (let x = -px; x <= px + 1e-6; x += 0.3) { const a = proj(x, C.net, 0), b = proj(x, C.net, topZ(x)); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
  for (let z = 0.12; z < ph; z += 0.12) {
    g.beginPath(); let pen = false;
    for (let x = -px; x <= px + 1e-6; x += 0.25) {
      if (z > topZ(x)) { pen = false; continue; }
      const p = proj(x, C.net, z); pen ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); pen = true;
    }
    g.stroke();
  }
  g.strokeStyle = '#fff7df'; g.lineWidth = 5; g.beginPath();
  [[-px, ph], [0, ch], [px, ph]].forEach(([x, z], i) => { const p = proj(x, C.net, z); i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); });
  g.stroke();
  g.strokeStyle = '#244b38'; g.lineWidth = 7;
  for (const x of [-px, px]) { const a = proj(x, C.net, 0), b = proj(x, C.net, ph + 0.06); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
  return c;
}
let bgLayer = null, netLayer = null;

function groundShadow(g, x, y, r, a) {
  const p = proj(x, y, 0);
  g.fillStyle = `rgba(0,0,0,${a})`; g.beginPath(); g.ellipse(p.x, p.y, r * p.s, r * p.s * 0.38, 0, 0, Math.PI * 2); g.fill();
}

function drawPlayer2D(g, p) {
  const t = T(), ch = charOf(p.i);
  const front = p.i === 1 || game.state === 'select' || game.state === 'matchEnd';   // 카메라를 바라봄
  const hand = racketX(p.i);              // 화면에서 라켓 손 방향
  const moving = isMoving(p);
  const won = cheers(p.i);
  const bob = won ? Math.abs(Math.sin(t * 6.5)) * 0.3 : Math.max(leapOf(p, t), moving ? Math.abs(Math.sin(t * 13)) * 0.06 : 0);
  const foot = proj(p.x, p.y, 0), s = foot.s * ch.h;
  const sh = proj(p.x, p.y, (0.9 + bob) * ch.h), top = proj(p.x, p.y, (1.78 + bob) * ch.h), bottom = proj(p.x, p.y, bob * ch.h);
  const skin = ch.skin, accent = COLORS[p.i];
  NC.drawMonster2D(g, ch, foot.x, top.y, Math.max(1, bottom.y - top.y), front);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const shY = sh.y + 0.03 * s;
  g.strokeStyle = skin; g.lineWidth = 0.16 * s;
  g.beginPath(); g.moveTo(sh.x - hand * 0.25 * s, shY); g.lineTo(sh.x - hand * 0.36 * s, shY + (won ? -0.22 : 0.16) * s); g.stroke();
  if (p.live) { drawLiveRacket2D(g, p, sh.x + hand * 0.26 * s, shY, hand, s, accent); drawTag(g, p, proj(p.x, p.y, (1.92 + bob) * ch.h), t); return; }
  const k = (t - p.swingT) / SWING_DUR, swinging = k >= 0 && k < 1;
  const prep = !swinging && prepFor(p, t);
  const side = hand * ((swinging ? p.anim === 'backhand' : prep && prep.anim === 'backhand') ? -1 : 1);   // 백핸드는 몸 반대쪽으로
  const a = swinging ? lerp(-1.3, 1.95, p.swingLive ? k : 1 - Math.pow(1 - k, 3)) : won ? -1.4 : 0.3;
  const shX = sh.x + hand * 0.26 * s;
  const tilt = swinging ? (k - 0.5) * 0.3 * (p.swingSpin || 0) : 0;   // 탑스핀은 아래→위, 슬라이스는 위→아래
  const hx = shX + side * Math.cos(a) * 0.33 * s, hy = shY + (0.18 - Math.sin(a) * 0.06 - tilt) * s - (won ? 0.4 * s : 0);
  g.beginPath(); g.moveTo(shX, shY); g.lineTo(hx, hy); g.stroke();
  if (swinging) {
    g.strokeStyle = `rgba(255,255,255,${0.35 * (1 - k)})`; g.lineWidth = 0.12 * s; g.beginPath();
    for (let j = 0; j <= 10; j++) { const aa = lerp(-1.3, a, j / 10), x = shX + side * Math.cos(aa) * 0.9 * s, y = shY + (0.05 - Math.sin(aa) * 0.1) * s; j ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }
  let ux = side * Math.cos(a + 0.6), uy = -0.8; const ul = Math.hypot(ux, uy); ux /= ul; uy /= ul;
  g.strokeStyle = '#1f2937'; g.lineWidth = 0.045 * s;
  g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + ux * 0.3 * s, hy + uy * 0.3 * s); g.stroke();
  g.save(); g.translate(hx + ux * 0.5 * s, hy + uy * 0.5 * s); g.rotate(Math.atan2(uy, ux) + Math.PI / 2);
  g.fillStyle = 'rgba(255,255,255,0.28)'; g.strokeStyle = accent; g.lineWidth = 0.04 * s;
  g.beginPath(); g.ellipse(0, 0, 0.12 * s, 0.16 * s, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.restore();
  drawTag(g, p, proj(p.x, p.y, (1.92 + bob) * ch.h), t);
}

// 조이콘을 든 사람: 팔·라켓을 몸 기준 방향 그대로 화면에 비춰 그림 (앞뒤로 향하면 짧게 보임)
function drawLiveRacket2D(g, p, shX, shY, hand, s, accent) {
  const R = p.live.root, hx = shX + hand * R.dR.x * 0.36 * s, hy = shY - R.dR.y * 0.36 * s;
  g.beginPath(); g.moveTo(shX, shY); g.lineTo(hx, hy); g.stroke();
  let ux = hand * R.r.x, uy = -R.r.y;
  const ul = Math.hypot(ux, uy), k = clamp(ul, 0.35, 1);
  if (ul > 1e-3) { ux /= ul; uy /= ul; } else { ux = 0; uy = -1; }
  g.strokeStyle = '#1f2937'; g.lineWidth = 0.045 * s;
  g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + ux * 0.3 * s * k, hy + uy * 0.3 * s * k); g.stroke();
  g.save(); g.translate(hx + ux * 0.5 * s * k, hy + uy * 0.5 * s * k); g.rotate(Math.atan2(uy, ux) + Math.PI / 2);
  g.fillStyle = 'rgba(255,255,255,0.28)'; g.strokeStyle = accent; g.lineWidth = 0.04 * s;
  g.beginPath(); g.ellipse(0, 0, 0.12 * s, 0.16 * s * k, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.restore();
}

function drawBall2D(g, b) {
  const s = game.state === 'serve' ? null : game.shot;
  if (s && s.trail.length > 1) {
    const n = s.trail.length;
    for (let i = 0; i < n; i++) {
      const q = s.trail[i], pp = proj(q.x, q.y, q.z), k = i / n;
      g.globalAlpha = k * (s.special ? 0.6 : 0.22);
      g.fillStyle = s.special ? (i % 2 ? '#f97316' : '#facc15') : '#e8ff3d';
      g.beginPath(); g.arc(pp.x, pp.y, Math.max(3, 0.1 * pp.s) * (s.special ? 1.5 : 1) * (0.4 + 0.6 * k), 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  }
  const p = proj(b.x, b.y, b.z), r = Math.max(5, 0.1 * p.s);
  if (s && s.special) { g.fillStyle = 'rgba(249,115,22,0.35)'; g.beginPath(); g.arc(p.x, p.y, r * 2.3, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#e8ff3d'; g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = Math.max(1, r * 0.2);
  g.beginPath(); g.arc(p.x + r * 0.35, p.y, r * 0.7, Math.PI * 0.6, Math.PI * 1.4); g.stroke();
}
function drawGuide2D(g) {
  const gi = guideInfo(T()); if (!gi) return;
  const p = proj(gi.x, gi.y, 0);
  const ring = (rad, color, w) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.ellipse(p.x, p.y, rad * p.s, rad * p.s * 0.38, 0, 0, Math.PI * 2); g.stroke(); };
  ring(0.3, 'rgba(255,255,255,0.4)', 3);
  ring(gi.r, gi.inWin ? '#4ade80' : 'rgba(255,255,255,0.9)', 4);
}
function drawParticles2D(g) {
  for (const q of parts) {
    const k = 1 - q.life / q.max, p = proj(q.x, q.y, q.z);
    if (q.kind === 'dust') {
      g.strokeStyle = `rgba(255,255,255,${0.5 * k})`; g.lineWidth = 2; g.beginPath();
      g.ellipse(p.x, p.y, (0.1 + (1 - k) * 0.5) * p.s, (0.04 + (1 - k) * 0.19) * p.s, 0, 0, Math.PI * 2); g.stroke();
    } else {
      g.globalAlpha = k; g.fillStyle = q.color; g.beginPath(); g.arc(p.x, p.y, Math.max(2, q.r * p.s), 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
    }
  }
}

function render2D() {
  if (!bgLayer) { bgLayer = buildCourt2D(); netLayer = buildNet2D(); }
  const g = hctx, t = T();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#abc4b5'; g.fillRect(0, 0, hud.width, hud.height);
  if (game.state === 'select') {
    const cover = Math.max(hud.width / VW, hud.height / VH);
    g.drawImage(bgLayer, (hud.width - VW * cover) / 2, (hud.height - VH * cover) / 2, VW * cover, VH * cover);
    const framing = G3.selectFraming || { height: 0.42, center: 0.53 };
    const size = Math.min(hud.height * framing.height * 0.94, hud.width * 0.46);
    const y = hud.height * framing.center - size / 2;
    for (const i of [0, 1]) {
      const x = hud.width * (i === 0 ? 0.29 : 0.71);
      g.fillStyle = '#4f42631c'; g.beginPath(); g.ellipse(x, y + size * 0.94, size * 0.24, size * 0.04, 0, 0, Math.PI * 2); g.fill();
      NC.drawMonster2D(g, charOf(i), x, y, size, true);
    }
    return;
  }
  const sx = game.shake > 0 && demoPauseAt === null ? (Math.random() - 0.5) * 14 * game.shake : 0;
  const sy = game.shake > 0 && demoPauseAt === null ? (Math.random() - 0.5) * 10 * game.shake : 0;
  g.setTransform(view.k, 0, 0, view.k, view.ox + sx * view.k, view.oy + sy * view.k);
  g.drawImage(bgLayer, 0, 0);
  const bp = currentBall(t);
  for (const p of players) groundShadow(g, p.x, p.y, 0.3 * charOf(p.i).w, 0.32);
  if (bp) groundShadow(g, bp.x, bp.y, 0.12, clamp(0.45 - bp.z * 0.07, 0.1, 0.45));
  drawGuide2D(g);
  const items = [{ y: C.net, f: () => g.drawImage(netLayer, 0, 0) }];
  for (const p of players) items.push({ y: p.y, f: () => drawPlayer2D(g, p) });
  if (bp) items.push({ y: bp.y - 0.01, f: () => drawBall2D(g, bp) });
  items.sort((a, b) => b.y - a.y);
  for (const it of items) it.f();
  drawParticles2D(g);
  const gi = guideInfo(t);
  if (gi) drawSideCue(g, gi, proj(gi.x, gi.y, 0));
  drawHUD(g);
}

// ============================================================
// 3D 그리기 (three.js)
//  - 캐릭터는 공용 모듈(단순 도형 조합), 코트 선은 텍스처 한 장, 관중은 그림 한 장
//  - 렌더 해상도 상한 1080p, 실시간 그림자는 '높음'에서만
// ============================================================
const G3 = { available: typeof THREE !== 'undefined', built: false, renderer: null, aa: null, lost: false,
  scene: null, camera: null, sun: null, stands: null, players: [], info: { calls: 0, tris: 0 }, focal: 1000, sway: 0, rise: 0, cssW: 1, cssH: 1, lastT: 0, camSnap: true };
let K3 = null;   // three.js 임시 객체 (THREE가 있을 때만 생성)
function k3() {
  if (K3) return K3;
  K3 = { v: new THREE.Vector3(), w: new THREE.Vector3(), fwd: new THREE.Vector3(0, 0, -1), col: new THREE.Color(),
    camPos: new THREE.Vector3(0, 8, 12), camLook: new THREE.Vector3(0, 0, -7.1), tgtPos: new THREE.Vector3(), tgtLook: new THREE.Vector3(),
    cBall: new THREE.Color(0xe8ff3d), cOrange: new THREE.Color(0xf97316), cYellow: new THREE.Color(0xfacc15) };
  return K3;
}
const lam = (color, extra) => new THREE.MeshLambertMaterial(Object.assign({ color }, extra || {}));
const basic = (color, extra) => new THREE.MeshBasicMaterial(Object.assign({ color }, extra || {}));
// 한 번만 그리는 그림은 보통 메모리에 (willReadFrequently): 그래픽 장치에 맡기면 처음 켤 때 그 준비를 기다리느라 1초쯤 늦게 켜짐
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d', { willReadFrequently: true }), w, h);
  return new THREE.CanvasTexture(c);
}

function initRenderer(aa) {
  const canvas = document.createElement('canvas');
  canvas.id = 'gl';
  let r;
  try {
    r = new THREE.WebGLRenderer({ canvas, antialias: aa, powerPreference: 'high-performance', stencil: false });
  } catch (e) {
    console.warn('WebGL을 만들 수 없음', e);
    return false;
  }
  const old = G3.renderer;
  if (old) { try { old.dispose(); old.forceContextLoss(); } catch (e) { /* 무시 */ } }
  const prev = $('gl');
  if (prev) prev.replaceWith(canvas); else document.body.prepend(canvas);
  G3.renderer = r; G3.aa = aa; G3.lost = false;
  // 예전 렌더러를 버릴 때(forceContextLoss) 그 캔버스의 '잃음' 알림이 늦게 와도 지금 렌더러를 멈추지 않게
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (G3.renderer === r) G3.lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { if (G3.renderer === r) G3.lost = false; });
  if (G3.courtTex) { G3.courtTex.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy()); G3.courtTex.needsUpdate = true; }
  return true;
}

function applyShadows(on) {
  for (const pl of G3.players) { pl.blob.visible = !on; for (const m of pl.cast) m.castShadow = on; }
  const r = G3.renderer;
  if (!r) return;
  if (r.shadowMap.enabled !== on) {
    r.shadowMap.enabled = on; r.shadowMap.type = THREE.PCFSoftShadowMap;
    G3.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  }
  G3.sun.castShadow = on;
}

function ensureScene3D() {
  if (G3.built || !G3.available) return;
  G3.built = true;
  k3();
  const Sc = new THREE.Scene(); G3.scene = Sc;
  Sc.background = canvasTex(4, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#cbdaf5'); gr.addColorStop(0.58, '#eee5f1'); gr.addColorStop(1, '#fff0d9');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  Sc.fog = new THREE.Fog(0xf0e6e0, 48, 130);
  G3.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.3, 260);
  // 따뜻한 낮빛과 부드러운 보조광. 동적 조명 수는 기존과 동일하다.
  Sc.add(new THREE.HemisphereLight(0xf8f5dc, 0x60734d, 0.88));
  const sun = new THREE.DirectionalLight(0xffedc5, 0.6);
  sun.position.set(-7, 22, 6); sun.target.position.set(0, 0, -12);
  Sc.add(sun, sun.target);
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 24, bottom: -24, near: 2, far: 75 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
  G3.sun = sun;
  const fill = new THREE.DirectionalLight(0xf6f2dd, 0.28);
  fill.position.set(0, 6, 16); fill.target.position.set(0, 1, -4);
  Sc.add(fill, fill.target);
  // 바닥 · 코트
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), lam(0xb0c3a5));
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.02, -12); ground.receiveShadow = true; Sc.add(ground);
  G3.courtTex = buildCourtTex();
  const court = new THREE.Mesh(new THREE.PlaneGeometry(18, 36), lam(0xffffff, { map: G3.courtTex }));
  court.rotation.x = -Math.PI / 2; court.position.set(0, 0, -C.net); court.receiveShadow = true; Sc.add(court);
  buildNet3D(Sc);
  buildStadium3D(Sc);
  G3.players = [buildPlayer3D(0), buildPlayer3D(1)];
  for (const pl of G3.players) Sc.add(pl.root, pl.blob, pl.swoosh);
  buildBall3D(Sc);
  buildFx3D(Sc);
}

// 코트 텍스처: 18m x 36m 판에 선을 그림 (윗변 = 먼 쪽)
function buildCourtTex() {
  const W = 1024, H = 2048, ppm = W / 18, d1 = C.net + 18;
  const X = x => (x + 9) * ppm, Y = d => (d1 - d) * ppm;
  return canvasTex(W, H, g => {
    g.fillStyle = '#b8a0cf'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#e5d4ad'; g.fillRect(X(-C.dblHalfW - 0.12), Y(C.len + 0.12), (2 * C.dblHalfW + 0.24) * ppm, (C.len + 0.24) * ppm);
    g.fillStyle = '#427c75'; g.fillRect(X(-C.dblHalfW), Y(C.len), 2 * C.dblHalfW * ppm, C.len * ppm);
    for (let band = 0; band < 8; band += 2) {
      g.fillStyle = '#4c887d'; g.fillRect(X(-C.dblHalfW), Y((band + 1) * C.len / 8), 2 * C.dblHalfW * ppm, C.len / 8 * ppm);
    }
    // 코트 밖 클럽 이름도 같은 텍스처에 담아 추가 메시를 만들지 않는다.
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(255,247,223,0.66)'; g.font = `700 25px ${FONT}`;
    g.fillText('N O L J A   M O N S T E R   R A L L Y', W / 2, Y(-3.25));
    g.save(); g.translate(W / 2, Y(C.len + 3.25)); g.rotate(Math.PI); g.fillText('N O L J A   M O N S T E R   R A L L Y', 0, 0); g.restore();
    const rng = mulberry32(3);   // 표면 질감 (아주 옅은 점)
    for (let i = 0; i < 9000; i++) { g.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.035)'; g.fillRect(rng() * W, rng() * H, 2, 2); }
    const lw = Math.max(3, 0.065 * ppm);
    g.fillStyle = '#fff7df';
    const hl = (x1, x2, d, w = lw) => g.fillRect(X(x1) - w / 2, Y(d) - w / 2, (x2 - x1) * ppm + w, w);
    const vl = (x, da, db, w = lw) => g.fillRect(X(x) - w / 2, Y(db) - w / 2, w, (db - da) * ppm + w);
    hl(-C.dblHalfW, C.dblHalfW, 0, lw * 1.5); hl(-C.dblHalfW, C.dblHalfW, C.len, lw * 1.5);
    vl(-C.dblHalfW, 0, C.len); vl(C.dblHalfW, 0, C.len); vl(-C.halfW, 0, C.len); vl(C.halfW, 0, C.len);
    hl(-C.halfW, C.halfW, C.net - C.svc); hl(-C.halfW, C.halfW, C.net + C.svc);
    vl(0, C.net - C.svc, C.net + C.svc); vl(0, 0, 0.3); vl(0, C.len - 0.3, C.len);
  });
}

function beam(a, b, t, mat) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const m = new THREE.Mesh(new THREE.BoxGeometry(len, t, t * 0.6), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize());
  return m;
}
function buildNet3D(Sc) {
  const px = C.dblHalfW + 0.914, ph = 1.07;
  const netTex = canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = 'rgba(22,44,28,0.46)'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,247,223,0.58)'; g.fillRect(0, 0, w, 6); g.fillRect(0, 0, 6, h);
  });
  netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping; netTex.repeat.set(2 * px / 0.12, ph / 0.12);
  const geo = new THREE.PlaneGeometry(2 * px, ph, 24, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) > 0 ? lerp(C.netH, ph, Math.abs(pos.getX(i)) / px) : 0);   // 가운데가 처진 네트
  pos.needsUpdate = true; geo.computeBoundingSphere();
  const net = new THREE.Mesh(geo, basic(0xffffff, { map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  net.position.z = -C.net; Sc.add(net);
  const tape = lam(0xfff7df);
  for (const sx of [-1, 1]) Sc.add(beam(new THREE.Vector3(sx * px, ph, -C.net), new THREE.Vector3(0, C.netH, -C.net), 0.055, tape));
  const postMat = lam(0x244b38), postGeo = new THREE.CylinderGeometry(0.05, 0.05, ph + 0.08, 10);
  for (const sx of [-1, 1]) { const p = new THREE.Mesh(postGeo, postMat); p.position.set(sx * px, (ph + 0.08) / 2, -C.net); p.castShadow = true; Sc.add(p); }
  const strap = new THREE.Mesh(new THREE.PlaneGeometry(0.05, C.netH), basic(0xfff7df)); strap.position.set(0, C.netH / 2, -C.net + 0.01); Sc.add(strap);
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(2 * px, 0.7), basic(0x000000, { transparent: true, opacity: 0.16, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; sh.position.set(0, 0.006, -(C.net + 0.4)); Sc.add(sh);
}

function buildStadium3D(Sc) {
  // 둥근 나무 실루엣은 투명 텍스처 세 장으로 표현한다.
  const treeTex = canvasTex(1024, 256, (g, w, h) => {
    const rng = mulberry32(21);
    for (let x = -40; x < w + 50; x += 38) {
      const y = 100 + rng() * 48, r = 45 + rng() * 32;
      g.fillStyle = '#506e50'; g.fillRect(x - 4, y + r * 0.5, 8, h);
      g.fillStyle = ['#8bb6a2', '#b4c697', '#89aa9c', '#b8accd'][(rng() * 4) | 0];
      g.beginPath(); g.ellipse(x, y, r * 0.78, r, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(209,220,161,0.16)'; g.beginPath(); g.ellipse(x - r * 0.15, y - r * 0.22, r * 0.48, r * 0.62, -0.3, 0, Math.PI * 2); g.fill();
    }
  });
  const treesMat = basic(0xffffff, { map: treeTex, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide });
  const backTrees = new THREE.Mesh(new THREE.PlaneGeometry(105, 23), treesMat);
  backTrees.position.set(0, 10, -(C.len + 24)); Sc.add(backTrees);
  for (const sx of [-1, 1]) {
    const trees = new THREE.Mesh(new THREE.PlaneGeometry(70, 22), treesMat);
    trees.rotation.y = sx * Math.PI / 2; trees.position.set(sx * 29, 9, -13); Sc.add(trees);
  }
  const crowd = canvasTex(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#e7dff1'); gr.addColorStop(1, '#bcb4cf');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const rows = 10, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      g.fillStyle = 'rgba(73,73,40,0.16)'; g.fillRect(0, r * rh + rh * 0.84, w, rh * 0.16);
      g.fillStyle = 'rgba(255,248,220,0.23)'; g.fillRect(0, r * rh, w, 3);
    }
    const rng = mulberry32(7), cols = ['#d7b274', '#f1e7d2', '#76988c', '#c88870', '#8d9a66', '#e3bd9c', '#8bafae'];
    const skins = ['#f1c9a5', '#e3b086', '#8d5524', '#f7d7bd'];
    for (let r = 0; r < rows; r++) for (let x = 12; x < w; x += rng() * 18 + 20) {
      if (rng() < 0.25) continue;
      const cy = r * rh + rh * 0.5 + (rng() - 0.5) * 6, rad = 5 + rng() * 2.5;
      g.fillStyle = cols[(rng() * cols.length) | 0]; rr(g, x - rad, cy - rad * 0.2, rad * 2, rad * 1.8, rad * 0.5); g.fill();
      g.fillStyle = skins[(rng() * skins.length) | 0]; circ(g, x, cy - rad * 0.6, rad * 0.75);
    }
  });
  const crowdMat = rep => { const t = crowd.clone(); t.wrapS = THREE.RepeatWrapping; t.repeat.set(rep, 1); t.needsUpdate = true; return basic(0xffffff, { map: t }); };
  const stands = new THREE.Group(); Sc.add(stands); G3.stands = stands;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(80, 9), crowdMat(5));
  back.rotation.x = -0.82; back.position.set(0, 3.4, -(C.len + 13)); stands.add(back);
  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(56, 9), crowdMat(3.5));
    side.rotation.order = 'YXZ'; side.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2; side.rotation.x = -0.82;
    side.position.set(sx * 18.5, 3.4, -14); stands.add(side);
  }
  // 광고판
  const ad = canvasTex(512, 64, (g, w, h) => {
    g.fillStyle = '#605788'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c4b987'; g.fillRect(0, h - 3, w, 3); g.fillRect(0, 0, w, 3);
    g.fillStyle = '#f6edd2'; g.font = `700 25px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('NOLJA  /  MONSTER RALLY', w / 2, h / 2);
  });
  const adMat = len => { const t = ad.clone(); t.wrapS = THREE.RepeatWrapping; t.repeat.set(len / 7, 1); t.needsUpdate = true; return basic(0xffffff, { map: t }); };
  const backAd = new THREE.Mesh(new THREE.PlaneGeometry(35, 1), adMat(35)); backAd.position.set(0, 0.5, -(C.len + 6.3)); Sc.add(backAd);
  for (const sx of [-1, 1]) {
    const a = new THREE.Mesh(new THREE.PlaneGeometry(42, 1), adMat(42));
    a.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2; a.position.set(sx * 11.5, 0.5, -12); Sc.add(a);
  }
  // 낮 경기장의 조명과 이펙트용 빛 텍스처
  G3.glowTex = canvasTex(128, 128, (g, w, h) => {
    const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, 'rgba(255,250,225,1)'); rg.addColorStop(0.25, 'rgba(255,245,210,0.55)'); rg.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
  });
  const poleMat = lam(0x365342), lampMat = lam(0xf1e4bf), poleGeo = new THREE.CylinderGeometry(0.12, 0.18, 15, 8), lampGeo = new THREE.BoxGeometry(2.2, 0.6, 0.3);
  for (const [x, d] of [[-17, 35], [17, 35], [-21, 18], [21, 18]]) {
    const pole = new THREE.Mesh(poleGeo, poleMat); pole.position.set(x, 7.5, -d); Sc.add(pole);
    const lamp = new THREE.Mesh(lampGeo, lampMat); lamp.position.set(x, 15, -d); lamp.lookAt(0, 0, -12); Sc.add(lamp);
  }
}

// ---------- 3D 캐릭터 (공용 모델 + 테니스 전용 스윙 궤적) ----------
const SWING_DUR = 0.3;
function buildPlayer3D(i) {
  const rig = NC.build3D(charOf(i), COLORS[i], { racket: true });
  const N2 = 18, sg = new THREE.BufferGeometry();   // 스윙 궤적 리본
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N2 * 6), 3));
  const idx = []; for (let k = 0; k < N2 - 1; k++) { const a = 2 * k; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  sg.setIndex(idx);
  const swoosh = new THREE.Mesh(sg, basic(0xffffff, { transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  swoosh.frustumCulled = false; swoosh.visible = false;
  const baseDispose = rig.dispose;
  return Object.assign(rig, { swoosh, N: N2, hist: [], dispose() { baseDispose(); sg.dispose(); swoosh.material.dispose(); } });
}
function rebuildPlayer3D(i) {
  if (!G3.built) return;
  const old = G3.players[i];
  if (old) { G3.scene.remove(old.root, old.blob, old.swoosh); old.dispose(); }
  const pl = buildPlayer3D(i);
  G3.players[i] = pl; G3.scene.add(pl.root, pl.blob, pl.swoosh);
  const on = !!(G3.renderer && G3.renderer.shadowMap.enabled);
  pl.blob.visible = !on; for (const m of pl.cast) m.castShadow = on;
  pl.popT = T();
}

// 테니스 스윙 자세 (상체 기준 방향 벡터). sp: 탑스핀이면 아래→위로, 슬라이스면 위→아래로 휘두름
// linear: 조이콘이 실제로 돈 각도를 따라갈 땐 따로 감속을 넣지 않음 (진짜 팔 움직임에 이미 들어 있음)
function swingPose(anim, k, sp = 0, linear = false) {
  const e = linear ? clamp(k, 0, 1) : 1 - Math.pow(1 - clamp(k, 0, 1), 3), nrm = NC.nrm;
  if (anim === 'toss') {   // 토스: 왼손으로 공을 띄우고 라켓은 등 뒤로 (트로피 자세), 고개는 공을 봄
    return { dR: nrm(lerp(0.35, 0.5, e), lerp(-0.45, 0.55, e), lerp(0.25, 0.6, e)), dL: nrm(lerp(-0.2, -0.12, e), lerp(-0.5, 0.97, e), lerp(-0.45, -0.2, e)),
      r: nrm(0.1, lerp(-0.2, 0.85, e), lerp(0.4, 0.55, e)), n: new THREE.Vector3(1, 0, 0), twist: lerp(0, -0.45, e), lean: 0, nod: lerp(0, -0.3, e) };
  }
  if (anim === 'serve' || anim === 'smash') {      // 머리 위로 내려치기
    const b = lerp(-0.8, 2.5, e);
    const dR = nrm(0.3, Math.cos(b), -Math.sin(b));
    return { dR, dL: nrm(-0.25, lerp(0.7, -0.75, e), -0.45), r: nrm(dR.x, dR.y + 0.15, dR.z - 0.15), n: new THREE.Vector3(0, -Math.sin(b), -Math.cos(b)), twist: lerp(-0.4, 0.5, e), lean: 0, nod: 0 };
  }
  // 라켓 면: 탑스핀은 살짝 덮고, 슬라이스는 열어서 받침
  const lift = 0.35 + Math.max(0, -sp) * 0.3;
  if (anim === 'backhand') {   // 한 손 백핸드: 왼쪽 뒤로 뺐다가 몸 앞을 지나 오른쪽 위로 (몸 기준 방향 → 꼬인 상체 기준으로 바꿈)
    const f = lerp(2.22, 5.18, e), tw = lerp(0.6, -0.3, e), c = Math.cos(tw), s = Math.sin(tw);
    const E = lerp(-0.2 - 0.35 * sp, -0.2 + 0.45 * sp, e) + 0.3 * Math.sin(k * Math.PI);
    const wx = Math.cos(f) * Math.cos(E), wz = Math.sin(f) * Math.cos(E), vx = -Math.sin(f), vz = Math.cos(f);
    const dR = new THREE.Vector3(wx * c - wz * s, Math.sin(E), wx * s + wz * c);
    return { dR, dL: nrm(lerp(-0.25, -0.7, e), lerp(-0.25, -0.5, e), lerp(-0.6, 0.4, e)), r: nrm(dR.x, dR.y + lift, dR.z), n: nrm(vx * c - vz * s, -0.3 * sp, vx * s + vz * c), twist: tw, lean: 0, nod: 0 };
  }
  const a = lerp(-1.5, 1.9, e);                     // 포핸드: 뒤 → 앞으로 크게
  const E = lerp(-0.25 - 0.35 * sp, -0.25 + 0.45 * sp, e) + 0.3 * Math.sin(k * Math.PI);
  const dR = new THREE.Vector3(Math.cos(a) * Math.cos(E), Math.sin(E), -Math.sin(a) * Math.cos(E));
  return { dR, dL: nrm(lerp(-0.35, 0.05, e), -0.62, lerp(-0.55, -0.2, e)), r: nrm(dR.x, dR.y + lift, dR.z), n: nrm(-Math.sin(a), -0.3 * sp, -Math.cos(a)), twist: lerp(-0.7, 0.8, e), lean: 0, nod: 0 };
}
// 공이 나한테 오는 중이면 칠 때 0.95초 전부터 라켓을 그쪽(포핸드·백핸드·머리 위)으로 빼고 기다림
function prepFor(p, t) {
  const s = game.shot;
  if (game.state !== 'rally' || !s || s.receiver !== p.i || s.resolved || s.out || !s.reachable) return null;
  const u = smooth((0.95 - (s.hit.t - t)) / 0.5);
  return u > 0 ? { u, anim: s.hit.z > 1.85 ? 'smash' : s.side === 'bh' ? 'backhand' : 'drive' } : null;
}
// ---------- 조이콘을 든 사람: 라켓이 조이콘을 그대로 따라감 (닌텐도 위처럼) ----------
//  라켓 방향 = 조이콘이 가리키는 쪽 (어깨 버튼 쪽 끝. 라켓처럼 세워 쥐어도 그대로, 거꾸로 쥔 것만 뒤집음). 앞 = 조이콘이 조용할 때 가리키는 가로 방향 (천천히 따라감)
//  앞은 조이콘마다 늘 기억해 둠: 한 사람이 둘(L·R)을 연결해 두고 다른 쪽으로 치기 시작해도, 휘두르는 도중의 방향을 앞으로 알지 않게
//  팔은 라켓 쪽으로 뻗되 조금 아래로, 서브 토스·스매시를 기다릴 땐 머리 위로. 상체는 라켓이 옆으로 갈수록 그쪽으로 틂
//  손을 화면 오른쪽으로 움직이면 라켓도 화면 오른쪽으로 (캐릭터가 이쪽을 보고 서 있어도 거울처럼: racketX)
const LV = { A: { x: 0, y: 0, z: 0 }, W: { x: 0, y: 0, z: 0 } };
//  내려놓고 패드·키보드로 치는 중이면 따라가지 않음 (팔이 굳어 있지 않게)
const liveJoy = p => { if (isCPU(p.i)) return null; const mine = JC.list.filter(j => j.ok && j.q && j.player === p.i && !JC.laid(j, PADS.usedAt(p.i))); return mine.includes(p.motionJc) ? p.motionJc : mine[0] || null; };
function trackFront(jc, dt) {
  let A = JC.tipWorld(jc, LV.A); const W = JC.rateWorld(jc, LV.W);
  if (Math.hypot(A.x, A.y) <= 0.35) A = JC.armWorld(jc, LV.A);   // 라켓을 곧게 세워 들고 있으면 팔뚝이 뻗은 쪽 (한 번 휘두르면 알게 됨)
  const flat = Math.hypot(A.x, A.y), yaw = Math.atan2(A.y, A.x);
  if (jc.tnYaw === undefined) { jc.tnYaw = flat > 0.2 ? yaw : 0; return; }
  if (flat <= 0.35 || Math.hypot(W.x, W.y, W.z) >= 1.5) { jc.tnQuiet = 0; return; }
  if (!jc.tnOk) { if ((jc.tnQuiet = (jc.tnQuiet || 0) + dt) > 0.4) { jc.tnOk = true; jc.tnYaw = yaw; } return; }   // 처음으로 0.4초 가만히 든 쪽이 앞 (뒤로 뺐다가 잠깐 멈춘 건 말고)
  let d = yaw - jc.tnYaw; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
  const near = Math.abs(d) < 0.9, shown = players.some(p => p.live && p.live.jc === jc);
  jc.tnYaw += d * Math.min(1, dt / (shown ? (near ? 1.6 : 6) : near ? 0.4 : 1.2));   // 옆을 오래 가리키면 아주 천천히만 (몸을 돌려 섰을 때). 화면에 안 나오는 조이콘은 금방 (내려놓았다가 집어 들었을 때)
}
function updateLive(p, dt, t) {
  const jc = liveJoy(p);
  if (!jc) { p.live = null; return; }
  if (p.live && p.live.jc !== jc) p.live = null;
  const L = p.live || (p.live = { jc, ov: 0, speed: 0, pose: null, root: null });
  const A = JC.tipWorld(jc, LV.A), W = JC.rateWorld(jc, LV.W), wn = Math.hypot(W.x, W.y, W.z);
  const c = Math.cos(jc.tnYaw), s = Math.sin(jc.tnYaw);
  const rx = (A.x * s - A.y * c) * racketX(p.i), ry = A.z, rz = -(A.x * c + A.y * s);   // 몸 기준: x 라켓 손 쪽 · y 위 · z 뒤
  const serving = game.state === 'serve' && game.server === p.i && game.serveStage === 'toss', prep = prepFor(p, t);
  L.ov += ((serving || (prep && prep.anim === 'smash') ? 1 : 0) - L.ov) * Math.min(1, dt * 6);
  const ov = L.ov, reach = lerp(0.9, 0.7, ov);
  const ax = rx * reach + 0.15, ay = lerp(-0.55 + 0.3 * ry, 0.35 + 0.6 * Math.max(ry, 0), ov), az = rz * reach;
  const twist = -0.55 * Math.sin(Math.atan2(rx, -rz)) * Math.min(1, Math.hypot(rx, rz) * 1.5) * (1 - 0.6 * ov);
  const cw = Math.cos(twist), sw = Math.sin(twist), tor = (x, y, z) => new THREE.Vector3(x * cw - z * sw, y, x * sw + z * cw).normalize();   // 몸 → 틀어진 상체 기준
  const face = Math.hypot(rx, rz) > 0.05 ? tor(rz, 0, -rx) : new THREE.Vector3(0, 0, -1);   // 라켓 면은 세워서 (공 오는 쪽을 봄)
  L.pose = { dR: tor(ax, ay, az), dL: serving ? swingPose('toss', 1).dL : tor(-0.4 + 0.2 * rx, -0.62, -0.42 - 0.2 * rz), r: tor(rx, ry, rz), n: face, twist, lean: 0, nod: 0 };
  const al = Math.hypot(ax, ay, az) || 1;
  L.root = { dR: { x: ax / al, y: ay / al, z: az / al }, r: { x: rx, y: ry, z: rz } };
  L.speed = wn;
}
function armPose(p, t, f) {
  if (p.live) return p.live.pose;
  const k = (t - p.swingT) / SWING_DUR;
  if (k >= 0 && k < 1) return swingPose(p.anim, k, p.swingSpin, p.swingLive);
  let base = NC.poses.ready();
  if (f.won) base = NC.poses.celebrate(t);
  else if (f.lost) base = NC.poses.sad();
  else if (f.ready) base = NC.poses.cheer(t);
  const prep = prepFor(p, t);
  if (prep) base = NC.mixPose(base, swingPose(prep.anim, 0), prep.u * 0.85);
  if (game.state === 'serve' && game.serveStage === 'toss' && game.server === p.i) base = swingPose('toss', 1);   // 공이 떠 있는 동안 토스 자세 유지
  if (k >= 1 && k < 1.7) return NC.mixPose(swingPose(p.anim, 1, p.swingSpin, p.swingLive), base, smooth((k - 1) / 0.7));
  return base;
}

function syncPlayer3D(p, t) {
  const pl = G3.players[p.i]; if (!pl) return;
  const ch = pl.ch, st = game.state, SH = NC.shoulders();
  const faceCam = p.i === 1 || st === 'select' || st === 'matchEnd';   // 이쪽을 보고 섬
  const won = cheers(p.i), lost = st === 'matchEnd' && !won;
  const ready = st === 'select' && sel[p.i].ready;
  const moving = isMoving(p), ph = t * 13;
  let lift = Math.max(leapOf(p, t), moving ? Math.abs(Math.sin(ph)) * 0.05 : 0);
  if (won) lift = Math.abs(Math.sin(t * 6.5)) * 0.32;
  else if (ready) lift = Math.abs(Math.sin(t * 5)) * 0.07;
  pl.root.position.set(p.x, lift, -p.y);
  pl.root.rotation.y = faceCam ? Math.PI : 0;
  const pu = t - pl.popT, pop = pu >= 0 && pu < 0.8 ? 1 + 0.22 * Math.exp(-7 * pu) * Math.sin(18 * pu) : 1;
  pl.root.scale.set(ch.w * pop * racketX(p.i) * (faceCam ? -1 : 1), ch.h * pop, ch.w * pop);   // 좌우를 뒤집어 라켓 쥔 손을 바꿈
  const stride = moving ? Math.sin(ph) * 0.55 : 0;
  pl.legs[0].rotation.x = stride; pl.legs[1].rotation.x = -stride;
  const pose = armPose(p, t, { won, lost, ready });
  pl.torso.rotation.set(pose.lean || 0, pose.twist, 0);
  pl.head.rotation.x = pose.nod || 0;
  NC.placeLimb(pl.armR, SH.R, pose.dR);
  NC.placeLimb(pl.armL, SH.L, pose.dL);
  NC.placeProp(pl.prop, pose);
  pl.blob.position.set(p.x, 0.012, -p.y); pl.blob.scale.setScalar(ch.w);
  // 스윙 궤적 (라켓 끝이 지나간 자리). 조이콘을 든 사람은 실제로 빠르게 휘두르는 동안
  const k = (t - p.swingT) / SWING_DUR, fade = p.live ? clamp((p.live.speed - 6) / 8, 0, 1) : clamp(1 - k, 0, 1);
  pl.root.updateMatrixWorld(true);
  if (p.live ? fade > 0 : k >= 0 && k < 1) pl.hist.push({ tip: pl.prop.localToWorld(new THREE.Vector3(0, 0.55, 0)), thr: pl.prop.localToWorld(new THREE.Vector3(0, 0.24, 0)), t });
  while (pl.hist.length && (t - pl.hist[0].t > 0.11 || pl.hist.length > pl.N)) pl.hist.shift();
  const n = pl.hist.length;
  pl.swoosh.visible = n >= 2;
  if (n >= 2) {
    const arr = pl.swoosh.geometry.attributes.position.array;
    for (let j = 0; j < n; j++) { const h = pl.hist[j], o = j * 6; arr[o] = h.tip.x; arr[o + 1] = h.tip.y; arr[o + 2] = h.tip.z; arr[o + 3] = h.thr.x; arr[o + 4] = h.thr.y; arr[o + 5] = h.thr.z; }
    pl.swoosh.geometry.attributes.position.needsUpdate = true;
    pl.swoosh.geometry.setDrawRange(0, (n - 1) * 6);
    pl.swoosh.material.opacity = 0.42 * fade;
  }
}

// ---------- 공 · 효과 ----------
const PT_VS = `attribute float aSize; attribute float aAlpha; attribute vec3 aColor; uniform float uScale; varying float vA; varying vec3 vC;
void main(){ vA = aAlpha; vC = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = max(1.5, aSize * uScale / max(0.5, -mv.z)); gl_Position = projectionMatrix * mv; }`;
const PT_FS = `varying float vA; varying vec3 vC;
void main(){ float d = length(gl_PointCoord - vec2(0.5)); if (d > 0.5) discard; gl_FragColor = vec4(vC, vA * smoothstep(0.5, 0.32, d)); }`;
function makePoints(n, additive) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n), 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(n), 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setDrawRange(0, 0);
  const mat = new THREE.ShaderMaterial({ uniforms: { uScale: { value: 1000 } }, vertexShader: PT_VS, fragmentShader: PT_FS,
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.userData.n = n;
  return pts;
}
function buildBall3D(Sc) {
  G3.ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), lam(0xe8ff3d, { emissive: 0x485500 }));
  Sc.add(G3.ball);
  G3.ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.13, 16), basic(0x000000, { transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  G3.ballShadow.rotation.x = -Math.PI / 2; Sc.add(G3.ballShadow);
  G3.ballGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: G3.glowTex, color: 0xfb923c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  G3.ballGlow.visible = false; Sc.add(G3.ballGlow);
}
function buildFx3D(Sc) {
  G3.trail = makePoints(16, false); Sc.add(G3.trail);
  G3.sparks = makePoints(128, true); Sc.add(G3.sparks);
  const ringGeo = new THREE.RingGeometry(0.86, 1, 40);
  const ringMat = () => basic(0xffffff, { transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 });
  G3.guideA = new THREE.Mesh(ringGeo, ringMat()); G3.guideB = new THREE.Mesh(ringGeo, ringMat());
  G3.dust = [];
  for (let k = 0; k < 8; k++) G3.dust.push(new THREE.Mesh(ringGeo, ringMat()));
  for (const r of [G3.guideA, G3.guideB, ...G3.dust]) { r.rotation.x = -Math.PI / 2; r.visible = false; Sc.add(r); }
}
function syncBall3D(bp) {
  const b = G3.ball, tr = G3.trail;
  if (!bp) { b.visible = G3.ballShadow.visible = G3.ballGlow.visible = false; tr.geometry.setDrawRange(0, 0); return; }
  b.visible = G3.ballShadow.visible = true;
  b.position.set(bp.x, Math.max(0, bp.z) + 0.07, -bp.y);
  // 멀리 있어도 잘 보이도록 최소 크기 보장
  const depth = Math.max(0.5, K3.v.copy(b.position).sub(G3.camera.position).dot(K3.fwd));
  const sc = clamp(4.5 / (0.1 * G3.focal / depth), 1, 2.6);
  b.scale.setScalar(sc);
  G3.ballShadow.position.set(bp.x, 0.013, -bp.y); G3.ballShadow.scale.setScalar(sc);
  G3.ballShadow.material.opacity = clamp(0.45 - bp.z * 0.07, 0.1, 0.45);
  const s = game.state === 'serve' ? null : game.shot;
  G3.ballGlow.visible = !!(s && s.special);
  if (G3.ballGlow.visible) { G3.ballGlow.position.copy(b.position); G3.ballGlow.scale.setScalar(0.9 * sc); }
  const ga = tr.geometry.attributes, pts = s ? s.trail : [], n = Math.min(pts.length, tr.userData.n);
  for (let j = 0; j < n; j++) {
    const q = pts[pts.length - n + j], kk = j / n, c = s.special ? (j % 2 ? K3.cOrange : K3.cYellow) : K3.cBall;
    ga.position.setXYZ(j, q.x, Math.max(0, q.z) + 0.07, -q.y);
    ga.aSize.setX(j, 0.2 * sc * (s.special ? 1.5 : 1) * (0.4 + 0.6 * kk));
    ga.aAlpha.setX(j, kk * (s.special ? 0.6 : 0.25));
    ga.aColor.setXYZ(j, c.r, c.g, c.b);
  }
  for (const key of ['position', 'aSize', 'aAlpha', 'aColor']) ga[key].needsUpdate = true;
  tr.geometry.setDrawRange(0, n);
  tr.material.uniforms.uScale.value = G3.focal;
}
function syncFx3D(t) {
  const gi = guideInfo(t);
  G3.guideA.visible = G3.guideB.visible = !!gi;
  if (gi) {
    G3.guideA.position.set(gi.x, 0.015, -gi.y); G3.guideA.scale.setScalar(0.3); G3.guideA.material.opacity = 0.45;
    G3.guideB.position.set(gi.x, 0.016, -gi.y); G3.guideB.scale.setScalar(gi.r);
    G3.guideB.material.color.set(gi.inWin ? 0x4ade80 : 0xffffff); G3.guideB.material.opacity = 0.95;
  }
  const sp = G3.sparks, ga = sp.geometry.attributes;
  let n = 0, dn = 0;
  for (const q of parts) {
    const k = 1 - q.life / q.max;
    if (q.kind === 'spark' && n < sp.userData.n) {
      ga.position.setXYZ(n, q.x, q.z, -q.y); ga.aSize.setX(n, q.r * 2); ga.aAlpha.setX(n, k);
      K3.col.set(q.color); ga.aColor.setXYZ(n, K3.col.r, K3.col.g, K3.col.b); n++;
    } else if (q.kind === 'dust' && dn < G3.dust.length) {
      const r = G3.dust[dn++]; r.visible = true; r.position.set(q.x, 0.014, -q.y); r.scale.setScalar(0.12 + (1 - k) * 0.55); r.material.opacity = 0.55 * k;
    }
  }
  for (let j = dn; j < G3.dust.length; j++) G3.dust[j].visible = false;
  for (const key of ['position', 'aSize', 'aAlpha', 'aColor']) ga[key].needsUpdate = true;
  sp.geometry.setDrawRange(0, n);
  sp.material.uniforms.uScale.value = G3.focal;
}

// 카메라: 경기 중엔 P1 뒤 높은 곳, 캐릭터 선택·시상 때는 가까이
function sync3D() {
  if (!G3.built) return;
  const t = T(), K = K3, cam = G3.camera;
  const dt = clamp(t - G3.lastT, 0, 0.1); G3.lastT = t;
  const bp = currentBall(t);
  G3.sway = lerp(G3.sway, bp ? clamp(bp.x, -4, 4) * 0.14 : 0, 1 - Math.exp(-dt * 2.5));
  const portraitDistance = clamp(1.2 / cam.aspect, 1, 2.6);
  let rise = 0;   // 그림을 위로 올리는 양 (화면 높이의 몇 배)
  if (game.state === 'select') {
    const framing = G3.selectFraming;
    if (framing) {
      const tan = Math.tan(cam.fov * Math.PI / 360);
      const distance = Math.max(4.9, 2.2 / (2 * tan * framing.height), 2 / (tan * cam.aspect));
      const lookY = 1.05 + (framing.center - 0.5) * 2 * distance * tan;
      K.tgtPos.set(0, lookY + 0.45, -2.2 + distance); K.tgtLook.set(0, lookY, -2.2);
    } else { K.tgtPos.set(0, 1.5, -2.2 + 4.9 * portraitDistance); K.tgtLook.set(0, 1.0, -2.2); }
  }
  else if (game.state === 'matchEnd') {   // 시상: 이름표부터 발끝까지 결과 창 위에. 카메라를 내리면 바닥에 붙어 보여서 그림만 올림
    const fr = G3.resultFraming, tan = Math.tan(cam.fov * Math.PI / 360);
    const distance = fr ? Math.max(5.6, 3 / (2 * tan * fr.height), 2.4 / (tan * cam.aspect)) : 6.7 * portraitDistance, lookY = fr ? 1.36 : 1.3;
    K.tgtPos.set(0, lookY + 0.06 * distance, -2.3 + distance); K.tgtLook.set(0, lookY, -2.3); if (fr) rise = 0.5 - fr.center;
  }
  else if (game.demo) { K.tgtPos.set(2.6 + G3.sway * 0.45, 13.5, 15.8); K.tgtLook.set(0, 0, -10.5); }
  else { K.tgtPos.set(G3.sway, 8, 12); K.tgtLook.set(G3.sway * 1.2, 0, -7.1); }
  const f = G3.camSnap ? 1 : 1 - Math.exp(-dt * 4.5);
  if (G3.camSnap || Math.abs(G3.rise - rise) > 1e-4) { G3.rise = lerp(G3.rise, rise, f); cam.setViewOffset(G3.cssW, G3.cssH, 0, G3.rise * G3.cssH, G3.cssW, G3.cssH); }
  G3.camSnap = false;
  K.camPos.lerp(K.tgtPos, f); K.camLook.lerp(K.tgtLook, f);
  cam.position.copy(K.camPos);
  const sh = game.shake;
  if (sh > 0) cam.position.add(K.v.set((Math.random() - 0.5) * 0.25 * sh, (Math.random() - 0.5) * 0.18 * sh, 0));
  cam.lookAt(K.camLook);
  cam.updateMatrixWorld();
  cam.getWorldDirection(K.fwd);
  for (const p of players) syncPlayer3D(p, t);
  syncBall3D(bp);
  syncFx3D(t);
  const ct = t - game.crowdT;   // 점수 나면 관중 들썩
  G3.stands.position.y = ct >= 0 && ct < 1.4 ? Math.abs(Math.sin(ct * 16)) * 0.18 * (1 - ct / 1.4) : 0;
}

// 3D 위치 → HUD 가상 좌표
function proj3(x, y, z) {
  const K = K3, cam = G3.camera;
  K.w.set(x, z, -y);
  const depth = K.v.copy(K.w).sub(cam.position).dot(K.fwd);
  if (depth < 0.3) return null;
  K.w.project(cam);
  const px = (K.w.x + 1) / 2 * hud.width, py = (1 - K.w.y) / 2 * hud.height;
  return { x: (px - view.ox) / view.k, y: (py - view.oy) / view.k, s: (hud.height / (2 * Math.tan(cam.fov * Math.PI / 360))) / depth / view.k };
}
function renderHUD3D() {
  const g = hctx, t = T();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, hud.width, hud.height);
  g.setTransform(view.k, 0, 0, view.k, view.ox, view.oy);
  if (G3.built) for (const p of players) {
    const pl = G3.players[p.i];
    const top = pl ? pl.root.position.y + 2.12 * pl.ch.h : 2.1;
    const tag = proj3(p.x, p.y, top);
    if (tag) drawTag(g, p, tag, t);
  }
  const gi = G3.built && guideInfo(t);
  if (gi) drawSideCue(g, gi, proj3(gi.x, gi.y, 0));
  drawHUD(g);
}

// ============================================================
// 시작
// ============================================================
function bindMenu() {
  document.querySelectorAll('#modeRow button').forEach(b => { b.onclick = () => { settings.mode = b.dataset.mode; assignJoyCons(); syncMenu(); saveSettings(); }; });
  document.querySelectorAll('#lvRow button').forEach(b => { b.onclick = () => { settings.cpuLevel = +b.dataset.lv; syncMenu(); saveSettings(); }; });
  document.querySelectorAll('#gwRow button').forEach(b => { b.onclick = () => { settings.gamesToWin = +b.dataset.gw; syncMenu(); saveSettings(); }; });
  document.querySelectorAll('#qRow button').forEach(b => {
    b.onclick = () => {
      settings.quality = b.dataset.q; saveSettings();
      gfx.locked = false; gfx.pending = null; gfx.note = '';
      if (settings.quality === 'auto') gfx.autoLevel = PADS.tv ? 'low' : 'mid';
      applyQuality(settings.quality === 'auto' ? gfx.autoLevel : settings.quality);
      syncMenu();
    };
  });
  $('sens').oninput = e => { settings.sensitivity = +e.target.value; syncMenu(); saveSettings(); };
  $('lat').oninput = e => { settings.latencyMs = +e.target.value; syncMenu(); saveSettings(); };
  $('guide').onchange = e => { settings.guide = e.target.checked; saveSettings(); };
  for (const i of [0, 1]) $('lefty' + i).onchange = e => { settings.lefty[i] = e.target.checked; saveSettings(); };
  $('sideCheck').onchange = e => { settings.sideCheck = e.target.checked; saveSettings(); };
  $('voice').onchange = e => { settings.voice = e.target.checked; saveSettings(); };
  for (const [id, k] of VOL) {   // 소리 크기: 움직이는 대로 바로 바꾸고, 놓으면 효과음·박수로 들려줌
    $(id).oninput = e => { sfx.init(); A.setVolume(k, e.target.value / 100); $(id + 'V').textContent = e.target.value + '%'; };
    $(id).onchange = () => { if (k === 'sfx') A.hit(0.6, { perfect: true }); else if (k === 'crowd') A.applause(0.35); };
  }
  $('btnSwap').onclick = () => { JC.swapped = !JC.swapped; S.set('swapped', JC.swapped); assignJoyCons(); };
  $('btnStart').onclick = openSelect;
  $('btnHome').onclick = () => { location.href = '../../index.html'; };
  $('btnFull').onclick = toggleFull;
  $('btnResume').onclick = resume; $('btnQuit').onclick = toMenu;
  $('btnAgain').onclick = again; $('btnReselect').onclick = openSelect; $('btnMenu').onclick = toMenu;
  $('btnSelBack').onclick = toMenu;
  document.querySelectorAll('#select [data-p], #pause [data-p]').forEach(b => {
    b.onclick = () => {
      const i = +b.dataset.p;
      if (b.dataset.help) toggleHelp(i); else if (b.dataset.d) selMove(i, +b.dataset.d, true); else selReady(i, !sel[i].ready);
    };
  });
  $('btnConnect').onclick = async () => {
    sfx.init();
    const r = await JC.connect();
    showWarn(r.error || '');
  };
  // 마우스로 누른 버튼·체크박스·슬라이더·펼침 제목은 포커스를 풀어서 Enter·F 같은 게임 키가 막히지 않게
  document.addEventListener('click', e => {
    const a = document.activeElement;
    if (e.detail > 0 && a && a.matches && a.matches('button, summary, input[type=checkbox], input[type=range]')) a.blur();
  });
  // 전체화면에서 Esc를 누르면 크롬이 전체화면만 풀고 키는 안 넘겨줌 → 경기 중이면 일시정지
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && !(COUCH && COUCH.byPad())) pause(); });
  window.addEventListener('pointerdown', () => sfx.init());
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('resize', resize);
}

function renderFrame() {
  if (gfx.mode3d) {
    if (demoPauseAt === null || G3.camSnap) sync3D();
    if (G3.renderer && !G3.lost) {
      G3.renderer.render(G3.scene, G3.camera);
      G3.info.calls = G3.renderer.info.render.calls; G3.info.tris = G3.renderer.info.render.triangles;
    }
    renderHUD3D();
  } else render2D();
}
function frame() {
  const nowR = realNow(), dtR = gfx.lastReal ? nowR - gfx.lastReal : 0;
  gfx.lastReal = nowR;
  try { update(); renderFrame(); updateSlotMeters(); } catch (e) { console.error(e); }
  trackPerf(dtR);
  requestAnimationFrame(frame);
}

bindMenu();
applyQuality(settings.quality === 'auto' ? gfx.autoLevel : settings.quality);
syncMenu();
if (!JC.supported) showWarn(PADS.noHidText());
else if (location.protocol === 'file:') showWarn('파일로 열면 조이콘 연결이 막혀요. 키보드 테스트는 OK — 조이콘은 인터넷 주소나 start-game.bat으로 열어주세요.');
assignJoyCons();
JC.start();
startServe();
if (TOUR) { openSelect(); TOUR.hello(); }
requestAnimationFrame(frame);

// 테스트용 훅
window.__ST = { game, players, settings, T, update, render: renderFrame, startMatch, toMenu, openSelect, renderSelect, selMove, selReady, selSet, toggleHelp, renderPauseKeys, sel, pause, resume, resultWait, pauseWait,
  doSwing, emitSwing, startServe, isCPU, ballPos, planShot, spinLabel, handSide, scoreCall, TOSS, C, gfx, G3, Q, applyQuality, parts, CHARS, autoStep, joycon: JC, setDemoPaused,
  setClock: f => { realNow = f; }, armPose, liveJoy, lag, makeShot, COOP, coopBest, coopSum, countKo };
})();
