/* ============================================================
 * 별밤 야구 — 장면 (선수들의 몸짓 · 공과 꼬리 · 그림자 · 흙먼지와 불꽃 · 카메라). 규칙은 rules.js가 셈하고 여기는 보이는 것만
 *
 *  init(간단히)          야구장과 선수를 세움 (한 번. '간단히'가 바뀌면 성기게 다시 세움)
 *  cast([순서, 순서])    두 팀의 선수 번호 여덟씩 (0번이 주장 = 투수)
 *  event(e, G)           rules.js가 알려 준 일 하나 → 몸짓 · 불꽃 · 응원
 *  step(dt, G, V)        모두 제자리에 놓고 카메라를 움직임. V { mode 'play' 경기 · 'demo' 메뉴 뒤 시범 · 'select' 주장 고르기 · 'result' 결과,
 *                          lone 혼자 하는 사람이 던지는 중(투수 뒤 카메라), ring 때를 알려 주는 고리가 다 줄어드는 데 걸리는 시간을 앞당길 만큼(초, 없으면 null), aim [x, h] 노리는 자리,
 *                          bat 조이콘 방망이가 뻗은 쪽 [왼, 위, 앞] | null, arm 조이콘 팔이 뻗은 쪽 | null, picks 고른 주장 · … }
 *  render(W, H)
 *  자리: 야구장 (x 오른쪽, y 외야 쪽, h 높이) → three의 (x, h, -y)
 * ============================================================ */
(() => {
  'use strict';
  const BB = window.BB = window.BB || {}, THREE = window.THREE, GX = window.ND.gfx, { U, u, V3, quads, Sprites } = GX, { PARK, BASES, ball: BL, POSE, AT, Body, mix, mirror, TEAMS } = BB;
  const { clamp, lerp, ZONE, PLANE } = BL, { POST, spot } = BB.play, ease = BB.ease, L = PARK.base, TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a), wrap = a => a - Math.round(a / TAU) * TAU;
  const S = { renderer: null, scene: null, cam: null, park: null, bloom: false, lite: false, ready: false, t: 0, info: { calls: 0, tris: 0 }, order: [[0, 1, 2, 3, 4, 5, 6, 7], [1, 2, 3, 4, 5, 6, 7, 0]] };
  const MOUND = [0, PARK.mound], BOX = 0.86, mound = (x, y) => { const r = Math.hypot(x, y - PARK.mound); return 0.2 * clamp((2.2 - r) / 1.3, 0, 1); };

  // ---------- 배우: 몸 하나 + 지금 자리와 몸짓 (몸짓이 바뀔 때 뚝 끊기지 않게 이어 줌) ----------
  class Actor {
    constructor(n) { this.b = new Body(n); this.cur = BB.poseOf(); this.ph = Math.random() * 6; this.x = this.y = this.h = this.dir = 0; this.fresh = true; this.grabH = 0.9; this.on = false; S.scene.add(this.b.mesh); this.b.mesh.visible = false; }
    who(n, side, o) { this.id = n; this.side = side; const b = this.b; b.change(n); if (b.side !== side || b.alt !== side || b.bat !== !!o.bat || b.glove !== !!o.glove) b.set({ side, alt: side, bat: !!o.bat, glove: !!o.glove }); return this; }
    turn(dir, dt, rate = 12) { this.dir += wrap(dir - this.dir) * (this.fresh ? 1 : 1 - Math.exp(-rate * dt)); }
    to(x, y, dt, rate = 16) { const k = this.fresh ? 1 : 1 - Math.exp(-rate * dt); this.x += (x - this.x) * k; this.y += (y - this.y) * k; }
    walk(x, y, speed, dt) { const dx = x - this.x, dy = y - this.y, d = Math.hypot(dx, dy); if (this.fresh || d < 0.06) { this.x = x; this.y = y; return 0; } const s = Math.min(d, speed * dt); this.x += dx / d * s; this.y += dy / d * s; this.turn(Math.atan2(dx, dy), dt); this.ph += dt * 13; return Math.min(1, d / 0.5); }
    act(target, dt, rate = 12) { mix(this.cur, target, this.fresh ? 1 : 1 - Math.exp(-rate * dt), this.cur); this.fresh = false; return this; }
    show() { this.b.place(this.x, this.y, this.h, this.dir).pose(this.cur, S.t); this.b.mesh.visible = this.on = true; }
    hide() { this.b.mesh.visible = this.on = false; this.fresh = true; }
    // 야구장의 한 점 → 몸 기준 (왼쪽, 위, 앞)
    local(x, y, h) { const s = Math.sin(this.dir), c = Math.cos(this.dir), dx = x - this.x, dy = y - this.y; return [-dx * c + dy * s, h - this.h, dx * s + dy * c]; }
  }
  let men = [], bat = null, runs = [], all = [];
  const look = (a, p, x, y, h, k = 1) => { const q = wrap(Math.atan2(x - a.x, y - a.y) - a.dir), d = Math.hypot(x - a.x, y - a.y); p[AT.head] += (clamp(-q, -1.15, 1.15) - p[AT.head]) * k; p[AT.head + 1] += (clamp(-Math.atan2(h - 1, Math.max(1, d)) * 0.9, -0.75, 0.35) - p[AT.head + 1]) * k; return p; };   // 고개가 공을 따라감

  // ---------- 바닥 그림자 (불빛이 넷이라 옅은 그림자 넷 + 발밑의 짙은 그늘): 모두 한 번에 ----------
  const SH = { max: 96, n: 0, mesh: null };
  function shadeMesh() {
    const g = quads(SH.max, { aP: null, aD: null }); for (const k of ['aP', 'aD']) g.attributes[k].setUsage(THREE.DynamicDrawUsage); SH.A = g.attributes.aP; SH.B = g.attributes.aD; g.setDrawRange(0, 0);
    SH.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'attribute vec4 aP, aD; varying vec3 vQ; void main() { vec2 d = aD.xy, s = vec2(d.y, -d.x), q = position.xy; vec2 p = aP.xz + d * (q.y * aD.z + aD.z * 0.86) + s * q.x * aD.w; if (aD.z < 0.0) p = aP.xz + q * aD.w; vQ = vec3(q, aP.w); gl_Position = projectionMatrix * viewMatrix * vec4(p.x, aP.y, p.y, 1.0); }', fragmentShader: 'varying vec3 vQ; void main() { float r = max(0.0, 1.0 - dot(vQ.xy, vQ.xy)); gl_FragColor = vec4(0.0, 0.02, 0.06, r * vQ.z); }' })); SH.mesh.frustumCulled = false; SH.mesh.renderOrder = -5; S.scene.add(SH.mesh);
  }
  function shade(x, y, h, a, dx, dy, len, w) { if (SH.n >= SH.max) return; const A = SH.A.array, B = SH.B.array; for (let i = SH.n++ * 16, e = i + 16; i < e; i += 4) { A[i] = x; A[i + 1] = h; A[i + 2] = -y; A[i + 3] = a; B[i] = dx; B[i + 1] = -dy; B[i + 2] = len; B[i + 3] = w; } }
  function shadows() {
    SH.n = 0; for (const a of all) { if (!a.on) continue; const g = mound(a.x, a.y) + 0.02, up = Math.max(0, a.h - g + (a.cur[AT.lift] || 0)), k = 1 / (1 + up * 1.6); shade(a.x, a.y, g, 0.62 * k, 0, 0, -1, 0.36); if (!S.lite) for (const T of BB.park.TOWERS) { const dx = a.x - T[0], dy = a.y - T[1], d = Math.hypot(dx, dy) || 1; shade(a.x + dx / d * up, a.y + dy / d * up, g, 0.2 * k, dx / d, dy / d, 0.52, 0.2); } }
    if (BA.on) shade(BA.x, BA.y, mound(BA.x, BA.y) + 0.025, 0.7 / (1 + BA.h * 0.16), 0, 0, -1, 0.12 + Math.min(0.5, BA.h * 0.02)); SH.mesh.geometry.setDrawRange(0, SH.n * 6); for (const a of [SH.A, SH.B]) { a.updateRange.offset = 0; a.updateRange.count = SH.n * 16; a.needsUpdate = true; }
  }

  // ---------- 불꽃과 먼지 ----------
  const N = 18, MAX = 420, D = new Float32Array(MAX * N); let n = 0, add = null, smoke = null;   // 자리 3 · 빠르기 3 · 나이 · 수명 · 크기 · 커짐 · 색 3 · 진하기 · 느려짐 · 떨어짐 · 꼬리 · 종류(1 빛 · 0 먼지)
  function bit(light, x, y, h, vx, vy, vh, ttl, size, grow, c, a, drag = 1, grav = 0, tail = 0) { if (n >= MAX) return; const o = n++ * N; D[o] = x; D[o + 1] = h; D[o + 2] = -y; D[o + 3] = vx; D[o + 4] = vh; D[o + 5] = -vy; D[o + 6] = 0; D[o + 7] = ttl; D[o + 8] = size; D[o + 9] = grow; D[o + 10] = c[0]; D[o + 11] = c[1]; D[o + 12] = c[2]; D[o + 13] = a; D[o + 14] = drag; D[o + 15] = grav; D[o + 16] = tail; D[o + 17] = light; }
  const GOLD = [1, 0.8, 0.3], WHITE = [1, 0.98, 0.92], HOT = [1, 0.5, 0.15], ICE = [0.45, 0.8, 1], SOIL = [0.66, 0.46, 0.32], LEAF = [0.55, 0.85, 0.5], few = () => (S.lite ? 0.5 : 1);
  function burst(x, y, h, k, sp, cols, o = {}) { for (let i = 0; i < k * few(); i++) { const a = Math.random() * TAU, z = rnd(-0.5, 1), s = Math.sqrt(Math.max(0, 1 - z * z)), v = sp * rnd(0.35, 1); bit(1, x, y, h, Math.cos(a) * s * v + (o.vx || 0), Math.sin(a) * s * v + (o.vy || 0), z * v + (o.up || 0), rnd(0.25, 0.6) * (o.ttl || 1), rnd(0.03, 0.07) * (o.size || 1), 0, cols[i % cols.length], 1, 1.6, o.grav === undefined ? 9 : o.grav, 0.035); } }
  function dust(x, y, k, sp, c = SOIL, size = 0.3) { for (let i = 0; i < k * few(); i++) { const a = Math.random() * TAU, v = sp * rnd(0.3, 1); bit(0, x + Math.cos(a) * 0.1, y + Math.sin(a) * 0.1, mound(x, y) + rnd(0.05, 0.2), Math.cos(a) * v, Math.sin(a) * v, rnd(0.3, 1.1), rnd(0.45, 0.9), size * rnd(0.6, 1), 1.1, c, 0.42, 2.4, -0.2); } }
  function bits(dt) {
    add.begin(); smoke.begin(); for (let i = 0; i < n; i++) {
      const o = i * N; D[o + 6] += dt; if (D[o + 6] >= D[o + 7]) { if (--n > i) D.copyWithin(o, n * N, n * N + N); i--; continue; } const k = Math.exp(-D[o + 14] * dt); D[o + 3] *= k; D[o + 4] = D[o + 4] * k - D[o + 15] * dt; D[o + 5] *= k; D[o] += D[o + 3] * dt; D[o + 1] = Math.max(0.03, D[o + 1] + D[o + 4] * dt); D[o + 2] += D[o + 5] * dt; const f = 1 - D[o + 6] / D[o + 7], sz = D[o + 8] + D[o + 9] * D[o + 6], T = D[o + 16];
      if (D[o + 17]) add.put(D[o], D[o + 1], D[o + 2], sz, D[o + 10], D[o + 11], D[o + 12], D[o + 13] * Math.min(1, f * 2), D[o + 3] * T, D[o + 4] * T, D[o + 5] * T); else smoke.put(D[o], D[o + 1], D[o + 2], sz, D[o + 10], D[o + 11], D[o + 12], D[o + 13] * f, 0, 0, 0, 0);
    }
  }

  // ---------- 공과 꼬리 ----------
  const BA = { on: false, x: 0, y: 0, h: 0, mesh: null, trail: [], tint: WHITE, wide: 0.1 }, KINDC = { fast: [1, 0.55, 0.2], slow: [0.4, 0.75, 1], left: [0.8, 0.5, 1], right: [0.45, 1, 0.65], drop: [1, 0.45, 0.75] };
  function ballMesh() {
    const uni = { uGold: u(0), uSpin: u(0) }; BA.uni = uni; BA.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.ShaderMaterial({ uniforms: uni, vertexShader: 'varying vec3 vN, vP; void main() { vN = normalize(mat3(viewMatrix) * normal); vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uGold, uSpin; varying vec3 vN, vP; void main() { float c = cos(uSpin), s = sin(uSpin); vec3 p = vec3(vP.x, vP.y * c - vP.z * s, vP.y * s + vP.z * c); float q = abs(length(p.xy * vec2(1.0, 1.0) - vec2(sign(p.x) * 0.95, 0.0)) - 0.62), seam = (1.0 - smoothstep(0.05, 0.1, q)) * (0.55 + 0.45 * step(0.4, fract(atan(p.y, p.x) * 9.0))); float l = 0.72 + 0.4 * max(0.0, dot(normalize(vN), vec3(0.3, 0.75, 0.58))); vec3 k = mix(mix(vec3(1.0, 0.99, 0.95), vec3(0.92, 0.16, 0.2), seam), mix(vec3(1.0, 0.78, 0.2), vec3(1.0, 0.95, 0.6), seam), uGold); gl_FragColor = vec4(k * l * (1.0 + uGold * 0.35), 1.0); }' })); BA.mesh.frustumCulled = false; S.scene.add(BA.mesh);
  }
  function putBall(x, y, h, on = true, size = 1) { const jump = Math.hypot(x - BA.x, y - BA.y, h - BA.h); if (!on || !BA.on || jump > 4) BA.trail.length = 0; BA.on = on; BA.x = x; BA.y = y; BA.h = h; BA.mesh.visible = on; if (!on) return; const big = 0.075 * size * (1 + clamp((Math.hypot(x, y) - 20) / 60, 0, 1) * 1.6); BA.mesh.position.set(x, h, -y); BA.mesh.scale.set(big, big, big); }   // 멀리 날아갈수록 조금 크게 (거실에서도 보이게)
  function trail(dt, move) {
    const T = BA.trail; for (const q of T) q.a += dt; while (T.length && T[0].a > BA.life) T.shift(); if (BA.on && move) { const e = T[T.length - 1]; if (!e || Math.hypot(e.x - BA.x, e.y - BA.y, e.h - BA.h) > 0.05) T.push({ x: BA.x, y: BA.y, h: BA.h, a: 0 }); if (T.length > 40) T.shift(); }
    for (let i = 1; i < T.length; i++) { const a = T[i - 1], b = T[i], f = 1 - b.a / BA.life, c = BA.rainbow ? hue(i * 0.05 + S.t * 1.5) : BA.tint; if (f <= 0) continue; add.put(a.x, a.h, -a.y, BA.wide * (0.25 + 0.75 * f) * (1 + clamp(b.y / 60, 0, 1)), c[0], c[1], c[2], 0.75 * f * f, b.x - a.x, b.h - a.h, a.y - b.y); }
    if (BA.on && move) add.put(BA.x, BA.h, -BA.y, BA.wide * 3.1 * (1 + clamp(BA.y / 60, 0, 1)), BA.tint[0], BA.tint[1], BA.tint[2], 0.34); if (BA.on && BA.uni.uGold.value > 0.5) { add.put(BA.x, BA.h, -BA.y, 0.34 + 0.05 * Math.sin(S.t * 20), 1, 0.75, 0.2, 0.5); if (Math.random() < dt * 40) bit(1, BA.x, BA.y, BA.h, rnd(-0.5, 0.5), rnd(-0.5, 0.5), rnd(-0.3, 0.6), rnd(0.3, 0.7), 0.05, 0, GOLD, 1, 1, 1); }
  }
  const hue = h => { const q = k => 0.5 + 0.5 * Math.cos((h + k) * TAU); return [q(0) * 0.9 + 0.1, q(0.33) * 0.9 + 0.1, q(0.67) * 0.9 + 0.1]; };

  // ---------- 스트라이크 존 · 때를 알려 주는 고리 · 노리는 자리 ----------
  const Z = { uRing: u(null), uAim: u(null), uZone: u(0), uTime: U.uTime };
  function zoneMesh() {
    Z.uRing.value = new THREE.Vector4(0, 0.8, 1, 0); Z.uAim.value = new THREE.Vector4(0, 0.8, 0, 0); const g = new THREE.PlaneGeometry(3.4, 2.6);
    S.zone = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: Z, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vP; void main() { vP = position.xy + vec2(0.0, 0.9); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec4 uRing, uAim; uniform float uZone, uTime; varying vec2 vP; float line(float d, float w) { return 1.0 - smoothstep(w * 0.35, w, abs(d)); }
void main() { vec2 z = vec2(${ZONE.x.toFixed(2)}, ${((ZONE.hi - ZONE.lo) / 2).toFixed(3)}), q = abs(vP - vec2(0.0, ${((ZONE.hi + ZONE.lo) / 2).toFixed(3)})), d = q - z; float e = max(d.x, d.y), corner = step(z.x - 0.13, q.x) * step(z.y - 0.13, q.y); vec3 c = vec3(0.75, 0.88, 1.0) * line(e, 0.022) * (0.18 + 0.82 * corner) * uZone;
  float r = length(vP - uRing.xy); if (uRing.w > 0.0) { float hit = 1.0 - smoothstep(0.0, 0.1, uRing.z); c += mix(vec3(0.35, 0.85, 1.0), vec3(1.0, 0.85, 0.3), hit) * (line(r - 0.12 - uRing.z, 0.03) * 1.1 + line(r - 0.12, 0.02) * 0.7) * uRing.w; }
  if (uAim.w > 0.0) { vec2 a = vP - uAim.xy; float t = length(a), k = 0.5 + 0.5 * sin(uTime * 7.0); c += vec3(1.0, 0.45, 0.6) * (line(t - 0.1 - 0.012 * k, 0.02) + 1.0 - smoothstep(0.015, 0.035, t) + line(min(abs(a.x), abs(a.y)), 0.012) * step(0.07, t) * step(t, 0.17)) * uAim.w; }
  gl_FragColor = vec4(c, 1.0); }` })); S.zone.position.set(0, 0.9, -PLANE); S.zone.renderOrder = 6; S.zone.visible = false; S.scene.add(S.zone);
  }

  // ---------- 세우기 ----------
  function init(lite) {
    lite = !!lite; if (S.ready && S.lite === lite) return; const again = S.ready; S.lite = lite; if (!again) { S.scene = new THREE.Scene(); S.cam = new THREE.PerspectiveCamera(42, 16 / 9, 0.12, 900); }
    if (S.park) { S.scene.remove(S.park.root); S.park.drop(); } BB.kidDetail(lite ? 0.62 : 1); S.park = BB.park.make(lite); S.scene.add(S.park.root); S.skyK = -1;
    if (again) { for (const a of all) a.b.mesh.geometry = BB.kid(a.b.n); if (S.said) S.park.board(S.said); return; }
    men = Array.from({ length: 9 }, (_, i) => new Actor(i === 1 ? -1 : i % 8)); bat = new Actor(0); runs = [new Actor(1), new Actor(2), new Actor(3)]; all = [...men, bat, ...runs]; shadeMesh(); ballMesh(); zoneMesh(); add = new Sprites(560, true); smoke = new Sprites(160, false); add.mesh.renderOrder = 5; smoke.mesh.renderOrder = 4; S.scene.add(smoke.mesh, add.mesh);
    const p = men[0]; p.x = MOUND[0]; p.y = MOUND[1]; p.h = 0.2; p.dir = Math.PI; p.cur = POSE.wind(1); p.show(); const h = p.b.hand(false); S.release = [h[0], -h[2], h[1]]; p.hide(); S.ready = true;   // 공이 손을 떠나는 자리
  }
  function cast(order) { S.order = order.map(o => o.slice()); for (const a of all) a.fresh = true; reset(); }
  function board(o) { S.said = o; if (S.park) S.park.board(o); }

  // ---------- 한 경기 동안 기억하는 것 ----------
  const M = {}; const reset = () => { Object.assign(M, { sw: null, who: null, whoAt: -9, rel: null, free: null, star: null, hrAt: -9, fire: [], shout: 0, backAt: -9, tips: [] }); n = 0; BA.trail.length = 0; }; reset();
  // 몸 기준: 타자가 방망이로 만나야 하는 공의 자리 (오른손 타자로 생각해서)
  const meetAt = (a, p, hand) => { const q = a.local(p.x, p.y, p.h); return hand < 0 ? [-q[0], q[1], q[2]] : q; };

  function event(e, G) {
    const P = S.park, k = e.k; if (!S.ready) return;
    if (k === 'batter') { M.who = { side: e.side, id: e.who }; M.whoAt = S.t; M.sw = null; M.gone = false; bat.fresh = true; bat.x = -4.2 * G.side; bat.y = -2.6; bat.dir = Math.atan2(4, 2); bat.fresh = false; BA.uni.uGold.value = 0; }
    else if (k === 'pitch') { BA.tint = e.gold ? GOLD : KINDC[e.kind] || WHITE; BA.wide = 0.09; BA.life = 0.26; BA.rainbow = false; BA.trail.length = 0; BA.uni.uGold.value = e.gold ? 1 : 0; const r = S.release; burst(r[0], r[1], r[2], 5, 2, [BA.tint, WHITE], { grav: 0, ttl: 0.6 }); }
    else if (k === 'mitt') { const c = men[1]; dust(BA.x, BA.y - 0.1, 3, 1.4, [0.85, 0.85, 0.95], 0.14); burst(BA.x, BA.y, BA.h, 6, 2.4, [WHITE, BA.tint], { ttl: 0.5 }); M.shake = Math.max(M.shake || 0, clamp((e.kph - 100) / 60, 0.05, 0.45)); c.kick = 1; }
    else if (k === 'swing') { const lead = e.free ? 0.16 : Math.max(0.02, e.tc - G.ft), hand = G.side; if (e.free && M.sw && S.t < M.sw.tc + 0.3) return; M.sw = { t0: S.t, tc: S.t + (e.live ? 0.02 : lead), live: e.live, pow: e.pow, hand, meet: e.meet, loft: G.sw ? G.sw.loft : 0, p: !e.free && e.meet ? G.pit.pos(Math.max(0.05, e.tc)) : null }; M.tips = []; }
    else if (k === 'hit') {
      const c = e.sweet ? [GOLD, WHITE, HOT] : e.foul ? [WHITE, ICE] : [WHITE, GOLD]; burst(e.x, e.y, e.h, e.sweet ? 26 : e.foul ? 8 : 15, e.sweet ? 8 : 5, c, { vy: e.foul ? 0 : 2, size: e.sweet ? 1.3 : 1 }); bit(1, e.x, e.y, e.h, 0, 0, 0, 0.16, e.sweet ? 0.9 : 0.55, 5, e.sweet ? GOLD : WHITE, 1.2); if (e.sweet) bit(1, e.x, e.y, e.h, 0, 0, 0, 0.3, 0.3, 9, HOT, 0.6); M.shake = Math.max(M.shake || 0, e.sweet ? 0.8 : e.foul ? 0.2 : 0.4);
      const over = !e.foul && G.fly && G.fly.hr >= 0; BA.tint = BA.uni.uGold.value ? GOLD : over ? [1, 0.75, 0.35] : e.foul ? [0.7, 0.8, 1] : [1, 0.95, 0.75]; BA.wide = over ? 0.17 : 0.11; BA.life = over ? 0.9 : 0.45; BA.rainbow = over && !BA.uni.uGold.value; BA.trail.length = 0; if (!e.foul) P.cheer(G.bat, over ? 0.9 : 0.45, over ? 5 : 1.4);
    } else if (k === 'p:land') { const far = Math.hypot(e.x, e.y); dust(e.x, e.y, 7, 1.6, far > 25 ? LEAF : SOIL, 0.24); }
    else if (k === 'p:wall') { burst(e.x, e.y, e.h, 14, 5, [GOLD, ICE, WHITE]); dust(e.x * 0.99, e.y * 0.99, 6, 2, [0.7, 0.75, 0.9], 0.4); M.shake = Math.max(M.shake || 0, 0.35); }
    else if (k === 'p:hr') { M.hrAt = S.t; M.star = { side: M.who ? M.who.side : G.bat, id: M.who ? M.who.id : 0 }; show(7, 0.25, e.x, e.y); P.cheer(-1, 1, 5); P.flash(1, '#ffc85a'); }
    else if (k === 'p:catch' || k === 'p:pick') { if (men[e.by]) men[e.by].grabH = e.h; dust(e.x, e.y, k === 'p:pick' ? 4 : 2, 1, Math.hypot(e.x, e.y) > 25 ? LEAF : SOIL, 0.2); if (k === 'p:catch') P.cheer(1 - G.bat, 0.7, 1.6); }
    else if (k === 'p:out') P.cheer(1 - G.bat, 0.65, 1.5); else if (k === 'p:drop') { if (men[e.by]) men[e.by].grabH = 0.2; dust(e.x, e.y, 6, 1.5); }
    else if (k === 'p:safe') { const b = BASES[e.base % 4]; dust(b[0], b[1], 9, 1.8, SOIL, 0.34); P.cheer(G.bat, 0.8, 1.6); }
    else if (k === 'lamp') { const o = [e.x, e.h, -e.y]; P.burst(o, '#ffb347', 0.8, 0); burst(e.x, e.y, e.h, 26, 7, [GOLD, HOT, WHITE], { size: 2.2, ttl: 1.6, grav: 4 }); P.flash(0.6, '#ff9a3d'); }
    else if (k === 'score') { P.cheer(e.side, 1, 2.6); if (!G.derby && S.t - M.hrAt > 3) show(2, 0.3); }
    else if (k === 'over') { show(12, 0.35); P.cheer(e.win < 0 ? -1 : e.win, 1, 9); }
    else if (k === 'call' && e.cls === 'strike') P.cheer(G.fld, 0.4, 0.7); else if (k === 'call' && e.cls === 'hr' && M.who && !G.derby) M.star = { side: M.who.side, id: M.who.id };
  }
  // 불꽃놀이 k발: 전광판 양옆 하늘에 차례로
  function show(k, gap, x = 0, y = 80) { const C = BB.park.NC; for (let i = 0; i < k; i++) M.fire.push({ t: S.t + 0.15 + i * gap * rnd(0.7, 1.3), x: clamp(x * 0.8, -40, 40) + rnd(-30, 30), y: 78 + rnd(0, 26), h: rnd(24, 44), c: C[Math.floor(Math.random() * C.length)], s: rnd(1.1, 1.8), k: Math.floor(Math.random() * 3) }); }
  function fire() { for (let i = M.fire.length - 1; i >= 0; i--) { const f = M.fire[i]; if (S.t < f.t) continue; M.fire.splice(i, 1); S.park.burst([f.x, f.h, -f.y], f.c, f.s, f.k); S.park.flash(0.35, f.c); if (S.onFire) S.onFire(f); } }

  // ---------- 수비 ----------
  function fielder(i, G, dt) {
    const a = men[i], P = G.play, side = G.fld, id = i === 1 ? -1 : S.order[side][i === 2 ? 1 - G.hurl : i ? i - 1 : G.hurl]; a.who(id, side, { glove: true }); const bx = BA.x, by = BA.y, bh = BA.h;
    if (P) {
      const m = P.men[i], since = P.t - m.actT, B = P.ball, b = P.best, mine = b && b.m === m; a.to(m.x, m.y, dt); a.ph += m.run * dt * 14; let p, rate = 14; const soon = mine && B.st === 'fly' && b.t - P.t < 0.4, get = B.st === 'thrown' && P.cover[B.to] === i && B.end - P.t < 0.35;
      if (m.act === 'throw' && since < 0.55) { p = POSE.toss(clamp(since / 0.42, 0, 1)); rate = 30; } else if (m.act === 'catch' && since < 0.38) { p = POSE.grab(a.grabH); rate = 24; } else if (m.act === 'drop' && since < 0.9) p = POSE.grab(0.14, 0.4);
      else if (soon || get) { p = POSE.grab(get ? 1.05 : b.h); if (m.run > 0.3) { const r = POSE.run(a.ph, m.run); for (const k of [AT.fl, AT.fr]) for (let q = 0; q < 3; q++) p[k + q] = r[k + q]; } } else if (m.run > 0.1) p = POSE.run(a.ph, m.run); else p = B.st === 'held' && B.by === i ? POSE.wind(0) : look(a, POSE.ready(S.t + i), bx, by, bh, 0.8);
      a.turn(m.dir, dt, 14); a.act(p, dt, rate);
    } else {
      const post = i === 1 ? POST[1] : POST[i], run = a.walk(post[0], post[1], 9.5, dt); if (run > 0.02) a.act(POSE.run(a.ph, run), dt); else { a.turn(i === 1 ? 0 : Math.atan2(-a.x, -a.y), dt); if (i === 1) { catcher(a, G, dt); a.h = 0; a.show(); return; } const say = G.ph === 'call' && G.said, good = say && G.last && (G.said.cls === 'out'), p = good ? POSE.cheer(S.t, i) : POSE.ready(S.t + i * 0.7); a.act(look(a, p, bx, by, bh, good ? 0.2 : 0.8), dt, 8); }
    }
    a.h = mound(a.x, a.y); a.show();
  }
  function catcher(a, G, dt) {   // 미트를 공이 올 자리로
    const p = POSE.crouch(S.t); let rate = 10; a.kick = (a.kick || 0) * Math.exp(-dt * 9); if (G.ph === 'fly' || (G.ph === 'call' && G.ball.st === 'mitt')) { const k = G.ph === 'fly' ? ease(G.ft / G.pit.T * 1.5 - 0.35) : 1, x = lerp(0, BA.on && G.ph !== 'fly' ? G.pit.x : G.pit.x, k), h = clamp(lerp(0.5, G.pit.h, k), 0.14, 1.4); p[AT.hl] = -x; p[AT.hl + 1] = h; p[AT.hl + 2] = 0.42 - a.kick * 0.16; p[AT.hr] = -x - 0.09; p[AT.hr + 1] = h - 0.05; p[AT.hr + 2] = 0.3; p[AT.hip + 1] += clamp(h - 0.7, 0, 0.5) * 0.45; p[AT.hip] = -x * 0.35; rate = 16; } else if (G.ph === 'set' && G.pt < 0.5) { p[AT.hr + 1] = 0.7; }
    a.act(p, dt, rate);
  }
  function pitcher(G, dt, V) {
    const a = men[0], side = G.fld, id = S.order[side][G.hurl]; if (a.id !== id && a.side === side && G.duo) dust(MOUND[0], MOUND[1], 12, 1.4, SOIL, 0.34); a.who(id, side, { glove: true }); const run = a.walk(MOUND[0], MOUND[1], 7, dt); a.h = mound(a.x, a.y); if (run > 0.02) { a.act(POSE.run(a.ph, run), dt); a.show(); M.rel = null; return; } a.turn(Math.PI, dt, 10);
    let w = 0, p = null, rate = 12; if (G.ph === 'wind') { const W = G.wind; if (W.out) { if (!M.rel || M.rel.out !== W.out) M.rel = { out: W.out, from: G.t, w0: V.arm ? 0.8 : clamp(M.w || 0.3, 0.3, 0.6) }; const r = M.rel; w = lerp(r.w0, 1, clamp((G.t - r.from) / Math.max(0.05, r.out - r.from), 0, 1)); rate = 40; } else { w = Math.min(0.6, G.pt / 0.5 * 0.5); if (w >= 0.5) w = 0.5 + 0.05 * Math.sin(S.t * 5); rate = 20; } }
    else if (M.rel && G.t - M.rel.out < 1.1) { w = 1 + clamp((G.t - M.rel.out) / 0.55, 0, 1); rate = 22; }
    M.w = w; if (V.arm && !(G.ph === 'wind' && G.wind.out) && w < 1) { p = POSE.arm(V.arm, G.ph === 'wind' ? 1 : 0); rate = 30; } else p = w > 0 ? POSE.wind(w) : look(a, POSE.wind(0.02 * Math.sin(S.t * 2) + 0.02), 0, 0, 1, 0.5); if (G.ph === 'call' && G.said && G.said.cls === 'out' && !G.play) p = POSE.cheer(S.t, 1); a.act(p, dt, rate); a.show();
  }

  // ---------- 타자와 주자 ----------
  function swingPose(G, hand) {
    const s = M.sw; if (!s) return null; const t = S.t; if (t > s.tc + 0.85) { M.sw = null; return null; } const w = t < s.tc ? lerp(s.live ? 0.36 : 0.06, 0.45, clamp((t - s.t0) / Math.max(0.01, s.tc - s.t0), 0, 1)) : Math.min(1, 0.45 + (t - s.tc) / 0.36 * 0.55); return { w, p: POSE.swing(w, s.loft, s.p ? meetAt(bat, s.p, hand) : null) };
  }
  function batter(G, dt, V) {
    const a = bat, P = G.play, W = M.who; if (!W || G.ph === 'swap' || G.ph === 'over' || M.gone) { a.hide(); return; } const hand = G.side, hr = G.ph === 'call' && G.said && G.said.cls === 'hr';
    if (P && P.t > 0.3) { runner(a, P.legs[0], P, dt, clamp((P.t - 0.3) / 0.5, 0, 1), hand); return; }
    if (hr && !G.derby) { a.hide(); return; } const box = -BOX * hand; if (G.ph === 'call' && G.fresh && !G.derby && G.last && M.left === W.side + ':' + G.at[W.side]) { a.hide(); return; }
    a.who(W.id, W.side, { bat: true }); const walk = G.ph === 'call' && G.said && G.said.cls === 'good' && !G.derby && G.fresh ? a.walk(BASES[1][0], BASES[1][1], 4.5, dt) : a.walk(box, 0.05, 7.5, dt); a.h = 0; if (walk > 0.02) { const p = POSE.run(a.ph, walk); p[AT.bat] = 0.3; p[AT.bat + 1] = 0.8; p[AT.bat + 2] = -0.5; a.act(p, dt); a.show(); return; }
    a.turn(hand * Math.PI / 2, dt, 14); const s = swingPose(G, hand); let p, rate = 14; if (s) { p = s.p; rate = 60; if (M.sw && M.sw.live && V.bat) { const k = clamp((S.t - M.sw.tc) / 0.3, 0, 1); p = mix(p, POSE.live(V.bat), k); } } else if (hr) p = POSE.cheer(S.t); else if (V.bat) { p = POSE.live(V.bat); rate = 34; } else if (G.ph === 'call' && G.said && (G.said.cls === 'out' || (G.derby && G.said.cls === 'small'))) { p = POSE.sad(S.t); p[AT.bat] = 0.4; p[AT.bat + 1] = -0.8; p[AT.bat + 2] = 0.4; rate = 7; } else { const load = G.ph === 'fly' || (G.ph === 'wind' && G.wind.out); p = load ? POSE.load() : POSE.hold(S.t); rate = load ? 8 : 9; }
    if (hand < 0) p = mirror(p); a.act(p, dt, rate); a.show(); if (s && s.w > 0.16 && s.w < 0.9) { const q = a.b.tip(0.98); M.tips.push({ q, t: S.t }); }
  }
  function swoosh() {   // 방망이 끝이 지나간 자리
    const T = M.tips; while (T.length && S.t - T[0].t > 0.16) T.shift(); const hot = M.sw && M.sw.meet; for (let i = 1; i < T.length; i++) { const a = T[i - 1].q, b = T[i].q, f = 1 - (S.t - T[i].t) / 0.16; add.put(a[0], a[1], a[2], 0.075, hot ? 1 : 0.7, hot ? 0.86 : 0.85, hot ? 0.5 : 1, 0.6 * f, b[0] - a[0], b[1] - a[1], b[2] - a[2]); }
  }
  function runner(a, r, P, dt, k = 1, hand = 1) {
    const side = M.who ? M.who.side : 0; a.who(r.id, side, {}); if (r.out && !r.outAt) r.outAt = P.t; if (r.home && !r.homeAt) r.homeAt = P.t; if ((r.out && P.t - r.outAt > 1.1) || (r.home && P.t - r.homeAt > 1.6)) { a.hide(); return; }
    let x = r.x, y = r.y, p, rate = 14; if (k < 1) { const e = ease(k); x = lerp(-BOX * hand, r.x, e); y = lerp(0.05, r.y, e); } a.to(x, y, dt, 26); a.ph += Math.max(r.run, 1 - k) * dt * 14.5; const near = r.to * L - r.s, risky = (P.ball.st === 'thrown' && P.ball.to === r.to % 4) || (P.ball.st === 'held' && near < 3);
    if (r.out) p = POSE.sad(S.t); else if (r.home) { p = POSE.cheer(S.t, r.id); a.turn(Math.PI, dt); } else if (r.run > 0.12 || k < 1) { if (risky && r.to > 1 && near < 1.9 && near > 0.02) { p = POSE.slide(); rate = 22; if (!r.slid) { r.slid = true; dust(r.x, r.y, 12, 2.2, SOIL, 0.36); } } else p = POSE.run(a.ph, Math.max(r.run, 0.6)); } else p = look(a, POSE.ready(S.t + r.id), BA.x, BA.y, BA.h, 0.8);
    if (!r.home) a.turn(r.dir, dt, 13); a.h = 0; a.act(p, dt, rate); a.show(); if (r.run > 0.8 && !r.out && Math.random() < dt * 7) dust(a.x, a.y, 1.5, 0.5, SOIL, 0.16);
  }
  function runners(G, dt) {
    const P = G.play, used = new Set(), pick = id => { let a = runs.find(q => q.id === id && !used.has(q)) || runs.find(q => !used.has(q) && !q.on) || runs.find(q => !used.has(q)); if (a.id !== id) a.fresh = true; used.add(a); return a; };
    if (P) for (const r of P.legs.slice(1)) { const a = pick(r.id); if (a) runner(a, r, P, dt); } else if (G.ph !== 'swap' && G.ph !== 'over' && !(G.ph === 'call' && G.said.cls === 'hr')) G.bases.forEach((id, i) => { if (id === null) return; const a = pick(id), q = spot((i + 1) * L + (G.ph === 'fly' || G.ph === 'wind' ? 0.9 : 0.25)); a.who(id, G.bat, {}); a.to(q.x, q.y, dt, 6); a.turn(Math.atan2(-q.x, 8 - q.y), dt, 8); a.h = 0; a.act(look(a, POSE.ready(S.t + id), BA.x, BA.y, BA.h, 0.8), dt, 9); a.show(); });
    for (const a of runs) if (!used.has(a)) a.hide();
  }
  // 홈런: 홈에 모여서 만세 (타자가 가운데)
  function party(G, dt) { men[1].hide(); const ids = [M.star.id, ...(G.last ? G.last.runs.filter(i => i !== M.star.id) : [])].slice(0, 4), at = [[0, 1.1], [-1.25, 1.7], [1.25, 1.7], [0.1, 2.7]]; ids.forEach((id, i) => { const a = i ? runs[i - 1] : bat; a.who(id, M.star.side, {}); a.x = at[i][0]; a.y = at[i][1]; a.h = 0; a.turn(Math.PI, dt); a.act(POSE.cheer(S.t, i * 1.3), dt, 14); a.show(); }); runs.slice(Math.max(0, ids.length - 1)).forEach(a => a.hide()); }

  // ---------- 공이 지금 어디 있나 ----------
  function ball(G, dt) {
    const P = G.play, B = G.ball, hand = a => { const q = a.b.hand(false); putBall(q[0], -q[2], q[1] + 0.02); }; let fly = false;
    if (G.ph === 'set' || G.ph === 'wind' || G.ph === 'intro') hand(men[0]); else if (G.ph === 'fly') { putBall(B.x, B.y, B.h); fly = B.y > -0.6; } else if (P) { const st = P.ball.st; if (st === 'held') { const m = men[P.ball.by], q = m.b.hand(true); putBall(q[0], -q[2], q[1]); } else { putBall(B.x, B.y, B.h); fly = true; } } else if (G.ph === 'play') { putBall(B.x, B.y, B.h); fly = true; }
    else if (G.ph === 'call' && B.st === 'mitt') { const left = G.wait - G.pt, k = clamp(1 - left / 0.5, 0, 1), q = men[1].b.hand(k < 0.02), h = men[0].b.hand(true); if (k <= 0) putBall(q[0], -q[2], q[1]); else putBall(lerp(q[0], h[0], k), lerp(-q[2], -h[2], k), lerp(q[1], h[1], k) + Math.sin(k * Math.PI) * 0.9); } else putBall(BA.x, BA.y, BA.h, false);
    BA.uni.uSpin.value += dt * (G.ph === 'fly' ? 26 : fly ? 12 : 0); return fly;
  }

  // ---------- 카메라 ----------
  const C = { p: [6, -9, 4], t: [0, 20, 4], f: 42, mode: '', since: 0, foc: [0, 0], shot: 0, shotT: 0 };
  function aim(mode, p, t, f, dt, o = {}) {
    const cut = C.mode === '' || (mode !== C.mode && !o.soft); if (mode !== C.mode) { C.mode = mode; C.since = 0; } else C.since += dt; const kp = cut ? 1 : 1 - Math.exp(-(o.kp || 3) * dt), kt = cut ? 1 : 1 - Math.exp(-(o.kt || 6) * dt);
    for (let i = 0; i < 3; i++) { C.p[i] += (p[i] - C.p[i]) * kp; C.t[i] += (t[i] - C.t[i]) * kt; } C.f += (f - C.f) * kp; C.cut = cut;
  }
  const batCam = (h, dt, o) => { const s = Math.sin(S.t * 0.5) * 0.03; aim('bat', [0.55 * h + s, -5.3, 2.15], [-0.05 * h, 16, 2.45], 40, dt, o); }, pitCam = (dt, o) => aim('pit', [1.15, 17.3, 2.15], [-0.25, 0, 0.78], 33, dt, o);
  function camera(G, V, dt) {
    const m = V.mode, t = S.t; if (m === 'select') { const two = V.two; aim('select', [Math.sin(t * 0.3) * 0.12, two ? -4.7 : -4.3, 1.3], [0, 3, two ? 1.18 : 1.2], 38, dt); return; }
    if (m === 'result') { const k = Math.sin((t - (V.since || 0)) * 0.25) * 0.5; aim('result', [k, -4.6, 1.5], [V.wide ? 1.7 + k * 0.5 : k * 0.5, 6, V.wide ? 2.35 : 1.6], 42, dt); return; }
    if (!G) return; if (m === 'demo' && !['play'].includes(G.ph)) { if (t > C.shotT || (C.mode === 'play' && G.ph !== 'call')) { C.shotT = t + 7; C.shot = (C.shot + 1) % 4; C.mode = ''; } const k = C.shot; if (!(G.ph === 'call' && C.mode === 'play')) { if (k === 0 || k === 2) batCam(G.side, dt, { kp: 1 }); else if (k === 1) pitCam(dt); else aim('side', [8.4 + Math.sin(t * 0.2), -3.2, 1.7], [-1.6, 8, 1.7], 40, dt); return; } }
    const P = G.play, ph = G.ph;
    if (ph === 'intro') { const k = ease(C.since / Math.max(0.6, (G.introT === undefined ? 2.2 : G.introT) - 0.5)); if (C.mode !== 'intro') aim('intro', [10, 24, 7], [0, 86, 17], 40, dt); const h = V.lone ? null : G.side; C.since += dt; const p1 = h ? [0.55 * h, -5.3, 2.15] : [1.15, 17.3, 2.15], t1 = h ? [-0.05 * h, 16, 2.45] : [-0.25, 0, 0.78]; for (let i = 0; i < 3; i++) { C.p[i] = lerp([10, 24, 7][i], p1[i], k); C.t[i] = lerp([0, 86, 17][i], t1[i], h ? k : ease(k * 1.4)); } C.f = lerp(40, h ? 40 : 33, k); return; }
    if (ph === 'swap' || ph === 'over') { const k = C.mode === 'swap' ? C.since : 0; aim('swap', [-20 + k * 5, 6 + k * 2, 8.5], [0, 86, 16.5], 36, dt, { kp: 2 }); return; }
    if (ph === 'call' && G.said && G.said.cls === 'hr') { if (G.derby) { const h = G.side; aim('hero', [1.15 * h, 3.0, 1.05], [-0.8 * h, 0, 0.92], 34, dt, { kp: 1 }); } else aim('hero', [0.7 - C.since * 0.25, -3.1, 0.95], [0, 6, 3.5], 50, dt, { kp: 2 }); return; }
    if (ph === 'play' || (ph === 'call' && C.mode === 'play' && G.pt < 0.9)) {   // 공을 따라감. 공이 뜨면 넓게, 베이스에서 겨루면 그쪽으로
      const far = clamp(Math.hypot(BA.x, BA.y) / 70, 0, 1), up = clamp(BA.h / 20, 0, 1); let fx = BA.x, fy = BA.y, w = 0; if (P) { let r = null; for (const q of P.legs) if (!q.out && !q.home && q.s < q.to * L - 0.05 && (!r || q.to > r.to)) r = q; if (r && P.ball.st !== 'fly') { fx = r.x; fy = r.y; w = 0.5; } else if (r) { fx = r.x; fy = r.y; w = 0.16; } } const x = lerp(BA.x, fx, w), y = lerp(BA.y, fy, w), gap = Math.hypot(BA.x - fx, BA.y - fy) * (w > 0.3 ? 1 : 0.35);
      aim('play', [x * 0.2 + 0.4, -7.6 + far * 12, 4.6 + far * 6 + (w > 0.3 ? 2 : 0)], [x * 0.92, Math.max(7, y), Math.max(0.6, BA.h * 0.72)], clamp(33 + gap * 0.62 + up * 5 - far * 3, 30, 60), dt, { soft: C.mode === 'bat', kp: C.since < 0.5 ? 3.2 : 2.4, kt: C.since < 0.35 ? 5 : 7.5 }); return;
    }
    if (V.lone) pitCam(dt, { kp: 2 }); else batCam(G.side, dt, { kp: 2.4, soft: C.mode === 'intro' });
  }

  // ---------- 고르기 · 결과 화면의 선수들 ----------
  function selectStage(V, dt) {
    for (const a of [...men, ...runs]) if (a !== men[2] && a !== men[3]) a.hide(); bat.hide(); putBall(0, 0, 0, false); const n2 = V.two ? 2 : 1; for (let i = 0; i < 2; i++) { const a = men[2 + i]; if (i >= n2) { a.hide(); continue; } const id = V.picks[i], since = S.t - (V.pickAt[i] || -9), hop = Math.max(0, Math.sin(Math.min(1, since / 0.36) * Math.PI)) * 0.3; const sd = V.team ? 0 : i; if (a.id !== id || a.side !== sd) a.fresh = true; a.who(id, sd, { bat: !!V.ok[i] }); a.x = n2 > 1 ? (i ? 1.12 : -1.12) : 0; a.y = 0.4; a.h = hop; a.dir = Math.PI + (n2 > 1 ? (i ? 0.16 : -0.16) : 0) + (since < 0.5 ? (1 - ease(since / 0.5)) * 2.6 : 0); a.act(V.ok[i] ? POSE.cheer(S.t, i) : since < 1.6 ? POSE.wave(S.t) : POSE.stand(S.t + i), dt, 12); a.show(); }
  }
  function resultStage(V, dt) {
    const o = S.order, w = V.win, us = V.team && w < 1, rest = us ? o[0].slice(2).sort((p, q) => (q === V.star) - (p === V.star)) : [];   // 둘이 한 팀이면 두 사람의 친구가 나란히 앞에
    const cast = us ? [[0, o[0][0]], [0, o[0][1]], ...(w < 0 ? [[1, o[1][0]], [1, o[1][1]], [0, rest[0]]] : rest.slice(0, 3).map(i => [0, i]))] : w < 0 ? [[0, o[0][0]], [1, o[1][0]], [0, o[0][1]], [1, o[1][1]], [0, o[0][2]]] : [[w, V.star !== undefined && V.star !== null ? V.star : o[w][0]], ...o[w].filter(i => i !== V.star).slice(0, 4).map(i => [w, i])], at = us ? [[-0.6, 0.95], [0.6, 0.95], [-1.5, 2.3], [0, 2.4], [1.5, 2.5]] : [[-0.35, 0.9], [-1.65, 1.7], [0.95, 1.8], [-0.95, 2.9], [0.4, 3.1]], off = V.wide ? -1.15 : 0;
    all.forEach((a, i) => { const c = cast[i]; if (!c) { a.hide(); return; } if (a.id !== c[1] || a.side !== c[0]) a.fresh = true; a.who(c[1], c[0], {}); a.x = at[i][0] + off; a.y = at[i][1]; a.h = 0; a.dir = Math.PI + at[i][0] * 0.12; a.act(V.sad ? POSE.sad(S.t + i) : POSE.cheer(S.t, i * 1.7), dt); a.show(); }); putBall(0, 0, 0, false); if (S.t > (M.shout || 0) && !V.sad) { M.shout = S.t + rnd(0.7, 1.5); show(1, 0.1); }
  }

  // ---------- 한 장면 ----------
  function step(dt, G, V) {
    if (!S.ready) return; S.t += dt; U.uTime.value = S.t; const dusk = V.dusk === undefined ? 0.5 : V.dusk; if (Math.abs(dusk - S.skyK) > 0.002) { S.skyK = S.skyK < 0 ? dusk : S.skyK + clamp(dusk - S.skyK, -dt * 0.4, dt * 0.4); S.park.sky(S.skyK); }
    let move = false; if (V.mode === 'select') selectStage(V, dt); else if (V.mode === 'result') resultStage(V, dt);
    else if (G) {
      if (G.ph === 'call' && G.last && G.last !== M.last) { M.last = G.last; M.left = G.bat + ':' + G.at[G.bat]; }   // 친 선수는 뛰어나갔으니 이 판정이 떠 있는 동안 타석은 비어 있음
      G.hand = S.release; const hr = G.ph === 'call' && G.said && G.said.cls === 'hr' && !G.derby && M.star; for (let i = 0; i < 9; i++) { if (G.derby && i > 1 && i < 6) { men[i].hide(); continue; } if (i === 0 && !G.play) pitcher(G, dt, V); else fielder(i, G, dt); } if (hr) party(G, dt); else { batter(G, dt, V); runners(G, dt); } move = ball(G, dt);
    }
    { const want = (C.mode === 'bat' || (C.mode === 'intro' && !V.lone)) && V.mode !== 'demo' ? 1 : 0; S.ghost = C.cut && want ? 1 : clamp((S.ghost || 0) + (want ? 5 : -9) * dt, 0, 1); men[1].b.ghost(S.ghost); }   // 타자 뒤에서 볼 때는 포수가 공을 가리지 않게 비쳐 보임
    fire(); bits(dt); trail(dt, move); swoosh(); add.end(); smoke.end(); shadows(); S.park.lamps(V.mode === 'play' && G && G.derby ? G.lamps : null); S.park.tick(dt);
    // 존과 고리
    const on = V.mode === 'play' && G && ['set', 'wind', 'fly'].includes(G.ph) && (V.zone || V.aim); S.zone.visible = !!on; if (on) { Z.uZone.value = V.zone || 0; const r = Z.uRing.value; if (V.ring !== null && V.ring !== undefined && G.ph === 'fly') { const left = G.pit.T - V.ring - G.ft; r.set(G.pit.x, G.pit.h, Math.max(0, left) * 0.95, left > -0.12 ? 1 : 0); } else r.w = 0; const a = Z.uAim.value; if (V.aim) a.set(V.aim[0], V.aim[1], 0, G.ph === 'fly' ? 0.25 : 1); else a.w = 0; }
    camera(G, V, dt); M.shake = (M.shake || 0) * Math.exp(-dt * 7);
  }
  function render(W, H) {
    const r = S.renderer, cam = S.cam; if (!r || !S.ready) return; const asp = W / Math.max(1, H), q = M.shake || 0, sx = Math.sin(S.t * 91) * q * 0.07, sy = Math.sin(S.t * 77 + 2) * q * 0.07; cam.aspect = asp; cam.fov = Math.min(100, 2 * Math.atan(Math.tan(C.f * Math.PI / 360) * Math.max(1, 1.55 / asp)) * 180 / Math.PI); cam.position.set(C.p[0] + sx, C.p[2] + sy, -C.p[1]); cam.up.set(0, 1, 0); cam.lookAt(C.t[0], C.t[2], -C.t[1]); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const P = S.bloom ? bloom.get(r, W, H) : null; r.setRenderTarget(P ? P.main : null); if (!P) { r.setScissorTest(false); r.setViewport(0, 0, W, H); } r.render(S.scene, cam); S.info.calls = r.info.render.calls; S.info.tris = r.info.render.triangles; if (P) P.run(r, [clamp(q * 1.2, 0, 1)]);
  }
  const bloom = GX.bloom(); S.dropPost = () => bloom.drop();
  Object.assign(S, { init, cast, board, event, step, render, show, C, M, BA, actors: () => ({ men, bat, runs, bits: n }) });
  BB.scene = S;
})();
