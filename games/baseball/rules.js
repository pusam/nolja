/* ============================================================
 * 별밤 야구 — 경기 규칙 (공 하나하나의 차례 · 볼카운트 · 회 · 점수 · 홈런 더비 · 컴퓨터 투수와 타자). 화면 없이 숫자만
 *
 *  new BB.Game({ mode 'match' 한 판 승부 | 'derby' 홈런 더비, innings, balls 더비에서 한 사람이 치는 공, level 컴퓨터 실력 0~2, help [P1, P2] 아이 도움, sides: [{ human 0 · 1 · -1(컴퓨터), order [선수 번호 여덟] }, …], rnd })
 *    update(dt)          시간을 보냄. 일어난 일은 ev에 쌓임 (화면과 소리가 꺼내 씀)
 *    windup(kind) · release({ kind, pow 0~1, x · h 노리는 자리, delay 손을 떠나기까지 })   던지기 (사람 투수). kind는 ball.js의 KINDS
 *    swing({ lead 방망이가 공을 만나는 데까지 남은 시간, pow, loft, live 조이콘인가 })      휘두르기 (사람 타자)
 *    ph   'intro' 소개 · 'set' 투수가 던지길 기다림 · 'wind' 와인드업 · 'fly' 공이 날아옴 · 'catch' 포수가 받음 · 'play' 맞은 공이 구르는 중 · 'call' 판정 · 'swap' 공수 교대 · 'over' 끝
 *    inn 몇 회 · half 0 초 / 1 말 · bat · fld 공격 · 수비 쪽 · outs · balls · strikes · bases [1루, 2루, 3루의 선수 번호 | null] · score · line [쪽][회] · who 지금 타자
 *    now 지금 타석이 그 팀의 몇 번째인가 · duo 둘이 한 팀일 때 저마다 해낸 것 [{ hit, hr, rbi, k }, …] (sides의 both: true — 타자가 바뀔 때마다 P1과 P2가 번갈아 치고 던짐) · hurler 지금 투수
 *    ball { x, y, h, st }  · pit 지금 던진 공 · ft 손을 떠난 뒤 지난 시간 · play (play.js) · fly 더비·파울에서 날아가는 공
 *  더비: 홈런 10점 · 담장 맞힘 5점 · 멀리(보이는 거리 100m) 3점 · 앞으로 1점 · 등불을 맞히면 +10점. 마지막 공은 황금 공이라 두 배
 * ============================================================ */
(() => {
  'use strict';
  const BB = window.BB = window.BB || {}, { PARK, ball: BL, Play } = BB, { clamp, lerp, ZONE, STEP, gauss, show } = BL;
  const MERCY = 5, EXTRA = 2, WIN = 0.095, WIN_HELP = 0.19, DERBY = { hr: 10, wall: 5, far: 3, fair: 1, lamp: 10 };
  // 컴퓨터: 던지는 빠르기 · 공 고르는 비율 · 볼을 던지는 때 / 치는 때의 어긋남(초) · 빠르기가 바뀌면 속는 만큼 · 볼을 골라내는 눈 · 가만히 보는 때(first 첫 공) · whiff 헛치는 때: [그냥, 구석일수록, 빠를수록, 투 스트라이크면]
  const CPU = [
    { pow: [0.08, 0.36], mix: { fast: 72, slow: 20, left: 4, right: 4, drop: 0 }, off: 0.1, edge: 0.55, err: 0.066, fool: 0.32, eye: 0.5, lazy: 0.14, first: 0.3, loft: [-0.3, 0.45], hit: [0.45, 0.85], whiff: [0.15, 0.16, 0.1, 0.1] },
    { pow: [0.3, 0.64], mix: { fast: 48, slow: 18, left: 13, right: 13, drop: 8 }, off: 0.17, edge: 0.75, err: 0.05, fool: 0.24, eye: 0.72, lazy: 0.1, first: 0.28, loft: [-0.35, 0.6], hit: [0.55, 0.95], whiff: [0.13, 0.18, 0.12, 0.12] },
    { pow: [0.54, 0.92], mix: { fast: 38, slow: 17, left: 15, right: 15, drop: 15 }, off: 0.22, edge: 0.95, err: 0.039, fool: 0.18, eye: 0.86, lazy: 0.06, first: 0.25, loft: [-0.25, 0.75], hit: [0.65, 1], whiff: [0.1, 0.2, 0.14, 0.14] },
  ];
  const pickFrom = (mix, r) => { let n = 0; for (const k in mix) n += mix[k]; r *= n; for (const k in mix) if ((r -= mix[k]) < 0) return k; return 'fast'; };

  class Game {
    constructor(o) {
      Object.assign(this, { mode: o.mode || 'match', innings: o.innings || 3, level: clamp(o.level === undefined ? 1 : o.level, 0, 2), help: o.help || [false, false], sides: o.sides, rnd: o.rnd || Math.random, demo: !!o.demo, perTurn: 5, each: o.balls || 10 });
      this.ev = []; this.t = 0; this.pt = 0; this.ph = 'intro'; this.inn = 1; this.half = 0; this.outs = this.balls = this.strikes = 0; this.bases = [null, null, null]; this.score = [0, 0]; this.line = [[], []]; this.at = [0, 0]; this.play = null; this.fly = null; this.pit = null; this.sw = null; this.avgT = 1; this.over = null; this.lamps = []; this.half1 = 0;
      this.stat = [0, 1].map(() => ({ hits: 0, hr: 0, far: 0, k: 0, bb: 0, list: [], kid: {} })); this.hands = [0, 0]; this.used = [0, 0]; this.now = 0; this.duo = null; this.ball = { x: 0, y: PARK.mound, h: 1, st: 'hand' }; if (this.mode === 'match') this.line[0][0] = 0;
      for (const s of this.sides) if (s.both) { this.duo = [0, 1].map(() => ({ hit: 0, hr: 0, rbi: 0, k: 0 })); Object.defineProperty(s, 'human', { configurable: true, enumerable: true, get: () => this.now % 2 }); }
    }
    say(k, more) { this.ev.push(Object.assign({}, more, { k, t: this.t })); }
    go(ph) { this.ph = ph; this.pt = 0; }
    get derby() { return this.mode === 'derby'; } get bat() { return this.half; } get fld() { return 1 - this.half; }
    get who() { const s = this.sides[this.bat]; return s.order[this.at[this.bat] % s.order.length]; }
    get batHuman() { return this.sides[this.bat].human; } get pitHuman() { return this.derby ? -1 : this.sides[this.fld].human; }
    get hurl() { return this.duo && this.sides[this.fld].both ? this.now % 2 : 0; } get hurler() { return this.sides[this.fld].order[this.hurl]; }   // 투수: 주장. 둘이 한 팀이면 지금 던지는 사람이 고른 친구
    get golden() { return this.derby && this.used[this.bat] === this.each - 1; }
    get aided() { const p = this.batHuman; return p >= 0 && !!this.help[p]; }
    get win() { return this.aided ? WIN_HELP : WIN; }
    get fieldSkill() { const a = this.sides[0].human, b = this.sides[1].human; if (a >= 0 && b >= 0 || a < 0 && b < 0) return 1; return this.sides[this.fld].human >= 0 ? 1 : this.level; }

    // ---------- 던지기 ----------
    get canPitch() { return this.ph === 'set' && this.pt > 0.35; }
    windup(kind = 'fast') { if (!this.canPitch) return false; this.go('wind'); this.wind = { kind, at: this.t, out: 0 }; this.say('wind', { kind }); return true; }
    redo() {   // 멈췄다 이어 할 때: 사람이 하던 와인드업, 치는 사람에게 던지던 공은 처음부터 다시 (채비할 틈이 있게)
      const bat = this.batHuman >= 0; if (this.ph === 'wind' ? bat || !this.cpuThrow && !this.wind.out : this.ph === 'fly' && bat && !this.sw) { this.cpuThrow = null; this.inMitt = false; this.ball.st = 'hand'; this.go('set'); }
    }
    release(o = {}) {
      if (this.ph === 'set') { if (!this.windup(o.kind)) return false; } if (this.ph !== 'wind' || this.wind.out) return false; const p = this.pitHuman, aid = p >= 0 && this.help[p]; let x = o.x || 0, h = o.h === undefined ? 0.78 : o.h;
      if (p >= 0) { const wild = aid ? 0 : 0.05 + Math.max(0, (o.pow || 0) - 0.85) * 0.5; x += gauss(this.rnd) * wild; h += gauss(this.rnd) * wild; } if (aid) { x = clamp(x, -ZONE.x * 0.8, ZONE.x * 0.8); h = clamp(h, ZONE.lo + 0.08, ZONE.hi - 0.08); }
      this.wind.next = { kind: o.kind || this.wind.kind, pow: clamp(o.pow === undefined ? 0.6 : o.pow, 0, 1), x: clamp(x, -0.75, 0.75), h: clamp(h, 0.12, 1.5) }; this.wind.out = this.t + (o.delay === undefined ? 0.3 : o.delay); return true;
    }
    cpuPitch() {
      const K = CPU[this.derby || this.demo ? 0 : this.level], r = this.rnd; if (this.derby) { const n = this.used[this.bat] / this.each, L = this.level; return { kind: L && r() < 0.12 * L + 0.1 * n ? (r() < 0.5 ? 'left' : 'right') : r() < 0.12 ? 'slow' : 'fast', pow: clamp(0.08 + L * 0.16 + n * 0.22 + r() * 0.1, 0, 1), x: (r() - 0.5) * 0.24, h: 0.72 + r() * 0.2 }; }
      const kind = pickFrom(K.mix, r()), out = r() < K.off * (this.balls >= 3 ? 0.35 : this.strikes === 2 ? 1.4 : 1), sx = r() < 0.5 ? -1 : 1; let x = sx * ZONE.x * K.edge * Math.sqrt(r()), h = lerp(ZONE.lo + 0.1, ZONE.hi - 0.1, r()); if (out) { if (r() < 0.6) x = sx * (ZONE.x + 0.07 + r() * 0.2); else h = r() < 0.6 ? ZONE.lo - 0.06 - r() * 0.2 : ZONE.hi + 0.06 + r() * 0.2; }
      return { kind, pow: lerp(K.pow[0], K.pow[1], r()), x, h };
    }
    throwNow() {
      const n = this.wind.next; this.pit = BL.pitch(Object.assign({ from: this.hand || undefined }, n)); this.go('fly'); this.ft = 0; this.sw = null; this.tried = false; this.ball.st = 'pitch'; this.say('pitch', { kind: this.pit.kind, name: this.pit.name, kph: this.pit.kph, gold: this.golden }); if (this.batHuman < 0) this.plan(); this.avgT += (this.pit.T - this.avgT) * 0.4;
    }

    // ---------- 휘두르기 ----------
    plan() {   // 컴퓨터 타자: 칠지 말지와 언제 휘두를지를 미리 정함
      const K = CPU[this.demo ? 1 : this.level], r = this.rnd, p = this.pit, two = this.strikes === 2; this.cpuAt = -1; const go = p.strike ? r() > (this.strikes + this.balls ? K.lazy * (two ? 0.3 : 1) : K.first) : r() > (two ? K.eye * 0.85 : K.eye); if (!go) return;
      const fooled = clamp(K.fool * (this.avgT - p.T), -0.12, 0.1) + (p.bend || p.kind === 'drop' ? gauss(r) * K.err * 0.5 : 0); let dt = gauss(r) * K.err + fooled;
      // 구석에 꽂히거나 빠른 공, 투 스트라이크에 몰렸을 때는 헛치기도 함 (잘 던진 보람이 있게)
      const edge = clamp(Math.max(Math.abs(p.x) / ZONE.x, Math.abs(p.h - (ZONE.lo + ZONE.hi) / 2) * 2 / (ZONE.hi - ZONE.lo)), 0, 1.4), quick = clamp((0.98 - p.T) / 0.3, 0, 1), W = K.whiff; if (r() < W[0] + W[1] * edge * edge + W[2] * quick + (two ? W[3] : 0)) dt = (dt < 0 ? -1 : 1) * (WIN * BL.MISS + 0.007 + r() * 0.05);
      this.cpuAt = Math.max(0.05, p.T + dt - 0.1); this.cpuSwing = { lead: 0.1, pow: lerp(K.hit[0], K.hit[1], r()), loft: lerp(K.loft[0], K.loft[1], r()) };
    }
    swing(o = {}) {
      if (this.ph !== 'fly' || this.sw) { this.say('swing', { free: true, pow: o.pow || 0, live: !!o.live }); return false; } const lead = o.lead === undefined ? 0.1 : o.lead;
      this.sw = { at: this.ft, tc: Math.max(this.ft, this.ft + lead), dt: this.ft + lead - this.pit.T, pow: o.pow === undefined ? 0.8 : o.pow, loft: o.loft || 0, live: !!o.live, done: false }; const w = this.win, a = Math.abs(this.sw.dt) / w; this.sw.meet = a <= BL.MISS; this.say('swing', { pow: this.sw.pow, live: this.sw.live, meet: this.sw.meet, tc: this.sw.tc }); return true;
    }
    get side() { return this.hands[this.bat] || (BB.handOf ? BB.handOf(this.who) : 1); }   // 오른손 타자 1 · 왼손 타자 -1. hands: 조이콘으로 휘두른 쪽 (0이면 그 선수의 손)
    contact() {
      const s = this.sw, p = this.pit, at = p.pos(p.T), aid = this.aided; s.done = true;
      const loft = aid ? clamp(s.loft + 0.35, -0.2, 0.8) : s.loft, c = BL.contact({ dt: s.dt, win: this.win, pow: aid ? Math.max(s.pow, 0.7) : s.pow, loft, x: aid ? at.x * 0.5 : at.x, h: aid ? lerp(at.h, 0.8, 0.6) : at.h, side: this.side, boost: this.derby ? 1.075 : 1, rnd: this.rnd }); s.res = c; if (c.miss) return;
      if (this.derby && !c.foul) c.la = Math.max(c.la, 6);   // 더비: 땅볼은 거의 없게
      this.fly = BL.flight(c, clamp(this.ball.h, 0.35, 1.3)); this.off = { x: this.ball.x - 0, y: this.ball.y - BL.PLANE, h: this.ball.h - clamp(this.ball.h, 0.35, 1.3) }; this.say('hit', { q: c.q, sweet: !!c.sweet, foul: !!c.foul, ev: c.ev, la: c.la, sa: c.sa, early: c.early, dt: s.dt, x: this.ball.x, y: this.ball.y, h: this.ball.h }); this.go('play'); this.ball.st = 'hit'; this.lampHit = -1;
      if (!this.derby && !c.foul) this.play = new Play({ hit: this.fly, batter: this.who, runners: this.bases.map((id, i) => ({ id, base: i + 1 })).filter(r => r.id !== null), outs: this.outs, skill: this.fieldSkill, rnd: this.rnd });
    }

    // ---------- 시간 ----------
    update(dt) { let n = Math.min(12, Math.max(1, Math.round(dt / STEP))); const h = dt / n; while (n--) this.tick(h); }
    tick(dt) {
      this.t += dt; this.pt += dt; const B = this.ball;
      if (this.ph === 'intro') { if (this.pt > (this.introT === undefined ? 2.2 : this.introT)) this.next(); }
      else if (this.ph === 'set') { if (this.pitHuman < 0) { if (!this.waitP) this.waitP = 0.75 + this.rnd() * 0.6; if (this.pt > this.waitP) { this.waitP = 0; const c = this.cpuPitch(); if (this.windup(c.kind)) { this.cpuThrow = c; } } } else if (this.help[this.pitHuman] && this.pt > 6 || this.pt > 40) { const c = this.cpuPitch(); if (this.windup(c.kind)) this.cpuThrow = c; } }   // 사람이 오래 안 던지면 저절로
      else if (this.ph === 'wind') {
        if (this.cpuThrow && this.pt > 0.62) { const c = this.cpuThrow; this.cpuThrow = null; this.release(Object.assign({ delay: 0.34 }, c)); } if (this.wind.out && this.t >= this.wind.out) this.throwNow();
      } else if (this.ph === 'fly') {
        this.ft += dt; const p = this.pit, lag = this.batHuman >= 0 ? this.lag || 0 : 0, late = Math.max(p.T * 0.1, this.aided ? 0.29 : 0.165) + lag, stop = p.T * (1 + (BL.PLANE + 0.85) / (PARK.mound - 0.9 - BL.PLANE)), s = this.sw, last = this.batHuman < 0 || s && (s.done || !s.meet) ? 0 : Math.max(stop, p.T + (this.aided ? 0.2 : 0.1) + lag);
        // 사람이 아직 늦게라도 칠 수 있는 동안은 홈을 지난 공이 스르르 미트로 들어감 ('팡' 하고 잡힌 공이 뒤늦게 맞아 나가지 않게)
        const u = last && this.ft > p.T ? clamp((this.ft - p.T) / (last - p.T), 0, 1) : 0, q = p.pos(u ? lerp(p.T, stop, 1 - (1 - u) * (1 - u)) : Math.min(this.ft, stop)); B.x = q.x; B.y = q.y; B.h = q.h; if (this.ft >= (last || stop) && !this.inMitt && !(s && !s.done && s.meet)) { this.inMitt = true; this.say('mitt', { kph: p.kph, strike: p.strike, swung: !!this.sw }); }
        if (this.cpuAt >= 0 && this.batHuman < 0 && this.ft >= this.cpuAt) { this.cpuAt = -1; this.swing(this.cpuSwing); }
        if (this.ft >= p.T + late && !this.sw && this.beforeCall) this.beforeCall();   // 미뤄 둔 스윙이 있으면 지금 셈 (baseball.js)
        if (this.sw && !this.sw.done && this.ft >= this.sw.tc) { this.contact(); if (this.ph !== 'fly') { this.inMitt = false; return; } }
        const w = this.sw; if (this.ft >= p.T + late && !(w && !w.done && w.meet)) { if (!this.inMitt) this.say('mitt', { kph: p.kph, strike: p.strike, swung: !!this.sw }); this.inMitt = false; B.st = 'mitt'; this.judge(); }
      } else if (this.ph === 'play') this.playing(dt);
      else if (this.ph === 'call') { if (this.pt >= this.wait) this.next(); }
      else if (this.ph === 'swap') { if (this.pt >= this.wait) { this.go('set'); this.newBatter(); } }
    }
    call(text, sec, cls = '', sub = '') { this.wait = sec; this.said = { text, cls, sub }; this.say('call', { text, cls, sub, sec }); this.go('call'); }
    judge() {
      const p = this.pit, s = this.sw, st = this.stat[this.bat], tried = !!s || this.tried, tip = s && s.dt >= 0 ? '조금 늦었어요' : tried ? '조금 빨랐어요' : ''; if (this.derby) { this.used[this.bat]++; st.list.push({ pts: 0, k: tried ? 'miss' : 'look' }); this.call(tried ? '헛스윙!' : '아깝다!', 0.95, 'small', tip || '휘둘러야 점수가 나요'); return; }   // tried: 너무 일러서 안 센 스윙도 휘두른 것
      if (s || p.strike) { this.strikes++; if (this.strikes >= 3) { st.k++; if (this.duo && this.pitHuman >= 0) this.duo[this.pitHuman].k++; this.out(tried ? '삼진 아웃!' : '삼진! 가만히 봤어요', tip); return; } this.call(s ? '헛스윙!' : '스트라이크!', 0.85, 'strike', tip); }
      else { this.balls++; if (this.balls >= 4) { st.bb++; this.walk(); return; } this.call('볼', 0.7, 'ball'); }
    }
    out(text, sub = '') { this.outs++; this.say('outs', { n: this.outs }); this.batterDone(); this.call(text, 1.5, 'out', sub); }
    walk() { const b = this.bases, id = this.who, runs = []; if (b[0] !== null) { if (b[1] !== null) { if (b[2] !== null) runs.push(b[2]); b[2] = b[1]; } b[1] = b[0]; } b[0] = id; if (runs.length) { this.kid(id).rbi += runs.length; this.mine('rbi', runs.length); } this.runIn(runs); this.batterDone(); this.call('볼넷! 1루로', 1.5, 'good', runs.length ? '밀어내기 1점!' : ''); }
    runIn(ids) { if (!ids.length) return; const s = this.bat, L = this.line[s]; this.score[s] += ids.length; L[this.inn - 1] = (L[this.inn - 1] || 0) + ids.length; this.say('score', { side: s, n: ids.length, ids }); }
    kid(id) { const k = this.stat[this.bat].kid; return k[id] || (k[id] = { hit: 0, hr: 0, rbi: 0 }); }   // 그 선수의 오늘 기록
    mine(k, n) { if (this.duo && this.batHuman >= 0) this.duo[this.batHuman][k] += n; }   // 둘이 한 팀: 지금 치는 사람이 해낸 것
    batterDone() { this.at[this.bat]++; this.balls = this.strikes = 0; this.fresh = true; }
    playing(dt) {
      const F = this.fly, B = this.ball; if (this.play) { const P = this.play; P.step(dt); for (const e of P.events.splice(0)) this.say('p:' + e.k, e); const k = Math.max(0, 1 - this.pt / 0.09), o = this.off; B.x = P.ball.x + (P.ball.st === 'fly' ? o.x * k : 0); B.y = P.ball.y + (P.ball.st === 'fly' ? o.y * k : 0); B.h = P.ball.h; if (P.done) this.settle(P.result); return; }
      const q = F.pos(this.pt), k = Math.max(0, 1 - this.pt / 0.09), i = Math.floor(this.pt / STEP), end = F.n - 1; B.x = q.x + this.off.x * k; B.y = q.y + this.off.y * k; B.h = q.h; const hop = n => n >= 0 && i >= n && i - dt / STEP < n; if (hop(F.land)) this.say('p:land', { x: B.x, y: B.y }); if (hop(F.wall)) this.say('p:wall', { x: B.x, y: B.y, h: B.h }); if (hop(F.hr)) this.say('p:hr', { x: B.x, y: B.y, h: B.h });
      if (F.foul) { if (this.pt > Math.min(2.1, Math.max(1.2, (F.land < 0 ? end : F.land) * STEP + 0.35))) { const had = this.strikes; this.fly = null; if (this.derby) { this.used[this.bat]++; this.stat[this.bat].list.push({ pts: 0, k: 'foul' }); } else if (this.strikes < 2) this.strikes++; this.call('파울!', 0.7, 'small', this.derby ? (F.early ? '조금 빨랐어요' : '조금 늦었어요') : had >= 2 ? '투 스트라이크에선 파울이 안 쌓여요' : F.early ? '조금 빨랐어요' : '조금 늦었어요'); } return; }
      // 더비: 등불을 스치면 보너스
      this.lamps.forEach((L, n) => { if (!L.hit && this.pt > 0.3 && Math.hypot(B.x - L.x, B.y - L.y, B.h - L.h) < L.r) { L.hit = true; this.lampHit = n; this.say('lamp', { n, x: L.x, y: L.y, h: L.h }); } });
      const over = F.hr >= 0, stop = over ? F.hr * STEP + 1.55 : Math.max(0.9, (F.land < 0 ? end : F.land) * STEP + 0.75); if (this.pt >= Math.min(stop, 7)) this.derbyScore();
    }
    derbyScore() {
      const F = this.fly, st = this.stat[this.bat], over = F.hr >= 0, m = show(F.dist), wall = F.wall >= 0 && (F.land < 0 || F.wall <= F.land), gold = this.golden ? 2 : 1, lamp = this.lampHit >= 0 ? DERBY.lamp : 0, base = over ? DERBY.hr : wall ? DERBY.wall : m >= 100 ? DERBY.far : DERBY.fair, pts = (base + lamp) * gold; this.used[this.bat]++; st.list.push({ pts, k: over ? 'hr' : wall ? 'wall' : 'fair', m }); st.far = Math.max(st.far, m); if (over) { st.hr++; st.hits++; }
      this.score[this.bat] += pts; this.fly = null; this.say('score', { side: this.bat, n: pts }); const plus = `+${pts}점${lamp ? ' · 등불 명중!' : ''}${gold > 1 ? ' · 황금 공 두 배!' : ''}`; this.call(over ? `홈런! ${m}m` : wall ? `담장 직격! ${m}m` : `${m}m`, over ? 1.7 : 1.15, over ? 'hr' : 'good', plus);
    }
    settle(r) {
      const st = this.stat[this.bat]; this.play = null; this.fly = null; this.outs += r.outs; this.bases = r.bases.slice(); if (r.hit) st.hits++; const kd = this.kid(this.who), round = r.kind === 'hr' || r.kind === 'inside'; if (r.hit) kd.hit++; if (round) { kd.hr++; st.hr++; } kd.rbi += r.runs.length; this.mine('rbi', r.runs.length); if (r.hit) this.mine('hit', 1); if (round) this.mine('hr', 1); const m = show(r.dist); if (r.kind === 'hr') st.far = Math.max(st.far, m);
      this.runIn(r.runs); if (r.outs) this.say('outs', { n: this.outs }); this.batterDone(); const n = r.runs.length, cls = round ? 'hr' : r.outs ? 'out' : 'good'; this.call(r.text, r.kind === 'hr' ? 2.2 : r.outs ? 1.4 : 1.5, cls, r.kind === 'hr' ? `${m}m` : n && r.kind !== 'fly' ? `${n}점!` : ''); this.last = r;
    }
    // 오늘의 별: 이긴 쪽에서 가장 잘 친 선수
    get star() { const w = this.over && this.over.win >= 0 ? [this.over.win] : [0, 1]; let best = null; for (const s of w) for (const id in this.stat[s].kid) { const k = this.stat[s].kid[id], v = k.hr * 4 + k.rbi * 2 + k.hit; if (v > 0 && (!best || v > best.v)) best = { side: s, id: +id, v, ...k }; } return best; }
    // 기다리는 장면 넘기기 (홈런 세리머니 · 판정 글씨 · 공수 교대 · 소개)
    skip() { if (this.ph === 'play' && this.play && this.play.over && this.play.t > this.play.over + 1.3) { this.play.endAt = this.play.t; return true; } if (this.ph === 'call' && this.pt > 0.45 || this.ph === 'swap' && this.pt > 0.7) { this.wait = 0; return true; } if (this.ph === 'intro' && this.pt > 0.6) { this.introT = 0; return true; } return false; }
    // ---------- 다음 공 · 다음 타자 · 공수 교대 · 끝 ----------
    next() {
      if (this.derby) { const u = this.used, n = this.sides.length > 1 && !this.sides[1].off ? 2 : 1; if (u[0] >= this.each && (n < 2 || u[1] >= this.each)) { this.finish(); return; } if (n > 1 && this.ph !== 'intro' && u[this.bat] && u[this.bat] % this.perTurn === 0 && u[1 - this.bat] < this.each) { this.half = 1 - this.half; this.wait = 1.9; this.say('swap', { side: this.bat }); this.go('swap'); return; } this.go('set'); if (this.t < 4 || this.fresh) this.newBatter(); this.relight(); return; }
      const s = this.bat, last = this.inn >= this.innings, walkOff = this.half === 1 && last && this.score[1] > this.score[0]; if (walkOff) { this.finish('끝내기'); return; }
      const runs = this.line[s][this.inn - 1] || 0; if (this.outs >= 3 || runs >= MERCY) {
        const mercy = this.outs < 3; this.outs = this.balls = this.strikes = 0; this.bases = [null, null, null]; this.fresh = true;
        if (this.half === 0) { if (last && this.score[1] > this.score[0]) { this.finish('말 공격 없이'); return; } this.half = 1; } else { if (last && this.score[0] !== this.score[1]) { this.finish(); return; } if (this.inn >= this.innings + EXTRA) { this.finish('무승부'); return; } this.half = 0; this.inn++; }
        if (this.line[this.half][this.inn - 1] === undefined) this.line[this.half][this.inn - 1] = 0; const extra = this.inn > this.innings; if (extra) { const o = this.sides[this.bat].order; this.bases[1] = o[(this.at[this.bat] + o.length - 1) % o.length]; }
        this.wait = 2.3; this.say('swap', { side: this.bat, inn: this.inn, half: this.half, mercy, extra }); this.go('swap'); return;
      }
      this.go('set'); if (this.fresh || this.pit === null) this.newBatter();
    }
    newBatter() { this.fresh = false; this.now = this.at[this.bat]; this.waitP = this.duo && this.batHuman >= 0 ? 1.6 : 0; this.say('batter', { side: this.bat, who: this.who }); this.relight(); }
    relight() { if (this.derby && this.makeLamps && (!this.lamps.length || this.lamps.every(l => l.hit) || this.used[this.bat] % this.perTurn === 0)) this.lamps = this.makeLamps(this.rnd); }
    finish(how = '') { const [a, b] = this.score, one = this.derby && this.sides[1] && this.sides[1].off; this.over = { how, win: one ? 0 : a > b ? 0 : b > a ? 1 : -1 }; this.say('over', this.over); this.go('over'); }
  }
  // 더비의 등불: 담장 위 여기저기 다섯 개
  Game.prototype.makeLamps = rnd => [-0.6, -0.3, 0, 0.3, 0.6].map((a, i) => { const q = a + (rnd() - 0.5) * 0.12, r = BL.fence(q) + 3 + rnd() * 7; return { x: Math.sin(q) * r, y: Math.cos(q) * r, h: 7 + rnd() * 9 + (i % 2) * 2, r: 2.6, hit: false }; });

  BB.Game = Game; BB.rules = { CPU, WIN, WIN_HELP, DERBY, MERCY, EXTRA };
})();
