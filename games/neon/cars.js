/* ============================================================
 * 네온 드리프트 — 자동차 (모두 우리가 만든 차. 진짜 회사·차 이름은 안 씀)
 *
 *  차 모양은 앞뒤로 몇 자리의 너비·높이만 적으면, 그 사이를 부드러운 곡면으로 이어 만듦 (바퀴 자리는 둥글게 파냄)
 *  전조등·미등·줄무늬는 그 곡면 위에 그대로 붙는 조각이라 어떤 모양이든 들뜨지 않음
 *  차 한 대 = 그리기 한 번 (바퀴도 같은 덩어리에 있고 셰이더에서 굴림·꺾임)
 *
 *  차 자리: x 오른쪽 · y 위 · z 뒤 (앞은 -z), 원점은 길바닥의 차 한가운데
 *  (차 목록 ND.CARS는 drive.js)
 *  ND.cars.model(번호)  { geo, wheels, lights … }   ND.cars.material()  칠 셰이더   ND.cars.trophy()  트로피 모양 (같은 칠)
 * ============================================================ */
(() => {
  'use strict';
  const ND = window.ND = window.ND || {}, THREE = window.THREE, { U, SKY, WALLS, V3, u, hex } = ND.gfx;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;

  // [z, 값]들을 지나는 부드러운 곡선
  function cur(keys) {
    const n = keys.length, m = keys.map((k, i) => { const a = keys[Math.max(0, i - 1)], b = keys[Math.min(n - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0] || 1); });
    return z => {
      if (z <= keys[0][0]) return keys[0][1]; if (z >= keys[n - 1][0]) return keys[n - 1][1];
      let i = 0; while (keys[i + 1][0] < z) i++;
      const [x0, y0] = keys[i], [x1, y1] = keys[i + 1], h = x1 - x0, t = (z - x0) / h, t2 = t * t, t3 = t2 * t;
      return y0 * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + y1 * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2);
    };
  }

  // 재질 [빨강 초록 파랑 · 고른 색을 얼마나 · 비침 · 빛남]
  const M = {
    paint: [1, 1, 1, 1, 1, 0], dark: [0.02, 0.022, 0.03, 0, 0.35, 0], black: [0.004, 0.004, 0.006, 0, 0.05, 0], glass: [0.012, 0.016, 0.03, 0, 1.15, 0], trim: [0.05, 0.05, 0.06, 0, 0.6, 0],
    head: [0.85, 0.95, 1, 0, 0, 1.5], tail: [1, 0.05, 0.1, 0, 0, 2], neon: [1, 1, 1, 2, 0, 1.3], tyre: [0.018, 0.018, 0.022, 0, 0.06, 0], rim: [0.42, 0.44, 0.5, 0, 0.9, 0], chrome: [0.5, 0.52, 0.58, 0, 1.2, 0], stripe: [0.95, 0.95, 1, 0, 0.8, 0],
  };

  // 세모 모음: 바깥을 보게 스스로 뒤집고, 각이 완만한 이웃끼리만 매끈하게 이음
  class Soup {
    constructor() { this.t = []; }
    tri(a, b, c, m, from, hub = null, front = 0) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
      const out = nx * ((a[0] + b[0] + c[0]) / 3 - from[0]) + ny * ((a[1] + b[1] + c[1]) / 3 - from[1]) + nz * ((a[2] + b[2] + c[2]) / 3 - from[2]);
      if (out < 0) { [b, c] = [c, b]; nx = -nx; ny = -ny; nz = -nz; } this.t.push({ v: [a, b, c], n: [nx / l, ny / l, nz / l], w: l, m, hub, front });
    }
    quad(a, b, c, d, m, from, hub, front) { this.tri(a, b, c, m, from, hub, front); this.tri(a, c, d, m, from, hub, front); }
    box(x, y, z, w, h, l, m, tilt = 0) { const o = [x, y, z], p = (i, j, k) => { const yy = j * h / 2, zz = k * l / 2, c = Math.cos(tilt), s = Math.sin(tilt); return [x + i * w / 2, y + yy * c - zz * s, z + yy * s + zz * c]; }; for (const [a, b, c, d] of [[[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], [[-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1]]]) this.quad(p(...a), p(...b), p(...c), p(...d), m, o); }
    geo(crease = 0.8) {
      const key = v => `${Math.round(v[0] * 2000)},${Math.round(v[1] * 2000)},${Math.round(v[2] * 2000)}`, at = new Map();
      for (const t of this.t) { t.k = t.v.map(v => key(v) + (t.hub ? t.hub.join() : '')); for (const k of t.k) { const l = at.get(k); if (l) l.push(t); else at.set(k, [t]); } }
      const P = [], N = [], C = [], K = [], H = [], I = [], seen = new Map();
      for (const t of this.t) t.v.forEach((v, q) => {
        let x = 0, y = 0, z = 0; for (const o of at.get(t.k[q])) if (o.n[0] * t.n[0] + o.n[1] * t.n[1] + o.n[2] * t.n[2] > crease) { x += o.n[0] * o.w; y += o.n[1] * o.w; z += o.n[2] * o.w; }
        const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; const id = `${t.k[q]}|${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}|${t.m.join()}`; let i = seen.get(id);
        if (i === undefined) { i = P.length / 3; seen.set(id, i); P.push(...v); N.push(x, y, z); C.push(t.m[0], t.m[1], t.m[2], t.m[3]); K.push(t.m[4], t.m[5], t.hub ? 1 : 0, t.front); const h = t.hub || [0, 0, 0]; H.push(...h); }
        I.push(i);
      });
      const g = new THREE.BufferGeometry(), a = (name, v, n) => g.setAttribute(name, new THREE.Float32BufferAttribute(v, n)); a('position', P, 3); a('normal', N, 3); a('aC', C, 4); a('aM', K, 4); a('aHub', H, 3); g.setIndex(I); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 3); return g;
    }
  }

  // ---------- 모양 ----------
  //  f 앞 끝 · r 뒤 끝 · fz/rz 앞뒤 바퀴 자리 · fr/rr 바퀴 크기 · 나머지는 [z, 값]: xm 가장 넓은 곳의 반너비 · ym 그 높이 · xt 어깨 반너비 · yt 어깨 높이 · yc 보닛·뒤뚜껑 한가운데 높이 · yb 아랫선
  //  지붕(cab): z0 앞유리 아래 · z1 앞유리 위 · z2 뒷유리 위 · z3 뒷유리 아래 · h 높이 · w 아래 반너비 · wt 지붕 반너비
  const BASE = {
    f: -2.28, r: 2.2, fz: -1.4, rz: 1.34, fr: 0.345, rr: 0.365, fw: 0.25, rw: 0.32,
    xm: [[-2.28, 0.72], [-2.05, 0.9], [-1.4, 0.985], [-0.75, 0.945], [0, 0.935], [0.7, 0.965], [1.34, 1.02], [1.9, 0.99], [2.2, 0.93]], ym: [[-2.28, 0.4], [-1.4, 0.5], [0, 0.46], [1.34, 0.6], [2.2, 0.68]],
    xt: [[-2.28, 0.6], [-2.05, 0.76], [-1.4, 0.84], [-0.6, 0.83], [0.3, 0.84], [1.34, 0.87], [2.2, 0.84]], yt: [[-2.28, 0.48], [-2, 0.57], [-1.4, 0.74], [-0.9, 0.765], [0, 0.77], [0.8, 0.85], [1.34, 0.93], [1.9, 0.93], [2.2, 0.9]],
    yc: [[-2.28, 0.5], [-2, 0.57], [-1.4, 0.68], [-0.8, 0.78], [0, 0.8], [1, 0.88], [1.6, 0.9], [2.2, 0.91]], yb: [[-2.28, 0.24], [-1.9, 0.17], [-1, 0.15], [1, 0.16], [1.8, 0.24], [2.2, 0.36]],
    cab: { z0: -1.02, z1: -0.08, z2: 0.42, z3: 1.5, h: 1.15, w: 0.8, wt: 0.52, tail: 0.94 }, wing: 1, head: 'blade', tail: 'bar', stripe: 0, scoop: 0,
  };
  const with_ = (o, cab) => Object.assign({}, BASE, o, { cab: Object.assign({}, BASE.cab, cab) });
  const SHAPES = {
    comet: BASE,
    // 근육질: 긴 보닛 · 높은 엉덩이 · 짧은 지붕
    blaze: with_({ f: -2.36, r: 2.26, fz: -1.5, rz: 1.36, fr: 0.36, rr: 0.38, wing: 0, head: 'round', tail: 'six', stripe: 1, scoop: 1, grille: 1,
      xm: [[-2.36, 0.84], [-2.1, 0.94], [-1.5, 0.99], [-0.6, 0.95], [0.4, 0.96], [1.36, 1.02], [2.26, 0.95]], ym: [[-2.36, 0.52], [-1.5, 0.6], [0, 0.55], [1.36, 0.66], [2.26, 0.68]], xt: [[-2.36, 0.78], [-1.5, 0.86], [0, 0.85], [1.36, 0.88], [2.26, 0.86]],
      yt: [[-2.36, 0.7], [-1.9, 0.8], [-1.5, 0.84], [0, 0.88], [1.2, 0.98], [1.9, 0.98], [2.26, 0.95]], yc: [[-2.36, 0.72], [-1.9, 0.83], [-1, 0.9], [0, 0.93], [1.4, 0.98], [2.26, 0.98]], yb: [[-2.36, 0.26], [-1.9, 0.2], [0, 0.18], [1.9, 0.26], [2.26, 0.36]] },
      { z0: -0.62, z1: 0.06, z2: 0.62, z3: 1.55, h: 1.3, w: 0.8, wt: 0.56, tail: 0.99 }),
    // 통통한 꼬마: 짧고 높은 해치백
    bolt: with_({ f: -1.95, r: 1.86, fz: -1.2, rz: 1.18, fr: 0.34, rr: 0.34, rw: 0.27, wing: 2, head: 'round', tail: 'duo', stripe: 2,
      xm: [[-1.95, 0.74], [-1.7, 0.88], [-1.2, 0.96], [-0.5, 0.91], [0.5, 0.92], [1.18, 0.98], [1.86, 0.88]], ym: [[-1.95, 0.5], [-1.2, 0.58], [0, 0.55], [1.18, 0.62], [1.86, 0.66]], xt: [[-1.95, 0.66], [-1.2, 0.83], [0, 0.82], [1.18, 0.84], [1.86, 0.78]],
      yt: [[-1.95, 0.68], [-1.6, 0.78], [-1.2, 0.85], [0, 0.9], [1.18, 0.98], [1.86, 0.98]], yc: [[-1.95, 0.7], [-1.6, 0.81], [-1, 0.92], [0, 0.95], [1.2, 1], [1.86, 1]], yb: [[-1.95, 0.26], [-1.5, 0.19], [0, 0.17], [1.5, 0.22], [1.86, 0.34]] },
      { z0: -0.95, z1: -0.25, z2: 1.02, z3: 1.8, h: 1.42, w: 0.79, wt: 0.6, tail: 1.0 }),
    // 각진 옛날 미래차: 쐐기
    wedge: with_({ f: -2.3, r: 2.14, fz: -1.38, rz: 1.3, wing: 0, head: 'pop', tail: 'grid', stripe: 0,
      xm: [[-2.3, 0.86], [-2.1, 0.92], [-1.38, 0.97], [0, 0.95], [1.3, 1], [2.14, 0.96]], ym: [[-2.3, 0.38], [0, 0.5], [2.14, 0.62]], xt: [[-2.3, 0.84], [-1.38, 0.86], [0, 0.85], [1.3, 0.88], [2.14, 0.9]],
      yt: [[-2.3, 0.42], [-1.38, 0.68], [-0.6, 0.79], [0.6, 0.86], [1.3, 0.93], [2.14, 0.96]], yc: [[-2.3, 0.43], [-1.38, 0.68], [-0.8, 0.79], [0.6, 0.87], [1.3, 0.94], [2.14, 0.97]], yb: [[-2.3, 0.24], [-1.6, 0.17], [0, 0.16], [1.6, 0.22], [2.14, 0.4]] },
      { z0: -1.08, z1: -0.02, z2: 0.36, z3: 1.2, h: 1.12, w: 0.8, wt: 0.58, tail: 0.95 }),
    // 매끈한 물방울: 바퀴를 반쯤 덮고 지느러미
    wave: with_({ f: -2.34, r: 2.42, fz: -1.42, rz: 1.42, wing: 3, head: 'line', tail: 'ring',
      xm: [[-2.34, 0.6], [-2.05, 0.86], [-1.42, 0.98], [-0.6, 0.93], [0.4, 0.93], [1.42, 1], [2, 0.86], [2.42, 0.6]], ym: [[-2.34, 0.42], [-1.42, 0.52], [0, 0.48], [1.42, 0.58], [2.42, 0.64]], xt: [[-2.34, 0.44], [-2.05, 0.68], [-1.42, 0.82], [0, 0.8], [1.42, 0.82], [2.42, 0.44]],
      yt: [[-2.34, 0.5], [-2, 0.62], [-1.42, 0.79], [-0.8, 0.78], [0.3, 0.8], [1.42, 0.9], [2, 0.84], [2.42, 0.74]], yc: [[-2.34, 0.51], [-1.9, 0.62], [-1.2, 0.72], [0, 0.82], [1.4, 0.9], [2.42, 0.76]] },
      { z0: -1.2, z1: -0.25, z2: 0.36, z3: 1.98, h: 1.17, w: 0.76, wt: 0.46, tail: 0.86 }),
    // 높은 산길 차: 큰 바퀴 · 지붕등
    summit: with_({ f: -2.05, r: 2.02, fz: -1.3, rz: 1.26, fr: 0.41, rr: 0.41, fw: 0.29, rw: 0.29, wing: 2, head: 'round', tail: 'duo', stripe: 2, lamps: 1,
      xm: [[-2.05, 0.82], [-1.8, 0.93], [-1.3, 1.02], [-0.5, 0.95], [0.5, 0.95], [1.26, 1.03], [2.02, 0.92]], ym: [[-2.05, 0.6], [-1.3, 0.7], [0, 0.66], [1.26, 0.72], [2.02, 0.74]], xt: [[-2.05, 0.74], [-1.3, 0.88], [0, 0.86], [1.26, 0.89], [2.02, 0.84]],
      yt: [[-2.05, 0.8], [-1.7, 0.9], [-1.3, 0.97], [0, 1], [1.26, 1.07], [2.02, 1.06]], yc: [[-2.05, 0.82], [-1.7, 0.94], [-1, 1.03], [0, 1.05], [1.2, 1.08], [2.02, 1.08]], yb: [[-2.05, 0.4], [-1.7, 0.3], [0, 0.28], [1.7, 0.32], [2.02, 0.44]] },
      { z0: -0.9, z1: -0.28, z2: 0.98, z3: 1.86, h: 1.5, w: 0.82, wt: 0.62, tail: 1.08 }),
  };

  function build(sh) {
    const S = new Soup(), f = { xm: cur(sh.xm), ym: cur(sh.ym), xt: cur(sh.xt), yt: cur(sh.yt), yc: cur(sh.yc), yb: cur(sh.yb) }, L = sh.r - sh.f, mid = z => [0, Math.min(0.5, (f.yb(z) + Math.min(f.yc(z), f.yt(z))) / 2), clamp(z, sh.f + 0.8, sh.r - 0.8)];
    const arch = z => { let y = 0; for (const [zw, r] of [[sh.fz, sh.fr], [sh.rz, sh.rr]]) { const R = r + 0.065, q = R * R - (z - zw) * (z - zw); if (q > 0) y = Math.max(y, r + Math.sqrt(q)); } return y; };
    // 겉면의 한 점: z 앞뒤, v 0 아랫선 → 0.3 가장 넓은 곳 → 0.55 어깨 → 1 한가운데
    const skin = (z, v, off = 0) => {
      const a = arch(z), xm = f.xm(z), xt = Math.min(f.xt(z), xm - 0.02), yt = f.yt(z), yc = f.yc(z), yb = Math.max(f.yb(z), a), ym = clamp(f.ym(z), yb + 0.03, yt - 0.04); let x, y;
      if (v < 0.3) { const t = v / 0.3; x = lerp(a > 0 ? xm - 0.012 : xm - 0.075, xm, 1 - (1 - t) * (1 - t)); y = lerp(yb, ym, t); }
      else if (v < 0.55) { const t = (v - 0.3) / 0.25, e = t * t; x = lerp(xm, xt, t * 0.42 + e * 0.58); y = lerp(ym, yt, 1 - (1 - t) * (1 - t) * 0.75 - (1 - t) * 0.25); }
      else { const t = (v - 0.55) / 0.45; x = xt * (1 - t); y = yt + (yc - yt) * (t * (2 - t)) + 0.012 * Math.sin(t * Math.PI); }
      if (off) { const n = v < 0.42 ? [1, 0.15] : v < 0.6 ? [0.55, 0.85] : [0.05, 1]; x += n[0] * off; y += n[1] * off; } return [x, y, z];
    };
    const flip = p => [-p[0], p[1], p[2]];
    // 겉면에 붙는 조각: (z, v) 네 귀퉁이 → 양쪽에
    const patch = (c, nu, nv, off, m, sides = [1, -1]) => { const at = (i, j) => { const s = i / nu, t = j / nv, z = lerp(lerp(c[0][0], c[1][0], s), lerp(c[3][0], c[2][0], s), t), v = lerp(lerp(c[0][1], c[1][1], s), lerp(c[3][1], c[2][1], s), t); return skin(z, v, off); };
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) for (const s of sides) { const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)].map(s < 0 ? flip : p => p); S.quad(...q, m, mid(q[0][2])); } };
    // 차체
    const zs = new Set(); for (let i = 0; i <= 26; i++) zs.add(+(sh.f + L * i / 26).toFixed(3)); for (const [zw, r] of [[sh.fz, sh.fr], [sh.rz, sh.rr]]) for (let a = 0; a <= 12; a++) zs.add(+(zw + (r + 0.0649) * Math.cos(a * Math.PI / 12)).toFixed(3));
    const Z = [...zs].sort((a, b) => a - b).filter((z, i, l) => !i || z - l[i - 1] > 0.018), Vs = [0, 0.1, 0.2, 0.3, 0.38, 0.46, 0.55, 0.66, 0.8, 1];
    for (let i = 0; i + 1 < Z.length; i++) for (let j = 0; j + 1 < Vs.length; j++) for (const s of [1, -1]) { const q = [skin(Z[i], Vs[j]), skin(Z[i + 1], Vs[j]), skin(Z[i + 1], Vs[j + 1]), skin(Z[i], Vs[j + 1])].map(s < 0 ? flip : p => p); S.quad(...q, Vs[j] < 0.1 && !arch((Z[i] + Z[i + 1]) / 2) ? M.dark : M.paint, mid(q[0][2])); }
    // 앞뒤 막음 (검은 판) · 바닥 · 바퀴 뒤 어둠
    for (const z of [sh.f, sh.r]) for (let j = 0; j + 1 < Vs.length; j++) { const a = skin(z, Vs[j]), b = skin(z, Vs[j + 1]); S.quad(flip(a), a, b, flip(b), (z < 0 ? (sh.grille ? Vs[j] > 0.5 : Vs[j] > 0.18) : Vs[j] > 0.5 || Vs[j] > 0.05 && Vs[j] < 0.25) ? M.paint : M.dark, [0, 0.4, 0]); }
    S.box(0, 0.36, (sh.fz + sh.rz) / 2, 1.28, 0.44, L - 0.4, M.black);
    // 차 밑 (묘기로 뒤집힐 때 보임): 네온관 · 뼈대 · 배기관과 소음기
    { const y = 0.132, a = sh.fz + 0.42, b = sh.rz - 0.42, c = (a + b) / 2; for (const s of [1, -1]) S.box(s * 0.5, y, c, 0.05, 0.02, b - a, M.neon); for (const z of [a, b]) S.box(0, y, z, 1.05, 0.02, 0.05, M.neon); for (let i = 1; i < 5; i++) S.box(0, y + 0.004, lerp(a, b, i / 5), 0.95, 0.02, 0.09, M.trim); S.box(0, y - 0.012, c, 0.09, 0.03, b - a + 0.5, M.chrome); S.box(0, y - 0.012, sh.r - 0.62, 0.78, 0.05, 0.26, M.chrome); for (const s of [1, -1]) S.box(s * 0.34, y, sh.r - 0.32, 0.08, 0.03, 0.4, M.chrome); }
    // 지붕: 유리 통째 + 칠한 지붕
    const c = sh.cab, base = z => Math.min(f.yt(z), f.yc(z)) - 0.05, top = cur([[c.z0, base(c.z0) + 0.06], [lerp(c.z0, c.z1, 0.55), lerp(base(c.z0), c.h, 0.66)], [c.z1, c.h - 0.015], [(c.z1 + c.z2) / 2, c.h], [c.z2, c.h - 0.02], [lerp(c.z2, c.z3, 0.6), lerp(c.h, c.tail, 0.62)], [c.z3, c.tail]]);
    const wb = cur([[c.z0, c.w * 0.72], [c.z0 + 0.35, c.w * 0.93], [c.z1, c.w], [c.z2, c.w], [c.z3 - 0.3, c.w * 0.86], [c.z3, c.w * 0.62]]), wt = cur([[c.z0, c.w * 0.66], [c.z1, c.wt], [c.z2, c.wt], [c.z3, c.w * 0.52]]);
    const dome = (z, v, off = 0) => { const y0 = base(z), y1 = Math.max(top(z), y0 + 0.02), a = wb(z), b = wt(z); let x, y; if (v < 0.5) { const t = v / 0.5; x = lerp(a, b, t * 0.8 + t * t * 0.2); y = lerp(y0, y1 - 0.045 * clamp((y1 - y0) * 3, 0, 1), t); } else { const t = (v - 0.5) / 0.5; x = b * (1 - t * t * 0.35 - t * 0.65); y = y1 - 0.045 * clamp((y1 - y0) * 3, 0, 1) * (1 - t) * (1 - t); } return [x + (v < 0.5 ? off : 0), y + (v < 0.5 ? off * 0.4 : off), z]; };
    const gz = []; for (let i = 0; i <= 14; i++) gz.push(lerp(c.z0, c.z3, i / 14)); const gv = [0, 0.25, 0.5, 0.62, 0.8, 1];
    for (let i = 0; i < 14; i++) for (let j = 0; j < 5; j++) for (const s of [1, -1]) { const zc = (gz[i] + gz[i + 1]) / 2, roof = j >= 2 && zc > c.z1 - 0.02 && zc < c.z2 + 0.06, q = [dome(gz[i], gv[j]), dome(gz[i + 1], gv[j]), dome(gz[i + 1], gv[j + 1]), dome(gz[i], gv[j + 1])].map(s < 0 ? flip : p => p); S.quad(...q, roof ? M.paint : M.glass, [0, 0.6, clamp(zc, c.z1, c.z2)]); }
    // 기둥: 앞유리 옆선 · 뒤쪽 받침 (칠)
    for (const s of [1, -1]) { const line = (z0, z1, w, m) => { const n = 5; for (let i = 0; i < n; i++) { const a = lerp(z0, z1, i / n), b = lerp(z0, z1, (i + 1) / n), q = [dome(a, 0.42, 0.006), dome(b, 0.42, 0.006), dome(b, 0.42 + w, 0.007), dome(a, 0.42 + w, 0.007)].map(s < 0 ? flip : p => p); S.quad(...q, m, [0, 0.6, (c.z1 + c.z2) / 2]); } }; line(c.z0 + 0.12, c.z1, 0.13, M.paint); line(c.z2, c.z3 - 0.2, 0.13, M.paint); const zc = lerp(c.z2, c.z3, 0.18), q = [dome(zc - 0.05, 0, 0.006), dome(zc + 0.11, 0, 0.006), dome(zc + 0.03, 0.46, 0.006), dome(zc - 0.07, 0.46, 0.006)].map(s < 0 ? flip : p => p); S.quad(...q, M.paint, [0, 0.6, (c.z1 + c.z2) / 2]); }
    // 옆구리: 문 뒤 공기구멍 · 아랫단 · 거울
    if (sh.stripe !== 2) patch([[0.42, 0.24], [0.98, 0.2], [0.9, 0.42], [0.6, 0.36]], 4, 3, 0.004, M.dark); patch([[sh.fz + 0.5, 0.055], [sh.rz - 0.5, 0.055], [sh.rz - 0.5, 0.085], [sh.fz + 0.5, 0.085]], 6, 1, 0.012, M.neon);
    for (const s of [1, -1]) { S.box(s * (c.w + 0.1), base(c.z0 + 0.5) + 0.15, c.z0 + 0.52, 0.17, 0.085, 0.1, M.paint); S.box(s * (c.w + 0.0), base(c.z0 + 0.5) + 0.1, c.z0 + 0.54, 0.12, 0.03, 0.05, M.dark); }
    // 앞: 아랫턱 · 공기구멍 · 전조등
    const fx = f.xm(sh.f + 0.12); S.box(0, f.yb(sh.f) - 0.045, sh.f + 0.17, fx * 1.72, 0.03, 0.36, M.dark); S.box(0, f.yb(sh.f) - 0.028, sh.f - 0.005, fx * 1.5, 0.012, 0.02, M.neon); S.box(0, lerp(f.yb(sh.f), f.ym(sh.f), 0.42), sh.f + 0.01, fx * 1.12, 0.1, 0.06, M.black); for (const s of [1, -1]) S.box(s * fx * 0.74, lerp(f.yb(sh.f), f.ym(sh.f), 0.45), sh.f + 0.05, fx * 0.2, 0.09, 0.07, M.black);
    const h = sh.f; if (sh.head === 'blade') { patch([[h + 0.16, 0.4], [h + 0.62, 0.5], [h + 0.6, 0.57], [h + 0.12, 0.5]], 5, 2, 0.006, M.black); patch([[h + 0.15, 0.44], [h + 0.6, 0.525], [h + 0.58, 0.55], [h + 0.14, 0.475]], 5, 1, 0.012, M.head); }
    else if (sh.head === 'line') { patch([[h + 0.05, 0.42], [h + 0.75, 0.5], [h + 0.75, 0.525], [h + 0.05, 0.46]], 7, 1, 0.01, M.head); for (let j = 0; j < 1; j++) S.quad(flip(skin(h, 0.42, 0.01)), skin(h, 0.42, 0.01), skin(h, 0.46, 0.01), flip(skin(h, 0.46, 0.01)), M.head, [0, 0.5, 0]); }
    else if (sh.head === 'pop') { patch([[h + 0.02, 0.36], [h + 0.02, 0.52], [h + 0.1, 0.52], [h + 0.1, 0.36]], 1, 3, 0.008, M.head); S.quad([-0.55, f.yt(h) - 0.005, h - 0.012], [0.55, f.yt(h) - 0.005, h - 0.012], [0.55, f.yt(h) - 0.03, h - 0.012], [-0.55, f.yt(h) - 0.03, h - 0.012], M.head, [0, 0.5, 0]); }
    else for (const s of [1, -1]) for (const [dx, r] of [[0, 0.105], [-0.24, 0.075]]) { const x = s * (fx - 0.2 + dx), y = lerp(f.ym(h), f.yt(h), 0.55), z = h - 0.02 + (dx ? 0 : 0.05), n = 12; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, p = (q, k, zz) => [x + Math.cos(q) * r * k, y + Math.sin(q) * r * k, zz]; S.tri([x, y, z - 0.012], p(a, 0.72, z - 0.01), p(b, 0.72, z - 0.01), M.head, [0, 0.5, 0]); S.quad(p(a, 0.72, z - 0.01), p(b, 0.72, z - 0.01), p(b, 1.12, z + 0.02), p(a, 1.12, z + 0.02), M.dark, [x, y, 0]); } }
    // 뒤: 미등 · 바람 가르는 판 · 배기구
    const t = sh.r, tx = f.xt(t), ty = lerp(f.ym(t), f.yt(t), 0.5), bar = (x0, x1, y0, y1, m, z = t + 0.012) => S.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], m, [0, 0.5, 0]);
    S.quad([-tx * 0.98, ty - 0.1, t + 0.006], [tx * 0.98, ty - 0.1, t + 0.006], [tx * 0.96, ty + 0.1, t + 0.006], [-tx * 0.96, ty + 0.1, t + 0.006], M.black, [0, 0.5, 0]);
    if (sh.tail === 'bar') { bar(-tx * 0.95, tx * 0.95, ty + 0.01, ty + 0.055, M.tail); for (const s of [1, -1]) { bar(s * tx * 0.95, s * tx * 0.62, ty - 0.065, ty - 0.035, M.tail); patch([[t - 0.2, 0.4], [t, 0.4], [t, 0.45], [t - 0.2, 0.43]], 2, 1, 0.01, M.tail); } }
    else if (sh.tail === 'six') for (const s of [1, -1]) for (let i = 0; i < 3; i++) bar(s * (tx * 0.93 - i * 0.18), s * (tx * 0.93 - i * 0.18 - 0.13), ty - 0.07, ty + 0.07, M.tail);
    else if (sh.tail === 'grid') { for (let j = 0; j < 3; j++) bar(-tx * 0.94, tx * 0.94, ty - 0.07 + j * 0.055, ty - 0.045 + j * 0.055, M.tail); }
    else if (sh.tail === 'ring') { for (const s of [1, -1]) for (let i = 0; i < 14; i++) { const a = i / 14 * 6.2832, b = (i + 1) / 14 * 6.2832, p = (q, r) => [s * tx * 0.55 + Math.cos(q) * r, ty + Math.sin(q) * r, t + 0.014]; S.quad(p(a, 0.1), p(b, 0.1), p(b, 0.065), p(a, 0.065), M.tail, [0, 0.5, 0]); } }
    else for (const s of [1, -1]) { bar(s * tx * 0.95, s * tx * 0.66, ty - 0.085, ty + 0.085, M.tail); }
    S.box(0, f.yb(t) + 0.02, t - 0.14, tx * 1.7, 0.05, 0.4, M.dark, -0.25); for (let i = -2; i <= 2; i++) S.box(i * 0.24, f.yb(t) + 0.02, t - 0.02, 0.025, 0.14, 0.3, M.dark);
    for (const s of [1, -1]) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832, b = (i + 1) / 12 * 6.2832, x = s * 0.34, y = f.yb(t) + 0.13, p = (q, r, z) => [x + Math.cos(q) * r, y + Math.sin(q) * r, z]; S.quad(p(a, 0.07, t + 0.05), p(b, 0.07, t + 0.05), p(b, 0.07, t - 0.1), p(a, 0.07, t - 0.1), M.chrome, [x, y, t]); S.tri([x, y, t + 0.02], p(a, 0.068, t + 0.045), p(b, 0.068, t + 0.045), M.black, [0, 0.5, 0]); }
    // 뒷날개 1 낮은 날개 · 2 지붕 끝 · 3 지느러미
    if (sh.wing === 1) { const y = f.yt(t) + 0.24; S.box(0, y, t - 0.2, tx * 2.02, 0.03, 0.32, M.dark, 0.14); S.box(0, y + 0.035, t - 0.05, tx * 2.02, 0.02, 0.03, M.neon); for (const s of [1, -1]) { S.box(s * tx * 1.0, y, t - 0.2, 0.02, 0.12, 0.36, M.paint); S.box(s * 0.5, y - 0.13, t - 0.22, 0.03, 0.25, 0.14, M.dark, 0.25); } }
    else if (sh.wing === 2) { S.box(0, c.h - 0.005, c.z2 + 0.36, c.wt * 1.9, 0.03, 0.42, M.paint, -0.08); S.box(0, c.h + 0.012, c.z2 + 0.56, c.wt * 1.86, 0.02, 0.03, M.neon); }
    else if (sh.wing === 3) { const q = [[f.yc(t - 1.25) - 0.03, t - 1.25], [f.yc(t - 0.1) - 0.04, t - 0.1], [f.yc(t) + 0.4, t + 0.02], [f.yc(t) + 0.38, t - 0.2]], p = (k, x) => [x, q[k][0], q[k][1]], w = 0.018; for (const s of [1, -1]) S.quad(p(0, s * w), p(1, s * w), p(2, s * w), p(3, s * w), M.paint, [0, 0.8, t - 0.4]); S.quad(p(0, w), p(3, w), p(3, -w), p(0, -w), M.paint, [0, 0.5, t]); S.quad(p(1, w * 1.4), p(2, w * 1.4), p(2, -w * 1.4), p(1, -w * 1.4), M.neon, [0, 0.8, t - 1]); S.quad(p(2, w * 1.4), p(3, w * 1.4), p(3, -w * 1.4), p(2, -w * 1.4), M.neon, [0, 0.4, t]); }
    // 줄무늬 · 보닛 공기구멍 · 지붕등
    if (sh.stripe === 1) for (const s of [1, -1]) { patch([[sh.f + 0.02, 0.9], [c.z0 + 0.02, 0.9], [c.z0 + 0.02, 0.76], [sh.f + 0.02, 0.76]], 8, 1, 0.004, M.stripe, [s]); patch([[c.z3 - 0.02, 0.9], [t - 0.01, 0.9], [t - 0.01, 0.76], [c.z3 - 0.02, 0.76]], 4, 1, 0.004, M.stripe, [s]); }
    if (sh.stripe === 2) { patch([[sh.fz + 0.42, 0.3], [sh.rz - 0.44, 0.3], [sh.rz - 0.44, 0.38], [sh.fz + 0.42, 0.34]], 6, 1, 0.005, M.stripe); }
    if (sh.scoop) { S.box(0, f.yc(-1.1) + 0.06, -1.15, 0.5, 0.12, 0.62, M.paint, 0.03); S.box(0, f.yc(-1.1) + 0.07, -1.465, 0.42, 0.075, 0.02, M.black); }
    if (sh.lamps) for (let i = 0; i < 4; i++) { const x = (i - 1.5) * 0.26; S.box(x, c.h + 0.07, c.z1 + 0.16, 0.2, 0.13, 0.1, M.dark); S.quad([x - 0.08, c.h + 0.02, c.z1 + 0.105], [x + 0.08, c.h + 0.02, c.z1 + 0.105], [x + 0.08, c.h + 0.12, c.z1 + 0.105], [x - 0.08, c.h + 0.12, c.z1 + 0.105], M.head, [x, c.h, c.z1 + 0.4]); }
    // 바퀴
    const hubs = [];
    for (const [z, r, w, front] of [[sh.fz, sh.fr, sh.fw, 1], [sh.rz, sh.rr, sh.rw, 0]]) for (const s of [1, -1]) {
      const hub = [s * (f.xm(z) - w / 2 - 0.02), r, z], n = 20, from = [0, 0, 0], ring = (q, rr, x) => [s * x, Math.sin(q) * rr, Math.cos(q) * rr]; hubs.push({ x: hub[0], y: r, z, r, front, w });
      for (let i = 0; i < n; i++) {
        const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, O = w / 2, q = (r0, x0, r1, x1, m, o) => S.quad(ring(a, r0, x0), ring(b, r0, x0), ring(b, r1, x1), ring(a, r1, x1), m, o || from, hub, front);
        q(r, -O * 0.86, r, O * 0.86, M.tyre); q(r, O * 0.86, r * 0.94, O, M.tyre); q(r * 0.94, O, r * 0.74, O * 0.98, M.tyre, [-s, 0, 0]); q(r * 0.74, O * 0.99, r * 0.7, O * 0.94, M.neon, [-s, 0, 0]); q(r * 0.7, O * 0.9, r * 0.66, O * 0.4, M.dark, [s * 4, 0, 0].map((v, k) => k ? 0 : -v)); q(r * 0.68, O * 0.2, 0.02, O * 0.2, M.black, [-s * 3, 0, 0]);
      }
      for (let i = 0; i < 5; i++) { const a = i / 5 * 6.2832, d = 0.15, x = w / 2; S.quad(ring(a - 0.34, r * 0.16, x * 0.8), ring(a + 0.34, r * 0.16, x * 0.8), ring(a + d, r * 0.7, x * 0.92), ring(a - d, r * 0.7, x * 0.92), M.rim, [-s * 3, 0, 0], hub, front); }
      for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832, b = (i + 1) / 10 * 6.2832; S.tri([s * w / 2 * 0.86, 0, 0], ring(a, r * 0.17, w / 2 * 0.8), ring(b, r * 0.17, w / 2 * 0.8), M.chrome, [-s * 3, 0, 0], hub, front); }
    }
    return { geo: S.geo(), hubs, shape: sh, len: L, exhaust: [[0.34, f.yb(t) + 0.13, t + 0.05], [-0.34, f.yb(t) + 0.13, t + 0.05]], tail: [[tx * 0.78, ty, t + 0.04], [-tx * 0.78, ty, t + 0.04]], head: [[fx - 0.12, lerp(f.ym(h), f.yt(h), 0.6), h], [-(fx - 0.12), lerp(f.ym(h), f.yt(h), 0.6), h]] };
  }

  // 차 여섯 대: 능력치 1~5 (최고속도 · 가속 · 핸들 · 니트로)
  const CARS = ND.CARS;   // 이름 · 능력치 · 색은 drive.js
  const cache = {};
  const model = i => cache[i] || (cache[i] = build(SHAPES[CARS[i].shape]));

  // ---------- 트로피 (결과 화면에서 차 위에 뜸, 높이 1.25m) ----------
  let prizeGeo = null;
  function trophy() {
    if (prizeGeo) return prizeGeo; const S = new Soup(), n = 28, at = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
    // 옆모습 [반지름, 높이]를 아래에서 위로 한 바퀴 돌림. 테두리를 넘어 내려가면 잔 안쪽이 됨
    const turn = (side, m) => { for (let j = 0; j + 1 < side.length; j++) { const [r0, y0] = side[j], [r1, y1] = side[j + 1], l = Math.hypot(r1 - r0, y1 - y0), nr = (y1 - y0) / l, ny = (r0 - r1) / l; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, o = at((a + b) / 2, (r0 + r1) / 2 - nr, (y0 + y1) / 2 - ny); S.quad(at(a, r0, y0), at(b, r0, y0), at(b, r1, y1), at(a, r1, y1), m, o); } } };
    turn([[0.31, 0], [0.31, 0.15], [0.28, 0.18]], M.dark); turn([[0.285, 0.18], [0.285, 0.21]], M.neon);
    turn([[0.25, 0.21], [0.24, 0.24], [0.15, 0.28], [0.075, 0.35], [0.06, 0.42], [0.1, 0.45], [0.11, 0.48], [0.07, 0.52], [0.08, 0.56], [0.19, 0.62], [0.28, 0.72], [0.33, 0.86], [0.355, 1.02], [0.37, 1.17], [0.4, 1.21], [0.4, 1.24], [0.365, 1.25], [0.335, 1.16], [0.3, 0.92], [0.2, 0.74], [0, 0.68]], M.paint);
    // 손잡이 둘: 잔 옆에서 바깥으로 불룩하게
    for (const s of [1, -1]) { const q = 14, e = 8, r = 0.034, C = t => [s * (0.34 - 0.07 * t * t + 0.27 * Math.sin(t * Math.PI)), 0.91 + 0.2 * Math.cos(t * Math.PI), 0], ring = (t, k) => { const c = C(t), d = C(t + 0.01), tx = d[0] - c[0], ty = d[1] - c[1], l = Math.hypot(tx, ty), a = k / e * 6.2832; return [c[0] - ty / l * Math.cos(a) * r, c[1] + tx / l * Math.cos(a) * r, Math.sin(a) * r]; }; for (let i = 0; i < q; i++) for (let k = 0; k < e; k++) S.quad(ring(i / q, k), ring((i + 1) / q, k), ring((i + 1) / q, k + 1), ring(i / q, k + 1), M.paint, C((i + 0.5) / q)); }
    // 앞뒤에 빛나는 별
    for (const s of [1, -1]) { const z = s * 0.372, p = k => { const a = k * Math.PI / 5, r = k % 2 ? 0.062 : 0.15; return [Math.sin(a) * r, 0.93 + Math.cos(a) * r, z]; }; for (let k = 0; k < 10; k++) S.tri([0, 0.93, z + s * 0.014], p(k), p(k + 1), [1, 0.97, 0.85, 0, 0, 1.25], [0, 0.93, 0]); }
    return prizeGeo = S.geo(0.72);
  }

  // ---------- 칠 ----------
  //  uRoad 길 방향 셋 · uAt (s, d, 높이, 벽까지) · uK 굽이. 옆의 간판과 머리 위 가로등이 차체에 흘러가며 비침
  //  lite 약한 그래픽: 비치는 하늘을 간단히 · mirror 젖은 길에 비친 차 (흐릿하니 옆 간판까지는 안 비춰 봄. lite일 때만)
  const defines = (lite, mirror) => (lite ? (mirror ? { LITE: 1, MIRROR: 1 } : { LITE: 1 }) : {});
  function material(lite, mirror) {
    return new THREE.ShaderMaterial({
      defines: defines(lite, mirror),
      uniforms: {
        uTime: U.uTime, uSkyZ: U.uSkyZ, uSkyM: U.uSkyM, uSkyH: U.uSkyH, uSunC: U.uSunC, uSunD: U.uSunD, uFog: U.uFog, uStrip: U.uStrip, uLen: U.uLen, uStripH: U.uStripH, uLampC: U.uLampC, uLampGap: U.uLampGap, uAmb: U.uAmb,
        uPaint: u(V3(1, 0, 0)), uNeon: u(V3(0, 1, 1)), uRT: u(V3(0, 0, -1)), uRR: u(V3(1, 0, 0)), uRU: u(V3(0, 1, 0)), uAt: u(new THREE.Vector4(0, 0, 0, 16)), uK: u(0), uWheel: u(new THREE.Vector4()), uBrake: u(0), uHeat: u(0), uAlpha: u(1), uPrize: u(0), uGhost: u(0),
      },
      vertexShader: `attribute vec4 aC, aM; attribute vec3 aHub; uniform vec4 uWheel; varying vec3 vN, vP, vL; varying vec4 vC, vG; varying vec2 vM;${SKY}
void main() {
  vec3 p = position, n = normal;
  if (aM.z > 0.5) {
    float c = cos(uWheel.x), s = sin(uWheel.x); p.yz = vec2(c * p.y - s * p.z, s * p.y + c * p.z); n.yz = vec2(c * n.y - s * n.z, s * n.y + c * n.z);
    float a = uWheel.y * aM.w; c = cos(a); s = sin(a); p.xz = vec2(c * p.x - s * p.z, s * p.x + c * p.z); n.xz = vec2(c * n.x - s * n.z, s * n.x + c * n.z); p += aHub;
  }
  vL = p; vec4 w = modelMatrix * vec4(p, 1.0); vP = w.xyz; vN = mat3(modelMatrix) * n; vC = aC; vM = aM.xy; vec3 e = w.xyz - cameraPosition; float l = length(e); vG = vec4(fogCol(e / l), fogAmt(l)); gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: `uniform vec3 uPaint, uNeon, uRT, uRR, uRU, uLampC, uAmb; uniform vec4 uAt; uniform float uK, uBrake, uHeat, uAlpha, uTime, uLampGap, uPrize, uGhost; varying vec3 vN, vP, vL; varying vec4 vC, vG; varying vec2 vM;${SKY}${WALLS}
void main() {
  vec3 N = normalize(vN), E = normalize(vP - cameraPosition); if (dot(N, E) > 0.0) N = -N;
  vec3 R = reflect(E, N), r = vec3(dot(R, uRT), dot(R, uRR), dot(R, uRU)); float nu = dot(N, uRU), f = 1.0 + dot(N, E); f *= f * f * f;
  vec3 base = vC.a > 1.5 ? uNeon : mix(vC.rgb, uPaint, vC.a);
  // 비치는 것: 하늘 · 길 옆 간판 · 머리 위 가로등 · 길바닥
  vec3 e = r.z > 0.0 ? skyCol(R) * 1.15 : mix(uSkyH * 0.5, vec3(0.03, 0.03, 0.05), min(-r.z * 3.0, 1.0));
#ifdef MIRROR
  vec4 w = vec4(0.0);
#else
  float hy = max(vL.y, 0.2); vec4 w = walls(uAt.x - vL.z, uAt.y + vL.x, hy, normalize(vec3(r.xy, max(r.z, -0.05))), uK, uAt.w, 0.5); e = mix(e, w.rgb * 1.7, w.a * smoothstep(-0.25, 0.05, r.z));
  if (r.z > 0.05) { float t = (8.4 - hy) / r.z, x = uAt.x - vL.z + r.x * t, z = uAt.y + vL.x + r.y * t, q = (fract(x / uLampGap) - 0.5) * uLampGap; e += uLampC * 3.2 * exp(-q * q * 0.35 - z * z * 0.012); }
#endif
  float met = vC.a > 0.5 && vC.a < 1.5 ? 1.0 : 0.0, fre = mix(0.07, 1.0, f);
#ifdef LITE
  vec3 up = mix(uSkyH, mix(uSkyM, uSkyZ, max(N.y, 0.0)), min(max(N.y, 0.0) * 3.0, 1.0));
#else
  vec3 up = skyCol(vec3(N.x, max(N.y, 0.0), N.z));
#endif
  vec3 lit = uAmb * (0.55 + 0.45 * nu) + up * (0.35 + 0.3 * nu) + uSunC * max(dot(N, uSunD), 0.0) * 1.2 + w.rgb * w.a * 0.12;
  if (uPrize > 0.5) { const vec3 G = vec3(0.35, 0.45, 0.2); lit = vec3(dot(lit, G) * 1.25 + 0.2); e = mix(e, vec3(dot(e, G)), 0.85); }   // 트로피: 하늘빛에 물들지 않고 어디서나 금 · 은 · 동 색으로
  vec3 c = base * lit + e * vM.x * (fre + met * base * 0.55);
  c += uNeon * 0.5 * (1.0 - smoothstep(0.1, 0.42, vL.y)) * max(-N.y + 0.35, 0.0) * step(vM.y, 0.01);   // 차 밑 네온이 아래쪽에 번짐
  if (vM.y > 1.9) c = vC.rgb * (0.75 + uBrake * 1.5) + vec3(0.25, 0.1, 0.1) * uBrake; else if (vM.y > 0.01) c = mix(vC.rgb, uNeon, step(1.5, vC.a)) * vM.y;
  c = mix(c, vG.rgb, vG.a * (vM.y > 0.01 ? 0.5 : 0.9));
  gl_FragColor = vec4(c, uAlpha);
  if (uGhost > 0.0) {   // 유령 차: 속이 비치고 가장자리가 빛나는 껍데기 (아래로 흐르는 가는 줄)
    float rim = 1.0 - abs(dot(N, E)), line = 0.88 + 0.12 * sin(vL.y * 38.0 + uTime * 6.0); vec3 g = mix(uNeon, vec3(0.75, 0.95, 1.0), 0.45);
    c = g * (0.42 + 1.4 * rim * rim) * line; if (vM.y > 0.01) c = mix(c, gl_FragColor.rgb, 0.6); gl_FragColor = vec4(mix(c, vG.rgb, vG.a * 0.6), uGhost * (0.42 + 0.5 * rim + 0.2 * step(0.01, vM.y)));
  }
}` });
  }

  ND.cars = { model, material, defines, build, trophy, SHAPES, M };
})();
