/* ============================================================
 * 하늘섬 골프 — 장면 (골프 치는 몸짓 · 카메라 · 효과). 규칙은 rules.js가 셈하고 여기는 보이는 것만
 *
 *  init(간단히)          하늘과 동물 친구를 세움 (한 번. '간단히'가 바뀌면 성기게 다시)
 *  cast([번호, 번호])    두 사람의 동물 번호
 *  prep(홀) · hole(홀)   다음 섬을 미리 만들어 두기 · 그 섬으로 바꾸기
 *  event(e, R)           규칙이 알려 준 일 하나 → 모래 · 물보라 · 불꽃 · 몸짓
 *  step(dt, R, V)        V { mode 'demo' 메뉴 뒤 · 'select' 친구 고르기 · 'play' 치기 · 'result' 끝,
 *                            phi [골프채가 공 자리에서 돈 각도(라디안: - 뒤 · 0 공 앞 · + 지나침), …] 조이콘이면 손 그대로, twist [손목, …], lefty [1 오른손 | -1 왼손, …],
 *                            guide 겨누는 줄을 보일까, human [사람인가, …], two, picks · pickAt · ok 고르기, win 이긴 쪽 }
 *  tag(p) → 이름표를 붙일 화면 자리 [x, y] (0~1, 안 보이면 null)
 *  render(W, H)
 *  자리: 섬 (x 오른쪽, y 깃발 쪽, h 높이) → three의 (x, h, -y)
 * ============================================================ */
(() => {
  'use strict';
  const GF = window.GF, BB = window.BB, THREE = window.THREE, { U, u, V3, hex, quads } = window.ND.gfx, { POSE, AT, Body, mix, mirror, TEAMS, poseOf: P } = BB, { clamp, lerp, ease, wrap, PUTTER, GREEN, SAND, ROUGH, WATER } = GF, LD = GF.land, PR = GF.props, TAU = Math.PI * 2, PI = Math.PI, rnd = (a, b) => a + Math.random() * (b - a), few = n => Math.max(1, Math.round(n * (S.lite ? 0.45 : 1)));
  const S = { renderer: null, scene: null, cam: null, lite: false, ready: false, t: 0, info: { calls: 0, tris: 0 }, H: null, n: -1, next: null };
  Object.assign(TEAMS[0], { name: '파랑', color: '#2f7dff', trim: '#ffffff', pants: '#24469a' }); Object.assign(TEAMS[1], { name: '빨강', color: '#ff5a6e', trim: '#ffffff', pants: '#8f3350' });
  const INK = [TEAMS[0].color, TEAMS[1].color].map(hex), WHITE = [1, 1, 1], GOLD = [1, 0.85, 0.3], GRASS = [0.42, 0.74, 0.3], SANDC = [0.98, 0.88, 0.62], DROP = [0.7, 0.92, 1], GAY = ['#ff5d6c', '#ffc531', '#3f8cff', '#37c46f', '#b06bf0', '#ffffff'].map(hex);

  // ---------- 골프채마다의 자세: 손 [높이, 앞], 채가 뻗은 쪽 [아래, 앞], 공까지 z ----------
  const way = (len, hy, hz, cy, bend) => { const cz = Math.sqrt(1 - cy * cy), C = [0.715, 0.05], ay = hy - C[0], az = hz - C[1], R = Math.hypot(ay, az); return { s: len / PR.LEN, c: C, a: [ay / R, az / R], R, d: [-cy, cz], z: hz + len * cz, bend }; }, WAY = { wood: way(0.72, 0.5, 0.27, 0.65, 0), iron: way(0.66, 0.5, 0.27, 0.71, 0.02), putter: way(0.62, 0.53, 0.22, 0.81, 0.07) }, kindOf = c => (c === PUTTER ? 'putter' : c < 2 ? 'wood' : 'iron'), FACE = [0, 0, 0], AHEAD = 0.1;
  function golf(phi, k, look = 0, t = 0) {   // 채가 phi만큼 돈 순간의 몸 (오른손잡이. +x가 깃발 쪽)
    const W = WAY[k], putt = k === 'putter', th = putt ? phi : phi < 0 ? Math.max(-2.15, phi * 0.64) : Math.min(2.25, phi * 0.72), b = clamp(-phi / 3.2, 0, 1), f = clamp(phi / 3.3, 0, 1), sT = Math.sin(th), cT = Math.cos(th), sP = Math.sin(phi), cP = Math.cos(phi), up = Math.max(0, Math.abs(th) - 1.1) * 0.17, R = W.R * (1 - 0.1 * Math.min(1, Math.abs(th) / 2)), g = putt ? 0 : ease(f * 1.12);
    const hx = sT * R + f * 0.05 - b * 0.02, hy = W.c[0] + W.a[0] * cT * R + up, hz = W.c[1] + W.a[1] * cT * R, d = [sP, W.d[0] * cP, W.d[1] * cP], hip = putt ? phi * 0.06 : -0.36 * b + 1.2 * g, chest = putt ? phi * 0.34 : -0.74 * b + 0.42 * g, see = Math.max(look, putt ? clamp((phi - 0.35) / 0.4, 0, 1) : ease((f - 0.2) / 0.45)), hw = clamp(see * 1.42 - hip - chest, -1.3, 1.4), breath = Math.sin(t * 2.1) * 0.005;
    FACE[0] = cP; FACE[1] = -W.d[0] * sP; FACE[2] = -W.d[1] * sP;
    return P({ hip: [f * 0.07 - b * 0.045, 0.425 - W.bend * 0.4 + breath + g * 0.02, -0.045], turn: [hip, 0.16 - g * 0.1 + W.bend, -0.05 * g], chest: [chest, 0.19 - g * 0.14 + W.bend * 0.6, 0], head: [hw, lerp(0.42, -0.2, see), see * 0.1], hl: [hx - d[0] * 0.034, hy - d[1] * 0.034, hz - d[2] * 0.034], hr: [hx + d[0] * 0.034, hy + d[1] * 0.034, hz + d[2] * 0.034], fl: [putt ? 0.15 : 0.19, 0.06, 0.03], fr: [(putt ? -0.15 : -0.19) + g * 0.05, 0.06 + g * 0.055, 0.03 + g * 0.05], bat: d, grip: [1], el: [0.55 - 0.3 * Math.max(b, f)], knee: [0.12], tail: [Math.sin(t * 2.6) * 0.3 - chest * 0.4, 0.15], ear: [-0.25 * Math.max(b, f), 0], eye: [1] });
  }

  // ---------- 배우: 몸 하나 + 골프채 ----------
  class Golfer {
    constructor(i) { this.i = i; this.b = new Body(i); this.b.set({ side: i, alt: i, bat: true, glove: false }); this.cur = P(); this.x = this.y = this.h = this.dir = 0; this.fresh = true; this.on = false; this.sq = 0; this.sv = 0; this.hand = 1; this.face = [1, 0, 0]; this.b.mesh.visible = false; this.dark = new THREE.Mesh(BB.kidRough(i), LD.shade({ uB: this.b.uni.uB }, `attribute vec2 aP; uniform vec4 uB[${BB.BONES * 3}];`, 'int i = int(aP.x + 0.5) * 3; vec4 p = vec4(position, 1.0); vec4 w = vec4(dot(uB[i], p), dot(uB[i + 1], p), dot(uB[i + 2], p), 1.0);')); this.dark.frustumCulled = false; this.dark.renderOrder = 1; S.scene.add(this.b.mesh, this.dark); this.club = new PR.Club(S.scene); this.kind = 'wood'; this.phi = 0; }
    who(n) { this.id = n; this.b.change(n); this.dark.geometry = BB.kidRough(n); return this; }
    at(x, y, dir, h) { this.x = x; this.y = y; this.dir = dir; this.h = h; return this; }
    act(target, dt, rate = 14) { mix(this.cur, target, this.fresh ? 1 : 1 - Math.exp(-rate * dt), this.cur); this.fresh = false; return this; }
    bounce(v) { this.sv += v; }
    foot(H, p) {   // 비탈에서 두 발이 땅을 딛게
      for (const k of [AT.fl, AT.fr]) { const s = Math.sin(this.dir), c = Math.cos(this.dir), x = this.x - c * p[k] + s * p[k + 2], y = this.y + s * p[k] + c * p[k + 2]; if (H.edge(x, y) < -0.2) p[k + 1] += clamp(H.h(x, y) - this.h, -0.14, 0.16); } return p;
    }
    // 공 옆에 서서 채를 phi만큼 돌린 모습
    swing(H, q, dir, k, phi, hand, dt, o = {}) {
      const W = WAY[k], D = dir + hand * PI / 2, tx = Math.sin(dir), ty = Math.cos(dir), x = q[0] - Math.sin(D) * W.z - tx * AHEAD, y = q[1] - Math.cos(D) * W.z - ty * AHEAD, hb = H.edge(x, y) < 0 ? H.h(x, y) : q[2]; this.at(x, y, D, lerp(hb, q[2], 0.5)); this.kind = k; this.hand = hand; const p = golf(phi, k, o.look || 0, S.t); this.phi = phi; const tw = (o.twist || 0) * hand, d = [p[AT.bat], p[AT.bat + 1], p[AT.bat + 2]], F = FACE, c = Math.cos(tw), s = Math.sin(tw); this.face = [F[0] * c + (d[1] * F[2] - d[2] * F[1]) * s, F[1] * c + (d[2] * F[0] - d[0] * F[2]) * s, F[2] * c + (d[0] * F[1] - d[1] * F[0]) * s]; if (hand < 0) this.face[0] *= -1; const m = hand < 0 ? mirror(p) : p; this.foot(H, m); this.held = true; return this.act(m, dt, o.rate || 60);
    }
    show(dt = 0, H) {
      this.sv += (-this.sq * 260 - this.sv * 15) * dt; this.sq = clamp(this.sq + this.sv * dt, -0.35, 0.35); const b = this.b, R = b.place(this.x, this.y, this.h, this.dir).root, s = 1 + this.sq, w = 1 / Math.sqrt(s); R[5] = s; R[0] *= w; R[2] *= w; R[8] *= w; R[10] *= w; b.pose(this.cur, S.t); b.mesh.visible = this.dark.visible = this.on = true; if (H) this.dark.material.ground(H, this.x, this.y);
      if (this.held) { const a = b.batAt, d = b.batDir, O = b.world(a), q = b.world([a[0] + d[0], a[1] + d[1], a[2] + d[2]]), f = b.world([a[0] + this.face[0], a[1] + this.face[1], a[2] + this.face[2]]); this.club.kind(this.kind); this.club.set(O, [q[0] - O[0], q[1] - O[1], q[2] - O[2]], [f[0] - O[0], f[1] - O[1], f[2] - O[2]], WAY[this.kind].s, this.hand); if (H) this.club.dark.material.ground(H, this.x, this.y); } else this.club.hide(); this.held = false;
    }
    hide() { this.b.mesh.visible = this.dark.visible = this.on = false; this.club.hide(); this.fresh = true; }
    get up() { return this.h + 1.42 + (this.cur[AT.lift] || 0); }
  }
  // 채를 옆에 짚고 서기 · 어깨에 메기
  const M = {
    lean: (t, k) => P({ hip: [0.02, 0.455 + Math.sin(t * 2 + k) * 0.006, 0], turn: [0.1, 0.02, 0.03], chest: [0.05, 0, 0], hl: [0.24, 0.52, 0.12], hr: [-0.3, 0.62, 0.12], bat: [-0.1, -1, 0.02], head: [Math.sin(t * 0.7 + k) * 0.16, -0.05, 0], fl: [0.13, 0.06, 0.03], fr: [-0.12, 0.06, -0.02], tail: [Math.sin(t * 3 + k) * 0.35, 0.1], el: [0.7] }),
    cheer: (t, k) => { const p = POSE.cheer(t, k); p[AT.bat] = -0.25; p[AT.bat + 1] = 0.95; p[AT.bat + 2] = 0.1; return p; },
    clap: (t, k) => { const g = Math.abs(Math.sin(t * 9 + k)) * 0.13, j = Math.abs(Math.sin(t * 4.5 + k)); return P({ hip: [0, 0.44 + j * 0.02, 0], hl: [0.05 + g, 0.78, 0.3], hr: [-0.05 - g, 0.78, 0.3], head: [Math.sin(t * 2 + k) * 0.12, -0.12, 0], tail: [Math.sin(t * 7 + k) * 0.5, 0.3], eye: [0.5], el: [0.6], lift: [j * 0.04] }); },
    fist: t => { const j = Math.max(0, Math.sin(Math.min(1, t / 0.4) * PI)); return P({ hip: [0.02, 0.43 + j * 0.05, 0], turn: [0.2, 0, 0], chest: [0.3, -0.05, 0.06], hl: [0.25, 0.55, 0.2], hr: [-0.2, 0.86 + j * 0.24, 0.24], head: [-0.2, -0.2, 0], eye: [0.35], ear: [0.12, 0], tail: [Math.sin(t * 12) * 0.6, 0.5], lift: [j * 0.14], el: [0.4] }); },
    oh: t => P({ hip: [0, 0.44, 0], hl: [0.17, 0.98, 0.14], hr: [-0.17, 0.98, 0.14], head: [Math.sin(t * 5) * 0.1, 0.1 + Math.min(1, t) * 0.12, 0], eye: [1.3], ear: [0.45, 0.2], tail: [0, -0.4], el: [-0.1] }),
    wave: (t, k) => P({ hip: [0, 0.455 + Math.abs(Math.sin(t * 3 + k)) * 0.012, 0], hr: [-0.33 + Math.sin(t * 7 + k) * 0.06, 1.02, 0.06], hl: [0.26, 0.5, 0.1], head: [Math.sin(t * 1.3 + k) * 0.12, -0.08, Math.sin(t * 2.4 + k) * 0.07], tail: [Math.sin(t * 6 + k) * 0.5, 0.3], el: [-0.05], fl: [0.12, 0.06, 0.02], fr: [-0.12, 0.06, 0] }),
  };
  let men = [], pin = null, balls = null, trail = null, guide = null, grid = null, bits = null, sky = null, paper = null, loon = null;
  const lookAt = (a, p, x, y, h, k = 1) => { const q = wrap(Math.atan2(x - a.x, y - a.y) - a.dir), d = Math.hypot(x - a.x, y - a.y); p[AT.head] += (clamp(-q, -1.1, 1.1) - p[AT.head]) * k; p[AT.head + 1] += (clamp(-Math.atan2(h - a.h - 1.1, Math.max(0.6, d)) * 0.9, -0.85, 0.5) - p[AT.head + 1]) * k; return p; };

  // ---------- 색종이 (땅에 닿으면 눕고 사라짐) ----------
  class Paper {
    constructor(root, max) {
      const g = quads(max, { aP: null, aD: null, aC: null }); this.max = max; this.i = 0; this.A = ['aP', 'aD', 'aC'].map(k => g.attributes[k].setUsage(THREE.DynamicDrawUsage)); this.floor = u(0); this.clear();
      this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uFloor: this.floor }, vertexShader: `attribute vec4 aP, aD, aC; uniform float uTime, uFloor; varying vec3 vC;
void main() { float t = uTime - aP.w; if (t < 0.0 || t > 6.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; } float q = aC.a, e = (1.0 - exp(-2.1 * t)) / 2.1; vec3 p = aP.xyz + aD.xyz * e; p.y -= (1.15 + fract(q * 3.7) * 0.5) * (t - e); p.xz += vec2(sin(t * 2.3 + q), cos(t * 1.9 + q * 1.7)) * 0.17 * min(1.0, t); float y0 = uFloor + fract(q) * 0.02, a = t * (4.0 + 4.0 * fract(q * 7.1)) + q; if (p.y < y0) { p.y = y0; a = 0.0; }
  vec3 s = vec3(cos(q), 0.0, sin(q)), v = vec3(-sin(q), 0.0, cos(q)) * cos(a) + vec3(0.0, 1.0, 0.0) * sin(a); p += (s * position.x + v * position.y * 0.62) * aD.w * (1.0 - smoothstep(5.0, 6.0, t)); vC = aC.rgb * (0.82 + 0.24 * abs(cos(a - 0.6))); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`, fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }' })); this.mesh.frustumCulled = false; root.add(this.mesh);
    }
    put(x, y, h, vx, vy, vh, size, c) { const o = this.i * 16, [Q, D, C] = this.A, q = Math.random() * 40; for (let k = o; k < o + 16; k += 4) { Q.array[k] = x; Q.array[k + 1] = h; Q.array[k + 2] = -y; Q.array[k + 3] = U.uTime.value; D.array[k] = vx; D.array[k + 1] = vh; D.array[k + 2] = -vy; D.array[k + 3] = size; C.array[k] = c[0]; C.array[k + 1] = c[1]; C.array[k + 2] = c[2]; C.array[k + 3] = q; } this.i = (this.i + 1) % this.max; this.dirty = true; }
    burst(x, y, h, n, sp, up = 0) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, z = rnd(-0.1, 1), s = Math.sqrt(1 - z * z), v = sp * rnd(0.35, 1); this.put(x, y, h, Math.cos(a) * s * v, Math.sin(a) * s * v, z * v + up, rnd(0.05, 0.09), GAY[Math.floor(Math.random() * GAY.length)]); } }
    rain(x, y, r, h, n) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * r; this.put(x + Math.cos(a) * d, y + Math.sin(a) * d, h + rnd(0, 1.5), rnd(-0.4, 0.4), rnd(-0.4, 0.4), 0, rnd(0.05, 0.09), GAY[Math.floor(Math.random() * GAY.length)]); } }
    clear() { const Q = this.A[0].array; for (let i = 3; i < Q.length; i += 4) Q[i] = -999; this.dirty = true; }
    tick() { if (this.dirty) { this.dirty = false; for (const a of this.A) a.needsUpdate = true; } }
  }
  // ---------- 잃은 공을 데려오는 풍선 ----------
  function balloon(root) { const M2 = new BB.shape.Mold(), { ball, cone, can } = BB.shape; M2.add(ball(20, 14), 0, [0, 1.05, 0], [0.36, 0.43, 0.36], '#ff5a7d', 0, null, 1); M2.add(ball(8, 6), 0, [-0.13, 1.23, 0.26], [0.07, 0.1, 0.04], '#ffffff', 0, null, 1); M2.add(cone(0.07, 0.09, 10), 0, [0, 0.62, 0], 1, '#e2406a'); M2.add(can(0.006, 0.006, 0.55, 5), 0, [0, 0.33, 0], 1, '#ffffff'); const m = LD.add(root, M2.geo(), PR.solidMat({ fog: 0.2 })); m.visible = false; return m; }

  // ---------- 세우기 ----------
  function init(lite) {
    lite = !!lite; if (S.ready && S.lite === lite) return; const again = S.ready; S.lite = lite; if (!U.uNoise.value) U.uNoise.value = window.ND.gfx.noiseTex(lite ? 128 : 256); if (!again) { S.scene = new THREE.Scene(); S.cam = new THREE.PerspectiveCamera(42, 16 / 9, 0.12, 2200); BB.wear = 'gym'; LD.light('dawn'); }
    BB.kidDetail(lite ? 0.62 : 1); if (S.heaven) S.heaven.drop(); S.heaven = new LD.Heaven(lite); S.scene.add(S.heaven.root); if (!again) { men = [new Golfer(0), new Golfer(1)]; pin = new PR.Pin(S.scene); balls = new PR.Balls(S.scene, [TEAMS[0].color, TEAMS[1].color]); trail = new PR.Trail(S.scene, lite ? 60 : 110); guide = new PR.Guide(S.scene); grid = new PR.Grid(S.scene); bits = new PR.Bits(S.scene, lite); paper = new Paper(S.scene, lite ? 200 : 600); loon = balloon(S.scene); sky = new PR.Sky(S.scene, lite); guide.hide(); grid.hide(); } else for (const a of men) a.b.mesh.geometry = BB.kid(a.b.n);
    S.ready = true; if (S.next) { S.next.isle.drop(); S.next = null; } if (S.isle) { S.isle.drop(); S.isle = null; const n = S.n; S.n = -1; hole(n); }
  }
  function cast(ids) { men.forEach((a, i) => { if (ids[i] === undefined || ids[i] < 0) return; a.who(ids[i]); a.fresh = true; }); }
  function prep(n) { if (!S.ready || n === S.n || (S.next && S.next.n === n)) return; if (S.next) S.next.isle.drop(); const H = GF.hole(n), was = LD.L.name; LD.light(H.sky); S.next = { n, isle: new LD.Isle(H, S.lite) }; if (was) LD.light(was); }
  function hole(n) {
    if (!S.ready || n === S.n) return; const H = S.H = GF.hole(n); LD.light(H.sky); S.heaven.isles(H, n); if (S.isle) S.isle.drop(); if (S.next && S.next.n === n) { S.isle = S.next.isle; S.next = null; } else S.isle = new LD.Isle(H, S.lite); S.scene.add(S.isle.root); S.n = n; pin.plant(H); sky.set(H, n); paper.floor.value = H.h(H.pin[0], H.pin[1]) + 0.04; bits.clear(); paper.clear(); trail.clear(); guide.hide(); grid.hide(); E.loon = null; E.mood = [null, null]; E.mark = ''; C.mode = '';
  }
  const map = () => (S.isle ? S.isle.map : null);

  // ---------- 효과 ----------
  const E = { mood: [null, null], loon: null, shake: 0, since: 0, party: -9, wait: null, mark: '' };
  const puff = (x, y, h, n, c, sp = 1, size = 0.16, o = {}) => { for (let i = 0; i < few(n); i++) { const a = Math.random() * TAU, v = sp * rnd(0.3, 1); bits.add(false, x + Math.cos(a) * 0.08, y + Math.sin(a) * 0.08, h + rnd(0.02, 0.12), Object.assign({ vx: Math.cos(a) * v, vy: Math.sin(a) * v, vh: rnd(0.3, 1) * sp, size: size * rnd(0.6, 1.2), grow: 0.8, ttl: rnd(0.35, 0.7), c, a: 0.75, drag: 2.6 }, o)); } };
  const chips = (x, y, h, n, c, sp, dir, o = {}) => { for (let i = 0; i < few(n); i++) { const a = dir === undefined ? Math.random() * TAU : dir + rnd(-0.7, 0.7), v = sp * rnd(0.3, 1), k = rnd(0.75, 1.15); bits.add(false, x, y, h + 0.04, Object.assign({ vx: Math.sin(a) * v, vy: Math.cos(a) * v, vh: rnd(0.5, 1.3) * sp, g: 9, size: rnd(0.03, 0.075), ttl: rnd(0.5, 0.95), c: c.map(q => Math.min(1, q * k)) }, o)); } };
  const spark = (x, y, h, n, sp, c, o = {}) => { for (let i = 0; i < few(n); i++) { const a = Math.random() * TAU, z = rnd(-0.3, 1), s = Math.sqrt(1 - z * z), v = sp * rnd(0.4, 1), k = Array.isArray(c[0]) ? c[Math.floor(Math.random() * c.length)] : c; bits.add(true, x, y, h, Object.assign({ vx: Math.cos(a) * s * v, vy: Math.sin(a) * s * v, vh: z * v, g: 3, drag: 1.2, size: rnd(0.07, 0.16), ttl: rnd(0.5, 1), c: k, a: 0.9 }, o)); } };
  function rocket(x, y, h) { const c = GAY[Math.floor(Math.random() * 5)]; spark(x, y, h, 46, 7.5, [c, c, WHITE], { ttl: rnd(0.9, 1.4), size: 0.3, g: 2.2, drag: 1.5 }); }
  const mood = (p, k, sec = 3) => { E.mood[p] = { k, at: S.t, to: S.t + sec }; if (men[p]) men[p].bounce(k === 'sad' || k === 'oh' ? -2 : 3); };
  function event(e, R) {
    if (!S.ready || (!S.H && e.k !== 'open')) return; const H = S.H, k = e.k, x = e.x, y = e.y, h = e.h, near = x !== undefined && Math.hypot(C.p[0] - x, C.p[1] - y) < 70;
    if (k === 'open') { hole(e.hole); E.wait = null; E.party = -9; E.booms = 0; } else if (k === 'turn') { E.mood[e.p] = null; E.mark = ''; E.wait = null; E.party = -9; trail.clear(INK[e.p]); men[e.p].fresh = true; men[e.p].bounce(4); E.fade = 0; }
    else if (k === 'hit') {
      const b = R.ball, X = b.x, Y = b.y, Z = H.h(X, Y); guide.hide(); trail.clear(INK[e.p]); E.fade = 0; E.good = Math.abs(e.err) < 0.12 && !e.putt && e.raw > 0.55; if (!e.putt) { E.shake = clamp(e.pow, 0.2, 1) * 0.7; bits.add(false, X, Y, Z + 0.1, { size: 0.24, grow: 3.4, ttl: 0.2, c: WHITE, a: 0.8 }); spark(X, Y, Z + 0.1, E.good ? 16 : 7, 2.4 + e.pow * 2, E.good ? GOLD : WHITE, { ttl: 0.35, size: 0.1, g: 0 }); if (e.lie === SAND) { chips(X, Y, Z, 46, SANDC, 4.2, R.dir); puff(X, Y, Z, 12, SANDC, 1.8, 0.4); } else if (e.lie !== undefined) { chips(X, Y, Z, e.lie === ROUGH ? 26 : 12, GRASS, 2.8, R.dir); if (e.lie === ROUGH) puff(X, Y, Z, 5, [0.7, 0.86, 0.5], 1, 0.22); } }
    } else if (k === 'bounce') { if (near) { const v = clamp(e.c / 12, 0.2, 1); puff(x, y, H.h(x, y), 7 * v + 2, e.a === GREEN ? [0.86, 0.98, 0.76] : [0.78, 0.92, 0.62], 1.4 * v + 0.4, 0.2 + v * 0.2); if (v > 0.4) chips(x, y, H.h(x, y), 9 * v, GRASS, 2.4 * v + 0.6); } }
    else if (k === 'sand') { if (near) { chips(x, y, H.h(x, y), 34, SANDC, 3.2); puff(x, y, H.h(x, y), 10, SANDC, 1.6, 0.42); } } else if (k === 'splash') { chips(x, y, H.pool, 60, DROP, 5, undefined, { size: 0.09, g: 10 }); puff(x, y, H.pool, 10, WHITE, 1.4, 0.5); for (let i = 0; i < 3; i++) bits.add(false, x, y, H.pool + 0.05, { size: 0.5 + i * 0.4, grow: 2, ttl: 0.6 + i * 0.2, c: WHITE, a: 0.35 }); }
    else if (k === 'leaf') { const c = { pine: [0.3, 0.62, 0.4], bloom: [1, 0.68, 0.82], maple: [1, 0.52, 0.24] }[e.a.kind] || [0.5, 0.8, 0.35]; chips(x, y, h, 30, c, 2.6, undefined, { size: 0.1, g: 2.4, ttl: 1.3, drag: 1.4 }); } else if (k === 'trunk') { puff(x, y, h, 8, [0.8, 0.66, 0.5], 1.4, 0.26); E.shake = 0.3; } else if (k === 'gem') spark(x, y, h, 30, 3.4, [[0.6, 0.8, 1], [0.9, 0.7, 1], WHITE], { ttl: 0.9 }); else if (k === 'rock') { puff(x, y, h, 14, [0.78, 0.72, 0.86], 2, 0.5); chips(x, y, h, 24, [0.62, 0.55, 0.7], 4, undefined, { size: 0.12 }); E.shake = 0.4; } else if (k === 'wall') { puff(x, y, h, 9, [0.74, 0.68, 0.8], 1.6, 0.45); chips(x, y, h, 16, [0.6, 0.53, 0.68], 3, undefined, { size: 0.1 }); }
    else if (k === 'ring') { const Q = H.ring, c = Math.cos(Q.dir), s = Math.sin(Q.dir), n = few(64); spark(x, y, h, 18, 6, [GOLD, WHITE], { ttl: 1 }); for (let i = 0; i < n; i++) { const a = i / n * TAU, l = Math.cos(a) * (Q.R - 1.5), z = Math.sin(a) * (Q.R - 1.5); bits.add(true, Q.x + c * l, Q.y + s * l, Q.h + z, { vx: c * Math.cos(a) * 3, vy: s * Math.cos(a) * 3, vh: Math.sin(a) * 3, g: 1, drag: 1.4, size: rnd(0.1, 0.2), ttl: rnd(0.9, 1.7), c: i % 3 ? GOLD : WHITE, a: 0.7 }); } }   // 고리를 따라 한 바퀴 반짝
    else if (k === 'pin') { spark(x, y, h, 22, 3, GOLD, { ttl: 0.6 }); E.pin = S.t; } else if (k === 'lip') spark(x, y, H.h(x, y) + 0.05, 10, 1.4, WHITE, { ttl: 0.4, size: 0.08 }); else if (k === 'fall') { for (let i = 0; i < few(16); i++) bits.add(false, x + rnd(-1.5, 1.5), y + rnd(-1.5, 1.5), LD.SEA + rnd(0, 2), { vh: rnd(1, 4), vx: rnd(-2, 2), vy: rnd(-2, 2), size: rnd(1.4, 3), grow: 0.8, ttl: rnd(0.8, 1.4), c: LD.L.c1, a: 0.7, drag: 1.6 }); }
    else if (k === 'in') { const z = H.h(x, y); spark(x, y, z + 0.1, 40, 4.6, [GOLD, WHITE, INK[R.who]], { ttl: 1, g: 5 }); paper.burst(x, y, z + 0.2, few(130), 5.4, 3.4); E.party = S.t + 0.75; mood(R.who, 'cheer', 6); if (R.p.length > 1) mood(1 - R.who, 'clap', 5); E.boom = S.t + 0.9; E.booms = 5; }
    else if (k === 'ok') { mood(e.p, 'fist', 2.4); if (R.p.length > 1) mood(1 - e.p, 'clap', 2.4); spark(R.ball.x, R.ball.y, H.h(R.ball.x, R.ball.y) + 0.2, 14, 2, GOLD); }
    else if (k === 'rest') { const q = e; if (!q.ok && !q.pick) { const g = R.ball.putt ? 0 : q.lie === GREEN && q.d < 7 ? 'fist' : q.lie === SAND ? 'oh' : 0; if (g) mood(q.p, g, 2.2); } } else if (k === 'drop') { mood(e.p, 'oh', 2.4); E.loon = { x: e.x, y: e.y, p: e.p, at: S.t + 1 }; } else if (k === 'pick') mood(e.p, 'sad', 2.6); else if (k === 'card') { E.since = S.t; }
    else if (k === 'over') { E.since = S.t; E.boom = S.t + 0.5; E.booms = 99; }
  }

  // ---------- 치는 장면 ----------
  const spotOf = q => [q.x, q.y, S.H.h(q.x, q.y)], big = d => clamp(d * 0.0118, 0.072, 1.3), eye = (x, y, h) => Math.hypot(C.p[0] - x, C.p[1] - y, C.p[2] - h);
  function place(R, q) {   // 기다리는 친구가 설 자리: 땅 위 · 나무와 물이 없는 곳
    const H = S.H, A = R.dir, s = Math.sin(A), c = Math.cos(A), hd = E.hand || 1, list = R.clubNo === PUTTER ? [[1.7, 1.5], [1.9, 0.6], [-2, 2.2], [2.4, -0.4]] : [[2.5, 1.6], [2.7, 0.6], [2.4, 3], [-3, 2.4], [3.4, -0.6]]; for (const [r, f] of list) { const x = q.x + c * r * hd + s * f, y = q.y - s * r * hd + c * f; if (H.edge(x, y) < -1 && H.pond(x, y) > 0.8 && Math.hypot(x - H.pin[0], y - H.pin[1]) > 0.8 && !H.trees.some(t => Math.hypot(t.x - x, t.y - y) < 1.4)) return [x, y, Math.atan2(q.x - x, q.y - y)]; } return null;
  }
  function moody(a, m, p) { const s = S.t - m.at; return m.k === 'cheer' ? M.cheer(S.t, p) : m.k === 'clap' ? M.clap(S.t, p) : m.k === 'fist' ? M.fist(s) : m.k === 'oh' ? M.oh(s) : POSE.sad(S.t); }
  function play(R, V, dt) {
    const H = S.H, ph = R.ph, w = R.who, q = w === undefined ? null : R.p[w], b = R.ball, flying = ph === 'fly' || ph === 'rest', from = flying && b ? { x: b.sx, y: b.sy } : q;
    if (ph === 'intro' || ph === 'card' || ph === 'over' || !q) { stood(R, V, dt); return; }
    const kind = kindOf(R.clubNo), me = men[w], hand = V.lefty[w] || 1, party = ph === 'rest' && S.t > E.party && E.party > 0 && R.res && R.res.k === 'in'; E.hand = hand;
    // 치는 친구
    if (party) { const A = R.dir, X = H.pin[0] - Math.cos(A) * 1, Y = H.pin[1] + Math.sin(A) * 1, z = H.h(X, Y); if (E.stage !== 'party') { E.stage = 'party'; me.fresh = true; me.bounce(4); } me.at(X, Y, A + PI, z).act(M.cheer(S.t, w), dt).show(dt, H); } else {
      E.stage = ph; const m = E.mood[w], at = [from.x, from.y, H.h(from.x, from.y)]; if (ph === 'rest' && m && S.t < m.to && R.t > 0.25) { me.act(me.foot(H, moody(me, m, w)), dt, 10).show(dt, H); } else { const idle = ph === 'aim' && Math.abs(V.phi[w]) < 0.02, look = idle ? ease(clamp(Math.sin(S.t * 0.9) * 3 - 1.9, 0, 1)) : 0; me.swing(H, at, R.dir, kind, V.phi[w] + (idle ? Math.sin(S.t * 1.9) * 0.035 : 0), hand, dt, { look, twist: V.twist ? V.twist[w] : 0, rate: flying && V.phi[w] > 0 ? 40 : 70 }); if (flying && b) lookAt(me, me.cur, b.x, b.y, b.h, clamp((V.phi[w] - 1) / 1.4, 0, 1)); me.show(dt, H); } }
    // 기다리는 친구
    if (R.p.length > 1) { const o = men[1 - w]; if (!E.wait) { E.wait = [party ? null : place(R, from)]; o.fresh = true; o.bounce(3); } const s = E.wait[0]; if (!s && !party) o.hide(); else { if (party) { const A = R.dir, X = H.pin[0] + Math.cos(A) * 1.15, Y = H.pin[1] - Math.sin(A) * 1.15; o.at(X, Y, A + PI, H.h(X, Y)); } else o.at(s[0], s[1], s[2], H.h(s[0], s[1])); const m = E.mood[1 - w], p = m && S.t < m.to ? moody(o, m, 1 - w) : M.lean(S.t, 2); if (flying && b && !party) lookAt(o, p, b.x, b.y, b.h, 0.9); o.held = !(m && S.t < m.to); o.kind = 'iron'; o.hand = 1; o.face = [0, 0, 1]; o.act(o.foot(H, p), dt, 10).show(dt, H); } } else men[1 - w].hide();
    // 공
    for (const s of R.p) { const own = s.i === w; if (own && flying && b) { const d = eye(b.x, b.y, b.h), r = big(d); if (b.st === 'in' || b.st === 'void' || b.st === 'water') balls.hide(s.i); else balls.put(s.i, b.x, b.y, b.h, r, H, (b.roll = (b.roll || 0) + Math.hypot(b.vx, b.vy) * dt / 0.07 * 0.5), Math.atan2(b.vx, b.vy) || 0); if (ph === 'fly' && !b.putt) trail.add(b.x, b.y, b.h + r); if (ph === 'fly' && b.putt) trail.add(b.x, b.y, b.h + r * 0.7); } else if (s.done || (!own && !s.n) || (R.kind === 'pair' && !own && !(R.half !== undefined && R.keep && R.keep.who === s.i))) balls.hide(s.i); else { const z = H.h(s.x, s.y); balls.put(s.i, s.x, s.y, z, big(eye(s.x, s.y, z)), H, 0, 0); } }
    if (R.kind === 'pair' && R.half !== undefined && R.keep) { const K = R.keep, z = H.h(K.x, K.y); if (!K.done) balls.put(K.who, K.x, K.y, z, big(eye(K.x, K.y, z)), H, 0, 0); }
    if (ph !== 'fly') E.fade += dt; trail.fade(1 - ease(E.fade / 1.6));
    // 겨누는 줄 · 경사 그물
    if (ph === 'aim' && V.guide) { const putt = R.clubNo === PUTTER, key = `${w} ${R.dir.toFixed(4)} ${R.clubNo} ${q.x.toFixed(2)} ${q.y.toFixed(2)}`; if (key !== E.mark) { E.mark = key; const d = putt ? Math.min(R.dist(q), 14) : 0, g = putt ? [q.x + Math.sin(R.dir) * d, q.y + Math.cos(R.dir) * d] : R.goal; guide.show(H, [q.x, q.y], g, putt && R.line && Math.abs(wrap(R.line.dir - R.dir)) < 1e-4 ? R.line.path : null, putt, INK[w]); } if (putt && !grid.on) grid.show(H, [q.x, q.y], H.pin); } else { if (guide.on) guide.hide(); if (E.mark) E.mark = ''; } if (grid.on && (R.clubNo !== PUTTER || ph === 'rest' && R.t > 0.6 || !(V.guide || ph !== 'aim'))) grid.hide(); if (grid.on) grid.l.uA.value = ph === 'aim' ? 1 : 0.45;
    // 풍선이 공을 데려옴
    if (E.loon) { const o = E.loon, k = (S.t - o.at) / 1.4; if (ph !== 'rest') { E.loon = null; loon.visible = false; } else if (k > -0.2) { const g = H.h(o.x, o.y), z = g + 7 * Math.pow(1 - clamp(k, 0, 1), 2) + (k > 1 ? (k - 1) * (k - 1) * 9 : 0), x = o.x + Math.sin(S.t * 2) * 0.25 * clamp(1 - k, 0, 1); loon.visible = k < 1.8; loon.position.set(x, z + 0.05, -o.y); loon.rotation.set(0, S.t * 0.6, Math.sin(S.t * 2.2) * 0.07); loon.updateMatrix(); balls.put(o.p, x, o.y, k > 1 ? g : z, big(eye(x, o.y, z)), H, 0, 0); } } else loon.visible = false;
  }
  function stood(R, V, dt) {   // 홀 소개 · 점수표 · 끝: 깃발 옆에 나란히
    const H = S.H, two = R.p.length > 1, show = R.ph !== 'intro'; balls.hide(0); balls.hide(1); guide.hide(); grid.hide(); trail.fade(0); loon.visible = false; E.loon = null; if (!show) { for (const a of men) a.hide(); return; } const A = E.cardDir === undefined ? 0 : E.cardDir, s = Math.sin(A), c = Math.cos(A), w = V.win;
    men.forEach((a, i) => { if (i && !two) { a.hide(); return; } const r = two ? (i ? 1.05 : -1.05) : -0.95, X = H.pin[0] + c * r - s * 0.5, Y = H.pin[1] - s * r - c * 0.5, good = R.ph === 'over' ? (w < 0 || w === i || R.kind === 'pair') : E.best === undefined || E.best === i || E.best < 0; if (E.stage !== 'card') { a.fresh = true; a.bounce(4); } a.at(X, Y, A + PI, H.h(X, Y)); a.act(good ? (R.ph === 'over' || S.t - E.since < 3 ? M.cheer(S.t, i * 1.3) : M.wave(S.t, i)) : M.clap(S.t, i), dt).show(dt, H); }); E.stage = 'card';
  }
  // ---------- 친구 고르기: 첫 섬의 티에서 이쪽을 봄 ----------
  const PICK = { was: [0, 0], at: [-9, -9] };
  function select(V, dt) {
    const H = S.H; balls.hide(0); balls.hide(1); guide.hide(); grid.hide(); trail.fade(0); loon.visible = false; E.stage = 'select';
    men.forEach((a, p) => { if (p && !V.two) { a.hide(); return; } const n = V.picks[p], at = V.pickAt ? V.pickAt[p] : 0; if (at !== PICK.was[p]) { PICK.was[p] = at; PICK.at[p] = S.t; } const since = S.t - PICK.at[p]; if (a.id !== n) { a.who(n); a.fresh = true; a.bounce(3); } const X = V.two ? (p ? 1.5 : -1.5) : 0, Y = 1.4; a.at(X, Y, PI + (V.two ? (p ? 0.2 : -0.2) : 0) + (since < 0.5 ? (1 - ease(since / 0.5)) * -TAU : 0), H.h(X, Y) + Math.max(0, Math.sin(Math.min(1, since / 0.36) * PI)) * 0.3); const ok = V.ok && V.ok[p]; a.held = !ok; a.kind = 'iron'; a.hand = 1; a.face = [0, 0, 1]; a.act(ok ? M.cheer(S.t, p) : M.lean(S.t, p * 2), dt).show(dt, H); });
  }

  // ---------- 카메라 ----------
  const C = { p: [0, -8, 4], t: [0, 2, 1], f: 42, mode: '', since: 0, side: 0, up: 0, dir: 0 }, fine = a => a.every(v => v - v === 0);
  function aim(mode, p, t, f, dt, o = {}) { if (!fine(p) || !fine(t)) return; const cut = C.mode === '' || (mode !== C.mode && !o.soft) || !fine(C.p) || !fine(C.t); if (mode !== C.mode) { C.mode = mode; C.since = 0; } else C.since += dt; const kp = cut ? 1 : 1 - Math.exp(-(o.kp || 4) * dt), kt = cut ? 1 : 1 - Math.exp(-(o.kt || 6) * dt); for (let i = 0; i < 3; i++) { C.p[i] = cut ? p[i] : lerp(C.p[i], p[i], kp); C.t[i] = cut ? t[i] : lerp(C.t[i], t[i], kt); } C.f = cut ? f : lerp(C.f, f, kp); if (cut) C.cut = S.t; }
  const over = (x, y, h, m = 1.1) => { const H = S.H; return H.edge(x, y) < 0 ? Math.max(h, H.h(x, y) + m) : h; };   // 땅속으로 안 들어가게
  function behind(q, dir, putt, D) {   // 공 뒤에서 겨누는 자리 → [눈, 보는 곳, 화각]
    const H = S.H, z = H.h(q.x, q.y), s = Math.sin(dir), c = Math.cos(dir), hd = E.hand || 1; if (putt) { const b = 3.5 + Math.min(4, D * 0.09), up = 1.62 + Math.min(1.6, D * 0.055), r = 0.3 * hd, f = clamp(D * 0.62, 1.2, 7), X = q.x - s * b + c * r, Y = q.y - c * b - s * r, tx = q.x + s * f, ty = q.y + c * f; return [[X, Y, over(X, Y, z + up, 0.9)], [tx, ty, lerp(z, H.edge(tx, ty) < 0 ? H.h(tx, ty) : z, 0.6) + 0.05], 44]; }
    const b = 5.5, r = 0.62 * hd, X = q.x - s * b + c * r, Y = q.y - c * b - s * r, tx = q.x + s * 11, ty = q.y + c * 11, g = H.edge(tx, ty) < 0 ? H.h(tx, ty) : z; return [[X, Y, over(X, Y, z + 2.2, 1.3)], [tx, ty, lerp(z, g, 0.5) + 0.05], 43];
  }
  function camera(R, V, dt) {
    const m = V.mode, H = S.H, t = S.t, k0 = C.mode === '' ? 1 : 1 - Math.exp(-dt * 4); C.up = lerp(C.up, V.up || 0, k0); C.side = lerp(C.side, V.panel || 0, k0); if (!H) return;
    if (m === 'select') { const z = H.h(0, 1.4); aim('select', [Math.sin(t * 0.3) * 0.14, -6.3, z + 0.74], [0, 1.4, z + 0.8], 38, dt); return; }
    if (!R) { const L = H.pin[1], k = t * 0.06; aim('tour', [Math.sin(k) * 46 + H.pin[0], L * 0.4 - Math.cos(k) * L * 0.62, 26], [H.pin[0] * 0.6, L * 0.55, 0], 46, dt); return; }
    const ph = R.ph, b = R.ball, pinZ = H.h(H.pin[0], H.pin[1]);
    if (ph === 'intro') {   // 깃발에서 시작해 치는 자리까지 물러나며 홀을 보여 줌
      const [x, y] = R.start, T = R.kind === 'near' ? H.pin : GF.aimAt(H, x, y, x || y ? H.on(x, y) : GF.TEE), dir = Math.atan2(T[0] - x, T[1] - y), D = Math.hypot(H.pin[0] - x, H.pin[1] - y), a0 = Math.atan2(H.pin[0] - x, H.pin[1] - y), k = ease(clamp((R.t - 0.7) / 3.3, 0, 1)), e = behind({ x, y }, dir, false, D), p0 = [H.pin[0] - Math.sin(a0 + 0.4) * 13, H.pin[1] - Math.cos(a0 + 0.4) * 13, pinZ + 5.2], hop = Math.sin(k * PI) * (10 + D * 0.13), p = [0, 1, 2].map(i => lerp(p0[i], e[0][i], k) + (i === 2 ? hop : 0)), q = Math.pow(k, 1.6), tt = [0, 1, 2].map(i => lerp([H.pin[0], H.pin[1], pinZ + 0.9][i], e[1][i], q)); p[2] = over(p[0], p[1], p[2], 1.2); aim('intro', p, tt, 43, dt, { kp: 14, kt: 14 }); return;
    }
    if (ph === 'card' || ph === 'over') { if (E.cardAt !== R.i || E.cardDir === undefined) { E.cardAt = R.i; const [x, y] = R.start; E.cardDir = Math.atan2(H.pin[0] - x, H.pin[1] - y); } const A = E.cardDir + Math.sin((t - E.since) * 0.28) * 0.16, d = 6.2 * Math.max(1, 0.86 / Math.max(0.3, (1 - 2 * (V.panel || 0)) * (S.wide || 1.78)));   // 결과 판 옆에 남는 자리가 좁은 창에서는 물러나 둘 다 보이게
       aim('card', [H.pin[0] - Math.sin(A) * d, H.pin[1] - Math.cos(A) * d, pinZ + 1.5], [H.pin[0], H.pin[1], pinZ + 0.86], 38, dt, { kp: 5 }); return; }
    const q = R.cur, D = R.dist(q), putt = R.clubNo === PUTTER, s = Math.sin(R.dir), c = Math.cos(R.dir);
    if (ph === 'aim') { const [p, tt, f] = behind(q, R.dir, putt, D), near = Math.hypot(C.p[0] - p[0], C.p[1] - p[1]) < (R.who === C.who ? 26 : 9); C.who = R.who; aim('aim' + R.who + ' ' + R.i, p, tt, f, dt, { soft: near && C.mode !== 'card' && C.mode !== 'party', kp: C.since < 0.9 ? 4.2 : 9, kt: C.since < 0.9 ? 4.6 : 9 }); C.dir = R.dir; C.from = p.slice(); return; }
    if (!b) return;
    if (ph === 'rest' && E.party > 0 && t > E.party && R.res.k === 'in') { const A = R.dir + Math.sin((t - E.party) * 0.5) * 0.14, d = 5.2; aim('party', [H.pin[0] - Math.sin(A) * d, H.pin[1] - Math.cos(A) * d, pinZ + 1.45], [H.pin[0], H.pin[1], pinZ + 0.9], 40, dt, { kp: 4 }); return; }
    if (ph === 'rest' && E.loon && t > E.loon.at - 0.15) { const o = E.loon, z = H.h(o.x, o.y), A = Math.atan2(H.pin[0] - o.x, H.pin[1] - o.y); aim('loon', [o.x - Math.sin(A) * 6.4, o.y - Math.cos(A) * 6.4, over(o.x - Math.sin(A) * 6.4, o.y - Math.cos(A) * 6.4, z + 2.4, 1.2)], [o.x, o.y, z + 1.1], 42, dt, { kp: 4 }); C.dir = A; return; }
    if (b.putt) { const f = Math.max(0.6, R.dist(b) * 0.5), r = 0.72 * (E.hand || 1), d = 2.9 + Math.min(3, D * 0.08), X = b.x - s * d + c * r, Y = b.y - c * d - s * r; aim('roll', [X, Y, over(X, Y, b.h + 2.1 + Math.min(1.2, D * 0.05), 1.4)], [b.x + s * f, b.y + c * f, b.h + 0.05], 44, dt, { soft: true, kp: 2.6, kt: 3 }); return; }
    // 날아가는 공을 뒤따름. 섬 밖으로 떨어지면 따라 내려가지 않고 내려다봄
    const off = (H.edge(b.x, b.y) > 0 || b.out) && b.h < 1, sink = b.st === 'void' || b.st === 'water', roll = b.st === 'roll' || b.st === 'stop', dp = R.dist(b); if (!sink && !off && (roll || b.hops) && dp > 1) C.dir += wrap(Math.atan2(H.pin[0] - b.x, H.pin[1] - b.y) - C.dir) * (1 - Math.exp(-dt * (dp < 70 ? 1.6 : 0.7))); const S2 = Math.sin(C.dir), C2 = Math.cos(C.dir), back = roll ? 5 : 8.6, up = roll ? 2.1 : 2.9;
    if (R.t < 0.34) { aim('fly', C.from || C.p.slice(), [b.x + s * 5, b.y + c * 5, b.h], 43, dt, { soft: true, kp: 2, kt: 7 }); return; } if (off || sink) { aim('fly', [C.p[0], C.p[1], Math.max(C.p[2], 5)], [b.x, b.y, Math.max(b.h, -16)], 46, dt, { soft: true, kp: 1.4, kt: 6 }); return; }
    const X = b.x - S2 * back, Y = b.y - C2 * back, ahead = H.edge(b.x + S2 * 9, b.y + C2 * 9) < 0 ? H.h(b.x + S2 * 9, b.y + C2 * 9) : 0; aim('fly', [X, Y, over(X, Y, b.h + up, 1.3)], [b.x + S2 * (roll ? 4 : 5), b.y + C2 * (roll ? 4 : 5), roll ? b.h + 0.1 : lerp(b.h, ahead, 0.24)], roll ? 42 : 46, dt, { soft: true, kp: lerp(1, 5.2, clamp((R.t - 0.34) / 1.3, 0, 1)), kt: 7 });
  }

  // ---------- 한 장면 ----------
  function step(dt, R, V) {
    if (!S.ready) return; S.t += dt; U.uTime.value = S.t; if (V.mode === 'select' && S.n !== 0) hole(0); if (!S.H) return; const H = S.H, W = LD.W.uWind.value; if (R && R.wind) W.set(R.wind[0] / Math.max(0.1, R.windPow), -R.wind[1] / Math.max(0.1, R.windPow), R.windPow); else W.set(0.7, -0.7, 2.4);
    camera(R, V, dt); if (V.mode === 'select') select(V, dt); else if (R) play(R, V, dt); else for (const a of men) a.hide();
    for (const a of men) if (a.on && Math.hypot(C.p[0] - a.x, C.p[1] - a.y, C.p[2] - a.h - 1) < 1.1) a.hide();   // 카메라가 지나가는 자리에 선 친구는 잠깐 안 보임 (머리가 화면을 가리지 않게)
    const dp = Math.hypot(C.p[0] - H.pin[0], C.p[1] - H.pin[1], C.p[2] - H.h(H.pin[0], H.pin[1])), putt = R && R.clubNo === PUTTER && (R.ph === 'aim' || R.ph === 'fly' || R.ph === 'rest') && R.ball !== undefined && R.dist(R.cur) < 9; pin.tick(dt, dp, W.z, R && R.windDir !== undefined ? R.windDir : 0.8, putt && !(R.ph === 'rest' && E.party > 0 && S.t > E.party));
    if (E.booms > 0 && S.t > E.boom) { E.booms--; E.boom = S.t + rnd(0.35, 0.8); const a = Math.random() * TAU, d = rnd(6, 15); rocket(H.pin[0] + Math.cos(a) * d + Math.sin(C.dir) * 12, H.pin[1] + Math.sin(a) * d + Math.cos(C.dir) * 12, H.h(H.pin[0], H.pin[1]) + rnd(6, 13)); if (R && R.ph === 'over') { paper.rain(H.pin[0], H.pin[1], 5, H.h(H.pin[0], H.pin[1]) + 5, few(16)); } }
    if (S.isle.spray && Math.random() < dt * (S.lite ? 4 : 14)) { const [x, y, h] = S.isle.spray; bits.add(false, x + rnd(-3, 3), y + rnd(-3, 3), h - rnd(4, 14), { vx: rnd(-0.6, 0.6), vy: rnd(-0.6, 0.6), vh: rnd(-1, 1), size: rnd(1, 2.4), grow: 0.8, ttl: rnd(1, 1.9), c: LD.L.c1, a: 0.3 }); }
    if (LD.L.lamp > 0.5 && Math.random() < dt * (S.lite ? 3 : 9)) { const a = Math.random() * TAU, d = rnd(3, 20), x = C.t[0] + Math.cos(a) * d, y = C.t[1] + Math.sin(a) * d; if (H.edge(x, y) < -1) bits.add(true, x, y, H.h(x, y) + rnd(0.3, 2), { vx: rnd(-0.3, 0.3), vy: rnd(-0.3, 0.3), vh: rnd(0, 0.35), size: rnd(0.06, 0.12), ttl: rnd(1.6, 3), c: Math.random() < 0.6 ? [0.85, 1, 0.45] : [0.5, 0.9, 1], a: 0.9 }); }   // 반딧불
    bits.tick(dt); paper.tick(); S.isle.tick(dt); sky.tick(dt); E.shake *= Math.exp(-dt * 9);
  }
  const v4 = new THREE.Vector3();
  function tag(p) { const a = men[p]; if (!a || !a.on) return null; v4.set(a.x, a.up + 0.24, -a.y).project(S.cam); if (v4.z > 1 || Math.abs(v4.x) > 1.1 || Math.abs(v4.y) > 1.15) return null; return [v4.x * 0.5 + 0.5, 0.5 - v4.y * 0.5]; }
  function at(x, y, h) { v4.set(x, h, -y).project(S.cam); return v4.z > 1 ? null : [v4.x * 0.5 + 0.5, 0.5 - v4.y * 0.5]; }   // 세상 자리 → 화면 (0~1)
  function render(W, H) {
    const r = S.renderer, cam = S.cam; if (!r || !S.ready || !S.H) return; const asp = S.wide = W / Math.max(1, H), q = E.shake || 0, sx = Math.sin(S.t * 91) * q * 0.07, sy = Math.sin(S.t * 77 + 2) * q * 0.07, wide = Math.max(1, 1.5 / asp); cam.aspect = asp; cam.fov = Math.min(100, 2 * Math.atan(Math.tan(C.f * PI / 360) * wide) * 180 / PI); cam.position.set(C.p[0] + sx, C.p[2] + sy, -C.p[1]); cam.up.set(0, 1, 0); cam.lookAt(C.t[0], C.t[2], -C.t[1]); const dx = asp > 1.3 ? C.side : 0; if (Math.abs(C.up) > 0.001 || Math.abs(dx) > 0.001) cam.setViewOffset(W, H, dx * W, C.up * H, W, H); else if (cam.view) cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); S.heaven.tick(0, cam);
    r.autoClear = true; r.setRenderTarget(null); r.setScissorTest(false); r.setViewport(0, 0, W, H); r.render(S.scene, cam); S.info.calls = r.info.render.calls; S.info.tris = r.info.render.triangles;
  }
  Object.assign(S, { init, cast, prep, hole, map, event, step, render, tag, at, C, E, M, golf, WAY, actors: () => men, best: b => { E.best = b; }, guided: () => !!guide && guide.on }); GF.scene = S;
})();
