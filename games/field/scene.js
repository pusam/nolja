/* ============================================================
 * 동물 운동회 — 장면 (종목마다의 몸짓 · 소품 · 카메라). 규칙은 rules.js가 셈하고 여기는 보이는 것만
 *
 *  init(간단히)          운동장과 동물 여덟을 세움 (한 번. '간단히'가 바뀌면 성기게 다시 세움)
 *  cast([순서, 순서])    두 팀의 동물 번호 넷씩 (0번이 주장 = 사람이 고른 친구)
 *  stage(종목 | null)    그 종목의 소품을 꺼내고 모두 제자리로
 *  event(e, G)           규칙이 알려 준 일 하나 → 몸짓 · 먼지 · 색종이 · 응원
 *  step(dt, G, V)        V { mode 'demo' 메뉴 뒤 · 'select' 친구 고르기 · 'intro' 종목 소개 · 'play' 겨루기 · 'result' 종목 끝 · 'final' 폐회식,
 *                            arm [달리기에서 오른팔이 앞으로 나간 정도 -1~1 | 던지기에서 팔이 뻗은 쪽 [왼, 위, 앞] | null, …] 조이콘 그대로,
 *                            tilt [숟가락 기울기 [오른, 앞] | null, …], human [사람인가, …], picks · pickAt · ok · two 고르기, win 이긴 쪽 }
 *  tag(p) → 이름표를 붙일 화면 자리 [x, y] (0~1, 안 보이면 null)
 *  render(W, H)
 *  자리: 운동장 (x 오른쪽, y 먼 쪽, h 높이) → three의 (x, h, -y)
 * ============================================================ */
(() => {
  'use strict';
  const FD = window.FD, BB = window.BB, THREE = window.THREE, { U, u, V3, hex } = window.ND.gfx, { POSE, AT, Body, mix, TEAMS, poseOf: P } = BB, { clamp, lerp, DASH, TUG, GOURD, ROPE, SPOON, RELAY } = FD, { OVAL, SUN } = FD.ground, PR = FD.props, ease = BB.ease, TAU = Math.PI * 2, PI = Math.PI, rnd = (a, b) => a + Math.random() * (b - a), wrap = a => a - Math.round(a / TAU) * TAU, few = n => Math.max(1, Math.round(n * (S.lite ? 0.45 : 1)));
  const S = { renderer: null, scene: null, cam: null, lite: false, ready: false, t: 0, info: { calls: 0, tris: 0 }, order: [[0, 1, 2, 3], [4, 5, 6, 7]], id: null };
  Object.assign(TEAMS[0], { name: '청군', color: '#2f7dff', trim: '#ffffff', pants: '#1f3f8f' }); Object.assign(TEAMS[1], { name: '백군', color: '#ffffff', trim: '#ff5a4d', pants: '#ff7657' });
  const LANE = [0.8, 3.2], LANE2 = [3.2, 0.8], BASE = -10, INK = [TEAMS[0].color, '#ff5a4d'].map(hex), SOIL = [0.93, 0.8, 0.6], GOLD = [1, 0.82, 0.25], SKYB = [0.55, 0.82, 1], WHITE = [1, 1, 1], PINK = [1, 0.55, 0.7];

  // ---------- 배우: 몸 하나 + 지금 자리와 몸짓 ----------
  class Actor {
    constructor(i) { this.i = i; this.side = i < 4 ? 0 : 1; this.b = new Body(i); this.b.set({ side: this.side, alt: this.side, bat: false, glove: false }); this.cur = P(); this.ph = Math.random() * 6; this.x = this.y = this.h = this.dir = 0; this.fresh = true; this.on = false; this.sq = 0; this.sv = 0; this.b.mesh.visible = false; this.dark = new THREE.Mesh(BB.kidRough(i), FD.ground.shade({ uB: this.b.uni.uB }, `attribute vec2 aP; uniform vec4 uB[${BB.BONES * 3}];`, 'int i = int(aP.x + 0.5) * 3; vec4 p = vec4(position, 1.0); vec4 w = vec4(dot(uB[i], p), dot(uB[i + 1], p), dot(uB[i + 2], p), 1.0);')); this.dark.frustumCulled = false; this.dark.renderOrder = 1; S.scene.add(this.b.mesh, this.dark); }
    who(n) { this.id = n; this.b.change(n); this.dark.geometry = BB.kidRough(n); return this; }
    at(x, y, dir, h = 0) { this.x = x; this.y = y; this.dir = dir; this.h = h; return this; }
    turn(dir, dt, rate = 12) { this.dir += wrap(dir - this.dir) * (this.fresh ? 1 : 1 - Math.exp(-rate * dt)); return this; }
    to(x, y, dt, rate = 16) { const k = this.fresh ? 1 : 1 - Math.exp(-rate * dt); this.x += (x - this.x) * k; this.y += (y - this.y) * k; return this; }
    walk(x, y, speed, dt) { const dx = x - this.x, dy = y - this.y, d = Math.hypot(dx, dy); if (this.fresh || d < 0.06) { this.x = x; this.y = y; return 0; } const s = Math.min(d, speed * dt); this.x += dx / d * s; this.y += dy / d * s; this.turn(Math.atan2(dx, dy), dt); this.ph += dt * (4 + speed * 1.6); return Math.min(1, d / 0.5); }
    act(target, dt, rate = 14) { mix(this.cur, target, this.fresh ? 1 : 1 - Math.exp(-rate * dt), this.cur); this.fresh = false; return this; }
    bounce(v) { this.sv += v; }   // 눌렸다 튀는 만화 느낌 (+ 늘어남, - 눌림)
    show(dt = 0) {
      this.sv += (-this.sq * 260 - this.sv * 15) * dt; this.sq = clamp(this.sq + this.sv * dt, -0.3, 0.3); const b = this.b, R = b.place(this.x, this.y, this.h, this.dir).root, s = 1 + this.sq, w = 1 / Math.sqrt(s); R[5] = s; R[0] *= w; R[2] *= w; R[8] *= w; R[10] *= w; b.pose(this.cur, S.t); b.mesh.visible = this.dark.visible = this.on = true;
    }
    hide() { this.b.mesh.visible = this.dark.visible = this.on = false; this.fresh = true; }
    get up() { return this.h + 1.42 + (this.cur[AT.lift] || 0); }
  }
  let all = [], paper = null, pops = null, G0 = null; const kid = (p, j) => all[p * 4 + j];

  // ---------- 몸짓 ----------
  const M = {
    sprint(ph, k, arm) { const s = Math.sin(ph), c = Math.cos(ph), a = Math.max(0, c), b = Math.max(0, -c), q = arm === null || arm === undefined ? s : arm, j = Math.abs(s); return mix(POSE.stand(S.t), P({ hip: [0, 0.44 + (1 - j) * 0.055, 0], turn: [s * 0.16, 0.26, 0], chest: [-q * 0.36, 0.14, 0], head: [q * 0.12, -0.32, 0], hl: [0.25, 0.63 - q * 0.13, 0.07 - q * 0.34], hr: [-0.25, 0.63 + q * 0.13, 0.07 + q * 0.34], fl: [0.08, 0.07 + a * 0.27, s * 0.37], fr: [-0.08, 0.07 + b * 0.27, -s * 0.37], el: [0.75], ear: [-0.35 - j * 0.2, 0], tail: [s * 0.3, 0.45] }), clamp(k, 0, 1)); },
    set: () => P({ hip: [0, 0.36, 0.02], turn: [0, 0.92, 0], chest: [0, 0.3, 0], head: [0, -0.95, 0], hl: [0.2, 0.09, 0.5], hr: [-0.2, 0.09, 0.5], fl: [0.1, 0.07, 0.12], fr: [-0.1, 0.11, -0.36], tail: [0, 0.5] }),
    warm: (t, k) => { const a = Math.abs(Math.sin(t * 5 + k)); return P({ hip: [0, 0.43 + a * 0.03, 0], hl: [0.24, 0.62, 0.18], hr: [-0.24, 0.62, 0.18], fl: [0.11, 0.06 + a * 0.05, 0.02], fr: [-0.11, 0.06, 0.02], turn: [Math.sin(t * 2.5 + k) * 0.12, 0.08, 0], tail: [Math.sin(t * 5) * 0.4, 0.2], ear: [0.08 * a, 0] }); },
    hurdle: k => P({ hip: [0, 0.5, 0], turn: [0, 0.4, 0], chest: [0, 0.2, 0], head: [0, -0.45, 0], hl: [0.36, 0.86, 0.3], hr: [-0.36, 0.84, -0.16], fl: [0.1, 0.4, 0.42], fr: [-0.12, 0.34, -0.38], ear: [0.35 - k * 0.7, 0], tail: [0, 0.6], eye: [1.15] }),
    trip: t => P({ hip: [0, 0.37, 0.08], turn: [Math.sin(t * 17) * 0.2, 0.85, 0], chest: [0, 0.25, 0], head: [0, -0.5, 0], hl: [0.4, 0.62 + Math.sin(t * 26) * 0.14, 0.4], hr: [-0.4, 0.62 - Math.sin(t * 26) * 0.14, 0.4], fl: [0.1, 0.1, 0.24], fr: [-0.1, 0.24, -0.34], eye: [1.25], ear: [0.3, 0.2], el: [0] }),
    pant: t => { const b = Math.sin(t * 7) * 0.05; return P({ hip: [0, 0.42, -0.08], turn: [0, 0.6, 0], chest: [0, 0.22 + b, 0], head: [0, -0.1 + b, 0], hl: [0.16, 0.36, 0.13], hr: [-0.16, 0.36, 0.13], fl: [0.14, 0.06, 0], fr: [-0.14, 0.06, 0], eye: [0.4], ear: [0.4, 0.2], tail: [0, -0.4], knee: [0.3] }); },
    tug: (k, j, t) => P({ hip: [0, 0.4 - k * 0.09, -0.08 - k * 0.16], turn: [0, 0.1 - k * 0.62, (j % 2 ? 1 : -1) * 0.08], chest: [0, 0.12 - k * 0.2, 0], head: [Math.sin(t * 9 + j) * 0.05 * k, 0.05 + k * 0.3, 0], hl: [0.05, 0.7, 0.44 - k * 0.12], hr: [-0.05, 0.69, 0.28 - k * 0.12], fl: [0.12, 0.06, 0.16 + k * 0.16], fr: [-0.12, 0.06, -0.1 + k * 0.12], eye: [1 - k * 0.7], ear: [-0.1 - k * 0.3, 0.1], tail: [Math.sin(t * 6 + j) * 0.3, 0.2 + k * 0.4], el: [0.5] }),
    flop: t => P({ hip: [0, 0.17, 0.06], turn: [0, 1.4, 0], chest: [0, 0.02, 0], head: [Math.sin(t * 3) * 0.1, -0.85, 0], hl: [0.26, 0.09, 0.72], hr: [-0.26, 0.09, 0.72], fl: [0.12, 0.1 + Math.max(0, Math.sin(t * 7)) * 0.16, -0.38], fr: [-0.12, 0.1 + Math.max(0, -Math.sin(t * 7)) * 0.16, -0.38], eye: [0.3], ear: [0.5, 0.3], tail: [0, -0.2], el: [-0.2] }),
    sit: t => P({ hip: [0, 0.15, -0.06], turn: [0, -0.32, 0], chest: [0, 0.1, 0], head: [Math.sin(t * 8) * 0.12, 0.1, 0], hl: [0.3, 0.12, -0.24], hr: [-0.3, 0.12, -0.24], fl: [0.16, 0.12 + Math.max(0, Math.sin(t * 11)) * 0.12, 0.36], fr: [-0.16, 0.12 + Math.max(0, -Math.sin(t * 11)) * 0.12, 0.36], eye: [0.35], ear: [0.1, 0], tail: [0, 0.3] }),
    // 위로 던지기: 0 팔을 뒤로 → 1 손을 떠남 → 2 마무리
    up: w => { const A = P({ hip: [0, 0.41, -0.03], turn: [-0.35, -0.12, 0], chest: [-0.2, -0.12, 0], head: [0.45, -0.45, 0], hl: [0.12, 0.98, 0.28], hr: [-0.26, 0.66, -0.3], fl: [0.14, 0.06, 0.12], fr: [-0.14, 0.06, -0.14] }), B = P({ hip: [0, 0.49, 0.05], turn: [0.2, 0, 0], chest: [0.25, -0.08, 0], head: [-0.3, -0.6, 0], hl: [0.3, 0.7, 0.1], hr: [-0.12, 1.24, 0.2], fl: [0.12, 0.06, 0.1], fr: [-0.12, 0.12, -0.12] }), C = P({ hip: [0, 0.45, 0.05], turn: [0.25, 0.1, 0], chest: [0.3, 0.1, 0], head: [-0.35, -0.65, 0], hl: [0.28, 0.52, -0.05], hr: [0.02, 0.8, 0.44], fl: [0.12, 0.06, 0.12], fr: [-0.12, 0.08, -0.12] }); return w < 1 ? mix(A, B, ease(w)) : mix(B, C, ease(w - 1)); },
    wait: (t, k) => P({ hip: [0, 0.44 + Math.sin(t * 3 + k) * 0.01, 0], turn: [-0.2, -0.05, 0], head: [0.2, -0.55, 0], hl: [0.2, 0.62, 0.2], hr: [-0.24, 0.6, 0.05], fl: [0.13, 0.06, 0.06], fr: [-0.13, 0.06, -0.06], tail: [Math.sin(t * 4 + k) * 0.35, 0.2] }),
    hop: (k, t) => P({ hip: [0, 0.42 + k * 0.05, 0], turn: [0, 0.05, 0], head: [0, -0.05 - k * 0.08, 0], hl: [0.3 + k * 0.06, 0.55 + k * 0.26, 0.08], hr: [-0.3 - k * 0.06, 0.55 + k * 0.26, 0.08], fl: [0.1, 0.06 + k * 0.17, -0.02 - k * 0.06], fr: [-0.1, 0.06 + k * 0.17, -0.02 - k * 0.06], ear: [k * 0.25, 0], tail: [Math.sin(t * 5) * 0.3, k * 0.5], eye: [1 + k * 0.12], el: [0.2] }),
    caught: t => P({ hip: [Math.sin(t * 9) * 0.03, 0.36, 0], turn: [Math.sin(t * 6) * 0.25, 0.3, Math.sin(t * 7) * 0.16], head: [Math.sin(t * 5) * 0.3, 0.05, Math.cos(t * 5) * 0.16], hl: [0.4, 0.76 + Math.sin(t * 15) * 0.1, 0.14], hr: [-0.4, 0.76 - Math.sin(t * 15) * 0.1, 0.14], fl: [0.17, 0.06, 0.05], fr: [-0.06, 0.16, -0.12], eye: [0.25], ear: [0.45, 0.35], el: [0] }),
    crank: (a, lead) => P({ hip: [-Math.sin(a) * 0.03, 0.44 - Math.cos(a) * 0.02, 0], turn: [0, 0.04, -Math.sin(a) * 0.06], head: [0, -0.02, 0], hr: [lead * Math.sin(a) * 0.22, 0.94 - Math.cos(a) * 0.2, 0.38], hl: [0.27, 0.5, 0.08], fl: [0.16, 0.06, 0.04], fr: [-0.16, 0.06, -0.04], tail: [Math.sin(a) * 0.3, 0.2], el: [0.2] }),
    spoon: (ph, k, u, t) => { const p = M.sprint(ph, k * 0.75, 0); p[AT.turn + 1] = 0.05 + k * 0.1; p[AT.chest] = -0.1; p[AT.chest + 1] = 0.06; p[AT.head] = 0.12; p[AT.head + 1] = 0.2; p[AT.hr] = -0.12 + u[0] * -0.04; p[AT.hr + 1] = 0.78; p[AT.hr + 2] = 0.38 + u[1] * 0.03; p[AT.hl] = 0.4; p[AT.hl + 1] = 0.7 + Math.sin(ph) * 0.05; p[AT.hl + 2] = 0.02; p[AT.eye] = 0.85; p[AT.turn + 2] = u[0] * 0.08; return p; },
    oops: t => P({ hip: [0, 0.45, 0], turn: [0, -0.1, 0], head: [0, 0.28, 0], hl: [0.34, 0.95, 0.12], hr: [-0.34, 0.95, 0.12], eye: [1.35], ear: [0.45, 0], tail: [0, 0.7], el: [-0.2], lift: [Math.max(0, Math.sin(Math.min(1, t / 0.3) * PI)) * 0.12] }),
    pick: k => P({ hip: [0, 0.44 - k * 0.2, -0.02], turn: [0, 0.2 + k * 0.45, 0], chest: [0, k * 0.3, 0], head: [0, -0.1 - k * 0.1, 0], hl: [0.2, 0.45 - k * 0.1, 0.2], hr: [-0.1, 0.55 - k * 0.44, 0.34 + k * 0.1], fl: [0.15, 0.06, 0.06], fr: [-0.15, 0.06, -0.06], knee: [k], eye: [0.8] }),
    back: (k, t) => P({ hip: [0, 0.4, 0.02], turn: [-0.55, 0.2, 0], chest: [-0.5, 0.1, 0], head: [-0.95, -0.05, 0], hl: [0.22, 0.6, 0.24], hr: [-0.34 - k * 0.05, 0.62, -0.26 - k * 0.12], fl: [0.12, 0.06, 0.24], fr: [-0.12, 0.08, -0.2], tail: [Math.sin(t * 6) * 0.4, 0.3], el: [0.4] }),
    clap: (t, k) => { const g = Math.abs(Math.sin(t * 9 + k)) * 0.13, j = Math.abs(Math.sin(t * 4.5 + k)); return P({ hip: [0, 0.44 + j * 0.02, 0], hl: [0.05 + g, 0.78, 0.3], hr: [-0.05 - g, 0.78, 0.3], head: [Math.sin(t * 2 + k) * 0.12, -0.12, 0], tail: [Math.sin(t * 7 + k) * 0.5, 0.3], eye: [0.5], el: [0.6], lift: [j * 0.04] }); },
    lift: t => { const j = Math.abs(Math.sin(t * 4.5)); return P({ hip: [0, 0.45 + j * 0.02, 0], chest: [0.12, 0, 0.1], hl: [0.36, 0.98 + Math.sin(t * 9) * 0.06, 0.1], hr: [-0.43, 1.02, 0.14], head: [Math.sin(t * 2.2) * 0.1 - 0.12, -0.12, 0.1], eye: [0.3], el: [0.1], tail: [Math.sin(t * 9) * 0.6, 0.5], lift: [j * 0.1], ear: [j * 0.12, 0] }); },
  };
  const look = (a, p, x, y, h, k = 1) => { const q = wrap(Math.atan2(x - a.x, y - a.y) - a.dir), d = Math.hypot(x - a.x, y - a.y); p[AT.head] += (clamp(-q, -1.1, 1.1) - p[AT.head]) * k; p[AT.head + 1] += (clamp(-Math.atan2(h - 1.1, Math.max(0.6, d)) * 0.9, -0.8, 0.4) - p[AT.head + 1]) * k; return p; };

  // ---------- 효과 ----------
  const dust = (x, y, n, sp = 0.8, size = 0.16) => { for (let i = 0; i < few(n); i++) { const a = Math.random() * TAU; pops.add('puff', x + Math.cos(a) * 0.12, y + Math.sin(a) * 0.12, rnd(0.05, 0.14), { vx: Math.cos(a) * sp * rnd(0.3, 1), vy: Math.sin(a) * sp * rnd(0.3, 1), vh: rnd(0.2, 0.8), size: size * rnd(0.6, 1), grow: 0.3, ttl: rnd(0.35, 0.65), c: SOIL, a: 0.75, drag: 3, rot: rnd(0, 6) }); } };
  const stars = (x, y, h, n, sp = 2, c = GOLD, name = 'star') => { for (let i = 0; i < few(n); i++) { const a = Math.random() * TAU, z = rnd(-0.2, 1); pops.add(name, x, y, h, { vx: Math.cos(a) * sp * rnd(0.4, 1), vy: Math.sin(a) * sp * 0.4, vh: z * sp + 0.6, g: 5, size: rnd(0.07, 0.13), ttl: rnd(0.45, 0.8), c, spin: rnd(-6, 6), rot: rnd(0, 6), drag: 1 }); } };
  const sweat = a => pops.add('drop', a.x, a.y, a.up - 0.18, { vx: rnd(-1, 1), vy: rnd(-0.3, 0.3), vh: rnd(0.9, 1.7), g: 6, size: 0.055, ttl: 0.5, c: SKYB });
  const note = (x, y, h, c = WHITE) => pops.add('note', x, y, h, { vx: rnd(-0.3, 0.3), vh: rnd(0.6, 1), size: 0.13, ttl: 1.1, c, rot: rnd(-0.3, 0.3), spin: rnd(-0.6, 0.6) });
  const bang = (x, y, h, size = 0.4, c = WHITE) => { pops.add('lines', x, y, h, { size, grow: 1.6, ttl: 0.26, c, rot: rnd(0, 1) }); pops.add('ring', x, y, h, { size: size * 0.5, grow: 2.6, ttl: 0.3, c, a: 0.8 }); };

  // ---------- 세우기 ----------
  const K = {};   // 소품들
  function sunny() { const L = BB.LIGHT, f = (k, a) => L[k].value.set(...a), s = V3(SUN[0], SUN[2], -SUN[1]).normalize(); L.uKey.value.copy(s); f('uKey2', [0.62, 0.3, -0.72]); L.uKey2.value.normalize(); f('uUp', [0.6, 0.64, 0.73]); f('uDn', [0.5, 0.42, 0.38]); f('uKeyC', [0.5, 0.45, 0.35]); f('uKeyC2', [0.1, 0.1, 0.14]); f('uRim', [0.22, 0.26, 0.34]); }
  function build() {
    const R = S.scene, Q = PR; K.dash = new Q.Rig(R, 10, m => { for (let i = 0; i < 8; i++) Q.hurdle(m, i); Q.tape(m, 8, 4.9); Q.tape(m, 9, 4.9); });
    K.tug = new Q.Rig(R, 4, m => { const { box, cone, ball } = BB.shape; m.add(ball(10, 8), 0, [0, 0, 0], [0.1, 0.1, 0.1], '#e2452f'); for (const s of [-1, 1]) m.add(cone(0.13, 0.4, 3), 0, [s * 0.08, -0.22, 0], [1, 1, 0.3], '#ff5a4d', 0, [PI, 0, s * 0.35]); m.add(box(), 1, [0, 0, 0], [0.1, 0.012, 3.2], '#2f7dff'); m.add(box(), 2, [0, 0, 0], [0.1, 0.012, 3.2], '#ff5a4d'); }); K.tug.at(1, -TUG.win, BASE, 0.012); K.tug.at(2, TUG.win, BASE, 0.012);
    K.rope1 = new Q.Cord(R, 64, 0.05, ['#e8c78a', '#b98a4a'], 6); K.gourd = new Q.Rig(R, 28, m => { for (const p of [0, 1]) { Q.gourdHalf(m, 2 + p * 2, -1, 1 + p * 2, 2 + p * 2); Q.gourdHalf(m, 3 + p * 2, 1, 1 + p * 2, 2 + p * 2); m.add(BB.shape.can(0.02, 0.02, 1, 6), 6 + p, [0, 0.5, 0], 1, '#fff3d6'); } const c = ['#ff5d6c', '#ffc531', '#3f8cff', '#37c46f', '#b06bf0']; for (let i = 0; i < 20; i++) Q.bean(m, 8 + i, c[i % 5]); });
    K.frame = [0, 1].map(p => { const f = new Q.Rig(R, 1, m => Q.gourdFrame(m, 0)); f.tint(0, p ? '#ff6a55' : '#2f7dff'); f.at(0, p ? GX : -GX, GY, 0); return f; }); ['#3d86ff', '#ffffff', '#fffaf0', '#ff6a55'].forEach((c, i) => K.gourd.tint(i, c)); K.sign = [Q.banner(R, '청군최고', '#2f7dff', '#ffe27a'), Q.banner(R, '백군최고', '#fff3e6', '#e2452f')];
    K.rope2 = new Q.Cord(R, 40, 0.034, ['#ff5a4d', '#fff4dd'], 4); K.spoon = new Q.Rig(R, 4, m => { for (const p of [0, 1]) { Q.spoonShape(m, p, 0.42); Q.starBall(m, 2 + p, 0.085); } }); K.relay = new Q.Rig(R, 7, m => { for (const p of [0, 1]) Q.batonShape(m, p, 1 + p * 2, 2 + p * 2); Q.tape(m, 2, 4.9); for (let i = 0; i < 4; i++) { m.add(BB.shape.cone(0.16, 0.44, 12), 3 + i, [0, 0.22, 0], 1, '#ff7a2a'); m.add(BB.shape.ring(0.1, 0.025, 12), 3 + i, [0, 0.2, 0], 1, '#ffffff', 0, [PI / 2, 0, 0]); } });
    ['#2f7dff', '#ffffff', '#ff5a4d', '#ffffff'].forEach((c, i) => K.relay.tint(i, c)); K.dash.hide(9);
    K.prize = new Q.Rig(R, 4, m => { Q.cup(m, 0); m.add(BB.shape.box(), 1, [0, 0.14, 0], [4.6, 0.28, 1.7], '#ffffff'); m.add(BB.shape.box(), 1, [0, 0.29, 0], [4.7, 0.05, 1.8], null, 1); Q.flagShape(m, 2); Q.flagShape(m, 3); });
    // 눈앞에 든 큰 숟가락 (따로 그려서 늘 맨 앞)
    S.near = new THREE.Scene(); S.nearCam = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 20); K.big = [0, 1].map(() => new Q.Rig(S.near, 5, m => { Q.spoonShape(m, 0, 1); Q.starBall(m, 1, 0.15); m.add(BB.shape.ball(18, 6), 2, [0, 0, 0], [0.13, 0.004, 0.13], '#8f5f28'); const { ball, tubeG, ring } = BB.shape; m.add(ball(16, 12), 3, [0, -0.02, 0], [0.13, 0.1, 0.14], null, 3); for (let i = 0; i < 3; i++) m.add(ball(9, 7), 3, [(i - 1) * 0.062, 0.05, 0.03], [0.036, 0.034, 0.055], null, 3); m.add(tubeG(0.1, 0.7, 12), 3, [0, -0.1, 0.46], 1, null, 3, [1.35, 0, 0]); m.add(ring(0.105, 0.03, 18), 3, [0, -0.075, 0.26], 1, null, 1, [0.2, 0, 0]); }, false));
    paper = new Q.Paper(R, S.lite ? 220 : 620); pops = new Q.Pops(R, S.lite ? 60 : 130);
  }
  function init(lite) {
    lite = !!lite; if (S.ready && S.lite === lite) return; const again = S.ready; S.lite = lite; if (!again) { S.scene = new THREE.Scene(); S.cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.12, 900); BB.wear = 'gym'; sunny(); }
    if (S.field) { S.scene.remove(S.field.root); S.field.drop(); } BB.kidDetail(lite ? 0.62 : 1); S.field = FD.ground.make(lite); S.scene.add(S.field.root); if (S.said) S.field.board(S.said);
    if (again) { for (const a of all) a.b.mesh.geometry = BB.kid(a.b.n); return; }
    all = Array.from({ length: 8 }, (_, i) => new Actor(i)); build(); S.ready = true; stage(null);
  }
  function cast(o) { S.order = o.map(q => q.slice()); all.forEach((a, i) => { a.who(S.order[a.side][i % 4]); a.fresh = true; }); for (const p of [0, 1]) { const F = BB.KIDS[S.order[p][0]].fur[p]; K.big[p].tint(0, TEAMS[p].color); K.big[p].tint(1, p ? TEAMS[1].trim : '#ffe27a'); K.big[p].tint(2, F[0]); K.big[p].tint(3, F[1]); } }
  function board(o) { S.said = o; if (S.field) S.field.board(o); }

  // ---------- 한 종목 동안 기억하는 것 ----------
  const E = {}, GX = 3.15, GY = -5.4, THROW = -10.8, OUT = [-1.2, 1.2], RUNNER = [1, 2, 3, 0];   // 이어달리기는 주장이 마지막에 뜀
  function stage(id) {
    S.id = id; Object.assign(E, { fall: [[], []], tape: true, tapeAt: 0, pull: [0, 0], slip: [-9, -9], falls: [], toss: [-9, -9], tossW: [0, 0], beat: -9, hits: [-9, -9], win: -1, overAt: 0, drop: [null, null], hand: [[], []], off: [0, 0], first: -1, since: S.t, slow: 0, shake: 0, roll: [new THREE.Quaternion(), new THREE.Quaternion()], big: [[0, 0], [0, 0]], bagN: 0, open: [0, 0], caught: [-9, -9], coast: [[], []] });
    const on = (k, v) => { for (const q of Array.isArray(K[k]) ? K[k] : [K[k]]) q.on ? q.on(v) : (q.visible = v && q.visible); }; for (const [k, w] of [['dash', 'dash'], ['tug', 'tug'], ['rope1', 'tug'], ['gourd', 'gourd'], ['frame', 'gourd'], ['rope2', 'rope'], ['spoon', 'spoon'], ['relay', 'relay'], ['prize', 'final']]) on(k, w === id); for (const m of K.sign) m.visible = false; for (const q of K.big) q.on(false); for (const a of all) { a.hide(); a.h = 0; a.sq = a.sv = 0; } pops.clear(); if (id !== 'final') paper.clear(); C.mode = '';
    if (id === 'dash') { for (const p of [0, 1]) DASH.hurdles.forEach((x, i) => K.dash.at(p * 4 + i, x - 40, LANE[p], 0, PI / 2)); K.dash.at(8, 40, 2, 0.8, PI / 2); K.dash.hide(9); } else if (id === 'relay') { const q = OVAL.pos(0); K.relay.at(2, q.x, q.y, 0.8, PI / 2); K.relay.hide(2); for (let i = 0; i < 4; i++) { const a = OVAL.pos([40, 80, 120, 0][i], -2.75); K.relay.at(3 + i, a.x, a.y, 0); } }
    else if (id === 'gourd') for (let i = 8; i < 28; i++) K.gourd.hide(i);
  }

  // ---------- 규칙이 알려 준 일 ----------
  function event(e, G) {
    if (!S.ready) return; const F = S.field, p = e.p, k = e.k, id = S.id, cap = p === undefined ? null : id === 'relay' ? kid(p, RUNNER[G.r[p].leg]) : kid(p, 0);
    if (k === 'go') { F.cheer(-1, 0.8, 1.6); if (id === 'dash' || id === 'relay') for (const a of [0, 1].map(q => id === 'relay' ? kid(q, RUNNER[0]) : kid(q, 0))) dust(a.x - 0.3, a.y, 5, 1.2, 0.2); }
    else if (k === 'rocket') { stars(cap.x - 0.4, cap.y, 0.5, 7, 2.6, INK[p]); bang(cap.x - 0.3, cap.y, 0.5, 0.35, GOLD); }
    else if (k === 'foot') { const r = G.r[p]; if (!e.air && r.v > 3 && Math.random() < 0.55) dust(cap.x - 0.2, cap.y, 1, 0.5, 0.12); if (r.v > 6.6 && Math.random() < 0.3) sweat(cap); }
    else if (k === 'hop') { cap.bounce(id === 'rope' ? 1.8 : 2.4); dust(cap.x, cap.y, 2, 0.7, 0.12); } else if (k === 'land') { cap.bounce(-2.6); dust(cap.x, cap.y, 3, 0.9, 0.13); }
    else if (k === 'clear') { if (e.neat) { stars(cap.x, cap.y, 0.6, 7, 2.2); F.cheer(p, 0.6, 0.8); } } else if (k === 'trip') { E.fall[p][e.i] = S.t; bang(cap.x + 0.2, cap.y, 0.5, 0.45, WHITE); stars(cap.x, cap.y, 1.2, 6, 1.8, GOLD); dust(cap.x, cap.y, 6, 1.3, 0.2); E.shake = 0.35; }
    else if (k === 'finish') { if (E.first < 0) { E.first = p; E.tape = false; E.tapeAt = S.t; paper.burst(cap.x, cap.y, 1.4, few(60), 5, { up: 1.5 }); F.cheer(p, 1, 3); } else F.cheer(p, 0.6, 1.5); }
    else if (k === 'beat') { E.beat = S.t; E.bigBeat = e.big; } else if (k === 'pull') { E.pull[p] = 1; E.pullG = e.g; for (let j = 0; j < 4; j++) { const a = kid(p, j); a.bounce(-0.8); if (Math.random() < 0.6) dust(a.x + (p ? -0.2 : 0.2), a.y, 1, 0.6, 0.12); } if (e.g === 0) { stars(cap.x, cap.y - 0.3, 1.5, e.big ? 8 : 4, 1.8); note(cap.x, cap.y, 1.7, GOLD); } if (Math.random() < 0.5) sweat(kid(p, 1 + Math.floor(Math.random() * 3))); }
    else if (k === 'slip') { E.slip[p] = S.t; sweat(cap); dust(cap.x, cap.y, 2, 0.7, 0.14); } else if (k === 'heave') { const w = e.f[0] > e.f[1] ? 0 : 1; if (Math.abs(e.f[0] - e.f[1]) > 0.2) F.cheer(w, e.big ? 0.95 : 0.5, 0.7); if (e.big) E.shake = 0.25; }
    else if (k === 'throw') { E.toss[p] = S.t; E.tossW[p] = 0.55; cap.bounce(1.2); }
    else if (k === 'hit') { const q = pend(p, G); E.hits[p] = S.t; bang(q[0] - e.d * 0.5, GY - 0.7, q[2] - 0.1, e.core ? 0.5 : 0.32, e.core ? GOLD : WHITE); stars(q[0] - e.d * 0.5, GY - 0.8, q[2], e.core ? 9 : 4, e.core ? 3 : 2, e.core ? GOLD : INK[p]); fallBag(p, q[0] - e.d, q[2], e.d); F.cheer(p, e.core ? 0.7 : 0.4, 0.6); if (e.crack) { paper.burst(q[0], GY - 0.3, q[2] - 0.3, few(26), 3.4); E.shake = 0.3; F.cheer(p, 1, 1.4); } }
    else if (k === 'miss') { const q = pend(p, G); fallBag(p, q[0] - e.d, q[2], 9); } else if (k === 'burst') { const q = pend(p, G); E.open[p] = S.t; paper.burst(q[0], GY, q[2], few(190), 6.5, { up: 1.5, size: 1.25 }); bang(q[0], GY - 0.7, q[2], 1, GOLD); stars(q[0], GY - 0.6, q[2], 16, 5); E.shake = 0.7; F.cheer(p, 1, 4); }
    else if (k === 'over1') { if (e.n % 5 === 0) { F.cheer(-1, 0.9, 1.2); for (const q of [0, 1]) stars(kid(q, 0).x, kid(q, 0).y, 1.6, 5, 1.6); } else if (e.n % 2 === 0) note(rnd(-1.6, 1.6), BASE, 2.1, [GOLD, PINK, SKYB][e.n % 3]); }
    else if (k === 'caught') { for (const q of e.who) { const a = kid(q, 0); E.caught[q] = S.t; bang(a.x, a.y - 0.2, 0.3, 0.42, WHITE); dust(a.x, a.y, 6, 1.2, 0.18); a.bounce(-3); } E.shake = 0.3; F.cheer(-1, 0.15, 1); }
    else if (k === 'drop') { E.drop[p] = { t: S.t, dir: e.dir.slice(), x: cap.x, y: cap.y }; bang(cap.x + 0.4, cap.y, 0.8, 0.3, WHITE); F.cheer(p, 0.1, 1); } else if (k === 'picked') { E.drop[p] = null; E.big[p] = [0, 0]; } else if (k === 'save') { stars(cap.x, cap.y, 1.5, 5, 1.6); F.cheer(p, 0.6, 0.8); }
    else if (k === 'hand') { const leg = e.leg, a = kid(p, RUNNER[leg - 1]), b = kid(p, RUNNER[leg]); E.coast[p][leg - 1] = { t: S.t, s: G.r[p].x, v: 5 }; E.off[p] = b.s === undefined ? 0 : wrapS(b.s - G.r[p].x); const c = e.g === 0 ? GOLD : e.g < 2 ? WHITE : SKYB; bang((a.x + b.x) / 2, (a.y + b.y) / 2, 0.8, 0.3 + (e.g === 0 ? 0.2 : 0), c); if (e.g === 0) { stars(b.x, b.y, 1.1, 10, 2.6); F.cheer(p, 0.9, 1.2); } else if (e.g > 2) sweat(b); }
    else if (k === 'pass1') F.cheer(p, 0.9, 1.4);
    else if (k === 'over') { E.win = e.win; E.overAt = S.t; F.cheer(e.win, 1, 5); if (id !== 'gourd' && id !== 'dash' && id !== 'relay' && id !== 'spoon') { const a = kid(e.win, 0); paper.burst(a.x, a.y, 2.2, few(90), 5.5, { up: 1.5 }); } }
  }
  const wrapS = d => d - Math.round(d / 160) * 160;

  // ---------- 종목마다: 동물과 소품을 제자리에 ----------
  const ready = (a, G, dt, arm, i) => a.act(arm !== null && arm !== undefined && G.wait > 0.9 ? M.sprint(S.t * 6, 0.3, arm) : G.wait > 1.05 ? M.warm(S.t, i) : M.set(), dt, 13);
  function cheerers(list, side, dt, at, face) { list.forEach((a, j) => { const [x, y] = at(j); a.at(x, y, 0); a.dir = Math.atan2(face[0] - x, face[1] - y); const won = E.win === side, lost = E.win >= 0 && !won; a.act(lost ? POSE.sad(S.t + j) : j % 2 || won ? POSE.cheer(S.t, a.i * 1.3) : M.clap(S.t, a.i), dt, 12).show(dt); }); }
  function runner(a, r, p, dt, V, o = {}) {   // 달리는 몸: 발은 빠르기대로, 팔은 조이콘 그대로
    a.ph += (2 + r.v * 1.62) * dt * (r.v > 0.15 ? 1 : 0); const arm = V.arm ? V.arm[p] : null; a.act(o.pose || M.sprint(a.ph, clamp(r.v / 3.4, 0, 1), typeof arm === 'number' ? arm : null), dt, o.rate || (typeof arm === 'number' ? 30 : 22));
  }
  const K2 = {
    dash(G, dt, V) {
      for (const p of [0, 1]) {
        const a = kid(p, 0), r = G.r[p], x = r.x - 40; a.at(x, LANE[p], PI / 2, r.h); if (G.ph === 'ready') { ready(a, G, dt, V.arm && V.arm[p], p); a.show(dt); } else {
          let pose = null; if (r.air > 0) pose = M.hurdle(1 - r.air / DASH.jump); else if (r.trip > 0) pose = M.trip(S.t); else if (r.done && r.v < 2.4) pose = E.win === p || E.first === p ? POSE.cheer(S.t, p) : M.pant(S.t); if (r.done && r.v < 2.4) a.dir = a.face = a.face === undefined ? PI / 2 : a.face + wrap(PI * 0.86 - a.face) * (1 - Math.exp(-5 * dt)); else a.face = undefined; runner(a, r, p, dt, V, { pose }); a.show(dt);
        }
        for (let i = 0; i < 4; i++) { const f = E.fall[p][i]; if (f === undefined) continue; const q = clamp((S.t - f) / 0.32, 0, 1), b = q < 1 ? q * q * 1.5 : 1.5 + Math.exp(-(S.t - f - 0.32) * 6) * Math.sin((S.t - f - 0.32) * 24) * 0.12; K.dash.at(p * 4 + i, DASH.hurdles[i] - 40 + q * 0.5, LANE[p], 0.02, PI / 2, Math.min(1.54, b)); }
        cheerers([kid(p, 1), kid(p, 2), kid(p, 3)], p, dt, j => [[-24, -3, 41.8][j] + p * 1.5, 5.6 + (j === 2 ? -1.2 + p * 0.2 : 0)], [clamp(x + 3, -40, 38), 2]);
      }
      if (!E.tape) { const q = S.t - E.tapeAt, a = kid(E.first, 0); if (q < 1.1) K.dash.at(8, a.x + 0.22 - q * 0.3, a.y, 0.72 - q * 0.4, PI / 2, 0, Math.sin(S.t * 17) * 0.2, [0.45 * (1 - q * 0.6), 1, 1]); else K.dash.hide(8); }
    },
    tug(G, dt, V) {
      const d = G.d, k = G.ph === 'play' ? G.beatK() : 0, over = E.win >= 0, late = S.t - E.overAt; for (const p of [0, 1]) {
        const s = p ? 1 : -1, lose = over && E.win !== p; E.pull[p] = Math.max(0, E.pull[p] - dt * 1.5); const back = 0.24 + 0.76 * ease(Math.min(1, E.pull[p] * 1.7)) - (G.ph === 'play' ? 0.16 * k : 0) + (V.lean && V.lean[p] ? V.lean[p] * 0.3 : 0), slip = clamp(1 - (S.t - E.slip[p]) / 0.35, 0, 1);
        for (let j = 0; j < 4; j++) {
          const a = kid(p, j), x = d + s * (1.5 + j * 1.02), y = BASE + (j % 2 ? 0.2 : -0.12), dir = p ? -PI / 2 : PI / 2; let pose, rate = 16; if (over && late > 0.45 && !lose) pose = late < 1.15 + j * 0.12 ? M.sit(S.t + j) : POSE.cheer(S.t, j * 1.4 + p); else if (over && lose && late > 0.12 + j * 0.05) { pose = M.flop(S.t + j); rate = 11; } else pose = M.tug(clamp(back - slip * 0.25 + 0.04 * Math.sin(S.t * 5 + j), 0, 1), j, S.t);
          const go = over && lose ? Math.min(1, late * 1.6) * -s * 0.5 : 0, glad = over && !lose && late > 1.1 + j * 0.08; a.at(glad ? a.x : x + go, y, glad ? a.dir : dir); if (glad) a.turn(PI, dt, 6); if (slip > 0 && !over) a.x += -s * slip * 0.1; a.act(pose, dt, rate).show(dt);
        }
      }
      const tens = 0.02 + 0.03 * (1 - Math.max(E.pull[0], E.pull[1])), pts = []; for (let i = 0; i <= 64; i++) { const x = (i / 64 - 0.5) * 11.6, q = Math.abs(x), sl = over && late > 0.4 ? clamp((late - 0.4) * 3, 0, 1) : 0, end = clamp((q - 4.8) / 1, 0, 1); pts.push([x + d, BASE + (sl ? Math.sin(x * 1.7) * 0.12 * sl : 0) + end * end * 0.3, lerp(0.7 - tens * Math.cos(x * 0.5) + Math.sin(S.t * 31 + x * 3) * 0.004 - end * 0.6, 0.06, sl)]); } K.rope1.set(pts); K.tug.at(0, d, BASE, (over ? lerp(0.7, 0.12, clamp((late - 0.4) * 3, 0, 1)) : 0.7) - 0.02, 0, 0, Math.sin(S.t * 6) * 0.12);
    },
    gourd(G, dt, V) {
      for (const p of [0, 1]) {
        const a = kid(p, 0), cx = p ? GX : -GX, over = E.win >= 0, arm = V.arm ? V.arm[p] : null, q = pend(p, G), g = G.g[p], since = S.t - E.toss[p]; a.at(cx - 0.1, THROW, 0); let pose, rate = 20;
        if (over) { a.turn(PI, 1, 1 - Math.exp(-dt * 5)); a.dir = lerp(0, PI, clamp((S.t - E.overAt - 0.8) * 2, 0, 1)); pose = S.t - E.overAt < 0.8 ? look(a, POSE.stand(S.t), q[0], GY, q[2]) : E.win === p ? POSE.cheer(S.t, p) : POSE.sad(S.t); } else if (Array.isArray(arm)) { pose = look(a, POSE.arm(arm, 0), q[0], GY, q[2], 0.8); rate = 36; } else if (since < 0.5) { pose = M.up(clamp(0.7 + since * 3.4, 0, 2)); rate = 40; } else pose = look(a, mix(M.wait(S.t, p), M.up(0), 0.55 + 0.2 * Math.sin(S.t * 3)), q[0], GY, q[2], 0.7);
        a.act(pose, dt, rate).show(dt); cheerers([kid(p, 1), kid(p, 2), kid(p, 3)], p, dt, j => [cx + [-1.7, 1.5, -2.7][j] * (p ? -1 : 1), THROW + [1.1, 1.7, 2.3][j]], [cx, GY]);
        // 박: 흔들림 + 맞으면 떨림 + 금이 가면 살짝 벌어짐 → 터지면 활짝
        const hp = g.hp / GOURD.hp, gap = hp > 0.66 ? 0.01 : hp > 0.33 ? 0.075 : 0.15, o = E.open[p] ? S.t - E.open[p] : 0, wide = o ? 1.75 * (1 - Math.exp(-o * 7) * Math.cos(o * 13)) : gap + g.shake * 0.05 * Math.sin(S.t * 60), sw = q[3] + g.shake * Math.sin(S.t * 48) * 0.05, hx = q[0] + Math.sin(sw) * PR.GR, hh = q[2] + Math.cos(sw) * PR.GR; K.gourd.at(2 + p * 2, hx, GY, hh, 0, 0, sw + wide); K.gourd.at(3 + p * 2, hx, GY, hh, 0, 0, sw - wide); K.gourd.at(6 + p, hx, GY, hh, 0, 0, Math.atan2(hx - cx, PR.FRAME - hh), [1, Math.hypot(PR.FRAME - hh, hx - cx), 1]);
        const m = K.sign[p]; m.visible = o > 0.08; if (m.visible) { m.position.set(hx, hh - 0.35, -GY + 0.05); m.scale.set(1, clamp(ease(o * 1.5), 0.02, 1), 1); m.rotation.z = Math.sin(S.t * 1.8) * 0.03; } if (o > 0 && o < 3.4 && Math.random() < dt * (S.lite ? 9 : 26)) paper.burst(hx + rnd(-0.5, 0.5), GY, hh - 0.4, 1, 1.6, { size: 1.2 });
      }
      let n = 8; for (const b of G.bags) { if (n > 27) break; const a = kid(b.p, 0), cx = b.p ? GX : -GX, s = clamp(b.t / b.fly, 0, 1), x = lerp(a.x - 0.15, cx + b.aim, s), y = lerp(THROW + 0.2, GY - 0.55, s), tall = GT - 0.05 - Math.cos(b.aim / PR.SWING) * 0, h = lerp(1.35, tall, s) + s * (1 - s) * 2.4; K.gourd.at(n++, x, y, h, S.t * 9, S.t * 13 + b.id, 0, 1); }
      for (let i = E.falls.length - 1; i >= 0; i--) { const f = E.falls[i]; f.t += dt; if (f.t > 6) { E.falls.splice(i, 1); continue; } if (!f.rest) { f.vh -= 9.8 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.h += f.vh * dt; f.a += dt * 7; if (f.h < 0.1) { f.h = 0.1; if (Math.abs(f.vh) < 1.2) f.rest = true; else { f.vh *= -0.32; f.vx *= 0.55; f.vy *= 0.55; dust(f.x, f.y, 1, 0.4, 0.09); } } } if (n < 28) K.gourd.at(n++, f.x, f.y, f.h, f.a, f.rest ? 0 : f.a * 1.4, 0, f.t > 5.6 ? (6 - f.t) / 0.4 : 1); } while (n < 28) K.gourd.hide(n++);
    },
    rope(G, dt, V) {
      const a0 = G.turn() * TAU, stop = G.stop > 0, over = E.win >= 0, an = over ? lerp(a0, 0, 0) : a0; for (const p of [0, 1]) {
        const s = p ? 1 : -1, a = kid(p, 0), j = G.j[p]; a.at(s * 0.95, BASE, PI, j.h); let pose; if (over) pose = E.win === p ? POSE.cheer(S.t, p) : M.sit(S.t); else if (j.down > 0) { pose = M.caught(S.t); if (Math.random() < dt * 9) pops.add('star', a.x + Math.cos(S.t * 7) * 0.32, a.y - 0.1, a.up + 0.08, { vx: Math.cos(S.t * 7) * 0.4, vh: 0.25, size: 0.07, ttl: 0.5, c: GOLD, spin: 4 }); } else if (j.air > 0) pose = M.hop(1, S.t); else { const b = clamp(1 - (G.at - G.t) / 0.4, 0, 1); pose = M.hop(0, S.t); if (G.ph === 'play' && !stop) { pose[AT.hip + 1] -= 0.05 * b; pose[AT.hl + 1] -= 0.08 * b; pose[AT.hr + 1] -= 0.08 * b; } else pose = M.warm(S.t, p * 2); } a.act(pose, dt, 26).show(dt);
        const w = kid(p, 1); w.at(s * 3.75, BASE, p ? -PI / 2 : PI / 2); w.act(over ? POSE.cheer(S.t, p * 2) : stop ? M.wait(S.t, p) : M.crank(an, p ? -1 : 1), dt, 40).show(dt); cheerers([kid(p, 2), kid(p, 3)], p, dt, i => [s * (2.6 + i * 1.25), BASE + 2.7 + i * 0.5], [0, BASE - 3]);
      }
      const L = kid(0, 1).b.hand(false), R = kid(1, 1).b.hand(false), pts = [], sag = 1 - Math.exp(-(S.t - E.since) * 3); for (let i = 0; i <= 40; i++) { const t = i / 40, w = Math.pow(Math.sin(t * PI), 0.72) * sag, x = lerp(L[0], R[0], t), ya = lerp(-L[2], -R[2], t), ha = lerp(L[1], R[1], t), lag = an - (1 - w) * 0.22, r = 0.99 - (ha - 0.94) * 0.5; let h = ha - Math.cos(lag) * r * w, y = ya - Math.sin(lag) * r * w; if (stop || over) { h = lerp(h, 0.04 + (1 - w) * ha, 0.9); y += Math.sin(t * 9) * 0.1 * w; } pts.push([x, y, Math.max(0.035, h)]); } K.rope2.set(pts);
    },
    spoon(G, dt, V) {
      for (const p of [0, 1]) {
        const a = kid(p, 0), s = G.s[p], over = E.win >= 0, pick = s.bend - s.pick, u0 = V.tilt && V.tilt[p] ? V.tilt[p] : s.u; a.at(s.x - 23, LANE2[p], PI / 2); if (!s.done) a.face = undefined; let pose; if (s.done && s.v < 1.2) { pose = E.first === p ? POSE.cheer(S.t, p) : M.pant(S.t); a.dir = a.face = a.face === undefined ? PI / 2 : a.face + wrap(PI * 0.9 - a.face) * (1 - Math.exp(-5 * dt)); } else if (s.pick > 0) pose = pick < 0.4 ? M.oops(pick) : M.pick(Math.sin(clamp((pick - 0.4) / (s.bend - 0.5), 0, 1) * PI)); else { a.ph += (1 + s.v * 2.1) * dt * (s.v > 0.1 ? 1 : 0); pose = G.ph === 'ready' ? M.spoon(0, 0, u0, S.t) : M.spoon(a.ph, clamp(s.v / 3.4, 0, 1), u0, S.t); } a.act(pose, dt, 20).show(dt);
        if (s.v > 3.6 && Math.random() < dt * 5) dust(a.x - 0.2, a.y, 1, 0.5, 0.12); const hd = a.b.hand(false), hx = hd[0], hh = hd[1] + 0.03, hy = -hd[2]; K.spoon.at(p, hx + 0.36, hy, hh, PI / 2, u0[1] * 0.4, -u0[0] * 0.4); const D = E.drop[p]; if (D && s.pick > 0.3) { const q = S.t - D.t, far = 1 - Math.exp(-q * 2.4), bx = D.x + 0.75 + D.dir[1] * 0.55 * far, by = D.y - D.dir[0] * 0.7 * far; K.spoon.at(2 + p, bx, by, Math.max(0.085, 0.85 - 4.9 * q * q + (q > 0.4 ? Math.abs(Math.sin((q - 0.4) * 9)) * 0.2 * Math.exp(-(q - 0.4) * 3) : 0)), q * 9, q * 11); } else if (s.done && s.v < 1.2) K.spoon.hide(2 + p); else K.spoon.at(2 + p, hx + 0.36 + s.b[1] * 0.1, hy - s.b[0] * 0.09, hh + 0.05, s.x, s.x * 2); if (s.done && s.v < 1.2) K.spoon.hide(p);
        cheerers([kid(p, 1), kid(p, 2), kid(p, 3)], p, dt, j => [25.2 + j * 1.2, (p ? -0.9 : 4.9) + (p ? -1 : 1) * (j % 2) * 0.6], [clamp(s.x - 23, -23, 18), LANE2[p]]); bigSpoon(p, G, dt, V, u0);
      }
    },
    relay(G, dt, V) {
      for (const p of [0, 1]) {
        const r = G.r[p], over = E.win >= 0; E.off[p] *= Math.exp(-dt * 3.2); for (let leg = 0; leg < 4; leg++) {
          const a = kid(p, RUNNER[leg]); let s, out = OUT[p], pose = null, still = false; if (leg === r.leg) { s = r.x + E.off[p]; if (r.done && r.v < 2) { pose = E.first === p ? POSE.cheer(S.t, p) : M.pant(S.t); still = true; } else if (r.gave >= 0) { pose = M.sprint(a.ph, 1, null); pose[AT.hr] = -0.12; pose[AT.hr + 1] = 0.74; pose[AT.hr + 2] = 0.46; } } else if (leg > r.leg) { const gap = leg * 40 - r.x; s = leg * 40 + 0.7 - clamp((3.2 - gap) / 3.2, 0, 1) * 0.35; still = true; pose = leg === r.leg + 1 && gap < 12 ? M.back(clamp((7 - gap) / 4, 0, 1), S.t) : M.warm(S.t, leg); } else { const c = E.coast[p][leg] || { t: S.t - 9, s: leg * 40 + 39, v: 0 }, q = S.t - c.t; s = c.s + 3 * (1 - Math.exp(-q * 1.7)); out = lerp(OUT[p], p ? 3.6 : -3.4, ease((q - 0.3) / 1.4)); if (q > 1.5) { still = true; pose = over ? (E.win === p ? POSE.cheer(S.t, leg) : POSE.sad(S.t + leg)) : M.clap(S.t, leg * 2 + p); } else pose = M.sprint(a.ph, 1 - q / 1.6, null); }
          const q = OVAL.pos(s, out); a.s = s; a.at(q.x, q.y, q.dir); if (still && leg !== r.leg + 1 && !(leg > r.leg)) a.dir = q.dir + (p ? 1.2 : 1.9); if (leg === r.leg && G.ph === 'ready') { ready(a, G, dt, V.arm && V.arm[p], p); a.show(dt); continue; } if (leg === r.leg && !still) runner(a, r, p, dt, V, { pose }); else { if (!still) a.ph += 9 * dt; a.act(pose, dt, 13); } a.show(dt);
        }
        const h = kid(p, RUNNER[r.leg]), w = h.b.hand(false); K.relay.at(p, w[0], -w[2], w[1] - 0.01, PI - h.dir, -0.5, 0);
      }
      const lead = Math.max(G.r[0].x, G.r[1].x), z = OVAL.pos(0); if (E.tape && lead > 100) K.relay.at(2, z.x, z.y, 0.8, PI / 2); else if (!E.tape && S.t - E.tapeAt < 1) { const q = S.t - E.tapeAt, a = kid(E.first, RUNNER[3]); K.relay.at(2, a.x + 0.22, a.y, 0.72 - q * 0.4, PI / 2, 0, Math.sin(S.t * 17) * 0.2, [0.45 * (1 - q * 0.6), 1, 1]); } else K.relay.hide(2);
    },
  };
  const GT = PR.FRAME - PR.SWING; const pend = (p, G) => { const x = G.g[p].x, a = Math.asin(clamp(x / PR.SWING, -0.9, 0.9)); return [(p ? GX : -GX) + x, GY, PR.FRAME - Math.cos(a) * PR.SWING, -a]; };   // 박 가운데의 자리 [x, y, h, 기운 각도]
  function fallBag(p, x, h, d) { const out = Math.abs(d) > 1 ? 1 : 0; E.falls.push({ x, y: GY - 0.6, h, vx: out ? 0 : clamp(-d * 5, -3, 3) + rnd(-0.6, 0.6), vy: out ? 5 : rnd(-3.4, -1.8), vh: out ? 1.4 : rnd(0.2, 1.4), t: 0, a: rnd(0, 6) }); if (E.falls.length > 17) E.falls.shift(); }

  // ---------- 눈앞의 큰 숟가락 ----------
  const m4 = new THREE.Matrix4(), mB = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3(), row = new Array(12), rows = (m, s = 1) => { const e = m.elements; row[0] = e[0] * s; row[1] = e[4] * s; row[2] = e[8] * s; row[3] = e[12]; row[4] = e[1] * s; row[5] = e[5] * s; row[6] = e[9] * s; row[7] = e[13]; row[8] = e[2] * s; row[9] = e[6] * s; row[10] = e[10] * s; row[11] = e[14]; return row; };
  function bigSpoon(p, G, dt, V, u0) {
    const Q = K.big[p], s = G.s[p], solo = !(V.human && V.human[0] && V.human[1]), show = V.mode === 'play' && (!V.human || V.human[p]) && !(s.done && s.v < 2) && E.win < 0; Q.on(show); if (!show) return; const X = solo ? 0 : p ? 0.72 : -0.72, z = solo ? 0.74 : 0.7, bob = Math.sin(s.ph) * 0.012 * Math.min(1, s.v / 3), T = E.big[p]; for (const i of [0, 1]) T[i] += (u0[i] - T[i]) * (1 - Math.exp(-dt * 24));
    m4.makeTranslation(X, -0.3 + bob, -1.75); m4.multiply(mB.makeRotationX(0.62)); m4.multiply(mB.makeRotationFromEuler(e4.set(-T[1] * 0.52, 0, -T[0] * 0.52, 'XYZ'))); m4.multiply(mB.makeScale(z, z, z));
    const base = m4.clone(); mB.copy(base).multiply(new THREE.Matrix4().makeRotationY(PI)); Q.put(0, rows(mB)); mB.copy(base).multiply(new THREE.Matrix4().makeTranslation(0, 0.1, 0.74)); Q.put(3, rows(mB));
    // 공: 그릇 안에서 구른 만큼 돌기
    let bx = s.b[0], by = s.b[1], gone = 0; if (s.pick > 0) { const q = (G.help[p] ? 1 : SPOON.pick) - s.pick, D = E.drop[p], d = D ? D.dir : [1, 0]; gone = q; if (s.pick < 0.28) { bx = by = 0; gone = -s.pick; } else { bx = d[0] * (1 + q * 2.4); by = d[1] * (1 + q * 2.4); } }
    const r = Math.hypot(bx, by), dx = bx - (Q.bx || 0), dy = by - (Q.by || 0); Q.bx = bx; Q.by = by; if (Math.hypot(dx, dy) < 0.5) { const l = Math.hypot(dx, dy) * 2.2; if (l > 1e-5) { q4.setFromAxisAngle(v4.set(-dy, 0, -dx).normalize(), l); E.roll[p].premultiply(q4).normalize(); } }
    const y = gone > 0 ? 0.13 - gone * gone * 3.2 + gone * 0.5 : gone < 0 ? 0.02 - gone * 2.6 : -0.15 * Math.sqrt(Math.max(0, 1 - r * r * 0.92)) + 0.145; if (gone > 0.75) { Q.hide(1); Q.hide(2); } else { mB.copy(base).multiply(new THREE.Matrix4().compose(v4.set(bx * 0.27, y, -by * 0.32), E.roll[p], v5.set(1, 1, 1))); Q.put(1, rows(mB)); if (gone > 0) Q.hide(2); else { mB.copy(base).multiply(new THREE.Matrix4().makeTranslation(bx * 0.29, y - 0.135 - (gone < 0 ? -gone * 2.6 : 0), -by * 0.34)); Q.put(2, rows(mB)); } }
  }

  // ---------- 카메라 ----------
  const C = { p: [0, -16, 4], t: [0, 2, 1], f: 40, mode: '', since: 0, up: 0, side: 0, slow: -9 }, fine = a => a.every(v => v - v === 0);   // up·side 그림을 위·왼쪽으로 옮겨 그리는 만큼 (화면 크기의 몇 배)
  function aim(mode, p, t, f, dt, o = {}) { if (!fine(p) || !fine(t)) return; const cut = C.mode === '' || (mode !== C.mode && !o.soft) || !fine(C.p) || !fine(C.t); if (mode !== C.mode) { C.mode = mode; C.since = 0; } else C.since += dt; const kp = cut ? 1 : 1 - Math.exp(-(o.kp || 4) * dt), kt = cut ? 1 : 1 - Math.exp(-(o.kt || 6) * dt); for (let i = 0; i < 3; i++) { C.p[i] = cut ? p[i] : lerp(C.p[i], p[i], kp); C.t[i] = cut ? t[i] : lerp(C.t[i], t[i], kt); } C.f = cut ? f : lerp(C.f, f, kp); }
  const share = (V, a, b, far) => { const h = V.human || [true, true]; if (h[0] === h[1]) return (a + b) / 2; const me = h[0] ? a : b, you = h[0] ? b : a; return me + clamp(you - me, -far, far) * 0.42; };   // 혼자면 내 쪽으로 조금 더
  const VIEW = {
    dash(G, V, dt, o) { const a = G.r[0].x - 40, b = G.r[1].x - 40, f = Math.min(38.5, share(V, a, b, 9)), gap = Math.min(16, Math.abs(a - b)); aim('dash', [f - 1.1, -6.9 - gap * 0.5, 3.4 + gap * 0.1], [f + 1.9, 2.2, 0.98], 38, dt, Object.assign({ kp: 7, kt: 9 }, o)); },
    tug(G, V, dt, o) { const big = G.big && G.ph === 'play' ? 1 : 0; aim('tug', [G.d * 0.3, -18.4 + big * 0.5, 2.3], [G.d * 0.42, BASE + 0.4, 1.12], 40, dt, Object.assign({ kp: 3 }, o)); },
    gourd(G, V, dt, o) { aim('gourd', [0, -17.4, 1.75], [0, -6, 2.95], 47, dt, o); },
    rope(G, V, dt, o) { aim('rope', [0, -16.6, 1.8], [0, BASE, 1.12], 40, dt, o); },
    spoon(G, V, dt, o) { const a = G.s[0].x - 23, b = G.s[1].x - 23, h = V.human || [true, true], me = h[0] && h[1] ? Math.min(a, b) : h[0] ? Math.min(a, Math.max(b, a - 3)) : h[1] ? Math.min(b, Math.max(a, b - 3)) : Math.min(a, b); aim('spoon', [me - 5.6, 2, 3.7], [me + 4, 2, h[0] && h[1] ? 0.1 : -0.15], 46, dt, Object.assign({ kp: 6, kt: 8 }, o)); },
    relay(G, V, dt, o) { const s = share(V, G.r[0].x, G.r[1].x, 10), gap = Math.min(18, Math.abs(G.r[0].x - G.r[1].x)), q = OVAL.pos(s + 0.9, 0), ax = clamp(q.x, -OVAL.half, OVAL.half), nx = (q.x - ax) / OVAL.R, ny = (q.y - OVAL.y) / OVAL.R, l = Math.hypot(nx, ny) || 1, far = -3 + gap * 0.42; aim('relay', [ax - nx / l * far, OVAL.y - ny / l * far, 2.2 + gap * 0.1], [q.x, q.y, 1.25], 37 + gap * 0.5, dt, Object.assign({ kp: 6, kt: 8 }, o)); },
  };
  // 종목 소개: 눈의 처음·나중 자리, 보는 곳의 처음·나중, 화각. 설명 카드가 아래를 가리니까 UP만큼 올려 그림
  const UP = 0.213, TOUR = { dash: [[-30, -7, 3], [-32.2, -5, 2], [-38, 2.4, 1], [-39.4, 2, 0.95], 38], tug: [[-9, -20.5, 4.6], [-2, -20.4, 2.4], [0, -10, 0.9], [0, -10, 0.9], 40], gourd: [[9, -29, 3], [2.5, -30, 2], [0, -7, 2.9], [0, -7, 2.9], 49], rope: [[7, -19.5, 3.4], [2, -19.8, 2.2], [0, -9.5, 1], [0, -9.5, 1], 40], spoon: [[-11, -3.5, 2.8], [-12.6, -1.2, 1.9], [-22, 2, 1], [-22.8, 2, 0.95], 36], relay: [[-9, -7, 3.2], [-11.4, -4.2, 2], [-20, 2, 1], [-21.2, 2, 0.95], 38] }, mid3 = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
  function camera(G, V, dt) {
    const m = V.mode, t = S.t, id = S.id, k0 = C.mode === '' ? 1 : 1 - Math.exp(-dt * 4); C.up = lerp(C.up, m === 'intro' ? UP : C.mode === 'won' ? -0.055 : 0, k0); C.side = lerp(C.side, V.panel ? 0.19 : 0, k0);
    if (m === 'select') { aim('select', [Math.sin(t * 0.3) * 0.12, -9.5, 0.52], [0, 0, 0.74], 38, dt); return; }   // 낮은 눈높이: 고른 친구가 카드 위에 발끝까지 서고 뒤 간판은 제목 아래로
    if (m === 'final') { const k = Math.sin((t - E.since) * 0.3) * 0.5; aim('final', [k, 0.2, 1.75], [k * 0.4, 7.4, 2.05], 42, dt); return; }
    if (!G || !VIEW[id]) { const k = t * 0.05; aim('tour', [Math.sin(k) * 14, -30 + Math.cos(k) * 4, 7.5], [Math.sin(k) * 4, 6, 3], 46, dt); return; }
    if (m === 'intro') { const T = TOUR[id], k = ease(clamp((C.mode === 'intro' ? C.since : 0) / 5, 0, 1)), p = mid3(T[0], T[1], k); p[0] += Math.sin(t * 0.5) * 0.25; aim('intro', p, mid3(T[2], T[3], k), T[4], dt, { kp: 12, kt: 12 }); C.slow = t + 1.6; return; }
    if (E.win >= 0 && S.t - E.overAt > (id === 'gourd' ? 1.5 : 0.7)) {   // 이긴 친구에게 다가감
      const w = E.win, a = id === 'relay' ? kid(w, RUNNER[3]) : kid(w, 0), s = Math.sin((t - E.overAt) * 0.5) * 0.4; if (id === 'gourd') { aim('won', [a.x * 0.8 + s, -17, 1.6], [a.x * 0.9, -7, 3], 44, dt, { soft: true, kp: 2, kt: 2.5 }); return; } if (id === 'tug') { aim('won', [a.x * 0.8 + s, -16.4, 1.7], [a.x + (w ? 0.8 : -0.8), BASE, 1], 38, dt, { soft: true, kp: 2, kt: 3 }); return; }
      if (C.mode !== 'won') { const o = id === 'relay' ? kid(1 - w, RUNNER[3]) : kid(1 - w, 0); E.from = o.on && id !== 'rope' && o.y < a.y - 0.5 && o.x > a.x - 0.2 ? -2.7 : id === 'rope' ? 1.4 : 2.4; }   // 진 친구가 앞에 서 있으면 안 가리는 쪽에서
      aim('won', [a.x + E.from + s, a.y - 5, 1.65], [a.x + (E.from < 0 ? -0.2 : 0.3), a.y + 0.6, 1.1], 36, dt, { soft: true, kp: 2.4, kt: 3 }); return;
    }
    VIEW[id](G, V, dt, Object.assign({ soft: C.mode === 'intro' || C.mode === 'won' }, t < C.slow ? { kp: 2.6, kt: 3.2 } : null));   // 소개가 끝나면 천천히 제자리로
  }

  // ---------- 고르기 · 폐회식 ----------
  const PICK = { was: [0, 0], at: [-9, -9] };   // 고른 때는 장면의 시계로 다시 적음 (게임 시계와 따로 감)
  function selectStage(V, dt) { for (const a of all) if (a.i % 4) a.hide(); const two = V.two; for (const p of [0, 1]) { const a = kid(p, 0); if (p && !two) { a.hide(); continue; } const n = V.picks[p], at = V.pickAt ? V.pickAt[p] : 0; if (at !== PICK.was[p]) { PICK.was[p] = at; PICK.at[p] = S.t; } const since = S.t - PICK.at[p]; if (a.id !== n) { a.who(n); a.fresh = true; a.bounce(3); } a.at(two ? (p ? 1.72 : -1.72) : 0, -4.2, PI + (two ? (p ? 0.24 : -0.24) : 0) + (since < 0.5 ? (1 - ease(since / 0.5)) * -TAU : 0), Math.max(0, Math.sin(Math.min(1, since / 0.36) * PI)) * 0.3); a.act(V.ok && V.ok[p] ? POSE.cheer(S.t, p) : M.warm(S.t, p * 2), dt).show(dt); } }
  function finalStage(V, dt) {
    const w = V.win < 0 ? 0 : V.win, x = [-0.02, -1.25, 1.2, 2.2]; K.prize.tint(0, TEAMS[w].color === '#ffffff' ? '#ff6a55' : TEAMS[w].color); K.prize.tint(1, w ? '#ffffff' : '#ffe27a'); K.prize.at(1, 0, 6.3, 0); for (let j = 0; j < 4; j++) { const a = kid(w, j); a.at([0, -1.2, 1.2, -2.0][j] + (j === 3 ? 0 : 0), 6.2 + (j ? 0.16 : -0.12), PI, 0.31); a.act(j ? POSE.cheer(S.t, j * 1.7) : M.lift(S.t), dt).show(dt); const b = kid(1 - w, j); b.at((j < 2 ? -1 : 1) * (3.15 + (j % 2) * 0.85), 6.9 + (j % 2) * 0.5, PI + (j < 2 ? -0.35 : 0.35)); b.act(M.clap(S.t, j * 1.9), dt).show(dt); }
    const c = kid(w, 0), R = c.b.hand(false); K.prize.at(0, R[0], -R[2], R[1] + 0.04, Math.sin(S.t * 1.2) * 0.3, 0, 0, 1.02); K.prize.at(2, -2.15, 6.95, 0.28, 0, 0, 0, 1.1); K.prize.at(3, 1.95, 6.95, 0.28, 0, 0, 0, 1.1); if (S.t > (E.rain || 0)) { E.rain = S.t + 0.22; paper.rain(-5, 5, 3, 9, 5.4, few(9)); } if (S.t > (E.boom || 0)) { E.boom = S.t + rnd(1.1, 2); const s = Math.random() < 0.5 ? -1 : 1; paper.burst(s * 4.4, 7, 0.6, few(46), 8.5, { up: 4.5, wide: 0.45 }); S.field.cheer(w, 1, 2); }
  }

  // ---------- 한 장면 ----------
  function step(dt, G, V) {
    if (!S.ready) return; S.t += dt; G0 = G; if (V.mode !== 'play') for (const q of K.big) q.on(false); if (V.mode === 'select') selectStage(V, dt); else if (V.mode === 'final') finalStage(V, dt); else if (G && K2[S.id]) K2[S.id](G, dt, V); else for (const a of all) a.hide();
    pops.tick(dt); paper.tick(); S.field.tick(dt); camera(G, V, dt); E.shake *= Math.exp(-dt * 7);
  }
  function tag(p) {   // 이름표 자리 (0~1)
    const a = S.id === 'relay' && G0 && G0.r ? kid(p, RUNNER[G0.r[p].leg]) : kid(p, 0); if (!a || !a.on) return null; v4.set(a.x, a.up + 0.24, -a.y).project(S.cam); if (v4.z > 1 || Math.abs(v4.x) > 1.15 || Math.abs(v4.y) > 1.2) return null; return [v4.x * 0.5 + 0.5, 0.5 - v4.y * 0.5];
  }
  function render(W, H) {
    const r = S.renderer, cam = S.cam; if (!r || !S.ready) return; const asp = W / Math.max(1, H), q = E.shake || 0, sx = Math.sin(S.t * 91) * q * 0.09, sy = Math.sin(S.t * 77 + 2) * q * 0.09, wide = Math.max(1, 1.6 / asp); cam.aspect = asp; cam.fov = Math.min(100, 2 * Math.atan(Math.tan(C.f * PI / 360) * wide) * 180 / PI); cam.position.set(C.p[0] + sx, Math.max(0.3, C.p[2] + sy), -C.p[1]); cam.up.set(0, 1, 0); cam.lookAt(C.t[0], C.t[2], -C.t[1]); const dx = asp > 1.3 ? C.side : 0; if (Math.abs(C.up) > 0.001 || dx > 0.001) cam.setViewOffset(W, H, dx * W, C.up * H, W, H); else if (cam.view) cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    r.autoClear = true; r.setRenderTarget(null); r.setScissorTest(false); r.setViewport(0, 0, W, H); r.render(S.scene, cam); S.info.calls = r.info.render.calls; S.info.tris = r.info.render.triangles; if (K.big.some(b => b.mesh.visible)) { const c = S.nearCam; c.aspect = asp; c.fov = 40; c.updateProjectionMatrix(); r.autoClear = false; r.clearDepth(); r.render(S.near, c); r.autoClear = true; S.info.calls += r.info.render.calls; }
  }
  Object.assign(S, { RUNNER, init, cast, stage, board, event, step, render, tag, C, E, M, actors: () => all, props: K, get paper() { return paper; }, get pops() { return pops; } }); FD.scene = S;
})();
