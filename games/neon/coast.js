/* ============================================================
 * 네온 드리프트 — 코스 '선셋 코스트': 해 지는 섬
 *  반쯤 잠긴 커다란 해와 반짝이는 바다 · 야자수 길 · 언덕에 층층이 선 색색 집 · 열기구 · 등대 · 바다 위 불꽃놀이 · 바위 굴
 * ============================================================ */
(() => {
  'use strict';
  const ND = window.ND = window.ND || {}, GX = ND.gfx, { hex, NEON, SIGN, tube, smooth, lerp, mixc: mix, mulc: mul, noise } = GX, TR = ND.track;
  ND.themes = ND.themes || {};
  const ORANGE = hex('#ffa03c'), PINK = hex('#ff4a8d'), GOLD = hex('#ffd36b'), TEAL = hex('#37e0d0'), SEA = -1.2;

  const look = {
    skyZ: [0.095, 0.075, 0.30], skyM: [0.56, 0.18, 0.42], skyH: [0.86, 0.40, 0.29], sunC: [0.34, 0.17, 0.03], sunD: [0.989, 0.086, 0.12], fog: 0.00135, lamp: [1, 0.72, 0.42], lampGap: 36, amb: [0.36, 0.28, 0.40],
    road: { base: [0.088, 0.066, 0.098], side: [0.40, 0.255, 0.235], out: [0.34, 0.20, 0.19], edgeL: ORANGE, edgeR: PINK, line: [1, 0.92, 0.80], wet: 0.85, sideWet: 0.16, pool: 0.22, seam: 0.5, refl: 0.12 }, rail: [0.16, 0.10, 0.13], stars: 0.28, disc: { size: 0.185, top: [1.0, 0.86, 0.34], bottom: [1.0, 0.22, 0.48], stripes: 1 },
  };
  function pan(g, w, h, r) {   // 수평선의 구름 줄 · 겹겹이 먼 섬
    for (let k = 0; k < 26; k++) { const x = r() * w, y = h * (0.08 + r() * 0.66), L = 90 + r() * 320, t = 5 + r() * 13; for (const o of [-w, 0, w]) { const f = g.createLinearGradient(0, y - t, 0, y + t * 1.2); f.addColorStop(0, 'rgba(255,170,150,0)'); f.addColorStop(0.55, `rgba(255,${Math.round(120 + r() * 60)},150,.42)`); f.addColorStop(1, 'rgba(150,50,110,0)'); g.fillStyle = f; g.beginPath(); g.ellipse(x + o, y, L, t, 0, 0, 7); g.fill(); } }
    for (let k = 0; k < 3; k++) { g.fillStyle = ['rgba(196,84,120,.92)', 'rgba(138,52,104,.96)', 'rgba(82,32,84,1)'][k]; for (let q = 0; q < 5 + k * 2; q++) { const x = r() * w, W = 90 + r() * 260, H = h * (0.12 + r() * 0.30 - k * 0.05); for (const o of [-w, 0, w]) { g.beginPath(); g.moveTo(x + o - W, h); for (let i = 0; i <= 24; i++) { const t = i / 24, e = Math.pow(Math.sin(t * Math.PI), 1.3) * (1 + 0.16 * Math.sin(t * 17 + q) + 0.07 * Math.sin(t * 41 + q * 3)); g.lineTo(x + o - W + 2 * W * t, h - H * e); } g.lineTo(x + o + W, h); g.fill(); } if (k === 2) for (let i = 0; i < 12; i++) { g.fillStyle = '#ffd9a0'; g.fillRect(((x + (r() - 0.5) * W) % w + w) % w, h - 3 - r() * H * 0.4, 3, 2.4); g.fillStyle = 'rgba(82,32,84,1)'; } } }
  }
  const TUN = 1.7;
  const side = tr => { const list = Array.from({ length: tr.n }, (_, i) => tr.inTunnel(i * tr.ds) ? { D: tr.W + TUN, E: tr.W + TUN, X: tr.W + TUN + 0.02, Y: 0.1 } : { D: tr.W + 6.5, E: tr.W + 5, X: tr.W + 10.5, Y: -3.6 }); return i => list[i]; };
  // 바다: 하늘을 비추고, 해 쪽으로 금빛 길이 반짝임
  const floor = { y: SEA, frag: `vec3 floorCol(vec3 p, vec3 E, float dist) {
  float t = uTime, k = 1.0 / (1.0 + dist * 0.0035); vec2 q = p.xz, a = texture2D(uNoise, q * 0.017 + vec2(t * 0.011, t * 0.005)).ba - 0.5, b = texture2D(uNoise, q * 0.058 - vec2(t * 0.016, -t * 0.012)).ba - 0.5; vec2 s = a + b * 0.7;
  vec3 N = normalize(vec3(s.x * 0.42 * k, 1.0, s.y * 0.42 * k)), R = reflect(E, N); R.y = abs(R.y); float f = 1.0 - max(dot(-E, N), 0.0); f = 0.05 + 0.95 * f * f * f * f;
  vec3 c = mix(mix(vec3(0.05, 0.13, 0.24), vec3(0.30, 0.12, 0.26), 0.35), skyCol(R), clamp(f * 1.15, 0.0, 1.0)); float g = max(dot(R, uSunD), 0.0), h = pow(g, 260.0) * 3.4 + pow(g, 40.0) * 0.42; c += vec3(1.0, 0.62, 0.32) * h;
  c += vec3(1.0, 0.75, 0.55) * smoothstep(0.30, 0.42, s.x + s.y) * 0.16 * k; return c; }` };

  function build(kit) {
    const { tr, r, strip } = kit, n1 = noise(41), n2 = noise(42), H = tr.W + 0.35;
    // ---------- 섬 ----------
    const G = GX.land(kit, { cell: 13, pad: 210, sea: SEA,
      height: v => { const e = v.d, low = v.y - 1.9; if (v.inside) return low + smooth(17, 70, e) * (7 + 9 * n1(v.x / 46, v.z / 46)) + smooth(45, 190, e) * (30 + 26 * n2(v.x / 120, v.z / 120)); return lerp(low, -9, smooth(17, 25 + v.y * 1.5, e)) + smooth(20, 40, e) * 2.2 * n1(v.x / 21, v.z / 21); },
      color: (v, ny, h) => { const w = n1(v.x / 17, v.z / 17) * 0.12, sand = [1.0, 0.74, 0.58], grass = mix([0.24, 0.50, 0.34], [0.46, 0.46, 0.28], 0.5 + 0.5 * n2(v.x / 60, v.z / 60)), stone = [0.58, 0.36, 0.36]; let c = mix(sand, grass, smooth(1.6, 5, h + w * 6)); c = mix(stone, c, smooth(0.62, 0.86, ny + w * 0.6)); return mul(c, 1 + w); },
      amb: [0.62, 0.45, 0.62], sun: [1.5, 0.8, 0.5] });
    const bark = [0.20, 0.10, 0.12], leaf = [0.055, 0.12, 0.10], tip = [0.42, 0.24, 0.14];
    // ---------- 야자수 길 · 등불 줄 · 가로등 ----------
    for (const sd of [-1, 1]) for (let s = 9; s < tr.len - 4; s += 15 + r() * 5) { if (kit.tunnelNear(s, 8)) continue; const f = kit.spot(s), p = kit.on(f, sd * (H + 3.1 + r() * 0.8), 0.1), h = 7.5 + r() * 3; GX.palm(kit.bag(s), p, h, r, bark, leaf, tip); strip.rect(sd, s - 0.35, s + 0.35, 0, h, bark, 1); for (let k = 0; k < 7; k++) strip.rect(sd, s - 3 + r() * 3, s + r() * 3, h - 1.5 + r() * 1.4, h + r() * 1.4, leaf, 0.75); }
    for (let k = 0; k * 36 + 18 < tr.len; k++) {
      const s = k * 36 + 18; if (kit.tunnelNear(s, 5)) continue; const f = kit.spot(s), B = kit.bag(s);
      for (const sd of [-1, 1]) { const x = sd * (H + 0.9), q = (d, h, o = 0) => kit.on(f, d, h, o), top = q(x, 4.6); tube(B, q(x, 0), top, 0.16, [0.12, 0.07, 0.10], 1); for (const [a, b] of [[[0.24, 0], [-0.24, 0]], [[0, 0.24], [0, -0.24]]]) B.quad(q(x + a[0], 4.6, a[1]), q(x + b[0], 4.6, b[1]), q(x + b[0], 5.3, b[1]), q(x + a[0], 5.3, a[1]), [1, 0.78, 0.46], 1.25); kit.glow(s).add(q(x, 4.95), look.lamp, 1.5, 0.6); kit.haze(s).add(q(x, 4.95), look.lamp, 5, 0.08); strip.rect(sd, s - 0.5, s + 0.5, 4.2, 5.6, look.lamp, 1); }
      if (k % 3 === 1) GX.bulbs(kit, s, H + 3.4, 9.6, 2.4, [GOLD, PINK, TEAL, ORANGE], 13);
    }
    // ---------- 언덕 마을: 색색 집이 층층이 ----------
    const spots = [], pastel = [[1.0, 0.62, 0.55], [0.55, 0.85, 0.88], [1.0, 0.83, 0.55], [0.80, 0.62, 0.95], [0.62, 0.88, 0.68], [1.0, 0.92, 0.85], [0.95, 0.55, 0.68]].map(c => [c[0] * 0.56, c[1] * 0.42, c[2] * 0.48]); let made = 0;
    for (let q = 0; q < 2600 && made < 210; q++) { const x = lerp(G.box[0], G.box[2], r()), z = lerp(G.box[1], G.box[3], r()), v = G.near(x, z); if (!v.inside || v.d < 27 || v.d > 118 || kit.tunnelNear(v.s, 30)) continue; const w = 6 + r() * 4.5, h = 4 + r() * 4; let ok = true; for (const p of spots) if (Math.hypot(p[0] - x, p[1] - z) < w * 0.5 + p[2] * 0.5 + 2.4) { ok = false; break; } if (!ok) continue; spots.push([x, z, w]); made++;
      const f = kit.spot(v.s), dx = f.p[0] - x, dz = f.p[2] - z, l = Math.hypot(dx, dz), y = G.at(x, z), wall = pastel[Math.floor(r() * pastel.length)], B = kit.bag(v.s); GX.house(B, [x, y - 0.6, z], w, 6 + r() * 3, h, [dx / l, dz / l], wall, r() < 0.5 ? [0.46, 0.17, 0.14] : mul(wall, 1.15), r, { glow: 1.15, gable: r() < 0.4 ? 1.8 : 0, cell: 2.5 }); if (r() < 0.3) { const c = hex(NEON[Math.floor(r() * 8)]); tube(B, [x + dz / l * w / 2 + dx / l * 4, y + h * 0.62, z - dx / l * w / 2 + dz / l * 4], [x - dz / l * w / 2 + dx / l * 4, y + h * 0.62, z + dx / l * w / 2 + dz / l * 4], 0.3, c, 1.2, r()); } if (r() < 0.4) kit.glow(v.s).add([x + dx / l * 5, y + 2.4, z + dz / l * 5], [1, 0.72, 0.4], 3, 0.4); }
    // 나무와 바위
    for (let q = 0, m = 0; q < 1500 && m < 330; q++) { const x = lerp(G.box[0], G.box[2], r()), z = lerp(G.box[1], G.box[3], r()), v = G.near(x, z), y = G.at(x, z); if (v.d < 24 || v.d > 130 || kit.tunnelNear(v.s, 24) && v.d < 40) continue; if (v.inside && y > 2) { if (spots.some(p => Math.hypot(p[0] - x, p[1] - z) < p[2] * 0.5 + 3)) continue; if (r() < 0.55) GX.palm(kit.bag(v.s), [x, y - 0.3, z], 6 + r() * 4, r, bark, leaf, tip); else { const c = mix([0.10, 0.17, 0.12], [0.34, 0.20, 0.13], r() * 0.6); GX.rock(kit.bag(v.s), [x, y + 0.6, z], 2 + r() * 2.4, r, c, mul(c, 1.7), 0.9); } m++; } else if (!v.inside && y > SEA - 5 && r() < 0.5) { const c = [0.30, 0.16, 0.18]; GX.rock(kit.bag(v.s), [x, Math.max(y, SEA) - 0.4, z], 2.5 + r() * 5, r, c, [0.62, 0.36, 0.26], 0.9); m++; } }
    // ---------- 바위 굴 ----------
    for (const t of tr.tunnels) GX.tunnel(kit, t, { lo: [0.20, 0.10, 0.12], up: [0.11, 0.06, 0.09], rock: [0.40, 0.22, 0.21], cap: [0.24, 0.24, 0.17], left: ORANGE, right: PINK, ring: [GOLD, PINK], gap: 15, rough: 0.12, w: 27, h: 21, seed: 8 });
    // ---------- 등대: 천천히 도는 불빛 ----------
    { const s = tr.len * 0.53, f = kit.spot(s), out = tr.k.reduce((a, b) => a + b, 0) > 0 ? -1 : 1, p = [f.p[0] + f.r[0] * out * 46, SEA, f.p[2] + f.r[2] * out * 46], B = kit.bag(s), n = 10, R = y => 3.6 - y * 0.055, C = (a, y, k = 1) => [p[0] + Math.cos(a) * R(y) * k, p[1] + y, p[2] + Math.sin(a) * R(y) * k]; GX.rock(B, [p[0], p[1] - 1, p[2]], 13, r, [0.34, 0.19, 0.2], [0.6, 0.36, 0.28], 0.42);
      for (let i = 0; i < n; i++) { const a = i / n * 6.283, b = (i + 1) / n * 6.283, k = 0.55 + 0.45 * Math.max(0, Math.cos(a - 0.1)); for (let j = 0; j < 6; j++) B.quad(C(a, 3 + j * 4.5), C(b, 3 + j * 4.5), C(b, 7.5 + j * 4.5), C(a, 7.5 + j * 4.5), mul(j % 2 ? [0.95, 0.9, 0.88] : [0.92, 0.2, 0.24], k), 1); B.quad(C(a, 30, 1.7), C(b, 30, 1.7), C(b, 31, 1.7), C(a, 31, 1.7), [0.2, 0.1, 0.14], 1); B.quad(C(a, 31), C(b, 31), C(b, 34.5), C(a, 34.5), [1, 0.9, 0.6], 1.6); B.tri(C(a, 34.5, 1.5), C(b, 34.5, 1.5), [p[0], p[1] + 38.5, p[2]], [0.7, 0.15, 0.2], 1); } kit.haze(s).add([p[0], p[1] + 33, p[2]], [1, 0.85, 0.5], 13, 0.4);
      const c = [p[0], p[1] + 33, p[2]], lamp = beam(170, 13, [1, 0.85, 0.55]); kit.actor(lamp, 12, t => { const a = t * 0.7, C0 = Math.cos(a), S0 = Math.sin(a); lamp.matrix.set(C0, 0, S0, c[0], 0, 1, 0, c[1], -S0, 0, C0, c[2], 0, 0, 0, 1); lamp.matrixWorld.copy(lamp.matrix); }); }
    // ---------- 바다: 돛단배 · 수평선으로 이어진 불빛 다리 ----------
    { const f = kit.spot(0), T = f.t, R0 = f.r; for (let i = 0, m = 0; i < 200 && m < 22; i++) { const a = r() * 6.283, d = 60 + r() * 260, q = tr.P, j = Math.floor(r() * tr.n) * 3, x = q[j] + Math.cos(a) * d, z = q[j + 2] + Math.sin(a) * d, v = G.near(x, z); if (v.inside || v.d < 48 || v.d > 240 || G.at(x, z) > SEA - 2) continue; m++; boat(kit.bag(v.s), kit.glow(v.s), [x, SEA, z], 6 + r() * 5, r() * 6.283, hex(NEON[m % 8])); }
      const o = [f.p[0] + T[0] * 950 + R0[0] * -40, SEA, f.p[2] + T[2] * 950 + R0[2] * -40], B = new GX.Bag();   // 출발선에서 앞으로 950m: 길의 끝 굽이(830m)보다 바깥
      for (let i = 0; i < 26; i++) { const x = z => [o[0] + R0[0] * z, 0, o[2] + R0[2] * z], a = x(i * 20), b = x(i * 20 + 20), y = 16; tube(B, [a[0], y, a[2]], [b[0], y, b[2]], 1.5, GOLD, 1.0, i * 0.4); if (i % 9 === 4) { tube(B, [a[0], SEA, a[2]], [a[0], 62, a[2]], 3, [0.62, 0.25, 0.36], 1); for (let k = 1; k <= 4; k++) for (const e of [-1, 1]) { const c = x(i * 20 + e * k * 21); tube(B, [a[0], 60 - k * 3, a[2]], [c[0], y, c[2]], 0.6, k % 2 ? PINK : GOLD, 1, k * 0.2); } } } kit.actor(new window.THREE.Mesh(B.geo(), GX.worldMat()), 1); }
    // ---------- 하늘: 열기구 · 불꽃놀이 · 등불 ----------
    const B = new GX.Bag(), gl = []; for (let i = 0; i < 9; i++) { const j = Math.floor(tr.n * ((i * 0.618) % 1)) * 3, sd = i % 2 ? 1 : -1, d = 46 + r() * 90, x = tr.P[j] + tr.R[j] * sd * d, z = tr.P[j + 2] + tr.R[j + 2] * sd * d, y = tr.P[j + 1] + 30 + r() * 34; balloon(B, [x, y, z], 8 + r() * 3.5, [hex(NEON[i % 8]), [1, 0.92, 0.75], hex(NEON[(i * 3 + 2) % 8])]); gl.push([x, y, z]); }
    const m = new window.THREE.Mesh(B.geo(), GX.worldMat()); kit.actor(m, 1, t => { m.matrix.setPosition(Math.sin(t * 0.07) * 9, Math.sin(t * 0.23) * 2.2, Math.cos(t * 0.06) * 9); m.matrixWorld.copy(m.matrix); });
    const f0 = kit.spot(0), at = (a, d, h) => [f0.p[0] + f0.t[0] * a + f0.r[0] * d, h, f0.p[2] + f0.t[2] * a + f0.r[2] * d], fw = []; for (let i = 0; i < 9; i++) fw.push({ p: at(560 + r() * 260, -260 + i * 62, 84 + r() * 66), col: hex(NEON[i % 8]), col2: r() < 0.5 ? GOLD : null, r: 66 + r() * 34, T: 5 + r() * 3.5, o: r() * 9, ring: r() < 0.25 }); const back = kit.spot(tr.len * 0.5); for (let i = 0; i < 6; i++) fw.push({ p: [back.p[0] + back.r[0] * (120 + r() * 90) * (i % 2 ? 1 : -1) + back.t[0] * (r() * 300 - 60), 86 + r() * 50, back.p[2] + back.r[2] * (120 + r() * 90) * (i % 2 ? 1 : -1) + back.t[2] * (r() * 300 - 60)], col: hex(NEON[(i * 3 + 1) % 8]), r: 46 + r() * 22, T: 6 + r() * 4, o: r() * 9 }); kit.actor(GX.fireworks(fw), 14);
    const lan = []; for (let i = 0; i < 9; i++) { const j = Math.floor(tr.n * i / 9) * 3, sd = i % 2 ? 1 : -1, x = tr.P[j] + tr.R[j] * sd * 40, z = tr.P[j + 2] + tr.R[j + 2] * sd * 40; lan.push({ a: [x, tr.P[j + 1] + 2, z], b: [x + 60, tr.P[j + 1] + 120, z + 30], n: 16, v: 2.6, col: [1, 0.55, 0.22], size: 1.1, sway: 3, jit: 90, al: 0.85 }); } kit.actor(GX.flow(lan), 13);
  }
  function boat(B, G, p, h, a, c) {
    const f = [Math.cos(a), Math.sin(a)], s = [-f[1], f[0]], P = (x, y, z) => [p[0] + f[0] * x + s[0] * z, p[1] + y, p[2] + f[1] * x + s[1] * z], L = h * 0.55, w = h * 0.16; for (const e of [-1, 1]) B.quad(P(-L, 0.1, e * w * 0.7), P(L * 0.7, 0.1, e * w * 0.7), P(L * 1.15, 1.3, 0), P(-L, 1.2, e * w), [0.95, 0.86, 0.84].map(v => v * 0.6), 1);
    B.quad(P(-L, 1.2, -w), P(-L, 1.2, w), P(L * 1.1, 1.3, 0.1), P(L * 1.1, 1.3, -0.1), [0.4, 0.22, 0.2], 1); tube(B, P(0, 1, 0), P(0, h, 0), 0.16, [0.4, 0.25, 0.25], 1); const k = mix(c, [1, 0.9, 0.8], 0.25); B.tri(P(-0.2, 1.9, 0), P(-L * 0.92, 2, 0.5), P(-0.1, h, 0), [k, mul(k, 0.75), k], 1.0); B.tri(P(0.2, 1.9, 0), P(L, 1.8, 0), P(0.1, h * 0.92, 0), [mul(k, 0.8), mul(k, 0.55), mul(k, 0.9)], 1.0); G.add(P(0, h * 0.5, 0), c, h * 0.75, 0.2); G.add(P(0, h, 0), [1, 0.9, 0.6], 1.6, 0.8);
  }
  function balloon(B, p, R, cols) {   // 속에서 불이 비치는 풍선
    const n = 12, sh = [[0.10, -1.15], [0.52, -0.72], [0.88, -0.22], [1, 0.24], [0.9, 0.62], [0.55, 0.92], [0, 1.04]];   // sh: 아래에서 위로 [굵기, 높이]
    for (let i = 0; i < n; i++) { const a = i / n * 6.283, b = (i + 1) / n * 6.283, c = cols[i % cols.length], P = (q, k) => [p[0] + Math.cos(q) * sh[k][0] * R, p[1] + sh[k][1] * R, p[2] + Math.sin(q) * sh[k][0] * R]; for (let k = 0; k + 1 < sh.length; k++) { const l = z => mul(mix(c, [1, 0.72, 0.36], 0.35 * (1 - z / 6)), 1.05 - z * 0.10); B.quad(P(a, k), P(b, k), P(b, k + 1), P(a, k + 1), [l(k), l(k), l(k + 1), l(k + 1)], 1); } }
    const y = p[1] - R * 1.55, w = R * 0.16; for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) tube(B, [p[0] + x * w, y, p[2] + z * w], [p[0] + x * R * 0.09, p[1] - R * 1.15, p[2] + z * R * 0.09], 0.09, [0.2, 0.1, 0.1], 1); for (const [x, z, X, Z] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) B.quad([p[0] + x * w, y - w * 1.6, p[2] + z * w], [p[0] + X * w, y - w * 1.6, p[2] + Z * w], [p[0] + X * w, y, p[2] + Z * w], [p[0] + x * w, y, p[2] + z * w], [0.36, 0.18, 0.12], 1); tube(B, [p[0], y + 0.4, p[2]], [p[0], y + R * 0.3, p[2]], 0.9, [1, 0.8, 0.35], 1.7);
  }
  function beam(L, w, col) {   // 등대 불빛: 양쪽으로 뻗은 원뿔
    const THREE = window.THREE, P = [], A = [], I = [], n = 14; for (const e of [-1, 1]) for (let i = 0; i <= n; i++) { const a = i / n * 6.283, o = P.length / 3; P.push(0, 0, 0, e * L, Math.sin(a) * w, Math.cos(a) * w); A.push(0, 1); if (i < n) I.push(o, o + 1, o + 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(A, 1)); g.setIndex(I);
    return new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uCol: GX.u(GX.V3(...col)) }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'attribute float aT; varying float vT; void main() { vT = aT; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform vec3 uCol; varying float vT; void main() { float k = 1.0 - vT; gl_FragColor = vec4(uCol * k * k * k * 0.16, 1.0); }' }));
  }
  ND.themes.coast = { look, pan, side, floor, build };
})();
