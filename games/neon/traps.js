/* ============================================================
 * 네온 드리프트 — 길 위의 것들 (그림만. 언제 뜨겁고 무엇에 닿았는지는 drive.js의 TRAP · heat · WISP)
 *
 *  fire 불기둥(불꽃 협곡) · star 별똥별(별빛 궤도)   빛기둥이 서고 바닥의 동그라미가 조여들면 곧 솟거나 떨어짐
 *  wisp 도깨비불(달빛 한옥마을)                       지나가면 니트로가 참
 *
 *  ND.traps.build(kit)   scene.js가 코스를 세울 때 한 번. 그다음은 셰이더가 경기 시계(U.uClock)만 보고 스스로 움직임
 *                        (도깨비불만 화면마다 누가 먹었는지가 달라서, 먹은 지 몇 초인지를 그리기 바로 전에 넘김)
 * ============================================================ */
(() => {
  'use strict';
  const ND = window.ND = window.ND || {}, THREE = window.THREE, GX = ND.gfx, { U, V3, u, rng } = GX, { TRAP, WISP } = ND.drive;
  const W = TRAP.WARN.toFixed(2), H = TRAP.HOT.toFixed(2);
  const HEAT = `uniform float uClock;
float heat(vec2 t) { return mod(uClock + t.x, t.y) - ${W}; }   // 솟은 지 몇 초 (-면 알리는 중)
float warnOf(float h) { return h < 0.0 ? 1.0 + h / ${W} : 0.0; }
float hotOf(float h) { return smoothstep(0.0, 0.10, h) * (1.0 - smoothstep(${H} - 0.10, ${H} + 0.30, h)); }`;
  const HUES = 'vec3 outer(float k) { return k > 0.5 ? vec3(0.30, 0.70, 1.0) : vec3(1.0, 0.30, 0.04); } vec3 inner(float k) { return k > 0.5 ? vec3(1.0, 0.92, 0.66) : vec3(1.0, 0.84, 0.40); }';
  const mesh = (g, m) => new THREE.Mesh(g, new THREE.ShaderMaterial(m)), LIGHT = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }, INK = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };   // INK: 빛은 더하고 어두운 데는 가림
  const MIRROR = { depthFunc: THREE.GreaterDepth, transparent: false };   // 젖은 길에 거꾸로 비친 것: 길바닥 뒤에 있는 자리에만 그려짐 (scene.js의 비친 차와 같은 수). transparent를 끄면 차보다 먼저 그려져서 차에 안 묻음

  // ---------- 바닥의 동그라미: 가장자리가 위험한 자리. 바깥 고리가 조여들어 가운데에 닿으면 솟음 ----------
  function marks(list) {
    const P = [], Q = [], K = [], I = []; list.forEach((z, i) => { const R = z.r * 1.9, o = P.length / 3; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(...z.at(x * R, 0.05, y * R)); Q.push(x, y); K.push(z.o, z.T, z.k === 'star' ? 1 : 0, (i * 0.37) % 1); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); });
    const g = new THREE.BufferGeometry(), at = (k, v, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); at('position', P, 3); at('aQ', Q, 2); at('aK', K, 4); g.setIndex(I);
    return mesh(g, { ...INK, transparent: false, uniforms: { uClock: U.uClock, uNoise: U.uNoise, uFog: U.uFog }, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      vertexShader: `attribute vec2 aQ; attribute vec4 aK; uniform float uFog; varying vec2 vQ; varying vec4 vK; ${HEAT}
void main() { float d = length(position - cameraPosition) * uFog; vQ = aQ; vK = vec4(heat(aK.xy), aK.zw, exp(-d * d)); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D uNoise; varying vec2 vQ; varying vec4 vK; ${HEAT} ${HUES}
float band(float x, float w) { return 1.0 - smoothstep(0.0, w, abs(x)); }
void main() {
  float r = length(vQ) * 1.9, h = vK.x, w = warnOf(h), on = hotOf(h), star = vK.y, n = texture2D(uNoise, vQ * 0.22 + vK.z).g, m = texture2D(uNoise, vQ * 0.35 - vK.z).g, in1 = 1.0 - smoothstep(0.88, 1.0, r);
  float crack = in1 * (1.0 - star) * max(band(n - 0.5, 0.035), band(m - 0.5, 0.030)), rim = band(r - 1.0, 0.085), ring = band(r - mix(1.85, 0.05, w), 0.11) * smoothstep(0.0, 0.15, w), hole = in1 * mix(0.80, 0.30, star); vec3 A = outer(star), B = inner(star);
  vec3 c = A * (rim * (0.55 + 1.5 * w) + ring * 1.7 + crack * (0.55 + 1.8 * w)) + mix(A, B, 0.35) * in1 * w * w * 0.85 + (B * (1.0 - smoothstep(0.1, 1.05, r)) * 1.5 + A * exp(-r * r * 1.0) * 1.4) * on;
  c += B * star * band(r - h * 3.2, 0.26) * (1.0 - smoothstep(0.15, 0.6, h)) * step(0.0, h) * 1.4;   // 별똥별이 떨어진 물결
  float k = vK.w * (1.0 - smoothstep(1.5, 1.9, r)); gl_FragColor = vec4(c * k, hole * vK.w); }` });
  }

  // ---------- 솟는 불 · 번진 빛 · 알리는 빛기둥 · 떨어지는 별똥별 (part 0 · 1 · 2 · 3) ----------
  // 빛기둥: 바닥의 동그라미는 멀리서는 실처럼 납작해 안 보이므로, 80m 앞에서도 보이게 세움
  function pillars(list, flip) {
    const r = rng(61), A = [], B = [], T = [], add = (z, w, h, part) => { A.push(...z.at(0, 0.02, 0), r() * 7); B.push(w, h, part, z.k === 'star' ? 1 : 0); T.push(z.o, z.T, 0, 0); }; for (const z of list) { if (z.k === 'star') { if (!flip) add(z, 1.05, 38, 2); add(z, 0.95, 13, 3); } else { if (!flip) add(z, 1.15, 20, 2); add(z, 2.5, 10.5, 0); add(z, 1.6, 7.2, 0); } if (!flip) add(z, z.k === 'star' ? 5.5 : 7.5, 0, 1); }
    return mesh(GX.quads(A.length / 4, { aA: A, aB: B, aT: T }), { ...LIGHT, ...(flip ? MIRROR : {}), uniforms: { uClock: U.uClock, uTime: U.uTime, uNoise: U.uNoise, uFog: U.uFog, uFlip: u(flip ? -1 : 1) },
      vertexShader: `attribute vec4 aA, aB; attribute vec2 aT; uniform float uFog, uFlip; varying vec4 vQ; varying vec2 vC; ${HEAT}
void main() {
  float h = heat(aT), w = warnOf(h), y = position.y * 0.5 + 0.5, a = 0.0, d = length(cameraPosition - aA.xyz) * uFog; vec3 p = aA.xyz, e = cameraPosition - p; vec2 s = normalize(vec2(e.z, -e.x) + 1e-4); vec4 v;
  if (aB.z < 0.5) { float k = h < 0.0 ? (0.05 + 0.15 * w * w) * smoothstep(0.0, 0.2, w) : (0.20 + 0.80 * smoothstep(0.0, 0.13, h)) * (1.0 - smoothstep(${H} - 0.08, ${H} + 0.34, h)), x = aB.x * (0.35 + 0.65 * smoothstep(0.12, 0.6, k)); a = smoothstep(0.004, 0.06, k); p += vec3(s.x, 0.0, s.y) * position.x * x; p.y += y * aB.y * k * uFlip; v = viewMatrix * vec4(p, 1.0); }
  else if (aB.z < 1.5) { a = hotOf(h) + smoothstep(0.0, 0.25, w) * (0.20 + 0.25 * w); p.y += aB.x * 0.28 * uFlip; v = viewMatrix * vec4(p, 1.0); v.xy += position.xy * aB.x * (0.55 + 0.45 * min(a, 1.0)); v.xyz *= 1.0 - min(0.55, 40.0 / max(-v.z, 1.0)); }   // 앞으로 당겨서 길바닥에 반듯하게 잘리지 않게 (보이는 자리와 크기는 그대로)
  else if (aB.z < 2.5) { a = smoothstep(0.0, 0.18, w) * (0.65 + 0.35 * w); p += vec3(s.x, 0.0, s.y) * position.x * aB.x * (1.6 - w); p.y += y * aB.y * uFlip; v = viewMatrix * vec4(p, 1.0); }
  else { float f = clamp(1.0 + h / 0.62, 0.0, 1.0), q = aA.w; a = h > -0.62 && h < 0.0 ? 1.0 : 0.0; vec3 o = vec3(cos(q) * 20.0, 58.0 * uFlip, sin(q) * 20.0), t = p + vec3(0.0, 0.9 * uFlip, 0.0) + o * (1.0 - f); vec4 m = viewMatrix * vec4(t, 1.0), z = viewMatrix * vec4(t + normalize(o) * aB.y, 1.0); vec2 l = m.xy / max(-m.z, 0.1) - z.xy / max(-z.z, 0.1); float n = length(l); l = n > 1e-5 ? l / n : vec2(0.0, 1.0); v = position.y > 0.0 ? m : z; v.xy += (vec2(l.y, -l.x) * position.x + l * position.y) * aB.x; }
  vQ = vec4(position.xy, aA.w, aB.z); vC = vec2(a * exp(-d * d) * (uFlip < 0.0 ? 0.42 : 1.0), aB.w); gl_Position = a > 0.003 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
}`,
      fragmentShader: `uniform float uTime; uniform sampler2D uNoise; varying vec4 vQ; varying vec2 vC; ${HUES}
void main() {
  vec3 A = outer(vC.y), B = inner(vC.y), c = vec3(0.0); float x = vQ.x, y = vQ.y * 0.5 + 0.5, t = uTime, q = vQ.z;
  float n = texture2D(uNoise, vec2(x * 0.060 + q, y * 0.24 - t * 0.62)).b - 0.5, m = texture2D(uNoise, vec2(x * 0.13 - q, y * 0.40 - t * 1.02)).a - 0.5;
  if (vQ.w < 0.5) { float g = abs(x + (n * 1.25 + m * 0.75) * (0.12 + 0.88 * y)), wd = mix(0.34, 0.74, smoothstep(0.0, 0.5, y)) * (1.0 - 0.72 * smoothstep(0.55, 1.0, y)), a = (1.0 - smoothstep(wd * 0.22, wd, g)) * (1.0 - smoothstep(0.60, 1.0, y + m * 0.7)) * smoothstep(0.0, 0.02, y); c = mix(A, B, a * a * (1.0 - y * 0.6)) * a * 1.5 + vec3(1.0, 0.94, 0.78) * a * a * a * (1.0 - y) * 0.7; }
  else if (vQ.w < 1.5) { float r = max(1.0 - dot(vQ.xy, vQ.xy), 0.0); c = mix(A, B, 0.2) * r * r * r * 0.55; }
  else if (vQ.w < 2.5) { float r = 1.0 - x * x, k = pow(r, 9.0); c = mix(mix(A, B, 0.45), vec3(1.0), 0.45 * k) * (r * r * 0.5 + k * 0.95) * (1.0 - y) * (1.0 - y); }
  else { float r = max(1.0 - abs(x) / mix(0.12, 0.85, y * y), 0.0), e = max(1.0 - length(vec2(x * 1.15, (y - 0.90) * 11.0)), 0.0); c = mix(A, vec3(1.0, 0.86, 0.52), y) * r * r * y * y * y * (1.0 - smoothstep(0.84, 0.97, y)) * 1.5 + mix(vec3(1.0, 0.80, 0.40), vec3(1.0, 0.98, 0.92), e) * e * e * 2.4; }
  gl_FragColor = vec4(c * vC.x, 1.0);
}` });
  }

  // ---------- 튀는 불똥 · 별 부스러기 ----------
  function sparks(list) {
    const r = rng(63), A = [], B = [], C = [], T = []; for (const z of list) { const star = z.k === 'star', f = z.at(0, 0, 0), up = z.at(0, 1, 0).map((v, i) => v - f[i]); for (let i = 0; i < (star ? 16 : 14); i++) { const a = r() * 6.28, sp = star ? 5 + r() * 8 : 1.5 + r() * 4, vy = star ? 4 + r() * 8 : 9 + r() * 13; A.push(f[0] + Math.cos(a) * 0.5, f[1] + 0.2, f[2] + Math.sin(a) * 0.5, star ? r() * 0.05 : r() * r() * 0.7); B.push(Math.cos(a) * sp + up[0] * 0, vy, Math.sin(a) * sp, star ? 0.55 + r() * 0.35 : 0.8 + r() * 0.6); C.push(...(star ? [[1, 0.88, 0.45], [0.45, 0.85, 1], [1, 0.55, 0.85]][i % 3] : [1, 0.42 + r() * 0.3, 0.10]), 0.09 + r() * 0.10); T.push(z.o, z.T, 0, 0); } }
    return mesh(GX.quads(A.length / 4, { aA: A, aB: B, aC: C, aT: T }), { ...LIGHT, uniforms: { uClock: U.uClock },
      vertexShader: `attribute vec4 aA, aB, aC; attribute vec2 aT; varying vec4 vC; varying vec2 vQ; ${HEAT}
void main() { float t = heat(aT) - aA.w, k = t / aB.w; vec3 v = aB.xyz - vec3(0.0, 19.0 * t, 0.0), p = aA.xyz + aB.xyz * t - vec3(0.0, 9.5 * t * t, 0.0); vec4 a = viewMatrix * vec4(p, 1.0), b = viewMatrix * vec4(p - v * 0.05, 1.0); vec2 s = a.xy / max(-a.z, 0.1) - b.xy / max(-b.z, 0.1), q = position.xy; float n = length(s); s = n > 1e-5 ? s / n : vec2(0.0, 1.0); vec4 c = q.y > 0.0 ? a : b; c.xy += (vec2(s.y, -s.x) * q.x + s * q.y) * aC.w; vQ = q; vC = vec4(aC.rgb, 1.0 - k * k); gl_Position = t > 0.0 && k < 1.0 && p.y > aA.y - 0.4 ? projectionMatrix * c : vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: 'varying vec4 vC; varying vec2 vQ; void main() { float r = max(1.0 - length(vQ), 0.0); gl_FragColor = vec4(mix(vC.rgb, vec3(1.0), r * r * 0.5) * r * vC.a * 1.7, 1.0); }' });
  }

  // ---------- 떨어져 박힌 별 (다섯 모, 이쪽을 보고 갸웃거림) ----------
  function stars(list) {
    const P = [], N = [], C = [], T = [], pt = i => { const a = Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? 0.50 : 1; return [Math.cos(a) * q, Math.sin(a) * q, 0]; };
    list.forEach((z, k) => { const c = z.at(0, 0, 0); for (let i = 0; i < 10; i++) for (const s of [1, -1]) { const a = pt(i), b = pt((i + 1) % 10), o = [0, 0, 0.40 * s], tri = s > 0 ? [o, a, b] : [o, b, a], e = [0, 1, 2].map(q => tri[1][q] - tri[0][q]), f = [0, 1, 2].map(q => tri[2][q] - tri[0][q]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n); for (const v of tri) { P.push(...v); N.push(n[0] / l, n[1] / l, n[2] / l); C.push(...c, k * 1.7); T.push(z.o, z.T); } } });
    const g = new THREE.BufferGeometry(), at = (k, v, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); at('position', P, 3); at('aN', N, 3); at('aC', C, 4); at('aT', T, 2);
    return mesh(g, { side: THREE.DoubleSide, uniforms: { uClock: U.uClock },
      vertexShader: `attribute vec3 aN; attribute vec4 aC; attribute vec2 aT; varying vec3 vN; varying float vH; ${HEAT}
void main() { float h = heat(aT), k = smoothstep(-0.03, 0.05, h) * (1.0 - smoothstep(${H} - 0.05, ${H} + 0.28, h)), a = sin(uClock * 2.1 + aC.w) * 0.55, C = cos(a), S = sin(a), sq = 1.0 - 0.35 * exp(-max(h, 0.0) * 9.0) * cos(h * 26.0); vec3 q = position * vec3(1.75 / sq, 1.75 * sq, 1.75 / sq) * k; vec2 e = normalize(cameraPosition.xz - aC.xz + 1e-4); q = vec3(q.x * C + q.z * S, q.y + 1.45 * k * sq, q.z * C - q.x * S); vN = vec3(aN.x * C + aN.z * S, aN.y, aN.z * C - aN.x * S); q.xz = vec2(e.y, -e.x) * q.x + e * q.z; vH = position.y; gl_Position = k > 0.01 ? projectionMatrix * viewMatrix * vec4(aC.xyz + q, 1.0) : vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: 'varying vec3 vN; varying float vH; void main() { float l = 0.5 + 0.5 * dot(normalize(vN), normalize(vec3(0.45, 0.75, 0.5))); gl_FragColor = vec4(mix(vec3(1.0, 0.58, 0.16), vec3(1.0, 0.96, 0.62), smoothstep(0.15, 0.85, l)) + vec3(0.10, 0.12, 0.10) * vH, 1.0); }' });
  }

  // ---------- 도깨비불: 동그란 얼굴에 눈 둘, 꼭대기는 일렁이는 불꽃 ----------
  const GHOST = [[0.30, 0.80, 1], [0.35, 1, 0.72], [0.78, 0.60, 1]];
  function wisps(list, gone, flip) {
    const A = [], C = []; for (const w of list) { A.push(...w.at0, w.i * 1.31); C.push(...GHOST[Math.floor(w.i / 5) % 3], w.i); }
    return mesh(GX.quads(list.length, { aA: A, aC: C }), { ...INK, ...(flip ? MIRROR : {}), uniforms: { uTime: U.uTime, uFog: U.uFog, uGone: gone, uFlip: u(flip ? -1 : 1) },
      vertexShader: `attribute vec4 aA, aC; uniform float uTime, uFog, uFlip, uGone[${WISP.MAX}]; varying vec4 vC; varying vec3 vQ;
void main() { float g = uGone[int(aC.w + 0.5)], k = g < 0.28 ? 1.0 + g * 3.2 : smoothstep(${(WISP.BACK - 0.4).toFixed(2)}, ${WISP.BACK.toFixed(2)}, g), a = g < 0.28 ? 1.0 - g / 0.28 : k, d = length(cameraPosition - aA.xyz) * uFog; vec4 v = viewMatrix * vec4(aA.xyz + vec3(0.0, (1.25 + 0.16 * sin(uTime * 2.4 + aA.w)) * uFlip, 0.0), 1.0); v.xy += position.xy * vec2(1.75, 1.75 * uFlip) * k; vQ = vec3(position.xy, aA.w); vC = vec4(aC.rgb, a * exp(-d * d) * (uFlip < 0.0 ? 0.35 : 1.0)); gl_Position = a > 0.01 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: `uniform float uTime; varying vec4 vC; varying vec3 vQ;
void main() { vec2 q = vQ.xy * 1.7; q.y += 0.32; float up = max(q.y, 0.0), x = q.x + sin(uTime * 7.0 + vQ.z + q.y * 3.4) * 0.16 * up * up, wd = q.y < 0.0 ? sqrt(max(0.34 - q.y * q.y, 0.0)) : 0.583 * pow(max(1.0 - up / 1.35, 0.0), 0.85), b = 1.0 - smoothstep(wd - 0.09, wd + 0.01, abs(x)), r2 = dot(q, q), glow = exp(-dot(vQ.xy, vQ.xy) * 3.6) * (1.0 - smoothstep(0.7, 1.0, length(vQ.xy)));
  vec3 c = mix(vC.rgb * 0.85, vec3(0.92, 1.0, 1.0), (1.0 - smoothstep(0.02, 0.42, r2)) * 0.75); vec2 e = vec2(abs(q.x) - 0.20, q.y - 0.02); float eye = 1.0 - smoothstep(0.075, 0.105, length(e * vec2(1.0, 0.72))), hi = 1.0 - smoothstep(0.02, 0.045, length(vec2(abs(q.x) - 0.17, q.y - 0.065))), pink = 1.0 - smoothstep(0.03, 0.10, length(vec2(abs(q.x) - 0.36, q.y + 0.13)));
  c = mix(mix(c, vec3(1.0, 0.62, 0.78), pink * 0.7), vec3(0.03, 0.05, 0.16), eye); c = mix(c, vec3(1.0), hi); gl_FragColor = vec4(c * b + vC.rgb * glow * 0.65 * (1.0 - b), b * 0.94) * vC.a; }` });
  }

  function build(kit) {
    const { tr } = kit, spot = z => { const f = kit.spot(z.s); return { ...z, at: (x, y, e) => kit.on(f, z.d + x, y, e) }; }, list = tr.traps.map(spot), falling = list.filter(z => z.k === 'star');
    if (list.length) { kit.actor(marks(list), -6); kit.actor(pillars(list, true), -5); kit.actor(pillars(list, false), 12); kit.actor(sparks(list), 13); if (falling.length) kit.actor(stars(falling), 0); }
    if (tr.wisps.length) { const all = tr.wisps.map(w => ({ ...w, at0: kit.on(kit.spot(w.s), w.d, 0.02) })), gone = u(new Float32Array(WISP.MAX).fill(99)); kit.actor(wisps(all, gone, true), -5); kit.actor(wisps(all, gone, false), 11); kit.view((st, view) => { const who = view.car === 1 ? 1 : 0, now = U.uClock.value + (tr.t0 || 0); for (const w of tr.wisps) gone.value[w.i] = now - w.at[who]; }); }
  }
  ND.traps = { build, GHOST };
})();
