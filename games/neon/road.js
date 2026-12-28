/* ============================================================
 * 네온 드리프트 — 길 그림 (비 온 아스팔트 · 차선 · 네온 가장자리 · 비친 간판 · 전조등 불빛)
 *
 *  길 한 겹만 그리고, 비치는 것은 모두 셰이더에서 셈함 (gfx.js의 띠 그림). 그래서 TV에서도 가벼움
 *  코스마다 길 옆 모양은 side(칸) → { D 빛이 비치는 벽까지, E 평평한 바닥 끝, X 그 바깥 끝, Y 바깥 끝의 높이 }
 *  ND.road.material(색들)  LITE를 켜면 비침 셈을 줄임 (약한 그래픽)
 *  ND.road.build(길, 칠, side)  → 구역마다 메시 하나
 * ============================================================ */
(() => {
  'use strict';
  const ND = window.ND = window.ND || {}, THREE = window.THREE, { U, SKY, WALLS, V3, u } = ND.gfx;

  // uCar[k] (s, d, 고개 돌린 각도, 켜짐): 그 화면 차의 전조등. uGate[k] (s, 반너비, 높이, 켜짐): 앞에 있는 네온 문
  const shared = { uCar: u([new THREE.Vector4(), new THREE.Vector4()]), uGate: u([new THREE.Vector4(), new THREE.Vector4()]), uGateC: u([V3(1, 0, 1), V3(0, 1, 1)]) };
  function material(o) {
    const defines = { HALF: o.half.toFixed(2) }; if (o.lite) defines.LITE = 1;
    return new THREE.ShaderMaterial({
      defines, extensions: { derivatives: true },
      uniforms: { uTime: U.uTime, uSkyZ: U.uSkyZ, uSkyM: U.uSkyM, uSkyH: U.uSkyH, uSunC: U.uSunC, uSunD: U.uSunD, uFog: U.uFog, uStrip: U.uStrip, uLen: U.uLen, uStripH: U.uStripH, uNoise: U.uNoise, uLampC: U.uLampC, uLampGap: U.uLampGap,
        uCar: shared.uCar, uGate: shared.uGate, uGateC: shared.uGateC, uBase: u(V3(...o.base)), uSide: u(V3(...o.side)), uOut: u(V3(...(o.out || o.side))), uEdgeL: u(V3(...o.edgeL)), uEdgeR: u(V3(...o.edgeR)), uLine: u(V3(...o.line)), uWet: u(o.wet), uSideWet: u(o.sideWet === undefined ? 0.55 : o.sideWet), uPool: u(o.pool), uSeam: u(o.seam === undefined ? 0.35 : o.seam), uRefl: u(o.refl || 0.085), uRain: u(o.rain || 0) },
      vertexShader: `attribute vec4 aS, aF; attribute vec3 aR; varying vec4 vS, vF, vG; varying vec3 vP, vR;${SKY}
void main() { vS = aS; vP = position; vF = aF; vR = aR; vec3 e = position - cameraPosition; float l = length(e); vG = vec4(fogCol(e / l), fogAmt(l) * 0.94); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uTime, uWet, uSideWet, uPool, uLampGap, uSeam, uRefl, uRain; uniform sampler2D uNoise; uniform vec3 uBase, uSide, uOut, uEdgeL, uEdgeR, uLine, uLampC; uniform vec4 uCar[2], uGate[2]; uniform vec3 uGateC[2]; varying vec4 vS, vF, vG; varying vec3 vP, vR;${SKY}${WALLS}
float line(float x, float w, float a) { return (1.0 - smoothstep(w - a, w + a, abs(x))) * min(1.0, w * 2.2 / a); }
void main() {
  vec3 E = vP - cameraPosition; float dist = length(E); E /= dist;
  float s = vS.x, d = vS.y, ad = abs(d); vec3 F = normalize(vF.xyz), R = normalize(vR), Up = cross(R, F);
  vec4 n = texture2D(uNoise, vec2(s, d) * 0.11), m = texture2D(uNoise, vec2(s * 0.013, d * 0.026)); float ax = fwidth(d) * 0.75 + 0.004, as = fwidth(s) * 0.75 + 0.004;
  float road = 1.0 - smoothstep(HALF + 0.35 - ax * 2.0, HALF + 0.35, ad), wet = mix(uSideWet, uWet * (0.42 + 0.58 * smoothstep(0.42, 0.58, m.g)), road) * (1.0 - vF.w);
  // 바닥
  vec3 c = mix(mix(uSide, uOut, vF.w) * (0.7 + 0.5 * n.r) * (1.0 - uSeam * line(fract(s * 0.5) - 0.5, 0.03, as * 0.5)), uBase * (0.6 + 0.8 * n.r) * (1.0 - 0.45 * wet), road);
  // 차선
  float dash = smoothstep(0.02, 0.06, fract(s / 9.0)) * (1.0 - smoothstep(0.46, 0.5, fract(s / 9.0))), far = smoothstep(0.5, 3.0, as), ln = max(line(d, 0.085, ax) * mix(dash, 0.5, far), line(ad - HALF + 0.55, 0.08, ax));
  ln = max(ln, line(ad - HALF * 0.5, 0.05, ax) * mix(dash, 0.5, far) * 0.45) * (0.45 + 0.55 * n.r); vec3 lines = uLine * ln * 0.5 * road;
  // 비친 빛: 잔물결에 흔들린 눈길이 길 옆 띠 그림에 닿는 자리. 젖은 길답게 위아래로 길게 늘어지도록 두 번 읽음
  float iw = -dot(E, Up); vec3 r = vec3(dot(E, F), dot(E, R), iw); vec2 rough = (n.ba - 0.5) * mix(vec2(0.16, 0.22), vec2(0.035, 0.05), wet); r.y += rough.x * (0.35 + iw); r.z = abs(r.z + rough.y * iw);
  vec4 w = walls(s, d, 0.0, r, vS.z, vS.w, mix(2.6, 0.6, wet));
#ifndef LITE
  { vec4 z = walls(s, d, 0.0, vec3(r.xy, r.z * 1.9 + 0.012), vS.z, vS.w, 2.4); w = vec4(mix(z.rgb, w.rgb, 0.62), mix(z.a, w.a, 0.62)); }
#endif
  vec3 Rw = F * r.x + R * r.y + Up * r.z, e = mix(skyCol(Rw) * 0.85, w.rgb * 1.75, w.a);
  if (uRain > 0.0) { vec2 q = Rw.xz / (Rw.y + 0.30); float a = texture2D(uNoise, q * 0.16 + 0.37).g, b = texture2D(uNoise, q * 0.07 + 0.11).g; e += mix(vec3(0.62, 0.12, 0.72), vec3(0.06, 0.46, 0.80), smoothstep(0.42, 0.58, b)) * smoothstep(0.44, 0.72, a) * (1.0 - w.a) * 0.8; }   // 유리 길에 비친 성운
#ifndef LITE
  for (int k = 0; k < 2; k++) { vec4 g = uGate[k]; if (g.w > 0.0) { float t = (g.x - s) / max(r.x, 0.05); if (t > 0.0 && t < 260.0) { vec2 q = vec2(abs(d + r.y * t), r.z * t) - vec2(0.0, 0.4); float b = max(abs(q.x) - g.y + 1.6, 0.0), h = max(q.y - g.z + 1.6, 0.0), o = abs(max(max(abs(q.x) - g.y, q.y - g.z), length(vec2(b, h)) - 1.6)); e += uGateC[k] * g.w * exp(-o * mix(1.4, 2.6, wet)) * 1.5; } } }
#endif
  if (uPool > 0.0) { float t = 8.2 / max(r.z, 0.02), x = s + r.x * t, z = abs(d + r.y * t) - HALF * 0.55, q = (fract(x / uLampGap) - 0.5) * uLampGap; e += uLampC * exp(-q * q * 0.35 - z * z * 0.22) * 2.6 * (1.0 - smoothstep(60.0, 300.0, t)); }
  float g0 = 1.0 - clamp(iw, 0.0, 1.0), fr = g0 * g0; fr *= fr; c += min(e, vec3(1.9)) * mix(uRefl, 1.0, fr) * wet; c += lines * (1.0 - 0.6 * fr * wet);
  // 가로등 웅덩이 · 네온 난간이 바닥에 번짐 · 전조등
  if (uPool > 0.0) { float q = (fract(s / uLampGap) - 0.5) * uLampGap, z = ad - HALF * 0.55; c += uLampC * uPool * exp(-(q * q + z * z * 1.4) * 0.022) * (0.16 + 0.5 * uBase + ln * 0.35) * (0.7 + 0.6 * n.r) * (1.0 - vF.w); }
  float pu = fract(s / 12.0 - uTime * 0.55); pu = 0.7 + 0.9 * pu * pu * pu * (1.0 - smoothstep(0.85, 1.0, pu)); vec2 l = exp(-abs(vec2(HALF + 0.4 + d, HALF + 0.4 - d)) * 0.62), l5 = l * l; l5 *= l5 * l; vec3 eL = uEdgeL, eR = uEdgeR; if (uRain > 0.0) eL = eR = 0.56 + 0.44 * cos(6.28319 * (s * uRain + vec3(0.0, 0.333, 0.667))); c += (eL * l.x + eR * l.y) * pu * (0.3 + 0.25 * n.r) + (eL * l5.x + eR * l5.y) * pu * 0.5;   // l5 = 난간 바로 밑의 좁은 빛 (다섯제곱)
#ifdef LITE
  { vec4 a = uCar[0];
#else
  for (int k = 0; k < 2; k++) { vec4 a = uCar[k];
#endif
    if (a.w > 0.0) { float x = s - a.x; x -= uLen * floor(x / uLen + 0.5); if (x > 0.0 && x < 90.0) { float z = (d - a.y - x * a.z), g = 1.5 + x * 0.15; vec2 hh = vec2(z - 0.7, z + 0.7) / g; c += vec3(0.8, 0.9, 1.0) * a.w * (exp(-hh.x * hh.x * 1.6) + exp(-hh.y * hh.y * 1.6)) * smoothstep(1.5, 9.0, x) * exp(-x * 0.042) * (0.10 + ln * 0.14 + 0.1 * n.r); } } }
  if (uRain > 0.0) { vec2 v = vec2(s, d) * vec2(3.1, 4.3), i = floor(v), f = (fract(v) - 0.5) / vec2(3.1, 4.3); float h = fract(sin(dot(i, vec2(41.3, 289.1))) * 43758.5453), b = sin(uTime * 2.6 + h * 700.0), z = 0.014 + 0.03 * fract(h * 37.0) + as * 0.25; c += (0.70 + 0.30 * cos(6.28319 * (h * 9.0 + vec3(0.0, 0.333, 0.667)))) * step(0.80, h) * (1.0 - smoothstep(z * 0.3, z, length(f))) * (0.25 + 0.75 * b * b) * (1.0 - smoothstep(0.03, 0.16, as)) * road * 0.8; }   // 유리 길 속의 별가루
  gl_FragColor = vec4(mix(c, vG.rgb, vG.a), 1.0);
}` });
  }

  const CHUNK = 30;   // 구역 하나 = 길 30칸 (약 90m)
  const chunks = tr => Math.ceil(tr.n / CHUNK), chunkAt = (tr, s) => Math.min(chunks(tr) - 1, Math.floor(ND.track.mod(s, tr.len) / tr.ds / CHUNK));
  const COLS = [-1, -0.62, -0.32, 0, 0.32, 0.62, 1];   // 굽이에서 길은 기울지만 길 밖 바닥은 평평하게
  function build(tr, mat, side) {
    const out = [], { n, P, T, R } = tr, H = tr.W + 0.35, W = COLS.length + 6;
    for (let c = 0; c < chunks(tr); c++) {
      const a = c * CHUNK, b = Math.min(n, a + CHUNK), p = [], S = [], f = [], r = [], ix = [];
      for (let i = a; i <= b; i++) {
        const j = i % n, q = side(j), k = tr.look ? tr.look[j] : tr.k[j], curb = 0.14, hz = Math.hypot(R[j * 3], R[j * 3 + 2]), put = (d, up, o) => { const a = Math.max(-H, Math.min(H, d)), e = (d - a) / hz; p.push(P[j * 3] + R[j * 3] * (a + e), P[j * 3 + 1] + R[j * 3 + 1] * a + up, P[j * 3 + 2] + R[j * 3 + 2] * (a + e)); S.push(i * tr.ds, d, k, q.D); f.push(T[j * 3], T[j * 3 + 1], T[j * 3 + 2], o); r.push(R[j * 3], R[j * 3 + 1], R[j * 3 + 2]); };
        put(-q.X, q.Y, 1); put(-q.E, curb, 1); put(-q.E, curb, 0); for (const x of COLS) put(x * H, 0, 0); put(q.E, curb, 0); put(q.E, curb, 1); put(q.X, q.Y, 1);
      }
      for (let i = 0; i < b - a; i++) for (let q = 0; q + 1 < W; q++) { if (q === 1 || q === W - 3) continue; const o = i * W + q; ix.push(o, o + 1, o + W + 1, o, o + W + 1, o + W); }
      const g = new THREE.BufferGeometry(), at = (name, v, k) => g.setAttribute(name, new THREE.Float32BufferAttribute(v, k)); at('position', p, 3); at('aS', S, 4); at('aF', f, 4); at('aR', r, 3); g.setIndex(ix); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.renderOrder = -10; m.matrixAutoUpdate = false; out.push(m);
    }
    return out;
  }
  // 앞쪽 굽이를 조금 내다본 값: 비친 간판이 굽은 길을 따라 휘게
  function lookAhead(tr) { const v = new Float32Array(tr.n); for (let i = 0; i < tr.n; i++) { let a = 0; for (let j = 0; j < 24; j++) a += tr.k[(i + j) % tr.n]; v[i] = a / 24; } tr.look = v; }

  ND.road = { material, build, shared, CHUNK, chunks, chunkAt, lookAhead };
})();
