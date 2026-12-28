/* ============================================================
 * 네온 드리프트 — 땅과 자연 (언덕·바닷가·눈밭, 나무·집·굴, 불꽃놀이·오로라·눈)
 *
 *  land(kit, { height, color }) : 길을 따라 이어지는 땅. 길 가까이는 길보다 조금 낮게, 멀어지면 코스가 적은 모양대로
 *     v = { x, z, d 가장 가까운 길까지, y 그 둘레 길의 높이, s 그 길의 자리, side 길에서 어느 쪽, inside 코스가 두른 안쪽 }
 *     → { at(x, z) 땅 높이, near(x, z) v } · grain: 거친 결의 촘촘함(1/m) · veins(v, 높이): 땅 틈의 달아오른 금 0~1
 *  tunnel · palm · pine · rock · house · lantern 줄 … : 덩어리(Bag)에 담음
 *  fireworks · fountain(솟구치는 불똥) · fires(타오르는 불) · curtain(오로라) · snow(눈·꽃잎·불씨) : 셰이더가 시간으로 움직임
 * ============================================================ */
(() => {
  'use strict';
  const ND = window.ND = window.ND || {}, THREE = window.THREE, GX = ND.gfx, { U, u, V3, rng, tube } = GX;
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t, mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

  function noise(seed) {   // 이어지는 잡음 -1~1
    const r = rng(seed), g = Float32Array.from({ length: 256 }, () => r() * 2 - 1), p = Uint8Array.from({ length: 256 }, () => r() * 256), at = (i, j) => g[(p[i & 255] + j) & 255];
    return (x, z) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, h = z - j, a = f * f * (3 - 2 * f), b = h * h * (3 - 2 * h); return lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b); };
  }

  // ---------- 땅 ----------
  function land(kit, o) {
    const { tr, look: L } = kit, C = o.cell || 13, pad = o.pad || 230, st = 4, pts = []; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < tr.n; i += st) { const x = tr.P[i * 3], z = tr.P[i * 3 + 2]; pts.push([x, tr.P[i * 3 + 1], z, i]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    x0 -= pad; z0 -= pad; const nx = Math.ceil((x1 + pad - x0) / C) + 1, nz = Math.ceil((z1 + pad - z0) / C) + 1, m = pts.length, H = new Float32Array(nx * nz), col = new Float32Array(nx * nz * 3), info = [];
    const near = (x, z) => {
      let best = 1e12, bi = 0, sw = 0, sy = 0, inside = false;
      for (let a = 0, b = m - 1; a < m; b = a++) { const p = pts[a], q = pts[b], dx = p[0] - x, dz = p[2] - z, e = dx * dx + dz * dz, w = 1 / (e * e + 1); sw += w; sy += w * p[1]; if (e < best) { best = e; bi = p[3]; } if ((p[2] > z) !== (q[2] > z) && x < (q[0] - p[0]) * (z - p[2]) / (q[2] - p[2]) + p[0]) inside = !inside; }
      let d2 = 1e12, i0 = bi; for (let k = -st; k <= st; k++) { const i = (bi + k + tr.n) % tr.n, dx = tr.P[i * 3] - x, dz = tr.P[i * 3 + 2] - z, e = dx * dx + dz * dz; if (e < d2) { d2 = e; i0 = i; } }
      const a = i0 * 3, rx = x - tr.P[a], rz = z - tr.P[a + 2], d = Math.sqrt(d2), f = smooth(60, 18, d); return { x, z, d, y: lerp(sy / sw, tr.P[a + 1], f), s: i0 * tr.ds, side: rx * tr.R[a] + rz * tr.R[a + 2] >= 0 ? 1 : -1, inside };
    };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const v = near(x0 + i * C, z0 + j * C); info.push(v); H[j * nx + i] = o.height(v); }
    const sun = U.uSunD.value; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const at = (a, b) => H[Math.min(nz - 1, Math.max(0, b)) * nx + Math.min(nx - 1, Math.max(0, a))], gx = (at(i + 1, j) - at(i - 1, j)) / (2 * C), gz = (at(i, j + 1) - at(i, j - 1)) / (2 * C), l = Math.hypot(gx, 1, gz), k = j * nx + i, ny = 1 / l, li = Math.max(0, (-gx * sun.x + sun.y + -gz * sun.z) / l), c = o.color(info[k], ny, H[k]), s = o.sun || L.sunC, am = o.amb || L.amb;
      for (let q = 0; q < 3; q++) col[k * 3 + q] = c[q] * (am[q] * (0.75 + 0.5 * ny) + s[q] * li);
    }
    const T = 24; for (let b = 0; b < nz - 1; b += T) for (let a = 0; a < nx - 1; a += T) {
      const w = Math.min(T, nx - 1 - a), h = Math.min(T, nz - 1 - b), P = [], A = [], Q = [], I = []; let top = -1e9;
      for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) { const k = (b + j) * nx + a + i; P.push(x0 + (a + i) * C, H[k], z0 + (b + j) * C); A.push(col[k * 3], col[k * 3 + 1], col[k * 3 + 2], 1); if (o.grain) Q.push((x0 + (a + i) * C) * o.grain, (z0 + (b + j) * C) * o.grain + H[k] * o.grain * 0.7, 7, o.veins ? o.veins(info[k], H[k]) : 0); else Q.push(0, 0, 0, 0); top = Math.max(top, H[k]); }
      if (top < (o.sea === undefined ? -1e9 : o.sea) - 0.5) continue;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const p = j * (w + 1) + i, q = p + w + 1; if ((i + j) % 2) I.push(p, q, q + 1, p, q + 1, p + 1); else I.push(p, q, p + 1, p + 1, q, q + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(A, 4)); g.setAttribute('aT', new THREE.Float32BufferAttribute(Q, 4)); g.setIndex(I); g.computeBoundingSphere(); kit.tile(g);
    }
    // 삼각형 모양 그대로의 높이 (나무가 뜨거나 묻히지 않게 살짝 낮춰 심음)
    const at = (x, z) => { const X = Math.min(nx - 1.001, Math.max(0, (x - x0) / C)), Z = Math.min(nz - 1.001, Math.max(0, (z - z0) / C)), i = Math.floor(X), j = Math.floor(Z), f = X - i, h = Z - j, q = (a, b) => H[(j + b) * nx + i + a]; return lerp(lerp(q(0, 0), q(1, 0), f), lerp(q(0, 1), q(1, 1), f), h); };
    return { at, near, box: [x0, z0, x0 + (nx - 1) * C, z0 + (nz - 1) * C] };
  }

  // ---------- 굴: 안쪽 벽 · 네온 줄 · 빛 고리 · 겉을 덮은 바위 ----------
  function tunnel(kit, t, o) {
    const { tr, strip, r } = kit, D = tr.W + 1.7, top = 7.2, sec = [[-D, 0.12], [-D, 4.4], [-D + 1.6, 6.3], [-D * 0.42, top], [D * 0.42, top], [D - 1.6, 6.3], [D, 4.4], [D, 0.12]], step = 6, nz = noise(o.seed || 5), n = sec.length;
    const pt = (f, d, h) => [f.p[0] + f.r[0] * d, f.p[1] + f.r[1] * Math.max(-D, Math.min(D, d)) + h, f.p[2] + f.r[2] * d], rough = (s, i) => { const a = 1.02 + (o.rough || 0) * (0.5 + 0.5 * nz(s * 0.13 + i * 7.3, i * 3.1)); return [sec[i][0] * (i > 0 && i < n - 1 ? a : 1), sec[i][1] * (i > 1 && i < n - 2 ? a : 1)]; };
    const hull = (s, i) => { const a = Math.PI * (1 - i / (n - 1)), e = 1 + 0.16 * nz(s * 0.045, i * 1.7) + 0.1 * nz(s * 0.12, i * 3.7 + 9), R = o.w || 25; return [Math.cos(a) * R * e, i === 0 || i === n - 1 ? -9 : -1 + Math.sin(a) * (o.h || 19) * e]; };
    for (let s = t.a; s < t.b - 0.1; s += step) {
      const s2 = Math.min(t.b, s + step), f = kit.spot(s), g = kit.spot(s2), B = kit.bag(s);
      for (let i = 0; i + 1 < n; i++) { const a = rough(s, i), b = rough(s2, i), c = rough(s2, i + 1), d = rough(s, i + 1), k = 0.75 + 0.5 * r(), cc = v => mul(mix(o.lo, o.up, smooth(1, 6, v[1])), k); B.quad(pt(f, ...a), pt(g, ...b), pt(g, ...c), pt(f, ...d), [cc(a), cc(b), cc(c), cc(d)], 1); }
      for (let i = 0; i + 1 < n; i++) { const a = hull(s, i), b = hull(s2, i), c = hull(s2, i + 1), d = hull(s, i + 1), k = 0.8 + 0.4 * r(), cc = v => mul(mix(o.rock, o.cap || o.rock, smooth(4, 15, v[1])), k); B.quad(pt(f, ...a), pt(g, ...b), pt(g, ...c), pt(f, ...d), [cc(a), cc(b), cc(c), cc(d)], 1); }
      for (const sd of [-1, 1]) { const c = sd < 0 ? o.left : o.right; B.quad(pt(f, sd * (D - 0.12), 1.9), pt(g, sd * (D - 0.12), 1.9), pt(g, sd * (D - 0.12), 2.12), pt(f, sd * (D - 0.12), 2.12), c, 1.25, [s / 40, 0, (s + step) / 40, 1], 3); strip.rect(sd, s, s + step, 0, 48, mul(o.lo, 1.1)); strip.rect(sd, s, s + step, 1.4, 2.6, c, 1); }
    }
    const gap = o.gap || 14; for (let s = t.a + 4, k = 0; s < t.b; s += gap, k++) { const f = kit.spot(s), B = kit.bag(s), c = k % 2 ? o.ring[0] : o.ring[1], w = 0.3, v = p => [p[0] + f.t[0] * w, p[1] + f.t[1] * w, p[2] + f.t[2] * w]; for (let i = 0; i + 1 < n; i++) { const a = pt(f, sec[i][0] * 0.975, sec[i][1] * 0.965), b = pt(f, sec[i + 1][0] * 0.975, sec[i + 1][1] * 0.965), a2 = pt(f, sec[i][0] * 0.95, sec[i][1] * 0.94), b2 = pt(f, sec[i + 1][0] * 0.95, sec[i + 1][1] * 0.94); B.quad(a, v(a), v(b), b, c, 1.4, [-s / 90, 0, -s / 90, 1], 3); B.quad(a, a2, b2, b, c, 1.4, [-s / 90, 0, -s / 90, 1], 3); } for (const sd of [-1, 1]) strip.rect(sd, s - 0.5, s + 0.8, 0, 9, c, 1); kit.haze(s).add(pt(f, 0, 6.4), c, 6, 0.12, 0.5); }
    for (const [s, dir] of [[t.a, 1], [t.b, -1]]) { const f = kit.spot(s), B = kit.bag(s), out = p => [p[0] - f.t[0] * 0.2 * dir, p[1], p[2] - f.t[2] * 0.2 * dir]; const face = (k, i, e) => { const a = hull(s, i), d = sec[i], g = 1.6 * nz(k * 9.1 + i * 2.3, s * 0.11 + i); return [lerp(d[0], a[0], k), lerp(d[1], a[1], k), k > 0 && k < 1 ? 1.2 + g + k : 0, e]; }, fp = v => { const q = pt(f, v[0], v[1]); return [q[0] - f.t[0] * v[2] * dir, q[1], q[2] - f.t[2] * v[2] * dir]; };
      for (let i = 0; i + 1 < n; i++) { const c = sec[i + 1], d = sec[i], w = o.cap || o.rock, K = [0, 0.28, 0.6, 1]; for (let j = 0; j < 3; j++) { const q = [face(K[j + 1], i), face(K[j + 1], i + 1), face(K[j], i + 1), face(K[j], i)], sh = 0.55 + 0.75 * r(); B.quad(...q.map(fp), q.map(v => mul(mix(o.rock, w, smooth(7, 17, v[1])), sh * (j ? 1 : 1.25))), 1); } tube(B, out(pt(f, d[0] * 1.03, d[1] * 1.04)), out(pt(f, c[0] * 1.03, c[1] * 1.04)), 0.42, o.ring[dir > 0 ? 0 : 1], 1.6, 0.2); } kit.haze(s).add(out(pt(f, 0, 5)), o.ring[dir > 0 ? 0 : 1], 13, 0.12, 0.7); }
  }

  // ---------- 여러 코스가 같이 쓰는 조각 ----------
  // 세 점이 이루는 면이 d 쪽 빛을 받는 만큼 0~1 (위를 보는 쪽으로 봄)
  const lightOf = (a, b, c, d) => { const x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], y = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], l = Math.hypot(...n) || 1, s = n[1] < 0 ? -1 : 1; return Math.max(0, (n[0] * d[0] + n[1] * d[1] + n[2] * d[2]) * s / l); };
  // 네모난 막대 (기둥·서까래·뼈). w2 h2: 끝에서의 굵기
  function bar(B, a, b, w, h, col, glow = 1, w2 = w, h2 = h) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, up = Math.abs(d[1]) / l > 0.8; let s = up ? [1, 0, 0] : [-d[2], 0, d[0]]; const sl = Math.hypot(...s) || 1; s = s.map(v => v / sl / 2); const t = up ? [0, 0, 0.5] : [0, 0.5, 0], P = (p, x, y, W, H) => [p[0] + s[0] * x * W + t[0] * y * H, p[1] + s[1] * x * W + t[1] * y * H, p[2] + s[2] * x * W + t[2] * y * H], c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    [0.55, 0.85, 1.25, 0.7].forEach((k, i) => { const p = c[i], q = c[(i + 1) % 4]; B.quad(P(a, ...p, w, h), P(a, ...q, w, h), P(b, ...q, w2, h2), P(b, ...p, w2, h2), mul(col, k), glow); });
  }
  // 고리들을 차례로 이은 몸통 (뼈·머리·로켓). rings [[점…]…], col(몇 번째 고리, 몇 번째 점) → 색. 바깥을 보는 면마다 위에서 오는 빛
  function loft(B, rings, col, glow = 1, dir = [0.3, 0.8, -0.5]) {
    const n = rings[0].length, mid = g => [0, 1, 2].map(q => g.reduce((s, p) => s + p[q], 0) / g.length); for (let i = 0; i + 1 < rings.length; i++) { const A = rings[i], E = rings[i + 1], c = mid([...A, ...E]); for (let j = 0; j < n; j++) { const k = (j + 1) % n, q = [A[j], A[k], E[k], E[j]], x = [0, 1, 2].map(z => q[2][z] - q[0][z]), y = [0, 1, 2].map(z => q[3][z] - q[1][z]), m = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], l = Math.hypot(...m) || 1, o = mid(q), s = (o[0] - c[0]) * m[0] + (o[1] - c[1]) * m[1] + (o[2] - c[2]) * m[2] < 0 ? -1 : 1, li = 0.62 + 0.46 * s * (m[0] * dir[0] + m[1] * dir[1] + m[2] * dir[2]) / l; B.quad(...q, [col(i, j), col(i, k), col(i + 1, k), col(i + 1, j)].map(v => mul(v, li)), glow); } }
  }
  // n 쪽을 보는 동그란 판 (눈·등불)
  function disc(B, p, n, R, col, glow = 1, k = 10, sq = 1) { const l = Math.hypot(...n), z = n.map(v => v / l), a = Math.abs(z[1]) > 0.9 ? [1, 0, 0] : [z[2], 0, -z[0]], al = Math.hypot(...a), x = a.map(v => v / al), y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], q = i => { const t = i / k * 6.2832, c = Math.cos(t) * R, s = Math.sin(t) * R * sq; return [p[0] + x[0] * c + y[0] * s, p[1] + x[1] * c + y[1] * s, p[2] + x[2] * c + y[2] * s]; }; for (let i = 0; i < k; i++) B.tri(q(i), q(i + 1), p, col, glow); }

  // ---------- 심고 세우는 것들 ----------
  //  p 뿌리 자리, h 키
  function palm(B, p, h, r, bark, leaf, tip) {
    const lean = r() * 6.28, k = 0.05 + r() * 0.09, bend = t => [p[0] + Math.cos(lean) * k * h * t * t, p[1] + h * t, p[2] + Math.sin(lean) * k * h * t * t], n = 4, w = t => 0.2 - 0.1 * t;
    for (let i = 0; i < n; i++) { const a = bend(i / n), b = bend((i + 1) / n), wa = w(i / n), wb = w((i + 1) / n); for (const [x, z] of [[1, 0], [0, 1]]) B.quad([a[0] - x * wa, a[1], a[2] - z * wa], [a[0] + x * wa, a[1], a[2] + z * wa], [b[0] + x * wb, b[1], b[2] + z * wb], [b[0] - x * wb, b[1], b[2] - z * wb], bark, 1); }
    const c = bend(1), m = 8, ph = r() * 6.28; for (let i = 0; i < m; i++) { const a = ph + i / m * 6.283 + (r() - 0.5) * 0.3, L = h * (0.34 + r() * 0.1), up = 0.55 - r() * 0.25, d = [Math.cos(a), Math.sin(a)], s = [-d[1], d[0]], q = [[0, 0, 0.1], [0.4, up * 0.42, 0.34], [0.78, up * 0.12, 0.28], [1, -0.32, 0.03]]; for (let j = 0; j < 3; j++) { const A = q[j], E = q[j + 1], P = (v, e) => [c[0] + d[0] * v[0] * L + s[0] * v[2] * e, c[1] + v[1] * L - Math.abs(e) * v[2] * 0.35, c[2] + d[1] * v[0] * L + s[1] * v[2] * e], k0 = j / 3, k1 = (j + 1) / 3, c0 = mix(leaf, tip, k0), c1 = mix(leaf, tip, k1); for (const e of [-1, 1]) B.quad(P(A, 0), P(E, 0), P(E, e), P(A, e), [mul(c0, 1.25), mul(c1, 1.25), c1, c0], 1); } }
    return c;
  }
  function pine(B, p, h, r, dark, snow, n = 6) {
    const w = h * (0.24 + r() * 0.06), a0 = r() * 6.28; tube(B, p, [p[0], p[1] + h * 0.2, p[2]], h * 0.045, [0.06, 0.045, 0.06], 1);
    for (let k = 0; k < 3; k++) { const y0 = p[1] + h * (0.13 + k * 0.25), y1 = p[1] + h * (0.55 + k * 0.225), R = w * (1 - k * 0.27), t = [p[0], y1, p[2]]; for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283, b = a0 + (i + 1) / n * 6.283, P = q => [p[0] + Math.cos(q) * R, y0 + (i % 2 ? 0.04 : -0.04) * h, p[2] + Math.sin(q) * R], s = 0.7 + 0.5 * ((i * 5) % 3) / 2; B.tri(P(a), P(b), t, [mul(dark, s), mul(dark, s * 1.15), mix(dark, snow, 0.55 + k * 0.2)], 1); } }
    return [p[0], p[1] + h, p[2]];
  }
  function rock(B, p, R, r, c, cap, flat = 0.7) {   // 울퉁불퉁한 돌
    const n = 6, a0 = r() * 6.28, ring = (k, y) => Array.from({ length: n }, (_, i) => { const a = a0 + i / n * 6.283, e = R * k * (0.75 + r() * 0.5); return [p[0] + Math.cos(a) * e, p[1] + y * R * flat * (0.85 + r() * 0.3), p[2] + Math.sin(a) * e]; }), A = ring(1, -0.3), M = ring(0.86, 0.5), T = [p[0], p[1] + R * flat * (0.95 + r() * 0.25), p[2]];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, k = 0.7 + r() * 0.55; B.quad(A[i], A[j], M[j], M[i], mul(c, k), 1); B.tri(M[i], M[j], T, [mul(c, k * 1.1), mul(c, k * 1.1), cap || mul(c, k * 1.3)], 1); }
  }
  function crystal(B, p, h, r, col, lean = 0.35) {   // 빛나는 얼음 기둥 뭉치
    const n = 3 + Math.floor(r() * 3); for (let q = 0; q < n; q++) { const a = r() * 6.28, L = h * (q ? 0.35 + r() * 0.45 : 1), w = L * 0.13, d = [Math.cos(a) * lean * (q ? 1 : 0.2), Math.sin(a) * lean * (q ? 1 : 0.2)], o = [p[0] + d[0] * h * 0.3, p[1] - 0.3, p[2] + d[1] * h * 0.3], P = (i, y, k) => [o[0] + d[0] * L * y + Math.cos(a + i / 5 * 6.283) * w * k, o[1] + L * y, o[2] + d[1] * L * y + Math.sin(a + i / 5 * 6.283) * w * k], T = [o[0] + d[0] * L, o[1] + L * 1.02, o[2] + d[1] * L]; for (let i = 0; i < 5; i++) { const s = 0.4 + 0.6 * ((i * 2) % 5) / 4, lo = mul(col, 0.35 * s), hi = mix(mul(col, s * 1.1), [1, 1, 1], 0.12); B.quad(P(i, 0, 0.8), P(i + 1, 0, 0.8), P(i + 1, 0.76, 1), P(i, 0.76, 1), [lo, lo, hi, hi], 1); B.tri(P(i, 0.76, 1), P(i + 1, 0.76, 1), T, [hi, hi, mix(col, [1, 1, 1], 0.6)], 1.1); } }
  }
  // 네모 집: 벽 네 면(창문) + 지붕. f 앞을 볼 방향 [x, z]
  function house(B, p, w, d, h, f, wall, roof, r, o = {}) {
    const s = [-f[1], f[0]], P = (a, b, y) => [p[0] + s[0] * a + f[0] * b, p[1] + y, p[2] + s[1] * a + f[1] * b], c = [P(-w / 2, d / 2, 0), P(w / 2, d / 2, 0), P(w / 2, -d / 2, 0), P(-w / 2, -d / 2, 0)], up = (q, y) => [q[0], p[1] + y, q[2]], u0 = Math.floor(r() * 16) / 16, v0 = Math.floor(r() * 16) / 16, cell = o.cell || 2.4;
    for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4], L = i % 2 ? d : w, k = [1, 0.8, 0.62, 0.8][i]; B.quad([a[0], a[1] - 3, a[2]], [b[0], b[1] - 3, b[2]], a[1] < b[1] ? up(b, 0) : up(b, 0), up(a, 0), mul(wall, k * 0.7), 1); B.quad(up(a, 0), up(b, 0), up(b, h), up(a, h), mul(wall, k), o.glow || 0.8, [u0, v0, u0 + Math.max(1, Math.round(L / cell)) / 16, v0 + Math.max(1, Math.round(h / cell)) / 16], 1); }
    if (o.gable) { const g = o.gable, e = 0.5, A = [P(-w / 2 - e, d / 2 + e, h), P(w / 2 + e, d / 2 + e, h), P(w / 2 + e, -d / 2 - e, h), P(-w / 2 - e, -d / 2 - e, h)], T0 = P(-w / 2 - e, 0, h + g), T1 = P(w / 2 + e, 0, h + g); B.quad(A[0], A[1], T1, T0, roof, 1); B.quad(A[2], A[3], T0, T1, mul(roof, 0.8), 1); B.tri(P(w / 2, d / 2, h), P(w / 2, -d / 2, h), P(w / 2, 0, h + g * 0.95), mul(wall, 0.8), 1); B.tri(P(-w / 2, d / 2, h), P(-w / 2, -d / 2, h), P(-w / 2, 0, h + g * 0.95), mul(wall, 0.8), 1); }
    else B.quad(up(c[0], h), up(c[1], h), up(c[2], h), up(c[3], h), roof, 1);
    return P;
  }
  // 길을 가로지르는 꼬마 등불 줄
  function bulbs(kit, s, W, h, drop, cols, n = 13) { const f = kit.spot(s), B = kit.bag(s), G = kit.glow(s), q = i => { const p = kit.on(f, 0, 0), d = -W + 2 * W * i / n; return [p[0] + f.r[0] * d, p[1] + h - Math.sin(i / n * Math.PI) * drop, p[2] + f.r[2] * d]; }; for (let i = 0; i < n; i++) tube(B, q(i), q(i + 1), 0.05, [0.08, 0.06, 0.09], 1); for (let i = 1; i < n; i++) { const a = q(i), c = cols[i % cols.length], z = 0.2; for (const [x, w] of [[f.r[0] * z, f.r[2] * z], [f.t[0] * z, f.t[2] * z]]) B.quad([a[0] - x, a[1] - 0.46, a[2] - w], [a[0] + x, a[1] - 0.46, a[2] + w], [a[0] + x, a[1] - 0.04, a[2] + w], [a[0] - x, a[1] - 0.04, a[2] - w], mix(c, [1, 1, 1], 0.3), 1.2); G.add([a[0], a[1] - 0.25, a[2]], c, 1.35, 0.6); } }

  // ---------- 불꽃놀이: { p 터지는 자리, col, r 크기, T 몇 초마다, o 처음 엇갈림 } ----------
  function fireworks(list) {
    const r = rng(91), A = [], D = [], C = []; for (const f of list) { const n = f.n || 70; for (let i = 0; i <= n; i++) { let x = 0, y = 0, z = 0; if (i) { const q = 1 - 2 * (i - 0.5) / n, a = i * 2.39996, e = Math.sqrt(1 - q * q), k = f.ring ? 1 : 0.82 + r() * 0.25; if (f.ring) { x = Math.cos(a * 1.0) * k; y = Math.sin(a) * 0.35 * k; z = Math.sin(a) * k; } else { x = Math.cos(a) * e * k; y = q * k; z = Math.sin(a) * e * k; } } A.push(f.p[0], f.p[1], f.p[2], f.o || 0); D.push(x * f.r, y * f.r, z * f.r, f.T); const c = i && f.col2 && i % 2 ? f.col2 : f.col; C.push(c[0], c[1], c[2], f.r * 0.036 * (i ? 1 : 1.2)); } }
    const g = GX.quads(A.length / 4, { aA: A, aD: D, aC: C });
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 aA, aD, aC; uniform float uTime; varying vec4 vC; varying vec2 vQ;
void main() { float t = mod(uTime + aA.w, aD.w), up = 1.0, l = length(aD.xyz), k = clamp((t - up) / 2.4, 0.0, 1.0), e = 1.0 - exp(-4.0 * k); vec3 p = aA.xyz, v = vec3(0.0, 9.0, 0.0); float al = 0.0;
  if (t < up) { float q = 1.0 - t / up; p.y -= q * q * 70.0; al = l < 0.001 ? 0.9 : 0.0; } else if (l > 0.001) { p += aD.xyz * e; p.y -= k * k * l * 0.55; v = aD.xyz * exp(-4.0 * k) * 0.24 - vec3(0.0, k * l * 0.06, 0.0); al = (1.0 - k) * (1.0 - k) * (0.6 + 0.4 * sin(uTime * 34.0 + aD.x * 9.0)) * 1.8; } else if (t < up + 0.16) { al = 1.0; }
  vec4 a = viewMatrix * vec4(p, 1.0), b = viewMatrix * vec4(p - v, 1.0); vec2 s = a.xy / max(-a.z, 0.1) - b.xy / max(-b.z, 0.1), q = position.xy; float n = length(s); s = n > 1e-5 ? s / n : vec2(0.0, 1.0); float w = aC.w * (l < 0.001 && t >= up ? 14.0 : 1.0); vec4 c = q.y > 0.0 ? a : b; c.xy += (vec2(s.y, -s.x) * q.x + s * q.y) * w; vQ = q; vC = vec4(aC.rgb, al); gl_Position = projectionMatrix * c; if (al <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: `varying vec4 vC; varying vec2 vQ; void main() { float r = max(1.0 - length(vQ), 0.0); gl_FragColor = vec4(mix(vC.rgb, vec3(1.0), r * r * 0.6) * r * r * vC.a * 1.7, 1.0); }` })); return m;
  }
  // ---------- 솟구치는 불똥: { p 나오는 자리, v 처음 빠르기, T 몇 초마다, o 엇갈림, col, size, g 떨어지는 세기, tail 꼬리(초) } ----------
  function fountain(list) {
    const A = [], B = [], C = [], D = []; for (const q of list) { A.push(q.p[0], q.p[1], q.p[2], q.o || 0); B.push(q.v[0], q.v[1], q.v[2], q.T); C.push(q.col[0], q.col[1], q.col[2], q.size); D.push(q.g || 14, q.tail || 0.10, 0, 0); }
    const g = GX.quads(list.length, { aA: A, aB: B, aC: C, aD: D });
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 aA, aB, aC, aD; uniform float uTime; varying vec4 vC; varying vec2 vQ;
void main() { float t = mod(uTime + aA.w, aB.w), k = t / aB.w; vec3 v = aB.xyz - vec3(0.0, aD.x * t, 0.0), p = aA.xyz + aB.xyz * t - vec3(0.0, 0.5 * aD.x * t * t, 0.0); vec4 a = viewMatrix * vec4(p, 1.0), b = viewMatrix * vec4(p - v * aD.y, 1.0); vec2 s = a.xy / max(-a.z, 0.1) - b.xy / max(-b.z, 0.1), q = position.xy; float n = length(s); s = n > 1e-5 ? s / n : vec2(0.0, 1.0); vec4 c = q.y > 0.0 ? a : b; c.xy += (vec2(s.y, -s.x) * q.x + s * q.y) * aC.w * (1.0 - 0.5 * k);
  vQ = q; vC = vec4(mix(vec3(1.0, 0.92, 0.55), aC.rgb, smoothstep(0.0, 0.4, k)), smoothstep(0.0, 0.05, k) * (1.0 - k * k)); gl_Position = projectionMatrix * c; }`,
      fragmentShader: 'varying vec4 vC; varying vec2 vQ; void main() { float r = max(1.0 - length(vQ), 0.0); gl_FragColor = vec4(mix(vC.rgb, vec3(1.0), r * r * 0.4) * r * r * vC.a * 1.9, 1.0); }' })); m.frustumCulled = false; return m;
  }
  // ---------- 타오르는 불: { p 밑자리, w 반너비, h 높이, col 바깥 색, al 세기, k 켜고 끄는 번호(on의 몇 번째. 없으면 늘 켜짐) } ----------
  function fires(list, on) {
    const r = rng(57), A = [], B = [], C = []; for (const q of list) { A.push(q.p[0], q.p[1], q.p[2], r() * 9); B.push(q.w, q.h, q.k === undefined ? -1 : q.k, 0); C.push(q.col[0], q.col[1], q.col[2], q.al || 1); }
    const g = GX.quads(list.length, { aA: A, aB: B, aC: C }), m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uNoise: U.uNoise, uFog: U.uFog, uOn: u(on || new Float32Array(16).fill(1)) }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 aA, aB, aC; uniform float uFog, uOn[16]; varying vec4 vC; varying vec3 vQ;
void main() { float k = aB.z < -0.5 ? 1.0 : uOn[int(aB.z + 0.5)]; vec3 e = cameraPosition - aA.xyz; vec2 s = normalize(vec2(e.z, -e.x) + 1e-4); vec3 p = aA.xyz + vec3(s.x, 0.0, s.y) * position.x * aB.x + vec3(0.0, (position.y * 0.5 + 0.5) * aB.y * k, 0.0); float d = length(e) * uFog; vQ = vec3(position.x, position.y * 0.5 + 0.5, aA.w); vC = vec4(aC.rgb, aC.a * exp(-d * d) * smoothstep(0.02, 0.2, k)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); if (k < 0.02) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: `uniform float uTime; uniform sampler2D uNoise; varying vec4 vC; varying vec3 vQ;
void main() { float y = vQ.y, t = uTime * 0.62 + vQ.z; float n = texture2D(uNoise, vec2(vQ.x * 0.055 + vQ.z, y * 0.10 - t * 0.21)).b - 0.5, m = texture2D(uNoise, vec2(vQ.x * 0.12 - vQ.z, y * 0.17 - t * 0.38)).a - 0.5, x = abs(vQ.x + (n * 1.5 + m * 0.7) * (0.25 + y)), w = (0.16 + 0.95 * sqrt(max(1.0 - y, 0.0))) * smoothstep(-0.10, 0.22, y) * 0.62, a = (1.0 - smoothstep(w * 0.25, w, x)) * (1.0 - smoothstep(0.62, 1.0, y + m * 0.5)) * smoothstep(0.0, 0.07, y);
  vec3 c = mix(vC.rgb, vec3(1.0, 0.86, 0.42), a * a * (1.0 - y * 0.7)) + vec3(1.0, 0.95, 0.8) * a * a * a * 0.35 * (1.0 - y); gl_FragColor = vec4(c * a * vC.a * 1.35, 1.0); }` })); m.frustumCulled = false; return m;
  }
  // ---------- 오로라: 하늘에 드리운 빛 장막 { pts [[x, z]…] 밑선, y 밑 높이, h 키, lo 아래 색, hi 위 색, a 세기 } ----------
  function curtain(list) {
    const P = [], A = [], L = [], H = [], I = []; list.forEach((c, q) => { const n = 70, m = c.pts.length - 1, at = t => { const x = t * m, i = Math.min(m - 1, Math.floor(x)), f = x - i, k = (a, b, d, e) => 0.5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f * f + (3 * b - a - 3 * d + e) * f * f * f), g = j => c.pts[Math.min(m, Math.max(0, j))]; return [0, 1].map(w => k(g(i - 1)[w], g(i)[w], g(i + 1)[w], g(i + 2)[w])); }; for (let i = 0; i <= n; i++) { const p = at(i / n), o = P.length / 3; for (const v of [0, 0.35, 1]) { P.push(p[0], c.y, p[1]); A.push(i / n * m, v, c.h, q * 2.7); L.push(...c.lo, c.a); H.push(...c.hi, Math.min(1, Math.min(i, n - i) / 9)); } if (i < n) I.push(o, o + 3, o + 4, o, o + 4, o + 1, o + 1, o + 4, o + 5, o + 1, o + 5, o + 2); } });
    const g = new THREE.BufferGeometry(), at = (k, v, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); at('position', P, 3); at('aA', A, 4); at('aL', L, 4); at('aH', H, 4); g.setIndex(I);
    return new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uNoise: U.uNoise }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec4 aA, aL, aH; uniform float uTime; varying vec4 vA, vL, vH; void main() { vec3 p = position; float t = uTime * 0.16 + aA.w; p.x += sin(aA.x * 1.7 + t * 1.3) * 46.0 + sin(aA.x * 4.3 - t * 2.0) * 15.0; p.z += cos(aA.x * 1.4 - t) * 46.0 + sin(aA.x * 5.1 + t * 1.7) * 13.0; p.y += aA.y * aA.z * (0.8 + 0.25 * sin(aA.x * 2.3 + t * 2.2)) + sin(aA.x * 1.9 + t * 1.6) * 22.0; vA = aA; vL = aL; vH = aH; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }',
      fragmentShader: 'uniform float uTime; uniform sampler2D uNoise; varying vec4 vA, vL, vH; void main() { float x = vA.x, v = vA.y, n = texture2D(uNoise, vec2(x * 0.16 + uTime * 0.006, vA.w + uTime * 0.009)).g, m = texture2D(uNoise, vec2(x * 0.9 - uTime * 0.012, vA.w * 0.37 + v * 0.03)).r, k = texture2D(uNoise, vec2(x * 0.31 + uTime * 0.02, 0.6 + vA.w)).b, ray = 0.3 + 1.5 * m * m + 0.5 * k, a = smoothstep(0.36, 0.62, n) * ray * smoothstep(0.0, 0.05, v) * exp(-v * (1.6 + 1.6 * k)) * (1.0 - smoothstep(0.7, 1.0, v)); vec3 c = mix(vL.rgb, vH.rgb, smoothstep(0.08, 0.6, v)) + vec3(1.0, 0.25, 0.6) * (1.0 - smoothstep(0.0, 0.09, v)) * 0.45; gl_FragColor = vec4(c * a * vL.a * vH.a, 1.0); }' }));
  }
  // ---------- 눈: 카메라 둘레의 상자 안에 늘 내림 (빠를수록 길쭉하게). o: fall [느린 것, 더해지는 만큼] m/초 (-면 떠오름) · size [작은 것, 더해지는 만큼] · flip 1 꽃잎처럼 팔랑임 · flick 1 불씨처럼 깜박임 ----------
  function snow(n, S, col, o = {}) {
    const r = rng(12), A = new Float32Array(n * 4).map(() => r()), g = GX.quads(n, { aS: A }), [f0, f1] = o.fall || [1.6, 1.6], [z0, z1] = o.size || [0.034, 0.045], q = { uTime: U.uTime, uVel: u(V3(0, 0, 0)), uCol: u(V3(...col)), uFall: u(new THREE.Vector4(f0, f1, z0, z1)), uKind: u(new THREE.Vector2(o.flip || 0, o.flick || 0)) };
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: q, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 aS; uniform float uTime; uniform vec3 uVel; uniform vec4 uFall; uniform vec2 uKind; varying float vA; varying vec2 vQ; void main() { vec3 B = vec3(46.0, 22.0, 46.0), w = aS.xyz * B + vec3(sin(uTime * 0.6 + aS.w * 40.0) * 1.2, -uTime * (uFall.x + aS.w * uFall.y), cos(uTime * 0.5 + aS.w * 30.0) * 1.2) + uTime * vec3(1.4, 0.0, 0.7), p = cameraPosition + mod(w - cameraPosition, B) - B * 0.5; vec4 a = viewMatrix * vec4(p, 1.0), b = viewMatrix * vec4(p + uVel, 1.0); vec2 l = b.xy / max(-b.z, 0.2) - a.xy / max(-a.z, 0.2), q = position.xy; float n = length(l), z = uFall.z + aS.w * uFall.w; l = n > 1e-4 ? l / n : vec2(0.0, 1.0); if (uKind.x > 0.5) { float w = uTime * (0.8 + aS.w) + aS.w * 60.0; l = normalize(l + vec2(sin(w), cos(w)) * 0.8 + 1e-4); q.x *= 0.25 + 0.75 * abs(sin(w * 2.7)); } vec4 c = q.y > 0.0 ? b : a; c.xy += (vec2(l.y, -l.x) * q.x + l * q.y) * z; vQ = position.xy; vA = smoothstep(1.2, 5.0, -a.z) * (1.0 - smoothstep(14.0, 23.0, -a.z)) * (1.0 - uKind.y * (0.5 + 0.5 * sin(uTime * (9.0 + aS.w * 9.0) + aS.w * 90.0))); gl_Position = projectionMatrix * c; }`,
      fragmentShader: 'uniform vec3 uCol; varying float vA; varying vec2 vQ; void main() { float r = max(1.0 - length(vQ), 0.0); gl_FragColor = vec4(uCol * min(r * 1.8, 1.0) * vA * 0.9, 1.0); }' })); m.userData.vel = q.uVel; return m;
  }

  Object.assign(GX, { smooth, lerp, mixc: mix, mulc: mul, noise, lightOf, bar, loft, disc, land, tunnel, palm, pine, rock, crystal, house, bulbs, fireworks, fountain, fires, curtain, snow });
})();
