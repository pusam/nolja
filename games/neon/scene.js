/* ============================================================
 * 네온 드리프트 — 장면 (코스 세우기 · 차 놓기 · 카메라 · 그리기)
 *
 *  경기 규칙은 neon.js. 여기는 받은 차들의 상태를 그림으로만 바꿈
 *  ND.scene.load(코스)            길·풍경을 통째로 새로 세움 (앞 코스 것은 치움)
 *  ND.scene.setCars([{ model, paint, neon }])
 *  ND.scene.place(번호, 상태)      상태: { s, d, h, yaw 차 머리, dir 가는 쪽, roll, pitch, turn·twist·flip 묘기로 팽이처럼·옆으로·뒤로 돈 각도, steer, spin, brake, boost … } (모두 길 기준)
 *  ND.scene.render([{ cam, x, y, w, h, car }])
 *  이 순서로 그림: 길 → 길에 비친 차(거꾸로) → 풍경·차 → 하늘 → 번진 빛
 * ============================================================ */
(() => {
  'use strict';
  const ND = window.ND = window.ND || {}, THREE = window.THREE, GX = ND.gfx, TR = ND.track, { U, V3, u, SKY } = GX;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
  const S = { scene: new THREE.Scene(), root: new THREE.Group(), tr: null, look: null, cars: [], chunks: [], far: 640, renderer: null, info: { calls: 0, tris: 0 }, bloom: false, lite: false, actors: [], tiles: [], views: [], roadMat: null };
  S.scene.matrixWorldAutoUpdate = false; S.scene.add(S.root);

  // ---------- 처음 한 번 ----------
  let ready = false;
  function setup() {
    if (ready) return; ready = true;
    S.blank = GX.texOf(GX.canvas(2, 2), false, 1); U.uArt.value = S.blank; U.uNoise.value = GX.noiseTex(); U.uWin.value = GX.windowTex(); U.uWin2.value = GX.officeTex(); U.uSign.value = GX.signTex(); S.sharp = [U.uNoise, U.uWin, U.uWin2, U.uSign].map(x => [x.value, x.value.anisotropy]); sharpen();
    S.worldMat = GX.worldMat(); S.glowMat = GX.glowMat();
    S.sky = sky(); S.scene.add(S.sky);
    S.add = new GX.Sprites(900, true); S.smoke = new GX.Sprites(260, false); S.add.mesh.renderOrder = 30; S.smoke.mesh.renderOrder = 25; S.scene.add(S.smoke.mesh, S.add.mesh);
    S.shade = new Decals(12, false); S.glowQ = new Decals(26, true); S.shade.mesh.renderOrder = -4; S.glowQ.mesh.renderOrder = -3; S.scene.add(S.shade.mesh, S.glowQ.mesh);
    S.trails = new Trails(8, 26); S.trails.mesh.renderOrder = 20; S.scene.add(S.trails.mesh);
    S.wind = wind(); S.wind.renderOrder = 28; S.scene.add(S.wind);
  }
  const still = m => { m.matrixAutoUpdate = false; m.frustumCulled = false; return m; };

  // ---------- 하늘: 색 번짐 · 별 · 해나 달 · 먼 풍경 띠 ----------
  const PANH = 0.2;
  function sky() {
    S.skyU = { uPan: u(null), uStars: u(0), uDiscA: u(V3(1, 1, 1)), uDiscB: u(V3(1, 1, 1)), uDisc: u(new THREE.Vector4(0, 0, 0, 0)), uFace: u(S.blank), uGlobe: u(new THREE.Vector4(0, -1, 0, 0)), uNebA: u(V3(0, 0, 0)), uNebB: u(V3(0, 0, 0)), uRim: u(V3(0, 0, 0)), uNoise: U.uNoise, uTime: U.uTime, uSkyZ: U.uSkyZ, uSkyM: U.uSkyM, uSkyH: U.uSkyH, uSunC: U.uSunC, uSunD: U.uSunD, uFog: U.uFog };
    return still(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({
      uniforms: S.skyU, side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth,
      vertexShader: `varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: `varying vec3 vD; uniform sampler2D uPan, uFace, uNoise; uniform float uStars, uTime; uniform vec3 uDiscA, uDiscB, uNebA, uNebB, uRim; uniform vec4 uDisc, uGlobe;${SKY}
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
void main() {
  vec3 d = normalize(vD), c = skyCol(d); float az = atan(d.z, d.x) / 6.2831853, az1 = fract(az); if (fwidth(az1) < fwidth(az)) az = az1;   // 한 바퀴 이음매에 줄이 안 보이게
  if (uDisc.w > 0.5) {   // 우주 (uGlobe: 큰 행성이 있는 쪽과 그 반각): 은하수와 성운 · 어디에나 별 · 행성 둘레의 푸른 공기와 해돋이
    float e = acos(clamp(dot(d, uGlobe.xyz), -1.0, 1.0)) - uGlobe.w, a = max(dot(d, uSunD), 0.0); c = mix(uSkyM, c, 0.3); if (e > -0.01) {
      vec2 q = vec2(az * 2.0, d.y * 0.55); float b = dot(d, vec3(0.36, 0.80, -0.48)), n = texture2D(uNoise, q * vec2(1.0, 0.9) + 0.13).g, m = texture2D(uNoise, q * vec2(3.0, 2.3) + n * 0.5).g, o = texture2D(uNoise, q * vec2(4.0, 3.4) - n * 0.4 + 0.6).g, w = exp(-b * b * 6.0), k = smoothstep(0.36, 0.80, n * 0.62 + m * 0.52) * (0.22 + 0.78 * w) * (1.0 - 0.75 * smoothstep(0.50, 0.66, o));
      c += mix(uNebA, uNebB, smoothstep(0.40, 0.60, m)) * k * 1.15 + vec3(1.0, 0.42, 0.80) * k * k * w * smoothstep(0.46, 0.66, m) * 0.26;
      for (int j = 0; j < 2; j++) { vec2 v = vec2(az * 6.2831853 * sqrt(max(1.0 - d.y * d.y, 0.0)), d.y) * (j == 0 ? 105.0 : 40.0) + float(j) * 7.3, i = floor(v); float h = hash(i), t0 = j == 0 ? 0.90 - 0.20 * w : 0.88; if (h > t0) { vec2 f = fract(v) - 0.3 - 0.4 * vec2(hash(i + 7.0), hash(i + 3.0)); float t = 1.0 - smoothstep(0.0, j == 0 ? 0.024 : 0.011, dot(f, f)); c += mix(vec3(0.70, 0.84, 1.0), vec3(1.0, 0.86, 0.72), hash(i + 1.7)) * t * (0.25 + (h - t0) / (1.0 - t0)) * (j == 0 ? 0.55 : 1.0) * (0.7 + 0.3 * sin(uTime * 2.0 + h * 900.0)); } }
    }
    e = max(e, 0.0); c += vec3(1.0, 0.80, 0.52) * (pow(a, 1500.0) * 0.9 + pow(a, 160.0) * 0.30); a *= a; a *= a; float a2 = a * a * a; c += uRim * exp(-e * 16.0) * (0.55 + 0.9 * a) + uRim * uRim * exp(-e * 80.0) * 1.4 + vec3(1.0, 0.46, 0.16) * a2 * (exp(-e * 22.0) * 0.55 + exp(-e * 95.0) * 0.9);
  } else if (uStars > 0.0 && d.y > 0.08) { vec2 q = vec2(az * 150.0, d.y * 46.0) * 2.2, i = floor(q); float k = hash(i); if (k > 0.9) { vec2 f = fract(q) - vec2(0.3 + 0.4 * hash(i + 7.0), 0.3 + 0.4 * hash(i + 3.0)); f.x *= 1.0 - d.y * 0.7; c += vec3(0.8, 0.88, 1.0) * uStars * (1.0 - smoothstep(0.0, 0.010, dot(f, f))) * (k - 0.86) * 8.0 * (0.75 + 0.25 * sin(uTime * 2.0 + k * 90.0)) * smoothstep(0.08, 0.3, d.y); } }
  // 해·달 (uDisc: 크기 cos · 줄무늬 · 번짐)
  if (uDisc.x > 0.0) { float a = dot(d, uSunD), e = max(fwidth(a), 0.00002), m = smoothstep(uDisc.x - e, uDisc.x + e, a); vec3 up = normalize(vec3(0.0, 1.0, 0.0) - uSunD * uSunD.y); float y = dot(d, up) / sqrt(max(1.0 - uDisc.x * uDisc.x, 1e-5)) * 0.5 + 0.5; if (uDisc.y > 0.0) { float b = fract(y * 9.0), cut = clamp((0.82 - y) * 0.95, 0.0, 0.62), w = max(fwidth(y) * 9.0, 0.02); m *= smoothstep(cut - w, cut + w, b); } vec3 k = mix(uDiscB, uDiscA, clamp(y, 0.0, 1.0)); if (uDisc.z > 0.5 && m > 0.0) k *= texture2D(uFace, vec2(dot(d, cross(uSunD, up)) / sqrt(max(1.0 - uDisc.x * uDisc.x, 1e-5)) * 0.5 + 0.5, y)).rgb; c = mix(c, k, m); }
  float h = max(d.y, 0.0) / ${PANH.toFixed(2)}; if (h < 1.0) { vec4 p = texture2D(uPan, vec2(az * 3.0, h)); c = mix(c, p.rgb, p.a); }
  gl_FragColor = vec4(d.y < 0.0 && uDisc.w < 0.5 ? mix(c, uSkyH * 0.3, min(-d.y * 6.0, 1.0)) : c, 1.0);
}` })));
  }

  // ---------- 바닥에 붙는 네모 (그림자 · 차 밑 네온) ----------
  class Decals {
    constructor(max, add) {
      const g = new THREE.BufferGeometry(), at = (name, k) => { const a = new THREE.BufferAttribute(new Float32Array(max * 4 * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; }, ix = [], q = []; this.max = max; this.n = 0;
      for (let i = 0; i < max; i++) { ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); q.push(-1, -1, 1, -1, 1, 1, -1, 1); }
      this.P = at('position', 3); this.C = at('aC', 4); g.setAttribute('aQ', new THREE.Float32BufferAttribute(q, 2)); g.setIndex(ix);
      this.mesh = still(new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
        vertexShader: 'attribute vec4 aC; attribute vec2 aQ; varying vec4 vC; varying vec2 vQ; void main() { vC = aC; vQ = aQ; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
        fragmentShader: add ? `varying vec4 vC; varying vec2 vQ; void main() { float r = max(1.0 - dot(vQ, vQ), 0.0); gl_FragColor = vec4(vC.rgb * r * r * vC.a, 1.0); }` : `varying vec4 vC; varying vec2 vQ; void main() { vec2 q = max(abs(vQ) - 0.3, 0.0) / 0.7; float r = max(1.0 - length(q), 0.0); r *= r * (3.0 - 2.0 * r); gl_FragColor = vec4(vC.rgb, r * vC.a); }` })));
    }
    begin() { this.n = 0; }
    // 차 가운데에서 x 오른쪽 · z 앞에, 길이 반 · 너비 반. 차체가 기울어도 길바닥에 붙어 있고, 길이 패인 데서는 끝이 길 밑으로 들어가지 않게 들어 올림
    put(car, x0, z0, hl, hw, c, a) { if (this.n >= this.max) return; const i = this.n++ * 4, P = this.P.array, C = this.C.array, { G, FG, XG } = car, U = car.fr.u; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], k) => { const X = x0 + x * hw, Z = z0 + y * hl, up = 0.03 + Math.max(0, 0.5 * car.dip * Z * Z); for (let q = 0; q < 3; q++) P[(i + k) * 3 + q] = G[q] + XG[q] * X + FG[q] * Z + U[q] * up; const j = (i + k) * 4; C[j] = c[0]; C[j + 1] = c[1]; C[j + 2] = c[2]; C[j + 3] = a; }); }
    end() { const g = this.mesh.geometry; g.setDrawRange(0, this.n * 6); this.mesh.visible = this.n > 0; this.P.needsUpdate = this.C.needsUpdate = true; }
  }
  // ---------- 미등이 남기는 빛줄기: 줄마다 지나온 자리 몇 개 ----------
  class Trails {
    constructor(max, seg) {
      this.max = max; this.seg = seg; this.list = Array.from({ length: max }, () => ({ pts: [], on: 0, col: [1, 0, 0] })); const g = new THREE.BufferGeometry(), n = max * seg * 2, ix = [];
      const at = (name, k) => { const a = new THREE.BufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; }; this.P = at('position', 3); this.C = at('aC', 4); g.setAttribute('aE', new THREE.BufferAttribute(new Float32Array(n).map((_, i) => i % 2 ? 1 : -1), 1));   // aE: 줄의 왼쪽 -1 · 오른쪽 1 (가장자리로 갈수록 옅게)
      for (let m = 0; m < max; m++) for (let i = 0; i + 1 < seg; i++) { const o = (m * seg + i) * 2; ix.push(o, o + 1, o + 3, o, o + 3, o + 2); } g.setIndex(ix);
      this.mesh = still(new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'attribute vec4 aC; attribute float aE; varying vec4 vC; varying float vE; void main() { vec4 q = viewMatrix * vec4(position, 1.0); vC = aC; vC.a *= smoothstep(1.5, 6.0, -q.z); vE = aE; gl_Position = projectionMatrix * q; }', fragmentShader: 'varying vec4 vC; varying float vE; void main() { float s = 1.0 - vE * vE; gl_FragColor = vec4(vC.rgb * vC.a * s * s * 1.5, 1.0); }' })));
    }
    clear() { for (const t of this.list) { t.pts.length = 0; t.on = 0; } }
    // k번째 줄의 끝을 p로. wide: 줄의 반너비 방향·크기, on 0~1 밝기
    add(k, p, wide, on, col) { const t = this.list[k]; if (!t) return; const a = t.pts[0]; t.col = col; if (!a || Math.hypot(a.p[0] - p[0], a.p[1] - p[1], a.p[2] - p[2]) > 1.4) { t.pts.unshift({ p: p.slice(), w: wide.slice(), a: on }); if (t.pts.length > this.seg) t.pts.pop(); } else { a.p = p.slice(); a.w = wide.slice(); a.a = on; } }
    end() { const P = this.P.array, C = this.C.array; let any = false; this.list.forEach((t, m) => { const n = t.pts.length; for (let i = 0; i < this.seg; i++) { const q = t.pts[Math.min(i, n - 1)], o = (m * this.seg + i) * 2, al = q && i < n ? q.a * Math.pow(1 - i / this.seg, 1.5) : 0; if (al > 0.01) any = true; for (const e of [0, 1]) { const j = (o + e) * 3, c = (o + e) * 4, sg = e ? 1 : -1; for (let x = 0; x < 3; x++) P[j + x] = q ? q.p[x] + q.w[x] * sg * (1 - i / this.seg * 0.5) : 0; C[c] = t.col[0]; C[c + 1] = t.col[1]; C[c + 2] = t.col[2]; C[c + 3] = al; } } }); this.mesh.visible = any; this.P.needsUpdate = this.C.needsUpdate = true; }
  }
  // ---------- 바람 줄: 빠를수록 길고 또렷하게 (카메라 앞을 스쳐 지나감) ----------
  function wind() {
    const n = 90, r = GX.rng(3), a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { a[i * 4] = r() * 6.2832; a[i * 4 + 1] = 2.6 + r() * r() * 9; a[i * 4 + 2] = r() * 70; a[i * 4 + 3] = 0.4 + r() * 0.6; } 
    S.windU = { uTravel: u(0), uPow: u(0), uCol: u(V3(0.7, 0.85, 1)) };
    return still(new THREE.Mesh(GX.quads(n, { aW: a }, [-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), new THREE.ShaderMaterial({ uniforms: S.windU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aW; uniform float uTravel, uPow; varying float vA; varying vec2 vQ; void main() { float z = -mod(aW.z - uTravel * (0.8 + 0.4 * aW.w), 70.0), l = 1.5 + uPow * 7.0; vec3 p = vec3(cos(aW.x) * aW.y, sin(aW.x) * aW.y * 0.8 + 0.6, z - position.y * l); p.xy += vec2(-sin(aW.x), cos(aW.x)) * position.x * 0.014; vA = uPow * aW.w * (1.0 - smoothstep(-8.0, 0.0, z)) * smoothstep(-70.0, -40.0, z); vQ = position.xy; gl_Position = projectionMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform vec3 uCol; varying float vA; varying vec2 vQ; void main() { gl_FragColor = vec4(uCol * vA * sin(vQ.y * 3.14159) * 0.42, 1.0); }` })));
  }

  // ---------- 코스 세우기 ----------
  function drop(o) { for (const c of o.children.slice()) { o.remove(c); if (c.geometry) c.geometry.dispose(); if (c.material && c.userData.own) c.material.dispose(); } }
  function floorMat(f) {   // 땅·바다: 코스마다 floorCol(자리, 눈길, 거리)만 적음. alpha: 반쯤 비치는 물 (물 밑에 거꾸로 세운 것이 비쳐 보임)
    return new THREE.ShaderMaterial({ transparent: !!f.alpha, depthWrite: !f.alpha, uniforms: Object.assign({ uTime: U.uTime, uNoise: U.uNoise, uSkyZ: U.uSkyZ, uSkyM: U.uSkyM, uSkyH: U.uSkyH, uSunC: U.uSunC, uSunD: U.uSunD, uFog: U.uFog }, f.uniforms), extensions: { derivatives: true }, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4,
      vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; uniform sampler2D uNoise; varying vec3 vP;${SKY}\n${f.frag}\nvoid main() { vec3 E = vP - cameraPosition; float d = length(E); E /= d; float k = fogAmt(d), g = 1.0 - abs(E.y); gl_FragColor = vec4(mix(floorCol(vP, E, d), fogCol(E), k), ${f.alpha ? `mix(${f.alpha.toFixed(2)}, 1.0, max(k, g * g * g * g))` : '1.0'}); }` });
  }
  const rain = () => S.look.road.rain ? Math.round(S.tr.len / S.look.road.rain) / S.tr.len : 0;   // 무지개 난간: 몇 m마다 색이 한 바퀴 (한 바퀴 돌아도 이어지게)
  function roadMat() { const m = ND.road.material(Object.assign({ half: S.tr.W, lite: S.lite }, S.look.road, { rain: rain() })); if (S.roadMat) S.roadMat.dispose(); S.roadMat = m; for (const c of S.chunks) c.road.material = m; }
  const sharpen = () => { for (const [t, a] of (S.sharp || []).concat(U.uArt.value && U.uArt.value !== S.blank ? [[U.uArt.value, 8]] : [])) { const v = S.lite ? 1 : a; if (t.anisotropy !== v) { t.anisotropy = v; t.needsUpdate = true; } } };   // 비스듬히 볼 때 여러 번 읽어 또렷하게 하는 것. 낮은 해상도에서는 표가 안 나는데 채우는 시간의 1할
  S.setLite = on => { if (S.lite === !!on) return; S.lite = !!on; sharpen(); if (S.tr) roadMat(); for (const c of garage) [c.mesh, c.mirror].forEach((m, k) => { m.material.defines = ND.cars.defines(S.lite, k); m.material.needsUpdate = true; }); if (prizeM) { prizeM.material.defines = ND.cars.defines(S.lite); prizeM.material.needsUpdate = true; } };   // 약한 그래픽: 비침 셈과 큰 번짐을 줄임
  function load(index) {
    setup(); drop(S.root); S.actors = []; S.tiles = []; S.views = []; for (const t of [U.uStrip.value, U.uArt.value, S.skyU.uPan.value, S.skyU.uFace.value]) if (t && t !== S.blank) t.dispose(); U.uArt.value = S.skyU.uFace.value = S.blank;   // blank: 이 코스에 없는 그림의 빈 자리
   
    const tr = S.tr = TR.make(index), th = ND.themes[tr.def.theme], L = S.look = th.look, v3 = (uu, a) => uu.value.set(...a); ND.road.lookAhead(tr);
    v3(U.uSkyZ, L.skyZ); v3(U.uSkyM, L.skyM); v3(U.uSkyH, L.skyH); v3(U.uSunC, L.sunC); U.uSunD.value.set(...L.sunD).normalize(); U.uFog.value = L.fog; v3(U.uLampC, L.lamp); U.uLampGap.value = L.lampGap; v3(U.uAmb, L.amb); U.uLen.value = tr.len;
    S.skyU.uStars.value = L.stars; const D = L.disc; S.skyU.uDisc.value.set(D ? Math.cos(D.size) : 0, D && D.stripes ? 1 : 0, D && D.face ? 1 : 0, L.space ? 1 : 0); S.skyU.uGlobe.value.set(...(L.space ? L.space.globe : [0, -1, 0, 0])); if (L.space) { v3(S.skyU.uNebA, L.space.a); v3(S.skyU.uNebB, L.space.b); v3(S.skyU.uRim, L.space.rim); } if (D) { v3(S.skyU.uDiscA, D.top); v3(S.skyU.uDiscB, D.bottom); }
    const pc = GX.canvas(2048, 256), g = pc.getContext('2d'); th.pan(g, 2048, 256, GX.rng(index * 17 + 4)); const pt = new THREE.CanvasTexture(pc); pt.wrapS = THREE.RepeatWrapping; pt.minFilter = pt.magFilter = THREE.LinearFilter; pt.generateMipmaps = false; S.skyU.uPan.value = pt;
    if (D && D.face) { const c = GX.canvas(256, 256); D.face(c.getContext('2d'), 256); S.skyU.uFace.value = GX.texOf(c, false, 1); } if (th.art) { const [w, h] = th.artSize || [2048, 1024], c = GX.canvas(w, h); th.art(c.getContext('2d'), w, h, GX.rng(index * 31 + 9)); U.uArt.value = GX.texOf(c, false, S.lite ? 1 : 8); }   // 달 얼굴 · 이 코스만의 그림판
    // 구역마다 네모 모음 · 번진 빛 (작은 것 · 큰 것)
    const n = ND.road.chunks(tr), bags = Array.from({ length: n }, () => new GX.Bag()), fines = Array.from({ length: n }, () => new GX.Bag()), glows = Array.from({ length: n }, () => new GX.Glows()), hazes = Array.from({ length: n }, () => new GX.Glows()), strip = GX.Strip(tr.len), side = th.side(tr);
    const add = (m, order) => { still(m); m.renderOrder = order; S.root.add(m); return m; }, HE = tr.W + 0.35, on = (f, d, h, ds = 0) => { const a = Math.max(-HE, Math.min(HE, d)), e = d - a, q = e ? 0 : 1; return [f.p[0] + f.r[0] * d + f.u[0] * h * q + f.t[0] * ds, f.p[1] + f.r[1] * a + (q ? f.u[1] : 1) * h + f.t[1] * ds, f.p[2] + f.r[2] * d + f.u[2] * h * q + f.t[2] * ds]; };   // 길 밖(d가 난간 너머)은 기울지 않은 땅
    const kit = S.kit = { tr, look: L, strip, side, on, r: GX.rng(1000 + index), spot: s => TR.frame(tr, s), bag: s => bags[ND.road.chunkAt(tr, s)], fine: s => fines[ND.road.chunkAt(tr, s)], glow: s => glows[ND.road.chunkAt(tr, s)], haze: s => hazes[ND.road.chunkAt(tr, s)], tunnelNear: (s, m) => tr.tunnels.some(t => s > t.a - m && s < t.b + m),
      tile(g) { const m = still(new THREE.Mesh(g, S.worldMat)); m.frustumCulled = true; S.root.add(m); S.tiles.push(m); },   // 넓은 땅 한 조각
      view(f) { S.views.push(f); },   // 화면마다 그리기 바로 전에 f(차 상태, 화면)
      actor(m, order, tick) { m.userData.own = 1; add(m, order); if (tick) S.actors.push(tick); return m; },   // 스스로 움직이는 것 (tick(시각))
      // 그 자리가 다른 길 위(room 안)인가 · 가까운 앞뒤 60m는 빼고
      clear(x, z, s, room) { const R2 = room * room, me = s / tr.ds, skip = 60 / tr.ds; for (let j = 0; j < tr.n; j += 2) { let a = Math.abs(j - me); a = Math.min(a, tr.n - a); if (a < skip) continue; const dx = tr.P[j * 3] - x, dz = tr.P[j * 3 + 2] - z; if (dx * dx + dz * dz < R2) return false; } return true; } };
    th.build(kit); if (ND.traps) ND.traps.build(kit); fixtures(kit, th); U.uStrip.value = strip.done(); S.chunks = []; const roads = ND.road.build(tr, null, side);
    for (let i = 0; i < n; i++) { const list = [roads[i]], a = bags[i].geo(), z = fines[i].geo(), b = glows[i].geo(), h = hazes[i].geo(); let haze = null, fine = null; if (a) list.push(still(new THREE.Mesh(a, S.worldMat))); if (z) list.push(fine = still(new THREE.Mesh(z, S.worldMat))); if (b) { const m = still(new THREE.Mesh(b, S.glowMat)); m.renderOrder = 10; list.push(m); } if (h) { haze = still(new THREE.Mesh(h, S.glowMat)); haze.renderOrder = 10; list.push(haze); } for (const m of list) { m.frustumCulled = true; S.root.add(m); } S.chunks.push({ list, haze, fine, road: roads[i], sphere: roads[i].geometry.boundingSphere }); }
    roadMat(); if (th.floor) { const q = 2600, y = th.floor.y, g = new THREE.BufferGeometry(), c = roads[0].geometry.boundingSphere.center; g.setAttribute('position', new THREE.Float32BufferAttribute([c.x - q, y, c.z - q, c.x - q, y, c.z + q, c.x + q, y, c.z + q, c.x + q, y, c.z - q], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const m = new THREE.Mesh(g, floorMat(th.floor)); m.userData.own = 1; add(m, 2); }
    S.wallAt = s => side(Math.floor(TR.mod(s, tr.len) / tr.ds) % tr.n).D; S.trails.clear(); S.sky.renderOrder = 5; return tr;
  }
  // 어느 코스에나 있는 것: 난간 · 출발선 · 네온 문 · 굽이 표시 · 부스트 발판 · 점프대
  function fixtures(kit, th) {
    const { tr, look: L, on } = kit, H = tr.W + 0.35, tube = GX.tube, pal = [L.road.edgeL, L.road.edgeR];
    for (let i = 0; i < tr.n; i += 2) {
      const s = i * tr.ds, f = kit.spot(s), g = kit.spot(s + 2 * tr.ds), B = kit.bag(s), u0 = s / 12, u1 = (s + 2 * tr.ds) / 12;
      for (const sd of [-1, 1]) { const c = L.road.rain ? GX.rainbow(s * rain()) : pal[sd < 0 ? 0 : 1], q = (z, d, h) => on(z, sd * d, h), dk = L.rail || [0.05, 0.048, 0.075], lt = dk.map((v, k) => v + c[k] * 0.16);
        B.quad(q(f, H, 0), q(g, H, 0), q(g, H + 0.02, 0.5), q(f, H + 0.02, 0.5), [lt, lt, dk, dk], 1); B.quad(q(f, H, 0.5), q(g, H, 0.5), q(g, H + 0.03, 0.64), q(f, H + 0.03, 0.64), c, 1.4, [u0, 0, u1, 1], 3); B.quad(q(f, H + 0.03, 0.64), q(g, H + 0.03, 0.64), q(g, H + 0.12, 0.78), q(f, H + 0.12, 0.78), dk, 1.5); B.quad(q(f, H + 0.12, 0.78), q(g, H + 0.12, 0.78), q(g, H + 0.42, 0.74), q(f, H + 0.42, 0.74), dk, 1.2); B.quad(q(f, H + 0.42, 0.74), q(g, H + 0.42, 0.74), q(g, H + 0.42, 0), q(f, H + 0.42, 0), dk, 1); }
    }
    // 굽이 바깥쪽 화살표 판: 급할수록 촘촘히, 도는 쪽으로 흐름
    for (let s = 0; s < tr.len; s += 7) { const k = TR.sample(tr, tr.k, s + 8); if (Math.abs(k) < 1 / 175) continue; const sd = k > 0 ? -1 : 1, f = kit.spot(s), B = kit.bag(s), c = Math.abs(k) > 1 / 100 ? [1, 0.25, 0.2] : pal[sd < 0 ? 0 : 1], q = (a, h) => on(f, sd * (H + 0.25), 1.0 + h, a), ph = -s / 40; B.quad(q(-1.5, -0.12), q(1.5, -0.12), q(1.5, 1.32), q(-1.5, 1.32), [0.02, 0.02, 0.035], 1); for (const o of [-0.7, 0.25]) for (const e of [0, 1]) { const y0 = e ? 1.2 : 0, y1 = 0.6; B.quad(on(f, sd * (H + 0.2), 1 + y0, o - 0.45), on(f, sd * (H + 0.2), 1 + y0, o), on(f, sd * (H + 0.2), 1 + y1, o + 0.55), on(f, sd * (H + 0.2), 1 + y1, o + 0.1), c, 1.7, [ph, 0, ph, 1], 3); } }
    // 네온 문 (kit.gates: 길에 비칠 자리)
    S.gates = []; const gate = (s, c1, c2, W, top, text) => { const f = kit.spot(s), B = kit.bag(s), G = kit.glow(s), p = (d, h, o = 0) => { const a = on(f, d, 0, o); a[1] += h; return a; }; const R = 1.6, pts = [[-W, 0], [-W, top - R], [-W + R * 0.3, top - R * 0.3], [-W + R, top], [W - R, top], [W - R * 0.3, top - R * 0.3], [W, top - R], [W, 0]]; for (const [o, c, k] of [[0, c1, 1], [0.7, c2, 0.955]]) for (let i = 0; i + 1 < pts.length; i++) tube(B, p(pts[i][0] * k, pts[i][1] * k, o), p(pts[i + 1][0] * k, pts[i + 1][1] * k, o), 0.3, c, 1.7, i * 0.13);
      kit.haze(s).add(p(0, top), c1, W * 1.1, 0.16, 0.3); for (const sd of [-1, 1]) G.add(p(sd * W, top * 0.5), c1, 2.4, 0.2, 2); S.gates.push({ s: TR.mod(s, tr.len), W, top, c: c1 }); if (text !== undefined) { const g = GX.SIGN.h[text]; B.quad(p(-6.4, top - 0.4, -0.2), p(6.4, top - 0.4, -0.2), p(6.4, top + 2.8, -0.2), p(-6.4, top + 2.8, -0.2), [1, 1, 1], 1.12, g.uv, 2); kit.haze(s).add(p(0, top + 1.2, -0.6), GX.hex(g.col), 8, 0.2, 0.45); } return { f, B, p }; };
    tr.gates.forEach((s, i) => gate(s, GX.hex(GX.NEON[i * 3 % 8]), GX.hex(GX.NEON[(i * 3 + 1) % 8]), H + 0.9, 7.4)); gate(0.01, [1, 1, 1], pal[1], H + 1.1, 8.4, 4);
    // 출발선 바둑무늬
    { const f = kit.spot(0), B = kit.bag(0), n = 12; for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const d0 = -tr.W + 2 * tr.W * i / n, d1 = d0 + 2 * tr.W / n, a = j * 0.9 - 1.4, w = (i + j) % 2 ? 0.75 : 0.05; B.quad(on(f, d0, 0.03, a), on(f, d1, 0.03, a), on(f, d1, 0.03, a + 0.9), on(f, d0, 0.03, a + 0.9), [w, w, w], 1); } }
    // 부스트 발판: 앞으로 흐르는 화살표 셋
    for (const p of tr.pads) { for (let k = 0; k < 4; k++) { const a = p.s + k * 1.8, f = kit.spot(a), B = kit.bag(p.s), c = [[0.1, 1, 0.9], [0.25, 0.85, 1], [0.45, 0.7, 1], [0.7, 0.6, 1]][k], w = p.w; for (const sd of [-1, 1]) B.quad(on(f, p.d + sd * w, 0.04, 0), on(f, p.d, 0.04, 1.3), on(f, p.d, 0.04, 2.3), on(f, p.d + sd * w, 0.04, 1), c, 1.9, [-k * 0.22, 0, -k * 0.22, 1], 3); } const f = kit.spot(p.s + 3.5); kit.glow(p.s).add(on(f, p.d, 0.4), [0.2, 0.9, 1], 4.4, 0.24, 0.35); }
    // 점프대: 빛나는 테두리의 비탈
    for (const q of tr.ramps) { const B = kit.bag(q.s), n = 5, y = k => q.h * Math.pow(k / n, 1.25); for (let k = 0; k < n; k++) { const f = kit.spot(q.s + q.l * k / n), g = kit.spot(q.s + q.l * (k + 1) / n); B.quad(on(f, q.a, y(k) + 0.02), on(f, q.b, y(k) + 0.02), on(g, q.b, y(k + 1) + 0.02), on(g, q.a, y(k + 1) + 0.02), [0.09, 0.05, 0.16], 1); for (const d of [q.a, q.b]) { B.quad(on(f, d, 0), on(g, d, 0), on(g, d, y(k + 1) + 0.02), on(f, d, y(k) + 0.02), [0.12, 0.05, 0.2], 1); tube(B, on(f, d, y(k) + 0.05), on(g, d, y(k + 1) + 0.05), 0.2, [1, 0.75, 0.2], 1.5, k / 6); } const cols = Math.max(1, Math.round((q.b - q.a) / 7)), cw = (q.b - q.a) / cols; if (k < 4) for (let j = 0; j < cols; j++) for (const sd of [-1, 1]) { const m = q.a + (j + 0.5) * cw, w = cw * (cols > 1 ? 0.24 : 0.32); const yy = (o) => q.h * Math.pow((k + o) / n, 1.25) + 0.06, ff = o => kit.spot(q.s + q.l * (k + o) / n); B.quad(on(ff(0.1), m + sd * w, yy(0.1)), on(ff(0.55), m, yy(0.55)), on(ff(0.95), m, yy(0.95)), on(ff(0.5), m + sd * w, yy(0.5)), [1, 0.62, 0.15], 1.6, [-k * 0.2, 0, -k * 0.2, 1], 3); } } const g = kit.spot(q.s + q.l); B.quad(on(g, q.a, 0), on(g, q.b, 0), on(g, q.b, q.h), on(g, q.a, q.h), [0.05, 0.03, 0.1], 1); tube(B, on(g, q.a, q.h), on(g, q.b, q.h), 0.22, [1, 0.75, 0.2], 1.8, 0); }
  }

  // ---------- 차 ----------
  const garage = [];
  // 유령 차(o.ghost): 거울에 쓰던 그림틀로 깊이만 먼저 그리고 그 위에 비치는 껍데기를 그려서, 바퀴와 속이 겹쳐 보이지 않게. 다른 빛(10)보다 나중에
  function haunt(c, on) {
    const m = c.mesh.material, k = c.mirror.material; c.ghost = on; m.uniforms.uGhost.value = on ? 1 : 0; m.transparent = k.transparent = k.depthWrite = on; m.depthWrite = k.colorWrite = !on; c.mesh.renderOrder = on ? 15 : 0; c.mirror.renderOrder = on ? 14 : -5;
    k.depthFunc = on ? THREE.LessEqualDepth : THREE.GreaterDepth; k.blending = on ? THREE.NormalBlending : THREE.AdditiveBlending;
  }
  function setCars(list) {
    setup(); garage.forEach((c, i) => { if (i >= list.length) c.mesh.visible = c.mirror.visible = false; });
    S.cars = list.map((o, i) => {   // 차 그림틀은 한 번 만들면 계속 씀 (버리면 칠 셰이더를 다시 만드느라 멈칫함)
      const model = ND.cars.model(o.model), was = garage[i]; if (was) { was.model = model; was.mesh.geometry = was.mirror.geometry = model.geo; was.mesh.visible = was.mirror.visible = true; was.mesh.material.uniforms.uPaint.value.set(...GX.hex(o.paint)); was.mesh.material.uniforms.uNeon.value.set(...GX.hex(o.neon)); was.neon = GX.hex(o.neon); was.paint = GX.hex(o.paint); was.st = null; if (!was.ghost !== !o.ghost) haunt(was, !!o.ghost); return was; }
      const mat = ND.cars.material(S.lite), mm = ND.cars.material(S.lite, true); mat.uniforms.uPaint.value.set(...GX.hex(o.paint)); mat.uniforms.uNeon.value.set(...GX.hex(o.neon));
      mm.uniforms = Object.assign({}, mat.uniforms, { uAlpha: u(0.3) }); mm.transparent = false;   // 비치는 재질이지만 길 바로 다음, 차·풍경보다 먼저 그려야 다른 차 몸통 위로 안 겹쳐 보임
      mm.depthWrite = false; mm.depthFunc = THREE.GreaterDepth; mm.blending = THREE.AdditiveBlending;
      const mesh = new THREE.Mesh(model.geo, mat), mirror = new THREE.Mesh(model.geo, mm); mirror.renderOrder = -5; for (const m of [mesh, mirror]) { m.matrixAutoUpdate = false; S.scene.add(m); }
      const c = garage[i] = { i, model, mesh, mirror, neon: GX.hex(o.neon), paint: GX.hex(o.paint), F: [0, 0, -1], X: [1, 0, 0], Y: [0, 1, 0], P: [0, 0, 0], G: [0, 0, 0], FG: [0, 0, -1], XG: [1, 0, 0], dip: 0, fr: TR.newFrame(), fr2: TR.newFrame(), st: null, ghost: false }; if (o.ghost) haunt(c, true); return c;   // F·X·Y 차체, FG·XG 바닥에서 본 앞과 오른쪽, dip 길이 패인 정도
    });
  }
  // 차 하나를 길 위에. 돌려주는 값은 월드 자리 (불꽃·카메라가 씀)
  function place(i, st) {
    const c = S.cars[i], f = TR.frame(S.tr, st.s, c.fr), cy = Math.cos(st.yaw), sy = Math.sin(st.yaw), cp = Math.cos(st.pitch || 0), sp = Math.sin(st.pitch || 0), cr = Math.cos(st.roll || 0), sr = Math.sin(st.roll || 0), F = c.F, X = c.X, Y = c.Y; c.st = st;
    for (let k = 0; k < 3; k++) { const fw = f.t[k] * cy + f.r[k] * sy, rt = f.r[k] * cy - f.t[k] * sy, up = f.u[k]; c.FG[k] = fw; c.XG[k] = rt; F[k] = fw * cp + up * sp; const y0 = up * cp - fw * sp; X[k] = rt * cr - y0 * sr; Y[k] = y0 * cr + rt * sr; c.G[k] = f.p[k] + f.r[k] * st.d; c.P[k] = c.G[k] + f.u[k] * (st.h + (st.bob || 0)); }
    if (st.turn) { const C = Math.cos(st.turn), D = Math.sin(st.turn); for (let k = 0; k < 3; k++) { const a = F[k], b = X[k]; F[k] = a * C + b * D; X[k] = b * C - a * D; } }
    if (st.twist || st.flip) { const A = st.twist ? X : F, e = st.twist || -st.flip, C = Math.cos(e), D = Math.sin(e); for (let k = 0; k < 3; k++) { const a = A[k], b = Y[k]; A[k] = a * C - b * D; Y[k] = b * C + a * D; c.P[k] += (b - Y[k]) * 0.6; } }   // 바닥이 아니라 몸통 가운데를 축으로
    const n = TR.frame(S.tr, st.s + 5, c.fr2); c.dip = ((n.t[0] - f.t[0]) * f.u[0] + (n.t[1] - f.t[1]) * f.u[1] + (n.t[2] - f.t[2]) * f.u[2]) / 5;
    const L = Math.hypot(...F), Lx = Math.hypot(...X), Ly = Math.hypot(...Y); for (let k = 0; k < 3; k++) { F[k] /= L; X[k] /= Lx; Y[k] /= Ly; }
    c.mesh.matrix.set(X[0], Y[0], -F[0], c.P[0], X[1], Y[1], -F[1], c.P[1], X[2], Y[2], -F[2], c.P[2], 0, 0, 0, 1); c.mesh.matrixWorld.copy(c.mesh.matrix);
    // 거울: 길바닥을 사이에 두고 뒤집은 자리
    if (c.ghost) c.mirror.matrix.copy(c.mesh.matrix); else { const m = f.u, rf = v => { const d = 2 * (v[0] * m[0] + v[1] * m[1] + v[2] * m[2]); return [v[0] - m[0] * d, v[1] - m[1] * d, v[2] - m[2] * d]; }, x = rf(X), y = rf(Y), z = rf(F), h = st.h, w = st.twist || st.flip ? rf([c.P[0] - c.G[0], c.P[1] - c.G[1], c.P[2] - c.G[2]]) : [-m[0] * h, -m[1] * h, -m[2] * h]; c.mirror.matrix.set(x[0], y[0], -z[0], c.G[0] + w[0], x[1], y[1], -z[1], c.G[1] + w[1], x[2], y[2], -z[2], c.G[2] + w[2], 0, 0, 0, 1); } c.mirror.matrixWorld.copy(c.mirror.matrix);
    const q = c.mesh.material.uniforms; q.uRT.value.set(...f.t); q.uRR.value.set(...f.r); q.uRU.value.set(...f.u); q.uAt.value.set(TR.mod(st.s, S.tr.len), st.d, st.h, S.wallAt(st.s)); q.uK.value = S.tr.look[f.i]; q.uWheel.value.set(st.spin || 0, -(st.steer || 0) * 0.42, 0, 0); q.uBrake.value = st.brake || 0;
    return c;
  }
  const local = (c, x, y, z) => [0, 1, 2].map(k => c.P[k] + c.X[k] * x + c.Y[k] * y - c.F[k] * z);   // 차 안의 자리 → 월드

  // ---------- 트로피: 결과 화면에서 차 위에 떠서 천천히 돎 (rank 1 금 · 2 은 · 3 동 · 0 없음). 둘레의 반짝임은 fx.js ----------
  const METAL = [null, [[1, 0.68, 0.16], [1, 0.8, 0.35]], [[0.76, 0.81, 0.92], [0.6, 0.85, 1]], [[0.88, 0.44, 0.2], [1, 0.55, 0.25]]]; let prizeM = null; S.prizeAt = null;
  function prize(i, rank, t) {
    const c = S.cars[i], on = !!rank && !!c && !!c.st; if (prizeM) prizeM.visible = on; if (!on) { S.prizeAt = null; return; }
    if (!prizeM) { prizeM = still(new THREE.Mesh(ND.cars.trophy(), ND.cars.material(S.lite))); prizeM.material.uniforms.uPrize.value = 1; S.scene.add(prizeM); }
    const q = prizeM.material.uniforms, o = c.mesh.material.uniforms, [metal, glow] = METAL[rank], a = t * 0.8, C = Math.cos(a), D = Math.sin(a), y = c.P[1] + c.model.shape.cab.h + 0.36 + Math.sin(t * 1.7) * 0.05; for (const k of ['uRT', 'uRR', 'uRU', 'uAt']) q[k].value.copy(o[k].value); q.uK.value = o.uK.value; q.uPaint.value.set(...metal); q.uNeon.value.set(...glow);
    prizeM.matrix.set(C, 0, D, c.P[0], 0, 1, 0, y, -D, 0, C, c.P[2], 0, 0, 0, 1); prizeM.matrixWorld.copy(prizeM.matrix); S.prizeAt = { P: [c.P[0], y, c.P[2]], c: glow };
  }

  // ---------- 달리는 카메라 ----------
  //  cs: 카메라마다 갖고 있는 것 { cam, yaw, … }. 가는 쪽을 조금 늦게 따라가서, 드리프트하면 차 옆구리가 보임
  const newCam = () => ({ cam: new THREE.PerspectiveCamera(64, 16 / 9, 0.3, 2400), dir: null, up: null, pos: null, kick: 0, snap: true });
  function chase(cs, i, dt, o = {}) {
    const c = S.cars[i], st = c.st, f = c.fr, dirA = st.dir || 0, want = [0, 1, 2].map(k => f.t[k] * Math.cos(dirA) + f.r[k] * Math.sin(dirA)), k = cs.snap ? 1 : 1 - Math.exp(-dt * 7), ku = cs.snap ? 1 : 1 - Math.exp(-dt * 5);
    cs.dir = cs.dir && !cs.snap ? cs.dir.map((v, q) => v + (want[q] - v) * k) : want; cs.up = cs.up && !cs.snap ? cs.up.map((v, q) => v + ((f.u[q] * 0.75 + (q === 1 ? 0.25 : 0)) - v) * ku) : f.u.slice(); const l = Math.hypot(...cs.dir); cs.dir = cs.dir.map(v => v / l);
    cs.kick += ((st.boost || 0) - cs.kick) * (cs.snap ? 1 : 1 - Math.exp(-dt * 4)); cs.low = o.low ? 1 : 0; const sp = clamp((st.v || 0) / 80, 0, 1.2), wide = o.wide ? 0.82 : 1, back = (5.5 + sp * 0.7 + cs.kick * 0.9) * wide, hgt = (1.95 + sp * 0.12) * (o.wide ? 0.9 : 1), sh = (o.shake || 0), t = U.uTime.value, sx = sh * (Math.sin(t * 61) + Math.sin(t * 37.7)) * 0.05, sy = sh * (Math.sin(t * 53) + Math.cos(t * 43.1)) * 0.05;
    const P = [0, 1, 2].map(q => c.G[q] + f.u[q] * st.h * 0.75), side = [cs.dir[1] * cs.up[2] - cs.dir[2] * cs.up[1], cs.dir[2] * cs.up[0] - cs.dir[0] * cs.up[2], cs.dir[0] * cs.up[1] - cs.dir[1] * cs.up[0]], lean = clamp((st.yaw || 0) - dirA, -0.6, 0.6) * -0.9;
    const pos = P.map((v, q) => v - cs.dir[q] * back + cs.up[q] * (hgt + sy) + side[q] * (lean + sx)), look = P.map((v, q) => v + cs.dir[q] * 9 + cs.up[q] * 0.95 + side[q] * lean * 0.3);
    const cam = cs.cam; cam.position.set(...pos); cam.up.set(...cs.up); cam.lookAt(look[0], look[1], look[2]); if (o.roll) cam.rotateZ(o.roll); cam.fov = (o.wide ? 46 : 62) + sp * (o.wide ? 5 : 7) + cs.kick * (o.wide ? 8 : 12); cs.snap = false; cs.speed = sp; return cs;
  }

  // 차 둘레를 도는 카메라 (차 고르기 · 출발 전 · 결승선 뒤). a 앞에서부터 돈 각도 · R 거리 · h 높이 · y 보는 높이 · fov · pan 차를 화면 왼쪽으로(rad). mix 0~1: chase가 놓은 카메라와 섞는 만큼
  const VA = new THREE.Vector3(), QA = new THREE.Quaternion();
  function orbit(cs, i, o, mix = 1) {
    const c = S.cars[i], cam = cs.cam, part = mix < 1; if (part) { VA.copy(cam.position); QA.copy(cam.quaternion); } const f0 = cam.fov, C = Math.cos(o.a) * o.R, D = Math.sin(o.a) * o.R, f = c.fr, F = c.F, X = c.X;
    cam.position.set(c.P[0] + F[0] * C + X[0] * D + f.u[0] * o.h, c.P[1] + (F[1] * C + X[1] * D) * 0.6 + o.h, c.P[2] + F[2] * C + X[2] * D + f.u[2] * o.h); cam.up.set(0, 1, 0); cam.lookAt(c.P[0], c.P[1] + o.y, c.P[2]); if (o.pan) cam.rotateY(-o.pan); cam.fov = o.fov;
    if (part) { cam.position.lerpVectors(VA, cam.position, mix); cam.quaternion.slerpQuaternions(QA, cam.quaternion.clone(), mix); cam.fov = f0 + (o.fov - f0) * mix; } else { cs.snap = true; cs.kick = 0; cs.speed = 0; } return cs;
  }

  // ---------- 그리기 ----------
  const V = new THREE.Vector3();
  function draw(view, target) {
    const r = S.renderer, cam = view.cs.cam, tr = S.tr, cp = cam.position; cam.updateMatrixWorld(); const st = view.car >= 0 ? S.cars[view.car].st : null, s0 = st ? st.s : view.s || 0;
    for (const c of S.chunks) { const away = V.copy(c.sphere.center).distanceTo(cp) - c.sphere.radius, on = away < S.far; for (const m of c.list) m.visible = on; if (c.fine) c.fine.visible = away < (S.lite ? 90 : 170); if (c.haze && S.lite) c.haze.visible = false; }
    for (const m of S.tiles) { const q = m.geometry.boundingSphere; m.visible = V.copy(q.center).distanceTo(cp) - q.radius < S.far * 1.35; }
    for (const f of S.views) f(st, view);
    // 이 화면 차의 전조등 · 앞에 오는 네온 문
    const cu = ND.road.shared.uCar.value; cu[0].set(st ? TR.mod(st.s, tr.len) + 1 : 0, st ? st.d : 0, st ? Math.tan(st.yaw || 0) : 0, st ? 1 : 0); const o = view.other >= 0 ? S.cars[view.other].st : null; cu[1].set(o ? TR.mod(o.s, tr.len) + 1 : 0, o ? o.d : 0, o ? Math.tan(o.yaw || 0) : 0, o ? 0.8 : 0);
    const ahead = S.gates.map(g => ({ g, d: TR.mod(g.s - s0 + 8, tr.len) })).sort((a, b) => a.d - b.d).slice(0, 2), here = TR.mod(s0, tr.len); ahead.forEach(({ g, d }, k) => { ND.road.shared.uGate.value[k].set(here + d - 8, g.W, g.top, d < 300 ? 1 : 0); ND.road.shared.uGateC.value[k].set(...g.c); });
    for (const c of S.cars) if (c.ghost) glimpse(c, view, cp);
    S.windU.uTravel.value = st ? st.s : 0; const pw = st ? clamp(((st.v || 0) - 52) / 40, 0, 1) * 0.6 + view.cs.kick * 0.7 : 0; S.windU.uPow.value = pw; S.wind.visible = pw > 0.02;
    r.setRenderTarget(target); r.render(S.scene, cam); S.info.calls += r.info.render.calls; S.info.tris += r.info.render.triangles;
  }
  // 유령은 화면마다: 내 차와 겹치거나 카메라 바로 앞이면 옅게 (앞을 가리지 않게)
  function glimpse(c, view, cp) {
    const me = view.car >= 0 && S.cars[view.car] !== c ? S.cars[view.car] : null, far = p => Math.hypot(c.P[0] - p[0], c.P[1] - p[1], c.P[2] - p[2]), a = c.st && !c.st.hide ? (c.st.fade === undefined ? 1 : c.st.fade) * (me ? clamp((far(me.P) - 1.6) / 4, 0.1, 1) : 1) * clamp((far([cp.x, cp.y, cp.z]) - 3) / 4, 0, 1) : 0;
    c.mesh.material.uniforms.uGhost.value = Math.max(a, 0.001); c.mesh.visible = c.mirror.visible = a > 0.02; return a;
  }
  // 차 위의 자리가 그 화면의 어디인가: [가로 0~1, 세로 0~1(위에서부터), 거리]. 카메라 뒤면 null
  S.spot = (view, i, up) => { const c = S.cars[i], cam = view.cs.cam; if (!c || !c.st) return null; V.set(c.P[0], c.P[1] + up, c.P[2]); const d = V.distanceTo(cam.position); V.project(cam); return V.z > 1 || d < 2 ? null : [(V.x + 1) / 2, (1 - V.y) / 2, d]; };
  function effects() {   // 그림자 · 차 밑 네온 · 전조등과 미등의 번진 빛
    S.shade.begin(); S.glowQ.begin();
    for (const c of S.cars) { if (!c.st || c.st.hide) continue; const k = 1 / (1 + c.st.h * 0.7), a = c.model.len / 2; if (c.ghost) { S.glowQ.put(c, 0, 0, a * 1.6, 2.1, c.neon, 0.3 * k * (c.st.fade === undefined ? 1 : c.st.fade)); continue; } S.shade.put(c, 0, 0, a * 1.22, 1.35, [0, 0, 0.01], 0.86 * k); S.glowQ.put(c, 0, 0, a * 1.75, 2.5, c.neon, 0.62 * k); for (const t of c.model.tail) S.glowQ.put(c, t[0], -t[2] - 1.6, 2.6, 0.85, [1, 0.05, 0.1], (0.13 + 0.6 * (c.st.brake || 0)) * k); if (c.jet) S.glowQ.put(c, 0, -a - 0.9, 2.3, 1.5, c.jet, 0.5 * c.jet[3] * k); }   // jet: 배기구 불길이 길에 비친 빛 (fx.js)
    S.shade.end(); S.glowQ.end();
  }
  // views: [{ cs, x, y, w, h (0~1, 아래에서부터), car, other }]
  function render(views, W, H) {
    const r = S.renderer; S.info.calls = S.info.tris = 0; for (const f of S.actors) f(U.uTime.value); effects(); if (!r) return; const pr = r.getPixelRatio(), many = views.length > 1;
    const P = S.bloom ? bloom.get(r, W, H) : null, tg = P ? P.main : null;
    for (const v of views) { v.cs.cam.aspect = v.w * W / Math.max(1, v.h * H); v.cs.cam.updateProjectionMatrix(); if (tg) { tg.viewport.set(v.x * tg.width, v.y * tg.height, v.w * tg.width, v.h * tg.height); tg.scissor.copy(tg.viewport); tg.scissorTest = many; } else { r.setScissorTest(many); r.setViewport(v.x * W, v.y * H, v.w * W, v.h * H); if (many) r.setScissor(v.x * W, v.y * H, v.w * W, v.h * H); } draw(v, tg); }
    if (P) { tg.viewport.set(0, 0, tg.width, tg.height); tg.scissorTest = false; r.setScissorTest(false); r.setViewport(0, 0, W, H); P.run(r, views.map(lens)); }
  }
  // ---------- 번짐 (센 그래픽에서만) ----------
  const bloom = GX.bloom(), lens = v => v.cs.kick * 0.8 + (v.cs.speed || 0) * 0.35; S.dropPost = () => bloom.drop();

  Object.assign(S, { load, setCars, place, prize, local, newCam, chase, orbit, render });
  ND.scene = S;
})();
