/* ============================================================
 * 네온 드리프트 — 코스 '오로라 고개': 눈 덮인 밤 산길
 *  하늘에 드리운 오로라 · 눈 쌓인 소나무 숲 · 꼬마 전구를 감은 나무 · 불 켜진 통나무집 · 빛나는 얼음 기둥 · 얼음 굴 · 산을 오르는 케이블카 · 내리는 눈
 * ============================================================ */
(() => {
  'use strict';
  const ND = window.ND = window.ND || {}, THREE = window.THREE, GX = ND.gfx, { hex, NEON, tube, smooth, lerp, mixc: mix, mulc: mul, noise } = GX;
  ND.themes = ND.themes || {};
  const MINT = hex('#4dffc3'), ICE = hex('#59d8ff'), LILAC = hex('#b07bff'), WARM = [1, 0.74, 0.40];

  const look = {
    skyZ: [0.008, 0.016, 0.062], skyM: [0.022, 0.085, 0.185], skyH: [0.10, 0.30, 0.38], sunC: [0.05, 0.22, 0.20], sunD: [0.86, 0.36, -0.36], fog: 0.00185, lamp: [1, 0.78, 0.50], lampGap: 36, amb: [0.36, 0.37, 0.46],
    road: { base: [0.045, 0.062, 0.092], side: [0.42, 0.52, 0.72], out: [0.44, 0.54, 0.76], edgeL: MINT, edgeR: LILAC, line: [0.85, 0.92, 1], wet: 1, sideWet: 0.10, pool: 0.45, seam: 0, refl: 0.13 }, rail: [0.09, 0.12, 0.19], stars: 1, disc: { size: 0.042, top: [0.96, 0.99, 1], bottom: [0.78, 0.92, 1] },
  };
  function pan(g, w, h, r) {   // 달빛 받은 눈 산 세 겹
    const ridge = (n, a, b) => { let p = Array.from({ length: n + 1 }, () => a + r() * (b - a)); p[n] = p[0]; for (let k = 0; k < 4; k++) { const q = []; for (let i = 0; i + 1 < p.length; i++) q.push(p[i], (p[i] + p[i + 1]) / 2 + (r() - 0.5) * (b - a) * 0.55 / Math.pow(1.7, k)); q.push(p[p.length - 1]); p = q; } return p; };
    for (let k = 0; k < 3; k++) {
      const p = ridge(9 + k * 5, 0.42 - k * 0.11, 0.86 - k * 0.20), n = p.length - 1, X = i => i / n * w, Y = i => h * (1 - Math.max(0.05, p[i])); const f = g.createLinearGradient(0, h * 0.15, 0, h); f.addColorStop(0, ['#4b7796', '#33597a', '#1d3a58'][k]); f.addColorStop(1, ['#24506a', '#1b4058', '#123049'][k]); g.fillStyle = f; g.beginPath(); g.moveTo(0, h); for (let i = 0; i <= n; i++) g.lineTo(X(i), Y(i)); g.lineTo(w, h); g.fill();
      for (let i = 0; i < n; i++) if (Y(i + 1) > Y(i)) { g.fillStyle = `rgba(6,20,44,${0.34 - k * 0.05})`; g.beginPath(); g.moveTo(X(i), Y(i)); g.lineTo(X(i + 1), Y(i + 1)); g.lineTo(X(i + 1) - 4, Y(i + 1) + 34 + r() * 30); g.lineTo(X(i) + 1, Y(i) + 20); g.fill(); } else { g.fillStyle = `rgba(190,240,255,${0.20 - k * 0.045})`; g.beginPath(); g.moveTo(X(i), Y(i)); g.lineTo(X(i + 1), Y(i + 1)); g.lineTo(X(i + 1) - 2, Y(i + 1) + 26 + r() * 26); g.fill(); }
    }
  }
  const TUN = 1.7;
  const side = tr => { const list = Array.from({ length: tr.n }, (_, i) => tr.inTunnel(i * tr.ds) ? { D: tr.W + TUN, E: tr.W + TUN, X: tr.W + TUN + 0.02, Y: 0.1 } : { D: tr.W + 5, E: tr.W + 1.7, X: tr.W + 9.5, Y: -1.2 }); return i => list[i]; };

  function build(kit) {
    const { tr, r, strip } = kit, n1 = noise(61), n2 = noise(62), n3 = noise(63), H = tr.W + 0.35;
    // 언 길에 비치는 오로라: 띠 그림 위쪽을 초록·보라 물결로
    for (const sd of [-1, 1]) for (let s = 0; s < tr.len; s += 8) { const a = 0.5 + 0.5 * n3(s / 70, sd * 5), b = 0.5 + 0.5 * n3(s / 110, sd * 9 + 3), c = mix([0.16, 1.0, 0.62], [0.55, 0.30, 1.0], b); for (let k = 0; k < 6; k++) strip.rect(sd, s, s + 8, 11 + k * 6, 17 + k * 6, c, 0.62 * a * a * (1 - k / 7)); strip.rect(sd, s, s + 8, 0, 1.2, [0.34, 0.44, 0.64], 0.8); }
    // ---------- 눈밭과 산 ----------
    const G = GX.land(kit, { cell: 13, pad: 230,
      height: v => { const e = v.d, q = kit.tunnelNear(v.s, 4) ? 0 : 1; return v.y - 1.7 + smooth(16, 34, e) * (2.4 + 2.2 * n1(v.x / 23, v.z / 23)) + smooth(26, 90, e) * (9 + 11 * n1(v.x / 58, v.z / 58)) * (0.4 + 0.6 * q) + smooth(80, 230, e) * (34 + 34 * n2(v.x / 130, v.z / 130)); },
      color: (v, ny) => { const w = n1(v.x / 15, v.z / 15), snowc = mix([0.80, 0.92, 1.12], [0.62, 0.80, 1.08], 0.5 + 0.5 * n2(v.x / 50, v.z / 50)), c = mix([0.22, 0.27, 0.42], snowc, smooth(0.60, 0.80, ny + w * 0.07)), a = 0.5 + 0.5 * n3(v.x / 90, v.z / 90); return [c[0] * (0.92 + 0.08 * a), c[1] * (0.95 + 0.14 * a), c[2] * (1 + 0.03 * a)]; },
      amb: [0.225, 0.32, 0.48], sun: [0.25, 0.44, 0.48] });
    // ---------- 소나무 숲 ----------
    const dark = [0.022, 0.062, 0.075], snowC = [0.50, 0.66, 0.90], put = []; let deco = 0;
    const plant = (x, z, h, v, lit) => { const y = G.at(x, z) - 0.5, B = kit.bag(v.s), top = GX.pine(B, [x, y, z], h, r, dark, snowC, h > 9 ? 7 : 6); put.push([x, z, h * 0.3]); if (v.d < 40) { strip.rect(v.side, v.s - h * 0.2, v.s + h * 0.2, 0, h * 0.5, dark, 0.9); strip.rect(v.side, v.s - h * 0.1, v.s + h * 0.1, h * 0.5, h, mix(dark, snowC, 0.35), 0.9); }
      if (lit) { const g = kit.glow(v.s); for (let i = 0; i < 26; i++) { const t = i / 26, a = t * 21, q = h * 0.27 * (1 - t) + 0.25; g.add([x + Math.cos(a) * q, y + h * (0.16 + 0.78 * t), z + Math.sin(a) * q], hex(NEON[(i * 3 + deco) % 8]), 0.85, 0.95); } g.add([top[0], top[1] + 0.3, top[2]], [1, 0.86, 0.4], 3.2, 1); kit.haze(v.s).add([x, y + h * 0.5, z], hex(NEON[deco % 8]), h * 0.75, 0.16); for (let k = 0; k < 6; k++) strip.rect(v.side, v.s - 1.6 + r() * 3, v.s - 1 + r() * 3, h * 0.15 * k + 0.5, h * 0.15 * k + 1.3, hex(NEON[(k * 3 + deco) % 8]), 1); deco++; } };
    for (const sd of [-1, 1]) for (let s = 14 + sd * 6; s < tr.len - 4; s += 9 + r() * 9) { if (kit.tunnelNear(s, 26)) continue; const f = kit.spot(s), d = sd * (H + 11 + r() * 8), x = f.p[0] + f.r[0] * d, z = f.p[2] + f.r[2] * d; if (!kit.clear(x, z, s, 17)) continue; plant(x, z, 7 + r() * 6, { s, d: Math.abs(d), side: sd }, r() < 0.17); }
    for (let q = 0, m = 0; q < 3400 && m < 620; q++) { const x = lerp(G.box[0], G.box[2], r()), z = lerp(G.box[1], G.box[3], r()), v = G.near(x, z); if (v.d < 29 || v.d > 165 || n1(x / 40, z / 40) + r() * 0.9 < 0.25 || kit.tunnelNear(v.s, 12) && v.d < 34) continue; if (put.some(p => Math.abs(p[0] - x) + Math.abs(p[1] - z) < 5.5)) continue; plant(x, z, 7 + r() * 8, v, false); m++; }
    // ---------- 가로등 · 전구 줄 ----------
    for (let k = 0; k * 36 + 18 < tr.len; k++) { const s = k * 36 + 18; if (kit.tunnelNear(s, 5)) continue; const f = kit.spot(s), B = kit.bag(s), dk = [0.07, 0.08, 0.13]; for (const sd of [-1, 1]) { const x = sd * (H + 0.85), l = sd * tr.W * 0.62, q = (d, h, o = 0) => kit.on(f, d, h, o); tube(B, q(x, 0), q(x, 6.6), 0.17, dk, 1); tube(B, q(x, 6.6), q(l, 7.1), 0.12, dk, 1); B.quad(kit.on(f, l + 0.6, 6.95, -0.24), kit.on(f, l + 0.6, 6.95, 0.24), kit.on(f, l - 0.6, 6.95, 0.24), kit.on(f, l - 0.6, 6.95, -0.24), look.lamp, 1.5); kit.glow(s).add(q(l, 6.9), look.lamp, 1.8, 0.9); kit.haze(s).add(q(l, 6.8), look.lamp, 6.5, 0.13); } if (k % 4 === 2) GX.bulbs(kit, s + 9, H + 0.9, 7.6, 1.7, [WARM, MINT, LILAC, [1, 0.4, 0.5]], 13); }
    // ---------- 빛나는 얼음 기둥: 굽이 바깥 ----------
    for (let s = 20; s < tr.len; s += 17) { const k = tr.k[Math.floor(s / tr.ds) % tr.n]; if (Math.abs(k) < 0.006 && r() < 0.72 || kit.tunnelNear(s, 14)) continue; const sd = Math.abs(k) < 0.006 ? (r() < 0.5 ? 1 : -1) : k > 0 ? -1 : 1, f = kit.spot(s), d = sd * (H + 5.5 + r() * 3), x = f.p[0] + f.r[0] * d, z = f.p[2] + f.r[2] * d, y = G.at(x, z), h = 3 + r() * 4, c = [ICE, LILAC, MINT][Math.floor(r() * 3)]; if (!kit.clear(x, z, s, 16)) continue; GX.crystal(kit.bag(s), [x, Math.max(y, f.p[1] - 2), z], h, r, c); kit.haze(s).add([x, f.p[1] + h * 0.4, z], c, h * 1.4, 0.34); strip.rect(sd, s - 1.2, s + 1.2, 0, h, c, 1); }
    // ---------- 통나무집 ----------
    for (let q = 0, m = 0; q < 900 && m < 20; q++) { const s = r() * tr.len, sd = r() < 0.5 ? -1 : 1, d = 27 + r() * 26, f = kit.spot(s), x = f.p[0] + f.r[0] * sd * d, z = f.p[2] + f.r[2] * sd * d; if (kit.tunnelNear(s, 30) || !kit.clear(x, z, s, 26) || put.some(p => Math.hypot(p[0] - x, p[1] - z) < 7.5 && p[2] > 5) || put.filter(p => Math.hypot(p[0] - x, p[1] - z) < 6).length > 1) continue; put.push([x, z, 9]); m++; const y = G.at(x, z), w = 8 + r() * 3, h = 4.2, B = kit.bag(s); GX.house(B, [x, y - 0.2, z], w, 7, h, [-f.r[0] * sd, -f.r[2] * sd], [0.17, 0.10, 0.075], [0.56, 0.70, 0.95], r, { glow: 1.5, gable: 3.2, cell: 2.0 }); const o = [x - f.r[0] * sd * 4.4, y + 2, z - f.r[2] * sd * 4.4]; kit.haze(s).add(o, WARM, 8, 0.34, 0.7); kit.glow(s).add([o[0], y + 3.4, o[2]], WARM, 1.6, 0.9); strip.rect(sd, s - w / 2, s + w / 2, 0.4, 3.6, WARM, 0.9); tube(B, [o[0] + f.t[0] * w * 0.55, y + h + 0.1, o[2] + f.t[2] * w * 0.55], [o[0] - f.t[0] * w * 0.55, y + h + 0.1, o[2] - f.t[2] * w * 0.55], 0.22, hex(NEON[m % 8]), 1.3, r()); }
    // ---------- 얼음 굴 ----------
    for (const t of tr.tunnels) { GX.tunnel(kit, t, { lo: [0.07, 0.20, 0.34], up: [0.05, 0.13, 0.26], rock: [0.26, 0.40, 0.60], cap: [0.52, 0.66, 0.90], left: MINT, right: LILAC, ring: [ICE, LILAC], gap: 13, rough: 0.13, w: 26, h: 20, seed: 15 }); for (let s = t.a + 9; s < t.b - 5; s += 11) for (const sd of [-1, 1]) { const f = kit.spot(s + r() * 5), c = r() < 0.5 ? ICE : LILAC; GX.crystal(kit.bag(s), kit.on(f, sd * (tr.W + 1.1), 0.1), 1.4 + r() * 1.4, r, c, 0.2); kit.glow(s).add(kit.on(f, sd * (tr.W + 1.0), 0.9), c, 2.4, 0.4); } }
    // ---------- 하늘: 오로라 · 별똥별 · 케이블카 ----------
    const c = [0, 0, 0]; for (let i = 0; i < tr.n; i++) for (let q = 0; q < 3; q++) c[q] += tr.P[i * 3 + q] / tr.n; const arc = (R, a0, a1, n, w = 0) => Array.from({ length: n }, (_, i) => { const a = a0 + (a1 - a0) * i / (n - 1), q = R * (1 + w * Math.sin(i * 2.1)); return [c[0] + Math.cos(a) * q, c[2] + Math.sin(a) * q]; });
    kit.actor(GX.curtain([
      { pts: arc(820, -0.9, 0.95, 9, 0.12), y: 190, h: 360, lo: [0.10, 1.0, 0.52], hi: [0.45, 0.22, 1.0], a: 0.95 }, { pts: arc(1050, -0.3, 1.9, 9, 0.10), y: 260, h: 420, lo: [0.10, 0.92, 0.72], hi: [0.70, 0.20, 0.95], a: 0.75 },
      { pts: arc(780, 1.7, 3.9, 10, 0.13), y: 190, h: 340, lo: [0.12, 1.0, 0.50], hi: [0.30, 0.35, 1.0], a: 0.9 }, { pts: arc(980, 3.2, 5.4, 10, 0.10), y: 240, h: 400, lo: [0.16, 0.96, 0.66], hi: [0.80, 0.20, 0.80], a: 0.8 }, { pts: [[c[0] - 620, c[2] - 240], [c[0] - 260, c[2] + 80], [c[0] + 120, c[2] - 140], [c[0] + 480, c[2] + 160], [c[0] + 820, c[2] - 60]], y: 330, h: 300, lo: [0.14, 1.0, 0.60], hi: [0.55, 0.30, 1.0], a: 0.6 },
    ]), 7);
    const star = []; for (let i = 0; i < 5; i++) { const a = i * 1.3, R = 700; star.push({ a: [c[0] + Math.cos(a) * R, 420, c[2] + Math.sin(a) * R], b: [c[0] + Math.cos(a + 0.9) * R, 150, c[2] + Math.sin(a + 0.9) * R], n: 1, v: 95, col: [0.85, 0.95, 1], size: 2.2, tail: 90, al: 1.1 }); } kit.actor(GX.flow(star), 13);
    const cab = [], B0 = new GX.Bag(); for (const [s0, s1, h] of [[tr.len * 0.16, tr.len * 0.40, 26], [tr.len * 0.62, tr.len * 0.30, 34]]) { const a = kit.spot(s0), b = kit.spot(s1), A = [a.p[0], a.p[1] + h, a.p[2]], E = [b.p[0], b.p[1] + h, b.p[2]], L = Math.hypot(E[0] - A[0], E[2] - A[2]), n = [-(E[2] - A[2]) / L * 2.4, (E[0] - A[0]) / L * 2.4]; for (const e of [-1, 1]) { const p = [A[0] + n[0] * e, A[1], A[2] + n[1] * e], q = [E[0] + n[0] * e, E[1], E[2] + n[1] * e]; tube(B0, p, q, 0.14, [0.16, 0.20, 0.28], 1); cab.push({ a: e > 0 ? p : q, b: e > 0 ? q : p, n: Math.round(L / 34), v: 7, col: e > 0 ? [1, 0.75, 0.4] : [0.5, 0.95, 1], size: 1.7, al: 1 }); } for (let i = 1; i < 4; i++) { const t = i / 4, x = lerp(A[0], E[0], t), z = lerp(A[2], E[2], t), y = lerp(A[1], E[1], t), v = G.near(x, z); if (v.d < 16) continue; tube(B0, [x, G.at(x, z) - 1, z], [x, y, z], 0.8, [0.12, 0.15, 0.22], 1); tube(B0, [x - n[0], y, z - n[1]], [x + n[0], y, z + n[1]], 0.5, [0.12, 0.15, 0.22], 1); } } kit.actor(new THREE.Mesh(B0.geo(), GX.worldMat()), 1); kit.actor(GX.flow(cab), 13);
    // ---------- 눈 ----------
    const sn = GX.snow(520, null, [0.80, 0.92, 1.0]); kit.actor(sn, 26); kit.view((st, view) => { const v = sn.userData.vel.value; if (!st) { v.set(0, -0.05, 0); return; } const f = kit.spot(st.s), k = Math.min(1.5, (st.v || 0) * 0.017); v.set(f.t[0] * k, f.t[1] * k - 0.05, f.t[2] * k); sn.visible = !tr.inTunnel(st.s); });
  }
  ND.themes.aurora = { look, pan, side, build };
})();
