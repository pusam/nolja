/* ============================================================
 * 네온 드리프트 — 코스 '네온 시티': 비 갠 밤거리
 *  낮은 곳은 한글 네온 간판이 빽빽한 골목, 높은 곳은 하늘이 트인 고가도로 (빌딩 숲 · 하늘을 나는 차 · 홀로그램 고래 · 커다란 달)
 *  ND.themes.city = { look 색·날씨, pan 먼 풍경, side 길 옆 모양, floor 땅, build }
 * ============================================================ */
(() => {
  'use strict';
  const ND = window.ND = window.ND || {}, THREE = window.THREE, GX = ND.gfx, { hex, NEON, SIGN, tube } = GX, TR = ND.track;
  ND.themes = ND.themes || {};
  const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k], mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const PINK = hex('#ff2e9a'), CYAN = hex('#19e3ff'), AMBER = hex('#ffb13b'), VIOLET = hex('#9a5bff'), MINT = hex('#7dffb0');

  const look = {
    skyZ: [0.012, 0.014, 0.065], skyM: [0.095, 0.038, 0.265], skyH: [0.50, 0.12, 0.52], sunC: [0.30, 0.10, 0.30], sunD: [0.978, 0.185, -0.055], fog: 0.0021, lamp: [1, 0.80, 0.56], lampGap: 36, amb: [0.24, 0.19, 0.38],
    road: { base: [0.034, 0.033, 0.052], side: [0.066, 0.058, 0.095], edgeL: PINK, edgeR: CYAN, line: [0.80, 0.85, 0.95], wet: 1, pool: 0.5 }, stars: 0.55, disc: { size: 0.118, top: [1.0, 0.86, 0.98], bottom: [1.0, 0.38, 0.66] },
  };
  // 먼 풍경 (지평선 위 띠): 겹겹이 선 고층 건물 그림자와 창문
  function pan(g, w, h, r) {
    for (let k = 0; k < 3; k++) {
      const col = ['rgba(104,38,134,1)', 'rgba(56,24,96,1)', 'rgba(24,14,56,1)'][k]; let x = 0;
      while (x < w) {
        const bw = (22 + r() * 46) * (1 + k * 0.15), bh = h * (0.16 + r() * (0.58 - k * 0.13)) * (r() < 0.12 ? 1.35 : 1), y = h - Math.min(bh, h * 0.96); g.fillStyle = col; g.fillRect(x, y, bw, h - y); if (r() < 0.3) g.fillRect(x + bw / 2 - 2, y - 16 - r() * 18, 4, 40);
        for (let yy = y + 6; yy < h - 6; yy += 7) for (let xx = x + 4; xx < x + bw - 5; xx += 6) if (r() < 0.3) { g.globalAlpha = 0.3 + r() * 0.6; g.fillStyle = ['#ffd9a0', '#9fd8ff', '#ff9ed6', '#ffe9c4'][Math.floor(r() * 4)]; g.fillRect(xx, yy, 3, 3.4); }
        g.globalAlpha = 1; if (r() < 0.4) { g.fillStyle = NEON[Math.floor(r() * NEON.length)]; g.globalAlpha = 0.85; g.fillRect(x, y, bw, 2.5); g.globalAlpha = 1; } x += bw + (r() < 0.25 ? r() * 14 : 0);
      }
    }
    const f = g.createLinearGradient(0, h * 0.25, 0, h); f.addColorStop(0, 'rgba(128,34,140,0)'); f.addColorStop(1, 'rgba(128,34,140,.72)'); g.globalCompositeOperation = 'source-atop'; g.fillStyle = f; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
  }
  // 길 옆 모양: 낮은 길 = 보도 끝이 건물 · 고가도로 = 난간 밖이 바로 허공 · 굴 = 벽이 바싹
  const WALL = 16.5, TUN = 1.7, FLOOR = -2;
  const high = (tr, i) => tr.inTunnel(i * tr.ds) ? 1 : smooth(5.0, 6.8, tr.P[((i % tr.n + tr.n) % tr.n) * 3 + 1]);
  function side(tr) {
    const list = Array.from({ length: tr.n }, (_, i) => { if (tr.inTunnel(i * tr.ds)) return { D: tr.W + TUN, E: tr.W + TUN, X: tr.W + TUN + 0.02, Y: 0.1 }; const h = high(tr, i), E = WALL + (tr.W + 1.5 - WALL) * h; return { D: WALL + 14 * h, E, X: E + 9 * (1 - h) + 0.03, Y: h > 0.02 ? -2.4 * h : 0.14 }; });
    return i => list[i];
  }
  // 고가도로에서 내려다보이는 거리: 바둑판 길의 가로등 불빛과 줄지어 가는 차
  const floor = { y: FLOOR, frag: `vec3 floorCol(vec3 p, vec3 E, float dist) {
  vec2 g = p.xz / 64.0, f = (fract(g) - 0.5) * 64.0; vec3 c = vec3(0.018, 0.014, 0.034); float fade = (1.0 - smoothstep(120.0, 520.0, dist));
  for (int k = 0; k < 2; k++) { float x = k == 0 ? f.x : f.y, z = k == 0 ? p.z : p.x, st = exp(-abs(x) * 0.16), sd = x > 0.0 ? 1.0 : -1.0, q = fract(z / 26.0 + sd * uTime * 0.45 + floor(g.x) * 0.37 + floor(g.y) * 0.61); c += vec3(1.0, 0.55, 0.26) * st * 0.20 + (sd > 0.0 ? vec3(1.0, 0.95, 0.8) : vec3(1.0, 0.1, 0.12)) * exp(-abs(abs(x) - 2.6) * 2.4) * (1.0 - smoothstep(0.0, 0.24, abs(q - 0.5) * 2.0)) * 1.2 * fade; }
  return c; }` };

  function build(kit) {
    const { tr, r, strip } = kit, H = tr.W + 0.35, hi = s => high(tr, Math.floor(TR.mod(s, tr.len) / tr.ds)), placed = [];
    // ---------- 건물 ----------
    const facade = (B, a, b, y0, ym, y1, base, glow, kind, col) => {   // a·b 아래 두 점, y0 바닥 · ym 불빛이 닿는 높이 · y1 꼭대기
      const W = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(W / 2.2)) / 16, o = Math.floor(r() * 16) / 16, P = (p, y) => [p[0], y, p[2]], q = Math.floor(r() * 16) / 16;
      const v0 = Math.round((ym - y0) / 2.9) / 16; B.quad(P(a, y0), P(b, y0), P(b, ym), P(a, ym), [mix(base, col, 0.34), mix(base, col, 0.34), mix(base, col, 0.05), mix(base, col, 0.05)], glow, [o, q, o + n, q + v0], kind); B.quad(P(a, ym), P(b, ym), P(b, y1), P(a, y1), [base, base, mul(base, 0.7), mul(base, 0.7)], glow, [o, q + v0, o + n, q + v0 + Math.round((y1 - ym) / 2.9) / 16], kind);
    };
    // s 자리 옆 D만큼 떨어진 곳에 건물 하나. top: 길에서 잰 꼭대기 높이
    const tower = (s, sd, D, w, depth, top, row) => {
      const f = kit.spot(s), hx = Math.hypot(f.t[0], f.t[2]), t = [f.t[0] / hx, 0, f.t[2] / hx], o = [f.r[0] * sd, 0, f.r[2] * sd], y = f.p[1] + f.r[1] * sd * H, c = (al, out) => [f.p[0] + o[0] * out + t[0] * al, y, f.p[2] + o[2] * out + t[2] * al], room = row === 2 ? 26 : 13;
      for (const [al, out] of [[-w / 2, D], [w / 2, D], [-w / 2, D + depth], [w / 2, D + depth], [0, D + depth / 2], [0, D]]) { const p = c(al, out); if (!kit.clear(p[0], p[2], s, room, y)) return null; }
      const m = c(0, D + depth / 2), R = Math.min(w, depth) / 2; for (const q of placed) if (Math.hypot(q[0] - m[0], q[1] - m[2]) < (q[2] + R) * (row ? 1 : 0.55)) return null; placed.push([m[0], m[2], R]);
      const B = kit.bag(s), y0 = FLOOR, y1 = y + top, ym = Math.min(y1 - 1, Math.max(y0 + 4, y + 13)), base = mul([[0.060, 0.050, 0.122], [0.044, 0.056, 0.116], [0.078, 0.046, 0.100], [0.052, 0.048, 0.084]][Math.floor(r() * 4)], 0.8 + r() * 0.7), tint = [PINK, CYAN, AMBER, VIOLET][Math.floor(r() * 4)], glow = row === 2 ? 0.9 : row ? 1.0 + r() * 0.35 : 0.66 + r() * 0.35, kind = row ? (r() < 0.8 ? 5 : 1) : r() < 0.3 ? 5 : 1; if (y1 < y0 + 5) return null;
      const A = c(-w / 2, D), b = c(w / 2, D), C = c(w / 2, D + depth), E = c(-w / 2, D + depth);
      facade(B, A, b, y0, ym, y1, base, glow, kind, tint); facade(B, E, A, y0, ym, y1, mul(base, 0.8), glow, kind, tint); facade(B, b, C, y0, ym, y1, mul(base, 0.8), glow * 0.9, kind, tint); if (row === 1) facade(B, C, E, y0, ym, y1, mul(base, 0.8), glow * 0.9, kind, tint);
      B.quad([A[0], y1, A[2]], [b[0], y1, b[2]], [C[0], y1, C[2]], [E[0], y1, E[2]], mul(base, 0.6), 1);
      return { B, A, b, C, E, y0, y1, y, t, o, f, c, base, tint, P: (al, out, h) => { const p = c(al, out); p[1] = y + h; return p; } };
    };
    const paint = (sd, sc, w, top, base, dens) => {   // 띠 그림에 건물과 창문
      strip.rect(sd, sc - w / 2, sc + w / 2, 0, top, mul(base, 1.35)); for (let x = 0; x < w - 2; x += 4.4) for (let h = 1.5; h < Math.min(top, 46); h += 3.4) if (r() < dens) strip.rect(sd, sc - w / 2 + x + 0.5, sc - w / 2 + x + 3.4, h, h + 1.8, [[1, 0.8, 0.5], [0.6, 0.85, 1], [1, 0.62, 0.85], [0.55, 1, 0.95]][Math.floor(r() * 4)], 0.62);
    };
    const led = (b, sd, sc, D, x0, x1, h0, hh) => { const { B, P } = b; B.quad(P(x0, D, h0), P(x1, D, h0), P(x1, D, h0 + hh), P(x0, D, h0 + hh), [1, 1, 1], 1.0, [0, 0, (x1 - x0) / hh * 0.75, 1], 4); strip.rect(sd, sc + x0, sc + x1, h0, h0 + hh, [0.85, 0.5, 1], 1); kit.haze(sc).add(P((x0 + x1) / 2, D - 0.5, h0 + hh / 2), [0.7, 0.45, 1], 9, 0.17, 0.8); };
    let vi = 0, si = 0;
    // ---------- 골목: 가게 · 세로 간판 · 지붕선 네온 ----------
    for (const sd of [-1, 1]) {
      let s = 3;
      while (s < tr.len - 6) {
        const w = 11 + r() * 12, sc = s + w / 2, tall = 0.5 + 0.5 * Math.sin(sc * 0.0065 + sd), top = 12 + r() * 12 + tall * tall * (18 + r() * 42), D = WALL + 0.1 + r() * 1.4; s += w + (r() < 0.16 ? 4 + r() * 5 : 0.5); if (hi(sc) > 0.02 || hi(sc + w / 2 + 14) > 0.5 || hi(sc - w / 2 - 14) > 0.5) continue;
        const b = tower(sc, sd, D, w, 11 + r() * 6, top, 0); if (!b) continue; const { B, A, y1, y, P } = b, G = kit.glow(sc); paint(sd, sc, w, top, b.base, 0.5);
        const nS = Math.max(1, Math.round(w / 12)); for (let i = 0; i < nS; i++) { const sh = SIGN.shop[Math.floor(r() * 8)], x0 = -w / 2 + w * i / nS, x1 = -w / 2 + w * (i + 1) / nS, e = 0.06; B.quad(P(sd > 0 ? x0 : x1, D - e, 0), P(sd > 0 ? x1 : x0, D - e, 0), P(sd > 0 ? x1 : x0, D - e, 4), P(sd > 0 ? x0 : x1, D - e, 4), [1, 1, 1], 1.0, sh.uv, 2); strip.rect(sd, sc + x0, sc + x1, 0.2, 4, [1, 0.62, 0.36], 0.85); strip.rect(sd, sc + x0, sc + x1, 2.8, 4.2, hex(sh.col), 1); }
        const nV = r() < 0.92 ? (w > 14 && r() < 0.7 ? 2 : 1) : 0;   // 세로 간판: 길 쪽으로 튀어나와 달려오는 사람을 봄
        for (let i = 0; i < nV; i++) {
          const g = SIGN.v[vi++ * 7 % 16], sh = 5 + r() * 2, hh = Math.min(top - sh - 0.5, 6.6 + r() * 3), wd = hh / 4, al = i ? w / 2 - 1.2 : -w / 2 + 1 + r() * 2; if (hh < 4) continue; const d0 = D - 0.25, d1 = d0 - wd, near = sd > 0 ? d1 : d0, far = sd > 0 ? d0 : d1, col = hex(g.col);
          B.quad(P(al, near, sh), P(al, far, sh), P(al, far, sh + hh), P(al, near, sh + hh), [1, 1, 1], 1.06, g.uv, 2); tube(B, P(al, d1, sh), P(al, d1, sh + hh), 0.14, col, 1.3, r()); G.add(P(al - 0.5, d0 - wd / 2, sh + hh / 2), col, 3, 0.32, 1.9); strip.rect(sd, sc + al - 2, sc + al + 2, sh, sh + hh, col, 1); strip.rect(sd, sc + al - 0.7, sc + al + 0.7, sh + 0.8, sh + hh - 0.8, [1, 0.95, 1], 0.6);
        }
        if (r() < 0.7) { const col = hex(NEON[Math.floor(r() * NEON.length)]), q = [A[0], y1, A[2]]; tube(B, q, [b.b[0], y1, b.b[2]], 0.34, col, 1.3, r()); if (r() < 0.55) tube(B, [A[0], y + 5, A[2]], q, 0.26, col, 1.15, r()); strip.rect(sd, sc - w / 2, sc + w / 2, top - 0.8, top + 0.4, col, 1); }
        if (top < 32 && r() < 0.5) { const g = SIGN.h[si++ * 3 % 8], bw = 11, col = hex(g.col), n0 = D - 1, n1 = D - 1 + bw; B.quad(P(0, sd > 0 ? n0 : n1, top + 1), P(0, sd > 0 ? n1 : n0, top + 1), P(0, sd > 0 ? n1 : n0, top + 3.8), P(0, sd > 0 ? n0 : n1, top + 3.8), [1, 1, 1], 1.06, g.uv, 2); G.add(P(-0.6, D + bw / 2 - 1, top + 2.4), col, 6.5, 0.26, 0.55); strip.rect(sd, sc - 3, sc + 3, top + 1, top + 3.8, col, 1); }
        if (top > 44) { const p = P(0, D + 4, top); tube(B, p, [p[0], p[1] + 2.4, p[2]], 0.12, [0.2, 0.2, 0.26], 1); G.add([p[0], p[1] + 2.5, p[2]], [1, 0.12, 0.1], 1.6, 1); }
        if (top > 24 && r() < 0.42) led(b, sd, sc, D - 0.3, -w * 0.4, w * 0.4, 12 + r() * 4, 6.5);
      }
    }
    // ---------- 고가도로: 멀찍이 선 유리 건물 · 길 높이에 선 옥상 간판 ----------
    for (const sd of [-1, 1]) {
      let s = 6;
      while (s < tr.len - 8) {
        const w = 14 + r() * 13, sc = s + w / 2, low = r() < 0.36, top = low ? -6 + r() * 8 : 12 + r() * 30 + (r() < 0.25 ? 30 : 0), D = 20 + r() * 9; s += w + 1 + r() * 7; if (hi(sc) < 0.6) continue;
        const b = tower(sc, sd, D, w, 14 + r() * 6, top, 1); if (!b) continue; const { B, P, A, y1, y } = b, G = kit.glow(sc), col = hex(NEON[Math.floor(r() * NEON.length)]);
        if (top > 0) paint(sd, sc, w, top, b.base, 0.62);
        const cor = [b.A, b.b, b.C, b.E].map(p => [p[0], y1, p[2]]); for (let i = 0; i < 4; i++) tube(B, cor[i], cor[(i + 1) % 4], 0.4, col, 1.3, i * 0.3); strip.rect(sd, sc - w / 2, sc + w / 2, top - 0.8, top + 0.6, col, 1);
        if (low) {   // 옥상 광고판: 길 쪽을 봄
          const bw = Math.min(w - 1, 15), h0 = top + 1.6, hh = bw / 4; for (const x of [-bw * 0.4, bw * 0.4]) tube(B, P(x, D + 1, top), P(x, D + 1, h0), 0.3, [0.08, 0.08, 0.12], 1);
          if (r() < 0.55) { const g = SIGN.h[si++ * 3 % 8], c = hex(g.col), a0 = sd > 0 ? -bw / 2 : bw / 2; B.quad(P(a0, D + 0.8, h0), P(-a0, D + 0.8, h0), P(-a0, D + 0.8, h0 + hh), P(a0, D + 0.8, h0 + hh), [1, 1, 1], 1.1, g.uv, 2); kit.haze(sc).add(P(0, D, h0 + hh / 2), c, 9, 0.24, 0.5); strip.rect(sd, sc - bw / 2, sc + bw / 2, h0, h0 + hh, c, 1); } else led(b, sd, sc, D + 0.8, -bw / 2, bw / 2, h0, hh * 1.25);
        } else {
          for (const al of [-w / 2, w / 2]) if (r() < 0.6) { const p = P(al, D - 0.05, 0); tube(B, [p[0], Math.max(FLOOR, y - 8), p[2]], [p[0], y1, p[2]], 0.34, col, 1.2, r()); } strip.rect(sd, sc - w / 2, sc - w / 2 + 0.7, 0, top, col, 1);
          if (r() < 0.55) led(b, sd, sc, D - 0.3, -w * 0.4, w * 0.4, 2 + r() * Math.max(1, Math.min(14, top - 14)), 8.5); else if (r() < 0.85) { const g = SIGN.v[vi++ * 7 % 16], hh = Math.min(16, top - 2), wd = hh / 4, c = hex(g.col), a0 = sd > 0 ? -wd / 2 : wd / 2, h0 = 1; B.quad(P(a0, D - 0.3, h0), P(-a0, D - 0.3, h0), P(-a0, D - 0.3, h0 + hh), P(a0, D - 0.3, h0 + hh), [1, 1, 1], 1.1, g.uv, 2); G.add(P(0, D - 0.8, h0 + hh / 2), c, 5, 0.28, 1.8); strip.rect(sd, sc - wd / 2, sc + wd / 2, h0, h0 + hh, c, 1); }
          if (top > 34) { const p = P(0, D + 7, top); G.add([p[0], p[1] + 1.5, p[2]], [1, 0.12, 0.1], 1.8, 1); }
        }
      }
      for (let q = 10; q < tr.len - 10; q += 15 + r() * 11) tower(q, sd, 46 + r() * 60, 16 + r() * 14, 17, 26 + r() * r() * 110, 2);   // 뒷줄 고층 건물
    }
    // ---------- 가로등 · 등불 줄 ----------
    for (let k = 0; k * 36 + 18 < tr.len; k++) {
      const s = k * 36 + 18; if (kit.tunnelNear(s, 3)) continue; const f = kit.spot(s), B = kit.bag(s), G = kit.glow(s), p = (d, h) => kit.on(f, d, h), dk = [0.075, 0.075, 0.11];
      for (const sd of [-1, 1]) { const x = sd * (H + 0.75), l = sd * tr.W * 0.55; tube(B, p(x, 0), p(x, 8.1), 0.2, dk, 1); tube(B, p(x, 8.1), p(l, 8.5), 0.14, dk, 1); B.quad(kit.on(f, l + 0.8, 8.42, -0.28), kit.on(f, l + 0.8, 8.42, 0.28), kit.on(f, l - 0.8, 8.42, 0.28), kit.on(f, l - 0.8, 8.42, -0.28), look.lamp, 1.6); G.add(p(l, 8.35), look.lamp, 1.9, 0.95); kit.haze(s).add(p(l, 8.3), look.lamp, 7, 0.13); }
      if (hi(s) < 0.02 && k % 2) { const n = 11, W = WALL + 0.4, q = i => p(-W + 2 * W * i / n, 12.6 - Math.sin(i / n * Math.PI) * 2.2); for (let i = 0; i < n; i++) tube(B, q(i), q(i + 1), 0.05, [0.12, 0.1, 0.14], 1); for (let i = 1; i < n; i++) { const c = hex(NEON[(i + k) % NEON.length]), a = q(i), z = 0.34; for (const [x, w] of [[f.r[0] * z, f.r[2] * z], [f.t[0] * z, f.t[2] * z]]) B.quad([a[0] - x, a[1] - 0.95, a[2] - w], [a[0] + x, a[1] - 0.95, a[2] + w], [a[0] + x, a[1] - 0.12, a[2] + w], [a[0] - x, a[1] - 0.12, a[2] - w], mix(c, [1, 0.8, 0.5], 0.2), 1.0); G.add([a[0], a[1] - 0.5, a[2]], c, 1.7, 0.5); } for (const sd of [-1, 1]) strip.rect(sd, s - 0.6, s + 0.6, 10, 12.4, AMBER, 0.9); }
    }
    // ---------- 굴: 벽 · 천장 · 앞으로 달려가는 불빛 고리 ----------
    for (const t of tr.tunnels) {
      const D = tr.W + TUN, top = 7.2, sec = [[-D, 0.12], [-D, 4.6], [-D + 2, 6.6], [-D * 0.4, top], [D * 0.4, top], [D - 2, 6.6], [D, 4.6], [D, 0.12]], pt = (f, d, h) => [f.p[0] + f.r[0] * d, f.p[1] + f.r[1] * d + h, f.p[2] + f.r[2] * d], step = 6;
      for (let s = t.a; s < t.b - 0.1; s += step) { const f = kit.spot(s), g = kit.spot(Math.min(t.b, s + step)), B = kit.bag(s); for (let i = 0; i + 1 < sec.length; i++) { const lo = [0.060, 0.048, 0.100], up2 = [0.036, 0.032, 0.066], q = sec[i], z = sec[i + 1], cc = v => v[1] < 3 ? mix(lo, [0.26, 0.07, 0.26], 0.5) : up2; B.quad(pt(f, ...q), pt(g, ...q), pt(g, ...z), pt(f, ...z), [cc(q), cc(q), cc(z), cc(z)], 1); } for (const sd of [-1, 1]) { const c = sd < 0 ? PINK : CYAN; B.quad(pt(f, sd * (D - 0.04), 2.1), pt(g, sd * (D - 0.04), 2.1), pt(g, sd * (D - 0.04), 2.34), pt(f, sd * (D - 0.04), 2.34), c, 1.2, [s / 40, 0, (s + step) / 40, 1], 3); strip.rect(sd, s, s + step, 0, 48, [0.055, 0.045, 0.09]); strip.rect(sd, s, s + step, 1.7, 2.7, c, 1); } }
      for (let s = t.a + 3, k = 0; s < t.b; s += 12, k++) { const f = kit.spot(s), B = kit.bag(s), col = k % 2 ? CYAN : PINK, w = 0.34, v = p => [p[0] + f.t[0] * w, p[1] + f.t[1] * w, p[2] + f.t[2] * w]; for (let i = 0; i + 1 < sec.length; i++) { const q = sec[i], z = sec[i + 1], a = pt(f, q[0] * 0.985, q[1] * 0.985), b = pt(f, z[0] * 0.985, z[1] * 0.985), c = pt(f, q[0] * 0.955, q[1] * 0.955), d = pt(f, z[0] * 0.955, z[1] * 0.955); B.quad(a, v(a), v(b), b, col, 1.5, [-s / 90, 0, -s / 90, 1], 3); B.quad(a, c, d, b, col, 1.5, [-s / 90, 0, -s / 90, 1], 3); } for (const sd of [-1, 1]) strip.rect(sd, s - 0.5, s + 0.8, 0, 9, col, 1); kit.haze(s).add(pt(f, 0, 6.6), col, 6, 0.12, 0.5); }
      // 들머리: 길이 건물을 뚫고 지나감
      for (const [s, dir] of [[t.a, 1], [t.b, -1]]) { const f = kit.spot(s), B = kit.bag(s), W = 25, X = (d, h, o = 0) => [f.p[0] + f.r[0] * d - f.t[0] * o * dir, f.p[1] + h, f.p[2] + f.r[2] * d - f.t[2] * o * dir], base = [0.058, 0.046, 0.115], bot = FLOOR - f.p[1]; for (const [a, b, h0, h1] of [[-W, -D, bot, top], [D, W, bot, top], [-W, W, top, 40]]) B.quad(X(a, h0), X(b, h0), X(b, h1), X(a, h1), [mix(base, PINK, 0.25), mix(base, CYAN, 0.25), base, base], 0.85, [0, 0, Math.round((b - a) / 2.2) / 16, Math.round((h1 - h0) / 2.9) / 16], 5);
        for (let i = 0; i + 1 < sec.length; i++) tube(B, X(sec[i][0] * 1.03, sec[i][1] * 1.04, 0.15), X(sec[i + 1][0] * 1.03, sec[i + 1][1] * 1.04, 0.15), 0.42, CYAN, 1.6, 0.2); const g = SIGN.h[4], a0 = dir > 0 ? -9 : 9; B.quad(X(a0, 9, 0.3), X(-a0, 9, 0.3), X(-a0, 13.4, 0.3), X(a0, 13.4, 0.3), [1, 1, 1], 1.15, g.uv, 2); kit.haze(s).add(X(0, 11, 1.5), hex(g.col), 13, 0.2, 0.5); for (const [d, c] of [[-W, PINK], [W, CYAN], [-W * 0.62, VIOLET], [W * 0.62, VIOLET]]) tube(B, X(d, top, 0.2), X(d, 40, 0.2), 0.4, c, 1.3, d * 0.1); tube(B, X(-W, 40, 0.2), X(W, 40, 0.2), 0.5, PINK, 1.4, 0); }
    }
    // ---------- 고가도로 다리: 옆 네온 · 밑면의 불빛 · 기둥 ----------
    for (let i = 0; i < tr.n; i += 2) {
      const s = i * tr.ds, h = high(tr, i); if (h < 0.5 || kit.tunnelNear(s, 0)) continue; const f = kit.spot(s), g = kit.spot(s + 2 * tr.ds), B = kit.bag(s), D = tr.W + 1.5, y = f.p[1], q = (z, d, k) => kit.on(z, d, k);
      for (const sd of [-1, 1]) tube(B, q(f, sd * (D + 0.12), -1.3), q(g, sd * (D + 0.12), -1.3), 0.26, sd < 0 ? VIOLET : MINT, 1.3, s / 14); B.quad(q(f, -D, -2.4), q(g, -D, -2.4), q(g, D, -2.4), q(f, D, -2.4), [0.042, 0.034, 0.075], 1);
      for (const [d, c] of [[-6, CYAN], [0, PINK], [6, CYAN]]) B.quad(q(f, d - 0.25, -2.45), q(g, d - 0.25, -2.45), q(g, d + 0.25, -2.45), q(f, d + 0.25, -2.45), c, 1.3, [s / 20, 0, (s + 6) / 20, 1], 3);
      if (i % 12 === 0) for (const d of [-7, 7]) { const m = kit.on(f, d, 0); if (!kit.clear(m[0], m[2], s, tr.W + 3, 0)) continue; const w = 1.0, p = (a, b, k) => [m[0] + f.r[0] * a * w + f.t[0] * b * w, k, m[2] + f.r[2] * a * w + f.t[2] * b * w]; for (const [a, b, c2, d2] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) B.quad(p(a, b, FLOOR), p(c2, d2, FLOOR), p(c2, d2, y - 2.3), p(a, b, y - 2.3), [[0.16, 0.06, 0.16], [0.16, 0.06, 0.16], [0.06, 0.05, 0.10], [0.06, 0.05, 0.10]], 1); }
    }
    // ---------- 하늘: 나는 차들 · 빛기둥 · 홀로그램 고래 ----------
    const lanes = [], at = (s, d, h) => { const f = kit.spot(s); return [f.p[0] + f.r[0] * d, h, f.p[2] + f.r[2] * d]; }, mid = [0, 0, 0]; for (let i = 0; i < tr.n; i++) { mid[0] += tr.P[i * 3] / tr.n; mid[2] += tr.P[i * 3 + 2] / tr.n; }
    for (const [s0, s1, h] of [[-140, 640, 27], [1700, 2320, 40]]) for (const [d, v] of [[-7, 34], [5, -30]]) for (const [dx, col, z] of [[0, v > 0 ? [1, 0.14, 0.2] : [0.85, 0.95, 1], 0.55], [1.7, v > 0 ? [1, 0.14, 0.2] : [0.85, 0.95, 1], 0.55]]) { const f = kit.spot((s0 + s1) / 2), L = (s1 - s0) / 2, a = [f.p[0] - f.t[0] * L + f.r[0] * (d + dx), f.p[1] + h, f.p[2] - f.t[2] * L + f.r[2] * (d + dx)], b = [f.p[0] + f.t[0] * L + f.r[0] * (d + dx), f.p[1] + h + 4, f.p[2] + f.t[2] * L + f.r[2] * (d + dx)]; lanes.push({ a: v > 0 ? a : b, b: v > 0 ? b : a, n: 16, v: Math.abs(v), col, size: z, tail: 5, al: 1 }); }
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + r(), R = 260 + r() * 160, h = 34 + r() * 60, w = a + 2.2 + r() * 1.6; lanes.push({ a: [mid[0] + Math.cos(a) * R, h, mid[2] + Math.sin(a) * R], b: [mid[0] + Math.cos(w) * R, h + 6, mid[2] + Math.sin(w) * R], n: 22, v: 26 + r() * 16, col: i % 2 ? [1, 0.25, 0.3] : [0.75, 0.92, 1], size: 0.75, tail: 6, al: 0.9, jit: 2 }); }
    kit.actor(GX.flow(lanes), 12);
    const lights = []; for (let i = 0; i < 9; i++) { const p = at(tr.len * i / 9 + 40, (i % 2 ? 1 : -1) * (70 + r() * 60), 20); lights.push({ p, col: [PINK, CYAN, VIOLET][i % 3], h: 260, w: 13, a: 0.42, v: 0.22 + r() * 0.2, al: 0.2 }); } kit.actor(GX.beams(lights), 11);
    whale(kit); wheel(kit, 2010, 255, 26);
  }

  // 네온 대관람차: 고가도로 옆에서 천천히 돎
  function wheel(kit, s, fw, out) {   // s에서 곧게 앞으로 fw m, 오른쪽으로 out m
    const f = kit.spot(s), R = 40, B = new GX.Bag(), n = 48, c = [f.p[0] + f.t[0] * fw + f.r[0] * out, f.p[1] + 25, f.p[2] + f.t[2] * fw + f.r[2] * out], P = (a, q, z) => [Math.cos(a) * q, Math.sin(a) * q, z];
    for (const z of [-1.6, 1.6]) { for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832; tube(B, P(a, R, z), P(b, R, z), 0.55, i % 6 < 3 ? PINK : CYAN, 1.5, i / 8); tube(B, P(a, R * 0.62, z), P(b, R * 0.62, z), 0.34, VIOLET, 1.3, -i / 12); } for (let i = 0; i < 16; i++) { const a = i / 16 * 6.2832; tube(B, P(a, 2.4, z), P(a, R, z), 0.3, i % 2 ? AMBER : MINT, 1.25, 0); } }
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.2832, q = P(a, R + 1.7, 0), k = hex(NEON[i % NEON.length]); for (let j = 0; j < 6; j++) { const u = j / 6 * 6.2832, v = (j + 1) / 6 * 6.2832, p = (w, z) => [q[0] + Math.cos(w) * 1.7, q[1] + Math.sin(w) * 1.7, z]; B.quad(p(u, -1.5), p(v, -1.5), p(v, 1.5), p(u, 1.5), [mul(k, 0.5), k, k, mul(k, 0.5)], 1.1); B.tri([q[0], q[1], 1.5], p(u, 1.5), p(v, 1.5), k, 0.9); B.tri([q[0], q[1], -1.5], p(u, -1.5), p(v, -1.5), k, 0.9); } }
    for (const [q, k, g] of [[R * 0.16, PINK, 1.2], [R * 0.1, [1, 0.95, 1], 1.1]]) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832, b = (i + 1) / 12 * 6.2832; for (const z of [-1.7, 1.7]) B.tri([0, 0, z], P(a, q, z), P(b, q, z), k, g); }
    const L = Math.hypot(f.t[0], f.t[2]), t = [f.t[0] / L, 0, f.t[2] / L], yaw = 0.42, X = [t[0] * Math.sin(yaw) + f.r[0] * Math.cos(yaw), 0, t[2] * Math.sin(yaw) + f.r[2] * Math.cos(yaw)], q = Math.hypot(X[0], X[2]); X[0] /= q; X[2] /= q; const Z = [-X[2], 0, X[0]];   // 바퀴 판을 달려오는 쪽으로 비스듬히
    const m = new THREE.Mesh(B.geo(), GX.worldMat()); kit.actor(m, 1, k => { const a = -k * 0.16, C = Math.cos(a), S = Math.sin(a); m.matrix.set(X[0] * C, -X[0] * S, Z[0], c[0], S, C, 0, c[1], X[2] * C, -X[2] * S, Z[2], c[2], 0, 0, 0, 1); m.matrixWorld.copy(m.matrix); });
    const W = kit.bag(s + 180); for (const z of [-3, 3]) for (const e of [-1, 1]) tube(W, [c[0] + Z[0] * z, c[1], c[2] + Z[2] * z], [c[0] + Z[0] * z + X[0] * e * 17, FLOOR, c[2] + Z[2] * z + X[2] * e * 17], 1.1, [0.24, 0.12, 0.36], 1, 0); kit.haze(s + 180).add(c, PINK, 40, 0.10); kit.haze(s + 180).add(c, CYAN, 14, 0.2);
  }

  // 홀로그램 고래: 빛으로 된 고래가 큰길 위를 헤엄쳐 돎
  function whale(kit) {
    const N = 22, M = 14, P = [], A = [], I = [], prof = x => { const t = (x + 1) / 2; return Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(t, 0.72))), 0.8) * (0.30 - 0.05 * t) + 0.012; };
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { const x = -1 + 2 * i / N, a = j / M * 6.2832, R = prof(-x), belly = Math.sin(a) < 0 ? 0.86 : 1; P.push(x, Math.sin(a) * R * belly + (x > 0.4 ? 0 : (0.4 - x) * 0.06), Math.cos(a) * R * 1.08); A.push(i / N * 26, j / M * 14, 0); }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const o = i * (M + 1) + j; I.push(o, o + 1, o + M + 2, o, o + M + 2, o + M + 1); }
    const fin = pts => { const o = P.length / 3; for (const [x, y, z, u, v] of pts) { P.push(x, y, z); A.push(u, v, 1); } for (let k = 1; k + 1 < pts.length; k++) I.push(o, o + k, o + k + 1); };
    for (const s of [-1, 1]) { fin([[0.42, -0.10, 0.24 * s, 0, 0], [0.16, -0.12, 0.26 * s, 3, 0], [-0.02, -0.26, 0.66 * s, 5, 4], [0.16, -0.24, 0.62 * s, 2, 4]]); fin([[-0.94, 0.08, 0, 0, 0], [-1.06, 0.11, 0.18 * s, 1, 2], [-1.36, 0.17, 0.46 * s, 3, 5], [-1.20, 0.10, 0.10 * s, 3, 1]]); } fin([[-0.35, 0.24, 0, 0, 0], [-0.56, 0.36, 0, 2, 2], [-0.60, 0.18, 0, 3, 0]]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aU', new THREE.Float32BufferAttribute(A, 3)); g.setIndex(I); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uTime: GX.U.uTime }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec3 aU; uniform float uTime; varying vec3 vU, vN, vE; varying float vY; void main() { vec3 p = position; float w = (1.0 - smoothstep(-1.4, 0.5, p.x)); p.y += sin(uTime * 1.5 + p.x * 2.6) * 0.16 * w; if (abs(p.z) > 0.3 && p.x > -0.9) p.y += sin(uTime * 1.5 + 1.0) * (abs(p.z) - 0.3) * 0.5; vU = aU; vec4 q = modelMatrix * vec4(p, 1.0); vN = mat3(modelMatrix) * normal; vE = q.xyz - cameraPosition; vY = q.y; gl_Position = projectionMatrix * viewMatrix * q; }',
      fragmentShader: 'uniform float uTime; varying vec3 vU, vN, vE; varying float vY; void main() { vec2 q = abs(fract(vU.xy) - 0.5), w = fwidth(vU.xy) * 1.2 + 0.03; float l = max(smoothstep(0.5 - w.x, 0.5, q.x), smoothstep(0.5 - w.y, 0.5, q.y)), f = 1.0 - abs(dot(normalize(vN), normalize(vE))), sc = 0.72 + 0.28 * sin(vY * 5.0 - uTime * 7.0); vec3 c = mix(vec3(0.1, 0.75, 1.0), vec3(0.95, 0.35, 1.0), 0.5 + 0.5 * sin(vU.x * 0.22 + uTime * 0.6)); gl_FragColor = vec4(c * (l * 0.9 + f * f * 1.1 + 0.13 + vU.z * 0.2) * sc * (0.56 + 0.06 * sin(uTime * 23.0)), 1.0); }' }));
    const f = kit.spot(260), S = 24; m.matrixAutoUpdate = false;   // 큰길을 따라 갔다가 건물 위로 돌아옴
    kit.actor(m, 13, t => { const a = -t * 0.085 + 2.6, al = Math.cos(a) * 250, sd = (Math.sin(a) - 1) * 62, dl = Math.sin(a) * 250, dd = -Math.cos(a) * 62, L = Math.hypot(dl, dd), T = f.t, R = f.r, x = f.p[0] + T[0] * al + R[0] * sd, z = f.p[2] + T[2] * al + R[2] * sd, y = 33 + Math.sin(t * 0.32) * 4 + (1 - Math.sin(a)) * 12, ux = (T[0] * dl + R[0] * dd) / L, uz = (T[2] * dl + R[2] * dd) / L; m.matrix.set(ux * S, 0, -uz * S, x, 0, S, 0, y, uz * S, 0, ux * S, z, 0, 0, 0, 1); m.matrixWorld.copy(m.matrix); });
  }

  ND.themes.city = { look, pan, side, floor, build };
})();
