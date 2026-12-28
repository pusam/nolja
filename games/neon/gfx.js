/* ============================================================
 * 네온 드리프트 — 그림 바탕 (셰이더 조각 · 코드로 그린 그림 · 덩어리 만들기)
 *
 *  거실 TV의 약한 그래픽에서도 번쩍거리게 하려고 조명 계산을 거의 안 함:
 *   - 배경은 만들 때 빛을 구워 둔 색 + 스스로 빛나는 창문·간판·네온 (그림 하나로 통째로)
 *   - 비 온 길과 차체에 비치는 간판: 길 양옆 건물의 빛을 길게 펴 그린 띠 그림(strip)을 반사된 눈길이 닿는 자리에서 읽음
 *     (장면을 거꾸로 한 번 더 그리지 않아도 달리는 대로 비친 빛이 따라 흐름)
 *   - 번진 빛은 더하기로 겹치는 네모(glow). 센 PC에서는 진짜 번짐(bloom)도
 *  색은 모두 화면 색 그대로 씀 (변환 없음)
 *
 *  ND.gfx.U          모든 셰이더가 같이 쓰는 값 (시간 · 하늘 색 · 띠 그림 …)
 *  ND.gfx.Bag        네모를 모아 구역마다 한 덩어리로
 *  ND.gfx.Glows      번진 빛 모음 (안 움직이는 것)
 *  ND.gfx.Sprites    움직이는 불꽃·연기·빛줄기
 * ============================================================ */
(() => {
  'use strict';
  const ND = window.ND = window.ND || {}, THREE = window.THREE;
  const FONT = '"Pretendard","Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif';
  const u = v => ({ value: v }), V3 = (r, g, b) => new THREE.Vector3(r, g, b);
  const hex = s => { const n = parseInt(s.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  // 고정된 난수: 언제 열어도 같은 도시
  const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

  const U = {
    uTime: u(0), uClock: u(0), uSkyZ: u(V3(0.02, 0.03, 0.09)), uSkyM: u(V3(0.1, 0.06, 0.28)), uSkyH: u(V3(0.36, 0.12, 0.46)), uSunC: u(V3(0, 0, 0)), uSunD: u(V3(1, 0.1, 0).normalize()),
    uFog: u(0.0021), uLen: u(1000), uStrip: u(null), uNoise: u(null), uWin: u(null), uWin2: u(null), uSign: u(null), uArt: u(null), uStripH: u(48),
    uLampC: u(V3(1, 0.86, 0.62)), uLampGap: u(36), uAmb: u(V3(0.2, 0.18, 0.32)),
  };

  // 무지개: x가 1 늘 때마다 한 바퀴 (road.js의 셰이더도 같은 셈)
  const rainbow = x => [0, 0.333, 0.667].map(o => 0.56 + 0.44 * Math.cos(6.28319 * (x + o)));

  // ---------- 셰이더 조각 ----------
  const SKY = `
uniform vec3 uSkyZ, uSkyM, uSkyH, uSunC, uSunD; uniform float uFog;
vec3 skyCol(vec3 d) {
  float y = max(d.y, 0.0);
  vec3 c = mix(uSkyH, uSkyM, 1.0 - exp(-y * 6.5)); c = mix(c, uSkyZ, smoothstep(0.12, 0.8, y));
  float s = max(dot(d, uSunD), 0.0); s *= s; s *= s; s *= s; float w = s * s * s * s;
  return c + uSunC * (s * 0.42 + w * 0.55);
}
vec3 fogCol(vec3 d) { return skyCol(normalize(vec3(d.x, max(d.y, 0.0) * 0.45 + 0.015, d.z))); }
float fogAmt(float d) { float k = d * uFog; return 1.0 - exp(-k * k * (1.0 + 0.35 * k)); }`;

  // ---------- 코드로 그린 그림 ----------
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  function texOf(c, repeat, aniso = 4) {
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.generateMipmaps = true; return t;
  }
  // 이어 붙는 잡음: R 고운 알갱이 · G 웅덩이 자리(굵음) · B·A 잔물결 (빛이 흔들려 비침)
  function noiseTex(size = 256) {
    const r = rng(7), out = new Uint8Array(size * size * 4);
    const layer = cells => { const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = r(); return (x, y) => { const X = x * cells / size, Y = y * cells / size, i = Math.floor(X), j = Math.floor(Y), f = X - i, h = Y - j, a = f * f * (3 - 2 * f), b = h * h * (3 - 2 * h), q = (m, n) => g[(n % cells) * cells + m % cells]; return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; }; };
    const fine = [layer(128), layer(64), layer(32)], pud = [layer(5), layer(11), layer(27)], bx = [layer(48), layer(96)], by = [layer(40), layer(104)];
    for (let y = 0, o = 0; y < size; y++) for (let x = 0; x < size; x++, o += 4) {
      out[o] = 255 * (fine[0](x, y) * 0.5 + fine[1](x, y) * 0.3 + fine[2](x, y) * 0.2); out[o + 1] = 255 * (pud[0](x, y) * 0.55 + pud[1](x, y) * 0.3 + pud[2](x, y) * 0.15);
      out[o + 2] = 255 * (bx[0](x, y) * 0.6 + bx[1](x, y) * 0.4); out[o + 3] = 255 * (by[0](x, y) * 0.6 + by[1](x, y) * 0.4);
    }
    const t = new THREE.DataTexture(out, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
  }
  // 건물 창문 16×16칸: 켜진 집·꺼진 집 (커튼 · 살림 · 층 사이 띠)
  function windowTex(S = 1024) {
    const n = 16, c = canvas(S, S), g = c.getContext('2d'), r = rng(21), k = S / n, q = k / 64;
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    const lit = [[255, 214, 150], [255, 190, 110], [255, 232, 196], [190, 222, 255], [140, 205, 255], [255, 150, 205], [130, 245, 255]];
    for (let j = 0; j < n; j++) {
      g.fillStyle = 'rgba(120,120,190,.10)'; g.fillRect(0, j * k + k - 9 * q, S, 5 * q); const hall = r() < 0.12;
      for (let i = 0; i < n; i++) {
        const x = i * k + 13 * q, y = j * k + 10 * q, w = k - 26 * q, h = k - 26 * q, on = hall ? r() < 0.9 : r() < 0.42, L = lit[Math.floor(r() * r() * lit.length)];
        if (!on) { const f = g.createLinearGradient(x, y, x + w, y + h); f.addColorStop(0, 'rgba(90,110,210,.17)'); f.addColorStop(0.5, 'rgba(60,70,150,.05)'); f.addColorStop(1, 'rgba(170,90,190,.12)'); g.fillStyle = f; g.fillRect(x, y, w, h); continue; }
        const b = 0.35 + r() * 0.65, f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, `rgba(${L.join()},${b})`); f.addColorStop(1, `rgba(${L.map(v => Math.round(v * 0.62)).join()},${b * 0.8})`); g.fillStyle = f; g.fillRect(x, y, w, h);
        g.fillStyle = 'rgba(10,6,20,.55)'; const cu = r(); if (cu < 0.35) { const z = w * (0.18 + r() * 0.2); g.fillRect(x, y, z, h); g.fillRect(x + w - z, y, z, h); } else if (cu < 0.6) g.fillRect(x, y, w, h * (0.25 + r() * 0.45)); else if (cu < 0.8) { g.beginPath(); g.arc(x + w * (0.3 + r() * 0.4), y + h * 0.62, w * 0.12, 0, 7); g.fill(); g.fillRect(x + w * (0.25 + r() * 0.3), y + h * 0.7, w * 0.26, h * 0.3); }
        g.fillStyle = 'rgba(4,3,10,.9)'; g.fillRect(x + w / 2 - 1.5 * q, y, 3 * q, h); g.fillRect(x, y + h * 0.36, w, 2 * q);
      }
    }
    return texOf(c, true);
  }
  // 유리 건물 16×16칸: 층마다 길게 이어진 창 (불 켜진 층 · 드문드문 켜진 층 · 하늘빛만 도는 층)
  function officeTex(S = 1024) {
    const n = 16, c = canvas(S, S), g = c.getContext('2d'), r = rng(33), k = S / n, q = k / 64; g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    for (let j = 0; j < n; j++) {
      const y = j * k + 9 * q, h = k - 20 * q, mood = r(), L = [[150, 205, 255], [255, 226, 180], [120, 240, 255], [255, 170, 215], [190, 190, 255]][Math.floor(r() * r() * 5)], f0 = g.createLinearGradient(0, y, 0, y + h); f0.addColorStop(0, 'rgba(110,120,230,.30)'); f0.addColorStop(1, 'rgba(60,50,130,.10)'); g.fillStyle = f0; g.fillRect(0, y, S, h);
      for (let i = 0; i < n; i++) { const on = mood < 0.2 ? r() < 0.95 : mood < 0.7 ? r() < 0.42 : r() < 0.12, x = i * k; if (on) { const b = 0.4 + r() * 0.6, f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, `rgba(${L.map(v => Math.min(255, v + 30)).join()},${b})`); f.addColorStop(0.35, `rgba(${L.join()},${b * 0.8})`); f.addColorStop(1, `rgba(${L.map(v => Math.round(v * 0.5)).join()},${b * 0.55})`); g.fillStyle = f; g.fillRect(x, y, k, h); if (r() < 0.5) { g.fillStyle = 'rgba(8,6,20,.45)'; g.fillRect(x + k * r() * 0.6, y + h * 0.6, k * (0.2 + r() * 0.3), h * 0.4); } } g.fillStyle = 'rgba(3,3,10,.85)'; g.fillRect(x, y, 3 * q, h); g.fillStyle = 'rgba(3,3,10,.55)'; g.fillRect(x + k / 2, y, 2 * q, h); }
    }
    return texOf(c, true);
  }
  // 간판 모음: 세로 간판 16개(위 절반) · 가로 간판 8개 · 가게 앞 8칸
  const NEON = ['#ff2e9a', '#19e3ff', '#ffb13b', '#7dffb0', '#b06bff', '#ff5a4f', '#4f8bff', '#fff06a'];
  const V_WORDS = ['노래방', '떡볶이', '오락실', '만화방', '찜질방', '분식집', '라면', '치킨', '빙수', '붕어빵', '사진관', '볼링장', '국밥', '김밥', '꽃집', '24시'];
  const H_WORDS = ['달빛 극장', '별빛 노래방', '야시장', '놀자 오락실', '네온 드리프트', '할머니 떡볶이', '우주 피시방', '번개 정비소'];
  const SHOPS = [['문구점', '장난감'], ['24시 편의점', '아이스크림'], ['분식', '어묵·튀김'], ['꽃집', '선물'], ['세탁소', '옷수선'], ['빵집', '갓 구운 빵'], ['피시방', '2층 만화방'], ['국수', '만두']];
  function neonText(g, text, x, y, size, col, vertical) {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${size}px ${FONT}`; g.lineJoin = 'round';
    const put = (t, X, Y) => { g.shadowColor = col; g.shadowBlur = size * 0.45; g.fillStyle = col; g.fillText(t, X, Y); g.fillText(t, X, Y); g.shadowBlur = size * 0.1; g.fillStyle = '#ffffff'; g.globalAlpha = 0.82; g.fillText(t, X, Y); g.globalAlpha = 1; g.shadowBlur = 0; };
    if (!vertical) { put(text, x, y); return; }
    const n = text.length, step = size * 1.12; for (let i = 0; i < n; i++) put(text[i], x, y + (i - (n - 1) / 2) * step);
  }
  const roundBox = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  function signTex() {
    const c = canvas(2048, 1024), g = c.getContext('2d'), r = rng(5);
    g.fillStyle = '#05040c'; g.fillRect(0, 0, 2048, 1024);
    const tube = (x, y, w, h, col) => { g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 18; g.lineWidth = 6; roundBox(g, x, y, w, h, 14); g.stroke(); g.stroke(); g.shadowBlur = 0; g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.85)'; g.stroke(); };
    V_WORDS.forEach((w, i) => {
      const x = i * 128, col = NEON[i % NEON.length], b = g.createLinearGradient(x, 0, x, 512), [R, G, B] = hex(col).map(v => Math.round(v * 255));
      b.addColorStop(0, `rgba(${R},${G},${B},.42)`); b.addColorStop(0.5, `rgba(${R},${G},${B},.16)`); b.addColorStop(1, `rgba(${R},${G},${B},.42)`); g.fillStyle = b; g.fillRect(x, 0, 128, 512);
      tube(x + 11, 11, 106, 490, col); neonText(g, w, x + 64, 256, w.length > 3 ? 88 : w.length === 3 ? 100 : 108, NEON[(i * 3 + 1) % NEON.length === i % NEON.length ? (i + 2) % NEON.length : (i * 3 + 1) % NEON.length], true);
    });
    H_WORDS.forEach((w, i) => {
      const x = (i % 4) * 512, y = 512 + Math.floor(i / 4) * 128, col = NEON[(i + 1) % NEON.length], [R, G, B] = hex(col).map(v => Math.round(v * 255));
      g.fillStyle = `rgba(${R},${G},${B},.22)`; g.fillRect(x, y, 512, 128); tube(x + 10, y + 10, 492, 108, col); neonText(g, w, x + 256, y + 66, w.length > 6 ? 66 : 76, NEON[(i * 5 + 2) % NEON.length]);
    });
    for (let i = 0; i < 8; i++) {   // 가게 앞: 네온 이름판 · 유리 진열장 · 문
      const x = (i % 4) * 512, y = 768 + Math.floor(i / 4) * 128, col = NEON[(i * 3 + 2) % NEON.length], [R, G, B] = hex(col).map(v => Math.round(v * 255)), warm = [[255, 176, 96], [150, 205, 255], [255, 196, 130], [255, 130, 180], [190, 235, 220], [255, 208, 150], [170, 160, 255], [255, 160, 110]][i];
      g.fillStyle = '#0b0713'; g.fillRect(x, y, 512, 128); g.fillStyle = `rgba(${R},${G},${B},.30)`; g.fillRect(x, y, 512, 40); g.fillStyle = `rgba(${R},${G},${B},.95)`; g.fillRect(x, y + 38, 512, 3); neonText(g, SHOPS[i][0], x + 132, y + 21, 28, col); neonText(g, SHOPS[i][1], x + 388, y + 21, 28, NEON[(i * 5 + 1) % NEON.length]);
      for (let k = 0; k < 5; k++) { const X = x + 10 + k * 101, door = k === 2, f = g.createLinearGradient(0, y + 46, 0, y + 124), b = 0.35 + r() * 0.5; f.addColorStop(0, `rgba(${warm.join()},${b})`); f.addColorStop(1, `rgba(${warm.map(v => Math.round(v * 0.5)).join()},${b * 0.6})`); g.fillStyle = f; g.fillRect(X, y + 46, door ? 60 : 92, 76);
        g.fillStyle = 'rgba(12,6,20,.72)'; if (door) { g.fillRect(X + 28, y + 46, 4, 78); } else { g.fillRect(X, y + 96, 92, 4); for (let q = 0; q < 5; q++) { const h = 8 + r() * 26; g.fillRect(X + 4 + q * 18 + r() * 4, y + 96 - h, 9 + r() * 7, h); } if (r() < 0.6) { const px = X + 20 + r() * 50; g.beginPath(); g.arc(px, y + 70, 7, 0, 7); g.fill(); g.fillRect(px - 9, y + 77, 18, 46); } } }
    }
    return texOf(c, false, 8);
  }
  const SIGN = {   // 그림 속 자리 [왼쪽, 아래, 오른쪽, 위] (0~1, 아래가 0)
    v: V_WORDS.map((w, i) => ({ uv: [i / 16 + 0.001, 0.501, (i + 1) / 16 - 0.001, 0.999], col: NEON[i % NEON.length] })),
    h: H_WORDS.map((w, i) => { const x = (i % 4) / 4, y = 0.5 - Math.floor(i / 4) / 8; return { uv: [x + 0.001, y - 0.124, x + 0.249, y - 0.001], col: NEON[(i + 1) % NEON.length] }; }),
    shop: Array.from({ length: 8 }, (_, i) => { const x = (i % 4) / 4, y = 0.25 - Math.floor(i / 4) / 8; return { uv: [x + 0.001, y - 0.124, x + 0.249, y - 0.001], col: NEON[(i * 3 + 2) % NEON.length] }; }),
  };

  // ---------- 띠 그림: 길 양옆의 빛을 (길 위 거리 s, 높이)로 펴 놓은 것 ----------
  function Strip(len, W = 4096, H = 64, top = 48) {
    const c = canvas(W, H * 2), g = c.getContext('2d');
    const css = (c3, a) => `rgba(${c3.map(v => Math.round(Math.min(1, v) * 255)).join()},${a})`;
    const S = {
      top, tex: null,
      // side -1 왼쪽 / 1 오른쪽, s0~s1 (m), 높이 h0~h1 (m)
      rect(side, s0, s1, h0, h1, col, a = 1, add = false) {
        g.globalCompositeOperation = add ? 'lighter' : 'source-over'; g.fillStyle = css(col, a);
        const base = side < 0 ? H : 2 * H, y1 = base - h0 / top * H, y0 = base - Math.min(top, h1) / top * H, x0 = s0 / len * W, x1 = s1 / len * W;
        for (const k of [-W, 0, W]) if (x1 + k > 0 && x0 + k < W) g.fillRect(x0 + k, y0, Math.max(1, x1 - x0), y1 - y0);
      },
      done() {   // 젖은 길처럼 위아래로 번지게
        const b = canvas(W, H * 2), q = b.getContext('2d');
        for (const base of [0, H]) { q.save(); q.beginPath(); q.rect(0, base, W, H); q.clip(); q.globalAlpha = 1; q.drawImage(c, 0, 0); q.globalAlpha = 0.34; for (const dy of [-5, 5, -2, 2, 9]) q.drawImage(c, 0, base, W, H, 0, base + dy, W, H); q.restore(); }
        S.tex = texOf(b, false, 1); S.tex.wrapS = THREE.RepeatWrapping; S.tex.premultiplyAlpha = true; return S.tex;
      },
    };
    return S;
  }
  // 반사된 눈길이 길 옆 벽에 닿는 자리의 빛. 길 자리 (s, d, h)에서 (앞, 오른쪽, 위) 방향으로. k 굽이, D 벽까지
  const WALLS = `
uniform sampler2D uStrip; uniform float uLen, uStripH;
float wallT(float c, float iv, float K) {
  float q = iv * iv - 2.0 * K * c; if (q < 0.0) return 1e5; q = sqrt(q);
  return iv > 0.0 ? 2.0 * c / (iv + q) : (K < -1e-5 ? (iv - q) / K : 1e5);
}
vec4 walls(float s, float d, float h, vec3 r, float k, float D, float bias) {
  float K = k * r.x * r.x, a = wallT(max(D - d, 0.05), r.y, K), b = wallT(max(D + d, 0.05), -r.y, -K), t = min(a, b), side = a < b ? 1.0 : 0.0;
  float y = (h + r.z * t) / uStripH, f = (1.0 - smoothstep(0.72, 1.0, y)) * (1.0 - smoothstep(250.0, 900.0, t));
  vec4 c = texture2D(uStrip, vec2((s + r.x * t) / uLen, (1.0 - side) * 0.5 + clamp(y, 0.012, 0.985) * 0.5), bias);
  return vec4(c.rgb / max(c.a, 0.02), y < 0.0 ? 0.0 : f * c.a);
}`;

  // ---------- 네모 모음 → 구역마다 한 덩어리 ----------
  //  점마다: 자리 · 색(빨강 초록 파랑 + 빛 세기) · 그림(가로, 세로, 종류). 종류 0 색 그대로 · 1 살림집 창문 · 2 간판(뒤에서 봐도 글씨가 바로 보임) · 3 흐르는 네온 · 4 움직이는 전광판 · 5 유리 건물 · 6 코스마다 그린 그림판(theme.art) · 7 거친 땅(넷째 값 = 달아오른 금의 세기)
  class Bag {
    constructor() { this.p = []; this.c = []; this.t = []; this.i = []; }
    v(p, c, a, x = 0, y = 0, k = 0, m = 0) { this.p.push(p[0], p[1], p[2]); this.c.push(c[0], c[1], c[2], a); this.t.push(x, y, k, m); return this.p.length / 3 - 1; }
    // a b c d 시계 반대로 (앞에서 볼 때). col은 하나 또는 점마다 넷, uv [왼쪽, 아래, 오른쪽, 위]: a 왼아래 · b 오른아래 · c 오른위 · d 왼위
    quad(a, b, c, d, col, glow = 1, uv = null, kind = 0) {
      const C = Array.isArray(col[0]) ? col : [col, col, col, col], w = uv || [0, 0, 0, 0];
      const q = [this.v(a, C[0], glow, w[0], w[1], kind, w[2]), this.v(b, C[1], glow, w[2], w[1], kind, w[0]), this.v(c, C[2], glow, w[2], w[3], kind, w[0]), this.v(d, C[3], glow, w[0], w[3], kind, w[2])];
      this.i.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
    tri(a, b, c, col, glow = 1) { const C = Array.isArray(col[0]) ? col : [col, col, col], q = [this.v(a, C[0], glow), this.v(b, C[1], glow), this.v(c, C[2], glow)]; this.i.push(...q); }
    geo() {
      if (!this.i.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(this.c, 4)); g.setAttribute('aT', new THREE.Float32BufferAttribute(this.t, 4));
      g.setIndex(this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1)); g.computeBoundingSphere(); return g;
    }
  }
  // 네온 관: 어느 쪽에서 봐도 보이게 두 겹으로 엇갈린 띠
  const tube = (B, a, b, wd, col, glow, phase = 0) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (L < 1e-4) return; const v = (b[1] - a[1]) / L, q = Math.abs(v) > 0.7 ? [[1, 0, 0], [0, 0, 1]] : [[0, 1, 0], [-(b[2] - a[2]) / L, 0, (b[0] - a[0]) / L]];
    for (const n of q) { const k = n.map(x => x * wd / 2), m = (p, e) => [p[0] + k[0] * e, p[1] + k[1] * e, p[2] + k[2] * e]; B.quad(m(a, -1), m(b, -1), m(b, 1), m(a, 1), col, glow, [phase, 0, phase + L / 14, 1], 3); }
  };
  const worldMat = () => new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uSkyZ: U.uSkyZ, uSkyM: U.uSkyM, uSkyH: U.uSkyH, uSunC: U.uSunC, uSunD: U.uSunD, uFog: U.uFog, uWin: U.uWin, uWin2: U.uWin2, uSign: U.uSign, uArt: U.uArt, uNoise: U.uNoise },
    side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aC, aT; varying vec4 vC, vF, vT;${SKY}
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vec3 e = w.xyz - cameraPosition; float d = length(e); vF = vec4(fogCol(e / d), fogAmt(d)); vC = aC; vT = aT; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime; uniform sampler2D uWin, uWin2, uSign, uArt, uNoise; varying vec4 vC, vF, vT;
void main() {
  vec3 c = vC.rgb; float f = vF.a;
  if (vT.z > 6.5) { vec4 n = texture2D(uNoise, vT.xy); float q = 1.0 - smoothstep(0.0, 0.045, abs(n.g - 0.5)); c *= 0.52 + 0.62 * n.r + 0.34 * n.b; c += vec3(1.35, 0.36, 0.05) * q * q * vT.w; }
  else if (vT.z > 5.5) { c *= texture2D(uArt, vec2(gl_FrontFacing ? vT.x : vT.w, vT.y)).rgb * vC.a; f *= 0.9; }
  else if (vT.z > 4.5) { c += texture2D(uWin2, vT.xy).rgb * vC.a; }
  else if (vT.z > 3.5) { vec2 q = vT.xy; float a = sin(q.x * 5.0 + uTime * 1.3) + sin(q.y * 6.0 - uTime * 1.7 + q.x * 2.5), e = abs(fract(q.x * 9.0) - 0.5), h = 0.22 + 0.32 * abs(sin(floor(q.x * 9.0) * 1.7 + uTime * 2.6)) + 0.2 * abs(sin(floor(q.x * 9.0) * 0.6 - uTime * 1.9)); vec3 l = mix(vec3(0.75, 0.04, 0.5), vec3(0.04, 0.42, 0.85), 0.5 + 0.5 * sin(a * 1.3)) * (0.3 + 0.25 * sin(a * 2.1 + 1.0)); l += mix(vec3(1.0, 0.3, 0.75), vec3(0.3, 0.95, 1.0), q.y * 1.4) * step(e, 0.32) * step(q.y, h) * (0.6 + 0.4 * step(0.35, fract(q.y * 18.0))); c = l * vC.a; f *= 0.8; }
  else if (vT.z > 2.5) { float p = fract(vT.x - uTime * 0.55); c *= vC.a * (0.62 + 1.1 * p * p * p * (1.0 - smoothstep(0.9, 1.0, p))); f *= 0.72; }
  else if (vT.z > 1.5) { c = c * texture2D(uSign, vec2(gl_FrontFacing ? vT.x : vT.w, vT.y)).rgb * vC.a; f *= 0.8; }
  else if (vT.z > 0.5) { c += texture2D(uWin, vT.xy).rgb * vC.a; }
  else c *= vC.a;
  gl_FragColor = vec4(mix(c, vF.rgb, f), 1.0);
}` });

  // ---------- 번진 빛 (안 움직이는 것): 늘 카메라를 보는 네모 ----------
  class Glows {
    constructor() { this.p = []; this.c = []; this.q = []; this.i = []; }
    add(p, col, size, a = 1, tall = 1) { const n = this.p.length / 3; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { this.p.push(p[0], p[1], p[2]); this.c.push(col[0], col[1], col[2], a); this.q.push(x, y, size, size * tall); } this.i.push(n, n + 1, n + 2, n, n + 2, n + 3); }
    geo() {
      if (!this.i.length) return null;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(this.c, 4)); g.setAttribute('aQ', new THREE.Float32BufferAttribute(this.q, 4));
      g.setIndex(this.i); g.computeBoundingSphere(); g.boundingSphere.radius += 6; return g;
    }
  }
  const glowMat = () => new THREE.ShaderMaterial({
    uniforms: { uFog: U.uFog, uSkyZ: U.uSkyZ, uSkyM: U.uSkyM, uSkyH: U.uSkyH, uSunC: U.uSunC, uSunD: U.uSunD }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 aC, aQ; varying vec4 vC; varying vec2 vQ;${SKY}
void main() { vec4 m = viewMatrix * vec4(position, 1.0); float d = length(m.xyz); m.xy += aQ.xy * aQ.zw; m.xyz *= 1.0 - min(aQ.z, 1.5) / max(d, 3.0); vQ = aQ.xy; vC = vec4(aC.rgb, aC.a * (1.0 - fogAmt(d) * 0.85) * smoothstep(2.0, 9.0, d)); gl_Position = projectionMatrix * m; }`,
    fragmentShader: `varying vec4 vC; varying vec2 vQ; void main() { float r = 1.0 - min(length(vQ), 1.0); r *= r; gl_FragColor = vec4(vC.rgb * (r * r * 0.9 + r * 0.25) * vC.a, 1.0); }` });

  // ---------- 네모 n개를 한 덩어리로 ----------
  //  네모마다 다른 값(네 숫자씩)을 꼭짓점 넷에 되풀이해 둠. 네모 하나를 n번 복제해 그리는 방식은 약한 기기에서 개수만큼 시간이 듦 (불빛 400개 = 화면 칠하기의 1할)
  const SQUARE = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
  function quads(n, data, corner = SQUARE) {
    const g = new THREE.BufferGeometry(), P = new Float32Array(n * 12), I = new Uint16Array(n * 6);   // n은 16000개까지
    for (let i = 0; i < n; i++) { P.set(corner, i * 12); const a = i * 4, k = i * 6; I[k] = I[k + 3] = a; I[k + 1] = a + 1; I[k + 2] = I[k + 4] = a + 2; I[k + 5] = a + 3; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
    for (const name in data) { const v = data[name], o = new Float32Array(n * 16); if (v) for (let i = 0; i < o.length; i++) o[i] = v[(i >> 4) * 4 + (i & 3)]; g.setAttribute(name, new THREE.BufferAttribute(o, 4)); }
    return g;
  }

  // ---------- 움직이는 조각 (불꽃·연기·빛줄기): 조각마다 자리 · 뻗은 방향 · 색 · 크기 ----------
  class Sprites {
    constructor(max, add) {
      this.max = max; this.n = 0; const g = quads(max, { aP: null, aD: null, aC: null }), at = name => { const a = g.attributes[name]; a.setUsage(THREE.DynamicDrawUsage); return a; };
      this.A = at('aP'); this.B = at('aD'); this.C = at('aC'); g.setDrawRange(0, 0);
      this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
        uniforms: { uSoft: u(add ? 0 : 1) }, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
        vertexShader: `attribute vec4 aP, aD, aC; varying vec4 vC; varying vec2 vQ; varying float vH;
void main() {
  vec4 a = viewMatrix * vec4(aP.xyz, 1.0), a0 = a; vec3 dir = (viewMatrix * vec4(aD.xyz, 0.0)).xyz; float len = length(aD.xyz); vec2 q = position.xy;
  if (len > 0.001) { vec4 b = a + vec4(dir, 0.0); vec2 p0 = a.xy / max(-a.z, 0.1), p1 = b.xy / max(-b.z, 0.1), l = p1 - p0; float m = length(l); l = m > 1e-5 ? l / m : vec2(0.0, 1.0); vec4 c = q.y > 0.0 ? b : a; c.xy += (vec2(l.y, -l.x) * q.x + l * q.y) * aP.w; a = c; }
  else a.xy += q * aP.w;
  vQ = q; vC = aC; vH = aP.y + dot(viewMatrix[1].xyz, a.xyz - a0.xyz) - aD.w; gl_Position = projectionMatrix * a;   // vH: 바닥에서의 높이 (바닥에 닿는 데서 뚝 잘려 보이지 않게)
}`,
        fragmentShader: add ? `varying vec4 vC; varying vec2 vQ; varying float vH; void main() { float r = max(1.0 - length(vQ), 0.0); gl_FragColor = vec4(mix(vC.rgb, vec3(1.0), r * r * 0.6) * r * r * vC.a * 1.6 * smoothstep(0.0, 0.3, vH), 1.0); }`
          : `varying vec4 vC; varying vec2 vQ; varying float vH; void main() { float r = max(1.0 - length(vQ), 0.0); gl_FragColor = vec4(vC.rgb, r * r * (3.0 - 2.0 * r) * vC.a * smoothstep(0.0, 0.45, vH)); }` }));
      this.mesh.frustumCulled = false;
    }
    begin() { this.n = 0; }
    put(x, y, z, size, r, g, b, a, dx = 0, dy = 0, dz = 0, floor = -9999) {   // floor: 바닥 높이 (그 가까이에서 옅어짐)
      if (this.n >= this.max) return; const A = this.A.array, B = this.B.array, C = this.C.array;
      for (let i = this.n++ * 16, e = i + 16; i < e; i += 4) { A[i] = x; A[i + 1] = y; A[i + 2] = z; A[i + 3] = size; B[i] = dx; B[i + 1] = dy; B[i + 2] = dz; B[i + 3] = floor; C[i] = r; C[i + 1] = g; C[i + 2] = b; C[i + 3] = a; }
    }
    end() { const n = this.n; this.mesh.geometry.setDrawRange(0, n * 6); this.mesh.visible = n > 0; if (n) for (const a of [this.A, this.B, this.C]) { a.updateRange.offset = 0; a.updateRange.count = n * 16; a.needsUpdate = true; } }
  }

  // ---------- 저절로 움직이는 배경 (셰이더가 시간으로 움직여서 장면마다 할 일이 없음) ----------
  //  flow: 두 점 사이를 줄지어 흐르는 불빛 [{ a 시작, b 끝, n 몇 개, v m/초, col, size, tail 꼬리 길이 m, sway 흔들림 m }]
  function flow(list) {
    const A = [], B = [], C = [], D = [], r = rng(77); let n = 0; for (const q of list) for (let i = 0; i < q.n; i++) { const L = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1], q.b[2] - q.a[2]), j = q.jit || 0; A.push(q.a[0] + (r() - 0.5) * j, q.a[1] + (r() - 0.5) * j * 0.6, q.a[2] + (r() - 0.5) * j, (i + r() * 0.8) / q.n); B.push(q.b[0] - q.a[0], q.b[1] - q.a[1], q.b[2] - q.a[2], q.v / L); C.push(...q.col, q.al || 1); D.push(q.size * (0.8 + r() * 0.4), (q.tail || 0) / L, q.sway || 0, r() * 6.28); n++; }
    const g = quads(n, { aA: A, aB: B, aC: C, aD: D });
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uFog: U.uFog }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 aA, aB, aC, aD; uniform float uTime, uFog; varying vec4 vC; varying vec2 vQ;
void main() { float t = fract(aA.w + uTime * aB.w); vec3 p = aA.xyz + aB.xyz * t; p += vec3(sin(uTime * 0.5 + aD.w), sin(uTime * 0.7 + aD.w * 2.0), cos(uTime * 0.4 + aD.w)) * aD.z; vec4 a = viewMatrix * vec4(p, 1.0); float d = length(a.xyz); vec2 q = position.xy;
  if (aD.y > 0.0) { vec4 b = viewMatrix * vec4(p - aB.xyz * aD.y, 1.0); vec2 l = a.xy / max(-a.z, 0.1) - b.xy / max(-b.z, 0.1); float m = length(l); l = m > 1e-5 ? l / m : vec2(1.0, 0.0); vec4 c = q.y > 0.0 ? a : b; c.xy += (vec2(l.y, -l.x) * q.x + l * q.y) * aD.x; a = c; } else a.xy += q * aD.x;
  float k = d * uFog; vQ = q; vC = vec4(aC.rgb, aC.a * exp(-k * k * 0.6) * smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.96, 1.0, t))); gl_Position = projectionMatrix * a; }`,
      fragmentShader: `varying vec4 vC; varying vec2 vQ; void main() { float r = max(1.0 - length(vQ), 0.0); gl_FragColor = vec4(mix(vC.rgb, vec3(1.0), r * r * 0.5) * r * r * vC.a * 1.5, 1.0); }` })); m.frustumCulled = false; return m;
  }
  //  beams: 바닥에서 하늘을 훑는 빛기둥 [{ p, col, h 길이, w 끝 너비, a 기울기, v 빠르기 }]
  function beams(list) {
    const P = [], A = [], B = [], C = [], I = []; list.forEach((q, i) => { for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push(...q.p); A.push(x, y, q.h, q.w); B.push(q.a, q.v, i * 2.4, q.al || 0.3); C.push(...q.col); } I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); });
    const g = new THREE.BufferGeometry(), at = (k, v, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); at('position', P, 3); at('aA', A, 4); at('aB', B, 4); at('aC', C, 3); g.setIndex(I);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 aA, aB; attribute vec3 aC; uniform float uTime; varying vec4 vC; varying vec2 vQ; void main() { float k = uTime * aB.y + aB.z, a = aB.x * (0.6 + 0.4 * sin(k * 0.7)); vec3 d = normalize(vec3(sin(k) * a, 1.0, cos(k * 0.8) * a)), p = position + d * aA.y * aA.z, s = normalize(cross(d, cameraPosition - p)); p += s * aA.x * mix(0.6, aA.w, aA.y); vC = vec4(aC, aB.w); vQ = aA.xy; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `varying vec4 vC; varying vec2 vQ; void main() { float e = 1.0 - vQ.x * vQ.x; gl_FragColor = vec4(vC.rgb * vC.a * e * e * (1.0 - vQ.y) * (1.0 - vQ.y), 1.0); }` })); m.frustumCulled = false; return m;
  }

  // ---------- 화면 전체에 그리는 일 (번짐 등) ----------
  let sheet = null;   // 화면을 덮는 세모 하나를 모두 같이 씀 (화면 크기가 바뀔 때마다 새로 만들면 쌓임)
  class Pass {
    constructor(frag, uniforms, blending) {
      this.uniforms = uniforms; this.mat = new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, blending: blending || THREE.NoBlending, transparent: !!blending, vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 vUv; ' + frag });
      if (!sheet) { sheet = new THREE.BufferGeometry(); sheet.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); }
      const m = new THREE.Mesh(sheet, this.mat); m.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(m); this.cam = new THREE.Camera();
    }
    run(r, target) { r.setRenderTarget(target); r.render(this.scene, this.cam); }
  }

  // ---------- 번짐 (센 그래픽에서만): 밝은 곳만 줄여 가며 흐리게 → 다시 더함 ----------
  //  get(r, W, H) → { main 먼저 그릴 판, run(r, 렌즈가 벌어진 만큼 [위, 아래]) 번지게 해서 화면에 } · drop() 판을 치움 (화면 크기가 바뀌면 저절로 새로)
  function bloom() {
    let PP = null;
    function get(r, W, H) {
      const pr = r.getPixelRatio(), w = Math.max(16, Math.round(W * pr)), h = Math.max(16, Math.round(H * pr)); if (PP && PP.w === w && PP.h === h) return PP; if (PP) PP.dispose();
      const rt = (a, b, o) => new THREE.WebGLRenderTarget(a, b, Object.assign({ type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }, o)), main = rt(w, h, { depthBuffer: true, samples: 4 }), lv = []; let a = w, b = h; for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); lv.push(rt(a, b)); }
      const down = new Pass(`uniform sampler2D t; uniform vec2 px; uniform float first; void main() { vec3 c = texture2D(t, vUv).rgb * 4.0; c += texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv + vec2(-px.x, px.y)).rgb; c /= 8.0; if (first > 0.5) { c = min(c, vec3(6.0)); float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.72, 1.35, l); } gl_FragColor = vec4(c, 1.0); }`, { t: u(null), px: u(new THREE.Vector2()), first: u(0) });
      const upP = new Pass(`uniform sampler2D t; uniform vec2 px; uniform float k; void main() { vec3 c = texture2D(t, vUv + vec2(-px.x * 2.0, 0.0)).rgb + texture2D(t, vUv + vec2(px.x * 2.0, 0.0)).rgb + texture2D(t, vUv + vec2(0.0, px.y * 2.0)).rgb + texture2D(t, vUv - vec2(0.0, px.y * 2.0)).rgb; c += (texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + vec2(px.x, -px.y)).rgb + texture2D(t, vUv + vec2(-px.x, px.y)).rgb) * 2.0; gl_FragColor = vec4(c / 12.0 * k, 1.0); }`, { t: u(null), px: u(new THREE.Vector2()), k: u(1) }, THREE.AdditiveBlending);
      const mix = new Pass(`uniform sampler2D t, b; uniform float k; uniform vec4 fx; void main() { vec2 q = vUv, c0 = vec2(0.5, fx.y > 0.5 ? (q.y > 0.5 ? 0.75 : 0.25) : 0.5), o = (q - c0) * vec2(1.0, fx.y > 0.5 ? 2.0 : 1.0); float e = dot(o, o), z = (fx.y > 0.5 ? (q.y > 0.5 ? fx.x : fx.z) : fx.x) * e * 0.007; vec3 c = vec3(texture2D(t, q - o * z).r, texture2D(t, q).g, texture2D(t, q + o * z).b) + texture2D(b, q).rgb * k; float M = max(c.r, max(c.g, c.b)); c = mix(c / (1.0 + max(c - 0.8, 0.0) * 0.55), c / (1.0 + max(M - 0.8, 0.0) * 0.6), 0.7); c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 1.08); c *= 1.0 - e * 0.5; gl_FragColor = vec4(c, 1.0); }`, { t: u(null), b: u(null), k: u(0.62), fx: u(new THREE.Vector4()) });
      return PP = { w, h, main, dispose() { main.dispose(); for (const l of lv) l.dispose(); for (const p of [down, upP, mix]) p.mat.dispose(); PP = null; },
        run(r, kick) { const q = down.uniforms; let src = main; lv.forEach((l, i) => { q.t.value = src.texture; q.px.value.set(1 / src.width, 1 / src.height); q.first.value = i ? 0 : 1; down.run(r, l); src = l; }); r.autoClear = false; for (let i = lv.length - 1; i > 0; i--) { const z = upP.uniforms; z.t.value = lv[i].texture; z.px.value.set(1 / lv[i].width, 1 / lv[i].height); z.k.value = 0.9; upP.run(r, lv[i - 1]); } r.autoClear = true; const m = mix.uniforms; m.t.value = main.texture; m.b.value = lv[0].texture; m.fx.value.set(kick[0] || 0, kick.length > 1 ? 1 : 0, kick[1] || 0, 0); mix.run(r, null); } };
    }
    return { get, drop() { if (PP) PP.dispose(); } };
  }

  ND.gfx = { FONT, U, SKY, WALLS, NEON, SIGN, hex, rainbow, rng, V3, u, canvas, texOf, noiseTex, windowTex, officeTex, signTex, neonText, roundBox, Strip, Bag, Glows, quads, Sprites, Pass, bloom, worldMat, glowMat, tube, flow, beams };
})();
