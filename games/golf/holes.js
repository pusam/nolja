/* ============================================================
 * 하늘섬 골프 — 구름 위에 뜬 섬 아홉 (땅 모양 · 바닥 종류 · 나무 자리). 숫자만 (그림은 land.js)
 *
 *  자리: x 오른쪽 · y 앞(깃발 쪽) · h 높이, 모두 m. 티가 (0, 0)
 *  HOLES[i]  { name, par, sky 하늘 때, pin, land 섬(굵기가 변하는 알약 모양들을 부드럽게 이음), fair 페어웨이(점마다 너비), green, sand, water, hills, steps, woods, wind }
 *  hole(i) → {
 *    h(x, y) 땅 높이 · slope(x, y, out) 기울기 [∂h/∂x, ∂h/∂y]
 *    edge(x, y) 섬 끝까지 (안쪽이 -)  · on(x, y) 바닥 종류 VOID 하늘 · WATER · SAND · GREEN · EDGE 그린 둘레 · TEE · FAIR · ROUGH
 *    field(x, y, out) 바닥마다의 거리 [페어웨이, 그린, 벙커, 물, 섬] (land.js가 그림으로 구움)
 *    ring 공이 지나갈 수 있는 돌고리 (초승달섬에만)
 *    trees [{ x, y, h 밑동 높이, s 크기, kind }] · things 장식 · box [왼, 아래, 오른, 위] · len 티에서 깃발까지 길 따라
 *  }
 *  모든 셈은 고정된 난수라 언제 열어도 같은 섬
 * ============================================================ */
(() => {
  'use strict';
  const GF = window.GF = window.GF || {}, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const VOID = 0, WATER = 1, SAND = 2, GREEN = 3, EDGE = 4, TEE = 5, FAIR = 6, ROUGH = 7;

  const HOLES = [
    { name: '첫걸음섬', par: 3, sky: 'dawn', pin: [3, 104], wind: [0, 2], say: '똑바로 앞이에요. 편하게 휘둘러 봐요.',
      land: [[0, -6, 0, 40, 17, 21], [0, 40, 3, 106, 21, 28]], fair: [[[0, 14, 7], [1, 50, 10], [2, 86, 13]]],
      green: { c: [2, 104], r: [13.5, 11], a: 0.2, tilt: [0.008, -0.016], bumps: [[-6, 3, 0.22, 5]] }, sand: [[20, 98, 5, 4, 0.5], [-17.5, 111, 4.2, 3, -0.4]], hills: [[-14, 62, 2.4, 13], [16, 58, 1.8, 12], [-20, 104, 2, 10]], woods: [26, 'round', 'bloom'] },
    { name: '바람개비섬', par: 3, sky: 'morning', pin: [-7, 134], wind: [3, 5.5], say: '바람이 세요. 바람 부는 쪽 반대로 조금 틀어요.',
      land: [[0, -6, 0, 30, 15, 16], [0, 30, -4, 92, 16, 19], [-4, 92, -7, 134, 19, 30]], fair: [[[0, 12, 6], [-2, 60, 8], [-5, 112, 12]]],
      green: { c: [-6, 135], r: [14, 11.5], a: -0.25, tilt: [-0.018, -0.012], bumps: [[6, -4, 0.3, 5]], up: 2.4 }, sand: [[-19, 121, 5.5, 3.6, 0.7], [8, 120, 4.6, 3.2, -0.5], [14, 144, 4, 3, 0.2]], hills: [[12, 74, 2.6, 12], [-15, 62, 2, 11], [16, 140, 2.2, 10]], woods: [16, 'round', 'round'], things: [['mill', 17, 104, 1], ['mill', -23, 88, 0.85], ['mill', 21, 152, 1.15], ['mill', -29, 146, 0.95]] },
    { name: '구름다리섬', par: 4, sky: 'noon', pin: [12, 246], wind: [1, 3], say: '섬이 둘이에요. 끝까지 치고 다음에 건너뛰어요!',
      land: [[0, -6, -2, 70, 16, 22], [-2, 70, 2, 134, 22, 21], [8, 206, 12, 248, 21, 30]], fair: [[[0, 14, 7], [-3, 70, 12], [1, 122, 13]], [[8, 204, 10], [10, 228, 13]]],
      green: { c: [12, 247], r: [13, 12], a: 0.4, tilt: [0.014, -0.02], bumps: [[-5, 5, 0.3, 6]] }, sand: [[-6, 250, 4.6, 3.4, 0.2], [27, 236, 4.8, 3.2, 0.9]], hills: [[-18, 40, 2.6, 13], [15, 84, 2.4, 13], [-14, 226, 2, 10], [26, 258, 2.6, 11]], woods: [34, 'round', 'pine'], things: [['bridge', 3, 152, 7, 188]] },
    { name: '폭포섬', par: 4, sky: 'day', pin: [-24, 262], wind: [1, 3], say: '가운데 연못을 넘기거나, 앞에 놓고 가요.',
      land: [[0, -6, 0, 60, 17, 24], [0, 60, 2, 150, 24, 30], [2, 150, -22, 262, 30, 31]], fair: [[[0, 14, 7], [3, 66, 13], [4, 132, 13]], [[-3, 180, 13], [-16, 236, 13]]],
      green: { c: [-24, 263], r: [12.5, 14], a: 0.3, tilt: [-0.016, -0.018], bumps: [[4, 6, 0.36, 6]] }, sand: [[-40, 252, 5, 3.8, 0.6], [-9, 270, 4.8, 3.4, -0.6], [16, 118, 5.4, 3.6, 0.3]], water: [[2, 157, 23, 9.5, -0.1], [26, 166, 11, 5.5, 0.35]], hills: [[-19, 92, 2.8, 13], [20, 60, 2.6, 14], [16, 206, 3.4, 15], [-34, 210, 2.8, 14]], woods: [40, 'pine', 'round'], things: [['fall', 36, 169, 0.35]] },
    { name: '모래섬', par: 3, sky: 'warm', pin: [5, 146], wind: [1, 4], say: '모래밭이 넓어요. 그린까지 한 번에!',
      land: [[0, -6, 0, 24, 15, 16], [0, 24, 3, 100, 16, 24], [3, 100, 5, 148, 24, 36]], fair: [[[0, 12, 6], [1, 44, 8]]],
      green: { c: [4, 147], r: [12.5, 10.5], a: 0, tilt: [0.012, -0.022], bumps: [[-4, -3, 0.24, 5]], up: 1.2 }, sand: [[-1, 118, 21, 14, 0.1], [22, 145, 9, 17, -0.15], [-16, 149, 10, 15, 0.2], [2, 80, 10, 7, -0.3]], hills: [[-14, 56, 2, 11], [15, 66, 2.2, 12], [5, 172, 3, 12]], woods: [18, 'palm', 'palm'], things: [['castle', -20, 120, 1]] },
    { name: '초승달섬', par: 4, sky: 'gold', pin: [-46, 206], wind: [1, 3.5], say: '빙 돌아가면 안전, 돌고리를 뚫고 가로지르면 짜릿!',
      land: [[0, -6, 16, 56, 17, 21], [16, 56, 20, 122, 21, 23], [20, 122, -8, 188, 23, 23], [-8, 188, -48, 206, 23, 28]], fair: [[[1, 14, 7], [14, 56, 11], [19, 116, 13], [4, 168, 13], [-22, 194, 13]]],
      green: { c: [-47, 207], r: [12, 13], a: 0.6, tilt: [-0.018, -0.012], bumps: [[6, 3, 0.26, 5]] }, sand: [[-30, 215, 5, 3.6, 0.5], [-44, 190, 5.4, 3.4, -0.2], [33, 130, 5, 7, 0.2]], hills: [[30, 90, 3, 13], [22, 162, 3, 14], [-22, 214, 2, 10], [-2, 60, 1.6, 9]], woods: [34, 'bloom', 'round'], things: [['arch', -27, 140, 1]], ring: { x: -27, y: 140, h: 14, R: 10, wide: 1.7, dir: 0.42 } },   // ring 돌고리: 가운데 · 고리의 반지름 · 돌의 굵기 · 고리가 누운 쪽. 티에서 깃발로 곧장 치면 지나감
    { name: '계단섬', par: 4, sky: 'sunset', pin: [8, 238], wind: [1, 3], say: '한 층씩 올라가요. 오르막은 조금 더 세게!',
      land: [[0, -6, -4, 80, 18, 25], [-4, 80, 4, 160, 25, 25], [4, 160, 8, 240, 25, 29]], fair: [[[0, 14, 7], [-6, 66, 12], [-2, 118, 12], [4, 170, 12], [7, 214, 12]]], steps: [[88, 4, 9], [148, 4, 9], [206, 4.5, 9]],
      green: { c: [8, 240], r: [13, 11], a: -0.1, tilt: [0.01, -0.024], bumps: [[-6, 2, 0.28, 5]] }, sand: [[-9, 230, 4.6, 3.6, 0.4], [24, 232, 4.6, 3.4, -0.4], [12, 134, 5, 3.4, 0.2]], hills: [[-24, 60, 2, 11], [20, 100, 2.4, 11], [-20, 190, 2.4, 12]], woods: [32, 'maple', 'maple'], things: [['stair', -20, 88, 0], ['stair', -16, 148, 0], ['stair', -12, 206, 0]] },
    { name: '솔숲섬', par: 4, sky: 'dusk', pin: [-10, 252], wind: [0, 2], say: '나무 사이로 똑바로! 등불을 따라가요.',
      land: [[0, -6, 2, 70, 19, 28], [2, 70, -6, 170, 28, 30], [-6, 170, -10, 254, 30, 31]], fair: [[[0, 14, 6.5], [4, 68, 10.5], [2, 128, 10.5], [-6, 188, 10.5], [-9, 230, 11.5]]],
      green: { c: [-10, 253], r: [12.5, 11.5], a: 0.2, tilt: [0.016, -0.018], bumps: [[3, 5, 0.3, 5.5], [-6, -4, 0.2, 4]] }, sand: [[5, 243, 4.6, 3.4, 0.6], [-26, 256, 4.6, 3.6, -0.3]], hills: [[-24, 60, 3, 13], [24, 90, 3, 13], [-28, 150, 3, 14], [20, 190, 3, 14]], woods: [92, 'pine', 'pine'], close: 5.5, things: [['lamp', 0, 0, 1]] },
    { name: '무지개섬', par: 5, sky: 'night', pin: [22, 384], wind: [0.5, 3], say: '가장 긴 섬이에요. 별빛을 따라 끝까지!',
      land: [[0, -6, 6, 80, 18, 26], [6, 80, 26, 160, 26, 27], [26, 160, 6, 250, 27, 27], [6, 250, 4, 296, 27, 22], [18, 352, 22, 386, 23, 31]], fair: [[[0, 14, 7], [6, 72, 12], [22, 146, 13], [18, 206, 13], [6, 260, 13], [4, 286, 12]], [[17, 350, 11], [20, 366, 13]]],
      green: { c: [22, 386], r: [14, 12], a: 0.1, tilt: [-0.012, -0.018], bumps: [[-6, 4, 0.34, 6], [6, -4, 0.2, 5]] }, sand: [[5, 380, 4.8, 3.6, 0.4], [38, 380, 4.8, 3.6, -0.4], [36, 176, 6, 4, 0.8], [-6, 238, 5.4, 4, -0.5]], water: [[-6, 176, 12, 9, 0.4]], hills: [[-16, 60, 2.6, 13], [34, 120, 3, 14], [40, 210, 2.8, 13], [-16, 280, 2.4, 11], [8, 398, 2.4, 11]], woods: [44, 'crystal', 'round'], things: [['rainbow', 6, 312, 16, 342]] },
  ];

  // ---------- 거리 셈 (안쪽이 -) ----------
  const smin = (a, b, k) => { const q = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - q * q * k * 0.25; };
  const pill = (x, y, s) => { const dx = s[2] - s[0], dy = s[3] - s[1], t = clamp(((x - s[0]) * dx + (y - s[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(x - s[0] - dx * t, y - s[1] - dy * t) - lerp(s[4], s[5], t); };
  function oval(x, y, cx, cy, rx, ry, c, s) { const dx = x - cx, dy = y - cy, u = (dx * c + dy * s) / rx, v = (-dx * s + dy * c) / ry, r = Math.hypot(u, v); if (r < 1e-4) return -Math.min(rx, ry); return (r - 1) * r / Math.hypot(u / rx, v / ry); }   // 타원까지의 어림 거리
  // 부드러운 잡음 (-1~1)
  const HASH = new Float32Array(4096); { const r = rng(91); for (let i = 0; i < 4096; i++) HASH[i] = r() * 2 - 1; }
  const at = (i, j) => HASH[((i & 63) << 6) + (j & 63)];
  function noise(x, y) { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; }

  const made = [];
  function hole(n) {
    if (made[n]) return made[n]; const H = HOLES[n], r = rng(700 + n * 37), G = H.green, gc = Math.cos(G.a), gs = Math.sin(G.a), seed = n * 13.7, ovals = l => (l || []).map(o => [o[0], o[1], o[2], o[3], Math.cos(o[4]), Math.sin(o[4])]), sands = ovals(H.sand), ponds = ovals(H.water);
    const legs = (H.fair || []).map(l => l.slice(1).map((q, i) => [l[i][0], l[i][1], q[0], q[1], l[i][2], q[2]]));
    const dLand = (x, y) => { let d = 1e9; for (const s of H.land) d = d > 1e8 ? pill(x, y, s) : smin(d, pill(x, y, s), 14); return d + noise(x / 15 + seed, y / 15) * 2.4 + noise(x / 5.5, y / 5.5 + seed) * 0.7; };
    const dFair = (x, y) => { let d = 1e9; for (const l of legs) { let e = 1e9; for (const s of l) e = Math.min(e, pill(x, y, s)); d = Math.min(d, e); } return d + noise(x / 11, y / 11 + seed) * 1.1; };
    const dGreen = (x, y) => oval(x, y, G.c[0], G.c[1], G.r[0], G.r[1], gc, gs) + noise(x / 7 + seed, y / 7) * 0.5;
    const near = (l, x, y, w) => { let d = 1e9; for (const o of l) { if (Math.abs(x - o[0]) > o[2] + o[3] + 14 || Math.abs(y - o[1]) > o[2] + o[3] + 14) continue; d = Math.min(d, oval(x, y, ...o)); } return d > 1e8 ? 99 : d + noise(x / 3.4 + seed, y / 3.4) * w; };
    const dSand = (x, y) => near(sands, x, y, 0.55), dPond = (x, y) => near(ponds, x, y, 0.8), dTee = (x, y) => { const u = Math.abs(x) - 3.4, v = Math.abs(y + 0.4) - 3.6; return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0) - 0.6; };
    // 땅: 완만한 물결 + 언덕 + 계단 → 그린 · 티 · 연못 둘레는 다져서 편평하게
    const wild = (x, y) => { let h = noise(x / 34 + seed, y / 34) * 1.1 + noise(x / 13, y / 13 + seed) * 0.28; for (const [a, b, up, R] of H.hills || []) { const q = ((x - a) * (x - a) + (y - b) * (y - b)) / (R * R); if (q < 6) h += up * Math.exp(-q * 1.4); } for (const [y0, up, w] of H.steps || []) h += up * ease((y + noise(x / 12, seed) * 3 - y0 + w / 2) / w); return h; };
    const lvl = ponds.map(o => { let m = 1e9; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, u = Math.cos(a) * (o[2] + 1.5), v = Math.sin(a) * (o[3] + 1.5); m = Math.min(m, wild(o[0] + u * o[4] - v * o[5], o[1] + u * o[5] + v * o[4])); } return m; }), pool = lvl.length ? Math.min(...lvl) - 0.35 : -99;   // 물 높이 (연못이 여럿이면 같은 높이로)
    const g0 = (() => { let s = 0; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; s += wild(G.c[0] + Math.cos(a) * G.r[0], G.c[1] + Math.sin(a) * G.r[1]); } return s / 12 + (G.up === undefined ? 0.7 : G.up); })(), t0 = wild(0, 0) + 0.45;
    function h(x, y) {
      let v = wild(x, y); const dg = dGreen(x, y); if (dg < 12) { const dx = x - G.c[0], dy = y - G.c[1]; let g = g0 - dx * G.tilt[0] - dy * G.tilt[1]; for (const [a, b, up, R] of G.bumps || []) { const q = ((dx - a) * (dx - a) + (dy - b) * (dy - b)) / (R * R); if (q < 6) g += up * 0.6 * Math.exp(-q * 1.3); } v = lerp(v, g, ease((11 - dg) / 10)); }
      const dt = dTee(x, y); if (dt < 7) v = lerp(v, t0, ease((6 - dt) / 5.5)); if (ponds.length) { const dw = dPond(x, y); if (dw < 7) { v = lerp(v, Math.max(pool + 0.3, Math.min(v, pool + 0.9)), ease((7 - dw) / 6)); if (dw < 1.2) v = lerp(v, pool - 1.4, ease((1.2 - dw) / 3.4)); } }
      const ds = dSand(x, y); if (ds < 2) v += ds > 0 ? 0.16 * ease(1 - ds / 2) * ease(dg / 1.6) : lerp(0.16, -0.62, ease(-ds / 1.5)) + noise(x / 1.9, y / 1.9) * 0.05 * ease(-ds); return v;
    }
    const E = 0.12, slope = (x, y, o = [0, 0]) => { o[0] = (h(x + E, y) - h(x - E, y)) / (2 * E); o[1] = (h(x, y + E) - h(x, y - E)) / (2 * E); return o; };
    const on = (x, y) => { if (dLand(x, y) > 0) return VOID; if (ponds.length && dPond(x, y) < 0) return WATER; if (dSand(x, y) < 0) return SAND; const g = dGreen(x, y); if (g < 0) return GREEN; if (g < 1.5) return EDGE; if (dTee(x, y) < 0) return TEE; return dFair(x, y) < 0 ? FAIR : ROUGH; };
    const field = (x, y, o) => { o[0] = Math.min(dFair(x, y), dTee(x, y)); o[1] = dGreen(x, y); o[2] = dSand(x, y); o[3] = ponds.length ? dPond(x, y) : 99; o[4] = dLand(x, y); return o; };
    const box = [1e9, 1e9, -1e9, -1e9]; for (const s of H.land) for (const [x, y, R] of [[s[0], s[1], s[4]], [s[2], s[3], s[5]]]) { box[0] = Math.min(box[0], x - R - 4); box[1] = Math.min(box[1], y - R - 4); box[2] = Math.max(box[2], x + R + 4); box[3] = Math.max(box[3], y + R + 4); }
    // 나무: 페어웨이 · 그린 · 모래 · 물 · 장식에서 떨어진 자리에만 (치는 자리와 카메라 바로 뒤도 비움)
    const trees = [], [count, k1, k2] = H.woods, gap = H.close || 7, things = (H.things || []).map(t => t.slice()), clear = (x, y, m) => dLand(x, y) < -2.6 && dFair(x, y) > m && dGreen(x, y) > 5.5 && dSand(x, y) > 2 && (!ponds.length || dPond(x, y) > 2.2) && !(Math.abs(x) < 9 && y < 16) && things.every(t => t[0] === 'lamp' || Math.hypot(x - t[1], y - t[2]) > 6.5);
    for (let i = 0; i < count * 40 && trees.length < count; i++) { const x = lerp(box[0], box[2], r()), y = lerp(box[1], box[3], r()), s = 0.8 + r() * 0.5; if (!clear(x, y, 2.4) || trees.some(t => Math.hypot(t.x - x, t.y - y) < gap * (0.6 + r() * 0.5))) continue; trees.push({ x, y, h: h(x, y), s, kind: r() < 0.62 ? k1 : k2, a: r() * 6.28 }); }
    if (things.some(t => t[0] === 'lamp')) { things.length = 0; for (const l of legs) for (const s of l) for (let q = 0; q < 2; q++) for (const e of [-1, 1]) { const t = q * 0.5 + 0.25, x = lerp(s[0], s[2], t), y = lerp(s[1], s[3], t), dx = s[2] - s[0], dy = s[3] - s[1], L = Math.hypot(dx, dy), w = lerp(s[4], s[5], t) + 1.6, X = x + dy / L * w * e, Y = y - dx / L * w * e; if (dLand(X, Y) < -2 && dGreen(X, Y) > 4 && dSand(X, Y) > 1.5) things.push(['lamp', X, Y, 1]); } }
    for (const t of things) t.h = h(t[1], t[2]);
    const len = Math.round(H.par < 5 && n !== 5 ? Math.hypot(...H.pin) : (legs.flat().reduce((s, l) => s + Math.hypot(l[2] - l[0], l[3] - l[1]), 0) + Math.hypot(H.pin[0] - legs[legs.length - 1].slice(-1)[0][2], H.pin[1] - legs[legs.length - 1].slice(-1)[0][3]) + (legs.length > 1 ? Math.hypot(legs[1][0][0] - legs[0].slice(-1)[0][2], legs[1][0][1] - legs[0].slice(-1)[0][3]) : 0) + 14) / 5 * 1) * (H.par < 5 && n !== 5 ? 1 : 5);
    return (made[n] = Object.assign({}, H, { n, h, slope, on, field, edge: dLand, green2: dGreen, sand2: dSand, pond: ponds.length ? dPond : () => 99, fair2: dFair, pool, ponds, trees, things, box, len, legs }));
  }
  Object.assign(GF, { HOLES, hole, noise, rng, clamp, lerp, ease, VOID, WATER, SAND, GREEN, EDGE, TEE, FAIR, ROUGH });
})();
